import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema, type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { Value } from "typebox/value";
import { executeWithEvidence, phaseSubmissionTool, type LeveretTool, type PhaseSubmission, type ToolOutcome } from "./tools.js";

export interface LeveretMcpOptions<T = unknown> {
  tools: LeveretTool[];
  submission?: PhaseSubmission<T>;
  onSubmit?: (value: T) => void;
  onToolOutcome?: (evidenceId: string, outcome: ToolOutcome) => void;
}

export interface LeveretMcp {
  url: string;
  token: string;
  close(): Promise<void>;
}

function toolError(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

/** Serves Leveret's tools over streamable HTTP on 127.0.0.1, one stateless MCP server per request, behind a per-server bearer token. */
export async function startLeveretMcp<T>(options: LeveretMcpOptions<T>): Promise<LeveretMcp> {
  const token = randomBytes(32).toString("hex");
  const expected = Buffer.from(`Bearer ${token}`);
  const submit = options.submission ? phaseSubmissionTool(options.submission, (value) => options.onSubmit?.(value)) : undefined;
  const tools = new Map([...options.tools, ...(submit ? [submit] : [])].map((tool) => [tool.name, tool]));
  // MCP passes no tool-call id, so evidence ids are minted here.
  let counter = 0;
  const open = new Set<Server>();

  function mcpServer(): Server {
    const server = new Server({ name: "leveret", version: "0.1.0" }, { capabilities: { tools: {} } });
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
        return { content: (await executeWithEvidence(tool, params, { evidenceId, signal: extra.signal }, options.onToolOutcome)).content };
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
    http.listen(0, "127.0.0.1", () => resolve());
  });
  const { port } = http.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/mcp`,
    token,
    async close() {
      await Promise.allSettled([...open].map((server) => server.close()));
      http.closeAllConnections();
      await new Promise<void>((resolve) => http.close(() => resolve()));
    },
  };
}
