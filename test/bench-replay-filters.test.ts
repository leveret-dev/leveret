import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { auditConfig, createAuditRun } from "../src/audit.js";
import { command, placement, readRun, replayedSessions, type Replayed } from "../bench/replay-filters.mjs";
import { cliParams, runtimeConfig } from "../src/runner/runner.js";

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
    // a file a stopped run cut short runs the session again
    writeFileSync(join(dir, "gate-G1-G1.json"), '{"input": "');
    expect(await session("gate-G1-G1")).toEqual(["new verdict 5"]);
    expect(statSync(join(dir, "probe-C1-C2.json")).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(dir, "probe-C1-C2.json"), "utf8")).toContain("new verdict 4");
  });

  it("places a candidate by its cause, whichever member leads it, every part of a split one, and a lead at its place", () => {
    const item = { file: "a.ts", line: 1, title: "t", evidence: "e", tier: "minor" as const, scope: "in-diff" as const };
    const result = {
      report: [{ ...item, id: "security/C1" }, { ...item, id: "cleanup/C2", fault: "loud" }, { ...item, id: "ui/C5b", line: 50 }, { ...item, id: "semgrep-1", file: "b.ts", line: 62 }],
      run_configuration: { discovery: {
        probe: ["security/C1", "cleanup/C1", "cleanup/C2", "cleanup/C3", "ui/C4a", "ui/C4b", "ui/C5a", "ui/C5b", "ui/C6"].map((id) => ({
          id, file: id === "ui/C6" ? "b.ts" : "a.ts", line: id.startsWith("ui/") ? 10 * Number(id[4]) : 1,
          row: { verdict: id === "cleanup/C3" || id === "ui/C4b" || id === "ui/C5a" || id === "ui/C6" ? "disclosed" : "confirmed" },
        })),
        gate: [{ findings: ["security/C1", "cleanup/C1"], verdict: "demonstrated", fault: "none" }, { findings: ["ui/C4a"], verdict: "unreachable" }, { findings: ["cleanup/C2"], verdict: "demonstrated", fault: "loud" }, { findings: ["ui/C5b"], verdict: "demonstrated" }],
      } },
    } as unknown as Replayed;
    expect(placement(result, "cleanup/C1", "inline")).toEqual({ ok: true, why: "published: confirmed, demonstrated" });
    expect(placement(result, "cleanup/C2", "inline")).toEqual({ ok: false, why: "published: confirmed, demonstrated, fault loud" });
    expect(placement(result, "cleanup/C2", "published").ok).toBe(true);
    expect(placement(result, "cleanup/C3", "not published")).toEqual({ ok: true, why: "withheld: disclosed" });
    expect(placement(result, "ui/C4", "not published")).toEqual({ ok: true, why: "withheld: confirmed, unreachable; withheld: disclosed" });
    // truth split it and withheld one part: which part the label meant is unknown, so neither label passes
    expect(placement(result, "ui/C5", "inline")).toEqual({ ok: false, why: "withheld: disclosed; published: confirmed, demonstrated" });
    expect(placement(result, "ui/C5", "not published").ok).toBe(false);
    // truth withheld it, but the recorded verifier published a lead at its place
    expect(placement(result, "ui/C6", "not published")).toEqual({ ok: false, why: "published: disclosed, as lead semgrep-1" });
    expect(placement(result, "ui/C6", "published").ok).toBe(false);
    expect(() => placement(result, "ui/C9", "inline")).toThrow("no candidate ui/C9");
  });

  it("passes the runner only arguments lenses/v1 accepts", () => {
    const { wanted, positionals, argv } = command(["--case", "4595", "cases.json", "runs", "out", "--", "--harness", "codex"]);
    expect({ wanted, positionals }).toEqual({ wanted: ["4595"], positionals: ["cases.json", "runs", "out"] });
    expect(runtimeConfig(cliParams(argv), {})).toMatchObject({ harness: "codex", discoveryMode: "lenses/v1" });
  });
});
