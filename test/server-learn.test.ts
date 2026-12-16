import { createHmac } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { expect, it, vi } from "vitest";
import { OperatorLearnings } from "../src/app/learnings.js";

// From a maintainer's reply, delivered as GitHub does, to the learning the next review reads: only GitHub and the
// runner's model are stand-ins.

const ready = vi.hoisted(() => Promise.withResolvers<RequestListener>());

// replies gather for two minutes: briefly here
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
  listenForInstance: async () => "socket",
}));
vi.mock("../src/app/github.js", async (original) => {
  const finding = { __typename: "Bot", login: "leveret-ai" };
  const thread = { path: "a.ts", originalLine: 1, isResolved: false,
    comments: { nodes: [{ databaseId: 5, author: finding, body: "no timeout", diffHunk: "@@", originalCommit: { oid: "a".repeat(40) } }] },
    replies: { nodes: [{ author: finding, body: "no timeout" }, { author: { __typename: "User", login: "writer" }, body: "Rejected: the suite's timeout reports a hang." }] } };
  return {
    ...await original<typeof import("../src/app/github.js")>(),
    makeApp: vi.fn(),
    appAccess: () => ({}),
    canWrite: async (_access: unknown, _repo: string, login: string) => login === "writer",
    fileAtCommit: async () => undefined,
    fetchReviewThreads: async () => ({ data: { repository: { pullRequest: { reviewThreads: { nodes: [thread] } } } } }),
  };
});

it("turns a maintainer's reply into a learning reviews read, and ignores an outsider's", async ({ onTestFinished }) => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-server-learn-"));
  const signals = new Set([...process.listeners("SIGHUP"), ...process.listeners("SIGTERM")]);
  onTestFinished(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    for (const signal of ["SIGHUP", "SIGTERM"] as const) for (const listener of process.listeners(signal)) if (!signals.has(listener)) process.off(signal, listener);
    await rm(dir, { recursive: true, force: true });
  });
  // the runner's contract: the threads' path in its environment, its results on stdout, no dashboard token
  await writeFile(join(dir, "runner.mjs"), `import { readFileSync, writeFileSync } from "node:fs";
const input = readFileSync(process.env.LEVERET_LEARN_INPUT, "utf8");
writeFileSync(${JSON.stringify(join(dir, "seen.json"))}, JSON.stringify({ input: JSON.parse(input), token: process.env.LEVERET_DASHBOARD_TOKEN ?? null }));
const results = JSON.parse(input).threads.map(({ id }) => ({ id, reason: "r", learning: { text: "Tests rely on the suite's timeout.", summary: "in short", area: "testing", scope: ["**/*.test.ts"] } }));
process.stdout.write(JSON.stringify({ results, usage: {} }));
`);
  await writeFile(join(dir, "key.pem"), "fixture key");
  vi.stubEnv("LEVERET_DATA", join(dir, "data"));
  vi.stubEnv("LEVERET_CONFIG", join(dir, "absent.yml"));
  vi.stubEnv("LEVERET_APP_ID", "1");
  vi.stubEnv("LEVERET_PRIVATE_KEY_PATH", join(dir, "key.pem"));
  vi.stubEnv("LEVERET_WEBHOOK_SECRET", "fixture secret");
  vi.stubEnv("LEVERET_DASHBOARD_TOKEN", "operator secret");
  vi.stubEnv("LEVERET_RUNNER", `${process.execPath} ${join(dir, "runner.mjs")}`);
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  await import("../src/app/server.js");
  const handler = await ready.promise;

  const deliver = (login: string, pr: number) => {
    const body = JSON.stringify({ action: "created", installation: { id: 1 }, pull_request: { number: pr, base: { repo: { full_name: "o/r" } } },
      comment: { id: 6, in_reply_to_id: 5, user: { login, type: "User" }, body: "Rejected: the suite's timeout reports a hang." } });
    const req = Object.assign(new PassThrough(), { method: "POST", url: "/", headers: {
      "content-type": "application/json", "x-github-event": "pull_request_review_comment",
      "x-hub-signature-256": `sha256=${createHmac("sha256", "fixture secret").update(body).digest("hex")}`,
    } }) as unknown as IncomingMessage;
    handler(req, { writeHead: vi.fn().mockReturnThis(), end: vi.fn() } as unknown as ServerResponse);
    (req as unknown as PassThrough).end(body);
  };
  // first, so that a run it started would have ended too
  deliver("outsider", 8);
  deliver("writer", 7);

  const learnings = new OperatorLearnings(join(dir, "data", "operator-learnings"));
  const text = await vi.waitFor(async () => {
    const override = await learnings.override("o/r");
    if (override === undefined) throw new Error("nothing learned yet");
    return override;
  }, { timeout: 20_000, interval: 20 });
  expect(JSON.parse(text)).toMatchObject({ text: "Tests rely on the suite's timeout.", author: "writer", area: "testing", scope: ["**/*.test.ts"], source: "https://github.com/o/r/pull/7#discussion_r5" });
  expect(JSON.parse(await readFile(join(dir, "seen.json"), "utf8"))).toMatchObject({ token: null, input: { known: [], threads: [{ id: "T5", replies: ["Rejected: the suite's timeout reports a hang."] }] } });
  const feed = (await readFile(join(dir, "data", "learn-feed.jsonl"), "utf8")).trim().split("\n").map((line) => JSON.parse(line) as object);
  expect(feed).toEqual([expect.objectContaining({ author: "writer", pr: 7 })]);
});
