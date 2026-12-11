import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";

const outcomes = ["succeeded", "failed", "cancelled", "skipped"] as const;
export type ReviewOutcome = typeof outcomes[number];
export type ControlResult = "accepted" | "missing" | "conflict" | "unavailable";

interface ReviewIdentity {
  repo: string;
  pr: number;
  headSha: string;
  action: string;
}

export interface ActiveReview {
  id: ReturnType<typeof randomUUID>;
  signal: AbortSignal;
  trackProgress(path: string): void;
  trackContainer(name: string): () => void;
  beginPublication(): void;
  /** Why the review is skipped: the reason a later `finish("skipped")` records. */
  skipBecause(reason: string): void;
  finish(outcome: ReviewOutcome): void;
}

const progressSchema = z.object({
  phases: z.array(z.string().regex(/^[a-z0-9/-]{1,100}$/)).max(100),
  containers: z.array(z.string().regex(/^leveret-[a-z0-9-]{1,100}$/)).max(100),
});

type Progress = z.infer<typeof progressSchema>;
const emptyProgress: Progress = { phases: [], containers: [] };

interface ReviewRecord {
  id: string;
  review: ReviewIdentity;
  startedAt: string;
  start: number;
  abort: AbortController;
  retry: (() => Promise<boolean>) | undefined;
  progressFile?: string;
  containers: Set<string>;
  publishing: boolean;
  result?: { outcome: ReviewOutcome; elapsedMs: number; reason?: string };
}

async function progress(path?: string): Promise<Progress> {
  if (!path) return emptyProgress;
  try {
    return progressSchema.parse(JSON.parse(await readFile(path, "utf8")));
  } catch {
    // The runner may be starting up or cleaning up its private work directory.
    return emptyProgress;
  }
}

const prKey = ({ repo, pr }: ReviewIdentity): string => `${repo.toLowerCase()}#${pr}`;

export class ReviewActivity {
  private readonly records = new Map<string, ReviewRecord>();
  private readonly retrying = new Set<string>();
  private readonly totals = { succeeded: 0, failed: 0, cancelled: 0, skipped: 0 };
  private durationMs = 0;

  start({ repo, pr, headSha, action }: ReviewIdentity, retry?: () => Promise<boolean>): ActiveReview {
    const id = randomUUID();
    const abort = new AbortController();
    const record: ReviewRecord = {
      id, review: { repo, pr, headSha, action }, startedAt: new Date().toISOString(), start: performance.now(),
      abort, retry, containers: new Set(), publishing: false,
    };
    this.records.set(id, record);
    let skipReason: string | undefined;
    return {
      id,
      signal: abort.signal,
      skipBecause: (reason) => { skipReason = reason; },
      trackProgress: (path) => { record.progressFile = path; },
      trackContainer: (name) => { record.containers.add(name); return () => { record.containers.delete(name); }; },
      beginPublication: () => { abort.signal.throwIfAborted(); record.publishing = true; },
      finish: (outcome) => {
        if (record.result) return;
        const elapsedMs = performance.now() - record.start;
        record.result = { outcome, elapsedMs, ...(outcome === "skipped" && skipReason ? { reason: skipReason } : {}) };
        this.totals[outcome]++;
        this.durationMs += elapsedMs;
        this.records.delete(id);
        this.records.set(id, record);
        const finished = [...this.records.values()].filter((item) => item.result);
        if (finished.length > 100) this.records.delete(finished[0]!.id);
      },
    };
  }

  private canCancel(record: ReviewRecord): boolean {
    return !record.result && !record.publishing && !record.abort.signal.aborted;
  }

  private prBusy(review: ReviewIdentity): boolean {
    return this.retrying.has(prKey(review)) || this.hasRunning(review);
  }

  hasRunning(review: ReviewIdentity): boolean {
    return [...this.records.values()].some((record) => !record.result && prKey(record.review) === prKey(review));
  }

  async list() {
    return Promise.all([...this.records.values()].reverse().map(async (record) => {
      const current = await progress(record.result ? undefined : record.progressFile);
      return {
        id: record.id,
        ...record.review,
        status: record.result?.outcome ?? (record.abort.signal.aborted ? "cancelling" : "running"),
        ...(record.result?.reason ? { reason: record.result.reason } : {}),
        startedAt: record.startedAt,
        elapsedMs: Math.round(record.result?.elapsedMs ?? performance.now() - record.start),
        phases: current.phases,
        containers: [...record.containers, ...current.containers],
        canCancel: this.canCancel(record),
        canRetry: Boolean(record.result && record.result.outcome !== "skipped" && record.retry && !this.prBusy(record.review)),
      };
    }));
  }

  cancel(id: string): ControlResult {
    const record = this.records.get(id);
    if (!record) return "missing";
    if (!this.canCancel(record)) return "conflict";
    record.abort.abort(new Error("cancelled by the instance operator"));
    return "accepted";
  }

  async retry(id: string): Promise<ControlResult> {
    const record = this.records.get(id);
    if (!record) return "missing";
    const key = prKey(record.review);
    if (!record.result || this.prBusy(record.review)) return "conflict";
    if (!record.retry || record.result.outcome === "skipped") return "unavailable";
    this.retrying.add(key);
    try {
      if (await record.retry()) return "accepted";
      record.retry = undefined;
      return "unavailable";
    } catch {
      return "unavailable";
    } finally {
      this.retrying.delete(key);
    }
  }

  async metrics(): Promise<string> {
    const active = [...this.records.values()].filter((record) => !record.result);
    const running = await Promise.all(active.map(async (record) => {
      const current = await progress(record.progressFile);
      return { phases: current.phases.length, containers: record.containers.size + current.containers.length };
    }));
    const count = outcomes.reduce((sum, outcome) => sum + this.totals[outcome], 0);
    return [
      "# HELP leveret_reviews_active Reviews currently running or cancelling.",
      "# TYPE leveret_reviews_active gauge",
      `leveret_reviews_active ${running.length}`,
      "# HELP leveret_review_phases_active Review phases currently running.",
      "# TYPE leveret_review_phases_active gauge",
      `leveret_review_phases_active ${running.reduce((sum, review) => sum + review.phases, 0)}`,
      "# HELP leveret_review_containers_active Tracked containers for running reviews.",
      "# TYPE leveret_review_containers_active gauge",
      `leveret_review_containers_active ${running.reduce((sum, review) => sum + review.containers, 0)}`,
      "# HELP leveret_reviews_completed_total Reviews finished since the server started, by outcome.",
      "# TYPE leveret_reviews_completed_total counter",
      ...outcomes.map((outcome) => `leveret_reviews_completed_total{outcome="${outcome}"} ${this.totals[outcome]}`),
      "# HELP leveret_review_duration_seconds Elapsed time of completed reviews.",
      "# TYPE leveret_review_duration_seconds summary",
      `leveret_review_duration_seconds_count ${count}`,
      `leveret_review_duration_seconds_sum ${this.durationMs / 1000}`,
      "",
    ].join("\n");
  }
}
