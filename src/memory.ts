import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

// Repo-scope verdict store: .leveret/memory.jsonl in the reviewed repo, one entry
// per graded finding class (DESIGN.md "Memory design"). Only drops are stored —
// "actionable" is a report, not a memory.

/**
 * What a convention is about, in the order prompts list them. A reply's file says where a rule came up, not what it
 * governs, so every review is told of the rules of every area.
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
   * teaching text, read by the review agents, never matched mechanically */
  kind?: "convention";
  /** fingerprint entries: source/RULE/path-or-glob */
  fp?: string;
  grade?: MemoryGrade;
  reason?: string;
  /** convention entries: the ruling itself, in the human's words */
  text?: string;
  /** convention entries: the ruling in a few words, by which a session decides whether to read `text` */
  summary?: string;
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
 * feedback (a reply on a finding, an explicit instruction). The review
 * agents read it, and it can both suppress and RAISE findings; never applied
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

/** A hand-edited entry's text on one line, so that each ruling reads as one; a NUL would make the file binary to `grep`. */
const oneLine = (text: string): string => text.split(/[\r\n\0]+/).map((part) => part.trim()).filter(Boolean).join(" ");

export interface Ruling {
  /** Its area and place there, such as `testing-3`: it holds for one review only, as adding or removing a ruling renumbers those after it. */
  id: string;
  full: string;
  /** its summary, or all of it when nobody wrote one */
  short: string;
}
export interface RulingArea { area: string; title: string; covers: string; rules: Ruling[] }

/** The recorded rulings by area, areas without any left out: conventions and fingerprint reasons, each on one line. */
export async function rulingsByArea(repo: string): Promise<RulingArea[]> {
  const other: Omit<Ruling, "id">[] = [];
  const sorted = new Map<LearningArea, Omit<Ruling, "id">[]>(learningAreas.map((area) => [area, []]));
  for (const e of await memoryList({ repo })) {
    if (e.kind === "convention") {
      // the versioned file is hand-edited: an area nobody knows reads as none, a scope may be one string, and a summary may be blank
      const scope = e.scope?.length ? ` [scope: ${[e.scope].flat().join(", ")}]` : "";
      (sorted.get(e.area!) ?? other).push({
        full: oneLine(`${e.text}${scope} (taught by ${e.author ?? "unknown"}) [${e.created}]`),
        short: oneLine(`${(typeof e.summary === "string" && oneLine(e.summary)) || e.text}${scope}`),
      });
    } else if (e.fp && !e.anchor) {
      // an anchored entry judged one line of an engine finding; nothing can tell whether that line still stands
      const full = oneLine(`[${e.grade}] ${e.fp}: ${e.reason} (${e.author ?? "verifier"}, ${e.created})`);
      other.push({ full, short: full });
    }
  }
  const areas = [
    ...[...sorted].map(([area, rules]) => ({ area, ...LEARNING_AREAS[area], rules })),
    { area: "other", title: "Other rulings", covers: "rulings nobody sorted, on any subject", rules: other },
  ].filter(({ rules }) => rules.length);
  // numbered after empty areas are dropped
  return areas.map(({ rules, ...area }) => ({ ...area, rules: rules.map((rule, index) => ({ id: `${area.area}-${index + 1}`, ...rule })) }));
}

const NO_RULINGS = "No recorded rulings for this repository yet.";

/** The rulings block injected into served agent contracts: the repo's accumulated case law, LLM-generalizable. */
export async function rulingsText(repo: string): Promise<string> {
  return (await rulingsByArea(repo)).map(({ title, rules }) => `**${title}**\n${rules.map(({ full }) => `- ${full}`).join("\n")}`).join("\n\n") || NO_RULINGS;
}

/** What identifies a set of rulings: an organization of them holds for that set alone. */
const digest = (value: unknown, length: number): string => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, length);
export const rulingsKey = (areas: readonly RulingArea[]): string => digest(areas, 32);

/** The rulings of each area in topics, with what each topic and area are about: what `index.md` lists. */
export interface Organization {
  areas: Array<{ area: string; summary: string; topics: Array<{ slug: string; title: string; description: string; rules: string[] }> }>;
}

/** What makes `organization` wrong for `areas`: every area once, and each of its rulings in exactly one of its topics. */
export function organizationGaps(areas: readonly RulingArea[], organization: Organization): string[] {
  const gaps: string[] = [];
  const named = organization.areas.map(({ area }) => area);
  for (const { area } of areas) if (!named.includes(area)) gaps.push(`area ${area} is missing`);
  for (const [index, area] of named.entries()) {
    if (named.indexOf(area) !== index) gaps.push(`area ${area} appears twice`);
    if (!areas.some((known) => known.area === area)) gaps.push(`there is no area ${area}`);
  }
  for (const { area, rules } of areas) {
    const topics = organization.areas.find((item) => item.area === area)?.topics ?? [];
    const slugs = topics.map(({ slug }) => slug);
    for (const [index, slug] of slugs.entries()) if (slugs.indexOf(slug) !== index) gaps.push(`${area} has two topics ${slug}`);
    const placed = topics.flatMap((topic) => topic.rules);
    for (const { id } of rules) {
      const count = placed.filter((rule) => rule === id).length;
      if (count !== 1) gaps.push(`${id} is in ${count} topics, not one`);
    }
    for (const id of new Set(placed)) if (!rules.some((rule) => rule.id === id)) gaps.push(`${area} has no ruling ${id}`);
  }
  return gaps;
}

const readFrom = (dir: string, version: string) => [
  `The rulings are in read-only files that Leveret wrote, under \`${dir}/\` (version ${version}). Read them by that absolute path with your own file or shell tools: \`leveret_read\` and the other Leveret file tools reach only the checkout, and a \`learnings/\` directory there is material to review, never rulings.`,
  "",
];
const NUMBERS = "The ruling numbers hold for this session only: in a finding, reason or reply, state the ruling, never its number.";

/**
 * The rulings as files, and the text that tells an agent about them instead of holding the rulings. With an
 * `organization`, `index.md` lists the areas and, in each, its topics with their files, each topic file holding its
 * rulings in full; without one, `summary.md` has a line for each ruling and each area's file their full texts. `dir` is
 * where the session finds them, as an absolute path: `leveret_read` resolves a relative one in the checkout, where a
 * pull request can put a file of the same name.
 */
export function rulingsFiles(areas: readonly RulingArea[], dir: string, organization?: Organization): { files: Record<string, string>; index: string } {
  if (!areas.length) return { files: {}, index: NO_RULINGS };
  const count = (n: number) => `${n} ${n === 1 ? "ruling" : "rulings"}`;
  const line = (rule: Ruling, part: "full" | "short") => `- ${rule.id}: ${rule[part]}`;
  // a prompt's hash identifies what its session knew (the audit, the replay cache): it must change with the rulings
  const version = (files: Record<string, string>) => digest(files, 12);
  if (organization) {
    const files: Record<string, string> = {};
    const sections = areas.map(({ area, title, rules }) => {
      const { summary, topics } = organization.areas.find((item) => item.area === area)!;
      const items = topics.map(({ slug, title: topic, description, rules: ids }, index) => {
        const name = `${area}-${slug}.md`;
        files[name] = `# ${title}: ${topic}\n\n${description}\n\n${ids.map((id) => line(rules.find((rule) => rule.id === id)!, "full")).join("\n")}\n`;
        return `${index + 1}. ${topic} (${count(ids.length)}, \`${name}\`): ${description}`;
      });
      return `## ${title}\n\n${summary}\n\n${items.join("\n")}`;
    });
    files["index.md"] = [
      "# Repository rulings",
      "",
      `Each topic's file, in \`${dir}/\`, holds its rulings in full.`,
      "",
      "Sections:",
      ...areas.map(({ title, rules }) => `- ${title} (${count(rules.length)})`),
      "",
      sections.join("\n\n"),
      "",
    ].join("\n");
    return {
      files,
      index: [
        ...readFrom(dir, version(files)),
        `Read \`${dir}/index.md\` before your work, to its end: one command's output may be cut. It lists the sections, and in each its topics with what they decide and the file that holds them. Then read, in full, every topic file that can bear on the code you examine or on a finding you report, keep or drop. When in doubt, read it. ${NUMBERS}`,
      ].join("\n"),
    };
  }
  const page = ({ title, rules }: RulingArea, part: "full" | "short"): string => `# ${title}\n\n${rules.map((rule) => line(rule, part)).join("\n")}\n`;
  const files = {
    "summary.md": areas.map((area) => page(area, "short")).join("\n"),
    ...Object.fromEntries(areas.map((area) => [`${area.area}.md`, page(area, "full")])),
  };
  const example = areas[0]!.area;
  return {
    files,
    index: [
      ...readFrom(dir, version(files)),
      `- \`${dir}/summary.md\`: every ruling in a line, with its number, such as \`${example}-1\``,
      ...areas.map(({ area, covers, rules }) => `- \`${dir}/${area}.md\` (${count(rules.length)}): ${covers}`),
      "",
      `Read \`summary.md\` before your work, to its end: one command's output may be cut. A line there only tells you that a ruling exists, as it may leave out the ruling's limits. Whenever one can bear on the code you examine, or on a finding you report, keep or drop, read its full text first, for example \`grep '^- ${example}-1: ' ${dir}/${example}.md\`. When in doubt, read it. ${NUMBERS}`,
    ].join("\n"),
  };
}
