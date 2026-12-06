import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ENGINE_TOOLS } from "../src/engines/catalog.js";
import { ENGINES } from "../src/engines/registry.js";
import { engineIdentity, engineMounts, engineSandbox, type EngineSandbox } from "../src/engines/sandbox.js";
import { scan } from "../src/scan.js";
import { engineTmp } from "./engine-tmp.js";

describe("engine catalog", () => {
  it("pins every built-in engine and lizard, release binaries by SHA-256 for both architectures", () => {
    const bins = ENGINE_TOOLS.map((tool) => tool.bin);
    for (const engine of ENGINES) expect(bins).toContain(engine.bin);
    expect(bins).toContain("lizard");
    for (const tool of ENGINE_TOOLS.filter((t) => t.install.startsWith("case $ARCH"))) {
      for (const arch of ["x86_64", "aarch64"]) expect(tool.install).toMatch(new RegExp(`  ${arch}\\) fetch ${tool.bin} https://\\S+ [0-9a-f]{64} \\S+ ;;`));
    }
  });
});

describe("engine sandbox", () => {
  it("mounts a linked worktree's shared git directory beside it", () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "leveret-mounts-")));
    mkdirSync(join(root, "main/.git/worktrees/wt"), { recursive: true });
    writeFileSync(join(root, "main/.git/worktrees/wt/commondir"), "../..\n");
    mkdirSync(join(root, "wt"));
    writeFileSync(join(root, "wt/.git"), `gitdir: ${join(root, "main/.git/worktrees/wt")}\n`);
    expect(engineMounts([join(root, "wt"), join(root, "missing")])).toEqual([join(root, "main/.git"), join(root, "main/.git/worktrees/wt"), join(root, "wt")]);
  });

  it("mounts a separate git directory itself, never the directory around it", () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "leveret-mounts-")));
    mkdirSync(join(root, "home/project.git"), { recursive: true });
    mkdirSync(join(root, "checkout"));
    writeFileSync(join(root, "checkout/.git"), `gitdir: ${join(root, "home/project.git")}\n`);
    expect(engineMounts([join(root, "checkout")])).toEqual([join(root, "checkout"), join(root, "home/project.git")]);
  });

  it("identifies a built-in engine by the version the volume verified", () => {
    expect(engineIdentity("ruff", { ruff: "0.17.6" })).toEqual({ command: "ruff", available: true, path: "/lsp/engines/bin/ruff", version: "0.17.6" });
    expect(engineIdentity("ruff", {})).toEqual({ command: "ruff", available: false });
  });

  it("reports built-in engines missing, never running them from PATH, when no container runtime is there", async () => {
    const repo = mkdtempSync(join(tmpdir(), "leveret-nosandbox-"));
    writeFileSync(join(repo, "a.py"), "x = 1\n");
    const saved = { path: process.env.PATH, runtime: process.env.LEVERET_CONTAINER_RUNTIME };
    process.env.PATH = "/nonexistent";
    delete process.env.LEVERET_CONTAINER_RUNTIME;
    try {
      const result = await scan({ repo, files: ["a.py"], engines: ["ruff"] });
      expect(result.engines).toEqual([expect.objectContaining({ engine: "ruff", status: "missing", detail: "No container runtime found: install Docker or Podman" })]);
    } finally {
      process.env.PATH = saved.path;
      if (saved.runtime !== undefined) process.env.LEVERET_CONTAINER_RUNTIME = saved.runtime;
    }
  });
});

// Against the real tools volume, as every engine test runs.
describe("engine sandbox confinement", () => {
  const open = async (repo: string): Promise<EngineSandbox> => {
    const sandbox = await engineSandbox([repo]);
    if ("missing" in sandbox) throw new Error(sandbox.missing);
    return sandbox;
  };

  it("gives a command no network, no capabilities and a read-only checkout and root", async () => {
    const repo = engineTmp(join(tmpdir(), "leveret-confine-"));
    const sandbox = await open(repo);
    const probe = await sandbox.run("sh", ["-c", [
      "touch planted 2>/dev/null && echo checkout-writable",
      "touch /planted 2>/dev/null && echo root-writable",
      "grep -q '^CapEff:\\s*0*$' /proc/self/status || echo has-capabilities",
      "grep -q '^NoNewPrivs:\\s*1$' /proc/self/status || echo new-privileges",
      "[ \"$(ls /sys/class/net)\" = lo ] || echo has-network",
      "touch /tmp/scratch && echo tmp-writable",
    ].join("; ")], repo);
    expect(probe.stdout.trim()).toBe("tmp-writable");
  });

  it("runs under the spelling the caller used for a symlinked checkout", async () => {
    const real = engineTmp(join(tmpdir(), "leveret-real-"));
    writeFileSync(join(real, "a.py"), "import os\n");
    const link = `${real}-link`;
    symlinkSync(real, link);
    const result = await scan({ repo: link, files: ["a.py"], engines: ["ruff"] });
    expect(result.findings.map((f) => f.rule)).toEqual(["F401"]);
  });
});
