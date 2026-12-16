import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { OperatorLearnings } from "../src/app/learnings.js";

const learning = (text: string) => `${JSON.stringify({ kind: "convention", text, author: "maintainer", created: "2026-01-01" })}\n`;

it("keeps repository learnings separate and applies a saved edit over the versioned baseline", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-learning-test-"));
  try {
    const store = new OperatorLearnings(dir);
    await store.observe("owner/Repo", learning("Base convention"));
    const baseline = await store.read("owner/repo");
    expect(baseline).toMatchObject({ location: "repository", text: learning("Base convention") });
    expect(await store.save("owner/repo", learning("Host convention"), baseline.revision)).toBe((await store.read("owner/repo")).revision);
    expect(await store.save("owner/repo", learning("Stale edit"), baseline.revision)).toBeUndefined();
    await store.observe("owner/repo", learning("Later base convention"));
    expect(await store.override("owner/REPO")).toBe(learning("Host convention"));
    expect(await store.override("owner/other")).toBeUndefined();
    expect((await store.read("owner/other")).text).toBe("");
    await expect(store.read("../repo")).rejects.toThrow("invalid repository");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("marks an oversized baseline as unavailable instead of preserving a stale editable copy", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-learning-test-"));
  try {
    const store = new OperatorLearnings(dir);
    await store.observe("owner/repo", learning("Original"));
    const { revision } = await store.read("owner/repo");
    await store.observe("owner/repo", learning("x".repeat(128 * 1024)));
    await expect(store.read("owner/repo")).rejects.toThrow("size limit");
    await expect(store.save("owner/repo", learning("Stale edit"), revision)).rejects.toThrow("size limit");
    expect(await store.override("owner/repo")).toBeUndefined();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("rejects malformed entries before changing an override", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-learning-test-"));
  try {
    const store = new OperatorLearnings(dir);
    const { revision } = await store.read("owner/repo");
    await expect(store.save("owner/repo", '{"kind":"convention"}\n', revision)).rejects.toThrow("invalid learning on line 1");
    await expect(store.save("owner/repo", learning("x").replace("}", ',"area":"unwritten"}'), revision)).rejects.toThrow("invalid learning on line 1");
    expect(await store.override("owner/repo")).toBeUndefined();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

it("joins what threads taught to whichever file is in effect, and keeps edits of it with the threads", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leveret-learning-test-"));
  try {
    const store = new OperatorLearnings(dir);
    // a blue/green peer on the same directory
    const peer = new OperatorLearnings(dir);
    const rule = (text: string) => ({ kind: "convention" as const, text, author: "maintainer", created: "2026-01-02" });
    const taught = (text: string, source: string) => `${JSON.stringify({ ...rule(text), source })}\n`;
    await store.observe("o/r", learning("Versioned"));
    await Promise.all([store.learn("o/r", "https://x/1", "v1", rule("One")), peer.learn("o/r", "https://x/2", "v1", rule("Two"))]);
    expect(await store.override("o/r", learning("Versioned later"))).toBe(learning("Versioned later") + taught("One", "https://x/1") + taught("Two", "https://x/2"));
    expect([await peer.judged("o/r", "https://x/1", "v1"), await peer.judged("o/r", "https://x/1", "v2")]).toEqual([true, false]);

    // one rule edited, one deleted: no override, so the versioned file stays in effect
    const { revision } = await store.read("o/r");
    expect(await store.save("o/r", learning("Versioned") + taught("One, edited", "https://x/1"), revision)).toBe((await store.read("o/r")).revision);
    expect(await store.override("o/r", learning("Versioned later"))).toBe(learning("Versioned later") + taught("One, edited", "https://x/1"));
    expect(await store.judged("o/r", "https://x/2", "v1")).toBe(true);

    // an edit of the versioned part overrides it, as before
    await store.save("o/r", learning("Mine") + taught("One, edited", "https://x/1"), (await store.read("o/r")).revision);
    expect(await store.override("o/r", learning("Versioned later"))).toBe(learning("Mine") + taught("One, edited", "https://x/1"));
    // a versioned line this version cannot read stops nothing
    await store.observe("o/s", "<<<<<<< HEAD\n");
    await store.learn("o/s", "https://x/3", "v1", rule("Three"));
    expect(await store.override("o/s", "<<<<<<< HEAD\n")).toBe(`<<<<<<< HEAD\n${taught("Three", "https://x/3")}`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
