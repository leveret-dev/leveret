import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { OPERATOR_OUTPUT_DIR } from "../runner/operator-progress.js";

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
  /** Every container the review started, removed ones included, for its details view. */
  seen: Set<string>;
  publishing: boolean;
  result?: { outcome: ReviewOutcome; elapsedMs: number };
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

/** Describes a review's containers for its details view (src/app/review-details.ts `describeContainers`). */
export type DescribeContainers = (names: string[], outputDir?: string) => Promise<unknown[]>;

export class ReviewActivity {
  constructor(private readonly describe: DescribeContainers = async (names) => names.map((name) => ({ name }))) {}

  private readonly records = new Map<string, ReviewRecord>();
  private readonly retrying = new Set<string>();
  private readonly totals = { succeeded: 0, failed: 0, cancelled: 0, skipped: 0 };
  private durationMs = 0;

  start({ repo, pr, headSha, action }: ReviewIdentity, retry?: () => Promise<boolean>): ActiveReview {
    const id = randomUUID();
    const abort = new AbortController();
    const record: ReviewRecord = {
      id, review: { repo, pr, headSha, action }, startedAt: new Date().toISOString(), start: performance.now(),
      abort, retry, containers: new Set(), seen: new Set(), publishing: false,
    };
    this.records.set(id, record);
    return {
      id,
      signal: abort.signal,
      trackProgress: (path) => { record.progressFile = path; },
      trackContainer: (name) => { record.containers.add(name); record.seen.add(name); return () => { record.containers.delete(name); }; },
      beginPublication: () => { abort.signal.throwIfAborted(); record.publishing = true; },
      finish: (outcome) => {
        if (record.result) return;
        const elapsedMs = performance.now() - record.start;
        record.result = { outcome, elapsedMs };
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

  private async view(record: ReviewRecord) {
    const current = await progress(record.result ? undefined : record.progressFile);
    for (const name of current.containers) record.seen.add(name);
    return {
      id: record.id,
      ...record.review,
      status: record.result?.outcome ?? (record.abort.signal.aborted ? "cancelling" : "running"),
      startedAt: record.startedAt,
      elapsedMs: Math.round(record.result?.elapsedMs ?? performance.now() - record.start),
      phases: current.phases,
      containers: [...record.containers, ...current.containers],
      canCancel: this.canCancel(record),
      canRetry: Boolean(record.result && record.retry && !this.prBusy(record.review)),
    };
  }

  async list() {
    return Promise.all([...this.records.values()].reverse().map((record) => this.view(record)));
  }

  /** One review with every container it started; their output while it runs (the runner's folder goes with it). */
  async details(id: string) {
    const record = this.records.get(id);
    if (!record) return undefined;
    const view = await this.view(record);
    const outputDir = record.progressFile && !record.result ? join(dirname(record.progressFile), OPERATOR_OUTPUT_DIR) : undefined;
    return { ...view, containers: await this.describe([...record.seen], outputDir) };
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
    if (!record.retry) return "unavailable";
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
      for (const name of current.containers) record.seen.add(name);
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
