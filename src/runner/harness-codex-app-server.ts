import type { ChildProcessWithoutNullStreams } from "node:child_process";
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
  child: ChildProcessWithoutNullStreams;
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
}

/**
 * Drives `codex app-server` (JSON-RPC over stdio): one process and one thread per session, each turn a new turn in that
 * thread. A session whose turn failed or was interrupted leaves its process waiting, for `WAIT_MS`, for the session's
 * follow-up (`HarnessOpenOptions.resume`), which then runs as the thread's next turn; otherwise, or once that process
 * has ended, a new process resumes the thread from the transcript in the per-run home.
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
    const key = JSON.stringify([options.cwd, appServerArgs(options), codexEnv(options)]);
    let server: Server | undefined;
    const parked = options.resume === undefined ? undefined : waiting.get(options.resume);
    if (parked) {
      waiting.delete(options.resume!);
      clearTimeout(parked.timer);
      if (parked.server.key === key && !parked.server.exited) server = parked.server;
      else parked.server.kill();
    }
    let lastStatus: string | undefined;
    let stopTurn: (() => void) | undefined;

    const start = async (): Promise<Server> => {
      const child = launcher.spawn(command, appServerArgs(options), { cwd: options.cwd, env: codexEnv(options) });
      let ended!: () => void;
      const proc: Server = { child, key, stderr: "", kill: graceKill(child, killGraceMs), ended: new Promise((resolve) => { ended = resolve; }), rpc: undefined! };
      server = proc;
      child.stderr.setEncoding("utf8").on("data", (data: string) => { proc.stderr = appendTail(proc.stderr, data); });
      proc.rpc = new Rpc(child, () => undefined, (method, params) => proc.listener?.(method, params));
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
        const opened = options.resume
          ? await proc.rpc.request("thread/resume", { threadId: options.resume })
          : await proc.rpc.request("thread/start", { cwd: options.cwd });
        proc.thread = String(record(opened.thread).id);
        return proc;
      } catch (error) {
        // a process without its thread serves no turn: the next one starts another
        proc.kill();
        throw error;
      }
    };

    const runTurn = async (prompt: string, signal: AbortSignal, push: (event: HarnessEvent) => void) => {
      let stopped = false;
      let turnId: string | undefined;
      let graceTimer: NodeJS.Timeout | undefined;
      let status: string | undefined;
      let turnError: Json | undefined;
      /** The code of the last error Codex said it retries. */
      let retrying: unknown;
      let failure: Error | undefined;
      /** Thread totals before the turn and at its last report; the turn's usage is their difference. */
      let before: Json | undefined;
      let latest: Json | undefined;
      let contextWindow: number | undefined;
      let peakContext = 0;
      const started = new Set<string>();
      let finish!: () => void;
      const done = new Promise<void>((resolve) => { finish = resolve; });

      const interrupt = () => {
        void server!.rpc.request("turn/interrupt", { threadId: server!.thread, turnId }).catch(() => {});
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
        if (turnId !== undefined && params.turnId !== undefined && params.turnId !== turnId) return;
        const item = record(params.item);
        const type = String(item.type);
        switch (method) {
          case "item/started":
          case "item/completed": {
            const tool = TOOL_ITEMS.get(type);
            if (tool) {
              const name = type === "mcpToolCall" ? `${String(item.server)}.${String(item.tool)}` : tool;
              if (!started.has(String(item.id))) {
                started.add(String(item.id));
                push({ type: "tool", name, status: "started" });
              }
              if (method === "item/completed") {
                const failed = item.status === "failed" || item.status === "declined" || Boolean(item.error);
                push({ type: "tool", name, status: failed ? "failed" : "completed" });
              }
            } else if (type === "agentMessage" && method === "item/completed" && typeof item.text === "string" && item.text) {
              push({ type: "message", text: item.text });
            } else if (!INPUT_ITEMS.has(type)) {
              // the reasoning summary, among others: the model answers
              push({ type: "activity" });
            }
            break;
          }
          case "thread/tokenUsage/updated": {
            const usage = record(params.tokenUsage);
            const total = record(usage.total);
            const last = record(usage.last);
            before ??= Object.fromEntries(Object.keys(total).map((name) => [name, count(total[name]) - count(last[name])]));
            latest = total;
            if (count(usage.modelContextWindow) > 0) contextWindow = count(usage.modelContextWindow);
            peakContext = Math.max(peakContext, count(last.inputTokens));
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
        const proc = server?.thread && !server.exited ? server : await start();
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
      // A process that died gave no code: only then does its stderr say what stopped it.
      const rateLimited = codeLimit(code) ?? codeLimit(retrying) ?? (exited && code === undefined ? limitOf(server?.stderr) : undefined);
      const filterBlocked = !rateLimited && code === "cyberPolicy";
      const usage: Usage = latest && before
        ? {
            ...codexUsage({
              input_tokens: count(latest.inputTokens) - count(before.inputTokens),
              cached_input_tokens: count(latest.cachedInputTokens) - count(before.cachedInputTokens),
              cache_write_input_tokens: count(latest.cacheWriteInputTokens) - count(before.cacheWriteInputTokens),
              output_tokens: count(latest.outputTokens) - count(before.outputTokens),
              reasoning_output_tokens: count(latest.reasoningOutputTokens) - count(before.reasoningOutputTokens),
            }),
            ...(contextWindow ? { contextWindow } : {}),
            ...(peakContext ? { peakContext } : {}),
          }
        : { ...UNREPORTED_USAGE };
      const session = server?.thread ? { session: server.thread } : {};
      if (status === "completed" && !turnError && !failure) {
        lastStatus = "completed";
        push({ type: "terminal", status: "completed", usage });
        return;
      }
      lastStatus = status ?? "failed";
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
        const thread = proc.thread;
        // A turn that failed or was interrupted may be followed up in the same thread: its process waits for that.
        if (thread && !proc.exited && lastStatus !== undefined && lastStatus !== "completed") {
          waiting.get(thread)?.server.kill();
          const timer = setTimeout(() => {
            if (waiting.get(thread)?.server === proc) waiting.delete(thread);
            proc.kill();
          }, waitMs);
          timer.unref();
          waiting.set(thread, { server: proc, timer });
        } else proc.kill();
      },
    };
  }
}
