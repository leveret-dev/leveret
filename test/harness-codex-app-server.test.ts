import { chmodSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { localLauncher, type HarnessEvent, type HarnessOpenOptions, type HarnessSession } from "../src/runner/harness.js";
import { observedLauncher } from "../src/runner/operator-progress.js";
import { codexArgs } from "../src/runner/harness-codex.js";
import { CodexAppServerHarness } from "../src/runner/harness-codex-app-server.js";

const dir = mkdtempSync(join(tmpdir(), "leveret-codex-app-server-test-"));
process.env.LEVERET_TEST_SENTINEL = "leak";
afterAll(() => { delete process.env.LEVERET_TEST_SENTINEL; });

const open: HarnessOpenOptions = {
  cwd: dir,
  home: "/home/leveret",
  model: "gpt-6-luna",
  effort: "low",
  mcp: { command: "/usr/bin/node", args: ["/opt/leveret/mcp-stdio.js"], env: { LEVERET_MCP_SOCKET: "/run/leveret/mcp.sock", LEVERET_MCP_TOKEN: "t" } },
  env: { PATH: "/usr/bin:/bin", CODEX_API_KEY: "k" },
};

interface Message { id?: number; method?: string; params?: Record<string, unknown> }
interface Rec { argv: string[]; env: Record<string, string>; cwd: string; pid: number; messages: Message[] }

let scripts = 0;
/**
 * A fake `codex app-server` (NDJSON JSON-RPC on stdio) that records its argv, env, cwd, pid and every message it gets,
 * one record per process (`records()`). `body` runs with `notify(method, params)`, `reply(id, result)`, `fail(id, message)`,
 * `complete(turn, status, error)` and `handlers` in scope; `handlers["turn/start"](m, turn)` plays each turn, after the
 * fake has answered with the turn's id (`turn`, `t-1`, `t-2`... per process); `handlers.beforeTurn(m)` runs before that answer.
 */
function fakeAppServer(body: string): { command: string; records: () => Rec[] } {
  const base = `codex-${++scripts}.mjs`;
  const command = join(dir, base);
  writeFileSync(command, `#!${process.execPath}
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";
const path = ${JSON.stringify(`${command}.`)} + process.pid + ".json";
const rec = { argv: process.argv.slice(2), env: process.env, cwd: process.cwd(), pid: process.pid, messages: [] };
const save = () => appendFileSync(path, JSON.stringify(rec) + "\\n");
save();
const send = (message) => process.stdout.write(JSON.stringify(message) + "\\n");
const reply = (id, result) => send({ id, result });
const fail = (id, message) => send({ id, error: { code: -32600, message } });
let thread = "th-1";
const notify = (method, params) => send({ method, params: { threadId: thread, ...params } });
const complete = (turn, status, error = null) => notify("turn/completed", { turn: { id: turn, items: [], status, error } });
let turns = 0;
const handlers = {
  initialize: (m) => reply(m.id, { userAgent: "fake" }),
  "thread/start": (m) => reply(m.id, { thread: { id: thread } }),
  "thread/resume": (m) => { thread = m.params.threadId; reply(m.id, { thread: { id: thread } }); },
  "turn/start": (m, turn) => complete(turn, "completed"),
  "turn/interrupt": (m) => { reply(m.id, {}); complete(m.params.turnId, "interrupted"); },
};
${body}
for await (const line of createInterface({ input: process.stdin })) {
  const m = JSON.parse(line);
  rec.messages.push(m);
  save();
  if (m.method === "turn/start") {
    const turn = "t-" + ++turns;
    handlers.beforeTurn?.(m);
    reply(m.id, { turn: { id: turn, items: [], status: "inProgress", error: null } });
    handlers["turn/start"](m, turn);
  } else if (m.method && handlers[m.method]) handlers[m.method](m);
}
`);
  chmodSync(command, 0o755);
  // each process appends its whole record on every message: its file's last line is the latest
  const records = () => readdirSync(dir).filter((name) => name.startsWith(`${base}.`) && name.endsWith(".json"))
    .map((file) => JSON.parse(readFileSync(join(dir, file), "utf8").trim().split("\n").at(-1)!) as Rec);
  return { command, records };
}

async function collect(events: AsyncIterable<HarnessEvent>): Promise<HarnessEvent[]> {
  const out: HarnessEvent[] = [];
  for await (const event of events) if (event.type !== "activity") out.push(event);
  return out;
}

const methods = (rec: Rec) => rec.messages.filter((m) => m.method).map((m) => m.method);
const sent = (rec: Rec, method: string) => rec.messages.filter((m) => m.method === method).map((m) => m.params);
const never = new AbortController().signal;
const UNREPORTED = { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0, unreported: true };
const isAlive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const gone = async (pid: number) => {
  for (let i = 0; i < 100 && isAlive(pid); i++) await new Promise((resolve) => setTimeout(resolve, 20));
  return !isAlive(pid);
};
const breakdown = (input: number, cached: number, output: number, reasoning = 1) => ({ totalTokens: input + output, inputTokens: input, cachedInputTokens: cached, cacheWriteInputTokens: 0, outputTokens: output, reasoningOutputTokens: reasoning });
const failedWith = (code: unknown, message = "stopped") => `handlers["turn/start"] = (m, turn) => {
  notify("error", { turnId: turn, willRetry: false, error: { message: ${JSON.stringify(message)}, codexErrorInfo: ${JSON.stringify(code)} } });
  complete(turn, "failed", { message: ${JSON.stringify(message)}, codexErrorInfo: ${JSON.stringify(code)} });
};`;
const sessions: HarnessSession[] = [];
afterAll(async () => { for (const session of sessions) await session.close(); });
const opened = async (harness: CodexAppServerHarness, options = open) => {
  const session = await harness.open(options);
  sessions.push(session);
  return session;
};

describe("CodexAppServerHarness", () => {
  it("starts codex app-server with codex exec's settings and environment, opens a thread in the cwd and sends the prompt as a turn", async () => {
    const fake = fakeAppServer("");
    const session = await opened(new CodexAppServerHarness(fake.command));
    expect(await collect(session.runTurn("review this", never))).toEqual([{ type: "terminal", status: "completed", usage: UNREPORTED }]);
    const [rec] = fake.records();
    const exec = codexArgs(open);
    expect(rec!.argv).toEqual(["app-server", "-c", 'model="gpt-6-luna"', ...exec.slice(exec.indexOf("-m") + 2, -1)]);
    expect(rec!.cwd).toBe(dir);
    expect(rec!.env).toEqual({ PATH: "/usr/bin:/bin", CODEX_API_KEY: "k", LEVERET_MCP_SOCKET: "/run/leveret/mcp.sock", LEVERET_MCP_TOKEN: "t", HOME: "/home/leveret", CODEX_HOME: "/home/leveret/.codex" });
    expect(methods(rec!)).toEqual(["initialize", "initialized", "thread/start", "turn/start"]);
    expect(sent(rec!, "thread/start")).toEqual([{ cwd: dir }]);
    expect(sent(rec!, "turn/start")).toEqual([{ threadId: "th-1", input: [{ type: "text", text: "review this", text_elements: [] }] }]);
  });

  it("uses the custom Responses provider and passes its credential only in the environment", async () => {
    const fake = fakeAppServer("");
    const options = { ...open, model: "vendor/custom-model", env: {
      PATH: open.env.PATH, LEVERET_CODEX_BASE_URL: "https://gateway.example/v1", LEVERET_CODEX_API_KEY: "test-provider-secret",
    } };
    const session = await opened(new CodexAppServerHarness(fake.command), options);
    expect(await collect(session.runTurn("review this", never))).toEqual([{ type: "terminal", status: "completed", usage: UNREPORTED }]);
    const [rec] = fake.records();
    expect(rec!.argv).toContain('model="vendor/custom-model"');
    expect(rec!.argv).toContain('model_provider="leveret"');
    expect(rec!.argv).toContain('model_providers.leveret={ name = "Leveret endpoint", base_url = "https://gateway.example/v1", wire_api = "responses", env_key = "LEVERET_CODEX_API_KEY" }');
    expect(rec!.argv.join(" ")).not.toContain("test-provider-secret");
    expect(rec!.env.LEVERET_CODEX_API_KEY).toBe("test-provider-secret");
    expect(rec!.argv).toContain('web_search="disabled"');
  });

  it("passes no model without one, so Codex uses its own default", async () => {
    const fake = fakeAppServer("");
    await collect((await opened(new CodexAppServerHarness(fake.command), { ...open, model: undefined })).runTurn("x", never));
    expect(fake.records()[0]!.argv.join(" ")).not.toContain("model=");
  });

  it("maps tool items, agent messages and the turn's own usage, with the context window and the largest prompt", async () => {
    const fake = fakeAppServer(`handlers["turn/start"] = (m, turn) => {
  const item = (method, item) => notify(method, { turnId: turn, item });
  notify("thread/tokenUsage/updated", { turnId: turn, tokenUsage: { total: ${JSON.stringify(breakdown(1500, 900, 70))}, last: ${JSON.stringify(breakdown(500, 300, 20))}, modelContextWindow: 400000 } });
  item("item/started", { id: "u", type: "userMessage", content: [] });
  item("item/completed", { id: "r", type: "reasoning", summary: ["**Reading**"], content: [] });
  item("item/started", { id: "m", type: "mcpToolCall", server: "leveret", tool: "leveret_scan", status: "inProgress", error: null });
  item("item/completed", { id: "m", type: "mcpToolCall", server: "leveret", tool: "leveret_scan", status: "completed", error: null });
  item("item/started", { id: "c", type: "commandExecution", command: "false", status: "inProgress" });
  item("item/completed", { id: "c", type: "commandExecution", command: "false", status: "failed" });
  item("item/completed", { id: "f", type: "fileChange", changes: [], status: "completed" });
  item("item/started", { id: "w", type: "webSearch", query: "q" });
  item("item/completed", { id: "w", type: "webSearch", query: "q" });
  item("item/started", { id: "s", type: "collabAgentToolCall", tool: "spawnAgent", status: "inProgress" });
  item("item/completed", { id: "s", type: "collabAgentToolCall", tool: "spawnAgent", status: "completed" });
  // as codex exec: a subagent's start is one spawn; messages to agents are no tool; an interrupted call failed
  item("item/started", { id: "g", type: "subAgentActivity", kind: "started", agentThreadId: "th-2", agentPath: "a", model: null, reasoningEffort: null });
  item("item/completed", { id: "g", type: "subAgentActivity", kind: "started", agentThreadId: "th-2", agentPath: "a", model: null, reasoningEffort: null });
  item("item/completed", { id: "n", type: "collabAgentToolCall", tool: "sendMessage", status: "completed" });
  item("item/completed", { id: "i", type: "collabAgentToolCall", tool: "wait", status: "interrupted" });
  item("item/completed", { id: "a", type: "agentMessage", text: "Done." });
  process.stdout.write("not json\\n");
  notify("thread/tokenUsage/updated", { turnId: turn, tokenUsage: { total: ${JSON.stringify(breakdown(2300, 1500, 100, 2))}, last: ${JSON.stringify(breakdown(800, 600, 30))}, modelContextWindow: 400000 } });
  complete(turn, "completed");
};`);
    const events = await collect((await opened(new CodexAppServerHarness(fake.command))).runTurn("x", never));
    expect(events).toEqual([
      { type: "thinking", text: "**Reading**" },
      { type: "tool", name: "leveret.leveret_scan", status: "started" },
      { type: "tool", name: "leveret.leveret_scan", status: "completed" },
      { type: "tool", name: "command_execution", status: "started" },
      { type: "tool", name: "command_execution", status: "failed" },
      { type: "tool", name: "file_change", status: "started" },
      { type: "tool", name: "file_change", status: "completed" },
      { type: "tool", name: "web_search", status: "started" },
      { type: "tool", name: "web_search", status: "completed" },
      { type: "tool", name: "collab_tool_call", status: "started" },
      { type: "tool", name: "collab_tool_call", status: "completed" },
      { type: "tool", name: "collab_tool_call", status: "started" },
      { type: "tool", name: "collab_tool_call", status: "completed" },
      { type: "tool", name: "collab_tool_call", status: "started" },
      { type: "tool", name: "collab_tool_call", status: "failed" },
      { type: "message", text: "Done." },
      // the turn's two calls: 500 + 800 input, of which 300 + 600 cached
      { type: "terminal", status: "completed", usage: { input: 400, cachedInput: 900, cacheWrite: 0, output: 50, reasoning: 2, contextWindow: 400000, peakContext: 800 } },
    ]);
  });

  it("reports a reasoning summary as thinking, and neither the user's own message nor a retry notice", async () => {
    const fake = fakeAppServer(`handlers["turn/start"] = (m, turn) => {
  notify("item/started", { turnId: turn, item: { id: "u", type: "userMessage", content: [] } });
  notify("error", { turnId: turn, willRetry: true, error: { message: "Reconnecting... 1/5", codexErrorInfo: { responseStreamDisconnected: { httpStatusCode: null } } } });
  notify("item/started", { turnId: turn, item: { id: "r", type: "reasoning", summary: [], content: [] } });
  notify("item/started", { turnId: turn, item: { id: "a", type: "agentMessage", text: "" } });
  notify("item/completed", { turnId: turn, item: { id: "r", type: "reasoning", summary: ["thinking"], content: [] } });
  complete(turn, "completed");
};`);
    // a message or reasoning only begun is no activity: as under codex exec, which reports neither until it ends
    const types: string[] = [];
    for await (const event of (await opened(new CodexAppServerHarness(fake.command))).runTurn("x", never)) types.push(event.type);
    expect(types).toEqual(["thinking", "terminal"]);
  });

  it("classifies limits, capacity and the cybersecurity filter by their codes, never by the message", async () => {
    const cases: Array<[unknown, Record<string, unknown>]> = [
      ["usageLimitExceeded", { rateLimited: "long" }],
      ["organizationSpendLimitExceeded", { rateLimited: "long" }],
      ["rateLimitExceeded", { rateLimited: "short" }],
      [{ responseTooManyFailedAttempts: { httpStatusCode: 429 } }, { rateLimited: "short" }],
      ["serverOverloaded", { rateLimited: "capacity" }],
      ["flexUnavailable", { rateLimited: "capacity" }],
      ["policyCapacityUnavailable", { rateLimited: "capacity" }],
      [{ httpConnectionFailed: { httpStatusCode: 529 } }, { rateLimited: "capacity" }],
      ["cyberPolicy", { filterBlocked: true }],
    ];
    for (const [code, expected] of cases) {
      const fake = fakeAppServer(failedWith(code, "rate limit exceeded? flagged for possible cybersecurity risk?"));
      const [terminal] = await collect((await opened(new CodexAppServerHarness(fake.command))).runTurn("x", never));
      expect(terminal, JSON.stringify(code)).toEqual({ type: "terminal", status: "failed", error: "rate limit exceeded? flagged for possible cybersecurity risk?", ...expected, usage: UNREPORTED, session: "th-1" });
    }
    const worded = fakeAppServer(failedWith("other", "HTTP 429 Too Many Requests: rate limit exceeded; flagged for possible cybersecurity risk"));
    const [terminal] = await collect((await opened(new CodexAppServerHarness(worded.command))).runTurn("x", never));
    expect(terminal).toMatchObject({ status: "failed", session: "th-1" });
    expect(terminal).not.toHaveProperty("rateLimited");
    expect(terminal).not.toHaveProperty("filterBlocked");
  });

  it("reports a turn stopped while Codex retries a limit as that limit, and one it retried through as completed", async () => {
    const retrying = (then: string) => fakeAppServer(`handlers["turn/start"] = (m, turn) => {
  notify("item/started", { turnId: turn, item: { id: "c", type: "commandExecution", command: "sleep", status: "inProgress" } });
  notify("error", { turnId: turn, willRetry: true, error: { message: "Reconnecting... 2/5", codexErrorInfo: { responseTooManyFailedAttempts: { httpStatusCode: 429 } } } });
  ${then}
};`);
    const stuck = retrying("");
    const abort = new AbortController();
    const events: HarnessEvent[] = [];
    for await (const event of (await opened(new CodexAppServerHarness(stuck.command, 100))).runTurn("x", abort.signal)) {
      events.push(event);
      if (event.type === "tool") abort.abort();
    }
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "failed", rateLimited: "short", session: "th-1" });
    expect(sent(stuck.records()[0]!, "turn/interrupt")).toEqual([{ threadId: "th-1", turnId: "t-1" }]);

    // a definitive code of the turn's own wins over a limit Codex retried before it
    const blocked = retrying(`complete(turn, "failed", { message: "flagged", codexErrorInfo: "cyberPolicy" });`);
    const [terminal] = await collect((await opened(new CodexAppServerHarness(blocked.command))).runTurn("x", never)).then((all) => all.slice(-1));
    expect(terminal).toMatchObject({ status: "failed", filterBlocked: true });
    expect(terminal).not.toHaveProperty("rateLimited");
    // a turn that went on after the retry was no longer stopped by it
    const recovered = retrying(`notify("item/started", { turnId: turn, item: { id: "a", type: "agentMessage", text: "" } });
  notify("item/completed", { turnId: turn, item: { id: "a", type: "agentMessage", text: "working" } });`);
    const stop = new AbortController();
    const after: HarnessEvent[] = [];
    for await (const event of (await opened(new CodexAppServerHarness(recovered.command, 100))).runTurn("x", stop.signal)) {
      after.push(event);
      if (event.type === "message") stop.abort();
    }
    expect(after.at(-1)).toEqual({ type: "terminal", status: "interrupted", usage: UNREPORTED, session: "th-1" });

    // the item Codex ends as it interrupts the turn is no sign that the model went on
    const finishing = retrying(`handlers["turn/interrupt"] = (i) => {
    reply(i.id, {});
    notify("item/completed", { turnId: turn, item: { id: "c", type: "commandExecution", command: "sleep", status: "completed" } });
    complete(turn, "interrupted");
  };`);
    const halt = new AbortController();
    let last: HarnessEvent | undefined;
    for await (const event of (await opened(new CodexAppServerHarness(finishing.command, 100))).runTurn("x", halt.signal)) {
      last = event;
      if (event.type === "tool" && event.status === "started") halt.abort();
    }
    expect(last).toMatchObject({ status: "failed", rateLimited: "short" });

    // a failed connection with an HTTP status of its own is no limit, whatever Codex retried before
    const serverError = retrying(`complete(turn, "failed", { message: "500", codexErrorInfo: { httpConnectionFailed: { httpStatusCode: 500 } } });`);
    expect((await collect((await opened(new CodexAppServerHarness(serverError.command))).runTurn("x", never))).at(-1)).not.toHaveProperty("rateLimited");

    // a turn Codex gave up on with no verdict of its own is the limit it kept retrying
    const gaveUp = retrying(`complete(turn, "failed", { message: "stream disconnected", codexErrorInfo: "other" });`);
    expect((await collect((await opened(new CodexAppServerHarness(gaveUp.command))).runTurn("x", never))).at(-1)).toMatchObject({ status: "failed", rateLimited: "short" });

    const through = retrying(`complete(turn, "completed");`);
    const session = await opened(new CodexAppServerHarness(through.command));
    expect((await collect(session.runTurn("x", never))).at(-1)).toEqual({ type: "terminal", status: "completed", usage: UNREPORTED });
    // nothing follows a completed turn up: its process ends with the session
    await session.close();
    expect(await gone(through.records()[0]!.pid)).toBe(true);
  });

  it("runs each turn of a session in the same process and thread, counting only each turn's own usage", async () => {
    const fake = fakeAppServer(`let total = 0;
const report = (turn, last) => notify("thread/tokenUsage/updated", { turnId: turn, tokenUsage: { total: { totalTokens: total, inputTokens: total, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }, last: { totalTokens: last, inputTokens: last, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }, modelContextWindow: null } });
handlers["turn/start"] = (m, turn) => {
  // from the second turn on, Codex first repeats the thread's totals as they stand
  if (turn !== "t-1") report(turn, 100);
  total += 100;
  notify("thread/tokenUsage/updated", { turnId: turn, tokenUsage: { total: { totalTokens: total, inputTokens: total, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }, last: { totalTokens: 100, inputTokens: 100, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }, modelContextWindow: null } });
  complete(turn, "completed");
};`);
    const session = await opened(new CodexAppServerHarness(fake.command));
    for (let i = 0; i < 3; i++) {
      expect((await collect(session.runTurn(`turn ${i}`, never))).at(-1)).toMatchObject({ status: "completed", usage: { input: 100, peakContext: 100 } });
    }
    const records = fake.records();
    expect(records).toHaveLength(1);
    expect(methods(records[0]!)).toEqual(["initialize", "initialized", "thread/start", "turn/start", "turn/start", "turn/start"]);
  });

  it("counts from the totals a resumed thread repeats under its earlier turn, not from that turn's last call", async () => {
    const usage = (turn: string, total: number) => `notify("thread/tokenUsage/updated", { turnId: ${JSON.stringify(turn)}, tokenUsage: { total: { totalTokens: ${total}, inputTokens: ${total}, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }, last: { totalTokens: 100, inputTokens: 100, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }, modelContextWindow: null } });`;
    // as Codex does: the earlier turn's totals come before its answer to turn/start
    const fake = fakeAppServer(`handlers.beforeTurn = () => { ${usage("t-earlier", 500)} };
handlers["turn/start"] = (m, turn) => setTimeout(() => { ${usage("t-1", 600)} complete(turn, "completed"); }, 20);`);
    expect((await collect((await opened(new CodexAppServerHarness(fake.command), { ...open, resume: "th-1" })).runTurn("x", never))).at(-1))
      .toMatchObject({ status: "completed", usage: { input: 100, peakContext: 100 } });
  });

  it("resumes the session's own thread in a new process after the one before it died, counting from the totals it replays", async () => {
    const usage = (turn: string, total: number) => `notify("thread/tokenUsage/updated", { turnId: ${JSON.stringify(turn)}, tokenUsage: { total: { totalTokens: ${total}, inputTokens: ${total}, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }, last: { totalTokens: 100, inputTokens: 100, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }, modelContextWindow: null } });`;
    const fake = fakeAppServer(`let resumed = false;
handlers["thread/resume"] = (m) => { resumed = true; thread = m.params.threadId; reply(m.id, { thread: { id: thread } }); };
handlers.beforeTurn = () => { if (resumed) ${usage("t-earlier", 50000)} };
handlers["turn/start"] = (m, turn) => {
  if (!resumed) { ${usage("t-1", 50000)} complete(turn, "completed"); setTimeout(() => process.exit(1), 20); }
  else setTimeout(() => { ${usage("t-1", 50100)} complete(turn, "completed"); }, 20);
};`);
    const session = await opened(new CodexAppServerHarness(fake.command));
    await collect(session.runTurn("first", never));
    expect(await gone(fake.records()[0]!.pid)).toBe(true);
    expect((await collect(session.runTurn("second", never))).at(-1)).toMatchObject({ status: "completed", usage: { input: 100, cachedInput: 0, output: 0 } });
    const resumed = fake.records().find((rec) => methods(rec).includes("thread/resume"))!;
    expect(sent(resumed, "thread/resume")).toEqual([{ threadId: "th-1" }]);
  });

  it("counts from totals replayed in the same read as the resume's answer, and leaves a repeat of them out of the peak", async () => {
    const report = (turn: string, total: number, last: number) => ({ method: "thread/tokenUsage/updated", params: { threadId: "th-1", turnId: turn, tokenUsage: { total: { totalTokens: total, inputTokens: total, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }, last: { totalTokens: last, inputTokens: last, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }, modelContextWindow: null } } });
    // the replay is written with the answer, so it arrives before the turn listens; the turn's first report repeats it
    const fake = fakeAppServer(`handlers["thread/resume"] = (m) => {
  thread = m.params.threadId;
  process.stdout.write(JSON.stringify({ id: m.id, result: { thread: { id: thread } } }) + "\\n" + JSON.stringify(${JSON.stringify(report("t-earlier", 500, 100))}) + "\\n");
};
handlers["turn/start"] = (m, turn) => {
  send({ ...${JSON.stringify(report("", 500, 100))}, params: { ...${JSON.stringify(report("", 500, 100).params)}, turnId: turn } });
  send({ ...${JSON.stringify(report("", 530, 30))}, params: { ...${JSON.stringify(report("", 530, 30).params)}, turnId: turn } });
  complete(turn, "completed");
};`);
    expect((await collect((await opened(new CodexAppServerHarness(fake.command), { ...open, resume: "th-1" })).runTurn("x", never))).at(-1))
      .toMatchObject({ status: "completed", usage: { input: 30, peakContext: 30 } });
  });

  it("keeps the turn's spend when a context-window error reports a full window with no counts", async () => {
    const fake = fakeAppServer(`handlers["turn/start"] = (m, turn) => {
  notify("thread/tokenUsage/updated", { turnId: turn, tokenUsage: { total: ${JSON.stringify(breakdown(1500, 900, 70))}, last: ${JSON.stringify(breakdown(500, 300, 20))}, modelContextWindow: 400000 } });
  notify("thread/tokenUsage/updated", { turnId: turn, tokenUsage: { total: { totalTokens: 400000, inputTokens: 0, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }, last: { totalTokens: 398430, inputTokens: 0, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 }, modelContextWindow: 400000 } });
  complete(turn, "failed", { message: "context window exceeded", codexErrorInfo: "contextWindowExceeded" });
};`);
    expect((await collect((await opened(new CodexAppServerHarness(fake.command))).runTurn("x", never))).at(-1))
      .toMatchObject({ status: "failed", usage: { input: 200, cachedInput: 300, output: 20 } });
  });

  it("leaves the prompt out of the operator's copy of the output", async () => {
    const fake = fakeAppServer(`handlers["thread/start"] = (m) => reply(m.id, { thread: { id: thread, preview: "an earlier prompt" } });
handlers["turn/start"] = (m, turn) => {
  notify("item/started", { turnId: turn, item: { id: "u", type: "userMessage", content: m.params.input } });
  notify("item/completed", { turnId: turn, item: { id: "u", type: "userMessage", content: m.params.input } });
  notify("item/completed", { turnId: turn, item: { id: "a", type: "agentMessage", text: "the answer" } });
  complete(turn, "completed");
};`);
    const log = join(dir, `operator-${scripts}.log`);
    await collect((await opened(new CodexAppServerHarness(fake.command, 100, observedLauncher(localLauncher, log)))).runTurn("the secret prompt", never));
    const copied = readFileSync(log, "utf8");
    expect(copied).toContain("the answer");
    expect(copied).not.toContain("the secret prompt");
    expect(copied).not.toContain("an earlier prompt");
  });

  it("does not take an earlier turn's stderr for the cause of a later turn's crash", async () => {
    const fake = fakeAppServer(`handlers["turn/start"] = (m, turn) => {
  if (turn === "t-1") { process.stderr.write("HTTP/1.1 429 Too Many Requests\\n"); complete(turn, "failed", { message: "limited", codexErrorInfo: "rateLimitExceeded" }); }
  else process.exit(1);
};`);
    const harness = new CodexAppServerHarness(fake.command);
    const first = await opened(harness);
    expect((await collect(first.runTurn("x", never))).at(-1)).toMatchObject({ rateLimited: "short" });
    await first.close();
    // the runner's backoff comes first, and with it the end of the earlier turn's stderr, a pipe of its own
    await new Promise((resolve) => setTimeout(resolve, 200));
    const crashed = (await collect((await opened(harness, { ...open, resume: "th-1" })).runTurn("go on", never))).at(-1);
    expect(crashed).toMatchObject({ status: "failed" });
    expect(crashed).not.toHaveProperty("rateLimited");
  });

  it("ends a turn only on its own completion: not on another thread's, nor on an earlier turn's", async () => {
    const fake = fakeAppServer(`handlers["turn/start"] = (m, turn) => setTimeout(() => {
  send({ method: "turn/completed", params: { threadId: "th-child", turn: { id: "c-1", items: [], status: "completed", error: null } } });
  complete("t-0", "completed");
  setTimeout(() => {
    notify("item/completed", { turnId: turn, item: { id: "a", type: "agentMessage", text: "still here" } });
    complete(turn, "completed");
  }, 50);
}, 50);`);
    expect(await collect((await opened(new CodexAppServerHarness(fake.command))).runTurn("x", never))).toEqual([
      { type: "message", text: "still here" },
      { type: "terminal", status: "completed", usage: UNREPORTED },
    ]);
  });

  it("reports a limit a crashed process gave only on its stderr", async () => {
    const fake = fakeAppServer(`handlers["turn/start"] = () => { process.stderr.write("HTTP/1.1 429 Too Many Requests\\n"); process.exit(1); };`);
    expect((await collect((await opened(new CodexAppServerHarness(fake.command))).runTurn("x", never))).at(-1)).toMatchObject({ status: "failed", rateLimited: "short", session: "th-1" });
  });

  it("sends the follow-up of a blocked session as a new turn in the same thread, in the process that ran it", async () => {
    const fake = fakeAppServer(`handlers["turn/start"] = (m, turn) => turn === "t-1"
  ? complete(turn, "failed", { message: "flagged", codexErrorInfo: "cyberPolicy" })
  : complete(turn, "completed");`);
    const harness = new CodexAppServerHarness(fake.command);
    const first = await opened(harness);
    expect((await collect(first.runTurn("review", never))).at(-1)).toMatchObject({ status: "failed", filterBlocked: true, session: "th-1" });
    await first.close();
    const [rec] = fake.records();
    expect(isAlive(rec!.pid)).toBe(true);

    const second = await opened(harness, { ...open, resume: "th-1" });
    expect((await collect(second.runTurn("skip it and go on", never))).at(-1)).toMatchObject({ status: "completed" });
    const records = fake.records();
    expect(records).toHaveLength(1);
    expect(methods(records[0]!)).toEqual(["initialize", "initialized", "thread/start", "turn/start", "turn/start"]);
    expect(sent(records[0]!, "turn/start").map((params) => params!.threadId)).toEqual(["th-1", "th-1"]);
    await second.close();
    expect(await gone(rec!.pid)).toBe(true);
  });

  it("resumes the saved thread in a new process once the one that ran it has crashed", async () => {
    const fake = fakeAppServer(`handlers["turn/start"] = (m, turn) => {
  if (m.params.input[0].text === "crash") { process.stderr.write("panicked"); process.exit(101); }
  complete(turn, "completed");
};`);
    const harness = new CodexAppServerHarness(fake.command);
    const first = await opened(harness);
    const [terminal] = await collect(first.runTurn("crash", never));
    expect(terminal).toMatchObject({ type: "terminal", status: "failed", session: "th-1" });
    expect((terminal as { error: string }).error).toContain("panicked");
    await first.close();

    const second = await opened(harness, { ...open, resume: "th-1" });
    expect((await collect(second.runTurn("go on", never))).at(-1)).toMatchObject({ status: "completed" });
    const records = fake.records();
    expect(records).toHaveLength(2);
    const resumed = records.find((rec) => methods(rec).includes("thread/resume"))!;
    expect(methods(resumed)).toEqual(["initialize", "initialized", "thread/resume", "turn/start"]);
    expect(sent(resumed, "thread/resume")).toEqual([{ threadId: "th-1" }]);
    expect(resumed.argv).toEqual(records.find((rec) => rec !== resumed)!.argv);
  });

  it("resumes in a new process, ending the waiting one, when the follow-up runs with other settings", async () => {
    const fake = fakeAppServer(failedWith("rateLimitExceeded"));
    const harness = new CodexAppServerHarness(fake.command);
    const first = await opened(harness);
    await collect(first.runTurn("x", never));
    await first.close();
    const [waiting] = fake.records();
    const other = { ...open, resume: "th-1", mcp: { ...open.mcp, env: { ...open.mcp.env, LEVERET_MCP_TOKEN: "u" } } };
    await collect((await opened(harness, other)).runTurn("x", never));
    expect(await gone(waiting!.pid)).toBe(true);
    const resumed = fake.records().find((rec) => rec.pid !== waiting!.pid)!;
    expect(methods(resumed)).toContain("thread/resume");
    expect(resumed.env.LEVERET_MCP_TOKEN).toBe("u");
  });

  it("ends a waiting process that no follow-up takes up", async () => {
    const fake = fakeAppServer(failedWith("rateLimitExceeded"));
    const session = await opened(new CodexAppServerHarness(fake.command, 100, undefined, 200));
    await collect(session.runTurn("x", never));
    await session.close();
    expect(await gone(fake.records()[0]!.pid)).toBe(true);
  });

  it("ends the process with a session that no limit or filter stopped, as the runner starts such a one anew", async () => {
    const plays = ["", failedWith("badRequest"), `handlers["turn/start"] = (m, turn) => complete(turn, "interrupted");`];
    for (const play of plays) {
      const fake = fakeAppServer(play);
      const session = await opened(new CodexAppServerHarness(fake.command));
      await collect(session.runTurn("x", never));
      await session.close();
      expect(await gone(fake.records()[0]!.pid), play).toBe(true);
    }
  });

  it("interrupts an aborted turn, and kills a process that does not end it", async () => {
    const hang = fakeAppServer(`process.on("SIGTERM", () => {});
handlers["turn/start"] = (m, turn) => notify("item/started", { turnId: turn, item: { id: "c", type: "commandExecution", command: "sleep", status: "inProgress" } });
handlers["turn/interrupt"] = (m) => reply(m.id, {});`);
    const abort = new AbortController();
    const events: HarnessEvent[] = [];
    for await (const event of (await opened(new CodexAppServerHarness(hang.command, 100))).runTurn("x", abort.signal)) {
      events.push(event);
      if (event.type === "tool") abort.abort();
    }
    expect(events).toEqual([
      { type: "tool", name: "command_execution", status: "started" },
      { type: "terminal", status: "interrupted", usage: UNREPORTED, session: "th-1" },
    ]);
    expect(await gone(hang.records()[0]!.pid)).toBe(true);
  });

  it("kills the process at once when Codex refuses to interrupt the turn", async () => {
    const fake = fakeAppServer(`handlers["turn/start"] = (m, turn) => notify("item/started", { turnId: turn, item: { id: "c", type: "commandExecution", command: "sleep", status: "inProgress" } });
handlers["turn/interrupt"] = (m) => fail(m.id, "no active turn to interrupt");`);
    const abort = new AbortController();
    const begun = Date.now();
    for await (const event of (await opened(new CodexAppServerHarness(fake.command, 60_000))).runTurn("x", abort.signal)) {
      if (event.type === "tool") abort.abort();
    }
    expect(Date.now() - begun).toBeLessThan(10_000);
    expect(await gone(fake.records()[0]!.pid)).toBe(true);
  });

  it("keeps the process of a turn that a limit ended just before Codex refused to interrupt it", async () => {
    const fake = fakeAppServer(`handlers["turn/start"] = (m, turn) => notify("item/started", { turnId: turn, item: { id: "c", type: "commandExecution", command: "sleep", status: "inProgress" } });
handlers["turn/interrupt"] = (m) => {
  complete(m.params.turnId, "failed", { message: "limited", codexErrorInfo: "rateLimitExceeded" });
  fail(m.id, "no active turn to interrupt");
};`);
    const abort = new AbortController();
    const session = await opened(new CodexAppServerHarness(fake.command, 100));
    let last: HarnessEvent | undefined;
    for await (const event of session.runTurn("x", abort.signal)) {
      last = event;
      if (event.type === "tool") abort.abort();
    }
    expect(last).toMatchObject({ status: "failed", rateLimited: "short" });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await session.close();
    expect(isAlive(fake.records()[0]!.pid)).toBe(true);
  });

  it("reports a turn Codex itself interrupted on abort as interrupted, with its thread", async () => {
    const fake = fakeAppServer(`handlers["turn/start"] = (m, turn) => notify("item/started", { turnId: turn, item: { id: "c", type: "commandExecution", command: "sleep", status: "inProgress" } });`);
    const abort = new AbortController();
    const events: HarnessEvent[] = [];
    for await (const event of (await opened(new CodexAppServerHarness(fake.command, 5_000))).runTurn("x", abort.signal)) {
      events.push(event);
      if (event.type === "tool") abort.abort();
    }
    expect(events.at(-1)).toEqual({ type: "terminal", status: "interrupted", usage: UNREPORTED, session: "th-1" });
  });

  it("kills the process when the session closes during a turn", async () => {
    const fake = fakeAppServer(`handlers["turn/start"] = (m, turn) => notify("item/started", { turnId: turn, item: { id: "c", type: "commandExecution", command: "sleep", status: "inProgress" } });
handlers["turn/interrupt"] = (m) => reply(m.id, {});`);
    const session = await opened(new CodexAppServerHarness(fake.command, 100));
    const events: HarnessEvent[] = [];
    for await (const event of session.runTurn("x", never)) {
      events.push(event);
      if (event.type === "tool") await session.close();
    }
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "interrupted" });
    expect(await gone(fake.records()[0]!.pid)).toBe(true);
  });

  it("kills the process when the consumer stops iterating early", async () => {
    const fake = fakeAppServer(`handlers["turn/start"] = (m, turn) => notify("item/started", { turnId: turn, item: { id: "c", type: "commandExecution", command: "sleep", status: "inProgress" } });`);
    for await (const event of (await opened(new CodexAppServerHarness(fake.command, 100))).runTurn("x", never)) {
      if (event.type === "tool") break;
    }
    expect(await gone(fake.records()[0]!.pid)).toBe(true);
  });

  it("starts a new process for the next turn after one whose thread did not start", async () => {
    const marker = join(dir, `refused-${scripts}`);
    const fake = fakeAppServer(`import { existsSync, writeFileSync } from "node:fs";
if (!existsSync(${JSON.stringify(marker)})) {
  writeFileSync(${JSON.stringify(marker)}, "");
  handlers["thread/start"] = (m) => fail(m.id, "required MCP servers failed to initialize");
}`);
    const session = await opened(new CodexAppServerHarness(fake.command));
    expect(await collect(session.runTurn("x", never))).toEqual([{ type: "terminal", status: "failed", error: expect.stringContaining("required MCP servers"), usage: UNREPORTED }]);
    expect((await collect(session.runTurn("x", never))).at(-1)).toEqual({ type: "terminal", status: "completed", usage: UNREPORTED });
    const records = fake.records();
    expect(records).toHaveLength(2);
    expect(await gone(records.find((rec) => !methods(rec).includes("turn/start"))!.pid)).toBe(true);
  });

  it("fails a turn whose thread does not resume before any event, and a missing binary", async () => {
    const refused = fakeAppServer(`handlers["thread/resume"] = (m) => { process.stderr.write("rollout missing on disk"); fail(m.id, "no rollout found for thread id th-9"); };`);
    expect(await collect((await opened(new CodexAppServerHarness(refused.command), { ...open, resume: "th-9" })).runTurn("x", never)))
      .toEqual([{ type: "terminal", status: "failed", error: expect.stringMatching(/no rollout found[^]*rollout missing on disk/), usage: UNREPORTED }]);
    expect(await collect((await opened(new CodexAppServerHarness(join(dir, "no-such-codex")))).runTurn("x", never)))
      .toEqual([expect.objectContaining({ type: "terminal", status: "failed", error: expect.stringContaining("ENOENT") })]);
  });
});
