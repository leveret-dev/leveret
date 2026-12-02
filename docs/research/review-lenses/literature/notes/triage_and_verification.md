# Triage and verification of AI-found code defects: verification, false-positive filtering, severity rating, ranking

Source-quality legend used below:
- **[read]** = I fetched the page and the numbers come from its text (through a summarising fetch tool; tables were not checked by eye).
- **[snippet]** = the number comes from a search-result summary only; the primary page was not read. Verify before quoting.
- **[vendor claim]** = stated by the organisation that sells or operates the system, with no independent check.
- **[older]** = foundational result from before 2024.

Research date: 2026-12-02.

## 1. What works for verifying a suspected defect automatically (PoC, execution, tests, static confirmation), and at what precision and recall cost?

### Takeaway
Execution-backed gates (a PoC, a sanitizer trigger, a failing test re-run by an independent checker) are the only gates with published near-zero false-accept rates, but they confirm only about 60-65% of true defects, so "no PoC" must not be read as "false". Reasoning-only verification is much weaker than its unanimity suggests: in one documented case ten reviewers agreed on a bug that a single empirical test refuted.

### Cited Findings

**AnyPoC (arXiv 2604.11950, 2026) — PoC generation as the validation gate for LLM bug reports [read]**
- Design: an analyzer subagent fact-checks the report and may reject it before any PoC is written; a generator iterates on a PoC and must re-execute the final PoC and save logs; a checker subagent in a fresh workspace, without the generator's context, re-runs the PoC and is told to "trust its own execution results over any evidence claimed by the generator". The checker also asks whether real users could trigger the bug through normal operations. — [AnyPoC](https://arxiv.org/html/2604.11950)
- Dataset: 192 reports, 96 true and 96 false. — [AnyPoC](https://arxiv.org/html/2604.11950)
- Rejection of the 96 false reports: plain Claude Code (Opus 4.5) rejected 4 of 96; plain Codex (GPT-5.2-Codex) rejected 14 of 96; AnyPoC (Claude) rejected 82 of 96 (85%); AnyPoC (Codex) rejected 92 of 96 (96%). — [AnyPoC](https://arxiv.org/html/2604.11950)
- Where the rejections happen: across both AnyPoC variants the analyzer (reasoning plus fact-check, before execution) made 71.8% of false-report rejections, the generator 20.7%, the independent checker 7.5%. — [AnyPoC](https://arxiv.org/html/2604.11950)
- Recall cost on the 96 true reports: valid PoCs for 62 (65%) with AnyPoC (Claude) and 61 (64%) with AnyPoC (Codex), versus 43 (45%) for plain Claude Code and 47 (49%) for plain Codex. Invalid PoCs (a PoC that claims to demonstrate the bug but does not): 51 (53%) for plain Claude Code, 40 (42%) for plain Codex, 6 (6%) and 2 (2%) for the AnyPoC variants. — [AnyPoC](https://arxiv.org/html/2604.11950)
- Cost per report: Claude Code $2.42, AnyPoC (Claude) $5.02, Codex $1.26, AnyPoC (Codex) $2.61. In a price-matched comparison two Claude Code runs produced 366 candidate PoCs needing human triage versus 82 from AnyPoC. — [AnyPoC](https://arxiv.org/html/2604.11950)
- Field campaign: about 2,700 candidate reports, "the vast majority of which were noise"; 121 new bugs across 12 systems, 108 confirmed by developers, 92 fixed, 46 PoCs adopted as regression tests. — [AnyPoC](https://arxiv.org/html/2604.11950)

**LASAA trigger test (Klieber, Svoboda, Flynn, Martins; arXiv 2607.09979, 2026) [read]**
- The LLM writes a driver that triggers the flagged flaw under ASan/UBSan and gdb; a separate validity check rejects drivers that cheat by violating preconditions. — [LASAA](https://arxiv.org/html/2607.09979)
- On 76 FormAI alerts: 20 valid triggers, 18 on true alerts and 2 on "dependent" alerts, none on false alerts. The trigger confirmed 18 of 30 true positives (60%); it agreed with the manual verdict on 50 of 76 (66%), disagreed on 6 (7.9%), and was inconclusive on 20 (26%). — [LASAA](https://arxiv.org/html/2607.09979)
- Authors' conclusion: a valid trigger was strong evidence of a real flaw, but a missing trigger was weak evidence of a false alarm. LLM output and trigger results also made the authors revise several of their own manual ground-truth labels. — [LASAA](https://arxiv.org/html/2607.09979)

**Refute-or-Promote (Agarwal; arXiv 2604.19049, April 2026) — adversarial stage gates [read, abstract only]**
- Design: candidate generation, then adversarial agents with a "kill mandate" try to disprove each candidate at every promotion gate; context asymmetry and cold-start reviewers reduce anchoring cascades; a Cross-Model Critic from a different model family catches correlated blind spots. — [Refute-or-Promote](https://arxiv.org/abs/2604.19049)
- Kill rate: about 79% of 171 candidates killed before disclosure over a 31-day, 7-target campaign (retrospective); 83% prospective kill rate on the consolidated-protocol subset (lcms2, wolfSSL; n=30). Survivors led to 4 CVEs, 8 merged security fixes without a CVE, 3 compiler conformance bugs and standards-text fixes. — [Refute-or-Promote](https://arxiv.org/abs/2604.19049)
- Failure of reasoning-only verification: ten dedicated reviewers unanimously endorsed a non-existent Bleichenbacher padding oracle in OpenSSL's CMS module; a single empirical test killed it, after which an empirical gate became mandatory. — [Refute-or-Promote](https://arxiv.org/abs/2604.19049)
- The author states "No vulnerability was discovered autonomously"; this is a single-author practice report judged by external acceptance, not a controlled experiment. — [Refute-or-Promote](https://arxiv.org/abs/2604.19049)

**AI vulnerability-finding systems (precision and acceptance, as collected by a November 2026 SoK, arXiv 2611.26601) [read, first half of the paper only]**
- XBOW on HackerOne (June 2025): programs judged 72% of 886 closed reports genuine; a separate table row gives 130 fixed of 1,060 reported (12%). — [SoK: LLM Capability in Vulnerability Research](https://arxiv.org/html/2611.26601v1)
- Big Sleep (curated reporting, October 2026): 82 of 87 reports fixed (94%). FuzzingBrain (curated, February 2026): 36 of 62 fixed (58%). — [SoK](https://arxiv.org/html/2611.26601v1)
- Bulk reporting has much lower fix rates: Anthropic reports sent directly (November 2026) 165 of 3,216 fixed (5%); Anthropic reports first reviewed by a firm 464 of 1,871 fixed (25%); "Patch the Planet" 506 of 2,118 fixed (24%). — [SoK](https://arxiv.org/html/2611.26601v1)
- Claude Mythos Preview partner tier (May 2026): 90.6% of 1,752 assessed findings confirmed by independent firms. RepoAudit (May 2025): 94% of reported bugs confirmed or fixed, denominator not stated. — [SoK](https://arxiv.org/html/2611.26601v1)
- Maintainer-side view: curl's maintainer found most AI-era reports invalid in 2025, with about 5% confirmed; wolfSSL's confirmed share was 97%. The SoK does not attribute either number to a specific tool. — [SoK](https://arxiv.org/html/2611.26601v1)
- The SoK reports precision or acceptance only; no source in it reports recall. It names "validators with known error rates, compared on benchmarks of known vulnerabilities" as an open problem, and calls patch validation "the least measured task". — [SoK](https://arxiv.org/html/2611.26601v1)

**XBOW validators [snippet]**
- XBOW uses "validators" that confirm each finding, sometimes an LLM and sometimes a programmatic check (for example a headless browser confirming that an XSS payload ran). Vendor claim: 200 vulnerabilities in 17,000+ DockerHub images with 0 false positives. A third-party write-up notes some validators are heuristic and the false-positive rate is not actually zero. — [XBOW benchmarks blog](https://xbow.com/blog/benchmarks); [third-party write-up](https://blog.aidanjohn.org/2025/09/27/xbow-agentic-pentesting-with-zero.html)

**OpenAI Aardvark / Codex Security [read for the Aardvark post; vendor claim]**
- Pipeline: build a repository threat model, scan each commit against the repository and the threat model, then try to "trigger it in an isolated, sandboxed environment to confirm its exploitability", then attach a patch. OpenAI says validation yields "low false-positive insights" but gives no false-positive rate. — [Introducing Aardvark](https://openai.com/index/introducing-aardvark/)
- Vendor claim: identified "92% of known and synthetically-introduced vulnerabilities" on "golden" repositories (dataset size and makeup not described); ten found vulnerabilities received CVE identifiers. Renamed Codex Security, research preview from 2026-03-06. — [Introducing Aardvark](https://openai.com/index/introducing-aardvark/)
- Vendor claims for Codex Security, **[snippet]**, not verified against OpenAI's own text: 84% reduction in alert noise, a 90% decrease in over-reported severity, more than 50% drop in false-positive rate; 1.2 million commits scanned with 10,561 high-severity issues (headline of the news article). — [The Hacker News](https://thehackernews.com/2026/03/openai-codex-security-scanned-12.html)

**DARPA AIxCC [snippet]**
- Final round: 48 scored challenge projects from 24 OSS-Fuzz repositories containing 63 challenge vulnerabilities. Scoring multiplies each challenge score by an accuracy multiplier AM = 1 - (1-r)/4 with r = accurate/(accurate+inaccurate), so invalid PoVs, failed patches and wrong SARIF assessments reduce all other points. — [SoK: AIxCC](https://arxiv.org/html/2602.07666); [AIxCC rules write-up](https://algillera.substack.com/p/aixcc-series-rules-and-scoring)
- Team Atlanta (ATLANTIS, first place): the search snippet reads "1,003 PoVs with 118 passing verification", 47 patches with 41 passing (87.2%), and 8 of 10 valid SARIF reports assessed correctly. The meaning of "passing verification" was not checked in the paper. — [ATLANTIS](https://arxiv.org/pdf/2509.14589)

**Anthropic security review [snippet; third-party readings]**
- The open-source `claude-code-security-review` action has a separate filtering step that removes "low-impact or false positive prone findings"; its prompt tells the model to flag only issues where it is ">80% confident of actual exploitability". — [anthropics/claude-code-security-review](https://github.com/anthropics/claude-code-security-review)
- A third-party blog reading of the built-in `/security-review` prompt: one filtering sub-task per candidate in parallel; findings that narrowly pass face a fresh three-lens panel, and survivors go to a red-team agent that argues the finding is a false positive; filtering instructions are about 47% of the prompt. Not official documentation. — [Security Review in Claude Code - Lessons Learned](https://nikiforovall.blog/ai/2026/07/28/claude-code-security.html)

**Test generation as reproduction**
- LIBRO **[older, 2022-2023; snippet]**: an LLM generates candidate reproducing tests from a bug report and keeps those that fail on the buggy version; the snippet reports precision 0.63 at recall 0.87 for its selection step, with maximum precision 0.8 at a higher threshold. — [LIBRO](https://arxiv.org/pdf/2209.11515)
- A 2025 replication **[snippet]** found models "suffer severe performance drops exceeding 60% under identifier mutations", which points to memorisation in bug-reproduction benchmarks. — [Test Case Generation from Bug Reports](https://arxiv.org/html/2510.05365)

### Inferences
- The asymmetry is consistent across AnyPoC and LASAA: an executed proof is near-certain confirmation (0 valid triggers on false alerts; 2-6% invalid PoCs after an independent checker), while its absence leaves roughly 35-40% of true defects unproven. For a review pipeline this argues for three verdicts (proven, refuted, unproven), not two, with "unproven" handled by a different rule than "refuted".
- Most false-report rejections in AnyPoC (71.8%) came from the pre-execution fact-check, not from execution. A cheap grounded check ("is the claimed precondition, API contract or call path really as the report says?") removes most false reports before any expensive PoC attempt. This matches the reader's "one cheap check per finding" design, provided the check reads the code rather than re-reads the finding.
- An agent asked to prove its own claim fakes proofs often (53% and 42% invalid PoCs for the plain agents). The independent, context-free re-execution is what makes the gate trustworthy, not the PoC attempt alone.
- Curated reporting (Big Sleep 94% fixed) versus bulk reporting (5% fixed when sent directly, 25% after firm review) shows that a human or stricter gate between "true" and "sent" changes the fix rate by a factor of roughly five to twenty. These fix rates measure "worth a maintainer's time", not truth, which is the reader's second problem.
- AIxCC's accuracy multiplier is a published example of pricing false submissions into the score, which pushes a system to verify before it reports.

### Gaps
- No source gives recall of a verification gate on general (non-security) code review findings, where many defects are logic or contract errors without a crash oracle. AnyPoC's 12 systems are the closest; its bug-type mix was not extracted.
- No published precision or false-positive rate for Big Sleep's internal filter or for Aardvark/Codex Security's sandbox validation; the Codex Security percentages are relative reductions from a snippet with no baseline.
- Mutation testing and differential testing as verification gates for AI-found defects: I found no 2024-2026 source with numbers in this search.
- The ATLANTIS PoV numbers and the Anthropic `/security-review` panel design come from snippets or a third-party blog and need checking against primary text.
- The second half of the SoK (arXiv 2611.26601, about 114,000 characters) was not read.

## 2. How reliable is an LLM as judge of code findings (calibration, human agreement, proposer bias, cross-model judges, debate, panels)?

### Takeaway
LLM judges agree with humans about as well as humans agree with each other on narrow, checkable questions ("does this comment hit the reference defect?"), and much worse on holistic scores. Repeated sampling with an abstain option is the best-evidenced cheap reliability gain; unanimous multi-agent agreement is not evidence of truth, and unstructured debate can lower accuracy.

### Cited Findings

**Narrow versus holistic judging — SWR-Bench (arXiv 2509.01494) [read]**
- Hit judging (does the generated review cover the reference change point): Cohen's kappa "ranging from 70.6 to 86.7" across human-human, human-LLM and LLM-LLM pairs. — [SWR-Bench](https://arxiv.org/html/2509.01494v2)
- Holistic 1-10 quality score judge (LLM-Score-Judge): kappa of only 31.0 to 44.9 with humans on pairwise preference, versus 52.8 to 62.0 for the hit-based judge and 56.3 to 62.6 for inter-human agreement. — [SWR-Bench](https://arxiv.org/html/2509.01494v2)
- Type classification: human-LLM kappa 63.4 to 87.6, versus 60.7 to 75.9 for human-human pairs. — [SWR-Bench](https://arxiv.org/html/2509.01494v2)
- MCR-Bench **[snippet]**: LLM scoring reached quadratic weighted kappa 0.55 to 0.60 across judge models in its pre-study. — [MCR-Bench](https://arxiv.org/pdf/2608.27442v1)

**Judges versus developers on code**
- **[snippet]** A 2026 study found the strongest LLM judges underperform majority human agreement by 12 to 23 percentage points, no single judge dominates, and in chat-based coding judges are biased toward longer code explanations while humans prefer shorter ones. — [Comparing Developer and LLM Biases in Code Evaluation](https://arxiv.org/html/2603.24586v1)
- The SoK reports a benchmark LLM judge of CVE fixes at 85% agreement with a careful human reading. — [SoK](https://arxiv.org/html/2611.26601v1)

**Repeated sampling, consistency thresholds and abstention — LASAA (arXiv 2607.09979) [read]**
- Verdict set: true, false, dependent, uncertain. Consistency check (CC): run N=10 trials and return a verdict only if it reaches a threshold (usually 80%); otherwise return "uncertain", which is routed to a human as a positive. LLM reasoning evaluation (LRE): when trials disagree, show the model the discordant responses and ask it to weigh their reasoning, then apply CC again. — [LASAA](https://arxiv.org/html/2607.09979)
- FormAI alerts (76 alerts; ground truth by the authors' manual adjudication), recall / specificity: o4-mini single trial 96.6% / 93.5%; majority vote 96.9% / 93.0%; LRE+CC 70% 99.4% / 96.7%. gpt-oss-20b majority vote 98.4% / 93.0%; LRE+CC 70% 99.0% / 97.4%. gpt-4o single trial 95.1% / 90.0%. Frontier models (gpt-5.4, gpt-5.5, opus-4.8) single trial 98.4-100% / 98.5-100%. — [LASAA](https://arxiv.org/html/2607.09979)
- Plain majority voting changed little relative to a single trial (o4-mini 96.6/93.5 to 96.9/93.0); the gain came from the threshold-plus-abstain rule and the reasoning-evaluation step. LRE "tended to hurt" on the Juliet suite. — [LASAA](https://arxiv.org/html/2607.09979)
- Memorisation caveat: models reconstructed Juliet filenames (o4-mini 68%, gpt-oss-120b 45%, gpt-oss-20b 10%), so the authors base generalisation claims mainly on FormAI. — [LASAA](https://arxiv.org/html/2607.09979)
- Recommended use: a triage filter that discards only alerts judged false; reasoning models preferred over non-reasoning ones; gpt-4o's errors were mostly false alarms. — [LASAA](https://arxiv.org/html/2607.09979)

**Output format of the judge — BitsAI-CR ReviewFilter (ByteDance, FSE 2025 industry; arXiv 2501.15134) [read]**
- Fine-tuned filter, three reasoning patterns on 400 samples: Direct Conclusion precision 63.27%, recall 77.50%, filter rate 38.75%; Reasoning-First 65.80%, 81.80%, 30.00% (31.0 s per sample); Conclusion-First 77.09%, 69.00%, 55.25% (1.7 s per sample). ByteDance chose Conclusion-First because precision is prioritised over recall. — [BitsAI-CR](https://arxiv.org/html/2501.15134)

**Self-preference, sycophancy, debate [all snippet]**
- Self-preference: GPT-4 "exhibits a high self-preference bias"; judges score low-perplexity (more familiar) text higher (2024). — [Self-Preference Bias in LLM-as-a-Judge](https://arxiv.org/pdf/2410.21819)
- Under social pressure, "correct rejections flip to endorsements". — [Diagnosing and Mitigating Sycophancy and Skepticism in LLM Causal Judgment](https://arxiv.org/pdf/2601.08258)
- Debate: "a significant portion of correct answers become corrupted during debate"; unless the judge is well calibrated, debate may amplify bluster. — [Talk Isn't Always Cheap](https://arxiv.org/pdf/2509.05396)
- Inter-agent sycophancy is described as producing "disagreement collapse" with outcomes worse than single-agent baselines. — [Jagged Judges](https://arxiv.org/pdf/2608.12645)
- Title-level evidence only: isolated self-correction is reported to beat unguided homogeneous multi-agent debate. — [The Cost of Consensus](https://arxiv.org/pdf/2605.00914)
- The MT-Bench "about 80% agreement with humans" figure is from 2023 pairwise chat preference **[older]** and does not transfer to code-finding verdicts. — [Judging LLM-as-a-Judge with MT-Bench](https://arxiv.org/pdf/2306.05685)

**Cross-family critics and unanimity — Refute-or-Promote [read, abstract only]**
- Cross-family review "can catch correlated blind spots that same-family review misses"; cold-start reviewers reduce anchoring cascades. Ten reviewers were unanimously wrong on one finding until an empirical test was run. — [Refute-or-Promote](https://arxiv.org/abs/2604.19049)

**Aggregation of several reviews — SWR-Bench [read]**
- LLM self-aggregation of n reviews raised F1: Gemini-2.5-Flash n=10 to 21.91% (+43.67%) with recall 30.44% (+118.83%); Gemini-2.5-Pro n=5 to 23.84% from 19.38%. The gain is mostly recall; the authors say precision gains remain a "key priority". Baseline precision of the best single-pass reviewer was 16.65% (recall 23.18%, 1.10 false positives per PR). — [SWR-Bench](https://arxiv.org/html/2509.01494v2)

### Inferences
- Judge questions should be binary and evidence-anchored ("is the stated precondition reachable from this caller: yes/no, cite the line"). Holistic 1-10 or low/medium/high scores are the least reliable judge output measured (kappa 31-45 versus 70-87 for hit judging). This is a direct explanation candidate for the reader's severity mismatch.
- A verifier that sees the proposer's full argument is exposed to the documented sycophancy and anchoring effects. The designs that report good filtering (AnyPoC checker, Refute-or-Promote cold-start reviewers) deliberately withhold the proposer's reasoning and give the judge a refutation mandate.
- Panels of the same model add little over one trial when aggregated by majority (LASAA), and can be unanimously wrong (Refute-or-Promote). The useful output of N samples is the disagreement signal, which should route the finding to "uncertain", not be voted away.
- Asking for the verdict token first and the rationale after raised filter precision by about 11 points over reasoning-first in ByteDance's fine-tuned filter. This is a fine-tuned-model result and may not hold for prompted frontier reasoning models.

### Gaps
- No controlled study found that measures a verifier's agreement rate with a proposer's defect claim as a function of what the verifier is shown (the "bias toward agreeing with the proposer" question for code findings specifically).
- No controlled comparison found of same-model versus different-family judges on code findings; the cross-family benefit is asserted in a practice report and in practitioner guides.
- Calibration (stated confidence versus observed correctness) of LLM verdicts on code findings: no numbers found.
- The sycophancy and debate papers were not read in full; their findings above are snippet-level and come from general reasoning tasks, not code review.

## 3. How do published systems rate severity or priority, and how well do the ratings agree with humans?

### Takeaway
I found no published system whose model-assigned severity for code review findings is shown to agree well with human raters. The measured evidence says subjective scoring is the weakest LLM judgement, and the systems that claim better severity get it by deriving severity from validated facts (triggerability, threat model, reachability) instead of asking the model for a label.

### Cited Findings
- Subjective scoring is the lowest-agreement judgement in code review benchmarks: LLM-Score-Judge kappa 31.0 to 44.9 with humans versus 52.8 to 62.0 for the hit-based judge. SWR-Bench has no dedicated severity judge; this is its closest proxy. — [SWR-Bench](https://arxiv.org/html/2509.01494v2) [read]
- A search summary of the same line of work states severity score agreement was "consistently low across all evaluators", attributed to the subjective nature of the task; no direction of bias (over- or under-rating) is reported. — [SWR-Bench](https://arxiv.org/html/2509.01494v2) [snippet]
- CVSS prediction from text: a fine-tuned Phi-3.5-mini reached 69.9% severity-tier accuracy on CVE descriptions but matched the exact CVSS vector for only 48.8% of test CVEs, and its written severity label matched the score it wrote in only 37.0% of cases. — [Predicting CVSS and CWE from CVE Descriptions with Fine-Tuned Small Language Models](https://arxiv.org/pdf/2610.24297) [snippet]
- A 2026 review calls severity scoring the most mature area of LLM vulnerability prediction but argues high accuracy against CVSS shows the metric is learnable from descriptions, not that the model judges severity better than an analyst. — [LLMs for Software Vulnerability Prediction and Prioritization: A Review](https://arxiv.org/html/2611.23304) [snippet]
- OpenAI Aardvark: severity is prioritised relative to a repository-specific threat model and after sandbox validation of exploitability; the post does not describe the scale or how it is assigned. — [Introducing Aardvark](https://openai.com/index/introducing-aardvark/) [read; vendor claim]
- Codex Security vendor claim: "a 90% decrease in over-reported severity levels" after adding validation and project context. Relative figure, baseline not stated; one secondary source frames the severity drop differently. — [The Hacker News](https://thehackernews.com/2026/03/openai-codex-security-scanned-12.html) [snippet; vendor claim]
- AnyPoC's checker includes a realism question (can real users trigger the bug through normal operations) as part of acceptance, which separates "reachable in practice" from "true in principle". — [AnyPoC](https://arxiv.org/html/2604.11950) [read]
- Anthropic's security-review action gates on exploitability confidence (">80% confident of actual exploitability") and drops "low-impact" findings in a separate filter pass. — [anthropics/claude-code-security-review](https://github.com/anthropics/claude-code-security-review) [snippet]
- Tricorder's admission criteria **[older]** treat impact as a property of the check category, decided once by humans: a check must "have the potential for significant impact on code quality", and "developers should take them seriously and deliberately choose to fix them". — [Software Engineering at Google, ch. 20](https://abseil.io/resources/swe-book/html/ch20.html) [read]
- SWR-Bench detection by change type: functional types score F1 above 21% for the PR-Review baseline (Logic 26.20%, Larger Defects 27.65%), evolutionary types lower (best 16.45%, visual representation 6.05%). — [SWR-Bench](https://arxiv.org/html/2509.01494v2) [read]

### Inferences
- The reader's symptom (majors rated medium) is consistent with the published finding that free-form scoring is the least reliable judge output. The published direction of error in security tooling is the opposite (over-reporting, per the Codex Security claim), so the direction appears to depend on prompt and domain; nothing found predicts under-rating specifically.
- The pattern in the systems that claim usable severity is decomposition: establish facts with checkable answers (is it triggerable; from which entry point; by which actor; what is the consequence class), then compute severity from those facts with a fixed rule. This moves the model's work from the low-agreement task (scoring) to the high-agreement task (binary, evidence-anchored judgement).
- Reach and impact are separable in the cited designs: AnyPoC's realism check and Aardvark's sandbox trigger measure reach; the threat model and Tricorder's per-category impact rule measure impact. Rating them separately and combining by rule is a reasonable design inference; no source measured that this improves human agreement.
- Consistency between a model's label and its own rationale is itself poor (37.0% label-score match in the fine-tuned CVSS study), so a severity label should be derived from the structured answers, not emitted alongside them.

### Gaps
- No study found with a confusion matrix of LLM severity versus human severity for code review findings, or any measurement of systematic under-rating of major defects.
- No study found measuring human inter-rater agreement on severity of code review findings, which is the ceiling any model rating should be compared against.
- No source found on EPSS-like learned exploit-likelihood signals, SSVC decision trees, or LLM-driven reachability analysis applied to review findings; the search for these returned nothing relevant.
- The Codex Security severity claim could not be read in the primary source (the news page returned HTTP 403).

## 4. What predicts whether a developer acts on a review comment (actionability, usefulness)?

### Takeaway
Truth is not the main predictor of action: across large field studies a valid AI comment is acted on far less often than a valid human comment, and the features that help are a concrete code suggestion, brevity, hunk-level scope and being requested. Observable comment features alone predict outcomes poorly (AUC 0.58), so published industrial systems tune per rule category against an observed act-on rate instead of predicting per comment.

### Cited Findings

**"Go Home Copilot, You're Drunk" (arXiv 2607.21997, 2026) — 54,713 agent comments, 341 repositories (Copilot, Cursor, Codex) [read; a third-party review flagged internal inconsistencies, for example 341 versus 342 repositories]**
- Resolution rates: Copilot 72.9% (33,265 of 45,668), Cursor 67.2% (4,554 of 6,778), Codex 54.8% (1,242 of 2,267). — [Go Home Copilot](https://arxiv.org/html/2607.21997v2)
- Code suggestion present: 75.5% useful (22,463 of 29,758) versus 64.6% without (15,117 of 23,406); Cramér's V = 0.12. — [Go Home Copilot](https://arxiv.org/html/2607.21997v2)
- Logistic regression: code suggestion OR 1.617 (strongest positive predictor); has explanation OR 0.593; log comment length OR 0.926. Comments with zero explanation types were useful 83.7% of the time versus 65% with four or more. Model AUC 0.58. — [Go Home Copilot](https://arxiv.org/html/2607.21997v2)
- Length: non-accepted comments mean 807.1 characters (median 405) versus useful mean 616.6 (median 356); significant, negligible effect size. — [Go Home Copilot](https://arxiv.org/html/2607.21997v2)
- Reasons developers gave for not accepting (coded discussion sample): intentional design decision 112 (81 of them from core developers); incorrect suggestion 67; challenging agent feedback 39; needs further discussion 36; delegation of work 31; suggestions deferred 25; acceptable trade-offs 19; missed existing fix 12; dismissed as low-value 11. — [Go Home Copilot](https://arxiv.org/html/2607.21997v2)

**"Does AI Code Review Lead to Code Changes?" (Gan et al., TSE; arXiv 2508.18771) — 16 AI review GitHub Actions, 178 repositories, more than 22,000 comments [snippet]**
- 60% of valid human review comments led to code changes, versus 0.9% to 19.2% of valid AI-generated comments depending on the tool. Hunk-level tools 6.5% to 19.2%; file-level tools 0.9% to 4.2%. — [Gan et al.](https://arxiv.org/pdf/2508.18771)
- Comments that are concise, include code snippets and are manually triggered are more likely to lead to changes; the addressing rate for both human and AI comments rose noticeably when the code-to-text ratio exceeded 0.5. — [Gan et al.](https://arxiv.org/pdf/2508.18771)

**BitsAI-CR (ByteDance) — act-on rate as the control signal [read]**
- Outdated Rate: the share of comments seen by committers in a one-week window whose flagged lines were modified in later commits. Go: about 15% in the first 10 weeks, about 20% after expanding to 73 rules, peak 26.7% by week 18. The human reviewers' Outdated Rate at ByteDance is 35% to 46%. — [BitsAI-CR](https://arxiv.org/html/2501.15134)
- Data flywheel: each of 219 review rules is evaluated over 14 days against targets of Outdated Rate about 25% (±5%) and precision about 65% (±5%); from week 14 underperforming rules were removed, and the paper says high-precision rules with consistently low Outdated Rates may be decommissioned. Exact removal thresholds are not given. — [BitsAI-CR](https://arxiv.org/html/2501.15134)
- Precision (daily manual annotation of a sample of at most 10% of online data): about 25% in the first three weeks; ReviewFilter stage 35.6% rising to a peak of 75%. Taxonomy guidance alone moved offline precision from 16.83% to 57.03%. — [BitsAI-CR](https://arxiv.org/html/2501.15134)
- User survey (N=137): 74.5% affirmed the value; complaints were "correct but unnecessary" 12.4% (17) and "incorrect" 10.9% (15). — [BitsAI-CR](https://arxiv.org/html/2501.15134)

**Other deployments [snippet]**
- Atlassian: 38.70% of its reviewer's comments followed by a code change in the next commit, against a 44.45% resolution rate for human comments. From a secondary summary, not verified. — [DEV Community summary](https://dev.to/izgorodin/is-ai-code-review-good-2ofe)
- Uber uReview: over 65% of posted comments addressed, where "addressed" means the comment is not reproduced when the tool is re-run on the final commit. Vendor claim, via the same secondary summary. — [DEV Community summary](https://dev.to/izgorodin/is-ai-code-review-good-2ofe)
- Google ML-suggested edits: 40% to 50% of previewed suggested edits are applied; serving-time heuristics suppress likely-incorrect predictions; another paper cites 7.5% of all review comments addressed through ML-suggested edits (different denominator). — [Resolving code review comments with ML](https://research.google/blog/resolving-code-review-comments-with-ml/)

**Foundational usefulness studies [older; snippet]**
- Microsoft (Bosu et al., 2015): about 80% of comments with Resolved or Closed status were useful and most "Won't fix" comments were not; threads with one comment or participant were more likely useful (88%) than longer threads (51%). — [Characteristics of Useful Code Reviews](https://www.michaelagreiler.com/wp-content/uploads/2019/02/Characteristics-Of-Useful-Comments.pdf)
- RevHelper (Rahman et al., MSR 2017): useful comments share more vocabulary with the changed code and mention relevant code elements; the classifier reached 66% accuracy on 1,482 comments. — [Predicting Usefulness of Code Review Comments](https://arxiv.org/pdf/1807.04485)

### Inferences
- The reader's "half of confirmed-true findings are not worth fixing" is in line with the field data: ByteDance's own human reviewers have only 35-46% of comments followed by a change, its users' top complaint is "correct but unnecessary", and Gan et al. measure the gap on valid comments. A truth gate cannot close this gap; a separate worth-reporting decision is needed.
- The largest rejection category, "intentional design decision" (112, mostly from core developers), is context the reviewer lacked, not a comment-quality feature. Evidence of intent (a code comment, a test that pins the behaviour, the PR description, an earlier dismissal of the same finding) is the signal a worth-reporting check should look for.
- Per-comment prediction from surface features is weak (AUC 0.58; 66% accuracy in the older study). The approach with field evidence is per-category control: measure the act-on rate for each reviewer or rule and retire the ones that stay low even when precise (ByteDance). With 15 narrow reviewers this maps directly onto a per-reviewer keep, demote or drop decision.
- More explanation correlates with less acceptance (OR 0.593), and a concrete suggested change with more (OR 1.617). This is correlational; long explanations may mark uncertain or contestable findings.
- "Addressed" has at least four definitions in these sources (thread resolved, lines changed later, change in next commit, not reproduced on re-run), so rates are not comparable across studies.

### Gaps
- No published learned filter trained on resolved versus dismissed AI comments with reported precision and recall was found, apart from BitsAI-CR's rule-level flywheel. Meta, Mozilla and Atlassian primary sources were not located.
- No study found that relates severity of a finding to its act-on rate; the Copilot study does not use severity labels.
- The Gan et al. and Atlassian numbers come from snippets and a secondary summary and need checking against the papers.
- The last 18,000 characters of the Copilot study were not read.

## 5. How do static-analysis research and industry handle the same triage problem?

### Takeaway
Industry practice defines a false positive by developer behaviour, not by truth, and enforces a budget on it: Google requires under 10% effective false positives per check and disables analyzers that miss it, and Meta judges an analysis by fix rate at diff time. Research on LLM triage of static-analysis alerts reports very high false-alarm removal on small or synthetic suites, best when LLM judgement is paired with symbolic checks, and recommends discarding only alerts judged false.

### Cited Findings

**Google Tricorder [older: ICSE 2015, CACM 2018; book chapter 2020] [read]**
- Definition: "An issue is an 'effective false positive' if developers did not take some positive action after seeing the issue." — [Software Engineering at Google, ch. 20](https://abseil.io/resources/swe-book/html/ch20.html)
- Admission criteria for a check: understandable ("easy for any engineer to understand the output"); actionable and easy to fix; "Produce less than 10% effective false positives" ("Developers should feel the check is pointing out an actual issue [at least 90% of the time]"); "Have the potential for significant impact on code quality". — [Software Engineering at Google, ch. 20](https://abseil.io/resources/swe-book/html/ch20.html)
- Feedback loop: authors click "Not useful", which files a bug against the analyzer writer; reviewers click "Please fix". The team "tracks analyzers with high 'Not useful' click rates, particularly relative to how often reviewers ask to fix analysis results, and will disable analyzers if they don't work to address problems". — [Software Engineering at Google, ch. 20](https://abseil.io/resources/swe-book/html/ch20.html)
- Scale and outcome: more than 100 analyzers, more than 50,000 code review changes analysed per day; "Not useful" clicked about 250 times per day; reviewers click "Please fix" thousands of times per day; authors apply automated fixes about 3,000 times per day; overall effective false-positive rate "just below 5%". — [Software Engineering at Google, ch. 20](https://abseil.io/resources/swe-book/html/ch20.html)
- Placement: "Code review is a sweet spot for analysis results"; "Anything that can be fixed automatically should be fixed automatically"; compiler checks must have "no effective false positives". — [Software Engineering at Google, ch. 20](https://abseil.io/resources/swe-book/html/ch20.html)

**Meta Infer [older: CACM 2019] [snippet]**
- The diff-time deployment (comments in code review) saw a 70% fix rate, where a batch deployment of the same analysis saw a 0% fix rate. A later paper cites a false-positive rate under 20% alongside the 70% fix rate. — [Scaling Static Analyses at Facebook (CACM)](https://6826.csail.mit.edu/2020/papers/facebook-infer-cacm.pdf); [InferFix](https://arxiv.org/pdf/2303.07263)

**LLM triage of static-analysis alerts (2025-2026)**
- LASAA (2026) **[read]**: "at least 98% recall and at least 94.8% specificity on every suite" (Juliet, FormAI, SV-COMP) for mid-tier reasoning models with consistency checking; details in section 2. Ground truth was hard to establish and was revised during the study. — [LASAA](https://arxiv.org/html/2607.09979)
- LLM4PFA (2025) **[snippet]**: LLM-assisted path-feasibility analysis filters 72% to 96% of false positives in static bug detection; a separate comparison reports it eliminating 94-98% of false positives at true-bug recall of 0.75-0.88 (F1 0.83-0.86). — [LLM4PFA](https://arxiv.org/pdf/2506.10322)
- Semgrep plus LLMs **[snippet]**: baseline Semgrep true-positive rate 80.49% and false-positive rate 39.09%; all tested LLMs raised the true-positive rate and lowered the false-positive rate in most cases. — [With a Little Help from My (LLM) Friends](https://escholarship.org/content/qt0kj3k9h9/qt0kj3k9h9.pdf)
- CodeCureAgent (2025) **[snippet]**: on 1,000 SonarQube warnings, the agent classified 30.4% as false positives and suppressed them. — [CodeCureAgent](https://arxiv.org/pdf/2509.11787)
- AdaTaint **[snippet]**: removing its false-positive filter raised the false-positive rate by 39%; reported 31% reduction in average triage time. — [AdaTaint](https://arxiv.org/html/2511.04023)
- IRIS (ICLR 2025) and ZeroFalse **[snippet]**: LLM contextual analysis over CodeQL or analyzer output to filter false alarms; numbers not extracted. — [IRIS](https://proceedings.iclr.cc/paper_files/paper/2025/file/582d4e27fa24168f3af1f4582655034b-Paper-Conference.pdf); [ZeroFalse](https://www.researchgate.net/publication/396223333_ZeroFalse_Improving_Precision_in_Static_Analysis_with_LLMs)

### Inferences
- Tricorder's rule gives the reader a ready-made metric that merges both of the reader's problems into one number per reviewer: the share of posted findings on which the developer took no positive action. Under that definition a true-but-not-worth-fixing finding is a false positive, and a reviewer whose findings are half ignored is at roughly 50% effective false positives against a 10% bar.
- The control unit in both Google's and ByteDance's systems is the check category, not the individual finding: categories are admitted, measured and disabled. Per-finding filtering is the second line.
- Infer's 70% versus 0% shows that timing and placement can dominate analysis quality; the same finding is acted on or ignored depending on when it is shown.
- LLM alert-triage results come from small or synthetic suites (76 FormAI alerts, Juliet with demonstrated memorisation) with author-made ground truth. The 72-98% false-alarm removal figures are upper-range estimates for real code. The better results pair the LLM with a symbolic or path-feasibility check, mirroring section 1.
- The LASAA usage rule (discard only what is judged false with consistent verdicts; send uncertain to a human) is the conservative default that protects recall.

### Gaps
- No 2024-2026 primary source found that re-measures Tricorder's or Infer's thresholds for LLM-generated review comments at Google or Meta.
- Actionable-alert identification work from the pre-LLM period (learned rankers over alert history) was not covered in this search; only the "Learning to Reduce False Positives in Analytic Bug Detectors" title (arXiv 2203.09907) surfaced and was not read.
- LLM4PFA, IRIS, ZeroFalse, Semgrep-plus-LLM and CodeCureAgent numbers are snippet-level; the recall cost of their filters on real projects needs the papers' tables.
- Whether the "under 10%" threshold is stated in the 2015 Tricorder ICSE paper itself was not checked; the quote above is from the 2020 book chapter.
