#!/usr/bin/env node
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

// The harness and Leveret own the real deadline; this only lifts the SDK's 60s default for long scans.
const CALL_TIMEOUT_MS = 60 * 60_000;

// Bridges a stdio-only harness to the HTTP server started by startLeveretMcp.
const url = process.env.LEVERET_MCP_URL;
const token = process.env.LEVERET_MCP_TOKEN;
if (!url || !token) {
  process.stderr.write("leveret-mcp-stdio: LEVERET_MCP_URL and LEVERET_MCP_TOKEN are required\n");
  process.exit(2);
}

const client = new Client({ name: "leveret-mcp-stdio", version: "0.1.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(url), {
  requestInit: { headers: { authorization: `Bearer ${token}` } },
}));
const server = new Server({ name: "leveret", version: "0.1.0" }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, (request, extra) => client.listTools(request.params, { signal: extra.signal }));
server.setRequestHandler(CallToolRequestSchema, (request, extra) => client.callTool(request.params, undefined, { signal: extra.signal, timeout: CALL_TIMEOUT_MS }));
server.onclose = () => void client.close();
await server.connect(new StdioServerTransport());
