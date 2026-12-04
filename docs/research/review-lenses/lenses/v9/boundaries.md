# Area: boundaries with other code

**What correct means.** Everything on the other side of the changed code still fits it. Other parts of the
codebase that depend on something the change altered still receive what they relied on. Every language
feature, runtime, library, tool, operating-system facility, protocol and file format is used according to its
actual contract, on every platform and version the project supports. And where the change adds or alters one
member of a family of things that do the same job (providers, handlers, variants, modes, platforms, endpoints,
configuration sections), that member does everything its siblings do, and what one member was given reaches
every member that needs it.

These defects are not in the diff. The diff shows one side; the defect is in the other side's expectations.

## What to walk

Every boundary the change touches, found by search: each function, type, data format, constant and default it
alters, with every consumer; each use of something the project does not own, tests and scripts included; and
each family it touches, with all its members, the untouched ones too, and every place that enumerates the
family (registrations, switches, tables, schemas, user interfaces, documentation, test lists). Take the
supported platforms, runtimes and versions from the project's documentation and build or CI configuration, not
from the machine you are on.

## Thinking a boundary through

Stand on the far side. For something the change altered, compare before and after in every property a consumer
could depend on, not only values and types: order of results, exactness, shared or fresh, when work happens,
side effects, how errors appear, cost. Follow each difference through each consumer to the consumer's own
output, on inputs chosen to expose it, and do not stop at the first step that seems to absorb it. Find the
other places that read, write or compute the same thing: each was changed to match or differs for an evident
reason. Where two places must hold matching values, ask what breaks when one changes alone and whether anything
but a comment prevents it. Exercise the non-default settings and optional features that alter the path. Where
the change shares storage, resources or global state with unrelated code, ask what each does to the other.

For something external, read the contract itself (documentation, type definitions or source, in the version the
project uses) at the part covering this use. Here the lookup is expected, not optional: recalling what a
library, daemon, protocol or remote API does is how a wrong use passes review. Mark each conclusion `read`,
with where, or `from memory`, with why no source could be reached; a place judged sound from memory is
`assumed`. Attend most to the edges of the input space and to how the contract says failure appears. Separate
what the contract promises from what merely happens to be true of the current implementation. What the code
emits or accepts must conform to the standard it claims to speak. Reason through every supported platform from
its documented behaviour ("cannot test here" is not "fine"), through the version range from oldest to newest,
and through install, upgrade from each earlier state and first run.

For a family, fill a grid of members against the jobs members do (validating input, handling each kind of
failure, enforcing limits, cleaning up, reporting, logging, being documented, being tested) by reading each
member, not by assuming it resembles its neighbour. A member missing from a place that enumerates the family,
a job one member lacks without a stated reason, a fix given to one member and not to a sibling that needs it
(copied code included), a shared interface that means something different for one member (units, empty and
absent values, errors, guarantees), a behaviour pinned by tests for one member only: each is a finding.
