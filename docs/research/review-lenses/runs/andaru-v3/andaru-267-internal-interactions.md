# andaru#267 — lens: internal-interactions (discovery)

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | High | default | sure (run) | `internal/audit/store_linux.go:616` (unchanged line; breaks through `internal/audit/model.go:21`) | Every existing layout-3 audit database is refused; the engine does not start. |
| C2 | Medium | supported | likely | `packaging/miniupnpd/upnp.nft:13` vs `internal/render/upnp.go:82-86` | miniupnpd's own jump has no policy-IPsec guard; only Andaru's mark line has one. |
| C3 | Medium | latent | suspicion | `internal/render/upnp.go:81` | The forward accept trusts a packet mark that an ESP packet can carry into its decrypted inner packet. |
| C4 | Medium | supported | likely | `internal/generation/upnp.go:32` + `internal/render/upnp.go:115` | miniupnpd restarts only when `miniupnpd.conf` changes, but the file names interfaces, not addresses. |
| C5 | Medium | supported | suspicion | `internal/render/upnp.go:140-142`, `internal/render/nft.go` input chain | STUN mode: Andaru's input chain drops the STUN filtering-test replies; miniupnpd then disables port mapping. |
| C6 | Medium | supported | suspicion | `internal/render/upnp.go:86`, `upnp.nft:13`, `internal/config/upnp.go:109-112` | `externalAddress` set to a virtual address held on `andaru-vip` (routed block) yields mappings that never match. |
| C7 | Low | supported | likely | `internal/generation/upnp.go:225-233`, `andaru-upnp.service:18` | "Clear all mappings" and disabling the service leave established mapped connections open. |
| C8 | Low | latent | suspicion | `internal/generation/upnp.go:23-45`, `internal/generation/ownership.go:207-214` | No `...IfPresent` cleanup for miniupnpd when neither file set holds the conf. |
| C9 | Low | latent | suspicion | `internal/generation/filter.go:113` (`currentNames`) vs `internal/render/upnp.go:112-116` | Boot-time interface renaming rewrites the filter, not `miniupnpd.conf`. |
| C10 | Low | supported | sure | `internal/config/model.go:18` (unchanged), `internal/config/schema.json`, `internal/config/sqlite.go:84` | Config schema gains `upnp` and a new table without a `schemaVersion` bump; an older image (update rollback) cannot read it. Same class as review finding "audit v4", already rejected there. |

### C1 — layout-3 audit database refused (High, default, sure)

- Change: `LayoutVersion` 3 → 4, and `openDatabase` now migrates `version >= 1 && version < LayoutVersion`.
- Other side, not changed: `probeDatabase` (`store_linux.go:616`) runs first on every existing database (`store_linux.go:479`) and accepts only `version == LayoutVersion || 1 || 2`. Before the PR `LayoutVersion` was 3, so 1, 2, 3 passed. Now 3 fails.
- Scenario: any host with an audit database written by the current release (layout 3) boots the new image. `audit.Open` returns `audit database application or layout mismatch`. `serveEngine` (`internal/engine/socket_linux.go:99`) returns the error; the engine does not serve. Factory reset opens the same store (`internal/reset/reset_linux.go:275`).
- Evidence: in a private copy I changed the migration test's seed from `PRAGMA user_version=2` to `3` and ran `go test ./internal/audit/ -run TestAuditV2MigratesAndAcceptsLaterActions`. Result: `Open v2 audit db: audit database application or layout mismatch`. Unmodified, the test passes.
- Why the PR's test misses it: it only migrates from layout 2.

### C2 — miniupnpd's jump is not guarded against decrypted policy-IPsec traffic (Medium, supported, likely)

- PR body: "decrypted policy-based IPsec traffic are never handed to a mapping. miniupnpd's own jump is also guarded by `fib daddr . iif type local`."
- The mark line carries `meta mark & 0x10000000 == 0` when policies exist. `upnp.nft` cannot: it is static and has only the `fib` guard.
- Decrypted policy-based traffic keeps the uplink as `iif` (the code's own comment). If its destination is the firewall's uplink address on a mapped port, miniupnpd DNATs it to the mapping's LAN client.
- The Andaru upnp forward rule does not accept it (no mark), but any user rule "IPsec zone → LAN accept", normal for site-to-site, does.
- `upnpTaken` does not deny the port either: it counts firewall rules only when `from` holds the uplink's zone or no zone (`upnp.go:222`). A rule "IPsec zone → firewall tcp/8443" leaves 8443 mappable.
- Outcome: a LAN client maps 8443; tunnel peers reaching the firewall's service on its uplink address land on the LAN client instead.
- Needs the uplink address inside the tunnel's local selector. Settle: namespace test with a policy tunnel, a mapping and a zone rule.

### C3 — upnp mark inherited by decrypted packets (Medium, latent, suspicion)

- The mark is a packet mark set in NAT prerouting on the first packet of any new IPv4 flow from the uplink to the firewall. That includes the first plain-ESP packet from a peer.
- For policy-based IPsec the kernel keeps `skb->mark` through decapsulation (assumption from kernel behaviour, not checked here). The inner packet then holds `0x40000000`, with `iifname` = uplink.
- Forward rule `iifname ext oifname {listen} meta mark & 0x40000000 == 0x40000000 ct status dnat accept` has no IPsec guard.
- Port forwards do apply to policy-IPsec zones (`nat.go:172-174`, `meta ipsec exists ipsec in reqid N`). One with `filterRule` other than `auto`, targeting a listen segment, is then admitted by the upnp rule without any user rule. PR body: "Port forwards whose filter rule is not `auto` gain nothing."
- Also strengthens C2: that first packet is accepted by the upnp rule itself.
- Settle: namespace test reading `meta mark` of a decrypted packet whose ESP packet opened the conntrack entry. Fix is one guard on the forward line.

### C4 — conf digest does not cover what miniupnpd reads at start (Medium, supported, likely)

- `upnp()` restarts miniupnpd only when the digest of `miniupnpd.conf` changes or the unit is inactive.
- The file holds `listening_ip=<ifname>` and `ext_ifname=<ifname>`. miniupnpd resolves a listen interface's address and mask once at start.
- Scenario: listen segment readdressed 192.168.1.1/24 → 192.168.1.254/24, or to another subnet while the ACL is broad (`192.168.0.0/16`, so validation still passes and the ACL text stays). The conf is byte-identical. No restart. miniupnpd keeps sockets and its LAN table for the old address: SSDP and NAT-PMP stop answering until some unrelated UPnP edit or "Clear".
- The file's source list names `/segments`, so the author expected segment changes to matter; the content does not carry them.
- Suspicion on the miniupnpd side only (whether 2.3.10 re-reads LAN addresses). Settle: change the LAN address under a running miniupnpd in the Fedora container.

### C5 — STUN test against Andaru's input chain (Medium, supported, suspicion)

- With `ext_perform_stun=yes`, miniupnpd tests whether unsolicited replies from other addresses/ports reach it. It opens the test ports through its own filter chain (`upnp_forward_chain=forward`), which here has no hook ("its filter rules decide nothing").
- Andaru's input chain has no rule for those replies (only 1900, 2869, 5351 from listen interfaces, `upnp.go:74-80`). They are dropped.
- Expected outcome: miniupnpd concludes "restrictive NAT" and disables port forwarding, also behind a full-cone or 1:1 upstream NAT, the case STUN is offered for.
- From my memory of miniupnpd's `upnpstun.c`; not verified against 2.3.10. The PR body's verification list does not mention STUN. Settle: run miniupnpd with STUN behind a full-cone NAT under the rendered filter.

### C6 — external address on a virtual address (Medium, supported, suspicion)

- Both guards use `fib daddr . iif type local`. With `iif`, the kernel reports "local" only for addresses on the incoming interface (assumption).
- Andaru holds `kind: address` virtual addresses on the dummy device `andaru-vip`; a routed public block arrives on an uplink whose own address may be private.
- Validation then asks for `externalAddress` (uplink private). The user enters a public virtual address. miniupnpd announces it; packets to it arrive on the uplink, are not "local on iif", get neither mark nor jump. Every mapping is dead, no finding reported.
- Settle: extend the namespace test with a VIP on `andaru-vip` as `ext_ip`.

### C7 — clear/disable do not end existing connections (Low, supported, likely)

- Clear restarts the unit; stop destroys `table inet miniupnpd`. Conntrack keeps translated flows, and Andaru's forward chain starts with `ct state established,related accept`.
- "Clear all mappings" (audited as a control action) therefore stops only new connections. Nothing in the repository flushes conntrack, so this matches removing a static forward; noted because the action is presented as a cut-off.

### C8 — no cleanup when the daemon runs but no file set names it (Low, latent, suspicion)

- IPsec, OpenVPN and add-ons each have a `cleanup...IfPresent` path for `!want && !had` and for `Teardown` with `p.Live == nil`. UPnP returns nil in the first and is absent from the second.
- A miniupnpd left running after a half-finished teardown whose state tree is then wiped keeps its unit and NAT table. Effect small: the filter is deny-all and forwarding is off.

### C9 — renamed cards (Low, latent, suspicion)

- `loadFilter` rewrites interface names in the filter when the kernel names a card differently at boot. `miniupnpd.conf` keeps the rendered names. miniupnpd then exits on an unknown interface and retries forever (`Restart=always`), visible only as "not running".

## 2. Inventory and verdicts

Obligations: O1 consumers of changed properties, O2 same job elsewhere, O3 facts forced to agree, O4 other settings/features, O5 shared state.

| Altered thing | Consumers found | Verdict |
|---|---|---|
| `audit.LayoutVersion` 3→4, migration range | `openDatabase`, `probeDatabase`, `migrateAuditV2`, fresh-create, `audit.Open` callers (engine, reset) | O1/O3 **fail: C1** (`probeDatabase` list not updated). Migration itself rebuilds with current DDL: holds. |
| Audit action list (`model.go`, DDL CHECK, `actionRules`, `validTarget`) | DDL string, rules map, target check | O3 holds: all four carry `upnp.mappings_cleared`; empty target allowed and required. No web/OpenAPI enum of actions exists (searched). |
| Config singletons list (`changes.go`, `ctl.go`, `config_api.go`, `schema.go`, `owner`, `resolveReferences`, `objects`, `prepareChangesWithCatalog`) | each place `dns` is handled | O2 holds: every `dns` site has an `upnp` twin; `views.go` and web `changes.ts` are generic. `lan_closure.go` keeps `upnp` in a recovery copy; references stay valid, no secrets: holds. |
| `additiveDDL`, `changeTables`, `changeTable` | sqlite open, version load | O2 holds: same shape as `ipsecDDL`. Singleton delete-then-recreate against the `created=1` unique index: not checked (same shape as `dns`). |
| `schema.json` + `declaration.UPnP`, `schemaVersion` unchanged | older image after update rollback | C10. |
| `safePointer` field list | error paths | holds: all new field names added. |
| Packet mark `0x40000000` | every `meta mark`/`ct mark` user: `ipsecPolicyInMark` 0x10000000, `ipsecPolicyOutMark` 0x20000000 (masked tests), `acmeMark` and forward marks (ct mark, other namespace); no fwmark routing rules in the repository | O5 holds for collisions: distinct bit, all readers masked. **C3** for carry-over through IPsec. |
| NAT prerouting chain: mark line appended last | ACME redirect, port forwards, 1:1, reflection, `inTag` | O1 holds: every earlier line that matches ends in `accept`, `redirect` or `dnat`; a failed 1:1 map lookup falls through untranslated. Chain now exists with UPnP alone; `inTag` prepend still keyed on non-empty: holds. |
| Forward chain: upnp accept after bound forwards, before user rules | user rules, bound forward rules | O1: user drop rules cannot stop a mapped connection (same as auto forwards, by design). IPsec: **C3**. |
| Input chain: 1900/2869/5351 from listen interfaces | other listeners | O5 holds: no other renderer uses those ports. STUN replies: **C5**. |
| `upnpTaken` vs what really listens on the uplink | `wireguardListeners`, `ipsecListeners`, `openvpnListeners`, `portForwards`, `f.rule` | O2 holds for WAN: same enabled/zone/group logic as `f.rule` (input iff `to` holds the firewall zone; empty `from` zones = any); 4500 follows `NATTraversal` as `ipsecListeners`; ports below 1024 never mappable. Gap for traffic that enters on the uplink but belongs to another zone: **C2**. |
| `table inet miniupnpd` vs Andaru filter loads | `filterChains` head, `loadStatic`, `deleteTable`, `fence`, `DenyAll` | O5 holds: all touch only `table inet andaru`; no `flush ruleset` anywhere. Deny-all states leave miniupnpd's NAT but drop forwarding. |
| `settle` gains `r.upnp` | Activate, rollback, Teardown, Boot | O1 holds for start/stop/rollback (file placed or removed before settle; `ConditionPathExists` covers a racing clear). **C4**, **C8**. |
| `allowed()`/`modeFor()` for `upnpConf` | `place`, tmpfiles | holds: 0644 default mode matches render; directory created 0755 both ways. |
| `RealizerFacts.MiniupnpdTool` | render `TOOL_MISSING`, tests' `allFacts` | holds. |
| Engine routes, capabilities, realize verbs, reset-blocked verb list, status filename pattern | `api.go` dispatch, `security.go`, `realize.go`, `CreateTemp` pattern | O2/O3 holds: matches the IPsec twin at each site; patterns agree (`upnp-status-*.json`). |
| Uplink definition (`config.ipv4Uplink`, web `isUpnpExternal`, render) | validation, UI, render | O3 holds: config and web agree (PPPoE needs IPv4 not `none`); render takes the validated segment. Kept equal by comment only. |
| `publicIPv4` duplicated in config and render | validation vs `ext_ip` | O3: identical today, nothing but a comment keeps them equal (Nit). |
| Web `Snapshot.upnp`, nav, API client | engine paths and ETag form | holds. |

## 3. Outside my lens

- An ACL description of up to 256 multi-byte characters is rendered as one comment line; it can exceed miniupnpd's line buffer, and the tail is parsed as a new line.
- `ClearUPnP` uses `restart`, which starts a unit that stopped between the check and the call (only the condition on the conf file prevents it).
- The clear handler answers 409 from a status read taken before the audit record; a failed status read skips that check.

## 4. Not checked

- miniupnpd 2.3.10 behaviour behind C4, C5 (reasoned from memory of its source, not run).
- Kernel behaviour behind C3 and C6 (mark through xfrm decapsulation; `fib ... iif type local` for an address on another device).
- PCP PEER / `postrouting_upnp` against Andaru's masquerade order.
- SELinux labels for `/run/andaru-upnp` and the domain miniupnpd runs in.
- Singleton delete-then-recreate against `upnp_creation_identity`.
- Web screen internals beyond its API contract; OpenAPI text.
