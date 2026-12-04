import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { isEntryPoint } from "../path.js";
import { ARCHIVE_VOLUME, LEVERET_IMAGE, resolveSandbox, type ContainerRuntime } from "./container.js";
import type { Harness } from "./harness.js";
import { CONTAINER_HOME } from "./run-dir.js";

type HarnessId = Harness["id"];

/**
 * Harness CLIs reach a review as archives (#113). Each is installed with its vendor's official installer, at its
 * latest version, into a home of its own in a volume that only install and update containers mount; deleting that
 * volume resets it. After an install or an update that changed the version, the home, minus what is not the
 * harness, is archived into the archive volume. A review picks each harness's latest archive once, at its start,
 * and extracts it into each fresh per-run home before Leveret writes its settings there.
 */
export const homeVolume = (harness: HarnessId): string => `leveret-harness-home-${harness}`;

interface InstallSpec {
  /** The vendor's installer, run with `HOME` set to the harness's home. */
  install: string;
  /** The CLI's own update command. */
  update: string;
  /** The command on `PATH` (`~/.local/bin`, as every installer links it). */
  bin: string;
  /** Paths under the home that are not the harness: caches, logs, locks and settings the installer writes. */
  exclude: readonly string[];
}

/**
 * Measured with each CLI's installer and update (Claude Code 2.1.337, Codex 0.174.0, Grok Build 2.0.9,
 * Antigravity 1.5.24): the excluded paths are everything they leave in the home besides the CLI itself. A
 * settings file left in the archive would load in every review, so settings directories are excluded too.
 */
export const HARNESS_INSTALL: Record<HarnessId, InstallSpec> = {
  claude: {
    install: "curl -fsSL https://claude.ai/install.sh | bash",
    update: "claude update",
    bin: "claude",
    // .claude/ holds only the installer's download directory; at run time it is the per-run settings directory.
    exclude: [".claude", ".local/state"],
  },
  codex: {
    install: "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
    update: "codex update",
    bin: "codex",
    // .codex/packages/ is the CLI; .codex/tmp/ holds its extracted helpers, recreated on every start.
    exclude: [".codex/tmp"],
  },
  grok: {
    install: "curl -fsSL https://x.ai/cli/unified/install.sh | bash",
    update: "grok update",
    bin: "grok",
    // .grok/bin, downloads/ and runtime/ (the unpacked runtime) are the CLI; config.toml is a settings file.
    exclude: [".grok/config.toml", ".grok/logs", ".grok/docs"],
  },
  antigravity: {
    install: "curl -fsSL https://antigravity.google/cli/install.sh | bash",
    update: "agy update",
    bin: "agy",
    // .gemini/ holds only the updater's state; at run time it is the per-run settings directory.
    exclude: [".gemini"],
  },
};

/** Left out of every archive: download caches, npm's logs, shell startup files and the update lock. */
const COMMON_EXCLUDE = [".cache", ".npm", ".profile", ".bashrc", ".bash_profile", ".zshrc", ".zshenv", ".leveret-update.lock"];

/** How many archives of one harness are kept: a review picks its archive at its start and may outlive a release or two. */
const KEEP = 3;

/**
 * Installs the harness when its home has none, else updates it, and archives the home when that version has no
 * archive yet. POSIX sh, run as `sh -c SCRIPT sh <excludes...>` with the spec in the environment. `flock` keeps
 * two updates of one harness from running at once. Prints the latest archive's name.
 */
export const UPDATE_SCRIPT = `set -eu
exec 9>"$HOME/.leveret-update.lock"
flock 9
if command -v "$LEVERET_BIN" >/dev/null 2>&1; then sh -c "$LEVERET_UPDATE" >&2; else sh -c "$LEVERET_INSTALL" >&2; fi
version=$("$LEVERET_BIN" --version 2>/dev/null | grep -oE '[0-9]+\\.[0-9]+\\.[0-9]+[^ )]*' | head -n 1)
[ -n "$version" ] || { echo "cannot read the version of $LEVERET_BIN" >&2; exit 1; }
name="$LEVERET_HARNESS-$version.tar.zst"
if [ ! -e "/archives/$name" ]; then
  for path; do set -- "$@" "--exclude=./$path"; shift; done
  tar --zstd -cf "/archives/.$name.tmp" -C "$HOME" "$@" .
  sha256sum "/archives/.$name.tmp" | cut -d ' ' -f 1 > "/archives/.$name.sha256.tmp"
  mv "/archives/.$name.sha256.tmp" "/archives/$name.sha256"
  mv "/archives/.$name.tmp" "/archives/$name"
fi
printf '%s\\n' "$name" > "/archives/.$LEVERET_HARNESS.latest.tmp"
mv "/archives/.$LEVERET_HARNESS.latest.tmp" "/archives/$LEVERET_HARNESS.latest"
ls -t /archives/"$LEVERET_HARNESS"-*.tar.zst | tail -n +${KEEP + 1} | while read -r old; do rm -f "$old" "$old.sha256"; done
printf '%s\\n' "$name"
`;

const exec = promisify(execFile);

async function runtimeRun(runtime: ContainerRuntime, args: string[]): Promise<string> {
  try {
    return (await exec(runtime, args, { maxBuffer: 16 << 20 })).stdout;
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr?.trim();
    throw new Error(`${runtime} ${args[0]} failed: ${stderr || (error as Error).message}`);
  }
}

/** The `run` argv that installs or updates a harness in its home volume and archives it. */
export function updateArgs(harness: HarnessId, image = LEVERET_IMAGE): string[] {
  const spec = HARNESS_INSTALL[harness];
  return [
    "run", "--rm", "--pull", "never",
    "-v", `${homeVolume(harness)}:${CONTAINER_HOME}`, "-v", `${ARCHIVE_VOLUME}:/archives`,
    "-e", `HOME=${CONTAINER_HOME}`, "-w", CONTAINER_HOME,
    // Claude Code writes its config (.claude.json) there, outside the home and so outside the archive.
    "-e", "CLAUDE_CONFIG_DIR=/tmp/claude-config",
    "-e", `LEVERET_HARNESS=${harness}`, "-e", `LEVERET_BIN=${spec.bin}`,
    "-e", `LEVERET_INSTALL=${spec.install}`, "-e", `LEVERET_UPDATE=${spec.update}`,
    image, "sh", "-c", UPDATE_SCRIPT, "sh", ...COMMON_EXCLUDE, ...spec.exclude,
  ];
}

/** Installs or updates `harness` and returns its latest archive's name. */
export async function updateHarness(runtime: ContainerRuntime, harness: HarnessId, image = LEVERET_IMAGE): Promise<string> {
  return (await runtimeRun(runtime, updateArgs(harness, image))).trim();
}

export interface HarnessArchive { archive: string; sha256: string }

/** Each harness's latest archive, read once at a review's start; a harness without one is not installed. */
export async function latestArchives(runtime: ContainerRuntime, harnesses: readonly HarnessId[], image = LEVERET_IMAGE): Promise<Record<string, HarnessArchive>> {
  if (harnesses.length === 0) return {};
  const script = 'for h; do n=$(cat "/archives/$h.latest" 2>/dev/null) || n=-; s=$(cat "/archives/$n.sha256" 2>/dev/null) || s=-; printf "%s %s %s\\n" "$h" "$n" "$s"; done';
  const out = await runtimeRun(runtime, ["run", "--rm", "--pull", "never", "--network", "none", "-v", `${ARCHIVE_VOLUME}:/archives:ro`, image, "sh", "-c", script, "sh", ...harnesses]);
  const found: Record<string, HarnessArchive> = {};
  for (const line of out.trim().split("\n")) {
    const [harness, archive, sha256] = line.split(" ");
    if (!harness || !archive || archive === "-" || !sha256 || sha256 === "-") throw new Error(`the ${harness} harness is not installed: run \`leveret-harness install ${harness}\``);
    found[harness] = { archive, sha256 };
  }
  return found;
}

export const AUTOUPDATE_VALUES = ["never", "hourly", "daily"] as const;
export type Autoupdate = (typeof AUTOUPDATE_VALUES)[number];
const INTERVAL_MS: Record<Exclude<Autoupdate, "never">, number> = { hourly: 3_600_000, daily: 86_400_000 };

/** `LEVERET_<HARNESS>_AUTOUPDATE` per harness: `never` (default), `hourly` or `daily`; any other value is refused. */
export function autoupdateSettings(env: Record<string, string | undefined>): Record<HarnessId, Autoupdate> {
  return Object.fromEntries((Object.keys(HARNESS_INSTALL) as HarnessId[]).map((harness) => {
    const name = `LEVERET_${harness.toUpperCase()}_AUTOUPDATE`;
    const value = env[name] || "never";
    if (!(AUTOUPDATE_VALUES as readonly string[]).includes(value)) throw new Error(`${name} must be never, hourly or daily, not ${JSON.stringify(value)}`);
    return [harness, value];
  })) as Record<HarnessId, Autoupdate>;
}

/**
 * Updates each harness whose setting is hourly or daily on that interval, from the first tick on; a failed update
 * keeps the latest archive and is reported. Returns the stop function.
 */
export function scheduleUpdates(
  runtime: ContainerRuntime, settings: Record<HarnessId, Autoupdate>, report: (harness: HarnessId, error: Error) => void,
  update: (runtime: ContainerRuntime, harness: HarnessId) => Promise<unknown> = updateHarness,
): () => void {
  const timers = (Object.entries(settings) as [HarnessId, Autoupdate][]).flatMap(([harness, setting]) => {
    if (setting === "never") return [];
    const timer = setInterval(() => { update(runtime, harness).catch((error: Error) => report(harness, error)); }, INTERVAL_MS[setting]);
    timer.unref();
    return [timer];
  });
  return () => timers.forEach(clearInterval);
}

const USAGE = "usage: leveret-harness install [claude|codex|grok|antigravity ...]";

async function main(argv: string[]): Promise<void> {
  const [command, ...names] = argv;
  if (command !== "install") throw new Error(USAGE);
  const all = Object.keys(HARNESS_INSTALL) as HarnessId[];
  const harnesses = names.length ? names : all;
  for (const name of harnesses) if (!all.includes(name as HarnessId)) throw new Error(`unknown harness: ${name}\n${USAGE}`);
  const sandbox = resolveSandbox({ runtime: process.env.LEVERET_CONTAINER_RUNTIME });
  if (sandbox.sandbox !== "container") throw new Error("leveret-harness needs Docker or Podman");
  for (const harness of harnesses as HarnessId[]) process.stdout.write(`${harness}: ${await updateHarness(sandbox.runtime, harness)}\n`);
}

if (isEntryPoint(import.meta.url)) {
  main(process.argv.slice(2)).catch((error: Error) => {
    console.error(error.message);
    process.exit(1);
  });
}
