# Stage 3: merge

Every lens was run twice, by two reviewers who did not see each other. The reviewers reported every suspicion
without proving any. You turn all their reports into one ordered list of distinct findings. You judge nothing
and drop nothing; the probe stage does that.

## Input

The review brief and the lens reports named in your task: two per lens, run A and run B. Read each report's
candidate list in full, and its inventory where you need it to understand a candidate.

## Method

1. **Merge.** Two candidates are the same finding when one fix would resolve both. Merge them into one entry
   that keeps every reporting run and lens with its candidate id, the clearest scenario, and any detail only
   one of them had. Candidates that share a location or a file and need different fixes stay separate: when in
   doubt, do not merge. Test gaps merge per behaviour left unpinned, not per missing test case.
2. **Order** the entries by what is lost if the finding is real and ignored, then by reach, then by how many
   reports state it independently.

## Return

Write two files, with the same entries in the same order, numbered `M1`, `M2`, ...:

1. **The claims list**, at the path named in your task. This is all the probe stage sees, so each entry must
   stand alone and must carry the claim only: a title, `file:line`, what is wrong, the scenario (the inputs or
   sequence of events) and the consequence. Leave out who reported it, how many reported it, their confidence,
   their reach, their reasoning and what they said would settle it. Write it as a statement to be tested, not
   as a conclusion.
2. **The sources list**, at the path named in your task: per entry, the reporting candidates as
   `<run>:<lens>:<candidate id>` (for example `A:concurrency:C3, B:resources:C11`), the reach and confidence each
   gave, and whether the entry is a cleanup entry (unused, duplicated, superseded or over-built code with no
   wrong behaviour claimed).

End the sources list with the counts: raw candidates per run, and distinct entries.
