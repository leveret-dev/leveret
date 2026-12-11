import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { describeContainers, readTail, shortArgs, TAIL_BYTES, TAIL_LINES, transcript } from "../src/app/review-details.js";
import { localLauncher } from "../src/runner/harness.js";
import { observedLauncher, operatorOutputPath } from "../src/runner/operator-progress.js";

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
    const child = observedLauncher(localLauncher, path).spawn("sh", ["-c", 'cat >/dev/null; printf \'{"a":1}\\n\'; printf "warn\\n" >&2; printf "last"'], { cwd: dir, env: { PATH: process.env.PATH! } });
    child.stdin.end("the prompt");
    // the harness starts reading late: nothing it would have read is lost
    await sleep(200);
    const [stdout, stderr] = await Promise.all([drain(child.stdout), drain(child.stderr)]);
    expect(stdout).toBe('{"a":1}\nlast');
    expect(stderr).toBe("warn\n");
    const copied = (await readFile(path, "utf8")).split("\n").sort();
    expect(copied).toEqual(["", "last", "warn", '{"a":1}']);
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
      { kind: "result", text: "done" },
      { kind: "tool", text: 'leveret.leveret_submit_phase({"phase":"review"})' },
      { kind: "result", text: 'error: {"error":"Denied"}', error: true },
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

  it("keeps any other output as plain text, JSON included", () => {
    const out = transcript(undefined, ["proxy: denied example.com:443", '{"type":"assistant"}', "  "]);
    expect(out).toEqual({ format: "text", entries: [{ kind: "text", text: "proxy: denied example.com:443" }, { kind: "text", text: '{"type":"assistant"}' }] });
    expect(transcript("claude", ["{not json"]).entries).toEqual([{ kind: "text", text: "{not json" }]);
  });

  it("bounds each entry and the whole transcript, dropping the oldest", () => {
    const out = transcript(undefined, Array.from({ length: TAIL_LINES }, (_, i) => `${i} ${"x".repeat(5_000)}`));
    expect(out.entries.every((entry) => entry.text.length <= 1_000)).toBe(true);
    const bytes = out.entries.reduce((sum, entry) => sum + Buffer.byteLength(entry.text), 0);
    expect(bytes).toBeLessThanOrEqual(TAIL_BYTES);
    expect(out.entries.at(-1)!.text.startsWith(`${TAIL_LINES - 1} `)).toBe(true);
    expect(out.entries[0]!.text.startsWith("0 ")).toBe(false);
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
    const tail = (await readTail(path))!;
    expect(tail).toHaveLength(TAIL_LINES);
    expect(tail[0]).toBe("old 100");
    expect(tail.at(-1)).toBe("new 199");
    expect(await readTail(join(dir, "missing.log"))).toBeUndefined();
  });

  it("reads at most the end of a large file and drops the line it began inside", async () => {
    const path = join(dir, "big.log");
    // 3 MiB of 64 KiB lines: only about 16 fit the read
    await writeFile(path, Array.from({ length: 48 }, (_, i) => `${i}:${"y".repeat(64 << 10)}`).join("\n") + "\n");
    const tail = (await readTail(path))!;
    expect(tail.length).toBeLessThanOrEqual(16);
    expect(tail.at(-1)!.startsWith("47:")).toBe(true);
    expect(tail.every((line) => /^\d+:y+$/.test(line) && line.length > 64 << 10)).toBe(true);
  });
});

describe("describeContainers", () => {
  it("keeps only review container names, tells their roles, and reads each harness's output", async () => {
    await mkdir(join(dir, "operator-output"));
    await writeFile(join(dir, "operator-output", "leveret-0123456789ab.codex.log"), `${JSON.stringify({ type: "turn.started" })}\n`);
    const details = await describeContainers(undefined, [
      "leveret-0123456789ab", "leveret-0123456789ab-egress", "leveret-engine-aaaaaaaaaaaa", "leveret-serena-bbbbbbbbbbbb", "../../etc/passwd", "--format",
    ], join(dir, "operator-output"));
    expect(details).toEqual([
      { name: "leveret-0123456789ab", role: "harness", harness: "codex", state: "removed", output: { format: "codex", entries: [{ kind: "status", text: "turn started" }], subagents: { started: 0, finished: 0 } } },
      { name: "leveret-0123456789ab-egress", role: "egress proxy", state: "removed" },
      { name: "leveret-engine-aaaaaaaaaaaa", role: "engine", state: "removed" },
      { name: "leveret-serena-bbbbbbbbbbbb", role: "code intelligence", state: "removed" },
    ]);
  });
});
