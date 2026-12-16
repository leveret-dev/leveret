#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { context } from "./context.js";
import { loadContract } from "./prompts.js";
import { learn, LEARNING_AREAS, learningAreas, memoryList, remember } from "./memory.js";

const server = new McpServer({ name: "leveret", version: "0.1.0" });

server.registerTool(
  "context",
  {
    description:
      "Prioritization context for reviewing a change — NOT findings: 12-month git " +
      "churn and last-touched date per file. A high-churn file deserves the deepest " +
      "review; use this to decide where to dig before reading code.",
    inputSchema: {
      repo: z.string().describe("absolute path to the repo"),
      files: z.array(z.string()).describe("repo-relative files to profile"),
    },
  },
  async (args) => ({
    content: [{ type: "text", text: JSON.stringify(await context(args), null, 1) }],
  }),
);

server.registerTool(
  "remember",
  {
    description:
      "Persist a graded verdict to the repo's review memory (.leveret/memory.jsonl) so " +
      "the finding class never re-surfaces ungraded. Grades: priced-noise (true but the " +
      "repo prices fixing it at zero) or false-positive (the claim is wrong). Only drops " +
      "are stored — actionable findings are reported, not remembered. The fp may use a glob.",
    inputSchema: {
      repo: z.string().describe("absolute path to the reviewed repo"),
      fp: z.string().describe("fingerprint: source/RULE/path-or-glob, e.g. security/missing-auth/src/admin/**"),
      grade: z.enum(["priced-noise", "false-positive"]),
      reason: z.string().describe("why this class is priced or false — mandatory, auditable"),
      author: z.string().optional().describe("who graded (agent id or human)"),
    },
  },
  async (args) => ({
    content: [{ type: "text", text: JSON.stringify(await remember(args), null, 1) }],
  }),
);

server.registerTool(
  "memory",
  {
    description:
      "List the repo's review-memory entries (fingerprints with grade and reason, and " +
      "conventions). Repeated same-rule entries under one subtree are candidates for " +
      "one glob memory.",
    inputSchema: {
      repo: z.string().describe("absolute path to the reviewed repo"),
    },
  },
  async (args) => ({
    content: [{ type: "text", text: JSON.stringify(await memoryList(args), null, 1) }],
  }),
);

server.registerTool(
  "learn",
  {
    description:
      "Persist a human-taught convention to the repo's review memory: free-text " +
      "teaching sourced from feedback on a finding (a maintainer reply, an explicit " +
      "instruction). Conventions are injected into the review/verify prompts, where " +
      "they both suppress priced classes and RAISE findings that violate them; they " +
      "are never matched mechanically and never garbage-collected — a human retires " +
      "one by deleting its line. Always attribute: author is the human whose ruling " +
      "this is, not the agent relaying it.",
    inputSchema: {
      repo: z.string().describe("absolute path to the reviewed repo"),
      text: z.string().describe("the ruling, in the human's words"),
      author: z.string().describe("the human who taught it (e.g. GitHub login)"),
      area: z.enum(learningAreas).optional().describe(`what the ruling is about: ${learningAreas.map((area) => `${area} (${LEARNING_AREAS[area].covers})`).join("; ")}`),
      scope: z.array(z.string()).optional().describe("path globs bounding the ruling, only when it is about one component or kind of file"),
    },
  },
  async (args) => ({
    content: [{ type: "text", text: JSON.stringify(await learn(args), null, 1) }],
  }),
);

server.registerPrompt(
  "review",
  {
    description:
      "Contract for the read-only review agent: gather context, diff and " +
      "cross-file blast radius, run every lens, emit falsifiable concerns as JSON.",
    argsSchema: { repo: z.string(), base: z.string() },
  },
  async ({ repo, base }) => ({
    messages: [
      { role: "user", content: { type: "text", text: await loadContract("review", { repo, base }) } },
    ],
  }),
);

server.registerPrompt(
  "verify",
  {
    description:
      "Contract for the adversarial verification agent: refute-or-evidence every " +
      "concern and lead, grade actionable / priced-noise / false-positive, persist " +
      "drops via remember, report only what survives.",
    argsSchema: { repo: z.string(), base: z.string() },
  },
  async ({ repo, base }) => ({
    messages: [
      { role: "user", content: { type: "text", text: await loadContract("verify", { repo, base }) } },
    ],
  }),
);

await server.connect(new StdioServerTransport());
