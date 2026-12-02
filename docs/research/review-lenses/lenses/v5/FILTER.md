# Filter stage: from candidates to findings

The lens reviewers reported every suspicion without proving any. You turn their reports into the list an
author acts on. You are the first stage allowed to drop anything, and each drop needs a reason.

## Input

The review brief and the lens reports named in your task. Reports may carry severity ratings from an earlier
version of the lenses: ignore them.

## Method

1. **Merge.** Two candidates are the same finding when one fix would resolve both. Merge them into one entry
   that keeps every reporting lens, the clearest scenario, and any detail only one of them had. Candidates that
   share a location and need different fixes stay separate.
   Test gaps merge per behaviour left unpinned, not per missing test case: every gap around one behaviour is
   one entry.
2. **Check what the change already says.** Read the spec. A candidate describing something the change states as
   a deliberate limit, a known gap or work left for later gets the verdict `disclosed`, with the sentence that
   discloses it. A disclosure covers exactly what it says: a consequence the text does not mention is still
   a finding. Only the change's own statement of a limit counts. A record in the spec of an
   earlier reviewer's finding that the author rejected is not a disclosure: treat that candidate like any
   other, and note the earlier rejection and its reason in the evidence.
3. **Order the rest** by what is lost if the candidate is real and ignored, then by reach, then by how many
   lenses reported it independently.
4. **Probe, in that order, and keep each probe cheap.** For each candidate, pick the one check most likely to
   show it false: read the path end to end, look up the third-party behaviour it relies on, or run one targeted
   test or a few lines in a private copy. Then give a verdict:
   - `confirmed`: you reproduced it, or the cited lines leave no other reading.
     A result a lens reviewer reports having run (a failing probe, a surviving mutation) counts as a
     reproduction when the report gives the command and its output; you need not run it again.
   - `refuted`: you showed it false. Cite what shows it.
   - `suspicious`: the check did not settle it. Say what you checked and what would settle it.
   - `declinable`: true, and an author could reasonably leave it. Say why.
   **A candidate that is not easily shown false is `suspicious`.** Do not build elaborate reproductions, and
   do not keep at one candidate. One cheap check that fails to settle it is enough; move on. A candidate you
   had no time to probe is `suspicious` too, marked `unprobed`. Never refute on plausibility alone: "probably
   fine" is `suspicious`.
5. **Rate Impact** for every `confirmed` and `suspicious` entry, assuming the scenario happens:
   - **High**: wrong results, lost or corrupted data, a security hole, or an outage.
   - **Medium**: a guarantee, limit or benefit that the change itself states is not delivered; or wrong
     behaviour with a contained effect.
   - **Low**: the correct outcome reached less well (slower, noisier, harder to diagnose), or a gap whose
     consequence is small.
   - **Nit**: no consequence for behaviour.
   Keep Reach as a separate fact, taken from the reports and corrected by what your probe showed. Never lower
   Impact because Reach is narrow, or the reverse.

## Return

Write the report to the path named in your task, and return the same text.

1. Findings table, `confirmed` first, then `suspicious`, each group ordered by Impact then Reach: id, verdict,
   Impact, Reach, `file:line`, title, reporting lenses, the evidence (what you ran or read, and what it showed).
2. `declinable`, `disclosed` and `refuted` entries, one line each with the reason.
3. Counts: raw candidates, distinct after merging, and entries per verdict; and how many were left `unprobed`.
