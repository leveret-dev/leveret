# Focused review, lens `security`, andaru#263

Discovery stage. Nothing was run; every verdict comes from reading `git diff base pr` and the code around it.
The pre-walk subagent completed and its list was used as a cross-check. No candidate was reproduced.

## 1. Candidates

### C1. A peer's `presharedKeyRef` can bind another object's WireGuard secret, and the PSK export then returns it (interface private key disclosure)

- Reach: `hostile` (an actor holding `configuration.write` and `vpn.control`, or two actors holding one each). Confidence: `likely`.
- Where: `internal/config/changes.go:621-661` and `:844-866` (binding checks), `internal/config/wireguard.go:390-396` and `:497-514`, `internal/engine/wireguard_api.go:264-275`.
- What is wrong: a write of `{"secret": "<name>"}` without `set` binds the reference to any existing secret in the `core` scope. The only checks are that the secret exists (`changes.go:850-856`) and that its kind equals `secretKind("vpn.wireguard")`, which is `"wireguard"` for interface private keys and for peer pre-shared keys alike (`changes.go:857-866`, `secrets.go:261`). Nothing ties a secret name to the object or to the field that created it. `checkWireGuardKeys` (`wireguard.go:391-395`) only requires the value to be a 32-byte base64 key, which a private key is.
- Scenario: interface `wg0` holds its private key in secret `wg_key_abc` (the name is visible in every configuration view). The actor replaces any interface (the same or another one) with a peer whose `presharedKeyRef` is `{"secret": "wg_key_abc"}`. The write passes. The actor then calls `POST /api/v1/vpn/wireguard/{id}/peers/{peerId}/config` with `{"includePsk": true}`. `WireGuardPresharedKey` returns `state.Secrets.Scopes["core"][ref.Secret].Value`, and the response carries `PresharedKey = <wg0's private key>`.
- Consequence: the interface private key leaves the appliance through an API whose documented scope is pre-shared keys. The project states that private keys are "shown only by state". With the key, the actor can impersonate the firewall to every peer and decrypt captured handshakes where no PSK is used. The audit record says only "PSK exported" for an interface, so the disclosure is recorded as a routine export. The same mechanism lets one peer's PSK be read through another peer or interface, and it renders the private key into a `.psk` file as well.
- Reasoning: I followed the write path for a reference without `set` and found no ownership check; `heldUnresolved` matters only for `unresolved: true`. `setters` and "Duplicate secret set command" cover only `set` within one batch.
- What would settle it: a test that creates `wg0`, then writes a peer with `presharedKeyRef: {"secret": <wg0's privateKeyRef.secret>}`, then exports with `includePsk`.

### C2. A failed `networkctl delete` of a changed WireGuard device is only logged, so a revoked peer or a rotated key stays live while the apply succeeds

- Reach: `supported` (any apply or rollback that changes a WireGuard device while the delete fails). Confidence: `suspicion`.
- Where: `internal/generation/realize.go:390-399` (`settle`), `:330-388` (`changedWireGuard`).
- What is wrong: the PR's own premise is that `networkctl reload` keeps an existing WireGuard netdev's stale peers and keys, so the device must be deleted first. When that delete fails, `settle` writes `slog.Warn` and continues to `reload`. The generation is then verified and confirmed as applied.
- Scenario: an administrator removes a peer (revocation) or rotates the interface key or a PSK and applies. `networkctl delete wg0` fails (networkd busy, device held, timeout). Reload leaves the kernel device unchanged.
- Consequence: the revoked peer keeps its access through the tunnel, or the old key keeps working, and the UI and apply result report success. Only `GET /api/v1/status/vpn/wireguard` shows the peer as still present, unnamed. The failure does not deny.
- Reasoning: the surrounding code treats the delete as best-effort because, for a removed `.netdev`, a missing device is harmless. For the new "recreate" use the delete is the security-relevant step.
- What would settle it: whether any later step (`swapAndVerify`'s checks) compares live peers with the rendered ones. I found none.

### C3. `GET /api/v1/status/vpn/wireguard` starts one root helper per request with no single-flight, cache or limit

- Reach: `default` for the cost, `hostile` for abuse (any holder of `vpn.read`, which the built-in Read-only role has). Confidence: `likely`.
- Where: `internal/engine/wireguard_api.go:373-395` (`runtime`), `internal/engine/runner_linux.go:69-84`, `cmd/andaru/wgstatus.go:44-79`.
- What is wrong: each request creates a temp file in the state directory and runs `systemd-run --wait --collect --unit=andaru-realize-wg-status-<nanos>` (a new transient unit, a new `andaru` root process, then `/usr/bin/wg`), waiting up to 20 s. Requests are not coalesced, and the result is not cached. The UI polls this endpoint, so several open tabs multiply it.
- Scenario: a read-only user, or a script with a read-only token, issues the GET in parallel and in a loop.
- Consequence: unbounded transient systemd units and root processes on the firewall, journal growth (one unit start/stop per call), and PID 1 load, all shared with apply and rollback, which use the same runner. An engine killed mid-request leaves `wg-status-*.json` in the state directory, and a killed helper leaves `.wg-status-*`; nothing sweeps either.
- What would settle it: whether an outer layer rate-limits per actor. I did not find one for this route.

### C4. The PSK export audit record does not name the peer, and the export proceeds unaudited when the audit store is absent

- Reach: `default` (record content), `latent` (nil store). Confidence: `sure` for the content, `suspicion` for the nil store.
- Where: `internal/engine/wireguard_api.go:259` (`beginAudit(..., audit.ActionWireGuardPSKExported, id)`), `internal/engine/acme.go:854-857`.
- What is wrong: the target is the interface ID. The peer ID is not in the target or in the request hash (`sha256(action + "\x00" + target)`). `beginAudit` returns a no-op and no error when `audits == nil`, so the comment "an export audit storage cannot record does not happen" holds only when a store is wired.
- Consequence: after an incident, the audit trail shows that some PSK of `wg0` was exported, not whose. All 256 peers' keys must be treated as exposed. Together with C1, a private-key disclosure is indistinguishable from a normal export.

### C5. Client private keys are generated on the appliance and returned over the API, while the UI states the key is "Never sent to the appliance"

- Reach: `default`. Confidence: `sure` on the mechanism; whether it is a defect is a design question.
- Where: `internal/engine/wireguard_api.go:107-129` (`keypair`), `web/src/screens/WireGuardScreen.tsx:994-1004` (`generateClientKeys`), `:1326` (the description text).
- What is wrong: the peer form's generator calls `POST /api/v1/vpn/wireguard/keypair`, so the client's private key (and PSK) is created by the engine and crosses the engine socket, `andaru-web`, TLS and the browser. The export dialog then says that the private key is replaced locally and never sent to the appliance. For a generated key the appliance was its origin.
- Consequence: an operator relying on the statement believes the appliance never saw the client key. Any component on that path (a reverse proxy, a debugging log of response bodies) holds a key that the design text says it cannot hold. The browser could generate X25519 keys itself (WebCrypto), which would make the statement true.
- What would settle it: whether response bodies of this route are ever logged by `andaru-web` or the engine. I did not trace the logging middleware.

### C6. The pasted client private key is substituted into the configuration without validation

- Reach: `hostile` (someone who gets an operator to paste a crafted value) or operator error. Confidence: `suspicion`.
- Where: `web/src/screens/WireGuardScreen.tsx:1245-1249`.
- What is wrong: `clientPrivateKey.trim()` replaces `<PRIVATE_KEY>` verbatim. An interior newline in the pasted value adds lines to the `[Interface]` section of the downloaded `.conf` and of the QR code, for example `PostUp = <command>`, which `wg-quick` runs as root on the client.
- Consequence: a client device executes a command chosen by whoever supplied the "key". The server validates every other field of that file; this one bypasses it. A base64 check of 44 characters closes it.

### C7. A kept (recovery) document relabels any secret that a WireGuard reference names as kind `wireguard`

- Reach: `latent`. Confidence: `suspicion`.
- Where: `internal/config/lan_closure.go:274-296`, `:319`.
- What is wrong: `kinds[name] = "wireguard"` is set for every name a `privateKeyRef` or `presharedKeyRef` in the document names, without checking that no link password uses the same name. The secret is then stored as kind `wireguard`. A reference whose view is not an object is skipped silently and keeps its raw form.
- Scenario: a crafted or damaged kept document in which a PPPoE link and a WireGuard peer name the same secret.
- Consequence: kind isolation, the only barrier in C1, is decided by the document. A password could become exportable through the PSK export if it happens to be a 32-byte base64 value; otherwise the restore fails on the key check. I could not establish who can supply a kept document.

### C8. An enabled WireGuard interface adopts an existing kernel WireGuard device with the same name

- Reach: `latent`. Confidence: `suspicion`.
- Where: `internal/render/wireguard.go:53-61` (`taken` excludes only devices whose kind is not `wireguard`), `internal/generation/realize.go:390-396`.
- What is wrong: a device `wg0` that something else created (an add-on, a manual `wg-quick`) is not a collision. Andaru renders a `.netdev` for it, places the name in a firewall zone, and on later changes runs `networkctl delete wg0`.
- Consequence: a tunnel Andaru does not own is reconfigured or destroyed, and its interface gains the forwarding policy of an Andaru zone. The status endpoint also reports that device's live peers and endpoints under the saved interface.

### C9. `routeAllowedIps` defaults to true with no check against local or default prefixes (`outside lens`)

- Reach: `supported`. Confidence: `suspicion`.
- Where: `internal/config/wireguard.go:344-347`, `internal/render/wireguard.go:100-123`.
- What is wrong: an enabled peer with `allowedIps` of `0.0.0.0/0`, or of a prefix that overlaps a LAN segment, yields `[Route] Destination=` on the firewall with no metric and no warning.
- Consequence: the firewall's own default route or a LAN route moves into the tunnel on apply. Whether the apply's reachability check and rollback catch it was not traced.

## 2. Inventory

Obligations: O1 data stays data, O2 authorised where executed, O3 nothing private leaves, O4 not trusted for being there, O5 cost bounded per party, O6 parsers withstand bad input, O7 failure denies.

| # | Row | Verdict |
| --- | --- | --- |
| 1 | Config write of `vpn.wireguard` (REST, `/config/changes` batch, `ctl`) into `.netdev`/`.network` INI (`render/wireguard.go`) | O1 holds: `ifname` is `^wg([0-9]\|[1-9][0-9])$`, keys match a base64 pattern and `wireguardKey`, addresses and allowed IPs pass `netip.ParsePrefix` (no spaces, no newline, zone rejected) and are canonicalised, `endpoint` passes `validEndpoint` (no space, control or format characters; host label alphabet), integers are bounded by schema. Peer ID is a UUID pattern. O2 holds: `configuration.read`/`.write` in `security.go:107-110`. O5: 100 interfaces, 256 peers, 64 prefixes each; bounded. O6: duplicates, disabled peers and masked duplicates are handled. |
| 2 | Same data into nftables (`render/nft.go`, `wireguardListeners`) | O1 holds: port is `%d`, segment names go through `quoted`, `ifname` is pattern-bound, zone is a validated reference. O7 holds: `allowListenSegments` with no usable segment emits no accept rule. Default with no segments opens the port on `@uplinks`, which is the documented intent. |
| 3 | Same data into file paths (`networkDir + ifname`, `-<peerId>.psk`) and `generation/store.go` `wireguardKey` | O1 holds: the store accepts only `50-andaru-wg<N>.key` and `-wgp_<uuid>.psk` and fixes the mode to 0640; `wireguardOwner` only derives a name passed to `networkctl delete` as an argument (no shell). |
| 4 | Secret references and values (`changes.go`, `secrets.go`, `wireguard.go`) | O2/O3 fail: C1. O6 holds for values: private key and PSK must be canonical 32-byte base64 when written, when their secret changes, and on restore of foreign secrets. `set` is stripped from the stored reference; views show state only (`acmeView`, with the new array walk). |
| 5 | Key files on disk (`realize.go` `files`, `place`, `networkGroup`, `writeAtomicOwned`) | O3 holds: temp file is created 0600, `chmod 0640`, `chown root:<gid>` before the rename, so no window with wrong ownership. Preview shows `redacted`. O4: `networkGroup` takes the group of `/run/systemd/netif` when non-zero, else the group files; a `systemd-network:x:0` line would yield gid 0, which is still not wider than root. O7 holds: unknown group fails the apply. |
| 6 | `POST /vpn/wireguard/keypair` | O2 holds (`vpn.control`). O3: C5. O5: 4 KiB body, cheap. O6: `decodeBody` refuses unknown fields and trailing data. Key clamping is correct. |
| 7 | `POST /vpn/wireguard/{id}/peers/{peerId}/config` into wg-quick text and `Content-Disposition` | O1 holds for server-side fields: endpoint via `formatClientEndpoint`, DNS via `netip.ParseAddr` per element with at most 8 (this answers the pre-walk's open question), addresses and keys from validated stored state, filename from pattern-bound `ifname` and peer ID. O2 holds (`vpn.control`, actor required for PSK). O3: C1, C4. O7 holds when a store exists: audit begin failure refuses the export. |
| 8 | `GET /status/vpn/wireguard` and the `wg-status` helper | O2 holds (`vpn.read`). O3 holds: `ParseWireGuardDump` drops the private key and PSK columns, and errors carry only line and field counts and `wg`'s stderr. Peer endpoints (client addresses) go to Read-only users by design. O4: the engine runs as root (`andaru-engine.service`), so the helper's path checks defend against no lower-privileged party; `Lstat` then `rename` does not follow a final symlink; `readFileNoFollow` caps at 4 MiB. O5 fails: C3. O6: a line with an unexpected field count fails the whole status with 503 (availability only). O7 holds. |
| 9 | Realizer `changedWireGuard`/`settle` on apply, rollback, teardown | O7 fails: C2. O4: C8. |
| 10 | Kept/recovery and backup paths (`lan_closure.go`, `restore_linux.go`, `history.go`) | C7. `realized()` replaces PSK references by `true` and drops `privateKeyRef`, so history comparison holds no secret. Restore runs `checkAllWireGuardKeys` only for foreign secrets, like PKI. |
| 11 | Web UI (`WireGuardScreen.tsx`, `qr.ts`, `api.ts`, `RoutesScreen.tsx`) | O1: no `innerHTML`; the QR is an SVG path from a numeric matrix; C6 for the pasted key. O3: no `localStorage`, `sessionStorage` or console use for keys; the config lives in React state and the clipboard on request. Mutating calls pass the CSRF flag. `includePsk` defaults to on when a PSK is set, so each generated config writes a PSK export audit record. |
| 12 | `image/Containerfile` adds `wireguard-tools` | From the same Fedora repositories as the neighbours; not pinned, like them. No finding. |
| 13 | Route capability table (`security.go:107-113`) and dispatch (`api.go:189-192`) | Rows exist for all seven new routes. The matcher itself (path templates, unmatched path) was not examined: see "Not checked". |

## 3. Outside my lens

- Any change to a WireGuard device's files deletes and recreates the device, so editing one peer drops every tunnel on that interface (`realize.go:330-396`).
- `peerConfig` writes the peer's whole `allowedIps` as the client's `Address`, which is wrong for a site-to-site peer that lists a remote subnet (`wireguard_api.go:245-247`).
- The two store reads in `peerConfig` (interfaces, then PSK) are not one snapshot; a write between them yields a file from two versions.

## Not checked

- The capability matcher and the 403 path for unmatched routes (`internal/engine/security.go` below line 400), and `andaru-web`'s forwarding of the new routes.
- Whether `andaru-web` or the engine logs response bodies of `/keypair` and the export.
- File modes and location of the recovery copy and of backups that now hold WireGuard keys.
- `qr.ts` beyond its use as a renderer; `RoutesScreen.tsx` changes; man pages and `docs/dev/core-api.md`.
- systemd-networkd behaviour claims (reload keeping stale peers; `Endpoint=` host name resolution) rest on the PR text and memory, not on a lookup.
- Nothing was executed; C1 in particular is unreproduced.
