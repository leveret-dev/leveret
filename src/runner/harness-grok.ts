import { randomUUID } from "node:crypto";
import { posix } from "node:path";
import { createInterface } from "node:readline";
import { AcpHarness, type AcpFlavor, type RpcError } from "./harness-acp.js";
import { HARNESS_SETTINGS_DIR } from "./harness-env.js";
import { addUsage, appendTail, exitMessage, graceKill, limitOf, localLauncher, toml, UNREPORTED_USAGE, type Harness, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type Limit, type ProcessLauncher, type Usage } from "./harness.js";

/** The name of Leveret's MCP server in Grok's config; its tools are `leveret__<tool>`. */
const MCP_SERVER = "leveret";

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
 * internal namespaces (`cursor`, `builtin`) appear beside Leveret's server; under `--always-approve`, `--deny`
 * rules still refuse those connectors while allowing Leveret's server. `MCPTool(*)` would deny Leveret's tools too.
 */
const mcpDenyRules = (prefix = `${MCP_SERVER}__`): string[] =>
  [...prefix].map((char, i) => `MCPTool(${prefix.slice(0, i)}[!${char}]*)`);

/**
 * The `grok -p` arguments of one turn; the prompt follows on stdin.
 *
 * Inside the review container, its read-only mounts (including `.grok/config.toml` and instruction directories),
 * dropped capabilities and network lock are the sandbox: Grok keeps its full native built-in toolset (no
 * `--tools` whitelist) under `--always-approve`, while `--deny` rules still refuse non-Leveret MCP connectors
 * and confine file-read built-ins away from `$GROK_HOME`, `/proc` and `/dev/fd`.
 * Grok loads the working directory's AGENTS.md only for a trusted folder, and no `--trust` is passed, so the
 * runner puts Leveret's standing instructions at the start of the turn prompt instead (`RunDir.turnPrompt`).
 */
export function grokArgs(o: HarnessOpenOptions): string[] {
  return [...grokFeatures(o), "--always-approve", ...grokDenyRules(o), ...grokRoute(o), "--output-format", "stream-json", "-p"];
}

const grokFeatures = (o: HarnessOpenOptions): string[] => [
  "--no-memory", "--no-plan",
  // Grok Build 2.0.13: "Disable web search and web fetch tools".
  ...(o.web === "off" ? ["--disable-web-search"] : []),
];
const grokDenyRules = (o: HarnessOpenOptions): string[] => [
  ...mcpDenyRules().flatMap((rule) => ["--deny", rule]),
  "--deny", `Read(${posix.join(o.home, HARNESS_SETTINGS_DIR.grok)}/**)`, "--deny", "Read(/proc/**)", "--deny", "Read(/dev/fd/**)",
];
const grokRoute = (o: HarnessOpenOptions): string[] => [...(o.model ? ["-m", o.model] : []), ...(o.effort ? ["--reasoning-effort", o.effort] : [])];

/**
 * `grok agent stdio`'s arguments (`LEVERET_GROK_DRIVER=acp`): the print driver's flags, with the deny rules before
 * `agent`, where they apply to every session the agent opens (Grok Build 2.0.21), and the route as the agent's own options.
 */
export function grokAgentArgs(o: HarnessOpenOptions): string[] {
  return [...grokFeatures(o), ...grokDenyRules(o), "agent", "--always-approve", ...grokRoute(o), "stdio"];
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
  /** `system`/`init`: the model the run uses, `unknown` when grok knows none. */
  model?: string;
  call_id?: string;
  tool_call?: Json;
  message?: { content?: Array<{ type?: string; text?: string }> };
  is_error?: boolean;
  errors?: unknown[];
  usage?: GrokUsage;
}

/** `server.tool` for an MCP call (`use_tool` with `server__tool`), a function's name, or `read`/`shell` for `readToolCall`/`shellToolCall`. */
export function grokToolName(call: Json): string {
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

export const grokToolFailed = (call: Json): boolean => Object.values(call).some((body) => {
  const result = record(record(body).result);
  return "error" in result || "failure" in result || "spawnError" in result;
});

/** Whether the runner wrote the reminder's submitted flag, as the container sees it. */
const submitted = (launcher: ProcessLauncher, flag: string) => new Promise<boolean>((resolve) => {
  const check = launcher.spawn("sh", ["-c", 'test -e "$0"', flag], { cwd: "/", env: {} });
  check.once("error", () => resolve(false));
  check.once("close", (code) => resolve(code === 0));
});

/**
 * Grok runs no Stop hook's reply (Grok Build 2.0.13), so the reminder is another prompt instead: a turn that completed
 * without the runner's submitted flag goes on, once, with the reminder in the same session (`run(prompt, true)`).
 */
async function* reminded(options: HarnessOpenOptions, launcher: ProcessLauncher, prompt: string, signal: AbortSignal,
  run: (prompt: string, again: boolean) => AsyncIterable<HarnessEvent>): AsyncIterable<HarnessEvent> {
  let first: Extract<HarnessEvent, { type: "terminal" }> | undefined;
  for await (const event of run(prompt, false)) {
    if (event.type === "terminal") first = event;
    else yield event;
  }
  // The abort is checked again after the flag: the deadline can fire while the check runs.
  if (!first || first.status !== "completed" || !options.reminder || signal.aborted || await submitted(launcher, options.reminder.flag) || signal.aborted) {
    if (first) yield first;
    return;
  }
  for await (const event of run(options.reminder.prompt, true)) {
    yield event.type === "terminal" ? { ...event, usage: {
      ...first.usage, ...event.usage, ...addUsage(first.usage, event.usage),
      // counts from either run are counts reported: the session is unreported only when neither run reported any
      ...(first.usage.unreported && event.usage.unreported ? { unreported: true } : { unreported: undefined }),
      // a reminder run that reported no counts names no model they ran on
      ...(event.usage.unreported ? { reportedModel: first.usage.reportedModel } : {}),
      // the largest prompt of either run decides a long-context price
      ...(first.usage.peakContext || event.usage.peakContext ? { peakContext: Math.max(first.usage.peakContext ?? 0, event.usage.peakContext ?? 0) } : {}),
    } } : event;
  }
}

export class GrokHarness implements Harness {
  readonly id = "grok" as const;
  constructor(private readonly command = "grok", private readonly killGraceMs = 5_000, private readonly launcher: ProcessLauncher = localLauncher) {}

  async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    const { command, killGraceMs, launcher } = this;
    const running = new Set<() => void>();
    /** One `grok -p` run of `prompt`, in the session that `session` names. */
    async function* run(prompt: string, session: string[], signal: AbortSignal): AsyncIterable<HarnessEvent> {
      const child = launcher.spawn(command, [...session, ...grokArgs(options)], { cwd: options.cwd, env: grokEnv(options) });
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
      let finished = false;
      let model: string | undefined;
      const errors: string[] = [];
      // Tool names by call id: the completed line may carry other arguments than the started one.
      const started = new Map<string, string>();
      let drained = false;
      let exit: Awaited<typeof exited>;
      try {
        for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
          let event: GrokEvent;
          try { event = JSON.parse(line) as GrokEvent; } catch { continue; }
          if (event.type === "system" && event.subtype === "init" && typeof event.model === "string" && event.model !== "unknown") {
            model = event.model.slice(0, 160);
          } else if (event.type === "result") {
            // Written once, at the end of a run that finished: the run's totals.
            finished = true;
            // a result without a usage object reported no counts
            usage = event.usage ? grokUsage(event.usage) : undefined;
            if (event.is_error) errors.push(event.errors?.map(String).join("\n") || `grok ended with ${event.subtype}`);
          } else if (event.type === "assistant") {
            const text = (event.message?.content ?? []).map((block) => (block.type === "text" ? block.text ?? "" : "")).join("");
            if (text) yield { type: "message", text };
          } else if (event.type === "thinking") {
            yield { type: "activity" };
          } else if (event.type === "tool_call" && event.tool_call && event.call_id) {
            let name = started.get(event.call_id);
            if (name === undefined) {
              name = grokToolName(event.tool_call);
              started.set(event.call_id, name);
              yield { type: "tool", name, status: "started" };
            }
            if (event.subtype === "completed") yield { type: "tool", name, status: grokToolFailed(event.tool_call) ? "failed" : "completed" };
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

      const turnUsage: Usage = { ...usage ?? UNREPORTED_USAGE, ...(model ? { reportedModel: model } : {}) };
      const providerError = errors.join("\n");
      const rateLimited = limitOf(providerError || stderr);
      if (stopped && !rateLimited) {
        yield { type: "terminal", status: "interrupted", usage: turnUsage };
        return;
      }
      if (exit.error) errors.push(exit.error.message);
      else if (exit.code !== 0) errors.push(exitMessage("grok", exit.code, exit.signal));
      if (errors.length === 0 && finished) {
        yield { type: "terminal", status: "completed", usage: turnUsage };
        return;
      }
      // A run that fails, is cancelled or is stopped by a hook writes no result line.
      const error = [...(errors.length ? errors : ["Grok ended without a result"]), stderr.trim()].filter(Boolean).join("\n");
      yield { type: "terminal", status: "failed", error, ...(rateLimited ? { rateLimited } : {}), usage: turnUsage };
    }
    return {
      runTurn(prompt: string, signal: AbortSignal): AsyncIterable<HarnessEvent> {
        const session = options.resume ?? randomUUID();
        return reminded(options, launcher, prompt, signal, async function* (text, again) {
          for await (const event of run(text, [options.resume || again ? "--resume" : "--session-id", session], signal)) {
            yield event.type === "terminal" ? { ...event, session } : event;
          }
        });
      },
      async close() {
        for (const kill of running) kill();
      },
    };
  }
}

/** Grok's `session/prompt` usage (`_meta.usage`), whose `inputTokens` counts the cached tokens too (Grok Build 2.0.21). */
export function grokAcpUsage(response: Record<string, unknown>): Usage | undefined {
  const meta = record(response._meta);
  const u = record(meta.usage);
  if (!Object.keys(u).length) return undefined;
  const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
  const cachedInput = count(u.cachedReadTokens);
  const cacheWrite = count(u.cacheCreationTokens);
  return {
    input: Math.max(0, count(u.inputTokens) - cachedInput - cacheWrite),
    cachedInput,
    cacheWrite,
    output: count(u.outputTokens),
    reasoning: count(u.reasoningTokens),
    ...(typeof meta.modelId === "string" && meta.modelId ? { reportedModel: meta.modelId.slice(0, 160) } : {}),
  };
}

/** Grok's JSON-RPC code for a turn a rate limit ended. */
const RATE_LIMITED = -32003;

/**
 * The limit an agent's error names by its own code (Grok's `-32003`, its message telling a usage limit from a rate
 * limit) or by the HTTP status of the failed model call; `false` for a status that is none. Undefined: no verdict.
 */
export function grokErrorLimit(error: RpcError): Limit | false | undefined {
  if (error.code === RATE_LIMITED) return limitOf(error.message) ?? "short";
  const status = record(error.data).http_status;
  if (typeof status !== "number") return undefined;
  return status === 429 ? "short" : status === 503 || status === 529 ? "capacity" : false;
}

/**
 * `grok agent stdio` (`LEVERET_GROK_DRIVER=acp`), the same sandbox as `grok -p`: Leveret's MCP server from the pinned
 * `config.toml`, the login from `GROK_HOME` or `XAI_API_KEY` (no `authenticate`, which starts a sign-in), model and
 * effort on the argv, and sessions resumed with `session/resume`.
 */
export const grokFlavor: AcpFlavor = {
  id: "grok",
  args: grokAgentArgs,
  env: grokEnv,
  configModel: false,
  configMcp: true,
  resumes: true,
  usage: grokAcpUsage,
  errorLimit: grokErrorLimit,
};

/** Grok over ACP: one `grok agent stdio` process and session per harness session (#248), the reminder as its next prompt. */
export class GrokAcpHarness extends AcpHarness {
  constructor(command = "grok", killGraceMs = 5_000, launcher: ProcessLauncher = localLauncher, waitMs?: number) {
    super(grokFlavor, command, killGraceMs, launcher, waitMs);
  }

  override async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    const session = await super.open(options);
    return { ...session, runTurn: (prompt, signal) => reminded(options, this.launcher, prompt, signal, (text) => session.runTurn(text, signal)) };
  }
}
