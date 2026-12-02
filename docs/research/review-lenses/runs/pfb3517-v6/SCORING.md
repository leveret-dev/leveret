# Scoring: lenses v6 (discovery, merge, probe) on pfBlockerNG#3517, against baseline R11

Scope: 15 lens reports, the pre-walk files, `MERGED.md` (170 entries from 263 raw candidates) and nine probe reports in this directory (184 probe rows, because 12 entries were split). Answer key: `ai-harness-settings/docs/multi-model-review-stats/data/blind/R11` (48 issues; verdict = 2-of-3 judges, severity = median of the agreeing judges). The pool is the 46 issues with a `confirmed` (32) or `valid_declined` (14) majority; I22 and I39 had no majority. The comparison run is `../pfb3517-v3/SCORING.md` (12 lenses, discovery only, 196 raw candidates).

Method notes:

- Same method and definitions as the v3 scoring. Nothing was run by the scorer; every judgement comes from reading the reports and the checkout at `8ce115ea`. The lenses and the probes did run code, and their output is taken as reported.
- `found` needs the same mechanism in a numbered candidate. A pool issue seen only in an outside-lens line, an inventory row, an unnumbered bullet or a passing remark is `mention`. `partial` is the same facts or part of the mechanism.
- Candidate refs use the prefixes of `MERGED.md`: cvc claims-vs-code, cln cleanup, con concurrency, ext external-contracts, fp failure-paths, ii internal-interactions, ll local-logic, pr project-rules, res resources, sec security, sib sibling-parity, st state-consistency, th test-honesty, ts test-soundness, ui ui-behaviour.
- A compound candidate counts once as raw and once per issue it states (ll:C3 covers I4 and I24; cvc:C1 covers I37 and I38; cln:C8 covers I9 and I23; cln:C15 covers I10 and I26).
- I41 is counted as minor, as in v3 (the agreeing judges split minor/nit).
- This is one run of each lens set. A difference of two or three issues between v3 and v6 in one slice is within what one run can move; section 8 says where that applies.

## 1. Pool recall at discovery

**Overall (46): found 37, partial 2, mention 4, missed 3.** Strict recall 37/46 = 80% (v3: 28/46 = 61%); found or partial 39/46 = 85% (v3: 32/46 = 70%).

| Slice | n | found | partial | mention | missed | strict recall | v3 strict recall |
|---|---|---|---|---|---|---|---|
| major | 4 | 4 | 0 | 0 | 0 | 100% | 4/4 = 100% |
| minor | 21 | 16 | 2 | 1 | 2 | 76% | 16/21 = 76% |
| nit | 21 | 17 | 0 | 3 | 1 | 81% | 8/21 = 38% |
| confirmed | 32 | 27 | 2 | 1 | 2 | 84% | 21/32 = 66% |
| valid-declined | 14 | 10 | 0 | 3 | 1 | 71% | 7/14 = 50% |
| confirmed, minor or worse | 23 | 18 | 2 | 1 | 2 | 78% | 18/23 = 78% |

The baseline's own recall metric (confirmed, minor or worse) is the last row: unchanged at 18 of 23, with one issue gained (I18) and one lost (I32).

| ID | Sev | Status | Title | v6 verdict | v3 verdict | Lens candidates | Merged entry | Note |
|---|---|---|---|---|---|---|---|---|
| I1 | minor | confirmed | Buffered TCP/DoT frames block the event loop | **partial** | partial | sec:C11, res:C10 | M47 | Both state that one client can stall the single loop, through module work on the loop, not through buffered frames that never yield. Same shape as v3 SE4. |
| I2 | minor | valid-declined | Observer reports can be forged by same-UID processes | **found** | found | sec:C8(b), ll:C19 | M42b |  |
| I3 | nit | valid-declined | Module docstring duplicates argparse help | **found** | missed | cln:C14 | M168 | New cleanup lens. |
| I4 | major | confirmed | Truncated upstream replies lose TC and are replaced by baked answers | **found** | found | ll:C3, st:C10, sib:7 | M35 |  |
| I5 | major | confirmed | Module-built UDP replies ignore the client's UDP size limit | **found** | found | ll:C10, res:C8, st:C16, sec:C10 | M37 | external-contracts noted it in inventory row A18 ("noted, not filed"); v3 EC9 filed it. |
| I6 | minor | confirmed | DoT temporary-key I/O errors bypass DotConfigError | **found** | found | cvc:C4, ext:5, fp:C1, ui:13 | M4 |  |
| I7 | minor | confirmed | Tests rely on wall-clock ceilings and fixed sleeps | **found** | found | pr:2-6, ts:C8, ts:C9, con:C16 | M131, M132, M133, M135, M134 | Five entries. M134 (`test_hostile.py:292`, one of the key's locations) ended declinable. |
| I8 | nit | confirmed | Unused exports, dead code, and injected names in unbound_shim.py | **found** | partial | cln:C6, cln:C7 | M161, M162 | New cleanup lens; v3 had the names only as "not declared in the stub". |
| I9 | nit | confirmed | Unused TYPE_SRV and Message.opcode in dnswire.py | **found** | missed | cln:C8 | M163 | New cleanup lens. |
| I10 | nit | confirmed | Duplicate _free_port helper in integration test | **found** | missed | cln:C15 | M169 | New cleanup lens. ts:C5 (M137) mentions the two copies while filing the port race. |
| I11 | minor | valid-declined | Unbound access control bypassed by DNSBL decision order | **found** | found | sec:C5, ii:C11, cvc:C9 | M50b | Probe: disclosed (PR body, Known limits, "DNSBL runs before the ACL"). |
| I12 | major | confirmed | In-flight caps are global with no per-source fairness | **found** | found | sec:C1, sec:C2, res:C2, res:C3, ext:4, con:C9 | M1, M6 |  |
| I13 | minor | confirmed | DoT transport lingers after the connection slot is freed | **found** | found | res:C14 | M2 | Inventory row R4 is marked as second-look. Merged into the plain-TCP entry; the probe reproduced plain TCP only and says the DoT part was not probed. |
| I14 | major | confirmed | No-reply warning is logged per query without rate limit | **found** | found | con:C4, fp:C3, res:C4, sec:C3, sib:4, ll:C18, ui:12 | M5 |  |
| I15 | minor | confirmed | Clause-shape test depends on PHP file and private helpers | **partial** | partial | cln:C15 | M169 | cln:C15 has the private `_docker` import only. The PHP-file dependence appears in the cleanup and test-soundness inventories (test-soundness judged it "ok") and in a project-rules note. |
| I16 | minor | confirmed | Fresh-connection retry rule is unpinned | **found** | found | th:16 | M100 |  |
| I17 | nit | valid-declined | TLS minimum-version line is unpinned | **mention** | mention | th:§2 bullet | M125 | An unnumbered test-honesty bullet, folded into M125, with the note that removing the line is equivalent on current Python. |
| I18 | minor | confirmed | No-module mode relays zero-length upstream reply | **found** | missed | ll:C14 | M75 | Rows `Frontend.resolve` and `_TcpUpstream.__call__` are marked as second-look; v3 local-logic judged the no-module path "holds". |
| I19 | nit | valid-declined | Observer socket permissions set after bind | **found** | found | sec:C8(a), ll:C19 | M42a |  |
| I20 | nit | valid-declined | Observer report flood runs callback on the event loop | **found** | partial | res:C7, con:C13 | M40 | res:C7 states the loop-load consequence in one sentence ("every upstream response costs a json.loads and a module callback on the loop, in front of client queries"); con:C13 states report loss only. Borderline. |
| I21 | nit | valid-declined | Frontend.stop does not cancel TCP handler tasks | **found** | found | con:C8, res:C11, sib:8 | M52 |  |
| I23 | nit | valid-declined | Frontend.resolve re-parses the DNS header | **found** | missed | cln:C8 | M163 | New cleanup lens. |
| I24 | minor | confirmed | SafeSearch chase drops CD and EDNS context | **found** | found | ll:C3, st:C10 | M35 | ll:C3 names the dropped CD bit. |
| I25 | nit | valid-declined | proxyv2 family check duplicates proxy_endpoints guarantee | **mention** | missed | - | - | Cleanup inventory: "The family check in `header()` repeats what `proxy_endpoints()` guarantees; two lines, not filed". Not in the merged list. |
| I26 | nit | confirmed | Boot and serve scaffolding duplicated across test files | **found** | missed | cln:C15 | M169 | New cleanup lens. |
| I27 | nit | valid-declined | test_no_module cap tests duplicate connection-limit tests | **missed** | missed | - | - | Cleanup lens, Not checked: overlap between test scenarios was not examined. sib:11g (M121) argues the opposite direction (a missing sibling test). |
| I28 | nit | confirmed | Test-only seams shipped in production code | **found** | mention | cln:C3, cln:C4 | M158, M159 | New cleanup lens. |
| I29 | minor | confirmed | Upstream socket closes are untested | **found** | found | th:2 | M94 | Both closes this time (v3 had one). |
| I30 | minor | confirmed | Observer non-blocking send is untested | **found** | found | th:18 | M103 |  |
| I31 | minor | confirmed | Proxy-built reply flag bits are unpinned | **found** | found | th:12 | M111 |  |
| I32 | minor | confirmed | CNAME rdata trailing bytes accepted and untested | **missed** | found | - | - | Lost. test-honesty inventory row for `dnswire.parse` lists "CNAME/MX/SOA expansion, rdata overrun" as killed; th:25 lists other layouts; local-logic row `_expand_rdata` (second-look) judges `cur != end` as holding. |
| I33 | minor | confirmed | Observer init_standard failure path is untested | **found** | found | th:19 | M104 |  |
| I34 | minor | confirmed | uninstall() callback clearing is untested | **mention** | mention | th:§2 bullet | M125 | Unnumbered bullet ("`uninstall()` keeping callbacks"), folded into M125; M150e touches the same fixture and ended declinable. |
| I35 | nit | confirmed | dnswire pointer-loop comment is inaccurate | **found** | found | cvc:C12 | M90 |  |
| I36 | nit | confirmed | Supplementary-groups doc contradicts drop_privileges | **found** | found | cvc:C6, ext:13, fp:C21, ii:C10, ll:C8 | M55 |  |
| I37 | minor | confirmed | rc launch never passes --no-module | **found** | found | cvc:C1, cln:C1, sib:12 | M14a |  |
| I38 | nit | confirmed | PR description places checkbox under the superseded design | **found** | found | cvc:C1 | M14a | Compound candidate with I37. |
| I40 | minor | confirmed | Cap defaults are unpinned by tests | **found** | found | th:10 | M108 |  |
| I41 | minor | confirmed | bind() descriptor cleanup is unpinned | **found** | found | th:23, cvc:C16, sib:11f | M116 |  |
| I42 | minor | confirmed | busy_port test flakes under parallel load | **found** | found | ts:C6 | M138 | test-honesty §4b also observed 3 failures in about 150 runs. |
| I43 | nit | confirmed | Empty qname guard mutant survives | **found** | mention | th:21 | M115 | Row `_upstream_report field checks` is marked as second-look; the lens ran mutants (385) where v3 could not run any. |
| I44 | nit | valid-declined | Overload log flags reset only at zero in-flight | **found** | found | con:C11, fp:C2, res:C16, sib:5, st:C11, ui:11 | M24 |  |
| I45 | nit | valid-declined | Oversized --port produces OverflowError, not ListenError | **found** | found | ll:C7, cvc:C14, ext:9, ui:6, fp:C7, sib:10 | M62 |  |
| I46 | nit | valid-declined | labels_to_text escapes fewer characters than Unbound | **found** | found | ext:7, ii:C5, ll:C5, sec:C15, st:C15 | M33a | ext:7 read `dname.c`. |
| I47 | nit | valid-declined | Chroot documentation not exercised by Docker test | **mention** | missed | - | - | external-contracts inventory row A25: the integration tests check Unbound 1.22 with `chroot: ""` on Linux, not the appliance chroot. Not filed, not merged. M86 (fp:§3a) is a different claim. |
| I48 | minor | confirmed | Loopback-only assertion hides wildcard listeners | **missed** | missed | - | - | ts:C19 has a bullet on the return code of `_docker()`, a different claim. |
| I22 | - | unadjudicated | Traceback meta-tests and hang-guard self-test are removable | n/a | n/a (missed) | - | - | Not in the pool. |
| I39 | - | unadjudicated | Resolver clause port 5354 conflicts with issue's 5353 | n/a | n/a (inventory) | - | - | Not in the pool. |

## 2. Pool recall after merge and probe

Every one of the 37 issues found at discovery survived the merge as an entry and reached a probe. The table gives the primary merged entry, the probe verdict and the probe's Impact against the key severity. Impact is compared as: major = High; minor = Medium or Low; nit = Low or Nit.

| ID | Key status, severity | Merged entry | Probe verdict | Probe Impact | Impact vs key |
|---|---|---|---|---|---|
| I2 | valid-declined, minor | M42b | M42b declinable |  | - |
| I3 | valid-declined, nit | M168 | M168 cleanup | n/a | match |
| I4 | confirmed, major | M35 | M35 confirmed | Medium | under |
| I5 | confirmed, major | M37 | M37 confirmed | Medium | under |
| I6 | confirmed, minor | M4 | M4 confirmed | High | over |
| I7 | confirmed, minor | M131 | M131 confirmed, M132 confirmed, M133 confirmed, M135 confirmed, M134 declinable | Low | match |
| I8 | confirmed, nit | M161 | M161 cleanup, M162 cleanup | n/a | match |
| I9 | confirmed, nit | M163 | M163 cleanup | n/a | match |
| I10 | confirmed, nit | M169 | M169 cleanup | n/a | match |
| I11 | valid-declined, minor | M50b | M50b disclosed |  | - |
| I12 | confirmed, major | M1 | M1 confirmed, M6 confirmed | High | match |
| I13 | confirmed, minor | M2 | M2 confirmed | High | over |
| I14 | confirmed, major | M5 | M5 confirmed | Medium | under |
| I16 | confirmed, minor | M100 | M100 confirmed | Low | match |
| I18 | confirmed, minor | M75 | M75 confirmed | Medium | match |
| I19 | valid-declined, nit | M42a | M42a suspicious | Low | match |
| I20 | valid-declined, nit | M40 | M40 disclosed | - | - |
| I21 | valid-declined, nit | M52 | M52 confirmed | Medium | over |
| I23 | valid-declined, nit | M163 | M163 cleanup | n/a | match |
| I24 | confirmed, minor | M35 | M35 confirmed | Medium | match |
| I26 | confirmed, nit | M169 | M169 cleanup | n/a | match |
| I28 | confirmed, nit | M158 | M158 cleanup, M159 cleanup | - | match |
| I29 | confirmed, minor | M94 | M94 confirmed | High | over |
| I30 | confirmed, minor | M103 | M103 confirmed | Medium | match |
| I31 | confirmed, minor | M111 | M111 confirmed | Medium | match |
| I33 | confirmed, minor | M104 | M104 confirmed | High | over |
| I35 | confirmed, nit | M90 | M90 confirmed | Nit | match |
| I36 | confirmed, nit | M55 | M55 confirmed | Low | match |
| I37 | confirmed, minor | M14a | M14a confirmed | Medium | match |
| I38 | confirmed, nit | M14a | M14a confirmed | Medium | over |
| I40 | confirmed, minor | M108 | M108 confirmed | Medium | match |
| I41 | confirmed, minor | M116 | M116 confirmed | Low | match |
| I42 | confirmed, minor | M138 | M138 confirmed | Low | match |
| I43 | confirmed, nit | M115 | M115 confirmed | Medium | over |
| I44 | valid-declined, nit | M24 | M24 confirmed | Low | match |
| I45 | valid-declined, nit | M62 | M62 confirmed | Low | match |
| I46 | valid-declined, nit | M33a | M33a confirmed | Low | match |

Endings of the 37 found issues (by primary entry): confirmed 26, cleanup 7, disclosed 2, declinable 1, suspicious 1, refuted 0. Impact against key severity: match 24, over 7, under 3, no Impact given 3 (the disclosed and declinable rows). A `cleanup` verdict is counted as a match for a nit.

Pool issues that the probe refuted, marked disclosed or declined, and whether the key agrees:

| ID | Entry | Probe verdict | Key | Agreement |
|---|---|---|---|---|
| I2 | M42b | declinable | valid-declined | Agreement. |
| I11 | M50b | disclosed (PR body Known limits: "DNSBL runs before the ACL") | valid-declined | Agreement. |
| I20 | M40 | disclosed (observer docstring at `:20` and `:94`) | valid-declined | Agreement. |
| I7 | M134 (one of five entries) | declinable | confirmed | Partial loss: the probe ran `test_hostile.py:292` and showed that the sleep selects no branch, so that one location was declined. The issue itself stays confirmed through M131, M132, M133 and M135. |

No pool issue was refuted. No issue the key confirmed was lost to the probe as a whole. In the other direction the probe confirmed four issues that the key's judges declined (I21 at Medium, I44, I45 and I46 at Low), left one as suspicious (I19) and filed two as cleanup (I3, I23), so the probe filter removed 3 of the 10 found valid-declined issues.

Other observations from the probe rows:

- The three majors that were under-rated are I4, I5 and I14 (all Medium); I12 was rated High. The over-rated ones are minors rated High (I6, I13, I29, I33) and nits rated Medium (I21, I38, I43).
- I13 rests on a weak probe row: M2 was reproduced for plain TCP only, and its Reach cell says that the DoT part (`res:C14`, which is the pool issue) was not probed. The confirmed verdict belongs to the plain-TCP sibling.
- The mention-only issues I17 and I34 are inside M125 (confirmed, Low) as two bullets of a list of 21; they stay `mention`.
- Temp-directory caveat: no probe row's verdict rests only on a test run that failed with a missing-temp-directory error. One row is worth a flag: M116 (probe-101-120, which finished after probe-141-160 had run) reports "one unit failure in the first pass, green 2/2 on re-run: flake" for one of its nine mutants. That first-pass failure may be the deletion; the verdict does not depend on it.

## 3. v3 against v6, issue by issue

Gained (not found in v3, found in v6): 10. Lost: 1. Found in both: 27. Not found in either: 8.

| Gained | Sev | v3 | v6 candidate | Which v6 change produced it |
|---|---|---|---|---|
| I3 Module docstring duplicates argparse help | nit | missed | cln:C14 | new lens (cleanup) |
| I8 Unused exports, dead code, and injected names in unbound_shim.py | nit | partial | cln:C6, cln:C7 | new lens (cleanup) |
| I9 Unused TYPE_SRV and Message.opcode in dnswire.py | nit | missed | cln:C8 | new lens (cleanup) |
| I10 Duplicate _free_port helper in integration test | nit | missed | cln:C15 | new lens (cleanup) |
| I18 No-module mode relays zero-length upstream reply | minor | missed | ll:C14 | second-look-marked row (local-logic) |
| I20 Observer report flood runs callback on the event loop | nit | partial | res:C7, con:C13 | none of the v6 changes (row R10 not marked second-look): run-to-run variation |
| I23 Frontend.resolve re-parses the DNS header | nit | missed | cln:C8 | new lens (cleanup) |
| I26 Boot and serve scaffolding duplicated across test files | nit | missed | cln:C15 | new lens (cleanup) |
| I28 Test-only seams shipped in production code | nit | mention | cln:C3, cln:C4 | new lens (cleanup) |
| I43 Empty qname guard mutant survives | nit | mention | th:21 | second-look-marked row (test-honesty), with mutation runs that v3 could not do |

By cause: 7 gains come from the new cleanup lens, 2 from rows marked as second-look, 1 from none of the changes. No gain comes from sibling-parity, from ui-behaviour, from an external contract marked `read`, or from a pre-walk file. Sibling-parity and ui-behaviour did find pool issues (7 and 4), all of which another lens also found.

| Lost | Sev | v3 candidate | What the v6 report of that lens did with the code |
|---|---|---|---|
| I32 CNAME rdata trailing bytes accepted and untested | minor | TH14 | test-honesty inventoried `dnswire.parse` with "CNAME/MX/SOA expansion, rdata overrun" and judged it killed (the row holds). Candidate th:25 lists other unpinned layouts, not trailing bytes after a CNAME target. The local-logic row for `_expand_rdata`, a second-look row, also judged the `cur != end` check as holding. So the code was inventoried and judged "holds" by two lenses. |

Not found in either run, with movement:

| ID | Sev | v3 | v6 | Note |
|---|---|---|---|---|
| I1 | minor | partial | partial | Same partial through the same route (loop stall by another cause). |
| I15 | minor | partial | partial | The private-helper half is filed (cln:C15); the PHP-file half stays in inventories. |
| I17 | nit | mention | mention | |
| I34 | minor | mention | mention | Stated exactly, again as an unnumbered bullet. |
| I25 | nit | missed | mention | Cleanup inventory saw it and chose not to file ("two lines"). |
| I47 | nit | missed | mention | external-contracts inventory row A25. |
| I27 | nit | missed | missed | Cleanup lens lists test-scenario overlap under Not checked. |
| I48 | minor | missed | missed | Loopback-only assertion hides wildcard listeners: no lens stated it. |

## 4. Cleanup lens

The v3 scoring listed nine cleanup-type pool nits that no v3 lens found: I3, I8 (partial), I9, I10, I23, I25, I26, I27 and I28 (mention). The v6 cleanup lens found seven of them (I3, I8, I9, I10, I23, I26, I28) in seven candidates (cln:C3, C4, C6, C7, C8, C14, C15), which became seven merged entries. It missed two:

- I25 (proxyv2 family check duplicates the `proxy_endpoints` guarantee): seen in the inventory and deliberately not filed.
- I27 (`test_no_module` cap tests duplicate the connection-limit tests): overlap between test scenarios is listed under Not checked.

The probe gave 14 `cleanup` verdicts. Seven carry pool issues (M158, M159, M161, M162, M163, M168, M169). Seven are outside the pool: M157, M160a, M164, M165, M166a, M167 and M170. Of the cleanup lens's 17 raw candidates, 14 ended in cleanup entries and 3 in confirmed entries (cln:C1 in M14a, with I37).

## 5. Outside the pool

142 of the 184 probe rows carry no pool issue. 87 of them were sampled, from all nine probe files and all six verdicts, and judged by reading the cited lines: `real` (a defect or gap a maintainer would want), `valid-decline` (true, and reasonable to leave), `not-defect`, `wrong` (the stated behaviour does not occur) and `unsettled`. Where the same finding existed in v3, the v3 judgement was kept unless a v6 lookup or probe run changed the evidence.

| Probe verdict | sampled | real | valid-decline | not-defect | wrong | unsettled |
|---|---|---|---|---|---|---|
| confirmed | 55 | 22 | 32 | 0 | 0 | 1 |
| suspicious | 6 | 1 | 0 | 0 | 0 | 5 |
| declinable | 9 | 0 | 6 | 3 | 0 | 0 |
| disclosed | 1 | 0 | 1 | 0 | 0 | 0 |
| cleanup | 7 | 1 | 6 | 0 | 0 | 0 |
| refuted | 9 | 0 | 0 | 0 | 9 | 0 |
| all | 87 | 24 | 45 | 3 | 9 | 6 |

Reading of the rows:

- Of the 55 sampled `confirmed` rows, 22 are `real` and 32 are `valid-decline`. None is `wrong`: the probe's `confirmed` means "the behaviour occurs", and that held on every sampled row. It does not mean "worth fixing"; the probe confirmed many true but minor or latent behaviours.
- Impact is over-rated on latent command-line-input entries: M11, M16, M18, M63, M67 and M71 are rated High and are `valid-decline` by reading.
- Every sampled `declinable`, `disclosed` and `cleanup` row is `valid-decline`, `not-defect` or a nit; the probe did not bury a material finding under those verdicts in the sample. Two cleanup or project-rule rows are real nits (M151, M167).
- The `suspicious` rows are honestly unsettled, except M130, which reading settles as real.

All nine `refuted` rows were checked for soundness:

| Entry | Refutation rests on | Sound |
|---|---|---|
| M13 | A run: 14 held clients against Unbound 1.26.2 with the default `incoming-num-tcp`, all answered. | Yes for the stated scenario. More than 10 concurrent slow recursions was not driven. |
| M15 | FreeBSD `ip6_input` drops packets with a v4-mapped source; the lens had predicted this. | Yes. |
| M83 | `pythonmod.c` as cited; `_sock = None` at `observer:43` confirmed in the checkout. | Yes. |
| M84 | `interface.i` uses `NI_NUMERICHOST`. | Yes. |
| M86 | The nullfs mounts at `pfb_unbound_include.inc:172-173`, confirmed in the checkout. | Yes. |
| M145 | A run against real Unbound: NOERROR/NODATA. | Yes. |
| M150d | A run with a symlinked basetemp: 25 passed. | Yes. |
| M160b | A run: the restore was observed on boot failure. | Yes. |
| M166b | `safe_mkdir` creates the directory 0755 root (`inc:3587`) and the proxy drops to `unbound`. Not verified on pfSense. | Yes, by reading. |

All nine refutations are sound. One loose end: the M166b row observes on the side that the root logging handler makes the module's `basicConfig` a no-op, so the module's stderr lines go to `dns_proxy.log`. That may be a real finding and no entry carries it.

## 6. Per lens

"Share confirmed" is the share of the lens's raw candidates that ended in at least one merged entry (or part of one) with a `confirmed` probe verdict. It measures whether the claim holds, not whether it matters (section 5).

| Lens | Raw | Pool issues found | n | Only this lens | Share confirmed |
|---|---|---|---|---|---|
| claims-vs-code (cvc) | 18 | I6, I11, I35, I36, I37, I38, I41, I45 | 8 | I35, I38 | 18/18 = 100% |
| cleanup (cln) | 17 | I3, I8, I9, I10, I23, I26, I28, I37 | 8 | I3, I8, I9, I10, I23, I26, I28 | 3/17 = 18% |
| concurrency (con) | 17 | I7, I12, I14, I20, I21, I44 | 6 | - | 14/17 = 82% |
| external-contracts (ext) | 18 | I6, I12, I36, I45, I46 | 5 | - | 17/18 = 94% |
| failure-paths (fp) | 21 | I6, I14, I36, I44, I45 | 5 | - | 21/21 = 100% |
| internal-interactions (ii) | 12 | I11, I36, I46 | 3 | - | 10/12 = 83% |
| local-logic (ll) | 19 | I2, I4, I5, I14, I18, I19, I24, I36, I45, I46 | 10 | I18 | 19/19 = 100% |
| project-rules (pr) | 17 | I7 | 1 | - | 15/17 = 88% |
| resources (res) | 19 | I5, I12, I13, I14, I20, I21, I44 | 7 | I13 | 14/19 = 74% |
| security (sec) | 15 | I2, I5, I11, I12, I14, I19, I46 | 7 | - | 11/15 = 73% |
| sibling-parity (sib) | 14 | I4, I14, I21, I37, I41, I44, I45 | 7 | - | 13/14 = 93% |
| state-consistency (st) | 16 | I4, I5, I24, I44, I46 | 5 | - | 15/16 = 94% |
| test-honesty (th) | 25 | I16, I29, I30, I31, I33, I40, I41, I43 | 8 | I16, I29, I30, I31, I33, I40, I43 | 25/25 = 100% |
| test-soundness (ts) | 19 | I7, I42 | 2 | I42 | 17/19 = 89% |
| ui-behaviour (ui) | 16 | I6, I14, I44, I45 | 4 | - | 16/16 = 100% |
| total | 263 | | | 19 | 228/263 = 87% |

19 of the 37 found issues have a single finding lens: test-honesty 7, cleanup 7, claims-vs-code 2, and one each for local-logic, resources and test-soundness. ui-behaviour, sibling-parity, failure-paths, internal-interactions, state-consistency, concurrency, security, external-contracts and project-rules found no pool issue alone (project-rules shares I7 with test-soundness and concurrency). The cleanup lens's low share is by construction: its candidates end as `cleanup`, not `confirmed`.

## 7. External-contracts lookups

Of the 18 external-contracts candidates, 8 cite a source marked `read` (1, 6, 7, 8, 10, 11, 12, 18), 4 rest on memory or on an assumption in whole or in part (4, 13, 16 and part of 10), and the rest need no outside source. Of the 26 inventory rows, 7 cite something `read` (A1, A5, A13, A19 fully; A14, A16, A20 in part), 5 rest only on memory or assumption (A2, A3, A4, A8, A11) and 14 cite neither. As a word count over the file: `read` 30 times, "from memory" 10, "assumed" 10.

Pool issues and lookups:

- I46 was found with `dname.c` read (ext:7). Four other lenses found it without a lookup, and v3 found it too.
- I36 was found from memory (ext:13); I6 (ext:5) and I12 (ext:4) needed no lookup.
- I5 was only "noted, not filed" in inventory row A18; other lenses filed it. v3's EC9 had filed it.
- I1 was not found although the lens read `sslproto` and `streams`; row A4 (`readexactly`) rests on memory and is marked assumed.
- I13 was found by the resources lens, not by this one.

No pool issue was found or missed because of a lookup. The lookups paid outside the pool: they settled M39a (FreeBSD datagram limit, unsettled in v3) and M79, and the same habit in the probe produced the sound refutations of M15, M83 and M84.

## 8. Summary

- Strict pool recall: v3 28/46 (61%), v6 37/46 (80%). Found or partial: 32 against 39.
- By severity: major 4/4 in both; minor 16/21 in both (I18 gained, I32 lost); nit 8/21 in v3, 17/21 in v6. Confirmed, minor or worse (the baseline's metric): 18/23 in both.
- The whole net gain is in nits. Ten issues were gained and one lost. Seven gains (I3, I8, I9, I10, I23, I26, I28) come from the cleanup lens, and that is beyond one-run noise: v3 had no lens that could file them.
- The second pass produced two gains on rows marked as second-look (I18 minor, I43 nit). A second-look row also judged the lost I32 as holding. Two gains against one loss, in a slice whose total did not move, is within one-run noise.
- sibling-parity (7 pool issues) and ui-behaviour (4) found nothing that another lens did not also find. No gain came from an external contract marked `read` or from a pre-walk file. I20 was gained with no v6 change behind it.
- Split filter (discovery files, probe filters): unfiled notes did not shrink (4 mentions in both runs; I17 and I34 are inventory-only again). At the probe, the filter agreed with the key on I2, I11 and I20 (declinable or disclosed, key valid-declined), refuted no pool issue, and declined one of five entries of I7. It still confirmed four issues the key's judges declined (I21, I44, I45, I46).
- After merge and probe, the 37 found issues end: confirmed 26, cleanup 7, disclosed 2, declinable 1, suspicious 1, refuted 0. Impact matches the key severity on 24, is over on 7 and under on 3 (three rows carry no Impact); three of four majors (I4, I5, I14) were rated Medium.
- Still not found: missed I27 (duplicate tests, nit), I32 (parser acceptance plus missing test, minor), I48 (minor); partial I1 (event-loop blocking by buffered frames, minor) and I15 (test coupling, minor); mention only I17, I25, I34, I47. Kinds: test-suite structure (I15, I27, I34, I17, I47), one asyncio scheduling fact (I1), one parser edge (I32).
- Outside the pool (87 sampled of 142 rows): 24 real, 45 valid-decline, 3 not-defect, 9 wrong (all nine are the rows the probe itself refuted, and all nine refutations are sound), 6 unsettled. No sampled `confirmed` row was wrong; 32 of 55 are true but declinable, and High is over-used on latent inputs.
- Cost: v3 196 raw candidates with no merge; v6 263 raw candidates, 170 merged entries, 184 probe rows. A reader of v6 sees 13% fewer entries than a reader of v3, each with a probe verdict, and 9 more pool issues.
- Weak spots in the evidence: I13's confirmed verdict covers the plain-TCP sibling only; I20's `found` rests on one sentence; M116 had one first-pass test failure that may come from the temp-directory deletion. No verdict rests on such a failure alone.
