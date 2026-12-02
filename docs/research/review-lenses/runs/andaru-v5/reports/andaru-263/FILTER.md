# andaru#263 — filter stage

Input: 15 lens reports (`prewalk-*` ignored), 208 numbered candidates. "Outside my lens" notes were used as
supporting evidence only and are not counted. Earlier severity ratings were ignored.

Probes ran in a private copy (`work-263-filter`, deleted afterwards): two throwaway test files
(`internal/config/zz_probe_test.go`, `internal/engine/zz_probe_test.go`), one mutation of
`internal/generation/realize.go`, and reads of the cited code. Commands:
`GOPROXY=off go test ./internal/config/ -run TestProbe -v`, `GOPROXY=off go test ./internal/engine/ -run TestProbeDecodeBody -v`,
`GOPROXY=off go test ./internal/generation/ -run WireGuard`. No lookup of systemd, WireGuard or client-app sources
was made; anything resting on their behaviour is `suspicious`. Paths are relative to the checkout, branch `pr`.

Lens keys: CVC claims-vs-code, CLN cleanup, CON concurrency, EXT external-contracts, FAIL failure-paths,
INT internal-interactions, LOG local-logic, RULE project-rules, RES resources, SEC security, SIB sibling-parity,
STATE state-consistency, TH test-honesty, TS test-soundness, UI ui-behaviour.

## 1. Findings

### Confirmed

| id | Impact | Reach | Where | Title | Lenses | Evidence |
|---|---|---|---|---|---|---|
| A1 | High | default | `internal/engine/apply_gates.go:128-132`; `internal/engine/applies_api.go:82-86`; `internal/render/wireguard.go:76-108`; `docs/dev/core-api.md:494` | The unchanged apply gate `NETDEV_CHANGE_UNSUPPORTED` refuses every apply that changes a live WireGuard `.netdev`, so a peer cannot be added, removed, disabled or edited, nor port or MTU changed, on a running interface | CLN C2, INT C1 | Read end to end. The gate refuses when a rendered path ends in `.netdev`, exists in `LiveFiles` and differs; no kind exemption. `LiveFiles` is `generation.Contents` of the whole live generation. The WireGuard `.netdev` holds `ListenPort`, `MTUBytes` and every `[WireGuardPeer]`. PR body claims "peer revocations, key rotations, and port/MTU updates take effect immediately". The `.netdev` half of `changedWireGuard` is therefore unreachable on the forward path; only `.key`/`.psk` content changes reach it. `apply_gates.go` is not in the diff; no test applies a changed interface through the gate. |
| A2 | High | hostile (`configuration.write` plus `vpn.control`, in one or two actors) | `internal/config/changes.go:621-661`, `:844-866`; `internal/config/wireguard.go:497-514`; `internal/engine/wireguard_api.go:264-275` | A peer's `presharedKeyRef` can bind the interface's private-key secret, and the PSK export then returns that private key | SEC C1 | Reproduced the write: probe created `wg0` with secret `WG0_KEY`, then replaced it with a peer carrying `"presharedKeyRef":{"secret":"WG0_KEY"}`. Output: `ACCEPTED: peer psk ref={Secret:WG0_KEY Unresolved:false}`, and the value behind the peer's reference equals the private key. Read the export: `WireGuardPresharedKey` returns `state.Secrets.Scopes["core"][ref.Secret].Value` with no ownership check, and `peerConfig` writes it as `PresharedKey = …`. The only barrier is the secret kind, which is `wireguard` for both. The same binding renders the private key into a `.psk` file. The HTTP export itself was not run. |
| A3 | High | supported (key or PSK rotation, rollback; forward peer changes are stopped earlier by A1) | `internal/generation/realize.go:392-397` (`settle`), `:603-653` (`unmet`) | A failed `networkctl delete` of a changed WireGuard device is only logged; reload runs and the apply is verified and confirmed with the old keys live | CON C2, FAIL C1, INT C6, LOG C4, RES C5, SEC C2, STATE C3 (also CVC 4b) | Read both functions. The recreate loop does `slog.Warn` on error and continues. `unmet` checks only that each `.network` is bound, `configured`, has its static addresses and DNS; nothing compares peers, keys or port. Per the code's own comment, reload alone keeps the stale keys. |
| A4 | High | supported (a failure or kill between `place` and the delete, then a retry) | `internal/generation/realize.go:330-388` (`changedWireGuard`), callers in `Activate`, `swapAndVerify`, `Rollback` | The list of devices to recreate is derived from files on disk, which `place` then overwrites; a retried apply or rollback finds no difference and never deletes the device | CON C1, FAIL C2, LOG C3, STATE C2 | Read the function: it compares `os.ReadFile(r.Root+p)` with the target bytes, and the result lives only in the caller's local variable. After A3 the same holds for a manual re-apply. Not run; no test fails the first attempt and repeats (see A21). |
| A7 | Medium | default (web UI) | `web/src/screens/WireGuardScreen.tsx:775` | Saving an interface with "allow listen port" off drops the stored `allowListenSegments`; turning it on again opens the port on every uplink | LOG C17, UI C15 | Read: `...(allowListenPort && allowListenSegments.length > 0 ? { allowListenSegments } : {})`. The server stores both fields independently. |
| A9 | Medium | default | `web/src/screens/WireGuardScreen.tsx:168`, `:994-1004`, `:1142`, `:1326`; PR body "client-only private key injection" | UI states the client private key is never sent to the appliance, yet the generator obtains it from the appliance | CVC 2, SEC C5 | Read: `generateClientKeys` calls `api.generateWireguardKeypair(true)` and takes `pair.privateKey` from the response of `POST /vpn/wireguard/keypair`. The three texts say "never sent to the appliance" / "will not be sent". True only for a key typed in by hand. |
| A10 | Medium | default | `internal/engine/wireguard_api.go:259` | The PSK export audit record targets the interface ID; the peer is not recorded | FAIL C19, LOG C18, SEC C4 | Read: `beginAudit(…, audit.ActionWireGuardPSKExported, id)` with `id` the interface. With A2 a private-key disclosure looks like a routine export. SEC C4's second half (no-op when `audits == nil`) was not checked. |
| A12 | Medium | default | `scripts/ci/root-tests.sh:22-23`; `internal/render/nft_integration_linux_test.go:454`; `internal/render/nft_test.go:42` | CI never runs `TestWireGuardFilterLoads` or the WireGuard additions to the networkd proof, against the documented "no integration cases are skipped" | RULE C1, TH C14, TS C1 (also CVC 5b) | Read: `render.test` runs with a fixed `-test.run` alternation that matches neither name, and the script was not changed. Settled the lenses' open question: `TestNftScriptIsValid` globs `testdata/filter-*.links.json` only, so the `wireguard` fixture is not even syntax-checked by `nft -c` in CI. |
| A14 | Medium | default (web UI) | `web/src/screens/WireGuardScreen.tsx:994-1004` | "Generate client keys" on an existing peer also replaces the pre-shared key | UI C13 | Read: the call always asks for a PSK (`generateWireguardKeypair(true)`) and sets `setPskMode('set')` with the new value whenever one is returned. |
| A15 | Medium | default | `internal/engine/wireguard_api.go:133-135`; `web/src/screens/WireGuardScreen.tsx:1245-1256` | With no endpoint (and no client key) the export, download and QR code carry the literal `<ENDPOINT>:port` and `<PRIVATE_KEY>`, with no warning | CVC 9, LOG C13, UI C5 | Read: `formatClientEndpoint("")` returns `<ENDPOINT>:%d`; `finalConfig` falls back to `generated.text`, and the QR is built whenever `finalConfig` is non-empty. Docs and OpenAPI do not mention the placeholder. |
| A5 | Medium | supported (rebinding by secret name through the API; the UI never does it) | `internal/config/history.go:517`, `:607-618` | `SameRealization` cannot see which pre-shared key belongs to which peer, so a swap is reported as needing no apply | CVC 3, INT C4, LOG C7, STATE C5 | Reproduced: two inputs differing only by swapped `presharedKeyRef.secret` (`X`/`Y`) with identical `Secrets`. Output: `SWAP same realization = true`. The rendered `.psk` files would differ. Private keys are covered by the derived `publicKey`. |
| A6 | Medium | supported (any peer whose allowed IPs are not one host prefix) | `internal/engine/wireguard_api.go:245-247` | The exported client `Address` is the peer's whole, masked `allowedIps` list | CVC 7, EXT C5, LOG C1, STATE C13, UI C4 | Read: `"Address = " + strings.Join(peer.AllowedIPs, ", ")`. A site-to-site peer gets the remote LAN prefix as an interface address; a peer entered as `10.200.0.2/24` is stored masked and gets the network address. |
| A13 | Medium | supported | `internal/config/wireguard.go:154-195`; PR table "strict canonical host/port validation" | Endpoint validation accepts unspecified, multicast, broadcast and loopback addresses and all-numeric non-addresses, against its own "unicast" comment | CVC 1 | Reproduced: `validEndpoint` returned `true` for `0.0.0.0:51820`, `224.0.0.1:51820`, `255.255.255.255:1`, `[::]:1`, `[ff02::1]:1`, `999.1.1.1:51820`, `127.0.0.1:1`. |
| A8 | Medium | supported / hostile | `internal/engine/wireguard_api.go:75-93` (`decodeBody`); `internal/engine/backup_api.go:578` (`strictJSON`); `docs/dev/core-api.md:173-175` | The two new POST endpoints accept nulls and duplicate keys the wire contract says are rejected; a third strict decoder instead of the existing one | RULE C2, CLN C22 | Reproduced on `POST …/keypair`: `{"includePsk":null}` returned 200, and `{"includePsk":false,"includePsk":true}` returned 200 with a PSK (last key wins). `strictJSON` runs `jsonprofile.Valid` first; `decodeBody` does not. The same decoder reads `includePsk` on the audited export. |
| A16 | Medium | latent (a `wgN` device made by something else; add-ons may not use the `wg` prefix) | `internal/render/wireguard.go:53-61` (`taken`); `internal/generation/realize.go:392-397` | A foreign kernel WireGuard device with the same name is not a collision: Andaru renders a `.netdev` for it, puts it in a zone and may `networkctl delete` it | INT C5, SEC C8 | Read: `taken` returns true only for `l.Kind != "wireguard"`. No render was run with such a link. |
| A17 | Low | default (request abandoned or engine killed mid-request) | `internal/engine/wireguard_api.go:378-394`; `cmd/andaru/wgstatus.go:51-78`; `internal/engine/pki_api.go:33`, `addon_bus.go:28` | `wg-status-*.json` and `.wg-status-*` files can be left in the state directory and nothing sweeps them; the helper re-creates an output file the engine already removed | CON C4, FAIL C10, RES C1, RES C2, SIB C4, STATE C10 (also INT C10, SEC C3) | Read: release is by `defer os.Remove` only; the helper tolerates a missing file (`os.IsNotExist`) and renames a new one into place; the only start-up sweeps in the package are for `cert-sync-*.json` and `addon-bus-tokens-*.json`. The crash case needs no assumption. The abandoned-request case assumes the transient unit outlives a killed `systemd-run --wait` (not looked up). |
| A18 | Low | default; hostile for any holder of `vpn.read` | `internal/engine/wireguard_api.go:373-395`; `internal/engine/runner_linux.go:69-85`; `web/src/screens/WireGuardScreen.tsx:60` | Every status GET starts its own root transient unit; no single flight, cache or limit, and the UI polls every 15 s per tab | CON C5, EXT C10, INT C10, RES C4, SEC C3 | Read `runtime` and `Realize`: a fresh unit name per call (`UnixNano`), up to 20 s each. Mechanism confirmed; the cost on PID 1 and the journal was not measured, which is why Impact is Low and not higher. |
| A19 | Low | default (API and `ctl` clients) | `internal/config/wireguard.go:341`, `:386-393`; `internal/config/changes.go:883-886` | Key errors found after normalisation report the peer's sorted index, not the index in the request | LOG C6, SIB C1 | Reproduced: a create with peers `[wgpB, wgpA]` and a bad PSK on the second returned `Path:/operations/0/value/peers/0/presharedKeyRef`. |
| A25 | Low | default | `web/src/screens/ZonesScreen.tsx:42-64` | The Zones screen does not count a WireGuard interface as a use of its zone, so the delete is offered and then refused generically | SIB C2 | Read `zoneUses`: segments, rules, port forwards and 1:1 NAT only. Add-on interfaces are missing too, before this change. |
| A26 | Low | default | `web/src/changes.ts:140-150`, `:181-191` | The review screen shows raw IDs for a WireGuard interface's `zone` and `allowListenSegments` and for a route's WireGuard target | INT C8, SIB C3 | Read both tables: no `vpn.wireguard` entry. `routes` is also absent, so part predates the PR. |
| A20 | Low | default | `internal/config/wireguard_test.go:268-291` (`TestWireGuardReferences`) | The zone and segment subtests pass without any WireGuard interface | CVC 6, TS C6 | Reproduced on `seededState` with no interface: both deletes return `VALIDATION_FAILED` ("Object seg_…0002 remains referenced or invalid."). The test asserts the fault code only. |
| A21 | Low | default | `internal/generation/wireguard_test.go:69-121` | The recreate tests pin only a `.key` content change; `.netdev`, `.psk` and file-count changes, a failed delete and a retry are unpinned | TH C1, CON C8 | Mutation survived: `changedWireGuard` changed to compare `.key` files only and to drop the length check; `go test ./internal/generation/ -run WireGuard` printed `ok`. |
| A22 | Low | supported | `internal/engine/wireguard_api.go:207`, `:242`; `wireguard_integration_linux_test.go:71` | No test tells the interface's `listenPort` from the literal `51820` in the export | TH C2 | Read: the only exported fixture uses `listenPort: 51820`, the same value as the literal on line 207. Mutation not run (root integration test). |
| A23 | Low | default | `internal/engine/wireguard_api_test.go:37` | The generated PSK is asserted by length only, so an all-zero key passes | TH C6 | Read: `len(got["presharedKey"]) != 44` is the whole assertion. |
| A24 | Low | default | `internal/render/nft_integration_linux_test.go:457` | The segment-scoped listen rule is asserted without its `iifname` scope | CVC 14, TS C11 | Read: `strings.Contains(out, "udp dport 51821 accept")`. The golden file does pin the scope, and this test does not run in CI (A12). |
| A27 | Low | default | `scripts/ci/image-smoke.sh:35`; `image/Containerfile:44` | The image smoke check's package list was not extended with `wireguard-tools` | RULE C3 | Read both lines. |
| A28 | Low | default | `internal/render/wireguard.go:137`; `docs/dev/core-api.md:433-453` | New finding code `SECRET_UNAVAILABLE` is not in the documented findings table | RULE C4 | `grep -rn SECRET_UNAVAILABLE docs/dev internal` finds only the renderer line. |
| A29 | Nit | default | `internal/render/model.go:304-305`; `internal/render/wireguard.go:140` | `File.Owner` is written and never read; its comment says the realizer applies it | CVC 16, CLN C1, INT C3 | `grep -rn '\.Owner\b' internal cmd` outside tests: no reader. Ownership comes from mode `0640` in `realize.go` `files()`. |

### Suspicious

Probed but not settled (6):

| id | Impact | Reach | Where | Title | Lenses | Checked / what would settle it |
|---|---|---|---|---|---|---|
| B6 | Medium | supported (restore without secrets) | `internal/engine/wireguard_api.go:238-241`; `internal/config/wireguard.go:356-383` | The export's "private key unresolved" guard tests `PublicKey == ""`, which a restore does not clear | CVC 12, STATE C6 | Read the guard and `checkWireGuardKeys`: an unresolved reference is skipped, so nothing clears or verifies `publicKey`; `WireGuardInterface` carries no unresolved flag for the private key. Not traced: that a restored document keeps `publicKey`. Settle: restore such a document and call the export. |
| B8 | Medium | default | `internal/engine/openapi.json:9637-9658` (`RenderedFile`); `internal/render/model.go:302-305`; `internal/render/wireguard.go:140-141` | The published schema forbids mode `0640` and the `owner` field that key files now carry | INT C2 | Parsed the schema: `additionalProperties: false`, `mode` enum `0644`/`0600`/`0400`. The struct emits `owner,omitempty`. Not found: the preview handler, so whether it serialises `render.File` unchanged. Settle: validate a preview of `testdata/wireguard.json`. |
| B9 | Medium | default (saved but unapplied changes; screen open during an apply) | `internal/engine/wireguard_api.go:325-370`; `web/src/screens/WireGuardScreen.tsx:350`, `:475-476` | Status is joined against the saved head, not the applied generation: a peer disabled or deleted but not yet applied reads as revoked, and a running interface removed from the saved head disappears | CON C6, STATE C8, UI C2 | Read `statusView`: it walks saved interfaces only and sets `applied: true` for any kernel peer. The UI branch that shows "Disabled" before looking at the live peer was not read. |
| B10 | Medium | supported | `internal/render/wireguard.go:66-73`, `:116`; `internal/config/routes.go:31-33` | An enabled route whose target is a disabled or name-colliding WireGuard interface renders nowhere, with no finding | FAIL C7, INT C9 | Read the renderer: `r.routes("wireguard", w.ID)` is called only inside the enabled branch. Settle: what the segment path reports for an enabled route on an unusable link (parity or regression). |
| B31 | Low | latent | `internal/config/wireguard.go:373-383` | On restore, a resolved key with an empty stored `publicKey` is refused as a mismatch | LOG C15 | Read: with `derive == false` the case `w.PublicKey != public` fires for an empty value. Not traced: whether `written`/`changed` make `value()` return true on a restore. |
| B55 | Low | hostile | `internal/engine/security.go:104-113` | `vpn.control` on the keypair and export routes is pinned by no test | TH C4 | `grep -rn VPNControl internal --include=*_test.go`: no hit. Not read: `validateRouteCapabilities` and any generic per-route enforcement test. |

Unprobed (60). Impact assumes the scenario happens.

| id | Impact | Reach | Where | Title | Lenses | What would settle it |
|---|---|---|---|---|---|---|
| B1 | High | supported (every recreate) | `internal/generation/realize.go:392-400` | `networkctl delete` followed at once by `networkctl reload` may be handled by networkd in the wrong order and leave the device absent | CON C3, EXT C3, FAIL C4, STATE C4 | networkd's reload path for the image's systemd; loop delete+reload in a namespace. |
| B2 | High | supported (key or PSK rotation) | `internal/generation/realize.go:326-397`; `internal/generation/realize_test.go:283-291` | The recreate premise is unproven on the image's systemd: whether reload re-creates a deleted device whose `.netdev` is byte-identical, and whether newer systemd updates in place (making the delete a needless outage). The test fake grants the re-creation by construction | CVC 4, EXT C4, TS C4 | On the image: `networkctl delete wg0 && networkctl reload && ip link show wg0` with an unchanged `.netdev`. The gate text in A1 states the opposite premise ("does not change an existing device"). |
| B3 | High | supported | `internal/generation/realize.go:398-412` | A device only in `from` is deleted after the reload that creates its successor, so a listen port moved by a rename or a delete-and-create collides (`EADDRINUSE`) | FAIL C3, STATE C1 | Apply a rename keeping the port on a host and read `wg show`. |
| B4 | High | supported | `internal/render/wireguard.go:100-123`; `internal/config/wireguard.go:344-347` | A peer with `0.0.0.0/0` (or a prefix covering its endpoint) and default `routeAllowedIps` installs a main-table route with no mark or policy rule | EXT C2, LOG C9, SEC C9, STATE C12 | Read confirms one `[Route] Destination=` per allowed IP, no metric. Effect on the host needs a namespace lab. |
| B5 | High | latent | `internal/generation/realize.go:182-217` | A failed `systemd-network` group lookup fails `files()` for every generation holding a key: boot, rollback and add-on verbs, not only the apply | FAIL C5, INT C7, STATE C9 | Unit ordering of the boot verb and the group's location on the image. |
| B7 | High | supported (`update-rollback`) | `internal/config/schema.json`; `internal/config/sqlite.go:76-77` | After an image rollback the older engine may refuse a saved head holding `vpn` or a `wireguard` route target | EXT C9 | How `base`'s `decodeDeclaration` treats unknown top-level properties. |
| B13 | Medium | default | `web/src/screens/WireGuardScreen.tsx:1236-1277` | A failed or outdated regeneration leaves the previous config, QR and download on screen | FAIL C15, UI C16 | Read the modal. FAIL C15's second half (QR failure with no explanation) is contradicted by RES inventory row 19, which cites a "too large" notice at `:1369`. |
| B14 | Medium | default | `internal/render/wireguard.go:110-128`; `internal/generation/realize.go:603` | The WireGuard `.network` lacks `RequiredForOnline=no` and `IPv6AcceptRA=no` that every other Andaru `.network` sets; the spec's `unmet()` change was not made | EXT C6, SIB C6, RULE C8 | The PR body records `RequiredForOnline=no` as an earlier review note the author skipped ("Spike verified `wg0` reaches `routable configured` cleanly without carrier; keeps golden diff minimal"); that is a rejection, not a disclosure, and the spike has no artefact. Boot with an interface whose setup stalls. |
| B15 | Medium | supported (IPv6-only uplink) | `internal/render/nft.go:76-80` | `@uplinks` holds only IPv4-upstream segments, so the default listen rule never matches an IPv6-only WAN | CVC 11 | Render such a declaration and read `set uplinks`. The set definition predates the PR. |
| B19 | Medium | supported | `web/src/screens/WireGuardScreen.tsx:1245-1249` | The pasted client private key is substituted into the config with no validation | SEC C6, UI C19 | The newline-injection scenario needs a multi-line value through a single-line masked input, which browsers normally strip; check the field type. A wrong key still yields a dead config. |
| B20 | Medium | latent | `internal/config/lan_closure.go:274-296` | A kept document relabels any secret a WireGuard reference names as kind `wireguard` | SEC C7 | Who can supply a kept document. |
| B35 | Medium | default | `web/src/screens/WireGuardScreen.tsx:696` | A new interface is preselected into the alphabetically first zone | UI C10 | Read the default. |
| B33 | Medium | default | `web/src/screens/WireGuardScreen.tsx:168-169`, `:1140-1144` | A generated client private key is lost without warning when the screen unmounts | UI C7 | Confirm no keep-alive of screens. |
| B11 | Medium | default | `web/src/screens/WireGuardScreen.tsx:473-496` | A loading or failed status is shown as "Not applied" and "0/N peers online" | UI C1 | Read the branch. |
| B12 | Low | supported | `web/src/screens/WireGuardScreen.tsx:191-200` | After a failed poll the last badges and counters stay, marked only by a banner | FAIL C16 | `useResource` behaviour on error. |
| B16 | Low | supported | `internal/render/wireguard.go:93-95` | Host-name endpoints depend on resolution at device set-up and are never resolved again | EXT C7 | systemd.netdev(5) `Endpoint=`. |
| B17 | Low | latent | `internal/config/wireguard.go:279`, `:391-394` | An all-zero PSK or peer public key is accepted | EXT C11 | Whether `wireguardKey` refuses zero for every caller (LOG's inventory says it does; EXT says only the private key). |
| B18 | Low | default | `internal/engine/wireguard_api.go:296` | The download name `wgN-wgp_<uuid>.conf` exceeds wg-quick's 15-character interface-name limit | EXT C1, UI C6 | Code read: the name is built as stated. The client limit rests on memory; read `wg-quick`. |
| B21 | Low | latent | `internal/config/wireguard.go:445-450`, `:511`; `internal/render/wireguard.go:135-141` | A referenced secret missing from the secrets document is treated as an empty value | FAIL C8 | Whether store invariants exclude the state. |
| B22 | Low | supported | `internal/engine/wireguard_api.go:32`; `cmd/andaru/wgstatus.go:27` | A status read may hold a request 20 s against a documented 5 s read budget | RULE C5 | Client timeouts for this route. |
| B23 | Low | supported (very many peers) | `internal/engine/wireguard_api.go:390-393`; `cmd/andaru/wgstatus.go:29` | The helper's output is unbounded and the engine's 4 MiB read cap truncates silently into a 503 | RES C3, RULE C6 | Marshal a status at the schema maxima. |
| B24 | Low | supported | `internal/generation/wgstatus.go:86` | A handshake time later than `now` counts as online | FAIL C14, LOG C16 | Read the comparison. |
| B25 | Low | supported | `internal/generation/wgstatus.go:11-13` | 180 s can be exceeded briefly on a working tunnel | RES C6 | Kernel timer constants. |
| B27 | Low | supported | `internal/config/wireguard.go:252-261` | Interface addresses are checked with `validUnicast` only, not `validLocal`; no prefix-length or overlap check | LOG C8 | Compare with segment validation. |
| B28 | Low | supported | `internal/config/wireguard.go:228-234` | The listen port is not compared with other UDP listeners or port forwards | LOG C10 | Whether a shared listener registry exists. |
| B29 | Low | supported | `web/src/screens/WireGuardScreen.tsx:1081` | The peer form's field-error pattern drops the peer index | LOG C11 | Read the pattern; compounds A19. |
| B30 | Low | latent | `cmd/andaru/wgstatus.go:45`; `internal/engine/wireguard_api.go:378` | A state directory not in clean form makes every status request fail | LOG C14 | How `stateDir` reaches both sides. |
| B32 | Low | default | `internal/config/wireguard.go` `canonicalizeWireGuard`; `WireGuardScreen.tsx:1145-1154` | An allowed IP entered as a host address is silently stored masked | UI C3 | Docs state "stored masked"; the form gives no notice. Feeds A6. |
| B34 | Low | supported | `web/src/screens/WireGuardScreen.tsx:1071-1080` | After a 412 the peer modal keeps a stale interface snapshot, so a retry cannot succeed | UI C9 | Read the modal's props. |
| B36 | Low | default | `web/src/screens/WireGuardScreen.tsx:583-586`, `:695-698` | "Add interface" works before the configuration loads; defaults come from an empty list | UI C11 | Throttle the config request. |
| B37 | Low | supported | `web/src/screens/WireGuardScreen.tsx:889-893` | An unresolved private key is labelled as stored | UI C12 | Read the label condition. |
| B38 | Low | supported | `web/src/screens/WireGuardScreen.tsx:554-576` | The status-only view shows none of the per-peer data the API returns | UI C22 | Read the branch. |
| B39 | Low | default | `web/src/screens/WireGuardScreen.tsx:446-450` | The full peer public key is reachable only through a hover `title` | UI C20 | Read. |
| B40 | Low | default | `web/src/screens/WireGuardScreen.tsx:432`, `:457-463` | The Endpoint column shows the live roaming endpoint in place of the configured one | UI C21 | Read. |
| B41 | Low | default | `web/src/screens/RoutesScreen.tsx:334-342` | Switching the target kind discards the gateway and target | UI C25 | Read. |
| B26 | Nit | supported | `internal/generation/wgstatus.go:142-160` | A bad number is reported as `unexpected N fields` | FAIL C13 | Read. |
| B42 | Nit | default | `web/src/screens/WireGuardScreen.tsx:1284-1309` | A clipboard failure is titled as a generation failure | UI C17 | Read. |
| B43 | Nit | default | `web/src/screens/WireGuardScreen.tsx:628-658` | The delete dialog changes title while closing | UI C23 | Read. |
| B44 | Nit | latent | `web/src/screens/WireGuardScreen.tsx:213-216` | The delete guard uses state, not a ref | UI C24 | Read. |
| B45 | Low | supported | `cmd/andaru/wgstatus_test.go:15-22` | As root the test depends on umask and `TMPDIR` through `CheckAncestors` | TS C2 | `sudo sh -c 'umask 002; go test ./cmd/andaru -run TestWriteWireGuardStatus'`. |
| B46 | Low | supported | `internal/generation/wireguard_test.go:126-164` | The group test's branch depends on the runner's uid, gid and `CAP_CHOWN` | TS C3 | Run rootless and as root. |
| B47 | Low | default | `internal/generation/realize_test.go:298-306` | The fake reports `wg*` as an Ethernet VLAN with a MAC | TS C5 | Which link fields the realizer reads for devices. |
| B48 | Low | latent | `internal/config/wireguard_test.go:231-239`, `:281-285` | Shallow copies of `savedState` across map-ordered subtests | TS C7 | `prepareChanges` copy discipline. |
| B49 | Low | supported | `internal/render/tools_integration_linux_test.go:141`, `:182-201` | The networkd proof runs networkd as root, so it proves nothing about `0640 root:systemd-network`; it needs a literal log line and the module within 5 s | TS C8 | Lab run; not in CI (A12). |
| B50 | Low | latent | `internal/engine/wireguard_integration_linux_test.go:132-139` | The status stand-in shares nothing with the real helper's path and file rules | TS C9 | A test joining both halves. |
| B51 | Low | default | `web/src/screens/WireGuardScreen.test.tsx:205-241` | Steps wait on the captured request body, not on the UI settling | TS C10 | Repeat with shuffle and CPU throttling. |
| B52 | Low | hostile | `internal/engine/wireguard_api.go:252-274` | Unpinned: the PSK export's audit gate (503, 403, failure record) | TH C3 | Mutate and run `TestWireGuardRoutes`. |
| B53 | Low | default | `internal/engine/wireguard_api.go:339-366` | Unpinned: `active`, `applied`, the live override and the `p.Enabled` filter of the status join | TH C5 | Same. |
| B54 | Low | default | `web/src/screens/WireGuardScreen.tsx:117`, `:144`; `WireGuardScreen.test.tsx` | Unpinned: the rewrite body that keeps other peers' PSKs (`{}`), and the screen's failure and edit paths | TH C7, UI C27 | Delete line 117 and run the file. |
| B56 | Low | supported | `internal/config/wireguard.go:88-105` | Unpinned: `publicKey` copied only while the key reference is unchanged | TH C8 | Mutation. |
| B57 | Low | supported | `internal/config/wireguard.go:358-408` | Unpinned: the restore mismatch check and re-derivation when a secret changes outside an interface write | TH C9 | Mutation. |
| B58 | Low | default | `internal/config/wireguard.go:438-454` | Unpinned: an enabled peer's PSK enters the realization input | TH C10 | Mutation. |
| B59 | Low | supported | `internal/render/wireguard.go:156-165` | Unpinned: named listen segments none of which is usable yield no rule | TH C11 | Mutation. |
| B60 | Low | default | `cmd/andaru/realize.go:94-171` | Unpinned: `wg-status` runs outside the generations lock | TH C12 | Mutation. |
| B61 | Low | default | `internal/generation/wgstatus.go:13`, `:86` | Unpinned: the 180 s threshold (tests use 100 s and 1000 s) | TH C13 | Mutation. |
| B62 | Low | default | `web/src/screens/RoutesScreen.tsx:299-470`; `RoutesScreen.test.tsx` | Unpinned: the WireGuard route target in the route editor | TH C15, SIB C5 | Read the test diff. |
| B63 | Low | supported | `internal/config/changes.go:658-660` | Unpinned: "A WireGuard key must be set or exist." | TH C16 | Mutation. |
| B64 | Low | default | `web/src/qr.test.ts:33-75` | The QR decode round trip covers version 1 only; real configs need versions 10-14 | CVC 13 | Decode a realistic config. |
| B65 | Nit | default | `internal/config/changes.go:211` | `idPrefixes` gains `vpn.wireguard.peers`, which is not a collection | CLN C20 | Callers of `NewID`. |
| B66 | Nit | default | `internal/generation/wgstatus.go:11-13` | A second "online" threshold beside the OPNsense driver's | CLN C21 | Compare the two values. |

## 2. Declinable, disclosed, refuted

Declinable (40), true and reasonable to leave:

- D1 (CVC 8, LOG C2) Client `AllowedIPs` is only the interface's subnets: read at `wireguard_api.go:277-290`; the PR calls the output a "template", though nothing documents the limit.
- D2 (CON C7, FAIL C12, STATE C7) `peerConfig` reads the head twice: narrow window, a failing client config at worst.
- D3 (CVC 10, RULE C7) `ifname` uniqueness is checked only among WireGuard interfaces at save: other derived names cannot start with `wg`, add-ons may not use the prefix, and render raises `NAME_COLLISION`. The PR body's "global" overstates it.
- D4 (EXT C8) No finding when the kernel module or `wg` is missing: the image ships both; apply fails truthfully.
- D5 (FAIL C6) No finding when no named listen segment is usable: fails closed.
- D6 (FAIL C9) Any helper failure turns the whole status into 503: the journal holds the cause.
- D7 (FAIL C11) Audit finished as success before the response is written: the conservative direction, same as the ACME sibling.
- D8 (FAIL C17) The kept copy would drop other keys under `vpn`: none exists.
- D9 (FAIL C18) `realized()` falls back silently on decode errors: the fallback is conservative.
- D10 (CVC 5) PR "Verification" names `TestContract` (no such test: grep empty) and a spike with no artefact: PR text only; the CI part is A12.
- D11 (CVC 15, CLN C13, LOG C5) `wireguardOwner` accepts any `wg` prefix: no other Andaru netdev name can start with `wg`.
- D12 (CLN C3) `changedWireGuard(set, keep)` in `Teardown` always returns nil: read at `ownership.go:221`; dead but harmless.
- D13 (CLN C4) Runtime `AllowedIPs` parsed and never read.
- D14 (CLN C5) Four exported view fields never read.
- D15 (CLN C6) Endpoint grammar written twice (`config` and `engine`).
- D16 (CLN C7) Unreachable branches in `validEndpointHost`.
- D17 (CLN C8) `formatClientEndpoint` called twice per export.
- D18 (CLN C9) `os.Geteuid() == 0` guard around `CheckAncestors` exists for the test: read at `wgstatus.go:56-60`; always true in production.
- D19 (CLN C10) Runner closure copied from `newRealizer`.
- D20 (CLN C11) Path check repeated.
- D21 (CLN C12) `networkGID` test seam: precedent `keaUID`.
- D22 (CLN C14) `acmeSecrets` and `acmeView` now serve WireGuard under ACME names.
- D23 (CLN C15, UI C26) `ipsec` branch and editor state for kinds that cannot be created.
- D24 (CLN C16) `newSecretName` copied from `AcmePanel.tsx`.
- D25 (CLN C17) Test key helper duplicated; `slicesIndex` re-implements `slices.IndexFunc`.
- D26 (CLN C18) Exported names with no production user outside their package.
- D27 (CLN C19) `ifname` pattern restated in the client, as other forms do.
- D28 (CLN C23) Second `{Secret, Unresolved}` type in `render`.
- D29 (CLN C24) A 416-line QR encoder for one modal: the stated need is zero dependencies under a strict CSP.
- D30 (RULE C9) Wire-contract resource table not extended: already incomplete for earlier modules.
- D31 (RES C7) Byte counters lose precision above 2^53.
- D32 (RES C8) The schema's maxima cannot all be saved together.
- D33 (SIB C7) `vpn.wireguard` writes need only `configuration.write`: the design document states it.
- D34 (SIB C8) The kept recovery copy holds WireGuard keys: deliberate, stated in the code comment, beside link passwords already there. File mode not checked.
- D35 (STATE C11) Peer IDs unique per interface only: no effect found.
- D36 (LOG C12) `nextIfname`/`nextListenPort` fall back to taken values when exhausted: needs 100 interfaces; the server refuses.
- D37 (UI C8) Modals close on outside click or Escape: pattern shared by other screens.
- D38 (UI C14) "Generate keypair" on an existing interface has no confirmation: clearing the field restores "keep current".
- D39 (UI C18) The exported config shows the key in clear: needed to show the config.
- D40 (TS C12) Nine small test faults with no wrong verdict named (nil `info` in messages, discarded errors, substring counts).

Disclosed: none. The PR body states no limit that covers a candidate. Its "Skipped" row on `RequiredForOnline=no` is a rejected review note (see B14). "Deletes modified `wg*` netdevs before `networkctl reload` … without disturbing untouched `wg*` tunnels" states the recreate design; several lenses noted outside their lens that every other peer on the edited interface drops, which the sentence does not mention (carried in B2).

Refuted: none in whole. Two parts were contradicted by another report and are noted in place: the "QR failure shows nothing" half of FAIL C15 (B13) and the newline path of SEC C6 (B19).

## 3. Counts

- Raw candidates: 208 (CVC 16, CLN 24, CON 8, EXT 11, FAIL 19, INT 10, LOG 18, RULE 9, RES 8, SEC 9, SIB 8, STATE 13, TH 16, TS 12, UI 27).
- Distinct after merging: 134.
- Per verdict: confirmed 28 (4 High, 11 Medium, 12 Low, 1 Nit); suspicious 66; declinable 40; disclosed 0; refuted 0.
- Unprobed: 60 (all among the suspicious; the other 6 suspicious were probed without a result).
