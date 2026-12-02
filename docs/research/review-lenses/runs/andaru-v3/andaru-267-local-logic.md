# andaru#267 — lens: local-logic (discovery stage)

Nothing was run; all verdicts come from reading `git diff base pr` and the code around it.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|--------|-------|-------|-------|---------------|
| C1 | Medium | supported | sure of behaviour, likely a defect | `internal/render/upnp.go:219-228` (`upnpTaken`, rule loop) | A firewall-bound accept rule with no zone and no ports denies every UPnP port, even when its sources are inside addresses. |
| C2 | Medium | supported | suspicion | `internal/generation/upnp.go:23-46` (`Realizer.upnp`) | Restart decision looks only at the digest of `miniupnpd.conf`, which holds interface names, not addresses. |
| C3 | Low (status call fails) | latent | sure of the panic, not of reach | `internal/generation/upnp.go:189` (`upnpDescriptions`) | `strings.Fields(rest + " ")[0]` panics on an empty `rest`. |
| C4 | Low | latent | suspicion | `internal/generation/upnp.go:183-200` (`upnpDescriptions`) | `handle` is reset only by a `prerouting_upnp` header, so a later `userdata` line of another chain can be attributed to a mapping that has no description. |
| C5 | Low | hostile | likely | `internal/generation/upnp.go:204-222` (`unescapeUserdata`) | Literal `\xNN` text in a description cannot be told from libnftnl's escape. |
| C6 | Low | latent | suspicion | `internal/generation/upnp.go:157-171` (`ParseUPnPMappings`) | A real mapping whose rule does not parse is dropped without a trace. |
| C7 | Low | supported | suspicion | `internal/config/schema.json` `downloadKbps`/`uploadKbps` max, `internal/render/upnp.go:128-133` | Bitrate bound exceeds what the UPnP variable can carry. |
| C8 | Low | supported (exotic) | suspicion | `internal/config/upnp.go:155-165`, `internal/render/upnp.go:273-283` (`publicIPv4`) | The "public" test is narrower than miniupnpd's reserved list. |
| C9 | Low | supported | likely | `internal/config/upnp.go:123-150` (`validateUPnP`, `allows`) | The "an allow rule covers a listen subnet" check accepts configs where nothing can map. |
| C10 | Low | supported | likely | `internal/render/upnp.go:186-192, 219-241` (`upnpTaken`) | Over-denies: ports are counted as taken on the uplink when they are not. |
| C11 | Low | supported | sure | `internal/render/upnp.go:151-154` | `UPNP_NO_PORTS` fires only on the literal span `1-65535`. |
| C12 | Low | supported | suspicion | `web/src/screens/UpnpScreen.tsx:450`, `internal/generation/upnp.go:157-162` | Two mappings with the same protocol and external port collide. |
| C13 | Low | supported | sure | `internal/render/upnp.go:54-61` (`upnpInterfaces`) | Unavailable listen segments are dropped silently while one remains. |
| C14 | Nit | default | sure | `internal/engine/upnp_api.go:59-67` (`clearMappings`) | The 409 "not running" answer is given before the actor check. |

### Scenarios and reasoning

**C1.** Rule: `from {zones: [], addresses: ["192.168.1.0/24"]} to {zones: [zon_firewall]} ports: [] accept` ("LAN may reach the firewall"). `uplink` is true because `len(from.Zones) == 0`; `len(rule.Ports) == 0` appends `{1, 65535}`. Rendered conf starts with `deny 1-65535 0.0.0.0/0 0-65535`, so miniupnpd refuses every mapping; the only signal is a warning finding. `TestUPnPRuleTakingEveryPort` pins this ("sources named or not"). The PR body's round-2 row 3 says the opposite: "such rules are taken as inside sources". So either the text or the code is wrong; the code's comment argues the rule matches on every interface. A source-limited rule opens the port only to those sources, so a mapping would take the port from nobody else's point of view except those sources arriving on the uplink. Settle: decide which statement is intended; check whether an address-only rule is a common form in Andaru configs (the UI's default rule shape).

**C2.** Apply 1: LAN segment `192.168.1.1/24`, UPnP on. Apply 2: change the LAN address to `192.168.50.1/24` (and the ACL is `0.0.0.0/0`, or left unchanged). `listening_ip=<ifname>` and every other conf line are identical, digests match, unit is active, so `upnp()` returns nil. miniupnpd resolved the interface's address and mask at start; it keeps the old LAN address for SSDP `LOCATION`, the HTTP listener and the "is this client on my LAN" test, so clients on the new subnet are refused until something restarts it. The `r.file` sources list names `/segments`, but sources do not drive the restart. Same question for a second static address added to a listen segment, and for the uplink's static address when `ext_ip` is not rendered. Settle: check how miniupnpd 2.3.10 handles `listening_ip=<ifname>` after an address change (it watches the external interface, the LAN side is read once in `parselanaddr`).

**C3.** Input line exactly `inet miniupnpd prerouting_upnp ` (prefix, then nothing). `rest == ""`, `strings.Fields(" ")` is empty, index 0 panics inside `andaru realize upnp-status`, so `GET /status/upnp` answers 503. The `+ " "` looks like an attempt to guard this and does not. nft's netlink debug header always carries a handle today; a description cannot inject a newline (libnftnl escapes it). Fix would be a length check.

**C4.** Sequence in the debug text: header `inet miniupnpd prerouting_upnp 8`, no userdata (mapping without description), then rules of any other chain or table that carry userdata (nft stores `comment "..."` as userdata, and Andaru's table has many), then their `  userdata = { ... }` line. `handle` is still 8, so mapping 8 shows a foreign comment as its description. Depends on whether `nft --debug=netlink list chain inet miniupnpd prerouting_upnp` prints only that chain's rules. Settle: run that command on a host with both tables loaded and a description-less mapping (NAT-PMP mappings usually carry a generated description, so also check an IGD `AddPortMapping` with an empty one).

**C5.** A LAN client registers description `C:\x41pp`. libnftnl prints the backslash as itself (`isprint`), so the debug line reads `C:\x41pp` and the UI shows `C:App`. A client can also spell bytes that render as another client's description. Cosmetic; the result is still valid UTF-8 without control characters.

**C6.** `m.Protocol == "" || m.ExternalPort == 0 || m.InternalAddress == ""` skips the rule. Cases: protocol byte other than 6/17 (the map lookup yields ""); nft printing `ip protocol tcp` with a string right-hand side (the `int` unmarshal fails, `continue`); a `dnat` whose `addr` is not a JSON string. The mapping exists and forwards traffic, and the status list (the screen's answer to "what is open") omits it. Settle: list every rule form miniupnpd 2.3.10 writes into `prerouting_upnp` (PCP with a remote peer, UDP-Lite builds).

**C7.** Schema allows 100,000,000 kbit/s; render multiplies by 1000 (`1e11`). `Layer1DownstreamMaxBitRate`/`UpstreamMaxBitRate` are `ui4`; anything above 4,294,967 kbit/s (about 4.3 Gbit/s) cannot be represented. 10 Gbit/s uplinks are in range of the product. Settle: read how miniupnpd stores and prints `bitrate_down` (unsigned long printed into a ui4 field, or truncated).

**C8.** `publicIPv4` omits ranges I believe miniupnpd's `addr_is_reserved` includes: `192.88.99.0/24`, `192.31.196.0/24`, `192.52.193.0/24`, `192.175.48.0/24`. An override or a static uplink address there passes validation and renders `ext_ip=`, and miniupnpd then maps nothing — the case validation exists to refuse. Settle: compare with `upnputils.c` of 2.3.10.

**C9.** Accepted, yet no client can map:
- `deny 0.0.0.0/0 1-65535` followed by `allow 192.168.1.0/24 1024-65535`: first match wins, the allow is dead, `allows` is still true.
- The allow rule overlaps only the segment's second static address's subnet; `listening_ip=<ifname>` serves the first address (see C2's question), `listen` holds every address's network.
- The allow rule's `ports` field is invalid: `allows` is set before the port check (harmless, the port error refuses the save anyway).
The first one is the realistic one.

**C10.** Counted as taken although the uplink's own address keeps the port free:
- a port forward whose `to` is a specific address (a virtual address) or negated (`fib daddr . iif type != local`);
- a firewall rule limited by `to.addresses`;
- group aliases: `portsOf` recurses eight levels, while `filter.rule` (`nft.go:673-681`) expands a group's members one level only, so ports of a nested group are denied though the filter never opens them (if config permits nested groups);
- an IPv6-only rule to the firewall (address refs of family 6 only).
Effect: a client's mapping request for that port is refused without need. No under-deny found in this function for ports ≥ 1024: `tcp-udp` exists only on port forwards, whose `Ports` is a single span; WireGuard and OpenVPN ports are required ≥ 1 by schema, so no `deny 0` line.

**C11.** A rule with `tcp/1024-65535` plus `udp/1024-65535`, or spans that together cover 1024-65535, denies every mappable port (allow rules render external `1024-65535`) with no warning.

**C12.** miniupnpd may hold two rules for one protocol and external port that differ by remote host (IGD `RemoteHost`, PCP filters). The parser ignores the `@nh,96,32` source match, so both appear as identical rows, and the React key `${protocol}/${externalPort}` repeats (React warns and may mis-reconcile rows). Settle: check whether secure mode or 2.3.10 allows a second mapping on a used external port.

**C13.** Two listen segments, one on an unusable link: conf and filter are rendered for the other one, no finding. `DEPENDENCY_UNAVAILABLE` appears only when all are gone.

**C14.** Unauthenticated-actor request on a stopped service gets 409 instead of 403; route capability check already ran, so no exposure.

## 2. Inventory

Obligations: O1 boundaries, O2 decision points, O3 unpictured input, O4 work not lost, O5 equivalence with what it replaces.

| Function | Inputs | O1 | O2 | O3 | O4 | O5 |
|---|---|---|---|---|---|---|
| `config.ipv4Uplink` | declaration, segment | ok: `a \|\| b \|\| (i>=0 && pppoe && mode!=none)`; missing link gives i=-1, guarded | ok | ok | n/a | new |
| `config.anyUplink` | same | ok | ok | ok | n/a | new |
| `config.validateUPnP` | `d.UPnP` nil / disabled / enabled; segments; ACL | ok: `portSpan` refuses 0, padding, reversed; prefix must be masked IPv4; 100-error cap | C9; otherwise ok: disabled keeps only reference and syntax checks; external private check skips DHCP/PPPoE (`ownAddresses` nil unless static) | duplicate listen caught; listen == external caught; override + STUN caught; runs before `normalizeDeclaration`, so error indexes are the caller's order | ok (`listen` gathered then used) | new |
| `config.publicIPv4` (and render copy) | addr | C8 | ok | 4-in-6 refused by `Is4` | n/a | two copies identical |
| `config.canonicalizeUPnP` | service | ok: port 0 becomes 3478 | ok | sorts listen IDs; duplicates already refused | n/a | new |
| `changes.go` upnp branches (`objects`, `prepareChangesWithCatalog`, `resolveReferences`, `owner`) | writes/deletes of the singleton | ok | ok: mirrors the `dns` branch line for line | ok | ok | same as dns |
| `sqlite.go` `changeTable`, DDL | collection name | ok | ok | ok | n/a | same shape as ipsec |
| `render.upnpInterfaces` | declaration, usable links | ok: `len(listen) > 0` | C13 | sorted and compacted names | n/a | new |
| `render.upnpFilter` | `policies` flag | ok | ok: input lines per protocol; mark line last in prerouting (every earlier line is terminal: dnat, redirect or accept); guard matches the in-tag's presence (`len(reqids) > 0`) | ok | ok: mark is set in prerouting and read in forward on the same first packet | new |
| `render.upnp` | service, facts | ok: single port becomes `p-p`; allow external range fixed 1024-65535; description cannot hold a newline (validated), 258 bytes max | ok: override, then static public, then STUN, else nothing | C7 | ok | new |
| `render.upnpTaken` | port forwards, rules, aliases, VPNs | C11 | C1, C10 | duplicates compacted; sort by (first, last); recursion bounded | ok | compared with `filter.rule` and `portForwards`: C10 |
| `render.upnpPublicAddress` | external segment | ok | ok (static only) | first public in declared order; config sorts, no effect on result | n/a | new |
| `nft.go filterChains` changes | — | ok | ok: MANAGEMENT_REQUIRED added; `/upnp` source only when lines exist | early `return` on missing management interface skips the lines, but the render is already an error | ok | prerouting chain now exists whenever UPnP renders; in-tag still prepended |
| `generation.Realizer.upnp` | from/to placed sets, unit state | ok: empty previous digest restarts | C2; otherwise ok: none/none noop, gone → stop, new/changed/inactive → restart | rollback passes through the same path | n/a | new |
| `generation.bootUPnP` | placed set | ok | ok | ok | n/a | new |
| `generation.ReadUPnPStatus` | run func | ok | ok: any `is-active` failure reads as stopped (body: rejected finding) | ok | ok | same shape as IPsec status |
| `generation.ParseUPnPMappings` | nft JSON, debug text | ok: internal port 0 falls back to external | C6 | C12; nil `debug` handled | ok | new |
| `generation.upnpDescriptions` | debug text | C3 | C4 | ok otherwise | ok | new |
| `generation.unescapeUserdata` | text | ok: `i+3 < len(s)` is exactly the room for `\xNN`; `ParseUint` refuses signs | C5 | invalid UTF-8 and controls replaced | ok | new |
| `generation.ClearUPnP` | run func | ok | ok | ok | n/a | new |
| `store.go allowed` | path | ok: exact path only | ok | ok | n/a | additive |
| `engine.upnpAPI.ServeHTTP` | method, path | ok | ok: 405 with `Allow` | ok | n/a | same shape as siblings |
| `engine.upnpAPI.clearMappings` | request | ok | C14; status failure does not block (intended) | ok | audit begun before, finished on both outcomes | new |
| `engine.upnpAPI.runtime` | ctx | ok | ok: nil mappings normalised on every path | ok | temp file removed | same shape as siblings |
| `cmd realizeCommand` additions, `upnpStatusVerb`, `writeUPnPStatus`, `upnpClearVerb` | argv | ok: arity 1 each, `clear` only, absolute clean path | ok | ok | n/a | same as wg/ipsec verbs |
| `ctl.go validChanged`, singleton lists | collection | ok | ok | ok | n/a | additive |
| `audit` (`LayoutVersion` 4, `validTarget`, `openDatabase` condition, `migrateAuditV2`) | stored version | ok: `1 <= v < 4` migrates, 4 opens, 0 and >4 refuse | ok | ok | sequence restored | old condition `v == 1 \|\| v == 2` with layout 3; new one is the same rule generalised |
| `host.readRealizerFacts` | root | ok | ok | ok | n/a | additive |
| web `isUpnpExternal`, `isUpnpListener` | segment, links | ok | ok: match `ipv4Uplink` / `anyUplink` + static address | ok | n/a | new |
| web `ipv4Network` | cidr text | ok: /0 and /32, octet > 255, length > 32 refused | ok | padded octets normalised | n/a | new |
| web `upnpDraftOf`, `upnpPayload`, `newUpnpRule` | saved value or null | ok | ok: mode decides which of override/STUN is sent, empty optional fields omitted | ok | ok | new |
| web `checkUpnp`, `integer` | draft | ok: bounds equal the schema's | ok | ok | n/a | new |
| web `upnpErrors` | error paths with or without `/upnp` | ok | ok: `natpmp` folds onto `upnp`, list indexes fold onto the group | unmapped paths fall to the general failure text | n/a | new |
| web `UpnpScreen` (state sync, `submit`, `reset`, `moveRule`, `clearMappings`) | resource data, user actions | ok: move buttons disabled at both ends | ok: `readSeq`/`savedOverride` keeps a save's answer until a later read; dirty draft is not overwritten | C12 | ok | new |
| web `api.ts` four methods | — | ok | ok: 404 reads as "no service" | ok | n/a | same shape as dns |

Unexamined rows: `internal/render/upnp_integration_linux_test.go`, `web/src/screens/UpnpScreen.test.tsx`, `cmd/andaru/upnpstatus_test.go`, `internal/engine/upnp_api_test.go`, `internal/engine/openapi.json`, goldens and fixtures beyond the lines quoted, the design document, `docs/dev/core-api.md`, `help.go`.

## 3. Outside my lens

- miniupnpd rules match `meta iif` by index (fixture shows `iif`); a PPPoE uplink recreated with a new index may leave mappings dead until miniupnpd notices.
- The mark bit `0x40000000` stays on untranslated uplink-to-firewall packets into the input chain; nothing else reads it today.
- `postrouting_upnp` at `srcnat + 1` runs after Andaru's terminal masquerade, so miniupnpd's source-port rules never apply.
- PR body (round 2, row 3) and the code/test disagree on source-narrowed rules (see C1).
- A segment referenced by `upnp` is refused on delete through `validateUPnP`'s own message; the DNS-style "in use" helper (`services.go:469`) does not know UPnP.
- Tests listed above were not judged for honesty.
- A rollback after a failed activation restarts miniupnpd (digests differ) even if it never read the new file; mappings are dropped.

## Not checked

- Anything about miniupnpd's or nft's real behaviour (C2, C4, C6, C7, C8, C12 rest on it); nothing was executed.
- Whether config permits nested port-alias groups (C10, third bullet).
- OpenAPI text against the handlers; man pages; docs.
- The test files and the namespace test.
