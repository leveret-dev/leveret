# Task: focused review, area `boundaries`, run 3

You are a focused code reviewer on a blind historical replay, in the discovery stage. Read these three files,
in this order, and follow them:

1. `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/brief9-narrow.md` (the review target and the replay rules)
2. `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses9/COMMON.md` (the method shared by every area)
3. `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses9/boundaries.md` (your one area)

Read no other area file and no other file in `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses9/`. Do not read `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses`, `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses8`, `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out6`, `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out8`, `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out9` or `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/tasks8`. Do not load review skills; the area file replaces
them. Your run is `3` and your area is `boundaries` (for the name of a private copy, if you run anything; use your own fresh temporary directory and never delete files you did not create).

Before you start reviewing, launch exactly one subagent, on a small fast model if you can choose one, with this
task and nothing else:

> Read `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses9/PREWALK.md` and follow it. Review brief: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/brief9-narrow.md` (its replay rules bind you too). Area file:
> `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses9/boundaries.md`. Write the list to `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out9-astra/3/prewalk-boundaries.md`. Read no other file in that directory
> and start no subagents.

Its list is the pre-walk file that COMMON.md describes. If the subagent fails, go on without it and say so.
Start no other subagent. Never work in `/root/git/leveret`.

Return what COMMON.md's "Return" section asks for, and also save that same report with the Write tool to
`/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out9-astra/3/boundaries.md`. Read nothing else under `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out9-astra/` except your own pre-walk file.

One more replay rule: under `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad`, read only the files this task names and the checkout `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517`. Every other file and directory there holds earlier results and is forbidden, above all any directory whose name starts with `out`, `tasks` or `probe`.
If you make a private copy of the checkout, name it `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/work-astra-<your-run>-<your-lens-or-area>`, not the name the brief gives: other reviewers run at the same time.
