import { describe, expect, it } from "vitest";
import type { ChangeSide } from "../src/change-evidence.js";
import { contextNeed, fitWindow, isContextOverflow, targetBytes } from "../src/runner/context-window.js";

describe("contextNeed", () => {
  it("counts the prompt and the scoped evidence at three bytes a token, plus a 64K-token tool margin", () => {
    expect(contextNeed({ promptBytes: 3_000, evidenceBytes: 300_000 })).toBe(1_000 + 100_000 + 64_000);
    expect(contextNeed({ promptBytes: 1, evidenceBytes: 0 })).toBe(1 + 64_000);
  });
});

describe("targetBytes", () => {
  it("sums the head's size, or the base's for a deleted file, and gives up on an unknown size", () => {
    const file = (exists: boolean, head: number | null, base: number | null, type: ChangeSide["type"] = "text") => ({ new: { exists, bytes: head, type: exists ? type : "missing" }, old: { exists: true, bytes: base, type } });
    expect(targetBytes([file(true, 100, 40), file(false, null, 30)])).toBe(130);
    expect(targetBytes([file(true, 100, 40), file(true, null, 30)])).toBeUndefined();
    // a submodule bump's commit has no size in the superproject, and no file text either
    expect(targetBytes([file(true, 100, 40), file(true, null, null, "submodule")])).toBe(100);
    expect(targetBytes([file(true, 100, 40), file(true, 3_000_000, 0, "binary")])).toBe(100);
    expect(targetBytes([])).toBe(0);
    // an added file has no base; its head's type decides
    expect(targetBytes([{ new: { exists: true, bytes: 50, type: "text" }, old: { exists: false, bytes: null, type: "missing" } }])).toBe(50);
    // a deleted file's unknown base size is unknown too
    expect(targetBytes([file(true, 100, 40), file(false, null, null)])).toBeUndefined();
    // a sized symlink or gitlink still has no file text
    expect(targetBytes([file(true, 100, 40), file(true, 30, 20, "symlink"), file(true, 250, 250, "submodule")])).toBe(100);
  });
});

describe("fitWindow", () => {
  it("picks Sol's 272K window, under the long-context price tier, while the need fits before Codex compacts", () => {
    expect(fitWindow("codex", "gpt-6.2-sol", 200_000)).toBe(272_000);
    // Codex compacts once the context reaches 90% of the window: 244,800 tokens of 272K
    expect(fitWindow("codex", "gpt-6.2-sol", 244_799)).toBe(272_000);
    expect(fitWindow("codex", "gpt-6.2-sol", 244_800)).toBe(500_000);
    expect(fitWindow("codex", "gpt-6-luna", 200_000)).toBe(272_000);
  });

  it("falls back to the largest window when nothing fits, and moves above a window a session overflowed", () => {
    expect(fitWindow("codex", "gpt-6.2-sol", 5_000_000)).toBe(872_000);
    expect(fitWindow("codex", "gpt-6.2-sol", 1_000, 272_000)).toBe(500_000);
    expect(fitWindow("codex", "gpt-6.2-sol", 1_000, 872_000)).toBeUndefined();
    expect(fitWindow("codex", "gpt-6-luna", 1_000, 272_000)).toBe(872_000);
  });

  it("leaves a model without known windows, or the harness default model, to its harness", () => {
    expect(fitWindow("claude", "claude-opus-5-5", 1_000)).toBeUndefined();
    expect(fitWindow("codex", undefined, 1_000)).toBeUndefined();
    expect(fitWindow("codex", "gpt-unknown", 1_000)).toBeUndefined();
    expect(fitWindow("codex", "constructor", 1_000)).toBeUndefined();
  });
});

describe("isContextOverflow", () => {
  it("recognizes Codex's out-of-context error and the API's code, nothing else", () => {
    expect(isContextOverflow("Codex ran out of room in the model's context window. Start a new thread or clear earlier history before retrying.")).toBe(true);
    expect(isContextOverflow("400 context_length_exceeded")).toBe(true);
    expect(isContextOverflow("rate limit exceeded")).toBe(false);
    expect(isContextOverflow(undefined)).toBe(false);
  });
});
