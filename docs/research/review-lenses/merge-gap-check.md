# Merge gap check: do the merged lenses still catch what the absorbed lenses caught alone?

PR #252 cut the lenses from 17 to 12. `cleanup` went into `project-rules`, `internal-interactions` and
`external-contracts` into the new `contracts`, `local-logic` into `failure-paths`, and `sibling-parity` into
`architecture`. That merge carried over every written obligation. It was not checked against what each lens
actually found. This note does that check and records the prompt changes it led to.

## Method

- **Data.** Every finished production run under `/var/lib/leveret/runs/2026/12/` (runs of 9 to 14 December), read
  from each run's `result.json`. Runs before the merge use the old lens names.
- **Solo finding.** A published `major` or `minor` report item whose `lenses` list names one lens only.
- **Unmerged duplicates.** Merging by correlation misses some duplicates. A solo item counts as found by another
  lens as well when an item from another lens in the same run has a title and correlation word overlap (Jaccard)
  of at least 0.45, with a bonus of 0.1 for the same file. These items are listed as `dup` and left out of the
  groups below. Below 0.45, the near matches read as different defects.
- **Groups.** The remaining titles were read and grouped by kind of defect: by hand for the five absorbed lenses,
  and by keyword with a read-through of the rest for the three surviving lenses. Counts for the survivors are
  approximate.
- **Coverage.** For each group, the obligation in the 12-lens set that would lead a reviewer to the defect, or a
  gap. A group counts as covered only when an obligation names that kind of defect, not when it merely allows it.

## Solo findings per lens

| Lens | Solo major/minor | Unmerged duplicates | Grouped |
|---|---:|---:|---:|
| cleanup | 35 | 7 | 28 |
| internal-interactions | 81 | 13 | 68 |
| external-contracts | 85 | 16 | 69 |
| local-logic | 75 | 15 | 60 |
| sibling-parity | 140 | 14 | 126 |
| architecture (survivor) | 82 | 10 | 72 |
| failure-paths (survivor) | 317 | 14 | 303 |
| project-rules (survivor) | 82 | 10 | 72 |
| contracts (new, after the merge) | 7 | 0 | 7 |

Many solo items from the absorbed lenses are ordinary defects that another lens's job covers, such as a boundary
or failure-handling mistake found by `sibling-parity`. The groups say which obligation now owns each kind.

## Absorbed lenses

### cleanup (28) → project-rules

| Group | n | Covered by |
|---|---:|---|
| Comments, guides or help left describing the replaced behaviour | 7 | project-rules 4 (describing text) |
| Text about the changed behaviour that omits a case the change adds | 4 | claims-vs-code 2 and 5 for text in the change; text outside it is an open gap, left as is (below) |
| Leftover options, files, staging or test scaffolding, duplicate work | 4 | project-rules 3, 4 |
| Weak or misdirected tests | 4 | test-honesty, test-soundness |
| Boundary or decision mistakes | 3 | failure-paths 1 |
| Path edge cases (links, ancestor paths, unrelated names matching a pattern) | 3 | **Gap.** See contracts 2 below. |
| Consumers of moved data not updated | 2 | contracts inventory; sharpened below |
| Failure handling | 1 | failure-paths 4 |

### internal-interactions (68) → contracts

| Group | n | Covered by |
|---|---:|---|
| A consumer relying on a changed property (order, timing, location, identity, permissions) | 20 | contracts 1 |
| Consumers that are stored data, not code: saved settings, stored paths and URLs, recovery copies, existing drop-ins | 4 | **Gap.** The inventory said "every consumer, found by search", which reads as code. Sharpened. |
| Failure turned into absence or a wrong status (an unreachable peer shown as idle, a failed query read as empty) | 14 | failure-paths 4; wording sharpened below |
| Upgrade, rollback, older backup restored, version downgrade | 7 | **Gap.** contracts 5 named install, upgrade and first run only. Sharpened. |
| Shared ground: ports, sockets, shared capacity, a writer sharing a directory, an unrelated outage blocking apply | 9 | contracts 7 |
| Sibling or parallel paths treated differently | 3 | architecture 3, 4 |
| Path edge cases | 3 | **Gap**, see contracts 2 |
| Weak tests | 3 | test lenses |
| Logic, external semantics, stale guide | 5 | failure-paths 1, contracts 2, project-rules 4 |

### external-contracts (69) → contracts

| Group | n | Covered by |
|---|---:|---|
| An external tool, daemon, protocol or format used against its real semantics (service managers, package tools, HTTP headers, CSV and JSON details, DNS behaviour, shell options) | 33 | contracts 2, 3 |
| Filesystem path semantics: links, other mounts, pattern characters in a literal path, entries created or swapped during a walk | 7 | **Gap.** contracts 2 said "the edges of the input space" without naming what they are for paths, which every lens found repeatedly. Sharpened; entries swapped during a walk stay with concurrency 1. |
| Failure handling around an external call | 8 | failure-paths 4, 6 |
| Upgrade windows: new code talking to an old component mid-upgrade, a second upgrade after rollback | 5 | **Gap**, as for internal-interactions. Sharpened in contracts 5. |
| Test environment assumptions (optional extensions, executable temporary directories) | 6 | contracts 4 (tests and scripts included), test-soundness |
| Shared ground (ports, locks, a concurrent save) | 4 | contracts 7, concurrency |
| Stored paths, stale prerequisites in docs, UI logic | 6 | contracts inventory, project-rules 4, failure-paths 1 |

### local-logic (60) → failure-paths

| Group | n | Covered by |
|---|---:|---|
| Boundaries, decision points and unexpected input (substring matches, shard counts, validation that a shadowed rule still passes, type surprises) | 25 | failure-paths 1 |
| A failing item picked again on every retry, or one recurring item taking every retry slot | 2 | failure-paths 7, concurrency 5 (everything makes progress) |
| Path edge cases | 8 | **Gap**, see contracts 2 |
| Work lost within an operation (an aborted step dropping earlier cleanup, a later write overwriting an earlier one) | 4 | failure-paths 2 |
| A rewrite that drops a normalisation | 1 | failure-paths 3 |
| Failure handling, rollback data lost to a fallback | 4 | failure-paths 4, 5 |
| Weak tests | 11 | test lenses |
| Upgrade or stored data, shared ground | 5 | contracts 1, 5, 7 |

### sibling-parity (126) → architecture

| Group | n | Covered by |
|---|---:|---|
| A member lacking a check, conversion or enumeration its siblings have (one matcher checks the kind and another does not, one address family skips a conversion, a settings summary or editor omits a member) | 30 | architecture 3, 4 |
| Tests pinning a behaviour for one member only | 18 | architecture 5 |
| The same operation run on another path (boot, rollback, retry, recovery, a draining slot, a synced secondary, one clear action out of several) without the check or handling the main path has | 18 | **Gap.** The family list named providers, modes and endpoints, not the paths that run one operation. Sharpened. |
| A fix to failure handling given to one service and not its siblings | 22 | architecture 4; failure-paths 4 |
| Stored references and path edge cases | 6 | contracts inventory and 2 (sharpened) |
| Stale or incomplete docs | 6 | project-rules 4, claims-vs-code 2 and 5 |
| Ordinary logic or protocol defects | 19 | failure-paths 1, contracts 2 |
| Other weak tests | 7 | test lenses |

## Surviving lenses

### failure-paths (303)

| Group | ≈n | Covered by |
|---|---:|---|
| A failed read, query, stat or lookup taken as empty, absent, matching or allowed (a failed version query read as an older version, a failed label read selecting another catalogue) | 45 | failure-paths 4 in spirit, but the old text named only "absent and malformed data is failure", the reverse direction. **Sharpened** (found already, so a recall aid, not a gap). |
| Success reported without the effect, or failure after it | 45 | failure-paths 6 |
| Unbounded retries, restarts or log output | 35 | failure-paths 7 |
| A failed cleanup, log, progress, audit or status write replacing the real outcome | 35 | failure-paths 9 named failures inside cleanup but not that they must not displace the outcome. **Sharpened** (recall aid, not a gap). |
| Malformed input accepted as data | 35 | failure-paths 4 (moved there from 9) |
| A transient failure handled as permanent (a watcher that ends for good, a pending item dropped) | 6 | **Gap.** Added to failure-paths 4. |
| The only good copy removed before its replacement was checked | 8 | failure-paths 5; state-consistency 3 (old state given up before the new one is secured) |
| Rollback, migration ordering and recorded state | the rest | failure-paths 5, 8, state-consistency |

### architecture (72)

Ownership and bypass (an audit or lock owner bypassed, a lifetime lock not covering a new path) ≈11, covered by
architecture 1 and 2. Two components giving one signal different meanings ≈5, covered by architecture 5 and
contracts 6. State handed between components across restart or rollback ≈15, covered by architecture 2 and
state-consistency. Shared ports and listeners ≈8, covered by contracts 7. The rest are ordinary defects other
lenses own. No gap.

### project-rules (72)

Tests or coverage the project's rules require ≈44, the required PR record (test-first record entries, gate run
evidence) ≈8, a prescribed message catalogue bypassed ≈4: all project-rules 1 and 2. The rest are ordinary
defects other lenses own. No gap.

### contracts (7, after the merge)

Too few to group; each falls under failure-paths 6, contracts 5, or the test lenses.

## Changes made

| Prompt | Change | Closes |
|---|---|---|
| `contracts` inventory | Consumers include stored data, saved settings, backups and links that name the altered thing. | Stored-consumer gap (~11 findings across four lenses) |
| `contracts` 2 | The input-space edges to check for paths: links, other mounts, pattern characters. | Path edge gap (~29 findings across five lenses) |
| `contracts` 5 | Adds old and new versions running side by side, downgrade or rollback, and restoring an older backup, to install, first run and upgrade. | Upgrade and rollback gap (~14 findings) |
| `architecture` intro and inventory | The family list includes the paths that carry out one operation (interactive, scheduled, at boot, on retry, rollback or recovery), and the inventory enumerates them. | Parallel-path parity gap (~18 findings) |
| `failure-paths` 4 | A failed read, query or check never passes for an empty, absent, matching or permitting result, or a silent default; absent or malformed data is failure (moved from 9); transient is not permanent, nor the reverse. | Failure-as-absence and transient groups (~50 findings) |
| `failure-paths` 9 | A failed cleanup, log or status write never replaces the outcome of the work it follows, and is reported beside it when the caller must know; a step that makes the effect durable is part of the work. | Displaced outcome (~35) |

Considered and left out: a project-rules clause asking text about the change to cover every case it adds. Its
evidence is four findings, `claims-vs-code` covers the text inside the change, and project-rules reports
obligations 3 to 5 as what to remove, which does not fit a missing sentence. Clauses for the last good copy and for
retry starvation were also dropped: `state-consistency` 3 and `concurrency` 5 already name them.

Prompt sizes: `architecture` 3031 to 3241 bytes, `contracts` 3158 to 3418, `failure-paths` 2242 to 2632,
`project-rules` unchanged at 2987.

## Limits

- Six days of runs, dominated by a few projects; a group with fewer than five findings is weak evidence.
- The duplicate threshold is a heuristic. A lower one (0.25) marks about half of the absorbed lenses' items as
  shared. Each gap group draws from several lenses and runs, so no gap rests on one lens's unmerged duplicates.
- Whether the sharpened wording raises recall is not measured here: no replay or benchmark was run.
