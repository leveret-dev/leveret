#!/usr/bin/env node
import { createServer, request, type Server } from "node:http";
import { connect, type Socket } from "node:net";
import { isEntryPoint } from "../path.js";

/**
 * The egress proxy of a container without web access. It runs in a sidecar sharing the harness container's
 * network namespace, as the only uid whose traffic leaves it (container/net-lock.sh), and listens on its
 * loopback. It tunnels CONNECT, and forwards plain HTTP, only to the allowlisted `host[:port]` entries (a bare
 * host means port 443); it resolves names itself, so the harness needs no DNS. Node's standard library only.
 *
 * A tunnel carries TLS only, and only when its ClientHello names the CONNECT host: provider hosts sit on shared
 * CDN edges (Cloudflare, Google's front end) that serve any site of theirs by SNI, so the host alone would let a
 * harness reach any of those sites through an allowlisted address (domain fronting).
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

/** The largest TLS record (2^14 bytes plus its 5-byte header): a ClientHello that needs more is refused. */
const MAX_HELLO = 16_389;

/**
 * The server name (SNI) of the TLS ClientHello at the start of `data`: a string, `null` when the record is
 * incomplete, or undefined when it is no ClientHello or names no host.
 */
export function clientHelloServerName(data: Buffer): string | null | undefined {
  if (data.length < 5) return data.length && data[0] !== 0x16 ? undefined : null;
  if (data[0] !== 0x16) return undefined;
  const end = 5 + data.readUInt16BE(3);
  if (end > MAX_HELLO) return undefined;
  if (data.length < end) return null;
  let at = 5;
  const need = (n: number) => { if (at + n > end) throw new RangeError("short"); };
  const skip = (lengthBytes: 1 | 2) => { need(lengthBytes); const n = lengthBytes === 1 ? data[at]! : data.readUInt16BE(at); at += lengthBytes; need(n); at += n; };
  try {
    need(4);
    if (data[at] !== 0x01) return undefined; // handshake type: client_hello
    at += 4 + 2 + 32; // handshake length, client_version, random
    skip(1); // session_id
    skip(2); // cipher_suites
    skip(1); // compression_methods
    need(2);
    const extensionsEnd = at + 2 + data.readUInt16BE(at);
    at += 2;
    let name: string | undefined;
    let names = 0;
    while (at + 4 <= Math.min(extensionsEnd, end)) {
      const type = data.readUInt16BE(at);
      const length = data.readUInt16BE(at + 2);
      at += 4;
      need(length);
      // Encrypted Client Hello: the server name above is only a cover, and the edge serves the encrypted one.
      if (type === 0xfe0d) return undefined;
      if (type === 0x0000) {
        names++;
        // server_name: a list length, then entries of name_type (0: host_name) and a length-prefixed name.
        let entry = at + 2;
        while (entry + 3 <= at + length) {
          const nameLength = data.readUInt16BE(entry + 1);
          if (data[entry] === 0 && entry + 3 + nameLength <= at + length) {
            name = data.toString("latin1", entry + 3, entry + 3 + nameLength);
            break;
          }
          entry += 3 + nameLength;
        }
      }
      at += length;
    }
    // A second server_name extension makes the name ambiguous.
    return names === 1 ? name : undefined;
  } catch { /* a truncated or malformed hello */ }
  return undefined;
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
    // The host forwarded to is the one checked: a client's own Host header would front another site.
    headers.host = url.host;
    const upstream = request({ host: url.hostname.replace(/^\[|\]$/g, ""), port: url.port || 80, method: req.method, path: `${url.pathname}${url.search}`, headers }, (reply) => {
      res.writeHead(reply.statusCode ?? 502, reply.headers);
      // An upstream that drops mid-body must not leave the client waiting for the rest.
      reply.on("error", () => res.destroy()).on("aborted", () => res.destroy());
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
    // The tunnel opens before the client sends its ClientHello; nothing reaches the host until the hello names it.
    socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    let hello = head;
    // A client that never completes its hello does not hold the proxy's socket.
    let deciding = true;
    (socket as Socket).setTimeout(10_000, () => socket.destroy());
    socket.once("end", () => { if (deciding) socket.destroy(); });
    const onData = (chunk: Buffer) => {
      hello = Buffer.concat([hello, chunk]);
      const name = clientHelloServerName(hello);
      if (name === null) return;
      socket.off("data", onData);
      deciding = false;
      if (name === undefined || target(name, authority.port) !== authority.key) {
        log(`deny CONNECT ${authority.key}: TLS server name ${name === undefined ? "missing" : name}`);
        socket.destroy();
        return;
      }
      log(`allow CONNECT ${authority.key}`);
      (socket as Socket).setTimeout(0);
      socket.pause();
      const upstream = connect(authority.port, authority.host, () => {
        upstream.write(hello);
        upstream.pipe(socket);
        socket.pipe(upstream);
        socket.resume();
      });
      upstream.on("error", () => socket.destroy());
      socket.on("close", () => upstream.destroy());
    };
    socket.on("data", onData);
    if (head.length) onData(Buffer.alloc(0));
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
