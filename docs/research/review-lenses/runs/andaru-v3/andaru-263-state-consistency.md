# andaru#263 — lens: state consistency and data integrity (discovery)

Nothing was run; every candidate comes from reading `git diff base pr` and the surrounding code. Paths are relative to the checkout.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | High | latent | likely | `internal/generation/realize.go:330-386` (`changedWireGuard`, disk read at `:376`); callers `:775`, `:834`, `:935` | "Changed" is decided by comparing the files **on disk** with the target, not the running device with the target. Once the files are placed, a retry sees no difference and skips the device recreation. |
| C2 | High | latent | likely | `internal/generation/realize.go:392-397` (`settle`) | A failed `networkctl delete <wgN>` for a changed device is only logged; the apply or rollback goes on and can succeed with the old peers and keys still in the kernel. |
| C3 | High | hostile | likely | `internal/config/secrets.go:261` (`secretKind`), `internal/config/changes.go:619-660`, `internal/engine/wireguard_api.go:264-275` | Interface private keys and peer pre-shared keys share one kind (`wireguard`) and one client-named namespace. A peer's `presharedKeyRef` can bind the interface's private-key secret, and the PSK export then returns it. |
| C4 | Medium | default | sure | `internal/engine/wireguard_api.go:338-367`; `web/src/screens/WireGuardScreen.tsx:427-497` | A peer or interface revoked in the saved head but not yet applied stays live, and neither the status API nor the screen shows it as live. |
| C5 | Medium | supported | likely | `internal/config/history.go:611-618`, `internal/config/wireguard.go:438-454`, `internal/config/history.go:518` | `SameRealization` files WireGuard keys under the secret **name** and reduces each PSK reference to `true`. Two different renderings can compare equal, and two identical ones can compare different. |
| C6 | Low | supported | likely | `internal/engine/wireguard_api.go:238-241`; `internal/config/wireguard.go:457-463` | The export refuses only when `PublicKey == ""`. After a restore that leaves the private key unresolved, the stored `publicKey` is still there, so the export hands out a server key the appliance may not hold. |
| C7 | Low | default | sure | `internal/generation/realize.go:330-386`, `:392-397` | Any change to one peer deletes and recreates the whole device, so every other peer on that interface loses its session, and the interface's addresses and routes flap. |
| C8 | Low | default | sure | `internal/engine/wireguard_api.go:348-353` | `applied: true` only means "this public key is in the kernel". A saved peer whose allowed IPs, PSK, endpoint or keepalive changed and is not applied still reports `applied: true`. `publicKey` and `listenPort` of the item are the live ones while `id` and names are the saved ones. |
| C9 | Low | latent | likely | `internal/engine/wireguard_api.go:221` and `:264` | `peerConfig` reads the store twice (interface, then PSK). A save between the two gives a file mixing two saved versions. |
| C10 | Low | default | suspicion | `web/src/screens/WireGuardScreen.tsx:477-495` | With no live record for a peer the cell says "Not applied". That is also the case while the status is loading or the status request failed. |
| C11 | Low | latent | suspicion | `internal/config/changes.go:1294-1297` (`heldUnresolved`) | For WireGuard the "was it already unresolved" test matches by secret name across all of the interface's references, ignoring the path. |
| C12 | Low | default | suspicion | `web/src/screens/WireGuardScreen.tsx:1236-1271` | The export modal keeps the generated text and QR after endpoint, DNS or "include PSK" change, until "generate" is pressed again. |
| C13 | Nit | latent | likely | `internal/engine/wireguard_api.go:378-384`; `cmd/andaru/wgstatus.go:69-78` | `wg-status-*.json` and `.wg-status-*` files stay in the state directory when the engine or helper dies between create and remove. Nothing sweeps them. |

### C1 — retried rollback or revert skips the device recreation
- **Scenario.** Generation N+1 removes or adds a peer on `wg0`. It is activated: files placed, `wg0` deleted and recreated with N+1's peers. The rollback starts (`:932-943`): `place(from, target)` writes N's files, then the process is killed, or `place` fails on a later file (ENOSPC on `/run`, a remove error, the `place:remove` hook). The generation stays pending and "the timer tries again" (`:919`, `:932`). On the retry `changedWireGuard(from, target)` reads the disk, finds N's bytes already there, returns nothing, and `settle` only runs `networkctl reload`.
- **Wrong outcome.** By the PR's own premise, reload does not update an existing WireGuard netdev. The kernel keeps N+1's peers and keys, while files, pointers and the UI say N is live. A peer added by the rejected generation stays authorised; a peer it removed stays cut off.
- **Reasoning.** The holder (kernel device) is updated only when the disk differs from the target, but the disk is itself an intermediate holder that `place` updates first. The result depends on how far an earlier attempt got (obligations 3 and 5). The same applies to the revert inside `Activate` (`:775`).
- **To settle.** A test that fails `place` after the WireGuard files are written (or kills at `place:remove`), reruns `Rollback`, and checks that `networkctl delete wg0` is issued.

### C2 — swallowed delete failure
- **Scenario.** An apply revokes a peer. `networkctl delete wg0` fails (bus timeout, networkd restarting). The code warns and continues; reload succeeds; verification passes; the generation is confirmed.
- **Wrong outcome.** The revoked peer is still in the kernel. The apply reports success. The only trace is a journal warning (and an unnamed live peer in the status API, which the screen does not show, see C4).
- **Reasoning.** The delete is the one mechanism that carries a peer or key change to the device, and its failure is treated like the pre-existing "device never existed" case of the removal loop (`:404-407`). There the device is unwanted either way; here its old content is.
- **To settle.** Check what `networkctl delete` returns for an absent device (the harmless case) against a real failure, and whether the two can be told apart.

### C3 — private key readable through the PSK export
- **Scenario.** An actor with `configuration.write` and `vpn.control` replaces an interface with one peer carrying `"presharedKeyRef": {"secret": "<the interface's privateKeyRef name>"}`. No `set`, so no `expectedVersion` is needed. The name exists and its kind is `wireguard`, so the kind check (`changes.go:~858`) passes; a private key is 32 bytes in base64, so `checkWireGuardKeys` passes. Then `POST /api/v1/vpn/wireguard/{id}/peers/{peerId}/config` with `includePsk: true` returns `PresharedKey = <interface private key>`.
- **Wrong outcome.** A secret the design says is "shown only by state" leaves the appliance. The audit entry says a PSK was exported.
- **Reasoning.** Obligation 6: the slot a secret is filed under (scope `core`, kind `wireguard`, name) does not capture its role. The reverse binding also works: a PSK name as `privateKeyRef`.
- **To settle.** One integration test doing the two requests.

### C4 — revoked but still live is invisible
- **Scenario.** The admin disables or deletes a peer and saves, without applying. The kernel still holds the peer and it may be connected.
- **Wrong outcome.** Disabled peer: the screen shows a grey "Disabled" badge (`:475-476`) and no live data, although the API holds `online: true`. Deleted peer: the API lists it without `id` or name, and the screen iterates saved peers only, so it is not shown. Interface deleted from the saved head: `statusView` iterates saved interfaces only (`:338`), so a running tunnel is not reported at all. A disabled interface gets the same "Disabled" badge while `active: true`.
- **Reasoning.** The status joins the kernel with the saved head, not with the live generation, and the divergence is dropped exactly where it matters to an operator (revocation).

### C5 — realization identity
- **Scenario A (missed change).** Peers A and B hold PSK secrets `p1` and `p2`. One `PUT` rebinds A to `{"secret":"p2"}` and B to `{"secret":"p1"}`. `realized()` shows both as `presharedKeyRef: true`; the secrets map is still `{p1: v1, p2: v2}`. `SameRealization` is true, yet the rendered `.psk` files are swapped. `Unapplied` stays false (`applies_api.go:242`), and `backup_api.go:251` reads the same answer.
- **Scenario B (false change).** A key is rebound to a secret of another name holding the same value. The rendering is identical, the map keys differ, and the configuration is reported as unapplied.
- **Reasoning.** For the interface key the derived `publicKey` stays in `realized()` and covers the value; for PSKs nothing ties the value to the peer. The web UI always reuses the name, so this needs the API.

### C6 — export with an unresolved private key
- **Scenario.** Restore a configuration without its secrets. `privateKeyRef` becomes unresolved; `publicKey` keeps the backup's value (nothing clears it, and `checkWireGuardKeys` skips unresolved references). The export check at `:238` passes, although its error text is about the unresolved key.
- **Wrong outcome.** Client files carry a public key that becomes wrong as soon as the admin sets a different private key. `WireGuardInterface` (`wireguard.go:457`) does not expose the unresolved state, so the handler cannot tell.

### C7 — recreation is wider than the change
The PR promises that untouched `wg*` tunnels are not disturbed; that holds per interface only. Adding one peer to `wg0` drops every peer session on `wg0`. This is obligation 1's second half (reacting to more than what matters). Stated here so the later stage can decide whether the PR text over-promises.

### C8, C9, C10, C11, C12, C13
- **C8.** Follows from joining by public key only. The OpenAPI text describes `applied` as "loaded in the kernel", so the field matches its description; the PR body and the "Not applied" label suggest more.
- **C9.** Narrow window. One read returning both the public part and the PSK would close it.
- **C10.** Settled by loading the screen with the status endpoint failing and looking at the cell.
- **C11.** Example: a peer's PSK `x` is unresolved after a restore; a write of `"privateKeyRef": {"secret":"x","unresolved":true}` is accepted, `publicKey` is dropped and the interface is saved with a key it never had. Settled by one store test.
- **C12.** Settled by checking that no effect clears `generated` when the inputs change (none was found).
- **C13.** No behavioural effect; files accumulate only on crashes.

## 2. Inventory

Obligations: O1 changes reach the holder; O2 undone changes are undone; O3 intermediate states; O4 nothing accepted is lost; O5 history-independent; O6 identity complete.

| # | Holder | Source of truth | Verdict |
|---|---|---|---|
| I1 | Stored `publicKey` of an interface (`wireguard.go:35`) | Value of the secret `privateKeyRef` names | O1 holds for saves: `checkWireGuardKeys` derives for every interface written or whose secret changed in the batch (`changedSecrets`), and such holders get a version bump (`changes.go:~946`). Restore with secrets: checked with `derive=false`, mismatch refused. Upgrade (`ownSecrets`): same config, same secrets. Gap: unresolved key keeps a stale `publicKey` (C6). O6: C11. |
| I2 | Secrets `core/<name>` of kind `wireguard` | The write that sets them | O4: a `set` needs `expectedVersion`, so a blind overwrite of another object's secret is refused. Dropped secrets are deleted only when no reference holds the name (`changes.go:~843`). O6 fails: one kind for two roles (C3). |
| I3 | Peer PSK kept across a replace (`prepareWireGuard`, `wireguard.go:119-126`) | Stored peer of the same ID | Holds: matched by peer ID, not position; `{}` keeps, absence drops, and the UI sends `{}` for every untouched peer (`peerToWrite`). Create with `{}` drops silently (accepted, minor). |
| I4 | Canonical stored form (`canonicalizeWireGuard`) | The written object | Holds: masked allowed IPs and canonical addresses are de-duplicated in validation before `uniqueItems` can break the stored document; peers and interfaces sorted by ID, so views index consistently. |
| I5 | `vpn_wireguard_changes` and object versions | Saves, restores | Holds: joins `changeTables`, `changeTable`, `objects()`, `rewrite`; restore computes changes through `objects()`. |
| I6 | `realized()` and `RealizationInput.Secrets` | Saved declaration and secrets | O1/O6 fail for PSKs (C5). Stripping `name`, `description`, disabled interfaces and peers matches the renderer (none of them is rendered). |
| I7 | Rendered files `50-andaru-wgN.{netdev,network,key}`, `-<peer>.psk` in a generation | Declaration and secrets at apply | Holds: paths keyed by ifname and peer ID; `allowed()`, `modeFor()` and the schema patterns agree (`wg0`..`wg99`, `wgp_<uuid>`). Stale files are removed by `place` because `live()` lists them. |
| I8 | Kernel WireGuard device | Rendered files | Fails: C1 (history), C2 (failed delete), C7 (too wide). Devices only in `from` are removed by the existing loop; devices only in `to` are created by reload. Not checked: that reload recreates a deleted device whose `.netdev` bytes did not change (key-only or PSK-only rotation). |
| I9 | nft zone set and listen-port rules | Enabled interfaces not `taken()` | Holds: both use `wireguards()`; add-on names cannot start with `wg` (`addon/manifest.go:1094`), derived link names start with `vl`, `br`, `bo`, `pp`. |
| I10 | Status response (`statusView`) | Kernel dump and saved head | Fails: C4, C8. |
| I11 | Status temp file in the state directory | `wg show all dump` | One file per request with a random name, replaced atomically by the helper; no sharing between requests. C13 only. |
| I12 | Exported peer file | Saved interface, peer, PSK | C6, C9. |
| I13 | Recovery copy (`KeptDeclaration`, `lan_closure.go:260-297`) | Saved head through `ApplyInput` | Holds: references lose view state; a key the copy lacks (disabled interface or peer) becomes unresolved; kept secrets get kind `wireguard`, which both secret schemas accept. Zones, segments and routes stay in the copy, so references resolve. |
| I14 | Backup restore (`prepareRestoration`) | Backup documents | Holds apart from C6: unresolved marking goes through `heldSecrets`, which lists WireGuard references. |
| I15 | UI `clientPrivateKeys` (keyed by peer public key) | Keys generated in the browser | Holds: editing the public key field clears the generated private key (`:1128-1129`); entries are removed on peer or interface delete. A stale entry under an old key is never read. |
| I16 | UI editors' snapshots of an interface | Saved object | Holds: every save carries the snapshot's version; a 412 reloads. Every stored field of interface and peer is round-tripped by `interfaceToWrite` and `peerToWrite`. |
| I17 | UI `statusByIfname`, `livePeersByKey` | Status poll | C4, C10. |
| I18 | UI export modal `generated` | Export response | C12. |
| I19 | `networkGroup()` GID | `/run/systemd/netif`, group files | Resolved on every `files()` call, not cached. Holds. |
| I20 | Docs, OpenAPI, man pages, help | Code | Checked claims match the code: ID prefixes, ifname range, MTU range, 180 s online window, keep and drop rules for keys, file names and modes. Exception: "without disturbing untouched tunnels" (C7) and the meaning of `applied` (C8). |

## 3. Outside my lens

- An enabled route through a disabled WireGuard interface is silently not rendered (`render/wireguard.go:116` is reached only for enabled interfaces).
- The export writes `Address =` from the peer's masked `allowedIps`, which is a network address for anything wider than a host prefix.
- `taken()` treats any live device of kind `wireguard` with the same name as Andaru's own.
- `KeptDeclaration` re-marshals `declarationBody` only in the `vpn` and `roles` blocks; the earlier `links`, `addons` and `management` edits depend on one of those running (older than this PR).
- `prepareChangesWithCatalog` deletes dropped secrets from `current.Secrets` before later validation can still fail; whether `current` is a private copy was not checked (pattern older than this PR).

## 4. Not checked

- systemd-networkd behaviour itself: whether reload recreates a deleted netdev whose `.netdev` is unchanged, and what `networkctl delete` returns for an absent device.
- `web/src/qr.ts`, the tests, the golden files and `image/Containerfile`.
- `internal/config/wireguard_test.go`, `internal/generation/wireguard_test.go` and the integration tests, beyond knowing they exist.
- The interface editor's form body (`WireGuardScreen.tsx:677-950`) was read only at its state declarations and submit payload.
- Nothing was executed.
