import { once } from "node:events";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Script } from "node:vm";
import { expect, it } from "vitest";
import { ReviewActivity } from "../src/app/activity.js";
import { OperatorLearnings } from "../src/app/learnings.js";
import { operatorHandler } from "../src/app/operator.js";
import { runStreaming } from "../src/exec.js";
import { operatorContainerArgs } from "../src/runner/container.js";

it("keeps controls and learnings behind the operator credential and supports a metrics-only scrape credential", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-operator-test-"));
  const activity = new ReviewActivity();
  const run = activity.start({ repo: "owner/repo", pr: 7, headSha: "a".repeat(40), action: "opened" });
  const server = createServer(operatorHandler({ activity, learnings: new OperatorLearnings(dir), token: "owner", metricsToken: "scraper" }));
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = (server.address() as { port: number }).port;
    const request = (path: string, token?: string, init?: RequestInit) => fetch(`http://127.0.0.1:${port}${path}`, {
      ...init, headers: { ...init?.headers, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
    const page = await request("/", undefined);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain("Repository learnings");
    const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(html)?.[1];
    expect(script).toBeDefined();
    expect(() => new Script(script!)).not.toThrow();
    expect((await request("/api/activity", undefined)).status).toBe(401);
    expect((await request("/api/learnings/owner/repo", "scraper")).status).toBe(401);
    expect((await request(`/api/reviews/${run.id}/cancel`, "scraper", { method: "POST" })).status).toBe(401);
    expect(run.signal.aborted).toBe(false);

    const metrics = await request("/metrics", "scraper");
    expect(metrics.headers.get("content-type")).toContain("version=0.0.4");
    expect(await metrics.text()).toContain("leveret_reviews_active 1\n");
    expect(await (await request("/api/activity", "owner")).json()).toMatchObject([{ repo: "owner/repo", pr: 7, status: "running" }]);
    expect((await request(`/api/reviews/${run.id}/cancel`, "owner", { method: "POST" })).status).toBe(202);
    expect(run.signal.aborted).toBe(true);

    const path = "/api/learnings/owner/repo";
    const current = await request(path, "owner");
    const text = '{"kind":"convention","text":"Keep the assertion","author":"maintainer","created":"2026-01-01"}\n';
    const edit = { method: "PUT", headers: { "if-match": current.headers.get("etag")! }, body: text };
    expect((await request(path, "owner", edit)).status).toBe(204);
    expect((await request(path, "owner", edit)).status).toBe(412);
    expect(await (await request(path, "owner")).json()).toMatchObject({ text, location: "operator" });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});

it("interrupts a running child on cancellation", async () => {
  const abort = new AbortController();
  const result = await runStreaming(process.execPath, ["-e", 'console.log("ready"); setInterval(() => {}, 60_000);'], process.cwd(), {
    signal: abort.signal,
    timeoutMs: 5000,
    onStdout: () => abort.abort(),
  });
  expect(result.stdout).toBe("ready\n");
  expect(result.signal).toBe("SIGTERM");
  expect(result.timedOut).toBeUndefined();
});

it("marks runner containers with their generated review ID", () => {
  expect(operatorContainerArgs("abc")).toEqual([]);
  const id = "da521513-70fc-477f-91db-cd09542044af";
  expect(operatorContainerArgs(id)).toEqual(["--label", `io.leveret.operator-run=${id}`]);
});
