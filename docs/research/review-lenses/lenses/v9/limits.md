# Area: overlap, limits and hostile parties

**What correct means.** However the activities that can overlap do overlap, the outcome is what some
one-at-a-time ordering would produce, and nothing waits without bound. Everything the code acquires or keeps is
limited by a bound that reflects its real cost and is given back on every way out. No party gains what the
system did not intend to give: not information, not influence over behaviour, not the ability to consume or
deny resources.

## What to walk

Every shared or limited thing the change touches, and every point where the outside world gets in. Find them
from the code: state that more than one activity reads or writes; everything acquired or kept (memory, storage,
handles, processes, time), with its owner, its bound and what ends it; every point where data arrives that the
author does not control, including data stored earlier, produced by another component or supplied by the
environment; every point where data is interpreted (becomes part of a command, a query, a path, markup, a
pattern or a decision); every action not everyone may perform; and every quantitative statement about cost or
limits in code, comments, tests or documentation.

Beside the list, establish who can act while this code runs or between two of its steps: other work in the same
process (the same function entered again included), other processes sharing any storage or resource, the
platform on its own schedule, a person acting during an operation, a second instance of the program, and a
party acting against the system.

## Thinking a place through

At each place, put every one of those actors next to it and ask what they can do. Between an observation and
the action that relies on it, what can intervene? Across every point where control can leave, what did the code
learn before that it uses after? Whatever keeps actors apart must cover every reader and writer and have a
defined result when its holder fails. An unrelated actor doing its ordinary work must not disturb this code's
state, signals or assumptions. Starting, stopping, closing and reconfiguring can overlap each other and normal
use. Anything that waits needs a bound, and you should know who is stalled meanwhile. A test of concurrent
behaviour must force the overlap, not hope for it.

Ask what the place costs and what ends the cost. A stated number must hold over the whole range the
configuration, the data and the platform admit, not the range of the author's examples: recompute it at the
real extremes. A limit must be expressed in the unit that actually costs, and must count every instance that
can exist at once. Work out what happens just below the limit, at it and beyond it, to the operation in
progress and the ones that follow, and whether anything gets past. Release must happen on success, on each kind
of failure, on cancellation and at the end of the owner's life, when the owner is done and not whenever the
runtime notices. Look for anything only ever added to, and for values that do not survive a narrower
representation.

Then take the side of someone acting against the system, and name the party, what they control and what they
gain. Data from outside must never change the meaning of what interprets it. A restricted action must be
authorised where it executes, against the state at that moment. Follow secrets and private content to
everything that outlives the operation or that others can read. Nothing found in the environment is to be
trusted for being where it was expected: who else could have put it there? What one party can make the system
spend must be bounded for that party, not shared with everyone. For each parser or decoder, list what it
assumes about its input (size, structure, type, encoding, uniqueness, termination) and break each assumption in
turn. A check that cannot complete must deny.
