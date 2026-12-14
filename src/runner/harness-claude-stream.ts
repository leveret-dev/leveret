import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { claudeArgs, claudeEnv, type ClaudeExit, type ClaudeTotals, ClaudeTurn } from "./harness-claude.js";
import { appendTail, graceKill, localLauncher, type Harness, type HarnessEvent, type HarnessOpenOptions, type HarnessSession, type ProcessLauncher } from "./harness.js";

/**
 * `claude -p`'s arguments (`claudeArgs`), reading the session's messages as stream-json on stdin. Claude Code echoes
 * each message back as its turn begins (`--replay-user-messages`): a turn's output is what follows its own message's
 * echo, not what the process wrote after the turn before it.
 */
export const streamArgs = (o: HarnessOpenOptions): string[] => [...claudeArgs(o), "--input-format", "stream-json", "--replay-user-messages"];

type Json = Record<string, unknown>;
const parse = (line: string): Json => {
  try {
    const value: unknown = JSON.parse(line);
    return value && typeof value === "object" ? value as Json : {};
  } catch { return {}; }
};
/** The echo of a message on stdin, which carries the prompt: the operator's copy of the output leaves it out (`LaunchOptions.omit`). */
export const isEcho = (line: string): boolean => {
  const message = parse(line);
  return message.type === "user" && message.isReplay === true;
};

/** How long a process whose turn a limit stopped waits for the session's follow-up (`runPhase` waits at most an hour). */
const WAIT_MS = 60 * 60_000;

/** One `claude --input-format stream-json` process. */
interface Proc {
  child: ChildProcessWithoutNullStreams;
  kill(): void;
  /** What the process was started with, but the session it resumed: a follow-up with other options needs a process of its own. */
  key: string;
  lines: AsyncIterator<string>;
  stderr: string;
  exit?: ClaudeExit;
  /** Resolves when the process has ended. */
  ended: Promise<void>;
  /** The session it runs, once known. */
  session?: string;
  /** `modelUsage` as the process's last result reported it, which counts over the process; unknown before a resumed session's first result. */
  totals?: ClaudeTotals;
}

const alive = (proc: Proc): boolean => !proc.exit && proc.child.exitCode === null && proc.child.signalCode === null;

/**
 * Drives Claude Code through `claude -p --input-format stream-json`: one process per session, each turn a user message
 * on its stdin, read until that turn's `result`. A session whose turn a limit stopped, which the runner resumes, leaves
 * its process waiting, for `WAIT_MS`, for that follow-up (`HarnessOpenOptions.resume`), which then runs as the process's
 * next message; once that process has ended, a new one resumes the session from the transcript in the per-run home.
 * Every other session's process ends with it.
 */
export class ClaudeStreamHarness implements Harness {
  readonly id = "claude" as const;
  private readonly waiting = new Map<string, { proc: Proc; timer: NodeJS.Timeout }>();

  constructor(
    private readonly command = "claude",
    private readonly killGraceMs = 5_000,
    private readonly launcher: ProcessLauncher = localLauncher,
    private readonly waitMs = WAIT_MS,
  ) {}

  async open(options: HarnessOpenOptions): Promise<HarnessSession> {
    const { command, killGraceMs, launcher, waiting, waitMs } = this;
    const env = claudeEnv(options);
    const key = JSON.stringify([options.cwd, streamArgs({ ...options, resume: undefined }), env]);
    let proc: Proc | undefined;
    const parked = options.resume === undefined ? undefined : waiting.get(options.resume);
    if (parked) {
      waiting.delete(options.resume!);
      clearTimeout(parked.timer);
      if (parked.proc.key === key && alive(parked.proc)) proc = parked.proc;
      else parked.proc.kill();
    }
    /** The session's id, once known, else the one it was opened to resume: a new process resumes it. */
    let session = options.resume;
    /** Whether the last turn ended in a limit, which the runner follows up in the same session. */
    let followed = false;
    let stopTurn: (() => void) | undefined;

    const start = (): Proc => {
      const child = launcher.spawn(command, streamArgs({ ...options, resume: session }), { cwd: options.cwd, env, omit: isEcho });
      let ended!: () => void;
      const started: Proc = {
        child, key, stderr: "", kill: graceKill(child, killGraceMs),
        lines: createInterface({ input: child.stdout, crlfDelay: Infinity })[Symbol.asyncIterator](),
        ended: new Promise((resolve) => { ended = resolve; }),
        ...(session ? { session } : { totals: {} }),
      };
      child.stderr.setEncoding("utf8").on("data", (data: string) => { started.stderr = appendTail(started.stderr, data); });
      child.stdin.on("error", () => {}); // EPIPE when claude exits before reading a message; the exit status reports it.
      child.once("error", (error) => { started.exit ??= { code: null, signal: null, error }; ended(); });
      child.once("close", (code, signal) => { started.exit ??= { code, signal }; ended(); });
      return started;
    };

    return {
      async *runTurn(prompt: string, signal: AbortSignal): AsyncIterable<HarnessEvent> {
        if (!proc || !alive(proc)) proc = start();
        const current = proc;
        // an earlier turn's stderr says nothing about how this one ends
        current.stderr = "";
        let stopped = false;
        const kill = () => {
          stopped = true;
          current.kill();
        };
        if (signal.aborted) kill();
        signal.addEventListener("abort", kill, { once: true });
        stopTurn = kill;
        followed = false;
        const uuid = randomUUID();
        current.child.stdin.write(`${JSON.stringify({ type: "user", uuid, message: { role: "user", content: prompt } })}\n`);

        const turn = new ClaudeTurn();
        /** The lines before this turn's echo: of them, the turn's own begin at its init, which comes just before the echo. */
        let before: string[] | undefined = [];
        let drained = false;
        try {
          while (!turn.result) {
            const next = await current.lines.next();
            if (next.done) break;
            if (!before) yield* turn.read(next.value);
            else if (parse(next.value).uuid === uuid && isEcho(next.value)) {
              const init = before.findLastIndex((line) => parse(line).subtype === "init");
              for (const line of init < 0 ? [] : before.slice(init)) yield* turn.read(line);
              before = undefined;
              // the turn before it wrote its stderr before the process read this message, though it can arrive after this turn began
              current.stderr = "";
            } else before.push(next.value);
          }
          drained = true;
          // stdout can end before the process does: an abort or close still stops it until it exits.
          if (!turn.result) await current.ended;
        } finally {
          // The consumer stopped iterating early: never leave the process running.
          if (!drained) kill();
          signal.removeEventListener("abort", kill);
          if (stopTurn === kill) stopTurn = undefined;
        }

        turn.session ??= current.session;
        session = current.session = turn.session ?? turn.result?.session_id;
        const base = current.totals;
        // a result without totals, or with none per model, leaves the next turn's unknown: its calls count it
        if (turn.result) current.totals = Object.keys(turn.result.modelUsage ?? {}).length ? turn.result.modelUsage : undefined;
        const event = turn.terminal(stopped, current.stderr, current.exit, base);
        // an aborted turn's process is on its way out: the follow-up starts another
        followed = Boolean(event.rateLimited) && !stopped;
        yield event;
      },
      async close() {
        if (stopTurn) {
          stopTurn();
          return;
        }
        const kept = proc;
        if (!kept) return;
        const id = kept.session;
        // the runner follows up a limit in the same session: its process waits for that
        if (id && followed && alive(kept)) {
          const old = waiting.get(id);
          if (old) {
            clearTimeout(old.timer);
            // a second close of the same session finds its own process waiting
            if (old.proc !== kept) old.proc.kill();
          }
          const timer = setTimeout(() => {
            if (waiting.get(id)?.proc === kept) waiting.delete(id);
            kept.kill();
          }, waitMs);
          timer.unref();
          waiting.set(id, { proc: kept, timer });
        } else kept.kill();
      },
    };
  }
}
