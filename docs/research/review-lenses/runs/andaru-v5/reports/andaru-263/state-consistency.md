# andaru#263, lens `state-consistency` (discovery stage)

Method note: read the PR body, the whole Go diff for `internal/config`, `internal/generation`, `internal/render`,
`internal/engine`, `cmd/andaru`, and the write/refresh paths of `web/src/screens/WireGuardScreen.tsx`. Nothing was
run. The pre-walk subagent finished and its list was used as a cross-check. Statements about systemd-networkd and the
kernel rest on memory; no external documentation was consulted.

## 1. Candidates

### C1. A new WireGuard device is created before the device it replaces is removed, so a moved listen port collides
- Reach: `supported`. Confidence: `likely` (networkd/kernel behaviour from memory).
- Where: `internal/generation/realize.go:391-412` (`settle`), with `changedWireGuard` at `:330`.
- What is wrong: `settle` runs `networkctl delete` first only for devices present in both `from` and `to`
  (`recreateWG`). A device that exists only in `from` is deleted in the loop at `:402-411`, which runs after
  `networkctl reload`. A device that exists only in `to` is created by that reload. So for one apply the old and the
  new device coexist while networkd configures the new one.
- Scenario: (a) rename `ifname` `wg0` to `wg1` and keep `listenPort` 51820; (b) disable or delete `wg0` and create
  `wg1` on the same port in one apply; (c) roll back either change. Validation (`validateWireGuard`) only requires
  unique ports among the enabled interfaces of one declaration, so all of these are accepted.
- Consequence: when networkd sets up `wg1`, `wg0` still holds UDP 51820, so setting the listen port fails with
  `EADDRINUSE`. `wg1` is left without its port (and, depending on how networkd applies the set, without key and
  peers) until some later reload or reboot. The apply's verification does not look at WireGuard, so the apply reports
  success and the tunnel is down.
- Reasoning: the intermediate state "both devices exist" is observable by the kernel; the old state is not given up
  before the new one is configured. Deleting removed `wg*` devices before the reload (as the changed ones are) would
  close it.
- Settles it: on a host, apply (a) and check `wg show wg1` and the networkd journal.

### C2. A retry after a partly finished `place` no longer knows which devices to recreate
- Reach: `latent` (needs a failure between writing the files and deleting the device). Confidence: `likely`.
- Where: `internal/generation/realize.go:330-388` (`changedWireGuard` compares the files on disk with `to`), callers
  at `:775` (inside the retried `toward` closure of `Activate`) and `:935` (inside `restore` of `Rollback`, which the
  comment at `:932` says the timer retries).
- What is wrong: the decision "this device must be deleted before reload" is derived from the disk content, and
  `place` then overwrites exactly that content. The decision is not stored. If `place` writes the WireGuard files and
  then fails (a later file, the removal phase, the `place:remove` step, a kill), the next attempt finds disk equal to
  `to` for every WireGuard file, returns no device, and `settle` only reloads.
- Scenario: generation N+1 removes peer P or rotates a key and is rolled back (or the reverse: the rollback must
  bring back the old key). First restore attempt fails after the `.netdev`/`.key`/`.psk` were rewritten. The retry
  succeeds.
- Consequence: the rollback is recorded as done, the files describe the restored generation, and the kernel device
  keeps the unconfirmed generation's peers and keys (per the PR's own premise that reload does not update an existing
  WireGuard netdev). A revoked peer stays connected, or a restored peer stays locked out, until the next change to
  that device.
- Reasoning: obligation 2 and 5. The same request (restore generation N) gives a different kernel state depending on
  whether an earlier attempt already wrote the files.

### C3. A failed `networkctl delete` of a changed device is only logged, and the apply still succeeds
- Reach: `latent`. Confidence: `sure` for the code path, `suspicion` for how often delete fails.
- Where: `internal/generation/realize.go:392-397`.
- What is wrong: the recreate loop discards the error (`slog.Warn`). The reload then keeps the existing netdev.
- Scenario: `networkctl delete wg0` fails (networkd bus timeout, device busy, context deadline reached during a slow
  apply) while generation N+1 revokes a peer or rotates the private key.
- Consequence: the apply is confirmed and reported as successful, the saved head and the live generation agree
  (`unapplied: false`), and the kernel keeps the revoked peer or the old key. Because the files on disk now equal the
  generation, no later apply recreates the device either (see C2): the divergence is permanent until an unrelated
  change to the same device. The only trace is one warning in the realizer's journal.
- Reasoning: the copy-and-warn pattern was taken from the "device only in `from`" loop at `:409`, where a failure
  leaves an unused device. Here the failure leaves access that the operator revoked.

### C4. `networkctl delete` followed at once by `networkctl reload` may lose the device
- Reach: `default` (every peer change on an existing interface). Confidence: `suspicion`, rests on memory.
- Where: `internal/generation/realize.go:392-400`.
- What is wrong: `networkctl delete` removes the link through rtnetlink from the `networkctl` process; networkd
  learns of it later from its own netlink socket. The reload is requested immediately afterwards. If networkd
  processes the reload before the `RTM_DELLINK` notification, it still holds the old NetDev object for `wg0` and may
  not create a new one; the notification then drops the device and nothing recreates it until the next reload.
- Consequence: after adding or removing a peer the interface could be missing entirely, not merely stale.
- Settles it: read networkd's netdev reload path for the image's systemd version, or loop the integration test that
  changes a peer and assert `ip link show wg0` afterwards.

### C5. `SameRealization` does not see which pre-shared key belongs to which peer
- Reach: `supported` (needs rebinding by secret name through the API; the web UI never does it). Confidence: `likely`.
- Where: `internal/config/history.go:607-618` (`realized` replaces every `presharedKeyRef` with `true`),
  `SameRealization` at `:517`, `realizedWireGuardSecrets` in `internal/config/wireguard.go:438`.
- What is wrong: the comparison key is the declaration without the reference names plus a map secret name to value.
  The binding peer to secret name is in neither half.
- Scenario: peers A and B of one enabled interface hold PSK secrets `s1` and `s2`. A replace binds A to `{"secret":
  "s2"}` and B to `{"secret": "s1"}` (allowed: "must be set or exist"). Or two interfaces exchange the names.
- Consequence: the rendered `.psk` files change, but `SameRealization` returns true, so
  `/api/v1/applies` reports `unapplied: false` (`internal/engine/applies_api.go:242,268`) and the UI offers nothing
  to apply. The saved head and the running tunnels disagree with no indication.
- Reasoning: obligation 6. The private key does not have this hole, because `publicKey` (derived) stays in the
  compared declaration. Keeping the secret name in the realized form (`{"secret": name}`) closes it.
- Note, same place, opposite direction: renaming a secret without changing its value makes the two inputs differ
  although nothing rendered changes. Cost: a spurious "unapplied".

### C6. The export's "private key unresolved" guard tests the derived `publicKey`, which survives a restore
- Reach: `supported` (restore of a configuration without its secrets, or recovery from the kept copy for a disabled
  interface). Confidence: `likely`.
- Where: `internal/engine/wireguard_api.go:238-241`; `WireGuardInterface` in `internal/config/wireguard.go:457-463`
  carries no "private key unresolved" flag; `prepareWireGuard` keeps the stored `publicKey` when the key is kept
  (`wireguard.go:102-105`); `KeptDeclaration` (`internal/config/lan_closure.go`, the new `vpn` block) leaves
  `publicKey` in place while marking the reference unresolved.
- What is wrong: `publicKey` is a copy derived from the private key at the last write. The only way a reference
  becomes unresolved is a restore, and a restore keeps `publicKey`. So `iface.PublicKey == ""` is never true in the
  state the guard was written for.
- Scenario: restore a backup without secrets. `wg0.privateKeyRef` is unresolved, `publicKey` is the old one. An
  operator downloads peer configurations or scans the QR code.
- Consequence: the engine hands out client configurations for a key pair it does not hold. When the operator later
  sets a private key (a new one, since the old one is gone), every configuration exported in between is wrong, and
  the 409 `WIREGUARD_KEY_UNRESOLVED` that would have warned them was never returned. The status endpoint likewise
  shows the stale `publicKey` for the inactive interface (`wireguard_api.go:339`).
- Reasoning: obligation 1. The holder (`publicKey`) is not discarded when its source (the secret) disappears.

### C7. `peerConfig` joins two separate reads of the saved head
- Reach: `latent`. Confidence: `sure` for the mechanism.
- Where: `internal/engine/wireguard_api.go:221` (`WireGuardInterfaces`) and `:264` (`WireGuardPresharedKey`).
- Scenario: a save lands between the two reads: the peer's PSK is rotated, or the interface key is rotated, or the
  peer is replaced by another one with the same ID.
- Consequence: one `.conf` with the interface public key, allowed IPs and endpoint of version N and the PSK of
  version N+1. If the save removed the PSK or the peer, the response is 409/404 after the audit recorded a failed
  export, which is acceptable. One read that returns both would remove the window.

### C8. Status is joined against the saved head, not against what was applied
- Reach: `default` whenever there are saved, unapplied changes. Confidence: `sure` for the mechanism, `suspicion`
  that it matters.
- Where: `internal/engine/wireguard_api.go:325-370`.
- What is wrong, three observable effects:
  1. An interface deleted, or renamed (`ifname` changed), in the saved head but still running is dropped from the
     response: the loop walks saved interfaces only, and kernel interfaces without a saved owner are ignored. A
     running tunnel is invisible until the apply.
  2. `applied: true` on a peer means only "the kernel holds this public key". A saved peer whose allowed IPs,
     endpoint, PSK or `enabled` changed is shown as applied. A saved, disabled peer still in the kernel is shown as a
     normal applied peer with its name.
  3. A kernel peer whose saved counterpart was removed is returned with `applied: true` and no ID or name; the UI
     counts it among "active peers" (`WireGuardScreen.tsx:569`).
- Consequence: the screen's "Not applied" indication covers one case (enabled peer missing from the kernel) and is
  silent or wrong for the others.

### C9. The realizer needs the `systemd-network` group to read any generation that holds a WireGuard key
- Reach: `latent`. Confidence: `likely`.
- Where: `internal/generation/realize.go:182-187` (`files`), used by `live(p)` and by every transition.
- What is wrong: `networkGroup()` is resolved again on every `files()` call, for the old generation as well as the
  new one. If the lookup fails (no `/run/systemd/netif` yet, group absent from both group files), `files` fails.
- Scenario: early boot before networkd created `/run/systemd/netif` on an image whose group lives only in NSS, or an
  image update that moves the group.
- Consequence: not only an apply of a WireGuard generation fails; `live(p)`, rollback and boot of a generation that
  already contains keys fail too, so the host cannot go back either. Also, if the GID differs between two calls, an
  unchanged key file is placed with a different group without `changedWireGuard` noticing (it compares bytes only).

### C10. A killed `wg-status` helper leaves its temporary file in the state directory
- Reach: `latent`. Confidence: `likely`.
- Where: `cmd/andaru/wgstatus.go` `writeWireGuardStatus` (`os.CreateTemp(stateDir, ".wg-status-*")` with a deferred
  remove); engine side `internal/engine/wireguard_api.go:385` (20 s deadline).
- Scenario: the engine's deadline or an engine shutdown kills the helper between `CreateTemp` and the rename. The
  deferred remove does not run. The status endpoint is polled by every open WireGuard screen.
- Consequence: `.wg-status-*` files accumulate in the engine's state directory; nothing sweeps them.

### C11. Peer IDs are unique only inside one interface, and a client may choose them
- Reach: `latent`. Confidence: `sure` for the check, `suspicion` for an effect.
- Where: `internal/config/wireguard.go:112-118` (an ID is assigned only when absent) and `:265-271` (`peerSeen` is
  per interface).
- Scenario: a client writes interface B with a peer carrying the ID of a peer of interface A.
- Consequence today: none found. Key files are named `<ifname>-<peerId>.psk` and every lookup is by interface ID plus
  peer ID. It breaks the first time anything addresses a peer by its ID alone.

### C12 (outside lens). A peer with `0.0.0.0/0` gets a default route on the firewall by default
- Reach: `supported`. Confidence: `likely`.
- Where: `internal/render/wireguard.go:100-123` (`routeAllowedIps` defaults to true in `canonicalizeWireGuard`, and
  each allowed prefix becomes `[Route] Destination=`).
- Scenario: an outbound tunnel to a provider or a hub whose peer has `allowedIps: ["0.0.0.0/0"]`.
- Consequence: networkd installs `0.0.0.0/0 dev wg0` with the default metric, which precedes the DHCP default route.
  All traffic of the firewall, including the encrypted packets to the peer's endpoint, is sent into the tunnel.
  `wg-quick` avoids this with a firewall mark and a separate table; nothing here does.

### C13 (outside lens). The exported client configuration uses the peer's allowed IPs as its `Address`
- Reach: `supported`. Confidence: `likely`.
- Where: `internal/engine/wireguard_api.go:245-247`.
- Scenario: a site-to-site peer with `allowedIps: ["10.8.0.2/32", "192.168.50.0/24"]`.
- Consequence: the generated `.conf` has `Address = 10.8.0.2/32, 192.168.50.0/24`: the remote LAN's network address
  is assigned to the client's tunnel interface.

## 2. Inventory

Obligations: O1 changes reach the holder, O2 undone changes are undone, O3 intermediate states, O4 nothing accepted
is lost, O5 history independence, O6 identity.

| # | Holder | Source of truth | O1 | O2 | O3 | O4 | O5 | O6 |
|---|--------|-----------------|----|----|----|----|----|----|
| 1 | Kernel WireGuard device (peers, keys, port) | Files of the live generation in `/run/systemd/network` | Holds for a device in both generations when delete succeeds; fails silently otherwise (C3), possibly races (C4) | Rollback recomputes from disk; fails after a partial `place` (C2) | Old and new device coexist during reload (C1) | n/a | Fails: result depends on whether an earlier attempt wrote the files (C2) | Device matched by name prefix `wg` and file suffix, not by kind. Holds today only because link names are derived with prefixes `vl`, `br`, `bo`, `pp` (`render/resolve.go:59`) and `taken()` refuses a foreign device with the same name |
| 2 | Key files `.key`, `.psk` in `/run` | Secrets in the generation | Holds: any byte change or a changed set of paths marks the device changed | Holds: written by `place` like any file | Holds: `writeAtomicOwned` sets mode and owner before the rename, so no reader sees a wrong owner | n/a | Holds | Holds: PSK file named by interface name plus peer ID, pattern enforced in `store.go` |
| 3 | `publicKey` on the interface | Private key secret in `core` scope | Holds on every write of the interface and on a secret changed by another object (`changedSecrets` in `checkWireGuardKeys`). Fails when the secret is lost by a restore: the copy stays (C6) | Restore with secrets is checked with `derive=false`; restore without secrets marks the reference unresolved and keeps the copy (C6) | Holds: derived inside the same prepared change | Client value is discarded on purpose | Holds | Holds |
| 4 | Secret entries of `kind: wireguard` | Written interface objects | Holds: a set updates, a replace or delete drops names no object holds any more (`droppedKeys`, checked against `heldSecrets` of the new declaration, so a shared name survives) | Not checked for a history restore to an older version (pre-existing mechanism shared with ACME) | Holds: one prepared change | `presharedKeyRef` left out drops the key, `{}` keeps it by peer ID, the UI sends `{}` for peers it does not edit. Holds. A client that omits peer IDs on a replace loses every kept PSK (new IDs are assigned first); documented behaviour, `latent` | Holds | Kind check prevents a name shared with a password or PKI key |
| 5 | Peer identity (`wgp_` ID) | Client or `newID` | n/a | n/a | n/a | n/a | n/a | Unique per interface only (C11) |
| 6 | Canonical stored declaration | Written values | Holds: interfaces and peers sorted by ID, defaults filled, prefixes masked, empty lists removed | n/a | n/a | Duplicate masked prefixes are refused before canonicalization, so masking cannot merge two entries | Holds: order of creation does not affect the stored form | Holds |
| 7 | `realized()` form and `RealizationInput.Secrets` (decides `unapplied`) | Saved declaration plus secrets | Reacts to every rendered field except the peer to PSK binding (C5). Over-reacts to a renamed secret (C5 note) | Holds: computed per request, nothing cached | n/a | n/a | Holds: disabled interfaces and peers removed, empty `peers` removed, so "never had" equals "has disabled" | Fails for PSK bindings (C5) |
| 8 | Status response | Saved head joined with `wg show all dump` | Computed per request. The join is with the saved head, not the applied generation (C8). The two inputs are read without a common snapshot; a save in between gives one mixed response, corrected on the next poll | n/a | n/a | n/a | Holds | Interfaces joined by `ifname`, peers by public key. A saved key change shows two rows (kernel row unnamed, saved row "not applied"), which is correct |
| 9 | Exported peer `.conf` | Saved head, read twice | Two reads (C7); guard on a derived copy (C6) | n/a | Audit intent is durable before the key is read; a failed read records failure. Holds | n/a | Holds | Holds: interface ID plus peer ID |
| 10 | `wg-status-*.json` hand-over file | Helper output | Holds: unique name per request, renamed into place, removed by the engine | n/a | Helper temp file can leak (C10) | n/a | Holds | Holds |
| 11 | Kept (recovery) declaration | Realization input | Key references lose view state; a key the copy lacks is unresolved, `publicKey` kept (feeds C6) | n/a | n/a | n/a | n/a | Secret kind restored as `wireguard`. Not traced: whether every producer of a kept document includes the WireGuard secrets |
| 12 | Zone, segment and route references | `zones`, `segments`, `vpn.wireguard` | Holds: `validateWireGuard` and `routeTargets["wireguard"]` run on every prepared change and on restore through `decodeDeclaration`, so a referenced object cannot be deleted | n/a | n/a | n/a | n/a | Holds |
| 13 | nft zone sets and listen rules | Enabled interfaces from `wireguards()` | Holds: same filter (`enabled`, not `taken`) for the device, the zone set and the listen rule | n/a | n/a | n/a | Sorted names. Holds | Holds |
| 14 | Web UI copies (interface list, status, form drafts) | Engine API | Status polled; saves are whole-object replaces carrying the object's version, so a stale draft is refused. Secret sets carry the secret's `expectedVersion`. Holds as far as read | n/a | n/a | Peers the form does not edit are re-sent from the loaded copy with `presharedKeyRef: {}`; protected by the object version | n/a | New secret names are 48 random bits; a collision would be refused by the secret version check |
| 15 | `vpn_wireguard_changes` version table | Prepared change | Holds: same path as `route_changes` (`changeTable`, `changeTables`), holders of a changed secret get a new version | Not checked | n/a | n/a | n/a | Holds |
| 16 | File owner group (`0640` to GID) | `/run/systemd/netif`, group files | Resolved on every `files()` call (C9) | n/a | n/a | n/a | Can differ between calls (C9) | n/a |

## 3. Outside my lens

- `validateWireGuard` does not compare a listen port with other UDP listeners or port forwards of the declaration.
- A static route whose target is a disabled WireGuard interface appears to be rendered nowhere, without a finding.
- `networkctl delete` on any peer change drops every session of the interface, so adding one peer interrupts all
  others for a handshake; whether the image's systemd could apply the change without recreating was not checked.

## 4. Not checked

- systemd-networkd and kernel behaviour behind C1, C4 and the recreate premise: no documentation or source consulted,
  nothing run.
- History restore to an older saved version with respect to dropped WireGuard secrets.
- Producers of the kept recovery document, `internal/config/schema.json`, `internal/engine/openapi.json`, man pages,
  `web/src/qr.ts`, `RoutesScreen.tsx`, and all test files (not read for test honesty).
- `rebaseValidation` beyond confirming that it picks the lowest operation index, so map order does not show.
- The factory-reset and boot verbs with WireGuard generations.
