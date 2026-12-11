import { once } from "node:events";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { OperatorLearnings } from "../src/app/learnings.js";
import { operatorHandler } from "../src/dashboard/operator.js";

it("serves a whole entry and a step's sessions to the operator credential only, passing on only checked names", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-operator-parts-"));
  const id = "00000000-0000-4000-8000-000000000001";
  const asked: unknown[] = [];
  const activity = {
    list: async () => [], cancel: () => "missing" as const, retry: async () => "missing" as const, details: async () => undefined, metrics: async () => "",
    entry: async (...args: unknown[]) => { asked.push(["entry", ...args]); return args[2] === "1.0123456789abcdef.0" ? { text: "whole" } : undefined; },
    sessions: async (...args: unknown[]) => { asked.push(["sessions", ...args]); return args[1] === "probe-C1/C2" ? { sessions: [] } : undefined; },
  };
  const server = createServer(operatorHandler({ activity, learnings: new OperatorLearnings(dir), token: "owner", metricsToken: "scraper" }));
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = (server.address() as { port: number }).port;
    const get = (path: string, token?: string) => fetch(`http://127.0.0.1:${port}${path}`, token ? { headers: { authorization: `Bearer ${token}` } } : {});
    const entry = `/api/reviews/${id}/entries/leveret-0123456789ab/1.0123456789abcdef.0`;
    const sessions = `/api/reviews/${id}/sessions/probe-C1%2FC2`;
    for (const path of [entry, sessions]) {
      expect((await get(path)).status).toBe(401);
      expect((await get(path, "scraper")).status).toBe(401);
    }
    expect(asked).toEqual([]);
    expect(await (await get(entry, "owner")).json()).toEqual({ text: "whole" });
    expect(await (await get(sessions, "owner")).json()).toEqual({ sessions: [] });
    expect((await get(`/api/reviews/${id}/entries/leveret-0123456789ab/2.0123456789abcdef.0`, "owner")).status).toBe(404);
    expect((await get(`/api/reviews/${id}/sessions/lens-x`, "owner")).status).toBe(404);
    const calls = asked.length;
    for (const path of [
      `/api/reviews/not-a-review/sessions/lens-x`, `/api/reviews/not-a-review/entries/leveret-0123456789ab/1.0123456789abcdef.0`, `/api/reviews/${id}/sessions/..%2F..%2F%00`, `/api/reviews/${id}/sessions/%E0%A4%A`,
    ]) expect((await get(path, "owner")).status).toBe(400);
    for (const path of [`/api/reviews/${id}/entries/..%2Fetc/1.0123456789abcdef.0`, `/api/reviews/${id}/entries/leveret-0123456789ab/..`]) expect((await get(path, "owner")).status).toBe(404);
    expect(asked.length).toBe(calls);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});

it("serves the brand mark as the page's icon without a credential, and lets the page load it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-operator-icon-"));
  const activity = { list: async () => [], cancel: () => "missing" as const, retry: async () => "missing" as const, details: async () => undefined, entry: async () => undefined, sessions: async () => undefined, metrics: async () => "" };
  const server = createServer(operatorHandler({ activity, learnings: new OperatorLearnings(dir), token: "owner" }));
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const port = (server.address() as { port: number }).port;
    const icon = await fetch(`http://127.0.0.1:${port}/favicon.svg`);
    expect(icon.status).toBe(200);
    expect(icon.headers.get("content-type")).toBe("image/svg+xml; charset=utf-8");
    expect(await icon.text()).toMatch(/^<svg [^>]*>[\s\S]*prefers-color-scheme: dark/);
    const page = await fetch(`http://127.0.0.1:${port}/`);
    expect(page.headers.get("content-security-policy")).toContain("img-src 'self'");
    expect(await page.text()).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg">');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(dir, { recursive: true, force: true });
  }
});
