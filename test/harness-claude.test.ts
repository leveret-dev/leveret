import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { limitOf, localLauncher, STOP_HOOK, type HarnessEvent, type HarnessOpenOptions, type ProcessLauncher } from "../src/runner/harness.js";
import { ClaudeHarness, claudeArgs } from "../src/runner/harness-claude.js";

const dir = mkdtempSync(join(tmpdir(), "leveret-claude-test-"));
process.env.LEVERET_TEST_SENTINEL = "leak";
afterAll(() => { delete process.env.LEVERET_TEST_SENTINEL; });

const open: HarnessOpenOptions = {
  cwd: dir,
  home: "/home/leveret",
  model: "claude-haiku-5-5",
  effort: "low",
  mcp: { command: "/usr/bin/node", args: ["/opt/leveret/mcp-stdio.js"], env: { LEVERET_MCP_SOCKET: "/run/leveret/mcp.sock", LEVERET_MCP_TOKEN: "t" } },
  env: { PATH: "/usr/bin:/bin", ANTHROPIC_API_KEY: "k" },
};

let scripts = 0;
/** A fake `claude` that records its argv, env, cwd, pid and stdin, then runs `body` (JS with `out(event)` in scope). */
function fakeClaude(body: string): { command: string; record: () => { argv: string[]; env: Record<string, string>; cwd: string; pid: number; stdin: string } } {
  const command = join(dir, `claude-${++scripts}.mjs`);
  const recordPath = `${command}.json`;
  writeFileSync(command, `#!${process.execPath}
import { writeFileSync } from "node:fs";
const out = (event) => process.stdout.write(JSON.stringify(event) + "\\n");
let stdin = "";
for await (const chunk of process.stdin) stdin += chunk;
writeFileSync(${JSON.stringify(recordPath)}, JSON.stringify({ argv: process.argv.slice(2), env: process.env, cwd: process.cwd(), pid: process.pid, stdin }));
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

const assistant = (id: string, content: unknown[], usage = { input_tokens: 10, cache_read_input_tokens: 100, cache_creation_input_tokens: 5, output_tokens: 3 }) =>
  ({ type: "assistant", parent_tool_use_id: null, message: { id, role: "assistant", content, usage } });
const success = { type: "result", subtype: "success", is_error: false, result: "ok", usage: { input_tokens: 1, cache_read_input_tokens: 2, cache_creation_input_tokens: 3, output_tokens: 4 }, modelUsage: {} };
const emit = (...events: unknown[]) => events.map((event) => `out(${JSON.stringify(event)});`).join("\n");

describe("ClaudeHarness", () => {
  it("runs claude -p with the isolation flags, the MCP server, the prompt on stdin and only the given environment", async () => {
    const fake = fakeClaude(emit(success));
    const session = await new ClaudeHarness(fake.command).open(open);
    const events = await collect(session.runTurn("review this", new AbortController().signal));
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "completed" });
    const rec = fake.record();
    expect(rec.argv).toEqual([
      "-p", "--output-format", "stream-json", "--verbose",
      "--model", "claude-haiku-5-5",
      "--effort", "low",
      "--thinking-display=summarized",
      // Only the user source, the per-run CLAUDE_CONFIG_DIR: Leveret's standing CLAUDE.md and nothing of the checkout.
      "--setting-sources", "user",
      "--strict-mcp-config",
      // The server inherits its variables (the bearer token) from the claude process, never from argv, which `ps` shows.
      `--mcp-config=${JSON.stringify({ mcpServers: { leveret: { type: "stdio", command: "/usr/bin/node", args: ["/opt/leveret/mcp-stdio.js"] } } })}`,
      "--permission-mode", "bypassPermissions",
      // The login directory and /proc (the processes' environments) are denied by path: `//` marks an absolute path.
      "--disallowedTools=Read(//home/leveret/.claude/**),Read(//proc/**),Read(//dev/fd/**)",
    ]);
    expect(rec.argv).not.toContain("--bare");
    expect(rec.stdin).toBe("review this");
    expect(rec.cwd).toBe(dir);
    expect(rec.env).toEqual({
      PATH: "/usr/bin:/bin",
      ANTHROPIC_API_KEY: "k",
      LEVERET_MCP_SOCKET: "/run/leveret/mcp.sock",
      LEVERET_MCP_TOKEN: "t",
      HOME: "/home/leveret",
      CLAUDE_CONFIG_DIR: "/home/leveret/.claude",
      CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
      DISABLE_AUTOUPDATER: "1",
      ENABLE_CLAUDEAI_MCP_SERVERS: "false",
      IS_SANDBOX: "1",
      BUN_ENABLE_CRASH_REPORTING: "0",
    });
    expect(rec.argv.join(" ")).not.toContain('"t"');
  });

  it("adds the Stop hook of a reminder through --settings, with its flag and output in the environment", async () => {
    expect(claudeArgs(open).join(" ")).not.toContain("--settings");
    const fake = fakeClaude(emit(success));
    const reminder = { flag: "/run/leveret/p1.sock.submitted", prompt: "call the submission tool" };
    const session = await new ClaudeHarness(fake.command).open({ ...open, reminder });
    await collect(session.runTurn("review this", new AbortController().signal));
    const rec = fake.record();
    expect(rec.argv.at(-1)).toBe(`--settings=${JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: STOP_HOOK }] }] } })}`);
    expect(rec.env).toMatchObject({ LEVERET_SUBMITTED_FLAG: reminder.flag, LEVERET_STOP_REMINDER: JSON.stringify({ decision: "block", reason: reminder.prompt }) });
  });

  it("blocks a stop with the reminder only while the flag is missing and no Stop hook is already active", () => {
    const flag = join(dir, "hook.submitted");
    const reminder = JSON.stringify({ decision: "block", reason: "call it" });
    // Claude Code 2.1.337's Stop-hook input, compact JSON; `stop_hook_active` is true on the stop after a block.
    const input = (active: boolean) => JSON.stringify({ hook_event_name: "Stop", stop_hook_active: active, last_assistant_message: '"stop_hook_active":true' });
    const hook = (active: boolean) => execFileSync("sh", ["-c", STOP_HOOK], { input: input(active), env: { PATH: process.env.PATH, LEVERET_SUBMITTED_FLAG: flag, LEVERET_STOP_REMINDER: reminder }, encoding: "utf8" });
    expect(hook(false)).toBe(reminder);
    expect(hook(true)).toBe("");
    writeFileSync(flag, "");
    expect(hook(false)).toBe("");
  });

  it("names the session from its first event however the run ends, and counts a resumed run by its calls, never the session's total", async () => {
    const init = emit({ type: "system", subtype: "init", session_id: "s-1" });
    const call = emit({ type: "assistant", message: { id: "m1", model: "opus", content: [{ type: "text", text: "hi" }], usage: { input_tokens: 10, output_tokens: 2 } } });
    const total = (more: object = {}) => emit({ ...success, session_id: "s-1", modelUsage: { opus: { inputTokens: 40, outputTokens: 4, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 } }, ...more });
    const run = async (body: string, resume?: string) => {
      const abort = new AbortController();
      let terminal: HarnessEvent | undefined;
      for await (const event of (await new ClaudeHarness(fakeClaude(`${init}\n${call}\n${body}`).command, 100).open({ ...open, resume })).runTurn("x", abort.signal)) {
        if (body === "setInterval(() => {}, 1000);" && event.type === "message") abort.abort();
        terminal = event;
      }
      return terminal;
    };
    expect(await run(total({ is_error: true, api_error_status: 529, result: "Overloaded" }))).toMatchObject({ status: "failed", rateLimited: "capacity", session: "s-1", usage: { input: 40, output: 4 } });
    expect(await run("setInterval(() => {}, 1000);")).toMatchObject({ status: "interrupted", session: "s-1", usage: { input: 10, output: 2 } });
    expect(await run(total(), "s-1")).toMatchObject({ status: "completed", session: "s-1", usage: { input: 10, output: 2 } });
  });

  it("reports a thinking summary as thinking and one without text as activity, and drops Claude Code's own messages", async () => {
    const fake = fakeClaude(emit(assistant("m1", [{ type: "thinking", thinking: "hm" }, { type: "thinking", thinking: "" }, { type: "redacted_thinking" }]), { type: "system", subtype: "api_retry" },
      { type: "assistant", message: { id: "m2", model: "<synthetic>", content: [{ type: "text", text: "API Error: Request rejected (429)" }] } }, success));
    const events: HarnessEvent[] = [];
    for await (const event of (await new ClaudeHarness(fake.command).open(open)).runTurn("x", new AbortController().signal)) events.push(event);
    expect(events.map((event) => (event.type === "thinking" ? event.text : event.type))).toEqual(["hm", "activity", "activity", "terminal"]);
  });

  it("leaves effort unset when none is given", () => {
    expect(claudeArgs({ ...open, effort: undefined })).not.toContain("--effort");
  });

  it("passes no --model without a model, so Claude Code uses its own default", () => {
    expect(claudeArgs({ ...open, model: undefined })).not.toContain("--model");
  });

  it("maps tool calls, results, text and the result message, summing usage over models", async () => {
    const fake = fakeClaude(`${emit(
      { type: "system", subtype: "init" },
      assistant("m1", [{ type: "text", text: "Looking." }]),
      assistant("m1", [{ type: "tool_use", id: "t1", name: "Read", input: {} }]),
      assistant("m1", [{ type: "tool_use", id: "t2", name: "mcp__leveret__leveret_scan", input: {} }]),
      { type: "user", parent_tool_use_id: null, message: { role: "user", content: [
        { type: "tool_result", tool_use_id: "t1", content: "ok" },
        { type: "tool_result", tool_use_id: "t2", content: "boom", is_error: true },
      ] } },
    )}
process.stdout.write("not json\\n");
${emit(
      assistant("m2", [{ type: "text", text: "Done." }]),
      {
        type: "result", subtype: "success", is_error: false, result: "Done.",
        usage: { input_tokens: 1, cache_read_input_tokens: 2, cache_creation_input_tokens: 3, output_tokens: 4 },
        modelUsage: {
          "claude-haiku-5-5": { inputTokens: 20, cacheReadInputTokens: 300, cacheCreationInputTokens: 40, outputTokens: 7, thinkingTokens: 2 },
          "claude-sonnet-5": { inputTokens: 5, cacheReadInputTokens: 50, cacheCreationInputTokens: 0, outputTokens: 1 },
        },
      },
    )}`);
    const events = await collect((await new ClaudeHarness(fake.command).open(open)).runTurn("x", new AbortController().signal));
    expect(events).toEqual([
      { type: "message", text: "Looking." },
      { type: "tool", name: "Read", status: "started" },
      { type: "tool", name: "mcp__leveret__leveret_scan", status: "started" },
      { type: "tool", name: "Read", status: "completed" },
      { type: "tool", name: "mcp__leveret__leveret_scan", status: "failed" },
      { type: "message", text: "Done." },
      { type: "terminal", status: "completed", usage: { input: 25, cachedInput: 350, cacheWrite: 40, output: 8, reasoning: 2, compactions: [], models: [
        { model: "claude-haiku-5-5", input: 20, cachedInput: 300, cacheWrite: 40, output: 7, reasoning: 2 },
        { model: "claude-sonnet-5", input: 5, cachedInput: 50, cacheWrite: 0, output: 1 },
      ] } },
    ]);
  });

  it("reports each model's context window and largest prompt, the compactions and the weekly quota's first and last share", async () => {
    const call = (id: string, model: string, input: number, read: number, write: number) =>
      ({ type: "assistant", message: { id, model, role: "assistant", content: [], usage: { input_tokens: input, cache_read_input_tokens: read, cache_creation_input_tokens: write, output_tokens: 1 } } });
    const quota = (utilization: number) => ({ type: "rate_limit_event", rate_limit_info: { status: "allowed", unifiedWindows: { seven_day: { utilization, resetsAt: 1_900_000_000 } } } });
    const fake = fakeClaude(emit(
      quota(0.72),
      call("m1", "claude-opus-5-5", 10, 1000, 200),
      { type: "system", subtype: "compact_boundary", compact_metadata: { trigger: "auto", pre_tokens: 812345 } },
      call("m2", "claude-opus-5-5", 5, 90000, 10),
      call("m3", "claude-haiku-5-5", 300, 0, 0),
      quota(0.74),
      { ...success, modelUsage: {
        "claude-opus-5-5": { inputTokens: 15, cacheReadInputTokens: 91000, cacheCreationInputTokens: 210, outputTokens: 2, contextWindow: 1000000 },
        "claude-haiku-5-5": { inputTokens: 300, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, outputTokens: 1, contextWindow: 200000 },
      } },
    ));
    const events = await collect((await new ClaudeHarness(fake.command).open(open)).runTurn("x", new AbortController().signal));
    expect(events.at(-1)).toEqual({ type: "terminal", status: "completed", usage: {
      input: 315, cachedInput: 91000, cacheWrite: 210, output: 3,
      models: [
        { model: "claude-opus-5-5", input: 15, cachedInput: 91000, cacheWrite: 210, output: 2, contextWindow: 1000000, peakContext: 90015 },
        { model: "claude-haiku-5-5", input: 300, cachedInput: 0, cacheWrite: 0, output: 1, contextWindow: 200000, peakContext: 300 },
      ],
      compactions: [812345],
      weeklyQuota: { start: 0.72, end: 0.74 },
      weeklyResetsAt: 1_900_000_000_000,
    } });
  });

  it("splits the calls of a turn without a result per model, each with its largest prompt, and restarts the quota share at a new week", async () => {
    const call = (id: string, model: string, input: number, output: number) =>
      ({ type: "assistant", message: { id, model, role: "assistant", content: [], usage: { input_tokens: input, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: output } } });
    const quota = (utilization: number) => ({ type: "rate_limit_event", rate_limit_info: { status: "allowed", unifiedWindows: { seven_day: { utilization } } } });
    const fake = fakeClaude(`${emit(
      quota(0.99), call("m1", "claude-opus-5-5", 10, 30), quota(0.01), call("m2", "claude-haiku-5-5", 1000000, 1000000), quota(0.02),
      call("m3", "<synthetic>", 0, 0),
      { type: "system", subtype: "compact_boundary", compact_metadata: { pre_tokens: 1.5 } },
    )}\nprocess.exitCode = 1;`);
    const events = await collect((await new ClaudeHarness(fake.command).open(open)).runTurn("x", new AbortController().signal));
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "failed", usage: {
      input: 1000010, cachedInput: 0, cacheWrite: 0, output: 1000030,
      models: [
        { model: "claude-opus-5-5", input: 10, cachedInput: 0, cacheWrite: 0, output: 30, peakContext: 10 },
        { model: "claude-haiku-5-5", input: 1000000, cachedInput: 0, cacheWrite: 0, output: 1000000, peakContext: 1000000 },
      ],
      compactions: [],
      weeklyQuota: { start: 0.01, end: 0.02 },
    } });
  });

  it("falls back to the result's usage when modelUsage is empty, and reports error results as failed", async () => {
    const fake = fakeClaude(`${emit({
      type: "result", subtype: "error_max_turns", is_error: true, errors: ["too many turns"],
      usage: { input_tokens: 1, cache_read_input_tokens: 2, cache_creation_input_tokens: 3, output_tokens: 4 }, modelUsage: {},
    })}\nprocess.exitCode = 1;`);
    const events = await collect((await new ClaudeHarness(fake.command).open(open)).runTurn("x", new AbortController().signal));
    expect(events).toEqual([{ type: "terminal", status: "failed", error: "error_max_turns: too many turns", usage: { input: 1, cachedInput: 2, cacheWrite: 3, output: 4, compactions: [] } }]);
  });

  it("puts the result's usage on the one model the calls ran on, and keeps the calls seen when the result reports no counts", async () => {
    const call = { type: "assistant", message: { id: "m1", model: "claude-opus-5-5", role: "assistant", content: [], usage: { input_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 3 } } };
    const run = async (result: unknown) => collect((await new ClaudeHarness(fakeClaude(`${emit(call, result)}\nprocess.exitCode = 1;`).command).open(open)).runTurn("x", new AbortController().signal));
    const aggregate = { type: "result", subtype: "error_max_turns", is_error: true, usage: { input_tokens: 20, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 9 }, modelUsage: {} };
    expect((await run(aggregate)).at(-1)).toMatchObject({ usage: { input: 20, output: 9, models: [{ model: "claude-opus-5-5", input: 20, output: 9, peakContext: 10 }] } });
    const seen = { input: 10, cachedInput: 0, cacheWrite: 0, output: 3, models: [{ model: "claude-opus-5-5", input: 10, output: 3, peakContext: 10 }] };
    expect((await run({ type: "result", subtype: "error_during_execution", is_error: true })).at(-1)).toMatchObject({ usage: seen });
    const zeros = { type: "result", subtype: "error_during_execution", is_error: true, usage: { input_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 0 }, modelUsage: {} };
    expect((await run(zeros)).at(-1)).toMatchObject({ usage: seen });
  });

  it("reports a turn whose only call is a zero-count synthetic message as unreported", async () => {
    const synthetic = { type: "assistant", message: { id: "m1", model: "<synthetic>", role: "assistant", content: [], usage: { input_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 0 } } };
    const events = await collect((await new ClaudeHarness(fakeClaude(`${emit(synthetic)}\nprocess.exitCode = 1;`).command).open(open)).runTurn("x", new AbortController().signal));
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "failed", usage: { unreported: true } });
  });

  it("reads a weekly share past the cap as the whole quota", async () => {
    const over = { type: "rate_limit_event", rate_limit_info: { status: "rejected", rateLimitType: "seven_day", unifiedWindows: { seven_day: { utilization: 1.2, resetsAt: 1_900_000_000 } } } };
    const events = await collect((await new ClaudeHarness(fakeClaude(emit(over, success)).command).open(open)).runTurn("x", new AbortController().signal));
    expect(events.at(-1)).toMatchObject({ usage: { weeklyQuota: { start: 1, end: 1 }, weeklyResetsAt: 1_900_000_000_000 } });
  });

  it("drops an earlier reading's reset when a new week's share comes without one", async () => {
    const quota = (utilization: number, resetsAt?: number) => ({ type: "rate_limit_event", rate_limit_info: { status: "allowed", unifiedWindows: { seven_day: { utilization, ...(resetsAt ? { resetsAt } : {}) } } } });
    const events = await collect((await new ClaudeHarness(fakeClaude(emit(quota(0.8, 1_900_000_000), quota(0.1), success)).command).open(open)).runTurn("x", new AbortController().signal));
    expect(events.at(-1)).toMatchObject({ usage: { weeklyQuota: { start: 0.1, end: 0.1 } } });
    expect((events.at(-1) as { usage: object }).usage).not.toHaveProperty("weeklyResetsAt");
    // a later reading of the same week without a reset keeps the week's
    const same = await collect((await new ClaudeHarness(fakeClaude(emit(quota(0.4, 1_900_000_000), quota(0.45), success)).command).open(open)).runTurn("x", new AbortController().signal));
    expect(same.at(-1)).toMatchObject({ usage: { weeklyQuota: { start: 0.4, end: 0.45 }, weeklyResetsAt: 1_900_000_000_000 } });
    // the week's reset reported flat beside a nested share, or alone in a later event, counts
    const tagged = { type: "rate_limit_event", rate_limit_info: { status: "allowed", rateLimitType: "seven_day", resetsAt: 1_900_000_000, unifiedWindows: { seven_day: { utilization: 0.3 } } } };
    const resetOnly = { type: "rate_limit_event", rate_limit_info: { status: "allowed", unifiedWindows: { seven_day: { resetsAt: 1_900_000_000 } } } };
    for (const events of [[tagged], [quota(0.3), resetOnly]]) {
      const read = await collect((await new ClaudeHarness(fakeClaude(emit(...events, success)).command).open(open)).runTurn("x", new AbortController().signal));
      expect(read.at(-1)).toMatchObject({ usage: { weeklyQuota: { end: 0.3 }, weeklyResetsAt: 1_900_000_000_000 } });
    }
    // nor does it take the reset of the window reported flat beside it, which is another one's
    const flat = { type: "rate_limit_event", rate_limit_info: { status: "allowed", rateLimitType: "five_hour", resetsAt: 1_900_000_000, unifiedWindows: { seven_day: { utilization: 0.3 } } } };
    const other = await collect((await new ClaudeHarness(fakeClaude(emit(flat, success)).command).open(open)).runTurn("x", new AbortController().signal));
    expect((other.at(-1) as { usage: object }).usage).not.toHaveProperty("weeklyResetsAt");
  });

  it("reads a weekly share and its reset reported flat beside their window type", async () => {
    const flat = { type: "rate_limit_event", rate_limit_info: { status: "allowed_warning", rateLimitType: "seven_day", utilization: 0.92, resetsAt: 1_900_000_000 } };
    const events = await collect((await new ClaudeHarness(fakeClaude(emit(flat, success)).command).open(open)).runTurn("x", new AbortController().signal));
    expect(events.at(-1)).toMatchObject({ usage: { weeklyQuota: { start: 0.92, end: 0.92 }, weeklyResetsAt: 1_900_000_000_000 } });
  });

  it("reports an exit without a result as failed, with the stderr tail and the usage seen so far", async () => {
    const fake = fakeClaude(`${emit(assistant("m1", [{ type: "text", text: "hi" }]))}
process.stderr.write("x".repeat(5000) + "boom at the end");
process.exitCode = 1;`);
    const events = await collect((await new ClaudeHarness(fake.command).open(open)).runTurn("x", new AbortController().signal));
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ type: "terminal", status: "failed", usage: { input: 10, cachedInput: 100, cacheWrite: 5, output: 3, compactions: [] } });
    const error = (events[1] as { error: string }).error;
    expect(error.startsWith("claude exited with code 1\n")).toBe(true);
    expect(error.endsWith("boom at the end")).toBe(true);
  });

  it("reports a success result flagged is_error as failed, with its text", async () => {
    const fake = fakeClaude(emit({ ...success, is_error: true, result: "Invalid API key" }));
    const events = await collect((await new ClaudeHarness(fake.command).open(open)).runTurn("x", new AbortController().signal));
    expect(events).toEqual([{ type: "terminal", status: "failed", error: "Invalid API key", usage: { input: 1, cachedInput: 2, cacheWrite: 3, output: 4, compactions: [] } }]);
  });

  it("marks rate_limit_event rejected and HTTP 429 results as rate-limited failures, and an allowed event as no failure", async () => {
    const allowed = fakeClaude(emit({ type: "rate_limit_event", rate_limit_info: { status: "allowed", rateLimitType: "seven_day" } }, success));
    expect(await collect((await new ClaudeHarness(allowed.command).open(open)).runTurn("x", new AbortController().signal)))
      .toEqual([{ type: "terminal", status: "completed", usage: { input: 1, cachedInput: 2, cacheWrite: 3, output: 4, compactions: [] } }]);

    const rejected = fakeClaude(emit({ type: "rate_limit_event", rate_limit_info: { status: "rejected", rateLimitType: "five_hour" } }, { ...success, is_error: true, result: "You've hit your limit" }));
    expect(await collect((await new ClaudeHarness(rejected.command).open(open)).runTurn("x", new AbortController().signal)))
      .toEqual([{ type: "terminal", status: "failed", error: "Claude API rate limit rejected (five_hour)\nYou've hit your limit", rateLimited: "long", usage: { input: 1, cachedInput: 2, cacheWrite: 3, output: 4, compactions: [] } }]);

    // a run that went on past the rejection, as with usage credits, succeeded
    const went = fakeClaude(emit({ type: "rate_limit_event", rate_limit_info: { status: "rejected", rateLimitType: "five_hour" } }, success));
    expect(await collect((await new ClaudeHarness(went.command).open(open)).runTurn("x", new AbortController().signal)))
      .toEqual([{ type: "terminal", status: "completed", usage: { input: 1, cachedInput: 2, cacheWrite: 3, output: 4, compactions: [] } }]);

    const http429 = fakeClaude(emit({ ...success, is_error: true, api_error_status: 429, result: "overloaded" }));
    expect(await collect((await new ClaudeHarness(http429.command).open(open)).runTurn("x", new AbortController().signal)))
      .toEqual([{ type: "terminal", status: "failed", error: "overloaded", rateLimited: "capacity", usage: { input: 1, cachedInput: 2, cacheWrite: 3, output: 4, compactions: [] } }]);

    const noResult = fakeClaude(emit({ type: "rate_limit_event", rate_limit_info: { status: "rejected" } }));
    expect(await collect((await new ClaudeHarness(noResult.command).open(open)).runTurn("x", new AbortController().signal)))
      .toEqual([{ type: "terminal", status: "failed", error: "Claude API rate limit rejected", rateLimited: "long", usage: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0, unreported: true, compactions: [] } }]);

    // An abort (such as submitGraceMs) after a rate_limit_event rejection still reports the limit.
    const abortedAfterReject = fakeClaude(`${emit({ type: "rate_limit_event", rate_limit_info: { status: "rejected", rateLimitType: "five_hour" } }, assistant("m1", [{ type: "tool_use", id: "t1", name: "Grep", input: {} }]))}
process.on("SIGTERM", () => {});
setInterval(() => {}, 1000);`);
    const abort = new AbortController();
    const abortEvents: HarnessEvent[] = [];
    for await (const event of (await new ClaudeHarness(abortedAfterReject.command, 100).open(open)).runTurn("x", abort.signal)) {
      abortEvents.push(event);
      if (event.type === "tool") abort.abort();
    }
    expect(abortEvents.at(-1)).toMatchObject({ type: "terminal", status: "failed", rateLimited: "long", error: expect.stringContaining("Claude API rate limit rejected (five_hour)") });
  });

  it("tells a lack of capacity from a short and a long limit on the account", () => {
    const kinds = {
      capacity: ["Selected model is at capacity", "Overloaded", "API Error: 529", "503 The model is overloaded", "You've hit your usage limit\nSelected model is at capacity"],
      short: ["429 Too Many Requests", "Rate limit reached. Please try again in 6m0s", "Error 429, Status: RESOURCE_EXHAUSTED, Message: Quota exceeded for quota metric 'Requests' and limit 'Requests per minute'", "Quota exceeded for quota metric 'Requests' and limit 'Requests per minute'", "429 Quota exceeded for generate_content_requests_per_minute_per_project", "You exceeded your current quota\nPlease retry in 850.1ms", "You exceeded your current quota. Please retry in 1m5s"],
      long: ["insufficient_quota", "You exceeded your current quota\nquotaId: GenerateRequestsPerDayPerProject\nPlease retry in 35.2s", "You exceeded your current quota", "You've hit your usage limit. Try again in 3 days.", "You've hit your session limit · resets 3pm (UTC)"],
    };
    for (const [kind, errors] of Object.entries(kinds)) for (const error of errors) expect(limitOf(error), error).toBe(kind);
  });

  it("classifies provider rate-limit and quota error codes accurately without matching ordinary paths", () => {
    for (const hit of ["rate_limit_exceeded", "rate_limit_error", "insufficient_quota", "quota_exceeded", "resource-exhausted", "HTTP/1.1 429", '{"status": 429}', "Error: 429"]) {
      expect(limitOf(hit), hit).toBeDefined();
    }
    for (const miss of ["Error: failed to read docs/rate-limit.md", "invalid API key", "the rate limiter dropped a token"]) {
      expect(limitOf(miss), miss).toBeUndefined();
    }
  });

  it("skips non-object lines and messages without content or usage", async () => {
    const fake = fakeClaude(`process.stdout.write("null\\n42\\n");\n${emit({ type: "assistant", message: { id: "m" } }, { type: "user", message: {} }, { type: "assistant" }, success)}`);
    const events = await collect((await new ClaudeHarness(fake.command).open(open)).runTurn("x", new AbortController().signal));
    expect(events).toEqual([{ type: "terminal", status: "completed", usage: { input: 1, cachedInput: 2, cacheWrite: 3, output: 4, compactions: [] } }]);
    const bare = fakeClaude(emit({ type: "result", subtype: "success", is_error: false }));
    expect(await collect((await new ClaudeHarness(bare.command).open(open)).runTurn("x", new AbortController().signal)))
      .toEqual([{ type: "terminal", status: "completed", usage: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0, unreported: true, compactions: [] } }]);
  });

  it("survives EPIPE when claude exits before reading a large prompt", async () => {
    const command = join(dir, "early-exit.sh");
    writeFileSync(command, "#!/bin/sh\nexit 3\n");
    chmodSync(command, 0o755);
    const events = await collect((await new ClaudeHarness(command).open(open)).runTurn("y".repeat(4_000_000), new AbortController().signal));
    expect(events).toEqual([expect.objectContaining({ type: "terminal", status: "failed", error: "claude exited with code 3" })]);
  });

  it("reports a clean exit without a result as failed", async () => {
    const events = await collect((await new ClaudeHarness(fakeClaude("").command).open(open)).runTurn("x", new AbortController().signal));
    expect(events).toEqual([{ type: "terminal", status: "failed", error: "Claude Code ended without a result", usage: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0, unreported: true, compactions: [] } }]);
  });

  it("reports a missing binary as failed", async () => {
    const events = await collect((await new ClaudeHarness(join(dir, "no-such-claude")).open(open)).runTurn("x", new AbortController().signal));
    expect(events).toEqual([expect.objectContaining({ type: "terminal", status: "failed", error: expect.stringContaining("ENOENT") })]);
  });

  const hang = `
process.on("SIGTERM", () => {});
${emit(assistant("m1", [{ type: "tool_use", id: "t1", name: "Grep", input: {} }]))}
setInterval(() => {}, 1000);
`;
  const isAlive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

  it("ends an aborted turn as interrupted, with the usage seen so far, and kills a child that ignores SIGTERM", async () => {
    const fake = fakeClaude(hang);
    const signal = new AbortController();
    const events: HarnessEvent[] = [];
    for await (const event of (await new ClaudeHarness(fake.command, 100).open(open)).runTurn("x", signal.signal)) {
      events.push(event);
      if (event.type === "tool") signal.abort();
    }
    expect(events).toEqual([
      { type: "tool", name: "Grep", status: "started" },
      { type: "terminal", status: "interrupted", usage: { input: 10, cachedInput: 100, cacheWrite: 5, output: 3, compactions: [] } },
    ]);
    expect(isAlive(fake.record().pid)).toBe(false);
  });

  it("interrupts a turn whose signal is already aborted", async () => {
    const fake = fakeClaude(hang);
    const signal = new AbortController();
    signal.abort();
    const events = await collect((await new ClaudeHarness(fake.command, 100).open(open)).runTurn("x", signal.signal));
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "interrupted" });
  });

  // The child marks when its stdout has closed, so the test cancels it only then, however slowly it starts.
  const closedStdout = `process.on("SIGTERM", () => {}); process.stdout.end(() => writeFileSync(process.argv[1] + ".closed", "")); setInterval(() => {}, 1000);`;
  const stdoutClosed = (fake: { command: string }) => vi.waitFor(() => { if (!existsSync(`${fake.command}.closed`)) throw new Error("stdout open"); }, { timeout: 10_000 });

  it("still aborts a child that closed its stdout but keeps running", async () => {
    const fake = fakeClaude(closedStdout);
    const signal = new AbortController();
    const events = collect((await new ClaudeHarness(fake.command, 100).open(open)).runTurn("x", signal.signal));
    await stdoutClosed(fake);
    signal.abort();
    expect((await events).at(-1)).toMatchObject({ type: "terminal", status: "interrupted" });
    expect(isAlive(fake.record().pid)).toBe(false);
  });

  it("closes a child that closed its stdout but keeps running", async () => {
    const fake = fakeClaude(closedStdout);
    const session = await new ClaudeHarness(fake.command, 100).open(open);
    const events = collect(session.runTurn("x", new AbortController().signal));
    await stdoutClosed(fake);
    void session.close();
    expect((await events).at(-1)).toMatchObject({ type: "terminal", status: "interrupted" });
    expect(isAlive(fake.record().pid)).toBe(false);
  });

  it("interrupts a running turn on close", async () => {
    const fake = fakeClaude(hang);
    const session = await new ClaudeHarness(fake.command, 100).open(open);
    const events: HarnessEvent[] = [];
    for await (const event of session.runTurn("x", new AbortController().signal)) {
      events.push(event);
      if (event.type === "tool") await session.close();
    }
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "interrupted" });
    expect(isAlive(fake.record().pid)).toBe(false);
  });

  it("kills the child when the consumer stops iterating early", async () => {
    const fake = fakeClaude(hang);
    for await (const event of (await new ClaudeHarness(fake.command, 100).open(open)).runTurn("x", new AbortController().signal)) {
      if (event.type === "tool") break;
    }
    const pid = fake.record().pid;
    for (let i = 0; i < 50 && isAlive(pid); i++) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(isAlive(pid)).toBe(false);
  });

  it("starts claude through the launcher", async () => {
    const fake = fakeClaude(emit(success));
    const calls: Array<{ command: string; cwd: string }> = [];
    const launcher: ProcessLauncher = {
      spawn: (command, args, options) => { calls.push({ command, cwd: options.cwd }); return localLauncher.spawn(command, args, options); },
    };
    const events = await collect((await new ClaudeHarness(fake.command, 5_000, launcher).open(open)).runTurn("x", new AbortController().signal));
    expect(events.at(-1)).toMatchObject({ type: "terminal", status: "completed" });
    expect(calls).toEqual([{ command: fake.command, cwd: dir }]);
    const argv = fake.record().argv;
    expect(argv).toContain("bypassPermissions");
    expect(argv).toContain("--disallowedTools=Read(//home/leveret/.claude/**),Read(//proc/**),Read(//dev/fd/**)");
  });
});

describe("Claude Code with web access off", () => {
  it("disallows WebFetch and WebSearch while keeping the Read denies", () => {
    const args = claudeArgs({ ...open, web: "off" });
    expect(args).toContain("--disallowedTools=WebFetch,WebSearch,Read(//home/leveret/.claude/**),Read(//proc/**),Read(//dev/fd/**)");
  });
});
