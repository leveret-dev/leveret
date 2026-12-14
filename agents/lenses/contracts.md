# Lens: contracts with callers and callees

**What correct means.** The changed code meets every contract on both sides of it. Everything inside the
codebase that depends on something the change altered still receives what it relied on, and every language
feature, runtime, library, tool, operating-system facility, protocol and file format the change uses is used
according to its actual contract, on every platform and version the project supports. Defects on the inside
cannot be seen in the diff: the diff shows one side, and the defect is in the other side's expectations.

## Inventory

- For each function, type, data format, constant and default the change alters or replaces, compare before and
  after, property by property. Values and types are only the start: consider the order of results, their
  exactness, whether they are shared or fresh, when work happens, which side effects occur, how errors appear,
  what it costs. List each property that differs, then every consumer of each altered thing, found by searching.
- Every use of something external, in all of the change (tests and scripts included).
- The platforms, runtimes and versions the project supports. Take them from the project's own documentation and
  build or CI configuration, not from the machine you are running on.

## Obligations

1. **No consumer depended on a property that changed.** For each differing property and each consumer, follow
   the property through the consumer to the consumer's own observable output. Do not stop at the first step
   that seems to make the difference irrelevant: work out what the consumer produces from the old and from the
   new behaviour, on inputs chosen to expose that property, and compare the complete outputs.
2. **Each external use matches the authoritative contract, and you read that contract.** Locate the contract
   itself (documentation, type definitions, or the source, in the version the project uses) and read the part
   that covers this use. Recalling what a library, daemon, protocol or remote API does is how a wrong use passes
   review: look up every use on which a verdict depends, starting with the ones you know least and the ones the
   change relies on most. Pay most attention to the edges of the input space and to how the contract says
   failure appears. Beside each verdict write `read` with where you read it, or `from memory` with the reason no
   source could be reached; a "holds" verdict given from memory is marked `assumed`.
3. **The code relies on nothing a contract does not promise.** Separate what is guaranteed from what merely
   happens to be true of the current implementation. What the code emits or accepts conforms to the standard it
   claims to speak.
4. **It holds on every supported platform and version, and under every setting.** For each facility used,
   establish how its semantics differ across the supported platforms and from the oldest to the newest supported
   version; reason from documented behaviour, since "cannot test here" is not "fine". Identify which
   configuration and optional features alter the path through the changed code, and exercise the non-default
   ones.
5. **Assumptions about the environment hold** at install, at upgrade from each earlier state, and at first run:
   what must already exist, and in what order things become available.
6. **Code that does the same job elsewhere agrees.** Find every other place that reads, writes or computes the
   same thing: each was changed to match, or differs on purpose with the reason evident. When two places must
   hold matching values or assumptions, establish what breaks when one changes alone, and whether anything but a
   comment prevents that.
7. **The change does no harm to unrelated code, nor unrelated code to it.** Wherever they share storage,
   resources or global state, establish what each one's ordinary activity does to the other.
