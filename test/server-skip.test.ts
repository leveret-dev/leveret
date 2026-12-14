import { createHmac } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { expect, it, vi } from "vitest";

const { audit, getContent, postComment, ready, pr } = vi.hoisted(() => ({
  postComment: vi.fn().mockResolvedValue(1),
  audit: vi.fn().mockRejectedValue(new Error("stop at review setup")),
  getContent: vi.fn().mockResolvedValue({ data: "review:\n  auto: false\n" }),
  ready: Promise.withResolvers<RequestListener>(),
  pr: { number: 7, state: "open", title: "Add a feature", head: { sha: "a".repeat(40) },
    base: { ref: "main", sha: "b".repeat(40), repo: { full_name: "o/r", clone_url: "https://github.com/o/r.git" } } },
}));

vi.mock("node:http", async (original) => ({
  ...await original<typeof import("node:http")>(),
  createServer: (handle: RequestListener) => ({ listen: () => ready.resolve(handle) }),
}));
// the instance API listens on a real socket; node:http is stubbed above
vi.mock("../src/app/instance-api.js", async (original) => ({
  ...await original<typeof import("../src/app/instance-api.js")>(),
  listenForInstance: async () => "socket",
}));
vi.mock("../src/audit.js", async (original) => ({ ...await original<typeof import("../src/audit.js")>(), createAuditRun: audit }));
vi.mock("../src/app/github.js", async (original) => ({
  ...await original<typeof import("../src/app/github.js")>(),
  makeApp: vi.fn(),
  postComment,
  appAccess: () => ({
    botLogin: async () => "leveret-ai[bot]",
    octokit: async () => ({ rest: {
      repos: { getCollaboratorPermissionLevel: async () => ({ data: { permission: "write" } }), getContent },
      pulls: { get: async () => ({ data: pr }) },
    } }),
  }),
}));

it("skips an automatic review the base branch's settings turn off without waiting for the pull request to settle", async ({ onTestFinished }) => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-server-skip-"));
  const signals = new Set(process.listeners("SIGHUP"));
  onTestFinished(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    for (const listener of process.listeners("SIGHUP")) if (!signals.has(listener)) process.off("SIGHUP", listener);
    // the last review still records its history as the test ends
    await rm(dir, { recursive: true, force: true, maxRetries: 10 });
  });
  const config = join(dir, "config.yml");
  const key = join(dir, "key.pem");
  await writeFile(config, "schema: leveret.server-config/v1\nreview: { auto: true }\n");
  await writeFile(key, "fixture key");
  vi.stubEnv("LEVERET_DATA", dir);
  vi.stubEnv("LEVERET_CONFIG", config);
  vi.stubEnv("LEVERET_APP_ID", "1");
  vi.stubEnv("LEVERET_PRIVATE_KEY_PATH", key);
  vi.stubEnv("LEVERET_WEBHOOK_SECRET", "fixture secret");
  // an hour-long quiet period: the skip must not wait for it
  vi.stubEnv("LEVERET_SETTLE_MS", "3600000");
  await import("../src/app/server.js");
  const handler = await ready.promise;

  const skipped = Promise.withResolvers<string>();
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    if (String(chunk).includes("review skipped by the repository's configuration")) skipped.resolve(String(chunk));
    return true;
  });
  const send = (action: string) => {
  const body = JSON.stringify({ action, pull_request: pr, installation: { id: 1 } });
  const req = Object.assign(new PassThrough(), { method: "POST", headers: {
    "content-type": "application/json", "x-github-event": "pull_request",
    "x-hub-signature-256": `sha256=${createHmac("sha256", "fixture secret").update(body).digest("hex")}`,
  } }) as unknown as IncomingMessage;
  const res = { writeHead: vi.fn().mockReturnThis(), end: vi.fn() };
  handler(req, res as unknown as ServerResponse);
  req.end(body);
  return res;
  };

  const res = send("synchronize");
  expect(await skipped.promise).toContain("`review.auto` is false in `.leveret.yml`");
  expect(res.writeHead).toHaveBeenCalledWith(202);
  expect(getContent).toHaveBeenCalledWith(expect.objectContaining({ owner: "o", repo: "r", path: ".leveret.yml", ref: "b".repeat(40) }));
  expect(audit).not.toHaveBeenCalled();
  expect(postComment).not.toHaveBeenCalled();

  // an opened pull request gets the one auto-off notice, still without a clone
  const noticed = Promise.withResolvers<void>();
  postComment.mockImplementationOnce(async () => { noticed.resolve(); return 2; });
  send("opened");
  await noticed.promise;
  expect(postComment).toHaveBeenCalledTimes(1);
  expect(audit).not.toHaveBeenCalled();

  // without a runner the review fails before its setup, the acknowledgement and the clone
  vi.stubEnv("LEVERET_SETTLE_MS", "0");
  const failed = Promise.withResolvers<string>();
  postComment.mockImplementationOnce(async (_access: unknown, _repo: string, _pr: number, body: string) => { failed.resolve(body); return 3; });
  getContent.mockResolvedValueOnce({ data: "review:\n  auto: true\n" });
  send("synchronize");
  expect(await failed.promise).toContain("no runner is configured");
  expect(audit).not.toHaveBeenCalled();

  // a failed read falls back to the review path, which reads the settings from its clone
  vi.stubEnv("LEVERET_RUNNER", "true");
  const started = Promise.withResolvers<void>();
  audit.mockImplementationOnce(async () => { started.resolve(); throw new Error("stop at review setup"); });
  getContent.mockRejectedValueOnce(Object.assign(new Error("Server Error"), { status: 500 }));
  send("synchronize");
  await started.promise;
  expect(audit).toHaveBeenCalledTimes(1);
}, 10_000);
