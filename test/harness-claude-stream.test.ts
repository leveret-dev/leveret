import { chmodSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { localLauncher, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type ProcessLauncher } from "../src/runner/harness.js";
import { claudeArgs, claudeEnv } from "../src/runner/harness-claude.js";
import { ClaudeStreamHarness } from "../src/runner/harness-claude-stream.js";

const dir = mkdtempSync(join(tmpdir(), "leveret-claude-stream-test-"));

const open: HarnessOpenOptions = {
  cwd: dir,
  home: "/home/leveret",
  model: "claude-haiku-5-5",
  effort: "low",
  mcp: { command: "/usr/bin/node", args: ["/opt/leveret/mcp-stdio.js"], env: { LEVERET_MCP_SOCKET: "/run/leveret/mcp.sock", LEVERET_MCP_TOKEN: "t" } },
  env: { PATH: "/usr/bin:/bin", ANTHROPIC_API_KEY: "k" },
};

interface Rec { argv: string[]; env: Record<string, string>; cwd: string; pid: number; started: number; messages: Array<{ type: string; message: { role: string; content: string } }> }

let scripts = 0;
/**
 * A fake `claude --input-format stream-json` that records its argv, env, cwd, pid and every stdin message, one record per
 * process (`records()`, in the order they started), and plays each user message with `turn(text, n)` (`n` counts the process's messages), which
 * `body` may replace. `out(event)` writes an event; `result(modelUsage, more)` a result; the default turn names session
 * `s-1` and succeeds with the process's running totals (`totals`), as Claude Code counts `modelUsage` over the process.
 */
function fakeClaude(body = ""): { command: string; records: () => Rec[] } {
  const base = `claude-${++scripts}.mjs`;
  const command = join(dir, base);
  writeFileSync(command, `#!${process.execPath}
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";
const path = ${JSON.stringify(`${command}.`)} + process.pid + ".json";
const rec = { argv: process.argv.slice(2), env: process.env, cwd: process.cwd(), pid: process.pid, started: performance.timeOrigin, messages: [] };
const save = () => appendFileSync(path, JSON.stringify(rec) + "\\n");
save();
const out = (event) => process.stdout.write(JSON.stringify(event) + "\\n");
const resumed = process.argv.find((arg) => arg.startsWith("--resume="))?.slice(9);
const session = resumed ?? "s-1";
const totals = {
  opus: { inputTokens: resumed ? 1000 : 0, outputTokens: resumed ? 100 : 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, thinkingTokens: 0 },
  // a model the session's internal calls used once, before any turn: its counts never move
  haiku: { inputTokens: 5, outputTokens: 1, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
};
const call = (id, input, output) => {
  totals.opus.inputTokens += input;
  totals.opus.outputTokens += output;
  totals.opus.thinkingTokens += 1;
  // a cache read no streamed call reports (an internal call's): only the totals hold it
  totals.opus.cacheReadInputTokens += 7;
  out({ type: "assistant", message: { id, model: "opus", content: [{ type: "text", text: "on it" }], usage: { input_tokens: input, output_tokens: output } } });
};
const result = (more = {}) => out({ type: "result", subtype: "success", is_error: false, result: "ok", session_id: session, usage: {}, modelUsage: JSON.parse(JSON.stringify(totals)), ...more });
let message;
/** The turn's init, then, as --replay-user-messages has it, the echo of the message that started it. */
const init = () => {
  out({ type: "system", subtype: "init", session_id: session });
  if (process.argv.includes("--replay-user-messages")) out({ type: "user", message: message.message, session_id: session, parent_tool_use_id: null, uuid: message.uuid, isReplay: true });
};
let turn = (text, n) => { init(); call("m" + n, 10 * n, n); result(); };
${body}
let n = 0;
for await (const line of createInterface({ input: process.stdin })) {
  const m = JSON.parse(line);
  rec.messages.push(m);
  message = m;
  save();
  turn(m.message.content, ++n);
}
`);
  chmodSync(command, 0o755);
  // each process appends its whole record on every message: its file's last line is the latest
  const records = () => readdirSync(dir).filter((name) => name.startsWith(`${base}.`) && name.endsWith(".json"))
    .map((file) => JSON.parse(readFileSync(join(dir, file), "utf8").trim().split("\n").at(-1)!) as Rec)
    .sort((a, b) => a.started - b.started);
  return { command, records };
}

async function collect(events: AsyncIterable<HarnessEvent>): Promise<HarnessEvent[]> {
  const out: HarnessEvent[] = [];
  for await (const event of events) if (event.type !== "activity") out.push(event);
  return out;
}
const terminal = async (session: HarnessSession, prompt = "x", signal = never) => (await collect(session.runTurn(prompt, signal))).at(-1);

const never = new AbortController().signal;
const isAlive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const gone = async (pid: number) => {
  for (let i = 0; i < 100 && isAlive(pid); i++) await new Promise((resolve) => setTimeout(resolve, 20));
  return !isAlive(pid);
};
const limited = `turn = (text, n) => {
  if (text.endsWith("ignoring SIGTERM")) process.on("SIGTERM", () => {});
  init();
  call("m" + n, 10 * n, n);
  if (text === "limit" || text === "limit, then more") {
    process.stderr.write("HTTP/1.1 429 Too Many Requests\\n");
    if (text === "limit, then more") setTimeout(() => {
      // what the process writes after the turn's result, before any follow-up: an earlier turn's late output
      out({ type: "system", subtype: "init", session_id: session });
      out({ type: "rate_limit_event", rate_limit_info: { status: "rejected", rateLimitType: "seven_day" } });
      out({ type: "result", subtype: "error_during_execution", is_error: true, api_error_status: 429, session_id: session });
    }, 20);
    out({ type: "rate_limit_event", rate_limit_info: { status: "rejected", rateLimitType: "five_hour" } });
    result({ subtype: "error_during_execution", is_error: true, api_error_status: 429, errors: ["rate limited"] });
  } else if (text === "empty limit") {
    out({ type: "result", subtype: "error_during_execution", is_error: true, api_error_status: 429, session_id: session, modelUsage: {} });
  } else if (text === "bare limit") {
    out({ type: "result", subtype: "error_during_execution", is_error: true, api_error_status: 429, session_id: session });
  } else if (text === "limit, ignoring SIGTERM") {
    result({ subtype: "error_during_execution", is_error: true, api_error_status: 429 });
  } else if (text === "crash") process.exit(3);
  else result();
};`;
const sessions: HarnessSession[] = [];
afterAll(async () => { for (const session of sessions) await session.close(); });
const opened = async (harness: ClaudeStreamHarness, options = open) => {
  const session = await harness.open(options);
  sessions.push(session);
  return session;
};

describe("ClaudeStreamHarness", () => {
  it("starts claude with claude -p's flags and environment and stream-json input, and sends the prompt as a user message", async () => {
    const fake = fakeClaude();
    const session = await opened(new ClaudeStreamHarness(fake.command));
    const events = await collect(session.runTurn("review this", never));
    expect(events).toEqual([
      { type: "message", text: "on it" },
      { type: "terminal", status: "completed", session: "s-1", usage: {
        input: 15, cachedInput: 7, cacheWrite: 0, output: 2, reasoning: 1,
        models: [{ model: "opus", input: 10, cachedInput: 7, cacheWrite: 0, output: 1, reasoning: 1, peakContext: 10 }, { model: "haiku", input: 5, cachedInput: 0, cacheWrite: 0, output: 1 }],
        compactions: [],
      } },
    ]);
    const [rec] = fake.records();
    expect(rec!.argv).toEqual([...claudeArgs(open), "--input-format", "stream-json", "--replay-user-messages"]);
    expect(rec!.env).toEqual(claudeEnv(open));
    expect(rec!.cwd).toBe(dir);
    expect(rec!.messages).toEqual([{ type: "user", uuid: expect.any(String), message: { role: "user", content: "review this" } }]);
    await session.close();
    expect(await gone(rec!.pid)).toBe(true);
  });

  it("sends the follow-up of a rate-limited session as the next message of the process that ran it, counting only its own usage", async () => {
    const fake = fakeClaude(limited);
    const harness = new ClaudeStreamHarness(fake.command);
    const first = await opened(harness);
    expect(await terminal(first, "limit")).toMatchObject({ status: "failed", rateLimited: "long", session: "s-1", usage: { input: 15, output: 2 } });
    await first.close();
    const pid = fake.records()[0]!.pid;
    expect(isAlive(pid)).toBe(true);
    const second = await opened(harness, { ...open, resume: "s-1" });
    // modelUsage counts the process's both turns: the follow-up is its difference
    // a model whose counts did not move drops out, and thinking counts only the turn's own
    expect(await terminal(second, "go on")).toMatchObject({ status: "completed", session: "s-1", usage: { input: 20, cachedInput: 7, output: 2, reasoning: 1, models: [{ model: "opus", input: 20, cachedInput: 7, output: 2, reasoning: 1 }] } });
    const records = fake.records();
    expect(records).toHaveLength(1);
    expect(records[0]!.messages.map(({ message }) => message.content)).toEqual(["limit", "go on"]);
    await second.close();
    expect(await gone(pid)).toBe(true);
  });

  it("reads a follow-up from its own message on, not from what the process wrote after the turn before it", async () => {
    const fake = fakeClaude(limited);
    const harness = new ClaudeStreamHarness(fake.command);
    const first = await opened(harness);
    expect(await terminal(first, "limit, then more")).toMatchObject({ rateLimited: "long" });
    await first.close();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await terminal(await opened(harness, { ...open, resume: "s-1" }), "go on")).toMatchObject({ status: "completed", session: "s-1", usage: { input: 20, output: 2 } });
    expect(fake.records()).toHaveLength(1);
  });

  it("leaves the echo of the prompt out of the operator's copy of the output", async () => {
    let omit: ((line: string) => boolean) | undefined;
    const launcher: ProcessLauncher = { spawn: (command, args, options) => { omit = options.omit; return localLauncher.spawn(command, args, options); } };
    await terminal(await opened(new ClaudeStreamHarness(fakeClaude().command, 5_000, launcher)));
    expect(omit?.(JSON.stringify({ type: "user", message: { role: "user", content: "the prompt" }, uuid: "u", isReplay: true }))).toBe(true);
    expect(omit?.(JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t", content: "x" }] } }))).toBe(false);
    expect(omit?.(JSON.stringify({ type: "system", subtype: "init", session_id: "s-1" }))).toBe(false);
    expect(omit?.("not json")).toBe(false);
  });

  it("counts a turn by its calls after a result that gave no totals or empty ones, never from the totals before it", async () => {
    const fake = fakeClaude(limited);
    const harness = new ClaudeStreamHarness(fake.command);
    for (const [prompt, expected] of [["limit", { input: 15, output: 2 }], ["bare limit", { input: 20, output: 2 }], ["empty limit", { input: 30, output: 3 }], ["go on", { input: 40, output: 4 }]] as const) {
      const session = await opened(harness, prompt === "limit" ? open : { ...open, resume: "s-1" });
      expect(await terminal(session, prompt)).toMatchObject({ session: "s-1", usage: expected });
      await session.close();
    }
    expect(fake.records()).toHaveLength(1);
  });

  it("does not keep the process of a rate-limited turn that was aborted", async () => {
    const fake = fakeClaude(limited);
    const harness = new ClaudeStreamHarness(fake.command);
    const abort = new AbortController();
    const first = await opened(harness);
    let last: HarnessEvent | undefined;
    for await (const event of first.runTurn("limit, ignoring SIGTERM", abort.signal)) {
      if (event.type === "message") abort.abort();
      last = event;
    }
    expect(last).toMatchObject({ rateLimited: "short" });
    await first.close();
    expect(await terminal(await opened(harness, { ...open, resume: "s-1" }), "go on")).toMatchObject({ status: "completed" });
    expect(fake.records()).toHaveLength(2);
    process.kill(fake.records()[0]!.pid, "SIGKILL");
  });

  it("resumes the saved session in a new process once the one that ran it has crashed, counting that turn by its calls", async () => {
    const fake = fakeClaude(limited);
    const harness = new ClaudeStreamHarness(fake.command);
    const first = await opened(harness);
    expect(await terminal(first, "limit")).toMatchObject({ rateLimited: "long" });
    await first.close();
    const crashed = await terminal(await opened(harness, { ...open, resume: "s-1" }), "crash");
    expect(crashed).toMatchObject({ status: "failed", error: expect.stringContaining("code 3"), session: "s-1" });
    // the limit the turn before it wrote on stderr is not this crash's cause
    expect(crashed).not.toHaveProperty("rateLimited");
    const third = await opened(harness, { ...open, resume: "s-1" });
    // the resumed process's modelUsage holds the session's earlier runs: the calls count the turn
    expect(await terminal(third, "go on")).toMatchObject({ status: "completed", session: "s-1", usage: { input: 10, output: 1 } });
    const records = fake.records();
    expect(records.map(({ argv }) => argv.find((arg) => arg.startsWith("--resume")))).toEqual([undefined, "--resume=s-1"]);
  });

  it("starts a new process resuming the session when its process died while it waited", async () => {
    const fake = fakeClaude(limited);
    const harness = new ClaudeStreamHarness(fake.command);
    const first = await opened(harness);
    await terminal(first, "limit");
    await first.close();
    const [rec] = fake.records();
    process.kill(rec!.pid, "SIGKILL");
    expect(await gone(rec!.pid)).toBe(true);
    expect(await terminal(await opened(harness, { ...open, resume: "s-1" }), "go on")).toMatchObject({ status: "completed", session: "s-1" });
    expect(fake.records().at(-1)!.argv).toContain("--resume=s-1");
  });

  it("resumes in a new process, ending the waiting one, when the follow-up runs with other settings", async () => {
    const fake = fakeClaude(limited);
    const harness = new ClaudeStreamHarness(fake.command);
    const first = await opened(harness);
    await terminal(first, "limit");
    await first.close();
    const pid = fake.records()[0]!.pid;
    expect(await terminal(await opened(harness, { ...open, model: "claude-opus-5-5", resume: "s-1" }), "go on")).toMatchObject({ status: "completed" });
    expect(await gone(pid)).toBe(true);
    expect(fake.records().at(-1)!.argv).toEqual(expect.arrayContaining(["--model", "claude-opus-5-5", "--resume=s-1"]));
  });

  it("ends a waiting process that no follow-up takes up", async () => {
    const fake = fakeClaude(limited);
    const session = await opened(new ClaudeStreamHarness(fake.command, 5_000, undefined, 300));
    await terminal(session, "limit");
    await session.close();
    // it waits first
    expect(isAlive(fake.records()[0]!.pid)).toBe(true);
    expect(await gone(fake.records()[0]!.pid)).toBe(true);
  });

  it("ends the process of a session that failed for another reason", async () => {
    const fake = fakeClaude(`turn = () => { init(); result({ subtype: "error_max_turns", is_error: true }); };`);
    const session = await opened(new ClaudeStreamHarness(fake.command));
    expect(await terminal(session)).toMatchObject({ status: "failed", error: "error_max_turns" });
    await session.close();
    expect(await gone(fake.records()[0]!.pid)).toBe(true);
  });

  it("kills an aborted turn's process and reports it interrupted with the usage seen so far, also when the turn never began", async () => {
    const fake = fakeClaude(`turn = (text, n) => { init(); call("m" + n, 10, 1); process.on("SIGTERM", () => {}); };`);
    const abort = new AbortController();
    const session = await opened(new ClaudeStreamHarness(fake.command, 50));
    let last: HarnessEvent | undefined;
    for await (const event of session.runTurn("x", abort.signal)) {
      if (event.type === "message") abort.abort();
      last = event;
    }
    expect(last).toMatchObject({ type: "terminal", status: "interrupted", session: "s-1", usage: { input: 10, output: 1 } });
    expect(await gone(fake.records()[0]!.pid)).toBe(true);
    const aborted = new AbortController();
    aborted.abort();
    expect(await terminal(await opened(new ClaudeStreamHarness(fakeClaude().command)), "x", aborted.signal)).toMatchObject({ status: "interrupted" });
  });

  it("kills the process when the session closes during a turn, and when the consumer stops iterating early", async () => {
    const fake = fakeClaude(`turn = (text, n) => { init(); call("m" + n, 10, 1); };`);
    const session = await opened(new ClaudeStreamHarness(fake.command));
    const events = session.runTurn("x", never)[Symbol.asyncIterator]();
    expect((await events.next()).value).toMatchObject({ type: "message" });
    await session.close();
    expect(await gone(fake.records()[0]!.pid)).toBe(true);
    expect((await events.next()).value).toMatchObject({ type: "terminal", status: "interrupted" });

    const early = fakeClaude(`turn = (text, n) => { init(); call("m" + n, 10, 1); };`);
    for await (const event of (await opened(new ClaudeStreamHarness(early.command))).runTurn("x", never)) if (event.type === "message") break;
    expect(await gone(early.records()[0]!.pid)).toBe(true);
  });

  it("reports a missing binary as failed", async () => {
    expect(await terminal(await opened(new ClaudeStreamHarness(join(dir, "missing"))))).toMatchObject({ status: "failed", error: expect.stringContaining("ENOENT") });
  });
});
