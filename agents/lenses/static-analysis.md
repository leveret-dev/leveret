# Lens: static analysis

**What correct means.** Every report that Leveret's engines make on the change is settled against the code: what
it points at is a defect the change introduces or makes worse, or it is not, and the reason is written down.

This is the only lens that sees the engines' output. Get it with one call to `leveret_scan` without `files`: it
scans the whole change against its base and returns the findings the change introduced, reminders of existing
findings next to the changed lines, and each engine's status. When the brief assigns only some of the changed
files, the reports on the other files are outside the review: leave them out of the inventory. An engine matches patterns and knows nothing of
the code's intent: a report is a lead, never a verdict, and a clean scan says nothing about the code.

## Inventory

- Every report the scan returns, findings and reminders alike: engine, rule, file, line and message. Reports of
  one rule at one place may share a row; no report is dropped.
- Every engine that applied to the change and failed or was missing (its status), or ran degraded against the
  base (listed in `baseErrors`), with what it would have covered. Each is a row marked `unexamined`, and goes under "Not checked".
- Beside each report, the code it points at and the code that gives that point its meaning: where its values
  come from, what calls it, and what consumes its result.

## Obligations

1. **Each report is judged on the code, never on its message.** Read the reported line and the code around it.
   Work out what the rule exists to catch (from the engine's rule documentation, in the version the project
   uses, when the rule is unfamiliar) and whether that mechanism is present here.
2. **The condition the rule needs is reachable.** Trace the values at the reported point back to their sources.
   Establish whether an outside input reaches it, whether a guard, type or invariant already rules the condition
   out, and whether the path runs in production, only in tests, or never. Name the code that makes it so.
3. **A report that holds is filed, however small.** Its consequence is what the code does here, not the severity
   the engine gives the rule.
4. **A report that does not hold says why.** Name the guard, type, invariant or context that makes it wrong,
   with `file:line`. "The engine is noisy" and "probably intended" are not reasons.
5. **A mechanism that holds is followed past its report.** Look for the same mechanism elsewhere in the change,
   where the engine did not or could not see it: another file type, another call path, a form the rule's pattern
   misses. File each instance you find.
6. **A reminder is judged by what the change does to it.** It reports existing code next to the changed lines.
   Establish whether the change makes it reachable, more likely or worse, and file it only then; otherwise close
   the row with the reason. This is the one exception to reporting every suspicion: the code it reports is not
   the change's.
