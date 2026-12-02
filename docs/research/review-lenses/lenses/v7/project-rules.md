# Lens: the project's own rules

**What correct means.** Every line of the change follows every rule the project has written down for it.

## Author's account

This lens uses the author's account of the change (PR body, linked issue, changelog entry). Read it only where a project rule governs what a PR description or changelog entry must contain.

## Inventory

- Every rule the repository states: in its instruction files for contributors and for agents, in the documents
  those files point to, and in its enforced configuration (linters, formatters, type checkers, CI checks). Read
  them completely; do not search them for keywords.
- For each changed file, the rules that apply to it by its kind, its location and its content.

## Obligations

1. **Each applicable rule is met by each changed file.** Go rule by rule, file by file, tests and scripts
   included. Quote the rule with its location for every violation.
2. **Prescribed forms are used where a prescribed form exists.** When the project names the construct, helper or
   API to use for some job, establish that the change does not do that job another way.
3. **Required accompaniments are present:** whatever the rules say must come with a change of this kind.

Do not report preferences the project has not written down.
