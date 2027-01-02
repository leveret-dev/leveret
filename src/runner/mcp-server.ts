import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { chmod, chown, rm } from "node:fs/promises";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema, type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { Value } from "typebox/value";
import { executeWithEvidence, phaseSubmissionTool, type LeveretTool, type PhaseSubmission } from "./tools.js";

export interface LeveretMcpOptions<T = unknown> {
  tools: LeveretTool[];
  submission?: PhaseSubmission<T>;
  onSubmit?: (value: T) => void;
  /** Unix socket to listen on; it is mounted into the harness container, so no network path to the host is needed. */
  socketPath: string;
  /** The harness's user, when it is not the host user (`Container.owner`): the socket is handed to it. */
  owner?: { uid: number; gid: number };
  /** The bearer token, when a session resumes on the endpoint it had; otherwise a new one. */
  token?: string;
}

export interface LeveretMcp {
  socketPath: string;
  token: string;
  close(): Promise<void>;
}

function toolError(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

/** Serves Leveret's tools over streamable HTTP on a Unix socket, one stateless MCP server per request, behind a per-server bearer token. */
/** A Unix socket address holds about 108 bytes (104 on macOS); longer paths fail with an obscure EINVAL. */
const MAX_SOCKET_PATH = 100;

export async function startLeveretMcp<T>(options: LeveretMcpOptions<T>): Promise<LeveretMcp> {
  const bytes = Buffer.byteLength(options.socketPath);
  if (bytes > MAX_SOCKET_PATH) throw new Error(`MCP socket path is ${bytes} bytes, over ${MAX_SOCKET_PATH}: ${options.socketPath}; set TMPDIR to a shorter directory`);
  const token = options.token ?? randomBytes(32).toString("hex");
  const expected = Buffer.from(`Bearer ${token}`);
  const submit = options.submission ? phaseSubmissionTool(options.submission, (value) => options.onSubmit?.(value)) : undefined;
  const tools = new Map([...options.tools, ...(submit ? [submit] : [])].map((tool) => [tool.name, tool]));
  // MCP passes no tool-call id, so evidence ids are minted here.
  let counter = 0;
  const open = new Set<Server>();

  function mcpServer(): Server {
    const server = new Server({ name: "leveret", version: "0.10.0" }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, () => ({
      // MCP requires an object-typed input schema; a union of object schemas stays valid with it.
      tools: [...tools.values()].map((tool) => ({ name: tool.name, description: tool.description, inputSchema: { ...tool.inputSchema, type: "object" as const } })),
    }));
    server.setRequestHandler(CallToolRequestSchema, async (request, extra): Promise<CallToolResult> => {
      const tool = tools.get(request.params.name);
      if (!tool) return toolError(`unknown tool: ${request.params.name}`);
      const params = request.params.arguments ?? {};
      try {
        if (tool === submit) return { content: (await submit.execute(params, { evidenceId: "phase-submission", signal: extra.signal })).content };
        const invalid = Value.Errors(tool.inputSchema, params)[0];
        if (invalid) return toolError(`invalid arguments for ${tool.name}: ${invalid.instancePath || "/"} ${invalid.message}`);
        const evidenceId = `ev-${++counter}-${randomBytes(3).toString("hex")}`;
        return { content: (await executeWithEvidence(tool, params, { evidenceId, signal: extra.signal })).content };
      } catch (error) {
        return toolError(error instanceof Error ? error.message : String(error));
      }
    });
    return server;
  }

  const http = createServer(async (req, res) => {
    const auth = Buffer.from(req.headers.authorization ?? "");
    if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
      res.writeHead(401, { "content-type": "application/json", "www-authenticate": "Bearer" }).end('{"error":"unauthorized"}');
      return;
    }
    const server = mcpServer();
    open.add(server);
    res.on("close", () => {
      open.delete(server);
      void server.close();
    });
    try {
      await server.connect(new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true }));
      await (server.transport as StreamableHTTPServerTransport).handleRequest(req, res);
    } catch {
      if (!res.headersSent) res.writeHead(500).end();
    }
  });
  await new Promise<void>((resolve, reject) => {
    http.once("error", reject);
    http.listen(options.socketPath, () => resolve());
  });
  const close = async () => {
    await Promise.allSettled([...open].map((server) => server.close()));
    http.closeAllConnections();
    await new Promise<void>((resolve) => http.close(() => resolve()));
    await rm(options.socketPath, { force: true });
  };
  try {
    // Only the harness's user may connect (the host user's, or `owner`); the bearer token guards it as well.
    await chmod(options.socketPath, 0o600);
    if (options.owner) await chown(options.socketPath, options.owner.uid, options.owner.gid);
  } catch (error) {
    await close();
    throw error;
  }
  return { socketPath: options.socketPath, token, close };
}
