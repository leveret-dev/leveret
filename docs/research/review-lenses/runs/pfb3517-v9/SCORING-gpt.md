# Independent scoring of pfBlockerNG/pfBlockerNG#3517

The R11 pool comprises 46 issues (4 major, 20 minor, 22 nit). I took issue descriptions from `findings.json` and applied the documented majority rule to the three judge files. I22 and I39 had no majority. I41 was the only severity tie between judges agreeing on the verdict (minor and nit). I used the lower median, nit.

Only `found` counts. A union counts an issue once if any constituent list found it. Two partials do not combine into a find.

| List | Major | Minor | Nit | Found of 46 |
|---|---:|---:|---:|---:|
| A | 4 | 15 | 15 | 34 |
| B | 4 | 15 | 15 | 34 |
| A ∪ B | 4 | 17 | 18 | 39 |
| r1 | 4 | 10 | 11 | 25 |
| r2 | 4 | 10 | 11 | 25 |
| r3 | 4 | 8 | 11 | 23 |
| r1 ∪ r2 | 4 | 14 | 14 | 32 |
| r1 ∪ r3 | 4 | 12 | 14 | 30 |
| r2 ∪ r3 | 4 | 12 | 13 | 29 |
| r1 ∪ r2 ∪ r3 | 4 | 15 | 16 | 35 |

## Found only by the lens method

- I17 — TLS minimum-version line is unpinned
- I27 — test_no_module cap tests duplicate connection-limit tests
- I29 — Upstream socket closes are untested
- I32 — CNAME rdata trailing bytes accepted and untested
- I34 — uninstall() callback clearing is untested
- I35 — dnswire pointer-loop comment is inaccurate

## Found only by the area method

- I3 — Module docstring duplicates argparse help
- I18 — No-module mode relays zero-length upstream reply

## Close decisions

- **I1 and I20.** General event-loop stalls do not establish that successive buffered TCP reads and writes never yield. R2-21 covers a stream of empty frames but omits the scheduling mechanism. B13 and R3-34 identify synchronous observer callbacks but omit the uncapped stream of well-formed reports. Other entries describe a full queue dropping reports, which reverses the direction of the effect.
- **I2 and I19.** A55, B74 and R2-33 identify forgery by processes already running under the socket owner's UID. The permissive-umask window independently matches I19. A55 also alleges control-character injection, but its forged attribution claim does not depend on that allegation.
- **I3 and I23.** Repeating a stale issue number in two places does not identify a duplicated option list. R3-69 explicitly does. Recomputing the opcode touches the header but does not identify the duplicate header unpack in I23.
- **I9 and I29.** R1-69 names only the unused SRV constant and R3-63 only the opcode property. A148 and R1-99 identify only the TCP close test gap. B118 and B119 together name both missing close checks. I scored a single missing half as partial in each case.
- **I15 and I16.** R3-94 identifies the PHP test constant as the clause source but omits the private-helper dependency and the standalone test failure. R3-76 describes missing fresh-failure tests for timeout and exception handling but never identifies a second attempt on a fresh connection.
- **I18.** R2-17 explicitly follows a zero-length upstream TCP reply through no-module mode to the client. A zero-length client query and a fake that never transmits an empty UDP datagram are different paths.
- **I21.** R2-41 disputes the post-deinit timing but explicitly identifies that shutdown does not track or await TCP handlers. Tracking and awaiting them resolves the lifecycle defect.
- **I24.** A40 and R1-3 identify loss of CD when building the chase query, the mechanism documented by an original pool finding. R3 explicitly records this only in an outside-area note. B30 and B31 touch the chase's OPT size without identifying the missing CD or EDNS options.
- **I25 and I26.** A179 names the redundant guard inside `proxyv2.header` but bases its argument on production listener configuration and omits the guarantee provided by `proxy_endpoints`. The other family-mismatch entries focus on branches inside the caller. R2-86 duplicates the child-process harness, while I26 concerns in-process boot and serve scaffolding.
- **I32–I34.** A162 lists the specific surviving rdata-length check mutation, observer socket-creation test gap and callback-clear test gap. Its terse wording still identifies each missing regression check. B136 and R3-89 also name observer socket creation. A hosted module returning false at boot is a different failure.
- **I38.** Several reports bundle the PR body's stale checkbox location with the unreachable no-module mode. I credited both when the entry itself identifies both mismatches.
- **I46 and I47.** B26 and R1-43 name the specific presentation escapes. A8, R2-5 and R3-17 describe punctuation becoming a question mark in a different Unbound representation, so they receive partial credit. For I47, an unpinned Debian image or different validator setup alone does not identify the untested chroot.
