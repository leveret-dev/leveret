# andaru#263 — lens: internal-interactions (discovery)

Nothing was run; every candidate comes from reading `git diff base pr` and the unchanged code on the other side.
No private copy was made. Paths are relative to the checkout.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | High | default | sure (code path), not executed | `internal/engine/apply_gates.go:128-132` (unchanged) vs `internal/render/wireguard.go:77-108`, `internal/generation/realize.go:327-397` | The existing apply gate `NETDEV_CHANGE_UNSUPPORTED` refuses every apply that changes a live `.netdev`. WireGuard peers, listen port and MTU all live in `50-andaru-wgN.netdev`. |
| C2 | High | supported | likely | `internal/config/model.go:375`, `internal/config/schema.json` (declaration gains `vpn`), `internal/config/model.go:18` (`schemaVersion = 4`, unchanged) | A new top-level `vpn` section is stored under the same schema version 4. The base build's declaration schema is `additionalProperties: false` and has no `vpn`. |
| C3 | Medium | default | sure | `internal/engine/openapi.json` `RenderedFile` (unchanged, ~line 9637) vs `internal/render/model.go:302-305`, `internal/render/wireguard.go:140` | Preview now returns files with `mode: "0640"` and a new `owner` field; the published schema allows only `0644/0600/0400` and `additionalProperties: false`. |
| C4 | Medium | latent | likely | `internal/generation/realize.go:327-384` (`changedWireGuard`), callers at `:834`, `:935`, `:775`, `ownership.go:221` | "Changed" is decided by comparing the files on disk with the target set, before `place`. A retry after a partly completed attempt finds the disk already equal to the target and skips the device delete. |
| C5 | Medium | supported | suspicion | `internal/config/changes.go:585-600`, `:844-849` with `internal/config/acme.go:142-151` | A WireGuard interface's secrets now go through the ACME "drop with the object" path, which deletes the core secret by name when no reference still holds it, whatever its kind. |
| C6 | Low | default | sure | `internal/engine/wireguard_api.go:325-395`, `internal/engine/runner_linux.go:69-85`, `web/src/screens/WireGuardScreen.tsx:60,192` | Each status read starts a transient systemd unit (`systemd-run --wait`) and runs `wg`, every 15 s per open screen, also when no interface is saved. |
| C7 | Low | default | sure | `web/src/changes.ts:180-190` (unchanged) | The Changes screen resolves object IDs to names only for collections listed in `referencePaths`; `vpn.wireguard` (`zone`, `allowListenSegments`) was not added. |
| C8 | Low | supported | suspicion | `docs/dev/core-api.md:494` (unchanged row), `internal/engine/apply_gates.go:131` | The gate's text and documentation name "VLAN, bridge or bond" and advise "remove it in one apply and add it again in the next". |
| C9 | Low | latent | suspicion | `internal/engine/wireguard_api.go:378-384` | Status temp files `wg-status-*.json` are created in the state directory and removed by `defer`; nothing sweeps them at start, unlike `cert-sync-*.json` (`internal/engine/pki_api.go:33`). |

### Scenarios and reasoning

**C1.** Sequence: save and apply an enabled interface `wg0` with one peer. Then add a second peer (or revoke one, change `listenPort`, `mtu`, a peer's `allowedIps`, endpoint, keepalive, or add a PSK, which adds a `PresharedKeyFile=` line) and apply. `gatherGate` loads the live generation's contents (`applies_api.go:85`), the rendered `50-andaru-wg0.netdev` differs, the gate refuses with "This device already exists … Remove it in one apply and add it again in the next." The PR's new realizer code (`changedWireGuard`, delete before `networkctl reload`) is never reached for these changes. Only a key rotation that keeps the `.netdev` byte-identical (private key value, or a PSK value under an existing PSK file) passes the gate. The PR body promises "peer revocations, key rotations, and port/MTU updates take effect immediately". `apply_gates.go` is not in the diff and `apply_gates_test.go` has no WireGuard case; the new integration test (`TestWireGuardRoutes`) does not apply a changed interface. Revoking a peer therefore needs disable, apply, enable, apply, with the tunnel down in between. To settle: one gate test with a live and a rendered WireGuard `.netdev` that differ.

**C2.** Sequence: on the PR build, save one WireGuard interface (even disabled). The head document is schema 4 and holds `vpn`. Roll the image back (`andaru realize update-rollback`, supported). The older build sees `schema_version == 4`, so the "newer schema" fallback (`store_linux.go:416-425`, which copies the newest readable version) does not trigger, and its strict decode rejects the unknown `vpn` property. Expected outcome: the store does not open on the rolled-back image. Verified from the tree: base `schema.json` `$defs.declaration` and `declarationView` have `additionalProperties: false` and no `vpn`; `schemaVersion` is 4 on both branches. The earlier additive collections (`routes`, `pki`, `acme`) may share this property, so the project may accept it; that is for triage. To settle: open a store written by `pr` with the `base` binary.

**C3.** Sequence: `GET` preview with an enabled interface. `preview_api.go:95` marshals `render.Result` directly, so each key file is `{"mode":"0640","owner":"root:systemd-network",…}`. `RenderedFile` in `openapi.json` was not updated: enum `["0644","0600","0400"]`, `additionalProperties: false`, no `owner`. Any client or contract check that validates preview responses against the published document fails once WireGuard is enabled. The PR changed `openapi.json` elsewhere, so the omission is in scope.

**C4.** Sequence: a rollback (or teardown) starts, `place` writes all files of `wg0` and then fails on a later file, or `settle` fails before its delete loop finishes (the delete error is only logged) and `networkctl reload` fails. The comment at `realize.go:931` says the timer retries until it succeeds. On the retry, `changedWireGuard(from, target)` reads the disk, finds it equal to `target`, returns no device, and `reload` keeps the kernel device with the stale peers and keys. Outcome: a revoked peer or an old key stays active although the generation reports success. The decision should not depend on disk state that the previous attempt already moved. To settle: a test that calls `place` and then `changedWireGuard` again with the same arguments.

**C5.** Sequence (needs a restore): a restored interface holds `privateKeyRef {secret: "X", unresolved: true}` while the store has an unreferenced core secret `X` of kind `password` (an unused link password; unused secrets are kept and listed as `unusedSecrets`). The kind check at `changes.go:859-871` only refuses for objects the batch writes with a mismatching existing secret, and a delete is not a write. Deleting or replacing the interface puts `X` in `droppedKeys`, no reference holds it, so `delete(current.Secrets.Scopes["core"], "X")` removes a secret of another kind. The same holds for ACME today; WireGuard secret names are client-chosen (the web UI picks `wg_key_<hex>`, the API takes any name), which makes the collision easier. To settle: a store test with that state.

**C6.** `systemdRunner.Realize` names a new unit per call for a verb with no generation ID and waits for it. One browser tab produces four transient units per minute, each with journal start/stop lines, for as long as the screen is visible. With zero saved interfaces the helper still runs, and on a host without `wg` the screen shows a 503 for an empty list. Correct result, reached at a cost.

**C7.** A changed WireGuard interface in "Review and apply" shows `zon_…`/`seg_…` IDs where other collections show names. `routes` has the same gap in base.

**C8.** If C1 is intended, the user-facing text is wrong for WireGuard; if C1 is fixed, nothing to do.

**C9.** After an engine crash between create and remove the file stays for ever. It holds no key material (`wg-status` leaves keys out).

## 2. Inventory

Altered or added things, their consumers, and the verdict per obligation (O1 consumer property, O2 same job elsewhere, O3 facts that must agree, O4 other settings/features, O5 shared state).

| Altered thing | Consumers read | Verdict |
|---|---|---|
| `config.collections`, `idPrefixes`, `objects()`, `rewrite`, `owner()`, `rebaseValidation`, `resolveReferences` (`changes.go`) | `changeTable`/`changeTables`/`additiveDDL` (`sqlite.go`), `schemas().objects` (`schema.go`), `config_api.go` routing, `security.go` capabilities, `ctl.go` lists, `openapi.json` enums, `web/src/changes.ts` | O1 holds: every per-collection switch I found by searching for `routes`/`acme.orders` has a `vpn.wireguard` twin. O2: C7 (web `referencePaths`). O3: schema version, see C2. |
| `acmeSecrets()` now returns WireGuard secrets | `changes.go:585,596` (drop), `acme.go:175`, `views.go:392` | O1: drop only deletes names no reference holds (`changes.go:844-849`), so two interfaces sharing a name are safe. C5 for the cross-kind case. |
| `acmeView()` walks arrays | `viewObject`, `publicSnapshot` | Holds: ACME paths never contain numeric tokens, so the map branch behaves as before; peers resolve by index from `secrets()` built on the same slice. |
| `heldUnresolved()` WireGuard branch placed before `acmeRefAt` | `changes.go:646-660` | Holds: branch only matches `*wireguardInterface`. |
| `heldSecrets()`, `secretKind()`, `secretFields()` | `recovery_linux.go:114`, `history.go:174`, `restore_linux.go:296,391`, `views.go:286`, `changes.go:462,620,844-871`, `secret-schema.json` and `backup-secret-schema.json` kind enums | Holds: both schemas already list `wireguard`; restore marks references unresolved through the pointer `setUnresolved` uses; holders of a changed secret are marked changed (`changes.go:939-946`), which also covers `publicKey` re-derived on an unwritten interface that shares a secret. |
| `checkResolvedReferences()` + `unresolvedWireGuard` | `realizationInput` (apply, preview, kept recovery) | Holds: same gate as links; disabled interfaces and peers are skipped, matching `realizedWireGuardSecrets` and the renderer. |
| `realizationInput().Secrets` now holds WireGuard keys | `gatherGate`, `render.Network`, `writeRecovery` (`config_api.go:575`), `LANClosure` (`applies_api.go:486`) | Holds: `managementLAN` copies only link passwords of the management ancestry, so keys do not enter `lan-closure.json`; the recovery copy holds them on purpose and `KeptDeclaration` assigns kind `wireguard`. |
| `KeptDeclaration` (`lan_closure.go`) | restore of the kept recovery copy, `restore_linux.go:308` kind check | Holds: `kinds` map gives the entry the kind `secretKind("vpn.wireguard")` expects; references the copy lacks become unresolved. |
| `realized()` / `SameRealization` (`history.go`) | unapplied-changes detection | Holds: disabled interfaces and peers dropped, names dropped, PSK presence kept, secrets compared separately. A renamed secret with the same value counts as a change (harmless extra apply). |
| `routeTargets["wireguard"]`, `pointToPoint` | `validateRoutes`, `render.routes("wireguard", id)`, `RoutesScreen.tsx` | Holds: delete of a referenced interface fails validation; gateway refused. A route to a disabled interface renders nothing, silently (Not checked further). |
| `render.File.Owner`, mode `0640` | `preview_api.go`, `applies_api.go:139,431`, `generation.modeFor`/`allowed` (`store.go:253,373`), `Realizer.files()` | C3 for preview. Apply view and manifest copy only path and mode; `modeFor` returns `0640` for exactly the paths the renderer emits. O3: three patterns must agree (`schema.json` ifname `^wg([0-9]|[1-9][0-9])$`, `store.go` `wireguardKey`, `realize.go` `wireguardOwner` prefix `wg`); they agree today, nothing enforces it. |
| `Realizer.files()` needs `networkGroup()` | `Activate`, `restorable`, `Rollback`, `boot.go:177`, `addons.go:474` | Holds for boot: `andaru-network-boot.service` is ordered after `systemd-tmpfiles-setup`, which creates `/run/systemd/netif`; fallbacks read `/etc/group` and `/usr/lib/group`. A host where none resolves fails every generation holding a key (not probed). |
| `place()` chown moved before rename (`writeAtomicOwned`) | all placed files | Holds: before the change no `placed` had `uid >= 0` (`files()` always set -1, `catchAll` -1; `live()` sets are only `from`), so no existing file changes behaviour. |
| `settle()` signature and delete-before-reload | `Activate` restore path, `swapAndVerify`, `Rollback`, `Teardown` | All four callers updated. C4. `unmet()` requires every `.network` bound and configured, so a device networkd fails to recreate fails the apply and rolls back. |
| `wireguardOwner()` prefix test | every `50-andaru-*.netdev` | Holds: derived link names start with `vl`, `br`, `bo`, `pp`; Ethernet names produce no `.netdev`; add-on interface names may not start with `wg` (`addon/manifest.go:1094`). |
| New files in `/run/systemd/network` (`.key`, `.psk`) | `host/realizer_linux.go:96` (skips `50-andaru-`), `offloads.go:43` (`*.link`), `prefixes.go:43` (`*.network`), `apply_gates.go:124-131` | Globs do not pick up key files. C1 for the `.netdev` gate. |
| nft: zone sets, `segmentZone`, input rules, `/vpn` source | add-on interface conflict check, `MANAGEMENT_REQUIRED` paths | Holds: WireGuard registered before add-on checks; `r.taken` uses kernel kind `wireguard` (`host/links_linux.go:120` passes `info_kind`). |
| `realize` verb table (`cmd/andaru/realize.go`) | `systemdRunner.Realize`, reset blocking list, help, man page | Holds: verb added to argument count, path check, reset list and dispatch; engine runs as root, so the root-owned result file is readable. C6 for cost. |
| `api.go` routing, `security.go` capabilities | `authorizeRequest`, OpenAPI `x-required-capability` | Holds: every new path has a capability row; unknown sub-paths fall to 404 inside the handler. |
| `api.ts` `requestBlob` rewritten on `requestRaw` | `createBackup` and other blob downloads | Holds: wrapper passes the same arguments and returns the same shape. |
| `RoutesScreen` now loads `wireguardInterfaces()` | users with `configuration.read` | Holds: same capability as routes, so the joined load does not newly fail. |
| `Shell.tsx` nav | capability checks | Holds: item shown for config readers or `vpn.read`; screen guards each load by capability. |

## 3. Outside my lens / Not checked

Outside my lens (one line each, not probed):
- Whether `networkctl delete` followed by `reload` recreates a device whose `.netdev` is unchanged (key-only rotation) is networkd behaviour.
- `peerConfig` writes the server's own `addresses` (masked) as the client's `AllowedIPs` and the peer's `allowedIps` as the client `Address`; correctness of that template.
- `changedWireGuard` ignores read errors and logs delete failures only.
- No outbound NAT or DNS-service consideration for tunnel clients; the web traffic simulator (`trafficFlow.ts`) knows neither routes nor WireGuard zones.
- `[Link] RequiredForOnline=no` skipped by the author.

Not checked:
- `internal/netplane/**` (mentions WireGuard for other drivers), fleet API.
- `web/src/qr.ts`, most of `WireGuardScreen.tsx` beyond payload construction and capability use.
- Tests' assertions (another lens); no test was run.
- Outbound NAT rule generation for traffic entering from `wgN`.
- Behaviour of `andaru ctl` with `vpn/wireguard` beyond the list and ID pattern.
