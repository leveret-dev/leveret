import { execFile } from "node:child_process";
import { open, readdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { ContainerRuntime } from "../runner/container.js";

// The operator dashboard's details of one review (docs/app.md, "Operator dashboard"): its containers' state from
// the container runtime and a readable tail of what each harness writes (src/runner/operator-progress.ts). The
// output is the reviewed checkout's and the model's: it goes to the operator only, never to a log.

/** How much of a container's output a details view carries: its last lines, within a byte budget. */
export const TAIL_LINES = 300;
export const TAIL_BYTES = 256 << 10;
/** How much of the end of a harness's output file is read: a stream-json line can be large. */
const READ_BYTES = 1 << 20;
/** One transcript entry's text at most, in characters. */
const ENTRY_CHARS = 1_000;

export type EntryKind = "assistant" | "thinking" | "tool" | "result" | "subagent" | "status" | "text";
export interface Entry { kind: EntryKind; text: string; error?: boolean; subagent?: boolean }
export interface Transcript {
  format: "claude" | "codex" | "grok" | "antigravity" | "text";
  entries: Entry[];
  /** Subagents seen in these lines: only Claude Code and Codex report them. */
  subagents?: { started: number; finished: number };
}

export interface ContainerDetail {
  name: string;
  role: "harness" | "egress proxy" | "engine" | "code intelligence";
  harness?: string;
  state: string;
  image?: string;
  exitCode?: number;
  health?: string;
  startedAt?: string;
  finishedAt?: string;
  output?: Transcript;
}

type Json = Record<string, unknown>;
const record = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? value as Json : {});
const str = (value: unknown): string => (typeof value === "string" ? value : "");
const cut = (text: string, max = ENTRY_CHARS): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** A tool call's arguments in a few words: its most telling field, else its JSON. */
export function shortArgs(input: unknown): string {
  const fields = record(typeof input === "string" ? (() => { try { return JSON.parse(input) as unknown; } catch { return { value: input }; } })() : input);
  for (const key of ["command", "cmd", "file_path", "path", "pattern", "query", "url", "description", "prompt", "value"]) {
    const value = fields[key];
    if (typeof value === "string" && value) return cut(oneLine(value), 160);
    if (Array.isArray(value) && value.every((item) => typeof item === "string")) return cut(oneLine(value.join(" ")), 160);
  }
  const json = JSON.stringify(fields);
  return json === "{}" ? "" : cut(json, 160);
}

/** A tool result in a line: its size and first line. */
function summarize(content: unknown): string {
  const text = typeof content === "string" ? content
    : Array.isArray(content) ? content.map((block) => str(record(block).text)).join("\n") : JSON.stringify(content ?? "");
  const lines = text.split("\n").filter((line) => line.trim());
  if (!lines.length) return "(empty)";
  return `${lines.length} line${lines.length === 1 ? "" : "s"}: ${cut(oneLine(lines[0]!), 160)}`;
}

class Builder {
  readonly entries: Entry[] = [];
  started = 0;
  finished = 0;
  add(kind: EntryKind, text: string, extra: Omit<Entry, "kind" | "text"> = {}): void {
    if (text) this.entries.push({ kind, text: cut(text), ...extra });
  }
  /** Streamed chunks (ACP) join the entry before them. */
  append(kind: EntryKind, text: string): void {
    const last = this.entries.at(-1);
    if (last?.kind === kind) last.text = cut(last.text + text);
    else this.add(kind, text);
  }
}

/** Claude Code's subagent tools: `Task` until 2.1, `Agent` since. */
const CLAUDE_SUBAGENT_TOOLS = new Set(["Task", "Agent"]);

function claudeLine(out: Builder, event: Json, subagents: Set<string>): void {
  const message = record(event.message);
  const subagent = typeof event.parent_tool_use_id === "string" ? { subagent: true } : {};
  if (event.type === "system" && event.subtype === "init") out.add("status", `session started${str(event.model) ? ` · ${str(event.model)}` : ""}`);
  else if (event.type === "assistant") {
    for (const block of (Array.isArray(message.content) ? message.content : []).map(record)) {
      if (block.type === "text") out.add("assistant", str(block.text), subagent);
      else if (block.type === "thinking") out.add("thinking", str(block.thinking), subagent);
      else if (block.type === "tool_use" && CLAUDE_SUBAGENT_TOOLS.has(str(block.name))) {
        subagents.add(str(block.id));
        out.started++;
        const input = record(block.input);
        out.add("subagent", `started ${str(input.subagent_type) || "subagent"}: ${cut(oneLine(str(input.description) || str(input.prompt)), 160)}`, subagent);
      } else if (block.type === "tool_use") out.add("tool", `${str(block.name)}(${shortArgs(block.input)})`, subagent);
    }
  } else if (event.type === "user") {
    for (const block of (Array.isArray(message.content) ? message.content : []).map(record)) {
      if (block.type !== "tool_result") continue;
      const error = block.is_error === true ? { error: true } : {};
      if (subagents.delete(str(block.tool_use_id))) {
        out.finished++;
        out.add("subagent", `finished${error.error ? " with an error" : ""}`, { ...subagent, ...error });
      } else out.add("result", summarize(block.content), { ...subagent, ...error });
    }
  } else if (event.type === "result") {
    const failed = event.is_error === true || event.subtype !== "success";
    out.add("status", `turn ended: ${str(event.subtype) || "result"}${typeof event.num_turns === "number" ? ` · ${event.num_turns} turns` : ""}`, failed ? { error: true } : {});
  } else if (event.type === "rate_limit_event" && record(event.rate_limit_info).status === "rejected") out.add("status", "rate limit rejected", { error: true });
}

function codexLine(out: Builder, event: Json): void {
  const item = record(event.item);
  const done = event.type === "item.completed";
  if (event.type === "thread.started") out.add("status", "session started");
  else if (event.type === "turn.started") out.add("status", "turn started");
  else if (event.type === "turn.completed") out.add("status", "turn completed");
  else if (event.type === "turn.failed") out.add("status", `turn failed: ${str(record(event.error).message)}`, { error: true });
  else if (event.type === "error") out.add("status", str(event.message) || "error", { error: true });
  else if (event.type !== "item.started" && !done) return;
  else if (item.type === "agent_message" && done) out.add("assistant", str(item.text));
  else if (item.type === "reasoning" && done) out.add("thinking", str(item.text));
  else if (item.type === "command_execution") {
    if (!done) out.add("tool", `shell(${cut(oneLine(str(item.command)), 160)})`);
    else out.add("result", `exit ${String(item.exit_code ?? "?")} · ${summarize(item.aggregated_output)}`, item.status === "failed" ? { error: true } : {});
  } else if (item.type === "mcp_tool_call") {
    if (!done) out.add("tool", `${str(item.server)}.${str(item.tool)}(${shortArgs(item.arguments)})`);
    else if (item.error) out.add("result", `error: ${cut(oneLine(str(record(item.error).message) || JSON.stringify(item.error)), 160)}`, { error: true });
    else out.add("result", summarize(record(item.result).content));
  } else if (item.type === "web_search" && !done) out.add("tool", `web_search(${cut(oneLine(str(item.query)), 160)})`);
  else if (item.type === "file_change" && done) out.add("tool", `file_change(${(Array.isArray(item.changes) ? item.changes : []).map((change) => str(record(change).path)).join(", ")})`);
  else if (item.type === "collab_tool_call") {
    // spawn_agent starts a subagent and close_agent ends it; wait and send_input talk to a running one
    if (item.tool === "spawn_agent" && done) { out.started++; out.add("subagent", `started: ${cut(oneLine(str(item.prompt)), 160)}`); }
    else if (item.tool === "close_agent" && done) { out.finished++; out.add("subagent", "finished"); }
    else if (!done) out.add("tool", `${str(item.tool)}()`);
  } else if (item.type === "error") out.add("status", str(item.message), { error: true });
}

/** Grok's tool call: `{ readToolCall: { args } }` or `{ function: { name, arguments } }`, as src/runner/harness-grok.ts reads it. */
function grokLine(out: Builder, event: Json): void {
  if (event.type === "system" && event.subtype === "init") out.add("status", "session started");
  else if (event.type === "assistant") {
    out.add("assistant", (Array.isArray(record(event.message).content) ? record(event.message).content as unknown[] : []).map((block) => str(record(block).text)).join(""));
  } else if (event.type === "tool_call") {
    const call = record(event.tool_call);
    const key = Object.keys(call).find((name) => name !== "startedAtMs" && name !== "completedAtMs") ?? "tool";
    const body = record(call[key]);
    if (event.subtype === "started") {
      // an MCP call is `use_tool` naming `server__tool`
      let use: Json = {};
      try { use = body.name === "use_tool" ? record(JSON.parse(str(body.arguments))) : {}; } catch { /* its own name */ }
      const name = str(use.tool_name).replace("__", ".") || (key === "function" ? str(body.name) : key.replace(/ToolCall$/, ""));
      out.add("tool", `${name}(${shortArgs(use.tool_name ? use.tool_input : key === "function" ? body.arguments : body.args)})`);
    } else if (event.subtype === "completed") {
      const result = record(body.result);
      const failure = result.error ?? result.failure ?? result.spawnError;
      if (failure) out.add("result", `error: ${cut(oneLine(JSON.stringify(failure)), 160)}`, { error: true });
      else out.add("result", "done");
    }
  } else if (event.type === "result") out.add("status", `turn ended: ${str(event.subtype) || "result"}`, event.is_error === true ? { error: true } : {});
}

/** Antigravity speaks ACP (JSON-RPC): the agent's `session/update` notifications and its answers to the runner. */
function acpLine(out: Builder, message: Json): void {
  if (message.method === "session/update") {
    const update = record(record(message.params).update);
    const kind = update.sessionUpdate;
    if (kind === "agent_message_chunk") out.append("assistant", str(record(update.content).text));
    else if (kind === "agent_thought_chunk") out.append("thinking", str(record(update.content).text));
    else if (kind === "tool_call") out.add("tool", `${str(update.title) || str(update.kind) || "tool"}(${shortArgs(update.rawInput)})`);
    else if (kind === "tool_call_update" && (update.status === "completed" || update.status === "failed")) {
      out.add("result", update.status, update.status === "failed" ? { error: true } : {});
    } else if (kind === "plan") out.add("status", `plan: ${Array.isArray(update.entries) ? update.entries.length : 0} steps`);
  } else if (typeof record(message.result).stopReason === "string") out.add("status", `turn ended: ${str(record(message.result).stopReason)}`);
  else if (message.error) out.add("status", `error: ${cut(oneLine(str(record(message.error).message)), 160)}`, { error: true });
}

type Parser = (out: Builder, event: Json, subagents: Set<string>) => void;
const PARSERS: Record<Exclude<Transcript["format"], "text">, Parser> = { claude: claudeLine, codex: codexLine, grok: grokLine, antigravity: acpLine };

/**
 * A readable transcript of a harness's output lines: messages, tool calls with short arguments, results in a line,
 * subagent starts and ends. A line that is not one of the harness's JSON events (its stderr) stays plain text.
 */
export function transcript(harness: string | undefined, lines: string[]): Transcript {
  const out = new Builder();
  const parse = harness && harness in PARSERS ? PARSERS[harness as keyof typeof PARSERS] : undefined;
  const subagents = new Set<string>();
  for (const line of lines) {
    if (!line.trim()) continue;
    let event: unknown;
    try { event = parse && line.startsWith("{") ? JSON.parse(line) : undefined; } catch { /* plain text */ }
    if (event && typeof event === "object" && !Array.isArray(event)) parse!(out, event as Json, subagents);
    else out.add("text", line);
  }
  // the oldest entries go first when the tail is over its byte budget
  let bytes = out.entries.reduce((sum, entry) => sum + Buffer.byteLength(entry.text), 0);
  while (bytes > TAIL_BYTES) bytes -= Buffer.byteLength(out.entries.shift()!.text);
  return {
    format: parse ? harness as Transcript["format"] : "text",
    entries: out.entries,
    ...(harness === "claude" || harness === "codex" ? { subagents: { started: out.started, finished: out.finished } } : {}),
  };
}

/** The last `TAIL_LINES` whole lines of `path` and the file it rotated to (`<path>.1`), from at most `READ_BYTES`. */
export async function readTail(path: string): Promise<string[] | undefined> {
  const parts: string[] = [];
  let left = READ_BYTES;
  let complete = true;
  let found = false;
  for (const file of [path, `${path}.1`]) {
    if (left <= 0) break;
    const handle = await open(file, "r").catch(() => undefined);
    if (!handle) continue;
    found = true;
    try {
      const { size } = await handle.stat();
      const length = Math.min(size, left);
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, size - length);
      parts.unshift(buffer.toString("utf8"));
      left -= length;
      complete = length === size;
    } finally {
      await handle.close();
    }
    if (!complete) break;
  }
  if (!found) return undefined;
  const lines = parts.join("").split("\n");
  // a read that began inside a line drops that line's end
  if (!complete) lines.shift();
  if (lines.at(-1) === "") lines.pop();
  return lines.slice(-TAIL_LINES);
}

const run = promisify(execFile);
const NAME = /^leveret-[a-z0-9-]{1,100}$/;

function role(name: string): ContainerDetail["role"] {
  if (name.endsWith("-egress")) return "egress proxy";
  if (name.startsWith("leveret-engine-")) return "engine";
  if (name.startsWith("leveret-serena-")) return "code intelligence";
  return "harness";
}

/** Only the container's state and image: its environment and mounts are never read. */
async function inspect(runtime: ContainerRuntime, name: string): Promise<Partial<ContainerDetail> | undefined> {
  try {
    const { stdout } = await run(runtime, ["inspect", "--type", "container", "--format", "{{json .State}}\t{{json .Config.Image}}", name], { timeout: 10_000 });
    const [state, image] = stdout.trim().split("\t");
    const value = record(JSON.parse(state!));
    const time = (iso: unknown): string | undefined => (typeof iso === "string" && !iso.startsWith("0001-") ? iso : undefined);
    return {
      state: str(value.Status) || "unknown",
      image: str(JSON.parse(image ?? "null")) || undefined,
      ...(typeof value.ExitCode === "number" && !value.Running ? { exitCode: value.ExitCode } : {}),
      ...(str(record(value.Health).Status) ? { health: str(record(value.Health).Status) } : {}),
      ...(time(value.StartedAt) ? { startedAt: time(value.StartedAt) } : {}),
      ...(time(value.FinishedAt) ? { finishedAt: time(value.FinishedAt) } : {}),
    };
  } catch {
    // removed (every review container is started with --rm), or the runtime did not answer
    return undefined;
  }
}

/** A container's own log, for one that runs its command directly (an engine, a proxy): a harness runs by `exec`. */
async function logs(runtime: ContainerRuntime, name: string): Promise<string[]> {
  try {
    const { stdout, stderr } = await run(runtime, ["logs", "--tail", String(TAIL_LINES), name], { timeout: 10_000, maxBuffer: 4 << 20 });
    // shortcut: stdout then stderr, not interleaved; the runtime keeps no order across the two
    return `${stdout}${stderr}`.split("\n").filter((line) => line.trim()).slice(-TAIL_LINES);
  } catch {
    return [];
  }
}

/**
 * The details of a review's containers: `names` as the App recorded them, `outputDir` the runner's output folder
 * (`OPERATOR_OUTPUT_DIR`) while the review runs. A removed container keeps its name and the output still on disk.
 */
export async function describeContainers(runtime: ContainerRuntime | undefined, names: string[], outputDir?: string): Promise<ContainerDetail[]> {
  const files = outputDir ? await readdir(outputDir).catch(() => [] as string[]) : [];
  return Promise.all(names.filter((name) => NAME.test(name)).map(async (name) => {
    const file = files.find((entry) => entry.startsWith(`${name}.`) && entry.endsWith(".log") && /^[a-z]+$/.test(entry.slice(name.length + 1, -4)));
    const harness = file?.slice(name.length + 1, -4);
    const state = runtime ? await inspect(runtime, name) : undefined;
    const lines = file ? await readTail(join(outputDir!, file)) : state && runtime ? await logs(runtime, name) : undefined;
    return {
      name,
      role: role(name),
      ...(harness ? { harness } : {}),
      state: "removed",
      ...state,
      ...(lines?.length ? { output: transcript(harness, lines) } : {}),
    };
  }));
}
