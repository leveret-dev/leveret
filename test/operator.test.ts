import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { Script } from "node:vm";
import { pathToFileURL } from "node:url";
import { expect, it, vi } from "vitest";
import { ReviewActivity } from "../src/app/activity.js";
import { OperatorLearnings } from "../src/app/learnings.js";
import { operatorHandler, SESSION_HEADER } from "../src/dashboard/operator.js";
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

it("serves one review's details by review ID to the operator credential only", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-operator-details-"));
  const describe = vi.fn(async (names: string[], outputDir?: string) => names.map((name) => ({ name, outputDir })));
  const activity = new ReviewActivity(describe);
  const run = activity.start({ repo: "owner/repo", pr: 7, headSha: "a".repeat(40), action: "opened" });
  const progress = join(dir, "operator-progress.json");
  await writeFile(progress, JSON.stringify({ phases: ["review"], containers: ["leveret-0123456789ab"] }));
  run.trackProgress(progress);
  // an engine container already removed stays in the review's details
  run.trackContainer("leveret-engine-aaaaaaaaaaaa")();
  const server = createServer(operatorHandler({ activity, learnings: new OperatorLearnings(dir), token: "owner", metricsToken: "scraper" }));
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = (server.address() as { port: number }).port;
    const get = (path: string, token?: string) => fetch(`http://127.0.0.1:${port}${path}`, token ? { headers: { authorization: `Bearer ${token}` } } : {});
    expect((await get(`/api/reviews/${run.id}`)).status).toBe(401);
    expect((await get(`/api/reviews/${run.id}`, "scraper")).status).toBe(401);
    for (const id of ["not-a-review", "..%2F..%2Fetc", "leveret-0123456789ab", `${run.id}0`]) expect((await get(`/api/reviews/${id}`, "owner")).status).toBe(400);
    expect((await get("/api/reviews/00000000-0000-4000-8000-000000000000", "owner")).status).toBe(404);
    expect(describe).not.toHaveBeenCalled();

    const running = await get(`/api/reviews/${run.id}`, "owner");
    expect(running.status).toBe(200);
    expect(await running.json()).toMatchObject({
      id: run.id, repo: "owner/repo", status: "running", phases: ["review"],
      containers: [{ name: "leveret-engine-aaaaaaaaaaaa", outputDir: join(dir, "operator-output") }, { name: "leveret-0123456789ab", outputDir: join(dir, "operator-output") }],
    });
    // finished, it answers with what was kept before the runner's folder went: no runtime call, the containers gone
    await run.settle();
    run.finish("succeeded");
    const calls = describe.mock.calls.length;
    expect(await (await get(`/api/reviews/${run.id}`, "owner")).json()).toMatchObject({
      status: "succeeded", phases: [],
      containers: [{ name: "leveret-engine-aaaaaaaaaaaa", state: "removed", outputDir: join(dir, "operator-output") }, { name: "leveret-0123456789ab", state: "removed" }],
    });
    expect(describe.mock.calls.length).toBe(calls);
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

it("keeps the operator signed in with a lasting session cookie that holds no token, renews it on use, ends it on sign-out, and drops it when the token changes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-operator-session-"));
  const activity = new ReviewActivity();
  const learnings = new OperatorLearnings(dir);
  const signOutFile = join(dir, "dashboard-sign-out");
  const run = activity.start({ repo: "owner/repo", pr: 7, headSha: "a".repeat(40), action: "opened" });
  const serve = async (token: string, sessionDays?: number) => {
    const server = createServer(operatorHandler({ activity, learnings, token, metricsToken: "scraper", signOutFile, ...(sessionDays ? { sessionDays } : {}) }));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    return { server, url: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
  };
  const first = await serve("owner");
  const rotated = await serve("rotated");
  const shorter = await serve("owner", 2);
  const longer = await serve("owner", 30);
  try {
    expect((await fetch(`${first.url}/api/session`, { method: "POST" })).status).toBe(401);
    expect((await fetch(`${first.url}/api/session`, { method: "POST", headers: { authorization: "Bearer scraper" } })).status).toBe(401);
    const opened = await fetch(`${first.url}/api/session`, { method: "POST", headers: { authorization: "Bearer owner" } });
    expect(opened.status).toBe(204);
    const setCookie = opened.headers.get("set-cookie")!;
    // persistent (Max-Age), so it outlives the browser: 7 days by default
    expect(setCookie).toMatch(/^__Host-leveret_session=\d+\.[A-Za-z0-9_-]{43}; Max-Age=604800; Path=\/; HttpOnly; Secure; SameSite=Strict$/);
    expect(setCookie).not.toContain("owner");
    const cookie = setCookie.split(";")[0]!;

    // the cookie reads without the token, and each use renews it
    const read = await fetch(`${first.url}/api/activity`, { headers: { cookie } });
    expect(await read.json()).toMatchObject([{ id: run.id }]);
    const renewed = read.headers.get("set-cookie")!.split(";")[0]!;
    expect(renewed).toMatch(/^__Host-leveret_session=\d+\.[A-Za-z0-9_-]{43}$/);
    expect(Number(/=(\d+)\./.exec(renewed)![1])).toBeGreaterThanOrEqual(Number(/=(\d+)\./.exec(cookie)![1]));
    expect((await fetch(`${shorter.url}/api/activity`, { headers: { cookie } })).headers.get("set-cookie")).toContain("Max-Age=172800;");
    // a change needs the header a cross-site form cannot send
    expect((await fetch(`${first.url}/api/reviews/${run.id}/cancel`, { method: "POST", headers: { cookie } })).status).toBe(401);
    expect(run.signal.aborted).toBe(false);
    expect((await fetch(`${first.url}/api/reviews/${run.id}/cancel`, { method: "POST", headers: { cookie, [SESSION_HEADER]: "1" } })).status).toBe(202);
    // an altered cookie, an expired one, or one from before the token changed opens nothing
    expect((await fetch(`${first.url}/api/activity`, { headers: { cookie: cookie.replace(/.$/, (c) => (c === "A" ? "B" : "A")) } })).status).toBe(401);
    // signed by the token, but issued longer ago than a session lasts
    const issued = Date.now() - 7 * 24 * 60 * 60 * 1000 - 1000;
    const expired = `__Host-leveret_session=${issued}.${createHmac("sha256", "owner").update(`dashboard-session:${issued}`).digest("base64url")}`;
    expect((await fetch(`${first.url}/api/activity`, { headers: { cookie: expired } })).status).toBe(401);
    expect((await fetch(`${longer.url}/api/activity`, { headers: { cookie: expired } })).status).toBe(200);
    expect((await fetch(`${rotated.url}/api/activity`, { headers: { cookie } })).status).toBe(401);

    // a request without a session only clears its own cookie: it signs nobody else out
    expect((await fetch(`${first.url}/api/session`, { method: "DELETE" })).status).toBe(204);
    expect((await fetch(`${first.url}/api/activity`, { headers: { cookie } })).status).toBe(200);

    // a sign-out that cannot be recorded changes nothing, and says so
    const unrecorded = createServer(operatorHandler({ activity, learnings, token: "owner", signOutFile: join(dir, "missing", "sign-out") }));
    unrecorded.listen(0, "127.0.0.1");
    await once(unrecorded, "listening");
    const unrecordedUrl = `http://127.0.0.1:${(unrecorded.address() as { port: number }).port}`;
    expect((await fetch(`${unrecordedUrl}/api/session`, { method: "DELETE", headers: { cookie, [SESSION_HEADER]: "1" } })).status).toBe(500);
    expect((await fetch(`${unrecordedUrl}/api/activity`, { headers: { cookie } })).status).toBe(200);
    unrecorded.close();

    // signing out ends every session issued before it (a renewal still in flight is one), and survives a restart
    const closed = await fetch(`${first.url}/api/session`, { method: "DELETE", headers: { cookie: renewed, [SESSION_HEADER]: "1" } });
    expect(closed.status).toBe(204);
    expect(closed.headers.get("set-cookie")).toBe("__Host-leveret_session=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict");
    for (const ended of [cookie, renewed]) expect((await fetch(`${first.url}/api/activity`, { headers: { cookie: ended } })).status).toBe(401);
    expect(await readFile(signOutFile, "utf8")).toMatch(/^\d+$/);
    expect((await stat(signOutFile)).mode & 0o777).toBe(0o600);
    const restarted = await serve("owner");
    expect((await fetch(`${restarted.url}/api/activity`, { headers: { cookie: renewed } })).status).toBe(401);
    restarted.server.close();
    // a new sign-in works again
    const reopened = (await fetch(`${first.url}/api/session`, { method: "POST", headers: { authorization: "Bearer owner" } })).headers.get("set-cookie")!.split(";")[0]!;
    expect((await fetch(`${first.url}/api/activity`, { headers: { cookie: reopened } })).status).toBe(200);

    // a sign-out recorded ahead of this clock (it stepped back) still lets a new sign-in work
    await writeFile(signOutFile, String(Date.now() + 60_000));
    const ahead = await serve("owner");
    const signedIn = (await fetch(`${ahead.url}/api/session`, { method: "POST", headers: { authorization: "Bearer owner" } })).headers.get("set-cookie")!.split(";")[0]!;
    const aheadRenewal = (await fetch(`${ahead.url}/api/activity`, { headers: { cookie: signedIn } }));
    expect(aheadRenewal.status).toBe(200);
    // and its renewal stays past the recorded sign-out too
    expect((await fetch(`${ahead.url}/api/activity`, { headers: { cookie: aheadRenewal.headers.get("set-cookie")!.split(";")[0]! } })).status).toBe(200);
    // and signing out there still ends that session
    expect((await fetch(`${ahead.url}/api/session`, { method: "DELETE", headers: { cookie: signedIn, [SESSION_HEADER]: "1" } })).status).toBe(204);
    expect((await fetch(`${ahead.url}/api/activity`, { headers: { cookie: signedIn } })).status).toBe(401);
    ahead.server.close();

    // while a sign-out is still being recorded, no request renews a session past it
    const slowFile = join(dir, "slow-sign-out");
    execFileSync("mkfifo", [`${slowFile}.tmp`]);
    const slow = createServer(operatorHandler({ activity, learnings, token: "owner", signOutFile: slowFile }));
    slow.listen(0, "127.0.0.1");
    await once(slow, "listening");
    const slowUrl = `http://127.0.0.1:${(slow.address() as { port: number }).port}`;
    const slowCookie = (await fetch(`${slowUrl}/api/session`, { method: "POST", headers: { authorization: "Bearer owner" } })).headers.get("set-cookie")!.split(";")[0]!;
    // the write blocks on the pipe until something reads it
    const signingOut = fetch(`${slowUrl}/api/session`, { method: "DELETE", headers: { cookie: slowCookie, [SESSION_HEADER]: "1" } });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect((await fetch(`${slowUrl}/api/activity`, { headers: { cookie: slowCookie } })).status).toBe(401);
    await readFile(`${slowFile}.tmp`, "utf8");
    expect((await signingOut).status).toBe(204);
    slow.close();
    // a damaged record ends every earlier session rather than reviving them
    await writeFile(signOutFile, "garbage");
    const damaged = await serve("owner");
    expect((await fetch(`${damaged.url}/api/activity`, { headers: { cookie: reopened } })).status).toBe(401);
    damaged.server.close();
  } finally {
    for (const { server } of [first, rotated, shorter, longer]) await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});

it("keeps edited text when a save settles after switching repositories", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const save = Promise.withResolvers<Response>();
  new Script(script).runInNewContext({
    document: dom.document,
    fetch: signedIn(async (path: string, options: RequestInit) => options.method === "PUT" ? save.promise : Response.json({ text: path, location: "repository" }, { headers: { etag: '"fixture"' } })),
    setTimeout: () => 0,
    clearTimeout: () => {},
    AbortSignal,
  });
  const submit = dom.listeners.get("load:submit")! as (event: { preventDefault(): void }) => void;
  const editor = dom.getById("learnings");
  dom.getById("repo").value = "owner/first";
  submit({ preventDefault() {} });
  await vi.waitFor(() => expect(editor.value).toBe("/api/learnings/owner/first"));
  const saving = dom.listeners.get("save:click")!();
  dom.getById("repo").value = "owner/second";
  submit({ preventDefault() {} });
  await vi.waitFor(() => expect(editor.value).toBe("/api/learnings/owner/second"));
  editor.value = "unsaved edits for the second repository";
  save.resolve(new Response(null, { status: 204, headers: { etag: '"saved"' } }));
  await saving;
  expect(editor.value).toBe("unsaved edits for the second repository");
  expect(dom.getById("learning-status").textContent).toBe("");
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

interface FakeNode {
  tag: string;
  text: string;
  children: FakeNode[];
  attrs: Record<string, string>;
  dataset: Record<string, string>;
  className: string;
  value: string;
  disabled: boolean;
  hidden: boolean;
  href: string;
  target: string;
  rel: string;
  title: string;
  type: string;
  textContent: string;
  append(...items: Array<FakeNode | string>): void;
  replaceChildren(...items: Array<FakeNode | string>): void;
  insertRow(): FakeNode;
  insertCell(): FakeNode;
  setAttribute(name: string, value: string): void;
  addEventListener(event: string, fn: (event?: unknown) => void): void;
  click(): unknown;
  focus(): void;
  contains(node: unknown): boolean;
  querySelectorAll(selector: string): FakeNode[];
}

/** The page's first request finds no session from an earlier visit: the sign-in form shows. */
function firstVisit<T extends (...args: never[]) => Promise<Response>>(fetch: T): T {
  let first = true;
  return (async (...args: Parameters<T>) => {
    if (!first) return fetch(...args);
    first = false;
    return Response.json({ error: "operator credential required" }, { status: 401 });
  }) as T;
}

/** The page's first request finds a session from an earlier visit: the dashboard shows. */
function signedIn<T extends (...args: never[]) => Promise<Response>>(fetch: T): T {
  let first = true;
  return (async (...args: Parameters<T>) => {
    if (!first) return fetch(...args);
    first = false;
    return Response.json([]);
  }) as T;
}

function createFakeDom() {
  const listeners = new Map<string, (event?: unknown) => void>();
  const elements = new Map<string, FakeNode>();

  const makeNode = (tag: string, id?: string): FakeNode => {
    const nodeListeners = new Map<string, (event?: unknown) => void>();
    const node: FakeNode = {
      tag,
      text: "",
      children: [],
      attrs: {},
      dataset: {},
      className: "",
      value: "",
      disabled: false,
      hidden: false,
      href: "",
      target: "",
      rel: "",
      title: "",
      type: "",
      get textContent(): string {
        if (this.children.length) return this.children.map((c) => c.textContent).join("");
        return this.text;
      },
      set textContent(v: string) {
        this.children = [];
        this.text = String(v);
      },
      append(...items) {
        for (const item of items) {
          this.children.push(typeof item === "string" ? makeNode("#text") : item);
          if (typeof item === "string") this.children[this.children.length - 1]!.text = item;
        }
      },
      replaceChildren(...items) {
        this.children = [];
        this.text = "";
        this.append(...items);
      },
      insertRow() {
        const tr = makeNode("tr");
        this.children.push(tr);
        return tr;
      },
      insertCell() {
        const td = makeNode("td");
        this.children.push(td);
        return td;
      },
      setAttribute(name, value) {
        this.attrs[name] = value;
      },
      addEventListener(event, fn) {
        nodeListeners.set(event, fn);
        if (id) listeners.set(`${id}:${event}`, fn);
      },
      click() { return nodeListeners.get("click")?.(); },
      focus() {},
      contains() { return false; },
      querySelectorAll() { return []; },
    };
    return node;
  };

  const getById = (id: string): FakeNode => {
    if (!elements.has(id)) elements.set(id, makeNode("div", id));
    return elements.get(id)!;
  };

  const walk = (node: FakeNode, out: FakeNode[] = []): FakeNode[] => {
    out.push(node);
    for (const child of node.children) walk(child, out);
    return out;
  };

  return {
    listeners,
    getById,
    walk,
    document: {
      documentElement: makeNode("html"),
      activeElement: null,
      getElementById: getById,
      createElement: (tag: string) => makeNode(tag),
      createTextNode: (text: string) => { const n = makeNode("#text"); n.text = String(text); return n; },
    },
  };
}

it("renders running ahead of cancelling, splits recent reviews, and shows instances, commits, and timestamps", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const startedAt = new Date(Date.now() - 5 * 60_000).toISOString();
  const rows = [
    {
      id: "00000000-0000-4000-8000-000000000000",
      repo: "acme/auth",
      pr: 12,
      headSha: "11111112deadbeef0123456789abcdef98765432",
      action: "synchronize",
      status: "cancelling",
      startedAt,
      elapsedMs: 180_000,
      phases: ["lenses/security"],
      containers: ["leveret-grok-9e30f4"],
      canCancel: false,
      canRetry: false,
      instance: "8091",
    },
    {
      id: "11111111-1111-4111-8111-111111111111",
      repo: "acme/api",
      pr: 42,
      headSha: "c0ffee42deadbeef0123456789abcdef98765432",
      action: "synchronize",
      status: "running",
      startedAt,
      elapsedMs: 125_000,
      phases: ["lenses/security", "verifier"],
      containers: ["leveret-codex-1a2b3c"],
      canCancel: true,
      canRetry: false,
      instance: "8090",
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      repo: "acme/web",
      pr: 99,
      headSha: "abcdef1234567890abcdef1234567890abcdef12",
      action: "opened",
      status: "failed",
      startedAt,
      elapsedMs: 95_000,
      phases: [],
      containers: [],
      canCancel: false,
      canRetry: true,
      instance: "8091",
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      repo: "acme/web",
      pr: 100,
      headSha: "fedcba9876543210fedcba9876543210fedcba98",
      action: "opened",
      status: "succeeded",
      startedAt,
      elapsedMs: 40_000,
      phases: [],
      containers: [],
      canCancel: false,
      canRetry: false,
      instance: "8090",
    },
  ];

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async () => Response.json(rows)),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });

  // Active cards: running sorted ahead of cancelling
  const activeCards = dom.getById("active-runs").children;
  expect(activeCards).toHaveLength(2);
  expect(activeCards[0]!.dataset.status).toBe("running");
  expect(activeCards[1]!.dataset.status).toBe("cancelling");
  expect(dom.getById("active").textContent).toBe("2 active");
  expect(activeCards[0]!.textContent).toContain("blue :8090");
  expect(activeCards[0]!.textContent).toContain("acme/api #42");
  expect(activeCards[0]!.textContent).toContain("c0ffee4");
  expect(activeCards[0]!.textContent).toContain("lenses/security");
  expect(activeCards[0]!.textContent).toContain("leveret-codex-1a2b3c");
  expect(activeCards[1]!.textContent).toContain("green :8091");

  const activeTime = dom.walk(activeCards[0]!).find((n) => n.tag === "time")!;
  expect(activeTime.textContent).toBe("5m ago");
  expect(activeTime.attrs.datetime).toBe(startedAt);
  expect(activeTime.title).toContain("UTC");

  // Completed reviews: separate table, one-line outcome summary, badges, commit links, and tooltips
  const recentRows = dom.getById("runs").children;
  expect(recentRows).toHaveLength(2);
  expect(dom.getById("recent-count").textContent).toBe("2");
  expect(dom.getById("recent-outcomes").textContent).toBe("1 succeeded · 1 failed");
  expect(recentRows[0]!.textContent).toContain("acme/web #99");
  expect(recentRows[0]!.textContent).toContain("green :8091");
  expect(recentRows[0]!.textContent).toContain("failed");
  expect(recentRows[0]!.textContent).toContain("1m 35s");
  const links = dom.walk(recentRows[0]!).filter((n) => n.tag === "a");
  expect(links.map((l) => l.href)).toEqual([
    "https://github.com/acme/web/pull/99",
    "https://github.com/acme/web/commit/abcdef1234567890abcdef1234567890abcdef12",
  ]);
  expect(links[1]!.textContent).toBe("abcdef1");
  expect(links[1]!.title).toBe("abcdef1234567890abcdef1234567890abcdef12");
  for (const link of links) expect(link.rel).toBe("noopener noreferrer");
});

it("keeps untrusted review fields inert with no injected elements", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const html = operatorPage("fixture");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(html)![1]!;
  expect(script).not.toContain("innerHTML");

  const dom = createFakeDom();
  const hostile = [
    {
      id: "33333333-3333-4333-8333-333333333333",
      repo: 'evil/<img src=x onerror=alert(1)>',
      pr: 7,
      headSha: '"><script>alert(1)</script>',
      action: '<svg onload=alert(1)>',
      status: "running",
      startedAt: new Date().toISOString(),
      elapsedMs: 5000,
      phases: ['<script>pwn()</script>'],
      containers: ['<img src=x onerror=1>'],
      canCancel: true,
      canRetry: false,
      instance: '"><img src=x>',
    },
  ];

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async () => Response.json(hostile)),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });

  const allNodes = [
    ...dom.walk(dom.getById("active-runs")),
    ...dom.walk(dom.getById("runs")),
  ];
  expect(allNodes.some((n) => ["img", "script", "svg"].includes(n.tag))).toBe(false);
  for (const link of allNodes.filter((n) => n.tag === "a")) {
    expect(link.href.startsWith("https://github.com/")).toBe(true);
    expect(link.href).not.toContain("<");
  }
  expect(dom.getById("active-runs").textContent).toContain('evil/<img src=x onerror=alert(1)> #7');
  expect(dom.getById("active-runs").textContent).toContain('"><script>alert(1)</script>'.slice(0, 7));
  expect(dom.getById("active-runs").textContent).toContain('<script>pwn()</script>');
  expect(dom.getById("active-runs").textContent).toContain('<img src=x onerror=1>');
  expect(dom.getById("active-runs").textContent).toContain(':"><img src=x>');
});

it("asks before discarding unsaved learnings, and keeps them when the operator declines", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  let answer = false;
  const asked: string[] = [];
  new Script(script).runInNewContext({
    document: dom.document,
    confirm: (message: string) => { asked.push(message); return answer; },
    AbortSignal,
    fetch: signedIn(async (path: string) => Response.json({ text: path, location: "repository" }, { headers: { etag: '"fixture"' } })),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });
  const editor = dom.getById("learnings");
  const repo = dom.getById("repo");
  repo.value = "owner/first";
  dom.listeners.get("load:submit")!({ preventDefault() {} });
  await vi.waitFor(() => expect(editor.value).toBe("/api/learnings/owner/first"));
  // an unchanged editor is replaced without asking
  repo.value = "owner/firs";
  dom.listeners.get("repo:input")!();
  expect(asked).toEqual([]);
  repo.value = "owner/first";
  dom.listeners.get("load:submit")!({ preventDefault() {} });
  await vi.waitFor(() => expect(editor.value).toBe("/api/learnings/owner/first"));
  editor.value = "edited";
  repo.value = "owner/other";
  dom.listeners.get("repo:input")!();
  expect(asked).toHaveLength(1);
  expect(editor.value).toBe("edited");
  expect(repo.value).toBe("owner/first");
  answer = true;
  repo.value = "owner/other";
  dom.listeners.get("repo:input")!();
  expect(editor.value).toBe("");
});

it("signs in from an earlier visit's session, sends the token only to open one, and signs out", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const sent: Array<{ path: string; method: string; headers: Record<string, string> }> = [];
  // the browser's cookie jar, as the fixture server sets and clears it
  const visit = (jar: { session: boolean; keeps?: boolean; failing?: string }) => {
    const dom = createFakeDom();
    const timers: Array<() => Promise<void>> = [];
    new Script(script).runInNewContext({
      document: dom.document,
      AbortSignal,
      confirm: () => true,
      fetch: async (path: string, options: RequestInit = {}) => {
        const method = options.method ?? "GET";
        const headers = (options.headers ?? {}) as Record<string, string>;
        sent.push({ path, method, headers });
        if (jar.failing === `${method} ${path}`) return Response.json({ error: "proxy unavailable" }, { status: 503 });
        if (path === "/api/session") {
          jar.session = method === "POST" ? jar.keeps !== false : false;
          return new Response(null, { status: 204 });
        }
        return jar.session ? Response.json([]) : Response.json({ error: "operator credential required" }, { status: 401 });
      },
      setTimeout: (callback: () => Promise<void>) => timers.push(callback),
      clearTimeout: () => {},
    });
    return { dom, timers };
  };
  const shown = (dom: ReturnType<typeof createFakeDom>) => ({ signIn: !dom.getById("sign-in").hidden, dashboard: !dom.getById("dashboard").hidden });

  // a session from an earlier visit: no form
  const { dom: returning } = visit({ session: true });
  await vi.waitFor(() => expect(shown(returning)).toEqual({ signIn: false, dashboard: true }));
  expect(returning.getById("sign-out").hidden).toBe(false);
  expect(sent[0]).toMatchObject({ path: "/api/activity", headers: { "x-leveret-session": "1" } });
  expect(sent[0]!.headers).not.toHaveProperty("authorization");

  // none: the form, and the token goes only to open a session
  sent.length = 0;
  const jar = { session: false };
  const { dom: fresh, timers } = visit(jar);
  await vi.waitFor(() => expect(shown(fresh)).toEqual({ signIn: true, dashboard: false }));
  fresh.getById("token").value = "operator-token";
  await fresh.listeners.get("login:submit")!({ preventDefault() {} });
  expect(sent.filter((request) => request.headers.authorization).map((request) => [request.method, request.path])).toEqual([["POST", "/api/session"]]);
  expect(fresh.getById("token").value).toBe("");
  expect(shown(fresh)).toEqual({ signIn: false, dashboard: true });

  // a failed sign-out keeps the dashboard and says so: the cookie may still be there
  Object.assign(jar, { failing: "DELETE /api/session" });
  await fresh.listeners.get("sign-out:click")!();
  expect(shown(fresh)).toEqual({ signIn: false, dashboard: true });
  expect(fresh.getById("activity-status").textContent).toBe("Sign-out failed: proxy unavailable");
  Object.assign(jar, { failing: undefined });
  fresh.getById("learnings").value = "discarded on sign-out";
  await fresh.listeners.get("sign-out:click")!();
  expect(fresh.getById("learnings").value).toBe("");
  expect(sent.at(-1)).toMatchObject({ path: "/api/session", method: "DELETE", headers: { "x-leveret-session": "1" } });
  expect(jar.session).toBe(false);
  expect(shown(fresh)).toEqual({ signIn: true, dashboard: false });

  // a session that ends while in use: the form and no more polling; unsaved learnings stay for the next sign-in
  const ending = { session: true };
  const { dom: lapsed, timers: lapsedTimers } = visit(ending);
  await vi.waitFor(() => expect(shown(lapsed)).toEqual({ signIn: false, dashboard: true }));
  lapsed.getById("learnings").value = "unsaved";
  ending.session = false;
  const scheduled = lapsedTimers.length;
  // the next poll
  await lapsedTimers.at(-1)!();
  expect(shown(lapsed)).toEqual({ signIn: true, dashboard: false });
  expect(lapsed.getById("learnings").value).toBe("unsaved");
  expect(lapsedTimers.length).toBe(scheduled);
  expect(timers.length).toBeGreaterThan(0);
});

it("tells a session the browser would not keep, and an unreachable server, apart from signing out", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const visit = (fetch: (path: string, options?: RequestInit) => Promise<Response>) => {
    const dom = createFakeDom();
    new Script(script).runInNewContext({ document: dom.document, AbortSignal, confirm: () => true, fetch, setTimeout: () => 0, clearTimeout: () => {} });
    return dom;
  };

  // the server opens a session but the browser keeps no cookie (plain HTTP on another address)
  const refused = visit(async (path) => path === "/api/session" ? new Response(null, { status: 204 }) : Response.json({ error: "operator credential required" }, { status: 401 }));
  await vi.waitFor(() => expect(refused.getById("sign-in").hidden).toBe(false));
  refused.getById("token").value = "operator-token";
  await refused.listeners.get("login:submit")!({ preventDefault() {} });
  expect(refused.getById("sign-in").hidden).toBe(false);
  expect(refused.getById("login-status").textContent).toContain("did not keep the session cookie");

  // signed in, then the instances fail: the dashboard shows the error
  let opened = false;
  const failing = visit(async (path) => {
    if (path === "/api/session") { opened = true; return new Response(null, { status: 204 }); }
    return opened ? Response.json({ error: "instances unavailable" }, { status: 503 }) : Response.json({ error: "operator credential required" }, { status: 401 });
  });
  await vi.waitFor(() => expect(failing.getById("sign-in").hidden).toBe(false));
  failing.getById("token").value = "operator-token";
  await failing.listeners.get("login:submit")!({ preventDefault() {} });
  expect(failing.getById("sign-in").hidden).toBe(true);
  expect(failing.getById("activity-status").textContent).toBe("instances unavailable");

  // the instances fail at load: the dashboard shows the error, not the sign-in form
  const down = visit(async () => Response.json({ error: "instances unavailable" }, { status: 503 }));
  await vi.waitFor(() => expect(down.getById("activity-status").textContent).toBe("instances unavailable"));
  expect(down.getById("sign-in").hidden).toBe(true);
  expect(down.getById("dashboard").hidden).toBe(false);
});

it("does not sign in on a superseded attempt whose own request failed", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const first = Promise.withResolvers<Response>();
  let calls = 0;
  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async () => ++calls === 1 ? first.promise : Response.json({ error: "bad token" }, { status: 401 })),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });
  const submit = dom.listeners.get("login:submit")! as (event: { preventDefault(): void }) => Promise<void>;
  dom.getById("token").value = "wrong";
  const slow = submit({ preventDefault() {} });
  dom.getById("token").value = "also wrong";
  await submit({ preventDefault() {} });
  first.resolve(Response.json({ error: "bad token" }, { status: 401 }));
  await slow;
  expect(dom.getById("sign-in").hidden).toBe(false);
  expect(dom.getById("login-status").textContent).toBe("bad token");
});

it("keeps a newer successful sign-in when an earlier rejected one answers late", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const first = Promise.withResolvers<Response>();
  let sessions = 0;
  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string, options?: RequestInit) => {
      if (path === "/api/session") return ++sessions === 1 ? first.promise : new Response(null, { status: 204 });
      return Response.json([]);
    }),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });
  const submit = dom.listeners.get("login:submit")! as (event: { preventDefault(): void }) => Promise<void>;
  dom.getById("token").value = "wrong";
  const slow = submit({ preventDefault() {} });
  dom.getById("token").value = "owner";
  await submit({ preventDefault() {} });
  expect(dom.getById("dashboard").hidden).toBe(false);
  first.resolve(Response.json({ error: "operator credential required" }, { status: 401 }));
  await slow;
  expect(dom.getById("sign-in").hidden).toBe(true);
  expect(dom.getById("dashboard").hidden).toBe(false);
});

it("keeps a new session when a request from the expired one fails late", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const stale = Promise.withResolvers<Response>();
  let polls = 0;
  const timers: Array<() => Promise<void>> = [];
  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/session") return new Response(null, { status: 204 });
      return ++polls === 2 ? stale.promise : Response.json([]);
    }),
    setTimeout: (fn: () => Promise<void>) => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
  });
  const submit = dom.listeners.get("login:submit")! as (event: { preventDefault(): void }) => Promise<void>;
  dom.getById("token").value = "owner";
  await submit({ preventDefault() {} });
  // a poll from this session is still out when the operator signs in again
  const late = timers.at(-1)!();
  await submit({ preventDefault() {} });
  stale.resolve(Response.json({ error: "operator credential required" }, { status: 401 }));
  await late;
  expect(dom.getById("sign-in").hidden).toBe(true);
  expect(dom.getById("dashboard").hidden).toBe(false);
});

it("marks the live dot as error on failed refresh and ignores stale overlapping refreshes", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const timers: Array<() => Promise<void>> = [];
  const makeRow = (repo: string, pr: number) => ({
    id: "11111111-1111-4111-8111-111111111111",
    repo,
    pr,
    headSha: "abcdef1234567890abcdef1234567890abcdef12",
    action: "opened",
    status: "running",
    startedAt: new Date().toISOString(),
    elapsedMs: 1000,
    phases: [],
    containers: [],
    canCancel: true,
    canRetry: false,
    instance: "8090",
  });

  const staleRefresh = Promise.withResolvers<Response>();
  let activityCalls = 0;
  let failNextRefresh = false;

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string, options?: RequestInit) => {
      if (options?.method === "POST") return new Response(null, { status: 202 });
      activityCalls++;
      if (activityCalls === 1) return Response.json([makeRow("acme/initial", 1)]);
      if (activityCalls === 2) return staleRefresh.promise;
      if (failNextRefresh) return Response.json({ error: "backend unreachable" }, { status: 503 });
      return Response.json([makeRow("acme/newer", 2)]);
    }),
    setTimeout: (fn: () => Promise<void>) => { timers.push(fn); return timers.length; },
    clearTimeout: () => {},
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  expect(dom.getById("live-dot").className).toBe("live-dot");

  // Start a slow poll (call #2), then trigger Cancel which kicks off a newer refresh (call #3)
  const slowPoll = timers.shift()!();
  const cancelBtn = dom.walk(dom.getById("active-runs")).find((n) => n.tag === "button" && n.textContent === "Cancel")!;
  await cancelBtn.click();
  expect(dom.getById("active-runs").textContent).toContain("acme/newer #2");

  // Resolving the older poll must NOT overwrite the newer state
  staleRefresh.resolve(Response.json([makeRow("acme/stale", 999)]));
  await slowPoll;
  expect(dom.getById("active-runs").textContent).toContain("acme/newer #2");
  expect(dom.getById("active-runs").textContent).not.toContain("acme/stale");

  // A failed refresh inside control() marks the live dot as error and reports the message
  failNextRefresh = true;
  const cancelBtn2 = dom.walk(dom.getById("active-runs")).find((n) => n.tag === "button" && n.textContent === "Cancel")!;
  await cancelBtn2.click();
  expect(dom.getById("live-dot").className).toBe("live-dot error");
  expect(dom.getById("activity-status").textContent).toBe("backend unreachable");
});
