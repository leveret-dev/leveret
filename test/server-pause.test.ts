import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { expect, it, vi } from "vitest";
import type { ReviewActivity } from "../src/app/activity.js";

// One review of a pull request at a time: a push during a review pauses follow-up reviews, and a writer's request
// waits behind the review, then reviews the newest head.

const { ready, activity, events, upstream, reviews, gates, comments } = vi.hoisted(() => ({
  ready: Promise.withResolvers<RequestListener>(),
  activity: Promise.withResolvers<ReviewActivity>(),
  events: [] as { name: string; payload: Record<string, unknown> }[],
  upstream: { dir: "", base: "", head: "" },
  reviews: [] as unknown[],
  // each review that records its scope waits for the next gate, when one is set
  gates: [] as PromiseWithResolvers<void>[],
  comments: [] as string[],
}));

const pr = () => ({ number: 7, state: "open", title: "t", head: { sha: upstream.head },
  base: { ref: "main", sha: upstream.base, repo: { full_name: "o/r", clone_url: upstream.dir } } });

vi.mock("node:http", async (original) => ({
  ...await original<typeof import("node:http")>(),
  createServer: (handle: RequestListener) => ({ listen: () => ready.resolve(handle) }),
}));
vi.mock("../src/app/instance-api.js", () => ({
  listenForInstance: async (_dir: string, _port: number, served: ReviewActivity) => { activity.resolve(served); return "socket"; },
}));
// recording a scope with something to review ends the review there, once its gate opens
vi.mock("../src/audit.js", async (original) => ({
  ...await original<typeof import("../src/audit.js")>(),
  createAuditRun: async () => new Proxy({}, { get: (_target, property) => {
    if (property === "then" || property === "config") return undefined;
    if (property === "record") return async (_kind: string, name: string, payload: Record<string, unknown>) => {
      events.push({ name, payload });
      if (name === "review_scope" && !(payload.mode === "incremental" && payload.interdiff === "")) {
        await gates.shift()?.promise;
        throw new Error("scope recorded");
      }
    };
    return async () => {};
  } }),
}));
vi.mock("../src/app/github.js", async (original) => ({
  ...await original<typeof import("../src/app/github.js")>(),
  makeApp: vi.fn(),
  postComment: vi.fn(async (_access: unknown, _repo: string, _pr: number, body: string) => comments.push(body)),
  updateComment: vi.fn().mockResolvedValue(undefined),
  reactToComment: vi.fn().mockResolvedValue(undefined),
  fetchReviewThreads: vi.fn().mockRejectedValue(new Error("no threads here")),
  fetchReviews: async () => reviews,
  appAccess: () => ({
    botLogin: async () => "leveret-ai[bot]",
    token: async () => "t",
    octokit: async () => ({ rest: {
      repos: { getCollaboratorPermissionLevel: async () => ({ data: { permission: "write" } }),
        getContent: async () => { throw Object.assign(new Error("Not Found"), { status: 404 }); } },
      pulls: { get: async () => ({ data: pr() }) },
    } }),
  }),
}));

const git = (...args: string[]): string => execFileSync("git", args, { cwd: upstream.dir, encoding: "utf8" }).trim();
const commit = async (files: Record<string, string>): Promise<string> => {
  for (const [path, body] of Object.entries(files)) await writeFile(join(upstream.dir, path), body);
  git("add", "-A");
  git("commit", "-q", "-m", "c");
  const sha = git("rev-parse", "HEAD");
  git("update-ref", "refs/pull/7/head", sha);
  return sha;
};
const QUEUED = "A review is already underway. A new review is queued and will be picked up when the current one finishes, if any changes are detected.";

it("pauses follow-up reviews of a pull request in active development, and queues a writer's request behind the running review", async ({ onTestFinished }) => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-server-pause-"));
  upstream.dir = join(dir, "upstream");
  const signals = new Set([...process.listeners("SIGHUP"), ...process.listeners("SIGTERM")]);
  onTestFinished(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    for (const signal of ["SIGHUP", "SIGTERM"] as const) for (const listener of process.listeners(signal)) if (!signals.has(listener)) process.off(signal, listener);
    await rm(dir, { recursive: true, force: true });
  });
  execFileSync("git", ["init", "-q", "-b", "main", upstream.dir]);
  git("config", "user.email", "t@example.invalid");
  git("config", "user.name", "t");
  upstream.base = await commit({ "a.ts": "a\n" });
  git("switch", "-q", "-c", "pr");
  upstream.head = await commit({ "a.ts": "a\nb\n" });

  const key = join(dir, "key.pem");
  await writeFile(key, "fixture key");
  vi.stubEnv("LEVERET_DATA", join(dir, "data"));
  vi.stubEnv("LEVERET_CONFIG", join(dir, "absent.yml"));
  vi.stubEnv("LEVERET_APP_ID", "1");
  vi.stubEnv("LEVERET_PRIVATE_KEY_PATH", key);
  vi.stubEnv("LEVERET_WEBHOOK_SECRET", "fixture secret");
  vi.stubEnv("LEVERET_SETTLE_MS", "0");
  vi.stubEnv("LEVERET_RUNNER", "true");
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  await import("../src/app/server.js");
  const handler = await ready.promise;
  const served = await activity.promise;

  const deliver = (event: string, payload: object) => {
    const body = JSON.stringify({ ...payload, installation: { id: 1 } });
    const req = Object.assign(new PassThrough(), { method: "POST", url: "/", headers: {
      "content-type": "application/json", "x-github-event": event,
      "x-hub-signature-256": `sha256=${createHmac("sha256", "fixture secret").update(body).digest("hex")}`,
    } }) as unknown as IncomingMessage;
    handler(req, { writeHead: vi.fn().mockReturnThis(), end: vi.fn() } as unknown as ServerResponse);
    req.end(body);
  };
  const push = () => deliver("pull_request", { action: "synchronize", pull_request: pr() });
  let commentId = 0;
  const command = (body: string) => deliver("issue_comment", { action: "created", issue: { number: 7, pull_request: {} },
    repository: { full_name: "o/r" }, comment: { id: ++commentId, user: { login: "writer", type: "User" }, body } });
  const settled = (count: number) => vi.waitFor(async () => {
    const all = await served.list();
    if (all.length < count || all.filter((review) => review.status !== "running").length < count - running()) throw new Error("not there yet");
    return all;
  }, { timeout: 30_000, interval: 20 });
  // the reviews that hold a gate
  let held = 0;
  const running = () => held;
  const scopes = () => events.filter((event) => event.name === "review_scope").map((event) => event.payload);
  const hold = async (send: () => void) => {
    const gate = Promise.withResolvers<void>();
    gates.push(gate);
    const before = scopes().length;
    send();
    await vi.waitFor(() => { if (scopes().length === before) throw new Error("not started"); }, { timeout: 30_000, interval: 20 });
    held++;
    return () => { held--; gate.resolve(); };
  };

  // a review runs; pushes during it pause the pull request, with one notice
  const first = await hold(push);
  // a redelivery of the head under review is no development
  push();
  await settled(2);
  expect(comments).toHaveLength(1);
  upstream.head = await commit({ "a.ts": "a\nb2\n" });
  push();
  await settled(3);
  upstream.head = await commit({ "a.ts": "a\nb3\n" });
  push();
  const pausedList = await settled(4);
  expect(pausedList.filter((review) => review.status === "skipped").map((review) => review.reason)).toEqual([
    expect.stringContaining("paused"), expect.stringContaining("paused"), "a review of this head is running",
  ]);
  expect(comments).toHaveLength(2);
  expect(comments[1]).toContain("active development");
  expect(comments[1]).toContain("`@leveret-ai resume`");
  expect(comments[1]).toContain("`@leveret-ai review`");

  // two writers' requests during it queue one review, with one notice
  command("@leveret-ai review");
  await settled(5);
  command("@leveret-ai full review");
  await settled(6);
  expect(comments.slice(2)).toEqual([QUEUED]);
  expect(scopes()).toHaveLength(1);

  // the review ends; the queued one reviews the head the pull request has by then, and lifts the pause
  upstream.head = await commit({ "a.ts": "a\nb\nc\n" });
  first();
  await vi.waitFor(() => { if (scopes().length < 2) throw new Error("not picked up"); }, { timeout: 30_000, interval: 20 });
  expect(scopes()[1]).toMatchObject({ mode: "full", head: upstream.head, requested: true });
  await settled(7);
  expect(scopes()).toHaveLength(2);
  push();
  await vi.waitFor(() => { if (scopes().length < 3) throw new Error("the pause was not lifted"); }, { timeout: 30_000, interval: 20 });

  // a queued request with nothing new since the review it waited for reviews nothing
  await settled(8);
  const second = await hold(push);
  command("@leveret-ai resume");
  await settled(10);
  expect(comments.at(-1)).toBe(QUEUED);
  // the running review publishes this head
  reviews.push({ id: 3, user: { login: "leveret-ai[bot]", type: "Bot" }, commit_id: upstream.head, body: `## 🐇 Leveret review\n\n<!-- leveret:reviewed-head=${upstream.head} -->` });
  second();
  const all = await settled(11);
  expect(all[0]).toMatchObject({ status: "skipped", reason: "no change since the last reviewed head", headSha: upstream.head });

  // closing the pull request forgets its pause
  const prs = join(dir, "data", "pull-requests");
  upstream.head = await commit({ "a.ts": "a\nb\nc\nd\n" });
  const third = await hold(push);
  upstream.head = await commit({ "a.ts": "a\nb\nc\nd\ne\n" });
  push();
  await settled(13);
  third();
  await settled(13);
  const [repository] = await readdir(prs);
  expect(await readdir(join(prs, repository!, "pr-7"))).toEqual(["paused"]);
  deliver("pull_request", { action: "closed", pull_request: pr() });
  await vi.waitFor(async () => { if ((await readdir(join(prs, repository!, "pr-7"))).length) throw new Error("not cleared"); }, { timeout: 30_000, interval: 20 });
}, 60_000);
