import type { Discussion } from "../runner/discussion.js";
import { canWrite, type GitHubAccess } from "./github.js";
import { byPerson, isBot, unmark } from "./incremental.js";
import { REVIEW_COMMAND } from "./webhook.js";

/** Every truth and gate session carries the decisions: at most what the description itself may take (`work-item.ts`). */
export const DECISIONS_MAX_BYTES = 64 * 1024;
/** Each number costs a request, which GitHub's throttling starts one a second for the whole server, and the description's author chooses them; the rest is listed as not read. */
const MAX_NAMED = 10;
/** Each person costs a request, and anybody may comment. */
const MAX_PEOPLE = 50;
const MAX_ABOUT = 400;
/** The whole read; the permission lookups keep the quarter that the texts may not use. */
const DEADLINE_MS = 60_000;

type Source = Discussion["sources"][number];
interface Text { author: { __typename: string; login: string } | null; body: string; createdAt: string; lastEditedAt: string | null }
/** The newest entries of a connection, and how many it has. */
interface Newest<T> { totalCount: number; nodes: (T | null)[] }
interface Thread { id: string; path: string; line: number | null; originalLine: number | null; opening: { nodes: (Text | null)[] }; comments: Newest<Text> }
interface Item extends Text {
  __typename: "Issue" | "PullRequest";
  repository: { nameWithOwner: string };
  comments: Newest<Text>;
  reviews?: Newest<Text>;
  reviewThreads?: Newest<Thread>;
}

const TEXT = "author { __typename login } body createdAt lastEditedAt";
const ITEM = `${TEXT} repository { nameWithOwner } comments(last: 100) { totalCount nodes { ${TEXT} } }`;
const QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issueOrPullRequest(number: $number) {
      __typename
      ... on Issue { ${ITEM} }
      ... on PullRequest {
        ${ITEM}
        reviews(last: 100, states: [APPROVED, CHANGES_REQUESTED, COMMENTED, DISMISSED]) { totalCount nodes { ${TEXT} } }
        reviewThreads(last: 100) {
          totalCount
          nodes { id path line originalLine opening: comments(first: 1) { nodes { ${TEXT} } } comments(last: 100) { totalCount nodes { ${TEXT} } } }
        }
      }
    }
  }
}`;

/** The numbers of `repo`'s issues and pull requests that `body` names, in its order: `#1`, `GH-1`, `owner/name#1` or a link, outside code and HTML comments. */
export function namedNumbers(body: string, repo: string): number[] {
  const prose = body.replace(/<!--[\s\S]*?(?:-->|$)|```[\s\S]*?```|(?:^|\n)~~~[\s\S]*?\n~~~|`[^`\n]*`/g, " ");
  const named = prose.matchAll(/https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:pull|issues)\/(\d{1,9})\b|(?<![\w./-])([\w.-]+\/[\w.-]+)#(\d{1,9})\b|(?<![\w&/#-])(?:#|GH-)(\d{1,9})\b/g);
  return [...new Set([...named].flatMap(([, linked, linkedNumber, other, otherNumber, number]) =>
    (linked ?? other ?? repo).toLowerCase() === repo.toLowerCase() ? [Number(linkedNumber ?? otherNumber ?? number)] : []))];
}

/**
 * The newest texts and threads of each source that fit `budget`, each kept whole or counted. This pull request is served
 * first, up to half of the budget when other sources have text, and takes what they leave.
 */
export function boundDecisions(sources: readonly Source[], budget = DECISIONS_MAX_BYTES): Source[] {
  const items = sources.map((source) => [
    ...source.comments.map((item) => ({ at: item.at, item })),
    ...source.threads.map((item) => ({ at: item.replies.at(-1)?.at ?? "", item })),
  ].sort((a, b) => b.at.localeCompare(a.at)).map(({ item }) => item));
  const kept = new Set<object>();
  let left = budget;
  const serve = (index: number, share: number) => {
    for (const item of items[index] ?? []) {
      const size = Buffer.byteLength(JSON.stringify(item));
      if (kept.has(item) || size > share) continue;
      kept.add(item);
      share -= size;
      left -= size;
    }
  };
  const own = sources.findIndex((source) => source.this_pull_request);
  if (items.some((list, index) => index !== own && list.length)) serve(own, left / 2);
  sources.forEach((_, index) => { if (index !== own) serve(index, left); });
  serve(own, left);
  return sources.map((source, index) => {
    const order = items[index]!.filter((item) => kept.has(item));
    return {
      ...source,
      comments: order.filter((item) => "body" in item),
      threads: order.filter((item) => "replies" in item),
      left_out: source.left_out + items[index]!.length - order.length,
    };
  });
}

/** The number's issue or pull request, or undefined when this repository has neither. */
async function readItem(access: GitHubAccess, repo: string, number: number): Promise<Item | undefined> {
  const [owner, name] = repo.split("/") as [string, string];
  const octokit = await access.octokit();
  const found = await octokit.graphql<{ repository: { issueOrPullRequest: Item | null } }>(QUERY, { owner, name, number })
    .then((data) => data.repository.issueOrPullRequest, (error: { errors?: Array<{ type?: string; path?: unknown[] }> }) => {
      if (error.errors?.length && error.errors.every(({ type, path }) => type === "NOT_FOUND" && path?.includes("issueOrPullRequest"))) return undefined;
      throw error;
    });
  // a transferred issue answers from its new repository, which may be private
  return found?.repository.nameWithOwner.toLowerCase() === repo.toLowerCase() ? found : undefined;
}

/**
 * The decisions around a pull request, selected by code. Only text by people GitHub says have write access is a
 * decision; a bot's, Leveret's own included, is none. What cannot be read in time is listed in `not_read` or counted in
 * `left_out`: only the caller's `signal` makes it throw. `before` hides what was written or edited later, for a replay
 * of an earlier review.
 */
export async function readDiscussion(
  access: GitHubAccess,
  repo: string,
  pr: number,
  description: { body: string; author: string },
  { before = "9999", signal, deadlineMs = DEADLINE_MS }: { before?: string; signal?: AbortSignal; deadlineMs?: number } = {},
): Promise<Discussion> {
  // GitHub's throttling may wait for minutes and cannot be aborted: its request is left behind
  const within = (ms: number) => {
    const stop = AbortSignal.any([AbortSignal.timeout(ms), ...(signal ? [signal] : [])]);
    const stopped = new Promise<never>((_, reject) => {
      if (stop.aborted) reject(stop.reason);
      stop.addEventListener("abort", () => reject(stop.reason), { once: true });
    });
    stopped.catch(() => {});
    return <T>(work: Promise<T>): Promise<T> => Promise.race([work, stopped]);
  };
  const beforeEnd = within(deadlineMs);
  const beforeLookups = within(deadlineMs * 3 / 4);

  const named = namedNumbers(description.body, repo).filter((number) => number !== pr);
  const numbers = [pr, ...named.slice(0, MAX_NAMED)];
  const read = await Promise.allSettled(numbers.map((number) => beforeLookups(readItem(access, repo, number))));
  // local mode: Leveret's findings are the account's marked ones, never anyone else's marked text
  const account = access.person ? await access.botLogin() : undefined;
  signal?.throwIfAborted();

  // what Leveret posted from a person's account (local mode) is no person's word either
  const usable = (text: Text) => byPerson(text) && text.author?.login && text.body.trim() && !REVIEW_COMMAND.test(text.body.trim())
    && text.createdAt < before && (text.lastEditedAt ?? "") < before;
  const nodes = <T>(connection: { nodes: (T | null)[] } | undefined): T[] => (connection?.nodes ?? []).filter((node) => node !== null);
  const unread = (connection: Newest<unknown> | undefined) => (connection ? connection.totalCount - nodes(connection).length : 0);
  const found = read.flatMap((result, index) => {
    const item = result.status === "fulfilled" ? result.value : undefined;
    if (!item) return [];
    const own = numbers[index] === pr;
    const { comments, reviews, reviewThreads } = item;
    return [{
      number: numbers[index]!,
      own,
      item,
      // the brief has this pull request's own description
      texts: [...(own ? [] : [item]), ...nodes(comments), ...nodes(reviews)].filter(usable),
      threads: nodes(reviewThreads).map((thread) => ({ ...thread, texts: nodes(thread.comments).filter(usable) })),
      left_out: unread(comments) + unread(reviews) + unread(reviewThreads) + nodes(reviewThreads).reduce((sum, thread) => sum + unread(thread.comments), 0),
    }];
  });

  const newestFirst = (texts: Text[]) => [...texts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // findings are decided in threads: an outsider's comments do not use up the lookups of who answers there
  const people = [...new Set([
    ...(description.author ? [description.author] : []),
    ...found.flatMap(({ texts, threads }) => [...newestFirst(threads.flatMap((thread) => thread.texts)), ...newestFirst(texts)].map((text) => text.author!.login)),
  ])].slice(0, MAX_PEOPLE);
  // a person without an answer is neither trusted nor taken for an outsider
  const writes = new Map((await Promise.all(people.map((login) =>
    beforeEnd(canWrite(access, repo, login)).then((answer) => [[login, answer] as const], () => [])))).flat());
  signal?.throwIfAborted();

  const sources = found.map(({ number, own, item, texts, threads, left_out }): Source => {
    const written = (list: Text[]) => list.flatMap(({ author, createdAt: at, body }) => {
      const answer = writes.get(author!.login);
      if (answer === undefined) left_out += 1;
      return answer ? [{ author: author!.login, at, body }] : [];
    });
    return {
      number,
      kind: item.__typename === "Issue" ? "issue" : "pull request",
      this_pull_request: own,
      comments: written(texts),
      threads: threads.flatMap(({ id, path, line, originalLine, opening, texts: said }) => {
        const replies = written(said);
        const finding = nodes(opening)[0];
        return replies.length ? [{ threadId: id, path, line: line ?? originalLine, ...(finding && (finding.author?.__typename === "Bot" || (account && isBot(finding, account))) ? { about: unmark(finding.body).slice(0, MAX_ABOUT) } : {}), replies }] : [];
      }),
      left_out,
    };
  }).filter((source) => source.comments.length || source.threads.length || source.left_out);
  return {
    description_by_writer: writes.get(description.author) ?? false,
    // findings are triaged on pull requests: an issue's discussion takes what room they leave
    sources: boundDecisions([...sources.filter(({ kind }) => kind === "pull request"), ...sources.filter(({ kind }) => kind === "issue")]),
    unanswered: people.length - writes.size,
    not_read: [...numbers.filter((_, index) => read[index]!.status === "rejected"), ...named.slice(MAX_NAMED)],
  };
}
