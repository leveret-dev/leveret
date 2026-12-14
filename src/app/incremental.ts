// Incremental re-review: on a new push, the bot re-judges its OWN previous
// findings against the new head, answers the fixed threads with a short reply,
// and reports the ledger — the same previous-review discipline a careful human
// reviewer follows, and the courtesy CodeRabbit users expect.

export interface PriorFinding {
  threadId: string;
  path: string;
  line: number | null;
  /** the line the thread was opened at, which outdated threads keep */
  originalLine?: number | null;
  excerpt: string;
  /** numeric id of the thread's first comment, for REST replies */
  commentId?: number;
  /** What people replied in the thread, oldest first: untrusted PR text, arguments for the verifier to weigh (#141). */
  replies?: Reply[];
  /** A person, not a bot, wrote the thread's latest comment: the verifier's verdict answers it. */
  awaitingReply?: true;
}

/** A person's comment in one of the bot's threads. Its text is untrusted. */
export interface Reply { author: string; body: string }

interface ThreadsResponse {
  data?: {
    repository?: {
      pullRequest?: {
        reviewThreads?: {
          nodes?: {
            id: string;
            isResolved: boolean;
            path: string | null;
            line: number | null;
            originalLine?: number | null;
            comments?: { nodes?: { databaseId?: number; author?: Author | null; body?: string }[] };
            latest?: { nodes?: { author?: Author | null; body?: string }[] };
            /** The thread's newest comments, the first included when it is among them. */
            replies?: { nodes?: ({ author?: Author | null; body?: string } | null)[] };
          }[];
        };
      };
    };
  };
}

/** The bot's own UNRESOLVED threads: those are the findings a new push answers (or, with `resolved`, the threads
 * already resolved, which close their cached findings). Threads stay open on GitHub (resolving them needs
 * `contents: write`, #140), so a thread whose latest comment is the bot's own verification counts as resolved;
 * a reply after it reopens it. A bare "Unresolve" click, with no reply, does not.
 * GraphQL spells a Bot login without the [bot] suffix REST uses — this exact
 * mismatch silently emptied the prior list on the first live incremental run,
 * so both sides are normalized before comparing. */
export const bare = (login: string) => login.replace(/\[bot\]$/, "");
interface Author { __typename?: string; login?: string }
interface Posted { author?: Author | null; body?: string }

/** What leads every body Leveret posts from a person's account (local mode): that person's own comments lack it. */
export const OWN_MARKER = "<!-- leveret:own -->";
export const isMarked = (body: string | null | undefined): boolean => (body ?? "").startsWith(OWN_MARKER);
/** A body without the marker, as Leveret wrote it. */
export const unmark = (body: string): string => (isMarked(body) ? body.slice(OWN_MARKER.length).replace(/^\r?\n/, "") : body);
/** An App's login ends in "[bot]"; any other is a person's account that local mode posts from. */
const personLogin = (login: string): boolean => !login.endsWith("[bot]");
// GraphQL drops "[bot]" from a bot's login; __typename "Bot" carries it, so a User with the bare login never matches.
// On a person's account only the marker tells Leveret's comments from that person's.
/** Posted by Leveret from the person's account `botLogin`: that login, and the marker. */
const ownPost = (login: string | undefined, body: string | null | undefined, botLogin: string): boolean =>
  login?.toLowerCase() === botLogin.toLowerCase() && isMarked(body);
/** Posted by Leveret, as the App or from a person's account. */
export const isBot = (comment: Posted | null | undefined, botLogin: string): boolean => personLogin(botLogin)
  ? ownPost(comment?.author?.login, comment?.body, botLogin)
  : comment?.author?.__typename === "Bot" && bare(comment.author.login ?? "") === bare(botLogin);
/** A person's comment: no App's, and none Leveret posted from a person's account. */
export const byPerson = (comment: Posted): boolean => comment.author?.__typename !== "Bot" && !isMarked(comment.body);

const MAX_REPLY = 2000;
// only writers' replies arrive (fetchReviewThreads); size budgets still bound what reaches the prompts, the newest kept
const MAX_THREAD_REPLIES = 8000;
const MAX_REPLIES = 40000;

/** The people's comments, every bot's left out, newest kept within the budget. */
function humanReplies(comments: Posted[], budget = MAX_THREAD_REPLIES): Reply[] {
  const out: Reply[] = [];
  let size = 0;
  for (const comment of [...comments].reverse()) {
    if (!byPerson(comment)) continue;
    const body = (comment.body ?? "").slice(0, MAX_REPLY);
    size += body.length;
    if (size > budget) break;
    // GitHub returns a deleted account's comments without an author
    out.unshift({ author: comment.author?.login ?? "ghost", body });
  }
  return out;
}

export function parsePriorThreads(res: ThreadsResponse, botLogin: string, resolved = false): PriorFinding[] {
  const nodes = res.data?.repository?.pullRequest?.reviewThreads?.nodes ?? [];
  // a person spoke after the bot last did; other bots' comments answer nobody
  const pending = (comments: Posted[]) =>
    comments.slice(comments.findLastIndex((comment) => isBot(comment, botLogin)) + 1);
  const kept = [...nodes].flatMap((t) => {
    const first = t.comments?.nodes?.[0];
    if (!first || !isBot(first, botLogin)) return [];
    const latest = t.latest?.nodes?.[0] ?? undefined;
    const verified = latest !== undefined && isBot(latest, botLogin) && isVerification(unmark(latest.body ?? ""));
    if ((t.isResolved || verified) !== resolved) return [];
    const comments = (t.replies?.nodes ?? []).filter((comment) => comment !== null);
    return [{ t, first, comments, since: pending(comments) }];
  });
  // threads a person spoke in since the bot last did take the budget first, then the newest threads, so settled
  // discussions cannot starve a live one
  const live = (entry: (typeof kept)[number]) => entry.since.some(byPerson);
  const budgeted = new Map<(typeof kept)[number], Reply[]>();
  let left = MAX_REPLIES;
  for (const entry of [...kept.filter(live).reverse(), ...kept.filter((entry) => !live(entry)).reverse()]) {
    const replies = humanReplies(entry.comments, Math.min(MAX_THREAD_REPLIES, left));
    left -= replies.reduce((sum, reply) => sum + reply.body.length, 0);
    budgeted.set(entry, replies);
  }
  const out: PriorFinding[] = [];
  for (const entry of kept) {
    const { t, first, comments, since } = entry;
    const replies = budgeted.get(entry)!;
    // two people talking to each other get no answer until one mentions the App (#141)
    const people = new Set(comments.filter(byPerson).map((comment) => comment.author?.login));
    // a GitHub login holds only letters, digits and hyphens: nothing to escape
    const mention = new RegExp(`@${bare(botLogin)}(?![A-Za-z0-9-])`, "i");
    out.push({
      threadId: t.id,
      path: t.path ?? "",
      line: t.line,
      originalLine: t.originalLine ?? null,
      excerpt: unmark(first.body ?? "").slice(0, 400),
      ...(first.databaseId ? { commentId: first.databaseId } : {}),
      ...(replies.length > 0 ? { replies } : {}),
      // the newest person's comment is kept whenever any is: without it the verifier did not see what it would answer
      ...(replies.length > 0 && since.some((comment) => byPerson(comment) && (people.size < 2 || mention.test(comment.body ?? "")))
        ? { awaitingReply: true as const } : {}),
    });
  }
  return out;
}

/** A finding of an earlier review, for the lenses on a later push (`LEVERET_PREVIOUS`, #104 section 2). */
export interface PreviousFinding {
  threadId: string;
  /** `fixed`: the bot verified a fix; `rejected`: a person resolved the thread without one. */
  state: "open" | "fixed" | "rejected";
  path: string;
  line: number | null;
  originalLine: number | null;
  /** The finding as the bot posted it. */
  finding: string;
  /** The lenses that reported it: a lens finding's evidence ends with them. */
  lenses: string[];
  /** What people replied in the thread, newest last: untrusted. */
  replies: Reply[];
}

const MAX_FINDING = 4000;

/** Every finding the bot posted in a review thread, with its state, the lenses that own it and the people's replies. */
export function parsePreviousFindings(res: ThreadsResponse, botLogin: string): PreviousFinding[] {
  const nodes = res.data?.repository?.pullRequest?.reviewThreads?.nodes ?? [];
  const kept = nodes.flatMap((t) => {
    const first = t.comments?.nodes?.[0];
    if (!first || !isBot(first, botLogin)) return [];
    const latest = t.latest?.nodes?.[0] ?? undefined;
    const verified = latest !== undefined && isBot(latest, botLogin) && isVerification(unmark(latest.body ?? ""));
    return [{ t, body: unmark(first.body ?? ""), state: verified ? "fixed" as const : t.isResolved ? "rejected" as const : "open" as const }];
  });
  // every probe slice carries these replies: one budget for all threads, a rejection's reasons and open talk before a
  // fixed thread's, the newest first
  const budgeted = new Map<(typeof kept)[number], Reply[]>();
  let left = MAX_REPLIES;
  for (const entry of [...kept].reverse().sort((a, b) => Number(a.state === "fixed") - Number(b.state === "fixed"))) {
    const replies = humanReplies((entry.t.replies?.nodes ?? []).filter((comment) => comment !== null), Math.min(MAX_THREAD_REPLIES, left));
    left -= replies.reduce((sum, reply) => sum + reply.body.length, 0);
    budgeted.set(entry, replies);
  }
  return kept.map((entry) => ({
    threadId: entry.t.id,
    state: entry.state,
    path: entry.t.path ?? "",
    line: entry.t.line,
    originalLine: entry.t.originalLine ?? null,
    finding: entry.body.slice(0, MAX_FINDING),
    lenses: findingLenses(entry.body),
    replies: budgeted.get(entry)!,
  }));
}

export interface Resolution {
  threadId: string;
  status: "resolved" | "still-open";
  note: string;
}

/**
 * The bot's threads that are resolved after this review: those the verifier resolved now and those resolved before
 * it. A location that still has an open thread is left out: a finding fixed once and reintroduced there has a newer
 * thread, and it is that thread's state that counts.
 */
export function resolvedThreads(open: PriorFinding[], resolvedBefore: PriorFinding[], resolutions: Resolution[]): PriorFinding[] {
  const resolvedNow = new Set(resolutions.filter((resolution) => resolution.status === "resolved").map((resolution) => resolution.threadId));
  const at = (thread: PriorFinding): string => JSON.stringify([thread.path, thread.originalLine ?? thread.line]);
  const stillOpen = new Set(open.filter((thread) => !resolvedNow.has(thread.threadId)).map(at));
  return [...open.filter((thread) => resolvedNow.has(thread.threadId)), ...resolvedBefore].filter((thread) => !stillOpen.has(at(thread)));
}

/** The marker a completed review's summary ends with: the head it reviewed, for a later review the cache cannot narrow. */
export const reviewedHeadMarker = (head: string): string => `<!-- leveret:reviewed-head=${head} -->`;
/** A partial review's summary carries this instead: it is no review a later one may narrow to. */
export const PARTIAL_REVIEW_MARKER = "<!-- leveret:partial-review -->";
// the summary's last line only: findings and notes above it quote the reviewed checkout
const REVIEWED_HEAD = /\r?\n<!-- leveret:reviewed-head=([0-9a-f]{40}) -->$/;

export interface PullReview { id: number; user?: { login?: string; type?: string } | null; commit_id?: string | null; body?: string | null; submitted_at?: string | null; state?: string }

/** The head this App's newest completed review on the pull request reviewed: its marker, or the commit an earlier
 * version's review was posted on. Only the App itself posts as its bot login, so no one else's review counts; on a
 * person's account, only the reviews carrying `OWN_MARKER`. */
export function lastReviewedHead(reviews: PullReview[], botLogin: string): { head: string; review_id: number; source: "marker" | "commit_id" } | null {
  for (const review of [...reviews].reverse()) {
    const own = personLogin(botLogin)
      ? ownPost(review.user?.login, review.body, botLogin)
      : review.user?.type === "Bot" && review.user.login === botLogin;
    if (!own) continue;
    const body = unmark(review.body ?? "").trimEnd();
    if (body.endsWith(PARTIAL_REVIEW_MARKER)) continue;
    const marked = REVIEWED_HEAD.exec(body)?.[1];
    if (marked) return { head: marked, review_id: review.id, source: "marker" };
    // an unmarked summary is an earlier version's: a review summary, not partial (those said "Not checked")
    if (!body.startsWith("## 🐇 Leveret review") || body.includes("⚠️ **Not checked:**")) continue;
    if (review.commit_id && /^[0-9a-f]{40}$/.test(review.commit_id)) return { head: review.commit_id, review_id: review.id, source: "commit_id" };
  }
  return null;
}

/** The marker an inline finding ends with: the lenses that own it, out of sight. */
export const lensMarker = (lenses: string[]): string => `<!-- leveret:lenses=${lenses.join(",")} -->`;

/** The "Lenses: a, b." sentence a lens finding's evidence ends with, and earlier inline comments with it. */
export const LENSES_SENTENCE = /\s*\bLenses: ([a-z0-9-]+(?:, [a-z0-9-]+)*)\.\s*$/;

/** The lenses that own a posted finding: the trailing marker, or the "Lenses: a, b." sentence earlier comments end with. */
export function findingLenses(body: string): string[] {
  // the runner keeps only names of its lens set; evidence quoting "Lenses:" earlier in the body is not the end
  const marker = /<!-- leveret:lenses=([a-z0-9-]+(?:,[a-z0-9-]+)*) -->\s*$/.exec(body)?.[1];
  if (marker) return marker.split(",");
  return LENSES_SENTENCE.exec(body)?.[1]!.split(", ") ?? [];
}

// the reply that verifies a fix, and the prefix earlier versions wrote it with
const VERIFIED = "🐇 **Verified fixed** at ";
const isVerification = (body: string): boolean => body.startsWith(VERIFIED) || body.startsWith("🐇 Verified at ");
const sentence = (note: string): string => (/[.!?]$/.test(note) ? note : `${note}.`);

export function resolvedReply(note: string, headSha: string): string {
  return `${VERIFIED}\`${headSha.slice(0, 7)}\` — ${sentence(note)}`;
}

/**
 * The bot's replies to the verifier's resolutions: every resolved thread gets its verification, and a still-open one
 * gets the reason only when a person spoke last, so a push never repeats the bot's answer. Threads stay open (#140).
 */
export function threadReplies(resolutions: Resolution[], prior: PriorFinding[], headSha: string): Array<{ threadId: string; status: Resolution["status"]; commentId?: number; body: string }> {
  return resolutions.flatMap((resolution) => {
    const thread = prior.find((p) => p.threadId === resolution.threadId);
    if (resolution.status !== "resolved" && !thread?.awaitingReply) return [];
    return [{
      threadId: resolution.threadId,
      status: resolution.status,
      ...(thread?.commentId ? { commentId: thread.commentId } : {}),
      body: resolution.status === "resolved" ? resolvedReply(resolution.note, headSha) : `🐇 **Still open** at \`${headSha.slice(0, 7)}\` — ${sentence(resolution.note)}`,
    }];
  });
}

export function renderResolutions(resolutions: Resolution[]): string {
  if (resolutions.length === 0) return "";
  const resolved = resolutions.filter((r) => r.status === "resolved");
  const open = resolutions.filter((r) => r.status === "still-open");
  if (open.length === 0) return `### Previously raised\n\n${resolved.length} resolved, 0 still open.`;
  return ["### Previously raised", "", `${resolved.length} resolved, **${open.length} still open**:`, "", ...open.map((r) => `- ${r.note}`)].join("\n");
}
