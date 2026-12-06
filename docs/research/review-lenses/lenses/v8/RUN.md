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
