import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import type { Server, ServerResponse } from "node:http";
import { join } from "node:path";
import { formatLine } from "./log.js";
import type { Job } from "./webhook.js";

/** An accepted job as the journal holds it until it ends; a relay delivery keeps the installation token it came with. */
export interface JournalEntry {
  id: string;
  job: Job;
  token?: string;
  /** how many times a start resumed it */
  attempts?: number;
}

export interface JobQueue {
  /** Journals the job, then starts it unless the queue is draining; resolves once the job is on disk. */
  accept(job: Job, token?: string): Promise<void>;
  /** Starts every journaled job this process has not seen: a previous process's, or one a stopped peer handed over. */
  resume(): Promise<number>;
  /** Starts no further job and resolves when running jobs and journal writes have ended; jobs accepted meanwhile stay journaled. */
  drain(): Promise<void>;
}

/** A job resumed this many times without ending is dropped instead of taking down the next process too. */
export const MAX_ATTEMPTS = 3;

const warn = (message: string, fields: Record<string, unknown>, error?: unknown): void => {
  process.stderr.write(`${formatLine("warn", message, { component: "app", ...fields }, error === undefined ? {} : { err: error })}\n`);
};

/**
 * Accepted jobs survive a restart or a crash: each is written under `dir`, this server's own (a stopped blue/green
 * peer only moves entries in), before it runs and removed when it ends, failed or not, so a start re-runs only what
 * a previous process left unfinished.
 */
export function jobQueue(dir: string, run: (entry: JournalEntry) => Promise<void>): JobQueue {
  const running = new Set<Promise<void>>();
  // journal writes of deliveries not yet acknowledged: a drain waits for them, whatever became of their connection
  const writing = new Set<Promise<void>>();
  let draining = false;
  let resuming: Promise<number> | undefined;
  // every job this process journaled or started: a resume leaves them, and their writes, alone
  // (shortcut: one id a job for the life of the process; cheap next to what the job itself keeps)
  const seen = new Set<string>();
  const file = (id: string): string => join(dir, `${id}.json`);
  // written whole or not at all: a crash mid-write leaves only a .tmp file, never a half entry
  const write = async (entry: JournalEntry): Promise<void> => {
    await writeFile(`${file(entry.id)}.tmp`, JSON.stringify(entry), { mode: 0o600 });
    await rename(`${file(entry.id)}.tmp`, file(entry.id));
  };
  const start = (entry: JournalEntry): void => {
    // the job reports its own failure, a synchronous throw included; the journal only records that it ended
    const ended = Promise.resolve().then(() => run(entry)).catch(() => {})
      .then(() => rm(file(entry.id), { force: true }))
      .catch((error: unknown) => warn("journal entry removal failed", { job: entry.id }, error))
      .finally(() => running.delete(ended));
    running.add(ended);
  };
  return {
    async accept(job, token) {
      const entry: JournalEntry = { id: randomUUID(), job, ...(token ? { token } : {}) };
      seen.add(entry.id);
      const written = mkdir(dir, { recursive: true, mode: 0o700 }).then(() => write(entry));
      const tracked: Promise<void> = written.catch(() => {}).finally(() => writing.delete(tracked));
      writing.add(tracked);
      await written;
      if (!draining) start(entry);
    },
    resume() {
      // one resume at a time, so a drain that waits for the last waits for all
      resuming = (resuming ?? Promise.resolve(0)).catch(() => 0).then(resumeAll);
      return resuming;
    },
    async drain() {
      draining = true;
      // a resume in progress may still start a job: wait for it, then for every job it started
      await resuming?.catch(() => {});
      await Promise.allSettled([...running, ...writing]);
    },
  };

  async function resumeAll(): Promise<number> {
    const names = await readdir(dir).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    let resumed = 0;
    for (const name of names) {
      if (draining) break;
      const path = join(dir, name);
      if (seen.has(name.replace(/\.json(\.tmp)?$/, ""))) continue;
      // one entry's trouble never keeps the server from starting or the other entries from resuming
      try {
        // a write a crash cut short: the delivery it held was never acknowledged
        if (name.endsWith(".json.tmp")) {
          await rm(path, { force: true });
          continue;
        }
        if (!name.endsWith(".json")) continue;
        // a read error may pass: the entry stays for the next start (shortcut: one that never passes stays
        // forever, warned at each start; count read failures as attempts if that ever happens)
        const text = await readFile(path, "utf8");
        let entry: JournalEntry;
        try {
          entry = JSON.parse(text) as JournalEntry;
          if (entry?.id !== name.slice(0, -".json".length) || typeof entry.job?.kind !== "string") throw new Error("not a journal entry");
        } catch (error) {
          // it can never run, and it may hold a token
          warn("unreadable journal entry removed", { file: name }, error);
          await rm(path, { force: true });
          continue;
        }
        const attempts = (entry.attempts ?? 0) + 1;
        if (attempts > MAX_ATTEMPTS) {
          warn("journal entry dropped: the process ended during each of its resumes", { job: entry.id, kind: entry.job.kind, repo: entry.job.repo, pr: entry.job.pr, resumes: entry.attempts });
          await rm(path, { force: true });
          continue;
        }
        // a stop mid-resume leaves the rest, attempts untouched, for the next process
        if (draining) break;
        entry = { ...entry, attempts };
        // seen once on disk: a failed write leaves the entry to the next resume (resumes run one at a time)
        await write(entry);
        seen.add(entry.id);
        start(entry);
        resumed += 1;
      } catch (error) {
        warn("journal entry handling failed", { file: name }, error);
      }
    }
    return resumed;
  }
}

/** Acknowledges a delivery once its job is journaled: neither GitHub nor the relay retries one that failed. */
export function acknowledge(queue: Pick<JobQueue, "accept">, res: ServerResponse, job: Job | null, token?: string): Promise<void> {
  if (!job) {
    res.writeHead(202).end();
    return Promise.resolve();
  }
  return queue.accept(job, token).then(() => { res.writeHead(202).end(); }, (error: unknown) => {
    process.stderr.write(`${formatLine("error", "job journaling failed", { component: "app", repo: job.repo, pr: job.pr }, { err: error })}\n`);
    res.writeHead(500).end();
  });
}

/**
 * Stops the server once its running jobs have ended: it keeps accepting deliveries while it drains, then stops
 * listening and waits for the deliveries still in flight, so none is cut off before it is journaled.
 */
export async function shutdown(queue: Pick<JobQueue, "drain">, server: Server): Promise<void> {
  await queue.drain();
  // a server that never listened reports so here; there is nothing to wait for
  await new Promise<void>((resolve) => server.close(() => resolve()));
  // a delivery whose client hung up mid-write: its connection is gone, its journal write may not be
  await queue.drain();
}
