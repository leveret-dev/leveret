import type { Discussion } from "../runner/discussion.js";
import { canWrite, fetchReviewThreads, type GitHubAccess } from "./github.js";
import { REVIEW_COMMAND } from "./webhook.js";

/** Every truth and gate session carries the decisions: at most what the description itself may take (`work-item.ts`). */
export const DECISIONS_MAX_BYTES = 64 * 1024;
/** Every session carries the issues in its brief: about what the brief's patch may take (`BRIEF_PATCH_MAX_BYTES`). */
export const ISSUES_MAX_BYTES = 32 * 1024;
/** Each number costs up to three requests and the description's author chooses them; the rest is listed as not read. */
const MAX_NAMED = 20;
const MAX_ABOUT = 400;

type Source = Discussion["sources"][number];
type Issue = Discussion["issues"][number];
interface Thread {
  id: string;
  path: string | null;
  line: number | null;
  originalLine?: number | null;
  comments?: { nodes?: { author?: { __typename?: string } | null; body?: string }[] };
  replies?: { nodes?: ({ author?: { __typename?: string; login?: string } | null; body?: string; createdAt?: string } | null)[] };
}

/** The numbers of `repo`'s issues and pull requests that `body` names, in its order: `#1`, `owner/name#1` or a link, outside code. */
export function namedNumbers(body: string, repo: string): number[] {
  const prose = body.replace(/```[\s\S]*?```|`[^`\n]*`/g, " ");
  const named = prose.matchAll(/https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:pull|issues)\/(\d{1,9})\b|(?<![\w./-])([\w.-]+\/[\w.-]+)#(\d{1,9})\b|(?<![\w&/#-])#(\d{1,9})\b/g);
  return [...new Set([...named].flatMap(([, linked, linkedNumber, other, otherNumber, number]) =>
    (linked ?? other ?? repo).toLowerCase() === repo.toLowerCase() ? [Number(linkedNumber ?? otherNumber ?? number)] : []))];
}

/** The newest of each source's comments and threads that fit `budget`, the first source served first; an item is kept whole or counted. */
export function boundDecisions(sources: readonly Source[], budget = DECISIONS_MAX_BYTES): Source[] {
  let left = budget;
  return sources.map((source) => {
    const kept: Source = { ...source, comments: [], threads: [] };
    const items = [
      ...source.comments.map((comment) => ({ at: comment.at, item: comment, keep: () => kept.comments.push(comment) })),
      ...source.threads.map((thread) => ({ at: thread.replies.at(-1)?.at ?? "", item: thread, keep: () => kept.threads.push(thread) })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    for (const { item, keep } of items) {
      const size = Buffer.byteLength(JSON.stringify(item));
      if (size > left) kept.left_out += 1;
      else {
        left -= size;
        keep();
      }
    }
    return kept;
  });
}

/** The issues in the description's order, each cut to what the earlier ones left of `budget`. */
export function boundIssues(issues: readonly Issue[], budget = ISSUES_MAX_BYTES): Issue[] {
  let left = budget;
  return issues.map((issue) => {
    const original = Buffer.from(issue.body);
    // a stream decode drops a character the cut splits
    const body = original.length > left ? new TextDecoder().decode(original.subarray(0, left), { stream: true }) : issue.body;
    left -= Buffer.byteLength(body);
    return { ...issue, body, truncated: body.length < issue.body.length };
  });
}

/**
 * The decisions and issues around a pull request, selected by code. Only text by people GitHub says have write access is
 * a decision; a bot's, Leveret's own included, is none. Never throws: what cannot be read is listed in `not_read`.
 * `before` hides what was written later, for a replay of an earlier review.
 */
export async function readDiscussion(
  access: GitHubAccess,
  repo: string,
  pr: number,
  description: { body: string; author: string },
  before = "9999",
): Promise<Discussion> {
  const [owner, name] = repo.split("/") as [string, string];
  const asked = new Map<string, Promise<boolean>>();
  const writes = (login: string): Promise<boolean> => {
    if (!asked.has(login)) asked.set(login, login ? canWrite(access, repo, login) : Promise.resolve(false));
    return asked.get(login)!;
  };

  /** The comments of a pull request or an issue that people with write access wrote. */
  const readComments = async (number: number): Promise<Source["comments"]> => {
    const octokit = await access.octokit();
    const comments: Source["comments"] = [];
    for (const { user, created_at: at, body = "" } of await octokit.paginate(octokit.rest.issues.listComments, { owner, repo: name, issue_number: number, per_page: 100 })) {
      if (!user || user.type === "Bot" || at >= before || !body.trim() || REVIEW_COMMAND.test(body.trim())) continue;
      if (await writes(user.login)) comments.push({ author: user.login, at, body });
    }
    return comments;
  };

  const readPull = async (number: number): Promise<Source> => {
    const [comments, response] = await Promise.all([
      readComments(number),
      fetchReviewThreads(access, repo, number, writes) as Promise<{ data?: { repository?: { pullRequest?: { reviewThreads?: { totalCount?: number; nodes?: Thread[] } } } } }>,
    ]);
    const found = response.data?.repository?.pullRequest?.reviewThreads;
    const threads = (found?.nodes ?? []).flatMap((node) => {
      const opening = node.comments?.nodes?.[0];
      // fetchReviewThreads left the comments of bots and of people with write access
      const replies = (node.replies?.nodes ?? []).flatMap((reply) =>
        reply?.author?.login && reply.author.__typename !== "Bot" && (reply.createdAt ?? "") < before
          ? [{ author: reply.author.login, at: reply.createdAt ?? "", body: reply.body ?? "" }] : []);
      return replies.length ? [{
        threadId: node.id,
        path: node.path ?? "",
        line: node.line ?? node.originalLine ?? null,
        ...(opening?.author?.__typename === "Bot" ? { about: (opening.body ?? "").slice(0, MAX_ABOUT) } : {}),
        replies,
      }] : [];
    });
    return { number, kind: "pull request", this_pull_request: number === pr, comments, threads, left_out: Math.max(0, (found?.totalCount ?? 0) - (found?.nodes?.length ?? 0)) };
  };

  /** A named number: its pull request, its issue with the comments there, or nothing when this repository has neither. */
  const readNamed = async (number: number): Promise<{ source?: Source; issue?: Issue }> => {
    const octokit = await access.octokit();
    const found = await octokit.rest.issues.get({ owner, repo: name, issue_number: number }).catch((error: { status?: number }) => {
      if (error.status === 404 || error.status === 410) return undefined;
      throw error;
    });
    // GitHub redirects a transferred issue to its new repository, which may be private
    if (!found || !found.data.repository_url.toLowerCase().endsWith(`/repos/${repo.toLowerCase()}`)) return {};
    const { data } = found;
    if (data.pull_request) return { source: await readPull(number) };
    return {
      source: { number, kind: "issue", this_pull_request: false, comments: await readComments(number), threads: [], left_out: 0 },
      issue: { number, title: data.title, author: data.user?.login ?? "ghost", body: data.body ?? "", truncated: false },
    };
  };

  const named = namedNumbers(description.body, repo).filter((number) => number !== pr);
  const numbers = [pr, ...named.slice(0, MAX_NAMED)];
  const [byWriter, read] = await Promise.all([
    writes(description.author).catch(() => false),
    Promise.allSettled(numbers.map(async (number) => (number === pr ? { source: await readPull(pr) } : await readNamed(number)) as { source?: Source; issue?: Issue })),
  ]);
  const values = read.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
  // one without a decision says nothing, unless something of it was left out
  const sources = values.flatMap(({ source }) => (source && (source.comments.length || source.threads.length || source.left_out) ? [source] : []));
  return {
    description_by_writer: byWriter,
    // findings are triaged on pull requests: an issue's discussion takes what room they leave
    sources: boundDecisions([...sources.filter(({ kind }) => kind === "pull request"), ...sources.filter(({ kind }) => kind === "issue")]),
    issues: boundIssues(values.flatMap(({ issue }) => (issue ? [issue] : []))),
    not_read: [...numbers.filter((_, index) => read[index]!.status === "rejected"), ...named.slice(MAX_NAMED)],
  };
}
