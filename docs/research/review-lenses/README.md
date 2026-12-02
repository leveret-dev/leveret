# Review lens experiments

A record of the experiments on splitting code review into narrow "lenses": what each lens set version changed,
which pull requests it was run on, what it found, and how the versions compare. Everything here was produced on
2026-12-01 and 2026-12-02 as research for Leveret's review method. The lens sets are prompt files run by hand
through agent sessions; they are not yet part of the Leveret engine or runner.

The baseline these experiments are measured against is an earlier study of eleven multi-model review runs, each
with a pool of issues judged blind by three judges. Two of those pools are used here (R7 and R11).

Reviewers in a replay must stay blind: they may not read this directory, the baseline, or later history of the
reviewed project.

## Contents

| Path | What it holds |
|---|---|
| `lenses/v1` … `lenses/v6` | The lens sets themselves: one Markdown file per lens, the shared method (`COMMON.md`) and, from v5, the stage files (`PREWALK.md`, `FILTER.md` or `MERGE.md` and `PROBE.md`, `RUN.md`) |
| `results/r7/` | Scoring of the v3 lenses on can1357/oh-my-pi#15730 |
| `results/pfb3517-v3/`, `results/pfb3517-v6/` | Scoring of the v3 and v6 runs on pfBlockerNG/pfBlockerNG#3517 |
| `results/andaru-v3/`, `results/andaru-v5/` | Scoring of the v3 and v5 runs on andaru-project/andaru#286, #267 and #263, the control run, and the cleanup-lens check |

To run a lens set, follow `lenses/v6/RUN.md`. The raw lens reports, merged lists, probe rows, review briefs and
the classification data the lens split was derived from are kept outside this repository; the scoring files
cite them by candidate id.

## Reviewed pull requests and answer keys

| Name | Pull request | Head reviewed | Scope | Answer key |
|---|---|---|---|---|
| R7 | can1357/oh-my-pi#15730 | `69a6cd7bbb` | whole PR | Baseline pool: 12 confirmed issues, 5 major (3-judge blind consensus over 7 models) |
| R11 | pfBlockerNG/pfBlockerNG#3517 | `8ce115ea7e36968faba216c9769fa5c4b268c29b` | Python DNS proxy and its tests | Baseline pool: 46 issues (32 confirmed, 14 valid-declined; 4 major, 21 minor, 21 nit) |
| Andaru | andaru-project/andaru#286 (DDNS), #267 (UPnP), #263 (WireGuard) | `6ffd27a1`, `24ad6e42`, `a46d2631` | whole PRs (Go and TypeScript) | CodeRabbit's review comments: 61 findings (27, 14, 20), 20 major |

All heads are intermediate heads of their PRs. The Python listener reviewed in R11 was replaced before that PR
merged.

Limits of the keys: R7's key shaped lens sets v1 to v3, so R7 is not a blind test of them. The author of the
lenses had seen every baseline key title. The Andaru key is one reviewer (CodeRabbit), so a finding outside it is
not wrong; each scoring file judges those separately as `real`, `valid-decline`, `not-defect`, `wrong` or
`unsettled`. Scoring was done by a separate agent that holds the key; the scorers ran nothing.

## Lens set versions

| Version | Lenses | Stages | What changed, and why |
|---|---|---|---|
| v1 | 9: state-consistency, concurrency, resources, failure-paths, contracts-interactions, security, claims-vs-code, test-honesty, local-logic | discovery | First split of one review into one reviewer per defect class, from the classification of the baseline pool and the CodeRabbit corpus. Written by a session that knew the R7 key; the lens texts leaked key phrases. |
| v2 | 11 | discovery | `contracts-interactions` split into `internal-interactions` and `external-contracts`. New `project-rules`. Every lens rewritten as property, inventory and obligations, with no example lists, to remove the leaked phrases. |
| v3 | 12 | discovery | New `test-soundness` beside `test-honesty`. Impact and Reach rated separately. Discovery mode: report every suspicion, no reproduction required; filtering is a later stage. |
| v4 | 12 | discovery | One change in `COMMON.md`: advice to look up software that lives outside the repository (library, daemon, platform, remote API, format) and to mark what rests on memory. Briefs stopped forbidding network use. Never scored on its own. |
| v5 | 15 | pre-walk, discovery, filter | New lenses `cleanup`, `ui-behaviour`, `sibling-parity`. A small scout ("pre-walk") hands each reviewer a list of relevant files as a head start. A concrete mechanism noticed outside a lens is filed as a candidate. Lenses stop rating Impact; a filter stage merges, marks what the PR discloses, probes each finding once and rates Impact. A finding that cannot easily be shown false is `suspicious`. Test lenses report one row per unpinned behaviour or cause. |
| v6 | 15 | pre-walk, discovery, merge, probe | Second pass in `COMMON.md`: re-argue at least a third of the rows judged to hold, file everything noticed and withheld, mark a verdict that rests on unread code as `assumed`, and do not close a function after one defect. `external-contracts`: reading the contract is expected and each verdict says `read` or `from memory`. Filter split into `MERGE.md` (one agent, drops nothing) and `PROBE.md` (one agent per twenty entries, every entry probed). `declinable` means true with no consequence; documentation that describes a behaviour is not a disclosure. Cleanup findings get their own verdict `cleanup` and are not counted with defects. |

Reasons recorded for the v5 changes (from the v3 misses): no lens owned the web UI or generated contract files,
there was no cleanup lens, findings under "outside my lens" were dropped, inventory rows marked "holds" hid
defects, and third-party facts were not looked up. Reasons for the v6 changes (from the v5 results): about half of
the v5 losses against v3 were rows judged to hold or withheld as low value, one online lookup happened in 45
reviewers, and one filter agent left 10 to 60 findings unprobed per PR.

## Runs and results

All lens reviewers ran on Claude Fable 5.2, one reviewer per lens. Pre-walk scouts ran on Claude Haiku 5.5.

### Before the lenses: full review rounds on R7

`pr-review-round` in full mode (adversarial review, code review, simplification, proportionality), one model per
run, on R7 (12 confirmed issues, 5 major):

| Reviewer | Found of 12 | Majors of 5 |
|---|---|---|
| Opus 5.5 | 5 to 6 | 2 |
| GPT-6.2 Sol (adversarial pass) | 4 | 2 |
| Gemini 4 Neon (adversarial pass) | 4 and one partial | 1 |
| Grok 4.7 (adversarial pass) | 2 | 1 |
| GPT-6 Astra | 1 and one partial | 0 |
| GPT-6.2 Astra | 3 and two partial | 2 |
| Fable 5.2 | 9 and one partial | 4 |

Triage in those rounds was often wrong on true findings (three rejected by Fable, one major rejected by Grok),
and the Codex models built fixes for issues the judges had declined. Severity ratings were low for majors.

### Lens runs

| Run | Lens set | Target | Raw / distinct | Key result |
|---|---|---|---|---|
| 1 | v1 | R7 | n/a | 9 of 12, majors 4 of 5 |
| 2 | v3 (11 lenses) | R7 | 91 raw | 12 of 12, majors 5 of 5 (one only as an inventory note) |
| 3 | v3 (12 lenses) | R11 | 196 raw | 28 of 46 found, 4 partial, 4 mention, 10 missed; majors 4 of 4 |
| 4 | v3 | Andaru | 278 distinct | 42 of 61 (20, 8, 14); majors 14 of 20; 62 real findings outside the key; 2 wrong claims |
| 5 | control: one Fable reviewer, `pr-review-round` full, online, ran tests | Andaru | 89 distinct | 19 of 61; majors 10 of 20; 25 real outside the key |
| 6 | v5 | Andaru | 367 distinct | 42 of 61 (17, 10, 15); majors 16 of 20 |
| 7 | v6 | R11 | 263 raw, 170 merged, 184 probe rows | 37 of 46 found, 2 partial, 4 mention, 3 missed; majors 4 of 4 |

### v3 against v6 on R11

| Slice | n | v3 found | v6 found |
|---|---|---|---|
| major | 4 | 4 | 4 |
| minor | 21 | 16 | 16 |
| nit | 21 | 8 | 17 |
| confirmed | 32 | 21 | 27 |
| valid-declined | 14 | 7 | 10 |
| confirmed, minor or worse (the baseline's own metric) | 23 | 18 | 18 |

- All of the gain is in nits. Seven of the ten gained issues come from the `cleanup` lens, which v3 did not
  have. Majors and minors did not move.
- Second pass: two gains on rows that had the second look, and one loss on such a row. Within one-run noise.
- `sibling-parity` and `ui-behaviour` found no pool issue that another lens did not also find. No gain was traced
  to an external contract marked `read` or to a pre-walk list.
- Probe verdicts over 184 rows: 138 confirmed, 14 cleanup, 12 declinable, 9 refuted, 8 suspicious, 3 disclosed.
  No pool issue was refuted; all nine refutations are sound.
- Outside the pool, 87 of 142 rows were read a second time: 24 real, 45 true but reasonable to leave, 3 not a
  defect, 9 wrong (the nine refuted rows), 6 unsettled. `confirmed` means the behaviour occurs, not that it is
  worth fixing.
- Impact against the key's severity: three of the four majors were rated Medium, and High was over-used on
  inputs only a manual start can produce.
- Still not found by v6: I27, I32, I48 missed; I1, I15 partial; I17, I25, I34, I47 mentioned only. Mostly
  test-suite structure, one asyncio scheduling fact and one parser edge.

Per-lens table, issue-by-issue comparison and the audit of the refutations: [`results/pfb3517-v6/SCORING.md`](results/pfb3517-v6/SCORING.md).

### v3, v5 and the control on Andaru

| | v3 | v5 | Control |
|---|---|---|---|
| Key findings found, of 61 | 42 | 42 | 19 |
| andaru#286, of 27 | 20 | 17 | 9 |
| andaru#267, of 14 | 8 | 10 | 5 |
| andaru#263, of 20 | 14 | 15 | 5 |
| Majors, of 20 | 14 | 16 | 10 |
| Share of distinct output that is a key hit or real | 38% of 278 | 31% of 367 | 51% of 89 |

- v3 and v5 together found 51 of 61, so a single run varies by several findings and does not rank two lens
  versions.
- The control found nothing that v5 missed.
- `ui-behaviour` found six key findings no other v5 lens had. `cleanup` produced 72 candidates and most of the
  drop in precision. The pre-walk produced one key finding.
- The v5 filter never wrongly refuted or declined more than one key finding per PR and confirmed nothing wrong,
  but 20 of the 42 found key findings ended `suspicious`, mostly unprobed.

### The cleanup lens, checked against later history

[`results/andaru-v5/CLEANUP-CHECK.md`](results/andaru-v5/CLEANUP-CHECK.md). The CodeRabbit key cannot judge a cleanup lens, so its 67 in-lens candidates
on the three Andaru PRs were checked against the project's later commits:

- 62 true, 5 partly true, 0 false.
- 21 cleanup items are known from later history (16 of them from the project's own simplification pass on
  andaru#286); the lens reported 17.
- Three of the four misses are a new helper with an existing twin that a search by name did not find.
- 51 of the 67 candidates are unchanged on `main`: by what the project did, the lens over-reports.

## What the evidence supports so far

1. One reviewer per lens finds more than one reviewer running a full round: 42 against 19 key findings on
   Andaru, with the same model.
2. A lens finds what it is told to look for. Classes with no lens (UI behaviour, cleanup) were missed until a
   lens existed.
3. Run-to-run variation is several findings per PR. Differences smaller than that between two versions mean
   nothing without repeated runs.
4. Probing every finding in slices works: nothing true was refuted in v6. It does not sort findings by whether
   they are worth fixing, and Impact ratings are unreliable.
5. The second pass, the pre-walk and the lookup rule have no measured effect yet.

## Open questions

- A corpus of changes with known targets per lens, so that each lens can be judged on what it is meant to find
  (proposed, not built). Seeded defects are an option for lenses with no known targets.
- Minor-severity recall on R11 has not moved between v3 and v6.
- Search for twins by what a helper computes, not by its name, in the `cleanup` lens.
- A triage step after the probe that separates "worth fixing" from "true".

## Findings filed for follow-up

- pfBlockerNG/pfBlockerNG#4379: 24 findings judged real and 54 not yet judged, from the v6 run on R11. The
  reviewed code no longer exists on `devel`, so each needs a check against what shipped.
- andaru-project/andaru#367: 74 findings from the v5 run on the three Andaru PRs.
- Four rows about disclosure of a secret were added to that issue later the same day. One of them, 263-A2 (a
  WireGuard peer's `presharedKeyRef` can name the interface's private-key secret), still appears to hold on `main`.
