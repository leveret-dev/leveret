# Lens: the project's own rules, and what the change carries

**What correct means.** Every line of the change follows every rule the project has written down for it, and the
change leaves behind nothing it does not need: every unit it adds does work the purpose of the change requires,
exists exactly once, and nothing the change made obsolete remains.

## Inventory

- Every rule the repository states: in its instruction files for contributors and for agents, in the documents
  those files point to, and in its enforced configuration (linters, formatters, type checkers, CI checks). Read
  them completely; do not search them for keywords.
- **Rules bind as the base revision states them** (read them with `git show <base>:<path>`). A rule the change
  adds or alters is part of the change under review, not policy: never hold the rest of the change to it, and
  report it when it weakens a protection or asks for something unsafe.
- For each changed file, the rules that apply to it by its kind, its location and its content.
- Every unit the change adds: each function, type, field, parameter, option, constant, branch, file, dependency,
  build or configuration entry, and test helper. Beside each, everything that uses it, found by search, and the
  stated need it serves. Separately, everything that existed before and did the job the change now does, or that
  describes how things were before the change.

## Obligations

1. **Each applicable rule is met by each changed file.** Go rule by rule, file by file, tests and scripts
   included. Quote the rule with its location for every violation. Do not report preferences the project has
   not written down.
2. **Prescribed forms are used where a prescribed form exists.** When the project names the construct, helper or
   API to use for some job, establish that the change does not do that job another way.
3. **Required accompaniments are present:** whatever the rules say must come with a change of this kind.
4. **Everything added is used.** Each unit is reached from an entry point that runs in production, and each value
   written is read. A parameter always given the same value, a branch no input reaches, and a result no caller
   looks at are unused. Production code carries nothing that exists only for tests.
5. **Nothing superseded remains, and each thing exists once.** What the change replaces or makes unreachable is
   gone: the earlier code, its options, its configuration, its tests, and the text that describes it. Compare
   every added unit with the rest of the change and with the existing codebase, and establish whether something
   that does the same job already exists.
6. **Every mechanism is paid for by a need the change states.** For each layer, option, generalisation and
   handled scenario, name the need. Establish whether the scenario can occur where the code runs, and whether a
   smaller construction would serve the same need. Each edit in the diff serves the stated purpose; what does
   not is reported, whether or not it is harmless.

## Reporting

Findings under obligations 4 to 6 are about what the code carries, not about what it does wrong, so reach does
not apply: write `default`. As the consequence, say what the author would remove, merge or shrink, and roughly
how much. When an unused, duplicated or superseded piece also behaves wrongly, or two copies differ in a way that
changes a result, that is a defect: file it as a candidate of its own with a scenario, like any other.
