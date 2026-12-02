# andaru#263, lens `external-contracts`: discovery report

Pre-walk subagent ran and its list was used. Nothing was executed; all verdicts come from reading the code.
No online lookup was made: every statement about systemd-networkd, wg-quick, the WireGuard kernel module and
client apps rests on memory unless it says otherwise.

## 1. Candidates

### C1. Exported peer file name cannot be used by wg-quick or the WireGuard apps
- Reach: `default`. Confidence: `likely` (code path sure; the clients' name limits are from memory).
- Where: `internal/engine/wireguard_api.go:296` (`Content-Disposition: attachment; filename="<ifname>-<peerId>.conf"`),
  consumed by `web/src/api.ts` `wireguardPeerConfig` (`filenameFromDisposition`) and
  `web/src/screens/WireGuardScreen.tsx:1281` (`triggerDownload(..., generated.filename)`).
- What is wrong: the name is `wg0-wgp_xxxxxxxx-xxxx-4xxx-xxxx-xxxxxxxxxxxx.conf`, a 44-character stem. wg-quick
  takes the interface name from the file name and accepts only `[a-zA-Z0-9_=+.-]{1,15}` before `.conf`
  ("The config file must be a valid interface name, followed by .conf"). The Android app has the same 15-character
  limit and the Windows app a 32-character one.
- Scenario: operator clicks "Download .conf", copies the file to a Linux client, runs `wg-quick up ./wg0-wgp_….conf`,
  or imports the file in the Windows/Android app.
- Consequence: the downloaded file is refused until the user renames it; the UI gives no hint.
- Settle: read `wg-quick` (linux.bash, `parse_options`) and the Windows/Android tunnel-name checks.

### C2. A peer with `0.0.0.0/0` or `::/0` (or any prefix covering its own endpoint) installs a looping route
- Reach: `supported`. Confidence: `likely`.
- Where: `internal/render/wireguard.go:100-123` (`[Route] Destination=<allowedIp>` for every allowed IP when
  `routeAllowedIps` is unset or true; `internal/config/wireguard.go:344-347` makes true the default).
  No validation in `validateWireGuard`, no handling in `WireGuardScreen.tsx`.
- What is wrong: the route goes into the main table with networkd's default metric (0) and without the
  fwmark/policy-rule arrangement wg-quick uses for full-tunnel peers (`FwMark=`, `RouteTable=`, a
  `suppress_prefixlength` rule). The encapsulated packets to the peer's endpoint then route into the tunnel
  itself; the kernel module refuses to send ("avoiding routing loop", `-ELOOP`).
- Scenario: Andaru as a client of a VPN provider or a hub: peer `allowedIps: ["0.0.0.0/0"]` with an endpoint,
  default `routeAllowedIps`. Same with a narrower prefix that contains the endpoint address.
- Consequence: after apply the firewall's own default route points at `wg0` and beats the uplink's; the tunnel
  never handshakes and all traffic of the box and its LANs is blackholed. Whether the confirm/rollback timer
  catches it depends on whether the operator's management path survives; the `unmet()` check
  (`internal/generation/realize.go:603`) does not look at default routes of this kind.
- Settle: apply such a peer in a namespace lab and read `ip route` and `wg show`.

### C3. `networkctl delete` followed at once by `networkctl reload` can race networkd's own bookkeeping
- Reach: `default` (every apply/rollback that changes a WireGuard device). Confidence: `suspicion`.
- Where: `internal/generation/realize.go:391-400` (`settle`).
- What is wrong: `networkctl delete wg0` returns when the kernel acknowledged the deletion. networkd forgets the
  netdev only when it processes the RTM_DELLINK notification on its own netlink socket. `networkctl reload`
  arrives over a different channel. The code assumes networkd handles the deletion first; nothing in
  networkctl's documented contract promises that order. If reload is handled first, networkd still holds a
  netdev object named `wg0`, skips the `.netdev` as already existing, then drops the device when the
  notification arrives.
- Scenario: peer added or key rotated on a busy box; reload wins the race.
- Consequence: `wg0` stays absent after the apply. `unmet()` then reports `50-andaru-wg0.network is not bound to
  any interface`, the apply fails and rolls back, and the rollback path runs the same delete-then-reload on
  the same device. Operator sees intermittent failed applies of WireGuard changes.
- Settle: read networkd's manager event priorities for rtnl versus bus/varlink in the image's systemd version;
  loop delete+reload a few hundred times in a namespace.

### C4. Any change to one peer deletes the whole interface; the stated reason may not hold on the image's systemd
- Reach: `default`. Confidence: `sure` for the behaviour, `suspicion` for the premise.
- Where: `internal/generation/realize.go:326-388` (`changedWireGuard`), `:392-397`.
- What is wrong: the comment says `networkctl reload` never updates an existing WireGuard netdev. That was the
  documented behaviour of older systemd ("even if an existing .netdev is modified or removed, networkd does not
  update or remove the netdev"). Newer systemd (from memory: 258 on) reloads modified `.netdev` files and
  reconfigures the existing device. The image pins systemd to the Fedora CoreOS base's version
  (`image/Containerfile`, comment "since Fedora 45"), which is newer than the systemd 257 the specs were proven on.
  So the code relies on behaviour of one version, and pays for it on every version.
- Scenario: operator adds, removes, renames nothing but disables one road-warrior peer on `wg0` with 50 peers.
- Consequence: `wg0` is destroyed and recreated: every peer's session and roaming endpoint is lost, transfer
  counters reset to zero, addresses and routes of `wg0` vanish for the interval, and peers without
  `PersistentKeepalive` behind NAT stay unreachable from the firewall side until they send again. On a systemd
  that already updates in place, the delete adds the outage and the C3 race for no gain, except for key-file-only
  changes (`.key`/`.psk` changed, `.netdev` text unchanged), which reload alone would likely still miss.
- Settle: `networkctl reload` after editing a `[WireGuardPeer]` on the image's systemd; read its `netdev_reload`.

### C5. Exported `[Interface] Address` is the server-side AllowedIPs list, masked
- Reach: `supported`. Confidence: `sure` on the code, `likely` on the effect. Partly outside lens (design).
- Where: `internal/engine/wireguard_api.go:245-247` (`Address = strings.Join(peer.AllowedIPs, ", ")`);
  `internal/config/wireguard.go:348-351` masks every stored allowed IP.
- What is wrong: wg-quick's `Address` is the address the client assigns to its interface. AllowedIPs is the set of
  prefixes the server routes to the peer. They coincide only for a `/32` or `/128` road warrior.
- Scenario: site-to-site peer `allowedIps: ["10.200.0.2/32", "192.168.50.0/24"]`, or `["0.0.0.0/0"]`, or a
  road warrior entered as `10.200.0.2/24` (stored as `10.200.0.0/24`).
- Consequence: the client config tells wg-quick to assign `192.168.50.0/24` (the remote site's own LAN network
  address), `0.0.0.0/0`, or the tunnel's network address `10.200.0.0/24` to the client's interface. The client
  ends up with a wrong or conflicting address; in the third case every such peer gets the same address.
- Also at `:277-290`: the client's `AllowedIPs` is only the interface's own subnets, so an exported client can
  reach the tunnel subnet and nothing behind the firewall. Design, not contract; noted for triage.

### C6. WireGuard `.network` is the only Andaru `.network` without `RequiredForOnline=no`
- Reach: `default`. Confidence: `suspicion`.
- Where: `internal/render/wireguard.go:115` (sections `Match`, `Network`, no `Link`); compare
  `internal/render/networkd.go:346`, `:448`, `internal/render/pppoe.go:153`, which all set it. The PR body lists
  this as skipped on the strength of one spike.
- What is wrong: `systemd-networkd-wait-online` without `--any` waits for every managed link that is required for
  online. A WireGuard link normally reaches `configured` at once, but it does not when its configuration stalls
  (IPv6 address on a device with IPv6 disabled, address conflict, route failing).
- Scenario: boot with a WireGuard interface whose setup fails or is slow.
- Consequence: `network-online.target` is delayed up to the wait-online timeout, and with it every unit ordered
  after it; `pppoe.go:137` also runs `systemd-networkd-wait-online --interface=<parent>` (scoped, so not affected).
- Settle: check which units in the image order after `network-online.target`, and wait-online's rules for a
  link in `failed` state.

### C7. Host-name endpoints depend on resolution that may not exist when networkd creates the device
- Reach: `supported`. Confidence: `suspicion` (memory).
- Where: `internal/render/wireguard.go:93-95` (`Endpoint=<host>:<port>` passed through);
  `internal/config/wireguard.go:181-195` accepts DNS names.
- What is wrong: networkd resolves a peer's host name itself, when it sets up the device, and retries with
  backoff on failure. It never resolves again once it has an address. On the appliance the system resolver is
  Andaru's own Unbound/resolved chain, and the uplink may be down at that moment (PPPoE, DHCP).
- Scenario: site-to-site peer `endpoint: "vpn.example.net:51820"` on a box that boots before its uplink is up, or a
  remote site on a dynamic address.
- Consequence: the peer has no endpoint for as long as networkd's retries take; after the remote address changes,
  the tunnel stays pointed at the old one until the next apply recreates the device. The status API shows the
  peer as applied and offline with no reason.
- Settle: systemd.netdev(5) `Endpoint=` and networkd's `wireguard_resolve_endpoints` for the image's version.

### C8. No finding when the host cannot do WireGuard
- Reach: `latent` (image ships module and tool). Confidence: `likely`.
- Where: `internal/render/wireguard.go:65-130`; compare `internal/render/render.go:52`
  (`KERNEL_SUPPORT_MISSING` for `/dev/ppp`) and the `Facts.NftTool` check in `nft.go`.
- What is wrong: rendering assumes the `wireguard` kernel module loads and `/usr/bin/wg` exists
  (`internal/generation/wgstatus.go:40`, absolute path). Nothing checks either at preview.
- Scenario: a kernel without the module (the docs themselves record a kernel that lacked PPP), or a base image
  that drops `wireguard-tools`.
- Consequence: preview is clean; apply fails late in `unmet()` with "not bound to any interface" and rolls back;
  the status endpoint answers 503 `STATUS_UNAVAILABLE` on every poll with only a journal line as explanation.

### C9. Older image cannot read a configuration that holds `vpn` (image rollback)
- Reach: `supported` (`andaru realize update-rollback` exists). Confidence: `suspicion`. Outside lens in part.
- Where: `internal/config/schema.json` (`declaration.properties.vpn`, new), `internal/config/sqlite.go:76-77`
  (`vpn_wireguard_changes`, created additively).
- What is wrong: the forward upgrade is safe (`CREATE TABLE IF NOT EXISTS`, optional property). The reverse is
  not obviously so: after an OS rollback the previous engine meets a saved head with a `vpn` property and a
  `routes[].target.kind: "wireguard"` its schema does not know.
- Consequence: if the older engine validates the saved head strictly, it cannot load its configuration after a
  rollback taken because the new image misbehaved.
- Settle: how the base tree's `decodeDeclaration` treats unknown top-level properties, and whether the same
  question was already accepted for `routes`.

### C10. Each status request starts a transient systemd unit (outside lens)
- Reach: `default`. Confidence: `likely`.
- Where: `internal/engine/wireguard_api.go:373-395`, `internal/engine/runner_linux.go:69-85`,
  `web/src/screens/WireGuardScreen.tsx:60` (`STATUS_POLL_MS = 15_000`).
- What is wrong: `GET /api/v1/status/vpn/wireguard` runs `systemd-run --wait --collect --unit=andaru-realize-wg-status-<nanos>`
  for one `wg show all dump`. Every open WireGuard screen does that every 15 seconds, and nothing serialises or
  caches concurrent requests.
- Consequence: PID 1 creates and collects a unit per poll per viewer; the journal gains start/finish lines for
  each, pushing real events out of a size-capped journal. A client that can read `vpn.read` can multiply it.

### C11. Key material the kernel treats specially is accepted as ordinary
- Reach: `latent`. Confidence: `likely` (kernel behaviour from memory).
- Where: `internal/config/wireguard.go:279` (peer `publicKey`: any 32 bytes), `:391-394` (pre-shared key: any 32
  bytes), `internal/config/schema.json` `wireguardKey`.
- What is wrong: an all-zero pre-shared key is the kernel's encoding of "no pre-shared key", and `wg show`
  prints `(none)` for it. An all-zero or low-order peer public key is accepted by the kernel but can never
  complete a handshake. Only the interface's private key is checked for all-zero (`:144`).
- Scenario: a secret set to `AAAA…AAA=` as a placeholder.
- Consequence: the UI shows a peer protected by a pre-shared key while the tunnel runs without one; or a peer
  that is applied and silently never connects.

## 2. Inventory and verdicts

Supported platforms, from the project's own files: the appliance image on Fedora CoreOS `stable`, x86_64 and
aarch64 (`image/Containerfile`, `docs/dev/core-api.md:20`), with systemd pinned to the base's version; Debian is
no longer a target (`docs/dev/core-api.md:741`). CI and tests: Ubuntu 24.04 runners (systemd 255). Go 1.27.4
(`go.mod`), Node 20.19.2 for the web build, evergreen browsers for the UI.

Obligations: O1 matches contract, O2 relies only on promises, O3 emitted/accepted format conforms, O4 platforms,
O5 version range, O6 environment at install/upgrade/first run.

| # | External thing and use | Verdict |
|---|---|---|
| 1 | networkd `.netdev`: `[NetDev] Name/Kind=wireguard/MTUBytes`, `[WireGuard] ListenPort/PrivateKeyFile`, `[WireGuardPeer] PublicKey/PresharedKeyFile/AllowedIPs/Endpoint/PersistentKeepalive` (`render/wireguard.go:77-99`) | O1/O3 hold: keys and sections exist under those names; AllowedIPs is comma-separated; IPv6 endpoints are bracketed by `validEndpoint`; keepalive 0 is omitted and the range 1..65535 is networkd's; MTU 1280..1500 by schema, so IPv6 addresses always fit. Key files end with one newline, which networkd's base64 file read tolerates (memory). O2: C7 (host names). O5: no key newer than the systemd the project already targets. |
| 2 | networkd `.network` for the device: `Address=`, `IPv4Forwarding=`/`IPv6Forwarding=`, `[Route] Destination=` (`render/wireguard.go:110-128`) | O1 holds for syntax; forwarding keys are already used by `networkd.go:384` on the same systemd. O2: C2 (routes to 0/0 or covering the endpoint), C6 (no `RequiredForOnline=no`). Routes are sorted, de-duplicated and suppressed when a static route names the same destination, so networkd sees no duplicate `[Route]`. |
| 3 | Key files `0640 root:systemd-network` in `/run/systemd/network` (`render/wireguard.go:134-142`, `generation/store.go:78-116`, `realize.go:176-189`) | O1 holds: this is the ownership systemd.netdev(5) asks for. Ownership is set on the temporary file before the rename (`store.go:179-183`), so no window with the wrong group. Dot-prefixed temporaries are not parsed by networkd. O4 SELinux: files inherit the directory's label like the existing `.network` files; the PR's spike ran on Fedora CoreOS. Not re-verified. |
| 4 | Finding the `systemd-network` GID: group of `/run/systemd/netif`, else `/etc/group`, else `/usr/lib/group` (`realize.go:194-217`) | O2 holds well enough: three sources, and gid 0 is refused. O6: at `realize boot` before tmpfiles created `/run/systemd/netif`, the group files answer; on Fedora CoreOS system groups can live in `/usr/lib/group`, which is read. If all fail the apply fails with a clear message. No candidate. |
| 5 | `networkctl delete <wg>` then `networkctl reload` for changed devices (`realize.go:326-400`), on apply, rollback, activate-restore and teardown | O2 fails: C3 (ordering not promised) and C4 (version-specific premise, whole-device outage). Teardown passes `keep` with no WireGuard file, so the list is empty there and the older "delete devices only in `from`" loop removes them after the reload: holds. |
| 6 | `unmet()` reading `networkctl list --json` for the new `.network` files (`realize.go:603-632`) | O1 holds: a WireGuard link reaches `configured` and carries its static addresses; addresses are canonicalised before rendering so the string compare works. Feeds C3 and C8 (failure surfaces here). |
| 7 | `wg show all dump` format (`generation/wgstatus.go:50-94`) | O1/O3 hold: with `all`, interface lines have 5 tab-separated fields and peer lines 9, in the order the parser expects; `(none)` and `off` are handled or ignored; handshake 0 means never; empty output gives an empty list. Private and pre-shared key columns are dropped before JSON. O5: the format is stable across wireguard-tools 1.0.x. |
| 8 | Running `/usr/bin/wg` as root in a transient unit, output through a file in the state directory (`cmd/andaru/wgstatus.go`, `engine/wireguard_api.go:373-395`) | O1 holds: engine and helper are both root (`andaru-engine.service` `User=root`), so the 0600 temporary renamed over the engine's file stays readable; name pattern, `Lstat` and `CheckAncestors` guard the path. O6: C8 (tool absent). Cost: C10. |
| 9 | nftables: `iifname @uplinks udp dport N accept`, `iifname { "a", "b" } udp dport N accept`, WireGuard names in zone `ifname` sets (`render/nft.go`, `render/wireguard.go:146-168`) | O1/O3 hold: valid in an `inet` table for both families; `@uplinks` is always declared (`nft.go:116`); `ifname` sets and `iifname` match by name, so the rules load before the device exists and survive its recreation. |
| 10 | Go `crypto/ecdh` X25519 and `crypto/rand` (`config/wireguard.go:142-152`, `engine/wireguard_api.go:96-104`) | O1 holds: `NewPrivateKey` takes any 32 bytes and clamps during scalar multiplication exactly as the kernel does, so the derived public key equals what `wg show` reports for an unclamped stored key. Generated keys are clamped like `wg genkey`. All-zero private key is refused. O2: C11 for peer keys and pre-shared keys. |
| 11 | Base64 key grammar: Go `StdEncoding` round-trip, schema pattern `^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw480]=$` | O3 holds: exactly the canonical 44-character encodings of 32 bytes. |
| 12 | wg-quick configuration emitted by `peerConfig` (`engine/wireguard_api.go:243-299`) | O3 holds for syntax (`[Interface] PrivateKey/Address/DNS`, `[Peer] PublicKey/PresharedKey/AllowedIPs/Endpoint/PersistentKeepalive`, comma lists, bracketed IPv6 endpoint). Fails on meaning and naming: C1 (file name), C5 (`Address`). With no endpoint override the file carries the literal `<ENDPOINT>:port`; not checked whether the UI forces a value. |
| 13 | HTTP: `Content-Disposition`, `Cache-Control: no-store`, `text/plain`, method handling with `Allow` | O3 holds: the file name is built from schema-constrained characters only, so the quoted-string needs no escaping; HEAD and 405 are handled. |
| 14 | SQLite DDL: `vpn_wireguard_changes`, partial unique index (`config/sqlite.go:76-77`) | O1/O6 hold for upgrade: same statements as the existing `route_changes`, `IF NOT EXISTS`, part of `additiveDDL`. Reverse direction: C9. |
| 15 | JSON Schema 2020-12 additions (`config/schema.json`) | O3 holds on reading: `allOf` with `unevaluatedProperties: false` at the outer level, as the other objects do; patterns are portable between Go's RE2 and JavaScript. Not validated mechanically. |
| 16 | Browser APIs: `crypto.getRandomValues`, `navigator.clipboard` (guarded for absence, `WireGuardScreen.tsx:1286`), `Blob` download, `TextEncoder` | O1/O4 hold: clipboard absence on a non-secure origin is handled; the rest is universally available. |
| 17 | ISO/IEC 18004 QR encoder (`web/src/qr.ts`) | O3 holds as far as checked against the standard from memory: level-L block table for versions 1 to 20, alignment centres, format polynomial `0x537` with mask `0x5412`, version polynomial `0x1f25`, byte-mode count of 8 bits up to version 9 and 16 after, `0xEC/0x11` padding. Payload is ASCII, so the missing ECI header does not matter. Not checked: module placement, mask penalty scoring, masks 6 and 7, remainder bits. |
| 18 | Go language/library level: `strings.SplitSeq`, range-over-func, `omitzero` | O5 holds: `go 1.27.4` in `go.mod` and the same toolchain image. |
| 19 | Image: `dnf install wireguard-tools` on Fedora CoreOS (`image/Containerfile`) | O6 holds: package exists in Fedora and installs `/usr/bin/wg`; the kernel module is part of the Fedora kernel. Not built here. |
| 20 | Test harness: private networkd in a namespace with `chgrp systemd-network` and `set -e` (`render/tools_integration_linux_test.go:133-143`), `nft` load test | O1 holds: the `[ -e ] && … && …` list inside `for` does not trip `set -e`. O4/O5: the networkd proof needs the `wireguard` module and systemd of the target version; per `docs/dev/core-api.md:834` such proofs run on the lab, not in CI, so on CI's systemd 255 they prove nothing about the image. Unexamined beyond that. |
| 21 | Man pages (`packaging/man/*.8`) | O3 holds: additions follow the surrounding roff (`\-`, `\(aq`). |
| 22 | OpenAPI document (`internal/engine/openapi.json`) | Unexamined: single-line file, diff not read. |

## 3. Outside my lens / not checked

Outside my lens (unease without a mechanism):
- `statusView` marks an interface `active` for any kernel WireGuard device of that name, including one Andaru
  did not create.
- Reverse-path and zone treatment of traffic from a peer whose allowed IPs are not routed (`routeAllowedIps: false`).

Not checked:
- No lookup of systemd, wireguard-tools or client-app sources; C1, C2, C3, C4, C6, C7 and C11 rest on memory
  for the external side.
- `internal/engine/openapi.json`, `web/src/types.ts`, `RoutesScreen.tsx`, `internal/config/changes.go`,
  `lan_closure.go`, `secrets.go`, `views.go`, `canonical.go`, and all test files except the two integration
  harnesses named above.
- QR module placement and masking; SELinux labelling on the image; the UI's handling of an empty endpoint.
- Nothing was run.
