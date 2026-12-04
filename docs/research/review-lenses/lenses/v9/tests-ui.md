# Area: tests, and what a person operates

**What correct means.** For every behaviour the change introduces or alters, some test fails when that
behaviour is broken, and fails for that reason. The test code is itself correct code: it sets up the situation
it claims to, gives the same verdict every time and everywhere the project runs its tests, and leaves nothing
behind. And wherever the change touches something a person operates (a screen, a form, a command-line
dialogue), what the user sees is what the system holds, what the user enters is what the system receives, every
state of a view is shown as itself, and nothing the user did is lost without them being told.

## What to walk

Two kinds of place, and a third when the change has one. The behaviours: everything the change adds or alters,
at the grain of one decision (each condition, each call made for its effect, each constant that matters, each
conversion, each failure path), and separately each benefit the change exists to deliver. The test code: every
test, fixture, stand-in, helper, test script and test configuration the change adds or alters, with everything
each depends on that it does not create (the clock, ordering, the network, the filesystem, the machine,
installed tools, environment, state left by other tests or runs) and everything it creates outside its own
memory. The views, if any: every view, form, control and displayed value, with where its data comes from and
what refreshes it, the state it keeps itself, each action the user can take with the request it produces, and
each condition it can be in (loading, empty, failed, partly loaded, out of date, read-only, holding unsaved
input); read the server side of each request too. If the change touches nothing a person operates, say so and
spend the time on the tests.

## Thinking a place through

Take a behaviour and break it in your mind: remove it, invert it, replace its value. Read the tests that relate
to it and decide whether any assertion would then fail; running the breakage is the quickest way when unsure,
and is optional. A change made to obtain some property needs a test that fails when the property is lost while
everything else still works. An assertion must be able to fail, above all one asserting that something is
absent or did not happen: does the setup allow the opposite outcome? And find what actually makes each test
pass; it may not be what the test is named for.

Take a piece of test code as a program. Trace its setup step by step to the state the code under test really
sees when the assertion runs. Compare each stand-in with the real component in everything the code under test
relies on: what it returns, rejects and changes, and in what order. For each thing the test does not control,
ask what happens to the verdict when it varies: slower or faster, a different order, a resource already in use,
a different day, another platform the project runs tests on. Whatever a test changes that outlives it must be
restored, and whatever it creates removed, on the passing path, each failing path and an interruption. The
test's own logic can be wrong: an expected value computed wrongly, a helper that swallows the failure it should
report, a loop that never runs. A failure should say what went wrong without a debugger.

Take a view as its user. Follow each displayed value from stored state to the screen and check they agree after
loading, after a successful save, after a failed save, after the data changes elsewhere, and after leaving and
coming back. Take each field through the full circle of entry, local state, request, storage, reload and
display, and ask what each conversion, default, omitted field and empty value does to it. Whatever re-renders,
reloads or resets a view must not silently discard unsaved input. No condition may be shown as another, or
leave the view blank or stuck. Every action reports its outcome and can be taken only when valid: what does the
user see on success, on each failure, and when it is taken twice or while an earlier one is in flight? What the
client can send, checks and expects must match what the server accepts, checks and returns, and the published
schema. Everyone the project supports must be able to operate it: by keyboard, with assistive technology, at
the supported sizes and languages.

## Reporting

One candidate per unpinned behaviour, not per missing assertion, listing the tests concerned; as the
consequence, name the defect that could ship unnoticed through the gap. One candidate per cause for a fault in
test code, listing the tests it reaches; as the consequence, name the wrong verdict it produces and what
follows from it. Gaps and faults for which you can name no such consequence share one closing row, one line
each.
