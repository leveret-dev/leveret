# Task: score the v5 lens run on andaru#263

You are the scorer for a code-review experiment. You hold the answer key; no reviewer did. Do not start
subagents. Never work in `/root/git/leveret`. Change nothing outside the output files named below. Run nothing;
judge by reading.

Three methods were replayed blind on andaru-project/andaru#263. The key is CodeRabbit's own findings on it.
- v3 lenses: twelve focused reviewers, offline. Already scored.
- control: one reviewer running a general review-round skill. Already scored.
- v5 lenses: fifteen focused reviewers (three new lenses: cleanup, ui-behaviour, sibling-parity; each with a
  pre-walk file list; online lookups allowed), followed by a filter stage that merges candidates and gives each
  a verdict. Not yet scored. This is your job.

## Inputs

K = `/root/.cache/review-classification`, S = `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad`.
- `K/andaru-v3/SCORING-263.md`, `K/andaru-v3/scoring-263.tsv`: the v3 scoring. Section 1 is the key table.
  Use the same key ids and the same found / partial / mention / missed standard.
- `K/andaru-v5/SCORING-control.md`, `K/andaru-v5/scoring-control.tsv`: the control's scoring (rows with pr 263).
- Raw key if a key row is unclear: `/root/.cache/review-replay-keys/andaru-cr/263-comments.json`, `263-reviews.json`.
- v5 lens reports: the fifteen files in `S/out5/andaru-263/` not named `prewalk-*` or `FILTER.md`.
- v5 filter report: `S/out5/andaru-263/FILTER.md`. Its entries are the merged, distinct findings; use them as
  the unit of scoring, and go to the lens reports for which lens reported what.
- Pre-walk lists: `S/out5/andaru-263/prewalk-<lens>.md`.
- The code as reviewed: `S/andaru-263` (branch `pr`, base `base`).

## Tasks

1. Key table: for each key finding, the v5 result (found / partial / mention / missed), which v5 lenses
   reported it, the filter entry and its verdict (confirmed / suspicious / declinable / disclosed / refuted /
   absent), beside the v3 result and the control result.
2. Counts: key findings and CodeRabbit Majors found by v5, v3 and control; found by v5 and not v3; found by v3
   and not v5 (regressions, each with the likely cause); found by none.
3. For each key finding v5 found and v3 missed, say what made the difference where the reports show it: a new
   lens, the pre-walk list naming the file, an online lookup, the outside-lens rule, or chance.
4. New lenses: for cleanup, ui-behaviour and sibling-parity, the key findings each found (and whether any other
   lens also had them), and for a sample of at least ten non-key candidates of each, your judgement: real /
   valid-decline (true, and an author could reasonably leave it) / not-defect / wrong / unsettled.
5. Filter quality: for every filter entry with verdict `confirmed`, your judgement (key hit / real non-key /
   valid-decline / not-defect / wrong); say whether any key finding or any finding you judge real was put in
   declinable, disclosed or refuted; and for the `suspicious` entries, how many are key hits. Say how many
   filter entries wrongly merged different findings or left one finding split, if you notice any.
6. Non-key findings: count of filter entries you judge real that match no key finding, and how many of those
   v3 also had (match by title and location against `scoring-263.tsv`).
7. Pre-walk: for the key findings, whether the file holding the defect was in the diff, and if not, whether
   the pre-walk list of a lens that found it named that file.

Write the report with the Write tool to `K/andaru-v5/SCORING-v5-263.md` and a table to
`K/andaru-v5/scoring-v5-263.tsv` (columns: filter_id, key_id, v5_result, filter_verdict, filter_impact, reach,
lenses, own_judgement, in_v3, cr_severity, title). Your final reply: the tables of tasks 1, 2 and 5 and the
answers to 3, 4, 6 and 7 in under 90 lines.
