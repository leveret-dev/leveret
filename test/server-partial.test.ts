import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { expect, it, vi } from "vitest";

const { postReview, ready, threads } = vi.hoisted(() => ({
  postReview: vi.fn().mockResolvedValue({ id: 1, inline: true }),
  ready: Promise.withResolvers<RequestListener>(),
  // a finding of the first review that a person resolved without a fix
  threads: { data: { repository: { pullRequest: { reviewThreads: { nodes: [{
    id: "T1", isResolved: true, path: "app.js", line: 1, originalLine: 1,
    comments: { nodes: [{ databaseId: 1, author: { __typename: "Bot", login: "leveret-ai" }, body: "Off by one" }] },
    latest: { nodes: [{ author: { __typename: "User", login: "owner" }, body: "intended" }] },
    replies: { nodes: [{ author: { __typename: "User", login: "owner" }, body: "intended" }] },
  }] } } } } },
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
vi.mock("../src/app/github.js", async (original) => ({
  ...await original<typeof import("../src/app/github.js")>(),
  makeApp: vi.fn(),
  postComment: vi.fn().mockResolvedValue(1),
  updateComment: vi.fn().mockResolvedValue(undefined),
  fetchReviewThreads: vi.fn(async () => threads),
  postReview,
  appAccess: () => ({
    botLogin: async () => "leveret-ai[bot]",
    token: async () => undefined,
    octokit: async () => ({ rest: { repos: { getContent: async () => { throw Object.assign(new Error("Not Found"), { status: 404 }); } } } }),
  }),
}));

it("does not record a partial review as completed: the next one covers the whole change again, with the findings already posted", async ({ onTestFinished }) => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-server-partial-"));
  const signals = new Set(process.listeners("SIGHUP"));
  onTestFinished(async () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    for (const listener of process.listeners("SIGHUP")) if (!signals.has(listener)) process.off("SIGHUP", listener);
    await rm(dir, { recursive: true, force: true, maxRetries: 10 });
  });
  const repo = join(dir, "origin");
  const data = join(dir, "data");
  await mkdir(repo);
  await mkdir(data, { mode: 0o700 });
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { cwd: repo, encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  await writeFile(join(repo, "app.js"), "one\n");
  git("add", ".");
  git("commit", "-qm", "base");
  const base = git("rev-parse", "HEAD");
  git("switch", "-qc", "change");
  await writeFile(join(repo, "app.js"), "two\n");
  git("commit", "-qam", "head");
  const head = git("rev-parse", "HEAD");
  git("update-ref", "refs/pull/7/head", head);
  git("switch", "-q", "main");

  // a runner that logs what it was handed; its first review is a partial one
  const log = join(dir, "runs.ndjson");
  const runner = join(dir, "runner.mjs");
  await writeFile(runner, `import { appendFileSync, existsSync, readFileSync } from "node:fs";
const first = !existsSync(${JSON.stringify(log)});
const previous = process.env.LEVERET_PREVIOUS ? JSON.parse(readFileSync(process.env.LEVERET_PREVIOUS, "utf8")).map((item) => item.state) : [];
appendFileSync(${JSON.stringify(log)}, JSON.stringify({ scoped: "LEVERET_SCOPE" in process.env, previous }) + "\\n");
console.log(JSON.stringify({ report: [], verdicts: [], coverage: { lenses: [], files: [] }, run_configuration: {}, prior_unread: true, ...(first ? { not_checked: { lenses: ["concurrency"], findings: 0, leads: 0, threads: 0, by: "the AI provider's rate limit" } } : {}) }));
`);
  const config = join(dir, "config.yml");
  const key = join(dir, "key.pem");
  await writeFile(config, "schema: leveret.server-config/v1\nreview: { auto: true }\n");
  await writeFile(key, "fixture key");
  for (const [name, value] of Object.entries({
    LEVERET_DATA: data, LEVERET_CONFIG: config, LEVERET_APP_ID: "1", LEVERET_PRIVATE_KEY_PATH: key, LEVERET_WEBHOOK_SECRET: "fixture secret",
    LEVERET_SETTLE_MS: "0", LEVERET_RUNNER: `${process.execPath} ${runner}`,
  })) vi.stubEnv(name, value);
  await import("../src/app/server.js");
  const handler = await ready.promise;
  let finalized = 0;
  const lines: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    lines.push(String(chunk));
    if (String(chunk).includes("audit finalized")) finalized++;
    return true;
  });
  const pr = { number: 7, state: "open", title: "Change", head: { sha: head }, base: { ref: "main", sha: base, repo: { full_name: "o/r", clone_url: repo } } };
  const review = async () => {
    const before = finalized;
    const body = JSON.stringify({ action: "synchronize", pull_request: pr, installation: { id: 1 } });
    const req = Object.assign(new PassThrough(), { method: "POST", headers: {
      "content-type": "application/json", "x-github-event": "pull_request",
      "x-hub-signature-256": `sha256=${createHmac("sha256", "fixture secret").update(body).digest("hex")}`,
    } }) as unknown as IncomingMessage;
    handler(req, { writeHead: vi.fn().mockReturnThis(), end: vi.fn() } as unknown as ServerResponse);
    req.end(body);
    await vi.waitFor(() => expect(finalized, lines.slice(-3).join("")).toBe(before + 1), { timeout: 25_000, interval: 50 });
    // the completed review is recorded right after the audit is finalized
    await new Promise((resolve) => setTimeout(resolve, 300));
  };
  const completed = () => readdirSync(data, { recursive: true }).filter((path) => String(path).endsWith("last-completed.json"));

  await review();
  expect(completed(), lines.slice(-5).join("")).toEqual([]);
  await review();
  expect(readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line))).toEqual([
    { scoped: false, previous: ["rejected"] },
    { scoped: false, previous: ["rejected"] },
  ]);
  expect(postReview).toHaveBeenCalledTimes(2);
  await vi.waitFor(() => expect(completed(), lines.slice(-8).join("")).toHaveLength(1), { timeout: 10_000, interval: 50 });

  // a failed read of the earlier threads is said in the summary, not only in the log
  const { fetchReviewThreads } = await import("../src/app/github.js");
  vi.mocked(fetchReviewThreads).mockRejectedValueOnce(new Error("GraphQL down"));
  git("switch", "-q", "change");
  await writeFile(join(repo, "app.js"), "three\n");
  git("commit", "-qam", "next");
  pr.head.sha = git("rev-parse", "HEAD");
  git("update-ref", "refs/pull/7/head", pr.head.sha);
  git("switch", "-q", "main");
  await review();
  expect(postReview).toHaveBeenCalledTimes(3);
  const walkthrough = postReview.mock.calls.at(-1)![4] as (inline: boolean) => string;
  expect(walkthrough(true)).toContain("Earlier findings not read");
  // the warning is the App's to give: a runner that claims it does not put it in the summary
  expect((postReview.mock.calls[1]![4] as (inline: boolean) => string)(true)).not.toContain("Earlier findings not read");
}, 60_000);
