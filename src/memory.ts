import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

// Repo-scope verdict store: .leveret/memory.jsonl in the reviewed repo, one entry
// per graded finding class (DESIGN.md "Memory design"). Only drops are stored —
// "actionable" is a report, not a memory.

export type MemoryGrade = "priced-noise" | "false-positive";

export interface MemoryEntry {
  /** absent = fingerprint entry (a graded verdict); "convention" = human-taught
   * teaching text, injected into the agent prompts, never matched mechanically */
  kind?: "convention";
  /** fingerprint entries: source/RULE/path-or-glob */
  fp?: string;
  grade?: MemoryGrade;
  reason?: string;
  /** convention entries: the ruling itself, in the human's words */
  text?: string;
  /** convention entries: optional path globs bounding where the ruling applies */
  scope?: string[];
  /** Written by earlier versions: sha256 of the source line an instance verdict pinned. */
  anchor?: string;
  author?: string;
  /** convention entries learned from a review thread: that thread's URL */
  source?: string;
  created: string;
  /** Written by earlier versions; nothing updates it now. */
  lastApplied?: string;
}

const memPath = (repo: string) => join(repo, ".leveret", "memory.jsonl");

async function ensureStore(repo: string): Promise<void> {
  await mkdir(dirname(memPath(repo)), { recursive: true });
}

export async function memoryList(opts: { repo: string }): Promise<MemoryEntry[]> {
  let raw: string;
  try {
    raw = await readFile(memPath(opts.repo), "utf8");
  } catch {
    return [];
  }
  const entries: MemoryEntry[] = [];
  const lines = raw.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i]!.trim()) continue;
    let e: MemoryEntry;
    try {
      e = JSON.parse(lines[i]!) as MemoryEntry;
    } catch (err) {
      // The file is versioned by design, so merge-conflict markers are the
      // realistic corruption; fail loud but diagnosable, never a bare SyntaxError.
      throw new Error(`${memPath(opts.repo)}:${i + 1}: malformed memory entry (${String(err).slice(0, 80)})`);
    }
    entries.push(e);
  }
  return entries;
}

export async function remember(opts: {
  repo: string;
  fp: string;
  grade: MemoryGrade;
  reason: string;
  author?: string;
}): Promise<MemoryEntry> {
  if (opts.grade !== "priced-noise" && opts.grade !== "false-positive") {
    throw new Error(`memory grade must be priced-noise or false-positive, got: ${opts.grade}`);
  }
  if (!opts.reason) throw new Error("memory entry needs a reason");
  if (opts.fp.split("/").length < 3) {
    throw new Error(`fp must be source/RULE/path-or-glob, got: ${opts.fp}`);
  }
  const entry: MemoryEntry = {
    fp: opts.fp,
    grade: opts.grade,
    reason: opts.reason,
    ...(opts.author ? { author: opts.author } : {}),
    created: new Date().toISOString().slice(0, 10),
  };
  await ensureStore(opts.repo);
  await appendFile(memPath(opts.repo), `${JSON.stringify(entry)}\n`);
  return entry;
}

/** Persist a human-taught convention: fingerprint-free teaching text sourced from
 * feedback (a reply on a finding, an explicit instruction). Injected into the agent
 * prompts, where it can both suppress and RAISE findings; never applied
 * mechanically, never GC'd — a human retires it by deleting the line. */
export async function learn(opts: {
  repo: string;
  text: string;
  author: string;
  scope?: string[];
}): Promise<MemoryEntry> {
  if (!opts.text) throw new Error("a convention needs text");
  if (!opts.author) throw new Error("a convention needs an author — anonymous teaching is unauditable");
  const entry: MemoryEntry = {
    kind: "convention",
    text: opts.text,
    ...(opts.scope?.length ? { scope: opts.scope } : {}),
    author: opts.author,
    created: new Date().toISOString().slice(0, 10),
  };
  await ensureStore(opts.repo);
  await appendFile(memPath(opts.repo), `${JSON.stringify(entry)}\n`);
  return entry;
}

/** The rulings block injected into served agent contracts: conventions verbatim
 * plus fingerprint reasons — the repo's accumulated case law, LLM-generalizable. */
export async function rulingsText(repo: string): Promise<string> {
  const entries = await memoryList({ repo });
  if (entries.length === 0) return "No recorded rulings for this repository yet.";
  const lines: string[] = [];
  for (const e of entries) {
    if (e.kind === "convention") {
      lines.push(
        `- ${e.text}${e.scope ? ` [scope: ${e.scope.join(", ")}]` : ""} (taught by ${e.author ?? "unknown"}) [${e.created}]`,
      );
    } else if (e.fp && !e.anchor) {
      // an anchored entry judged one line of an engine finding; nothing can tell whether that line still stands
      lines.push(`- [${e.grade}] ${e.fp}: ${e.reason} (${e.author ?? "verifier"}, ${e.created})`);
    }
  }
  return lines.join("\n");
}
