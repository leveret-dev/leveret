# Scoring, recall: lens set v9 (three runs, five areas each) on pfBlockerNG#3517, against baseline R11

Scope: `MERGED-1.md` (112 entries), `MERGED-2.md` (111), `MERGED-3.md` (95); the raw area reports only to settle which area of a `Sources:` line carried the matching half. Answer key: the 46-issue pool of R11 (32 confirmed, 14 valid-declined; 4 major, 21 minor, 21 nit). Method and definitions as in the v8 scoring: found = same defect and same fix in a numbered entry; partial = same location and mechanism, incomplete; mention = touched in passing. Nothing was run. Entries that match no pool issue are not judged.

Borderline rule carried from v8, and one difference: v8 scored its test-honesty closing rows (M179, M213) as mention because they held locations and no claim. In v9 the mergers split the closing rows into separate entries, each with its own "Wrong" and "Consequence" line. Such an entry is scored found when it states the specific gap (v8 precedent: I43 through M181, a gap stated by reading, no mutant). This decides four cells: I16 run 2 (R2-95), I41 run 2 (R2-98), I43 run 3 (R3-85), I33 run 3 (R3-89). Scored as mention instead, they give run 2 = 25, run 3 = 22, three-run union = 34 (I16 and I41 drop; I33 and I43 stay through R2-74 and R2-77). Strictness kept from v8: I25 needs the `proxyv2.header` check named; I10 needs the duplicate, not the port race; I1 and I20 stay partial.

## Found counts

- Run 1: found 26/46 = 57%.
- Run 2: found 27/46 = 59%.
- Run 3: found 24/46 = 52%.
- Runs 1+2 union: found 34/46 = 74%.
- Runs 1+3 union: found 31/46 = 67%.
- Runs 2+3 union: found 30/46 = 65%.
- Runs 1+2+3 union: found 36/46 = 78%. In all three: 18.
- For reference: v8 run A 32, run B 31, union 36; v6 37.

Three-run union by best result: found 36, partial 4, mention 2, missed 4.

## Jaccard of found sets

- Runs 1 and 2: 19/34 = 0.56.
- Runs 1 and 3: 19/31 = 0.61.
- Runs 2 and 3: 21/30 = 0.70.

## By severity and status (found)

| Slice | n | run 1 | run 2 | run 3 | 1+2 | 1+3 | 2+3 | 1+2+3 | v8 A | v8 B | v8 union | v6 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| major | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 | 4 |
| minor | 21 | 11 | 12 | 8 | 17 | 13 | 13 | 17 | 13 | 13 | 15 | 16 |
| nit | 21 | 11 | 11 | 12 | 13 | 14 | 13 | 15 | 15 | 14 | 17 | 17 |
| confirmed | 32 | 21 | 20 | 16 | 27 | 23 | 21 | 27 | 23 | 23 | 26 | 27 |
| valid-declined | 14 | 5 | 7 | 8 | 7 | 8 | 9 | 9 | 9 | 8 | 10 | 10 |
| confirmed, minor or worse | 23 | 15 | 14 | 11 | 19 | 16 | 15 | 19 | 15 | 15 | 17 | 18 |
| all | 46 | 26 | 27 | 24 | 34 | 31 | 30 | 36 | 32 | 31 | 36 | 37 |

## By area (issues found by that area; an issue counts for every area on the Sources line that carried it)

| Area | run 1 | run 2 | run 3 | three-run union | found by no other area (three-run union) |
|---|---|---|---|---|---|
| runtime | 8 | 12 | 10 | 14 | 1: I18 |
| limits | 6 | 6 | 8 | 10 | 2: I2, I13 |
| boundaries | 6 | 3 | 5 | 9 | 2: I24, I47 |
| intent | 12 | 7 | 8 | 15 | 8: I3, I8, I9, I10, I26, I28, I38, I48 |
| tests-ui | 7 | 9 | 5 | 12 | 9: I16, I29, I30, I31, I33, I40, I41, I42, I43 |

Issues found by exactly one area within a single run (that run only):

- Run 1: runtime 2, limits 2, boundaries 1, intent 6, tests-ui 5.
- Run 2: runtime 6, limits 2, boundaries 0, intent 5, tests-ui 7.
- Run 3: runtime 4, limits 3, boundaries 1, intent 4, tests-ui 4.

## Found by v8 (either run), by no v9 run

- I25 (proxyv2 family check duplicates proxy_endpoints guarantee): v9 mention/mention/mention. All three call the proxy_endpoints family-mismatch branch unreachable; none names the family check in proxyv2.header. v8 credited run A only because M252 named the header check, and refused run B for not naming it: same strictness.
- I27 (test_no_module cap tests duplicate connection-limit tests): v9 missed/missed/missed. R1-52 and R2-64 want test_no_module.py gone as dead-feature tests, not as duplicates of the connection-limit tests.
- I35 (dnswire pointer-loop comment is inaccurate): v9 missed/missed/mention. R3-38 disputes the _MAX_HOPS justification comment (dnswire.py:77), not the "loops impossible by construction" comment at :184.

## Found by a v9 run, not by v8 (either run)

- I3 (Module docstring duplicates argparse help): v8 mention; v9 run 3. R3-69: the option list exists twice (header and argparse help); keep one. v8 M221 did not name the argparse help, R3-69 does.
- I18 (No-module mode relays zero-length upstream reply): v8 missed; v9 run 2. Run 1 has the zero-length client frame only (R1-23), as v8 M4.
- I33 (Observer init_standard failure path is untested): v8 mention; v9 run 2,3. Borderline. R2-74 lists "the no-socket branch of init_standard" as not run; R3-89 (closing-6) says the socket-creation failure in init_standard has no observer-side test. Both state the gap in an entry with a claim; v8 had it only in claim-less closing rows (mention). Counted found on the v8 I43 precedent (M181: gap stated by reading). R1-100 is the proxy-side init_standard, a different path (as v8 M185).

## Pool table

| ID | Sev | Status | Title | r1 | r1 entries | r1 areas | r2 | r2 entries | r2 areas | r3 | r3 entries | r3 areas | v8 A | v8 B | v6 | Note |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| I1 | minor | confirmed | Buffered TCP/DoT frames block the event loop | partial | R1-40 | - | partial | R2-22 | - | partial | R3-34 | - | no | no | partial | One slow step stalls the single loop; no run states buffered frames that never yield. Same shape as v8 (M20, M30), scored partial as there. |
| I2 | minor | valid-declined | Observer reports can be forged by same-UID processes | missed | - | - | **found** | R2-33 | limits | missed | - | - | yes | yes | found | R2-33: "any process running as the Unbound user" can forge reports (limits:L14; runtime:31 has the umask window only). Runs 1 and 3 have the umask window only (I19). |
| I3 | nit | valid-declined | Module docstring duplicates argparse help | missed | - | - | missed | - | - | **found** | R3-69 | intent | no | no | found | R3-69: the option list exists twice (header and argparse help); keep one. v8 M221 did not name the argparse help, R3-69 does. |
| I4 | major | confirmed | Truncated upstream replies lose TC and are replaced by baked answers | **found** | R1-2,R1-3 | runtime,boundaries | **found** | R2-10 | runtime | **found** | R3-6 | runtime | yes | yes | found | R2-8 also carries tests-ui:19 (ignored TC, filed outside its area); not credited to tests-ui. |
| I5 | major | confirmed | Module-built UDP replies ignore the client's UDP size limit | **found** | R1-4 | runtime | **found** | R2-8 | runtime,limits,boundaries,tests-ui | **found** | R3-5 | runtime,limits,boundaries | yes | yes | found |  |
| I6 | minor | confirmed | DoT temporary-key I/O errors bypass DotConfigError | **found** | R1-10 | runtime | **found** | R2-37 | runtime | **found** | R3-10 | runtime,intent | yes | yes | found |  |
| I7 | minor | confirmed | Tests rely on wall-clock ceilings and fixed sleeps | **found** | R1-80,R1-81,R1-82 | intent,tests-ui | **found** | R2-79,R2-80 | intent,tests-ui | **found** | R3-57,R3-58 | intent,tests-ui | yes | yes | found |  |
| I8 | nit | confirmed | Unused exports, dead code, and injected names in unbound_shim.py | **found** | R1-69 | intent | **found** | R2-67 | intent | **found** | R3-56,R3-63 | intent | yes | yes | found | R2-67 has the injected PKT/sec_status names only, not the query_info/reply_info fields; counted as v8 counted single-part entries. |
| I9 | nit | confirmed | Unused TYPE_SRV and Message.opcode in dnswire.py | partial | R1-69 | - | **found** | R2-67 | intent | partial | R3-63 | - | yes | yes | found | Run 1 names TYPE_SRV only, run 3 Message.opcode only; half of the issue each, so partial. Run 2 names both. |
| I10 | nit | confirmed | Duplicate _free_port helper in integration test | **found** | R1-71 | intent | mention | R2-89 | - | mention | R3-75 | - | no | yes | found | R2-89 and R3-75 name free_port and _free_port for the port race only, not as duplicates: same strictness as v8 run A (M141). |
| I11 | minor | valid-declined | Unbound access control bypassed by DNSBL decision order | missed | - | - | **found** | R2-4 | runtime | **found** | R3-30 | limits,boundaries | yes | yes | found | Run 1: R1-41 is local PROXYv2 trust, a different claim. |
| I12 | major | confirmed | In-flight caps are global with no per-source fairness | **found** | R1-23,R1-24,R1-25 | runtime,limits | **found** | R2-19,R2-20 | limits | **found** | R3-26,R3-27 | limits | yes | yes | found |  |
| I13 | minor | confirmed | DoT transport lingers after the connection slot is freed | **found** | R1-34 | limits | missed | - | - | **found** | R3-28 | limits | yes | yes | found | R3-28 states it in one sentence inside the never-reading-client entry (DoT leftover lives up to ssl_shutdown_timeout, uncounted). |
| I14 | major | confirmed | No-reply warning is logged per query without rate limit | **found** | R1-35 | limits,boundaries | **found** | R2-23 | runtime,limits | **found** | R3-2 | runtime,limits,boundaries | yes | yes | found |  |
| I15 | minor | confirmed | Clause-shape test depends on PHP file and private helpers | missed | - | - | missed | - | - | partial | R3-94 | - | no | no | partial | R3-94: clause read from a PHP test constant, consequence stated as drift; no private-helper import, no self-containment claim. |
| I16 | minor | confirmed | Fresh-connection retry rule is unpinned | missed | - | - | **found** | R2-95 | tests-ui | partial | R3-76 | - | no | yes | found | Borderline. R2-95 is a closing-row item (20c) but states the claim (no-retry side unpinned, a retrying regression passes); v8 closing rows had no claim and scored mention. R3-76 pins the fresh-connection outcome, not the retry rule. R1-5 is the production retry only. |
| I17 | nit | valid-declined | TLS minimum-version line is unpinned | missed | - | - | missed | - | - | missed | - | - | no | no | mention |  |
| I18 | minor | confirmed | No-module mode relays zero-length upstream reply | missed | - | - | **found** | R2-17 | runtime | missed | - | - | no | no | found | Run 1 has the zero-length client frame only (R1-23), as v8 M4. |
| I19 | nit | valid-declined | Observer socket permissions set after bind | **found** | R1-17 | runtime,limits,intent | **found** | R2-33 | runtime,limits | **found** | R3-23 | runtime | yes | yes | found | R3-23: the limits source is the unlink-by-path half, not the umask window. |
| I20 | nit | valid-declined | Observer report flood runs callback on the event loop | partial | R1-18,R1-49 | - | partial | R2-31 | - | partial | R3-47,R3-34 | - | no | no | found | One report per upstream response into the single loop, consequence stated as report loss, not loop load. Same as v8 (M54), partial. |
| I21 | nit | valid-declined | Frontend.stop does not cancel TCP handler tasks | **found** | R1-37 | limits | **found** | R2-41 | runtime | **found** | R3-13 | limits | yes | yes | found | R3-13: the handler-task half comes from limits:15 only. |
| I23 | nit | valid-declined | Frontend.resolve re-parses the DNS header | missed | - | - | missed | - | - | partial | R3-63 | - | no | no | found | R3-63: resolve() recomputes the opcode by hand; no second header unpack beside dnswire._HEADER. Same as v8 M249, partial. |
| I24 | minor | confirmed | SafeSearch chase drops CD and EDNS context | **found** | R1-3 | boundaries | missed | - | - | mention | notes | - | yes | no | found | CD bit only, as v8. Run 3 has it only as an uncounted "outside my area" note (intent). |
| I25 | nit | valid-declined | proxyv2 family check duplicates proxy_endpoints guarantee | mention | R1-70 | - | mention | R2-66 | - | mention | R3-64 | - | yes | no | mention | All three call the proxy_endpoints family-mismatch branch unreachable; none names the family check in proxyv2.header. v8 credited run A only because M252 named the header check, and refused run B for not naming it: same strictness. |
| I26 | nit | confirmed | Boot and serve scaffolding duplicated across test files | **found** | R1-71 | intent | mention | R2-86 | - | missed | - | - | yes | yes | found | R2-86 is the child-process (Popen) harness copied three times, a different scaffold from boot_without_log_files / serve-until-ready. |
| I27 | nit | valid-declined | test_no_module cap tests duplicate connection-limit tests | missed | - | - | missed | - | - | missed | - | - | no | yes | missed | R1-52 and R2-64 want test_no_module.py gone as dead-feature tests, not as duplicates of the connection-limit tests. |
| I28 | nit | confirmed | Test-only seams shipped in production code | **found** | R1-68 | intent | **found** | R2-65 | intent | **found** | R3-62 | intent | yes | yes | found |  |
| I29 | minor | confirmed | Upstream socket closes are untested | **found** | R1-99 | tests-ui | missed | - | - | missed | - | - | yes | yes | found | R1-99 lists the surviving mutant "TCP handler not closing its upstream connection"; TCP close only, as v8 run A (M175). |
| I30 | minor | confirmed | Observer non-blocking send is untested | **found** | R1-96 | tests-ui | **found** | R2-74 | tests-ui | missed | - | - | yes | yes | found |  |
| I31 | minor | confirmed | Proxy-built reply flag bits are unpinned | **found** | R1-98 | tests-ui | **found** | R2-75 | tests-ui | **found** | R3-79 | tests-ui | yes | yes | found |  |
| I32 | minor | confirmed | CNAME rdata trailing bytes accepted and untested | missed | - | - | missed | - | - | missed | - | - | no | no | missed |  |
| I33 | minor | confirmed | Observer init_standard failure path is untested | missed | - | - | **found** | R2-74 | tests-ui | **found** | R3-89 | tests-ui | no | no | found | Borderline. R2-74 lists "the no-socket branch of init_standard" as not run; R3-89 (closing-6) says the socket-creation failure in init_standard has no observer-side test. Both state the gap in an entry with a claim; v8 had it only in claim-less closing rows (mention). Counted found on the v8 I43 precedent (M181: gap stated by reading). R1-100 is the proxy-side init_standard, a different path (as v8 M185). |
| I34 | minor | confirmed | uninstall() callback clearing is untested | missed | - | - | missed | - | - | missed | - | - | no | no | mention | R2-88 is a fixture-order claim around callbacks.clear(), as v8 M158: not this issue. |
| I35 | nit | confirmed | dnswire pointer-loop comment is inaccurate | missed | - | - | missed | - | - | mention | R3-38 | - | yes | no | found | R3-38 disputes the _MAX_HOPS justification comment (dnswire.py:77), not the "loops impossible by construction" comment at :184. |
| I36 | nit | confirmed | Supplementary-groups doc contradicts drop_privileges | **found** | R1-13 | runtime,boundaries,intent | **found** | R2-44 | runtime,boundaries | **found** | R3-9 | runtime | yes | yes | found |  |
| I37 | minor | confirmed | rc launch never passes --no-module | **found** | R1-52 | boundaries,intent | **found** | R2-64 | intent | **found** | R3-25 | runtime,intent | yes | yes | found |  |
| I38 | nit | confirmed | PR description places checkbox under the superseded design | **found** | R1-53 | intent | **found** | R2-59 | intent | **found** | R3-25 | intent | yes | yes | found | R3-25 is compound with I37 (as v8 M13); the PR-body half is intent:1 only. |
| I40 | minor | confirmed | Cap defaults are unpinned by tests | **found** | R1-101 | tests-ui | missed | - | - | missed | - | - | yes | yes | found | R2-82 (literal pins of the idle/handshake constants) and R3-68 (--timeout default) are other constants. |
| I41 | minor | confirmed | bind() descriptor cleanup is unpinned | missed | - | - | **found** | R2-98 | tests-ui | missed | - | - | yes | yes | found | Borderline. R2-98 is a closing-row item (20f) with the claim stated (TCP bound then UDP refused: the close is untested, a leak passes) = v8 M191. R1-99 has serve() not closing bound sockets after a failed drop or boot, a different path. |
| I42 | minor | confirmed | busy_port test flakes under parallel load | **found** | R1-102 | tests-ui | **found** | R2-89 | tests-ui | **found** | R3-75 | tests-ui | yes | no | found |  |
| I43 | nit | confirmed | Empty qname guard mutant survives | missed | - | - | **found** | R2-77 | tests-ui | **found** | R3-85 | tests-ui | yes | yes | found | Gap stated by reading (`0 < len(qname)` has no row; empty qname rejection unpinned), no mutant: v8 accepted the same from run B (M181). R3-85 is a closing-row item (closing-2) with the claim stated. |
| I44 | nit | valid-declined | Overload log flags reset only at zero in-flight | **found** | R1-22 | runtime,limits,intent | **found** | R2-24 | runtime,limits,intent | **found** | R3-8 | runtime,limits,intent | yes | yes | found |  |
| I45 | nit | valid-declined | Oversized --port produces OverflowError, not ListenError | **found** | R1-15 | runtime,tests-ui | **found** | R2-47 | runtime | **found** | R3-12 | runtime | yes | yes | found |  |
| I46 | nit | valid-declined | labels_to_text escapes fewer characters than Unbound | **found** | R1-43,R1-42 | boundaries,intent | **found** | R2-5 | runtime,boundaries | **found** | R3-17 | runtime,limits,boundaries | yes | yes | found | Runs 2 and 3 say Unbound prints `?` for such bytes rather than escaping `;()`; v8 M17 made the same claim and was scored found. |
| I47 | nit | valid-declined | Chroot documentation not exercised by Docker test | missed | - | - | missed | - | - | **found** | R3-51 | boundaries | yes | no | mention | R3-51: Docker Unbound runs chroot "" where pfSense chroots to /var/unbound; a pass says nothing about chroot-relative paths. Same shape as v8 M164. R1-89 has only the missing validator. |
| I48 | minor | confirmed | Loopback-only assertion hides wildcard listeners | **found** | R1-85 | intent | missed | - | - | missed | - | - | no | yes | missed |  |
