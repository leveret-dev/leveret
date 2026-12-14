import { createHmac } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { expect, it, vi } from "vitest";

const { audit, ready, pr } = vi.hoisted(() => ({
  audit: vi.fn().mockRejectedValue(new Error("stop at review setup")),
  ready: Promise.withResolvers<RequestListener>(),
  pr: { number: 7, state: "open", head: { sha: "a".repeat(40) },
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
  postComment: vi.fn().mockResolvedValue(1),
  appAccess: () => ({
    botLogin: async () => "leveret-ai[bot]",
    octokit: async () => ({ rest: {
      repos: { getCollaboratorPermissionLevel: async () => ({ data: { permission: "write" } }),
        getContent: async () => { throw Object.assign(new Error("Not Found"), { status: 404 }); } },
      pulls: { get: async () => ({ data: pr }) },
    } }),
  }),
}));

it("acknowledges an automatic webhook without starting review setup when host auto is off, but starts setup for a writer's request", async ({ onTestFinished }) => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-server-test-"));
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
  await writeFile(config, "schema: leveret.server-config/v1\nreview: { auto: false }\n");
  await writeFile(key, "fixture key");
  vi.stubEnv("LEVERET_DATA", dir);
  vi.stubEnv("LEVERET_CONFIG", config);
  vi.stubEnv("LEVERET_APP_ID", "1");
  vi.stubEnv("LEVERET_PRIVATE_KEY_PATH", key);
  vi.stubEnv("LEVERET_WEBHOOK_SECRET", "fixture secret");
  vi.stubEnv("LEVERET_SETTLE_MS", "0");
  vi.stubEnv("LEVERET_RUNNER", "true");
  await import("../src/app/server.js");
  const handler = await ready.promise;

  let blocked = Promise.withResolvers<boolean>();
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    if (String(chunk).includes("automatic review skipped by server configuration")) blocked.resolve(true);
    if (String(chunk).includes("audit initialization failed")) blocked.resolve(false);
    return true;
  });
  const send = (event: string, payload: object) => {
    const body = JSON.stringify({ ...payload, installation: { id: 1 } });
    const req = Object.assign(new PassThrough(), { method: "POST", headers: {
      "content-type": "application/json", "x-github-event": event,
      "x-hub-signature-256": `sha256=${createHmac("sha256", "fixture secret").update(body).digest("hex")}`,
    } }) as unknown as IncomingMessage;
    const res = { writeHead: vi.fn().mockReturnThis(), end: vi.fn() };
    handler(req, res as unknown as ServerResponse);
    req.end(body);
    return res;
  };

  const opened = send("pull_request", { action: "opened", pull_request: pr });
  expect(await blocked.promise).toBe(true);
  expect(opened.writeHead).toHaveBeenCalledWith(202);
  expect(audit).not.toHaveBeenCalled();

  blocked = Promise.withResolvers<boolean>();
  const command = send("issue_comment", { action: "created", issue: { number: 7, pull_request: {} },
    repository: { full_name: "o/r" }, comment: { id: 1, user: { login: "writer", type: "User" }, body: "@leveret-ai review" } });
  expect(await blocked.promise).toBe(false);
  expect(command.writeHead).toHaveBeenCalledWith(202);
  expect(audit).toHaveBeenCalledTimes(1);
}, 10_000);
