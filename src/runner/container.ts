import { execFile, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { accessSync, constants } from "node:fs";
import { networkInterfaces } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Harness, ProcessLauncher } from "./harness.js";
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
/** Leveret's package (dist/ and node_modules/) is mounted here read-only, not baked into the image. */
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

export interface ContainerMount { source: string; target: string; readOnly?: boolean }

export interface ContainerSpec {
  runtime: ContainerRuntime;
  name: string;
  image: string;
  /** `uid:gid`; the host user's, so the 0700 run directory and 0600 login files stay readable without copies. */
  user: string;
  /** Rootless Podman maps the host user to the same uid inside (`--userns keep-id`). */
  keepId?: boolean;
  run: RunDir;
  packageDir: string;
  /** Login files, such as the host's Codex `auth.json`, mounted into the per-run home (under `CONTAINER_HOME`). */
  mounts?: ContainerMount[];
}

function volume(source: string, target: string, readOnly: boolean): string[] {
  // `-v` splits on ':'; refuse instead of mounting something else.
  if (source.includes(":") || target.includes(":")) throw new Error(`cannot mount a path containing ':': ${source}`);
  return ["-v", `${source}:${target}${readOnly ? ":ro" : ""}`];
}

/** The `run` argv of the long-lived harness container: no capabilities, read-only root, only the run's mounts. */
export function runArgs(spec: ContainerSpec): string[] {
  const { run } = spec;
  return [
    "run", "-d", "--rm", "--init", "--pull", "never", "--name", spec.name,
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", spec.user,
    ...(spec.keepId ? ["--userns", "keep-id"] : []),
    "--read-only", "--tmpfs", "/tmp",
    // The home is writable; the working directory beneath it is not, so the harness can neither rewrite
    // Leveret's instructions nor the checkout. The socket's directory is read-only so it cannot be replaced;
    // connecting to a Unix socket needs write permission on the socket, which a read-only mount does not remove.
    ...volume(run.home, CONTAINER_HOME, false),
    ...volume(run.work, `${CONTAINER_HOME}/work`, true),
    ...volume(run.checkout, `${CONTAINER_HOME}/work/project`, true),
    ...Object.entries(run.docs).flatMap(([name, path]) => volume(path, `${CONTAINER_HOME}/work/docs/${name}`, true)),
    ...volume(run.mcpDir, CONTAINER_MCP_DIR, true),
    ...volume(spec.packageDir, LEVERET_PACKAGE_MOUNT, true),
    ...(spec.mounts ?? []).flatMap((m) => volume(m.source, m.target, m.readOnly ?? false)),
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
let exitHooked = false;

function removeLive(): void {
  for (const [name, runtime] of live) spawnSync(runtime, ["rm", "-f", name], { stdio: "ignore" });
  live.clear();
}

/** Containers left running would sleep forever: remove them when the process exits or is signalled. */
function hookExit(): void {
  if (exitHooked) return;
  exitHooked = true;
  process.once("exit", removeLive);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.once(signal, () => {
      removeLive();
      // Without other listeners, die of the signal as Node would have.
      if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
    });
  }
}

export interface Container {
  runtime: ContainerRuntime;
  name: string;
  launcher: ProcessLauncher;
  stop(): Promise<void>;
}

export interface StartContainerOptions {
  runtime: ContainerRuntime;
  /** Picks the harness's image; each harness runs in a container of its own. */
  harness: Harness["id"];
  run: RunDir;
  image?: string;
  packageDir?: string;
  mounts?: ContainerMount[];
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

/** Starts the review's container, then locks its network; nothing runs in it before the lock is in place. */
export async function startContainer(options: StartContainerOptions): Promise<Container> {
  const { runtime } = options;
  const image = options.image ?? LEVERET_IMAGES[options.harness];
  await runtimeCall(runtime, ["image", "inspect", image]).catch(() => {
    throw new Error(`container image ${image} not found: build it with \`npm run container:build ${options.harness}\``);
  });
  const keepId = runtime === "podman" && (await runtimeCall(runtime, ["info", "--format", "{{.Host.Security.Rootless}}"])).trim() === "true";
  const spec: ContainerSpec = {
    runtime, image, keepId,
    name: `leveret-${randomBytes(6).toString("hex")}`,
    user: `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}`,
    run: options.run,
    packageDir: options.packageDir ?? LEVERET_PACKAGE_DIR,
    mounts: options.mounts,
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
  return { runtime, name: spec.name, launcher: containerLauncher(spec), stop };
}
