import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import { learningAreas } from "../memory.js";

export const MAX_LEARNINGS_BYTES = 128 * 1024;
export const validLearningRepo = (repo: string): boolean =>
  /^[a-z0-9-]{1,100}\/[a-z0-9_.-]{1,100}$/i.test(repo) && !repo.endsWith("/.") && !repo.endsWith("/..");

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const learning = z.union([
  z.strictObject({ kind: z.literal("convention"), text: z.string().trim().min(1), summary: z.string().trim().min(1).optional(), author: z.string().trim().min(1), area: z.enum(learningAreas).optional(), scope: z.array(z.string().min(1)).optional(), source: z.url().optional(), created: date }),
  z.strictObject({ fp: z.string().regex(/^[^/]+\/[^/]+\/.+$/), grade: z.enum(["priced-noise", "false-positive"]), reason: z.string().trim().min(1),
    anchor: z.string().regex(/^[a-f0-9]{64}$/).optional(), author: z.string().optional(), created: date, lastApplied: date.optional() }),
]);

export class InvalidLearning extends Error {}

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");

function validate(text: string): void {
  if (Buffer.byteLength(text) > MAX_LEARNINGS_BYTES) throw new InvalidLearning("repository learnings exceed the size limit");
  const lines = text.split("\n");
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    try { learning.parse(JSON.parse(line)); }
    catch { throw new InvalidLearning(`invalid learning on line ${index + 1}`); }
  }
}

/** What a review thread taught: its learning's line, or null for nothing, and the replies it was judged at. */
interface Taught { source: string; version: string; line: string | null }
export type Convention = Omit<Extract<z.infer<typeof learning>, { kind: "convention" }>, "source">;

const linesOf = (text: string): string[] => text.split("\n").filter((line) => line.trim());
const joined = (lines: readonly string[]): string => lines.map((line) => `${line}\n`).join("");
const sourceOf = (line: string): string | undefined => (JSON.parse(line) as { source?: string }).source;

/**
 * A repository's learnings as reviews read them: the operator's file, or else the versioned one, then what review
 * threads taught. Each thread has a file of its own, so blue/green peers never overwrite each other's, and learning
 * from a reply leaves the versioned file in effect.
 */
export class OperatorLearnings {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly root: string) {}

  private path(repo: string, kind: "repository" | "operator" | "threads"): string {
    if (!validLearningRepo(repo)) throw new InvalidLearning("invalid repository name");
    return join(this.root, `${sha256(repo.toLowerCase())}.${kind}${{ repository: ".json", operator: ".jsonl", threads: "" }[kind]}`);
  }

  private threadPath(repo: string, source: string): string {
    return join(this.path(repo, "threads"), `${sha256(source)}.json`);
  }

  private async get(path: string): Promise<string | undefined> {
    try { return await readFile(path, "utf8"); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      return undefined;
    }
  }

  private write<T>(action: () => Promise<T>): Promise<T> {
    const done = this.queue.then(action, action);
    this.queue = done;
    return done;
  }

  private async replace(path: string, text: string): Promise<void> {
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    const tmp = `${path}.${randomUUID()}.tmp`;
    try {
      await writeFile(tmp, text, { mode: 0o600, flag: "wx" });
      await rename(tmp, path);
    } finally {
      await rm(tmp, { force: true });
    }
  }

  observe(repo: string, text: string): Promise<void> {
    return this.write(async () => {
      const path = this.path(repo, "repository");
      const snapshot = JSON.stringify({ text: Buffer.byteLength(text) > MAX_LEARNINGS_BYTES ? null : text });
      if (await this.get(path) !== snapshot) await this.replace(path, snapshot);
    });
  }

  /** The learnings review threads taught, by the day they were learned. */
  private async taught(repo: string): Promise<(Taught & { line: string })[]> {
    const dir = this.path(repo, "threads");
    const names = await readdir(dir).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    const all = await Promise.all(names.filter((name) => name.endsWith(".json")).map(async (name) => JSON.parse(await readFile(join(dir, name), "utf8")) as Taught));
    const order = ({ source, line }: Taught): string => `${(JSON.parse(line!) as Convention).created} ${source}`;
    return all.filter((item): item is Taught & { line: string } => item.line !== null).sort((a, b) => order(a).localeCompare(order(b)));
  }

  /** Whether the thread was judged at these replies. */
  async judged(repo: string, source: string, version: string): Promise<boolean> {
    const text = await this.get(this.threadPath(repo, source));
    return text !== undefined && (JSON.parse(text) as Taught).version === version;
  }

  /** Records what a review thread taught, in place of what it taught before. */
  learn(repo: string, source: string, version: string, entry: Convention | null): Promise<void> {
    const line = entry && JSON.stringify({ ...entry, source });
    if (line) validate(line);
    return this.write(async () => {
      const others = (await this.taught(repo)).filter((item) => item.source !== source).map((item) => item.line);
      // with the file they join, they must still fit the dashboard's editor
      const own = linesOf(await this.get(this.path(repo, "operator")) ?? await this.versioned(repo) ?? "");
      if (line && Buffer.byteLength(joined([...own, ...others, line])) > MAX_LEARNINGS_BYTES) throw new InvalidLearning("repository learnings exceed the size limit");
      await this.replace(this.threadPath(repo, source), JSON.stringify({ source, version, line } satisfies Taught));
    });
  }

  /** What a review reads instead of `versioned`, its base's own file; undefined when nothing was added to it. */
  async override(repo: string, versioned = ""): Promise<string | undefined> {
    const operator = await this.get(this.path(repo, "operator"));
    const taught = await this.taught(repo);
    if (!taught.length) return operator;
    return joined([...linesOf(operator ?? versioned), ...taught.map((item) => item.line)]);
  }

  private async versioned(repo: string): Promise<string | null> {
    const snapshot = await this.get(this.path(repo, "repository"));
    return snapshot === undefined ? "" : JSON.parse(snapshot).text;
  }

  async read(repo: string): Promise<{ text: string; location: "repository" | "operator"; revision: string }> {
    const versioned = await this.versioned(repo);
    if (versioned === null && await this.get(this.path(repo, "operator")) === undefined) {
      throw new InvalidLearning("repository learnings exceed the size limit and must be edited in the repository");
    }
    const override = await this.override(repo, versioned ?? "");
    const location = override === undefined ? "repository" : "operator";
    const text = override ?? versioned ?? "";
    return { text, location, revision: sha256(`${location}\0${text}`) };
  }

  async save(repo: string, text: string, revision: string): Promise<string | undefined> {
    validate(text);
    return this.write(async () => {
      // read before the check: a rule the App stores after this reading changes the revision, or is left alone
      const taught = await this.taught(repo);
      if ((await this.read(repo)).revision !== revision) return undefined;
      const edited = new Map<string, string>();
      const own = linesOf(text).filter((line) => {
        const source = sourceOf(line);
        if (!source || edited.has(source) || !taught.some((item) => item.source === source)) return true;
        edited.set(source, line);
        return false;
      });
      // an edit to what a thread taught stays with the thread: alone, it does not replace the versioned file
      for (const { source, version, line } of taught) {
        const next = edited.get(source) ?? null;
        if (next !== line) await this.replace(this.threadPath(repo, source), JSON.stringify({ source, version, line: next } satisfies Taught));
      }
      const before = await this.get(this.path(repo, "operator")) ?? await this.versioned(repo) ?? "";
      if (!taught.length) await this.replace(this.path(repo, "operator"), text);
      else if (joined(own) !== joined(linesOf(before))) await this.replace(this.path(repo, "operator"), joined(own));
      return (await this.read(repo)).revision;
    });
  }
}
