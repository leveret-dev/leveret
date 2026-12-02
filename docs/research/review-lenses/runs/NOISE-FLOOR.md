# Run-to-run noise of the lens review experiments

Source: `/root/git/ai-harness-settings/docs/review-lens-experiments/runs/` (scoring files only; no review was run).
Pairs: v3 against v6 on pfBlockerNG/pfBlockerNG#3517 (46 key issues), v3 against v5 on andaru-project/andaru#286, #267, #263 (61).

## Summary

- **Whole runs agree on two thirds of what they find.** Jaccard of the found-sets is 0.61 to 0.71 per pull request, 0.67 overall. 29 of 107 key issues were found by exactly one run of a pair; union recall is 83% against 65% and 74% for the single runs.
- **The same lens, with the same text, repeats two hits in three.** Over the 12 common lenses: 98 lens-issue hits in both runs, 48 only earlier, 72 only later; Jaccard 0.45.
- **Without the three new lenses the version differences shrink or reverse.** pfBlockerNG#3517: +9 becomes +2. Andaru: 0 becomes -6 (the common lenses found 36 in v5 against 42 in v3). Thirteen key issues were found in a later run only through a new lens.
- **Redundancy predicts recurrence.** About 40% of found issues rest on one lens. Found again by the other run: 61% with one lens, 85% with two, 100% with three or more (53 of 53).
- **Noise floor (95%): about 4 key issues on one pull request, about 8 over the 61 Andaru findings, 3 over its 20 majors.** The interval for the Andaru difference is -8 to +8, 16 issues wide, or plus or minus 13 points of recall. One pair of runs detects only a true difference of about 11 of 61 with 80% power.
- **Above the floor:** v3 against v6 on pfBlockerNG#3517 (28 against 37, p = 0.012), and only because of the `cleanup` lens; on the shared lenses it is +2, within noise.
- **Within noise:** v3 against v5 on Andaru (42 against 42), its majors (14 against 16), and every per-pull-request difference (-3, +2, +1).
- **Outside the key:** 57 of 62 (92%) of the non-key findings judged real in v3 recur in v5 on Andaru; the pfBlockerNG files do not say.
- **Limits:** the pairs are versions, not repeats, so the floor mixes version effect and noise and is overstated on that count; the independence assumption and non-blind scoring push the other way. The floor rests on one pair per pull request.
- **A proper measurement** of a 5-in-61 difference needs about 10 runs per version on the three Andaru pull requests (6 if issues were independent), or fewer repeats on more pull requests; 5 identical repeats of one version would first measure the variance directly.

## 1. Whole-run agreement on the key

"Earlier" is v3 in every pair; "later" is v6 on pfBlockerNG#3517 and v5 on the Andaru pull requests. Only `found` counts.
Shares of union: what one run alone delivers of everything the pair found together.

Reading: two runs agree on about two thirds of what they find together (Jaccard 0.61 to 0.71 per pull request).
Of the 107 key issues, 29 were found by exactly one run of the pair. One run delivers 73% to 97% of the pair's union.
Majors are more stable (Jaccard 0.81, 4 of 24 found by exactly one run).

**All key issues, all lenses of each run**

| PR | n | both | only earlier | only later | neither | Jaccard | earlier recall | later recall | union recall | earlier share of union | later share of union | later - earlier | sign test p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| pfb#3517 | 46 | 27 | 1 | 10 | 8 | 0.71 | 28/46 = 61% | 37/46 = 80% | 38/46 = 83% | 28/38 = 74% | 37/38 = 97% | +9 | 0.012 |
| andaru#286 | 27 | 15 | 5 | 2 | 5 | 0.68 | 20/27 = 74% | 17/27 = 63% | 22/27 = 81% | 20/22 = 91% | 17/22 = 77% | -3 | 0.453 |
| andaru#267 | 14 | 7 | 1 | 3 | 3 | 0.64 | 8/14 = 57% | 10/14 = 71% | 11/14 = 79% | 8/11 = 73% | 10/11 = 91% | +2 | 0.625 |
| andaru#263 | 20 | 11 | 3 | 4 | 2 | 0.61 | 14/20 = 70% | 15/20 = 75% | 18/20 = 90% | 14/18 = 78% | 15/18 = 83% | +1 | 1.000 |
| Andaru (3 PRs) | 61 | 33 | 9 | 9 | 10 | 0.65 | 42/61 = 69% | 42/61 = 69% | 51/61 = 84% | 42/51 = 82% | 42/51 = 82% | +0 | 1.000 |
| All 4 PRs | 107 | 60 | 10 | 19 | 18 | 0.67 | 70/107 = 65% | 79/107 = 74% | 89/107 = 83% | 70/89 = 79% | 79/89 = 89% | +9 | 0.136 |

**Majors only**

| PR | n | both | only earlier | only later | neither | Jaccard | earlier recall | later recall | union recall | earlier share of union | later share of union | later - earlier | sign test p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| pfb#3517 | 4 | 4 | 0 | 0 | 0 | 1.00 | 4/4 = 100% | 4/4 = 100% | 4/4 = 100% | 4/4 = 100% | 4/4 = 100% | +0 | 1.000 |
| andaru#286 | 11 | 7 | 1 | 1 | 2 | 0.78 | 8/11 = 73% | 8/11 = 73% | 9/11 = 82% | 8/9 = 89% | 8/9 = 89% | +0 | 1.000 |
| andaru#267 | 6 | 4 | 0 | 1 | 1 | 0.80 | 4/6 = 67% | 5/6 = 83% | 5/6 = 83% | 4/5 = 80% | 5/5 = 100% | +1 | 1.000 |
| andaru#263 | 3 | 2 | 0 | 1 | 0 | 0.67 | 2/3 = 67% | 3/3 = 100% | 3/3 = 100% | 2/3 = 67% | 3/3 = 100% | +1 | 1.000 |
| Andaru (3 PRs) | 20 | 13 | 1 | 3 | 3 | 0.76 | 14/20 = 70% | 16/20 = 80% | 17/20 = 85% | 14/17 = 82% | 16/17 = 94% | +2 | 0.625 |
| All 4 PRs | 24 | 17 | 1 | 3 | 3 | 0.81 | 18/24 = 75% | 20/24 = 83% | 21/24 = 88% | 18/21 = 86% | 20/21 = 95% | +2 | 0.625 |

## 2. Same-lens agreement (12 common lenses)

Cell = both / only earlier / only later (Jaccard). Sets are the key issues the lens's own candidates carried.

| Lens | pfb#3517 | andaru#286 | andaru#267 | andaru#263 | Total b/e/l | Jaccard | earlier n | later n |
|---|---|---|---|---|---|---|---|---|
| claims-vs-code | 5/4/3 (0.42) | 6/1/2 (0.67) | 1/1/3 (0.20) | 2/0/3 (0.40) | 14/6/11 | 0.45 | 20 | 25 |
| concurrency | 4/1/2 (0.57) | 3/1/0 (0.75) | 1/1/1 (0.33) | 1/2/0 (0.33) | 9/5/3 | 0.53 | 14 | 12 |
| external-contracts | 2/1/3 (0.33) | 3/2/5 (0.30) | 2/1/1 (0.50) | 2/1/0 (0.67) | 9/5/9 | 0.39 | 14 | 18 |
| failure-paths | 4/1/1 (0.67) | 4/2/2 (0.50) | 2/0/0 (1.00) | 0/2/3 (0.00) | 10/5/6 | 0.48 | 15 | 16 |
| internal-interactions | 1/3/2 (0.17) | 1/2/2 (0.20) | 2/2/0 (0.50) | 0/0/1 (0.00) | 4/7/5 | 0.25 | 11 | 9 |
| local-logic | 6/1/4 (0.55) | 7/4/0 (0.64) | 1/0/1 (0.50) | 3/0/3 (0.50) | 17/5/8 | 0.57 | 22 | 25 |
| project-rules | 1/1/0 (0.50) | 0/0/5 (0.00) | 0/0/2 (0.00) | 0/0/0 (-) | 1/1/7 | 0.11 | 2 | 8 |
| resources | 4/1/3 (0.50) | 0/2/4 (0.00) | 0/0/0 (-) | 0/0/0 (-) | 4/3/7 | 0.29 | 7 | 11 |
| security | 5/0/2 (0.71) | 3/0/0 (1.00) | 0/0/2 (0.00) | 0/1/1 (0.00) | 8/1/5 | 0.57 | 9 | 13 |
| state-consistency | 0/0/5 (0.00) | 5/3/0 (0.62) | 1/1/0 (0.50) | 2/2/2 (0.33) | 8/6/7 | 0.38 | 14 | 15 |
| test-honesty | 7/1/1 (0.78) | 1/0/0 (1.00) | 1/0/1 (0.50) | 1/1/0 (0.50) | 10/2/2 | 0.71 | 12 | 12 |
| test-soundness | 2/0/0 (1.00) | 0/1/1 (0.00) | 2/0/1 (0.67) | 0/1/0 (0.00) | 4/2/2 | 0.50 | 6 | 6 |
| **all 12** | 41/14/26 (0.51) | 33/18/21 (0.46) | 13/6/12 (0.42) | 11/10/13 (0.32) | 98/48/72 | 0.45 | 146 | 170 |

Lens-issue pairs (12 lenses x 107 key issues = 1284 cells): carried in both runs 98, earlier only 48, later only 72.
A pair carried in the earlier run is carried again by the same lens in the later run in 98/146 = 67%; the reverse direction 98/170 = 58%.

Reading: with unchanged lens text, a lens carries the same key issue in both runs for 98 lens-issue pairs and in
only one run for 120 (48 + 72). Pooled Jaccard is 0.45. A hit by a lens in the earlier run is repeated by that
lens in the later run two times in three (67%). The steadiest lenses are test-honesty (0.71), local-logic and
security (0.57); the least steady are project-rules (0.11), internal-interactions (0.25) and resources (0.29).
The later runs carry more pairs (170 against 146), which is a version effect (v5 files mechanisms noticed outside the
lens as candidates), not noise. Per-lens cells hold 0 to 12 issues, so a single lens's Jaccard on one pull request
is itself very noisy; only the pooled rows are usable.

Sensitivity (strict reading of two v5 rows, see "Rows interpreted"): 98 / 48 / 68, Jaccard 0.46.

## 3. Common-lens-only run comparison

**All key issues, hits carried by at least one of the 12 common lenses**

| PR | n | both | only earlier | only later | neither | Jaccard | earlier recall | later recall | union recall | earlier share of union | later share of union | later - earlier | sign test p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| pfb#3517 | 46 | 27 | 1 | 3 | 15 | 0.87 | 28/46 = 61% | 30/46 = 65% | 31/46 = 67% | 28/31 = 90% | 30/31 = 97% | +2 | 0.625 |
| andaru#286 | 27 | 15 | 5 | 1 | 6 | 0.71 | 20/27 = 74% | 16/27 = 59% | 21/27 = 78% | 20/21 = 95% | 16/21 = 76% | -4 | 0.219 |
| andaru#267 | 14 | 7 | 1 | 2 | 4 | 0.70 | 8/14 = 57% | 9/14 = 64% | 10/14 = 71% | 8/10 = 80% | 9/10 = 90% | +1 | 1.000 |
| andaru#263 | 20 | 9 | 5 | 2 | 4 | 0.56 | 14/20 = 70% | 11/20 = 55% | 16/20 = 80% | 14/16 = 88% | 11/16 = 69% | -3 | 0.453 |
| Andaru (3 PRs) | 61 | 31 | 11 | 5 | 14 | 0.66 | 42/61 = 69% | 36/61 = 59% | 47/61 = 77% | 42/47 = 89% | 36/47 = 77% | -6 | 0.210 |
| All 4 PRs | 107 | 58 | 12 | 8 | 29 | 0.74 | 70/107 = 65% | 66/107 = 62% | 78/107 = 73% | 70/78 = 90% | 66/78 = 85% | -4 | 0.503 |

**Majors only, common lenses**

| PR | n | both | only earlier | only later | neither | Jaccard | earlier recall | later recall | union recall | earlier share of union | later share of union | later - earlier | sign test p |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| pfb#3517 | 4 | 4 | 0 | 0 | 0 | 1.00 | 4/4 = 100% | 4/4 = 100% | 4/4 = 100% | 4/4 = 100% | 4/4 = 100% | +0 | 1.000 |
| andaru#286 | 11 | 7 | 1 | 1 | 2 | 0.78 | 8/11 = 73% | 8/11 = 73% | 9/11 = 82% | 8/9 = 89% | 8/9 = 89% | +0 | 1.000 |
| andaru#267 | 6 | 4 | 0 | 1 | 1 | 0.80 | 4/6 = 67% | 5/6 = 83% | 5/6 = 83% | 4/5 = 80% | 5/5 = 100% | +1 | 1.000 |
| andaru#263 | 3 | 2 | 0 | 0 | 1 | 1.00 | 2/3 = 67% | 2/3 = 67% | 2/3 = 67% | 2/2 = 100% | 2/2 = 100% | +0 | 1.000 |
| Andaru (3 PRs) | 20 | 13 | 1 | 2 | 4 | 0.81 | 14/20 = 70% | 15/20 = 75% | 16/20 = 80% | 14/16 = 88% | 15/16 = 94% | +1 | 1.000 |
| All 4 PRs | 24 | 17 | 1 | 2 | 4 | 0.85 | 18/24 = 75% | 19/24 = 79% | 20/24 = 83% | 18/20 = 90% | 19/20 = 95% | +1 | 1.000 |

| PR | later - earlier, all lenses | later - earlier, common lenses only | removed by excluding new lenses | issues found in later run only through new lenses |
|---|---|---|---|---|
| pfb#3517 | +9 | +2 | +7 | 7 (I3, I8, I9, I10, I23, I26, I28) |
| andaru#286 | -3 | -4 | +1 | 1 (K19) |
| andaru#267 | +2 | +1 | +1 | 1 (K12) |
| andaru#263 | +1 | -3 | +4 | 4 (K9, K10, K11, K12) |
| Andaru (3 PRs) | +0 | -6 | +6 | 6 |
| All 4 PRs | +9 | -4 | +13 | 13 |

Reading: on pfBlockerNG#3517 the version difference falls from +9 to +2 once hits that only the new lenses carried
are excluded: seven of the nine net gains are the `cleanup` lens. On Andaru the difference moves from 0 to -6: the
twelve common lenses found fewer key issues in v5 than in v3 (36 against 42), and the new lenses made up the loss
(K19 through `cleanup`; K12 of #267, K9, K10, K11 and K12 of #263 through `ui-behaviour`). K10 and K11 of #263 were
found by common lenses in v3 and only by `ui-behaviour` in v5, so part of the -6 is displacement to the new lens,
not a loss. None of the common-lens differences is distinguishable from zero (sign test p 0.21 to 1.0).

Sensitivity (strict reading): andaru#263 -4, Andaru -7, all four -5.

## 4. Redundancy: lenses per found issue

| Run | found | 1 lens | 2 | 3 | 4+ | mean | 1-lens share |
|---|---|---|---|---|---|---|---|
| earlier, pfb#3517 | 28 | 14 | 5 | 5 | 4 | 1.96 | 50% |
| earlier, andaru#286 | 20 | 4 | 9 | 2 | 5 | 2.55 | 20% |
| earlier, andaru#267 | 8 | 2 | 4 | 1 | 1 | 2.38 | 25% |
| earlier, andaru#263 | 14 | 8 | 5 | 1 | 0 | 1.50 | 57% |
| earlier, Andaru (3 PRs) | 42 | 14 | 18 | 4 | 6 | 2.17 | 33% |
| earlier, All 4 PRs | 70 | 28 | 23 | 9 | 10 | 2.09 | 40% |
| later, pfb#3517 | 37 | 19 | 4 | 6 | 8 | 2.32 | 51% |
| later, andaru#286 | 17 | 4 | 3 | 2 | 8 | 3.76 | 24% |
| later, andaru#267 | 10 | 5 | 0 | 2 | 3 | 2.80 | 50% |
| later, andaru#263 | 15 | 6 | 4 | 2 | 3 | 2.20 | 40% |
| later, Andaru (3 PRs) | 42 | 15 | 7 | 6 | 14 | 2.98 | 36% |
| later, All 4 PRs | 79 | 34 | 11 | 12 | 22 | 2.67 | 43% |

Chance of being found again in the other run, by number of finding lenses (all 4 PRs):

| Direction | 1 lens | 2 lenses | 3 or more | all |
|---|---|---|---|---|
| found in earlier, refound in later (all lenses) | 21/28 = 75% | 20/23 = 87% | 19/19 = 100% | 60/70 = 86% |
| found in later, refound in earlier (all lenses) | 17/34 = 50% | 9/11 = 82% | 34/34 = 100% | 60/79 = 76% |
| earlier to later, common lenses on both sides | 20/28 = 71% | 19/23 = 83% | 19/19 = 100% | 58/70 = 83% |
| later to earlier, common lenses on both sides | 20/26 = 77% | 11/13 = 85% | 27/27 = 100% | 58/66 = 88% |
| both directions pooled (all lenses) | 38/62 = 61% | 29/34 = 85% | 53/53 = 100% | |

Reading: 40% of found key issues in the earlier runs and 43% in the later runs rest on a single lens. Recurrence
depends strongly on redundancy: an issue found by one lens was found again by the other run 61% of the time
(38 of 62, both directions pooled), by two lenses 85% (29 of 34), by three or more 100% (53 of 53). The later-to-earlier
row for one lens (50%) is low because it includes the seven `cleanup`-only issues that v3 had no lens for; with
common lenses on both sides the one-lens figures are 71% and 77%. So roughly one single-lens finding in four is
lost on a repeat even when the lens exists in both runs.

## 5. Noise floor

Method: each key issue is a pair (found in earlier, found in later). Two estimates are given.

- Bootstrap: key issues are resampled with replacement within each pull request (20,000 draws); the interval is the
  2.5 to 97.5 percentile of later minus earlier. It describes the uncertainty of the observed difference.
- Null bound: if the two runs were repeats of one setup, each discordant issue would fall to either run with equal
  chance, so the difference is a sum of fair plus or minus ones over the discordant issues, with variance equal to the
  number of discordant issues. The bound is the smallest d with P(|difference| <= d) >= 95% under that exact
  distribution. A difference must be larger than the bound to count.

**Statement.** Between two single runs, treat as noise any difference of up to:

- 4 key issues on a pull request with 14 to 46 key issues (bounds 3 to 5 from the common-lens discordance of 3 to 7
  per pull request; SD 1.7 to 2.6);
- 8 key issues over the 61 Andaru findings (16 discordant, SD 4.0);
- 8 to 11 key issues over all 107 (20 to 29 discordant, SD 4.5 to 5.4);
- 3 majors over the 20 Andaru majors.

This is wide. Over the Andaru set the bootstrap interval of the difference is 16 issues wide (-8 to +8), which is
plus or minus 13 percentage points of recall on a recall of 69%. A single pair of runs cannot rank two lens
versions unless they differ by more than about 8 of 61 key issues, and can only detect with 80% power a true
difference of about 11 (2.8 x 4.0).

| PR | n | basis | discordant | observed later - earlier | bootstrap 95% of the difference | null SD = sqrt(discordant) | 95% null bound on abs difference | exceeds floor |
|---|---|---|---|---|---|---|---|---|
| pfb#3517 | 46 | all lenses | 11 | +9 | +3 to +15 | 3.3 | 7 | yes |
| pfb#3517 | 46 | common lenses | 4 | +2 | -2 to +6 | 2.0 | 4 | no |
| andaru#286 | 27 | all lenses | 7 | -3 | -8 to +2 | 2.6 | 5 | no |
| andaru#286 | 27 | common lenses | 6 | -4 | -9 to +0 | 2.4 | 4 | no |
| andaru#267 | 14 | all lenses | 4 | +2 | -2 to +6 | 2.0 | 4 | no |
| andaru#267 | 14 | common lenses | 3 | +1 | -2 to +4 | 1.7 | 3 | no |
| andaru#263 | 20 | all lenses | 7 | +1 | -4 to +6 | 2.6 | 5 | no |
| andaru#263 | 20 | common lenses | 7 | -3 | -8 to +2 | 2.6 | 5 | no |
| Andaru (3 PRs) | 61 | all lenses | 18 | +0 | -8 to +8 | 4.2 | 8 | no |
| Andaru (3 PRs) | 61 | common lenses | 16 | -6 | -14 to +2 | 4.0 | 8 | no |
| All 4 PRs | 107 | all lenses | 29 | +9 | -1 to +19 | 5.4 | 11 | no |
| All 4 PRs | 107 | common lenses | 20 | -4 | -12 to +5 | 4.5 | 8 | no |

README comparisons against the floor (floor taken from the common-lens discordance, item 3):

| Comparison | observed difference | discordant (common lenses) | 95% null bound | verdict |
|---|---|---|---|---|
| v3 vs v6, pfBlockerNG#3517, 28 vs 37 of 46 | +9 | 4 | 4 | exceeds (all-lens sign test p = 0.012) |
| v3 vs v5, Andaru, 42 vs 42 of 61 | +0 | 16 | 8 | within noise (all-lens sign test p = 1.000) |
| v3 vs v5, Andaru majors, 14 vs 16 of 20 | +2 | 3 | 3 | within noise (all-lens sign test p = 0.625) |
| v3 vs v5, andaru#286, 20 vs 17 of 27 | -3 | 6 | 4 | within noise (all-lens sign test p = 0.453) |
| v3 vs v5, andaru#267, 8 vs 10 of 14 | +2 | 3 | 3 | within noise (all-lens sign test p = 0.625) |
| v3 vs v5, andaru#263, 14 vs 15 of 20 | +1 | 7 | 5 | within noise (all-lens sign test p = 1.000) |

- **v3 against v6 on pfBlockerNG#3517 (28 against 37): exceeds the floor.** +9 is above both bounds (7 with all
  lenses, 4 with common lenses) and the bootstrap interval (+3 to +15) excludes zero. The excess is the `cleanup`
  lens: seven issues were found only through it, and v3 had no lens for them. With the twelve common lenses the
  difference is +2 (interval -2 to +6), which is within noise. So "a cleanup lens finds cleanup nits" is supported;
  "v6 reviews better than v3 on the shared lenses" (second pass, pre-walk, lookup rule) is not.
- **v3 against v5 on Andaru (42 against 42): within noise.** The interval is -8 to +8.
- **Andaru majors (14 against 16): within noise.** Four majors are discordant (1 against 3) with all lenses, three (1 against 2) with common lenses; bounds 4 and 3; p = 0.63.
- **Per pull request on Andaru (-3, +2, +1): within noise** (bounds 3 to 5).
- The common-lens Andaru difference of -6 (36 against 42) is also within noise (bound 8, interval -14 to +2), but it
  is the largest signal in the data after the cleanup gain and it points against v5; it deserves a repeat.

## 6. Limits

**The pairs are two versions, not two repeats.** Direction of the bias, number by number:

| Number | Bias relative to true repeats | Why |
|---|---|---|
| Whole-run Jaccard (0.67), discordant count (29) | Jaccard too low, discordance too high: noise overstated | Version effects (new lenses, new stages) add issues found by one run only. Clear on pfBlockerNG#3517: 11 discordant with all lenses, 4 with common lenses. |
| Common-lens discordance (20) and the floor built on it | Still somewhat overstated | Pre-walk, second pass, the changed shared method and displacement to new lenses (K10, K11, K13 of andaru#263) remain in it. The floor is therefore conservative on this count. |
| Same floor, opposite direction | Understated | The variance formula assumes issues are found independently. One reviewer carries several issues (compound candidates, a lens that has a good or bad run), which makes the true variance larger. The later scorers also had the earlier scoring in hand and kept its judgements, which reduces scorer disagreement that true blind repeats would show. |
| The floor as an estimate | Imprecise in both directions | It rests on one pair per pull request. A count of 16 discordant issues has a standard error of about 4, so the SD of 4.0 could be 3.5 or 4.5. |
| Same-lens Jaccard (0.45) | Too low | Version effects on the lens (outside-lens rule, pre-walk), displacement to new lenses, and scorer differences in crediting a lens (for example andaru#267 K14: `test-honesty` and `project-rules` are partial in v3 and listed as finders in v5). Pure repeat agreement per lens is probably higher than 0.45, though not near 1. |
| Common-lens version difference (+2, -6) | Biased against the later version | Issues the new lenses took over count as losses for the common lenses. |
| Redundancy recurrence (61% / 85% / 100%) | One-lens figure too low in the later-to-earlier direction | Includes issues whose only lens did not exist in v3; the common-lens rows (71%, 77%) are the better estimate. |
| Non-key recurrence (92%) | Too high | The later runs have more lenses and more candidates (367 against 278 distinct), and the mapping was made by a scorer looking for matches. |

**What a proper measurement needs** (detect a difference of 5 key issues in 61, two-sided 5%, 80% power):

- Variance of the found count of one run: sum over issues of p(1-p). Its unbiased estimate from one pair is half
  the discordant count: 16 / 2 = 8.0 (common lenses) or 18 / 2 = 9.0 (all lenses) on Andaru. SD of one run about 3.
- Runs of the same version are independent, so the difference of two means of n runs has variance 2 x 9.0 / n.
- Requirement: 5 >= (1.96 + 0.84) x sqrt(2 x 9.0 / n), so n >= 2.8^2 x 2 x 9.0 / 5^2 = 141.1 / 25 = 5.6: **6 runs
  per version** on the three Andaru pull requests if issues were independent.
- Issues are not independent (see above). With the variance inflated by 1.5 to 2, n = 8.5 to 11.3: **9 to 12 runs
  per version**. Plan for about 10 per version, that is 20 runs of the three pull requests (60 pull-request reviews,
  about 900 lens reviewers at 15 lenses).
- Before comparing versions, 5 identical repeats of one version on the three pull requests would measure the
  run variance directly (10 pairs, and a variance estimate with 4 degrees of freedom) and replace the assumption above.
- More pull requests help in the same way as more repeats only if the effect scales with the key: on 6 pull
  requests with about 122 key findings, the same relative effect (10 issues) needs half the repeats (about 5 per
  version). To claim the result for pull requests in general, not for these three, the number of pull requests
  matters more than the repeats: the per-PR differences here (-3, +2, +1 with all lenses; -4, +1, -3 with common
  lenses) are too few to estimate the spread between pull requests, and 8 to 10 pull requests with 3 to 4 repeats
  per version would be the smallest sound design.

Script output for the arithmetic:

- Andaru, common lenses: discordant 16; single-run variance 8.0 x 1.0 = 8.0 (SD 2.8); runs per version for 80% power, two-sided 5%, difference 5: (2.8^2 x 2 x 8.0) / 5^2 = 5.0, round up to 6
- Andaru, common lenses: discordant 16; single-run variance 8.0 x 1.5 = 12.0 (SD 3.5); runs per version for 80% power, two-sided 5%, difference 5: (2.8^2 x 2 x 12.0) / 5^2 = 7.5, round up to 8
- Andaru, common lenses: discordant 16; single-run variance 8.0 x 2.0 = 16.0 (SD 4.0); runs per version for 80% power, two-sided 5%, difference 5: (2.8^2 x 2 x 16.0) / 5^2 = 10.0, round up to 11
- Andaru, all lenses: discordant 18; single-run variance 9.0 x 1.0 = 9.0 (SD 3.0); runs per version for 80% power, two-sided 5%, difference 5: (2.8^2 x 2 x 9.0) / 5^2 = 5.6, round up to 6
- Andaru, all lenses: discordant 18; single-run variance 9.0 x 1.5 = 13.5 (SD 3.7); runs per version for 80% power, two-sided 5%, difference 5: (2.8^2 x 2 x 13.5) / 5^2 = 8.5, round up to 9
- Andaru, all lenses: discordant 18; single-run variance 9.0 x 2.0 = 18.0 (SD 4.2); runs per version for 80% power, two-sided 5%, difference 5: (2.8^2 x 2 x 18.0) / 5^2 = 11.3, round up to 12

## 7. Non-key findings judged real in the earlier run that recur in the later run

The v5 tsv files have an `in_v3` column naming the earlier row each filter entry matches. A v3 non-key row judged
`real` counts as recurring when any v5 row names it. The v6 scoring of pfBlockerNG#3517 says only that v3 judgements
were kept "where the same finding existed in v3" and gives no row mapping, so that pull request is skipped.

Reading: 57 of 62 (92%) recur, 56 of them judged real again (andaru#263 D38 recurs as `valid-decline`). The
SCORING files state the same counts for #286 (28 of 31) and #263 (22 judged real again). Real findings outside
the key recur at least as often as key findings (86% earlier to later).

| PR | earlier-run non-key rows judged real | named in an `in_v3` cell of the later tsv | share | of those, judged real again | not named |
|---|---|---|---|---|---|
| andaru#286 | 31 | 28 | 28/31 = 90% | 28 | N61, N67, N79 |
| andaru#267 | 7 | 6 | 6/7 = 86% | 6 | D82 |
| andaru#263 | 24 | 23 | 23/24 = 96% | 22 | D33 |
| Andaru total | 62 | 57 | 57/62 = 92% | 56 | |
| pfb#3517 | 20 | not stated | skipped | - | the v6 tsv has no `in_v3` column and SCORING.md gives no mapping |

## Method

- One Python script (below) reads the scoring files and prints every table. It asserts the found counts the
  SCORING files state (28 and 37; 20, 17; 8, 10; 14, 15), the key sizes (46 and 61) and the 20 Andaru majors.
- Only `found` counts; `partial` and `mention` are not found.
- Lens names: full names in the tsv files; two-letter codes in the v3 SCORING files (SC, CC, RS, FP, II, EC, SE, CV
  or CL, TH, TS, LL, PR); filter codes in v5 (#286: CVC, CLN, CON, EXT, FP, II, LL, PR, RES, SEC, SIB, ST, UI, TS,
  TH; #267: claims, cleanup, conc, ext, fail, inter, local, rules, res, sec, sib, state, t-hon, t-snd, ui; #263:
  CVC, CLN, CON, EXT, FAIL, INT, LOG, RULE, RES, SEC, SIB, STATE, TH, TS, UI); `MERGED.md` prefixes in v6 (cvc, cln,
  con, ext, fp, ii, ll, pr, res, sec, sib, st, th, ts, ui). All are mapped to the full names.
- Which lens carried which issue: for pfBlockerNG v3 and v6 and for Andaru v3, the per-lens table of the SCORING
  file ("Pool found" or "Key found" column), which counts found hits only. For Andaru v5, which has no per-lens
  table for the common lenses, the "v5 lenses" column of the key table.
- Majors: pfBlockerNG I4, I5, I12, I14; Andaru the CodeRabbit severity Major (11, 6, 3).
- Sign test: exact two-sided binomial test on the discordant issues (McNemar's exact test).
- Bootstrap seed 20261202, 20,000 draws.

## Rows interpreted

1. The tsv `lenses` column was not used for lens attribution where a per-lens table exists, because it also names
   lenses whose hit was partial (andaru#267 K4: concurrency and claims-vs-code; andaru#263 K6: local-logic) and
   omits one that the table credits (andaru#286 K17: state-consistency). The tables are the scorers' own count of
   found hits.
2. Andaru v5, notes dropped from the lens list as not a found hit: #286 K21 (CON15 partial, TH28 a test gap),
   K19 (TH3 a mention), K14 and K25 (TH14 "leak path", in the tsv only); #267 K4 (state and sib, outside-lens
   notes).
3. andaru#286 v5 K25 ("among F07's lenses"): attributed to `resources` (C7, "truncation happens before
   redaction") and `security` (C6 item 1), the two lens reports of that run that state the cut before redaction.
   The other F07 lenses are credited with K14 only. Whole-run counts do not depend on this.
4. andaru#286 v5 entry S14 covers K3, K15 and K4: K3 is credited to `external-contracts` (EXT12) and K15 to
   `claims-vs-code` (CVC9), as the key table has them.
5. andaru#263 v5 K6 and K15: the key table marks one lens "(full)" and lists others with a narrower case (K6:
   local-logic, security, state-consistency for the /0 case; K15: failure-paths for the failed request only). The
   main tables credit every listed lens, since the scorer lists them as finders. The strict reading credits only
   the "(full)" lens; its effect is given under items 2 and 3 (run the script with `--strict`).
6. andaru#267 K14: v3 scores test-honesty and project-rules as partial (missing test only); v5 lists `t-hon C2`
   and `rules C2` among the finders. Taken as written; it may be a scorer difference, not a lens difference.
7. pfBlockerNG v6 I20 is called "borderline" by the scorer and I13 rests on a probe of the sibling case; both are
   counted as found, as the scorer did.
8. Item 7 matches rows by the ids in `in_v3` cells (pattern `D<n>` or `N<n>`), including cells such as "D47 in
   part" and "D38 (comment angle, real there)".

## Script

```python
#!/usr/bin/env python3
"""Run-to-run noise estimate from existing lens scoring files. Reads only; prints markdown."""
import csv, math, random, re, sys
from collections import Counter, defaultdict
from itertools import product

R = "/root/git/ai-harness-settings/docs/review-lens-experiments/runs/"
COMMON = ["claims-vs-code", "concurrency", "external-contracts", "failure-paths",
          "internal-interactions", "local-logic", "project-rules", "resources", "security",
          "state-consistency", "test-honesty", "test-soundness"]
NEW = ["cleanup", "sibling-parity", "ui-behaviour"]
CODE = {  # every short code used by the v5 key tables -> lens
    "CVC": "claims-vs-code", "CLAIMS": "claims-vs-code", "CLN": "cleanup", "CLEANUP": "cleanup",
    "CON": "concurrency", "CONC": "concurrency", "EXT": "external-contracts",
    "FP": "failure-paths", "FAIL": "failure-paths", "II": "internal-interactions",
    "INT": "internal-interactions", "INTER": "internal-interactions", "LL": "local-logic",
    "LOG": "local-logic", "LOCAL": "local-logic", "PR": "project-rules", "RULE": "project-rules",
    "RULES": "project-rules", "RES": "resources", "SEC": "security", "SIB": "sibling-parity",
    "ST": "state-consistency", "STATE": "state-consistency", "TH": "test-honesty",
    "T-HON": "test-honesty", "TS": "test-soundness", "T-SND": "test-soundness", "UI": "ui-behaviour"}


def lens_table(path, header):
    """issue -> set(lens) from a SCORING per-lens table (found hits only)."""
    out, on = defaultdict(set), False
    for line in open(path):
        if line.startswith("## "):
            on = header in line
        if on and line.startswith("|"):
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            name = cells[0].split(" (")[0]
            if name in COMMON + NEW:
                for i in re.findall(r"\b[IK]\d+\b", cells[2]):
                    out[i].add(name)
    return dict(out)


def v5(spec):
    """'K1: EXT II; K2: ...' -> issue -> set(lens)."""
    out = {}
    for part in spec.split(";"):
        k, codes = part.split(":")
        out[k.strip()] = {CODE[c] for c in codes.split()}
    return out


# v5 found hits, transcribed from section 1 of each SCORING-v5-<n>.md (see "Rows interpreted").
V5 = {
    "286": v5("K1: EXT II CLN PR TS; K2: CVC FP II LL PR TH; K3: EXT; K6: CVC CLN EXT FP LL PR SIB ST;"
              "K8: CVC EXT FP SEC; K9: CVC CON FP II LL RES ST UI; K10: EXT LL; K12: CVC EXT SIB;"
              "K14: CVC EXT FP LL PR RES SEC SIB; K15: CVC; K18: CON FP LL RES ST; K19: CLN;"
              "K20: CON ST; K21: ST; K24: CVC EXT LL SIB; K25: RES SEC; K29: CLN PR SIB"),
    "267": v5("K2: CONC T-HON T-SND; K3: CLAIMS CONC EXT FAIL INTER LOCAL SEC STATE;"
              "K4: FAIL UI RULES CLAIMS; K5: EXT; K7: T-SND; K8: CLAIMS; K9: CLAIMS;"
              "K10: EXT LOCAL SEC; K12: UI; K14: INTER SIB T-SND T-HON RULES"),
    "263": v5("K1: LOG SIB; K2: CVC INT LOG STATE; K3: CON FAIL STATE; K4: CVC EXT LOG STATE UI;"
              "K5: FAIL LOG; K6: EXT LOG SEC STATE; K7: CVC; K9: UI; K10: UI; K11: UI; K12: UI;"
              "K14: CVC LOG UI; K15: UI FAIL; K19: CVC; K20: TH SIB"),
}
STRICT = "--strict" in sys.argv  # drop the lenses the scorer marked as narrower than "(full)"
if STRICT:
    V5["263"]["K6"] = {"external-contracts"}
    V5["263"]["K15"] = {"ui-behaviour"}

PRS = {  # name: (key ids, majors, earlier run, later run)
    "pfb#3517": ([f"I{i}" for i in range(1, 49) if i not in (22, 39)], {"I4", "I5", "I12", "I14"},
                 lens_table(R + "pfb3517-v3/SCORING.md", "Per-lens table"),
                 lens_table(R + "pfb3517-v6/SCORING.md", "Per lens")),
    "andaru#286": ([f"K{i}" for i in range(1, 30) if i not in (26, 28)],
                   {f"K{i}" for i in list(range(1, 11)) + [25]},
                   lens_table(R + "andaru-v3/SCORING-286.md", "Per-lens table"), V5["286"]),
    "andaru#267": ([f"K{i}" for i in range(1, 15)], {"K3", "K5", "K6", "K8", "K10", "K14"},
                   lens_table(R + "andaru-v3/SCORING-267.md", "Per-lens table"), V5["267"]),
    "andaru#263": ([f"K{i}" for i in range(1, 21)], {"K2", "K6", "K9"},
                   lens_table(R + "andaru-v3/SCORING-263.md", "Per-lens table"), V5["263"]),
}
EXPECT = {"pfb#3517": (28, 37), "andaru#286": (20, 17), "andaru#267": (8, 10), "andaru#263": (14, 15)}
for pr, (key, maj, a, b) in PRS.items():  # self-check against the counts the SCORING files state
    assert (len(a), len(b)) == EXPECT[pr], (pr, len(a), len(b))
    assert set(a) <= set(key) and set(b) <= set(key) and maj <= set(key), pr
assert sum(len(v[0]) for v in PRS.values()) == 46 + 61
assert sum(len(v[1]) for k, v in PRS.items() if k.startswith("andaru")) == 20

GROUPS = {"pfb#3517": ["pfb#3517"], "andaru#286": ["andaru#286"], "andaru#267": ["andaru#267"],
          "andaru#263": ["andaru#263"], "Andaru (3 PRs)": ["andaru#286", "andaru#267", "andaru#263"],
          "All 4 PRs": list(PRS)}


def cells(prs, only=None, majors=False):
    """(both, early-only, late-only, neither) over the PRs; `only` restricts hits to those lenses."""
    c = Counter()
    for pr in prs:
        key, maj, a, b = PRS[pr]
        for i in key:
            if majors and i not in maj:
                continue
            x = bool(a.get(i, set()) & set(only)) if only else i in a
            y = bool(b.get(i, set()) & set(only)) if only else i in b
            c[(x, y)] += 1
    return c[(True, True)], c[(True, False)], c[(False, True)], c[(False, False)]


def pct(a, b):
    return f"{a}/{b} = {100 * a / b:.0f}%" if b else "-"


def jac(bo, e, l):
    return f"{bo / (bo + e + l):.2f}" if bo + e + l else "-"


def mcnemar(e, l):
    """Exact two-sided sign test on the discordant issues."""
    n, k = e + l, min(e, l)
    return min(1.0, 2 * sum(math.comb(n, i) for i in range(k + 1)) / 2 ** n) if n else 1.0


def agree_table(title, only=None, majors=False):
    print(f"\n**{title}**\n")
    print("| PR | n | both | only earlier | only later | neither | Jaccard | earlier recall | later recall |"
          " union recall | earlier share of union | later share of union | later - earlier | sign test p |")
    print("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for g, prs in GROUPS.items():
        bo, e, l, ne = cells(prs, only, majors)
        n, u = bo + e + l + ne, bo + e + l
        print(f"| {g} | {n} | {bo} | {e} | {l} | {ne} | {jac(bo, e, l)} | {pct(bo + e, n)} | {pct(bo + l, n)} |"
              f" {pct(u, n)} | {pct(bo + e, u)} | {pct(bo + l, u)} | {l - e:+d} | {mcnemar(e, l):.3f} |")


print("## 1. Whole-run agreement")
agree_table("All key issues, all lenses of each run")
agree_table("Majors only", majors=True)

print("\n## 2. Same-lens agreement (12 common lenses)")
print("\nCell = both / only earlier / only later (Jaccard). Sets are the key issues the lens's own candidates carried.\n")
print("| Lens | " + " | ".join(PRS) + " | Total b/e/l | Jaccard | earlier n | later n |")
print("|---|" + "---|" * (len(PRS) + 4))
tot = Counter()
lens_tot = {}
for lens in COMMON:
    row, t = [], Counter()
    for pr, (key, maj, a, b) in PRS.items():
        A = {i for i in key if lens in a.get(i, ())}
        B = {i for i in key if lens in b.get(i, ())}
        bo, e, l = len(A & B), len(A - B), len(B - A)
        t.update(b=bo, e=e, l=l)
        row.append(f"{bo}/{e}/{l} ({jac(bo, e, l)})")
    tot.update(t)
    lens_tot[lens] = t
    print(f"| {lens} | " + " | ".join(row) + f" | {t['b']}/{t['e']}/{t['l']} | {jac(t['b'], t['e'], t['l'])} |"
          f" {t['b'] + t['e']} | {t['b'] + t['l']} |")
print(f"| **all 12** | " + " | ".join(
    "{}/{}/{} ({})".format(*x, jac(*x)) for x in (
        tuple(sum(len(s) for s in parts) for parts in zip(*[
            ({i for i in key if lens in a.get(i, ())} & {i for i in key if lens in b.get(i, ())},
             {i for i in key if lens in a.get(i, ())} - {i for i in key if lens in b.get(i, ())},
             {i for i in key if lens in b.get(i, ())} - {i for i in key if lens in a.get(i, ())})
            for lens in COMMON])) for key, maj, a, b in PRS.values())) +
      f" | {tot['b']}/{tot['e']}/{tot['l']} | {jac(tot['b'], tot['e'], tot['l'])} |"
      f" {tot['b'] + tot['e']} | {tot['b'] + tot['l']} |")
pe = tot['b'] + tot['e']
pl = tot['b'] + tot['l']
print(f"\nLens-issue pairs (12 lenses x 107 key issues = {12 * 107} cells): carried in both runs {tot['b']},"
      f" earlier only {tot['e']}, later only {tot['l']}.")
print(f"A pair carried in the earlier run is carried again by the same lens in the later run in {pct(tot['b'], pe)};"
      f" the reverse direction {pct(tot['b'], pl)}.")

print("\n## 3. Common-lens-only run comparison")
agree_table("All key issues, hits carried by at least one of the 12 common lenses", only=COMMON)
agree_table("Majors only, common lenses", only=COMMON, majors=True)
print("\n| PR | later - earlier, all lenses | later - earlier, common lenses only | removed by excluding new lenses |"
      " issues found in later run only through new lenses |")
print("|---|---|---|---|---|")
for g, prs in GROUPS.items():
    bo, e, l, ne = cells(prs)
    bo2, e2, l2, ne2 = cells(prs, COMMON)
    onlynew = [f"{i}" for pr in prs for i in PRS[pr][0]
               if i in PRS[pr][3] and not PRS[pr][3][i] & set(COMMON)]
    print(f"| {g} | {l - e:+d} | {l2 - e2:+d} | {(l - e) - (l2 - e2):+d} | {len(onlynew)}"
          f"{' (' + ', '.join(onlynew) + ')' if len(prs) == 1 and onlynew else ''} |")

print("\n## 4. Redundancy: lenses per found issue")
print("\n| Run | found | 1 lens | 2 | 3 | 4+ | mean | 1-lens share |")
print("|---|---|---|---|---|---|---|---|")
bucket = lambda k: min(k, 3)
rec = {"earlier": Counter(), "later": Counter(), "earlier-common": Counter(), "later-common": Counter()}
for label, idx in (("earlier", 2), ("later", 3)):
    for g, prs in GROUPS.items():
        ks = [len(PRS[pr][idx][i]) for pr in prs for i in PRS[pr][idx]]
        c = Counter(min(k, 4) for k in ks)
        print(f"| {label}, {g} | {len(ks)} | {c[1]} | {c[2]} | {c[3]} | {c[4]} | {sum(ks) / len(ks):.2f} |"
              f" {100 * c[1] / len(ks):.0f}% |")
    for pr, v in PRS.items():
        this, other = v[idx], v[5 - idx]
        for i, ls in this.items():
            rec[label][(bucket(len(ls)), i in other)] += 1
            cl = ls & set(COMMON)  # both sides restricted to common lenses
            if cl:
                rec[label + "-common"][(bucket(len(cl)), bool(other.get(i, set()) & set(COMMON)))] += 1
print("\nChance of being found again in the other run, by number of finding lenses (all 4 PRs):\n")
print("| Direction | 1 lens | 2 lenses | 3 or more | all |")
print("|---|---|---|---|---|")
names = {"earlier": "found in earlier, refound in later (all lenses)",
         "later": "found in later, refound in earlier (all lenses)",
         "earlier-common": "earlier to later, common lenses on both sides",
         "later-common": "later to earlier, common lenses on both sides"}
for k, c in rec.items():
    row = [pct(c[(n, True)], c[(n, True)] + c[(n, False)]) for n in (1, 2, 3)]
    y = sum(v for (n, f), v in c.items() if f)
    print(f"| {names[k]} | " + " | ".join(row) + f" | {pct(y, sum(c.values()))} |")
pool = Counter()
for k in ("earlier", "later"):
    pool.update(rec[k])
print("| both directions pooled (all lenses) | " + " | ".join(
    pct(pool[(n, True)], pool[(n, True)] + pool[(n, False)]) for n in (1, 2, 3)) + " | |")

print("\n## 5. Noise floor")
random.seed(20261202)
B = 20000


def boot(prs, only=None):
    """Bootstrap over key issues within PR: percentile interval of (later - earlier)."""
    pairs = {}
    for pr in prs:
        key, maj, a, b = PRS[pr]
        pairs[pr] = [((bool(a.get(i, set()) & set(only)) if only else i in a),
                      (bool(b.get(i, set()) & set(only)) if only else i in b)) for i in key]
    ds = sorted(sum(y - x for pr in prs for x, y in random.choices(pairs[pr], k=len(pairs[pr])))
                for _ in range(B))
    return ds[int(.025 * B)], ds[int(.975 * B) - 1]


def null_q(n, q=.95):
    """Smallest d with P(|sum of n fair +-1| <= d) >= q: exact sign-flip null."""
    for d in range(n + 1):
        if sum(math.comb(n, k) for k in range(n + 1) if abs(2 * k - n) <= d) / 2 ** n >= q:
            return d
    return n


print("\n| PR | n | basis | discordant | observed later - earlier | bootstrap 95% of the difference |"
      " null SD = sqrt(discordant) | 95% null bound on abs difference | exceeds floor |")
print("|---|---|---|---|---|---|---|---|---|")
for g, prs in GROUPS.items():
    for basis, only in (("all lenses", None), ("common lenses", COMMON)):
        bo, e, l, ne = cells(prs, only)
        lo, hi = boot(prs, only)
        q = null_q(e + l)
        print(f"| {g} | {bo + e + l + ne} | {basis} | {e + l} | {l - e:+d} | {lo:+d} to {hi:+d} |"
              f" {math.sqrt(e + l):.1f} | {q} | {'yes' if abs(l - e) > q else 'no'} |")

print("\nREADME comparisons against the floor (floor taken from the common-lens discordance, item 3):\n")
print("| Comparison | observed difference | discordant (common lenses) | 95% null bound | verdict |")
print("|---|---|---|---|---|")
for name, prs, d, maj in (("v3 vs v6, pfBlockerNG#3517, 28 vs 37 of 46", ["pfb#3517"], 9, False),
                          ("v3 vs v5, Andaru, 42 vs 42 of 61", GROUPS["Andaru (3 PRs)"], 0, False),
                          ("v3 vs v5, Andaru majors, 14 vs 16 of 20", GROUPS["Andaru (3 PRs)"], 2, True),
                          ("v3 vs v5, andaru#286, 20 vs 17 of 27", ["andaru#286"], -3, False),
                          ("v3 vs v5, andaru#267, 8 vs 10 of 14", ["andaru#267"], 2, False),
                          ("v3 vs v5, andaru#263, 14 vs 15 of 20", ["andaru#263"], 1, False)):
    bo, e, l, ne = cells(prs, COMMON, maj)
    q = null_q(e + l)
    bo1, e1, l1, _ = cells(prs, None, maj)
    assert l1 - e1 == d, (name, l1 - e1)
    print(f"| {name} | {d:+d} | {e + l} | {q} | {'exceeds' if abs(d) > q else 'within noise'}"
          f" (all-lens sign test p = {mcnemar(e1, l1):.3f}) |")

print("\n## 6. Power arithmetic inputs")
bo, e, l, ne = cells(GROUPS["Andaru (3 PRs)"], COMMON)
bo1, e1, l1, ne1 = cells(GROUPS["Andaru (3 PRs)"])
for label, disc in (("common lenses", e + l), ("all lenses", e1 + l1)):
    var1 = disc / 2  # Var(found count of one run) = sum p(1-p) = E[discordant]/2
    for infl in (1.0, 1.5, 2.0):
        nrep = ((1.96 + 0.84) ** 2) * 2 * var1 * infl / 25
        print(f"- Andaru, {label}: discordant {disc}; single-run variance {var1:.1f} x {infl} ="
              f" {var1 * infl:.1f} (SD {math.sqrt(var1 * infl):.1f}); runs per version for 80% power,"
              f" two-sided 5%, difference 5: (2.8^2 x 2 x {var1 * infl:.1f}) / 5^2 = {nrep:.1f},"
              f" round up to {math.ceil(nrep)}")

print("\n## 7. Non-key findings judged real in the earlier run that recur in the later run")
print("\n| PR | earlier-run non-key rows judged real | named in an `in_v3` cell of the later tsv | share |"
      " of those, judged real again | not named |")
print("|---|---|---|---|---|---|")
T = [0, 0, 0]
for n in ("286", "267", "263"):
    v3 = list(csv.DictReader(open(R + f"andaru-v3/scoring-{n}.tsv"), delimiter="\t"))
    real = [r["id"] for r in v3 if r["key_id"] in ("", "-") and r["judgement"] == "real"]
    ref, refreal = set(), set()
    for r in csv.DictReader(open(R + f"andaru-v5/scoring-v5-{n}.tsv"), delimiter="\t"):
        ids = set(re.findall(r"\b[DN]\d+\b", r["in_v3"]))
        ref |= ids
        if r["own_judgement"].startswith("real"):
            refreal |= ids
    hit = [i for i in real if i in ref]
    again = sum(i in refreal for i in real)
    T[0] += len(real); T[1] += len(hit); T[2] += again
    print(f"| andaru#{n} | {len(real)} | {len(hit)} | {pct(len(hit), len(real))} | {again} |"
          f" {', '.join(i for i in real if i not in ref) or '-'} |")
print(f"| Andaru total | {T[0]} | {T[1]} | {pct(T[1], T[0])} | {T[2]} | |")
v3 = list(csv.DictReader(open(R + "pfb3517-v3/scoring.tsv"), delimiter="\t"))
print(f"| pfb#3517 | {sum(r['judgement'] == 'real' and r['pool_id'] in ('', '-') for r in v3)} |"
      " not stated | skipped | - | the v6 tsv has no `in_v3` column and SCORING.md gives no mapping |")
```
