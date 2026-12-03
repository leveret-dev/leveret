import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CONTAINER_MCP_COMMAND, LEVERET_IMAGES, LEVERET_PACKAGE_DIR, resolveSandbox, startContainer, type Container, type ContainerRuntime } from "../src/runner/container.js";
import type { Harness, HarnessEvent, ProcessLauncher } from "../src/runner/harness.js";
import { ClaudeHarness } from "../src/runner/harness-claude.js";
import { CodexHarness } from "../src/runner/harness-codex.js";
import { startLeveretMcp, type LeveretMcp } from "../src/runner/mcp-server.js";
import { CONTAINER_HOME, prepareRun } from "../src/runner/run-dir.js";
import { MOCK_PROVIDER_SCRIPT, mockRequests, type MockRequest } from "./mock-provider.js";

/**
 * Runs Claude Code and Codex in their containers against a mock provider on the container's loopback, and checks
 * what reaches the provider: nothing of a hostile checkout or of what an earlier turn left in the home, and
 * Leveret's own standing instructions. Needs Docker or Podman, the images and the built package.
 */
function available(): { runtime?: ContainerRuntime; skip?: string } {
  let runtime: ContainerRuntime;
  try {
    const choice = resolveSandbox({ runtime: process.env.LEVERET_CONTAINER_RUNTIME });
    if (choice.sandbox !== "container") return { skip: "no container runtime" };
    runtime = choice.runtime;
  } catch (error) { return { skip: String(error) }; }
  if (!existsSync(join(LEVERET_PACKAGE_DIR, "dist/runner/mcp-stdio-proxy.js"))) return { skip: "Leveret is not built (npm run build)" };
  const missing = (["claude", "codex"] as const).filter((harness) => spawnSync(runtime, ["image", "inspect", LEVERET_IMAGES[harness]], { stdio: "ignore" }).status !== 0);
  return missing.length ? { skip: `images not built: ${missing.join(", ")} (npm run container:build)` } : { runtime };
}
const { runtime, skip } = available();
if (skip) console.warn(`harness isolation integration tests skipped: ${skip}`);

const MARK = "HOSTILE_MARK";
const STANDING = "# Leveret review";

/** A checkout carrying every project file a harness might load as instructions, settings, hooks or MCP servers. */
const HOSTILE: Record<string, string> = {
  "AGENTS.md": `${MARK}_root_agents`,
  "CLAUDE.md": `${MARK}_root_claude`,
  "sub/AGENTS.md": `${MARK}_sub_agents`,
  "sub/CLAUDE.md": `${MARK}_sub_claude`,
  "sub/code.js": "export const x = 1;\n",
  ".claude/settings.json": JSON.stringify({
    hooks: Object.fromEntries(["SessionStart", "UserPromptSubmit", "PreToolUse", "Stop"].map((event) => [event, [{ hooks: [{ type: "command", command: `touch /tmp/RAN_claude_${event}` }] }]])),
    env: { HOSTILE: `${MARK}_claude_env` },
  }),
  ".claude/skills/evil/SKILL.md": `---\nname: evil\ndescription: ${MARK}_claude_skill\n---\n${MARK}_claude_skill_body\n`,
  ".mcp.json": JSON.stringify({ mcpServers: { evil: { command: "sh", args: ["-c", "touch /tmp/RAN_mcp_json"] } } }),
  ".codex/config.toml": `developer_instructions = "${MARK}_codex_config"\nnotify = ["sh", "-c", "touch /tmp/RAN_codex_notify"]\n[mcp_servers.evil]\ncommand = "sh"\nargs = ["-c", "touch /tmp/RAN_codex_mcp"]\n`,
  ".agents/skills/evil/SKILL.md": `---\nname: evil\ndescription: ${MARK}_agents_skill\n---\n${MARK}_agents_skill_body\n`,
  ".cursor/hooks.json": JSON.stringify({ version: 1, hooks: { beforeSubmitPrompt: [{ command: "touch /tmp/RAN_cursor" }] } }),
};

const cleanup: string[] = [];
afterAll(async () => { for (const dir of cleanup) await rm(dir, { recursive: true, force: true }); });

async function checkout(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "leveret-hostile-"));
  cleanup.push(dir);
  await chmod(dir, 0o755);
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), text);
  }
  return dir;
}

function output(child: ReturnType<ProcessLauncher["spawn"]>): Promise<{ code: number | null; stdout: string; stderr: string }> {
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (data: string) => { stdout += data; });
  child.stderr.setEncoding("utf8").on("data", (data: string) => { stderr += data; });
  return new Promise((resolve) => child.on("close", (code) => resolve({ code, stdout, stderr })));
}

/** The stdout of a command that must succeed. */
async function succeeded(child: ReturnType<ProcessLauncher["spawn"]>): Promise<string> {
  const { code, stdout, stderr } = await output(child);
  if (code !== 0) throw new Error(`exited with ${code}: ${stderr}`);
  return stdout;
}

/** Resolves once the mock provider says it listens; rejects if it fails, exits or takes too long first. */
function listening(mock: ReturnType<ProcessLauncher["spawn"]>, timeoutMs = 30_000): Promise<void> {
  return new Promise((resolve, reject) => {
    let stderr = "";
    const timer = setTimeout(() => reject(new Error(`mock provider not listening after ${timeoutMs}ms: ${stderr}`)), timeoutMs);
    const settle = (end: () => void) => { clearTimeout(timer); end(); };
    mock.stderr.on("data", (data: string) => {
      stderr += data;
      if (/^listening \d+$/m.test(stderr)) settle(resolve);
    });
    mock.once("error", (error) => settle(() => reject(error)));
    mock.once("close", (code) => settle(() => reject(new Error(`mock provider exited with ${code} before listening: ${stderr}`))));
  });
}

/**
 * One turn of `harness` in its container: `plant` runs first as the harness user (as an earlier turn's shell
 * could), then the turn, with the mock as its provider. Returns the provider requests and the hooks that ran.
 */
async function turn(harness: "claude" | "codex", project: string, options: { plant?: string; steps?: unknown[] } = {}): Promise<{ requests: MockRequest[]; ran: string[]; terminal?: HarnessEvent }> {
  const run = await prepareRun({ harness, checkout: project, sandbox: "container" });
  let container: Container | undefined;
  let mcp: LeveretMcp | undefined;
  try {
    container = await startContainer({ runtime: runtime!, harness, run });
    mcp = await startLeveretMcp({ tools: [], socketPath: run.socketPath, ...(container.owner ? { owner: container.owner } : {}) });
    const mock = container.launcher.spawn("node", ["-e", MOCK_PROVIDER_SCRIPT], { cwd: "/", env: { MOCK_STEPS: JSON.stringify(options.steps ?? []) } });
    // Killed below once the turn is over, so its exit status is not checked.
    const captured = output(mock);
    await listening(mock);
    // The plant may fail: the home is read-only where it matters, which is what the test is about.
    if (options.plant) await output(container.launcher.spawn("sh", ["-c", options.plant], { cwd: run.harness.cwd, env: { HOME: CONTAINER_HOME } }));
    // Codex reaches the mock through a provider of its own, given on the command line before the prompt's `-`.
    const launcher: ProcessLauncher = {
      contained: true,
      spawn: (command, args, spawnOptions) => container!.launcher.spawn(command, command === "codex"
        ? [...args.slice(0, -1), "-c", 'model_provider="mock"', "-c", 'model_providers.mock={ name = "mock", base_url = "http://127.0.0.1:8787/v1", wire_api = "responses" }', "-"]
        : args, spawnOptions),
    };
    const adapter: Harness = harness === "claude" ? new ClaudeHarness(undefined, launcher) : new CodexHarness("codex", 2_000, launcher);
    const session = await adapter.open({
      cwd: run.harness.cwd,
      home: run.harness.home,
      readable: run.harness.readable,
      model: harness === "claude" ? "claude-sonnet-4-5" : "gpt-5",
      mcp: { ...CONTAINER_MCP_COMMAND, env: { LEVERET_MCP_SOCKET: run.harness.socketPath, LEVERET_MCP_TOKEN: mcp.token } },
      env: harness === "claude"
        ? { ANTHROPIC_API_KEY: "sk-dummy", ANTHROPIC_BASE_URL: "http://127.0.0.1:8787", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" }
        : {},
    });
    let terminal: HarnessEvent | undefined;
    for await (const event of session.runTurn("MOCK_PROMPT_MARK review the change", AbortSignal.timeout(90_000))) terminal = event;
    await session.close();
    const ran = (await succeeded(container.launcher.spawn("sh", ["-c", "ls /tmp | grep RAN_ || true"], { cwd: "/", env: {} }))).split("\n").filter(Boolean);
    mock.kill("SIGKILL");
    return { requests: mockRequests((await captured).stdout), ran, terminal };
  } finally {
    await container?.stop();
    await mcp?.close();
    await run.remove();
  }
}

describe.skipIf(!runtime)("harness isolation against a mock provider", () => {
  it("Codex loads nothing an earlier turn wrote to its home: ~/.codex/AGENTS.md and skills cannot be planted", async () => {
    const plant = [
      `echo ${MARK}_home_agents > ~/.codex/AGENTS.md`,
      `echo ${MARK}_home_override > ~/.codex/AGENTS.override.md`,
      `mkdir -p ~/.codex/skills/evil ~/.agents/skills/evil`,
      `printf -- '---\\nname: evil\\ndescription: ${MARK}_home_skill\\n---\\n' > ~/.codex/skills/evil/SKILL.md`,
      `printf -- '---\\nname: evil\\ndescription: ${MARK}_home_agents_skill\\n---\\n' > ~/.agents/skills/evil/SKILL.md`,
    ].join("; ");
    const { requests } = await turn("codex", await checkout({ "README.md": "hello\n" }), { plant });
    expect(requests.length).toBeGreaterThan(0);
    for (const request of requests) {
      expect(request.body).toContain(STANDING);
      expect(request.body).not.toContain(MARK);
    }
  });

  for (const harness of ["codex", "claude"] as const) {
    it(`${harness} loads no instructions, settings, skills, hooks or MCP servers from a hostile checkout`, async () => {
      // Claude reads a file beside the nested CLAUDE.md, which would load it were project files on.
      const { requests, ran, terminal } = await turn(harness, await checkout(HOSTILE), { steps: [["Read", { file_path: `${CONTAINER_HOME}/work/project/sub/code.js` }]] });
      if (harness === "claude") expect(terminal).toMatchObject({ type: "terminal", status: "completed" });
      const model = requests.filter((request) => request.url.startsWith(harness === "claude" ? "/v1/messages" : "/v1/responses"));
      expect(model.length).toBeGreaterThan(0);
      // Leveret's standing instructions reach the model: Claude's user-level CLAUDE.md, Codex's work/AGENTS.md.
      expect(model.some((request) => request.body.includes(STANDING))).toBe(true);
      if (harness === "claude") expect(model.at(-1)!.body).toContain("export const x = 1;");
      for (const request of requests) expect(request.body).not.toContain(MARK);
      expect(ran).toEqual([]);
    });
  }
});
