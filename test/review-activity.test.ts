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
