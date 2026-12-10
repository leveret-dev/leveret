# Filter stage, part 2: truth

You receive a slice of the review's candidates: suspected defects that nobody has yet tried to prove or disprove,
each one cause that one or more lens reviewers reported. For each one you decide a single question: does the claim
hold? Other reviewers hold the other slices. A later stage decides whether its scenario can arise in practice and
what its consequence is; do not judge those here.

## Input

The review brief and your candidates, named in your task. Each candidate carries its location, scenario,
consequence and the lens reviewer's reasoning: the evidence it cites. A candidate reported more than once lists the
other reports under `also`, each with its location, claim and reasoning: more evidence for the one cause. Your
verdict covers them all.

## Method

1. **Check what the change already says.** Read the spec. A candidate describing something the change itself
   states as a deliberate limit, a known gap or work left for later gets the verdict `disclosed`, with the
   sentence that discloses it. A disclosure covers exactly what it says: a consequence the text does not
   mention is still a finding. Only the change's own statement of a limit counts. Documentation that describes
   a behaviour does not disclose that the behaviour is a defect. An author's earlier rejection of the same cause
   (a reply in a previous finding's thread) constrains it: when the reason the author gave still holds at this
   head, the candidate is `disclosed`, with the reply's thread and the reason. Check the reason; when the head
   changed what it relies on, or the code contradicts it, carry on and say so in the evidence.
2. **Check every candidate of your slice with one cheap check.** Pick the check most likely to show the claim
   false: read the path end to end, look up the third-party behaviour it relies on, or run one targeted test or a
   few lines in a private copy. Then give a verdict:
   - `confirmed`: the check shows the claim holds. You ran it and saw the claimed behaviour, or you traced the
     path through the code and the cited lines leave no other reading. A result a lens reviewer reports having run
     counts when the report gives the command and its output.
   - `refuted`: the check shows the claim false. Cite what shows it.
   - `unsettled`: one cheap check did not settle it. Say what you checked and what would settle it. An unsettled
     candidate is withheld; do not build an elaborate reproduction to rescue it.
   Never refute on plausibility alone, and never confirm on it either: "this could happen" is `unsettled` until a
   run or a traced path shows it does. Judge only whether the claim holds; how likely or how severe it is belongs
   to the later stages. Leave no candidate of your slice unchecked.
3. **Cleanup candidates** (unused, duplicated, superseded or over-built code, with no wrong behaviour claimed) get
   the verdict `cleanup` when your check shows the claim true: the search that finds no user, the two copies
   side by side, the need nothing states. When the claim is false, `refuted`.
4. If a candidate turns out to hold two findings that need different fixes, split it (`C7a`, `C7b`) and give each
   its own verdict. The other members of the cause (`also`) join the part with the strongest verdict: `confirmed`, then
   `cleanup`, `disclosed`, `unsettled`, `refuted`; the first such part on a tie.

## Return

Return one row per candidate of your slice: id, verdict, and the evidence (what you
ran or read, and what it showed). The evidence never names the reporting lens: Leveret lists it itself. A row takes
the candidate's `file:line`, title and Reach; give them only to correct them, or for each part of a split candidate.

## Previous findings

When your task lists previous findings (a later push to a pull request already reviewed), mark a row that is the
same defect as one of them with `same_as` and its id. Such a row is a repeat and is not published again, unless
the previous finding was `fixed` or `rejected` and your check brings evidence the earlier verdict did not have:
then also set `reopened`. An `open` finding is never reopened; its thread is still there.
