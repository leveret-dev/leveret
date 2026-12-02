# andaru#267 — security lens (discovery)

Nothing was run. All verdicts come from reading `git diff base pr` and the surrounding code. miniupnpd and kernel behaviour are from memory, not from source in the checkout; rows that depend on it say so.

## 1. Candidates

| # | Impact | Reach | Sure | Where | What is wrong |
|---|---|---|---|---|---|
| S1 | Medium | hostile | likely | `internal/engine/upnp_api.go:104` (`readFileNoFollow(path, 4<<20)`), `cmd/andaru/wgstatus.go:34` (`runBounded`), `internal/generation/upnp.go:82-92` | Mapping count per LAN client is unbounded, and the status path breaks above about 4 MiB of JSON. |
| S2 | Medium | supported | sure (code) / suspicion (intent) | `internal/render/nft.go:286-287`, `internal/render/upnp.go:82` | The UPnP forward accept sits before every user forward rule and names no source. |
| S3 | Low | hostile | sure | `internal/generation/upnp.go:204-222` | Client-supplied descriptions keep Unicode format characters; literal `\xNN` text is re-decoded. |
| S4 | Low | hostile | likely | `packaging/systemd/andaru-upnp.service` | miniupnpd runs as root with no sandboxing while parsing LAN and STUN input. |
| S5 | Low | hostile | suspicion | `internal/render/upnp.go:122` (`secure_mode`), `web/src/screens/UpnpScreen.tsx:261` | "A client may map ports only to its own address" does not hold for NAT-PMP/PCP against a spoofed UDP source. |
| S6 | Low | supported | suspicion | `internal/render/upnp.go:105-150` (no lifetime or cleanup options) | Mappings without a lease never expire, so a later holder of the address inherits the open port. |
| S7 | Low | latent | sure (code) | `internal/generation/upnp.go:189` | `strings.Fields(rest + " ")[0]` panics on a header line with nothing after the chain name. |
| S8 | Low | supported | suspicion | `internal/generation/upnp.go:82-91` | The two `nft` listings are not atomic; descriptions are joined by rule handle. |
| S9 | Low | hostile (admin) | suspicion | `internal/render/upnp.go:160-162`, `internal/config/schema.json` (`description` maxLength 256) | A 256-code-point description can be 1024 bytes, longer than miniupnpd's config line buffer. |
| S10 | Low | supported | likely | `internal/engine/upnp_api.go:34-45, 59, 87-112` | Each status GET starts a root `andaru realize` plus `systemctl` and two full `nft` dumps, with no coalescing or cache. |
| S11 | Medium | supported | likely (already rejected in the PR body) | `internal/audit/model.go:21`, `internal/audit/store_linux.go:524` | Audit layout v4 is refused by an older image after `update-rollback`. |
| S12 | Low | supported | suspicion | `internal/generation/realize.go:459-464`, `internal/generation/upnp.go:38-44` | miniupnpd is settled last and asynchronously, so old mappings can outlive a tightening apply. |
| S13 | Low | hostile | suspicion | `internal/render/upnp.go:139`, `internal/config/upnp.go:89, 131-136` | STUN is plain UDP to an unrestricted host, and the private-uplink check is skipped once STUN is set. |

### Scenarios and reasoning

**S1.** Party: a LAN client the ACL allows (default UI rule: its /24, ports 1024-65535). It controls how many mappings exist (up to about 64,500 ports × 2 protocols) and each description.
- Each mapping serialises to roughly 130 bytes plus its description. `readFileNoFollow` truncates at 4 MiB, `json.Unmarshal` then fails, and `GET /api/v1/status/upnp` answers 503.
- Gain: the admin can no longer see who mapped what. Clear still works, because a status error does not block it.
- `runBounded` uses `exec.Cmd.Output()` with no size cap, so the root helper buffers both `nft -j` and `nft --debug=netlink` dumps in full on every poll.
- Every new WAN connection to the firewall walks `prerouting_upnp` linearly, so the same client raises the cost of any WAN flood.
- Nothing in the rendered config limits mappings per client.
- Settles it: create about 30,000 mappings in the container setup and call the status verb.

**S2.** Party: any WAN host. Order in the forward chain is: established, invalid, IPsec marks, `boundForward`, `upnpForward`, then user rules.
- A user rule such as "drop from blocklist alias, zone WAN, to any" never sees a connection to a UPnP-mapped port.
- Static auto forwards behave the same way, but they carry their own `from` sources; a UPnP mapping has none.
- Gain: blocked sources reach LAN hosts on mapped ports. The PR body does not state this, and the UI gives no hint.
- Settles it: a namespace test with a drop rule from the WAN source plus a mapping.

**S3.** Party: a LAN client, through `NewPortMappingDescription`.
- `unescapeUserdata` replaces only `unicode.IsControl` runes (Cc). Bidi overrides and zero-width characters (Cf) pass through to the UI table (`UpnpScreen.tsx:458`) and the JSON API.
- Admin-entered descriptions are refused for the same characters (`invalidText(…, true)` in `config/upnp.go`), so the project treats them as unsafe.
- libnftnl prints a backslash as itself, so a literal `\x41` typed by the client is decoded to `A`. The displayed text then differs from what was sent.
- React renders text nodes, so this is spoofing in the admin's view, not script injection.

**S4.** `andaru-engine`, `andaru-outbound` and `andaru-web` units carry `ProtectSystem`/`NoNewPrivileges`/capability limits; `andaru-upnp.service` has none.
- miniupnpd parses SSDP, SOAP over HTTP, NAT-PMP and PCP from every listen segment, and STUN replies from the WAN.
- It needs `CAP_NET_ADMIN` and little else. A parser bug gives full root on the firewall.

**S5.** NAT-PMP and PCP are UDP and identify the client by source address. A host on a listen segment sends a request with a neighbour's source address.
- miniupnpd creates the mapping to the neighbour; the forward accept admits it.
- Gain: the attacker exposes a neighbour's port (any internal port the ACL allows) to the WAN.
- I found no source-address validation on the listen-interface input rules in this diff.
- Settles it: check for `rp_filter` or an nft `fib saddr` check on the listen interfaces, then send a spoofed NAT-PMP request in the namespace lab.

**S6.** IGD v1 clients commonly ask for lease 0. The rendered config sets no `clean_ruleset_interval`, `min_lifetime` or `max_lifetime`, and miniupnpd restarts only when the file changes.
- A mapping can live for weeks. When DHCP gives the address to another host, that host is reachable on the old port.
- Settles it: miniupnpd 2.3.10 defaults for these options.

**S7.** `strings.Fields(" ")` is empty, so index 0 panics. The header comes from `nft`, and libnftnl escapes newlines in user data, so a client cannot forge the line today.
- A panic kills only the `realize upnp-status` process, which the engine reports as 503.

**S8.** Handles restart low when the table is recreated. If miniupnpd restarts between the two `nft` calls (apply, clear, crash with `Restart=always`), a description from the new table can be attached to a mapping from the old listing.
- Outcome: one poll shows a mapping with another client's description.

**S9.** Party: an account with `configuration.write`. The schema counts code points; four-byte characters give 1024 bytes plus `# `.
- If miniupnpd reads lines with a 1024-byte `fgets` buffer, the last bytes of the comment are parsed as a separate option line.
- The tail is at most 3 bytes, so I expect a parse error at worst, possibly a refused config. Admin-authored descriptions are otherwise inert.
- Settles it: the buffer size and the over-long-line handling in miniupnpd 2.3.10 `options.c`.

**S10.** Party: any account or token with `status.read`. Each request can hold a root process for up to `upnpWait` (40 s); `clearMappings` also runs a full status read first.
- The sibling `wg-status`, `ipsec-status` and `openvpn-status` endpoints share the pattern, but their output is bounded by configuration. Here a LAN client sets the size (S1).

**S11.** `openDatabase` accepts only `version < LayoutVersion` for migration; a v4 database on a v3 engine hits "audit database application or layout mismatch".
- Audited actions fail closed ("an action audit storage cannot record does not happen"), so after an image rollback, audited administration may be refused.
- The PR body rejects this as the same pattern as the v3 bump. Reported for completeness; reach depends on how often images are rolled back.

**S12.** `settle` returns early when `r.ipsec` fails, so `r.upnp` never runs for that apply. Restart is `--no-block`.
- If Andaru's new table is already loaded at that point, the old miniupnpd keeps mappings that the new ACL or deny list would refuse.
- The forward accept still limits delivery to the new listen set, which bounds the effect.
- Settles it: where the nft load sits relative to `settle`, and what a failed `settle` rolls back.

**S13.** Party: someone on the path to the STUN server, or the server itself. They choose the external address miniupnpd reports to clients.
- With `stun` set, validation no longer refuses a private uplink, so the service trusts the answer entirely.
- `stun.host` may be loopback, a LAN host or any name; the firewall then sends UDP there as root.

## 2. Inventory

### Entry points

| Row | Data | Controlled by | Verdict |
|---|---|---|---|
| E1 | `upnp` singleton via `PUT /api/v1/config/upnp`, change batches, backup restore | account with `configuration.write` | Schema is closed (`additionalProperties: false`), bounded (16 segments, 64 ACL rows). Go validation covers what the schema leaves open. See I1. |
| E2 | Mapping requests to miniupnpd (SSDP, SOAP, NAT-PMP, PCP) | LAN clients on listen segments | Input rules name the listen interfaces only. Count is unbounded: S1. Source address unverified: S5. |
| E3 | Mapping description in rule user data | LAN client | Escaped by libnftnl, re-decoded by Andaru: S3. |
| E4 | `nft -j` and `nft --debug=netlink` output | kernel state written by miniupnpd, so indirectly E2 | Unbounded size: S1. Parser assumptions: I4. |
| E5 | `systemctl is-active` exit status | systemd | Any error reads as "stopped". Status then shows no mappings, and clear answers 409. Fails towards hiding, not towards acting. Rejected in the PR body; the effect is only cosmetic. |
| E6 | Status file path passed to `realize upnp-status` | engine (unprivileged) to root helper | Reuses `writeStatusFile`: absolute, clean, directly in state dir, name regex, `Lstat` regular, ancestor check, temp file plus rename. Holds; the new regex `^upnp-status-[A-Za-z0-9._-]+\.json$` admits no separator. |
| E7 | `realize upnp-ctl <arg>` | engine | Only the literal `clear` is accepted. Holds. |
| E8 | STUN replies | STUN server or path | S13. |
| E9 | Packets from the uplink | WAN hosts | See A1-A3. |
| E10 | `/usr/share/andaru/upnp.nft`, `/run/andaru-upnp/` | image, root | Image file is read-only. Directory is `0755 root root`, config `0644`; it holds no secret. Pid file lives in a root-only-writable directory. Holds. |
| E11 | DHCP host names shown beside mappings | LAN clients | Pre-existing data; rendered as a React text node. Not examined further. |

### Interpreting points

| Row | Interpreter | Verdict against obligations 1, 6, 7 |
|---|---|---|
| I1 | `miniupnpd.conf` lines (`render/upnp.go`) | `ext_ifname`, `listening_ip`: kernel interface names from link facts, not free text. `ext_ip`: `netip.ParseAddr` plus `publicIPv4`, so digits and dots only. `ext_stun_host`: lower-cased, then `searchDomain` regex or IPv4; `ToLower` is applied the same way in validation and canonicalisation. `ext_stun_port`, bitrates: integers. ACL `action`: schema enum. `address`: `ParsePrefix`, IPv4, masked. `ports`: `portSpan` round-trips through `Itoa`, so no spaces or signs. `description`: after `# `, control and format characters refused, so no newline; length is S9. Holds apart from S9. |
| I2 | nftables text in Andaru's table (`upnpFilter`) | Interface names are `%q`-quoted or built by `quoted()`; mark and port are constants. Holds. |
| I3 | `systemctl` and `nft` argv | Fixed strings, no shell. Holds. |
| I4 | `ParseUPnPMappings` / `upnpDescriptions` / `unescapeUserdata` | Assumes: output fits memory (S1); header always has a handle (S7); handles are stable between two calls (S8); `right` is an integer (a set or range is skipped, fine); a rule without protocol, port or address is skipped (fine); `\xNN` only ever means an escaped byte (S3). `i+3 < len(s)` guards the slice. Invalid UTF-8 and Cc are replaced. |
| I5 | Engine reading the status file | `O_NOFOLLOW`, 4 MiB cap, file created by the engine with `CreateTemp`. Over the cap it errors, so it denies: S1. |
| I6 | Web UI rendering of `description`, addresses, host names | Text nodes only; no `dangerouslySetInnerHTML`, no URL built from the data. Holds apart from S3. |
| I7 | `upnpTaken` deny list | Covers static IPv4 forwards on the uplink zone, accept rules from the uplink zone or any zone to the firewall (aliases, groups, literals), WireGuard, OpenVPN servers, NAT-T. Every `dport` accept I found in the renderer on an uplink at 1024 or above is covered. Ports below 1024 cannot be mapped (`allow 1024-65535`). `From.Not`/`To.Not` over-deny. Holds as far as examined; add-on (netavark) published ports are unexamined, as the PR body says. |

### Restricted actions

| Row | Action | Verdict against obligation 2 |
|---|---|---|
| A1 | Admit a WAN connection to a LAN host | Needs: arrival on the external interface, the packet mark, `ct status dnat`, exit on a listen interface. The mark is set last in Andaru's NAT chain, and every earlier translation is a terminal `dnat`/`redirect`/`accept`, so Andaru's own forwards never carry it. `fib daddr . iif type local` and the IPsec in-mark guard keep routed and policy traffic out. Bits `0x10000000`, `0x20000000`, `0x40000000` do not overlap; I found no fwmark routing rule in the engine. Holds, with S2 as the open point. |
| A2 | Create a mapping | Decided by miniupnpd from the rendered ACL; final line is `deny 0-65535 0.0.0.0/0 0-65535`. ACL addresses are not tied to listen subnets, but the forward accept is. With secure mode off, a client may map to another listen-segment host; that is the documented option. Spoofing: S5. |
| A3 | Take a port the firewall or a static forward uses | Andaru's chain runs first at `dstnat`; miniupnpd is at `dstnat + 1` and is skipped once a translation exists. Deny lines cover firewall listeners (I7). Holds as far as examined. |
| A4 | `GET /api/v1/status/upnp` | `status.read`, checked by `authorizeRequest` before dispatch; an unknown route is 404 for non-root. Exposes LAN addresses and client descriptions, the same class as leases. Holds. |
| A5 | `POST /api/v1/upnp/mappings/clear` | `configuration.apply`; audit intent is written before the restart, and an audit failure stops the action. The 409 path (not running) is not audited, which is harmless. Holds. |
| A6 | `GET/PUT/DELETE /api/v1/config/upnp` | `configuration.read` / `configuration.write`, version-checked like `dns`. Holds. |
| A7 | `realize upnp-status`, `upnp-ctl` | Root check in both verbs; arguments validated before use; both refused during a factory reset. Holds. |
| A8 | Start, restart, stop miniupnpd | Only `andaru realize`; the unit has no `[Install]` section and Fedora's `miniupnpd.service` is disabled by preset and in the image. Ordering and failure: S12. |

### Obligation 3 (nothing private leaves)

No secret enters `miniupnpd.conf`; the UUID is a hash of the segment ID. The status file is created `0600` by `CreateTemp` in the engine's state directory and removed after the read. Holds.

### Obligation 7 (failure denies)

- miniupnpd crash or failed start: `ExecStopPost` destroys the table, so mappings vanish. Denies.
- `nft destroy` failing on stop: rules stay, but a disabled service renders no mark and no forward accept. Denies unless a user rule forwards WAN to LAN.
- Status read failing: 503; clear still allowed. Acceptable.
- Missing `miniupnpd` binary: `TOOL_MISSING` error finding. Denies.
- No management segment: `MANAGEMENT_REQUIRED` and `upnpInterfaces` returns not-ok. Denies.

## 3. Outside my lens

- The admission mark is a packet mark set in the NAT chain, which only the first packet of a connection traverses. A second original-direction packet before any reply (SYN retransmit, UDP burst) is still `ct state new`, carries no mark and is dropped. Static forwards use the connection mark instead.
- miniupnpd matches the uplink by interface index (from memory). A PPPoE reconnect gives a new index, so existing mappings may go dead until a restart.
- PCP PEER and the port-preserving SNAT rules in `postrouting_upnp` run after Andaru's masquerade and likely never apply.
- A protocol-less accept rule to the firewall (for example ICMP only, no ports) denies every port and raises `UPNP_NO_PORTS`.
- `ReadUPnPStatus` runs three commands of up to 30 s each under a 40 s engine timeout.

## 4. Not checked

- miniupnpd 2.3.10 source: line buffer size, default lifetimes, whether DNAT rules match the input interface, PCP third-party default, what STUN probing does to the ruleset.
- Add-on (netavark) DNAT and published ports against mappings (the PR body also leaves this open).
- Factory reset: I found no reference to `andaru-upnp.service` outside `internal/generation/upnp.go`; whether a reset without reboot stops miniupnpd is unexamined.
- Where the nft load sits relative to `settle`, and rollback after a failed `settle`.
- `internal/engine/openapi.json` (399 lines), `web/src/upnpEdit.ts` beyond the default rule, `andaru ctl` output of mapping text to a terminal, man pages, the design document.
- CSRF and session handling for the POST (pre-existing middleware, not in the diff).
- Source-address validation (`rp_filter`, `fib saddr`) on listen interfaces.
