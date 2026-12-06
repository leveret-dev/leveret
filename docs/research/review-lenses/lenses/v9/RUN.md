# Running the areas

v9 groups the fifteen lenses of v8 into five areas of related concern and gives each area one reviewer per
run. The area files are written as one description walked by place in the code, not as a list of lenses or
numbered obligations, so that a reviewer does not work through items one at a time.

| Area file | Lenses of v8 it covers |
|---|---|
| `runtime.md` | local-logic, failure-paths, state-consistency |
| `limits.md` | concurrency, resources, security |
| `boundaries.md` | internal-interactions, external-contracts, sibling-parity |
| `intent.md` | claims-vs-code, project-rules, cleanup |
| `tests-ui.md` | test-honesty, test-soundness, ui-behaviour |

Two briefs per change, as in v8: `intent.md` gets the full brief (with the PR body and issue), every other
area and every scout gets the narrow brief.

1. **Pre-walk and discovery.** One reviewer per area per run, each launching one scout first with `PREWALK.md`.
   Runs are independent and identical; three runs use fifteen reviewers, the number one run of v8 used.
   Reports go to `<out>/<run>/<area>.md`.
2. **Merge, per run.** One reviewer joins the five reports of a run into one list of distinct findings.

No probe or rules stage is part of v9: it tests discovery only.

**API rate limits and quota failures:** as in v8, if any scout, area reviewer, or merger hits an API rate limit
or quota error, that step **failed** — do not proceed degraded or score a degraded run as complete.
