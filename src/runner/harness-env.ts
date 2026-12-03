import type { Harness } from "./harness.js";

export const DEFAULT_HARNESS: Harness["id"] = "codex";
/** Each harness's default model; a harness without one needs `--model`. */
export const DEFAULT_MODELS: Partial<Record<Harness["id"], string>> = { codex: "gpt-5.6-sol", claude: "opus" };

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
