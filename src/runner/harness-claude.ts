import { query as sdkQuery, type EffortLevel, type ModelUsage, type Options, type SDKResultMessage } from "@anthropic-ai/claude-agent-sdk";
import { join } from "node:path";
import { HARNESS_SETTINGS_DIR } from "./harness-env.js";
import { appendTail, type Harness, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type ProcessLauncher, type Usage } from "./harness.js";

/** Read-only built-ins the reviewer may use; lenses look things up online, so the web tools stay unless web access is off. */
const CLAUDE_FILE_TOOLS = ["Read", "Grep", "Glob"];
const CLAUDE_WEB_TOOLS = ["WebFetch", "WebSearch"];
export const CLAUDE_READ_ONLY_TOOLS = [...CLAUDE_FILE_TOOLS, ...CLAUDE_WEB_TOOLS];
/**
 * The only built-ins in the model's context: the read-only ones, and ToolSearch, behind which Claude Code may
 * defer MCP tools. Every other built-in (writes, shell, subagents, skills, scheduling) never loads.
 */
export const CLAUDE_TOOLS = [...CLAUDE_READ_ONLY_TOOLS, "ToolSearch"];


/**
 * Starts the `claude` CLI through the launcher (inside the review's container) instead of the SDK's bundled
 * binary on the host. The SDK does not read stderr from a custom process, so it is forwarded here.
 */
function launcherSpawn(launcher: ProcessLauncher, stderr: (data: string) => void): Pick<Options, "pathToClaudeCodeExecutable" | "spawnClaudeCodeProcess"> {
  return {
    // A bare name is resolved on the container's PATH: the stored CLI, mounted read-only.
    pathToClaudeCodeExecutable: "claude",
    spawnClaudeCodeProcess: ({ command, args, cwd, env }) => {
      const defined = Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== undefined));
      const child = launcher.spawn(command, args, { cwd: cwd ?? "/", env: defined });
      child.stderr.setEncoding("utf8").on("data", stderr);
      return child;
    },
  };
}

/**
 * The allow rules of the read-only built-ins. In the container, its mounts confine them. On the host
 * (`--sandbox=none`) the file tools are confined by path, so under `dontAsk` every other host path is denied;
 * a `Read` rule also covers Grep and Glob, and `//` marks an absolute path.
 */
function readRules(o: HarnessOpenOptions, contained: boolean): string[] {
  const web = o.web === "off" ? [] : CLAUDE_WEB_TOOLS;
  if (contained) return [...CLAUDE_FILE_TOOLS, ...web];
  return [...(o.readable ?? [o.cwd]).flatMap((path) => [`Read(/${path})`, `Read(/${path}/**)`]), ...web];
}

export function claudeQueryOptions(o: HarnessOpenOptions, abortController: AbortController, stderr: (data: string) => void, launcher?: ProcessLauncher): Options {
  const configDir = join(o.home, HARNESS_SETTINGS_DIR.claude);
  const { onStop } = o;
  return {
    cwd: o.cwd,
    model: o.model,
    ...(o.effort ? { effort: o.effort as EffortLevel } : {}),
    // Claude Code's own system prompt, unchanged: a string would replace it, and Leveret's instructions open the turn prompt.
    systemPrompt: { type: "preset", preset: "claude_code" },
    // Only the user source, whose directory is the per-run CLAUDE_CONFIG_DIR: it loads Leveret's standing
    // CLAUDE.md there and nothing else of ours (no settings.json, hooks, skills, agents or commands).
    settingSources: ["user"],
    strictMcpConfig: true,
    persistSession: false,
    permissionMode: "dontAsk",
    mcpServers: { leveret: { type: "stdio", command: o.mcp.command, args: o.mcp.args, env: o.mcp.env } },
    tools: o.web === "off" ? CLAUDE_TOOLS.filter((tool) => !CLAUDE_WEB_TOOLS.includes(tool)) : CLAUDE_TOOLS,
    allowedTools: [...readRules(o, launcher?.contained === true), "mcp__leveret__*"],
    // The login sits outside the working directory, but in the container the `Read` allow rule above covers
    // every path; a path-scoped deny rule wins over it (and applies to Grep and Glob as well). /proc holds
    // every process's environment and open files, and /dev/fd links to the reading process's open files.
    disallowedTools: [`Read(/${configDir}/**)`, "Read(//proc/**)", "Read(//dev/fd/**)"],
    // The SDK replaces the child environment instead of merging, so this is all the harness sees.
    env: {
      ...o.env,
      HOME: o.home,
      CLAUDE_CONFIG_DIR: configDir,
      CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
      // The version a review runs is the one it picked from the CLI store; updates go through leveret-harness.
      DISABLE_AUTOUPDATER: "1",
      ENABLE_CLAUDEAI_MCP_SERVERS: "false",
    },
    // An SDK callback, not a settings hook: it runs in Leveret's process, and no settings file can add one.
    ...(onStop ? { hooks: { Stop: [{ hooks: [async () => {
      const reason = onStop();
      return reason ? { decision: "block" as const, reason } : {};
    }] }] } } : {}),
    abortController,
    stderr,
    ...(launcher ? launcherSpawn(launcher, stderr) : {}),
  };
}

const ZERO: Usage = { input: 0, cachedInput: 0, cacheWrite: 0, output: 0 };

interface ApiUsage {
  input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  output_tokens?: number | null;
}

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
export function claudeResultUsage(result: SDKResultMessage): Usage {
  const models = Object.values(result.modelUsage ?? {}) as ModelUsage[];
  if (models.length === 0) return apiUsage(result.usage);
  return models.reduce<Usage>((sum, m) => addUsage(sum, {
    input: m.inputTokens,
    cachedInput: m.cacheReadInputTokens,
    cacheWrite: m.cacheCreationInputTokens,
    output: m.outputTokens,
    ...(m.thinkingTokens !== undefined ? { reasoning: m.thinkingTokens } : {}),
  }), { ...ZERO });
}

function resultEvent(result: SDKResultMessage, aborted: boolean): HarnessEvent {
  const usage = claudeResultUsage(result);
  if (result.subtype === "success" && !result.is_error) return { type: "terminal", status: "completed", usage };
  if (aborted) return { type: "terminal", status: "interrupted", usage };
  const error = result.subtype === "success" ? result.result : [result.subtype, ...result.errors].join(": ");
  return { type: "terminal", status: "failed", error, usage };
}

interface Block { type: string; id?: string; name?: string; text?: string; tool_use_id?: string; is_error?: boolean }

export class ClaudeHarness implements Harness {
  readonly id = "claude" as const;
  /** Without a launcher, the SDK starts its bundled CLI on the host (`--sandbox=none`). */
  constructor(private readonly query: typeof sdkQuery = sdkQuery, private readonly launcher?: ProcessLauncher) {}

  async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    const { query, launcher } = this;
    const running = new Set<AbortController>();
    return {
      async *runTurn(prompt: string, signal: AbortSignal): AsyncIterable<HarnessEvent> {
        const controller = new AbortController();
        const abort = () => controller.abort(signal.reason);
        if (signal.aborted) abort();
        signal.addEventListener("abort", abort, { once: true });
        running.add(controller);
        let stderr = "";
        const toolNames = new Map<string, string>();
        // Per API call, keyed by message id: streamed assistant messages repeat it once per content block.
        const callUsage = new Map<string, Usage>();
        let terminal: HarnessEvent | undefined;
        let failure: string | undefined;
        try {
          const turn = query({ prompt, options: claudeQueryOptions(options, controller, (data) => { stderr = appendTail(stderr, data); }, launcher) });
          for await (const message of turn) {
            if (message.type === "assistant") {
              if (message.message.usage) callUsage.set(message.message.id, apiUsage(message.message.usage));
              const text: string[] = [];
              for (const block of message.message.content as Block[]) {
                if (block.type === "text" && block.text) text.push(block.text);
                if (block.type === "tool_use" && block.id && block.name) {
                  toolNames.set(block.id, block.name);
                  yield { type: "tool", name: block.name, status: "started" };
                }
              }
              if (text.length) yield { type: "message", text: text.join("") };
            } else if (message.type === "user" && Array.isArray(message.message.content)) {
              for (const block of message.message.content as Block[]) {
                if (block.type !== "tool_result" || !block.tool_use_id) continue;
                const name = toolNames.get(block.tool_use_id);
                if (name) yield { type: "tool", name, status: block.is_error ? "failed" : "completed" };
              }
            } else if (message.type === "result") {
              terminal = resultEvent(message, controller.signal.aborted);
            }
          }
        } catch (error) {
          failure = error instanceof Error ? error.message : String(error);
        } finally {
          signal.removeEventListener("abort", abort);
          running.delete(controller);
        }
        if (!terminal) {
          // No result message arrives on abort or crash, so usage falls back to the API calls seen so far.
          const usage = [...callUsage.values()].reduce(addUsage, { ...ZERO });
          const error = [failure ?? "Claude Code ended without a result", stderr.trim()].filter(Boolean).join("\n");
          terminal = controller.signal.aborted ? { type: "terminal", status: "interrupted", usage } : { type: "terminal", status: "failed", error, usage };
        }
        yield terminal;
      },
      async close() {
        for (const controller of running) controller.abort();
      },
    };
  }
}
