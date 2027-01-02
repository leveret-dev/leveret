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
  upstream = createServer((req, res) => res.end(`upstream ${req.method} ${req.url} ${req.headers.host} ${req.headers["proxy-authorization"] ?? "-"}`));
  await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  upstreamPort = (upstream.address() as AddressInfo).port;
  // `localhost` is allowlisted at the upstream's port, 127.0.0.1 only at 443.
  proxy = await startEgressProxy({ port: 0, allow: [`LOCALHOST:${upstreamPort}`, "127.0.0.1"], log: (line) => log.push(line) });
  proxyPort = (proxy.address() as AddressInfo).port;
});
afterAll(() => { proxy?.close(); upstream?.close(); });

/** Sends raw bytes to the proxy and returns everything it answers until it closes or `until` matches. */
function raw(text: string, until = /\r\n\r\n[\s\S]*upstream|^HTTP\/1\.1 [45]\d\d[\s\S]*\r\n\r\n/, port = proxyPort): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, "127.0.0.1");
    let data = "";
    socket.setEncoding("utf8").on("data", (chunk: string) => {
      data += chunk;
      if (until.test(data)) { socket.destroy(); resolve(data); }
    });
    socket.on("end", () => resolve(data)).on("error", reject);
    socket.write(text);
  });
}

/** A minimal TLS ClientHello record carrying `extensions` (type, body). */
function hello(extensions: Array<[number, Buffer]>): Buffer {
  const u16 = (n: number) => Buffer.from([n >> 8, n & 0xff]);
  const ext = Buffer.concat(extensions.map(([type, body]) => Buffer.concat([u16(type), u16(body.length), body])));
  const body = Buffer.concat([Buffer.from([3, 3]), Buffer.alloc(32), Buffer.from([0]), u16(2), Buffer.from([0x13, 0x01]), Buffer.from([1, 0]), u16(ext.length), ext]);
  const handshake = Buffer.concat([Buffer.from([1, 0, body.length >> 8, body.length & 0xff]), body]);
  return Buffer.concat([Buffer.from([0x16, 3, 1]), u16(handshake.length), handshake]);
}
/** A server_name extension body naming `host`. */
function sni(host: string): Buffer {
  const name = Buffer.from(host);
  return Buffer.concat([Buffer.from([0, name.length + 3, 0, 0, name.length]), name]);
}

describe("ClientHello server name", () => {
  it("reads the server name, and refuses a hello with Encrypted Client Hello or two server names", () => {
    expect(clientHelloServerName(hello([[0x000a, Buffer.from([0, 0])], [0x0000, sni("chatgpt.com")]]))).toBe("chatgpt.com");
    // ECH: the outer name is only a cover for the encrypted one.
    expect(clientHelloServerName(hello([[0x0000, sni("chatgpt.com")], [0xfe0d, Buffer.alloc(8)]]))).toBeUndefined();
    expect(clientHelloServerName(hello([[0x0000, sni("chatgpt.com")], [0x0000, sni("discord.com")]]))).toBeUndefined();
    expect(clientHelloServerName(hello([[0x000a, Buffer.from([0, 0])]]))).toBeUndefined();
    const whole = hello([[0x0000, sni("chatgpt.com")]]);
    expect(clientHelloServerName(whole.subarray(0, whole.length - 1))).toBeNull();
  });
});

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

      /** Sends CONNECT and `parts`, each in its own write; resolves with what the upstream received, once it closes. */
      const raw = (parts: Buffer[]) => new Promise<Buffer>((resolve) => {
        const before = received.length;
        const socket = connect((tunnelProxy.address() as AddressInfo).port, "127.0.0.1", async () => {
          for (const part of parts) { socket.write(part); await new Promise((r) => setTimeout(r, 20)); }
        });
        socket.on("data", () => {}).on("error", () => {}).on("close", () => resolve(Buffer.concat(received.slice(before))));
      });
      const connectLine = Buffer.from(`CONNECT localhost:${port} HTTP/1.1\r\nHost: x\r\n\r\n`);
      const named = hello([[0x0000, sni("localhost")]]);
      // The hello in the CONNECT request's own packet (the server's `head`), and a hello split across writes.
      expect(await raw([Buffer.concat([connectLine, named])])).toEqual(named);
      expect(await raw([connectLine, named.subarray(0, 7), named.subarray(7)])).toEqual(named);
      expect(await raw([connectLine, hello([[0x0000, sni("localhost")], [0xfe0d, Buffer.alloc(8)]])])).toHaveLength(0);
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
    const port = (server.address() as AddressInfo).port;
    const status = /^HTTP\/1\.1 \d+ .*\r\n\r\n/;
    expect(await raw("CONNECT example.com:80 HTTP/1.1\r\nHost: x\r\n\r\n", status, port)).toMatch(/^HTTP\/1\.1 200 /);
    expect(await raw("CONNECT example.com:443 HTTP/1.1\r\nHost: x\r\n\r\n", status, port)).toMatch(/^HTTP\/1\.1 403 /);
    server.close();
    await expect(startEgressProxy({ port: 0, allow: ["example.com:x"] })).rejects.toThrow(/invalid egress allowlist entry/);
    expect(await raw("CONNECT example.com:443 HTTP/1.1\r\nHost: x\r\n\r\n")).toMatch(/^HTTP\/1\.1 403 /);
    expect(await raw("CONNECT localhost:80 HTTP/1.1\r\nHost: x\r\n\r\n")).toMatch(/^HTTP\/1\.1 403 /);
    expect(log).toContain("deny CONNECT localhost:80");
  });

  it("forwards plain HTTP to an allowlisted IPv6 address", async () => {
    const upstream = createServer((_req, res) => res.end("upstream"));
    await new Promise<void>((resolve, reject) => upstream.listen(0, "::1", resolve).once("error", reject));
    const authority = `[::1]:${(upstream.address() as AddressInfo).port}`;
    const proxy = await startEgressProxy({ port: 0, allow: [authority] });
    try {
      const reply = await raw(`GET http://${authority}/v1 HTTP/1.1\r\nHost: ${authority}\r\nConnection: close\r\n\r\n`, undefined, (proxy.address() as AddressInfo).port);
      expect(reply).toMatch(/^HTTP\/1\.1 200 /);
      expect(reply).toContain("upstream");
    } finally {
      proxy.close();
      upstream.close();
    }
  });

  it("forwards a plain HTTP request to an allowlisted host and port, and refuses others", async () => {
    const get = (url: string) => new Promise<{ status: number; body: string }>((resolve, reject) => {
      request({ host: "127.0.0.1", port: proxyPort, method: "GET", path: url, headers: { host: "proxy", "proxy-authorization": "Basic c2VjcmV0" } }, (res) => {
        let body = "";
        res.setEncoding("utf8").on("data", (chunk: string) => { body += chunk; }).on("end", () => resolve({ status: res.statusCode!, body }));
      }).on("error", reject).end();
    });
    expect(await get(`http://localhost:${upstreamPort}/plain?q=1`)).toEqual({ status: 200, body: `upstream GET /plain?q=1 localhost:${upstreamPort} -` });
    expect((await get("http://example.com/")).status).toBe(403);
    expect((await get(`http://127.0.0.1:${upstreamPort}/`)).status).toBe(403);
    // An upstream that drops mid-body: the client sees the response fail, not a hang.
    const dropping = createTcpServer((socket) => socket.once("data", () => socket.end("HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\npartial", () => socket.destroy())));
    await new Promise<void>((resolve) => dropping.listen(0, "127.0.0.1", resolve));
    const dropPort = (dropping.address() as AddressInfo).port;
    const dropProxy = await startEgressProxy({ port: 0, allow: [`localhost:${dropPort}`] });
    try {
      const outcome = await new Promise<string>((resolve) => {
        request({ host: "127.0.0.1", port: (dropProxy.address() as AddressInfo).port, path: `http://localhost:${dropPort}/` }, (res) => {
          res.on("data", () => {}).on("end", () => resolve("complete")).on("error", () => resolve("failed")).on("aborted", () => resolve("failed"));
        }).on("error", () => resolve("failed")).end();
      });
      expect(outcome).toBe("failed");
    } finally {
      dropProxy.close();
      dropping.close();
    }
    // Not a proxy request at all.
    expect((await get("/relative")).status).toBe(400);
  });
});
