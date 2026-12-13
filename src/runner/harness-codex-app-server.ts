import { Rpc } from "./harness-acp.js";
import { codexConfig, codexEnv, codexUsage } from "./harness-codex.js";
import { appendTail, exitMessage, graceKill, limitOf, localLauncher, toml, UNREPORTED_USAGE, type Harness, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type Limit, type ProcessLauncher, type Usage } from "./harness.js";

type Json = Record<string, unknown>;
const record = (value: unknown): Json => (value && typeof value === "object" ? value as Json : {});
const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

/** `codex app-server`'s argv: `codex exec`'s settings (`codexConfig`), and the model as one, as app-server takes no `-m`. */
export function appServerArgs(o: HarnessOpenOptions): string[] {
  return ["app-server", ...(o.model ? ["-c", `model=${toml(o.model)}`] : []), ...codexConfig(o)];
}

/** The tool items, by the names `codex exec` gives them, so that the tool counts read the same under either driver. */
const TOOL_ITEMS = new Map([
  ["mcpToolCall", "mcp_tool_call"],
  ["commandExecution", "command_execution"],
  ["webSearch", "web_search"],
  ["fileChange", "file_change"],
  ["collabAgentToolCall", "collab_tool_call"],
]);
/** Items that are no output of the model: the turn's own prompt and a hook's. */
const INPUT_ITEMS = new Set(["userMessage", "hookPrompt"]);
/** Collaboration calls `codex exec` leaves out of its events, so the tool counts leave them out too. */
const UNCOUNTED_COLLAB = new Set(["sendMessage", "followupTask", "interruptAgent", "listAgents"]);

/**
 * A stdout line that carries the prompt, which the operator's copy of the output leaves out (`LaunchOptions.omit`): an
 * input item, or an answer (`thread/resume`'s holds the thread's history). Leveret reads no answer as output.
 */
export function carriesPrompt(line: string): boolean {
  let message: Json;
  try { message = record(JSON.parse(line)); } catch { return false; }
  return message.method === undefined || INPUT_ITEMS.has(String(record(record(message.params).item).type));
}

/** Whether a token report counts tokens: after a context-window error, Codex reports a full window with no counts. */
const counted = (total: Json): boolean => count(total.inputTokens) > 0;
/** Streamed deltas: Leveret reads whole items, and the operator's copy of the output stays readable without them. */
const DELTAS = [
  "item/agentMessage/delta", "item/plan/delta", "item/reasoning/summaryTextDelta", "item/reasoning/summaryPartAdded",
  "item/reasoning/textDelta", "item/commandExecution/outputDelta", "item/fileChange/outputDelta",
];

const LIMIT_CODES = new Map<string, Limit>([
  ["usageLimitExceeded", "long"],
  ["apiKeySpendLimitExceeded", "long"],
  ["projectSpendLimitExceeded", "long"],
  ["organizationSpendLimitExceeded", "long"],
  ["rateLimitExceeded", "short"],
  ["serverOverloaded", "capacity"],
  ["flexUnavailable", "capacity"],
  ["policyCapacityUnavailable", "capacity"],
]);

/** The limit a `codexErrorInfo` names: by its code, or by the HTTP status a connection failure carries. */
export function codeLimit(code: unknown): Limit | undefined {
  if (typeof code === "string") return LIMIT_CODES.get(code);
  const status = Object.values(record(code)).map((detail) => record(detail).httpStatusCode).find((value) => value !== undefined);
  return status === 429 ? "short" : status === 529 ? "capacity" : undefined;
}

/** How long a process whose turn a limit or the filter stopped waits for the session's follow-up (`runPhase` waits at most an hour). */
const WAIT_MS = 60 * 60_000;

/** One `codex app-server` process, with the single thread it runs. */
interface Server {
  rpc: Rpc;
  kill(): void;
  /** What the process was started with: a follow-up with other options needs a process of its own. */
  key: string;
  thread?: string;
  stderr: string;
  exited?: Error;
  /** Resolves when the process has ended. */
  ended: Promise<void>;
  /** The running turn's notifications. */
  listener?: (method: string, params: Json) => void;
  /** The thread's token totals as last reported: the baseline of the next turn's usage. */
  totals?: Json;
}

/**
 * Drives `codex app-server` (JSON-RPC over stdio): one process and one thread per session, each turn a new turn in that
 * thread. A session whose turn a limit or the filter stopped, which the runner resumes, leaves its process waiting, for
 * `WAIT_MS`, for that follow-up (`HarnessOpenOptions.resume`), which then runs as the thread's next turn; once that
 * process has ended, a new process resumes the thread from the transcript in the per-run home. Every other session's
 * process ends with it.
 */
export class CodexAppServerHarness implements Harness {
  readonly id = "codex" as const;
  private readonly waiting = new Map<string, { server: Server; timer: NodeJS.Timeout }>();

  constructor(
    private readonly command = "codex",
    private readonly killGraceMs = 5_000,
    private readonly launcher: ProcessLauncher = localLauncher,
    private readonly waitMs = WAIT_MS,
  ) {}

  async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    const { command, killGraceMs, launcher, waiting, waitMs } = this;
    const args = appServerArgs(options);
    const env = codexEnv(options);
    const key = JSON.stringify([options.cwd, args, env]);
    let server: Server | undefined;
    const parked = options.resume === undefined ? undefined : waiting.get(options.resume);
    if (parked) {
      waiting.delete(options.resume!);
      clearTimeout(parked.timer);
      if (parked.server.key === key) server = parked.server;
      else parked.server.kill();
    }
    /** Whether the last turn ended in a limit or the filter, which the runner follows up in the same thread. */
    let followed = false;
    let stopTurn: (() => void) | undefined;
    /** The session's thread, once it has one, else the one it was opened to resume: a new process resumes it. */
    let thread = options.resume;

    const start = async (): Promise<Server> => {
      const child = launcher.spawn(command, args, { cwd: options.cwd, env, omit: carriesPrompt });
      let ended!: () => void;
      const proc: Server = { key, stderr: "", kill: graceKill(child, killGraceMs), ended: new Promise((resolve) => { ended = resolve; }), rpc: undefined! };
      server = proc;
      child.stderr.setEncoding("utf8").on("data", (data: string) => { proc.stderr = appendTail(proc.stderr, data); });
      proc.rpc = new Rpc(child, () => undefined, (method, params) => {
        if (proc.listener) proc.listener(method, params);
        // a resumed thread's replayed totals can come before the turn listens: they are the next turn's baseline
        else if (method === "thread/tokenUsage/updated" && counted(record(record(params.tokenUsage).total))) proc.totals = record(record(params.tokenUsage).total);
      });
      const exit = (error: Error) => {
        proc.exited ??= error;
        proc.rpc.close(proc.exited);
        ended();
      };
      child.once("error", exit);
      child.once("close", (code, signal) => exit(new Error(exitMessage("codex", code, signal))));
      try {
        await proc.rpc.request("initialize", {
          clientInfo: { name: "leveret", version: "1" },
          capabilities: { experimentalApi: false, requestAttestation: false, optOutNotificationMethods: DELTAS },
        });
        proc.rpc.notify("initialized", {});
        const opened = thread
          ? await proc.rpc.request("thread/resume", { threadId: thread })
          : await proc.rpc.request("thread/start", { cwd: options.cwd });
        proc.thread = thread = String(record(opened.thread).id);
        return proc;
      } catch (error) {
        // a process without its thread serves no turn: the next one starts another; its stderr tells why
        proc.kill();
        await proc.ended;
        throw error;
      }
    };

    const runTurn = async (prompt: string, signal: AbortSignal, push: (event: HarnessEvent) => void) => {
      let stopped = false;
      let turnId: string | undefined;
      let graceTimer: NodeJS.Timeout | undefined;
      let status: string | undefined;
      let turnError: Json | undefined;
      /** The code of an error Codex said it retries, until the model goes on. */
      let retrying: unknown;
      let failure: Error | undefined;
      /**
       * The thread's token reports during the turn, by the turn each names: the turn's usage is the difference of its
       * last total and the totals before it, which a resumed thread repeats under its earlier turn before the turn's id
       * is known (#248).
       */
      const reports: Array<{ turn: unknown; total: Json; last: Json; window: number }> = [];
      /** The thread's totals as the turn's process last reported them, read once the turn has its process. */
      let totalsBefore: Json | undefined;
      const started = new Set<string>();
      let finish!: () => void;
      const done = new Promise<void>((resolve) => { finish = resolve; });

      const interrupt = () => {
        // Codex refuses it for a turn it has not begun yet, when the process goes at once, or one it has just ended
        void server!.rpc.request("turn/interrupt", { threadId: server!.thread, turnId }).catch(() => { if (status === undefined) server?.kill(); });
        graceTimer = setTimeout(() => server?.kill(), killGraceMs).unref();
      };
      const stop = () => {
        if (stopped) return;
        stopped = true;
        // Codex's interrupt first, once the turn is known; before, or when Codex does not end it, the process goes.
        if (turnId) interrupt();
        else server?.kill();
      };
      const onNotification = (method: string, params: Json) => {
        if (params.threadId !== server?.thread) return;
        if (method === "thread/tokenUsage/updated") {
          const usage = record(params.tokenUsage);
          if (counted(record(usage.total))) reports.push({ turn: params.turnId, total: record(usage.total), last: record(usage.last), window: count(usage.modelContextWindow) });
          return;
        }
        if (turnId !== undefined && params.turnId !== undefined && params.turnId !== turnId) return;
        const item = record(params.item);
        const type = String(item.type);
        switch (method) {
          case "item/started":
          case "item/completed": {
            // new output: the model went on after the retry (an item Codex ends as the turn stops is none)
            if (method === "item/started" && !INPUT_ITEMS.has(type)) retrying = undefined;
            const tool = type === "collabAgentToolCall" && UNCOUNTED_COLLAB.has(String(item.tool)) ? undefined : TOOL_ITEMS.get(type);
            if (type === "subAgentActivity" && item.kind === "started") {
              // as `codex exec` reports a subagent's start: a spawn, begun and ended, once per subagent
              const agent = `agent:${String(item.agentThreadId)}`;
              if (!started.has(agent)) {
                started.add(agent);
                push({ type: "tool", name: "collab_tool_call", status: "started" });
                push({ type: "tool", name: "collab_tool_call", status: "completed" });
              }
            } else if (tool) {
              const name = type === "mcpToolCall" ? `${String(item.server)}.${String(item.tool)}` : tool;
              if (!started.has(String(item.id))) {
                started.add(String(item.id));
                push({ type: "tool", name, status: "started" });
              }
              if (method === "item/completed") {
                const failed = item.status === "failed" || item.status === "declined" || item.status === "interrupted" || Boolean(item.error);
                push({ type: "tool", name, status: failed ? "failed" : "completed" });
              }
            } else if (type === "agentMessage" && method === "item/completed" && typeof item.text === "string" && item.text) {
              push({ type: "message", text: item.text });
            } else if (type === "reasoning" && method === "item/completed" && Array.isArray(item.summary) && item.summary.length) {
              push({ type: "thinking", text: item.summary.filter((part) => typeof part === "string").join("\n") });
            } else if (!INPUT_ITEMS.has(type) && (method === "item/completed" || (type !== "agentMessage" && type !== "reasoning"))) {
              // as under `codex exec`, a message or reasoning the model has only begun is no answer yet
              push({ type: "activity" });
            }
            break;
          }
          case "error": {
            const error = record(params.error);
            if (params.willRetry === true) retrying = error.codexErrorInfo;
            else turnError ??= error;
            break;
          }
          case "turn/completed": {
            const turn = record(params.turn);
            if (turnId !== undefined && turn.id !== turnId) return;
            status = String(turn.status);
            if (turn.error) turnError = record(turn.error);
            finish();
            break;
          }
        }
      };

      if (signal.aborted) stop();
      signal.addEventListener("abort", stop, { once: true });
      stopTurn = stop;
      try {
        if (stopped) throw new Error("cancelled before the turn started");
        let proc = server?.thread && !server.exited ? server : undefined;
        // an earlier turn's stderr says nothing about how this one ends
        if (proc) proc.stderr = "";
        else proc = await start();
        totalsBefore = proc.totals;
        if (stopped) throw new Error("cancelled before the turn started");
        void proc.ended.then(finish);
        proc.listener = onNotification;
        const response = await proc.rpc.request("turn/start", { threadId: proc.thread, input: [{ type: "text", text: prompt, text_elements: [] }] });
        turnId = String(record(response.turn).id);
        if (stopped) interrupt();
        await done;
      } catch (caught) {
        failure = caught as Error;
      } finally {
        clearTimeout(graceTimer);
        signal.removeEventListener("abort", stop);
        if (stopTurn === stop) stopTurn = undefined;
        if (server) server.listener = undefined;
      }

      const exited = server?.exited;
      const code = turnError?.codexErrorInfo;
      // A verdict of the turn's own (a code, or an HTTP status) decides; without one (no code, `other` or a dropped connection), the limit Codex was
      // still retrying; a process that died gave no code, and only then does its stderr say what stopped it.
      const verdict = (typeof code === "string" && code !== "other")
        || Object.values(record(code)).some((detail) => typeof record(detail).httpStatusCode === "number");
      const rateLimited = codeLimit(code) ?? (verdict ? undefined : codeLimit(retrying) ?? (exited ? limitOf(server?.stderr) : undefined));
      const filterBlocked = !rateLimited && code === "cyberPolicy";
      const own = reports.filter((report) => report.turn === turnId);
      const first = own[0];
      const end = own.at(-1)?.total;
      const base = reports.filter((report) => report.turn !== turnId).at(-1)?.total ?? totalsBefore
        ?? (first && Object.fromEntries(Object.keys(first.total).map((name) => [name, count(first.total[name]) - count(first.last[name])])));
      if (server && (end ?? base)) server.totals = end ?? base;
      const contextWindow = (own.findLast((report) => report.window > 0) ?? reports.findLast((report) => report.window > 0))?.window;
      // a report that repeats the totals before the turn (Codex sends one as rate limits update) repeats an earlier call
      const peakContext = Math.max(0, ...own.filter((report) => count(report.total.totalTokens) !== count(base?.totalTokens)).map((report) => count(report.last.inputTokens)));
      const spent = (name: string) => count(end?.[name]) - count(base?.[name]);
      const usage: Usage = end && base
        ? {
            ...codexUsage({
              input_tokens: spent("inputTokens"),
              cached_input_tokens: spent("cachedInputTokens"),
              cache_write_input_tokens: spent("cacheWriteInputTokens"),
              output_tokens: spent("outputTokens"),
              reasoning_output_tokens: spent("reasoningOutputTokens"),
            }),
            ...(contextWindow ? { contextWindow } : {}),
            ...(peakContext ? { peakContext } : {}),
          }
        : { ...UNREPORTED_USAGE };
      const session = server?.thread ? { session: server.thread } : {};
      followed = false;
      if (status === "completed" && !turnError && !failure) {
        push({ type: "terminal", status: "completed", usage });
        return;
      }
      followed = Boolean(rateLimited || filterBlocked);
      if ((stopped || status === "interrupted") && !rateLimited) {
        push({ type: "terminal", status: "interrupted", usage, ...session });
        return;
      }
      const reason = typeof turnError?.message === "string" && turnError.message
        ? turnError.message
        : failure?.message ?? exited?.message ?? `Codex ended the turn as ${status}`;
      const error = [reason, exited ? server?.stderr.trim() : undefined].filter(Boolean).join("\n");
      push({ type: "terminal", status: "failed", error, ...(rateLimited ? { rateLimited } : {}), ...(filterBlocked ? { filterBlocked } : {}), usage, ...session });
    };

    return {
      async *runTurn(prompt: string, signal: AbortSignal): AsyncIterable<HarnessEvent> {
        const events: HarnessEvent[] = [];
        let wake: (() => void) | undefined;
        let finished = false;
        const work = runTurn(prompt, signal, (event) => { events.push(event); wake?.(); })
          .finally(() => { finished = true; wake?.(); });
        try {
          for (;;) {
            if (events.length) yield events.shift()!;
            else if (finished) return;
            else await new Promise<void>((resolve) => { wake = resolve; });
          }
        } finally {
          // The consumer stopped iterating early: never leave the process running.
          if (!finished) {
            server?.kill();
            await work;
          }
        }
      },
      async close() {
        if (stopTurn) {
          stopTurn();
          server?.kill();
          return;
        }
        const proc = server;
        if (!proc) return;
        const kept = proc.thread;
        // the runner follows up a limit or the filter's block in the same thread: its process waits for that
        if (kept && !proc.exited && followed) {
          waiting.get(kept)?.server.kill();
          const timer = setTimeout(() => {
            if (waiting.get(kept)?.server === proc) waiting.delete(kept);
            proc.kill();
          }, waitMs);
          timer.unref();
          waiting.set(kept, { server: proc, timer });
        } else proc.kill();
      },
    };
  }
}
