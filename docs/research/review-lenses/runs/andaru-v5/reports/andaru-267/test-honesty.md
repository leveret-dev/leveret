# andaru#267, lens `test-honesty`: discovery report

Method: read the PR body and the diff; built the inventory from the code; then ran 150 single-point mutations in a
private copy (deleted afterwards), each against the whole non-integration test package of the mutated file
(`GOPROXY=off go test ./internal/<pkg>/`, run as root, so the root-only audit tests ran). "SURVIVED" below means
the package stayed green with the behaviour broken. Integration-tagged tests (`-tags=integration`,
`TestUPnPInNamespace`, `TestConfigurationHTTPContract`) were read, not run. The pre-walk subagent ran and its list
was used as a cross-check only.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning |
|---|---|---|---|---|---|---|---|
| C1 | default | sure | `internal/generation/upnp_test.go:43` (asserting `internal/generation/upnp.go:32-37`) | The assertion that an unrelated apply leaves miniupnpd alone cannot fail for a start or a restart. `fakeNetworkd.ran` is a prefix match (`realize_test.go:350`), and the real commands are `systemctl restart --no-block andaru-upnp.service` / `systemctl start --no-block …`. The prefixes `systemctl start andaru-upnp` and `systemctl restart andaru-upnp` match nothing the code can emit; only the `stop` prefix can match. | Change `default: return nil` to `action = "restart"` (restart on every apply). Mutation `g-always-restart` SURVIVED the whole package. | The headline property of the design, "mappings survive any apply that leaves `miniupnpd.conf` unchanged", is unpinned where it is decided. A regression ships that drops every client's port mapping (games, VoIP, torrents) on each unrelated apply. | Obligations 2 and 3. `TestUPnPInNamespace` "mappings survive Andaru reloading its table" only proves that `nft -f` of Andaru's table leaves another table alone; it never runs the realizer, so it does not cover the restart decision. |
| C2 | default | sure | `internal/audit/store_linux.go:524`; test `internal/audit/migrate_v2_test.go:17` | The migration condition was widened from `version == 1 \|\| version == 2` to `version >= 1 && version < LayoutVersion`, so that a v3 database (what every installed system has today) reaches v4. The only migration test builds a **v2** database. | Revert the condition to the old one. Mutation `au-version` SURVIVED with the root-only audit tests running. | The one upgrade path real systems take (v3 to v4) is untested. A regression there leaves the audit store refusing to open ("layout mismatch") after an image update, or keeps the old CHECK so `upnp.mappings_cleared` cannot be recorded and every clear answers 503 `AUDIT_UNAVAILABLE`. | Obligation 1. The test name was changed to "MigratesAndAcceptsLaterActions" and the v2 fixture is now cut at `'upnp.mappings_cleared'`, so it passes for v2 only. |
| C3 | default | sure | `internal/config/upnp.go:80-84`; tests `internal/config/upnp_test.go` | No test accepts an enabled service on a dynamic uplink (DHCP or PPPoE) with neither an override nor STUN, which is the ordinary home setup and what the UI's "Set up" default produces. Every accepted enabled fixture sets `stun` or `externalAddress`; the plain `upnpFixture(t, nil)` is only ever used in refusal tests. | Drop `len(own) > 0 &&` so an uplink with no static address counts as "private" and is refused. Mutation `c-private-own-empty` SURVIVED. Also SURVIVED: `c-private-stun` (drop `&& u.STUN == nil`, so STUN no longer satisfies a private static uplink). | The default configuration could be refused with "This uplink's address is private…" and no test would notice; likewise a private static uplink with STUN, a case the PR body lists as supported. | Obligation 1. `TestUPnPCanonicalForm` passes because its fixtures skip the branch, not because the branch is right. |
| C4 | default | sure | `internal/config/changes.go:294,835-843,1104-1106,1158`; `internal/config/sqlite.go:150`; `internal/engine/config_api.go:72`; `cmd/andaru/ctl.go:60` | Nothing saves, reads back, deletes or diffs a UPnP singleton. All UPnP config tests go through `decodeMap` on a whole declaration. | Mutations all SURVIVED: `ch-objects` (UPnP left out of the object map), `ch-write` (a written UPnP object is dropped), `ch-delete` (delete ignored), `ch-table` (wrong change table), `ch-owner` (validation paths not owned by `upnp`), `ch-resolve-ext` (segment references not resolved to labels), `a-config-route` (`/api/v1/config/upnp` not routed as a singleton), `k-ctl-item` (`andaru ctl` batch item for `upnp` rejected). | `PUT /api/v1/config/upnp` could answer 200 and store nothing, `DELETE` could leave the service running, the versions table could be wrong (breaking `If-Match "upnp.N"`), or 422 paths could arrive unowned so the UI shows no field error. `TestConfigurationHTTPContract` (integration) only lists the path and its methods. | Obligation 1 and 2: the "versioned like `dns`, its own `upnp_changes` table" claim in the PR body has no test. The web tests mock `fetch`, so they pin none of it. |
| C5 | hostile | likely | `internal/engine/security.go:121-124`; `internal/engine/upnp_api_test.go:30` | The capability each UPnP route needs is pinned only for the status route. The handler test injects an actor with `configuration.apply` for every call and calls the handler directly, below the authorisation layer. | Mutations SURVIVED: `s-clear-cap` (clear needs only `status.read`), `s-config-write-cap` (PUT/DELETE config need only `status.read`), `s-config-read-cap`. `TestRouteCapabilityTableMatchesPublishedRoutes` stayed green, so it does not compare the table with the document's `x-required-capability`. | A read-only account could drop every mapping or rewrite the UPnP ACL (opening inbound ports) after a slip in the table, unnoticed. | Settle by reading `validateRouteCapabilities` in full and the integration tests in `internal/engine` for a capability comparison; I saw none in the non-integration run. |
| C6 | default | sure | `internal/engine/upnp_api.go:63-82`; `internal/engine/upnp_api_test.go:21` | The audit record of a clear is asserted nowhere. The test builds `upnpAPI` with `audits: nil`, and `beginAudit` returns a no-op for a nil store. | Mutations SURVIVED: `e-no-audit` (no audit at all), `e-audit-action` (recorded as `vpn.ipsec.terminated`), `e-finish-failure` / `e-finish-success` (results swapped), `e-audit-begin-err` (clear proceeds when audit storage fails), `e-actor` (no verified actor needed). | A clear that leaves no trace, a wrong action name, or a failed restart recorded as success: the security log lies about who dropped the mappings. The "an action audit storage cannot record does not happen" rule is unpinned. | The PR body admits "the audit row stays untested"; the gap is wider than the row: fail-closed and the actor check too. Obligation 2 ("audited as `upnp.mappings_cleared`"). |
| C7 | default | sure | `internal/engine/api.go:200`, `internal/engine/socket_linux.go:319-321`, `cmd/andaru/realize.go:189-193` | The wiring from HTTP route to realize verb to function is unpinned end to end. | Mutations SURVIVED: `a-mux` (routes never reach `upnpAPI`: 404 in production), `a-socket-verbs` (clear runs `upnp-status clear`), `k-dispatch-swap` (`upnp-ctl clear` runs the status verb), `k-reset-wait` (verbs do not return 1 during a factory reset). | Status and clear could be dead in the shipped binary while every test passes: the UI shows "status unavailable" or a clear that answers 502 forever. | `TestRealizeUsageErrors` covers only argument refusals; `TestUPnPAPI` stubs both closures. |
| C8 | supported | sure | `internal/render/upnp.go:75-80,117-123`; golden `internal/render/testdata/upnp.golden` | The protocol switches and secure mode are rendered correctly only for the one combination in the golden (`upnp: true, natpmp: true, secureMode: true`). | Mutations SURVIVED: `r-enable-upnp` (always `enable_upnp=yes`), `r-enable-natpmp`, `r-input-upnp-flag` / `r-input-natpmp-flag` (input ports opened for a protocol that is off), `r-http-port-line`, `r-secure-default` (always `secure_mode=yes`), `r-secure-nil`. Config side: `c-no-proto-or` SURVIVED (a service with only one protocol on is refused). | An operator turns NAT-PMP or UPnP off and it keeps running with its ports open on the LAN; or turns secure mode off and it stays on; or a single-protocol config cannot be saved at all. The UI test saves `natpmp: false` against a mocked engine, so it does not help. | Obligation 1: each is a decision with exactly one side exercised. |
| C9 | supported | sure | `internal/render/upnp.go:134-142,170-173,259-262` | External-address selection and ACL port forms have one-sided tests. | Mutations SURVIVED: `r-extaddr` (the operator's override is replaced by the interface address or dropped: no fixture renders `externalAddress`), `r-public-stun` (a static public address wins over STUN), `r-stun-port` (port fixed at 3478: the only fixture uses 3478), `r-static-mode` (address taken from a non-static segment), `r-single-port` (a single ACL port `80` is rendered as `80`, not `80-80`: no fixture has a single port), `r-reserved` (reserved ranges other than `0.0.0.0/8`). | miniupnpd announces the wrong external address, ignores the configured STUN port, or rejects or misreads its config on a single-port rule, so it exits and restarts forever (the unit has `Restart=always`, so nothing fails loudly). | `TestUPnPPublicAddressOfAStaticUplink` pins only the "private beside public" case. |
| C10 | default | sure | `internal/render/upnp.go:183-256` (`upnpTaken`) | The deny list is tested for what it must contain, hardly for what it must not. | Mutations SURVIVED: `r-rule-enabled` (a disabled rule's ports are denied), `r-rule-accept` (a drop rule's ports are denied), `r-rule-fwzone` (a WAN-to-LAN forward rule's ports are denied as if they were the firewall's), `r-pf-zone` (a port forward on another zone is denied), `r-pf-family` (an IPv6-only forward is denied), `r-proto-filter` (ICMP or other services contribute "ports"), `r-comma` (comma-separated port lists not split), `r-natt-off` (4500 denied with NAT-T off). | Over-denying is silent: clients get an error for ports that are free, and the operator sees nothing but "UPnP does not work for port X". `r-comma` is the opposite direction: a listed port of the firewall's own service is not denied, and a client mapping takes it (the hijack the deny list exists to stop). | Golden rows exist for the positive side (53, 2222, 8080, 8443, ranges); the unit tests add three negatives (WG disabled, OpenVPN client, inside zone). |
| C11 | supported | sure | `internal/render/upnp.go:45-63,96-105`; `internal/host/realizer_linux.go:116` | Availability handling is unpinned. | Mutations SURVIVED: `r-ext-usable`, `r-listen-usable`, `r-listen-nonempty` (render with an unusable external link or no usable listener), `r-dep-warning` (no `DEPENDENCY_UNAVAILABLE` finding), `r-tool-missing` (no `TOOL_MISSING` error when miniupnpd is absent), `h-fact` (`MiniupnpdTool` never set, so every real apply would raise `TOOL_MISSING`; `allFacts` in the render tests hard-codes it true). | With `h-fact` broken, every apply with UPnP enabled fails on a real system with "miniupnpd is not installed" while all tests pass. With the others, a config naming a missing NIC renders `ext_ifname=` empty or a listener-less config, and miniupnpd crash-loops without a finding. | Obligation 1; `h-fact` is the one with default reach. |
| C12 | default | sure | `internal/generation/upnp.go:49-56`, `internal/generation/boot.go:228` | Boot start is untested (the PR body says so). | Mutations SURVIVED: `g-boot-noop` (never started at boot), `g-boot-always` (started without a file). | After every reboot UPnP stays down until the next apply that changes its file. `ConditionPathExists` hides the second mutation at runtime. | Stated as accepted in review round 1; reported because the consequence is user-visible and default. |
| C13 | supported | sure | `internal/generation/upnp.go:76-93,169-197,225-232`; `internal/engine/upnp_api.go:104-111` | Status failure paths and parser skips are unpinned. | Mutations SURVIVED: `g-status-nft-err`, `g-status-debug-err` (an nft failure reads as "running, no mappings"), `e-unmarshal-err` (a corrupt status file answers 200), `g-incomplete-skip` (rules that are not mappings are listed, e.g. with port 0), `g-base-nh`, `g-name-filter`, `g-desc-handle-reset`, `g-desc-header-reset` (a description attaches to the wrong rule when a rule has no user data), `g-clear-restart-err` (a failed restart reports success, so the UI says "Every mapping was cleared"), `g-swallow-run-err`, `g-no-empty-digest`, `e-remove-tmp` (status temp files pile up in the state directory). | The mappings table shows an empty list on error (the operator believes nothing is mapped), junk rows, or another client's description; a failed clear is shown and audited as success. | The recorded fixture has user data on every rule and only well-formed mappings, so each skip and reset has one side only. |
| C14 | supported | sure | `internal/config/upnp.go:42-51,97-100,110,148,159,173` | Remaining validation branches with one side or none. | Mutations SURVIVED: `c-uplink-dhcp` (a DHCPv4 uplink is not an IPv4 uplink: refused as external; and accepted as a listener), `c-anyuplink-all` and `c-anyuplink-v6` ("An uplink cannot listen" never fires: the only tests that list an uplink hit the "is external" case first), `c-override-parse` (an unparsable override such as a host name is accepted by Go validation), `c-reserved` (only CGNAT and 192.0.2.0/24 are pinned), `c-no-allow-listen`, `c-sort-listen` (canonical order of listen segments). | A DHCP WAN, the commonest uplink, could be refused as external; a second WAN could be accepted as a listen segment, making miniupnpd answer UPnP on an uplink (the outside world opens ports); listen order changes would show as phantom config changes. | The fixture's WAN is PPPoE and its "uplink LAN" is always also the external segment. |
| C15 | default | likely | `web/src/upnpEdit.ts:115-131` (`checkUpnp`), `web/src/upnpEdit.ts:95-101`, `web/src/screens/UpnpScreen.tsx:96,185,414` | The browser-side checks have no test: no test triggers any `checkUpnp` message, the override or bitrate branches of `upnpPayload`, a failed clear (409/502), or the confirmation being withdrawn when miniupnpd stops. The clear button's dependence on `serviceActive` is asserted only by absence in a test that also lacks `configuration.apply`. | Break `checkUpnp` to return an empty map, or send `externalAddress` in STUN mode. Not run (web suite not executed). | Empty required fields go to the engine and come back as generic 422s, or the override is dropped from the payload; a failed clear shows nothing. | Read from the test file only; settle by running Vitest with those mutations. `UpnpScreen.tsx` was read in part. |
| C16 | default | suspicion | `web/src/screens/UpnpScreen.test.tsx:180-191` | "is read-only without write, and offers no clear without apply" asserts two absences right after the table appears. `Save` absence is real (render is synchronous), but the test never shows that the same render with `configuration.apply` and a running service does show the clear button in that state; the positive is in another test with different caps and data, so it holds. Weaker point: there is no test that a `status.read`-less or `configuration.read`-less session is handled. | — | A regression that hides the clear button for everyone is caught by the second test; one that shows it to read-only users is caught here. Low value; kept for completeness. | Would settle: nothing needed, likely fine. |
| C17 | default | sure | `packaging/systemd/andaru-upnp.service`, `packaging/tmpfiles.d/andaru.conf`, `image/Containerfile`, `10-andaru.preset` | No test loads the unit or checks the image wiring: `ExecStartPre` table creation, `ExecStopPost` table removal ("a stopped miniupnpd leaves no mapping behind"), `Restart=always` with `StartLimitIntervalSec=0`, the `/run/andaru-upnp` directory, the path of `upnp.nft` in the image versus the unit, Fedora's unit disabled. The PR body lists a manual container run only. | Rename `/usr/share/andaru/upnp.nft` in the Containerfile, or drop the tmpfiles line. | miniupnpd never starts on the image (missing table file or directory), or its mappings outlive a stop and keep forwarding ports after the operator disabled UPnP. CI would stay green. | `TestUPnPInNamespace` loads `packaging/miniupnpd/upnp.nft` directly and adds the DNAT rules by hand; miniupnpd itself and the unit never run in any test. |
| C18 | default | likely | `internal/render/upnp_integration_linux_test.go:36-41`; PR body "Removing either `fib` guard fails the test" | The namespace test stands in for miniupnpd with hand-written rules (`meta l4proto tcp th dport … dnat ip to …`), which is not the form miniupnpd 2.3.10 writes (raw `nh` offset 72 match, per the recorded fixture in `generation/upnp_test.go`). The rendered `miniupnpd.conf` (chain names, table names, deny lines) is never given to a real miniupnpd in any automated test. | Rename `upnp_nat_chain` to a chain the table lacks: caught only by the golden text, which was generated from the same code. | The claim "an allowed mapping is created; 8080 and 80 are refused" rests on one manual run; a later change to the chain names or deny syntax ships with green CI and a daemon that maps nothing. | Obligation 4: the test passes because of the test's own rules, which is fine for Andaru's filter side, but the PR body presents it as covering the integration. Not run here. |
| C19 | latent | suspicion | `internal/config/upnp.go:155` and `internal/render/upnp.go:273` | `publicIPv4` exists twice ("is config's test") and no test ties the copies. `r-reserved` and `c-reserved` both SURVIVED independently. | Edit one list only. | Validation accepts an uplink as public while render finds no public address (no `ext_ip`), or the reverse. | From the pre-walk; confirmed that neither copy's list is pinned beyond two entries. |
| C20 | default | likely, outside lens | `internal/generation/upnp.go:225-232` vs `:32-37` | `ClearUPnP` runs a blocking `systemctl restart andaru-upnp.service` for a `Type=forking` unit with `Restart=always`; if miniupnpd exits at start (listen interface without an address), the restart job fails and clear answers 502 although the mappings were in fact dropped (`ExecStopPost` destroyed the table). | Clear while a listen interface has lost its address. | The UI reports failure and the audit records failure for an action that did happen. | Noticed while reading; not probed. |

## 2. Inventory

Verdict legend: P = pinned (a mutation was killed, or the named assertion fails when broken); U = unpinned
(mutation survived or no assertion found); E = equivalent or invalid mutant, judged by reading; NR = not run.
Obligations: O1 breaking turns a test red; O2 purpose asserted; O3 assertion can fail; O4 passes for the reason named.

### Benefits the change exists to deliver (O2)

| Property | Test meant to pin it | Verdict |
|---|---|---|
| Mappings survive an apply that leaves `miniupnpd.conf` unchanged | `TestUPnPLifecycle` line 43; `TestUPnPInNamespace` last block | U (C1): the lifecycle assertion is vacuous for start/restart; the namespace test never runs the realizer |
| A changed file restarts miniupnpd | `TestUPnPLifecycle` | P (`g-no-digest-compare` killed) |
| Restart, never start; queued, not waited for | `TestUPnPLifecycle`, `TestUPnPStartsWhenInactive` | P (`g-start-not-restart`, `g-no-noblock` killed) |
| A crashed miniupnpd is started by the next apply | `TestUPnPStartsWhenInactive` | P (`g-no-active-check` killed) |
| Only connections to the firewall's own address are marked; policy-IPsec traffic is not | golden; `TestUPnPDeniesFirewallListeners`; namespace test | P for the rendered text (`r-fib`, `r-nfproto`, `r-guard-policies`, `n-policies-arg`, `n-mark-last` killed); kernel behaviour NR |
| Forward accept only for marked, DNATed traffic towards listen interfaces | golden | P as text (`r-fwd-oif`, `r-fwd-dnat` killed); zone restriction not exercised in the kernel (PR body round 1 #4) |
| Static forwards keep their port; taken ports are denied | golden, `TestUPnPDeniesFirewallListeners`, `TestUPnPRuleTakingEveryPort` | P for inclusion; U for exclusion (C10) |
| Anything the ACL does not allow is denied | golden | P (`r-final-deny` killed) |
| Disabled service never blocks other saves | `TestUPnPDisabledKeepsOnlyReferences`, `TestUPnPCanonicalForm` | P (`c-ext-disabled`, `c-listen-disabled`, `c-disabled-return` killed) |
| Config is a versioned singleton with its own table | none | U (C4) |
| Status lists mappings | `TestParseUPnPMappings`, `TestReadUPnPStatusAndClear`, `TestUPnPAPI` | P for the happy path; U for failures (C13) and wiring (C7) |
| Clear restarts miniupnpd, needs `configuration.apply`, is audited | `TestUPnPAPI`, `TestReadUPnPStatusAndClear` | P for the restart call and 409/502 codes; U for capability (C5), audit (C6), wiring (C7) |
| Audit layout v4 reached from existing databases | `TestAuditV2MigratesAndAcceptsLaterActions` | P from v2 (`au-category` killed there); U from v3 (C2) |
| Image runs miniupnpd through `andaru-upnp.service` with its own table | none | U (C17) |

### `internal/config/upnp.go`

| Behaviour | Mutation | Verdict |
|---|---|---|
| `ipv4Uplink`: gateway | `c-uplink-gateway` | P |
| `ipv4Uplink`: DHCPv4 | `c-uplink-dhcp` | U (C14) |
| `ipv4Uplink`: PPPoE unless IPv4 `none` | `c-uplink-pppoe-none` | P |
| `anyUplink` IPv6 arms; "An uplink cannot listen" | `c-anyuplink-v6`, `c-anyuplink-all` | U (C14) |
| External segment must exist | `c-ext-missing` | P |
| External checks skipped when disabled | `c-ext-disabled` | P |
| Private static uplink refused without override/STUN: override arm | `c-private-override` | P |
| Same: STUN arm | `c-private-stun` | U (C3) |
| Same: no static address means no refusal | `c-private-own-empty` | U (C3) |
| One public address is enough | `c-private-any` | P |
| Listen twice / missing | table cases | P (assertions name the index path; duplicates checked before existence) |
| Listen is external | `c-listen-ext` | E: the `anyUplink` case refuses the same path, test checks the path only |
| Listen needs static IPv4 | `c-listen-static` | P |
| Override must be public | `c-private`, table "private override", "cgnat override" | P for RFC 1918 and CGNAT |
| Override must parse | `c-override-parse` | U (C14) |
| Override and STUN exclusive | `c-override-and-stun` | P |
| STUN host: lower-cased, IPv4 or name | `c-stun-lower`, table "stun v6", "stun bad host" | P |
| ACL address: IPv4, masked | `c-acl-is4`, `c-acl-masked` | P |
| ACL ports, description | `c-acl-ports`, `c-acl-desc` | P |
| Allow rule must overlap a listen subnet | `c-acl-allow-action`, `c-acl-overlap` | P |
| "No allow" only when a listener is valid | `c-no-allow-listen` | U (C14) |
| No listen segments / no protocol | `c-no-listen`, `c-no-proto` | P for both off; U for one off (`c-no-proto-or`, C8) |
| Error cap of 100 | not mutated | U, closing row |
| `publicIPv4` reserved list | `c-reserved` | U beyond two entries (C14, C19) |
| Canonical: secure default, STUN port, STUN case | `c-secure-default`, `c-stun-port`, `c-stun-canon-lower` | P |
| Canonical: listen segments sorted | `c-sort-listen` | U (C14) |
| `TestUPnPPrivateUplink` second half: `ve[0].Path != "/upnp/externalSegment"` | read | O3 holds only if the external error would be first; it would be the first error `validateUPnP` emits, but validators before it in `slices.Concat` could precede it. Weak, not a candidate on its own (closing row) |

### `internal/config` persistence and `cmd/andaru/ctl.go`

| Behaviour | Mutation | Verdict |
|---|---|---|
| `objects()` includes `upnp` | `ch-objects` | U (C4) |
| Write and delete of the singleton | `ch-write`, `ch-delete` | U (C4) |
| `changeTable("upnp")` and DDL | `ch-table` | U (C4) |
| `owner()` and `resolveReferences` for `upnp` | `ch-owner`, `ch-resolve-ext` | U (C4) |
| Schema `upnpService` (enum for `action`, bounds for kbps and port) | not mutated | Not checked: `schema.json` rows were not examined one by one |
| `ctl` singleton name in help | `k-ctl-singleton` | P |
| `ctl` batch item validity for `upnp` | `k-ctl-item` | U (C4) |

### `internal/render/upnp.go`, `nft.go`

| Behaviour | Mutation | Verdict |
|---|---|---|
| Nothing rendered without the packet filter | `r-filtered` | E: `MANAGEMENT_REQUIRED` already makes the result unrealizable (`n-mgmt` killed) |
| External / listen link must be usable; at least one listener | `r-ext-usable`, `r-listen-usable`, `r-listen-nonempty` | U (C11) |
| Input rules: ports 1900, 2869, 5351 | `r-port-1900`, `r-http-port`, `r-port-5351` | P |
| Input rules follow the protocol switches | `r-input-upnp-flag`, `r-input-natpmp-flag` | U (C8) |
| Forward accept text | `r-fwd-oif`, `r-fwd-dnat` | P |
| Mark line: fib, nfproto, IPsec guard, last in chain | `r-fib`, `r-nfproto`, `r-guard-policies`, `n-policies-arg`, `n-mark-last` | P |
| `DEPENDENCY_UNAVAILABLE`, `TOOL_MISSING` | `r-dep-warning`, `r-tool-missing` | U (C11) |
| UUID derived from the external segment | `r-uuid-seed` | P (golden); stability across unrelated changes not asserted separately |
| `enable_upnp`, `enable_natpmp`, `http_port` only with UPnP, `secure_mode` | `r-enable-upnp`, `r-enable-natpmp`, `r-http-port-line`, `r-secure-default`, `r-secure-nil` | U (C8) |
| `ipv6_disable`, table and chain names | `r-ipv6-disable`, `r-table-names` | P (golden text only, C18) |
| Bitrates in bit/s | `r-bitrate-down`, `r-bitrate-up`, `r-bitrate-swap` | P |
| `ext_ip` from override | `r-extaddr` | U (C9) |
| `ext_ip` from first public static address | `r-public-first` | P |
| …only without STUN; only on a static segment | `r-public-stun`, `r-static-mode` | U (C9) |
| STUN lines | `r-stun-lines` P; `r-stun-port` U (C9) |
| `UPNP_NO_PORTS` | `r-noports-warning`, `r-rule-noports`, `r-zones-empty` | P |
| ACL: description comment, external range per action | `r-acl-desc`, `r-allow-ext-range`, `r-deny-ext-range` | P |
| ACL: single port widened | `r-single-port` | U (C9) |
| Final deny | `r-final-deny` | P |
| File sources (`/upnp`, `/nat`, …) and nft sources | `r-sources`, `n-sources` | P (golden) |
| Taken: forward enabled | `r-pf-enabled` | P |
| Taken: forward family, ingress zone | `r-pf-family`, `r-pf-zone` | U (C10) |
| Taken: alias groups, depth limit | `r-members`, `r-depth` | P |
| Taken: protocol filter, comma lists | `r-proto-filter`, `r-comma` | U (C10) |
| Taken: rule from uplink zone | `r-zones-ext` | P |
| Taken: rule enabled, accept, to the firewall | `r-rule-enabled`, `r-rule-accept`, `r-rule-fwzone` | U (C10) |
| Taken: WireGuard, OpenVPN server only | `TestUPnPDeniesFirewallListeners`, `r-ovpn-role` | P (the WG mutant did not compile; the test asserts the three ports and one absence) |
| Taken: NAT-T only when on | `r-natt-off` | U (C10) |
| Taken: numeric sort, dedup | `r-sort`, `r-compact` | P |
| `MANAGEMENT_REQUIRED` | `n-mgmt` | P |
| `publicIPv4` (render copy) | `r-reserved` | U (C19) |

### `internal/generation`

| Behaviour | Mutation | Verdict |
|---|---|---|
| No action when file unchanged and unit active | `g-always-restart` | U (C1) |
| Restart on changed digest / inactive unit | `g-no-digest-compare`, `g-no-active-check` | P |
| Restart when the previous digest is empty | `g-no-empty-digest` | U (C13) |
| Stop when the file goes | `TestUPnPLifecycle` line 69 | P (the `stop` prefix can match; asserted `== 1`) |
| Run error fails the apply | `g-swallow-run-err` | U (C13) |
| Boot start | `g-boot-noop`, `g-boot-always` | U (C12) |
| Path allowed, mode 0644 | `TestUPnPPath` | P (my mutant did not apply; the assertion names both and one refusal) |
| Status: inactive means one command and no mappings | `TestReadUPnPStatusAndClear` | P |
| Status: nft errors | `g-status-nft-err`, `g-status-debug-err` | U (C13) |
| Parser: protocol byte, offset 72 | `g-proto-map`, `g-offset` | P |
| Parser: `nh` base, name filter, incomplete rules skipped | `g-base-nh`, `g-name-filter`, `g-incomplete-skip` | U (C13) |
| Parser: internal port default, counters | `g-intport-default`, `g-counter` | P |
| Descriptions: handle resets | `g-desc-handle-reset`, `g-desc-header-reset` | U (C13) |
| Descriptions: control characters replaced | `g-control-replace` | P |
| Descriptions: invalid UTF-8 | `g-valid-utf8` | E: `strings.Map` already yields U+FFFD for invalid bytes |
| Clear: refuses a stopped unit | `g-clear-active-check` | P |
| Clear: restart error returned | `g-clear-restart-err` | U (C13) |

### `internal/engine`, `cmd/andaru`, `internal/host`, `internal/audit`

| Behaviour | Mutation | Verdict |
|---|---|---|
| Status 200 / 503 / 405 with `Allow` | `TestUPnPAPI` | P |
| Empty mappings as `[]` | `e-nil-mappings` | P |
| Clear 409 when stopped, proceeds when status unreadable | `TestUPnPAPI` | P (my mutant did not compile; `cleared` counter and codes asserted) |
| Clear 502 on failure | `TestUPnPAPI` | P |
| Actor required; audit begin, action, results | `e-actor`, `e-audit-begin-err`, `e-audit-action`, `e-finish-*`, `e-no-audit` | U (C6) |
| Temp file removed; unmarshal error | `e-remove-tmp`, `e-unmarshal-err` | U (C13) |
| Route capabilities | `s-status-cap` P; `s-clear-cap`, `s-config-write-cap`, `s-config-read-cap` U (C5) |
| Routes exist in table and document | `s-routes-removed` | P |
| Mux, socket closures | `a-mux`, `a-socket-verbs` | U (C7) |
| Config singleton route | `a-config-route` | U (C4) |
| Realize: `upnp-ctl` accepts only `clear`; status path absolute | `k-ctl-clear`, `k-status-abs` | P |
| Realize: dispatch, factory-reset wait | `k-dispatch-swap`, `k-reset-wait` | U (C7) |
| Status file name pattern and directory | `k-filename`, `TestWriteUPnPStatus` | P |
| Root check in both verbs | not mutated | U, closing row |
| `MiniupnpdTool` fact | `h-fact` | U (C11) |
| Audit: action accepted, category, empty target only | `au-category`, `TestCertificateActionTargets` | P |
| Audit: migration from v3 | `au-version` | U (C2) |

### Web (`web/src`), read only, not run

| Behaviour | Test | Verdict |
|---|---|---|
| `ipv4Network` | three cases | P for /24, /8 and garbage; octet > 255 and length > 32 not asserted (closing row) |
| Draft round trip, fresh defaults | `upnpEdit` test 1 | P for the STUN fixture; override and bitrate branches U (C15) |
| `upnpErrors` path mapping | test 2 | P |
| First save uses `If-Match "upnp.0"`, payload shape, uplink not offered as listener | screen test 1 | P |
| 422 field shown, mappings with host name, clear after confirmation | screen test 2 | P |
| Stale version kept on refresh | screen test 3 | P |
| Read-only without write; no clear without apply | screen test 4 | P (C16 note) |
| `checkUpnp`, failed clear, confirm withdrawn when stopped, delete of the service | none found | U (C15) |
| `api.ts` URLs and methods | via `fetchRoutes` keys in the screen tests | P for GET/PUT/POST; pinned only against the test's own route names, not the engine's (C4, C7) |
| Navigation entry and route in `Shell.tsx` | none found | U, closing row |

### Closing row: gaps with no named defect

- Error cap `len(out) < 100` in `validateUPnP`.
- `os.Geteuid() != 0` refusals in the two realize verbs.
- `ipv4Network` bounds (octet > 255, prefix > 32).
- `TestUPnPPrivateUplink` asserts on `ve[0]` only.
- `Shell.tsx` title and navigation entry.
- `c-listen-ext`: the message differs, the refusal does not.

## 3. Outside my lens

- C20 above (blocking restart in `ClearUPnP` against a crash-looping unit) is a mechanism, reported as a candidate.
- The pre-walk's "golden can be regenerated to match wrong output" applies to every golden row marked P "golden": those pin today's text, not its acceptance by miniupnpd (C18).

## Not checked

- No integration-tagged test was run (`TestUPnPInNamespace`, `TestConfigurationHTTPContract`); verdicts on them come from reading. C5 in particular should be rechecked against the integration tests of `internal/engine`.
- The web suite was not run and `UpnpScreen.tsx` was read only in part; C15 and C16 rest on reading.
- `internal/config/schema.json` and `internal/engine/openapi.json` were not examined row by row; no schema test was mutated.
- Docs, man pages and the design spec were not compared with the tests.
- miniupnpd's own source was not consulted; C18 and the remark on `80` versus `80-80` rest on the PR body and the code comments.
- Four mutants did not compile or did not apply (`e-409`, `r-wg`, `c-override-public`, `c-stun-v6`, `c-no-allow`, `g-mode`); their rows were judged by reading the assertions.
