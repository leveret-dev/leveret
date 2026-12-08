# R11 replay of the runner's `lenses/v1` mode, with toolchains in the review containers

A rerun of [`../pfb3517-runner-v1/`](../pfb3517-runner-v1/RUN.md) for leveret-dev/leveret#134, after
leveret-dev/leveret#156 mounted the `leveret-tools` volume read-only into the harness containers with its
toolchains on `PATH`. The question: does the gap to the research runs close when reviewers have Python? Run on
2026-12-08.

## Setup

The recipe is the previous run's, unchanged except for the Leveret commit:

- **Runner:** `dist/runner/runner.js` at `c15a564`, `--harness codex --model gpt-6.2-sol --effort medium
  --discovery-mode lenses/v1 --discovery-concurrency 5`, container sandbox (`leveret-harness:3`, Codex CLI
  0.174.0), the host's Codex subscription login. Selection and pre-walk on `gpt-6-luna` (`low`). Web access on.
- **Merge and probe routes:** leveret-dev/leveret#154 gave merge and probe routes of their own. They were left
  unset, so both took the verifier's route (Sol, medium), as in the previous run.
- **Checkout and work item:** the previous run's remoteless two-commit checkout (base `6afa1ad`, head `848d881`)
  and its work item, byte-identical to [`../pfb3517-runner-v1/inputs/work-item.json`](../pfb3517-runner-v1/inputs/work-item.json).
  The trace was cut and costed with the scripts in [`../pfb3517-runner-v1/inputs/`](../pfb3517-runner-v1/inputs/).
- **Tools volume:** `leveret-serena install` (all default servers) ran first, with no review running. The run
  record's `sandbox.toolchains` lists `go, rust, java, dotnet, lean, python, uv`; inside a live lens container,
  `python3` resolved to `/lsp/bin/python3` (CPython 3.13.18), with `uv`, `go`, `cargo` and `java` also on `PATH`.
- **Scoring:** one GPT-6.2 Astra scorer (Codex, effort high), blind to earlier scoring files, with the previous
  run's prompt and the found/partial/mention/missed standard (`../pfb3517-gpt/sol/tasks-v9/score.md`), against the
  same 46-issue pool.

## What else changed with the commit

`05475f0..c15a564` brought more than the tools volume. Two differences could not be held fixed:

- **Two new lenses** (leveret-dev/leveret#149): `architecture` and `static-analysis`, so 17 lenses ran instead of
  15. The runner has no option to pin the lens set. Selection kept all 17.
- **Standing instructions version 12** (was 11). Since #156, they name the toolchains and forbid running the
  reviewed project's tests, builds or scripts (test runs in a credential-free container are leveret-dev/leveret#155).
  Reviewers could therefore use Python for analysis only, not to run the suite as the research reviewers did.

## Result

| | Merged | Published | Previous run, merged | Previous run, published | Sol v8 run A | Sol v8 run B |
|---|---:|---:|---:|---:|---:|---:|
| Found, of 46 | 30 | 28 | 27 | 26 | 35 | 35 |
| Major, of 4 | 4 | 4 | 4 | 4 | 4 | 4 |
| Minor, of 21 | 15 | 13 | 16 | 15 | 18 | 17 |
| Nit, of 21 | 11 | 11 | 7 | 7 | 13 | 14 |

- **5 issues below both research Sol runs** (was 8). The noise floor (`../NOISE-FLOOR.md`) is about 4 issues on
  one pull request, so the gap narrowed but is still just outside noise. Majors match.
- **Against the previous run:** newly found I19, I35, I36, I42 and I43; no longer found I32 and I34 (minor; I29 and
  I46 fell from partial to missed). Net +3, all in nits.
- **Of the six issues both Sol runs found and the previous run missed** (I15, I19, I27, I35, I36, I43), four are now
  found. I15 is partial and I27 still missed. I32 joins them: both Sol runs found it, this run did not. Found by one
  Sol run and not here: I3, I18, I29, I34, I38, I44, I47. Found here and by neither Sol run: none.
- **The probe dropped two pool issues** (was one): I11 (`disclosed`) and I37 (`disclosed`, and a second entry
  `refuted`).
- **Of 184 published findings outside the pool:** 67 real, 83 valid-decline, 25 out of scope, 3 not a defect,
  6 unsettled, 0 wrong.
- **Merge:** 419 candidates into 224 entries (previous: 417 into 243). 230 probe verdicts (176 confirmed,
  36 cleanup, 10 suspicious, 6 disclosed, 2 refuted); 222 published.

## Did the reviewers use Python?

Yes, through `leveret_probe`, which runs commands in the lens container. The audit trace records each probe's
command and exit code; the session logs record shell commands only by count, not text.

| | Previous run | This run |
|---|---:|---:|
| `python3` probes | 14, all exit 127 (`python3: not found`) | 21: 20 exit 0, 1 exit 1 |
| Other failed interpreter probes | `python` 127, `uv` 127, `/usr/bin/python3` | `python3.11` 127 |
| Shell commands (`command_execution`) | 101 | 166 |

The Python probes checked standard-library behaviour (for example which exception `base64.b64decode` and
`ElementTree` raise on bad input), in the `claims-vs-code`, `failure-paths` and `local-logic` lenses and in six
probe slices. None of the five newly found issues cites a Python probe in its evidence: I19 came from `security`,
I35 and I36 from `claims-vs-code`, I42 from five lenses, I43 from `test-honesty`. No pool issue was found only by
the two new lenses; they co-sourced I4, I5, I6, I7 and I24, which other lenses also found.

**Reading:** Python now works and is used, but the gain is not traceable to it. With one run per setup, +3 is within
the runner's own run-to-run spread, which is unmeasured. The test-suite issues the research reviewers found by
running tests (I15, I27, I32) stay missed, consistent with the ban on running the suite.

## Cost and time

Wall time 54 min (discovery 52 min, verification 76 s); summed session time about 3.5 h. Usage: 7.17M uncached
input, 128.1M cached input, 0.48M output tokens. Estimated at USD 2 / 0.10 / 10 per 1M (uncached, cached, output;
Sol list price, also applied to Luna as an upper bound): about **USD 32**, of which USD 0.1 is selection, USD 4.6
pre-walk, USD 17.0 the lenses, USD 0.9 the merge, USD 9.2 the probe and USD 0.2 the post-walk verifier. The two new
lenses with their pre-walks account for USD 2.3. The run used a subscription login, so this is an estimate, not a
charge. The `internal-interactions` and `security` lenses each needed a second attempt. Per stage: `STAGES.tsv`.

| | Previous run | This run |
|---|---:|---:|
| Found, merged / published | 27 / 26 | 30 / 28 |
| Majors | 4 / 4 | 4 / 4 |
| Candidates into merged entries | 417 into 243 | 419 into 224 |
| Estimated cost | USD 27 | USD 32 |
| Wall time | 49 min | 54 min |

## Files

| Path | Contents |
|---|---|
| `lenses/`, `prewalk/` | Each lens's candidates and each scout's list, from the audit trace |
| `MERGED.md`, `PROBE.md`, `PUBLISHED.md` | The merge, the probe verdicts and the published findings |
| `STAGES.tsv` | Per-stage route, attempts, duration, usage and estimated cost |
| `SCORING.md`, `SCORING.tsv`, `OUTSIDE.tsv` | The blind scoring |
