import { createServer, request, type Server } from "node:http";
import { connect, createServer as createTcpServer, type AddressInfo, type Socket } from "node:net";
import { connect as tlsConnect } from "node:tls";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clientHelloServerName, startEgressProxy } from "../src/runner/egress-proxy.js";

let upstream: Server;
let proxy: Server;
let upstreamPort: number;
let proxyPort: number;
const log: string[] = [];

beforeAll(async () => {
  upstream = createServer((req, res) => res.end(`upstream ${req.method} ${req.url} ${req.headers["proxy-authorization"] ?? "-"}`));
  await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  upstreamPort = (upstream.address() as AddressInfo).port;
  // `localhost` is allowlisted at the upstream's port, 127.0.0.1 only at 443.
  proxy = await startEgressProxy({ port: 0, allow: [`LOCALHOST:${upstreamPort}`, "127.0.0.1"], log: (line) => log.push(line) });
  proxyPort = (proxy.address() as AddressInfo).port;
});
afterAll(() => { proxy?.close(); upstream?.close(); });

/** Sends raw bytes to the proxy and returns everything it answers until it closes or `until` matches. */
function raw(text: string, until = /\r\n\r\n[\s\S]*upstream|^HTTP\/1\.1 [45]\d\d[\s\S]*\r\n\r\n/): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(proxyPort, "127.0.0.1");
    let data = "";
    socket.setEncoding("utf8").on("data", (chunk: string) => {
      data += chunk;
      if (until.test(data)) { socket.destroy(); resolve(data); }
    });
    socket.on("end", () => resolve(data)).on("error", reject);
    socket.write(text);
  });
}

describe("egress proxy", () => {
  it("tunnels a CONNECT to an allowlisted host and port, matching the host without case, once the TLS server name is that host", async () => {
    // A raw TCP upstream: what it receives is what the proxy let through.
    const received: Buffer[] = [];
    const tcp = createTcpServer((socket) => socket.on("data", (chunk: Buffer) => { received.push(chunk); socket.destroy(); }));
    await new Promise<void>((resolve) => tcp.listen(0, "127.0.0.1", resolve));
    const port = (tcp.address() as AddressInfo).port;
    const tunnelProxy = await startEgressProxy({ port: 0, allow: [`LOCALHOST:${port}`], log: (line) => log.push(line) });
    /** Opens a tunnel to localhost and starts TLS naming `servername` in it; resolves once the proxy closes it. */
    const tunnel = (servername: string) => new Promise<void>((resolve) => {
      const socket: Socket = connect((tunnelProxy.address() as AddressInfo).port, "127.0.0.1", () => socket.write(`CONNECT localhost:${port} HTTP/1.1\r\nHost: x\r\n\r\n`));
      socket.once("data", (reply: Buffer) => {
        expect(reply.toString()).toMatch(/^HTTP\/1\.1 200 /);
        tlsConnect({ socket, servername }).on("error", () => resolve()).on("close", () => resolve());
      });
    });
    try {
      await tunnel("discord.com");
      expect(received).toHaveLength(0);
      expect(log).toContain(`deny CONNECT localhost:${port}: TLS server name discord.com`);
      await tunnel("LocalHost");
      expect(received[0]![0]).toBe(0x16);
      expect(clientHelloServerName(received[0]!)).toBe("LocalHost");
      expect(log).toContain(`allow CONNECT localhost:${port}`);
    } finally {
      tunnelProxy.close();
      tcp.close();
    }
  });

  it("carries no tunnel that does not open with a TLS ClientHello", async () => {
    const reply = await raw(`CONNECT localhost:${upstreamPort} HTTP/1.1\r\nHost: x\r\n\r\nGET /through HTTP/1.1\r\nHost: localhost\r\n\r\n`, /$^/);
    expect(reply).toMatch(/^HTTP\/1\.1 200 /);
    expect(reply).not.toContain("upstream");
    expect(log).toContain(`deny CONNECT localhost:${upstreamPort}: TLS server name missing`);
    expect(clientHelloServerName(Buffer.from([0x16, 3, 1]))).toBeNull();
    expect(clientHelloServerName(Buffer.from([0x16, 3, 1, 0xff, 0xff]))).toBeUndefined();
  });

  it("listens on the loopback only, and takes a bare allowlist entry as port 443", async () => {
    expect((proxy.address() as AddressInfo).address).toBe("127.0.0.1");
    expect(await raw("CONNECT 127.0.0.1:443 HTTP/1.1\r\nHost: x\r\n\r\n", /^HTTP\/1\.1 \d+ .*\r\n\r\n/)).toMatch(/^HTTP\/1\.1 200 /);
  });

  it("refuses a CONNECT to any other host or port, and a bare entry means port 443", async () => {
    expect(await raw("CONNECT example.com:443 HTTP/1.1\r\nHost: example.com:443\r\n\r\n")).toMatch(/^HTTP\/1\.1 403 /);
    // 127.0.0.1 is allowlisted at 443 only.
    expect(await raw(`CONNECT 127.0.0.1:${upstreamPort} HTTP/1.1\r\nHost: x\r\n\r\n`)).toMatch(/^HTTP\/1\.1 403 /);
    expect(await raw(`CONNECT localhost:${upstreamPort + 1} HTTP/1.1\r\nHost: x\r\n\r\n`)).toMatch(/^HTTP\/1\.1 403 /);
    expect(await raw("CONNECT nonsense HTTP/1.1\r\nHost: x\r\n\r\n")).toMatch(/^HTTP\/1\.1 (400|403) /);
    expect(log).toContain("deny CONNECT example.com:443");
  });

  it("takes an entry at port 80, the http default, as that port", async () => {
    const lines: string[] = [];
    const server = await startEgressProxy({ port: 0, allow: ["example.com:80"], log: (line) => lines.push(line) });
    server.close();
    await expect(startEgressProxy({ port: 0, allow: ["example.com:x"] })).rejects.toThrow(/invalid egress allowlist entry/);
    expect(await raw("CONNECT example.com:443 HTTP/1.1\r\nHost: x\r\n\r\n")).toMatch(/^HTTP\/1\.1 403 /);
    expect(await raw("CONNECT localhost:80 HTTP/1.1\r\nHost: x\r\n\r\n")).toMatch(/^HTTP\/1\.1 403 /);
    expect(log).toContain("deny CONNECT localhost:80");
  });

  it("forwards a plain HTTP request to an allowlisted host and port, and refuses others", async () => {
    const get = (url: string) => new Promise<{ status: number; body: string }>((resolve, reject) => {
      request({ host: "127.0.0.1", port: proxyPort, method: "GET", path: url, headers: { host: "proxy", "proxy-authorization": "Basic c2VjcmV0" } }, (res) => {
        let body = "";
        res.setEncoding("utf8").on("data", (chunk: string) => { body += chunk; }).on("end", () => resolve({ status: res.statusCode!, body }));
      }).on("error", reject).end();
    });
    expect(await get(`http://localhost:${upstreamPort}/plain?q=1`)).toEqual({ status: 200, body: "upstream GET /plain?q=1 -" });
    expect((await get("http://example.com/")).status).toBe(403);
    expect((await get(`http://127.0.0.1:${upstreamPort}/`)).status).toBe(403);
    // Not a proxy request at all.
    expect((await get("/relative")).status).toBe(400);
  });
});
