# andaru#263 — lens: local-logic (discovery stage)

Nothing was run; every verdict below comes from reading `git diff base pr` and the code around it.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | Medium | supported | sure | `internal/engine/wireguard_api.go:245-246` | Client `.conf` sets `Address =` to the peer's whole server-side `allowedIps` list, which is stored masked. |
| C2 | Medium | default | likely | `internal/engine/wireguard_api.go:133-135`, `web/src/screens/WireGuardScreen.tsx:1245-1258,1312` | Export with no endpoint yields `Endpoint = <ENDPOINT>:<port>`, and the UI still offers it as QR, download and copy. |
| C3 | Medium | supported | sure | `internal/config/changes.go` (post-normalization errors), `internal/config/wireguard.go:341,386,393`, `internal/config/secrets.go` heldSecrets | Peer indexes in errors raised after normalization are the ID-sorted indexes, not the request's. |
| C4 | Medium | hostile | likely | `internal/config/changes.go:621-661`, `internal/config/secrets.go:258-266`, `internal/config/wireguard.go:497-513` | One secret kind (`wireguard`) covers private keys and PSKs, so a peer can bind the interface's private key as its PSK and export it. |
| C5 | Medium | supported | suspicion | `internal/render/wireguard.go:100-123` | A peer with `0.0.0.0/0` or `::/0` and the default `routeAllowedIps: true` renders a default `[Route]` on the firewall itself. |
| C6 | Low | hostile / latent | likely | `internal/config/changes.go:1294-1297` | `heldUnresolved` for WireGuard matches by name across all of the interface's references. |
| C7 | Low | supported | sure | `internal/config/wireguard.go:155-195` | Endpoint validation accepts all-numeric "hostnames", unspecified and multicast addresses; the comment says unicast. |
| C8 | Low | latent | sure | `internal/generation/realize.go:298-325` | `wireguardOwner` accepts any device name starting with `wg`, not `wg0..wg99` as its comment says. |
| C9 | Low | latent | sure | `internal/config/history.go:626-632`, `internal/config/lan_closure.go:291` | Both rewrite `vpn` from a struct holding only `wireguard`, dropping any other key under `vpn`. |
| C10 | Low | default | likely | `web/src/screens/WireGuardScreen.tsx:994-1010` | "Generate client keys" always requests a PSK and switches the PSK mode to `set`, replacing an existing peer's PSK choice. |
| C11 | Low | supported | suspicion | `internal/config/wireguard.go:373-379` | A private-key error `continue`s past that interface's PSK checks, so PSK errors surface only on the next save. |
| C12 | Low | supported | sure | `internal/generation/wgstatus.go:86` | "Online" is handshake within 180 s; a connected peer that is silent and has no keepalive shows as Idle. |
| C13 | Nit | supported | sure | `internal/config/wireguard.go:133-139,392`, schema `wireguardKey` | An all-zero PSK and an all-zero or low-order peer public key pass validation. |
| C14 | Nit | default | sure | `web/src/screens/WireGuardScreen.tsx:1081` | Peer form's error pattern ignores the peer index and also matches interface-level `/name` and `/description`. |

### Scenarios and reasoning

**C1.** Peer saved with `allowedIps: ["10.8.0.2/32", "192.168.50.0/24"]` (a site behind the peer; the UI field description invites exactly this). Export gives `Address = 10.8.0.2/32, 192.168.50.0/24`: the client assigns the remote LAN's network address to its tunnel interface. Second form: the user types `10.8.0.2/24`; `canonicalizeWireGuard` (`wireguard.go:348-351`) stores `10.8.0.0/24`; export gives `Address = 10.8.0.0/24`, the network address. The server-side allowed-IPs list is not the client's interface address. Also note: client `AllowedIPs` is only the interface's own masked addresses (`wireguard_api.go:277-290`), so LANs behind the firewall are never routed by the exported profile; that may be intended for a "template".

**C2.** `formatClientEndpoint("", port)` returns the literal `<ENDPOINT>:51820`. The export modal labels the endpoint "optional", and renders the QR and the download for whatever text comes back. A phone scanning that QR, or `wg-quick` reading the file, gets an unparseable endpoint. Same for `<PRIVATE_KEY>` when the key field is empty: the QR is still drawn. Settle: scan the QR with the WireGuard app with endpoint left empty.

**C3.** `decodeDeclaration` validates, then `normalizeDeclaration` sorts peers by ID (`wireguard.go:341`). Errors produced afterwards use the sorted index: `heldSecrets` paths ("Named secret does not exist", "This secret belongs to another kind of object") and `checkWireGuardKeys` (`/peers/%d/publicKey`, `/peers/%d/presharedKeyRef`). `rebaseValidation` maps the interface to its operation but passes the tail through unchanged. New peers get random IDs, so a request `peers: [A(new, bad PSK), B(existing)]` can report `/operations/0/value/peers/1/presharedKeyRef` or `/peers/0/...` depending on the UUID. The web UI hides this (C14 pattern ignores the index); API and `andaru ctl` clients get the wrong peer. Errors from `validateWireGuard` are not affected (they run before the sort).

**C4.** `secretKind("vpn.wireguard")` is `wireguard` for both fields. A replace with `peers[i].presharedKeyRef: {"secret": "<name of the interface's private key secret>"}` passes the existence check and the kind check; `checkWireGuardKeys` only requires 32 bytes of base64. `POST .../peers/{id}/config` with `includePsk: true` then returns the private key as `PresharedKey =`. The secret name is visible in the interface view. Needs `configuration.write` plus `vpn.control`; the audit entry says "PSK exported". The same binding also makes networkd load the private key as a PSK. Settle: one integration test doing the replace then the export.

**C5.** `validateWireGuard` accepts `/0` prefixes; `canonicalizeWireGuard` defaults `routeAllowedIps` to true; the renderer emits `[Route] Destination=0.0.0.0/0` on the wg `.network` with no metric and no policy routing for the tunnel's own endpoint. Outcome would be a second default route on the firewall competing with the uplink's. Unsure whether networkd's route metric defaults make the uplink win. Settle: render such a peer and inspect `ip route` on the image.

**C6.** Old interface holds peer PSK `x` unresolved (after a restore). A replace may now write `privateKeyRef: {"secret":"x","unresolved":true}`: accepted because some reference of the old object held `x` unresolved. `prepareWireGuard` drops `publicKey` (name differs from the stored private key's), and the stored private key secret is dropped as no longer held. The comment explains why position is not used for peers, but the private key path is fixed and could be matched exactly.

**C7.** `validEndpoint("999.999.999.999:51820")` and `"1.2.3:1"` pass as hostnames; `0.0.0.0:1`, `[::]:1`, `224.0.0.1:1` pass as addresses. `validEndpointHost`'s `netip.ParseAddr` branch is unreachable from its one caller (the caller only reaches it after `ParseAddr` failed). Outcome: networkd gets an endpoint that never resolves or is not usable; nothing breaks at save or apply.

**C8.** Today every other rendered netdev is named `vl…`, `br…`, `bo…`, `pp…` or `andaru-vip` (`render/resolve.go:59`), so nothing else matches. A future device kind whose name starts with `wg` would be deleted with `networkctl delete` on any `.netdev` change.

**C9.** `realized()` deletes `d["vpn"]` and re-adds only the WireGuard array; `KeptDeclaration` re-marshals a struct with only `WireGuard`. When IPsec/OpenVPN join `vpn` (the route schema already names them), `SameRealization` would ignore them and the recovery copy would lose them.

**C10.** Editing an existing peer with a stored PSK and pressing "Generate client keys" (for example to re-issue the client key) sets `pskMode` to `set` with a fresh PSK; saving replaces the stored PSK. The select does show "Replace preshared key", so it is visible but not asked for.

**C11.** With a bad private key and a bad PSK in one request, only the private-key error is returned.

**C12.** Stated in the code comment as the definition; reported because the UI label "Idle" vs "Online" is the only signal.

## 2. Inventory and verdicts

Obligations: O1 boundaries, O2 decision points, O3 unpictured input, O4 work not lost, O5 equivalence with replaced code.

### `internal/config/wireguard.go`
| Function | Verdict |
|---|---|
| `secrets`, `wireguardSecretFields` | OK. Index paths are consumed in the same pass (map parent pointer) or after normalization consistently (`acmeView`, `heldSecrets`); only the client-facing index is off (C3). |
| `prepareWireGuard` | O1/O2 OK: `{}`/absent private key on create rejected, on replace kept with `unresolved` carried; `publicKey` copied only when the reference is unchanged and has no `set`; PSK `{}` kept by peer ID, absent dropped (the replace path then drops the secret via `droppedKeys`). O3: client-supplied peer IDs are pattern-checked by the write schema; non-object refs are rejected by the schema before this runs (assumed: schema runs first, not traced). |
| `wireguardKey`, `WireGuardPublicKey` | OK for 32-byte canonical base64; schema pattern's last-character set is correct. C13. |
| `validEndpointHost`, `validEndpoint` | Bracket/IPv6/port canonical checks hold (`[1.2.3.4]:1`, `host:+80`, `host:080`, bare IPv6 rejected). C7. |
| `validateWireGuard` | OK: duplicate ID/name/ifname, enabled-only port uniqueness, zone required when enabled, masked per-peer and cross-enabled-peer prefix dedup (keeps stored `uniqueItems` true after masking), address dedup on parsed prefix. Names are schema-required non-empty, so the `name:` key cannot collide on empties. C5. |
| `canonicalizeWireGuard` | OK; defaults and sort are idempotent. Source of C1 (masking) and C3 (sort). |
| `checkWireGuardKeys`, `checkAllWireGuardKeys` | Derive on written or secret-changed interfaces; an unwritten interface whose secret changed is recorded as changed by the `held` loop in `prepareChanges`, and `canonical(d)` runs after the derive, so the derived key is stored and versioned. C11. |
| `unresolvedWireGuard`, `realizedWireGuardSecrets` | OK: both gate on enabled interface and enabled peer; a missing secret gives an empty value, which the renderer writes but the save path already refuses ("Named secret does not exist"). |
| `WireGuardInterfaces`, `WireGuardPresharedKey` | OK; read the saved head. See C4. |

### Other `internal/config`
| Function | Verdict |
|---|---|
| `prepareChangesWithCatalog` (WG branch, unresolved check, `rewrite`, key check) | OK apart from C3, C4. Replace drops no-longer-held secrets; delete drops all. |
| `heldUnresolved` | C6. |
| `rebaseValidation` (`/ifname`, `/listenPort`) | OK: picks the earliest operation with the same ifname, or same port with both enabled. |
| `owner`, `resolveReferences`, `objects`, `changeTable`, `secretKind`, `secretFields`, `heldSecrets`, `acmeSecrets` | OK. |
| `acmeView` (rewritten walk) | O5 OK: maps walk as before; arrays by index; a missing node ends as nil and is skipped. |
| `realized` (history.go) | OK for WireGuard: disabled interfaces/peers removed, names/descriptions removed, key values compared through `Secrets`. C9. |
| `KeptDeclaration` | OK for WireGuard: view state stripped, references the copy lacks marked unresolved, kind set for held ones. C9. |
| `normalizeDeclaration`, `routeTargets`, `checkResolvedReferences`, `publicSnapshot`, `viewObject` | OK. |

### `internal/render`
| Function | Verdict |
|---|---|
| `wireguards`, `taken` | OK; host link kind for a WireGuard device is `wireguard` (`ip -d` `info_kind`), so Andaru's own device is not "taken". |
| `wireguard` | Peer and route rendering OK; static-route dedup compares canonical masked strings on both sides; disabled peers add neither section nor route. C5. |
| `secretFile` | OK: file always emitted, error finding blocks the apply when the secret is absent or unresolved. |
| `wireguardListeners` | OK; named segments none of which is usable give no rule (closed). |
| `filterChains` additions | OK: `@uplinks` set is always declared; WG zone registered before the add-on conflict check. |

### `internal/generation`
| Function | Verdict |
|---|---|
| `files` (`0640`), `networkGroup` | OK; gid 0 from the runtime directory falls through to the group files. |
| `place` / `writeAtomicOwned` (replaces chown-after-rename) | O5 OK: same final owner and mode; ownership now set before the rename. |
| `wireguardOwner` | C8. |
| `changedWireGuard` | OK: computed before `place` at all four call sites; compares on-disk content with the target, so an interrupted earlier attempt is still detected; unreadable file counts as changed. |
| `settle` | OK on ordering (delete changed, reload, delete removed). See "Outside my lens". |
| `allowed`, `modeFor`, `wireguardKey` regexp | OK; same name set as the schema's `ifname` and peer ID patterns. |
| `ParseWireGuardDump`, `ReadWireGuardStatus` | OK for 5- and 9-field lines, empty output, `(none)`, peer before interface. C12. |

### `cmd/andaru`
| Function | Verdict |
|---|---|
| `wgStatusVerb`, `writeWireGuardStatus`, `realizeCommand` additions, `ctl.go` patterns | OK. Output replaces the engine's file by rename; the engine runs as root (the `addon-log` verb requires a root-owned output file), so it can read it. |

### `internal/engine`
| Function | Verdict |
|---|---|
| `ServeHTTP`, `decodeBody`, `newWireGuardKey`, `keypair` | OK. |
| `formatClientEndpoint` | Port and bracket handling OK across bare host, `host:port`, bare IPv6, `[v6]`, `[v6]:port`. C2. |
| `peerConfig` | C1, C2, C4. Audit begins before the key is read; failure recorded. |
| `statusView`, `runtime` | OK: live peers named by public key, saved enabled peers not live listed with `applied: false`. |
| routing in `api.go`, `config_api.go`, `security.go` | OK. |

### `web/src`
| Function | Verdict |
|---|---|
| `qr.ts` (all) | Checked against ISO 18004: level-L block table v1–20, alignment centres, format/version BCH, mask formulas, zigzag placement, RS generator and remainder, terminator and padding, count-indicator width. No defect found. |
| `parseList`, `nextIfname`, `nextListenPort`, `newSecretName`, `buildSecretWrite`, `peerToWrite`, `interfaceToWrite` | OK; keep-by-`{}` matches the server contract. |
| `WireGuardScreen`, `confirmDelete`, `InterfaceModal.submit` | OK. |
| `PeerModal.submit`, `generateClientKeys` | C10, C14. |
| `PeerExportModal` | C2. Placeholder replacement uses a function, so `$` in a key is safe. |
| `RoutesScreen` / `RouteModal` | O5 OK: segment routes behave as before; gateway hidden and omitted for WireGuard targets. |
| `api.ts` `requestRaw` / `requestBlob` | O5 OK: blob path unchanged. |

## 3. Outside my lens

- Concurrency: `settle` runs `networkctl delete wgN` then `networkctl reload` at once; if networkd handles the reload before the link-removal event, the unchanged `.netdev` may be skipped as already loaded and the tunnel stays down.
- Design: any peer change deletes and recreates the whole interface, dropping every peer's session.
- Security: `writeWireGuardStatus` checks the output path with `Lstat` and later renames over it (check-then-use).
- Security: the recovery copy now stores WireGuard private keys and PSKs of enabled interfaces.
- Contract: WireGuard listen port uniqueness is not checked against other UDP listeners or port forwards.
- Platform: `IPv4Forwarding=`/`IPv6Forwarding=` in `.network` need a recent systemd.

## 4. Not checked

- Tests, golden files and fixtures (`*_test.go`, `testdata/`, `*.test.ts(x)`), OpenAPI, man pages, `docs/dev/core-api.md`, `image/Containerfile`.
- Whether the write schema is validated before `prepareWireGuard` (assumed yes).
- `web/src/types.ts` field-by-field against the schema.
- Real networkd behaviour for C5 and for the delete-then-reload sequence.
- `fieldErrors` / `saveFailure` internals in `web/src/api.ts`.
