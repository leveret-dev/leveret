# andaru#267, lens `state-consistency`: discovery report

Checkout read at branch `pr`. Nothing was run. The pre-walk subagent finished and its list was used as a
cross-check; its one "likely defect" (typed write path not canonicalised) does not hold, see inventory row C1.
Claims about miniupnpd's internals rest on memory of its source, except where a fixture in the checkout
confirms them; each such candidate says so.

## 1. Candidates

### SC-1. Mappings bind the uplink by interface index; a re-created uplink leaves them dead but still listed
- Reach: `supported` (PPPoE uplink, which `ipv4Uplink` accepts; also any uplink device networkd re-creates).
  Confidence: `likely`.
- Where: `internal/generation/upnp.go:23-46` (restart decision), `internal/config/upnp.go:42-45` (PPPoE accepted),
  fixture `internal/generation/upnp_test.go:102-109` (`meta load iif => reg 1`, i.e. an ifindex compare).
- Wrong: miniupnpd's DNAT rules match `iif` (an index resolved when the rule is added). The holder (rules in
  `table inet miniupnpd` plus miniupnpd's in-memory list) is keyed by an index; the source (the uplink device)
  gets a new index when a PPPoE session re-dials or when `settle` deletes and re-creates a device
  (`networkctl delete`, `r.sessions`). `miniupnpd.conf` only holds the name, so its digest is unchanged and
  `upnp()` returns without a restart.
- Scenario: PPPoE uplink, clients hold mappings, the ISP drops the session (daily on many lines) and `ppp0`
  comes back with a new index. Or an apply that re-creates the uplink's VLAN/bond device.
- Consequence: every existing mapping stops forwarding. miniupnpd still believes it holds them, the status API
  and UI still list them as active (counters frozen), and clients are told nothing, so inbound service is lost
  until each client happens to renew. A renewal of an existing mapping may be answered from miniupnpd's cache
  without rewriting the rule.
- Settles it: read `nftnlrdr_misc.c` of 2.3.10 (`NFT_META_IIF` versus `IIFNAME`), or re-dial PPPoE in the
  namespace test and probe an existing mapping.

### SC-2. A listen segment's address change does not reach miniupnpd
- Reach: `supported`. Confidence: `likely` (miniupnpd behaviour from memory).
- Where: `internal/render/upnp.go:114-116` (`listening_ip=<ifname>`), `internal/generation/upnp.go:32`.
- Wrong: the conf names listen interfaces, not addresses. miniupnpd resolves the address and mask once at
  start (LAN address list, NAT-PMP sockets bound per address, SSDP `LOCATION`, the "is this peer on my LAN"
  check). Changing a listen segment's static IPv4 address or prefix changes nothing in the file, so the
  digest matches and no restart is queued. The file's own `sources` list names `/segments`, yet content
  equality is the only trigger.
- Scenario: UPnP enabled on LAN 192.168.1.1/24; operator renumbers the segment to 10.0.0.1/24 and applies.
- Consequence: miniupnpd keeps serving the old subnet: NAT-PMP/PCP sockets stay on an address the interface
  no longer has, SSDP advertises the old address, requests from the new subnet are refused as not-LAN, and
  mappings to old-subnet hosts stay in the table. It stays wrong until an unrelated conf change, a manual
  "Clear all mappings", or a reboot. The validation side did follow the change (the ACL-covers-listen check
  uses the new subnet), so config says fine while the daemon disagrees.
- Settles it: change the LAN address in a container run of 2.3.10 without restarting it.

### SC-3. Cosmetic edits restart miniupnpd and drop every mapping
- Reach: `supported`. Confidence: `sure`.
- Where: `internal/render/upnp.go:162-165` (`# <description>` lines), `:128-133` (bitrates), `:157`;
  `internal/generation/upnp.go:32`.
- Wrong: the invalidation key is the whole file's digest, and the file carries text that does not affect any
  mapping: ACL rule descriptions as comments, the reported bitrates, comment headers. The mechanism reacts to
  changes that do not matter and throws away valid state.
- Scenario: operator fixes a typo in an ACL rule's description, or edits the reported download rate, and
  applies.
- Consequence: all clients lose their port mappings (the PR body promises mappings survive applies that
  "leave miniupnpd.conf unchanged", which an operator will read as "do not change UPnP behaviour"). The UI
  gives no warning that this save will drop mappings.

### SC-4. Any unrelated port-taking change drops every mapping
- Reach: `default` for a box with UPnP on. Confidence: `sure`.
- Where: `internal/render/upnp.go:151-161, 183-256`.
- Wrong: same mechanism as SC-3, different source. Adding or removing a static port forward, a WAN-to-firewall
  accept rule, a port alias member, a WireGuard listener, an OpenVPN server or an IPsec NAT-T connection
  changes a `deny` line, hence the digest, hence a full restart, including mappings on unrelated ports.
- Consequence: an apply that has nothing to do with UPnP silently clears every client's mapping. Separate
  from SC-3 because here the conf change is meaningful; only the blast radius is wrong. Design doc
  `docs/superpowers/specs/2026-11-28-upnp-natpmp-design.md:84-87` accepts restart-on-change but does not say
  that unrelated objects trigger it.

### SC-5. "Clear" can report failure, and audit `failure`, after the mappings were dropped
- Reach: `supported`. Confidence: `likely`.
- Where: `internal/generation/upnp.go:225-233`, `internal/engine/upnp_api.go:74-83`, `cmd/andaru/wgstatus.go:34-36`
  (30 s bound), `packaging/systemd/andaru-upnp.service:15-20`.
- Wrong: `systemctl restart` (blocking) is stop, `ExecStopPost` (table destroyed, mappings gone), then start.
  If the start step fails or outlasts the bound (STUN server slow, listen interface momentarily without an
  address so miniupnpd exits and the unit goes to auto-restart), the verb returns an error, or the 30 s/40 s
  context kills `systemctl` while the job continues. The same happens when the HTTP client disconnects
  (`r.Context()` is the parent of the clear context).
- Consequence: the API answers `502 UPNP_CONTROL_FAILED` and the audit row is finished as `failure` for an
  action that did happen: every mapping was cleared. The audit trail then describes something that did not
  occur ("clear failed").
- Settles it: run clear with a miniupnpd that fails to start.

### SC-6. Status joins two separate nft listings by rule handle; a restart in between mislabels mappings
- Reach: `default` (narrow race). Confidence: `suspicion`.
- Where: `internal/generation/upnp.go:82-91, 109, 175`.
- Wrong: rules come from `nft -j list chain` and descriptions from a second `nft --debug=netlink list chain`.
  Handles are unique only within one table lifetime; a restart (apply, clear, crash with `Restart=always`)
  destroys and re-creates the table, and handles start again from the same small numbers. The identity
  "handle" does not include the table instance.
- Scenario: status read while miniupnpd restarts and a client re-maps between the two listings.
- Consequence: a mapping is shown with another mapping's description (the "by whom" the feature exists for),
  or with none. Also, a restart between `is-active` and the first listing gives `503` instead of "running, no
  mappings". Self-heals on the next poll.
- Settles it: one listing that carries both (`nft -j` does not print userdata, so it needs the debug listing
  alone, or a re-check of the chain handle).

### SC-7. Established flows through a removed mapping keep working
- Reach: `default`. Confidence: `suspicion`.
- Where: `internal/generation/upnp.go:30-34, 225-233`, `internal/render/upnp.go:81`; no conntrack handling
  anywhere (`grep conntrack` finds none in `internal/generation`).
- Wrong: clearing, an ACL change to `deny`, disabling the service or removing a listen segment all remove the
  DNAT rule, but conntrack entries created through it remain and Andaru's established-accept keeps passing
  them.
- Consequence: after "Clear all mappings" the UI says "Every mapping was cleared" and shows none, while an
  inbound TCP session or a busy UDP flow to the LAN host continues for as long as it stays alive. An operator
  clearing mappings to cut off a host is not cutting it off.
- Settles it: namespace test: map, open a flow, clear, keep sending.

### SC-8. Teardown with no live generation leaves miniupnpd and its table behind
- Reach: `latent`. Confidence: `likely`.
- Where: `internal/generation/ownership.go:206-214` versus `internal/generation/upnp.go:28-29`
  (`!want && !had` returns nil); sibling `internal/generation/ipsec.go:197-211, 250-251`.
- Wrong: IPsec, OpenVPN and add-ons each have a `cleanup…OnTeardownIfPresent` for the case where the pointers
  say nothing is live but the files and the daemon exist (an activation killed after `place`/`settle` and
  before `writePointers("activate:pointers-live")`, most plainly on the first apply). UPnP has no such
  sibling.
- Consequence: after a factory reset in that state, `andaru-upnp.service` keeps running on the old
  `miniupnpd.conf` in `/run`, with `table inet miniupnpd` loaded and `Restart=always`, until reboot. Andaru's
  deny-all filter blocks the traffic, so the effect is a leftover daemon, file and table that describe a
  configuration that no longer exists.

### SC-9. Web: after a refused stale save, Reset restores the stale version and the advice does not fit
- Reach: `supported` (two operators or two tabs). Confidence: `likely`.
- Where: `web/src/screens/UpnpScreen.tsx:133-140, 165-171`, `web/src/api.ts:142`.
- Wrong: on `412` nothing reloads the resource. `current`, `serverVersion` and `baseVersion` stay at the stale
  copy, so `remoteChanged` stays false and "Reset" re-seeds the draft and `baseVersion` from that same stale
  copy. The message says "Close the panel to see what is saved", and this screen has no panel.
- Consequence: the operator resets, edits again and is refused again, until they find the "Refresh" button;
  the yellow "changed elsewhere" banner appears only after a manual refresh.

### SC-10. Web: host names are joined to mappings by current IPv4 lease
- Reach: `default`. Confidence: `suspicion`.
- Where: `web/src/screens/UpnpScreen.tsx:202, 450-452`.
- Wrong: a mapping's client is an address captured when the mapping was made; the name shown is whoever holds
  that address in Kea now. Mappings have no lease file and UPnP IGD mappings may have no expiry, so they can
  outlive the DHCP lease.
- Consequence: the table attributes a mapping to a host that did not create it, and the mapping itself then
  forwards an external port to that new host. The second half is inherent to miniupnpd; the first is this
  screen presenting a derived fact as current.

### SC-11. Image rollback after this change: audit layout 4 and a saved `upnp` object
- Reach: `supported` (`andaru realize update-rollback`). Confidence: `suspicion`.
- Where: `internal/audit/model.go:21`, `internal/audit/store_linux.go:524-529`; `internal/config/model.go:18`
  (`schemaVersion` stays 4 while the declaration gains a top-level `upnp`).
- Wrong: the first start on the new image rewrites the audit database to layout 4 (irreversible), whether or
  not UPnP is ever used. An older image answers `version != LayoutVersion` with "layout mismatch". Likewise a
  saved `upnp` object is a key the older schema does not know, under an unchanged schema version.
- Consequence: after rolling the image back, audit storage does not open (and with it everything gated on
  audit), and a configuration holding `upnp` may not load. The PR body records the audit half as rejected
  ("same accepted pattern as the v3 bump"); the config half is not mentioned. Not traced into the older
  image's code, which the replay rules keep out of reach.

### SC-12. Two copies of the "public IPv4" rule and of the model
- Reach: `latent`. Confidence: `sure` that they are copies; no divergence today.
- Where: `internal/config/upnp.go:154-164` and `internal/render/upnp.go:272-283`;
  `internal/config/upnp.go:12-25` and `internal/render/upnp.go:22-42`; `web/src/upnpEdit.ts:30-41`.
- Wrong: validation accepts an uplink because one copy calls an address public; the renderer emits `ext_ip`
  only if its own copy agrees. If they drift, validation passes and miniupnpd silently maps nothing. One
  present asymmetry: `ownAddresses` (`internal/config/services.go:54`) sorts addresses, the renderer takes
  the first public one in declared order. Both find "any public", so the result agrees today.

## 2. Inventory and verdicts

Obligations: O1 change reaches holder, O2 undone everywhere, O3 intermediate states, O4 nothing lost,
O5 history-independent, O6 identity complete.

**R1. miniupnpd's running state (memory, sockets, rules in `table inet miniupnpd`).**
Source: `miniupnpd.conf` of the live generation, plus host facts the conf only names (interface addresses and
indexes). Learns of change: `upnp()` digest compare in `settle`; `bootUPnP`; clear.
- O1: conf content change: holds (digest differs, restart). Unit not active: holds (restart). Listen address
  change: **fails, SC-2**. Uplink index change: **fails, SC-1**. Over-reaction: **SC-3, SC-4**.
- O2: holds. Failed activation restores with `settle(next, restored)`, digests differ again, second restart;
  `Rollback` uses `from = replaced(g)` so a killed activation still restarts toward the old file. Removal goes
  through `stop` and `ExecStopPost`. Exception: **SC-8**.
- O3: `place` writes the file before `settle` restarts, and the filter loads before both; a window with old
  daemon and new filter exists and is short. `ConditionPathExists` plus `Restart=always` cover a missing
  file. Acceptable. Established flows: **SC-7**.
- O4: mappings are dropped by design on restart; over-broad triggers are SC-3 and SC-4.
- O5: `restart`, never `start`, on apply, so a queued start that read the old file cannot win: holds. Boot
  uses `start`, on an empty `/run`: holds.
- O6: digest of the file is the identity; it omits addresses and indexes: SC-1, SC-2.

**R2. `table inet miniupnpd` versus Andaru's `table inet andaru`.**
Source: `packaging/miniupnpd/upnp.nft`, loaded by `ExecStartPre`. Other writers: Andaru's filter loads.
- O1/O4: every Andaru load replaces only `table inet andaru` (`internal/render/nft.go:326`,
  `internal/generation/ownership.go:101`); no `flush ruleset` in the tree. Holds.
- O3: `ExecStartPre` deletes and re-creates the table, `ExecStopPost` destroys it, also on a crash, so the
  table never outlives the daemon's memory. Holds.

**R3. Rendered `miniupnpd.conf` (derived from the declaration).**
Source: `/upnp`, port forwards, rules, port aliases, WireGuard, OpenVPN, IPsec, segments, links, host facts.
- O1: rendered on every apply from the whole declaration: holds. Its `sources` list omits `/links`,
  `/management` and `/zones`; the list is display metadata only (no consumer decides on it), so no effect
  found.
- O5: deny spans sorted and compacted, listen names sorted, UUID from the segment ID: output is
  order-independent. Holds.
- Copies of rules: SC-12.

**R4. Mark and forward-accept lines in Andaru's table.** Derived in the same render from the same
`upnpInterfaces()` as the conf, so they cannot disagree with it. O1–O6 hold.

**R5. Status snapshot (temp file in the state directory, then the API response, then the UI).**
Source: systemd unit state and the nft chain.
- O1: recomputed per request; UI polls every 15 s and reloads after clear. Holds, stale by at most a poll.
- O3/O6: two listings joined by handle: **SC-6**.
- O4: temp file removed by `defer`; a killed engine leaves `upnp-status-*.json` behind, as its `wg-`,
  `ipsec-` and `openvpn-` siblings do. No cleanup found for any of them; not new.
- Derived host names: **SC-10**.

**R6. Audit record of a clear.** Source: what systemd actually did. **SC-5**. Intent is durable before the
restart and finished on a background context, so a record is never left pending by a cancelled request:
holds.

**R7. Audit database layout 3 to 4.** Migration rebuilds `events` for any `1 <= version < LayoutVersion`
and the test appends the new action after migrating. Forward path holds on reading; backward: **SC-11**.

**C1. Saved `upnp` singleton (`upnp_changes`, declaration document).**
Source: client writes. 
- O1/O5: the typed write path marshals the declaration and runs `decodeDeclaration`, which validates and then
  `normalizeDeclaration` → `canonicalizeUPnP` (`internal/config/changes.go:863`, `schema.go:144`). Stored form
  is canonical whichever path wrote it, and change detection compares canonical bytes
  (`changes.go:967-968`). The pre-walk's suspected defect does not hold.
- O2: versions and rollback are the generic singleton machinery; `upnp` is added to `singletons`,
  `objects()`, `changeTables`, `changeTable()`, `owner()`, `resolveReferences`, the engine route and the CLI
  lists. No missed enumeration found by searching every `"dns"` site.
- O4: validation indexes (`/upnp/listenSegments/N`) are computed before the sort, so they name the submitted
  positions. Holds.
- Cross-object: the whole declaration is validated on every save, so a later segment change that breaks an
  enabled service is refused with a `/upnp/...` path. Holds.

**W1. Web draft, `baseVersion`, `savedOverride`, `seen`.**
Source: `GET /config/upnp` and the snapshot.
- O1: reads are sequence-numbered and a save's answer overrides any read started before it; a dirty draft is
  never overwritten. Holds, except after a refused save: **SC-9**.
- O4: `upnpPayload` writes every field the engine models; switching address mode drops the other mode's
  value on purpose. Holds.
- O5: `load()` fetches the snapshot and the object in two requests, so the draft's segment list and the
  object can be of different versions for one render; the next read corrects it.

**W2. Schema copies** (`schema.json`, `openapi.json`, `web/src/types.ts`, Go structs): field names and
optionality compared by reading the structs and the TypeScript model only; `schema.json` and `openapi.json`
were not compared line by line (see Not checked).

## 3. Outside my lens

- `internal/generation/upnp.go:78-80`: any `is-active` failure reads as "stopped", so a systemd error shows a
  healthy service as not running and hides the clear button (the PR body records this as rejected).
- `web/src/screens/UpnpScreen.tsx:444`: row key is `protocol/externalPort`; two mappings on one port that
  differ only by remote host would share a key.
- `internal/render/upnp.go:183-256`: ports published by add-on containers are not in the deny list (the PR
  body lists add-on DNAT as not checked).

## Not checked

- miniupnpd 2.3.10 source was not consulted; SC-1, SC-2 and SC-5 rest on memory plus the test fixture.
- `internal/config/schema.json` and `internal/engine/openapi.json` against the Go structs, field by field.
- The older image's behaviour for SC-11 (out of reach under the replay rules).
- `internal/render/upnp_integration_linux_test.go` and the web test file beyond a grep.
- Nothing was executed.
