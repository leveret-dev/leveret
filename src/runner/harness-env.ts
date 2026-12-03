import type { Harness } from "./harness.js";

/** The login variables each harness reads; subscription logins live in the per-run home instead. */
export const HARNESS_LOGIN_VARS: Record<Harness["id"], readonly string[]> = {
  claude: ["ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"],
  codex: ["CODEX_API_KEY", "OPENAI_API_KEY"],
  grok: ["XAI_API_KEY"],
  antigravity: ["GEMINI_API_KEY"],
};

/** Each harness's settings and login directory in the per-run home (CLAUDE_CONFIG_DIR, CODEX_HOME, GROK_HOME, --gemini-dir). */
export const HARNESS_SETTINGS_DIR: Record<Harness["id"], string> = {
  claude: ".claude",
  codex: ".codex",
  grok: ".grok",
  antigravity: ".gemini",
};

/**
 * The file in the working directory each harness loads Leveret's instructions (the system prompt) from,
 * under the name it reads natively; `prepareRun` writes it. A harness without one gets the system prompt
 * from its adapter: Claude Code through `systemPrompt` (with `settingSources: []` it loads no CLAUDE.md),
 * Grok Build as the first prompt block (it loads AGENTS.md only in a trusted folder), Antigravity through
 * its `_meta` system-prompt append.
 */
export const HARNESS_INSTRUCTIONS_FILE: Partial<Record<Harness["id"], string>> = {
  codex: "AGENTS.md",
};

const PASSED = ["PATH", "LANG", "TZ"];

/**
 * The environment allowlist of a harness process, built from the host environment: `PATH`, `LANG`, `TZ`
 * and the harness's login variables, when set. Nothing else passes (on CI, `GITHUB_TOKEN` and other
 * secrets stay out). The adapters add `HOME` and the harness's home variables from the per-run home and
 * Leveret's MCP variables from `HarnessOpenOptions.mcp`; inside the container `PATH` is the image's own.
 */
export function harnessEnv(harness: Harness["id"], host: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const env: Record<string, string> = {};
  for (const name of [...PASSED, ...HARNESS_LOGIN_VARS[harness]]) {
    const value = host[name];
    if (value) env[name] = value;
  }
  return env;
}
