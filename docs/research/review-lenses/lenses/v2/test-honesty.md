# Lens: test honesty

**What correct means.** For every behaviour the change introduces or alters, some test fails when that behaviour
is broken, and fails for that reason.

## Inventory

Every behaviour the change adds or alters, at the granularity of one decision: each condition, each call made
for its effect, each constant that matters, each conversion, each path taken on failure. Beside each, the test
that is meant to pin it. Also list each benefit or property the change exists to deliver, separately from the
mechanics that deliver it.

## Obligations

1. **Breaking a behaviour turns a test red.** In a private copy, break each inventory row in turn (remove it,
   invert it, replace its value) and run the tests that relate to it. Record each one that survives. For each
   survivor, show that the breakage is observable at all (write a probe that detects it), so that it is a gap in
   the tests and not a change with no effect.
2. **The purpose of the change is asserted.** A change made to obtain some property must have a test that fails
   when the property is lost while everything else still works.
3. **Each assertion can fail.** For every assertion, in particular those asserting that something is absent or
   did not happen, establish that the test setup allows the opposite outcome.
4. **Each test passes for the reason it names.** Establish what actually makes it pass.
5. **Results do not depend on circumstances:** time, ordering, the machine, other tests, leftovers from earlier
   runs.
6. **The test's own code is correct:** fixtures, stand-ins and helpers do what the test assumes, and leave
   nothing behind.
