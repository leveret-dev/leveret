import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, matchesGlob } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { localLauncher, type HarnessEvent, type HarnessOpenOptions, type ProcessLauncher } from "../src/runner/harness.js";
import { grokArgs, grokConfig, GrokHarness } from "../src/runner/harness-grok.js";

const dir = mkdtempSync(join(tmpdir(), "leveret-grok-test-"));
process.env.LEVERET_TEST_SENTINEL = "leak";
afterAll(() => { delete process.env.LEVERET_TEST_SENTINEL; });

const TOKEN = "secret-bearer-token";
const open: HarnessOpenOptions = {
  cwd: dir,
  home: "/home/leveret",
  model: "grok-4.7-high",
  effort: "high",
  mcp: { command: "/usr/bin/node", args: ["/opt/leveret/mcp-stdio.js"], env: { LEVERET_MCP_SOCKET: "/run/leveret/mcp.sock", LEVERET_MCP_TOKEN: TOKEN } },
  env: { PATH: "/usr/bin:/bin", XAI_API_KEY: "k" },
};
// What a turn whose harness reported no counts carries.
const UNREPORTED = { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0, unreported: true };
const never = new AbortController().signal;

let scripts = 0;
/** A fake `grok` that records its argv, env, cwd, pid and stdin, then runs `body` (JS with `out(event)` in scope). */
type Run = { argv: string[]; env: Record<string, string>; cwd: string; pid: number; stdin: string };
function fakeGrok(body: string): { command: string; record: () => Run; runs: () => Run[] } {
  const command = join(dir, `grok-${++scripts}.mjs`);
  const recordPath = `${command}.json`;
  writeFileSync(command, `#!${process.execPath}
import { appendFileSync } from "node:fs";
const out = (event) => process.stdout.write(JSON.stringify({ session_id: "s", ...event }) + "\\n");
let stdin = "";
for await (const chunk of process.stdin) stdin += chunk;
appendFileSync(${JSON.stringify(recordPath)}, JSON.stringify({ argv: process.argv.slice(2), env: process.env, cwd: process.cwd(), pid: process.pid, stdin }) + "\\n");
${body}
`);
  chmodSync(command, 0o755);
  const runs = () => readFileSync(recordPath, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
  return { command, record: () => runs().at(-1), runs };
}

async function collect(events: AsyncIterable<HarnessEvent>): Promise<HarnessEvent[]> {
  const out: HarnessEvent[] = [];
  for await (const event of events) if (event.type !== "activity") out.push(event);
  return out;
}

const result = `out({ type: "result", subtype: "success", is_error: false, result: "", usage: { inputTokens: 300, outputTokens: 50, cacheReadTokens: 600, cacheWriteTokens: 100, reasoningTokens: 20 } });`;
const tool = (subtype: string, id: string, call: Record<string, unknown>) => `out({ type: "tool_call", subtype: "${subtype}", call_id: "${id}", tool_call: ${JSON.stringify(call)} });`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("GrokHarness", () => {
  it("runs grok -p with the permission flags, the prompt on stdin and only the given environment", async () => {
    const fake = fakeGrok(result);
    const events = await collect((await new GrokHarness(fake.command).open(open)).runTurn("review this", never));
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "completed" });
    const rec = fake.record();
    expect(rec.argv.slice(0, 2)).toEqual(["--session-id", expect.stringMatching(UUID)]);
    expect(rec.argv.slice(2)).toEqual([
      "--no-memory", "--no-plan",
      "--always-approve",
      "--deny", "MCPTool([!l]*)", "--deny", "MCPTool(l[!e]*)", "--deny", "MCPTool(le[!v]*)", "--deny", "MCPTool(lev[!e]*)", "--deny", "MCPTool(leve[!r]*)",
      "--deny", "MCPTool(lever[!e]*)", "--deny", "MCPTool(levere[!t]*)", "--deny", "MCPTool(leveret[!_]*)", "--deny", "MCPTool(leveret_[!_]*)",
      "--deny", "Read(/home/leveret/.grok/**)", "--deny", "Read(/proc/**)", "--deny", "Read(/dev/fd/**)",
      "-m", "grok-4.7-high", "--reasoning-effort", "high",
      "--output-format", "stream-json", "-p",
    ]);
    expect(rec.stdin).toBe("review this");
    expect(rec.cwd).toBe(dir);
    expect(rec.env).toEqual({
      PATH: "/usr/bin:/bin", XAI_API_KEY: "k", LEVERET_MCP_SOCKET: "/run/leveret/mcp.sock", LEVERET_MCP_TOKEN: TOKEN,
      HOME: "/home/leveret", GROK_HOME: "/home/leveret/.grok",
      GROK_DISABLE_AUTOUPDATER: "1", GROK_MEMORY: "0", GROK_WEB_FETCH: "1",
      GROK_CURSOR_SKILLS_ENABLED: "0", GROK_CURSOR_RULES_ENABLED: "0", GROK_CURSOR_AGENTS_ENABLED: "0", GROK_CURSOR_MCPS_ENABLED: "0", GROK_CURSOR_HOOKS_ENABLED: "0",
      GROK_CLAUDE_SKILLS_ENABLED: "0", GROK_CLAUDE_RULES_ENABLED: "0", GROK_CLAUDE_AGENTS_ENABLED: "0", GROK_CLAUDE_MCPS_ENABLED: "0", GROK_CLAUDE_HOOKS_ENABLED: "0",
    });
    // The bearer token reaches the MCP server through the environment only, never an argv.
    expect(rec.argv.join(" ")).not.toContain(TOKEN);
  });

  it("starts through the launcher and leaves the effort unset when none is given", async () => {
    const fake = fakeGrok(result);
    const calls: Array<{ command: string; cwd: string }> = [];
    const launcher: ProcessLauncher = { spawn: (command, args, options) => { calls.push({ command, cwd: options.cwd }); return localLauncher.spawn(command, args, options); } };
    const events = await collect((await new GrokHarness(fake.command, 5_000, launcher).open({ ...open, effort: undefined })).runTurn("x", never));
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "completed" });
    expect(calls).toEqual([{ command: fake.command, cwd: dir }]);
    const argv = fake.record().argv;
    expect(argv).not.toContain("--sandbox");
    expect(argv).not.toContain("--reasoning-effort");
  });

  it("maps assistant messages, tool calls (MCP calls by server and tool) and the result's usage, whose inputTokens excludes the cache", async () => {
    const fake = fakeGrok(`
out({ type: "system", subtype: "init", permissionMode: "default", model: "grok-4.7" });
out({ type: "user", message: { role: "user", content: [{ type: "text", text: "x" }] } });
out({ type: "thinking", subtype: "delta", text: "hmm" });
out({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "Look" }, { type: "text", text: "ing." }] } });
${tool("started", "r", { readToolCall: { args: { path: "a" } } })}
${tool("completed", "r", { readToolCall: { args: { path: "a" }, result: { error: { errorMessage: "Permission denied" } } } })}
${tool("started", "m", { function: { name: "use_tool", arguments: JSON.stringify({ tool_name: "leveret__leveret_submit_phase", tool_input: {} }) } })}
${tool("completed", "m", { function: { name: "use_tool", arguments: "{}", result: { success: { type: "MCP" } } } })}
${tool("started", "s", { function: { name: "search_tool", arguments: "{}" } })}
${tool("completed", "s", { function: { name: "search_tool", arguments: "{}", result: { success: {} } } })}
${tool("completed", "b", { shellToolCall: { args: { command: "touch x" }, result: { spawnError: { error: "Denied by permission policy" } } } })}
process.stdout.write("not json\\n");
out({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text: "Done." }] } });
${result}`);
    expect(await collect((await new GrokHarness(fake.command).open(open)).runTurn("x", never))).toEqual([
      { type: "message", text: "Looking." },
      { type: "tool", name: "read", status: "started" },
      { type: "tool", name: "read", status: "failed" },
      { type: "tool", name: "leveret.leveret_submit_phase", status: "started" },
      { type: "tool", name: "leveret.leveret_submit_phase", status: "completed" },
      { type: "tool", name: "search_tool", status: "started" },
      { type: "tool", name: "search_tool", status: "completed" },
      { type: "tool", name: "shell", status: "started" },
      { type: "tool", name: "shell", status: "failed" },
      { type: "message", text: "Done." },
      { type: "terminal", status: "completed", session: expect.any(String), usage: { input: 300, cachedInput: 600, cacheWrite: 100, output: 50, reasoning: 20, reportedModel: "grok-4.7" } },
    ]);
  });

  it("resumes a completed turn's session once with the reminder, unless the submitted flag exists", async () => {
    const flag = join(dir, "p.submitted");
    const reminder = { flag, prompt: "call the submission tool" };
    const fake = fakeGrok(result);
    const reminded = await collect((await new GrokHarness(fake.command).open({ ...open, reminder })).runTurn("x", never));
    // Both runs' usage.
    expect(reminded).toEqual([{ type: "terminal", status: "completed", session: expect.any(String), usage: { input: 600, cachedInput: 1200, cacheWrite: 200, output: 100, reasoning: 40 } }]);
    const [first, second] = fake.runs();
    expect(first!.argv.slice(0, 2)).toEqual(["--session-id", expect.stringMatching(UUID)]);
    // The turn's own session, resumed.
    expect(second!.argv.slice(0, 2)).toEqual(["--resume", first!.argv[1]]);
    expect(second!.stdin).toBe(reminder.prompt);
    writeFileSync(flag, "");
    await collect((await new GrokHarness(fake.command).open({ ...open, reminder })).runTurn("x", never));
    expect(fake.record()).toMatchObject({ argv: expect.arrayContaining(["--session-id"]), stdin: "x" });
  });

  it("keeps the first run's counts as reported when the reminder run reports none", async () => {
    const reminder = { flag: join(dir, "q.submitted"), prompt: "call the submission tool" };
    const fake = fakeGrok(`if (stdin === "call the submission tool") process.exit(1);\n${result}`);
    const [terminal] = await collect((await new GrokHarness(fake.command).open({ ...open, reminder })).runTurn("x", never));
    expect(terminal).toMatchObject({ type: "terminal", status: "failed", usage: { input: 300, cachedInput: 600, cacheWrite: 100, output: 50, reasoning: 20 } });
    expect((terminal as { usage: { unreported?: true } }).usage.unreported).toBeUndefined();
  });

  it("keeps the first run's model when the reminder run names its own but reports no counts", async () => {
    const reminder = { flag: join(dir, "m.submitted"), prompt: "call the submission tool" };
    const fake = fakeGrok(`if (stdin === "call the submission tool") { out({ type: "system", subtype: "init", model: "grok-4.6" }); process.exit(1); }\nout({ type: "system", subtype: "init", model: "grok-4.7" });\n${result}`);
    const [terminal] = await collect((await new GrokHarness(fake.command).open({ ...open, reminder })).runTurn("x", never));
    expect(terminal).toMatchObject({ usage: { input: 300, reportedModel: "grok-4.7" } });
  });

  it("reports a result without a usage object as unreported, completed when it succeeded", async () => {
    const fake = fakeGrok(`out({ type: "result", subtype: "error", is_error: true, errors: ["boom"] });`);
    const [terminal] = await collect((await new GrokHarness(fake.command).open(open)).runTurn("x", never));
    expect(terminal).toMatchObject({ type: "terminal", status: "failed", usage: { unreported: true } });
    const ok = fakeGrok(`out({ type: "result", subtype: "success", is_error: false, result: "done" });`);
    const [done] = await collect((await new GrokHarness(ok.command).open(open)).runTurn("x", never));
    expect(done).toMatchObject({ type: "terminal", status: "completed", usage: { unreported: true } });
  });

  it("does not resume a failed turn", async () => {
    const failed = fakeGrok("process.exit(3);");
    const events = await collect((await new GrokHarness(failed.command).open({ ...open, reminder: { flag: join(dir, "never"), prompt: "remind" } })).runTurn("x", never));
    expect(events).toMatchObject([{ type: "terminal", status: "failed" }]);
    expect(failed.record().stdin).toBe("x");
  });

  it("reports an error result, a non-zero exit with the stderr tail, and a run without a result line as failed", async () => {
    const errored = fakeGrok(`out({ type: "result", subtype: "error_max_structured_output_retries", is_error: true, errors: ["no answer fit"], usage: { inputTokens: 1, outputTokens: 2 } });`);
    expect(await collect((await new GrokHarness(errored.command).open(open)).runTurn("x", never))).toEqual([
      { type: "terminal", status: "failed", error: "no answer fit", session: expect.any(String), usage: { input: 1, cachedInput: 0, cacheWrite: 0, output: 2, reasoning: 0 } },
    ]);

    const crashed = fakeGrok(`process.stderr.write("x".repeat(5000) + "Error: Couldn't create session"); process.exitCode = 1;`);
    const [terminal] = await collect((await new GrokHarness(crashed.command).open(open)).runTurn("x", never));
    expect(terminal).toMatchObject({ type: "terminal", status: "failed", usage: UNREPORTED });
    const error = (terminal as { error: string }).error;
    expect(error.startsWith("grok exited with code 1\n")).toBe(true);
    expect(error.endsWith("Couldn't create session")).toBe(true);
    expect(error.length).toBeLessThan(2_200);

    const silent = fakeGrok("");
    expect(await collect((await new GrokHarness(silent.command).open(open)).runTurn("x", never))).toEqual([
      { type: "terminal", status: "failed", error: "Grok ended without a result", session: expect.any(String), usage: UNREPORTED },
    ]);
  });

  it("reports thinking as activity", async () => {
    const types: string[] = [];
    for await (const event of (await new GrokHarness(fakeGrok(`out({ type: "thinking", subtype: "delta", text: "hmm" });\n${result}`).command).open(open)).runTurn("x", never)) types.push(event.type);
    expect(types).toEqual(["activity", "terminal"]);
  });

  it("names the session a limit stopped, and resumes it when asked", async () => {
    const fake = fakeGrok(`if (process.argv[2] === "--resume") { ${result} } else { out({ type: "result", subtype: "error", is_error: true, errors: ["429 Too Many Requests"] }); }`);
    const harness = new GrokHarness(fake.command);
    const [limited] = await collect((await harness.open(open)).runTurn("review this", never));
    const { session } = limited as { session: string };
    expect(fake.record().argv.slice(0, 2)).toEqual(["--session-id", session]);
    const [resumed] = await collect((await harness.open({ ...open, resume: session })).runTurn("go on", never));
    expect(resumed).toMatchObject({ status: "completed", session });
    expect(fake.record()).toMatchObject({ argv: expect.arrayContaining(["--resume", session]), stdin: "go on" });
    expect(fake.record().argv).not.toContain("--session-id");
  });

  it("marks API rate-limit failures as rateLimited", async () => {
    const fake = fakeGrok(`out({ type: "result", subtype: "error", is_error: true, errors: ["429 Too Many Requests"], usage: {} });`);
    expect(await collect((await new GrokHarness(fake.command).open(open)).runTurn("x", never))).toEqual([
      { type: "terminal", status: "failed", error: "429 Too Many Requests", rateLimited: "short", session: expect.any(String), usage: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0 } },
    ]);
  });

  it("reports a run that exits 0 without a result line as failed, with Grok's reason from stderr", async () => {
    const fake = fakeGrok(`process.stderr.write("permission required: GitHub__get_me was not run, as a headless run cannot ask for approval\\n");`);
    expect(await collect((await new GrokHarness(fake.command).open(open)).runTurn("x", never))).toEqual([
      { type: "terminal", status: "failed", error: "Grok ended without a result\npermission required: GitHub__get_me was not run, as a headless run cannot ask for approval", session: expect.any(String), usage: UNREPORTED },
    ]);
  });

  it("survives a child that exits without reading the prompt", async () => {
    const command = join(dir, "grok-exits.mjs");
    writeFileSync(command, `#!${process.execPath}\nprocess.exit(0);\n`);
    chmodSync(command, 0o755);
    const events = await collect((await new GrokHarness(command).open(open)).runTurn("x".repeat(8 * 1024 * 1024), never));
    expect(events).toEqual([{ type: "terminal", status: "failed", error: "Grok ended without a result", session: expect.any(String), usage: UNREPORTED }]);
  });

  it("reports a missing binary as failed", async () => {
    const events = await collect((await new GrokHarness(join(dir, "no-such-grok")).open(open)).runTurn("x", never));
    expect(events).toEqual([expect.objectContaining({ type: "terminal", status: "failed", error: expect.stringContaining("ENOENT") })]);
  });

  const hang = `process.on("SIGTERM", () => {});
${tool("started", "c", { shellToolCall: { args: { command: "sleep" } } })}
setInterval(() => {}, 1000);`;
  const isAlive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

  it("ends an aborted turn as interrupted and kills a child that ignores SIGTERM", async () => {
    const fake = fakeGrok(hang);
    const signal = new AbortController();
    const events: HarnessEvent[] = [];
    for await (const event of (await new GrokHarness(fake.command, 100).open(open)).runTurn("x", signal.signal)) {
      events.push(event);
      if (event.type === "tool") signal.abort();
    }
    expect(events).toEqual([{ type: "tool", name: "shell", status: "started" }, { type: "terminal", status: "interrupted", session: expect.any(String), usage: UNREPORTED }]);
    expect(isAlive(fake.record().pid)).toBe(false);
  });

  it("never lets an already-aborted turn run, and leaves no abort listener behind", async () => {
    // A child that would finish on its own: unless it is stopped, the turn would complete.
    const fake = fakeGrok(`setTimeout(() => { ${result} }, 1000);`);
    expect(await collect((await new GrokHarness(fake.command, 100).open(open)).runTurn("x", AbortSignal.abort()))).toEqual([{ type: "terminal", status: "interrupted", session: expect.any(String), usage: UNREPORTED }]);

    const done = fakeGrok(result);
    const controller = new AbortController();
    const added = vi.spyOn(controller.signal, "addEventListener");
    const removed = vi.spyOn(controller.signal, "removeEventListener");
    await collect((await new GrokHarness(done.command).open(open)).runTurn("x", controller.signal));
    expect(added).toHaveBeenCalledTimes(1);
    expect(removed).toHaveBeenCalledWith("abort", added.mock.calls[0]![1]);
    // An abort after the turn ended reaches no child.
    controller.abort();
  });

  it("kills the child when the consumer stops iterating early, and interrupts a running turn on close", async () => {
    const early = fakeGrok(hang);
    for await (const event of (await new GrokHarness(early.command, 100).open(open)).runTurn("x", never)) if (event.type === "tool") break;
    const pid = early.record().pid;
    for (let i = 0; i < 50 && isAlive(pid); i++) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(isAlive(pid)).toBe(false);

    const closed = fakeGrok(hang);
    const session = await new GrokHarness(closed.command, 100).open(open);
    const events: HarnessEvent[] = [];
    for await (const event of session.runTurn("x", never)) {
      events.push(event);
      if (event.type === "tool") await session.close();
    }
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "interrupted" });
    expect(isAlive(closed.record().pid)).toBe(false);
  });
});

describe("Grok Build without a model", () => {
  it("passes no -m, so Grok Build uses its own default", () => {
    expect(grokArgs({ ...open, model: undefined })).not.toContain("-m");
    expect(grokArgs(open)).toContain("-m");
  });
});

describe("Grok Build with web access off", () => {
  it("disables web search and web fetch, and only then", async () => {
    const off = grokArgs({ ...open, web: "off" });
    expect(off).toContain("--disable-web-search");
    expect(grokArgs(open)).not.toContain("--disable-web-search");
    const fake = fakeGrok(result);
    await collect((await new GrokHarness(fake.command).open({ ...open, web: "off" })).runTurn("x", never));
    expect(fake.record().env.GROK_WEB_FETCH).toBe("0");
  });
});

describe("Grok's MCP deny rules", () => {
  it("deny every MCP tool outside Leveret's server, so a call to one is refused instead of ending the headless run", () => {
    const denied = grokArgs(open).flatMap((arg, i, argv) => (argv[i - 1] === "--deny" && arg.startsWith("MCPTool(") ? [arg.slice(8, -1)] : []));
    // matchesGlob stands in for Grok's matcher; it treats `/` and a leading `.` as path rules do, which MCP names do not use.
    const blocked = (name: string) => denied.some((pattern) => matchesGlob(name, pattern));
    for (const name of ["leveret__leveret_read", "leveret__leveret_submit_phase"]) expect(blocked(name), name).toBe(false);
    for (const name of ["user-GitHub-xai__get_me", "cursor__FetchMcpResource", "builtin__Shell", "lev__x", "leveret_x__y", "leveretx__y", "leveret-evil__x", "Leveret__x", "l__x"]) expect(blocked(name), name).toBe(true);
  });
});

describe("grokConfig", () => {
  it("declares Leveret's MCP server, whose variables come from Grok's environment rather than the file", () => {
    expect(grokConfig({ command: "node", args: ["/opt/leveret/dist/runner/mcp-stdio-proxy.js", 'a"b'] })).toBe([
      "[mcp_servers.leveret]",
      'command = "node"',
      'args = ["/opt/leveret/dist/runner/mcp-stdio-proxy.js", "a\\"b"]',
      'env = { LEVERET_MCP_SOCKET = "${LEVERET_MCP_SOCKET}", LEVERET_MCP_TOKEN = "${LEVERET_MCP_TOKEN}" }',
      "startup_timeout_sec = 60",
      "",
    ].join("\n"));
  });
});
