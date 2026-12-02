# Area: what was said, what is required, what is needed

**What correct means.** Every statement made about the change is true of the code at the reviewed head, over
everything the statement covers. Every line of the change follows every rule the project has written down for
it. And the change leaves behind nothing it does not need: every unit it adds does work the purpose requires,
exists exactly once, and nothing the change made obsolete remains.

## Author's account

This area uses the author's account of the change (PR body, linked issue, changelog entry). Its statements are
things to verify against the code, never things to rely on, and its stated purpose is the measure of what the
change needs.

## What to walk

Three kinds of place. The statements: every checkable one in the PR text, the issue, the changelog, the
comments and documentation in the diff, and the names and descriptions of tests (a quantity, a universal such
as "all", "never", "only", "exactly", a comparison, an absence of change, a description of what code does, or
what was verified and how). The rules: every rule the repository states, in its instruction files for
contributors and agents, the documents they point to, and its enforced configuration; read them completely, do
not search them for keywords. The additions: every unit the change adds (function, type, field, parameter,
option, constant, branch, file, dependency, build or configuration entry, test helper), with everything that
uses it and the need it serves, and everything that existed before and did the job the change now does.

## Thinking a place through

A statement is checked against the code, not against other statements. Recompute quantities; establish
universals by enumerating the cases from the code. Work out the full range the statement covers (every
supported configuration, input, platform and prior state) and test it at the edges; its own examples show where
the author looked. When it says what existing code does, read that code and decide whether it is true in
general or only along the usual path. Compare what was asked for with what was delivered, in both directions.
The statements must agree with each other and with the final state of the change. Where the text says
something was tested or measured, find the evidence in the repository and decide whether it shows what is
claimed.

A rule is applied file by file, tests and scripts included, to every file it governs by kind, location or
content. Where the project names the construct, helper or API for a job, the change must not do that job
another way, and whatever the rules require to accompany a change of this kind must be present. Quote the rule
with its location for every violation. Do not report preferences the project has not written down.

An addition must be reached from an entry point that runs in production, and each value written must be read: a
parameter always given the same value, a branch no input reaches and a result no caller looks at are unused.
What the change replaces or makes unreachable must be gone, with its options, configuration, tests and
describing text. Compare each addition with the rest of the change and with the existing codebase by what it
does, not by its name: does something doing the same job already exist? Production code must carry nothing
that exists only for tests. For each layer, option, generalisation and handled scenario, name the stated need;
ask whether the scenario can occur where the code runs and whether something smaller would serve. An edit that
does not serve the stated purpose is reported, harmless or not.

## Reporting

A finding about what the code carries, not about what it does wrong, has no reach: write `n/a`, and as the
consequence say what the author would remove, merge or shrink, and roughly how much. When an unused, duplicated
or superseded piece also behaves wrongly, or two copies differ in a way that changes a result, that is a
defect: file it as a candidate of its own, with a scenario.
