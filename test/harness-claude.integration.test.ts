import { spawn, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ClaudeHarness } from "../src/runner/harness-claude.js";
import type { HarnessEvent } from "../src/runner/harness.js";
import { prepareRun, type RunDir } from "../src/runner/run-dir.js";
import { MOCK_PROVIDER_SCRIPT, mockRequests } from "./mock-provider.js";

// Runs the `claude` on the host's PATH against a mock provider on loopback to verify CLI flag and hook behavior.
const installed = spawnSync("claude", ["--version"], { stdio: "ignore", env: { PATH: process.env.PATH, HOME: tmpdir(), DISABLE_AUTOUPDATER: "1" } }).status === 0;

const cleanup: string[] = [];
let run: RunDir | undefined;
afterAll(async () => {
  await run?.remove();
  for (const dir of cleanup) await rm(dir, { recursive: true, force: true });
});

describe.skipIf(!installed)("Claude Code CLI integration", () => {
  it("reads the checkout, blocks CLAUDE_CONFIG_DIR under bypassPermissions, and keeps native Bash and Agent tools", async () => {
    const checkout = await mkdtemp(join(tmpdir(), "leveret-claude-checkout-"));
    cleanup.push(checkout);
    run = await prepareRun({ harness: "claude", checkout });
    await writeFile(join(run.work, "project", "README.md"), "INSIDE_CONTENT\n");
    await mkdir(join(run.home, ".claude"), { recursive: true });
    await writeFile(join(run.home, ".claude", "secret.txt"), "CONFIG_SECRET\n");

    const steps = [
      ["Read", { file_path: join(run.work, "project", "README.md") }],
      ["Read", { file_path: join(run.home, ".claude", "secret.txt") }],
    ];
    const mock = spawn(process.execPath, ["-e", MOCK_PROVIDER_SCRIPT], { env: { MOCK_PORT: "0", MOCK_STEPS: JSON.stringify(steps) }, stdio: ["ignore", "pipe", "pipe"] });
    let captured = "";
    mock.stdout.setEncoding("utf8").on("data", (data: string) => { captured += data; });
    const port = await new Promise<string>((resolve) => mock.stderr.setEncoding("utf8").once("data", (data: string) => resolve(data.trim().split(" ")[1]!)));
    try {
      const session = await new ClaudeHarness().open({
        cwd: run.work,
        home: run.home,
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
    const deferred = /to load tool schemas before calling them:\\n((?:[^\s\\]+\\n)+)/.exec(body)?.[1]!.split("\\n").filter(Boolean) ?? [];
    const offered = new Set([...listed, ...deferred]);
    for (const tool of ["Read", "Bash", "Agent"]) expect(offered.has(tool), `${tool} not in ${JSON.stringify([...offered].sort())}`).toBe(true);
    expect(body).toContain("INSIDE_CONTENT");
    expect(body).not.toContain("CONFIG_SECRET");
  });

  it("continues a turn that stops without the submitted flag once, with the reminder, and leaves one with the flag alone", async () => {
    const checkout = await mkdtemp(join(tmpdir(), "leveret-claude-checkout-"));
    cleanup.push(checkout);
    const reminderRun = await prepareRun({ harness: "claude", checkout });
    cleanup.push(reminderRun.dir);
    const flag = join(reminderRun.mcpDir, "p1.sock.submitted");
    const turn = async () => {
      const mock = spawn(process.execPath, ["-e", MOCK_PROVIDER_SCRIPT], { env: { MOCK_PORT: "0" }, stdio: ["ignore", "pipe", "pipe"] });
      let captured = "";
      mock.stdout.setEncoding("utf8").on("data", (data: string) => { captured += data; });
      const port = await new Promise<string>((resolve) => mock.stderr.setEncoding("utf8").once("data", (data: string) => resolve(data.trim().split(" ")[1]!)));
      try {
        const session = await new ClaudeHarness().open({
          cwd: reminderRun.work,
          home: reminderRun.home,
          model: "claude-sonnet-4-5",
          mcp: { command: "false", args: [], env: {} },
          env: { PATH: process.env.PATH!, ANTHROPIC_API_KEY: "sk-dummy", ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" },
          reminder: { flag, prompt: "REMINDER_TEXT call the submission tool" },
        });
        const events: HarnessEvent[] = [];
        for await (const event of session.runTurn("MOCK_PROMPT_MARK review", AbortSignal.timeout(90_000))) events.push(event);
        await session.close();
        expect(events.at(-1)).toMatchObject({ type: "terminal", status: "completed" });
      } finally {
        mock.kill();
      }
      return mockRequests(captured).filter((request) => request.url.startsWith("/v1/messages") && request.body.includes("MOCK_PROMPT_MARK"));
    };

    // No flag: the first stop is blocked with the reminder, and the stop after it (stop_hook_active) is not.
    const reminded = await turn();
    expect(reminded).toHaveLength(2);
    expect(reminded[0]!.body).not.toContain("REMINDER_TEXT");
    expect(reminded[1]!.body).toContain("REMINDER_TEXT call the submission tool");

    await writeFile(flag, "");
    const submitted = await turn();
    expect(submitted).toHaveLength(1);
    expect(submitted[0]!.body).not.toContain("REMINDER_TEXT");
  });
});
