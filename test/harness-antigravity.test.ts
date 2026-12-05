import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { localLauncher, type HarnessEvent, type HarnessOpenOptions, type ProcessLauncher } from "../src/runner/harness.js";
import { antigravityArgs, antigravityMcpConfig, AntigravityHarness } from "../src/runner/harness-antigravity.js";

const dir = mkdtempSync(join(tmpdir(), "leveret-agy-test-"));
process.env.LEVERET_TEST_SENTINEL = "leak";
afterAll(() => { delete process.env.LEVERET_TEST_SENTINEL; });

const open: HarnessOpenOptions = {
  cwd: dir,
  home: "/home/leveret",
  model: "gemini-test",
  effort: "high",
  mcp: { command: "/usr/bin/node", args: ["/opt/leveret/mcp-stdio.js"], env: { LEVERET_MCP_SOCKET: "/run/leveret/mcp.sock", LEVERET_MCP_TOKEN: "t" } },
  env: { PATH: "/usr/bin:/bin", GEMINI_API_KEY: "g" },
};

let scripts = 0;
/** A fake `agy` that records its argv, env, cwd, pid and stdin, then runs `body` (JS with `out(event)` and `step(update)` in scope). */
function fakeAgy(body: string): { command: string; record: () => { argv: string[]; env: Record<string, string>; cwd: string; pid: number; stdin: string } } {
  const command = join(dir, `agy-${++scripts}.mjs`);
  const recordPath = `${command}.json`;
  writeFileSync(command, `#!${process.execPath}
import { writeFileSync } from "node:fs";
const out = (event) => process.stdout.write(JSON.stringify(event) + "\\n");
const step = (update) => out({ event: "step_update", step_update: { conversation_id: "c", ...update } });
let stdin = "";
for await (const chunk of process.stdin) stdin += chunk;
const rec = { argv: process.argv.slice(2), env: process.env, cwd: process.cwd(), pid: process.pid, stdin };
writeFileSync(${JSON.stringify(recordPath)}, JSON.stringify(rec));
out({ event: "init", conversation_id: "c", init: { cwd: process.cwd(), tools: [], permission_mode: "request-review" } });
${body}
`);
  chmodSync(command, 0o755);
  return { command, record: () => JSON.parse(readFileSync(recordPath, "utf8")) };
}

async function collect(events: AsyncIterable<HarnessEvent>): Promise<HarnessEvent[]> {
  const out: HarnessEvent[] = [];
  for await (const event of events) out.push(event);
  return out;
}

const usage = { input_tokens: 400, output_tokens: 200, thinking_tokens: 150, cache_read_tokens: 600, total_tokens: 600 };
const result = (extra: Record<string, unknown> = {}) => `out({ event: "result", result: { conversation_id: "c", status: "SUCCESS", response: "", num_turns: 1, usage: ${JSON.stringify(usage)}, ...${JSON.stringify(extra)} } });`;
const ZERO = { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0 };
const USAGE = { input: 400, cachedInput: 600, cacheWrite: 0, output: 200, reasoning: 150 };
const never = new AbortController().signal;

describe("AntigravityHarness", () => {
  it("runs agy in print mode with Leveret's permission rules, the prompt on stdin and only the given environment", async () => {
    const fake = fakeAgy(result());
    const events = await collect((await new AntigravityHarness(fake.command).open(open)).runTurn("review this", never));
    expect(events).toEqual([{ type: "terminal", status: "completed", usage: USAGE }]);
    const rec = fake.record();
    expect(rec.argv).toEqual([
      "--settings", JSON.stringify({
        agentMode: "",
        toolPermission: "request-review",
        allowNonWorkspaceAccess: false,
        permissions: {
          allow: ["mcp(leveret/*)", `read_file(${dir})`, "read_url(*)"],
          deny: ["write_file(*)", "command(*)", "unsandboxed(*)", "execute_url(*)"],
        },
        modelProvider: "gemini",
      }),
      "--input-format", "stream-json", "--output-format", "stream-json", "--disable-slash-commands",
      "--model", "gemini-test",
    ]);
    expect(JSON.parse(rec.stdin)).toEqual({ event: "user", message: { content: "review this" } });
    expect(rec.stdin.endsWith("\n")).toBe(true);
    expect(rec.cwd).toBe(dir);
    expect(rec.env).toEqual({
      PATH: "/usr/bin:/bin", GEMINI_API_KEY: "g", LEVERET_MCP_SOCKET: "/run/leveret/mcp.sock", LEVERET_MCP_TOKEN: "t",
      HOME: "/home/leveret", TMPDIR: "/home/leveret/.gemini/tmp", AGY_CLI_DISABLE_AUTO_UPDATE: "1", AGY_CLI_FORCE_FILE_TOKEN_STORAGE: "1", BROWSER: "true",
    });
    expect(rec.argv.join(" ")).not.toContain('"t"');
  });

  it("lets its file tools read every readable root, and uses the stored Google login without an API key", () => {
    const argv = antigravityArgs({ ...open, env: { PATH: "/usr/bin:/bin" }, readable: [dir, "/src/repo"] });
    const settings = JSON.parse(argv[argv.indexOf("--settings") + 1]) as { permissions: { allow: string[] }; modelProvider?: string };
    expect(settings.permissions.allow).toEqual(["mcp(leveret/*)", `read_file(${dir})`, "read_file(/src/repo)", "read_url(*)"]);
    expect(settings).not.toHaveProperty("modelProvider");
  });

  it("names Leveret's MCP server for agy's mcp_config.json without its variables, which agy passes on from its own environment", () => {
    expect(JSON.parse(antigravityMcpConfig(open.mcp))).toEqual({
      mcpServers: { leveret: { command: "/usr/bin/node", args: ["/opt/leveret/mcp-stdio.js"], timeoutSeconds: 3600 } },
    });
    expect(antigravityMcpConfig(open.mcp)).not.toContain("LEVERET_MCP_TOKEN");
  });

  it("maps tool and subagent steps, assembles streamed responses, and reads usage from the result, where input excludes the cached tokens", async () => {
    const fake = fakeAgy(`
step({ step_index: 0, state: "DONE", step_type: "user_input" });
step({ step_index: 1, state: "DONE", step_type: "agent_response", usage: {} });
step({ step_index: 2, state: "ACTIVE", step_type: "tool", tool_name: "call_mcp_tool", tool_info: { name: "call_mcp_tool", parameters: { ServerName: "leveret", ToolName: "leveret_scan" } } });
step({ step_index: 2, state: "DONE", step_type: "tool", tool_name: "call_mcp_tool", tool_info: { name: "call_mcp_tool", parameters: { ServerName: "leveret", ToolName: "leveret_scan" }, output: "{}" } });
step({ step_index: 3, state: "ACTIVE", step_type: "tool", tool_name: "write_file", tool_info: { name: "write_file", parameters: { Path: "/x" } } });
step({ step_index: 3, state: "ERROR", step_type: "tool", tool_name: "write_file", tool_info: { name: "write_file", error: { type: "TOOL_ERROR", message: "denied" } } });
step({ step_index: 4, state: "DONE", step_type: "tool", tool_name: "read_file", tool_info: { name: "read_file", parameters: { Path: "a" } } });
step({ step_index: 5, state: "DONE", step_type: "subagent", tool_name: "invoke_subagent", subagent_info: { subagents: [] } });
process.stdout.write("not json\\n");
step({ step_index: 6, state: "ACTIVE", step_type: "agent_response", text_delta: "Do" });
step({ step_index: 6, state: "ACTIVE", step_type: "agent_response", text_delta: "ne" });
step({ step_index: 6, state: "DONE", step_type: "agent_response", text_delta: ".\\n" });
step({ step_index: 7, state: "DONE", step_type: "checkpoint" });
${result({ response: "Done.\n" })}
`);
    const events = await collect((await new AntigravityHarness(fake.command).open(open)).runTurn("x", never));
    expect(events).toEqual([
      { type: "tool", name: "leveret.leveret_scan", status: "started" },
      { type: "tool", name: "leveret.leveret_scan", status: "completed" },
      { type: "tool", name: "write_file", status: "started" },
      { type: "tool", name: "write_file", status: "failed" },
      { type: "tool", name: "read_file", status: "started" },
      { type: "tool", name: "read_file", status: "completed" },
      { type: "tool", name: "invoke_subagent", status: "started" },
      { type: "tool", name: "invoke_subagent", status: "completed" },
      { type: "message", text: "Done.\n" },
      { type: "terminal", status: "completed", usage: USAGE },
    ]);
  });

  it("reports a turn agy ended over an action it could not ask for as failed, naming the action", async () => {
    const fake = fakeAgy(`process.stderr.write("jetski: no output produced\\n"); ${result({ denied_actions: [{ action: "read_file", display_name: "ReadFile" }] })}`);
    const events = await collect((await new AntigravityHarness(fake.command).open(open)).runTurn("x", never));
    expect(events).toEqual([{ type: "terminal", status: "failed", error: "Antigravity refused read_file and ended the turn\njetski: no output produced", usage: USAGE }]);
  });

  it("reports an ERROR result and a non-zero exit as failed, with the stderr tail", async () => {
    const fake = fakeAgy(`
out({ event: "result", result: { conversation_id: "", status: "ERROR", response: "", error: "invalid model selection", usage: ${JSON.stringify(usage)} } });
process.stderr.write("x".repeat(5000) + "boom at the end");
process.exitCode = 1;
`);
    const [terminal, ...rest] = await collect((await new AntigravityHarness(fake.command).open(open)).runTurn("x", never));
    expect(rest).toEqual([]);
    expect(terminal).toMatchObject({ type: "terminal", status: "failed", usage: USAGE });
    const error = (terminal as { error: string }).error;
    expect(error.startsWith("invalid model selection\nagy exited with code 1\n")).toBe(true);
    expect(error.endsWith("boom at the end")).toBe(true);
    expect(error.length).toBeLessThan(2_100);
  });

  it("reports a clean exit without a result, and a missing binary, as failed", async () => {
    const fake = fakeAgy("");
    expect(await collect((await new AntigravityHarness(fake.command).open(open)).runTurn("x", never)))
      .toEqual([{ type: "terminal", status: "failed", error: "Antigravity ended without a result", usage: ZERO }]);
    expect(await collect((await new AntigravityHarness(join(dir, "no-such-agy")).open(open)).runTurn("x", never)))
      .toEqual([expect.objectContaining({ type: "terminal", status: "failed", error: expect.stringContaining("ENOENT") })]);
  });

  const hang = `
process.on("SIGTERM", () => {});
step({ step_index: 2, state: "ACTIVE", step_type: "tool", tool_name: "read_file", tool_info: { name: "read_file" } });
setInterval(() => {}, 1000);
`;
  const isAlive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

  it("ends an aborted turn as interrupted and kills a child that ignores SIGTERM", async () => {
    const fake = fakeAgy(hang);
    const signal = new AbortController();
    const events: HarnessEvent[] = [];
    for await (const event of (await new AntigravityHarness(fake.command, 100).open(open)).runTurn("x", signal.signal)) {
      events.push(event);
      if (event.type === "tool") signal.abort();
    }
    expect(events).toEqual([{ type: "tool", name: "read_file", status: "started" }, { type: "terminal", status: "interrupted", usage: ZERO }]);
    expect(isAlive(fake.record().pid)).toBe(false);
  });

  it("ends a turn whose signal was aborted before it started as interrupted, killing agy at once", async () => {
    const fake = fakeAgy(hang);
    const signal = new AbortController();
    signal.abort();
    expect(await collect((await new AntigravityHarness(fake.command, 100).open(open)).runTurn("x", signal.signal)))
      .toEqual([{ type: "terminal", status: "interrupted", usage: ZERO }]);
  });

  it("interrupts a running turn on close, and kills the child when the consumer stops iterating early", async () => {
    const closed = fakeAgy(hang);
    const session = await new AntigravityHarness(closed.command, 100).open(open);
    const events: HarnessEvent[] = [];
    for await (const event of session.runTurn("x", never)) {
      events.push(event);
      if (event.type === "tool") await session.close();
    }
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "interrupted" });
    expect(isAlive(closed.record().pid)).toBe(false);

    const left = fakeAgy(hang);
    for await (const event of (await new AntigravityHarness(left.command, 100).open(open)).runTurn("x", never)) if (event.type === "tool") break;
    const pid = left.record().pid;
    for (let i = 0; i < 50 && isAlive(pid); i++) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(isAlive(pid)).toBe(false);
  });

  it("starts agy through the launcher, with the same arguments inside the container", async () => {
    const fake = fakeAgy(result());
    const calls: Array<{ command: string; cwd: string }> = [];
    const launcher: ProcessLauncher = {
      contained: true,
      spawn: (command, args, options) => { calls.push({ command, cwd: options.cwd }); return localLauncher.spawn(command, args, options); },
    };
    const events = await collect((await new AntigravityHarness(fake.command, 5_000, launcher).open(open)).runTurn("x", never));
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "completed" });
    expect(calls).toEqual([{ command: fake.command, cwd: dir }]);
    expect(fake.record().argv).toEqual(antigravityArgs(open));
  });
});
