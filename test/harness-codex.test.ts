import { spawn } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { localLauncher, STOP_HOOK, type HarnessEvent, type HarnessOpenOptions, type ProcessLauncher } from "../src/runner/harness.js";
import { CodexHarness, refreshCodexLogin } from "../src/runner/harness-codex.js";

const dir = mkdtempSync(join(tmpdir(), "leveret-codex-test-"));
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

let scripts = 0;
/** A fake `codex` that records its argv, env, cwd, pid and stdin, then runs `body` (JS with `out(event)` and `rec` in scope). */
function fakeCodex(body: string): { command: string; record: () => { argv: string[]; env: Record<string, string>; cwd: string; pid: number; stdin: string } } {
  const command = join(dir, `codex-${++scripts}.mjs`);
  const recordPath = `${command}.json`;
  writeFileSync(command, `#!${process.execPath}
import { writeFileSync } from "node:fs";
const out = (event) => process.stdout.write(JSON.stringify(event) + "\\n");
let stdin = "";
for await (const chunk of process.stdin) stdin += chunk;
const rec = { argv: process.argv.slice(2), env: process.env, cwd: process.cwd(), pid: process.pid, stdin };
writeFileSync(${JSON.stringify(recordPath)}, JSON.stringify(rec));
${body}
`);
  chmodSync(command, 0o755);
  return { command, record: () => JSON.parse(readFileSync(recordPath, "utf8")) };
}

async function collect(events: AsyncIterable<HarnessEvent>): Promise<HarnessEvent[]> {
  const out: HarnessEvent[] = [];
  for await (const event of events) if (event.type !== "activity") out.push(event);
  return out;
}

const usage = { input_tokens: 1000, cached_input_tokens: 600, cache_write_input_tokens: 100, output_tokens: 50, reasoning_output_tokens: 20 };

describe("CodexHarness", () => {
  it("runs codex exec with the isolation flags, the MCP server, the prompt on stdin and only the given environment", async () => {
    const fake = fakeCodex(`out({ type: "turn.completed", usage: ${JSON.stringify(usage)} });`);
    const events = await collect((await new CodexHarness(fake.command).open(open)).runTurn("review this", new AbortController().signal));
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "completed" });
    const rec = fake.record();
    expect(rec.argv).toEqual([
      "exec", "--json", "--skip-git-repo-check", "--ignore-rules",
      "-C", dir,
      "-m", "gpt-6-luna",
      "-c", 'model_reasoning_effort="low"',
      "-c", 'model_reasoning_summary="detailed"',
      "-c", 'sandbox_mode="danger-full-access"',
      "-c", 'approval_policy="never"',
      "-c", "project_root_markers=[]",
      "-c", "project_doc_max_bytes=1048576",
      "-c", 'history.persistence="none"',
      "-c", "skills.bundled.enabled=false",
      "--disable", "hooks", "--disable", "plugins", "--disable", "apps", "--disable", "memories",
      "-c", 'mcp_servers.leveret={ command = "/usr/bin/node", args = ["/opt/leveret/mcp-stdio.js"], env_vars = ["LEVERET_MCP_SOCKET", "LEVERET_MCP_TOKEN"], required = true, startup_timeout_sec = 60, tool_timeout_sec = 3600, default_tools_approval_mode = "approve" }',
      "-",
    ]);
    expect(rec.stdin).toBe("review this");
    expect(rec.cwd).toBe(dir);
    expect(rec.env).toEqual({ PATH: "/usr/bin:/bin", CODEX_API_KEY: "k", LEVERET_MCP_SOCKET: "/run/leveret/mcp.sock", LEVERET_MCP_TOKEN: "t", HOME: "/home/leveret", CODEX_HOME: "/home/leveret/.codex" });
    expect(rec.argv.join(" ")).not.toContain('"t"');
  });

  it("runs an explicit model on an unauthenticated custom Responses endpoint", async () => {
    const fake = fakeCodex(`out({ type: "turn.completed", usage: ${JSON.stringify(usage)} });`);
    const custom = { ...open, model: "vendor/custom-model", env: { LEVERET_CODEX_BASE_URL: "http://gateway.example:8000/v1" } };
    const harness = new CodexHarness(fake.command);
    const { codexArgs } = await import("../src/runner/harness-codex.js");
    expect(() => codexArgs({ ...custom, model: undefined })).toThrow("requires an explicit Codex model");
    const events = await collect((await harness.open(custom)).runTurn("review this", new AbortController().signal));
    expect(events.at(-1)).toMatchObject({ status: "completed" });
    expect(fake.record().argv).toEqual(expect.arrayContaining([
      "-m", "vendor/custom-model", 'model_provider="leveret"',
      'model_providers.leveret={ name = "Leveret endpoint", base_url = "http://gateway.example:8000/v1", wire_api = "responses" }',
    ]));
  });

  it("names the thread a rate limit stopped, and resumes it with the same arguments before the prompt", async () => {
    const limited = fakeCodex(`out({ type: "thread.started", thread_id: "th-1" }); out({ type: "turn.failed", error: { message: "Selected model is at capacity. Please try a different model." } });`);
    const events = await collect((await new CodexHarness(limited.command).open(open)).runTurn("x", new AbortController().signal));
    expect(events.at(-1)).toMatchObject({ status: "failed", rateLimited: "capacity", session: "th-1" });
    const { codexArgs } = await import("../src/runner/harness-codex.js");
    const args = codexArgs(open);
    expect(codexArgs({ ...open, resume: "th-1" })).toEqual([...args.slice(0, -1), "resume", "th-1", "-"]);
  });

  it("passes no -m without a model, so Codex uses its own default", async () => {
    const { codexArgs } = await import("../src/runner/harness-codex.js");
    expect(codexArgs({ ...open, model: undefined })).not.toContain("-m");
    expect(codexArgs(open)).toContain("-m");
  });

  it("turns hooks on, with no trust bypass, only when a reminder is set", async () => {
    const { codexArgs, codexEnv } = await import("../src/runner/harness-codex.js");
    const reminder = { flag: "/run/leveret/p1.sock.submitted", prompt: "call the submission tool" };
    const args = codexArgs({ ...open, reminder }).join(" ");
    expect(args).not.toContain("--disable hooks");
    expect(args).not.toContain("hook-trust");
    expect(args).not.toContain("--ignore-user-config");
    expect(codexEnv({ ...open, reminder })).toMatchObject({ LEVERET_SUBMITTED_FLAG: reminder.flag, LEVERET_STOP_REMINDER: JSON.stringify({ decision: "block", reason: reminder.prompt }) });
    expect(codexArgs(open).join(" ")).toContain("--disable hooks");
  });

  it("writes Leveret's Stop hook into hooks.json and trusts exactly that handler in config.toml", async () => {
    const { codexUserConfig } = await import("../src/runner/harness-codex.js");
    const { hooksJson, configToml } = codexUserConfig("/home/leveret/.codex");
    expect(JSON.parse(hooksJson)).toEqual({ hooks: { Stop: [{ hooks: [{ type: "command", command: STOP_HOOK, timeout: 30 }] }] } });
    // Checked against Codex 0.174's own hooks/list ("trustStatus":"trusted"); update both when STOP_HOOK changes.
    expect(configToml).toContain('trusted_hash = "sha256:660cb7872da729aaa9de0d9342d68cd5329820be400e13a21ae9ab34d2f1224b"');
    expect(configToml).toMatch(/^\[hooks\.state\."\/home\/leveret\/\.codex\/hooks\.json:stop:0:0"\]\ntrusted_hash = "sha256:[0-9a-f]{64}"\n$/);
  });

  it("sends effort off as Codex's none", async () => {
    const fake = fakeCodex(`out({ type: "turn.completed", usage: ${JSON.stringify(usage)} });`);
    await collect((await new CodexHarness(fake.command).open({ ...open, effort: "off" })).runTurn("x", new AbortController().signal));
    expect(fake.record().argv).toContain('model_reasoning_effort="none"');
  });

  it("leaves the reasoning effort unset when none is given", async () => {
    const fake = fakeCodex(`out({ type: "turn.completed", usage: ${JSON.stringify(usage)} });`);
    await collect((await new CodexHarness(fake.command).open({ ...open, effort: undefined })).runTurn("x", new AbortController().signal));
    expect(fake.record().argv.some((arg) => arg.startsWith("model_reasoning_effort"))).toBe(false);
  });

  it("reports reasoning as activity, but none of Codex's own notices", async () => {
    const fake = fakeCodex(`
out({ type: "thread.started", thread_id: "th" });
out({ type: "error", message: "Reconnecting... 1/5" });
out({ type: "item.completed", item: { id: "e", type: "error", message: "non-fatal" } });
out({ type: "item.completed", item: { id: "r", type: "reasoning", text: "thinking" } });`);
    const types: string[] = [];
    for await (const event of (await new CodexHarness(fake.command).open(open)).runTurn("x", new AbortController().signal)) types.push(event.type);
    expect(types).toEqual(["activity", "terminal"]);
  });

  it("maps tool items, agent messages and usage, excluding cached and cache-write tokens from input", async () => {
    const fake = fakeCodex(`
out({ type: "thread.started", thread_id: "th" });
out({ type: "turn.started" });
out({ type: "item.completed", item: { id: "r", type: "reasoning", text: "thinking" } });
out({ type: "item.started", item: { id: "m", type: "mcp_tool_call", server: "leveret", tool: "leveret_scan", arguments: {}, result: null, error: null, status: "in_progress" } });
out({ type: "item.completed", item: { id: "m", type: "mcp_tool_call", server: "leveret", tool: "leveret_scan", arguments: {}, result: { content: [] }, error: null, status: "completed" } });
out({ type: "item.started", item: { id: "c", type: "command_execution", command: "false", aggregated_output: "", exit_code: null, status: "in_progress" } });
out({ type: "item.updated", item: { id: "c", type: "command_execution", command: "false", aggregated_output: "x", exit_code: null, status: "in_progress" } });
out({ type: "item.completed", item: { id: "c", type: "command_execution", command: "false", aggregated_output: "x", exit_code: 1, status: "failed" } });
out({ type: "item.completed", item: { id: "f", type: "file_change", changes: [], status: "completed" } });
out({ type: "item.started", item: { id: "w", type: "web_search", query: "q" } });
out({ type: "item.completed", item: { id: "w", type: "web_search", query: "q" } });
out({ type: "item.completed", item: { id: "e", type: "error", message: "non-fatal" } });
process.stdout.write("not json\\n");
out({ type: "item.completed", item: { id: "a", type: "agent_message", text: "Done." } });
out({ type: "turn.completed", usage: ${JSON.stringify(usage)} });
`);
    const events = await collect((await new CodexHarness(fake.command).open(open)).runTurn("x", new AbortController().signal));
    expect(events).toEqual([
      { type: "tool", name: "leveret.leveret_scan", status: "started" },
      { type: "tool", name: "leveret.leveret_scan", status: "completed" },
      { type: "tool", name: "command_execution", status: "started" },
      { type: "tool", name: "command_execution", status: "failed" },
      { type: "tool", name: "file_change", status: "started" },
      { type: "tool", name: "file_change", status: "completed" },
      { type: "tool", name: "web_search", status: "started" },
      { type: "tool", name: "web_search", status: "completed" },
      { type: "message", text: "Done." },
      { type: "terminal", status: "completed", usage: { input: 300, cachedInput: 600, cacheWrite: 100, output: 50, reasoning: 20 } },
    ]);
  });

  it("reports turn.failed and a non-zero exit as failed, with the stderr tail", async () => {
    const fake = fakeCodex(`
out({ type: "turn.failed", error: { message: "model overloaded" } });
process.stderr.write("x".repeat(5000) + "boom at the end");
process.exitCode = 1;
`);
    const events = await collect((await new CodexHarness(fake.command).open(open)).runTurn("x", new AbortController().signal));
    expect(events).toHaveLength(1);
    const [terminal] = events;
    expect(terminal).toMatchObject({ type: "terminal", status: "failed", usage: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0 } });
    const error = (terminal as { error: string }).error;
    expect(error.startsWith("model overloaded\ncodex exited with code 1\n")).toBe(true);
    expect(error.endsWith("boom at the end")).toBe(true);
    expect(error.length).toBeLessThan(2_100);
  });

  it("marks API rate-limit failures as rateLimited without letting unrelated stderr override a non-rate-limit error", async () => {
    for (const [msg, rateLimited] of [["HTTP 429 Too Many Requests: rate limit exceeded", "short"], ["rate_limit_exceeded", "short"], ["insufficient_quota", "long"]]) {
      const fake = fakeCodex(`out({ type: "turn.failed", error: { message: ${JSON.stringify(msg)} } });`);
      const events = await collect((await new CodexHarness(fake.command).open(open)).runTurn("x", new AbortController().signal));
      expect(events, msg).toEqual([{ type: "terminal", status: "failed", error: msg, rateLimited, usage: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0, unreported: true } }]);
    }
    const unrelated = fakeCodex(`out({ type: "turn.failed", error: { message: "invalid API key" } }); process.stderr.write("Reading /work/test/rate-limit.test.ts\\n");`);
    const [terminal] = await collect((await new CodexHarness(unrelated.command).open(open)).runTurn("x", new AbortController().signal));
    expect(terminal).toMatchObject({ type: "terminal", status: "failed" });
    expect((terminal as { rateLimited?: boolean }).rateLimited).toBeUndefined();

    // A stderr-only rate limit is still preserved if the turn is aborted before exit.
    const stderrAbort = fakeCodex(`process.stderr.write("HTTP/1.1 429 Too Many Requests\\n");
out({ type: "item.started", item: { id: "c", type: "command_execution", command: "sleep", aggregated_output: "", exit_code: null, status: "in_progress" } });
process.on("SIGTERM", () => {});
setInterval(() => {}, 1000);`);
    const abort = new AbortController();
    const events: HarnessEvent[] = [];
    for await (const event of (await new CodexHarness(stderrAbort.command, 100).open(open)).runTurn("x", abort.signal)) {
      events.push(event);
      if (event.type === "tool") abort.abort();
    }
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "failed", rateLimited: "short" });
  });

  it("marks a session OpenAI's cybersecurity filter blocked by its turn.failed event, never by stderr", async () => {
    const run = async (body: string) => (await collect((await new CodexHarness(fakeCodex(body).command).open(open)).runTurn("x", new AbortController().signal))).at(-1);
    const message = "This content was flagged for possible cybersecurity risk. If this seems wrong, try rephrasing your request.";
    expect(await run(`out({ type: "turn.failed", error: { message: ${JSON.stringify(message)} } });`)).toMatchObject({ status: "failed", error: message, filterBlocked: true });
    expect(await run(`out({ type: "turn.failed", error: { message: "model overloaded" } }); process.stderr.write(${JSON.stringify(message)});`)).not.toHaveProperty("filterBlocked");
    expect(await run(`process.stderr.write(${JSON.stringify(message)}); process.exitCode = 1;`)).not.toHaveProperty("filterBlocked");
  });

  it("reports a clean exit without turn.completed as failed", async () => {
    const fake = fakeCodex("");
    const events = await collect((await new CodexHarness(fake.command).open(open)).runTurn("x", new AbortController().signal));
    expect(events).toEqual([{ type: "terminal", status: "failed", error: "Codex ended without turn.completed", usage: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0, unreported: true } }]);
  });

  it("reports a missing binary as failed", async () => {
    const events = await collect((await new CodexHarness(join(dir, "no-such-codex")).open(open)).runTurn("x", new AbortController().signal));
    expect(events).toEqual([expect.objectContaining({ type: "terminal", status: "failed", error: expect.stringContaining("ENOENT") })]);
  });

  const hang = `
process.on("SIGTERM", () => {});
out({ type: "item.started", item: { id: "c", type: "command_execution", command: "sleep", aggregated_output: "", exit_code: null, status: "in_progress" } });
setInterval(() => {}, 1000);
`;
  const isAlive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

  it("ends an aborted turn as interrupted and kills a child that ignores SIGTERM", async () => {
    const fake = fakeCodex(hang);
    const signal = new AbortController();
    const events: HarnessEvent[] = [];
    for await (const event of (await new CodexHarness(fake.command, 100).open(open)).runTurn("x", signal.signal)) {
      events.push(event);
      if (event.type === "tool") signal.abort();
    }
    expect(events).toEqual([
      { type: "tool", name: "command_execution", status: "started" },
      { type: "terminal", status: "interrupted", usage: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0, unreported: true } },
    ]);
    expect(isAlive(fake.record().pid)).toBe(false);
  });

  it("still aborts a child that closed its stdout but keeps running", async () => {
    const fake = fakeCodex(`import("node:fs").then((fs) => fs.closeSync(1));\n${hang}`);
    const signal = new AbortController();
    setTimeout(() => signal.abort(), 300);
    const events = await collect((await new CodexHarness(fake.command, 100).open(open)).runTurn("x", signal.signal));
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "interrupted" });
    expect(isAlive(fake.record().pid)).toBe(false);
  });

  it("closes a child that closed its stdout but keeps running", async () => {
    const fake = fakeCodex(`import("node:fs").then((fs) => fs.closeSync(1));\n${hang}`);
    const session = await new CodexHarness(fake.command, 100).open(open);
    setTimeout(() => void session.close(), 300);
    expect((await collect(session.runTurn("x", new AbortController().signal))).at(-1)).toMatchObject({ type: "terminal", status: "interrupted" });
    expect(isAlive(fake.record().pid)).toBe(false);
  });

  it("kills the child when the consumer stops iterating early", async () => {
    const fake = fakeCodex(hang);
    for await (const event of (await new CodexHarness(fake.command, 100).open(open)).runTurn("x", new AbortController().signal)) {
      if (event.type === "tool") break;
    }
    const pid = fake.record().pid;
    for (let i = 0; i < 50 && isAlive(pid); i++) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(isAlive(pid)).toBe(false);
  });

  it("interrupts a running turn on close", async () => {
    const fake = fakeCodex(hang);
    const session = await new CodexHarness(fake.command, 100).open(open);
    const events: HarnessEvent[] = [];
    for await (const event of session.runTurn("x", new AbortController().signal)) {
      events.push(event);
      if (event.type === "tool") await session.close();
    }
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "interrupted" });
    expect(isAlive(fake.record().pid)).toBe(false);
  });

  it("starts codex through the launcher", async () => {
    const fake = fakeCodex(`out({ type: "turn.completed", usage: ${JSON.stringify(usage)} });`);
    const calls: Array<{ command: string; cwd: string }> = [];
    const launcher: ProcessLauncher = {
      spawn: (command, args, options) => { calls.push({ command, cwd: options.cwd }); return localLauncher.spawn(command, args, options); },
    };
    const events = await collect((await new CodexHarness(fake.command, 5_000, launcher).open(open)).runTurn("x", new AbortController().signal));
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "completed" });
    expect(calls).toEqual([{ command: fake.command, cwd: dir }]);
    const argv = fake.record().argv;
    expect(argv).toContain('sandbox_mode="danger-full-access"');
  });
});

describe("Codex with web access off", () => {
  it("disables its web search tool, and only then", async () => {
    const { codexArgs } = await import("../src/runner/harness-codex.js");
    const off = codexArgs({ ...open, web: "off" });
    const at = off.indexOf('web_search="disabled"');
    expect(off[at - 1]).toBe("-c");
    expect(at).toBeLessThan(off.indexOf("-"));
    expect(codexArgs(open).join(" ")).not.toContain("web_search");
  });

  it("leaves Codex's analytics to Codex unless LEVERET_CODEX_TELEMETRY forces them", async () => {
    const { codexArgs } = await import("../src/runner/harness-codex.js");
    const forced = (value?: string) => codexArgs({ ...open, env: { ...open.env, ...(value ? { LEVERET_CODEX_TELEMETRY: value } : {}) } });
    expect(forced().join(" ")).not.toContain("analytics");
    const off = forced("false");
    expect(off[off.indexOf("analytics.enabled=false") - 1]).toBe("-c");
    expect(off.indexOf("analytics.enabled=false")).toBeLessThan(off.indexOf("-"));
    expect(forced("on")).toContain("analytics.enabled=true");
  });
});

describe("refreshCodexLogin", () => {
  it("forces a refresh through the app server and returns on its answer, not on a server request with the same id", async () => {
    const log = join(mkdtempSync(join(tmpdir(), "leveret-codex-refresh-")), "requests");
    // answers account/read after 200ms, sends a server request with id 2 first, and stays alive until killed
    const server = `const fs = require("fs"); require("readline").createInterface({ input: process.stdin }).on("line", (line) => {
      fs.appendFileSync(process.env.LOG, line + "\\n"); const m = JSON.parse(line);
      if (m.method !== "account/read") return;
      console.log(JSON.stringify({ id: 2, method: "item/tool/requestUserInput", params: {} }));
      setTimeout(() => { fs.appendFileSync(process.env.LOG, "answered\\n"); console.log(JSON.stringify({ id: m.id, result: {} })); }, 200); });`;
    const argv: string[] = [];
    const launcher: ProcessLauncher = { spawn: (command, args) => { argv.push(command, ...args); return spawn(process.execPath, ["-e", server], { env: { LOG: log } }); } };
    const begun = Date.now();
    await refreshCodexLogin(launcher, { PATH: "/bin" }, "/home/leveret", 10_000);
    expect(Date.now() - begun).toBeLessThan(5_000);
    expect(argv).toEqual(["codex", "app-server", "--disable", "plugins", "--disable", "apps", "--disable", "memories"]);
    const lines = readFileSync(log, "utf8").trim().split("\n");
    expect(lines.at(-1)).toBe("answered");
    expect(lines.map((line) => line === "answered" ? line : (JSON.parse(line) as { method: string }).method)).toEqual(["initialize", "initialized", "account/read", "answered"]);
    expect(JSON.parse(lines[2]!)).toMatchObject({ id: 2, params: { refreshToken: true } });
  });
});
