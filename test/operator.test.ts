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
    AbortSignal,
    setTimeout: () => 0,
    clearTimeout: () => {},
    fetch: signedIn(async (path: string, options?: RequestInit) => options?.method === "PUT" ? save.promise : Response.json({ text: path, location: "repository" }, { headers: { etag: '"fixture"' } })),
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
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
  scrolledIntoView: number;
  textContent: string;
  append(...items: Array<FakeNode | string>): void;
  replaceChildren(...items: Array<FakeNode | string>): void;
  insertRow(): FakeNode;
  insertCell(): FakeNode;
  setAttribute(name: string, value: string): void;
  addEventListener(event: string, fn: (event?: unknown) => void): void;
  click(): unknown;
  focus(): void;
  scrollIntoView(): void;
  contains(node: unknown): boolean;
  querySelectorAll(selector: string): FakeNode[];
}

/** The page's first request finds no session from an earlier visit; POST /api/session opens one. */
function firstVisit(handler: (path: string, options?: RequestInit) => Promise<Response>) {
  let first = true;
  return async (path: string, options?: RequestInit) => {
    if (first) {
      first = false;
      return Response.json({ error: "operator credential required" }, { status: 401 });
    }
    if (path === "/api/session" && options?.method === "POST") return new Response(null, { status: 204 });
    return handler(path, options);
  };
}

/** The page's first request finds a session from an earlier visit: the dashboard shows. */
function signedIn(handler: (path: string, options?: RequestInit) => Promise<Response>) {
  let first = true;
  return async (path: string, options?: RequestInit) => {
    if (first) {
      first = false;
      return Response.json([]);
    }
    return handler(path, options);
  };
}

function createFakeDom() {
  const listeners = new Map<string, (event?: unknown) => void>();
  const elements = new Map<string, FakeNode>();

  const walk = (node: FakeNode, out: FakeNode[] = []): FakeNode[] => {
    out.push(node);
    for (const child of node.children) walk(child, out);
    return out;
  };

  const doc = {
    documentElement: null as unknown as FakeNode,
    activeElement: null as FakeNode | null,
    getElementById: (id: string) => getById(id),
    createElement: (tag: string) => makeNode(tag),
    createTextNode: (text: string) => { const n = makeNode("#text"); n.text = String(text); return n; },
  };

  const makeNode = (tag: string, id?: string): FakeNode => {
    const nodeListeners = new Map<string, (event?: unknown) => void>();
    let explicitScrollHeight: number | undefined;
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
      scrollTop: 0,
      get scrollHeight(): number {
        return explicitScrollHeight ?? this.children.length * 40;
      },
      set scrollHeight(v: number) {
        explicitScrollHeight = v;
      },
      clientHeight: 0,
      scrollLeft: 0,
      scrollWidth: 0,
      clientWidth: 0,
      scrolledIntoView: 0,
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
        if (doc.activeElement && this.contains(doc.activeElement)) doc.activeElement = null;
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
      focus() { doc.activeElement = this; },
      scrollIntoView() { this.scrolledIntoView++; },
      contains(target) { return walk(this).includes(target as FakeNode); },
      querySelectorAll(selector) {
        if (selector === "[data-transcript-key]") return walk(this).filter((n) => Boolean(n.dataset.transcriptKey));
        if (selector === "[data-focus]") return walk(this).filter((n) => Boolean(n.dataset.focus));
        return [];
      },
    };
    return node;
  };

  const getById = (id: string): FakeNode => {
    if (!elements.has(id)) elements.set(id, makeNode("div", id));
    return elements.get(id)!;
  };

  doc.documentElement = makeNode("html");
  for (const hiddenId of ["login-wrap", "sign-in", "dashboard", "details", "sync-meta", "sign-out", "back-to-list"]) {
    getById(hiddenId).hidden = true;
  }
  // Wire the container hierarchies that focus restoration traverses via contains() / querySelectorAll().
  getById("dashboard").append(getById("active-runs"), getById("runs"));
  getById("pipeline-scroll").append(getById("pipeline-graph"));
  getById("pipeline-scroll-wrap").append(getById("pipeline-scroll"));
  getById("details").append(
    getById("details-title-group"),
    getById("details-actions"),
    getById("details-header-meta"),
    getById("pipeline-scroll-wrap"),
    getById("details-containers"),
    getById("node-panel"),
  );

  return {
    listeners,
    getById,
    walk,
    document: doc,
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
    AbortSignal,
    setTimeout: () => 0,
    clearTimeout: () => {},
    confirm: (message: string) => { asked.push(message); return answer; },
    fetch: signedIn(async (path: string) => Response.json({ text: path, location: "repository" }, { headers: { etag: '"fixture"' } })),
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

it("does not sign in on a superseded attempt whose own request failed", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const first = Promise.withResolvers<Response>();
  let calls = 0;
  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: async (path: string) => {
      if (path === "/api/activity") return Response.json({ error: "operator credential required" }, { status: 401 });
      return ++calls === 1 ? first.promise : Response.json({ error: "bad token" }, { status: 401 });
    },
    setTimeout: () => 0,
    clearTimeout: () => {},
  });
  await vi.waitFor(() => expect(dom.getById("sign-in").hidden).toBe(false));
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
    // its own fetch: firstVisit answers every sign-in itself, and this one must reach the page late
    fetch: async (path: string) => {
      if (path === "/api/session") return ++sessions === 1 ? first.promise : new Response(null, { status: 204 });
      return sessions ? Response.json([]) : Response.json({ error: "operator credential required" }, { status: 401 });
    },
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

it("removes the Metrics button and keeps the page free of innerHTML", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const html = operatorPage("fixture");
  expect(html).not.toContain('id="metrics"');
  expect(html).not.toContain('id="metric-output"');
  expect(html).not.toContain("/metrics");
  expect(html).not.toContain("innerHTML");
  expect(html).not.toContain("outerHTML");
  expect(html).not.toContain("insertAdjacentHTML");
  expect(html).not.toContain("document.write");
});

it("renders the pipeline graph, node inspector, containers, transcripts, and hostile output safely from fixtures", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const runningFixture = JSON.parse(await readFile(resolve("test/fixtures/review-details.json"), "utf8"));
  const finishedFixture = JSON.parse(await readFile(resolve("test/fixtures/review-details-finished.json"), "utf8"));
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const scheduled: Array<{ fn: () => Promise<void>; ms: number }> = [];

  const listRows = [
    {
      id: runningFixture.id,
      repo: runningFixture.repo,
      pr: runningFixture.pr,
      headSha: runningFixture.headSha,
      action: runningFixture.action,
      status: runningFixture.status,
      startedAt: runningFixture.startedAt,
      elapsedMs: runningFixture.elapsedMs,
      phases: runningFixture.phases,
      containers: ["leveret-09c23c96fbd1"],
      canCancel: runningFixture.canCancel,
      canRetry: runningFixture.canRetry,
      instance: runningFixture.instance,
    },
  ];

  // Inject an extra <script> payload into a transcript entry to verify both <img> and <script> stay inert
  const runningWithScript = structuredClone(runningFixture);
  runningWithScript.containers[0].output.entries.push({
    kind: "text",
    text: "<script>window.__pwned=1</script>",
    step: "lens-security",
  });

  let detailsPayload = runningWithScript;
  let detailsRequests = 0;

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/activity") return Response.json(listRows);
      if (path === `/api/reviews/${runningFixture.id}`) {
        detailsRequests++;
        return Response.json(detailsPayload);
      }
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: (fn: () => Promise<void>, ms: number) => {
      scheduled.push({ fn, ms });
      return scheduled.length;
    },
    clearTimeout: () => {},
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });

  // Open details from the running card
  const detailsBtn = dom.walk(dom.getById("active-runs")).find((n) => n.tag === "button" && n.textContent === "Details")!;
  detailsBtn.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Live · 2.5s"));
  expect(detailsRequests).toBe(1);

  // Verify stages render left-to-right in order
  const stageCols = dom.walk(dom.getById("pipeline-graph")).filter((n) => n.tag === "section" && n.dataset.stageId);
  expect(stageCols.map((c) => c.dataset.stageId)).toEqual([
    "prepare", "analysis", "select", "lenses", "identity", "grouping", "truth", "gate", "verify", "publish",
  ]);

  // Verify lens nodes, attached scout, and skipped lens reason
  const graphText = dom.getById("pipeline-graph").textContent;
  expect(graphText).toContain("security");
  expect(graphText).toContain("security scout");
  expect(graphText).toContain("the engines made no reports");

  // Click lens-security node -> opens panel with its container & transcript
  const securityNode = dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-security")!;
  securityNode.click();

  const panel = dom.getById("node-panel");
  expect(panel.hidden).toBe(false);
  expect(panel.textContent).toContain("leveret-0f9d2dbe5944");
  expect(panel.textContent).toContain("leveret-harness:4");
  expect(panel.textContent).toContain("Subagents: 2 started · 1 finished (1 active)");
  expect(panel.textContent).toContain("The expiry check in token.ts");
  expect(panel.textContent).toContain("<img src=x onerror=alert(1)>");
  expect(panel.textContent).toContain("<script>window.__pwned=1</script>");

  // Hostile transcript entries must never create img or script elements
  const panelNodes = dom.walk(panel);
  expect(panelNodes.some((n) => ["img", "script"].includes(n.tag))).toBe(false);
  expect(panelNodes.some((n) => n.className.includes("is-subagent"))).toBe(true);
  expect(panelNodes.some((n) => n.className.includes("is-error"))).toBe(true);

  // Polling scheduled at 2500ms while running
  const detailsPolls = scheduled.filter((t) => t.ms === 2500);
  expect(detailsPolls).toHaveLength(1);

  // Simulate user scrolled mid-way in transcript, then refresh transitions to finished fixture
  const transcriptEl = panel.querySelectorAll("[data-transcript-key]")[0]!;
  transcriptEl.scrollTop = 120;
  transcriptEl.scrollHeight = 600;
  transcriptEl.clientHeight = 200;

  detailsPayload = finishedFixture;
  scheduled.length = 0;
  detailsPolls[0]!.fn();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Final state"));

  // Selection kept across refresh, scroll position preserved, removed container indicated, polling stopped
  expect(panel.hidden).toBe(false);
  expect(panel.textContent).toContain("Container removed");
  const updatedTranscript = panel.querySelectorAll("[data-transcript-key]")[0]!;
  expect(updatedTranscript.scrollTop).toBe(120);
  expect(scheduled.filter((t) => t.ms === 2500)).toHaveLength(0);
  expect(dom.getById("details-poll-status").textContent).toBe("Final state");

  // Clicking a stage with no steps (identity) shows its counts and host note
  const identityBtn = dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "stage:identity")!;
  identityBtn.click();
  expect(panel.textContent).toContain("13 → 9");
  expect(panel.textContent).toContain("findings on the same code joined, by the host");
});

it("preserves keyboard focus in details view across 2.5s poll re-renders", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const runningFixture = JSON.parse(await readFile(resolve("test/fixtures/review-details.json"), "utf8"));
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const scheduled: Array<{ fn: () => Promise<void>; ms: number }> = [];

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/activity") return Response.json([{ ...runningFixture, containers: [] }]);
      if (path === `/api/reviews/${runningFixture.id}`) return Response.json(runningFixture);
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: (fn: () => Promise<void>, ms: number) => {
      scheduled.push({ fn, ms });
      return scheduled.length;
    },
    clearTimeout: () => {},
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  dom.walk(dom.getById("active-runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(scheduled.filter((t) => t.ms === 2500)).toHaveLength(1));

  // Open inspector so the close button is present too
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-security")!.click();

  const keysToTest = [
    "step:lens-security",
    "step:prewalk-security",
    "container:leveret-0f9d2dbe5944",
    "inspector:close",
  ];

  for (const key of keysToTest) {
    const before = dom.getById("details").querySelectorAll("[data-focus]").find((n) => n.dataset.focus === key)!;
    expect(before).toBeDefined();
    before.focus();
    expect(dom.document.activeElement).toBe(before);

    const polls = scheduled.filter((t) => t.ms === 2500);
    const expectedPolls = polls.length + 1;
    polls[polls.length - 1]!.fn();
    await vi.waitFor(() => expect(scheduled.filter((t) => t.ms === 2500)).toHaveLength(expectedPolls));

    const after = dom.document.activeElement;
    expect(after).not.toBeNull();
    expect(after).not.toBe(before);
    expect(after!.dataset.focus).toBe(key);
    expect(dom.getById("details").contains(after)).toBe(true);
  }
});

it("opens transcripts at the newest line and follows new lines only while at the bottom", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const runningFixture = JSON.parse(await readFile(resolve("test/fixtures/review-details.json"), "utf8"));
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const scheduled: Array<{ fn: () => Promise<void>; ms: number }> = [];
  let detailsPayload = structuredClone(runningFixture);

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/activity") return Response.json([{ ...runningFixture, containers: [] }]);
      if (path === `/api/reviews/${runningFixture.id}`) return Response.json(detailsPayload);
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: (fn: () => Promise<void>, ms: number) => {
      scheduled.push({ fn, ms });
      return scheduled.length;
    },
    clearTimeout: () => {},
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  dom.walk(dom.getById("active-runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(scheduled.filter((t) => t.ms === 2500)).toHaveLength(1));

  // First open: transcript starts at the bottom (newest line)
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-security")!.click();
  const tr1 = dom.getById("node-panel").querySelectorAll("[data-transcript-key]")[0]!;
  expect(tr1.scrollHeight).toBeGreaterThan(0);
  expect(tr1.scrollTop).toBe(tr1.scrollHeight);

  // User stays at bottom; poll arrives with a new line -> follows to new bottom
  tr1.clientHeight = 200;
  tr1.scrollTop = tr1.scrollHeight - tr1.clientHeight;
  detailsPayload = structuredClone(runningFixture);
  detailsPayload.containers[0].output.entries.push({ kind: "assistant", text: "Newest line", step: "lens-security" });
  scheduled.filter((t) => t.ms === 2500).pop()!.fn();
  await vi.waitFor(() => expect(scheduled.filter((t) => t.ms === 2500)).toHaveLength(2));

  const tr2 = dom.getById("node-panel").querySelectorAll("[data-transcript-key]")[0]!;
  expect(tr2.scrollHeight).toBeGreaterThan(tr1.scrollHeight);
  expect(tr2.scrollTop).toBe(tr2.scrollHeight);

  // User scrolls up; next poll preserves their scrollTop
  tr2.clientHeight = 200;
  tr2.scrollTop = 80;
  scheduled.filter((t) => t.ms === 2500).pop()!.fn();
  await vi.waitFor(() => expect(scheduled.filter((t) => t.ms === 2500)).toHaveLength(3));
  const tr3 = dom.getById("node-panel").querySelectorAll("[data-transcript-key]")[0]!;
  expect(tr3.scrollTop).toBe(80);
});

it("shows 'not reported' without inventing role or removed state for missing containers", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const details = {
    id: "44444444-4444-4444-8444-444444444444",
    repo: "acme/api",
    pr: 5,
    headSha: "1".repeat(40),
    action: "opened",
    status: "succeeded",
    startedAt: new Date(Date.now() - 60_000).toISOString(),
    elapsedMs: 10_000,
    phases: [],
    canCancel: false,
    canRetry: false,
    stages: [
      {
        id: "lenses",
        label: "Lenses",
        state: "done",
        steps: [
          {
            id: "lens-security",
            stage: "lenses",
            label: "security",
            state: "done",
            containers: ["leveret-missing-abc123"],
          },
        ],
      },
    ],
    containers: [],
  };

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/activity") return Response.json([{ ...details, containers: [] }]);
      if (path === `/api/reviews/${details.id}`) return Response.json(details);
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  dom.walk(dom.getById("runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Final state"));

  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-security")!.click();
  const panelText = dom.getById("node-panel").textContent;
  expect(panelText).toContain("leveret-missing-abc123");
  expect(panelText).toContain("not reported");
  expect(panelText).not.toContain("harness");
  expect(panelText).not.toContain("removed");
});

it("opens the #review/<id> hash only after sign-in and never skips sign-in", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const reviewId = "55555555-5555-4555-8555-555555555555";
  const fetched: string[] = [];
  const fakeWindow = {
    location: { hash: `#review/${reviewId}` },
    history: { replaceState: (_s: unknown, _t: string, url: string) => { fakeWindow.location.hash = url; } },
    addEventListener: () => {},
  };

  new Script(script).runInNewContext({
    document: dom.document,
    window: fakeWindow,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      fetched.push(path);
      if (path === "/api/activity") return Response.json([]);
      if (path === `/api/reviews/${reviewId}`) {
        return Response.json({
          id: reviewId,
          repo: "acme/api",
          pr: 88,
          headSha: "2".repeat(40),
          action: "opened",
          status: "succeeded",
          startedAt: new Date(Date.now() - 120_000).toISOString(),
          elapsedMs: 15_000,
          phases: [],
          canCancel: false,
          canRetry: false,
          stages: [],
          containers: [],
        });
      }
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });

  // Before sign-in, initial /api/activity 401 shows the sign-in form and hash must not fetch /api/reviews/<id>
  await vi.waitFor(() => expect(dom.getById("sign-in").hidden).toBe(false));
  expect(fetched).toEqual([]);

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Final state"));

  expect(fetched).toContain(`/api/reviews/${reviewId}`);
  expect(dom.getById("details").hidden).toBe(false);
  expect(dom.getById("dashboard").hidden).toBe(true);
  expect(dom.getById("details-title-group").textContent).toContain("acme/api #88");
});

it("renders skipped review reasons stripped of backticks as text only and never offers Retry on skipped reviews", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const skipped = {
    id: "66666666-6666-4666-8666-666666666666",
    repo: "acme/docs",
    pr: 31,
    headSha: "3".repeat(40),
    action: "opened",
    status: "skipped",
    reason: "only `README.md` changed <img src=x onerror=alert(1)>",
    startedAt: new Date(Date.now() - 180_000).toISOString(),
    elapsedMs: 2_000,
    phases: [],
    containers: [],
    canCancel: false,
    canRetry: true,
    instance: "8090",
    stages: [],
  };

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/activity") return Response.json([skipped]);
      if (path === `/api/reviews/${skipped.id}`) return Response.json(skipped);
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });

  // Recent table: shows reason without backticks, no injected elements, and no Retry button despite canRetry: true
  const recentNodes = dom.walk(dom.getById("runs"));
  expect(recentNodes.some((n) => n.tag === "img")).toBe(false);
  expect(dom.getById("runs").textContent).toContain("skipped");
  expect(dom.getById("runs").textContent).toContain("only README.md changed <img src=x onerror=alert(1)>");
  expect(dom.getById("runs").textContent).not.toContain("`");
  expect(recentNodes.some((n) => n.tag === "button" && n.textContent === "Retry")).toBe(false);

  // Details view: shows reason without backticks in header, no injected elements, and no Retry button
  recentNodes.find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Final state"));

  const titleGroup = dom.getById("details-title-group");
  expect(dom.walk(titleGroup).some((n) => n.tag === "img")).toBe(false);
  expect(titleGroup.textContent).toContain("skipped");
  expect(titleGroup.textContent).toContain("only README.md changed <img src=x onerror=alert(1)>");
  expect(titleGroup.textContent).not.toContain("`");
  expect(dom.walk(dom.getById("details-actions")).some((n) => n.tag === "button" && n.textContent === "Retry")).toBe(false);
});

it("formats future timestamps as 'in <unit>' rather than collapsing them to 'just now'", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const startedAt = new Date(Date.now() + 2 * 60_000).toISOString();
  const finishedAt = new Date(Date.now() + 8 * 60_000).toISOString();
  const details = {
    id: "77777777-7777-4777-8777-777777777777",
    repo: "acme/api",
    pr: 12,
    headSha: "4".repeat(40),
    action: "opened",
    status: "succeeded",
    startedAt,
    elapsedMs: 360_000,
    phases: [],
    containers: [],
    canCancel: false,
    canRetry: false,
    stages: [
      { id: "prepare", label: "Prepare", state: "done", startedAt, finishedAt, durationMs: 360_000, steps: [] },
    ],
  };

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/activity") return Response.json([details]);
      if (path === `/api/reviews/${details.id}`) return Response.json(details);
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  dom.walk(dom.getById("runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Final state"));

  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "stage:prepare")!.click();
  const times = dom.walk(dom.getById("node-panel")).filter((n) => n.tag === "time").map((n) => n.textContent);
  expect(times).toEqual(["in 2m", "in 8m"]);
});

it("signs in through a session cookie, sends the token only to POST /api/session, and handles sign-out and mid-use 401", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  expect(script).not.toMatch(/\blet\s+token\b/);

  const sent: Array<{ path: string; method: string; headers: Record<string, string> }> = [];
  const visit = (jar: { session: boolean; keeps?: boolean; failing?: string }) => {
    const dom = createFakeDom();
    const timers: Array<{ fn: () => Promise<void>; ms: number }> = [];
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
      setTimeout: (fn: () => Promise<void>, ms: number) => {
        timers.push({ fn, ms });
        return timers.length;
      },
      clearTimeout: () => {},
    });
    return { dom, timers };
  };
  const shown = (dom: ReturnType<typeof createFakeDom>) => ({
    signIn: !dom.getById("sign-in").hidden && !dom.getById("login-wrap").hidden,
    dashboard: !dom.getById("dashboard").hidden,
    signOut: !dom.getById("sign-out").hidden,
  });

  // Returning visit with an existing session cookie: signs in with no token and no form
  const { dom: returning } = visit({ session: true });
  await vi.waitFor(() => expect(shown(returning)).toEqual({ signIn: false, dashboard: true, signOut: true }));
  expect(sent[0]).toMatchObject({ path: "/api/activity", headers: { "x-leveret-session": "1" } });
  expect(sent[0]!.headers).not.toHaveProperty("authorization");

  // First visit: 401 shows the form; token goes only to POST /api/session and input is cleared
  sent.length = 0;
  const jar = { session: false };
  const { dom: fresh, timers } = visit(jar);
  await vi.waitFor(() => expect(shown(fresh)).toEqual({ signIn: true, dashboard: false, signOut: false }));
  fresh.getById("token").value = "operator-token";
  await fresh.listeners.get("login:submit")!({ preventDefault() {} });
  expect(sent.filter((r) => r.headers.authorization).map((r) => [r.method, r.path])).toEqual([["POST", "/api/session"]]);
  expect(sent.every((r) => r.headers["x-leveret-session"] === "1")).toBe(true);
  expect(fresh.getById("token").value).toBe("");
  expect(shown(fresh)).toEqual({ signIn: false, dashboard: true, signOut: true });
  expect(timers.length).toBeGreaterThan(0);

  // Failed sign-out stays signed in and reports the error
  Object.assign(jar, { failing: "DELETE /api/session" });
  await fresh.listeners.get("sign-out:click")!();
  expect(shown(fresh)).toEqual({ signIn: false, dashboard: true, signOut: true });
  expect(fresh.getById("activity-status").textContent).toBe("Sign-out failed: proxy unavailable");

  // Successful sign-out clears the session, discards unsaved learnings, and returns to the form
  Object.assign(jar, { failing: undefined });
  fresh.getById("learnings").value = "discarded on sign-out";
  await fresh.listeners.get("sign-out:click")!();
  expect(fresh.getById("learnings").value).toBe("");
  expect(sent.at(-1)).toMatchObject({ path: "/api/session", method: "DELETE", headers: { "x-leveret-session": "1" } });
  expect(jar.session).toBe(false);
  expect(shown(fresh)).toEqual({ signIn: true, dashboard: false, signOut: false });

  // Mid-use 401 returns to the form and stops polling; unsaved learnings stay for the next sign-in
  const ending = { session: true };
  const { dom: lapsed, timers: lapsedTimers } = visit(ending);
  await vi.waitFor(() => expect(shown(lapsed)).toEqual({ signIn: false, dashboard: true, signOut: true }));
  lapsed.getById("learnings").disabled = false;
  lapsed.getById("learnings").value = "unsaved edits";
  ending.session = false;
  const scheduledBefore = lapsedTimers.length;
  await lapsedTimers.at(-1)!.fn();
  expect(shown(lapsed)).toEqual({ signIn: true, dashboard: false, signOut: false });
  expect(lapsed.getById("learnings").value).toBe("unsaved edits");
  expect(lapsedTimers.length).toBe(scheduledBefore);
  expect(lapsed.getById("login-status").textContent).toContain("session ended");
  expect(lapsed.getById("login-status").textContent).toContain("unsaved learnings are still here");
  expect(lapsed.getById("login-status").dataset.tone).toBe("notice");
  expect(lapsed.document.activeElement).toBe(lapsed.getById("token"));

  // Clicking Sign out when the server session already lapsed (401) still discards confirmed unsaved learnings
  const { dom: stale401 } = (() => {
    const dom = createFakeDom();
    new Script(script).runInNewContext({
      document: dom.document,
      AbortSignal,
      confirm: () => true,
      fetch: async (path: string, options: RequestInit = {}) => {
        if (path === "/api/session" && options.method === "DELETE") {
          return Response.json({ error: "operator credential required" }, { status: 401 });
        }
        return Response.json([]);
      },
      setTimeout: () => 0,
      clearTimeout: () => {},
    });
    return { dom };
  })();
  await vi.waitFor(() => expect(shown(stale401)).toEqual({ signIn: false, dashboard: true, signOut: true }));
  stale401.getById("learnings").disabled = false;
  stale401.getById("learnings").value = "discard even on 401";
  await stale401.listeners.get("sign-out:click")!();
  expect(shown(stale401)).toEqual({ signIn: true, dashboard: false, signOut: false });
  expect(stale401.getById("learnings").value).toBe("");
});

it("distinguishes a rejected session cookie and a 503 outage at load from a missing session", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const visit = (fetch: (path: string, options?: RequestInit) => Promise<Response>) => {
    const dom = createFakeDom();
    const timers: Array<() => Promise<void>> = [];
    new Script(script).runInNewContext({
      document: dom.document,
      AbortSignal,
      confirm: () => true,
      fetch,
      setTimeout: (fn: () => Promise<void>) => { timers.push(fn); return timers.length; },
      clearTimeout: () => {},
    });
    return { dom, timers };
  };

  // Cookie rejected by browser after POST /api/session 204
  const { dom: refused } = visit(async (path) =>
    path === "/api/session"
      ? new Response(null, { status: 204 })
      : Response.json({ error: "operator credential required" }, { status: 401 }),
  );
  await vi.waitFor(() => expect(refused.getById("sign-in").hidden).toBe(false));
  refused.getById("token").value = "operator-token";
  await refused.listeners.get("login:submit")!({ preventDefault() {} });
  expect(refused.getById("sign-in").hidden).toBe(false);
  expect(refused.getById("login-status").textContent).toBe(
    "This browser did not keep the session cookie. Open the dashboard over HTTPS or at http://127.0.0.1.",
  );
  expect(refused.getById("login-status").dataset.tone).toBeUndefined();

  // Wrong token translates generic 401 into a clear operator error and disables submit while in flight
  const gate = Promise.withResolvers<Response>();
  const { dom: wrongToken } = visit(async (path, options) =>
    path === "/api/session" && options?.method === "POST"
      ? gate.promise
      : Response.json({ error: "operator credential required" }, { status: 401 }),
  );
  await vi.waitFor(() => expect(wrongToken.getById("sign-in").hidden).toBe(false));
  wrongToken.getById("token").value = "wrong-token";
  // submitting moves focus off the field
  wrongToken.getById("login-submit").focus();
  const pendingLogin = wrongToken.listeners.get("login:submit")!({ preventDefault() {} });
  expect(wrongToken.getById("login-submit").disabled).toBe(true);
  expect(wrongToken.getById("login-submit").textContent).toBe("Signing in…");
  gate.resolve(Response.json({ error: "operator credential required" }, { status: 401 }));
  await pendingLogin;
  expect(wrongToken.getById("login-submit").disabled).toBe(false);
  expect(wrongToken.getById("login-submit").textContent).toBe("Sign in");
  expect(wrongToken.getById("login-status").textContent).toBe("Invalid dashboard token.");
  expect(wrongToken.document.activeElement).toBe(wrongToken.getById("token"));
  expect(wrongToken.getById("login-status").dataset.tone).toBeUndefined();

  // a sign-in that opens a session, then finds the instances down: the dashboard shows the outage
  let opened = false;
  const { dom: downAfter } = visit(async (path, options) => {
    if (path === "/api/session" && options?.method === "POST") { opened = true; return new Response(null, { status: 204 }); }
    return opened
      ? Response.json({ error: "instances unavailable" }, { status: 503 })
      : Response.json({ error: "operator credential required" }, { status: 401 });
  });
  await vi.waitFor(() => expect(downAfter.getById("sign-in").hidden).toBe(false));
  downAfter.getById("token").value = "operator-token";
  await downAfter.listeners.get("login:submit")!({ preventDefault() {} });
  expect(downAfter.getById("activity-status").textContent).toBe("instances unavailable");
  expect(downAfter.getById("dashboard").hidden).toBe(false);

  // Non-401 error on initial load shows dashboard error state and keeps polling
  const { dom: down, timers: downTimers } = visit(async () =>
    Response.json({ error: "instances unavailable" }, { status: 503 }),
  );
  await vi.waitFor(() => expect(down.getById("activity-status").textContent).toBe("instances unavailable"));
  expect(down.getById("sign-in").hidden).toBe(true);
  expect(down.getById("dashboard").hidden).toBe(false);
  expect(downTimers.length).toBeGreaterThan(0);
});

it("renders restored history rows with their instance and never offers Retry", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const startedAt = new Date(Date.now() - 45 * 60_000).toISOString();
  const rows = [
    {
      id: "88888888-8888-4888-8888-888888888888",
      repo: "acme/history",
      pr: 210,
      headSha: "deadbeef1234567890abcdef1234567890abcdef",
      action: "opened",
      status: "failed",
      startedAt,
      elapsedMs: 120_000,
      phases: [],
      containers: [],
      canCancel: false,
      canRetry: false,
      restored: true,
      instance: "8090",
    },
    {
      id: "99999999-9999-4999-8999-999999999999",
      repo: "acme/history",
      pr: 211,
      headSha: "beefdead1234567890abcdef1234567890abcdef",
      action: "synchronize",
      status: "failed",
      startedAt,
      elapsedMs: 90_000,
      phases: [],
      containers: [],
      canCancel: false,
      canRetry: true,
      restored: true,
      instance: "8091",
    },
  ];

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: async () => Response.json(rows),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });

  await vi.waitFor(() => expect(dom.getById("runs").children).toHaveLength(2));
  const recentRows = dom.getById("runs").children;
  expect(recentRows[0]!.textContent).toContain("blue :8090");
  expect(recentRows[0]!.textContent).toContain("restored");
  expect(recentRows[1]!.textContent).toContain("green :8091");
  expect(recentRows[1]!.textContent).toContain("restored");
  expect(dom.walk(dom.getById("runs")).some((n) => n.tag === "button" && n.textContent === "Retry")).toBe(false);
});

it("filters shared container transcripts by selected step and shows all entries when inspecting the container", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const details = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    repo: "acme/api",
    pr: 55,
    headSha: "5".repeat(40),
    action: "opened",
    status: "running",
    startedAt: new Date(Date.now() - 120_000).toISOString(),
    elapsedMs: 120_000,
    phases: ["lens-security", "lens-contracts"],
    canCancel: true,
    canRetry: false,
    instance: "8090",
    stages: [
      {
        id: "lenses",
        label: "Lenses",
        state: "running",
        steps: [
          { id: "lens-security", stage: "lenses", label: "security", state: "running", containers: ["leveret-shared-1"] },
          { id: "lens-contracts", stage: "lenses", label: "contracts", state: "done", containers: ["leveret-shared-1"] },
          { id: "lens-tests", stage: "lenses", label: "tests", state: "running", containers: ["leveret-shared-1"] },
        ],
      },
    ],
    containers: [
      {
        name: "leveret-shared-1",
        role: "harness",
        harness: "claude",
        state: "running",
        startedAt: new Date(Date.now() - 110_000).toISOString(),
        output: {
          format: "claude",
          entries: [
            { kind: "assistant", text: "Security step checking JWT validation", step: "lens-security" },
            { kind: "tool", text: "Read(src/api/contracts.ts)", step: "lens-contracts" },
            { kind: "assistant", text: "Contracts step verified schema", step: "lens-contracts" },
          ],
        },
      },
    ],
  };

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: async (path: string) => {
      if (path === "/api/activity") return Response.json([{ ...details, containers: [] }]);
      if (path === `/api/reviews/${details.id}`) return Response.json(details);
      return Response.json({ error: "not found" }, { status: 404 });
    },
    setTimeout: () => 0,
    clearTimeout: () => {},
  });

  await vi.waitFor(() => expect(dom.getById("active-runs").children).toHaveLength(1));
  dom.walk(dom.getById("active-runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Live · 2.5s"));

  // Selecting lens-security shows only lens-security entries
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-security")!.click();
  const panel = dom.getById("node-panel");
  expect(panel.textContent).toContain("Security step checking JWT validation");
  expect(panel.textContent).not.toContain("Contracts step verified schema");
  expect(panel.textContent).not.toContain("Read(src/api/contracts.ts)");

  // Selecting lens-contracts shows only lens-contracts entries
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-contracts")!.click();
  expect(panel.textContent).toContain("Contracts step verified schema");
  expect(panel.textContent).toContain("Read(src/api/contracts.ts)");
  expect(panel.textContent).not.toContain("Security step checking JWT validation");

  // Selecting lens-tests (no matching entries in shared container) shows empty-step notice and no other step's entries
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-tests")!.click();
  expect(panel.textContent).toContain("No output for this step");
  expect(panel.textContent).not.toContain("Security step checking JWT validation");
  expect(panel.textContent).not.toContain("Contracts step verified schema");

  // Selecting the container directly shows all entries with their step tags
  dom.walk(dom.getById("details-containers")).find((n) => n.tag === "button" && n.dataset.nodeId === "container:leveret-shared-1")!.click();
  expect(panel.textContent).toContain("Security step checking JWT validation");
  expect(panel.textContent).toContain("Contracts step verified schema");
  expect(panel.textContent).toContain("lens-security");
  expect(panel.textContent).toContain("lens-contracts");
});

it("shows startedAt and finishedAt times on removed containers", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const startedAt = new Date(Date.now() - 10 * 60_000).toISOString();
  const finishedAt = new Date(Date.now() - 4 * 60_000).toISOString();
  const details = {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    repo: "acme/api",
    pr: 77,
    headSha: "6".repeat(40),
    action: "opened",
    status: "succeeded",
    startedAt,
    elapsedMs: 360_000,
    phases: [],
    canCancel: false,
    canRetry: false,
    stages: [
      {
        id: "lenses",
        label: "Lenses",
        state: "done",
        steps: [{ id: "lens-security", stage: "lenses", label: "security", state: "done", containers: ["leveret-gone-1"] }],
      },
    ],
    containers: [
      {
        name: "leveret-gone-1",
        role: "harness",
        harness: "claude",
        state: "removed",
        startedAt,
        finishedAt,
        output: { format: "claude", entries: [{ kind: "status", text: "turn ended: success", step: "lens-security" }] },
      },
    ],
  };

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: async (path: string) => {
      if (path === "/api/activity") return Response.json([{ ...details, containers: [] }]);
      if (path === `/api/reviews/${details.id}`) return Response.json(details);
      return Response.json({ error: "not found" }, { status: 404 });
    },
    setTimeout: () => 0,
    clearTimeout: () => {},
  });

  await vi.waitFor(() => expect(dom.getById("runs").children).toHaveLength(1));
  dom.walk(dom.getById("runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Final state"));

  dom.walk(dom.getById("details-containers")).find((n) => n.tag === "button" && n.dataset.nodeId === "container:leveret-gone-1")!.click();
  const panel = dom.getById("node-panel");
  expect(panel.textContent).toContain("removed");
  expect(panel.textContent).toContain("started 10m ago");
  expect(panel.textContent).toContain("finished 4m ago");
  const times = dom.walk(panel).filter((n) => n.tag === "time");
  expect(times.map((t) => t.attrs.datetime)).toEqual([startedAt, finishedAt]);
});

/** Timers the page can cancel, unlike the no-op stubs: what is still pending is what would fire. */
function timerTable() {
  let next = 0;
  const live = new Map<number, { fn: () => unknown; ms: number }>();
  return {
    setTimeout: (fn: () => unknown, ms: number) => { live.set(++next, { fn, ms }); return next; },
    clearTimeout: (id: number) => { live.delete(id); },
    pending: (ms: number) => [...live.values()].filter((timer) => timer.ms === ms).length,
    take: (ms: number) => {
      const [id, timer] = [...live.entries()].find(([, item]) => item.ms === ms)!;
      live.delete(id);
      return timer.fn;
    },
  };
}

it("keeps one details poll at a time and stops it when the view, the review or the session ends", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const running = JSON.parse(await readFile(resolve("test/fixtures/review-details.json"), "utf8"));
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const timers = timerTable();
  let details = 0;
  let gate: PromiseWithResolvers<Response> | undefined;
  let refuse = 0;
  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    confirm: () => true,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/activity") return Response.json([{ ...running, containers: [] }]);
      if (path === "/api/session") return new Response(null, { status: 204 });
      if (path.endsWith("/cancel")) return new Response(null, { status: 202 });
      if (path === `/api/reviews/${running.id}`) {
        details++;
        if (refuse) return Response.json({ error: "invalid review ID" }, { status: refuse });
        return gate ? gate.promise : Response.json(running);
      }
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  });
  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  const open = async () => {
    const before = details;
    dom.walk(dom.getById("active-runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
    await vi.waitFor(() => expect(details).toBe(before + 1));
    // let the load settle
    await new Promise((settle) => setImmediate(settle));
  };
  await open();
  expect(timers.pending(2500)).toBe(1);

  // Cancel reloads the details at once: the earlier poll gives way, it does not run alongside
  await dom.walk(dom.getById("details-actions")).find((n) => n.tag === "button" && n.textContent === "Cancel")!.click();
  await vi.waitFor(() => expect(details).toBe(2));
  await new Promise((settle) => setImmediate(settle));
  expect(timers.pending(2500)).toBe(1);

  // a poll still out when Cancel reloads answers late: its older state is not drawn
  gate = Promise.withResolvers<Response>();
  timers.take(2500)();
  const older = gate;
  gate = undefined;
  await dom.walk(dom.getById("details-actions")).find((n) => n.tag === "button" && n.textContent === "Cancel")!.click();
  await vi.waitFor(() => expect(details).toBe(4));
  await new Promise((settle) => setImmediate(settle));
  const fresh = dom.getById("details-title-group").textContent;
  older.resolve(Response.json({ ...running, status: "failed", instance: "green" }));
  // the timer callback hands back nothing to await: let the late answer run through
  for (let turn = 0; turn < 5; turn++) await new Promise((settle) => setImmediate(settle));
  expect(dom.getById("details-title-group").textContent).toBe(fresh);
  expect(timers.pending(2500)).toBe(1);

  // Back stops it
  dom.listeners.get("back-to-list:click")!();
  expect(timers.pending(2500)).toBe(0);

  // a response that lands after Back renders nothing and schedules nothing
  gate = Promise.withResolvers<Response>();
  const opening = open();
  dom.listeners.get("back-to-list:click")!();
  gate.resolve(Response.json(running));
  await opening;
  gate = undefined;
  expect(timers.pending(2500)).toBe(0);
  expect(dom.getById("details").hidden).toBe(true);

  // an ID the server refuses stops polling instead of retrying it forever
  refuse = 400;
  await open();
  expect(dom.getById("details-poll-status").textContent).toBe("Stopped (400)");
  expect(timers.pending(2500)).toBe(0);
  refuse = 0;

  // signing out stops it, and nothing of the session stays rendered
  await open();
  expect(timers.pending(2500)).toBe(1);
  await dom.listeners.get("sign-out:click")!();
  expect(timers.pending(2500)).toBe(0);
  expect(timers.pending(3000)).toBe(0);
  expect(dom.walk(dom.getById("active-runs")).filter((n) => n.tag === "button")).toHaveLength(0);
  expect(dom.walk(dom.getById("pipeline-graph"))).toHaveLength(1);
});

it("tells a failed update of a final review apart from a retry, and schedules nothing", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const finished = JSON.parse(await readFile(resolve("test/fixtures/review-details-finished.json"), "utf8"));
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const timers = timerTable();
  let down = false;
  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    confirm: () => true,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/activity") return Response.json([{ ...finished, containers: [] }]);
      if (path.endsWith("/retry")) return new Response(null, { status: 202 });
      if (path === `/api/reviews/${finished.id}`) {
        return down ? Response.json({ error: "instances unavailable" }, { status: 503 }) : Response.json(finished);
      }
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  });
  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  dom.walk(dom.getById("runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Final state"));
  expect(timers.pending(2500)).toBe(0);

  down = true;
  await dom.walk(dom.getById("details-actions")).find((n) => n.tag === "button" && n.textContent === "Retry")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Update failed"));
  expect(timers.pending(2500)).toBe(0);
});

it("does not re-arm an earlier session's poll, and holds a sign-in until a sign-out settles", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const timers = timerTable();
  let slow: PromiseWithResolvers<Response> | undefined;
  let leaving: PromiseWithResolvers<Response> | undefined;
  const posts: string[] = [];
  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    confirm: () => true,
    fetch: async (path: string, options?: RequestInit) => {
      if (path === "/api/session" && options?.method === "DELETE") return leaving ? leaving.promise : new Response(null, { status: 204 });
      if (path === "/api/session") { posts.push(path); return new Response(null, { status: 204 }); }
      // the first visit finds no session
      if (!posts.length) return Response.json({ error: "operator credential required" }, { status: 401 });
      return slow ? slow.promise : Response.json([]);
    },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  });
  const signIn = () => {
    dom.getById("token").value = "operator-token";
    return dom.listeners.get("login:submit")!({ preventDefault() {} });
  };
  await signIn();
  expect(posts).toHaveLength(1);
  expect(timers.pending(3000)).toBe(1);

  // a poll is out when the operator signs out and in again; it answers late
  slow = Promise.withResolvers<Response>();
  const late = timers.take(3000)();
  const pending = slow;
  slow = undefined;
  await dom.listeners.get("sign-out:click")!();
  await signIn();
  pending.resolve(Response.json([]));
  await late;
  expect(timers.pending(3000)).toBe(1);

  // one that the earlier session's end refused answers late too: the new session shows no error
  slow = Promise.withResolvers<Response>();
  const refusedLate = timers.take(3000)();
  const refused = slow;
  slow = undefined;
  await dom.listeners.get("sign-out:click")!();
  await signIn();
  refused.resolve(Response.json({ error: "operator credential required" }, { status: 401 }));
  await refusedLate;
  expect(dom.getById("activity-status").textContent).toBe("");
  expect(dom.getById("sync-text").textContent).not.toContain("operator credential required");
  expect(timers.pending(3000)).toBe(1);

  // a sign-in while the sign-out is still out would lose its cookie to it: it waits
  leaving = Promise.withResolvers<Response>();
  const out = dom.listeners.get("sign-out:click")!();
  const before = posts.length;
  await signIn();
  expect(posts).toHaveLength(before);
  expect(dom.getById("login-status").textContent).toContain("Signing out");
  leaving.resolve(new Response(null, { status: 204 }));
  await out;
  await signIn();
  expect(posts).toHaveLength(before + 1);
});

it("returns focus to the node that opened the inspector, ignores a hash that is no review ID, and marks a failed exit", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const running = JSON.parse(await readFile(resolve("test/fixtures/review-details.json"), "utf8"));
  running.containers[0] = { ...running.containers[0], state: "exited", exitCode: 1 };
  running.containers[4] = { ...running.containers[4], state: "dead" };
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const fetched: string[] = [];
  const location = { hash: "#review/%2e%2e" };
  const windowListeners = new Map<string, () => void>();
  let selection: { isCollapsed: boolean; anchorNode: unknown } | null = null;
  new Script(script).runInNewContext({
    document: dom.document,
    window: { location, history: { replaceState: () => {} }, addEventListener: (type: string, fn: () => void) => windowListeners.set(type, fn) },
    getSelection: () => selection,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      fetched.push(path);
      if (path === "/api/activity") return Response.json([{ ...running, containers: [] }]);
      if (path === "/api/session") return new Response(null, { status: 204 });
      return Response.json(running);
    }),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });
  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  expect(fetched.filter((path) => path.startsWith("/api/reviews/"))).toEqual([]);

  dom.walk(dom.getById("active-runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.walk(dom.getById("details-containers")).some((n) => n.dataset.nodeId === "container:leveret-0f9d2dbe5944")).toBe(true));
  // the details view takes focus when it opens
  expect(dom.document.activeElement).toBe(dom.getById("details"));
  const pill = dom.walk(dom.getById("details-containers")).find((n) => n.dataset.nodeId === "container:leveret-0f9d2dbe5944")!;
  expect(dom.walk(pill).some((n) => n.dataset.state === "failed")).toBe(true);
  const deadPill = dom.walk(dom.getById("details-containers")).find((n) => n.dataset.nodeId === "container:leveret-5e1ec7000001")!;
  expect(dom.walk(deadPill).some((n) => n.dataset.state === "failed")).toBe(true);

  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-security")!.click();

  // text selected in the panel survives a poll that redraws the same node
  const panel = dom.getById("node-panel");
  const kept = panel.children[0];
  selection = { isCollapsed: false, anchorNode: kept };
  const reloads = fetched.length;
  dom.walk(dom.getById("details-actions")).find((n) => n.tag === "button" && n.textContent === "Cancel")!.click();
  await vi.waitFor(() => expect(fetched.filter((path) => path.startsWith("/api/reviews/")).length).toBeGreaterThan(1));
  await new Promise((settle) => setImmediate(settle));
  expect(fetched.length).toBeGreaterThan(reloads);
  expect(panel.children[0]).toBe(kept);
  selection = null;

  dom.walk(dom.getById("node-panel")).find((n) => n.dataset.focus === "inspector:close")!.click();
  expect(dom.getById("node-panel").hidden).toBe(true);
  expect(dom.document.activeElement?.dataset.nodeId).toBe("step:lens-security");

  // a panel opened from a container pill hands focus back to that pill
  pill.click();
  dom.walk(dom.getById("node-panel")).find((n) => n.dataset.focus === "inspector:close")!.click();
  expect(dom.document.activeElement?.dataset.nodeId).toBe("container:leveret-0f9d2dbe5944");

  // Back returns focus to the row's Details button
  dom.listeners.get("back-to-list:click")!();
  expect(dom.document.activeElement?.dataset.focus).toBe(running.id + ":details");

  // a pasted review ID opens that review
  const opens = fetched.filter((path) => path.startsWith("/api/reviews/")).length;
  location.hash = "#review/" + running.id;
  windowListeners.get("hashchange")!();
  await vi.waitFor(() => expect(fetched.filter((path) => path.startsWith("/api/reviews/")).length).toBe(opens + 1));
  await vi.waitFor(() => expect(dom.getById("details").hidden).toBe(false));
});

it("exports a light/dark favicon SVG and links /favicon.svg in the page head", async () => {
  const { faviconSvg, operatorPage } = await import("../src/dashboard/operator-ui.js");
  const html = operatorPage("fixture");
  expect(html).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg">');
  expect(faviconSvg).toContain("<svg");
  expect(faviconSvg).toContain("prefers-color-scheme: dark");
  expect(faviconSvg).toContain("#ff6b68");
  expect(faviconSvg).toContain("#a7ec21");
});

it("renders routes on graph nodes, inspector, and container headers including effort shifts and default model", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const running = structuredClone(JSON.parse(await readFile(resolve("test/fixtures/review-details.json"), "utf8")));
  // Verify model-unset fallback ("default model") on a step without a model field
  running.stages[2].steps[0].route = { harness: "claude", effort: "medium" };
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/activity") return Response.json([{ ...running, containers: [] }]);
      if (path === `/api/reviews/${running.id}`) return Response.json(running);
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });
  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  dom.walk(dom.getById("active-runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Live · 2.5s"));

  const graphText = dom.getById("pipeline-graph").textContent;
  expect(graphText).toContain("claude · default model · medium");
  expect(graphText).toContain("claude · claude-opus-5-5 · high");
  expect(graphText).toContain("claude · claude-sonnet-5-5 · medium");
  expect(graphText).toContain("codex · gpt-5.5-codex · xhigh → high");

  // Click lens-tests -> inspector facts and container header both show the effort shift
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-tests")!.click();
  const panelText = dom.getById("node-panel").textContent;
  expect(panelText).toContain("Route");
  expect(panelText).toContain("codex · gpt-5.5-codex · xhigh → high");
});

it("expands truncated entries on demand, caches per ref across polls, pretty-prints JSON and tool JSON args, and explains 404s", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const running = JSON.parse(await readFile(resolve("test/fixtures/review-details.json"), "utf8"));
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const timers = timerTable();
  const fetched: string[] = [];

  const fullToolText = 'mcp__leveret__leveret_submit_phase({"candidates":[{"id":"C1","file":"src/auth/refresh.ts","line":88}]})';
  // a number past double precision: JSON.parse would change it, so the text stays as written
  const fullAssistantText = '{\n  "id": 9007199254740993,\n  "name": "x"\n}';
  let missingRef = false;

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      fetched.push(path);
      if (path === "/api/activity") return Response.json([{ ...running, containers: [] }]);
      if (path === `/api/reviews/${running.id}`) return Response.json(running);
      if (path === `/api/reviews/${running.id}/entries/leveret-0f9d2dbe5944/${encodeURIComponent("52011.a3e9b0c4d7f21865.0")}`) {
        return Response.json({ text: fullToolText });
      }
      if (path === `/api/reviews/${running.id}/entries/leveret-0f9d2dbe5944/${encodeURIComponent("40960.5f1c0a9e3b7d2c48.0")}`) {
        return missingRef
          ? Response.json({ error: "not found" }, { status: 404 })
          : Response.json({ text: fullAssistantText });
      }
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  dom.walk(dom.getById("active-runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Live · 2.5s"));

  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-security")!.click();

  // Entries are never preloaded before clicking Expand, and existing inline JSON is already pretty-printed
  expect(fetched.filter((p) => p.includes("/entries/"))).toEqual([]);
  expect(dom.getById("node-panel").textContent).toContain('"accepted": "phase result"');

  // Click Expand on the tool call entry -> fetches encoded URL and pretty-prints its JSON argument
  const toolExpandBtn = dom.walk(dom.getById("node-panel")).find((n) => n.tag === "button" && n.dataset.expandRef === "52011.a3e9b0c4d7f21865.0")!;
  toolExpandBtn.click();
  await vi.waitFor(() => expect(dom.getById("node-panel").textContent).toContain('"file": "src/auth/refresh.ts"'));
  expect(fetched).toContain(`/api/reviews/${running.id}/entries/leveret-0f9d2dbe5944/52011.a3e9b0c4d7f21865.0`);
  expect(dom.getById("node-panel").textContent).toContain('mcp__leveret__leveret_submit_phase({\n  "candidates"');

  // Survives a 2.5s poll without collapsing or re-fetching
  const entryFetchesBeforePoll = fetched.filter((p) => p.includes("/entries/")).length;
  await timers.take(2500)();
  await vi.waitFor(() => expect(timers.pending(2500)).toBe(1));
  expect(dom.getById("node-panel").textContent).toContain('"file": "src/auth/refresh.ts"');
  expect(fetched.filter((p) => p.includes("/entries/")).length).toBe(entryFetchesBeforePoll);

  // Collapse and re-expand reads the entry again: a streamed one can have grown
  dom.walk(dom.getById("node-panel")).find((n) => n.tag === "button" && n.dataset.expandRef === "52011.a3e9b0c4d7f21865.0")!.click();
  expect(dom.getById("node-panel").textContent).not.toContain('"line": 88');
  dom.walk(dom.getById("node-panel")).find((n) => n.tag === "button" && n.dataset.expandRef === "52011.a3e9b0c4d7f21865.0")!.click();
  await vi.waitFor(() => expect(dom.getById("node-panel").textContent).toContain('"line": 88'));
  expect(fetched.filter((p) => p.includes("/entries/")).length).toBe(entryFetchesBeforePoll + 1);

  // JSON that would not read back as written is shown as it came
  const assistantExpand = () => dom.walk(dom.getById("node-panel")).find((n) => n.tag === "button" && n.dataset.expandRef === "40960.5f1c0a9e3b7d2c48.0")!;
  assistantExpand().click();
  await vi.waitFor(() => expect(dom.getById("node-panel").textContent).toContain("9007199254740993"));
  assistantExpand().click();

  // 404 explains the output moved/rotated and suggests reloading
  missingRef = true;
  assistantExpand().click();
  await vi.waitFor(() => expect(dom.getById("node-panel").textContent).toContain("Reload"));
});

it("says a running step's attempt has not submitted yet, and reads the sessions again once the review finished", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const running = JSON.parse(await readFile(resolve("test/fixtures/review-details.json"), "utf8"));
  const finished = JSON.parse(await readFile(resolve("test/fixtures/review-details-finished.json"), "utf8"));
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const timers = timerTable();
  let details = running;
  const record = { step: "lens-tests", attempt: 1, container: "leveret-09c23c96fbd1", route: { harness: "codex" }, startedAt: "2026-12-11T09:02:44.000Z", prompt: "p", files: [], schema: {} };
  running.stages.find((stage: { id: string }) => stage.id === "lenses").steps.find((step: { id: string }) => step.id === "lens-tests").state = "running";
  let session: object = record;
  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/activity") return Response.json([{ ...running, containers: [] }]);
      if (path === `/api/reviews/${running.id}`) return Response.json(details);
      if (path === `/api/reviews/${running.id}/sessions/lens-tests`) return Response.json({ sessions: [session] });
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
  });
  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  dom.walk(dom.getById("active-runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Live · 2.5s"));
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-tests")!.click();
  dom.walk(dom.getById("node-panel")).find((n) => n.tag === "button" && n.dataset.sectionToggle === "output:lens-tests")!.click();
  await vi.waitFor(() => expect(dom.getById("node-panel").textContent).toContain("No result submitted yet."));
  // the step ends while live; then the review ends with the step's state and count unchanged, and the history's copy differs
  const done = structuredClone(running);
  done.stages.find((stage: { id: string }) => stage.id === "lenses").steps.find((step: { id: string }) => step.id === "lens-tests").state = "done";
  details = done;
  await timers.take(2500)();
  await vi.waitFor(() => expect(dom.getById("node-panel").textContent).toContain("No result submitted for this attempt."));
  details = { ...finished, id: running.id };
  session = { ...record, result: { candidates: [], report: "nothing found" } };
  await timers.take(2500)();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Final state"));
  await vi.waitFor(() => expect(dom.getById("node-panel").textContent).toContain("nothing found"));
});

it("lazily fetches session inputs on open and renders Leveret-native views for every structured output shape with Raw JSON toggle", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const finished = structuredClone(JSON.parse(await readFile(resolve("test/fixtures/review-details-finished.json"), "utf8")));
  const sessionsFixture = JSON.parse(await readFile(resolve("test/fixtures/review-sessions.json"), "utf8"));

  // Add a suggest step and a verify step so every native output shape and the JSON fallback are exercised
  finished.stages.push({
    id: "suggest",
    label: "Suggested fixes",
    state: "done",
    steps: [{
      id: "suggest-1",
      stage: "suggest",
      label: "fixes 1",
      state: "done",
      route: { harness: "codex", model: "gpt-5.5-codex", effort: "xhigh", effectiveEffort: "high" },
      sessions: 1,
    }],
  });
  const verifyStage = finished.stages.find((s: { id: string }) => s.id === "verify")!;
  verifyStage.state = "done";
  verifyStage.steps = [{ id: "verify", stage: "verify", label: "verify", state: "done", sessions: 1 }];

  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();
  const fetched: string[] = [];

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      fetched.push(path);
      if (path === "/api/activity") return Response.json([{ ...finished, containers: [] }]);
      if (path === `/api/reviews/${finished.id}`) return Response.json(finished);
      const sessMatch = /^\/api\/reviews\/[^/]+\/sessions\/([^/]+)$/.exec(path);
      if (sessMatch) {
        const stepId = decodeURIComponent(sessMatch[1]!);
        if (stepId === "verify") {
          return Response.json({
            sessions: [{
              step: "verify",
              attempt: 1,
              container: "leveret-v1",
              route: { harness: "claude", model: "claude-opus-5-5" },
              startedAt: "2026-12-11T09:17:00.000Z",
              prompt: "# Verify",
              files: [],
              schema: { type: "object" },
              result: { verified: true, checked: 2 },
            }],
          });
        }
        const entry = sessionsFixture.finished[stepId];
        if (entry) return Response.json(entry);
        return Response.json({ error: "not found" }, { status: 404 });
      }
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  dom.walk(dom.getById("runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Final state"));

  // 1. select step: Inputs stays collapsed and is NOT fetched until opened
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:select")!.click();
  expect(fetched.filter((p) => p.includes("/sessions/"))).toEqual([]);
  const panel = dom.getById("node-panel");
  const inputsBtn = dom.walk(panel).find((n) => n.tag === "button" && n.dataset.sectionToggle === "inputs:select")!;
  expect(inputsBtn.attrs["aria-expanded"]).toBe("false");

  inputsBtn.click();
  await vi.waitFor(() => expect(panel.textContent).toContain("# Lens selection"));
  expect(fetched).toContain(`/api/reviews/${finished.id}/sessions/select`);
  // Prompt, placed files (including empty directory label), schema
  expect(panel.textContent).toContain("~/.claude/CLAUDE.md");
  expect(panel.textContent).toContain("~/.claude/rules/");
  expect(panel.textContent).toContain("empty directory");
  expect(panel.textContent).toContain('"decision"');
  // Native selection view lists chosen/skipped with reasons
  expect(panel.textContent).toContain("3 chosen");
  expect(panel.textContent).toContain("3 skipped");
  expect(panel.textContent).toContain("new exported function signatures");
  expect(panel.textContent).toContain("no deleted or moved code");

  // Toggle to Raw JSON and back to Formatted
  const rawBtn = dom.walk(panel).find((n) => n.tag === "button" && n.dataset.rawToggle === "select:1")!;
  rawBtn.click();
  expect(panel.textContent).toContain('"decision": "run"');
  dom.walk(panel).find((n) => n.tag === "button" && n.dataset.rawToggle === "select:1")!.click();
  expect(panel.textContent).toContain("3 chosen");

  // 2. prewalk-security -> markdown text
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:prewalk-security")!.click();
  dom.walk(panel).find((n) => n.tag === "button" && n.dataset.sectionToggle === "output:prewalk-security")!.click();
  await vi.waitFor(() => expect(panel.textContent).toContain("Pre-walk by a quick scout."));

  // 3. lens-security -> candidate cards + report + not_checked
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-security")!.click();
  dom.walk(panel).find((n) => n.tag === "button" && n.dataset.sectionToggle === "output:lens-security")!.click();
  await vi.waitFor(() => expect(panel.textContent).toContain("src/auth/refresh.ts:88"));
  expect(panel.textContent).toContain("An expired refresh token is accepted");
  expect(panel.textContent).toContain("Check whether the store serializes writes.");
  expect(panel.textContent).toContain("docs/auth.md");
  expect(panel.textContent).toContain("## Inventory");

  // 4. merge -> groups
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:merge")!.click();
  dom.walk(panel).find((n) => n.tag === "button" && n.dataset.sectionToggle === "inputs:merge")!.click();
  await vi.waitFor(() => expect(panel.textContent).toContain("4 groups"));
  expect(panel.textContent).toContain("~/.codex/AGENTS.md");
  expect(panel.textContent).toContain("empty");
  expect(panel.textContent).toContain("#1");
  expect(panel.textContent).toContain("#6");

  // 5. probe-C1-C6 -> verdict table
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:probe-C1-C6")!.click();
  dom.walk(panel).find((n) => n.tag === "button" && n.dataset.sectionToggle === "output:probe-C1-C6")!.click();
  await vi.waitFor(() => expect(panel.textContent).toContain("2 confirmed"));
  expect(panel.textContent).toContain("same as P1");
  expect(panel.textContent).toContain("Unused import.");

  // 6. gate-G1-G3 -> verdict table with impact and origin
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:gate-G1-G3")!.click();
  dom.walk(panel).find((n) => n.tag === "button" && n.dataset.sectionToggle === "output:gate-G1-G3")!.click();
  await vi.waitFor(() => expect(panel.textContent).toContain("demonstrated"));
  expect(panel.textContent).toContain("High");
  expect(panel.textContent).toContain("unreachable");
  expect(panel.textContent).toContain("+  if (exp < now - skew) return false;");

  // 7. gate-G4-G4 -> multiple attempts with no submitted result
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:gate-G4-G4")!.click();
  dom.walk(panel).find((n) => n.tag === "button" && n.dataset.sectionToggle === "inputs:gate-G4-G4")!.click();
  await vi.waitFor(() => expect(panel.textContent).toContain("Attempt 2"));
  expect(panel.textContent).toContain("No result submitted for this attempt.");

  // 8. suggest-1 -> fixes and declined with reason
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:suggest-1")!.click();
  dom.walk(panel).find((n) => n.tag === "button" && n.dataset.sectionToggle === "output:suggest-1")!.click();
  await vi.waitFor(() => expect(panel.textContent).toContain("1 fix"));
  expect(panel.textContent).toContain("1 declined");
  expect(panel.textContent).toContain("L88");
  expect(panel.textContent).toContain("the fix spans two files");

  // 9. verify -> pretty JSON fallback (no Raw JSON toggle)
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:verify")!.click();
  dom.walk(panel).find((n) => n.tag === "button" && n.dataset.sectionToggle === "output:verify")!.click();
  await vi.waitFor(() => expect(panel.textContent).toContain('"verified": true'));
  expect(dom.walk(panel).some((n) => Boolean(n.dataset.rawToggle))).toBe(false);
});

it("shows rich stage summaries and host details for lenses, select, analysis, gate, and host steps", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const finished = structuredClone(JSON.parse(await readFile(resolve("test/fixtures/review-details-finished.json"), "utf8")));
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/activity") return Response.json([{ ...finished, containers: [] }]);
      if (path === `/api/reviews/${finished.id}`) return Response.json(finished);
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  dom.walk(dom.getById("runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Final state"));

  const panel = dom.getById("node-panel");

  // lenses stage summary: chosen vs skipped lenses, candidate counts, routes, tokens, skip reasons
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "stage:lenses")!.click();
  expect(panel.textContent).toContain("5 chosen");
  expect(panel.textContent).toContain("4 skipped");
  expect(panel.textContent).toContain("13 candidates");
  expect(panel.textContent).toContain("security");
  expect(panel.textContent).toContain("codex · gpt-5.5-codex · xhigh → high");
  expect(panel.textContent).toContain("no shared state, locks or async ordering in the change");

  // select stage summary: chosen/skipped detail table with reasons
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "stage:select")!.click();
  expect(panel.textContent).toContain("5 chosen");
  expect(panel.textContent).toContain("4 skipped");
  expect(panel.textContent).toContain("always runs on this change (host rule)");

  // analysis stage summary: its engine steps and the Filters details table
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "stage:analysis")!.click();
  expect(panel.textContent).toContain("Filters");
  expect(panel.textContent).toContain("semgrep");
  expect(panel.textContent).toContain("8s");
  expect(panel.textContent).toContain("suppressed by the profile: go/unchecked-error");

  // a host step: what the engine found and kept
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:engine-semgrep")!.click();
  expect(panel.textContent).toContain("findings: 2 of 5 kept");

  // gate stage summary: kept / withheld / failed verdicts and reasons
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "stage:gate")!.click();
  expect(panel.textContent).toContain("Verdicts");
  expect(panel.textContent).toContain("1 kept");
  expect(panel.textContent).toContain("2 withheld");
  expect(panel.textContent).toContain("1 failed");
  expect(panel.textContent).toContain("unreachable");
  expect(panel.textContent).toContain("undemonstrated");

  // Skipped/empty stage does not render the old placeholder copy
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "stage:publish")!.click();
  expect(panel.textContent).not.toContain("Host stage with no individual task sessions.");
});

it("groups containers by role and links container clicks and graph selections bidirectionally", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const running = structuredClone(JSON.parse(await readFile(resolve("test/fixtures/review-details.json"), "utf8")));
  // Add a stage-only support container (code intelligence attached only to stage:prepare)
  running.containers.push({
    name: "leveret-serena-abc123",
    role: "code intelligence",
    state: "running",
    stages: ["prepare"],
    output: { format: "text", entries: [{ kind: "text", text: "serena LSP indexed 42 symbols" }] },
  });
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/activity") return Response.json([{ ...running, containers: [] }]);
      if (path === `/api/reviews/${running.id}`) return Response.json(running);
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  dom.walk(dom.getById("active-runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Live · 2.5s"));

  // Grouped by role in canonical order: harness, egress proxy, engine, code intelligence
  const groups = dom.walk(dom.getById("details-containers")).filter((n) => n.className === "container-group");
  expect(groups.map((g) => g.dataset.role)).toEqual(["harness", "egress proxy", "engine", "code intelligence"]);

  // Selecting step:lens-tests highlights BOTH its harness and its egress proxy containers in the list
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-tests")!.click();
  const linked = dom.walk(dom.getById("details-containers")).filter((n) => n.dataset.linked === "true").map((n) => n.dataset.nodeId);
  expect(linked).toEqual(["container:leveret-09c23c96fbd1", "container:leveret-09c23c96fbd1-egress"]);
  expect(dom.getById("node-panel").textContent).toContain("leveret-09c23c96fbd1-egress");

  // Clicking the egress proxy container selects step:lens-tests in the graph, scrolls, and shows its own log in the inspector
  dom.walk(dom.getById("details-containers")).find((n) => n.tag === "button" && n.dataset.nodeId === "container:leveret-09c23c96fbd1-egress")!.click();
  const testsBtn = dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-tests")!;
  expect(testsBtn.attrs["aria-pressed"]).toBe("true");
  const lensesCol = dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "section" && n.dataset.stageId === "lenses")!;
  expect(lensesCol.scrolledIntoView).toBe(1);
  expect(dom.getById("node-panel").textContent).toContain("allowed api.openai.com:443");
  expect(dom.getById("node-panel").textContent).toContain("denied registry.npmjs.org:443");

  // Clicking a stage-only support container selects its stage (prepare), scrolls, and shows its state & log
  dom.walk(dom.getById("details-containers")).find((n) => n.tag === "button" && n.dataset.nodeId === "container:leveret-serena-abc123")!.click();
  const prepareBtn = dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "stage:prepare")!;
  expect(prepareBtn.attrs["aria-pressed"]).toBe("true");
  expect(dom.getById("node-panel").textContent).toContain("serena LSP indexed 42 symbols");
});

it("keeps hostile payloads in prompts, placed files, structured results, and host details inert", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const details = structuredClone(JSON.parse(await readFile(resolve("test/fixtures/review-details-finished.json"), "utf8")));
  details.stages[2].details[0].items[0].note = '<img src=x onerror=alert(1)> hostile detail note';
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/activity") return Response.json([{ ...details, containers: [] }]);
      if (path === `/api/reviews/${details.id}`) return Response.json(details);
      if (path === `/api/reviews/${details.id}/sessions/lens-security`) {
        return Response.json({
          sessions: [{
            step: "lens-security",
            attempt: 1,
            container: "leveret-0f9d2dbe5944",
            route: { harness: "claude", model: "claude-opus-5-5" },
            startedAt: "2026-12-11T09:01:40.000Z",
            prompt: '<script>window.__xss=1</script> # Prompt',
            files: [{ path: '<svg onload=alert(1)>/file.ts', text: '<img src=x onerror=alert(2)>' }],
            schema: { description: '<script>bad()</script>' },
            result: {
              candidates: [{
                id: "C1",
                file: '<img src=x>src/a.ts',
                line: 10,
                reach: "external",
                confidence: "sure",
                scenario: '<script>pwn()</script>',
                consequence: '<svg onload=1>',
                reasoning: '<iframe src="javascript:alert(1)">',
              }],
              report: '<img src=x onerror=alert(3)> report text',
              not_checked: ['<script>nope()</script>'],
            },
          }],
        });
      }
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  dom.walk(dom.getById("runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Final state"));

  const panel = dom.getById("node-panel");

  // Stage details hostile note stays inert text
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "stage:select")!.click();
  expect(panel.textContent).toContain('<img src=x onerror=alert(1)> hostile detail note');
  expect(dom.walk(panel).some((n) => ["img", "script", "svg", "iframe"].includes(n.tag))).toBe(false);

  // Step prompt, placed file, schema, and structured result stay inert text
  dom.walk(dom.getById("pipeline-graph")).find((n) => n.tag === "button" && n.dataset.nodeId === "step:lens-security")!.click();
  dom.walk(panel).find((n) => n.tag === "button" && n.dataset.sectionToggle === "inputs:lens-security")!.click();
  await vi.waitFor(() => expect(panel.textContent).toContain('<script>window.__xss=1</script>'));
  expect(panel.textContent).toContain('<svg onload=alert(1)>/file.ts');
  expect(panel.textContent).toContain('<img src=x onerror=alert(2)>');
  expect(panel.textContent).toContain('<script>pwn()</script>');
  expect(panel.textContent).toContain('<img src=x onerror=alert(3)> report text');
  expect(dom.walk(panel).some((n) => ["img", "script", "svg", "iframe"].includes(n.tag))).toBe(false);
});

it("renders usage totals, costs, unpriced models, compactions, not-reported fields, and weekly quota from fixtures", async () => {
  const { operatorPage } = await import("../src/dashboard/operator-ui.js");
  const finished = structuredClone(JSON.parse(await readFile(resolve("test/fixtures/review-details-finished.json"), "utf8")));
  // Add a sub-cent priced model to verify 4-decimal formatting under $0.01
  finished.stages[2].steps[0].usage[0].models.push({
    model: "claude-haiku-5-5",
    input: 2000,
    cacheRead: 1000,
    cacheWrite: 0,
    output: 800,
    contextWindow: 200000,
    cost: { min: 0.0042, max: 0.0042 },
    tier: "standard",
  });
  // A second merge session whose harness reported no counts
  const merge = finished.stages.flatMap((stage: { steps: Array<{ id: string; usage: unknown[]; totals: { sessions: number; unreported: number } }> }) => stage.steps).find((step: { id: string }) => step.id === "merge");
  merge.usage.push({ harness: "codex", models: [{ model: "gpt-6.2-sol", input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }], unreported: true });
  merge.totals = { ...merge.totals, sessions: merge.totals.sessions + 1, unreported: 1 };
  // A step whose every session reported no counts
  const prewalk = finished.stages.flatMap((stage: { steps: Array<{ id: string }> }) => stage.steps).find((step: { id: string }) => step.id === "prewalk-tests");
  const none = { harness: "codex", models: [{ model: "gpt-6.2-sol", input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }], unreported: true };
  prewalk.usage = [none, none];
  prewalk.totals = { sessions: 2, unreported: 2, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, cost: { min: 0, max: 0 }, unpriced: [] };
  const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(operatorPage("fixture"))![1]!;
  const dom = createFakeDom();

  new Script(script).runInNewContext({
    document: dom.document,
    AbortSignal,
    fetch: firstVisit(async (path: string) => {
      if (path === "/api/activity") return Response.json([{ ...finished, containers: [] }]);
      if (path === `/api/reviews/${finished.id}`) return Response.json(finished);
      return Response.json({ error: "not found" }, { status: 404 });
    }),
    setTimeout: () => 0,
    clearTimeout: () => {},
  });

  dom.getById("token").value = "operator-token";
  await dom.listeners.get("login:submit")!({ preventDefault() {} });
  dom.walk(dom.getById("runs")).find((n) => n.tag === "button" && n.textContent === "Details")!.click();
  await vi.waitFor(() => expect(dom.getById("details-poll-status").textContent).toBe("Final state"));

  const n = (v: number) => v.toLocaleString();
  const header = dom.getById("details-header-meta").textContent;
  expect(header).toContain("Estimated cost: $4.17–$4.72");
  expect(header).toContain("Unpriced: gpt-5.5-codex");
  expect(header).toContain("Sessions: 14");
  expect(header).toContain(`Uncached input: ${n(492200)}`);
  expect(header).toContain(`Cache read: ${n(2079900)}`);
  expect(header).toContain(`Cache write: ${n(231100)}`);
  expect(header).toContain(`Output: ${n(49550)} (${n(10665)} reasoning)`);
  expect(header).toContain("Weekly quota (max): 1.2 pp (62.1% → 63.3%)");

  // Compact graph node pills and stage header stats
  const graph = dom.getById("pipeline-graph");
  const securityNode = dom.walk(graph).find((el) => el.tag === "button" && el.dataset.nodeId === "step:lens-security")!;
  expect(securityNode.textContent).toContain("461.4k tok");
  expect(securityNode.textContent).toContain("$0.79");
  const testsNode = dom.walk(graph).find((el) => el.tag === "button" && el.dataset.nodeId === "step:lens-tests")!;
  expect(testsNode.textContent).toContain("478k tok");
  expect(testsNode.textContent).toContain("$0.36–$0.67");
  const mergeNode = dom.walk(graph).find((el) => el.tag === "button" && el.dataset.nodeId === "step:merge")!;
  expect(mergeNode.textContent).toContain("42.9k tok");
  expect(mergeNode.textContent).toContain("unpriced");
  const lensesHead = dom.walk(graph).find((el) => el.tag === "button" && el.dataset.nodeId === "stage:lenses")!;
  expect(lensesHead.textContent).toContain("2.5M tok");
  expect(lensesHead.textContent).toContain("$3.77–$4.08");

  const panel = dom.getById("node-panel");
  const factValue = (label: string) => {
    const rows = dom.walk(panel).filter((el) => el.tag === "tr");
    return rows
      .filter((tr) => tr.children[0]?.textContent === label)
      .map((tr) => tr.children[1]?.textContent ?? "");
  };

  // Stage inspector: lenses (range cost, reasoning)
  lensesHead.click();
  expect(panel.textContent).toContain("Stage totals");
  expect(factValue("Sessions")).toContain("10");
  expect(factValue("Uncached input")).toContain(n(392000));
  expect(factValue("Cache read")).toContain(n(1827000));
  expect(factValue("Cache write")).toContain(n(203000));
  expect(factValue("Output")).toContain(`${n(42200)} (${n(10260)} reasoning)`);
  expect(factValue("Estimated cost")).toContain("$3.77–$4.08");

  // Stage inspector: grouping (unpriced model named)
  dom.walk(graph).find((el) => el.tag === "button" && el.dataset.nodeId === "stage:grouping")!.click();
  expect(factValue("Estimated cost")).toContain("unpriced");
  expect(factValue("Unpriced")).toContain("gpt-5.5-codex");

  // Step inspector: select (reported zero compactions, exact cost, sub-cent cost, reasoning, quota, window, tier)
  dom.walk(graph).find((el) => el.tag === "button" && el.dataset.nodeId === "step:select")!.click();
  expect(panel.textContent).toContain("Step totals");
  expect(panel.textContent).toContain("claude · max");
  expect(factValue("Compactions")).toEqual(["0"]);
  expect(factValue("Weekly quota")).toEqual(["0.2 pp (62.1% → 62.3%)"]);
  expect(factValue("Context window")).toContain(n(1000000));
  expect(factValue("Peak context")).toContain(n(14800));
  expect(factValue("Context tier")).toContain("standard");
  expect(factValue("Estimated cost")).toContain("$0.14");
  expect(factValue("Estimated cost")).toContain("$0.0042");
  expect(factValue("Output")).toContain(`${n(1350)} (${n(405)} reasoning)`);

  // Step inspector: lens-contracts (compaction count + token size at compaction)
  dom.walk(graph).find((el) => el.tag === "button" && el.dataset.nodeId === "step:lens-contracts")!.click();
  expect(factValue("Compactions")).toEqual([`1 (at ${n(612400)} tokens)`]);

  // Step inspector: lens-tests (absent compactions, contextWindow and peakContext -> "not reported"; no weekly quota row; plain output; range cost)
  testsNode.click();
  expect(factValue("Compactions")).toEqual(["not reported"]);
  expect(factValue("Weekly quota")).toEqual([]);
  expect(factValue("Context window")).toEqual(["not reported"]);
  expect(factValue("Peak context")).toEqual(["not reported"]);
  expect(factValue("Context tier")).toEqual(["not reported"]);
  expect(factValue("Estimated cost")).toContain("$0.36–$0.67");
  // one session on one model: no separate step totals
  expect(panel.textContent).not.toContain("Step totals");
  expect(factValue("Output")).toEqual([n(8000)]);

  // Step inspector: merge (unpriced model)
  mergeNode.click();
  expect(factValue("Estimated cost")).toEqual(["unpriced", "unpriced", "not reported"]);
  expect(factValue("Usage not reported")).toEqual(["1 session"]);
  expect(factValue("Context tier")).toEqual(["unpriced", "not reported"]);
  expect(factValue("Context window")).toEqual(["not reported", "not reported"]);
  expect(factValue("Uncached input")).toContain("not reported");

  // Step inspector: prewalk-tests (no session reported counts)
  dom.walk(graph).find((el) => el.tag === "button" && el.dataset.nodeId === "step:prewalk-tests")!.click();
  expect(factValue("Uncached input")).toEqual(["not reported", "not reported", "not reported"]);
  expect(factValue("Estimated cost")).toEqual(["not reported", "not reported", "not reported"]);
  expect(factValue("Usage not reported")).toEqual(["2 sessions"]);
});
