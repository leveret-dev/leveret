import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

export const MAX_LEARNINGS_BYTES = 128 * 1024;
export const validLearningRepo = (repo: string): boolean =>
  /^[a-z0-9-]{1,100}\/[a-z0-9_.-]{1,100}$/i.test(repo) && !repo.endsWith("/.") && !repo.endsWith("/..");

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const learning = z.union([
  z.strictObject({ kind: z.literal("convention"), text: z.string().trim().min(1), author: z.string().trim().min(1), scope: z.array(z.string().min(1)).optional(), source: z.url().optional(), created: date }),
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

export class OperatorLearnings {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly root: string) {}

  private path(repo: string, kind: "repository" | "operator"): string {
    if (!validLearningRepo(repo)) throw new InvalidLearning("invalid repository name");
    return join(this.root, `${sha256(repo.toLowerCase())}.${kind}.${kind === "repository" ? "json" : "jsonl"}`);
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
    await mkdir(this.root, { recursive: true, mode: 0o700 });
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

  async override(repo: string): Promise<string | undefined> {
    return this.get(this.path(repo, "operator"));
  }

  async read(repo: string): Promise<{ text: string; location: "repository" | "operator"; revision: string }> {
    const override = await this.override(repo);
    if (override !== undefined) return { text: override, location: "operator", revision: sha256(`operator\0${override}`) };
    const snapshot = await this.get(this.path(repo, "repository"));
    const text: string | null = snapshot === undefined ? "" : JSON.parse(snapshot).text;
    if (text === null) throw new InvalidLearning("repository learnings exceed the size limit and must be edited in the repository");
    return { text, location: "repository", revision: sha256(`repository\0${text}`) };
  }

  /**
   * Puts what a review thread taught in the repository's learnings, in place of what that thread taught before; null
   * takes that back. It writes the operator's override, as `save` does, and nothing when nothing changes.
   */
  learn(repo: string, source: string, entry: Omit<Extract<z.infer<typeof learning>, { kind: "convention" }>, "source"> | null): Promise<void> {
    // shortcut: the queue orders one process's writes; a blue/green peer learning in the same instant can lose one, lock the file if that happens
    return this.write(async () => {
      const { text } = await this.read(repo);
      const lines = text.split("\n").filter((line) => line.trim());
      // the operator's file is validated as saved; the repository's own may hold lines this version does not know
      const others = lines.filter((line) => { try { return (JSON.parse(line) as { source?: string }).source !== source; } catch { return true; } });
      if (!entry && others.length === lines.length) return;
      const next = [...others, ...(entry ? [JSON.stringify({ ...entry, source })] : [])].map((line) => `${line}\n`).join("");
      validate(next);
      await this.replace(this.path(repo, "operator"), next);
    });
  }

  async save(repo: string, text: string, revision: string): Promise<string | undefined> {
    validate(text);
    return this.write(async () => {
      if ((await this.read(repo)).revision !== revision) return undefined;
      await this.replace(this.path(repo, "operator"), text);
      return sha256(`operator\0${text}`);
    });
  }
}
