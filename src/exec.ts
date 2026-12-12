import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { currentAuditTrace, redactAuditText } from "./audit.js";

export interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
  /** set when the child died on a signal (OOM kill, timeout, segfault) */
  signal?: string;
  timedOut?: boolean;
  truncated?: boolean;
  stdoutTruncated?: boolean;
  stderrTruncated?: boolean;
  spawnError?: string;
}

export interface ExecutableIdentity {
  command: string;
  available: boolean;
  path?: string;
  version?: string;
  sha256?: string;
}

// No shell: file names from a diff must never hit string interpolation.
export interface RunOpts {
  signal?: AbortSignal;
  /** hard cap: the child is SIGTERM'd at the deadline (no orphaned waits) */
  timeoutMs?: number;
  /** explicit child environment; the runner uses this to keep provider secrets out of tools */
  env?: NodeJS.ProcessEnv;
  /** output cap; callers handling untrusted tools should keep this small */
  maxBuffer?: number;
}

const SAFE_ENV_KEYS = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "TMP",
  "TEMP",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TERM",
  "CI",
  "GITHUB_ACTIONS",
  "XDG_CONFIG_HOME",
  "XDG_CACHE_HOME",
  "XDG_DATA_HOME",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "NODE_EXTRA_CA_CERTS",
  "SYSTEMROOT",
  "COMSPEC",
  "PATHEXT",
] as const;

const DEFAULT_TIMEOUT_MS = 15 * 60_000;

function captureSubprocess(
  cmd: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv | undefined,
  timeoutMs: number,
  startedAt: number,
  result: ExecResult,
): Promise<void> | undefined {
  return currentAuditTrace()?.record("subprocess", "completed", {
    argv: [cmd, ...args], cwd, environment_names: Object.keys(env ?? process.env).sort(),
    ...result, duration_ms: Date.now() - startedAt, timeout_ms: timeoutMs,
  }, { completeness: result.truncated ? "truncated" : "complete" });
}

/** Environment for untrusted checkout tools: runtime basics, never provider/GitHub credentials. */
export function safeChildEnvironment(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of SAFE_ENV_KEYS) {
    if (source[key] !== undefined) env[key] = source[key];
  }
  return env;
}

/** The environment a child gets when the caller passes none. */
export function defaultChildEnvironment(): NodeJS.ProcessEnv {
  return process.env.LEVERET_SANITIZE_CHILD_ENV === "1" ? safeChildEnvironment() : process.env;
}

export function run(cmd: string, args: string[], cwd: string, opts?: RunOpts): Promise<ExecResult> {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const env = opts?.env ?? defaultChildEnvironment();
    const timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    execFile(cmd, args, { cwd, env, signal: opts?.signal, maxBuffer: opts?.maxBuffer ?? 64 * 1024 * 1024, timeout: timeoutMs }, (err, stdout, stderr) => {
      let code = 0;
      let signal: string | undefined;
      let timedOut = false;
      let truncated = false;
      if (err) {
        const e = err as NodeJS.ErrnoException & { code?: unknown; signal?: string; killed?: boolean };
        timedOut = e.killed === true && Boolean(e.signal);
        truncated = e.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER";
        if (typeof e.signal === "string" && e.signal) {
          // A signal death reports err.code null; `?? 0` would read as success
          // and callers would trust partial stdout from a killed tool.
          code = -1;
          signal = e.signal;
        } else if (typeof e.code === "number") {
          code = e.code;
        } else {
          code = -1; // spawn failure (ENOENT etc.), not a tool verdict
        }
      }
      const result = { code, stdout: stdout ?? "", stderr: stderr ?? "", ...(signal ? { signal } : {}), ...(timedOut ? { timedOut } : {}), ...(truncated ? { truncated } : {}) };
      const captured = captureSubprocess(cmd, args, cwd, env, timeoutMs, startedAt, result);
      if (captured) void captured.then(() => resolve(result), () => resolve(result));
      else resolve(result);
    });
  });
}

/** `run` that throws when the command fails, with the end of its stderr: git's own words name a full disk or a refused token. */
export async function mustRun(cmd: string, args: string[], cwd: string, options?: RunOpts): Promise<void> {
  const result = await run(cmd, args, cwd, options);
  if (result.code === 0) return;
  const detail = redactAuditText(result.stderr).replace(/\s+/g, " ").trim().slice(-200);
  throw new Error(`${cmd} ${args[0] ?? ""} failed with exit ${result.code}${result.signal ? ` (${result.signal})` : ""}${detail ? `: ${detail}` : ""}`);
}

export interface StreamRunOpts extends RunOpts {
  onStdout?(chunk: Buffer): void;
  onStderr?(chunk: Buffer): void;
  /** Starts the child elsewhere, such as inside the review's container (`ProcessLauncher.spawn`). */
  spawn?(cmd: string, args: string[], options: { cwd: string; env: Record<string, string> }): ChildProcessWithoutNullStreams;
}

/** Streaming child execution for long-running harnesses; preserves the result protocol on stdout. */
export function runStreaming(cmd: string, args: string[], cwd: string, opts?: StreamRunOpts): Promise<ExecResult> {
  return new Promise((resolveResult) => {
    opts?.signal?.throwIfAborted();
    const startedAt = Date.now();
    const timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const maxBuffer = opts?.maxBuffer ?? 64 * 1024 * 1024;
    const env = opts?.env ?? defaultChildEnvironment();
    const child = opts?.spawn
      ? opts.spawn(cmd, args, { cwd, env: (env ?? {}) as Record<string, string> })
      : spawn(cmd, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    // A launcher's child has a stdin pipe: the command gets end of file, as with "ignore".
    child.stdin?.end();
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let timedOut = false;
    let truncated = false;
    let stdoutTruncated = false;
    let stderrTruncated = false;
    let spawnError: string | undefined;
    let forceTimer: ReturnType<typeof setTimeout> | undefined;
    const terminate = (): void => {
      child.kill("SIGTERM");
      forceTimer ??= setTimeout(() => child.kill("SIGKILL"), 5000);
    };
    opts?.signal?.addEventListener("abort", terminate, { once: true });
    if (opts?.signal?.aborted) terminate();
    const keep = (chunks: Buffer[], chunk: Buffer, used: number, stream: "stdout" | "stderr"): number => {
      const remaining = Math.max(0, maxBuffer - used);
      if (remaining > 0) chunks.push(chunk.subarray(0, remaining));
      if (chunk.length > remaining) {
        truncated = true;
        if (stream === "stdout") stdoutTruncated = true;
        else stderrTruncated = true;
        terminate();
      }
      return used + Math.min(chunk.length, remaining);
    };
    child.stdout.on("data", (chunk: Buffer) => { stdoutBytes = keep(stdout, chunk, stdoutBytes, "stdout"); opts?.onStdout?.(chunk); });
    child.stderr.on("data", (chunk: Buffer) => { stderrBytes = keep(stderr, chunk, stderrBytes, "stderr"); opts?.onStderr?.(chunk); });
    child.on("error", (error) => { spawnError = error.message; });
    const timer = setTimeout(() => { timedOut = true; terminate(); }, timeoutMs);
    child.on("close", (code, signal) => {
      opts?.signal?.removeEventListener("abort", terminate);
      clearTimeout(timer);
      if (forceTimer) clearTimeout(forceTimer);
      const result: ExecResult = {
        code: code ?? -1,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
        ...(signal ? { signal } : {}),
        ...(timedOut ? { timedOut } : {}),
        ...(truncated ? { truncated } : {}),
        ...(stdoutTruncated ? { stdoutTruncated } : {}),
        ...(stderrTruncated ? { stderrTruncated } : {}),
        ...(spawnError ? { spawnError } : {}),
      };
      if (spawnError) result.stderr = `${result.stderr}${result.stderr ? "\n" : ""}${spawnError}`;
      const captured = captureSubprocess(cmd, args, cwd, env, timeoutMs, startedAt, result);
      if (captured) void captured.then(() => resolveResult(result), () => resolveResult(result));
      else resolveResult(result);
    });
  });
}

export function which(cmd: string): Promise<boolean> {
  return run("/usr/bin/which", [cmd], "/").then((r) => r.code === 0);
}

export async function executableIdentity(command: string, cwd = "/"): Promise<ExecutableIdentity> {
  const located = await run("/usr/bin/which", [command], "/");
  if (located.code !== 0) return { command, available: false };
  const path = located.stdout.trim();
  const versionResult = await run(command, ["--version"], cwd);
  let sha256: string | undefined;
  try {
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
    sha256 = hash.digest("hex");
  } catch {
    // Version/path still identify wrappers whose target cannot be read.
  }
  const version = (versionResult.stdout || versionResult.stderr).trim().split("\n")[0];
  return { command, available: true, path, ...(version ? { version } : {}), ...(sha256 ? { sha256 } : {}) };
}

/** Commands Leveret runs on its own host; the review agents' search tools need `rg`. */
export const HOST_COMMANDS = ["git", "rg"] as const;

/** The host commands that cannot be started (not installed or not on PATH). */
export async function missingHostCommands(commands: readonly string[] = HOST_COMMANDS): Promise<string[]> {
  const results = await Promise.all(commands.map(async (cmd) => ({ cmd, result: await run(cmd, ["--version"], process.cwd(), { timeoutMs: 10_000 }) })));
  return results.filter(({ result }) => result.code === -1 && !result.signal && !result.timedOut).map(({ cmd }) => cmd);
}
