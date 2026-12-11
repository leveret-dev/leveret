import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { z } from "zod";
import { run, safeChildEnvironment } from "../exec.js";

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
  const given = rows.map((row) => row.id);
  const gaps = [
    ...given.filter((id, index) => given.indexOf(id) !== index).map((id) => `duplicate row ${id}`),
    ...given.filter((id) => !ids.includes(id)).map((id) => `row ${id} is outside this slice`),
    ...ids.filter((id) => !given.includes(id)).map((id) => `no row for ${id}`),
  ];
  if (gaps.length) throw new Error(`invalid suggestions: ${gaps.join("; ")}`);
  return rows;
}

type Hunks = ReadonlyMap<string, ReadonlyArray<readonly [number, number]>>;
const hunkOf = (hunks: Hunks, file: string, line: number) => hunks.get(file)?.find(([start, end]) => line >= start && line <= end);

/** What a session gets per finding: its title, the evidence, and the head lines of its hunk, numbered. */
export function suggestText(targets: readonly SuggestTarget[], hunks: Hunks, contents: ReadonlyMap<string, string>): string {
  return JSON.stringify(targets.map((target) => {
    const [start, end] = hunkOf(hunks, target.file, target.line) ?? [target.line, target.line];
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

/** The longest replacement GitHub's suggestion is useful for, and that a reader checks at a glance. */
export const MAX_SUGGESTION_LINES = 30;
/** A line that stands for code instead of being code: a sketch, not a replacement. */
const PLACEHOLDER = /^\s*(?:\/\/|#|\/\*|--)?\s*(?:\.\.\.|…)\s*(?:\*\/)?\s*$/;

type Syntax = "ok" | "invalid" | "unchecked";
const JS = new Set([".ts", ".mts", ".cts", ".js", ".mjs", ".cjs"]);
/** Parse-only checks that execute nothing; a missing tool means no check. */
const CHECKERS: Record<string, readonly [string, ...string[]]> = {
  ".py": ["python3", "-I", "-c", "import ast,sys; ast.parse(open(sys.argv[1],'rb').read())"],
  ".go": ["gofmt", "-e", "-l"],
  ".php": ["php", "-n", "-l"],
  ".sh": ["sh", "-n"],
};

/** Whether `content` parses as the language of `file`, where a cheap check exists. */
export async function syntaxOf(file: string, content: string): Promise<Syntax> {
  const extension = extname(file).toLowerCase();
  if (JS.has(extension)) {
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
    // a spawn failure, a kill or a timeout is no verdict on the code
    if (result.code === -1 || result.timedOut) return "unchecked";
    return result.code === 0 ? "ok" : "invalid";
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * A row's suggestion, or why it is not posted. It must replace head lines of the finding's own hunk that include the
 * finding's line, at most `MAX_SUGGESTION_LINES` of them, with complete code that differs from them and that a
 * fence cannot break; and the file must still parse wherever it parsed before.
 */
export async function checkSuggestion(target: SuggestTarget, row: SuggestRow, content: string | undefined, hunks: Hunks): Promise<Suggestion | { rejected: string }> {
  if ("none" in row) return { rejected: "no fix" };
  if (content === undefined) return { rejected: "file unreadable at head" };
  const { start_line: start, end_line: end } = row;
  const hunk = hunkOf(hunks, target.file, target.line);
  if (!hunk || start > target.line || end < target.line || start < hunk[0] || end > hunk[1]) return { rejected: "range outside the finding's hunk" };
  if (end - start + 1 > MAX_SUGGESTION_LINES) return { rejected: "range too long" };
  const lines = content.split("\n");
  if (end > lines.length) return { rejected: "range outside the file" };
  const code = row.replacement.replace(/\r?\n$/, "");
  if (code.includes("```")) return { rejected: "replacement holds a fence" };
  // an empty replacement deletes the lines
  const replacement = code === "" ? [] : code.split("\n");
  if (replacement.some((line) => PLACEHOLDER.test(line))) return { rejected: "replacement is a sketch" };
  if (code === lines.slice(start - 1, end).join("\n")) return { rejected: "replacement changes nothing" };
  const next = [...lines.slice(0, start - 1), ...replacement, ...lines.slice(end)].join("\n");
  // a file the check cannot parse as it is says nothing about the suggestion
  if (await syntaxOf(target.file, next) === "invalid" && await syntaxOf(target.file, content) !== "invalid") return { rejected: "does not parse" };
  return { start_line: start, line: end, code };
}

/** The comment text: code, not the model, builds the block GitHub offers to commit. */
export const suggestionBlock = (suggestion: Suggestion): string => `\`\`\`suggestion\n${suggestion.code === "" ? "" : `${suggestion.code}\n`}\`\`\``;
