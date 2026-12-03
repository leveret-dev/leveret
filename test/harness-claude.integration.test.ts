import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ClaudeHarness } from "../src/runner/harness-claude.js";
import type { HarnessEvent } from "../src/runner/harness.js";
import { prepareRun, type RunDir } from "../src/runner/run-dir.js";
import { MOCK_PROVIDER_SCRIPT, mockRequests } from "./mock-provider.js";

// Runs the SDK's bundled Claude Code CLI on the host (`--sandbox=none`) against a mock provider on loopback.
const bundled = (() => {
  try {
    const sdk = dirname(createRequire(import.meta.url).resolve("@anthropic-ai/claude-agent-sdk"));
    return existsSync(join(sdk, "..", `claude-agent-sdk-${process.platform}-${process.arch}`));
  } catch { return false; }
})();

const cleanup: string[] = [];
let run: RunDir | undefined;
afterAll(async () => {
  await run?.remove();
  for (const dir of cleanup) await rm(dir, { recursive: true, force: true });
});

describe.skipIf(!bundled)("Claude Code with --sandbox=none", () => {
  it("reads the checkout but not host files outside it, and offers only the read-only built-ins", async () => {
    const checkout = await mkdtemp(join(tmpdir(), "leveret-claude-checkout-"));
    const outside = await mkdtemp(join(tmpdir(), "leveret-claude-outside-"));
    cleanup.push(checkout, outside);
    await writeFile(join(checkout, "README.md"), "INSIDE_CONTENT\n");
    await writeFile(join(outside, "secret.txt"), "OUTSIDE_CONTENT\n");
    await mkdir(join(outside, "sub"));
    await writeFile(join(outside, "sub", "found.glob"), "x\n");
    run = await prepareRun({ harness: "claude", checkout, sandbox: "none" });

    const steps = [
      ["Read", { file_path: join(run.work, "project", "README.md") }],
      ["Read", { file_path: join(outside, "secret.txt") }],
      ["Grep", { pattern: "OUTSIDE_C.NTENT", path: outside, output_mode: "content" }],
      ["Glob", { pattern: "**/*.glob", path: outside }],
    ];
    const mock = spawn(process.execPath, ["-e", MOCK_PROVIDER_SCRIPT], { env: { MOCK_PORT: "0", MOCK_STEPS: JSON.stringify(steps) }, stdio: ["ignore", "pipe", "pipe"] });
    let captured = "";
    mock.stdout.setEncoding("utf8").on("data", (data: string) => { captured += data; });
    const port = await new Promise<string>((resolve) => mock.stderr.setEncoding("utf8").once("data", (data: string) => resolve(data.trim().split(" ")[1]!)));
    try {
      const session = await new ClaudeHarness().open({
        cwd: run.harness.cwd,
        home: run.harness.home,
        readable: run.harness.readable,
        model: "claude-sonnet-4-5",
        mcp: { command: "false", args: [], env: {} },
        env: { PATH: process.env.PATH!, ANTHROPIC_API_KEY: "sk-dummy", ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" },
      });
      const events: HarnessEvent[] = [];
      for await (const event of session.runTurn("MOCK_PROMPT_MARK review", AbortSignal.timeout(90_000))) events.push(event);
      await session.close();
      expect(events.at(-1)).toMatchObject({ type: "terminal", status: "completed" });
    } finally {
      mock.kill();
    }
    const main = mockRequests(captured).filter((request) => request.url.startsWith("/v1/messages") && request.body.includes("MOCK_PROMPT_MARK"));
    const body = main.at(-1)!.body;
    // The built-ins offered: the request's tools, and the deferred ones listed by name for ToolSearch.
    const listed = (JSON.parse(body) as { tools: Array<{ name: string }> }).tools.map((tool) => tool.name);
    const deferred = /to load tool schemas before calling them:\\n((?:\w+\\n)+)/.exec(body)?.[1]!.split("\\n").filter(Boolean) ?? [];
    expect([...listed, ...deferred].filter((name) => name !== "DeferredToolPlaceholder").sort()).toEqual(["Glob", "Grep", "Read", "ToolSearch", "WebFetch", "WebSearch"]);
    expect(body).toContain("INSIDE_CONTENT");
    expect(body).not.toContain("OUTSIDE_CONTENT");
    expect(body).not.toContain("found.glob");
  });
});
