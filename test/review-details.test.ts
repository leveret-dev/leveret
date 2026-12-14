import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { copyFile, link, mkdir, mkdtemp, readFile, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analysisView, describeContainers, ENTRY_REF, fullEntry, inspectContainers, linkContainers, pipeline, readTail, reviewUsage, shortArgs, stepSessions, TAIL_BYTES, TAIL_LINES, transcript, type ReviewDetails } from "../src/app/review-details.js";
import { trackContainer } from "../src/runner/container.js";
import { localLauncher } from "../src/runner/harness.js";
import { progressSchema } from "../src/app/activity.js";
import { boundDetails, MAX_DETAILS, MAX_ITEMS, MAX_STEPS, observedLauncher, operatorOutputPath, operatorPhase, operatorProgress, SESSION_BYTES, SESSION_FILE, sessionFile, sessionText, STAGES, type SessionRecord, type SessionUsage, type Step } from "../src/runner/operator-progress.js";

const at = (offset: number, text: string): string => `${offset}.${createHash("sha256").update(text).digest("hex").slice(0, 16)}`;
const progressSchemaOf = (written: unknown): boolean => progressSchema.safeParse(written).success;

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "leveret-details-")); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

const drain = async (stream: NodeJS.ReadableStream): Promise<string> => {
  let text = "";
  for await (const chunk of stream) text += String(chunk);
  return text;
};

describe("observedLauncher", () => {
  it("copies whole stdout and stderr lines to the output file while the harness still reads all of stdout", async () => {
    const path = operatorOutputPath(join(dir, "operator-progress.json"), "leveret-0123456789ab", "claude")!;
    expect(path).toBe(join(dir, "operator-output", "leveret-0123456789ab.claude.log"));
    // the phase that starts the process tags its lines: parallel sessions can share a container
    const child = operatorPhase.run("probe-1", () => observedLauncher(localLauncher, path).spawn("sh", ["-c", 'cat >/dev/null; printf \'{"a":1}\\n\'; printf "warn\\n" >&2; printf "last"'], { cwd: dir, env: { PATH: process.env.PATH! } }));
    child.stdin.end("the prompt");
    // the harness starts reading late: nothing it would have read is lost
    await sleep(200);
    const [stdout, stderr] = await Promise.all([drain(child.stdout), drain(child.stderr)]);
    expect(stdout).toBe('{"a":1}\nlast');
    expect(stderr).toBe("warn\n");
    const copied = (await readFile(path, "utf8")).split("\n").sort();
    expect(copied).toEqual(["", "probe-1\tlast", "probe-1\twarn", 'probe-1\t{"a":1}']);
    expect(copied.join("")).not.toContain("the prompt");
    expect((await stat(path)).mode & 0o777).toBe(0o600);
  });

  it("moves a full file aside, so two files bound the output on disk", async () => {
    const path = join(dir, "out", "leveret-0123456789ab.codex.log");
    const child = observedLauncher(localLauncher, path, 64).spawn("sh", ["-c", 'for i in 1 2 3 4 5 6 7 8 9 10; do echo "line $i of the output, padded"; done'], { cwd: dir, env: { PATH: process.env.PATH! } });
    await drain(child.stdout);
    const sizes = await Promise.all([path, `${path}.1`].map((file) => stat(file).then(({ size }) => size, () => 0)));
    expect(sizes[1]).toBeGreaterThan(64);
    // what one chunk brought in, at most, past the limit: 10 lines of 30 bytes
    expect(sizes[0]! + sizes[1]!).toBeLessThan(400);
  });

  it("leaves out a line too long to keep, and keeps the lines around it", async () => {
    const path = join(dir, "leveret-0123456789ab.claude.log");
    const child = observedLauncher(localLauncher, path).spawn("sh", ["-c", 'echo before; head -c 1500000 /dev/zero | tr "\\0" x; echo; echo after'], { cwd: dir, env: { PATH: process.env.PATH! } });
    expect((await drain(child.stdout)).length).toBe(1_500_000 + "before\n\nafter\n".length);
    expect((await readFile(path, "utf8")).split("\n")).toEqual(["\tbefore", "\t[an output line longer than 1048576 characters was left out]", "\tafter", ""]);
  });

  it("leaves the launcher alone without a progress file", () => {
    expect(observedLauncher(localLauncher, operatorOutputPath(undefined, "leveret-0123456789ab", "grok"))).toBe(localLauncher);
  });
});

const lines = (...events: unknown[]): string[] => events.map((event) => (typeof event === "string" ? event : JSON.stringify(event)));

describe("transcript", () => {
  it("reads Claude Code's stream-json: messages, tool calls, results and subagents", () => {
    const out = transcript("claude", lines(
      { type: "system", subtype: "init", model: "claude-opus-5-5", tools: ["Read"] },
      { type: "assistant", message: { content: [{ type: "thinking", thinking: "Look at the diff." }, { type: "text", text: "Reading the handler." }] }, parent_tool_use_id: null },
      { type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Read", input: { file_path: "/home/leveret/work/project/src/a.ts" } }] }, parent_tool_use_id: null },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "line one\nline two\n" }] } },
      { type: "assistant", message: { content: [{ type: "tool_use", id: "s1", name: "Agent", input: { subagent_type: "Explore", description: "Find the callers", prompt: "long prompt" } }] }, parent_tool_use_id: null },
      { type: "assistant", message: { content: [{ type: "tool_use", id: "t2", name: "Grep", input: { pattern: "verifyToken" } }] }, parent_tool_use_id: "s1" },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t2", content: [{ type: "text", text: "boom" }], is_error: true }] }, parent_tool_use_id: "s1" },
      { type: "assistant", message: { content: [{ type: "tool_use", id: "s2", name: "Task", input: { description: "Check tests" } }] }, parent_tool_use_id: null },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "s1", content: "found 3" }] } },
      "a warning on stderr",
      { type: "result", subtype: "success", is_error: false, num_turns: 4 },
    ));
    expect(out.format).toBe("claude");
    expect(out.subagents).toEqual({ started: 2, finished: 1 });
    expect(out.entries).toEqual([
      { kind: "status", text: "session started · claude-opus-5-5" },
      { kind: "thinking", text: "Look at the diff." },
      { kind: "assistant", text: "Reading the handler." },
      { kind: "tool", text: "Read(/home/leveret/work/project/src/a.ts)" },
      { kind: "result", text: "2 lines: line one" },
      { kind: "subagent", text: "started Explore: Find the callers" },
      { kind: "tool", text: "Grep(verifyToken)", subagent: true },
      { kind: "result", text: "1 line: boom", subagent: true, error: true },
      { kind: "subagent", text: "started subagent: Check tests" },
      { kind: "subagent", text: "finished" },
      { kind: "text", text: "a warning on stderr" },
      { kind: "status", text: "turn ended: success · 4 turns" },
    ]);
  });

  it("reads Codex's exec --json events, its subagents included", () => {
    const out = transcript("codex", lines(
      { type: "thread.started", thread_id: "x" },
      { type: "turn.started" },
      { type: "item.completed", item: { id: "r", type: "reasoning", text: "Plan the review." } },
      { type: "item.started", item: { id: "c", type: "command_execution", command: "bash -lc 'rg -n foo'", status: "in_progress" } },
      { type: "item.updated", item: { id: "c", type: "command_execution", command: "bash -lc 'rg -n foo'", status: "in_progress" } },
      { type: "item.completed", item: { id: "c", type: "command_execution", command: "bash -lc 'rg -n foo'", aggregated_output: "a.ts:1:foo\n", exit_code: 1, status: "failed" } },
      { type: "item.started", item: { id: "m", type: "mcp_tool_call", server: "leveret", tool: "leveret_scan", arguments: { path: "src" }, status: "in_progress" } },
      { type: "item.completed", item: { id: "m", type: "mcp_tool_call", server: "leveret", tool: "leveret_scan", arguments: { path: "src" }, result: { content: [{ type: "text", text: "no findings" }] }, status: "completed" } },
      { type: "item.completed", item: { id: "p", type: "collab_tool_call", tool: "spawn_agent", prompt: "Review the tests", status: "completed" } },
      { type: "item.started", item: { id: "w", type: "collab_tool_call", tool: "wait", status: "in_progress" } },
      { type: "item.completed", item: { id: "q", type: "collab_tool_call", tool: "close_agent", status: "completed" } },
      { type: "item.completed", item: { id: "a", type: "agent_message", text: "Done." } },
      { type: "turn.completed", usage: { input_tokens: 1 } },
    ));
    expect(out.subagents).toEqual({ started: 1, finished: 1 });
    expect(out.entries).toEqual([
      { kind: "status", text: "session started" },
      { kind: "status", text: "turn started" },
      { kind: "thinking", text: "Plan the review." },
      { kind: "tool", text: "shell(bash -lc 'rg -n foo')" },
      { kind: "result", text: "exit 1 · 1 line: a.ts:1:foo", error: true },
      { kind: "tool", text: "leveret.leveret_scan(src)" },
      { kind: "result", text: "1 line: no findings" },
      { kind: "subagent", text: "started: Review the tests" },
      { kind: "tool", text: "wait()" },
      { kind: "subagent", text: "finished" },
      { kind: "assistant", text: "Done." },
      { kind: "status", text: "turn completed" },
    ]);
  });

  it("reads Codex's app-server messages as it reads its exec events, and leaves out its answers to the runner", () => {
    const note = (method: string, params: Record<string, unknown>) => ({ method, params: { threadId: "x", turnId: "t", ...params } });
    const out = transcript("codex", lines(
      { id: 1, result: { userAgent: "codex" } },
      note("thread/started", { thread: { id: "x" } }),
      note("turn/started", { turn: { id: "t" } }),
      note("item/started", { item: { id: "u", type: "userMessage", content: [] } }),
      note("item/completed", { item: { id: "r", type: "reasoning", summary: ["Plan", "the review."], content: [] } }),
      note("item/started", { item: { id: "c", type: "commandExecution", command: "rg -n foo", status: "inProgress" } }),
      note("item/completed", { item: { id: "c", type: "commandExecution", command: "rg -n foo", aggregatedOutput: "a.ts:1:foo\n", exitCode: 1, status: "failed" } }),
      note("item/started", { item: { id: "m", type: "mcpToolCall", server: "leveret", tool: "leveret_scan", arguments: { path: "src" }, status: "inProgress" } }),
      note("item/completed", { item: { id: "m", type: "mcpToolCall", server: "leveret", tool: "leveret_scan", arguments: { path: "src" }, result: { content: [{ type: "text", text: "no findings" }] }, error: null, status: "completed" } }),
      note("item/completed", { item: { id: "p", type: "collabAgentToolCall", tool: "spawnAgent", prompt: "Review the tests", status: "completed" } }),
      note("item/completed", { item: { id: "q", type: "collabAgentToolCall", tool: "closeAgent", status: "completed" } }),
      note("thread/tokenUsage/updated", { tokenUsage: {} }),
      note("error", { willRetry: true, error: { message: "Reconnecting... 1/5" } }),
      note("item/completed", { item: { id: "a", type: "agentMessage", text: "Done." } }),
      note("turn/completed", { turn: { id: "t", status: "completed", error: null } }),
      note("turn/completed", { turn: { id: "t", status: "failed", error: { message: "flagged", codexErrorInfo: "cyberPolicy" } } }),
      note("item/completed", { item: { id: "d", type: "commandExecution", command: "rm -rf /", aggregatedOutput: "", status: "declined" } }),
      note("turn/completed", { turn: { id: "t", status: "interrupted", error: null } }),
      // a tool's own error, a failed patch and an interrupted wait are failures; a subagent's start counts once
      note("item/completed", { item: { id: "e", type: "mcpToolCall", server: "leveret", tool: "leveret_scan", arguments: {}, result: { content: [{ type: "text", text: "bad path" }], isError: true }, error: null, status: "failed" } }),
      note("item/completed", { item: { id: "f", type: "fileChange", changes: [{ path: "/tmp/notes" }], status: "failed" } }),
      note("item/completed", { item: { id: "w", type: "collabAgentToolCall", tool: "wait", status: "interrupted" } }),
      note("item/started", { item: { id: "g", type: "subAgentActivity", kind: "started", agentThreadId: "y", agentPath: "a" } }),
      note("item/completed", { item: { id: "g", type: "subAgentActivity", kind: "started", agentThreadId: "y", agentPath: "a" } }),
    ));
    expect(out.subagents).toEqual({ started: 2, finished: 1 });
    expect(out.entries).toEqual([
      { kind: "status", text: "session started" },
      { kind: "status", text: "turn started" },
      { kind: "thinking", text: "Plan\nthe review." },
      { kind: "tool", text: "shell(rg -n foo)" },
      { kind: "result", text: "exit 1 · 1 line: a.ts:1:foo", error: true },
      { kind: "tool", text: "leveret.leveret_scan(src)" },
      { kind: "result", text: "1 line: no findings" },
      { kind: "subagent", text: "started: Review the tests" },
      { kind: "subagent", text: "finished" },
      { kind: "status", text: "Reconnecting... 1/5", error: true },
      { kind: "assistant", text: "Done." },
      { kind: "status", text: "turn completed" },
      { kind: "status", text: "turn failed: flagged", error: true },
      { kind: "result", text: "exit ? · (empty)", error: true },
      { kind: "status", text: "turn interrupted" },
      { kind: "result", text: "1 line: bad path", error: true },
      { kind: "tool", text: "file_change(/tmp/notes)", error: true },
      { kind: "result", text: "wait failed", error: true },
      { kind: "subagent", text: "started: " },
    ]);
  });

  it("reads Grok's stream-json tool calls by their kind", () => {
    const out = transcript("grok", lines(
      { type: "system", subtype: "init" },
      { type: "assistant", message: { content: [{ type: "text", text: "Checking." }] } },
      { type: "tool_call", subtype: "started", call_id: "r", tool_call: { readToolCall: { args: { path: "src/a.ts" } } } },
      { type: "tool_call", subtype: "completed", call_id: "r", tool_call: { readToolCall: { args: { path: "src/a.ts" }, result: { success: {} } } } },
      { type: "tool_call", subtype: "started", call_id: "m", tool_call: { function: { name: "use_tool", arguments: JSON.stringify({ tool_name: "leveret__leveret_submit_phase", tool_input: { phase: "review" } }) } } },
      { type: "tool_call", subtype: "completed", call_id: "b", tool_call: { shellToolCall: { args: { command: "touch x" }, result: { spawnError: { error: "Denied" } } } } },
      { type: "result", subtype: "success", is_error: false },
    ));
    expect(out.subagents).toBeUndefined();
    expect(out.entries).toEqual([
      { kind: "status", text: "session started" },
      { kind: "assistant", text: "Checking." },
      { kind: "tool", text: "read(src/a.ts)" },
      { kind: "result", text: "read done" },
      { kind: "tool", text: 'leveret.leveret_submit_phase({"phase":"review"})' },
      { kind: "result", text: "shell failed", error: true },
      { kind: "status", text: "turn ended: success" },
    ]);
  });

  it("joins Antigravity's ACP chunks into whole messages", () => {
    const update = (value: object) => ({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "s", update: value } });
    const out = transcript("antigravity", lines(
      { jsonrpc: "2.0", id: 1, result: { protocolVersion: 1 } },
      update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Think " } }),
      update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "first." } }),
      update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Hel" } }),
      update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "lo." } }),
      update({ sessionUpdate: "tool_call", toolCallId: "t", title: "Read file", kind: "read", status: "pending", rawInput: { path: "a.ts" } }),
      update({ sessionUpdate: "tool_call_update", toolCallId: "t", status: "in_progress" }),
      update({ sessionUpdate: "tool_call_update", toolCallId: "t", status: "failed" }),
      { jsonrpc: "2.0", id: 3, result: { stopReason: "end_turn" } },
    ));
    expect(out.entries).toEqual([
      { kind: "thinking", text: "Think first." },
      { kind: "assistant", text: "Hello." },
      { kind: "tool", text: "Read file(a.ts)" },
      { kind: "result", text: "failed", error: true },
      { kind: "status", text: "turn ended: end_turn" },
    ]);
  });

  it("reads Grok's ACP messages (LEVERET_GROK_DRIVER=acp) as it reads Antigravity's", () => {
    const update = (value: object) => ({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "s", update: value } });
    const out = transcript("grok", lines(
      update({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Think." } }),
      update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Hello." } }),
      { jsonrpc: "2.0", id: 3, error: { code: -32003, message: "Rate limited", data: "API error (status 429 Too Many Requests)" } },
    ));
    expect(out.entries).toEqual([
      { kind: "thinking", text: "Think." },
      { kind: "assistant", text: "Hello." },
      { kind: "status", text: "error: Rate limited", error: true },
    ]);
  });

  it("keeps any other output as plain text, JSON included", () => {
    const out = transcript(undefined, ["proxy: denied example.com:443", '{"type":"assistant"}', "  "]);
    expect(out).toEqual({ format: "text", entries: [{ kind: "text", text: "proxy: denied example.com:443" }, { kind: "text", text: '{"type":"assistant"}' }] });
    expect(transcript("claude", ["{not json"]).entries).toEqual([{ kind: "text", text: "{not json" }]);
  });

  it("bounds each entry and the whole transcript as sent, dropping the oldest", () => {
    const out = transcript(undefined, Array.from({ length: TAIL_LINES }, (_, i) => `${i} ${"x".repeat(5_000)}`));
    expect(out.entries.every((entry) => entry.text.length <= 1_000)).toBe(true);
    expect(Buffer.byteLength(JSON.stringify(out.entries))).toBeLessThanOrEqual(TAIL_BYTES);
    expect(out.entries.at(-1)!.text.startsWith(`${TAIL_LINES - 1} `)).toBe(true);
    expect(out.entries[0]!.text.startsWith("0 ")).toBe(false);
    // one event of many short blocks is bounded too, by entries and by its JSON
    const many = transcript("claude", [JSON.stringify({ type: "assistant", message: { content: Array.from({ length: 10_000 }, () => ({ type: "text", text: "ab" })) } })]);
    expect(many.entries.length).toBe(TAIL_LINES);
  });

  it("keeps a JSON line that is no harness event as text, and reads every form of an event's end", () => {
    expect(transcript("claude", ['{"level":"warn","message":"retrying"}']).entries).toEqual([{ kind: "text", text: '{"level":"warn","message":"retrying"}' }]);
    const acp = transcript("antigravity", [JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { update: { sessionUpdate: "tool_call", toolCallId: "t", title: "Read", status: "failed", rawInput: { path: "a" } } } })]);
    expect(acp.entries).toEqual([{ kind: "tool", text: "Read(a)" }, { kind: "result", text: "failed", error: true }]);
    const codex = transcript("codex", [JSON.stringify({ type: "item.completed", item: { id: "p", type: "collab_tool_call", tool: "spawn_agent", prompt: "x", status: "failed" } })]);
    expect(codex.subagents).toEqual({ started: 0, finished: 0 });
    expect(codex.entries).toEqual([{ kind: "result", text: "spawn_agent failed", error: true }]);
  });

  it("names the step of each entry the runner's copy tags, and leaves a runtime log's tabs alone", () => {
    const tagged = transcript("claude", [
      `probe-C1\t${JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "first" }] } })}`,
      `gate-C2\t${JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "second" }] } })}`,
      "\tstderr without a phase",
    ], true);
    expect(tagged.entries).toEqual([
      { kind: "assistant", text: "first", step: "probe-C1" },
      { kind: "assistant", text: "second", step: "gate-C2" },
      { kind: "text", text: "stderr without a phase" },
    ]);
    expect(transcript(undefined, ["GET\texample.com"]).entries).toEqual([{ kind: "text", text: "GET\texample.com" }]);
  });

  it("shortens tool arguments to their telling field", () => {
    expect(shortArgs({ command: "ls\n  -la" })).toBe("ls -la");
    expect(shortArgs('{"query":"q"}')).toBe("q");
    expect(shortArgs({ a: "x".repeat(400) }).length).toBe(160);
    expect(shortArgs({})).toBe("");
  });
});

describe("readTail", () => {
  it("returns the last lines of the file and the one it rotated to", async () => {
    const path = join(dir, "out.log");
    await writeFile(`${path}.1`, Array.from({ length: 200 }, (_, i) => `old ${i}`).join("\n") + "\n");
    await writeFile(path, Array.from({ length: 200 }, (_, i) => `new ${i}`).join("\n") + "\n");
    const tail = (await readTail(path))!.map((line) => line.text);
    expect(tail).toHaveLength(TAIL_LINES);
    expect(tail[0]).toBe("old 100");
    expect(tail.at(-1)).toBe("new 199");
    expect(await readTail(join(dir, "missing.log"))).toBeUndefined();
  });

  it("reads at most the end of a large file and drops the line it began inside", async () => {
    const path = join(dir, "big.log");
    // 3 MiB of 64 KiB lines: only about 16 fit the read
    await writeFile(path, Array.from({ length: 48 }, (_, i) => `${i}:${"y".repeat(64 << 10)}`).join("\n") + "\n");
    const tail = (await readTail(path))!.map((line) => line.text);
    expect(tail.length).toBeLessThanOrEqual(16);
    expect(tail.at(-1)!.startsWith("47:")).toBe(true);
    expect(tail.every((line) => /^\d+:y+$/.test(line) && line.length > 64 << 10)).toBe(true);
  });
});

describe("whole entries", () => {
  it("gives every shortened entry a ref that reads its whole text back, across a rotation", async () => {
    const path = join(dir, "leveret-0123456789ab.claude.log");
    const long = "a".repeat(3_000);
    const input = { command: "grep", extra: "x".repeat(400) };
    const lines = [
      { type: "assistant", message: { content: [{ type: "text", text: "short" }, { type: "text", text: long }] } },
      { type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Bash", input }] } },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "first\nsecond\nthird" }] } },
      { type: "assistant", message: { content: [{ type: "tool_use", id: "t2", name: "Read", input: { file_path: "a.ts" } }] } },
    ];
    await writeFile(path, lines.map((line) => `lens-security\t${JSON.stringify(line)}\n`).join(""));
    const entries = transcript("claude", (await readTail(path))!, true).entries;
    expect(entries.map((entry) => [entry.kind, Boolean(entry.ref)])).toEqual([["assistant", false], ["assistant", true], ["tool", true], ["result", true], ["tool", false]]);
    expect(entries[1]!.text).toHaveLength(1_000);
    // renamed aside, the file keeps its lines and so its refs
    await rename(path, `${path}.1`);
    await writeFile(path, "");
    expect(await fullEntry(path, "claude", entries[1]!.ref!)).toBe(long);
    expect(await fullEntry(path, "claude", entries[2]!.ref!)).toBe(`Bash(${JSON.stringify(input)})`);
    expect(await fullEntry(path, "claude", entries[3]!.ref!)).toBe("first\nsecond\nthird");
    // a whole copy (the history's) holds the same lines where they were
    await copyFile(`${path}.1`, join(dir, "copy.log"));
    expect(await fullEntry(join(dir, "copy.log"), "claude", entries[1]!.ref!)).toBe(long);
    // another line where the entry's was (the files rotated on): not the entry
    const [offset, hash] = entries[1]!.ref!.split(".");
    const other = JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "short" }, { type: "text", text: "b".repeat(3_000) }] } });
    await writeFile(`${path}.1`, `${(await readFile(`${path}.1`, "utf8")).slice(0, Number(offset))}lens-security\t${other}\n`);
    expect(await fullEntry(path, "claude", entries[1]!.ref!)).toBeUndefined();
    // a ref must name a line's start
    expect(await fullEntry(join(dir, "copy.log"), "claude", `${Number(offset) + 3}.${hash}.1`)).toBeUndefined();
    expect(await fullEntry(path, "claude", "../etc")).toBeUndefined();
  });

  it("reads back a Codex web search's whole query and a Grok call's whole result", async () => {
    const query = `q ${"w".repeat(400)}`;
    const codex = join(dir, "leveret-0123456789ab.codex.log");
    await writeFile(codex, `lens-a\t${JSON.stringify({ type: "item.started", item: { id: "s", type: "web_search", query } })}\n`);
    const [search] = transcript("codex", (await readTail(codex))!, true).entries;
    expect(await fullEntry(codex, "codex", search!.ref!)).toBe(`web_search(${query})`);
    const call = { readToolCall: { args: { path: "src/a.ts" }, result: { success: { content: "r".repeat(400) } } } };
    const grok = join(dir, "leveret-0123456789ab.grok.log");
    await writeFile(grok, `lens-a\t${JSON.stringify({ type: "tool_call", subtype: "completed", call_id: "r", tool_call: call })}\n`);
    const [result] = transcript("grok", (await readTail(grok))!, true).entries;
    expect(result!.text).toBe("read done");
    expect(await fullEntry(grok, "grok", result!.ref!)).toBe(JSON.stringify(call));
  });

  it("gives no ref to a line still being written, until it ends", async () => {
    const path = join(dir, "leveret-0123456789ab.claude.log");
    const long = "x".repeat(3_000);
    await writeFile(path, `lens-a\t${long}`);
    expect(transcript("claude", (await readTail(path))!, true).entries[0]!.ref).toBeUndefined();
    await writeFile(path, `lens-a\t${long}${long}\n`);
    const [entry] = transcript("claude", (await readTail(path))!, true).entries;
    expect(await fullEntry(path, "claude", entry!.ref!)).toBe(`${long}${long}`);
  });

  it("finds an entry's line by its bytes, after multi-byte text", async () => {
    const path = join(dir, "leveret-0123456789ab.claude.log");
    const long = "é🙂".repeat(1_000);
    const line = (text: string) => `lens-security\t${JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text }] } })}\n`;
    await writeFile(path, line("漢字".repeat(10)) + line(long));
    const [, entry] = transcript("claude", (await readTail(path))!, true).entries;
    expect(Number(entry!.ref!.split(".")[0])).toBe(Buffer.byteLength(line("漢字".repeat(10))));
    expect(await fullEntry(path, "claude", entry!.ref!)).toBe(long);
  });

  it("joins an ACP message's chunks again for its whole text", async () => {
    const path = join(dir, "leveret-0123456789ab.antigravity.log");
    const chunk = (text: string) => `lens-x\t${JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { update: { sessionUpdate: "agent_message_chunk", content: { text } } } })}\n`;
    await writeFile(path, chunk("b".repeat(900)) + chunk("c".repeat(900)));
    const [entry] = transcript("antigravity", (await readTail(path))!, true).entries;
    expect(entry!.ref).toBeDefined();
    expect(await fullEntry(path, "antigravity", entry!.ref!)).toBe(`${"b".repeat(900)}${"c".repeat(900)}`);
    // rotated between two chunks: the message goes on in the new file
    await rename(path, `${path}.1`);
    await writeFile(path, chunk("d".repeat(900)));
    expect(await fullEntry(path, "antigravity", entry!.ref!)).toBe(`${"b".repeat(900)}${"c".repeat(900)}${"d".repeat(900)}`);
  });
});

describe("whole entries, at their edges", () => {
  const acp = (step: string, text: string) => `${step}\t${JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { update: { sessionUpdate: "agent_message_chunk", content: { text } } } })}\n`;

  it("joins each step's ACP chunks when parallel sessions interleave in one file", async () => {
    const path = join(dir, "leveret-0123456789ab.antigravity.log");
    await writeFile(path, acp("gate-1", "a".repeat(900)) + acp("gate-2", "visible") + acp("gate-1", "b".repeat(900)));
    const entries = transcript("antigravity", (await readTail(path))!, true).entries;
    expect(entries.map((entry) => [entry.step, entry.text.length])).toEqual([["gate-1", 1_000], ["gate-2", 7]]);
    expect(await fullEntry(path, "antigravity", entries[0]!.ref!)).toBe(`${"a".repeat(900)}${"b".repeat(900)}`);
  });

  it("reads no ACP message back when both files start one alike and go on differently", async () => {
    const path = join(dir, "leveret-0123456789ab.antigravity.log");
    await writeFile(path, acp("lens-x", "a".repeat(900)) + acp("lens-x", "old".repeat(300)));
    const [entry] = transcript("antigravity", (await readTail(path))!, true).entries;
    await rename(path, `${path}.1`);
    await writeFile(path, acp("lens-x", "a".repeat(900)) + acp("lens-x", "new".repeat(300)));
    expect(await fullEntry(path, "antigravity", entry!.ref!)).toBeUndefined();
  });

  it("gives a Claude subagent's long result, and a Grok result its label hides, a ref", async () => {
    const claude = join(dir, "leveret-0123456789ab.claude.log");
    const events = [
      { type: "assistant", message: { content: [{ type: "tool_use", id: "s1", name: "Agent", input: { subagent_type: "explore", description: "look" } }] } },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "s1", content: "one\ntwo" }] } },
    ];
    await writeFile(claude, events.map((event) => `lens-a\t${JSON.stringify(event)}\n`).join(""));
    const [, finished] = transcript("claude", (await readTail(claude))!, true).entries;
    expect(finished!.text).toBe("finished");
    expect(await fullEntry(claude, "claude", finished!.ref!)).toBe("one\ntwo");
    const call = { readToolCall: { args: { path: "a" }, result: { success: { content: "ok" } } } };
    const grok = join(dir, "leveret-0123456789ab.grok.log");
    await writeFile(grok, `lens-a\t${JSON.stringify({ type: "tool_call", subtype: "completed", call_id: "r", tool_call: call })}\n`);
    const [result] = transcript("grok", (await readTail(grok))!, true).entries;
    expect(await fullEntry(grok, "grok", result!.ref!)).toBe(JSON.stringify(call));
  });

  it("gives no ref an entry the ref's four-digit place cannot name, and never cuts a character in half", () => {
    const many = transcript("claude", [{ text: JSON.stringify({ type: "assistant", message: { content: [...Array.from({ length: 10_000 }, () => ({ type: "text", text: "ab" })), { type: "text", text: "x".repeat(1_001) }] } }), at: `0.${"0".repeat(16)}` }]);
    expect(many.entries.filter((entry) => entry.ref).every((entry) => ENTRY_REF.test(entry.ref!))).toBe(true);
    expect(many.entries.at(-1)!.ref).toBeUndefined();
    const [entry] = transcript(undefined, [`${"a".repeat(998)}🙂 and more`]).entries;
    expect(entry!.text).toBe(`${"a".repeat(998)}…`);
  });
});

describe("readTail's guards", () => {
  it("follows no link", async () => {
    await writeFile(join(dir, "secret"), "not output\n");
    await symlink(join(dir, "secret"), join(dir, "linked.log"));
    expect(await readTail(join(dir, "linked.log"))).toBeUndefined();
  });

  it("reads a file once when a rotation shows it under both names", async () => {
    const path = join(dir, "same.log");
    await writeFile(path, "only once\n");
    await link(path, `${path}.1`);
    expect(await readTail(path)).toEqual([{ text: "only once", at: at(0, "only once") }]);
  });
});

describe("readTail at the read's edge", () => {
  it("keeps a whole line that begins exactly where the read begins", async () => {
    const path = join(dir, "edge.log");
    const line = "z".repeat((512 << 10) - 1);
    await writeFile(path, `older\n${line}\n${line}\n`);
    const tail = (await readTail(path))!;
    // each line says where it starts, in bytes, and what it holds
    expect(tail).toEqual([{ text: line, at: at(6, line) }, { text: line, at: at(6 + line.length + 1, line) }]);
  });
});

describe("inspectContainers", () => {
  const fake = (result: { stdout?: string; stderr?: string; fail?: boolean }) => (async (_cmd: string, args: readonly string[]) => {
    expect(args.slice(0, 4)).toEqual(["inspect", "--type", "container", "--format"]);
    expect(args[4]).not.toMatch(/Env|Mounts/);
    if (result.fail) throw Object.assign(new Error("exit 1"), { stdout: result.stdout ?? "", stderr: result.stderr ?? "" });
    return { stdout: result.stdout ?? "", stderr: "" };
  }) as never;
  const running = `/leveret-0123456789ab\t${JSON.stringify({ Status: "running", Running: true, ExitCode: 0, StartedAt: "2026-12-11T08:00:00Z", FinishedAt: "0001-01-01T00:00:00Z", Health: { Status: "healthy" } })}\t"leveret-harness:4"`;
  const exited = `/leveret-engine-aaaaaaaaaaaa\t${JSON.stringify({ Status: "exited", Running: false, ExitCode: 2, StartedAt: "2026-12-11T08:00:00Z", FinishedAt: "2026-12-11T08:01:00Z" })}\t"leveret-harness:4"`;

  it("reads only state and image, and tells a removed container from one the runtime did not answer for", async () => {
    const names = ["leveret-0123456789ab", "leveret-engine-aaaaaaaaaaaa", "leveret-gone-bbbbbbbbbbbb"];
    const states = await inspectContainers("docker", names, fake({ fail: true, stdout: `${running}\n${exited}\n`, stderr: "Error: No such container: leveret-gone-bbbbbbbbbbbb" }));
    expect(Object.fromEntries(states)).toEqual({
      "leveret-0123456789ab": { state: "running", image: "leveret-harness:4", health: "healthy", startedAt: "2026-12-11T08:00:00Z" },
      "leveret-engine-aaaaaaaaaaaa": { state: "exited", image: "leveret-harness:4", exitCode: 2, startedAt: "2026-12-11T08:00:00Z", finishedAt: "2026-12-11T08:01:00Z" },
      "leveret-gone-bbbbbbbbbbbb": { state: "removed" },
    });
    const down = await inspectContainers("docker", names, fake({ fail: true, stderr: "Cannot connect to the Docker daemon" }));
    expect([...down.values()]).toEqual(names.map(() => ({ state: "unknown" })));
  });
});

describe("operatorProgress steps", () => {
  it("names a container that came and went between two samples", async () => {
    const path = join(dir, "operator-progress.json");
    const progress = operatorProgress(path);
    const remove = trackContainer("leveret-project-aabbccddeeff", "docker");
    await remove();
    progress.close();
    expect((JSON.parse(await readFile(path, "utf8")) as { seen: unknown[] }).seen).toEqual([{ name: "leveret-project-aabbccddeeff", startedAt: expect.any(String), finishedAt: expect.any(String) }]);
  });

  it("names at most as many containers as the App reads", async () => {
    const path = join(dir, "operator-progress.json");
    const progress = operatorProgress(path);
    for (let index = 0; index <= MAX_STEPS; index++) progress.container("verify", `leveret-${String(index).padStart(12, "0")}`);
    progress.close();
    expect((JSON.parse(await readFile(path, "utf8")) as { seen: unknown[] }).seen).toHaveLength(MAX_STEPS);
  });

  it("records each phase as a step with its stage, state, time, tokens and container, and the stages the runner reports", async () => {
    const path = join(dir, "operator-progress.json");
    const progress = operatorProgress(path);
    progress.usage((phase) => (phase === "lens-security" ? [{ harness: "claude", models: [{ model: "claude-opus-5-5", input: 10, cacheRead: 5, cacheWrite: 1, output: 2 }], compactions: [] }] : []));
    progress.plan(["select", "lenses", "verify"]);
    await progress.phase("lens-security", async () => { progress.container("lens-security", "leveret-0123456789ab"); });
    await expect(progress.phase("probe-C1-C2", async () => { throw new Error("quota"); })).rejects.toThrow("quota");
    progress.stage("select", { state: "skipped", note: "decided by the host", counts: { in: 9 } });
    progress.stage("select", { counts: { out: 2 } });
    progress.close();
    const written = JSON.parse(await readFile(path, "utf8")) as { plan: string[]; seen: unknown[]; stages: Record<string, unknown>; steps: Step[] };
    expect(written.plan).toEqual(["select", "lenses", "verify"]);
    // gone from the runtime by now: its last sighting closes its lifetime
    expect(written.seen).toEqual([{ name: "leveret-0123456789ab", startedAt: expect.any(String), finishedAt: expect.any(String) }]);
    expect(written.stages.select).toMatchObject({ state: "skipped", note: "decided by the host", counts: { in: 9, out: 2 }, finishedAt: expect.any(String) });
    expect(written.steps).toEqual([
      { id: "lens-security", stage: "lenses", label: "security", state: "done", startedAt: expect.any(String), finishedAt: expect.any(String), durationMs: expect.any(Number), usage: [{ harness: "claude", models: [{ model: "claude-opus-5-5", input: 10, cacheRead: 5, cacheWrite: 1, output: 2 }], compactions: [] }], containers: ["leveret-0123456789ab"] },
      { id: "probe-C1-C2", stage: "truth", label: "truth C1-C2", state: "failed", startedAt: expect.any(String), finishedAt: expect.any(String), durationMs: expect.any(Number) },
    ]);
    // the error's text never reaches the file
    expect(JSON.stringify(written)).not.toContain("quota");
  });

  it("shows a running phase's ended attempts before the phase ends", async () => {
    const path = join(dir, "operator-progress.json");
    const progress = operatorProgress(path);
    const ledger: SessionUsage[] = [];
    progress.usage(() => ledger);
    let release!: () => void;
    const running = progress.phase("lens-security", () => new Promise<void>((resolve) => { release = resolve; }));
    ledger.push({ harness: "codex", models: [], unreported: true });
    await vi.waitFor(async () => {
      const written = JSON.parse(await readFile(path, "utf8")) as { steps: Step[] };
      expect(written.steps[0]).toMatchObject({ state: "running", usage: [{ harness: "codex", unreported: true }] });
    }, { timeout: 3000, interval: 100 });
    release();
    await running;
    progress.close();
  });

  it("keeps a step's usage within what the App reads, whatever the harness reported", async () => {
    const path = join(dir, "operator-progress.json");
    const progress = operatorProgress(path);
    const tooBig = 1e12 + 1;
    progress.usage(() => [
      { harness: "antigravity", models: [{ model: "gemini-3.1-pro-preview", input: 10, cacheRead: 0, cacheWrite: 0, output: 2, contextWindow: tooBig, peakContext: 1.5 }], compactions: [tooBig, 5, -1], weeklyQuota: { start: -0.1, end: 0.5 } },
      { harness: "claude", models: [{ model: 7 as unknown as string, input: 1.5, cacheRead: 0, cacheWrite: 0, output: 1 }] },
    ]);
    await progress.phase("lens-security", async () => {});
    progress.close();
    const written = JSON.parse(await readFile(path, "utf8")) as { steps: Step[] };
    expect(progressSchemaOf(written)).toBe(true);
    expect(written.steps[0]!.usage).toEqual([
      { harness: "antigravity", models: [{ model: "gemini-3.1-pro-preview", input: 10, cacheRead: 0, cacheWrite: 0, output: 2 }], compactions: [5] },
      // a count that is no count leaves the session unreported
      { harness: "claude", models: [{ model: "7", input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }], unreported: true },
    ]);
  });
});

describe("operatorProgress sessions", () => {
  it("puts a session's route on its step and its container, and its record beside the output, numbered in the step, bounded and private", async () => {
    const path = join(dir, "operator-progress.json");
    const progress = operatorProgress(path);
    const record = { step: "probe-C1/C2", attempt: 1, container: "leveret-0123456789ab", route: { harness: "codex", model: "gpt-test", effort: "xhigh", effectiveEffort: "high" }, startedAt: "2026-12-11T09:00:00.000Z", prompt: "p".repeat((1 << 20) + 5), files: [{ path: "~/work/AGENTS.md", text: "standing" }], schema: { type: "object" } };
    // a failover: the next member, its own container and route, the runner's attempt counter starting over
    const next = { ...record, container: "leveret-ffffffffffff", route: { harness: "claude", model: "m".repeat(200) }, startedAt: "2026-12-11T09:01:00.000Z", prompt: "q" };
    await progress.phase("probe-C1/C2", async () => {
      progress.session(record);
      progress.session(next);
      progress.session({ ...record, result: { rows: [] } });
    });
    progress.close();
    const written = JSON.parse(await readFile(path, "utf8")) as { steps: Step[]; seen: Array<{ name: string; route?: unknown }> };
    const bounded = { harness: "claude", model: "m".repeat(160) };
    expect(written.steps[0]).toMatchObject({ id: "probe-C1/C2", route: record.route, sessions: 2 });
    expect(written.seen).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: record.container, route: record.route }),
      expect.objectContaining({ name: next.container, route: bounded }),
    ]));
    // the App reads the whole file: a field past its bound would void it
    expect(progressSchemaOf(written)).toBe(true);
    const read = async (n: number) => JSON.parse(await readFile(join(dir, "operator-output", sessionFile("probe-C1/C2", n)), "utf8")) as SessionRecord;
    expect(SESSION_FILE.test(sessionFile("probe-C1/C2", 2))).toBe(true);
    expect((await stat(join(dir, "operator-output", sessionFile("probe-C1/C2", 1)))).mode & 0o777).toBe(0o600);
    const first = await read(1);
    expect(first).toMatchObject({ step: "probe-C1/C2", attempt: 1, files: record.files, schema: record.schema, result: { rows: [] } });
    expect(first.prompt).toBe(`${"p".repeat(1 << 20)}\n[5 more characters were not kept]`);
    expect(await read(2)).toMatchObject({ attempt: 2, container: next.container, route: bounded, prompt: "q" });
  });

  it("numbers two attempts that start in the same millisecond apart, and writes no record for a step past the cap", async () => {
    const path = join(dir, "operator-progress.json");
    const progress = operatorProgress(path);
    const record = { step: "lens-a", attempt: 1, container: "leveret-0123456789ab", route: { harness: "codex" }, startedAt: "2026-12-11T09:00:00.000Z", prompt: "first", files: [], schema: {} };
    await progress.phase("lens-a", async () => {
      progress.session(record);
      progress.session({ ...record, attempt: 2, prompt: "second" });
    });
    progress.session({ ...record, step: "lens-unknown" });
    progress.close();
    const out = join(dir, "operator-output");
    expect((await stepSessions(out, "lens-a"))!.map((item) => item.prompt)).toEqual(["first", "second"]);
    expect(await stepSessions(out, "lens-unknown")).toBeUndefined();
  });

  it("marks a detail cut at its item bound", () => {
    const items = Array.from({ length: MAX_ITEMS + 2 }, (_, index) => ({ name: `v${index}`, state: "kept" as const }));
    const [detail] = boundDetails([{ title: "Verdicts", items }]);
    expect(detail!.items).toHaveLength(MAX_ITEMS);
    expect(detail!.items.at(-1)).toEqual({ name: "3 more not shown" });
  });

  it("reads back a step's sessions in order, and only those whose record names that step", async () => {
    const out = join(dir, "operator-output");
    await mkdir(out);
    const record = (step: string, attempt: number) => ({ step, attempt, container: "leveret-0123456789ab", route: { harness: "codex" }, startedAt: "2026-12-11T09:00:00.000Z", prompt: "p", files: [], schema: {} });
    await writeFile(join(out, sessionFile("lens-a", 2)), JSON.stringify(record("lens-a", 2)));
    await writeFile(join(out, sessionFile("lens-a", 1)), JSON.stringify(record("lens-a", 1)));
    // a file named for the step whose record is another's
    await writeFile(join(out, sessionFile("lens-a", 3)), JSON.stringify(record("lens-b", 3)));
    expect((await stepSessions(out, "lens-a"))!.map((item) => item.attempt)).toEqual([1, 2]);
    expect(await stepSessions(out, "lens-c")).toBeUndefined();
  });

  it("keeps a session's record within the bytes the history keeps a file, whatever its text", () => {
    // characters are not bytes: a JSON escape is six, a CJK character three
    const heavy = "\u0001漢\"".repeat(400_000);
    const text = sessionText({ step: "lens-a", attempt: 1, container: "leveret-0123456789ab", route: { harness: "codex" }, startedAt: "2026-12-11T09:00:00.000Z", prompt: heavy, files: Array.from({ length: 20 }, (_, index) => ({ path: `~/f${index}`, text: heavy })), schema: heavy, result: { text: heavy } });
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(SESSION_BYTES);
    expect(JSON.parse(text)).toMatchObject({ step: "lens-a", prompt: expect.stringContaining("more characters were not kept") });
  });

  it("keeps the progress readable whatever the stages' notes and details hold", () => {
    const path = join(dir, "operator-progress.json");
    const progress = operatorProgress(path);
    const long = "x".repeat(1000);
    progress.stage("suggest", { state: "done", note: long, details: Array.from({ length: 12 }, () => ({ title: long, items: Array.from({ length: MAX_ITEMS + 5 }, () => ({ name: long, state: "kept" as const, note: long })) })) });
    progress.step("lens-a", { stage: "lenses", label: "a", state: "skipped", note: long });
    for (let index = 0; index < 25; index++) progress.container("lens-a", `leveret-${String(index).padStart(12, "0")}`);
    progress.close();
    const written = JSON.parse(readFileSync(path, "utf8")) as { stages: { suggest: { details: Array<{ items: unknown[] }> } }; steps: Step[] };
    expect(written.stages.suggest.details).toHaveLength(MAX_DETAILS);
    expect(written.stages.suggest.details[0]!.items).toHaveLength(MAX_ITEMS);
    expect(written.steps[0]!.containers).toHaveLength(20);
    expect(progressSchemaOf(written)).toBe(true);
  });

  it("names the containers a phase starts as serving its step", async () => {
    const path = join(dir, "operator-progress.json");
    const progress = operatorProgress(path);
    await progress.phase("lens-security", () => operatorPhase.run("lens-security", async () => {
      const remove = trackContainer("leveret-serena-aabbccddeeff", "docker");
      await remove();
    }));
    progress.close();
    const steps = (JSON.parse(await readFile(path, "utf8")) as { steps: Step[] }).steps;
    expect(steps[0]!.containers).toEqual(["leveret-serena-aabbccddeeff"]);
  });
});

describe("linkContainers", () => {
  it("names the steps and stages each container served, its egress proxy's too, and an engine's analysis", () => {
    const route = { harness: "codex", model: "gpt-test", effort: "xhigh", effectiveEffort: "high" };
    const stages = pipeline({ plan: ["truth", "gate"], stages: {}, finished: false, steps: [
      { id: "probe-C1-C2", stage: "truth", label: "truth", state: "done", containers: ["leveret-0123456789ab", "leveret-serena-aaaaaaaaaaaa"], route: { harness: "codex" } },
      { id: "gate-G1-G1", stage: "gate", label: "gate", state: "running", containers: ["leveret-0123456789ab"], route },
    ] });
    const names = ["leveret-0123456789ab", "leveret-0123456789ab-egress", "leveret-serena-aaaaaaaaaaaa", "leveret-engine-bbbbbbbbbbbb", "leveret-engine-bbbbbbbbbbbb-egress", "leveret-cccccccccccc"];
    expect(linkContainers(names.map((name) => ({ name })), stages)).toEqual([
      { name: "leveret-0123456789ab", steps: ["probe-C1-C2", "gate-G1-G1"], stages: ["truth", "gate"] },
      { name: "leveret-0123456789ab-egress", steps: ["probe-C1-C2", "gate-G1-G1"], stages: ["truth", "gate"] },
      { name: "leveret-serena-aaaaaaaaaaaa", steps: ["probe-C1-C2"], stages: ["truth"] },
      { name: "leveret-engine-bbbbbbbbbbbb", stages: ["analysis"] },
      { name: "leveret-engine-bbbbbbbbbbbb-egress", stages: ["analysis"] },
      { name: "leveret-cccccccccccc" },
    ]);
  });
});

describe("pipeline", () => {
  const step = (id: string, stage: Step["stage"], state: Step["state"], extra: Partial<Step> = {}): Step => ({ id, stage, label: id, state, ...extra });

  it("orders the App's stages around the runner's plan and derives each stage from its steps", () => {
    const view = pipeline({
      plan: ["select", "lenses", "identity", "truth", "verify"],
      stages: { prepare: { state: "done" }, analysis: { state: "done" }, select: { state: "done", counts: { in: 9, out: 2 } }, lenses: { state: "running" } },
      steps: [
        step("lens-a", "lenses", "done", { startedAt: "2026-12-11T08:00:00.000Z", finishedAt: "2026-12-11T08:01:00.000Z", usage: [{ harness: "claude", models: [{ model: "claude-opus-5-5", input: 1e6, cacheRead: 2e6, cacheWrite: 0, output: 1e5, contextWindow: 1e6 }], compactions: [], weeklyQuota: { start: 0.5, end: 0.51 } }] }),
        step("lens-b", "lenses", "done", { startedAt: "2026-12-11T08:00:30.000Z", finishedAt: "2026-12-11T08:02:00.000Z", usage: [{ harness: "codex", models: [{ model: "unlisted", input: 10, cacheRead: 20, cacheWrite: 0, output: 30 }] }] }),
        step("lens-c", "lenses", "skipped", { note: "not needed" }),
      ],
      finished: false,
    });
    expect(view.map((stage) => [stage.id, stage.state])).toEqual([
      ["prepare", "done"], ["analysis", "done"], ["select", "done"], ["lenses", "running"], ["identity", "pending"], ["truth", "pending"], ["verify", "pending"], ["publish", "pending"],
    ]);
    const lenses = view.find((stage) => stage.id === "lenses")!;
    // $4 input, $0.20 cache read, $20 output a million tokens
    expect(lenses).toMatchObject({ label: "Lenses", startedAt: "2026-12-11T08:00:00.000Z", totals: {
      sessions: 2, input: 1e6 + 10, cacheRead: 2e6 + 20, cacheWrite: 0, output: 1e5 + 30, reasoning: 0, cost: { min: 6.4, max: 6.4 }, unpriced: ["unlisted"],
    } });
    expect(lenses.steps[0]).toMatchObject({ usage: [{ models: [{ cost: { min: 6.4, max: 6.4 }, tier: "standard" }] }], totals: { sessions: 1, cost: { min: 6.4, max: 6.4 } } });
    expect(lenses.steps[1]!.usage![0]!.models[0]).not.toHaveProperty("cost");
    expect(reviewUsage(view)).toEqual({ totals: lenses.totals, quota: [{ account: "claude", start: 0.5, end: 0.51 }] });
    expect(view.find((stage) => stage.id === "select")).toMatchObject({ label: "Lens selection", counts: { in: 9, out: 2 } });
  });

  it("keeps a stage running past a failed step while others still wait, and fails it once all ended", () => {
    const stage = (steps: Step[]) => pipeline({ plan: ["lenses"], stages: {}, steps, finished: false }).find((item) => item.id === "lenses")!.state;
    // one session may fail and the rest still run
    expect(stage([step("lens-b", "lenses", "failed"), step("lens-a", "lenses", "pending")])).toBe("running");
    expect(stage([step("lens-b", "lenses", "failed"), step("lens-a", "lenses", "done")])).toBe("failed");
    expect(stage([step("lens-a", "lenses", "skipped"), step("lens-b", "lenses", "skipped")])).toBe("skipped");
  });

  it("marks what still ran as not finished and what still waited as not reached once the review ended", () => {
    const view = pipeline({
      plan: ["lenses", "verify"],
      stages: {},
      steps: [step("lens-a", "lenses", "running"), step("lens-b", "lenses", "pending")],
      finished: true,
    });
    expect(view.find((stage) => stage.id === "lenses")).toMatchObject({ state: "failed", steps: [{ state: "failed", note: "did not finish" }, { state: "skipped", note: "not reached" }] });
    expect(view.find((stage) => stage.id === "verify")).toMatchObject({ state: "skipped", note: "not reached" });
  });
});

describe("describeContainers", () => {
  it("keeps only review container names, tells their roles, and reads each harness's output", async () => {
    await mkdir(join(dir, "operator-output"));
    await writeFile(join(dir, "operator-output", "leveret-0123456789ab.codex.log"), `${JSON.stringify({ type: "turn.started" })}\n`);
    const details = await describeContainers(undefined, [
      "leveret-0123456789ab", "leveret-0123456789ab-egress", "leveret-engine-aaaaaaaaaaaa", "leveret-serena-bbbbbbbbbbbb", "../../etc/passwd", "--format",
    ], join(dir, "operator-output"));
    // just after a rotation only the moved file exists: the harness and its output still show
    await writeFile(join(dir, "operator-output", "leveret-1111111111aa.claude.log.1"), `${JSON.stringify({ type: "system", subtype: "init" })}\n`);
    expect(await describeContainers(undefined, ["leveret-1111111111aa", "leveret-project-cccccccccccc"], join(dir, "operator-output"))).toEqual([
      { name: "leveret-1111111111aa", role: "harness", harness: "claude", state: "unknown", output: { format: "claude", entries: [{ kind: "status", text: "session started" }], subagents: { started: 0, finished: 0 } } },
      { name: "leveret-project-cccccccccccc", role: "project command", state: "unknown" },
    ]);
    expect(details).toEqual([
      { name: "leveret-0123456789ab", role: "harness", harness: "codex", state: "unknown", output: { format: "codex", entries: [{ kind: "status", text: "turn started" }], subagents: { started: 0, finished: 0 } } },
      { name: "leveret-0123456789ab-egress", role: "egress proxy", state: "unknown" },
      { name: "leveret-engine-aaaaaaaaaaaa", role: "engine", state: "unknown" },
      { name: "leveret-serena-bbbbbbbbbbbb", role: "code intelligence", state: "unknown" },
    ]);
  });
});

describe("the data contract's fixtures", () => {
  it.each(["review-details.json", "review-details-finished.json"])("%s holds what the App answers", async (name) => {
    const fixture = JSON.parse(await readFile(join(import.meta.dirname, "fixtures", name), "utf8")) as ReviewDetails;
    const states = ["pending", "running", "done", "failed", "skipped"];
    expect(Object.keys(fixture).sort()).toEqual(["action", "canCancel", "canRetry", "containers", "elapsedMs", "headSha", "id", "instance", "phases", "pr", "quota", "repo", "stages", "startedAt", "status", "totals"]);
    for (const stage of fixture.stages) {
      expect(STAGES).toContain(stage.id);
      expect(states).toContain(stage.state);
      for (const step of stage.steps) {
        expect(step.stage).toBe(stage.id);
        expect(states).toContain(step.state);
        for (const container of step.containers ?? []) expect(fixture.containers.map((item) => item.name)).toContain(container);
      }
    }
    // the fixture is what `pipeline` makes of its own stages and steps
    const plan = fixture.stages.map((stage) => stage.id).filter((id) => !["prepare", "analysis", "publish"].includes(id));
    const rebuilt = pipeline({ plan, stages: Object.fromEntries(fixture.stages.map(({ id, state, counts, note, startedAt, finishedAt }) => [id, { state, ...(counts ? { counts } : {}), ...(note ? { note } : {}), ...(startedAt ? { startedAt } : {}), ...(finishedAt ? { finishedAt } : {}) }])), steps: fixture.stages.flatMap((stage) => stage.steps), finished: fixture.status !== "running" && fixture.status !== "cancelling" });
    expect(rebuilt.map(({ id, state }) => [id, state])).toEqual(fixture.stages.map(({ id, state }) => [id, state]));
    // and its usage is what the shipped prices make of its sessions
    expect(rebuilt.map(({ id, totals }) => [id, totals])).toEqual(fixture.stages.map(({ id, totals }) => [id, totals]));
    expect(reviewUsage(rebuilt)).toEqual({ totals: fixture.totals, quota: fixture.quota });
    for (const container of fixture.containers) {
      for (const entry of container.output?.entries ?? []) {
        expect(["assistant", "thinking", "tool", "result", "subagent", "status", "text"]).toContain(entry.kind);
        if (entry.ref) expect(entry.ref).toMatch(ENTRY_REF);
      }
    }
  });
});

describe("analysisView", () => {
  it("makes a step of each engine and says what the filters dropped and which cards the host chose", () => {
    const scan = {
      findings: [], preExisting: 3, reminders: [{} as never], suppressed: [{ rule: "go/unchecked", count: 2, reason: "generated code" }],
      baseErrors: [{ engine: "semgrep", status: "error" as const, detail: "exit 2" }],
      engines: [
        { engine: "semgrep", status: "findings" as const, found: 5, kept: 2, selectedFiles: ["a.ts", "b.ts"], durationMs: 81 },
        { engine: "ruff", status: "not-applicable" as const, selectedFiles: [], durationMs: 1 },
        { engine: "gitleaks", status: "error" as const, detail: "exit 1", selectedFiles: ["a.ts"] },
      ],
    };
    const view = analysisView(scan, false, ["card-1"]);
    expect(view.steps).toEqual([
      { id: "engine-semgrep", stage: "analysis", label: "semgrep", state: "done", durationMs: 81, counts: { in: 5, out: 2 }, note: "findings · 2 files selected" },
      { id: "engine-ruff", stage: "analysis", label: "ruff", state: "skipped", durationMs: 1, counts: {}, note: "not-applicable" },
      { id: "engine-gitleaks", stage: "analysis", label: "gitleaks", state: "failed", counts: {}, note: "error · 1 file selected · exit 1" },
    ]);
    expect(view.details.map((detail) => detail.title)).toEqual(["Filters", "Caveat cards chosen"]);
    expect(view.details[0]!.items).toEqual([
      { name: "already at the base", counts: { out: 3 } },
      { name: "suppressed: go/unchecked", counts: { out: 2 }, note: "generated code" },
      { name: "reminders near the change", state: "kept", counts: { out: 1 } },
      { name: "base pass: semgrep", state: "failed", note: "error · exit 2" },
    ]);
    expect(analysisView(scan, true, []).steps[0]!.note).toBe("cached · findings · 2 files selected");
  });
});
