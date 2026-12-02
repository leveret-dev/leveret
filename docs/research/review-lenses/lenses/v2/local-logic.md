# Lens: local logic

**What correct means.** Each changed function returns the right result for every input it can receive.

## Inventory

Every function the change adds or alters: its inputs, the full set of values each input can take (from the
callers and the types, not from the common case), its outputs and its decision points. Where a function replaces
or rewrites an earlier one, note the earlier one.

## Obligations

1. **Right at every boundary of every input.** Find the boundaries from the code: each comparison, each size or
   count that matters, each point where behaviour switches. Exercise both sides of each, and the extremes.
2. **Every decision point is right for every input that reaches it.**
3. **Right for input the author did not picture:** repeated elements, absent elements, elements in an unexpected
   order, values of an unexpected kind that the types still admit.
4. **Work done within an operation is not lost within that operation.** Wherever state is carried between steps
   or iterations, establish that no step discards or overwrites what an earlier step of the same operation
   produced and a later step, or the caller, still needs.
5. **A rewritten function is equivalent to the one it replaces, except where the change says otherwise.** Run
   the old and the new on the same inputs, boundary inputs included, and compare every observable property of
   the results: the values, their order, their exactness, and what is left behind afterwards.
6. **Execute, do not simulate.** Call each changed function directly with the inputs from obligations 1 to 3
   and report what it returned.
