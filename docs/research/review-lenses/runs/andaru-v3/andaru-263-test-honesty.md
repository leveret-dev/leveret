# andaru#263 — lens: test honesty (discovery stage)

Method: read the whole diff and the code around it, then mutated a private copy (deleted after use) and ran the
related tests. "Mutation survived" below means the named tests stayed green with the behaviour broken. Go mutations
were run as root on Linux: unit tests of `internal/config`, `internal/generation`, `internal/render`,
`internal/engine`, plus `-tags=integration ./internal/engine -run 'TestWireGuard|TestFormatClientEndpoint|TestStatusRoutes|TestConfigurationHTTPContract|TestOpenAPI|TestContract'`.
Web findings come from reading only (no vitest run).

## 1. Candidates

| # | Impact | Reach | Sure | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | High | default | sure (mutation survived) | `internal/config/history.go:726`; no test | Nothing tests that a saved WireGuard interface's keys reach the realization input. |
| C2 | High | default | likely (read) | `web/src/screens/WireGuardScreen.tsx:113` (`peerToWrite`), `WireGuardScreen.test.tsx:222-223` | The add-peer test never checks the PUT body, so dropping `presharedKeyRef: {}` for the other peers goes unseen. |
| C3 | Medium | default | sure (mutation survived) | `internal/generation/realize.go:330-388`; `wireguard_test.go:120-150` | Only a `.key` change is tested for "delete before reload"; `.netdev` and `.psk` changes are not. |
| C4 | Medium | default | sure (mutation survived) | `internal/config/wireguard_test.go:276-290` | `TestWireGuardReferences` zone and segment cases pass with the WireGuard reference checks removed. |
| C5 | Medium | default | sure (mutation survived) | `internal/engine/wireguard_api.go:347-364`; `wireguard_integration_linux_test.go:259-262` | `active`, `applied`, the disabled-peer filter and the live key/port override are never asserted. |
| C6 | Medium | hostile | sure (mutation survived) | `internal/engine/wireguard_api.go:207-220` | The export's `dns` and `endpoint` request validation has no test at the HTTP level. |
| C7 | Medium | supported | sure (mutation survived) | `internal/engine/wireguard_api.go:253-274` | Audit fail-closed (`AUDIT_UNAVAILABLE`) and the failure audit record are untested; only the success event is. |
| C8 | Medium | default | likely (unit + listed integration tests survived) | `internal/engine/security.go:113` | Changing the PSK-export route's capability from `vpn.control` to `vpn.read` turns no test red. |
| C9 | Medium | default | likely (read) | `web/src/qr.test.ts:33-60`, `75-145` | The decode round-trip covers version 1 only; real configs need versions 10–14, where nothing checks the payload. |
| C10 | Medium | default | likely (read) | `web/src/screens/RoutesScreen.tsx` (+109), `RoutesScreen.test.tsx` (+3) | The WireGuard route target has no test; the tests only add an empty mock list. |
| C11 | Medium | supported | sure (mutation survived) | `internal/config/restore_linux.go:328`, `wireguard.go:381,402` | The restore-time key check (`checkAllWireGuardKeys`, `derive=false`) is untested. |
| C12 | Medium | supported | sure (mutation survived) | `internal/config/changes.go:658`, `1294` | "A WireGuard key must be set or exist" and `heldUnresolved` for WireGuard are untested. |
| C13 | Medium | default | sure (mutation survived) | `internal/engine/wireguard_api.go:116-117` | Skipping `rand.Read` for the PSK (all-zero PSK) passes `TestWireGuardKeypair`. |
| C14 | Low | supported | sure (mutation survived) | `internal/generation/realize.go:772-781`, `ownership.go:221` | `changedWireGuard` on Activate's restore path and in Teardown is unpinned. |
| C15 | Low | supported | sure (mutation survived) | `internal/generation/realize.go:216` | `networkGroup` returning 0 with no error when the group is unknown passes all tests. |
| C16 | Low | supported | suspicion | `internal/generation/wireguard_test.go:184-203` | The `st.Gid != 0` guard is tested only when the test runs with gid 0. |
| C17 | Low | default | sure (mutation survived) | `internal/config/wireguard.go:88-105`; `wireguard_test.go:215-218` | The "stale PublicKey on rotation" fix (`keptPrivate`) and `delete(value,"publicKey")` are unpinned. |
| C18 | Low | supported | sure (mutation survived) | `internal/render/wireguard.go:118,136,149,158` | Four render branches are unpinned: route dedup, `Unresolved`, nil `allowListenPort`, unusable listen segment. |
| C19 | Low | default | sure (mutation survived) | `internal/engine/wireguard_api.go:238,277-287,296` | `WIREGUARD_KEY_UNRESOLVED`, AllowedIPs subnet dedup and `Content-Disposition` are unasserted. |
| C20 | Low | default | sure (mutation survived) | `internal/config/wireguard.go:257,365`; `history.go:611` | Unpinned: duplicate address, the changed-secret key check, PSK presence in `SameRealization`. |
| C21 | Low | default | likely (read) | `cmd/andaru/realize.go:94,134,154,169`; `wgstatus.go:22,45,56` | `realize wg-status` dispatch and its "lock-free" property have no test. |
| C22 | Low | default | likely (read) | `web/src/screens/WireGuardScreen.tsx` | Most screen behaviour is untested (list in the inventory). |
| C23 | Low | default | sure (mutation survived) | `internal/generation/wgstatus.go:13`; `wgstatus_test.go:13-18` | The 180 s online window is unpinned: 900 s passes. |
| C24 | Nit | default | sure (read) | `internal/render/wireguard_test.go:30`; `internal/engine/wireguard_api.go:101-102` | A `wgp_00000003` clause that cannot fail; key clamping unasserted. |

### Detail

**C1 — keys never checked end to end.** Scenario: remove `realizedWireGuardSecrets(...)` from
`realizationInput`. Every apply of an enabled interface then renders `SECRET_UNAVAILABLE` (or, worse, an empty key
file if the finding were also lost), and the whole `internal/config` unit suite stays green.
`TestWireGuardUnresolvedApply` calls the helper directly; no test goes store → realization input → render. The
engine integration test saves and exports but never previews or applies. Not run: `-tags=integration ./internal/config`
(could settle whether an integration test covers it; none mentions WireGuard by name).

**C2 — PSK of other peers on add/edit/delete peer.** The API drops a peer's pre-shared key when
`presharedKeyRef` is left out of a replace (`prepareWireGuard`). The screen rewrites the whole interface for every
peer change and relies on `peerToWrite` sending `presharedKeyRef: {}`. The test fixture's existing peer has a PSK,
yet the test asserts only `updatedPeerBody` truthy and "does not contain the client private key". Break
`peerToWrite` (or `interfaceToWrite`'s `privateKeyRef: {}`, or the new peer's `publicKey`/`allowedIps`/PSK write)
and the test passes; in production every other peer silently loses its PSK and its tunnel after apply. Settle: run
vitest with the `presharedKeyRef` line removed.

**C3 — peer revocation not tested.** The PR states that changed devices are deleted before reload "so peer
revocations, key rotations, and port/MTU updates take effect". Mutations that survived: ignore `.netdev` content
differences; remove the `len(cur) != len(want)` branch (an added `.psk`); make `wireguardOwner` reject `.psk`
(a changed or removed PSK). The test changes only `50-andaru-wg0.key`. A revoked peer staying live in the kernel
is the failure this code exists to prevent.

**C4 — vacuous reference test.** With `Unknown zone.` or `Expected a segment of this configuration.` disabled,
`TestWireGuardReferences` still passes: the seeded LAN zone and WAN segment are referenced by other objects, and the
test checks only the fault code `VALIDATION_FAILED`, not the path. The same holds for "Disabled, it is still
referenced". Only the `interface` case (route target) can fail for the stated reason. The validation itself is
pinned elsewhere (`TestWireGuardValidation` unknown zone/segment), so the gap is the delete-while-referenced
scenario the test names.

**C5 — status flags.** The PR table says `statusView` gained `active`/`applied` to fix "Not applied" vs "Idle".
Removing `Applied: true`, removing `item.Active = true`, listing disabled saved peers as offline, and dropping the
live public-key/port override each survive. The web test mocks the status, so nothing ties the engine to the UI.

**C6 — export request validation.** `dns` entries are written verbatim into a wg-quick file (`DNS = ...`), where a
newline would add lines such as `PostUp`. The address check is the only guard and removing it survives; so does
removing the up-front endpoint check (`formatClientEndpoint` itself is unit tested). The `> 8` limit is untested too.

**C7 — durable audit.** The body says "durable `vpn.wireguard.psk_exported` audit on `includePsk: true`", and the
code comment "an export audit storage cannot record does not happen". Skipping the `AUDIT_UNAVAILABLE` return and
dropping `finish(audit.ResultFailure)` both survive. The missing-actor 403 is untested as well.

**C8 — capability.** `TestStatusRoutesNeedStatusRead` pins only the status route. Settle: run the full
`-tags=integration ./internal/engine` suite with the mutation (I ran the subset named above).

**C9 — QR.** For version 1 the test decodes format bits and data. For the realistic config it checks size, one
alignment centre and the first SVG path element. Unchecked for every real config: Reed-Solomon codewords (never
checked at any version), block interleaving (version 10–14 Level L has 4 blocks), version information (≥ 7),
alignment placement, and the 16-bit length field (≥ 10). A defect there gives an unscannable code with green tests.
The screen test asserts only that an `img` exists, not that it encodes the key-injected text. Settle: decode a
version-10+ matrix in the test, or compare against a known-good matrix.

**C10 — routes screen.** Unasserted: the kind selector, `target: {kind: 'wireguard', id}`, gateway omitted and
hidden for point-to-point targets, the `name (ifname)` label, the default kind when there are no segments.

**C11 — restore check.** Removing `checkAllWireGuardKeys` from `prepareRestoration` survives the full config unit
suite, so "The public key is not the private key's." has no test.

**C12 — binding rules.** Binding `privateKeyRef` to a secret name that does not exist is refused only by the
removed-and-surviving guard. The companion `heldUnresolved` branch lets a restore-left unresolved interface be
edited (the UI always sends `privateKeyRef: {}`); break it and every edit of such an interface fails, with no test.

**C13 — PSK randomness.** The test checks `len == 44` only. An all-zero PSK is what WireGuard treats as no PSK.

**C16.** As non-root (a developer's `go test ./...`), the temp directory has the user's gid, the `else` branch runs
and the guard is not exercised; the chown-to-997 branch needs euid 0. Under root (as here) the guard is pinned.
Settle: check which user CI's plain `go test ./...` job uses.

**C17.** With "always copy `before.PublicKey`" the rotation assertion still passes, because `checkWireGuardKeys`
derives the key for every written interface. The test passes for a different reason than the fix it is listed
under. `delete(value, "publicKey")` removed also survives ("a client's publicKey is ignored" is carried by the same
derivation).

**C24.** The disabled peer in the render fixture has no PSK, so its ID can never appear in the golden; the
`10.60.0.0/16` clause carries the assertion. X25519 clamps internally, so removing the clamp lines changes nothing a
test sees.

## 2. Inventory

Verdict key: P = pinned (a test fails when broken), U = unpinned, V = vacuous or passes for another reason.

### Purpose-level properties

| Property | Test | Verdict |
|---|---|---|
| Keys never in API answers | engine `call` leak check, `viewObject` assertions, `TestParseWireGuardDump` | P |
| Keys redacted in preview, real only in `Real()` | `TestWireGuardKeysRedacted`, golden | P |
| Key files `0640 root:systemd-network`, owned before rename | `TestWireGuardKeysPlacedForNetworkd` (counts `.tmp-` chowns `0:998`) | P |
| Saved keys reach rendered files | none | U (C1) |
| Changed tunnels recreated, untouched ones kept | key change P; netdev/psk change U (C3); untouched wg1 P | partial |
| Unresolved secret blocks apply for enabled only | `TestWireGuardUnresolvedApply` | P |
| PSK export audited durably | success event P; fail-closed U (C7) | partial |
| `wg-status` lock-free | none | U (C21) |
| QR scannable for a client config | version 1 decode only | U (C9) |
| Client private key never sent | `not.toContain('CLIENT_PRIV_KEY_SECRET')` on the PUT; export body `toEqual` | P |

### `internal/config`

| Behaviour | Test | Verdict |
|---|---|---|
| Schema: ifname pattern, port range, mtu min, keepalive max, peer id, key pattern, unknown field | `TestWireGuardValidation` | P (mtu max 1501, `maxItems` U, nit) |
| Zone unknown / missing when enabled / firewall zone | same | P |
| Listen segment unknown / duplicate | same | P |
| No address when enabled; bad; multicast | same | P |
| Duplicate address (different spelling) | none | U (C20) |
| Interface duplicate id, control chars in name | none | U (low) |
| Duplicate name, ifname; enabled listen-port clash; disabled may share | `TestWireGuardValidation`, `ReviewRegressions` | P |
| Peer duplicate id/name/key, own key | same | P |
| Peer allowed IPs: none when enabled, bad, masked dup in peer, dup across enabled peers, disabled may hold | same | P |
| Endpoint forms | same + `validEndpoint` list | P |
| Canonical form: MTU, allowListenPort, routeAllowedIps defaults, address spelling, masked IPs, peer order, empty `vpn` dropped | `TestWireGuardCanonicalForm` | P (`allowListenSegments` sort, interface sort U, nit) |
| Create needs a key | `KeysAndSecrets` | P |
| Replace keeps key when left out or `{}` | same | P |
| Client `publicKey` ignored / stale key not copied on rotation | same | V (C17) |
| Peer gets an ID; PSK `{}` kept by peer ID; PSK left out dropped with its secret | same | P |
| Rotation derives new key and drops old secret; delete drops key | same | P |
| Bad key material refused at its path (not base64, zero, short psk, own key, other kind) | same | P |
| Key must be set or exist; held-unresolved edit | none | U (C12) |
| Key check when only the secret changed | none | U (C20) |
| Restore key check | none | U (C11) |
| Route target `wireguard` with label; delete of routed interface refused | `TestWireGuardReferences` (`interface`), engine integration | P |
| Delete of zone / segment an interface uses | `TestWireGuardReferences` | V (C4) |
| `realizedWireGuardSecrets` skips disabled peer | `UnresolvedApply` | P (disabled interface, unresolved skip U) |
| Call of it in `realizationInput` | none | U (C1) |
| `SameRealization` cases | `TestWireGuardSameRealization`, `ReviewRegressions` | P (PSK presence U, C20) |
| Kept recovery: held key plain, missing PSK unresolved, kind `wireguard` | `TestKeptRecoveryKeepsWireGuard` | P |
| `rebaseValidation` `/ifname`, `/listenPort` | `ReviewRegressions` | P |
| SQLite table, `changeTable`, snapshot/collection schema | engine integration (root only) | P there, unexamined in unit runs |

### `internal/render`

| Behaviour | Test | Verdict |
|---|---|---|
| netdev/network/key/psk content, modes, owner, sources | golden `wireguard` | P |
| Disabled interface / peer / route not rendered | golden + `KeysRedacted` | P (one clause vacuous, C24) |
| `routeAllowedIps: false` adds no route; static route wins over peer prefix | golden | P |
| Duplicate routed prefix compacted | none (validation forbids the input) | U (C18) |
| Missing secret → `SECRET_UNAVAILABLE`, not realizable | `TestWireGuardFindings` | P |
| `Unresolved` ref with a value present | none | U (C18) |
| Name collision; own interface no collision; not in zone set | `TestWireGuardFindings` | P |
| `MANAGEMENT_REQUIRED` for WireGuard without management | same (rules empty, NAT cleared, so the WireGuard branch carries it) | P |
| Zone set membership; listen rule on uplinks, on segments, closed | golden, `TestWireGuardFilterLoads` | P |
| `allowListenPort` absent means open | none (fixture always explicit) | U (C18) |
| Listen segment on unusable link | none | U (C18) |
| `/vpn` in nft sources | golden | P |
| networkd accepts files and creates devices | `TestNetworkdAcceptsRenderedFiles` (integration) | P there, not run by me |

### `internal/generation`, `cmd/andaru`

| Behaviour | Test | Verdict |
|---|---|---|
| Allowed key/psk paths and mode `0640` | `TestWireGuardKeyPaths` | P |
| `0640` → uid 0, network gid, chown before rename | `KeysPlacedForNetworkd` | P |
| Group lookup: netif dir, `/etc/group` over `/usr/lib/group` | `GroupFromNetworkdRuntime` | P; gid-0 guard environment-dependent (C16); unknown group U (C15) |
| Changed device deleted before reload; untouched kept; rollback recreates | key change only | partial (C3) |
| Activate restore path, Teardown | none | U (C14) |
| `networkctl delete` failure only warns | none | U |
| Teardown removes files and device | `TestTeardownRemovesWireGuard` (carried by pre-existing "only in from" logic) | P |
| Dump parsing, secrets left out, bad lines refused | `TestParseWireGuardDump` | P (online window U, C23) |
| `writeWireGuardStatus`: inside state dir, filename pattern, symlink refused, mode | `TestWriteWireGuardStatus` | P (relative/unclean path, `wg` failure, ancestors check U) |
| `realize wg-status` arity, path check, outside the lock, reset-in-progress exit 1, root check | none | U (C21) |
| ctl `vpn/wireguard` list/create/get, `validChanged` | `TestConfigWireGuard` | P |

### `internal/engine`

| Behaviour | Test | Verdict |
|---|---|---|
| Keypair: matching pair, `no-store`, PSK only when asked, 405, unknown field, trailing data | `TestWireGuardKeypair` | P (PSK random U C13, clamp nit) |
| `formatClientEndpoint` | `TestFormatClientEndpoint` | P |
| Config routes: create 201 + Location, list, 428, delete refused, public key derived | integration | P |
| Export body, content type, `no-store`, PSK only with `includePsk`, 409 without PSK, 404s | integration | P |
| Export request validation, key unresolved 409, dedup, disposition | none | U (C6, C19) |
| Audit success event | integration | P; failure paths U (C7) |
| Status: named/unknown/offline peers, online, handshake, rx, temp file removed, 503 | integration | P |
| Status `active`, `applied`, disabled-peer filter, live override | none | U (C5) |
| Capabilities | status route P; control routes U (C8) | partial |
| OpenAPI path list | `TestConfigurationHTTPContract` | P |

### `web/`

| Behaviour | Test | Verdict |
|---|---|---|
| Lists interfaces, live peer badge, online count, transfer | screen test 1 | P (denominator with a disabled peer U) |
| Create with generated key, next `wgN`, next port | same | P |
| Add peer: client key stays in browser | same | P |
| Add peer: PUT body content, other peers' PSK kept | none | U (C2) |
| Export: request body, key injected into shown text, QR present | same | P (QR content U) |
| Delete interface with `If-Match` | same | P |
| Read-only hides actions; "Key unresolved"; "Not applied"; 401 → session lost | screen test 2 | P |
| "Idle" state; disabled peer/interface status; status error alert; unmanaged-interface list | none | U (C22) |
| Edit interface (peers and key kept), edit peer (PSK keep/set/clear), delete peer | none | U (C22) |
| Client-side form validation, field-error mapping, 404/412 reload | none | U (C22) |
| Download, copy, DNS field, unresolved-PSK checkbox, too-long QR fallback | none | U (C22) |
| Nav branch "VPN → WireGuard" | `App.test.tsx` | P |
| Routes screen WireGuard target | none | U (C10) |
| QR: version 1 structure and payload | `qr.test.ts` | P; versions ≥ 2 payload, ECC U (C9) |

## 3. Outside my lens

- `internal/render/wireguard.go:134-142`: a key file is still rendered (content `"\n"`) when its secret is missing; relies on the finding to stop the apply.
- `internal/generation/realize.go:391-394`: a failed `networkctl delete` is only logged, so a changed tunnel may keep stale peers while the apply reports success.
- `internal/generation/ownership.go:221`: `changedWireGuard(set, keep)` can never return a name (`keep` holds no WireGuard file); dead call.
- `internal/config/wireguard.go:103`: the `keptPrivate` copy looks unobservable, since `checkWireGuardKeys` derives the key for every written, resolved interface.
- `web/src/screens/WireGuardScreen.tsx:82-88`: `nextListenPort` falls back to 51820 and `nextIfname` to `wg0` when all are taken.
- `internal/config/wireguard_test.go:232-234`: sub-tests share and mutate state through `run`; the comment admits a refused batch may write in-memory secrets (test-soundness).
- `internal/generation/wireguard_test.go:184-203`: assertions depend on the gid and euid of the test process (test-soundness).

## 4. Not checked

- Web tests were not run or mutated; C2, C9, C10, C22 rest on reading.
- `-tags=integration` suites other than the engine subset named at the top (config, generation, render, cmd) were not run; C1, C8 and C11 could be covered there.
- `internal/config/schema.json` and `internal/engine/openapi.json` were read for shape only, not checked field by field against tests.
- `docs/`, man pages, `image/Containerfile` (`wireguard-tools` install has no test and none is practical).
- `web/src/types.ts`, `web/src/qr.ts` internals (mask choice, penalty score) beyond what the tests touch.
