# Scoring: andaru#263 lens reports against CodeRabbit

Reviewed commit `a46d2631f5ed5d5791835f081dff13948dc7bb79` (branch `pr`). Candidate references use lens codes: SC = state-consistency, CC = concurrency, RS = resources, FP = failure-paths, II = internal-interactions, EC = external-contracts, SE = security, CV = claims-vs-code, TH = test-honesty, TS = test-soundness, LL = local-logic, PR = project-rules.

Two High candidates were settled by a probe in a private copy (deleted afterwards): D17 and D18. Everything else is judged from reading the code. Web tests were not run.

## 1. Key table

The key holds 20 CodeRabbit findings, all made on the reviewed commit: 15 inline comments, 1 outside-diff comment, 2 Minor and 2 Trivial comments folded into the review body. CodeRabbit's three later replies on commit `33ff6ec` are listed below the table and are not counted.

| ID | CR severity | CR category | Where | Finding | Diff | Author | My judgement | Caught | Lens candidates | Impact/Reach given | Note |
|---|---|---|---|---|---|---|---|---|---|---|---|
| K1 | Minor | Functional Correctness | `internal/config/changes.go:886` | Key-validation error paths use the ID-sorted peer index, not the submitted one | in-diff | fixed | real | found | LL-C3 | Medium/supported | mention: CV outside-lens |
| K2 | Major | Data Integrity & Integration | `internal/config/history.go:616-617` | SameRealization blind to two peers swapping PSK references | in-diff | fixed | real | found | SC-C5, SE-C8 | Medium/supported; Low/hostile | mention: FP outside-lens; II inventory wrongly says "Holds" |
| K3 | Minor | Data Integrity & Integration | `internal/config/wireguard.go:498` | Peer export reads interface public key and PSK from two snapshots | in-diff | fixed | real | found | SC-C9, CC-C7 | Low/latent; Low/supported |  |
| K4 | Minor | Functional Correctness | `internal/engine/wireguard_api.go:246` | Exported client Address includes routed allowedIps prefixes | in-diff | fixed (CodeRabbit: only partly) | real | found | EC-C5, CV-C2, LL-C1 | Medium/supported x3 | mention: SC, II, PR outside-lens |
| K5 | Minor | Functional Correctness | `internal/generation/wgstatus.go:86` | Future handshake timestamp counts as online | in-diff | fixed | real | mention | RS inventory row 20 + outside; FP R10 + outside; CV-C12 aside | - | three lenses saw it, none filed it |
| K6 | Major | Stability & Availability | `internal/render/wireguard.go:121` | Routed allowedIps covering the peer endpoint send handshakes into the tunnel | in-diff | fixed (validation; CodeRabbit: hostnames still open) | real | found | EC-C1 (LL-C5 partial) | High/supported; Medium/supported | mention: SE, CV outside-lens |
| K7 | Minor | Functional Correctness | `internal/render/wireguard.go:153` | IPv6-only uplinks missing from @uplinks, so the default listen rule skips them | in-diff | fixed | real | missed | - | - | nft.go:78 builds uplinks from IPv4 gateway/dhcp/pppoe only |
| K8 | Minor | Data Integrity & Integration | `web/src/screens/WireGuardScreen.test.tsx:244` | Test mock serves version 2 after the PUT answered 7; DELETE accepts the stale tag | in-diff | fixed | real | found | TS-5 | Low/default |  |
| K9 | Major | Functional Correctness | `web/src/screens/WireGuardScreen.tsx:169` | Generated client private keys lost on in-app navigation (route-local state) | in-diff | fixed | real | missed | - | - | SC I15 "Holds"; RS-C9 argues the opposite direction (kept too long) |
| K10 | Minor | Functional Correctness | `web/src/screens/WireGuardScreen.tsx:248` | After 412 the open dialog retries with its stale target and If-Match | in-diff | fixed | real | found | FP-C10 | Low/supported | lens names the delete dialog only; CC A8 says "holds" |
| K11 | Minor | Functional Correctness | `web/src/screens/WireGuardScreen.tsx:494` | "Not applied" shown when status never loaded or failed | in-diff | fixed | real | found | SC-C10, FP-C7 | Low/default x2 |  |
| K12 | Minor | Functional Correctness | `web/src/screens/WireGuardScreen.tsx:569` | Status-only card (vpn.read without configuration.read) shows only a peer count | in-diff | fixed | real | missed | - | - | TH-C22 lists the branch as untested, no functional claim |
| K13 | Minor | Functional Correctness | `web/src/screens/WireGuardScreen.tsx:721-723` | Pending key generation overwrites newer manual input | in-diff | fixed | real | found | CC-C9(a) | Low/default |  |
| K14 | Minor | Functional Correctness | `web/src/screens/WireGuardScreen.tsx:1252-1254` | QR rendered for a profile with <PRIVATE_KEY>/<ENDPOINT> placeholders | in-diff | fixed | real | found | LL-C2 | Medium/default |  |
| K15 | Minor | Security & Privacy | `web/src/screens/WireGuardScreen.tsx:1271-1273` | Generated export not cleared when options change or a request starts | in-diff | fixed | real | found | SC-C12, CC-C9(b) | Low/default x2 |  |
| K16 | Minor | Data Integrity & Integration | `internal/engine/openapi.json:9145` | ErrorEnvelope enum lacks STATUS_UNAVAILABLE, PRESHARED_KEY_UNAVAILABLE, WIREGUARD_KEY_UNRESOLVED | outside-diff | no reply (review body) | real | missed | - | - | II-C3 found the sibling RenderedFile gap, not this one |
| K17 | Minor | Data Integrity & Integration | `web/src/qr.ts:309-313` | QR byte mode without UTF-8 ECI for non-ASCII payload | in-diff (review body) | no reply (review body) | valid-decline | missed | - | - | a valid profile is ASCII; only a garbage private key is not |
| K18 | Minor | Functional Correctness | `web/src/qr.ts:173-180` | N3 penalty matches only the 11-module window, not the ratio at every scale | in-diff (review body) | no reply (review body) | valid-decline | found | EC-C12 | Nit/default | mask choice only |
| K19 | Trivial | Maintainability & Code Quality | `web/src/qr.test.ts:49-59` | No test decodes a realistic (version 10+) QR | in-diff (review body) | no reply (review body) | real | found | CV-C5, TH-C9 | Low/default; Medium/default | mention: TS outside-lens |
| K20 | Trivial | Maintainability & Code Quality | `web/src/screens/RoutesScreen.test.tsx:64` | Routes screen WireGuard target untested | in-diff (review body) | no reply (review body) | real | found | TH-C10 | Medium/default |  |

Later CodeRabbit replies (commit `33ff6ec`):

- K6 follow-up, host-name endpoints not covered by the new validation: same defect as K6 at the reviewed commit, not a separate finding.
- K4 follow-up, fallback still exports a routed subnet: same defect as K4.
- K10 follow-up, the stale flag disables the editors' Close button: `n/a-later-code` (the stale flag does not exist at the reviewed commit).
- K15 follow-up, `loading` stays set after an invalidated request: `n/a-later-code` (`requestSeq` does not exist at the reviewed commit).

| Scope | Key findings | Found | Partial | Mention | Missed |
|---|---|---|---|---|---|
| All | 20 | 14 | 0 | 1 | 5 |
| Major | 3 | 2 | 0 | 0 | 1 |
| Minor | 15 | 10 | 0 | 1 | 4 |
| Trivial | 2 | 2 | 0 | 0 | 0 |
| Judged real | 18 | 13 | 0 | 1 | 4 |
| Judged valid-decline | 2 | 1 | 0 | 0 | 1 |

## 2. Per-lens table

"Only this lens" counts key findings no other lens stated as a candidate. Non-key columns count raw candidates by the judgement of the distinct candidate they merge into.

| Lens | Raw | Key found | Only this lens | Non-key real | valid-decline | unsettled | wrong |
|---|---|---|---|---|---|---|---|
| state-consistency | 13 | 4 (K2, K3, K11, K15) | 0 | 6 | 3 | 0 | 0 |
| concurrency | 10 | 3 (K3, K13, K15) | 1 (K13) | 2 | 4 | 2 | 0 |
| resources | 9 | 0 | 0 | 3 | 6 | 0 | 0 |
| failure-paths | 12 | 2 (K10, K11) | 1 (K10) | 4 | 4 | 1 | 1 |
| internal-interactions | 9 | 0 | 0 | 5 | 3 | 1 | 0 |
| external-contracts | 12 | 3 (K4, K6, K18) | 2 (K6, K18) | 2 | 6 | 1 | 0 |
| security | 10 | 1 (K2) | 0 | 5 | 4 | 0 | 0 |
| claims-vs-code | 16 | 2 (K4, K19) | 0 | 6 | 8 | 0 | 0 |
| test-honesty | 24 | 2 (K19, K20) | 1 (K20) | 10 | 11 | 1 | 0 |
| test-soundness | 11 | 1 (K8) | 1 (K8) | 2 | 6 | 2 | 0 |
| local-logic | 14 | 3 (K1, K4, K14) | 2 (K1, K14) | 3 | 7 | 0 | 0 |
| project-rules | 8 | 0 | 0 | 2 | 5 | 1 | 0 |

LL-C5 states K6 only in part (it names the missing endpoint exception as a side remark to a competing default route), so K6 counts as found by external-contracts alone and LL-C5 is counted in neither the key nor the non-key columns.

## 3. Candidates outside the key

77 distinct candidates after merging: 45 valid-decline, 24 real, 7 unsettled, 1 wrong. No candidate was judged `not-defect`.

D15 and D16 are the two findings Codex made on the same PR (P2 and P1); the author fixed both in `9bc21b0`.

| ID | Merged candidates | Judgement | Impact given | Reach given | Candidate | Basis |
|---|---|---|---|---|---|---|
| D15 | SC-C1, CC-C1, RS-C5, FP-C2, II-C4, SE-C3 | real | High;High;High;High;Medium;Medium | latent;supported;latent;supported;latent;latent | changedWireGuard compares disk with target, so a retried rollback/apply skips the device recreate | internal/generation/realize.go:330-386 reads r.Root+p before place; Codex P2 on the same lines, author fixed in 9bc21b0 |
| D16 | SC-C2, FP-C1, SE-C2, CV-C1 | real | High;High;High;Medium | latent;supported;latent;latent | Failed networkctl delete of a changed wg device is only logged; revocation reported applied | internal/generation/realize.go:392-396 slog.Warn then reload; Codex P1, author fixed in 9bc21b0 |
| D17 | SC-C3, SE-C1, LL-C4 | real | High;High;Medium | hostile | Peer presharedKeyRef can name the interface private-key secret; PSK export returns the private key | probed: replace with presharedKeyRef {"secret":"WG0_KEY"} accepted (changes.go:848-868 same kind, wireguard.go:390-396 only checks 32 bytes); wireguard.go:497-514 returns that value |
| D18 | II-C1, II-C8 | real | High;Low | default;supported | NETDEV_CHANGE_UNSUPPORTED gate refuses every apply that changes a live wgN.netdev (peers, port, MTU) | probed: applyFindings returns NETDEV_CHANGE_UNSUPPORTED for a wg0.netdev with one more peer (apply_gates.go:128-132, peers rendered into .netdev at render/wireguard.go:84-99); applies_api.go:392 refuses |
| D19 | EC-C3 | real | Medium | default | Export file name wg0-wgp_<uuid>.conf is not a valid wg-quick tunnel name (15 char limit) | internal/engine/wireguard_api.go:296 builds a 44-character name |
| D20 | II-C3 | real | Medium | default | OpenAPI RenderedFile schema lacks mode 0640 and owner | internal/engine/openapi.json:9637 enum 0644/0600/0400, additionalProperties false; render/wireguard.go:140 emits 0640 + Owner |
| D21 | PR-C1 | real | Medium | default | decodeBody bypasses the strict-JSON helper (nulls, duplicate keys accepted) | internal/engine/wireguard_api.go:75-92 plain json.Decoder; strictJSON at backup_api.go:578 runs jsonprofile.Valid |
| D22 | CV-C3, TH-C4, TS-1 | real | Medium;Medium;Medium | default | TestWireGuardReferences zone/segment cases pass without the WireGuard reference | internal/config/wireguard_test.go:276-290 checks only VALIDATION_FAILED; fixture zone ..0002 is held by a segment (testdata/network.json:73); two lenses ran it |
| D23 | PR-C3, TS-2 | real | Medium;Medium | default | TestWireGuardFilterLoads never selected by CI | scripts/ci/root-tests.sh -test.run list has no WireGuard pattern; script untouched by the diff |
| D24 | SC-C4 | real | Medium | default | Peer or interface revoked in the saved head but still live is not shown as live | internal/engine/wireguard_api.go:338 iterates saved interfaces only; WireGuardScreen.tsx:475 shows "Disabled" for a still-live peer |
| D25 | SE-C6, CV-C9 | real | Low;Low | supported;default | PSK export audit record names the interface, not the peer | internal/engine/wireguard_api.go:259 beginAudit(..., id) |
| D26 | SC-C13, CC-C4, RS-C1, RS-C2, FP-C8, II-C9, SE-C5 | real | Nit;Low;Medium;Low;Low;Low;Low | latent;default;default;latent;latent;latent;latent | wg-status temp files leak: helper recreates the file after the engine removed it; no sweep | cmd/andaru/wgstatus.go:51-55 accepts a missing target, :78 renames onto it; engine defer Remove at wireguard_api.go:384 |
| D27 | SC-C6, CV-C8 | real | Low;Low | supported | WIREGUARD_KEY_UNRESOLVED keyed on empty publicKey, which an unresolved key does not produce | internal/engine/wireguard_api.go:238; publicKey only cleared on write (config/wireguard.go:102), WireGuardInterface carries no unresolved flag |
| D28 | EC-C11, CV-C6, LL-C7 | real | Low;Low;Low | supported;default;supported | Endpoint validation accepts 0.0.0.0, multicast and all-numeric "host names"; comment says unicast; IP branch dead | internal/config/wireguard.go:154-195 |
| D29 | TH-C1 | real | High | default | No test that saved WireGuard keys reach the realization input | mutation survived per lens; internal/config/history.go:726 |
| D30 | TH-C2 | real | High | default | Add-peer web test never checks the PUT body (other peers' PSK keep) | web/src/screens/WireGuardScreen.test.tsx:222-223 asserts truthiness only |
| D31 | TH-C3, TH-C14 | real | Medium;Low | default;supported | Recreate-before-reload tested for a .key change only; .netdev/.psk, restore path and teardown unpinned | internal/generation/wireguard_test.go:120-150; mutations survived per lens |
| D32 | TH-C5 | real | Medium | default | Status active/applied/disabled-peer filter/live override never asserted | internal/engine/wireguard_integration_linux_test.go:259-262; mutations survived per lens |
| D33 | TH-C6 | real | Medium | hostile | Export dns/endpoint request validation untested at HTTP level | internal/engine/wireguard_api.go:207-220; DNS goes verbatim into the .conf |
| D34 | TH-C7 | real | Medium | supported | Audit fail-closed and failure record untested | internal/engine/wireguard_api.go:253-274 |
| D35 | TH-C11, TH-C12 | real | Medium;Medium | supported | Restore-time key check and "key must be set or exist"/heldUnresolved guards untested | internal/config/restore_linux.go:328, changes.go:658,1294; mutations survived per lens |
| D36 | FP-C11 | real | Nit | default | Clipboard failure shown under "Could not generate client config"; any QR exception shown as "too large" | web/src/screens/WireGuardScreen.tsx:1309,1369 |
| D37 | LL-C14 | real | Nit | default | Peer form error pattern ignores the peer index | web/src/screens/WireGuardScreen.tsx:1081 |
| D38 | CV-C7 | real | Low | default | Comment "holds only the links' secrets" now false: recovery copy holds WireGuard keys | internal/config/lan_closure.go:199 vs :260 |
| D39 | CC-C2, EC-C2 | unsettled | High;High | default | networkctl delete then reload races networkd's own link-removal handling | needs networkd reload/RTM_DELLINK ordering on the shipped systemd; realize.go:392-400 |
| D40 | CC-C3 | unsettled | High | supported | Listen port handed between interfaces is bound while the old device still holds it | ordering confirmed (reload at realize.go:398 before the removal loop :401-411); outcome needs kernel/networkd behaviour on EADDRINUSE |
| D41 | II-C2, PR-C7 | unsettled | High;High | supported | vpn section added under unchanged schemaVersion 4; older engine may not open the store | needs the base engine's behaviour on an unknown vpn key; same practice as 12 earlier additive collections (sqlite.go:21) |
| D42 | FP-C5 | unsettled | High | latent | Unknown systemd-network group fails files() for the whole generation | needs the image's tmpfiles and group files; realize.go:183-217 |
| D43 | TS-4 | unsettled | High | default | Fake networkd recreates a deleted device on reload unconditionally | needs real networkd: does reload recreate a deleted netdev whose .netdev is unchanged |
| D44 | TS-3 | unsettled | Medium | supported | Lab test expects log text "<dev>: Created." that networkd may not print | needs the systemd log wording; tools_integration_linux_test.go:197-201 |
| D45 | TH-C8 | unsettled | Medium | default | Export route capability change turns no test red | lens ran a subset; needs the full -tags=integration engine suite |
| D46 | FP-C3 | wrong | Medium | default | Nothing verifies a WireGuard device exists after delete + reload | unmet (realize.go:603-616) requires every .network, wgN included, bound and "configured"; only port/peer state is unverified |
| D47 | SC-C7, EC-C6 | valid-decline | Low;Medium | default | Any peer change recreates the whole device and drops every session on it | deliberate, PR body review table row 1; realize.go:327-329 |
| D48 | SC-C8 | valid-decline | Low | default | applied:true only means the public key is in the kernel | matches the OpenAPI description; wireguard_api.go:348-353 |
| D49 | SC-C11, LL-C6 | valid-decline | Low;Low | latent;hostile | heldUnresolved matches WireGuard refs by name across the interface | changes.go:1294-1297; needs a restore-left unresolved PSK and a self-harming write |
| D50 | CC-C5, RS-C3, RS-C6, II-C6, EC-C10, SE-C4 | valid-decline | Low;Medium;Low;Low;Low;Medium | default;supported;default;default;default;hostile | One root transient unit per status GET; no single-flight, cache or limit; journal noise | wireguard_api.go:373-394, runner_linux.go:69-85; authenticated callers only, cost not harm shown |
| D51 | CC-C6 | valid-decline | Low | default | Lock-free status read sees half-built devices during an apply | heals at the next 15 s poll |
| D52 | CC-C8 | valid-decline | Low | default | Status joins saved head and kernel up to 20 s apart | heals at the next poll |
| D53 | CC-C10 | valid-decline | Low | n/a | No test forces any interleaving | true; follows from D15/D16/D40 |
| D54 | RS-C4 | valid-decline | Medium | supported | 4 MiB status read cap truncates silently above ~17,000 peers | wireguard_api.go:390; far beyond realistic peer counts |
| D55 | RS-C7 | valid-decline | Low | supported | Realizer cost quadratic in rendered files | realize.go:238-240; only at thousands of PSK files |
| D56 | RS-C8 | valid-decline | Low | latent | uint64 byte counters lose precision above 2^53 in the browser | display only, 9 PB |
| D57 | RS-C9 | valid-decline | Low | supported | Client private keys stay in screen state after the peer key changes | WireGuardScreen.tsx:169; bounded by the session |
| D58 | FP-C4, LL-C8 | valid-decline | High;Low | supported;latent | wireguardOwner accepts any wg* name, not wg0..wg99 | realize.go:321; no other netdev can be named wg* (addon/manifest.go:1094, derived names vl/br/bo/pp) |
| D59 | FP-C6 | valid-decline | Medium | latent | Absent secret treated as an empty key | every save refuses a resolved ref without its secret (changes.go:849-855); needs a broken store |
| D60 | FP-C9 | valid-decline | Low | default | Status failure message points at the engine journal; cause is in the transient unit | wireguard_api.go:331-336 |
| D61 | FP-C12 | valid-decline | Low | supported | networkGroup discards group-file read errors | realize.go:205-214 |
| D62 | II-C5 | valid-decline | Medium | supported | Drop path deletes a core secret of another kind by name | changes.go:844-849; needs a restore-left unresolved ref onto an unreferenced secret, same as ACME |
| D63 | II-C7 | valid-decline | Low | default | Changes screen does not resolve vpn.wireguard reference IDs to names | web/src/changes.ts:180-190; routes has the same gap in base |
| D64 | EC-C4 | valid-decline | Medium | supported | Static route to a WireGuard target that no peer's allowedIps covers is blackholed | render/wireguard.go:116-128; operator configuration, no validation promised |
| D65 | EC-C7, PR-C4 | valid-decline | Low;Low | supported;default | /usr/bin/wg and kernel support assumed; image smoke list not extended | scripts/ci/image-smoke.sh:35 untouched; the list is not a full mirror |
| D66 | EC-C8 | valid-decline | Low | supported | listenPort not checked against other UDP listeners | config/wireguard.go:228-234 |
| D67 | EC-C9, CV-C12, LL-C12 | valid-decline | Low;Low;Low | default;default;supported | "Online" means handshake within 180 s; idle peer without keepalive shows Idle | generation/wgstatus.go:11-13,86; UI label is "Idle", comment overstates |
| D68 | SE-C7 | valid-decline | Low | supported | Export needs only vpn.control and reads configuration through it | security.go:111-113; stated design |
| D69 | SE-C9 | valid-decline | Low | latent | networkGroup trusts whatever non-zero GID owns /run/systemd/netif | realize.go:196-216; root-owned runtime directory |
| D70 | SE-C10, CV-C4 | valid-decline | Nit;Low | default | Client private keys generated by the appliance; PR says "client-only" | spec says server-side keypair generation; wording only |
| D71 | CV-C10 | valid-decline | Low | default | "Global ifname uniqueness" enforced among WireGuard interfaces only | config/wireguard.go:225; other names cannot start with wg |
| D72 | CV-C11 | valid-decline | Low | default | PR verification claims have no evidence in the repository | not a code defect |
| D73 | CV-C13, CV-C14, CV-C16, PR-C8 | valid-decline | Nit;Nit;Nit;Nit | default;default;latent;default | Stale or imprecise comments and docs | render/model.go:304, docs/dev/core-api.md:425,490, wireguard_api.go:258; docs are out of review scope |
| D74 | CV-C15 | valid-decline | Nit | default | Test name says "versions 1 through 20", samples eight lengths | web/src/qr.test.ts:66 |
| D75 | LL-C9 | valid-decline | Low | latent | realized()/KeptDeclaration rewrite vpn from a struct holding only wireguard | history.go:626-632; no other vpn key exists yet |
| D76 | LL-C10 | valid-decline | Low | default | "Generate client keys" always requests a PSK and sets PSK mode to set | WireGuardScreen.tsx:994-1004; visible in the form |
| D77 | LL-C11 | valid-decline | Low | supported | Private-key error skips that interface's PSK checks | config/wireguard.go:373-379; next save reports them |
| D78 | LL-C13 | valid-decline | Nit | supported | All-zero PSK and low-order peer public key pass validation | config/wireguard.go:133-139,392 |
| D79 | PR-C2 | valid-decline | Low | supported | New finding code SECRET_UNAVAILABLE beside SECRET_UNRESOLVED | render/wireguard.go:137; neither code is in the ApplyFinding enum, web binding regex is about links |
| D80 | PR-C5 | valid-decline | Low | latent | CheckAncestors conditional on euid 0 | cmd/andaru/wgstatus.go:56; the verb already refuses non-root at :22 |
| D81 | PR-C6 | valid-decline | Low | supported | Peer IDs accepted from the client | config/wireguard.go:112; documented "assigned when left out" |
| D82 | TH-C13 | valid-decline | Medium | default | PSK randomness unasserted | wireguard_api.go:116-117 |
| D83 | TH-C15, TH-C16, TS-7 | valid-decline | Low;Low;Low | supported | networkGroup tests: unknown group unpinned, guard exercised only as gid 0/root | generation/wireguard_test.go:184-203; CI runs both users |
| D84 | TH-C17, TH-C20 | valid-decline | Low;Low | default | keptPrivate copy, duplicate address, changed-secret key check, PSK presence unpinned | config/wireguard.go:88-105,257,365 |
| D85 | TH-C18, TH-C19, TH-C23, TH-C24 | valid-decline | Low;Low;Low;Nit | supported;default;default;default | Low-value unpinned branches (render dedup, Content-Disposition, 180 s window, clamp) | mutations survived per lens |
| D86 | TH-C21, TS-9 | valid-decline | Low;Low | default | realize wg-status dispatch and engine-to-helper seam untested | cmd/andaru/realize.go:94-169; integration stand-in writes in place |
| D87 | TH-C22 | valid-decline | Low | default | Most WireGuard screen behaviour untested | broad coverage note |
| D88 | TS-6 | valid-decline | Low | default | Fake models wg0 as an Ethernet VLAN | generation/realize_test.go fakeNetworkd |
| D89 | TS-8 | valid-decline | Low | supported | As root the wg-status test depends on TMPDIR ancestors | cmd/andaru/wgstatus_test.go:14-47 |
| D90 | TS-10 | valid-decline | Low | latent | Subtests share shallow-copied state | config/wireguard_test.go:164-171; 15 runs stable |
| D91 | TS-11 | valid-decline | Nit | default | Test diagnostics that would hide the cause | several test files |

## 4. Missed key findings

| Key | Owner lens | Why it was likely missed |
|---|---|---|
| K5 (mention) | local-logic (comparison boundary) | Resources, failure-paths and claims-vs-code each saw the negative age and filed it as an aside or "nit, not listed"; local-logic, which owns the boundary, reported only the idle-peer semantics of the same line. |
| K7 (missed) | internal-interactions, then local-logic | The new rule reuses the existing `@uplinks` set; local-logic checked only that the set is declared and security called the rule documented. Nobody opened the set's membership rule (`nft.go:78`, IPv4 gateway, DHCP or PPPoE). Concurrency and failure-paths list `internal/render` as not checked. |
| K9 (missed) | state-consistency, then resources | State-consistency row I15 judged the key cache "Holds" on key-to-entry consistency only; resources asked whether keys live too long, not too short. No lens walked the unmount/navigation path, and most list `WireGuardScreen.tsx` as partly read. |
| K12 (missed) | claims-vs-code or internal-interactions | A parity gap between two capability variants of one screen, not a wrong statement or a failing path. The status-only branch (`:555-575`) was read only by test-honesty, which noted it as untested. |
| K16 (missed) | internal-interactions, external-contracts, project-rules | Internal-interactions found the sibling `RenderedFile` gap but did not sweep emitted error codes against the `ErrorEnvelope` enum. External-contracts and project-rules list `openapi.json` as not read. |
| K17 (missed) | external-contracts | The lens checked the QR tables against the standard from memory under an all-ASCII assumption. Low value: a valid profile is ASCII. |
| K6 (partial in local-logic) | external-contracts owned it | Local-logic stopped at "unsure whether the uplink wins" and listed real networkd behaviour as not checked. |

Patterns:

- Four of the six are in files several lenses declared unread or partly read: `WireGuardScreen.tsx` (K9, K12), `openapi.json` (K16), `qr.ts` (K17).
- K5 and K7 were seen and dropped: a lens that notices a defect outside its remit files it under "Outside my lens", and no owning lens picks it up at this stage.
- Inventory verdicts of "Holds" hid two key findings (K9 in state-consistency I15, K2 in internal-interactions) and one real non-key finding (local-logic judged `changedWireGuard` correct on retry, against D15).

## 5. Noise and severity

- Raw candidates: 148. Distinct: 91. Raw-to-distinct ratio: 1.63.
- Key: 14 of 91 (15%).
- Outside the key, real: 24 of 91 (26%).
- Outside the key, valid-decline: 45 of 91 (49%).
- Outside the key, unsettled: 7 of 91 (7%).
- Outside the key, wrong: 1 of 91 (1%).
- Outside the key, not-defect: 0.
- Key or real: 38 of 91 (41%). Of the 24 real non-key candidates, 7 are test gaps (D29 to D35) and 3 are nits (D36 to D38).

Impact against CodeRabbit severity:

- Major: K6 got High (EC), K2 got Medium (SC) and Low (SE), K9 was missed. K2 is under-rated.
- Minor: ratings spread from Nit to Medium (K1, K4, K14 Medium; K3, K8, K10, K11, K13, K15 Low; K18 Nit). No Minor finding was rated High.
- Trivial: K20 and one K19 candidate got Medium. Test-honesty rates test gaps one step above CodeRabbit.
- Overall the ratings track CodeRabbit loosely: no High on anything CodeRabbit called Minor, one Major rated too low.

Impact against my judgement:

- The four High non-key candidates that hold are rated High by most lenses: D15 (4 of 6 lenses High), D16 (3 of 4), D17 (2 of 3), D18 (High).
- Under-rated: D15 Medium in internal-interactions and security; D16 Medium in claims-vs-code; D17 Medium in local-logic; D19 (unusable export file name) only Medium in one lens.
- Over-rated: FP-C4 High for a `wg*` prefix that no other device can carry (D58); TH-C1 and TH-C2 High for test gaps (D29, D30); RS-C1 Medium for a file leak that needs a cancelled request (D26); SE-C4 and RS-C3 Medium for status cost (D50).
- Five of the 13 distinct candidates that some lens rated High are unsettled here (D39 to D43): each depends on networkd, kernel, image or base-engine behaviour the reports did not check.
- Reach is used consistently: the two hostile-reach candidates (D17, D33) and the default-reach ones (D18, D19) match the code.

