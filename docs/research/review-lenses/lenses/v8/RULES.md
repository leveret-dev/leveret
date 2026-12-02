# Fixed rules applied to the probe's answers

Nobody rates importance by judgement. These rules are applied mechanically to each probe row that is not
`refuted`.

## Severity

Reach is the first of: `default` (Q1 yes), `supported` (Q2 yes), `hostile` (Q3 yes), otherwise `latent`.

| Consequence (Q5) | Reach default or supported | Reach hostile | Reach latent |
|---|---|---|---|
| A | major | major | minor |
| B | minor | minor | nit |
| C | nit | nit | nit |
| D | none | none | none |

An `unknown` reach counts as `latent`. A cleanup entry (Q7 yes) has no severity.

## Report or note

An entry is **reported** to the author when all of these hold; otherwise it is kept as a **note**, listed and
not pressed:

1. The verdict is `proven`, or it is `unproven` with severity major.
2. Q6 is not `yes` (no evidence the behaviour is intended).
3. Severity is major or minor; or it is nit and the fix is `small` and the affected code is product code.

Cleanup entries are listed in their own group and are never counted with defects.

## Per-lens record

After each run, record for every lens how many of its entries were reported and how many of those the author
acted on. A lens, or a kind of entry within a lens, whose reported entries are seldom acted on is demoted to
notes by a human decision, not by the reviewers.
