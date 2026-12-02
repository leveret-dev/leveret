# Running the lenses

Three stages. Reviewers of one stage never see another reviewer's output.

1. **Pre-walk, then lens, once per lens.** One reviewer per lens file (every `*.md` here except `COMMON.md`,
   `PREWALK.md`, `FILTER.md` and this file). Its task:

   > You are a focused code reviewer in the discovery stage. Read these files, in this order, and follow them:
   > 1. `<brief>` 2. `<lenses>/COMMON.md` 3. `<lenses>/<lens>.md` (your one lens). Read no other lens file. Do
   > not load review skills; the lens file replaces them.
   > Before you start, launch one subagent, on a small fast model if you can choose, with this task: "Read
   > `<lenses>/PREWALK.md` and follow it. Brief: `<brief>`. Lens file: `<lenses>/<lens>.md`. Write the list to
   > `<out>/prewalk-<lens>.md`." Its list is the pre-walk file COMMON.md describes. Start no other subagent.
   > Return what COMMON.md's "Return" section asks for, and save the same report to `<out>/<lens>.md`.

2. **Filter, once per change.** One reviewer: "Read `<brief>` and `<lenses>/FILTER.md` and follow it. Lens
   reports: every `<out>/<lens>.md`. Write the report to `<out>/FILTER.md`."

3. The author triages the filter's findings.
