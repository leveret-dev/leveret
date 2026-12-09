import { chmod, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jobQueue, type JournalEntry } from "../src/app/journal.js";
import { ownSignals, removeLeftoverContainers, trackContainer } from "../src/runner/container.js";
import type { Job } from "../src/app/webhook.js";

// #177: an accepted job survives a restart, and a stop lets running jobs finish.

let dir: string;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), "leveret-journal-")); });
afterEach(async () => { vi.unstubAllEnvs(); await rm(dir, { recursive: true, force: true }); });

const job = (pr: number): Job => ({ kind: "learn-feed", repo: "o/r", pr, author: "a", body: "b" } as Job);
const entries = async (): Promise<string[]> => (await readdir(dir)).filter((name) => name.endsWith(".json"));
const deferred = () => {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

describe("jobQueue", () => {
  it("journals a job before it runs and removes it when it ends", async () => {
    const gate = deferred();
    const seen: string[][] = [];
    const queue = jobQueue(dir, async () => { seen.push(await entries()); await gate.promise; });
    await queue.accept(job(1), "tok");
    const [name] = await entries();
    expect(JSON.parse(await readFile(join(dir, name!), "utf8"))).toMatchObject({ job: job(1), token: "tok" });
    await new Promise((resolve) => setImmediate(resolve));
    expect(seen).toEqual([[name]]);
    gate.resolve();
    await queue.drain();
    expect(await entries()).toEqual([]);
  });

  it("removes a failed job too: only a dead process leaves one behind", async () => {
    const queue = jobQueue(dir, () => Promise.reject(new Error("review failed")));
    await queue.accept(job(1));
    await queue.drain();
    expect(await entries()).toEqual([]);
  });

  it("re-runs on start what a previous process left unfinished", async () => {
    // the previous process accepts a job and dies while it runs
    await jobQueue(dir, () => new Promise(() => {})).accept(job(7), "tok");
    const ran: JournalEntry[] = [];
    const next = jobQueue(dir, async (entry) => { ran.push(entry); });
    expect(await next.resume()).toBe(1);
    await next.drain();
    expect(ran).toMatchObject([{ job: job(7), token: "tok" }]);
    expect(await entries()).toEqual([]);
  });

  it("skips an unreadable entry and resumes the rest", async () => {
    await writeFile(join(dir, "broken.json"), "{");
    await writeFile(join(dir, "partial.json.tmp"), "{}");
    await writeFile(join(dir, "ok.json"), JSON.stringify({ id: "ok", job: job(2) }));
    const ran: number[] = [];
    const queue = jobQueue(dir, async ({ job: j }) => { ran.push(j.pr); });
    expect(await queue.resume()).toBe(1);
    await queue.drain();
    expect(ran).toEqual([2]);
  });

  it("resumes nothing when the journal does not exist yet", async () => {
    expect(await jobQueue(join(dir, "missing"), async () => {}).resume()).toBe(0);
  });

  it("drains: running jobs finish, new ones are journaled but wait for the next process", async () => {
    const gate = deferred();
    const ran: number[] = [];
    const queue = jobQueue(dir, async ({ job: j }) => { ran.push(j.pr); await gate.promise; });
    await queue.accept(job(1));
    let drained = false;
    const drain = queue.drain().then(() => { drained = true; });
    await queue.accept(job(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(drained).toBe(false);
    gate.resolve();
    await drain;
    expect(ran).toEqual([1]);
    const left = await entries();
    expect(left).toHaveLength(1);
    expect(JSON.parse(await readFile(join(dir, left[0]!), "utf8"))).toMatchObject({ job: job(2) });
    // the next process picks it up
    const next: number[] = [];
    const resumed = jobQueue(dir, async ({ job: j }) => { next.push(j.pr); });
    await resumed.resume();
    await resumed.drain();
    expect(next).toEqual([2]);
  });
});

describe("ownSignals", () => {
  it("keeps a tracked container's removal off the signals the process handles itself", async () => {
    const before = { term: process.listenerCount("SIGTERM"), hup: process.listenerCount("SIGHUP"), int: process.listenerCount("SIGINT") };
    ownSignals("SIGTERM", "SIGHUP");
    const remove = trackContainer("leveret-journal-test", "docker");
    try {
      expect(process.listenerCount("SIGTERM")).toBe(before.term);
      expect(process.listenerCount("SIGHUP")).toBe(before.hup);
      expect(process.listenerCount("SIGINT")).toBe(before.int + 1);
    } finally {
      await remove();
    }
  });
});

describe("removeLeftoverContainers", () => {
  it("removes every leveret- container, egress proxies first, and skips one already gone", async () => {
    // a stand-in runtime: it lists the containers, logs each removal and fails on the one already gone
    const log = join(dir, "calls");
    await writeFile(join(dir, "docker"), `#!/bin/sh
echo "$*" >> "${log}"
case "$1" in
  ps) printf 'leveret-aa\\nleveret-aa-egress\\nleveret-serena-bb\\nleveret-gone\\n' ;;
  rm) [ "$3" = leveret-gone ] && exit 1 ;;
esac
exit 0
`);
    await chmod(join(dir, "docker"), 0o755);
    vi.stubEnv("PATH", `${dir}:${process.env.PATH}`);
    expect(await removeLeftoverContainers("docker")).toEqual(["leveret-aa-egress", "leveret-aa", "leveret-serena-bb"]);
    const calls = (await readFile(log, "utf8")).trim().split("\n");
    expect(calls[0]).toBe("ps -a --filter name=^leveret- --format {{.Names}}");
    expect(calls.slice(1)).toEqual(["rm -f leveret-aa-egress", "rm -f leveret-aa", "rm -f leveret-serena-bb", "rm -f leveret-gone"]);
  });
});
