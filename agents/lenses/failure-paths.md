# Lens: logic and failure paths

**What correct means.** Each changed function returns the right result for every input it can receive, and every
failure either ends in a correct state or is reported truthfully to someone who can act on it.

## Inventory

- Every function the change adds or alters: each input's full range of values (from the callers and types, not
  the common case), its outputs, its decision points, and the earlier function it replaces, if any.
- Every operation that can fail, rarely included: anything depending on what the code does not control, every
  call into code that can fail, and every operation that can be abandoned part-way or undone by its enclosure.

## Obligations

1. **Right at every boundary and decision point.** From the code, find each comparison, size, count and switch
   point; exercise both sides, the extremes, and input the author did not picture: repeated, absent or reordered
   elements, values of an unexpected kind the types still admit.
2. **No step loses work.** Where state is carried between steps or iterations, no step discards what an earlier
   one produced and a later step, or the caller, still needs.
3. **A rewrite is equivalent to what it replaces,** except where the change says otherwise: same inputs, boundaries
   included, same values, order, exactness and leftovers.
4. **Each failure is followed to its end:** whether it is noticed, what it is turned into on the way, and whether
   what comes out is still true. A failed read, query or check never stands for empty, absent, default or allowed;
   absent or malformed data is failure, not data; a transient failure is not handled as permanent, nor the reverse.
5. **What was already done is accounted for.** Establish which effects persist at failure, and whether state,
   copies or records kept from before still describe reality once the operation failed or was undone. The last
   good copy outlives the check of its replacement.
6. **The caller is told the truth** about its state (no failure after the effect, no success without it), and
   status and messages name the real cause.
7. **Persistent failure stays bounded:** no unbounded retries, restarts or output, no retry of an effect unsafe
   to repeat, and no failing item picked on every attempt or starving the work behind it.
8. **Fallbacks work and do not hide the problem.** Who learns the fallback was taken, and was its path exercised?
9. **Unexpected failures are contained,** including inside handling and cleanup code; a failed cleanup, log or
   status write never replaces the outcome of the work it follows.
