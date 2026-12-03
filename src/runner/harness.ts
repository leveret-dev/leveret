import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

/** Token usage of one turn. `input` excludes `cachedInput` and `cacheWrite`, as the Anthropic API counts it. */
export interface Usage {
  input: number;
  cachedInput: number;
  cacheWrite?: number;
  output: number;
  reasoning?: number;
}

export type HarnessEvent =
  | { type: "tool"; name: string; status: "started" | "completed" | "failed" }
  | { type: "message"; text: string }
  | { type: "terminal"; status: "completed" | "interrupted" | "failed"; error?: string; usage: Usage };

export interface HarnessOpenOptions {
  /** The harness working directory. */
  cwd: string;
  /** The per-run home holding only this harness's login. */
  home: string;
  /** What the harness's own file tools may read on the host with `--sandbox=none`: work/, the checkout and the docs (default: `cwd`). */
  readable?: string[];
  model: string;
  effort?: string;
  /** How to start `leveret-mcp-stdio` as the harness's stdio MCP server. */
  mcp: { command: string; args: string[]; env: Record<string, string> };
  /** The full environment of the harness process; the caller builds the allowlist. */
  env: Record<string, string>;
}

export interface HarnessSession {
  /** Runs one turn; the iterable ends with exactly one `terminal` event. */
  runTurn(prompt: string, signal: AbortSignal): AsyncIterable<HarnessEvent>;
  close(): Promise<void>;
}

export interface Harness {
  readonly id: "claude" | "codex" | "grok" | "antigravity";
  open(options: HarnessOpenOptions): Promise<HarnessSession>;
}

export interface LaunchOptions {
  cwd: string;
  /** The process's whole environment; nothing is inherited. */
  env: Record<string, string>;
}

/** Starts a harness process, on the host or inside the review's container (see `containerLauncher`). */
export interface ProcessLauncher {
  /** True when processes run inside the review's container, whose mounts and dropped capabilities are the sandbox. */
  readonly contained: boolean;
  spawn(command: string, args: string[], options: LaunchOptions): ChildProcessWithoutNullStreams;
}

export const localLauncher: ProcessLauncher = {
  contained: false,
  spawn: (command, args, { cwd, env }) => spawn(command, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"] }),
};
