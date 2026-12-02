# Lens: concurrency and timing

**What correct means.** For every way the activities that can overlap do overlap, the outcome equals what some
one-at-a-time ordering of them would produce, and nothing waits without bound.

## Inventory

Every actor that can run while this code runs, or between two of its steps. Include actors that have nothing to
do with the feature. Enumerate by kind and look for each kind in the code: other work in the same process
(including the same function entered again); other processes that share any storage or resource this code
touches; the platform acting on its own schedule; a person acting while an operation is in progress; a second
instance of this same program. For each thing they share with this code: who reads it and who writes it.

## Obligations

1. **Nothing changes between an observation and the action that relies on it**, or the change is tolerated. List
   every such pair in the change (something is read, tested or looked up, and a later step depends on it still
   being true) and establish what can intervene.
2. **State assumed across a point where control can leave is still valid afterwards.** At every point where this
   code can be suspended or can hand control elsewhere, identify what it learned before and uses after.
3. **Protection is complete.** Whatever mechanism keeps actors apart must cover every reader and every writer,
   and must have a defined result when the actor holding it fails.
4. **Bystanders do no harm.** Take each actor doing its ordinary, unrelated work and establish what that work
   does to this code's state, to the signals it relies on, and to the assumptions it makes. Run the bystander
   and observe; do not reason about it.
5. **Everything makes progress.** Anything that waits has a bound, and you know who else is stalled while it
   waits.
6. **Lifecycle transitions can overlap.** Starting, stopping, closing and reconfiguring, each against each other
   and against normal use.
7. **Tests force the overlap they claim to test.** A test of concurrent behaviour must make the interleaving
   happen every time, not hope for it.
