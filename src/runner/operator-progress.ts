import { appendFileSync, mkdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PassThrough, pipeline } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import { liveContainerNames } from "./container.js";
import type { ProcessLauncher } from "./harness.js";

/** A review's pipeline stages, in order. Which run depends on the discovery mode (`STAGE_PLANS`). */
export const STAGES = ["prepare", "analysis", "select", "lenses", "identity", "grouping", "truth", "gate", "review", "discovery", "verify", "publish"] as const;
export type Stage = typeof STAGES[number];
export type StepState = "pending" | "running" | "done" | "failed" | "skipped";

/** The stages the runner reports for each discovery mode; the App adds `prepare`, `analysis` and `publish`. */
export const STAGE_PLANS: Record<string, Stage[]> = {
  lenses: ["select", "lenses", "identity", "grouping", "truth", "gate", "verify"],
  single: ["review", "verify"],
  legs: ["discovery", "verify"],
};

/** Counts into and out of a stage or step: findings, causes, lenses. */
export interface Counts { in?: number; out?: number }
export interface Tokens { input: number; cachedInput: number; output: number }

/** One task of the pipeline: a model session (a phase) or a step the host runs itself. Never prompt or model text. */
export interface Step {
  id: string;
  stage: Stage;
  label: string;
  state: StepState;
  /** The step this one belongs to: a lens's pre-walk scout belongs to its lens. */
  parent?: string;
  startedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  tokens?: Tokens;
  counts?: Counts;
  /** A short reason the host wrote: why a lens was skipped, why a stage did not run. */
  note?: string;
  /** The containers that served it. */
  containers?: string[];
}

/** What the runner says of a whole stage; its state and duration otherwise come from its steps. */
export interface StageReport { state?: StepState; counts?: Counts; note?: string; startedAt?: string; finishedAt?: string }

/** At most this many steps are reported: a review runs a few dozen. */
export const MAX_STEPS = 300;

const now = (): string => new Date().toISOString();

/** Where a phase's step goes, by the runner's phase names (`runLenses`, `runReview`). */
export function phaseStep(phase: string): Pick<Step, "stage" | "label" | "parent"> {
  const match = /^(prewalk|lens|merge|probe|gate|discovery)-(.+)$/.exec(phase);
  if (phase === "select") return { stage: "select", label: "lens selection" };
  if (phase === "merge") return { stage: "grouping", label: "grouping" };
  if (phase === "review" || phase === "verify") return { stage: phase, label: phase };
  if (!match) return { stage: "verify", label: phase };
  const [, kind, rest] = match as unknown as [string, string, string];
  if (kind === "prewalk") return { stage: "lenses", label: `${rest} scout`, parent: `lens-${rest}` };
  if (kind === "lens") return { stage: "lenses", label: rest };
  if (kind === "merge") return { stage: "grouping", label: `grouping ${rest}` };
  if (kind === "probe") return { stage: "truth", label: `truth ${rest}` };
  if (kind === "gate") return { stage: "gate", label: `gate ${rest}` };
  return { stage: "discovery", label: rest };
}

/**
 * Publishes the review's progress in the App's private work directory: running phases and live containers (the
 * dashboard's list), every container started, and the pipeline's stages and steps (the details view). Only names,
 * states, times, counts and host-written notes: never a prompt or model output.
 */
export function operatorProgress(path: string | undefined) {
  let tokensOf: (phase: string) => Tokens | undefined = () => undefined;
  const phases = new Map<string, number>();
  const seen = new Set<string>();
  const steps = new Map<string, Step>();
  const stages: Partial<Record<Stage, StageReport>> = {};
  let plan: Stage[] = [];
  const flush = () => {
    if (!path) return;
    try {
      const containers = liveContainerNames();
      for (const name of containers) seen.add(name);
      const tmp = `${path}.tmp`;
      writeFileSync(tmp, JSON.stringify({ phases: [...phases.keys()], containers, seen: [...seen], plan, stages, steps: [...steps.values()] }), { mode: 0o600 });
      renameSync(tmp, path);
    } catch {
      // Operator visibility never determines whether a review can run.
    }
  };
  const timer = path ? setInterval(flush, 1000).unref() : undefined;
  flush();
  const step = (id: string, patch: Partial<Step> & Pick<Step, "stage" | "label">): void => {
    if (!path) return;
    const current = steps.get(id);
    if (!current && steps.size >= MAX_STEPS) return;
    steps.set(id, { state: "pending", ...current, ...patch, id });
  };
  const finishStep = (id: string, state: StepState, started: number): void => {
    const current = steps.get(id);
    if (!current) return;
    current.state = state;
    current.finishedAt = now();
    current.durationMs = (current.durationMs ?? 0) + Math.round(performance.now() - started);
    const tokens = tokensOf(id);
    if (tokens) current.tokens = tokens;
  };
  return {
    /** Where a finished phase's tokens come from: the review's usage ledger. */
    tokens(source: (phase: string) => Tokens | undefined): void { tokensOf = source; },
    /** The runner's stages for this review, in order; each is pending until a step or report moves it. */
    plan(next: Stage[]): void { plan = next; flush(); },
    /** Reports on a whole stage: its counts, a note, or a state its steps cannot show (skipped, or done with no session). */
    stage(stage: Stage, report: StageReport): void {
      if (!path) return;
      const current = stages[stage] ?? {};
      const time = report.state === "running" ? { startedAt: now() } : report.state && report.state !== "pending" ? { finishedAt: now() } : {};
      stages[stage] = { ...current, ...time, ...report, ...(current.counts || report.counts ? { counts: { ...current.counts, ...report.counts } } : {}) };
      flush();
    },
    /** Adds or changes a step the host runs or decides itself (a lens selection skipped, its counts). */
    step(id: string, patch: Partial<Step> & Pick<Step, "stage" | "label">): void { step(id, patch); flush(); },
    /** Notes the container that serves a running phase. */
    container(phase: string, name: string): void {
      const current = steps.get(phase);
      if (current && !current.containers?.includes(name)) current.containers = [...current.containers ?? [], name];
      seen.add(name);
    },
    async phase<T>(name: string, work: () => Promise<T>): Promise<T> {
      if (!path) return work();
      phases.set(name, (phases.get(name) ?? 0) + 1);
      step(name, { ...phaseStep(name), ...(steps.get(name)?.startedAt ? {} : { startedAt: now() }), state: "running" });
      flush();
      const started = performance.now();
      let state: StepState = "failed";
      try {
        const result = await work();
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
    close(): void { clearInterval(timer); flush(); },
  };
}

/** The progress `operatorProgress` publishes, as the runner reports it. */
export type OperatorProgress = ReturnType<typeof operatorProgress>;

/** The folder beside the progress file that holds each harness container's output: `<container>.<harness>.log`. */
export const OPERATOR_OUTPUT_DIR = "operator-output";

/** Where a harness container's output goes for the operator dashboard; unset when the App asked for no progress. */
export const operatorOutputPath = (progress: string | undefined, container: string, harness: string): string | undefined =>
  progress ? join(dirname(progress), OPERATOR_OUTPUT_DIR, `${container}.${harness}.log`) : undefined;

/** A line longer than this is not kept: the dashboard reads only the end of the file. */
const MAX_LINE_CHARS = 1 << 20;

/**
 * Copies the whole lines each process writes to stdout and stderr into `path`, for the operator dashboard; stdin (the
 * prompt) is never copied. The file moves to `<path>.1` past `rotateBytes`, so two files bound it on disk. The streams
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
          if (lines.length) write(`${lines.join("\n")}\n`);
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
