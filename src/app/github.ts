import { App, Octokit } from "octokit";
import type { InlineComment } from "./render.js";

// Thin GitHub App client: everything interesting happens in render/webhook/runner;
// this file only moves bytes to the API.

export interface AppAuth {
  appId: string;
  privateKey: string;
}

export function makeApp(auth: AppAuth): App {
  return new App({ appId: auth.appId, privateKey: auth.privateKey });
}

export interface GitHubAccess {
  octokit(): Promise<Octokit>;
  botLogin(): Promise<string>;
  token(): Promise<string>;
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

export function tokenAccess(token: string, login = "leveret-ai[bot]"): GitHubAccess {
  const octokit = new Octokit({ auth: token });
  return { octokit: async () => octokit, botLogin: async () => login, token: async () => token };
}

/** One review submission: walkthrough as the review body, findings as inline
 * comments. Inline anchors can fail (file renamed since head, line outside the
 * diff); GitHub rejects the whole review then, so retry once without inline
 * comments rather than losing the walkthrough. */
export async function postReview(
  access: GitHubAccess,
  repo: string,
  pr: number,
  headSha: string,
  walkthrough: string,
  inline: InlineComment[],
): Promise<{ id?: number; inline: boolean; inlineFailure?: unknown }> {
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  const base = {
    owner,
    repo: name,
    pull_number: pr,
    commit_id: headSha,
    event: "COMMENT" as const,
    body: walkthrough,
  };
  try {
    const response = await octokit.rest.pulls.createReview({
      ...base,
      comments: inline.map((c) => ({ path: c.path, line: c.line, side: "RIGHT" as const, body: c.body })),
    });
    return { id: response.data.id, inline: true };
  } catch (inlineFailure) {
    const response = await octokit.rest.pulls.createReview(base);
    return { id: response.data.id, inline: false, inlineFailure };
  }
}

export async function postComment(
  access: GitHubAccess,
  repo: string,
  issue: number,
  body: string,
): Promise<number> {
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  const r = await octokit.rest.issues.createComment({ owner, repo: name, issue_number: issue, body });
  return r.data.id;
}

export async function updateComment(
  access: GitHubAccess,
  repo: string,
  commentId: number,
  body: string,
): Promise<void> {
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  await octokit.rest.issues.updateComment({ owner, repo: name, comment_id: commentId, body });
}

const THREAD_COMMENTS = "comments(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { databaseId author { __typename login } body } }";
// anyone who can comment can reply: a flooded thread stops here; its newest state still comes from `latest`
const MAX_THREAD_COMMENT_PAGES = 5;
interface CommentPage { pageInfo?: { hasNextPage?: boolean; endCursor?: string | null }; nodes?: unknown[] }

/** The bot's review threads on a PR, every comment of each, for incremental re-review (#141). */
export async function fetchReviewThreads(
  access: GitHubAccess,
  repo: string,
  pr: number,
): Promise<unknown> {
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  const data = await octokit.graphql<{ repository?: { pullRequest?: { reviewThreads?: { nodes?: { id: string; comments?: CommentPage }[] } } } }>(
    `query($owner: String!, $name: String!, $pr: Int!, $after: String) {
      repository(owner: $owner, name: $name) {
        pullRequest(number: $pr) {
          reviewThreads(first: 100) {
            nodes {
              id
              isResolved
              path
              line
              originalLine
              ${THREAD_COMMENTS}
              latest: comments(last: 1) { nodes { author { __typename login } body } }
            }
          }
        }
      }
    }`,
    { owner, name, pr },
  );
  for (const thread of data.repository?.pullRequest?.reviewThreads?.nodes ?? []) {
    const comments = thread.comments;
    for (let pages = 1; comments?.pageInfo?.hasNextPage && pages < MAX_THREAD_COMMENT_PAGES; pages++) {
      const next = await octokit.graphql<{ node?: { comments?: CommentPage } }>(
        `query($id: ID!, $after: String) { node(id: $id) { ... on PullRequestReviewThread { ${THREAD_COMMENTS} } } }`,
        { id: thread.id, after: comments.pageInfo.endCursor },
      );
      comments.nodes = [...comments.nodes ?? [], ...next.node?.comments?.nodes ?? []];
      comments.pageInfo = next.node?.comments?.pageInfo;
    }
  }
  return { data };
}

export async function replyInThread(
  access: GitHubAccess,
  repo: string,
  pr: number,
  commentId: number,
  body: string,
): Promise<void> {
  const octokit = await access.octokit();
  const [owner, name] = repo.split("/") as [string, string];
  await octokit.rest.pulls.createReplyForReviewComment({
    owner,
    repo: name,
    pull_number: pr,
    comment_id: commentId,
    body,
  });
}
