import { LENSES_SENTENCE, lensMarker, PARTIAL_REVIEW_MARKER, renderResolutions, reviewedHeadMarker } from "./incremental.js";
import type { PostWalkLeadAccounting } from "../runner/post-walk-leads.js";
import type { GateRow } from "../runner/lenses.js";
import { suggestionBlock, type Suggestion } from "../runner/suggest.js";
import { majorChange, type ReviewScope } from "../review-scope.js";

// Rendering the verify output into the published review: tier-grouped
// inline comments and the what-was-checked walkthrough. Pure functions — the App's
// GitHub calls stay thin and untestworthy.

export type Tier = "critical" | "major" | "minor" | "nit";

export interface ReportItem {
  id: string;
  file: string;
  line: number;
  title: string;
  tier: Tier;
  severity: string;
  scope?: "in-diff" | "out-of-diff";
  correlation?: string;
  evidence: string;
  /** The lenses that reported it, set by the lenses/v1 merge; older reports carry them only in the evidence. */
  lenses?: string[];
  /** Set by the lenses/v1 gate (#200): only a defect the change introduced is posted inline; the rest go to the summary. */
  introduced?: GateRow["introduced"];
  kind?: GateRow["kind"];
  /** Set by the gate (#232): what is left when the defect needs something to fail on its own. */
  fault?: GateRow["fault"];
  /** The provider blocked a session that checks it: listed in the summary, never inline. */
  unchecked?: boolean;
  suggested_fix?: string;
  /** A committable fix (#206): the comment covers its lines and offers it as a suggestion block. */
  suggestion?: Suggestion;
  extra_real?: boolean | null;
  beyond_diff?: boolean | null;
}

export interface VerifyOutput {
  report: ReportItem[];
  verdicts: { id: string; grade: string; reason?: string }[];
  resolutions?: { threadId: string; status: "resolved" | "still-open"; note: string }[];
  coverage: {
    lenses: { lens: string; outcome: string }[];
    files: { file: string; verdict: string; note?: string }[];
  };
  /** What the provider kept from being checked, and `by` what of it (its cybersecurity filter, its limits); unset when it blocked nothing that matters. */
  not_checked?: { lenses: string[]; files?: string[]; findings: number; leads: number; threads: number; by: string };
  /** Set by the App, not the runner: the pull request's earlier review threads could not be read. */
  prior_unread?: true;
  run_configuration?: {
    capabilities?: {
      lsp?: boolean;
      lsp_error?: string;
      serena_version?: string;
      host_commands_missing?: string[];
    };
    discovery?: { mode?: string };
    cache?: unknown;
    timings?: {
      preparation_ms: number | null;
      model_ms: number | null;
      verification_ms: number | null;
      publication_ms: number | null;
      wall_ms: number | null;
      summed_worker_compute_ms: number | null;
    };
  };
  post_walk_leads?: {
    stream: { overflow: { count: number; bytes: number; ids: string[] } };
    accounting: PostWalkLeadAccounting;
    stop_gate_inputs?: Record<string, unknown>;
  };
}

const TIER_ORDER: Record<Tier, number> = { critical: 0, major: 1, minor: 2, nit: 3 };
const byTier = (a: ReportItem, b: ReportItem) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier];
const LABEL: Record<Tier, string> = { critical: "🔴 **Critical**", major: "🟠 **Major**", minor: "🟡 **Minor**", nit: "⚪ **Nit**" };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** The evidence without its trailing "Reach: x. Lenses: a, b." sentences: the lens marker carries the lenses, and reach is
 * internal triage that nothing reads back from a posted comment. */
const visibleEvidence = (evidence: string) => evidence.replace(LENSES_SENTENCE, "").replace(/\s*\bReach: (?:default|supported|latent|hostile)\.\s*$/, "");
/** The lenses that reported a finding, as a collapsed list. */
const lensesOf = (r: ReportItem) => (r.lenses?.length ? r.lenses : LENSES_SENTENCE.exec(r.evidence)?.[1]!.split(", "));
const lensList = (lenses: string[] | undefined) =>
  lenses ? details(`Found by ${lenses.length} ${lenses.length === 1 ? "lens" : "lenses"}`, lenses.map((lens) => `- \`${lens}\``)).slice(0, -1) : [];
/** A sub-bullet field: one-line text on the label's line, multi-line or fenced text indented below it. */
const field = (label: string, text: string) => (text.includes("\n") ? [`  - **${label}:**`, indent(text, 4)] : [`  - **${label}:** ${text}`]);
/** Internal slugs in reader words; an unknown slug reads with spaces. */
const GRADE_WORDS: Record<string, string> = { "priced-noise": "suppressed", "false-positive": "false positive", dropped: "not reported" };
const VERDICT_WORDS: Record<string, string> = { findings: "Findings", "considered-fine": "Clean", "not-examined": "Not examined", "findings-priced": "Suppressed" };
const words = (slug: string) => slug.replace(/-/g, " ");
/** Continuation lines of a list item, indented under it. */
const indent = (text: string, by: number) => text.split("\n").map((line) => (line ? `${" ".repeat(by)}${line}` : "")).join("\n");
/** The summary section a finding the change did not introduce, or that is not a defect (#200), or that needs a fault which
 * leaves nothing wrong behind (#232), or that was not checked, goes to; none for the rest. */
type Section = "unchecked" | "pre-existing" | "test-gap" | "docs" | "fault";
const SECTIONS: ReadonlyArray<readonly [Section, string, string]> = [
  ["unchecked", "Findings not checked", "unchecked finding"],
  ["pre-existing", "Pre-existing defects", "pre-existing defect"],
  ["test-gap", "Test gaps", "test gap"],
  ["docs", "Documentation", "documentation finding"],
  ["fault", "Defects triggered only after another failure", "post-failure defect"],
];
const PASSING_FAULT: ReadonlySet<ReportItem["fault"]> = new Set(["loud", "cosmetic", "self-repairing"]);
const sectionOf = (r: ReportItem): Section | undefined => {
  if (r.unchecked) return "unchecked";
  if (r.kind === "test-gap" || r.kind === "docs") return r.kind;
  if (r.introduced === "pre-existing") return "pre-existing";
  // a high-impact finding stays inline, and a nit is in the summary already
  return r.tier === "minor" && PASSING_FAULT.has(r.fault) ? "fault" : undefined;
};
/** Posted inline: an actionable defect the change introduced, on the diff. Everything else lives in the summary. */
export const postsInline = (r: ReportItem) => !sectionOf(r) && r.scope !== "out-of-diff" && r.tier !== "nit";
/** Whether the sections hold findings and none is a defect the change introduced, as a post-failure one may be. */
const othersOnly = (report: readonly ReportItem[]) => {
  const sections = report.map(sectionOf);
  return sections.some((section) => section) && !sections.includes("fault");
};
/** A list item with its evidence and fix as paragraphs of their own; one outside the diff says why it relates. */
const summaryItem = (r: ReportItem) => [
  // blank lines keep headline, evidence and fix separate paragraphs of the list item
  headline(r),
  "",
  ...(r.scope === "out-of-diff" && r.correlation ? [indent(`**Why it relates:** ${r.correlation}`, 2), ""] : []),
  indent(visibleEvidence(r.evidence), 2),
  ...(r.suggested_fix ? ["", indent(`**Suggested fix:** ${r.suggested_fix}`, 2)] : []),
];
// an unchecked finding has no impact yet, so no tier
const headline = (r: ReportItem) => `- ${r.unchecked ? "" : `${LABEL[r.tier]} — `}\`${r.file}:${r.line}\`: ${r.title}`;
const details = (summary: string, body: string[]) => ["<details>", `<summary>${summary}</summary>`, "", ...body, "", "</details>", ""];

function scopeLine(scope: ReviewScope): string {
  const range = `\`${scope.from.slice(0, 7)}..${scope.head.slice(0, 7)}\``;
  if (scope.mode === "incremental") return `Reviewed ${range} (incremental · ${plural(scope.files.length, "file")} changed since last review).`;
  if (scope.requested) return `Reviewed ${range} (full re-review, as requested · ${plural(scope.files.length, "file")}).`;
  if (majorChange(scope.lines)) {
    return `Reviewed ${range} (full re-review — over half of the PR changed since the last review).`;
  }
  return `Reviewed ${range} (full review · ${plural(scope.files.length, "file")}).`;
}

function notCheckedLine({ lenses, files = [], findings, leads, threads, by }: NonNullable<VerifyOutput["not_checked"]>): string {
  const blocked = [
    ...(lenses.length ? [`${lenses.length} ${lenses.length === 1 ? "lens" : "lenses"} (${lenses.map((lens) => `\`${lens}\``).join(", ")})`] : []),
    ...(findings ? [plural(findings, "finding")] : []),
    ...(leads ? [plural(leads, "deterministic lead")] : []),
    ...(threads ? [plural(threads, "previous finding")] : []),
  ];
  // files no lens examined, or that the filter kept a resumed lens from: no session was blocked outright
  const named = files.slice(0, 10).map((file) => `\`${file}\``).join(", ") + (files.length > 10 ? `, and ${files.length - 10} more` : "");
  const parts = [...blocked, ...(files.length ? [`${plural(files.length, "file")} a lens did not examine (${named})`] : [])];
  return `⚠️ **Not checked:** ${parts.join(", ")}.${blocked.length ? ` Blocked by ${by}.` : ""}`;
}

/** The review's summary comment: actionable findings in sight, everything else in collapsed blocks. */
export function renderWalkthrough(
  v: VerifyOutput,
  scope?: ReviewScope,
  inlinePosted = true,
): string {
  const sorted = [...v.report].sort(byTier);
  // each finding appears in one section only
  const unsectioned = sorted.filter((r) => !sectionOf(r));
  const outOfDiff = unsectioned.filter((r) => r.scope === "out-of-diff");
  const nits = unsectioned.filter((r) => r.scope !== "out-of-diff" && r.tier === "nit");
  const actionable = unsectioned.filter(postsInline);
  const outsideActionable = outOfDiff.filter((r) => r.tier !== "nit").length;
  const sectioned = SECTIONS.map(([section, heading]) => [heading, sorted.filter((r) => sectionOf(r) === section)] as const).filter(([, items]) => items.length > 0);
  const s: string[] = ["## 🐇 Leveret review", ""];
  if (scope) s.push(scopeLine(scope), "");
  if (v.not_checked) s.push(notCheckedLine(v.not_checked), "");
  if (v.prior_unread) s.push("⚠️ **Earlier findings not read:** GitHub did not return this pull request's earlier review threads, so this review could not match its findings against them: a finding posted before may appear again, and fixed ones are not answered.", "");

  // inline comments carry the in-diff findings; the summary lists them only when GitHub rejected those comments
  if (!inlinePosted && actionable.length > 0) {
    s.push(`### Actionable findings (${actionable.length})`, "");
    s.push(...actionable.flatMap((r) => {
      const lenses = lensList(lensesOf(r));
      return [...summaryItem(r), ...(lenses.length ? ["", indent(lenses.join("\n"), 2)] : []), ""];
    }));
  } else if (actionable.length + outsideActionable > 0) {
    // an actionable finding outside the diff is counted, never hidden behind an all-clear
    const counted = unsectioned.filter((r) => r.tier !== "nit");
    const counts = (["critical", "major", "minor"] as const)
      .map((tier) => [tier, counted.filter((r) => r.tier === tier).length] as const)
      .filter(([, n]) => n > 0)
      .map(([tier, n]) => `${LABEL[tier]} (${n})`);
    const outside = outsideActionable > 0 ? ` (${outsideActionable} out of diff)` : "";
    s.push(`**${plural(counted.length, "actionable finding")}**${outside}: ${counts.join(" · ")}`, "");
  } else if (v.not_checked) s.push("**No actionable findings in what was checked.**", "");
  else s.push(othersOnly(v.report) ? "✅ **No actionable defects introduced by this change.**" : "✅ **No actionable findings.**", "");

  const ledger = renderResolutions(v.resolutions ?? []);
  if (ledger) s.push(ledger, "");

  if (outOfDiff.length > 0) {
    s.push(...details(`Out-of-diff findings (${outOfDiff.length})`, [
      ...outOfDiff.flatMap((r) => [
        headline(r),
        `  - **Why it relates:** ${indent(r.correlation ?? "unstated", 4).trimStart()}`,
        ...field("Details", visibleEvidence(r.evidence)),
        ...(r.suggested_fix ? field("Suggested fix", r.suggested_fix) : []),
      ]),
    ]));
  }
  for (const [heading, items] of sectioned) s.push(...details(`${heading} (${items.length})`, items.flatMap(summaryItem)));
  if (nits.length > 0) s.push(...details(`Nits (${nits.length})`, nits.flatMap(summaryItem)));

  const filtered: string[] = [];
  for (const verdict of v.verdicts) {
    // an unchecked finding has its own section
    if (verdict.grade === "actionable" || verdict.grade === "unchecked") continue;
    filtered.push(`- \`${verdict.id}\`: ${GRADE_WORDS[verdict.grade] ?? words(verdict.grade)}${verdict.reason ? ` — ${verdict.reason}` : ""}`);
  }

  const body: string[] = [];
  if (v.coverage.files.length > 0) {
    body.push("#### Files reviewed", "| File | Result |", "| --- | --- |");
    for (const f of v.coverage.files) body.push(`| \`${f.file}\` | ${VERDICT_WORDS[f.verdict] ?? words(f.verdict).replace(/^./, (c) => c.toUpperCase())}${f.note ? ` — ${f.note}` : ""} |`);
    body.push("");
  }
  if (filtered.length > 0) body.push("#### Filtered items", ...filtered, "");
  body.push("#### Run environment");
  const capabilities = v.run_configuration?.capabilities;
  if (capabilities) {
    const lsp = capabilities.lsp
      ? `active${capabilities.serena_version ? ` (\`Serena ${capabilities.serena_version}\`)` : ""}`
      : capabilities.lsp_error
        ? "unavailable — startup failed; details are in the private run artifact"
        : "unavailable — no language server staged for this checkout";
    body.push(`- **LSP:** ${lsp}`);
    if (capabilities.host_commands_missing?.length) body.push(`- **Missing on the Leveret host:** ${capabilities.host_commands_missing.map((cmd) => `\`${cmd}\``).join(", ")}`);
  }
  body.push(`- **Lenses:** ${v.coverage.lenses.map((l) => `\`${l.lens}\` (${l.outcome})`).join(", ") || "none"}`);
  const checked = v.coverage.files.filter((f) => f.verdict !== "not-examined").length;
  s.push(...details(
    `Review details — ${checked > 0 ? `${plural(checked, "file")} checked · ` : ""}${plural(filtered.length, "item")} filtered`,
    body,
  ));
  // what a later review narrows to when the host's cache has no record of this one
  if (scope) s.push(v.not_checked ? PARTIAL_REVIEW_MARKER : reviewedHeadMarker(scope.head));
  return s.join("\n").trimEnd();
}

export interface InlineComment {
  path: string;
  /** The comment's last line, and its first when it spans several (a suggestion's range). */
  line: number;
  start_line?: number;
  body: string;
}

/** Actionable in-diff findings become inline review comments; out-of-diff findings cannot anchor to the diff and nits
 * are not worth a thread, so both live in the summary instead. */
export function renderInline(v: VerifyOutput): InlineComment[] {
  // findings on one line share one comment, each kept whole: GitHub threads are per line, and a reply answers them all
  const lines = new Map<string, ReportItem[]>();
  for (const r of v.report.filter(postsInline).sort(byTier)) {
    const key = `${r.file}\0${r.line}`;
    lines.set(key, [...lines.get(key) ?? [], r]);
  }
  return [...lines.values()].map((group) => {
    const lenses = [...new Set(group.flatMap((r) => lensesOf(r) ?? []))];
    // one suggestion a comment: a block replaces the comment's lines, so only a finding alone on its line offers one
    const suggestion = group.length === 1 ? group[0]!.suggestion : undefined;
    return {
      path: group[0]!.file,
      line: suggestion?.line ?? group[0]!.line,
      ...(suggestion && suggestion.start_line < suggestion.line ? { start_line: suggestion.start_line } : {}),
      body: [
        // several findings open with their headlines: a later push reads a thread's start, and each must be in it
        ...(group.length > 1 ? [`**${group.length} findings on this line:**`, ...group.map((r) => `- ${LABEL[r.tier]} — ${r.title}`), "", "---", ""] : []),
        group.map((r) => {
          const own = lensesOf(r);
          return [
            `${LABEL[r.tier]} — ${r.title}`,
            "",
            visibleEvidence(r.evidence),
            ...(r.suggested_fix ? ["", `**Suggested fix:** ${r.suggested_fix}`] : []),
            ...(suggestion ? ["", suggestionBlock(suggestion)] : []),
            ...(own ? ["", ...lensList(own)] : []),
          ].join("\n");
        }).join("\n\n---\n\n"),
        ...(lenses.length ? ["", lensMarker(lenses)] : []),
      ].join("\n"),
    };
  });
}

// ── Acknowledgement comment ─────────────────────────────────────────────────
// Posted the moment a review job starts, then EDITED to the outcome — so the PR
// never shows a silent bot or an eternal "working on it".

export function ackMessage(headSha: string, model: string): string {
  return [
    `🐇 **Reviewing \`${headSha.slice(0, 7)}\`…**`,
    "",
    "Results will appear as inline comments and a summary comment in a few minutes.",
    "",
    `<sub>Model: \`${model}\`</sub>`,
  ].join("\n");
}

export function doneMessage(v: VerifyOutput): string {
  // a section's key never equals a tier, so one map counts both
  const counts = new Map<string, number>();
  for (const r of v.report) counts.set(sectionOf(r) ?? r.tier, (counts.get(sectionOf(r) ?? r.tier) ?? 0) + 1);
  const tiers = (["critical", "major", "minor"] as Tier[])
    .filter((t) => counts.has(t))
    .map((t) => `${counts.get(t)} ${t}`)
    .join(", ");
  const rest = [["nit", "nit"] as const, ...SECTIONS.map(([section, , word]) => [section, word] as const)]
    .filter(([key]) => counts.has(key)).map(([key, word]) => plural(counts.get(key)!, word)).join(", ");
  const heading = `🐇 **Review ${v.not_checked ? "incomplete" : "complete"}**`;
  if (!tiers) {
    let outcome = "no actionable findings";
    if (v.not_checked) outcome = "no actionable findings in what was checked";
    else if (othersOnly(v.report)) outcome = "no actionable defects introduced by this change";
    return `${heading} — ${outcome}${rest ? ` (${rest} in the summary)` : ""}.`;
  }
  return `${heading} — ${tiers}${rest ? ` (plus ${rest} in the summary)` : ""}.`;
}

/** `mention` is the App's `@login`, when known, for the retry command. */
export function failMessage(err: unknown, runId?: string, mention?: string, full = false): string {
  // a run of three backticks in the error would close the fence early
  const error = String(err).slice(0, 300).replace(/`{3,}/g, "``");
  return [
    "🐇 **Review failed**",
    "",
    "```text",
    error,
    "```",
    "",
    mention
      // a push may find follow-up reviews paused (docs/app.md): the command always runs
      ? `Comment \`${mention} ${full ? "full review" : "review"}\` to retry.`
      : "Push a new commit or reopen this pull request to retry.",
    "",
    `<sub>Run ID: \`${runId ?? "unknown"}\`</sub>`,
  ].join("\n");
}

export function unchangedMessage(scope: ReviewScope): string {
  return `🐇 **Nothing new to review** — this PR's diff is unchanged since \`${scope.from.slice(0, 7)}\`, so the previous review still stands.`;
}

/** The notice of a PR skipped by `review.skipTitle`; `reason` names the rule. */
export function skipMessage(reason: string, mention: string): string {
  return [
    `🐇 **Review skipped** — ${reason} in \`.leveret.yml\`.`,
    "",
    `Comment \`${mention} review\` to run a review anyway, or update \`.leveret.yml\` to change this rule.`,
  ].join("\n");
}

/** The one notice a `review.auto: false` repository gets, on a newly opened PR. */
export function autoOffMessage(mention: string): string {
  return [
    "🐇 **Automatic reviews are off** for this repository.",
    "",
    `Anyone with write access can request a review by commenting \`${mention} review\`.`,
  ].join("\n");
}

/** The one notice of a pull request whose follow-up reviews pause: it changed while a review of it ran. */
export function pausedMessage(mention: string): string {
  return [
    "🐇 **Follow-up reviews paused**: this pull request seems to be in active development, since it changed while a review of it was running.",
    "",
    `The running review still finishes and publishes. To resume reviews, comment \`${mention} resume\` or \`${mention} review\`.`,
  ].join("\n");
}

/** The one notice of the manual requests that wait for the running review of their pull request. */
export const QUEUED_MESSAGE = "A review is already underway. A new review is queued and will be picked up when the current one finishes, if any changes are detected.";
