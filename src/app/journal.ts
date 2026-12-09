import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { formatLine } from "./log.js";
import type { Job } from "./webhook.js";

/** An accepted job as the journal holds it until it ends; a relay delivery keeps the installation token it came with. */
export interface JournalEntry {
  id: string;
  job: Job;
  token?: string;
}

export interface JobQueue {
  /** Journals the job, then starts it unless the queue is draining; resolves once the job is on disk. */
  accept(job: Job, token?: string): Promise<void>;
  /** Starts every job a previous process journaled and never finished. */
  resume(): Promise<number>;
  /** Starts no further job and resolves when the running ones have ended; jobs accepted meanwhile stay journaled. */
  drain(): Promise<void>;
}

const warn = (message: string, fields: Record<string, unknown>, error?: unknown): void => {
  process.stderr.write(`${formatLine("warn", message, { component: "app", ...fields }, error === undefined ? {} : { err: error })}\n`);
};

/**
 * Accepted jobs survive a restart or a crash: each is written under `dir` before it runs and removed when it
 * ends, failed or not, so a start re-runs only what a previous process left unfinished.
 */
export function jobQueue(dir: string, run: (entry: JournalEntry) => Promise<void>): JobQueue {
  const running = new Set<Promise<void>>();
  let draining = false;
  const file = (id: string): string => join(dir, `${id}.json`);
  const start = (entry: JournalEntry): void => {
    // the job reports its own failure; the journal only records that it ended
    const ended = run(entry).catch(() => {})
      .then(() => rm(file(entry.id), { force: true }))
      .catch((error: unknown) => warn("journal entry removal failed", { job: entry.id }, error))
      .finally(() => running.delete(ended));
    running.add(ended);
  };
  return {
    async accept(job, token) {
      const entry: JournalEntry = { id: randomUUID(), job, ...(token ? { token } : {}) };
      await mkdir(dir, { recursive: true, mode: 0o700 });
      // written whole or not at all: a crash mid-write leaves only a .tmp file, never a half entry
      await writeFile(`${file(entry.id)}.tmp`, JSON.stringify(entry), { mode: 0o600 });
      await rename(`${file(entry.id)}.tmp`, file(entry.id));
      if (!draining) start(entry);
    },
    async resume() {
      const names = await readdir(dir).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return [];
        throw error;
      });
      let resumed = 0;
      for (const name of names.filter((n) => n.endsWith(".json"))) {
        let entry: JournalEntry;
        try {
          entry = JSON.parse(await readFile(join(dir, name), "utf8")) as JournalEntry;
        } catch (error) {
          warn("unreadable journal entry skipped", { file: name }, error);
          continue;
        }
        if (draining) break;
        start(entry);
        resumed += 1;
      }
      return resumed;
    },
    async drain() {
      draining = true;
      while (running.size > 0) await Promise.allSettled([...running]);
    },
  };
}
