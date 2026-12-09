import { readdir } from "node:fs/promises";
import { request } from "node:http";
import { join } from "node:path";
import type { ControlResult } from "../app/activity.js";
import type { Activity } from "./operator.js";

interface Reply { instance: string; body: string }

function call(socketPath: string, method: string, path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = request({ socketPath, method, path, timeout: 10_000 }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => { body += chunk; });
      res.on("error", reject);
      res.on("end", () => res.statusCode === 200 ? resolve(body) : reject(new Error(`instance answered ${res.statusCode}`)));
    });
    req.on("timeout", () => req.destroy(new Error("instance did not answer")));
    req.on("error", reject);
    req.end();
  });
}

/** Sums the samples of each series across instances; HELP and TYPE lines appear once, each family's lines together. */
export function sumMetrics(texts: string[]): string {
  const families = new Map<string, Map<string, number | undefined>>();
  for (const text of texts) {
    let family = "";
    for (const line of text.split("\n")) {
      if (!line) continue;
      if (line.startsWith("#")) family = line.split(" ")[2] ?? "";
      const lines = families.get(family) ?? families.set(family, new Map()).get(family)!;
      if (line.startsWith("#")) {
        if (!lines.has(line)) lines.set(line, undefined);
        continue;
      }
      const cut = line.lastIndexOf(" ");
      const series = line.slice(0, cut);
      lines.set(series, (lines.get(series) ?? 0) + Number(line.slice(cut + 1)));
    }
  }
  return [...families.values()].flatMap((lines) => [...lines])
    .map(([line, value]) => value === undefined ? line : `${line} ${value}`).join("\n") + "\n";
}

/** The App server instances that serve an instance API in `dir` (src/app/instance-api.ts), seen as one. */
export class Instances implements Activity {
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

  async list(): Promise<unknown[]> {
    const reviews = (await this.each("GET", "/api/activity"))
      .flatMap(({ instance, body }) => (JSON.parse(body) as { startedAt: string }[]).map((review) => ({ ...review, instance })));
    return reviews.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  /** Review ids are UUIDs: the first instance that knows the review owns it. */
  private async control(id: string, action: "cancel" | "retry"): Promise<ControlResult> {
    for (const name of await this.sockets()) {
      const result = await call(join(this.dir, name), "POST", `/api/reviews/${id}/${action}`)
        .then((body) => JSON.parse(body) as ControlResult, () => "missing" as const);
      if (result !== "missing") return result;
    }
    return "missing";
  }

  cancel(id: string): Promise<ControlResult> { return this.control(id, "cancel"); }
  retry(id: string): Promise<ControlResult> { return this.control(id, "retry"); }

  async metrics(): Promise<string> {
    return sumMetrics((await this.each("GET", "/metrics")).map((reply) => reply.body));
  }
}
