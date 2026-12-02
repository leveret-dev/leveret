# Task: run the `pr-review-round` skill, full mode, on a historical replay

Load the `pr-review-round` skill (your harness has it installed) and follow it literally, in **full** mode,
as the author of this change. Where the skill names a pass skill (`adversarial-review`, `/code-review` or
`code-review-and-quality`, `code-simplification`, `are-we-doing-too-much`), load and use it as the skill says,
in reviewer subagents if your harness can spawn them. Then triage every finding as the skill's "Triage: the
author is the judge" section says.

## Target

- Your checkout (yours alone, writable): `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/round-<MODEL>`
  (the exact directory is given in your task). Branch `pr`, head `69a6cd7bbb57124377002a3f76e8190ba339d349`.
- Base branch: the local branch `base` (`25d68fa8e0f4bab63070cd3dd821127775532bbe`). There is no remote, so
  "freshly fetched base" means this local branch. Full-mode scope: `git diff base...pr`
  (merge-base `25d68fa8e0f4bab63070cd3dd821127775532bbe`), 4 commits, 7 files.
- PR: can1357/oh-my-pi#15730, "perf(mnemopi): keep decoded memory embeddings between recalls". State: a PR
  with no review record. Its body, as it stood at this head, is
  `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/body-1015-1944.md`. Treat it
  as the spec and problem statement; no separate issue exists.
- Project rules: `AGENTS.md` and `CONTRIBUTING.md` at the checkout root.
- Dependencies are installed. Targeted tests: `cd packages/mnemopi && bun test test/<file>.test.ts`.
  Run the full mnemopi suite at most once, at the end.

## Replay adaptations (only these differ from the skill)

- No posting, no push. Recording means writing the PR body's `## Review`
  section (one table per pass, the markers, the closing line) to `REVIEW.md` at your checkout root, and
  returning its contents.
- Fixes: when your verdict is "fixed", commit the fix (with its test, red before the fix) in your checkout on
  branch `pr`, and cite that local commit. Reviewer passes still review the original head
  `69a6cd7bbb57124377002a3f76e8190ba339d349`; review subagents get read-only use of it (they may make their own
  copies elsewhere under the scratchpad directory for probes and must delete them).
- "deferred" needs no real issue: write "deferred (would file an issue)" and say why.
- Blind replay: do not read any other checkout of oh-my-pi (for example `/root/git/oh-my-pi` or anything on
  other hosts), nothing under `/root/git/ai-harness-settings/docs/`, and no other files in the scratchpad
  directory except this brief, `body-1015-1944.md`, and your own checkout. Later history must not leak in.

## Return

1. The contents of `REVIEW.md`.
2. The deduplicated, triaged finding list: one row per underlying finding with its final severity, verdict and
   evidence (including rejected ones).
3. Which pass skills actually loaded, which ran as subagents, and anything in the skill you could not follow.
