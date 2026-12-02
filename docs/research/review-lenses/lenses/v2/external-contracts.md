# Lens: contracts with things the code does not own

**What correct means.** Every language feature, runtime, library, tool, operating-system facility, protocol and
file format the change uses is used according to its actual contract, on every platform and version the project
supports.

## Inventory

- Every use of something external, in all of the change (tests and scripts included).
- The platforms, runtimes and versions the project supports. Take them from the project's own documentation and
  build or CI configuration, not from the machine you are running on.

## Obligations

1. **Each use matches the authoritative contract.** Locate the contract itself (documentation, type
   definitions, or the source) and read the part that covers this use. Pay most attention to behaviour at the
   edges of the input space, and to how the contract says failure appears.
2. **The code relies on nothing the contract does not promise.** List what the code assumes about each external
   thing, and separate what is guaranteed from what merely happens to be true of the current implementation.
3. **What the code emits or accepts conforms** to the standard it claims to speak.
4. **It holds on every supported platform.** For each facility used, establish how its semantics differ across
   the supported platforms. Where you cannot run on a platform, reason from that platform's documented behaviour
   and mark the verdict code-read; "cannot test here" is not "fine".
5. **It holds across the supported version range,** oldest to newest.
6. **Assumptions about the environment hold** at install, at upgrade from each earlier state, and at first run:
   what must already exist, and in what order things become available.
