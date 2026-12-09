import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildChangeManifest } from "../src/change-evidence.js";
import { forcedLenses, pathLabel, selectionFacts, selectionFactsText, selectionLabelsText } from "../src/runner/selection-facts.js";

const env = { ...process.env, GIT_AUTHOR_NAME: "T", GIT_AUTHOR_EMAIL: "t@example.invalid", GIT_COMMITTER_NAME: "T", GIT_COMMITTER_EMAIL: "t@example.invalid", GIT_CONFIG_GLOBAL: "/dev/null" };

/** A repository whose base holds `base` and whose head applies `head` (a null deletes), and the host's facts for it. */
async function facts(base: Record<string, string>, head: Record<string, string | null>, later?: Record<string, string>) {
  const repo = mkdtempSync(join(tmpdir(), "leveret-selection-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, env, encoding: "utf8" });
  const write = (files: Record<string, string | null>) => {
    for (const [path, text] of Object.entries(files)) {
      if (text === null) rmSync(join(repo, path));
      else {
        mkdirSync(dirname(join(repo, path)), { recursive: true });
        writeFileSync(join(repo, path), text);
      }
    }
    git("add", "-A");
    git("-c", "commit.gpgsign=false", "commit", "-qm", "c");
  };
  git("init", "-qb", "main");
  write(base);
  const baseSha = git("rev-parse", "HEAD").trim();
  write(head);
  if (!later) return selectionFacts(repo, await buildChangeManifest(repo, baseSha));
  // the base branch moves on after the fork: the change is still the diff from the merge-base
  git("checkout", "-qb", "later", baseSha);
  write(later);
  const laterSha = git("rev-parse", "HEAD").trim();
  git("checkout", "-q", "main");
  return selectionFacts(repo, await buildChangeManifest(repo, laterSha));
}

describe("file labels", () => {
  it("labels only paths that cannot be read two ways, and leaves code of every language uncertain", () => {
    expect(pathLabel("docs/guide.md")).toBe("docs");
    expect(pathLabel("NOTES.txt")).toBe("docs");
    // build input that looks like prose
    expect(pathLabel("requirements-dev.txt")).toBe("uncertain");
    expect(pathLabel("src/CMakeLists.txt")).toBe("uncertain");
    expect(pathLabel("assets/logo.png")).toBe("asset");
    expect(pathLabel("test/app.spec.ts")).toBe("test");
    expect(pathLabel("pkg/app_test.go")).toBe("test");
    // a test name outside a test directory, or a test directory without a test name, is not sure
    expect(pathLabel("src/app.spec.ts")).toBe("uncertain");
    expect(pathLabel("test/helpers.ts")).toBe("uncertain");
    for (const code of ["src/a.java", "web/b.js", "c.ts", "d.py", "e.kt", "f.php", "g.sh", "config.yml", "page.html", "icon.svg"]) expect(pathLabel(code)).toBe("uncertain");
  });

  it("labels agent and tool instructions uncertain, never prose", () => {
    for (const path of ["AGENTS.md", "AGENTS.override.md", "pkg/CLAUDE.local.md", ".claude/skills/x/SKILL.md", ".github/copilot-instructions.md", ".windsurf/rules/a.md"]) expect(pathLabel(path)).toBe("uncertain");
  });

  it("always forces claims-vs-code and project-rules, the test lenses when tests changed, and security once code may have changed or an attribute did", () => {
    expect(forcedLenses({ "a.md": "docs" }, false)).toEqual(["claims-vs-code", "project-rules"]);
    expect(forcedLenses({ "test/a.test.ts": "test" }, false)).toEqual(["claims-vs-code", "project-rules", "test-honesty", "test-soundness", "security"]);
    expect(forcedLenses({ "a.md": "docs", "b.ts": "uncertain" }, false)).toEqual(["claims-vs-code", "project-rules", "security"]);
    expect(forcedLenses({ "a.md": "docs" }, true)).toEqual(["claims-vs-code", "project-rules", "security"]);
  });
});

describe("selection facts", () => {
  it("keeps a hand-written file the change itself marks generated as a target, and lists the mark for security", async () => {
    const result = await facts({ "src/app.js": "a\n" }, { ".gitattributes": "src/app.js linguist-generated\n", "src/app.js": "b\n" });
    expect(result.labels["src/app.js"]).toBe("uncertain");
    expect(result.readingMaterial).toEqual([]);
    expect(result.attributeFiles).toEqual([".gitattributes"]);
    expect(result.attributeChanges).toEqual([{ path: "src/app.js", added: ["generated"], removed: [] }]);
    expect(result.forced).toContain("security");
    expect(selectionFactsText(result)).toContain(`- "src/app.js": generated`);
  });

  it("lists files a new pattern reaches even when this change leaves them alone", async () => {
    const result = await facts({ "src/app.js": "a\n", "README.md": "r\n" }, { ".gitattributes": "src/** linguist-vendored\n", "README.md": "s\n" });
    expect(result.attributeChanges).toEqual([{ path: "src/app.js", added: ["vendored"], removed: [] }]);
    // docs alone, but the attribute change still forces security
    expect(result.forced).toEqual(["claims-vs-code", "project-rules", "security"]);
  });

  it("flags -diff on a text file as hiding the diff", async () => {
    const result = await facts({ "src/a.php": "a\n" }, { ".gitattributes": "*.php -diff\n", "src/a.php": "b\n" });
    expect(result.attributeChanges).toEqual([{ path: "src/a.php", added: ["no-diff"], removed: [] }]);
  });

  it("makes reading material only of files base and head both mark, and notes a removed mark only", async () => {
    const result = await facts(
      { ".gitattributes": "gen/** linguist-generated\nold.js linguist-generated\n", "gen/api.js": "1\n", "old.js": "1\n" },
      { ".gitattributes": "gen/** linguist-generated\n", "gen/api.js": "2\n", "old.js": "2\n" },
    );
    expect(result.readingMaterial).toEqual(["gen/api.js"]);
    expect(result.labels["gen/api.js"]).toBe("generated");
    expect(result.attributeChanges).toEqual([{ path: "old.js", added: [], removed: ["generated"] }]);
    const text = selectionFactsText(result);
    expect(text).toContain("## Reading material, not review targets");
    expect(text).toContain("Marks removed at head (noted only");
    expect(text).not.toContain("Newly marked at head");
  });

  it("applies Linguist's path rules only where the file was already there, so a new file under vendor/ is reviewed", async () => {
    const result = await facts(
      { "vendor/lib.js": "1\n", "package-lock.json": "{}\n", "src/moved.ts": "export const moved = 1;\n" },
      { "vendor/lib.js": "2\n", "vendor/new.js": "new\n", "package-lock.json": "{\"a\":1}\n", "src/moved.ts": null, "vendor/moved.ts": "export const moved = 1;\n" },
    );
    expect(result.readingMaterial.sort()).toEqual(["package-lock.json", "vendor/lib.js"]);
    // new, or moved under vendor/ by this change
    expect(result.labels["vendor/new.js"]).toBe("uncertain");
    expect(result.labels["vendor/moved.ts"]).toBe("uncertain");
    expect(result.attributeChanges).toEqual([{ path: "vendor/moved.ts", added: ["vendored"], removed: [] }, { path: "vendor/new.js", added: ["vendored"], removed: [] }]);
  });

  it("forces security when only an attribute file changed, and lets a deleted generated file keep its marks", async () => {
    const result = await facts(
      { ".gitattributes": "gen/** linguist-generated=true\n# a\n", "gen/old.js": "1\n", "gen/api.js": "1\n", "README.md": "r\n" },
      { ".gitattributes": "gen/** linguist-generated=true\n# b\n", "gen/old.js": null, "gen/api.js": "2\n", "README.md": "s\n" },
    );
    expect(result.attributeChanges).toEqual([]);
    expect(result.readingMaterial.sort()).toEqual(["gen/api.js", "gen/old.js"]);
    expect(result.forced).toContain("security");
  });

  it("lets an explicit false attribute overrule Linguist's path rules", async () => {
    const result = await facts({ ".gitattributes": "vendor/** linguist-vendored=false\n", "vendor/lib.js": "1\n" }, { "vendor/lib.js": "2\n" });
    expect(result.labels["vendor/lib.js"]).toBe("uncertain");
    expect(result.readingMaterial).toEqual([]);
  });

  it("reads a renamed file's base marks at its old path", async () => {
    const result = await facts(
      { ".gitattributes": "gen/** linguist-generated\nold.txt linguist-generated\n", "src/evil.js": "export const evil = 1;\n", "old.txt": "old text, long enough to rename\n" },
      { "src/evil.js": null, "gen/evil.js": "export const evil = 1;\n", "old.txt": null, "new.txt": "old text, long enough to rename\n" },
    );
    // moved under a generated pattern: still a target, and listed
    expect(result.labels["gen/evil.js"]).toBe("uncertain");
    expect(result.attributeChanges).toContainEqual({ path: "gen/evil.js", added: ["generated"], removed: [] });
    expect(result.attributeChanges).toContainEqual({ path: "new.txt", added: [], removed: ["generated"] });
  });

  it("keeps the review floor of a renamed file's old path", async () => {
    const script = "#!/bin/sh\necho one\necho two\necho three\n";
    const result = await facts(
      { "script.sh": script, "test/a.spec.ts": "it('a', () => {});\n".repeat(4) },
      { "script.sh": null, "guide.md": `${script}rm -rf /\n`, "test/a.spec.ts": null, "notes.md": "it('a', () => {});\n".repeat(4) },
    );
    expect(result.labels["guide.md"]).toBe("uncertain");
    expect(result.labels["notes.md"]).toBe("test");
    expect(result.forced).toEqual(expect.arrayContaining(["test-honesty", "test-soundness"]));
    expect(result.forced).toContain("security");
  });

  it("treats a copy as a new file, and leaves its source unlisted", async () => {
    const lib = "export function lib(a, b) {\n  return a + b;\n}\n".repeat(4);
    const rules = "*.js text eol=lf\n*.sh text eol=lf\n*.md text\n";
    const result = await facts({ "vendor/lib.js": lib, ".gitattributes": rules }, { "vendor/evil.js": `${lib}steal();\n`, "sub/gitattributes.example": rules });
    expect(result.labels["vendor/evil.js"]).toBe("uncertain");
    expect(result.attributeFiles).toEqual([]);
  });

  it("reads base marks at the merge-base, not at the base branch's later tip", async () => {
    const result = await facts({ "gen/api.js": "1\n" }, { ".gitattributes": "gen/** linguist-generated\n", "gen/api.js": "2\n" }, { ".gitattributes": "gen/** linguist-generated\n" });
    expect(result.labels["gen/api.js"]).toBe("uncertain");
    expect(result.attributeChanges).toContainEqual({ path: "gen/api.js", added: ["generated"], removed: [] });
  });

  it("keeps a file the change newly marks a target even when it would otherwise drop it", async () => {
    const result = await facts({ "img/logo.png": "text\n" }, { ".gitattributes": "*.png binary\n", "img/logo.png": "changed text\n" });
    expect(result.binary).toEqual([]);
    expect(result.labels["img/logo.png"]).toBe("asset");
    expect(result.attributeChanges).toEqual([{ path: "img/logo.png", added: ["binary", "no-diff"], removed: [] }]);
  });

  it("reviews text renamed to an asset name, and code under a documentation pattern", async () => {
    const result = await facts(
      { ".gitattributes": "docs/** linguist-documentation\n", "src/secret.ts": "export const secret = 1;\n".repeat(5), "README.md": "r\n" },
      { "src/secret.ts": null, "assets/secret.png": `${"export const secret = 1;\n".repeat(5)}\0`, "docs/exploit.ts": "run();\n" },
    );
    expect(result.binary).toEqual([]);
    expect(result.labels["docs/exploit.ts"]).toBe("uncertain");
    expect(result.forced).toContain("security");
  });

  it("shows a mark removed alongside one added, and caps each list", async () => {
    const tree = Object.fromEntries(Array.from({ length: 120 }, (_, index) => [`src/f${index}.js`, `${index}\n`]));
    const result = await facts({ ...tree, ".gitattributes": "src/f0.js linguist-generated\n" }, { ".gitattributes": "src/** -diff\nsrc/f0.js linguist-vendored\n" });
    expect(result.attributeChanges).toHaveLength(120);
    const text = selectionFactsText(result);
    expect(text).toContain(`- "src/f0.js": vendored, no-diff (removed: generated)`);
    expect(text).toContain("- and 20 more");
  });

  it("lists every changed reading-material file", async () => {
    const tree = Object.fromEntries(Array.from({ length: 101 }, (_, index) => [`vendor/f${index}.js`, `${index}\n`]));
    const changed = Object.fromEntries(Object.keys(tree).map((path) => [path, "changed\n"]));
    const text = selectionFactsText(await facts(tree, changed));
    expect(text).toContain(`- "vendor/f100.js"`);
    expect(text).not.toContain("more");
  });

  it("labels a file named __proto__", async () => {
    // a literal `{ "__proto__": ... }` would set the prototype, not a key
    const result = await facts({ "a.md": "a\n" }, JSON.parse(`{ "__proto__": "code" }`));
    expect(Object.entries(result.labels)).toContainEqual(["__proto__", "uncertain"]);
    expect(result.forced).toContain("security");
  });

  it("reads no attribute file of the host's own, only the commits'", async () => {
    const config = mkdtempSync(join(tmpdir(), "leveret-xdg-"));
    mkdirSync(join(config, "git"));
    writeFileSync(join(config, "git", "attributes"), "* linguist-generated\n");
    const saved = process.env.XDG_CONFIG_HOME;
    process.env.XDG_CONFIG_HOME = config;
    try {
      const result = await facts({ "src/a.ts": "1\n" }, { "src/a.ts": "2\n" });
      expect(result.readingMaterial).toEqual([]);
      expect(result.labels["src/a.ts"]).toBe("uncertain");
    } finally {
      if (saved === undefined) delete process.env.XDG_CONFIG_HOME;
      else process.env.XDG_CONFIG_HOME = saved;
    }
  });

  it("drops binary assets and lets selection see every label", async () => {
    const result = await facts({ "docs/a.md": "a\n" }, { "docs/a.md": "b\n", "docs/logo.png": "\x89PNG\0\0\0" });
    expect(result.binary).toEqual(["docs/logo.png"]);
    expect(result.forced).toEqual(["claims-vs-code", "project-rules"]);
    expect(selectionFactsText(result)).toContain("## Binary files (not reviewed)");
    const labels = selectionLabelsText(result);
    expect(labels).toContain(`- "docs/a.md": docs`);
    // forced lenses are decided before selection runs, so its text does not name them
    expect(labels).not.toContain("`claims-vs-code`");
  });
});
