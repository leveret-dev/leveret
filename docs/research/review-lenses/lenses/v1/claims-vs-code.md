# Lens: claims versus code

Hunt for statements that are not true. Every claim is a test you run against the code.

First extract every checkable claim from the PR body, the issue, the changelog, comments and docs in the diff,
and test names: numbers, limits, "always", "never", "exactly", "only", "every", "no change", performance figures,
coverage statements ("one test per X"), and descriptions of what existing code does.

Questions:
1. **Each claim, verified.** For each: find the code or run the measurement that proves or disproves it. Recompute
   numbers. Check "every/only/never" by enumerating the cases from the code.
2. **Claims about existing behaviour.** When the spec says what other code does ("X is trimmed to N", "Y is the
   only writer"): read that code. Is it true in general or only on the common path?
3. **Boundaries of a claim.** Where does a true-sounding claim stop holding: largest configuration, non-default
   setting, other platform, data written by an older version or another tool?
4. **Scope.** Did the change deliver everything the spec asked for, and only that? Undisclosed behaviour changes?
5. **Agreement between documents.** PR body, changelog, docs and comments: do they give the same figures and the
   same story as each other and as the final head?
6. **Comments on touched code.** Does each still describe what the code does?
