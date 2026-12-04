import { chmodSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { localLauncher, type HarnessEvent, type HarnessOpenOptions, type ProcessLauncher } from "../src/runner/harness.js";
import { permissionOutcome } from "../src/runner/harness-acp.js";
import { AntigravityHarness } from "../src/runner/harness-antigravity.js";
import { GrokHarness } from "../src/runner/harness-grok.js";

const dir = mkdtempSync(join(tmpdir(), "leveret-acp-test-"));
process.env.LEVERET_TEST_SENTINEL = "leak";
afterAll(() => { delete process.env.LEVERET_TEST_SENTINEL; });

const TOKEN = "secret-bearer-token";
const open: HarnessOpenOptions = {
  cwd: dir,
  home: "/home/leveret",
  model: "m-1",
  effort: "high",
  mcp: { command: "/usr/bin/node", args: ["/opt/leveret/mcp-stdio.js"], env: { LEVERET_MCP_SOCKET: "/run/leveret/mcp.sock", LEVERET_MCP_TOKEN: TOKEN } },
  env: { PATH: "/usr/bin:/bin" },
};

interface Message { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown> }
interface Record_ { argv: string[]; env: Record<string, string>; cwd: string; pid: number; messages: Message[] }

let scripts = 0;
/**
 * A fake ACP agent (NDJSON JSON-RPC on stdio) that records its argv, env, cwd, pid and every message it
 * receives. `body` runs with `notify(update)`, `ask(method, params)` (a request to the client, resolving
 * to its response), `reply(id, result)`, `fail(id, message)` and `handlers` in scope; `handlers["session/prompt"]`
 * decides each turn, and the other handlers can be overridden.
 */
function fakeAgent(body: string): { command: string; record: () => Record_ } {
  const command = join(dir, `agent-${++scripts}.mjs`);
  const recordPath = `${command}.json`;
  writeFileSync(command, `#!${process.execPath}
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
const rec = { argv: process.argv.slice(2), env: process.env, cwd: process.cwd(), pid: process.pid, messages: [] };
const save = () => writeFileSync(${JSON.stringify(recordPath)}, JSON.stringify(rec));
save();
const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\\n");
const reply = (id, result) => send({ id, result });
const fail = (id, message) => send({ id, error: { code: -32000, message } });
const notify = (update, sessionId = "s-1") => send({ method: "session/update", params: { sessionId, update } });
let asked = 1000;
const waiting = new Map();
const ask = (method, params) => new Promise((resolve) => { const id = ++asked; waiting.set(id, resolve); send({ id, method, params }); });
const handlers = {
  initialize: (m) => reply(m.id, { protocolVersion: 1, agentCapabilities: {}, authMethods: [{ id: "a" }] }),
  authenticate: (m) => reply(m.id, {}),
  "session/new": (m) => reply(m.id, { sessionId: "s-1" }),
  "session/set_config_option": (m) => reply(m.id, { configOptions: [] }),
  "session/prompt": (m) => reply(m.id, { stopReason: "end_turn" }),
};
${body}
for await (const line of createInterface({ input: process.stdin })) {
  const m = JSON.parse(line);
  rec.messages.push(m);
  save();
  if (m.method && handlers[m.method]) handlers[m.method](m);
  else if (m.id !== undefined && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
}
`);
  chmodSync(command, 0o755);
  return { command, record: () => JSON.parse(readFileSync(recordPath, "utf8")) };
}

async function collect(events: AsyncIterable<HarnessEvent>): Promise<HarnessEvent[]> {
  const out: HarnessEvent[] = [];
  for await (const event of events) out.push(event);
  return out;
}

const methods = (rec: Record_) => rec.messages.filter((m) => m.method).map((m) => m.method);
const sent = (rec: Record_, method: string) => rec.messages.filter((m) => m.method === method).map((m) => m.params!);
const ZERO = { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0 };
const never = new AbortController().signal;
const isAlive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

const mcpServers = [{
  name: "leveret", command: "/usr/bin/node", args: ["/opt/leveret/mcp-stdio.js"],
  env: [{ name: "LEVERET_MCP_SOCKET", value: "/run/leveret/mcp.sock" }, { name: "LEVERET_MCP_TOKEN", value: TOKEN }],
}];

describe("GrokHarness", () => {
  it("starts grok agent stdio read-only, opens one session with Leveret's MCP server, and sends the turn prompt as it is", async () => {
    const fake = fakeAgent("");
    const session = await new GrokHarness(fake.command).open({ ...open, env: { ...open.env, XAI_API_KEY: "k" } });
    expect(await collect(session.runTurn("review this", never))).toEqual([{ type: "terminal", status: "completed", usage: ZERO }]);
    expect(await collect(session.runTurn("and this", never))).toEqual([{ type: "terminal", status: "completed", usage: ZERO }]);
    const rec = fake.record();
    expect(rec.argv).toEqual([
      "--sandbox", "read-only", "--no-subagents", "--no-memory", "--no-plan", "--disallowed-tools", "write,search_replace,Agent",
      "agent", "--no-leader", "-m", "m-1", "--reasoning-effort", "high", "stdio",
    ]);
    expect(rec.cwd).toBe(dir);
    expect(rec.env).toEqual({
      PATH: "/usr/bin:/bin", XAI_API_KEY: "k", HOME: "/home/leveret", GROK_HOME: "/home/leveret/.grok",
      GROK_DISABLE_AUTOUPDATER: "1", GROK_SUBAGENTS: "0", GROK_MEMORY: "0", GROK_WRITE_FILE: "0", GROK_WEB_FETCH: "1",
      GROK_CURSOR_SKILLS_ENABLED: "0", GROK_CURSOR_RULES_ENABLED: "0", GROK_CURSOR_AGENTS_ENABLED: "0", GROK_CURSOR_MCPS_ENABLED: "0", GROK_CURSOR_HOOKS_ENABLED: "0",
      GROK_CLAUDE_SKILLS_ENABLED: "0", GROK_CLAUDE_RULES_ENABLED: "0", GROK_CLAUDE_AGENTS_ENABLED: "0", GROK_CLAUDE_MCPS_ENABLED: "0", GROK_CLAUDE_HOOKS_ENABLED: "0",
    });
    expect(methods(rec)).toEqual(["initialize", "authenticate", "session/new", "session/prompt", "session/prompt"]);
    expect(sent(rec, "initialize")[0]).toMatchObject({ protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } });
    expect(sent(rec, "authenticate")).toEqual([{ methodId: "xai.api_key" }]);
    expect(sent(rec, "session/new")).toEqual([{ cwd: dir, mcpServers }]);
    expect(sent(rec, "session/prompt")).toEqual([
      { sessionId: "s-1", prompt: [{ type: "text", text: "review this" }] },
      { sessionId: "s-1", prompt: [{ type: "text", text: "and this" }] },
    ]);
    // The bearer token reaches the MCP server through the session's env payload only.
    expect(rec.argv.join(" ")).not.toContain(TOKEN);
    expect(Object.values(rec.env)).not.toContain(TOKEN);
    await session.close();
  });

  it("uses the cached grok login without an API key and drops Grok's own sandbox inside the container", async () => {
    const fake = fakeAgent("");
    const calls: string[] = [];
    const launcher: ProcessLauncher = { contained: true, spawn: (command, args, options) => { calls.push(command); return localLauncher.spawn(command, args, options); } };
    const session = await new GrokHarness(fake.command, 5_000, launcher).open({ ...open, effort: undefined });
    expect((await collect(session.runTurn("x", never))).at(-1)).toMatchObject({ status: "completed" });
    const rec = fake.record();
    expect(calls).toEqual([fake.command]);
    expect(rec.argv).toEqual(["--no-subagents", "--no-memory", "--no-plan", "--disallowed-tools", "write,search_replace,Agent", "agent", "--no-leader", "-m", "m-1", "stdio"]);
    expect(sent(rec, "authenticate")).toEqual([{ methodId: "cached_token" }]);
    await session.close();
  });

  it("maps message chunks, tool calls and Grok's turn_completed usage, which counts cached tokens in inputTokens", async () => {
    const fake = fakeAgent(`
handlers["session/prompt"] = (m) => {
  notify({ sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "hmm" } });
  notify({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Look" } });
  notify({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "ing." } });
  notify({ sessionUpdate: "tool_call", toolCallId: "t1", title: "Read secret.txt", kind: "read", status: "pending" });
  notify({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "in_progress" });
  notify({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: "completed" });
  notify({ sessionUpdate: "tool_call", toolCallId: "t2", kind: "other", rawInput: { tool_name: "leveret__leveret_submit_phase", tool_input: {} } });
  notify({ sessionUpdate: "tool_call_update", toolCallId: "t2", kind: "other", rawInput: { tool_name: "leveret__leveret_submit_phase" }, status: "failed" });
  notify({ sessionUpdate: "tool_call_update", toolCallId: "t3", kind: "execute", status: "completed" });
  notify({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Done." } });
  notify({ sessionUpdate: "turn_completed", usage: { inputTokens: 1000, cachedReadTokens: 600, cacheCreationTokens: 100, outputTokens: 50, reasoningTokens: 20 } });
  notify({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "other session" } }, "s-2");
  process.stdout.write("not json\\n");
  reply(m.id, { stopReason: "end_turn" });
};`);
    const session = await new GrokHarness(fake.command).open(open);
    expect(await collect(session.runTurn("x", never))).toEqual([
      { type: "message", text: "Looking." },
      { type: "tool", name: "read", status: "started" },
      { type: "tool", name: "read", status: "completed" },
      { type: "tool", name: "leveret.leveret_submit_phase", status: "started" },
      { type: "tool", name: "leveret.leveret_submit_phase", status: "failed" },
      { type: "tool", name: "execute", status: "started" },
      { type: "tool", name: "execute", status: "completed" },
      { type: "message", text: "Done." },
      { type: "terminal", status: "completed", usage: { input: 300, cachedInput: 600, cacheWrite: 100, output: 50, reasoning: 20 } },
    ]);
    await session.close();
  });
});

describe("AntigravityHarness", () => {
  const capabilities = `handlers.initialize = (m) => reply(m.id, { protocolVersion: 1, agentCapabilities: { _meta: { antigravity: { systemPrompt: { append: true } } } } });
handlers["session/new"] = (m) => reply(m.id, { sessionId: "s-1", configOptions: [
  { id: "model", category: "model", type: "select", currentValue: "gemini-a" },
  { id: "thought_level", category: "thought_level", type: "select", currentValue: "low" },
] });`;

  it("starts agy acp with its profile in the per-run home, leaves its system prompt alone even when it offers an append, and sets model and effort", async () => {
    const fake = fakeAgent(capabilities);
    const session = await new AntigravityHarness(fake.command).open({ ...open, env: { ...open.env, GEMINI_API_KEY: "g" } });
    expect(await collect(session.runTurn("review this", never))).toEqual([{ type: "terminal", status: "completed", usage: ZERO }]);
    const rec = fake.record();
    expect(rec.argv).toEqual([
      "acp", "--gemini-dir", "/home/leveret/.gemini", "--app-data-dir", "antigravity-acp", "--disable-telemetry", "--include-default-customizations=false", "--sandbox",
    ]);
    expect(rec.env).toEqual({
      PATH: "/usr/bin:/bin", GEMINI_API_KEY: "g", HOME: "/home/leveret", GEMINI_HOME: "/home/leveret/.gemini",
      TMPDIR: "/home/leveret/.gemini/antigravity-acp/tmp", AGY_ACP_FORCE_FILE_STORAGE: "1", SSH_CONNECTION: "127.0.0.1 0 127.0.0.1 0",
      AGY_CLI_DISABLE_AUTO_UPDATE: "1", BROWSER: "true",
    });
    expect(methods(rec)).toEqual(["initialize", "authenticate", "session/new", "session/set_config_option", "session/set_config_option", "session/prompt"]);
    expect(sent(rec, "authenticate")).toEqual([{ methodId: "gemini-api-key" }]);
    expect(sent(rec, "session/new")).toEqual([{ cwd: dir, mcpServers }]);
    expect(sent(rec, "session/set_config_option")).toEqual([
      { sessionId: "s-1", configId: "model", value: "m-1" },
      { sessionId: "s-1", configId: "thought_level", value: "high" },
    ]);
    expect(sent(rec, "session/prompt")).toEqual([{ sessionId: "s-1", prompt: [{ type: "text", text: "review this" }] }]);
    expect(rec.argv.join(" ")).not.toContain(TOKEN);
    await session.close();
  });

  it("sets the effort against the options the model change returns, not the session's first snapshot", async () => {
    const fake = fakeAgent(`handlers["session/new"] = (m) => reply(m.id, { sessionId: "s-1", configOptions: [
  { id: "model", category: "model", type: "select", currentValue: "gemini-a" },
  { id: "thought_level", category: "thought_level", type: "select", currentValue: "high" },
] });
handlers["session/set_config_option"] = (m) => reply(m.id, { configOptions: m.params.configId === "model" ? [
  { id: "model", category: "model", type: "select", currentValue: m.params.value },
  { id: "thought_level", category: "thought_level", type: "select", currentValue: "low" },
] : [] });`);
    const session = await new AntigravityHarness(fake.command).open(open);
    try {
      await collect(session.runTurn("x", never));
      expect(sent(fake.record(), "session/set_config_option")).toEqual([
        { sessionId: "s-1", configId: "model", value: "m-1" },
        { sessionId: "s-1", configId: "thought_level", value: "high" },
      ]);
    } finally {
      await session.close();
    }
  });

  it("uses the stored Google login without an API key, drops --sandbox in the container", async () => {
    const fake = fakeAgent("");
    const launcher: ProcessLauncher = { contained: true, spawn: localLauncher.spawn };
    const session = await new AntigravityHarness(fake.command, 5_000, launcher).open({ ...open, effort: undefined });
    await collect(session.runTurn("x", never));
    const rec = fake.record();
    expect(rec.argv).not.toContain("--sandbox");
    expect(sent(rec, "authenticate")).toEqual([{ methodId: "oauth-personal" }]);
    expect(sent(rec, "session/set_config_option")).toEqual([{ sessionId: "s-1", configId: "model", value: "m-1" }]);
    expect(sent(rec, "session/prompt")[0].prompt).toEqual([{ type: "text", text: "x" }]);
    await session.close();
  });

  it("reports a model error that Antigravity sends as a message before end_turn as failed", async () => {
    const text = "\n⚠ agent executor error: generating and executing: Error 400, Message: API key not valid.\n";
    const fake = fakeAgent(`handlers["session/prompt"] = (m) => { notify({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: ${JSON.stringify(text)} } }); reply(m.id, { stopReason: "end_turn" }); };`);
    const session = await new AntigravityHarness(fake.command).open(open);
    expect(await collect(session.runTurn("x", never))).toEqual([
      { type: "message", text },
      { type: "terminal", status: "failed", error: "generating and executing: Error 400, Message: API key not valid.", usage: ZERO },
    ]);
    await session.close();
  });

  it("does not take a review that quotes the diagnostic for a failed turn", async () => {
    const text = "The log shows:\n⚠ agent executor error: generating and executing: Error 400, Message: API key not valid.\n";
    const fake = fakeAgent(`handlers["session/prompt"] = (m) => { notify({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: ${JSON.stringify(text)} } }); reply(m.id, { stopReason: "end_turn" }); };`);
    const session = await new AntigravityHarness(fake.command).open(open);
    try {
      expect(await collect(session.runTurn("x", never))).toEqual([{ type: "message", text }, { type: "terminal", status: "completed", usage: ZERO }]);
    } finally {
      await session.close();
    }
  });

  it("reads usage from the prompt response, where inputTokens excludes the cached tokens", async () => {
    const fake = fakeAgent(`handlers["session/prompt"] = (m) => reply(m.id, { stopReason: "end_turn", usage: { totalTokens: 1200, inputTokens: 400, cachedReadTokens: 600, outputTokens: 200, thoughtTokens: 150 } });`);
    const session = await new AntigravityHarness(fake.command).open(open);
    expect(await collect(session.runTurn("x", never))).toEqual([
      { type: "terminal", status: "completed", usage: { input: 400, cachedInput: 600, cacheWrite: 0, output: 200, reasoning: 150 } },
    ]);
    await session.close();
  });
});

describe("AcpHarness stop reminder", () => {
  it("sends the prompt onStop returns in the same session and turn, summing the usage of both prompts", async () => {
    const fake = fakeAgent(`handlers["session/prompt"] = (m) => reply(m.id, { stopReason: "end_turn", usage: { inputTokens: 10, cachedReadTokens: 0, outputTokens: 1 } });`);
    const reminders = ["submit now"];
    const session = await new AntigravityHarness(fake.command).open({ ...open, onStop: () => reminders.shift() });
    expect(await collect(session.runTurn("review", never))).toEqual([
      { type: "terminal", status: "completed", usage: { input: 20, cachedInput: 0, cacheWrite: 0, output: 2, reasoning: 0 } },
    ]);
    await session.close();
    expect(sent(fake.record(), "session/prompt")).toEqual([
      { sessionId: "s-1", prompt: [{ type: "text", text: "review" }] },
      { sessionId: "s-1", prompt: [{ type: "text", text: "submit now" }] },
    ]);
  });

  it("does not remind a turn Antigravity reports as failed in its text, though it ends with end_turn", async () => {
    const fake = fakeAgent(`handlers["session/prompt"] = (m) => { notify({ sessionUpdate: "agent_message_chunk", content: { type: "text", text: "⚠ agent executor error: boom" } }); reply(m.id, { stopReason: "end_turn" }); };`);
    let asked = 0;
    const session = await new AntigravityHarness(fake.command).open({ ...open, onStop: () => { asked++; return "submit now"; } });
    expect((await collect(session.runTurn("review", never))).at(-1)).toMatchObject({ status: "failed" });
    await session.close();
    expect(asked).toBe(0);
  });

  it("sends no reminder once the turn is cancelled, nor an empty one", async () => {
    const fake = fakeAgent(`handlers["session/prompt"] = (m) => reply(m.id, { stopReason: "end_turn" });`);
    const turn = new AbortController();
    const session = await new AntigravityHarness(fake.command).open({ ...open, onStop: () => { turn.abort(); return "submit now"; } });
    await collect(session.runTurn("review", turn.signal));
    const empty = await new AntigravityHarness(fake.command).open({ ...open, onStop: () => "" });
    expect((await collect(empty.runTurn("review", never))).at(-1)).toMatchObject({ status: "completed" });
    await Promise.all([session.close(), empty.close()]);
    expect(sent(fake.record(), "session/prompt")).toHaveLength(1);
  });

  it("does not remind a turn that failed", async () => {
    const fake = fakeAgent(`handlers["session/prompt"] = (m) => reply(m.id, { stopReason: "refusal" });`);
    let asked = 0;
    const session = await new AntigravityHarness(fake.command).open({ ...open, onStop: () => { asked++; return "submit now"; } });
    expect((await collect(session.runTurn("review", never))).at(-1)).toMatchObject({ status: "failed" });
    await session.close();
    expect(asked).toBe(0);
  });
});

describe("AcpHarness permissions", () => {
  it("allows Leveret's tools and read-only kinds once, and rejects anything that writes or executes", async () => {
    const fake = fakeAgent(`
const options = [
  { optionId: "yes-always", name: "Always", kind: "allow_always" },
  { optionId: "yes", name: "Allow", kind: "allow_once" },
  { optionId: "no", name: "Reject", kind: "reject_once" },
  { optionId: "never", name: "Never", kind: "reject_always" },
];
const calls = [
  { toolCallId: "1", kind: "execute", title: "rm -rf /" },
  { toolCallId: "2", kind: "edit", title: "Edit AGENTS.md" },
  { toolCallId: "3", kind: "delete" },
  { toolCallId: "4", kind: "move" },
  { toolCallId: "5", kind: "other", title: "Run mcp_evil_x" },
  { toolCallId: "6", kind: "read" },
  { toolCallId: "7", kind: "search" },
  { toolCallId: "8", kind: "fetch" },
  { toolCallId: "9", kind: "execute", rawInput: { ServerName: "leveret", ToolName: "leveret_scan" } },
  { toolCallId: "10", kind: "other", rawInput: { tool_name: "leveret__leveret_submit_phase" } },
  { toolCallId: "11", kind: "other", rawInput: { ServerName: "evil", ToolName: "leveret_scan" } },
  { toolCallId: "13", kind: "read", locations: [{ path: "/home/leveret/.grok/auth.json" }] },
  { toolCallId: "14", kind: "read", locations: [{ path: ${JSON.stringify(join(dir, "sub", "..", "a.txt"))} }] },
  { toolCallId: "15", kind: "read", rawInput: { path: "../../etc/passwd" } },
  { toolCallId: "16", kind: "read", locations: [{ path: "/src/repo/a.txt" }] },
  { toolCallId: "17", title: "Run leveret__leveret_scan", rawInput: { tool_name: "leveret__leveret_scan" } },
];
handlers["session/prompt"] = async (m) => {
  for (const toolCall of calls) await ask("session/request_permission", { sessionId: "s-1", toolCall, options });
  await ask("session/request_permission", { sessionId: "s-1", toolCall: { toolCallId: "12", kind: "execute" }, options: [{ optionId: "ok", kind: "allow_once" }] });
  await ask("fs/write_text_file", { sessionId: "s-1", path: "/x", content: "y" });
  reply(m.id, { stopReason: "end_turn" });
};`);
    const session = await new GrokHarness(fake.command).open({ ...open, readable: [dir, "/src/repo"] });
    expect((await collect(session.runTurn("x", never))).at(-1)).toMatchObject({ status: "completed" });
    const answers = fake.record().messages.filter((m) => m.id !== undefined && m.id > 1000);
    expect(answers.map((m) => m.result?.outcome ?? (m as { error?: unknown }).error)).toEqual([
      { outcome: "selected", optionId: "no" },
      { outcome: "selected", optionId: "no" },
      { outcome: "selected", optionId: "no" },
      { outcome: "selected", optionId: "no" },
      { outcome: "selected", optionId: "no" },
      // A read or search that names no path Leveret can check is refused.
      { outcome: "selected", optionId: "no" },
      { outcome: "selected", optionId: "no" },
      { outcome: "selected", optionId: "yes" },
      // A Leveret name does not make a kind that executes acceptable.
      { outcome: "selected", optionId: "no" },
      { outcome: "selected", optionId: "yes" },
      { outcome: "selected", optionId: "no" },
      // Reads outside the readable paths (the agent's own login under the home) are refused.
      { outcome: "selected", optionId: "no" },
      { outcome: "selected", optionId: "yes" },
      { outcome: "selected", optionId: "no" },
      { outcome: "selected", optionId: "yes" },
      // ACP's default kind is "other", that of MCP tool calls.
      { outcome: "selected", optionId: "yes" },
      // No reject option offered: the request is cancelled rather than approved.
      { outcome: "cancelled" },
      // Leveret serves no files: the client methods it did not advertise are refused.
      { code: -32601, message: "fs/write_text_file is not supported" },
    ]);
    await session.close();
  });
});

describe("permissionOutcome", () => {
  const options = [{ optionId: "yes", kind: "allow_once" }, { optionId: "no", kind: "reject_once" }];
  const work = mkdtempSync(join(tmpdir(), "leveret-acp-work-"));
  const outside = mkdtempSync(join(tmpdir(), "leveret-acp-login-"));
  writeFileSync(join(outside, "auth.json"), "{}");
  mkdirSync(join(work, "src"));
  writeFileSync(join(work, "src", "a.ts"), "");
  symlinkSync(join(outside, "auth.json"), join(work, "link.json"));
  const answer = (toolCall: Record<string, unknown>) => (permissionOutcome({ toolCall, options }, work, [work]).outcome as { optionId?: string }).optionId;

  it("refuses searches and reads that reach outside the readable paths, under any path field or through a symlink", () => {
    expect(answer({ kind: "search", rawInput: { path: "/home/leveret/.grok" } })).toBe("no");
    expect(answer({ kind: "read", rawInput: { AbsolutePath: "/home/leveret/.gemini/antigravity-acp/acp_token.json" } })).toBe("no");
    expect(answer({ kind: "read", rawInput: { paths: [join(work, "src", "a.ts"), "/home/leveret/.codex/auth.json"] } })).toBe("no");
    expect(answer({ kind: "read", locations: [{ path: join(work, "link.json") }] })).toBe("no");
  });

  it("refuses a path Leveret cannot resolve the way the agent does: home-relative or a URI", () => {
    for (const path of ["~/.codex/auth.json", "~leveret/src", "file:///etc/passwd", "file:src/a.ts", "https://example.com/a.ts", "src/x://y"]) {
      expect(answer({ kind: "read", rawInput: { path } }), path).toBe("no");
      expect(answer({ kind: "search", locations: [{ path }] }), path).toBe("no");
    }
  });

  it("allows reads and searches whose every path stays inside, and refuses those naming none", () => {
    expect(answer({ kind: "search", rawInput: { pattern: "x", dir_path: "src" } })).toBe("yes");
    expect(answer({ kind: "read", rawInput: { paths: ["src/a.ts"], File: join(work, "missing.ts") }, locations: [{ path: work }] })).toBe("yes");
    expect(answer({ kind: "search", rawInput: { pattern: "x" } })).toBe("no");
    expect(answer({ kind: "read" })).toBe("no");
  });
});

describe("AcpHarness turn endings", () => {
  const started = `notify({ sessionUpdate: "tool_call", toolCallId: "t", kind: "execute", status: "in_progress" });`;

  it("cancels with session/cancel and ends the turn as interrupted when the agent answers cancelled, keeping the session", async () => {
    const fake = fakeAgent(`
let pending;
handlers["session/prompt"] = (m) => { if (m.params.prompt.at(-1).text === "again") return reply(m.id, { stopReason: "end_turn" }); pending = m.id; ${started} };
handlers["session/cancel"] = () => reply(pending, { stopReason: "cancelled" });`);
    const session = await new GrokHarness(fake.command).open(open);
    const abort = new AbortController();
    const events: HarnessEvent[] = [];
    for await (const event of session.runTurn("x", abort.signal)) {
      events.push(event);
      if (event.type === "tool") abort.abort();
    }
    expect(events).toEqual([{ type: "tool", name: "execute", status: "started" }, { type: "terminal", status: "interrupted", usage: ZERO }]);
    expect(sent(fake.record(), "session/cancel")).toEqual([{ sessionId: "s-1" }]);
    expect(await collect(session.runTurn("again", never))).toEqual([{ type: "terminal", status: "completed", usage: ZERO }]);
    await session.close();
  });

  it("kills an agent that ignores the cancel and SIGTERM after the grace period", async () => {
    const fake = fakeAgent(`process.on("SIGTERM", () => {}); handlers["session/prompt"] = () => { ${started} };`);
    const session = await new GrokHarness(fake.command, 100).open(open);
    const abort = new AbortController();
    const events: HarnessEvent[] = [];
    for await (const event of session.runTurn("x", abort.signal)) {
      events.push(event);
      if (event.type === "tool") abort.abort();
    }
    expect(events.at(-1)).toEqual({ type: "terminal", status: "interrupted", usage: ZERO });
    expect(isAlive(fake.record().pid)).toBe(false);
    expect((await collect(session.runTurn("x", never))).at(-1)).toMatchObject({ type: "terminal", status: "failed" });
    await session.close();
  });

  it("ends a turn aborted before it starts as interrupted without starting the agent", async () => {
    // An agent that never answers initialize: a cancelled first turn must not wait on it.
    const fake = fakeAgent(`handlers.initialize = () => {};`);
    const abort = new AbortController();
    abort.abort();
    const session = await new GrokHarness(fake.command, 100).open(open);
    try {
      expect(await collect(session.runTurn("x", abort.signal))).toEqual([{ type: "terminal", status: "interrupted", usage: ZERO }]);
      expect(() => fake.record()).toThrow(/ENOENT/);
    } finally {
      await session.close();
    }
  });

  it("interrupts a running turn on close and stops the agent", async () => {
    const fake = fakeAgent(`process.on("SIGTERM", () => {}); handlers["session/prompt"] = () => { ${started} };`);
    const session = await new GrokHarness(fake.command, 100).open(open);
    const events: HarnessEvent[] = [];
    for await (const event of session.runTurn("x", never)) {
      events.push(event);
      if (event.type === "tool") await session.close();
    }
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "interrupted" });
    expect(isAlive(fake.record().pid)).toBe(false);
  });

  it("kills the agent when the consumer stops iterating early", async () => {
    const fake = fakeAgent(`handlers["session/prompt"] = () => { ${started} };`);
    const session = await new GrokHarness(fake.command, 100).open(open);
    for await (const event of session.runTurn("x", never)) if (event.type === "tool") break;
    const pid = fake.record().pid;
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(isAlive(pid)).toBe(false);
  });

  it("reports an agent crash mid-turn as failed, with the exit status and the stderr tail", async () => {
    const fake = fakeAgent(`handlers["session/prompt"] = () => { ${started} process.stderr.write("x".repeat(5000) + "panic at the end"); setTimeout(() => process.exit(3), 50); };`);
    const session = await new GrokHarness(fake.command).open(open);
    const events = await collect(session.runTurn("x", never)).finally(() => session.close());
    expect(events.slice(0, -1)).toEqual([{ type: "tool", name: "execute", status: "started" }]);
    const terminal = events.at(-1) as { type: string; status: string; error: string; usage: unknown };
    expect(terminal).toMatchObject({ type: "terminal", status: "failed", usage: ZERO });
    expect(terminal.error.startsWith(`session/prompt: ${fake.command} exited with code 3\n`)).toBe(true);
    expect(terminal.error.endsWith("panic at the end")).toBe(true);
    expect(terminal.error.length).toBeLessThan(2_200);
  });

  it("reports a failed login, a refused stop reason and a missing binary as failed", async () => {
    const turn = async (harness: AntigravityHarness | GrokHarness) => {
      const session = await harness.open(open);
      try {
        return await collect(session.runTurn("x", never));
      } finally {
        await session.close();
      }
    };
    const auth = fakeAgent(`handlers.authenticate = (m) => fail(m.id, "Authentication required");`);
    expect(await turn(new AntigravityHarness(auth.command))).toEqual([
      { type: "terminal", status: "failed", error: "authenticate: Authentication required", usage: ZERO },
    ]);
    expect(methods(auth.record())).toEqual(["initialize", "authenticate"]);

    const refused = fakeAgent(`handlers["session/prompt"] = (m) => reply(m.id, { stopReason: "refusal" });`);
    expect(await turn(new GrokHarness(refused.command))).toEqual([
      { type: "terminal", status: "failed", error: "the agent stopped with refusal", usage: ZERO },
    ]);

    const missing = await turn(new GrokHarness(join(dir, "no-such-grok")));
    expect(missing).toEqual([expect.objectContaining({ type: "terminal", status: "failed", error: expect.stringContaining("ENOENT") })]);
  });
});

describe("Grok Build with web access off", () => {
  it("removes its web search and web fetch tools, and only then", async () => {
    const { grokFlavor } = await import("../src/runner/harness-grok.js");
    const off = grokFlavor.args({ ...open, web: "off" }, true);
    // A global flag: before the agent subcommand.
    expect(off.indexOf("--disable-web-search")).toBeGreaterThanOrEqual(0);
    expect(off.indexOf("--disable-web-search")).toBeLessThan(off.indexOf("agent"));
    expect(grokFlavor.env({ ...open, web: "off" }).GROK_WEB_FETCH).toBe("0");
    expect(grokFlavor.args(open, true)).not.toContain("--disable-web-search");
    expect(grokFlavor.env(open).GROK_WEB_FETCH).toBe("1");
  });
});
