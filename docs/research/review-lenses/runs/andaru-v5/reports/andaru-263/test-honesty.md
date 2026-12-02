# andaru#263 — lens `test-honesty` (discovery stage)

Method: read the PR body and the whole diff for Go (`internal/config`, `internal/render`, `internal/generation`,
`internal/engine`, `cmd/andaru`), CI (`.github/workflows/ci.yml`, `scripts/ci/root-tests.sh`), and the web tests
(`WireGuardScreen.test.tsx`, `api.ts`, `RoutesScreen` diff by grep). Nothing was run; every verdict is by reading.
The pre-walk subagent ran and its list was used (items 1, 3, 4 of it are C13, C4, C14 here).

## 1. Candidates

| # | Reach | Confidence | Where | What is unpinned | Scenario | Consequence | Reasoning / what settles it |
|---|---|---|---|---|---|---|---|
| C1 | default | likely | `internal/generation/realize.go:330-388` (`changedWireGuard`); test `internal/generation/wireguard_test.go` `TestWireGuardKeysPlacedForNetworkd` | Only a `.key` content change is tested. A `.netdev`-only change (peer removed, port, MTU), a `.psk` content change, and a `.psk` added or removed (the `len(cur) != len(want)` branch) have no test. | Break `changedWireGuard` so it compares only `.key` files, or drop the length check. | Peer revocation, the stated purpose of this code ("peer revocations ... take effect immediately"), stops working: a removed peer stays loaded in the kernel after apply. No test goes red. | The test rotates `50-andaru-wg0.key` only. Settle: mutate to compare `.key` only and run the package. |
| C2 | supported | sure | `internal/engine/wireguard_api.go:207` and `:242`; tests `wireguard_api_test.go` `TestFormatClientEndpoint`, `wireguard_integration_linux_test.go:203-212` | The export uses `iface.ListenPort` as the default port. Every test uses port 51820, the same value as the literal on line 207. | Replace `iface.ListenPort` on line 242 with `51820`. | A client config exported for an interface on any other port carries `Endpoint = host:51820`; the client never connects. All tests pass. | Integration fixture has `listenPort: 51820`; unit test passes 51820. |
| C3 | hostile / supported | likely | `internal/engine/wireguard_api.go:252-274` | The audit gate of the PSK export: `AUDIT_UNAVAILABLE` (503, no key), the 403 without a verified actor, and the failure record (`finish(audit.ResultFailure)`). | Ignore the `beginAudit` error and continue; or drop the actor check. | A pre-shared key leaves the appliance with no durable audit record, against the PR's "durable audit" claim. | The integration test asserts one success record only (`exported != 1`); the `phone` case asserts 409 but not the failure record. |
| C4 | hostile | suspicion | `internal/engine/security.go:104-113` | `vpn.control` on `POST /vpn/wireguard/keypair` and on the peer config export. `VPNControl` appears in no test. | Change both the route table and `openapi.json` to `vpn.read`. | A read-only role exports peers' pre-shared keys. | `validateRouteCapabilities` only checks that table and OpenAPI agree; `TestStatusRoutesNeedStatusRead` pins the status route alone; `TestWireGuardRoutes` uses a root request. Settle: read `validateRouteCapabilities` and look for a generic per-route enforcement test. |
| C5 | default | likely | `internal/engine/wireguard_api.go:339-366` (`statusView`); test `wireguard_integration_linux_test.go:246-262` | `active`, `applied`, the live `publicKey`/`listenPort` override, and the `p.Enabled` filter for saved peers not running. | Set `Applied: true` on the saved-not-running row, never set `Active`, or list disabled peers. | The UI shows "Idle" for a peer that was never applied, or "Not applied" wrongly; disabled peers appear as offline peers. The PR table lists this as a fixed finding. | The test checks `ID`, `Online`, `LatestHandshakeAt`, `RxBytes` only; no disabled peer in the fixture. The UI tests feed mocked flags. |
| C6 | default | likely | `internal/engine/wireguard_api.go:115-125`; test `wireguard_api_test.go:37` | The generated PSK is random. The test asserts length 44 only. | Remove `rand.Read(psk[:])`. | Every generated pre-shared key is 32 zero bytes (`AAAA…=`), accepted everywhere, giving no protection. Test passes. | `len(got["presharedKey"]) != 44` holds for the zero key. |
| C7 | default | likely | `web/src/screens/WireGuardScreen.tsx:117` and `:144`; test `WireGuardScreen.test.tsx:222-223` | When the UI rewrites an interface to add or edit a peer, every other peer is sent with `presharedKeyRef: {}` and the interface with `privateKeyRef: {}` (keep). | Delete line 117. | Adding one peer silently drops every other peer's pre-shared key (the engine deletes a left-out reference and its secret); those tunnels stop handshaking. | The test asserts `updatedPeerBody` is truthy and lacks the client private key; nothing about the body's shape. |
| C8 | supported | likely | `internal/config/wireguard.go:88-105` (`prepareWireGuard`, `keptPrivate`) | The stored `publicKey` is copied only when the private key reference is unchanged. | Always copy `before.PublicKey`, or never copy it. | After a restore that left the private key unresolved, an edit loses the public key, or a re-bind keeps a stale one; exports then carry the wrong server key. | In every test the key is resolved and the object is written, so `checkWireGuardKeys(derive=true)` overwrites `publicKey` whatever was copied. The PR table calls this a fixed finding; no test fails either way. |
| C9 | supported | likely | `internal/config/wireguard.go:358-408`; `restore_linux.go:328` | (a) `derive=false`: "The public key is not the private key's." on restore; (b) the `changed["core\x00"+secret]` branch: a key secret changed without writing its interface re-derives `publicKey`. | (a) Remove the mismatch case. (b) Remove the `changed` test. | (a) A restored backup with a mismatched key pair is accepted. (b) The shown and exported public key goes stale after the secret is changed; clients cannot handshake. | `TestKeptRecoveryKeepsWireGuard` uses a matching pair only. No test changes a WireGuard secret outside an interface write. |
| C10 | default | likely | `internal/config/wireguard.go:438-454` (`realizedWireGuardSecrets`); test `wireguard_test.go:319-323` | Only "a disabled peer's PSK is left out" is asserted. Inclusion of an enabled peer's PSK, exclusion of a disabled interface, and the unresolved skip are not. | Drop the peer loop. | The realization input lacks the PSK: render reports `SECRET_UNAVAILABLE` and apply fails for every interface with a PSK, or a PSK change is not seen as a new realization. | The test calls it with `peerEnabled=false` only. `TestWireGuardSameRealization` changes `K`, never `P`. |
| C11 | supported | suspicion | `internal/render/wireguard.go:156-165` | Named listen segments that are all unusable give no rule (fail closed). | Fall back to `@uplinks` when `names` is empty. | The listen port opens on the WAN although the operator limited it to a segment. | The golden has one usable segment; no fixture has an unusable or unknown one. |
| C12 | default | likely | `cmd/andaru/realize.go:94,134,154,169-171` | `wg-status` runs outside the generations lock ("must answer while an apply waits"), its argument check, and its exit code during a factory reset. | Move the `wg-status` case below the lock. | The status page hangs or fails for the whole length of an apply. | `TestWriteWireGuardStatus` calls `writeWireGuardStatus` directly; nothing goes through `realizeCommand`. |
| C13 | default | likely | `internal/generation/wgstatus.go:13,86` | The 180-second online threshold and `<=`. | Change it to any value between 100 s and 1000 s. | Peers shown online or gone at the wrong time; the OpenAPI text promises 180 seconds. | Test handshakes are 100 s and 1000 s old. |
| C14 | default | sure (CI filter), suspicion (coverage) | `scripts/ci/root-tests.sh` (unchanged), `internal/render/nft_integration_linux_test.go:454-462`, `tools_integration_linux_test.go:138-204` | CI runs `render.test` with a `-test.run` list that matches neither `TestWireGuardFilterLoads` nor `TestNetworkdAcceptsRenderedFiles`. No CI job installs `wireguard-tools`; `wg show all dump` is parsed only from hand-written text. | Render a `.netdev` networkd rejects, or a key file networkd cannot read. | The two new tests never run in CI; a regression in what networkd or `wg` accepts ships green. | The filter is a substring alternation; "WireGuardFilterLoads" contains none of its terms. `NftScriptIsValid` may still check the wireguard golden's nft script; not verified. |
| C15 | default | likely | `web/src/screens/RoutesScreen.tsx` (WireGuard target); `RoutesScreen.test.tsx` | The test change only adds an empty `/config/vpn/wireguard` mock. No test selects or saves a WireGuard target, or shows one in the table. | Send `kind: 'segment'` for a WireGuard target, or keep the gateway field. | A route "through WireGuard" is saved against the wrong target or refused by the engine. | Three added lines, all `items: []`. |
| C16 | supported | suspicion | `internal/config/changes.go:658-660` | "A WireGuard key must be set or exist." for a reference to a secret that does not exist. | Remove the branch. | An interface is saved with a silently unresolved key; it fails only at apply. | The `other kind` row names an existing secret (`WAN_PASSWORD`); no row names a missing one. |

Closing row — gaps with no named defect, one line each:
- `validateWireGuard`: duplicate address ("Duplicate address."), 4-in-6 or zoned address, duplicate interface ID, control characters in names: no test row.
- `validEndpoint`: host longer than 253, label longer than 63, empty label, leading hyphen: no row. Line 182 (space/control check) is redundant with the label check, so it cannot be pinned.
- `canonicalizeWireGuard`: `allowListenSegments` sort not asserted.
- `prepareWireGuard`: `presharedKeyRef: {}` on a peer with no stored key is dropped; not asserted.
- `peerConfig`: `/dns` limits (more than 8, bad address), 422 on a bad endpoint at HTTP level, 409 `WIREGUARD_KEY_UNRESOLVED`, `Content-Disposition`: not asserted.
- `ParseWireGuardDump`: a peer line naming another interface than the preceding header: not tested.
- `networkGroup`: the "group is unknown" error and an unparsable GID: not tested.
- `render/wireguard.go:118` `slices.Compact(routed)`: validation forbids the duplicate, so it cannot be pinned.
- `TestWireGuardFilterLoads` asserts the substring `udp dport 51821 accept`, which an uplinks-scoped rule also satisfies; scope is pinned by the golden only.
- `wireguard_integration_linux_test.go:65`: the leak check covers `wgTestKey(1)` and `(2)`, not the second interface's key `wgTestKey(3)`.

## 2. Inventory and verdicts

Obligations: O1 breaking turns a test red; O2 purpose asserted; O3 assertion can fail; O4 passes for the reason named.

| Behaviour | Test | Verdict |
|---|---|---|
| Schema, ID prefixes, collection wiring, change table | `TestWireGuardKeysAndSecrets`, `TestWireGuardRoutes`, `TestConfigWireGuard`, HTTP contract | O1 holds: create, replace, delete and list go through the real store. |
| Public key derivation on write; client `publicKey` ignored | `TestWireGuardKeysAndSecrets` | Holds for resolved keys (expects the derived key while the client sends `wgKey(3)`). Unresolved case: C8. |
| Key kept on `{}` or left out; PSK kept by peer ID; PSK dropped with its secret; rotation drops the old secret; delete drops secrets | same | Holds; peers reordered in the write, secrets checked in the store. |
| Bad key material refused at its path | same, 5 rows | Holds. Missing secret name: C16. |
| Validation table | `TestWireGuardValidation`, `TestWireGuardReviewRegressions` | Holds for the listed rows (path asserted, message for collisions). Gaps: closing row. |
| Listen port unique among enabled; disabled may share | regressions test | Holds; both directions. |
| `rebaseValidation` `/ifname`, `/listenPort` | regressions test | Holds; asserts exactly one detail and its path. |
| Unresolved keys block apply for enabled only | `TestWireGuardUnresolvedApply` | Holds; 5 rows, both directions. |
| `realizedWireGuardSecrets` | same | Partial: C10. |
| `SameRealization` / `realized()` | `TestWireGuardSameRealization`, regressions | Holds for names, descriptions, secret view state, disabled ones, port, peer disabled, IPs, private key value. PSK value: C10. |
| Restore / kept recovery | `TestKeptRecoveryKeepsWireGuard` | Holds for references and kinds. Mismatch check: C9. |
| References: zone, segment, route target; still referenced when disabled | `TestWireGuardReferences` | O1 weak: rows assert only `VALIDATION_FAILED`; the hard-coded `expectedVersion:"7"` could make them fail for another reason (O4). Not verified. |
| Render: netdev, network, keys, routes, dedup, disabled peer and route, `routeAllowedIps=false`, zone sets, listen rules | golden + `TestWireGuardKeysRedacted`, `TestWireGuardFindings`, `TestWireGuardListenWithoutUplinks` | Holds; the golden is an equality check and the fixture covers each branch. Unusable segment: C11. |
| Redaction of keys in preview | `TestWireGuardKeysRedacted` | Holds; real values are in the fixture, so the absence check can fail. |
| Key path allow-list and mode 0640 | `TestWireGuardKeyPaths` | Holds. |
| Chown before rename, group lookup | `TestWireGuardKeysPlacedForNetworkd`, `TestWireGuardGroupFromNetworkdRuntime` | Holds; the chown is asserted on the `.tmp-` name. The group test's branches depend on the runner's GID; CI runs both as user and as root. |
| Recreate changed `wg*` before reload; untouched kept; rollback; teardown | same | Key change only: C1. Order asserted for apply, count for rollback. |
| `wg-status` verb: path rules, mode, output | `TestWriteWireGuardStatus` | Holds for the path rules. Lock and dispatch: C12. |
| Dump parser; secrets left out | `TestParseWireGuardDump` | Holds (exact JSON). Threshold: C13. |
| Keypair route | `TestWireGuardKeypair` | Pair match, `no-store`, 405, 400 hold. PSK: C6. |
| Endpoint formatting | `TestFormatClientEndpoint` | Holds. Port default: C2. |
| Peer config export, PSK audit | `TestWireGuardRoutes` | Text equality holds. Port: C2. Audit gate: C3. |
| Status join | same | Partial: C5. |
| Route capabilities | `TestStatusRoutesNeedStatusRead`, `validateRouteCapabilities` | `vpn.read` holds. `vpn.control`: C4. |
| UI: list, status badges, create with keypair, add peer, export with client key, delete with If-Match, read-only, 401 | `WireGuardScreen.test.tsx` | Create body, export body, If-Match, hidden actions hold. Rewrite body: C7. |
| UI: QR | `qr.test.ts` | Titles read only; includes a round-trip decode. Not examined line by line. |
| UI: WireGuard route target | `RoutesScreen.test.tsx` | None: C15. |
| Purpose: tunnel works on a real host (networkd creates the device, filter loads) | two integration tests | Not run in CI: C14. |

## 3. Outside my lens

- `internal/engine/wireguard_api.go:296`: `Content-Disposition` filename is built from `peer.ID`, while the UI falls back to another name; cosmetic.
- `internal/render/model.go` `File.Owner`: nothing reads it; the realizer decides the group from mode `0640`.

## Not checked

- `web/src/qr.ts` and `qr.test.ts` assertion by assertion; `WireGuardScreen.tsx` beyond the lines grepped; `types.ts`.
- `docs/dev/core-api.md`, man pages, `schema.json` constraint by constraint.
- `validateRouteCapabilities` and the generic authorization tests (C4 rests on this).
- Whether `TestNftScriptIsValid` iterates the wireguard golden (C14).
- No mutation was run; all verdicts are from reading.
