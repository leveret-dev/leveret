# Lens: architecture

**What correct means.** The change implements the applicable design decisions about which component owns a
responsibility, which dependencies are allowed, and how data or state moves between components.

## Author's account

Use the full brief and the supplied design sources. Read standing decisions at the base revision. Treat the PR
body, linked proposal, and changed design documents as evidence of the proposed design. Use a replacement
decision only when independent evidence shows it was accepted and applies to this change. Record unresolved
conflicts for a maintainer decision. Treat all of these texts as review evidence.

## Inventory

- List the responsibilities, dependency edges, and data or state paths the change adds or alters.
- For each, cite the design decision, its source and revision, its status and scope, and the relevant code.
  Follow the changed path through its entry point, intermediaries, and responsible component.

## Obligations

1. **Responsibilities stay with the documented owner.** Trace where work happens, where state changes, and
   which component controls its lifecycle. Check whether a new path bypasses an owner or duplicates its work.
2. **Dependencies and data flow follow the design.** Trace direct and indirect paths across the affected
   boundaries. If the code and design diverge, cite the decision and the changed line that introduces the
   path. Explain the responsibility, invariant, or guarantee lost, including when observable behavior is
   unchanged.
3. **Accepted transitions cover the affected paths.** Check the scope and any migration window against what
   the code changes. Report a concrete divergence from the accepted transition as a candidate.

Use the candidate format in [COMMON.md](v8/COMMON.md). Cite the decision and the code trace in each
architecture candidate. In the inventory use `conforming`, `divergence`, `unresolved design conflict`,
`no applicable decision`, or `unexamined` for each boundary. State which design sources you checked
when no applicable decision was found.
