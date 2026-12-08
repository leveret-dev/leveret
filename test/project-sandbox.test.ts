import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PROJECT_COPY, runProjectCommand } from "../src/engines/sandbox.js";
import { engineTmp } from "./engine-tmp.js";

// A fake `docker` on PATH records each call, so the container's confinement is checked without a runtime (CI has none).
describe("the project container's run arguments", () => {
  let bin: string;
  let log: string;
  let repo: string;
  const prior = { PATH: process.env.PATH, OPENAI_API_KEY: process.env.OPENAI_API_KEY };

  beforeAll(() => {
    bin = engineTmp(join(tmpdir(), "leveret-fake-docker-"));
    log = join(bin, "calls");
    writeFileSync(join(bin, "docker"), `#!/bin/sh
printf '%s\\0' "$@" >> '${log}'; printf '\\n' >> '${log}'
case "$1" in
  info) case "$3" in *SecurityOptions*) echo '["name=seccomp"]' ;; *) echo 8 ;; esac ;;
  run) echo container-id ;;
  exec) case "$*" in *"wc -c"*) printf '3\\nabc' ;; *" -w "*) echo ran ;; *"copy()"*) printf '%s' "$FAKE_COPY_STDERR" >&2 ;; esac ;;
esac
`, { mode: 0o755 });
    process.env.PATH = `${bin}:${process.env.PATH}`;
    process.env.OPENAI_API_KEY = "must-not-leak";
    repo = engineTmp(join(tmpdir(), "leveret-fake-checkout-"));
    // A planted linked-worktree pointer: its git directory names /etc as the shared one.
    mkdirSync(join(repo, "fake-git"), { mode: 0o755 });
    writeFileSync(join(repo, "fake-git", "commondir"), "/etc\n", { mode: 0o644 });
    writeFileSync(join(repo, ".git"), "gitdir: fake-git\n", { mode: 0o644 });
  });

  afterAll(() => {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(bin, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  });

  it("starts it offline, confined and limited, with only the checkout mounted and no host environment", async () => {
    const { result, report, toolchains } = await runProjectCommand(repo, { command: "pytest", args: ["-q"], cwd: "sub", timeoutMs: 10_000, maxBuffer: 1 << 20, report: "r.xml", reportMaxBytes: 10 }, "docker");
    expect(result).toMatchObject({ code: 0, stdout: "ran\n" });
    expect(report).toEqual({ path: "r.xml", content: "abc", bytes: 3 });
    expect(toolchains).toBe(true);
    const calls = readFileSync(log, "utf8").trim().split("\n").map((line) => line.split("\0").slice(0, -1));
    const run = calls.find((call) => call[0] === "run")!;
    const value = (flag: string) => run.flatMap((arg, i) => (arg === flag ? [run[i + 1]] : []));
    expect(value("--network")).toEqual(["none"]);
    expect(value("--cap-drop")).toEqual(["ALL"]);
    expect(run).toContain("--read-only");
    expect(value("--pids-limit")).toEqual(["512"]);
    expect(value("--memory")).toEqual(["4g"]);
    expect(value("--cpus")).toEqual(["2"]);
    // The checkout alone: not the planted git directory, nor what its commondir names.
    expect(value("-v")).toEqual([`${repo}:/checkout:ro`]);
    const env = value("-e");
    expect(env.join("\n")).not.toContain("must-not-leak");
    expect(env).toEqual(expect.arrayContaining(["HTTP_PROXY=", "https_proxy=", "HOME=/tmp/home"]));
    const exec = calls.find((call) => call[0] === "exec" && call.includes("pytest"))!;
    expect(exec).toEqual(["exec", "-w", `${PROJECT_COPY}/sub`, expect.stringMatching(/^leveret-project-/), "pytest", "-q"]);
    expect(calls.at(-1)?.slice(0, 2)).toEqual(["rm", "-f"]);
  });

  it("leaves out only unreadable checkout files, and fails on any other copy error", async () => {
    const request = { command: "true", args: [], cwd: "", timeoutMs: 10_000, maxBuffer: 1 << 20, reportMaxBytes: 1 };
    const unreadable = "cp: cannot open '/checkout/private.key' for reading: Permission denied";
    process.env.FAKE_COPY_STDERR = `WARN[0000] a runtime warning\n${unreadable}\n`;
    try {
      expect((await runProjectCommand(repo, request, "docker")).copyErrors).toContain(unreadable);
      process.env.FAKE_COPY_STDERR = `${unreadable}\ncp: error writing '/tmp/project/big': No space left on device\n`;
      await expect(runProjectCommand(repo, request, "docker")).rejects.toThrow(/No space left on device/);
      process.env.FAKE_COPY_STDERR = "cp: cannot create regular file '/tmp/project/f': Permission denied\n";
      await expect(runProjectCommand(repo, request, "docker")).rejects.toThrow(/cannot create regular file/);
    } finally {
      delete process.env.FAKE_COPY_STDERR;
    }
  });
});
