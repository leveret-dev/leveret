import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { PausedPullRequests } from "../src/app/pr-reviews.js";

it("keeps a pause on disk, so a new server instance sees it, whatever the repository's case", async ({ onTestFinished }) => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-pr-reviews-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const first = new PausedPullRequests(join(dir, "paused"));
  expect(await first.paused({ repo: "O/R", pr: 7 })).toBe(false);
  expect(await first.pause({ repo: "O/R", pr: 7 })).toBe(true);
  expect(await first.pause({ repo: "o/r", pr: 7 })).toBe(false);

  const restarted = new PausedPullRequests(join(dir, "paused"));
  expect(await restarted.paused({ repo: "o/r", pr: 7 })).toBe(true);
  expect(await restarted.paused({ repo: "o/r", pr: 8 })).toBe(false);
  await restarted.resume({ repo: "o/r", pr: 7 });
  expect(await first.paused({ repo: "O/R", pr: 7 })).toBe(false);
});
