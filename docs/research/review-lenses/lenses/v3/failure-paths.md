# Lens: failure paths

**What correct means.** Every failure either ends in a correct state, or is reported truthfully to someone who
can act on it. No failure is both hidden and harmful. Ignore the path where everything succeeds.

## Inventory

- Every operation in the change that can fail, including those that rarely do: anything that depends on
  something outside the code's control, and every call into code that can itself fail.
- Every operation that can be abandoned part-way or undone afterwards by something enclosing it.

## Obligations

1. **Each failure is followed to its end.** From the point of failure to the place where it is finally dealt
   with: establish whether it is noticed at all, whether it is turned into something else on the way, and
   whether what comes out the far end is still true.
2. **What was already done is accounted for.** At the moment of failure, some effects have happened and some
   have not. Establish which effects persist, and whether anything kept from before the failure (state, copies,
   records) still describes reality once the operation has failed or been undone.
3. **The caller is told the truth** about what state it is now in. Neither failure after the effect took place,
   nor success after it did not.
4. **Status and messages identify the real cause.**
5. **Persistent failure stays bounded.** A failure that repeats must not produce unbounded retries, restarts or
   output, and a retry must not repeat an effect that is unsafe to repeat.
6. **Fallbacks do not hide the problem, and they work.** Establish who learns that the fallback was taken, and
   whether the fallback path itself has been exercised.
7. **Failures of a kind the code did not expect** are still contained, including failures inside the handling
   and cleanup code.
8. **Absent and malformed data is treated as failure, not as data.**
