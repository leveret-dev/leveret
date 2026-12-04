import { execFile, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { accessSync, constants, existsSync } from "node:fs";
import { chmod, chown, lchown, lstat, mkdir, readdir, realpath, stat } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Harness, ProcessLauncher } from "./harness.js";
import { HARNESS_CLI_PATHS, HARNESS_PROVIDER_HOSTS, HARNESS_WRITABLE_HOME } from "./harness-env.js";
import { CONTAINER_HOME, CONTAINER_MCP_DIR, type RunDir, type Sandbox } from "./run-dir.js";

export type ContainerRuntime = "docker" | "podman";
const RUNTIMES: readonly ContainerRuntime[] = ["podman", "docker"];

/**
 * The harness image, built from `container/` by `npm run container:build`: no harness CLI inside (each arrives as an
 * archive, src/runner/harness-install.ts). Bump the tag with any change to it, since it is part of the reviewer identity.
 */
export const LEVERET_IMAGE = "leveret-harness:1";
/**
 * Every harness container, update containers included, gets this hostname: Grok names its unpacked runtime after
 * the host, so only the same name lets a review reuse the archived runtime from its read-only mount.
 */
export const CONTAINER_HOSTNAME = "leveret";
/** The volume holding the harness archives; never mounted into a harness container (a review's extraction mounts it read-only). */
export const ARCHIVE_VOLUME = "leveret-harness-archives";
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

export type SandboxChoice = { sandbox: "none" } | { sandbox: "container"; runtime: ContainerRuntime };

/**
 * Picks the sandbox: `--sandbox=none` runs the harness on the host; otherwise a container runtime is required,
 * `--container-runtime` or the first of podman (rootless needs no root-equivalent daemon socket) and docker on PATH.
 */
export function resolveSandbox(options: { sandbox?: Sandbox; runtime?: string }, has: (name: string) => boolean = (name) => onPath(name)): SandboxChoice {
  if (options.sandbox === "none") return { sandbox: "none" };
  if (options.runtime !== undefined) {
    if (!RUNTIMES.includes(options.runtime as ContainerRuntime)) throw new Error(`--container-runtime must be docker or podman, not ${options.runtime}`);
    if (!has(options.runtime)) throw new Error(`--container-runtime ${options.runtime}: ${options.runtime} is not on PATH`);
    return { sandbox: "container", runtime: options.runtime as ContainerRuntime };
  }
  const runtime = RUNTIMES.find((name) => has(name));
  if (!runtime) throw new Error("No container runtime found: install Docker or Podman, or pass --sandbox=none to run the harness unsandboxed on this host");
  return { sandbox: "container", runtime };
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
export interface ContainerIdentity {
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
  /** Mounts the home read-only, but for these paths under it (`HARNESS_WRITABLE_HOME`). */
  writable?: { files: readonly string[]; dirs: readonly string[] };
  /** The extracted harness CLI: `paths` under `dir` are mounted read-only at the same paths under the home. */
  cli?: { dir: string; paths: readonly string[] };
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

export const DEFAULT_CONTAINER_LIMITS: ContainerLimits = { memory: "4g" };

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

function volume(source: string, target: string, readOnly: boolean): string[] {
  // `-v` splits on ':'; refuse instead of mounting something else.
  if (source.includes(":") || target.includes(":")) throw new Error(`cannot mount a path containing ':': ${source}`);
  return ["-v", `${source}:${target}${readOnly ? ":ro" : ""}`];
}

/** A review's harness archive (`latestArchives`): its name and the SHA-256 recorded when it was written. */
export interface HarnessArchive { archive: string; sha256: string }

/**
 * The `run` argv that checks a harness archive against its recorded SHA-256 and extracts it into `dir`, offline,
 * as the harness user. `dir` is the run's own CLI directory, outside the home: the review mounts the CLI paths
 * from it read-only.
 */
export function extractArgs({ archive, sha256 }: HarnessArchive, dir: string, user: string, keepId: boolean, image = LEVERET_IMAGE): string[] {
  if (!/^[a-z]+-[0-9][0-9A-Za-z.+-]*\.tar\.zst$/.test(archive)) throw new Error(`not a harness archive: ${archive}`);
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error(`not a SHA-256: ${sha256}`);
  return [
    "run", "--rm", "--pull", "never", "--network", "none", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", user,
    ...(keepId ? ["--userns", "keep-id"] : []),
    "-v", `${ARCHIVE_VOLUME}:/archives:ro`, ...volume(dir, CONTAINER_HOME, false),
    image, "sh", "-c", 'echo "$1  /archives/$2" | sha256sum -c --status - && tar --zstd -xf "/archives/$2" -C "$3" --no-same-owner',
    "sh", sha256, archive, CONTAINER_HOME,
  ];
}

/** Every proper ancestor of the CLI paths under the home, parents first. */
function cliAncestors(paths: readonly string[]): string[] {
  return [...new Set(paths.flatMap((path) => path.split("/").slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join("/"))))].sort();
}

/** The `run` argv of the long-lived harness container: no capabilities, read-only root, only the run's mounts. */
export function runArgs(spec: ContainerSpec): string[] {
  const { run, writable, cli } = spec;
  return [
    "run", "-d", "--rm", "--init", "--pull", "never", "--name", spec.name, "--hostname", CONTAINER_HOSTNAME,
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", spec.user,
    ...(spec.keepId ? ["--userns", "keep-id"] : []),
    // A hostile checkout can make the harness fork, fill /tmp or read without end (a file linked to /dev/zero): the
    // processes, /tmp and memory (with no swap past it) are bounded, so the host's are not exhausted.
    "--read-only", "--tmpfs", "/tmp:size=1g", "--pids-limit", "1024",
    "--memory", spec.limits.memory, "--memory-swap", spec.limits.memory,
    ...(spec.limits.cpus ? ["--cpus", spec.limits.cpus] : []),
    // The home is writable, unless only some paths under it are; the working directory beneath it is not, so the
    // harness can neither rewrite Leveret's instructions nor the checkout. The socket's directory is read-only so it
    // cannot be replaced; connecting to a Unix socket needs write permission on the socket, which a read-only
    // mount does not remove.
    ...volume(run.home, CONTAINER_HOME, writable !== undefined),
    ...(writable?.files ?? []).flatMap((path) => volume(join(run.home, path), `${CONTAINER_HOME}/${path}`, false)),
    ...(writable?.dirs ?? []).flatMap((path) => ["--tmpfs", `${CONTAINER_HOME}/${path}:mode=1777`]),
    // In a writable home, renaming an ancestor of a CLI mount would carry the mount away and free its path for a
    // planted command; each ancestor is mounted onto itself, and a mount point cannot be renamed or removed.
    ...(cli && !writable ? cliAncestors(cli.paths).flatMap((path) => volume(join(run.home, path), `${CONTAINER_HOME}/${path}`, false)) : []),
    ...(cli ? cli.paths.flatMap((path) => volume(join(cli.dir, path), `${CONTAINER_HOME}/${path}`, true)) : []),
    ...volume(run.work, `${CONTAINER_HOME}/work`, true),
    ...volume(run.checkout, `${CONTAINER_HOME}/work/project`, true),
    ...Object.entries(run.docs).flatMap(([name, path]) => volume(path, `${CONTAINER_HOME}/work/docs/${name}`, true)),
    ...volume(run.mcpDir, CONTAINER_MCP_DIR, true),
    // Only what leveret-mcp-stdio needs: no source, tests or other files of the package.
    ...volume(join(spec.packageDir, "dist"), `${LEVERET_PACKAGE_MOUNT}/dist`, true),
    ...volume(spec.nodeModules, `${LEVERET_PACKAGE_MOUNT}/node_modules`, true),
    ...volume(join(spec.packageDir, "package.json"), `${LEVERET_PACKAGE_MOUNT}/package.json`, true),
    spec.image, "sleep", "infinity",
  ];
}

/**
 * The `run` argv of the helper that blocks local networks: it joins the harness container's network
 * namespace with NET_ADMIN, installs the rules (container/net-lock.sh) and exits, so the harness
 * container itself never holds a capability that could undo them.
 */
export function netLockArgs(spec: ContainerSpec, hostAddresses: string[], proxyUid?: number): string[] {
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
export function egressProxyArgs(spec: ContainerSpec, allow: readonly string[]): string[] {
  return [
    "run", "-d", "--rm", "--init", "--pull", "never", "--name", `${spec.name}-egress`, "--network", `container:${spec.name}`,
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
export function hostAddresses(): string[] {
  return Object.values(networkInterfaces()).flat().filter((a) => a && a.family === "IPv4" && !a.internal).map((a) => a!.address);
}

// Writes the shell's pid, then becomes the command, so the pid is the command's.
const PID_WRAPPER = 'echo $$ > "$0" && exec "$@"';

/**
 * The `exec` argv of one harness process and the environment of the `exec` client. Values never go on the
 * argv (`ps` shows it): each variable is named with `-e NAME`, which the client reads from its own environment.
 * `PATH` stays the image's; `HOME` is a fixed container path and goes by value, since the client needs its own.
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
    contained: true,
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

const live = new Map<string, ContainerRuntime>();
const signalCleanups = new Set<() => Promise<void>>();
let exitHooked = false;

function removeLive(): void {
  // Newest first: an egress proxy shares its harness container's network namespace, and Podman refuses to remove the harness container before it.
  for (const [name, runtime] of [...live].reverse()) spawnSync(runtime, ["rm", "-f", name], { stdio: "ignore" });
  live.clear();
}

/**
 * Containers left running would sleep forever: remove them when the process exits or is signalled. On a signal,
 * the registered cleanups (`onSignal`) run after that.
 */
function hookExit(): void {
  if (exitHooked) return;
  exitHooked = true;
  process.once("exit", removeLive);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.once(signal, () => {
      removeLive();
      void Promise.allSettled([...signalCleanups].map((cleanup) => cleanup())).then(() => {
        // Without other listeners, die of the signal as Node would have.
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
  /** The review's harness archive (`latestArchives`), extracted for this run before the container starts. */
  archive?: HarnessArchive;
  image?: string;
  packageDir?: string;
  /** `off`: only the egress proxy's allowlist is reachable (default `on`). */
  web?: "on" | "off";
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
  if (identity.owner) {
    // A mount shows its source directory's own mode: the checkout and docs are not Leveret's to hand over.
    for (const path of [run.checkout, ...Object.values(run.docs)]) {
      const { mode, gid } = await stat(path);
      if ((mode & 0o005) !== 0o005 && (gid !== CONTAINER_UID || (mode & 0o050) !== 0o050)) throw new Error(`the harness runs as uid ${CONTAINER_UID} when Leveret runs as root, and cannot read ${path}: make it readable by others (chmod o+rx) or run Leveret as another user`);
    }
    for (const dir of [run.home, run.work, run.mcpDir]) await chownTree(dir, identity.owner);
  }
  // The CLI goes to a directory of the run outside the home, extracted as the harness user; the container mounts
  // its paths read-only over the home (whose mount points are made here, since a read-only home cannot get them).
  let cli: ContainerSpec["cli"];
  if (options.archive) {
    const dir = join(run.dir, "cli");
    await mkdir(dir, { mode: 0o700 });
    if (identity.owner) await chown(dir, identity.owner.uid, identity.owner.gid);
    await runtimeCall(runtime, extractArgs(options.archive, dir, identity.user, identity.keepId, image));
    const paths = HARNESS_CLI_PATHS[options.harness];
    for (const path of paths) {
      // A real directory, never a link: a mount source link would resolve on the host.
      if (!(await lstat(join(dir, path)).catch(() => undefined))?.isDirectory()) throw new Error(`${options.archive.archive} has no ${path}: reinstall the harness with \`leveret-harness install ${options.harness}\``);
      const made = await mkdir(join(run.home, path), { recursive: true });
      if (made && identity.owner) await chownTree(made, identity.owner);
    }
    cli = { dir, paths };
  }
  const spec: ContainerSpec = {
    runtime, image, run, packageDir,
    keepId: identity.keepId,
    name: `leveret-${randomBytes(6).toString("hex")}`,
    user: identity.user,
    nodeModules: await realpath(join(packageDir, "node_modules")),
    writable: HARNESS_WRITABLE_HOME[options.harness],
    ...(cli ? { cli } : {}),
    limits: withDefaultCpus(options.limits ?? DEFAULT_CONTAINER_LIMITS, identity.cpus),
  };
  const allow = web === "off" ? [...HARNESS_PROVIDER_HOSTS[options.harness], ...(options.allow ?? [])] : undefined;
  const sidecar = `${spec.name}-egress`;
  await runtimeCall(runtime, runArgs(spec));
  live.set(spec.name, runtime);
  hookExit();
  const stop = async () => {
    // The proxy shares the harness container's network namespace: it goes first.
    if (live.delete(sidecar)) await runtimeCall(runtime, ["rm", "-f", sidecar]).catch(() => {});
    if (!live.delete(spec.name)) return;
    await runtimeCall(runtime, ["rm", "-f", spec.name]).catch(() => {});
  };
  try {
    await runtimeCall(runtime, netLockArgs(spec, hostAddresses(), allow ? PROXY_UID : undefined));
    // A runtime that cannot limit memory (rootless on cgroup v1, or without systemd) drops --memory with a warning.
    // The kernel rounds the limit down to a page, so an applied one is at most what was asked for.
    const memoryMax = (await runtimeCall(runtime, ["exec", "--user", spec.user, spec.name, "sh", "-c", MEMORY_MAX])).trim();
    if (!/^\d+$/.test(memoryMax) || Number(memoryMax) > (memoryBytes(spec.limits.memory) ?? 2 ** 62)) {
      throw new Error(`${runtime} did not apply the container memory limit of ${spec.limits.memory} (the cgroup reports ${JSON.stringify(memoryMax)}): a rootless runtime needs cgroup v2 with systemd`);
    }
    if (allow) {
      // Tracked before it starts: a signal or a failure during `run` must not leave it behind.
      live.set(sidecar, runtime);
      await runtimeCall(runtime, egressProxyArgs(spec, allow));
      await runtimeCall(runtime, ["exec", "--user", spec.user, spec.name, "node", "-e", PROXY_READY, String(EGRESS_PROXY_PORT)])
        .catch((error: Error) => { throw new Error(`the egress proxy did not start: ${error.message}`); });
    }
  } catch (error) {
    await stop();
    throw error;
  }
  return { runtime, name: spec.name, launcher: containerLauncher(spec), ...(identity.owner ? { owner: identity.owner } : {}), ...(allow ? { egress: { allow } } : {}), stop };
}
