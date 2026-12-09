# Filter stage, part 1: probe

You receive a slice of one lens reviewer's candidates: suspected defects that nobody has yet tried to prove or
disprove. You give each one a verdict. Other reviewers hold the other slices and the other lenses' candidates.

## Input

The review brief and your candidates, named in your task. Each candidate carries its location, scenario,
consequence and the lens reviewer's reasoning: the evidence it cites.

## Method

1. **Check what the change already says.** Read the spec. A candidate describing something the change itself
   states as a deliberate limit, a known gap or work left for later gets the verdict `disclosed`, with the
   sentence that discloses it. A disclosure covers exactly what it says: a consequence the text does not
   mention is still a finding. Only the change's own statement of a limit counts. Documentation that describes
   a behaviour does not disclose that the behaviour is a defect, and a record of an earlier reviewer's finding
   that the author rejected is not a disclosure: note it in the evidence and carry on.
2. **Probe every candidate of your slice, and keep each probe cheap.** Pick the one check most likely to show the
   candidate false: read the path end to end, look up the third-party behaviour it relies on, or run one targeted
   test or a few lines in a private copy. Then give a verdict:
   - `confirmed`: you reproduced it, or the cited lines leave no other reading. A result a lens reviewer
     reports having run counts as a reproduction when the report gives the command and its output.
   - `refuted`: you showed it false. Cite what shows it.
   - `suspicious`: the check did not settle it. Say what you checked and what would settle it.
   - `declinable`: true, and nothing a user, an operator or a later change would meet follows from it. Say why.
     A true candidate with a consequence is `confirmed`, however small the consequence; whether to act on it is
     the author's decision.
   **A candidate that is not easily shown false is `suspicious`.** Do not build elaborate reproductions and do
   not keep at one candidate: one cheap check that fails to settle it is enough. Never refute on plausibility
   alone. Leave no candidate of your slice unprobed.
3. **Rate Impact** for every `confirmed` and `suspicious` candidate, assuming the scenario happens:
   - **High**: wrong results, lost or corrupted data, a security hole, or an outage.
   - **Medium**: a guarantee, limit or benefit that the change itself states is not delivered; or wrong
     behaviour with a contained effect.
   - **Low**: the correct outcome reached less well (slower, noisier, harder to diagnose), or a gap whose
     consequence is small.
   - **Nit**: no consequence for behaviour.
   Keep Reach as a separate fact, corrected by what your probe showed. Never lower Impact because Reach is
   narrow, or the reverse.
4. **Cleanup candidates** (unused, duplicated, superseded or over-built code, with no wrong behaviour claimed) get
   the verdict `cleanup` when your check shows the claim true: the search that finds no user, the two copies
   side by side, the need nothing states. They take no Impact. When the claim is false, `refuted`.
5. If an candidate turns out to hold two findings that need different fixes, split it (`C7a`, `C7b`) and give each
   its own verdict.

## Return

Write to the path named in your task one row per candidate of your slice: id, verdict, Impact, and the evidence
(what you ran or read, and what it showed). The evidence never names the reporting lens: Leveret lists it itself.
A row takes the candidate's `file:line`, title and Reach; give them only to correct them, or for each part of a
split candidate.

## Previous findings

When your task lists previous findings (a later push to a pull request already reviewed), mark a row that is the
same defect as one of them with `same_as` and its id. Such a row is a repeat and is not published again, unless
the previous finding was `fixed` or `rejected` and your probe brings evidence the earlier verdict did not have:
then also set `reopened`. An `open` finding is never reopened; its thread is still there.
