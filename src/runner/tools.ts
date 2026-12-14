import { Type, type Static, type TSchema } from "typebox";
import { createHash } from "node:crypto";
import { isAbsolute, relative, resolve } from "node:path";
import { readFile, readdir, realpath } from "node:fs/promises";
import type { ChangeEvidence } from "../change-evidence.js";
import { context } from "../context.js";
import { run, safeChildEnvironment, type ExecResult } from "../exec.js";

/** A failed ripgrep call, naming a missing binary instead of an empty `rc=-1`. */
const rgFailure = (cmd: string, result: ExecResult) =>
  result.code === -1 && !result.signal && !result.timedOut
    ? "ripgrep (rg) is not installed on the Leveret host; use leveret_ls and leveret_read instead"
    : `${cmd} rc=${result.code}: ${result.stderr.slice(0, 500)}`;
import { memoryList } from "../memory.js";
import type { SerenaBridge } from "./serena.js";
import { z } from "zod";
import { pathIsInside } from "../path.js";

function json(value: unknown, details: Record<string, unknown> = {}) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 1) }], details };
}

function text(value: string, details: Record<string, unknown> = {}) {
  return { content: [{ type: "text" as const, text: value }], details };
}
async function jailedPath(root: string, requested = "."): Promise<string> {
  if (isAbsolute(requested)) throw new Error("tool paths must be relative to the reviewed checkout");
  const canonicalRoot = await realpath(root);
  const canonical = await realpath(resolve(root, requested));
  if (!pathIsInside(canonicalRoot, canonical)) throw new Error("tool path escapes the reviewed checkout");
  return canonical;
}

export interface ToolOutcome {
  timedOut: boolean;
  nonzeroExit: boolean;
}

export interface ToolResult {
  content: Array<{ type: "text"; text: string }>;
  details: Record<string, unknown>;
}

export interface ToolContext {
  evidenceId: string;
  signal?: AbortSignal;
}

/** A harness-neutral tool: the MCP server lists and calls it. */
export interface LeveretTool<T extends TSchema = TSchema> {
  name: string;
  description: string;
  inputSchema: T;
  execute(params: Static<T>, ctx: ToolContext): Promise<ToolResult>;
}

function tool<T extends TSchema>(definition: LeveretTool<T>): LeveretTool {
  return definition as unknown as LeveretTool;
}

class ToolExecutionError extends Error {
  constructor(message: string, readonly timedOut = false) {
    super(message);
  }
}
export const PHASE_SUBMISSION_TOOL = "leveret_submit_phase";

export interface PhaseSubmission<T = unknown> {
  parameters: TSchema;
  parse(value: unknown): T;
}

export function zodPhaseSubmission<T>(schema: z.ZodType<T>): PhaseSubmission<T>;
export function zodPhaseSubmission<Input, Output>(
  schema: z.ZodType<Input>,
  parse: (value: unknown) => Output,
): PhaseSubmission<Output>;
export function zodPhaseSubmission(
  schema: z.ZodType,
  parse: (value: unknown) => unknown = (value) => schema.parse(value),
): PhaseSubmission {
  return {
    parameters: z.toJSONSchema(schema, { target: "draft-07", io: "input" }) as TSchema,
    parse,
  };
}

export function phaseSubmissionTool<T>(
  submission: PhaseSubmission<T>,
  accept: (value: T) => void,
): LeveretTool {
  return tool({
    name: PHASE_SUBMISSION_TOOL,
    description: "Submit the completed phase result. This is the terminal output channel; call it once after all required evidence and accounting are complete.",
    inputSchema: submission.parameters,
    async execute(params) {
      accept(submission.parse(params));
      return text("Phase result accepted.");
    },
  });
}

/** Runs a tool, reports its outcome under `ctx.evidenceId`, and prefixes the result with that id. */
export async function executeWithEvidence(
  leveretTool: LeveretTool,
  params: unknown,
  ctx: ToolContext,
  onOutcome?: (evidenceId: string, outcome: ToolOutcome) => void,
): Promise<ToolResult> {
  try {
    const result = await leveretTool.execute(params, ctx);
    const details = result.details as { timedOut?: unknown; nonzeroExit?: unknown } | undefined;
    const timedOut = details?.timedOut === true;
    onOutcome?.(ctx.evidenceId, { timedOut, nonzeroExit: details?.nonzeroExit === true });
    return {
      ...result,
      content: [{ type: "text" as const, text: `evidence_id: ${ctx.evidenceId}` }, ...result.content],
    };
  } catch (error) {
    onOutcome?.(ctx.evidenceId, { timedOut: error instanceof ToolExecutionError && error.timedOut, nonzeroExit: false });
    throw error;
  }
}

/**
 * Read-only tools whose result depends only on their arguments and the pinned checkout (#181). LSP lookups are not
 * among them: a language server still indexing answers with partial references, which a cache would keep.
 */
const CACHED_TOOLS = new Set(["leveret_read", "leveret_read_head", "leveret_read_tail", "leveret_grep", "leveret_find", "leveret_ls"]);

/**
 * Serves a repeated call of a cached tool from the review's first result. A bundle serves one review, and the key
 * carries the pinned base and head as well; the evidence id is added per call (`executeWithEvidence`), so every call
 * keeps its own. Only settled results are kept, so no caller shares another's cancellation.
 */
function memoized(tools: LeveretTool[], pin: { base: string; head: string }): LeveretTool[] {
  const results = new Map<string, ToolResult>();
  return tools.map((leveretTool) => !CACHED_TOOLS.has(leveretTool.name) ? leveretTool : {
    ...leveretTool,
    async execute(params, ctx) {
      const key = JSON.stringify([pin.base, pin.head, leveretTool.name, params]);
      const kept = results.get(key);
      if (kept) return kept;
      // a failure or timeout throws, so it is never kept
      const result = await leveretTool.execute(params, ctx);
      results.set(key, result);
      return result;
    },
  });
}

export interface LeveretToolsOptions {
  repo: string;
  serena?: SerenaBridge;
  memoryRepo: string;
  evidence: ChangeEvidence;
}

export interface LeveretToolsBundle {
  tools: LeveretTool[];
  close(): Promise<void>;
  capabilities: {
    lsp: boolean;
    serena_indexed_languages?: string[];
    serena_seed_files?: Record<string, string>;
    serena_version?: string;
    serena_skipped_languages?: Record<string, string>;
    serena_manifest_sha256?: string;
    tool_schema_sha256: string;
    tool_source_sha256: string;
    tool_inventory: string[];
  };
}

export async function buildLeveretTools(options: LeveretToolsOptions): Promise<LeveretToolsBundle> {
  const { repo } = options;
  let tools: LeveretTool[] = [
    tool({
      name: "leveret_read",
      description: "Read a UTF-8 text file contained by the reviewed checkout. Absolute paths and escaping symlinks are rejected.",
      inputSchema: Type.Object({
        path: Type.String(),
        line_start: Type.Optional(Type.Number({ minimum: 1 })),
        line_end: Type.Optional(Type.Number({ minimum: 1 })),
      }),
      async execute(params) {
        const path = await jailedPath(repo, params.path);
        const raw = await readFile(path);
        if (raw.includes(0)) throw new Error("binary files are not readable through leveret_read");
        const lines = raw.toString("utf8").split("\n");
        const start = params.line_start ?? 1;
        const end = Math.min(params.line_end ?? start + 399, lines.length);
        if (end < start) throw new Error("line_end must be >= line_start");
        const body = lines.slice(start - 1, end).map((line, index) => `${start + index}: ${line}`).join("\n");
        return text(body.slice(0, 100_000), { path: relative(repo, path), line_start: start, line_end: end });
      },
    }),
    ...(["head", "tail"] as const).map((end) => tool({
      name: `leveret_read_${end}`,
      description: `The ${end === "head" ? "first" : "last"} n lines (default 10) of a UTF-8 text file contained by the reviewed checkout, like \`${end} -n\`, numbered as leveret_read numbers them.`,
      inputSchema: Type.Object({ path: Type.String(), n: Type.Optional(Type.Integer({ minimum: 1 })) }),
      async execute(params: { path: string; n?: number }) {
        const path = await jailedPath(repo, params.path);
        const raw = await readFile(path);
        if (raw.includes(0)) throw new Error(`binary files are not readable through leveret_read_${end}`);
        // a final newline ends the last line, as for head and tail, rather than starting an empty one
        const lines = raw.toString("utf8").replace(/\n$/, "").split("\n");
        const n = params.n ?? 10;
        const start = end === "head" ? 1 : Math.max(1, lines.length - n + 1);
        const last = end === "head" ? Math.min(n, lines.length) : lines.length;
        const body = lines.slice(start - 1, last).map((line, index) => `${start + index}: ${line}`).join("\n");
        return text(body.slice(0, 100_000), { path: relative(repo, path), line_start: start, line_end: last, total_lines: lines.length });
      },
    })),
    tool({
      name: "leveret_grep",
      description: "Regex-search files inside the reviewed checkout with ripgrep. Symlink escapes are rejected and symlinks are not followed.",
      inputSchema: Type.Object({ pattern: Type.String(), path: Type.Optional(Type.String()) }),
      async execute(params) {
        const path = await jailedPath(repo, params.path ?? ".");
        const result = await run("rg", ["--line-number", "--no-heading", "--color", "never", "--max-count", "200", "--", params.pattern, path], repo, {
          timeoutMs: 30_000,
          env: safeChildEnvironment(),
          maxBuffer: 2 * 1024 * 1024,
        });
        if (result.code !== 0 && result.code !== 1) throw new ToolExecutionError(rgFailure("rg", result), result.timedOut);
        return text(result.stdout.replaceAll(`${repo}/`, ""), { matches: result.stdout ? result.stdout.split("\n").length - 1 : 0 });
      },
    }),
    tool({
      name: "leveret_find",
      description: "List files matching a glob inside the reviewed checkout. Symlinks are not followed.",
      inputSchema: Type.Object({ glob: Type.String(), path: Type.Optional(Type.String()) }),
      async execute(params) {
        const path = await jailedPath(repo, params.path ?? ".");
        const result = await run("rg", ["--files", "--glob", params.glob, "--", path], repo, {
          timeoutMs: 30_000,
          env: safeChildEnvironment(),
          maxBuffer: 2 * 1024 * 1024,
        });
        if (result.code !== 0 && result.code !== 1) throw new ToolExecutionError(rgFailure("rg --files", result), result.timedOut);
        return text(result.stdout.replaceAll(`${repo}/`, ""));
      },
    }),
    tool({
      name: "leveret_ls",
      description: "List one directory contained by the reviewed checkout. Escaping symlinks are rejected.",
      inputSchema: Type.Object({ path: Type.Optional(Type.String()) }),
      async execute(params) {
        const path = await jailedPath(repo, params.path ?? ".");
        const entries = await readdir(path, { withFileTypes: true });
        return text(entries.sort((a, b) => a.name.localeCompare(b.name)).map((entry) => `${entry.name}${entry.isDirectory() ? "/" : ""}`).join("\n"));
      },
    }),
    tool({
      name: "leveret_diff",
      description: "Return the compact pinned change manifest, or bounded patches for explicit manifest paths. Patch responses are paginated and never exceed the byte budget.",
      inputSchema: Type.Union([
        Type.Object({ kind: Type.Literal("manifest") }),
        Type.Object({
          kind: Type.Literal("patch"),
          paths: Type.Array(Type.String(), { minItems: 1 }),
          context: Type.Optional(Type.Number({ minimum: 0, maximum: 20 })),
          hunk: Type.Optional(Type.Number({ minimum: 1 })),
          range: Type.Optional(Type.Object({
            start: Type.Number({ minimum: 1 }),
            end: Type.Number({ minimum: 1 }),
          })),
          byteBudget: Type.Optional(Type.Number({ minimum: 4, maximum: 256 * 1024 })),
          cursor: Type.Optional(Type.String()),
        }),
      ]),
      async execute(params) {
        return json(await options.evidence.retrieve(params));
      },
    }),
    tool({
      name: "leveret_context",
      description: "Return churn and recency for prioritization; never treat it as a finding.",
      inputSchema: Type.Object({ files: Type.Array(Type.String()) }),
      async execute(params) {
        const files = await Promise.all(params.files.map(async (file) => relative(repo, await jailedPath(repo, file))));
        return json(await context({ repo, files }));
      },
    }),
    tool({
      name: "leveret_memory",
      description: "List the reviewed repository's stored finding verdicts and human-taught conventions.",
      inputSchema: Type.Object({}),
      async execute() {
        return json(await memoryList({ repo: options.memoryRepo }));
      },
    }),
  ];

  if (options.serena) tools.push(...options.serena.tools);

  tools = memoized(tools, options.evidence.manifest);
  const toolSchemaSha256 = createHash("sha256").update(JSON.stringify(tools.map((tool) => ({ name: tool.name, description: tool.description, parameters: tool.inputSchema })))).digest("hex");
  const toolSourceSha256 = createHash("sha256").update(await readFile(new URL(import.meta.url))).digest("hex");
  return {
    tools,
    capabilities: {
      lsp: Boolean(options.serena?.tools.length),
      ...(options.serena?.version ? { serena_version: options.serena.version } : {}),
      ...(options.serena?.indexing ? {
        serena_indexed_languages: options.serena.indexing.languages,
        serena_seed_files: options.serena.indexing.seedFiles,
        serena_skipped_languages: options.serena.indexing.skipped,
      } : {}),
      ...(options.serena?.manifestSha256 ? { serena_manifest_sha256: options.serena.manifestSha256 } : {}),
      tool_schema_sha256: toolSchemaSha256,
      tool_source_sha256: toolSourceSha256,
      tool_inventory: tools.map((tool) => tool.name).sort(),
    },
    close: async () => { await options.serena?.close(); },
  };
}
