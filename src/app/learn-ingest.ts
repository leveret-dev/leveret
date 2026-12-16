import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { runStreaming } from "../exec.js";
import { knownRule, type LearnInput, type LearnResult, type LearnRow, type LearnThread } from "../runner/learn.js";
import type { Counts } from "../runner/harness.js";
import { parseProfile } from "../profile.js";
import { routingOverlay, RUNNER_TIMEOUT_MS, runnerArgv, type LoadedConfig } from "./config.js";
import { fetchReviewThreads, fileAtCommit, type GitHubAccess } from "./github.js";
import { byPerson, unmark } from "./incremental.js";
import { InvalidLearning, type OperatorLearnings } from "./learnings.js";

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

/** A reply that says the finding was fixed, names the commit, and holds no word of a rule or an argument. */
const FIXED = /^\W*(?:(?:confirmed|agreed|valid|correct|good catch|accepted)\b[^\n]{0,40}?\b)?(?:fixed|addressed|done|resolved)\b/i;
const COMMIT = /\b[0-9a-f]{7,40}\b/;
const ARGUES = /\b(?:always|never|avoid|prefer|do not|don['’]?t|must|should|rule|convention|project|we|fine|leave|accept\w*|trade-?offs?|reject\w*|declin\w*|intentional\w*|intended|by design|on purpose|deliberate\w*|(?:though )?not (?:by|chang(?:ed|ing)|fix(?:ed|ing)|a (?:bug|defect|problem))|won['’]?t fix|partly|partially|second|the (?:rest|other))\b/i;
export const onlyConfirms = (bodies: readonly string[]): boolean => bodies.every((body) => FIXED.test(body) && COMMIT.test(body) && !ARGUES.test(body));

const CONTEXT_LINES = 40;
const around = (content: string, line: number): string => {
  const start = Math.max(0, line - 1 - CONTEXT_LINES);
  return cut(content.split("\n").slice(start, line + CONTEXT_LINES).map((text, index) => `${start + index + 1}: ${text}`).join("\n"), 8000);
};

/**
 * The pull request's threads that a bot started and people who may write to the repository replied in, but those
 * `judged` at their current replies; `fixed` counts those whose replies only confirm a fix.
 */
export async function collectThreads(access: GitHubAccess, repo: string, pr: number, judged: (source: string, version: string) => Promise<boolean> = async () => false): Promise<{ threads: CollectedThread[]; fixed: number }> {
  const res = await fetchReviewThreads(access, repo, pr) as { data: { repository: { pullRequest: { reviewThreads: { nodes: ThreadNode[] } } } } };
  const threads: CollectedThread[] = [];
  let fixed = 0;
  for (const node of res.data.repository.pullRequest.reviewThreads.nodes) {
    const first = node.comments?.nodes?.[0];
    // a conversation a person opened is no finding
    if (!first?.databaseId || byPerson(first)) continue;
    const people = (node.replies?.nodes ?? []).filter((comment) => comment !== null).filter(byPerson);
    if (!people.length) continue;
    if (onlyConfirms(people.map((comment) => comment.body ?? ""))) { fixed += 1; continue; }
    const source = `https://github.com/${repo}/pull/${pr}#discussion_r${first.databaseId}`;
    const version = sha256(JSON.stringify(people.map((comment) => [comment.author?.login, comment.body])));
    if (await judged(source, version)) continue;
    const line = node.originalLine ?? node.line ?? 1;
    const path = node.path ?? "";
    const commit = first.originalCommit?.oid;
    const content = commit && path ? await fileAtCommit(access, repo, commit, path).catch(() => undefined) : undefined;
    threads.push({
      source,
      author: people.at(-1)!.author?.login ?? "ghost",
      version,
      thread: {
        id: `T${first.databaseId}`,
        location: `${path}:${line}`,
        finding: cut(unmark(first.body ?? ""), 4000),
        diff_hunk: (first.diffHunk ?? "").slice(-3000),
        code: typeof content === "string" ? around(content, line) : null,
        // people only: another app's comment can quote anyone
        replies: people.map((comment) => cut(comment.body ?? "", 10_000)),
        ended: node.isResolved ? "resolved by a maintainer" : "open",
      },
    });
  }
  return { threads, fixed };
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

/** The learnings a repository has, as the learn agent reads them: those of `except`, which are judged again, left out. */
export const knownLearnings = (text: string, except: ReadonlySet<string>): string[] => text.split("\n").flatMap((line) => {
  if (!line.trim()) return [];
  // the versioned file may hold a line that is no JSON, such as a merge conflict's
  try {
    const { text: rule, scope, reason, source } = JSON.parse(line) as { text?: string; scope?: string[]; reason?: string; source?: string };
    if (source && except.has(source)) return [];
    return rule ? knownRule({ text: rule, scope }) : reason ?? [];
  } catch { return []; }
});

/**
 * Learns from every thread of the pull request not judged at its current replies yet: those just replied to, and any a
 * failed session left. Returns what happened to them, for the log; null when the repository turned Leveret off.
 */
export async function ingestReplies(options: {
  access: GitHubAccess; repo: string; pr: number; learnings: OperatorLearnings;
  extract(input: LearnInput): Promise<{ results: LearnResult[] }>;
}): Promise<{ fixed: number; judged: number; learned: number; failed: number } | null> {
  const { access, repo, pr, learnings } = options;
  // the default branch's own settings, as no pull request can change them
  if (parseProfile(await fileAtCommit(access, repo, "HEAD", ".leveret.yml") ?? "").review.enabled === false) return null;
  const { threads, fixed } = await collectThreads(access, repo, pr, (source, version) => learnings.judged(repo, source, version));
  const counts = { fixed, judged: threads.length, learned: 0, failed: 0 };
  if (!threads.length) return counts;
  const known = knownLearnings((await learnings.read(repo)).text, new Set(threads.map((thread) => thread.source)));
  const { results } = await options.extract({ known, threads: threads.map(({ thread }) => thread) });
  for (const item of threads) {
    const result = results.find(({ id }) => id === item.thread.id);
    // left unjudged: the pull request's next reply tries again. A custom runner's row may lack both fields
    if (!result || !("learning" in result)) { counts.failed += 1; continue; }
    try {
      await learnings.learn(repo, item.source, item.version, result.learning && toEntry(result.learning, item.author, new Date().toISOString()));
      if (result.learning) counts.learned += 1;
    } catch (error) {
      // no room for this rule: the other threads' results still count
      if (!(error instanceof InvalidLearning)) throw error;
      counts.failed += 1;
    }
  }
  return counts;
}

/**
 * Gathers the calls given for one key within `windowMs` into one `run`, with the last caller's context: a relayed
 * token lives an hour, and a window also waits for the key's previous run. Every caller waits for that run, so each
 * reply's job stays in the journal until its thread is judged.
 */
export function gathered<T>(windowMs: number, run: (context: T) => Promise<void>): (key: string, context: T) => Promise<void> {
  const open = new Map<string, { context: T; done: Promise<void> }>();
  // one run of a key at a time: an older one ending last would bring back what a later reply withdrew
  const last = new Map<string, Promise<void>>();
  return (key, context) => {
    const current = open.get(key);
    if (current) {
      current.context = context;
      return current.done;
    }
    const done = Promise.allSettled([setTimeout(windowMs), last.get(key)]).then(() => {
      const latest = open.get(key)!.context;
      open.delete(key);
      return run(latest);
    }).finally(() => { if (last.get(key) === done) last.delete(key); });
    last.set(key, done);
    open.set(key, { context, done });
    return done;
  };
}

export const toEntry = ({ text, summary, area, scope }: NonNullable<LearnRow["learning"]>, author: string, at: string) =>
  ({ kind: "convention" as const, text, summary, author, area, ...(scope.length ? { scope } : {}), created: at.slice(0, 10) });
