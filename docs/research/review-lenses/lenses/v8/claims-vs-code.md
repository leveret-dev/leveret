# Lens: claims versus code

**What correct means.** Every statement made about the change is true of the code at the reviewed head, over
everything the statement covers.

## Author's account

This lens uses the author's account of the change (PR body, linked issue, changelog entry). Its statements are the inventory: each is something to verify against the code, never something to rely on.

## Inventory

Every checkable statement in the PR text, the issue, the changelog, the comments and documentation in the diff,
and the names and descriptions of tests. A statement is checkable when it asserts a quantity, a universal ("all",
"never", "only", "exactly"), a comparison, an absence of change, a description of what some code does, or what
was verified and how.

## Obligations

1. **Each statement is checked against the code,** not against other statements. Recompute
   quantities; establish universals by enumerating the cases from the code.
2. **Each statement holds over its whole range.** Work out, from the code, the full set of situations the
   statement covers: every supported configuration, input, platform and prior state. A statement's own examples
   show where its author looked, not where it holds. Test it at the edges of the real range.
3. **Statements about code outside the change are true of that code.** When the text says what existing code
   does, read that code and establish whether the statement is true in general or only along the usual path.
4. **Everything asked for was delivered, and what was delivered was disclosed.** Compare the spec with the
   behaviour, in both directions.
5. **The statements agree with each other,** across the PR text, changelog, documentation and comments, and
   with the final state of the change rather than an earlier one.
6. **Statements about verification are reproducible.** Whatever the text says was tested or measured: establish
   whether the evidence exists in the repository, and whether it shows what is claimed.
