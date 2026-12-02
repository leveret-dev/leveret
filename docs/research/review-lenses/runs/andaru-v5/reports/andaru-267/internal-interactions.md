# andaru#267, lens `internal-interactions`: discovery report

Pre-walk subagent ran and wrote its list (33 entries). It confirmed no defect; its item 1 (audit version gate) pointed
at the area of candidate 1, and its item 19 (does any Andaru nft action remove `inet miniupnpd`) is answered in the
inventory (no). Nothing was run; all verdicts are from reading the code. miniupnpd's source was not consulted, so
candidates 2, 3 and 8 rest on memory of miniupnpd and are marked.

## 1. Candidates

### C1. An existing audit database at layout 3 is refused before the migration can run
- Reach: `default`. Confidence: `sure` (traced; not executed).
- Where: `internal/audit/store_linux.go:616` (`probeDatabase`), called at `internal/audit/store_linux.go:479`;
  the changed gate is at `internal/audit/store_linux.go:524`; `LayoutVersion` at `internal/audit/model.go:21`.
- What is wrong: the PR bumps `LayoutVersion` 3 -> 4 and widens the migration gate in `openDatabase` to
  `version >= 1 && version < LayoutVersion`. But `openDatabase` calls `probeDatabase` first for every existing
  `audit.db`, and `probeDatabase` still accepts only `version == LayoutVersion || 1 || 2`. Before the PR that
  accepted 3 (as `LayoutVersion`); after it, 3 is neither `LayoutVersion` (4) nor 1 nor 2.
- Scenario: any host whose `audit.db` was created or migrated by the current release (`user_version=3`) boots the
  image with this PR. `audit.Open` -> `openDatabase` -> `probeDatabase` returns "audit database application or
  layout mismatch" at line 479, before line 524 is reached.
- Consequence: `audit.Open` fails. Its callers are `internal/engine/socket_linux.go:99` (engine start) and
  `internal/reset/reset_linux.go:275` (factory reset). So after the upgrade the engine cannot open its audit store
  (what it does then was not traced: it either does not start or runs without audit, and audited actions answer
  `AUDIT_UNAVAILABLE`), and the factory reset path that opens the store fails too.
- Why the tests miss it: `TestAuditV2MigratesAndAcceptsLaterActions` starts from layout 2, which the probe still
  accepts. No test opens a layout 3 database with the new code.
- The PR body's review finding 8 ("Layout v4 is refused by an older image") is the opposite direction and does not
  cover this.

### C2. A changed address on a listen segment does not restart miniupnpd
- Reach: `supported`. Confidence: `likely` (Andaru side traced; miniupnpd behaviour from memory).
- Where: `internal/generation/upnp.go:32` (restart only when the file's digest changes or the unit is inactive);
  `internal/render/upnp.go:114-116` (the file names listen interfaces, never their addresses).
- What is wrong: `miniupnpd.conf` carries `listening_ip=<interface name>`. The LAN address and mask are not in the
  file, so editing a listen segment's static IPv4 address (or adding/removing one) leaves the file byte-identical.
  `upnp()` then returns without restarting. miniupnpd resolves each `listening_ip` interface to an address and mask
  once at startup and uses them to accept requests and to build the SSDP `LOCATION` URL.
- Scenario: UPnP enabled on LAN `192.168.1.1/24`. The operator renumbers the LAN to `10.0.0.1/24` and applies.
  networkd changes the address; miniupnpd keeps running with the old one.
- Consequence: clients on the new subnet get no usable UPnP or NAT-PMP service (requests judged as not from a LAN
  address; SSDP answers point at an address the firewall no longer holds) until something else changes the file,
  someone presses *Clear all mappings*, or the host reboots. The status page shows miniupnpd as running.
- The render lists `/segments` as a source of the file (`internal/render/upnp.go:177`), which suggests the author
  expected segment changes to matter, but sources only label the file; the content decides the restart.
- Would settle it: miniupnpd 2.3.10 `parselanaddr()` and its interface watcher (whether LAN address changes are
  picked up at runtime), or a container run that changes the LAN address under a running daemon.

### C3. A re-created uplink interface leaves miniupnpd's rules bound to the old interface index
- Reach: `supported` (PPPoE uplink, which validation accepts as external segment). Confidence: `suspicion`
  (miniupnpd behaviour from memory).
- Where: `internal/generation/upnp.go:32`; `internal/generation/realize.go:449` (`r.sessions`, which restarts PPPoE
  sessions in the same `settle`); `internal/render/upnp.go:112` (`ext_ifname=<name>`).
- What is wrong: miniupnpd's nftables backend writes each mapping as a rule matching `meta iif` with the interface
  index it resolved from `ext_ifname`. A PPPoE interface is destroyed and created again on every reconnect (ISP
  forced reconnect, or `r.sessions` restarting pppd on an apply that changes the link's options), and so gets a new
  index. The interface name is unchanged, so `miniupnpd.conf` is unchanged and Andaru never restarts the daemon.
  Andaru's own lines use `iifname` (by name) and keep working, which hides the mismatch.
- Scenario: PPPoE uplink, a client holds a mapping, the PPP session reconnects.
- Consequence: the existing mappings' DNAT rules no longer match any packet. Inbound connections on mapped ports
  stop arriving, while miniupnpd and `GET /api/v1/status/upnp` still list the mappings as active, with frozen
  counters. A client that refreshes an existing mapping may be told it already exists.
- Would settle it: miniupnpd `netfilter_nft/nftnlrdr_misc.c` (how the DNAT rule matches the interface) and a test
  that deletes and re-creates the external interface under a mapping.

### C4. A firewall rule without ports that cannot match IPv4 from the uplink still denies every mapping
- Reach: `supported`. Confidence: `likely`.
- Where: `internal/render/upnp.go:219-228`, compared with `internal/render/nft.go:601-700` (`filter.rule`).
- What is wrong: `upnpTaken` adds the span `1-65535` for any enabled accept rule to the firewall with no ports whose
  `from` has no zone or the uplink's zone. It ignores `from.Addresses`, `from.Not`, `to.Addresses` and the address
  family. The packet filter renders the same rule only for the families and sources its addresses name. So a rule
  that can never admit an IPv4 packet from the uplink (IPv6-only sources or destinations; sources that are LAN
  networks with "any zone") is counted as "opens every port on the uplink".
- Scenario: a common rule "from any zone, source = LAN networks alias, to the firewall, all ports", or an
  IPv6-only management rule from the WAN zone with no ports. UPnP is enabled.
- Consequence: `deny 1-65535 0.0.0.0/0 0-65535` is the first permission line, so miniupnpd refuses every mapping.
  The service looks healthy (running, zero mappings). The only sign is the `UPNP_NO_PORTS` warning finding.
  `TestUPnPRuleTakingEveryPort` pins the source-narrowed IPv4 case as intended, but the PR body's round 2 finding 3
  says such rules "are taken as inside sources", which is the opposite of what the code and test do. The IPv6-only
  case is covered by neither.
- Same function, opposite direction (under-deny), lower weight: a rule's port alias is followed through `Members`
  to depth 8 here, while `filter.rule` follows a group one level only. Not a defect by itself (over-deny).

### C5. Teardown without a live generation has no UPnP cleanup, unlike IPsec, OpenVPN and add-ons
- Reach: `latent`. Confidence: `suspicion`.
- Where: `internal/generation/ownership.go:206-214`.
- What is wrong: when `p.Live == nil`, `Teardown` runs `cleanupIPsecOnTeardownIfPresent`,
  `cleanupOpenVPNOnTeardownIfPresent` and `cleanupAddonsOnTeardownIfPresent` for services a host may still run
  without a live pointer (a crashed earlier teardown, a failed activation). The PR adds nothing for
  `andaru-upnp.service` or `/run/andaru-upnp/miniupnpd.conf`.
- Scenario: `miniupnpd.conf` is on disk and the unit runs (or sits in its `Restart=always` loop), and the live
  pointer is nil when a factory reset tears down.
- Consequence: miniupnpd keeps running with `table inet miniupnpd` loaded through the reset. Deny-all drops its
  forwards and its listeners, so nothing is reachable; what is left is a daemon and a table that survive a factory
  reset until reboot, and a `Restart=always` unit that starts again whenever the file is present.
- Would settle it: which sequences leave files of a generation in `/run` with `Live == nil` (the reason the three
  sibling cleanups exist).

### C6. `settle` returns before `r.upnp` when an earlier service step fails
- Reach: `supported`. Confidence: `suspicion`.
- Where: `internal/generation/realize.go:449-463`.
- What is wrong: `r.upnp` runs after `sessions`, `openvpn`, `services` and `ipsec`, each of which returns early on
  error. On an apply that disables UPnP, `place` has already removed `miniupnpd.conf` and the new filter (without
  the mark and forward lines) is loaded. If one of the earlier steps fails, miniupnpd is not stopped by this call.
- Scenario: one apply disables UPnP and changes an IPsec connection whose reload fails.
- Consequence: until the rollback's own `settle` runs (it restarts the daemon on the restored file), miniupnpd
  serves clients against a filter that no longer admits its mappings. If the rollback's `settle` fails at the same
  earlier step, the daemon stays on a stale state. Fail-closed for traffic; the visible effect is a status that
  disagrees with the configuration.

### C7. A head that holds `upnp` cannot be read by the previous image, and the fallback does not trigger
- Reach: `supported` (OS rollback after an update). Confidence: `suspicion`.
- Where: `internal/config/model.go:18` (`schemaVersion = 4`, unchanged), `internal/config/schema.json` (new `upnp`
  section), `internal/config/store_linux.go:419-425` (`fallBack` selects `schema_version<=schemaVersion`).
- What is wrong: the older image falls back only when the head's schema version is newer than its own. The PR adds
  a top-level section without bumping the version, so after an image rollback the old engine takes the head as
  readable and then meets a section its schema does not know.
- Consequence: after rolling the OS back, the settings store may fail to load instead of falling back to the last
  version the old image saved. This follows the project's stated practice for additive sections ("`schemaVersion`
  stays"), so it may be accepted; it is listed because the downgrade design promises a fallback keyed on the version.
- Would settle it: whether the old image's root schema rejects unknown top-level properties.

### C8. Andaru's masquerade runs before miniupnpd's postrouting chain, so that chain never translates (outside lens)
- Reach: `default` with automatic outbound NAT. Confidence: `suspicion` (kernel NAT hook order from memory).
- Where: `packaging/miniupnpd/upnp.nft:17-20` (`priority srcnat + 1`), `internal/render/nft.go:317` (masquerade at
  `srcnat`).
- What is wrong: the first NAT chain that sets up a source mapping for a connection wins. Andaru's
  `fib saddr type != local oifname @uplinks ... masquerade` matches every outbound IPv4 connection first, so the
  rules miniupnpd puts in `postrouting_upnp` (source-port preservation for a mapping whose external port differs
  from the internal one, PCP PEER) are never applied.
- Consequence: a client with mapping external 5000 -> internal 6000 sends from a source port the masquerade picked,
  not 5000; peers that expect the mapped port (UDP hole punching) fail. The PR body lists this under "Not checked".

### C9. Each status poll runs a transient `andaru-realize-*` unit, which the idle checks count as activity
- Reach: `supported`. Confidence: `suspicion`.
- Where: `internal/engine/socket_linux.go:320`, `internal/reset/idle_linux.go:33,38,64`.
- What is wrong: the UPnP page polls `GET /api/v1/status/upnp`; each call runs `andaru realize upnp-status` as a
  transient unit (plus `systemctl` and two `nft` runs). Update and reset idle checks refuse while any
  `andaru-realize-*.service` is active.
- Consequence: with the page open, an update or factory-reset idle check can meet a status unit and refuse. The
  same holds for the WireGuard, IPsec and OpenVPN status pages already; the PR adds one more poller.
- Would settle it: how `checkIdleUnits` treats short-lived status units (not read).

## 2. Inventory

Obligations: O1 no consumer depended on a changed property; O2 same job elsewhere treated consistently; O3 facts
that must agree are forced to agree; O4 other settings/features; O5 shared storage, resources, global state.

| # | Altered thing | Consumers found | Verdict |
| --- | --- | --- | --- |
| 1 | `audit.LayoutVersion` 3 -> 4; events `CHECK` list; migration gate | `openDatabase` (524, 528), `probeDatabase` (616), `migrateAuditV2`, `verifySchema`, `audit.Open` callers (engine, reset) | O2 **fails**: `probeDatabase` not updated (C1). O1 holds for `migrateAuditV2`: it rebuilds `events` from the current DDL and copies rows, so v3 rows survive. O3: DDL list and Go constants agree (`upnp.mappings_cleared` in both; `validTarget` allows empty target; `actionRules` has it). |
| 2 | `config.declaration.UPnP`, `singletons`, `collections`, `objects()`, `prepareChangesWithCatalog`, `resolveReferences`, `owner()` | `loadObjectVersions` and `fallBack` (iterate `singletons`), `changeTable`, `changeTables`, snapshot view (marshals the whole config, so `upnp` is included), `lan_closure.go` restore (keeps unknown sections; `upnp` names only segments, which the full copy keeps), ctl `singletons`/`validChanged`, engine singleton route | O2 holds: every site that names `dns` as a singleton also names `upnp`, except `web/src/api.ts:348` `singletonVersion` (type union only, unused for UPnP). O3 holds for the table: `additiveDDL` is executed at open (`store_linux.go:152`) with `IF NOT EXISTS`. O1: `canonicalizeUPnP` is idempotent (default, sort, lower-case, default port), so the stored bytes round-trip. Schema version: C7. |
| 3 | `validateUPnP` in `decodeDeclaration` (every save now runs it) | all saves; segment and link edits | O1: a disabled service checks only references and syntax, so it blocks other saves only when a referenced segment is deleted (intended, same as `dns`). An enabled service refuses a save that turns a listen segment into an uplink (IPv6 SLAAC/DHCPv6 included) with an error under `/upnp/...`; intended. O2: `ipv4Uplink` matches `renderer.uplink` and `managementLAN` except that it excludes PPPoE with IPv4 `none`; the web copy `isUpnpExternal` matches. `publicIPv4` is duplicated in `config` and `render` with identical lists; nothing forces them to agree (O3, comment only), no difference today. |
| 4 | `render.Network` order: `r.upnp()` before `filterChains()`; calls `wireguards()`, `openvpns()`, `ipsecs()` | findings list, files list | O1 holds: the three helpers are pure (no findings), so no duplicate findings. |
| 5 | `filterChains`: input lines, forward line, prerouting mark line, `nftSources` | every other line of `table inet andaru`; marks `0x10000000`, `0x20000000` (IPsec policy), port-forward `ct mark` low 16 bits, ACME `ct mark` | O5 holds for marks: `0x40000000` is a free bit; all other meta-mark users test or set by mask; port forwards and ACME use the connection mark, not the packet mark; no `fwmark` routing rule exists in the render. O1 "every translation of Andaru's own is terminal" holds: `dnat`, `redirect`, and `accept` (noRedirect) all end the chain, and the mark line is appended after port forwards, 1:1 and reflection. A noRedirect forward leaves the connection unmarked, so a mapping on that port would be dropped by the forward chain; `upnpTaken` denies the port anyway. The prerouting chain now exists whenever UPnP is on; the IPsec in-tag is still prepended. O4: user rules cannot block a mapping (the accept sits before them); intended per design. |
| 6 | `upnpTaken` (reads port forwards, rules, port aliases, WireGuard, OpenVPN, IPsec) | `filter.portForwards`, `filter.rule`, `resolveService`, `wireguardListeners`, `openvpnListeners` | O2 **differs**: rule families and addresses ignored (C4). Port forwards: `spanOf(pf.Ports)` matches the forward's own parsing; IPv6 forwards excluded; source-restricted and noRedirect forwards deny their port (over-deny). WireGuard and OpenVPN ports are denied whichever interfaces admit them (over-deny, documented). `listenPort` is required >= 1, so no zero span. |
| 7 | `generation.settle` gains `r.upnp`; `Boot` gains `bootUPnP`; `allowed()` gains the path | activate, rollback, restore (`realize.go:826, 884, 980`), teardown (`ownership.go:231`), boot | Restart decision: C2, C3. Early return: C6. Teardown with a live generation stops the unit through `settle` (file leaves the set); without one: C5. `modeFor` gives `0644`, matching the render. `Boot` uses `start`, which is correct only because `Boot` runs once per boot (`andaru-network-boot.service`); nothing else calls it. |
| 8 | `table inet miniupnpd` (new kernel state) | every nft action of Andaru: `loadFilter`, `loadStatic`, `deleteTable`, aliases reload, ACME set edits | O5 holds: all name `inet andaru` only; no `flush ruleset` anywhere. `competingFilters` does not list `miniupnpd.service`, and it is disabled by preset. With deny-all or the bare filter loaded, miniupnpd's DNAT still happens but forwarding is dropped: fail-closed. Postrouting order: C8. |
| 9 | realize verbs `upnp-status`, `upnp-ctl` | `want` map, argument checks, reset-blocked list, help, man page, engine `runner.Realize` calls | O3 holds: names and argument counts agree in all six places. `runBounded` (30 s) is inside the engine's 40 s wait. Poll cost: C9. |
| 10 | engine routes and capabilities | `buildEngineRoutes`, `api.go` dispatch, contract test table, status-route count test | O3 holds by test (`TestConfigurationHTTPContract`, `TestStatusRoutesNeedStatusRead`). OpenAPI not compared by me. |
| 11 | `RealizerFacts.MiniupnpdTool` | `render/upnp.go:103`; fixtures constructing `RealizerFacts` | Holds: only the render reads it; other fixtures do not enable UPnP. |
| 12 | Web: `Snapshot.config.upnp`, nav, API methods | `UpnpScreen`, `Shell` | Holds: the screen gates the status call on `status.read` and clear on `configuration.apply`; no global per-collection label map exists in the web code that would need a new key. |
| 13 | Image: package, preset, tmpfiles, unit | `Containerfile` copies `packaging/systemd/andaru-*.service` by glob, so the new unit is installed | Holds. |

## 3. Outside my lens

- `ParseUPnPMappings` depends on the exact JSON form nft prints for miniupnpd's protocol match (`@nh,72,8`); a named
  form with a string right-hand side other than `meta l4proto` would drop every mapping from the status.
- `ReadUPnPStatus` reads `is-active` and then lists the chain; a restart in between answers 503 once.
- Fixed listener ports 1900/udp, 2869/tcp and 5351/udp can collide with an add-on on host networking that speaks
  SSDP.

## Not checked

- miniupnpd's source (C2, C3, C8 rest on memory), and nothing was executed.
- What the engine does when `audit.Open` fails (C1's exact user-visible result).
- `internal/engine/openapi.json` against routes and types; `web/src/screens/UpnpScreen.tsx` beyond its API calls;
  the test files; `scripts/ci/image-smoke.sh`.
- SELinux labelling of miniupnpd started from `andaru-upnp.service`.
- Whether `runner.Realize` serialises verbs (a 30 s clear holding up an apply).
- Add-on listeners admitted by anything other than rules, against the deny list.
