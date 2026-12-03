import { join } from "node:path";
import { HARNESS_SETTINGS_DIR } from "./harness-env.js";
import { AcpHarness, type AcpFlavor } from "./harness-acp.js";
import { localLauncher, type ProcessLauncher } from "./harness.js";

/** Grok Build's built-ins that write or spawn subagents; the shell stays, and its non-read-only commands are refused as permission requests. */
export const GROK_DISALLOWED_TOOLS = "write,search_replace,Agent";

/** Grok Build's scanners for Cursor and Claude Code project files (skills, rules, agents, MCP servers, hooks), all turned off. */
const COMPAT_OFF = Object.fromEntries(
  ["CURSOR", "CLAUDE"].flatMap((tool) => ["SKILLS", "RULES", "AGENTS", "MCPS", "HOOKS"].map((kind) => [`GROK_${tool}_${kind}_ENABLED`, "0"])),
);

/**
 * `grok agent stdio`. Global flags go before `agent`, agent flags before `stdio`. Grok's own read-only
 * sandbox needs bubblewrap, which the container (no capabilities, default seccomp profile) refuses, as with
 * Codex: inside the container its read-only mounts and dropped capabilities are the sandbox instead.
 * Grok loads the working directory's AGENTS.md only for a trusted folder, so the runner puts Leveret's
 * standing instructions at the start of the turn prompt instead (`RunDir.turnPrompt`).
 */
export const grokFlavor: AcpFlavor = {
  id: "grok",
  args: (o, contained) => [
    ...(contained ? [] : ["--sandbox", "read-only"]),
    "--no-subagents", "--no-memory", "--no-plan",
    // Grok Build 2.0.9: "Disable web search and web fetch tools".
    ...(o.web === "off" ? ["--disable-web-search"] : []),
    "--disallowed-tools", GROK_DISALLOWED_TOOLS,
    "agent", "--no-leader",
    "-m", o.model,
    ...(o.effort ? ["--reasoning-effort", o.effort] : []),
    "stdio",
  ],
  env: (o) => ({
    ...o.env,
    HOME: o.home,
    GROK_HOME: join(o.home, HARNESS_SETTINGS_DIR.grok),
    GROK_DISABLE_AUTOUPDATER: "1",
    GROK_SUBAGENTS: "0",
    GROK_MEMORY: "0",
    GROK_WRITE_FILE: "0",
    // Lenses look things up online, as with Claude's WebFetch; Grok turns web fetch off by default.
    GROK_WEB_FETCH: o.web === "off" ? "0" : "1",
    ...COMPAT_OFF,
  }),
  // Without an API key, the login `grok login` cached in GROK_HOME.
  authMethod: (env) => (env.XAI_API_KEY ? "xai.api_key" : "cached_token"),
  configModel: false,
  inputIncludesCache: true,
};

export class GrokHarness extends AcpHarness {
  constructor(command = "grok", killGraceMs = 5_000, launcher: ProcessLauncher = localLauncher) {
    super(grokFlavor, command, killGraceMs, launcher);
  }
}
