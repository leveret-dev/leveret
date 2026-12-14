import { describe, expect, it } from "vitest";
import { run } from "../src/exec.js";

// exec-robustness bucket from the self-review: signal deaths.

describe("run() (R6)", () => {
  it("a signal-killed child is a failure, not exit 0 with partial output", async () => {
    const r = await run("sh", ["-c", "echo partial; kill -TERM $$"], "/tmp");
    expect(r.code).not.toBe(0);
    expect(r.signal).toBe("SIGTERM");
  });
});
