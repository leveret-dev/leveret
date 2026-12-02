# andaru#263, lens `sibling-parity`: discovery report

Pre-walk subagent ran and its list was used. Nothing was executed; all verdicts come from reading the `pr` tree.
Paths are relative to the checkout.

## 1. Candidates

### C1. Peer index in validation paths is the sorted index, not the client's
- Reach: `default`. Confidence: `likely`.
- Where: `internal/config/wireguard.go:386,393` (`checkWireGuardKeys`), `internal/config/secrets.go:216`
  (`heldSecrets`), consumed at `internal/config/changes.go:845-866,886` through `rebaseValidation`
  (`changes.go:1208-1216`). Sorting happens at `internal/config/wireguard.go:341`; new peer IDs are random
  (`wireguard.go:113`).
- What is wrong: `validateWireGuard` runs before normalization, so its `/peers/N/...` paths use the client's order.
  The later checks run on the normalized declaration, where peers are sorted by ID. `rebaseValidation` rewrites only
  the object part of the path and copies the tail `/peers/N/...` unchanged. Every sibling collection has only named
  secret fields (`/keyRef`, `/accountKeyRef`, `/password`), so this is the first member whose tail holds an index.
- Scenario: replace an interface with peers `[existing A, new B]`, where B sets a pre-shared key that is not 32 bytes
  (or names a secret of another kind, or one that does not exist). B gets a random `wgp_` ID. When it sorts before A,
  the error says `/value/peers/0/presharedKeyRef`, which is A in the request.
- Consequence: an API or `andaru ctl` client is told the wrong peer is invalid. The web UI drops the index
  (`WireGuardScreen.tsx:1081`), so it shows the message on whichever peer is being edited.
- Reasoning: same error condition, different path meaning, depending on which check found it (obligation 4).
- Would settle it: a batch with two peers and a bad PSK on the one whose ID sorts second in the request order.

### C2. Zones screen does not count WireGuard interfaces as users of a zone
- Reach: `default`. Confidence: `sure` on the omission, `likely` on the consequence.
- Where: `web/src/screens/ZonesScreen.tsx:42-64` (`zoneUses`), used for the list at `:313` and as delete blockers at
  `:321`. The snapshot type already carries `vpn.wireguard` (`web/src/types.ts:872`).
- What is wrong: `zoneUses` enumerates segments, rules, port forwards and 1:1 NAT. The change makes a WireGuard
  interface a zone member (`internal/render/nft.go:82-85`, `internal/config/wireguard.go:236`) but does not add it
  here.
- Scenario: create a zone `vpn`, bind `wg0` to it, open Firewall, Zones, delete `vpn`.
- Consequence: the zone is shown as unused and the delete is offered with no blockers. The engine then refuses it
  (`Unknown zone.` at `/vpn/wireguard/N/zone`, rebased to the delete), and the operator gets a generic failure
  instead of the list of uses the screen gives for every other member.
- Note: add-on interfaces are missing from `zoneUses` too, before this change.

### C3. Review screen shows raw IDs for a WireGuard interface's references
- Reach: `default`. Confidence: `sure` on the omission.
- Where: `web/src/changes.ts:140-150` (`namedCollections`), `:183-190` (`referencePaths`).
- What is wrong: `referencePaths` has no `vpn.wireguard` entry for `zone` and `allowListenSegments`, and
  `namedCollections` has no `vpn.wireguard`, so a route's `target.id` naming an interface cannot be resolved either.
  The engine side got its entry (`internal/config/changes.go:1083-1085`).
- Consequence: in Review and apply, a WireGuard change shows `zon_...` and `seg_...` instead of names, unlike
  segments, rules and NAT.
- Note: `routes` is absent from both tables too, before this change.

### C4. `wg-status` writes its output file differently from its sibling `addon-log`
- Reach: `latent`. Confidence: `suspicion`.
- Where: `cmd/andaru/wgstatus.go:45-78` against `cmd/andaru/addon_realize.go:153-201`; engine side
  `internal/engine/wireguard_api.go:373-394` against `internal/engine/addons_api.go:916-930`.
- What is wrong: `addon-log` opens the engine's file with `O_NOFOLLOW` and no `O_CREATE`, requires it to be a
  root-owned `0600` regular file, writes in place and syncs. `wg-status` does an `Lstat` (not held), accepts any
  regular file whatever its owner or mode, creates a temporary file and renames it over the path, creates the file
  when it does not exist, and does not sync. `securefs.CheckAncestors` is skipped when not root, although the verb
  already refuses non-root.
- Scenario: the engine's 20 s wait ends (`wireguardStatusWait`) and its `defer os.Remove(path)` runs while the
  transient unit is still alive; the helper then renames its result into place.
- Consequence: a stray `wg-status-*.json` stays in the state directory with nobody to remove it; `addon-log` would
  fail on the missing file instead. A `.wg-status-*` temporary file is also left when the helper is killed between
  create and rename.
- Would settle it: whether `systemd-run --wait` kills the unit when the engine's context ends.

### C5. Routes screen: the WireGuard target is not tested, the segment target is
- Reach: `default`. Confidence: `sure`.
- Where: `web/src/screens/RoutesScreen.test.tsx` (the diff adds only three empty `/api/v1/config/vpn/wireguard`
  stubs) against `web/src/screens/RoutesScreen.tsx:299-470` (target kind switch, gateway hidden for point-to-point,
  default kind when there are no segments, `Select a WireGuard interface.`).
- Consequence: about 100 changed lines of the route editor can regress with every test green.

### C6. A WireGuard `.network` lacks lines every segment `.network` has
- Reach: `default`. Confidence: `suspicion`.
- Where: `internal/render/wireguard.go:110-128` against `internal/render/networkd.go:134-137` and the segment files
  in `internal/render/testdata/wireguard.golden` (`[Link] RequiredForOnline=no`, `IPv6AcceptRA=no`, `LLDP=no`).
- What is wrong: the WireGuard file has only `Address=` and forwarding. The PR body gives a reason for
  `RequiredForOnline` (a spike), and none for `IPv6AcceptRA`.
- Consequence if real: `systemd-networkd-wait-online` counts `wg0`, and networkd keeps its default router
  advertisement handling on it, where every other Andaru interface states both.
- Would settle it: boot with an enabled interface whose key file is unreadable, and read networkd's state for `wg0`.

### C7. Writes to `vpn.wireguard` need no VPN capability, unlike the other key-holding collections
- Reach: `hostile`. Confidence: `suspicion` (the design text allows it).
- Where: `internal/engine/security.go:107-113`, `internal/engine/config_api.go:329-338`.
- What is wrong: `pki.*` and `acme.*` writes need `certificates.manage`, on their own paths and inside
  `/api/v1/config/changes`. `vpn.wireguard` writes need only `configuration.write`, while generating a key pair
  needs `vpn.control`. The spec says config CRUD stays under `configuration.*` (design doc line 273), so this is a
  stated difference; ACME and PKI do not follow that sentence.
- Scenario: a custom role with `configuration.write` and without `vpn.control` replaces an interface's private key
  or adds itself as a peer.
- Consequence: `vpn.control` does not limit who can grant VPN access or rotate keys; it limits only the key
  generator and the `.conf` export.

### C8. The kept recovery copy now holds WireGuard private and pre-shared keys (`outside lens`)
- Reach: `default`. Confidence: `suspicion`.
- Where: `internal/config/history.go:726` (`realizedWireGuardSecrets` fills `RealizationInput.Secrets`),
  `internal/engine/config_api.go:567-589` (`writeRecovery` stores those secrets), `internal/config/lan_closure.go:260-297`.
- What is wrong: the same function states for its siblings "Nor does it hold private keys" and deletes `pki` and
  `acme`. WireGuard keys are kept on purpose ("keeps WireGuard up"), in plain text beside the links' passwords.
- Consequence: anyone who can read `recovery.json` can impersonate the firewall's tunnel endpoint and decrypt with
  the PSKs. Not probed further: the file's mode and location were not read.

## 2. Inventory

### Family A: configuration collections (siblings: `routes`, `acme.accounts`, `acme.orders`, `pki.*`, `links`)

| Place that enumerates the family | `vpn.wireguard` present | Verdict |
| --- | --- | --- |
| `config/changes.go` `collections`, `idPrefixes`, `objects`, `rewrite`, `owner`, `rebaseValidation` name branch | yes | holds |
| `config/changes.go` `resolveReferences` (`zone`, `allowListenSegments`; route `target.id` already generic) | yes | holds |
| `config/sqlite.go` DDL, `changeTables`, `changeTable` | yes | holds; same shape as `routeDDL` |
| `config/schema.go` object map, `safePointer` field list | yes, all new field names | holds |
| `config/schema.json` stored, view, write, three operation enums | yes (3445, 3471, 3500) | holds |
| `config/canonical.go` normalize | yes | holds |
| `config/secrets.go` `heldSecrets`, `secretKind`, `secretFields`, apply gate | yes | holds; kind check at `changes.go:853` covers it through `heldSecrets` |
| `config/secret-schema.json`, `backup-secret-schema.json` kind enums | `wireguard` already listed | holds |
| `config/acme.go` `acmeSecrets` (drop on delete and replace), `views.go` `acmeView` | yes | holds; `acmeRefAt` positional path is never reached for an absent peer key |
| `config/restore_linux.go` unresolved marking, kind check, key check | yes | holds; key check skipped for `ownSecrets`, same as PKI |
| `config/history.go` `realized`, `realizationInput` | yes | holds; a secret renamed with the same value counts as a change (map keyed by name), as for links |
| `config/lan_closure.go` kept copy | yes | see C8 |
| `config/routes.go` `routeTargets` | yes | holds |
| `engine/config_api.go` path switch, `engine/security.go` capability rows | yes | holds for presence; see C7 |
| `engine/openapi.json` paths and the two collection enums at 9181, 9381 | yes | holds; the enums at 1193 and 1602 are the single-segment `{collection}` path parameter, where a two-segment path does not belong (pre-walk's "likely defect" dismissed) |
| `cmd/andaru/ctl.go` `objectIDPattern`, `collections`, `validChanged`; `help.go`; man pages | yes | holds |
| `docs/dev/core-api.md` | yes | holds |
| `web/src/changes.ts` `namedCollections`, `referencePaths` | no | C3 |
| `web/src/screens/ZonesScreen.tsx` `zoneUses` | no | C2 |
| `web/src/Shell.tsx` titles, navigation, screen map; `api.ts`; `types.ts` | yes | holds |

Jobs grid for the member:

| Job | Verdict |
| --- | --- |
| Validate input | holds: duplicate ID, name, references, as `validateRoutes`; error paths differ by check, C1 |
| Keep an omitted secret on replace | holds: `prepareWireGuard`, by peer ID |
| Refuse a new unresolved reference | holds: `changes.go:658`, by name |
| Drop unused secrets | holds: `droppedKeys` through `acmeSecrets` |
| Block apply while unresolved | holds: enabled interfaces and peers only, stated in the comment |
| Capability for writes | differs from PKI and ACME, stated in the spec: C7 |
| Tested | `wireguard_test.go` covers canonical form, validation, keys, references, unresolved apply, same realization, kept copy; error path index not pinned (C1) |

### Family B: rendered interfaces and zone members (siblings: segments on links, add-on interfaces)

| Job | Verdict |
| --- | --- |
| Joins its zone's set | holds: `nft.go:82-85`, before add-on conflict check |
| Name collision finding | holds: `wireguard.go:71`; derived link names cannot start with `wg`, add-ons may not use the prefix (`addon/manifest.go:1094`) |
| Needs management | holds: `nft.go:49` |
| Static routes through it | holds: shared `r.routes(kind, id)` |
| Listen rule scoped to segments | holds: same segment-to-name lookup as `acmeHTTP01` |
| Outbound NAT | holds: masquerade is by `oifname @uplinks`, not per segment |
| `.network` contents | C6 |
| Secret file shown redacted | holds: `Secret: true`, golden shows both forms |

### Family C: generation file kinds (siblings: networkd files, pppd options, add-on secrets and certificates)

| Job | Verdict |
| --- | --- |
| `allowed`, `modeFor`, mode switch in `files()` | holds: `0640` handled in all three |
| Owner applied before rename | holds: `writeAtomicOwned` |
| Removed when gone, device deleted | holds: `.netdev` loop in `settle`; teardown test |
| Every `settle` caller passes changed devices | holds: activate, restore, rollback, teardown |
| `place` callers without `settle` (boot, disaster boot) | holds: they place from nothing |
| Globs over `50-andaru-*.network` (`prefixes.go:43`, `realize.go:721`) | holds: file name equals device name |

### Family D: realize verbs that write a file for the engine (siblings: `addon-log`, `cert-sync`, `addon-bus-tokens`)

| Job | Verdict |
| --- | --- |
| Listed in `want`, path check, factory-reset list, usage, man page | holds |
| Output file handling | C4 |
| Unit naming per run | holds: `runner_linux.go:75` |

### Family E: engine status and action endpoints (siblings: ACME status, PKI generate)

| Job | Verdict |
| --- | --- |
| Method check with `Allow`, error envelope | holds |
| Capability row per path and method, contract test list | holds |
| `Cache-Control: no-store` on key material | holds |
| Audit of key export | holds: intent before read, failure recorded |

### Family F: web screens for a collection (sibling: `RoutesScreen`)

| Job | Verdict |
| --- | --- |
| Capability gating of write and control actions | holds: `canWrite`, `canControl`, `canReadStatus`, `canReadConfig` |
| Conflict (404, 412) reload, session lost, `onSaved` | holds |
| Tests | WireGuard screen: two broad tests; route editor's WireGuard target: none, C5 |

## 3. Outside my lens

- `internal/generation/realize.go:390-394`: a changed interface is deleted before `networkctl reload`, so every peer of
  that interface drops for the reload, also when only one peer changed.
- `internal/config/wireguard.go:229`: `listenPort` is unique only among WireGuard interfaces; nothing compares it with
  other UDP listeners or port forwards.

## Not checked

- `web/src/qr.ts` and its test.
- `internal/engine/wireguard_integration_linux_test.go` contents (whether `statusView` and `peerConfig` are pinned).
- Whether the Interfaces screen lists uses of a segment the way the Zones screen lists uses of a zone.
- The remaining 300 lines of the `RoutesScreen.tsx` diff beyond the parts cited.
- Netplane drivers (untouched by the diff).
- Nothing was run.
