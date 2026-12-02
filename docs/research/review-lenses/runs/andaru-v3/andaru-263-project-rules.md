# andaru#263 — lens: project-rules (discovery stage)

Nothing was run. All verdicts come from reading `git diff base pr` and the surrounding code.
Paths are relative to the checkout.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | Medium | default | likely | `internal/engine/wireguard_api.go:75` (`decodeBody`) | New body decoder bypasses the engine's prescribed strict-JSON helper |
| C2 | Low | supported | sure | `internal/render/wireguard.go:137` | New finding code `SECRET_UNAVAILABLE` for a job that already has `SECRET_UNRESOLVED` |
| C3 | Medium | default | likely | `internal/render/nft_integration_linux_test.go:455`, `scripts/ci/root-tests.sh:23` | New root integration test is never selected by CI; the WireGuard filter is not tool-checked anywhere in CI |
| C4 | Low | default | sure | `image/Containerfile:44`, `scripts/ci/image-smoke.sh:35`, `scripts/ci/root-tests.sh:7` | `wireguard-tools` added to the image without the smoke check or the root-test container following |
| C5 | Low | latent | sure | `cmd/andaru/wgstatus.go:56` | Root-only ancestor check made conditional on euid, so the test can skip it |
| C6 | Low | supported | suspicion | `internal/config/wireguard.go:112` | Peer IDs are accepted from the client; rule says IDs are server-generated |
| C7 | High | supported | suspicion | `internal/config/model.go:18` (unchanged), `internal/config/model.go:375` | Document gains `vpn` while `schemaVersion` stays 4 |
| C8 | Nit | default | sure | `docs/dev/core-api.md:425`, `:490`, wire-contract table `:72-104` | Documentation statements the change makes stale |

### C1 — `decodeBody` instead of `strictJSON`

- Rule: `docs/dev/core-api.md:174` "Nulls, duplicate keys, malformed Unicode, unknown fields and non-integer numeric wire forms are rejected."
- Prescribed form: `strictJSON` (`internal/engine/backup_api.go:578`), which runs `jsonprofile.Valid(raw, false)` first. Its closest sibling, `internal/engine/pki_api.go:460,501,569,593`, uses it for every body. `decodeIdentityBody` (`identity_api.go:803`) adds the content-type and 413 handling.
- `decodeBody` uses a bare `json.NewDecoder` with `DisallowUnknownFields` only.
- Scenario: `POST /api/v1/vpn/wireguard/keypair` with `{"includePsk":null}`, or `POST …/peers/{peerId}/config` with `{"dns":null,"endpoint":null}`. Expected `400`; the decoder treats null as absent and the request succeeds.
- Also suspected, same root: duplicate keys (`{"includePsk":false,"includePsk":true}` takes the last, and that one triggers a PSK export and its audit), malformed UTF-8, depth over 32, an oversized body answered `400` instead of `413 REQUEST_TOO_LARGE`, no `Content-Type` check.
- Settles it: one request per case against the handler. Duplicate-key behaviour depends on how this Go version's `encoding/json` treats duplicates; not checked.

### C2 — `SECRET_UNAVAILABLE` duplicates `SECRET_UNRESOLVED`

- Existing form: `internal/render/pppoe.go:45` and `internal/render/addons.go:218,225` raise `SECRET_UNRESOLVED` for a secret the input does not hold.
- Consumers key on that code: `web/src/zones.ts:13` (`bindingCode` regex) and `web/src/screens/InterfacesScreen.tsx:19` (label map).
- Scenario: preview a saved version whose enabled WireGuard interface has an unresolved key (restore without secrets). The finding arrives as `SECRET_UNAVAILABLE`, which the web's binding classification does not match, so it is treated as another kind of finding than the PPPoE one for the same cause.
- Neither code is in the finding table of `docs/dev/core-api.md:433-453`; the new one adds a second undocumented name.
- Follow-on not traced: what `zones.ts` does differently for a non-binding error.

### C3 — new integration test not in the CI gate

- Rules: `scripts/ci/root-tests.sh:2-3` "A test that would skip for a missing tool fails here instead", `:19-22` names what CI runs from `render.test`; `.github/workflows/ci.yml:43` "specs guard nothing unless they run".
- `root-tests.sh:23-24` runs `render.test` with `-test.run "FilterInNamespace|NftScriptIsValid|ServiceGoldensPassTheirTools|DHCPv6GoldensPassKea|PPPoESessionInNamespaces|ProxyARPInNamespace|RoutedBlockInNamespace|ProxyNDPInNamespace"`. `TestWireGuardFilterLoads` matches none of these; the PR did not touch the script.
- `TestNftScriptIsValid` (`internal/render/nft_test.go:34-44`) globs `testdata/filter-*.links.json` only, so the new `wireguard` fixture's nft script is not passed to `nft -c` either.
- `TestNetworkdAcceptsRenderedFiles` (changed, `tools_integration_linux_test.go`) is a lab proof by the script's own comment, so "networkd creates `wgN` with its key" is not proven in CI.
- Outcome: a regression in the WireGuard zone sets or listen-port rules that nft refuses would pass CI. Only the text golden guards it.
- Weakening fact: several older tests in the same file (`TestPortForwardsInNamespace`, `TestInlineLiteralsLoad`, …) are also unselected, so the gap follows a precedent. The PR body's verification list does not claim the render integration tests ran.

### C4 — image and CI package lists not kept in step

- `image/Containerfile:44` adds `wireguard-tools`. `scripts/ci/image-smoke.sh:35` lists the packages the image must hold (`systemd-networkd kea kea-hooks unbound ppp openvpn qemu-guest-agent iputils traceroute`); `wireguard-tools` is not added.
- `internal/generation/wgstatus.go:42` hard-codes `/usr/bin/wg`. If the package drops out of the image, the status API answers 503 and no gate notices.
- `scripts/ci/root-tests.sh:7` ("against the Fedora packages the image ships") does not install it, and no test runs the real `wg show all dump`; the parser is checked only against a hand-written dump (`internal/generation/wgstatus_test.go`).
- Weakening fact: the smoke list is already not a full mirror (`ethtool`, `man-db` absent).

### C5 — euid-conditional safety check

- Rule: `docs/dev/core-api.md:729` "Production gets no permission-bypass or test-helper flag."
- `wgStatusVerb` already refuses non-root (`cmd/andaru/wgstatus.go:22`), so `if os.Geteuid() == 0 { securefs.CheckAncestors(stateDir) }` at `:56` can only be false in `TestWriteWireGuardStatus`.
- Precedent: `addonLogVerb` calls `securefs.CheckAncestors(stateDir)` unconditionally (`cmd/andaru/addon_realize.go:156`).
- Consequence today: none in production; the ancestor check is untested and one refactor away from being skipped.

### C6 — client-chosen peer IDs

- Rule: `docs/dev/core-api.md:147` "Network-object IDs are stable server-generated UUIDv4 identifiers".
- `prepareWireGuard` assigns `peer["id"]` only when absent (`internal/config/wireguard.go:112`), on create as well as replace. The new doc text says "`id` is assigned when left out".
- Uniqueness is checked per interface only (`wireguard.go:271`), so the same `wgp_…` can exist under two interfaces, and a client can reuse the ID of a deleted peer.
- Scenario: replace an interface, moving peer ID X from peer A to a new peer B with `presharedKeyRef: {}`. B inherits A's stored PSK (`wireguard.go:119-126` matches by ID).
- Settles it: whether the spec (`docs/superpowers/specs/2026-11-28-vpn-pki-acme-design.md:74`, "id (`wgp_<uuid>`)") means client-suppliable on create; whether the audit record of a PSK export (interface ID only, `wireguard_api.go:253`) needs the peer.

### C7 — additive field without a schema version

- Rule: `docs/superpowers/specs/2026-11-22-settings-across-andaru-versions-design.md:54` "What an engine can load is decided by the schema version alone." `docs/dev/core-api.md:216` says a newer-schema head "opens on a copy of the newest version this Andaru reads".
- The PR adds `declaration.VPN` and the `vpn_wireguard_changes` table; `schemaVersion` stays 4.
- Scenario: save a WireGuard interface, then roll the image back to the previous release. That engine sees schema 4, takes the head as readable, and meets an unknown `vpn` field and a `routes[].target.kind: "wireguard"` whose target it cannot resolve. Suspected outcome: the store refuses to open, rather than falling back.
- Weakening fact: `routes`, `acme` and `pki` were added the same way (`sqlite.go` `additiveDDL`), so this is the project's standing practice.
- Settles it: open a store written by `pr` with the `base` binary.

### C8 — documentation left stale by the change

- `docs/dev/core-api.md:425`: "A file marked `secret` shows `<redacted>` …; no command exports the real value." The new `POST …/peers/{peerId}/config` with `includePsk` returns a stored pre-shared key, and that key is one of those redacted files.
- `:490`: the `MANAGEMENT_REQUIRED` row says "Rules or outbound NAT are declared without `management.segment`"; `internal/render/nft.go:49` now raises it for an enabled WireGuard interface too. The new WireGuard section mentions it, the table does not.
- Wire-contract table (`:72-104`): the three new non-collection resources are absent. The table was already partial (no routes, ACME), so this is a nit.
- New WireGuard section: says `listenPort` is 1 to 65535 and omits the uniqueness among enabled interfaces that `validateWireGuard` enforces (`wireguard.go:224-230`).

## 2. Inventory

### Rules found

| ID | Rule | Source |
|---|---|---|
| R1 | Strict JSON: nulls, duplicate keys, bad Unicode, unknown fields refused | `core-api.md:174` |
| R2 | JSON responses `no-store`; diagnostics never quote secret values | `core-api.md:108` |
| R3 | Secret-bearing JSON by stdin, never argv | `core-api.md:153` |
| R4 | Empty lists are `[]`, not `null` | `core-api.md:112` |
| R5 | External tools run by fixed absolute path and argument vector, no shell, bounded | `core-api.md:114` |
| R6 | Engine writes only inside its state and runtime directories | `core-api.md:686` |
| R7 | Object IDs are server-generated UUIDv4 | `core-api.md:147` |
| R8 | An object holds only secrets of its own kind; core scope | `core-api.md:150,205` |
| R9 | User `name`/`description` never appear in a rendered file | `core-api.md:429` |
| R10 | Secret files show `<redacted>` in preview | `core-api.md:425` |
| R11 | No test-helper flag or permission bypass in production | `core-api.md:729,737` |
| R12 | Integration tests fail rather than skip; CI's tool list is explicit | `core-api.md:721`, `root-tests.sh:2-3` |
| R13 | Every status route needs its capability; OpenAPI lists every path | `system_api_test.go`, `config_integration_linux_test.go` |
| R14 | Help text and `packaging/man` agree, 80 columns | `cmd/andaru/help.go:11`, `manpage_test.go` |
| R15 | Schema version decides what loads; breaking change raises it | settings design `:17,:54` |
| R16 | CI gates: `go vet` (plain and `-tags=integration`), race, eslint `--max-warnings=0`, `tsc`, vitest, shellcheck, image smoke | `ci.yml` |
| R17 | Spec §1/§5 obligations (forbidden add-on prefixes, delete blocking, unresolved matrix, file modes) | vpn design `:89-106,:208-220` |

### Changed files against the rules

| Files | Rules applied | Verdict |
|---|---|---|
| `internal/engine/wireguard_api.go` | R1 | **Fails**: C1 |
| | R2 | Holds: `api.go:140` sets `no-store` for all; error texts carry no key; PSK only in the response body |
| | R4 | Holds: `items`, `Peers` start as empty slices |
| | R6 | Holds: temp file made in `stateDir`, removed by `defer` |
| | R13 | Holds: routes added in `security.go`; contract and capability tests extended |
| `internal/engine/{api,config_api,security,socket_linux}.go`, `openapi.json` | R13 | Holds by the extended tests; `openapi.json` content not read line by line |
| `cmd/andaru/wgstatus.go` | R5 | Holds: `/usr/bin/wg` fixed, argv, 10 s limit. Stdout unbounded, as in `realize.go:70` |
| | R6 | Holds: path must sit directly in `stateDir`, name pattern, `Lstat`, temp plus rename |
| | R11 | **Fails**: C5 |
| | R2 | Holds: parse errors give field counts only; `wg` stderr holds no key |
| `cmd/andaru/{ctl,help,realize}.go`, `packaging/man/*` | R14 | Holds on reading: help and man lines match; test not run |
| `internal/generation/wgstatus.go` | R4 | Holds: empty slices initialised; private key and PSK fields dropped |
| `internal/generation/{realize,store,ownership}.go` | R17 | `allowed`/`modeFor` give keys `0640`; chown before rename. `realize.go` body not read in depth (see Not checked) |
| `internal/config/wireguard.go` | R7 | **Suspect**: C6 |
| | R8 | Holds: `secretKind` returns `wireguard`; `heldSecrets` uses scope `core` |
| | R17 | Holds: unresolved blocks apply for enabled only (`unresolvedWireGuard`); unknown zone/segment refused, which blocks their deletion; routes check target existence |
| `internal/config/{changes,views,secrets,history,canonical,lan_closure,sqlite,schema,model,routes,acme,restore_linux}.go`, `schema.json` | R15 | **Suspect**: C7 |
| | R1 | Holds: collection goes through the existing schema path; `safePointer` field list extended |
| `internal/render/wireguard.go` | R9 | Holds: no `name`/`description` in the model struct or output |
| | R10 | Holds: `secretFile` sets `Secret: true`, redacted content |
| | prescribed finding codes | **Fails**: C2 |
| `internal/render/{nft,model,render}.go` | R17 | Holds: zone set, listen rule scoped to segments or `@uplinks` |
| `internal/render/*_test.go`, `testdata/wireguard.*` | R12, R16 | **Fails**: C3 |
| `internal/engine/wireguard_integration_linux_test.go` | R12 | Holds: no skip; `engine.test` runs unfiltered in CI |
| `internal/addon/manifest.go` (unchanged) | R17 | Holds: `wg`, `ipsec`, `ovpn` already forbidden (`:1094`) |
| `image/Containerfile` | R16 | **Fails**: C4 |
| `docs/dev/core-api.md` | consistency with code | C8 |
| `web/src/{qr,api,types,Shell}.ts(x)`, `screens/{WireGuard,Routes}Screen.tsx`, tests | R16 | No `eslint-disable`, `@ts-`, `any`, `innerHTML` in the new files; lint and `tsc` not run |
| | no new dependency | Holds: `package.json` untouched |
| shell scripts | shellcheck | None changed |

## 3. Outside my lens

- `statusView` reports a saved, enabled but unapplied peer with its *saved* endpoint, and overrides the saved `publicKey`/`listenPort` with live ones.
- PSK export audit names the interface ID only, not the peer (`wireguard_api.go:253`).
- `peerConfig` writes the server interface's own subnets as the client's `AllowedIPs` and the peer's `allowedIps` as the client `Address`.
- `heldUnresolved` for WireGuard matches by secret name across the whole interface, not by path.
- `wireguard_api.go` `runtime()` temp file `wg-status-*.json`: the random part must satisfy the helper's `[A-Za-z0-9._-]+` pattern.
- `realized()` in `history.go` replaces `d["vpn"]` with a bare array, a different shape from the stored object.

## 4. Not checked

- Nothing executed: `go vet`, Go tests, eslint, `tsc`, vitest, man-page test.
- `internal/engine/openapi.json` and `internal/config/schema.json` contents beyond ID and `ifname` patterns.
- `internal/generation/realize.go` (+162) and its tests; `internal/config/wireguard_test.go`; web screen logic and tests in depth.
- `docs/dev/core-api.md` lines 224-415 and 521-573 (backups, factory reset, DHCP sections) skimmed by heading only; `docs/dev/install-seed.md`, `release.yml`, `docs/research/*` other than `web-ui-foundation.md` not read.
- Duplicate-key behaviour of this Go version's `encoding/json` (C1) and the rollback outcome (C7).
