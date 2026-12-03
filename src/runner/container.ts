import { execFile, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { accessSync, constants, existsSync } from "node:fs";
import { chmod, chown, lchown, readdir, realpath, stat } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Harness, ProcessLauncher } from "./harness.js";
import { HARNESS_WRITABLE_HOME } from "./harness-env.js";
import { CONTAINER_HOME, CONTAINER_MCP_DIR, type RunDir, type Sandbox } from "./run-dir.js";

export type ContainerRuntime = "docker" | "podman";
const RUNTIMES: readonly ContainerRuntime[] = ["podman", "docker"];

/**
 * One image per harness, built from `container/` by `npm run container:build`; bump a tag with any change to
 * its stage or the shared base, since the image is part of the reviewer identity.
 */
export const LEVERET_IMAGES: Record<Harness["id"], string> = {
  claude: "leveret-claude:1",
  codex: "leveret-codex:1",
  grok: "leveret-grok:1",
  antigravity: "leveret-antigravity:1",
};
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
  if (uid === 0) return { user: `${CONTAINER_UID}:${CONTAINER_UID}`, keepId: false, owner: { uid: CONTAINER_UID, gid: CONTAINER_UID } };
  return { user: `${uid}:${gid}`, keepId: false };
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
}

function volume(source: string, target: string, readOnly: boolean): string[] {
  // `-v` splits on ':'; refuse instead of mounting something else.
  if (source.includes(":") || target.includes(":")) throw new Error(`cannot mount a path containing ':': ${source}`);
  return ["-v", `${source}:${target}${readOnly ? ":ro" : ""}`];
}

/** The `run` argv of the long-lived harness container: no capabilities, read-only root, only the run's mounts. */
export function runArgs(spec: ContainerSpec): string[] {
  const { run, writable } = spec;
  return [
    "run", "-d", "--rm", "--init", "--pull", "never", "--name", spec.name,
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", spec.user,
    ...(spec.keepId ? ["--userns", "keep-id"] : []),
    // A hostile checkout can make the harness fork or fill /tmp (host memory): both are bounded.
    "--read-only", "--tmpfs", "/tmp:size=1g", "--pids-limit", "1024",
    // The home is writable, unless only some paths under it are; the working directory beneath it is not, so the
    // harness can neither rewrite Leveret's instructions nor the checkout. The socket's directory is read-only so it
    // cannot be replaced; connecting to a Unix socket needs write permission on the socket, which a read-only
    // mount does not remove.
    ...volume(run.home, CONTAINER_HOME, writable !== undefined),
    ...(writable?.files ?? []).flatMap((path) => volume(join(run.home, path), `${CONTAINER_HOME}/${path}`, false)),
    ...(writable?.dirs ?? []).flatMap((path) => ["--tmpfs", `${CONTAINER_HOME}/${path}:mode=1777`]),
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
export function netLockArgs(spec: ContainerSpec, hostAddresses: string[]): string[] {
  return [
    "run", "--rm", "--pull", "never", "--network", `container:${spec.name}`,
    "--cap-drop", "ALL", "--cap-add", "NET_ADMIN", "--cap-add", "NET_RAW", "--security-opt", "no-new-privileges", "--user", "0:0",
    spec.image, "sh", "/opt/net-lock.sh", ...hostAddresses,
  ];
}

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
  for (const [name, runtime] of live) spawnSync(runtime, ["rm", "-f", name], { stdio: "ignore" });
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
  stop(): Promise<void>;
}

export interface StartContainerOptions {
  runtime: ContainerRuntime;
  /** Picks the harness's image; each harness runs in a container of its own. */
  harness: Harness["id"];
  run: RunDir;
  image?: string;
  packageDir?: string;
}

const run = promisify(execFile);

async function runtimeCall(runtime: ContainerRuntime, args: string[]): Promise<string> {
  try {
    return (await run(runtime, args, { maxBuffer: 1 << 20 })).stdout;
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
  const image = options.image ?? LEVERET_IMAGES[options.harness];
  const packageDir = options.packageDir ?? LEVERET_PACKAGE_DIR;
  const proxy = join(packageDir, "dist/runner/mcp-stdio-proxy.js");
  if (!existsSync(proxy)) throw new Error(`${proxy} is missing: build Leveret with \`npm run build\``);
  await runtimeCall(runtime, ["image", "inspect", image]).catch((error: Error) => {
    // Docker says "No such image", Podman "image not known"; anything else (a stopped daemon) is reported as it is.
    if (/no such image|image not known/i.test(error.message)) throw new Error(`container image ${image} not found: build it with \`npm run container:build ${options.harness}\``);
    throw error;
  });
  const identity = await containerIdentity(runtime);
  if (identity.owner) {
    // A mount shows its source directory's own mode: the checkout and docs are not Leveret's to hand over.
    for (const path of [run.checkout, ...Object.values(run.docs)]) {
      const { mode, gid } = await stat(path);
      if ((mode & 0o005) !== 0o005 && (gid !== CONTAINER_UID || (mode & 0o050) !== 0o050)) throw new Error(`the harness runs as uid ${CONTAINER_UID} when Leveret runs as root, and cannot read ${path}: make it readable by others (chmod o+rx) or run Leveret as another user`);
    }
    for (const dir of [run.home, run.work, run.mcpDir]) await chownTree(dir, identity.owner);
  }
  const spec: ContainerSpec = {
    runtime, image, run, packageDir,
    keepId: identity.keepId,
    name: `leveret-${randomBytes(6).toString("hex")}`,
    user: identity.user,
    nodeModules: await realpath(join(packageDir, "node_modules")),
    writable: HARNESS_WRITABLE_HOME[options.harness],
  };
  await runtimeCall(runtime, runArgs(spec));
  live.set(spec.name, runtime);
  hookExit();
  const stop = async () => {
    if (!live.delete(spec.name)) return;
    await runtimeCall(runtime, ["rm", "-f", spec.name]).catch(() => {});
  };
  try {
    await runtimeCall(runtime, netLockArgs(spec, hostAddresses()));
  } catch (error) {
    await stop();
    throw error;
  }
  return { runtime, name: spec.name, launcher: containerLauncher(spec), ...(identity.owner ? { owner: identity.owner } : {}), stop };
}
