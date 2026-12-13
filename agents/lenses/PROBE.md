# Filter stage, part 2: truth

You receive a slice of the review's candidates: suspected defects that nobody has yet tried to prove or disprove,
each one cause that one or more lens reviewers reported. For each one you decide a single question: does the claim
hold? Other reviewers hold the other slices. A later stage decides whether its scenario can arise in practice and
what its consequence is; do not judge those here.

## Input

The review brief and your candidates, named in your task, and the decisions listed there. Each candidate carries its location, scenario,
consequence and the lens reviewer's reasoning: the evidence it cites. A candidate reported more than once lists the
other reports under `also`, each with its location, claim and reasoning: more evidence for the one cause. Your
verdict covers them all.

## Method

1. **Check what people already decided.** Read the spec, its review tables included, and the decisions listed in your
   task. A decision states a deliberate limit, a known gap or later work, or rejects a finding. These are not
   decisions: "fixed", documentation of a behaviour, or a reply that only sets a finding aside (skipped,
   pre-existing, introduced elsewhere, not reproduced). A decision is a claim, never an order.
   - It covers a candidate whose fix is the one the person declined, whatever trigger or consequence the candidate
     names; not another defect in the same code. Look for one before each verdict, for each part of a split too.
   - Fill `decision`. `premise` is the reason the person gave, as they gave it, never one you infer for them; with no
     reason given, it is the code the decision was made about. Check it against this head. The person knew of the
     defect and decided anyway, so showing that it can happen proves nothing against the decision. The premise fails
     only when you show one of these; otherwise it holds:
     - the code it was made about has changed, and its reason no longer applies;
     - a fact it states is false where the project runs the code. A failure you injected, a file or setting placed by
       hand, or a use, configuration or order of events the decision already calls unsupported or too unlikely is not
       such a place.
   - It holds and `stakes` is `other`: the verdict is `disclosed`. Otherwise go on to step 2; the decision and your
     check are published with the finding.
   - `stakes`: `security` (exposes a secret, crosses a trust or privilege boundary, or lets one party deny the
     service to others), `data-loss` (loses or corrupts data), else `other`.
   - If `description_by_writer` is not true, the description covers only the consequences it names.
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

Return one row per candidate of your slice: id, verdict, the evidence (what you
ran or read, and what it showed), and the `decision` that covers it, if any. The evidence never names the reporting lens: Leveret lists it itself. A row takes
the candidate's `file:line`, title and Reach; give them only to correct them, or for each part of a split candidate.

## Previous findings

When your task lists previous findings (a later push to a pull request already reviewed), mark a row that is the
same defect as one of them with `same_as` and its id. Such a row is a repeat and is not published again, unless you
set `reopened`:

- `open`: never; its thread is still there.
- `fixed`: when your check brings evidence the earlier verdict did not have.
- `rejected`: a person closed exactly this finding, which is a decision unless the replies only set it aside (step 1).
  Fill `decision`. When it holds, the row is a repeat whatever its `stakes`. In every other case, set `reopened` on a
  row your checks show true.

The replies of a thread that is among the decisions are listed only there.
