import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { OWN_MARKER } from "../src/app/incremental.js";
import { commentJobs, githubTime, pullJobs, type ListedPull, type RepoState } from "../src/app/local.js";
import { handleLocalMcp, type LocalMcp } from "../src/app/local-mcp.js";

// Local mode reads repositories instead of receiving webhooks: these pin which reads become which jobs.

const repo = "acme/api";
const pull = (number: number, head: string, extra: Partial<ListedPull> = {}): ListedPull => ({
  number,
  title: `PR ${number}`,
  head: { sha: head.repeat(40) },
  base: { ref: "main", sha: "0".repeat(40), repo: { full_name: repo, clone_url: `https://github.com/${repo}.git` } },
  ...extra,
});
const state = (heads: Record<string, string>, requested: Record<string, string> = {}): RepoState => ({
  since: "2026-12-01T00:00:00Z",
  heads: Object.fromEntries(Object.entries(heads).map(([pr, head]) => [pr, head.repeat(40)])),
  requested: Object.fromEntries(Object.entries(requested).map(([pr, head]) => [pr, head.repeat(40)])),
});
const now = "2026-12-14T00:00:00Z";
const summary = (jobs: ReturnType<typeof pullJobs>["jobs"]) => jobs.map((job) => job.kind === "review" ? `${job.pr}:${job.action}` : `${job.pr}:${job.kind}`);

describe("pullJobs", () => {
  it("only records the pull requests open when a repository is first read", () => {
    const first = pullJobs(repo, undefined, [pull(1, "a"), pull(2, "b", { draft: true })], "me", "auto", now);
    expect(first.jobs).toEqual([]);
    expect(first.state).toEqual({ since: now, reviewSince: now, heads: { 1: "a".repeat(40), 2: "" }, requested: {} });
  });

  it("reviews new pull requests and pushes, skips drafts and unchanged heads, and reports closed ones", () => {
    const read = pullJobs(repo, state({ 1: "a", 2: "b", 3: "c" }), [pull(1, "a"), pull(2, "d"), pull(4, "e"), pull(5, "f", { draft: true })], "me", "auto", now);
    expect(summary(read.jobs)).toEqual(["2:synchronize", "4:opened", "3:pull-request-closed"]);
    expect(read.state.since).toBe("2026-12-01T00:00:00Z");
  });

  it("reviews a draft once it is ready, and reports a draft that closes", () => {
    const drafted = pullJobs(repo, state({ 1: "a" }), [pull(1, "a", { draft: true }), pull(2, "b", { draft: true })], "me", "auto", now);
    expect(drafted.jobs).toEqual([]);
    expect(summary(pullJobs(repo, drafted.state, [pull(2, "b")], "me", "auto", now).jobs)).toEqual(["2:opened", "1:pull-request-closed"]);
  });

  it("reviews a pushed head that a review is also requested on once, as the request", () => {
    const both = pullJobs(repo, state({ 1: "z" }), [pull(1, "a", { requested_reviewers: [{ login: "me" }] })], "me", "auto", now);
    expect(summary(both.jobs)).toEqual(["1:review-command"]);
    // the request answered, the next push is reviewed as a push
    expect(summary(pullJobs(repo, both.state, [pull(1, "b", { requested_reviewers: [{ login: "me" }] })], "me", "auto", now).jobs)).toEqual(["1:review-command"]);
    expect(summary(pullJobs(repo, both.state, [pull(1, "b")], "me", "auto", now).jobs)).toEqual(["1:synchronize"]);
  });

  it("with requested, reviews only a head a review was requested from the account on, once", () => {
    const asked = pull(1, "a", { requested_reviewers: [{ login: "Me" }] });
    const pushed = pullJobs(repo, state({ 1: "z", 2: "b" }), [asked, pull(2, "c")], "me", "requested", now);
    expect(summary(pushed.jobs)).toEqual(["1:review-command"]);
    expect(pushed.jobs[0]).toMatchObject({ event: "operator", requestedBy: "me" });
    // still requested on the same head: answered already
    expect(pullJobs(repo, pushed.state, [asked, pull(2, "c")], "me", "requested", now).jobs).toEqual([]);
    // a request pending before Leveret watched is an ask too
    expect(summary(pullJobs(repo, undefined, [asked], "me", "requested", now).jobs)).toEqual(["1:review-command"]);
  });
});

describe("commentJobs", () => {
  const issue = (id: number, login: string, body: string, created_at = "2026-12-02T00:00:00Z", pr = 7) =>
    ({ id, html_url: `https://github.com/${repo}/pull/${pr}#issuecomment-${id}`, created_at, body, user: { login, type: "User" } });
  const reply = (id: number, login: string, body: string, created_at = "2026-12-02T00:00:00Z") =>
    ({ id, pull_request_url: `https://api.github.com/repos/${repo}/pulls/7`, created_at, body, in_reply_to_id: 1, user: { login, type: "User" } });

  it("takes review commands only from allowed logins, and replies as the learn feed, never Leveret's own posts", () => {
    const read = commentJobs(repo, { since: "2026-12-01T00:00:00Z", reviewSince: "2026-12-01T00:00:00Z" }, [
      issue(1, "me", "@me review"),
      issue(2, "colleague", "@me review"),
      issue(3, "me", `${OWN_MARKER}\n@me review`),
      issue(4, "me", "@me review", "2026-11-30T00:00:00Z"),
      { ...issue(5, "me", "@me review"), html_url: `https://github.com/${repo}/issues/5#issuecomment-5` },
    ], [reply(10, "colleague", "this is intended"), reply(11, "me", `${OWN_MARKER}\n🐇 **Verified fixed**`)], ["ME"]);
    expect(read.jobs).toMatchObject([
      { kind: "review-command", pr: 7, commentId: 1, author: "me", mention: "me" },
      { kind: "learn-feed", repo, pr: 7, author: "colleague", body: "this is intended", inReplyTo: 1 },
    ]);
    expect(read.jobs).toHaveLength(2);
    expect(read.since).toBe("2026-12-02T00:00:00Z");
    expect(read.reviewSince).toBe("2026-12-02T00:00:00Z");
  });

  it("keeps a cursor per list, so a newer reply does not skip a command the other list returns later", () => {
    const cursors = { since: "2026-12-01T00:00:00Z", reviewSince: "2026-12-01T00:00:00Z" };
    const first = commentJobs(repo, cursors, [], [reply(10, "colleague", "noted", "2026-12-01T00:00:04Z")], ["me"]);
    expect(first.since).toBe("2026-12-01T00:00:00Z");
    expect(commentJobs(repo, first, [issue(1, "me", "@me review", "2026-12-01T00:00:02Z")], [], ["me"]).jobs).toHaveLength(1);
  });

  it("writes its own times as GitHub does, so a comment made in the second after a read still counts", () => {
    const since = githubTime(new Date("2026-12-02T00:00:00.700Z"));
    expect(since).toBe("2026-12-02T00:00:00Z");
    const cursors = { since, reviewSince: since };
    expect(commentJobs(repo, cursors, [issue(1, "me", "@me review", "2026-12-02T00:00:01Z")], [], ["me"]).jobs).toHaveLength(1);
    expect(commentJobs(repo, cursors, [issue(1, "me", "@me review", "2026-12-02T00:00:00Z")], [], ["me"]).jobs).toHaveLength(0);
  });
});

describe("local MCP endpoint", () => {
  let server: Server | undefined;
  afterEach(() => new Promise<void>((resolve) => { if (server) server.close(() => resolve()); else resolve(); }));

  const serve = async (local: LocalMcp): Promise<number> => {
    let port = 0;
    server = createServer((req, res) => { void handleLocalMcp(local, port, req, res); });
    await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
    return port;
  };
  const call = (port: number, body: unknown, headers: Record<string, string> = {}) => new Promise<{ status: number; text: string }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: "/mcp", method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers } }, (res) => {
      let text = "";
      res.on("data", (chunk) => { text += chunk; });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
  const tool = (name: string, args: unknown) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });

  it("queues a review and reports one pull request's reviews", async () => {
    const queued: unknown[] = [];
    const port = await serve({
      repositories: () => ["acme/api"],
      review: async (repo, pr, full) => { queued.push({ repo, pr, full }); return { headSha: "abc" }; },
      reviews: async () => [
        { id: "r1", repo: "acme/api", pr: 7, headSha: "abc", status: "succeeded" },
        { id: "r2", repo: "acme/web", pr: 7, headSha: "def", status: "skipped", reason: "paused" },
      ],
    });
    const review = await call(port, tool("review_pull_request", { repo: "acme/api", pr: 7 }));
    expect(review.text).toContain("queued: acme/api#7 at abc");
    expect(queued).toEqual([{ repo: "acme/api", pr: 7, full: false }]);
    // a repository the person did not configure is refused, so no local process can point the account elsewhere
    expect((await call(port, tool("review_pull_request", { repo: "stranger/secret", pr: 1 }))).text).toContain("not one of the configured repositories");
    expect(queued).toHaveLength(1);
    const status = await call(port, tool("review_status", { repo: "ACME/api" }));
    expect(status.text).toContain("r1");
    expect(status.text).not.toContain("r2");
  });

  it("refuses browsers and other hosts", async () => {
    const port = await serve({ repositories: () => [], review: async () => { throw new Error("must not run"); }, reviews: async () => [] });
    expect((await call(port, tool("review_status", {}), { origin: "https://evil.example" })).status).toBe(403);
    expect((await call(port, tool("review_status", {}), { host: `evil.example:${port}` })).status).toBe(403);
  });
});

describe("publishing from a person's account", async () => {
  const { fetchReviewThreads, pendingReview, postComment, postReview, reactToComment, replyInThread, updateComment } = await import("../src/app/github.js");
  const fake = (as: { person?: true; draft?: true }) => {
    const sent: { kind: string; params: Record<string, unknown> }[] = [];
    const octokit = { rest: {
      pulls: {
        createReview: async (params: Record<string, unknown>) => { sent.push({ kind: "review", params }); return { data: { id: 9 } }; },
        createReplyForReviewComment: async (params: Record<string, unknown>) => { sent.push({ kind: "reply", params }); },
      },
      issues: {
        createComment: async (params: Record<string, unknown>) => { sent.push({ kind: "comment", params }); return { data: { id: 5 } }; },
        updateComment: async (params: Record<string, unknown>) => { sent.push({ kind: "update", params }); },
      },
      reactions: { createForIssueComment: async (params: Record<string, unknown>) => { sent.push({ kind: "reaction", params }); } },
    } };
    return { sent, access: { octokit: async () => octokit as never, botLogin: async () => "me", token: async () => "t", ...as } };
  };

  it("marks every body, and a draft leaves the review pending and posts nothing else", async () => {
    const live = fake({ person: true });
    await postReview(live.access, repo, 7, "a".repeat(40), () => "## review", [{ path: "a.ts", line: 1, body: "finding" }]);
    expect(await postComment(live.access, repo, 7, "ack")).toBe(5);
    await updateComment(live.access, repo, 5, "done");
    expect(live.sent.map((s) => [s.kind, s.params.event, s.params.body])).toEqual([["review", "COMMENT", `${OWN_MARKER}\n## review`], ["comment", undefined, `${OWN_MARKER}\nack`], ["update", undefined, `${OWN_MARKER}\ndone`]]);
    expect((live.sent[0]!.params.comments as { body: string }[])[0]!.body).toBe(`${OWN_MARKER}\nfinding`);

    const draft = fake({ person: true, draft: true });
    await postReview(draft.access, repo, 7, "a".repeat(40), () => "## review", []);
    expect(await postComment(draft.access, repo, 7, "ack")).toBe(0);
    await replyInThread(draft.access, repo, 7, 1, "verified");
    await updateComment(draft.access, repo, 5, "done");
    await reactToComment(draft.access, repo, 5);
    expect(draft.sent).toHaveLength(1);
    expect(draft.sent[0]!.params).not.toHaveProperty("event");
  });

  it("keeps the account's own marked replies in its threads, though it cannot write to the repository", async () => {
    const verified = { author: { __typename: "User", login: "me" }, body: `${OWN_MARKER}\n🐇 **Verified fixed** at \`abc1234\` — fixed.` };
    const outsider = { author: { __typename: "User", login: "drive-by" }, body: "not fixed" };
    const octokit = {
      graphql: async () => ({ repository: { pullRequest: { reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [{
        id: "T", isResolved: false, path: "a.ts", line: 1,
        comments: { nodes: [{ databaseId: 1, author: { __typename: "User", login: "me" }, body: `${OWN_MARKER}\n**[major]** finding` }] },
        latest: { nodes: [verified] }, replies: { nodes: [verified, outsider] },
      }] } } } }),
      rest: { repos: { getCollaboratorPermissionLevel: async () => ({ data: { permission: "read" } }) } },
    };
    const access = { octokit: async () => octokit as never, botLogin: async () => "me", token: async () => "t", person: true as const };
    const threads = await fetchReviewThreads(access, repo, 7) as { data: { repository: { pullRequest: { reviewThreads: { nodes: { latest: { nodes: unknown[] }; replies: { nodes: unknown[] } }[] } } } } };
    const [node] = threads.data.repository.pullRequest.reviewThreads.nodes;
    expect(node!.replies.nodes).toEqual([verified]);
    expect(node!.latest.nodes).toEqual([verified]);
  });

  it("finds the account's own pending review, which blocks a new draft", async () => {
    const reviews = [{ id: 1, state: "PENDING", user: { login: "someone" } }, { id: 2, state: "COMMENTED", user: { login: "Me" } }];
    const octokit = { paginate: async () => reviews, rest: { pulls: { listReviews: {} } } };
    const access = { octokit: async () => octokit as never, botLogin: async () => "me", token: async () => "t" };
    expect(await pendingReview(access, repo, 7)).toBe(false);
    reviews.push({ id: 3, state: "PENDING", user: { login: "me" } });
    expect(await pendingReview(access, repo, 7)).toBe(true);
  });
});

describe("startPolling", async () => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { startPolling } = await import("../src/app/local.js");

  it("reads the configuration again at each poll, so a repository added meanwhile is read", async () => {
    const dir = await mkdtemp(join(tmpdir(), "leveret-local-"));
    const read: string[] = [];
    let stop = () => {};
    // two reads of the pull requests are two polls, whatever the configuration each one used
    const polled = new Promise<void>((resolve) => {
      const octokit = { paginate: async (_route: unknown, params: { repo: string }) => {
        read.push(params.repo);
        if (read.length === 2) { stop(); resolve(); }
        return [];
      }, rest: { pulls: { list: {} } } };
      const configs = [{ repositories: [{ repo: "acme/api" }] }, { repositories: [{ repo: "acme/web" }] }];
      let polls = 0;
      stop = startPolling({
        access: { octokit: async () => octokit as never, botLogin: async () => "me", token: async () => "t" },
        config: async () => configs[Math.min(polls++, 1)]!,
        intervalMs: () => 1,
        statePath: join(dir, "state.json"),
        accept: async () => {},
        warn: (message, fields) => { throw new Error(`${message}: ${String(fields.err)}`); },
      });
    });
    await polled;
    // the second poll is still saving its state: retry until it is done
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
    expect(read).toEqual(["api", "web"]);
  });
});
