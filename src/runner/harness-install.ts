#!/usr/bin/env node
import { isEntryPoint } from "../path.js";
import { CLI_VOLUME, CONTAINER_HOSTNAME, type HarnessCli, LEVERET_IMAGE, resolveSandbox, runtimeCall, type ContainerRuntime } from "./container.js";
import { HARNESS_IDS, type Harness } from "./harness.js";
import { HARNESS_CLI_PATHS } from "./harness-env.js";
import { CONTAINER_HOME } from "./run-dir.js";

type HarnessId = Harness["id"];

/**
 * Harness CLIs reach a review from the CLI store (#113). Each is installed with its vendor's official installer, at
 * its latest version, into a home of its own in a volume that only update and store containers mount; deleting that
 * volume resets it. After each install or update, the CLI's paths in that home (`HARNESS_CLI_PATHS`) are copied,
 * once per version, into a folder of the store volume (`CLI_VOLUME`). A review picks each harness's latest version
 * once, at its start, and every container of that harness mounts its paths from that folder read-only.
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

/** How many versions of one harness are kept: a review picks its version at its start and may outlive a release or two. */
const KEEP = 3;
/** How long an install or update may take before it is killed and reported as failed. */
const UPDATE_TIMEOUT_S = 1800;

/**
 * Installs the harness when its home has none, else updates it, and writes its version to `~/.leveret-version`.
 * POSIX sh, run with the spec in the environment. Vendor code runs only here, with nothing but its own home mounted,
 * so it cannot touch the CLI store. `flock` keeps two updates of one harness from running at once, and `timeout`
 * keeps a stalled download from holding it for good.
 */
export const UPDATE_SCRIPT = `set -eu
exec 9>"$HOME/.leveret-update.lock"
flock 9
if command -v "$LEVERET_BIN" >/dev/null 2>&1; then timeout ${UPDATE_TIMEOUT_S} sh -c "$LEVERET_UPDATE" >&2; else timeout ${UPDATE_TIMEOUT_S} sh -c "$LEVERET_INSTALL" >&2; fi
version=$(timeout 60 "$LEVERET_BIN" --version 2>/dev/null | grep -oE '[0-9]+\\.[0-9]+\\.[0-9]+[0-9A-Za-z.+-]*' | head -n 1)
[ -n "$version" ] || { echo "cannot read the version of $LEVERET_BIN" >&2; exit 1; }
echo "$version" > "$HOME/.leveret-version"
`;

/**
 * Copies the CLI's paths (the arguments) from the read-only home into the store folder `<harness>-<version>`, when
 * that version has none yet, holding the home's lock so an update, or another store run, cannot change it meanwhile.
 * The home is written by vendor code: the version is checked before it names a folder, and each path must be a
 * directory with no symlink on the way, which a subpath mount could otherwise follow. A copy is renamed into place only
 * when complete, made readable to the review's user, with nanosecond mtimes kept (Grok checks them before it reuses
 * its unpacked runtime), and with its digest (paths, types, modes, link targets and file contents) in
 * `.leveret-sha256` at its top, outside every mounted path. A version already stored is touched, so the prune
 * (newest first) keeps it after a vendor rollback; a pruned folder is renamed away before it is deleted. Then points
 * `latest` at it and prints its name.
 */
export const STORE_SCRIPT = `set -eu
exec 8<"$HOME/.leveret-update.lock"
flock 8
version=$(cat "$HOME/.leveret-version")
case $version in [0-9]*.*) ;; *) echo "bad version: $version" >&2; exit 1 ;; esac
case $version in *[!0-9A-Za-z.+-]*) echo "bad version: $version" >&2; exit 1 ;; esac
for path; do [ -d "$HOME/$path" ] && [ "$(cd "$HOME/$path" && pwd -P)" = "$HOME/$path" ] || { echo "not a directory of its own: $path" >&2; exit 1; }; done
name="$LEVERET_HARNESS-$version"
# Left by a copy that was killed.
rm -rf /cli/."$LEVERET_HARNESS"-*.tmp
if [ ! -d "/cli/$name" ]; then
  mkdir "/cli/.$name.tmp"
  (cd "$HOME" && cp -a --parents "$@" "/cli/.$name.tmp/")
  chmod -R a+rX "/cli/.$name.tmp"
  digest=$(cd "/cli/.$name.tmp" && { find . -mindepth 1 -printf '%p %y %m %l\\n' | LC_ALL=C sort; find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum; } | sha256sum | cut -c 1-64)
  echo "$digest" > "/cli/.$name.tmp/.leveret-sha256"
  mv "/cli/.$name.tmp" "/cli/$name"
else
  touch "/cli/$name"
fi
ls -td /cli/"$LEVERET_HARNESS"-*/ | tail -n +${KEEP + 1} | while read -r old; do old=\${old%/}; mv "$old" "/cli/.\${old##*/}.tmp" && rm -rf "/cli/.\${old##*/}.tmp"; done
printf '%s\\n' "$name" > "/cli/.$LEVERET_HARNESS.latest.tmp"
mv "/cli/.$LEVERET_HARNESS.latest.tmp" "/cli/$LEVERET_HARNESS.latest"
echo "$name"
`;

/** The `run` argv that installs or updates a harness in its home volume. */
export function updateArgs(harness: HarnessId): string[] {
  const spec = HARNESS_INSTALL[harness];
  return [
    "run", "--rm", "--pull", "never", "--hostname", CONTAINER_HOSTNAME,
    "-v", `${homeVolume(harness)}:${CONTAINER_HOME}`,
    "-e", `HOME=${CONTAINER_HOME}`, "-w", CONTAINER_HOME,
    // Claude Code writes its config (.claude.json) there, outside the home.
    "-e", "CLAUDE_CONFIG_DIR=/tmp/claude-config",
    "-e", `LEVERET_BIN=${spec.bin}`, "-e", `LEVERET_INSTALL=${spec.install}`, "-e", `LEVERET_UPDATE=${spec.update}`,
    LEVERET_IMAGE, "sh", "-c", UPDATE_SCRIPT,
  ];
}

/** The `run` argv that stores the harness's installed version from its home, offline. */
export function storeArgs(harness: HarnessId): string[] {
  return [
    "run", "--rm", "--pull", "never", "--network", "none",
    "-v", `${homeVolume(harness)}:${CONTAINER_HOME}:ro`, "-v", `${CLI_VOLUME}:/cli`, "-e", `HOME=${CONTAINER_HOME}`,
    // The image's PATH starts in the installer-written home: only the image's own programs may write the store.
    "-e", "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "-e", `LEVERET_HARNESS=${harness}`,
    LEVERET_IMAGE, "/bin/sh", "-c", STORE_SCRIPT, "sh", ...HARNESS_CLI_PATHS[harness],
  ];
}

/**
 * Installs or updates `harness`, stores its version and returns the version's name. A version pruned while a review
 * still runs it is gone from under that review; three are kept, and a review lasts far less than two releases.
 */
export async function updateHarness(runtime: ContainerRuntime, harness: HarnessId): Promise<string> {
  // The installers' progress goes to stderr, which the error carries when one fails.
  await runtimeCall(runtime, updateArgs(harness), 16 << 20);
  return (await runtimeCall(runtime, storeArgs(harness))).trim();
}

/** Prints `<harness> <name> <sha256>` per harness argument, `-` for both when it is not in the store. */
export const LATEST_SCRIPT = 'for h; do n=$(cat "/cli/$h.latest" 2>/dev/null) && s=$(cat "/cli/$n/.leveret-sha256" 2>/dev/null) || { n=- s=-; }; printf "%s %s %s\\n" "$h" "$n" "$s"; done';

/** Each harness's latest stored version, read once at a review's start; a harness without one is not installed. */
export async function latestClis(runtime: ContainerRuntime, harnesses: readonly HarnessId[]): Promise<Partial<Record<HarnessId, HarnessCli>>> {
  if (harnesses.length === 0) return {};
  const out = await runtimeCall(runtime, ["run", "--rm", "--pull", "never", "--network", "none", "-v", `${CLI_VOLUME}:/cli:ro`, LEVERET_IMAGE, "sh", "-c", LATEST_SCRIPT, "sh", ...harnesses]);
  const found: Partial<Record<HarnessId, HarnessCli>> = {};
  for (const line of out.trim().split("\n")) {
    const [harness, name, sha256] = line.split(" ") as [HarnessId, string, string];
    if (!sha256 || sha256 === "-") throw new Error(`the ${harness} harness is not installed: run \`leveret-harness install ${harness}\``);
    found[harness] = { name, sha256 };
  }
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
 * while the harness's previous update still runs, and a failed update keeps the latest version and is reported.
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
