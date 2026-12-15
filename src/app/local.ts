import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import { run } from "../exec.js";
import { readSecretFile } from "../runner/pools.js";
import type { LocalConfig } from "./config.js";
import { tokenAccess, type GitHubAccess } from "./github.js";
import { isMarked } from "./incremental.js";
import { FULL_REVIEW_ACTION, REVIEW_COMMAND_ACTION, reviewJobFor, routeEvent, type Job, type PullRequest } from "./webhook.js";

// Local mode: no GitHub App and no webhooks. The server reads the configured repositories as one GitHub account (a
// person's own, or one set aside for Leveret) every poll interval, and turns what changed into the jobs a webhook
// would have delivered: a push, a review requested from the account, an `@<login> review` comment, a reply in a
// finding's thread. Reviews then run and publish exactly as the App's do, on that account's token.

/** What the poller remembers of one repository between reads, and across restarts. */
const repoStateSchema = z.object({
  /** The newest issue comment creation time seen: comments after it are new. */
  since: z.string(),
  /** The same for review comments: each list is read on its own, so each keeps its own cursor. */
  reviewSince: z.string().optional(),
  /** Each open pull request's head when last read; "" for a draft, which waits until it is ready. */
  heads: z.record(z.string(), z.string()),
  /** The head a review request from the account was last answered on, per pull request. */
  requested: z.record(z.string(), z.string()),
}).strict();
export type RepoState = z.infer<typeof repoStateSchema>;
const stateSchema = z.record(z.string(), repoStateSchema);

export interface ListedPull extends PullRequest {
  draft?: boolean;
  requested_reviewers?: ({ login?: string } | null)[] | null;
}

type Trigger = NonNullable<LocalConfig["repositories"][number]["trigger"]>;
const same = (a: string | undefined, b: string): boolean => a?.toLowerCase() === b.toLowerCase();

/**
 * The jobs one read of a repository's open pull requests makes. A repository read for the first time is only
 * recorded: its open pull requests were there before Leveret watched, as an App installed today does not review
 * yesterday's pushes. A pending review request is an ask, and is answered even then.
 */
export function pullJobs(repo: string, previous: RepoState | undefined, pulls: ListedPull[], login: string, trigger: Trigger, now: string): { jobs: Job[]; state: RepoState } {
  const jobs: Job[] = [];
  const heads: Record<string, string> = {};
  const requested: Record<string, string> = {};
  const open = new Set<string>();
  for (const pull of pulls) {
    const key = String(pull.number);
    open.add(key);
    heads[key] = pull.draft ? "" : pull.head.sha;
    let asked = false;
    if ((pull.requested_reviewers ?? []).some((reviewer) => same(reviewer?.login, login))) {
      // GitHub drops the request once the account reviews: a request still there on an answered head waits for a push
      asked = previous?.requested[key] !== pull.head.sha;
      if (asked) jobs.push({ ...reviewJobFor(pull, REVIEW_COMMAND_ACTION, "operator"), requestedBy: login });
      requested[key] = pull.head.sha;
    }
    // a head the request already reviews is not reviewed twice
    const before = previous?.heads[key];
    if (trigger === "auto" && previous && !pull.draft && !asked && before !== pull.head.sha) {
      jobs.push(reviewJobFor(pull, before ? "synchronize" : "opened", "pull_request"));
    }
  }
  // a pull request no longer open has closed: its pause, if any, goes
  for (const key of new Set([...Object.keys(previous?.heads ?? {}), ...Object.keys(previous?.requested ?? {})])) {
    if (!open.has(key)) jobs.push({ kind: "pull-request-closed", repo, pr: Number(key) });
  }
  return { jobs, state: { since: previous?.since ?? now, reviewSince: previous?.reviewSince ?? previous?.since ?? now, heads, requested } };
}

interface IssueComment { id: number; html_url: string; created_at: string; body?: string; user?: { login?: string; type?: string } | null }
interface ReviewComment { id: number; pull_request_url: string; created_at: string; body?: string; in_reply_to_id?: number; user?: { login?: string; type?: string } | null }

/**
 * The jobs a repository's comments since the last read make: a review command from an allowed login, and every
 * reply in a review thread (the learn feed, which keeps only writers'). What Leveret itself posted is never one.
 */
export function commentJobs(repo: string, cursors: { since: string; reviewSince: string }, issueComments: IssueComment[], reviewComments: ReviewComment[], commandsFrom: string[]): { jobs: Job[]; since: string; reviewSince: string } {
  const jobs: Job[] = [];
  const newest = { ...cursors };
  const fresh = (cursor: keyof typeof cursors, comment: { created_at: string; body?: string }): boolean => {
    // shortcut: GitHub times are whole seconds, so a comment made in the same second as the newest one read, after
    // that read, is missed; key on comment ids if that ever matters
    if (comment.created_at <= cursors[cursor]) return false;
    if (comment.created_at > newest[cursor]) newest[cursor] = comment.created_at;
    return !isMarked(comment.body);
  };
  for (const comment of issueComments) {
    const pr = /\/pull\/(\d+)#/.exec(comment.html_url)?.[1];
    if (!fresh("since", comment) || !pr || !commandsFrom.some((login) => same(comment.user?.login, login))) continue;
    const job = routeEvent("issue_comment", { action: "created", comment: { id: comment.id, body: comment.body, user: comment.user ?? undefined }, issue: { number: Number(pr), pull_request: {} }, repository: { full_name: repo } });
    if (job) jobs.push(job);
  }
  for (const comment of reviewComments) {
    const pr = /\/pulls\/(\d+)$/.exec(comment.pull_request_url)?.[1];
    if (!fresh("reviewSince", comment) || !pr) continue;
    // the learn feed reads only the pull request's number and repository
    const pull = { number: Number(pr), base: { repo: { full_name: repo } } } as PullRequest;
    const job = routeEvent("pull_request_review_comment", { action: "created", comment: { id: comment.id, body: comment.body, in_reply_to_id: comment.in_reply_to_id, user: comment.user ?? undefined }, pull_request: pull });
    if (job) jobs.push(job);
  }
  return { jobs, ...newest };
}

/** The token local mode reads and posts with: the configured variable or file, else the GitHub CLI's own login. */
export async function localToken(config: LocalConfig, env: NodeJS.ProcessEnv): Promise<string> {
  const source = config.token;
  if (source && "env" in source) {
    const token = env[source.env];
    if (!token) throw new Error(`local.token: ${source.env} is not set`);
    return token;
  }
  if (source) return readSecretFile(source.file);
  const result = await run("gh", ["auth", "token"], process.cwd(), { env, timeoutMs: 30_000 });
  const token = result.stdout.trim();
  if (result.code !== 0 || !token) throw new Error("local mode needs a GitHub token: set local.token, or log in with `gh auth login`");
  return token;
}

/** The account's access: its login is a person's, so what it posts is marked; a draft setting keeps reviews pending. */
export async function localAccess(config: LocalConfig, env: NodeJS.ProcessEnv): Promise<GitHubAccess> {
  const token = await localToken(config, env);
  const probe = tokenAccess(token);
  const { data } = await (await probe.octokit()).rest.users.getAuthenticated();
  return tokenAccess(token, data.login, { person: true, ...(config.publish === "draft" ? { draft: true as const } : {}) });
}

/** A review someone asked for directly (the local MCP tool): the pull request's current head, now. */
export async function requestedReview(access: GitHubAccess, repo: string, number: number, full: boolean): Promise<Extract<Job, { kind: "review" }>> {
  const [owner, name] = repo.split("/") as [string, string];
  const { data: pull } = await (await access.octokit()).rest.pulls.get({ owner, repo: name, pull_number: number });
  if (pull.state !== "open" && !pull.merged) throw new Error(`${repo}#${number} is closed without merging`);
  return { ...reviewJobFor(pull, full ? FULL_REVIEW_ACTION : REVIEW_COMMAND_ACTION, "operator"), requestedBy: await access.botLogin() };
}

/** A time as GitHub writes it, in whole seconds: comment times compare with it as strings. */
export const githubTime = (date: Date): string => date.toISOString().replace(/\.\d{3}Z$/, "Z");

async function loadState(path: string): Promise<Record<string, RepoState>> {
  try {
    return stateSchema.parse(JSON.parse(await readFile(path, "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw new Error(`${path}: ${String(error)}`);
  }
}

async function saveState(path: string, state: Record<string, RepoState>): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.tmp`, `${JSON.stringify(state)}\n`, { mode: 0o600 });
  await rename(`${path}.tmp`, path);
}

/** One read of one repository: its jobs accepted, then its state saved, so a crash in between reads it again. */
export async function pollRepository(access: GitHubAccess, config: LocalConfig, entry: LocalConfig["repositories"][number], state: Record<string, RepoState>, accept: (job: Job) => Promise<void>, now = githubTime(new Date())): Promise<void> {
  const octokit = await access.octokit();
  const login = await access.botLogin();
  const [owner, repo] = entry.repo.split("/") as [string, string];
  // shortcut: three full reads a repository each poll, no ETags; fine for tens of repositories at a minute, upgrade
  // to conditional requests when someone watches more
  const pulls = await octokit.paginate(octokit.rest.pulls.list, { owner, repo, state: "open", per_page: 100 }) as ListedPull[];
  const previous = state[entry.repo];
  const read = pullJobs(entry.repo, previous, pulls, login, entry.trigger ?? "auto", now);
  const cursors = { since: read.state.since, reviewSince: read.state.reviewSince ?? read.state.since };
  const [issueComments, reviewComments] = previous ? await Promise.all([
    octokit.paginate(octokit.rest.issues.listCommentsForRepo, { owner, repo, since: cursors.since, per_page: 100 }) as Promise<IssueComment[]>,
    octokit.paginate(octokit.rest.pulls.listReviewCommentsForRepo, { owner, repo, since: cursors.reviewSince, per_page: 100 }) as Promise<ReviewComment[]>,
  ]) : [[], []];
  const comments = commentJobs(entry.repo, cursors, issueComments, reviewComments, config.commandsFrom ?? [login]);
  for (const job of [...read.jobs, ...comments.jobs]) await accept(job);
  state[entry.repo] = { ...read.state, since: comments.since, reviewSince: comments.reviewSince };
}

/** Reads every configured repository each poll interval until stopped; `config` is read again at each poll. */
export function startPolling(options: {
  access: GitHubAccess;
  /** Read at the start of each poll: the file is re-read there, so an edit applies at the next poll. */
  config: () => Promise<LocalConfig>;
  intervalMs: () => number;
  statePath: string;
  accept: (job: Job) => Promise<void>;
  warn: (message: string, fields: Record<string, unknown>) => void;
}): () => void {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  const tick = async (): Promise<void> => {
    const state = await loadState(options.statePath);
    const config = await options.config();
    for (const entry of config.repositories) {
      if (stopped) return;
      try {
        await pollRepository(options.access, config, entry, state, options.accept);
        await saveState(options.statePath, state);
      } catch (error) {
        options.warn("local mode: reading a repository failed", { repo: entry.repo, err: error });
      }
    }
  };
  const loop = (): void => {
    tick().catch((error: unknown) => options.warn("local mode: poll failed", { err: error })).finally(() => {
      if (!stopped) timer = setTimeout(loop, options.intervalMs());
    });
  };
  loop();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
