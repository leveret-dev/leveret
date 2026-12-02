> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Family A: config collections with versioned change tables (ACME accounts/orders, PKI, routes, vpn.wireguard). Closest sibling is `routes` (added most recently), then `acme.*`.

- `internal/config/changes.go` ~L194 (`collections`), L310-313 (object index), L725-734 (rewrite), L1079-1083 (`resolve` by collection; `routes` has target resolve, `vpn.wireguard` has zone + allowListenSegments), L1171-1173 (`objectKey` from index), L1232-1250 (`routes` destination-tuple dedupe vs `vpn.wireguard` ifname/listenPort dedupe): compare every `routes` special case against the WireGuard one. Routes has tuple dedupe; WireGuard has its own dedupe. Check whether the other sibling-only cases (rename/name uniqueness at ~L1215) cover both.
- `internal/config/sqlite.go` L71-75, L104, L129-132: `route_changes` vs `vpn_wireguard_changes` DDL, `changeTables`, `changeTable()`. Check the creation-identity index and that `changeTables` is used by every purge/history path.
- `internal/config/canonical.go` L177-184: WireGuard normalize vs ACME/PKI/routes normalize (sort, nil-if-empty). Check that `canonicalizeWireGuard` sorts peers the way siblings sort their children.
- `internal/config/history.go` ~L546-590 (`realized`): ACME and PKI are deleted wholesale; WireGuard is pruned by enabled flag and drops name/description/privateKeyRef. Compare with `routes` (L579-588) and ACME (L546) for how the same "not rendered" rule is applied.
- `internal/config/lan_closure.go` L204-205: `pki` and `acme` are dropped from the LAN closure copy. Check whether `vpn` / `wireguard` and `routes` are dropped or kept consistently with that rule.
- `internal/config/secrets.go` L210-216 (`heldSecrets`), L251-262 (`secretKind`), L280-281 (`secretFields`), L146 (`unresolvedWireGuard`) vs ACME (`acmeSecretFields`) and the PKI/notification branches. Check that every secret-carrying member (interface private key, peer preshared key) is covered in `heldSecrets`, `secretFields`, and `restore_linux.go` L308.
- `internal/config/views.go` L202 (`viewObject` switch), L273-285 (`publicSnapshot`), L324-336 (ACME/PKI section assembly), L382-416 (`acmeView`, now also WireGuard; peer-index traversal). Check that `acmeView` behaviour for empty or absent values matches the WireGuard branch.
- `internal/config/schema.go` L48-52 (collection map), L110 (`safePointer` field list). Both now list `vpn.wireguard`; compare with `routes` and `acme.*`.
- `internal/config/schema.json` ~L1611-1900 (`pki`/`acme` view and stored sections) and ~L3365-3500 (op enums: routes at 3365/3391/3420, vpn.wireguard at 3445/3471/3500). Check that the Stored and View `$defs` for `vpn` exist as they do for `acme` and `routes`, and that `Write` vs `Stored` vs `View` shapes agree.
- `internal/engine/openapi.json` L1193 and L1602: the collection enums list `"routes"` as the last item and do NOT contain `vpn.wireguard`. L9181 and L9381 do contain it. Verify what those two enums describe (possibly a change/op enum that should include WireGuard too).
- `internal/engine/config_api.go` ~L109-135: `pki` and `acme` have kind-keyed routes; `routes` and `vpn.wireguard` use the generic collection switch. Check the `allowed` method lists and the 404/405 behaviour for each.
- `internal/engine/security.go` L104-112: capabilities for WireGuard routes (`VPNRead`, `VPNControl`) vs ACME (`CertificatesRead`/`Manage`) and routes (`ConfigurationRead`/`Write`). Check every route in `config_api.go` has a row here, with the same HTTP method set (note `POST` on the config collection and `PUT`/`DELETE` on the object).
- `internal/engine/api.go` L113, L186-189: `wireguardAPI` dispatch sits before the `saved` config branch; compare with the `acmeAPI` dispatch just above it.
- `internal/config/wireguard.go` (515 lines, 70 `wireguard` mentions), `internal/config/wireguard_test.go`: `validateWireGuard` vs `validateRoutes` (`routes.go` L65) and `validateACME`. Check limits, error codes and message shape for the same conditions (duplicate ID, bad key, bad CIDR).
- `internal/config/routes.go` L60-70 and `internal/config/acme.go` L24-29, L111-144: the `secrets()` method and validation of each sibling for comparison with `wireguardInterface.secrets()`.

Family B: render backends and their enumerations.

- `internal/render/render.go` L52-57 (`r.wireguard()` call) vs the surrounding `virtualAddresses`, `filterChains`, `services` calls: ordering dependency with `filterChains`, which reads `r.wireguards()`.
- `internal/render/nft.go` L45-50 (`MANAGEMENT_REQUIRED` for WireGuard), L82-84 (zone map), L172 (`wireguardListeners`), L262-263 (`/vpn` nftSources) vs the `/acme` and `/pki` source handling (L258-261). Check that the other "takes effect only with management" checks in this function (the `Rules and NAT` finding, L47) apply to every case where they apply to WireGuard.
- `internal/render/model.go` L161-164 (`pki`, `acme` input sections) vs the new `vpn` section (+9 lines): check the `wireguard` field types are the same as the sibling sections.
- `internal/render/testdata/wireguard.golden`, `wireguard.json`, `wireguard.links.json`; compare with `filter-acme-http01.json` and other golden fixtures for coverage of the same paths (pkiMember, acme, routes).
- `internal/render/nft_integration_linux_test.go`, `tools_integration_linux_test.go`, `render_test.go`: which render sibling cases are pinned by tests (ACME http01 is pinned; check WireGuard listener and zone-forwarding cases are tested alike).

Family C: generation and status providers.

- `internal/generation/wgstatus.go` (94 lines) vs the ACME status path (`internal/engine/acme.go` L37, L68-85, `acmeStatusPath`): status item shape, empty-list and absent-value rules, and error reporting.
- `internal/generation/realize.go` (+162) vs the existing `realize` branches for links, PKI, ACME, and routes: check each kind of secret/file write and the cleanup path (removal of interfaces that are deleted or disabled).
- `internal/generation/store.go` (+21) and `ownership.go` (+3): ownership and store enumeration for new file kinds.
- `cmd/andaru/wgstatus.go` (79 lines) and `cmd/andaru/ctl.go` L48, L67, L~130 (`collections` list and `validObject` switch) vs `routes`. Note `ctl.go` collections list has no `acme`/`pki`/`addons` entries, so check whether `vpn/wireguard` must be there at all.
- `cmd/andaru/realize.go` (+9), `help.go` (+5), `main_test.go` (+17): check every subcommand or help list that names the other families.
- `packaging/man/andaru-ctl.8`, `andaru-realize.8`, `docs/dev/core-api.md` (+19): documentation lists of collections, status endpoints and capabilities; check they list WireGuard wherever they list routes/ACME.

Family D: web UI screens and client API.

- `web/src/Shell.tsx` L74 (title map), L237-239 (nav), L300 (screen mapping) vs `/network/routes` (L62, L227, L295) and any ACME/PKI entries. Check whether the VPN nav visibility rule (`canReadChanges || capabilities.has('vpn.read')`) matches the Routes rule and the status-only users.
- `web/src/api.ts` (+70/-), esp. ~L569-578 (`routes()`, `save`, `delete` with If-Match) vs the WireGuard client methods (keypair, peer config, status). Check that the save/delete/If-Match and error mapping are the same for each collection.
- `web/src/types.ts` L862 (`routes?: StaticRoute[]`) and +98 new types: compare with the `acme`/`pki` section types and the `vpn` section in the snapshot type.
- `web/src/screens/RoutesScreen.tsx` (+109/-) vs `WireGuardScreen.tsx` (+1386): both edit a config collection. Check empty/absent value handling, error display, validation messages, and the `onSessionLost`/`onSaved` wiring.
- `web/src/screens/RoutesScreen.test.tsx`, `WireGuardScreen.test.tsx` (324 lines), `App.test.tsx`, `AddonsScreen.test.tsx`, `netplane/screens/VlansScreen.tsx`: check which sibling screens have tests for the same behaviours.
- `web/src/qr.ts` (new, 416 lines) and `qr.test.ts`: QR export for WireGuard peer config; no sibling exists, so check whether a similar export elsewhere (ACME account, PKI PEM download) handles errors and size limits the same way.

Family E: netplane drivers (not touched by the diff, listed for the reviewer to dismiss).

- `internal/netplane/driver/opnsense/opnsense.go` L324, L553 and `pfsense/pfsense.go` L149, L377 read WireGuard status and emit `Kind: "wireguard"`. The diff does not change them. Check whether the new `/api/v1/status/vpn/wireguard` is expected to match what these drivers report.

Files a scout would skip:

- `internal/config/schema.json` (+379), `internal/engine/openapi.json` (+9/-), `internal/render/testdata/*` (golden/JSON fixtures), `web/src/qr.ts` (generated-looking, 416 lines), `docs/dev/core-api.md`, `packaging/man/*.8`, `internal/config/backup-secret-schema.json` and `secret-schema.json` (enum of secret kinds, already lists `wireguard`).

Likely defect (one line, not judged): `internal/engine/openapi.json` L1193 and L1602 enumerate collections ending in `"routes"` without `"vpn.wireguard"`, while L9181 and L9381 include it.
