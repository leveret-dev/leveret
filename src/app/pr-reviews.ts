import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { processEntry } from "../runner/pools.js";

type PullRequest = { repo: string; pr: number };
/** A manual request that waits for the running review of its pull request; `full` once any of them asked for one. */
export interface Queued { full: boolean }

const code = (error: unknown): string | undefined => (error as NodeJS.ErrnoException).code;
const read = (path: string): Promise<string> => readFile(path, "utf8").catch((error: unknown) => {
  if (code(error) === "ENOENT") return "";
  throw error;
});
/** The head a running review's mark names, when its process still runs: a crashed or killed one's mark is dead. */
const liveHead = (mark: string): string | undefined => {
  const [owner = "", , head] = mark.split("\n");
  return owner !== "" && processEntry(Number(owner.split(" ")[0])) === owner ? head : undefined;
};

/**
 * What every instance that shares the data directory knows about a pull request's reviews, in one directory per pull
 * request, so a restart or a blue/green handover keeps it: `running` names the process reviewing it (at most one
 * does) and the head it reviews, `paused` stops automatic reviews while it is in active development, and `queued`
 * holds the manual request waiting for the running review.
 */
export class PullRequestReviews {
  constructor(private readonly root: string) {}

  private dir({ repo, pr }: PullRequest): string {
    return join(this.root, createHash("sha256").update(repo.toLowerCase()).digest("hex"), `pr-${pr}`);
  }

  private async writable(pr: PullRequest, name: string): Promise<string> {
    await mkdir(this.dir(pr), { recursive: true, mode: 0o700 });
    return join(this.dir(pr), name);
  }

  /** The head a live process reviews on the pull request, if one does. */
  async running(pr: PullRequest): Promise<string | undefined> {
    return liveHead(await read(join(this.dir(pr), "running")));
  }

  /** Marks this process as the one reviewing `head` of the pull request, or returns undefined while a live process
   * reviews it. The returned function ends the mark. */
  async claim(pr: PullRequest, head: string): Promise<(() => Promise<void>) | undefined> {
    const path = await this.writable(pr, "running");
    const token = `${processEntry(process.pid)}\n${randomUUID()}\n${head}`;
    // linked into place whole: no reader ever sees a mark without its owner
    const draft = `${path}.${randomUUID()}`;
    await writeFile(draft, token, { mode: 0o600 });
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await link(draft, path);
          return async () => {
            if (await read(path) === token) await rm(path, { force: true });
          };
        } catch (error) {
          if (code(error) !== "EEXIST") throw error;
        }
        const seen = await read(path);
        if (liveHead(seen) !== undefined) return undefined;
        // a dead owner's mark: moved aside, and put back when a live claim replaced it meanwhile
        const aside = `${path}.${randomUUID()}`;
        try {
          await rename(path, aside);
        } catch (error) {
          if (code(error) === "ENOENT") continue;
          throw error;
        }
        const moved = await read(aside);
        // shortcut: a third claim that lands between the move and the put-back runs beside the one put back; that
        // takes a crash and three requests for one pull request within milliseconds
        if (moved !== seen) await link(aside, path).catch(() => {});
        await rm(aside, { force: true });
        if (moved !== seen) return undefined;
      }
      return undefined;
    } finally {
      await rm(draft, { force: true });
    }
  }

  async paused(pr: PullRequest): Promise<boolean> {
    return readFile(join(this.dir(pr), "paused")).then(() => true, () => false);
  }

  /** Pauses automatic reviews of the pull request: true when it was not paused yet. */
  async pause(pr: PullRequest): Promise<boolean> {
    try {
      await writeFile(await this.writable(pr, "paused"), new Date().toISOString(), { flag: "wx", mode: 0o600 });
      return true;
    } catch (error) {
      if (code(error) === "EEXIST") return false;
      throw error;
    }
  }

  async resume(pr: PullRequest): Promise<void> {
    await rm(join(this.dir(pr), "paused"), { force: true });
  }

  /** Queues a manual request behind the running review, joining one already queued: true when none was. */
  async queue(pr: PullRequest, full: boolean): Promise<boolean> {
    const path = await this.writable(pr, "queued");
    for (;;) {
      try {
        await writeFile(path, full ? "full" : "", { flag: "wx", mode: 0o600 });
        return true;
      } catch (error) {
        if (code(error) !== "EEXIST") throw error;
      }
      if (!full) return false;
      // a full review among the queued requests wins; one taken meanwhile is queued anew (shortcut: a take that reads
      // the file between this open and its write runs the request incremental; a window of microseconds)
      try {
        await writeFile(path, "full", { flag: "r+" });
        return false;
      } catch (error) {
        if (code(error) !== "ENOENT") throw error;
      }
    }
  }

  /** Takes the queued request, if any: of several instances that try at once, one gets it. */
  async take(pr: PullRequest): Promise<Queued | undefined> {
    const path = join(this.dir(pr), "queued");
    const taken = `${path}.${randomUUID()}`;
    try {
      await rename(path, taken);
    } catch (error) {
      if (code(error) === "ENOENT") return undefined;
      throw error;
    }
    try {
      return { full: (await read(taken)).startsWith("full") };
    } finally {
      await rm(taken, { force: true });
    }
  }

  /** Forgets the pause and the queued request of a pull request that closed. shortcut: its empty directory stays, as
   * the review cache's does, since removing it would race a write that just created it; prune empty ones at start if
   * their number ever matters. */
  async clear(pr: PullRequest): Promise<void> {
    await Promise.all(["paused", "queued"].map((name) => rm(join(this.dir(pr), name), { force: true })));
  }
}
