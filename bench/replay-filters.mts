// Replays only the truth check and the gate on the candidates of recorded reviews (#232): what the filters now withhold,
// and what they wrongly lose, without paying for the lens sessions. Reads GitHub, posts nothing.
// Usage: npx tsx bench/replay-filters.mts <cases.json> <runs-dir> <out-dir> [runner flags...]
// <runs-dir>/<run-id>/ is a run's audit directory. GH_TOKEN reads GitHub; the runner's own environment (logins,
// LEVERET_MODEL_ROUTING) applies. Run `npm run build` first: the containers mount dist/.
// Writes <out-dir>/<run-id>.json, the whole result, and prints one line per expected finding.
// shortcut: a push review's previous findings are not rebuilt, so its replay judges only the new candidates
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { readAuditEvents, type EventRecord } from "../src/audit-inspect.js";
import { readDiscussion } from "../src/app/discussion.js";
import { tokenAccess } from "../src/app/github.js";
import { postsInline, type ReportItem } from "../src/app/render.js";
import { writeEvidencePack } from "../src/evidence-pack.js";
import { isEntryPoint } from "../src/path.js";
import { runReview } from "../src/runner/runner.js";
import { writeGuidanceResult } from "../src/semantic-checks.js";
import { writeWorkItem } from "../src/work-item.js";

/** One recorded review; `expect` names a lens candidate of it (`security/C1`) and whether it must still post inline. */
export interface Case { run: string; repo: string; pr: number; expect: Array<{ id: string; want: "inline" | "not inline"; note?: string }> }

/** A run's events with the payloads the archive keeps as blobs. */
export async function readRun(dir: string): Promise<EventRecord[]> {
  const events = await readAuditEvents(dir, { maxBytes: 1024 ** 3, maxEvents: 1_000_000 });
  return Promise.all(events.map(async (event) => event.payload_ref
    ? { ...event, payload: JSON.parse(await readFile(join(dir, "blobs", "sha256", event.payload_ref.sha256), "utf8")) as unknown }
    : event));
}

/** The recorded answer of each phase but truth and the gate, which run; one never recorded fails, rather than be paid for. */
export function recordedPhases(events: readonly EventRecord[]): (phase: string) => unknown {
  const results = new Map(events.flatMap((event) => event.event === "phase_submitted" && event.phase
    ? [[event.phase, (event.payload as { result: unknown }).result] as const] : []));
  return (phase) => {
    if (/^(probe|gate)-/.test(phase)) return undefined;
    if (!results.has(phase)) throw new Error(`phase ${phase} was not recorded`);
    return results.get(phase);
  };
}

interface Row { id: string; row: { verdict: string } }
interface GateGroup { findings: string[]; verdict: string; fault?: string }
export interface Replayed { report: ReportItem[]; run_configuration: { discovery: { probe: Row[]; gate: GateGroup[] } } }

/**
 * Where a candidate ended, published under whichever member leads its cause. Truth may split a candidate (`C4a`, `C4b`),
 * and not the same way each time: it is inline when any part is.
 */
export function placement(result: Replayed, id: string): { inline: boolean; why: string } {
  const { probe, gate } = result.run_configuration.discovery;
  const parts = probe.filter((item) => item.id.replace(/[a-z]$/, "") === id).map(({ id: part, row }) => {
    const group = gate.find((item) => item.findings.includes(part));
    const posted = result.report.find((item) => item.id === part || group?.findings.includes(String(item.id)));
    const why = [row.verdict, group?.verdict, group?.fault && group.fault !== "none" ? `fault ${group.fault}` : ""].filter(Boolean).join(", ");
    return { inline: posted !== undefined && postsInline(posted), why: `${posted ? "published" : "withheld"}: ${why}` };
  });
  if (!parts.length) throw new Error(`no candidate ${id} in the replayed run`);
  return { inline: parts.some((part) => part.inline), why: parts.map((part) => part.why).join("; ") };
}

async function replay(item: Case, runsDir: string, outDir: string, argv: string[], token: string): Promise<Replayed> {
  const events = await readRun(join(runsDir, item.run));
  const payload = <T,>(name: string): T => {
    const event = events.find((found) => found.event === name);
    if (event?.payload === undefined) throw new Error(`run ${item.run} has no ${name} record`);
    return event.payload as T;
  };
  const { base, head } = payload<{ base: string; head: string }>("change_manifest");
  const context = payload<{ workItem?: Parameters<typeof writeWorkItem>[1] }>("work_item_context");
  if (!context.workItem) throw new Error(`run ${item.run} has no work item`);
  const work = await mkdtemp(join(tmpdir(), "leveret-filters-"));
  try {
    const repo = join(work, "repo");
    const host = join(work, "host");
    await Promise.all([mkdir(repo), mkdir(host)]);
    const git = (...args: string[]) => execFileSync("git", ["-C", repo, ...args], { stdio: ["ignore", "ignore", "inherit"] });
    git("init", "-q");
    git("fetch", "-q", `https://github.com/${item.repo}.git`, base, head);
    git("checkout", "-q", "--detach", head);
    const pack = await writeEvidencePack(repo, join(host, "pack.json"), payload<{ pack: Parameters<typeof writeEvidencePack>[2] }>("evidence_pack").pack);
    const guidance = await writeGuidanceResult(repo, join(host, "guidance.json"), payload<{ guidance: Parameters<typeof writeGuidanceResult>[2] }>("guidance_result").guidance);
    const { body, author_login: author } = context.workItem.fields;
    const file = async (name: string, value: unknown) => {
      await writeFile(join(host, name), JSON.stringify(value));
      return join(host, name);
    };
    // only what people had written when this review ran
    const discussion = await readDiscussion(tokenAccess(token), item.repo, item.pr, { body: body.value ?? "", author: author.value ?? "" }, events[0]!.wall_time);
    const prior = payload<unknown[]>("prior_findings");
    const scope = payload<{ mode: string }>("review_scope");
    const { GH_TOKEN: _token, ...inherited } = process.env;
    let output = "";
    await runReview({
      runtimeDir: await mkdtemp(join(work, "runtime-")),
      env: {
        ...inherited,
        LEVERET_REPO: repo, LEVERET_BASE: base,
        LEVERET_WORK_ITEM: (await writeWorkItem(host, context.workItem)).path,
        LEVERET_EVIDENCE_PACK: pack.path, LEVERET_EVIDENCE_PACK_SHA256: pack.sha256,
        LEVERET_GUIDANCE: guidance.path, LEVERET_GUIDANCE_SHA256: guidance.sha256,
        LEVERET_DISCUSSION: await file("discussion.json", discussion),
        ...(prior.length ? { LEVERET_PRIOR: await file("prior.json", prior) } : {}),
        ...(scope.mode === "incremental" ? { LEVERET_SCOPE: await file("scope.json", scope) } : {}),
      },
      argv: ["--discovery-mode", "lenses/v1", ...argv],
      recorded: recordedPhases(events),
      write: (text) => { output += text; },
    });
    await writeFile(join(outDir, `${item.run}.json`), output);
    return JSON.parse(output) as Replayed;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const [casesFile, runsDir, outDir, ...argv] = process.argv.slice(2);
  const token = process.env.GH_TOKEN;
  if (!casesFile || !runsDir || !outDir || !token) throw new Error("usage: GH_TOKEN=... replay-filters.mts <cases.json> <runs-dir> <out-dir> [runner flags...]");
  await mkdir(outDir, { recursive: true });
  let failed = 0;
  for (const item of JSON.parse(await readFile(casesFile, "utf8")) as Case[]) {
    try {
      const result = await replay(item, resolve(runsDir), resolve(outDir), argv, token);
      console.log(`${item.repo}#${item.pr} ${item.run}: ${result.report.length} published, ${result.report.filter(postsInline).length} inline`);
      for (const { id, want, note } of item.expect) {
        const { inline, why } = placement(result, id);
        const ok = inline === (want === "inline");
        if (!ok) failed++;
        console.log(`  ${ok ? "ok  " : "MISS"} ${id} want ${want}: ${why}${note ? ` (${note})` : ""}`);
      }
    } catch (error) {
      failed++;
      console.error(`${item.repo}#${item.pr} ${item.run}: ${String(error)}`);
    }
  }
  process.exitCode = failed ? 1 : 0;
}

if (isEntryPoint(import.meta.url)) await main();
