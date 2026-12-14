import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { PullRequestReviews } from "../src/app/pr-reviews.js";

const pr = { repo: "O/R", pr: 7 };

const store = async (onTestFinished: (fn: () => Promise<void>) => void): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-pr-reviews-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  return dir;
};

it("lets one review of a pull request run at a time, and takes over the mark of a process that is gone", async ({ onTestFinished }) => {
  const dir = await store(onTestFinished);
  const reviews = new PullRequestReviews(dir);
  expect(await reviews.running(pr)).toBe(false);
  const release = await reviews.claim(pr);
  expect(release).toBeTypeOf("function");
  // another instance on the same data directory sees it, whatever the repository's case
  const peer = new PullRequestReviews(dir);
  expect(await peer.running({ repo: "o/r", pr: 7 })).toBe(true);
  expect(await peer.claim(pr)).toBeUndefined();
  // another pull request is not held back
  const other = await peer.claim({ repo: "o/r", pr: 8 });
  expect(other).toBeTypeOf("function");
  await release!();
  expect(await reviews.running(pr)).toBe(false);
  const again = await peer.claim(pr);
  expect(again).toBeTypeOf("function");
  // a stale release never ends the claim that followed it
  await release!();
  expect(await reviews.running(pr)).toBe(true);
  await again!();

  // a process that died mid-review left its mark: pid 2^22 + 1 is past Linux's pid limit, so never a live process
  const [hash] = await readdir(dir);
  await writeFile(join(dir, hash!, "pr-7", "running"), "4194305 1\nx");
  expect(await reviews.running(pr)).toBe(false);
  expect(await reviews.claim(pr)).toBeTypeOf("function");
});

it("keeps a pause and a queued request on disk, so a new server instance sees them", async ({ onTestFinished }) => {
  const dir = await store(onTestFinished);
  const first = new PullRequestReviews(dir);
  expect(await first.pause(pr)).toBe(true);
  expect(await first.pause(pr)).toBe(false);
  expect(await first.queue(pr, false)).toBe(true);
  // requests queued behind the same review make one; a full review among them wins
  expect(await first.queue(pr, true)).toBe(false);
  expect(await first.queue(pr, false)).toBe(false);

  const restarted = new PullRequestReviews(dir);
  expect(await restarted.paused(pr)).toBe(true);
  expect(await restarted.take(pr)).toEqual({ full: true });
  expect(await restarted.take(pr)).toBeUndefined();
  await restarted.resume(pr);
  expect(await first.paused(pr)).toBe(false);

  await first.pause(pr);
  await first.queue(pr, false);
  await first.clear(pr);
  expect(await restarted.paused(pr)).toBe(false);
  expect(await restarted.take(pr)).toBeUndefined();
});
