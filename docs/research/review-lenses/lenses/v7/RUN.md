# Running the lenses

Four stages. Two briefs per change: the full brief names the spec (PR body, issue); the narrow brief leaves
the spec out and states the purpose of the change in one neutral sentence. The lenses whose file has an
"Author's account" section (claims-vs-code, cleanup, project-rules), the merge stage and the probe stage get
the full brief. Every other lens and every pre-walk scout gets the narrow brief. Reviewers of one stage never see another reviewer's output.

1. **Pre-walk, then lens, once per lens.** One reviewer per lens file (every `*.md` here except `COMMON.md`,
   `PREWALK.md`, `MERGE.md`, `PROBE.md` and this file). Its task:

   > You are a focused code reviewer in the discovery stage. Read these files, in this order, and follow them:
   > 1. `<brief>` 2. `<lenses>/COMMON.md` 3. `<lenses>/<lens>.md` (your one lens). Read no other lens file. Do
   > not load review skills; the lens file replaces them.
   > Before you start, launch one subagent, on a small fast model if you can choose, with this task: "Read
   > `<lenses>/PREWALK.md` and follow it. Brief: `<brief>`. Lens file: `<lenses>/<lens>.md`. Write the list to
   > `<out>/prewalk-<lens>.md`." Its list is the pre-walk file COMMON.md describes. Start no other subagent.
   > Return what COMMON.md's "Return" section asks for, and save the same report to `<out>/<lens>.md`.

2. **Merge, once per change.** One reviewer: "Read `<brief>` and `<lenses>/MERGE.md` and follow it. Lens
   reports: every `<out>/<lens>.md`. Write the list to `<out>/MERGED.md`."

3. **Probe, in slices.** One reviewer per twenty merged entries, all at once: "Read `<brief>` and
   `<lenses>/PROBE.md` and follow it. Merged list: `<out>/MERGED.md`; your entries: `M<a>` to `M<b>`. Lens
   reports for detail: `<out>/<lens>.md`. Write your rows to `<out>/probe-<a>-<b>.md`." The findings list is
   the probe files joined, `confirmed` first.

4. The author triages the findings.

The cleanup lens reports things that are true without being defects in behaviour (unused, duplicated or
over-built code). Its findings form their own group in the findings list and are not counted with the defects.
