# Lens: state consistency and data integrity

**What correct means.** Whenever a fact is held in more than one place (a copy, a cache, a derived value, an
index, a persisted record, a summary), every holder agrees with the source at every moment something can observe
it. And no data that an operation accepted is lost or silently altered.

## Inventory

Every place where the change stores, copies, caches, derives or persists something. For each one:
- its source of truth;
- every way that source can change. Enumerate all of them, wherever they live: this code, other code in the
  repository, other processes or users of the same storage, people and tools acting on it directly, and every
  way a change that already happened can be undone;
- how the holder learns of each of those changes.

## Obligations

1. **Every change to the source reaches the holder before the next observation.** For each way the source
   changes, name the exact mechanism that updates or discards the held copy. Then examine the mechanism itself:
   does it react to exactly the changes that matter? One that misses a change leaves the copy wrong. One that
   also reacts to things that do not matter throws away a valid copy, which defeats the reason for holding it.
2. **Undone changes are undone everywhere.** Find every way a change the holder has already seen can be reverted
   or abandoned afterwards, by an enclosing operation that fails, a restore, a retry. The holder must not keep
   describing something that, in the end, never happened.
3. **Every intermediate state is acceptable.** For a change made in several steps, treat each prefix of the steps
   as a state someone can observe, or be left in after an interruption. Establish what each such state means to
   a reader, and whether the old state is given up before the new one is secured.
4. **Nothing accepted is lost.** For everything the change overwrites, replaces, truncates, defaults or ignores:
   who else could have written it, and could they have done so since this code last read it?
5. **Results do not depend on history.** The same request against the same source state must give the same
   result whatever happened earlier: which path populated the holder, in what order, how completely. Show it by
   running the same request after two different histories and comparing the complete results, including the
   order of their elements.
6. **Identity is complete.** Whatever a held value is filed under must capture everything the value depends on,
   so that two different values can never share a slot and one value never lives in two.
