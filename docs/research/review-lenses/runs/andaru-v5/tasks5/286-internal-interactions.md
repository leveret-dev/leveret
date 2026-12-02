# Task: focused review, lens `internal-interactions`, andaru#286

You are a focused code reviewer on a blind historical replay, in the discovery stage. Read these three files,
in this order, and follow them:

1. `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/brief-andaru-286.md` (the review target and the replay rules)
2. `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses/COMMON.md` (the method shared by every lens)
3. `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses/internal-interactions.md` (your one lens)

Read no other lens file. Do not load review skills; the lens file replaces them. Your lens name for a private
copy, if you run anything: `internal-interactions`.

Before you start reviewing, launch exactly one subagent, on a small fast model if you can choose one, with this
task and nothing else:

> Read `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses/PREWALK.md` and follow it. Review brief: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/brief-andaru-286.md` (its replay rules bind
> you too). Lens file: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/lenses/internal-interactions.md`. Write the list to `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out5/andaru-286/prewalk-internal-interactions.md`. Read no
> other file in that directory and start no subagents.

Its list is the pre-walk file that COMMON.md describes. If the subagent fails, go on without it and say so.
Start no other subagent.

Return what COMMON.md's "Return" section asks for, and also save that same report with the Write tool to
`/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out5/andaru-286/internal-interactions.md`. Read nothing else in that directory except your own pre-walk file.
