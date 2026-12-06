# Running the lenses

Five stages. Reviewers of one stage never see another reviewer's output.

Two briefs per change: the full brief names the spec (PR body, issue); the narrow brief leaves the spec out
and states the purpose of the change in one neutral sentence. The lenses whose file has an "Author's account"
section (claims-vs-code, cleanup, project-rules), the merge stage and the probe stage get the full brief.
Every other lens and every pre-walk scout gets the narrow brief.

1. **Pre-walk and 2. discovery, twice per lens.** Two reviewers per lens file (every `*.md` here except
   `COMMON.md`, `PREWALK.md`, `MERGE.md`, `PROBE.md`, `RULES.md` and this file), run A and run B. They are
   independent: neither sees the other's scout list or report. Each launches its own scout first, on a small
   fast model, with `PREWALK.md`, the brief and the lens file, and then reviews with the brief, `COMMON.md`
   and its one lens file. Run B is told to work through the change from its last file to its first; nothing
   else differs. Reports go to `<out>/A/<lens>.md` and `<out>/B/<lens>.md`.

3. **Merge, once per change.** One reviewer with the full brief and `MERGE.md`, given all the reports of both
   runs. It writes `<out>/CLAIMS.md` and `<out>/SOURCES.md`.

4. **Probe, in slices.** One reviewer per twenty entries, all at once, with the full brief, `PROBE.md`,
   `<out>/CLAIMS.md` and its range. It must not be given the lens reports or `SOURCES.md`. Rows go to
   `<out>/probe-<a>-<b>.md`.

5. **Rules.** Apply `RULES.md` to the probe rows: severity, then report or note. The findings list is the
   reported entries, most severe first, then the notes, then the cleanup group.

The author triages the reported entries.

**API rate limits and quota failures:** if any scout, lens reviewer, merger, or probe hits an API rate limit or
quota error, that step **failed** — it did not run cleanly. Do not proceed degraded (for example, running a lens
without its failed scout) and do not score or report a degraded run as complete; re-run the failed step or mark
the run failed.

Why two runs: two reviewers with the same lens and the same text agree on about two findings in three, and
findings stated by several reports recur far more often than findings stated by one. The union of two runs
finds more than either; `SOURCES.md` records how many reports stated each entry.

## Architecture trial on PRs

For PRs that affect a component boundary or a documented design decision, run [architecture](../architecture.md)
as a separate discovery session alongside the regular lenses. Use a full-sized reasoning model such as
GPT-6.2 Astra or Claude Opus or Fable. Set effort to medium by default or low for a straightforward boundary
change. Skip the lens and record the reason if a qualifying model or effort setting is unavailable. The
pre-walk scout still uses the narrow brief and lists files. The architecture reviewer gets the full brief and
design sources labeled with their source, revision, status, and scope.

Write the discovery report to `<out>/A/architecture.md` and include it in the regular merge. Keep the decision
citation and code path in each merged claim and the lens IDs in `SOURCES.md`. Give the blind probe the full
brief, its `CLAIMS.md` slice, and the same labeled design sources.

### Probe and scoring for the trial

Apply these rules to all claims about design decisions, whichever lens raised them.

- **Q1/Q2 reach.** Assess when the diverging code path is reached, even if the deviation leaves runtime
  results unchanged.
- **Q5 consequence.** Use `A` when the existing criteria apply. A documented responsibility or guarantee
  concretely broken by the traced path qualifies as `B`, even when the path returns the expected value.
  Apply the regular severity and reporting rules to the resulting grade.
- **Q6 intent.** Assess the architectural choice against the accepted decision and any accepted transition.
  Establish acceptance independently of proposals or document edits in the PR. Record an unresolved design
  conflict for maintainer triage.
- **Q7 cleanup.** A verified divergence from an applicable design decision counts as a defect.

### Comparing PRs

After triage, record the PR and base/head revisions, model and effort, coverage or skip reason, confirmed
architecture findings, which other lenses found the same mechanisms, refutations, and which findings the
author acted on. Use the existing per-lens record and `SOURCES.md` to identify findings unique to
architecture. Compare completed reviews over successive PRs and retain the skip reasons in the record.
Record wall time and token use when available.

For a matched comparison, give an independent `project-rules` reviewer the same design sources in its
inventory and the same model, effort, code access, and tool budget. Keep its discovery independent, record
its provenance, and use the same blind probe and scoring rules.
