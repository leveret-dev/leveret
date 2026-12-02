# andaru#263 — lens: external-contracts (discovery)

Nothing was executed. Contracts were read from the local systemd 257.13 man pages (`networkctl(1)`, `systemd.netdev(5)`), which is the version the project's own qualification notes name for Debian 13; WireGuard, wg-quick, client-app and ISO 18004 contracts are from memory and are marked where that matters.

Supported platforms taken from the repository: the Andaru image (`image/Containerfile`, `quay.io/fedora/fedora-coreos:stable`, systemd version-locked to the base), Debian 13 with systemd 257.13 (`docs/dev/core-api.md` qualification notes), Go 1.27.4 (`go.mod`), Node 20.19.2 for the web build, CI on Ubuntu 24.04 (the networkd tool proofs do not run there, per `docs/dev/core-api.md:834`).

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | High | supported | likely | `internal/render/wireguard.go:100-123`, `internal/config/wireguard.go:291-310` | A peer with `allowedIps` `0.0.0.0/0` or `::/0` (full tunnel, the usual "VPN uplink" setup) and `routeAllowedIps` at its default `true` renders `[Route] Destination=0.0.0.0/0` on `wgN` with no `FirewallMark=`, no separate table and no metric. |
| C2 | High | default | suspicion | `internal/generation/realize.go:391-400` (`settle`), `changedWireGuard` | `networkctl delete wgN` is followed immediately by `networkctl reload`, relying on networkd having already processed the kernel's link-removal notification. |
| C3 | Medium | default | sure (name), likely (client effect) | `internal/engine/wireguard_api.go:296`, `web/src/api.ts` (`wireguardPeerConfig`), `WireGuardScreen.tsx:1281` | The exported file is named `<ifname>-<peerId>.conf`, e.g. `wg0-wgp_00000001-0000-4000-8000-000000000001.conf` (44 characters before `.conf`). |
| C4 | Medium | supported | likely | `internal/render/wireguard.go:116-128`, `internal/config/routes.go:31-33` | A static route with `target.kind: "wireguard"` is rendered whether or not any enabled peer's `AllowedIPs` covers its destination. |
| C5 | Medium | supported | likely | `internal/engine/wireguard_api.go:245-247` | The client `.conf` sets `Address =` to the peer's whole `allowedIps` list. |
| C6 | Medium | default | suspicion | `internal/generation/realize.go:330-386`, comment at `:327-329` and `:393` | The stated premise ("`networkctl reload` does not remove deleted peers…") does not match `networkctl(1)` for systemd 257, so every `.netdev` edit tears the whole interface down. |
| C7 | Low | supported | likely | `internal/generation/wgstatus.go:40`, `image/Containerfile:44`, `scripts/ci/image-smoke.sh:35` | `/usr/bin/wg` and the kernel module are assumed; nothing checks them, and the image smoke list was not extended. |
| C8 | Low | supported | suspicion | `internal/config/wireguard.go:228-234` | `listenPort` is only checked against other enabled WireGuard interfaces, not against other UDP listeners on the host. |
| C9 | Low | default | likely | `internal/generation/wgstatus.go:11-13,86` | "Online" is defined as a handshake in the last 180 s; WireGuard only handshakes when there is traffic. |
| C10 | Low | default | suspicion | `internal/engine/wireguard_api.go:373-395`, `internal/engine/runner_linux.go:69-85`, `WireGuardScreen.tsx:60` | Every status request starts a transient systemd unit; the UI polls every 15 s. |
| C11 | Low | supported | suspicion | `internal/config/wireguard.go:155-195` | A peer `Endpoint=` host name is resolved by networkd when the netdev is configured; all-numeric non-addresses pass as host names. |
| C12 | Nit | default | sure | `web/src/qr.ts:171-200` | Mask penalty rules 3 and 4 deviate slightly from ISO 18004; only the mask choice is affected. |

### C1 — full-tunnel AllowedIPs produce a routing loop

- Scenario: interface `wg0`, one enabled peer with `endpoint: "198.51.100.7:51820"` and `allowedIps: ["0.0.0.0/0"]`, `routeAllowedIps` left out (canonicalised to `true`). Validation accepts it (`netip.ParsePrefix` only). The renderer emits `[Route] Destination=0.0.0.0/0` in `50-andaru-wg0.network`.
- Reasoning: per `systemd.netdev(5)`, a route without `Metric=` gets 0 for IPv4, while the DHCP/RA default route on the uplink has metric 1024, so the tunnel route wins for everything, including the encrypted UDP packets to the peer's endpoint. Kernel WireGuard sends those through the main routing table unless a firewall mark and policy rule divert them; wg-quick solves exactly this with `FwMark` plus `Table`/`ip rule`. Here the handshake packets route back into `wg0` and are dropped, the tunnel never comes up, and the firewall and every LAN behind it lose internet access. For `::/0` the metric ties with the RA route (1024), which is ambiguous rather than a clean loop.
- The apply verification (`observation.connected`, `realize.go:575-584`) tracks which managed link carries the default route, so the apply may roll back instead; either way the configuration cannot work, and nothing tells the operator why.
- Settles it: apply such a peer in the lab and look at `ip route get <endpoint>` and `wg show wg0 latest-handshakes`.

### C2 — delete then reload races with networkd's own view

- Scenario: edit a peer's key, PSK or `allowedIps` on a running interface and apply. `settle` runs `networkctl delete wg0` (networkctl sends the netlink delete itself and returns on the kernel's acknowledgement) and then `networkctl reload` (a D-Bus call into networkd).
- Reasoning: networkd learns of the removal from an asynchronous `RTM_DELLINK` on its netlink socket; the reload arrives on a different socket. `networkctl(1)` only promises that a *new* `.netdev` is created on reload. If networkd handles the reload first, it still holds the netdev object for `wg0`, treats the file as existing, and then drops the device when the removal notification arrives. Nothing recreates it until the next reload. The apply still reports success, because verification only looks at physical links and PPPoE sessions (`realize.go:578`), so the VPN is silently gone, including after a rollback, which uses the same sequence.
- The PR text says a spike verified the sequence; one successful run does not show the ordering is guaranteed.
- Settles it: on systemd 257 and on the image's systemd, loop "rotate key, apply" 100 times and check `ip link show wg0` and `wg show wg0` after each; or read `manager_reload`/`netdev_drop` in the matching systemd source for whether a removed netdev is recreated without a second reload.

### C3 — export filename is not a valid tunnel name

- Scenario: operator clicks "Download .conf" and gets `wg0-wgp_<uuid>.conf`, then runs `wg-quick up ./wg0-wgp_….conf` or imports the file in a client app.
- Reasoning: wg-quick derives the interface name from the file name and requires `[a-zA-Z0-9_=+.-]{1,15}`; it rejects longer names ("The config file must be a valid interface name, followed by .conf"). The official Windows client limits tunnel names to 32 characters and the Android client to 15 for file imports (from memory; the wg-quick limit follows from `IFNAMSIZ` and is certain). The name is 44 characters. QR import is unaffected. The fallback name in `api.ts` (`wireguard-<peerId>.conf`) is longer still.
- Settles it: `wg-quick up` with the downloaded file on Linux; import in the Windows and Android apps.

### C4 — route to a WireGuard target that no peer accepts

- Scenario: `routes[]` entry `10.80.0.0/16` with target `wg0`, and no enabled peer whose `allowedIps` contains it. The PR's own fixture does this (`testdata/wireguard.golden`: `[Route] Destination=10.80.0.0/16`, no peer lists it).
- Reasoning: WireGuard picks the peer by longest-prefix match on AllowedIPs (cryptokey routing); a packet routed into the interface that matches no peer is dropped with `ENOKEY`. The route is installed and looks healthy, but the traffic is blackholed. No validation error or preview finding says so.

### C5 — client `Address` built from server-side AllowedIPs

- Scenario: a site-to-site peer with `allowedIps: ["10.200.0.3/32", "10.50.0.0/16"]` (also the fixture's shape). The export writes `Address = 10.200.0.3/32, 10.50.0.0/16`.
- Reasoning: wg-quick's `Address` is the list of addresses assigned to the client's interface. `10.50.0.0/16` is the remote site's LAN, not a tunnel address; wg-quick would assign the network address with a /16 to the tunnel interface and add an on-link route for the client's own LAN through the tunnel. Only the tunnel address belongs there.

### C6 — recreate-on-any-change contradicts the documented reload behaviour

- `networkctl(1)` in 257: "If a new or modified .netdev file is found, then the corresponding netdev is created or updated". So a `.netdev` change (peer added or removed, port) is applied by reload on the supported versions; only a change to a `.key`/`.psk` file with an unchanged `.netdev` plausibly needs the delete. Deleting the device for every `.netdev` edit drops all peers' sessions, the interface addresses and routes, and exposes every edit to C2.
- Unknown: whether the update path in 257 replaces the peer list (removing a revoked peer). That is the fact the comment asserts and the spike should have recorded per version.
- Settles it: on 257, remove a peer from the `.netdev`, `networkctl reload`, `wg show`.

### C7 — tool and kernel support are assumed

- `wg` is called by absolute path and comes only from the image's `wireguard-tools`. On a Debian 13 host (the documented lab platform) without the package, every status request fails with 503, and nothing in the preview says why. The renderer has findings for a missing `nft` tool and missing `/dev/ppp` but none for WireGuard support, and a netdev networkd cannot create does not fail the apply.
- `scripts/ci/image-smoke.sh:35` lists the packages the image must contain and was not given `wireguard-tools`, so dropping the package from the image would not be caught.

### C8 — listen port against other listeners

- `listenPort: 53`, `67`, `547` or an OpenVPN port passes validation. The kernel refuses the bind with `EADDRINUSE` when networkd configures the device; the interface exists without its configuration and the apply reports success. Settles it: apply with a port another service holds.

### C9 — "online" semantics

- The comment says "WireGuard renews a session every two minutes while traffic flows, so three minutes without one means the peer is gone". Without traffic (and without `persistentKeepalive`) no handshake happens at all, so a healthy idle peer shows as offline. The UI's online count inherits this.

### C10 — one transient unit per status request

- `systemd-run --wait --collect` per request means a unit start and stop in PID 1 every 15 s per open screen, with whatever the journal logs for transient units. Suspicion on the journal noise: `--quiet` silences only the client. Settles it: watch `journalctl -f` with the screen open.

### C11 — endpoint host names

- networkd resolves a host-name endpoint when it configures the netdev and retries on failure, but does not follow later DNS changes; at boot the resolver is the firewall's own unbound, which starts after networkd. Also `validEndpointHost` accepts `999.1.1.1` or `1.2.3` as host names. Settles it: boot with a host-name endpoint and check `wg show wg0 endpoints`.

### C12 — QR mask penalty

- Rule 4 uses `floor(|dark*20 - total*10| / total)` where the standard's result corresponds to `ceil(...) - 1`; rule 3 uses the 11-module variant only. Any mask is decodable, so only the choice of mask can differ.

## 2. Inventory and verdicts

Obligations: O1 use matches contract, O2 relies only on what is promised, O3 emitted/accepted format conforms, O4 every platform, O5 version range, O6 environment at install/upgrade/first run.

| Row | External thing | Verdict |
|---|---|---|
| `.netdev` `[NetDev] Kind=wireguard`, `MTUBytes=` | systemd.netdev | Holds: schema bounds MTU to 1280–1500 and canonicalisation sets 1420, so 0 is never rendered. |
| `[WireGuard] ListenPort=` | systemd.netdev | Holds: 1–65535 required by schema, matching "between 1 and 65535 or auto". See C8 for host conflicts. |
| `PrivateKeyFile=` / `PresharedKeyFile=` in `/run/systemd/network`, `0640 root:systemd-network` | systemd.netdev | Holds: exactly the ownership and mode the man page names; trailing newline is accepted; networkd ignores `.key`/`.psk` suffixes when scanning the directory. Added in 242, well below the supported range. |
| `PublicKey=`, `AllowedIPs=` (comma list), `PersistentKeepalive=`, `Endpoint=` with bracketed IPv6 | systemd.netdev | Holds: `validEndpoint` requires brackets exactly for IPv6 and a canonical port; AllowedIPs are stored masked. C11 for host names. |
| `[Route] Destination=` hand-rendered instead of `RouteTable=` | systemd.network / WireGuard routing | C1, C4. Host bits are masked, so the kernel does not reject the routes. |
| `.network` `IPv4Forwarding=`/`IPv6Forwarding=` | systemd.network (256+) | Holds for the supported range: the base renderer already emits the same keys (`networkd.go:384`). |
| No `[Link] RequiredForOnline=no` on the WireGuard `.network` | systemd-networkd-wait-online | Not examined beyond the PR's own note; nothing in the repository waits on it. |
| `networkctl delete` + `networkctl reload` | networkctl | C2, C6. `delete` exists since 243. |
| `/run/systemd/netif` group, `/etc/group`, `/usr/lib/group` | systemd tmpfiles, nss-altfiles | Holds: the boot unit runs after `systemd-tmpfiles-setup`, which creates the directory as `systemd-network`; `Gid != 0` guards a wrong owner; the group-file fallback covers a missing directory. Not verified on the real image. |
| `writeAtomicOwned`: `Chmod` then `Chown` on the temporary file, then rename | POSIX | Holds: the file is root-only readable before the chown, so there is no window where another user can read it. |
| `wg show all dump` format | wg(8) | Holds: 5 fields per interface, 9 per peer, tab-separated, `(none)`/`off` handled as strings; empty output yields an empty list. Private and pre-shared key fields are never copied out. |
| `/usr/bin/wg` path and package | Fedora, Debian | C7. |
| `systemd-run --wait --collect` for `wg-status` | systemd | Works; C10 for cost. The engine runs as root with an empty capability set, and the helper's result file is root-owned `0600`, so the engine can read it as owner. |
| `os.CreateTemp` + `os.Rename` in the state directory | Go, POSIX | Holds: same directory, atomic replace; the `Lstat` regular-file check precedes it. |
| `crypto/ecdh` X25519 derivation, clamping in `newWireGuardKey` | Go stdlib, Curve25519 | Holds: any 32 bytes are accepted and clamped on use; the public key equals `wg pubkey`. |
| `base64.StdEncoding` key parsing | Go stdlib | Holds: the decoder tolerates CR/LF and loose trailing bits, and the re-encode comparison rejects both. Schema pattern's last-character class is the correct set for 32 bytes. |
| `net.SplitHostPort`, `netip.ParseAddr/ParsePrefix`, `strings.SplitSeq` | Go 1.27 | Holds: `SplitSeq` needs Go 1.24, below `go.mod`. Zones and 4-in-6 forms are rejected explicitly. |
| wg-quick `.conf` output | wg-quick(8) | Keys and section order are valid. C3 (file name), C5 (`Address`). |
| `Content-Disposition` header | RFC 6266 | Holds: the name is built from schema-constrained characters, so no quoting issue. |
| nftables `iifname @uplinks udp dport N accept`, anonymous ifname sets | nft | Holds as far as read: the `uplinks` set is declared in the same table; an integration test loads the fixture (not run here, and not in CI for tool proofs). |
| SQLite additive DDL (`CREATE TABLE IF NOT EXISTS vpn_wireguard_changes`) | SQLite | Holds for upgrade: same pattern as the existing additive tables. |
| JSON Schema patterns (`ifname`, ids, key) vs Go regexps in `store.go` | JSON Schema, Go regexp | Holds: `^wg([0-9]|[1-9][0-9])$` and `wg(0|[1-9][0-9]?)` accept the same names. |
| Browser: `crypto.getRandomValues`, `navigator.clipboard`, `Blob` download, `String.replace` with a function | Web platform | Holds: clipboard absence (insecure context) is handled; the replacer function avoids `$` patterns in keys. |
| QR encoder (`web/src/qr.ts`) | ISO/IEC 18004 | Checked against the standard's tables from memory: level-L block table v1–v20, alignment centres, format and version BCH generators and placement, byte-mode count widths, mask formulas, zigzag placement all match. C12 only. |
| man pages (`packaging/man/*.8`) | roff | Holds: hyphens and apostrophes are escaped as in the surrounding text. |
| `image/Containerfile` `dnf install wireguard-tools` | Fedora | Holds; the kernel module is in the Fedora kernel. Smoke list gap in C7. |

## 3. Outside my lens

- `wireguardOwner` treats any `50-andaru-wg*.netdev` as WireGuard; if a VLAN, bridge or bond may be named `wg…`, a change to it is deleted before reload.
- Apply verification ignores WireGuard devices, so a tunnel that fails to come up never fails or rolls back an apply.
- `statusView` marks every live peer `applied: true` and takes `publicKey`/`listenPort` from the kernel, including for interfaces Andaru did not create under the same name.
- Rule 4 of the "online" count and the UI denominators depend on C9's definition.
- The exported `AllowedIPs` contains only the interface's own subnets, so a road-warrior client cannot reach LANs behind the firewall without editing the file.

## 4. Not checked

- Nothing was run: no Go or Vitest tests, no networkd, no `wg`.
- The systemd version on the Fedora CoreOS stable base, and the systemd source for reload/removal ordering (C2, C6).
- SELinux labels of the key files on the image (they inherit the directory's label like the existing `.netdev` files; not verified).
- Client-app tunnel-name limits (Windows, Android, iOS) beyond memory.
- `internal/config/changes.go`, `views.go`, `canonical.go`, `acme.go`, `model.go`, `docs/dev/core-api.md`, `openapi.json`, `RoutesScreen.tsx` and the test files, beyond what the rows above needed.
- Most of `WireGuardScreen.tsx` outside key generation, export, polling and clipboard.
