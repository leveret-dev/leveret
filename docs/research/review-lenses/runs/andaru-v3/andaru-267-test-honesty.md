# andaru#267, lens: test honesty (discovery stage)

Method: read the PR body and the whole diff, then the tests beside each behaviour. Mutations were run in a private
copy (deleted afterwards) against the non-integration tests of the touched package only
(`go test ./internal/<pkg>/ -run 'UPnP|NetworkGolden'`, or the whole package where noted). "Survived" means every
such test still passed with the behaviour broken. Integration-tagged and root-only tests were not run.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
| --- | --- | --- | --- | --- | --- |
| 1 | Medium | default | sure (mutation survived) | `internal/generation/upnp_test.go:43` | The assertion that an unchanged `miniupnpd.conf` does not restart miniupnpd cannot fail. |
| 2 | Medium | default | likely (by reading, not run) | `internal/render/upnp_integration_linux_test.go:69-82`, PR body "Removing either `fib` guard fails the test" | Removing the `fib` guard of Andaru's mark line alone does not fail the namespace test. |
| 3 | High | default (every upgraded install) | sure by reading | `internal/audit/store_linux.go:524`, `internal/audit/migrate_v2_test.go` | The v3 to v4 audit migration, the only path a deployed system takes, has no test. |
| 4 | Medium | default | likely (mutation survived the non-integration config suite) | `internal/config/sqlite.go:150`, `changes.go:294,835,1104,1158`, `internal/engine/config_api.go:72`, `cmd/andaru/ctl.go:51,60` | Nothing saves, reads, replaces or deletes the `upnp` singleton through the store, the HTTP API or `andaru-ctl`. |
| 5 | Medium | supported | sure (mutations survived) | `internal/render/upnp.go:75-80,118-120` | Turning one protocol off is not pinned: input rules for 1900/2869/5351 and `http_port` can be emitted unconditionally. |
| 6 | Medium | supported | sure (mutations survived) | `internal/render/upnp.go:123,135-136` | `secure_mode=no` and the `ext_ip=` override line are never rendered by any test. |
| 7 | High | supported | sure (mutations survived) | `internal/render/upnp.go:223` | The filters of the "ports the firewall takes" scan are unpinned: disabled rules, non-accept rules and rules not aimed at the firewall. |
| 8 | Medium | supported | sure (mutations survived) | `internal/render/upnp.go:188,242,171` | Unpinned: the IPv6-forward exclusion, the NAT-T-disabled case, and the single-port ACL form `N` to `N-N`. |
| 9 | Medium | supported | sure (mutations survived) | `internal/render/upnp.go:51,98-104` | Unpinned: `TOOL_MISSING` for miniupnpd, `DEPENDENCY_UNAVAILABLE`, and the "external link unusable renders nothing" branch. |
| 10 | Medium | supported | sure (mutation survived) | `internal/render/upnp.go:137-141` | The priority of STUN over a static public address is unpinned. |
| 11 | Medium | supported | sure (mutation survived) | `internal/config/upnp.go:80` | "Unless an override or STUN is set": the STUN half is unpinned. |
| 12 | Medium | supported | suspicion | `internal/config/upnp.go:99` | No test reaches "an uplink cannot listen"; the IPv6 half of `anyUplink` is never exercised. |
| 13 | Medium | default | sure (mutation survived the whole non-integration generation suite) | `internal/generation/upnp.go:49-55`, `boot.go:228` | Boot start of miniupnpd is untested (acknowledged in the PR body). |
| 14 | Medium | default | sure (mutation survived) | `internal/engine/upnp_api.go:63-82`, `upnp_api_test.go` | The audit of the clear action is untested: the test passes a nil audit store (acknowledged in the PR body, but wider than "the audit row"). |
| 15 | Low | default | sure (mutations survived) | `internal/generation/upnp.go:82-90,169` | Status read: an `nft` failure with miniupnpd active, and the "rule that is not a mapping is skipped" filter, are unpinned. |
| 16 | Low | default | sure by reading | `web/src/screens/UpnpScreen.test.tsx:125-142` | "shows refused fields" passes even when the error is not placed on its field. |
| 17 | Low | default | sure (mutation survived) | `internal/config/upnp.go:173` | Canonical ordering of `listenSegments` is unpinned. |
| 18 | Low | default | sure by reading | `web/src/upnpEdit.ts`, `UpnpScreen.tsx` | Large untested parts of the UI logic (list below). |
| 19 | Low | supported | sure by reading | `cmd/andaru/upnpstatus_test.go`, `cmd/andaru/realize.go:166` | `upnp-status` is only tested with miniupnpd stopped; the factory-reset exit code for the two verbs is unpinned. |

### Details

**1. Unchanged file does not restart miniupnpd: vacuous assertion.**
`fakeNetworkd.ran` counts commands by `strings.HasPrefix` (`realize_test.go:350`). The check after the second
activation is `ran("systemctl start andaru-upnp") != 0 || ran("systemctl restart andaru-upnp") != 0 || ran("systemctl stop andaru-upnp") != 0`.
The production command is `systemctl restart --no-block andaru-upnp.service`, which starts with neither of the
first two prefixes, so only an unexpected `stop` could trip it. Scenario: the digest comparison in
`Realizer.upnp` is lost and every apply restarts miniupnpd, dropping all mappings on unrelated applies. That is
the headline property of the PR ("mappings survive any apply that leaves `miniupnpd.conf` unchanged").
Mutation: the `case` at `upnp.go:32` made always true; all `UPnP` tests in `internal/generation` passed. The
namespace test's "survive reload" step (line 87) only reloads the nft table; it never goes through the realizer,
so it does not cover this either. The `placedDigest(prev) == ""` term is unpinned for the same reason.

**2. The mark's `fib` guard is not behaviourally pinned.**
With the guard in `packaging/miniupnpd/upnp.nft:13` present, a connection to the routed host 10.2.0.3:4000 is
never DNATed. Drop only the guard in the rendered mark line (`render/upnp.go:86`): the connection is marked, but
the forward accept also needs `ct status dnat`, which is false, so line 73 still sees no connection; after the
inserted `ip daddr 10.2.0.3 accept`, lines 77-82 still pass. Removing the `upnp.nft` guard alone does fail
(DNAT to 10.2.0.2, mark absent, dropped). So the PR body's claim holds for one guard only. The same applies to
the IPsec policy-mark guard on the mark line: both are pinned only as text (golden line 172 and the string in
`TestUPnPDeniesFirewallListeners`). What would settle it: run `TestUPnPInNamespace` as root with the mark-line
guard removed from the rendered script.

**3. v3 to v4 audit migration untested.**
The diff changes the migration gate from `version == 1 || version == 2` to `version >= 1 && version < LayoutVersion`
and bumps `LayoutVersion` to 4. Tests cover v1 (`migrate_v1_test.go`) and v2 (`migrate_v2_test.go`, renamed and
extended), and `audit_test.go:461` covers 0 and `LayoutVersion+1`. Every deployed database is at v3. Scenario:
revert the gate to its old form, or let `migrateAuditV2` mishandle a table that already has the v3 CHECK; a v3
database then answers "audit database application or layout mismatch" (or fails mid-migration), the audit store
does not open after the upgrade, and no test fails. The v2 test also only asserts the event count and next ID,
not that the v2 row's content survived, and both migration tests skip unless root.

**4. The singleton's persistence path is untested.**
`dns` has `services_test.go:148-170` and `config_integration_linux_test.go:767-775`; `upnp` has nothing
equivalent. Added lines with no test: `changeTable("upnp")`, `upnpDDL`, `changeTables`, `objects()`,
the replace/delete branch in `prepareChangesWithCatalog`, `resolveReferences`, `owner()` (which decides that a
singleton PUT answers `/acl/0/address` and not `/upnp/acl/0/address`, the contract the web test relies on),
the engine's singleton route, and `ctl.go`'s `singletons`/`validChanged`. Only the route table
(`TestConfigurationHTTPContract`) and the help text (`help_test.go:220`) name it. Mutation: `changeTable`'s
`"upnp"` branch disabled; the whole non-integration `internal/config` suite passed. Integration suites not run,
so "likely". What would settle it: grep and run the `integration`-tagged config and engine suites for a save of
`upnp`.

**5 to 10. Render branches with one fixture.**
`testdata/upnp.json` is the only rendered configuration with UPnP details: both protocols on, secure mode on,
STUN, both bitrates, DHCP uplink, only enabled accept rules, no IPv6 forward. The unit tests add WireGuard,
IPsec, OpenVPN, the public-address `ext_ip`, and the "every port" rule. Mutations that survived
`go test ./internal/render/ -run 'UPnP|NetworkGolden'`:
- `if r.d.UPnP.NATPMP` and `if r.d.UPnP.UPnP` in `upnpFilter` forced true (the firewall would open 5351 or
  1900/2869 for a protocol the operator turned off);
- `if u.UPnP` around `http_port` forced true;
- `secure_mode` forced to `yes` (an operator's `secureMode: false` ignored; the reverse mutation, defaulting to
  `no`, would be caught by the golden);
- the `ext_ip=`+override line removed (the operator's public address never reaches miniupnpd);
- `!rule.Enabled` removed; `rule.Action != "accept"` removed; `!slices.Contains(rule.To.Zones, firewallZone)`
  removed. The last one means a plain "WAN to LAN, all ports" forward rule would add `deny 1-65535` and kill
  every mapping (with only a warning) while tests stay green;
- `pf.Family != "ipv6"` removed; NAT-T check forced true (4500 denied with NAT-T off); the single-port
  `N` to `N-N` expansion removed (miniupnpd would get `allow 1024-65535 net 80`, a line it may reject);
- `TOOL_MISSING` removed; the `DEPENDENCY_UNAVAILABLE` warning removed; `!r.usable[s.Link]` for the external
  segment removed;
- `case public != "" && u.STUN == nil` weakened to `public != ""` (STUN silently ignored on a static uplink
  with a public address).
Killed, for the record: deny rules' `0-65535` external range, bitrate unit, the final catch-all deny,
`MANAGEMENT_REQUIRED`, the position of the mark line in the NAT chain (golden).

**11. STUN satisfies the private-uplink check.** Mutation: `&& u.STUN == nil` removed at `config/upnp.go:80`;
`UPnP` tests passed. `TestUPnPPrivateUplink` only proves the override does. A regression would refuse the
documented "private uplink plus STUN" setup.

**12. "An uplink cannot listen".** "listen is external" hits `id == u.ExternalSegment` first, and in
`TestUPnPPrivateUplink` the listen segment is also the external one. A listener that is a different uplink
(IPv4 gateway, or IPv6-only uplink via `dhcp6`/`slaac`/gateway) is never built. My mutation did not compile, so
this is from reading; what would settle it is `case anyUplink(d, s)` replaced by a compiling no-op and the
`UPnP` config tests run.

**13. Boot.** `bootUPnP`'s `systemctl start` replaced by a no-op: the whole non-integration
`internal/generation` suite passed. Scenario: after a reboot miniupnpd never starts until the next apply that
changes the file or finds it inactive.

**14. Clear audit.** `TestUPnPAPI` builds `upnpAPI` without `audits`, and `beginAudit` returns a no-op for nil.
So none of this can fail a test: the action constant, intent-before-restart ordering, the 503
`AUDIT_UNAVAILABLE` refusal ("an action audit storage cannot record does not happen"), and success versus
failure outcome (mutation `finish(ResultFailure)` to `ResultSuccess` survived). Also untested: the 403 without a
verified actor, and that the route requires `configuration.apply` (only the OpenAPI text and the route table
name it; `TestStatusRoutesNeedStatusRead` covers the status route).

**15. Status read.** Mutations survived: returning `nil` instead of the error when `nft -j list` fails while
miniupnpd is active (the API would answer "running, no mappings" instead of 503); dropping the filter that skips
rules which are not mappings (the fixture has only complete mapping rules). `TestReadUPnPStatusAndClear` also
never checks the parsed content through `ReadUPnPStatus`, only `len == 2`.

**16. Web: refused fields.** The mocked 422 names `/acl/0/address`; the test then looks for the message text
anywhere. If `upnpErrors` mapped the path to `''`, `saveFailure` prints the same message in the top alert and
the test still passes. The unit test "maps engine paths onto fields" does pin the mapper for
`listenSegments/N`, `acl/N/ports`, `natpmp` and `''`, so the gap is the screen placing the error on its input
(`aria-invalid` on "Rule 1 internal network"), and the paths `externalSegment`, `externalAddress`, `stun/host`,
`stun/port`, `acl`, `acl/N/address`, `acl/N/description`, kbps.

**17.** `slices.Sort(u.ListenSegments)` removed: tests pass. The canonical form is what makes an unchanged
save a no-op.

**18. Web, untested (by reading the one test file):** `checkUpnp` entirely (no test submits an invalid draft);
`isUpnpExternal` for static-gateway and PPPoE uplinks and `isUpnpListener`'s IPv6-uplink exclusion (fixture has
one DHCP WAN, and `/wan/` at test line 111 only proves the DHCP WAN is not offered); `upnpPayload` for the
override, STUN port and kbps branches (round-trip covers STUN host+port only); rule move/remove and the clearing
of positional errors; Reset/Cancel; the clear confirmation's "Keep mappings" path and a failed clear; `savedOverride`/`readSeq`
(the body's "save awaits reload" and "refresh raced the save" fixes); the no-management warning; the empty
mappings state; the `status.read`-less view; the Shell nav entry and route.

**19.** `TestWriteUPnPStatus` stubs every command to fail, so only the stopped shape is written; the active path
through the verb is covered only one layer down. The `upnp-status`/`upnp-ctl` entries in the "factory reset in
progress returns 1" list have no test.

## 2. Inventory

Obligations: O1 breaking it turns a test red; O2 purpose asserted; O3 assertion can fail; O4 passes for the
reason named. "ok" rows say what makes them hold.

### Properties the change exists to deliver

| Property | Test meant to pin it | Verdict |
| --- | --- | --- |
| Mappings survive an apply that leaves the conf unchanged | `TestUPnPLifecycle` step 2; namespace reload | O1/O3 fail (candidate 1). Namespace step pins only "table not replaced by nft load", which holds. |
| Changed file restarts miniupnpd; rollback restarts; removal stops | `TestUPnPLifecycle` steps 1, 3, 4, 5 | ok: exact `restart --no-block` and `stop` prefixes counted `== 1`. |
| Crashed miniupnpd restarted on next apply | `TestUPnPStartsWhenInactive` | ok: the fake's `is-active` drives it. |
| A mapping is forwarded; unmapped port is not; LAN host not reachable directly | namespace test lines 47-55 | ok by reading (not run). |
| Static forward keeps its port against a mapping | namespace 56-68 | ok: target records the peer, mapped listener line count is 1. |
| Forward with `filterRule: none` gains nothing from the mapping accept | namespace 83 | ok: fails if the mark preceded Andaru's DNAT; order also pinned by golden (mutation killed). |
| Routed hosts never handed to a mapping | namespace 69-82 | Holds for the `upnp.nft` guard; not for the mark guard (candidate 2). |
| Policy-IPsec traffic never handed to a mapping | string in `TestUPnPDeniesFirewallListeners` | Text only; no behavioural test (candidate 2). |
| Accept only towards listen interfaces | golden line 163 | Text only (PR body round 1 #4, rejected by author). |
| Ports taken by forwards, firewall rules, WireGuard, OpenVPN, NAT-T are denied | golden, `TestUPnPDeniesFirewallListeners`, `TestUPnPRuleTakingEveryPort` | Positive cases ok; the exclusions are not (candidates 7, 8). |
| Disabled service never blocks other saves | `TestUPnPDisabledKeepsOnlyReferences` | ok (mutation of the early return killed). |
| Clear restarts miniupnpd, audited | `TestUPnPAPI`, `TestReadUPnPStatusAndClear` | Restart ok; audit not (candidate 14). |
| Audit layout v4 | `migrate_v2_test.go` | v2 path ok; v3 path untested (candidate 3). |
| Start failure does not fail the apply (`--no-block`) | lifecycle test's exact command | ok as text of the command. |
| Config is versioned like `dns` | none | candidate 4. |

### Mechanics

| Behaviour | Test | Verdict |
| --- | --- | --- |
| config: external missing / not IPv4 uplink / PPPoE without IPv4 | `TestUPnPValidation`, `TestUPnPPPPoEWithoutIPv4` | ok (pppoe mutation killed). |
| config: private static uplink refused; override satisfies | `TestUPnPPrivateUplink` | ok; second half checks only `ve[0]`, adequate here. |
| config: STUN satisfies | none | candidate 11. |
| config: one public address is enough | `TestUPnPUplinkWithAPublicAddress` | ok. |
| config: listen twice / missing / is external / no static IPv4 / none listed | table, `TestUPnPListenNeedsStaticIPv4` | ok. |
| config: listen is another uplink (`anyUplink`) | none reaches it | candidate 12. |
| config: no protocol; no allow; allow elsewhere; action must be allow | table | ok (allow-action mutation killed). |
| config: ACL address host bits, v6; ports reversed, zero, padded; description control chars | table | ok. |
| config: override private, CGNAT; override with STUN; STUN v6, bad host | table | ok. Other reserved ranges and a STUN IPv4 literal: unpinned, nit. |
| config: defaults (secure mode, STUN port), STUN lower-casing | `TestUPnPCanonicalForm`, `TestUPnPSTUNHostCase` | ok. |
| config: listen segments sorted | none | candidate 17. |
| config: error cap of 100 | none | nit. |
| schema limits (16 listeners, 64 rules, lengths, kbps range) | none | unpinned, Low. |
| render: conf body for the fixture, sources, uuid, table names | golden | ok. |
| render: one protocol off; secure mode off; override; single-port ACL | none | candidates 5, 6, 8. |
| render: `ext_ip` from a static public address | `TestUPnPPublicAddressOfAStaticUplink` | ok. STUN precedence: candidate 10. |
| render: deny ordering numeric, de-duplication, alias groups, comma lists | golden | ok. |
| render: disabled forward not denied | golden (9999 absent) | ok. IPv6 forward: candidate 8. |
| render: rule filters | golden has only enabled accept rules | candidate 7. |
| render: `UPNP_NO_PORTS` and the inside-zone exception | `TestUPnPRuleTakingEveryPort` | ok; the negative assertion can fail (zone-less variant produces the line). |
| render: WireGuard, OpenVPN server, NAT-T denies | `TestUPnPDeniesFirewallListeners` | ok; "disabled WireGuard not denied" depends on the wireguard fixture holding a disabled 51823, not verified by me. NAT-T off: candidate 8. |
| render: `MANAGEMENT_REQUIRED` | `TestUPnPNeedsManagement` | ok (killed). |
| render: `TOOL_MISSING`, `DEPENDENCY_UNAVAILABLE`, unusable link | none | candidate 9. |
| render: alias recursion depth limit 8 | none | nit. |
| generation: path allowed, mode 0644, sibling path refused | `TestUPnPPath` | ok. |
| generation: parser (raw protocol byte, by-name protocol, port default, counters, description by handle, escapes, control chars, garbage, empty) | `TestParseUPnPMappings` | ok. Non-mapping rule skipped: candidate 15. |
| generation: status read stopped / running; clear refused when stopped; clear restarts | `TestReadUPnPStatusAndClear` | ok. nft error paths: candidate 15. |
| generation: boot start | none | candidate 13. |
| engine: status 200/503, 405 with Allow, clear 200/502/409, clear despite unreadable status | `TestUPnPAPI` | ok. |
| engine: audit, actor, capability of clear | none | candidate 14. |
| engine: status route needs `status.read` | `TestStatusRoutesNeedStatusRead` (count 18) | ok. |
| cmd: usage errors for the two verbs | `TestRealizeUsageErrors` | ok. |
| cmd: status file name and directory checks | `TestWriteUPnPStatus` | ok for refusal; active path candidate 19. |
| audit: action accepted after migration, empty target only | `migrate_v2_test.go`, `TestCertificateActionTargets` | ok (root only for the first). |
| packaging: unit file, `upnp.nft`, tmpfiles, preset, Containerfile | namespace test loads `upnp.nft`; nothing else | `Restart=always`, `ExecStopPost` table removal ("a stopped miniupnpd leaves no mapping"), `ConditionPathExists`, preset: unpinned; verified by hand per the PR body. |
| web: defaults, round trip, If-Match `upnp.0`, PUT body | tests 1, "round-trips" | ok. |
| web: base version kept under a newer server version | test 3 | ok: fails if the version followed the server (`upnp.4`). |
| web: mappings table with DHCP host name; clear needs confirmation | test 2 | ok. |
| web: read-only without write; no clear without apply | test 4 | ok: `running` is active, so the button would show. |
| web: error placement, client checks, remaining branches | none | candidates 16, 18. |

## 3. Outside my lens

- `TestUPnPInNamespace` polls a file for up to 2 s and inserts raw nft rules in place of a real miniupnpd; rule shape fidelity to miniupnpd 2.3.10 is a test-soundness question.
- `upnpTaken` denies `1-65535` for an accept rule from the uplink to a non-firewall zone only if the firewall-zone filter is lost; as written it is correct, but a "from any zone, to firewall, no ports" rule narrowed by source addresses still kills all mappings (documented as a warning) - correctness/proportionality lens.
- `publicIPv4` is duplicated in `internal/config` and `internal/render` with no test tying the two lists together - duplication lens.
- `ReadUPnPStatus` treats any `is-active` error as stopped (PR body round 1 #5, rejected) - correctness lens.
- The migration tests skip without root; whether CI's root suite runs `audit.test` with them is a CI-coverage question.

## 4. Not checked

- No integration-tagged or root-only test was run (`TestUPnPInNamespace`, config/engine integration suites, audit migration). Candidates 2 and 4 rest on reading for those parts.
- The web suite was not run; web verdicts are from reading the single test file and the screen.
- `internal/engine/openapi.json` and `schema.json` content against the handlers (only that a contract test lists the routes).
- Man pages, design spec and `docs/dev/core-api.md` against behaviour.
- The wireguard, ipsec and openvpn render fixtures were not opened, so the negative assertions on 51823, 443 and 1195 are assumed able to fail.
- Mutations for candidates 12 and the 409 clear check did not compile and were not retried.
