import { join } from "node:path";
import { createInterface } from "node:readline";
import { HARNESS_SETTINGS_DIR } from "./harness-env.js";
import { appendTail, exitMessage, graceKill, localLauncher, type Harness, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type ProcessLauncher, type Usage } from "./harness.js";

/** Read-only built-ins the reviewer may use; lenses look things up online, so the web tools stay unless web access is off. */
const CLAUDE_FILE_TOOLS = ["Read", "Grep", "Glob"];
const CLAUDE_WEB_TOOLS = ["WebFetch", "WebSearch"];
export const CLAUDE_READ_ONLY_TOOLS = [...CLAUDE_FILE_TOOLS, ...CLAUDE_WEB_TOOLS];
/**
 * Built-ins offered in the model's context: read-only file/web tools, ToolSearch (behind which Claude Code may
 * defer MCP tools), and Agent (subagents, which inherit the parent's tool and path rules). Inside the container,
 * Bash is also enabled (the container is the sandbox); on the host (`--sandbox=none`), Bash stays off so
 * path-scoped Read rules continue to confine file access. File-editing built-ins never load.
 */
export const CLAUDE_TOOLS = [...CLAUDE_READ_ONLY_TOOLS, "ToolSearch", "Agent"];

/**
 * The allow rules of the built-ins. In the container, its mounts confine them and Bash is allowed. On the host
 * (`--sandbox=none`) the file tools are confined by path, so under `dontAsk` every other host path is denied;
 * a `Read` rule also covers Grep and Glob, and `//` marks an absolute path.
 */
function allowRules(o: HarnessOpenOptions, contained: boolean): string[] {
  const web = o.web === "off" ? [] : CLAUDE_WEB_TOOLS;
  if (contained) return [...CLAUDE_FILE_TOOLS, ...web, "Agent", "Bash"];
  return [...(o.readable ?? [o.cwd]).flatMap((path) => [`Read(/${path})`, `Read(/${path}/**)`]), ...web, "Agent"];
}

/**
 * The Stop hook of `HarnessOpenOptions.reminder`: it blocks the stop, once (`stop_hook_active` is set on the stop
 * that follows a block), while the runner has not written the submitted flag. POSIX sh; it reads the flag path
 * and the hook's JSON output from the claude process environment, so nothing needs quoting.
 */
export const CLAUDE_STOP_HOOK = `input=$(cat); [ -e "$LEVERET_SUBMITTED_FLAG" ] && exit 0; case $input in *'"stop_hook_active":true'*|*'"stop_hook_active": true'*) exit 0;; esac; printf '%s' "$LEVERET_STOP_REMINDER"`;

/**
 * The `claude -p` arguments of one turn; the prompt follows on stdin. Claude Code's own system prompt stays as
 * it is: Leveret's instructions open the turn prompt. Never `--bare`: it skips hooks and ignores
 * `CLAUDE_CODE_OAUTH_TOKEN`. The list flags take `=`, so a variadic option never swallows the next argument.
 */
export function claudeArgs(o: HarnessOpenOptions, contained = false): string[] {
  const configDir = join(o.home, HARNESS_SETTINGS_DIR.claude);
  // No `env`: the server inherits its variables (the bearer token) from the claude process, never from argv, which `ps` shows.
  const mcp = { mcpServers: { leveret: { type: "stdio", command: o.mcp.command, args: o.mcp.args } } };
  return [
    "-p", "--output-format", "stream-json", "--verbose",
    "--model", o.model,
    ...(o.effort ? ["--effort", o.effort] : []),
    // Only the user source, whose directory is the per-run CLAUDE_CONFIG_DIR: it loads Leveret's standing
    // CLAUDE.md there and nothing else of ours (no settings.json, hooks, skills, agents or commands).
    "--setting-sources", "user",
    "--strict-mcp-config",
    `--mcp-config=${JSON.stringify(mcp)}`,
    "--no-session-persistence",
    "--permission-mode", "dontAsk",
    `--tools=${[...(o.web === "off" ? CLAUDE_TOOLS.filter((tool) => !CLAUDE_WEB_TOOLS.includes(tool)) : CLAUDE_TOOLS), ...(contained ? ["Bash"] : [])].join(",")}`,
    `--allowedTools=${[...allowRules(o, contained), "mcp__leveret__*"].join(",")}`,
    // The login sits outside the working directory, but in the container the `Read` allow rule above covers
    // every path; a path-scoped deny rule wins over it (and applies to Grep and Glob as well). /proc holds
    // every process's environment and open files, and /dev/fd links to the reading process's open files.
    `--disallowedTools=${[`Read(/${configDir}/**)`, "Read(//proc/**)", "Read(//dev/fd/**)"].join(",")}`,
    // `--settings` applies whatever the setting sources; the user source has no settings.json of ours.
    ...(o.reminder ? [`--settings=${JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: CLAUDE_STOP_HOOK }] }] } })}`] : []),
  ];
}

/** The child environment: exactly the caller's allowlist, the MCP server's variables and the per-run home; `process.env` is not inherited. */
export function claudeEnv(o: HarnessOpenOptions): Record<string, string> {
  return {
    ...o.env,
    ...o.mcp.env,
    HOME: o.home,
    CLAUDE_CONFIG_DIR: join(o.home, HARNESS_SETTINGS_DIR.claude),
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
    // The version a review runs is the one it picked from the CLI store; updates go through leveret-harness.
    DISABLE_AUTOUPDATER: "1",
    ENABLE_CLAUDEAI_MCP_SERVERS: "false",
    // As the Agent SDK set it: the CLI's runtime sends no crash reports.
    BUN_ENABLE_CRASH_REPORTING: "0",
    ...(o.reminder ? {
      LEVERET_SUBMITTED_FLAG: o.reminder.flag,
      LEVERET_STOP_REMINDER: JSON.stringify({ decision: "block", reason: o.reminder.prompt }),
    } : {}),
  };
}

const ZERO: Usage = { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 };

interface ApiUsage {
  input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  output_tokens?: number | null;
}

interface ModelUsage { inputTokens: number; cacheReadInputTokens: number; cacheCreationInputTokens: number; outputTokens: number; thinkingTokens?: number }

/** The stream-json `result` event, the last line of a `claude -p` run. */
interface ResultMessage { type: "result"; subtype: string; is_error: boolean; result?: string; errors?: string[]; usage?: ApiUsage; modelUsage?: Record<string, ModelUsage> }

function apiUsage(usage: ApiUsage): Usage {
  return {
    input: usage.input_tokens ?? 0,
    cachedInput: usage.cache_read_input_tokens ?? 0,
    cacheWrite: usage.cache_creation_input_tokens ?? 0,
    output: usage.output_tokens ?? 0,
  };
}

function addUsage(a: Usage, b: Usage): Usage {
  const sum: Usage = { input: a.input + b.input, cachedInput: a.cachedInput + b.cachedInput, cacheWrite: (a.cacheWrite ?? 0) + (b.cacheWrite ?? 0), output: a.output + b.output };
  if (a.reasoning !== undefined || b.reasoning !== undefined) sum.reasoning = (a.reasoning ?? 0) + (b.reasoning ?? 0);
  return sum;
}

/** Sums `modelUsage` over every model the turn used (subagents and internal calls included); falls back to the main loop's `usage`. */
export function claudeResultUsage(result: ResultMessage): Usage {
  const models = Object.values(result.modelUsage ?? {});
  if (models.length === 0) return apiUsage(result.usage ?? {});
  return models.reduce<Usage>((sum, m) => addUsage(sum, {
    input: m.inputTokens,
    cachedInput: m.cacheReadInputTokens,
    cacheWrite: m.cacheCreationInputTokens,
    output: m.outputTokens,
    ...(m.thinkingTokens !== undefined ? { reasoning: m.thinkingTokens } : {}),
  }), { ...ZERO });
}

function resultEvent(result: ResultMessage, aborted: boolean): HarnessEvent {
  const usage = claudeResultUsage(result);
  if (result.subtype === "success" && !result.is_error) return { type: "terminal", status: "completed", usage };
  if (aborted) return { type: "terminal", status: "interrupted", usage };
  const error = result.subtype === "success" ? result.result ?? "error" : [result.subtype, ...(result.errors ?? [])].join(": ");
  return { type: "terminal", status: "failed", error, usage };
}

interface Block { type: string; id?: string; name?: string; text?: string; tool_use_id?: string; is_error?: boolean }
type StreamMessage =
  | { type: "assistant"; message?: { id: string; content?: Block[]; usage?: ApiUsage } }
  | { type: "user"; message?: { content?: string | Block[] } }
  | ResultMessage
  | { type: "system" };

export class ClaudeHarness implements Harness {
  readonly id = "claude" as const;
  /** Without a launcher, `claude` from the host's PATH runs on the host (`--sandbox=none`). */
  constructor(private readonly command = "claude", private readonly killGraceMs = 5_000, private readonly launcher: ProcessLauncher = localLauncher) {}

  async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    const { command, killGraceMs, launcher } = this;
    const running = new Set<() => void>();
    return {
      async *runTurn(prompt: string, signal: AbortSignal): AsyncIterable<HarnessEvent> {
        const child = launcher.spawn(command, claudeArgs(options, launcher.contained), { cwd: options.cwd, env: claudeEnv(options) });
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
        child.stdin.on("error", () => {}); // EPIPE when claude exits before reading the prompt; the exit status reports it.
        child.stdin.end(prompt);

        const toolNames = new Map<string, string>();
        // Per API call, keyed by message id: streamed assistant messages repeat it once per content block.
        const callUsage = new Map<string, Usage>();
        let result: ResultMessage | undefined;
        let drained = false;
        let exit: Awaited<typeof exited>;
        try {
          for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
            let message: StreamMessage;
            try { message = JSON.parse(line) as StreamMessage; } catch { continue; }
            if (typeof message !== "object" || message === null) continue;
            if (message.type === "assistant") {
              if (message.message?.usage) callUsage.set(message.message.id, apiUsage(message.message.usage));
              const text: string[] = [];
              for (const block of message.message?.content ?? []) {
                if (block.type === "text" && block.text) text.push(block.text);
                if (block.type === "tool_use" && block.id && block.name) {
                  toolNames.set(block.id, block.name);
                  yield { type: "tool", name: block.name, status: "started" };
                }
              }
              if (text.length) yield { type: "message", text: text.join("") };
            } else if (message.type === "user" && Array.isArray(message.message?.content)) {
              for (const block of message.message.content) {
                if (block.type !== "tool_result" || !block.tool_use_id) continue;
                const name = toolNames.get(block.tool_use_id);
                if (name) yield { type: "tool", name, status: block.is_error ? "failed" : "completed" };
              }
            } else if (message.type === "result") {
              result = message;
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

        if (result) {
          yield resultEvent(result, stopped);
          return;
        }
        // No result arrives on abort or crash, so usage falls back to the API calls seen so far.
        const usage = [...callUsage.values()].reduce(addUsage, { ...ZERO });
        if (stopped) {
          yield { type: "terminal", status: "interrupted", usage };
          return;
        }
        const failure = exit.error?.message ?? (exit.code !== 0 ? exitMessage("claude", exit.code, exit.signal) : "Claude Code ended without a result");
        yield { type: "terminal", status: "failed", error: [failure, stderr.trim()].filter(Boolean).join("\n"), usage };
      },
      async close() {
        for (const kill of running) kill();
      },
    };
  }
}
