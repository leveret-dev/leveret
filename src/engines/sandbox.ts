import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { run, runStreaming, type ExecResult, type ExecutableIdentity } from "../exec.js";
import {
  CONTAINER_UID, containerIdentity, DEFAULT_CONTAINER_LIMITS, toolsVolumeExists, withDefaultCpus, type ContainerLimits, EGRESS_PROXY_ENV, EGRESS_PROXY_PORT, egressProxyArgs, hostAddresses, LEVERET_IMAGE, LEVERET_PACKAGE_DIR,
  netLockArgs, operatorContainerArgs, PROXY_READY, PROXY_UID, resolveSandbox, runtimeCall, TOOLS_VOLUME, trackContainer, volume, type ContainerIdentity, type ContainerRuntime,
} from "../runner/container.js";
import { LSP_ROOT, toolchainEnvironment, TOOLS_MANIFEST } from "../runner/serena-catalog.js";
import { ENGINE_BIN, ENGINE_ENVIRONMENT } from "./catalog.js";

export interface EngineRunOptions {
  /** Hosts (`host[:port]`) the command may reach through the egress proxy; without them it has no network. */
  egress?: readonly string[];
}

export interface EngineSandbox {
  /** Engine binaries on the tools volume that passed the install's offline check, with their pinned versions. */
  engines: Readonly<Record<string, string>>;
  /** Runs an engine command in a container of its own; host paths keep their place, mounted read-only. */
  run(cmd: string, args: string[], cwd: string, options?: EngineRunOptions): Promise<ExecResult>;
}

export interface EngineControl {
  signal?: AbortSignal;
  trackContainer?(name: string): () => void;
}

const identities = new Map<ContainerRuntime, Promise<ContainerIdentity>>();

function sandboxIdentity(runtime: ContainerRuntime): Promise<ContainerIdentity> {
  let identity = identities.get(runtime);
  if (!identity) {
    identities.set(runtime, identity = containerIdentity(runtime));
    // A daemon that failed once (a restart) is asked again next time.
    identity.catch(() => identities.delete(runtime));
  }
  return identity;
}

/** The engine versions the tools volume records, or why there are none. */
async function toolsEngines(runtime: ContainerRuntime): Promise<Record<string, string>> {
  // A missing named volume would be created empty by the run below; say what to do instead.
  await runtimeCall(runtime, ["volume", "inspect", TOOLS_VOLUME]).catch(() => {
    throw new Error(`no ${TOOLS_VOLUME} volume: run \`leveret-serena install\``);
  });
  const text = await runtimeCall(runtime, ["run", "--rm", "--pull", "never", "--network", "none", "--mount", `type=volume,src=${TOOLS_VOLUME},dst=${LSP_ROOT},readonly`, LEVERET_IMAGE, "cat", TOOLS_MANIFEST])
    .catch(() => { throw new Error(`the ${TOOLS_VOLUME} volume has no manifest: run \`leveret-serena install\``); });
  const engines = (JSON.parse(text) as { engines?: unknown }).engines;
  if (!engines || typeof engines !== "object") throw new Error(`the ${TOOLS_VOLUME} volume has no scan engines: run \`leveret-serena install\``);
  return engines as Record<string, string>;
}

/** The engine versions on the tools volume, or none when there is no volume or runtime here. */
export async function engineVersions(runtime?: ContainerRuntime): Promise<Record<string, string>> {
  try {
    return await toolsEngines(runtime ?? defaultRuntime());
  } catch {
    return {};
  }
}

/** A built-in engine's identity: the pinned version the tools volume verified. */
export function engineIdentity(bin: string, versions: Readonly<Record<string, string>>): ExecutableIdentity {
  const version = versions[bin];
  return version ? { command: bin, available: true, path: `${ENGINE_BIN}/${bin}`, version } : { command: bin, available: false };
}

const defaultRuntime = (): ContainerRuntime => resolveSandbox({ runtime: process.env.LEVERET_CONTAINER_RUNTIME || undefined });

/**
 * The directories a command needs: each path, and, with `followGitFile`, the git directory a linked worktree's `.git`
 * file points to. A reviewed checkout is hostile, and its `.git` file could name any host directory, so only the
 * operator's own working tree is followed. Paths keep the spelling callers use for working directories and arguments,
 * symlinked components included.
 */
export function engineMounts(paths: readonly string[], followGitFile = false): string[] {
  const mounts = new Set<string>();
  for (const given of paths) {
    const path = resolve(given);
    if (!existsSync(path)) continue;
    mounts.add(path);
    const dotGit = join(path, ".git");
    if (followGitFile && existsSync(dotGit) && statSync(dotGit).isFile()) {
      // A linked worktree's git directory names the shared one in its `commondir`; a separate git directory has none.
      const match = /^gitdir: (.+)$/m.exec(readFileSync(dotGit, "utf8"));
      const gitDir = match && resolve(path, match[1]!.trim());
      if (gitDir && existsSync(gitDir)) {
        mounts.add(gitDir);
        const commonFile = join(gitDir, "commondir");
        const common = existsSync(commonFile) ? resolve(gitDir, readFileSync(commonFile, "utf8").trim()) : undefined;
        if (common && existsSync(common)) mounts.add(common);
      }
    }
  }
  return [...mounts].sort();
}

/**
 * Opens the engine sandbox over `paths` (the checkout, rule packs): each engine command runs in a fresh container with
 * no capabilities, a read-only root and only /tmp writable, the tools volume and `paths` mounted read-only, and no
 * network unless it names egress hosts. Returns the reason instead when engines cannot run here.
 */
export async function engineSandbox(paths: readonly string[], runtime?: ContainerRuntime, followGitFile = false, control?: EngineControl): Promise<EngineSandbox | { missing: string }> {
  try {
    const chosen = runtime ?? defaultRuntime();
    const engines = await toolsEngines(chosen);
    const id = await sandboxIdentity(chosen);
    const dirs = engineMounts(paths, followGitFile);
    const unreadable = unreadableMount(id, dirs);
    if (unreadable) return { missing: unreadable };
    const mounts = dirs.flatMap((path) => volume(path, path, true));
    return {
      engines,
      run: (cmd, args, cwd, options) => options?.egress?.length ? runWithEgress(chosen, id, mounts, cmd, args, cwd, options.egress, control) : runOffline(chosen, id, mounts, cmd, args, cwd, control),
    };
  } catch (error) {
    return { missing: (error as Error).message };
  }
}

/** As root, sandboxes run as CONTAINER_UID: a directory it cannot read would read as empty. */
function unreadableMount(id: ContainerIdentity, dirs: readonly string[]): string | undefined {
  if (!id.owner) return undefined;
  for (const path of dirs) {
    const { mode, gid } = statSync(path);
    if ((mode & 0o005) !== 0o005 && (gid !== CONTAINER_UID || (mode & 0o050) !== 0o050)) return `sandboxes run as uid ${CONTAINER_UID} when Leveret runs as root, and cannot read ${path}: make it readable by others (chmod o+rx) or run Leveret as another user`;
  }
  return undefined;
}

function confinement(id: ContainerIdentity, mounts: string[], limits: ContainerLimits = DEFAULT_CONTAINER_LIMITS, tools = true): string[] {
  const { memory, cpus } = limits;
  return [
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", id.user, ...(id.keepId ? ["--userns", "keep-id"] : []),
    "--read-only", "--tmpfs", "/tmp:size=2g,exec", "--pids-limit", "512", "--memory", memory, "--memory-swap", memory, ...(cpus ? ["--cpus", cpus] : []),
    ...(tools ? ["--mount", `type=volume,src=${TOOLS_VOLUME},dst=${LSP_ROOT},readonly`] : []), ...mounts,
  ];
}

const environmentArgs = (env: Record<string, string>): string[] => Object.entries(env).flatMap(([key, value]) => ["-e", `${key}=${value}`]);

export const engineEnvironmentArgs = (extra?: Record<string, string>): string[] => environmentArgs({ ...ENGINE_ENVIRONMENT, ...extra });

// The runtime client keeps its own connection settings (DOCKER_HOST and the like), which a sanitized child environment drops.
const runtimeEnv = { env: process.env };

/** Named and tracked, so a timeout or an exit removes it rather than leaving the engine running. */
async function runOffline(runtime: ContainerRuntime, id: ContainerIdentity, mounts: string[], cmd: string, args: string[], cwd: string, control?: EngineControl): Promise<ExecResult> {
  control?.signal?.throwIfAborted();
  const name = `leveret-engine-${randomBytes(6).toString("hex")}`;
  const remove = trackContainer(name, runtime);
  const finished = control?.trackContainer?.(name);
  try {
    return await run(runtime, ["run", "--rm", "--init", "--pull", "never", "--name", name, "--network", "none", ...operatorContainerArgs(), ...confinement(id, mounts), "-w", cwd, ...engineEnvironmentArgs(), LEVERET_IMAGE, cmd, ...args], "/", { ...runtimeEnv, signal: control?.signal });
  } finally {
    await remove();
    finished?.();
  }
}

/**
 * A container with a network, locked like a review's without web access (container/net-lock.sh): only the egress
 * proxy's uid leaves it, and the proxy lets through only `egress`.
 */
async function runWithEgress(runtime: ContainerRuntime, id: ContainerIdentity, mounts: string[], cmd: string, args: string[], cwd: string, egress: readonly string[], control?: EngineControl): Promise<ExecResult> {
  control?.signal?.throwIfAborted();
  if (id.user.split(":")[0] === String(PROXY_UID)) throw new Error(`the engine would run as uid ${PROXY_UID}, the egress proxy's: run Leveret as another user`);
  const proxy = join(LEVERET_PACKAGE_DIR, "dist/runner/egress-proxy.js");
  if (!existsSync(proxy)) throw new Error(`${proxy} is missing: build Leveret with \`npm run build\``);
  const spec = { name: `leveret-engine-${randomBytes(6).toString("hex")}`, image: LEVERET_IMAGE, packageDir: LEVERET_PACKAGE_DIR };
  const removeEngine = trackContainer(spec.name, runtime);
  const finished = control?.trackContainer?.(spec.name);
  let removeProxy = async () => {};
  let proxyFinished: (() => void) | undefined;
  try {
    await runtimeCall(runtime, ["run", "-d", "--rm", "--init", "--pull", "never", "--name", spec.name, ...operatorContainerArgs(), ...confinement(id, mounts), LEVERET_IMAGE, "sleep", "infinity"]);
    control?.signal?.throwIfAborted();
    await runtimeCall(runtime, netLockArgs(spec, hostAddresses(), PROXY_UID));
    removeProxy = trackContainer(`${spec.name}-egress`, runtime);
    proxyFinished = control?.trackContainer?.(`${spec.name}-egress`);
    await runtimeCall(runtime, egressProxyArgs(spec, egress));
    await runtimeCall(runtime, ["exec", "--user", id.user, spec.name, "node", "-e", PROXY_READY, String(EGRESS_PROXY_PORT)])
      .catch((error: Error) => { throw new Error(`the egress proxy did not start: ${error.message}`); });
    return await run(runtime, ["exec", "--user", id.user, "-w", cwd, ...engineEnvironmentArgs(EGRESS_PROXY_ENV), spec.name, cmd, ...args], "/", { ...runtimeEnv, signal: control?.signal });
  } finally {
    // The proxy shares the engine container's network namespace: it goes first.
    await removeProxy();
    proxyFinished?.();
    await removeEngine();
    finished?.();
  }
}

/** Where a project command's container mounts the checkout, read-only, and where it puts the throwaway copy. */
const PROJECT_SOURCE = "/checkout";
export const PROJECT_COPY = "/tmp/project";

/**
 * Copies the checkout to "$1", skipping what the sandbox's uid cannot read (cp reports it on stderr). A `.git`
 * directory is copied without its object store and LFS cache, which can be far larger than the files (a full clone's
 * history): the copy borrows the repository's objects read-only as alternates, and writes
 * new ones of its own. A linked worktree's `.git` file is copied as it is: its git directory is not mounted.
 */
const PROJECT_COPY_SCRIPT = `copy() {
  for f in "$1"/.[!.]* "$1"/..?* "$1"/*; do
    { [ -e "$f" ] || [ -L "$f" ]; } || continue
    case " $3 " in *" \${f##*/} "*) ;; *) cp -R --preserve=mode,timestamps -- "$f" "$2/" || : ;; esac
  done
}
mkdir -p "$HOME" "$1" || exit
copy ${PROJECT_SOURCE} "$1" .git
if [ -d ${PROJECT_SOURCE}/.git ] && [ ! -L ${PROJECT_SOURCE}/.git ]; then
  mkdir -p "$1/.git/objects/info" && copy ${PROJECT_SOURCE}/.git "$1/.git" "objects lfs" && echo ${PROJECT_SOURCE}/.git/objects > "$1/.git/objects/info/alternates"
elif [ -e ${PROJECT_SOURCE}/.git ] || [ -L ${PROJECT_SOURCE}/.git ]; then
  cp -R --preserve=mode,timestamps -- ${PROJECT_SOURCE}/.git "$1/" || :
fi`;

/** A project command's environment: the tools volume's toolchains, offline, with a home and caches in /tmp. */
const PROJECT_ENVIRONMENT: Readonly<Record<string, string>> = {
  ...toolchainEnvironment(),
  HOME: "/tmp/home",
  XDG_CACHE_HOME: "/tmp/home/.cache",
  CARGO_HOME: "/tmp/home/.cargo",
  // Docker adds the client's configured proxies and Podman the host's proxy variables, unless the container sets them:
  // a proxy URL can carry credentials.
  ...Object.fromEntries(["HTTP_PROXY", "HTTPS_PROXY", "FTP_PROXY", "NO_PROXY", "ALL_PROXY"].flatMap((key) => [[key, ""], [key.toLowerCase(), ""]])),
};

/** cp's report of a checkout file or directory the sandbox's uid cannot read. */
const UNREADABLE_SOURCE = new RegExp(`^cp: cannot (open|open directory|access|stat) '${PROJECT_SOURCE}/.*'( for reading)?: Permission denied$`);

/** How long copying the checkout into the container may take. */
const PROJECT_COPY_TIMEOUT_MS = 120_000;

export interface ProjectCommand {
  command: string;
  args: readonly string[];
  /** Relative to the checkout root. */
  cwd: string;
  timeoutMs: number;
  maxBuffer: number;
  /** A file relative to the checkout root to return after the command, such as a JUnit report. */
  report?: string;
  reportMaxBytes: number;
  /** Removes the container, ending the command, when aborted. */
  signal?: AbortSignal;
  /** The container's memory and CPUs; default `DEFAULT_CONTAINER_LIMITS`, with the default CPUs on a rootful runtime. */
  limits?: ContainerLimits;
}

export interface ProjectCommandResult {
  result: ExecResult;
  /** False without the tools volume: only the image's runtimes (node) are on PATH. */
  toolchains: boolean;
  /** What copying the checkout reported (files it could not read, a full /tmp), bounded; empty when nothing. */
  copyErrors: string;
  /** The report's first `reportMaxBytes` bytes and its whole size, or why it could not be read. */
  report?: { path: string; content: string; bytes: number } | { path: string; error: string };
}

/**
 * Runs a command of the reviewed project (its tests, a build) in a fresh container of its own, confined like an
 * engine's (plus a CPU limit) and without network, on a writable copy of `checkout` in the container's /tmp that goes
 * with it. The container gets no credentials, no run directory and no MCP socket: only the checkout, read-only at
 * `PROJECT_SOURCE`, and the tools volume when there is one.
 */
export async function runProjectCommand(checkout: string, request: ProjectCommand, runtime?: ContainerRuntime): Promise<ProjectCommandResult> {
  const chosen = runtime ?? defaultRuntime();
  // A missing named volume would be created empty by the run below: without it, only the image's runtimes are there.
  const tools = await toolsVolumeExists(chosen);
  const id = await sandboxIdentity(chosen);
  const source = resolve(checkout);
  const unreadable = unreadableMount(id, [source]);
  if (unreadable) throw new Error(unreadable);
  request.signal?.throwIfAborted();
  const name = `leveret-project-${randomBytes(6).toString("hex")}`;
  const remove = trackContainer(name, chosen);
  // Ends the command now; the container stays tracked, so the removal below still runs once it exists.
  let aborting: Promise<unknown> | undefined;
  const abort = () => { aborting = runtimeCall(chosen, ["rm", "-f", name]).catch(() => {}); };
  request.signal?.addEventListener("abort", abort, { once: true });
  try {
    await runtimeCall(chosen, [
      "run", "-d", "--rm", "--init", "--pull", "never", "--name", name, "--network", "none",
      ...operatorContainerArgs(),
      ...confinement(id, volume(source, PROJECT_SOURCE, true), withDefaultCpus(request.limits ?? DEFAULT_CONTAINER_LIMITS, id.cpus), tools),
      ...environmentArgs(PROJECT_ENVIRONMENT),
      LEVERET_IMAGE, "sleep", "infinity",
    ]);
    // An abort while the container was being created found none to remove.
    request.signal?.throwIfAborted();
    const copy = await run(chosen, ["exec", name, "sh", "-c", PROJECT_COPY_SCRIPT, "sh", PROJECT_COPY], "/", { ...runtimeEnv, timeoutMs: PROJECT_COPY_TIMEOUT_MS });
    request.signal?.throwIfAborted();
    // Only an unreadable source may be left out: any other cp error (a full /tmp) would leave a copy the command
    // misreports. Other stderr lines are the runtime client's own, such as a rootless Podman's warnings.
    const failures = copy.stderr.split("\n").filter((line) => line.startsWith("cp: ") && !UNREADABLE_SOURCE.test(line));
    if (copy.code !== 0 || failures.length) throw new Error(`copying the checkout into the project container failed${copy.timedOut ? " (timed out)" : ""}: ${(failures.join("\n") || copy.stderr).trim().slice(0, 500)}`);
    const copyErrors = copy.stderr.trim().slice(0, 2000);
    const result = await runStreaming(chosen, ["exec", "-w", posix.join(PROJECT_COPY, request.cwd), name, request.command, ...request.args], "/", {
      ...runtimeEnv, timeoutMs: request.timeoutMs, maxBuffer: request.maxBuffer,
    });
    request.signal?.throwIfAborted();
    if (request.report === undefined) return { result, toolchains: tools, copyErrors };
    const path = request.report;
    if (result.timedOut) return { result, toolchains: tools, copyErrors, report: { path, error: "not read: the command timed out" } };
    // The size first, on a line of its own, then the bounded content; a FIFO would block the read.
    const report = await run(chosen, ["exec", name, "sh", "-c", '[ -e "$1" ] || { echo "no such file" >&2; exit 1; }; [ -f "$1" ] || { echo "not a regular file" >&2; exit 1; }; wc -c < "$1" && head -c "$2" -- "$1"', "sh", posix.join(PROJECT_COPY, path), String(request.reportMaxBytes)], "/", { ...runtimeEnv, timeoutMs: 30_000 });
    if (report.code !== 0) return { result, toolchains: tools, copyErrors, report: { path, error: report.timedOut ? "reading it timed out" : report.stderr.trim().slice(0, 500) || `exit ${report.code}` } };
    const newline = report.stdout.indexOf("\n");
    return { result, toolchains: tools, copyErrors, report: { path, content: report.stdout.slice(newline + 1), bytes: Number(report.stdout.slice(0, newline)) } };
  } finally {
    request.signal?.removeEventListener("abort", abort);
    await aborting;
    await remove();
  }
}
