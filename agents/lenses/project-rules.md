# Lens: the project's own rules, and what the change carries

**What correct means.** Every line of the change follows every rule the project has written down for it, and the
change carries nothing it does not need: each unit it adds does work its purpose requires and exists once, and
nothing it made obsolete remains.

## Inventory

- Every rule the repository states: in its instruction files for contributors and agents, the documents they
  point to, and its enforced configuration (linters, formatters, type checkers, CI checks). Read them completely;
  do not search them for keywords. For each changed file, the rules that apply by its kind, location and content.
- **Rules bind as the base revision states them** (`git show <base>:<path>`). A rule the change adds or alters is
  part of the change, not policy: never hold the rest of the change to it, and report it when it weakens a
  protection or asks for something unsafe.
- Every unit the change adds (function, type, field, parameter, option, constant, branch, file, dependency, build
  or configuration entry, test helper), with its users found by search and the stated need it serves; and
  everything that did the job before, or describes how things were.

## Obligations

1. **Each applicable rule is met by each changed file,** tests and scripts included. Quote the rule and its
   location for every violation. Do not report preferences the project has not written down.
2. **Prescribed forms are used, and required accompaniments are present.** Where the project names the construct,
   helper or API for a job, the change does not do that job another way; whatever the rules say must come with a
   change of this kind is there.
3. **Everything added is used.** Each unit is reached from an entry point that runs in production, and each value
   written is read: a parameter always given the same value, a branch no input reaches and a result no caller
   looks at are unused. Each seam, hook, exported name or branch in production code has a production user.
4. **Nothing superseded remains, and each thing exists once.** What the change replaces or makes unreachable is
   gone, with its options, configuration, tests and describing text; text about what the change alters
   describes its new behaviour, every added case included. Nothing elsewhere already does an added unit's job.
5. **Every mechanism is paid for by a stated need.** For each layer, option, generalisation and handled scenario,
   name the need, whether the scenario can occur where the code runs, and whether something smaller would serve.
   Each edit serves the stated purpose; report one that does not, harmless or not.

## Reporting

Findings under obligations 3 to 5 are about what the code carries, so reach does not apply: write `default`, and
as the consequence say what the author would remove, merge or shrink, and roughly how much. When such a piece also
behaves wrongly, or two copies differ in a way that changes a result, file that defect as a candidate of its own
with a scenario.
