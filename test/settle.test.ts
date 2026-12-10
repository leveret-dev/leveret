import { describe, expect, it } from "vitest";
import { Settler } from "../src/app/settle.js";

function clock() {
  let now = 0;
  const waiting: { until: number; resolve: () => void }[] = [];
  const sleep = (ms: number) => new Promise<void>((resolve) => waiting.push({ until: now + ms, resolve }));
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
    void settler.wait("o/r#1", true, 100).then((go) => { ran = go; });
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
    void settler.wait("o/r#1", false, 100).then((go) => results.push(`push1:${go}`));
    await advance(10);
    void settler.wait("o/r#1", true, 100).then((go) => results.push(`command:${go}`));
    await advance(10);
    void settler.wait("o/r#1", false, 100).then((go) => results.push(`push2:${go}`));
    await advance(100);
    expect(results.sort()).toEqual(["command:true", "push1:false", "push2:false"]);
    let again: boolean | undefined;
    void settler.wait("o/r#1", false, 100).then((go) => { again = go; });
    await advance(100);
    expect(again).toBe(true);
  });

  it("stops waiting when the review is cancelled", async () => {
    const settler = new Settler();
    const controller = new AbortController();
    const waiting = settler.wait("o/r#1", false, 60_000, controller.signal);
    controller.abort();
    await expect(waiting).rejects.toThrow();
  });
});
