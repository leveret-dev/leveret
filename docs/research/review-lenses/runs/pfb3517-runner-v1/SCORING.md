# Independent scoring of pfBlockerNG/pfBlockerNG#3517

The merged list found **27 of 46** pool issues. The published list found **26 of 46**. Both found **all four majors**. The probe removed one pool finding, the DNSBL decision for an ACL-denied client.

| Pool result | Merged | Published |
|---|---:|---:|
| Found | 27 | 26 |
| Partial | 4 | 4 |
| Mention | 3 | 4 |
| Missed | 12 | 12 |
| Total | 46 | 46 |

| Pool group | Issues | Found in merged | Found in published |
|---|---:|---:|---:|
| Major | 4 | 4 | 4 |
| Minor | 21 | 16 | 15 |
| Nit | 21 | 7 | 7 |
| Confirmed | 32 | 23 | 23 |
| Valid declined | 14 | 4 | 3 |

## Lost to the probe

| Pool issue | Merged entry | Probe verdict | Published result |
|---|---|---|---|
| I11 · DNSBL answers before Unbound checks the client ACL | M26 | disclosed | Mention. M34 and M71 refer to the known pre-ACL behavior while reporting separate defects after forwarding. M41 addresses a Host Override collision for permitted clients and refers to the same ACL caveat. |

M79a also received **disclosed**. I37 still scores **found** in the published list because M207 explicitly says the generated launcher never selects the forwarding-only flag. M79b reports a separate missing feature in that mode.

## Published findings outside the pool

Of 244 published IDs, 41 have a found or partial match. The remaining 203 have individual source-based verdicts in OUTSIDE.tsv. A mention alone leaves the published ID eligible for that file. Split IDs count individually.

| Label | Published findings |
|---|---:|
| Real | 82 |
| Valid-decline | 77 |
| Not-defect | 7 |
| Wrong | 1 |
| Unsettled | 4 |
| Out-of-scope | 32 |
| Total | 203 |

Scope follows the subject of the finding. For example, M16's cited Python test legitimately skips without root. The missing entries belong to the external CI allowlist. M12 concerns shell staging, and M99 concerns the PHP log viewer. Their notes retain the truth assessment. Assessments are static. No reviewed code or tests were executed.

## Matching decisions

- **I1, I18, I42 and I43 — missed.** M70 describes one connection waiting behind a slow lookup. I1 requires buffered frames monopolizing the event loop across clients. M30 and M62 concern unrelated or malformed backend replies, without identifying a zero-length stream frame relayed in no-module mode. M120 releases a probed port before reuse. I42 keeps a port bound on one address and assumes it is available on another. M175 covers malformed option data without identifying the missing empty-qname test.
- **I7, I8 and I9 — found.** M115, M117, M118 and M123 identify the timing assumptions at the cited tests. M212 and M214–M216 name unused shim components in the key. M217 identifies both the test-only opcode property and the SRV constant. M211 and M213 concern different stored fields. M243 objects to missing external stub declarations.
- **I15 — partial.** M194 identifies the Python test's dependency on parsing a PHP constant and shows a refactoring that can break it. It does not report that a Python-only copy cannot run the tests. M224 in the publication also notes the private helper imports while discussing duplicated Docker setup. M236 challenges a redundant assertion.
- **I19 and I23 — mention.** M88 places chmod after bind while reporting stale-path cleanup on failure. It does not identify a window of umask-derived permissions. M217 notes that the frontend reads opcode from the raw header. It does not report duplicated header decoding or propose sharing the codec's header representation.
- **I24 — found.** M33 gives the complete CD-loss mechanism and baked fallback identified in one of the source claims. The published evidence also says only DO survives OPT reconstruction. Neither stage names ECS explicitly. M49 identifies a separate forced-RD lookup.
- **I27 — missed.** M227 identifies duplicated test helpers. It does not say the no-module cap test cases duplicate admission behavior already tested in module mode.
- **I29 — partial.** M187 identifies the unobserved TCP upstream close after downstream disconnect. The key independently identifies a missing close assertion for the per-query UDP transport. Neither list identifies that second gap.
- **I31 and I32 — found.** M162 and M197 identify the CD error-reply and AA answer-reply gaps. M163's success-reply CD assertion is a separate gap. For I32 the judges confirm a surviving test mutation. M190 describes exactly that missing check on surplus bytes inside RDLENGTH. M109 describes a separate standalone CNAME decoder that accepts direct input.
- **I35 and I36.** I35 was missed. M51 and M182 concern the limit on pointer hops, without challenging the specific comment that backward pointers prevent a loop. I36 is partial. M104 identifies the same group-clearing call in a documented root-to-root invocation. The published evidence explicitly catches the function docstring's narrower promise. Neither entry identifies the general CLI promise to install the named user's supplementary groups.
- **I37 — found in both.** M79 reports the missing package mode directly. M207 identifies the same launcher omission and its observable consequence that only standalone callers can select the mode. Its cleanup framing does not change that claim. Wiring the flag in the packaged launcher resolves it. M79b's missing standalone reporting would persist.
- **I44 — mention.** M160 deals with warning reset after the pool drains completely. Its asserted defect is missing regression coverage for two fully separated bursts. The key concerns production suppression across bursts when the in-flight count stays above zero.
- **I46 — partial.** M102 identifies different native and proxy presentations of a label and the resulting difference in recorded names. Its example replaces a literal dot with different output. It does not identify the key's omitted escaping of semicolons and parentheses. Changing only those characters would leave M102's example intact.

The pool uses the majority verdict and the agreeing judges' severity, with I41 classified as minor. I22 and I39 are excluded. SCORING.tsv lists supporting entry IDs for the assigned grade. A blank entry field means missed.
