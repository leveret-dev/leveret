import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ReviewActivity } from "../src/app/activity.js";

const pr = { repo: "owner/repo", pr: 7, headSha: "a".repeat(40), action: "opened" };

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
  const writeProgress = async (dir: string, progress: object) => {
    const path = join(dir, "operator-progress.json");
    await writeFile(path, JSON.stringify(progress));
    return path;
  };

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
