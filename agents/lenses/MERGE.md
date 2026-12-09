# Filter stage, part 1: merge

The lens reviewers reported every suspicion without proving any. You turn their reports into one ordered list
of distinct findings. You judge nothing and drop nothing; the probe stage does that.

## Input

The review brief and the lens reports named in your task. Read each report's candidate list in full, and its
inventory where you need it to understand a candidate.

## Method

1. **Merge.** Two candidates are the same finding when one fix would resolve both. Merge them into one entry
   that keeps every reporting lens with its candidate id, the clearest scenario, and any detail only one of
   them had. Candidates that share a location or a file and need different fixes stay separate: when in doubt,
   do not merge. Test gaps merge per behaviour left unpinned, not per missing test case.
2. **Order** the entries by what is lost if the finding is real and ignored, then by reach, then by how many
   lenses reported it independently.

## Return

Write the list to the path named in your task: one entry per finding, numbered `M1`, `M2`, ... in order, each
with a title, `file:line`, the scenario and consequence, reach, the lenses' own confidence, the reporting
lenses with their candidate ids, and what each lens said would settle it. End with the counts: raw candidates
and distinct entries.

## Previous findings

When your task lists previous findings (a later push to a pull request already reviewed), mark an entry that is
the same defect as one of them with `same_as` and its id. Such an entry is a repeat and is not published again,
unless the previous finding was `fixed` or `rejected` and the entry brings evidence the earlier verdict did not
have: then also set `reopened`. An `open` finding is never reopened; its thread is still there.
