# Selection: choose the lenses that run

Reviewers with one lens each are about to review a change. Your job, once for the whole change, is to decide
which lenses run on it. You do not review.

## Method

1. Read the review brief, its file labels and the lenses that run whatever you decide, then skim the change
   (the list of changed files first, then the parts you need). In each lens file below, read only the section
   "What correct means".
2. For every lens, decide `run` or `skip`. A lens runs unless you are sure the change gives it nothing to
   find: a skip needs a confident one-line reason, a run needs none. Decide by the lens's subject, not by file
   type: `ui-behaviour` covers anything a person operates, including command-line output, error messages and
   API shapes a client reads. A file label is the host script's guess from the path: `uncertain` says nothing
   about the file, and you overrule a sure label the change shows wrong, such as a `.md` file the code reads at
   run time as a prompt or template. Generated and vendored files are reading material, not changed code.
   When unsure, `run`: a wrongly skipped lens costs more than a wasted run. A lens not in this table runs.

   | Lens | Runs when |
   |---|---|
   | `test-honesty`, `test-soundness` | Tests changed, or behaviour changed. A behaviour change without a test change is what these lenses report. |
   | `ui-behaviour` | UI files changed, or something the UI consumes changed (API shapes, CLI output, error messages). |
   | `local-logic`, `failure-paths`, `state-consistency`, `concurrency`, `resources`, `security`, `internal-interactions`, `external-contracts` | Code changed. A version bump of a vendored dependency is code for `external-contracts`. |
   | `cleanup`, `sibling-parity` | Code changed. |
   | `architecture` | Code changed in a way that adds or alters a responsibility, a dependency between components, or how data or state moves between them. |
   | `static-analysis` | The brief's "Engine reports" section counts at least one report. With none, skip. |
   | `claims-vs-code`, `project-rules` | Always. A docs-only change can still state something false about the code. |
   | `security`, `project-rules` | Also whenever the brief lists an attribute change. |

3. Be quick. Skim; do not analyse and do not run anything.

## Return

Every lens exactly once, with its decision, and for a skip the reason. A lens you leave out, or skip without a
reason, runs.
