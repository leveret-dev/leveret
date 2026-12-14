import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { realpathSync } from "node:fs";
import { posix } from "node:path";
import { createInterface } from "node:readline";
import { appendTail, exitMessage, graceKill, limitOf, localLauncher, UNREPORTED_USAGE, type Harness, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type Limit, type ProcessLauncher, type Usage } from "./harness.js";

/** The name Leveret's MCP server gets in `session/new`; tool calls on it are pre-approved. */
export const ACP_MCP_SERVER = "leveret";
/** ACP tool kinds that are allowed once per request without a path check; the container is the sandbox. */
const ALLOWED_KINDS = new Set(["think", "fetch", "execute"]);
/** Read-only kinds that touch files: allowed only when every path they name is readable. */
const FILE_KINDS = new Set(["read", "search"]);
/** Input fields that may name a path, whatever an agent calls them (`path`, `AbsolutePath`, `paths`, `dir_path`...). */
const PATH_FIELD = /path|file|dir/i;
/** The kind of an MCP tool call, and ACP's default: only under it does a Leveret tool name count. */
const MCP_KIND = "other";

type Json = Record<string, unknown>;
const record = (value: unknown): Json => (value && typeof value === "object" ? value as Json : {});


/** What differs between ACP agents: how to start them and log in. The agent's own system prompt is left as it is. */
export interface AcpFlavor {
  id: Extract<Harness["id"], "antigravity" | "grok">;
  /** The agent's argv. */
  args(o: HarnessOpenOptions): string[];
  /** The agent's whole environment, built from the caller's allowlist and the per-run home. */
  env(o: HarnessOpenOptions): Record<string, string>;
  /** The `authenticate` method id for this environment; without one the agent finds its login itself (Grok, whose `authenticate` starts a sign-in). */
  authMethod?(env: Record<string, string>): string;
  /** Model and effort go through `session/set_config_option` (otherwise the argv carries them). */
  configModel: boolean;
  /** Leveret's MCP server comes from the agent's own config file (Grok's `config.toml`), not from `session/new`. */
  configMcp?: boolean;
  /**
   * The agent resumes a session in a new process (`session/resume`): each turn names its session, a process whose turn a
   * limit stopped waits for the runner's follow-up, and a process that ended is replaced by one that resumes the session.
   */
  resumes?: boolean;
  /** The error an agent message reports for a turn the agent still ends with `end_turn`. */
  turnError?(message: string): string | undefined;
  /** The turn's usage from the `session/prompt` response; by default ACP's `usage` (`acpUsage`). */
  usage?(response: Json): Usage | undefined;
}

interface AcpUsage {
  inputTokens?: number;
  outputTokens?: number;
  cachedReadTokens?: number;
  cachedWriteTokens?: number;
  thoughtTokens?: number;
}

/** ACP's (unstable) `PromptResponse.usage`, mapped to `Usage`; Antigravity's `inputTokens` already excludes the cache. */
export function acpUsage(u: AcpUsage): Usage {
  return {
    input: u.inputTokens ?? 0,
    cachedInput: u.cachedReadTokens ?? 0,
    cacheWrite: u.cachedWriteTokens ?? 0,
    output: u.outputTokens ?? 0,
    reasoning: u.thoughtTokens ?? 0,
  };
}

/**
 * `server.tool` for an MCP call (Antigravity's `ServerName`/`ToolName`, Grok's `use_tool` of `server__tool`), else the
 * ACP tool kind, which Grok's first report of a call leaves to its `x.ai/tool` meta.
 */
export function acpToolName(toolCall: Json): string {
  const input = record(toolCall.rawInput);
  if (typeof input.ServerName === "string" && typeof input.ToolName === "string") return `${input.ServerName}.${input.ToolName}`;
  if (typeof input.tool_name === "string" && input.tool_name.indexOf("__") > 0) return input.tool_name.replace("__", ".");
  const kind = toolCall.kind ?? record(record(toolCall._meta)["x.ai/tool"]).kind;
  return typeof kind === "string" ? kind : "other";
}

interface PermissionOption { optionId: string; kind: string }

/** The paths a tool call names: its locations and every string (or string array) input field named like a path. */
function toolCallPaths(toolCall: Json): string[] {
  const locations = (Array.isArray(toolCall.locations) ? toolCall.locations : []).map((location) => record(location).path);
  const fields = Object.entries(record(toolCall.rawInput)).filter(([key]) => PATH_FIELD.test(key)).flatMap(([, value]) => (Array.isArray(value) ? value : [value]));
  return [...locations, ...fields].filter((path): path is string => typeof path === "string");
}

/** `path` with the symlinks of its longest existing prefix resolved, so a link to a file outside resolves there. */
function realPath(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    const parent = posix.dirname(path);
    return parent === path ? path : posix.join(realPath(parent), posix.basename(path));
  }
}

/**
 * Answers `session/request_permission`: rejection for anything that writes (`edit`, `delete`, `move`), whatever
 * its name; once-only approval for Leveret's MCP tools, `execute`, read-only kinds (`think`, `fetch`), and
 * file reads/searches whose every path is inside `readable` (paths relative to `cwd`, symlinks resolved).
 * A persistent "always" choice is never picked.
 */
export function permissionOutcome(params: Json, cwd: string, readable: readonly string[]): Json {
  const toolCall = record(params.toolCall);
  const options = (Array.isArray(params.options) ? params.options : []) as PermissionOption[];
  const kind = String(toolCall.kind ?? MCP_KIND);
  const roots = readable.map(realPath);
  const inside = (path: string) => {
    // The agent may expand `~` or read a URI; Leveret resolves neither, so it refuses both.
    if (/^~|^file:|:\/\//.test(path)) return false;
    const absolute = realPath(posix.resolve(cwd, path));
    return roots.some((root) => absolute === root || absolute.startsWith(`${root}/`));
  };
  const paths = FILE_KINDS.has(kind) ? toolCallPaths(toolCall) : [];
  const allowed =
    kind === MCP_KIND ? acpToolName(toolCall).startsWith(`${ACP_MCP_SERVER}.`)
      // A read or search naming no path Leveret can check is refused.
      : FILE_KINDS.has(kind) ? paths.length > 0 && paths.every(inside)
      : ALLOWED_KINDS.has(kind);
  const option = allowed ? options.find((o) => o.kind === "allow_once") : options.find((o) => o.kind === "reject_once") ?? options.find((o) => o.kind === "reject_always");
  return { outcome: option ? { outcome: "selected", optionId: option.optionId } : { outcome: "cancelled" } };
}

/** A JSON-RPC error answer, with the code and data the agent gave. */
export type RpcError = Error & { code?: unknown; data?: unknown };

/** JSON-RPC 2.0 over NDJSON on an agent's stdio (ACP agents, `codex app-server`): the methods Leveret uses need no SDK. */
export class Rpc {
  private next = 0;
  private readonly pending = new Map<number, { resolve(value: Json): void; reject(error: Error): void }>();
  private closed?: Error;

  constructor(
    private readonly child: ChildProcessWithoutNullStreams,
    onRequest: (method: string, params: Json) => Json | undefined,
    onNotification: (method: string, params: Json) => void,
  ) {
    child.stdin.on("error", () => {}); // EPIPE after the agent exits; the exit reports it.
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    // a stdout that fails (the operator's copy of it, see `observedLauncher`) ends the calls, not the runner
    lines.on("error", (error) => this.close(error));
    lines.on("line", (line) => {
      let message: Json;
      try { message = record(JSON.parse(line)); } catch { return; }
      const { id, method } = message;
      if (typeof method === "string" && id !== undefined) {
        const result = onRequest(method, record(message.params));
        this.send(result ? { jsonrpc: "2.0", id, result } : { jsonrpc: "2.0", id, error: { code: -32601, message: `${method} is not supported` } });
      } else if (typeof method === "string") {
        onNotification(method, record(message.params));
      } else if (typeof id === "number" && this.pending.has(id)) {
        const call = this.pending.get(id)!;
        this.pending.delete(id);
        if (message.error !== undefined) {
          const error = record(message.error);
          const data = typeof error.data === "string" ? error.data : record(error.data).message;
          call.reject(Object.assign(new Error([error.message ?? "JSON-RPC error", typeof data === "string" ? data : undefined].filter(Boolean).join(": ")), { code: error.code, data: error.data }));
        } else call.resolve(record(message.result));
      }
    });
  }

  private send(message: Json): void {
    if (this.child.stdin.writable) this.child.stdin.write(`${JSON.stringify(message)}\n`);
  }

  request(method: string, params: Json): Promise<Json> {
    if (this.closed) return Promise.reject(this.closed);
    const id = ++this.next;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject: (error: RpcError) => reject(Object.assign(new Error(`${method}: ${error.message}`), { code: error.code, data: error.data })) });
      this.send({ jsonrpc: "2.0", id, method, params });
    });
  }

  notify(method: string, params: Json): void {
    this.send({ jsonrpc: "2.0", method, params });
  }

  close(error: Error): void {
    this.closed ??= error;
    for (const call of this.pending.values()) call.reject(error);
    this.pending.clear();
  }
}

interface Turn {
  push(event: HarnessEvent): void;
  sessionId: string;
  text: string;
  /** The reasoning since the last other output: a thinking event once the model goes on. */
  thought: string;
  error?: string;
  /** Tool names by call id: updates often leave out the kind and input. */
  started: Map<string, string>;
  /** ACP's `usage_update`: the session's context window and the most context it reported in use. */
  contextWindow?: number;
  peakContext?: number;
  /** A rate limit Grok said it retries, until the model goes on. */
  retrying?: Limit;
}

/** One agent process, with the ACP session it runs. */
interface Agent {
  rpc: Rpc;
  /** Ends its stdin and stops it, killing it after the grace period. */
  kill(): void;
  /** What the process was started with: a follow-up with other options needs a process of its own. */
  key: string;
  stderr: string;
  exit?: Error;
  /** The session's id, once `session/new` or `session/resume` has answered. */
  session: Promise<string>;
  /** The running turn's notifications. */
  listener?: (method: string, params: Json) => void;
}

/** Grok's JSON-RPC code for a turn a rate limit ended. */
const RATE_LIMITED = -32003;

/**
 * The limit an agent's error names by its own code (Grok's `-32003`, its message telling a usage limit from a rate
 * limit) or by the HTTP status of the failed model call; `false` for a status that is none. Undefined: no verdict.
 */
export function errorLimit(error: RpcError | undefined): Limit | false | undefined {
  if (error?.code === RATE_LIMITED) return limitOf(error.message) ?? "short";
  const status = record(error?.data).http_status;
  if (typeof status !== "number") return undefined;
  return status === 429 ? "short" : status === 503 || status === 529 ? "capacity" : false;
}

/** A stdout line that echoes the prompt (a resumed session's history): the operator's copy of the output leaves it out. */
export function echoesPrompt(line: string): boolean {
  let message: Json;
  try { message = record(JSON.parse(line)); } catch { return false; }
  return record(record(message.params).update).sessionUpdate === "user_message_chunk";
}

/** How long a process whose turn a limit stopped waits for the session's follow-up (`runPhase` waits at most an hour). */
export const FOLLOW_UP_WAIT_MS = 60 * 60_000;

/**
 * Drives an agent that speaks the Agent Client Protocol over stdio (Antigravity, Grok): one agent process and one
 * ACP session per harness session, started on the first turn, so a failed start ends that turn as `failed` like any
 * other failure. For an agent that resumes sessions (`AcpFlavor.resumes`), a session whose turn a limit stopped
 * leaves its process waiting, for `waitMs`, for the runner's follow-up (`HarnessOpenOptions.resume`), which then runs
 * as the session's next prompt; once that process has ended, a new one resumes the session from the per-run home.
 */
export class AcpHarness implements Harness {
  readonly id: AcpFlavor["id"];
  private readonly waiting = new Map<string, { agent: Agent; timer: NodeJS.Timeout }>();
  constructor(
    private readonly flavor: AcpFlavor,
    private readonly command: string,
    private readonly killGraceMs = 5_000,
    protected readonly launcher: ProcessLauncher = localLauncher,
    private readonly waitMs = FOLLOW_UP_WAIT_MS,
  ) {
    this.id = flavor.id;
  }

  async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    const { flavor, command, killGraceMs, launcher, waiting, waitMs } = this;
    const args = flavor.args(options);
    const env = flavor.env(options);
    const key = JSON.stringify([options.cwd, args, env]);
    let agent: Agent | undefined;
    const parked = options.resume === undefined ? undefined : waiting.get(options.resume);
    if (parked) {
      waiting.delete(options.resume!);
      clearTimeout(parked.timer);
      if (parked.agent.key === key) agent = parked.agent;
      else parked.agent.kill();
    }
    /** The session, once it has one, else the one it was opened to resume: a new process resumes it. */
    let sessionId = options.resume;
    /** Whether the last turn ended in a limit, which the runner follows up in the same session. */
    let followed = false;
    const stopping = new Set<() => void>();

    const flushThought = (current: Turn) => {
      if (current.thought.trim()) current.push({ type: "thinking", text: current.thought });
      current.thought = "";
    };
    const flushText = (current: Turn) => {
      flushThought(current);
      if (!current.text) return;
      const error = flavor.turnError?.(current.text);
      current.error ??= error;
      // the terminal event carries the agent's own error: it is no answer of the model
      if (error === undefined) current.push({ type: "message", text: current.text });
      current.text = "";
    };

    const onMessage = (current: Turn, method: string, params: Json) => {
      if (params.sessionId !== current.sessionId) return;
      const update = record(params.update);
      if (method === "_x.ai/session_notification") {
        if (update.sessionUpdate === "retry_state" && update.type === "retrying" && update.is_rate_limited === true) current.retrying = "short";
        return;
      }
      if (method !== "session/update") return;
      const flush = () => flushText(current);
      switch (update.sessionUpdate) {
        case "agent_message_chunk": {
          flushThought(current);
          current.retrying = undefined;
          const content = record(update.content);
          if (content.type === "text" && typeof content.text === "string") current.text += content.text;
          current.push({ type: "activity" });
          break;
        }
        case "agent_thought_chunk": {
          // what the model said before it went back to thinking is a message of its own
          if (current.text) flush();
          current.retrying = undefined;
          const content = record(update.content);
          if (content.type === "text" && typeof content.text === "string") current.thought += content.text;
          current.push({ type: "activity" });
          break;
        }
        case "usage_update": {
          if (Number.isSafeInteger(update.size) && Number(update.size) > 0) current.contextWindow = Number(update.size);
          if (Number.isSafeInteger(update.used) && Number(update.used) > (current.peakContext ?? 0)) current.peakContext = Number(update.used);
          break;
        }
        case "tool_call":
        case "tool_call_update": {
          current.retrying = undefined;
          const id = String(update.toolCallId);
          const name = current.started.get(id) ?? acpToolName(update);
          if (!current.started.has(id)) {
            current.started.set(id, name);
            flush();
            current.push({ type: "tool", name, status: "started" });
          }
          if (update.status === "completed" || update.status === "failed") {
            flush();
            current.push({ type: "tool", name, status: update.status });
          }
          break;
        }
      }
    };

    const start = (): Agent => {
      const child = launcher.spawn(command, args, { cwd: options.cwd, env, omit: echoesPrompt });
      const terminate = graceKill(child, killGraceMs);
      const proc: Agent = { key, stderr: "", kill: () => { child.stdin.end(); terminate(); }, rpc: undefined!, session: undefined! };
      child.stderr.setEncoding("utf8").on("data", (data: string) => { proc.stderr = appendTail(proc.stderr, data); });
      const connection = new Rpc(
        child,
        (method, params) => (method === "session/request_permission" ? permissionOutcome(params, options.cwd, [options.cwd]) : undefined),
        (method, params) => proc.listener?.(method, params),
      );
      proc.rpc = connection;
      const ended = (error: Error) => {
        proc.exit ??= error;
        connection.close(proc.exit);
      };
      child.once("error", ended);
      child.once("close", (code, signal) => ended(new Error(exitMessage(command, code, signal))));

      proc.session = (async () => {
        await connection.request("initialize", {
          protocolVersion: 1,
          // Leveret serves no files or terminals: the agent uses its own tools inside the sandbox.
          clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
          clientInfo: { name: "leveret", version: "0.1.0" },
        });
        if (flavor.authMethod) await connection.request("authenticate", { methodId: flavor.authMethod(env) });
        const params = {
          cwd: options.cwd,
          // The values (the bearer token) travel on the agent's stdin, never on an argv.
          mcpServers: flavor.configMcp ? [] : [{ name: ACP_MCP_SERVER, command: options.mcp.command, args: options.mcp.args, env: Object.entries(options.mcp.env).map(([name, value]) => ({ name, value })) }],
        };
        const resumed = flavor.resumes ? sessionId : undefined;
        const created = resumed ? await connection.request("session/resume", { sessionId: resumed, ...params }) : await connection.request("session/new", params);
        const id = resumed ?? String(created.sessionId);
        if (flavor.resumes) sessionId = id;
        if (flavor.configModel) {
          const listed = (result: Json) => (Array.isArray(result.configOptions) ? result.configOptions : []).map(record);
          const configOptions = new Map(listed(created).map((o) => [o.id, o]));
          const set = async (option: Json | undefined, value: string) => {
            if (!option || option.currentValue === value) return;
            // The response lists the options as they now stand: a model change may reset the effort.
            for (const o of listed(await connection.request("session/set_config_option", { sessionId: id, configId: option.id, value }))) configOptions.set(o.id, o);
          };
          if (options.model) await set(configOptions.get("model") ?? { id: "model" }, options.model);
          if (options.effort) await set([...configOptions.values()].find((o) => o.category === "thought_level"), options.effort);
        }
        return id;
      })();
      // a process without its session serves no turn: it goes, and its stderr tells why
      proc.session.catch(() => proc.kill());
      return proc;
    };

    const runTurn = async (prompt: string, signal: AbortSignal, push: (event: HarnessEvent) => void) => {
      const current: Turn = { push, sessionId: "", text: "", thought: "", started: new Map() };
      let cancelled = false;
      let graceTimer: NodeJS.Timeout | undefined;
      const stop = () => {
        if (cancelled) return;
        cancelled = true;
        if (!current.sessionId) return agent?.kill();
        // ACP's cancel first; the agent then answers the prompt with `cancelled`, or is killed after the grace period.
        agent?.rpc.notify("session/cancel", { sessionId: current.sessionId });
        graceTimer = setTimeout(() => agent?.kill(), killGraceMs).unref();
      };
      let stopReason: unknown;
      let responseUsage: Usage | undefined;
      let error: RpcError | undefined;
      if (signal.aborted) stop();
      signal.addEventListener("abort", stop, { once: true });
      stopping.add(stop);
      // A process that ended serves no further turn; a new one resumes the session where the agent can.
      const fresh = !agent || (flavor.resumes && agent.exit !== undefined);
      try {
        // A turn cancelled before the agent started never starts it: the agent might never answer initialize.
        if (cancelled && fresh) throw new Error("cancelled before the agent started");
        if (fresh) agent = start();
        // an earlier turn's stderr says nothing about how this one ends
        else if (!agent!.exit) agent!.stderr = "";
        const proc = agent!;
        current.sessionId = await proc.session;
        if (cancelled) throw new Error("cancelled before the prompt");
        proc.listener = (method, params) => onMessage(current, method, params);
        const response = await proc.rpc.request("session/prompt", { sessionId: current.sessionId, prompt: [{ type: "text", text: prompt }] });
        stopReason = response.stopReason;
        responseUsage = flavor.usage ? flavor.usage(response) : response.usage ? acpUsage(record(response.usage)) : undefined;
      } catch (caught) {
        error = caught as RpcError;
      } finally {
        clearTimeout(graceTimer);
        signal.removeEventListener("abort", stop);
        stopping.delete(stop);
        if (agent) agent.listener = undefined;
      }
      flushText(current);
      const usage: Usage = {
        ...responseUsage ?? UNREPORTED_USAGE,
        ...(current.contextWindow ? { contextWindow: current.contextWindow } : {}),
        ...(current.peakContext ? { peakContext: current.peakContext } : {}),
      };
      const exit = agent?.exit;
      const stderr = agent?.stderr ?? "";
      const providerError = [current.error, error?.message].filter(Boolean).join("\n");
      // The error's own code decides; without one, the limit Grok was retrying, then the agent's own error, and only a
      // turn its exit ended falls back to stderr.
      const coded = errorLimit(error);
      const rateLimited = coded === undefined ? current.retrying ?? limitOf(current.error ?? (exit ? undefined : error?.message) ?? stderr) : coded || undefined;
      const session = flavor.resumes && current.sessionId ? { session: current.sessionId } : {};
      followed = false;
      if ((cancelled || stopReason === "cancelled") && !rateLimited) {
        push({ type: "terminal", status: "interrupted", usage, ...session });
      } else if (!error && !current.error && stopReason === "end_turn") {
        push({ type: "terminal", status: "completed", usage, ...session });
      } else {
        followed = Boolean(rateLimited);
        const fullError = [providerError || `the agent stopped with ${String(stopReason)}`, stderr.trim()].filter(Boolean).join("\n");
        push({ type: "terminal", status: "failed", error: fullError, ...(rateLimited ? { rateLimited } : {}), usage, ...session });
      }
    };

    return {
      async *runTurn(prompt: string, signal: AbortSignal): AsyncIterable<HarnessEvent> {
        const events: HarnessEvent[] = [];
        let wake: (() => void) | undefined;
        let done = false;
        const work = runTurn(prompt, signal, (event) => { events.push(event); wake?.(); })
          .finally(() => { done = true; wake?.(); });
        try {
          for (;;) {
            if (events.length) yield events.shift()!;
            else if (done) return;
            else await new Promise<void>((resolve) => { wake = resolve; });
          }
        } finally {
          // The consumer stopped iterating early: never leave the agent running.
          if (!done) {
            agent?.kill();
            await work;
          }
        }
      },
      async close() {
        const running = stopping.size > 0;
        for (const stop of stopping) stop();
        const proc = agent;
        if (!proc) return;
        const kept = sessionId;
        // the runner follows up a limit in the same session: its process waits for that
        if (!running && flavor.resumes && followed && kept && !proc.exit) {
          waiting.get(kept)?.agent.kill();
          const timer = setTimeout(() => {
            if (waiting.get(kept)?.agent === proc) waiting.delete(kept);
            proc.kill();
          }, waitMs);
          timer.unref();
          waiting.set(kept, { agent: proc, timer });
        } else proc.kill();
      },
    };
  }
}
