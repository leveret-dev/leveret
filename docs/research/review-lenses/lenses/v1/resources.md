# Lens: resource bounds and lifetime

Hunt for anything that grows, is held, or is limited: memory, file handles, processes, connections, disk, buffers.

First list every resource the change acquires or retains, and every limit, cap, size, count, timeout and unit the
code or the spec states.

Questions:
1. **Recompute every stated number.** For each limit or size claim (in code, comments, spec, PR body): redo the
   arithmetic for the smallest, typical and LARGEST supported configuration (largest item size, largest count,
   every supported model, platform or setting). Does the bound hold in the unit that matters (bytes, not entries;
   total, not per-item)? Does the claimed figure match?
2. **What the bound counts.** Is the cap on the thing that actually costs (bytes, time, handles), or on a proxy
   (count) whose cost per unit varies?
3. **At the bound.** What happens exactly at, just over, and far over the limit? Does eviction or rejection keep
   what the current operation needs? Can one oversized request bypass it?
4. **Release.** For each resource: where is it released on success, on every error path, on cancellation, and on
   close/shutdown of its owner? Does anything keep it reachable after the owner is closed (maps, caches, closures,
   weak references that depend on an object nobody drops)?
5. **Growth without limit.** Any collection, log, queue, file or counter that only grows? Per-request or per-key
   state never removed?
6. **Overflow and precision.** Narrowing conversions, integer overflow, fixed buffers, floating-point width
   changes: what input breaks them?
7. **Cleanup in tests and tools.** Temp files, child processes, open handles left behind; cleanup that fails on
   other platforms because something is still open.
