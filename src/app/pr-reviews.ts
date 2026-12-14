import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { processEntry } from "../runner/pools.js";

type PullRequest = { repo: string; pr: number };
/** A manual request that waits for the running review of its pull request; `full` once any of them asked for one. */
export interface Queued { full: boolean }

const exists = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === "EEXIST";
const missing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === "ENOENT";

/**
 * What every instance that shares the data directory knows about a pull request's reviews, in one directory per pull
 * request, so a restart or a blue/green handover keeps it: `running` names the process reviewing it (at most one
 * does), `paused` stops automatic reviews while it is in active development, and `queued` holds the manual request
 * waiting for the running review.
 */
export class PullRequestReviews {
  constructor(private readonly root: string) {}

  private async file({ repo, pr }: PullRequest, name: string): Promise<string> {
    const dir = join(this.root, createHash("sha256").update(repo.toLowerCase()).digest("hex"), `pr-${pr}`);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    return join(dir, name);
  }

  /** Whether a live process reviews the pull request: a crashed or killed one's mark does not count. */
  async running(pr: PullRequest): Promise<boolean> {
    const [owner = ""] = (await readFile(await this.file(pr, "running"), "utf8").catch(() => "")).split("\n");
    return owner !== "" && processEntry(Number(owner.split(" ")[0])) === owner;
  }

  /** Marks this process as the one reviewing the pull request, or returns undefined while a live process does. The
   * returned function ends the mark. */
  async claim(pr: PullRequest): Promise<(() => Promise<void>) | undefined> {
    const path = await this.file(pr, "running");
    const token = `${processEntry(process.pid)}\n${randomUUID()}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await writeFile(path, token, { flag: "wx", mode: 0o600 });
        return async () => {
          if (await readFile(path, "utf8").catch(() => "") === token) await rm(path, { force: true });
        };
      } catch (error) {
        if (!exists(error) || await this.running(pr)) return undefined;
        // shortcut: two instances that both find a dead owner's mark may both take it over; only a crash leaves one
        await rm(path, { force: true });
      }
    }
    return undefined;
  }

  async paused(pr: PullRequest): Promise<boolean> {
    return readFile(await this.file(pr, "paused")).then(() => true, () => false);
  }

  /** Pauses automatic reviews of the pull request: true when it was not paused yet. */
  async pause(pr: PullRequest): Promise<boolean> {
    return writeFile(await this.file(pr, "paused"), new Date().toISOString(), { flag: "wx", mode: 0o600 })
      .then(() => true, (error: unknown) => { if (exists(error)) return false; throw error; });
  }

  async resume(pr: PullRequest): Promise<void> {
    await rm(await this.file(pr, "paused"), { force: true });
  }

  /** Queues a manual request behind the running review, joining one already queued: true when none was. */
  async queue(pr: PullRequest, full: boolean): Promise<boolean> {
    const path = await this.file(pr, "queued");
    try {
      await writeFile(path, JSON.stringify({ full }), { flag: "wx", mode: 0o600 });
      return true;
    } catch (error) {
      if (!exists(error)) throw error;
    }
    // a full review among the queued requests wins
    if (full) await writeFile(path, JSON.stringify({ full }), { mode: 0o600 });
    return false;
  }

  /** Takes the queued request, if any: of several instances that try at once, one gets it. */
  async take(pr: PullRequest): Promise<Queued | undefined> {
    const path = await this.file(pr, "queued");
    const taken = `${path}.${randomUUID()}`;
    try {
      await rename(path, taken);
    } catch (error) {
      if (missing(error)) return undefined;
      throw error;
    }
    try {
      return { full: (JSON.parse(await readFile(taken, "utf8")) as Partial<Queued>).full === true };
    } catch {
      return { full: false };
    } finally {
      await rm(taken, { force: true });
    }
  }

  /** Forgets the pause and the queued request of a pull request that closed. */
  async clear(pr: PullRequest): Promise<void> {
    await Promise.all(["paused", "queued"].map(async (name) => rm(await this.file(pr, name), { force: true })));
  }
}
