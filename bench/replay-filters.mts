// Replays only the truth check and the gate on the candidates of recorded reviews (#232): what the filters now withhold,
// and what they wrongly lose, without paying for the lens sessions. Reads GitHub, posts nothing.
// Usage: npx tsx bench/replay-filters.mts [--case <pr or run id>]... <cases.json> <runs> <out-dir> [-- runner flags...]
// <runs> is the audit root (`$LEVERET_DATA/runs`), only read. GH_TOKEN reads GitHub; the runner's own environment
// (logins, LEVERET_MODEL_ROUTING) applies, and the checkouts go under TMPDIR. Run `npm run build` first: the containers
// mount dist/.
// It can run beside live reviews: one session at a time on each account unless LEVERET_ACCOUNT_CONCURRENCY says more,
// results readable by their owner only, and no finding's text on the terminal. A stopped run continues when started again with the same <out-dir>: each
// finished session is kept in <out-dir>/<run-id>/ and serves again for the same prompt.
// shortcut: a re-review's previous findings are not rebuilt, so its replay judges only the new candidates
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, glob, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { readAuditEvents, type EventRecord } from "../src/audit-inspect.js";
import { readDiscussion } from "../src/app/discussion.js";
import { tokenAccess } from "../src/app/github.js";
import { postsInline, type ReportItem } from "../src/app/render.js";
import { writeEvidencePack } from "../src/evidence-pack.js";
import { isEntryPoint } from "../src/path.js";
import { onSignal } from "../src/runner/container.js";
import { runReview, type ReviewOptions } from "../src/runner/runner.js";
import { writeGuidanceResult } from "../src/semantic-checks.js";
import { writeWorkItem } from "../src/work-item.js";

/** One recorded review; `expect` names a lens candidate of it (`security/C1`) and where it must end: `published` is inline or in the
 * summary, for a run older than the gate's placement rules (#208) or a finding that belongs in the summary. */
export interface Case { run: string; repo: string; pr: number; expect: Array<{ id: string; want: "inline" | "published" | "not published"; note?: string }> }

/** A run's events with the payloads the archive keeps as blobs. */
export async function readRun(dir: string): Promise<EventRecord[]> {
  const events = await readAuditEvents(dir, { maxBytes: 1024 ** 3, maxEvents: 1_000_000 });
  return Promise.all(events.map(async (event) => event.payload_ref
    ? { ...event, payload: JSON.parse(await readFile(join(dir, "blobs", "sha256", event.payload_ref.sha256), "utf8")) as unknown }
    : event));
}

/** A file only its owner reads, complete or absent. */
async function save(path: string, content: string): Promise<void> {
  await writeFile(`${path}.tmp`, content, { mode: 0o600 });
  await rename(`${path}.tmp`, path);
}

/**
 * Answers every phase but truth and the gate from the record; one never recorded fails, rather than be paid for. So does
 * every fix suggestion: the recorded ones answer for the findings the original run published. A truth or gate session
 * runs once: its result is kept in `dir`, and serves again for the same prompt.
 */
export function replayedSessions(events: readonly EventRecord[], dir: string): NonNullable<ReviewOptions["session"]> {
  const results = new Map(events.flatMap((event) => event.event === "phase_submitted" && event.phase
    ? [[event.phase, (event.payload as { result: unknown }).result] as const] : []));
  return async (phase, { prompt, instructions }, run) => {
    if (!/^(probe|gate)-/.test(phase)) {
      if (phase.startsWith("suggest-") || !results.has(phase)) throw new Error(`phase ${phase} was not recorded for this replay`);
      return results.get(phase);
    }
    const path = join(dir, `${phase}.json`);
    const input = createHash("sha256").update(JSON.stringify([instructions, prompt])).digest("hex");
    // a file cut short by a stopped run is a miss as well
    const kept = await readFile(path, "utf8").then((text) => JSON.parse(text) as { input: string; result: unknown }).catch(() => undefined);
    if (kept?.input === input) return kept.result;
    const result = await run();
    await save(path, JSON.stringify({ input, result }));
    return result;
  };
}

interface Row { id: string; file: string; line: number; row: { verdict: string } }
interface GateGroup { findings: string[]; verdict: string; fault?: string }
export interface Replayed { report: ReportItem[]; run_configuration: { discovery: { probe: Row[]; gate: GateGroup[] } } }

/**
 * Whether a candidate ended where `want` says, published under whichever member leads its cause. Truth may split a
 * candidate (`C4a`, `C4b`), and not the same way each time, so every part must end there: which part the label meant
 * is not known. A lead the replayed verifier published at a part's place (the record answers for it, so it never saw
 * the new verdicts) publishes that part, but never makes it pass as published: it may be another defect.
 * shortcut: "the same place" is the same file within three lines; match leads by their defect if this misjudges one.
 */
export function placement(result: Replayed, id: string, want: Case["expect"][number]["want"]): { ok: boolean; why: string } {
  const { probe, gate } = result.run_configuration.discovery;
  const candidates = new Set(probe.map((item) => item.id));
  const leads = result.report.filter((item) => !candidates.has(String(item.id)));
  const parts = probe.filter((item) => item.id.replace(/[a-z]$/, "") === id).map(({ id: part, file, line, row }) => {
    const group = gate.find((item) => item.findings.includes(part));
    const posted = result.report.find((item) => item.id === part || group?.findings.includes(String(item.id)));
    const lead = posted ? undefined : leads.find((item) => item.file === file && Math.abs(item.line - line) <= 3);
    const why = [row.verdict, group?.verdict, group?.fault && group.fault !== "none" ? `fault ${group.fault}` : "", lead ? `as lead ${lead.id}` : ""]
      .filter(Boolean).join(", ");
    const ok = { inline: posted !== undefined && postsInline(posted), published: posted !== undefined, "not published": !posted && !lead }[want];
    return { ok, why: `${posted || lead ? "published" : "withheld"}: ${why}` };
  });
  if (!parts.length) throw new Error(`no candidate ${id} in the replayed run`);
  return { ok: parts.every((part) => part.ok), why: parts.map((part) => part.why).join("; ") };
}

async function replay(item: Case, runs: string, dir: string, argv: string[], token: string): Promise<Replayed> {
  // <year>/<month>/<day>/<run id>
  const [found] = await Array.fromAsync(glob(`*/*/*/${item.run}`, { cwd: runs }));
  if (!found) throw new Error(`no run ${item.run} under ${runs}`);
  const events = await readRun(join(runs, found));
  const payload = <T,>(name: string): T => {
    const event = events.find((found) => found.event === name);
    if (event?.payload === undefined) throw new Error(`run ${item.run} has no ${name} record`);
    return event.payload as T;
  };
  const { base, head } = payload<{ base: string; head: string }>("change_manifest");
  const context = payload<{ workItem?: Parameters<typeof writeWorkItem>[1] }>("work_item_context");
  if (!context.workItem) throw new Error(`run ${item.run} has no work item`);
  const work = await mkdtemp(join(tmpdir(), "leveret-filters-"));
  const remove = () => rm(work, { recursive: true, force: true });
  const forget = onSignal(remove);
  try {
    const repo = join(work, "repo");
    const host = join(work, "host");
    await Promise.all([mkdir(repo), mkdir(host)]);
    const git = (...args: string[]) => execFileSync("git", ["-C", repo, ...args], { stdio: ["ignore", "ignore", "pipe"] });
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
    const discussion = await readDiscussion(tokenAccess(token), item.repo, item.pr, { body: body.value ?? "", author: author.value ?? "" }, { before: events[0]!.wall_time });
    const prior = payload<unknown[]>("prior_findings");
    const scope = payload<{ mode: string }>("review_scope");
    const { GH_TOKEN: _token, ...inherited } = process.env;
    let output = "";
    await runReview({
      runtimeDir: await mkdtemp(join(work, "runtime-")),
      env: {
        LEVERET_ACCOUNT_CONCURRENCY: "1",
        ...inherited,
        LEVERET_REPO: repo, LEVERET_BASE: base,
        LEVERET_WORK_ITEM: (await writeWorkItem(host, context.workItem)).path,
        LEVERET_EVIDENCE_PACK: pack.path, LEVERET_EVIDENCE_PACK_SHA256: pack.sha256,
        LEVERET_GUIDANCE: guidance.path, LEVERET_GUIDANCE_SHA256: guidance.sha256,
        LEVERET_DISCUSSION: await file("discussion.json", discussion),
        ...(prior.length ? { LEVERET_PRIOR: await file("prior.json", prior) } : {}),
        ...(scope.mode === "incremental" ? { LEVERET_SCOPE: await file("scope.json", scope) } : {}),
      },
      argv,
      session: replayedSessions(events, dir),
      write: (text) => { output += text; },
    });
    await save(join(dir, "result.json"), output);
    return JSON.parse(output) as Replayed;
  } finally {
    forget();
    await remove();
  }
}

/** The command line: the cases wanted, the three paths, and the runner's arguments. */
export function command(args: string[]): { wanted?: string[]; positionals: string[]; argv: string[] } {
  const split = args.includes("--") ? args.indexOf("--") : args.length;
  const { values, positionals } = parseArgs({ args: args.slice(0, split), allowPositionals: true, options: { case: { type: "string", multiple: true } } });
  return { wanted: values.case, positionals, argv: ["--discovery-mode", "lenses/v1", ...args.slice(split + 1)] };
}

async function main(): Promise<void> {
  const { wanted, positionals, argv } = command(process.argv.slice(2));
  const [casesFile, runs, outDir] = positionals;
  const token = process.env.GH_TOKEN;
  if (!casesFile || !runs || !outDir || !token) throw new Error("usage: GH_TOKEN=... replay-filters.mts [--case <pr or run id>]... <cases.json> <runs> <out-dir> [-- runner flags...]");
  const all = JSON.parse(await readFile(casesFile, "utf8")) as Case[];
  const cases = all.filter((item) => !wanted || wanted.includes(String(item.pr)) || wanted.includes(item.run));
  if (!cases.length) throw new Error(`no case matches ${wanted?.join(", ")}`);
  let failed = 0;
  for (const item of cases) {
    const dir = join(resolve(outDir), item.run);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await chmod(dir, 0o700);
    try {
      const result = await replay(item, resolve(runs), dir, argv, token);
      console.log(`${item.repo}#${item.pr} ${item.run}: ${result.report.length} published, ${result.report.filter(postsInline).length} inline`);
      for (const { id, want, note } of item.expect) {
        const { ok, why } = placement(result, id, want);
        if (!ok) failed++;
        console.log(`  ${ok ? "ok  " : "MISS"} ${id} want ${want}: ${why}${note ? ` (${note})` : ""}`);
      }
    } catch (error) {
      failed++;
      // an error can quote a session's text
      await save(join(dir, "error.txt"), error instanceof Error ? error.stack ?? error.message : String(error));
      console.error(`${item.repo}#${item.pr} ${item.run}: failed, see ${join(dir, "error.txt")}`);
    }
  }
  process.exitCode = failed ? 1 : 0;
}

if (isEntryPoint(import.meta.url)) await main();
