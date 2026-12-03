#!/usr/bin/env node
import { createServer, request, type Server } from "node:http";
import { connect } from "node:net";
import { isEntryPoint } from "../path.js";

/**
 * The egress proxy of a container without web access. It runs in a sidecar sharing the harness container's
 * network namespace, as the only uid whose traffic leaves it (container/net-lock.sh), and listens on its
 * loopback. It tunnels CONNECT, and forwards plain HTTP, only to the allowlisted `host[:port]` entries (a bare
 * host means port 443); it resolves names itself, so the harness needs no DNS. Node's standard library only.
 */

/** `host:port`, lowercased and without a trailing dot, or undefined when it is not one. */
function target(host: string, port: string | number): string | undefined {
  const name = host.toLowerCase().replace(/\.$/, "");
  const number = Number(port);
  if (!name || !Number.isInteger(number) || number < 1 || number > 65535) return undefined;
  return `${name}:${number}`;
}

/** `host:port` (a CONNECT target or an allowlist entry); an IPv6 address in brackets. */
function parseAuthority(authority: string): { host: string; port: number; key: string } | undefined {
  const match = /^(\[[0-9a-fA-F:.]+\]|[A-Za-z0-9.-]+):(\d{1,5})$/.exec(authority);
  const key = match && target(match[1]!, match[2]!);
  return key ? { host: match[1]!.replace(/^\[|\]$/g, ""), port: Number(match[2]), key } : undefined;
}

export interface EgressProxyOptions {
  port: number;
  allow: readonly string[];
  host?: string;
  log?: (line: string) => void;
}

export async function startEgressProxy(options: EgressProxyOptions): Promise<Server> {
  const allowed = new Set(options.allow.map((entry) => {
    const key = entry.includes(":") ? parseAuthority(entry)?.key : target(entry, 443);
    if (!key) throw new Error(`invalid egress allowlist entry: ${entry}`);
    return key;
  }));
  const log = options.log ?? (() => {});
  const server = createServer((req, res) => {
    let url: URL | undefined;
    try { url = new URL(req.url ?? ""); } catch { /* origin-form: not a proxy request */ }
    if (!url || url.protocol !== "http:") {
      res.writeHead(400).end();
      return;
    }
    const key = target(url.hostname, url.port || 80);
    if (!key || !allowed.has(key)) {
      log(`deny ${req.method} ${key ?? url.host}`);
      res.writeHead(403).end();
      return;
    }
    log(`allow ${req.method} ${key}`);
    const headers = { ...req.headers };
    delete headers["proxy-connection"];
    delete headers["proxy-authorization"];
    const upstream = request({ host: url.hostname, port: url.port || 80, method: req.method, path: `${url.pathname}${url.search}`, headers }, (reply) => {
      res.writeHead(reply.statusCode ?? 502, reply.headers);
      reply.pipe(res);
    });
    upstream.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    req.pipe(upstream);
  });
  server.on("connect", (req, socket, head) => {
    socket.on("error", () => {});
    const authority = parseAuthority(req.url ?? "");
    if (!authority || !allowed.has(authority.key)) {
      log(`deny CONNECT ${authority?.key ?? req.url}`);
      socket.end(`HTTP/1.1 ${authority ? 403 : 400} ${authority ? "Forbidden" : "Bad Request"}\r\n\r\n`);
      return;
    }
    log(`allow CONNECT ${authority.key}`);
    const upstream = connect(authority.port, authority.host, () => {
      socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    upstream.on("error", () => {
      if (socket.writable) socket.end("HTTP/1.1 502 Bad Gateway\r\n\r\n");
    });
    socket.on("close", () => upstream.destroy());
  });
  // A client that drops mid-request must not stop the proxy.
  server.on("clientError", (_error, socket) => socket.destroy());
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, options.host ?? "127.0.0.1", () => resolve(server));
  });
}

// `egress-proxy <port> <allowlist entry>...`; it prints `listening <port>` once ready.
if (isEntryPoint(import.meta.url)) {
  const [port, ...allow] = process.argv.slice(2);
  startEgressProxy({ port: Number(port), allow, log: (line) => process.stderr.write(`${line}\n`) }).then(
    (server) => process.stdout.write(`listening ${(server.address() as { port: number }).port}\n`),
    (error: Error) => { process.stderr.write(`${error.message}\n`); process.exit(1); },
  );
}
