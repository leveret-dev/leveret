import { readFileSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type ServerResponse } from "node:http";
import { acknowledge, jobQueue, MAX_ATTEMPTS, shutdown, type JournalEntry } from "../src/app/journal.js";
import { ownSignals, removeLeftoverContainers, trackContainer } from "../src/runner/container.js";
import type { Job } from "../src/app/webhook.js";

// #177: an accepted job survives a restart, and a stop lets running jobs finish.

let dir: string;
const boot = ((): string => { try { return readFileSync("/proc/sys/kernel/random/boot_id", "utf8").trim(); } catch { return ""; } })();
// a pid no process can have: the owner of a server that died
const dead = 2 ** 30;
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
    // the job lists the journal itself, which may take more than one turn of the event loop
    await vi.waitFor(() => expect(seen).toEqual([[name]]));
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

  it("removes unreadable entries and cut-short writes, and resumes the rest", async () => {
    await writeFile(join(dir, "broken.json"), "{");
    await writeFile(join(dir, "null.json"), "null");
    await writeFile(join(dir, "other.json"), JSON.stringify({ id: "elsewhere", job: job(3) }));
    await writeFile(join(dir, "partial.json.tmp"), "{}");
    await writeFile(join(dir, "ok.json"), JSON.stringify({ id: "ok", job: job(2) }));
    const ran: number[] = [];
    const queue = jobQueue(dir, async ({ job: j }) => { ran.push(j.pr); });
    expect(await queue.resume()).toBe(1);
    await queue.drain();
    expect(ran).toEqual([2]);
    expect(await readdir(dir)).toEqual([]);
  });

  it("keeps an entry it cannot read and resumes the rest", async () => {
    // a read error (here EISDIR) is not proof the entry is bad: it stays for the next start
    await mkdir(join(dir, "dir.json"));
    await writeFile(join(dir, "ok.json"), JSON.stringify({ id: "ok", job: job(2) }));
    const ran: number[] = [];
    const queue = jobQueue(dir, async ({ job: j }) => { ran.push(j.pr); });
    expect(await queue.resume()).toBe(1);
    await queue.drain();
    expect(ran).toEqual([2]);
    expect(await readdir(dir)).toEqual(["dir.json"]);
  });

  it("removes the entry of a job that throws before it returns a promise", async () => {
    const queue = jobQueue(dir, () => { throw new Error("no access"); });
    await queue.accept(job(1));
    await queue.drain();
    expect(await entries()).toEqual([]);
  });

  it("drops a job after every one of MAX_ATTEMPTS processes died running it", async () => {
    await jobQueue(dir, () => new Promise(() => {})).accept(job(9));
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      // each process starts it and dies
      expect(await jobQueue(dir, () => new Promise(() => {})).resume()).toBe(1);
    }
    const ran: number[] = [];
    expect(await jobQueue(dir, async ({ job: j }) => { ran.push(j.pr); }).resume()).toBe(0);
    expect(ran).toEqual([]);
    expect(await entries()).toEqual([]);
  });

  it("a stop during a resume waits for it, and the jobs it did not start keep their attempts", async () => {
    await jobQueue(dir, () => new Promise(() => {})).accept(job(4));
    const ran: number[] = [];
    const queue = jobQueue(dir, async ({ job: j }) => { ran.push(j.pr); });
    let resumed = false;
    const resume = queue.resume().then(() => { resumed = true; });
    await queue.drain();
    expect(resumed).toBe(true);
    await resume;
    expect(ran).toEqual([]);
    const [name] = await entries();
    expect(JSON.parse(await readFile(join(dir, name!), "utf8")).attempts).toBeUndefined();
  });

  it("never starts again a job it journaled or started, running or ended", async () => {
    await writeFile(join(dir, "left.json"), JSON.stringify({ id: "left", job: job(6) }));
    const gate = deferred();
    const ran: number[] = [];
    const queue = jobQueue(dir, async ({ job: j }) => { ran.push(j.pr); await gate.promise; });
    const [first, second] = await Promise.all([queue.resume(), queue.resume()]);
    expect([first, second]).toEqual([1, 0]);
    await queue.accept(job(7));
    // a SIGHUP while both run: the jobs on disk are this process's own
    expect(await queue.resume()).toBe(0);
    gate.resolve();
    await queue.drain();
    expect(ran.sort()).toEqual([6, 7]);
  });

  it("leaves the cut-short writes of its own deliveries to them", async () => {
    const gate = deferred();
    const queue = jobQueue(dir, () => gate.promise);
    await queue.accept(job(1));
    // the queue's own delivery in the middle of a write (named as accept names it): a SIGHUP resume must not delete it
    const [name] = await entries();
    await writeFile(join(dir, `${name!}.tmp`), "{}");
    expect(await queue.resume()).toBe(0);
    expect((await readdir(dir)).sort()).toEqual([name, `${name!}.tmp`]);
    gate.resolve();
    await queue.drain();
  });

  it("drains only once the journal writes in flight are on disk", async () => {
    const queue = jobQueue(dir, async () => {});
    const accepted = queue.accept(job(3));
    await queue.drain();
    expect(await entries()).toHaveLength(1);
    await accepted;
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

describe("acknowledge", () => {
  const response = () => {
    const codes: number[] = [];
    const res = { writeHead: (code: number) => { codes.push(code); return { end: () => {} }; } } as unknown as ServerResponse;
    return { res, codes };
  };

  it("acknowledges only once the job is journaled", async () => {
    const order: string[] = [];
    const { res, codes } = response();
    const done = acknowledge({ accept: async () => { await new Promise((r) => setTimeout(r, 10)); order.push(`journaled with ${codes.length} replies`); } }, res, job(1), "tok");
    await done;
    expect(order).toEqual(["journaled with 0 replies"]);
    expect(codes).toEqual([202]);
  });

  it("answers 500 when the journal write fails, so the delivery shows as failed", async () => {
    const { res, codes } = response();
    await acknowledge({ accept: () => Promise.reject(new Error("disk full")) }, res, job(1));
    expect(codes).toEqual([500]);
  });

  it("acknowledges a delivery that routes to no job without journaling", async () => {
    const { res, codes } = response();
    let journaled = false;
    await acknowledge({ accept: async () => { journaled = true; } }, res, null);
    expect([codes, journaled]).toEqual([[202], false]);
  });
});

describe("shutdown", () => {

  it("keeps journaling deliveries while jobs drain, and waits for one in flight before it resolves", async () => {
    const gate = deferred();
    const queue = jobQueue(dir, async () => { await gate.promise; });
    await queue.accept(job(1));
    // a delivery whose journal write is still running when the last job ends
    const writing = deferred();
    const slowQueue = { accept: async (j: Job) => { await writing.promise; await queue.accept(j); } };
    const server = createServer((_req, res) => { void acknowledge(slowQueue, res, job(2)); });
    // the client keeps its connection open; close it soon after the reply, as the test waits for it
    server.keepAliveTimeout = 100;
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as { port: number };
    let stopped = false;
    const stop = shutdown(queue, server).then(() => { stopped = true; });
    const reply = fetch(`http://127.0.0.1:${port}/`, { method: "POST" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    gate.resolve();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(stopped).toBe(false);
    writing.resolve();
    expect((await reply).status).toBe(202);
    await stop;
    expect(await entries()).toHaveLength(1);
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
  it("removes the containers of a gone owner (dead, or from an earlier boot), egress proxies first, and leaves a live owner's", async () => {
    // a stand-in runtime: it lists the containers with their labels, logs each removal and fails on the one already gone
    const log = join(dir, "calls");
    await writeFile(join(dir, "docker"), `#!/bin/sh
echo "$*" >> "${log}"
case "$1" in
  # the second listing comes after the removals: everything is gone
  ps) [ -f "${log}.listed" ] && exit 0; touch "${log}.listed"
      printf '%s\\n' "leveret-aa leveret.owner=${dead}@${boot}" "leveret-aa-egress a=b,leveret.owner=${dead}@${boot}" \\
        "leveret-serena-bb map[leveret.owner:${process.pid}@an-earlier-boot]" "leveret-gone leveret.owner=${dead}@${boot}" \\
        "leveret-live leveret.owner=${process.pid}@${boot}" "other-cc leveret.owner=${dead}@${boot}" ;;
  rm) [ "$3" = leveret-gone ] && exit 1 ;;
esac
exit 0
`);
    await chmod(join(dir, "docker"), 0o755);
    vi.stubEnv("PATH", `${dir}:${process.env.PATH}`);
    expect(await removeLeftoverContainers("docker")).toEqual(["leveret-aa-egress", "leveret-aa", "leveret-serena-bb"]);
    const calls = (await readFile(log, "utf8")).trim().split("\n");
    const list = "ps -a --filter label=leveret.owner --format {{.Names}} {{.Labels}}";
    expect(calls).toEqual([list, "rm -f leveret-aa-egress", "rm -f leveret-aa", "rm -f leveret-serena-bb", "rm -f leveret-gone", list]);
  });

  it("fails naming a container it could not remove", async () => {
    await writeFile(join(dir, "docker"), `#!/bin/sh
case "$1" in
  ps) echo "leveret-stuck leveret.owner=${dead}@${boot}" ;;
  rm) exit 1 ;;
esac
`);
    await chmod(join(dir, "docker"), 0o755);
    vi.stubEnv("PATH", `${dir}:${process.env.PATH}`);
    await expect(removeLeftoverContainers("docker")).rejects.toThrow("could not remove containers: leveret-stuck");
  });
});
