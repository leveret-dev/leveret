import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { learn, memoryList, rulingsFiles, rulingsText } from "../src/memory.js";
import { loadContract } from "../src/prompts.js";

// learn: human feedback becomes memory. Conventions are fingerprint-free teaching
// text — injected into the agent prompts, able to both suppress and raise; they
// never participate in mechanical fingerprint matching.

function pyRepo(): string {
  const repo = mkdtempSync(join(tmpdir(), "lev-learn-"));
  execFileSync("git", ["init", "-qb", "main"], { cwd: repo });
  writeFileSync(join(repo, "app.py"), "print(foo)\n");
  return repo;
}

describe("learn (conventions)", () => {
  it("persists a human-taught convention and lists it", async () => {
    const repo = pyRepo();
    const entry = await learn({
      repo,
      text: "this repo invokes Python only through `uv run`, never bare python",
      author: "andrebrait",
      scope: ["docs/**", "scripts/**"],
    });
    expect(entry.kind).toBe("convention");
    const listed = await memoryList({ repo });
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ kind: "convention", author: "andrebrait" });
    // human-taught: no GC pressure, so no lastApplied machinery involved
    expect(readFileSync(join(repo, ".leveret", "memory.jsonl"), "utf8")).toContain("uv run");
  });

  it("a convention requires text and author — anonymous teaching is not auditable", async () => {
    const repo = pyRepo();
    await expect(learn({ repo, text: "", author: "x" })).rejects.toThrow(/text/);
    await expect(learn({ repo, text: "rule", author: "" })).rejects.toThrow(/author/);
  });
});

describe("prompt injection of repo rulings", () => {
  it("lists sorted conventions under their area, and the rest after them", async () => {
    const repo = pyRepo();
    await learn({ repo, text: "unsorted", author: "a" });
    await learn({ repo, text: "the suite timeout reports hangs", author: "a", area: "testing" });
    await learn({ repo, text: "nothing is released yet", author: "a", area: "status" });
    appendFileSync(join(repo, ".leveret", "memory.jsonl"), '{"kind":"convention","text":"mistyped","author":"a","area":"toString","created":"2026-01-01"}\n{"kind":"convention","text":"emptied","author":"a","area":"","scope":"src/**","created":"2026-01-01"}\n');
    const order = ["**Project status**", "nothing is released yet", "**Testing**", "the suite timeout", "**Other rulings**", "unsorted", "mistyped", "emptied"];
    const text = await rulingsText(repo);
    const at = order.map((part) => text.indexOf(part));
    expect(at).not.toContain(-1);
    expect(at).toEqual(at.toSorted((a, b) => a - b));
    expect(text).not.toContain("**Coding standards**");

    const { files, index } = await rulingsFiles(repo, "/home/x/learnings");
    expect(Object.keys(files)).toEqual(["status.md", "testing.md", "other.md"]);
    expect(files["testing.md"]).toContain("the suite timeout reports hangs");
    expect(files["other.md"]).toMatch(/unsorted[^]*mistyped[^]*emptied \[scope: src\/\*\*\]/);
    expect(index).toContain("`/home/x/learnings/other.md` (3 rulings)");
    expect(index).not.toContain("the suite timeout");
    // the same counts, other text: the prompts must differ
    const store = join(repo, ".leveret", "memory.jsonl");
    writeFileSync(store, readFileSync(store, "utf8").replace("nothing is released yet", "version 1 is released"));
    expect((await rulingsFiles(repo, "/home/x/learnings")).index).not.toBe(index);
  });

  it("served contracts carry the repo's conventions and memory reasons", async () => {
    const repo = pyRepo();
    await learn({ repo, text: "durable issue references in docstrings are valid style", author: "andrebrait" });
    const text = await loadContract("review", { repo, base: "main" });
    expect(text).toContain("durable issue references in docstrings are valid style");
    expect(text).toContain("(taught by andrebrait)");
    expect(text).not.toMatch(/\{\{[A-Z_]+\}\}/);
  });

  it("serves a ruling that holds a placeholder or a replacement pattern as it is", async () => {
    const repo = pyRepo();
    await learn({ repo, text: "templates use {{NAME}} and $& literally", author: "andrebrait" });
    for (const contract of ["review", "verify"] as const) expect(await loadContract(contract, { repo, base: "main" })).toContain("templates use {{NAME}} and $& literally");
  });

  it("a repo with no rulings serves a contract that says so instead of leaking the placeholder", async () => {
    const repo = pyRepo();
    const text = await loadContract("verify", { repo, base: "main" });
    expect(text).toMatch(/no recorded rulings/i);
    expect(text).not.toMatch(/\{\{[A-Z_]+\}\}/);
  });
});
