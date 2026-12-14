import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { expect, it, vi } from "vitest";
import type { ReviewActivity } from "../src/app/activity.js";
import type { Job } from "../src/app/webhook.js";

// A server with its own App credentials that also serves relay deliveries (pfBlockerNG#4689, 2026-12-14): the
// operator's retry of a relayed review must run on the relay's token, not on the local App, which has no such
// installation (GitHub answers 404 to the installation token request).

const { ready, activity, accepted, pr } = vi.hoisted(() => ({
  ready: Promise.withResolvers<RequestListener>(),
  activity: Promise.withResolvers<ReviewActivity>(),
  accepted: [] as { job: Job; token?: string }[],
  pr: { number: 7, state: "open", head: { sha: "a".repeat(40) },
    base: { ref: "main", sha: "b".repeat(40), repo: { full_name: "o/r", clone_url: "https://github.com/o/r.git" } } },
}));

vi.mock("node:http", async (original) => ({
  ...await original<typeof import("node:http")>(),
  createServer: (handle: RequestListener) => ({ listen: () => ready.resolve(handle) }),
}));
vi.mock("../src/app/instance-api.js", async (original) => ({
  ...await original<typeof import("../src/app/instance-api.js")>(),
  listenForInstance: async (_dir: string, _port: number, served: ReviewActivity) => { activity.resolve(served); return "socket"; },
}));
vi.mock("../src/audit.js", async (original) => ({ ...await original<typeof import("../src/audit.js")>(), createAuditRun: vi.fn().mockRejectedValue(new Error("stop at review setup")) }));
vi.mock("../src/app/journal.js", async (original) => {
  const real = await original<typeof import("../src/app/journal.js")>();
  return { ...real, jobQueue: (dir: string, run: Parameters<typeof real.jobQueue>[1]) => {
    const queue = real.jobQueue(dir, run);
    return { ...queue, accept: (job: Job, token?: string) => { accepted.push({ job, ...(token ? { token } : {}) }); return queue.accept(job, token); } };
  } };
});
vi.mock("../src/app/github.js", async (original) => {
  const octokit = { rest: {
    repos: { getContent: async () => { throw Object.assign(new Error("Not Found"), { status: 404 }); } },
    pulls: { get: async () => ({ data: pr }) },
  } };
  return {
    ...await original<typeof import("../src/app/github.js")>(),
    makeApp: vi.fn(),
    postComment: vi.fn().mockResolvedValue(1),
    // the local App is not installed where the relay's App is
    appAccess: () => ({ botLogin: async () => "local[bot]", octokit: async () => { throw Object.assign(new Error("Not Found"), { status: 404 }); },
      token: async () => { throw Object.assign(new Error("Not Found"), { status: 404 }); } }),
    tokenAccess: (token: string) => ({ botLogin: async () => "leveret-ai[bot]", octokit: async () => octokit, token: async () => token }),
  };
});

it("an operator retry of a relayed review runs on the relay's token although the server has App credentials", async ({ onTestFinished }) => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-server-retry-"));
  const signals = new Set([...process.listeners("SIGHUP"), ...process.listeners("SIGTERM")]);
  onTestFinished(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    for (const signal of ["SIGHUP", "SIGTERM"] as const) for (const listener of process.listeners(signal)) if (!signals.has(listener)) process.off(signal, listener);
    await rm(dir, { recursive: true, force: true });
  });
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const key = join(dir, "key.pem");
  await writeFile(key, "fixture key");
  vi.stubEnv("LEVERET_DATA", dir);
  vi.stubEnv("LEVERET_CONFIG", join(dir, "absent.yml"));
  vi.stubEnv("LEVERET_APP_ID", "1");
  vi.stubEnv("LEVERET_PRIVATE_KEY_PATH", key);
  vi.stubEnv("LEVERET_WEBHOOK_SECRET", "fixture secret");
  vi.stubEnv("LEVERET_SERVES", "o/*");
  vi.stubEnv("LEVERET_RELAY_SIGNING_KEYS", JSON.stringify({ "sig-test": publicKey.export({ format: "jwk" }) }));
  vi.stubEnv("LEVERET_SETTLE_MS", "0");
  vi.stubEnv("LEVERET_RUNNER", "true");
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  await import("../src/app/server.js");
  const handler = await ready.promise;

  const body = JSON.stringify({ action: "opened", pull_request: pr, repository: { full_name: "o/r" }, installation: { id: 42 } });
  const timestamp = Math.floor(Date.now() / 1000);
  const configHash = "c".repeat(64);
  const signed = ["v1", timestamp, "delivery-1", "o/r", 42, "pull_request", createHash("sha256").update(body).digest("hex"), configHash].join("\n");
  const req = Object.assign(new PassThrough(), { method: "POST", url: "/", headers: {
    authorization: "Bearer ghs_relay", "x-github-delivery": "delivery-1", "x-github-event": "pull_request",
    "x-leveret-config-hash": configHash, "x-leveret-installation-id": "42", "x-leveret-key-id": "sig-test",
    "x-leveret-repository": "o/r", "x-leveret-signature": sign(null, Buffer.from(signed), privateKey).toString("base64url"),
    "x-leveret-timestamp": String(timestamp),
  } }) as unknown as IncomingMessage;
  const res = { writeHead: vi.fn().mockReturnThis(), end: vi.fn() };
  handler(req, res as unknown as ServerResponse);
  req.end(body);

  const served = await activity.promise;
  const failed = await vi.waitFor(async () => {
    const [review] = await served.list();
    if (!review?.canRetry) throw new Error("the relayed review has not failed yet");
    return review;
  }, { timeout: 5_000 });
  expect(res.writeHead).toHaveBeenCalledWith(202);
  expect(accepted).toEqual([expect.objectContaining({ token: "ghs_relay" })]);

  expect(await served.retry(failed.id)).toBe("accepted");
  expect(accepted).toHaveLength(2);
  expect(accepted[1]).toMatchObject({ job: { kind: "review", action: "operator-retry", installationId: 42 }, token: "ghs_relay" });
  // the retry ends (at the same mocked audit failure) before its data directory goes
  await vi.waitFor(async () => {
    const reviews = await served.list();
    if (reviews.length < 2 || reviews.some((review) => !review.canRetry)) throw new Error("the retry is still running");
  }, { timeout: 5_000 });
}, 10_000);
