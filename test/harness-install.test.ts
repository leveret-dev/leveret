import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LEVERET_IMAGE, resolveSandbox } from "../src/runner/container.js";
import { autoupdateSettings, HARNESS_INSTALL, latestArchives, scheduleUpdates, UPDATE_SCRIPT, updateArgs } from "../src/runner/harness-install.js";

describe("harness install settings", () => {
  it("reads LEVERET_<HARNESS>_AUTOUPDATE as never by default, hourly or daily, and refuses anything else", () => {
    expect(autoupdateSettings({})).toEqual({ claude: "never", codex: "never", grok: "never", antigravity: "never" });
    expect(autoupdateSettings({ LEVERET_CLAUDE_AUTOUPDATE: "hourly", LEVERET_ANTIGRAVITY_AUTOUPDATE: "daily", LEVERET_CODEX_AUTOUPDATE: "" }))
      .toEqual({ claude: "hourly", codex: "never", grok: "never", antigravity: "daily" });
    for (const bad of ["true", "1", "always", "Hourly"]) {
      expect(() => autoupdateSettings({ LEVERET_GROK_AUTOUPDATE: bad })).toThrow(`LEVERET_GROK_AUTOUPDATE must be never, hourly or daily, not ${JSON.stringify(bad)}`);
    }
  });

  it("installs or updates in the harness's own home volume, with the archive volume beside it and the excludes as arguments", () => {
    const argv = updateArgs("grok");
    expect(argv).toEqual(expect.arrayContaining(["-v", "leveret-harness-home-grok:/home/leveret", "-v", "leveret-harness-archives:/archives", "-e", "HOME=/home/leveret"]));
    expect(argv).toContain(`LEVERET_INSTALL=${HARNESS_INSTALL.grok.install}`);
    expect(argv).toContain("LEVERET_UPDATE=grok update");
    const excludes = argv.slice(argv.indexOf(UPDATE_SCRIPT) + 2);
    expect(excludes).toEqual(expect.arrayContaining([".cache", ".grok/config.toml", ".leveret-update.lock"]));
    expect(argv[argv.indexOf(UPDATE_SCRIPT) - 3]).toBe(LEVERET_IMAGE);
  });
});

describe("latestArchives with a fake runtime", () => {
  const fake = mkdtempSync(join(tmpdir(), "leveret-fake-runtime-"));
  writeFileSync(join(fake, "docker"), '#!/bin/sh\nprintf "%b" "$FAKE_OUT"\n', { mode: 0o755 });
  const saved = process.env.PATH;
  beforeEach(() => { process.env.PATH = `${fake}:${saved}`; });
  afterEach(() => { process.env.PATH = saved; delete process.env.FAKE_OUT; });

  it("returns each harness's latest archive and its digest", async () => {
    process.env.FAKE_OUT = "claude claude-2.1.337.tar.zst abc\\ncodex codex-0.174.0.tar.zst def\\n";
    expect(await latestArchives("docker", ["claude", "codex"])).toEqual({
      claude: { archive: "claude-2.1.337.tar.zst", sha256: "abc" },
      codex: { archive: "codex-0.174.0.tar.zst", sha256: "def" },
    });
  });

  it("says how to install a harness that has no archive, or whose digest is missing", async () => {
    process.env.FAKE_OUT = "claude claude-2.1.337.tar.zst abc\\ngrok - -\\n";
    await expect(latestArchives("docker", ["claude", "grok"])).rejects.toThrow("the grok harness is not installed: run `leveret-harness install grok`");
    process.env.FAKE_OUT = "codex codex-0.174.0.tar.zst -\\n";
    await expect(latestArchives("docker", ["codex"])).rejects.toThrow(/codex harness is not installed/);
  });

  it("needs no container for a review without harnesses", async () => {
    expect(await latestArchives("docker", [])).toEqual({});
  });
});

describe("scheduleUpdates", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("updates hourly and daily harnesses on their interval, never the others, reports failures and stops", async () => {
    const update = vi.fn(async (_runtime: string, harness: string) => { if (harness === "codex") throw new Error("offline"); });
    const report = vi.fn();
    const stop = scheduleUpdates("docker", { claude: "hourly", codex: "daily", grok: "never", antigravity: "never" }, report, update);
    expect(update).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(update.mock.calls.map((call) => call[1])).toEqual(["claude"]);
    await vi.advanceTimersByTimeAsync(23 * 3_600_000);
    expect(update.mock.calls.filter((call) => call[1] === "claude")).toHaveLength(24);
    expect(update.mock.calls.filter((call) => call[1] === "codex")).toHaveLength(1);
    expect(report).toHaveBeenCalledWith("codex", expect.objectContaining({ message: "offline" }));
    stop();
    await vi.advanceTimersByTimeAsync(86_400_000);
    expect(update).toHaveBeenCalledTimes(25);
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
  afterEach(() => { spawnSync(runtime!, ["volume", "rm", "-f", home, archives], { stdio: "ignore" }); });

  /** One update with a fake CLI whose installer writes version `version`, a cache and a settings file. */
  const update = (version: string) => {
    const install = `mkdir -p "$HOME/.local/bin" "$HOME/.cache/x" "$HOME/.fake" && printf '#!/bin/sh\\necho "fake ${version} (build)"\\n' > "$HOME/.local/bin/fake" && chmod +x "$HOME/.local/bin/fake" && echo s > "$HOME/.fake/settings.toml" && echo c > "$HOME/.cache/x/c"`;
    const result = spawnSync(runtime!, [
      "run", "--rm", "-v", `${home}:/home/leveret`, "-v", `${archives}:/archives`, "-e", "HOME=/home/leveret",
      "-e", "LEVERET_HARNESS=fake", "-e", "LEVERET_BIN=fake", "-e", `LEVERET_INSTALL=${install}`, "-e", `LEVERET_UPDATE=${install}`,
      LEVERET_IMAGE, "sh", "-c", UPDATE_SCRIPT, "sh", ".cache", ".fake/settings.toml", ".leveret-update.lock",
    ], { encoding: "utf8" });
    expect(result.stderr).not.toMatch(/error|cannot/i);
    return result.stdout.trim();
  };
  const inArchives = (script: string) => spawnSync(runtime!, ["run", "--rm", "-v", `${archives}:/archives:ro`, LEVERET_IMAGE, "sh", "-c", script], { encoding: "utf8" }).stdout;

  it("archives a new version without the excluded paths, points latest at it, keeps three, and skips an unchanged version", () => {
    expect(update("1.0.0")).toBe("fake-1.0.0.tar.zst");
    expect(inArchives("cat /archives/fake.latest; tar --zstd -tf /archives/fake-1.0.0.tar.zst | sort").split("\n").filter(Boolean)).toEqual([
      "fake-1.0.0.tar.zst", "./", "./.fake/", "./.local/", "./.local/bin/", "./.local/bin/fake",
    ]);
    expect(inArchives("sha256sum /archives/fake-1.0.0.tar.zst | cut -d ' ' -f 1")).toBe(inArchives("cat /archives/fake-1.0.0.tar.zst.sha256"));
    const before = inArchives("stat -c %Y /archives/fake-1.0.0.tar.zst");
    expect(update("1.0.0")).toBe("fake-1.0.0.tar.zst");
    expect(inArchives("stat -c %Y /archives/fake-1.0.0.tar.zst")).toBe(before);
    for (const version of ["1.1.0", "1.2.0", "1.3.0"]) update(version);
    expect(inArchives("cat /archives/fake.latest; ls /archives | sort")).toBe(
      "fake-1.3.0.tar.zst\nfake-1.1.0.tar.zst\nfake-1.1.0.tar.zst.sha256\nfake-1.2.0.tar.zst\nfake-1.2.0.tar.zst.sha256\nfake-1.3.0.tar.zst\nfake-1.3.0.tar.zst.sha256\nfake.latest\n",
    );
  }, 120_000);
});
