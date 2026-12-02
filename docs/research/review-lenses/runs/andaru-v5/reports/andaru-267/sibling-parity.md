# andaru#267, lens `sibling-parity`: discovery report

Pre-walk: the subagent ran and wrote `prewalk-sibling-parity.md` (42 entries). I used it as a cross-check only.
One thing was run: `internal/audit` migration test, edited in a private copy to start from a v3 database (copy deleted).
Everything else is from reading. Nothing in the checkout was changed.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| C1 | default | sure (reproduced) | `internal/audit/store_linux.go:616` (`probeDatabase`), against `:524` and `internal/audit/model.go:21` | The PR raises `LayoutVersion` to 4 and widens the migration branch in `openDatabase` to `version >= 1 && version < LayoutVersion`. The sibling check in `probeDatabase`, which runs first on every existing database (`store_linux.go:479`), still reads `version != LayoutVersion && version != 1 && version != 2`. Before the PR that accepted 1, 2, 3. Now it accepts 1, 2, 4 and rejects 3. | Any install whose `audit.db` is at layout 3 (every install that ran the previous release) is upgraded to this build and the engine opens the audit store. | `audit.Open` fails with `audit database application or layout mismatch` before the migration is reached. The audit store does not open, so the engine cannot record audited actions (logins, saves, applies); the v4 migration the PR adds is unreachable from v3. | Reproduced: in a private copy I changed `TestAuditV2MigratesAndAcceptsLaterActions` to build a v3 database (`user_version=3`, only `upnp.mappings_cleared` cut from the CHECK). Result: `Open v2 audit db: audit database application or layout mismatch`. The shipped test only starts from v2, which the old literal still lists, so it passes. `migrate_v1_test.go` covers v1 only. No test starts from v3. |
| C2 | default | likely | `internal/engine/openapi.json:9600` (change-list item schema) and `:9800` (`ChangedObject.collection`) | Both `collection` enums list `management`, `nat.outbound`, `dns` and the VPN collections but not `upnp`. `internal/config/schema.json:2480,2508,4550` and `internal/config/changes.go:193` do list it. | A client that validates responses against the published OpenAPI (or a generated client with a closed enum) reads the pending changes or an apply's changed objects after the `upnp` singleton was saved. | The response carries `"collection":"upnp"`, which the published contract says cannot occur: strict clients reject the whole change list. | The enums already omit `nat.portForwards` and `nat.oneToOne`, so the list was incomplete before; `upnp` adds one more gap. Settle: check whether any test validates responses against these enums (`config_integration_linux_test.go` ~692 pins the enum but has no `upnp` row). |
| C3 | latent | likely | `internal/generation/ownership.go:206-212` (`Teardown`, `p.Live == nil` branch); `internal/generation/upnp.go:23-32` | With no live generation, teardown runs `cleanupIPsecOnTeardownIfPresent`, `cleanupOpenVPNOnTeardownIfPresent` and `cleanupAddonsOnTeardownIfPresent`: each stops a service a host still runs without a live pointer ("as after a teardown that stopped half-way"). UPnP has no counterpart, and `r.upnp` returns at once when neither set holds `miniupnpd.conf`, where `r.ipsec` falls into its cleanup. | A factory reset tears down, the state tree (pointers) is wiped or lost, and the teardown runs again after a crash; or any state where `andaru-upnp.service` is active with no live generation. | miniupnpd keeps running with `Restart=always`, still answers SSDP/NAT-PMP on the LAN, and `table inet miniupnpd` keeps its DNAT hooks and old mappings across a reset that is meant to leave nothing of Andaru's running. Andaru's deny-all still drops the forwarded packets, so no traffic is admitted; the daemon and table stay until reboot. | The first teardown pass (live set) does stop it through `settle`. Only the retry path differs. `TestTeardownWithoutLiveTouchesNothing` and `internal/reset/ipsec_linux_test.go` (`TestResetStopsIPsec`) pin the siblings; nothing pins UPnP. Settle: run teardown with `Live == nil` while the fake reports `andaru-upnp.service` active. |
| C4 | supported | likely | `web/src/api.ts:724-748` (no `deleteUpnp`; `deleteDns` at `:722`), `web/src/screens/UpnpScreen.tsx` (no unset action; `DnsScreen.tsx:230-252` has one), `internal/config/upnp.go:75-77,94-96`, `web/src/screens/InterfaceEditor.tsx:132-143` | The engine and `andaru ctl` support `DELETE /api/v1/config/upnp`; the UI offers no way to remove the singleton, unlike the DNS singleton. A disabled service still requires `externalSegment` and every listen segment to exist (schema: `externalSegment` required). `removalBlockers` names management and IPv6 users of an interface but not UPnP. | An operator sets UPnP up once, later disables it, then removes or replaces the WAN (or a listen) interface in the UI. | The segment delete is refused with a `/upnp/externalSegment` (or `/upnp/listenSegments/N`) error that belongs to another screen. The only UI way out is to repoint UPnP at another eligible segment; with no other uplink there is none, and the operator needs `andaru ctl config delete upnp`. | Whether the refusal text reaches the Interfaces screen legibly was not traced (`owner()` maps the path to the `upnp` singleton, not to the segment being deleted). Settle: delete a segment referenced by a disabled `upnp` in `InterfacesScreen` and read the error shown. |
| C5 | default (when enabled) | sure for the difference | `packaging/systemd/andaru-upnp.service:12-20` | The unit has no confinement at all. Sibling units that run network-facing daemons carry it: the rendered OpenVPN unit has `CapabilityBoundingSet=CAP_NET_ADMIN CAP_NET_BIND_SERVICE` and `NoNewPrivileges=yes` (`internal/render/openvpn.go:184-185`); `andaru-web`, `andaru-outbound` and `andaru-engine` have `NoNewPrivileges`, an empty bounding set, `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`. | Any LAN host sends SSDP, SOAP, NAT-PMP or PCP to miniupnpd, a C daemon that parses untrusted input. | A parser bug in miniupnpd yields full, unconfined root on the firewall instead of a process limited to `CAP_NET_ADMIN`/`CAP_NET_RAW`. | The SELinux file `image/files/usr/share/andaru/selinux/andaru.cil` gains no entry either; I did not check which SELinux domain Fedora's miniupnpd runs in (rests on memory: no dedicated policy module, so `unconfined_service_t`). `outside lens` in part (hardening), kept because the job "enforcing limits" is one siblings do. |
| C6 | default | likely | PR body, adversarial round finding 3 ("Boot start and the audit row stay untested, as in the sibling slices"); `internal/engine/upnp_api_test.go:16` | The stated reason for not testing the audit row does not match the siblings: `internal/engine/ipsec_integration_linux_test.go` and `openvpn_integration_linux_test.go` assert their audit actions. UPnP's only audit coverage is `validTarget` and one `Append` after migration. | A regression drops or mislabels the `upnp.mappings_cleared` event, or stops recording failure. | Clearing every mapping goes unaudited and no test fails. | Settle: read whether `TestUPnPAPI` passes a real `audit.Store` (it constructs `upnpAPI` directly; `beginAudit` with a nil store was not traced). |
| C7 | supported | suspicion | `internal/engine/security.go:121-124`; `web/src/Shell.tsx:252`; `web/src/screens/UpnpScreen.tsx:28-30` | The runtime members of this family (WireGuard, IPsec, OpenVPN) gate status on `vpn.read` and control on `vpn.control`. UPnP gates status on `status.read` and the disruptive clear on `configuration.apply`; the nav item needs `configuration.read` only. | A role built for runtime operation (`vpn.read` + `vpn.control`, no `configuration.apply`) or for monitoring (`status.read`, no `configuration.read`). | The operator role cannot clear mappings; the monitoring role holds the API right to read mappings but has no page to see them. A role with `configuration.apply` alone can drop every mapping. | The PR records the page gating as a deliberate rejection. Kept because the capability choice differs from every sibling without a stated reason for `configuration.apply`. |
| C8 | default | suspicion | `web/src/changes.ts:179-189` (`referencePaths`) | The review-and-apply diff resolves object IDs to names only for collections listed here. `management` is listed (`segment`, `allowedSources`); `upnp` (`externalSegment`, `listenSegments`) is not. | The operator saves UPnP and opens Review and apply. | The UPnP change shows `seg_<uuid>` strings instead of segment names. | `dns`, `dhcp` and the VPN collections are also absent, so this is an existing gap that the new member joins rather than one it introduces. |
| C9 | default | sure (cosmetic) | `docs/dev/core-api.md:101-103`; `web/src/changes.ts:63`; `web/src/api.ts:348` | Three places that enumerate the singletons were not extended: the endpoint table (rows for `management`/`nat/outbound` and for `dns`, none for `upnp`), the comment listing singletons, and the `singletonVersion` type union. | A reader uses the endpoint table as the list of singleton endpoints; a caller wants `singletonVersion('upnp')`. | The table omits the endpoint (it is described only in the new prose section); the helper does not type-check for `upnp`. Nothing breaks at runtime today: only the setup wizard calls the helper. | Docs are in scope per the brief. |
| C10 | latent | suspicion | `internal/render/upnp.go:183-256` (`upnpTaken`) | The deny list enumerates members of "what already owns a port on the uplink address": IPv4 port forwards, accept rules to the firewall, WireGuard listeners, OpenVPN servers, IPsec NAT-T. Add-on published ports (add-on zones exist in `nft.go:157-163`) are not a member. | An add-on publishes a host port ≥ 1024 reachable from the uplink; a LAN client maps the same external port. | Either the mapping takes the add-on's port (miniupnpd's DNAT at `dstnat + 1` versus netavark's own table: order not established) or the mapping is dead, which the deny list exists to prevent. | The PR lists "add-on/netavark DNAT interaction" as not checked; recorded here as the missing family member. Settle: compare netavark's DNAT hook priority with `dstnat + 1` and see how add-on ports are opened in `table inet andaru`. |

## 2. Inventory and verdicts

Obligations: O1 appears in every enumeration; O2 does every job siblings do; O3 what the change gives one member reaches the others; O4 shared interface means the same; O5 tested alike.

### Family A: configuration singletons (`management`, `nat.outbound`, `dns`, `upnp`)

| Enumeration | `upnp` present? |
|---|---|
| `internal/config/changes.go:193` `singletons`, `:291` `objects`, `:832` write/delete, `:1101` `resolveReferences`, `:1158` `owner` | yes |
| `internal/config/schema.go:50` object schemas, `:111` `safePointer` fields, `:141` validators | yes |
| `internal/config/schema.json` (`:1580`, `:1820`, `:2480`, `:2508`, `:4470`, `:4550`) | yes |
| `internal/config/sqlite.go` DDL, `changeTables`, `changeTable` | yes |
| `internal/config/store_linux.go:443`, `history.go:460` (loop over the lists) | yes, by construction |
| `internal/config/canonical.go:170` | yes |
| `cmd/andaru/ctl.go:51,60`, `help.go:190`, `packaging/man/andaru-ctl.8:132` | yes |
| `cmd/andaru/help_test.go:32,48` literal | not updated, still passes as a substring; `:220` compares against the slice, so the list is pinned |
| `internal/engine/config_api.go:72`, `security.go:121-122`, `config_integration_linux_test.go:178` | yes |
| `internal/engine/openapi.json` path `:6160` | yes |
| `internal/engine/openapi.json:9600`, `:9800` collection enums | **no (C2)** |
| `web/src/types.ts` `Snapshot.value.upnp`, `api.ts` get/save | yes |
| `web/src/api.ts` delete, `UpnpScreen` unset | **no (C4)** |
| `web/src/api.ts:348`, `changes.ts:63`, `docs/dev/core-api.md:101-103` | **no (C9)** |
| `web/src/changes.ts:179` `referencePaths` | **no (C8)**; `dns` absent too |
| `web/src/screens/InterfaceEditor.tsx:132` `removalBlockers` | no (C4); `dns`/`dhcp` absent too |

- O1: fails at C2, C4, C8, C9; holds elsewhere (each row above was read).
- O2: validation, canonical form, reference resolution, versioning, change table all present. Unset through the UI missing (C4). The unique `created=1` index on a singleton's table matches `service_changes` and `policy_changes`, so parity holds; whether a delete-then-recreate of any singleton trips that index was not traced.
- O3: n/a (the change adds no behaviour to another singleton).
- O4: `If-Match: "upnp.N"`, `0` while unset, 404 read as null in the UI: same as `dns`. A disabled `upnp` keeps reference checks; `dns` has no enabled flag, so no sibling to compare.
- O5: `internal/config/upnp_test.go` exists; HTTP contract row added. Holds.

### Family B: audit layout versions and actions

| Member | Enumerations |
|---|---|
| Layout versions 1, 2, 3, 4 | `openDatabase` migration branch `store_linux.go:524` (1..3 migrate: yes); `probeDatabase` `:616` (**3 missing: C1**); `migrateAuditV2` comment updated; tests start from v1 and v2 only |
| Action `upnp.mappings_cleared` | `model.go:102` const, `:284` `actionRules`, `:330` empty-target list, `sqlite.go:27` CHECK, `openapi.json` enum: all yes. No web label map exists for any action. |

- O1/O3: C1. The widened check reached one of the two places that test the version.
- O5: v3 → v4 untested (C1); audit row untested unlike siblings (C6).

### Family C: runtime status/control APIs (WireGuard, IPsec, OpenVPN, UPnP)

| Job | IPsec | OpenVPN | UPnP |
|---|---|---|---|
| Route dispatch in `api.go` | yes | yes | yes (`:200`) |
| Capability | `vpn.read` / `vpn.control` | same | `status.read` / `configuration.apply` (C7) |
| Method check + `Allow` | yes | yes | yes |
| Status failure | 503 `STATUS_UNAVAILABLE` | same | same |
| Control when service stopped | 409 | 409 | 409 `UPNP_NOT_RUNNING` when status readable; 502 when status unreadable and stopped (PR: rejected) |
| Control when status unreadable | 503, no action | same | proceeds to restart (stated reason in code comment) |
| Audit before action, failure recorded | yes | yes | yes |
| Timeout | 40 s | 40 s | 40 s |
| Temp status file in state dir, `readFileNoFollow`, 4 MiB cap | yes | yes | yes |
| Audit row tested | yes (integration test) | yes | no (C6) |

- O2/O4: holds except the capability choice (C7) and the stated differences.

### Family D: `andaru realize` verbs

`want` arity map, argument validation, absolute-path check for status files, reset-blocked list, dispatch outside the lock, usage text, man page, `TestRealizeUsageErrors`: `upnp-status` and `upnp-ctl` are in each (read at `cmd/andaru/realize.go:94,138,146,166,189-193`, `help.go`, `andaru-realize.8`, `main_test.go:211`). `writeStatusFile` is shared with the siblings, with its own filename pattern. No verb allowlist exists elsewhere (searched `ipsec-ctl` repo-wide). Holds on all obligations.

### Family E: service lifecycle in `internal/generation` (PPPoE sessions, OpenVPN, Kea/Unbound, strongSwan, miniupnpd, add-ons)

| Job | strongSwan | OpenVPN | miniupnpd |
|---|---|---|---|
| `settle` hook | yes | yes | yes (`realize.go:462`) |
| Boot hook, error logged only | yes | yes | yes (`boot.go:228`) |
| Path allowlist `store.go:allowed` | yes | yes | yes (`upnpConf`) |
| Mode (`modeFor`) | 0600/0400 | 0400 keys | 0644 default; file holds no secret |
| Runtime dir in tmpfiles.d | yes | yes | yes (0755) |
| SELinux file context | yes | yes | none (not checked: needed only if miniupnpd is confined) |
| Stop when the file goes | yes | yes | yes |
| Cleanup with no live generation | yes | yes | **no (C3)** |
| Teardown/reset test | `TestResetStopsIPsec` | via teardown tests | none (C3) |
| Start failure fails the apply | yes | yes | no, queued (stated reason) |
| Config checked by the tool before restart | swanctl load | n/a | none; miniupnpd has no check mode (rests on memory) |

### Family F: packaging and image

Containerfile package list, `COPY` of units (glob `andaru-*.service` covers the new unit), `upnp.nft`, preset `disable miniupnpd.service`, `systemctl disable`, tmpfiles entry, CI artifact copy, `root-tests.sh` run list: present. `scripts/ci/image-smoke.sh` lists neither `strongswan.service` nor `miniupnpd.service` as disabled: parity holds. Unit confinement: C5. Not checked: whether Fedora's `miniupnpd` package leaves `/var` content that the Containerfile's cleanup line (`/var/lib/openvpn`, `/var/lib/unbound`) would need to name.

### Family G: renderer members

| Job | WireGuard / IPsec / OpenVPN | UPnP |
|---|---|---|
| `Network()` call order | yes | yes (`render.go:57`) |
| `MANAGEMENT_REQUIRED` when enabled without a filter | yes | yes (`nft.go:76`) |
| Input listener rules | uplinks or named segments | listen segments only (by design) |
| `usable` check on referenced segments | yes | yes; warning `DEPENDENCY_UNAVAILABLE` when none |
| `TOOL_MISSING` fact | n/a for VPN tools | yes, `MiniupnpdTool` in `host.RealizerFacts` and in the test facts |
| nft `sources` | `/vpn` | `/upnp` |
| Golden + namespace test | yes | yes, added to CI root suite |
| "Uplink" definition | `renderer.uplink`: any PPPoE link | `config.ipv4Uplink` and `web isUpnpExternal`: PPPoE with IPv4 not `none`. The two UPnP copies agree with each other; the difference from `renderer.uplink` and `managementLAN` is the PR's stated fix. |
| `publicIPv4` | n/a | duplicated in `config/upnp.go:155` and `render/upnp.go:273`, identical today |
| Deny-list members (`upnpTaken`) | port forwards, firewall accept rules, WireGuard, OpenVPN servers, IPsec NAT-T | add-on ports missing (C10); ports below 1024 need no entry because an `allow` maps 1024-65535 only |

### Family H: web screens (DNS, NAT, VPN screens, UPnP)

Route, page title, nav entry, `onSaved`/`onSessionLost`, 401 handling, `canWrite` gating, base-version `If-Match`, test file: present. Missing: unset action (C4), reference names in the change diff (C8). Nav visibility differs from VPN screens (C7).

## 3. Outside my lens

- `internal/config/sqlite.go:84-85`: a unique `created=1` index on a table that only ever holds the object ID `upnp`; if a singleton's re-creation after delete records `created=1` again, the second create fails. Same shape as the sibling singleton tables, so not a parity defect; not traced.
- `internal/generation/upnp.go:78-83`: any `is-active` error reads as stopped, so a unit in auto-restart shows "not running" with no cause (PR: rejected).

## Not checked

- Web: `UpnpScreen.tsx` and `upnpEdit.ts` were compared with `DnsScreen` by searching for specific jobs (delete, 401, gating), not read line by line. `UpnpScreen.test.tsx` not read.
- `internal/render/upnp_integration_linux_test.go`, `upnp_test.go`, `internal/config/upnp_test.go`, the golden and the design spec: not read.
- OpenAPI `/api/v1/config/upnp` body schema against `schema.json`: not compared field by field.
- SELinux domain of miniupnpd on the Fedora base, and the package's files under `/var` and `/etc`.
- Whether the engine starts at all when the audit store fails to open (C1 consequence beyond the `Open` error).
- Backup/restore and install-seed handling of an `upnp` section (they go through `decodeDeclaration`, which the PR extends; no separate enumeration found by search).
- Add-on/netavark interaction (C10), PCP PEER ordering: as the PR's own "not checked".
