# Lens: architecture and sibling parity

**What correct means.** The change implements the applicable design decisions about which component owns a
responsibility, which dependencies are allowed, and how data or state moves between components. A family is a set
of things that do the same job behind one interface: providers, drivers, handlers, variants, modes, platforms,
endpoints, configuration sections. Wherever the change adds or alters a member of a family, that member does
everything its siblings do, and whatever the change gives one member reaches every member that needs it.

## Design sources

Standing decisions are the ones the repository records at the base revision: design documents, architecture
decision records, module READMEs and agent instruction files. Read them there (`git show <base>:<path>`). The PR
text, the linked issues and the design documents the change adds or alters are evidence of the proposed design,
not standing decisions: rely on a replacement decision only when independent evidence shows that it was accepted
and that it applies to this change. Record a conflict you cannot resolve for a maintainer to decide.

## Inventory

- The responsibilities, dependency edges, and data or state paths the change adds or alters. For each, the
  design decision that governs it (its source and revision, its status and its scope) and the code, followed
  through its entry point, its intermediaries, and the responsible component. The verdict for each row:
  `conforming`, `divergence`, `unresolved design conflict`, `no applicable decision`, or `unexamined`. When no
  decision applies, name the design sources you checked.
- Every family the change touches, with all its members, including the members the change does not touch: every
  place that enumerates the family (registrations, switches, tables, schemas, user interfaces, documentation,
  test lists), and a grid of members against the jobs members do (validating input, handling each kind of
  failure, enforcing limits, cleaning up, reporting, logging, being documented, being tested). Fill every cell by
  reading the member, not by assuming it resembles its neighbour.

## Obligations

1. **Responsibilities stay with the documented owner.** Trace where work happens, where state changes, and which
   component controls its lifecycle. Check whether a new path bypasses an owner or duplicates its work.
2. **Dependencies and data flow follow the design, and accepted transitions cover the affected paths.** Trace
   direct and indirect paths across the affected boundaries. Where the code and the design diverge, cite the
   decision and the changed line that introduces the path, and explain the responsibility, invariant or
   guarantee that is lost, including when observable behaviour is unchanged. Check the scope and any migration
   window of an accepted transition against what the code changes.
3. **A member appears in every place that enumerates its family, and does every job its siblings do.** For every
   cell where one member lacks what the others have, establish whether a stated reason accounts for the
   difference.
4. **What the change gives one member, every member that needs it gets.** For each fix, check or behaviour the
   change adds to one member, examine the same spot in every sibling, including code that was copied rather than
   shared.
5. **The shared interface means the same for every member:** the same units, the same meaning of empty and absent
   values, the same errors for the same conditions, the same guarantees to the caller. A behaviour pinned by a
   test for one member is pinned for the others that have it.

Each candidate cites the decision or the sibling it compares against, and the code trace.
