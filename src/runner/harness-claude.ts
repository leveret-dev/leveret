import { join } from "node:path";
import { createInterface } from "node:readline";
import { HARNESS_SETTINGS_DIR } from "./harness-env.js";
import { appendTail, exitMessage, graceKill, limitOf, localLauncher, STOP_HOOK, stopHookEnv, type Counts, type Harness, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type ModelUsage as ModelCounts, type ProcessLauncher, UNREPORTED_USAGE, type Usage } from "./harness.js";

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
    // its default prints thinking blocks without their text, which the review's transcript keeps
    "--thinking-display=summarized",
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
interface Seen { peaks: Map<string, number>; compactions: number[]; quota?: { start: number; end: number }; resetsAt?: number }

const tokens = (counts: Counts): number => counts.input + counts.cachedInput + (counts.cacheWrite ?? 0) + counts.output;

/**
 * Sums `modelUsage` over every model the turn used (subagents and internal calls included), each also kept with its
 * context window and largest prompt. Without it, the main loop's `usage`, on the one model the calls seen ran on; a
 * result with no counts, or zero ones when calls with counts were seen, leaves the calls seen (`observed`). Claude Code writes a `compact_boundary` for
 * each compaction, so a turn without one had none.
 */
function claudeResultUsage(result: ResultMessage, seen: Seen, observed: Usage): Usage {
  const entries = Object.entries(result.modelUsage ?? {});
  if (entries.length === 0) {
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
  return { ...models.reduce<Counts>(addUsage, { ...ZERO }), models, ...facts(seen) };
}

const facts = (seen: Seen) => ({ compactions: seen.compactions, ...(seen.quota ? { weeklyQuota: seen.quota } : {}), ...(seen.quota && seen.resetsAt ? { weeklyResetsAt: seen.resetsAt } : {}) });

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

function resultEvent(result: ResultMessage, aborted: boolean, usage: Usage, rejected?: string): Terminal {
  if (result.subtype === "success" && !result.is_error) return { type: "terminal", status: "completed", usage };
  const resultError = result.subtype === "success"
    ? result.result || "error"
    : [result.subtype, ...(result.errors ?? [])].filter(Boolean).join(": ");
  const status = result.api_error_status;
  const reported = status === 529 ? "capacity" : limitOf(resultError) ?? (status === 429 ? "short" : undefined);
  // a rejected usage window is a long limit, unless the run ended on a lack of capacity
  const rateLimited = rejected && reported !== "capacity" ? "long" : reported;
  if (rateLimited) return { type: "terminal", status: "failed", error: [rejected, resultError].filter(Boolean).join("\n"), rateLimited, usage };
  if (aborted) return { type: "terminal", status: "interrupted", usage };
  return { type: "terminal", status: "failed", error: resultError || "error", usage };
}

type Terminal = Extract<HarnessEvent, { type: "terminal" }>;

interface Block { type: string; id?: string; name?: string; text?: string; thinking?: string; tool_use_id?: string; is_error?: boolean }
type StreamMessage =
  | { type: "assistant"; message?: { id: string; model?: string; content?: Block[]; usage?: ApiUsage } }
  | { type: "user"; message?: { content?: string | Block[] } }
  | { type: "rate_limit_event"; rate_limit_info?: { status?: string; rateLimitType?: string; resetsAt?: number; utilization?: number; unifiedWindows?: { seven_day?: { utilization?: number; resetsAt?: number } } } }
  | ResultMessage
  | { type: "system"; subtype?: string; session_id?: string; compact_metadata?: { pre_tokens?: number } };

/** Each model's counts in a result's `modelUsage`. */
export type ClaudeTotals = Record<string, ModelUsage>;

/**
 * `modelUsage` less the totals an earlier result of the same process reported (`claude --input-format stream-json` counts
 * them over the process): a model whose counts did not move drops out.
 */
function since(result: ResultMessage, base: ClaudeTotals): ResultMessage {
  if (!result.modelUsage) return result;
  const entries = Object.entries(result.modelUsage).flatMap(([model, m]): Array<[string, ModelUsage]> => {
    const b = base[model];
    if (!b) return [[model, m]];
    const spent = {
      ...m,
      inputTokens: m.inputTokens - b.inputTokens,
      cacheReadInputTokens: m.cacheReadInputTokens - b.cacheReadInputTokens,
      cacheCreationInputTokens: m.cacheCreationInputTokens - b.cacheCreationInputTokens,
      outputTokens: m.outputTokens - b.outputTokens,
      ...(m.thinkingTokens !== undefined ? { thinkingTokens: m.thinkingTokens - (b.thinkingTokens ?? 0) } : {}),
    };
    return spent.inputTokens || spent.cacheReadInputTokens || spent.cacheCreationInputTokens || spent.outputTokens ? [[model, spent]] : [];
  });
  return { ...result, modelUsage: Object.fromEntries(entries) };
}

/** How a Claude Code process ended. */
export interface ClaudeExit { code: number | null; signal: NodeJS.Signals | null; error?: Error }

/** One turn read from Claude Code's stream-json output, by either driver: the events each line stands for, and how the turn ended. */
export class ClaudeTurn {
  private readonly toolNames = new Map<string, string>();
  // Per API call, keyed by message id: streamed assistant messages repeat it once per content block.
  private readonly callUsage = new Map<string, { model?: string; counts: Counts }>();
  private readonly seen: Seen = { peaks: new Map(), compactions: [] };
  private rejected: string | undefined;
  /** The turn's `result` message, its last, once it has come. */
  result: ResultMessage | undefined;
  session: string | undefined;

  /** The events one stdout line stands for. */
  *read(line: string): Generator<HarnessEvent> {
    let message: StreamMessage;
    try { message = JSON.parse(line) as StreamMessage; } catch { return; }
    if (typeof message !== "object" || message === null) return;
    const seen = this.seen;
    if (message.type === "assistant") {
      // Claude Code's own message, such as "API Error: Request rejected (429)": the result carries it too
      if (message.message?.model === "<synthetic>") return;
      if (message.message?.usage) {
        const call = apiUsage(message.message.usage);
        this.callUsage.set(message.message.id, { model: message.message.model, counts: call });
        const model = message.message.model;
        const prompt = call.input + call.cachedInput + (call.cacheWrite ?? 0);
        if (model && prompt > (seen.peaks.get(model) ?? 0)) seen.peaks.set(model, prompt);
      }
      const text: string[] = [];
      for (const block of message.message?.content ?? []) {
        if (block.type === "text" && block.text) text.push(block.text);
        if (block.type === "thinking" && block.thinking) yield { type: "thinking", text: block.thinking };
        else if (block.type === "thinking" || block.type === "redacted_thinking") yield { type: "activity" };
        if (block.type === "tool_use" && block.id && block.name) {
          this.toolNames.set(block.id, block.name);
          yield { type: "tool", name: block.name, status: "started" };
        }
      }
      if (text.length) yield { type: "message", text: text.join("") };
    } else if (message.type === "user" && Array.isArray(message.message?.content)) {
      for (const block of message.message.content) {
        if (block.type !== "tool_result" || !block.tool_use_id) continue;
        const name = this.toolNames.get(block.tool_use_id);
        if (name) yield { type: "tool", name, status: block.is_error ? "failed" : "completed" };
      }
    } else if (message.type === "rate_limit_event") {
      const info = message.rate_limit_info;
      // older builds report the window's share and reset flat, beside its type; each may come without the other
      const nested = info?.unifiedWindows?.seven_day;
      const flat = info?.rateLimitType === "seven_day" ? info : undefined;
      const share = typeof nested?.utilization === "number" ? nested.utilization : flat?.utilization;
      // usage can run past the window's cap: a share above 1 is the whole quota
      const utilization = typeof share === "number" ? Math.min(share, 1) : undefined;
      let sameWeek = true;
      // A drop is a new quota week: the share counts from its first reading.
      if (typeof utilization === "number" && utilization >= 0) {
        sameWeek = seen.quota !== undefined && utilization >= seen.quota.end;
        seen.quota = { start: sameWeek ? seen.quota!.start : utilization, end: utilization };
      }
      // the week's reset, in epoch seconds; a reading may leave it out, and a new week's is not the old one's
      const resetsAt = typeof nested?.resetsAt === "number" ? nested.resetsAt : flat?.resetsAt;
      if (typeof resetsAt === "number" && Number.isFinite(resetsAt) && resetsAt > 0) seen.resetsAt = resetsAt * 1000;
      else if (!sameWeek) seen.resetsAt = undefined;
      if (info?.status === "rejected") {
        const kind = info.rateLimitType;
        this.rejected ??= `Claude API rate limit rejected${kind ? ` (${kind})` : ""}`;
      }
    } else if (message.type === "system" && message.subtype === "init") {
      this.session = message.session_id;
    } else if (message.type === "system" && message.subtype === "compact_boundary") {
      const tokens = message.compact_metadata?.pre_tokens;
      if (Number.isSafeInteger(tokens) && Number(tokens) >= 0 && seen.compactions.length < 100) seen.compactions.push(Number(tokens));
    } else if (message.type === "result") {
      this.result = message;
    }
  }

  /**
   * The turn's terminal event. `stopped`: the turn was aborted; `stderr`: the process's stderr tail; `exit`: how the
   * process ended, once it has. `base`: the totals the result's `modelUsage` counts from, undefined when they are not
   * known (a resumed session's first result counts the whole session, which would count the earlier runs again): then
   * the calls seen count the turn, which undercounts it slightly.
   */
  terminal(stopped: boolean, stderr: string, exit: ClaudeExit | undefined, base: ClaudeTotals | undefined): Terminal {
    const failure = exit?.error?.message ?? (exit && exit.code !== 0 ? exitMessage("claude", exit.code, exit.signal) : undefined);
    const { result, rejected, seen } = this;
    const session = this.session ?? result?.session_id;
    // No result arrives on abort or crash, so usage falls back to the API calls seen so far.
    const calls = callsUsage(this.callUsage.values(), seen);
    const usage = result && base ? claudeResultUsage(since(result, base), seen, calls) : calls;
    const ended = (event: Terminal): Terminal => (session ? { ...event, session } : event);
    if (result) return ended(resultEvent(result, stopped, usage, rejected));
    const rateLimited = rejected ? "long" : limitOf(stderr);
    if (rateLimited) return ended({ type: "terminal", status: "failed", error: [rejected, failure, stderr.trim()].filter(Boolean).join("\n"), rateLimited, usage });
    if (stopped) return ended({ type: "terminal", status: "interrupted", usage });
    return ended({ type: "terminal", status: "failed", error: [failure ?? "Claude Code ended without a result", stderr.trim()].filter(Boolean).join("\n"), usage });
  }
}

export class ClaudeHarness implements Harness {
  readonly id = "claude" as const;
  constructor(private readonly command = "claude", private readonly killGraceMs = 5_000, private readonly launcher: ProcessLauncher = localLauncher) {}

  async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    const { command, killGraceMs, launcher } = this;
    const running = new Set<() => void>();
    return {
      async *runTurn(prompt: string, signal: AbortSignal): AsyncIterable<HarnessEvent> {
        const child = launcher.spawn(command, claudeArgs(options), { cwd: options.cwd, env: claudeEnv(options) });
        let stderr = "";
        child.stderr.setEncoding("utf8").on("data", (data: string) => { stderr = appendTail(stderr, data); });
        const exited = new Promise<ClaudeExit>((resolve) => {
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

        const turn = new ClaudeTurn();
        let drained = false;
        let exit: Awaited<typeof exited>;
        try {
          for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) yield* turn.read(line);
          drained = true;
          // stdout can end before the process does: an abort or close still stops it until it exits.
          exit = await exited;
        } finally {
          // The consumer stopped iterating early: never leave the child running.
          if (!drained) kill();
          signal.removeEventListener("abort", kill);
          running.delete(kill);
        }
        yield turn.terminal(stopped, stderr, exit, options.resume ? undefined : {});
      },
      async close() {
        for (const kill of running) kill();
      },
    };
  }
}
