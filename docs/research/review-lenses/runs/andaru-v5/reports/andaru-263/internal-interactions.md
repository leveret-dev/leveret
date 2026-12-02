# andaru#263, lens `internal-interactions`: discovery report

Checkout `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/andaru-263`, `git diff base pr`. Nothing was run; every verdict is from reading code. The pre-walk subagent ran and its list was used as a cross-check. Paths below are relative to the checkout.

## 1. Candidates

### C1. The apply gate refuses every change to a live WireGuard `.netdev`, so peers cannot be added, removed or edited on a running interface
- Reach: `default`. Confidence: `sure` (traced; not executed).
- Where: `internal/engine/apply_gates.go:128-132` (unchanged by the PR), fed by `internal/engine/applies_api.go:85` (`gate.LiveFiles = generation.Contents(dir, live)`); the other side is `internal/render/wireguard.go:76-108` and `internal/generation/realize.go:330-397`.
- What is wrong: the gate refuses with `NETDEV_CHANGE_UNSUPPORTED` whenever a rendered path ending in `.netdev` exists in the live generation with different content. It has no exemption for WireGuard. The WireGuard `.netdev` holds `ListenPort`, `MTUBytes` and one `[WireGuardPeer]` section per enabled peer (public key, allowed IPs, endpoint, keepalive, `PresharedKeyFile`).
- Scenario: apply an enabled `wg0` with one peer. Then add a second peer (or disable or delete a peer, change its allowed IPs or endpoint, add a pre-shared key, change the listen port or MTU) and apply.
- Consequence: the apply is refused with "This device already exists and systemd-networkd does not change an existing device ... Remove it in one apply and add it again in the next." Adding a road-warrior peer, and above all revoking one, needs the interface disabled in one apply and enabled in the next, which drops every tunnel. The PR's `changedWireGuard` plus `networkctl delete` machinery, which exists to make exactly these changes take effect, is unreachable on the forward path for netdev changes; it only runs for key-only changes (`.key`, `.psk` content) and for rollbacks.
- Reasoning: the PR body says peer revocations and port/MTU updates "take effect immediately". `docs/dev/core-api.md:494` still describes the code as "An existing VLAN, bridge or bond would change". `internal/engine/wireguard_integration_linux_test.go` never applies a changed interface, and `internal/generation/wireguard_test.go` calls the realizer below the gate, so no test meets it.

### C2. The preview API now returns a file mode and a field its published schema forbids
- Reach: `default` (any preview of a configuration with an enabled WireGuard interface). Confidence: `sure` for the mismatch, `suspicion` for who breaks.
- Where: `internal/engine/openapi.json:9637-9658` (`RenderedFile`: `additionalProperties: false`, `mode` enum `0644`, `0600`, `0400`), against `internal/render/wireguard.go:140-141` (`Mode: "0640"`, `Owner: keyOwner`) and `internal/render/model.go:302-305` (`owner,omitempty`).
- What is wrong: the PR edits `openapi.json` for the new paths and collection enums but leaves `RenderedFile` alone. Each `.key` and `.psk` file in a preview carries `"mode":"0640"` and `"owner":"root:systemd-network"`.
- Consequence: a client or contract test that validates preview responses against the OpenAPI document rejects the whole preview as soon as one WireGuard interface is enabled.
- What would settle it: validate a preview response of `internal/render/testdata/wireguard.json` against `RenderedFile`.

### C3. `File.Owner` is declared as what the realizer applies, but nothing reads it
- Reach: `latent`. Confidence: `sure`.
- Where: `internal/render/model.go:304` ("the realizer gives such a file that group"), `internal/engine/applies_api.go:431` (`generation.FileEntry{Path: f.Path, Mode: f.Mode}` drops it), `internal/generation/realize.go:176-188` (ownership is derived from `Mode == "0640"` alone, always `root` plus `networkGroup()`).
- What is wrong: two facts that must agree (the owner the renderer states and previews, and the owner the realizer sets) are linked only by a comment and by the mode string. The manifest does not record an owner.
- Scenario: a later renderer emits another owner with mode `0640`, or a `0640` file for a different reader.
- Consequence: the preview shows one owner while the file on disk gets `root:systemd-network`, with no test or check that notices.

### C4. `SameRealization` cannot see pre-shared keys moving between peers
- Reach: `supported` (rebinding a reference to an existing secret name through the API). Confidence: `likely`.
- Where: `internal/config/history.go:611-613` (`p["presharedKeyRef"] = true`), `internal/config/history.go:517` (`maps.Equal(a.Secrets, b.Secrets)`, keyed by secret name), `internal/config/wireguard.go:437-454`.
- What is wrong: `realized()` replaces each peer's pre-shared key reference by `true`, and the secrets are compared as a name-to-value map over all enabled interfaces. Which peer uses which secret is in neither side of the comparison. Links keep their `secret` name in the realized form (`stripSecretViewMeta`), so they do not have this gap. For private keys the derived `publicKey` stays in the realized form and covers it.
- Scenario: peers `p1` and `p2` (both enabled, same or different interfaces) hold secrets `X` and `Y`. Save `p1 -> Y`, `p2 -> X`. Or: `p1 -> X`, `p2 -> Y`, `p3 -> X`; save `p1 -> Y`.
- Consequence: the rendered `.psk` files differ, yet the two versions compare as the same realization, so the saved head is reported as needing no apply. The tunnels keep the old pre-shared keys while the saved configuration and exported client configurations hold the new ones.
- What would settle it: a unit test of `SameRealization` on two inputs that differ only by swapped `presharedKeyRef.secret` values.

### C5. A `wg*` device made by something else is treated as Andaru's own and may be deleted
- Reach: `latent` (`supported` if an add-on creates a `wgN` device). Confidence: `suspicion`.
- Where: `internal/render/wireguard.go:54-62` (`taken` accepts any live link of kind `wireguard`), `internal/generation/realize.go:392-397` (`networkctl delete <name>`), `internal/render/nft.go:82-85` and `:100-105`.
- What is wrong: the collision check that protects other device names (`assignNames`, "an observed link of the same kind is Andaru's own from an earlier apply") is reused, but WireGuard names are chosen by the user from a small fixed range (`wg0`..`wg99`), not derived from an ID. `internal/generation/filter.go:31` says add-ons bring unmanaged tunnel interfaces.
- Scenario: an add-on or an operator already runs `wg0`; the user declares an Andaru interface `wg0`.
- Consequence: no `NAME_COLLISION` finding; networkd is handed a `.netdev` for a device it did not create, and a later key change runs `networkctl delete wg0` on the foreign tunnel. In the filter, an add-on interface of the same name in the same zone is silently merged.
- What would settle it: render with a `links.json` row `{name: wg0, kind: wireguard}` and no Andaru interface in the live generation.

### C6. A failed `networkctl delete` is only logged, and verification cannot tell
- Reach: `supported`. Confidence: `suspicion`. Marked `outside lens` for the networkd part.
- Where: `internal/generation/realize.go:392-400`, `internal/generation/realize.go:603-635` (`unmet`).
- What is wrong: `settle` logs a warning when deleting a changed WireGuard device fails and goes on to `reload`. `unmet` checks only that the `.network` is bound, `configured`, and has its static addresses, which an un-recreated device satisfies. Whether `reload` recreates a device whose `.netdev` text is unchanged (a key-only rotation) rests on networkd behaviour I did not look up.
- Scenario: key or pre-shared-key rotation where the delete fails, or where networkd does not recreate the device.
- Consequence: the apply reports success and awaits confirmation while the old key is still in the kernel (or the device is gone until the next reload), so a rotated-out key keeps working.
- What would settle it: the integration spike the PR mentions, repeated for a `.key`-only change, with `wg show wg0 public-key` before and after.

### C7. Every realizer path that lists a generation's files now fails if the `systemd-network` group cannot be found
- Reach: `latent`. Confidence: `suspicion`.
- Where: `internal/generation/realize.go:182-187` and `:195-216`; callers `internal/generation/boot.go:177`, `internal/generation/realize.go:699`, `:812`, `:994`, `internal/generation/addons.go:474`.
- What is wrong: `files()` returns an error for the whole generation when `networkGroup()` fails. Before the PR `files()` could fail only on damaged stored content.
- Scenario: early boot before `/run/systemd/netif` exists, on an image whose group is in neither `/etc/group` nor `/usr/lib/group` (or a development host).
- Consequence: `realize boot` cannot place the confirmed generation, and the last-known-good one fails the same way if it also has WireGuard; add-on verbs that read the generation fail too. The image presumably has the group, so this rests on the image, which I did not inspect beyond `image/Containerfile`.

### C8. The review screen shows raw IDs for the new collection
- Reach: `default`. Confidence: `likely`. Cosmetic.
- Where: `web/src/changes.ts:144-154` (`namedCollections`) and `:181-191` (`referencePaths`), not touched by the PR.
- What is wrong: neither list knows `vpn.wireguard`, so `zone` and `allowListenSegments` of a changed interface, and a route's `target.id` that names an interface, are shown as `zon_...`, `seg_...`, `wg_...` in the pending-changes diff. `routes` was already missing there, so part of this predates the PR.
- Consequence: an operator reviewing a change before applying sees identifiers instead of names.

### C9. An enabled route through a WireGuard interface that is not rendered disappears without a finding
- Reach: `supported`. Confidence: `suspicion`.
- Where: `internal/render/wireguard.go:66-73` and `:116`; `internal/config/routes.go:31-33` (the target only has to exist).
- What is wrong: routes with `target.kind: wireguard` are rendered only inside the interface's `.network`. When the interface is disabled, or skipped for `NAME_COLLISION`, its enabled routes are rendered nowhere and nothing reports it.
- Consequence: the saved configuration shows an enabled static route that the host does not have; traffic for it follows the default route instead of the tunnel.
- What would settle it: compare with what the segment path reports for an enabled route on an unusable link.

### C10. Each status poll starts a privileged transient unit, and its temporary files are never swept
- Reach: `default` for the cost, `latent` for the leftovers. Confidence: `likely`.
- Where: `internal/engine/socket_linux.go:311-313`, `internal/engine/runner_linux.go:69-84`, `internal/engine/wireguard_api.go:373-395`, `web/src/screens/WireGuardScreen.tsx:60` and `:192` (15 s poll), `cmd/andaru/wgstatus.go:69-78`.
- What is wrong: `GET /api/v1/status/vpn/wireguard` runs `systemd-run --wait --collect` with a fresh unit name, which starts `andaru realize wg-status` as root and then `wg show all dump`, once per request. The other callers of this runner are event-driven (cert-sync, bus tokens) or user-triggered (add-on log). The engine's `wg-status-*.json` and the helper's `.wg-status-*` files in the state directory are removed only by `defer`; unlike `cert-sync-*.json` and `addon-bus-tokens-*.json` (`internal/engine/pki_api.go:67`, `internal/engine/addon_bus.go:196`) no start-up sweep removes them after a kill or the 10 s / 20 s timeouts.
- Consequence: every open WireGuard screen adds a transient unit start and its journal lines every 15 seconds, per viewer; killed runs leave files behind in the state directory.

## 2. Inventory

Obligations: O1 no consumer depended on a changed property; O2 same job elsewhere treated consistently; O3 facts that must agree are forced to agree; O4 other settings and features; O5 shared storage and state.

| # | Altered thing | Property that differs | Consumers read | Verdict |
|---|---|---|---|---|
| 1 | `acmeSecrets` (`config/acme.go:142`) | also returns a WireGuard interface's references | `changes.go:585`, `:596` (drop on delete/replace), `acmeRefAt` (`changes.go:668`, `:1298`), `acmeView` (`views.go:392`) | O1 holds: dropped names are deleted only when no object still holds them (`changes.go:845-849`). `acmeRefAt` is positional, but `prepareWireGuard` always leaves `privateKeyRef` a map and `wireguardSecretFields` lists only present peer references, so the positional branch is not reached for WireGuard. O2 holds: `heldUnresolved` is by name for WireGuard on purpose. |
| 2 | `collections`, `idPrefixes`, `objects`, `rewrite`, `owner`, `rebaseValidation`, `resolveReferences` (`config/changes.go`) | new collection `vpn.wireguard`, nested prefix `vpn.wireguard.peers` | `changeTable`/`changeTables` (`sqlite.go`, `history.go:223`, `:460`), `schema.go:51`, `secretKind`, `secretFields`, `heldSecrets`, `viewObject`, `publicSnapshot`, `cmd/andaru/ctl.go:42-71`, `engine/config_api.go:124-135`, `engine/security.go:107-113`, `web/src/changes.ts` | O1, O2 hold in Go: every per-collection switch I found has the new case; `owner()` maps `/vpn/wireguard/N/...`; a missing table is tolerated by read-only opens. ctl does not need `wgp`: peer IDs never appear as object IDs. O2 fails in the web diff helper: C8. |
| 3 | `normalizeDeclaration` (`config/canonical.go:177`) | empty `vpn.wireguard` becomes absent | canonical-form checks (`recovery_linux.go:86`, `history.go:169`) | O1 holds: `vpn` is `omitzero` with `wireguard,omitempty`, so a declaration without VPNs keeps its bytes and hashes. |
| 4 | `checkResolvedReferences`, `heldSecrets` (`config/secrets.go`) | enabled WireGuard interfaces now block an apply while unresolved; their secrets count as used | `realizationInput` (apply, preview, `realizes`), `publicSnapshot` unused-secret list, restore rebinding (`restore_linux.go:299-310`), recovery check (`recovery_linux.go:114`) | O1, O2 hold: same treatment as link passwords; disabled interfaces and peers are exempt in both `unresolvedWireGuard` and `realizedWireGuardSecrets`. |
| 5 | secret kind `wireguard` (`secretKind`, `KeptDeclaration`) | new kind written to `secrets.db` and backups | `secret-schema.json:19`, `backup-secret-schema.json:16`, `validateSecrets` (`secrets.go:101`), kind checks at `changes.go:633`, `:860`, `restore_linux.go:308` | O3 holds: both schemas already list the kind; the kept copy now writes the kind the collection expects, so the restore kind check passes. |
| 6 | `RealizationInput.Secrets` (`history.go:726`) | now holds WireGuard private and pre-shared keys | `render.Network` (apply, preview), `SameRealization`, `writeRecovery` (`engine/config_api.go:569-576`), `LANClosure` | O1: `writeRecovery` now stores the enabled interfaces' keys in the kept recovery copy; `KeptDeclaration` was changed to match and says so, so intended. `SameRealization`: C4. |
| 7 | `realized()` (`history.go:593-632`) | `vpn` reduced to enabled interfaces and peers; names, descriptions and key references removed | `SameRealization` only | O1 fails for pre-shared keys: C4. Private keys are covered by `publicKey`. Disabled-only versus absent compares equal, as intended. |
| 8 | `KeptDeclaration` (`lan_closure.go:257-297`) | keeps `vpn`, rewrites key views to references | `reset/reset_linux.go:319` then `Restore` and `checkAllWireGuardKeys` | O1 holds: a held key is resolved and its stored `publicKey` matches; a key the copy lacks belongs to a disabled interface or peer, which does not block the apply. O2: `notifications`, `pki`, `acme` are dropped, `vpn` is kept on purpose with the reason stated. |
| 9 | `prepareRestoration` (`restore_linux.go:328`) | WireGuard keys checked beside PKI keys | restore from backup and from kept copy | O2 holds: same branch and same exemption (`ownSecrets`) as PKI. |
| 10 | `acmeView` traversal (`views.go:398-415`) | walks arrays by index | ACME accounts and orders, WireGuard | O1 holds: map-only paths behave as before; a miss still leaves the object untouched. |
| 11 | `routeTargets` (`config/routes.go:31`) | `wireguard` is now a valid target | `validateRoutes`, `pointToPoint` (already listed `wireguard`), `render.routes`, `RoutesScreen.tsx` | O3 holds for validation and UI (gateway hidden and refused). O4: route on a disabled or colliding interface, C9. |
| 12 | `render.File` gains `Owner`; new mode `0640` (`render/model.go`, `render/wireguard.go:140`) | new field and new mode value in every consumer of rendered files | `applies_api.go:430-432`, `apply_gates.go:108-132`, `preview_api.go`, `openapi.json` `RenderedFile`, `cmd/andaru/realize.go:345-349` (kept-LAN render, no VPN there), `generation/store.go` `modeFor` | O1 fails for the published schema: C2. O3 fails: C3. `Real()` is what reaches the generation, so key files hold real keys. |
| 13 | Rendered file set: new `50-andaru-wgN.netdev`, `.network`, `.key`, `-<peer>.psk` | more files under the `50-andaru-` prefix; a `.netdev` whose content changes in normal use | `apply_gates.go:128-132`, `generation/store.go:77-118`, `settle` device removal (`realize.go:402-411`), `unmet`, `connected` (kinds `""` and `ppp` only), `dropStaleIPv6`, `prefixes.go:43`, `offloads.go:43`, `host/realizer_linux.go:96`, catch-all (`Name=en*`) | O1 fails at the gate: C1. Others hold: the store regex and the schema pattern admit the same names (`wg0`..`wg99`, `wgp_<uuid>`); removal of a dropped interface is handled by the generic `.netdev` rule; globs match only `.network` and `.link`; foreign-file detection exempts the prefix. |
| 14 | `Realizer.files()` (`realize.go:170-190`) | may now fail on group lookup; sets uid 0 and a gid | `Boot`, `Activate`, `restorable`, add-on verbs | C7. |
| 15 | `place()` / `writeAtomic` to `writeAtomicOwned` (`realize.go:274-281`, `store.go:155-183`) | chown happens on the temporary file before the rename | Kea files (the only earlier owned files), every `writeAtomic` caller | O1 holds: `writeAtomic` keeps its behaviour through a nil hook; a chown failure now leaves the old file in place and the deferred cleanup removes the temporary one. |
| 16 | `settle()` gains `recreateWG`; `changedWireGuard` (`realize.go:330-400`) | deletes devices before the reload; reads `/run` before `place` | `Activate` (forward and restore), `Rollback`, `Teardown` | O1: each caller computes the list before `place`, against what is on disk at that moment, which is right. Teardown's `to` has no WireGuard, so the list is empty and the generic removal handles it. Forward use is cut off by C1; failure handling, C6. |
| 17 | `nft.go` zone sets and input chain (`:82-85`, `:172`, `:262`) | WireGuard names join `segmentZone` and `zones`; new input lines; `/vpn` source | add-on interface conflict check (`:100-105`), zone sets used by rules and NAT (`nat.go:167`, `:336-345`), `uplinks` set (always defined, `:112`) | O1 holds: sets are by interface name, so NAT and rules by zone include the tunnel, which is what a zone means. Foreign device of the same name: C5. O4 holds: without a management segment an enabled interface is an error finding. |
| 18 | `render.Network` order (`render.go:55`) | `wireguard()` runs before `virtualAddresses` and `filterChains` | shared renderer state (`r.name`, `r.usable`, `r.result`) | O5 holds: `wireguard()` only appends files and findings; `secretFile` sorts its own `sources` slice. |
| 19 | Engine routing (`engine/api.go:189`), capability table (`security.go`), `socket_linux.go` | new prefixes ahead of the configuration handler | `/api/v1/config/...` routing, `TestStatusRoutesNeedStatusRead` | O1 holds: `/api/v1/vpn/wireguard/` and the exact status path shadow nothing existing; config routes for the collection go through the generic handler with `configuration.*`. |
| 20 | `andaru realize` verb table (`cmd/andaru/realize.go`) | new verb outside the generations lock | `runner_linux.go` argv builder, factory-reset retry list, sibling path check (`addon_realize.go:153`) | O2 holds: same path rule as `addon-log`; output is replaced by rename instead of written in place, both safe for a root engine. Cost and leftovers: C10. |
| 21 | Web `api.ts` `requestBlob` to `requestRaw`; `RoutesScreen` now loads WireGuard interfaces; `Shell` nav | routes screen depends on one more request; shared download helper generalised | `createBackup` and other `requestBlob` callers, role-gated navigation | O1 holds: `requestBlob` wraps the same code path; both requests need `configuration.read`; `WireGuardScreen` gates each call on its own capability. |

## 3. Outside my lens, and not checked

Outside my lens (one line each):
- `engine/wireguard_api.go:245-290`: the exported client configuration uses the peer's `allowedIps` as `Address` and the interface's subnets as `AllowedIPs`; a peer that routes a site prefix gets that prefix as its own address.
- `engine/wireguard_api.go:259-274`: the audit record names the interface, not the peer whose pre-shared key was exported.
- `config/wireguard.go:124`: a pre-shared key written as `{}` for a peer ID that does not exist in the stored interface is silently dropped.

Not checked:
- Nothing was executed; no test was run.
- systemd-networkd behaviour (recreating a deleted netdev on `reload`, `RequiredForOnline`, group needed to read `PrivateKeyFile`) was not looked up; C6 and C7 rest on memory there.
- `web/src/screens/WireGuardScreen.tsx`, `web/src/qr.ts` and the new test files were only skimmed for calls into changed code.
- `internal/config/schema.json` definitions `wireguardWrite`/`Stored`/`View` were not compared field by field with the Go struct tags.
- `internal/netplane` (other-firewall drivers and the zone model at `driver/andaru/andaru.go:172`) was not followed; it lists zone members by segment only.
- Man pages and `docs/dev/core-api.md` were read only where C1 cites them.
