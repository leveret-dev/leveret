import { appendFileSync, mkdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import { liveContainerNames } from "./container.js";
import type { ProcessLauncher } from "./harness.js";

/** Publishes only phase and container names in the App's private work directory. */
export function operatorProgress(path: string | undefined) {
  const phases = new Map<string, number>();
  const flush = () => {
    if (!path) return;
    try {
      const tmp = `${path}.tmp`;
      writeFileSync(tmp, JSON.stringify({ phases: [...phases.keys()], containers: liveContainerNames() }), { mode: 0o600 });
      renameSync(tmp, path);
    } catch {
      // Operator visibility never determines whether a review can run.
    }
  };
  const timer = path ? setInterval(flush, 1000).unref() : undefined;
  flush();
  return {
    async phase<T>(name: string, work: () => Promise<T>): Promise<T> {
      if (!path) return work();
      phases.set(name, (phases.get(name) ?? 0) + 1);
      flush();
      try { return await work(); }
      finally {
        const remaining = phases.get(name)! - 1;
        if (remaining > 0) phases.set(name, remaining);
        else phases.delete(name);
        flush();
      }
    },
    close(): void { clearInterval(timer); flush(); },
  };
}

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
        source.pipe(copy);
        Object.assign(child, { [key]: copy });
      }
      return child;
    },
  };
}
