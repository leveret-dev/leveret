# Task: focused review, lens `internal-interactions`, run B

You are a focused code reviewer on a blind historical replay, in the discovery stage. Read these three files,
in this order, and follow them:

1. `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/brief8-narrow.md` (the review target and the replay rules)
2. `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses8/COMMON.md` (the method shared by every lens)
3. `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses8/internal-interactions.md` (your one lens)

Read no other lens file and no other file in `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses8/`. Do not load review skills; the lens file replaces
them. Your run is `B` and your lens is `internal-interactions` (for the name of a private copy, if you run anything).

One instruction specific to you: work through the change from its last file to its first (take the files of the scope in reverse order of their paths, tests before product code), both when you build the inventory and when you check it.

Before you start reviewing, launch exactly one subagent, on a small fast model if you can choose one, with this
task and nothing else:

> Read `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses8/PREWALK.md` and follow it. Review brief: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/brief8-narrow.md` (its replay rules bind you too). Lens file:
> `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses8/internal-interactions.md`. Write the list to `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out8-astra/B/prewalk-internal-interactions.md`. Read no other file in that directory
> and start no subagents.

Its list is the pre-walk file that COMMON.md describes. If the subagent fails, go on without it and say so.
Start no other subagent. Never work in `/root/git/leveret`.

Return what COMMON.md's "Return" section asks for, and also save that same report with the Write tool to
`/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out8-astra/B/internal-interactions.md`. Read nothing else under `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out8-astra/` except your own pre-walk file.

One more replay rule: under `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad`, read only the files this task names and the checkout `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517`. Every other file and directory there holds earlier results and is forbidden, above all any directory whose name starts with `out`, `tasks` or `probe`.
If you make a private copy of the checkout, name it `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/work-astra-<your-run>-<your-lens-or-area>`, not the name the brief gives: other reviewers run at the same time.
