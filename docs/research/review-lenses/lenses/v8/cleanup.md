# Lens: cleanup

**What correct means.** The change leaves behind nothing it does not need: every unit it adds does work that
the purpose of the change requires, exists exactly once, and nothing the change made obsolete remains.

## Author's account

This lens uses the author's account of the change (PR body, linked issue, changelog entry). Read it for the stated purpose of the change only, so that you can tell what the change needs from what it merely carries.

## Inventory

Every unit the change adds: each function, type, field, parameter, option, constant, branch, file, dependency,
build or configuration entry, and test helper. Beside each, everything that uses it, found by search, and the
stated need it serves. Separately, everything that existed before and did the job the change now does, or that
describes how things were before the change.

## Obligations

1. **Everything added is used.** Each unit is reached from an entry point that runs in production, and each
   value written is read. A parameter always given the same value, a branch no input reaches, and a result no
   caller looks at are unused.
2. **Nothing superseded remains.** What the change replaces or makes unreachable is gone: the earlier code, its
   options, its configuration, its tests, and the text that describes it.
3. **Each thing exists once.** Compare every added unit with the rest of the change and with the existing
   codebase, and establish whether something that does the same job already exists.
4. **Production code carries nothing that exists only for tests.** Each seam, hook, exported name or branch in
   production code has a production user.
5. **Every mechanism is paid for by a need the change states.** For each layer, option, generalisation and
   handled scenario, name the need. Establish whether the scenario can occur where the code runs, and whether a
   smaller construction would serve the same need.
6. **The diff holds only the change.** Each edit serves the stated purpose; what does not is reported, whether
   or not it is harmless.

## Reporting

These findings are about what the code carries, not about what it does wrong, so reach does not apply: write
`n/a`. As the consequence, say what the author would remove, merge or shrink, and roughly how much. When an
unused, duplicated or superseded piece also behaves wrongly, or two copies differ in a way that changes a
result, that is a defect: file it as a candidate of its own with a scenario, like any other.
