# andaru#267, lens: external-contracts (discovery)

Nothing was run. miniupnpd, nftables/libnftnl and systemd contracts are recalled from their sources and manuals
(no network, per the blind rules), so every claim about miniupnpd internals needs a check against the 2.3.10 source.

## 1. Candidates

| # | Impact | Reach | Sure | Location | What is wrong |
| --- | --- | --- | --- | --- | --- |
| C1 | Medium | supported (STUN set) | likely | `internal/render/upnp.go:140-141`, `internal/render/upnp.go:76-80`, `packaging/miniupnpd/upnp.nft:9-10` | STUN mode probably always ends with port forwarding disabled |
| C2 | Medium | supported (PPPoE uplink; any uplink whose interface is recreated) | likely | `internal/generation/upnp.go:32`, `internal/render/upnp.go:112`, fixture `internal/generation/upnp_test.go:101` | miniupnpd's rules match `meta iif` (interface index); a new index leaves every mapping dead but still listed |
| C3 | Medium | supported (edit a listen segment's address) | likely | `internal/render/upnp.go:114-116`, `internal/generation/upnp.go:32` | `listening_ip=<ifname>` is resolved once at start; an address change does not change the file, so no restart |
| C4 | Medium | supported (listen segment with two static IPv4 networks) | likely | `internal/render/upnp.go:115`, `internal/config/upnp.go:104-107,133` | miniupnpd serves only the interface's first address; validation counts all of them |
| C5 | Low | latent | likely | `internal/config/upnp.go:155-165`, `internal/render/upnp.go:273-283` | `publicIPv4` is narrower than miniupnpd's reserved list |
| C6 | Low | latent (description of 4-byte characters) | suspicion | `internal/render/upnp.go:163-165`, schema `maxLength: 256` | a comment line can exceed miniupnpd's line buffer |
| C7 | Low | hostile (LAN client) | sure | `internal/generation/upnp.go:204-215` | `\xNN` decoding is ambiguous: libnftnl does not escape a literal backslash |
| C8 | Low | latent (nft/libnftnl upgrade in the image) | sure | `internal/generation/upnp.go:87,158,183-199` | status depends on two unpromised output formats and fails silently |
| C9 | Low | hostile (LAN client) | suspicion | `internal/generation/upnp.go:82-91` | nft reads rule user data as TLV; miniupnpd stores raw text there |
| C10 | Low | supported | likely | `internal/generation/upnp.go:229`, `cmd/andaru/wgstatus.go:35` | blocking `systemctl restart` on a `Type=forking` unit under a 30 s bound |
| C11 | Low | latent | suspicion | `packaging/systemd/andaru-upnp.service:18` | `nft destroy` needs nftables 1.0.8 and kernel 6.3 |
| C12 | Nit | default | sure | `internal/render/upnp_integration_linux_test.go:36-39` | comment says the rule matches the protocol byte raw; the rule uses `meta l4proto` |

### C1. STUN mode likely disables port forwarding

- **Scenario:** uplink behind a full-cone upstream NAT, `stun` set (the case the PR offers STUN for). Or a public static uplink with `stun` set: validation allows it and `upnp.go:137` then prefers STUN over `ext_ip`.
- **Reasoning:** with `ext_perform_stun=yes`, miniupnpd does more than learn the address. `perform_stun()` (upnpstun.c) opens four local UDP ports, calls `add_filter_rule2()` for each, and sends binding requests that ask the server to answer from a changed address and port. If those answers do not arrive, or the mapped port differs, it sets `restrictive_nat` and logs "Port forwarding is now disabled".
- miniupnpd's filter rules land in `table inet miniupnpd` chain `forward`, which has no hook (`upnp.nft:9`). Andaru's `input` chain is `policy drop` and admits from the uplink only established traffic. Answers from a changed address or port are new connections to the firewall, so they are dropped.
- Outcome: miniupnpd runs, status shows it active, every mapping request is refused. If STUN gets no answer at all at startup, miniupnpd exits ("Performing STUN failed. EXITING") and the unit loops every 5 s.
- The PR's verification lists no STUN run.
- **Settles it:** read `perform_stun()` and `update_ext_ip_addr_from_stun()` in 2.3.10; run miniupnpd with STUN behind Andaru's table against a server that supports CHANGE-REQUEST.

### C2. Mappings bound to an interface index

- **Scenario:** PPPoE uplink (supported by `ipv4Uplink`, `config/upnp.go:44`). Clients hold mappings. The PPP session drops and pppd brings the interface up again with a new index. Also: networkd recreates a VLAN or bridge uplink on an apply that leaves `miniupnpd.conf` unchanged.
- **Reasoning:** the recorded fixture shows what miniupnpd writes: `{"meta": {"key": "iif"}}, "right": "wan0"`. `iif` is the kernel index, resolved when the rule was added. `miniupnpd.conf` names only `ext_ifname`, so its digest is unchanged and `upnp()` returns without a restart (`generation/upnp.go:32-36`). No PPP hook restarts the unit.
- Outcome: the old rules never match again. miniupnpd still holds the mappings, so status lists them, and a client that renews the same mapping probably gets success without a new rule. Mappings stay dead until they expire or someone clears them.
- **Settles it:** PPPoE lab: map a port, bounce the session, compare `ip -o link` index with `nft list chain inet miniupnpd prerouting_upnp`.

### C3. Listen address read once

- **Scenario:** UPnP runs on LAN `192.168.1.1/24`. The admin changes the segment to `192.168.2.1/24` and applies.
- **Reasoning:** miniupnpd resolves `listening_ip=<ifname>` to address and mask in `parselanaddr()` at startup. It uses them to accept senders ("not from a LAN"), to join the SSDP group, and to bind the NAT-PMP/PCP sockets. Its interface watcher only follows the external interface.
- The rendered file holds the interface name, not the address. `sources` lists `/segments`, but the restart test is the file digest alone.
- Outcome: UPnP and NAT-PMP stop answering the renumbered LAN until some other change or a crash restarts miniupnpd. The PR states "A changed file restarts miniupnpd" as the mechanism; this change needs a restart and leaves the file unchanged.

### C4. Only the first address of a listen interface

- **Scenario:** listen segment with `10.0.0.1/24` and `10.0.1.1/24`; ACL `allow 10.0.1.0/24`.
- **Reasoning:** `listening_ip=<ifname>` takes one address, the first `getifaddrs()` returns. `validateUPnP` adds every own address to `listen`, so "an allow rule covers a listen subnet" passes. Clients in the other network are not "from a LAN" for miniupnpd.
- The render already handles the same contract on the external side (`upnp.go:138`: "miniupnpd takes the interface's first address"). The listen side was not given the same treatment. miniupnpd accepts `listening_ip=<address>/<mask>` lines, one per network.

### C5. Reserved ranges

- miniupnpd's `addr_is_reserved()` also lists `192.31.196.0/24`, `192.52.193.0/24`, `192.88.99.0/24` and `192.175.48.0/24`. Both Go copies omit them.
- **Scenario:** `externalAddress` or a static uplink address in one of those ranges passes validation, then miniupnpd disables port forwarding. This is the outcome validation exists to refuse.

### C6. Long comment line

- Schema allows 256 code points for an ACL description, which can be 1024 bytes; the rendered line adds `# `. miniupnpd reads its file with `fgets` into a fixed buffer (1024 bytes, as recalled from options.c).
- **Scenario:** the tail of an overlong comment is read as a new line: a parse error in the journal, or a directive if the tail looks like one (the admin already controls the ACL, so no privilege is gained).
- **Settles it:** buffer size in `readoptionsfile()`.

### C7. Ambiguous unescape

- libnftnl prints a printable byte as itself and others as `\xNN`. A backslash is printable. A client description holding the six characters `\xe2\x80\xae` is shown as the decoded bytes: a client can produce any byte sequence in the UI text.
- The result is still valid UTF-8 without `unicode.IsControl` runes, but format characters (category Cf, such as U+202E) pass. The config side refuses "control or format characters" for admin text; this path lets a LAN client put them on the admin's screen.

### C8. Unpromised formats

- Descriptions come from `nft --debug=netlink`, a debugging dump with no format guarantee. The protocol comes from the raw form `@nh,72,8`, which nft prints only because it cannot infer the network protocol in an `inet` table.
- If either changes, rules are skipped (`upnp.go:169`) or descriptions vanish, with no error: the UI shows "no mappings" while mappings exist. The image tracks Fedora, so nft moves with rebuilds. Tests pin a recording from nft 1.1.6 only.

### C9. User data as TLV

- nft parses rule user data as type-length-value attributes when it lists a rule. miniupnpd stores a bare string. A description whose first bytes form a plausible attribute could make `nft -j list` print a comment or report an error, which would fail the whole status read.
- A NUL byte cannot appear in the string, so type 0 (comment) cannot be forged; that limits this.
- **Settles it:** `parse_rule_udata_cb` in nft's `netlink_delinearize.c`, and a mapping with description bytes `01 03 41 41 41`.

### C10. Clear waits on the start

- `systemctl restart` without `--no-block` waits for the PID file of a forking service. With STUN, startup includes the STUN exchanges; at boot the start job also waits behind `After=andaru-network-boot.service`.
- `runBounded` stops at 30 s. The engine then answers 502 and audits a failure, although the stop half already destroyed the table and the queued start still completes.

### C11. `nft destroy`

- `destroy` exists from nftables 1.0.8 and kernel 6.3. On an older base the `ExecStopPost` fails and mappings outlive a stopped service. The current Fedora base is newer; nothing in the unit or the tests pins it.

## 2. Inventory

Supported platforms, from the project: the Andaru image (Fedora CoreOS base, Fedora's nftables, miniupnpd 2.3.10, systemd), Go 1.27.4 (`go.mod`), Node >= 20.19 for the web build; CI root tests run in the image's package set.

Obligations: 1 contract matched, 2 nothing unpromised, 3 emitted format conforms, 4 platforms, 5 versions, 6 install/upgrade/first run.

| Row | External thing | Verdict |
| --- | --- | --- |
| miniupnpd.conf keys (`ext_ifname`, `listening_ip`, `enable_upnp`, `enable_natpmp`, `http_port`, `secure_mode`, `ipv6_disable`, `system_uptime`, `uuid`, `bitrate_*`, `ext_ip`, `ext_*stun*`, `upnp_*` chain names) | miniupnpd 2.3.10 | 1: names exist as recalled (`enable_natpmp` is the old alias of `enable_pcp_pmp`); `uuid` is 8-4-4-4-12 hex from `%x` on byte slices, which zero-pads. Bitrates are bits per second: kbps × 1000 holds. Fails: C1 (STUN), C3/C4 (`listening_ip`). 5: only 2.3.10 was tried; unknown keys only warn |
| Permission lines | miniupnpd | 1, 3: `allow\|deny ext-range ip/mask int-range`, first match wins; denies for taken ports come first; single port accepted. 2: C6 |
| Reserved-address rule | miniupnpd | 2: C5 |
| miniupnpd rule shape (`meta iif`, raw protocol byte, `th dport`, counter, dnat, description in user data) | miniupnpd nft backend | 2: C2 (index), C8 (shape). Counter and description are present in the recording |
| `upnp.nft` | nftables | 1: `table x {}` + `delete` + define is the atomic recreate idiom; `priority dstnat + 1` and `srcnat + 1` are valid; `fib daddr . iif type local` is valid in prerouting; a `jump` from a nat base chain to a regular chain permits dnat there. Holds |
| Order of two nat chains on one hook | kernel nf_nat | 1: hooks run by priority and stop at the first that sets a translation, so Andaru's chain at `dstnat` wins over `dstnat + 1`. Holds |
| `meta mark set meta mark \| 0x40000000` in a nat chain, tested in forward | kernel | 1: a nat chain sees only the first packet of a connection and the packet mark lives on that packet only; the forward rule needs just that packet, later ones match `ct state established`. Holds. Bit is free: other packet marks are `0x10000000` and `0x20000000`; `acmeMark` is a conntrack mark. No fwmark routing rule is rendered |
| `ct status dnat`, `fib` in Andaru's chain | nftables | Holds |
| `nft -j list chain` | nftables JSON | 1: parsed fields match the recording. 2, 5: C8, C9 |
| `nft --debug=netlink` | libnftnl dump | 2, 5: C7, C8 |
| `nft destroy table` | nftables | 5: C11. `destroy` on a missing table succeeds, so it is safe after a failed start |
| `andaru-upnp.service` | systemd | 1: `StartLimitIntervalSec=0` is in `[Unit]`; `Type=forking` + `PIDFile` matches `miniupnpd -P`; systemd removes the PID file after stop, so miniupnpd's "already running" check cannot trip on a stale file. A failed condition is not a failure, so a removed file ends the retry loop. Holds |
| `systemctl start/restart --no-block`, `stop`, `is-active --quiet` | systemd | 1: `--no-block` avoids waiting on `After=andaru-network-boot.service` from inside boot. A unit in auto-restart reads as not active, so each apply queues another restart: harmless. Blocking restart: C10 |
| Image: `dnf install miniupnpd`, preset and `systemctl disable miniupnpd.service`, `COPY upnp.nft`, glob copy of `andaru-*.service`, tmpfiles `d /run/andaru-upnp` | Fedora, bootc | 6: unit, table file and tmpfiles entry all reach the image; `/run/andaru-upnp` exists at boot before realize places the file. Upgrade needs a reboot, which runs tmpfiles. Holds. Not examined: Fedora's build flags (HTTPS, IGDv2, port-in-use check), SELinux domain of miniupnpd |
| Input ports 1900/udp, 2869/tcp, 5351/udp | SSDP, UPnP HTTP, NAT-PMP/PCP | 3: correct ports. No uplink-side input for STUN: C1 |
| SQLite: `upnp_changes` via `CREATE TABLE IF NOT EXISTS`; audit layout 4 migration `version >= 1 && version < LayoutVersion` | SQLite | 6: additive on an existing database; audit migration covers v3. Older image refuses v4 (already recorded on the PR) |
| Go: `strings.SplitSeq`, `omitzero`, `t.Context()`, `netip` | Go 1.27.4 | 5: all need 1.24, `go.mod` says 1.27.4. Holds |
| CI: `ci.yml` installs `upnp.nft`; `root-tests.sh` passes `ANDARU_TEST_UPNP_NFT` | sh, GitHub Actions | 1: POSIX; the file is installed beside the test binaries. Holds |
| Integration test's hand-written nft rules | nftables | 1: valid. C12; the test never runs miniupnpd, so C1 to C4 are outside what it can catch |
| JSON Schema additions (lengths, ranges, no patterns) | schema library | Holds; `maxLength` counts code points (C6) |
| Web: React hooks, Mantine `Checkbox.Group`, fetch wrappers | React, Mantine | Unexamined beyond a search for newer platform APIs (none found) |
| OpenAPI document additions | OpenAPI | Unexamined |
| man pages (roff) | man | Unexamined beyond the diff; escapes follow the neighbouring lines |

## 3. Outside my lens

- `ReadUPnPStatus` treats any `is-active` error as stopped (recorded and rejected on the PR).
- Status makes two nft listings that are not atomic; a mapping added between them gets no description.
- The mark is set on every new uplink connection to the firewall, not only mapped ones; nothing else reads the bit today.
- A crash restart destroys the table and miniupnpd has no lease file, so clients keep believing in mappings that are gone.
- Hairpin (LAN client to external address on a mapped port) is not handled.
- PCP PEER rules against Andaru's masquerade order (the PR lists it as not checked).

## Not checked

- miniupnpd 2.3.10 source itself: every statement about its internals is from memory.
- Fedora's miniupnpd build options and its SELinux context.
- Web code, OpenAPI document and design doc beyond a skim.
- Whether miniupnpd creates or deletes chains by itself at start and stop.
- Nothing was executed.
