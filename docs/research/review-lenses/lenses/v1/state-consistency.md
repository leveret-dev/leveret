# Lens: state consistency and data integrity

Hunt for state that can disagree with the truth: caches, derived data, persisted records, config, files.

First list every piece of state the change introduces, reads or writes (in memory, on disk, in a database), who
owns it, and every code path that writes the source it is derived from.

Questions:
1. **Staleness.** For each cache or derived value: list every write to its source, anywhere in the codebase and
   from outside it (another process, another connection, a user editing the file). Does each one invalidate or
   update it? What detects the writes this code does not make itself?
2. **Transactions and rollback.** Can any read or write here run inside a transaction, a batch, or a multi-step
   operation that later fails or rolls back? What state (cache entries, files, counters, side effects) survives
   the rollback and now describes data that never committed?
3. **Atomicity.** For each multi-step change: what does a crash, error or kill between steps leave behind? Is the
   old state removed before the new one is known good? Are files replaced atomically?
4. **Lost or overwritten data.** Can this overwrite, truncate, drop or silently ignore something a user or another
   component wrote? Read-modify-write on a stale read? A migration or default that discards a value?
5. **Order dependence.** Does a result depend on insertion order, iteration order, cache warmth, or which path
   filled the state first? Would the same request give a different answer cold versus warm?
6. **Identity and keys.** Is the key that state is stored under the full identity (all inputs that change the
   value)? Can two different things collide, or one thing appear under two keys?
