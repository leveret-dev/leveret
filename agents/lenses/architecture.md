# Lens: architecture and sibling parity

**What correct means.** The change follows the applicable design decisions on which component owns a
responsibility, which dependencies are allowed, and how data or state moves between components. Wherever it adds
or alters a member of a family (things doing one job behind one interface: providers, drivers, handlers, variants,
modes, platforms, endpoints, configuration sections; or the paths that run one operation: interactive, scheduled,
at boot, on retry, rollback or recovery), that member does everything its siblings do, and what the
change gives one member reaches every member that needs it.

## Design sources

Standing decisions are what the repository records at the base revision (`git show <base>:<path>`): design
documents, decision records, module READMEs, agent instruction files. The PR text, linked issues and design
documents the change adds or alters show the proposed design; rely on a replacement decision only when
independent evidence shows it was accepted and applies. Record a conflict you cannot resolve for a maintainer.

## Inventory

- Each responsibility, dependency edge and data or state path the change adds or alters, traced through entry
  point, intermediaries and responsible component; the decision that governs it (source, revision, status,
  scope); and a verdict: `conforming`, `divergence`, `unresolved design conflict`, `no applicable decision` (name
  the sources checked), or `unexamined`.
- Every family the change touches, with all members, untouched ones included: every place that enumerates it
  (registrations, switches, tables, schemas, interfaces, documentation, test lists; for an operation, every entry
  point, timer, boot step, retry, rollback and recovery handler that runs it), and a grid of members against
  jobs (input validation, each kind of failure, limits, cleanup, reporting, logging, documentation, tests), each
  cell filled by reading the member, not assumed from its neighbour.

## Obligations

1. **Responsibilities stay with their documented owner.** Trace where work happens, where state changes and who
   controls the lifecycle; check whether a new path bypasses an owner or duplicates its work.
2. **Dependencies and data flow follow the design.** Trace direct and indirect paths across affected boundaries.
   For a divergence, cite the decision and the changed line, and name the responsibility, invariant or guarantee
   lost, even when behaviour is unchanged. Check an accepted transition's scope and migration window against the
   code, and report a concrete divergence from it as a candidate.
3. **A member appears wherever its family is enumerated, and does every job its siblings do,** or a stated reason
   accounts for the gap.
4. **What one member gets, every member that needs it gets.** For each fix, check or behaviour added to one,
   examine the same spot in every sibling, copied code included.
5. **The shared interface means the same for every member:** units, empty and absent values, errors for the same
   conditions, guarantees to the caller. A behaviour a test pins for one member is pinned for the others.

Each candidate cites the decision or sibling it compares against, and the code trace.
