import type { ChangeSide } from "../change-evidence.js";
import type { Harness } from "./harness.js";

type HarnessId = Harness["id"];

/**
 * The context windows a session can choose, per harness and model, smallest first (#213). Model facts only: tier
 * prices belong to the server's price table. Codex: `context_window` and `max_context_window` of `codex debug models`
 * (0.177); every OpenAI model here bills a request past 272K input tokens at the long-context rate, so the 272K
 * window, where Codex compacts at 244,800, keeps each request at the short-context rate. Claude Code's Opus 5.5,
 * Grok Build and Antigravity are absent: Opus 5.5 and Gemini 4 bill the whole window at one rate, Grok Build sets
 * its compaction only in its home's config file, and Antigravity has no setting.
 */
const WINDOWS: Partial<Record<HarnessId, Record<string, readonly number[]>>> = {
  codex: {
    "gpt-6.2-sol": [272_000, 500_000, 872_000],
    "gpt-6-luna": [272_000, 872_000],
  },
};

/** The share of a window Codex fills before it compacts (`auto_compact_token_limit`, 9/10 of the window). */
const COMPACT_AT = 0.9;

/** What a session reads beyond its prompt and its scoped files: the harness's system prompt, tool schemas and other tool output. */
const TOOL_MARGIN_TOKENS = 64_000;

/** Tokens a text of `bytes` takes: three bytes a token, since source code packs more tokens per byte than prose. */
const tokens = (bytes: number): number => Math.ceil(bytes / 3);

/** A session's estimated context: its turn prompt and standing instructions, the scoped files it reads, and the tool margin. */
export function contextNeed(o: { promptBytes: number; evidenceBytes: number }): number {
  return tokens(o.promptBytes) + tokens(o.evidenceBytes) + TOOL_MARGIN_TOKENS;
}

/**
 * The smallest window of the model in which `need` fits before the harness compacts, the largest when none does,
 * and only windows above `above` (a window a session ran out of). Undefined leaves the window to the harness.
 */
export function fitWindow(harness: HarnessId, model: string | undefined, need: number, above = 0): number | undefined {
  const models = WINDOWS[harness];
  const windows = (model && models && Object.hasOwn(models, model) ? models[model] : undefined)?.filter((window) => window > above);
  if (!windows?.length) return undefined;
  // Codex compacts once the context reaches the limit, so a need at the limit does not fit.
  return windows.find((window) => need < window * COMPACT_AT) ?? windows.at(-1);
}

type Side = Pick<ChangeSide, "exists" | "bytes" | "type">;

/**
 * The bytes a lens reads of its target files, whole: the head's file, or the base's for a deleted one. A binary,
 * submodule or symlink side has no text to read and counts nothing; undefined when a text file's size is unknown.
 */
export function targetBytes(files: ReadonlyArray<{ new: Side; old: Side }>): number | undefined {
  const sides = files.map((file) => (file.new.exists ? file.new : file.old)).filter((side) => side.type === "text");
  return sides.some((side) => side.bytes === null) ? undefined : sides.reduce((sum, side) => sum + side.bytes!, 0);
}

/** Whether a failed turn ran out of context: Codex's `ContextWindowExceeded` or the API's code. */
export const isContextOverflow = (error?: string): boolean =>
  Boolean(error && /ran out of room in the model's context window|context_length_exceeded/i.test(error));
