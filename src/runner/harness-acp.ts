import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { realpathSync } from "node:fs";
import { posix } from "node:path";
import { createInterface } from "node:readline";
import { appendTail, exitMessage, graceKill, limitOf, localLauncher, UNREPORTED_USAGE, type Harness, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type ProcessLauncher, type Usage } from "./harness.js";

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
  id: Extract<Harness["id"], "antigravity">;
  /** The agent's argv. */
  args(o: HarnessOpenOptions): string[];
  /** The agent's whole environment, built from the caller's allowlist and the per-run home. */
  env(o: HarnessOpenOptions): Record<string, string>;
  /** The `authenticate` method id for this environment. */
  authMethod(env: Record<string, string>): string;
  /** Model and effort go through `session/set_config_option` (otherwise the argv carries them). */
  configModel: boolean;
  /** The error an agent message reports for a turn the agent still ends with `end_turn`. */
  turnError?(message: string): string | undefined;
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

/** `server.tool` for an MCP call (Antigravity's `ServerName`/`ToolName`), else the ACP tool kind. */
export function acpToolName(toolCall: Json): string {
  const input = record(toolCall.rawInput);
  if (typeof input.ServerName === "string" && typeof input.ToolName === "string") return `${input.ServerName}.${input.ToolName}`;
  return typeof toolCall.kind === "string" ? toolCall.kind : "other";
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
          call.reject(new Error([error.message ?? "JSON-RPC error", typeof error.data === "string" ? error.data : undefined].filter(Boolean).join(": ")));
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
      this.pending.set(id, { resolve, reject: (error) => reject(new Error(`${method}: ${error.message}`)) });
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
  error?: string;
  /** Tool names by call id: updates often leave out the kind and input. */
  started: Map<string, string>;
  /** ACP's `usage_update`: the session's context window and the most context it reported in use. */
  contextWindow?: number;
  peakContext?: number;
}

/**
 * Drives an agent that speaks the Agent Client Protocol over stdio (Antigravity): one agent
 * process and one ACP session per harness session, started on the first turn, so a failed start ends
 * that turn as `failed` like any other failure.
 */
export class AcpHarness implements Harness {
  readonly id: AcpFlavor["id"];
  constructor(
    private readonly flavor: AcpFlavor,
    private readonly command: string,
    private readonly killGraceMs = 5_000,
    private readonly launcher: ProcessLauncher = localLauncher,
  ) {
    this.id = flavor.id;
  }

  async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    const { flavor, command, killGraceMs, launcher } = this;
    let stderr = "";
    let child: ChildProcessWithoutNullStreams | undefined;
    let rpc: Rpc | undefined;
    let exit: Error | undefined;
    let session: Promise<{ sessionId: string }> | undefined;
    let turn: Turn | undefined;
    let terminate: (() => void) | undefined;
    const stopping = new Set<() => void>();

    const kill = () => terminate?.();

    const flushText = (current: Turn) => {
      if (!current.text) return;
      const error = flavor.turnError?.(current.text);
      current.error ??= error;
      // the terminal event carries the agent's own error: it is no answer of the model
      if (error === undefined) current.push({ type: "message", text: current.text });
      current.text = "";
    };

    const onUpdate = (params: Json) => {
      const update = record(params.update);
      const current = turn;
      if (!current || params.sessionId !== current.sessionId) return;
      const flush = () => flushText(current);
      switch (update.sessionUpdate) {
        case "agent_message_chunk": {
          const content = record(update.content);
          if (content.type === "text" && typeof content.text === "string") current.text += content.text;
          current.push({ type: "activity" });
          break;
        }
        case "agent_thought_chunk": {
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

    const start = async () => {
      const env = flavor.env(options);
      const proc = launcher.spawn(command, flavor.args(options), { cwd: options.cwd, env });
      child = proc;
      terminate = graceKill(proc, killGraceMs);
      proc.stderr.setEncoding("utf8").on("data", (data: string) => { stderr = appendTail(stderr, data); });
      const connection = new Rpc(
        proc,
        (method, params) => (method === "session/request_permission" ? permissionOutcome(params, options.cwd, [options.cwd]) : undefined),
        (method, params) => { if (method === "session/update") onUpdate(params); },
      );
      rpc = connection;
      const ended = (error: Error) => {
        exit ??= error;
        connection.close(exit);
      };
      proc.once("error", ended);
      proc.once("close", (code, signal) => ended(new Error(exitMessage(command, code, signal))));

      await connection.request("initialize", {
        protocolVersion: 1,
        // Leveret serves no files or terminals: the agent uses its own tools inside the sandbox.
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo: { name: "leveret", version: "0.1.0" },
      });
      await connection.request("authenticate", { methodId: flavor.authMethod(env) });
      const created = await connection.request("session/new", {
        cwd: options.cwd,
        // The values (the bearer token) travel on the agent's stdin, never on an argv.
        mcpServers: [{ name: ACP_MCP_SERVER, command: options.mcp.command, args: options.mcp.args, env: Object.entries(options.mcp.env).map(([name, value]) => ({ name, value })) }],
      });
      const sessionId = String(created.sessionId);
      if (flavor.configModel) {
        const listed = (result: Json) => (Array.isArray(result.configOptions) ? result.configOptions : []).map(record);
        const configOptions = new Map(listed(created).map((o) => [o.id, o]));
        const set = async (option: Json | undefined, value: string) => {
          if (!option || option.currentValue === value) return;
          // The response lists the options as they now stand: a model change may reset the effort.
          for (const o of listed(await connection.request("session/set_config_option", { sessionId, configId: option.id, value }))) configOptions.set(o.id, o);
        };
        if (options.model) await set(configOptions.get("model") ?? { id: "model" }, options.model);
        if (options.effort) await set([...configOptions.values()].find((o) => o.category === "thought_level"), options.effort);
      }
      return { sessionId };
    };

    const runTurn = async (prompt: string, signal: AbortSignal, push: (event: HarnessEvent) => void) => {
      const current: Turn = { push, sessionId: "", text: "", started: new Map() };
      let cancelled = false;
      let sessionId: string | undefined;
      let graceTimer: NodeJS.Timeout | undefined;
      const stop = () => {
        if (cancelled) return;
        cancelled = true;
        if (!sessionId) return kill();
        // ACP's cancel first; the agent then answers the prompt with `cancelled`, or is killed after the grace period.
        rpc?.notify("session/cancel", { sessionId });
        graceTimer = setTimeout(kill, killGraceMs).unref();
      };
      let stopReason: unknown;
      let responseUsage: Usage | undefined;
      let error: Error | undefined;
      if (signal.aborted) stop();
      signal.addEventListener("abort", stop, { once: true });
      stopping.add(stop);
      try {
        // A turn cancelled before the agent started never starts it: the agent might never answer initialize.
        if (cancelled && !session) throw new Error("cancelled before the agent started");
        session ??= start();
        const opened = await session;
        sessionId = current.sessionId = opened.sessionId;
        if (cancelled) throw new Error("cancelled before the prompt");
        const blocks = [{ type: "text", text: prompt }];
        turn = current;
        const response = await rpc!.request("session/prompt", { sessionId, prompt: blocks });
        stopReason = response.stopReason;
        if (response.usage) responseUsage = acpUsage(record(response.usage));
      } catch (caught) {
        error = caught as Error;
      } finally {
        clearTimeout(graceTimer);
        signal.removeEventListener("abort", stop);
        stopping.delete(stop);
        if (turn === current) turn = undefined;
      }
      flushText(current);
      const usage: Usage = {
        ...responseUsage ?? UNREPORTED_USAGE,
        ...(current.contextWindow ? { contextWindow: current.contextWindow } : {}),
        ...(current.peakContext ? { peakContext: current.peakContext } : {}),
      };
      const providerError = [current.error, error?.message].filter(Boolean).join("\n");
      // The agent's own error is authoritative; only a turn its exit ended falls back to stderr.
      const rateLimited = limitOf(current.error ?? (exit ? undefined : error?.message) ?? stderr);
      if ((cancelled || stopReason === "cancelled") && !rateLimited) {
        push({ type: "terminal", status: "interrupted", usage });
      } else if (!error && !current.error && stopReason === "end_turn") {
        push({ type: "terminal", status: "completed", usage });
      } else {
        const fullError = [providerError || `the agent stopped with ${String(stopReason)}`, stderr.trim()].filter(Boolean).join("\n");
        push({ type: "terminal", status: "failed", error: fullError, ...(rateLimited ? { rateLimited } : {}), usage });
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
            kill();
            await work;
          }
        }
      },
      async close() {
        for (const stop of stopping) stop();
        child?.stdin.end();
        kill();
      },
    };
  }
}
