import { rmSync } from "node:fs";
import { chmod, mkdir, rm } from "node:fs/promises";
import { createServer, type RequestListener, type ServerResponse } from "node:http";
import { connect } from "node:net";
import { join } from "node:path";
import type { ReviewActivity } from "./activity.js";

// Each App server instance serves its review activity on a unix socket for the dashboard service
// (src/dashboard/server.ts). Access to the socket file is the credential: no token, no HTML.

/** Where the instances of one data directory put their sockets, one per port. */
export const instanceSocketDir = (dataDir: string): string => join(dataDir, "instances");

const send = (res: ServerResponse, status: number, body: unknown): void => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(body));
};

function instanceHandler(activity: ReviewActivity): RequestListener {
  const handle = async (method: string | undefined, url: string, res: ServerResponse): Promise<void> => {
    const path = new URL(url, "http://localhost").pathname;
    if (path === "/api/activity" && method === "GET") return send(res, 200, await activity.list());
    if (path === "/metrics" && method === "GET") {
      res.writeHead(200, { "content-type": "text/plain; version=0.0.4; charset=utf-8" }).end(await activity.metrics());
      return;
    }
    const details = /^\/api\/reviews\/([a-f0-9-]+)$/.exec(path);
    if (details && method === "GET") {
      const found = await activity.details(details[1]!);
      return found ? send(res, 200, found) : send(res, 404, { error: "not found" });
    }
    // a whole transcript entry, or a step's sessions: what the dashboard asks for on demand
    const entry = /^\/api\/reviews\/([a-f0-9-]+)\/entries\/([^/]+)\/([^/]+)$/.exec(path);
    const sessions = /^\/api\/reviews\/([a-f0-9-]+)\/sessions\/([^/]+)$/.exec(path);
    if ((entry || sessions) && method === "GET") {
      const found = entry ? await activity.entry(entry[1]!, decodeURIComponent(entry[2]!), decodeURIComponent(entry[3]!))
        : await activity.sessions(sessions![1]!, decodeURIComponent(sessions![2]!));
      return found ? send(res, 200, found) : send(res, 404, { error: "not found" });
    }
    const review = /^\/api\/reviews\/([a-f0-9-]+)\/(cancel|retry)$/.exec(path);
    // every control answers 200 with its result; "missing" tells the dashboard to ask the next instance
    if (review && method === "POST") return send(res, 200, await (review[2] === "cancel" ? activity.cancel(review[1]!) : activity.retry(review[1]!)));
    send(res, 404, { error: "not found" });
  };
  return (req, res) => {
    req.resume();
    void handle(req.method, req.url ?? "/", res).catch((error: unknown) => {
      if (res.headersSent || res.destroyed) return;
      if (error instanceof URIError) send(res, 400, { error: "invalid request path" });
      else send(res, 500, { error: "instance request failed" });
    });
  };
}

/** Serves the instance API at `<dataDir>/instances/<port>.sock`, replacing a stale socket, and removes it on exit. */
export async function listenForInstance(dataDir: string, port: number, activity: ReviewActivity): Promise<string> {
  const dir = instanceSocketDir(dataDir);
  const path = join(dir, `${port}.sock`);
  await mkdir(dir, { recursive: true });
  await chmod(dir, 0o700);
  // a socket that still answers is another live server's on this port: never take it over
  const live = await new Promise<boolean>((resolve) => {
    const probe = connect(path, () => { probe.destroy(); resolve(true); })
      .once("error", (error: NodeJS.ErrnoException) => resolve(!["ECONNREFUSED", "ENOENT"].includes(error.code ?? "")));
  });
  if (live) throw new Error(`${path} belongs to a running server`);
  await rm(path, { force: true });
  const server = createServer({ headersTimeout: 5000, requestTimeout: 10000 }, instanceHandler(activity));
  // registered before the socket exists, so an exit at any point after leaves none behind
  const remove = (): void => rmSync(path, { force: true });
  process.on("exit", remove);
  await new Promise<void>((resolve, reject) => {
    server.once("error", (error) => { process.off("exit", remove); reject(error); });
    server.listen(path, () => { server.removeAllListeners("error"); resolve(); });
  });
  await chmod(path, 0o600);
  return path;
}
