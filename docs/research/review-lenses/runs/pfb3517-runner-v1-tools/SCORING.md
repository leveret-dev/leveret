# Independent scoring of pfBlockerNG/pfBlockerNG#3517

The merged list found **30 of 46** pool issues. The published list found **28 of 46**. Both found **all four majors**. Each issue counts once per list, including issues represented by several findings.

| List | Found | Partial | Mention | Missed | Total |
|---|---:|---:|---:|---:|---:|
| Merged | 30 | 1 | 2 | 13 | 46 |
| Published | 28 | 1 | 3 | 14 | 46 |

| Pool group | Merged found | Published found | Pool size |
|---|---:|---:|---:|
| Major | 4 | 4 | 4 |
| Minor | 15 | 13 | 21 |
| Nit | 11 | 11 | 21 |
| Confirmed | 25 | 24 | 32 |
| Valid declined | 5 | 4 | 14 |

The pool uses the majority verdict and the severity of the agreeing judges, with I41 scored minor as specified. I22 and I39 are excluded. Entries in the TSV are the evidence for the assigned grade. Empty entry fields indicate a miss.

## Findings lost during probing

| Pool issue | Merged finding and probe verdict | Published result |
|---|---|---|
| I11. Local DNSBL answers precede Resolver access control | M52, **disclosed**. The PR already said a refused client could get a block answer. | **Mention**. M6 calls out the disclosed pre-ACL ordering as background to a different defect occurring after an actual REFUSED. M51 also refers to early answers for listed names. |
| I37. The package never selects the DNSBL-off relay | M82, **disclosed**, explicitly identifies the unmet mode. M187, **refuted**, independently states that the launcher omits the flag but proposes deleting the standalone mode. The probe refuted that proposed cleanup. | **Missed**. Published process tests exercise the standalone CLI. They do not identify the missing production launch path. |

## Published findings outside the pool

Of the 222 published IDs, 38 match a pool issue at least partially. The other 184 are individually labeled in OUTSIDE.tsv. Published split IDs count separately. A background mention leaves a finding eligible for this table unless it also matches another pool issue. Scope follows the subject and owning code, since several Python anchors lead into PHP, the shared native DNSBL module or appliance CI.

| Label | Findings |
|---|---:|
| real | 67 |
| valid-decline | 83 |
| not-defect | 3 |
| wrong | 0 |
| unsettled | 6 |
| out-of-scope | 25 |
| **Total** | **184** |

The outside labels reflect static inspection of the supplied revision. Conditional conclusions identify the prerequisite in the row note. No appliance, tests, mutations or probes were run for this score.

## Matching decisions

- **I1.** M41 is head-of-line blocking behind a slow query on one stream. I1 requires already-buffered frames to monopolize the event loop and starve other sockets. M11's slow diagnostic sink is a third mechanism. Both lists miss I1.
- **I7.** M92 identifies the 50-ms assertions, M107 the timed overlap assumption, and M108–M110 the sleep or deadline dependencies. These entries cover the specific test behavior in the source claim.
- **I8 and I26.** For a grouped cleanup issue, an exact, independently actionable source claim counts as found. M198 and M201 identify named dead shim state and exports. M197 and M199 cover further overlapping bookkeeping. M203 identifies the repeated quiet-boot fixture itself. It does not claim to find every duplicated serve helper.
- **I11.** M14 concerns host overrides. M6 concerns replacing an upstream refusal during a chase. Neither states the lost M52 finding as its own published defect.
- **I12 and I14.** M12a and M12b preserve both halves of M12's global admission problem. M10a preserves M10's per-query warning flood. M10b is a separate diagnostic-quality finding and receives an outside label.
- **I15 and I48.** M128 explicitly identifies extraction from the PHP test constant. It omits the resulting standalone Python test failure and the private helper dependency, so I15 is partial. Its primary finding exactly describes I48's wildcard-filter blind spot. The shared Docker setup in M206 concerns duplication.
- **I17 and I18.** M170 concerns the ambient TLS 1.3 maximum. It does not address removing the TLS 1.2 minimum assignment. M118 concerns an empty UDP test datagram that never leaves the fake. I18 requires a zero-length TCP upstream reply actually reaching a no-module client.
- **I19.** M63 describes the bind-before-chmod interval in both lists. The published probe questions appliance reachability but retains the finding and its mechanism.
- **I20 and I23.** Observer send errors, size caps and logging backpressure do not identify an unbounded stream of synchronous receiver callbacks. M196 mentions raw-header opcode dispatch in explaining a dead codec accessor. It does not flag re-unpacking the header in resolve.
- **I24.** M39 identifies the rebuilt RD-only chase, the loss of CD and the empty OPT retaining only DO. M55's unwanted recursion concerns an independent client flag.
- **I29 and I41.** M9 concerns downstream closure after releasing a slot. M83 concerns tasks outliving stop. Neither identifies missing assertions on the upstream UDP and TCP closes in I29. M130 does identify I41's precise acquisition order and missing rollback check.
- **I31.** M141 identifies the exact untested CD copy in the error builder, a confirmed source claim. M142 concerns CD on successful synthesized answers. The answer-builder source claims in the key concern AA, so M142 receives its own outside label.
- **I32 and I34.** M163 tests for a missing fixed-width tail and acknowledges a separate final length check. I32 concerns an extra octet after a complete CNAME. M132b concerns a test fixture leaking a registration, independent of whether shim.uninstall clears its callbacks.
- **I38 and I47.** Discussion of Group Policy attribution does not identify a stale PR description of checkbox placement. Docker namespace and mount limitations do not identify the missing appliance-chroot test.
- **I42.** M91 covers several port races. Its explicit sibling-loopback assumption identifies the particular partial-bind fixture failure, so it receives full credit.
- **I44.** M139 touches the full-drain reset condition but asks for a test after all work drains. The key concerns suppression of a later burst while work remains continuously in flight. Both lists receive mention only.
