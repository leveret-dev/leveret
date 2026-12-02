# andaru#263, lens `cleanup`: discovery report

Checkout: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/andaru-263`, `git diff base pr`. Nothing was run; every verdict is from reading and `git grep`.
Pre-walk subagent ran and delivered `prewalk-cleanup.md`; its entries 1, 2, 3, 8, 9 are confirmed below (C1, C17, C16, C19), the rest were checked and are in the inventory.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| C1 | default | sure | `internal/render/model.go:304-305`, `internal/render/wireguard.go:41,140` | `File.Owner` and `keyOwner` are written and never read by production code. The field comment says "the realizer gives such a file that group", which is false. | Any render with an enabled WireGuard interface. | A reader or later author trusts `Owner` to drive ownership. Ownership is in fact decided by `Mode == "0640"` in `internal/generation/realize.go:182-187` and by path in `store.go modeFor`. A future 0640 file with another owner, or an `Owner` on another mode, is silently ignored. The JSON preview also carries an `owner` key nothing consumes. | `git grep '\bOwner\b'` over `internal/`, `cmd/`, `web/src`: only `render_test.go:67` and `wireguard_test.go:19` read it. |
| C2 | default | likely | `internal/engine/apply_gates.go:128-132` (unchanged), `internal/generation/realize.go:330-388` (`changedWireGuard`), `docs/dev/core-api.md:494` | The pre-existing apply gate `NETDEV_CHANGE_UNSUPPORTED` refuses any apply whose rendered `.netdev` differs from the live one. The WireGuard `.netdev` holds `ListenPort=`, `MTUBytes=` and every `[WireGuardPeer]`. The PR adds delete-and-recreate for changed `wg*` devices but leaves the gate that makes it unreachable. | Apply an interface, then add, remove or edit an enabled peer (or change port or MTU) and apply again. | The apply is refused with "Remove it in one apply and add it again in the next", contrary to the PR body ("peer revocations, key rotations, and port/MTU updates take effect immediately"). The `.netdev` half of `changedWireGuard` is dead on the forward path; only `.key`/`.psk` content changes reach it. The doc row at `core-api.md:494` still says "An existing VLAN, bridge or bond would change". Either the gate is superseded for `wg*` and must be narrowed, or the recreate code is unneeded for `.netdev`. | Gate code read in `pr`; it has no kind exemption and `apply_gates.go` is not in the diff. Settle: run an apply that adds a peer to a live interface against the engine, or read `applies_api.go:85` to confirm `LiveFiles` includes `50-andaru-wg0.netdev`. |
| C3 | default | sure | `internal/generation/ownership.go:221` | `recreateWG := r.changedWireGuard(set, keep)` in `Teardown` always returns nil: `keep` is `[]placed{catchAll}`, which holds no `wg*` `.netdev`, and the function only reports devices present in both sets. | Every factory reset. | A dead computation and a dead argument on the teardown path; it reads as if teardown recreated tunnels. | `changedWireGuard` loops `for name := range toNetdev` and `toNetdev` is empty here. |
| C4 | default | sure | `internal/generation/wgstatus.go:30` (`WireGuardPeerRuntime.AllowedIPs`), parsed at `:82-85` | Value written, serialised into the status file, never read. | Every status request. | Parsing and file bytes for a field `statusView` (`internal/engine/wireguard_api.go:349-360`) drops. | `git grep '\.AllowedIPs'` in `internal/engine` finds only the saved peer's field in `peerConfig`. |
| C5 | default | sure | `internal/config/wireguard.go:465-472, 483-486` | `WireGuardInterface.Name`, `WireGuardInterface.Enabled`, `WireGuardPeer.PresharedKey` and `WireGuardPeer.Unresolved` are filled and never read. | Every status or export request. | Unused public surface. The export path decides PSK availability by a second store read (`WireGuardPresharedKey`), so the two flags describe a check done elsewhere. | `git grep 'iface\.(Name\|Enabled)\|\.Unresolved\|PresharedKey\b' internal/engine/wireguard_api.go`: no reader. `Enabled` on the peer is read (`:362`). |
| C6 | default | sure | `internal/engine/wireguard_api.go:131-195` (`formatClientEndpoint`) vs `internal/config/wireguard.go:154-195` (`validEndpointHost`, `validEndpoint`) | The same host and port grammar is written twice: space/control/format rejection, canonical port 1 to 65535, zone and 4in6 rejection, bracket rule, and the DNS label loop character for character (`config/wireguard.go:166-176` and `engine/wireguard_api.go:183-193`). | A rule changes in one copy. | A stored peer endpoint and an export endpoint override accept different strings. | Both read in full. One exported validator in `config` (host with optional port) would serve both. |
| C7 | default | sure | `internal/config/wireguard.go:155-161` | Inside `validEndpointHost` the `netip.ParseAddr` branch, the `len(host) == 0` test and the leading/trailing-dot test cannot fire: its only caller `validEndpoint` (`:191-194`) returns for every parsable address and for empty hosts first, and the label loop already rejects empty labels. | None reaches them. | Dead branches that read as live rules ("bracketed iff IPv6 when bracketed" in the comment describes the caller). | Single caller confirmed by grep. |
| C8 | default | sure | `internal/engine/wireguard_api.go:207` and `:242` | `formatClientEndpoint` is called twice per export: first with the constant `51820` only to validate, then with the real port. | Every export. | A throwaway call with a magic port; the validation result does not depend on the port. | Loading the interface first, or splitting validate from format, removes one. |
| C9 | default | sure | `cmd/andaru/wgstatus.go:56-60` | `if os.Geteuid() == 0 { securefs.CheckAncestors(stateDir) }` is always true in production: `wgStatusVerb` returns at `:22` unless root. The condition exists so `wgstatus_test.go` can call `writeWireGuardStatus` unprivileged. | A non-root caller of `writeWireGuardStatus` (tests only). | Production code carries a test-only bypass of a security check. The sibling `writeAddonLogOutput` (`cmd/andaru/addon_realize.go:158`) checks ancestors unconditionally. | Read both functions. |
| C10 | default | sure | `cmd/andaru/wgstatus.go:27-36` vs `cmd/andaru/realize.go:59-76` | The `run` closure (10 s timeout, `Output()`, `ExitError` wrapping with stderr) is a copy of the one inside `newRealizer`. | A change to the runner (timeout, error format). | Two runners drift. | Text is identical apart from the systemctl special case. |
| C11 | default | sure | `cmd/andaru/wgstatus.go:46` vs `cmd/andaru/realize.go:134-137` | `filepath.IsAbs(outPath) \|\| filepath.Clean(outPath) != outPath` is checked twice on the only production path: `realizeCommand` already refuses it for `wg-status`. | None; second check cannot fail. | Redundant guard (the `Dir(outPath) != stateDir` part is the needed one). Same shape pre-exists in `writeAddonLogOutput`, so this follows a local habit. | Read both. |
| C12 | default | sure | `internal/generation/realize.go:64-65, 198-200` (`networkGID`) | Test-only seam in production struct. The function it bypasses already honours `r.Root` for `/run/systemd/netif`, `/etc/group` and `/usr/lib/group`, so a test can supply the group through files. | Tests only (`wireguard_test.go:44,111,169`). | A second way to fake the same thing; the real lookup (the part with the `Gid != 0` guard and nss-altfiles parsing the PR body lists as tested) can be skipped by the seam. | Precedent `keaUID` exists, so the convention allows it; still a seam with no production user. |
| C13 | default | sure | `internal/generation/realize.go:297-325` (`wireguardOwner`) vs `internal/generation/store.go:79` (`wireguardKey` regexp) | Two parsers for the same file names in one package: the regexp accepts `wg0`..`wg99` with `.key` or `-wgp_<uuid>.psk`; `wireguardOwner` re-derives the device by suffix and first `-`, and accepts any `wg` prefix. Its comment says "(wg0..wg99)" but the code does not check that. | A file `50-andaru-wgfoo.netdev` (accepted by `ownPath`). | The two definitions of "a WireGuard file" differ; one capture group on the existing regexp (plus `.netdev`) would give the device name. | Read both. |
| C14 | default | sure | `internal/config/acme.go:140-152` (`acmeSecrets`), `internal/config/views.go:383-419` (`acmeView`) | Both functions now handle `*wireguardInterface` but keep ACME names; `viewObject` dispatches WireGuard to `acmeView`. Only the comments were updated. | Reading the code. | Names describe the state before the change. | Diff hunks. |
| C15 | supported | likely | `web/src/screens/RoutesScreen.tsx:321` and `:322-325` | `isPointToPoint` tests `targetKind === 'ipsec'`, and `kindOptions` keeps entries "or when `targetKind` is that kind". No input makes `targetKind` `ipsec`: the selector only offers `segment` and `wireguard` (`:455`), and the server has no `ipsec` targets (`internal/config/routes.go:27-34`). | None today. | A branch for a kind the change does not add. For an existing `ipsec`/`openvpn` route the modal would list segments as targets, so the branch does not make that case work either. | Read the component and `routeTargets`. |
| C16 | default | sure | `web/src/screens/WireGuardScreen.tsx:92-97` vs `web/src/screens/AcmePanel.tsx:119-124` | `newSecretName` is a verbatim copy. `buildSecretWrite` (`:99`) repeats `secretWriteIfSet` (`AcmePanel.tsx:126`) with a `{}` fallback. | A change to secret naming. | Two generators for secret names. | Both read. |
| C17 | default | sure | `internal/config/wireguard_test.go:21` (`wgKey`) and `internal/engine/wireguard_integration_linux_test.go:26` (`wgTestKey`); `internal/config/wireguard_test.go:259` (`slicesIndex`) | The key helper exists twice, byte for byte. `slicesIndex` wraps what `slices.IndexFunc` does in one line, and reuses the name of a different helper in `internal/render/dhcp6_delegated_test.go:75`. | n/a | Test helper duplication. | grep. |
| C18 | default | sure | `internal/config/wireguard.go:142` (`WireGuardPublicKey`), `internal/generation/wgstatus.go:13` (`WireGuardOnline`), `:40,49` (`ReadWireGuardStatus` vs `ParseWireGuardDump`) | `WireGuardPublicKey` is exported but its only callers outside `config` are tests (`engine/wireguard_api_test.go:34`, `wireguard_integration_linux_test.go:81`); the engine derives its key pair with `crypto/ecdh` directly (`wireguard_api.go:96-104`). `WireGuardOnline` is exported and used only at `wgstatus.go:86`. `ParseWireGuardDump` is exported and called only by `ReadWireGuardStatus` and tests. | n/a | Exported names with no production user outside their package. | grep. |
| C19 | default | sure | `web/src/screens/WireGuardScreen.tsx:61` vs `internal/config/schema.json:6335`; `:80-86` `nextListenPort` | `wgIfnamePattern` restates the schema pattern in the client (the server already returns a field error for `/ifname`). | Rule changes on one side. | Two copies of the name rule. Low weight: the web UI validates other forms locally too. | Both read. |
| C20 | default | suspicion | `internal/config/changes.go:211` | `idPrefixes` gains `"vpn.wireguard.peers": "wgp"`, a key that is not a collection (`collections` at `:194` has no such entry). The map is documented as "by collection" and `changes.go:121` uses it to validate IDs per collection. | A caller passes `vpn.wireguard.peers` as a collection to `NewID` (exported) or the ID check. | A pseudo-collection becomes valid for ID allocation and prefix checks though nothing can store it. | Settle: read `changes.go:115-125` and callers of `NewID` to see whether a non-collection key can reach a store path. |
| C21 | default | suspicion | `internal/generation/wgstatus.go:11-13` vs `internal/netplane/driver/opnsense/opnsense.go:30` (`wgOnlineAge`) | A second "handshake recent enough to count as online" constant. | n/a | Two thresholds for the same notion in one binary. They serve different subsystems (own kernel vs remote OPNsense), so sharing may not be wanted. | Compare the two values and decide whether one definition is intended. Outside the diff's packages. |
| C22 | default | sure | `internal/engine/wireguard_api.go:75-93` (`decodeBody`) | A new generic strict-JSON body decoder with a generic name sits in the WireGuard file. `applies_api.go:336` and `backup_api.go:592` each already build a `DisallowUnknownFields` decoder over `readRequestBody`. | n/a | A third strict decoder in the package, named as if shared but used by two WireGuard handlers only. | grep `DisallowUnknownFields`; I did not diff the three bodies line by line. |
| C23 | default | sure | `internal/render/wireguard.go:10-13` (`wireguardRef`) vs `internal/render/model.go:35-38` | A second `{Secret, Unresolved}` reference type in the package; the link password already has that shape (anonymous struct). | n/a | Same shape declared twice. Minor. | Read both. |
| C24 | supported | sure | `web/src/qr.ts` (416 lines) | A full hand-written QR encoder (Reed-Solomon, masks, penalty scoring, version bits) is added for one modal. The stated need is "zero-dependency, strict CSP". No QR code existed before (`git grep -i qr web/` on `base`: none), so nothing is duplicated; the question is proportion. | n/a | 416 lines of codec to own and test. `versionBits` and the version-information drawing exist only for versions 7 and up; a peer `.conf` is a few hundred bytes, so whether those versions are reachable depends on the error-correction level chosen. | Settle: compute the largest `.conf` the export can produce and the version it needs at the level `encodeQr` uses. Not done. |

## 2. Inventory

Obligations: O1 used, O2 nothing superseded remains, O3 exists once, O4 no test-only production code, O5 paid for by a stated need, O6 diff holds only the change. "ok" with the reason; candidate numbers where not.

### Added units (production)

| Unit | Users found | O1 | O3 | O4 | O5 |
|---|---|---|---|---|---|
| `cmd/andaru/wgstatus.go` `wgStatusVerb`, `writeWireGuardStatus`, `wgStatusFilename` | `realize.go:169`; engine `socket_linux.go:311` | ok, reached from `realize wg-status` | C10, C11 | C9 | ok: privileged `wg show` for an unprivileged engine, same shape as `addon-log` |
| `realize.go` verb table, path check, factory-reset list entries | `realizeCommand` | ok | ok | ok | ok |
| `help.go`, man pages, `ctl.go` collection and ID pattern | `ctlOperation`, `validChanged`; `main_test.go` | ok | ok, each list is the existing per-file list | ok | ok |
| `config/wireguard.go` types `vpnSettings`, `wireguardInterface`, `wireguardPeer` | `model.go:375`, whole file | ok, every field is validated or rendered | ok; render has its own decode structs as every collection does | ok | ok |
| `defaultWireGuardMTU` | `canonicalizeWireGuard` | ok | ok | ok | ok |
| `(*wireguardInterface).secrets`, `wireguardSecretFields` | `acme.go:149`, `secrets.go:215,284`, `changes.go:1296` | ok | ok: typed vs raw-map form, same split as ACME | ok | ok |
| `prepareWireGuard` | `changes.go:613` | ok | ok | ok | ok: keep-by-peer-ID semantics are in the spec text |
| `wireguardKey` (config func) | validate, check keys, `WireGuardPublicKey` | ok | ok (the same name is also a regexp in `generation/store.go`, different package) | ok | ok |
| `WireGuardPublicKey` | `checkWireGuardKeys`; tests in engine | ok | ok | C18 | ok |
| `validEndpointHost`, `validEndpoint` | `validateWireGuard:311` | C7 | C6 | ok | ok |
| `validateWireGuard` | `schema.go:141` | ok | ok | ok | ok; several checks repeat `schema.json` constraints, as the other validators do |
| `canonicalizeWireGuard` | `canonical.go:183` | ok | ok | ok | ok |
| `checkWireGuardKeys(derive)`, `checkAllWireGuardKeys` | `changes.go:886` (true), `restore_linux.go:328` (false) | ok, both values of `derive` have a caller | ok | ok | ok |
| `unresolvedWireGuard`, `realizedWireGuardSecrets` | `secrets.go:146`, `history.go:726` | ok | ok | ok | ok |
| `WireGuardInterface`, `WireGuardPeer` (exported views) | `engine/wireguard_api.go` | C5 for four fields | ok | ok | ok |
| `ErrPresharedKeyUnavailable`, `Store.WireGuardInterfaces`, `Store.WireGuardPresharedKey` | `engine/wireguard_api.go:221,264,267,326` | ok | ok | ok | ok |
| `changes.go` edits (collections, `idPrefixes`, `objects`, prepare hook, "must be set or exist", `rewrite`, key check, `resolveReferences`, `owner`, `rebaseValidation`, `heldUnresolved`) | each on the write path | ok | ok | ok | C20 for the `wgp` map key |
| `history.go` `realized` VPN block | `SameRealization` | ok | ok: untyped map surgery is how the neighbouring blocks work | ok | ok |
| `lan_closure.go` `kinds` map and VPN block | `KeptDeclaration` | ok | ok | ok | ok: kept copy keeps tunnels up, stated in the comment |
| `sqlite.go` `wireguardDDL`, `changeTables`, `changeTable` | store open and writes | ok | ok, follows `routeDDL` | ok | ok |
| `views.go` `acmeView` array walk, `publicSnapshot` VPN block, `viewObject` case | views | ok | ok | ok | C14 naming |
| `schema.go` object map, `safePointer` words | schema compile, error paths | ok, each added word is a schema field | ok | ok | ok |
| `routes.go` `routeTargets["wireguard"]` | `validateRoutes` | ok | ok | ok | ok |
| `engine/api.go` `wireguardAPI` dep and dispatch | `socket_linux.go:311` | ok | ok | ok (nil guard matches `acmeAPI`) | ok |
| `engine/config_api.go` route case | handler | ok | ok: two-segment collections each have their own case | ok | ok |
| `engine/security.go` seven routes | route table | ok | path literals repeat `wireguardStatusPath` and `wireguardAPIPrefix`; every other route there is a literal too | ok | ok |
| `engine/wireguard_api.go` `wireguardAPI`, `ServeHTTP`, `keypair`, `peerConfig`, `statusView`, `runtime`, status types, `wireguardStatusWait` | routed | ok | C22 `decodeBody`, C6 and C8 `formatClientEndpoint` | ok | ok |
| `newWireGuardKey` | `keypair` | ok | ok | ok | ok; clamping is cosmetic for X25519 but matches `wg genkey`, as its comment says |
| `generation/wgstatus.go` types, `ReadWireGuardStatus`, `ParseWireGuardDump`, `WireGuardOnline` | `cmd/andaru/wgstatus.go:66`, engine `:333-361` | C4 | C21 | C18 | ok |
| `generation/realize.go` `networkGID`, `networkGroup`, `"0640"` case | `files()` | ok | ok: no earlier group lookup exists (`git grep '/etc/group'`) | C12 | ok |
| `wireguardOwner`, `changedWireGuard`, `settle(recreateWG)` | `Activate`, `swapAndVerify`, `Rollback`, `Teardown` | C2 (netdev branch), C3 (Teardown) | C13 | ok | C2 |
| `store.go` `wireguardKey` regexp, `allowed`, `modeFor`, `writeAtomicOwned` | manifest checks, `place` | ok | ok | ok | ok: chown before rename is the stated fix; `writeAtomic` keeps its other callers |
| `render/model.go` `VPN` struct, `File.Owner` | renderer | C1 | ok | ok | C1 |
| `render/wireguard.go` types, `wireguards`, `taken`, `wireguard`, `secretFile`, `wireguardListeners`, `keyOwner` | `render.go:55`, `nft.go:82,172,262` | ok except `keyOwner` (C1) | C23 | ok | ok |
| `render/nft.go` four edits | `filterChains` | ok | ok | ok | ok |
| `image/Containerfile` `wireguard-tools` | `/usr/bin/wg` in `wgstatus.go:42` | ok | ok | ok | ok |
| `web/src/api.ts` six methods, `requestRaw` | `WireGuardScreen.tsx:721,998,1266`, `RoutesScreen.tsx:60` | ok | ok: `requestBlob` now wraps `requestRaw` | ok | ok |
| `web/src/types.ts` twelve types, `Snapshot.config.vpn` | screens, api | `Snapshot.config.vpn`: no reader found by grep (`\.vpn\b` in `web/src` outside netplane: none). Low weight, the type mirrors the server snapshot | ok | ok | ok |
| `web/src/Shell.tsx` title, nav group, route | shell | ok | ok | ok | ok |
| `web/src/screens/RoutesScreen.tsx` kind selector | routes screen | C15 | ok | ok | ok |
| `web/src/screens/WireGuardScreen.tsx` top-level helpers (`parseList`, `nextIfname`, `nextListenPort`, `newSecretName`, `buildSecretWrite`, `peerToWrite`, `interfaceToWrite`, `shortKey`, patterns), three modals | each has a call site in the file (grep) | ok | C16, C19 | ok | ok |
| `web/src/qr.ts` `encodeQr`, `qrSvgPath`, internals | `WireGuardScreen.tsx:28` | ok at export level; internals not traced line by line | ok, no earlier QR code | ok | C24 |

### Added units (tests)

| Unit | Verdict |
|---|---|
| `wgKey`, `wgTestKey`, `slicesIndex` | C17 |
| `render_test.go` `owner=` in the golden header | serves only `File.Owner` (C1); goes with it |
| `render/testdata/wireguard.{json,golden,links.json}` | used by `fixture(t, "wireguard")` in `nft_integration_linux_test.go` and the golden test |
| `tools_integration_linux_test.go` edits (`f.Real()`, chgrp line, key suffix skip, "Created." check) | needed so networkd can read a real key in the lab; note `f.Content` to `f.Real()` changes what every fixture feeds networkd, not only WireGuard (O6: harmless for files that are not secret, since `Real()` falls back to `Content`; not verified for PPPoE fixtures) |
| `main_test.go`, `config_integration_linux_test.go`, `system_api_test.go`, `App.test.tsx`, `RoutesScreen.test.tsx` edits | each is the test side of an added route or nav entry |

### What existed before and did this job, or describes the old state (O2)

| Item | Verdict |
|---|---|
| `docs/dev/core-api.md:607` "only `segment` targets exist until the VPN collections arrive" | updated in the diff: ok |
| `internal/config/routes.go:25-26` comment | updated: ok |
| `docs/dev/core-api.md:494` `NETDEV_CHANGE_UNSUPPORTED` row and `apply_gates.go:128-132` | C2 |
| `internal/render/routes_test.go:8-9,24-25` "routes through targets networkd does not own render nowhere" / "a disabled or VPN route rendered" | still true for the `openvpn` target the test uses; the message "VPN route" is now loose since WireGuard routes do render. Not a candidate |
| `web/src/screens/RoutesScreen.tsx` "Configure at least one network segment" text, `target.kind: existing ?? 'segment'` | replaced in the diff: ok |
| `internal/addon/manifest.go:1094` reserved `wg` prefix | still needed: ok |
| `authz.VPNRead`, `authz.VPNControl`, `audit.ActionWireGuardPSKExported` | pre-existing placeholders, now used: ok. `VPNControl` guards key generation and export only |
| `internal/generation/certsync.go:33` comment about VPN services | concerns certificates; WireGuard has none: ok |

### O6, edits that are not the change

None found. Every hunk outside the new files adds the collection to an existing list, or is listed above.

## 3. Outside my lens

- C2 is also a behaviour defect (claims-vs-code): the PR body promises immediate peer revocation; the gate appears to refuse the apply.
- `internal/engine/wireguard_api.go:259`: the PSK export audit targets the interface `id`; the peer is not recorded.
- `internal/engine/wireguard_api.go:245-246`: the client `Address =` line is the peer's `allowedIps` verbatim, so a site-to-site peer with `10.20.0.0/24` gets a network as its address.
- `internal/engine/wireguard_api.go:277-289`: client `AllowedIPs` is only the server interface's own subnets; `routeAllowedIps` and static routes play no part.
- `cmd/andaru/wgstatus.go:27` 10 s tool timeout inside a 20 s engine wait (`wireguardStatusWait`): fine, noted only.
- `internal/generation/realize.go:393-397`: a failed `networkctl delete` of a changed device is only logged, then `reload` keeps the stale peers and the apply reports success.

## Not checked

- `web/src/qr.ts` internals and `web/src/screens/WireGuardScreen.tsx` component bodies line by line (unused state, props or branches inside the three modals); only top-level symbols and call sites were searched.
- `internal/config/schema.json` (+379) and the OpenAPI additions against the Go types, field by field.
- Whether `decodeBody` matches the two existing strict decoders closely enough to share (C22).
- Whether an existing byte or duration formatter in `web/src` is duplicated by the screen's transfer and handshake badges.
- Test bodies in `wireguard_test.go` (config, generation, render), `wireguard_integration_linux_test.go`, `WireGuardScreen.test.tsx`, `qr.test.ts`: only helpers were inventoried.
- Nothing was executed.
