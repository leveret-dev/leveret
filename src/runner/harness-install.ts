#!/usr/bin/env node
import { isEntryPoint } from "../path.js";
import { ARCHIVE_VOLUME, cliVolume, CONTAINER_HOSTNAME, type HarnessArchive, LEVERET_IMAGE, resolveSandbox, runtimeCall, type ContainerRuntime } from "./container.js";
import { HARNESS_IDS, type Harness } from "./harness.js";
import { HARNESS_CLI_PATHS } from "./harness-env.js";
import { CONTAINER_HOME } from "./run-dir.js";

type HarnessId = Harness["id"];

/**
 * Harness CLIs reach a review as archives (#113). Each is installed with its vendor's official installer, at its
 * latest version, into a home of its own in a volume that only install and update containers mount; deleting that
 * volume resets it. After an install, or an update that changed the version, the CLI's paths in that home
 * (`HARNESS_CLI_PATHS`) are archived into the archive volume and unpacked once into one volume per path
 * (`cliVolume`). A review picks each harness's latest archive once, at its start, and every container of that
 * harness mounts its volumes read-only.
 */
export const homeVolume = (harness: HarnessId): string => `leveret-harness-home-${harness}`;

interface InstallSpec {
  /** The vendor's installer, run with `HOME` set to the harness's home. */
  install: string;
  /** The CLI's own update command. */
  update: string;
  /** The command on `PATH` (`~/.local/bin`, as every installer links it). */
  bin: string;
}

export const HARNESS_INSTALL: Record<HarnessId, InstallSpec> = {
  claude: { install: "curl -fsSL https://claude.ai/install.sh | bash", update: "claude update", bin: "claude" },
  codex: { install: "curl -fsSL https://chatgpt.com/codex/install.sh | sh", update: "codex update", bin: "codex" },
  grok: { install: "curl -fsSL https://x.ai/cli/unified/install.sh | bash", update: "grok update", bin: "grok" },
  antigravity: { install: "curl -fsSL https://antigravity.google/cli/install.sh | bash", update: "agy update", bin: "agy" },
};

/** How many archives of one harness are kept: a review picks its archive at its start and may outlive a release or two. */
const KEEP = 3;

/**
 * Installs the harness when its home has none, else updates it, and archives the CLI's paths (the arguments) when
 * that version has no archive yet. POSIX sh, run as `sh -c SCRIPT sh <paths...>` with the spec in the environment.
 * `flock` keeps two updates of one harness from running at once. The pax format keeps sub-second mtimes, which Grok
 * checks before it reuses its unpacked runtime. Prints the archive's name and SHA-256; `POPULATE_SCRIPT` then makes
 * it the latest.
 */
export const UPDATE_SCRIPT = `set -eu
exec 9>"$HOME/.leveret-update.lock"
flock 9
if command -v "$LEVERET_BIN" >/dev/null 2>&1; then sh -c "$LEVERET_UPDATE" >&2; else sh -c "$LEVERET_INSTALL" >&2; fi
version=$("$LEVERET_BIN" --version 2>/dev/null | grep -oE '[0-9]+\\.[0-9]+\\.[0-9]+[0-9A-Za-z.+-]*' | head -n 1)
[ -n "$version" ] || { echo "cannot read the version of $LEVERET_BIN" >&2; exit 1; }
name="$LEVERET_HARNESS-$version.tar.zst"
if [ ! -e "/archives/$name" ]; then
  tar --zstd --format=posix -cf "/archives/.$name.tmp" -C "$HOME" "$@" || { rm -f "/archives/.$name.tmp"; exit 1; }
  sha256sum "/archives/.$name.tmp" | cut -d ' ' -f 1 > "/archives/.$name.sha256.tmp"
  mv "/archives/.$name.sha256.tmp" "/archives/$name.sha256"
  mv "/archives/.$name.tmp" "/archives/$name"
fi
ls -t /archives/"$LEVERET_HARNESS"-*.tar.zst | tail -n +${KEEP + 1} | while read -r old; do rm -f "$old" "$old.sha256" "/archives/.\${old##*/}.populated"; done
printf '%s %s\\n' "$name" "$(cat "/archives/$name.sha256")"
`;

/**
 * Fills the archive's CLI volumes, mounted at `/cli/<path>` for each CLI path (the arguments after the name and
 * SHA-256), once: the `.populated` marker, written last, skips it later, while reviews may run from them. Then
 * points `latest` at the archive and prints the first 16 digits of every kept archive's SHA-256.
 */
export const POPULATE_SCRIPT = `set -eu
name=$1 sha=$2
shift 2
filled=1
for path; do [ -n "$(ls -A "/cli/$path")" ] || filled=; done
if [ ! -e "/archives/.$name.populated" ] || [ -z "$filled" ]; then
  echo "$sha  /archives/$name" | sha256sum -c --status -
  tar --zstd -xf "/archives/$name" -C /cli
  for path; do [ -n "$(ls -A "/cli/$path")" ] || { echo "$name has no $path: delete it and reinstall" >&2; exit 1; }; done
  touch "/archives/.$name.populated"
fi
printf '%s\\n' "$name" > "/archives/.$LEVERET_HARNESS.latest.tmp"
mv "/archives/.$LEVERET_HARNESS.latest.tmp" "/archives/$LEVERET_HARNESS.latest"
for f in /archives/"$LEVERET_HARNESS"-*.tar.zst.sha256; do cut -c 1-16 "$f"; done
`;

/** The `run` argv that installs or updates a harness in its home volume and archives it. */
export function updateArgs(harness: HarnessId): string[] {
  const spec = HARNESS_INSTALL[harness];
  return [
    "run", "--rm", "--pull", "never", "--hostname", CONTAINER_HOSTNAME,
    "-v", `${homeVolume(harness)}:${CONTAINER_HOME}`, "-v", `${ARCHIVE_VOLUME}:/archives`,
    "-e", `HOME=${CONTAINER_HOME}`, "-w", CONTAINER_HOME,
    // Claude Code writes its config (.claude.json) there, outside the home.
    "-e", "CLAUDE_CONFIG_DIR=/tmp/claude-config",
    "-e", `LEVERET_HARNESS=${harness}`, "-e", `LEVERET_BIN=${spec.bin}`,
    "-e", `LEVERET_INSTALL=${spec.install}`, "-e", `LEVERET_UPDATE=${spec.update}`,
    LEVERET_IMAGE, "sh", "-c", UPDATE_SCRIPT, "sh", ...HARNESS_CLI_PATHS[harness],
  ];
}

/** The `run` argv that fills `archive`'s CLI volumes, offline, and makes it the harness's latest. */
export function populateArgs(harness: HarnessId, { archive, sha256 }: HarnessArchive): string[] {
  const paths = HARNESS_CLI_PATHS[harness];
  return [
    "run", "--rm", "--pull", "never", "--network", "none", "-v", `${ARCHIVE_VOLUME}:/archives`,
    ...paths.flatMap((path, index) => ["-v", `${cliVolume(harness, sha256, index)}:/cli/${path}`]),
    "-e", `LEVERET_HARNESS=${harness}`, LEVERET_IMAGE, "sh", "-c", POPULATE_SCRIPT, "sh", archive, sha256, ...paths,
  ];
}

/**
 * Installs or updates `harness`, fills its archive's CLI volumes and returns the archive's name. The volumes of
 * archives no longer kept are removed; one a running review still mounts is in use, and goes on a later update.
 */
export async function updateHarness(runtime: ContainerRuntime, harness: HarnessId): Promise<string> {
  // The installers' progress goes to stderr, which the error carries when one fails.
  const [archive, sha256] = (await runtimeCall(runtime, updateArgs(harness), 16 << 20)).trim().split(" ") as [string, string];
  const kept = (await runtimeCall(runtime, populateArgs(harness, { archive, sha256 }))).trim().split("\n");
  const prefix = `leveret-harness-cli-${harness}-`;
  for (const name of (await runtimeCall(runtime, ["volume", "ls", "-q", "--filter", `name=${prefix}`])).split("\n")) {
    if (name.startsWith(prefix) && !kept.includes(name.slice(prefix.length, prefix.length + 16))) await runtimeCall(runtime, ["volume", "rm", name]).catch(() => undefined);
  }
  return archive;
}

/** Each harness's latest archive, read once at a review's start; a harness without one is not installed. */
export async function latestArchives(runtime: ContainerRuntime, harnesses: readonly HarnessId[]): Promise<Partial<Record<HarnessId, HarnessArchive>>> {
  if (harnesses.length === 0) return {};
  const script = 'for h; do n=$(cat "/archives/$h.latest" 2>/dev/null) || n=-; s=$(cat "/archives/$n.sha256" 2>/dev/null) || s=-; printf "%s %s %s\\n" "$h" "$n" "$s"; done';
  const out = await runtimeCall(runtime, ["run", "--rm", "--pull", "never", "--network", "none", "-v", `${ARCHIVE_VOLUME}:/archives:ro`, LEVERET_IMAGE, "sh", "-c", script, "sh", ...harnesses]);
  const found: Partial<Record<HarnessId, HarnessArchive>> = {};
  for (const line of out.trim().split("\n")) {
    const [harness, archive, sha256] = line.split(" ") as [HarnessId, string, string];
    if (!sha256 || sha256 === "-") throw new Error(`the ${harness} harness is not installed: run \`leveret-harness install ${harness}\``);
    found[harness] = { archive, sha256 };
  }
  // A missing volume would be created empty when a container mounts it, and the harness would not start.
  const volumes = Object.entries(found).flatMap(([harness, { sha256 }]) => HARNESS_CLI_PATHS[harness as HarnessId].map((_, index) => cliVolume(harness, sha256, index)));
  await runtimeCall(runtime, ["volume", "inspect", ...volumes]).catch(() => {
    throw new Error(`a harness CLI volume is missing: run \`leveret-harness install ${Object.keys(found).join(" ")}\``);
  });
  return found;
}

export const AUTOUPDATE_VALUES = ["never", "hourly", "daily"] as const;
export type Autoupdate = (typeof AUTOUPDATE_VALUES)[number];
const INTERVAL_MS: Record<Exclude<Autoupdate, "never">, number> = { hourly: 3_600_000, daily: 86_400_000 };

/** `LEVERET_<HARNESS>_AUTOUPDATE` per harness: `never` (default), `hourly` or `daily`; any other value is refused. */
export function autoupdateSettings(env: Record<string, string | undefined>): Record<HarnessId, Autoupdate> {
  return Object.fromEntries(HARNESS_IDS.map((harness) => {
    const name = `LEVERET_${harness.toUpperCase()}_AUTOUPDATE`;
    const value = env[name] || "never";
    if (!(AUTOUPDATE_VALUES as readonly string[]).includes(value)) throw new Error(`${name} must be never, hourly or daily, not ${JSON.stringify(value)}`);
    return [harness, value];
  })) as Record<HarnessId, Autoupdate>;
}

/**
 * Updates each harness whose setting is hourly or daily at once and then on that interval; a tick is skipped
 * while the harness's previous update still runs, and a failed update keeps the latest archive and is reported.
 * Returns the stop function.
 */
export function scheduleUpdates(
  runtime: ContainerRuntime, settings: Record<HarnessId, Autoupdate>, report: (harness: HarnessId, error: Error) => void,
  update: (runtime: ContainerRuntime, harness: HarnessId) => Promise<unknown> = updateHarness,
): () => void {
  const running = new Set<HarnessId>();
  const timers = (Object.entries(settings) as [HarnessId, Autoupdate][]).flatMap(([harness, setting]) => {
    if (setting === "never") return [];
    const tick = () => {
      if (running.has(harness)) return;
      running.add(harness);
      update(runtime, harness).catch((error: Error) => report(harness, error)).finally(() => running.delete(harness));
    };
    // At once too: a server restarted more often than the interval would otherwise never update.
    tick();
    const timer = setInterval(tick, INTERVAL_MS[setting]);
    timer.unref();
    return [timer];
  });
  return () => timers.forEach(clearInterval);
}

const USAGE = "usage: leveret-harness install [claude|codex|grok|antigravity ...]";

async function main(argv: string[]): Promise<void> {
  const [command, ...names] = argv;
  if (command !== "install") throw new Error(USAGE);
  const unknown = names.find((name) => !(HARNESS_IDS as readonly string[]).includes(name));
  if (unknown) throw new Error(`unknown harness: ${unknown}\n${USAGE}`);
  const sandbox = resolveSandbox({ runtime: process.env.LEVERET_CONTAINER_RUNTIME });
  if (sandbox.sandbox !== "container") throw new Error("leveret-harness needs Docker or Podman");
  for (const harness of names.length ? (names as HarnessId[]) : HARNESS_IDS) process.stdout.write(`${harness}: ${await updateHarness(sandbox.runtime, harness)}\n`);
}

if (isEntryPoint(import.meta.url)) {
  main(process.argv.slice(2)).catch((error: Error) => {
    console.error(error.message);
    process.exit(1);
  });
}
