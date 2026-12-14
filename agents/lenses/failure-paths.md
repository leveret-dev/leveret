# Lens: logic and failure paths

**What correct means.** Each changed function returns the right result for every input it can receive, and every
failure either ends in a correct state or is reported truthfully to someone who can act on it. No failure is both
hidden and harmful.

## Inventory

- Every function the change adds or alters: its inputs, the full set of values each input can take (from the
  callers and the types, not from the common case), its outputs and its decision points. Where a function
  replaces or rewrites an earlier one, note the earlier one.
- Every operation in the change that can fail, including those that rarely do: anything that depends on
  something outside the code's control, and every call into code that can itself fail.
- Every operation that can be abandoned part-way or undone afterwards by something enclosing it.

## Obligations

1. **Right at every boundary of every input, and at every decision point.** Find the boundaries from the code:
   each comparison, each size or count that matters, each point where behaviour switches. Exercise both sides of
   each and the extremes, and input the author did not picture: repeated, absent or reordered elements, values of
   an unexpected kind that the types still admit.
2. **Work done within an operation is not lost within that operation.** Wherever state is carried between steps
   or iterations, establish that no step discards or overwrites what an earlier step produced and a later step,
   or the caller, still needs.
3. **A rewritten function is equivalent to the one it replaces, except where the change says otherwise.** Take
   the old and the new through the same inputs, boundary inputs included, and compare every observable property
   of the results: the values, their order, their exactness, and what is left behind afterwards.
4. **Each failure is followed to its end.** From the point of failure to the place where it is finally dealt
   with: establish whether it is noticed at all, whether it is turned into something else on the way, and
   whether what comes out the far end is still true.
5. **What was already done is accounted for.** At the moment of failure, some effects have happened and some
   have not. Establish which effects persist, and whether anything kept from before the failure (state, copies,
   records) still describes reality once the operation has failed or been undone.
6. **The caller is told the truth** about what state it is now in: neither failure after the effect took place,
   nor success after it did not. Status and messages identify the real cause.
7. **Persistent failure stays bounded.** A failure that repeats must not produce unbounded retries, restarts or
   output, and a retry must not repeat an effect that is unsafe to repeat.
8. **Fallbacks do not hide the problem, and they work.** Establish who learns that the fallback was taken, and
   whether the fallback path itself has been exercised.
9. **Failures of a kind the code did not expect** are still contained, including failures inside the handling
   and cleanup code. Absent and malformed data is treated as failure, not as data.
