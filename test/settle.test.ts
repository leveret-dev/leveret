import { describe, expect, it } from "vitest";
import { Settler } from "../src/app/settle.js";
import { reviewForRetry } from "../src/app/github.js";
import { reviewJobFor } from "../src/app/webhook.js";

function clock() {
  let now = 0;
  const waiting: { until: number; resolve: () => void }[] = [];
  const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
    waiting.push({ until: now + ms, resolve });
    signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  const advance = async (ms: number) => {
    now += ms;
    for (const entry of waiting.filter((w) => w.until <= now)) {
      waiting.splice(waiting.indexOf(entry), 1);
      entry.resolve();
    }
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { settler: new Settler(() => now, sleep), advance };
}

describe("settling before a review", () => {
  it("starts a review only after the pull request has been quiet for the whole period", async () => {
    const { settler, advance } = clock();
    let ran: boolean | undefined;
    void settler.wait(settler.enter("o/r#1", true), 100).then((go) => { ran = go; });
    await advance(60);
    settler.note("o/r#1");
    await advance(60);
    expect(ran).toBeUndefined();
    settler.note("o/r#2");
    await advance(40);
    expect(ran).toBe(true);
  });

  it("lets only the newest request run, and a request someone asked for over an automatic one", async () => {
    const { settler, advance } = clock();
    const results: string[] = [];
    void settler.wait(settler.enter("o/r#1", false), 100).then((go) => results.push(`push1:${go}`));
    await advance(10);
    void settler.wait(settler.enter("o/r#1", true), 100).then((go) => results.push(`command:${go}`));
    await advance(10);
    void settler.wait(settler.enter("o/r#1", false), 100).then((go) => results.push(`push2:${go}`));
    await advance(100);
    expect(results.sort()).toEqual(["command:true", "push1:false", "push2:false"]);
    let again: boolean | undefined;
    void settler.wait(settler.enter("o/r#1", false), 100).then((go) => { again = go; });
    await advance(100);
    expect(again).toBe(true);
  });

  it("lets a full review someone asked for win over a newer plain request", async () => {
    const { settler, advance } = clock();
    const results: string[] = [];
    void settler.wait(settler.enter("o/r#1", true, true), 100).then((go) => results.push(`full:${go}`));
    await advance(10);
    void settler.wait(settler.enter("o/r#1", true), 100).then((go) => results.push(`command:${go}`));
    void settler.wait(settler.enter("o/r#1", false), 100).then((go) => results.push(`push:${go}`));
    await advance(100);
    expect(results.sort()).toEqual(["command:false", "full:true", "push:false"]);
    const later: string[] = [];
    void settler.wait(settler.enter("o/r#1", true, true), 100).then((go) => later.push(`first:${go}`));
    void settler.wait(settler.enter("o/r#1", true, true), 100).then((go) => later.push(`second:${go}`));
    await advance(100);
    expect(later.sort()).toEqual(["first:false", "second:true"]);
  });

  it("lets arrival order decide, however late a request starts waiting", async () => {
    const { settler, advance } = clock();
    const older = settler.enter("o/r#1", false);
    const newer = settler.enter("o/r#1", false);
    const results: string[] = [];
    void settler.wait(newer, 100).then((go) => results.push(`newer:${go}`));
    await advance(10);
    void settler.wait(older, 100).then((go) => results.push(`older:${go}`));
    await advance(100);
    expect(results.sort()).toEqual(["newer:true", "older:false"]);
  });

  it("hands the turn back to the newest waiting request when the request that superseded it is cancelled", async () => {
    const { settler, advance } = clock();
    const results: string[] = [];
    const controller = new AbortController();
    void settler.wait(settler.enter("o/r#1", true, true), 100, controller.signal).catch(() => results.push("full:cancelled"));
    void settler.wait(settler.enter("o/r#1", false), 100).then((go) => results.push(`push:${go}`));
    void settler.wait(settler.enter("o/r#1", true), 100).then((go) => results.push(`command:${go}`));
    controller.abort();
    await advance(100);
    expect(results.sort()).toEqual(["command:true", "full:cancelled", "push:false"]);
  });

  it("hands the turn back when the request ahead leaves before it waits, and not once it has had its turn", async () => {
    const { settler, advance } = clock();
    const results: string[] = [];
    const full = settler.enter("o/r#1", true, true);
    void settler.wait(settler.enter("o/r#1", true), 100).then((go) => results.push(`command:${go}`));
    // cancelled or skipped before its wait: the review that would have run never does
    settler.leave(full, true);
    await advance(100);
    expect(results).toEqual(["command:true"]);
    const ran = settler.enter("o/r#2", true, true);
    void settler.wait(settler.enter("o/r#2", false), 100).then((go) => results.push(`push:${go}`));
    void settler.wait(ran, 100).then((go) => results.push(`full:${go}`));
    await advance(100);
    settler.leave(ran, true);
    expect(results.sort()).toEqual(["command:true", "full:true", "push:false"]);
  });

  it("stops waiting when the review is cancelled", async () => {
    const settler = new Settler();
    const controller = new AbortController();
    const waiting = settler.wait(settler.enter("o/r#1", false), 60_000, controller.signal);
    controller.abort();
    await expect(waiting).rejects.toThrow();
  });

  it("moves a settled request to the current head, keeping only who asked and how", async () => {
    const pr = (sha: string) => ({ number: 7, state: "open", title: "t", body: "", head: { sha }, base: { ref: "main", sha: "b".repeat(40), repo: { full_name: "o/r", clone_url: "https://github.com/o/r.git" } } });
    const asked = { ...reviewJobFor(pr("a".repeat(40)) as never, "review-command", "issue_comment", "d1", 1), commentId: 5, requestedBy: "writer" };
    const access = { octokit: async () => ({ rest: { pulls: { get: async () => ({ data: pr("c".repeat(40)) }) } } }) } as never;
    expect(await reviewForRetry(asked, access, asked)).toMatchObject({ headSha: "c".repeat(40), action: "review-command", commentId: 5, requestedBy: "writer", deliveryId: "d1" });
  });
});
