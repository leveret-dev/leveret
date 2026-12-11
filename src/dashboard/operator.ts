import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type RequestListener, type ServerResponse } from "node:http";
import type { ControlResult } from "../app/activity.js";
import { InvalidLearning, MAX_LEARNINGS_BYTES, OperatorLearnings, validLearningRepo } from "../app/learnings.js";
import { operatorPage } from "./operator-ui.js";
import { readCappedBody } from "../app/webhook.js";

/** The reviews the dashboard shows and controls: every App server instance's, or one ReviewActivity in tests. */
export interface Activity {
  list(): Promise<unknown[]>;
  cancel(id: string): ControlResult | Promise<ControlResult>;
  retry(id: string): Promise<ControlResult>;
  /** One review and its containers, or undefined when no instance knows it. */
  details(id: string): Promise<unknown>;
  metrics(): Promise<string>;
}

interface OperatorOptions {
  activity: Activity;
  learnings: OperatorLearnings;
  token: string;
  metricsToken?: string;
}

const digest = (value: string): Buffer => createHash("sha256").update(value).digest();
const contentType = "application/json; charset=utf-8";
const REVIEW_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const controls = { accepted: 202, missing: 404, conflict: 409, unavailable: 503 } as const;

function send(res: ServerResponse, status: number, body?: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { "content-type": contentType, ...headers }).end(body === undefined ? undefined : JSON.stringify(body));
}

export function operatorHandler(options: OperatorOptions): RequestListener {
  const { activity, learnings } = options;
  if (options.metricsToken === options.token) throw new Error("dashboard and metrics credentials must be distinct");
  const operator = digest(`Bearer ${options.token}`);
  const scraper = options.metricsToken ? digest(`Bearer ${options.metricsToken}`) : undefined;

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-content-type-options", "nosniff");
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    if (path === "/" && req.method === "GET") {
      const nonce = randomBytes(18).toString("base64");
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'`,
        "referrer-policy": "no-referrer",
      }).end(operatorPage(nonce));
      return;
    }
    const supplied = digest(req.headers.authorization ?? "");
    const canOperate = timingSafeEqual(supplied, operator);
    if (path === "/metrics" && req.method === "GET" && (canOperate || (scraper && timingSafeEqual(supplied, scraper)))) {
      const metrics = await activity.metrics();
      res.writeHead(200, { "content-type": "text/plain; version=0.0.4; charset=utf-8" }).end(metrics);
      return;
    }
    if (!canOperate) {
      send(res, 401, { error: "operator credential required" }, { "www-authenticate": "Bearer" });
      return;
    }
    if (path === "/api/activity" && req.method === "GET") {
      send(res, 200, await activity.list());
      return;
    }
    const details = /^\/api\/reviews\/([^/]+)$/.exec(path);
    if (details && req.method === "GET") {
      // only a review ID reaches an instance: it finds the containers itself, from its own record of the review
      if (!REVIEW_ID.test(details[1]!)) { send(res, 400, { error: "invalid review ID" }); return; }
      const found = await activity.details(details[1]!);
      if (found === undefined) send(res, 404, { error: "review not found" });
      else send(res, 200, found);
      return;
    }
    const review = /^\/api\/reviews\/([a-f0-9-]+)\/(cancel|retry)$/.exec(path);
    if (review && req.method === "POST") {
      const result = await (review[2] === "cancel" ? activity.cancel(review[1]!) : activity.retry(review[1]!));
      send(res, controls[result], result === "accepted" ? undefined : { error: result });
      return;
    }
    const match = /^\/api\/learnings\/([^/]+)\/([^/]+)$/.exec(path);
    if (match) {
      const repo = `${decodeURIComponent(match[1]!)}/${decodeURIComponent(match[2]!)}`;
      if (!validLearningRepo(repo)) throw new InvalidLearning("invalid repository name");
      if (req.method === "GET") {
        const { revision, ...view } = await learnings.read(repo);
        send(res, 200, view, { etag: `"${revision}"` });
        return;
      }
      if (req.method === "PUT") {
        const revision = /^"([a-f0-9]{64})"$/.exec(req.headers["if-match"] ?? "")?.[1];
        if (!revision) { send(res, 428, { error: "load the current learnings before saving" }); return; }
        if (Number(req.headers["content-length"]) > MAX_LEARNINGS_BYTES) {
          send(res, 413, { error: "repository learnings exceed the size limit" }, { connection: "close" });
          return;
        }
        const body = await readCappedBody(req, MAX_LEARNINGS_BYTES);
        if (body === null) { send(res, 413, { error: "repository learnings exceed the size limit" }); return; }
        const saved = await learnings.save(repo, body, revision);
        if (!saved) { send(res, 412, { error: "learnings changed; reload them before saving" }); return; }
        send(res, 204, undefined, { etag: `"${saved}"` });
        return;
      }
    }
    send(res, 404, { error: "not found" });
  };

  return (req, res) => {
    void handle(req, res).catch((error: unknown) => {
      if (res.headersSent || res.destroyed) return;
      if (error instanceof InvalidLearning) send(res, 400, { error: error.message });
      else if (error instanceof URIError) send(res, 400, { error: "invalid request path" });
      else send(res, 500, { error: "operator request failed" });
    });
  };
}

export async function listenForOperator(port: number, options: OperatorOptions): Promise<void> {
  const server = createServer({ headersTimeout: 5000, requestTimeout: 10000 }, operatorHandler(options));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => { server.off("error", reject); resolve(); });
  });
}
