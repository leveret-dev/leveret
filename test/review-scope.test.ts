import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changeFromDiff, lastReview, majorChangeScope, prChange, reviewScope, scopeLifecycle, unchangedSinceReview } from "../src/review-scope.js";
import { findingSnapshot } from "../src/review-cache.js";

// #135: a reviewed pull request is re-reviewed only on what its own change gained since the last reviewed head.

let repo: string;
const git = (...args: string[]): string => execFileSync("git", args, { cwd: repo, encoding: "utf8" }).trim();
const write = (path: string, body: string): Promise<void> => writeFile(join(repo, path), body);
const commit = async (files: Record<string, string>, message: string): Promise<string> => {
  for (const [path, body] of Object.entries(files)) await write(path, body);
  git("add", "-A");
  git("commit", "-q", "--allow-empty", "-m", message);
  return git("rev-parse", "HEAD");
};
const lines = (count: number, change: Record<number, string> = {}): string =>
  Array.from({ length: count }, (_, index) => change[index] ?? `line ${index}`).join("\n") + "\n";
const noFetch = async (): Promise<void> => { throw new Error("not reachable"); };

beforeEach(async () => {
  repo = await mkdtemp(join(tmpdir(), "leveret-scope-"));
  git("init", "-q", "-b", "main");
  git("config", "user.email", "t@example.invalid");
  git("config", "user.name", "t");
  await commit({ "a.ts": lines(40), "b.ts": lines(40), "c.ts": lines(40) }, "base");
});
afterEach(async () => { await rm(repo, { recursive: true, force: true }); });

async function scopeOf(base: string, oldHead: string, head: string, cached: boolean) {
  const old = await prChange(repo, base, oldHead);
  return reviewScope(repo, base, head, await prChange(repo, base, head), { head: oldHead, ...(cached ? { change: old } : {}) }, noFetch);
}

describe("prChange", () => {
  it("keeps the hunks of a text file the head marks -diff or binary (#167)", async () => {
    const base = git("rev-parse", "HEAD");
    const head = await commit({ ".gitattributes": "a.ts -diff\nb.ts binary\n", "a.ts": lines(40, { 5: "hidden a" }), "b.ts": lines(40, { 7: "hidden b" }) }, "hide");
    const change = await prChange(repo, base, head);
    expect(change["a.ts"]).toContain("+hidden a");
    expect(change["b.ts"]).toContain("+hidden b");
  });
});

describe("reviewScope", () => {
  it("reviews the whole change on a first review", async () => {
    const base = git("rev-parse", "HEAD");
    git("switch", "-q", "-c", "pr");
    const head = await commit({ "a.ts": lines(40, { 3: "changed" }) }, "pr");
    const scope = await reviewScope(repo, base, head, await prChange(repo, base, head), null, noFetch);
    expect(scope).toMatchObject({ mode: "full", from: base, head, files: ["a.ts"], reason: "no earlier completed review on record" });
  });

  it("scopes a plain push to the files it touched", async () => {
    const base = git("rev-parse", "HEAD");
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "a.ts": lines(40, { 3: "changed" }), "b.ts": lines(40, { 5: "changed" }) }, "pr");
    const head = await commit({ "b.ts": lines(40, { 5: "changed", 20: "fixed" }) }, "fix");
    const scope = await scopeOf(base, old, head, true);
    expect(scope).toMatchObject({ mode: "incremental", from: old, head, files: ["b.ts"] });
    expect(scope.interdiff).toContain('### "b.ts" (changed)');
    expect(scope.interdiff).toContain("+fixed");
    expect(scope.interdiff).not.toContain("a.ts");
  });

  it("reviews the whole change again when a push changes more than half of its changed lines, and records the counts", async () => {
    const base = git("rev-parse", "HEAD");
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "a.ts": lines(40, { 3: "one", 5: "two", 7: "three", 9: "four" }) }, "pr");
    // two of four edited lines changed again, exactly half: an incremental review
    const small = await commit({ "a.ts": lines(40, { 3: "one", 5: "two", 7: "three again", 9: "four again" }) }, "small fix");
    const incremental = await scopeOf(base, old, small, true);
    expect(incremental).toMatchObject({ mode: "incremental", files: ["a.ts"], lines: { reviewed: 8, since_review: 4 } });
    expect(majorChangeScope(incremental, await prChange(repo, base, small), base)).toBe(incremental);
    // three of four, and a new file: the whole change again
    const large = await commit({ "a.ts": lines(40, { 3: "1", 5: "2", 7: "3", 9: "four" }), "b.ts": lines(40, { 1: "new" }) }, "rewrite");
    expect(majorChangeScope(await scopeOf(base, old, large, true), await prChange(repo, base, large), base)).toMatchObject({
      mode: "full", from: base, files: ["a.ts", "b.ts"], interdiff: "", lines: { reviewed: 8, since_review: 8 },
      reason: "the change since the last review (8 changed lines) is more than half of the reviewed change (8)",
    });
  });

  it("counts a removed line that starts with -- as a changed line, not as a file header", async () => {
    await commit({ "q.sql": "-- one\n-- two\nselect 1;\n" }, "sql");
    const base = git("rev-parse", "HEAD");
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "q.sql": "select 1;\n" }, "drop comments");
    const head = await commit({ "q.sql": "select 2;\n" }, "change query");
    expect((await scopeOf(base, old, head, true)).lines).toEqual({ reviewed: 2, since_review: 2 });
  });

  it("tells a removed line that reads like a file header from a header by the hunk it sits in", async () => {
    await commit({ "q.sql": "-- a/foo\n-- b/foo\n-- c\n-- d\nselect 1;\n" }, "sql");
    const base = git("rev-parse", "HEAD");
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "q.sql": "select 1;\n" }, "drop comments");
    // two of the four removals undone: an incremental review, on both the reviewed and the interdiff count
    const head = await commit({ "q.sql": "-- a/foo\n-- b/foo\nselect 1;\n" }, "restore two");
    expect(await scopeOf(base, old, head, true)).toMatchObject({ mode: "incremental", lines: { reviewed: 4, since_review: 2 } });
  });

  it("refuses to count an interdiff git did not finish", async () => {
    const base = git("rev-parse", "HEAD");
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "a.ts": lines(40, { 3: "changed" }) }, "pr");
    const head = await commit({ "a.ts": lines(40, { 3: "changed again" }) }, "fix");
    const change = await prChange(repo, base, head);
    const reviewed = await prChange(repo, base, old);
    const path = process.env.PATH;
    // no git to run: a spawn failure (exit -1), whose empty output must not read as an empty interdiff
    process.env.PATH = "";
    try {
      await expect(reviewScope(repo, base, head, change, { head: old, change: reviewed }, noFetch)).rejects.toThrow("git diff --no-index failed");
    } finally {
      process.env.PATH = path;
    }
  });

  it("finds nothing to review after a rebase onto a moved base that leaves the change alone", async () => {
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "a.ts": lines(40, { 20: "changed" }) }, "pr");
    git("switch", "-q", "main");
    // the base shifts the PR's lines, edits the same file away from them, and edits another file
    const base = await commit({ "a.ts": `inserted upstream\n${lines(40, { 30: "upstream" })}`, "c.ts": lines(40, { 1: "upstream" }) }, "upstream");
    git("switch", "-q", "pr");
    git("rebase", "-q", "main");
    const head = git("rev-parse", "HEAD");
    expect(head).not.toBe(old);
    const scope = await scopeOf(base, old, head, true);
    expect(scope).toMatchObject({ mode: "incremental", files: [], interdiff: "" });
    expect(unchangedSinceReview(scope)).toBe(true);
  });

  it("scopes a rebase that also changes the PR to that change only", async () => {
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "a.ts": lines(40, { 3: "changed" }) }, "pr");
    git("switch", "-q", "main");
    const base = await commit({ "c.ts": lines(40, { 1: "upstream" }) }, "upstream");
    git("switch", "-q", "pr");
    git("rebase", "-q", "main");
    const head = await commit({ "a.ts": lines(40, { 3: "changed again" }), "b.ts": lines(40, { 9: "new" }) }, "more");
    const scope = await scopeOf(base, old, head, true);
    expect(scope).toMatchObject({ mode: "incremental", files: ["a.ts", "b.ts"] });
    expect(scope.interdiff).toContain('### "b.ts" (new to the pull request)');
    expect(scope.interdiff).toContain("+changed again");
    expect(scope.interdiff).not.toContain("c.ts");
  });

  it("uses the cached change when a force-push left the old head unreadable", async () => {
    const base = git("rev-parse", "HEAD");
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "a.ts": lines(40, { 3: "changed" }) }, "pr");
    const cached = await prChange(repo, base, old);
    git("reset", "-q", "--hard", base);
    const head = await commit({ "a.ts": lines(40, { 3: "changed" }), "b.ts": lines(40, { 2: "new" }) }, "rewritten");
    git("reflog", "expire", "--expire=now", "--all");
    git("gc", "-q", "--prune=now");
    expect(() => git("cat-file", "-e", `${old}^{commit}`)).toThrow();
    const change = await prChange(repo, base, head);
    expect(await reviewScope(repo, base, head, change, { head: old, change: cached }, noFetch))
      .toMatchObject({ mode: "incremental", files: ["b.ts"] });
    // without the cached change and with GitHub no longer serving the commit, the review covers the whole change
    expect(await reviewScope(repo, base, head, change, { head: old }, noFetch))
      .toMatchObject({ mode: "full", from: base, reason: `the last reviewed head ${old} is no longer available` });
  });

  it("reads the last reviewed head from git when no change was cached", async () => {
    const base = git("rev-parse", "HEAD");
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "a.ts": lines(40, { 3: "changed" }) }, "pr");
    const head = await commit({ "c.ts": lines(40, { 7: "new" }) }, "more");
    expect(await scopeOf(base, old, head, false)).toMatchObject({ mode: "incremental", files: ["c.ts"] });
  });

  it("reads a type change, and an edit moved to another function", async () => {
    const base = await commit({ "f.ts": "function first() {\n  allow();\n}\n\nfunction second() {\n  allow();\n}\n" }, "functions");
    git("switch", "-q", "-c", "pr");
    await rm(join(repo, "c.ts"));
    execFileSync("ln", ["-s", "a.ts", "c.ts"], { cwd: repo });
    const old = await commit({ "f.ts": "function first() {\n  deny();\n}\n\nfunction second() {\n  allow();\n}\n" }, "deny first");
    expect(Object.keys(await prChange(repo, base, old)).sort()).toEqual(["c.ts", "f.ts"]);
    const head = await commit({ "f.ts": "function first() {\n  allow();\n}\n\nfunction second() {\n  deny();\n}\n" }, "deny second");
    expect(await scopeOf(base, old, head, true)).toMatchObject({ mode: "incremental", files: ["f.ts"] });
  });

  it("tells an edit moved within the same function", async () => {
    const body = (admin: string, user: string) => `function check(admin) {\n  if (admin) {\n    ${admin};\n  } else {\n    ${user};\n  }\n}\n`;
    const base = await commit({ "g.ts": body("allow()", "allow()") }, "check");
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "g.ts": body("privileged()", "allow()") }, "admin only");
    const head = await commit({ "g.ts": body("allow()", "privileged()") }, "everyone");
    expect(await scopeOf(base, old, head, true)).toMatchObject({ mode: "incremental", files: ["g.ts"] });
  });

  it("finds nothing to review after a rebase of a renamed file", async () => {
    await commit({ "e.ts": lines(8) }, "short file");
    git("switch", "-q", "-c", "pr");
    git("mv", "e.ts", "d.ts");
    const old = await commit({ "d.ts": lines(8, { 3: "changed" }) }, "rename");
    git("switch", "-q", "main");
    // the similarity score of the rename changes with the base, the PR's change does not
    const base = await commit({ "e.ts": lines(16) }, "upstream append");
    git("switch", "-q", "pr");
    git("rebase", "-q", "main");
    expect(await scopeOf(base, old, git("rev-parse", "HEAD"), true)).toMatchObject({ files: [], interdiff: "" });
  });

  it("finds nothing to review after a rebase that changes the source of a copied file", async () => {
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "y.ts": `${lines(40)}extra\n` }, "copy a to y");
    git("switch", "-q", "main");
    const base = await commit({ "a.ts": lines(40, { 20: "upstream" }) }, "upstream");
    git("switch", "-q", "pr");
    git("rebase", "-q", "main");
    expect(await scopeOf(base, old, git("rev-parse", "HEAD"), true)).toMatchObject({ files: [], interdiff: "" });
  });

  it("reviews a push that only drops a file from the change", async () => {
    const base = git("rev-parse", "HEAD");
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "a.ts": lines(40, { 3: "changed" }), "b.ts": lines(40, { 4: "uses a" }) }, "pr");
    const head = await commit({ "a.ts": lines(40) }, "revert a");
    const scope = await scopeOf(base, old, head, true);
    expect(scope).toMatchObject({ mode: "incremental", files: ["a.ts"] });
    expect(scope.interdiff).toContain('### "a.ts" (no longer in the pull request)');
    expect(unchangedSinceReview(scope)).toBe(false);
  });

  it("keeps file names that are object keys, and quotes names in the interdiff", async () => {
    const base = git("rev-parse", "HEAD");
    git("switch", "-q", "-c", "pr");
    const head = await commit({ ["__proto__"]: "x\n", "constructor": "y\n", "two\nlines.ts": "z\n" }, "odd names");
    const scope = await reviewScope(repo, base, head, await prChange(repo, base, head), { head: base, change: {} }, noFetch);
    expect(scope.files).toEqual(["__proto__", "constructor", "two\nlines.ts"]);
    expect(scope.interdiff).toContain('### "two\\nlines.ts" (new to the pull request)');
  });

  it("truncates a large interdiff inside the file, not before it, and still names every file past the limit, after the files that left the pull request", async () => {
    const base = git("rev-parse", "HEAD");
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "zgone.ts": "gone\n" }, "empty");
    git("rm", "-q", "zgone.ts");
    const head = await commit({ "big.ts": `${"x".repeat(100)}\n`.repeat(4000), "small.ts": "small\n" }, "big");
    const scope = await scopeOf(base, old, head, true);
    expect(scope.interdiff).toContain('### "big.ts" (new to the pull request)');
    expect(scope.interdiff).toContain("+x");
    expect(scope.interdiff).toContain("(interdiff truncated at 262144 bytes)");
    expect(scope.interdiff).toContain('### Files past the interdiff size limit');
    expect(scope.interdiff).toContain('- "small.ts" (new to the pull request)');
    // a file past the limit still counts toward a full review: its one line with the 4000 and the dropped one
    expect(scope.lines).toEqual({ reviewed: 1, since_review: 4002 });
    // a file that left the pull request comes first, where the limit cannot crowd its removed change out
    expect(scope.interdiff.startsWith('### "zgone.ts" (no longer in the pull request)\n')).toBe(true);
    expect(scope.interdiff).toContain("-+gone");
  });

  it("fetches the last reviewed head when the clone lacks it", async () => {
    const base = git("rev-parse", "HEAD");
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "a.ts": lines(40, { 3: "changed" }) }, "pr");
    const clone = await mkdtemp(join(tmpdir(), "leveret-scope-clone-"));
    try {
      git("switch", "-q", "main");
      execFileSync("git", ["clone", "-q", "--no-local", "--single-branch", "-b", "main", repo, clone]);
      execFileSync("git", ["-c", "user.email=t@example.invalid", "-c", "user.name=t", "commit", "-q", "--allow-empty", "-m", "head"], { cwd: clone });
      const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: clone, encoding: "utf8" }).trim();
      const fetched: string[] = [];
      const fetch = async (sha: string): Promise<void> => { fetched.push(sha); execFileSync("git", ["fetch", "-q", "origin", "pr"], { cwd: clone }); };
      const scope = await reviewScope(clone, base, head, await prChange(clone, base, head), { head: old }, fetch);
      expect(fetched).toEqual([old]);
      expect(scope).toMatchObject({ mode: "incremental", from: old, files: ["a.ts"] });
    } finally {
      await rm(clone, { recursive: true, force: true });
    }
  });
});

describe("scopeLifecycle", () => {
  const snapshot = (id: string, file: string, start = 7) =>
    findingSnapshot({ id, concernSource: "F1", rule: "rule", file, start, context: `${file}:${start}`, grade: "confirmed" });
  const scope = { schema: "leveret.review-scope/v1", mode: "incremental", from: "a", head: "b", files: ["b.ts"], interdiff: "x", reason: "" } as const;
  const outside = { finding: snapshot("F1", "a.ts"), state: "new" as const };
  const inside = { finding: snapshot("F2", "b.ts"), state: "new" as const };

  it("carries every prior finding an incremental review did not report again, in scope or not", () => {
    const result = scopeLifecycle(scope, [], [outside, inside]);
    expect(result.lifecycle).toEqual([]);
    expect(result.carried).toEqual([outside, inside]);
    expect(scopeLifecycle({ ...scope, mode: "full" }, [], [outside, inside]).carried).toEqual([]);
    expect(scopeLifecycle({ ...scope, mode: "full" }, [], [outside, inside]).lifecycle.map((item) => item.state)).toEqual(["resolved", "resolved"]);
  });

  it("never takes a finding in scope for a prior one in a file the review did not look at", () => {
    // same concern source and rule, so the same mechanism: only the file tells them apart
    const result = scopeLifecycle(scope, [snapshot("N1", "b.ts", 20)], [outside]);
    expect(result.lifecycle.map((item) => [item.finding.id, item.state])).toEqual([["N1", "new"]]);
    expect(result.carried).toEqual([outside]);
    // a finding the review reported outside its scope still meets its own prior there
    const caused = scopeLifecycle(scope, [snapshot("N2", "a.ts")], [outside]);
    expect(caused.lifecycle.map((item) => [item.finding.id, item.state])).toEqual([["N2", "persisting"]]);
    expect(caused.carried).toEqual([]);
  });

  it("carries a finding as resolved when the verifier resolved the thread opened at its line", () => {
    expect(scopeLifecycle(scope, [], [outside, inside], [{ path: "b.ts", line: 7 }]).carried)
      .toEqual([outside, { finding: inside.finding, state: "resolved" }]);
    // the thread moved with the code, or went outdated: the line it was opened at still names the finding
    for (const line of [9, null]) {
      expect(scopeLifecycle(scope, [], [outside, inside], [{ path: "b.ts", line, originalLine: 7 }]).carried)
        .toEqual([outside, { finding: inside.finding, state: "resolved" }]);
    }
    // a thread opened elsewhere that has moved onto the finding's old line is another finding's thread
    expect(scopeLifecycle(scope, [], [outside, inside], [{ path: "b.ts", line: 7, originalLine: 5 }]).carried).toEqual([outside, inside]);
  });
});

describe("lastReview: which earlier review narrows this one", () => {
  const onPr = (head: string) => async () => ({ head, review_id: 9, source: "marker" as const });

  it("a cache miss falls back to the bot's last review on the pull request, which scopes incrementally", async () => {
    const base = git("rev-parse", "HEAD");
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "a.ts": lines(40, { 3: "changed", 10: "changed", 20: "changed", 30: "changed" }) }, "pr");
    const head = await commit({ "b.ts": lines(40, { 5: "changed" }) }, "push");
    const basis = await lastReview({ full: false, cached: null, fromPullRequest: onPr(old) });
    expect(basis).toMatchObject({ last: { head: old }, source: "pull-request", review_id: 9 });
    // as the server scopes it: a push of under half the reviewed change stays incremental
    const change = await prChange(repo, base, head);
    const scope = majorChangeScope(await reviewScope(repo, base, head, change, basis.last, noFetch), change, base);
    expect(scope).toMatchObject({ mode: "incremental", from: old, files: ["b.ts"] });
  });

  it("a rebase onto a new base narrows to the PR's own change: nothing, or only the file it edited", async () => {
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "a.ts": lines(40, { 3: "changed" }) }, "pr");
    git("switch", "-q", "main");
    const base = await commit({ "c.ts": lines(40, { 30: "upstream" }) }, "upstream");
    git("switch", "-q", "pr");
    git("rebase", "-q", "main");
    const rebased = git("rev-parse", "HEAD");
    expect(() => git("merge-base", "--is-ancestor", old, rebased)).toThrow();
    const { last } = await lastReview({ full: false, cached: null, fromPullRequest: onPr(old) });
    const same = await reviewScope(repo, base, rebased, await prChange(repo, base, rebased), last, noFetch);
    expect(same).toMatchObject({ mode: "incremental", from: old, files: [] });
    expect(unchangedSinceReview(same)).toBe(true);
    const edited = await commit({ "b.ts": lines(40, { 9: "edited" }) }, "edit");
    expect(await reviewScope(repo, base, edited, await prChange(repo, base, edited), last, noFetch)).toMatchObject({ mode: "incremental", files: ["b.ts"] });
  });

  it("a cache hit wins, a full review asks for none, and nothing on record is none", async () => {
    const cached = { head: "c".repeat(40), findings: [] };
    let asked = 0;
    const counted = async () => { asked++; return null; };
    expect(await lastReview({ full: false, cached, fromPullRequest: counted })).toMatchObject({ last: cached, source: "cache" });
    expect(await lastReview({ full: true, cached, fromPullRequest: counted })).toMatchObject({ last: null, source: "full-review-requested" });
    expect(asked).toBe(0);
    expect(await lastReview({ full: false, cached: null, fromPullRequest: counted })).toMatchObject({ last: null, source: "none" });
    const failed = await lastReview({ full: false, cached: null, fromPullRequest: async () => { throw new Error("Bad Gateway"); } });
    expect(failed).toMatchObject({ last: null, source: "none" });
    expect(failed.reason).toContain("Bad Gateway");
  });

  it("gives up a hosted diff with a binary file, whose short blob ids cannot be compared with prChange's full ones", () => {
    const hosted = "diff --git a/assets/logo.png b/assets/logo.png\nindex 7e48a87d..dced6955 100644\nBinary files a/assets/logo.png and b/assets/logo.png differ\n";
    expect(changeFromDiff(hosted)).toBeNull();
  });

  it("an old head git cannot fetch (force-pushed away) is read from the hosting's diff, else the review is full", async () => {
    const base = git("rev-parse", "HEAD");
    git("switch", "-q", "-c", "pr");
    const old = await commit({ "a.ts": lines(40, { 3: "changed" }), "b.ts": lines(40, { 5: "changed" }) }, "pr");
    // GitHub's compare diff: plain `git diff`, short blob ids and hunk line numbers that prChange drops
    const hosted = `${git("diff", `${base}...${old}`)}\n`;
    const expected = await prChange(repo, base, old);
    expect(changeFromDiff(hosted)).toEqual(expected);
    git("reset", "-q", "--hard", base);
    const head = await commit({ "a.ts": lines(40, { 3: "changed" }), "b.ts": lines(40, { 5: "changed again" }) }, "force-pushed");
    git("reflog", "expire", "--expire=now", "--all");
    git("gc", "-q", "--prune=now");
    const change = await prChange(repo, base, head);
    const recovered = await reviewScope(repo, base, head, change, { head: old }, noFetch, async (sha) => sha === old ? changeFromDiff(hosted) : null);
    expect(recovered).toMatchObject({ mode: "incremental", from: old, files: ["b.ts"] });
    expect(await reviewScope(repo, base, head, change, { head: old }, noFetch, async () => null)).toMatchObject({ mode: "full" });
    expect(await reviewScope(repo, base, head, change, { head: old }, noFetch, async () => { throw new Error("406"); })).toMatchObject({ mode: "full" });
  });
});

describe("changeFromDiff", () => {
  it("names a renamed file by its new path, and gives up on a quoted one", async () => {
    const base = git("rev-parse", "HEAD");
    git("mv", "a.ts", "renamed.ts");
    const head = await commit({ "renamed.ts": lines(40, { 2: "edited" }) }, "rename");
    const hosted = `${git("diff", "-M", `${base}...${head}`)}\n`;
    expect(changeFromDiff(hosted)).toEqual(await prChange(repo, base, head));
    expect(changeFromDiff('diff --git "a/sp ace\\t.ts" "b/sp ace\\t.ts"\n--- x\n')).toBeNull();
    expect(changeFromDiff('diff --git a/x b/"y\\t"\nrename from x\nrename to "y\\t"\n')).toBeNull();
    expect(Object.keys(changeFromDiff("diff --git a/__proto__ b/__proto__\nnew file mode 100644\n")!)).toEqual(["__proto__"]);
    // an empty body (Octokit's answer to a body it failed to read) is no reviewed change
    expect(changeFromDiff("")).toBeNull();
  });
});
