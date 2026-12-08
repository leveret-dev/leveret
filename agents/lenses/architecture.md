# Lens: architecture

**What correct means.** The change implements the applicable design decisions about which component owns a
responsibility, which dependencies are allowed, and how data or state moves between components.

## Design sources

Standing decisions are the ones the repository records at the base revision: design documents, architecture
decision records, module READMEs and agent instruction files. Read them there (`git show <base>:<path>`). The PR
text, the linked issues and the design documents the change adds or alters are evidence of the proposed design,
not standing decisions: rely on a replacement decision only when independent evidence shows that it was accepted
and that it applies to this change. Record a conflict you cannot resolve for a maintainer to decide.

## Inventory

- The responsibilities, dependency edges, and data or state paths the change adds or alters.
- For each, the design decision that governs it (its source and revision, its status and its scope) and the
  code. Follow the changed path through its entry point, its intermediaries, and the responsible component.
- The verdict for each row: `conforming`, `divergence`, `unresolved design conflict`, `no applicable decision`,
  or `unexamined`. When no decision applies, name the design sources you checked.

## Obligations

1. **Responsibilities stay with the documented owner.** Trace where work happens, where state changes, and which
   component controls its lifecycle. Check whether a new path bypasses an owner or duplicates its work.
2. **Dependencies and data flow follow the design.** Trace direct and indirect paths across the affected
   boundaries. Where the code and the design diverge, cite the decision and the changed line that introduces
   the path, and explain the responsibility, invariant or guarantee that is lost, including when observable
   behaviour is unchanged.
3. **Accepted transitions cover the affected paths.** Check the scope and any migration window against what the
   code changes. Report a concrete divergence from the accepted transition as a candidate.

Each candidate cites the decision and the code trace.
