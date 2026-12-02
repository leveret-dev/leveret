# Lens: concurrency and timing

Hunt for interleavings: threads, async tasks, processes, connections, signals, and re-entrancy.

First list every actor that can touch what this change touches at the same time: other async tasks in the same
process, other processes or connections on the same files or database, timers, signal handlers, a second instance
of the same program, and the user acting mid-operation.

Questions:
1. **Check then act.** For each check followed by an action (exists then open, read then write, compare then set):
   what changes in between, and what happens then?
2. **Await and yield points.** For each await, callback or blocking call: what shared state was read before it and
   used after it? Can another task change it meanwhile? Can the same function re-enter?
3. **Locks.** Which lock guards each shared state? Is every reader and writer under it? Lock order, and what
   happens when the holder dies?
4. **Cross-process effects.** What does another process or connection doing ordinary work (not even touching this
   feature) do to this code's state, signals or version counters? Does it defeat or corrupt it?
5. **Blocking and starvation.** Does anything block an event loop, a UI thread or a single-threaded server: sync
   I/O, a long loop, a wait without timeout? Can one slow or silent peer stall the rest?
6. **Lifecycle races.** Start during stop, close during use, a callback arriving after teardown, double start.
7. **Tests.** Do the tests force the interleaving they claim to test, or pass by luck of timing?
