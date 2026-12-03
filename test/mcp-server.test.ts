import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { materializeChangeEvidence } from "../src/change-evidence.js";
import { startLeveretMcp, type LeveretMcp } from "../src/runner/mcp-server.js";
import { MCP_SOCKET_URL, unixSocketFetch } from "../src/runner/mcp-socket.js";
import { buildLeveretTools, zodPhaseSubmission, type LeveretTool, type LeveretToolsBundle } from "../src/runner/tools.js";

const root = mkdtempSync(join(tmpdir(), "leveret-mcp-server-"));
const repo = join(root, "repo");
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: "Leveret Test",
  GIT_AUTHOR_EMAIL: "leveret@example.invalid",
  GIT_COMMITTER_NAME: "Leveret Test",
  GIT_COMMITTER_EMAIL: "leveret@example.invalid",
};
const git = (args: string[]) => execFileSync("git", args, { cwd: repo, env, encoding: "utf8" }).trim();

const throwing: LeveretTool = {
  name: "test_throw",
  description: "Always fails.",
  inputSchema: { type: "object", properties: { reason: { type: "string" } }, required: ["reason"] } as never,
  async execute(params, ctx) {
    thrownUnder.push(ctx.evidenceId);
    throw new Error(`boom: ${(params as { reason: string }).reason}`);
  },
};

let bundle: LeveretToolsBundle;
let mcp: LeveretMcp;
const submitted: unknown[] = [];
const thrownUnder: string[] = [];

async function connect(token = mcp.token): Promise<Client> {
  const client = new Client({ name: "leveret-test", version: "0.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(MCP_SOCKET_URL), {
    fetch: unixSocketFetch(mcp.socketPath),
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  }));
  return client;
}

function firstText(result: { content: unknown }): string {
  return (result.content as Array<{ text: string }>).map((item) => item.text).join("\n");
}

beforeAll(async () => {
  mkdirSync(repo);
  git(["init", "-b", "main"]);
  writeFileSync(join(repo, "a.txt"), "one\n");
  git(["add", "--", "."]);
  git(["-c", "commit.gpgsign=false", "commit", "-m", "base"]);
  const base = git(["rev-parse", "HEAD"]);
  writeFileSync(join(repo, "a.txt"), "two\n");
  git(["-c", "commit.gpgsign=false", "commit", "-am", "head"]);
  const evidence = await materializeChangeEvidence(repo, base, join(root, "change-evidence.v1.json"));
  bundle = await buildLeveretTools({
    repo, base, profilePath: join(repo, ".trusted-profile.yml"), rulesRoot: repo, memoryRepo: repo,
    graphLive: false, sandboxed: false, evidence,
  });
  mcp = await startLeveretMcp({
    tools: [...bundle.tools, throwing],
    submission: zodPhaseSubmission(z.object({ concerns: z.array(z.string()) }).strict()),
    onSubmit: (value) => submitted.push(value),
    socketPath: join(root, "mcp.sock"),
  });
}, 30_000);

afterAll(async () => {
  try {
    await mcp?.close();
    expect(existsSync(join(root, "mcp.sock"))).toBe(false);
  } finally {
    try {
      await bundle?.close();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

describe("Leveret MCP server", () => {
  it("listens on the Unix socket and lists the shared tools plus the submission tool", async () => {
    expect(statSync(mcp.socketPath).isSocket()).toBe(true);
    const client = await connect();
    try {
      const names = (await client.listTools()).tools.map((tool) => tool.name);
      expect(names).toEqual(expect.arrayContaining([...bundle.capabilities.tool_inventory, "test_throw", "leveret_submit_phase"]));
      expect(names).toHaveLength(bundle.capabilities.tool_inventory.length + 2);
    } finally {
      await client.close();
    }
  });

  it("lets only the harness's user connect: mode 0600, handed to the container user when given", async () => {
    expect(statSync(mcp.socketPath).mode & 0o777).toBe(0o600);
    if (process.getuid!() !== 0) return;
    const owned = await startLeveretMcp({ tools: [], socketPath: join(root, "owned.sock"), owner: { uid: 10001, gid: 10001 } });
    try {
      expect(statSync(owned.socketPath)).toMatchObject({ uid: 10001, gid: 10001 });
    } finally {
      await owned.close();
    }
  });

  it("stops listening and removes the socket when handing it to its owner fails", async () => {
    const socketPath = join(root, "unowned.sock");
    // No such uid: chown fails as it would for a user without the right to hand the socket over.
    await expect(startLeveretMcp({ tools: [], socketPath, owner: { uid: 2 ** 32, gid: 2 ** 32 } })).rejects.toThrow();
    expect(existsSync(socketPath)).toBe(false);
  });

  it("refuses a socket path longer than a Unix socket address holds, naming the path", async () => {
    const long = join(root, "x".repeat(120), "p1.sock");
    await expect(startLeveretMcp({ tools: [], socketPath: long })).rejects.toThrow(/MCP socket path is \d+ bytes, over 100: .*p1\.sock/);
  });

  it("rejects requests without the bearer token", async () => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
    const post = unixSocketFetch(mcp.socketPath);
    expect((await post(MCP_SOCKET_URL, { method: "POST", headers, body })).status).toBe(401);
    expect((await post(MCP_SOCKET_URL, { method: "POST", headers: { ...headers, authorization: "Bearer wrong" }, body })).status).toBe(401);
    expect((await post(MCP_SOCKET_URL, { method: "POST", headers: { ...headers, authorization: `Bearer ${mcp.token}x` }, body })).status).toBe(401);
    await expect(connect("wrong")).rejects.toThrow();
  });

  it("prefixes tool results with a server-minted evidence id", async () => {
    const client = await connect();
    try {
      const result = await client.callTool({ name: "leveret_diff", arguments: { kind: "manifest" } });
      expect(result.isError).toBeFalsy();
      const text = firstText(result);
      const id = /^evidence_id: (ev-\d+-[0-9a-f]+)\n/.exec(text)?.[1];
      expect(id).toBeDefined();
      expect(text).toContain("a.txt");
      const again = await client.callTool({ name: "leveret_diff", arguments: { kind: "manifest" } });
      expect(again.isError).toBeFalsy();
      const second = /^evidence_id: (ev-\d+-[0-9a-f]+)\n/.exec(firstText(again))?.[1];
      expect(second).toBeDefined();
      expect(second).not.toBe(id);
    } finally {
      await client.close();
    }
  });

  it("rejects arguments that do not match the tool schema", async () => {
    const client = await connect();
    try {
      const result = await client.callTool({ name: "leveret_diff", arguments: {} });
      expect(result.isError).toBe(true);
      expect(firstText(result)).toMatch(/invalid arguments for leveret_diff/);
    } finally {
      await client.close();
    }
  });

  it("accepts a valid phase submission and returns a tool error for an invalid one", async () => {
    const client = await connect();
    try {
      const invalid = await client.callTool({ name: "leveret_submit_phase", arguments: { concerns: [1] } });
      expect(invalid.isError).toBe(true);
      expect(firstText(invalid)).toMatch(/expected string/i);
      expect(submitted).toEqual([]);
      const valid = await client.callTool({ name: "leveret_submit_phase", arguments: { concerns: ["x"] } });
      expect(valid.isError).toBeFalsy();
      expect(submitted).toEqual([{ concerns: ["x"] }]);
    } finally {
      await client.close();
    }
  });

  it("turns a throwing tool into a tool error and keeps serving", async () => {
    const client = await connect();
    try {
      const failed = await client.callTool({ name: "test_throw", arguments: { reason: "nope" } });
      expect(failed.isError).toBe(true);
      expect(firstText(failed)).toBe("boom: nope");
      expect(thrownUnder.at(-1)).toMatch(/^ev-\d+-[0-9a-f]+$/);
      const ok = await client.callTool({ name: "leveret_memory", arguments: {} });
      expect(ok.isError).toBeFalsy();
      expect(firstText(ok)).toMatch(/^evidence_id: ev-/);
    } finally {
      await client.close();
    }
  });
});

describe("leveret-mcp-stdio", () => {
  it("forwards the tool list and tool calls to the socket server", async () => {
    const client = new Client({ name: "leveret-test", version: "0.0.0" });
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: [join(process.cwd(), "node_modules/tsx/dist/cli.mjs"), join(process.cwd(), "src/runner/mcp-stdio-proxy.ts")],
      env: { PATH: process.env.PATH ?? "", LEVERET_MCP_SOCKET: mcp.socketPath, LEVERET_MCP_TOKEN: mcp.token },
      stderr: "pipe",
    }));
    try {
      const direct = await connect();
      const expected = (await direct.listTools()).tools;
      await direct.close();
      expect((await client.listTools()).tools).toEqual(expected);
      const result = await client.callTool({ name: "leveret_memory", arguments: {} });
      expect(firstText(result)).toMatch(/^evidence_id: ev-/);
    } finally {
      await client.close();
    }
  });
});
