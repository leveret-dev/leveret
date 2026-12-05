import type { Options, query as sdkQuery } from "@anthropic-ai/claude-agent-sdk";
import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import type { HarnessEvent, HarnessOpenOptions, ProcessLauncher } from "../src/runner/harness.js";
import { ClaudeHarness, claudeQueryOptions } from "../src/runner/harness-claude.js";

const open: HarnessOpenOptions = {
  cwd: "/home/leveret/work",
  home: "/home/leveret",
  model: "claude-haiku-5-5",
  effort: "low",
  mcp: { command: "/usr/bin/node", args: ["/opt/leveret/mcp-stdio.js"], env: { LEVERET_MCP_SOCKET: "/run/leveret/mcp.sock", LEVERET_MCP_TOKEN: "t" } },
  env: { PATH: "/usr/bin", ANTHROPIC_API_KEY: "k" },
};

/** A fake `query` that records its call and replays the given messages, or blocks until aborted. */
function fakeQuery(messages: unknown[], opts: { hangUntilAbort?: boolean } = {}) {
  const calls: Array<{ prompt: unknown; options: Options }> = [];
  const query = ((params: { prompt: unknown; options: Options }) => {
    calls.push(params);
    return (async function* () {
      for (const message of messages) yield message;
      if (opts.hangUntilAbort) {
        const signal = params.options.abortController!.signal;
        if (!signal.aborted) await new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }));
        throw new Error("Claude Code process aborted by user");
      }
    })();
  }) as unknown as typeof sdkQuery;
  return { query, calls };
}

async function collect(events: AsyncIterable<HarnessEvent>): Promise<HarnessEvent[]> {
  const out: HarnessEvent[] = [];
  for await (const event of events) out.push(event);
  return out;
}

const assistant = (id: string, content: unknown[], usage = { input_tokens: 10, cache_read_input_tokens: 100, cache_creation_input_tokens: 5, output_tokens: 3 }) =>
  ({ type: "assistant", parent_tool_use_id: null, message: { id, role: "assistant", content, usage } });

describe("ClaudeHarness", () => {
  it("passes isolation settings, the replaced environment, the MCP server and the tool lists", async () => {
    const { query, calls } = fakeQuery([]);
    const session = await new ClaudeHarness(query).open({ ...open, readable: ["/run/work", "/src/repo"] });
    await collect(session.runTurn("review", new AbortController().signal));
    expect(calls).toHaveLength(1);
    const { prompt, options } = calls[0];
    expect(prompt).toBe("review");
    const { abortController, stderr, disallowedTools, ...rest } = options;
    expect(abortController).toBeInstanceOf(AbortController);
    expect(typeof stderr).toBe("function");
    expect(rest).toEqual({
      cwd: "/home/leveret/work",
      model: "claude-haiku-5-5",
      effort: "low",
      systemPrompt: { type: "preset", preset: "claude_code" },
      settingSources: ["user"],
      strictMcpConfig: true,
      persistSession: false,
      permissionMode: "dontAsk",
      mcpServers: { leveret: { type: "stdio", command: "/usr/bin/node", args: ["/opt/leveret/mcp-stdio.js"], env: { LEVERET_MCP_SOCKET: "/run/leveret/mcp.sock", LEVERET_MCP_TOKEN: "t" } } },
      // Exactly these built-ins load; on the host the file tools may read only work/, the checkout and the docs.
      tools: ["Read", "Grep", "Glob", "WebFetch", "WebSearch", "ToolSearch"],
      allowedTools: ["Read(//run/work)", "Read(//run/work/**)", "Read(//src/repo)", "Read(//src/repo/**)", "WebFetch", "WebSearch", "mcp__leveret__*"],
      env: {
        PATH: "/usr/bin",
        ANTHROPIC_API_KEY: "k",
        HOME: "/home/leveret",
        CLAUDE_CONFIG_DIR: "/home/leveret/.claude",
        DISABLE_AUTOUPDATER: "1",
        CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
        ENABLE_CLAUDEAI_MCP_SERVERS: "false",
      },
    });
    // The login directory and /proc (the processes' environments) are denied by path: `//` marks an absolute path in a permission rule.
    expect(disallowedTools).toEqual(["Read(//home/leveret/.claude/**)", "Read(//proc/**)", "Read(//dev/fd/**)"]);
  });

  it("blocks Claude's stop with the reminder onStop returns, through an SDK hook, and adds none without onStop", async () => {
    const reminders = ["submit now", undefined];
    const options = claudeQueryOptions({ ...open, onStop: () => reminders.shift() }, new AbortController(), () => {});
    const stop = options.hooks!.Stop![0]!.hooks[0]!;
    const call = () => stop({ hook_event_name: "Stop", stop_hook_active: false } as never, undefined, { signal: new AbortController().signal });
    expect(await call()).toEqual({ decision: "block", reason: "submit now" });
    expect(await call()).toEqual({});
    expect(claudeQueryOptions(open, new AbortController(), () => {}).hooks).toBeUndefined();
  });

  it("leaves effort unset when none is given", async () => {
    const { query, calls } = fakeQuery([]);
    await collect((await new ClaudeHarness(query).open({ ...open, effort: undefined })).runTurn("x", new AbortController().signal));
    expect(calls[0].options).not.toHaveProperty("effort");
  });

  it("maps tool calls, results, text and the result message, summing usage over models", async () => {
    const { query } = fakeQuery([
      { type: "system", subtype: "init" },
      assistant("m1", [{ type: "text", text: "Looking." }]),
      assistant("m1", [{ type: "tool_use", id: "t1", name: "Read", input: {} }]),
      assistant("m1", [{ type: "tool_use", id: "t2", name: "mcp__leveret__leveret_scan", input: {} }]),
      { type: "user", parent_tool_use_id: null, message: { role: "user", content: [
        { type: "tool_result", tool_use_id: "t1", content: "ok" },
        { type: "tool_result", tool_use_id: "t2", content: "boom", is_error: true },
      ] } },
      assistant("m2", [{ type: "text", text: "Done." }]),
      {
        type: "result", subtype: "success", is_error: false, result: "Done.",
        usage: { input_tokens: 1, cache_read_input_tokens: 2, cache_creation_input_tokens: 3, output_tokens: 4 },
        modelUsage: {
          "claude-haiku-5-5": { inputTokens: 20, cacheReadInputTokens: 300, cacheCreationInputTokens: 40, outputTokens: 7, thinkingTokens: 2 },
          "claude-sonnet-5": { inputTokens: 5, cacheReadInputTokens: 50, cacheCreationInputTokens: 0, outputTokens: 1 },
        },
      },
    ]);
    const events = await collect((await new ClaudeHarness(query).open(open)).runTurn("x", new AbortController().signal));
    expect(events).toEqual([
      { type: "message", text: "Looking." },
      { type: "tool", name: "Read", status: "started" },
      { type: "tool", name: "mcp__leveret__leveret_scan", status: "started" },
      { type: "tool", name: "Read", status: "completed" },
      { type: "tool", name: "mcp__leveret__leveret_scan", status: "failed" },
      { type: "message", text: "Done." },
      { type: "terminal", status: "completed", usage: { input: 25, cachedInput: 350, cacheWrite: 40, output: 8, reasoning: 2 } },
    ]);
  });

  it("falls back to the result's usage when modelUsage is empty, and reports error results as failed", async () => {
    const { query } = fakeQuery([{
      type: "result", subtype: "error_max_turns", is_error: true, errors: ["too many turns"],
      usage: { input_tokens: 1, cache_read_input_tokens: 2, cache_creation_input_tokens: 3, output_tokens: 4 }, modelUsage: {},
    }]);
    const events = await collect((await new ClaudeHarness(query).open(open)).runTurn("x", new AbortController().signal));
    expect(events).toEqual([{ type: "terminal", status: "failed", error: "error_max_turns: too many turns", usage: { input: 1, cachedInput: 2, cacheWrite: 3, output: 4 } }]);
  });

  it("ends an aborted turn as interrupted, with the usage of the API calls seen so far", async () => {
    const { query, calls } = fakeQuery([assistant("m1", [{ type: "tool_use", id: "t1", name: "Grep", input: {} }])], { hangUntilAbort: true });
    const signal = new AbortController();
    const events: HarnessEvent[] = [];
    for await (const event of (await new ClaudeHarness(query).open(open)).runTurn("x", signal.signal)) {
      events.push(event);
      if (event.type === "tool") signal.abort();
    }
    expect(calls[0].options.abortController!.signal.aborted).toBe(true);
    expect(events.at(-1)).toEqual({ type: "terminal", status: "interrupted", usage: { input: 10, cachedInput: 100, cacheWrite: 5, output: 3 } });
  });

  it("reports a crash without a result as failed", async () => {
    const query = (() => (async function* () { throw new Error("spawn claude ENOENT"); })()) as unknown as typeof sdkQuery;
    const events = await collect((await new ClaudeHarness(query).open(open)).runTurn("x", new AbortController().signal));
    expect(events).toEqual([{ type: "terminal", status: "failed", error: "spawn claude ENOENT", usage: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 } }]);
  });

  it("starts the claude CLI through the launcher, forwarding its stderr", async () => {
    const { query, calls } = fakeQuery([]);
    const spawned: Array<{ command: string; args: string[]; cwd: string; env: Record<string, string> }> = [];
    const stderr = new PassThrough();
    const child = { stderr } as unknown as ReturnType<ProcessLauncher["spawn"]>;
    const launcher: ProcessLauncher = { contained: true, spawn: (command, args, options) => { spawned.push({ command, args, ...options }); return child; } };
    await collect((await new ClaudeHarness(query, launcher).open(open)).runTurn("x", new AbortController().signal));
    const options = calls[0].options;
    expect(options.pathToClaudeCodeExecutable).toBe("claude");
    // The container's mounts confine the file tools.
    expect(options.allowedTools).toEqual(["Read", "Grep", "Glob", "WebFetch", "WebSearch", "mcp__leveret__*"]);
    expect(options.disallowedTools).toEqual(["Read(//home/leveret/.claude/**)", "Read(//proc/**)", "Read(//dev/fd/**)"]);
    const seen: string[] = [];
    const wrapped = claudeQueryOptions(open, new AbortController(), (data) => seen.push(data), launcher);
    expect(wrapped.spawnClaudeCodeProcess!({ command: "claude", args: ["--print"], cwd: "/home/leveret/work", env: { A: "1", B: undefined }, signal: new AbortController().signal })).toBe(child);
    expect(spawned).toEqual([{ command: "claude", args: ["--print"], cwd: "/home/leveret/work", env: { A: "1" } }]);
    stderr.write("boom");
    await new Promise((resolve) => setImmediate(resolve));
    expect(seen).toEqual(["boom"]);
  });

  it("leaves the SDK's own spawn in place without a launcher", async () => {
    const { query, calls } = fakeQuery([]);
    await collect((await new ClaudeHarness(query).open(open)).runTurn("x", new AbortController().signal));
    expect(calls[0].options).not.toHaveProperty("spawnClaudeCodeProcess");
    expect(calls[0].options).not.toHaveProperty("pathToClaudeCodeExecutable");
  });
});

describe("Claude Code with web access off", () => {
  it("loads and allows neither WebFetch nor WebSearch, in the container or on the host", () => {
    for (const contained of [true, false]) {
      const options = claudeQueryOptions({ ...open, web: "off" }, new AbortController(), () => {}, { contained, spawn: () => { throw new Error("unused"); } });
      expect(options.tools).toEqual(["Read", "Grep", "Glob", "ToolSearch"]);
      expect(options.allowedTools!.filter((rule) => /^Web/.test(rule))).toEqual([]);
    }
  });
});
