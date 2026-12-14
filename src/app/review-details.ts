import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open, readdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { EngineReport, ScanResult } from "../findings.js";
import type { ContainerRuntime } from "../runner/container.js";
import { grokToolFailed, grokToolName } from "../runner/harness-grok.js";
import { SESSION_FILE, STAGES, type Counts, type Detail, type ModelTokens, type Route, type SessionRecord, type SessionUsage, type Stage, type StageReport, type Step, type StepState } from "../runner/operator-progress.js";
import { addSession, addTotals, DEFAULT_PRICES, emptyTotals, modelCost, quotaUse, type Cost, type PriceTable, type QuotaUse, type Tier, type UsageTotals } from "./prices.js";

// The operator dashboard's details of one review (docs/app.md, "Operator dashboard"): its pipeline's stages and
// steps, its containers' state from the container runtime, and a readable tail of what each harness writes
// (src/runner/operator-progress.ts). The output is the reviewed checkout's and the model's: it goes to the
// operator only, as text, never to a log. The shapes below are the dashboard's data contract
// (test/fixtures/review-details.json is a sample).

/** How much of a container's output a details view carries: its last lines, within a byte budget. */
export const TAIL_LINES = 300;
export const TAIL_BYTES = 256 << 10;
/** How much of the end of a harness's output file is read: a stream-json line can be large. */
const READ_BYTES = 1 << 20;
/** One transcript entry's text at most, in characters. */
const ENTRY_CHARS = 1_000;
/** A short field (a tool's arguments, a result's first line) at most, in characters. */
const BRIEF_CHARS = 160;
/** Each runtime call's limit: the instance socket's answer must come within its 10 s (src/dashboard/instances.ts). */
const RUNTIME_TIMEOUT_MS = 4_000;

export type EntryKind = "assistant" | "thinking" | "tool" | "result" | "subagent" | "status" | "text";
/**
 * `step` names the pipeline step (a phase) whose session wrote the entry: parallel sessions can share a container.
 * `ref` is set when `text` is shortened (a long message, a tool call's arguments, a result's first line): the entry's
 * whole text comes from `GET /api/reviews/<id>/entries/<container>/<ref>` (`fullEntry`).
 */
export interface Entry { kind: EntryKind; text: string; error?: boolean; subagent?: boolean; step?: string; ref?: string }
export interface Transcript {
  format: "claude" | "codex" | "grok" | "antigravity" | "text";
  entries: Entry[];
  /** Subagents seen in these lines: only Claude Code and Codex report them. */
  subagents?: { started: number; finished: number };
}

export interface ContainerDetail {
  name: string;
  role: "harness" | "egress proxy" | "engine" | "code intelligence" | "project command";
  harness?: string;
  /** The runtime's state (`running`, `exited`, ...), `removed`, or `unknown` when the runtime did not answer. */
  state: string;
  image?: string;
  exitCode?: number;
  health?: string;
  startedAt?: string;
  finishedAt?: string;
  output?: Transcript;
  /** A harness container's route, as its sessions ran: each container keeps its own after a failover. */
  route?: Route;
  /** The steps it served, and their stages: a support container (engine, egress proxy, code intelligence, project command) serves those of the steps or stage that started it. */
  steps?: string[];
  stages?: Stage[];
}

/** A model's tokens in a session with their estimated cost and the context tier priced; no cost when the model has no price. */
export interface ModelTokensView extends ModelTokens { cost?: Cost; tier?: Tier }
export interface SessionUsageView extends Omit<SessionUsage, "models"> { models: ModelTokensView[] }
/** A step with each session's usage priced, and their totals. */
export interface StepView extends Omit<Step, "usage"> { usage?: SessionUsageView[]; totals?: UsageTotals }

/** One stage of the review's pipeline, with its steps: the graph's columns and their nodes. */
export interface StageView {
  id: Stage;
  label: string;
  state: StepState;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  /** Its steps' sessions' tokens and cost. */
  totals?: UsageTotals;
  counts?: Counts;
  note?: string;
  details?: Detail[];
  steps: StepView[];
}

/** What `GET /api/reviews/<id>` answers. */
export interface ReviewDetails {
  id: string;
  repo: string;
  pr: number;
  headSha: string;
  action: string;
  status: "running" | "cancelling" | "succeeded" | "failed" | "cancelled" | "skipped";
  startedAt: string;
  elapsedMs: number;
  phases: string[];
  canCancel: boolean;
  canRetry: boolean;
  /** The App server instance's port; the dashboard adds it. */
  instance?: string;
  stages: StageView[];
  containers: ContainerDetail[];
  /** Every session's tokens and cost, and the weekly quota of each account whose harness reports one. */
  totals?: UsageTotals;
  quota?: QuotaUse[];
}

const STAGE_LABELS: Record<Stage, string> = {
  prepare: "Prepare", analysis: "Static analysis", select: "Lens selection", lenses: "Lenses", identity: "Code identity",
  grouping: "Grouping by cause", truth: "Truth check", gate: "Reachability gate", review: "Review", discovery: "Discovery",
  verify: "Verifier", suggest: "Suggested fixes", publish: "Posting",
};

const TERMINAL = new Set<StepState>(["done", "failed", "skipped"]);
const ms = (iso?: string): number | undefined => (iso ? Date.parse(iso) : undefined);

/**
 * A stage's state from its steps: running while any runs or some wait after others ended, failed only once all ended
 * (a stage tolerates some failures, such as a grouping session's).
 */
function derived(steps: readonly Step[]): StepState {
  if (steps.some((step) => step.state === "running")) return "running";
  if (!steps.every((step) => TERMINAL.has(step.state))) return steps.some((step) => TERMINAL.has(step.state)) ? "running" : "pending";
  if (steps.some((step) => step.state === "failed")) return "failed";
  return steps.every((step) => step.state === "skipped") ? "skipped" : "done";
}

/** Once a review ended, what still runs did not finish and what still waits was never reached. */
function ended<T extends { state: StepState; note?: string }>(item: T): T {
  if (item.state === "running") return { ...item, state: "failed", note: item.note ?? "did not finish" };
  if (item.state === "pending") return { ...item, state: "skipped", note: item.note ?? "not reached" };
  return item;
}

/**
 * The review's pipeline: the App's stages around the runner's plan, each with its steps, state, times, tokens and
 * counts. A stage's own report wins over what its steps say.
 */
export function pipeline(input: { plan: readonly Stage[]; stages: Partial<Record<Stage, StageReport>>; steps: readonly Step[]; finished: boolean; prices?: PriceTable }): StageView[] {
  const prices = input.prices ?? DEFAULT_PRICES;
  const named = new Set<Stage>(["prepare", "analysis", ...input.plan, "publish"]);
  for (const step of input.steps) named.add(step.stage);
  for (const stage of Object.keys(input.stages) as Stage[]) named.add(stage);
  const order = [...named].sort((a, b) => STAGES.indexOf(a) - STAGES.indexOf(b));
  return order.map((id) => {
    const report = input.stages[id] ?? {};
    const steps = input.steps.filter((step) => step.stage === id).map((step) => priced(input.finished ? ended(step) : step, prices));
    const state = report.state ?? (steps.length ? derived(steps) : "pending");
    const starts = steps.map((step) => ms(step.startedAt)).filter((value): value is number => value !== undefined);
    const ends = steps.map((step) => ms(step.finishedAt)).filter((value): value is number => value !== undefined);
    const startedAt = report.startedAt ?? (starts.length ? new Date(Math.min(...starts)).toISOString() : undefined);
    const finishedAt = report.finishedAt ?? (TERMINAL.has(state) && ends.length ? new Date(Math.max(...ends)).toISOString() : undefined);
    const withTotals = steps.filter((step) => step.totals);
    const view: StageView = {
      id, label: STAGE_LABELS[id], state,
      ...(startedAt ? { startedAt } : {}),
      ...(finishedAt ? { finishedAt } : {}),
      ...(startedAt && finishedAt ? { durationMs: Math.max(0, ms(finishedAt)! - ms(startedAt)!) } : {}),
      ...(withTotals.length ? { totals: withTotals.reduce((sum, step) => addTotals(sum, step.totals!), emptyTotals()) } : {}),
      ...(report.counts ? { counts: report.counts } : {}),
      ...(report.note ? { note: report.note } : {}),
      ...(report.details ? { details: report.details } : {}),
      steps,
    };
    return input.finished ? ended(view) : view;
  });
}

/** A step's sessions, each model's tokens with its cost, and their totals. */
function priced(step: Step, prices: PriceTable): StepView {
  if (!step.usage?.length) return step as StepView;
  const usage = step.usage.map((session) => ({
    ...session,
    models: session.unreported ? session.models : session.models.map((tokens): ModelTokensView => ({ ...tokens, ...modelCost(tokens, prices) })),
  }));
  return { ...step, usage, totals: step.usage.reduce((sum, session) => addSession(sum, session, prices), emptyTotals()) };
}

/** The review's totals over its stages, and the weekly quota each reporting account's sessions span. */
export function reviewUsage(stages: readonly StageView[]): Pick<ReviewDetails, "totals" | "quota"> {
  const withTotals = stages.filter((stage) => stage.totals);
  const quota = quotaUse(stages.flatMap((stage) => stage.steps.flatMap((step) => step.usage ?? [])));
  return {
    ...(withTotals.length ? { totals: withTotals.reduce((sum, stage) => addTotals(sum, stage.totals!), emptyTotals()) } : {}),
    ...(quota.length ? { quota } : {}),
  };
}

type Json = Record<string, unknown>;
const record = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? value as Json : {});
const str = (value: unknown): string => (typeof value === "string" ? value : "");
const blocks = (value: unknown): Json[] => (Array.isArray(value) ? value : []).map(record);
/** At most `max` characters, the last an ellipsis when cut; never half a surrogate pair. */
const cut = (text: string, max: number): string => {
  if (text.length <= max) return text;
  const end = /[\uD800-\uDBFF]/.test(text[max - 2] ?? "") ? max - 2 : max - 1;
  return `${text.slice(0, end)}…`;
};
/** On one line, at most `BRIEF_CHARS`. */
const brief = (text: string): string => cut(text.replace(/\s+/g, " ").trim(), BRIEF_CHARS);

/** A tool call's arguments in a few words: its most telling field, else its JSON. */
export function shortArgs(input: unknown): string {
  const fields = record(typeof input === "string" ? (() => { try { return JSON.parse(input) as unknown; } catch { return { value: input }; } })() : input);
  for (const key of ["command", "cmd", "file_path", "path", "pattern", "query", "url", "description", "prompt", "value"]) {
    const value = fields[key];
    if (typeof value === "string" && value) return brief(value);
    if (Array.isArray(value) && value.every((item) => typeof item === "string")) return brief(value.join(" "));
  }
  const json = JSON.stringify(fields);
  return json === "{}" ? "" : cut(json, BRIEF_CHARS);
}

/** A tool result's whole text. */
const contentText = (content: unknown): string => (typeof content === "string" ? content
  : Array.isArray(content) ? content.map((block) => str(record(block).text)).join("\n") : JSON.stringify(content ?? ""));
/** A tool call's whole arguments. */
const json = (input: unknown): string => (typeof input === "string" ? input : JSON.stringify(input ?? {}));

/** A tool result's whole text in a line: its size and first line. */
function summarize(text: string): string {
  const lines = text.split("\n").filter((line) => line.trim());
  if (!lines.length) return "(empty)";
  return `${lines.length} line${lines.length === 1 ? "" : "s"}: ${brief(lines[0]!)}`;
}

/**
 * One line of a harness's output file, with where it starts and what it holds: `<byte offset>.<hash>`. A rotation keeps
 * both, and the hash tells the line from another that later starts at the same offset.
 */
export interface TailLine { text: string; at?: string }

/** A whole entry's text at most, in characters (`fullEntry`). */
export const FULL_CHARS = 256 << 10;

class Builder {
  readonly entries: Entry[] = [];
  /** Each entry's source line and its place among that line's entries: its `ref`, and what `fullEntry` looks for. */
  readonly origins = new Map<Entry, string>();
  /** Each entry's whole length, when it is longer than shown. */
  private readonly lengths = new Map<Entry, number>();
  /** Each step's last entry: parallel sessions' lines interleave in one file. */
  private readonly lastOf = new Map<string, Entry>();
  started = 0;
  finished = 0;
  step = "";
  at = "";
  part = 0;
  /** `full`: entries keep their whole text (up to `FULL_CHARS`), for `fullEntry`. */
  constructor(readonly full = false) {}
  private max(): number { return this.full ? FULL_CHARS : ENTRY_CHARS; }
  /** `whole` is the entry's whole text where `text` shortens it (a tool's arguments, a result's first line). */
  add(kind: EntryKind, text: string, extra: Omit<Entry, "kind" | "text"> = {}, whole = text): void {
    if (!text) return;
    const shown = this.full ? whole : text;
    const entry: Entry = { kind, text: cut(shown, this.max()), ...extra, ...(this.step ? { step: this.step } : {}) };
    this.entries.push(entry);
    this.lastOf.set(this.step, entry);
    // a ref's place has at most four digits (`ENTRY_REF`)
    if (this.at && this.part < 10_000) this.origins.set(entry, `${this.at}.${this.part}`);
    this.part++;
    // a shortened form gets a ref when its whole says more than one short line could, or a result's label hides it
    const hidden = whole !== text && (whole.length > BRIEF_CHARS || whole.trim().includes("\n") || (kind === "result" && !text.includes(brief(whole))));
    if (!this.full && (text.length > ENTRY_CHARS || hidden)) this.lengths.set(entry, whole.length);
  }
  /** Streamed chunks (ACP) join their step's entry before them. */
  append(kind: EntryKind, text: string): void {
    const last = this.lastOf.get(this.step);
    if (last?.kind === kind) {
      const length = (this.lengths.get(last) ?? last.text.length) + text.length;
      last.text = cut(last.text + text, this.max());
      if (!this.full && length > ENTRY_CHARS) this.lengths.set(last, length);
    } else this.add(kind, text);
  }
  /** The entries, each shortened one with its `ref`. */
  done(): Entry[] {
    return this.entries.map((entry) => (this.lengths.has(entry) && this.origins.has(entry) ? { ...entry, ref: this.origins.get(entry)! } : entry));
  }
}

/** Claude Code's subagent tools: `Task` until 2.1, `Agent` since. */
const CLAUDE_SUBAGENT_TOOLS = new Set(["Task", "Agent"]);

/** Each parser reads one JSON object and says whether it was one of its harness's events. */
type Parser = (out: Builder, event: Json, subagents: Set<string>) => boolean;

const claudeLine: Parser = (out, event, subagents) => {
  const message = record(event.message);
  const subagent = typeof event.parent_tool_use_id === "string" ? { subagent: true } : {};
  if (event.type === "system" && event.subtype === "init") out.add("status", `session started${str(event.model) ? ` · ${str(event.model)}` : ""}`);
  else if (event.type === "assistant") {
    for (const block of blocks(message.content)) {
      if (block.type === "text") out.add("assistant", str(block.text), subagent);
      else if (block.type === "thinking") out.add("thinking", str(block.thinking), subagent);
      else if (block.type === "tool_use" && CLAUDE_SUBAGENT_TOOLS.has(str(block.name))) {
        subagents.add(str(block.id));
        out.started++;
        const input = record(block.input);
        out.add("subagent", `started ${str(input.subagent_type) || "subagent"}: ${brief(str(input.description) || str(input.prompt))}`, subagent, `started ${str(input.subagent_type) || "subagent"}: ${json(block.input)}`);
      } else if (block.type === "tool_use") out.add("tool", `${str(block.name)}(${shortArgs(block.input)})`, subagent, `${str(block.name)}(${json(block.input)})`);
    }
  } else if (event.type === "user") {
    for (const block of blocks(message.content)) {
      if (block.type !== "tool_result") continue;
      const error = block.is_error === true ? { error: true } : {};
      if (subagents.delete(str(block.tool_use_id))) {
        out.finished++;
        const label = `finished${error.error ? " with an error" : ""}`;
        out.add("subagent", label, { ...subagent, ...error }, contentText(block.content) || label);
      } else {
        const whole = contentText(block.content);
        out.add("result", summarize(whole), { ...subagent, ...error }, whole);
      }
    }
  } else if (event.type === "result") {
    const failed = event.is_error === true || event.subtype !== "success";
    out.add("status", `turn ended: ${str(event.subtype) || "result"}${typeof event.num_turns === "number" ? ` · ${event.num_turns} turns` : ""}`, failed ? { error: true } : {});
  } else if (event.type === "rate_limit_event") {
    if (record(event.rate_limit_info).status === "rejected") out.add("status", "rate limit rejected", { error: true });
  } else return event.type === "system" || event.type === "stream_event";
  return true;
};

/** The item types of `codex app-server` (`LEVERET_CODEX_DRIVER=app-server`), by the names its exec events give them. */
const APP_SERVER_ITEMS = new Map([
  ["agentMessage", "agent_message"], ["reasoning", "reasoning"], ["commandExecution", "command_execution"], ["mcpToolCall", "mcp_tool_call"],
  ["webSearch", "web_search"], ["fileChange", "file_change"], ["collabAgentToolCall", "collab_tool_call"],
]);
const snakeCase = (name: string) => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

/** A `codex app-server` message as the exec event it stands for; undefined for one that stands for none, such as an answer to the runner. */
function appServerEvent(message: Json): Json | undefined {
  const params = record(message.params);
  const item = record(params.item);
  const type = APP_SERVER_ITEMS.get(str(item.type));
  switch (message.method) {
    case "thread/started": return { type: "thread.started" };
    case "turn/started": return { type: "turn.started" };
    case "turn/completed": {
      const turn = record(params.turn);
      if (turn.status === "interrupted") return { type: "turn.interrupted" };
      return turn.status === "completed" ? { type: "turn.completed" } : { type: "turn.failed", error: turn.error ?? { message: str(turn.status) } };
    }
    case "error": return { type: "error", message: str(record(params.error).message) };
    case "item/started":
    case "item/completed": {
      // `codex exec` reports a subagent's start as a spawn: the first sight of it, as Codex may not complete it
      if (item.type === "subAgentActivity" && item.kind === "started" && message.method === "item/started") {
        return { type: "item.completed", item: { id: item.id, type: "collab_tool_call", tool: "spawn_agent", status: "completed" } };
      }
      if (!type) return undefined;
      const fields = Object.fromEntries(Object.entries(item).map(([name, value]) => [snakeCase(name), value]));
      const summary = Array.isArray(item.summary) ? item.summary.filter((part) => typeof part === "string").join("\n") : "";
      return {
        type: message.method === "item/started" ? "item.started" : "item.completed",
        item: {
          ...fields, type,
          // a declined command did not run: exec reports it as failed
          ...(item.status === "declined" ? { status: "failed" } : {}),
          ...(type === "reasoning" ? { text: summary } : {}),
          ...(type === "collab_tool_call" ? { tool: snakeCase(str(item.tool)) } : {}),
        },
      };
    }
  }
  return undefined;
}

const codexLine: Parser = (out, event, subagents) => {
  if (event.type === undefined && (typeof event.method === "string" || event.id !== undefined)) {
    const translated = appServerEvent(event);
    return translated ? codexLine(out, translated, subagents) : true;
  }
  const item = record(event.item);
  const done = event.type === "item.completed";
  if (event.type === "thread.started") out.add("status", "session started");
  else if (event.type === "turn.started") out.add("status", "turn started");
  else if (event.type === "turn.completed") out.add("status", "turn completed");
  else if (event.type === "turn.interrupted") out.add("status", "turn interrupted");
  else if (event.type === "turn.failed") out.add("status", `turn failed: ${str(record(event.error).message)}`, { error: true });
  else if (event.type === "error") out.add("status", str(event.message) || "error", { error: true });
  else if (event.type === "item.updated") return true;
  else if (event.type !== "item.started" && !done) return false;
  else if (item.type === "agent_message") { if (done) out.add("assistant", str(item.text)); }
  else if (item.type === "reasoning") { if (done) out.add("thinking", str(item.text)); }
  else if (item.type === "command_execution") {
    if (!done) out.add("tool", `shell(${brief(str(item.command))})`, {}, `shell(${str(item.command)})`);
    else {
      const whole = contentText(item.aggregated_output);
      out.add("result", `exit ${String(item.exit_code ?? "?")} · ${summarize(whole)}`, item.status === "failed" || item.status === "declined" ? { error: true } : {}, whole);
    }
  } else if (item.type === "mcp_tool_call") {
    if (!done) out.add("tool", `${str(item.server)}.${str(item.tool)}(${shortArgs(item.arguments)})`, {}, `${str(item.server)}.${str(item.tool)}(${json(item.arguments)})`);
    else if (item.error) out.add("result", `error: ${brief(str(record(item.error).message) || JSON.stringify(item.error))}`, { error: true }, `error: ${str(record(item.error).message) || JSON.stringify(item.error)}`);
    else {
      const whole = contentText(record(item.result).content);
      // a tool's own error (`isError`) comes back as its result, in a failed item
      out.add("result", summarize(whole), item.status === "failed" ? { error: true } : {}, whole);
    }
  } else if (item.type === "web_search") { if (!done) out.add("tool", `web_search(${brief(str(item.query))})`, {}, `web_search(${str(item.query)})`); }
  else if (item.type === "file_change") { if (done) out.add("tool", `file_change(${blocks(item.changes).map((change) => str(change.path)).join(", ")})`, item.status === "failed" || item.status === "declined" ? { error: true } : {}); }
  else if (item.type === "collab_tool_call") {
    // spawn_agent starts a subagent and close_agent ends it; wait and send_input talk to a running one
    const failed = item.status === "failed" || item.status === "interrupted" || Boolean(item.error);
    if (item.tool === "spawn_agent" && done && !failed) { out.started++; out.add("subagent", `started: ${brief(str(item.prompt))}`, {}, `started: ${str(item.prompt)}`); }
    else if (item.tool === "close_agent" && done && !failed) { out.finished++; out.add("subagent", "finished"); }
    else if (done && failed) out.add("result", `${str(item.tool)} failed`, { error: true });
    else if (!done) out.add("tool", `${str(item.tool)}()`);
  } else if (item.type === "error") out.add("status", str(item.message), { error: true });
  return true;
};

/** Grok's tool calls are read as src/runner/harness-grok.ts reads them; its ACP messages (`LEVERET_GROK_DRIVER=acp`) as Antigravity's. */
const grokLine: Parser = (out, event, subagents) => {
  if (event.jsonrpc === "2.0") return acpLine(out, event, subagents);
  if (event.type === "system" && event.subtype === "init") out.add("status", "session started");
  else if (event.type === "assistant") out.add("assistant", blocks(record(event.message).content).map((block) => str(block.text)).join(""));
  else if (event.type === "tool_call") {
    const call = record(event.tool_call);
    if (event.subtype === "started") {
      const key = Object.keys(call).find((name) => name !== "startedAtMs" && name !== "completedAtMs") ?? "tool";
      const body = record(call[key]);
      let use: Json = {};
      try { use = body.name === "use_tool" ? record(JSON.parse(str(body.arguments))) : {}; } catch { /* its own name */ }
      const args = use.tool_name ? use.tool_input : key === "function" ? body.arguments : body.args;
      out.add("tool", `${grokToolName(call)}(${shortArgs(args)})`, {}, `${grokToolName(call)}(${json(args)})`);
    } else if (event.subtype === "completed") {
      // the completed call, as the harness reported it, is the result's whole
      if (grokToolFailed(call)) out.add("result", `${grokToolName(call)} failed`, { error: true }, json(call));
      else out.add("result", `${grokToolName(call)} done`, {}, json(call));
    }
  } else if (event.type === "result") out.add("status", `turn ended: ${str(event.subtype) || "result"}`, event.is_error === true ? { error: true } : {});
  else return event.type === "user" || event.type === "system";
  return true;
};

/** Antigravity and Grok's ACP driver speak ACP (JSON-RPC): the agent's `session/update` notifications and its answers to the runner. */
const acpLine: Parser = (out, message) => {
  if (message.jsonrpc !== "2.0") return false;
  if (message.method === "session/update") {
    const update = record(record(message.params).update);
    const kind = update.sessionUpdate;
    if (kind === "agent_message_chunk") out.append("assistant", str(record(update.content).text));
    else if (kind === "agent_thought_chunk") out.append("thinking", str(record(update.content).text));
    else if (kind === "plan") out.add("status", `plan: ${Array.isArray(update.entries) ? update.entries.length : 0} steps`);
    if (kind === "tool_call") out.add("tool", `${str(update.title) || str(update.kind) || "tool"}(${shortArgs(update.rawInput)})`, {}, `${str(update.title) || str(update.kind) || "tool"}(${json(update.rawInput)})`);
    // either form can carry the call's end, as src/runner/harness-acp.ts reads it
    if ((kind === "tool_call" || kind === "tool_call_update") && (update.status === "completed" || update.status === "failed")) {
      out.add("result", update.status, update.status === "failed" ? { error: true } : {});
    }
  } else if (typeof record(message.result).stopReason === "string") out.add("status", `turn ended: ${str(record(message.result).stopReason)}`);
  else if (message.error) out.add("status", `error: ${brief(str(record(message.error).message))}`, { error: true });
  return true;
};

const PARSERS: Record<Exclude<Transcript["format"], "text">, Parser> = { claude: claudeLine, codex: codexLine, grok: grokLine, antigravity: acpLine };

/** Parses output lines into a builder: `tagged` lines are the runner's copy, `<phase>\t<line>`; the runtime's logs are not. */
function parseLines(harness: string | undefined, lines: readonly (string | TailLine)[], tagged: boolean, out: Builder): Parser | undefined {
  const parse = harness && harness in PARSERS ? PARSERS[harness as keyof typeof PARSERS] : undefined;
  const subagents = new Set<string>();
  for (const item of lines) {
    const raw = typeof item === "string" ? item : item.text;
    out.at = typeof item === "string" ? "" : item.at ?? "";
    out.part = 0;
    const tab = tagged ? raw.indexOf("\t") : -1;
    out.step = tab < 0 ? "" : raw.slice(0, Math.min(tab, BRIEF_CHARS));
    const line = tab < 0 ? raw : raw.slice(tab + 1);
    if (!line.trim()) continue;
    let event: unknown;
    try { event = parse && line.startsWith("{") ? JSON.parse(line) : undefined; } catch { /* plain text */ }
    if (!(event && typeof event === "object" && !Array.isArray(event) && parse!(out, event as Json, subagents))) out.add("text", line);
  }
  return parse;
}

/**
 * A readable transcript of a harness's output lines: messages, tool calls with short arguments, results in a line,
 * subagent starts and ends. A line that is not one of the harness's events (its stderr, a JSON log line) stays text.
 * An entry shortened here carries a `ref` to its whole text when its line says where it starts (`TailLine.at`). The
 * answer is bounded: at most `TAIL_LINES` entries and `TAIL_BYTES` of JSON, the oldest going first.
 */
export function transcript(harness: string | undefined, lines: readonly (string | TailLine)[], tagged = false): Transcript {
  const out = new Builder();
  const parse = parseLines(harness, lines, tagged, out);
  const entries = out.done().slice(-TAIL_LINES);
  let bytes = entries.reduce((sum, entry) => sum + Buffer.byteLength(JSON.stringify(entry)) + 1, 0);
  while (bytes > TAIL_BYTES) bytes -= Buffer.byteLength(JSON.stringify(entries.shift()!)) + 1;
  return {
    format: parse ? harness as Transcript["format"] : "text",
    entries,
    ...(harness === "claude" || harness === "codex" ? { subagents: { started: out.started, finished: out.finished } } : {}),
  };
}

/** Each line of `buffer`, read from byte `start` of its file, with where it starts: the last one may be partial. */
function splitLines(buffer: Buffer, start: number): Array<{ offset: number; bytes: Buffer }> {
  const lines: Array<{ offset: number; bytes: Buffer }> = [];
  for (let from = 0; from < buffer.length;) {
    const end = buffer.indexOf(0x0a, from);
    const stop = end < 0 ? buffer.length : end;
    lines.push({ offset: start + from, bytes: buffer.subarray(from, stop) });
    from = stop + 1;
  }
  return lines;
}

const tailLine = ({ offset, bytes }: { offset: number; bytes: Buffer }): TailLine =>
  ({ text: bytes.toString("utf8"), at: `${offset}.${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}` });

/** Opens a file the runner wrote: never a link, FIFO or device; only the runner writes there, but a read must not follow or block. */
const openOutput = (file: string) => open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch(() => undefined);

/**
 * The last `TAIL_LINES` whole lines of `path` and the file it rotated to (`<path>.1`), from at most `READ_BYTES`, each
 * with where it starts (`TailLine.at`).
 */
export async function readTail(path: string): Promise<TailLine[] | undefined> {
  const parts: Array<{ start: number; buffer: Buffer }> = [];
  const inodes = new Set<bigint>();
  let left = READ_BYTES;
  let cutLine = false;
  for (const file of [path, `${path}.1`]) {
    if (left <= 0) break;
    const handle = await openOutput(file);
    if (!handle) continue;
    let whole = true;
    try {
      const stats = await handle.stat({ bigint: true });
      if (!stats.isFile()) continue;
      const size = Number(stats.size);
      // a rotation between the two opens shows the same file under both names
      if (inodes.has(stats.ino)) break;
      inodes.add(stats.ino);
      const length = Math.min(size, left);
      const start = size - length;
      whole = start === 0;
      // one byte more than kept: whether the read begins at a line's start
      const allocated = Buffer.alloc(whole ? length : length + 1);
      // a short read keeps only what it read
      const buffer = allocated.subarray(0, (await handle.read(allocated, 0, allocated.length, whole ? 0 : start - 1)).bytesRead);
      parts.unshift({ start, buffer: whole ? buffer : buffer.subarray(1) });
      cutLine = !whole && buffer[0] !== 0x0a;
      left -= length;
    } finally {
      await handle.close().catch(() => {});
    }
    if (!whole) break;
  }
  if (!inodes.size) return undefined;
  const lines = parts.flatMap(({ start, buffer }) => splitLines(buffer, start));
  // a read that began inside a line drops that line's end
  if (cutLine) lines.shift();
  const tail = lines.slice(-TAIL_LINES).map(tailLine);
  // a line still being written has no ref yet: its hash would not match the line once whole
  if (parts.at(-1)?.buffer.at(-1) !== 0x0a && tail.length) tail[tail.length - 1] = { text: tail.at(-1)!.text };
  return tail;
}

/** A whole entry's ref: `<byte offset of its line>.<the line's hash>.<its place among that line's entries>`. */
export const ENTRY_REF = /^(\d{1,15})\.([a-f0-9]{16})\.(\d{1,4})$/;
/** How much `fullEntry` reads from the entry's line on: the line itself, and the chunks an ACP message joins. */
const FULL_READ_BYTES = 4 << 20;

/**
 * The whole lines of `file` from byte `start` on, within `max` bytes. With `aligned` (the entry's own line), only when
 * a line starts there, and that line is kept even when the read cuts it: the runner writes none past `MAX_LINE_CHARS`.
 */
async function linesFrom(file: string, start: number, max: number, aligned: boolean): Promise<Array<{ offset: number; bytes: Buffer }> | undefined> {
  const handle = await openOutput(file);
  if (!handle) return undefined;
  try {
    const stats = await handle.stat();
    if (!stats.isFile() || start >= stats.size || max <= 0) return undefined;
    const before = aligned && start > 0 ? 1 : 0;
    const buffer = Buffer.alloc(Math.min(max, stats.size - start) + before);
    const read = (await handle.read(buffer, 0, buffer.length, start - before)).bytesRead;
    if (before && buffer[0] !== 0x0a) return undefined;
    const lines = splitLines(buffer.subarray(before, read), start);
    // the read's last line may be cut: only whole lines, but always the entry's own
    if ((lines.length > 1 || !aligned) && start + read - before < stats.size && buffer[read - 1] !== 0x0a) lines.pop();
    return lines;
  } finally {
    await handle.close().catch(() => {});
  }
}

/**
 * The whole text of the entry `ref` names in the output file `path` or the file it rotated to, read again from its
 * line on and bounded at `FULL_CHARS`; undefined when neither file holds that line any more (it rotated out, or the
 * history kept a cut copy).
 */
export async function fullEntry(path: string, harness: string | undefined, ref: string): Promise<string | undefined> {
  const match = ENTRY_REF.exec(ref);
  if (!match) return undefined;
  const [, offset, hash] = match as unknown as [string, string, string];
  const texts: Array<string | undefined> = [];
  for (const file of [path, `${path}.1`]) {
    const found = await linesFrom(file, Number(offset), FULL_READ_BYTES, true);
    const first = found?.[0] && tailLine(found[0]);
    if (!found || first?.at !== `${offset}.${hash}`) continue;
    const used = found.reduce((sum, line) => sum + line.bytes.length + 1, 0);
    // an ACP message's chunks go on in the file written after the rotation
    const after = file === path ? [] : await linesFrom(path, 0, FULL_READ_BYTES - used, false) ?? [];
    const out = new Builder(true);
    parseLines(harness, [first, ...found.slice(1).map(tailLine), ...after.map(tailLine)], true, out);
    texts.push([...out.origins].find(([, origin]) => origin === ref)?.[0].text);
  }
  // both files can start a line alike at one offset: an ACP message's chunks after it can differ, and no ref tells
  // the two apart
  return texts.length === 2 && texts[0] !== texts[1] ? undefined : texts[0];
}

/**
 * Each container with the steps it served and their stages: an egress proxy serves
 * what its container serves, an engine the static analysis.
 */
export function linkContainers<T extends { name: string }>(containers: T[], stages: readonly StageView[]): Array<T & Pick<ContainerDetail, "steps" | "stages">> {
  const steps = stages.flatMap((stage) => stage.steps);
  return containers.map((container) => {
    const base = container.name.endsWith("-egress") ? container.name.slice(0, -"-egress".length) : container.name;
    const mine = steps.filter((step) => step.containers?.includes(container.name) || step.containers?.includes(base));
    const served = mine.length ? [...new Set(mine.map((step) => step.stage))] : base.startsWith("leveret-engine-") ? ["analysis" as const] : [];
    return {
      ...container,
      ...(mine.length ? { steps: mine.map((step) => step.id) } : {}),
      ...(served.length ? { stages: STAGES.filter((stage) => served.includes(stage)) } : {}),
    };
  });
}

const run = promisify(execFile);
/** A review container's name, as Leveret gives them. */
export const NAME = /^leveret-[a-z0-9-]{1,100}$/;

function role(name: string): ContainerDetail["role"] {
  if (name.endsWith("-egress")) return "egress proxy";
  if (name.startsWith("leveret-engine-")) return "engine";
  if (name.startsWith("leveret-serena-")) return "code intelligence";
  if (name.startsWith("leveret-project-")) return "project command";
  return "harness";
}

type State = Omit<ContainerDetail, "name" | "role" | "harness" | "output">;

/**
 * Only each container's state and image, in one runtime call: its environment and mounts are never read. A name the
 * runtime does not know was removed (every review container is started with --rm); with no answer at all, every
 * state is unknown.
 */
export async function inspectContainers(runtime: ContainerRuntime | undefined, names: readonly string[], call = run): Promise<Map<string, State>> {
  const states = new Map<string, State>(names.map((name) => [name, { state: "unknown" }]));
  if (!runtime || !names.length) return states;
  let stdout: string;
  try {
    ({ stdout } = await call(runtime, ["inspect", "--type", "container", "--format", "{{.Name}}\t{{json .State}}\t{{json .Config.Image}}", ...names], { timeout: RUNTIME_TIMEOUT_MS }));
  } catch (error) {
    // the runtime exits 1 when any name is unknown, and still prints the others
    const failure = error as { stdout?: string; stderr?: string };
    if (!/no such (container|object)/i.test(failure.stderr ?? "")) return states;
    stdout = failure.stdout ?? "";
  }
  for (const name of names) states.set(name, { state: "removed" });
  const time = (iso: unknown): string | undefined => (typeof iso === "string" && !iso.startsWith("0001-") ? iso : undefined);
  for (const line of stdout.split("\n")) {
    const [rawName, state, image] = line.split("\t");
    const name = rawName?.replace(/^\//, "");
    if (!name || !states.has(name)) continue;
    try {
      const value = record(JSON.parse(state!));
      states.set(name, {
        state: str(value.Status) || "unknown",
        ...(str(JSON.parse(image ?? "null")) ? { image: str(JSON.parse(image!)) } : {}),
        ...(typeof value.ExitCode === "number" && !value.Running ? { exitCode: value.ExitCode } : {}),
        ...(str(record(value.Health).Status) ? { health: str(record(value.Health).Status) } : {}),
        ...(time(value.StartedAt) ? { startedAt: time(value.StartedAt) } : {}),
        ...(time(value.FinishedAt) ? { finishedAt: time(value.FinishedAt) } : {}),
      });
    } catch {
      states.set(name, { state: "unknown" });
    }
  }
  return states;
}

/** A container's own log, for one that runs its command directly (an engine, a proxy): a harness runs by `exec`. */
async function logs(runtime: ContainerRuntime, name: string): Promise<string[]> {
  try {
    const { stdout, stderr } = await run(runtime, ["logs", "--tail", String(TAIL_LINES), name], { timeout: RUNTIME_TIMEOUT_MS, maxBuffer: 4 << 20 });
    // shortcut: stdout then stderr, not interleaved; the runtime keeps no order across the two
    return `${stdout}${stderr}`.split("\n").filter((line) => line.trim()).slice(-TAIL_LINES);
  } catch {
    return [];
  }
}

/** The harness of a container's output file, `<name>.<harness>.log`, or of the one it rotated to. */
function outputFile(files: readonly string[], name: string): { file: string; harness: string } | undefined {
  for (const entry of files) {
    const match = /^([a-z]+)\.log(?:\.1)?$/.exec(entry.startsWith(`${name}.`) ? entry.slice(name.length + 1) : "");
    if (match) return { file: `${name}.${match[1]}.log`, harness: match[1]! };
  }
  return undefined;
}

/** The whole text of entry `ref` in container `name`'s output under `outputDir`: undefined when it is not there. */
export async function containerEntry(outputDir: string, name: string, ref: string): Promise<string | undefined> {
  if (!NAME.test(name) || !ENTRY_REF.test(ref)) return undefined;
  const output = outputFile(await readdir(outputDir).catch(() => [] as string[]), name);
  return output ? fullEntry(join(outputDir, output.file), output.harness, ref) : undefined;
}

/** A step's sessions as the runner recorded them under `outputDir` (`SessionRecord`), by attempt; undefined when none was kept. */
export async function stepSessions(outputDir: string, step: string): Promise<SessionRecord[] | undefined> {
  const prefix = `session.${encodeURIComponent(step)}.`;
  const files = (await readdir(outputDir).catch(() => [] as string[])).filter((file) => file.startsWith(prefix) && SESSION_FILE.test(file) && /^\d+\.json$/.test(file.slice(prefix.length)));
  const sessions: SessionRecord[] = [];
  for (const file of files) {
    const handle = await openOutput(join(outputDir, file));
    if (!handle) continue;
    try {
      if (!(await handle.stat()).isFile()) continue;
      const record = JSON.parse(await handle.readFile("utf8")) as SessionRecord;
      if (record && typeof record === "object" && record.step === step) sessions.push(record);
    } catch {
      // one being written, or damaged: the others still show
    } finally {
      await handle.close().catch(() => {});
    }
  }
  return sessions.length ? sessions.sort((a, b) => a.attempt - b.attempt) : undefined;
}

/**
 * The details of a review's containers: `names` as the App recorded them, `outputDir` the runner's output folder
 * (`OPERATOR_OUTPUT_DIR`) while it exists.
 */
export async function describeContainers(runtime: ContainerRuntime | undefined, names: string[], outputDir?: string): Promise<ContainerDetail[]> {
  const files = outputDir ? await readdir(outputDir).catch(() => [] as string[]) : [];
  const valid = names.filter((name) => NAME.test(name));
  const states = await inspectContainers(runtime, valid);
  return Promise.all(valid.map(async (name) => {
    const output = outputFile(files, name);
    const state = states.get(name)!;
    const lines = output ? await readTail(join(outputDir!, output.file)) : runtime && state.state !== "removed" && state.state !== "unknown" ? await logs(runtime, name) : undefined;
    return {
      name,
      role: role(name),
      ...(output ? { harness: output.harness } : {}),
      ...state,
      ...(lines?.length ? { output: transcript(output?.harness, lines, output !== undefined) } : {}),
    };
  }));
}

/** Where an engine's status puts its step: it ran, failed, or did not run. */
const ENGINE_STATE: Record<EngineReport["status"], Step["state"]> = { findings: "done", clean: "done", filtered: "done", "not-applicable": "skipped", missing: "skipped", error: "failed" };

/**
 * The static analysis as the dashboard shows it: one step per engine (what it scanned, found and kept, how long it
 * took, why it did not run), and the stage's details: what the filters dropped, and the caveat cards the host's rules
 * chose. An engine's detail can quote its own error output, so the dashboard renders it as text.
 */
export function analysisView(scan: ScanResult, cached: boolean, cards: readonly string[]): { steps: Array<Pick<Step, "id" | "stage" | "label" | "state" | "durationMs" | "counts" | "note">>; details: Detail[] } {
  const files = (report: EngineReport): string => (report.selectedFiles?.length ? `${report.selectedFiles.length} file${report.selectedFiles.length === 1 ? "" : "s"} selected` : "");
  const note = (report: EngineReport): string => [cached ? "cached" : "", report.status, files(report), report.detail ?? ""].filter(Boolean).join(" · ").slice(0, 300);
  /** Findings in, as the engine reported them; out, those the filters kept. */
  const counts = (report: EngineReport): Counts => ({ ...(report.found !== undefined ? { in: report.found } : {}), ...(report.kept !== undefined ? { out: report.kept } : {}) });
  const steps = scan.engines.map((report) => ({
    id: `engine-${report.engine}`, stage: "analysis" as const, label: report.engine, state: ENGINE_STATE[report.status],
    ...(report.durationMs !== undefined ? { durationMs: report.durationMs } : {}), counts: counts(report), note: note(report),
  }));
  const filters = [
    ...(scan.preExisting ? [{ name: "already at the base", counts: { out: scan.preExisting } }] : []),
    ...scan.suppressed.map((item) => ({ name: `suppressed: ${item.rule}`, counts: { out: item.count }, note: item.reason })),
    ...(scan.reminders.length ? [{ name: "reminders near the change", state: "kept" as const, counts: { out: scan.reminders.length } }] : []),
    ...scan.baseErrors.map((report) => ({ name: `base pass: ${report.engine}`, state: "failed" as const, note: note(report) })),
  ];
  return {
    steps,
    details: [
      ...(filters.length ? [{ title: "Filters", items: filters }] : []),
      ...(cards.length ? [{ title: "Caveat cards chosen", items: cards.map((id) => ({ name: id, state: "chosen" as const })) }] : []),
    ],
  };
}
