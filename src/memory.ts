import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

// Repo-scope verdict store: .leveret/memory.jsonl in the reviewed repo, one entry
// per graded finding class (DESIGN.md "Memory design"). Only drops are stored —
// "actionable" is a report, not a memory.

/**
 * What a convention is about, in the order prompts list them. A reply's file says where a rule came up, not what it
 * governs, so every review reads the rules of every area.
 */
export const LEARNING_AREAS = {
  status: { title: "Project status", covers: "what the project supports or promises at its current stage, such as compatibility, upgrades, releases and migrations" },
  environment: { title: "Environment", covers: "facts of where the product runs: its platform, hardware, privileges, services and deployment" },
  coding: { title: "Coding standards", covers: "how code, comments, messages and documentation are written" },
  testing: { title: "Testing", covers: "what tests must or need not check, how they are written, and where they run" },
  process: { title: "Review and process", covers: "which findings the maintainers want, issue and merge rules, CI and release workflow" },
  design: { title: "Design decisions", covers: "a decision or accepted trade-off about how a part of the product behaves" },
} as const;
export type LearningArea = keyof typeof LEARNING_AREAS;
export const learningAreas = Object.keys(LEARNING_AREAS) as [LearningArea, ...LearningArea[]];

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
  /** convention entries: what the ruling is about; absent when nobody sorted it */
  area?: LearningArea;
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
  area?: LearningArea;
  scope?: string[];
}): Promise<MemoryEntry> {
  if (!opts.text) throw new Error("a convention needs text");
  if (!opts.author) throw new Error("a convention needs an author — anonymous teaching is unauditable");
  const entry: MemoryEntry = {
    kind: "convention",
    text: opts.text,
    ...(opts.area ? { area: opts.area } : {}),
    ...(opts.scope?.length ? { scope: opts.scope } : {}),
    author: opts.author,
    created: new Date().toISOString().slice(0, 10),
  };
  await ensureStore(opts.repo);
  await appendFile(memPath(opts.repo), `${JSON.stringify(entry)}\n`);
  return entry;
}

/** The recorded rulings by area, areas without any left out: conventions verbatim plus fingerprint reasons. */
async function rulingsByArea(repo: string): Promise<Array<{ area: string; title: string; covers: string; rules: string[] }>> {
  const other: string[] = [];
  const sorted = new Map<LearningArea, string[]>(learningAreas.map((area) => [area, []]));
  for (const e of await memoryList({ repo })) {
    if (e.kind === "convention") {
      // the versioned file is hand-edited: an area nobody knows reads as none
      ((e.area && sorted.get(e.area)) ?? other).push(
        `- ${e.text}${e.scope ? ` [scope: ${e.scope.join(", ")}]` : ""} (taught by ${e.author ?? "unknown"}) [${e.created}]`,
      );
    } else if (e.fp && !e.anchor) {
      // an anchored entry judged one line of an engine finding; nothing can tell whether that line still stands
      other.push(`- [${e.grade}] ${e.fp}: ${e.reason} (${e.author ?? "verifier"}, ${e.created})`);
    }
  }
  return [
    ...[...sorted].map(([area, rules]) => ({ area, ...LEARNING_AREAS[area], rules })),
    { area: "other", title: "Other rulings", covers: "rulings nobody sorted, on any subject", rules: other },
  ].filter(({ rules }) => rules.length);
}

const NO_RULINGS = "No recorded rulings for this repository yet.";

/** The rulings block injected into served agent contracts: the repo's accumulated case law, LLM-generalizable. */
export async function rulingsText(repo: string): Promise<string> {
  return (await rulingsByArea(repo)).map(({ title, rules }) => `**${title}**\n${rules.join("\n")}`).join("\n\n") || NO_RULINGS;
}

/** Where a session's working directory holds the files of `rulingsFiles`. */
export const RULINGS_DIR = "learnings";

/** The rulings as one file per area, and the text that tells an agent about the files instead of holding the rulings. */
export async function rulingsFiles(repo: string): Promise<{ files: Record<string, string>; index: string }> {
  const areas = await rulingsByArea(repo);
  if (!areas.length) return { files: {}, index: NO_RULINGS };
  return {
    files: Object.fromEntries(areas.map(({ area, title, rules }) => [`${area}.md`, `# ${title}\n\n${rules.join("\n")}\n`])),
    index: [
      "The rulings are in read-only files of your working directory (not under \`project/\`), one per area:",
      ...areas.map(({ area, covers, rules }) => `- \`${RULINGS_DIR}/${area}.md\` (${rules.length}): ${covers}`),
      "",
      "Before you submit, read every file whose area can bear on your work or on a finding you report, keep or drop. When in doubt, read it.",
    ].join("\n"),
  };
}
