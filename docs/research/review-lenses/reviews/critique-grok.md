# Critique of the review-lens experiments

Read-only check of `docs/research/review-lenses/`. Numbers below were recomputed from the scoring TSVs, `RULES-applied.tsv`, the v6 probe files, `NOISE-FLOOR.md`, and, for two literature claims, the HTML of arXiv 2505.17928v2 (Lu et al.) and arXiv 2509.01494v1 (SWR-Bench). The small pull-request count is ignored, as instructed.

The arithmetic in the v8 section is mostly faithful. The failures are what the headline treats as a result, what the v8 rules do to the majors, and what the literature survey promotes as a measured lever.

## Findings

### 1. error — "42 against 19, clearly" is not a measurement of the lens split

`README.md` lines 7–8 and conclusion 1 (line 300) say that, with the same model, one reviewer per lens found 42 of 61 where one full review found 19. Those two integers are in the files. They do not answer the question the first paragraph asks.

- The 42 is two different procedures that happened to tie. v3 is 12 lenses, offline, nothing executed (`runs/andaru-v5/SCORING-control.md` lines 10 and 157–161: lens found-counts 20, 8, 14). v5 is 15 lenses, lookups allowed, and on #267 a kernel probe (`SCORING-v5-267.md` lines 17–19). They are not "nearly the same lens set". That phrase is `README.md` line 95. `NOISE-FLOOR.md` lines 116–120 shows the shared twelve lenses fell from 42 to 36 on Andaru; the three new lenses made the total back up to 42, and part of that is displacement (K10 and K11 of #263 found by common lenses in v3 and only by `ui-behaviour` in v5). A tie of 42 is a composition effect, not a stable property of "lenses".
- The 19 is one reviewer running four passes (adversarial, code review, simplification, proportionality), with network, tests, mutations, and a kernel reproduction the v3 lenses were forbidden (`SCORING-control.md` lines 4 and 10). Token budget is not matched. Fifteen discovery agents against one review round cannot separate "narrow briefs help" from "more samples help". The literature survey's own rank 10 says this comparison has not been run (`literature/REPORT.md` lines 93 and 101).
- The control's model is never named in `SCORING-control.md` or the README results table. "Same model" (`README.md` lines 7 and 300) is not checkable from the record.
- Blindness failed on one of the three PRs: a control subagent on #286 saw a memory file of experiment statistics (`SCORING-control.md` line 11). The README's blind-replay paragraph (lines 70–71) does not mention it.
- The key is CodeRabbit, which the README admits (line 99) and then still uses as the numerator of "finds more defects".
- Against v3, the control found a Major the lenses only mentioned: #267 K5 (`SCORING-control.md` lines 170 and 263–265). v5 later filed it (`SCORING-v5-267.md` line 31). "The single review found nothing that the v5 lenses missed" (`README.md` line 168) is true of v5 and false of the v3 run that supplies half of the headline 42. The opening sentence does not say which.

What the comparison supports is weaker: on these three PRs, a large fan-out of Fable reviewers matched more CodeRabbit comments than one four-pass review did. It does not support "splitting is what did it".

### 2. error — The v8 rules withhold three of the four known majors, and the 67% severity agreement is mostly a relabeling

Recomputed from `runs/pfb3517-v8/RULES-applied.tsv` joined to `SCORING-recall.tsv`, using the same best-of-rows rule as `rules8.py` lines 60–73. The published cross-tabs match that script: severity 2/1/1, 2/11/2, 0/6/11 (24 of 36); report gate 13/8/5 and 3/5/2; verdicts 254 proven, 18 unproven, 15 refuted of 287; both-runs proven 128/136 = 94%, one-run 126/151 = 83%. Those counts are not the problem. The reading of them is.

The four pool majors, all confirmed and later fixed by the author:

| Pool id | Rule severity | Group | Why |
|---|---|---|---|
| I5 (M42) | major | report | Q6 intended = no |
| I12 (M2, M4) | major | note | intended = yes, so `RULES.md` lines 23–26 refuse to report it |
| I4 (M40) | minor | note | intended = yes |
| I14 (M8) | nit | note | intended = yes |

Three of four majors would have been shown only as notes. `README.md` lines 258–267 reports "13 of 16 reported issues were fixed (81%) against 8 of 13 notes (62%)" and says the rule "leans the right way". Those eight notes include I4, I12 and I14. The aggregate is carried by minors and nits. On the slice the experiment was built to care about, the rule points the wrong way. `README.md` line 306 ("sorting by importance does not work yet") is the honest conclusion; lines 279–281 ("severities that agree with the pool two times in three", "the rule leans the right way") walk it back.

The 67% is also soft. `README.md` lines 247–256 says cleanup and consequence `D` "carry no severity and are counted with nit". Of the 11 nit "agreements", only I44 and I45 have rule severity `nit`. The other nine are `cleanup` or `none` (I8, I9, I10, I19, I25, I26, I27, I28, I35). Same-word agreement is 2 major + 11 minor + 2 nit = 15 of 36 (42%), not 24 of 36. "No pool nit became major" is true and is the only sharp result in that table.

Q6 is the mechanism. `PROBE.md` lines 54–56 and `RULES.md` line 25 treat "the author wrote this down" as a veto, including for a major. I12 is the global in-flight cap: the docstring states the cap, the judges still called the missing per-source fairness a confirmed major, and the rule drops it. That is the author's text suppressing a report, which is the failure v7 claimed to be fixing (`README.md` lines 381–384), moved from discovery into the gate. Q5 is not a fact either. `README.md` lines 113 and 213 call the eight answers "factual". Q5 is a four-way harm judgement (`PROBE.md` lines 45–53) and Q8 is a guess at fix size. The fixed table computes a label from a relabelled severity judgement plus an intent veto. It does not remove model-assigned importance.

### 3. error — The survey's recall levers are the unfiltered column of one paper, and one of them disappears in that paper's own operating point

`literature/REPORT.md` lines 17–18, copied into `README.md` lines 357–358, names two measured ways to move recall: ten-run union on SWR-Bench (13.91% to 30.44%), and Lu et al., where key-bug inclusion goes from 23.70% on the raw diff to 39.26% with a fuller slice, and "line-number formatting alone" from 30.37% to 42.96%.

Checked against the papers:

- SWR-Bench's 13.91 to 30.44 is Gemini-2.5-Flash Self-Agg at n=10 (the paper's RQ3 text; Flash is the weakest PR-Review model in their Table 4, recall 13.91 against GPT-4o's 27.78). The notes name the model (`literature/notes/academic_literature.md` line 118). The README does not. Quoting the doubling as the field's lever, without the model, overstates what a repeat buys for the model these experiments actually use.
- Lu et al. Table 3, column "All" (every comment the reviewer emitted; CPI₁ sits at 5.71 to 9.77): Original Diff KBI 23.70, Parent Function 31.85, Left Flow 37.04, Full Flow 39.26. Those are the four numbers in the report. The same table under "+ Meta Reviewer" is 13.33, 20.00, 31.11, 31.11. The slice effect is real there too, and smaller in absolute points. The report presents the unfiltered column as the result.
- Lu et al. Table 8, "All" setting: No line numbers KBI 30.37 (FAR₁ 95.66), Relative 42.96 (FAR₁ 94.60), Inline 37.04. Under "+ Meta Reviewer", Relative equals No (both 17.78) and Inline is 31.11. The paper's own summary of RQ5 says inline yields the highest performance, not that a side list of line numbers adds 12 points of inclusion. `REPORT.md` line 17 and `README.md` line 357 cite the 30.37 to 42.96 jump, which is the cell that vanishes as soon as the paper's own aggregator is turned on, at a 95% false-alarm rate. The notes (`academic_literature.md` line 154) record the three "All" cells and drop the meta-reviewer rows. This is the misread. It is then listed as a lever "in order of evidence".

Two related overstatements in the same section, both contradicted by the survey's own notes:

- `README.md` line 351: recall "is 15% to 45% on every benchmark, and F1 rarely passes 25%." The notes record AACR-Bench single-shot recall of 47.11% for GPT-5.2 and 2.99% in agent mode (`academic_literature.md` line 40), MCR-Bench F1 about 0.55 (line 44, with a warning on line 74 that the task is different), and SWR functional F1 26.26% (line 15). "Every" and "rarely passes 25%" are stronger than the notes.
- `README.md` lines 381–382: PR metadata "defeated two review tools ... in 32 of 33 cases." The note (`context_and_harness.md` line 34) says that was an iteratively refined attack, and that a crude template failed. The report keeps "iteratively refined" (`REPORT.md` line 47). The README drops it, and v7's decision to hide the PR body is hung on the shortened sentence (lines 375–384).

The survey's own caveat (`README.md` lines 345–349: summarising fetch, figures not re-checked, abstracts only) is accurate. The synthesis does not stay inside it. I re-checked two of the load-bearing tables; one of the two "measured levers" is the wrong cell.

### 4. error — "Identical second run" and "recall against both together" do not mean what the files say

- `README.md` lines 238–240: of 260 findings, 129 were in both runs, 59 only in A, 72 only in B, "half of what a full fifteen-lens run reports is not reported by an identical second run." 129+59+72 = 260, and 131/260 is half. The runs are not identical. `lenses/v8/RUN.md` line 15 tells run B to walk the change from its last file to its first, and lines 216–217 of the README record that the merge itself was split because the reports did not fit one reviewer. This is the first repeat they have, and it is already a two-factor change (sampling plus file order). Calling it the noise of an identical repeat overstates how clean the 0.75 Jaccard is (`SCORING-recall.md` lines 11–14: 27 shared of a 36-issue union, which does recompute).
- `README.md` line 319: "Recall of one run against both together | 65% and 74% for the single runs, 83% for the union." `NOISE-FLOOR.md` lines 8 and 36: those are recalls against the 107-issue key (70/107 = 65%, 79/107 = 74%, 89/107 = 83%). Share of the union is 70/89 = 79% and 79/89 = 89% (the "share of union" columns on line 36). The README retitles key-recall as agreement with the other run.

The rest of the noise-floor arithmetic I checked holds: Jaccard 98/(98+48+72) = 0.45; discordant 10+19 = 29 of 107; McNemar on 1 versus 10 is 2×(1+11)/2048 = 0.0117, printed as 0.012; Andaru union 33+9+9 = 51. The floor is built from version pairs, which the document says (lines 220–227). Using it afterwards as "about four issues" to declare v8 joined (36) equal to v6 (37) is within the document's own rule. It does not make v8-versus-v6 a comparison of one change: v8 also drops the second pass, adds both v7 rules, hides attribution from the probe, reverses file order, and merges in two stages (`README.md` lines 210–217). The text says this cannot be separated (lines 235–236) and the recall table (lines 224–230) still reads as a version sequence.

### 5. error — R7 "12 of 12" counts a hit the definition excludes

`README.md` lines 74–75: `found` needs the same mechanism in a numbered candidate; a remark that was never filed is a `mention`. Line 150: the v3 run on R7 is "12 of 12, majors 5 of 5 (one only as an inventory note)". An inventory note is the thing the definition calls a mention. The perfect score is one notch above the rule used everywhere else. There is no separate R7 scoring narrative in `runs/r7/` to recover which issue, only `r7-v3-scoring.tsv`, so the contradiction is the README against itself.

### 6. weakness — "Found" is a model matching a model, and the match has moved

Answer keys: R11 is a pool of model findings with a 2-of-3 judge vote (`runs/pfb3517-v6/SCORING.md` line 3); Andaru is CodeRabbit; R7 shaped v1–v3 (`README.md` lines 97–98 and 106). Scoring is another agent that ran nothing (`SCORING-recall.md` line 3; `SCORING.md` line 7). Reviewers are Fable. Scorers are not identified as a different family. Recall is agreement inside one family, twice.

The definition is not stable across the files being compared. v6: "same mechanism in a numbered candidate" (`SCORING.md` line 8). v8: "same defect and same fix" (`SCORING-recall.md` line 3). v8 then scores I25 `found` while the note says M252's mechanism is not the key's mechanism (`SCORING-recall.md` line 70: unreachable because of how listeners are made, not because `proxy_endpoints` guarantees it). I20 is `found` in v6 on one sentence the scorer calls borderline (`SCORING.md` line 50) and `partial` in v8. I13 is `found` in v6 although the probe reproduced the plain-TCP sibling and not the DoT issue (`SCORING.md` line 140). Moving the line by one borderline nit changes v6-versus-v8, which the noise floor says is already a one-issue gap.

Versions were edited on the pulls they are scored on. v5's lenses and the outside-lens rule come from the v3 misses (`README.md` lines 115–117). v6's second pass, lookup rule and probe split come from the v5 results on the same pulls (lines 119–121). The +9 from v3 to v6 on R11 is seven cleanup nits the new lens was added to catch (`SCORING.md` lines 150–161: 7 of 10 gross gains from `cleanup`; minors net zero, one minor gained and one lost). "A lens finds what it is told to look for" (conclusion 2) is the right sentence. "v6 reviews better" is the lens being scored on the misses that caused it to be written. They say the shared-lens difference is +2 and inside noise (`NOISE-FLOOR.md` lines 209–213). The recall table still leads with 28, 37, 36.

Outside-key "real" is one scorer, often keeping the previous scorer's label (`SCORING.md` line 191; `NOISE-FLOOR.md` line 228). v6's "nothing true was refuted" (conclusion 4, `README.md` line 304) is: no pool issue was refuted, and in an 87-of-142 sample the nine refutations were the nine rows judged wrong (`SCORING.md` lines 124 and 275). The other 55 outside-key rows were not read. "Safe" is a sample plus a circular key, not a property of the probe.

### 7. weakness — The 51% precision figure is not the 19 and the 25 printed beside it

`README.md` lines 159–166 put "19 of 61", "25 real outside the key", and "51% of 89" in one table. `SCORING-control.md` lines 174–198: strict found is 19; real non-key in the recall table is 25; the precision numerator is 21 key hits (partials included) plus 24 real = 45/89 = 51%. (19+25)/89 = 49%. v3's "38% of 278" is 43 key hits including partials plus 62 real (`SCORING-control.md` line 197), not 42+62. v5's "31% of 367" does recompute: filter ids 129+104+134 = 367, and 50+23+42 = 115 key-or-real, 31%. The control cell is the one that mixes two numerators.

### 8. weakness — v8's probe does not do what the design claims, and several lenses are redundant on the only pool where that was measured

- The probe sees the claim without the author of the claim (`PROBE.md` lines 6–8). The claim still carries the finder's scenario and consequence (`MERGE.md` lines 25–29), and the merge orders entries by "what is lost if the finding is real" (lines 18–19) before the probe slices them. Attribution is hidden. The argument and a severity ranking are not. 254 of 287 rows come back `proven` (88%), 35 of 36 found pool issues included, none refuted. A checker that agrees with its own family on 88% of inputs, by re-reading, is not a precision instrument. The README says this (lines 243–245 and 281). The design still spends a stage on it.
- Reach is almost unused by the rule. `RULES.md` lines 8–15: hostile and supported produce the same severity for every consequence letter. Only latent differs. Q3 does not change the bucket whenever Q1 or Q2 is yes.
- On R11, `sibling-parity` and `ui-behaviour` added no pool issue another lens missed (`SCORING.md` line 161). `ui-behaviour` did unique work on Andaru v5 (`README.md` line 170; `SCORING-v5-263.md` lines 73 and 221). A lens that pays for itself on one repository's UI and not on a Python proxy is a scope lens, not a universal fifteenth. `cleanup` is the opposite: it is where the recall number moved, and `CLEANUP-CHECK.md` lines 191–212 shows 62 true, 5 partly true, 0 false, 17 of 21 later cleanup items reported, and 51 of 67 still present on `main`. True, and mostly not what the project did. The README's summary of the four misses as "a new helper that duplicates an existing one under a different name" (`README.md` lines 293–294) flattens three different twins (`timePtr`/`when`, `ddnsName`/`searchDomain`, and a repeated family-pair literal) into one story. Small, but it is the kind of compression the rest of the write-up also does.
- Pre-walk and the lookup rule have no measured recall effect (`README.md` lines 192–193; `SCORING.md` line 161: one online lookup across the earlier run, none of the v6 gains traced to a `read` contract or a pre-walk list). They are still in the v8 pipeline (`RUN.md` lines 10–15).
- `README.md` lines 28–43 still tell the reader to run v6 as "the latest set" after the document has made v8 current. The idea-in-one-page and the results section describe different systems.

### 9. opinion — What to do next, and whether this is worth it

Stop, in this order:

1. Stop editing lens text against R7, R11 and the three Andaru pulls. Every version from v5 on was chosen by looking at misses on the set it is then scored on. Another version here cannot be read as a result.
2. Stop adding lenses, pre-walk stages, and second-pass rituals. The shared-lens recall did not move. The new lenses either restated other lenses (R11) or bought nits (`cleanup`) and one repository's UI.
3. Stop treating the v8 rule table as a triage result. It already fails the four majors in hand. Do not tune Q5/Q6 weights on this pool either; that is the same overfit.

Do next, in this order:

1. Freeze one finder. Run it as a single broad reviewer, repeated k times, unioned, at the same token budget as fifteen lenses times two runs. Same model, same tools, same checkout, no lens text. Score with a matcher that is not that model, cached, and applied blind to both arms. That comparison decides whether the split is anything but extra samples. The survey already says the split is the least-evidenced piece (`REPORT.md` lines 66 and 101), and this experiment's own noise floor says two samples of one setup differ by several key issues. Repeats are the cheaper hypothesis and the one the 42-versus-19 design never tested.
2. Only if the split wins that comparison, keep a lens at all. Then judge each lens by the issues only it finds, on pulls that were not used to write it. A seeded corpus is the wrong first spend: it is large, and no cited study shows seeded recall predicts real recall (`REPORT.md` line 55). Seeding fifteen classes before knowing that fifteen beats five repeats will produce fifteen tuned checklists.
3. If a gate stays, delete the Q6 veto for anything the consequence question calls severe, and have a different model family run the case rather than re-read the claim. Measure the gate on majors first. Publish the cell "majors the rule would not report" next to the 81% figure. Until someone who is not the finding model judges the 235 outside-pool rows, do not file more of them and do not quote their precision.
4. For `cleanup`, search by behaviour rather than by name, as the open questions already say, and accept a high "still on main" rate as the lens working as a linter. Do not add its hits to defect recall.

I would not pursue fifteen lenses as the architecture. I would pursue "one strong reviewer, several independent times, union, then a dumb filter", because that is what the only clean pattern in this directory actually is: a second sample recovers issues the first sample missed (`SCORING-recall.md` lines 11–14: A 32, B 31, union 36; `NOISE-FLOOR.md` lines 145–150: one-lens hits recur about 60–75%, three-lens hits recur 53 of 53), and narrowing the brief has not beaten that once budget and the test-set edits are taken out. A lens split is worth one equal-budget experiment. It is not worth an eighth version.

## Judgement

The bookkeeping is careful and most of the recounted tables match the raw files. The inference is not. The headline compares a fifteen-way fan-out to one four-pass review and calls the gap the effect of narrow lenses. The v8 rules, offered as the fix for bad severity, would not report three of the four known majors and only "agree" two times in three by counting "no severity" as a nit. The literature section promotes a line-number effect that the cited paper's own meta-reviewer setting does not have. What survives is ordinary and useful: independent runs disagree, a checklist finds the class it names, and a truth check does not decide what is worth an author's time. None of that requires this lens machinery, and the experiments have not shown that the machinery beats repeating one reviewer.
