# R11 replay of the runner's `lenses/v1` mode

The last done-criterion of leveret-dev/leveret#134: a replay on pfBlockerNG/pfBlockerNG#3517 with Leveret's own
runner, compared with the research runs' recall. Run on 2026-12-08.

## Setup

- **Runner:** `dist/runner/runner.js` at `05475f0`, `--harness codex --model gpt-6.2-sol --effort medium
  --discovery-mode lenses/v1 --discovery-concurrency 5`, container sandbox (`leveret-harness:3`, Codex CLI
  0.174.0), the host's Codex subscription login. Selection and pre-walk ran on the harness's default small
  model (`gpt-6-luna`, effort `low`). Merge and probe ran on the default route (Sol, medium). Web access on.
- **Lenses:** the 15 files under `agents/lenses/` (lens set SHA-256 `ba6f3372…`). Selection kept all 15.
- **Checkout:** a remoteless two-commit repository. The base commit is the PR head
  (`8ce115ea7e36968faba216c9769fa5c4b268c29b`) with `src/usr/local/pkg/pfblockerng/dns_proxy/` and
  `tests/dns_proxy/` removed; the head commit adds them back. The diff is therefore exactly the brief's scope
  (`briefs/brief-pfb.md`): 25 new files, 7,233 lines. The PHP, rc and UI parts of the PR sit in the base as
  readable context, as in the brief.
- **Work item:** `inputs/work-item.json`, with the PR title and the PR body as it stood at 2026-10-18T03:51Z,
  the last edit before the head commit. The linked issue texts that the research reviewers had were not
  supplied: the work item has no field for them.
- **Scoring:** one GPT-6.2 Astra scorer (Codex, effort high), the scorer model of the research Sol runs, with
  the same found/partial/mention/missed standard (`../pfb3517-gpt/sol/tasks-v9/score.md`), blind to earlier
  scoring files. It scored the merged list and the published list against the 46-issue pool, and labelled every
  published finding outside the pool.

## Differences from the research Sol runs (`../pfb3517-gpt/sol/v8/`)

- `ui-behaviour` ran (15 lenses, not 14).
- The lens containers have no Python, so reviewers could not run the tests. The research reviewers could.
- The production lens texts and shared method (`agents/lenses/COMMON.md`) are the runner's, not the v8 texts.
- The merge collapsed more: 417 candidates into 243 entries, where Sol run A merged 322 into 310.
- The security lens's first attempt was blocked by OpenAI's cyber-safety filter ("This content was flagged for
  possible cybersecurity risk"); its second attempt completed.
- The research runs did not record the Sol reasoning effort, so the effort match is unknown.

## Result

| | This replay, merged | This replay, published | Sol v8 run A | Sol v8 run B |
|---|---:|---:|---:|---:|
| Found, of 46 | 27 | 26 | 35 | 35 |
| Major, of 4 | 4 | 4 | 4 | 4 |
| Minor, of 21 | 16 | 15 | 18 | 17 |
| Nit, of 21 | 7 | 7 | 13 | 14 |

- 8 issues below both research Sol runs. The noise floor (`../NOISE-FLOOR.md`) is about 4 issues on one pull
  request, so this is **not within noise**. Majors match.
- Found by both Sol runs and missed (or only partial or mentioned) here: I15, I19, I27, I35, I36, I43. Found by
  one Sol run and not here: I3, I18, I29, I38, I42, I44, I47. Found here and by neither Sol run: none.
- The probe dropped one pool issue (I11, `disclosed`).
- Of 203 published findings outside the pool: 82 real, 77 valid-decline, 32 out of scope, 7 not a defect,
  4 unsettled, 1 wrong.

## Cost and time

Wall time 49 min (discovery 47 min, verification 80 s); summed session time about 3 h. Usage: 6.38M uncached
input, 99.2M cached input, 0.44M output tokens. Estimated at USD 2 / 0.10 / 10 per 1M (uncached, cached,
output; GPT-6.2 Sol list price, also applied to Luna as an upper bound): about **USD 27**, of which about USD 3
is selection and pre-walk, USD 14 the lenses, USD 1 the merge, USD 9 the probe and USD 0.2 the post-walk verifier. The run used a subscription
login, so this is an estimate, not a charge. Per stage: `STAGES.tsv`.

## Files

| Path | Contents |
|---|---|
| `lenses/`, `prewalk/` | Each lens's candidates and each scout's list, from the audit trace |
| `MERGED.md`, `PROBE.md`, `PUBLISHED.md` | The merge, the probe verdicts and the published findings |
| `STAGES.tsv` | Per-stage route, attempts, duration, usage and estimated cost |
| `SCORING.md`, `SCORING.tsv`, `OUTSIDE.tsv` | The blind scoring |
| `inputs/` | The work item and the scripts that cut the trace into these files and estimated the cost |
