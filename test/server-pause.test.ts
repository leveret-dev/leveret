import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { createServer as createNetServer } from "node:net";
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { expect, it, vi } from "vitest";
import type { ReviewActivity } from "../src/app/activity.js";
import { ackMessage, QUEUED_MESSAGE as QUEUED } from "../src/app/render.js";
import { reviewJobFor } from "../src/app/webhook.js";

// One review of a pull request at a time: a push during a review pauses follow-up reviews, and a writer's request
// waits behind the review, then reviews the newest head.

const { ready, activity, events, upstream, reviews, gates, comments, reads } = vi.hoisted(() => ({
  ready: Promise.withResolvers<RequestListener>(),
  activity: Promise.withResolvers<ReviewActivity>(),
  events: [] as { name: string; payload: Record<string, unknown> }[],
  upstream: { dir: "", base: "", head: "" },
  reviews: [] as unknown[],
  // each review that records its scope waits for the next gate, when one is set
  gates: [] as PromiseWithResolvers<void>[],
  comments: [] as string[],
  // each read of the pull request, once its answer is taken, runs the next of these before it answers
  reads: [] as (() => unknown)[],
}));

const pr = () => ({ number: 7, state: "open", title: "t", head: { sha: upstream.head },
  base: { ref: "main", sha: upstream.base, repo: { full_name: "o/r", clone_url: upstream.dir } } });

// a blue/green peer's review is looked at again every 15 seconds: at once here
vi.mock("node:timers/promises", async (original) => {
  const timers = await original<typeof import("node:timers/promises")>();
  return { ...timers, setTimeout: (ms: number, value?: unknown, options?: object) => timers.setTimeout(Math.min(ms, 50), value, options) };
});
vi.mock("node:http", async (original) => ({
  ...await original<typeof import("node:http")>(),
  createServer: (handle: RequestListener) => ({ listen: () => ready.resolve(handle) }),
}));
vi.mock("../src/app/instance-api.js", async (original) => ({
  ...await original<typeof import("../src/app/instance-api.js")>(),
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
      pulls: { get: async () => { const data = pr(); await reads.shift()?.(); return { data }; } },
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
  // the reviews that hold a gate
  let held = 0;
  // `count` requests listed, all ended but the reviews that hold a gate and `waiting` more
  const settled = (count: number, waiting = 0) => vi.waitFor(async () => {
    const all = await served.list();
    if (all.length < count || all.filter((review) => review.status !== "running").length < count - held - waiting) throw new Error("not there yet");
    return all;
  }, { timeout: 30_000, interval: 20 });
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
  expect(comments).toEqual([ackMessage(upstream.head)]);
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

  // two writers' requests during it make one waiting request, with one notice; each waits from its arrival, not after
  // a quiet period the running review could end in
  vi.stubEnv("LEVERET_SETTLE_MS", "600000");
  command("@leveret-ai review");
  await vi.waitFor(() => { if (!comments.includes(QUEUED)) throw new Error("not queued"); }, { timeout: 30_000, interval: 20 });
  command("@leveret-ai full review");
  await settled(6, 1);
  vi.stubEnv("LEVERET_SETTLE_MS", "0");
  expect(comments.slice(2)).toEqual([QUEUED]);
  expect((await served.list())[0]).toMatchObject({ status: "skipped", reason: expect.stringContaining("queued with the request") });
  expect(scopes()).toHaveLength(1);

  // the review ends; the waiting one reviews the head the pull request has by then, and lifts the pause
  upstream.head = await commit({ "a.ts": "a\nb\nc\n" });
  first();
  await vi.waitFor(() => { if (scopes().length < 2) throw new Error("not picked up"); }, { timeout: 30_000, interval: 20 });
  expect(scopes()[1]).toMatchObject({ mode: "full", head: upstream.head, requested: true });
  await settled(6);
  expect(scopes()).toHaveLength(2);
  push();
  await vi.waitFor(() => { if (scopes().length < 3) throw new Error("the pause was not lifted"); }, { timeout: 30_000, interval: 20 });

  // a waiting request with nothing new since the review it waited for reviews nothing
  await settled(7);
  const second = await hold(push);
  command("@leveret-ai resume");
  await vi.waitFor(() => { if (comments.at(-1) !== QUEUED) throw new Error("not queued"); }, { timeout: 30_000, interval: 20 });
  // the running review publishes this head
  reviews.push({ id: 3, user: { login: "leveret-ai[bot]", type: "Bot" }, commit_id: upstream.head, body: `## 🐇 Leveret review\n\n<!-- leveret:reviewed-head=${upstream.head} -->` });
  second();
  const all = await settled(9);
  expect(all[0]).toMatchObject({ status: "skipped", reason: "no change since the last reviewed head", headSha: upstream.head });

  // closing the pull request forgets its pause
  const pauses = join(dir, "data", "paused");
  upstream.head = await commit({ "a.ts": "a\nb\nc\nd\n" });
  const third = await hold(push);
  upstream.head = await commit({ "a.ts": "a\nb\nc\nd\ne\n" });
  push();
  await settled(11);
  third();
  await settled(11);
  expect(await readdir(pauses)).toHaveLength(1);
  // a request a restart runs again from the journal is held by the pause like any other
  const [port] = await readdir(join(dir, "data", "jobs"));
  const resumedJob = { ...reviewJobFor(pr(), "synchronize", "pull_request", undefined, 1) };
  await writeFile(join(dir, "data", "jobs", port!, "resumed.json"), JSON.stringify({ id: "resumed", job: resumedJob }));
  process.emit("SIGHUP");
  await settled(12);
  expect((await served.list())[0]).toMatchObject({ status: "skipped", reason: "follow-up reviews of this pull request are paused" });
  const clear = async () => {
    deliver("pull_request", { action: "closed", pull_request: pr() });
    await vi.waitFor(async () => { if ((await readdir(pauses)).length) throw new Error("not cleared"); }, { timeout: 30_000, interval: 20 });
  };
  await clear();

  // a review a blue/green peer runs holds the pull request the same way, read from its instance socket
  const peerReviews: Record<string, unknown>[] = [{ id: "peer", repo: "o/r", pr: 7, headSha: "h0", reviewing: "h0", status: "running", startedAt: "", canRetry: false }];
  let peerDown = false;
  const peer = createNetServer((socket) => socket.once("data", () => {
    const body = JSON.stringify(peerReviews);
    socket.end(peerDown ? "HTTP/1.1 500 Internal Server Error\r\ncontent-length: 0\r\nconnection: close\r\n\r\n"
      : `HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: ${Buffer.byteLength(body)}\r\nconnection: close\r\n\r\n${body}`);
  }));
  await mkdir(join(dir, "data", "instances"), { recursive: true });
  await new Promise<void>((resolve) => peer.listen(join(dir, "data", "instances", "8091.sock"), resolve));
  onTestFinished(() => new Promise<void>((resolve) => peer.close(() => resolve())));
  // the server's own switch decides before any pause
  await writeFile(join(dir, "absent.yml"), "schema: leveret.server-config/v1\nreview:\n  auto: false\n");
  push();
  await settled(13);
  expect((await served.list())[0]).toMatchObject({ status: "skipped", reason: "automatic reviews are off in the server configuration" });
  expect(await readdir(pauses)).toEqual([]);
  await writeFile(join(dir, "absent.yml"), "schema: leveret.server-config/v1\n");
  // a peer that does not answer may be reviewing it
  peerDown = true;
  let notices = comments.length;
  push();
  await settled(14);
  expect(comments.slice(notices)).toEqual([expect.stringContaining("active development")]);
  peerDown = false;
  await clear();
  notices = comments.length;
  push();
  await settled(15);
  expect(comments.slice(notices)).toEqual([expect.stringContaining("active development")]);
  expect((await served.list())[0]).toMatchObject({ status: "skipped", reason: expect.stringContaining("paused") });

  // a full review that waited for the peer's review of this same head, which succeeded, reviews only what is new
  peerReviews[0] = { ...peerReviews[0], reviewing: upstream.head };
  command("@leveret-ai full review");
  await vi.waitFor(() => { if (comments.at(-1) !== QUEUED) throw new Error("not queued"); }, { timeout: 30_000, interval: 20 });
  reviews.push({ id: 4, user: { login: "leveret-ai[bot]", type: "Bot" }, commit_id: upstream.head, body: `## 🐇 Leveret review\n\n<!-- leveret:reviewed-head=${upstream.head} -->` });
  // a push lands just after the pull request is read again: the review that read decides on is the one that runs
  const read = upstream.head;
  const pushed = await commit({ "a.ts": "a\nb\nc\nd\ne\npushed\n" });
  upstream.head = read;
  git("update-ref", "refs/pull/7/head", read);
  reads.push(() => { upstream.head = pushed; git("update-ref", "refs/pull/7/head", pushed); });
  peerReviews[0] = { ...peerReviews[0], status: "succeeded" };
  const downgraded = await settled(16);
  expect(downgraded[0]).toMatchObject({ status: "skipped", reason: "no change since the last reviewed head" });

  // a request still waiting on the peer is no review there
  peerReviews[0] = { ...peerReviews[0], id: "peer-2", reviewing: null, status: "running" };
  upstream.head = await commit({ "a.ts": "a\nb\nc\nd\ne\nf\n" });
  push();
  await vi.waitFor(() => { if (scopes().at(-1)?.head !== upstream.head) throw new Error("not reviewed"); }, { timeout: 30_000, interval: 20 });
  await settled(17);

  // a request whose wait ended keeps its turn while it reads the pull request again: one made meanwhile waits for it
  peerReviews[0] = { ...peerReviews[0], id: "peer-3", reviewing: upstream.head, status: "running" };
  notices = comments.length;
  command("@leveret-ai review");
  await vi.waitFor(() => { if (comments.length === notices) throw new Error("not queued"); }, { timeout: 30_000, interval: 20 });
  const reading = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<void>();
  reads.push(() => { reading.resolve(); return answer.promise; });
  peerReviews[0] = { ...peerReviews[0], status: "succeeded" };
  await reading.promise;
  command("@leveret-ai review");
  await vi.waitFor(() => { if (comments.length === notices + 1) throw new Error("not queued"); }, { timeout: 30_000, interval: 20 });
  expect(comments.slice(notices)).toEqual([QUEUED, QUEUED]);
  answer.resolve();
  await settled(19);
}, 60_000);
