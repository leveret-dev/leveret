import { once } from "node:events";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { Script } from "node:vm";
import { pathToFileURL } from "node:url";
import { expect, it, vi } from "vitest";
import { ReviewActivity } from "../src/app/activity.js";
import { OperatorLearnings } from "../src/app/learnings.js";
import { operatorHandler } from "../src/dashboard/operator.js";
import { runStreaming } from "../src/exec.js";
import { operatorContainerArgs } from "../src/runner/container.js";

it("keeps controls and learnings behind the operator credential and supports a metrics-only scrape credential", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-operator-test-"));
  const activity = new ReviewActivity();
  const learnings = new OperatorLearnings(dir);
  expect(() => operatorHandler({ activity, learnings, token: "owner", metricsToken: "owner" })).toThrow("must be distinct");
  const run = activity.start({ repo: "owner/repo", pr: 7, headSha: "a".repeat(40), action: "opened" });
  const server = createServer(operatorHandler({ activity, learnings, token: "owner", metricsToken: "scraper" }));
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
    expect((await request(path, "owner", { ...edit, body: "x".repeat(128 * 1024 + 1) })).status).toBe(413);
    const saved = await request(path, "owner", edit);
    expect(saved.status).toBe(204);
    expect(saved.headers.get("etag")).toBe((await request(path, "owner")).headers.get("etag"));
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

it("keeps edited text when a save settles after switching repositories", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const callbacks = new Map<string, () => void>();
  const fields = new Map<string, { value: string; disabled: boolean; textContent: string }>();
  const field = (id: string) => {
    if (!fields.has(id)) fields.set(id, { value: "", disabled: false, textContent: "" });
    return fields.get(id)!;
  };
  const save = Promise.withResolvers<Response>();
  new Script(script).runInNewContext({
    document: { getElementById: (id: string) => Object.assign(field(id), { addEventListener: (event: string, callback: () => void) => callbacks.set(`${id}:${event}`, callback) }) },
    fetch: async (path: string, options: RequestInit) => options.method === "PUT" ? save.promise : Response.json({ text: path, location: "repository" }, { headers: { etag: '"fixture"' } }),
  });
  const submit = callbacks.get("load:submit")! as (event: { preventDefault(): void }) => void;
  const editor = field("learnings");
  field("repo").value = "owner/first";
  submit({ preventDefault() {} });
  await vi.waitFor(() => expect(editor.value).toBe("/api/learnings/owner/first"));
  const saving = callbacks.get("save:click")!();
  field("repo").value = "owner/second";
  submit({ preventDefault() {} });
  await vi.waitFor(() => expect(editor.value).toBe("/api/learnings/owner/second"));
  editor.value = "unsaved edits for the second repository";
  save.resolve(new Response(null, { status: 204, headers: { etag: '"saved"' } }));
  await saving;
  expect(editor.value).toBe("unsaved edits for the second repository");
  expect(field("learning-status").textContent).toBe("");
});

it("removes a container whose detached start settles after SIGTERM", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-operator-container-"));
  try {
    const bin = join(dir, "bin");
    await mkdir(bin);
    await writeFile(join(bin, "docker"), `#!/bin/sh
case "$1" in
  run) while [ ! -f "$FIXTURE_DIR/removing" ]; do sleep 0.01; done; touch "$FIXTURE_DIR/live" ;;
  rm) touch "$FIXTURE_DIR/removing"; if [ -f "$FIXTURE_DIR/live" ]; then rm "$FIXTURE_DIR/live"; printf 'removed\n' >> "$FIXTURE_DIR/result"; fi ;;
esac
`, { mode: 0o755 });
    const containers = pathToFileURL(resolve("src/runner/container.ts")).href;
    const abort = new AbortController();
    const child = await runStreaming(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import { startDetachedContainer, trackContainer } from ${JSON.stringify(containers)};
      trackContainer("leveret-operator-fixture", "docker");
      const start = startDetachedContainer("docker", ["run"]);
      console.log("starting");
      await start;
      setInterval(() => {}, 60_000);
    `], process.cwd(), {
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, FIXTURE_DIR: dir },
      signal: abort.signal, timeoutMs: 5000,
      onStdout: (chunk) => { if (chunk.toString().includes("starting")) abort.abort(); },
    });
    expect(child.signal).toBe("SIGTERM");
    expect(child.timedOut).toBeUndefined();
    expect(await readFile(join(dir, "result"), "utf8")).toBe("removed\n");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("keeps accepting container starts when the App handles SIGHUP as a reload", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-operator-reload-"));
  try {
    await writeFile(join(dir, "docker"), '#!/bin/sh\nprintf "%s\\n" "$1"\n', { mode: 0o755 });
    const containers = pathToFileURL(resolve("src/runner/container.ts")).href;
    const child = await runStreaming(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import { startDetachedContainer, trackContainer } from ${JSON.stringify(containers)};
      const loaded = Promise.withResolvers();
      process.on("SIGHUP", loaded.resolve);
      const remove = trackContainer("leveret-operator-fixture", "docker");
      process.kill(process.pid, "SIGHUP");
      await loaded.promise;
      console.log((await startDetachedContainer("docker", ["run"])).trim());
      await remove();
    `], process.cwd(), { env: { ...process.env, PATH: `${dir}:${process.env.PATH}` }, timeoutMs: 5000 });
    expect(child.code).toBe(0);
    expect(child.stdout).toBe("run\n");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
