# Lens: test soundness

**What correct means.** The test code is itself correct code: it sets up the situation it claims to, gives the
same verdict every time and everywhere the project runs its tests, and leaves nothing behind. Whether the tests
would catch a broken feature is another lens's question; yours is whether the tests, fixtures and tools can be
trusted as programs.

## Inventory

Every test, fixture, stand-in, helper, test script and test configuration the change adds or alters. For each:
- what situation it claims to create, and what it actually creates;
- everything it depends on that it does not create itself: the clock, ordering, the network, the filesystem,
  the machine, installed tools, environment settings, and state left by other tests or earlier runs;
- everything it creates or changes outside its own memory, and where that is undone;
- each stand-in for a real component, and the real component's behaviour it replaces.

## Obligations

1. **The setup produces the situation the test names.** Trace the setup step by step and establish the state the
   code under test really sees when the assertion runs. A setup that falls short of its intent makes the test
   pass or fail for reasons unrelated to what it is about.
2. **Stand-ins behave like what they stand in for,** in every respect the code under test relies on: what they
   return, what they reject, what they change, in what order. Compare each with the real component, and find
   where they have drifted apart or never matched.
3. **The verdict is the same on every run.** For each dependency in the inventory that the test does not
   control, establish what happens to the verdict when it varies: slower or faster, a different order, a
   resource already in use, a different day.
4. **The verdict is the same everywhere the project runs tests.** Take the platforms and environments from the
   project's own configuration and establish what differs between them for everything the test touches.
5. **Tests do not affect one another.** Whatever a test changes that outlives it (shared state, files, settings,
   registrations) is restored, including when the test fails part-way.
6. **Everything created is removed, on every exit.** Follow each created thing to its removal along the passing
   path, each failing path, and an interruption. Establish whether removal itself can fail.
7. **The test's own logic is right.** Helpers, loops, comparisons and expected values are correct in themselves:
   an expected value that was computed wrongly, a helper that swallows the failure it should report, a loop
   that never runs.
8. **A failure says what went wrong.** When the test fails, its output identifies the cause without a debugger.

## Reporting

One candidate per cause, not per affected test: a fault in a fixture, stand-in or helper is one row, which
lists the tests it reaches. As the consequence, name the wrong verdict it produces (a pass that should be a
failure, a failure that is not a defect, a verdict that varies, something left behind) and the defect or cost
that follows from it. Faults for which you can name no such consequence share one closing row, one line each.
