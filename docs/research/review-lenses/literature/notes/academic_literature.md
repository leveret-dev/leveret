# Academic literature on LLM-based and agent-based automated code review (2022 to late 2026)

Reading notes on provenance. "Fetched" means I read the paper page (arXiv HTML or abstract) through a summarising fetch tool; long papers were truncated at about 100,000 characters, so appendix tables are often missing. "Snippet" means the number comes only from a search-result snippet and was not checked against the paper. All numbers are the authors' own; I found no independent replication of any of them. Most 2026 items are arXiv preprints; venue is stated where I saw one. Benchmarks differ in ground truth, matching rule and judge, so numbers are not comparable across benchmarks.

## Which benchmarks exist for AI code review, what do they measure, and what recall and precision do current models reach?

### Takeaway
On benchmarks that score against real human review findings on real pull requests, current models and agents find roughly 15% to 45% of known issues, and precision ranges from under 10% (single-shot LLM, high-volume agents) to 30-40% (precision-tuned agents); F1 rarely exceeds 25%. Older benchmarks (CodeReviewer, 2022) score text overlap with one human comment and several papers show those metrics have weak or no correlation with human judgement.

### Cited Findings

**SWR-Bench (Zeng, Shi et al., Peking University; arXiv Sep 2025; listed at FSE 2026). Fetched.**
- 1,000 manually verified Python PRs from 12 projects (aligned with SWE-Bench): 500 "Change-PRs" with review-induced change-points, 500 "Clean-PRs". Change-PRs average 1.90 change-points. Functional changes were under 15% of raw review change-points, 31.8% after manual filtering — [SWR-Bench](https://arxiv.org/html/2509.01494v1)
- Metric: an LLM judge (Gemini-2.5-Flash) matches generated findings to ground-truth change-points; precision, recall, F1 are hit-based. Judge-vs-human hit agreement 89.2%-94.9% across evaluator pairs on 100 reports; the abstract states "approximately 90% agreement with human judgment". A full run of the judge costs about $1.57 — [SWR-Bench](https://arxiv.org/html/2509.01494v1)
- Best result: PR-Review (the PR-Agent style tool) with Gemini-2.5-Pro: precision 16.65%, recall 23.18%, F1 19.38%. Functional-only: P 19.38%, R 40.72%, F1 26.26% — [SWR-Bench](https://arxiv.org/html/2509.01494v1)
- Per-tool means (overall P / R / F1): PR-Review 15.39 / 24.06 / 18.73; LLM-Reviewer (plain prompt) 9.22 / 20.39 / 12.49; SWR-Agent (tool-using agent) 9.11 / 20.93 / 12.61; CR-Agent 6.23 / 18.10 / 9.22; Hybrid-Review 2.79 / 20.04 / 4.87 (6.41 findings per report on average, against 1.49 for PR-Review) — [SWR-Bench](https://arxiv.org/html/2509.01494v1)
- Per-model with PR-Review (overall P / R / F1): GPT-4o 14.13 / 27.78 / 18.73; DeepSeek-R1 14.61 / 25.50 / 18.58; Claude-3.7-Sonnet 14.90 / 23.50 / 18.23; GPT-o3 14.05 / 25.58 / 18.13; Claude-4-Opus 14.94 / 19.68 / 16.99; Claude-4-Sonnet 13.84 / 20.76 / 16.61; Gemini-2.5-Flash 16.88 / 13.91 / 15.25; Qwen-2.5-7B 8.87 / 16.86 / 11.63 — [SWR-Bench](https://arxiv.org/html/2509.01494v1)
- By change type (PR-Review, P / R / F1): Logic 17.28 / 54.60 / 26.20; Resource 15.89 / 53.45 / 24.26; Interface 16.97 / 40.83 / 23.55; Check 13.36 / 39.70 / 19.60; Textual 15.85 / 13.03 / 14.30; Visual 12.21 / 4.39 / 6.05. Models do better on functional defects than on evolvability issues — [SWR-Bench](https://arxiv.org/html/2509.01494v1)

**c-CRAB, "Code Review Agent Benchmark" (Zhang, Pan, Yusuf, Ruan, Shariffdeen, Roychoudhury; NUS, Zhejiang University, SonarSource; arXiv Mar 2026, v3 Apr 2026). Fetched.**
- 184 PRs / 234 human review comments from 67 repositories (built on SWE-CARE), each converted to an executable fail-then-pass test (42 behavioural, 192 structural). A review "passes" when a coding agent revising the PR from that review makes the test pass. Measures recall against human reviews only — [c-CRAB](https://arxiv.org/html/2603.23448v3)
- Pass rate: Claude Code 32.1%, Devin 24.8%, PR-Agent 23.1%, Codex 20.1%. Union of all four: 97 of 234 tests (41.5%) — [c-CRAB](https://arxiv.org/html/2603.23448v3)
- Comments per PR: Claude Code 7.3, Devin 7.3, PR-Agent 2.8, Codex 1.8, human ground truth 1.3 — [c-CRAB](https://arxiv.org/html/2603.23448v3)
- Manual check of 92 tool comments on six PRs: 77 useful (84%); Claude Code 31/40 (78%), Codex 7/8 (88%), Devin 22/26 (85%), PR-Agent 17/18 (94%). Small sample — [c-CRAB](https://arxiv.org/html/2603.23448v3)
- Highest pass rates on robustness and functional correctness; lowest on documentation and design; maintainability 7.9% to 27.0% across tools — [c-CRAB](https://arxiv.org/html/2603.23448v3)

**SWE-PRBench (Deepak Kumar, independent researcher; arXiv Mar 2026; not peer reviewed). Fetched.**
- 350 PRs (69.1% Python) with human review comments as ground truth; three context configurations (A diff only, B diff plus file content, C full context). Results reported on a 100-PR sample, one run per model at temperature 0 — [SWE-PRBench](https://arxiv.org/html/2603.26130v1)
- Abstract: 8 models "detect only 15-31% of human-flagged issues on the diff-only configuration". Table values: detection rate 0.306 (Claude Haiku 4.5), 0.297 (Claude Sonnet 4.6), 0.312 (DeepSeek V3), 0.305 (Mistral Large 3), 0.220 (GPT-4o), 0.210 (GPT-4o-mini), 0.257 (Mistral Small), 0.223 (Llama 3.3 70B) — [SWE-PRBench](https://arxiv.org/html/2603.26130v1)
- Average hallucination ("fabricated") rate per model: 0.193 (GPT-4o) to 0.417 (Llama 3.3 70B); Claude Sonnet 4.6 0.227, Claude Haiku 4.5 0.346 — [SWE-PRBench](https://arxiv.org/html/2603.26130v1)
- Judge validation: kappa 0.75 on 30 judgments; cross-judge kappa (GPT-5.2 vs Claude Sonnet 4.6) 0.616 on 127 comments — [SWE-PRBench](https://arxiv.org/html/2603.26130v1)

**CR-Bench-v2 (Pereira, Sinha, Ghosh, Dutta; Nutanix; arXiv Nov 2026). Fetched, appendix truncated.**
- 584 instances recast from SWE-Bench (CR-Bench) and a 174-instance CR-Bench-Verified; each pairs a PR with one known defect, the fix, and labels for category, impact and severity. Metrics: Known-Defect Detection Rate (KDDR, recall-like) and Usefulness Rate (share of comments judged actionable), three LLM judges — [CR-Bench-v2](https://arxiv.org/html/2611.02566v2)
- Best systems reach about one third KDDR: GPT-5-mini with Reflexion 33.7%, GPT-5.2 with Reflexion 33.0%. Commercial Gemini Code Assist: KDDR 8.1% ± 0.6% with Usefulness Rate 78.0% — [CR-Bench-v2](https://arxiv.org/html/2611.02566v2)
- Human validation on 60 reviews: the judge matched the human majority on 71.7%; pairwise expert agreement 0.48 to 0.75 — [CR-Bench-v2](https://arxiv.org/html/2611.02566v2)

**AACR-Bench (Zhang, Yu et al.; Nanjing University and Alibaba; arXiv Jan 2026). Fetched.**
- 200 PRs, 50 repositories, 10 languages, 1,505 ground-truth comments: 391 from the original human reviews plus 1,114 found by six LLMs and verified by 80 engineers (the authors call this a "285% increase in issue coverage"). Each issue is labelled by the context needed: diff 754, file 518, repository 233 — [AACR-Bench](https://arxiv.org/html/2601.19494)
- Single-shot, no extra context (recall / precision / F1): Claude-4.5-Sonnet 42.86 / 8.70 / 14.46; GPT-5.2 47.11 / 7.00 / 12.19; GLM-4.7 27.57 / 11.30 / 16.03. Agent mode: Claude-4.5-Sonnet 10.10 / 39.90 / 16.12; GPT-5.2 2.99 / 9.90 / 4.59 — [AACR-Bench](https://arxiv.org/html/2601.19494)
- Same benchmark, later systems (OpenCodeReview paper, Alibaba and Nanjing University, arXiv Aug 2026), F1 / precision / recall: OpenCodeReview with Claude-4.6-Opus 25.10 / 33.90 / 20.00; Claude Code with Claude-4.6-Opus 11.57 / 7.23 / 28.90; Claude Code with Claude-4.8-Opus 14.13 / 15.93 / 12.70; Codex with GPT-5.5 8.36 / 27.82 / 4.92; OpenCodeReview with GPT-5.5 21.00 / 32.10 / 15.50 — [OpenCodeReview](https://arxiv.org/html/2608.09290)

**MCR-Bench (Zheng, Wang et al.; Sun Yat-sen University, Chongqing University, Huawei Cloud; ISSTA 2026). Fetched.**
- 2,269 multi-round review tasks in five languages with defect type, severity and cross-round state labels. Overall precision / recall / F1: GPT-5.2 0.622 / 0.561 / 0.542; Claude Haiku 4.5 0.579 / 0.630 / 0.551; Gemini 3 Flash 0.621 / 0.541 / 0.532; DeepSeek V3.2 0.625 / 0.455 / 0.490; Qwen3 Max 0.459 / 0.341 / 0.357 — [MCR-Bench](https://arxiv.org/html/2608.27442)
- F1 falls with review round: Claude Haiku 4.5 from 0.6495 at round 2 to 0.2857 at round 10; GPT-5.2 from 0.5995 to 0.5000 — [MCR-Bench](https://arxiv.org/html/2608.27442)
- Agreement with human hit rate (quadratic weighted kappa): ROUGE-L 0.21, BLEU-4 0.27, LLM scoring 0.60, LLM hit-judge 0.73 (GPT-5.2 Pro), 0.70 (Claude Opus 4.5), 0.67 (Gemini 3 Pro) — [MCR-Bench](https://arxiv.org/html/2608.27442)

**CodeReviewBench (Zhang, Oozeer, ... Barez; Martian, with Greptile and Augment co-authors; arXiv Nov 2026). Fetched, appendix truncated. Authors include tool vendors.**
- Online benchmark from "500K+ judged PRs across 18 tools" mined from public GitHub; a bot comment counts as useful when the developer acted on it. Precision = share of bot suggestions acted on; recall = share of developer-addressed issues that the bot had raised — [CodeReviewBench](https://arxiv.org/html/2611.26942)
- Table for Feb-Apr 2026 (precision / recall): Cubic .761 / .469; Greptile .728 / .374; Cursor .685 / .345; Codex .674 / .337; Gemini .651 / .438; Devin .647 / .302; Copilot .609 / .338; Claude .591 / .458; Sourcery .583 / .470; Qodo .565 / .389; CodeRabbit .554 / .499 — [CodeReviewBench](https://arxiv.org/html/2611.26942)
- Offline gold set: 50 PRs, 136 expert-labelled issues; a minimal reference agent found 48. The authors found the gold set incomplete: 41 clusters of concerns flagged by at least three tool families are absent from it, and six gold issues were caught by none of 20 tools — [CodeReviewBench](https://arxiv.org/html/2611.26942)
- Precision rankings agree between the online and offline benchmarks (Spearman rho = 0.69, p = 0.019); F1 rankings do not (rho = -0.05). F1 drops about 28 percentage points from small to extra-large PRs, mostly from recall — [CodeReviewBench](https://arxiv.org/html/2611.26942)

**CodeReviewQA (Lin, Liu, Gao, Thongtanunam, Treude; University of Melbourne and SMU; ACL 2025 Findings). Fetched.**
- 900 manually curated examples, nine languages; measures comprehension of a review comment (not defect finding) through three multiple-choice probes plus code refinement; 72 LLMs evaluated. Top scores: refinement exact match 50.3% (Llama-3.1-70B), change type recognition 79.8%, change localisation 74.7% easy / 69.0% hard, solution identification 97.1% easy / 90.9% hard. Only about 13% of the 9,367-example source dataset survived quality filtering — [CodeReviewQA](https://arxiv.org/html/2503.16167v2)

**CRScore (NAACL 2025). Snippet only.**
- Reference-free metric (conciseness, comprehensiveness, relevance) grounded in LLM-extracted claims and static-analysis smells; reports 0.54 Spearman correlation with human judgement, the highest among open-source metrics; on 300 CodeReviewer test instances almost all reference-based metrics show weak to no correlation with human judgement; releases 2.9k human-annotated quality scores — [CRScore](https://aclanthology.org/2025.naacl-long.457)

**CodeFuse-CR-Bench (Ant Group; arXiv Sep 2025). Snippet only.**
- 601 instances from 70 Python projects with issue, PR and repository context; combined rule-based and model-based scores. Model-based: GPT-5 64.80, Gemini 2.5 Pro 63.65; rule-based: Claude-Sonnet-4 33.31 — [CodeFuse-CR-Bench](https://arxiv.org/html/2509.14856v3)

**ContextCRBench (ByteDance and academic co-authors; ICSE 2026 per search result). Snippet only.**
- 67,910 entries with issue/PR text and code context; textual context gave larger gains than code context alone; used as reward signal for ByteDance's review tool, which "improved performance by 61.98%" (an industrial figure, not a benchmark average) — [ContextCRBench](https://arxiv.org/html/2511.07017v1)

**Surveys.**
- Khan et al., "A Survey of Code Review Benchmarks and Evaluation Practices in Pre-LLM and LLM Era" (arXiv Feb 2026): 99 papers (58 pre-LLM, 41 LLM era). Snippet only — [Khan et al.](https://arxiv.org/html/2602.13377)
- Tufano and Bavota, "Automating Code Review: A Systematic Literature Review" (arXiv Mar 2025): 119 papers. Snippet only — [Tufano and Bavota](https://arxiv.org/abs/2503.09510v1)

### Inferences
- Recall against human-found issues clusters at 20-45% for single models and agents across SWR-Bench, c-CRAB, SWE-PRBench, CR-Bench-v2 and AACR-Bench, despite different years and model generations. Newer models did not clearly move it: Claude-4 scored below Claude-3.7 on SWR-Bench, and Claude-4.8-Opus under Claude Code had lower recall than Claude-4.6-Opus on AACR-Bench.
- Measured precision is strongly depressed by incomplete ground truth. AACR-Bench nearly quadrupled its ground truth by adding verified LLM findings, and CodeReviewBench found 41 consensus concerns missing from an expert gold set. A "false positive" on SWR-Bench or c-CRAB style ground truth may be a valid finding no human raised.
- Precision and recall trade off through output volume: Hybrid-Review (6.41 findings per report) has the lowest precision on SWR-Bench; agent mode on AACR-Bench emits 0.08-0.15 comments per patch and gets the highest precision with the lowest recall.
- MCR-Bench numbers (F1 about 0.55) are much higher than the others; its task and matching differ (multi-round with defect metadata), so it should not be read as "models reach 55% F1 on PR review".

### Gaps
- CRScore, CodeFuse-CR-Bench and ContextCRBench numbers were not checked against the papers.
- CR-Bench-v2 full per-agent table, comments per PR and Usefulness Rate for most systems were in the truncated appendix.
- I did not retrieve SWE-CARE, the original CodeReviewer benchmark paper (Li et al., FSE 2022, text-overlap metrics) or any Qodo/Greptile vendor benchmark as primary sources.
- No benchmark I found reports a human reviewer baseline measured the same way (humans are the ground truth, so they score 100% by construction).

## What do studies say about review comment usefulness and noise (share acted on, false positive rates, nitpick share)?

### Takeaway
In deployments, the share of AI review comments followed by a code change ranges from about 1-20% for open-source GitHub Actions bots, to 26-39% for tuned industrial systems measured by line changes, to 55-76% in CodeReviewBench's filtered public-PR data; human comments are acted on at about 44-60%. Reported false or unhelpful shares range from about 20% to 40% of comments, and no paper I found reports a "nitpick share" as such.

### Cited Findings
- Atlassian RovoDev Code Reviewer (Tantithamthavorn et al., ICSE-SEIP 2026): over 1,900 repositories, over 54,000 comments, 2.1 comments per PR. Code resolution rate (commented lines changed in a later commit) 38.70% for the tool against 44.45% for human comments. PRs with tool comments had median cycle time 14.35 h against 20.73 h (-31%) and 2.87 against 4.45 human comments per PR (-35.6%); these are observational comparisons plus an interrupted time series, not a randomised trial — [RovoDev](https://arxiv.org/html/2601.01129v2)
- RovoDev offline: only about 4% of generated comments aligned with a human comment and about 40% were not aligned; 7% of PRs had at least one human-aligned comment. The authors conclude similarity to human comments should not be the sole usefulness measure — [RovoDev](https://arxiv.org/html/2601.01129v2)
- ByteDance BitsAI-CR (Sun et al., arXiv Jan 2025; FSE 2025 industry track per search result): precision of posted comments rose over 18 weeks from about 25% to a peak of 75%. "Outdated rate" (flagged lines later modified) for Go reached 26.7%, against a human-reviewer baseline of 35%-46% at ByteDance. Survey (N=137): 74.5% affirmed value; 10.9% cited incorrect comments, 12.4% correct-but-unnecessary comments. Week-2 retention 61.64%, about 48% by week 8 — [BitsAI-CR](https://arxiv.org/html/2501.15134v1)
- Beko / Bilkent, "Automated Code Review In Practice" (Cihan et al., arXiv Dec 2024; ICSE-SEIP 2025 per search result): Qodo PR-Agent based bot, 238 practitioners; 73.8% of 1,408 bot comments on merged PRs were marked resolved, 26.2% "Won't Fix" or "Closed"; per project 55% to 90%. Average PR closure time rose from 5h 52m to 8h 20m. Bot averaged 3.65 comments per PR. "Resolved" here is a label set by developers, a weaker signal than a code change — [Cihan et al.](https://arxiv.org/html/2412.18531v2)
- "Does AI Code Review Lead to Code Changes? A Case Study of GitHub Actions" (Sun, Kuang, Baltes, Treude et al., arXiv Aug 2025): 16 AI review Actions, 178 repositories, 22,326 comments. Share of valid AI comments addressed: 0.9% to 19.2% by tool (file-level tools 0.9%-4.2%; hunk-level tools 6.5%-19.2%, CodeRabbit's ai-pr-reviewer 19.2%); human reviewers about 60%. Higher addressed rate with hunk-level comments, manual triggering (12.8% against 6.8% for one tool), code-rich comments (23.2% when code-to-text ratio exceeds 0.52) and shorter text — [Sun et al.](https://arxiv.org/html/2508.18771v2)
- Mozilla and Ubisoft RevMate study (arXiv Nov 2024): 8.1% and 7.2% of LLM-generated comments were accepted by reviewers; refactoring comments accepted more often than functional ones (18.2% and 18.6% against 4.8% and 5.2%). Snippet only — [RevMate](https://arxiv.org/html/2411.07091v1)
- CodeReviewBench (Nov 2026): acted-on precision 55% to 76% across 11 tools after filtering to engaged PRs. Default filters keep 41.3% of the data: after a bot review, 83.8% of PRs have no human reviewers, 75.3% no human comments and 60.8% no later commits. In its human study, 60.7% of bot comments identified real issues and 28.7% were rated low value (below 3 of 5) — [CodeReviewBench](https://arxiv.org/html/2611.26942)
- SWE-PRBench: 19% to 42% of model comments judged fabricated — [SWE-PRBench](https://arxiv.org/html/2603.26130v1)
- Kuaishou study, "Towards Practical Defect-Focused Automated Code Review" (Lu et al., arXiv May 2025): false alarm rate (FAR1) of raw LLM output 94.36%, 75.37% after the full filter pipeline, on fault-linked C++ merge requests — [Lu et al.](https://arxiv.org/html/2505.17928v2)
- Controlled experiment, "Deep Learning-based Code Reviews: A Paradigm Shift or a Double-Edged Sword?" (Tufano, Martin-Lopez, Tayeb, Dabić, Haiduc, Bavota; arXiv Nov 2024): 29 professionals, 72 reviews. Reviewers starting from a GPT-4 review reported more issues (11.8 against 7.7) but found the same share of injected defects (median 50% both); the extra issues were lower severity (1.6 on a 1-3 scale against 2.2 for injected). Review time did not fall (56 min against 42 min, not significant). Reviewers kept on average 89% of the AI-identified issues and concentrated on the lines the AI flagged — [Tufano et al.](https://arxiv.org/html/2411.11401v3)
- Atlassian follow-up on comment types: readability, bug and maintainability comments are resolved more often than design comments. Snippet only — [Atlassian comment types](https://arxiv.org/html/2510.05450v1)
- Uber uReview (company blog, not peer reviewed): 75% of comments marked useful by engineers who interact, over 65% of posted comments addressed. Snippet only — [Uber blog](https://www.uber.com/en-GB/blog/ureview/)

### Inferences
- "Acted-on rate" depends heavily on the definition (developer label, line change, judged semantic match) and on which PRs are counted. The spread from 1% to 76% is mostly a measurement spread, not a tool-quality spread.
- A high acted-on rate does not show defect-finding ability: Gemini Code Assist had 78.0% usefulness with 8.1% known-defect detection on CR-Bench-v2, and the Tufano experiment found AI assistance added low-severity findings without raising detection of the important ones.
- Brevity, an attached code suggestion and line/hunk anchoring are the comment properties most consistently associated with being acted on.

### Gaps
- No source reports a nitpick share by that name. Nearest proxies: 12.4% "correct but unnecessary" (BitsAI-CR survey), 28.7% low-value (CodeReviewBench human study), the under-15% functional share of human review change-points (SWR-Bench).
- No randomised controlled trial of an AI reviewer in production was found; cycle-time effects conflict (Atlassian -31%, Beko +42%) and both are observational.

## Which techniques have measured gains?

### Takeaway
The best-supported gains are (1) aggregating several independent review runs, which raises recall substantially and F1 modestly, (2) a separate filtering or validation stage, which raises precision at a recall cost, and (3) reflexion-style iteration, which raised known-defect detection by 3 to 13 points. Multi-agent role splitting and added repository context have mixed evidence: several studies show no gain or a loss.

### Cited Findings

**Multi-pass runs with aggregation**
- SWR-Bench Self-Agg (run the same reviewer n times, merge with one extra LLM call), n=10: Gemini-2.5-Flash F1 15.25% to 21.91% (+43.67% relative) and recall 13.91% to 30.44% (+118.83% relative); Qwen-2.5-7B F1 to 14.67% (+26.13%); Qwen-2.5-32B F1 to 16.41% (+19.25%). The authors note recall gains exceed F1 gains and precision still lags. Values for n=1, 3, 5 appear only in a figure — [SWR-Bench](https://arxiv.org/html/2509.01494v1)
- Kuaishou defect-focused review: going from 1 to 3 parallel reviewers plus a meta-reviewer raised key bug inclusion from 26.67 to 31.11 while the F1-like index CPI1 fell from 20.57 to 17.51; adding a validator brought CPI1 to 22.07 with key bug inclusion down to 20.00 — [Lu et al.](https://arxiv.org/html/2505.17928v2)

**Filtering, validation, reflection, self-critique**
- BitsAI-CR ReviewFilter (second fine-tuned LLM, yes/no): offline precision 57.03% to 65.59%; "conclusion-first" output format gave 77.09% precision / 69.00% recall, against 65.80% / 81.80% for reasoning-first (chain-of-thought style, 31.0 s per sample against 1.7 s) and 63.27% / 77.50% for direct conclusion. The paper's precision figures differ between sections — [BitsAI-CR](https://arxiv.org/html/2501.15134v1)
- Kuaishou filter stages (key bug inclusion / FAR1 / CPI1): all comments 37.04 / 94.36 / 9.77; coarse filter 33.33 / 92.03 / 12.80; top-5 25.93 / 90.15 / 14.26; multi-reviewer plus validator 20.00 / 75.37 / 22.07. Every stage trades found bugs for fewer false alarms — [Lu et al.](https://arxiv.org/html/2505.17928v2)
- RovoDev ablation: removing the fine-tuned ModernBERT "actionability" gate (trained on over 50,000 comments labelled by whether they led to a code change) cost about 15-20 points on human-aligned-comment metrics; removing the LLM factual-correctness judge had minimal impact — [RovoDev](https://arxiv.org/html/2601.01129v2)
- CR-Bench-v2: Reflexion against single-shot raised KDDR for every backbone under every judge: GPT-5.2 +2.9 to +5.7 points (not significant), GPT-5-mini +6.9 to +12.6, Gemma 4 31B +6.9 to +8.6, GPT-OSS 20B +6.3; 8 of 12 backbone-judge pairs significant. Usefulness Rate also rose for every backbone — [CR-Bench-v2](https://arxiv.org/html/2611.02566v2)
- ConceptRM (arXiv Feb 2026): trained reflection model to filter false alerts; "false positive rate reduction of up to 75.51%" against naive fine-tuning. Snippet only — [ConceptRM](https://arxiv.org/html/2602.20166)
- OpenCodeReview argues same-model self-reflection with the same context tends to confirm its own output, so its reflector is filter-only and given less context; no ablation isolates the effect — [OpenCodeReview](https://arxiv.org/html/2608.09290)

**Multi-agent and role-specialised reviewers**
- "When Single Agent Is Enough" (Li, Dam, Ahmed; UC Irvine and Wollongong; arXiv Nov 2026): on 328 Java instances from CuRev with GPT-4o-mini, a single prompt merging Hydra-Reviewer's 18 dimension prompts beat the 18-agent system on conciseness (7.42 vs 6.28), clarity (8.68 vs 7.97), relevance (8.72 vs 8.27) and validity (94.7% vs 89.3%) at 1,610 against 47,222 tokens per instance. A single ReAct agent had 97.8% validity against 79.6% for multi-agent ReAct, though the multi-agent variant had more fully accurate comments (74.9% vs 63.6%). Metrics are LLM-judged quality, not defect recall — [Li, Dam, Ahmed](https://arxiv.org/html/2611.23283)
- RevAgent (Li, Wang, Thongtanunam et al.; arXiv Nov 2025): five fine-tuned category-specific commentators plus a critic; +12.90% BLEU, +10.87% ROUGE-L against LLaMA-Reviewer; issue-category accuracy 67.13% against 60.32% with a single fused agent; the critic mattered most. Small open models and text-overlap metrics — [RevAgent](https://arxiv.org/html/2511.00517v1)
- OpenCodeReview (deterministic rule-guided dispatch to file-level sub-agents, grounded file review, filter-only reflection) against general coding agents on AACR-Bench: F1 25.10% against 11.57% for Claude Code on Claude-4.6-Opus, with 385K against 5,664K tokens per sample; precision 33.90% against 7.23%, recall 20.00% against 28.90%. No component ablation — [OpenCodeReview](https://arxiv.org/html/2608.09290)
- SWR-Bench: the tool-using SWR-Agent (mean F1 12.61%) did not beat the plain single-prompt LLM-Reviewer (12.49%) and both trailed PR-Review (18.73%) — [SWR-Bench](https://arxiv.org/html/2509.01494v1)
- CodeAgent (2024, older): about 14% recall improvement over ReAct for inconsistency detection. Snippet only — [CodeAgent](https://arxiv.org/html/2402.02172v5)
- CodeReviewBench: a minimal agent found the same 48 of 136 gold issues across three model stacks; the authors read this as the harness setting recall more than the model — [CodeReviewBench](https://arxiv.org/html/2611.26942)

**Repository context and retrieval**
- SWE-PRBench: all 8 models score lower as context is added (composite score A / B / C: Claude Sonnet 4.6 0.190 / 0.135 / 0.122; DeepSeek V3 0.181 / 0.132 / 0.118; GPT-4o 0.134 / 0.110 / 0.090). Contextual-issue score for Sonnet 4.6 fell from 0.22 to 0.10 when file content was added. A 2,000-token diff-with-summary prompt beat a 2,500-token full-context prompt on all 8 models. Single author, 100-PR sample, single run — [SWE-PRBench](https://arxiv.org/html/2603.26130v1)
- AACR-Bench: retrieval is not uniformly helpful. Claude-4.5-Sonnet F1 14.46 with no context, 13.48 with embedding retrieval, 9.98 with BM25; DeepSeek-V3.2 best with BM25 (15.59 against 9.71 with none). For single-shot methods recall falls as the issue needs wider context (GPT-5.2 50.66 / 43.82 / 42.92 for diff / file / repository-level issues); agents can gain at repository level (DeepSeek-V3.2 4.28 / 4.64 / 8.00) — [AACR-Bench](https://arxiv.org/html/2601.19494)
- Kuaishou code slicing (key bug inclusion): raw diff 23.70; parent function 31.85; left data-flow slice 37.04; full flow 39.26. Targeted static slicing of related code helped where generic context did not — [Lu et al.](https://arxiv.org/html/2505.17928v2)
- ContextCRBench: textual context (issue and PR description) gave larger gains than code context. Snippet only — [ContextCRBench](https://arxiv.org/html/2511.07017v1)
- RovoDev ablation: removing review guidelines cost 5 points; persona, chain-of-thought, PR info and Jira info each 1-3 points — [RovoDev](https://arxiv.org/html/2601.01129v2)

**Fine-tuning on review data**
- BitsAI-CR: LoRA fine-tuning against a 219-rule taxonomy; base model without the taxonomy had 16.83% precision (30.92% with filter) against 57.03% (65.59% with filter) for the fine-tuned taxonomy pipeline. A "data flywheel" retires rules whose outdated rate or precision falls below targets (about 25% and 65%) — [BitsAI-CR](https://arxiv.org/html/2501.15134v1)
- CodeReviewBench: fine-tuning on accept/ignore labels improved PR-level F1 by 3.3 points over the base model — [CodeReviewBench](https://arxiv.org/html/2611.26942)
- RevAgent: all-few-shot agents scored BLEU 5.09 against 8.61 with fine-tuned agents (small open models) — [RevAgent](https://arxiv.org/html/2511.00517v1)
- Kuaishou: fine-tuned pre-LLM baselines found almost none of the real faults (key bug inclusion: CodeReviewer 0.00, CCT5 2.22, LLaMA-Reviewer 2.22) against up to 42.22 for the LLM pipeline — [Lu et al.](https://arxiv.org/html/2505.17928v2)

**Chain-of-thought, checklists, reasoning models**
- Kuaishou: chain-of-thought raised key bug inclusion in most paired settings (for example 34.81 to 37.04; 26.67 to 31.11), with smaller or mixed gains on simpler context slices — [Lu et al.](https://arxiv.org/html/2505.17928v2)
- BitsAI-CR filter: reasoning-first raised recall (81.80% against 77.50%) and precision slightly over direct conclusion, at about 18 times the latency — [BitsAI-CR](https://arxiv.org/html/2501.15134v1)
- SWR-Bench: reasoning models generally did better (Qwen-2.5-R1-14B F1 15.95% against 9.01% for Qwen-2.5-14B); the gain was not uniform (the 7B reasoning variant was worse) — [SWR-Bench](https://arxiv.org/html/2509.01494v1)
- Kuaishou: line-number formatting of the diff changed key bug inclusion (relative 42.96, inline 37.04, none 30.37) — [Lu et al.](https://arxiv.org/html/2505.17928v2)

### Inferences
- No technique raised precision and recall together. Repeats, parallel reviewers and reflexion move recall; filters, validators and conservative agents move precision. Net F1 gains are small (a few points absolute) in every study that reports both.
- Evidence for multi-agent role specialisation is weak for strong models: the only controlled single-vs-multi comparison found single-agent equal or better at about one thirtieth of the tokens. Positive multi-agent results come from small fine-tuned models or lack ablations.
- "More context" hurt or did nothing in the two controlled context studies; selected context (data-flow slices, issue text, review guidelines) helped. This matches a selection-over-volume reading, though SWE-PRBench is a single-author preprint on 100 PRs.
- The strongest filter in production (RovoDev) was a small classifier trained on real outcome labels; LLM judges asked to check factual correctness added little there.
- Reflexion gains shrink with model strength (GPT-5.2 gains were not significant).

### Gaps
- No study compares aggregation methods (union, majority vote, LLM merge) or reports precision at each n.
- No study isolates checklist prompting for defect finding with a modern model; the nearest are BitsAI-CR's rule taxonomy and RovoDev's guideline ablation.
- Hydra-Reviewer's own paper (journal-first at FSE 2026) and Meta, Google and Tencent industrial papers were not retrieved; I have no numbers from them.
- No ablation of cross-model ensembles beyond SWR-Bench's Multi-Agg, whose numbers I did not get.

## What is known about run-to-run variance and about aggregating several runs?

### Takeaway
Repeated runs of the same reviewer find largely different true issues: on SWR-Bench only 27 correctly found change-points were common to five runs of one model, and aggregating ten runs more than doubled recall. Most benchmarks still report one run per configuration, and few quantify run-to-run variance.

### Cited Findings
- SWR-Bench: only 36 successfully identified change-points overlapped across different LLMs and only 27 across five independent runs of the same LLM; the authors conclude detections are unstable and partly random. This motivated aggregation, with the gains listed above (recall 13.91% to 30.44% at n=10 for Gemini-2.5-Flash) — [SWR-Bench](https://arxiv.org/html/2509.01494v1)
- Klishevich, Denisov-Blanch, Obstbaum, Ciobanu, Kosinski, "Measuring Determinism in Large Language Models for Software Code Review" (arXiv Feb 2025): GPT-4o mini, GPT-4o, Claude 3.5 Sonnet, LLaMA 3.2 90B on 70 Java commits, five repeats at temperature 0; responses varied to different degrees, so test-retest reliability is limited even at temperature 0. I saw only the abstract; no numbers — [Klishevich et al.](https://arxiv.org/abs/2502.20747)
- Atil et al., "Non-Determinism of 'Deterministic' LLM Settings" (general, not code review): accuracy variation up to 15% across runs under settings meant to be deterministic. Snippet only — [Atil et al.](https://arxiv.org/pdf/2408.04667)
- SWE-PRBench reports a single run per model at temperature 0 and uses bootstrap confidence intervals over PRs; its top four models are statistically indistinguishable — [SWE-PRBench](https://arxiv.org/html/2603.26130v1)
- CR-Bench-v2 judges disagree on level but agree on direction: one judge gave the highest Usefulness Rate for all nine systems, another the lowest KDDR for eight of nine — [CR-Bench-v2](https://arxiv.org/html/2611.02566v2)
- CodeReviewBench (population level, not per-PR): 12 of 15 tools vary by less than 5 points month to month (median 1.8); 61% of tool pairs are distinguishable — [CodeReviewBench](https://arxiv.org/html/2611.26942)
- Kuaishou ran single-reviewer experiments three times and averaged; ranges are in an appendix I did not read — [Lu et al.](https://arxiv.org/html/2505.17928v2)
- Anecdotal, not peer reviewed: a single-author blog post reviewing one seeded file 51 times with small local models reports run-to-run Jaccard of 0.52 (7B model) and 0.07 (1.5B) and argues majority voting selects persistent findings, not correct ones. Snippet only — [dev.to post](https://dev.to/tauridev/i-had-a-local-llm-review-the-same-code-51-times-majority-voting-picks-persistence-not-correctness-4g15)

### Inferences
- A single review run samples a minority of what the model can find. Union-style aggregation recovers recall, at the price of more candidates to filter; SWR-Bench's own caveat is that precision does not improve comparably.
- Single-run benchmark differences of a few F1 points between models or harnesses are likely within noise, given the low run-to-run overlap and the judge-level differences reported.
- Intersection or majority voting would probably cut recall sharply (27 common hits across five runs), but no peer-reviewed study measured this directly.

### Gaps
- No paper gives recall or precision as a function of the number of runs in a table, a saturation point, or variance (standard deviation) of F1 across runs for a current frontier model.
- No study measures finding-level stability for agentic reviewers (Claude Code, Codex) specifically.
- Klishevich et al. numbers were not retrieved.

## What is known about LLMs rating severity or priority of defects, and how well that matches human ratings?

### Takeaway
Very little is measured directly. Where agreement on severity is reported it is the weakest of all judged dimensions, and humans also agree poorly with each other (weighted kappa 0.315 in one study). Detection rates are somewhat higher for defects that humans labelled severe.

### Cited Findings
- SWR-Bench has its judge assign severity on a 1-10 scale, calls it subjective, and reports that severity agreement was the lowest across all evaluator pairs (three humans, two LLMs), below hit agreement (89.2%-94.9%) and type agreement (human-LLM 69.4%-94.8%; human-human 67.4%-83.6%) — [SWR-Bench](https://arxiv.org/html/2509.01494v1)
- Tufano et al. controlled experiment: two external developers rating issue severity on a 1-3 scale reached weighted kappa 0.315 (strong 1-vs-3 disagreement on 5% of issues). Issues added by GPT-4 reviews averaged severity 1.6, against 2.2 for injected defects; the model missed some high-severity injected issues — [Tufano et al.](https://arxiv.org/html/2411.11401v3)
- MCR-Bench hit rate by human-labelled severity (average over models): trivial 0.4053, minor 0.4043, normal 0.4510, major 0.5161, blocker 0.4221, critical 0.5229 — [MCR-Bench](https://arxiv.org/html/2608.27442)
- CR-Bench-v2 with Reflexion: high-severity detection 45.8% (GPT-5.2) and 48.8% (GPT-5-mini) against medium-severity 27.0% and 26.0%; smaller open models showed no clear severity difference. 92.5% of its verified defects are medium or high severity — [CR-Bench-v2](https://arxiv.org/html/2611.02566v2)
- CodeReviewBench: low-severity issues show lower recall, which the authors attribute to developers not acting on them, not to tool capability — [CodeReviewBench](https://arxiv.org/html/2611.26942)
- SWE-PRBench prompts for P0/P1/P2 labels but reports no per-severity scoring — [SWE-PRBench](https://arxiv.org/html/2603.26130v1)
- Related classification evidence: classifying review comments into 17 fine-grained categories, the best model (Llama 3.1-405B) reached average F1 46.2. Snippet only — [Fine-grained review comment classification](https://arxiv.org/html/2508.09832v1)
- A 2026 multi-agent audit case study reports severity Cohen's kappa 0.458 (95% CI roughly 0.01 to 0.81) between two coders, against 0.80 for category; not a code review benchmark, coder not independent. Snippet only — [Iterative Audit Convergence](https://arxiv.org/pdf/2605.12280)

### Inferences
- Binary judgements (did the review hit this issue; is this comment valid) reach kappa about 0.7 or higher between LLM judges and humans across several benchmarks; ordinal severity does not, for LLMs or for humans. Severity labels from an LLM reviewer should be treated as low-reliability unless anchored to concrete criteria.
- Models find a larger share of human-labelled severe defects than minor ones (about 46-52% against 26-40%), while the extra findings they volunteer skew low severity. Both are consistent with severity being more a property of the finding mix than something models rate well.

### Gaps
- I found no study whose primary subject is LLM-vs-human agreement on defect severity or priority in code review, and no reported kappa between an LLM reviewer's own severity labels and human severity labels.
- SWR-Bench's numeric severity agreement values were not retrieved (only "lowest").
- No study tests whether severity calibration improves with rubrics, examples or repeated-run voting.
