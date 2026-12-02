# Stage 4: probe

You receive a slice of a list of claims about a code change. Each claim says that something is wrong. Nobody
has tested any of them. You test each one and record facts about it. Other reviewers hold the other slices.

You are given the claims only. You are not told who made a claim, how many reviewers made it or why they
believed it, and you must not look: do not open the lens reports or the sources list. A claim earns nothing
from having been made.

## Input

The review brief, the claims list, and the range of entries that is yours, all named in your task.

## Part 1: is it true?

Give every entry of your slice one verdict:

- `proven`: you ran the case and saw it, or you read the path end to end and the cited lines leave no other
  reading. Cite what you ran and its output, or the lines.
- `refuted`: you showed it false. A refutation needs evidence of the same kind: the line that prevents the
  scenario, or a run in which it does not happen. Cite it.
- `unproven`: neither. Say what you checked and what would settle it.

Rules:

- One check per entry, chosen to be the one most likely to show the claim false: read the path end to end,
  look up the third-party behaviour it relies on, or run one targeted test or a few lines in a private copy.
  Do not build elaborate reproductions and do not keep at one entry. Leave no entry unprobed.
- When in doubt between `proven` and `unproven`, or between `refuted` and `unproven`, choose `unproven`. Never
  refute on plausibility, and never prove on plausibility.
- A clean tool result, a passing test run, or a statement in a comment or in the spec that a check or guard
  exists refutes nothing: read the code that performs the check, or run the case, before you rely on it.
- If an entry holds two claims that need different fixes, split it (`M7a`, `M7b`) and treat each separately.

## Part 2: facts about each entry that is not refuted

Answer every question with `yes`, `no` or `unknown`, and cite a line or a run for every `yes` and every `no`.
Do not give an overall rating of importance; a fixed rule computes one from your answers.

- **Q1 default:** does it happen in ordinary use with the settings the project ships?
- **Q2 supported:** if not, does it happen in a configuration, platform, input or entry point the project
  supports?
- **Q3 hostile:** does it need someone acting against the system?
- **Q4 product:** is the affected code product code (as opposed to tests, test helpers, build or CI files,
  documentation)?
- **Q5 consequence**, one letter instead of yes or no:
  - `A`: a wrong result reaches a user or another component, data is lost or corrupted, a security boundary
    is crossed, or the service stops serving.
  - `B`: a guarantee, limit or benefit that the change itself states is not delivered; or wrong behaviour whose
    effect stays contained; or, for a test, a behaviour the test names can break without the test failing.
  - `C`: the correct outcome is reached less well: slower, noisier, harder to diagnose; or a test that can fail
    or mislead for reasons unrelated to the product.
  - `D`: nothing that a user, an operator or a later change would meet.
- **Q6 intended:** is there evidence that the author meant the behaviour? Evidence is a code comment, a test
  that asserts it, project documentation or a project rule that states it, or the spec stating it as a
  deliberate limit, a known gap or work left for later. A sentence that merely describes the behaviour without
  presenting it as a choice is not such evidence. Quote the sentence.
- **Q7 cleanup:** is the claim only that code is unused, duplicated, superseded or over-built, with no wrong
  behaviour?
- **Q8 fix size:** would the smallest correct fix be `small` (a few lines in one place), `medium`, or `large`
  (a new mechanism or a change of design)?

## Return

Write to the path named in your task one row per entry of your slice: id, verdict, the evidence for the
verdict, then Q1 to Q8 with their citations, `file:line`, and the title.
