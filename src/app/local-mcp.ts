import type { IncomingMessage, ServerResponse } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { repository } from "./config.js";

// Local mode's MCP endpoint: the agents on this machine ask for a review and read how reviews went. It answers on the
// loopback address only, and refuses any Host but its own, so a web page cannot reach it through DNS rebinding.

export interface LocalMcp {
  /** The configured repositories: the only ones a review may be asked for. */
  repositories(): string[];
  /** Queues a review of the pull request's current head; resolves once it is accepted. */
  review(repo: string, pr: number, full: boolean): Promise<{ headSha: string }>;
  /** The reviews this server knows of, newest first. */
  reviews(): Promise<{ id: string; repo: string; pr: number; headSha: string; status: string; reason?: string }[]>;
}

const repo = repository.describe("owner/name, one of the server's configured repositories");
const text = (value: unknown) => ({ content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 1) }] });

function server(local: LocalMcp): McpServer {
  const mcp = new McpServer({ name: "leveret-local", version: "0.10.0" });
  mcp.registerTool("review_pull_request", {
    description: "Queue a Leveret review of a pull request's current head. It publishes on GitHub as the local account does (a comment review, or a pending draft). Poll review_status for the outcome.",
    inputSchema: { repo, pr: z.number().int().positive(), full: z.boolean().optional().describe("review the whole change, not only what changed since the last review") },
  }, async ({ repo, pr, full }) => {
    // only what the person chose to review: a local process cannot point the account at any repository
    if (!local.repositories().some((name) => name.toLowerCase() === repo.toLowerCase())) {
      return { ...text(`${repo} is not one of the configured repositories`), isError: true };
    }
    const queued = await local.review(repo, pr, full ?? false);
    return text(`queued: ${repo}#${pr} at ${queued.headSha}`);
  });
  mcp.registerTool("review_status", {
    description: "The reviews this Leveret server ran or runs, newest first, optionally only one repository's or pull request's.",
    inputSchema: { repo: repo.optional(), pr: z.number().int().positive().optional() },
  }, async ({ repo, pr }) => {
    const reviews = (await local.reviews()).filter((review) =>
      (!repo || review.repo.toLowerCase() === repo.toLowerCase()) && (pr === undefined || review.pr === pr));
    return text(reviews.slice(0, 50).map(({ id, repo, pr, headSha, status, reason }) => ({ id, repo, pr, headSha, status, ...(reason ? { reason } : {}) })));
  });
  return mcp;
}

/** The Host headers this machine's own clients send. */
export const localHosts = (port: number): string[] => [`127.0.0.1:${port}`, `localhost:${port}`];

/** Answers one request on `/mcp`, statelessly: each request gets its own server and transport. */
export async function handleLocalMcp(local: LocalMcp, port: number, req: IncomingMessage, res: ServerResponse): Promise<void> {
  // a browser sends Origin on every cross-site POST; an agent's MCP client sends none
  if (req.headers.origin !== undefined) {
    res.writeHead(403).end();
    return;
  }
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableDnsRebindingProtection: true,
    allowedHosts: localHosts(port),
  });
  const mcp = server(local);
  res.on("close", () => {
    void transport.close();
    void mcp.close();
  });
  await mcp.connect(transport);
  await transport.handleRequest(req, res);
}
