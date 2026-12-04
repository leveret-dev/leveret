import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LEVERET_IMAGE, resolveSandbox } from "../src/runner/container.js";
import { HARNESS_CLI_PATHS } from "../src/runner/harness-env.js";
import { autoupdateSettings, HARNESS_INSTALL, latestArchives, POPULATE_SCRIPT, populateArgs, scheduleUpdates, UPDATE_SCRIPT, updateArgs, updateHarness } from "../src/runner/harness-install.js";

describe("harness install settings", () => {
  it("reads LEVERET_<HARNESS>_AUTOUPDATE as never by default, hourly or daily, and refuses anything else", () => {
    expect(autoupdateSettings({})).toEqual({ claude: "never", codex: "never", grok: "never", antigravity: "never" });
    expect(autoupdateSettings({ LEVERET_CLAUDE_AUTOUPDATE: "hourly", LEVERET_ANTIGRAVITY_AUTOUPDATE: "daily", LEVERET_CODEX_AUTOUPDATE: "" }))
      .toEqual({ claude: "hourly", codex: "never", grok: "never", antigravity: "daily" });
    for (const bad of ["true", "1", "always", "Hourly"]) {
      expect(() => autoupdateSettings({ LEVERET_GROK_AUTOUPDATE: bad })).toThrow(`LEVERET_GROK_AUTOUPDATE must be never, hourly or daily, not ${JSON.stringify(bad)}`);
    }
  });

  it("installs or updates in the harness's own home volume, with the archive volume beside it and the CLI's paths as arguments", () => {
    const argv = updateArgs("grok");
    expect(argv).toEqual(expect.arrayContaining(["-v", "leveret-harness-home-grok:/home/leveret", "-v", "leveret-harness-archives:/archives", "-e", "HOME=/home/leveret", "--hostname", "leveret"]));
    expect(argv).toContain(`LEVERET_INSTALL=${HARNESS_INSTALL.grok.install}`);
    expect(argv).toContain("LEVERET_UPDATE=grok update");
    expect(argv.slice(argv.indexOf(LEVERET_IMAGE))).toEqual([LEVERET_IMAGE, "sh", "-c", UPDATE_SCRIPT, "sh", ...HARNESS_CLI_PATHS.grok]);
  });
});

describe("latestArchives with a fake runtime", () => {
  const fake = mkdtempSync(join(tmpdir(), "leveret-fake-runtime-"));
  const log = join(fake, "calls");
  // Logs every call; an update prints a new archive, a populate the kept digests, a volume listing FAKE_VOLUMES.
  writeFileSync(join(fake, "docker"), `#!/bin/sh
printf "%s\\n" "$*" >> "${log}"
case "$*" in
  "volume inspect"*) [ -z "\${FAKE_NO_VOLUME:-}" ] ;;
  "volume ls"*) printf "%b" "$FAKE_VOLUMES" ;;
  "volume rm"*) [ "$3" != leveret-harness-cli-claude-cccccccccccccccc-0 ] || { echo "volume is in use" >&2; exit 1; } ;;
  *LEVERET_INSTALL*) echo "claude-2.1.338.tar.zst \${FAKE_SHA}" ;;
  *"/cli/"*) printf "aaaaaaaaaaaaaaaa\\n\${FAKE_SHA%\${FAKE_SHA#????????????????}}\\n" ;;
  *) printf "%b" "$FAKE_OUT" ;;
esac
`, { mode: 0o755 });
  const saved = process.env.PATH;
  beforeEach(() => { process.env.PATH = `${fake}:${saved}`; writeFileSync(log, ""); });
  afterEach(() => { process.env.PATH = saved; for (const name of ["FAKE_OUT", "FAKE_NO_VOLUME", "FAKE_VOLUMES", "FAKE_SHA"]) delete process.env[name]; });
  const calls = () => readFileSync(log, "utf8").split("\n").filter(Boolean);

  it("returns each harness's latest archive and its digest", async () => {
    process.env.FAKE_OUT = "claude claude-2.1.337.tar.zst aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\\ncodex codex-0.174.0.tar.zst bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\\n";
    expect(await latestArchives("docker", ["claude", "codex"])).toEqual({
      claude: { archive: "claude-2.1.337.tar.zst", sha256: "a".repeat(64) },
      codex: { archive: "codex-0.174.0.tar.zst", sha256: "b".repeat(64) },
    });
  });

  it("says how to install a harness that has no archive, or whose digest is missing", async () => {
    process.env.FAKE_OUT = "claude claude-2.1.337.tar.zst aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\\ngrok - -\\n";
    await expect(latestArchives("docker", ["claude", "grok"])).rejects.toThrow("the grok harness is not installed: run `leveret-harness install grok`");
    process.env.FAKE_OUT = "codex codex-0.174.0.tar.zst -\\n";
    await expect(latestArchives("docker", ["codex"])).rejects.toThrow(/codex harness is not installed/);
  });

  it("says to reinstall when a CLI volume of the latest archive is missing, as a container would mount it empty", async () => {
    process.env.FAKE_OUT = "claude claude-2.1.337.tar.zst aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\\n";
    process.env.FAKE_NO_VOLUME = "1";
    await expect(latestArchives("docker", ["claude"])).rejects.toThrow("a harness CLI volume is missing: run `leveret-harness install claude`");
    expect(calls().at(-1)).toBe("volume inspect leveret-harness-cli-claude-aaaaaaaaaaaaaaaa-0 leveret-harness-cli-claude-aaaaaaaaaaaaaaaa-1");
  });

  it("fills a new archive's CLI volumes after the update, then removes the volumes of archives no longer kept, but one in use", async () => {
    process.env.FAKE_SHA = "d".repeat(64);
    process.env.FAKE_VOLUMES = ["aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb", "cccccccccccccccc", "dddddddddddddddd"].flatMap((sha) => [0, 1].map((i) => `leveret-harness-cli-claude-${sha}-${i}`)).join("\\n");
    expect(await updateHarness("docker", "claude")).toBe("claude-2.1.338.tar.zst");
    const log = calls().join("\n");
    const populate = log.indexOf(populateArgs("claude", { archive: "claude-2.1.338.tar.zst", sha256: "d".repeat(64) }).join(" "));
    expect(populate).toBeGreaterThan(log.indexOf("LEVERET_INSTALL"));
    expect(log.indexOf("LEVERET_INSTALL")).toBeGreaterThan(-1);
    expect(calls().filter((line) => line.startsWith("volume rm"))).toEqual([
      "volume rm leveret-harness-cli-claude-bbbbbbbbbbbbbbbb-0", "volume rm leveret-harness-cli-claude-bbbbbbbbbbbbbbbb-1",
      "volume rm leveret-harness-cli-claude-cccccccccccccccc-0", "volume rm leveret-harness-cli-claude-cccccccccccccccc-1",
    ]);
  });

  it("needs no container for a review without harnesses", async () => {
    expect(await latestArchives("docker", [])).toEqual({});
  });
});

describe("scheduleUpdates", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("updates hourly and daily harnesses at start and on their interval, never the others, reports failures and stops", async () => {
    const update = vi.fn(async (_runtime: string, harness: string) => { if (harness === "codex") throw new Error("offline"); });
    const report = vi.fn();
    const stop = scheduleUpdates("docker", { claude: "hourly", codex: "daily", grok: "never", antigravity: "never" }, report, update);
    expect(update.mock.calls.map((call) => call[1])).toEqual(["claude", "codex"]);
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(update.mock.calls.map((call) => call[1])).toEqual(["claude", "codex", "claude"]);
    await vi.advanceTimersByTimeAsync(23 * 3_600_000);
    expect(update.mock.calls.filter((call) => call[1] === "claude")).toHaveLength(25);
    expect(update.mock.calls.filter((call) => call[1] === "codex")).toHaveLength(2);
    expect(report).toHaveBeenCalledWith("codex", expect.objectContaining({ message: "offline" }));
    stop();
    await vi.advanceTimersByTimeAsync(86_400_000);
    expect(update).toHaveBeenCalledTimes(27);
  });

  it("skips a tick while that harness's previous update still runs", async () => {
    let finish = () => {};
    const update = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const stop = scheduleUpdates("docker", { claude: "hourly", codex: "never", grok: "never", antigravity: "never" }, vi.fn(), update);
    await vi.advanceTimersByTimeAsync(3 * 3_600_000);
    expect(update).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(update).toHaveBeenCalledTimes(2);
    stop();
  });
});

// The update script itself, in the real image, with a fake installer: needs Docker or Podman and the image.
function runtimeWithImage(): "docker" | "podman" | undefined {
  try {
    const choice = resolveSandbox({ runtime: process.env.LEVERET_CONTAINER_RUNTIME });
    if (choice.sandbox !== "container") return undefined;
    return spawnSync(choice.runtime, ["image", "inspect", LEVERET_IMAGE], { stdio: "ignore" }).status === 0 ? choice.runtime : undefined;
  } catch { return undefined; }
}
const runtime = runtimeWithImage();

describe.skipIf(!runtime)("the update script", () => {
  const id = `${process.pid}-${Date.now()}`;
  const home = `leveret-test-home-${id}`;
  const archives = `leveret-test-archives-${id}`;
  const cli = `leveret-test-cli-${id}`;
  afterEach(() => { spawnSync(runtime!, ["volume", "rm", "-f", home, archives, cli], { stdio: "ignore" }); });

  /** One update with a fake CLI whose installer writes version `version` (followed by a comma, as a CLI might print it), a cache and a settings file; the CLI's mtime has nanoseconds, as Grok's unpacked runtime does. */
  const update = (version: string) => {
    const install = `mkdir -p "$HOME/.local/bin" "$HOME/.cache/x" "$HOME/.fake" && printf '#!/bin/sh\\necho "fake ${version}, (build)"\\n' > "$HOME/.local/bin/fake" && chmod +x "$HOME/.local/bin/fake" && touch -d "2020-01-01 00:00:00.123456789" "$HOME/.local/bin/fake" && echo s > "$HOME/.fake/settings.toml" && echo c > "$HOME/.cache/x/c"`;
    const result = spawnSync(runtime!, [
      "run", "--rm", "-v", `${home}:/home/leveret`, "-v", `${archives}:/archives`, "-e", "HOME=/home/leveret",
      "-e", "LEVERET_HARNESS=fake", "-e", "LEVERET_BIN=fake", "-e", `LEVERET_INSTALL=${install}`, "-e", `LEVERET_UPDATE=${install}`,
      LEVERET_IMAGE, "sh", "-c", UPDATE_SCRIPT, "sh", ".local/bin",
    ], { encoding: "utf8" });
    expect(result.stderr).not.toMatch(/error|cannot/i);
    return result.stdout.trim().split(" ")[0];
  };
  /** Fills the CLI volume from archive `name` and makes it the latest; returns the kept digests' prefixes. */
  const populate = (name: string) => {
    const sha = inArchives(`cat /archives/${name}.sha256`).trim();
    const result = spawnSync(runtime!, [
      "run", "--rm", "-v", `${archives}:/archives`, "-v", `${cli}:/cli/.local/bin`, "-e", "LEVERET_HARNESS=fake",
      LEVERET_IMAGE, "sh", "-c", POPULATE_SCRIPT, "sh", name, sha, ".local/bin",
    ], { encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
    return result.stdout.trim().split("\n");
  };
  const inCli = (script: string) => spawnSync(runtime!, ["run", "--rm", "-v", `${cli}:/cli`, LEVERET_IMAGE, "sh", "-c", script], { encoding: "utf8" }).stdout;
  const inArchives = (script: string) => spawnSync(runtime!, ["run", "--rm", "-v", `${archives}:/archives:ro`, LEVERET_IMAGE, "sh", "-c", script], { encoding: "utf8" }).stdout;

  it("archives only the CLI's paths of a new version, keeps three, and skips an unchanged version", () => {
    expect(update("1.0.0")).toBe("fake-1.0.0.tar.zst");
    expect(inArchives("tar --zstd -tf /archives/fake-1.0.0.tar.zst | sort").split("\n").filter(Boolean)).toEqual([".local/bin/", ".local/bin/fake"]);
    // Grok re-unpacks its runtime (and fails on the read-only mount) unless the nanoseconds survive.
    expect(inArchives("cd /tmp && tar --zstd -xf /archives/fake-1.0.0.tar.zst && stat -c %y .local/bin/fake")).toMatch(/\.123456789 /);
    expect(inArchives("sha256sum /archives/fake-1.0.0.tar.zst | cut -d ' ' -f 1")).toBe(inArchives("cat /archives/fake-1.0.0.tar.zst.sha256"));
    const before = inArchives("stat -c %Y /archives/fake-1.0.0.tar.zst");
    expect(update("1.0.0")).toBe("fake-1.0.0.tar.zst");
    expect(inArchives("stat -c %Y /archives/fake-1.0.0.tar.zst")).toBe(before);
    expect(populate("fake-1.0.0.tar.zst")).toHaveLength(1);
    for (const version of ["1.1.0", "1.2.0", "1.3.0"]) update(version);
    expect(inArchives("ls -A /archives | sort")).toBe(
      ".fake-1.0.0.tar.zst.populated\n".slice(0, 0) + "fake-1.1.0.tar.zst\nfake-1.1.0.tar.zst.sha256\nfake-1.2.0.tar.zst\nfake-1.2.0.tar.zst.sha256\nfake-1.3.0.tar.zst\nfake-1.3.0.tar.zst.sha256\nfake.latest\n",
    );
    // A vendor rollback to a kept, older version: latest points at it and the prune keeps it.
    expect(update("1.1.0")).toBe("fake-1.1.0.tar.zst");
    update("1.4.0");
    expect(update("1.1.0")).toBe("fake-1.1.0.tar.zst");
    expect(inArchives("ls /archives/*.tar.zst | sort")).toBe("/archives/fake-1.1.0.tar.zst\n/archives/fake-1.3.0.tar.zst\n/archives/fake-1.4.0.tar.zst\n");
  }, 120_000);

  it("fills the CLI volume once, then points latest at the archive; refills an emptied volume and refuses an archive without the path", () => {
    update("1.0.0");
    expect(inArchives("cat /archives/fake.latest 2>&1")).toMatch(/No such file/);
    expect(populate("fake-1.0.0.tar.zst")).toEqual([inArchives("cut -c 1-16 /archives/fake-1.0.0.tar.zst.sha256").trim()]);
    expect(inArchives("cat /archives/fake.latest")).toBe("fake-1.0.0.tar.zst\n");
    expect(inCli("/cli/fake")).toBe("fake 1.0.0, (build)\n");
    // Filled once: a later update never rewrites what running reviews execute.
    inCli("printf '#!/bin/sh\\necho changed\\n' > /cli/fake");
    populate("fake-1.0.0.tar.zst");
    expect(inCli("/cli/fake")).toBe("changed\n");
    // A volume removed and recreated empty is filled again.
    inCli("rm -f /cli/*");
    populate("fake-1.0.0.tar.zst");
    expect(inCli("/cli/fake")).toBe("fake 1.0.0, (build)\n");
    // An archive lacking a CLI path never becomes the latest.
    update("1.1.0");
    spawnSync(runtime!, ["volume", "rm", "-f", cli], { stdio: "ignore" });
    const sha = inArchives("cat /archives/fake-1.1.0.tar.zst.sha256").trim();
    const result = spawnSync(runtime!, [
      "run", "--rm", "-v", `${archives}:/archives`, "-v", `${cli}:/cli/.grok/bin`, "-e", "LEVERET_HARNESS=fake",
      LEVERET_IMAGE, "sh", "-c", POPULATE_SCRIPT, "sh", "fake-1.1.0.tar.zst", sha, ".grok/bin",
    ], { encoding: "utf8" });
    expect(result.stderr).toContain("fake-1.1.0.tar.zst has no .grok/bin");
    expect(inArchives("cat /archives/fake.latest")).toBe("fake-1.0.0.tar.zst\n");
  }, 120_000);
});
