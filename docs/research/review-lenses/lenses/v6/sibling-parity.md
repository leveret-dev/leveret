# Lens: sibling parity

**What correct means.** A family is a set of things that do the same job behind one interface: providers,
drivers, handlers, variants, modes, platforms, endpoints, configuration sections. Wherever the change adds or
alters a member of a family, that member does everything its siblings do, and whatever the change gives one
member reaches every member that needs it.

## Inventory

Every family the change touches, with all its members, including the members the change does not touch. Build
two things from the code:
- every place that enumerates the family: registrations, switches, tables, schemas, user interfaces,
  documentation, test lists;
- a grid of members against the jobs members do: validating input, handling each kind of failure, enforcing
  limits, cleaning up, reporting, logging, being documented, being tested.
Fill every cell by reading the member, not by assuming it resembles its neighbour.

## Obligations

1. **A member appears in every place that enumerates its family.**
2. **Each member does every job its siblings do.** For every cell where one member lacks what the others have,
   establish whether a stated reason accounts for the difference.
3. **What the change gives one member, every member that needs it gets.** For each fix, check or behaviour the
   change adds to one member, examine the same spot in every sibling, including code that was copied rather
   than shared.
4. **The shared interface means the same for every member:** the same units, the same meaning of empty and
   absent values, the same errors for the same conditions, the same guarantees to the caller.
5. **Members are tested alike.** A behaviour pinned for one member is pinned for the others that have it.
