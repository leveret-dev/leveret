# andaru#286: v5 lens run scored against CodeRabbit

Scored: the fifteen v5 lens reports and the filter report (`FILTER.md`, 129 distinct entries from 270 raw candidates).
Key, key ids and the found / partial / mention / missed standard are those of `andaru-v3/SCORING-286.md`.
27 scorable key findings (K26 and K28 are `n/a-later-code`), 11 of them CodeRabbit Majors.
The machine-readable rows are in `scoring-v5-286.tsv`: one row per filter entry, and one per key finding with no filter entry.

Method notes:

- Nothing was run. Judgements rest on the reports, on the earlier scoring rows they match, and on reading the cited lines in the `pr` branch for the rows that have no earlier counterpart (F26, F29, S26, S01, CLN4, CLN5, CLN19, K21).
- Lens codes are the filter's: CVC, CLN, CON, EXT, FP, II, LL, PR, RES, SEC, SIB, ST, UI, TS, TH.
- Non-key test gaps: `real` where the earlier scoring judged the same gap real, `valid-decline` otherwise.
- No lens made an online lookup. `external-contracts`, `claims-vs-code` and `sibling-parity` each state that provider and library facts rest on memory. The allowance was not used.

## 1. Key table

| Key | CR sev. | Finding | v5 | v5 lenses | Filter entry | Filter verdict | v3 | Control |
|---|---|---|---|---|---|---|---|---|
| K1 | Major | Probe refuses a layout-4 audit DB | found | EXT1, II1, CLN-O2, PR12, TS7 | F01 | confirmed | found | found |
| K2 | Major | forceAfter + `Unchanged` loops | found | CVC1, FP1, II4, LL1, PR4, TH1 | F03 | confirmed | found | found |
| K3 | Major | Hetzner 201 with a running action reported as published | found | EXT12 | S14 | suspicious (unprobed) | missed | missed |
| K4 | Major | Porkbun `editByNameType` rewrites every record with the first one's TTL | partial | EXT13, SIB7, ST11, CVC9 | F16; S14 | confirmed; suspicious | partial | missed |
| K5 | Major | Combined Custom template naming one family reports the other published | missed | - | - | absent | missed | missed |
| K6 | Major | Custom sends an empty address placeholder | found | CVC2, CLN-O4, EXT18, FP4, LL2, PR5, SIB4, ST1 | F04 | confirmed | found | found |
| K7 | Major | TCP fallback resends without TSIG | mention | SIB (outside-lens note) | - (T1 names the fallback as untested) | absent | found | missed |
| K8 | Major | Unsigned NOERROR reply accepted | found | CVC6, EXT2, FP6, SEC2 | F06 | confirmed | found | found |
| K9 | Major | Expired job marks no family failed | found | CVC18, CON9, FP12, II8, LL10, RES9, ST5, UI2, UI3 | F09 | confirmed | found | partial |
| K10 | Major | Tentative / DAD-failed addresses eligible | found | EXT6, LL6 | S04 | suspicious (probed) | found | found |
| K11 | Minor | `DDNS_UNAVAILABLE` missing from the error-code enum | missed | - | - | absent | missed | missed |
| K12 | Minor | One TTL range for providers with higher minimums | found | CVC22, EXT11, SIB8 | S15 | suspicious (unprobed) | found | found |
| K13 | Minor | Body escaping chosen from the unexpanded Content-Type | missed | - | - (D03 is adjacent) | absent | missed | missed |
| K14 | Minor | Encoded forms of a secret not redacted | found | CVC4, EXT16, FP20, LL11, PR15, RES7, SEC6, SIB14 | F07 | confirmed | found | found |
| K15 | Minor | Hetzner `set_records` drops the comment | found | CVC9 | S14 | suspicious (unprobed) | found | missed |
| K16 | Minor | Failed notification publish not retried | mention | FP (inventory E13, judged to hold) | - | absent | found | missed |
| K17 | Minor | `handle` applies a result without a hash check | mention | FP (inventory E10, not filed) | - | absent | found | missed |
| K18 | Minor | `LastCheck` set before the job is published | found | CON8, FP11, LL9, RES14, ST7 | F22 | confirmed | found | missed |
| K19 | Minor | Ethernet uplink with absent MAC falls back to the link name | found | CLN-O3 with CLN18 (TH3: mention, untested branch) | S07 | suspicious (probed) | missed | missed |
| K20 | Minor | Changed entry starts a second job while the first is in flight | found | CON2, ST12 | S08 | suspicious (probed) | found | missed |
| K21 | Minor | One family's success resets entry-wide Failures | found | ST13 (CON15 partial, TH28 as a test gap) | S18 | suspicious (unprobed) | found | missed |
| K22 | Minor | Test indexes `jobs[0]` before guarding | missed | - | - | absent | found | missed |
| K23 | Minor | `createDDNSEntry` carries OpenVPN's description | missed | - | - | absent | found | missed |
| K24 | Minor | Mixed-case TSIG key name | found | CVC7, EXT3, LL4, SIB15 | S02 | suspicious (probed) | found | found |
| K25 | Major | Answer cut to 200 bytes before redaction | found | among F07's lenses | F07 | confirmed | found | missed |
| K27 | Minor | Delegated ULA /64 builds a published host address | mention | SIB10 (one sentence: "the delegated branch has no such split") | - (F15 is the static side) | absent | missed | missed |
| K29 | Minor | `resolveReferences` has no `ddns` case | found | CLN-O1, PR3, SIB11 | F10 | confirmed | found | found |

Notes:

- K3: EXT12 states the mechanism and the consequence ("an action that later fails is recorded as published and never resent") as a suspicion from memory. That meets the found standard; the filter did not look it up and left it unprobed.
- K4: as in v3, the Porkbun fact appears as one clause of a several-records candidate. SIB7 reads it as benign ("Hetzner and Porkbun converge to one address"); none states the overwritten TTL.
- K5: `security` has an outside-lens line on the copied outcome ("report one outcome for every family in `all`"), not the template that names one family. Scored missed, as the same remark was in v3.
- K21: ST13 is CodeRabbit's scenario exactly (IPv6 fails, turns waiting, an IPv4-only job succeeds, the IPv6 retry is cancelled).

## 2. Counts

| | v5 | v3 | Control |
|---|---|---|---|
| All 27: found | 17 | 20 | 9 |
| All 27: partial / mention / missed | 1 / 4 / 5 | 1 / 0 / 6 | 1 / 0 / 17 |
| Majors (11): found | 8 | 8 | 5 |
| Majors: partial / mention / missed | 1 (K4) / 1 (K7) / 1 (K5) | 1 (K4) / 0 / 2 (K3, K5) | 1 (K9) / 0 / 5 |

- Found by v5 and not v3: 2 (K3, K19). v3 and v5 together: 22 of 27.
- Found by v3 and not v5: 5 (K7, K16, K17, K22, K23).
- Found by none of the three: 5 (K4, K5, K11, K13, K27). K4 is partial in v3 and v5; K27 is a mention in v5.
- The control found nothing that v5 missed. v5 found 8 the control did not (K3, K9 in full, K15, K18, K19, K20, K21, K25).

Regressions and their likely cause:

| Key | Likely cause |
|---|---|
| K7 (Major) | The line was examined and passed. `external-contracts` inventory: "UPDATE is idempotent so the TCP repeat is safe"; `failure-paths` P6: "falls back to TCP with the same message: hold". `local-logic` filed nothing on it this run. `sibling-parity` wrote the doubt ("unsure whether `miekg/dns` re-signs cleanly") as an outside-lens note with no candidate, so the filter never saw it. Run-to-run variance plus a doubt that was not filed. |
| K16 | `failure-paths` inventory E13 judged the publish failure to hold ("a failed raise is retried only at the next failure") and did not follow the held entry, which has no next failure. `state-consistency` filed nothing. Variance. |
| K17 | `concurrency`'s matrix: "Result matched by job ID: holds". `failure-paths` E10 described the stale result and withheld it ("not listed as a candidate: low value"). Self-suppression by the lens. |
| K22 | `test-soundness` filed 8 candidates (12 in v3). It read `ddns_test.go:111` for a time comparison only. Variance. |
| K23 | `internal-interactions` lists `openapi.json` under "Not checked"; `project-rules` compared status codes and capabilities only. Several pre-walk lists named `openapi.json` around line 8373, for other checks. Variance: v3 caught it only because one lens read the operation's description. |

## 3. Found by v5, missed by v3

| Key | What made the difference |
|---|---|
| K3 | Chance. Same lens as v3 (`external-contracts`), no lookup made (the report says the provider documentation was not read online), and the pre-walk list did not point at it. The lens recalled this time that Hetzner writes are actions. |
| K19 | The new `cleanup` lens, through the outside-lens rule. CLN18 compared `link` with its three sibling copies as a duplication and listed the differences; CLN-O3 followed the fallback to its consequence (another interface's address is published). v3's `local-logic` had judged the copy "same rule" and stopped. The pre-walk list of `cleanup` did not name the function; `engine/ddns.go` is in the diff. |

## 4. New lenses

Key findings:

| Lens | Raw | Key found | Also found by another lens | Only this lens |
|---|---|---|---|---|
| cleanup | 33 (28 + 5 outside-lens rows) | K1 (O2), K6 (O4), K19 (O3 with C18), K29 (O1) | K1, K6, K29 | K19 |
| ui-behaviour | 16 | K9 (C2, C3) | K9 (eight other lenses) | - |
| sibling-parity | 17 | K6 (C4), K12 (C8), K14 (C14), K24 (C15), K29 (C11); K4 partial (C7); K7 and K27 as mentions | all | - |

- All four of `cleanup`'s key hits are outside-lens rows. Its 28 in-lens rows hold no key finding.
- `sibling-parity` C14 and C15 are marked outside lens too; its in-lens key hits are K6, K12 and K29.

Sampled non-key candidates:

| Lens | Sample and judgement | Totals |
|---|---|---|
| cleanup (13 of 28) | valid-decline: C1, C3, C4, C5, C7, C12, C17, C19, C24, O5. unsettled: C9 (needs the caller trace it names). not-defect: C15 (house pattern, as the row says), C27 (documented). | real 0, valid-decline 10, not-defect 2, unsettled 1, wrong 0 |
| ui-behaviour (all 14) | real: C4 (`nextTry` shown on a held entry; `due` tests `Held` first), C7 (`safePointer` lacks `secrets`; v3 N18), C11 (`observe` never clears `Current` for a check source), C12 (`ctl.go:451` prints the save text for the POST), C13 (stale notice; v3 N16). valid-decline: C1, C5, C6, C9, C10, C14, C16. not-defect: C8. unsettled: C15. | real 5, valid-decline 7, not-defect 1, unsettled 1, wrong 0 |
| sibling-parity (all 11) | real: C1 (recovery copy refused; v3 N56, probe run by the lens), C3 (credentials in the durable log; v3 N01), C12 (base64 half; v3 N06), C16 (test gaps; v3 N51). valid-decline: C5, C9, C10, C13, C17. unsettled: C2, C6. | real 4, valid-decline 5, unsettled 2, wrong 0 |

- `cleanup`'s in-lens rows are accurate (the three I checked in the code hold) and none is a defect an author must fix. 16 are the filter's Nit block S43 to S58, 9 are declinable.
- `ui-behaviour` produced the only real findings of this run that v3 lacked (C4, C11, C12), all Low.
- `sibling-parity` found the recovery-copy defect (v3: `project-rules` alone), and its pre-walk list had named `lan_closure.go`.

## 5. Filter quality

Every `confirmed` entry (37):

| Class | Count | Entries |
|---|---|---|
| Key hit | 9 | F01 (K1), F03 (K2), F04 (K6), F06 (K8), F07 (K14, K25), F09 (K9), F10 (K29), F22 (K18); F16 (K4, partial) |
| Real non-key | 19 | F02, F05, F08, F12, F17, F18, F19, F20, F21, F24, F26, F29, T1, T2, T3, T4, T5, T6, T8 |
| Valid-decline | 9 | F11, F13, F14, F15, F23, F25, F27, F28, T7 |
| Not-defect / wrong | 0 | - |

- 28 of 37 confirmed entries (76%) are key hits or real. No confirmed entry is wrong. The three probes the filter ran (F03, F08, F09) are all key hits or real.
- F11 (one family's stop holds the entry) and F13 (a result produced at the deadline is dropped) are true and new; both need a narrow case and the entry is retried or the hold is the stated design, so valid-decline.

Key or real findings placed in declinable, disclosed or refuted:

- No key finding is in declinable, disclosed or refuted. None was refuted at all.
- Two findings I judge real are in declinable. D01, credentials written to the durable bus log (v3 N01; the author made the jobs non-durable in `fbb40a7`): the filter declined it because the docs in the diff state it. D03, form bodies sent unescaped (the body half of v3 N20; the author fixed it in `4ff9dad`): declined on the same ground.
- The three disclosed entries are valid-decline.

Suspicious entries (58):

- 7 are key hits (S02 K24, S04 K10, S07 K19, S08 K20, S14 K3 and K15, S15 K12, S18 K21): 8 of the 17 key findings v5 found, two of them Major (K3, K10). Three of the seven were never probed (S14, S15, S18).
- The rest: real 13, unsettled 9, valid-decline 28, not-defect 1.
- Of the 17 found keys the filter confirmed 9 and left 8 suspicious. Every Major the filter confirmed was confirmed at High or Medium.

Merging:

- Wrongly merged, 3 entries. S14 joins K3 (asynchronous action), K15 (comment dropped), the Porkbun half of K4 and zone locking: four defects with four fixes, under one unprobed verdict. S08 joins K20 with redelivery of a completed job and the non-atomic find-then-create. S13 joins four providers' transient-stop cases.
- Arguable: F07 joins K14 and K25 (CodeRabbit filed them apart; v3 merged them too), F26 joins two status defects, S05 joins three.
- Split, 2 findings. K4's material sits in F16 (confirmed) and S14 (suspicious). v3 N20 sits in F17 (confirmed) and D03 (declinable).

## 6. Non-key findings

- Filter entries I judge real that match no key finding: 34 (19 confirmed, 13 suspicious, 2 declinable).
- v3 also had 31 of them. They map to 28 of v3's 31 real non-key rows; the v3 rows v5 lacks are N61, N67 and N79 (all test gaps or test defects).
- New in v5: 3 (F26, F29, S26), all from `ui-behaviour`, all Low or Nit.
- Precision of the filter's distinct entries: 16 key hits and 34 real of 129 (39%). v3: 51 of 103 (50%). The difference is the 25 `cleanup` entries, none of them a defect.
- Other verdicts over all 129: valid-decline 67, unsettled 9, not-defect 3, wrong 0.
- S01 (a secret kept with `{}` can be repointed through a Custom template; High, hostile) is new and unsettled: `prepareDDNS` does copy the stored reference by name, and whether one write may also change `provider` or `url` was not shown.

## 7. Pre-walk

- The file CodeRabbit anchors is in the diff for every key finding. K11 and K29 sit on lines outside the diff hunks of files that are in the diff (`openapi.json`, `changes.go`).
- K1: the refusing probe is in `internal/audit/store_linux.go`, which is not in the diff. No pre-walk list names it. The five lenses that found it traced it from `LayoutVersion`.
- K29: `prewalk-sibling-parity` item 1 names `resolveReferences` and the missing `ddns` case as a likely defect, and SIB11 credits it. `cleanup` (O1) and `project-rules` (C3) found it without a pre-walk pointer, and v3 found it with no pre-walk at all.
- K19: `prewalk-claims-vs-code` item 15 named the `fleet_local.go` comparison; `claims-vs-code` still judged the mapping to hold. `cleanup`, which found it, had no pointer.
- K3: no pre-walk pointer.
- Pre-walk pointers that did not lead to the key finding: `prewalk-ui-behaviour` items 3 and 4 name `DDNS_UNAVAILABLE` and the error codes of `openapi.json` (K11, missed); `prewalk-project-rules` item 6 names `openapi.json` lines 8373 to 8376 (K23, missed).
- Outside the key, the pre-walk shows its one clear effect: `prewalk-sibling-parity` item 3 named `lan_closure.go` (not in the diff), which led to F02.
