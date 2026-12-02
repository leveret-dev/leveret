# Lens: test honesty

Hunt for tests that would stay green if the feature broke. You prove it by breaking the feature.

First list every behaviour the change adds or alters (each branch, guard, bound, invalidation, conversion, error
path), and the test that is supposed to pin each.

Questions:
1. **Mutate each behaviour.** In a private copy, remove or invert each one in turn (delete the guard, drop the
   call, change the constant, swap the type, return early) and run the related tests. Every mutant that survives
   is a finding. Report the mutation and the test run.
2. **The feature's purpose.** Is the main benefit itself asserted (the cache is used, the fast path taken, the
   retry happens), or only that results stay correct?
3. **Vacuous assertions.** Can each negative assertion fail? Does a stub or fixture guarantee the result
   regardless of the code under test? Does the test mirror the implementation?
4. **Wrong reason.** Does the test pass for a reason other than the one it names?
5. **Flakiness.** Sleeps, wall-clock limits, port or temp-path collisions, order dependence, reliance on the host.
6. **Harness defects.** Fixtures and helpers that are themselves wrong, leak state between tests, or do not clean
   up (and so fail on another platform).
7. **Project rules for tests.** Does the test code follow the repository's stated rules?
