import type { Harness } from "./harness.js";

export const DEFAULT_HARNESS: Harness["id"] = "codex";
/**
 * How a record names a route's model: its own, or the harness's default with the CLI that picked it (`latestClis`),
 * so runs on two CLI versions stay apart.
 */
export const modelLabel = (model: string | undefined, cli?: { name: string }): string => model ?? `harness default (${cli?.name ?? "CLI unknown"})`;
/**
 * The small, fast model lens selection runs on when no route names one, with the effort it needs there: a wrongly
 * skipped lens costs more than the step, and Luna at low effort misjudges (Haiku keeps the medium every Claude 5.5
 * model defaults to).
 */
export const SMALL_MODELS: Partial<Record<Harness["id"], { model: string; effort: "medium" | "high" }>> = {
  claude: { model: "haiku", effort: "medium" },
  codex: { model: "gpt-6-luna", effort: "high" },
};

/** Leveret's effort scale, least first. */
export const EFFORT_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
export type Effort = typeof EFFORT_LEVELS[number];

/** The levels of Leveret's scale each harness takes, least first (Codex 0.173 sends `off` as `none`). */
export const HARNESS_EFFORTS: Record<Harness["id"], readonly Effort[]> = {
  codex: ["off", "minimal", "low", "medium", "high", "xhigh"],
  claude: ["low", "medium", "high", "xhigh", "max"],
  grok: ["low", "medium", "high", "xhigh"],
  antigravity: ["low", "medium", "high", "xhigh"],
};

/**
 * The effort a harness runs at: the requested level held to the host's cap, then the harness's nearest level at or
 * below it, or its lowest when it takes nothing that low.
 */
export function harnessEffort(harness: Harness["id"], requested: Effort, cap?: Effort): Effort {
  const rank = (level: Effort) => EFFORT_LEVELS.indexOf(level);
  const wanted = cap && rank(cap) < rank(requested) ? cap : requested;
  const levels = HARNESS_EFFORTS[harness];
  return levels.findLast((level) => rank(level) <= rank(wanted)) ?? levels[0]!;
}

/** The login variables each harness reads; subscription logins live in the per-run home instead. */
export const HARNESS_LOGIN_VARS: Record<Harness["id"], readonly string[]> = {
  claude: ["ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"],
  codex: ["CODEX_API_KEY", "OPENAI_API_KEY"],
  grok: ["XAI_API_KEY"],
  antigravity: ["GEMINI_API_KEY"],
};

/** Up to three Claude subscription accounts, in failover order; only the active one reaches the harness. */
export const CLAUDE_ACCOUNT_VARS = ["CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN_2", "CLAUDE_CODE_OAUTH_TOKEN_3"] as const;

/** The variables holding distinct Claude OAuth tokens, in failover order; none when an API key is set, since Claude Code prefers it. */
export function claudeAccounts(host: NodeJS.ProcessEnv): string[] {
  if (host.ANTHROPIC_API_KEY) return [];
  return CLAUDE_ACCOUNT_VARS.filter((name, index) => host[name] && CLAUDE_ACCOUNT_VARS.findIndex((other) => host[other] === host[name]) === index);
}

/**
 * `LEVERET_<HARNESS>_TELEMETRY`: unset leaves telemetry to the harness's own default; on, true or 1 forces it on,
 * off, false or 0 forces it off (any case). Any other value is refused.
 */
export function harnessTelemetry(harness: Harness["id"], env: NodeJS.ProcessEnv): boolean | undefined {
  const name = `LEVERET_${harness.toUpperCase()}_TELEMETRY`;
  const value = env[name];
  if (!value) return undefined;
  const v = value.toLowerCase();
  if (["on", "true", "1"].includes(v)) return true;
  if (["off", "false", "0"].includes(v)) return false;
  throw new Error(`${name} must be on, off, true, false, 1 or 0, not ${JSON.stringify(value)}`);
}

/** The variables that force each harness's telemetry, where it reads them; Codex and Antigravity take flags instead. */
const TELEMETRY_ENV: Partial<Record<Harness["id"], { on: Record<string, string>; off: Record<string, string> }>> = {
  claude: { on: {}, off: { DISABLE_TELEMETRY: "1", DISABLE_ERROR_REPORTING: "1" } },
  grok: {
    on: { GROK_TELEMETRY_ENABLED: "1" },
    off: { DISABLE_TELEMETRY: "1", DISABLE_ERROR_REPORTING: "1", GROK_TELEMETRY_ENABLED: "0", GROK_TELEMETRY_TRACE_UPLOAD: "0" },
  },
};

/**
 * The hosts a harness without web access may reach, through the egress proxy, port 443: its model provider's
 * API and the endpoints its login refreshes against. Checked against each pinned CLI's binary; unverified
 * against live traffic for Grok Build and Antigravity (docs/app.md lists what was checked).
 */
export const HARNESS_PROVIDER_HOSTS: Record<Harness["id"], readonly string[]> = {
  // The Messages API; platform.claude.com/v1/oauth/token refreshes a Claude subscription login.
  claude: ["api.anthropic.com", "platform.claude.com"],
  // The API; chatgpt.com serves a ChatGPT login's Codex backend, auth.openai.com refreshes that login.
  codex: ["api.openai.com", "chatgpt.com", "auth.openai.com"],
  // The API (XAI_API_KEY); cli-chat-proxy.grok.com serves a Grok subscription login, auth.x.ai refreshes it.
  grok: ["api.x.ai", "cli-chat-proxy.grok.com", "auth.x.ai"],
  // Cloud Code (the CLI's default endpoint and the production one), the Gemini API (GEMINI_API_KEY) and Google's token endpoint.
  antigravity: ["daily-cloudcode-pa.googleapis.com", "cloudcode-pa.googleapis.com", "generativelanguage.googleapis.com", "oauth2.googleapis.com"],
};

export const CODEX_PROVIDER_KEY = "LEVERET_CODEX_API_KEY";

/** The operator's Responses API endpoint, kept separate from Codex's OpenAI login. */
export function codexProviderUrl(env: NodeJS.ProcessEnv, namedKey = false): URL | undefined {
  if (!env.LEVERET_CODEX_BASE_URL) return undefined;
  const url = URL.parse(env.LEVERET_CODEX_BASE_URL);
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || /[?#]/.test(url.href)) {
    throw new Error("LEVERET_CODEX_BASE_URL must be an HTTP(S) base URL without credentials, a query, or a fragment");
  }
  if (url.protocol === "http:" && (namedKey || env[CODEX_PROVIDER_KEY])) {
    throw new Error("Custom Codex bearer authentication requires an HTTPS endpoint");
  }
  return url;
}

export function providerHosts(harness: Harness["id"], env: NodeJS.ProcessEnv): readonly string[] {
  const url = harness === "codex" ? codexProviderUrl(env) : undefined;
  return url ? [`${url.hostname}:${url.port || (url.protocol === "https:" ? 443 : 80)}`] : HARNESS_PROVIDER_HOSTS[harness];
}

/** Each harness's settings and login directory in the per-run home (CLAUDE_CONFIG_DIR, CODEX_HOME, GROK_HOME, --gemini-dir). */
export const HARNESS_SETTINGS_DIR: Record<Harness["id"], string> = {
  claude: ".claude",
  codex: ".codex",
  grok: ".grok",
  antigravity: ".gemini",
};

/**
 * Where each harness's CLI lives in a home, as its official installer lays it out (measured with Claude Code
 * 2.1.337, Codex 0.174.0, Grok Build 2.0.9 and Antigravity 1.5.24; ~/.local/bin holds every launcher). Only these
 * paths are copied into the CLI store (src/runner/harness-install.ts), from which a review mounts them read-only at
 * the same paths, so the harness, or a checkout script it runs, can neither replace its CLI nor plant a command on
 * PATH.
 */
export const HARNESS_CLI_PATHS: Record<Harness["id"], readonly string[]> = {
  claude: [".local/bin", ".local/share/claude"],
  codex: [".local/bin", ".codex/packages"],
  grok: [".local/bin", ".grok/bin", ".grok/downloads", ".grok/runtime"],
  antigravity: [".local/bin"],
};

/**
 * The file each harness loads Leveret's standing instructions from (the same for every phase of every review),
 * under the name it reads natively, relative to the per-run home; `prepareRun` writes it. Codex reads
 * `AGENTS.md` from its working directory `work/`. Claude Code reads the user-level `CLAUDE.md` in its config
 * directory (`settingSources: ["user"]`); the `project` source would also load nested CLAUDE.md files from
 * project/, so it stays off. A harness that loads no such file under Leveret's isolation settings gets the
 * standing text at the start of each turn prompt (`RunDir.turnPrompt`): Grok Build (AGENTS.md only in a
 * trusted folder) and Antigravity.
 */
export const HARNESS_INSTRUCTIONS_FILE: Partial<Record<Harness["id"], string>> = {
  codex: "work/AGENTS.md",
  claude: ".claude/CLAUDE.md",
};

/**
 * Where each harness loads instructions from its own home (measured by planting a file at each candidate path:
 * Grok Build 2.0.13, Antigravity 1.5.25 with its default customizations on), relative to the per-run home; a trailing
 * `/` names a directory of rule files. The home is writable and shared by a review's phases, so a turn could leave
 * instructions here for the next phase; in the container each is mounted read-only from Leveret's own copy:
 * the standing instructions for the harness's `HARNESS_INSTRUCTIONS_FILE`, an empty file or directory otherwise.
 */
export const HARNESS_HOME_INSTRUCTIONS: Record<Harness["id"], readonly string[]> = {
  claude: [".claude/CLAUDE.md", ".claude/settings.json", ".claude/rules/", ".claude/agents/", ".claude/skills/", ".claude/commands/"],
  // hooks.json and config.toml hold Leveret's Stop hook and its trust entry (prepareRun); Codex loads both as its user
  // config, and with it environments.toml, whose [[environments]] programs it starts: pinned empty. `codex app-server`
  // has no `--ignore-rules`, so the rules directory is pinned empty too.
  codex: [".codex/AGENTS.md", ".codex/AGENTS.override.md", ".codex/hooks.json", ".codex/config.toml", ".codex/environments.toml", ".codex/skills/", ".codex/agents/", ".agents/skills/", ".codex/rules/"],
  grok: [".grok/AGENTS.md", ".grok/config.toml", ".grok/rules/", ".grok/agents/", ".grok/skills/", ".grok/hooks/"],
  antigravity: [".gemini/GEMINI.md", ".gemini/AGENTS.md", ".gemini/settings.json", ".gemini/config/"],
};

const PASSED = ["PATH", "LANG", "TZ"];

/**
 * The environment allowlist of a harness process, built from the host environment: `PATH`, `LANG`, `TZ`,
 * the harness's login variables and its `LEVERET_<HARNESS>_TELEMETRY`, when set, plus the variables that setting forces. Nothing else passes (on CI, `GITHUB_TOKEN` and other
 * secrets stay out). The adapters add `HOME` and the harness's home variables from the per-run home and
 * Leveret's MCP variables from `HarnessOpenOptions.mcp`; inside the container `PATH` is the image's own.
 */
export function harnessEnv(harness: Harness["id"], host: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const env: Record<string, string> = {};
  const telemetry = harnessTelemetry(harness, host);
  const login = harness === "codex" && codexProviderUrl(host) ? ["LEVERET_CODEX_BASE_URL", CODEX_PROVIDER_KEY] : HARNESS_LOGIN_VARS[harness];
  for (const name of [...PASSED, ...login, `LEVERET_${harness.toUpperCase()}_TELEMETRY`]) {
    const value = host[name];
    if (value) env[name] = value;
  }
  const [account] = harness === "claude" ? claudeAccounts(host) : [];
  if (account) env.CLAUDE_CODE_OAUTH_TOKEN = host[account]!;
  if (telemetry !== undefined) Object.assign(env, TELEMETRY_ENV[harness]?.[telemetry ? "on" : "off"]);
  return env;
}
