# andaru#267 — lens `claims-vs-code` (discovery stage)

Pre-walk subagent ran and its list was used as a cross-check (its item 2, "mark has no `ct state new`", is not a
defect: a NAT chain only sees a connection's first packet). Nothing was run in a kernel; no private copy was made.
miniupnpd behaviour was checked against upstream `miniupnp/miniupnp` master (`VERSION` 2.3.11), not against Fedora's
2.3.10 build; rows that rest on it say so.

## 1. Candidates (15)

| # | Reach | Confidence | Location | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C1 | supported | likely | `internal/config/upnp.go:101-106` (claim: PR body "Validation refuses configs that cannot work"; design "hold a static IPv4 address, which miniupnpd binds") | A listen segment only needs *a* static IPv4 address. miniupnpd refuses to start when a listening interface's address is not reserved/private. | LAN segment numbered from a public routed block (a topology the design itself names: "a routed block"), or a LAN whose first address is public beside a private one; UPnP enabled with an allow rule for it. | Save and apply succeed. miniupnpd exits at start; `Restart=always` + `StartLimitIntervalSec=0` restarts it every 5 s forever. UI shows only "not running". | Upstream `miniupnpd.c` `parselanaddr`: `if(!addr_is_reserved(&lan_addr->addr)) { "Error: LAN address contains public IP address" … return -1; }`, and `getifaddr` yields one address per interface. Settle: start Fedora's 2.3.10 with `listening_ip=<if with public addr>`. |
| C2 | default | likely | `internal/render/upnp_integration_linux_test.go:69-82` vs PR body "Removing either `fib` guard fails the test" | The test cannot detect removal of Andaru's own guard (`internal/render/upnp.go:86`) while miniupnpd's jump guard stays. | Drop `fib daddr . iif type local` from the mark line; run `TestUPnPInNamespace`. | Stated verification is stronger than the evidence; a regression of the Andaru-side guard is caught only by the golden text. | Without the guard the packet to `10.2.0.3:4000` is marked, but miniupnpd's guarded jump does not translate it, so `ct status dnat` is false and the upnp accept does not match: every assertion still passes. Settle: mutate and run. |
| C3 | default | sure | `internal/render/upnp_integration_linux_test.go:36-39`; PR body "a mapping is forwarded", "(verified)" | The namespace test never runs miniupnpd. It adds hand-written rules, and they are not the form miniupnpd writes: comment says "it matches the protocol byte raw", rule uses `meta l4proto tcp`. | Read the test. | "A mapping miniupnpd adds is forwarded" is shown only for a rule shape miniupnpd does not produce; daemon/table integration (chain names, `inet` family, init) has no repeatable test. | Test doc comment line 12 says "a mapping miniupnpd adds". Recorded fixture in `internal/generation/upnp_test.go:102` shows the real form (`@nh,72,8`). |
| C4 | supported | sure | `internal/config/upnp.go:129`, `:148`; PR body "no `allow` rule covering a listen subnet"; design "without one, every request is refused" | The check is "some allow *overlaps* a listen subnet", ignoring order and coverage. | ACL `[deny 0.0.0.0/0 1-65535, allow 192.168.1.0/24 1024-65535]` (first match wins), or allow for one `/32`, or one listen segment covered and another not. | Config that maps nothing passes validation; the stated universal ("refuses configs that cannot work") does not hold. | `allows = true` on any `prefix.Overlaps`; no shadowing analysis. |
| C5 | default | sure | PR body round-2 row 3 ("such rules are taken as inside sources") vs `internal/render/upnp.go:219-227`, `internal/render/upnp_test.go:84-89`; warning text `upnp.go:152`; design line 129 | Three statements disagree with the head. Code treats an any-zone, port-less accept rule as opening every port *even with sources named*; also a rule from the uplink zone narrowed to an admin source. | Rule "from WAN zone (or any), source = admin address, to firewall, no ports" — ordinary remote-admin rule. | `deny 1-65535` is rendered: UPnP maps nothing, with only a render warning. Warning advises "Name the rule's ports, zones or sources"; naming sources changes nothing. Design says the case is "any network, no sources, no ports". | `uplink := Contains(from.Zones, ext.Zone) \|\| len(from.Zones)==0`; `from.Addresses` never read. Test asserts deny for `{"203.0.113.7/32"}`. |
| C6 | supported | likely | `packaging/miniupnpd/upnp.nft:13`; claims: PR body "decrypted policy-based IPsec traffic are never handed to a mapping", design lines 68-70 | Only Andaru's mark skips policy-IPsec traffic. miniupnpd's jump has the `fib` guard but no IPsec guard, so its DNAT still rewrites decrypted traffic that arrives with the uplink as iif and a firewall-local destination. | Policy-based IPsec tunnel, remote peer connects to a firewall address on a port a LAN client mapped; a rule admits the IPsec zone to the LAN. | The connection is translated to the mapping's client and delivered by the user's rule instead of reaching the firewall. Same class as round-2 finding 1, which was fixed for routed hosts only. | DNAT happens at `dstnat + 1` regardless of the mark; the mark only gates the `upnp` accept. Settle: namespace test with xfrm policy, or confirm whether miniupnpd's `iif` match sees decrypted packets (it does for policy mode: no xfrm interface). |
| C7 | default | sure | `docs/superpowers/specs/2026-11-28-upnp-natpmp-design.md:157-163` vs tests and PR body round-1 row 3 | Design "Testing" lists tests that do not exist. | Read tests. | Docs overstate coverage; PR body itself says "Boot start and the audit row stay untested". | No test calls `bootUPnP`. `TestUPnPAPI` (`internal/engine/upnp_api_test.go`) uses one actor with `ConfigurationApply` and `audits` nil: no capability gate, no audit row. No UPnP change-attribution test in `internal/config/upnp_test.go`. Validation table lacks "listen segment is an uplink" and the 16/64 limits. |
| C8 | default | sure | PR body "Verification" (container run; local `go test`, Vitest 610/611) | Not reproducible from the repository. | — | Claims "static-forward port 8080 and port 80 are refused", "`friendly_name` is not compiled in", "no lease file", "deleting its rule … corrupts the daemon's cache (verified)", "2.3.10" have no artifact, script or log. Two suite failures are excused as load without evidence. | Nothing under the checkout runs miniupnpd; Containerfile installs unpinned `miniupnpd`. |
| C9 | supported | sure | `internal/generation/upnp.go:32` vs design lines 36-37, 84 and `docs/dev/core-api.md` ("restarts it only when that file's content changed") | Code also restarts when the unit is not `active` or the previous digest is empty. `is-active` is false for `activating` (start-pre, auto-restart back-off). | Two applies in quick succession, second leaves the file unchanged while the first restart is still activating. | An extra queued restart; harmless for mappings (none yet) but the "only" in the docs is untrue. | Covered by `TestUPnPStartsWhenInactive`, so behaviour is intended; text is stale. |
| C10 | supported | suspicion | `internal/render/upnp.go:111`, `internal/generation/upnp.go:32` (outside lens) | `miniupnpd.conf` names listen interfaces, not addresses; restart is keyed on file digest only. | Change a listen segment's static address/subnet; apply. | File unchanged, no restart; miniupnpd keeps the address and mask it read at start (SSDP LOCATION, LAN-membership checks) until something else restarts it. | Upstream reads `lan_addr` once in `parselanaddr`. Settle: check whether 2.3.10 re-reads LAN addresses on netlink events. |
| C11 | latent | suspicion | `internal/config/upnp.go:155-165` comment "that miniupnpd accepts as external" (duplicated `internal/render/upnp.go:273`) | Reserved list may be narrower than miniupnpd's `addr_is_reserved`. | `externalAddress` in e.g. `192.88.99.0/24`, `192.31.196.0/24`, `192.52.193.0/24`, `192.175.48.0/24`. | Validation accepts; miniupnpd exits with "ext_ip contains reserved / private address"; crash loop as C1. | Upstream `miniupnpd.c:2100-2104` exits on a reserved `ext_ip`. The extra ranges rest on memory (table in `upnputils.c` not read). |
| C12 | supported | sure | `internal/engine/upnp_api.go:59-62`, `internal/generation/upnp.go:226`; docs "409 `UPNP_NOT_RUNNING` when it is stopped" | Not true over the range: status read failing + stopped gives 502 (acknowledged in round 2 row 8, docs unchanged). A crash-looping unit gives 409 "apply an enabled UPnP service first" although one is applied. | C1/C11 state, or status verb failing. | Operator gets a misleading instruction; API doc/OpenAPI contract inexact. | `is-active` false in auto-restart. |
| C13 | default | sure | PR body "The rendered ACL also denies the ports taken by static forwards, by WAN-to-firewall accept rules, by WireGuard listeners and by IPsec NAT-T" vs `internal/render/upnp.go:235-240` | Delivered but not disclosed in the PR body: enabled OpenVPN servers' ports, and rules from *any* network. Also over-deny not disclosed: WireGuard ports with `allowListenPort: false`, OpenVPN servers not reachable from the uplink. | — | Reviewer of the PR text misses part of the behaviour; docs do list OpenVPN. | Code and `TestUPnPDeniesFirewallListeners`. |
| C14 | latent | suspicion | `internal/render/upnp.go:181-255` vs "clients get an error rather than a dead or hijacking mapping" | `upnpTaken` enumerates Andaru's own listeners only. Add-on (Podman/netavark) published ports are not denied. | Add-on publishes port P on the uplink; LAN client maps P. | Either the mapping or the add-on silently loses the port. | PR "Not checked" names netavark; the universal claim is still made. Settle: priority of netavark's DNAT chain vs `dstnat + 1`. |
| C15 | latent | suspicion | `internal/render/upnp.go:128-132`, schema max `100000000` (outside lens) | `bitrate_*` = kbps × 1000 reaches 1e11, above the `ui4` IGD variables. | Set 10 Gbit/s or more (≥ 4294968 kbps). | Clients see a wrapped or invalid bitrate. | miniupnpd parses with `strtoul` (64-bit) and reports in a 32-bit SOAP type. |

## 2. Inventory (statement → verdict)

PR body / design / `core-api.md`:

| Statement | Verdict | Reason |
| --- | --- | --- |
| Singleton `/api/v1/config/upnp`, versioned like `dns`, own `upnp_changes` table, `If-Match: "upnp.<version>"` | holds | `sqlite.go:84,116,150`, `changes.go:193,295,835`, `cmd/andaru/ctl.go:51,60`. Delete/re-create path not exercised (same index pattern as `dns`). |
| Fields: enable, uplink, listen, upnp, natpmp, secure mode default on, override or STUN, bitrates, ordered ACL | holds | `config/upnp.go:12-25`, `canonicalizeUPnP`; schema limits 16 / 64 / 1..100000000 match the design. |
| "Anything the ACL does not allow is denied" | holds | `render/upnp.go:175` final `deny 0-65535 0.0.0.0/0 0-65535`; upstream default is accept, so the line is required and present. |
| "ports below 1024 are never mapped" | holds | allow lines always `1024-65535` (`render/upnp.go:165`). |
| Validation: external not an IPv4 uplink / all-private static | holds | `config/upnp.go:78-84`; dynamic uplinks unchecked by design. |
| Validation: listen uplink / external / no static IPv4 | holds as written; C1 for "cannot work" | |
| Validation: no protocol; private override; override+STUN | holds | `:109-116,145`. C11 on the reserved list. |
| Validation: allow covering a listen subnet | **C4** | |
| "A disabled service keeps only its references and syntax, so it never blocks other saves" | holds | Only segment existence, duplicates and field syntax run when disabled; `TestUPnPDisabledKeepsOnlyReferences`. |
| Own `table inet miniupnpd`; unit creates and destroys it | holds | `upnp.nft`, `ExecStartPre`, `ExecStopPost`. Upstream `init_redirect` only connects, so pre-created chains are needed and present. |
| "Atomic apply only replaces `table inet andaru`, so mappings survive" | holds | No `flush ruleset` anywhere; `nft.go:326`, `ownership.go:101` touch `inet andaru` only. |
| "A changed file restarts miniupnpd" / "only when changed" | holds / **C9** | |
| Mark `0x40000000` on new, untranslated IPv4 from uplink to own address | holds | Appended last (`nft.go:263`); dnat/redirect/accept are terminal; no collision with `0x10000000`, `0x20000000`, port-forward ct marks, `acmeMark` (ct mark). |
| Forward accept needs the mark and only towards listen interfaces | holds | `render/upnp.go:81`, golden line 163. |
| "Port forwards whose filter rule is not `auto` gain nothing" | holds | Translated packets never reach the mark line; namespace test port 3000. |
| Routed hosts never handed to a mapping; jump guarded by `fib` | holds | `upnp.nft:13`; upstream DNAT rule matches iif, proto, dport only. |
| Decrypted policy-based IPsec never handed to a mapping | **C6** | accept guarded, translation not. |
| Static forwards win (`dstnat` before `dstnat + 1`) | holds | Chain priorities; `noRedirect` entries are also denied in the ACL. |
| ACL denies static forwards, WAN-to-firewall rules, WireGuard, NAT-T | holds, incomplete disclosure **C13**; text conflicts **C5**; gap **C14** | IPsec 4500 gating matches `ipsecListeners`. Rule `not` applies to addresses only, so zone test is right. |
| "TCP-only port is denied to UDP mappings too" | holds | Upstream permission lines carry no protocol. |
| `GET /status/upnp` (`status.read`): protocol, ports, client, description, counters | holds | `security.go:121-124`; upstream rule has `counter` and USERDATA description; parser matches recorded fixture. |
| `POST …/clear` (`configuration.apply`), audited `upnp.mappings_cleared`, layout v4 | holds | `audit/model.go`, `sqlite.go` CHECK, migration `version < LayoutVersion`. Audit row untested (C7). |
| "409 `UPNP_NOT_RUNNING` when it is stopped" | **C12** | |
| "secure mode refuses `DeletePortMapping` from anyone but the client" | holds | Upstream `upnpsoap.c` DeletePortMapping checks `SECUREMODEMASK` against `clientaddr`. |
| "Deleting its rule … corrupts the daemon's cache (verified)" | unexamined | **C8**. |
| UI: Services → UPnP & NAT-PMP, settings, ACL, mappings with DHCP host names, clear behind confirmation | holds | `Shell.tsx`, `UpnpScreen.tsx:202,418-422,455` (IPv4 leases). |
| Image: installs `miniupnpd`, stock unit disabled, ships unit and `upnp.nft` | holds | `Containerfile`, preset. Version unpinned. |
| Out of scope list; `ipv6_disable=yes` | holds | `render/upnp.go:123`. |
| Design: "Teardown (factory reset) stops it" | holds for a live generation | `Teardown` → `settle(set, keep)` → `upnp` stop. No cleanup when `p.Live == nil` (IPsec, OpenVPN, add-ons have one). |
| Design: boot queues the start | holds | `boot.go:228`; untested (C7). |
| Design "Testing" list | **C7** | |
| Verification: container run | **C8** | |
| Verification: `TestUPnPInNamespace` in CI root suite; seven checks | holds | `root-tests.sh`, `ci.yml` installs `upnp.nft`; each listed check has an assertion. Simulated rules **C3**. |
| "Removing either `fib` guard fails the test" | **C2** | |
| Local `go vet` / `go test` / Vitest results | unexamined | **C8**. |

Comments and test names in the diff:

| Statement | Verdict | Reason |
| --- | --- | --- |
| `upnp.go:33` "restart, never start" | holds for apply; boot uses `start` (fresh boot, no stale start) | |
| `publicIPv4` "that miniupnpd accepts" | **C11** | |
| `render/upnp.go:137` "miniupnpd takes the interface's first address" | holds | upstream `getifaddr`. |
| Test comment "it matches the protocol byte raw" | **C3** | |
| `TestUPnPStartsWhenInactive` "crashed is started again by the next apply" | holds | asserts `restart --no-block`. |
| Fixture "Recorded from miniupnpd 2.3.10 with nft 1.1.6" | unexamined | consistent with upstream rule layout. |
| Review-table verdicts (rounds 1-2) | spot-checked; row 3 of round 2 **C5**, row 8 **C12** | Named tests exist: `TestUPnPPPPoEWithoutIPv4`, `TestUPnPDeniesFirewallListeners`, `TestUPnPNeedsManagement`, `TestUPnPDisabledKeepsOnlyReferences`, `TestUPnPSTUNHostCase`, `TestUPnPUplinkWithAPublicAddress`. |

## 3. Outside my lens

- With STUN configured, upstream miniupnpd exits when STUN fails at start ("Performing STUN failed. EXITING"); an unreachable STUN server means a permanent 5 s restart loop with no surfaced error.
- miniupnpd's DNAT rules match the uplink by interface index; a PPPoE reconnect that recreates the interface may strand them.

## Not checked

- `internal/engine/openapi.json`, man pages beyond the diff hunks, `web/src/upnpEdit.ts`, `UpnpScreen.test.tsx`, `web/src/api.ts`, `types.ts`.
- Web review-table claims (If-Match base version, focus, responsive table).
- Fedora's actual build options and version (2.3.10, `ENABLE_LEASEFILE`, `friendly_name`); upstream master was read instead.
- miniupnpd's reserved-address table (`upnputils.c`) and permission-line parser were not read line by line.
- PCP PEER rules against Andaru's masquerade order; netavark priorities.
- Nothing was executed: no Go tests, no namespace test, no mutation for C2.
