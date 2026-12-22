import { App, Octokit } from "octokit";
import type { InlineComment } from "./render.js";
import { bare, isBot, OWN_MARKER, type PullReview } from "./incremental.js";
import { FULL_REVIEW_ACTION, isManualReview, REVIEW_COMMAND_ACTION, REVIEW_RETRY_ACTION, reviewJobFor, type Job } from "./webhook.js";

// Thin GitHub App client: everything interesting happens in render/webhook/runner;
// this file only moves bytes to the API.

export interface AppAuth {
  appId: string;
  privateKey: string;
}

type Limited = { method: string; url: string; request: { retryCount: number } };
type Log = { log: { warn(message: string): void } };
/** GitHub can create a resource and still answer with a secondary rate limit (seen on large reviews), so only reads
 * are retried after one; a retried write posts a duplicate. */
export const throttle = {
  onRateLimit: (_after: number, options: Limited, octokit?: Log) => {
    octokit?.log.warn(`Request quota exhausted for request ${options.method} ${options.url}`);
    return options.request.retryCount === 0;
  },
  onSecondaryRateLimit: (_after: number, options: Limited, octokit?: Log) => {
    octokit?.log.warn(`SecondaryRateLimit detected for request ${options.method} ${options.url}`);
    return options.method === "GET" && options.request.retryCount === 0;
  },
};
const ThrottledOctokit = Octokit.defaults({ throttle });

export function makeApp(auth: AppAuth): App {
  return new App({ appId: auth.appId, privateKey: auth.privateKey, Octokit: ThrottledOctokit });
}

export interface GitHubAccess {
  octokit(): Promise<Octokit>;
  botLogin(): Promise<string>;
  token(): Promise<string>;
  /** Local mode: the login is a person's account, so every body Leveret posts carries `OWN_MARKER`, the only way to tell it from that person's own. */
  person?: true;
  /** Local mode's draft publication: the review stays pending, for the person to edit and submit; nothing else is posted. */
  draft?: true;
}

export function appAccess(app: App, installationId: number): GitHubAccess {
  return {
    octokit: () => app.getInstallationOctokit(installationId),
    botLogin: async () => {
      const { data } = await app.octokit.request("GET /app");
      return `${(data as { slug: string }).slug}[bot]`;
    },
    token: () => app.octokit.rest.apps.createInstallationAccessToken({ installation_id: installationId }).then((response) => response.data.token),
  };
}

export function tokenAccess(token: string, login = "leveret-dev[bot]", as: Pick<GitHubAccess, "person" | "draft"> = {}): GitHubAccess {
  const octokit = new ThrottledOctokit({ auth: token });
  return { octokit: async () => octokit, botLogin: async () => login, token: async () => token, ...as };
}

/** A body as `access` posts it: marked as Leveret's when the login is a person's. */
const mark = (access: GitHubAccess, body: string): string => (access.person ? `${OWN_MARKER}\n${body}` : body);

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** One review submission: walkthrough as the review body, findings as inline
 * comments. Inline anchors can fail (file renamed since head, line outside the
 * diff); GitHub rejects the whole review then (422), so retry once without inline
 * comments rather than losing the walkthrough. Any other failure may still have
 * created the review (secondary rate limits do), so wait out the limit, look for
 * it, and post again only when it is not there. */
export async function postReview(
  access: GitHubAccess,
  repo: string,
  pr: number,
  headSha: string,
  walkthrough: (inlinePosted: boolean) => string,
  inline: InlineComment[],
  pause: (ms: number) => Promise<void> = sleep,
): Promise<{ id?: number; inline: boolean; inlineFailure?: unknown }> {
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  const base = {
    owner,
    repo: name,
    pull_number: pr,
    commit_id: headSha,
    // no event leaves the review pending: only its author sees it until they submit it
    ...(access.draft ? {} : { event: "COMMENT" as const }),
  };
  const body = (inlinePosted: boolean): string => mark(access, walkthrough(inlinePosted));
  const startedAt = Date.now();
  try {
    const response = await octokit.rest.pulls.createReview({
      ...base,
      body: body(true),
      comments: inline.map((c) => ({ path: c.path, line: c.line, side: "RIGHT" as const, ...(c.start_line ? { start_line: c.start_line, start_side: "RIGHT" as const } : {}), body: mark(access, c.body) })),
      request: { retries: 0 },
    });
    return { id: response.data.id, inline: true };
  } catch (inlineFailure) {
    const failure = inlineFailure as { status?: number; response?: { headers?: Record<string, string | undefined> } };
    if (failure.status !== 422) {
      const retryAfter = Number(failure.response?.headers?.["retry-after"]);
      await pause(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 10_000);
      const login = await access.botLogin();
      const reviews = await fetchReviews(access, repo, pr).catch(() => { throw inlineFailure; });
      // the same body from the last minute: an earlier review of this head says something else or is older
      const posted = body(true).trim();
      const created = reviews.find((r) => r.user?.login === login && r.commit_id === headSha
        // a pending review has no submission time: it is the one just made, as there can be only one
        && r.body?.trim() === posted && (access.draft ? r.state === "PENDING" : Date.parse(r.submitted_at ?? "") >= startedAt - 60_000));
      if (created) return { id: created.id, inline: true };
    }
    const response = await octokit.rest.pulls.createReview({ ...base, body: body(false), request: { retries: 0 } });
    return { id: response.data.id, inline: false, inlineFailure };
  }
}

export async function postComment(
  access: GitHubAccess,
  repo: string,
  issue: number,
  body: string,
): Promise<number> {
  // a draft publishes nothing but its pending review: no comment, so no id to edit later
  if (access.draft) return 0;
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  const r = await octokit.rest.issues.createComment({ owner, repo: name, issue_number: issue, body: mark(access, body) });
  return r.data.id;
}

export async function updateComment(
  access: GitHubAccess,
  repo: string,
  commentId: number,
  body: string,
): Promise<void> {
  if (access.draft) return;
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  await octokit.rest.issues.updateComment({ owner, repo: name, comment_id: commentId, body: mark(access, body) });
}

/** Whether `login` holds write, maintain or admin on the repository (GitHub reports maintain as `write`). */
export async function canWrite(access: GitHubAccess, repo: string, login: string): Promise<boolean> {
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  // not a collaborator (404): no access; any other failure throws, so a lookup that failed never reads as an answer
  const permission = await octokit.rest.repos.getCollaboratorPermissionLevel({ owner, repo: name, username: login })
    .then((response) => response.data.permission, (error: { status?: number }) => {
      if (error.status === 404) return "none";
      throw error;
    });
  return permission === "admin" || permission === "write";
}

type ThreadComment = { author?: { __typename?: string; login?: string } | null; body?: string } | null;
interface ThreadNodes {
  data?: { repository?: { pullRequest?: { reviewThreads?: { nodes?: {
    isResolved?: boolean;
    resolvedBy?: { login?: string } | null;
    comments?: { nodes?: ThreadComment[] };
    latest?: { nodes?: ThreadComment[] };
    replies?: { nodes?: ThreadComment[] };
  }[] } } } };
}

/** GitHub's diff of `base...head`: it still serves a head a force-push left unreachable, which `git fetch` refuses. */
export async function compareDiff(access: GitHubAccess, repo: string, base: string, head: string): Promise<string> {
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  const { data } = await octokit.rest.repos.compareCommitsWithBasehead({ owner, repo: name, basehead: `${base}...${head}`, mediaType: { format: "diff" } });
  return data as unknown as string;
}

/** Every review on the pull request, oldest first. */
export async function fetchReviews(access: GitHubAccess, repo: string, pr: number): Promise<PullReview[]> {
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  return octokit.paginate(octokit.rest.pulls.listReviews, { owner, repo: name, pull_number: pr, per_page: 100 });
}

/** Whether the account has a pending review on the pull request: GitHub allows one, so a draft review cannot be made. */
export async function pendingReview(access: GitHubAccess, repo: string, pr: number): Promise<boolean> {
  const login = (await access.botLogin()).toLowerCase();
  return (await fetchReviews(access, repo, pr)).some((review) => review.state === "PENDING" && review.user?.login?.toLowerCase() === login);
}

/** The bot's review threads on a PR, for incremental re-review, holding only the comments of bots and of people with
 * write access: anyone else's reply never reaches a prompt or decides a thread's state. */
export async function fetchReviewThreads(
  access: GitHubAccess,
  repo: string,
  pr: number,
  signal?: AbortSignal,
): Promise<unknown> {
  const threads = await queryReviewThreads(access, repo, pr, signal) as ThreadNodes;
  const nodes = threads.data?.repository?.pullRequest?.reviewThreads?.nodes ?? [];
  // Leveret's own posts stay whoever it posts as: a person's account without write access too
  const login = await access.botLogin();
  const own = (comment: ThreadComment): boolean => comment?.author?.__typename === "Bot" || isBot(comment, login);
  const people = new Set([
    ...nodes.flatMap((t) => [...(t.replies?.nodes ?? []), ...(t.latest?.nodes ?? [])])
      .filter((comment) => !own(comment)).map((comment) => comment?.author?.login ?? ""),
    ...nodes.map((t) => t.resolvedBy?.login ?? ""),
  ]);
  const writers = new Set((await Promise.all([...people].map(async (login) =>
    login && await canWrite(access, repo, login) ? [login] : []))).flat());
  const kept = (comment: ThreadComment) => own(comment) || writers.has(comment?.author?.login ?? "");
  for (const t of nodes) {
    // only a writer's "Resolve conversation" rejects a finding
    if (t.isResolved && !writers.has(t.resolvedBy?.login ?? "")) t.isResolved = false;
    if (t.replies?.nodes) t.replies.nodes = t.replies.nodes.filter(kept);
    // the latest comment decides whether the bot's verification still stands: an outsider's does not reopen it
    if (t.latest?.nodes && t.replies?.nodes) t.latest.nodes = t.latest.nodes.every(kept) ? t.latest.nodes : t.replies.nodes.slice(-1);
  }
  return threads;
}

/** Every review thread of the pull request, a page of 100 at a time. */
async function queryReviewThreads(access: GitHubAccess, repo: string, pr: number, signal?: AbortSignal): Promise<unknown> {
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  const nodes: unknown[] = [];
  const seen = new Set<string>();
  let after: string | null = null;
  do {
    signal?.throwIfAborted();
    const page: ThreadPage = await queryThreadPage(octokit, owner, name, pr, after);
    const threads = page.repository?.pullRequest?.reviewThreads;
    // an answer that cannot be all the threads fails the read, which the summary then states
    if (!threads?.nodes || typeof threads.pageInfo?.hasNextPage !== "boolean") throw new Error("GitHub returned no review threads for the pull request");
    nodes.push(...threads.nodes);
    after = threads.pageInfo?.hasNextPage ? threads.pageInfo.endCursor ?? "" : null;
    if (after !== null && (!after || seen.has(after))) throw new Error("GitHub's review threads did not page through");
    if (after) seen.add(after);
  } while (after);
  signal?.throwIfAborted();
  return { data: { repository: { pullRequest: { reviewThreads: { nodes } } } } };
}

type ThreadPage = { repository?: { pullRequest?: { reviewThreads?: { nodes?: unknown[]; pageInfo?: { hasNextPage?: boolean; endCursor?: string | null } } } } };

function queryThreadPage(octokit: Octokit, owner: string, name: string, pr: number, after: string | null): Promise<ThreadPage> {
  return octokit.graphql<ThreadPage>(
    `query($owner: String!, $name: String!, $pr: Int!, $after: String) {
      repository(owner: $owner, name: $name) {
        pullRequest(number: $pr) {
          reviewThreads(first: 100, after: $after) {
            pageInfo { hasNextPage endCursor }
            nodes {
              id
              isResolved
              resolvedBy { login }
              path
              line
              originalLine
              comments(first: 1) { nodes { databaseId author { __typename login } body diffHunk originalCommit { oid } } }
              latest: comments(last: 1) { nodes { author { __typename login } body } }
              replies: comments(last: 100) { nodes { author { __typename login } body } }
            }
          }
        }
      }
    }`,
    { owner, name, pr, after },
  );
}

export async function replyInThread(
  access: GitHubAccess,
  repo: string,
  pr: number,
  commentId: number,
  body: string,
): Promise<void> {
  if (access.draft) return;
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  await octokit.rest.pulls.createReplyForReviewComment({
    owner,
    repo: name,
    pull_number: pr,
    comment_id: commentId,
    body: mark(access, body),
  });
}

/** A file's text at a commit, or undefined when the commit has no such file. */
export async function fileAtCommit(access: GitHubAccess, repo: string, ref: string, path: string): Promise<string | undefined> {
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  try {
    const { data } = await octokit.rest.repos.getContent({ owner, repo: name, path, ref, mediaType: { format: "raw" } });
    return data as unknown as string;
  } catch (error) {
    if ((error as { status?: number }).status === 404) return undefined;
    throw error;
  }
}

/** An open PR is reviewed, and a merged one only when a person asks; one closed unmerged never is. */
const reviewable = (pr: { state: string; merged: boolean }, asked: boolean): boolean => pr.state === "open" || (asked && pr.merged);

/** Turn a `@<app> review` or `@<app> full review` comment into a review of the PR's current head, or null.
 * It must mention this App, and its author must hold write, maintain or admin on
 * the repository (GitHub reports maintain as `write`). The review job reacts to
 * the comment once the repository's settings let it run. */
export async function reviewForCommand(
  job: Extract<Job, { kind: "review-command" }>,
  access: GitHubAccess,
): Promise<Extract<Job, { kind: "review" }> | null> {
  if (job.mention.toLowerCase() !== bare(await access.botLogin()).toLowerCase()) return null;
  if (!await canWrite(access, job.repo, job.author)) return null;
  const octokit = await access.octokit();
  const [owner, name] = job.repo.split("/") as [string, string];
  const { data: pr } = await octokit.rest.pulls.get({ owner, repo: name, pull_number: job.pr });
  if (!reviewable(pr, true)) return null;
  return { ...reviewJobFor(pr, job.full ? FULL_REVIEW_ACTION : REVIEW_COMMAND_ACTION, "issue_comment", job.deliveryId, job.installationId), commentId: job.commentId, requestedBy: job.author };
}

/** An authenticated instance operator retries the current head of the same PR; with `as`, the same request moves
 * to the current head. */
export async function reviewForRetry(
  job: Extract<Job, { kind: "review" }>,
  access: GitHubAccess,
  // the action may depend on the head the pull request has: chosen from the same read the job is built from
  as?: Pick<Extract<Job, { kind: "review" }>, "event" | "deliveryId" | "commentId" | "requestedBy"> & { action: string | ((head: string) => string) },
): Promise<Extract<Job, { kind: "review" }> | null> {
  const [owner, repo] = job.repo.split("/") as [string, string];
  try {
    const client = await access.octokit();
    const { data: pr } = await client.rest.pulls.get({ owner, repo, pull_number: job.pr });
    const action = typeof as?.action === "function" ? as.action(pr.head.sha) : as?.action;
    const asked = !action || isManualReview(action);
    if (!reviewable(pr, asked) || pr.number !== job.pr || pr.base.repo.full_name.toLowerCase() !== job.repo.toLowerCase()) return null;
    // a retried full review is still one
    if (!as) return reviewJobFor(pr, job.action === FULL_REVIEW_ACTION ? FULL_REVIEW_ACTION : REVIEW_RETRY_ACTION, "operator", undefined, job.installationId);
    const { event, deliveryId, commentId, requestedBy } = as;
    return { ...reviewJobFor(pr, action!, event, deliveryId, job.installationId), ...(commentId ? { commentId } : {}), ...(requestedBy ? { requestedBy } : {}) };
  } catch (error) {
    const status = (error as { status?: number }).status;
    if (status === 401 || status === 404 || status === 410) return null;
    throw error;
  }
}

/** 👀 on the comment that asked for a review: it was taken. Needs Issues: write. */
export async function reactToComment(access: GitHubAccess, repo: string, commentId: number): Promise<void> {
  if (access.draft) return;
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  await octokit.rest.reactions.createForIssueComment({ owner, repo: name, comment_id: commentId, content: "eyes" });
}
