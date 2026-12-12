import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

/** Token counts. `input` excludes `cachedInput` and `cacheWrite`, as the Anthropic API counts it. */
export interface Counts {
  input: number;
  cachedInput: number;
  cacheWrite?: number;
  output: number;
  reasoning?: number;
}
/** One model's counts within a turn, with the context window it ran with and the largest prompt one of its calls sent. */
export interface ModelUsage extends Counts { model: string; contextWindow?: number; peakContext?: number }
/**
 * Token usage of one turn, and what the harness reports beyond the counts; each of those is absent when the harness
 * does not report it.
 */
export interface Usage extends Counts {
  /** The model that served the turn, as the harness names it: the ledger's `model` stays the route's. */
  reportedModel?: string;
  /** The harness ended the turn without reporting its counts, which then read zero. */
  unreported?: true;
  /** The counts per model, when the harness splits them (Claude Code's subagents and internal calls). */
  models?: ModelUsage[];
  contextWindow?: number;
  /** The largest prompt (input, cache read and cache write) a single model call sent: it decides a long-context price. */
  peakContext?: number;
  /** The context size before each compaction. */
  compactions?: number[];
  /** The share of the account's weekly quota used, from 0 to 1, as the turn first and last reported it. */
  weeklyQuota?: { start: number; end: number };
}

export const ZERO_USAGE: Readonly<Usage> = { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0 };
/** A turn's usage when its harness reported none. */
export const UNREPORTED_USAGE: Readonly<Usage> = { ...ZERO_USAGE, unreported: true };

/** Sums two usages' counts, counting an absent cache-write or reasoning count as zero. */
export function addUsage(a: Counts, b: Counts): Counts {
  return {
    input: a.input + b.input,
    cachedInput: a.cachedInput + b.cachedInput,
    cacheWrite: (a.cacheWrite ?? 0) + (b.cacheWrite ?? 0),
    output: a.output + b.output,
    reasoning: (a.reasoning ?? 0) + (b.reasoning ?? 0),
  };
}

/** A TOML basic string; JSON escapes are valid TOML escapes, except that TOML also forbids a raw DEL. */
export const toml = (value: string): string => JSON.stringify(value).replace(/\x7f/g, "\\u007f");

/** How much of a harness process's stderr a failed turn reports: its tail. */
export const STDERR_TAIL = 2_000;
export const appendTail = (tail: string, data: string): string => (tail + data).slice(-STDERR_TAIL);

export const exitMessage = (command: string, code: number | null, signal: NodeJS.Signals | null): string =>
  `${command} exited with ${signal ? `signal ${signal}` : `code ${code}`}`;

/** Ends a child: SIGTERM, then SIGKILL after `graceMs` unless it exits first. The returned function acts once. */
export function graceKill(child: ChildProcessWithoutNullStreams, graceMs: number): () => void {
  let timer: NodeJS.Timeout | undefined;
  child.once("exit", () => clearTimeout(timer));
  return () => {
    if (child.exitCode !== null || child.signalCode !== null || timer) return;
    child.kill("SIGTERM");
    timer = setTimeout(() => child.kill("SIGKILL"), graceMs).unref();
  };
}

export type HarnessEvent =
  | { type: "tool"; name: string; status: "started" | "completed" | "failed" }
  | { type: "message"; text: string }
  | { type: "terminal"; status: "completed" | "interrupted" | "failed"; error?: string; rateLimited?: boolean; filterBlocked?: boolean; usage: Usage;
      /** When the limit ends, in milliseconds since the epoch, when the harness reports it. */
      resetsAt?: number;
      /** The session the turn ran in, for `HarnessOpenOptions.resume`; absent when the harness cannot resume one. */
      session?: string };

const RATE_LIMIT_RE = /(?:\b(?:rate[-_ ]?limit(?:ed|ing|[_ ]?(?:exceeded|error|hit|reached|rejected))|too[-_ ]?many[-_ ]?requests|quota[-_ ]?exceeded|insufficient[-_ ]?quota|exceeded (?:your |the )?(?:current )?quota|resource[-_ ]?exhausted|usage limit|hit your (?:\w+ )?limit|http(?:\/\d(?:\.\d)?)?\s*429|status(?:\s*code)?\s*[:=]?\s*429|error\s*[:=]?\s*429)\b|"(?:status|statusCode|code)"\s*:\s*429\b)/i;

/** Whether a harness error message says a model has no capacity, which limits that model and not the account. */
export const isCapacityError = (error?: string): boolean => Boolean(error && /\b(?:at capacity|overloaded(?:_error)?|(?:http|status(?: code)?|error|code)"?\s*[:=]?\s*529)\b/i.test(error));

/** Whether a harness error message indicates an API rate limit, quota exhaustion or a model without capacity. */
export const isRateLimitError = (error?: string): boolean => Boolean(error && RATE_LIMIT_RE.test(error)) || isCapacityError(error);

const UNIT_MS = { d: 86_400_000, h: 3_600_000, m: 60_000, s: 1_000 };
/**
 * How long a limit lasts, by its error message: endless for an exhausted quota, and for a usage limit that names the
 * time of its reset, whose format differs by provider. Zero when the message names no time.
 */
export function limitMs(error: string): number {
  if (/insufficient[-_ ]?quota/i.test(error)) return Infinity;
  const [, span] = /\b(?:again|resets?) in (?:about )?((?:[\d.]+\s*(?:ms|[dhms])[a-z]*[\s,]*(?:and )?)+)/i.exec(error) ?? [];
  if (span) return [...span.matchAll(/([\d.]+)\s*(?:ms|([dhms]))/gi)].reduce((sum, [, n, unit]) => sum + Number(n) * (unit ? UNIT_MS[unit.toLowerCase() as "d"] : 1), 0);
  return /usage limit|hit your (?:\w+ )?limit/i.test(error) && /\bagain at\b|\bresets?\b|\|\d{10}/i.test(error) ? Infinity : 0;
}

/** Whether a harness error message says OpenAI's cybersecurity filter refused the session. */
export const isFilterError = (error?: string): boolean => Boolean(error && /\bflagged for possible cybersecurity risk\b/i.test(error));

/** A phase the AI provider kept from finishing, with no route left to finish it on; `by` is `FILTER` or `LIMITS` (#233, #240). */
export class BlockedError extends Error {
  constructor(message: string, readonly by: string) { super(message); }
}
/** What blocks a phase. */
export const FILTER = "cybersecurity filter";
export const LIMITS = "rate or capacity limits";

export interface HarnessOpenOptions {
  /** The harness working directory. */
  cwd: string;
  /** The per-run home holding only this harness's login. */
  home: string;
  /** Unset: the harness runs its own default model. */
  model?: string;
  effort?: string;
  /** How to start `leveret-mcp-stdio` as the harness's stdio MCP server. */
  mcp: { command: string; args: string[]; env: Record<string, string> };
  /** The full environment of the harness process; the caller builds the allowlist. */
  env: Record<string, string>;
  /** `off` turns the harness's own web tools off (default `on`); the container's egress proxy blocks the rest. */
  web?: "on" | "off";
  /**
   * A session an earlier turn ended (`terminal.session`) to continue, from the transcript the harness keeps in `home`.
   * Every other option must be that turn's, so that the provider still finds its prompt in the cache.
   */
  resume?: string;
  /**
   * When the model ends its turn while `flag` (a path the harness sees) does not exist, the harness continues
   * once with `prompt`: Claude Code and Codex in the same turn (a Stop hook), Grok by resuming the turn's session.
   */
  reminder?: { flag: string; prompt: string };
}

export interface HarnessSession {
  /** Runs one turn; the iterable ends with exactly one `terminal` event. */
  runTurn(prompt: string, signal: AbortSignal): AsyncIterable<HarnessEvent>;
  close(): Promise<void>;
}

export const HARNESS_IDS = ["claude", "codex", "grok", "antigravity"] as const;

export interface Harness {
  readonly id: typeof HARNESS_IDS[number];
  open(options: HarnessOpenOptions): Promise<HarnessSession>;
}

export interface LaunchOptions {
  cwd: string;
  /** The process's whole environment; nothing is inherited. */
  env: Record<string, string>;
}

/** Starts a harness process inside the review's container (see `containerLauncher`), or locally in unit tests. */
export interface ProcessLauncher {
  spawn(command: string, args: string[], options: LaunchOptions): ChildProcessWithoutNullStreams;
}

export const localLauncher: ProcessLauncher = {
  spawn: (command, args, { cwd, env }) => spawn(command, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"] }),
};

/**
 * The Stop hook of `HarnessOpenOptions.reminder`, for Claude Code and Codex alike (their Stop input is the same
 * compact JSON): it blocks the stop, once (`stop_hook_active` is set on the stop that follows a block), while the
 * runner has not written the submitted flag. POSIX sh; it reads the flag path and the hook's JSON output from the
 * harness process environment (`stopHookEnv`), so nothing needs quoting.
 */
export const STOP_HOOK = `input=$(cat); [ -e "$LEVERET_SUBMITTED_FLAG" ] && exit 0; case $input in *'"stop_hook_active":true'*|*'"stop_hook_active": true'*) exit 0;; esac; printf '%s' "$LEVERET_STOP_REMINDER"`;

/** The environment `STOP_HOOK` reads, when a reminder is set. */
export function stopHookEnv(o: HarnessOpenOptions): Record<string, string> {
  return o.reminder ? { LEVERET_SUBMITTED_FLAG: o.reminder.flag, LEVERET_STOP_REMINDER: JSON.stringify({ decision: "block", reason: o.reminder.prompt }) } : {};
}
