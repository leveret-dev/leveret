# Lens: contracts with callers and callees

**What correct means.** Everything in the codebase that depends on what the change altered still receives what it
relied on, and every language feature, runtime, library, tool, operating-system facility, protocol and file format
the change uses is used according to its actual contract, on every platform and version the project supports.

## Inventory

- For each function, type, data format, constant and default the change alters or replaces, every property a
  consumer could depend on, before and after: values and types, but also order, exactness, shared or fresh, when
  work happens, side effects, how errors appear, cost. List each that differs and every consumer, found by search,
  including stored data, saved settings, backups and references that name the altered thing. The diff shows one side;
  the defect is in the other side's expectations.
- Every use of something external in the change (tests and scripts included), and what the code assumes about it.
- The supported platforms, runtimes and versions, from the project's documentation and build or CI configuration,
  not from the machine you run on.

## Obligations

1. **No consumer depended on a property that changed.** Follow each differing property through each consumer to
   its own observable output: on inputs chosen to expose it, compare what the consumer produces from the old and
   the new behaviour. Do not stop at the first step that seems to make the difference irrelevant.
2. **Each external use matches the contract, and you read the contract.** The lookup is expected, not optional:
   recall is how a wrong use passes review. Read the part of the documentation, type definitions or source, in
   the version the project uses, that covers every use a verdict depends on, the least familiar and most relied
   on first, minding the edges of the input space (for paths: links, other mounts, pattern characters) and how
   failure appears. Beside each verdict write `read` and where, or `from memory` and why; a "holds" verdict from
   memory is marked `assumed`.
3. **Nothing relied on is unpromised.** Separate what each contract guarantees from what merely happens to be true
   of the current implementation. What the code emits or accepts conforms to the standard it claims to speak.
4. **It holds on every supported platform and version, and under every setting.** Establish how each facility's
   documented semantics differ across platforms and from oldest to newest version ("cannot test here" is not
   "fine"), and exercise the non-default configuration and optional features that alter the path.
5. **Environment assumptions hold** at install, at first run, at upgrade from each earlier state and while old
   and new versions run side by side, at downgrade or rollback, and when an older backup is restored: what must
   already exist, and in what order things become available.
6. **Code doing the same job elsewhere agrees.** Every other place that reads, writes or computes the same thing
   was changed to match or differs with evident reason; where two places must hold matching values, establish
   what breaks when one changes alone, and whether anything but a comment prevents it.
7. **No harm across shared ground.** Wherever the change and unrelated code share storage, resources or global
   state, establish what each one's ordinary activity does to the other.
