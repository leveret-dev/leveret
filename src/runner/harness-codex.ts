import { join } from "node:path";
import { HARNESS_SETTINGS_DIR, harnessTelemetry } from "./harness-env.js";
import { createInterface } from "node:readline";
import { appendTail, exitMessage, graceKill, isRateLimitError, localLauncher, STOP_HOOK, stopHookEnv, toml, ZERO_USAGE, type Harness, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type ProcessLauncher, type Usage } from "./harness.js";


/**
 * The `codex exec` arguments of one turn; the prompt follows on stdin (`-`).
 *
 * Codex's own system prompt stays as it is (no `developer_instructions`, no `model_instructions_file`): Leveret's
 * phase instructions open the turn prompt, and its standing instructions load natively from `work/AGENTS.md`
 * (`HARNESS_INSTRUCTIONS_FILE`), which `prepareRun` writes.
 */
export function codexArgs(o: HarnessOpenOptions): string[] {
  const mcp = [
    `command = ${toml(o.mcp.command)}`,
    `args = [${o.mcp.args.map(toml).join(", ")}]`,
    // The values (the bearer token) pass through the codex process environment, never its argv, which `ps` shows.
    `env_vars = [${Object.keys(o.mcp.env).map(toml).join(", ")}]`,
    "required = true",
    "startup_timeout_sec = 60",
    // Scans of large checkouts run for minutes; the runner's own deadline bounds the turn.
    "tool_timeout_sec = 3600",
    // With `approval_policy = "never"`, a tool that asks for approval is refused, so Leveret's tools are pre-approved.
    'default_tools_approval_mode = "approve"',
  ];
  const telemetry = harnessTelemetry("codex", o.env);
  return [
    "exec", "--json", "--ephemeral", "--skip-git-repo-check", "--ignore-user-config", "--ignore-rules",
    "-C", o.cwd,
    "-m", o.model,
    ...(o.effort ? ["-c", `model_reasoning_effort=${toml(o.effort === "off" ? "none" : o.effort)}`] : []),
    // Codex's read-only sandbox needs user namespaces (bubblewrap), which a container with every capability
    // dropped and the default seccomp profile refuses, so every shell command would fail there. Inside the
    // container, its read-only mounts, dropped capabilities and network lock are the sandbox instead.
    "-c", 'sandbox_mode="danger-full-access"',
    "-c", 'approval_policy="never"',
    // Instruction discovery stops at the cwd: work/AGENTS.md (Leveret's) loads, `project/` and parents do not.
    "-c", "project_root_markers=[]",
    // Codex cuts AGENTS.md at 32 KiB by default; Leveret's standing instructions are never truncated silently.
    "-c", "project_doc_max_bytes=1048576",
    "-c", 'history.persistence="none"',
    "-c", "skills.bundled.enabled=false",
    // Codex 0.173 takes disabled, cached, indexed or live; disabled offers the model no web_search tool.
    ...(o.web === "off" ? ["-c", 'web_search="disabled"'] : []),
    // Hooks stay off unless Leveret gives its own Stop hook, in the container only. The trust bypass covers every
    // hook source Codex reads, and in the container that is Leveret's alone: the image has no /etc/codex, the
    // project layers stay untrusted (project_root_markers above), and $CODEX_HOME/hooks.json is pinned. On the host
    // nothing is pinned, and checkout code that leveret_probe runs as the same user could plant a hook.
    ...(o.reminder && contained
      ? ["--dangerously-bypass-hook-trust", "-c", `hooks.Stop=[{ hooks = [{ type = "command", command = ${toml(STOP_HOOK)} }] }]`]
      : ["--disable", "hooks"]),
    "--disable", "plugins", "--disable", "apps", "--disable", "memories",
    "-c", `mcp_servers.leveret={ ${mcp.join(", ")} }`,
    // Unset leaves analytics to Codex's own default.
    ...(telemetry === undefined ? [] : ["-c", `analytics.enabled=${telemetry}`]),
    "-",
  ];
}

/** The child environment: exactly the caller's allowlist, the MCP server's variables and the per-run home; `process.env` is not inherited. */
export function codexEnv(o: HarnessOpenOptions): Record<string, string> {
  const codexHome = join(o.home, HARNESS_SETTINGS_DIR.codex);
  return { ...o.env, ...o.mcp.env, HOME: o.home, CODEX_HOME: codexHome, ...stopHookEnv(o) };
}

interface CodexUsage {
  input_tokens?: number;
  cached_input_tokens?: number;
  cache_write_input_tokens?: number;
  output_tokens?: number;
  reasoning_output_tokens?: number;
}

/**
 * Codex reports the Responses API's counts: `input_tokens` includes the cached and the cache-write tokens,
 * and `output_tokens` includes `reasoning_output_tokens`. `Usage.input` excludes both cache counts.
 */
export function codexUsage(u: CodexUsage): Usage {
  const cachedInput = u.cached_input_tokens ?? 0;
  const cacheWrite = u.cache_write_input_tokens ?? 0;
  return {
    input: Math.max(0, (u.input_tokens ?? 0) - cachedInput - cacheWrite),
    cachedInput,
    cacheWrite,
    output: u.output_tokens ?? 0,
    reasoning: u.reasoning_output_tokens ?? 0,
  };
}

const TOOL_ITEMS = new Set(["mcp_tool_call", "command_execution", "web_search", "file_change", "collab_tool_call"]);

interface Item { id: string; type: string; text?: string; server?: string; tool?: string; status?: string; error?: unknown }
interface CodexEvent { type: string; item?: Item; usage?: CodexUsage; error?: { message?: string }; message?: string }

const toolName = (item: Item) => item.type === "mcp_tool_call" ? `${item.server}.${item.tool}` : item.type;

export class CodexHarness implements Harness {
  readonly id = "codex" as const;
  constructor(private readonly command = "codex", private readonly killGraceMs = 5_000, private readonly launcher: ProcessLauncher = localLauncher) {}

  async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    const { command, killGraceMs, launcher } = this;
    const running = new Set<() => void>();
    return {
      async *runTurn(prompt: string, signal: AbortSignal): AsyncIterable<HarnessEvent> {
        const child = launcher.spawn(command, codexArgs(options), { cwd: options.cwd, env: codexEnv(options) });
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
        child.stdin.on("error", () => {}); // EPIPE when codex exits before reading the prompt; the exit status reports it.
        child.stdin.end(prompt);

        let usage: Usage | undefined;
        const errors: string[] = [];
        const started = new Set<string>();
        let drained = false;
        let exit: Awaited<typeof exited>;
        try {
          for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
            let event: CodexEvent;
            try { event = JSON.parse(line) as CodexEvent; } catch { continue; }
            const item = event.item;
            if (event.type === "turn.completed" && event.usage) {
              // Thread totals, not deltas: the last report covers the whole `codex exec` run.
              usage = codexUsage(event.usage);
            } else if (event.type === "turn.failed") {
              errors.push(event.error?.message ?? "turn failed");
            } else if (event.type === "error") {
              errors.push(event.message ?? "error");
            } else if (item && TOOL_ITEMS.has(item.type) && (event.type === "item.started" || event.type === "item.completed")) {
              const name = toolName(item);
              if (!started.has(item.id)) {
                started.add(item.id);
                yield { type: "tool", name, status: "started" };
              }
              if (event.type === "item.completed") {
                const failed = item.status === "failed" || item.status === "declined" || Boolean(item.error);
                yield { type: "tool", name, status: failed ? "failed" : "completed" };
              }
            } else if (item?.type === "agent_message" && event.type === "item.completed" && item.text) {
              yield { type: "message", text: item.text };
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

        const turnUsage = usage ?? { ...ZERO_USAGE };
        const providerError = errors.join("\n");
        const rateLimited = providerError ? isRateLimitError(providerError) : isRateLimitError(stderr);
        if (stopped && !rateLimited) {
          yield { type: "terminal", status: "interrupted", usage: turnUsage };
          return;
        }
        if (exit.error) errors.push(exit.error.message);
        else if (exit.code !== 0) errors.push(exitMessage("codex", exit.code, exit.signal));
        if (errors.length === 0 && usage) {
          yield { type: "terminal", status: "completed", usage };
          return;
        }
        const error = [...(errors.length ? errors : ["Codex ended without turn.completed"]), stderr.trim()].filter(Boolean).join("\n");
        yield { type: "terminal", status: "failed", error, ...(rateLimited ? { rateLimited: true } : {}), usage: turnUsage };
      },
      async close() {
        for (const kill of running) kill();
      },
    };
  }
}
