import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { memoryList, rulingsText } from "../src/memory.js";
import { loadContract } from "../src/prompts.js";

describe("memory store hardening (R9, R18)", () => {
  it("an anchored entry from an earlier version stays out of the rulings: nothing checks its line any more", async () => {
    const repo = mkdtempSync(join(tmpdir(), "lev-anchor-"));
    mkdirSync(join(repo, ".leveret"));
    writeFileSync(
      join(repo, ".leveret", "memory.jsonl"),
      '{"fp":"ruff/F821/a.py","grade":"false-positive","reason":"pinned","anchor":"' + "a".repeat(64) + '","created":"2026-08-21"}\n' +
        '{"fp":"ruff/F821/**","grade":"priced-noise","reason":"class-wide","created":"2026-08-21"}\n',
    );
    const text = await rulingsText(repo);
    expect(text).toContain("class-wide");
    expect(text).not.toContain("pinned");
  });

  it("a malformed memory line names the file and line number instead of a bare SyntaxError", async () => {
    const repo = mkdtempSync(join(tmpdir(), "lev-badmem-"));
    writeFileSync(join(repo, "a.py"), "print(foo)\n");
    mkdirSync(join(repo, ".leveret"));
    writeFileSync(
      join(repo, ".leveret", "memory.jsonl"),
      '{"fp":"ruff/F821/**","grade":"priced-noise","reason":"ok","created":"2026-08-21"}\n<<<<<<< HEAD\n',
    );
    await expect(memoryList({ repo })).rejects.toThrow(
      /memory\.jsonl:2/,
    );
  });
});

describe("verify contract: unverifiable means dropped, never remembered (R15)", () => {
  it("no false-positive-by-unverifiability path remains", async () => {
    const text = await loadContract("verify", { repo: "r", base: "b" });
    expect(text).not.toMatch(/unverifiable as stated/);
    // dropped claims are excluded from remember, and the contract says so
    expect(text).toMatch(/never persist|do not persist|not remembered/i);
    expect(text).toMatch(/"dropped"/);
  });
});

