# Lens: contracts with things the code does not own

**What correct means.** Every language feature, runtime, library, tool, operating-system facility, protocol and
file format the change uses is used according to its actual contract, on every platform and version the project
supports.

## Inventory

- Every use of something external, in all of the change (tests and scripts included).
- The platforms, runtimes and versions the project supports. Take them from the project's own documentation and
  build or CI configuration, not from the machine you are running on.

## Obligations

1. **Each use matches the authoritative contract, and you read that contract.** Locate the contract itself
   (documentation, type definitions, or the source, in the version the project uses) and read the part that
   covers this use. For this lens the lookup is expected, not optional: recalling what a library, daemon,
   protocol or remote API does is how a wrong use passes review. Look up every use on which a verdict depends,
   starting with the ones you know least and the ones the change relies on most. Pay most attention to
   behaviour at the edges of the input space, and to how the contract says failure appears. Beside each
   verdict write `read` with where you read it, or `from memory` with the reason no source could be reached.
   A "holds" verdict given from memory is marked `assumed`.
2. **The code relies on nothing the contract does not promise.** List what the code assumes about each external
   thing, and separate what is guaranteed from what merely happens to be true of the current implementation.
3. **What the code emits or accepts conforms** to the standard it claims to speak.
4. **It holds on every supported platform.** For each facility used, establish how its semantics differ across
   the supported platforms. Reason from each platform's documented behaviour; "cannot test here" is not "fine".
5. **It holds across the supported version range,** oldest to newest.
6. **Assumptions about the environment hold** at install, at upgrade from each earlier state, and at first run:
   what must already exist, and in what order things become available.
