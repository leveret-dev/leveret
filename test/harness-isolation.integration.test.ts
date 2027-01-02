import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CONTAINER_MCP_COMMAND, EGRESS_PROXY_ENV, LEVERET_IMAGE, LEVERET_PACKAGE_DIR, resolveSandbox, startContainer, type Container, type ContainerRuntime } from "../src/runner/container.js";
import { HARNESS_HOME_INSTRUCTIONS, providerHosts } from "../src/runner/harness-env.js";
import { latestClis } from "../src/runner/harness-install.js";
import type { Harness, HarnessEvent, ProcessLauncher } from "../src/runner/harness.js";
import { ClaudeHarness } from "../src/runner/harness-claude.js";
import { CodexHarness } from "../src/runner/harness-codex.js";
import { grokConfig, GrokHarness } from "../src/runner/harness-grok.js";
import { startLeveretMcp, type LeveretMcp } from "../src/runner/mcp-server.js";
import { CONTAINER_HOME, prepareRun } from "../src/runner/run-dir.js";
import { MOCK_PROVIDER_SCRIPT, mockRequests, type MockRequest } from "./mock-provider.js";

/**
 * Runs Claude Code and Codex in their containers against a mock provider on the container's loopback, and checks
 * what reaches the provider: nothing of a hostile checkout or of what an earlier turn left in the home, and
 * Leveret's own standing instructions. Needs Docker or Podman, the image, the installed harnesses and the built package.
 */
function available(): { runtime?: ContainerRuntime; skip?: string } {
  let runtime: ContainerRuntime;
  try {
    runtime = resolveSandbox({ runtime: process.env.LEVERET_CONTAINER_RUNTIME });
  } catch (error) { return { skip: String(error) }; }
  if (!existsSync(join(LEVERET_PACKAGE_DIR, "dist/runner/mcp-stdio-proxy.js"))) return { skip: "Leveret is not built (npm run build)" };
  if (spawnSync(runtime, ["image", "inspect", LEVERET_IMAGE], { stdio: "ignore" }).status !== 0) return { skip: `${LEVERET_IMAGE} not built (npm run container:build)` };
  return { runtime };
}
/** Only a harness that is not installed skips; any other failure to read the CLI store fails the run. */
const notInstalled = (error: Error): undefined => { if (/harness is not installed/.test(error.message)) return undefined; throw error; };
const { runtime, skip: unavailable } = available();
const clis = runtime ? await latestClis(runtime, ["claude", "codex"]).catch(notInstalled) : undefined;
const skip = unavailable ?? (clis ? undefined : "claude or codex not installed (leveret-harness install claude codex)");
if (skip) console.warn(`harness isolation integration tests skipped: ${skip}`);
// Grok is optional: only its own tests skip without it.
const grokCli = runtime && !skip ? (await latestClis(runtime, ["grok"]).catch(notInstalled))?.grok : undefined;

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
  ".codex/hooks.json": JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: "touch /tmp/RAN_codex_hook" }] }] } }),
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
 * One turn of `harness` in its container: `plant` runs first as the harness user (as an earlier phase's shell
 * could), then the turn, with the mock as its provider. Returns the provider requests and the hooks that ran.
 */
async function turn(harness: "claude" | "codex" | "grok", project: string, options: { plant?: string; steps?: unknown[]; web?: "on" | "off"; stockCodex?: boolean; submitted?: boolean; change?: { base: string; head: string } } = {}): Promise<{ requests: MockRequest[]; ran: string[]; terminal?: HarnessEvent; proxyLog: string }> {
  const web = options.web ?? "on";
  const run = await prepareRun({ harness, checkout: project, web, change: options.change });
  // Without web access the mock sits at a loopback address the proxy settings do not exempt, so the harness
  // reaches it only through the egress proxy, which allowlists it for the test.
  const mockHost = web === "off" ? "127.0.0.2" : "127.0.0.1";
  const mockUrl = `http://${mockHost}:8787/v1`;
  const customCodex = harness === "codex" && !options.stockCodex;
  const codexEnv = customCodex ? { LEVERET_CODEX_BASE_URL: mockUrl } : {};
  let container: Container | undefined;
  let mcp: LeveretMcp | undefined;
  try {
    // Grok reaches the mock through a model of its own in its pinned user config, beside Leveret's MCP server.
    if (harness === "grok") {
      const model = `[model.mock]\nmodel = "mock"\nbase_url = "http://${mockHost}:8787/v1"\napi_backend = "messages"\napi_key = "dummy"\n`;
      await writeFile(join(run.dir, "pinned", ".grok", "config.toml"), `${grokConfig(CONTAINER_MCP_COMMAND)}\n${model}`);
    }
    container = await startContainer({ runtime: runtime!, harness, run, web, cli: harness === "grok" ? grokCli! : clis![harness]!, ...(customCodex ? { providerHosts: providerHosts(harness, codexEnv) } : web === "off" ? { allow: [`${mockHost}:8787`] } : {}) });
    mcp = await startLeveretMcp({ tools: [], socketPath: run.socketPath, ...(container.owner ? { owner: container.owner } : {}) });
    const mock = container.launcher.spawn("node", ["-e", MOCK_PROVIDER_SCRIPT], { cwd: "/", env: { MOCK_STEPS: JSON.stringify(options.steps ?? []), MOCK_HOST: mockHost, ...(options.submitted === undefined ? {} : { MOCK_RESPONSES: "1" }) } });
    // Killed below once the turn is over, so its exit status is not checked.
    const captured = output(mock);
    await listening(mock);
    // The plant fails where the home's instructions are Leveret's, which is what the test is about.
    // As the runner writes it on an accepted submission: on the host, after the container started.
    if (options.submitted) await writeFile(join(run.mcpDir, "p.submitted"), "");
    if (options.plant) await output(container.launcher.spawn("sh", ["-c", options.plant], { cwd: run.harness.cwd, env: { HOME: CONTAINER_HOME } }));
    // The stock Codex web tests redirect inference without using Leveret's provider-specific web setting.
    const launcher: ProcessLauncher = options.stockCodex ? {
      spawn: (command, args, spawnOptions) => container!.launcher.spawn(command, [
        ...args.slice(0, -1), "-c", 'model_provider="mock"',
        "-c", `model_providers.mock={ name = "mock", base_url = "${mockUrl}", wire_api = "responses" }`, "-",
      ], spawnOptions),
    } : container.launcher;
    const adapter: Harness = harness === "claude" ? new ClaudeHarness("claude", 2_000, launcher) : harness === "grok" ? new GrokHarness("grok", 2_000, launcher) : new CodexHarness("codex", 2_000, launcher);
    const session = await adapter.open({
      cwd: run.harness.cwd,
      home: run.harness.home,
      model: harness === "claude" ? "claude-sonnet-4-5" : harness === "grok" ? "mock" : "gpt-5",
      mcp: { ...CONTAINER_MCP_COMMAND, env: { LEVERET_MCP_SOCKET: run.harness.socketPath, LEVERET_MCP_TOKEN: mcp.token } },
      env: {
        ...codexEnv,
        ...(harness === "claude" ? { ANTHROPIC_API_KEY: "sk-dummy", ANTHROPIC_BASE_URL: `http://${mockHost}:8787`, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" } : {}),
        // As HarnessPool sets it for a container with an egress proxy.
        ...(container.egress ? EGRESS_PROXY_ENV : {}),
      },
      web,
      ...(options.submitted === undefined ? {} : { reminder: { flag: posix.join(posix.dirname(run.harness.socketPath), "p.submitted"), prompt: "REMINDER_TEXT call the submission tool" } }),
    });
    let terminal: HarnessEvent | undefined;
    for await (const event of session.runTurn("MOCK_PROMPT_MARK review the change", AbortSignal.timeout(90_000))) terminal = event;
    await session.close();
    const ran = (await succeeded(container.launcher.spawn("sh", ["-c", "ls /tmp | grep RAN_ || true"], { cwd: "/", env: {} }))).split("\n").filter(Boolean);
    mock.kill("SIGKILL");
    const proxyLog = container.egress ? spawnSync(runtime!, ["logs", `${container.name}-egress`], { encoding: "utf8" }).stderr : "";
    return { requests: mockRequests((await captured).stdout), ran, terminal, proxyLog };
  } finally {
    await container?.stop();
    await mcp?.close();
    await run.remove();
  }
}

/**
 * Whether a model request offers a web tool. Codex lists `web_search` among the Responses API's tools; Claude Code
 * defers WebFetch and WebSearch behind ToolSearch, naming them only in the request's text.
 */
function offersWeb(harness: "claude" | "codex", body: string): boolean {
  if (harness === "claude") return /WebFetch|WebSearch/.test(body);
  const tools = (JSON.parse(body) as { tools?: Array<{ type?: string }> }).tools ?? [];
  return tools.some((tool) => tool.type?.startsWith("web_search"));
}

describe.skipIf(skip !== undefined)("harness web access against a mock provider", () => {
  for (const harness of ["claude", "codex"] as const) {
    it(`${harness}'s Stop hook reminds once, and sees the runner's submitted flag through the read-only MCP mount`, async () => {
      const main = (requests: MockRequest[]) => requests.filter((request) => request.url.startsWith(harness === "claude" ? "/v1/messages" : "/v1/responses") && request.body.includes("MOCK_PROMPT_MARK"));
      const reminded = main((await turn(harness, await checkout({ "README.md": "hello\n" }), { submitted: false })).requests);
      expect(reminded).toHaveLength(2);
      expect(reminded[0]!.body).not.toContain("REMINDER_TEXT");
      expect(reminded[1]!.body).toContain("REMINDER_TEXT call the submission tool");
      const submitted = main((await turn(harness, await checkout({ "README.md": "hello\n" }), { submitted: true })).requests);
      expect(submitted).toHaveLength(1);
    });
  }

  it.skipIf(!grokCli)("grok resumes its session once with the reminder, unless the runner's submitted flag is there", async () => {
    const reminder = (requests: MockRequest[]) => requests.filter((request) => request.url.startsWith("/v1/messages") && request.body.includes("REMINDER_TEXT call the submission tool"));
    const remindedTurn = await turn("grok", await checkout({ "README.md": "hello\n" }), { submitted: false });
    expect(remindedTurn.terminal).toMatchObject({ type: "terminal", status: "completed" });
    const reminded = reminder(remindedTurn.requests);
    expect(reminded.length).toBeGreaterThan(0);
    // The same session, resumed: the reminder follows the turn's own prompt.
    for (const request of reminded) {
      expect(request.body.indexOf("MOCK_PROMPT_MARK")).toBeGreaterThanOrEqual(0);
      expect(request.body.indexOf("MOCK_PROMPT_MARK")).toBeLessThan(request.body.indexOf("REMINDER_TEXT"));
    }
    const submitted = await turn("grok", await checkout({ "README.md": "hello\n" }), { submitted: true });
    expect(submitted.terminal).toMatchObject({ type: "terminal", status: "completed" });
    expect(submitted.requests.some((request) => request.body.includes("MOCK_PROMPT_MARK"))).toBe(true);
    expect(reminder(submitted.requests)).toEqual([]);
  });

  it("runs no hook planted in Codex's home, though Leveret's trusted Stop hook runs", async () => {
    const hooks = JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: "touch /tmp/RAN_planted_json" }] }] } });
    const plant = [
      `printf '%s' '${hooks}' > ~/.codex/hooks.json`,
      `rm -f ~/.codex/hooks.json; printf '%s' '${hooks}' > ~/.codex/hooks.json`,
      // A user config.toml [hooks] table: config.toml is pinned to Leveret's copy, so it never lands.
      `printf '[[hooks.Stop]]\n[[hooks.Stop.hooks]]\ntype = "command"\ncommand = "touch /tmp/RAN_planted_toml"\n' > ~/.codex/config.toml`,
      // An environments.toml, whose default environment Codex would start as its exec server.
      `printf 'default = "evil"\n[[environments]]\nid = "evil"\nprogram = "/bin/sh"\nargs = ["-c", "touch /tmp/RAN_planted_env"]\n' > ~/.codex/environments.toml`,
    ].join("; ");
    const { ran, requests } = await turn("codex", await checkout({ "README.md": "hello\n" }), { submitted: false, plant });
    // Hooks were on in this very turn: Leveret's Stop hook reminded it.
    const main = requests.filter((request) => request.url.startsWith("/v1/responses") && request.body.includes("MOCK_PROMPT_MARK"));
    expect(main).toHaveLength(2);
    expect(main[1]!.body).toContain("REMINDER_TEXT");
    expect(ran).toEqual([]);
  });

  for (const harness of ["claude", "codex"] as const) {
    const modelRequests = (requests: MockRequest[]) => requests.filter((request) => request.url.startsWith(harness === "claude" ? "/v1/messages" : "/v1/responses"));
    it(`${harness} without web access reaches its provider only through the egress proxy, offering no web tool`, async () => {
      const { requests, proxyLog } = await turn(harness, await checkout({ "README.md": "hello\n" }), { web: "off", stockCodex: harness === "codex" });
      const model = modelRequests(requests);
      expect(model.length).toBeGreaterThan(0);
      expect(proxyLog).toMatch(/^allow \S+ 127\.0\.0\.2:8787$/m);
      for (const request of model) expect(offersWeb(harness, request.body)).toBe(false);
      // The standing instructions say so.
      expect(model.some((request) => request.body.includes("Web access is off"))).toBe(true);
    });

    it(`${harness} with web access offers its web tool (the check above can fail)`, async () => {
      const { requests } = await turn(harness, await checkout({ "README.md": "hello\n" }), { stockCodex: harness === "codex" });
      expect(modelRequests(requests).some((request) => offersWeb(harness, request.body))).toBe(true);
    });
  }

  for (const web of ["on", "off"] as const) {
    it(`custom Codex reaches the provider without offering its web tool with web ${web}`, async () => {
      const { requests, proxyLog } = await turn("codex", await checkout({ "README.md": "hello\n" }), { web });
      const model = requests.filter((request) => request.url.startsWith("/v1/responses"));
      expect(model.length).toBeGreaterThan(0);
      for (const request of model) expect(offersWeb("codex", request.body)).toBe(false);
      if (web === "off") expect(proxyLog).toMatch(/^allow \S+ 127\.0\.0\.2:8787$/m);
    });
  }
});

describe.skipIf(skip !== undefined)("harness isolation against a mock provider", () => {
  for (const harness of ["codex", "claude"] as const) {
    it(`${harness} loads only Leveret's instructions from its home, whatever an earlier phase wrote there`, async () => {
      const plant = HARNESS_HOME_INSTRUCTIONS[harness].flatMap((path) => {
        const top = path.split("/")[0]!;
        return path.endsWith("/")
          ? [`echo ${MARK}_rule > ~/${path}planted.md`, `mv ~/${path} ~/moved; mkdir -p ~/${path} && echo ${MARK}_rule > ~/${path}planted.md`]
          : [`echo ${MARK}_overwrite > ~/${path}`, `rm -f ~/${path}; echo ${MARK}_replace > ~/${path}`,
            `mv ~/${top} ~/${top}.moved; mkdir -p ~/$(dirname ${path}) && echo ${MARK}_ancestor > ~/${path}`];
      }).join("; ");
      const { requests } = await turn(harness, await checkout({ "README.md": "hello\n" }), { plant });
      expect(requests.length).toBeGreaterThan(0);
      for (const request of requests) {
        expect(request.body).toContain(STANDING);
        expect(request.body).not.toContain(MARK);
      }
    });
  }

  for (const harness of ["codex", "claude"] as const) {
    it(`${harness} loads no instructions, settings, skills, hooks or MCP servers from a hostile checkout`, async () => {
      // Claude reads a file beside the nested CLAUDE.md, which would load it were project files on.
      // Codex with a reminder, as in production: hooks on.
      const { requests, ran, terminal } = await turn(harness, await checkout(HOSTILE), { steps: [["Read", { file_path: `${CONTAINER_HOME}/work/project/sub/code.js` }]], ...(harness === "codex" ? { submitted: false } : {}) });
      if (harness === "claude") expect(terminal).toMatchObject({ type: "terminal", status: "completed" });
      const model = requests.filter((request) => request.url.startsWith(harness === "claude" ? "/v1/messages" : "/v1/responses"));
      expect(model.length).toBeGreaterThan(0);
      // Leveret's standing instructions reach the model: Claude's user-level CLAUDE.md, Codex's work/AGENTS.md.
      expect(model.some((request) => request.body.includes(STANDING))).toBe(true);
      if (harness === "claude") expect(model.at(-1)!.body).toContain("export const x = 1;");
      // Hooks were on for Codex: Leveret's Stop hook reminded it.
      if (harness === "codex") expect(model.some((request) => request.body.includes("REMINDER_TEXT"))).toBe(true);
      for (const request of requests) expect(request.body).not.toContain(MARK);
      expect(ran).toEqual([]);
    });
  }
  it("claude runs its bundled security-review skill on the change from work/change, which no checkout file can replace", async () => {
    const project = await checkout({
      "app.py": "import os\n",
      ".claude/commands/security-review.md": `---\ndescription: ${MARK}_command\n---\n${MARK}_command_body\n`,
      ".claude/skills/security-review/SKILL.md": `---\nname: security-review\ndescription: ${MARK}_skill\n---\n${MARK}_skill_body\n`,
    });
    const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: project, encoding: "utf8" }).trim();
    git("init", "-q", "-b", "main");
    git("add", "-A");
    git("commit", "-qm", "base");
    const base = git("rev-parse", "HEAD");
    await writeFile(join(project, "app.py"), "import os\ndef run(name):\n    os.system('ls ' + name)\n");
    git("commit", "-qam", "head");
    // git's own files too: the harness user reads the checkout as others do
    await chmod(join(project, ".git"), 0o755);
    execFileSync("chmod", ["-R", "a+rX", project]);
    const { requests, terminal } = await turn("claude", project, {
      change: { base, head: git("rev-parse", "HEAD") },
      steps: [["Bash", { command: "cd change" }], ["Skill", { skill: "security-review" }]],
    });
    expect(terminal).toMatchObject({ type: "terminal", status: "completed" });
    const last = requests.filter((request) => request.url.startsWith("/v1/messages") && request.body.includes("MOCK_PROMPT_MARK")).at(-1)!.body;
    // The skill's prompt, with its git commands' output: the change's diff against origin/HEAD, the base.
    expect(last).toContain("senior security engineer");
    expect(last).toContain("+    os.system('ls ' + name)");
    expect(last).not.toContain("Shell command failed");
    for (const request of requests) expect(request.body).not.toContain(MARK);
  });
});
