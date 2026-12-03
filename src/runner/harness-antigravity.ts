import { join } from "node:path";
import { HARNESS_SETTINGS_DIR } from "./harness-env.js";
import { AcpHarness, type AcpFlavor } from "./harness-acp.js";
import { localLauncher, type ProcessLauncher } from "./harness.js";

/** The profile under `--gemini-dir` that the CLI uses for ACP: its login (`acp_token.json`), logs and state. */
export const ANTIGRAVITY_APP_DIR = "antigravity-acp";

/**
 * `agy acp`, as T3 Code starts it, with its profile in the per-run home. Its runtime unpacks into TMPDIR,
 * so TMPDIR is a directory in that profile (on the host's disk, not the container's /tmp tmpfs).
 * `--sandbox` (terminal restrictions) is for the host; inside the container the container is the sandbox.
 */
export const antigravityFlavor: AcpFlavor = {
  id: "antigravity",
  args: (o, contained) => [
    "acp",
    "--gemini-dir", join(o.home, HARNESS_SETTINGS_DIR.antigravity),
    // The CLI joins this beneath --gemini-dir.
    "--app-data-dir", ANTIGRAVITY_APP_DIR,
    "--disable-telemetry",
    "--include-default-customizations=false",
    ...(contained ? [] : ["--sandbox"]),
  ],
  env: (o) => ({
    ...o.env,
    HOME: o.home,
    GEMINI_HOME: join(o.home, HARNESS_SETTINGS_DIR.antigravity),
    TMPDIR: join(o.home, HARNESS_SETTINGS_DIR.antigravity, ANTIGRAVITY_APP_DIR, "tmp"),
    // Keep the Google login in the profile's file, not an OS keyring: the 1.5 CLI does so only when it believes it runs over SSH.
    AGY_ACP_FORCE_FILE_STORAGE: "1",
    SSH_CONNECTION: "127.0.0.1 0 127.0.0.1 0",
    AGY_CLI_DISABLE_AUTO_UPDATE: "1",
    // Never open a browser for a sign-in; without a stored login, `authenticate` fails and the turn reports it.
    BROWSER: "true",
  }),
  authMethod: (env) => (env.GEMINI_API_KEY ? "gemini-api-key" : "oauth-personal"),
  // Antigravity advertises `_meta.antigravity.systemPrompt.append` and appends the text to its own system prompt.
  systemPromptMeta: (init, systemPrompt) => {
    const extension = init.agentCapabilities?._meta?.antigravity as { systemPrompt?: { append?: unknown } } | undefined;
    return extension?.systemPrompt?.append === true ? { antigravity: { systemPrompt: { append: systemPrompt } } } : undefined;
  },
  configModel: true,
  // Antigravity's inputTokens leaves out cachedReadTokens; outputTokens already includes thoughtTokens.
  inputIncludesCache: false,
  // A failed model call (a bad key, an exhausted quota) arrives as a message, and the prompt still ends with end_turn.
  turnError: (message) => /⚠ agent executor error: (.+)/s.exec(message)?.[1].trim(),
};

export class AntigravityHarness extends AcpHarness {
  constructor(command = "agy", killGraceMs = 5_000, launcher: ProcessLauncher = localLauncher) {
    super(antigravityFlavor, command, killGraceMs, launcher);
  }
}
