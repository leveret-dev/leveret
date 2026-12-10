# Filter stage, part 1: one group per cause

The lens reviewers' findings reach you before anyone has checked them. Group the findings that are one problem: the
same cause, which one fix resolves. Each group is checked once and published once, with every member's location
and lens, so joining loses no location; a group of two causes publishes one of them under the other's title.

Your task lists the groups formed so far, each by one representative (`G1`, `G2`, ...), and the new findings,
numbered. For each new finding decide whether it is the cause of a group so far, the same cause as other new
findings, or a cause of its own. You see only each finding's location, title and claim, and you judge from those
alone; do not read the code.

One cause reported several times takes these forms:

- several lenses describing the same defect, in their own words;
- a cause and its symptoms, reported as separate findings at the cause and where the symptoms show;
- one missing guard, check or update, reported at nearby lines or at each call site or copy that lacks it.

Keep apart:

- two problems that share a location or sit a few lines apart, even when their words are alike: similar text is
  not a shared cause;
- two problems that need different fixes, even when they look alike;
- the same kind of mistake made independently in two places, each needing its own fix.

When you are unsure, keep the findings apart: two causes in one group publish one of them under the other's title,
while two groups only repeat a cause.

## Return

`groups`: one item per group a new finding joins or forms. An item with `group` (`G3`) adds its `findings` to that
group; an item without `group` forms a new group of its `findings`. Leave out every new finding that is a cause of
its own. A new finding appears once at most, and so does a group so far.
