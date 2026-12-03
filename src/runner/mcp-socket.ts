import { request } from "node:http";
import { Readable } from "node:stream";
import type { FetchLike } from "@modelcontextprotocol/sdk/shared/transport.js";

/** Origin used for MCP URLs whose transport is a Unix socket; the host part is ignored. */
export const MCP_SOCKET_URL = "http://leveret/mcp";

/** A fetch that sends every request to an HTTP server on a Unix socket. */
export function unixSocketFetch(socketPath: string): FetchLike {
  return (input, init = {}) => new Promise<Response>((resolve, reject) => {
    const url = new URL(String(input));
    const req = request({
      socketPath,
      path: `${url.pathname}${url.search}`,
      method: init.method ?? "GET",
      headers: Object.fromEntries(new Headers(init.headers)),
      signal: init.signal ?? undefined,
    }, (res) => {
      const headers = new Headers();
      for (const [name, value] of Object.entries(res.headers)) {
        for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) headers.append(name, item);
      }
      const status = res.statusCode ?? 500;
      const empty = status === 204 || status === 304 || init.method === "HEAD";
      if (empty) res.resume();
      resolve(new Response(empty ? null : (Readable.toWeb(res) as ReadableStream<Uint8Array>), { status, headers }));
    });
    req.on("error", reject);
    req.end(init.body === undefined || init.body === null ? undefined : (init.body as string | Uint8Array));
  });
}
