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
    expect(await store.save("owner/repo", learning("Host convention"), baseline.revision)).toBe(true);
    expect(await store.save("owner/repo", learning("Stale edit"), baseline.revision)).toBe(false);
    await store.observe("owner/repo", learning("Later base convention"));
    expect(await store.override("owner/REPO")).toBe(learning("Host convention"));
    expect(await store.override("owner/other")).toBeUndefined();
    expect((await store.read("owner/other")).text).toBe("");
    await expect(store.read("../repo")).rejects.toThrow("invalid repository");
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
    expect(await store.override("owner/repo")).toBeUndefined();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
