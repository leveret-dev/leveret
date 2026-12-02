# Lens: interactions inside the codebase

**What correct means.** Every other part of the codebase that depends on something this change altered still
receives what it relied on. These defects cannot be seen in the diff: the diff shows one side, and the defect is
in the other side's expectations.

## Inventory

For each function, type, data format, constant and default the change alters or replaces, compare before and
after, property by property. Values and types are only the start. Consider every property a consumer could
depend on: the order of results, their exactness, whether they are shared or fresh, when work happens, which
side effects occur, how errors appear, what it costs. List each property that differs. Then list every consumer
of each altered thing, found by searching.

## Obligations

1. **No consumer depended on a property that changed.** For each differing property and each consumer, follow
   the property through the consumer to the consumer's own observable output. Do not stop at the first step
   that seems to make the difference irrelevant: work out what the consumer produces from the old and from the new
   behaviour, on inputs chosen to expose that property, and compare the complete outputs.
2. **Code that does the same job elsewhere was treated consistently.** Find every other place that reads, writes
   or computes the same thing. Each was either changed to match, or is different on purpose with the reason
   evident.
3. **Facts that must agree are forced to agree.** When two places must hold matching values or assumptions,
   establish what breaks when one changes alone, and whether anything but a comment prevents that.
4. **Other settings and features do not change the picture.** Identify which configuration and which optional
   features alter the path through the changed code, and exercise the non-default ones.
5. **The change does no harm to unrelated code, nor unrelated code to it.** Wherever they share storage,
   resources or global state, establish what each one's ordinary activity does to the other.
