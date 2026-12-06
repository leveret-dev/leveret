import { posix } from "node:path";
import { createInterface } from "node:readline";
import { HARNESS_SETTINGS_DIR } from "./harness-env.js";
import { appendTail, exitMessage, graceKill, localLauncher, toml, ZERO_USAGE, type Harness, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type ProcessLauncher, type Usage } from "./harness.js";

/** The name of Leveret's MCP server in Grok's config; its tools are `leveret__<tool>`. */
const MCP_SERVER = "leveret";
/** Grok Build's review built-ins: read-only file tools, bash (for read-only checks/probes in the sandbox), and task (subagents). Edits stay off. */
const GROK_CORE_TOOLS = ["read_file", "list_dir", "grep", "bash", "task"];
const GROK_WEB_TOOLS = ["web_search", "web_fetch"];

/** Grok Build's scanners for Cursor and Claude Code project files (skills, rules, agents, MCP servers, hooks), all turned off. */
const COMPAT_OFF = Object.fromEntries(
  ["CURSOR", "CLAUDE"].flatMap((tool) => ["SKILLS", "RULES", "AGENTS", "MCPS", "HOOKS"].map((kind) => [`GROK_${tool}_${kind}_ENABLED`, "0"])),
);

/**
 * `$GROK_HOME/config.toml`, which the runner writes into the per-run home: Grok takes MCP servers from no flag.
 * The values (the bearer token) come from the grok process's environment, which Grok expands, never from the file.
 */
export function grokConfig(mcp: { command: string; args: string[] }): string {
  const env = ["LEVERET_MCP_SOCKET", "LEVERET_MCP_TOKEN"].map((name) => `${name} = ${toml(`\${${name}}`)}`);
  return [
    `[mcp_servers.${MCP_SERVER}]`,
    `command = ${toml(mcp.command)}`,
    `args = [${mcp.args.map(toml).join(", ")}]`,
    `env = { ${env.join(", ")} }`,
    "startup_timeout_sec = 60",
    "",
  ].join("\n");
}

/**
 * Deny rules for every MCP tool whose `server__tool` name does not start with `leveret__`: one per prefix of it
 * that ends in a different character. The login's account connectors (such as `user-GitHub-xai`) and Grok's
 * internal namespaces (`cursor`, `builtin`) appear beside Leveret's server; under `dontAsk`, a call to one that
 * no rule covers ends the whole headless run without a result, while a denied call fails alone. `MCPTool(*)`
 * would deny Leveret's tools too, since a deny wins over an allow.
 */
const mcpDenyRules = (prefix = `${MCP_SERVER}__`): string[] =>
  [...prefix].map((char, i) => `MCPTool(${prefix.slice(0, i)}[!${char}]*)`);

/**
 * The `grok -p` arguments of one turn; the prompt follows on stdin.
 *
 * The permission rules confine edits and sensitive paths. `--tools` offers the read-only built-ins plus `bash`
 * and `task` (subagents), while `--deny Edit` and `GROK_WRITE_FILE=0` refuse edits even if a Grok release
 * renames a tool. Under `dontAsk` Grok runs its read-only built-ins (`read_file`, `list_dir`, `grep`, `web_search`)
 * without an allow rule; the allow rules add Leveret's MCP tools, `Bash`, and `WebFetch`. Grok's reads have no
 * path allowlist, only deny rules: its login and settings in the per-run home, /proc (every process's
 * environment, the MCP token included) and /dev/fd. In the container its mounts are the read boundary; on
 * the host (`--sandbox=none`, only with LEVERET_SANDBOXED=1) Grok reads anything else the host user can.
 * Grok's own read-only sandbox needs bubblewrap, which the container refuses, so it runs on the host only.
 * Grok loads the working directory's AGENTS.md only for a trusted folder, and no `--trust` is passed, so the
 * runner puts Leveret's standing instructions at the start of the turn prompt instead (`RunDir.turnPrompt`).
 */
export function grokArgs(o: HarnessOpenOptions, contained: boolean): string[] {
  const web = o.web !== "off";
  return [
    ...(contained ? [] : ["--sandbox", "read-only"]),
    "--no-memory", "--no-plan",
    // Grok Build 2.0.13: "Disable web search and web fetch tools".
    ...(web ? [] : ["--disable-web-search"]),
    "--permission-mode", "dontAsk",
    "--tools", [...GROK_CORE_TOOLS, ...(web ? GROK_WEB_TOOLS : [])].join(","),
    "--allow", `MCPTool(${MCP_SERVER}__*)`,
    "--allow", "Bash",
    ...(web ? ["--allow", "WebFetch"] : []),
    "--deny", "Edit",
    ...mcpDenyRules().flatMap((rule) => ["--deny", rule]),
    "--deny", `Read(${posix.join(o.home, HARNESS_SETTINGS_DIR.grok)}/**)`, "--deny", "Read(/proc/**)", "--deny", "Read(/dev/fd/**)",
    "-m", o.model,
    ...(o.effort ? ["--reasoning-effort", o.effort] : []),
    "--output-format", "stream-json", "-p",
  ];
}

/** The child environment: exactly the caller's allowlist, the MCP server's variables and the per-run home; `process.env` is not inherited. */
export function grokEnv(o: HarnessOpenOptions): Record<string, string> {
  return {
    ...o.env,
    ...o.mcp.env,
    HOME: o.home,
    GROK_HOME: posix.join(o.home, HARNESS_SETTINGS_DIR.grok),
    GROK_DISABLE_AUTOUPDATER: "1",
    GROK_MEMORY: "0",
    GROK_WRITE_FILE: "0",
    // Lenses look things up online, as with Claude's WebFetch; Grok turns web fetch off by default.
    GROK_WEB_FETCH: o.web === "off" ? "0" : "1",
    ...COMPAT_OFF,
  };
}

interface GrokUsage { inputTokens?: number; outputTokens?: number; cacheReadTokens?: number; cacheWriteTokens?: number; reasoningTokens?: number }

/** `result.usage`: `inputTokens` excludes the cache, and `outputTokens` includes `reasoningTokens`. */
const grokUsage = (u: GrokUsage): Usage => ({
  input: u.inputTokens ?? 0,
  cachedInput: u.cacheReadTokens ?? 0,
  cacheWrite: u.cacheWriteTokens ?? 0,
  output: u.outputTokens ?? 0,
  reasoning: u.reasoningTokens ?? 0,
});

type Json = Record<string, unknown>;
const record = (value: unknown): Json => (value && typeof value === "object" ? value as Json : {});

interface GrokEvent {
  type: string;
  subtype?: string;
  call_id?: string;
  tool_call?: Json;
  message?: { content?: Array<{ type?: string; text?: string }> };
  is_error?: boolean;
  errors?: unknown[];
  usage?: GrokUsage;
}

/** `server.tool` for an MCP call (`use_tool` with `server__tool`), a function's name, or `read`/`shell` for `readToolCall`/`shellToolCall`. */
function toolName(call: Json): string {
  const key = Object.keys(call).find((k) => k !== "startedAtMs" && k !== "completedAtMs") ?? "tool";
  if (key !== "function") return key.replace(/ToolCall$/, "");
  const fn = record(call.function);
  if (fn.name === "use_tool") {
    try {
      const name = record(JSON.parse(String(fn.arguments))).tool_name;
      if (typeof name === "string" && name.indexOf("__") > 0) return name.replace("__", ".");
    } catch { /* not JSON: the function's own name */ }
  }
  return typeof fn.name === "string" ? fn.name : "function";
}

const failed = (call: Json): boolean => Object.values(call).some((body) => {
  const result = record(record(body).result);
  return "error" in result || "failure" in result || "spawnError" in result;
});

export class GrokHarness implements Harness {
  readonly id = "grok" as const;
  constructor(private readonly command = "grok", private readonly killGraceMs = 5_000, private readonly launcher: ProcessLauncher = localLauncher) {}

  async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    const { command, killGraceMs, launcher } = this;
    const running = new Set<() => void>();
    return {
      async *runTurn(prompt: string, signal: AbortSignal): AsyncIterable<HarnessEvent> {
        const child = launcher.spawn(command, grokArgs(options, launcher.contained), { cwd: options.cwd, env: grokEnv(options) });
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
        child.stdin.on("error", () => {}); // EPIPE when grok exits before reading the prompt; the exit status reports it.
        child.stdin.end(prompt);

        let usage: Usage | undefined;
        const errors: string[] = [];
        // Tool names by call id: the completed line may carry other arguments than the started one.
        const started = new Map<string, string>();
        let drained = false;
        let exit: Awaited<typeof exited>;
        try {
          for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
            let event: GrokEvent;
            try { event = JSON.parse(line) as GrokEvent; } catch { continue; }
            if (event.type === "result") {
              // Written once, at the end of a run that finished: the run's totals.
              usage = grokUsage(event.usage ?? {});
              if (event.is_error) errors.push(event.errors?.map(String).join("\n") || `grok ended with ${event.subtype}`);
            } else if (event.type === "assistant") {
              const text = (event.message?.content ?? []).map((block) => (block.type === "text" ? block.text ?? "" : "")).join("");
              if (text) yield { type: "message", text };
            } else if (event.type === "tool_call" && event.tool_call && event.call_id) {
              let name = started.get(event.call_id);
              if (name === undefined) {
                name = toolName(event.tool_call);
                started.set(event.call_id, name);
                yield { type: "tool", name, status: "started" };
              }
              if (event.subtype === "completed") yield { type: "tool", name, status: failed(event.tool_call) ? "failed" : "completed" };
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
        if (stopped) {
          yield { type: "terminal", status: "interrupted", usage: turnUsage };
          return;
        }
        if (exit.error) errors.push(exit.error.message);
        else if (exit.code !== 0) errors.push(exitMessage("grok", exit.code, exit.signal));
        if (errors.length === 0 && usage) {
          yield { type: "terminal", status: "completed", usage };
          return;
        }
        // A run that fails, is cancelled or is stopped by a hook writes no result line.
        const error = [...(errors.length ? errors : ["Grok ended without a result"]), stderr.trim()].filter(Boolean).join("\n");
        yield { type: "terminal", status: "failed", error, usage: turnUsage };
      },
      async close() {
        for (const kill of running) kill();
      },
    };
  }
}
