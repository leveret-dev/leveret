import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { runStreaming } from "../exec.js";
import type { LearnInput, LearnResult, LearnThread } from "../runner/learn.js";
import type { Counts } from "../runner/harness.js";
import { routingOverlay, RUNNER_TIMEOUT_MS, runnerArgv, type LoadedConfig } from "./config.js";
import { fetchReviewThreads, fileAtCommit, type GitHubAccess } from "./github.js";
import { byPerson, unmark } from "./incremental.js";
import type { OperatorLearnings } from "./learnings.js";

/**
 * From the replies people with write access post on findings to the repository's learnings (#196). A thread is the
 * unit: GitHub gives the finding, the code and every reply again, and the runner's learn agent returns the rule the
 * replies imply, or none.
 */

interface Posted { author?: { __typename?: string; login?: string } | null; body?: string }
interface ThreadNode {
  isResolved?: boolean;
  path?: string | null;
  line?: number | null;
  originalLine?: number | null;
  comments?: { nodes?: ({ databaseId?: number; diffHunk?: string; originalCommit?: { oid?: string } | null } & Posted | null)[] };
  replies?: { nodes?: (Posted | null)[] };
}

/** A thread ready for the learn agent, with what its learning is recorded under. */
export interface CollectedThread {
  repo: string;
  commentId: number;
  /** The thread's own URL: what its learning names as its source. */
  source: string;
  /** Who replied last: the learning's author. */
  author: string;
  /** Changes with every reply, so each is judged once. */
  version: string;
  thread: LearnThread;
}

const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex");
const cut = (value: string, limit: number): string => (value.length > limit ? `${value.slice(0, limit)} [cut]` : value);

/** A reply that says the finding was fixed, names the commit, and argues about nothing. */
const FIXED = /^\W*(?:(?:confirmed|agreed|valid|correct|good catch|accepted)\b[^\n]{0,40}?\b)?(?:fixed|addressed|done|resolved)\b/i;
const COMMIT = /\b[0-9a-f]{7,40}\b/;
const ARGUES = /\b(?:reject\w*|declin\w*|intentional\w*|intended|by design|on purpose|deliberate\w*|not (?:changed|fixed|a (?:bug|defect|problem))|won['’]?t fix|convention|accepted (?:risk|trade-?off)|partly|partially|second|the (?:rest|other))\b/i;
export const onlyConfirms = (bodies: readonly string[]): boolean => bodies.every((body) => FIXED.test(body) && COMMIT.test(body) && !ARGUES.test(body));

const CONTEXT_LINES = 40;
const around = (content: string, line: number): string => {
  const start = Math.max(0, line - 1 - CONTEXT_LINES);
  return cut(content.split("\n").slice(start, line + CONTEXT_LINES).map((text, index) => `${start + index + 1}: ${text}`).join("\n"), 8000);
};

/**
 * The pull request's threads that `commentIds` open and a bot started, with the replies of people who may write to the
 * repository; `fixed` counts those whose replies only confirm a fix.
 */
export async function collectThreads(access: GitHubAccess, repo: string, pr: number, commentIds: ReadonlySet<number>): Promise<{ threads: CollectedThread[]; fixed: number; unanswered: number }> {
  const res = await fetchReviewThreads(access, repo, pr) as { data: { repository: { pullRequest: { reviewThreads: { nodes: ThreadNode[] } } } } };
  const threads: CollectedThread[] = [];
  let fixed = 0;
  let unanswered = 0;
  for (const node of res.data.repository.pullRequest.reviewThreads.nodes) {
    const first = node.comments?.nodes?.[0];
    if (!first?.databaseId || !commentIds.has(first.databaseId)) continue;
    const comments = (node.replies?.nodes ?? []).filter((comment) => comment !== null);
    const people = comments.filter(byPerson);
    // a conversation a person opened is no finding; one nobody with write access answered teaches nothing
    if (byPerson(first) || !people.length) { unanswered += 1; continue; }
    if (onlyConfirms(people.map((comment) => comment.body ?? ""))) { fixed += 1; continue; }
    const line = node.originalLine ?? node.line ?? 1;
    const path = node.path ?? "";
    const commit = first.originalCommit?.oid;
    const content = commit && path ? await fileAtCommit(access, repo, commit, path).catch(() => undefined) : undefined;
    // the finding itself is among the comments of a thread of at most 100
    const replies = comments.filter((comment) => comment.body !== first.body || byPerson(comment)).slice(-20);
    threads.push({
      repo,
      commentId: first.databaseId,
      source: `https://github.com/${repo}/pull/${pr}#discussion_r${first.databaseId}`,
      author: people.at(-1)!.author?.login ?? "ghost",
      version: sha256(JSON.stringify(people.map((comment) => [comment.author?.login, comment.body]))),
      thread: {
        id: `T${first.databaseId}`,
        location: `${path}:${line}`,
        finding: cut(unmark(first.body ?? ""), 4000),
        diff_hunk: (first.diffHunk ?? "").slice(-3000),
        code: typeof content === "string" ? around(content, line) : null,
        replies: replies.map((comment) => ({ from: byPerson(comment) ? "maintainer" : "review bot", body: cut(unmark(comment.body ?? ""), 3000) })),
        ended: node.isResolved ? "resolved by a maintainer" : "open",
      },
    });
  }
  return { threads, fixed, unanswered };
}

/** Runs the learn agent on the threads, through the same runner, routes and account limits as a review. */
export async function extractLearnings(input: LearnInput, config: LoadedConfig, processEnv: NodeJS.ProcessEnv, dataDir: string): Promise<{ results: LearnResult[]; usage: Counts }> {
  const env = { ...processEnv, ...config.env };
  if (!env.LEVERET_RUNNER) throw new Error("no runner is configured (runner.command or LEVERET_RUNNER)");
  const work = await mkdtemp(join(tmpdir(), "leveret-learn-"));
  try {
    const path = join(work, "threads.json");
    await writeFile(path, JSON.stringify(input), { mode: 0o600 });
    const runnerEnv: NodeJS.ProcessEnv = { ...env, ...await routingOverlay(config, work), LEVERET_POOL_STATE: join(dataDir, "pool-state.json"), LEVERET_LEARN_INPUT: path };
    delete runnerEnv.LEVERET_DASHBOARD_TOKEN;
    delete runnerEnv.LEVERET_METRICS_TOKEN;
    const [cmd, ...args] = runnerArgv(env.LEVERET_RUNNER, config) as [string, ...string[]];
    const result = await runStreaming(cmd, args, work, { maxBuffer: 64 * 1024 * 1024, timeoutMs: Number(env.LEVERET_RUNNER_TIMEOUT_MS ?? RUNNER_TIMEOUT_MS), env: runnerEnv });
    // without its stderr, which may quote the threads: the App's log holds no raw content
    if (result.code !== 0) throw new Error(`runner failed with exit ${result.code}${result.signal ? ` (${result.signal})` : ""}`);
    return JSON.parse(result.stdout) as { results: LearnResult[]; usage: Counts };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** The replies each thread was last judged at, one file a thread: a restart, or a blue/green peer, judges none again. */
export class JudgedThreads {
  constructor(private readonly root: string) {}

  private file({ repo, commentId }: CollectedThread): string {
    return join(this.root, `${sha256(repo.toLowerCase())}-${commentId}`);
  }

  async has(thread: CollectedThread): Promise<boolean> {
    return await readFile(this.file(thread), "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    }) === thread.version;
  }

  async add(thread: CollectedThread): Promise<void> {
    await mkdir(this.root, { recursive: true, mode: 0o700 });
    await writeFile(this.file(thread), thread.version, { mode: 0o600 });
  }
}

/** The learnings a repository has, as the learn agent reads them: those of `except`, which are judged again, left out. */
export const knownLearnings = (text: string, except: ReadonlySet<string> = new Set()): string[] => text.split("\n").flatMap((line) => {
  if (!line.trim()) return [];
  const { text: rule, reason, source } = JSON.parse(line) as { text?: string; reason?: string; source?: string };
  return source && except.has(source) ? [] : rule ?? reason ?? [];
});

/** Learns from the threads of one pull request that got replies; returns what happened to them, for the log. */
export async function ingestReplies(options: {
  access: GitHubAccess; repo: string; pr: number; commentIds: ReadonlySet<number>;
  learnings: OperatorLearnings; judged: JudgedThreads;
  extract(input: LearnInput): Promise<{ results: LearnResult[] }>;
}): Promise<{ threads: number; fixed: number; judged: number; learned: number; failed: number }> {
  const { access, repo, pr, commentIds, learnings, judged } = options;
  const { threads, fixed } = await collectThreads(access, repo, pr, commentIds);
  const fresh: CollectedThread[] = [];
  for (const thread of threads) if (!await judged.has(thread)) fresh.push(thread);
  const counts = { threads: commentIds.size, fixed, judged: fresh.length, learned: 0, failed: 0 };
  if (!fresh.length) return counts;
  const known = knownLearnings((await learnings.read(repo)).text, new Set(fresh.map((thread) => thread.source)));
  const { results } = await options.extract({ known, threads: fresh.map(({ thread }) => thread) });
  for (const item of fresh) {
    const result = results.find(({ id }) => id === item.thread.id);
    // left unjudged: the thread's next reply tries again
    if (!result || "error" in result) { counts.failed += 1; continue; }
    await learnings.learn(repo, item.source, result.learning && toEntry(result.learning, item.author, new Date().toISOString()));
    await judged.add(item);
    if (result.learning) counts.learned += 1;
  }
  return counts;
}

/**
 * Gathers the comment ids given for one key within `windowMs` into one `run`, with the first caller's context. Every
 * caller waits for that run, so each reply's job stays in the journal until its thread is judged.
 */
export function gathered<T>(windowMs: number, run: (context: T, ids: ReadonlySet<number>) => Promise<void>): (key: string, context: T, id: number) => Promise<void> {
  const open = new Map<string, { ids: Set<number>; done: Promise<void> }>();
  return (key, context, id) => {
    const current = open.get(key);
    if (current) {
      current.ids.add(id);
      return current.done;
    }
    const ids = new Set([id]);
    const done = setTimeout(windowMs).then(() => {
      open.delete(key);
      return run(context, ids);
    });
    open.set(key, { ids, done });
    return done;
  };
}

export const toEntry = ({ text, scope }: { text: string; scope: string[] }, author: string, at: string) =>
  ({ kind: "convention" as const, text, author, ...(scope.length ? { scope } : {}), created: at.slice(0, 10) });
