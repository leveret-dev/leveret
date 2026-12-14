import { createHmac, timingSafeEqual } from "node:crypto";
import type { ReviewConfig } from "../profile.js";
import { createPullRequestWorkItem, type WorkItem } from "../work-item.js";

// GitHub webhook plumbing: signature verification and event → job routing.
// Pure; the HTTP server and API client wrap around this.

export function verifySignature(
  secret: string,
  body: string,
  header: string | undefined,
): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(body).digest("hex");
  const got = header.slice("sha256=".length);
  if (got.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(got, "hex"), Buffer.from(expected, "hex"));
}


/** GitHub caps webhook payloads at 25 MB and simply does not deliver anything
 * larger, so nothing legitimate ever exceeds this. */
export const MAX_BODY_BYTES = 25 * 1024 * 1024;

/** The rejections that need no body. A webhook endpoint is public — under relay
 * mode its URL is published in a repository — and the signature cannot be checked
 * until the whole body has been read, so anything that cannot be a GitHub delivery
 * is refused before a single byte is buffered. Returns the status to answer with,
 * or null to go on and read the body. */
export function preBodyReject(
  headers: Record<string, string | string[] | undefined>,
): number | null {
  if (!headers["x-hub-signature-256"]) return 401;
  if (!headers["x-github-event"]) return 400;
  const declared = Number(headers["content-length"]);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return 413;
  return null;
}

/** Read a request body, giving up the moment it passes the cap — a chunked
 * request declares no length, so the counter is the only real bound. Returns null
 * when the cap is passed, having destroyed the stream rather than drained it. */
export function readCappedBody(
  req: NodeJS.ReadableStream & { destroy?: (err?: Error) => void },
  cap = MAX_BODY_BYTES,
): Promise<string | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > cap) {
        req.destroy?.();
        resolve(null);
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", () => resolve(null));
    req.on("close", () => resolve(null));
  });
}

export type Job =
  | {
      kind: "review";
      repo: string;
      pr: number;
      headSha: string;
      baseSha: string;
      baseRef: string;
      cloneUrl: string;
      action: string;
      title: string;
      event: "pull_request" | "issue_comment" | "operator";
      deliveryId?: string;
      installationId?: number;
      workItem: WorkItem;
      /** the `@<app> review` comment that asked for this review, and its author (for the audit trail) */
      commentId?: number;
      requestedBy?: string;
    }
  | {
      kind: "review-command";
      repo: string;
      pr: number;
      commentId: number;
      author: string;
      /** the login the comment mentions; the App checks it is its own */
      mention: string;
      /** `@<app> full review`: the whole change, not only what changed since the last review */
      full?: true;
      deliveryId?: string;
      installationId?: number;
    }
  | {
      /** a pull request closed or merged: its pause and queued request go */
      kind: "pull-request-closed";
      repo: string;
      pr: number;
      deliveryId?: string;
      installationId?: number;
    }
  | {
      kind: "learn-feed";
      repo: string;
      pr: number;
      author: string;
      body: string;
      inReplyTo: number;
      event: "pull_request_review_comment";
      deliveryId?: string;
      installationId?: number;
    };

const REVIEW_ACTIONS = new Set(["opened", "synchronize", "reopened", "ready_for_review"]);

/** The action a review job carries when a writer's `@<app> review` comment asked for it. */
export const REVIEW_COMMAND_ACTION = "review-command";
/** The action of a writer's `@<app> full review`: the whole change again, as if no review were on record. */
export const FULL_REVIEW_ACTION = "full-review-command";
export const REVIEW_RETRY_ACTION = "operator-retry";

export const isManualReview = (action: string): boolean =>
  action === REVIEW_COMMAND_ACTION || action === FULL_REVIEW_ACTION || action === REVIEW_RETRY_ACTION;

/** The whole comment must be the command: a mention, then `review`, `full review` or `resume` (which lifts a pause
 * like `review` does, and reviews like it), nothing else. */
export const REVIEW_COMMAND = /^@([A-Za-z0-9-]+)\s+(?:(full\s+)?review|resume)$/i;

export interface PullRequest {
  number: number;
  title?: string;
  body?: string | null;
  user?: { login?: string } | null;
  head: { sha: string };
  base: { ref: string; sha: string; repo: { full_name: string; clone_url: string } };
}

interface PullPayload {
  action?: string;
  pull_request?: PullRequest;
  issue?: { number: number; pull_request?: unknown };
  repository?: { full_name?: string };
  comment?: {
    id: number;
    user?: { login?: string; type?: string };
    body?: string;
    in_reply_to_id?: number;
  };
  installation?: { id: number };
}

/** The review job for one pull request head, whichever event asked for it. */
export function reviewJobFor(
  pr: PullRequest,
  action: string,
  event: Extract<Job, { kind: "review" }>["event"],
  deliveryId?: string,
  installationId?: number,
): Extract<Job, { kind: "review" }> {
  return {
    kind: "review",
    repo: pr.base.repo.full_name,
    pr: pr.number,
    headSha: pr.head.sha,
    baseSha: pr.base.sha,
    baseRef: pr.base.ref,
    cloneUrl: pr.base.repo.clone_url,
    action,
    title: pr.title ?? "",
    workItem: createPullRequestWorkItem({
      event,
      deliveryId,
      installationId,
      repository: pr.base.repo.full_name,
      number: pr.number,
      action,
      title: pr.title,
      body: pr.body,
      authorLogin: pr.user?.login,
      baseRef: pr.base.ref,
      baseSha: pr.base.sha,
      headSha: pr.head.sha,
    }, event === "operator" ? "github-api" : "github-webhook"),
    event,
    ...(deliveryId ? { deliveryId } : {}),
    ...(installationId !== undefined ? { installationId } : {}),
  };
}

export function routeEvent(event: string, payload: PullPayload, deliveryId?: string): Job | null {
  if (event === "pull_request" && payload.action && REVIEW_ACTIONS.has(payload.action)) {
    const pr = payload.pull_request;
    if (!pr) return null;
    return reviewJobFor(pr, payload.action, "pull_request", deliveryId, payload.installation?.id);
  }
  if (event === "pull_request" && payload.action === "closed" && payload.pull_request) {
    const { number, base } = payload.pull_request;
    return { kind: "pull-request-closed", repo: base.repo.full_name, pr: number, ...(deliveryId ? { deliveryId } : {}), ...(payload.installation ? { installationId: payload.installation.id } : {}) };
  }
  if (event === "issue_comment" && payload.action === "created") {
    const c = payload.comment;
    const repo = payload.repository?.full_name;
    // only a person's comment on a pull request, and only the bare command
    if (!c || !repo || !payload.issue?.pull_request || c.user?.type === "Bot" || !c.user?.login) return null;
    const command = REVIEW_COMMAND.exec((c.body ?? "").trim());
    if (!command) return null;
    return {
      kind: "review-command",
      repo,
      pr: payload.issue.number,
      commentId: c.id,
      author: c.user.login,
      mention: command[1]!,
      ...(command[2] ? { full: true as const } : {}),
      ...(deliveryId ? { deliveryId } : {}),
      ...(payload.installation ? { installationId: payload.installation.id } : {}),
    };
  }
  if (event === "pull_request_review_comment" && payload.action === "created") {
    const c = payload.comment;
    const pr = payload.pull_request;
    // A human reply in a finding thread is the learn feed; bots never teach.
    if (!c || !pr || c.user?.type === "Bot" || !c.in_reply_to_id) return null;
    return {
      kind: "learn-feed",
      repo: pr.base.repo.full_name,
      pr: pr.number,
      author: c.user?.login ?? "unknown",
      body: c.body ?? "",
      inReplyTo: c.in_reply_to_id,
      event: "pull_request_review_comment",
      ...(deliveryId ? { deliveryId } : {}),
      ...(payload.installation ? { installationId: payload.installation.id } : {}),
    };
  }
  return null;
}

/** Why a review job does not review under the trusted base's review settings, and
 * which notice (if any) the PR gets; null reviews. `enabled: false` beats everything
 * and posts nothing; a writer's command beats `auto: false` and `skipTitle`. */
export function reviewSkip(
  review: Pick<ReviewConfig, "enabled" | "auto" | "skipTitle">,
  action: string,
  title: string,
): { reason: string; notice: "none" | "auto-off" | "skip-title" } | null {
  if (!review.enabled) return { reason: "`review.enabled` is false in `.leveret.yml`", notice: "none" };
  if (isManualReview(action)) return null;
  if (!review.auto) return { reason: "`review.auto` is false in `.leveret.yml`", notice: action === "opened" ? "auto-off" : "none" };
  if (review.skipTitle && new RegExp(review.skipTitle).test(title)) {
    return { reason: `the PR title matches \`review.skipTitle\` (\`${review.skipTitle}\`)`, notice: action === "opened" ? "skip-title" : "none" };
  }
  return null;
}
