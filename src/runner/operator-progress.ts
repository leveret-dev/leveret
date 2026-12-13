import { AsyncLocalStorage } from "node:async_hooks";
import { appendFileSync, mkdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PassThrough, pipeline } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import { liveContainerNames, onContainerStarted } from "./container.js";
import type { ProcessLauncher } from "./harness.js";

/** A review's pipeline stages, in order. Which run depends on the discovery mode (`STAGE_PLANS`). */
export const STAGES = ["prepare", "analysis", "select", "lenses", "identity", "grouping", "truth", "gate", "review", "discovery", "verify", "suggest", "publish"] as const;
export type Stage = typeof STAGES[number];
export type StepState = "pending" | "running" | "done" | "failed" | "skipped";

/** The stages the runner reports for each discovery mode; the App adds `prepare`, `analysis` and `publish`. */
export const STAGE_PLANS: Record<string, Stage[]> = {
  lenses: ["select", "lenses", "identity", "grouping", "truth", "gate", "verify", "suggest"],
  single: ["review", "verify"],
  legs: ["discovery", "verify"],
};

/** A stage's report with `report` applied: running stamps its start, an end its finish, and counts add up. */
export function stageReported(current: StageReport = {}, report: StageReport): StageReport {
  const time = report.state === "running" ? { startedAt: now() } : report.state && report.state !== "pending" ? { finishedAt: now() } : {};
  return {
    ...current, ...time, ...report,
    ...(current.counts || report.counts ? { counts: { ...current.counts, ...report.counts } } : {}),
    ...(report.note === undefined ? {} : { note: report.note.slice(0, 300) }),
    ...(report.details ? { details: boundDetails(report.details) } : {}),
  };
}

/** When a container was first and last seen running, as the runner sampled it, and the route of the session it served. */
export interface ContainerLifetime { startedAt?: string; finishedAt?: string; route?: Route }

/** Counts into and out of a stage or step: findings, causes, lenses. */
export interface Counts { in?: number; out?: number }
/**
 * One model's tokens in a session: input excludes the cache reads and writes, output includes the reasoning. The context
 * window it ran with and the largest prompt one call sent are unset when the harness does not report them.
 */
export interface ModelTokens { model: string; input: number; cacheRead: number; cacheWrite: number; output: number; reasoning?: number; contextWindow?: number; peakContext?: number }
/**
 * One session's usage: its harness and account, its tokens per model, the context size before each compaction and the
 * share of its account's weekly quota (0 to 1) as it first and last reported it; each unset when the harness does not
 * report it.
 */
/** One session's usage; `unreported` when its harness reported no counts, which then read zero. */
export interface SessionUsage { harness: string; account?: string; models: ModelTokens[]; unreported?: true; compactions?: number[]; weeklyQuota?: { start: number; end: number } }
/** At most this many sessions a step's usage lists, models a session and compactions a session. */
export const MAX_USAGE_SESSIONS = 100;
export const MAX_MODELS = 10;
export const MAX_COMPACTIONS = 100;
/** A token count the App reads: a whole number from 0 to 10^12. */
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= 1e12;
const isShare = (value: unknown): value is number => typeof value === "number" && value >= 0 && value <= 1;
/**
 * Within what the App reads, whatever a harness reported: a snapshot the App cannot parse loses every step. A count
 * that is not one leaves its session unreported; an optional figure that is not one is dropped.
 */
const boundUsage = (usage: readonly SessionUsage[]): SessionUsage[] => usage.slice(-MAX_USAGE_SESSIONS).map((session) => {
  const models = session.models.slice(0, MAX_MODELS);
  const counted = models.every((item) => isCount(item.input) && isCount(item.cacheRead) && isCount(item.cacheWrite) && isCount(item.output));
  const quota = session.weeklyQuota;
  return {
    harness: String(session.harness).slice(0, 40),
    ...(session.account === undefined ? {} : { account: String(session.account).slice(0, 160) }),
    models: models.map((item) => ({
      model: String(item.model).slice(0, 160),
      ...(counted ? { input: item.input, cacheRead: item.cacheRead, cacheWrite: item.cacheWrite, output: item.output } : { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }),
      ...(counted && isCount(item.reasoning) ? { reasoning: item.reasoning } : {}),
      ...(isCount(item.contextWindow) ? { contextWindow: item.contextWindow } : {}),
      ...(isCount(item.peakContext) ? { peakContext: item.peakContext } : {}),
    })),
    ...(session.unreported || !counted ? { unreported: true as const } : {}),
    ...(session.compactions ? { compactions: session.compactions.filter(isCount).slice(0, MAX_COMPACTIONS) } : {}),
    ...(quota && isShare(quota.start) && isShare(quota.end) ? { weeklyQuota: { start: quota.start, end: quota.end } } : {}),
  };
});

/** The model a session ran on: its harness, its model (unset: the harness's default), the effort asked for and the one it ran at. */
export interface Route { harness: string; model?: string; effort?: string; effectiveEffort?: string }
/** Within what the App reads: a model name is operator configuration, with no bound of its own. */
const boundRoute = ({ harness, model, effort, effectiveEffort }: Route): Route => ({
  harness: harness.slice(0, 40),
  ...(model === undefined ? {} : { model: model.slice(0, 160) }),
  ...(effort === undefined ? {} : { effort: effort.slice(0, 20) }),
  ...(effectiveEffort === undefined ? {} : { effectiveEffort: effectiveEffort.slice(0, 20) }),
});

/** What became of one item a stage or step handled: a lens chosen, an engine run, a comment posted, a finding withheld. */
export const ITEM_STATES = ["chosen", "skipped", "done", "failed", "posted", "updated", "withheld", "kept"] as const;
export type ItemState = typeof ITEM_STATES[number];
/** One item of a detail: its name, what became of it and why, how long it took, and its counts. */
export interface DetailItem { name: string; state?: ItemState; note?: string; durationMs?: number; counts?: Counts }
/**
 * What the host did in a stage or step, item by item, under a title ("Lenses", "Engines", "Comments"): the host writes
 * every field, except a lens's skip reason when a selection session gave it (bounded model output, rendered as text).
 */
export interface Detail { title: string; items: DetailItem[] }
/** At most this many details a stage or step, and items a detail. */
export const MAX_DETAILS = 10;
export const MAX_ITEMS = 300;
/** Within what the App reads (src/app/activity.ts): a field past its bound would void the whole progress. */
export const boundDetails = (details: readonly Detail[]): Detail[] => details.slice(0, MAX_DETAILS).map(({ title, items }) => ({
  title: title.slice(0, 160),
  items: [
    ...items.slice(0, items.length > MAX_ITEMS ? MAX_ITEMS - 1 : MAX_ITEMS).map((item) => ({ ...item, name: item.name.slice(0, 300), ...(item.note === undefined ? {} : { note: item.note.slice(0, 300) }) })),
    // a cut list says so: its rows are not the whole
    ...(items.length > MAX_ITEMS ? [{ name: `${items.length - MAX_ITEMS + 1} more not shown` }] : []),
  ],
}));

/** One task of the pipeline: a model session (a phase) or a step the host runs itself. Never prompt or model text. */
export interface Step {
  id: string;
  stage: Stage;
  label: string;
  state: StepState;
  /** The step this one belongs to, in reviews recorded while each lens had a pre-walk scout. */
  parent?: string;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  /** Each session's usage, once it ended. */
  usage?: SessionUsage[];
  counts?: Counts;
  /** A short reason the host wrote: why a lens was skipped, why a stage did not run. */
  note?: string;
  /** The containers that served it. */
  containers?: string[];
  /** The route of its last session; a host step has none. */
  route?: Route;
  /** How many sessions it ran: each one's inputs are kept (`SessionRecord`), numbered from 1. */
  sessions?: number;
}

/** What the runner says of a whole stage; its state and duration otherwise come from its steps. */
export interface StageReport { state?: StepState; counts?: Counts; note?: string; startedAt?: string; finishedAt?: string; details?: Detail[] }

/** At most this many steps are reported: a review runs a few dozen. */
export const MAX_STEPS = 300;

const now = (): string => new Date().toISOString();

/**
 * One session's inputs and output, as the runner gave and got them, for the operator dashboard: the turn prompt, the
 * files Leveret placed in its home and working directory, the schema of its `leveret_submit_phase`, and what it
 * submitted. Reviewed-checkout content: kept beside the harness output (mode 0600), never logged.
 */
export interface SessionRecord {
  step: string;
  /** The runner gives its attempt within the phase; the record keeps the session's number within its step, from 1. */
  attempt: number;
  container: string;
  route: Route;
  startedAt: string;
  /** The turn prompt as the harness got it: the phase's instructions and input, after the standing instructions when no file carries them. */
  prompt: string;
  /** Each file Leveret placed, by its path in the container (`~` is the session's home), with its text: a trailing `/` marks a directory, kept empty. */
  files: Array<{ path: string; text: string }>;
  /** The JSON Schema of the session's `leveret_submit_phase`. */
  schema: unknown;
  /** What the session submitted, as it sent it, once it did. */
  result?: unknown;
}

/** Bounds on a session record's parts, in characters; `SESSION_BYTES` bounds the whole file. */
const PROMPT_CHARS = 1 << 20;
const FILE_CHARS = 64 << 10;
const JSON_CHARS = 512 << 10;
/** Below the history's 4 MiB a file (`OUTPUT_FILE_BYTES`), which keeps a record whole or not at all. */
export const SESSION_BYTES = (4 << 20) - (64 << 10);
/** The most sessions a step's records number. */
export const MAX_SESSIONS = 1000;
const bound = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max)}\n[${text.length - max} more characters were not kept]` : text);
/** A JSON value past `max` characters is kept as its cut text. */
const boundJson = (value: unknown, max: number): unknown => {
  const text = JSON.stringify(value) ?? "null";
  return text.length > max ? bound(text, max) : value;
};
/**
 * A record's file text, within `SESSION_BYTES`: characters are not bytes (multi-byte text, JSON escapes), so each
 * part's bound halves until the whole fits.
 */
export function sessionText(record: SessionRecord): string {
  for (let scale = 1; ; scale /= 2) {
    const text = JSON.stringify({
      ...record,
      route: boundRoute(record.route),
      prompt: bound(record.prompt, Math.floor(PROMPT_CHARS * scale)),
      files: record.files.slice(0, 20).map((item) => ({ path: item.path.slice(0, 300), text: bound(item.text, Math.floor(FILE_CHARS * scale)) })),
      schema: boundJson(record.schema, Math.floor(JSON_CHARS * scale)),
      ...(record.result === undefined ? {} : { result: boundJson(record.result, Math.floor(JSON_CHARS * scale)) }),
    });
    // at 1/64 every part is a few thousand characters: at most 6 bytes each (an escaped control character) fits
    if (Buffer.byteLength(text) <= SESSION_BYTES || scale < 1 / 64) return text;
  }
}

/** The file a session's record goes to, beside the harness output: `session.<step>.<attempt>.json`. */
export const sessionFile = (step: string, attempt: number): string => `session.${encodeURIComponent(step)}.${attempt}.json`;
export const SESSION_FILE = /^session\.[A-Za-z0-9%._-]{1,500}\.[1-9]\d{0,3}\.json$/;

/** Where a phase's step goes, by the runner's phase names (`runLenses`, `runReview`). */
export function phaseStep(phase: string): Pick<Step, "stage" | "label"> {
  const match = /^(lens|merge|probe|gate|suggest|discovery)-(.+)$/.exec(phase);
  if (phase === "select") return { stage: "select", label: "lens selection" };
  if (phase === "merge") return { stage: "grouping", label: "grouping" };
  if (phase === "review" || phase === "verify") return { stage: phase, label: phase };
  if (!match) return { stage: "verify", label: phase };
  const [, kind, rest] = match as unknown as [string, string, string];
  if (kind === "lens") return { stage: "lenses", label: rest };
  if (kind === "merge") return { stage: "grouping", label: `grouping ${rest}` };
  if (kind === "probe") return { stage: "truth", label: `truth ${rest}` };
  if (kind === "gate") return { stage: "gate", label: `gate ${rest}` };
  if (kind === "suggest") return { stage: "suggest", label: `fixes ${rest}` };
  return { stage: "discovery", label: rest };
}

/**
 * Publishes the review's progress in the App's private work directory: running phases and live containers (the
 * dashboard's list), every container started, and the pipeline's stages and steps (the details view). Only names,
 * states, times, counts and notes: never a prompt. The host writes the notes, except a lens's skip reason when a
 * selection session gave it (bounded model output, rendered as text).
 */
export function operatorProgress(path: string | undefined) {
  let usageOf: (phase: string) => SessionUsage[] = () => [];
  const phases = new Map<string, number>();
  // every container the review started, with when it was first and last seen live: the runtime forgets a removed one
  const seen = new Map<string, ContainerLifetime>();
  const see = (name: string): void => { if (!seen.has(name) && seen.size < MAX_STEPS) seen.set(name, { startedAt: now() }); };
  const steps = new Map<string, Step>();
  // each session's number within its step, by when and where it started: its inputs and its result share a file
  const numbered = new Map<string, number>();
  const sessionsOf = new Map<string, number>();
  /** Notes a container that serves a step: at most 20 a step, as the App reads. */
  const attach = (id: string, name: string): void => {
    const current = steps.get(id);
    if (current && !current.containers?.includes(name) && (current.containers?.length ?? 0) < 20) current.containers = [...current.containers ?? [], name];
  };
  const stages: Partial<Record<Stage, StageReport>> = {};
  let plan: Stage[] = [];
  const flush = () => {
    if (!path) return;
    try {
      const containers = liveContainerNames();
      const live = new Set(containers);
      for (const name of containers) see(name);
      for (const [name, lifetime] of seen) if (!lifetime.finishedAt && !live.has(name)) lifetime.finishedAt = now();
      // a running phase's ended attempts count before the phase ends: a retry can run long
      for (const [id, current] of steps) {
        if (current.state !== "running") continue;
        const usage = usageOf(id);
        if (usage.length) current.usage = boundUsage(usage);
      }
      const tmp = `${path}.tmp`;
      writeFileSync(tmp, JSON.stringify({ phases: [...phases.keys()], containers, seen: [...seen].map(([name, lifetime]) => ({ name, ...lifetime })), plan, stages, steps: [...steps.values()] }), { mode: 0o600 });
      renameSync(tmp, path);
    } catch {
      // Operator visibility never determines whether a review can run.
    }
  };
  const timer = path ? setInterval(flush, 1000).unref() : undefined;
  // a container that ends between two flushes is still one the review started; one a phase starts (its harness, its
  // egress proxy, its code intelligence, a project command) serves that phase's step
  const unsubscribe = path ? onContainerStarted((name) => {
    see(name);
    attach(operatorPhase.getStore() ?? "", name);
  }) : undefined;
  flush();
  const step = (id: string, patch: Partial<Step> & Pick<Step, "stage" | "label">): void => {
    if (!path) return;
    const current = steps.get(id);
    if (!current && steps.size >= MAX_STEPS) return;
    steps.set(id, { state: "pending", ...current, ...patch, ...(patch.note === undefined ? {} : { note: patch.note.slice(0, 300) }), id });
  };
  const finishStep = (id: string, state: StepState, started: number): void => {
    const current = steps.get(id);
    if (!current) return;
    current.state = state;
    current.finishedAt = now();
    current.durationMs = (current.durationMs ?? 0) + Math.round(performance.now() - started);
    const usage = usageOf(id);
    if (usage.length) current.usage = boundUsage(usage);
  };
  return {
    /** Where a finished phase's usage comes from: the review's usage ledger. */
    usage(source: (phase: string) => SessionUsage[]): void { usageOf = source; },
    /** The runner's stages for this review, in order; each is pending until a step or report moves it. */
    plan(next: Stage[]): void { plan = next; flush(); },
    /** Reports on a whole stage: its counts, a note, or a state its steps cannot show (skipped, or done with no session). */
    stage(stage: Stage, report: StageReport): void {
      if (!path) return;
      stages[stage] = stageReported(stages[stage], report);
      flush();
    },
    /** Adds or changes a step the host runs or decides itself (a lens selection skipped, its counts). */
    step(id: string, patch: Partial<Step> & Pick<Step, "stage" | "label">): void { step(id, patch); flush(); },
    /** Notes the container that serves a running phase. */
    container(phase: string, name: string): void {
      attach(phase, name);
      see(name);
    },
    /**
     * Records a session of a running phase: its route on the step, and its inputs (and later its result) in its own
     * file beside the harness output. Best effort, as all of this is.
     */
    session(record: SessionRecord): void {
      // a step past MAX_STEPS has no view to open its records from
      if (!path || !steps.has(record.step)) return;
      const key = `${record.step}\0${record.container}\0${record.startedAt}\0${record.attempt}`;
      let number = numbered.get(key);
      if (number === undefined) {
        number = (sessionsOf.get(record.step) ?? 0) + 1;
        if (number > MAX_SESSIONS || numbered.size >= MAX_STEPS * 10) return;
        sessionsOf.set(record.step, number);
        numbered.set(key, number);
      }
      const route = boundRoute(record.route);
      const current = steps.get(record.step)!;
      current.route = route;
      current.sessions = Math.max(current.sessions ?? 0, number);
      see(record.container);
      const lifetime = seen.get(record.container);
      if (lifetime) lifetime.route = route;
      try {
        const dir = operatorOutputDir(path);
        mkdirSync(dir, { recursive: true, mode: 0o700 });
        const file = join(dir, sessionFile(record.step, number));
        writeFileSync(`${file}.tmp`, sessionText({ ...record, attempt: number }), { mode: 0o600 });
        renameSync(`${file}.tmp`, file);
      } catch {
        // Operator visibility never determines whether a review can run.
      }
      flush();
    },
    async phase<T>(name: string, work: () => Promise<T>): Promise<T> {
      if (!path) return work();
      phases.set(name, (phases.get(name) ?? 0) + 1);
      step(name, { ...phaseStep(name), ...(steps.get(name)?.startedAt ? {} : { startedAt: now() }), state: "running" });
      flush();
      const started = performance.now();
      let state: StepState = "failed";
      try {
        const result = await operatorPhase.run(name, work);
        state = "done";
        return result;
      } finally {
        const remaining = phases.get(name)! - 1;
        if (remaining > 0) phases.set(name, remaining);
        else phases.delete(name);
        finishStep(name, state, started);
        flush();
      }
    },
    close(): void { clearInterval(timer); unsubscribe?.(); flush(); },
  };
}

/** The progress `operatorProgress` publishes, as the runner reports it. */
export type OperatorProgress = ReturnType<typeof operatorProgress>;

/** The folder beside the progress file that holds each harness container's output: `<container>.<harness>.log`. */
export const OPERATOR_OUTPUT_DIR = "operator-output";

/** The output folder beside a progress file. */
export const operatorOutputDir = (progress: string): string => join(dirname(progress), OPERATOR_OUTPUT_DIR);

/** Where a harness container's output goes for the operator dashboard; unset when the App asked for no progress. */
export const operatorOutputPath = (progress: string | undefined, container: string, harness: string): string | undefined =>
  progress ? join(operatorOutputDir(progress), `${container}.${harness}.log`) : undefined;

/** The phase a harness process was started for: its output lines carry it, as several phases can share one container. */
export const operatorPhase = new AsyncLocalStorage<string>();

/** A line longer than this is not kept: the dashboard reads only the end of the file. */
const MAX_LINE_CHARS = 1 << 20;

/**
 * Copies the whole lines each process writes to stdout and stderr into `path`, each as `<phase>\t<line>` (the phase it
 * was started for, see `operatorPhase`), for the operator dashboard; stdin (the prompt) is never copied, nor a stdout line that echoes it (`LaunchOptions.omit`). The file moves to `<path>.1` past `rotateBytes`, so two files bound it on disk. The streams
 * the harness reads are copies that buffer until it reads them, as the process's own pipes did.
 */
export function observedLauncher(launcher: ProcessLauncher, path: string | undefined, rotateBytes = 4 << 20): ProcessLauncher {
  if (!path) return launcher;
  const write = (text: string): void => {
    try {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      appendFileSync(path, text, { mode: 0o600 });
      if (statSync(path).size > rotateBytes) renameSync(path, `${path}.1`);
    } catch {
      // Operator visibility never determines whether a review can run.
    }
  };
  return {
    spawn(command, args, options) {
      const child = launcher.spawn(command, args, options);
      const phase = operatorPhase.getStore() ?? "";
      for (const key of ["stdout", "stderr"] as const) {
        const source = child[key];
        const decoder = new StringDecoder("utf8");
        let partial = "";
        let skipping = false;
        const take = (text: string): void => {
          const lines = (partial + text).split("\n");
          partial = lines.pop()!;
          // the end of a line already left out
          if (skipping && lines.length) { lines.shift(); skipping = false; }
          if (partial.length > MAX_LINE_CHARS) {
            if (!skipping) lines.push(`[an output line longer than ${MAX_LINE_CHARS} characters was left out]`);
            skipping = true;
            partial = "";
          }
          const kept = key === "stdout" && options.omit ? lines.filter((line) => !options.omit!(line)) : lines;
          if (kept.length) write(kept.map((line) => `${phase}\t${line}\n`).join(""));
        };
        source.on("data", (chunk: Buffer) => take(decoder.write(chunk)));
        source.on("end", () => take(`${decoder.end()}${partial && !skipping ? "\n" : ""}`));
        const copy = new PassThrough();
        // an error or early close of the process's stream reaches the harness through its copy
        pipeline(source, copy, () => {});
        Object.assign(child, { [key]: copy });
      }
      return child;
    },
  };
}
