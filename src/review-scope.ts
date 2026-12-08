import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run } from "./exec.js";

/**
 * The pull request's own change, per file: `git diff -U0 <base>...<head>` without hunk line numbers or blob ids,
 * so a rebase that leaves the change alone leaves this equal, and a base change near the PR's lines does not show.
 */
export type PrChange = Record<string, string>;

export interface ReviewScope {
  schema: "leveret.review-scope/v1";
  /** `full`: the whole change. `incremental`: only `files`, the change since the last reviewed head. */
  mode: "full" | "incremental";
  from: string;
  head: string;
  /** Files of the current change whose own diff differs from the last review's (incremental only). */
  files: string[];
  /** The last review's per-file diff against the current one, for every file that differs. */
  interdiff: string;
  reason: string;
}

const GIT_TIMEOUT_MS = 5 * 60_000;
const MAX_INTERDIFF_BYTES = 256 * 1024;
const DIFF_FLAGS = ["-M", "-C", "--find-copies-harder", "--no-color", "--no-ext-diff", "--no-textconv"];

async function git(repo: string, args: string[]): Promise<string> {
  const result = await run("git", args, repo, { timeoutMs: GIT_TIMEOUT_MS, maxBuffer: 256 * 1024 * 1024 });
  if (result.code !== 0 || result.truncated) throw new Error(`git ${args[0]} failed with exit ${result.code}${result.truncated ? " (output truncated)" : ""}`);
  return result.stdout;
}

export async function prChange(repo: string, base: string, head: string): Promise<PrChange> {
  const range = `${base}...${head}`;
  const names = (await git(repo, ["diff", "--name-only", "-z", ...DIFF_FLAGS, range])).split("\0").filter(Boolean);
  const patch = await git(repo, ["diff", "-U0", "--full-index", ...DIFF_FLAGS, range]);
  // git prints one `diff --git` section per file pair, in the order --name-only lists them
  const sections = patch.split(/^(?=diff --git )/m).filter(Boolean);
  if (sections.length !== names.length) throw new Error(`git diff listed ${names.length} files but printed ${sections.length} sections`);
  const change: PrChange = {};
  sections.forEach((section, index) => {
    const binary = /^Binary files /m.test(section);
    change[names[index]!] = section.split("\n")
      .filter((line) => binary || !line.startsWith("index "))
      .map((line) => line.startsWith("@@ ") ? "@@" : line)
      .join("\n");
  });
  return change;
}

async function commitReadable(repo: string, sha: string): Promise<boolean> {
  return (await run("git", ["cat-file", "-e", `${sha}^{commit}`], repo, { timeoutMs: GIT_TIMEOUT_MS })).code === 0;
}

async function interdiff(old: PrChange, now: PrChange, paths: string[]): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "leveret-interdiff-"));
  try {
    const parts: string[] = [];
    let bytes = 0;
    for (const path of paths) {
      await writeFile(join(dir, "reviewed"), old[path] ?? "");
      await writeFile(join(dir, "current"), now[path] ?? "");
      const result = await run("git", ["diff", "--no-index", "--no-color", "--no-ext-diff", "reviewed", "current"], dir, { timeoutMs: GIT_TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024 });
      if (result.code > 1) throw new Error(`git diff --no-index failed with exit ${result.code}`);
      const status = path in now ? (path in old ? "changed" : "new to the pull request") : "no longer in the pull request";
      const body = result.stdout.split("\n").slice(4).join("\n");
      const part = `### ${path} (${status})\n${body}`;
      if (bytes + Buffer.byteLength(part) > MAX_INTERDIFF_BYTES) {
        parts.push(`(interdiff truncated at ${MAX_INTERDIFF_BYTES} bytes; read the remaining files' current diffs)`);
        break;
      }
      parts.push(part);
      bytes += Buffer.byteLength(part);
    }
    return parts.join("\n");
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
): Promise<ReviewScope> {
  const full = (reason: string): ReviewScope => ({ schema: "leveret.review-scope/v1", mode: "full", from: base, head, files: [], interdiff: "", reason });
  if (!last) return full("first review of this pull request");
  let old = last.change;
  if (!old) {
    if (!await commitReadable(repo, last.head)) await fetch(last.head).catch(() => {});
    if (await commitReadable(repo, last.head)) old = await prChange(repo, base, last.head);
  }
  if (!old) return full(`the last reviewed head ${last.head} is no longer available`);
  const differing = [...new Set([...Object.keys(old), ...Object.keys(change)])].filter((path) => old[path] !== change[path]).sort();
  return {
    schema: "leveret.review-scope/v1",
    mode: "incremental",
    from: last.head,
    head,
    files: differing.filter((path) => path in change),
    interdiff: await interdiff(old, change, differing),
    reason: differing.length === 0 ? "the pull request's own change is unchanged since the last review" : "changes since the last review",
  };
}

/** The discovery prompt's scope section for an incremental review (the runner reads the scope from `LEVERET_SCOPE`). */
export function incrementalScopeText(scope: ReviewScope): string {
  return [
    "\n## Incremental review scope (host-owned)\n",
    `This pull request was already reviewed at ${scope.from}. Review only what changed since then: the files listed`,
    "below, and in them the changes the interdiff shows. The rest of the pull request is context you may read, not",
    "scope: report nothing in it unless the new changes cause it. The interdiff compares the pull request's own diff",
    "(`git diff -U0`, without line numbers) at the last reviewed head (`reviewed`) with its diff now (`current`).\n",
    JSON.stringify({ from: scope.from, head: scope.head, files: scope.files }, null, 1),
    "\n### Interdiff\n",
    scope.interdiff,
  ].join("\n");
}

/** An incremental review publishes an in-diff finding only in a file whose change it reviewed. */
export function inReviewScope(scope: ReviewScope, item: { file: string; scope?: "in-diff" | "out-of-diff" }): boolean {
  return scope.mode === "full" || item.scope === "out-of-diff" || scope.files.includes(item.file);
}
