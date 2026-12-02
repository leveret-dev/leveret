> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Checkout: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/andaru-286` (`git diff base pr`).

1. `internal/acme/dns.go:120-121` `func Public(a) { return dnsapi.Public(a) }`: wrapper. Production has no caller (dnsapi.Public used directly in `internal/ddns/ddns.go:248`, `internal/dnsapi/dnsapi.go:51`). Only user is `internal/acme/acme_test.go:415`. Test-only export, and superseded by `dnsapi.Public`.
2. `internal/acme/dns.go:124-126` `call = dnsapi.Call`, `zones = dnsapi.Zones`, `relative = dnsapi.Relative`: package-level aliases over dnsapi. Same job as the moved code. Check whether they exist only to keep acme call sites and tests unchanged (`acme_test.go:444` uses `zones`).
3. `internal/ddns/api.go:266-271` `relativeOr` vs `internal/dnsapi` `Relative` and acme `relative` alias: same name-in-zone computation exists three ways. Check for a second copy of the "relative to zone, or apex" logic.
4. `internal/ddns/ddns.go:287` `names(host)` = host + `dnsapi.Zones(host)`: parallel to acme's `zones(fqdn)` call pattern. Check whether ddns and acme both build the candidate-zone list the same way.
5. `internal/ddns/ddns.go:95-101` `Net.Endpoints map[string]string` with comment "for tests": production seam. `ddns.Net` is built only as `&ddns.Net{HTTP: ddnsClient}` (`internal/outbound/ddns.go:84`); no production code sets `Endpoints`. Check whether tests set it and whether it duplicates `dnsapi.Endpoints`.
6. `internal/ddns/ddns.go:103-112` `endpoint()`: falls back to `dnsapi.Endpoints` then an inline `map[string]string{"duckdns": ...}` literal rebuilt on each call. Possible dead or duplicated lookup; duckdns base URL lives only here.
7. `internal/ddns/api.go` (cloudflare, hetzner, digitalocean, porkbun `Update`) vs `internal/acme/dns.go:130-230` (same four providers, TXT and record create/delete): two implementations of the same provider API calls (zone lookup, create, delete, Bearer/keys) on top of shared `dnsapi`. Check whether the DDNS upsert logic repeats what ACME already does, or the reverse.
8. `internal/ddns/api.go:253-264` `cmpErr`, `same`, `refused`, `zoneErr`, `noZone`, `apiFailed`: small helpers. Check each is used beyond its single call site and that `cmpErr` (porkbun only) is needed.
9. `internal/ddns/custom.go:95` `pfsense(s)` and `internal/ddns/custom.go:138-156` `expand`/`raw`/`bodyEscape` closures: shaping for a `{ip}` placeholder family. Check whether `pfsense` is reached by any production input or only a test.
10. `internal/ddns/rfc2136.go:27` `TSIGAlgorithms` map: check every entry is reachable from the schema (`internal/config/schema.json`) and not just a hard-coded list duplicated elsewhere.
11. `internal/config/schema.json` (+578 lines) and `internal/config/schema.go:16` `//go:embed schema.json`: check the new DDNS `$defs` are read by the validator and not duplicated by `internal/config/ddns.go:124-246` `validateDDNS` (hand-written checks for the same fields).
12. `internal/config/ddns.go:53-92` `secrets()`, `ddnsSecretFields`, `prepareDDNS`: check whether these duplicate the `secret-schema.json` change (+2 lines) or `secrets.go` (+10 lines).
13. `internal/config/secret-schema.json`, `internal/config/backup-secret-schema.json`, `internal/config/history.go:1`, `internal/config/model.go:1`, `internal/config/canonical.go:4`: one-line edits. Check each is needed: the `ddns` secret kind must match what `prepareDDNS` writes.
14. `internal/config/changes.go` (+20/-, 20 lines touched): many small edits. Check for dead branches or leftover handling of a removed kind.
15. `internal/config/views.go` (+11/-) and `internal/config/sqlite.go` (+11/-): check for a secondary path that repeats the new DDNS handling.
16. `internal/config/ddns.go:247` `decodeSettings` and `internal/engine/ddns.go:46` `ddnsBackoff`: check each has one user and no duplicate of `json` decode helpers in the package.
17. `internal/engine/ddns.go:110-140` `newDDNSCoordinator`/`run`/`load`/`save`: 663-line file; check for state fields written but never read (`ddnsEntryState`, `ddnsFamilyState`, lines 60-90).
18. `internal/engine/ddns.go:198-275` `ddnsAddresses.link`, `own`, `host`: three address lookups over the same host-link data. Check for overlap and for unused return values.
19. `internal/engine/ddns.go:622` `timePtr`: check it is not a duplicate of an existing helper in `internal/engine/`.
20. `internal/engine/ddns.go:278` `schedule` and `:379` `due`: two scheduling paths; check which one production reads.
21. `internal/engine/ddns_api.go` (`ddnsAPI.ServeHTTP`, 83 lines new) and `internal/engine/api.go:5` route add: check the route is the only entry and the handler is not also reached via `updateNow` (`ddns.go:569`).
22. `internal/engine/openapi.json` (+10/-) and `internal/engine/ddns_api.go`: check the API spec matches the handler and that the `ddns` secret view is not also declared elsewhere.
23. `internal/engine/socket_linux.go` (+16) and `internal/engine/security.go` (+6): check the new socket and security entries are not duplicate of an existing bus or grant entry.
24. `internal/engine/events.go:2` and `internal/engine/system_api_test.go:4` and `config_integration_linux_test.go:2`: small test and event touches; check they are needed.
25. `internal/outbound/outbound.go` (+48/-): `ddnsAcks`, `ddnsDone`, `ddnsSlots` mirror the existing `acks`/`aliasAcks`/`slots` pattern. Check for a copied pattern that could share code with the alias path.
26. `internal/outbound/outbound.go` removed `publicOnly`/`call`/`zones` callers in `internal/outbound/outbound_test.go` (+119/-): check tests of removed code are gone and no test helper stayed behind unused.
27. `internal/outbound/ddns.go` (+115) line 33 `d.Control = dnsapi.PublicOnly`: check the public-only dialer is not also reimplemented in `internal/outbound/outbound.go` or `internal/acme`.
28. `internal/host/links_linux.go` (+10/-): check the added field or function is read by the ddns path (engine `ddns.go:198`).
29. `cmd/andaru/ctl.go` (+23/-), `cmd/andaru/help.go` (+20/-), `cmd/andaru/help_test.go` (+1), `cmd/andaru/main_test.go` (+24): CLI and help text added for DDNS. Check help text does not describe removed options and no command is unreachable.
30. `packaging/man/andaru-ctl.8` (+21/-) and `docs/dev/core-api.md` (+21): docs for the new CLI and API. Check nothing describes the pre-change ACME DNS shape or the removed `publicOnly` behaviour.
31. `packaging/man/andaru-outbound.8` and `packaging/systemd/andaru-outbound.service` (+2/-, one line each): check the service unit change matches the new ddns consumer and that no older unit or doc still names the prior setup.
32. `internal/audit/model.go`, `internal/audit/sqlite.go`, `internal/audit/migrate_v2_test.go` (+6/+6/+17): audit kinds for DDNS. Check for a migration duplicate and no unused kind constant.
33. `internal/engine/config_api.go` (+2/-1) and `internal/config/secrets.go` (+10): check the new `"ddns"` entry in `idPrefixes`-style maps (`internal/config/canonical.go` adds `"ddns": "ddn"`) is read.
34. `go.mod` (+2) and `go.sum` (+4): new dependency. Check it is used by production code (rfc2136 uses a DNS library in `internal/ddns/rfc2136.go`), and that no other module already provides the same DNS client (`acme` may pull one in).
35. `internal/ddns/duckdns.go` (65 lines) and `internal/ddns/custom.go` (215 lines): each provider's own HTTP call and body handling. Check the shared `dnsapi.Call` is used instead of a second copy of the request code.
36. `internal/dnsapi/dnsapi.go` (new, 232 lines): new shared package. Check every symbol (`Client`, `PublicOnly`, `Call`, `Zones`, `Relative`, `Bearer`, `PorkbunKeys`) has a non-test caller; `PorkbunKeys` and `Bearer` are small and may be inlined.
37. `internal/acme/dns.go` shrinks by 216 lines: check for leftover unused helpers, error-message text, and test fixtures still expecting the removed names.
38. Generated or schema-like files to skim: `internal/config/schema.json`, `internal/engine/openapi.json`, `internal/config/secret-schema.json`: large mechanical JSON; a reviewer may skip them, but `openapi.json` must match `ddns_api.go`.

Possible defect, one line: `internal/ddns/ddns.go:103-112` builds the duckdns default in an inline map literal on every call. Likely harmless, but not a correctness bug.
