import { join } from "node:path";
import { createInterface } from "node:readline";
import { HARNESS_SETTINGS_DIR } from "./harness-env.js";
import { appendTail, exitMessage, graceKill, localLauncher, ZERO_USAGE, type Harness, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type ProcessLauncher, type Usage } from "./harness.js";

/** The login `agy` reads in print mode, relative to the per-run home. */
export const ANTIGRAVITY_LOGIN = join(HARNESS_SETTINGS_DIR.antigravity, "antigravity-cli", "antigravity-oauth-token");
/** Its global MCP server list, relative to the per-run home; the runner writes it (`antigravityMcpConfig`). */
export const ANTIGRAVITY_MCP_CONFIG = join(HARNESS_SETTINGS_DIR.antigravity, "config", "mcp_config.json");
/**
 * Its TMPDIR, relative to the per-run home; `prepareRun` creates it. Antigravity lets its file tools read the
 * temporary directory without asking, so on the host it is this one, never the shared /tmp.
 */
export const ANTIGRAVITY_TMPDIR = join(HARNESS_SETTINGS_DIR.antigravity, "tmp");

/**
 * Leveret's MCP server for `mcp_config.json`. Print mode takes MCP servers only from that file, and the file
 * leaves out the server's variables (the bearer token): agy passes its own environment on to the server.
 * Scans of large checkouts run for minutes; the runner's own deadline bounds the turn.
 */
export function antigravityMcpConfig(mcp: { command: string; args: string[] }): string {
  return `${JSON.stringify({ mcpServers: { leveret: { command: mcp.command, args: mcp.args, timeoutSeconds: 3600 } } }, null, 2)}\n`;
}

/**
 * The `agy` print-mode arguments of one turn; the prompt follows on stdin as one stream-json message.
 *
 * Print mode cannot ask: an action that needs approval ends the turn (`denied_actions`), while a deny rule
 * refuses the call and the turn goes on. So writes, commands and the browser are denied outright, Leveret's
 * tools and the readable roots are allowed, and reads anywhere else (symlinks resolved) are left to ask, which
 * refuses them. `read_file(<dir>)` covers the files below it. `agentMode` "" keeps auto mode, which reads
 * outside the workspace, off. The settings apply to this run only and outrank the per-run home's settings.json;
 * deny rules win over any allow rule there. Business accounts check commands that leave Antigravity's terminal
 * sandbox as `unsandboxed`, so that is denied too.
 *
 * Web access is always on: the runner refuses an Antigravity route without it, since `search_web` has no switch.
 * The effort is not passed: Antigravity's model names carry it (`gemini-4-carbon-low`), and `--effort` with
 * such a name is an error.
 */
export function antigravityArgs(o: HarnessOpenOptions): string[] {
  const settings = {
    agentMode: "",
    toolPermission: "request-review",
    allowNonWorkspaceAccess: false,
    permissions: {
      allow: ["mcp(leveret/*)", ...(o.readable ?? [o.cwd]).map((path) => `read_file(${path})`), "read_url(*)"],
      deny: ["write_file(*)", "command(*)", "unsandboxed(*)", "execute_url(*)"],
    },
    // Print mode ignores GEMINI_API_KEY unless the Gemini API is the model provider.
    ...(o.env.GEMINI_API_KEY ? { modelProvider: "gemini" } : {}),
  };
  return [
    "--settings", JSON.stringify(settings),
    "--input-format", "stream-json", "--output-format", "stream-json", "--disable-slash-commands",
    "--model", o.model,
  ];
}

/** The child environment: exactly the caller's allowlist, the MCP server's variables and the per-run home; `process.env` is not inherited. */
export function antigravityEnv(o: HarnessOpenOptions): Record<string, string> {
  return {
    ...o.env,
    ...o.mcp.env,
    HOME: o.home,
    TMPDIR: join(o.home, ANTIGRAVITY_TMPDIR),
    AGY_CLI_DISABLE_AUTO_UPDATE: "1",
    // Keep the login in the per-run copy, never in an OS keyring the host offers.
    AGY_CLI_FORCE_FILE_TOKEN_STORAGE: "1",
    // Never open a browser for a sign-in; without a stored login the run fails and the turn reports it.
    BROWSER: "true",
  };
}

interface AgyUsage { input_tokens?: number; output_tokens?: number; thinking_tokens?: number; cache_read_tokens?: number }

/** Antigravity's `input_tokens` leaves out `cache_read_tokens`, and `output_tokens` already includes `thinking_tokens`. */
export function antigravityUsage(u: AgyUsage): Usage {
  return { input: u.input_tokens ?? 0, cachedInput: u.cache_read_tokens ?? 0, cacheWrite: 0, output: u.output_tokens ?? 0, reasoning: u.thinking_tokens ?? 0 };
}

interface Step {
  step_index?: number;
  state?: string;
  step_type?: string;
  tool_name?: string;
  text_delta?: string;
  tool_info?: { name?: string; parameters?: { ServerName?: unknown; ToolName?: unknown } };
}
interface Result { status?: string; error?: string; usage?: AgyUsage; denied_actions?: Array<{ action?: string }> }
interface AgyEvent { event?: string; step_update?: Step; result?: Result }

/** `server.tool` for an MCP call, else agy's tool name. */
function toolName(step: Step): string {
  const { ServerName: server, ToolName: tool } = step.tool_info?.parameters ?? {};
  if (typeof server === "string" && typeof tool === "string") return `${server}.${tool}`;
  return step.tool_name ?? step.tool_info?.name ?? step.step_type ?? "tool";
}

/** Runs each turn as its own `agy` print-mode process, as Codex runs `codex exec`: turns share no conversation. */
export class AntigravityHarness implements Harness {
  readonly id = "antigravity" as const;
  constructor(private readonly command = "agy", private readonly killGraceMs = 5_000, private readonly launcher: ProcessLauncher = localLauncher) {}

  async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    const { command, killGraceMs, launcher } = this;
    const running = new Set<() => void>();
    return {
      async *runTurn(prompt: string, signal: AbortSignal): AsyncIterable<HarnessEvent> {
        const child = launcher.spawn(command, antigravityArgs(options), { cwd: options.cwd, env: antigravityEnv(options) });
        let stderr = "";
        child.stderr.setEncoding("utf8").on("data", (data: string) => { stderr = appendTail(stderr, data); });
        const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null; error?: Error }>((resolve) => {
          child.once("error", (error) => resolve({ code: null, signal: null, error }));
          child.once("close", (code, sig) => resolve({ code, signal: sig }));
        });
        let stopped = false;
        const terminate = graceKill(child, killGraceMs);
        const kill = () => {
          stopped = true;
          terminate();
        };
        if (signal.aborted) kill();
        signal.addEventListener("abort", kill, { once: true });
        running.add(kill);
        child.stdin.on("error", () => {}); // EPIPE when agy exits before reading the prompt; the exit status reports it.
        // One message, then end of input: agy runs that turn and exits.
        child.stdin.end(`${JSON.stringify({ event: "user", message: { content: prompt } })}\n`);

        let result: Result | undefined;
        const started = new Set<number>();
        const texts = new Map<number, string>();
        let drained = false;
        let exit: Awaited<typeof exited>;
        try {
          for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
            let event: AgyEvent;
            try { event = JSON.parse(line) as AgyEvent; } catch { continue; }
            const step = event.step_update;
            if (event.event === "result" && event.result) {
              result = event.result;
            } else if (step && typeof step.step_index === "number" && (step.step_type === "tool" || step.step_type === "subagent")) {
              const name = toolName(step);
              if (!started.has(step.step_index)) {
                started.add(step.step_index);
                yield { type: "tool", name, status: "started" };
              }
              if (step.state !== "ACTIVE") yield { type: "tool", name, status: step.state === "DONE" ? "completed" : "failed" };
            } else if (step && typeof step.step_index === "number" && step.step_type === "agent_response") {
              const text = (texts.get(step.step_index) ?? "") + (step.text_delta ?? "");
              texts.set(step.step_index, text);
              if (step.state !== "ACTIVE") {
                texts.delete(step.step_index);
                if (text) yield { type: "message", text };
              }
            }
          }
          drained = true;
          // stdout can end before the process does: an abort or close still stops it until it exits.
          exit = await exited;
        } finally {
          // The consumer stopped iterating early: never leave the child running.
          if (!drained) kill();
          signal.removeEventListener("abort", kill);
          running.delete(kill);
        }

        const usage = result?.usage ? antigravityUsage(result.usage) : { ...ZERO_USAGE };
        if (stopped) {
          yield { type: "terminal", status: "interrupted", usage };
          return;
        }
        const errors: string[] = [];
        const denied = (result?.denied_actions ?? []).map((action) => action.action).filter(Boolean);
        if (!result) errors.push("Antigravity ended without a result");
        else if (result.status !== "SUCCESS") errors.push(result.error ?? `Antigravity ended with ${result.status}`);
        else if (denied.length) errors.push(`Antigravity refused ${denied.join(", ")} and ended the turn`);
        if (exit.error) errors.push(exit.error.message);
        else if (exit.code !== 0) errors.push(exitMessage("agy", exit.code, exit.signal));
        if (errors.length === 0) {
          yield { type: "terminal", status: "completed", usage };
          return;
        }
        yield { type: "terminal", status: "failed", error: [...errors, stderr.trim()].filter(Boolean).join("\n"), usage };
      },
      async close() {
        for (const kill of running) kill();
      },
    };
  }
}
