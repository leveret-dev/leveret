# Lens: test honesty

**What correct means.** For every behaviour the change introduces or alters, some test fails when that behaviour
is broken, and fails for that reason.

## Inventory

Every behaviour the change adds or alters, at the granularity of one decision: each condition, each call made
for its effect, each constant that matters, each conversion, each path taken on failure. Beside each, the test
that is meant to pin it. Also list each benefit or property the change exists to deliver, separately from the
mechanics that deliver it.

## Obligations

1. **Breaking a behaviour turns a test red.** Take each inventory row in turn and imagine it broken (removed,
   inverted, its value replaced). Read the tests that relate to it and decide whether any assertion would then
   fail. Report every row for which you find none. Running the breakage is the quickest way to decide when you
   are unsure, and is optional.
2. **The purpose of the change is asserted.** A change made to obtain some property must have a test that fails
   when the property is lost while everything else still works.
3. **Each assertion can fail.** For every assertion, in particular those asserting that something is absent or
   did not happen, establish that the test setup allows the opposite outcome.
4. **Each test passes for the reason it names.** Establish what actually makes it pass.

The correctness of the test code itself (fixtures, stand-ins, determinism, isolation, cleanup) belongs to the
test-soundness lens.

## Reporting

One candidate per unpinned behaviour, not per missing assertion: every gap that leaves the same behaviour
unpinned goes in one row, which lists the tests and assertions concerned. As the consequence, name the defect
that could ship unnoticed through the gap, as a user or another component would meet it. Gaps for which you
can name no such defect share one closing row, one line each.
