# andaru#286, lens: project-rules (discovery stage)

Nothing was reproduced by running code: `github.com/miekg/dns` is not in the local module cache, so no package
that imports `internal/ddns` builds offline. All candidates come from reading. Paths are relative to the checkout.

## 1. Candidates

### C1. Add-on bus rules do not forbid the new `ddns-update/#` and `ddns-result/#` namespaces

- Impact: **High** (credential disclosure, forged results). Reach: **hostile** (an add-on whose manifest asks for
  the topic). Confidence: **likely**.
- Where: `internal/addon/manifest.go:1136-1145` and its mirror `internal/bus/addons.go:29-37` (both unchanged by
  the PR); the new topics are in `internal/ddns/ddns.go:24-27,41-42` and `internal/engine/events.go:67`.
- Rule: `docs/superpowers/specs/2026-11-27-addons-design.md:126`: "Validation rejects any `publish` or `subscribe`
  filter whose first level is `#` or `+`, and runs topic-overlap checks against all forbidden namespaces
  (`notification/#`, `delivery/#`, `alias-fetch/#`, `alias-result/#`, `config/#`, `apply/#`, `notifications/#` for
  `publish`; `notification/#`, `delivery/#`, `alias-fetch/#` for `subscribe`)". The code comment at
  `internal/bus/addons.go:27` calls the bus list a "Defense-in-depth mirror of internal/addon manifest bus rules".
  Every earlier engine-to-outbound namespace is in both lists (`delivery`, `alias-fetch`, `alias-result`,
  `acme-order`, `acme-result`).
- What is wrong: the PR adds two engine-owned namespaces and extends neither list. `validateBus` and
  `validAddonFilter` accept anything not listed.
- Scenario: an add-on manifest declares `bus.subscribe: [{"topic": "ddns-update/#"}]`. It passes
  `validateBus` and `Bus.SetClient`. `bus.Subscribe` hands every event on the filter to live subscribers, "durable
  or not" (`internal/bus/bus.go:272`). Each job carries `Secrets map[string]string` with the resolved provider
  credentials (`internal/ddns/ddns.go:44-52`: "It carries the entry's credentials"). The add-on reads Cloudflare
  tokens, TSIG keys and Custom passwords. With `bus.publish: [{"topic": "ddns-result/#"}]` it can also answer for
  outbound: `ddnsCoordinator.handle` (`internal/engine/ddns.go:456-526`) trusts any result whose `request` equals the
  pending job ID, which the same add-on learns from the job it subscribed to. A forged `ok` marks an address as
  published; a forged `stop` holds the entry and raises the notice.
- Would settle it: a manifest test with `ddns-update/#` in `subscribe` and `ddns-result/x` in `publish`, and a
  `SetClient` call with those grants; both should be refused and, as read, are accepted.

### C2. The factory-reset recovery copy is not taught about `ddns` secrets

- Impact: **High** (the stored recovery network is refused, so a factory reset falls back to `last-lan/` or
  `CONSOLE_REQUIRED`; or `kept store-recovery` itself fails). Reach: **supported** (a saved DDNS entry with a
  secret, which every non-Custom provider requires, plus a stored recovery copy). Confidence: **likely**.
- Where: `internal/config/lan_closure.go:199-205` and `:258-336` (unchanged by the PR); the new collection enters the
  public snapshot at `internal/config/views.go:293-296,361-365`.
- Rule (in-code, `lan_closure.go:199-200`): "The copy keeps the network reachable, and holds only the links'
  secrets: notification channels, whose secrets it lacks, are set up again after the recovery." Each
  secret-bearing collection is handled there by name: `notifications`, `pki` and `acme` are deleted, `vpn`
  references are rewritten to plain references ("each secret reference loses its view state, and one the copy does
  not hold ... is left unresolved"), every OpenVPN instance is dropped.
- What is wrong: `writeRecovery` (`internal/engine/config_api.go:574-595`) stores `store.ApplyInput`'s `Value`, which
  is `publicSnapshot`'s view. With this PR the view holds `ddns` entries whose `secrets` are `secretView` objects
  (`isSet`, `version`, `updatedAt`). `KeptDeclaration` neither deletes `ddns` nor rewrites its references. Its last
  step, `decodeBackupDocuments`, validates the declaration against the stored schema, where `ddnsStored.secrets`
  allows only `secretRef` (`additionalProperties: false`, so `isSet` is refused). Even if that passed, the copy's
  `Secrets` map holds no DDNS secret (`realizationInput` adds links, WireGuard, IPsec, OpenVPN and add-ons only), so
  the references would name secrets the copy lacks.
- Scenario: save one Cloudflare DDNS entry; run `andaru ctl kept store-recovery`; later run
  `andaru ctl factory-reset run`. `reset.applyCopy(recovery)` calls `config.KeptDeclaration(body)`, which returns an
  error. The reset does not come up on `recovery/`.
- Would settle it: `KeptDeclaration` on a recovery body whose declaration has a `ddns` entry with one secret.
  `cmd/andaru/kept_test.go` and the reset tests have no DDNS case.
- Note: this may belong to a correctness lens too; it is here because the surrounding code states the per-collection
  rule.

### C3. `secrets` is missing from `safePointer`'s field allowlist

- Impact: **Low**. Reach: **default** (any schema error under an entry's `secrets`). Confidence: **likely**.
- Where: `internal/config/schema.go:111`.
- Rule: `docs/dev/core-api.md:112`: "field details use safe request-relative JSON Pointers". `safePointer` stops at
  the first token that is not in its `fields` list.
- What is wrong: the PR added the DDNS field names to the list, including the secret names `apiKey`, `apiToken`,
  `secretKey` and `tsigKey`, but not `secrets`, the only parent they appear under. (`token` and `password` were
  there already.) Every DDNS schema property except `secrets` is in the list.
- Scenario: `POST /api/v1/config/ddns` with `"secrets": {"apiToken": {"secret": "bad name"}}`. The schema error's
  pointer is cut at `secrets`, so the client gets the entry's path instead of `/secrets/apiToken`. The four names
  added for this purpose are unreachable.
- Would settle it: a `refusedAt` case in `internal/config/ddns_test.go` for a malformed secret reference.

### C4. OpenAPI omits the 400 that both new engine routes return

- Impact: **Low**. Reach: **default**. Confidence: **sure** (from reading).
- Where: `internal/engine/openapi.json:8375-8376`; handler `internal/engine/ddns_api.go:26-28,52-54`.
- Rule: `docs/dev/core-api.md:74,84`: the embedded document is "the actual OpenAPI 3.1 document" and "the implemented
  OpenAPI contract". Every neighbouring operation lists `400` ("Structured failure; no secret values").
- What is wrong: `ddnsAPI.ServeHTTP` answers `400 INVALID_REQUEST` for any query string (`noQuery`) on both routes,
  and for a request body on the update (`requireNoBody`). `getDDNSStatus` lists 200, 403, 405, 503;
  `updateDDNSEntry` lists 202, 403, 404, 405, 503.
- Scenario: `GET /api/v1/status/ddns?x=1` returns 400, a status the contract does not declare.

### C5. Provider tests do not check headers exactly, against the spec's testing rule

- Impact: **Low** (test rule not met; a missing or extra header would not fail a test). Reach: **default**.
  Confidence: **sure**.
- Where: `internal/ddns/ddns_test.go:63-67`; exchanges in `internal/ddns/api_test.go`.
- Rule: `docs/superpowers/specs/2026-11-29-ddns-design.md` (Testing): "each provider is tested against an `httptest`
  server that checks the request byte for byte (path, query, headers and body)". The PR body repeats it: "check each
  request's method, path and query, headers and body exactly".
- What is wrong: `fake.serve` compares only the headers an exchange names. Most exchanges name none, including every
  write: Hetzner's `set_records` and `add_records` POSTs (`api_test.go:84,100`) do not check `Authorization`, and
  several tests (`TestCloudflareLeavesAMatchingRecord`, `TestHetznerAddsAMissingRRSetAtTheApex`,
  `TestDigitalOceanCreatesAtTheApex`) pass no secret at all. `Content-Type` on JSON bodies is not checked anywhere I
  saw.
- Scenario: a provider drops its `Authorization` header on the update request; the suite stays green.
- Related gaps against the PR body's claims, same file: no Hetzner 401/403 or unknown-zone stop test ("401 and 403,
  and a zone no account holds, are stop answers" is claimed for all four); no test of RFC 2136's TCP fallback on a
  truncated answer.

### C6. The spec's third address-reading trigger is not implemented

- Impact: **Low** (a delegated prefix change is seen up to 60 seconds late). Reach: **supported** (`host` source on
  a delegated segment). Confidence: **sure**.
- Where: `internal/engine/socket_linux.go:165,244` (nudges on save and apply only); `internal/engine/ddns.go:37`.
- Rule: `docs/superpowers/specs/2026-11-29-ddns-design.md:124-126`: "It also reads them after an apply and on
  `andaru-prefixes.path`'s change."
- What is wrong: nothing nudges the coordinator when the prefix state changes. The plan (Call 4) and the PR body
  list only the 60-second read, the save and the apply, so the plan dropped it silently; the approved spec still
  says it.

### C7. `docs/dev/core-api.md` Build paragraph not updated for the new dependency

- Impact: **Nit**. Reach: default. Confidence: sure.
- Where: `docs/dev/core-api.md:7`: "Dependencies are pinned in `go.mod`/`go.sum`: a pure-Go SQLite driver, a JSON
  Schema 2020-12 validator and Linux syscall helpers." The PR adds `github.com/miekg/dns` (and `golang.org/x/net`).
  The list was already stale at base (gosnmp, pty), so this is a weak finding.

## 2. Inventory

### Rules found

| # | Rule | Source |
|---|------|--------|
| R1 | CI gates: `go vet ./...`, `go vet -tags=integration ./...`, `go test ./...`, `go test -race ./...`, root integration suites, shellcheck and shellspec, web lint/typecheck/test/build, image build and smoke | `.github/workflows/ci.yml`, `scripts/ci/root-tests.sh` |
| R2 | The embedded OpenAPI document is the implemented contract; every route has a capability | `docs/dev/core-api.md:74,84`; `internal/engine/security.go`; `TestConfigurationHTTPContract`, `TestStatusRoutesNeedStatusRead` |
| R3 | HEAD on GET resources; 405 with `Allow`; 404 for unknown resources; shared error envelope; safe JSON Pointers; "diagnostics never quote secret values" | `docs/dev/core-api.md:112` |
| R4 | CLI: validated JSON on stdout, exit 1 on failure, exit 2 on usage; help and man pages agree | `docs/dev/core-api.md:114`; `cmd/andaru/help_test.go`, `manpage_test.go` |
| R5 | Secrets: named references, written via stdin, kinds isolate collections, unresolved after a configuration-only restore | `docs/dev/core-api.md:151-161,210,263-271` |
| R6 | A new collection is registered in schema, model, canonical form, changes, SQLite (DDL, `additiveDDL`, `changeTables`), secrets and views | plan `2026-11-29-ddns-slice1.md`, Tasks |
| R7 | `internal/ddns` is pure Go with no engine imports; ACME's tests unchanged | plan, Call 1 |
| R8 | `miekg/dns` pinned in `go.mod`; `go mod verify` passes | plan, Call 2 |
| R9 | State in `<stateDir>/ddns-state.json` via `writeFileAtomic` | plan, Call 6 |
| R10 | Multi-uplink limit said in a code comment marked `shortcut:` | plan, Call 5 |
| R11 | Audit: `ddns.update` added to the CHECK constraint with a migration | plan, Call 9 |
| R12 | Add-on bus: engine namespaces are forbidden to add-ons, in manifest validation and in the bus mirror | add-ons spec `:126`; `internal/bus/addons.go:27` |
| R13 | Kept recovery copy: each secret-bearing collection is dropped or its references rewritten | `internal/config/lan_closure.go:199-205,258-262` |
| R14 | Spec: triggers, stop answers, security (public-only guard, TLS always verified, secrets redacted from status errors) | DDNS design spec |
| R15 | Spec: testing rules (byte-for-byte provider tests, escaping per context, fake-clock engine tests) | DDNS design spec, Testing |
| R16 | Docs accompany the change: `core-api.md` section, `andaru-ctl(8)`, help text | plan, Tasks; spec, API and UI |
| R17 | Engine keeps its sandbox: no network; outbound has "the network, and nothing else" | `docs/dev/core-api.md:761,774`; `packaging/systemd/andaru-outbound.service` |

### Changed files against the rules

| File(s) | Verdict | Reason |
|---|---|---|
| `internal/engine/events.go` | R12 **violated** (C1) | Grants added for outbound; add-on forbidden lists not extended |
| `internal/config/views.go`, `lan_closure.go` (untouched) | R13 **violated** (C2) | `ddns` reaches the recovery copy in view form |
| `internal/config/schema.go` | R3 **violated** (C3); R6 met | `secrets` absent from `fields`; object schema map and `validateDDNS` registered |
| `internal/engine/openapi.json` | R2 **violated** (C4), otherwise met | Four paths added, capabilities present, collection enums extended, audit action present |
| `internal/ddns/*_test.go` | R15 **violated** (C5) | Headers checked only where named |
| `internal/engine/socket_linux.go`, `ddns.go` | R14 **violated** on one trigger (C6); R9 met | `save()` uses `writeFileAtomic` (`ddns.go:162`), mode 0600 |
| `docs/dev/core-api.md` | R16 met; nit C7 | Section and two table rows added; they match the handler (202, 404, 10 s) |
| `internal/config/{model,canonical,changes,sqlite,secrets,acme,history}.go`, `secret-schema.json`, `backup-secret-schema.json` | R6, R5 met | All sites the plan names are touched: collections, `idPrefixes`, `objects`, `rewrite`, `owner`, `rebaseValidation`, DDL + `additiveDDL` + `changeTables` + `changeTable`, `heldSecrets`, `secretKind`, `secretFields`, unresolved label, both secret-kind enums, `realized` |
| `internal/config/schema.json` | R6 met | `ddnsWrite`, `ddnsStored`, `ddnsView` present; property names cross-checked against `safePointer` (only `secrets` missing) |
| `internal/config/ddns.go` | R5 met; R7 n/a | Hash covers secret versions, not values (`:326`); `config` importing `ddns` is not forbidden by the plan (the rule is the other direction) |
| `internal/ddns/*.go`, `internal/dnsapi/dnsapi.go` | R7 met | Imports only `internal/dnsapi`; `User-Agent: andaru-outbound` as `aliasfetch.go` and `dnsapi` use |
| `internal/acme/dns.go` | R7 met | No ACME test file in the diff |
| `go.mod`, `go.sum` | R8 met by reading | Exact version pinned; `go mod verify` not run (offline) |
| `internal/outbound/ddns.go`, `outbound.go` | R10, R14, R17 met | `shortcut:` comment at `ddns.go:26-28`; `PublicOnly` control unless private; no redirects; proxy disabled; payload never logged |
| `internal/audit/{model,sqlite}.go`, `migrate_v2_test.go` | R11 met | `LayoutVersion` 5, CHECK extended, `actionRules` and `validTarget` entries, migration test extended |
| `internal/engine/security.go`, `api.go`, `config_api.go`, `ddns_api.go` | R2, R3 met except C4 | Six capability rows; 405 with `Allow`; 404 for unknown paths; audit begun before the action |
| `internal/engine/system_api_test.go`, `config_integration_linux_test.go` | R2 met | Route counts and contract paths updated |
| `cmd/andaru/ctl.go`, `help.go`, `help_test.go`, `main_test.go` | R4 met by reading | Usage errors return `errUsage`; envelopes validated; documented forms added to `TestDocumentedCtlFormsParse` |
| `packaging/man/andaru-ctl.8`, `andaru-outbound.8` | R4, R16 met by reading | Text matches `help.go` line for line |
| `packaging/systemd/andaru-outbound.service` | R17 met | Description only; `AF_INET`/`AF_INET6` already allowed, which covers RFC 2136 over UDP and TCP |
| `internal/host/links_linux.go` | R3 met | New fields are `json:"-"`, so `/api/v1/status/links` is unchanged |
| `internal/engine/ddns_test.go`, `ddns_api_test.go`, `internal/config/ddns_test.go`, `internal/outbound/outbound_test.go` | R15: not judged in depth | Named cases exist for each plan item (change, restart, `forceAfter`, stop and hash change, backoff and notice, Update now, unanswered job, sources) |
| R1 (all files) | **unexamined** | Could not run vet or tests offline |

## 3. Outside my lens

- `redact` (`internal/ddns/ddns.go:263-270`) replaces literal secret values of 3+ bytes only; an encoded form
  echoed by a provider (base64 basic auth, URL- or JSON-escaped) or a 1-2 byte secret would reach status, logs and
  the notification detail.
- The notice links to `/services/ddns` (`internal/engine/ddns.go:35`), a web route that does not exist until PR 1b.
- `updateNow` clears `Held` in memory without `save()` (`ddns.go:585-587`); and `forced`/`asked` are not persisted.
- A result for an entry whose hash changed while the job was out is still applied if `Pending` matches; `schedule`
  resets state on a hash change, so this probably cannot happen, but `handle` does not compare hashes itself.
- `job()` sets `st.LastCheck` before the publish succeeds (`ddns.go:448-450`), so a failed publish delays the next
  check by 5 minutes.
- Beginning the audit before the entry is known to exist records a `failure` event for every well-formed unknown ID.
- A DDNS entry names a segment; deleting that segment is refused only through `validateDDNS`'s reference check, with
  the error on the DDNS path.

## 4. Not checked

- No test, vet or `go mod verify` run: `github.com/miekg/dns v1.1.73` is absent from the module cache and the
  network is off limits. Man-page and help agreement (`manpage_test.go`) was compared by eye only.
- `docs/dev/core-api.md` lines 842-1033 (Debian lab qualification records) were scanned by heading and keyword, not
  read in full.
- The 578 added lines of `internal/config/schema.json` were checked by script for property names and the three
  variants, not read line by line.
- `internal/ddns/api.go`, `custom.go`, `duckdns.go`, `rfc2136.go` and `internal/dnsapi/dnsapi.go` were not read in
  full; only imports, `User-Agent` and the test harness were checked.
- C1 and C2 were not executed. C2 depends on `decodeSavedWith` validating the `ddns` entries of a kept declaration
  against the stored schema, which I inferred from the schema and did not trace through that function.
- Web (`web/`) was not examined; the PR does not change it.
