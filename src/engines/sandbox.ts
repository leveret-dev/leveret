import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { run, runStreaming, type ExecResult, type ExecutableIdentity } from "../exec.js";
import {
  CONTAINER_UID, containerIdentity, DEFAULT_CONTAINER_LIMITS, EGRESS_PROXY_ENV, EGRESS_PROXY_PORT, egressProxyArgs, hostAddresses, LEVERET_IMAGE, LEVERET_PACKAGE_DIR,
  netLockArgs, PROXY_READY, PROXY_UID, resolveSandbox, runtimeCall, TOOLS_VOLUME, trackContainer, volume, type ContainerIdentity, type ContainerRuntime,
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
 * The directories a command needs: each path, and the git directory a linked worktree's `.git` file points to. Paths
 * keep the spelling callers use for working directories and arguments, symlinked components included.
 */
export function engineMounts(paths: readonly string[]): string[] {
  const mounts = new Set<string>();
  for (const given of paths) {
    const path = resolve(given);
    if (!existsSync(path)) continue;
    mounts.add(path);
    const dotGit = join(path, ".git");
    if (existsSync(dotGit) && statSync(dotGit).isFile()) {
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
export async function engineSandbox(paths: readonly string[], runtime?: ContainerRuntime): Promise<EngineSandbox | { missing: string }> {
  try {
    const chosen = runtime ?? defaultRuntime();
    const engines = await toolsEngines(chosen);
    const id = await sandboxIdentity(chosen);
    const dirs = engineMounts(paths);
    const unreadable = unreadableMount(id, dirs);
    if (unreadable) return { missing: unreadable };
    const mounts = dirs.flatMap((path) => volume(path, path, true));
    return {
      engines,
      run: (cmd, args, cwd, options) => options?.egress?.length ? runWithEgress(chosen, id, mounts, cmd, args, cwd, options.egress) : runOffline(chosen, id, mounts, cmd, args, cwd),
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

function confinement(id: ContainerIdentity, mounts: string[]): string[] {
  const memory = DEFAULT_CONTAINER_LIMITS.memory;
  return [
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", id.user, ...(id.keepId ? ["--userns", "keep-id"] : []),
    "--read-only", "--tmpfs", "/tmp:size=2g,exec", "--pids-limit", "512", "--memory", memory, "--memory-swap", memory,
    "--mount", `type=volume,src=${TOOLS_VOLUME},dst=${LSP_ROOT},readonly`, ...mounts,
  ];
}

export const engineEnvironmentArgs = (extra?: Record<string, string>): string[] => Object.entries({ ...ENGINE_ENVIRONMENT, ...extra }).flatMap(([key, value]) => ["-e", `${key}=${value}`]);

// The runtime client keeps its own connection settings (DOCKER_HOST and the like), which a sanitized child environment drops.
const runtimeEnv = { env: process.env };

/** Named and tracked, so a timeout or an exit removes it rather than leaving the engine running. */
async function runOffline(runtime: ContainerRuntime, id: ContainerIdentity, mounts: string[], cmd: string, args: string[], cwd: string): Promise<ExecResult> {
  const name = `leveret-engine-${randomBytes(6).toString("hex")}`;
  const remove = trackContainer(name, runtime);
  try {
    return await run(runtime, ["run", "--rm", "--init", "--pull", "never", "--name", name, "--network", "none", ...confinement(id, mounts), "-w", cwd, ...engineEnvironmentArgs(), LEVERET_IMAGE, cmd, ...args], "/", runtimeEnv);
  } finally {
    await remove();
  }
}

/**
 * A container with a network, locked like a review's without web access (container/net-lock.sh): only the egress
 * proxy's uid leaves it, and the proxy lets through only `egress`.
 */
async function runWithEgress(runtime: ContainerRuntime, id: ContainerIdentity, mounts: string[], cmd: string, args: string[], cwd: string, egress: readonly string[]): Promise<ExecResult> {
  if (id.user.split(":")[0] === String(PROXY_UID)) throw new Error(`the engine would run as uid ${PROXY_UID}, the egress proxy's: run Leveret as another user`);
  const proxy = join(LEVERET_PACKAGE_DIR, "dist/runner/egress-proxy.js");
  if (!existsSync(proxy)) throw new Error(`${proxy} is missing: build Leveret with \`npm run build\``);
  const spec = { name: `leveret-engine-${randomBytes(6).toString("hex")}`, image: LEVERET_IMAGE, packageDir: LEVERET_PACKAGE_DIR };
  const removeEngine = trackContainer(spec.name, runtime);
  let removeProxy = async () => {};
  try {
    await runtimeCall(runtime, ["run", "-d", "--rm", "--init", "--pull", "never", "--name", spec.name, ...confinement(id, mounts), LEVERET_IMAGE, "sleep", "infinity"]);
    await runtimeCall(runtime, netLockArgs(spec, hostAddresses(), PROXY_UID));
    removeProxy = trackContainer(`${spec.name}-egress`, runtime);
    await runtimeCall(runtime, egressProxyArgs(spec, egress));
    await runtimeCall(runtime, ["exec", "--user", id.user, spec.name, "node", "-e", PROXY_READY, String(EGRESS_PROXY_PORT)])
      .catch((error: Error) => { throw new Error(`the egress proxy did not start: ${error.message}`); });
    return await run(runtime, ["exec", "--user", id.user, "-w", cwd, ...engineEnvironmentArgs(EGRESS_PROXY_ENV), spec.name, cmd, ...args], "/", runtimeEnv);
  } finally {
    // The proxy shares the engine container's network namespace: it goes first.
    await removeProxy();
    await removeEngine();
  }
}

/** Where a project command's throwaway copy of the checkout lives in its container. */
export const PROJECT_COPY = "/tmp/project";

/** A project command's environment: the tools volume's toolchains, offline, with a home and caches in /tmp. */
const PROJECT_ENVIRONMENT: Readonly<Record<string, string>> = {
  ...toolchainEnvironment(),
  HOME: "/tmp/home",
  XDG_CACHE_HOME: "/tmp/home/.cache",
  CARGO_HOME: "/tmp/home/.cargo",
  // Go makes its module cache read-only, which tmpfs cleanup does not mind, but `go clean` would.
  GOFLAGS: "-modcacherw",
  // The copy belongs to the sandbox's uid, its linked worktree's git directory to another.
  GIT_CONFIG_COUNT: "1",
  GIT_CONFIG_KEY_0: "safe.directory",
  GIT_CONFIG_VALUE_0: "*",
};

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
}

export interface ProjectCommandResult {
  result: ExecResult;
  report?: { path: string; content: string; truncated: boolean } | { path: string; error: string };
}

/**
 * Runs a command of the reviewed project (its tests, a build) in a fresh container of its own, confined like an
 * engine's and without network, on a writable copy of `checkout` in the container's /tmp that goes with it. The
 * container gets no credentials, no run directory and no MCP socket: only the checkout, read-only, and the tools volume.
 */
export async function runProjectCommand(checkout: string, request: ProjectCommand, runtime?: ContainerRuntime): Promise<ProjectCommandResult> {
  const chosen = runtime ?? defaultRuntime();
  // A missing named volume would be created empty by the run below.
  await runtimeCall(chosen, ["volume", "inspect", TOOLS_VOLUME]).catch(() => {
    throw new Error(`no ${TOOLS_VOLUME} volume: run \`leveret-serena install\``);
  });
  const id = await sandboxIdentity(chosen);
  const dirs = engineMounts([checkout]);
  const unreadable = unreadableMount(id, dirs);
  if (unreadable) throw new Error(unreadable);
  const name = `leveret-project-${randomBytes(6).toString("hex")}`;
  const remove = trackContainer(name, chosen);
  try {
    await runtimeCall(chosen, [
      "run", "-d", "--rm", "--init", "--pull", "never", "--name", name, "--network", "none",
      ...confinement(id, dirs.flatMap((path) => volume(path, path, true))),
      ...Object.entries(PROJECT_ENVIRONMENT).flatMap(([key, value]) => ["-e", `${key}=${value}`]),
      LEVERET_IMAGE, "sleep", "infinity",
    ]);
    // Ownership cannot be kept as a non-root user, and need not be.
    await runtimeCall(chosen, ["exec", name, "sh", "-c", 'mkdir -p "$HOME" && cp -R --preserve=mode,timestamps -- "$1/." "$2"', "sh", resolve(checkout), PROJECT_COPY]);
    const result = await runStreaming(chosen, ["exec", "-w", posix.join(PROJECT_COPY, request.cwd), name, request.command, ...request.args], "/", {
      ...runtimeEnv, timeoutMs: request.timeoutMs, maxBuffer: request.maxBuffer,
    });
    if (request.report === undefined) return { result };
    const path = request.report;
    const report = await run(chosen, ["exec", name, "head", "-c", String(request.reportMaxBytes + 1), "--", posix.join(PROJECT_COPY, path)], "/", { ...runtimeEnv, timeoutMs: 30_000 });
    if (report.code !== 0) return { result, report: { path, error: report.stderr.trim().slice(0, 500) || `exit ${report.code}` } };
    const bytes = Buffer.from(report.stdout);
    return { result, report: { path, content: bytes.subarray(0, request.reportMaxBytes).toString("utf8"), truncated: bytes.length > request.reportMaxBytes } };
  } finally {
    await remove();
  }
}
