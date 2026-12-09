import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, expect, it } from "vitest";
import { ReviewActivity } from "../src/app/activity.js";
import { instanceSocketDir, listenForInstance } from "../src/app/instance-api.js";
import { Instances, sumMetrics } from "../src/dashboard/instances.js";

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
});

it("merges every reachable instance, routes controls to the owner, sums metrics, and skips a dead socket", async () => {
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
  await listenForInstance(data, 8090, blue);
  await listenForInstance(data, 8091, green);
  expect((await stat(instanceSocketDir(data))).mode & 0o777).toBe(0o700);
  // a socket file whose instance is gone, and a file that is no instance's
  await writeFile(join(instanceSocketDir(data), "8092.sock"), "");
  await writeFile(join(instanceSocketDir(data), "notes.txt"), "");
  const instances = new Instances(instanceSocketDir(data));

  const listed = await instances.list();
  expect(listed).toHaveLength(3);
  expect(listed).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: draining.id, instance: "8090", status: "running" }),
    expect.objectContaining({ id: live.id, instance: "8091", status: "running" }),
    expect.objectContaining({ id: done.id, instance: "8091", status: "succeeded" }),
  ]));
  expect((listed[listed.length - 1] as { id: string }).id).toBe(draining.id);

  expect(await instances.cancel(live.id)).toBe("accepted");
  expect(live.signal.aborted).toBe(true);
  expect(draining.signal.aborted).toBe(false);
  expect(await instances.cancel(live.id)).toBe("conflict");
  expect(await instances.retry(done.id)).toBe("accepted");
  expect(retried).toBe(true);
  expect(await instances.cancel("00000000-0000-4000-8000-000000000000")).toBe("missing");

  const metrics = await instances.metrics();
  expect(metrics).toContain("leveret_reviews_active 2\n");
  expect(metrics).toContain('leveret_reviews_completed_total{outcome="succeeded"} 1\n');
  expect(metrics.match(/^# TYPE leveret_reviews_active gauge$/gm)).toHaveLength(1);
});

it("lists nothing before any instance has started", async () => {
  const instances = new Instances(join(tmpdir(), "leveret-no-such-dir", "instances"));
  expect(await instances.list()).toEqual([]);
  expect(await instances.cancel("00000000-0000-4000-8000-000000000000")).toBe("missing");
});

it("sums each series across instances and keeps HELP and TYPE once", () => {
  const one = '# HELP x_total X.\n# TYPE x_total counter\nx_total{outcome="a"} 1\n# TYPE x_seconds summary\nx_seconds_sum 0.5\n';
  const two = '# HELP x_total X.\n# TYPE x_total counter\nx_total{outcome="a"} 2\nx_total{outcome="b"} 4\n# TYPE x_seconds summary\nx_seconds_sum 1.25\n';
  expect(sumMetrics([one, two])).toBe('# HELP x_total X.\n# TYPE x_total counter\nx_total{outcome="a"} 3\nx_total{outcome="b"} 4\n# TYPE x_seconds summary\nx_seconds_sum 1.75\n');
});
