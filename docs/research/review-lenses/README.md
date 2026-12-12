# Review lenses: splitting one code review into many narrow ones

This directory records a series of experiments run on 2026-12-01 and 2026-12-02. The question behind them: does
an AI code review find more when it is split into several narrow reviews, each looking for one kind of defect,
than when one reviewer looks for everything?

Short answer so far: not shown either way. On the same pull requests, one reviewer per lens found 42 of 61
known findings where a single full review found 19, but that compares twelve to fifteen reviewers with one, so
it cannot tell the effect of narrow briefs from the effect of running more reviewers. The comparison that
would tell, one broad reviewer repeated at the same cost, has not been run. What is also not solved is sorting
the findings afterwards: telling what is worth fixing from what is merely true.

Three models from other vendors reviewed this research on 2026-12-02 and found errors in it. The corrections
are in [External review](#external-review) and have been applied to the text below.

The lens sets are prompt files that were run by hand through agent sessions. They are not yet part of the
Leveret engine or runner.

The [architecture trial](lenses/v8/RUN.md#architecture-trial-on-prs) adds a standalone lens to manual PR
reviews and records how its findings compare with the other lenses over successive changes. The lens also
ships in `lenses/v1` (`agents/lenses/architecture.md`) while the trial runs.

## External review

On 2026-12-02 three models from other vendors (GPT-6.2 Astra, Grok 4.7, Gemini 4 Neon, each at medium effort)
were given two jobs in separate sessions: judge the findings that no answer key covers, and criticise this
research. Their full texts and tables are in [`reviews/`](reviews/).

### Findings outside the keys, judged

Each judge got the claim only (no probe evidence, no verdict) and the code at the reviewed commit, and had to
name the premise the claim rests on and read the code that settles it.

| | pfBlockerNG#3517, 88 findings v8 would report | Andaru, 70 findings of andaru-project/andaru#367 |
|---|---|---|
| A real defect at that place, all three judges | 80 (91%) | 62 (89%) |
| Plainly real, no detail wrong, all three judges | 47 (53%) | 46 (66%) |
| Wrong or intended, all three judges | 1 wrong | 1 intended |
| Worth fixing, all three judges | 52 (59%) | 36 (51%) |
| Worth fixing, at least two judges | 73 (83%) | 63 (90%) |

Per judge, real or real with a detail misread: 81, 84 and 87 of 88; 64, 69 and 65 of 70. The judges differ
most on details: on pfBlockerNG one called 32 findings real with a detail wrong, the others 4 and 2.

Reading: the findings outside the keys are mostly real by the judgement of three other model families, and a
half to four fifths are worth fixing depending on how many judges must agree. Limits: the pfBlockerNG set is
only what the v8 rules would report, not the 107 notes; the judges are models, not maintainers; and "real at
the reviewed commit" is not "still present" (of four Andaru findings triaged by the maintainers' agent, two had
already been fixed).

### Errors the critics found, checked and corrected here

- **The headline did not follow from the data.** 42 against 19 compares twelve to fifteen reviewers with one.
  All three critics raised it independently. The opening and conclusion 1 now say so.
- **The v8 rules would hide three of four known majors** behind the "intended" question. The earlier text said
  the rule "leans the right way".
- **Severity agreement was overstated**: 15 of 36 exactly, not 24 of 36.
- **The pool's statuses were mislabelled** as the author's actions; they are judges' verdicts.
- **The claims-only probe was not blind**: a marker in the merged text revealed which claims had two sources.
- **One pool issue (I47) was credited with another claim's proof**; proven is 34 of 36, not 35. The same join
  by base entry makes the count of rows outside the pool approximate.
- **The two v8 runs were called identical**; run B reads files in reverse order.
- **Smaller errors**: `ui-behaviour` had five sole hits, not six; the single review did find real things
  outside the key that v5 missed; the 51% precision of the single review used different counts from those
  printed beside it; a noise-floor row was mislabelled; `lenses/v8/RUN.md` says two reviewers with the same
  lens agree on "about two findings in three" where the measured overlap is a Jaccard index of 0.45 (the file
  is left as it was run).
- **Literature**: [`literature/REPORT.md`](literature/REPORT.md) quotes a recall gain from line-number
  formatting (30.37% to 42.96%) that disappears under the cited paper's own filter. The report carries a note
  to that effect and has otherwise not been re-checked against its sources. The
  repeat-run figure was for an aggregating model call, not a plain union. The metadata attack was an
  iteratively refined one.

### Weaknesses that stand

- **No equal-cost control.** Nothing here separates narrow lenses from more samples.
- **The keys and the scorer are models.** Keys come from earlier AI and bot reviews, and the scorer is of the
  same family as the reviewers and ran nothing. "Found" was not applied the same way in every scoring: R7's
  12 of 12 includes an inventory note that the definition calls a mention, and v6 and v8 worded the rule
  differently.
- **The lens texts were tuned on the pull requests they are scored on.** v5 came from v3's misses and v6 from
  v5's, on the same pull requests. These are development-set results. The gain from v3 to v6 on R11 is seven
  cleanup nits that a new lens was written to catch; the shared lenses moved by two.
- **Each version changes several things at once.**
- **Cost and volume.** v8 on one 1,870-line change used 76 agent sessions and would hand the author 109
  findings.
- **The pre-walk and the lookup rule have no measured effect.** The lookup rule is still in the pipeline; the
  pre-walk was removed from it on 2026-12-12 (see [Pre-walk in production](#pre-walk-in-production)).

### What the critics recommend

All three, independently: stop writing lens versions against these pull requests, and run one experiment first.
Take one broad reviewer, run it several times at the same total cost as the lens fan-out, join the results the
same way, score both arms blind with a matcher from another model family, on pull requests not used so far.
Keep a lens only if it finds things that arm does not. Their shared expectation is that repetition explains
most of the gain; the only clean pattern in this data is that a second run finds what the first missed.

## The idea in one page

A **lens** is a short brief that gives a reviewer one property to check and nothing else, for example "every
failure is handled where it happens" or "the tests would fail if the behaviour broke". Each lens file has three
parts:

- **What correct means** for this property.
- **Inventory**: what the reviewer must list first (every lock, every external call, every test, and so on),
  built from the code and not from the PR text.
- **Obligations**: what must hold for every row of that inventory.

A reviewer gets the shared method (`COMMON.md`) and exactly one lens. It lists the inventory, checks every row
against every obligation, writes down a verdict per row, and reports each suspicion as a **candidate**. Fifteen
reviewers run side by side and never see one another's output.

A full run of v6 has four stages (v8, the latest set, runs discovery twice and adds a rules stage; see the version table):

| Stage | Who | What it does |
|---|---|---|
| Pre-walk | one small, fast scout per lens | Lists the files likely to matter for that lens. A head start, not a limit. |
| Discovery | one reviewer per lens | Builds the inventory, checks it, reports every suspicion without proving it. |
| Merge | one agent | Joins the reports into one list of distinct findings. Drops nothing, judges nothing. |
| Probe | one agent per twenty findings | Makes one cheap check per finding and gives it a verdict. |

Probe verdicts: `confirmed` (reproduced, or the code leaves no other reading), `refuted` (shown false),
`suspicious` (one cheap check did not settle it), `declinable` (true, and nothing follows from it), `disclosed`
(the change itself states it as a known limit), `cleanup` (unused or duplicated code, true, not a defect in
behaviour).

To run it, follow [`lenses/v6/RUN.md`](lenses/v6/RUN.md).

## The fifteen lenses of v6

| Lens | Looks at |
|---|---|
| [claims-vs-code](lenses/v6/claims-vs-code.md) | Whether the code does what the PR text, comments and docs say |
| [local-logic](lenses/v6/local-logic.md) | Each function on its own: branches, edges, values |
| [internal-interactions](lenses/v6/internal-interactions.md) | Parts of the codebase that must agree with one another |
| [external-contracts](lenses/v6/external-contracts.md) | Use of libraries, tools, platforms, protocols and formats the code does not own |
| [state-consistency](lenses/v6/state-consistency.md) | State that must stay consistent across steps, restarts and failures |
| [concurrency](lenses/v6/concurrency.md) | Things that can overlap in time |
| [resources](lenses/v6/resources.md) | Limits, growth, lifetimes and quantitative statements |
| [failure-paths](lenses/v6/failure-paths.md) | What happens when each step fails |
| [security](lenses/v6/security.md) | Entry points, hostile input, restricted actions |
| [sibling-parity](lenses/v6/sibling-parity.md) | Members of a family (transports, providers, platforms) that should behave alike |
| [ui-behaviour](lenses/v6/ui-behaviour.md) | What a person sees and does: screens, messages, command-line output |
| [project-rules](lenses/v6/project-rules.md) | The project's own written rules |
| [test-honesty](lenses/v6/test-honesty.md) | Whether each test would fail if the behaviour it names broke |
| [test-soundness](lenses/v6/test-soundness.md) | Test setup, stand-ins, determinism, isolation and cleanup |
| [cleanup](lenses/v6/cleanup.md) | Code the change adds that is unused, duplicated, superseded or over-built |

## How results were measured

Each experiment replays a pull request that was already reviewed, at the commit that was reviewed then, and
compares what the lenses find with what the earlier reviewers found.

- **Blind replay.** Reviewers get a checkout with no later history and may not read the project's repository,
  its reviews, or this directory. The review briefs with the exact rules are in [`briefs/`](briefs/).
- **Answer key.** The list of issues the earlier reviewers found. A separate scoring agent holds the key and
  compares; the scorers ran no code.
- **Found, partial, mention, missed.** `found` needs the same mechanism in a numbered candidate. `partial` is
  the same place with a different mechanism. `mention` is a passing remark that was never filed as a candidate.
- **Findings outside the key** are not wrong by default. The scorer reads the cited lines and judges each:
  `real`, `valid-decline` (true, reasonable to leave), `not-defect`, `wrong`, or `unsettled`.
- **Reach and Impact** are rated separately. Reach says who meets the problem: `default` (everyone), `supported`
  (a supported setup), `latent` (needs a change or an unusual input), `hostile` (needs an attacker). Impact
  says how bad it is if it happens.

### Pull requests used

| Name | Pull request | Head reviewed | Scope | Answer key |
|---|---|---|---|---|
| R7 | can1357/oh-my-pi#15730 | `69a6cd7bbb` | whole PR | 12 confirmed issues, 5 major, from seven models judged blind by three judges |
| R11 | pfBlockerNG/pfBlockerNG#3517 | `8ce115ea7e36` | Python DNS proxy and its tests | 46 issues from the same kind of pool: 32 confirmed, 14 valid but declined; 4 major, 21 minor, 21 nit |
| Andaru | andaru-project/andaru#286 (DDNS), andaru-project/andaru#267 (UPnP), andaru-project/andaru#263 (WireGuard) | `6ffd27a1`, `24ad6e42`, `a46d2631` | whole PRs, Go and TypeScript | CodeRabbit's review comments: 61 findings (27, 14, 20), 20 major |

All heads are intermediate heads of their PRs. The Python listener reviewed in R11 was replaced before that PR
merged.

### What limits these numbers

- **One run is noisy.** Two runs of nearly the same lens set on Andaru each found 42 of 61 key findings, and
  together 51. A difference of a few findings between two versions means nothing without repeated runs.
- **R7 is not a blind test.** Its key shaped lens sets v1 to v3, which is why the evaluation moved to R11 and
  Andaru.
- **The Andaru key is one reviewer.** It measures agreement with CodeRabbit, not truth.
- **"Real" outside the key is one scorer's reading**, not a vote of three judges.

## How the lens sets changed

| Version | Lenses | Stages | What changed, and why |
|---|---|---|---|
| [v1](lenses/v1/) | 9 | discovery | First split of one review into one reviewer per defect class. The classes came from sorting about 280 issues of the earlier study and about 2,000 CodeRabbit findings by root cause ([taxonomy](classification/TAXONOMY.md)). The lens texts were written with the R7 key in view and leaked phrases from it. |
| [v2](lenses/v2/) | 11 | discovery | `contracts-interactions` split into `internal-interactions` and `external-contracts`. New `project-rules`. Every lens rewritten as property, inventory and obligations with no example lists, to remove the leaked phrases. |
| [v3](lenses/v3/) | 12 | discovery | New `test-soundness` beside `test-honesty`. Impact and Reach rated separately. Discovery mode: report every suspicion, no reproduction required; filtering is a later stage. |
| [v4](lenses/v4/) | 12 | discovery | One change: advice to look up software that lives outside the repository (library, daemon, platform, remote API, format) and to mark what rests on memory. Briefs stopped forbidding network use. Never scored on its own. |
| [v5](lenses/v5/) | 15 | pre-walk, discovery, filter | New lenses `cleanup`, `ui-behaviour` and `sibling-parity`. A scout hands each reviewer a list of relevant files. A concrete mechanism noticed outside a lens is filed as a candidate, not put on a side list. Lenses stop rating Impact. A filter stage merges, marks what the PR discloses, probes each finding once and rates Impact. A finding that cannot easily be shown false is `suspicious`. |
| [v6](lenses/v6/) | 15 | pre-walk, discovery, merge, probe | A second pass before a reviewer returns: argue the opposite for at least a third of the rows judged fine, file everything noticed and held back, mark a verdict that rests on unread code as `assumed`. For `external-contracts`, reading the real contract is expected and each verdict says `read` or `from memory`. The filter is split into merge and probe, so every finding gets a check. `declinable` means true with no consequence. Cleanup findings get their own verdict and are not counted with defects. |
| [v7](lenses/v7/) | 15 | pre-walk, discovery, merge, probe | Two changes taken from the literature survey; never run on their own, first run as part of v8. Output of tools and statements by the author are claims, not evidence: a tool's report is a lead, and a clean result or a claimed check proves nothing until the code is read. The author's account of the change (PR body, issue) goes only to `claims-vs-code`, `cleanup`, `project-rules` and to the merge and probe stages; every other lens gets a brief with one neutral sentence of purpose. |
| [v8](lenses/v8/) | 15 | pre-walk, discovery (twice), merge, probe, rules | Every lens is run twice, independently, and the runs are joined. The "argue the opposite" pass of v6 is removed; a reviewer is told instead to file everything noticed and held back. The merge writes the claims apart from their sources, and the probe sees only the claims. The probe answers `proven`, `refuted` or `unproven` and eight factual questions; a fixed table turns the answers into a severity and into report or note. |
| [v9](lenses/v9/) | 5 areas | pre-walk, discovery (three runs), merge per run | The fifteen lenses are grouped into five areas of related concern, one reviewer per area. Each area file is one description in prose, with no lens names and no numbered obligations, and the reviewer walks the change place by place (function, shared thing, boundary, statement, test) instead of property by property; the table of one verdict per obligation is gone. No probe or rules stage: v9 tests discovery only. |

Why v5 added what it added (from the v3 misses): no lens owned the web UI or generated contract files, there was
no cleanup lens, findings filed under "outside my lens" were dropped, inventory rows marked "holds" hid defects,
and facts in third-party documentation were not looked up.

Why v6 changed what it changed (from the v5 results): about half of v5's losses against v3 were rows judged to
hold or held back as low value, one online lookup happened across 45 reviewers, and one filter agent left
between 10 and 60 findings unprobed per PR.

## Results

All lens reviewers ran on Claude Fable 5.2, one reviewer per lens, except the GPT-6.2 and Grok 4.7 repeats of v8 and v9. Pre-walk scouts ran on Claude Haiku 5.5.

### Starting point: one full review per model, on R7

Before any lens existed, a full review round (adversarial review, code review, simplification pass,
proportionality pass) was replayed on R7 with one model at a time. The key has 12 confirmed issues, 5 major.

| Reviewer | Found of 12 | Majors of 5 |
|---|---|---|
| Fable 5.2 | 9 and one partial | 4 |
| Opus 5.5 | 5 to 6 | 2 |
| GPT-6.2 Sol (adversarial pass only) | 4 | 2 |
| Gemini 4 Neon (adversarial pass only) | 4 and one partial | 1 |
| GPT-6.2 Astra | 3 and two partial | 2 |
| Grok 4.7 (adversarial pass only) | 2 | 1 |
| GPT-6 Astra | 1 and one partial | 0 |

Two things stood out besides recall. Triage was often wrong on true findings: reviewers rejected issues the
judges had confirmed. And severity was rated low for issues the judges called major.

### Every lens run

| Run | Lens set | Target | Output | Result against the key |
|---|---|---|---|---|
| 1 | v1 | R7 | not counted | 9 of 12, majors 4 of 5 |
| 2 | v3, 11 lenses | R7 | 91 candidates | 12 of 12, majors 5 of 5 (one only as an inventory note) |
| 3 | v3, 12 lenses | R11 | 196 candidates | 28 of 46 found, 4 partial, 4 mention, 10 missed; majors 4 of 4 |
| 4 | v3 | Andaru | 278 distinct | 42 of 61; majors 14 of 20; 62 real findings outside the key; 2 wrong claims |
| 5 | control: one reviewer, full review round, online, ran tests | Andaru | 89 distinct | 19 of 61; majors 10 of 20; 25 real outside the key |
| 6 | v5 | Andaru | 367 distinct | 42 of 61; majors 16 of 20 |
| 7 | v6 | R11 | 263 candidates, 170 after merge | 37 of 46 found, 2 partial, 4 mention, 3 missed; majors 4 of 4 |

### Lenses against a single full review (Andaru)

| | v3 lenses | v5 lenses | One full review |
|---|---|---|---|
| Key findings found, of 61 | 42 | 42 | 19 |
| andaru-project/andaru#286, of 27 | 20 | 17 | 9 |
| andaru-project/andaru#267, of 14 | 8 | 10 | 5 |
| andaru-project/andaru#263, of 20 | 14 | 15 | 5 |
| Majors, of 20 | 14 | 16 | 10 |
| Share of output that is a key hit or real | 38% of 278 | 31% of 367 | 51% of 89 |

- The single review found no key finding that the v5 lenses missed. Outside the key it found real things the
  lenses did not: a nested-path test defect on andaru-project/andaru#263 and a mutation-proven test gap on
  andaru-project/andaru#267. Against v3 it also filed one Major (K5 of #267) that the lenses only mentioned.
- The 51% for the single review counts 21 key hits (partial matches included) and 24 real findings of 89, not
  the 19 and 25 printed above it. Without its simplification and proportionality remarks, which hit no key
  finding, it is 44 of 64 (69%).
- The lenses produce three to four times as much to read, and a smaller share of it matters.
- `ui-behaviour` found five key findings that no other v5 lens had (the sixth new-lens-only hit was `cleanup`'s). `cleanup` produced 72 candidates and most of
  the drop in precision. The pre-walk produced one key finding.
- The v5 filter confirmed nothing wrong and never wrongly dropped more than one key finding per PR, but 20 of
  the 42 found key findings ended `suspicious`, mostly because nobody probed them.

Details: [`runs/andaru-v5/`](runs/andaru-v5/) (`SCORING-v5-286.md`, `SCORING-v5-267.md`, `SCORING-v5-263.md`,
`SCORING-control.md`) and [`runs/andaru-v3/`](runs/andaru-v3/).

### v3 against v6 (R11)

| Slice | Issues | v3 found | v6 found |
|---|---|---|---|
| Major | 4 | 4 | 4 |
| Minor | 21 | 16 | 16 |
| Nit | 21 | 8 | 17 |
| Confirmed by the judges | 32 | 21 | 27 |
| Valid but declined by the judges | 14 | 7 | 10 |
| Confirmed, minor or worse | 23 | 18 | 18 |

- **All of the gain is in nits.** Seven of the ten gained issues come from the `cleanup` lens, which v3 did not
  have. Majors and minors did not move.
- **Second pass:** two gains on rows that had the second look, one loss on such a row. Within noise.
- **`sibling-parity` and `ui-behaviour`** found no pool issue that another lens did not also find. No gain was
  traced to a contract marked `read` or to a pre-walk list.
- **Probe stage:** 184 rows, every one checked. 138 confirmed, 14 cleanup, 12 declinable, 9 refuted, 8
  suspicious, 3 disclosed. No pool issue was refuted, and all nine refutations hold up.
- **Outside the pool,** 87 of 142 rows were read a second time: 24 real, 45 true but reasonable to leave, 3 not
  a defect, 9 wrong (exactly the nine refuted rows), 6 unsettled. So `confirmed` means "this behaviour occurs",
  not "this is worth fixing".
- **Impact ratings are unreliable.** Three of the four majors were rated Medium, and High was given to inputs
  only a manual start can produce.
- **Still not found:** three missed, two partial, four only mentioned. Mostly test-suite structure, one asyncio
  scheduling fact and one parser edge.

Details, including a per-lens table and the issue-by-issue comparison:
[`runs/pfb3517-v6/SCORING.md`](runs/pfb3517-v6/SCORING.md) and
[`runs/pfb3517-v3/SCORING.md`](runs/pfb3517-v3/SCORING.md).

### v8 on R11: two runs per lens, a claims-only probe, fixed rules

v8 applies three changes proposed after the literature survey: every lens is run twice by reviewers who do not
see each other and the two runs are joined; the probe sees only the claim, not who reported it or how sure they
were; and severity and the report-or-note decision come from a fixed table applied by a script to eight factual
answers from the probe. The "argue the opposite" pass of v6 is removed. v8 also carries the two v7 changes,
which were never run on their own. Files: [`runs/pfb3517-v8/`](runs/pfb3517-v8/).

One departure from `RUN.md`: the thirty reports held about 1 MB of text, too much for one merge reviewer, so each
run was merged first (`MERGED-A.md`, `MERGED-B.md`) and the two lists were merged after that.

**Volume.** 658 raw candidates (run A 307, run B 351) became 188 and 205 entries per run and 260 distinct
findings. The probe split some of them, giving 287 rows.

**Recall against the 46-issue pool.**

| | Found | Of 46 |
|---|---|---|
| v3 | 28 | 61% |
| v6 | 37 | 80% |
| v8, run A alone | 32 | 70% |
| v8, run B alone | 31 | 67% |
| v8, both runs joined | 36 | 78% |

The joined result also has 3 partial, 5 mentioned in passing and 2 missed. The two runs' found sets overlap with
a Jaccard index of 0.75 (27 shared of 36). Joined v8 equals v6 within the noise floor of about four issues. Each
single v8 run found five or six fewer than v6, which is at the edge of that floor: the second run bought back
what one v8 run lost, and no more. With one run of each version this cannot separate "removing the second pass
costs recall" from chance.

**Repeat agreement on everything, not only the pool.** Of the 260 distinct findings, 129 were stated by both
runs, 59 by run A only and 72 by run B only. So 31% of run A's findings (59 of 188) and 36% of run B's (72 of
201) were not stated by the other run. The two runs are not identical: the lens texts are the same, but run B
reads the files in reverse order. The difference is therefore sampling plus file order.

**The probe proves almost everything.** Of 287 rows: 254 proven, 18 unproven, 15 refuted. Of the 36 pool issues
found, 34 were proven, two unproven and none refuted, so the probe did not throw away a known issue. (An earlier
version of this text said 35: the script credited I47 with the proof of a different claim split from the same
entry.) It also
discriminated very little: 88% proven. Findings stated by both runs were proven slightly more often than
findings stated by one (94% against 83%).

**The probe was not blind to the sources, although the design says it is.** The merge wrote the words "Further
detail:" into every one of the 129 entries stated by both runs and into none of the other 131, so a probe could
tell which claims had two sources. The claims list also states that it is ordered by loss, and the probes got it
in consecutive slices, so each knew whether its slice was the severe head or the cleanup tail. Some entries kept
the finder's own words about what it had run. The 94% against 83% above may partly be this leak.

**Severity by rule against severity in the pool** (36 found issues; cleanup entries and consequence `D` carry no
severity and are counted with nit here):

| Pool severity | Rule: major | Rule: minor | Rule: nit, cleanup or none |
|---|---|---|---|
| major (4) | 2 | 1 | 1 |
| minor (15) | 2 | 11 | 2 |
| nit (17) | 0 | 6 | 11 |

Exact agreement is 15 of 36 (42%): 2 major, 11 minor, 2 nit. The 24 of 36 (67%) that an earlier version of this
text gave counts nine cleanup and no-severity outcomes as agreeing with nit; on that lenient count, answering
"nit" for everything scores 17 of 36. No pool nit became major.

**Report or note against the judges' verdicts** (36 found issues). The pool's statuses are verdicts of two of
three blind judges in the earlier study, not actions of the author; an earlier version of this text mislabelled
them:

| Pool status | Reported | Note | Cleanup group |
|---|---|---|---|
| confirmed by the judges (26) | 13 | 8 | 5 |
| valid but declined by the judges (10) | 3 | 5 | 2 |

Of the 16 pool issues the rules would report, 13 were confirmed (81%); of the 13 kept as notes, 8 were
confirmed (62%). That aggregate hides the result that matters: **the rules would report one of the four known
majors and file the other three as notes.**

| Pool major | v8 entry | Rule severity | Probe's "intended" | Outcome |
|---|---|---|---|---|
| I5 | M42 | major | no | report |
| I12 | M2, M4 | major | yes | note |
| I4 | M40 | minor | yes | note |
| I14 | M8 | nit | yes | note |

The cause is the "intended" question. The probe answered with qualified sentences, for example "yes, for the
global cap and the drop (not for the lack of a per-source share)", where the defect is the part after "not".
The script reads the first word, and the rule lets any "yes" veto a report whatever the severity. A merged
entry can be half intended, and an author's own text stating a limit is not a reason to hide a defect in it.
Across all severities the report would carry 13 of the pool's 32 confirmed issues.

**Findings outside the pool.** 235 of the 287 rows match no pool issue: 91 would be reported (6 major, 48 minor,
37 nit), 107 are notes, 22 cleanup, 15 refuted. Nobody outside the experiment has judged them, and the probe's
"proven" is not an independent judgement: it is made by the same model that raised the finding. The only
outside triage so far covers four findings from andaru-project/andaru#367: all four were read correctly at the
reviewed commits, two still held on `main` and were fixed (andaru-project/andaru#369), and two had already been
fixed by the author after the reviewed commit. Three models from other vendors have since judged the 88 distinct reported findings outside the pool; see
[External review](#external-review). The triage does show a second cost of replaying an
old commit: a finding can be true as reviewed and stale by the time it is filed, so each needs a check against
current code first.

**What v8 supports.** Joining two runs raises recall over one run by four to five issues of 46, at twice the
cost. The fixed rules do not work: they agree exactly with the pool's severity in 15 of 36 cases and would keep
three of four known majors from the author. They also do not remove model judgement of importance; the
consequence class and the intended answer are judgements the table merely looks up. The probe filters little
(88% proven) and was not blind. v8 also changed many things at once (both v7 rules, no second pass, two runs,
reversed file order, the probe, the rules), so its recall cannot be attributed to any one of them.

### v9 on R11: five areas instead of fifteen lenses

After the external review, v9 tests a cheaper arrangement: the fifteen lenses grouped into five areas
(`runtime`, `limits`, `boundaries`, `intent`, `tests-ui`; [`lenses/v9/RUN.md`](lenses/v9/RUN.md) lists which
lenses each covers), one reviewer per area, run three times. Three runs use fifteen reviewers, the number one
run of v8 used. The area files are written as prose walked by place in the code, because a list of lenses or
obligations invites a reviewer to tick items off one at a time; so v9 changes two things at once, the grouping
and the form. Files: [`runs/pfb3517-v9/`](runs/pfb3517-v9/).

Two scorers matched the findings to the 46-issue pool. One is the same model family and method as the v8
scoring. The other is GPT-6.2 Astra, which scored the two v8 runs and the three v9 runs in one session with one
fixed standard and without seeing any earlier scoring.

| Setup | Reviewers | Found, same method as v8 | Found, GPT-6.2 Astra |
|---|---|---|---|
| v8, one run | 15 | 32 and 31 | 34 and 34 |
| v8, two runs joined | 30 | 36 | 39 |
| v9, one run | 5 | 26, 27, 24 | 25, 25, 23 |
| v9, two runs joined | 10 | 34, 31, 30 | 32, 30, 29 |
| v9, three runs joined | 15 | 36 | 35 |

- **At the same number of reviewers, the two arrangements tie.** By the one-standard scorer it is 35 for five
  areas run three times against 34 for fifteen lenses run once. The first scorer's 36 against 32 looked like a
  gain for v9; that gap came from the two scorings applying "found" differently, which is the drift the
  critics warned about. The two scorers agree on the v9 runs to within one or two issues per run.
- **Fifteen lenses run twice still found more** (39 against 35 by the one-standard scorer), at twice the
  reviewers. Six pool issues were found only by the lens runs and two only by the area runs.
- **One run of five area reviewers finds about three quarters** of what one run of fifteen lens reviewers
  finds (23 to 25 against 34).
- **All four majors were found by every single run** of both arrangements.
- **Runs differ more when they are smaller**: the found sets of two v9 runs overlap with a Jaccard index of
  0.56 to 0.66, against 0.74 for the two v8 runs.

Per area, by the first scorer, with what the same lenses found as separate reviewers in v8:

| Area | v9, three runs (3 reviewers) | Same lenses in v8, two runs (6 reviewers) | Found by no other area in v9 |
|---|---|---|---|
| runtime | 14 | 12 | 1 |
| limits | 10 | 12 | 2 |
| boundaries | 9 | 16 | 2 |
| intent | 15 | 17 | 8 |
| tests-ui | 12 | 15 | 9 |

`boundaries` lost most, and it is the area whose three lenses each need long reading of code outside the
change. `intent` and `tests-ui` carry nearly all the findings no other area makes, in v9 as in v8 and v6.

**What v9 supports.** Giving one reviewer three related lenses as a single brief costs little per reviewer:
fifteen reviewers arranged as five areas times three runs find as much as fifteen arranged as one lens each.
So a dedicated reviewer per lens is not what produced the recall; the number of independent reviewers is the
better explanation so far. This is still the pull request the lenses were tuned on, there is still no arm
with no area brief at all, and it is one trial.

Two cautions on reading it. The review scope of R11 is the Python proxy; the UI was out of scope and the pool
holds no UI issue, so `ui-behaviour` had nothing to find in any R11 run, and its counts there say nothing about
the lens. A lens should be run, and judged, only on a change that touches its subject. And the tie does not
show that any lens is redundant. The highest overlap between two lenses in v8 was 31% of their findings
(`failure-paths` and `local-logic`), on one pull request.

**Decision (2026-12-02).** All fifteen lenses are kept. Two lenses are combined into a broader one only if
their overlap, measured over several pull requests where both have something to find, proves large.

### v8 and v9 on R11 with GPT-6.2 Sol, GPT-6.2 Astra and Grok 4.7

The v8 and v9 discovery runs were repeated with GPT-6.2 Sol, GPT-6.2 Astra and Grok 4.7 as reviewers, to see
whether the comparison holds on other models. Lens and area texts, briefs and replay rules are the same as in the
Fable runs. Two differences: `ui-behaviour` was left out of the separate-lens runs (fourteen lenses per run, not
fifteen), because R11 has no UI in scope; and the probe and rules stages of v8 were not run, so only recall is
measured. The merges ran on Fable, except Astra run A, Sol runs A and B, and all five Grok runs, which ran on
Opus 5.5 because Fable had hit its usage limit. Grok 4.7 ran through T3 Code's `cursor` (Grok Build)
provider at its defaults (`reasoning_effort: high`, `contextWindow: 500k`, `fastMode: true`); three of its
43 pre-walk scouts (`v8/A/concurrency`, `v8/B/external-contracts`, `v9/2/boundaries`) failed on a Claude
API rate limit and those three reviewers ran without a scout list. Each model's runs were scored by one
GPT-6.2 Astra scorer with the brief used for the one-standard scoring of the Fable runs above. Files:
[`runs/pfb3517-gpt/`](runs/pfb3517-gpt/) and [`runs/pfb3517-grok/`](runs/pfb3517-grok/).

Found of the 46-issue pool:

| Setup | Fable 5.2 | GPT-6.2 Sol | GPT-6.2 Astra | Grok 4.7 |
|---|---|---|---|---|
| Separate lenses, run A / run B | 34 / 34 | 35 / 35 | 27 / 27 | 21 / 25 |
| Separate lenses, two runs joined | 39 | 40 | 33 | 27 |
| Five areas, runs 1 / 2 / 3 | 25 / 25 / 23 | 24 / 18 / 19 | 19 / 17 / 17 | 14 / 15 / 13 |
| Five areas, three runs joined | 35 | 27 | 22 | 17 |

The Fable column is the one-standard scoring from the v9 section.

- **Separate lenses beat merged areas on every model**, by 6 to 17 issues per run. With Sol, Astra and Grok, one
  run of separate lenses finds more than three area runs joined (35 against 27, 27 against 22, 21 and 25 against
  17). On Fable the two tied at equal reviewer count (34 against 35); on the GPT and Grok models they do not. So
  the v9 conclusion that the number of reviewers, not one lens per reviewer, explains recall holds for Fable only.
- **Sol matches Fable with separate lenses** (35 against 34 per run, 40 against 39 joined) and falls behind it
  with areas. Astra sits below both, and Grok 4.7 is lowest in every setup (though Grok found `I1`, buffered TCP
  frames starving the event loop, in every run where Fable, Sol and Astra never scored `found` on it; Fable v9
  run 2 had a `mention` at `R2-21`).
- **Majors:** every separate-lens run on every model found all four. Astra missed one major in two of its three
  area runs, and Grok missed one major (`I14`, unbounded per-query timeout logging) in all three area runs.
- **Repeat runs:** joining the two separate-lens runs added five or six issues on Fable, Sol and Astra, and two
  over run B (six over run A) on Grok, so a single run still misses issues another run finds.
- **Merge model:** Astra run A (merged by Opus) and run B (merged by Fable) both scored 27. The merge model made
  no visible difference here.

Each scorer scored one model's runs only, so the columns use the same brief but not the same scoring session.
The GPT scorer shares a model family with the Sol and Astra reviewers; it also scored the Fable and Grok columns,
which keeps the scorer the same across all four.

### The runner's `lenses/v1` mode on R11 (GPT-6.2 Sol)

The production runner (leveret-dev/leveret#134) replayed R11 on 2026-12-08: all 15 lenses in their own
containers on GPT-6.2 Sol at medium effort, selection and pre-walk on GPT-6 Luna, then the runner's merge and
probe. The diff was cut to the brief's scope. One GPT-6.2 Astra scorer used the standard of the Sol runs above.

| | Runner, merged | Runner, published | Sol v8 run A | Sol v8 run B |
|---|---:|---:|---:|---:|
| Found, of 46 | 27 | 26 | 35 | 35 |
| Major, of 4 | 4 | 4 | 4 | 4 |
| Minor, of 21 | 16 | 15 | 18 | 17 |
| Nit, of 21 | 7 | 7 | 13 | 14 |

- **Not within noise.** 8 issues below both research Sol runs, against a floor of about 4. Majors match.
- **The loss is mostly nits and test-suite issues.** Six issues both Sol runs found were missed here (I15, I19,
  I27, I35, I36, I43). The runner found no pool issue that neither Sol run found.
- **Setup differs from the research runs** in ways that may explain it, none tested yet: no Python in the
  lens containers (reviewers could not run tests), the runner's own lens texts and shared method, a merge
  that collapsed 417 candidates into 243 entries (Sol run A: 322 into 310), no linked-issue texts, and an
  unrecorded research effort.
- **The probe** dropped one pool issue (I11, marked `disclosed`). Of the 203 published findings outside the pool, 82 were real
  and 1 wrong.
- **Cost:** 49 minutes wall time, about USD 27 at list price (USD 14 of it in the lenses, USD 9 in the probe).

Details: [`runs/pfb3517-runner-v1/RUN.md`](runs/pfb3517-runner-v1/RUN.md).

**Rerun with toolchains in the review containers** (leveret-dev/leveret#156, same recipe at `c15a564`): 30 of 46
merged, 28 published, majors 4 of 4, about USD 32 and 54 minutes. The gap to the Sol runs narrowed from 8 to 5,
still just outside noise. Python worked and was used (21 `python3` probes, where the earlier run's 14 all failed),
but none of the newly found issues cites a Python probe, and two new lenses also came with the commit. Details:
[`runs/pfb3517-runner-v1-tools/RUN.md`](runs/pfb3517-runner-v1-tools/RUN.md).

### Is the cleanup lens any good? A check against later history

A key made of defects cannot judge a lens that looks for unused and duplicated code. So its 67 candidates on the
three Andaru PRs were checked against what the project did afterwards
([`runs/andaru-v5/CLEANUP-CHECK.md`](runs/andaru-v5/CLEANUP-CHECK.md)):

- 62 true, 5 partly true, none false.
- Later history shows 21 cleanup items in those PRs (16 from the project's own simplification pass on one of
  them). The lens had reported 17.
- Three of the four misses are a new helper that duplicates an existing one under a different name; a search by
  name did not find the twin.
- 51 of the 67 candidates are unchanged on `main`. Measured by what the project chose to do, the lens
  over-reports.

### Pre-walk in production

Sixty-eight production reviews from 2026-12-10 to 2026-12-12, with the scouts on GPT-6 Luna at high effort and the
lenses on GPT-6.2 Sol and Claude Opus 5.5 at medium effort. Thirty-eight lenses in nine of the reviews ran without
a list, because a rate limit stopped their scout. They are compared with what the other lenses of the same reviews
predict, scaled by each lens's own average.

| Mean per lens | Without a list | Predicted with a list |
|---|---|---|
| Candidates | 13.3 | 12.8 |
| Candidates that rest on a file outside the diff | 4.4 | 4.7 |
| Candidates published | 4.3 | 3.4 |
| Files opened outside the diff | 10.4 | 13.4 |
| Lens time | 337 s | 326 s |

The lenses did use the lists: they opened 73% of the listed files outside the diff. Without a list they found as much.
The scouts cost 1.2% of a review's estimated API price, and each delayed its lens by 76 seconds (median). The sample
is small and not random, since the missing lists cluster in reviews that met rate limits.

## What the evidence supports

1. **A fan-out of narrow reviewers matched more key findings than one broad review**: 42 against 19 on Andaru.
   This does not show that narrowing is the cause. The lens runs used twelve to fifteen reviewers against one,
   the single review also spent effort on tests, mutations and fixes, and the two lens runs that both scored 42
   are different sets (the twelve shared lenses fell from 42 to 36 between them).
2. **A lens finds what it is told to look for.** Whole classes (UI behaviour, cleanup) were missed until a lens
   owned them.
3. **A reviewer that declares something fine is where defects get lost.** Many misses were inventory rows judged
   to hold. Whether the second pass fixes that is not yet shown.
4. **Checking every finding once, in small batches, lost no known issue.** No pool issue was refuted in v6 or
   v8. That is weaker than "safe": outside the pool only a sample of v6 rows was read, by one scorer.
5. **Sorting by importance does not work yet.** Impact ratings miss the majors, and about half of the confirmed
   findings are true but not worth an author's time.
6. **Single runs do not rank versions.** Run-to-run variation is several findings per PR.

## Noise floor

How much two runs differ when nothing meaningful changed was estimated from the runs that already exist
([`runs/NOISE-FLOOR.md`](runs/NOISE-FLOOR.md)). When it was written no repeat with unchanged lens texts existed, so each pull request's two lens-set
versions stand in for a repeat (v8 later supplied one; it showed more variation than this estimate: 9 key issues
found by one run only, against 4 here for the shared lenses on the same pull request), and the twelve lenses whose text is the same in both are looked at separately.

| Measure | Result |
|---|---|
| Overlap of what two runs find in the key | Jaccard 0.61 to 0.71 per pull request, 0.67 overall. 29 of 107 key issues were found by exactly one run of a pair. |
| Recall against the 107 key issues | 65% and 74% for the single runs, 83% for the union of a pair. As a share of what the pair found together, a single run has 79% and 89%. |
| The same lens with the same text, run twice | 98 hits in both runs, 48 only in the earlier, 72 only in the later; Jaccard 0.45 |
| Found again by the other run, by number of lenses that found it | one lens 61%, two lenses 85%, three or more 100% (53 of 53) |
| Findings outside the key judged real in v3 that recur in v5 (Andaru) | 57 of 62 |
| Difference to treat as noise (95%) | about 4 key issues on one pull request; about 8 over the 61 Andaru findings; 3 over its 20 majors |

What this does to the comparisons above:

- **v3 against v6 on R11 (28 against 37)** is above the floor, and only because of the `cleanup` lens. Counting
  the twelve shared lenses alone the difference is +2, which is noise.
- **v3 against v5 on Andaru (42 against 42), its majors (14 against 16) and every per-PR difference** are within
  noise. Counting the shared lenses alone, v5 found 36 where v3 found 42; thirteen key issues were found in a
  later run only through one of the three new lenses.
- One pair of runs can detect a true difference of about 11 key issues in 61. Detecting a difference of 5 needs
  about ten runs per version on the three Andaru pull requests, or fewer repeats on more pull requests.

Limits: the pairs are versions, not repeats, so the floor mixes version effect with noise and is overstated on
that count; scoring that was not blind to the version pushes the other way. Five identical repeats of one
version would measure the variance directly and have not been run.

## What published research says

A literature and tooling survey was run on 2026-12-02: papers, benchmarks, vendor engineering write-ups and
open review harnesses. The synthesis is [`literature/REPORT.md`](literature/REPORT.md); the notes behind it, one
file per topic with sources, are in [`literature/notes/`](literature/notes/).

**How far to trust it.** Nearly every figure comes from a single paper or from a vendor reporting on its own
product, and none has an independent replication. The researchers read pages through a summarising fetch tool,
and no figure was checked again against the source tables. Several papers were read only as abstracts or search
excerpts, and a few arXiv identifiers could not be verified; the notes mark each of these. Vendor benchmarks are
won by their authors. Treat the numbers as direction, not as measurements to quote.

**The field's baseline.** Recall against issues found by human reviewers is 15% to 45% on most benchmarks surveyed (the notes also hold values of 3%, 13% and 47%), and
F1 is mostly below 30%. Answer keys are incomplete: one benchmark nearly quadrupled its key once model findings
were adjudicated. No published technique raises precision and recall together.

| Our weak spot | What the survey found |
|---|---|
| Recall on minor issues does not move | It is flat for the whole field. The measured levers are independent repeat runs joined by an extra aggregating model call (recall 13.91% to 30.44% at ten runs on SWR-Bench, for that benchmark's weakest model; a plain union was not what was measured) and context sliced along dependencies of the changed lines (23.70% to 39.26% in one industrial study, before that study's own filter; 13.33% to 31.11% after it). Bulk or similarity-retrieved context was neutral or harmful. |
| Severity ratings do not match the judges | Severity is the least reliable judged output measured, and human raters agree weakly with one another (weighted kappa 0.315 in one study). Systems that claim usable severity compute it by rule from facts they checked, not from a label the model picks. |
| Half of the true findings are not worth fixing | This matches field data: human review comments are acted on 35% to 53% of the time. A truth check cannot fix it. What is reported to work is retiring categories by how often they are acted on, and small filters trained on outcomes. Prompts asking for fewer nitpicks and model-assigned severity both failed where vendors tried them. |
| Single runs are noisy | In one benchmark only 27 hits were common to five runs of one model. Use the union of runs in the product, and compare versions with several runs per pull request, paired, after measuring the noise between two identical runs. |
| "Argue the opposite" showed no gain | The literature agrees: re-arguing without new evidence produces false consensus, and second passes are measured as filters that lose recall. Gains come from changing what the reviewer sees: an independent run, a reordered diff, the author's framing removed, a claim verified in a separate call. |
| No corpus per lens | None is public either. The practice is to seed defects into real merged pull requests, score seeded and natural defects separately, and keep a sealed split. No study shows that recall on seeded defects predicts recall on real ones. |

**Our design against the survey.** Supported: finding first and checking each finding afterwards, narrow
single-concern reviewers, a scout before the reviewer. Contradicted: severity assigned by the model, the
"argue the opposite" pass, ranking versions from single runs. Open: fifteen lenses is untested; published
systems stop near seven, and one preprint finds a single agent comparable on judged quality (not on recall).

**Changes it ranks highest:** measure the noise floor and compare versions with paired repeat runs; build the
seeded per-lens corpus; add a "worth reporting" decision separate from truth, tracked per lens; replace the
severity label with cited yes-or-no questions and a fixed rule; replace the "argue the opposite" pass with a
second independent run; give the probe three verdicts (proven, refuted, unproven) and hide the proposer's
reasoning from it.

### Two warnings adopted in v7

- **Tool output as assurance.** One large study found that reviewers defer to tool evidence unevenly: a true
  report helped slightly, while a false statement that "a check exists" cost up to 19 points of accuracy, and
  prompt instructions did not undo it. v7 states that a tool's report is a lead and that a clean result or a
  claimed check proves nothing until the code performing it is read.
- **The author's description.** PR text helps a reviewer decide whether something is wrong at all, and it can
  also suppress detection: one attack study defeated two review tools through PR metadata in 32 of 33 cases, using an attack refined over many rounds (a crude template failed). A much larger study of ordinary pull requests found that the description and issue nearly doubled a model's score at deciding whether a change needs a comment. So the cost of an honest description is not established, and withholding it may itself cost recall.
  v7 gives the PR body and issue only to the lenses that check intent (`claims-vs-code`, `cleanup`,
  `project-rules`) and to the merge and probe stages.

## Ideas under consideration

**A static-analysis lens.** Leveret has engines that produce a short list of possible defects (static analysis
and similar tooling). None of the lens experiments has given reviewers that output yet. The current leaning
(2026-12-02) is not to hand it to every lens but to add one lens, static analysis augmented by a model, and
make it the only lens that interacts with those tools: it takes the tools' reports as its inventory, reads the
code behind each one, and files what holds up. Reasons to prefer this over sharing tool output with all lenses:
the survey's finding that reviewers treat tool output as assurance, and that it keeps the other lenses
independent of what the tools happened to flag. Shipped in `lenses/v1` as `agents/lenses/static-analysis.md`
(the only lens session given `leveret_scan`), not yet trialled.

## Open questions

- A corpus of changes where each lens is known to have something to find, so that a lens can be judged on its
  own target. Deliberately seeded defects are an option for lenses with no known targets.
- Recall on minor issues has not moved between v3 and v6.
- A step after the probe that separates "worth fixing" from "true". The fixed rules of v8 are a first attempt.
- An outside judgement of findings that are not in an answer key. The probe does not provide one: it proves 88% of what it is given, and only four findings outside a key have been triaged by anyone else.
- A probe step that names each premise a claim rests on (what a value holds, who can reach a path) and reads the code that settles it.
- For the `cleanup` lens, search for duplicates by what a helper computes, not by its name.
- Whether the lookup rule earns its cost; it has no measured effect so far.

## Findings filed from these runs

Findings that the earlier reviewers had not reported were filed for the maintainers to go through:

- pfBlockerNG/pfBlockerNG#4379: 24 judged real and 54 not yet judged, from the v6 run on R11. The reviewed code
  was replaced before it merged, so each needs a check against what shipped.
- andaru-project/andaru#367: 74 findings from the v5 run on the three Andaru PRs.

The issue texts are in [`issues/`](issues/).

## What is in this directory

| Path | Contents |
|---|---|
| [`lenses/`](lenses/) | The nine lens sets. From v5 each also holds the stage files (`PREWALK.md`, `FILTER.md` or `MERGE.md` and `PROBE.md`, `RUN.md`). |
| [`runs/pfb3517-v9/`](runs/pfb3517-v9/) | R11 with v9: `1/`, `2/`, `3/` hold the three runs' area reports and pre-walk lists; `MERGED-<run>.md`, and the two scorings `SCORING-recall.*` (same method as v8) and `SCORING-gpt.*` (GPT-6.2 Astra, one standard for v8 and v9). |
| [`runs/pfb3517-gpt/`](runs/pfb3517-gpt/) | R11 with v8 and v9 on GPT-6.2 Sol (`sol/`) and GPT-6.2 Astra (`astra/`): `v8/` holds the two runs' lens reports (`A/`, `B/`), the merge inputs cut to candidate tables (`cand-A/`, `cand-B/`) and `MERGED-A.md`, `MERGED-B.md`; `v9/` holds the three area runs, their merges and `SCORING-gpt.*`, which scores both v8 and v9; `tasks-v8/` and `tasks-v9/` hold the task given to each reviewer, merger and scorer. |
| [`runs/pfb3517-grok/`](runs/pfb3517-grok/) | R11 with v8 and v9 on Grok 4.7: same layout as `runs/pfb3517-gpt/sol/` (`v8/`, `v9/`, `tasks-v8/`, `tasks-v9/`, with `v9/SCORING-gpt.*` scoring both v8 and v9). |
| [`runs/pfb3517-runner-v1/`](runs/pfb3517-runner-v1/) | R11 replayed by the production runner's `lenses/v1` mode on GPT-6.2 Sol: `RUN.md` (setup and result), lens and pre-walk outputs, `MERGED.md`, `PROBE.md`, `PUBLISHED.md`, `STAGES.tsv` (per-stage route, time, usage, cost) and the blind scoring. |
| [`runs/pfb3517-runner-v1-tools/`](runs/pfb3517-runner-v1-tools/) | The same replay with the `leveret-tools` toolchains mounted in the review containers: same file layout as `pfb3517-runner-v1/`, with the comparison in `RUN.md`. |
| [`reviews/`](reviews/) | The three outside critiques of this research, and under `judges/` the task, the claim lists and each judge's verdict table. |
| [`literature/`](literature/) | The survey of published research and tooling: the report and the notes behind it. |
| [`briefs/`](briefs/) | The review briefs: target, scope and replay rules for each pull request. |
| [`runs/pfb3517-v3/`](runs/pfb3517-v3/), [`runs/pfb3517-v6/`](runs/pfb3517-v6/) | R11: every lens report, and for v6 the pre-walk lists, `MERGED.md`, the probe files and `SCORING.md`. |
| [`runs/pfb3517-v8/`](runs/pfb3517-v8/) | R11 with v8: `A/` and `B/` hold the two runs' lens reports and pre-walk lists; `MERGED-A.md`, `MERGED-B.md`, `CLAIMS.md`, `SOURCES.md`, the probe files, `RULES-applied.tsv` with the script `rules8.py` that produced it, and `SCORING-recall.md`. |
| [`runs/andaru-v3/`](runs/andaru-v3/), [`runs/andaru-v5/`](runs/andaru-v5/) | Andaru: lens reports, filter output, scoring per PR, the control run and the cleanup check. |
| [`runs/r7/`](runs/r7/) | Scoring rows of the v3 run on R7. |
| [`issues/`](issues/) | The text of the two issues filed. |
| [`classification/`](classification/) | The taxonomy used to sort earlier review findings by root cause, from which the first lens split was drawn, with the data behind it: the 300-issue pool of the earlier study and the class of each of 2,027 CodeRabbit comments. Its own README explains the columns. |

Files under `runs/` and `briefs/` are kept as they were produced. They contain absolute paths of the machine
they ran on and refer to the earlier study by its internal run names.
