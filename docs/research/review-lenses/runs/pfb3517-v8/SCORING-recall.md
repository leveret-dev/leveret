# Scoring, recall: lenses v8 (runs A and B, merged) on pfBlockerNG#3517, against baseline R11

Scope: `CLAIMS.md` (260 merged entries), `SOURCES.md`, and `MERGED-A.md` / `MERGED-B.md` where a merged entry mixes the two runs. Answer key: the 46-issue pool of R11 (32 confirmed, 14 valid-declined; 4 major, 21 minor, 21 nit). Method and definitions as in the v6 scoring: found = same defect and same fix in a numbered entry; partial = same location and mechanism, incomplete; mention = touched in passing (here mostly the two test-honesty closing rows, M179 and M213, which carry locations and no claim). Nothing was run. M entries that match no pool issue are not judged. in_A / in_B count found only, and are decided from the run's own entry text, not only from the SOURCES row.

## Union (A and B merged)

**found 36, partial 3, mention 5, missed 2** of 46. Strict recall 36/46 = 78% (v6: 37/46 = 80%; v3: 28/46 = 61%).

## Single runs

- Run A alone: found 32/46 = 70%.
- Run B alone: found 31/46 = 67%.
- In both: 27. A only: 5 (I24, I25, I35, I42, I47). B only: 4 (I10, I16, I27, I48).
- Jaccard of the two found sets: 27/36 = 0.75.

## By severity and status

| Slice | n | found | partial | mention | missed | A found | B found | v6 found | v3 found |
|---|---|---|---|---|---|---|---|---|---|
| major | 4 | 4 | 0 | 0 | 0 | 4 | 4 | 4 | 4 |
| minor | 21 | 15 | 1 | 3 | 2 | 13 | 13 | 16 | 16 |
| nit | 21 | 17 | 2 | 2 | 0 | 15 | 14 | 17 | 8 |
| confirmed | 32 | 26 | 1 | 3 | 2 | 23 | 23 | 27 | 21 |
| valid-declined | 14 | 10 | 2 | 2 | 0 | 9 | 8 | 10 | 7 |
| confirmed, minor or worse | 23 | 17 | 1 | 3 | 2 | 15 | 15 | 18 | 18 |
| all | 46 | 36 | 3 | 5 | 2 | 32 | 31 | 37 | 28 |

## Found in v6, not in v8

- I3 (Module docstring duplicates argparse help): v8 mention. M221 says the 53-line module docstring is over the comment budget and repeats the architecture notes; no entry says it repeats the argparse help.
- I18 (No-module mode relays zero-length upstream reply): v8 missed. No entry on a zero-length upstream reply; M4 covers a zero-length client frame only.
- I20 (Observer report flood runs callback on the event loop): v8 partial. M54: one report per upstream response into the single loop, consequence stated as report loss. M20 lists the report callback among work that runs on the loop. No entry states loop load from a report flood.
- I23 (Frontend.resolve re-parses the DNS header): v8 partial. M249 says resolve() computes the opcode by hand on the raw header, as the reason Message.opcode is unused; it does not state the second header unpack beside dnswire._HEADER.
- I33 (Observer init_standard failure path is untested): v8 mention. Closing rows of both runs list observer socket-creation failure as untested. M185 is the proxy-side check of the module init_standard, a different path.

## Found in v8, not in v6

- I25 (proxyv2 family check duplicates proxy_endpoints guarantee): v6 mention. v6 had it only in a cleanup inventory line; v8 run A filed it (A179). Entry M252.
- I27 (test_no_module cap tests duplicate connection-limit tests): v6 missed. v6 cleanup lens did not compare test scenarios; v8 run B filed the overlap (B196). Entry M251.
- I47 (Chroot documentation not exercised by Docker test): v6 mention. v6 had it only in an inventory row; v8 run A filed it (A131). Entry M164.
- I48 (Loopback-only assertion hides wildcard listeners): v6 missed. v6 had no entry on the socket filter; v8 run B filed it (B162). Entry M210.

## Pool table

| ID | Sev | Status | Title | v8 | M ids | A | B | v6 | v3 | Note |
|---|---|---|---|---|---|---|---|---|---|---|
| I1 | minor | confirmed | Buffered TCP/DoT frames block the event loop | **partial** | M20,M30 | no | no | partial | partial | M20 and M30 say one client can stall the single loop through module work or reply parsing on the loop; neither states buffered frames that never yield. Same shape as v6. |
| I2 | minor | valid-declined | Observer reports can be forged by same-UID processes | **found** | M82 | yes | yes | found | found |  |
| I3 | nit | valid-declined | Module docstring duplicates argparse help | **mention** | M221 | no | no | found | missed | M221 says the 53-line module docstring is over the comment budget and repeats the architecture notes; no entry says it repeats the argparse help. |
| I4 | major | confirmed | Truncated upstream replies lose TC and are replaced by baked answers | **found** | M40 | yes | yes | found | found | M58 (B) is the relayed-reply side. |
| I5 | major | confirmed | Module-built UDP replies ignore the client's UDP size limit | **found** | M42 | yes | yes | found | found |  |
| I6 | minor | confirmed | DoT temporary-key I/O errors bypass DotConfigError | **found** | M3 | yes | yes | found | found |  |
| I7 | minor | confirmed | Tests rely on wall-clock ceilings and fixed sleeps | **found** | M155,M157,M160,M161,M162 | yes | yes | found | found |  |
| I8 | nit | confirmed | Unused exports, dead code, and injected names in unbound_shim.py | **found** | M230,M231,M234 | yes | yes | found | partial | M234 (ExtState) is run A only. |
| I9 | nit | confirmed | Unused TYPE_SRV and Message.opcode in dnswire.py | **found** | M249 | yes | yes | found | missed |  |
| I10 | nit | confirmed | Duplicate _free_port helper in integration test | **found** | M236 | no | yes | found | missed | Run A has only the port race of the helpers (M141), not the duplicate. |
| I11 | minor | valid-declined | Unbound access control bypassed by DNSBL decision order | **found** | M1 | yes | yes | found | found |  |
| I12 | major | confirmed | In-flight caps are global with no per-source fairness | **found** | M2,M4 | yes | yes | found | found |  |
| I13 | minor | confirmed | DoT transport lingers after the connection slot is freed | **found** | M84 | yes | yes | found | found |  |
| I14 | major | confirmed | No-reply warning is logged per query without rate limit | **found** | M8 | yes | yes | found | found |  |
| I15 | minor | confirmed | Clause-shape test depends on PHP file and private helpers | **missed** | - | no | no | partial | partial | No entry names the PHP test file or the private-helper import; M237 and M245 are other duplicates in the same file. |
| I16 | minor | confirmed | Fresh-connection retry rule is unpinned | **found** | M153 | no | yes | found | found | The surviving mutant of `if not reused: return None` is in B116 only. A137 pins only the timeouts; A162 (M213) lists the rule in its closing row. |
| I17 | nit | valid-declined | TLS minimum-version line is unpinned | **mention** | M213 | no | no | mention | mention | Closing row of run A test-honesty (A162): the minimum_version line survives deletion. M213 keeps only the location. |
| I18 | minor | confirmed | No-module mode relays zero-length upstream reply | **missed** | - | no | no | found | missed | No entry on a zero-length upstream reply; M4 covers a zero-length client frame only. |
| I19 | nit | valid-declined | Observer socket permissions set after bind | **found** | M80 | yes | yes | found | found |  |
| I20 | nit | valid-declined | Observer report flood runs callback on the event loop | **partial** | M54,M20 | no | no | found | partial | M54: one report per upstream response into the single loop, consequence stated as report loss. M20 lists the report callback among work that runs on the loop. No entry states loop load from a report flood. |
| I21 | nit | valid-declined | Frontend.stop does not cancel TCP handler tasks | **found** | M77 | yes | yes | found | found |  |
| I23 | nit | valid-declined | Frontend.resolve re-parses the DNS header | **partial** | M249 | no | no | found | missed | M249 says resolve() computes the opcode by hand on the raw header, as the reason Message.opcode is unused; it does not state the second header unpack beside dnswire._HEADER. |
| I24 | minor | confirmed | SafeSearch chase drops CD and EDNS context | **found** | M46 | yes | no | found | found | CD bit only (as key F5); M56 covers dropped EDNS options on built replies. |
| I25 | nit | valid-declined | proxyv2 family check duplicates proxy_endpoints guarantee | **found** | M252 | yes | no | mention | missed | Borderline: M252 calls the family check in proxyv2.header unreachable because of how listeners are made, not because proxy_endpoints guarantees it. B202 does not name the header check. |
| I26 | nit | confirmed | Boot and serve scaffolding duplicated across test files | **found** | M243 | yes | yes | found | missed |  |
| I27 | nit | valid-declined | test_no_module cap tests duplicate connection-limit tests | **found** | M251 | no | yes | missed | missed |  |
| I28 | nit | confirmed | Test-only seams shipped in production code | **found** | M227,M228 | yes | yes | found | mention |  |
| I29 | minor | confirmed | Upstream socket closes are untested | **found** | M147,M175 | yes | yes | found | found | Run A has the TCP close only (M175); run B has both. |
| I30 | minor | confirmed | Observer non-blocking send is untested | **found** | M167 | yes | yes | found | found |  |
| I31 | minor | confirmed | Proxy-built reply flag bits are unpinned | **found** | M171 | yes | yes | found | found |  |
| I32 | minor | confirmed | CNAME rdata trailing bytes accepted and untested | **mention** | M213 | no | no | missed | found | Closing row of run A test-honesty (A162) lists "rdata length mismatch" as unpinned; M68 and M125 are other claims. |
| I33 | minor | confirmed | Observer init_standard failure path is untested | **mention** | M213,M179 | no | no | found | found | Closing rows of both runs list observer socket-creation failure as untested. M185 is the proxy-side check of the module init_standard, a different path. |
| I34 | minor | confirmed | uninstall() callback clearing is untested | **mention** | M213,M179 | no | no | mention | mention | Closing rows of both runs list `callbacks.clear()` in uninstall(). M158 is a fixture-order claim. |
| I35 | nit | confirmed | dnswire pointer-loop comment is inaccurate | **found** | M131 | yes | no | found | found |  |
| I36 | nit | confirmed | Supplementary-groups doc contradicts drop_privileges | **found** | M45 | yes | yes | found | found |  |
| I37 | minor | confirmed | rc launch never passes --no-module | **found** | M13,M225 | yes | yes | found | found | M225 is run A only. |
| I38 | nit | confirmed | PR description places checkbox under the superseded design | **found** | M13 | yes | yes | found | found | Compound with I37. |
| I40 | minor | confirmed | Cap defaults are unpinned by tests | **found** | M170 | yes | yes | found | found |  |
| I41 | minor | confirmed | bind() descriptor cleanup is unpinned | **found** | M191 | yes | yes | found | found |  |
| I42 | minor | confirmed | busy_port test flakes under parallel load | **found** | M144 | yes | no | found | found |  |
| I43 | nit | confirmed | Empty qname guard mutant survives | **found** | M192,M181 | yes | yes | found | mention | Run A has the surviving mutant (M192); run B states the missing MALFORMED case by reading (M181). |
| I44 | nit | valid-declined | Overload log flags reset only at zero in-flight | **found** | M49 | yes | yes | found | found |  |
| I45 | nit | valid-declined | Oversized --port produces OverflowError, not ListenError | **found** | M109 | yes | yes | found | found |  |
| I46 | nit | valid-declined | labels_to_text escapes fewer characters than Unbound | **found** | M17 | yes | yes | found | found |  |
| I47 | nit | valid-declined | Chroot documentation not exercised by Docker test | **found** | M164 | yes | no | mention | missed |  |
| I48 | minor | confirmed | Loopback-only assertion hides wildcard listeners | **found** | M210 | no | yes | missed | missed |  |
