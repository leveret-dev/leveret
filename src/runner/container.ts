import { execFile, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { accessSync, constants, existsSync, readFileSync } from "node:fs";
import { chmod, chown, lchown, mkdir, readdir, realpath, stat, writeFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Harness, ProcessLauncher } from "./harness.js";
import { HARNESS_CLI_PATHS, HARNESS_PROVIDER_HOSTS } from "./harness-env.js";
import { CONTAINER_HOME, CONTAINER_MCP_DIR, type RunDir } from "./run-dir.js";
import { LSP_ROOT, PYTHON_LINK, TOOLCHAINS, toolchainEnvironment } from "./serena-catalog.js";
import { alive } from "./pools.js";

export type ContainerRuntime = "docker" | "podman";
const RUNTIMES: readonly ContainerRuntime[] = ["podman", "docker"];

/**
 * The harness image, built from `container/` by `npm run container:build`: no harness CLI inside (each comes from
 * the CLI store, src/runner/harness-install.ts). Bump the tag with any change to it, since it is part of the reviewer identity.
 */
export const LEVERET_IMAGE = "leveret-harness:4";
/**
 * Every harness container, update containers included, gets this hostname: Grok names its unpacked runtime after
 * the host, so only the same name lets a review reuse the stored runtime from its read-only mount.
 */
export const CONTAINER_HOSTNAME = "leveret";
/**
 * The volume holding each harness's CLI versions, one folder each (`<harness>-<version>`). Only the store and
 * review-start containers mount it whole; a harness container mounts its version's CLI paths from it read-only.
 */
export const CLI_VOLUME = "leveret-harness-cli";
/** The volume holding Serena, its language servers and their toolchains (`leveret-serena install`); harness containers mount it too. */
export const TOOLS_VOLUME = "leveret-tools";

/** Leveret's package (dist/, node_modules/ and package.json) is mounted here read-only, not baked into the image. */
export const LEVERET_PACKAGE_MOUNT = "/opt/leveret";
/** The package root: two levels above this module, in src/ and dist/ alike. */
export const LEVERET_PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
/** How a harness inside the container starts `leveret-mcp-stdio`. */
export const CONTAINER_MCP_COMMAND = { command: "node", args: [`${LEVERET_PACKAGE_MOUNT}/dist/runner/mcp-stdio-proxy.js`] };

export function onPath(name: string, path = process.env.PATH): boolean {
  return (path ?? "").split(delimiter).some((dir) => {
    try { accessSync(join(dir, name), constants.X_OK); return true; } catch { return false; }
  });
}

/**
 * Picks the container runtime: `--container-runtime` or the first of podman (rootless needs no root-equivalent
 * daemon socket) and docker on PATH.
 */
export function resolveSandbox(options: { runtime?: string }, has: (name: string) => boolean = (name) => onPath(name)): ContainerRuntime {
  if (options.runtime !== undefined) {
    if (!RUNTIMES.includes(options.runtime as ContainerRuntime)) throw new Error(`--container-runtime must be docker or podman, not ${options.runtime}`);
    if (!has(options.runtime)) throw new Error(`--container-runtime ${options.runtime}: ${options.runtime} is not on PATH`);
    return options.runtime as ContainerRuntime;
  }
  const runtime = RUNTIMES.find((name) => has(name));
  if (!runtime) throw new Error("No container runtime found: install Docker or Podman");
  return runtime;
}

/** The uid and gid the harness runs as when the runner runs as root: never root inside the container. */
export const CONTAINER_UID = 10001;

/**
 * The uid of the egress proxy of a container without web access: the only uid whose traffic may leave the
 * container's network namespace (container/net-lock.sh). The harness never runs as it.
 */
export const PROXY_UID = 10002;
/** The proxy's port on the container's loopback. */
export const EGRESS_PROXY_PORT = 3128;
const EGRESS_PROXY_URL = `http://127.0.0.1:${EGRESS_PROXY_PORT}`;
/**
 * The harness environment that sends its traffic through the egress proxy: both spellings, since curl reads
 * only the lowercase http_proxy and some clients only the uppercase names; Node's own fetch needs
 * NODE_USE_ENV_PROXY. A client that ignores them fails closed: its direct traffic is rejected.
 */
export const EGRESS_PROXY_ENV: Readonly<Record<string, string>> = {
  HTTPS_PROXY: EGRESS_PROXY_URL, https_proxy: EGRESS_PROXY_URL, HTTP_PROXY: EGRESS_PROXY_URL, http_proxy: EGRESS_PROXY_URL,
  NO_PROXY: "localhost,127.0.0.1", no_proxy: "localhost,127.0.0.1", NODE_USE_ENV_PROXY: "1",
};

export interface Owner { uid: number; gid: number }

/**
 * Lets the harness read a directory the App cloned as root, and no other host user: group `CONTAINER_UID`, mode
 * 0750. Root keeps owning it, since git refuses a repository another user owns.
 */
export async function shareWithContainer(dir: string): Promise<void> {
  if (process.getuid?.() !== 0) return;
  await chown(dir, 0, CONTAINER_UID);
  await chmod(dir, 0o750);
}

/** Who the harness runs as inside the container, and who must own the run's files for it to use them. */
interface ContainerIdentity {
  /** `uid:gid` for `run --user` and `exec --user`. */
  user: string;
  /** Rootless Podman maps the host user to the same uid inside (`--userns keep-id`). */
  keepId: boolean;
  /** The daemon's CPU count (a VM's or a remote daemon's may differ from this host's); absent under a rootless runtime. */
  cpus?: number;
  /** Set when the run's files must be handed to `CONTAINER_UID` (the runner runs as root). */
  owner?: Owner;
}

/**
 * Rootless Docker: container root is the host user, so the harness runs as 0:0. Rootless Podman: the host
 * user, mapped to the same uid. Otherwise the host user, unless that is root: then the fixed non-root
 * `CONTAINER_UID`, which the run's files are handed to.
 */
export async function containerIdentity(runtime: ContainerRuntime): Promise<ContainerIdentity> {
  const uid = process.getuid?.() ?? 0;
  const gid = process.getgid?.() ?? 0;
  if (runtime === "podman") {
    if ((await runtimeCall(runtime, ["info", "--format", "{{.Host.Security.Rootless}}"])).trim() === "true") return { user: `${uid}:${gid}`, keepId: true };
  } else if ((await runtimeCall(runtime, ["info", "--format", "{{json .SecurityOptions}}"])).includes("rootless")) {
    return { user: "0:0", keepId: false };
  }
  const cpus = Number(await runtimeCall(runtime, ["info", "--format", runtime === "podman" ? "{{.Host.CPUs}}" : "{{.NCPU}}"]));
  if (uid === 0) return { user: `${CONTAINER_UID}:${CONTAINER_UID}`, keepId: false, cpus, owner: { uid: CONTAINER_UID, gid: CONTAINER_UID } };
  return { user: `${uid}:${gid}`, keepId: false, cpus };
}

async function chownTree(root: string, { uid, gid }: Owner): Promise<void> {
  await lchown(root, uid, gid);
  for (const entry of await readdir(root, { recursive: true })) await lchown(join(root, entry), uid, gid);
}

export interface ContainerSpec {
  runtime: ContainerRuntime;
  name: string;
  image: string;
  user: string;
  keepId?: boolean;
  run: RunDir;
  packageDir: string;
  /** `packageDir/node_modules` with symlinks resolved: a link would point at a path the container lacks. */
  nodeModules: string;
  /** The harness CLI: each of `paths` is mounted read-only under the home from folder `name` of `CLI_VOLUME`. */
  cli?: { name: string; paths: readonly string[] };
  /** Set when `TOOLS_VOLUME` exists: it is mounted read-only at `LSP_ROOT`, and this is the container's environment (`harnessToolsEnvironment`). */
  tools?: Record<string, string>;
  limits: ContainerLimits;
}

/**
 * Memory (no swap beyond it) and CPUs of a harness container, in the runtime's notation (`4g`, `2`). Without
 * `cpus`, a rootful runtime gets two, or the daemon's count when lower (Docker refuses a quota above it); a
 * rootless one stays unbounded, since its `cpu` cgroup controller is not delegated by default and the runtime
 * would refuse to start.
 */
export interface ContainerLimits {
  memory: string;
  cpus?: string;
}

/** The container's memory limit in bytes: cgroup v2, then v1; unlimited reads as `max` or a near-2^63 number, no controller as `missing`. */
const MEMORY_MAX = "cat /sys/fs/cgroup/memory.max 2>/dev/null || cat /sys/fs/cgroup/memory/memory.limit_in_bytes 2>/dev/null || echo missing";

/**
 * A runtime that cannot limit memory (rootless on cgroup v1, or without systemd) drops --memory with a warning.
 * The kernel rounds the limit down to a page, so an applied one is at most what was asked for.
 */
async function checkMemoryLimit(runtime: ContainerRuntime, user: string, name: string, memory: string): Promise<void> {
  const memoryMax = (await runtimeCall(runtime, ["exec", "--user", user, name, "sh", "-c", MEMORY_MAX])).trim();
  if (!/^\d+$/.test(memoryMax) || Number(memoryMax) > (memoryBytes(memory) ?? 2 ** 62)) {
    throw new Error(`${runtime} did not apply the container memory limit of ${memory} (the cgroup reports ${JSON.stringify(memoryMax)}): a rootless runtime needs cgroup v2 with systemd`);
  }
}

const DEFAULT_CONTAINER_LIMITS: ContainerLimits = { memory: "4g" };

function withDefaultCpus(limits: ContainerLimits, daemonCpus: number | undefined): ContainerLimits {
  return limits.cpus || !daemonCpus ? limits : { ...limits, cpus: String(Math.min(2, daemonCpus)) };
}

/** The limits a container of `runtime` gets: `limits` with the default CPUs applied, for the run's record. */
export async function effectiveLimits(runtime: ContainerRuntime, limits: ContainerLimits): Promise<ContainerLimits> {
  return withDefaultCpus(limits, (await containerIdentity(runtime)).cpus);
}

/** A size in the runtime's own notation (go-units RAMInBytes, binary units) in bytes; undefined when the runtime would refuse it. */
function memoryBytes(size: string): number | undefined {
  const match = /^(\d+(?:\.\d+)?) ?([kmgtp])?i?b?$/i.exec(size);
  return match ? Math.floor(Number(match[1]) * 1024 ** "bkmgtp".indexOf(match[2]?.toLowerCase() ?? "b")) : undefined;
}

/**
 * The limits `LEVERET_CONTAINER_MEMORY` and `LEVERET_CONTAINER_CPUS` set. The runtime checks their notation, but
 * reads a zero as no limit at all, and rounds memory to whole bytes and CPUs to a quota, so a value that would
 * round to zero (`0.5` bytes, `1e-12` CPUs) is refused here: memory below 1 byte, CPUs below 0.01.
 */
export function containerLimits(env: Record<string, string | undefined>): ContainerLimits {
  const memory = env.LEVERET_CONTAINER_MEMORY || DEFAULT_CONTAINER_LIMITS.memory;
  const cpus = env.LEVERET_CONTAINER_CPUS;
  const bytes = memoryBytes(memory);
  if (bytes !== undefined && bytes < 1) {
    throw new Error(`LEVERET_CONTAINER_MEMORY must be at least 1 byte, not ${JSON.stringify(memory)}`);
  }
  if (cpus && !(Number(cpus) >= 0.01 && Number.isFinite(Number(cpus)))) throw new Error(`LEVERET_CONTAINER_CPUS must be at least 0.01, not ${JSON.stringify(cpus)}`);
  return cpus ? { memory, cpus } : { memory };
}

export function volume(source: string, target: string, readOnly: boolean): string[] {
  // `-v` splits on ':'; refuse instead of mounting something else.
  if (source.includes(":") || target.includes(":")) throw new Error(`cannot mount a path containing ':': ${source}`);
  return ["-v", `${source}:${target}${readOnly ? ":ro" : ""}`];
}

/** A review's harness CLI (`latestClis`): its folder in `CLI_VOLUME` and the digest of its files. */
export interface HarnessCli { name: string; sha256: string }

/** Every proper ancestor of the given paths under the home, parents first. */
function ancestors(paths: readonly string[]): string[] {
  return [...new Set(paths.flatMap((path) => path.split("/").slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join("/"))))].sort();
}

/** The `run` argv of the long-lived harness container: no capabilities, read-only root, only the run's mounts. */
export function runArgs(spec: ContainerSpec): string[] {
  const { run, cli } = spec;
  return [
    "run", "-d", "--rm", "--init", "--pull", "never", "--name", spec.name, ...ownerLabel(), "--hostname", CONTAINER_HOSTNAME,
    ...operatorContainerArgs(),
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", spec.user,
    ...(spec.keepId ? ["--userns", "keep-id"] : []),
    // A hostile checkout can make the harness fork, fill /tmp or read without end (a file linked to /dev/zero): the
    // processes, /tmp and memory (with no swap past it) are bounded, so the host's are not exhausted. /tmp is
    // executable, as the home is: analysis tools installed there (a Python virtual environment) must run.
    "--read-only", "--tmpfs", "/tmp:size=1g,exec", "--pids-limit", "1024",
    "--memory", spec.limits.memory, "--memory-swap", spec.limits.memory,
    ...(spec.limits.cpus ? ["--cpus", spec.limits.cpus] : []),
    // The home is writable (the harness keeps its transcripts there); the working directory beneath it is not, so the
    // harness can neither rewrite Leveret's instructions nor the checkout. The socket's directory is read-only so it
    // cannot be replaced; connecting to a Unix socket needs write permission on the socket, which a read-only
    // mount does not remove.
    ...volume(run.home, CONTAINER_HOME, false),
    // Renaming an ancestor of a CLI or instructions mount would carry the mount away and free its path for a
    // planted command or instructions; each ancestor is mounted onto itself, and rename(2) refuses a mount point (EBUSY).
    ...ancestors([...(cli?.paths ?? []), ...run.pinned]).flatMap((path) => volume(join(run.home, path), `${CONTAINER_HOME}/${path}`, false)),
    // The instructions a harness loads from its home are Leveret's, whatever an earlier phase wrote there.
    ...run.pinned.flatMap((path) => volume(join(run.dir, "pinned", path), `${CONTAINER_HOME}/${path}`, true)),
    // Docker 26 or later, or a Podman with volume subpaths.
    ...(cli ? cli.paths.flatMap((path) => ["--mount", `type=volume,src=${CLI_VOLUME},dst=${CONTAINER_HOME}/${path},${spec.runtime === "podman" ? "subpath" : "volume-subpath"}=${cli.name}/${path},readonly`]) : []),
    ...volume(run.work, `${CONTAINER_HOME}/work`, true),
    ...volume(run.checkout, `${CONTAINER_HOME}/work/project`, true),
    ...Object.entries(run.docs).flatMap(([name, path]) => volume(path, `${CONTAINER_HOME}/work/docs/${name}`, true)),
    ...volume(run.mcpDir, CONTAINER_MCP_DIR, true),
    // Only what leveret-mcp-stdio needs: no source, tests or other files of the package.
    ...volume(join(spec.packageDir, "dist"), `${LEVERET_PACKAGE_MOUNT}/dist`, true),
    ...volume(spec.nodeModules, `${LEVERET_PACKAGE_MOUNT}/node_modules`, true),
    ...volume(join(spec.packageDir, "package.json"), `${LEVERET_PACKAGE_MOUNT}/package.json`, true),
    // The toolchains for analysis that runs no checkout code; the values are paths and switches, no secrets.
    ...(spec.tools ? [...TOOLS_MOUNT, ...Object.entries(spec.tools).flatMap(([name, value]) => ["-e", `${name}=${value}`])] : []),
    spec.image, "sleep", "infinity",
  ];
}

/**
 * A harness container's environment for the tools volume's toolchains (`toolchainEnvironment`): their PATH after
 * the harness CLIs', cargo's registry in the writable home, and the offline switches only without web access, so
 * analysis (`go vet`) can fetch a module's dependencies when the web is on. `GOTOOLCHAIN=local` stays: a reviewed
 * go.mod must not make Go download and run another toolchain.
 */
export function harnessToolsEnvironment(web: "on" | "off"): Record<string, string> {
  const env = toolchainEnvironment();
  if (web === "on") {
    delete env.GOPROXY;
    delete env.CARGO_NET_OFFLINE;
  }
  // Go makes its module cache read-only, which would stop the run directory's removal.
  return { ...env, CARGO_HOME: `${CONTAINER_HOME}/.cargo`, GOFLAGS: "-modcacherw", PATH: `${CONTAINER_HOME}/.local/bin:${env.PATH}` };
}

/**
 * The tools volume's toolchains a harness container gets: `TOOLCHAINS` names whose command is installed, then
 * `python` (`PYTHON_LINK`) and `uv`. None without the volume; a failed probe fails, rather than record an empty list.
 */
export async function availableToolchains(runtime: ContainerRuntime, image = LEVERET_IMAGE): Promise<string[]> {
  if (!(await toolsVolumeExists(runtime))) return [];
  const commands: Record<string, string> = {
    ...Object.fromEntries(Object.entries(TOOLCHAINS).map(([name, toolchain]) => [name, `${toolchain.path[0]}/${toolchain.command}`])),
    python: PYTHON_LINK,
    uv: `${LSP_ROOT}/bin/uv`,
  };
  const found = await runtimeCall(runtime, [
    "run", "--rm", "--pull", "never", "--network", "none", ...TOOLS_MOUNT, image,
    "sh", "-c", 'for command; do [ ! -x "$command" ] || echo "$command"; done', "sh", ...Object.values(commands),
  ]);
  const present = found.split("\n");
  return Object.keys(commands).filter((name) => present.includes(commands[name]!));
}

const TOOLS_MOUNT = ["--mount", `type=volume,src=${TOOLS_VOLUME},dst=${LSP_ROOT},readonly`];

/** A missing named volume would be created empty by a `run` that mounts it. */
const toolsVolumeExists = (runtime: ContainerRuntime): Promise<boolean> => runtimeCall(runtime, ["volume", "inspect", TOOLS_VOLUME]).then(() => true, () => false);

/**
 * The `run` argv of the helper that blocks local networks: it joins the harness container's network
 * namespace with NET_ADMIN, installs the rules (container/net-lock.sh) and exits, so the harness
 * container itself never holds a capability that could undo them.
 */
export function netLockArgs(spec: Pick<ContainerSpec, "name" | "image">, hostAddresses: string[], proxyUid?: number): string[] {
  return [
    "run", "--rm", "--pull", "never", "--network", `container:${spec.name}`,
    "--cap-drop", "ALL", "--cap-add", "NET_ADMIN", "--cap-add", "NET_RAW", "--security-opt", "no-new-privileges", "--user", "0:0",
    ...(proxyUid !== undefined ? ["-e", `LEVERET_PROXY_UID=${proxyUid}`] : []),
    spec.image, "sh", "/opt/net-lock.sh", ...hostAddresses,
  ];
}

/**
 * The `run` argv of the egress proxy (src/runner/egress-proxy.ts) of a container without web access: a sidecar in
 * the harness container's network namespace, as `PROXY_UID`, with no capabilities and only Leveret's built
 * package mounted. Under rootless Podman it keeps the default user namespace, as the net-lock helper does, so
 * the uid its rules name is this one.
 */
export function egressProxyArgs(spec: Pick<ContainerSpec, "name" | "image" | "packageDir">, allow: readonly string[]): string[] {
  return [
    "run", "-d", "--rm", "--init", "--pull", "never", "--name", `${spec.name}-egress`, ...ownerLabel(), "--network", `container:${spec.name}`,
    ...operatorContainerArgs(),
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", `${PROXY_UID}:${PROXY_UID}`,
    "--read-only", "--pids-limit", "64", "--memory", "256m", "--memory-swap", "256m",
    ...volume(join(spec.packageDir, "dist"), `${LEVERET_PACKAGE_MOUNT}/dist`, true),
    ...volume(join(spec.packageDir, "package.json"), `${LEVERET_PACKAGE_MOUNT}/package.json`, true),
    spec.image, "node", `${LEVERET_PACKAGE_MOUNT}/dist/runner/egress-proxy.js`, String(EGRESS_PROXY_PORT), ...allow,
  ];
}

/** Waits, as the harness user, until the egress proxy accepts connections on the container's loopback. */
const PROXY_READY = 'const net = require("node:net"); const until = Date.now() + 15000; '
  + 'const attempt = () => net.connect(Number(process.argv[1]), "127.0.0.1").on("connect", function () { this.destroy(); process.exit(0); })'
  + '.on("error", () => Date.now() < until ? setTimeout(attempt, 100) : process.exit(1)); attempt();';

/** The host's own IPv4 addresses: the bridge reaches the host through any of them, public ones included. */
function hostAddresses(): string[] {
  return Object.values(networkInterfaces()).flat().filter((a) => a && a.family === "IPv4" && !a.internal).map((a) => a!.address);
}

// Writes the shell's pid, then becomes the command, so the pid is the command's.
const PID_WRAPPER = 'echo $$ > "$0" && exec "$@"';

/**
 * The `exec` argv of one harness process and the environment of the `exec` client. Values never go on the
 * argv (`ps` shows it): each variable is named with `-e NAME`, which the client reads from its own environment.
 * `PATH` stays the container's (`runArgs`); `HOME` is a fixed container path and goes by value, since the client needs its own.
 */
export function execArgs(
  spec: Pick<ContainerSpec, "name" | "user">, command: string, args: string[], options: { cwd: string; env: Record<string, string> }, pidFile: string,
): { argv: string[]; env: Record<string, string> } {
  const forwarded = Object.entries(options.env).filter(([name]) => name !== "PATH" && name !== "HOME");
  return {
    argv: [
      "exec", "-i", "--user", spec.user, "-w", options.cwd,
      ...(options.env.HOME ? ["-e", `HOME=${options.env.HOME}`] : []),
      ...forwarded.flatMap(([name]) => ["-e", name]),
      spec.name, "sh", "-c", PID_WRAPPER, pidFile, command, ...args,
    ],
    env: { ...(process.env as Record<string, string>), ...Object.fromEntries(forwarded) },
  };
}

/** Starts processes inside the container. */
export function containerLauncher(spec: Pick<ContainerSpec, "runtime" | "name" | "user">): ProcessLauncher {
  return {
    spawn(command, args, options) {
      const pidFile = `/tmp/leveret-${randomBytes(6).toString("hex")}.pid`;
      const { argv, env } = execArgs(spec, command, args, options, pidFile);
      const child = spawn(spec.runtime, argv, { env, stdio: ["pipe", "pipe", "pipe"] });
      const killClient = child.kill.bind(child);
      // Killing the exec client leaves the process inside the container running, so the signal goes there.
      child.kill = (signal: NodeJS.Signals | number = "SIGTERM") => {
        if (child.exitCode !== null || child.signalCode !== null) return false;
        const name = typeof signal === "number" ? String(signal) : signal.replace(/^SIG/, "");
        spawn(spec.runtime, ["exec", spec.name, "sh", "-c", 'kill -"$1" "$(cat "$2")"', "sh", name, pidFile], { stdio: "ignore" }).on("error", () => {});
        return name === "KILL" || name === "9" ? killClient("SIGKILL") : true;
      };
      return child;
    },
  };
}

const startListeners = new Set<(name: string) => void>();
/** Hears of each container as it is tracked, however briefly it lives; returns the unsubscription. */
export function onContainerStarted(listener: (name: string) => void): () => void {
  startListeners.add(listener);
  return () => startListeners.delete(listener);
}
const live = new class extends Map<string, ContainerRuntime> {
  override set(name: string, runtime: ContainerRuntime): this {
    for (const listener of startListeners) listener(name);
    return super.set(name, runtime);
  }
}();
export const liveContainerNames = (): string[] => [...live.keys()];
/** Signals the process handles itself (the App server drains on SIGTERM and reloads on SIGHUP): they remove no container. */
const ownedSignals = new Set<NodeJS.Signals>();

/** Leaves `signals` to the process: a container it tracks is then removed at exit only, never on those signals. Call it before any container is tracked. */
export function ownSignals(...signals: NodeJS.Signals[]): void {
  for (const signal of signals) ownedSignals.add(signal);
}

const operatorLabel = (id: string | undefined): string | undefined =>
  id && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id) ? `io.leveret.operator-run=${id}` : undefined;

export function operatorContainerArgs(id = process.env.LEVERET_OPERATOR_RUN_ID): string[] {
  const label = operatorLabel(id);
  return label ? ["--label", label] : [];
}

/** Fallback cleanup if an operator-cancelled runner had to be force-killed. */
export async function removeOperatorContainers(runtime: ContainerRuntime, id: string): Promise<void> {
  const label = operatorLabel(id);
  if (!label) throw new Error("invalid operator review ID");
  const options = { timeout: 10_000 };
  const { stdout } = await run(runtime, ["ps", "--all", "--quiet", "--filter", `label=${label}`], options);
  const containers = stdout.trim().split("\n").filter((value) => /^[a-f0-9]{12,64}$/.test(value));
  if (containers.length) await run(runtime, ["rm", "-f", ...containers], options);
}
const signalCleanups = new Set<() => Promise<void>>();
const starting = new Set<Promise<string>>();
let exitHooked = false;
let stopping = false;

function removeLive(clear = true): void {
  // Newest first: an egress proxy shares its harness container's network namespace, and Podman refuses to remove the harness container before it.
  for (const [name, runtime] of [...live].reverse()) spawnSync(runtime, ["rm", "-f", name], { stdio: "ignore" });
  if (clear) live.clear();
}

/**
 * Containers left running would sleep forever: remove them when the process exits or is signalled. On a signal,
 * the registered cleanups (`onSignal`) run after that.
 */
function hookExit(): void {
  if (exitHooked) return;
  exitHooked = true;
  process.once("exit", () => removeLive());
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    if (ownedSignals.has(signal)) continue;
    process.on(signal, function stopContainers() {
      // The App owns SIGHUP when it uses it to reload configuration.
      if (signal === "SIGHUP" && process.listenerCount(signal) > 1) return;
      if (stopping) return;
      stopping = true;
      removeLive(false);
      void Promise.allSettled([...starting, ...[...signalCleanups].map((cleanup) => cleanup())]).then(() => {
        removeLive();
        process.off(signal, stopContainers);
        if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
      });
    });
  }
}

/** Runs `cleanup` when the process is signalled, after its containers are removed; returns the unregistration. */
export function onSignal(cleanup: () => Promise<void>): () => void {
  hookExit();
  signalCleanups.add(cleanup);
  return () => signalCleanups.delete(cleanup);
}

/** Tracks a container started detached, so it is removed if the process exits first; returns its removal. */
export function trackContainer(name: string, runtime: ContainerRuntime, observe?: (name: string) => () => void): () => Promise<void> {
  live.set(name, runtime);
  hookExit();
  const finished = observe?.(name);
  return async () => {
    try { if (live.delete(name)) await runtimeCall(runtime, ["rm", "-f", name]).catch(() => {}); }
    finally { finished?.(); }
  };
}

/** A detached start can still create its container after the first signal cleanup pass. */
export async function startDetachedContainer(runtime: ContainerRuntime, args: string[]): Promise<string> {
  if (stopping) throw new Error("container runtime is stopping");
  const start = runtimeCall(runtime, args);
  starting.add(start);
  try { return await start; }
  finally { starting.delete(start); }
}

export interface Container {
  runtime: ContainerRuntime;
  name: string;
  launcher: ProcessLauncher;
  /** Who must own a file the harness writes to, such as a phase's MCP socket; unset when the host user does. */
  owner?: Owner;
  /** Set without web access: what the egress proxy lets through. */
  egress?: { allow: string[] };
  stop(): Promise<void>;
}

export interface StartContainerOptions {
  runtime: ContainerRuntime;
  /** Each harness runs in a container of its own. */
  harness: Harness["id"];
  run: RunDir;
  /** The review's harness CLI (`latestClis`), which the container mounts read-only. */
  cli?: HarnessCli;
  image?: string;
  packageDir?: string;
  /** `off`: only the egress proxy's allowlist is reachable (default `on`). */
  web?: "on" | "off";
  /** Overrides the built-in provider hosts for this container. */
  providerHosts?: readonly string[];
  /** Further allowlist entries (`host` or `host:port`) for the egress proxy, after the harness's provider hosts. */
  allow?: readonly string[];
  /** Default `DEFAULT_CONTAINER_LIMITS`. */
  limits?: ContainerLimits;
}

const run = promisify(execFile);

export async function runtimeCall(runtime: ContainerRuntime, args: string[], maxBuffer = 1 << 20): Promise<string> {
  try {
    return (await run(runtime, args, { maxBuffer })).stdout;
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr?.trim();
    throw new Error(`${runtime} ${args[0]} failed: ${stderr || (error as Error).message}`);
  }
}

// Linux names each boot: after a reboot an owner's pid may name another process
const BOOT = ((): string => {
  try {
    return readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim();
  } catch {
    return "";
  }
})();

/**
 * Labels a container with the process that starts it (the App server, a runner, a CLI review) as `<pid>@<boot>`,
 * so a server's start removes only the containers of an owner that is gone.
 */
const ownerLabel = (): string[] => ["--label", `leveret.owner=${process.pid}@${BOOT}`];

/**
 * Removes every container whose owner process is gone, as a server that died mid-review leaves them; another live
 * server's, or a CLI review's, stay. Egress proxies go first, as Podman refuses to remove a container whose network
 * namespace another one shares. Returns the names it removed.
 */
export async function removeLeftoverContainers(runtime: ContainerRuntime): Promise<string[]> {
  // Docker prints labels as `k=v,k=v`, Podman as `map[k:v k:v]`
  const owned = /^(leveret-\S+) .*\bleveret\.owner[=:](\d+)@([\w-]*)/;
  const list = async (): Promise<string[]> => (await runtimeCall(runtime, ["ps", "-a", "--filter", "label=leveret.owner", "--format", "{{.Names}} {{.Labels}}"]))
    .split("\n").flatMap((line) => {
      const match = owned.exec(line);
      return match && (match[3] !== BOOT || !alive(Number(match[2]))) ? [match[1]!] : [];
    });
  const names = (await list()).sort((a, b) => Number(b.endsWith("-egress")) - Number(a.endsWith("-egress")));
  const removed: string[] = [];
  const failed: string[] = [];
  for (const name of names) await runtimeCall(runtime, ["rm", "-f", name]).then(() => removed.push(name), () => failed.push(name));
  // a --rm container can go away between the listing and its removal: only one still listed failed
  const left = failed.length > 0 ? (await list()).filter((name) => failed.includes(name)) : [];
  if (left.length > 0) throw new Error(`could not remove containers: ${left.join(", ")}`);
  return removed;
}

/** Find the `node_modules` directory that holds Leveret's runtime dependencies (local or hoisted by npm/npx). */
export async function resolveNodeModules(packageDir: string): Promise<string> {
  const local = join(packageDir, "node_modules");
  const hasSdk = async (dir: string) => {
    try {
      await stat(join(dir, "@modelcontextprotocol", "sdk"));
      return true;
    } catch {
      return false;
    }
  };
  if (await hasSdk(local)) return await realpath(local);
  for (let dir = dirname(packageDir); ; dir = dirname(dir)) {
    const candidate = basename(dir) === "node_modules" ? dir : join(dir, "node_modules");
    if (await hasSdk(candidate)) return await realpath(candidate);
    if (dir === dirname(dir)) break;
  }
  return await realpath(local);
}

/**
 * Starts the review's container, then locks its network; nothing runs in it before the lock is in place.
 * When the harness runs as `CONTAINER_UID`, the run's home, work/ and socket directory are handed to it first.
 */
export async function startContainer(options: StartContainerOptions): Promise<Container> {
  const { runtime, run } = options;
  const image = options.image ?? LEVERET_IMAGE;
  const packageDir = options.packageDir ?? LEVERET_PACKAGE_DIR;
  const web = options.web ?? "on";
  for (const script of ["mcp-stdio-proxy.js", ...(web === "off" ? ["egress-proxy.js"] : [])]) {
    const path = join(packageDir, "dist/runner", script);
    if (!existsSync(path)) throw new Error(`${path} is missing: build Leveret with \`npm run build\``);
  }
  await runtimeCall(runtime, ["image", "inspect", image]).catch((error: Error) => {
    // Docker says "No such image", Podman "image not known"; anything else (a stopped daemon) is reported as it is.
    if (/no such image|image not known/i.test(error.message)) throw new Error(`container image ${image} not found: build it with \`npm run container:build\``);
    throw error;
  });
  const identity = await containerIdentity(runtime);
  // Under rootless Podman's keep-id the host uid is the uid inside too, so the check holds there as well.
  if (web === "off" && identity.user.split(":")[0] === String(PROXY_UID)) {
    throw new Error(`the harness would run as uid ${PROXY_UID}, the egress proxy's: run Leveret as another user to review without web access`);
  }
  const tools = await toolsVolumeExists(runtime) ? harnessToolsEnvironment(web) : undefined;
  // A login shell (`bash -lc`) resets PATH from /etc/profile, then reads this.
  if (tools) await writeFile(join(run.home, ".profile"), `export PATH='${tools.PATH}':"$PATH"\n`, { mode: 0o644 });
  if (identity.owner) {
    // A mount shows its source directory's own mode: the checkout and docs are not Leveret's to hand over.
    for (const path of [run.checkout, ...Object.values(run.docs)]) {
      const { mode, gid } = await stat(path);
      if ((mode & 0o005) !== 0o005 && (gid !== CONTAINER_UID || (mode & 0o050) !== 0o050)) throw new Error(`the harness runs as uid ${CONTAINER_UID} when Leveret runs as root, and cannot read ${path}: make it readable by others (chmod o+rx) or run Leveret as another user`);
    }
    // The pinned instructions too: only read-only mounts expose them, and a restrictive umask leaves them root's alone.
    for (const dir of [run.home, run.work, run.mcpDir, ...(run.pinned.length ? [join(run.dir, "pinned")] : [])]) await chownTree(dir, identity.owner);
  }
  // The CLI's paths are mounted read-only over the home, at mount points made here.
  let cli: ContainerSpec["cli"];
  if (options.cli) {
    const paths = HARNESS_CLI_PATHS[options.harness];
    for (const path of paths) {
      const made = await mkdir(join(run.home, path), { recursive: true });
      if (made && identity.owner) await chownTree(made, identity.owner);
    }
    cli = { name: options.cli.name, paths };
  }
  const spec: ContainerSpec = {
    runtime, image, run, packageDir,
    keepId: identity.keepId,
    name: `leveret-${randomBytes(6).toString("hex")}`,
    user: identity.user,
    nodeModules: await resolveNodeModules(packageDir),
    cli,
    ...(tools ? { tools } : {}),
    limits: withDefaultCpus(options.limits ?? DEFAULT_CONTAINER_LIMITS, identity.cpus),
  };
  const allow = web === "off" ? [...(options.providerHosts ?? HARNESS_PROVIDER_HOSTS[options.harness]), ...(options.allow ?? [])] : undefined;
  const sidecar = `${spec.name}-egress`;
  live.set(spec.name, runtime);
  hookExit();
  const stop = async () => {
    // The proxy shares the harness container's network namespace: it goes first.
    if (live.delete(sidecar)) await runtimeCall(runtime, ["rm", "-f", sidecar]).catch(() => {});
    if (!live.delete(spec.name)) return;
    await runtimeCall(runtime, ["rm", "-f", spec.name]).catch(() => {});
  };
  try {
    await startDetachedContainer(runtime, runArgs(spec));
    await runtimeCall(runtime, netLockArgs(spec, hostAddresses(), allow ? PROXY_UID : undefined));
    await checkMemoryLimit(runtime, spec.user, spec.name, spec.limits.memory);
    if (allow) {
      // Tracked before it starts: a signal or a failure during `run` must not leave it behind.
      live.set(sidecar, runtime);
      await startDetachedContainer(runtime, egressProxyArgs(spec, allow));
      await runtimeCall(runtime, ["exec", "--user", spec.user, spec.name, "node", "-e", PROXY_READY, String(EGRESS_PROXY_PORT)])
        .catch((error: Error) => { throw new Error(`the egress proxy did not start: ${error.message}`); });
    }
  } catch (error) {
    await stop();
    throw error;
  }
  return { runtime, name: spec.name, launcher: containerLauncher(spec), ...(identity.owner ? { owner: identity.owner } : {}), ...(allow ? { egress: { allow } } : {}), stop };
}

/** Where Serena sees the project inside its container: `cp --parents` keeps the checkout's mount path under it. */
export const SERENA_PROJECT = "/tmp/leveret-project/leveret-checkout";

/**
 * Builds the project Serena opens inside its container: a tree of symlinks to the read-only checkout's regular files,
 * without the checkout's own .serena (never configuration), its symlinks, or the directories `sourceFiles` skips,
 * plus Leveret's project.yml; and a fresh Serena home whose language servers are the volume's. Their directories are a
 * symlink tree in tmpfs, since some servers write next to their own files (JDTLS workspaces, lua-language-server logs).
 * One find pass: `cp -s --parents` creates each link's directories itself, whatever the batch order, and writable
 * whatever the checkout's modes (`--no-preserve=mode`).
 */
export const SERENA_SETUP = `set -eu
mkdir -p ${SERENA_PROJECT}/.serena /tmp/home
find /leveret-checkout \\( -name .git -o -name .serena \\) -prune \\
  -o -type d \\( -name node_modules -o -name vendor -o -name dist -o -name build -o -name target -o -name .venv \\) -prune \\
  -o -type f -exec cp -s --parents --no-preserve=mode -t /tmp/leveret-project {} +
cp /config/project.yml ${SERENA_PROJECT}/.serena/project.yml
cp /config/serena_config.yml /tmp/home/serena_config.yml
cp -rs /lsp/home/language_servers /tmp/home/language_servers
# lua-language-server logs next to its real path, so it runs from a copy.
cd /
lua=/tmp/home/language_servers/static/LuaLanguageServer/lua/bin/lua-language-server
[ ! -L "$lua" ] || cp --remove-destination "$(readlink -f "$lua")" "$lua"
`;

export interface SerenaContainer {
  name: string;
  user: string;
  /** Runs a command in it as the review's user and returns its stdout. */
  exec(args: readonly string[]): Promise<string>;
  stop(): Promise<void>;
}

/**
 * Starts a review's Serena container: no network and no capabilities, a read-only root, the checkout, Leveret's
 * generated config and the tools volume mounted read-only, and only /tmp writable. `SERENA_SETUP` then builds its
 * project, once the config is written. Language servers that build or
 * load checkout code run here, never on the host.
 */
export async function startSerenaContainer(runtime: ContainerRuntime, options: { checkout: string; configDir: string; limits?: ContainerLimits }): Promise<SerenaContainer> {
  const identity = await containerIdentity(runtime);
  const limits = withDefaultCpus(options.limits ?? DEFAULT_CONTAINER_LIMITS, identity.cpus);
  const name = `leveret-serena-${randomBytes(6).toString("hex")}`;
  live.set(name, runtime);
  hookExit();
  const stop = async () => {
    if (live.delete(name)) await runtimeCall(runtime, ["rm", "-f", name]).catch(() => {});
  };
  try {
    await startDetachedContainer(runtime, [
      "run", "-d", "--rm", "--init", "--pull", "never", "--name", name,
      ...ownerLabel(), ...operatorContainerArgs(),
      "--network", "none", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", identity.user,
      ...(identity.keepId ? ["--userns", "keep-id"] : []),
      // Language servers keep caches and unpack helpers under /tmp (the home), and some run what they unpack there.
      "--read-only", "--tmpfs", "/tmp:size=4g,exec", "--pids-limit", "2048",
      "--memory", limits.memory, "--memory-swap", limits.memory, ...(limits.cpus ? ["--cpus", limits.cpus] : []),
      ...TOOLS_MOUNT,
      ...volume(options.checkout, "/leveret-checkout", true),
      ...volume(options.configDir, "/config", true),
      LEVERET_IMAGE, "sleep", "infinity",
    ]);
    await checkMemoryLimit(runtime, identity.user, name, limits.memory);
  } catch (error) {
    await stop();
    throw error;
  }
  return { name, user: identity.user, exec: (args) => runtimeCall(runtime, ["exec", "--user", identity.user, name, ...args], 16 << 20), stop };
}
