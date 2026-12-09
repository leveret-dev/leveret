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
}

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
            replies?: { nodes?: { author?: Author | null; body?: string }[] };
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
const bare = (login: string) => login.replace(/\[bot\]$/, "");
interface Author { __typename?: string; login?: string }
// GraphQL drops "[bot]" from a bot's login; __typename "Bot" carries it, so a User with the bare login never matches
const isBot = (author: Author | null | undefined, botLogin: string): boolean =>
  author?.__typename === "Bot" && bare(author.login ?? "") === bare(botLogin);

export function parsePriorThreads(res: ThreadsResponse, botLogin: string, resolved = false): PriorFinding[] {
  const nodes = res.data?.repository?.pullRequest?.reviewThreads?.nodes ?? [];
  const out: PriorFinding[] = [];
  for (const t of nodes) {
    const first = t.comments?.nodes?.[0];
    if (!first || !isBot(first.author, botLogin)) continue;
    const latest = t.latest?.nodes?.[0];
    const verified = latest !== undefined && isBot(latest.author, botLogin) && (latest.body ?? "").startsWith(VERIFIED);
    if ((t.isResolved || verified) !== resolved) continue;
    out.push({
      threadId: t.id,
      path: t.path ?? "",
      line: t.line,
      originalLine: t.originalLine ?? null,
      excerpt: (first.body ?? "").slice(0, 400),
      ...(first.databaseId ? { commentId: first.databaseId } : {}),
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
  replies: Array<{ author: string; body: string }>;
}

const MAX_FINDING = 4000;
const MAX_REPLY = 2000;
// anyone who can comment can reply: a few replies per thread bound what reaches the lens prompts
const MAX_REPLIES = 5;

/** Every finding the bot posted in a review thread, with its state, the lenses that own it and the people's replies. */
export function parsePreviousFindings(res: ThreadsResponse, botLogin: string): PreviousFinding[] {
  const nodes = res.data?.repository?.pullRequest?.reviewThreads?.nodes ?? [];
  const out: PreviousFinding[] = [];
  for (const t of nodes) {
    const first = t.comments?.nodes?.[0];
    if (!first || !isBot(first.author, botLogin)) continue;
    const body = first.body ?? "";
    const latest = t.latest?.nodes?.[0];
    const verified = latest !== undefined && isBot(latest.author, botLogin) && (latest.body ?? "").startsWith(VERIFIED);
    out.push({
      threadId: t.id,
      state: verified ? "fixed" : t.isResolved ? "rejected" : "open",
      path: t.path ?? "",
      line: t.line,
      originalLine: t.originalLine ?? null,
      finding: body.slice(0, MAX_FINDING),
      // the runner keeps only names of its lens set; evidence quoting "Lenses:" earlier in the body is not the end
      lenses: /Lenses: ([a-z0-9-]+(?:, [a-z0-9-]+)*)\.\s*$/.exec(body)?.[1]!.split(", ") ?? [],
      replies: (t.replies?.nodes ?? []).filter((reply) => !isBot(reply.author, botLogin))
        .slice(-MAX_REPLIES).map((reply) => ({ author: reply.author?.login ?? "", body: (reply.body ?? "").slice(0, MAX_REPLY) })),
    });
  }
  return out;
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

const VERIFIED = "🐇 Verified at ";

export function resolvedReply(note: string, headSha: string): string {
  return `${VERIFIED}\`${headSha.slice(0, 7)}\`: ${note}.`;
}

export function renderResolutions(resolutions: Resolution[]): string {
  if (resolutions.length === 0) return "";
  const resolved = resolutions.filter((r) => r.status === "resolved");
  const open = resolutions.filter((r) => r.status === "still-open");
  const s: string[] = [
    "### Previously raised",
    "",
    `${resolved.length} resolved, ${open.length} still open.`,
    "",
  ];
  for (const r of open) s.push(`- still open: ${r.note}`);
  return s.join("\n");
}
