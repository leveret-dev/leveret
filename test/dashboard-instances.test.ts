import { mkdir, mkdtemp, rm, stat, symlink, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { afterEach, expect, it } from "vitest";
import { ReviewActivity } from "../src/app/activity.js";
import { instanceSocketDir, listenForInstance } from "../src/app/instance-api.js";
import { ReviewHistory } from "../src/app/review-history.js";
import { describeContainers } from "../src/app/review-details.js";
import { sessionFile } from "../src/runner/operator-progress.js";
import { Instances, mergeMetrics } from "../src/dashboard/instances.js";
import { runStreaming } from "../src/exec.js";

const dirs: string[] = [];
afterEach(async () => { await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))); });

const review = (repo: string, pr: number) => ({ repo, pr, headSha: "a".repeat(40), action: "opened" });

it("serves one instance's activity on a private socket, replacing a stale one", async () => {
  const data = await mkdtemp(join(tmpdir(), "leveret-instance-"));
  dirs.push(data);
  const stale = join(instanceSocketDir(data), "8090.sock");
  await mkdir(instanceSocketDir(data));
  await writeFile(stale, "");
  const activity = new ReviewActivity();
  const run = activity.start(review("owner/repo", 1));
  expect(await listenForInstance(data, 8090, activity)).toBe(stale);
  expect((await stat(stale)).mode & 0o777).toBe(0o600);
  const call = (method: string, path: string) => new Promise<{ status: number; body: string }>((resolve, reject) => {
    request({ socketPath: stale, method, path }, (res) => {
      let body = "";
      res.on("data", (chunk) => { body += chunk; }).on("end", () => resolve({ status: res.statusCode!, body }));
    }).on("error", reject).end();
  });
  expect(JSON.parse((await call("GET", "/api/activity")).body)).toMatchObject([{ id: run.id, repo: "owner/repo", status: "running" }]);
  expect(await call("GET", "/")).toMatchObject({ status: 404 });
  expect(await call("GET", "/api/learnings/owner/repo")).toMatchObject({ status: 404 });
  expect(JSON.parse((await call("POST", `/api/reviews/${run.id}/cancel`)).body)).toBe("accepted");
  expect(run.signal.aborted).toBe(true);
  // an unparseable request target fails that request, not the App server
  expect(await call("GET", "//")).toMatchObject({ status: 500 });
  // a second server on the same port leaves the live one's socket alone
  await expect(listenForInstance(data, 8090, new ReviewActivity())).rejects.toThrow("belongs to a running server");
  expect(JSON.parse((await call("GET", "/api/activity")).body)).toMatchObject([{ id: run.id }]);
});

it("removes its socket when the process exits", async () => {
  const data = await mkdtemp(join(tmpdir(), "leveret-instance-exit-"));
  dirs.push(data);
  const api = pathToFileURL(resolve("src/app/instance-api.ts")).href;
  const activity = pathToFileURL(resolve("src/app/activity.ts")).href;
  const child = await runStreaming(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import { listenForInstance } from ${JSON.stringify(api)};
    import { ReviewActivity } from ${JSON.stringify(activity)};
    const { statSync } = await import("node:fs");
    const path = await listenForInstance(${JSON.stringify(data)}, 8090, new ReviewActivity());
    console.log(statSync(path).isSocket());
    process.exit(0);
  `], process.cwd(), { timeoutMs: 10_000 });
  expect(child.stdout).toBe("true\n");
  await expect(stat(join(instanceSocketDir(data), "8090.sock"))).rejects.toThrow("ENOENT");
});

it("merges every reachable instance, routes controls to the owner, labels metrics, and skips a dead socket", async () => {
  const data = await mkdtemp(join(tmpdir(), "leveret-instances-"));
  dirs.push(data);
  const blue = new ReviewActivity();
  const green = new ReviewActivity();
  const draining = blue.start(review("owner/old", 1));
  await new Promise((resolve) => setTimeout(resolve, 5));
  const live = green.start(review("owner/new", 2));
  let retried = false;
  const done = green.start(review("owner/done", 3), async () => { retried = true; return true; });
  done.finish("succeeded");
  // blue's earlier review of the pull request green is reviewing now
  let queuedRetry = false;
  const earlier = blue.start(review("owner/new", 2), async () => { queuedRetry = true; return true; });
  earlier.finish("failed");
  await listenForInstance(data, 8090, blue);
  await listenForInstance(data, 8091, green);
  expect((await stat(instanceSocketDir(data))).mode & 0o777).toBe(0o700);
  // a socket file whose instance is gone, and a file that is no instance's
  await writeFile(join(instanceSocketDir(data), "8092.sock"), "");
  await writeFile(join(instanceSocketDir(data), "notes.txt"), "");
  // a socket removed between the listing and the call
  await symlink(join(data, "gone"), join(instanceSocketDir(data), "8093.sock"));
  const instances = new Instances(instanceSocketDir(data));

  const listed = await instances.list();
  expect(listed).toHaveLength(4);
  expect(listed).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: draining.id, instance: "8090", status: "running" }),
    expect.objectContaining({ id: live.id, instance: "8091", status: "running" }),
    expect.objectContaining({ id: done.id, instance: "8091", status: "succeeded" }),
  ]));
  expect((listed[listed.length - 1] as { id: string }).id).toBe(draining.id);
  // a retry of a pull request another instance reviews is accepted: it waits for that review
  expect(listed.find((item) => (item as { id: string }).id === earlier.id)).toMatchObject({ instance: "8090", canRetry: true });
  expect(await instances.retry(earlier.id)).toBe("accepted");
  expect(queuedRetry).toBe(true);

  expect(await instances.cancel(live.id)).toBe("accepted");
  expect(live.signal.aborted).toBe(true);
  expect(draining.signal.aborted).toBe(false);
  expect(await instances.cancel(live.id)).toBe("conflict");
  expect(await instances.retry(done.id)).toBe("accepted");
  expect(retried).toBe(true);
  expect(await instances.cancel("00000000-0000-4000-8000-000000000000")).toBe("missing");
  // a review's details come from the instance that owns it
  expect(await instances.details(draining.id)).toMatchObject({ id: draining.id, repo: "owner/old", instance: "8090", containers: [] });
  expect(await instances.details(done.id)).toMatchObject({ id: done.id, status: "succeeded", instance: "8091" });
  expect(await instances.details("00000000-0000-4000-8000-000000000000")).toBeUndefined();

  const metrics = await instances.metrics();
  expect(metrics).toContain('leveret_reviews_active{server="8090"} 1\n');
  expect(metrics).toContain('leveret_reviews_active{server="8091"} 1\n');
  expect(metrics).toContain('leveret_reviews_completed_total{server="8091",outcome="succeeded"} 1\n');
  expect(metrics.match(/^# TYPE leveret_reviews_active gauge$/gm)).toHaveLength(1);
});

it("lists nothing before any instance has started", async () => {
  const instances = new Instances(join(tmpdir(), "leveret-no-such-dir", "instances"));
  expect(await instances.list()).toEqual([]);
  expect(await instances.cancel("00000000-0000-4000-8000-000000000000")).toBe("missing");
  expect(await instances.details("00000000-0000-4000-8000-000000000000")).toBeUndefined();
});

it("labels each instance's samples and keeps HELP and TYPE once, each family together", () => {
  const one = '# HELP x_total X.\n# TYPE x_total counter\nx_total{outcome="a"} 1\n# TYPE x_seconds summary\nx_seconds_sum 0.5\n';
  const two = '# HELP x_total X, reworded.\n# TYPE x_total counter\nx_total{outcome="a"} 2\n# TYPE x_seconds summary\nx_seconds_sum 1.25\n';
  expect(mergeMetrics([{ instance: "8090", body: one }, { instance: "8091", body: two }])).toBe([
    "# HELP x_total X.", "# TYPE x_total counter", 'x_total{server="8090",outcome="a"} 1', 'x_total{server="8091",outcome="a"} 2',
    "# TYPE x_seconds summary", 'x_seconds_sum{server="8090"} 0.5', 'x_seconds_sum{server="8091"} 1.25', "",
  ].join("\n"));
});

it("answers unavailable, not missing, when an instance that may own the review does not answer", async () => {
  const data = await mkdtemp(join(tmpdir(), "leveret-instances-"));
  dirs.push(data);
  // a socket that accepts but never answers: the 10 s timeout is too long here, so the server drops the connection
  const { createServer } = await import("node:net");
  const silent = createServer((socket) => socket.destroy());
  await mkdir(instanceSocketDir(data));
  await new Promise<void>((resolve) => silent.listen(join(instanceSocketDir(data), "8090.sock"), resolve));
  try {
    expect(await new Instances(instanceSocketDir(data)).cancel("00000000-0000-4000-8000-000000000000")).toBe("unavailable");
  } finally {
    silent.close();
  }
});

it("accepts one of two concurrent retries of the same pull request on different instances", async () => {
  const data = await mkdtemp(join(tmpdir(), "leveret-instances-"));
  dirs.push(data);
  const blue = new ReviewActivity();
  const green = new ReviewActivity();
  let started = 0;
  // a retry that registers no running review: the second request must not rely on seeing one
  const retry = async () => { started += 1; return true; };
  blue.start(review("owner/repo", 7), retry).finish("failed");
  green.start(review("owner/repo", 7), retry).finish("failed");
  await listenForInstance(data, 8090, blue);
  await listenForInstance(data, 8091, green);
  const instances = new Instances(instanceSocketDir(data));
  const [first, second] = await instances.list();
  const results = await Promise.all([instances.retry(first!.id), instances.retry(second!.id)]);
  expect(results.sort()).toEqual(["accepted", "conflict"]);
  expect(started).toBe(1);
});

it("lists a review both instances know once, as the instance that ran it", async () => {
  const data = await mkdtemp(join(tmpdir(), "leveret-instances-history-"));
  dirs.push(data);
  const blue = new ReviewActivity();
  const green = new ReviewActivity();
  await blue.remember(new ReviewHistory(join(data, "review-history"), "8091", () => 30));
  await green.remember(new ReviewHistory(join(data, "review-history"), "8090", () => 30));
  let retried = 0;
  const run = blue.start(review("owner/repo", 1), async () => { retried++; return true; });
  run.finish("succeeded");
  await listenForInstance(data, 8091, blue);
  await listenForInstance(data, 8090, green);
  // the copy the other instance restored is read first: the one that ran it still wins
  const instances = new Instances(instanceSocketDir(data));

  expect(await instances.list()).toEqual([expect.objectContaining({ id: run.id, instance: "8091", status: "succeeded" })]);
  expect((await instances.list())[0]).not.toHaveProperty("restored");
  // so do its details: the owner's live copy, still retryable, not the restored one
  expect(await instances.details(run.id)).toMatchObject({ id: run.id, instance: "8091", canRetry: true });
  expect(await instances.details(run.id)).not.toHaveProperty("restored");
  // a control goes to the instance that ran it, past the other's restored copy
  expect(await instances.retry(run.id)).toBe("accepted");
  expect(retried).toBe(1);
  // the instance that ran it gone, the other still shows it, under the instance that ran it
  await rm(join(instanceSocketDir(data), "8091.sock"));
  expect(await instances.list()).toEqual([expect.objectContaining({ id: run.id, instance: "8091", restored: true, canRetry: false })]);
  expect(await instances.details(run.id)).toMatchObject({ id: run.id, instance: "8091", status: "succeeded" });
});

it("serves a whole transcript entry and a step's sessions on demand, live and from the history once the review ended", async () => {
  const data = await mkdtemp(join(tmpdir(), "leveret-instances-"));
  dirs.push(data);
  const activity = new ReviewActivity((names, outputDir) => describeContainers(undefined, names, outputDir));
  await activity.remember(new ReviewHistory(join(data, "review-history"), "8090", () => 30));
  const run = activity.start(review("owner/repo", 9));
  const progress = join(data, "runner", "operator-progress.json");
  await mkdir(join(data, "runner", "operator-output"), { recursive: true });
  await writeFile(progress, JSON.stringify({ phases: [], containers: ["leveret-0123456789ab"] }));
  run.trackProgress(progress);
  const long = "w".repeat(2_000);
  await writeFile(join(data, "runner", "operator-output", "leveret-0123456789ab.claude.log"), `lens-x\t${JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: long }] } })}\n`);
  const record = { step: "probe-C1/C2", attempt: 1, container: "leveret-0123456789ab", route: { harness: "claude" }, startedAt: "2026-12-11T09:00:00.000Z", prompt: "p", files: [], schema: {}, result: { rows: [] } };
  await writeFile(join(data, "runner", "operator-output", sessionFile(record.step, 1)), JSON.stringify(record));
  await listenForInstance(data, 8090, activity);
  const instances = new Instances(instanceSocketDir(data));

  const ref = (await describeContainers(undefined, ["leveret-0123456789ab"], join(data, "runner", "operator-output")))[0]!.output!.entries[0]!.ref!;
  expect(await instances.entry(run.id, "leveret-0123456789ab", ref)).toEqual({ text: long });
  expect(await instances.sessions(run.id, record.step)).toEqual({ sessions: [record] });
  expect(await instances.sessions(run.id, "lens-y")).toBeUndefined();
  expect(await instances.entry(run.id, "leveret-ffffffffffff", ref)).toBeUndefined();
  expect(await instances.entry("00000000-0000-4000-8000-000000000000", "leveret-0123456789ab", ref)).toBeUndefined();

  await run.settle();
  run.finish("succeeded");
  await rm(join(data, "runner"), { recursive: true });
  // the history's whole copy holds the same lines: a page loaded while the review ran still expands its entries
  const details = await instances.details(run.id) as { containers: Array<{ output?: { entries: Array<{ ref?: string }> } }> };
  expect(details.containers.find((item) => item.output)!.output!.entries[0]!.ref).toBe(ref);
  expect(await instances.entry(run.id, "leveret-0123456789ab", ref)).toEqual({ text: long });
  expect(await instances.sessions(run.id, record.step)).toEqual({ sessions: [record] });
});
