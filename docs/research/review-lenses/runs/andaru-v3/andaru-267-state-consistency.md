# andaru#267, lens: state consistency and data integrity

Discovery stage. Paths are relative to the `pr` checkout. One candidate (C1) was run in a private copy, since
deleted; everything else is from reading.

## 1. Candidates

| # | Impact | Reach | Sure? | Where |
| --- | --- | --- | --- | --- |
| C1 | High | default | sure (run) | `internal/audit/store_linux.go:616` with `internal/audit/model.go:21` |
| C2 | Medium | supported | likely | `internal/render/upnp.go:114`, `internal/generation/upnp.go:32` |
| C3 | Medium | default | likely | `internal/generation/upnp.go:225`, `packaging/systemd/andaru-upnp.service:18` |
| C4 | Medium | supported | suspicion | `internal/generation/upnp.go:32`, `packaging/systemd/andaru-upnp.service` |
| C5 | Low | default | sure (reading) | `internal/render/upnp.go:162-164`, `:151-160` |
| C6 | Low | supported | likely | `internal/generation/realize.go:823-829` with `internal/generation/upnp.go:32` |
| C7 | Low | default | likely | `internal/engine/upnp_api.go:78-83`, `internal/generation/upnp.go:229` |
| C8 | Low | default | suspicion | `internal/generation/upnp.go:76-93` |
| C9 | Low | latent | suspicion | `internal/generation/ownership.go:207-215`, `internal/generation/upnp.go:28-29` |
| C10 | Low | default | suspicion | `web/src/screens/UpnpScreen.tsx:199`, `:441-442` |
| C11 | Nit | default | sure (reading) | `internal/render/upnp.go:177` |

### C1. Every existing audit database (layout 3) is refused after the upgrade; the v3 to v4 migration is unreachable

- Wrong: `LayoutVersion` goes 3 to 4 and `openDatabase` now migrates `version >= 1 && version < LayoutVersion`
  (`store_linux.go:524`). But `openDatabase` first calls `probeDatabase` (`store_linux.go:479`), whose check was
  not changed: `version != LayoutVersion && version != 1 && version != 2` (`store_linux.go:616`). On base that
  accepted {3, 1, 2}. On the PR it accepts {4, 1, 2}, so version 3 fails with
  `audit database application or layout mismatch` before the migration branch is reached.
- Scenario: any box that ran the previous release has `audit.db` at `user_version=3`. It boots the new image.
  `audit.Open` fails. The audit store is a hard dependency of the engine (`beginAudit` refuses actions when audit
  storage is unavailable), so at best every audited action answers `AUDIT_UNAVAILABLE`, at worst the engine does
  not start. Nothing repairs it on a retry.
- Evidence: in a private copy I changed `PRAGMA user_version=2` to `=3` in
  `internal/audit/migrate_v2_test.go:57` and ran
  `go test ./internal/audit/ -run TestAuditV2MigratesAndAcceptsLaterActions` as root:
  `migrate_v2_test.go:71: Open v2 audit db: audit database application or layout mismatch`.
- Why the PR's test misses it: the test migrates from version 2 only, which the probe still lists. No test
  opens a version 3 database. The PR body's review row "Layout v4 is refused by an older image" discusses the
  downgrade direction only.
- Not checked: what the engine does when `audit.Open` fails at start (fatal exit or degraded run).

### C2. Changing a listen segment's address leaves miniupnpd on the old one, because the file does not change

- Wrong: `miniupnpd.conf` names listen interfaces only by name (`listening_ip=<ifname>`, `render/upnp.go:114`).
  miniupnpd resolves the name to an address and mask when it starts. `Realizer.upnp` restarts it only when the
  file's digest changes (`generation/upnp.go:32`). A new static IPv4 address or prefix length on a listen segment
  changes no byte of the file. The file's declared sources include `/segments` (`render/upnp.go:177`), which
  shows the dependency was known, but sources are descriptive only and trigger nothing.
- Scenario: UPnP runs on LAN `192.168.1.1/24`. The operator renumbers the LAN to `10.0.0.1/24` and applies.
  networkd moves the address, miniupnpd is not restarted. It keeps the old LAN address and mask in memory: SSDP
  answers advertise `http://192.168.1.1:2869/`, and requests from `10.0.0.0/24` do not match its LAN list. The
  status page shows "Running", and the validation that demanded an `allow` rule for the listen subnet passed.
  The service is dead until an unrelated change to the file or a manual "Clear all mappings".
- Same class, less sure: a listen or uplink device that is recreated under the same name (a bridge or VLAN
  rebuilt by networkd, `networkctl delete` of a changed device) leaves miniupnpd's sockets and multicast
  membership on the old ifindex.
- Would settle it: in the Fedora container the PR used, start miniupnpd, change the listen interface's address,
  send an M-SEARCH from the new subnet and read the LOCATION header.

### C3. "Clear all mappings", a stop and a restart leave established mapped flows running

- Wrong: the mapping's source of truth is miniupnpd's table, but each mapped connection also lives in conntrack.
  Destroying the table (`ExecStopPost=nft destroy table inet miniupnpd`) removes only the rule that would
  translate a new connection. Existing conntrack entries keep their DNAT, and Andaru's forward chain accepts
  established traffic. Nothing in the repository flushes conntrack (no `conntrack` call exists).
- Scenario: a LAN host holds a UDP or TCP mapping with an active inbound flow. The operator clicks "Clear every
  mapping" (UI: "Every mapping was cleared"), or disables UPnP and applies, or adds a `deny` ACL rule for that
  client. The mappings table shows nothing, the audit log says `upnp.mappings_cleared success`, and the outside
  peer keeps reaching the LAN host for as long as the flow stays alive (UDP: as long as packets keep arriving).
  The unit's comment "A stopped miniupnpd leaves no mapping behind" is the stated guarantee.
- Reasoning on severity: the operator's reason to clear or deny is usually to cut an unwanted exposure.
- Would settle it: extend `TestUPnPInNamespace` with a long-lived flow across a clear.

### C4. Existing mappings may stop matching after the uplink device is recreated (PPPoE reconnect)

- Suspicion: miniupnpd's nft rules match the external interface with `meta iif`, which is an interface index
  fixed when the rule was added. Andaru's own rules use `iifname` (`render/upnp.go:81,86`). A PPPoE uplink,
  which validation explicitly supports (`config/upnp.go:44`), gets a new `ppp` device and index on every
  reconnect. The file does not change, so miniupnpd is not restarted.
- Scenario: PPPoE session drops and returns. miniupnpd still lists its mappings, the status page still shows
  them with frozen counters, but no packet matches them until each client renews. The reverse of C3: the holder
  describes mappings that no longer work.
- Would settle it: `nft list chain inet miniupnpd prerouting_upnp` after a mapping in the lab (is it `iif` or
  `iifname`), and whether miniupnpd 2.3.10 rebuilds rules on an interface change.

### C5. Edits that change nothing miniupnpd acts on still drop every mapping

- Wrong: the restart key is the digest of the whole file. The file carries text miniupnpd ignores: each ACL
  rule's description as a `# ...` comment (`render/upnp.go:162-164`), and deny lines for every port another
  feature takes on the uplink (`:151-160`).
- Scenarios: (a) the operator fixes a typo in an ACL rule description and applies: all mappings drop.
  (b) Any new or changed static port forward, WAN-to-firewall rule port, port alias member, WireGuard listen
  port, OpenVPN server port or first NAT-T IPsec connection rewrites the deny list: all mappings drop, including
  the ones on unrelated ports. The PR text promises survival for "any apply that leaves `miniupnpd.conf`
  unchanged", so (b) is within the letter, but (a) is a pure false invalidation, and (b) makes "an unrelated
  apply keeps its mappings" weaker than it reads.

### C6. A failed activation restarts miniupnpd on a file it never stopped running

- Wrong: `settle` runs `upnp` near its end (`realize.go:462`). When an activation fails before that step
  (`networkctl reload`, a PPPoE session, OpenVPN, Kea, IPsec), the restore path calls
  `settle(restore, next, restored, ...)` (`realize.go:823-829`). `upnp` compares the digest of `next` with
  `restored`, sees a difference, and restarts miniupnpd, although the running daemon still held the restored
  configuration and its mappings the whole time. The same holds for `Rollback` of a generation whose activation
  was killed before the step.
- Scenario: the operator applies a change that touches the UPnP file and something else; the something else
  fails. The generation is undone, yet every mapping is gone. "from" describes files on disk, not what the
  daemon runs.

### C7. The audit record and the HTTP answer for a clear can disagree with what happened to the mappings

- Wrong: `ClearUPnP` runs a blocking `systemctl restart` (`generation/upnp.go:229`). The old mappings die at
  `ExecStopPost`/`ExecStartPre`. If the new start then fails (`Type=forking`: miniupnpd exits when a listen
  interface has no address, which the unit comment says happens) or the 40 s `upnpWait` expires, the verb
  returns an error, the handler records `ResultFailure` and answers 502 `UPNP_CONTROL_FAILED`
  (`engine/upnp_api.go:78-83`).
- Scenario: clear while a listen link is down. The mappings are in fact cleared, the audit trail says the
  clear failed, and the UI shows a red error. A reader of the audit log concludes that nothing was dropped.

### C8. The status is assembled from three unsynchronised reads

- Wrong: `ReadUPnPStatus` runs `is-active`, then `nft -j list chain`, then `nft --debug=netlink list chain`
  (`generation/upnp.go:76-93`), with no lock against a restart from an apply or a clear (both run outside the
  status path). Descriptions are joined to rules by rule handle only.
- Scenarios: (a) a restart lands between `is-active` and a listing: the table is absent, nft fails, the API
  answers 503 although the state is a clean "running, no mappings" a moment later. (b) A restart lands between
  the two listings and a client re-maps at once: handles restart from the same low numbers in the recreated
  table, so a rule of the old table can be shown with the description of a different mapping from the new one.
  (c) A mapping added between the listings appears without its description. All self-heal on the next 15 s poll.
- Would settle (b): whether handle numbering restarts in a recreated table (it is per table).

### C9. A factory-reset teardown without a live generation does not stop miniupnpd

- Suspicion: `Teardown` with `p.Live == nil` runs the "if present" clean-ups for IPsec, OpenVPN and add-ons
  (`ownership.go:207-215`) and returns. Those exist for states where a daemon runs although no generation is
  live. UPnP has no counterpart, and `Realizer.upnp` returns at once when neither set has the file
  (`generation/upnp.go:28-29`), where `ipsec` runs its clean-up in the same case (`ipsec.go:249-251`).
- Scenario: the first activation on a box (no live generation yet) is killed after `settle` queued miniupnpd;
  a factory reset follows. miniupnpd, its file under `/run` and `table inet miniupnpd` survive the reset until
  the next reboot, with `Restart=always`. Behind deny-all it is unreachable, so the consequence is small.
- Would settle it: which states reach `Teardown` with `Live == nil` and files of a pending generation in `/run`.

### C10. Host names in the mappings table come from a second, independently read source

- Suspicion: the table joins each mapping's internal address to a lease by address alone
  (`UpnpScreen.tsx:199`, `:441-442`), from a lease list fetched in parallel with the status. If the lease view
  holds more than one row for an address (an expired lease beside the current one, or a reservation), the last
  one wins; if the address has since been leased to another host, the mapping is shown under the new host's
  name although the old host created it. The PR presents the name as "who holds a mapping".
- Would settle it: whether `api.leases()` returns only active leases, one per address.

### C11. The file's declared sources omit two inputs

`render/upnp.go:177` lists `/upnp, /nat, /vpn, /rules, /aliases, /segments`. The content also depends on
`/links` (interface names and usability, `upnpInterfaces`) and `/management` (`filtered()`). Sources are
metadata, so nothing misbehaves; a preview that attributes a file change to its sources would not name them.

## 2. Inventory

Obligations: O1 change reaches holder, O2 undone changes, O3 intermediate states, O4 nothing accepted is lost,
O5 history independence, O6 identity.

| # | Holder | Source of truth | Verdict |
| --- | --- | --- | --- |
| I1 | `upnp` singleton in the saved declaration, `upnp_changes` table (`config/changes.go`, `config/sqlite.go`) | the operator's writes (API, `andaru ctl`, batch, backup restore) | O1 holds: `upnp` is added to every enumeration the `dns` singleton has (`singletons`, `objects`, `prepareChangesWithCatalog`, `resolveReferences`, `owner`, `changeTable`, `changeTables`, `additiveDDL`, schema map, `safePointer`, `ctl.go`, `config_api.go` route, `security.go`); I compared by grepping every `"dns"`/`.DNS` site. O2 holds: versioned like other singletons, `If-Match`. O4 holds: full replace with expected version. O5/O6 hold: `canonicalizeUPnP` sorts listen segments and fills defaults after validation, so equal inputs store equal bytes. A referenced segment that is deleted or loses its address is refused by `validateUPnP` on the whole declaration. |
| I2 | `miniupnpd.conf` in a generation (`render/upnp.go`) | declaration plus facts | O1: every input that is written into the file changes it; inputs that are not written do not (C2). Over-reaction: C5. O6: the path is fixed, one service; fine. Sources metadata incomplete: C11. |
| I3 | Mark and forward-accept lines in `table inet andaru` (`render/upnp.go:69-88`, `render/nft.go`) | same declaration | O1 holds: rendered in the same pass from `upnpInterfaces`, which also gates the file, so table and file cannot disagree about whether the service is rendered. O3 holds: `toward` loads the filter before files are placed and the daemon is restarted; a mark without a miniupnpd table translates nothing. |
| I4 | miniupnpd's in-memory configuration | the placed `miniupnpd.conf` | O1: digest comparison in `Realizer.upnp`; `replaced()` carries `sha256` for the outgoing set (`realize.go:239`), an empty digest restarts. Misses C2 and C4, over-reacts C5 and C6. O2: rollback and failed activation run `settle` with the sets swapped: holds, with the false restart of C6. O3: files are placed before `settle`, removal before `stop`; `restart`, never `start`, so a queued start cannot keep an old file. Holds. |
| I5 | `table inet miniupnpd` (mappings) | miniupnpd's in-memory mapping list | O1 holds for Andaru's own actions: the filter script and `loadStatic` replace only `table inet andaru` (`render/nft.go:326`, `ownership.go:101`); no `flush ruleset` exists in the repository. Create and destroy are atomic single nft transactions. Device recreation: C4. |
| I6 | conntrack entries of mapped flows | I5 | O1 fails: no mechanism (C3). |
| I7 | Status answer `GET /api/v1/status/upnp` (`generation/upnp.go:76-93`, temp file in `engine/upnp_api.go:89-112`) | systemd unit state, I5 | Not cached, read per request: O1/O2 hold. O3/O5: three reads without a snapshot (C8). O6: temp file name is unique per request and removed; description keyed by handle only (C8b). `Mappings` normalised to `[]` on every path. |
| I8 | Audit event `upnp.mappings_cleared` | what the restart did | O1/O2: pending row before the action, finished after. Disagrees with the outcome when the restart fails after the stop phase (C7). |
| I9 | Audit database layout version (`audit/model.go:21`, `store_linux.go:524`, `:616`) | `LayoutVersion` constant, held in three checks | O1 fails: the probe's accepted set was not updated (C1). Migration body itself: rebuilds `events`, keeps ids and `sqlite_sequence`, sets the new version in the same transaction; holds once reached. |
| I10 | Web draft, `baseVersion`, `savedOverride`, `seen` (`UpnpScreen.tsx:50-102`, `:136-170`) | saved singleton | O1 holds: a read is applied only when not dirty; `readSeq` drops reads that started before a save answered. O4 holds: the save sends `baseVersion`, never the latest server version, so a concurrent change is refused instead of overwritten; payload covers every field of the object. O5: draft built in state once, not per render. `remoteChanged` is only detected on a reload, since the settings are not polled; acceptable. |
| I11 | Web mappings table and host names (`UpnpScreen.tsx:38-45`, `:199`, `:440`) | I7 plus the lease list | Polled every 15 s; reloaded after a clear. Join by address: C10. Row key `protocol/externalPort`: unique as long as miniupnpd refuses a second mapping for the same pair; not verified against PCP mappings with a remote-host filter. |
| I12 | `RealizerFacts.MiniupnpdTool` (`host/realizer_linux.go`) | `/usr/sbin/miniupnpd` on the image | Read per render; immutable image. Holds. |
| I13 | Teardown and boot paths (`ownership.go:188-235`, `generation/upnp.go:49-54`) | live generation's file set | Boot: `start --no-block` when the booted set has the file; `/run` is empty at boot. Holds. Teardown with a live generation reaches `upnp` through `settle` and stops it. Without one: C9. |
| I14 | OpenAPI document, man pages, design doc | the code | Unexamined beyond the route list in `security.go`. |

## 3. Outside my lens

- Clear takes no generations lock and can interleave with an apply's stop or restart; I found no harmful order (files are placed before `settle`, `ConditionPathExists` blocks a start without the file), but a concurrency lens should confirm.
- `upnpTaken` does not cover ports that add-on containers publish on the uplink, nor 1:1 NAT; the PR lists netavark as not checked.
- `ownAddresses` ignores virtual addresses, so an uplink whose only public address is a VIP is refused as private.
- `ReadUPnPStatus` treats any `is-active` failure as stopped (already rejected in the PR's own review).
- An engine killed mid-request leaves `upnp-status-*.json` in the state directory, as the sibling status verbs do.

## 4. Not checked

- miniupnpd 2.3.10's real behaviour for C2, C4 and the row-key assumption in I11: no network, no daemon here.
- What the engine does when the audit store fails to open (C1's blast radius).
- `internal/engine/openapi.json`, `docs/`, man pages, `scripts/ci/root-tests.sh`, CI workflow, and the test files other than `internal/audit/migrate_v2_test.go`.
- Backup restore and upgrade-preview paths for the new singleton beyond the shared enumerations in I1.
- `internal/engine/apply_gates.go` and whether any apply gate should know about `upnp`.
