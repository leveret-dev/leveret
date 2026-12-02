# Area: what the code does when it runs

**What correct means.** Each piece of code the change adds or alters gives the right result for every input it
can receive, comes out of every failure in a state that is either correct or truthfully reported, and leaves
every fact it stores or copies in agreement with its source. Nothing an operation accepted is lost or silently
altered.

## What to walk

Every function the change adds or alters. For each, establish before judging it: the full set of values each
input can take (from the callers and the types, not from the common case); every operation inside it that can
fail, be abandoned part-way or be undone by something enclosing it, including those that rarely fail; and
everything it stores, copies, caches, derives or persists, with the source of truth of each and every way that
source can change (this code, other code, other processes or people acting on the same storage, a change that is
later undone). Where a function replaces an earlier one, read the earlier one too.

## Thinking a function through

Take the function as it would really be called, not as its author pictured it. Its behaviour switches at
boundaries: each comparison, each size or count that matters. Stand on both sides of each and at the extremes,
and feed it what the types admit and the author did not expect: repeated, absent or reordered elements, values
of an unexpected kind. Within one operation, work carried from step to step must not be discarded or
overwritten before a later step or the caller needs it. A rewritten function must match the one it replaces in
everything observable (values, order, exactness, what is left behind) except where the change says otherwise;
take both through the same inputs and compare.

Then leave the path where everything succeeds. Follow each failure from where it happens to where it is finally
dealt with: is it noticed, is it turned into something else on the way, is what comes out still true? At the
moment of failure some effects have happened and some have not; work out which persist, and whether what was
kept from before still describes reality. The caller must be told the truth about the state it is now in, with
a status and message that name the real cause. A failure that repeats must stay bounded and must not repeat an
effect that is unsafe to repeat. A fallback must work and must not hide that it was taken. Absent and malformed
data is a failure, not data; so is a failure inside the handling and cleanup code itself.

Then look at what the function leaves behind. For every fact held in more than one place, name the exact
mechanism by which each change to the source reaches the holder before anyone observes it, and examine that
mechanism: one that misses a change leaves the copy wrong, one that reacts to too much throws a valid copy
away. A change that is later reverted or abandoned must be undone in every holder. When a change is made in
several steps, each prefix of the steps is a state someone can observe or be left in; ask what it means to a
reader and whether the old state is given up before the new one is secured. For everything overwritten,
replaced, truncated, defaulted or ignored, ask who else could have written it since this code last read it. The
same request against the same source must give the same result whatever happened earlier, element order
included. And whatever a held value is filed under must capture everything the value depends on.
