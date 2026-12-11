import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { chmod, copyFile, lstat, mkdir, open, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { SESSION_FILE } from "../runner/operator-progress.js";

/**
 * Finished reviews on disk, under `$LEVERET_DATA/review-history` (mode 0700), so the dashboard shows them after a
 * restart or a blue/green handover:
 *
 * - `<instance>.jsonl`: one row per review the instance finished. Only that instance appends to its file; the other
 *   reads it, so two instances alive during a deploy never write one file.
 * - `<id>/details.json`: its pipeline and containers.
 * - `<id>/output/`: the runner's copies of its harnesses' output (`<container>.<harness>.log`), each cut to its last
 *   `OUTPUT_FILE_BYTES` and the review to `OUTPUT_REVIEW_BYTES`, with a marker line where it was cut.
 *
 * All of it is untrusted reviewed-checkout content (files 0600): the operator token alone reads it. Everything older
 * than the configured days goes.
 */

/** A finished review's row, as the dashboard lists it. */
export interface HistoryRow {
  id: string;
  review: { repo: string; pr: number; headSha: string; action: string };
  startedAt: string;
  finishedAt: string;
  elapsedMs: number;
  outcome: string;
  reason?: string;
  /** The instance that ran it. */
  instance: string;
}

export const OUTPUT_FILE_BYTES = 4 << 20;
export const OUTPUT_REVIEW_BYTES = 64 << 20;
const ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

const isRow = (value: unknown): value is HistoryRow => {
  const row = value as HistoryRow;
  return Boolean(row && typeof row === "object" && typeof row.id === "string" && ID.test(row.id) && row.review && typeof row.review.repo === "string"
    && typeof row.review.pr === "number" && typeof row.startedAt === "string" && typeof row.finishedAt === "string"
    && typeof row.elapsedMs === "number" && typeof row.outcome === "string" && typeof row.instance === "string");
};

export class ReviewHistory {
  /** How far each instance's file was read, and which file that was: a peer appends to its own while this one runs. */
  private readonly offsets = new Map<string, { ino: number; offset: number }>();

  constructor(readonly dir: string, readonly instance: string, private readonly days: () => number) {}

  private get index(): string { return join(this.dir, `${this.instance}.jsonl`); }
  retentionMs(): number { return this.days() * DAY_MS; }
  private cutoff(): number { return Date.now() - this.retentionMs(); }
  output(id: string): string { return join(this.dir, id, "output"); }

  /** Copies a review's output before the runner's folder goes; the newest end of each file is kept. */
  async keepOutput(id: string, from: string): Promise<void> {
    if (!ID.test(id)) return;
    const to = this.output(id);
    await mkdir(to, { recursive: true, mode: 0o700 });
    let budget = OUTPUT_REVIEW_BYTES;
    const names = (await readdir(from).catch(() => [] as string[])).sort();
    // the sessions' records first: they are small, and the output files could take the whole budget
    for (const name of [...names.filter((file) => SESSION_FILE.test(file)), ...names.filter((file) => /^[a-z0-9-]+\.[a-z]+\.log(?:\.1)?$/.test(file))]) {
      const source = join(from, name);
      // only the runner's own files: never a link out of its folder
      const info = await lstat(source).catch(() => undefined);
      if (!info?.isFile()) continue;
      // a session's record is JSON: whole, or not at all
      if (SESSION_FILE.test(name) && info.size > Math.min(OUTPUT_FILE_BYTES, budget)) continue;
      const keep = Math.min(info.size, OUTPUT_FILE_BYTES, budget);
      budget -= keep;
      try {
        if (keep === info.size) {
          // a copy keeps its source's mode: this one holds reviewed-checkout content
          await copyFile(source, join(to, name));
          await chmod(join(to, name), 0o600);
        } else {
          const handle = await open(source, "r");
          try {
            const buffer = Buffer.alloc(keep);
            await handle.read(buffer, 0, keep, info.size - keep);
            await writeFile(join(to, name), Buffer.concat([Buffer.from(`\t[${info.size - keep} earlier bytes of this output were not kept]\n`), buffer]), { mode: 0o600 });
          } finally {
            await handle.close().catch(() => {});
          }
        }
      } catch {
        // one file that fails to copy leaves the others to copy
      }
    }
  }

  /** Records a finished review: its details, then its row. Synchronous, as the review's end is. */
  save(row: HistoryRow, details: unknown): void {
    if (!ID.test(row.id)) return;
    mkdirSync(join(this.dir, row.id), { recursive: true, mode: 0o700 });
    writeFileSync(join(this.dir, row.id, "details.json"), JSON.stringify(details), { mode: 0o600 });
    appendFileSync(this.index, `${JSON.stringify(row)}\n`, { mode: 0o600 });
  }

  async details(id: string): Promise<unknown> {
    if (!ID.test(id)) return undefined;
    try { return JSON.parse(await readFile(join(this.dir, id, "details.json"), "utf8")); } catch { return undefined; }
  }

  /** Rows every instance appended since the last call, not yet too old. */
  async read(): Promise<HistoryRow[]> {
    const rows: HistoryRow[] = [];
    const cutoff = this.cutoff();
    for (const name of (await readdir(this.dir).catch(() => [] as string[])).filter((file) => file.endsWith(".jsonl"))) {
      const path = join(this.dir, name);
      const handle = await open(path, "r").catch(() => undefined);
      if (!handle) continue;
      try {
        const { size, ino } = await handle.stat();
        // a peer that pruned its file at its start replaced it (a new inode): read it again from the top
        const known = this.offsets.get(name);
        const from = known && known.ino === ino && known.offset <= size ? known.offset : 0;
        const buffer = Buffer.alloc(size - from);
        await handle.read(buffer, 0, buffer.length, from);
        const text = buffer.toString("utf8");
        const end = text.lastIndexOf("\n") + 1;
        // a line still being appended waits for its end
        this.offsets.set(name, { ino, offset: from + Buffer.byteLength(text.slice(0, end)) });
        for (const line of text.slice(0, end).split("\n")) {
          if (!line) continue;
          try {
            const row: unknown = JSON.parse(line);
            if (isRow(row) && Date.parse(row.finishedAt) >= cutoff) rows.push(row);
          } catch { /* a line another version wrote */ }
        }
      } finally {
        await handle.close();
      }
    }
    return rows;
  }

  /** Drops what is older than the configured days: this instance's rows, and every review's folder. */
  async prune(): Promise<void> {
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    const cutoff = this.cutoff();
    // synchronous, as `save` is: a review that finishes meanwhile cannot append between the read and the rename
    let text = "";
    try { text = readFileSync(this.index, "utf8"); } catch { /* no rows yet */ }
    const kept = text.split("\n").filter((line) => {
      try { const row: unknown = JSON.parse(line); return isRow(row) && Date.parse(row.finishedAt) >= cutoff; } catch { return false; }
    });
    writeFileSync(`${this.index}.tmp`, kept.map((line) => `${line}\n`).join(""), { mode: 0o600 });
    renameSync(`${this.index}.tmp`, this.index);
    this.offsets.delete(`${this.instance}.jsonl`);
    for (const name of await readdir(this.dir)) {
      if (!ID.test(name)) continue;
      const info = await stat(join(this.dir, name)).catch(() => undefined);
      if (info && info.mtimeMs < cutoff) await rm(join(this.dir, name), { recursive: true, force: true });
    }
  }
}
