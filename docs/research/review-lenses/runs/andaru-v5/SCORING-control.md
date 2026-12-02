# Scoring: control method (review round) against CodeRabbit, andaru#286, #267, #263

Method A ("lenses"): twelve focused reviewers per PR, scored earlier in `andaru-v3/SCORING-<n>.md`.
Method B ("control"): one reviewer running the general review-round skill (adversarial, code review, simplification and proportionality passes), scored here.
Key: CodeRabbit's findings on each PR, with the key ids and the found / partial / mention / missed standard of the earlier scoring.
The machine-readable rows are in `scoring-control.tsv` (one row per control finding and one per key finding the control missed).

## Caveats (noted, not acted on)

- Method A ran under a no-network rule and executed nothing. The control could use the network, ran tests and mutations, read miniupnpd's source, and wrote fixes. The two methods did not work under the same conditions.
- The control for #286 reports that one of its subagents briefly saw a memory file with aggregate experiment statistics.
- The control reviewed a squashed copy of each PR (heads `dd541d4`, `8d5c718`, `13fce3a`); the trees are those the lenses reviewed.
- Method A's counts of real non-key findings are taken from the earlier scoring, which three scorers wrote with slightly different thresholds for test gaps (mostly `real` in #286 and #263, mostly `valid-decline` in #267). I did not rescore them.
- My judgements of the control's non-key findings rest on reading the code as reviewed and, where a control finding matches an earlier scored row, on that row. I ran nothing. Facts about miniupnpd's source and systemd come from the control's and the filter's citations; I could not check them.
- Finding 18 of #286 holds two defects (one key, one not); it is two rows in the TSV and one finding in the precision counts.

## 1. Mapping of control findings

Rule used for non-key test gaps: `real` when the gap is on a security or authorisation path, or the control showed a surviving mutation that the earlier scoring also treated as real; `valid-decline` otherwise. Simplification and proportionality items are `valid-decline` when true and `not-defect` when they are style or scope remarks.

### andaru#286 (28 control findings; 27 scorable key findings)

| Control # | Key / non-key | Result or my judgement | Control verdict | Control sev. | CR sev. | In lenses |
|---|---|---|---|---|---|---|
| 1 | K2 | found | fixed | High | Major | found |
| 2 | non-key | real | fixed | High | - | N02 |
| 3 | K1 | found | fixed | High | Major | found |
| 4 | non-key | real | fixed | High | - | N56 |
| 5 | K6 | found | fixed | Medium | Major | found |
| 6 | non-key | real | deferred | Medium | - | N01, N25 |
| 7 | non-key | real (test gaps on security paths) | fixed | Medium | - | N64 in part |
| 8 | non-key | real (test gaps) | deferred | Low | - | N51, N63, N64, N69 |
| 9 | K14 | found | fixed | Low | Minor | found |
| 10 | K24 | found | fixed | Low | Minor | found |
| 11 | non-key | real | fixed | Low | - | N05 |
| 12 | K8 | found | fixed | Low | Major | found |
| 13 | K29 | found | fixed | Low | Minor | found |
| 14 | non-key | valid-decline | deferred | Low | - | N15 |
| 15 | non-key | real | deferred | Low | - | N06 |
| 16 | K12 | found | deferred | Low | Minor | found |
| 17 | non-key | valid-decline | rejected | Low | - | N19 |
| 18 | K10 (tentative addresses) and non-key (IPv6 pick flaps) | found; real | deferred | Low | Major | found; N04 |
| 19 | K9 | partial | deferred | Low | Major | found |
| 20, 21 | non-key | valid-decline | fixed | Low | - | new |
| 22 | non-key | valid-decline | rejected | Low | - | new |
| 23, 24 | non-key | not-defect | rejected | Low | - | new |
| 25 | non-key | real | fixed | Nit | - | N07 |
| 26 | non-key | valid-decline | fixed | Nit | - | new |
| 27 | non-key | valid-decline | rejected | Nit | - | new |
| 28 | non-key | valid-decline | rejected | Nit | - | N54 |

Key findings the control missed: K3, K4, K5, K7, K11, K13, K15, K16, K17, K18, K19, K20, K21, K22, K23, K25, K27. K26 and K28 are `n/a-later-code`, as before.

Notes:

- K9 is partial: the control states only the check-source effect ("retried after 5 minutes, not after the backoff") of the mechanism CodeRabbit reported (an expired job marks no family failed, so an interface or prefix source is never sent again).
- K7 is missed: the control names the TCP fallback only as an untested path (finding 8) and rewrote that line in a simplification (finding 26) without seeing that the retry is unsigned.
- K25 is missed: finding 9 covers escaped and overlapping secrets, not the cut to 200 bytes before redaction.
- K5 is missed: finding 5 and its fix concern the empty placeholder (K6), not the family reported as published.
- Finding 11: the control showed that half of its own reviewer's premise was wrong (a signed NOTAUTH was already retried) and fixed the half that holds.

Control totals: found 9, partial 1, mention 0, missed 17. Majors (11 scorable): found 5, partial 1, missed 5.

### andaru#267 (34 control findings; 14 key findings)

| Control # | Key / non-key | Result or my judgement | Control verdict | Control sev. | CR sev. | In lenses |
|---|---|---|---|---|---|---|
| 1 | K14 | found | fixed | High | Major | found |
| 2 | K5 | found | fixed | High | Major | mention |
| 3 | K10 | found | fixed | Medium | Major | found |
| 4 | K3 | found | fixed | Medium | Major | found |
| 5 | non-key | unsettled | deferred | Medium | - | new |
| 6 | non-key | real (test gap, mutation shown) | fixed | Medium | - | new |
| 7 | non-key | real (test gap on a capability) | fixed | Medium | - | D47 (valid-decline there) |
| 8 | non-key | real | fixed | Low | - | D26 (unsettled there) |
| 9 | non-key | valid-decline | deferred | Low | - | D41 |
| 10 | K2 | found | fixed | Low | Minor | found |
| 11 | non-key | real | fixed | Low | - | D30 |
| 12 | non-key | real | fixed | Low | - | D34 |
| 13 | non-key | valid-decline (PR body discloses) | fixed | Low | - | D47 |
| 14 | non-key | valid-decline | fixed in part | Low | - | D62, D63 |
| 15 | non-key | valid-decline | fixed in part, rest deferred | Low | - | D66, D67, D70 |
| 16 | non-key | valid-decline | rejected | Low | - | D51 |
| 17, 18 | non-key | valid-decline | deferred | Low | - | new |
| 19 | non-key | valid-decline | fixed (config), rejected (render) | Low | - | new |
| 20 | non-key | valid-decline | fixed | Low | - | new |
| 21 | non-key | valid-decline | rejected | Low | - | new |
| 22 | non-key | valid-decline | deferred | Low | - | new |
| 23 | non-key | unsettled | rejected | Medium | - | new |
| 24 | non-key | valid-decline | fixed | Low | - | new |
| 25 | non-key | real | fixed | Nit | - | D23 |
| 26 | non-key | valid-decline | rejected | Nit | - | D49 |
| 27, 29, 33 | non-key | not-defect | rejected | Nit | - | new |
| 28 | non-key | valid-decline | rejected | Nit | - | half of D34 |
| 30, 31, 32 | non-key | valid-decline | fixed | Nit | - | new |
| 34 | non-key | valid-decline | rejected | Nit | - | new |

Key findings the control missed: K1, K4, K6, K7, K8, K9, K11, K12, K13 (K13 is judged not-defect in the earlier scoring).

Notes:

- K5 is the one key finding the control found and the lenses did not file. The control reproduced it on a real kernel in a network namespace (1 of 3 datagrams passed before the fix).
- Finding 5 (an address-less listen segment keeps miniupnpd down) is unsettled: `upnpInterfaces` renders every usable link (`internal/render/upnp.go:54-58`), but whether an unplugged link loses its address and whether miniupnpd then exits was not shown by the control or by me.
- Finding 8: the earlier scoring left the line length unsettled (D26). The control and the filter both cite miniupnpd's 1024-byte buffer (`options.c:115,141`); the schema allows 256 code points of four bytes. I judge it real on that basis.
- Finding 7: the lenses listed the capability inside a wider "audit, actor, capability untested" candidate that the earlier scoring judged valid-decline because the PR body discloses the audit row. The PR body does not disclose the capability, and the control's mutation survived, so I judge this part real.
- The control read miniupnpd's source and still missed K6 and K9, which depend on that source.

Control totals: found 5, partial 0, mention 0, missed 9. Majors (6): found 4, missed 2 (K6, K8).

### andaru#263 (27 control findings; 20 key findings)

| Control # | Key / non-key | Result or my judgement | Control verdict | Control sev. | CR sev. | In lenses |
|---|---|---|---|---|---|---|
| 1 | non-key | real | fixed | High | - | D17 |
| 2 | non-key | real | fixed | High | - | D18 |
| 3 | K6 | partial | fixed | Medium | Major | found |
| 4 | K4 | found | fixed | Medium | Minor | found |
| 5 | non-key | real | fixed | Medium | - | D15 |
| 6 | non-key | real (test gap on capabilities) | fixed | Medium | - | D45 (unsettled there) |
| 7 | non-key | unsettled | deferred | Medium | - | new |
| 8 | K1 | found | fixed | Low | Minor | found |
| 9 | K2 | found | fixed | Low | Major | found |
| 10 | non-key | real | **rejected** | Low | - | D16 |
| 11 | non-key | real (test defect) | fixed | Low | - | new |
| 12 | non-key | real (test gaps) | partly fixed, rest deferred | Low | - | D35, D84 |
| 13 | K19 | found | deferred | Low | Trivial | found |
| 14 | non-key | real (endpoint half) | deferred | Low | - | D28; D66 |
| 15 | non-key | real | deferred | Low | - | D25 |
| 16 | non-key | valid-decline | rejected | Low | - | new |
| 17 | non-key | valid-decline | fixed | Low | - | D28 in part |
| 18 | non-key | valid-decline | fixed | Low | - | new |
| 19 | non-key | valid-decline | partly fixed | Low | - | new |
| 20 | non-key | valid-decline | deferred | Low | - | new |
| 21, 22 | non-key | valid-decline | rejected | Low | - | new |
| 23 | non-key | real | fixed | Nit | - | D20 |
| 24 | non-key | valid-decline | fixed | Nit | - | new |
| 25 | K14 | found | deferred | Nit | Minor | found |
| 26 | non-key | valid-decline | deferred | Nit | - | new |
| 27 | non-key | valid-decline | rejected | Nit | - | new |

Key findings the control missed: K3, K5, K7, K8, K9, K10, K11, K12, K13, K15, K16, K17, K18, K20.

Notes:

- K6 is partial, by the standard that made local-logic's C5 partial: the control reports the routed `/0` case and its fix refuses only `/0`; a narrower routed prefix that covers the endpoint is not stated.
- Finding 10 is the same defect as D16, which Codex reported (P1) and the author fixed in `9bc21b0`. `internal/generation/realize.go:392-396` logs a failed `networkctl delete` and goes on to reload, so a changed device can keep its old peers and keys while the apply reports success. The control's reason for rejecting (an absent device must not fail a retried rollback) is a constraint on the fix, not a reason the defect does not exist.
- Finding 11 is new: `cmd/andaru/wgstatus_test.go:32` passes a path in a directory that does not exist, so the case still fails when the path check at `cmd/andaru/wgstatus.go:45` is removed.
- Finding 7 (the delete before reload may be unnecessary on systemd 257 and later) is unsettled: it needs a lab run.

Control totals: found 5, partial 1, mention 0, missed 14. Majors (3): found 1 (K2), partial 1 (K6), missed 1 (K9).

## 2. Comparison

A key finding counts for a method only when its result is `found`. Partial and mention results are named below the table.

| Scope | Scorable key | Both | Lenses only | Control only | Neither | Lenses found | Control found |
|---|---|---|---|---|---|---|---|
| #286 all | 27 | 9 | 11 | 0 | 7 | 20 | 9 |
| #267 all | 14 | 4 | 4 | 1 | 5 | 8 | 5 |
| #263 all | 20 | 5 | 9 | 0 | 6 | 14 | 5 |
| **Total all** | **61** | **18** | **24** | **1** | **18** | **42** | **19** |
| #286 Major | 11 | 5 | 3 | 0 | 3 | 8 | 5 |
| #267 Major | 6 | 3 | 1 | 1 | 1 | 4 | 4 |
| #263 Major | 3 | 1 | 1 | 0 | 1 | 2 | 1 |
| **Total Major** | **20** | **9** | **5** | **1** | **5** | **14** | **10** |

Members:

- #286 both: K1, K2, K6, K8, K10, K12, K14, K24, K29. Lenses only: K7, K9 (control partial), K15, K16, K17, K18, K20, K21, K22, K23, K25. Neither: K3, K4 (lenses partial), K5, K11, K13, K19, K27.
- #267 both: K2, K3, K10, K14. Lenses only: K1, K4, K7, K8. Control only: K5 (lenses mention). Neither: K6, K9, K11, K12, K13.
- #263 both: K1, K2, K4, K14, K19. Lenses only: K3, K6 (control partial), K8, K10, K11, K13, K15, K18, K20. Neither: K5 (lenses mention), K7, K9, K12, K16, K17.
- Majors, lenses only: #286 K7, K9, K25; #267 K8; #263 K6. Control only: #267 K5. Neither: #286 K3, K4, K5; #267 K6; #263 K9.

Real findings outside the key:

| PR | Lenses: real non-key | Control: real non-key | Of the control's: also in lenses | New |
|---|---|---|---|---|
| #286 | 31 | 9 | 9 | 0 |
| #267 | 7 | 6 | 5 | 1 (finding 6) |
| #263 | 24 | 10 | 9 | 1 (finding 11) |
| **Total** | **62** | **25** | **23** | **2** |

- The #286 count of 9 includes the second defect of finding 18.
- Three of the 23 were in the lens reports but not scored real there: #267 finding 7 (D47, valid-decline), #267 finding 8 (D26, unsettled) and #263 finding 6 (D45, unsettled). The control settled the last two by reading source or running mutations.
- 39 of the lenses' 62 real non-key findings have no counterpart in the control (62 less the 23 shared).

## 3. Precision

| PR | Method | Distinct findings | Key hits | Real non-key | Key or real | Share |
|---|---|---|---|---|---|---|
| #286 | lenses | 103 | 20 | 31 | 51 | 50% |
| #286 | control | 28 | 10 | 8 | 18 | 64% |
| #267 | lenses | 84 | 9 | 7 | 16 | 19% |
| #267 | control | 34 | 5 | 6 | 11 | 32% |
| #263 | lenses | 91 | 14 | 24 | 38 | 42% |
| #263 | control | 27 | 6 | 10 | 16 | 59% |
| **Total** | **lenses** | **278** | **43** | **62** | **105** | **38%** |
| **Total** | **control** | **89** | **21** | **24** | **45** | **51%** |

- Key hits are distinct findings that match a key finding, partial matches included (lenses: #286 D20, #267 D02; control: #286 finding 19, #263 finding 3).
- The control's other 44 findings: valid-decline 36, not-defect 5, unsettled 3, wrong 0.
- 25 of the 89 findings come from the simplification and proportionality passes alone (#286: 6, 20, 21, 23, 24; #267: 19 to 23, 29 to 34; #263: 7, 18 to 22, 24, 26, 27). One of them is real (#286 finding 6, credentials in `bus.db`); none is a key hit. Without the 25 the control has 64 findings, 44 of them key or real (69%).
- Severity: the control rated four CodeRabbit Majors as Low (#286 K8, K9, K10; #263 K2).

What the control rejected:

- No rejected finding is a key finding. Five key findings were deferred, not fixed: #286 K10, K12 and K9 (partial); #263 K19 and K14.
- One rejected finding is real: #263 finding 10 (D16, failed `networkctl delete` only logged).
- #267 finding 28 (literal `\x41` decoded) was rejected; the earlier scoring holds it as half of a real row (D34), whose other half the control fixed (finding 12). On its own I judge it valid-decline.
- The other rejections are valid-decline or not-defect: #286 findings 17, 22, 23, 24, 27, 28; #267 findings 16, 21, 23 (unsettled), 26, 27, 29, 33, 34 and the render half of 19; #263 findings 16, 21, 22, 27.

## 4. Filter stage for #267

Key findings against the filter report:

| Key | CR sev. | Lenses | Filter entry | Filter verdict |
|---|---|---|---|---|
| K1 | Minor | found | C3 | confirmed |
| K2 | Minor | found | C10 | confirmed |
| K3 | Major | found | C2 (S6 for the networkd race) | confirmed |
| K4 | Minor | found | X1; C17 for the 409 text | disclosed; confirmed in part |
| K5 | Major | mention | - | absent |
| K6 | Major | missed | - (C7 is adjacent, another mechanism) | absent |
| K7 | Minor | found | S26 | suspicious |
| K8 | Major | found | S3 | suspicious |
| K9 | Minor | missed | - (C9 is another check) | absent |
| K10 | Major | found | S2 | suspicious |
| K11 | Minor | missed | - | absent |
| K12 | Minor | missed | - | absent |
| K13 | Minor | missed | - | absent |
| K14 | Major | found | C1 (C11 for the missing test) | confirmed |

- Of the 8 key findings the lenses found: 4 confirmed, 3 suspicious (two of them Major: K8, K10), 1 disclosed.
- One key finding was put in declinable, disclosed or refuted: K4, as X1. The placement follows the PR body, which had rejected the point in its own round 1; CodeRabbit raised it again and the author then fixed it. Only its 409 message survives, as C17. No key finding is in declinable or refuted.
- No finding I judge real is in declinable, disclosed or refuted. The seven real non-key rows of the earlier scoring are C5 (D15), C13 (D23), C15 (D30), C19 (D34), C4 (D45), C24 (D74) and S20 (D82, suspicious). The control's real findings 7 and 8 are in C23 and S11.
- The filter recovered nothing the lenses did not file: K5, a mention in one lens report, is absent.

The 28 `confirmed` entries, all classified:

| Class | Count | Entries |
|---|---|---|
| Key hit | 6 | C1 (K14), C2 (K3), C3 (K1), C10 (K2), C11 (K14, the missing test), C17 (K4, in part) |
| Real non-key | 7 | C4, C5, C13, C15, C19, C23 (for the capability), C24 |
| Valid-decline (true, an author could leave it) | 15 | C6, C7, C8, C9, C12, C14, C16, C18, C20, C21, C22, C25, C26, C27, C28 |
| Not a defect, or wrong | 0 | - |

All 28 were classified by matching them to rows of the earlier scoring. Ten were also read in the code for this report: C1, C2, C4, C10, C13, C14, C15, C17, C19, C24. C9 rests on the filter's citation of miniupnpd's source, which I could not check.

## 5. What each method gets that the other does not

Only what the rows above show.

Lenses, not the control:

- 24 key findings, 5 of them Major, against 1 the other way.
- State and ordering defects inside the engine coordinator: #286 K16, K17, K18, K20, K21, and the full form of K9.
- Protocol and redaction details next to a defect the control did find: #286 K7 (unsigned TCP retry, beside K8 and K24) and K25 (truncation before redaction, beside K14).
- Web screen state defects: #263 K3, K10, K11, K13, K15. The control found one web key finding (K14) and lists the web code as not run in all three reviews.
- Defects in the tests themselves and small contract text: #286 K22, K23, K15; #267 K7; #263 K8, K20.
- Interaction with another subsystem: #267 K8 (policy IPsec) and K1, K4.
- Volume of real findings outside the key: 62 against 25; 39 have no counterpart in the control.

Control, not the lenses:

- One key finding, #267 K5 (Major), reproduced on a real kernel. A lens had described it and not filed it.
- Settled facts: two rows the earlier scoring left unsettled (#267 D26 by reading miniupnpd's source, #263 D45 by mutation), and one wrong half of a premise removed (#286 finding 11).
- Two new real findings, both test weaknesses found by mutation: #267 finding 6 and #263 finding 11.
- Simplification and proportionality findings (25 from those passes alone): one real (#286 finding 6), no key hit.
- A verdict on every finding, with a fix and a test that was red before for most of the key hits and real findings; and one wrong verdict (#263 finding 10 rejected).

Neither method:

- 18 key findings, 5 of them Major. They include provider API facts (#286 K3, K4, K5), error-code enums in `openapi.json` (#286 K11, #263 K16), web screen behaviour (#267 K11, K12, K13; #263 K9, K12) and two miniupnpd facts (#267 K6, K9) that the control missed although it read that source.
