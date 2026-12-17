import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { learn, memoryList, organizationGaps, rulingsByArea, rulingsFiles, rulingsText, type Organization } from "../src/memory.js";
import { loadContract } from "../src/prompts.js";
import { parseOrganization } from "../src/runner/organize.js";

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

describe("repo rulings for the agents", () => {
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

    const { files, index } = rulingsFiles(await rulingsByArea(repo), "/home/x/learnings");
    expect(Object.keys(files)).toEqual(["summary.md", "status.md", "testing.md", "other.md"]);
    expect(files["testing.md"]).toContain("the suite timeout reports hangs");
    expect(files["other.md"]).toMatch(/- other-1: unsorted[^]*- other-2: mistyped[^]*- other-3: emptied \[scope: src\/\*\*\]/);
    expect(index).toContain("`/home/x/learnings/other.md` (3 rulings)");
    expect(index).not.toContain("the suite timeout");
    // the same counts, other text: the prompts must differ
    const store = join(repo, ".leveret", "memory.jsonl");
    writeFileSync(store, readFileSync(store, "utf8").replace("nothing is released yet", "version 1 is released"));
    expect((rulingsFiles(await rulingsByArea(repo), "/home/x/learnings")).index).not.toBe(index);
  });

  it("gives sessions each ruling's summary, under the number its full text has", async () => {
    const repo = pyRepo();
    await learn({ repo, text: "unsorted, with no summary", author: "a" });
    appendFileSync(join(repo, ".leveret", "memory.jsonl"), [
      { text: "Cleanup is best effort,\nbut a failed unmount must be reported.", summary: "Uninstall cleanup is best effort", area: "design", scope: ["src/**"] },
      { text: 'Core prints "a  b\0" as it is.', summary: " \0\n", area: "design", scope: [] },
      { text: "Core joins its workers without a deadline.", summary: "Core shutdown has no join deadline", area: "design" },
    ].map((entry) => `${JSON.stringify({ kind: "convention", author: "a", created: "2026-01-01", ...entry })}\n`).join("") + '{"fp":"lens/RULE/src/a.ts","grade":"priced-noise","reason":"accepted","created":"2026-01-01"}\n');
    const { files, index } = rulingsFiles(await rulingsByArea(repo), "/home/x/learnings");
    expect(files["summary.md"]).toBe("# Design decisions\n\n- design-1: Uninstall cleanup is best effort [scope: src/**]\n- design-2: Core prints \"a  b \" as it is.\n- design-3: Core shutdown has no join deadline\n\n# Other rulings\n\n- other-1: unsorted, with no summary\n- other-2: [priced-noise] lens/RULE/src/a.ts: accepted (verifier, 2026-01-01)\n");
    // one line, so a grep for the number prints the ruling's limits too
    expect(files["design.md"]).toContain("\n- design-1: Cleanup is best effort, but a failed unmount must be reported. [scope: src/**] (taught by a) [2026-01-01]\n- design-2: Core prints \"a  b \" as it is. (taught by a) [2026-01-01]\n- design-3: Core joins");
    expect(index).toContain("Read `summary.md` before your work");
    expect(index).toContain("read its full text first");
    expect(index).toContain("grep '^- design-1: ' /home/x/learnings/design.md");
    // a served contract has no files to look a ruling up in
    expect(await rulingsText(repo)).toContain("a failed unmount must be reported");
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

describe("rulings in topics", () => {
  const areas = [
    { area: "design", title: "Design decisions", covers: "c", rules: [{ id: "design-1", full: "One.", short: "1" }, { id: "design-2", full: "Two.", short: "2" }] },
    { area: "testing", title: "Testing", covers: "t", rules: [{ id: "testing-1", full: "Three.", short: "3" }] },
  ];
  const topic = (slug: string, rules: string[]) => ({ slug, title: slug, description: `${slug} things`, rules });

  it("refuses an organization that loses, repeats or invents a ruling or an area", () => {
    const valid = { areas: [{ area: "design", summary: "s", topics: [topic("a", ["design-1"]), topic("b", ["design-2"])] }, { area: "testing", summary: "s", topics: [topic("a", ["testing-1"])] }] };
    expect(parseOrganization(valid, areas)).toEqual(valid);
    const gaps = (organization: Organization) => organizationGaps(areas, organization);
    expect(gaps({ areas: [valid.areas[0]!] })).toEqual(["area testing is missing", "testing-1 is in 0 topics, not one"]);
    expect(gaps({ areas: [{ area: "design", summary: "s", topics: [topic("a", ["design-1", "design-2"]), topic("a", ["design-2", "testing-1"])] }, valid.areas[1]!, { area: "other", summary: "s", topics: [] }] }))
      .toEqual(["there is no area other", "design has two topics a", "design-2 is in 2 topics, not one", "design has no ruling testing-1"]);
    expect(() => parseOrganization({ areas: [{ ...valid.areas[0]!, topics: [topic("Not A Slug", ["design-1", "design-2"])] }, valid.areas[1]] }, areas)).toThrow("lowercase words");
    expect(() => parseOrganization({ areas: [valid.areas[0]] }, areas)).toThrow("area testing is missing");
  });
});

describe("rulings sorting", () => {
  it("refuses a topic text over several lines, which would break the index", () => {
    const areas = [{ area: "design", title: "Design decisions", covers: "c", rules: [{ id: "design-1", full: "One.", short: "1" }] }];
    const organization = (description: string) => ({ areas: [{ area: "design", summary: "s", topics: [{ slug: "a", title: "A", description, rules: ["design-1"] }] }] });
    expect(parseOrganization(organization("fine"), areas)).toEqual(organization("fine"));
    expect(() => parseOrganization(organization("Smoke tests\n## Testing"), areas)).toThrow("one line");
    expect(() => parseOrganization(organization("Smoke\0tests"), areas)).toThrow("one line");
  });
});
