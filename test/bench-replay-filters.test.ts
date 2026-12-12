import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { auditConfig, createAuditRun } from "../src/audit.js";
import { placement, readRun, replayedSessions, type Replayed } from "../bench/replay-filters.mjs";

let dir = "";
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("replay of the filters", () => {
  it("answers every phase but truth and the gate from the record, blobs included, and runs those two once", async () => {
    dir = mkdtempSync(join(tmpdir(), "leveret-filters-test-"));
    const audit = (await createAuditRun(auditConfig(dir, { LEVERET_TRACE_ROOT: join(dir, "runs"), LEVERET_TRACE_SINKS: "private" }), "run-1"))!;
    const report = "x".repeat(100_000);
    await audit.record("result", "phase_submitted", { result: { candidates: [], report } }, { phase: "lens-security", attempt: 1 });
    await audit.record("result", "phase_submitted", { result: ["old verdict"] }, { phase: "probe-C1-C2", attempt: 1 });
    await audit.record("result", "phase_submitted", { result: [{ id: "G1" }] }, { phase: "suggest-1", attempt: 1 });
    await audit.flush();
    const events = await readRun(audit.partialDir);
    expect(events.some((event) => event.payload_ref)).toBe(true);
    const ran: string[] = [];
    const session = (phase: string, prompt = "p", fail = false) => replayedSessions(events, dir)(phase, { prompt, instructions: "i" }, async () => {
      ran.push(phase);
      if (fail) throw new Error("stopped");
      return [`new verdict ${ran.length}`];
    });
    expect(await session("lens-security")).toEqual({ candidates: [], report });
    await expect(session("lens-concurrency")).rejects.toThrow("phase lens-concurrency was not recorded");
    await expect(session("suggest-1")).rejects.toThrow("phase suggest-1 was not recorded");
    expect(ran).toEqual([]);
    expect(await session("probe-C1-C2")).toEqual(["new verdict 1"]);
    await expect(session("gate-G1-G1", "p", true)).rejects.toThrow("stopped");
    // started again: the finished session serves, the stopped one runs, and so does one whose prompt changed
    expect(await session("probe-C1-C2")).toEqual(["new verdict 1"]);
    expect(await session("gate-G1-G1")).toEqual(["new verdict 3"]);
    expect(await session("probe-C1-C2", "other")).toEqual(["new verdict 4"]);
    expect(statSync(join(dir, "probe-C1-C2.json")).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(dir, "probe-C1-C2.json"), "utf8")).toContain("new verdict 4");
  });

  it("places a candidate by its cause, whichever member leads it", () => {
    const item = { file: "a.ts", line: 1, title: "t", evidence: "e", tier: "minor" as const, scope: "in-diff" as const };
    const result = {
      report: [{ ...item, id: "security/C1" }, { ...item, id: "cleanup/C2", fault: "loud" }],
      run_configuration: { discovery: {
        probe: ["security/C1", "cleanup/C1", "cleanup/C2", "cleanup/C3", "ui/C4a", "ui/C4b"].map((id) => ({ id, row: { verdict: id === "cleanup/C3" || id === "ui/C4b" ? "disclosed" : "confirmed" } })),
        gate: [{ findings: ["security/C1", "cleanup/C1"], verdict: "demonstrated", fault: "none" }, { findings: ["ui/C4a"], verdict: "unreachable" }, { findings: ["cleanup/C2"], verdict: "demonstrated", fault: "loud" }],
      } },
    } as unknown as Replayed;
    expect(placement(result, "cleanup/C1")).toEqual({ published: true, inline: true, why: "published: confirmed, demonstrated" });
    expect(placement(result, "cleanup/C2")).toEqual({ published: true, inline: false, why: "published: confirmed, demonstrated, fault loud" });
    expect(placement(result, "cleanup/C3")).toEqual({ published: false, inline: false, why: "withheld: disclosed" });
    // truth split the candidate
    expect(placement(result, "ui/C4")).toEqual({ published: false, inline: false, why: "withheld: confirmed, unreachable; withheld: disclosed" });
    expect(() => placement(result, "ui/C9")).toThrow("no candidate ui/C9");
  });
});
