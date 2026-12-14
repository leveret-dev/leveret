import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { expect, it, vi } from "vitest";
import type { ReviewActivity } from "../src/app/activity.js";

// What the server narrows a review to, end to end up to the recorded scope: a writer's command and an operator's
// retry narrow to the App's last review on the pull request when the cache has none; `full review` does not.

const { ready, activity, events, upstream, reviews, compares, bases } = vi.hoisted(() => ({
  ready: Promise.withResolvers<RequestListener>(),
  activity: Promise.withResolvers<ReviewActivity>(),
  events: [] as { name: string; payload: Record<string, unknown> }[],
  upstream: { dir: "", base: "", old: "", head: "", hosted: "", settings: "" },
  reviews: [] as unknown[],
  compares: [] as unknown[],
  // the base each PR read returns, in turn; the fixture's base once they run out
  bases: [] as string[],
}));

const pr = () => ({ number: 7, state: "open", title: "t", head: { sha: upstream.head },
  base: { ref: "main", sha: bases.shift() ?? upstream.base, repo: { full_name: "o/r", clone_url: upstream.dir } } });

vi.mock("node:http", async (original) => ({
  ...await original<typeof import("node:http")>(),
  createServer: (handle: RequestListener) => ({ listen: () => ready.resolve(handle) }),
}));
vi.mock("../src/app/instance-api.js", async (original) => ({
  ...await original<typeof import("../src/app/instance-api.js")>(),
  listenForInstance: async (_dir: string, _port: number, served: ReviewActivity) => { activity.resolve(served); return "socket"; },
}));
// the audit trace is where the scope shows; recording it ends the review there
vi.mock("../src/audit.js", async (original) => ({
  ...await original<typeof import("../src/audit.js")>(),
  createAuditRun: async () => new Proxy({}, { get: (_target, property) => {
    if (property === "then" || property === "config") return undefined;
    if (property === "record") return async (_kind: string, name: string, payload: Record<string, unknown>) => {
      events.push({ name, payload });
      if (name === "review_scope") throw new Error("scope recorded");
    };
    return async () => {};
  } }),
}));
vi.mock("../src/app/github.js", async (original) => ({
  ...await original<typeof import("../src/app/github.js")>(),
  makeApp: vi.fn(),
  postComment: vi.fn().mockResolvedValue(1),
  updateComment: vi.fn().mockResolvedValue(undefined),
  reactToComment: vi.fn().mockResolvedValue(undefined),
  fetchReviewThreads: vi.fn().mockRejectedValue(new Error("no threads here")),
  fetchReviews: async () => reviews,
  appAccess: () => ({
    botLogin: async () => "leveret-ai[bot]",
    token: async () => "t",
    octokit: async () => ({ rest: {
      repos: { getCollaboratorPermissionLevel: async () => ({ data: { permission: "write" } }),
        compareCommitsWithBasehead: async (request: unknown) => { compares.push(request); return { data: upstream.hosted }; },
        getContent: async () => {
          if (upstream.settings) return { data: upstream.settings };
          throw Object.assign(new Error("Not Found"), { status: 404 });
        } },
      pulls: { get: async () => ({ data: pr() }) },
    } }),
  }),
}));

const git = (...args: string[]): string => execFileSync("git", args, { cwd: upstream.dir, encoding: "utf8" }).trim();
const lines = (change: Record<number, string>): string => Array.from({ length: 40 }, (_, i) => change[i] ?? `line ${i}`).join("\n") + "\n";
const commit = async (files: Record<string, string>): Promise<string> => {
  for (const [path, body] of Object.entries(files)) await writeFile(join(upstream.dir, path), body);
  git("add", "-A");
  git("commit", "-q", "-m", "c");
  return git("rev-parse", "HEAD");
};

it("narrows a command and a retry to the App's last review on the pull request, and not a full review", async ({ onTestFinished }) => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-server-scope-"));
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
  upstream.base = await commit({ "a.ts": lines({}), "b.ts": lines({}) });
  git("switch", "-q", "-c", "pr");
  upstream.old = await commit({ "a.ts": lines({ 1: "x", 9: "x", 19: "x", 29: "x" }) });
  upstream.head = await commit({ "b.ts": lines({ 5: "x" }) });
  git("update-ref", "refs/pull/7/head", upstream.head);
  git("switch", "-q", "main");
  reviews.push({ id: 3, user: { login: "leveret-ai[bot]", type: "Bot" }, commit_id: upstream.old, body: `## 🐇 Leveret review\n\n<!-- leveret:reviewed-head=${upstream.old} -->` });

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

  const scopes = () => events.filter((event) => event.name === "review_scope").map((event) => event.payload);
  const lastReviews = () => events.filter((event) => event.name === "cache_metadata").map((event) => (event.payload.last_review as { source: string }).source);
  const finished = (count: number) => vi.waitFor(async () => {
    const all = await served.list();
    if (all.length < count || all.some((review) => review.status === "running")) throw new Error("a review is still running");
    return all;
  }, { timeout: 30_000, interval: 50 });
  const command = async (body: string, count: number) => {
    const payload = JSON.stringify({ action: "created", issue: { number: 7, pull_request: {} }, repository: { full_name: "o/r" },
      comment: { id: count, user: { login: "writer", type: "User" }, body }, installation: { id: 1 } });
    const req = Object.assign(new PassThrough(), { method: "POST", url: "/", headers: {
      "content-type": "application/json", "x-github-event": "issue_comment",
      "x-hub-signature-256": `sha256=${createHmac("sha256", "fixture secret").update(payload).digest("hex")}`,
    } }) as unknown as IncomingMessage;
    handler(req, { writeHead: vi.fn().mockReturnThis(), end: vi.fn() } as unknown as ServerResponse);
    req.end(payload);
    return finished(count);
  };

  await command("@leveret-ai review", 1);
  expect(scopes()[0]).toMatchObject({ mode: "incremental", from: upstream.old, files: ["b.ts"] });
  expect(lastReviews()).toEqual(["pull-request"]);

  const [full] = await command("@leveret-ai full review", 2);
  expect(scopes()[1]).toMatchObject({ mode: "full", from: upstream.base, files: ["a.ts", "b.ts"], requested: true, reason: "a full re-review was requested" });
  expect(lastReviews()).toEqual(["pull-request", "full-review-requested"]);

  // the operator's retry of the plain review narrows like it; a retried full review stays full
  const all = await served.list();
  const plain = all.find((review) => review.id !== full!.id)!;
  expect(await served.retry(plain.id)).toBe("accepted");
  await finished(3);
  expect(scopes()[2]).toMatchObject({ mode: "incremental", from: upstream.old, files: ["b.ts"] });
  expect(await served.retry(full!.id)).toBe("accepted");
  await finished(4);
  expect(scopes()[3]).toMatchObject({ mode: "full", requested: true });
  expect(lastReviews()).toEqual(["pull-request", "full-review-requested", "pull-request", "full-review-requested"]);

  // a force-push left the last reviewed head unreachable: its change comes from GitHub's compare diff
  const gone = "e".repeat(40);
  upstream.hosted = execFileSync("git", ["diff", `${upstream.base}...${upstream.old}`], { cwd: upstream.dir, encoding: "utf8" });
  reviews.push({ id: 4, user: { login: "leveret-ai[bot]", type: "Bot" }, commit_id: gone, body: `## 🐇 Leveret review\n\n<!-- leveret:reviewed-head=${gone} -->` });
  await command("@leveret-ai review", 5);
  expect(compares).toEqual([expect.objectContaining({ owner: "o", repo: "r", basehead: `${upstream.base}...${gone}`, mediaType: { format: "diff" } })]);
  expect(scopes()[4]).toMatchObject({ mode: "incremental", from: gone, files: ["b.ts"] });
  const ranges = events.filter((event) => event.name === "incremental_range").map((event) => event.payload.last_review_source);
  expect(ranges).toEqual(["pull-request", "full-review-requested", "pull-request", "full-review-requested", "pull-request"]);

  // the pull request is retargeted during the quiet period, its head unchanged: the review takes the new base
  git("commit", "-q", "--allow-empty", "-m", "retarget");
  const retargeted = git("rev-parse", "HEAD");
  bases.push(upstream.base, retargeted);
  vi.stubEnv("LEVERET_SETTLE_MS", "1");
  await command("@leveret-ai full review", 6);
  expect(scopes()[5]).toMatchObject({ mode: "full", from: retargeted, requested: true });

  // each command so far got its 👀; one the repository's settings turn down gets none
  const { reactToComment } = await import("../src/app/github.js");
  expect(vi.mocked(reactToComment)).toHaveBeenCalledTimes(4);
  upstream.settings = "review:\n  enabled: false\n";
  const [skipped] = await command("@leveret-ai full review", 7);
  expect(skipped).toMatchObject({ status: "skipped" });
  expect(vi.mocked(reactToComment)).toHaveBeenCalledTimes(4);
}, 60_000);
