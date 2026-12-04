You are an independent scorer in a code-review experiment. Reviewers reviewed one pull request under two methods; you match their findings to an answer key. You run no code and edit nothing except your output files. Never work in `/root/git/leveret`. Do not read any `SCORING*` file anywhere, nor `/root/.cache`; your matching must be your own.

Answer key: the 46-issue pool for pfBlockerNG/pfBlockerNG#3517 under `/root/git/ai-harness-settings/docs/multi-model-review-stats/data/blind/R11` (find the file that lists the pool issues with id, severity, status and description). Code as reviewed, if you need it: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517` (read-only).

Five lists of merged findings to score, all with ONE standard:
- `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out8-astra/MERGED-A.md` and `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out8-astra/MERGED-B.md`: method "one lens per reviewer", 14 reviewers per run.
- `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out9-astra/MERGED-1.md`, `MERGED-2.md`, `MERGED-3.md`: method "one area per reviewer", 5 reviewers per run.

Standard, fixed before you start: `found` = an entry states the same defect by the same mechanism, such that the key issue's fix would resolve it. `partial` = same location and mechanism, but an essential part of the key issue is missing or wrong. `mention` = the issue is touched without being stated as a finding. `missed` otherwise. Decide each of the 46 issues for each of the five lists independently, by reading the entries; do not let a match in one list influence another. Apply the standard identically to all five.

Write `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out9-astra/SCORING-gpt.tsv`, header exactly:
`pool_id	pool_severity	pool_status	A	A_entries	B	B_entries	r1	r1_entries	r2	r2_entries	r3	r3_entries`
and `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out9-astra/SCORING-gpt.md` with: found counts for each list; for A∪B; for each pair of r1, r2, r3 and for r1∪r2∪r3; per pool severity; issues found only by the lens method and only by the area method; and any key issue whose matching was hard to decide, with the reason.

Final reply: found of 46 for A, B, A∪B, r1, r2, r3, r1∪r2∪r3, and the two paths. Nothing else.
