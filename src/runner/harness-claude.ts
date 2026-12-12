import { join } from "node:path";
import { createInterface } from "node:readline";
import { HARNESS_SETTINGS_DIR } from "./harness-env.js";
import { appendTail, exitMessage, graceKill, isCapacityError, isRateLimitError, localLauncher, STOP_HOOK, stopHookEnv, type Counts, type Harness, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type ModelUsage as ModelCounts, type ProcessLauncher, UNREPORTED_USAGE, type Usage } from "./harness.js";

const CLAUDE_WEB_TOOLS = ["WebFetch", "WebSearch"];

/**
 * The `claude -p` arguments of one turn; the prompt follows on stdin. Claude Code's own system prompt stays as
 * it is: Leveret's instructions open the turn prompt. Never `--bare`: it skips hooks and ignores
 * `CLAUDE_CODE_OAUTH_TOKEN`. The list flags take `=`, so a variadic option never swallows the next argument.
 *
 * Inside the review container, its read-only mounts, dropped capabilities and network lock are the sandbox:
 * Claude keeps its full native built-in toolset (no `--tools` whitelist), while `--disallowedTools` blocks
 * web tools when web access is off and confines `Read` built-ins away from the login dir, `/proc` and `/dev/fd`
 * (these rules govern file-read built-ins, not shell commands).
 */
export function claudeArgs(o: HarnessOpenOptions): string[] {
  const configDir = join(o.home, HARNESS_SETTINGS_DIR.claude);
  // No `env`: the server inherits its variables (the bearer token) from the claude process, never from argv, which `ps` shows.
  const mcp = { mcpServers: { leveret: { type: "stdio", command: o.mcp.command, args: o.mcp.args } } };
  const disallowed = [
    ...(o.web === "off" ? CLAUDE_WEB_TOOLS : []),
    `Read(/${configDir}/**)`, "Read(//proc/**)", "Read(//dev/fd/**)",
  ];
  return [
    "-p", "--output-format", "stream-json", "--verbose",
    // without a model, Claude Code runs its own default
    ...(o.model ? ["--model", o.model] : []),
    ...(o.effort ? ["--effort", o.effort] : []),
    // Only the user source, whose directory is the per-run CLAUDE_CONFIG_DIR: it loads Leveret's standing
    // CLAUDE.md there and nothing else of ours (settings.json, rules, agents, skills and commands are pinned read-only in the container).
    "--setting-sources", "user",
    "--strict-mcp-config",
    `--mcp-config=${JSON.stringify(mcp)}`,
    // The transcript a resume reads is in the per-run CLAUDE_CONFIG_DIR: in the run's private home, removed with it.
    ...(o.resume ? [`--resume=${o.resume}`] : []),
    "--permission-mode", "bypassPermissions",
    `--disallowedTools=${disallowed.join(",")}`,
    // `--settings` applies whatever the setting sources; the user source has no settings.json of ours.
    ...(o.reminder ? [`--settings=${JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: STOP_HOOK }] }] } })}`] : []),
  ];
}

/** The child environment: exactly the caller's allowlist, the MCP server's variables and the per-run home; `process.env` is not inherited. */
export function claudeEnv(o: HarnessOpenOptions): Record<string, string> {
  return {
    ...o.env,
    ...o.mcp.env,
    HOME: o.home,
    CLAUDE_CONFIG_DIR: join(o.home, HARNESS_SETTINGS_DIR.claude),
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
    // The version a review runs is the one it picked from the CLI store; updates go through leveret-harness.
    DISABLE_AUTOUPDATER: "1",
    ENABLE_CLAUDEAI_MCP_SERVERS: "false",
    // Rootless Docker runs the container as uid 0; Claude Code requires IS_SANDBOX=1 to allow bypassPermissions there.
    IS_SANDBOX: "1",
    // As the Agent SDK set it: the CLI's runtime sends no crash reports.
    BUN_ENABLE_CRASH_REPORTING: "0",
    ...stopHookEnv(o),
  };
}

const ZERO: Counts = { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 };

interface ApiUsage {
  input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  output_tokens?: number | null;
}

interface ModelUsage { inputTokens: number; cacheReadInputTokens: number; cacheCreationInputTokens: number; outputTokens: number; thinkingTokens?: number; contextWindow?: number }

/** What a resumed session used since `before`: Claude Code reports the whole session's `modelUsage`, earlier runs included. */
function usedSince(before: Record<string, ModelUsage>, total: Record<string, ModelUsage>): Record<string, ModelUsage> {
  const counts = ["inputTokens", "cacheReadInputTokens", "cacheCreationInputTokens", "outputTokens", "thinkingTokens"] as const;
  const left = Object.entries(total).map(([model, now]) => [model, {
    ...now,
    ...Object.fromEntries(counts.filter((key) => now[key] !== undefined).map((key) => [key, Math.max(0, now[key]! - (before[model]?.[key] ?? 0))])),
  }] as const);
  return Object.fromEntries(left.filter(([, usage]) => counts.some((key) => (usage[key] ?? 0) > 0)));
}

/** A session's totals after a run that ended without reporting them: those before it and the calls seen in it. */
function withCalls(before: Record<string, ModelUsage>, calls: readonly ModelCounts[]): Record<string, ModelUsage> {
  const total = { ...before };
  for (const { model, input, cachedInput, cacheWrite, output } of calls) {
    const was = before[model];
    total[model] = {
      ...was,
      inputTokens: (was?.inputTokens ?? 0) + input,
      cacheReadInputTokens: (was?.cacheReadInputTokens ?? 0) + cachedInput,
      cacheCreationInputTokens: (was?.cacheCreationInputTokens ?? 0) + (cacheWrite ?? 0),
      outputTokens: (was?.outputTokens ?? 0) + output,
    };
  }
  return total;
}

/** The stream-json `result` event, the last line of a `claude -p` run. */
interface ResultMessage { type: "result"; session_id?: string; subtype: string; is_error: boolean; api_error_status?: number | null; result?: string; errors?: string[]; usage?: ApiUsage; modelUsage?: Record<string, ModelUsage> }

function apiUsage(usage: ApiUsage): Counts {
  return {
    input: usage.input_tokens ?? 0,
    cachedInput: usage.cache_read_input_tokens ?? 0,
    cacheWrite: usage.cache_creation_input_tokens ?? 0,
    output: usage.output_tokens ?? 0,
  };
}

function addUsage(a: Counts, b: Counts): Counts {
  const sum: Counts = { input: a.input + b.input, cachedInput: a.cachedInput + b.cachedInput, cacheWrite: (a.cacheWrite ?? 0) + (b.cacheWrite ?? 0), output: a.output + b.output };
  if (a.reasoning !== undefined || b.reasoning !== undefined) sum.reasoning = (a.reasoning ?? 0) + (b.reasoning ?? 0);
  return sum;
}

/** What the stream reported beside the counts: the largest prompt per model, the compactions and the weekly quota. */
interface Seen { peaks: Map<string, number>; compactions: number[]; quota?: { start: number; end: number } }

const tokens = (counts: Counts): number => counts.input + counts.cachedInput + (counts.cacheWrite ?? 0) + counts.output;

/**
 * Sums `modelUsage` over every model the turn used (subagents and internal calls included), each also kept with its
 * context window and largest prompt. Without it, the main loop's `usage`, on the one model the calls seen ran on; a
 * result with no counts, or zero ones when calls with counts were seen, leaves the calls seen (`observed`). Claude Code writes a `compact_boundary` for
 * each compaction, so a turn without one had none.
 */
function claudeResultUsage(result: ResultMessage, seen: Seen, observed: Usage, resumed: boolean): Usage {
  const entries = Object.entries(result.modelUsage ?? {});
  // an empty split is a resumed session's that used nothing: its other totals are of the whole session
  if (!result.modelUsage || (entries.length === 0 && !resumed)) {
    const counts = result.usage ? apiUsage(result.usage) : undefined;
    if (!counts || (tokens(counts) === 0 && !observed.unreported)) return observed;
    const only = observed.models?.length === 1 ? observed.models[0] : undefined;
    return { ...counts, ...(only ? { models: [{ ...counts, model: only.model, ...(only.peakContext ? { peakContext: only.peakContext } : {}) }] } : {}), ...facts(seen) };
  }
  const models: ModelCounts[] = entries.map(([model, m]) => ({
    model,
    input: m.inputTokens,
    cachedInput: m.cacheReadInputTokens,
    cacheWrite: m.cacheCreationInputTokens,
    output: m.outputTokens,
    ...(m.thinkingTokens !== undefined ? { reasoning: m.thinkingTokens } : {}),
    ...(Number.isSafeInteger(m.contextWindow) && m.contextWindow! > 0 ? { contextWindow: m.contextWindow } : {}),
    ...(seen.peaks.has(model) ? { peakContext: seen.peaks.get(model) } : {}),
  }));
  return { ...models.reduce<Counts>(addUsage, { ...ZERO }), ...(models.length ? { models } : {}), ...facts(seen) };
}

const facts = (seen: Seen) => ({ compactions: seen.compactions, ...(seen.quota ? { weeklyQuota: seen.quota } : {}) });

/** With no result, the API calls seen so far, per model with each one's largest prompt. */
function callsUsage(calls: Iterable<{ model?: string; counts: Counts }>, seen: Seen): Usage {
  const byModel = new Map<string, Counts>();
  let sum: Counts | undefined;
  for (const { model, counts } of calls) {
    // a call with no tokens (Claude Code's own `<synthetic>` error messages) reports nothing, and names no model the turn ran
    if (tokens(counts) === 0) continue;
    sum = addUsage(sum ?? { ...ZERO }, counts);
    if (typeof model === "string" && model) byModel.set(model, addUsage(byModel.get(model) ?? { ...ZERO }, counts));
  }
  const models: ModelCounts[] = [...byModel].map(([model, counts]) => ({ model, ...counts, ...(seen.peaks.has(model) ? { peakContext: seen.peaks.get(model) } : {}) }));
  return { ...sum ?? UNREPORTED_USAGE, ...(models.length ? { models } : {}), ...facts(seen) };
}

/** A window the provider rejected the session on, in words, and when it resets. */
interface Rejected { error: string; resetsAt?: number }

function resultEvent(result: ResultMessage, aborted: boolean, usage: Usage, rejected?: Rejected): Terminal {
  if (result.subtype === "success" && !result.is_error) return { type: "terminal", status: "completed", usage };
  const resultError = result.subtype === "success"
    ? result.result || "error"
    : [result.subtype, ...(result.errors ?? [])].filter(Boolean).join(": ");
  const noCapacity = result.api_error_status === 529 && !isCapacityError(resultError);
  if (rejected || noCapacity || result.api_error_status === 429 || isRateLimitError(resultError)) {
    const error = [rejected?.error, noCapacity ? "API Error: 529 Overloaded" : undefined, resultError].filter(Boolean).join("\n") || "Claude API rate limit exceeded";
    return { type: "terminal", status: "failed", error, rateLimited: true, usage, ...(rejected?.resetsAt ? { resetsAt: rejected.resetsAt } : {}) };
  }
  if (aborted) return { type: "terminal", status: "interrupted", usage };
  return { type: "terminal", status: "failed", error: resultError || "error", usage };
}

type Terminal = Extract<HarnessEvent, { type: "terminal" }>;

interface Block { type: string; id?: string; name?: string; text?: string; tool_use_id?: string; is_error?: boolean }
type StreamMessage =
  | { type: "assistant"; message?: { id: string; model?: string; content?: Block[]; usage?: ApiUsage } }
  | { type: "user"; message?: { content?: string | Block[] } }
  | { type: "rate_limit_event"; rate_limit_info?: { status?: string; rateLimitType?: string; resetsAt?: number; utilization?: number; unifiedWindows?: { seven_day?: { utilization?: number } } } }
  | ResultMessage
  | { type: "system"; subtype?: string; session_id?: string; compact_metadata?: { pre_tokens?: number } };

export class ClaudeHarness implements Harness {
  readonly id = "claude" as const;
  /** The `modelUsage` each session last reported, for the run that resumes it. */
  private readonly reported = new Map<string, Record<string, ModelUsage>>();
  constructor(private readonly command = "claude", private readonly killGraceMs = 5_000, private readonly launcher: ProcessLauncher = localLauncher) {}

  async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    const { command, killGraceMs, launcher, reported } = this;
    const running = new Set<() => void>();
    return {
      async *runTurn(prompt: string, signal: AbortSignal): AsyncIterable<HarnessEvent> {
        const child = launcher.spawn(command, claudeArgs(options), { cwd: options.cwd, env: claudeEnv(options) });
        let stderr = "";
        child.stderr.setEncoding("utf8").on("data", (data: string) => { stderr = appendTail(stderr, data); });
        const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null; error?: Error }>((resolve) => {
          child.once("error", (error) => resolve({ code: null, signal: null, error }));
          child.once("close", (code, sig) => resolve({ code, signal: sig }));
        });
        let stopped = false;
        const terminate = graceKill(child, killGraceMs);
        const kill = () => {
          stopped = true;
          terminate();
        };
        if (signal.aborted) kill();
        signal.addEventListener("abort", kill, { once: true });
        running.add(kill);
        child.stdin.on("error", () => {}); // EPIPE when claude exits before reading the prompt; the exit status reports it.
        child.stdin.end(prompt);

        const toolNames = new Map<string, string>();
        // Per API call, keyed by message id: streamed assistant messages repeat it once per content block.
        const callUsage = new Map<string, { model?: string; counts: Counts }>();
        const seen: Seen = { peaks: new Map(), compactions: [] };
        let result: ResultMessage | undefined;
        let rejected: Rejected | undefined;
        let sessionId: string | undefined;
        let drained = false;
        let exit: Awaited<typeof exited>;
        try {
          for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
            let message: StreamMessage;
            try { message = JSON.parse(line) as StreamMessage; } catch { continue; }
            if (typeof message !== "object" || message === null) continue;
            if (message.type === "assistant") {
              if (message.message?.usage) {
                const call = apiUsage(message.message.usage);
                callUsage.set(message.message.id, { model: message.message.model, counts: call });
                const model = message.message.model;
                const prompt = call.input + call.cachedInput + (call.cacheWrite ?? 0);
                if (model && prompt > (seen.peaks.get(model) ?? 0)) seen.peaks.set(model, prompt);
              }
              const text: string[] = [];
              for (const block of message.message?.content ?? []) {
                if (block.type === "text" && block.text) text.push(block.text);
                if (block.type === "tool_use" && block.id && block.name) {
                  toolNames.set(block.id, block.name);
                  yield { type: "tool", name: block.name, status: "started" };
                }
              }
              if (text.length) yield { type: "message", text: text.join("") };
            } else if (message.type === "user" && Array.isArray(message.message?.content)) {
              for (const block of message.message.content) {
                if (block.type !== "tool_result" || !block.tool_use_id) continue;
                const name = toolNames.get(block.tool_use_id);
                if (name) yield { type: "tool", name, status: block.is_error ? "failed" : "completed" };
              }
            } else if (message.type === "rate_limit_event") {
              const info = message.rate_limit_info;
              // older builds report the window's share flat, beside its type
              const utilization = info?.unifiedWindows?.seven_day?.utilization ?? (info?.rateLimitType === "seven_day" ? info.utilization : undefined);
              // A drop is a new quota week: the share counts from its first reading.
              if (typeof utilization === "number" && utilization >= 0 && utilization <= 1) {
                seen.quota = { start: seen.quota && utilization >= seen.quota.end ? seen.quota.start : utilization, end: utilization };
              }
              if (message.rate_limit_info?.status === "rejected") {
                const kind = message.rate_limit_info.rateLimitType;
                const resetsAt = message.rate_limit_info.resetsAt;
                rejected ??= { error: `Claude API rate limit rejected${kind ? ` (${kind})` : ""}`, ...(typeof resetsAt === "number" ? { resetsAt: resetsAt * 1_000 } : {}) };
              }
            } else if (message.type === "system" && message.subtype === "init") {
              sessionId = message.session_id;
            } else if (message.type === "system" && message.subtype === "compact_boundary") {
              const tokens = message.compact_metadata?.pre_tokens;
              if (Number.isSafeInteger(tokens) && Number(tokens) >= 0 && seen.compactions.length < 100) seen.compactions.push(Number(tokens));
            } else if (message.type === "result") {
              result = message;
            }
          }
          drained = true;
          // stdout can end before the process does: an abort or close still stops it until it exits.
          exit = await exited;
        } finally {
          // The consumer stopped iterating early: never leave the child running.
          if (!drained) kill();
          signal.removeEventListener("abort", kill);
          running.delete(kill);
        }

        const session = sessionId ?? result?.session_id;
        const before = options.resume ? reported.get(options.resume) : undefined;
        let usage = callsUsage(callUsage.values(), seen);
        if (session && result?.modelUsage) {
          reported.set(session, result.modelUsage);
          if (before) result = { ...result, modelUsage: usedSince(before, result.modelUsage) };
        } else if (session && usage.models) {
          // a killed run reports no totals, but the session's next ones include it
          reported.set(session, withCalls(before ?? {}, usage.models));
        }
        // No result arrives on abort or crash, so usage falls back to the API calls seen so far.
        if (result) usage = claudeResultUsage(result, seen, usage, before !== undefined);
        const ended = (event: Terminal): Terminal => (session ? { ...event, session } : event);
        if (result) {
          yield ended(resultEvent(result, stopped, usage, rejected));
          return;
        }
        if (rejected || isRateLimitError(stderr)) {
          const failure = exit.error?.message ?? (exit.code !== 0 ? exitMessage("claude", exit.code, exit.signal) : undefined);
          const error = [rejected?.error, failure, stderr.trim()].filter(Boolean).join("\n");
          yield ended({ type: "terminal", status: "failed", error, rateLimited: true, usage, ...(rejected?.resetsAt ? { resetsAt: rejected.resetsAt } : {}) });
          return;
        }
        if (stopped) {
          yield ended({ type: "terminal", status: "interrupted", usage });
          return;
        }
        const failure = exit.error?.message ?? (exit.code !== 0 ? exitMessage("claude", exit.code, exit.signal) : "Claude Code ended without a result");
        const error = [failure, stderr.trim()].filter(Boolean).join("\n");
        yield ended({ type: "terminal", status: "failed", error, usage });
      },
      async close() {
        for (const kill of running) kill();
      },
    };
  }
}
