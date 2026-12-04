# Independent Critique: `docs/research/review-lenses/`

Findings are ordered by importance. Each is tagged `error` (contradicted by the research's own data or files), `weakness` (valid methodological, analytical, or design doubt), or `opinion` (judgement on direction and alternatives). All paths are relative to `/root/git/leveret/docs/research/review-lenses/`.

---

## 1. [error] v8's fixed rules suppress 3 of the 4 confirmed major defects to `note`, and `README.md` conceals it

- **Evidence:** `runs/pfb3517-v8/RULES-applied.tsv`, `runs/pfb3517-v8/rules8.py:12,25,33-35`, `runs/pfb3517-v8/probe-1-20.md:4,6,10`, `runs/pfb3517-v8/probe-21-40.md:23`, `README.md:247-267`.
- Recomputing the v8 rule outcomes on R11's four confirmed `major` issues (`I4`, `I5`, `I12`, `I14`):
  - `I5` (`M42`): `major` -> **`report`**
  - `I4` (`M40`): `minor`, `Q6=yes` -> **`note`**
  - `I12` (`M2`, `M4`): `major`, `Q6=yes` -> **`note`**
  - `I14` (`M8`): `nit` (`Q5=C`), `Q6=yes` -> **`note`**
- **75% of the confirmed major bugs (3 of 4) would not be reported to the author.** `README.md:258-267` hides this inside the aggregate `confirmed (26): 13 reported, 8 note, 5 cleanup` and concludes "The rule leans the right way".
- **Root cause:** A fatal interaction between compound merged entries (`MERGE.md`) and brittle rule parsing (`rules8.py:12,25`). On `M2`/`M4` (`I12`), `M8` (`I14`), and `M40` (`I4`), the probe explicitly answered `Q6 intended` with a qualified string stating that *only one part* was intended (`"yes, for the global cap ... (not for the lack of a per-source share)"`, `"yes, for the missing rotation only ... Nothing states the per-query lines are meant to be unthrottled"`, `"yes ... The TC case has no such evidence"`). Because `rules8.py:12` parses only the first token (`first(c[7]) == 'yes'`), any partial intent in a compound claim silently kills the whole defect.

---

## 2. [error] `README.md` mislabels R11's blind-judge verdicts as "fixed by the author" and "declined by the author"

- **Evidence:** `README.md:258-267` vs `README.md:87,90,185-186`; `runs/pfb3517-v6/SCORING.md:3`; `runs/pfb3517-v3/SCORING.md:3`.
- `README.md:258-267` titles the v8 report-or-note table **"Report or note against what the author did"**, labels the 26 `confirmed` issues **"confirmed, fixed by the author"**, labels the 10 `valid-declined` issues **"valid, declined by the author"**, and states *"Of the 16 pool issues the rules would report, 13 were fixed (81%) ... Eight issues the author fixed would have been shown only as notes."*
- The research's own definitions contradict this: R11's `confirmed` (32) and `valid_declined` (14) are **2-of-3 blind-judge verdicts** from an earlier multi-model study (`README.md:87,185-186`; `pfb3517-v6/SCORING.md:3`), not author actions. `README.md:90` explicitly notes that the Python listener reviewed in R11 was replaced before the PR merged.

---

## 3. [error] v8's "claims-only" probe is not blinded: `CLAIMS.md` leaks multiplicity 100% of the time, severity order, and prior execution

- **Evidence:** `lenses/v8/MERGE.md:18-19,25-29`; `lenses/v8/PROBE.md:6-8`; `runs/pfb3517-v8/CLAIMS.md:3,20,32,57,61`; `runs/pfb3517-v8/SOURCES.md`; `runs/pfb3517-v8/RULES-applied.tsv`.
- `PROBE.md:6-7` and `README.md:211-212` claim the probe sees only the claim, not how many reviewers reported it, how sure they were, or why they believed it. Checking the actual v8 artifacts disproves this in three ways:
  1. **100% multiplicity leak:** Recomputed across all 260 entries of `CLAIMS.md` joined with `SOURCES.md`, **129 of 129 (100.0%)** entries reported by both Run A and Run B contain the marker `"Further detail:"` (where the merger appended the second run's wording), whereas **0 of 131 (0.0%)** single-run entries contain it.
  2. **Explicit severity-order leak:** `MERGE.md:18-19` orders entries by *"what is lost if the finding is real and ignored, then by reach, then by how many reports state it independently"*. `CLAIMS.md:3` literally tells the probe: `Order: loss if real and ignored, then reach.` Probes then receive contiguous 20-entry slices (`M1-M20` holds 6 of the 15 rule majors; `M221-M260` holds 31 of the 32 cleanup entries). Every probe knows whether its slice is high-severity or tail/cleanup before reading a line of code.
  3. **Execution and confidence leaks:** **27 of 260** entries in `CLAIMS.md` retain prior execution results or confidence qualifiers (e.g., `M3`: *"Ran with `tempfile.tempdir` at a missing directory..."*; `M5`: *"Ran `--module-dir /nonexistent`..."*; `M9`/`M10`: *"from memory"*).

---

## 4. [weakness] The headline "42 vs 19" comparison is confounded by a 12–15× compute disparity and different task modes

- **Evidence:** `README.md:7-8,152-169,300`; `briefs/round-brief-andaru-286.md:3-6,29-31`; `runs/andaru-v5/SCORING-control.md:10,202`; `literature/REPORT.md:101`.
- `README.md:7-8` and conclusion #1 (`README.md:300`) claim: *"Narrow reviewers find more than one broad reviewer, with the same model: 42 against 19 on Andaru."*
- That compares **12–15 dedicated discovery-only agent sessions** (and 76 agent sessions in v8) against **one** review-round session that also spent budget triaging, writing code fixes, and writing regression tests (`SCORING-control.md:10`).
- Because no equal-token or equal-invocation generalist baseline was ever run (e.g., running one strong general reviewer 5–10 times independently and taking the union), the experiment cannot separate **"narrow lenses help"** from **"spending 12× more inference and never filtering finds more"**. Even `literature/REPORT.md:101` admits the lens architecture is *"the least-evidenced part of the reader's design"* and that an equal-token generalist comparison is the decisive missing experiment.
- Meanwhile, precision favors the control: 51% key-or-real overall—and **69%** (44 of 64) excluding its 25 simplification/proportionality remarks (`SCORING-control.md:202`)—against 38% for v3 and 31% for v5 (`README.md:166`).

---

## 5. [error] Five additional factual, arithmetic, and staleness errors across `README.md`, `RUN.md`, and `NOISE-FLOOR.md`

1. **`ui-behaviour` sole hits miscounted (`README.md:170`):** States `ui-behaviour` found **six** key findings that no other v5 lens had. Recomputed from `runs/andaru-v5/SCORING-v5-286.md:92` (0), `SCORING-v5-267.md:81` (1: `K12`), `SCORING-v5-263.md:101` (4: `K9–K12`), and `runs/NOISE-FLOOR.md:110-113,119`: the total is **5**. The sixth new-lens-only hit on Andaru was `#286 K19` from `cleanup`.
2. **"Single review found nothing v5 missed" overstated (`README.md:168`):** True only for the CodeRabbit key. `runs/andaru-v5/SCORING-v5-263.md:223` explicitly notes the control's new real finding (`finding 11`, nested-path test defect) is absent from v5; `#267 finding 6` (mutation-proven test gap, `SCORING-control.md:73,179`) is also absent from v5's three new real findings (`SCORING-v5-267.md:189`).
3. **v8 severity agreement inflated by counting `cleanup` and `none` as `nit` (`README.md:247-256`):** Claims "24 of 36 agree (67%)". Recomputed from `RULES-applied.tsv` + `SCORING-recall.tsv`, exact severity agreement (`major`/`minor`/`nit`) is **15 of 36 (42%)**: `major->major` 2, `minor->minor` 11, `nit->nit` 2. The other 9 "agreements" are 6 `cleanup` rows (no severity) and 3 `none` rows (`Q5=D`, *"nothing that a user, an operator or a later change would meet"*). In addition, `rules8.py:66` scores each multi-entry pool issue by taking the **maximum** severity across its `M` entries, inflating apparent agreement.
4. **Same-lens agreement misquoted in `lenses/v8/RUN.md:29`:** States *"two reviewers with the same lens and the same text agree on about two findings in three."* `runs/NOISE-FLOOR.md:74` actually found a same-lens Jaccard of **0.45** (98 shared vs 120 single-run; 67% is only the asymmetric `98/146` earlier-to-later conditional, while the reverse is `98/170 = 58%`). On v8's actual identical repeat across all findings, agreement is **50%** (129 of 260, `README.md:238`).
5. **Contradicted noise-floor claim and stale `README.md` sections:** `README.md:29,43,45` still call **v6** "the latest set" and `README.md:313` still says *"No identical repeat exists"* despite v8 Run A vs Run B being reported at `README.md:208-245`. Substantively, `runs/NOISE-FLOOR.md:89,227` claimed its R11 common-lens discordance (4 issues, Jaccard 0.87) *overstated* pure repeat noise—yet v8's actual identical repeat on R11 (`runs/pfb3517-v8/SCORING-recall.md:13-14`) produced **9 discordant issues** (Jaccard 0.75, more than double), showing the true noise floor is wider than estimated.

---

## 6. [weakness] Methodological flaws: circular keys, same-family non-blind scoring, in-sample tuning, and confounded versions

- **Circular, bot-built answer keys (`README.md:84-88,99`):** R7 and R11 keys come from earlier multi-model AI reviews; Andaru's key is CodeRabbit alone. Evaluating an LLM reviewer against LLM-generated keys measures agreement with shared AI failure modes and nitpick habits, not ground-truth defects maintainers care about.
- **Same-family scoring and non-blindness (`README.md:73,125,271`; `NOISE-FLOOR.md:228`; `pfb3517-v6/SCORING.md:191`):** Claude Fable 5.2 generates the candidates, probes them (proving 88% in v8, 87% in v6), and scores them by reading without running code. Later scorers had earlier scoring files in hand and reused prior judgements (`NOISE-FLOOR.md:228`), artificially suppressing variance and anchoring cross-version comparisons.
- **In-sample prompt tuning (`README.md:97,106,115-121`):** v1–v3 were shaped by R7; v5 was built specifically from v3's misses on R11 and Andaru; v6 was built from v5's misses on Andaru—and then all were evaluated on R11 and Andaru. Per `literature/REPORT.md:57`, PRs whose misses shaped the prompts are a development set, not a test set.
- **Confounded version jumps (`README.md:104-114,235-236`):** Every version from v5 to v8 bundles 3–6 changes simultaneously. v8 combines v7's PR-body withholding and tool-claim rule with removing "argue the opposite", doubling runs, reversing file order in Run B, a claims-only probe, and fixed rules. When single-run v8 recall on R11 dropped 5–6 issues below v6 (31–32 vs 37), it became impossible to distinguish whether removing the second pass, stripping the PR body, or sampling noise caused the loss.
- **Lenient and inconsistent "found" credit (`pfb3517-v6/SCORING.md:10`; `NOISE-FLOOR.md:318-319`; `rules8.py:66-70`):** Compound candidates count once per pool issue; borderline hits (`I13` probed only on plain TCP, not DoT; `I20` resting on one sentence) are credited as `found`; and `rules8.py` credits a pool issue with the *best* verdict/severity/gate across all matching `M` entries.

---

## 7. [weakness] Design of v8: unusable cost and volume, redundant lenses, toothless probe, and brittle rules

- **Unsustainable cost and output volume (`runs/pfb3517-v8/SOURCES.md`, `RULES-applied.tsv`, `README.md:216-220,269-270`):** Reviewing just the 1,870-line Python slice of one PR took **76 agent invocations** (30 scouts, 30 lens reviewers, 3 merge passes because 1 MB of reports overflowed one merge context, and 13 probe agents). It produced **658 raw candidates -> 260 merged claims -> 287 probe rows -> 109 `report` entries + 131 `note` entries + 32 `cleanup` entries = 272 non-refuted items**. Dumping 109 "reported" findings (of which only 13 are confirmed pool issues and 91 are unjudged extras) on an author is unusable in real review—especially when 3 of 4 majors are missing from those 109.
- **Discovery-without-proof + truth-only probe solves the wrong problem (`COMMON.md:57-60`; `README.md:197,242-244`):** Encouraging 30 reviewers to file every suspicion floods the pipeline with true-but-trivial observations. The probe then marks **88% `proven`** (`254/287`) and refutes only **5.2%** (`15/287`), because factual truth ("does this code path exist?") barely filters LLM review noise.
- **Severe lens overlap (`pfb3517-v6/SCORING.md:230-249`; `runs/pfb3517-v8/SOURCES.md`):** On R11 v6, **9 of 15 lenses** (`ui-behaviour`, `sibling-parity`, `failure-paths`, `internal-interactions`, `state-consistency`, `concurrency`, `security`, `external-contracts`, `project-rules`) found **zero** pool issues uniquely. In v8 `SOURCES.md`, single defects like `M8` are filed 12 times across 8 lenses and `M26` 10 times across 6 lenses.
- **Unproven stages and redundant rule columns:**
  - `PREWALK.md` scouts and `external-contracts` lookups have **zero measured recall benefit** on R11 and only 1 key hit across 3 Andaru PRs (`README.md:171,193,405`).
  - In `lenses/v8/RULES.md:10-15`, `Reach default or supported` and `Reach hostile` have **identical** severity rows (`A->major, B->minor, C->nit, D->none`), making `Q3 hostile` redundant except to separate `hostile` from `latent`.
  - `Q4 product` is used only for small-fix `nit`s (`RULES.md:26`), so test-code `minor`s are always reported regardless of whether maintainers want them.
- **Missing pieces:** No cross-model probe (same model family proposes and validates), no diff-based lens routing (running all 15 lenses twice even when UI or concurrency is absent), no splitting of compound claims before `Q6`, and no external human triage of the 235 outside-pool rows (only 4 rows on Andaru were ever triaged externally, `README.md:272-274`).

---

## 8. [weakness] Literature survey: misread metrics, unverified sources, and self-contradictory adoption

- **Misread SWR-Bench severity (`literature/REPORT.md:25` vs `literature/notes/triage_and_verification.md:139-140,158`):** `REPORT.md:25` states SWR-Bench *"had its judge assign severity on a 1-10 scale and found severity agreement the lowest of all judged dimensions."* The underlying note (`triage_and_verification.md:139`) admits *"SWR-Bench has no dedicated severity judge; this is its closest proxy"*—it was a holistic 1–10 review-quality score (`LLM-Score-Judge`), and the severity quote came from an unverified search snippet (`:140`). Moreover, `triage_and_verification.md:158` states *"No study found measuring human inter-rater agreement on severity of code review findings"*, directly contradicting `REPORT.md:25`'s citation of Tufano et al.'s weighted kappa `0.315`.
- **Adopting a prompt rule from a paper that showed prompt rules fail (`README.md:377-380`; `lenses/v8/COMMON.md:37-44`):** `Trusting the Tool` (`literature/notes/context_and_harness.md:65,156`) specifically found that **prompt instructions did not reliably reduce deference** to tool assurances (the best instruction failed to replicate) and that only separate-call verification worked. v7/v8 nevertheless responded by adding a prompt instruction.
- **Over-extrapolating an adversarial CVE attack to normal PRs (`README.md:381-384` vs `context_and_harness.md:33-34`):** `When AI Agrees Too Much` defeated Claude Code and CodeRabbit in 32/33 cases using an *iteratively refined adversarial metadata attack* on CVEs (crude templates failed). Meanwhile, `ContextCRBench` (67,910 real PRs, `context_and_harness.md:33`) found that PR descriptions and issues nearly doubled closed-model F1 on judging whether a hunk needs a comment (`36.08 -> 64.37`). Withholding PR bodies from 12 of 15 lenses on ordinary PRs is unsupported and may have contributed to v8's single-run recall drop (37 -> 31–32).
- **Unverified summaries treated as architecture mandates (`README.md:345-349`):** The README candidly admits pages were read through a summarising fetch tool, no figure was checked against source tables, several papers were abstract/excerpt-only, and some arXiv IDs could not be verified—yet v7 and v8 immediately rebuilt the pipeline around those summaries. Also, PoC/crash-oracle security results (`AnyPoC`, `LASAA`) are extrapolated to general PR review, where most logic, contract, and test defects have no crash oracle.

---

## 9. [opinion] What to stop doing, what to do next, and whether the lens approach is worth pursuing

### Stop doing
1. **Stop tuning prompts on R7, R11, and Andaru.** Those PRs are exhausted as a dev set; further gains on them measure overfitting.
2. **Stop running 30 discovery agents + 30 scouts per PR.** The 15×2 architecture is not viable in cost or output volume and has never been shown to beat an equal-budget generalist.
3. **Stop using `Q6 intended` as a hard boolean gate on compound claims**, and stop treating "probe proven %" as a precision metric.
4. **Stop bundling multiple changes per version.** Keep every future change to one ablated variable against a measured noise floor.

### Do next, in order
1. **Run the equal-budget generalist experiment on a fresh held-out set (10–15 PRs, including clean PRs):** Compare one strong general reviewer run *k* times independently (e.g., 5 runs with reordered diffs, or 2 model families × 2–3 runs, merged by union) against a pruned lens set at the **same total token budget**, scored by a blind human/maintainer (or cross-family judge) on *both* recall and maintainer act-on rate.
2. **Audit outside-pool precision before chasing recall:** Have a human maintainer triage a random sample of 40–50 of v8's 91 unjudged `report` extras on R11 (or on the new PR set) to measure real precision/act-on rate.
3. **Fix the probe and triage pipeline:** Split compound claims *before* probing; enforce true blinding in `CLAIMS.md` (remove `"Further detail:"`, strip execution/confidence leaks, randomize order before slicing); use a **different model family** for the probe; replace hard `Q6` suppression with an explicit check of whether the exact defect mechanism (not a surrounding feature) was disclosed; and enforce a hard reporting budget/ranking so an author sees the top 5–15 actionable findings, not 109.
4. **Prune and route lenses:** Drop or merge overlapping lenses that produced zero unique hits, drop `PREWALK.md` scouts unless an ablation proves they beat agent grep, and route specialized passes by diff content (e.g., UI pass only when frontend files change).

### Is the lens approach worth pursuing vs simpler alternatives?
- **In its current 15-lens × 2-run form: no.** 76 agent sessions producing 109 reported findings (while suppressing 3 of 4 majors) is dramatically over-engineered relative to the problem.
- **Compared with running one strong reviewer 3–5 times (or 2 model families × 2 runs) plus a cross-model verifier:** A multi-run generalist is far simpler, cheaper, avoids massive cross-lens duplication, and likely recovers most of the recall gain that this study attributed to lenses.
- **Where narrow passes *are* worth keeping:** Only for structurally distinct concerns that generalists demonstrably neglect—specifically **(1) core correctness/security** (run 2–3× independently, or across 2 model families), **(2) `test-honesty`** (mutation/assertion auditing of tests), **(3) `ui-behaviour`** (routed only when UI files change), and **(4) `cleanup`** (strictly opt-in, separate from defect review). That 3–4 pass routed design is worth testing against an equal-budget multi-run generalist; a 15-lens × 2-run pipeline is not.

---

## Overall Judgement

The project asks a good empirical question and documents its raw artifacts unusually transparently—which is what makes its flaws verifiable. However, its central conclusion ("narrow lenses beat a broad reviewer, 42 vs 19") is confounded by a 12–15× compute disparity, its v8 "claims-only" probe leaks multiplicity 100% of the time and severity order by construction, its v8 fixed rules quietly drop **3 of 4 confirmed majors** to `note` (while `README.md` mislabels blind-judge verdicts as author fixes), and its 76-agent, 109-report-item output is unshippable. Before building anything further on 15 lenses, run the missing equal-budget comparison against a multi-run generalist on a fresh held-out PR set and solve the precision/triage gate first.
