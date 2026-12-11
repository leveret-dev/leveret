import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { z } from "zod";
import { run, safeChildEnvironment } from "../exec.js";
import { rowGaps } from "./lenses.js";

/**
 * Committable fix suggestions on inline findings (#206), the last and cheapest step: it runs only on what posts
 * inline. The model writes only the replacement lines; code checks that they apply to the lines at the reviewed head,
 * parses the result where a cheap syntax check exists, and builds the suggestion block. A suggestion that fails a
 * check is not posted.
 */
export interface Suggestion {
  /** The first and last head line the suggestion replaces: the inline comment's range. */
  start_line: number;
  line: number;
  code: string;
}

/** An inline finding the step may suggest a fix for. */
export interface SuggestTarget { id: string; file: string; line: number; title: string; evidence: string }

const text = z.string().min(1);
const rowSchema = z.union([
  z.object({ id: text, start_line: z.number().int().positive(), end_line: z.number().int().positive(), replacement: z.string() }).strict(),
  z.object({ id: text, none: text }).strict(),
]);
export const suggestSchema = z.object({ rows: z.array(rowSchema) }).strict();
export type SuggestRow = z.infer<typeof rowSchema>;

/** One row per finding of the slice, and no other. */
export function parseSuggest(value: unknown, ids: readonly string[]): SuggestRow[] {
  const { rows } = suggestSchema.parse(value);
  const gaps = rowGaps(rows.map((row) => row.id), ids);
  if (gaps.length) throw new Error(`invalid suggestions: ${gaps.join("; ")}`);
  return rows;
}

type Hunks = ReadonlyMap<string, ReadonlyArray<readonly [number, number]>>;
const hunkOf = (hunks: Hunks, file: string, line: number) => hunks.get(file)?.find(([start, end]) => line >= start && line <= end);

/** The longest replacement GitHub's suggestion is useful for, and that a reader checks at a glance. */
const MAX_SUGGESTION_LINES = 30;
/**
 * The head lines a fix may replace: of the finding's own hunk, at most `MAX_SUGGESTION_LINES`, ending at the finding's
 * line. The comment stays anchored there, where a later push matches its thread to the finding.
 */
const replaceable = (hunks: Hunks, target: SuggestTarget): [number, number] | undefined => {
  const hunk = hunkOf(hunks, target.file, target.line);
  return hunk && [Math.max(hunk[0], target.line - MAX_SUGGESTION_LINES + 1), target.line];
};

/** What a session gets per finding: its title, the evidence, and the head lines it may replace, numbered. */
export function suggestText(targets: readonly SuggestTarget[], hunks: Hunks, contents: ReadonlyMap<string, string>): string {
  return JSON.stringify(targets.map((target) => {
    const [start, end] = replaceable(hunks, target) ?? [target.line, target.line];
    const lines = contents.get(target.file)?.split("\n") ?? [];
    return {
      id: target.id,
      location: `${target.file}:${target.line}`,
      title: target.title,
      evidence: target.evidence,
      replaceable_lines: lines.slice(start - 1, end).map((line, index) => `${start + index}: ${line}`).join("\n"),
    };
  }), null, 1);
}

/** A line that stands for code instead of being code: a sketch, not a replacement. */
const PLACEHOLDER = /^\s*(?:\/\/|#|\/\*|--)?\s*(?:\.\.\.|…)\s*(?:\*\/)?\s*$/;

type Syntax = "ok" | "invalid" | "unchecked";
const TS = new Set([".ts", ".mts", ".cts"]);
/** Parse-only checks that execute nothing, with tools the runner has; a file that did not parse before gets no verdict. */
const CHECKERS: Record<string, readonly [string, ...string[]]> = {
  ".js": [process.execPath, "--check"],
  ".mjs": [process.execPath, "--check"],
  ".cjs": [process.execPath, "--check"],
  ".py": ["python3", "-I", "-c", "import ast,sys; ast.parse(open(sys.argv[1],'rb').read())"],
  ".sh": ["sh", "-n"],
};

/** Whether `content` parses as the language of `file`, where a cheap check exists. */
export async function syntaxOf(file: string, content: string): Promise<Syntax> {
  const extension = extname(file).toLowerCase();
  if (TS.has(extension)) {
    try {
      stripTypeScriptTypes(content, { mode: "strip" });
      return "ok";
    } catch (error) {
      // only a syntax error says the code is broken; syntax strip mode cannot handle (an enum) says nothing
      return (error as { code?: string }).code === "ERR_INVALID_TYPESCRIPT_SYNTAX" ? "invalid" : "unchecked";
    }
  }
  const checker = CHECKERS[extension];
  if (!checker) return "unchecked";
  const dir = await mkdtemp(join(tmpdir(), "leveret-suggest-"));
  try {
    const path = join(dir, `file${extension}`);
    await writeFile(path, content);
    const [cmd, ...args] = checker;
    const result = await run(cmd, [...args, path], dir, { env: safeChildEnvironment(), timeoutMs: 10_000 });
    // a check killed on one side only (a timeout on a loaded host) is no verdict on the code
    if (result.timedOut || result.signal) return "unchecked";
    return result.code === 0 ? "ok" : "invalid";
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * A row's suggestion, or why it is not posted. It must replace head lines of the finding's own hunk that end at the
 * finding's line, at most `MAX_SUGGESTION_LINES` of them, with at most `MAX_SUGGESTION_LINES` lines of complete code
 * that differ from them and that a fence cannot break; and the file must still parse wherever it parsed before.
 */
export async function checkSuggestion(target: SuggestTarget, row: SuggestRow, content: string | undefined, hunks: Hunks): Promise<Suggestion | { rejected: string }> {
  if ("none" in row) return { rejected: "no fix" };
  if (content === undefined) return { rejected: "file unreadable at head" };
  // a block holds LF lines of text: committing it into a CRLF or non-UTF-8 file would change lines it does not fix
  if (content.includes("\r") || content.includes("\uFFFD")) return { rejected: "file not LF-terminated UTF-8" };
  const { start_line: start, end_line: end } = row;
  const range = replaceable(hunks, target);
  if (!range || start < range[0] || start > end || end !== range[1]) return { rejected: "range outside the finding's lines" };
  const lines = content.split("\n");
  if (end > lines.length) return { rejected: "range outside the file" };
  // the file is LF-terminated, and so is what lands in it
  const code = row.replacement.replace(/\r\n?/g, "\n").replace(/\n$/, "");
  if (code.includes("```")) return { rejected: "replacement holds a fence" };
  // an empty replacement deletes the lines
  const replacement = code === "" ? [] : code.split("\n");
  if (replacement.length > MAX_SUGGESTION_LINES) return { rejected: "replacement too long" };
  if (replacement.some((line) => PLACEHOLDER.test(line))) return { rejected: "replacement is a sketch" };
  const original = lines.slice(start - 1, end);
  if (replacement.length === original.length && replacement.every((line, index) => line === original[index])) return { rejected: "replacement changes nothing" };
  const next = [...lines.slice(0, start - 1), ...replacement, ...lines.slice(end)].join("\n");
  // a file the check cannot parse as it is says nothing about the suggestion
  if (await syntaxOf(target.file, next) === "invalid" && await syntaxOf(target.file, content) !== "invalid") return { rejected: "does not parse" };
  return { start_line: start, line: end, code };
}

/** The comment text: code, not the model, builds the block GitHub offers to commit. */
export const suggestionBlock = (suggestion: Suggestion): string => `\`\`\`suggestion\n${suggestion.code === "" ? "" : `${suggestion.code}\n`}\`\`\``;
