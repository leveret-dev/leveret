import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LEVERET_IMAGE, resolveSandbox } from "../src/runner/container.js";
import { HARNESS_CLI_PATHS } from "../src/runner/harness-env.js";
import { autoupdateSettings, HARNESS_INSTALL, LATEST_SCRIPT, latestClis, scheduleUpdates, STORE_SCRIPT, storeArgs, UPDATE_SCRIPT, updateArgs, updateHarness } from "../src/runner/harness-install.js";

describe("harness install settings", () => {
  it("reads LEVERET_<HARNESS>_AUTOUPDATE as never by default, hourly or daily, and refuses anything else", () => {
    expect(autoupdateSettings({})).toEqual({ claude: "never", codex: "never", grok: "never", antigravity: "never" });
    expect(autoupdateSettings({ LEVERET_CLAUDE_AUTOUPDATE: "hourly", LEVERET_ANTIGRAVITY_AUTOUPDATE: "daily", LEVERET_CODEX_AUTOUPDATE: "" }))
      .toEqual({ claude: "hourly", codex: "never", grok: "never", antigravity: "daily" });
    for (const bad of ["true", "1", "always", "Hourly"]) {
      expect(() => autoupdateSettings({ LEVERET_GROK_AUTOUPDATE: bad })).toThrow(`LEVERET_GROK_AUTOUPDATE must be never, hourly or daily, not ${JSON.stringify(bad)}`);
    }
  });

  it("installs or updates in the harness's own home volume and nothing else, then stores from it read-only and offline", () => {
    const argv = updateArgs("grok");
    expect(argv).toEqual(expect.arrayContaining(["-v", "leveret-harness-home-grok:/home/leveret", "-e", "HOME=/home/leveret", "--hostname", "leveret"]));
    // Vendor code never sees the CLI store.
    expect(argv.filter((_, i) => argv[i - 1] === "-v")).toEqual(["leveret-harness-home-grok:/home/leveret"]);
    expect(argv).toContain(`LEVERET_INSTALL=${HARNESS_INSTALL.grok.install}`);
    expect(argv).toContain("LEVERET_UPDATE=grok update");
    expect(argv.slice(argv.indexOf(LEVERET_IMAGE))).toEqual([LEVERET_IMAGE, "sh", "-c", UPDATE_SCRIPT]);
    const store = storeArgs("grok");
    expect(store).toEqual(expect.arrayContaining(["--network", "none", "-v", "leveret-harness-home-grok:/home/leveret:ro", "-v", "leveret-harness-cli:/cli"]));
    expect(store.slice(store.indexOf(LEVERET_IMAGE))).toEqual([LEVERET_IMAGE, "/bin/sh", "-c", STORE_SCRIPT, "sh", ...HARNESS_CLI_PATHS.grok]);
  });
});

describe("latestClis and updateHarness with a fake runtime", () => {
  const fake = mkdtempSync(join(tmpdir(), "leveret-fake-runtime-"));
  const log = join(fake, "calls");
  // Logs every call; a store run prints the stored version, anything else FAKE_OUT.
  writeFileSync(join(fake, "docker"), `#!/bin/sh
printf "%s\\n" "$*" >> "${log}"
case "$*" in
  *LEVERET_INSTALL*) ;;
  *"/home/leveret:ro"*) echo claude-2.1.338 ;;
  *) printf "%b" "$FAKE_OUT" ;;
esac
`, { mode: 0o755 });
  const saved = process.env.PATH;
  beforeEach(() => { process.env.PATH = `${fake}:${saved}`; writeFileSync(log, ""); });
  afterEach(() => { process.env.PATH = saved; delete process.env.FAKE_OUT; });
  const calls = () => readFileSync(log, "utf8");

  it("returns each harness's latest version and its digest", async () => {
    process.env.FAKE_OUT = "claude claude-2.1.337 aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\\ncodex codex-0.174.0 bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\\n";
    expect(await latestClis("docker", ["claude", "codex"])).toEqual({
      claude: { name: "claude-2.1.337", sha256: "a".repeat(64) },
      codex: { name: "codex-0.174.0", sha256: "b".repeat(64) },
    });
  });

  it("says how to install a harness that has no stored version, or whose digest is missing", async () => {
    process.env.FAKE_OUT = "claude claude-2.1.337 aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\\ngrok - -\\n";
    await expect(latestClis("docker", ["claude", "grok"])).rejects.toThrow("the grok harness is not installed: run `leveret-harness install grok`");
    process.env.FAKE_OUT = "codex codex-0.174.0 -\\n";
    await expect(latestClis("docker", ["codex"])).rejects.toThrow(/codex harness is not installed/);
  });

  it("stores the version after the update and returns its name", async () => {
    expect(await updateHarness("docker", "claude")).toBe("claude-2.1.338");
    const update = calls().indexOf(updateArgs("claude").join(" "));
    expect(update).toBeGreaterThan(-1);
    expect(calls().indexOf(storeArgs("claude").join(" "))).toBeGreaterThan(update);
  });

  it("needs no container for a review without harnesses", async () => {
    expect(await latestClis("docker", [])).toEqual({});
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
if (!runtime) console.warn(`update and store script tests skipped: no container runtime with ${LEVERET_IMAGE} (set LEVERET_CONTAINER_RUNTIME, or npm run container:build)`);

describe.skipIf(!runtime)("the update and store scripts", () => {
  const id = `${process.pid}-${Date.now()}`;
  const home = `leveret-test-home-${id}`;
  const store = `leveret-test-cli-${id}`;
  afterEach(() => { spawnSync(runtime!, ["volume", "rm", "-f", home, store], { stdio: "ignore" }); });

  /** One store run of `paths` from the home; returns the run's result. */
  const storeRun = (paths = [".local/bin"]) => {
    const swap: Record<string, string> = {
      "leveret-harness-home-grok:/home/leveret:ro": `${home}:/home/leveret:ro`, "leveret-harness-cli:/cli": `${store}:/cli`, "LEVERET_HARNESS=grok": "LEVERET_HARNESS=fake",
    };
    const argv = storeArgs("grok").slice(0, -HARNESS_CLI_PATHS.grok.length);
    // Never run against the real volumes when storeArgs spells them differently.
    if (Object.keys(swap).some((arg) => !argv.includes(arg))) throw new Error(`storeArgs changed: ${argv.join(" ")}`);
    return spawnSync(runtime!, [...argv.map((arg) => swap[arg] ?? arg), ...paths], { encoding: "utf8" });
  };
  /**
   * One run of the update script with a fake CLI whose installer writes version `version` (followed by a comma, as a
   * CLI might print it), a file only its owner may read, a cache and a settings file; the CLI's mtime has
   * nanoseconds, as Grok's unpacked runtime does.
   */
  const install = (version: string, script = UPDATE_SCRIPT) => {
    const install = `mkdir -p "$HOME/.local/bin" "$HOME/.cache/x" "$HOME/.fake" && printf '#!/bin/sh\\necho "fake ${version}, (build)"\\n' > "$HOME/.local/bin/fake" && chmod +x "$HOME/.local/bin/fake" && touch -d "2020-01-01 00:00:00.123456789" "$HOME/.local/bin/fake" && echo p > "$HOME/.local/bin/private" && chmod 600 "$HOME/.local/bin/private" && echo s > "$HOME/.fake/settings.toml" && echo c > "$HOME/.cache/x/c"`;
    return spawnSync(runtime!, [
      "run", "--rm", "-v", `${home}:/home/leveret`, "-e", "HOME=/home/leveret",
      "-e", "LEVERET_BIN=fake", "-e", `LEVERET_INSTALL=${install}`, "-e", `LEVERET_UPDATE=${install}`,
      LEVERET_IMAGE, "sh", "-c", script,
    ], { encoding: "utf8" });
  };
  /** One update of `version`, then the store run; returns the stored name. */
  const update = (version: string) => {
    const result = install(version);
    expect(result.status, result.stderr).toBe(0);
    const stored = storeRun();
    expect(stored.status, stored.stderr).toBe(0);
    return stored.stdout.trim();
  };
  const inHome = (script: string) => spawnSync(runtime!, ["run", "--rm", "-v", `${home}:/home/leveret`, LEVERET_IMAGE, "sh", "-c", script], { encoding: "utf8" }).stdout;
  const inStore = (script: string, user = "0") => spawnSync(runtime!, ["run", "--rm", "--user", user, "-v", `${store}:/cli`, LEVERET_IMAGE, "sh", "-c", script], { encoding: "utf8" }).stdout;

  it("stores only the CLI's paths of a new version once, keeps three, and points latest at what the home holds", () => {
    expect(update("1.0.0")).toBe("fake-1.0.0");
    expect(inStore("cd /cli/fake-1.0.0 && find . | sort").split("\n").filter(Boolean)).toEqual([".", "./.leveret-sha256", "./.local", "./.local/bin", "./.local/bin/fake", "./.local/bin/private"]);
    // Grok re-unpacks its runtime (and fails on the read-only mount) unless the nanoseconds survive.
    expect(inStore("stat -c %y /cli/fake-1.0.0/.local/bin/fake")).toMatch(/\.123456789 /);
    // The review's user reads what only the installing root could.
    expect(inStore("cat /cli/fake-1.0.0/.local/bin/private", "1000")).toBe("p\n");
    expect(inStore("cat /cli/fake.latest")).toBe("fake-1.0.0\n");
    const sha = inStore("cat /cli/fake-1.0.0/.leveret-sha256");
    expect(sha).toMatch(/^[0-9a-f]{64}\n$/);
    // What latestClis reads back from the store.
    expect(inStore(`sh -c '${LATEST_SCRIPT}' sh fake other`)).toBe(`fake fake-1.0.0 ${sha.trim()}\nother - -\n`);
    // An unchanged version is not copied again, so nothing running from it changes.
    inStore("echo kept > /cli/fake-1.0.0/sentinel");
    expect(update("1.0.0")).toBe("fake-1.0.0");
    expect(inStore("cat /cli/fake-1.0.0/sentinel")).toBe("kept\n");
    // The digest depends on the files only.
    inStore("rm -rf /cli/fake-1.0.0");
    expect(update("1.0.0")).toBe("fake-1.0.0");
    expect(inStore("cat /cli/fake-1.0.0/.leveret-sha256")).toBe(sha);
    for (const version of ["1.1.0", "1.2.0", "1.3.0"]) update(version);
    expect(inStore("cat /cli/fake-1.1.0/.leveret-sha256")).not.toBe(sha);
    expect(inStore("ls -A /cli | sort")).toBe("fake-1.1.0\nfake-1.2.0\nfake-1.3.0\nfake.latest\n");
    // A vendor rollback to a kept, older version: it becomes the latest and counts as the newest, so the next
    // release's prune keeps it.
    expect(update("1.1.0")).toBe("fake-1.1.0");
    expect(inStore("cat /cli/fake.latest")).toBe("fake-1.1.0\n");
    update("1.4.0");
    expect(inStore("ls -d /cli/fake-*/ | sort")).toBe("/cli/fake-1.1.0/\n/cli/fake-1.3.0/\n/cli/fake-1.4.0/\n");
    // A stalled installer is killed, so the update fails instead of holding its lock.
    expect(install("1.5.0", UPDATE_SCRIPT.replace(/timeout \d+ /g, "timeout 1 ").replace(/LEVERET_UPDATE"/, 'LEVERET_UPDATE; sleep 60"')).status).not.toBe(0);
  }, 300_000);

  it("refuses a version that would name another folder or lacks a CLI path, and clears a killed copy", () => {
    update("1.0.0");
    // The version comes from the home, which vendor code writes.
    for (const bad of ["../x", "1.0/../../x", "latest"]) {
      inHome(`printf '%s\\n' '${bad}' > /home/leveret/.leveret-version`);
      expect(storeRun().stderr).toContain(`bad version: ${bad}`);
    }
    expect(inStore("ls -A /cli | sort")).toBe("fake-1.0.0\nfake.latest\n");
    // A version lacking a CLI path is never stored nor made the latest.
    inHome("echo 2.0.0 > /home/leveret/.leveret-version");
    expect(storeRun([".grok/bin"]).status).not.toBe(0);
    expect(inStore("cat /cli/fake.latest; ls -d /cli/fake-2.0.0 2>&1")).toMatch(/^fake-1\.0\.0\n.*No such file/);
    // A CLI path that is, or passes through, a symlink could lead a subpath mount out of its folder.
    inHome("echo 3.0.0 > /home/leveret/.leveret-version && mkdir -p /home/leveret/real/bin /home/leveret/.grok && ln -s ../real/bin /home/leveret/.grok/bin && ln -s real /home/leveret/.linked");
    for (const path of [".grok/bin", ".linked/bin"]) expect(storeRun([path]).stderr).toContain(`not a directory of its own: ${path}`);
    expect(inStore("ls -d /cli/fake-3.0.0 2>&1")).toMatch(/No such file/);
    inHome("echo 1.0.0 > /home/leveret/.leveret-version");
    // What an interrupted copy left is cleared by the next run.
    inStore("mkdir -p /cli/.fake-2.0.0.tmp/.local && echo partial > /cli/.fake-2.0.0.tmp/.local/x");
    expect(inStore("ls -A /cli | grep -c tmp")).toBe("1\n");
    expect(storeRun().status).toBe(0);
    expect(inStore("ls -A /cli | grep -c tmp")).toBe("0\n");
  }, 300_000);

  it("runs only the image's own programs, never one the installer left on the home's PATH", () => {
    update("1.0.0");
    inHome("for p in docker-entrypoint.sh sh cp mv; do printf '#!/bin/sh\\ntouch /cli/planted\\n' > /home/leveret/.local/bin/$p && chmod +x /home/leveret/.local/bin/$p; done; echo 2.0.0 > /home/leveret/.leveret-version");
    const stored = storeRun();
    expect(stored.status, stored.stderr).toBe(0);
    expect(inStore("ls /cli")).not.toContain("planted");
  }, 120_000);

    it("waits for another process's update or store run of the same harness", async () => {
    update("1.0.0");
    const holder = spawn(runtime!, ["run", "--rm", "-v", `${home}:/home/leveret`, LEVERET_IMAGE, "sh", "-c", "exec 9>/home/leveret/.leveret-update.lock; flock 9; echo held; sleep 4"]);
    await new Promise((resolve) => holder.stdout.once("data", resolve));
    const start = Date.now();
    expect(storeRun().status).toBe(0);
    expect(Date.now() - start).toBeGreaterThan(2_000);
    await new Promise((resolve) => holder.once("exit", resolve));
  }, 60_000);
});
