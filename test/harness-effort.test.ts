import { describe, expect, it } from "vitest";
import { harnessEffort } from "../src/runner/harness-env.js";

describe("harnessEffort", () => {
  it("maps Leveret's level to the nearest level the harness takes, never above it unless nothing lower exists", () => {
    expect(harnessEffort("codex", "max")).toBe("xhigh");
    expect(harnessEffort("codex", "off")).toBe("off");
    expect(harnessEffort("codex", "minimal")).toBe("minimal");
    expect(harnessEffort("claude", "max")).toBe("max");
    expect(harnessEffort("claude", "minimal")).toBe("low");
    expect(harnessEffort("claude", "off")).toBe("low");
    for (const harness of ["grok", "antigravity"] as const) {
      expect(harnessEffort(harness, "max")).toBe("xhigh");
      expect(harnessEffort(harness, "xhigh")).toBe("xhigh");
      expect(harnessEffort(harness, "medium")).toBe("medium");
      expect(harnessEffort(harness, "minimal")).toBe("low");
    }
  });

  it("applies the host's cap first, then the harness's map", () => {
    expect(harnessEffort("claude", "max", "medium")).toBe("medium");
    expect(harnessEffort("codex", "high", "max")).toBe("high");
    // capped to minimal, which Claude Code does not take: the nearest it does
    expect(harnessEffort("claude", "high", "minimal")).toBe("low");
    expect(harnessEffort("codex", "max", undefined)).toBe("xhigh");
  });
});
