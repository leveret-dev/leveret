import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { rename, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type RequestListener, type ServerResponse } from "node:http";
import type { ControlResult } from "../app/activity.js";
import { InvalidLearning, MAX_LEARNINGS_BYTES, OperatorLearnings, validLearningRepo } from "../app/learnings.js";
import { faviconSvg, operatorPage } from "./operator-ui.js";
import { readCappedBody } from "../app/webhook.js";

/** The reviews the dashboard shows and controls: every App server instance's, or one ReviewActivity in tests. */
export interface Activity {
  list(): Promise<unknown[]>;
  cancel(id: string): ControlResult | Promise<ControlResult>;
  retry(id: string): Promise<ControlResult>;
  /** One review and its containers, or undefined when no instance knows it. */
  details(id: string): Promise<unknown>;
  /** One transcript entry's whole text (`Entry.ref`), or undefined when its output no longer holds it. */
  entry(id: string, container: string, ref: string): Promise<unknown>;
  /** One step's sessions, their inputs and submissions, or undefined when none was kept. */
  sessions(id: string, step: string): Promise<unknown>;
  metrics(): Promise<string>;
}

interface OperatorOptions {
  activity: Activity;
  learnings: OperatorLearnings;
  token: string;
  metricsToken?: string;
  /** How long a dashboard session lasts unused (`dashboard.sessionDays`); each use renews it. */
  sessionDays?: number;
  /** Where the last sign-out's time is kept, so a restart does not revive the sessions it ended. */
  signOutFile?: string;
}

const digest = (value: string): Buffer => createHash("sha256").update(value).digest();
const contentType = "application/json; charset=utf-8";
const REVIEW_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const controls = { accepted: 202, missing: 404, conflict: 409, unavailable: 503 } as const;

/** A dashboard session's default lifetime, renewed on each use. */
const SESSION_DAYS = 7;
/** What a cookie-authenticated request that changes something must carry: a cross-site form cannot set a header. */
export const SESSION_HEADER = "x-leveret-session";
// `__Host-`: no sibling host can set a cookie by this name that shadows the dashboard's
const SESSION_COOKIE = "__Host-leveret_session";
const COOKIE_ATTRIBUTES = "Path=/; HttpOnly; Secure; SameSite=Strict";
const DAY_MS = 24 * 60 * 60 * 1000;

/** `<issued ms>.<mac>`: the token keys the MAC, so the cookie holds no token and a new token voids every session. */
const sessionMac = (token: string, issued: number): string => createHmac("sha256", token).update(`dashboard-session:${issued}`).digest("base64url");

/** A session is good until `days` after it was issued, unless a sign-out came at or after its issue. */
function validSession(token: string, cookies: string | undefined, days: number, signedOutAt: number): boolean {
  const value = /(?:^|;\s*)__Host-leveret_session=(\d{1,15})\.([A-Za-z0-9_-]{43})(?:;|$)/.exec(cookies ?? "");
  if (!value) return false;
  const issued = Number(value[1]);
  if (issued <= signedOutAt || issued + days * DAY_MS <= Date.now()) return false;
  return timingSafeEqual(Buffer.from(value[2]!), Buffer.from(sessionMac(token, issued)));
}

/** A persistent cookie, so the session outlives the browser. */
const sessionCookie = (token: string, issued: number, days: number): string =>
  `${SESSION_COOKIE}=${issued}.${sessionMac(token, issued)}; Max-Age=${days * 24 * 60 * 60}; ${COOKIE_ATTRIBUTES}`;
const CLEARED_SESSION = `${SESSION_COOKIE}=; Max-Age=0; ${COOKIE_ATTRIBUTES}`;

function readSignOut(file: string | undefined): number {
  if (!file) return 0;
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw error;
  }
  const at = Number(text);
  // a damaged record ends every session rather than revive the ones it ended
  return text.trim() !== "" && Number.isSafeInteger(at) && at >= 0 ? at : Date.now();
}

function send(res: ServerResponse, status: number, body?: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { "content-type": contentType, ...headers }).end(body === undefined ? undefined : JSON.stringify(body));
}

export function operatorHandler(options: OperatorOptions): RequestListener {
  const { activity, learnings } = options;
  if (options.metricsToken === options.token) throw new Error("dashboard and metrics credentials must be distinct");
  const operator = digest(`Bearer ${options.token}`);
  const scraper = options.metricsToken ? digest(`Bearer ${options.metricsToken}`) : undefined;
  const days = options.sessionDays ?? SESSION_DAYS;
  let signedOutAt = readSignOut(options.signOutFile);
  // a sign-out still being recorded already ends sessions, so no request can renew one past it meanwhile
  let pendingSignOut = 0;
  const endedAt = () => Math.max(signedOutAt, pendingSignOut);

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-content-type-options", "nosniff");
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    // the brand mark, the same for everyone: no credential needed
    if (path === "/favicon.svg" && req.method === "GET") {
      res.writeHead(200, { "content-type": "image/svg+xml; charset=utf-8", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'" }).end(faviconSvg);
      return;
    }
    if (path === "/" && req.method === "GET") {
      const nonce = randomBytes(18).toString("base64");
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'`,
        "referrer-policy": "no-referrer",
      }).end(operatorPage(nonce));
      return;
    }
    const supplied = digest(req.headers.authorization ?? "");
    const bearer = timingSafeEqual(supplied, operator);
    // a session cookie reads; a change it asks for also needs the header a cross-site request cannot send
    const session = !bearer && validSession(options.token, req.headers.cookie, days, endedAt()) && (req.method === "GET" || req.headers[SESSION_HEADER] === "1");
    const canOperate = bearer || session;
    if (path === "/api/session" && req.method === "DELETE") {
      // signing out ends every session issued until now, in every browser; an unauthenticated request only clears its own cookie
      if (canOperate) {
        const at = Math.max(endedAt() + 1, Date.now());
        pendingSignOut = at;
        // recorded before it lasts: a sign-out that fails to persist ends nothing once it fails, and says so
        try {
          if (options.signOutFile) {
            await writeFile(`${options.signOutFile}.tmp`, String(at), { mode: 0o600 });
            await rename(`${options.signOutFile}.tmp`, options.signOutFile);
          }
          signedOutAt = at;
        } finally {
          if (pendingSignOut === at) pendingSignOut = 0;
        }
      }
      send(res, 204, undefined, { "set-cookie": CLEARED_SESSION });
      return;
    }
    if (path === "/api/session" && req.method === "POST") {
      // only the token itself opens a session
      if (!bearer) { send(res, 401, { error: "operator credential required" }, { "www-authenticate": "Bearer" }); return; }
      send(res, 204, undefined, { "set-cookie": sessionCookie(options.token, Math.max(Date.now(), endedAt() + 1), days) });
      return;
    }
    // each use renews the session
    // a renewal issued before a sign-out that lands before its slow response is still ended by it
    if (session) res.setHeader("set-cookie", sessionCookie(options.token, Math.max(Date.now(), endedAt() + 1), days));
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
    // reviewed-checkout content, read on demand: only names the instance checks again reach it
    const entry = /^\/api\/reviews\/([^/]+)\/entries\/(leveret-[a-z0-9-]{1,100})\/(\d{1,15}\.[a-f0-9]{16}\.\d{1,4})$/.exec(path);
    const sessions = /^\/api\/reviews\/([^/]+)\/sessions\/([^/]+)$/.exec(path);
    if ((entry || sessions) && req.method === "GET") {
      const id = (entry ?? sessions)![1]!;
      if (!REVIEW_ID.test(id)) { send(res, 400, { error: "invalid review ID" }); return; }
      const step = sessions ? decodeURIComponent(sessions[2]!) : "";
      if (sessions && !/^[A-Za-z0-9/._-]{1,160}$/.test(step)) { send(res, 400, { error: "invalid step" }); return; }
      const found = entry ? await activity.entry(id, entry[2]!, entry[3]!) : await activity.sessions(id, step);
      if (found === undefined) send(res, 404, { error: entry ? "entry no longer in the output: reload the review" : "no sessions kept for this step" });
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
