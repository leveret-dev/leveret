# andaru#267 — lens: claims versus code

Nothing was run; every verdict is from reading the code at `pr`. Paths are relative to the checkout.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
| --- | --- | --- | --- | --- | --- |
| 1 | Medium | supported | sure | `internal/render/upnp.go:153`, `:219-228`; `internal/render/upnp_test.go:74-89`; PR body round 2 #3; design line 129 | The PR body says a source-narrowed "any zone, all ports" rule is now "taken as inside sources". The code does the opposite, and the warning's advice is wrong. |
| 2 | Medium | default | likely | PR body "Removing either `fib` guard fails the test"; `internal/render/upnp.go:86`; `internal/render/upnp_integration_linux_test.go:69-82` | Removing Andaru's own `fib` guard (the mark line) does not fail `TestUPnPInNamespace`. Only the guard in `upnp.nft` is pinned. |
| 3 | Medium | supported | suspicion | `packaging/miniupnpd/upnp.nft:13`; `internal/render/upnp.go:82-86`; PR body "decrypted policy-based IPsec traffic are never handed to a mapping" | miniupnpd's own chain has no IPsec guard, so decrypted policy traffic to the firewall's uplink address on a mapped port is still DNATed. |
| 4 | Low | default | sure | `internal/generation/upnp_test.go:43`; `internal/generation/realize_test.go:350-360` | The "unchanged file touches nothing" assertion cannot fail for start or restart. |
| 5 | Low | default | sure | design lines 157-162 versus PR body round 1 #3 and the tests | The design's Testing section lists tests that do not exist; the PR body admits two of them. |
| 6 | Low | supported | suspicion | `internal/generation/upnp.go:19-37`; PR body "mappings survive any apply that leaves `miniupnpd.conf` unchanged"; fixture `internal/generation/upnp_test.go:102` | Mappings are bound to the uplink's interface index; an apply that recreates the uplink device keeps the file, and the mappings go dead. |
| 7 | Low | supported | suspicion | `internal/render/upnp.go:15-16`, `:65-68`; design lines 64-66; `internal/render/nat.go:132-133` | "Only a packet Andaru did not translate reaches the mark" skips no-redirect forwards, which end the chain without translating. |
| 8 | Low | latent | suspicion | `internal/generation/ownership.go:206-214`; design lines 39-40 | A teardown retried with no live generation does not stop miniupnpd, unlike IPsec, OpenVPN and add-ons. |
| 9 | Low | supported | suspicion | `internal/render/upnp.go:152`; design lines 129-130 | `UPNP_NO_PORTS` fires only on the exact span `1-65535`. |
| 10 | Low | supported | suspicion | `internal/config/schema.json` (`downloadKbps`/`uploadKbps` maximum 100000000); `internal/render/upnp.go:128-133` | The accepted bitrate range exceeds what UPnP can report. |
| 11 | Low | supported | sure | `internal/engine/upnp_api.go:59-62`; `internal/generation/upnp.go:19-21`; design lines 36-37, 141 | Three small statement mismatches about "stopped" and "restarts only when changed". |
| 12 | Nit | default | sure | `internal/render/upnp_integration_linux_test.go:36-39`; `internal/generation/upnp_test.go:99-115`; PR body round 1 #1 | Test comments and "recorded" fixtures overstate what they show. |
| 13 | Nit | supported | sure | PR body "Validation refuses configs that cannot work"; `internal/config/upnp.go:123-150` | The universal does not hold at its edges. |

### Scenario and reasoning per candidate

**1. Source-narrowed any-zone rule.**
- Scenario: UPnP enabled, plus a rule `from: { zones: [], addresses: [LAN subnet] } → firewall`, action accept, no ports (a common "admins reach the firewall" rule).
- Outcome: `upnpTaken` adds span `1-65535` (`uplink` is true whenever `from.Zones` is empty, line 222; the comment at 220 says "even with sources named"). miniupnpd gets `deny 1-65535 0.0.0.0/0 0-65535` first and refuses every mapping.
- Claims that disagree:
  - PR body round 2 #3: "Fixed in 32aa26c: such rules are taken as inside sources". `TestUPnPRuleTakingEveryPort` asserts the opposite for `{"203.0.113.7/32"}`.
  - Warning text (line 153): "Name the rule's ports, zones or sources." Naming sources changes nothing.
  - Design line 129: "(any network, no sources, no ports)", while design line 78 says "whatever source addresses it names".
- The same over-deny applies to any-zone rules with ports: each port is denied without a warning.

**2. "Removing either fib guard fails the test."**
- With `fib daddr . iif type local` removed from the mark line only: WAN → routed host `10.2.0.3:4000` is marked, but `upnp.nft`'s guarded jump still skips the DNAT. `ct status dnat` is false, so the upnp accept does not match.
- All later assertions hold: not admitted without a rule, reached with the inserted rule, the routed host sees `10.1.0.2`.
- No other step sends unmapped traffic to a non-local address. The claim was true before the second guard was added in 32aa26c and went stale.
- Settles it: delete the `fib` match at `internal/render/upnp.go:86` and run `TestUPnPInNamespace` as root.

**3. IPsec traffic and miniupnpd's own chain.**
- Andaru's mark line skips packets carrying `0x10000000`. `upnp.nft` jumps on `fib daddr . iif type local` alone.
- Scenario: a policy-based tunnel whose remote side addresses the firewall's own uplink address on a mapped port. Decrypted traffic keeps the uplink as `iif`, the address is local on it, and miniupnpd's rule matches the uplink interface, so it is DNATed to the mapping client.
- It then lacks the upnp mark, but any forward rule admitting the IPsec zone to the LAN delivers it to the client instead of the firewall's service.
- The claim "never handed to a mapping" holds only for Andaru's accept, not for the translation. Round 1 #1 also says "Namespace test covers it"; the namespace test has no IPsec, only a string assertion in `TestUPnPDeniesFirewallListeners`.
- Settles it: a namespace test with a policy tunnel, or adding the mark guard to `upnp.nft`.

**4. Vacuous no-op assertion.**
- `ran` counts commands by prefix. The real commands are `systemctl restart --no-block andaru-upnp.service` and `systemctl start --no-block ...`.
- The assertion checks prefixes `systemctl start andaru-upnp` and `systemctl restart andaru-upnp`, which match neither. Only the `stop` prefix can match.
- So the test named for "keeps running (and its mappings) across an apply that leaves the file alone" passes if the apply restarts miniupnpd. This is the evidence for the PR's headline survival claim on the realizer side.

**5. Design Testing section.**
- "`internal/generation`: ... boot": no test calls `bootUPnP`.
- "`internal/engine`: ... capability gates, audit": `TestUPnPAPI` builds `upnpAPI` with no audit store and asserts no audit row; gates are only in the shared route table test.
- "`internal/config`: validation table tests for every rule above ... change attribution": no case for a listen segment that is an uplink (`anyUplink`), and no UPnP change-attribution test (no `upnp` reference in other config tests).
- PR body round 1 #3 says "Boot start and the audit row stay untested", so the two texts disagree.

**6. Interface recreation.**
- The recorded fixture shows miniupnpd's rules match `meta iif` (an interface index), not `iifname`.
- `settle` runs PPPoE session and device changes before `upnp`; an apply that restarts the PPPoE session or recreates the uplink device leaves `miniupnpd.conf` identical, so miniupnpd is not restarted.
- Outcome if miniupnpd does not re-add its rules: mappings are listed as active and never match.
- Settles it: how miniupnpd 2.3.10 reacts to an `ext_ifname` index change.

**7. No-redirect forwards.**
- `noRedirect` renders `accept` in the NAT chain: terminal, no translation, no mark. The kernel still runs miniupnpd's chain at `dstnat + 1` for that connection.
- The deny lines cover the forward's span when its ingress zone is the uplink's, so no mapping should exist there; the stated reason ("every translation is terminal") is not what protects it.
- Settles it: a mapping rule on a no-redirect port in the namespace test.

**8. Teardown retry.**
- With a live generation, `settle(set, keep)` stops the unit. With `p.Live == nil` (a retry after the state tree is gone), IPsec, OpenVPN and add-ons each have a `cleanup...IfPresent`; UPnP has none.
- Outcome: miniupnpd and `table inet miniupnpd` stay behind deny-all.

**9. Warning threshold.** A rule opening `1024-65535`, or several spans that together cover every mappable port, leaves no port and raises no warning.

**10. Bitrate.** 100000000 kbps renders as `bitrate_down=100000000000`, above the 32-bit value UPnP link properties carry. Settles it: miniupnpd's parse and report types.

**11. Statement mismatches.**
- Clear answers 409 "miniupnpd is not running; apply an enabled UPnP service first" whenever `is-active` fails, including while the unit retries after a failed start on an applied, enabled service.
- Design and `core-api.md` say "409 `UPNP_NOT_RUNNING` when it is stopped"; with an unreadable status it is 502 (disclosed in round 2 #8, not in the docs).
- Comment and design say "restarts it only when the file changed"; the code also restarts when the unit is inactive, and never issues `start` on apply.

**12. Test wording.**
- Namespace test comment: "it matches the protocol byte raw", yet the rule added is `meta l4proto tcp th dport`. The "mapping" is a hand-written rule; miniupnpd does not run in the test.
- "Recorded from miniupnpd 2.3.10 with nft 1.1.6": the debug sample is visibly trimmed (rule 8 has no compare or payload expressions).
- `unescapeUserdata` "reads as written": a description holding the literal text `\x41` is decoded to `A`.

**13. "Refuses configs that cannot work."** Accepted although nothing can map: an `allow` shadowed by an earlier `deny` for the same network; candidate 1's deny-all; a DHCP uplink that receives a private address (known only at runtime, and the status API does not show it).

## 2. Inventory

Obligations: O1 checked against code, O2 holds over its range, O3 true of code outside the change, O4 delivered and disclosed, O5 statements agree, O6 verification reproducible.

| Statement (source) | Verdict | Reason |
| --- | --- | --- |
| `upnp` singleton, versioned like `dns`, own `upnp_changes` table (body) | holds | `changes.go` singletons, `sqlite.go` `upnpDDL`, `config_api.go` route. |
| Field list: enable, uplink, listen, protocols, secure mode default on, override or STUN, bitrates, ordered ACL (body, design) | holds | `config/upnp.go:12-39`, `canonicalizeUPnP`, schema. Bitrate range: candidate 10. |
| "Anything the ACL does not allow is denied" | holds | Final `deny 0-65535 0.0.0.0/0 0-65535`, `render/upnp.go:176`. |
| Validation list (body, design 113-133) | holds, with edges | Each case found in `validateUPnP`. Universal "cannot work": candidate 13. |
| "A disabled service keeps only its references and syntax, so it never blocks other saves" | holds | Topology cases sit behind `!u.Enabled`; references and syntax always run. |
| Validation runs at save, restore and apply (design) | holds | `validateUPnP` is in the single `validate` concat, `schema.go:141`. |
| `listenSegments` 1..16, ACL 0..64 | holds | Schema `maxItems`; minimum enforced only when enabled, as `core-api.md` says. |
| Own `table inet miniupnpd`, created by the unit and destroyed on stop | holds | `upnp.nft`, `ExecStartPre`, `ExecStopPost`. |
| "Andaru's atomic apply only replaces `table inet andaru`" (O3) | holds | `nft.go:326` head; `loadStatic` likewise; no `flush ruleset` anywhere. |
| "Mappings survive any apply that leaves `miniupnpd.conf` unchanged" | holds on the common path | Digest compare in `generation/upnp.go:32`. Edges: candidates 4 and 6. |
| "A changed file restarts miniupnpd" | holds | Same switch; tested with the full command string. |
| NAT chain "ends by marking" new untranslated IPv4 connections to the firewall's own address | holds | Appended last, `nft.go:263`; only the IPsec tag is prepended. NAT chains see new connections only. |
| "Every Andaru translation is terminal" (O3) | holds for translations | Read `portForwards`, `oneToOne`, ACME redirect: all `dnat`/`redirect`. Non-translating `accept`: candidate 7. |
| Forward accept only towards listen interfaces, before the rules | holds | `render/upnp.go:81`, `nft.go:287`. |
| "Port forwards whose filter rule is not `auto` gain nothing" | holds | Their DNAT is terminal, so no mark; namespace test port 3000. |
| "Routed hosts ... never handed to a mapping" | holds | Both `fib` guards; namespace test pins the `upnp.nft` one. |
| "Decrypted policy-based IPsec traffic never handed to a mapping" | doubtful | Candidate 3. |
| Andaru's chain at `dstnat` runs before miniupnpd's at `dstnat + 1`; static forwards win | holds | Chain priorities in `nft.go:312` and `upnp.nft`. |
| ACL denies static forwards, WAN-to-firewall rules, WireGuard, IPsec NAT-T (body); plus OpenVPN servers (design, docs) | holds | `upnpTaken`. Alias protocols are `tcp`, `udp`, `icmp`, `icmpv6`, `group`, all handled. The body omits OpenVPN (delivered, undisclosed). |
| Round 2 #3 "such rules are taken as inside sources" | false | Candidate 1. |
| Round 1 code-review #6 "now numeric order" | holds | `slices.SortFunc` on integers, `render/upnp.go:245`. |
| Round 2 #2 `ext_ip=<first public address>` | holds | `upnpPublicAddress`, test `TestUPnPPublicAddressOfAStaticUplink`. |
| Round 2 #4 "always `restart --no-block` on change or when inactive" | holds | `generation/upnp.go:32-40`. |
| Round 2 #6 sources `/rules`, `/aliases`, `/segments` | holds | `render/upnp.go:177`, golden header. |
| `GET /status/upnp` with `status.read`; fields | holds | `security.go`, `UPnPMapping`. |
| `POST .../clear` with `configuration.apply`, audited, layout v4 | holds | `security.go`, `beginAudit`, `audit/model.go`; migration accepts versions 1 to 3. |
| "409 when stopped" (design, docs) | partly | Candidate 11. |
| UI: settings, rules, mappings with DHCP host names, clear behind confirmation | holds | `UpnpScreen.tsx:202`, `:418-427`. |
| Image: installs miniupnpd, Fedora unit disabled, ships unit and `upnp.nft` | holds | `Containerfile` install, glob copy of `andaru-*.service`, preset, `COPY upnp.nft`. |
| Unit comment "no [Install] section, so nothing else starts it" | holds | Unit file. |
| "Teardown (factory reset) stops it" (design) | holds on the live path | Candidate 8 for the retry path. |
| "Boot queues it the same way" | holds | `bootUPnP` uses `start --no-block`. |
| Named tests exist: `TestUPnPPPPoEWithoutIPv4`, `TestUPnPDeniesFirewallListeners`, `TestUPnPNeedsManagement`, `TestUPnPDisabledKeepsOnlyReferences`, `TestUPnPSTUNHostCase`, `TestUPnPUplinkWithAPublicAddress`, "clear without a status", stale-save Vitest | holds | All found and they assert what the body says. |
| `TestUPnPInNamespace` is in the CI root suite and checks the seven listed items | holds | `root-tests.sh`, workflow installs `upnp.nft`; each item has an assertion. |
| "Removing either `fib` guard fails the test" | false for one guard | Candidate 2. |
| Design Testing section | overstated | Candidate 5. |
| Golden "adds 53, 8443, 10000-10010" | holds | `upnp.golden` deny lines. |
| Parser accepts `meta l4proto` and any `dport` payload; control bytes replaced | holds | `ParseUPnPMappings`, `unescapeUserdata`, tests. |
| Container verification of miniupnpd 2.3.10; local `go test`, `go vet`, Vitest 610/611 | unexamined | No evidence in the repository; not reproducible offline. |
| miniupnpd facts: DNAT rules name no destination, exits without a listen address, private external address disables mapping, secure mode refuses foreign deletes, deleting a rule corrupts the cache | unexamined | No miniupnpd source in the checkout. |

## 3. Outside my lens

- `/run/andaru-upnp` is 0755 and the file 0644, while sibling runtime directories are 0700.
- `ClearUPnP` uses a blocking `systemctl restart`; a miniupnpd that fails to start returns 502 after the mappings are already gone.
- Clear checks the status before the actor, and the 409 path writes no audit row.
- `upnpClearVerb` takes no lock and can race an apply's queued restart.
- A WireGuard interface without `listenPort` would render `deny 0 ...` (schema does not show the field as required).

## 4. Not checked

- Anything needing miniupnpd itself or a kernel: no test was run.
- `web/` beyond the claims in the inventory (the form logic, the other round-1 UI fixes).
- `openapi.json` beyond the response codes of the three paths.
- SELinux policy for miniupnpd (`andaru.cil` is not in the diff).
- PCP PEER rules and add-on/netavark DNAT, which the PR itself lists as not checked.
