import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { ITEM_STATES, MAX_COMPACTIONS, MAX_DETAILS, MAX_ITEMS, MAX_MODELS, MAX_SESSIONS, MAX_STEPS, MAX_USAGE_SESSIONS, operatorOutputDir, stageReported, STAGES, type ContainerLifetime, type SessionRecord, type Stage, type StageReport, type Step } from "../runner/operator-progress.js";
import { containerEntry, linkContainers, NAME, pipeline, reviewUsage, stepSessions, type Transcript } from "./review-details.js";
import { DEFAULT_PRICES, type PriceTable } from "./prices.js";
import type { ReviewHistory } from "./review-history.js";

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
  /** Reports a stage the App runs itself: preparing the checkout, the static analysis, posting. */
  stage(stage: Stage, report: StageReport): void;
  /** Adds or changes a step the App runs itself within one of its stages: an engine of the static analysis. */
  step(id: string, patch: Partial<Step> & Pick<Step, "stage" | "label">): void;
  /** Keeps the runner's last progress and its containers' output before the runner's folder goes. */
  settle(): Promise<void>;
  finish(outcome: ReviewOutcome): void;
}

const containerName = z.string().regex(NAME);
const phaseId = z.string().regex(/^[A-Za-z0-9/._-]{1,160}$/);
const state = z.enum(["pending", "running", "done", "failed", "skipped"]);
const count = z.number().int().min(0).max(1e12);
const counts = z.object({ in: count.optional(), out: count.optional() }).strict();
const time = z.string().datetime();
const note = z.string().max(300);
const item = z.object({
  name: z.string().max(300), state: z.enum(ITEM_STATES).optional(), note: note.optional(), durationMs: count.optional(), counts: counts.optional(),
}).strict();
const details = z.array(z.object({ title: z.string().max(160), items: z.array(item).max(MAX_ITEMS) }).strict()).max(MAX_DETAILS);
const route = z.object({ harness: z.string().max(40), model: z.string().max(160).optional(), effort: z.string().max(20).optional(), effectiveEffort: z.string().max(20).optional() }).strict();
const share = z.number().min(0).max(1);
const modelTokens = z.object({
  model: z.string().max(160), input: count, cacheRead: count, cacheWrite: count, output: count, reasoning: count.optional(),
  contextWindow: count.optional(), peakContext: count.optional(),
}).strict();
const sessionUsage = z.object({
  harness: z.string().max(40), account: z.string().max(160).optional(), models: z.array(modelTokens).max(MAX_MODELS), unreported: z.literal(true).optional(),
  compactions: z.array(count).max(MAX_COMPACTIONS).optional(), weeklyQuota: z.object({ start: share, end: share }).strict().optional(),
}).strict();
const stageReport = z.object({ state: state.optional(), counts: counts.optional(), note: note.optional(), startedAt: time.optional(), finishedAt: time.optional(), details: details.optional() }).strict();
const step = z.object({
  id: phaseId,
  stage: z.enum(STAGES),
  label: z.string().max(160),
  state,
  parent: z.string().max(160).optional(),
  startedAt: time.optional(),
  finishedAt: time.optional(),
  durationMs: count.optional(),
  // kept by reviews from before `usage`: read, never shown
  tokens: z.object({ input: count, cachedInput: count, output: count }).strict().optional(),
  usage: z.array(sessionUsage).max(MAX_USAGE_SESSIONS).optional(),
  counts: counts.optional(),
  note: note.optional(),
  containers: z.array(containerName).max(20).optional(),
  route: route.optional(),
  sessions: z.number().int().min(1).max(MAX_SESSIONS).optional(),
}).strict();

// what the runner publishes (src/runner/operator-progress.ts): names, states, times, counts, routes and bounded notes;
// a note can quote a model's reason or a checkout path, so it is rendered as text
export const progressSchema = z.object({
  phases: z.array(phaseId).max(MAX_STEPS),
  containers: z.array(containerName).max(100),
  seen: z.array(z.object({ name: containerName, startedAt: time.optional(), finishedAt: time.optional(), route: route.optional() }).strict()).max(MAX_STEPS).default([]),
  plan: z.array(z.enum(STAGES)).max(STAGES.length).default([]),
  stages: z.partialRecord(z.enum(STAGES), stageReport).default({}),
  steps: z.array(step).max(MAX_STEPS).default([]),
});

type Progress = z.infer<typeof progressSchema>;
const emptyProgress: Progress = { phases: [], containers: [], seen: [], plan: [], stages: {}, steps: [] };
/** Finished reviews whose containers' last output is kept, newest first: each is bounded (`TAIL_BYTES` a container). */
const KEPT_OUTPUTS = 10;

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
  seen: Map<string, ContainerLifetime>;
  publishing: boolean;
  /** The stages the App runs itself, and their steps. */
  appStages: Partial<Record<Stage, StageReport>>;
  appSteps: Map<string, Step>;
  /** The runner's last progress, kept by `settle` once its folder is about to go. */
  final?: Progress;
  /** Its containers as `settle` last saw them, output included. */
  snapshot?: DescribedContainer[];
  /** Set once `settle` copied its output to the history: the runner's folder may go from then on. */
  kept?: boolean;
  result?: { outcome: ReviewOutcome; elapsedMs: number; reason?: string; finishedAt: string };
  /** Read back from the review history: the instance that ran it. */
  restored?: string;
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
export type DescribeContainers = (names: string[], outputDir?: string) => Promise<DescribedContainer[]>;
type DescribedContainer = { name: string; output?: unknown; startedAt?: string; finishedAt?: string };
type StoredDetails = { final?: Progress; appStages?: Partial<Record<Stage, StageReport>>; appSteps?: Step[]; snapshot?: DescribedContainer[] };

const DAY_MS = 24 * 60 * 60 * 1000;
const withoutRefs = (output: Transcript): Transcript => ({ ...output, entries: output.entries.map(({ ref: _ref, ...entry }) => entry) });

export class ReviewActivity {
  constructor(
    private readonly describe: DescribeContainers = async (names) => names.map((name) => ({ name })),
    /** The model price table the details' cost estimates use: the configuration's, as it now stands. */
    private readonly prices: () => PriceTable = () => DEFAULT_PRICES,
  ) {}

  private readonly records = new Map<string, ReviewRecord>();
  private readonly retrying = new Set<string>();
  private readonly totals = { succeeded: 0, failed: 0, cancelled: 0, skipped: 0 };
  private durationMs = 0;
  private history?: ReviewHistory;

  /** Keeps finished reviews on disk from now on, and shows those every instance kept, after pruning old ones. */
  async remember(history: ReviewHistory): Promise<void> {
    await history.prune();
    this.history = history;
    // a long-running instance drops old reviews from the disk too, not only at its start
    setInterval(() => void history.prune().catch(() => {}), DAY_MS).unref();
    await this.restore();
  }

  /** The finished reviews any instance kept since the last look: a peer may still be finishing its own. */
  private async restore(): Promise<void> {
    if (!this.history) return;
    for (const row of await this.history.read()) {
      if (this.records.has(row.id)) continue;
      this.records.set(row.id, {
        id: row.id, review: row.review, startedAt: row.startedAt, start: 0, abort: new AbortController(), retry: undefined,
        containers: new Set(), seen: new Map(), publishing: false, appStages: {}, appSteps: new Map(),
        result: { outcome: outcomes.includes(row.outcome as ReviewOutcome) ? row.outcome as ReviewOutcome : "failed", elapsedMs: row.elapsedMs, finishedAt: row.finishedAt, ...(row.reason ? { reason: row.reason } : {}) },
        restored: row.instance,
      });
    }
    this.forget();
  }

  /** Finished reviews leave the list by age when they are kept on disk, else past the newest 100. */
  private forget(): void {
    const finished = [...this.records.values()].filter((item) => item.result);
    if (!this.history) {
      if (finished.length > 100) this.records.delete(finished[0]!.id);
      return;
    }
    const cutoff = Date.now() - this.history.retentionMs();
    for (const item of finished) if (Date.parse(item.result!.finishedAt) < cutoff) this.records.delete(item.id);
  }

  start({ repo, pr, headSha, action }: ReviewIdentity, retry?: () => Promise<boolean>): ActiveReview {
    const id = randomUUID();
    const abort = new AbortController();
    const record: ReviewRecord = {
      id, review: { repo, pr, headSha, action }, startedAt: new Date().toISOString(), start: performance.now(),
      abort, retry, containers: new Set(), seen: new Map(), publishing: false, appStages: {}, appSteps: new Map(),
    };
    this.records.set(id, record);
    let skipReason: string | undefined;
    return {
      id,
      signal: abort.signal,
      skipBecause: (reason) => { skipReason = reason; },
      trackProgress: (path) => { record.progressFile = path; },
      trackContainer: (name) => {
        record.containers.add(name);
        record.seen.set(name, { startedAt: new Date().toISOString() });
        return () => {
          record.containers.delete(name);
          record.seen.get(name)!.finishedAt = new Date().toISOString();
        };
      },
      beginPublication: () => { abort.signal.throwIfAborted(); record.publishing = true; },
      stage: (stage, report) => { record.appStages[stage] = stageReported(record.appStages[stage], report); },
      step: (stepId, patch) => {
        if (!record.appSteps.has(stepId) && record.appSteps.size >= MAX_STEPS) return;
        record.appSteps.set(stepId, { state: "pending", ...record.appSteps.get(stepId), ...patch, ...(patch.note === undefined ? {} : { note: patch.note.slice(0, 300) }), id: stepId });
      },
      settle: async () => {
        if (!record.progressFile || record.final) return;
        record.final = await this.current(record);
        // the copy first: a transcript that fails to read loses its snapshot, not the history's copy
        await this.history?.keepOutput(record.id, operatorOutputDir(record.progressFile)).then(() => { record.kept = true; }, () => {});
        record.snapshot = await this.containers(record, operatorOutputDir(record.progressFile)).catch(() => undefined);
        // only the newest finished reviews keep their output
        const kept = [...this.records.values()].filter((item) => item.snapshot && item !== record);
        for (const old of kept.slice(0, 1 - KEPT_OUTPUTS)) old.snapshot = old.snapshot!.map(({ output: _output, ...rest }) => rest);
      },
      finish: (outcome) => {
        if (record.result) return;
        const elapsedMs = performance.now() - record.start;
        record.result = { outcome, elapsedMs, finishedAt: new Date().toISOString(), ...(outcome === "skipped" && skipReason ? { reason: skipReason } : {}) };
        // a skip is decided while preparing: that stage ended, it did not fail
        if (outcome === "skipped" && record.appStages.prepare?.state === "running") {
          record.appStages.prepare = stageReported(record.appStages.prepare, { state: "done", note: `review skipped${skipReason ? `: ${skipReason}` : ""}`.slice(0, 300) });
        }
        this.totals[outcome]++;
        this.durationMs += elapsedMs;
        this.records.delete(id);
        this.records.set(id, record);
        try {
          this.history?.save(
            { id, review: record.review, startedAt: record.startedAt, finishedAt: record.result.finishedAt, elapsedMs: Math.round(elapsedMs), outcome, ...(record.result.reason ? { reason: record.result.reason } : {}), instance: this.history.instance },
            // the output stays in the copied files, read again when asked for
            { final: record.final, appStages: record.appStages, appSteps: [...record.appSteps.values()], snapshot: record.snapshot?.map(({ output: _output, ...rest }) => rest) },
          );
        } catch {
          // a full disk loses the review's history, never the review
        }
        this.forget();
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

  /** The runner's progress, and every container it names joins the review's. */
  private async current(record: ReviewRecord): Promise<Progress> {
    if (record.final) return record.final;
    const current = await progress(record.result ? undefined : record.progressFile);
    for (const { name, ...lifetime } of current.seen) record.seen.set(name, { ...record.seen.get(name), ...lifetime });
    for (const name of current.containers) if (!record.seen.has(name)) record.seen.set(name, {});
    return current;
  }

  /** The review's containers as the runtime describes them; a removed one keeps the times its review saw it. */
  private async containers(record: ReviewRecord, outputDir?: string): Promise<DescribedContainer[]> {
    return (await this.describe([...record.seen.keys()], outputDir)).map((item) => ({ ...record.seen.get(item.name), ...item }));
  }

  private async view(record: ReviewRecord, read?: Progress) {
    const current = record.result ? emptyProgress : read ?? await this.current(record);
    return {
      id: record.id,
      ...record.review,
      // another instance may have run it, and the dashboard shows it once
      ...(record.restored ? { instance: record.restored, restored: true } : {}),
      status: record.result?.outcome ?? (record.abort.signal.aborted ? "cancelling" : "running"),
      ...(record.result?.reason ? { reason: record.result.reason } : {}),
      startedAt: record.startedAt,
      elapsedMs: Math.round(record.result?.elapsedMs ?? performance.now() - record.start),
      phases: current.phases,
      containers: [...record.containers, ...current.containers],
      canCancel: this.canCancel(record),
      canRetry: Boolean(record.result && record.result.outcome !== "skipped" && record.retry && !this.prBusy(record.review)),
    };
  }

  async list() {
    await this.restore();
    return Promise.all([...this.records.values()].reverse().map((record) => this.view(record)));
  }

  /**
   * One review: its pipeline's stages and steps, and every container it started with its state and output. A finished
   * review shows what `settle` kept; its containers are gone (each is started with --rm).
   */
  async details(id: string) {
    await this.restore();
    const record = this.records.get(id);
    if (!record) return undefined;
    // a finished review's details come from the history when it keeps them: its output there is the whole copy
    const stored = record.result && this.history ? await this.history.details(id) as StoredDetails | undefined : undefined;
    const current = stored?.final ?? await this.current(record);
    const view = await this.view(record, current);
    const appSteps = stored ? stored.appSteps ?? [] : [...record.appSteps.values()];
    const stages = pipeline({ plan: current.plan, stages: { ...current.stages, ...(stored?.appStages ?? record.appStages) }, steps: [...appSteps, ...current.steps], finished: Boolean(record.result), prices: this.prices() });
    let containers: DescribedContainer[];
    if (stored?.snapshot) {
      const outputs = new Map((await this.describe(stored.snapshot.map((item) => item.name), this.history!.output(id))).map((item) => [item.name, item.output]));
      containers = stored.snapshot.map((item) => ({ ...item, state: "removed", ...(outputs.get(item.name) ? { output: outputs.get(item.name) } : {}) }));
    } else {
      containers = record.result && record.snapshot
        // without a history no file is left to read a whole entry from
        ? record.snapshot.map((item) => ({ ...item, state: "removed", ...(item.output && !this.history ? { output: withoutRefs(item.output as Transcript) } : {}) }))
        : await this.containers(record, record.result || !record.progressFile ? undefined : operatorOutputDir(record.progressFile));
    }
    return { ...view, stages, ...reviewUsage(stages), containers: linkContainers(containers, stages) };
  }

  /**
   * Where a review's output files are: the runner's folder while it runs, the history's copy once settled; nowhere
   * once the review is older than the history keeps.
   */
  private outputDir(record: ReviewRecord): string | undefined {
    if (!record.result && !record.kept) return record.progressFile ? operatorOutputDir(record.progressFile) : undefined;
    if (!this.history || (record.result && Date.parse(record.result.finishedAt) < Date.now() - this.history.retentionMs())) return undefined;
    return this.history.output(record.id);
  }

  /** The whole text of one transcript entry (`Entry.ref`), read again from the review's output on demand. */
  async entry(id: string, container: string, ref: string): Promise<{ text: string } | undefined> {
    const record = this.records.get(id) ?? (await this.restore(), this.records.get(id));
    const dir = record && this.outputDir(record);
    const text = dir ? await containerEntry(dir, container, ref) : undefined;
    return text === undefined ? undefined : { text };
  }

  /** The inputs and submission of each session of one step (`SessionRecord`), on demand. */
  async sessions(id: string, step: string): Promise<{ sessions: SessionRecord[] } | undefined> {
    if (!phaseId.safeParse(step).success) return undefined;
    const record = this.records.get(id) ?? (await this.restore(), this.records.get(id));
    const dir = record && this.outputDir(record);
    const sessions = dir ? await stepSessions(dir, step) : undefined;
    return sessions ? { sessions } : undefined;
  }

  cancel(id: string): ControlResult {
    const record = this.records.get(id);
    // another instance ran a restored review: the dashboard asks that one
    if (!record || record.restored) return "missing";
    if (!this.canCancel(record)) return "conflict";
    record.abort.abort(new Error("cancelled by the instance operator"));
    return "accepted";
  }

  async retry(id: string): Promise<ControlResult> {
    const record = this.records.get(id);
    if (!record || record.restored) return "missing";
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
      const current = await this.current(record);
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
