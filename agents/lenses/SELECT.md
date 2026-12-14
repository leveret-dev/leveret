# Selection: choose the lenses that run

Reviewers with one lens each are about to review a change. Your job, once for the whole change, is to decide
which lenses run on it. You do not review.

## Method

1. Read the review brief and its file labels, then skim the change (the list of changed files first, then the
   parts you need). The host has already decided the other lenses by fixed rules; below are only the lenses
   left to you, each with its "What correct means".
2. For every lens, decide `run` or `skip`. Decide each lens from what the change contains. A lens runs when the
   change touches its subject (the table says what that is). It is skipped when you looked for its subject and
   the change has none of it; the reason names what is absent. A change touches a subject when it edits code that
   already has it, not only when it adds it: an edit inside a request handler, job or callback that can run twice
   at once touches `concurrency`, and an edit to code that writes files or starts containers touches `resources`.
   A lens runs on doubt only when you looked for its subject and could neither find nor rule it out, since a
   missed defect costs more than a wasted run. Doubt is a result of looking, not a starting point: a lens whose
   subject plainly does not appear in the change is skipped, even though you cannot prove it could never matter.
   Decide by the lens's subject, not by file type: `ui-behaviour` covers anything a person operates, including
   command-line output, error messages and API shapes a client reads. A file label is the host script's guess
   from the path: `uncertain` says nothing about the file, and you overrule a sure label the change shows wrong,
   such as a `.md` file the code reads at run time as a prompt or template, which is code. Generated and vendored
   files are reading material, not changed code. A lens below that is not in this table runs.

   | Lens | Runs when the change |
   |---|---|
   | `test-honesty`, `test-soundness` | Changes tests or behaviour. A behaviour change without a test change is what these lenses report. |
   | `ui-behaviour` | Changes UI files, or something the UI consumes (API shapes, CLI output, error messages). |
   | `concurrency` | Touches code that runs interleaved: threads, executors, locks and semaphores, async work sharing state, several requests or processes writing the same thing, timers, signals. |
   | `resources` | Opens, holds or releases something: files, sockets, processes, containers, listeners, timers, or anything that grows (caches, queues, retained records), or handles input whose size or cost has no bound (reports, lists, strings, retries). |
   | `state-consistency` | Writes persisted or shared state, caches, or updates in several steps, or keeps a copy, summary or derived value of a fact held elsewhere. |
   | `failure-paths` | Does I/O, calls out, or handles errors and partial failure. |
   | `external-contracts` | Uses a third-party API, CLI, protocol or file format, a runtime or operating-system facility, or a language or standard-library feature whose support varies by version, or bumps a dependency (a vendored dependency bump counts). |
   | `internal-interactions` | Changes a function, type, default or data format that other code in the repository uses, private callers included. |
   | `sibling-parity` | Changes one of several similar implementations: providers, handlers, harnesses, engines, modes, platforms or connection types, configuration sections, or the branches of one switch, or shared code that treats them differently. Look for the counterparts before deciding; a change the counterparts do not get is this lens's subject. |
   | `local-logic`, `cleanup` | Changes any code. |
   | `security` | Changes code, configuration, build or CI files, agent instructions, or text the code reads at run time. |
   | `architecture` | Adds or alters a responsibility, a dependency between components, or how data or state moves between them. |

3. Be quick. Skim, and look up only what a decision needs (the callers of edited code, its counterparts); do
   not analyse and do not run anything.

## Return

Every lens below exactly once, with its decision, and for a skip the reason. A lens you leave out, or skip without a
reason, runs.
