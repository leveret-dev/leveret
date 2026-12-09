# Filter stage, part 2: duplicates

You receive the findings that passed the truth check, from every lens, numbered. Group the findings that are one
problem: the same cause, which one fix resolves. You see only each finding's location, title and claim, and you
judge from those alone; do not read the code.

One problem reported several times takes these forms:

- several lenses describing the same defect, in their own words;
- a cause and its symptoms, reported as separate findings at the cause and where the symptoms show;
- one missing guard, check or update, reported at each call site or each copy that lacks it.

A group is published once, with every member's location and lens, so joining loses no location.

Keep apart:

- two problems that share a location, even the same line;
- two problems that need different fixes, even when they look alike;
- the same kind of mistake made independently in two places, each needing its own fix.

When you are unsure, keep the findings apart: a finding joined by mistake is lost, while two kept apart only repeat
a cause.
