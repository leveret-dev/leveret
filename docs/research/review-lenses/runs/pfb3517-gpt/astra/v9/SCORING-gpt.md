# Independent scoring of pfBlockerNG/pfBlockerNG#3517

The two lens runs found 33 distinct pool issues. The three area runs found 22. All 22 also appeared as full matches in the lens runs.

| Run or union | Found / 46 | Major / 4 | Minor / 21 | Nit / 21 |
|---|---:|---:|---:|---:|
| A | 27 | 4 | 14 | 9 |
| B | 27 | 4 | 11 | 12 |
| A ∪ B | 33 | 4 | 15 | 14 |
| r1 | 19 | 4 | 9 | 6 |
| r2 | 17 | 3 | 8 | 6 |
| r3 | 17 | 3 | 10 | 4 |
| r1 ∪ r2 | 21 | 4 | 9 | 8 |
| r1 ∪ r3 | 20 | 4 | 10 | 6 |
| r2 ∪ r3 | 19 | 3 | 10 | 6 |
| r1 ∪ r2 ∪ r3 | 22 | 4 | 10 | 8 |

Each run was scored against the issue descriptions in R11’s `findings.json`. The three judge files supply pool verdicts and severities. Of 48 IDs, I22 and I39 had three different verdicts each. The 46 rows with a majority verdict form the pool. I41 uses the upper median, minor, for the two confirming judges’ nit/minor severity split. A union counts an ID once if at least one member scored `found`. Two partial matches across runs never create a full match.

## Issues found by one method only

| Lens only | Finding |
|---|---|
| I2 | Observer reports can be forged by same-UID processes |
| I3 | Module docstring duplicates argparse help |
| I8 | Unused exports, dead code, and injected names in unbound_shim.py |
| I9 | Unused TYPE_SRV and Message.opcode in dnswire.py |
| I13 | DoT transport lingers after the connection slot is freed |
| I16 | Fresh-connection retry rule is unpinned |
| I27 | test_no_module cap tests duplicate connection-limit tests |
| I28 | Test-only seams shipped in production code |
| I32 | CNAME rdata trailing bytes accepted and untested |
| I34 | uninstall() callback clearing is untested |
| I47 | Chroot documentation not exercised by Docker test |

The area method had no exclusive full matches.

## Judgment calls

- **I1, I12 and I13.** Serial responses on one connection do not establish that buffered frames monopolize the event loop. I1 was missed throughout. R1-32 explicitly extends its per-peer starvation finding to the analogous global UDP budget, which covers I12. B-61 explicitly identifies TLS shutdown keeping a descriptor after slot release, which covers I13. A-28 and A-98 discuss closing transports, with the specific A-28 failure driven by buffered plain-TCP output.
- **I2 and I19.** A-112 explicitly identifies forged reports and the shared Unbound UID as the trust boundary. B-107 describes another account sending during the brief pre-chmod window. It fully matches I19 and only touches sender authentication for I2.
- **I8, I9, I26 and I28.** For items that bundle separately removable pieces, full credit requires the essential pieces in the same list. R1-94 and R1-96 identify dead shim fields and storage but omit the unused injected names. A-144, R2-72 and R3-51 identify the opcode accessor. A-137 names TYPE_SRV without identifying it as unused. B-215 explicitly identifies both. A-149 and B-190 identify duplicate boot fixtures. B-144 observes the repeated serve pattern while raising a readiness-failure issue. None identifies both the boot and in-process serve scaffolds as duplicated code. R2-71 and R3-52 cover test-only serve arguments, while A and B also identify the test-only cap overrides.
- **I10 and I42.** Listing the two port helpers while criticizing their reservation strategy only mentions the duplication. For I42, the key is the busy-port fixture’s assumption that a port occupied on one loopback address is free on another. All five lists miss that mechanism. The free-port reservation race and the UDP partial-bind cleanup test concern different failures.
- **I15.** A-152 and R2-78 touch the PHP fixture while criticizing a redundant assertion. Neither calls out the Python suite’s dependency on the external test file or its failure in an isolated copy.
- **I18.** A-16 includes a zero-length TCP frame and byte relay in a broader correlation finding, but omits the no-module branch distinction. B-66 identifies the exact no-module relay branch yet gives only generic garbage as the input. Neither singles out an empty upstream frame being returned to the client by that branch.
- **I29 and I32.** Closing observer sockets, test helpers or partially bound listeners does not exercise the upstream TCP and UDP close calls in I29. A-240 identifies the missing exact-consumption test for I32. B-98 identifies a different unchecked end offset in a different helper. The key’s test for removing the existing decoder guard would leave B-98 unresolved.
- **I31.** All five lists identify the missing CD assertion on generated errors. None identifies the missing AA assertion on local answers. Testing CD on the local-answer branch exercises a different flag. All five receive partial credit for this bundled issue.
- **I33 and I34.** R3-112 identifies working socket creation as a fixture assumption and gives continued resolver service as the untested outcome. That covers I33 even though its example uses registration failure. For I34, B-5 observes that uninstall clears callbacks while objecting to clearing pre-existing registrations. A-241 identifies the actual missing regression test.
- **I35, I36 and I38.** A-88 says the termination explanation is wrong but never explains how processing a label can revisit a backward pointer. B-45 and R1-20 give that mechanism. A-81 describes the group-clearing behavior while omitting its conflict with CLI documentation. A-78 identifies the superseded checkbox placement in code and tests. B-1/B-2 together and R2-64 also connect the superseded switch to the PR description. R1-52 mentions the checkbox while explaining why forwarding-only mode is unreachable.
- **I43.** Accepting syntactically invalid names and failing to test the lower bound on name length are different defects. A-106, B-91 and R3-80 discuss the length check. None identifies the missing empty-string test.
- **I46 and I47.** A-122, R2-54 and R3-17 identify a presentation mismatch for unusual label bytes. None states the key’s specific missing punctuation escapes. R2 and R3 instead describe substitution with a question mark. A-163 expressly includes the absence of a Docker chroot among the reasons appliance equivalence is untested, which covers I47. R3-107 mentions the empty chroot while identifying an identity and permissions coverage gap.
