# andaru#263 — lens `claims-vs-code` (discovery stage)

Checkout `andaru-263`, diff `base..pr`. Nothing was run; every verdict is from reading. The pre-walk subagent ran
and its list was used as a cross-check (it did not read the PR body). Paths are relative to the checkout.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| 1 | supported | sure | `internal/config/wireguard.go:154-195` (`validEndpointHost`, `validEndpoint`); PR table row "strict canonical host/port validation" | The comment says the host is "a unicast/non-4in6 IP address"; the code checks only `Zone()==""`, `!Is4In6()` and bracketing. Unspecified, multicast, broadcast and loopback addresses pass. An all-numeric non-address such as `256.1.1.1` or `1.2.3` also passes, as a host name. | Save a peer with `endpoint` `0.0.0.0:51820`, `224.0.0.1:51820`, `255.255.255.255:1`, `[::]:1`, `[ff02::1]:1` or `999.1.1.1:51820`. | The write is accepted and rendered as `Endpoint=` in the `.netdev`; the peer never connects (or networkd tries to resolve a bogus name) and nothing tells the operator why. | `validEndpoint` line 191-193 returns on the IP branch without `validUnicast`, which the same file uses for `addresses` (line 255). |
| 2 | default | sure (fact); likely (that it matters) | `web/src/screens/WireGuardScreen.tsx:168`, `:1000`, `:1142`, `:1326`; PR body "client-only private key injection" | UI text and comment say the client private key is "generated in this browser session", "will not be sent to the appliance", "Never sent to the appliance". The key is generated **by** the appliance: `generateClientKeys` calls `api.generateWireguardKeypair(true)` (`POST /api/v1/vpn/wireguard/keypair`) and takes `pair.privateKey` from the response. | Operator clicks "generate" for a peer and reads the reassurance. | The operator believes the firewall never held the client's private key. It did (engine process, web proxy, transport). The literal sentence is true only in the direction "browser to appliance". | Lines 996-1000 versus the wording at 168/1142/1326. Only a key the operator types in by hand stays client-only. |
| 3 | supported (two enabled peers, both with a pre-shared key) | likely | `internal/config/history.go` `realized()`, WireGuard block (the `p["presharedKeyRef"] = "true"` line and `delete(w, "privateKeyRef")`); comment "its keys are compared in SameRealization" / "its value is in Secrets; that it has one is rendered"; docs "needs no apply" | `SameRealization` compares `Secrets` as a name-to-value map and the declaration with each `presharedKeyRef` reduced to `true`. Which secret a peer names is dropped from the comparison. | Peers A and B, both enabled, hold `P1` and `P2`. One batch rebinds A to `{"secret":"P2"}` and B to `{"secret":"P1"}` (binding an existing secret is allowed). | `Secrets` is unchanged and `realized()` is identical, so the change counts as already realized ("needs no apply"), while the rendered `.psk` files would swap. The live tunnels keep the old keys with no pending-apply signal. | For private keys the same swap is caught because the derived `publicKey` stays in `realized()`. Settle: `SameRealization` on two inputs that differ only by swapped `presharedKeyRef.secret`. |
| 4 | default (any key rotation, peer removal, port or MTU change) | suspicion | `internal/generation/realize.go:392-397` (`settle`), `changedWireGuard`; PR body "so peer revocations, key rotations, and port/MTU updates take effect immediately" | (a) The claim rests on `networkctl delete wgN` followed by `networkctl reload` re-creating the device. For a key or PSK rotation the `.netdev` is byte-identical (only the key file changed). No test runs real networkd through this sequence: `TestWireGuardKeysPlacedForNetworkd` asserts only the argv order against a fake `Run`. (b) A failed `networkctl delete` is only logged (`slog.Warn`). | Rotate an interface's private key and apply. | (a) If networkd does not re-create a deleted device whose `.netdev` did not change, `unmet()` reports "not bound to any interface" and the apply rolls back: rotation never succeeds. (b) If the delete fails, reload keeps the old key and peers, the `.network` stays `configured`, and the apply is confirmed as successful with a revoked peer still live. | Rests on memory of networkd behaviour (and newer systemd reloads `.netdev` files itself, which would make the delete unnecessary and a needless tunnel drop). Settle: run the sequence against the image's systemd version. |
| 5 | default | sure (facts) | PR body "Verification" and the "Skipped: Spike verified" row | (a) `-run 'TestWireGuard|TestOpenAPI|TestContract|TestKept|TestRoute'` over `./internal/config ./internal/engine`: no `TestContract*` exists anywhere in the tree. (b) The new or changed integration tests in `internal/render` (`TestWireGuardFilterLoads`, the key-file and `wgN: Created.` checks in `TestNetworkdAcceptsRenderedFiles`) are behind `-tags=integration` and are in none of the listed commands; `go test ./...` without the tag does not build them. (c) "Spike verified `wg0` reaches `routable configured` cleanly without carrier" has no artefact in the repository. | Reader takes "Verification" as proof that nft loads the listen rules and networkd creates the device with its key. | Those two properties were not exercised by the listed commands; they are proven only if CI ran the render integration suite. | `grep -rn "func TestContract"` is empty; `internal/render/*_integration_linux_test.go` carry the build tag. "600/600 tests" was not recounted (66 test files does match). |
| 6 | default | likely | `internal/config/wireguard_test.go:268-291` (`TestWireGuardReferences`) | The test's stated purpose is that a zone or segment a WireGuard interface names cannot be deleted, "Disabled, it is still referenced". It deletes `lanZone` and `wanSeg` from `seededState` and requires only fault code `VALIDATION_FAILED`, with no path or message. Those seeded objects are named by other seeded objects (segments, links, management), so the delete fails without WireGuard. | Remove the `Unknown zone` / segment checks from `validateWireGuard`. | The test still passes; the docs claim "a zone or segment an interface names ... cannot be deleted, enabled or not" has no test that fails on regression. | Settle: run the three deletes on `seededState` with no WireGuard interface; if they already fail, the subtests are vacuous. The `interface` subtest (route names it) is the only one tied to this change, and the engine integration test covers it too ("remains referenced"). |
| 7 | supported (peer with more than one allowed prefix) | sure | `internal/engine/wireguard_api.go:245-247` — outside lens | The exported client file writes `Address = ` followed by **all** of the peer's `allowedIps`. `allowedIps` are stored masked. | Site-to-site peer with `allowedIps: ["10.200.0.2/32","192.168.50.0/24"]`; export its config. | `Address = 10.200.0.2/32, 192.168.50.0/24`: wg-quick assigns the network address `192.168.50.0/24` to the client's tunnel interface. With a peer saved as `10.200.0.2/24` the stored value is `10.200.0.0/24` and the client gets the network address as its own. | Docs and OpenAPI call the output "the peer's wg-quick file"; nothing says `Address` is derived from `allowedIps`. |
| 8 | default (road-warrior use) | sure (behaviour); likely (that it is a defect) | `internal/engine/wireguard_api.go:277-290` — outside lens | Client `AllowedIPs` is only the interface's own subnets (`iface.Addresses` masked). Routes through the firewall, LAN segments and `0.0.0.0/0` are never included. Undisclosed in the PR body, docs and OpenAPI. | Export a road-warrior config to reach the LAN behind the firewall. | The client can reach only the tunnel subnet; the operator must hand-edit every exported file and every QR code is unusable for LAN access. With an interface address of `/32` the client reaches only the firewall. | Integration test pins `AllowedIPs = 10.200.0.0/24, fd00:200::/64`. |
| 9 | default (export without an endpoint) | sure | `internal/engine/wireguard_api.go:133-135`; `web/src/screens/WireGuardScreen.tsx:1248-1256` — partly outside lens | With no `endpoint` in the request the file contains `Endpoint = <ENDPOINT>:<port>`. Docs and OpenAPI say only "endpoint without a port gets the listen port"; the placeholder is not disclosed. The UI replaces `<PRIVATE_KEY>` but not `<ENDPOINT>`, and renders the QR code anyway. | Open "Config / QR", leave Endpoint empty, scan the QR code. | The phone imports a config with a literal `<ENDPOINT>` host (and `<PRIVATE_KEY>` when no key was entered); the tunnel cannot come up and the UI gave no warning. | — |
| 10 | latent (a physical NIC or other device named `wgN`) | likely | `internal/config/wireguard.go:225-227`; PR body "global `ifname` ... uniqueness"; spec line 97 "Enforce global `ifname` uniqueness across physical/VLAN/bridge/bond links, PPPoE, add-on interfaces, WireGuard" | Validation checks `ifname` only against other WireGuard interfaces. A clash with any other device is found only at render time (`NAME_COLLISION`, `internal/render/wireguard.go:71`). | A host has a device named `wg0` that is not WireGuard; save an enabled interface `wg0`. | The save succeeds; the error appears only at preview or apply. "Global" holds in practice only because generated link names use other prefixes and add-ons are forbidden `wg`. | Docs word it correctly ("unique among the interfaces"); the PR body and spec overstate. |
| 11 | supported (IPv6-only uplink) | likely | `internal/render/nft.go:76-80`, `internal/render/wireguard.go:152-154`; docs "else from every uplink" | `@uplinks` holds only segments with an IPv4 gateway, IPv4 DHCP, or PPPoE. A segment whose only upstream is IPv6 is not an uplink. | WAN segment with static IPv6 and gateway, IPv4 static without gateway (or none); interface with default `allowListenPort`. | No input rule matches the WAN interface, so peers cannot reach the listen port, although the docs promise "every uplink". | The set definition predates this PR; the new statement inherits its range. Settle: render such a declaration and read `set uplinks`. |
| 12 | hostile / supported (restore without secrets) | suspicion | `internal/config/wireguard.go:22-23` ("so it is never taken from a client"), `:356-383`; `internal/engine/wireguard_api.go:238-241` | On a restore `derive` is false and an unresolved private key is skipped entirely, so `publicKey` is whatever the restored document says. The export's `WIREGUARD_KEY_UNRESOLVED` guard tests `PublicKey == ""`, not `Unresolved`. | Restore a backup without secrets (or an edited one) where the interface carries a `publicKey`. Export a peer's config before re-entering the key. | The export succeeds with an unverified interface public key and the documented 409 "private key is unresolved" never fires. After a doctored backup, clients are handed an attacker-chosen server key. | Settle: restore such a document and call the export. |
| 13 | default | sure (fact) | `web/src/qr.test.ts:33-60`, `:75`; PR table "ISO 18004 bit-level QR decode test" | The decode round-trip covers version 1 only (one block, no alignment pattern, no version information). The "realistic WireGuard client configuration" test checks only that a non-empty SVG path comes out. | A real config is about 250-450 bytes: versions 10-14, multi-block interleaving, several alignment patterns, version information. | Scannability of every real QR code rests on untested code paths. | I checked `LEVEL_L_SPECS` and `ALIGNMENT_CENTERS` against the standard's tables: all 20 rows are correct. Interleaving, remainder bits and `versionBits` were not verified. |
| 14 | default | sure | `internal/render/nft_integration_linux_test.go:454-462` | Comment: the listen rules load "scoped to uplinks or to named segments". The assertion for the segment-scoped interface is `strings.Contains(out, "udp dport 51821 accept")`, which also matches an unscoped rule. | Regress `wireguardListeners` to emit the rule without `iifname`. | The test still passes; the port would be open on every interface. (The golden file does pin `iifname { "ens19" }`, so the unit level catches it.) | — |
| 15 | latent | sure | `internal/generation/realize.go:297-325` (`wireguardOwner`) | Comment says it extracts "the WireGuard device name (wg0..wg99)". It accepts any name starting with `wg` (`wgfoo.netdev`, `wg0x-anything.psk`). | A non-WireGuard `50-andaru-wg*.netdev` ever rendered (nothing renders one today). | Its device would be deleted and re-created on every `.netdev` change. | `store.go`'s `wireguardKey` regex is strict; this one is not. |
| 16 | latent | sure | `internal/render/model.go:304` | Comment: "the realizer gives such a file that group". The realizer never reads `Owner`; it derives group ownership from mode `0640` (`realize.go` `files()`), and `store.go` `modeFor` from the path. | A future file with `Owner` set and another mode, or mode `0640` without `Owner`. | `Owner` shown in the preview and what is placed can disagree silently. | `grep Owner` finds no reader outside `internal/render` and the golden printer. |

## 2. Inventory (statement, verdict per obligation, reason)

Obligations: O1 checked against code, O2 holds over whole range, O3 true of code outside the change, O4
delivered/disclosed, O5 statements agree, O6 verification reproducible. "ok" means all applicable obligations hold.

### PR body — Summary

| Statement | Verdict | Reason |
|---|---|---|
| Implements spec §1 and §5 | O4 partly | Delivered: collection, rendering, nft, APIs, UI. Spec asks `unmet()` change: not made, and not needed (generic `.network` check covers `wg*`). Spec "global ifname uniqueness across links/PPPoE/add-ons": candidate 10. |
| Additive `vpn.wireguard`, `wg_`/`wgp_`, `/api/v1/config/vpn/wireguard`, `vpn_wireguard_changes` | ok | `changes.go` collections and `idPrefixes`, `sqlite.go` DDL and `changeTable`, `config_api.go` route. |
| `/api/v1/config/changes` batch and `@localId` | ok | Schema adds create/replace/delete ops; `resolveReferences` resolves `zone`, `allowListenSegments`; routes resolve `target.id` (tested in `TestWireGuardReferences`). |
| Automatic X25519 public-key derivation (`crypto/ecdh`) | ok, O2 gap | `WireGuardPublicKey`, `checkWireGuardKeys(derive=true)`. Not derived on restore with unresolved key: candidate 12. |
| `core` scope `wireguard` secrets | ok | `secretKind`, kind enum already in both secret schemas. |
| Unresolved-secret apply blocking for enabled interfaces/peers only | ok | `unresolvedWireGuard` via `checkResolvedReferences`; `TestWireGuardUnresolvedApply` covers all five cases. |
| Global `ifname` uniqueness | O2 fails | Candidate 10. |
| Enabled `listenPort` uniqueness | ok | `validateWireGuard` `port:` key, enabled only. |
| Referential integrity with zones, segments, routes | ok, O6 weak | Zone/segment checks in `validateWireGuard`; route target in `routeTargets`. Test weakness: candidate 6. |
| Recovery/backup support | ok | `KeptDeclaration` block, `checkAllWireGuardKeys` on restore, `TestKeptRecoveryKeepsWireGuard`. |
| Renders `.netdev/.network/.key` and `-<peerId>.psk`, `0640 root:systemd-network`, redacted in preview | ok | `render/wireguard.go`, golden, `TestWireGuardKeysRedacted`. |
| Deduplicated `[Route]` for `routeAllowedIps` peers and static routes | ok | Sort + `Compact`; static match on `Destination=` of masked canonical strings on both sides. |
| Binds enabled ifname into its zone set; optional `udp dport` accept scoped to segments or `@uplinks` | ok, O2 gap | `nft.go` + `wireguardListeners`. Named segments with no usable link emit no rule (closed, fine). `@uplinks` range: candidate 11. |
| Atomic pre-rename `0640 root:systemd-network`, GID from `/run/systemd/netif`, `/etc/group`, `/usr/lib/group` | ok | `writeAtomicOwned` chowns the temp file before rename; `networkGroup` order and `Gid != 0` guard as stated. |
| Deletes modified `wg*` netdevs before reload on apply and rollback; untouched tunnels undisturbed | O1 ok, O6 fails | Called in `swapAndVerify`, `Rollback`, `Activate` restore, `Teardown`. Effect on real networkd unproven: candidate 4. |
| Lock-free `wg-status <outFile>`, strict `wg-status-*.json` | ok | Dispatched before the generation lock in `realizeCommand`; regex + `Lstat` + dir check in `writeWireGuardStatus`. It is still refused during a factory reset (exit 1), undisclosed but harmless. |
| `wireguard-tools` in Containerfile | ok | One-line diff. |
| `POST keypair` (`vpn.control`, `no-store`) | ok | `security.go`, header set on success path only (errors carry no key). |
| `POST .../config` (`vpn.control`, `text/plain`, `no-store`, durable audit on `includePsk`) | ok | Audit begun before the key is read; failure recorded on 409. Content: candidates 7, 8, 9. |
| `GET status` (`vpn.read`, joins dump with saved, `active` and `applied`) | ok | `statusView`. |
| UI: VPN → WireGuard screen, badges, generator, QR modal | ok | `Shell.tsx`, `WireGuardScreen.tsx`. |
| "client-only private key injection" | O2 fails | Candidate 2. |
| "pure zero-dependency ISO/IEC 18004 SVG QR ... strict CSP compatible" | ok, O6 weak | No imports, path-only SVG. Candidate 13. |
| WireGuard target selection in Routes | ok | `RoutesScreen.tsx:321-324`. |
| Screenshots skipped; verified via Vitest and build | not checked | Nothing was run. |

### PR body — review table

| Row | Verdict | Reason |
|---|---|---|
| `changedWireGuard` + tests | O6 weak | Candidate 4 (fake runner only). |
| Per-peer masked prefix dedup for enabled and disabled peers + test | ok | `wireguard.go:297-301`; `TestWireGuardReviewRegressions`. |
| `listenPort` uniqueness, rebase, `nextListenPort` in UI | ok | `rebaseValidation` branch; UI helper counts disabled interfaces too (conservative). |
| `wg-status` filename restriction + `Lstat` + test | ok | `TestWriteWireGuardStatus` covers sub-dir, other names, symlink. |
| Pre-rename chown, `st.Gid != 0` + tests | ok | `TestWireGuardKeysPlacedForNetworkd` counts two temp-file chowns; gid-0 branch only runs when the test dir has gid 0. |
| Strict endpoint validation, seen-set subnet dedup, trailing-token check + tests | O2 fails | Candidate 1. Dedup and `decodeBody` trailing check are as stated. |
| `rebaseValidation` `/ifname`, `/listenPort` | ok | Code and test present. |
| `active`/`applied` flags, OpenAPI, UI, `p.enabled` filter | ok | `wireguardStatus`, `openapi.json`, `WireGuardScreen.tsx:329,352`. |
| `delete(w, "peers")` when none enabled + test | ok | `history.go`; regression test present. |
| `prepareWireGuard` copies `before.PublicKey` only when key unchanged | ok | `keptPrivate` logic lines 88-105. |
| WireGuard registered in `segmentZone` before add-on zone checks | ok | `nft.go` hunk precedes the add-on loop. |
| Simplifications; "ISO 18004 bit-level QR decode test + real 401 test" | O6 weak | Candidate 13. |
| `RequiredForOnline=no` skipped, "Spike verified" | O6 fails | Golden confirms the line is absent; the spike has no artefact: candidate 5c. |
| Commit `55e98a5` cited throughout | not checkable | History was removed from the checkout. |

### PR body — Verification

All three lines: candidate 5. Counts "66/66 test files" matches `find web/src -name '*.test.ts*'`; "600 tests" not recounted.

### docs/dev/core-api.md

| Statement | Verdict | Reason |
|---|---|---|
| `ifname` `wg0`-`wg99`, unique among the interfaces; add-ons may not start with `wg`, `ipsec`, `ovpn` | ok | Schema pattern; `internal/addon/manifest.go:1094`. |
| `zone` required when enabled, must exist | ok | `wireguard.go:236-240`. |
| `listenPort` 1-65535; `allowListenPort` default true; segments else every uplink | ok, O2 gap | Schema, `canonicalizeWireGuard`; candidate 11. |
| `mtu` 1280-1500 default 1420; addresses required when enabled | ok | Schema, canonicalization, line 248. |
| Keys: derived on each write that sets or binds; client `publicKey` ignored | ok, nuance | Ignored only after schema validation: a malformed client `publicKey` is refused, not ignored. |
| Replace leaving `privateKeyRef` out or `{}` keeps it; peer `{}` keeps by id; left out removes | ok | `prepareWireGuard`; `TestWireGuardKeysAndSecrets`. |
| A secret no reference holds any more is deleted with the write | ok | `droppedKeys` on replace and delete, filtered by `heldSecrets`; tested for PSK drop, rotation, delete. A secret shared with another holder is kept. |
| Peers: id assigned; name/publicKey unique; never the interface's own | ok | Lines 270-286 and `checkWireGuardKeys` after derivation. |
| `allowedIps` stored masked, required when enabled, no prefix to two enabled peers | ok | Exact-prefix equality only (overlap allowed, as WireGuard itself allows). |
| `endpoint` `host:port` or `[IPv6]:port`; keepalive 0-65535 | ok / O2 | Candidate 1 for the accepted range. |
| References cannot be deleted, enabled or not | ok, O6 weak | Candidate 6. |
| Apply refused while enabled key unresolved | ok | As above. |
| Rendering paragraph (files, modes, zone set, `MANAGEMENT_REQUIRED`) | ok | Golden and `TestWireGuardFindings`. |
| Renaming, describing, or editing a disabled one needs no apply | ok, O2 gap | `realized()`; candidate 3 for the opposite error (a real change judged same). |
| Safe mode leaves the interfaces up | ok | Safe mode gates only add-on code (`addons.go`); nothing WireGuard reads `ReadSafeMode`. |
| Factory reset removes them | ok | `Teardown` keeps only the catch-all; `TestTeardownRemovesWireGuard`. |
| `online` = handshake within 180 seconds | ok | `generation.WireGuardOnline`, `<=`. A handshake timestamp in the future also counts as online. |
| Status from `wg show all dump` run by `andaru realize wg-status` | ok | `ReadWireGuardStatus`, `socket_linux.go` wiring. |
| keypair "saves nothing" | ok | No store call in `keypair`. |
| Config export: `PrivateKey = <PRIVATE_KEY>`, `includePsk` audited, 409 when none or unresolved | ok, O4 gaps | Candidates 7, 8, 9, 12. |
| Routes bullet: `segment` and `wireguard` targets exist so far | ok | `routeTargets` has exactly those two. |

### OpenAPI, man pages, help

| Statement | Verdict | Reason |
|---|---|---|
| Capabilities per route | ok | `security.go` matches `openapi.json`; `system_api_test.go` and the route table test pin them. |
| `replaceWireGuardInterface` description | ok | Same as docs. |
| Status "holds no secret" | ok | Dump fields 1 (private) and 2 (PSK) are never copied; test asserts `PRIV=` absent. |
| Export: "endpoint without a port gets the listen port" | ok, O4 gap | Candidate 9. |
| `wg-status F ... keys left out` (help, man) | ok | As above. Man page and `help.go` text agree. |
| ctl collections list and `objectIDPattern` | ok | `wg` added to both; `TestConfigWireGuard`. |

### Code comments

| Comment | Verdict | Reason |
|---|---|---|
| `wireguardInterface`: "never taken from a client" | O2 fails | Candidate 12. |
| `prepareWireGuard` doc | ok | Matches the code path by path. |
| `wireguardKey`: 32 bytes, one spelling | ok | Re-encode comparison; schema pattern agrees. |
| `validEndpointHost` / `validEndpoint` | O1 fails | Candidate 1. |
| `canonicalizeWireGuard`, `checkWireGuardKeys`, `checkAllWireGuardKeys`, `unresolvedWireGuard`, `realizedWireGuardSecrets` | ok | Read against bodies. |
| `acmeSecrets`: "dropped with its object, and a replace drops those it no longer holds" | ok | `changes.go:585-600`, `845-849`. |
| `checkResolvedReferences` updated comment | ok | — |
| `realized()` WireGuard comment | O2 fails | Candidate 3. |
| `KeptDeclaration` WireGuard comment | ok | Reference rewritten, `unresolved` when not in `doc.Secrets`, kind `wireguard`. |
| `routeTargets` comment | ok | — |
| `render/wireguard.go` comments (`wireguards`, `taken`, `secretFile`, `wireguardListeners`) | ok | — |
| `model.go` `Owner` | O3 fails | Candidate 16. |
| `networkGroup` | ok | — |
| `wireguardOwner` | O1 fails | Candidate 15. |
| `changedWireGuard` ("networkctl reload does not remove deleted peers or update modified keys") | not verified | External behaviour, from memory: candidate 4. |
| `settle`, `modeFor`, `writeAtomicOwned` | ok | — |
| `realize.go` "Outside the generations lock" | ok | Returns before the lock is taken. |
| `WireGuardOnline`, `ParseWireGuardDump` field list | ok | Matches `wg show all dump` layout (5 and 9 fields; relies on memory of the tool's format). |
| `newWireGuardKey`: clamped as `wg genkey` | ok | Same three bit operations. |
| `formatClientEndpoint`, `peerConfig`, `statusView`, `runtime` | ok | Behaviour matches; disclosure gaps in candidates 7-9. |
| `qr.ts` header (Byte mode, level L, versions 1-20) | ok | Tables checked against the standard. |
| UI comment line 168 | O1 fails | Candidate 2. |

### Test names and descriptions

| Test | Verdict | Reason |
|---|---|---|
| `TestWireGuardCanonicalForm`, `TestWireGuardValidation` | not read in full | Lines 68-160 skimmed only. |
| `TestWireGuardKeysAndSecrets` | ok | Asserts derivation, ignored client key, keep/drop, secret removal, refusal paths. |
| `TestWireGuardReferences` | O6 weak | Candidate 6. |
| `TestWireGuardUnresolvedApply`, `TestWireGuardSameRealization`, `TestKeptRecoveryKeepsWireGuard`, `TestWireGuardReviewRegressions` | ok | Assertions match names; no swapped-secret case (candidate 3). |
| `TestWireGuardRoutes` (engine, integration) | ok | Comment's five claims each have an assertion; needs root (fails, not skips, without it). |
| `TestWireGuardKeypair`, `TestFormatClientEndpoint` | not read | — |
| `TestParseWireGuardDump`, `TestWriteWireGuardStatus` | ok | — |
| `TestWireGuardKeysPlacedForNetworkd`, `TestWireGuardGroupFromNetworkdRuntime`, `TestTeardownRemovesWireGuard`, `TestWireGuardKeyPaths` | ok at fake level | Candidate 4. |
| `TestWireGuardKeysRedacted`, `TestWireGuardFindings`, `TestWireGuardListenWithoutUplinks` | ok | — |
| `TestWireGuardFilterLoads` | O1 weak | Candidate 14. |
| `TestNetworkdAcceptsRenderedFiles` change | ok | Now feeds real keys and requires `wgN: Created.`; not in the listed verification (candidate 5). |
| `qr.test.ts` | O6 weak | Candidate 13. |
| `WireGuardScreen.test.tsx`, `RoutesScreen.test.tsx`, `App.test.tsx` | names read only | Bodies not checked against names. |

## 3. Outside my lens

- Every status `GET`/`HEAD` starts a transient systemd unit (`systemd-run --wait`) and a root `wg` process; a polling UI multiplies that. No mechanism of failure identified.
- A peer `allowedIps` of `0.0.0.0/0` with default `routeAllowedIps` renders `[Route] Destination=0.0.0.0/0` on the tunnel with no metric or policy routing; I could not say what the host's routing ends up as.

## 4. Not checked

- Nothing was executed: no Go tests, no Vitest, no build. "all packages pass", "600/600", "0 lint warnings", "clean build" are unverified.
- Real `systemd-networkd` behaviour for `networkctl delete` + `reload` (candidate 4) and whether the image's systemd reloads `.netdev` files by itself.
- QR encoder beyond its tables: interleaving, remainder bits, format and version bit computation, mask penalty.
- `TestWireGuardCanonicalForm`, `TestWireGuardValidation`, `TestWireGuardKeypair`, `TestFormatClientEndpoint` bodies; the three web test bodies; `web/src/api.ts` and `types.ts` against OpenAPI.
- `rebaseValidation` WireGuard branch beyond the two tested paths; `owner()` path mapping for nested peer paths.
- The truncated part of the `openapi.json` lines for the config collection (response codes 412/428/422).
- Whether `seededState` objects in candidate 6 are referenced elsewhere (inferred, not run).
- The pre-walk subagent's items 16-18 and 31 (error-path headers, capability table, TypeScript types) were only partly covered above.
