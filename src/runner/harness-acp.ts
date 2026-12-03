import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { posix } from "node:path";
import { createInterface } from "node:readline";
import { localLauncher, type Harness, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type ProcessLauncher, type Usage } from "./harness.js";

const STDERR_TAIL = 2_000;
const ZERO: Usage = { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0 };
/** The name Leveret's MCP server gets in `session/new`; tool calls on it are pre-approved. */
export const ACP_MCP_SERVER = "leveret";
/** ACP tool kinds that write or execute: refused, whatever the call is named. */
const REFUSED_KINDS = new Set(["edit", "delete", "move", "execute"]);
/** ACP tool kinds that neither write nor execute; their permission requests are allowed. */
const READ_ONLY_KINDS = new Set(["read", "search", "think", "fetch"]);
/** The kind of an MCP tool call, and ACP's default: only under it does a Leveret tool name count. */
const MCP_KIND = "other";

type Json = Record<string, unknown>;
const record = (value: unknown): Json => (value && typeof value === "object" ? value as Json : {});


/** What differs between ACP agents: how to start them and log in. The agent's own system prompt is left as it is. */
export interface AcpFlavor {
  id: Extract<Harness["id"], "grok" | "antigravity">;
  /** The agent's argv; `contained` is true inside the review's container. */
  args(o: HarnessOpenOptions, contained: boolean): string[];
  /** The agent's whole environment, built from the caller's allowlist and the per-run home. */
  env(o: HarnessOpenOptions): Record<string, string>;
  /** The `authenticate` method id for this environment. */
  authMethod(env: Record<string, string>): string;
  /** Model and effort go through `session/set_config_option` (otherwise the argv carries them). */
  configModel: boolean;
  /** The agent's `inputTokens` includes the cache read and write tokens. */
  inputIncludesCache: boolean;
  /** The error an agent message reports for a turn the agent still ends with `end_turn`. */
  turnError?(message: string): string | undefined;
}

interface AcpUsage {
  inputTokens?: number;
  outputTokens?: number;
  cachedReadTokens?: number;
  cachedWriteTokens?: number;
  cacheCreationTokens?: number;
  thoughtTokens?: number;
  reasoningTokens?: number;
}

/**
 * ACP's (unstable) `PromptResponse.usage` and Grok's `turn_completed` usage, mapped to `Usage`, whose
 * `input` excludes both cache counts. Grok counts the cached tokens in `inputTokens`; Antigravity does not.
 */
export function acpUsage(u: AcpUsage, inputIncludesCache: boolean): Usage {
  const cachedInput = u.cachedReadTokens ?? 0;
  const cacheWrite = u.cachedWriteTokens ?? u.cacheCreationTokens ?? 0;
  const input = u.inputTokens ?? 0;
  return {
    input: inputIncludesCache ? Math.max(0, input - cachedInput - cacheWrite) : input,
    cachedInput,
    cacheWrite,
    output: u.outputTokens ?? 0,
    reasoning: u.thoughtTokens ?? u.reasoningTokens ?? 0,
  };
}

const addUsage = (a: Usage, b: Usage): Usage => ({
  input: a.input + b.input, cachedInput: a.cachedInput + b.cachedInput, cacheWrite: (a.cacheWrite ?? 0) + (b.cacheWrite ?? 0),
  output: a.output + b.output, reasoning: (a.reasoning ?? 0) + (b.reasoning ?? 0),
});

/** `server.tool` for an MCP call (Antigravity's `ServerName`/`ToolName`, Grok's `use_tool` `server__tool`), else the ACP tool kind. */
export function acpToolName(toolCall: Json): string {
  const input = record(toolCall.rawInput);
  if (typeof input.ServerName === "string" && typeof input.ToolName === "string") return `${input.ServerName}.${input.ToolName}`;
  if (typeof input.tool_name === "string" && input.tool_name.indexOf("__") > 0) return input.tool_name.replace("__", ".");
  return typeof toolCall.kind === "string" ? toolCall.kind : "other";
}

interface PermissionOption { optionId: string; kind: string }

/** The paths a tool call names: its locations and the usual path fields of its input. */
function toolCallPaths(toolCall: Json): string[] {
  const input = record(toolCall.rawInput);
  const locations = (Array.isArray(toolCall.locations) ? toolCall.locations : []).map((location) => record(location).path);
  return [...locations, input.path, input.file_path, input.filePath, input.absolute_path].filter((path): path is string => typeof path === "string");
}

/**
 * Answers `session/request_permission`: rejection for anything that writes or executes, whatever its name;
 * once-only approval for Leveret's MCP tools and for read-only kinds, except a read outside `readable`
 * (paths relative to `cwd`), such as the agent's own login in the per-run home. A persistent "always"
 * choice is never picked.
 */
export function permissionOutcome(params: Json, cwd: string, readable: readonly string[]): Json {
  const toolCall = record(params.toolCall);
  const options = (Array.isArray(params.options) ? params.options : []) as PermissionOption[];
  const kind = String(toolCall.kind ?? MCP_KIND);
  const inside = (path: string) => {
    const absolute = posix.resolve(cwd, path);
    return readable.some((root) => absolute === root || absolute.startsWith(`${root}/`));
  };
  const allowed = !REFUSED_KINDS.has(kind) && (
    kind === MCP_KIND ? acpToolName(toolCall).startsWith(`${ACP_MCP_SERVER}.`)
      : kind === "read" ? toolCallPaths(toolCall).every(inside)
      : READ_ONLY_KINDS.has(kind)
  );
  const option = allowed ? options.find((o) => o.kind === "allow_once") : options.find((o) => o.kind === "reject_once") ?? options.find((o) => o.kind === "reject_always");
  return { outcome: option ? { outcome: "selected", optionId: option.optionId } : { outcome: "cancelled" } };
}

/** JSON-RPC 2.0 over NDJSON on the agent's stdio: the five methods Leveret uses need no SDK. */
class Rpc {
  private next = 0;
  private readonly pending = new Map<number, { resolve(value: Json): void; reject(error: Error): void }>();
  private closed?: Error;

  constructor(
    private readonly child: ChildProcessWithoutNullStreams,
    onRequest: (method: string, params: Json) => Json | undefined,
    onNotification: (method: string, params: Json) => void,
  ) {
    child.stdin.on("error", () => {}); // EPIPE after the agent exits; the exit reports it.
    createInterface({ input: child.stdout, crlfDelay: Infinity }).on("line", (line) => {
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
  usage?: Usage;
}

/**
 * Drives an agent that speaks the Agent Client Protocol over stdio (Grok Build, Antigravity): one agent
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
    let killTimer: NodeJS.Timeout | undefined;
    const stopping = new Set<() => void>();

    const kill = () => {
      if (!child || child.exitCode !== null || child.signalCode !== null || killTimer) return;
      child.kill("SIGTERM");
      killTimer = setTimeout(() => child?.kill("SIGKILL"), killGraceMs).unref();
    };

    const flushText = (current: Turn) => {
      if (!current.text) return;
      current.error ??= flavor.turnError?.(current.text);
      current.push({ type: "message", text: current.text });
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
        case "turn_completed": // Grok's per-turn usage notification.
          if (update.usage) current.usage = addUsage(current.usage ?? ZERO, acpUsage(record(update.usage), flavor.inputIncludesCache));
          break;
      }
    };

    const start = async () => {
      const env = flavor.env(options);
      const proc = launcher.spawn(command, flavor.args(options, launcher.contained), { cwd: options.cwd, env });
      child = proc;
      proc.stderr.setEncoding("utf8").on("data", (data: string) => { stderr = (stderr + data).slice(-STDERR_TAIL); });
      const connection = new Rpc(
        proc,
        (method, params) => (method === "session/request_permission" ? permissionOutcome(params, options.cwd, options.readable ?? [options.cwd]) : undefined),
        (method, params) => { if (method === "session/update") onUpdate(params); },
      );
      rpc = connection;
      const ended = (error: Error) => {
        exit ??= error;
        clearTimeout(killTimer);
        connection.close(exit);
      };
      proc.once("error", ended);
      proc.once("close", (code, signal) => ended(new Error(`${command} exited with ${signal ? `signal ${signal}` : `code ${code}`}`)));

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
        const configOptions = (Array.isArray(created.configOptions) ? created.configOptions : []).map(record);
        const set = async (option: Json | undefined, value: string) => {
          if (option && option.currentValue !== value) await connection.request("session/set_config_option", { sessionId, configId: option.id, value });
        };
        await set(configOptions.find((o) => o.id === "model") ?? { id: "model" }, options.model);
        if (options.effort) await set(configOptions.find((o) => o.category === "thought_level"), options.effort);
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
        session ??= start();
        const opened = await session;
        sessionId = current.sessionId = opened.sessionId;
        if (cancelled) throw new Error("cancelled before the prompt");
        const blocks = [{ type: "text", text: prompt }];
        turn = current;
        const response = await rpc!.request("session/prompt", { sessionId, prompt: blocks });
        stopReason = response.stopReason;
        if (response.usage) responseUsage = acpUsage(record(response.usage), flavor.inputIncludesCache);
      } catch (caught) {
        error = caught as Error;
      } finally {
        clearTimeout(graceTimer);
        signal.removeEventListener("abort", stop);
        stopping.delete(stop);
        if (turn === current) turn = undefined;
      }
      flushText(current);
      const usage = current.usage ?? responseUsage ?? { ...ZERO };
      if (cancelled || stopReason === "cancelled") {
        push({ type: "terminal", status: "interrupted", usage });
      } else if (!error && !current.error && stopReason === "end_turn") {
        push({ type: "terminal", status: "completed", usage });
      } else {
        const message = error?.message ?? current.error ?? `the agent stopped with ${String(stopReason)}`;
        push({ type: "terminal", status: "failed", error: [message, stderr.trim()].filter(Boolean).join("\n"), usage });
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
