# Recall against the R11 issue pool

The two lens runs together found **27 of 46** issues. The three area runs together found **17 of 46**. Sixteen issues appeared in both unions. Each lens run had 14 reviewers and each area run had five.

| Run or union | Found of 46 | Major of 4 | Minor of 21 | Nit of 21 |
|---|---:|---:|---:|---:|
| A | 21 | 4 | 9 | 8 |
| B | 25 | 4 | 12 | 9 |
| A∪B | 27 | 4 | 13 | 10 |
| r1 | 14 | 3 | 6 | 5 |
| r2 | 15 | 3 | 7 | 5 |
| r3 | 13 | 3 | 6 | 4 |
| r1∪r2 | 16 | 3 | 7 | 6 |
| r1∪r3 | 16 | 3 | 6 | 7 |
| r2∪r3 | 16 | 3 | 7 | 6 |
| r1∪r2∪r3 | 17 | 3 | 7 | 7 |

Each union counts a pool issue once if any member run scored `found`. Two partial matches across runs do not combine into a find.

## Issues found by only one method

| Lens runs only | Pool issue |
|---|---|
| I6 | DoT temporary-key I/O errors bypass DotConfigError |
| I8 | Unused exports, dead code, and injected names in unbound_shim.py |
| I9 | Unused TYPE_SRV and Message.opcode in dnswire.py |
| I10 | Duplicate _free_port helper in integration test |
| I11 | Unbound access control bypassed by DNSBL decision order |
| I14 | No-reply warning is logged per query without rate limit |
| I26 | Boot and serve scaffolding duplicated across test files |
| I30 | Observer non-blocking send is untested |
| I33 | Observer init_standard failure path is untested |
| I40 | Cap defaults are unpinned by tests |
| I42 | busy_port test flakes under parallel load |

The area runs alone found **I43**. R3-56 identifies the missing test for an empty observer-report qname. A-128 and B-117 discuss the upper size boundary. A test at that boundary would still pass if the empty-name guard were removed.

## Decisions affecting the interpretation

- **I1.** Each run identifies buffered TCP frames that keep the handler running without yielding. Zero-length frames are a concrete instance. A per-frame yield addresses the shared scheduling defect.
- **I2 and I19.** A-54 earns full credit for the bind-to-chmod window and partial credit for forgery. It identifies the missing sender check and the forged row, but describes the send during the permission window. The same-UID forgery remains possible after chmod. B-14, R1-31, R2-20 and R3-6 explicitly identify a process that can still send as the socket owner.
- **I4 and I5.** Discarding TC from an upstream chase and sending an oversized locally built UDP response require separate fixes. For I4, accepting a partial address set as complete is an instance of the keyed defect, even when the entry illustrates it with one surviving address. B-66 and R1-22 both identify that mechanism.
- **I7 and I24.** An entry earns credit when it identifies a concrete defect covered by the grouped key. R3-40 identifies the same wall-clock assertions named in I7. B-67 identifies the client CD bit lost when building the chase in I24. A-10 and A-28 separately identify the chase's EDNS and flag losses.
- **I9, I10 and I26.** B-91 and B-92 together identify both unused DNS wire symbols. A-88 mentions the SRV constant while proposing to reuse it. A-90 identifies the duplicate free-port helper. B-95 also names the repeated boot and serve-ready scaffolding. R1-48 and R2-53 reference both port helpers while diagnosing a port race.
- **I11 and I18.** R3-36 mentions the ACL in a discussion of malformed queries answered locally. B-6 identifies the refused client's DNSBL answer for a listed name. A-24 touches short upstream replies in no-module mode, but its UDP ID check requires at least two bytes. An empty upstream TCP frame is a different case. Entries about empty frames sent by a client also leave I18 unresolved.
- **I16, I17 and I30.** Credit for a test gap requires identifying an observable behavior that the tests fail to pin. R3-8 states the fresh-connection retry policy. R1-34 and R3-28 state the TLS floor. R2-21 states that the observer socket is nonblocking. Each is a mention. A-124 and R2-50 explicitly identify the missing retry test, and A-122 and B-122 explicitly identify the missing nonblocking test.
- **I20 and I21.** A-54 and R1-31 touch event-loop cost for large individual datagrams. I20 concerns repeated callbacks on well-formed reports. For I21, A-4, R1-4 and R2-22 identify TCP handlers omitted from cancellation. B-27 mentions TCP cleanup interrupted by SIGKILL during watcher joins.
- **I33 and I34.** A-123 and B-105 identify the observer socket-creation failure path. R2-55 and R3-52 cover the proxy boot wrapper's handling of module failures. B-110 earns partial credit for I34 because it identifies stale callbacks after an early return from uninstall, but its proposed per-test reset can hide the missing uninstall assertion.
- **I35.** A-16, B-61 and R1-42 criticize the explanation of the 127-hop cap. I35 concerns a separate claim that backward pointers make loops impossible. R3-12 mentions loop rejection while discussing pointer targets and does not identify the false claim.
- **I40 and I42.** Exercising an injected cap leaves the shipped default unverified. Only A and B explicitly identify that gap. For I42, B-132 names the busy-port fixture and the fact that its reservation covers only one loopback address. The other free-port findings concern a helper releasing its socket before another caller binds. Fixing that helper would leave the keyed two-address assumption intact.
- **I44.** R2-18 states both the zero-in-flight reset condition and the resulting suppression of later overload warnings, alongside a separate finding about global caps.

## Pool provenance

R11's `findings.json` contains 48 issue descriptions. Applying the documented majority rule to `judge-1.json`, `judge-2.json` and `judge-3.json` yields 32 confirmed and 14 valid-declined issues. I22 and I39 have no majority verdict and are excluded. The severity counts use the agreeing judges, with the upper middle category for the minor/nit split on I41.
