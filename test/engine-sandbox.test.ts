import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ENGINE_CHECK_SCRIPT, ENGINE_TOOLS, engineInstallScript } from "../src/engines/catalog.js";
import { ENGINES } from "../src/engines/registry.js";
import { engineIdentity, engineMounts } from "../src/engines/sandbox.js";
import { scan } from "../src/scan.js";

describe("engine catalog", () => {
  it("pins every built-in engine and lizard, release binaries by SHA-256 for both architectures", () => {
    const bins = ENGINE_TOOLS.map((tool) => tool.bin);
    for (const engine of ENGINES) expect(bins).toContain(engine.bin);
    expect(bins).toContain("lizard");
    for (const tool of ENGINE_TOOLS.filter((t) => t.install.startsWith("case $ARCH"))) {
      for (const arch of ["x86_64", "aarch64"]) expect(tool.install).toMatch(new RegExp(`  ${arch}\\) fetch ${tool.bin} https://\\S+ [0-9a-f]{64} \\S+ ;;`));
    }
    for (const tool of ENGINE_TOOLS) expect(ENGINE_CHECK_SCRIPT).toContain(`${tool.bin} ${tool.versionArgs.join(" ")} >/dev/null 2>&1 && echo ${tool.bin}`);
  });

  it("keeps one failing engine from stopping the others", () => {
    const script = engineInstallScript();
    for (const tool of ENGINE_TOOLS) expect(script).toContain(`|| echo "engine ${tool.bin} failed to install" >&2`);
  });
});

describe("engine sandbox", () => {
  it("mounts a linked worktree's shared git directory beside it", () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "leveret-mounts-")));
    mkdirSync(join(root, "main/.git/worktrees/wt"), { recursive: true });
    mkdirSync(join(root, "wt"));
    writeFileSync(join(root, "wt/.git"), `gitdir: ${join(root, "main/.git/worktrees/wt")}\n`);
    expect(engineMounts([join(root, "wt"), join(root, "missing")])).toEqual([join(root, "main/.git"), join(root, "wt")]);
  });

  it("identifies a built-in engine by the version the volume verified", () => {
    expect(engineIdentity("ruff", { ruff: "0.17.6" })).toEqual({ command: "ruff", available: true, path: "/lsp/engines/bin/ruff", version: "0.17.6" });
    expect(engineIdentity("ruff", {})).toEqual({ command: "ruff", available: false });
  });

  it("reports built-in engines missing, never running them from PATH, when the sandbox cannot open", async () => {
    const repo = mkdtempSync(join(tmpdir(), "leveret-nosandbox-"));
    writeFileSync(join(repo, "a.py"), "x = 1\n");
    const saved = process.env.PATH;
    process.env.PATH = "/nonexistent"; // no container runtime, and no host ruff either
    try {
      const result = await scan({ repo, files: ["a.py"], engines: ["ruff"] });
      expect(result.engines).toEqual([expect.objectContaining({ engine: "ruff", status: "missing", detail: expect.stringMatching(/not on PATH|container runtime/) })]);
    } finally {
      process.env.PATH = saved;
    }
  });
});
