import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { noAttributes } from "./change-evidence.js";
import { run } from "./exec.js";
import { reconcileFindings, type FindingLifecycle, type FindingSnapshot, type FindingState } from "./review-cache.js";

/**
 * The pull request's own change, per file: `git diff <base>...<head>` without hunk line numbers, blob ids or
 * similarity scores, so a rebase that leaves the change alone leaves this equal. The three context lines and the hunk
 * header's function context stay: they tell an edit moved elsewhere, in the same function or another, at the cost of
 * a review when the base changes lines next to the PR's edit (an extra review, never a missed one). Without line
 * numbers, two edits of the same text in the same function with identical context look alike: moving such an edit
 * between them reads as no change.
 */
export type PrChange = Record<string, string>;

export interface ReviewScope {
  schema: "leveret.review-scope/v1";
  /** `full`: the whole change. `incremental`: only `files`, the change since the last reviewed head. */
  mode: "full" | "incremental";
  from: string;
  head: string;
  /** The files under review: the whole change, or those whose own diff changed since the last review (dropped ones included). */
  files: string[];
  /** The last review's per-file diff against the current one, for every file that differs (incremental only). */
  interdiff: string;
  reason: string;
  /** A person asked for the whole change again (`@<app> full review`). */
  requested?: true;
  /** Changed lines of the reviewed change and of the change since (#104 section 2.3), when a review is on record. */
  lines?: { reviewed: number; since_review: number };
}

const GIT_TIMEOUT_MS = 5 * 60_000;
const MAX_INTERDIFF_BYTES = 256 * 1024;
// no copy detection: a copy's diff is taken against its source, which the base may change under an unchanged PR
const DIFF_FLAGS = ["-M", "--no-color", "--no-ext-diff", "--no-textconv"];

async function git(repo: string, args: string[]): Promise<string> {
  const result = await run("git", args, repo, { timeoutMs: GIT_TIMEOUT_MS, maxBuffer: 256 * 1024 * 1024, env: { ...process.env, GIT_ATTR_NOSYSTEM: "1" } });
  if (result.code !== 0 || result.truncated) throw new Error(`git ${args[0]} failed with exit ${result.code}${result.truncated ? " (output truncated)" : ""}`);
  return result.stdout;
}

export async function prChange(repo: string, base: string, head: string): Promise<PrChange> {
  const range = `${base}...${head}`;
  // the head's own `.gitattributes` (`-diff`, `binary`) must not hide its hunks from the interdiff (#167)
  const plain = noAttributes(head);
  const names = (await git(repo, [...plain, "diff", "--name-only", "-z", ...DIFF_FLAGS, range])).split("\0").filter(Boolean);
  const patch = await git(repo, [...plain, "diff", "-U3", "--full-index", ...DIFF_FLAGS, range]);
  const sections = diffSections(patch);
  if (sections.length !== names.length) throw new Error(`git diff listed ${names.length} files but printed ${sections.length} sections`);
  return Object.fromEntries(sections.map((section, index) => [names[index]!, normalizeSection(section)]));
}

/** git prints one `diff --git` section per file; a type change (file to symlink) prints two with the same header line. */
function diffSections(patch: string): string[] {
  const sections: string[] = [];
  for (const section of patch.split(/^(?=diff --git )/m).filter(Boolean)) {
    const previous = sections.at(-1);
    if (previous !== undefined && previous.slice(0, previous.indexOf("\n")) === section.slice(0, section.indexOf("\n"))) sections[sections.length - 1] = previous + section;
    else sections.push(section);
  }
  return sections;
}

function normalizeSection(section: string): string {
  // a binary file's blob ids are the only sign its content changed
  const binary = /^Binary files /m.test(section);
  return section.split("\n")
    .filter((line) => !/^(?:dis)?similarity index /.test(line) && (binary || !line.startsWith("index ")))
    .map((line) => line.startsWith("@@ ") ? `@@${line.replace(/^@@ [^@]* @@/, "")}` : line)
    .join("\n");
}

/**
 * The pull request's change as `prChange` gives it, read from a unified diff the hosting made (GitHub's compare diff),
 * for an old head git can no longer fetch; null when a file's name cannot be read from its section.
 */
// shortcut: a file whose own name is quoted (escaped) gives up the whole diff; parse git's C-quoting if such paths turn up
export function changeFromDiff(patch: string): PrChange | null {
  // an empty body is no diff of a reviewed change: Octokit gives one for a response body it failed to read
  if (!patch) return null;
  const change: [string, string][] = [];
  for (const section of diffSections(patch)) {
    const renamed = /^rename to (.+)$/m.exec(section)?.[1];
    // both sides name the same path unless renamed; a quoted path matches neither (a rename's quoted source is not read)
    const name = renamed ?? /^diff --git a\/(.+) b\/\1\n/.exec(section)?.[1];
    if (!name || name.startsWith("\"")) return null;
    // the hosting abbreviates blob ids, a binary file's only sign of change, so they never match prChange's full ones
    if (/^Binary files /m.test(section)) return null;
    change.push([name, normalizeSection(section)]);
  }
  // as prChange builds it: an assignment would drop a file named `__proto__`
  return Object.fromEntries(change);
}

async function commitReadable(repo: string, sha: string): Promise<boolean> {
  return (await run("git", ["cat-file", "-e", `${sha}^{commit}`], repo, { timeoutMs: GIT_TIMEOUT_MS })).code === 0;
}

/**
 * Per line of a diff, whether it is an added or removed line: one inside a hunk, so a file header (`--- a/x`) is
 * told from a removed `-- a/x` by where it sits, not by its text.
 */
const changeMask = (diff: string): boolean[] => {
  let hunk = false;
  return diff.split("\n").map((line) => {
    if (line.startsWith("@@")) hunk = true;
    else if (line.startsWith("diff --git ")) hunk = false;
    return hunk && /^[+-]/.test(line);
  });
};
const changedLines = (diff: string): number => changeMask(diff).filter(Boolean).length;

/** The interdiff, and how many of the pull request's changed lines it adds or drops (counted before truncation). */
async function interdiff(old: Map<string, string>, now: Map<string, string>, paths: string[]): Promise<{ text: string; lines: number }> {
  const dir = await mkdtemp(join(tmpdir(), "leveret-interdiff-"));
  try {
    let lines = 0;
    const parts: string[] = [];
    const omitted: string[] = [];
    let left = MAX_INTERDIFF_BYTES;
    for (const path of paths) {
      const status = now.has(path) ? (old.has(path) ? "changed" : "new to the pull request") : "no longer in the pull request";
      await writeFile(join(dir, "reviewed"), old.get(path) ?? "");
      await writeFile(join(dir, "current"), now.get(path) ?? "");
      const result = await run("git", ["diff", "--no-index", "--no-color", "--no-ext-diff", "reviewed", "current"], dir, { timeoutMs: GIT_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 });
      // exit 0 or 1 is a finished diff; -1 (signal, timeout, spawn failure) or a cut-off output is not
      if ((result.code !== 0 && result.code !== 1) || result.truncated) throw new Error(`git diff --no-index failed with exit ${result.code}${result.truncated ? " (output truncated)" : ""}`);
      // drop the diff --git, index, --- and +++ lines naming the two temp files
      const body = result.stdout.split("\n").slice(4).join("\n");
      // a line of the PR's diff added or dropped (`++x`, `-+x`), not its context or headers moving (`+ x`, `+@@`):
      // each interdiff line is looked up at its own line number in the side it comes from
      const reviewedMask = changeMask(old.get(path) ?? "");
      const currentMask = changeMask(now.get(path) ?? "");
      let r = 0;
      let c = 0;
      for (const line of body.split("\n")) {
        const at = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line);
        if (at) { r = Number(at[1]) - 1; c = Number(at[2]) - 1; }
        else if (line.startsWith("-")) { if (reviewedMask[r++]) lines++; }
        else if (line.startsWith("+")) { if (currentMask[c++]) lines++; }
        else if (line.startsWith(" ")) { r++; c++; }
      }
      // past the budget, each remaining file is still counted and named, so none drops out of the review unseen
      if (left === 0) { omitted.push(`- ${JSON.stringify(path)} (${status})`); continue; }
      // a path is checkout content: quoted, it cannot add lines to the prompt
      const part = `### ${JSON.stringify(path)} (${status})\n${body}`;
      const bytes = Buffer.byteLength(part);
      if (bytes > left) {
        parts.push(`${Buffer.from(part).subarray(0, left).toString("utf8")}\n(interdiff truncated at ${MAX_INTERDIFF_BYTES} bytes)`);
        left = 0;
        continue;
      }
      parts.push(part);
      left -= bytes;
    }
    if (omitted.length > 0) {
      parts.push([
        "### Files past the interdiff size limit",
        "Their interdiff is left out. Review their current changes in the current diff; a file no longer in the pull request has no change left in it to review.",
        ...omitted,
      ].join("\n"));
    }
    return { text: parts.join("\n"), lines };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * What this review covers. A pull request never reviewed gets its whole change; a reviewed one gets only the files
 * whose own diff changed since the last reviewed head, compared rebase-proof. The last review's change comes from
 * the cache, or else from its head commit, fetched with `fetch` when the clone lacks it.
 */
export async function reviewScope(
  repo: string,
  base: string,
  head: string,
  change: PrChange,
  last: { head: string; change?: PrChange } | null,
  fetch: (sha: string) => Promise<void>,
  /** the change at an old head git cannot fetch, from elsewhere (the hosting's API); null when it cannot be read */
  recover: (sha: string) => Promise<PrChange | null> = async () => null,
): Promise<ReviewScope> {
  const now = new Map(Object.entries(change));
  const full = (reason: string): ReviewScope => ({ schema: "leveret.review-scope/v1", mode: "full", from: base, head, files: [...now.keys()].sort(), interdiff: "", reason });
  if (!last) return full("no earlier completed review on record");
  let reviewed = last.change;
  if (!reviewed) {
    if (!await commitReadable(repo, last.head)) await fetch(last.head).catch(() => {});
    if (await commitReadable(repo, last.head)) reviewed = await prChange(repo, base, last.head);
    else reviewed = await recover(last.head).catch(() => null) ?? undefined;
  }
  if (!reviewed) return full(`the last reviewed head ${last.head} is no longer available`);
  const old = new Map(Object.entries(reviewed));
  const differing = [...new Set([...old.keys(), ...now.keys()])].filter((path) => old.get(path) !== now.get(path)).sort();
  // a file that left the pull request has no current diff to read its removed change from, so it goes first
  const since = await interdiff(old, now, [...differing.filter((path) => !now.has(path)), ...differing.filter((path) => now.has(path))]);
  const lines = { reviewed: [...old.values()].reduce((sum, diff) => sum + changedLines(diff), 0), since_review: since.lines };
  return {
    schema: "leveret.review-scope/v1",
    mode: "incremental",
    from: last.head,
    head,
    files: differing,
    interdiff: since.text,
    reason: differing.length === 0 ? "the pull request's own change is unchanged since the last review" : "changes since the last review",
    lines,
  };
}

/**
 * The earlier completed review this one narrows to: the cache's record; without one, the head of this App's last
 * completed review on the pull request (`reviewScope` compares the change at that head with the current one, so a
 * rebase narrows as well as a push); none when a person asked for a full review or nothing is on record.
 */
export async function lastReview(
  { full, cached, fromPullRequest }: { full: boolean; cached: { head: string; change?: PrChange } | null; fromPullRequest: () => Promise<{ head: string; review_id: number; source: string } | null> },
): Promise<{ last: { head: string; change?: PrChange } | null; source: "cache" | "pull-request" | "none" | "full-review-requested"; reason: string; review_id?: number }> {
  if (full) return { last: null, source: "full-review-requested", reason: "a full re-review was requested" };
  if (cached) return { last: cached, source: "cache", reason: "the cache's last completed review" };
  let found: Awaited<ReturnType<typeof fromPullRequest>>;
  try {
    found = await fromPullRequest();
  } catch (error) {
    return { last: null, source: "none", reason: `the pull request's reviews could not be read: ${String(error)}` };
  }
  if (!found) return { last: null, source: "none", reason: "no earlier completed review on record" };
  return { last: { head: found.head }, source: "pull-request", reason: `the App's review ${found.review_id} on the pull request (${found.source})`, review_id: found.review_id };
}

/** The change since the last review is more than half of the reviewed one. */
// shortcut: changed lines only, not files or lenses; the scope records both counts so later runs can measure it
export const majorChange = (lines: ReviewScope["lines"]): boolean => lines !== undefined && lines.since_review > lines.reviewed / 2;

/**
 * The whole change again when the change since the last review is more than half of the reviewed one (#104 section
 * 2.3, the review round's "full round after a major change"); else the incremental scope as it is.
 */
export function majorChangeScope(scope: ReviewScope, change: PrChange, base: string): ReviewScope {
  if (scope.mode !== "incremental" || !scope.lines || !majorChange(scope.lines)) return scope;
  return {
    schema: "leveret.review-scope/v1", mode: "full", from: base, head: scope.head, files: Object.keys(change).sort(), interdiff: "",
    reason: `the change since the last review (${scope.lines.since_review} changed lines) is more than half of the reviewed change (${scope.lines.reviewed})`,
    lines: scope.lines,
  };
}

/** A push that leaves the pull request's own change as it was reviewed: there is nothing new for the model. */
export function unchangedSinceReview(scope: ReviewScope): boolean {
  return scope.mode === "incremental" && scope.interdiff === "";
}

/**
 * The finding lifecycle of a review against the last one. An incremental review looks only at what changed, so a prior
 * finding it did not report again is not resolved by that alone: it is left out of this review's lifecycle and carried
 * over to the next one as it was, unless the verifier resolved the review thread at its location (`resolved`), which
 * carries it as resolved. A thread matches at the line it was opened at, where the finding was reported, whatever line
 * the code has moved to since. Only prior findings in a file this review looked at (in scope, or holding one of its
 * findings) are reconciled, so a finding elsewhere is never taken for one of them.
 */
export function scopeLifecycle(
  scope: ReviewScope,
  current: FindingSnapshot[],
  previous: Array<{ finding: FindingSnapshot; state: FindingState }> = [],
  resolved: Array<{ path: string; line: number | null; originalLine?: number | null }> = [],
): { lifecycle: FindingLifecycle[]; carried: Array<{ finding: FindingSnapshot; state: FindingState }> } {
  if (scope.mode === "full") return { lifecycle: reconcileFindings(current, previous), carried: [] };
  const looked = new Set([...scope.files, ...current.map((finding) => finding.file)]);
  const lifecycle = reconcileFindings(current, previous.filter((prior) => looked.has(prior.finding.file)));
  const unreported = (item: FindingLifecycle): boolean => item.state === "resolved";
  const threadResolved = (finding: FindingSnapshot): boolean => resolved.some((thread) =>
    thread.path === finding.file && (thread.originalLine ?? thread.line) === finding.range.start);
  const unreportedFindings = new Set(lifecycle.filter(unreported).map((item) => item.finding));
  return {
    lifecycle: lifecycle.filter((item) => !unreported(item)),
    carried: previous.filter((prior) => unreportedFindings.has(prior.finding) || !looked.has(prior.finding.file))
      .map((prior) => threadResolved(prior.finding) ? { finding: prior.finding, state: "resolved" as const } : prior),
  };
}

/** The discovery prompt's scope section for an incremental review (the runner reads the scope from `LEVERET_SCOPE`). */
export function incrementalScopeText(scope: ReviewScope): string {
  return [
    "\n## Incremental review scope (host-owned)\n",
    `This pull request was already reviewed at ${scope.from}. Review only what changed since then: the files listed`,
    "below, and in them the changes the interdiff shows. The rest of the pull request is context you may read, not",
    "scope: report nothing in it unless the new changes cause it. The interdiff compares the pull request's own diff",
    "(`git diff`, without line numbers) at the last reviewed head (`reviewed`) with its diff now (`current`).\n",
    JSON.stringify({ from: scope.from, head: scope.head, files: scope.files }, null, 1),
    "\n### Interdiff\n",
    scope.interdiff,
  ].join("\n");
}
