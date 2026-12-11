import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, symlink, truncate, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ReviewActivity } from "../src/app/activity.js";
import { describeContainers } from "../src/app/review-details.js";
import { OUTPUT_FILE_BYTES, ReviewHistory } from "../src/app/review-history.js";
import { operatorOutputDir, sessionFile } from "../src/runner/operator-progress.js";

const pr = { repo: "owner/repo", pr: 7, headSha: "a".repeat(40), action: "opened" };
const writeProgress = async (dir: string, progress: object) => {
  const path = join(dir, "operator-progress.json");
  await writeFile(path, JSON.stringify(progress));
  return path;
};

describe("operator review activity", () => {
  it("publishes metadata and permits cancellation until publication starts", async () => {
    const activity = new ReviewActivity();
    const run = activity.start(pr);
    expect(await activity.list()).toEqual([{
      id: run.id, ...pr, status: "running", startedAt: expect.any(String), elapsedMs: expect.any(Number),
      phases: [], containers: [], canCancel: true, canRetry: false,
    }]);
    expect(activity.cancel(run.id)).toBe("accepted");
    expect(run.signal.aborted).toBe(true);
    expect(activity.cancel(run.id)).toBe("conflict");
    run.finish("cancelled");
    expect((await activity.list())[0]?.status).toBe("cancelled");

    const next = activity.start(pr);
    next.beginPublication();
    expect(activity.cancel(next.id)).toBe("conflict");
    expect(next.signal.aborted).toBe(false);
  });

  it("retries a completed review only once at a time for the same PR", async () => {
    const activity = new ReviewActivity();
    const retried = Promise.withResolvers<boolean>();
    const retry = vi.fn(() => retried.promise);
    const run = activity.start(pr, retry);
    expect(await activity.retry(run.id)).toBe("conflict");
    run.finish("failed");
    const started = activity.retry(run.id);
    expect(await activity.retry(run.id)).toBe("conflict");
    retried.resolve(true);
    expect(await started).toBe("accepted");
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("lists a skipped review with its reason and offers no retry for it", async () => {
    const activity = new ReviewActivity();
    const retry = vi.fn(async () => true);
    const run = activity.start(pr, retry);
    run.skipBecause("automatic reviews are off in .leveret.yml");
    run.finish("skipped");
    const [listed] = await activity.list();
    expect(listed).toMatchObject({ status: "skipped", reason: "automatic reviews are off in .leveret.yml", canRetry: false });
    expect(await activity.retry(run.id)).toBe("unavailable");
    expect(retry).not.toHaveBeenCalled();
  });

  it("disables a retry if the original PR access can no longer be used", async () => {
    const activity = new ReviewActivity();
    const retry = vi.fn(async () => false);
    const run = activity.start(pr, retry);
    run.finish("failed");
    expect(await activity.retry(run.id)).toBe("unavailable");
    expect((await activity.list())[0]?.canRetry).toBe(false);
    expect(await activity.retry(run.id)).toBe("unavailable");
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("exports aggregate metrics without repository, PR or run labels", async () => {
    const activity = new ReviewActivity();
    const run = activity.start(pr);
    const stop = run.trackContainer("leveret-engine-test");
    expect(await activity.metrics()).toContain("leveret_reviews_active 1\n");
    expect(await activity.metrics()).toContain("leveret_review_containers_active 1\n");
    stop();
    run.finish("succeeded");
    const metrics = await activity.metrics();
    expect(metrics).toContain("leveret_reviews_active 0\n");
    expect(metrics).toContain('leveret_reviews_completed_total{outcome="succeeded"} 1\n');
    expect(metrics).toContain("leveret_review_duration_seconds_count 1\n");
    expect(metrics).not.toContain(pr.repo);
    expect(metrics).not.toContain(run.id);
  });
});

describe("a review's details", () => {

  it("keeps every container and the pipeline of a review nobody watched while it ran", async () => {
    const dir = await mkdtemp(join(tmpdir(), "leveret-activity-"));
    try {
      const describe = vi.fn(async (names: string[], outputDir?: string) => names.map((name) => ({ name, state: "removed", ...(outputDir ? { output: { format: "text", entries: [] } } : {}) })));
      const activity = new ReviewActivity(describe);
      const run = activity.start(pr);
      run.stage("prepare", { state: "running" });
      run.stage("prepare", { state: "done" });
      run.trackProgress(await writeProgress(dir, {
        phases: [], containers: [],
        // removed before anyone looked: only the runner's record of every container names them
        seen: [
          { name: "leveret-0123456789ab", startedAt: "2026-12-11T08:00:00.000Z", finishedAt: "2026-12-11T08:05:00.000Z" },
          { name: "leveret-0123456789ab-egress", startedAt: "2026-12-11T08:00:01.000Z" },
        ],
        plan: ["select", "lenses", "verify"],
        stages: { select: { state: "done", counts: { in: 9, out: 1 } } },
        steps: [{ id: "lens-security", stage: "lenses", label: "security", state: "running", containers: ["leveret-0123456789ab"] }],
      }));
      await run.settle();
      run.finish("failed");
      const details = await activity.details(run.id);
      expect(details).toMatchObject({
        status: "failed",
        // the runtime forgot them: the times the runner saw them running stay
        containers: [
          { name: "leveret-0123456789ab", state: "removed", startedAt: "2026-12-11T08:00:00.000Z", finishedAt: "2026-12-11T08:05:00.000Z", output: {} },
          { name: "leveret-0123456789ab-egress", state: "removed", startedAt: "2026-12-11T08:00:01.000Z" },
        ],
      });
      expect(details!.stages.map((stage) => [stage.id, stage.state])).toEqual([
        ["prepare", "done"], ["analysis", "skipped"], ["select", "done"], ["lenses", "failed"], ["verify", "skipped"], ["publish", "skipped"],
      ]);
      expect(details!.stages.find((stage) => stage.id === "lenses")!.steps).toMatchObject([{ id: "lens-security", state: "failed", note: "did not finish", containers: ["leveret-0123456789ab"] }]);
      // the snapshot answers: no runtime call once the review ended
      expect(describe).toHaveBeenCalledTimes(1);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("prices the details at the price table it is given when they are asked for", async () => {
    const dir = await mkdtemp(join(tmpdir(), "leveret-activity-"));
    try {
      let table = { "gpt-6.2-sol": { input: 1, cacheRead: 0, cacheWrite: 0, output: 0 } };
      const activity = new ReviewActivity(undefined, () => table);
      const run = activity.start(pr);
      run.trackProgress(await writeProgress(dir, {
        phases: [], containers: [], plan: ["review"], stages: {},
        steps: [{ id: "review", stage: "review", label: "review", state: "done", usage: [{ harness: "codex", models: [{ model: "gpt-6.2-sol", input: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 0 }] }] }],
      }));
      expect((await activity.details(run.id))!.totals!.cost).toEqual({ min: 1, max: 1 });
      table = { "gpt-6.2-sol": { input: 2, cacheRead: 0, cacheWrite: 0, output: 0 } };
      expect((await activity.details(run.id))!.totals!.cost).toEqual({ min: 2, max: 2 });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("ends the preparation of a skipped review as done, with why", async () => {
    const activity = new ReviewActivity();
    const run = activity.start(pr);
    run.stage("prepare", { state: "running" });
    run.skipBecause("no change since the last reviewed head");
    run.finish("skipped");
    const details = await activity.details(run.id);
    expect(details!.stages.find((stage) => stage.id === "prepare")).toMatchObject({ state: "done", note: "review skipped: no change since the last reviewed head" });
  });

  it("keeps the output of the newest finished reviews only", async () => {
    const dir = await mkdtemp(join(tmpdir(), "leveret-activity-"));
    try {
      const activity = new ReviewActivity(async (names, outputDir) => names.map((name) => ({ name, ...(outputDir ? { output: { format: "text", entries: [{ kind: "text", text: "x" }] } } : {}) })));
      const path = await writeProgress(dir, { phases: [], containers: [], seen: [{ name: "leveret-0123456789ab" }] });
      const ids: string[] = [];
      for (let index = 0; index < 11; index++) {
        const run = activity.start({ ...pr, pr: index });
        run.trackProgress(path);
        await run.settle();
        run.finish("succeeded");
        ids.push(run.id);
      }
      expect((await activity.details(ids[0]!))!.containers).toEqual([{ name: "leveret-0123456789ab", state: "removed" }]);
      expect((await activity.details(ids[1]!))!.containers).toMatchObject([{ output: { entries: [{ text: "x" }] } }]);
      expect((await activity.details(ids[10]!))!.containers).toMatchObject([{ output: { entries: [{ text: "x" }] } }]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("review history", () => {
  const ids = (rows: Array<{ id: string }>) => rows.map((row) => row.id);

  it("keeps a finished review, with its transcripts, for an instance that starts later", async () => {
    const dir = await mkdtemp(join(tmpdir(), "leveret-history-"));
    try {
      const history = join(dir, "review-history");
      const describe = (names: string[], outputDir?: string) => describeContainers(undefined, names, outputDir);
      const before = new ReviewActivity(describe);
      await before.remember(new ReviewHistory(history, "8090", () => 30));
      const run = before.start(pr, async () => true);
      const progress = join(dir, "operator-progress.json");
      const route = { harness: "claude", model: "claude-opus-5-5", effort: "high", effectiveEffort: "high" };
      const selected = { title: "Lenses", items: [{ name: "security", state: "chosen" as const, note: "always runs" }] };
      await writeFile(progress, JSON.stringify({
        phases: [], containers: [], seen: [{ name: "leveret-0123456789ab", route }], plan: ["select"],
        stages: { select: { state: "done", details: [selected] } },
        steps: [{ id: "select", stage: "select", label: "lens selection", state: "done", containers: ["leveret-0123456789ab"], route, sessions: 1 }],
      }));
      run.trackProgress(progress);
      // what the App runs itself: an engine of the static analysis, with what it found
      run.step("engine-semgrep", { stage: "analysis", label: "semgrep", state: "done", durationMs: 12, counts: { out: 2 } });
      run.stage("analysis", { state: "done", details: [{ title: "Engines", items: [{ name: "semgrep", state: "done", durationMs: 12, counts: { out: 2 } }] }] });
      await mkdir(operatorOutputDir(progress));
      const line = JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "the lens found nothing" }] } });
      await writeFile(join(operatorOutputDir(progress), "leveret-0123456789ab.claude.log"), `lens\t${line}\n`);
      const session = { step: "select", attempt: 1, container: "leveret-0123456789ab", route, startedAt: "2026-12-11T09:00:00.000Z", prompt: "choose", files: [], schema: {} };
      await writeFile(join(operatorOutputDir(progress), "session.select.1.json"), JSON.stringify(session));
      await run.settle();
      run.finish("succeeded");
      // the runner's folder goes with the review
      await rm(operatorOutputDir(progress), { recursive: true });

      const after = new ReviewActivity(describe);
      await after.remember(new ReviewHistory(history, "8091", () => 30));
      expect(await after.list()).toMatchObject([{ id: run.id, status: "succeeded", instance: "8090", restored: true, canRetry: false }]);
      // another instance ran it: this one sends the dashboard on to that one
      await expect(after.retry(run.id)).resolves.toBe("missing");
      expect(after.cancel(run.id)).toBe("missing");
      const details = await after.details(run.id);
      expect(JSON.stringify(details!.containers)).toContain("the lens found nothing");
      // the route, the host's details and the App's steps outlast the review; so do the session's inputs
      expect(details!.containers[0]).toMatchObject({ route, steps: ["select"], stages: ["select"] });
      const stages = Object.fromEntries(details!.stages.map((stage) => [stage.id, stage]));
      expect(stages.select).toMatchObject({ details: [selected], steps: [{ id: "select", route, sessions: 1 }] });
      expect(stages.analysis).toMatchObject({ details: [{ title: "Engines" }], steps: [{ id: "engine-semgrep", stage: "analysis", counts: { out: 2 } }] });
      expect(await after.sessions(run.id, "select")).toEqual({ sessions: [session] });
      expect((await stat(join(history, run.id, "output", "session.select.1.json"))).mode & 0o777).toBe(0o600);
      expect((await stat(history)).mode & 0o777).toBe(0o700);
      expect((await stat(join(history, run.id, "details.json"))).mode & 0o777).toBe(0o600);
      expect((await stat(join(history, run.id, "output", "leveret-0123456789ab.claude.log"))).mode & 0o777).toBe(0o600);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("reads a settled review's sessions from the history, even when its transcripts fail to read, and not past the history's days", async () => {
    const dir = await mkdtemp(join(tmpdir(), "leveret-history-"));
    try {
      let days = 30;
      const activity = new ReviewActivity(async (names, outputDir) => { if (outputDir) throw new Error("EIO"); return names.map((name) => ({ name })); });
      await activity.remember(new ReviewHistory(join(dir, "review-history"), "8090", () => days));
      const run = activity.start(pr);
      const path = await writeProgress(dir, { phases: [], containers: [], seen: [{ name: "leveret-0123456789ab" }] });
      run.trackProgress(path);
      await mkdir(operatorOutputDir(path));
      const session = { step: "select", attempt: 1, container: "leveret-0123456789ab", route: { harness: "codex" }, startedAt: "2026-12-11T09:00:00.000Z", prompt: "choose", files: [], schema: {} };
      await writeFile(join(operatorOutputDir(path), sessionFile("select", 1)), JSON.stringify(session));
      await run.settle();
      // the App removes the runner's folder before the review's job returns
      await rm(operatorOutputDir(path), { recursive: true });
      expect(await activity.sessions(run.id, "select")).toEqual({ sessions: [session] });
      run.finish("succeeded");
      expect(await activity.sessions(run.id, "select")).toEqual({ sessions: [session] });
      // a retention that ends before the review did: one of 0 days can end in the millisecond it finished
      days = -1;
      expect(await activity.sessions(run.id, "select")).toBeUndefined();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("copies the files after one that fails to copy, and offers no whole entry without a history", async () => {
    const dir = await mkdtemp(join(tmpdir(), "leveret-history-"));
    try {
      const history = new ReviewHistory(dir, "8090", () => 30);
      const id = "00000000-0000-4000-8000-000000000009";
      const from = join(dir, "runner");
      await mkdir(from);
      await writeFile(join(from, sessionFile("lens-a", 1)), "{}");
      await writeFile(join(from, sessionFile("lens-a", 2)), "{}");
      await writeFile(join(from, "leveret-0123456789ab.claude.log"), "x\n");
      // the first record's copy fails: a folder is where it would go
      await mkdir(join(history.output(id), sessionFile("lens-a", 1)), { recursive: true });
      await history.keepOutput(id, from);
      expect(await readdir(history.output(id))).toEqual(expect.arrayContaining([sessionFile("lens-a", 2), "leveret-0123456789ab.claude.log"]));

      const entries = [{ kind: "text" as const, text: "x", ref: `0.${"0".repeat(16)}.0` }];
      const activity = new ReviewActivity(async (names) => names.map((name) => ({ name, output: { format: "text" as const, entries } })));
      const run = activity.start(pr);
      run.trackProgress(await writeProgress(dir, { phases: [], containers: [], seen: [{ name: "leveret-0123456789ab" }] }));
      await run.settle();
      run.finish("succeeded");
      expect((await activity.details(run.id))!.containers).toMatchObject([{ output: { entries: [{ kind: "text", text: "x" }] } }]);
      expect(JSON.stringify((await activity.details(run.id))!.containers)).not.toContain("ref");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("reads a peer's file as it grows, waits for a line still being written, and starts over when the peer replaces it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "leveret-history-"));
    try {
      const history = new ReviewHistory(dir, "8090", () => 30);
      const row = (n: number) => JSON.stringify({ id: `00000000-0000-4000-8000-00000000000${n}`, review: pr, startedAt: new Date().toISOString(), finishedAt: new Date().toISOString(), elapsedMs: 1, outcome: "failed", instance: "8091" });
      const peer = join(dir, "8091.jsonl");
      await writeFile(peer, `${row(1)}\n${row(2).slice(0, 20)}`);
      expect(ids(await history.read())).toEqual([JSON.parse(row(1)).id]);
      await writeFile(peer, `${row(1)}\n${row(2)}\n`);
      expect(ids(await history.read())).toEqual([JSON.parse(row(2)).id]);
      // the peer pruned at its start (a new file) and has since written more than this one had read
      await writeFile(`${peer}.tmp`, `${row(3)}\n${row(4)}\n${row(5)}\n`);
      await rename(`${peer}.tmp`, peer);
      expect(ids(await history.read())).toEqual([3, 4, 5].map((n) => JSON.parse(row(n)).id));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("sees what a peer instance finishes while both run, once", async () => {
    const dir = await mkdtemp(join(tmpdir(), "leveret-history-"));
    try {
      const blue = new ReviewActivity();
      const green = new ReviewActivity();
      await blue.remember(new ReviewHistory(dir, "8090", () => 30));
      await green.remember(new ReviewHistory(dir, "8091", () => 30));
      const first = blue.start(pr);
      first.finish("failed");
      expect(ids(await green.list())).toEqual([first.id]);
      const second = blue.start({ ...pr, pr: 8 });
      second.finish("succeeded");
      expect(ids(await green.list())).toEqual([second.id, first.id]);
      // its own reviews are not read back as restored copies
      expect(await blue.list()).toEqual([expect.not.objectContaining({ restored: true }), expect.not.objectContaining({ restored: true })]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("drops reviews and their files older than the configured days, keeping the review when the copy is cut", async () => {
    const dir = await mkdtemp(join(tmpdir(), "leveret-history-"));
    try {
      let days = 2;
      const history = new ReviewHistory(dir, "8090", () => days);
      const old = { id: "00000000-0000-4000-8000-000000000001", review: pr, startedAt: "2020-01-01T00:00:00.000Z", finishedAt: "2020-01-01T00:01:00.000Z", elapsedMs: 1, outcome: "failed", instance: "8090" };
      const recent = { ...old, id: "00000000-0000-4000-8000-000000000002", finishedAt: new Date().toISOString() };
      history.save(old, {});
      history.save(recent, {});
      await utimes(join(dir, old.id), new Date("2020-01-01"), new Date("2020-01-01"));
      // a peer's old row is only hidden; its owner prunes it
      await writeFile(join(dir, "8091.jsonl"), `${JSON.stringify({ ...old, id: "00000000-0000-4000-8000-000000000003", instance: "8091" })}\n`);

      const activity = new ReviewActivity();
      await activity.remember(history);
      expect(ids(await activity.list())).toEqual([recent.id]);
      expect((await readdir(dir)).sort()).toEqual([recent.id, "8090.jsonl", "8091.jsonl"].sort());
      expect(await readFile(join(dir, "8090.jsonl"), "utf8")).not.toContain(old.id);
      // a running instance forgets what grows old while it runs
      days = 0;
      expect(ids(await activity.list())).toEqual([]);
      days = 2;

      // an output past the bound keeps its newest end, after a marker
      const from = join(dir, "runner");
      await mkdir(from);
      await writeFile(join(from, "leveret-0123456789ab.claude.log"), Buffer.alloc(OUTPUT_FILE_BYTES + 10, "x"));
      // a link out of the runner's folder is not followed
      await writeFile(join(dir, "secret"), "not output");
      await symlink(join(dir, "secret"), join(from, "leveret-0123456789ab.codex.log"));
      await history.keepOutput(recent.id, from);
      const kept = await readFile(join(history.output(recent.id), "leveret-0123456789ab.claude.log"), "utf8");
      expect(kept.startsWith("\t[10 earlier bytes of this output were not kept]\n")).toBe(true);
      expect(kept.length).toBe(OUTPUT_FILE_BYTES + "\t[10 earlier bytes of this output were not kept]\n".length);
      expect(await readdir(history.output(recent.id))).toEqual(["leveret-0123456789ab.claude.log"]);

      // output files that take the whole budget leave the sessions' records whole; one past a file's bound is not cut
      const busy = join(dir, "busy");
      await mkdir(busy);
      // sparse: their size, without their bytes
      const sized = async (name: string, size: number) => { await writeFile(join(busy, name), ""); await truncate(join(busy, name), size); };
      for (let index = 0; index < 17; index++) await sized(`leveret-${String(index).padStart(12, "0")}.codex.log`, OUTPUT_FILE_BYTES);
      await writeFile(join(busy, sessionFile("lens-a", 1)), "{}");
      await sized(sessionFile("lens-a", 2), OUTPUT_FILE_BYTES + 1);
      await history.keepOutput(old.id, busy);
      const copied = await readdir(history.output(old.id));
      expect(copied).toContain(sessionFile("lens-a", 1));
      expect(copied).not.toContain(sessionFile("lens-a", 2));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
