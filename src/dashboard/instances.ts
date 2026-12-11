import { readdir } from "node:fs/promises";
import { request } from "node:http";
import { join } from "node:path";
import type { ControlResult } from "../app/activity.js";
import type { Activity } from "./operator.js";

export interface Reply { instance: string; body: string }

/** A socket nothing listens on: its instance is gone. */
const gone = (error: unknown): boolean => ["ECONNREFUSED", "ENOENT"].includes((error as NodeJS.ErrnoException).code ?? "");

function call(socketPath: string, method: string, path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = request({ socketPath, method, path, timeout: 10_000 }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => { body += chunk; });
      res.on("error", reject);
      res.on("end", () => res.statusCode === 200 ? resolve(body) : reject(Object.assign(new Error(`instance answered ${res.statusCode}`), { status: res.statusCode })));
    });
    req.on("timeout", () => req.destroy(new Error("instance did not answer")));
    req.on("error", reject);
    req.end();
  });
}

/**
 * Labels each instance's samples with its port, as `server`, keeping HELP and TYPE once and each family's lines
 * together. Not summed: an instance that exits after a drain would make the summed counters fall.
 */
export function mergeMetrics(replies: Reply[]): string {
  const families = new Map<string, string[]>();
  for (const { instance, body } of replies) {
    let family = "";
    for (const line of body.split("\n")) {
      if (!line) continue;
      const comment = line.startsWith("#");
      if (comment) family = line.split(" ")[2] ?? "";
      const lines = families.get(family) ?? families.set(family, []).get(family)!;
      if (comment) {
        // one HELP and one TYPE per family, even when two versions word them differently
        const directive = line.split(" ", 3).join(" ");
        if (!lines.some((seen) => seen.split(" ", 3).join(" ") === directive)) lines.push(line);
        continue;
      }
      const brace = line.indexOf("{");
      const space = line.indexOf(" ");
      lines.push(brace !== -1 && brace < space
        ? `${line.slice(0, brace + 1)}server="${instance}",${line.slice(brace + 1)}`
        : `${line.slice(0, space)}{server="${instance}"}${line.slice(space)}`);
    }
  }
  return [...families.values()].flat().join("\n") + "\n";
}

interface Review { id: string; repo: string; pr: number; status: string; startedAt: string; canRetry: boolean; instance: string; restored?: boolean }

const runningElsewhere = (reviews: Review[], { id, repo, pr }: Review): boolean => reviews.some((other) => other.id !== id &&
  other.repo.toLowerCase() === repo.toLowerCase() && other.pr === pr && (other.status === "running" || other.status === "cancelling"));

/** The App server instances that serve an instance API in `dir` (src/app/instance-api.ts), seen as one. */
export class Instances implements Activity {
  /** Pull requests with a retry in flight: the instances check only their own reviews, so the dashboard serializes. */
  private readonly retrying = new Set<string>();

  constructor(private readonly dir: string) {}

  private async sockets(): Promise<string[]> {
    try {
      return (await readdir(this.dir)).filter((name) => /^\d+\.sock$/.test(name)).sort();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }

  /** Each reachable instance's answer; a stale socket or a stopped instance is skipped. */
  private async each(method: string, path: string): Promise<Reply[]> {
    const replies = await Promise.all((await this.sockets()).map((name) =>
      call(join(this.dir, name), method, path).then((body) => ({ instance: name.slice(0, -".sock".length), body }), () => undefined)));
    return replies.filter((reply) => reply !== undefined);
  }

  async list(): Promise<Review[]> {
    const byId = new Map<string, Review>();
    // every instance reads the others' history: a review shows once, from the instance that still holds it live
    for (const { instance, body } of await this.each("GET", "/api/activity")) {
      for (const review of JSON.parse(body) as Review[]) {
        const known = byId.get(review.id);
        if (!known || (known.restored && !review.restored)) byId.set(review.id, { ...review, instance: review.instance ?? instance });
      }
    }
    const reviews = [...byId.values()];
    // each instance knows only its own reviews: a pull request under review on another one is not retried
    for (const review of reviews) if (review.canRetry && runningElsewhere(reviews, review)) review.canRetry = false;
    return reviews.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  /** Review ids are UUIDs: the first instance that knows the review owns it. */
  private async control(id: string, action: "cancel" | "retry"): Promise<ControlResult> {
    let unreachable = false;
    for (const name of await this.sockets()) {
      try {
        const result = JSON.parse(await call(join(this.dir, name), "POST", `/api/reviews/${id}/${action}`)) as ControlResult;
        if (result !== "missing") return result;
      } catch (error) {
        // a refused or vanished socket is a gone instance's; any other failure may hide the owner
        if (!gone(error)) unreachable = true;
      }
    }
    return unreachable ? "unavailable" : "missing";
  }

  /** The instance that ran the review answers, else one that restored it; undefined when none does. */
  async details(id: string): Promise<unknown> {
    let failure: unknown;
    let restored: object | undefined;
    for (const name of await this.sockets()) {
      try {
        // a review read back from the history names the instance that ran it
        const details = { instance: name.slice(0, -".sock".length), ...JSON.parse(await call(join(this.dir, name), "GET", `/api/reviews/${id}`)) as object };
        // as in `list`: the instance that still holds the review live answers for it, a restored copy only without one
        if (!(details as { restored?: boolean }).restored) return details;
        restored ??= details;
      } catch (error) {
        // as in `control`: a gone instance's socket hides no review, any other failure may
        if ((error as { status?: number }).status !== 404 && !gone(error)) failure = error;
      }
    }
    if (restored) return restored;
    if (failure) throw failure;
    return undefined;
  }

  /** A review's on-demand part (`path` under `/api/reviews/<id>/`): the first instance that has it answers. */
  async part(id: string, path: string): Promise<unknown> {
    let failure: unknown;
    for (const name of await this.sockets()) {
      try {
        return JSON.parse(await call(join(this.dir, name), "GET", `/api/reviews/${id}/${path}`));
      } catch (error) {
        if ((error as { status?: number }).status !== 404 && !gone(error)) failure = error;
      }
    }
    if (failure) throw failure;
    return undefined;
  }

  entry(id: string, container: string, ref: string): Promise<unknown> { return this.part(id, `entries/${encodeURIComponent(container)}/${encodeURIComponent(ref)}`); }
  sessions(id: string, step: string): Promise<unknown> { return this.part(id, `sessions/${encodeURIComponent(step)}`); }

  cancel(id: string): Promise<ControlResult> { return this.control(id, "cancel"); }
  async retry(id: string): Promise<ControlResult> {
    const reviews = await this.list();
    const review = reviews.find((item) => item.id === id);
    if (!review) return this.control(id, "retry");
    const key = `${review.repo.toLowerCase()}#${review.pr}`;
    if (this.retrying.has(key) || runningElsewhere(reviews, review)) return "conflict";
    // held until the owner answers: by then the retried review runs, so a later listing sees it
    this.retrying.add(key);
    try {
      return await this.control(id, "retry");
    } finally {
      this.retrying.delete(key);
    }
  }

  async metrics(): Promise<string> {
    return mergeMetrics(await this.each("GET", "/metrics"));
  }
}
