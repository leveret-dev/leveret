# andaru#267, lens `security`: discovery report

Nothing was run. miniupnpd, nftables and kernel behaviour was not looked up online; every statement about them
rests on memory and is marked so. The pre-walk subagent ran and its list was used as a cross-check.

## 1. Candidates

### C1. miniupnpd runs as unconfined root while parsing LAN input
- Reach: `default` (whenever the service is enabled); exploitation is `hostile`. Confidence: `sure` on the fact.
- Where: `packaging/systemd/andaru-upnp.service:11-20`; exposure opened by `internal/render/upnp.go:75-80`.
- What is wrong: the unit has no `User=`, `CapabilityBoundingSet=`, `NoNewPrivileges=`, `ProtectSystem=`,
  `RestrictAddressFamilies=` or any other sandbox directive. The project's own daemons
  (`andaru-engine.service`, `andaru-outbound.service`, `andaru-web.service`) carry such directives.
- Scenario: any host on a listen segment sends SSDP (udp 1900), SOAP/HTTP (tcp 2869) or NAT-PMP/PCP (udp 5351)
  to a C daemon. A memory-safety bug in miniupnpd's parsers is reached without authentication.
- Consequence: one parser bug gives a LAN host full root on the firewall, not just a compromised port mapper.
  The daemon needs only `CAP_NET_ADMIN` (nft netlink) and `CAP_NET_BIND_SERVICE`/raw sockets.
- Reasoning: party = LAN host; controls = request bytes; gains = everything root has. Obligation 5/6 for the
  outside interpreter is not bounded by the unit.

### C2. One LAN client can create unbounded mappings; status then fails and every uplink connection pays
- Reach: `hostile` (a client the ACL allows, which is every client in the default-shaped ACL). Confidence: `likely`.
- Where: `internal/render/upnp.go:107-177` (no limit rendered); `internal/engine/upnp_api.go:104`
  (`readFileNoFollow(path, 4<<20)`); `cmd/andaru/wgstatus.go:34-43` (`Output()` unbounded);
  `internal/generation/upnp.go:82-93` (two full nft listings per status request).
- What is wrong: no per-client or total cap on mappings. miniupnpd has none by default (memory). An allow rule
  for `1024-65535` lets one client map about 64,000 ports for each of TCP and UDP.
- Scenario: a client loops `AddPortMapping`/NAT-PMP requests over the whole range with lease 0.
- Consequence:
  - The status JSON passes 4 MiB at roughly 25,000 mappings (about 150 bytes each). `runtime` then returns an
    error, `GET /api/v1/status/upnp` answers 503 and the UI shows "Mappings unavailable". The operator loses the
    view at the moment it is needed; the UI's clear button depends on that status.
  - Each status poll starts a root process that reads two full nft listings into memory (tens of MB) with no cap.
  - `prerouting_upnp` is a linear chain. Every new IPv4 connection from the uplink to the firewall's address
    walks all rules, so an outside party sending SYNs pays little and the firewall pays per rule.
  - The same client takes every external port, so other clients get no mapping.
- What would settle it: create 30,000 mappings in the namespace test and call the status verb.

### C3. Clearing mappings, tightening the ACL or disabling the service leaves established flows alive
- Reach: `default`. Confidence: `likely` (rests on memory: miniupnpd's nft backend does not flush conntrack).
- Where: `internal/generation/upnp.go:225-233` (`ClearUPnP`), `:23-46` (`upnp`),
  `packaging/systemd/andaru-upnp.service:18`; forward chain `ct state established,related accept`
  (`internal/render/nft.go:278`).
- What is wrong: all three paths only remove DNAT rules (restart or `nft destroy table`). Nothing deletes the
  conntrack entries those rules created. `grep conntrack` finds no flush anywhere in the repository.
- Scenario: an operator sees a suspicious mapping with a live inbound session and presses *Clear all mappings*,
  or adds a deny rule and applies, or disables UPnP.
- Consequence: the audit log records `upnp.mappings_cleared` as success and the table is empty, yet the outside
  peer's existing TCP session, or a UDP flow kept busy, continues through the firewall for as long as it stays
  active. The action that is meant to revoke access does not revoke it.
- What would settle it: in `TestUPnPInNamespace`, hold a TCP connection through a mapping, restart the unit,
  send more data.

### C4. The UPnP forward accept precedes every user rule, so a block rule cannot stop a mapping
- Reach: `supported`. Confidence: `sure`.
- Where: `internal/render/nft.go:286-287` (`upnpForward` appended before the `d.Rules` loop);
  golden `internal/render/testdata/upnp.golden:163`.
- What is wrong: `iifname ext oifname {listen} meta mark ... ct status dnat accept` is evaluated before the
  operator's forward rules. A rule "drop uplink → host X" or "drop uplink → LAN port 3389" never sees the packet.
- Scenario: the operator blocks inbound traffic to a sensitive LAN host by rule and enables UPnP with the
  usual subnet-wide allow. That host (or, without secure mode, any other client) maps a port to it.
- Consequence: inbound connections from the internet reach a host the rule list says is closed. Only the UPnP
  ACL can prevent it, and nothing in the UI or the findings says the rules do not apply.
- Reasoning: static port forwards are placed the same way on purpose (`nft.go:274` comment), but those are
  written by the operator; here the translation is chosen by a LAN client.

### C5. Client-chosen mapping descriptions keep Unicode format characters and can be forged
- Reach: `hostile` (LAN client). Confidence: `sure` on the code, `suspicion` on impact.
- Where: `internal/generation/upnp.go:203-222` (`unescapeUserdata`), `:194` (`TrimSuffix(text, " }")`).
- What is wrong:
  - Only `unicode.IsControl` is replaced. Category Cf (U+202E right-to-left override, zero-width characters)
    passes. The config side rejects exactly these (`invalidText(..., true)`, `internal/config/validate.go:32`).
  - A client that sends the literal eight characters `\x41` has them decoded as `A`: printable backslash text
    is indistinguishable from libnftnl's escapes. A description ending in ` }` loses it.
- Scenario: a compromised LAN device names its mapping with bidi overrides so the row reads as another
  device's or as a benign label in *Active mappings* and in `andaru ctl` output.
- Consequence: the operator misreads who opened a port. React escapes the text, so no markup injection; ESC is
  replaced, so no terminal escape injection.

### C6. ACL description limit counts code points; miniupnpd reads 1024-byte lines
- Reach: `latent` (needs `configuration.write`). Confidence: `suspicion` (rests on memory of
  `options.c`: `char buffer[1024]` with `fgets`, no long-line handling).
- Where: `internal/config/schema.json` `upnpService.acl.items.description.maxLength: 256`;
  `internal/render/upnp.go:162-164` (`"# "+rule.Description`).
- What is wrong: 256 four-byte characters make a 1,026-byte comment line. miniupnpd would read the first 1,023
  bytes as the comment and the remainder as a new configuration line.
- Scenario: a description of 256 astral characters.
- Consequence: by my arithmetic the spill is at most 3 continuation bytes, so it yields an "unknown option"
  parse error line, not a chosen directive. If miniupnpd treats a parse error as fatal, the service does not
  start and retries every 5 s forever. No other field reaches the file unvalidated: `action` is a schema enum,
  `address` passes `netip.ParsePrefix` and must equal its masked form, `ports` passes `portSpan` with a
  round-trip check, `stun.host` passes `searchDomain` or `ParseAddr`, `externalAddress` passes `ParseAddr`.
- What would settle it: read `options.c` of 2.3.10 and feed the rendered file to miniupnpd.

### C7. Listen segments form one trust group; a client on one can open ports to hosts on another
- Reach: `supported` (two listen segments, and secure mode off or a spoofed source). Confidence: `suspicion`.
- Where: `internal/render/upnp.go:74,81` (one `oifname { all listen interfaces }` set);
  `internal/config/upnp.go:124-131` (an ACL address may be any IPv4 network, including `0.0.0.0/0`; only one
  allow rule has to overlap a listen subnet).
- What is wrong: admission is "translated, marked, leaves by any listen interface". It does not tie the
  mapping's target to the segment the request came from. With `secureMode: false`, a guest-segment client
  maps a port to a host on the trusted segment. With secure mode on, NAT-PMP takes the UDP source address as
  the internal client, so a same-segment host spoofing a neighbour's address opens ports to that neighbour
  (inherent to NAT-PMP; memory).
- Consequence: a host on a less trusted listen segment exposes a host on a more trusted one to the internet,
  although zones separate the two.
- What would settle it: two listen segments in the namespace lab, secure mode off, map across.

### C8. STUN is trusted for the external address and for whether mapping works at all
- Reach: `supported` (STUN configured). Confidence: `suspicion` (rests on memory of `upnpstun.c`).
- Where: `internal/render/upnp.go:140-141`; `internal/config/upnp.go:117-122`.
- What is wrong, security: STUN replies are unauthenticated UDP. Whoever answers for the configured host
  (the server, an on-path party, a DNS answer) chooses the external address miniupnpd reports to clients and
  can make it conclude the NAT is restrictive, which disables all port mapping.
- What is wrong, `outside lens`: miniupnpd's STUN test asks the server to answer from a different address and
  port and opens its local ports by adding filter rules to its own forward chain. In this design that chain
  has no hook and Andaru's input chain drops such replies, so the test probably always reports a restrictive
  NAT and logs "Port forwarding is now disabled". The PR's verification list does not mention a STUN run.
- Consequence: with STUN set, the service may never map a port; the UI shows it running.
- What would settle it: run miniupnpd with `ext_perform_stun=yes` behind the rendered ruleset.

### C9. `outside lens`: a source-narrowed "any zone" rule still denies its ports, against the PR text
- Reach: `supported`. Confidence: `suspicion`.
- Where: `internal/render/upnp.go:219-228`.
- What is wrong: `uplink := Contains(from.Zones, ext.Zone) || len(from.Zones) == 0` with the comment "even with
  sources named". The PR body (round 2, finding 3) says such rules "are taken as inside sources". With no ports
  the rule adds `1-65535`, so every mapping is refused and only the `UPNP_NO_PORTS` warning says why.
- Consequence: fails closed (no exposure), but UPnP silently maps nothing for a common management rule shape.

### C10. `outside lens`: miniupnpd is not restarted when a listen segment's address changes
- Reach: `supported`. Confidence: `suspicion` (memory: miniupnpd resolves `listening_ip=<ifname>` once at start).
- Where: `internal/render/upnp.go:114-116` (only interface names are rendered), `internal/generation/upnp.go:32`
  (restart only on a changed digest).
- Scenario: the operator renumbers a LAN segment and applies. `miniupnpd.conf` is byte-identical.
- Consequence: miniupnpd keeps the old LAN address and mask; requests from the new subnet are refused as not
  from the LAN, and old mappings keep translating to addresses that no longer exist there.

### C11. `outside lens`: mappings match the uplink by interface index, which a PPPoE reconnect changes
- Reach: `supported` (PPPoE uplink, which validation accepts). Confidence: `suspicion` (memory of
  `nftnlrtlmsg.c`: `meta iif == if_nametoindex(ext_ifname)`).
- Where: `internal/config/upnp.go:42-45`, `internal/render/upnp.go:112`.
- Consequence: after the ppp interface is recreated, existing rules match a dead index: mappings look active in
  the status list and pass nothing until each client asks again. At boot, a missing ppp interface may also
  give index 0 rules.

## 2. Inventory

Obligations: O1 meaning, O2 authorised where executed, O3 nothing private leaves, O4 environment not trusted,
O5 bounded cost per party, O6 parsers withstand bad input, O7 failure denies.

### Entry points

| # | Entry | Verdict |
|---|---|---|
| E1 | `PUT/DELETE /api/v1/config/upnp` body (`internal/config/upnp.go`, schema) | O1 holds: every field that reaches `miniupnpd.conf` is parsed and re-checked in canonical form (see C6 for the one soft spot). O2 holds: `security.go:121-122`, `configuration.write`, same table as other singletons. O5 holds: `maxItems` 16 and 64, errors capped at 100. O7 holds: invalid input is refused; a disabled service still checks references and syntax. |
| E2 | LAN client requests to miniupnpd (SSDP, SOAP, NAT-PMP, PCP) | O2: secure mode default on (`config/upnp.go:169-172`, `render/upnp.go:123`); see C7. O5 fails: C2. O6 delegated to an unconfined daemon: C1. |
| E3 | Mapping descriptions and rule fields read back from nft (`generation/upnp.go:96-222`) | O1 holds for JSON and HTML (encoded by `json.Marshal`, rendered as React text). O6: newline cannot be forged because libnftnl escapes non-printables (memory); a missing field skips the rule; `\xNN` decoder is bounds-checked (`i+3 < len(s)`); soft spots in C5. O5 fails: C2. |
| E4 | WAN packets to the firewall's address | O1/O2: marked only when `fib daddr . iif type local`, IPv4, from the uplink, not policy-IPsec, and only after every Andaru translation (`render/upnp.go:82-86`, `nft.go:262`). Admission needs mark and `ct status dnat` and a listen `oifname`. Static forwards use `ct mark` per forward, so they cannot be confused. Holds; C4 is about ordering against user rules. O5: C2 (linear chain). |
| E5 | STUN replies and DNS for the STUN host | C8. |
| E6 | `systemctl is-active` and `nft` results in the root verbs | O7: any `is-active` failure reads as stopped. For status this hides mappings (fails quiet); for clear it refuses. Unit name, chain name and paths are constants: no input reaches a command line (O1 holds). |
| E7 | Status file path given to `andaru realize upnp-status` (`cmd/andaru/upnpstatus.go`, `wgstatus.go:52-87`) | O4 holds: absolute, clean, directly in the state directory, name matches `^upnp-status-[A-Za-z0-9._-]+\.json$`, `Lstat` must be regular, ancestors checked, written by rename; the engine reads with no-follow and a 4 MiB cap. Reused, unchanged mechanism. |
| E8 | Environment: `/run/andaru-upnp` (0755 root), `miniupnpd.conf` (0644), pid file, `/usr/share/andaru/upnp.nft` | O4 holds: only root can write the directory, so no pid-file or config swap. O3: the file holds the ACL and the STUN host, no secret; world-readable to local users only. |

### Interpreting points

| # | Interpreter | Verdict |
|---|---|---|
| I1 | `miniupnpd.conf` lines (`render/upnp.go:107-177`) | O1 holds except C6. Interface names come from resolved link names, not from this object. `deny` lines for taken ports precede the operator's ACL, and `allow` always carries external `1024-65535`, so an ACL cannot take a privileged or already-used port. |
| I2 | nft script lines (`render/upnp.go:74-86`) | O1 holds: interface names are quoted with `%q` or `quoted()`, the rest is constant. |
| I3 | `upnpTaken` decision (`render/upnp.go:183-256`) | Covers static IPv4 forwards on the uplink zone, accept rules to the firewall from that zone or any zone (aliases, groups to depth 8, literals), WireGuard, OpenVPN servers, NAT-T. `Not` negates addresses only, so no negated-zone gap. Over-denies across protocols (stated). C9. Add-on ports: unexamined. |
| I4 | `ParseUPnPMappings`, `upnpDescriptions`, `unescapeUserdata` | See E3, C5. |
| I5 | Audit layout v4 migration and `upnp_changes` DDL | O1 holds: constant SQL, the new action added to the CHECK list; `version >= 1 && version < LayoutVersion` migrates, a newer layout still fails (denies). |
| I6 | Web UI (`UpnpScreen.tsx:455-458`) | Client description and DHCP host name are rendered as text nodes; no `href`, no raw HTML. Holds. |

### Restricted actions

| # | Action | Verdict |
|---|---|---|
| A1 | Read mappings, `GET/HEAD /api/v1/status/upnp` | O2 holds: `status.read` (`security.go:123`); the handler is reached only through the route table. O3: exposes client addresses and descriptions to `status.read`, as designed. |
| A2 | Clear mappings, `POST /api/v1/upnp/mappings/clear` | O2 holds: `configuration.apply`; actor re-checked in the handler (`upnp_api.go:63-67`). O7 holds: audit unavailable gives 503 and no restart; an unreadable status does not block, and the root verb re-checks `is-active`. Effect is incomplete: C3. |
| A3 | Root verbs `upnp-status`, `upnp-ctl clear` | O2 holds: `Geteuid() != 0` refused; `upnp-ctl` accepts only `clear`; arguments come from engine constants, not from the request (`socket_linux.go:319-321`). |
| A4 | Start, restart, stop of `andaru-upnp.service` by realize | Holds: constant unit, `ConditionPathExists` ties it to the generation's file, `ExecStopPost` destroys the table so a stopped service leaves no translation rule. Live flows remain: C3. |
| A5 | Creating a mapping (LAN client) | Restricted by the ACL and secure mode only; not by the rule list (C4), not per segment (C7), not by count (C2). |

## 3. Outside my lens

- `Restart=always` with `StartLimitIntervalSec=0` retries a daemon that can never start every 5 s forever, each
  time reloading the nft table; only the journal shows it.
- Two `publicIPv4` copies (`config/upnp.go:155`, `render/upnp.go:273`) can drift apart.

## 4. Not checked

- miniupnpd 2.3.10 source and Fedora's build options: line buffer size, mapping limits, conntrack handling,
  STUN test, `iif` index matching, whether a config parse error is fatal. C2, C3, C6, C8, C10, C11 rest on memory.
- Whether miniupnpd's rules in an `inet` table carry an IPv4 family match. If not, the protocol-byte match at
  network-header offset 9 lands inside an IPv6 source address; I believe the kernel then skips the IPv4 NAT
  expression, but did not verify.
- PCP PEER and `postrouting_upnp` against Andaru's masquerade order, and whether PCP PEER consults the ACL
  (the PR also lists the first as unchecked).
- Add-on containers (host network or published ports, netavark DNAT) against mappings and against the mark.
- Whether nft's own userdata TLV parser misreads a raw miniupnpd description.
- `web/src/upnpEdit.ts`, `web/src/api.ts`, `openapi.json`, the tests and the man pages beyond the sinks named
  above.
- Nothing was executed; no reproduction exists for any candidate.
