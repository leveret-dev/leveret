# andaru#286, lens `project-rules`: discovery report

Checkout read at branch `pr`; diff `git diff base pr`. Nothing was run (no private copy made). The pre-walk
subagent ran and its list was used as a cross-check only.

Rule sources read: `README.md`, `docs/dev/core-api.md` (whole file except lines 669-700, Inbound NAT and UPnP
examples), `.github/workflows/ci.yml`, `scripts/ci/root-tests.sh`,
`docs/superpowers/specs/2026-11-29-ddns-design.md`, `docs/superpowers/plans/2026-11-29-ddns-slice1.md`,
`docs/superpowers/specs/2026-11-22-settings-across-andaru-versions-design.md` (lines 20-72), and the conventions
of the sibling features in the code (alias feeds, ACME, OpenVPN, UPnP, notification channels).

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| C1 | hostile | likely | `internal/bus/addons.go:29-37`, `internal/addon/manifest.go:1136-1146` (both unchanged); new topics in `internal/ddns/ddns.go:24-28`, `internal/engine/events.go:67` | The two add-on bus deny lists name every credential-bearing or engine-trusted namespace (`delivery`, `alias-fetch`, `alias-result`, `acme-order`, `acme-result`) and say they mirror each other. `ddns-update` and `ddns-result` were added to the bus but to neither list. | An add-on whose manifest asks to subscribe to `ddns-update/#` passes `validateBus` and `validAddonFilter`. It can also ask to publish `ddns-result/<id>` or `ddns-update/<id>`. | The add-on reads every job, which carries the entry's resolved secrets (`Job.Secrets`: API tokens, TSIG key). With the job ID it can publish a forged result that the engine accepts (`handle` checks only `st.Pending == r.Request`), so status shows a false "published" address or a forged stop answer holds the entry. Publishing its own `ddns-update` job makes andaru-outbound send a Custom request, with `allowPrivateAddress`, to any host. | Spec, Security: "Credentials ... reach andaru-outbound only inside a job". Comment at `addons.go:27`: "Defense-in-depth mirror of internal/addon manifest bus rules". Settle: a manifest test with `ddns-update/#` in `bus.subscribe`. |
| C2 | supported | likely | `internal/config/lan_closure.go:197-203` (unchanged), `internal/reset/reset_linux.go:319` | `KeptDeclaration` turns the stored recovery copy (taken from the public view) back into a declaration. It deletes `notifications`, `pki`, `acme` and converts WireGuard and IPsec secret views to references. It does nothing for `ddns`, whose secrets in the view are `{"secret","isSet",...}` objects (`ddns_test.go:109` asserts that form). The stored schema's `secretRef` has `additionalProperties: false`. | A box has one DDNS entry. The operator runs `andaru ctl kept store-recovery`, later `andaru ctl factory-reset run`. | The recovery copy no longer decodes (`decodeBackupDocuments` fails), so the reset cannot come up on the network the operator chose. It falls back to `last-lan/`, or to console-required behind deny-all. The copy also does not hold the entries' secrets. | Same class as the bug the doc records at core-api.md line 399 ("a stored `recovery/` carried the built-in roles of the public view, which a restore refused"). Settle: `KeptDeclaration` on a view-form document with one `ddns` entry. Not checked: whether `POST /api/v1/kept/recovery` already refuses at store time (then `store-recovery` fails instead). |
| C3 | supported | likely | `internal/config/changes.go:1085-1170` (`resolveReferences`, unchanged) | Every collection that names another object resolves `@label` references of a batch here (`dhcp`, `upnp`, `routes`, `vpn.*`). There is no `ddns` case, so `ipv4.segment` and `ipv6.segment` are not resolved. | One `POST /api/v1/config/changes` creates a segment with a label and a DDNS entry whose `ipv4.segment` is `"@wan"`. | The batch is refused (the `segmentRef` pattern or "Expected a segment of this configuration"), though the same batch works for a DHCP server or UPnP. | Wire contract, core-api.md line 89: "All-or-nothing batch, including references between new objects". Plan task: registered in `changes.go` (collections, idPrefixes, object maps, paths). |
| C4 | supported | likely | `internal/engine/ddns.go:419-420`, `:505-507`, `:524`; `internal/ddns/api.go:75,133,170,226` | `outside lens`. A `forceAfter` resend that the provider answers as "already holds the address" returns `Unchanged: true`. `handle` then leaves `PublishedAt` as it was, so `stale` stays true. `handle` nudges, `due` returns 0, and `job` marks the family due again. | A Cloudflare, Hetzner, DigitalOcean or Porkbun entry with `forceAfter: 30` and an address that has not changed for 30 days. | From that day the engine publishes a job as fast as the provider answers, without end: zone lookup plus record lookup on every round. The provider's rate limit or abuse block follows, and other entries on the same token fail. | Doc: `forceAfter` "sends an unchanged address again after that long". `TestDDNSForceAfter` stops before the answer. Settle: answer the forced job with `{OK:true, Unchanged:true}` and call `schedule` again. |
| C5 | supported | likely | `internal/ddns/custom.go:119-145` (`values`, `expand`); `internal/engine/ddns.go:416` | `outside lens`. A family that has no address yet gets no `Target`, so it is absent from `all`. `expand` then replaces `{ipv4}` or `{ipv6}` with the empty string and the request is still sent. | Custom entry, `requests: combined`, URL `...?ip={ipv4}&ip6={ipv6}`, both families published. The WAN has its IPv4 lease but no delegated prefix yet (or the check service failed for IPv4). | The server receives an empty address parameter. Depending on the service it clears the record or fills it from the request's source. Status shows both families of `all` as published. | Doc: "A family with no address yet publishes nothing and keeps its record". `CheckCustom` only checks that the family is published, not that it has an address. |
| C6 | supported | likely | `internal/engine/ddns.go:266`; `internal/config/ddns.go:189` | A `host` source on a static segment takes the first static /64 that is not private. A segment whose only static /64 is unique local passes validation and never gets an address. | RFC 2136 entry for an internal DNS server, `ipv6.source: host`, on a LAN with `fd00:beef:1::1/64` only. | The entry saves, then waits forever with "the segment has no prefix yet". Nothing is published and no notice is raised. | Doc: `host` is "the LAN `segment`'s /64, static or delegated"; validation: "a segment ... has a delegated prefix or a static IPv6 /64". Only the `interface` source is documented as leaving out unique local. |
| C7 | default | likely | `internal/config/schema.go:111` (`safePointer` field list) | The list of field names that may appear in an error path gained the DDNS names, but not `secrets` (0 matches for ` secrets ` in the file), nor can it hold Custom's own secret and header names. `safePointer` stops at the first unknown token. | A write with a malformed `secrets.apiToken` (wrong type, or an unknown key inside it). | The schema error is reported at `/ddns` or `/ddns/0`... truncated before `/secrets`, so the client cannot attach it to the field. | Doc: "field details use safe request-relative JSON Pointers". Settle: POST an entry with `"secrets":{"apiToken":5}` and read `details[].path`. |
| C8 | default | sure | `web/src/notificationChannels.ts:42` (unchanged) | `knownNotificationSources` lists `engine, apply, upgrade, disk, delivery, notifications, alias`. The new source `ddns` (`internal/engine/ddns.go:33`) is not added. | An operator sets a channel's filter to chosen sources in the web UI. | `ddns` is not offered, so a channel filtered by source cannot be told to take DDNS failures from the picker. | Convention: the alias source was added there with its feature. The PR body says `web/` is unchanged on purpose (1b); the engine already raises the source in 1a. |
| C9 | default | sure | `internal/engine/ddns.go:35,547`; `web/src/Shell.tsx:79,252,313` | The notification links to `/services/ddns`, a route the web UI of this PR does not have. | Any entry fails 3 times, or gets a stop answer, before PR 1b ships. | The notification's link in the web UI, and the full URL sent to notification channels, leads to no screen. | Sibling `upnp/listen` links to a route that exists. Reach ends when 1b merges; a release cut between 1a and 1b ships the dead link. |
| C10 | supported | suspicion | `internal/engine/socket_linux.go:165,244` | The spec says the engine also reads addresses "on `andaru-prefixes.path`'s change". The coordinator is nudged only by a save and by an apply. | The provider delegates a new prefix. | A `host` AAAA follows up to 60 seconds late instead of at once. | Spec, Updates, item 1. The doc was written to match the code ("every 60 seconds, after each save and apply"), so the spec and the doc now differ. Settle: owner decides which holds. |
| C11 | supported | suspicion | `internal/config/model.go:18` (`schemaVersion = 4`, unchanged), `internal/config/schema.json:1580`, `internal/audit/model.go:21` | The collection, the secret kind `ddns` and the table `ddns_changes` are added without raising the configuration's schema version; the audit layout goes 4 to 5. | Save a DDNS entry, then `bootc rollback` to the previous image. | The older engine sees a schema-4 head it claims to read, finds the unknown key `ddns` (unknown fields are rejected) and refuses the store, instead of falling back to the newest version it reads. The older audit store refuses layout 5. | Settings design: "What an engine can load is decided by the schema version alone", and the Downgrades section. Earlier additive collections (UPnP, OpenVPN) did the same, so this may be accepted practice. Settle: open a store with a `ddns` head in the `base` build. |
| C12 | latent | suspicion | `internal/audit/migrate_v2_test.go:28-37` | The settings design, rule 1: "A change that raises a schema version adds a fixture of the previous one". Audit layout 5 adds no layout-4 fixture. The test builds a v2 table by cutting the current DDL from `'certificate.created'` to `'ddns.update'`. | A later change breaks the v4 to v5 path only. | No test opens a database as layout 4 left it, which is what every upgraded box holds. | The migration rebuilds the table the same way from any older layout, so the v2 test covers the code path; the written rule still asks for the fixture. |
| C13 | latent | likely | `internal/engine/ddns_api_test.go:23` | Test integrity. `TestDDNSAPI` builds `ddnsAPI{ddns: c}` with no audit store, so nothing asserts that Update now is audited as `ddns.update`. | A regression drops `beginAudit` or `finish` from `ddns_api.go`. | The suite stays green while the audited action the doc and OpenAPI promise is gone. | Doc and spec: "audited as `ddns.update`". Only the audit package's own table test covers the action. |
| C14 | latent | likely | `internal/ddns/rfc2136_test.go` (tests at 57, 86, 100) | Test integrity. No test covers the TCP retry on a truncated answer, nor an answer that fails TSIG as a stop answer, nor the four non-default algorithms. | A regression in `rfc2136.go:79-88`. | The documented behaviours ("over UDP and TCP when the answer is truncated", "an answer that fails TSIG" is a stop answer, five algorithms) can break unseen. | PR body claims them; spec Testing asks for RFC 2136 against the library's server. Settle: read the three tests in full (only their names were read). |
| C15 | hostile | suspicion | `internal/ddns/ddns.go:262-269` (`redact`); `internal/ddns/custom.go:193,197,205`; `internal/engine/ddns.go:549-553` | `redact` replaces only the raw value, and only when it is 3 bytes or longer. A secret is sent query-escaped in a URL, JSON-escaped in a body and base64 in basic auth. A server that echoes the request shows it in another form. | A Custom server answers a failure with the request URL in its body; the token holds `+`, `/` or `=`. | The escaped token lands in the status error, the engine and outbound journals, `ddns-state.json` and the notification's detail, which notification channels send to third parties. | Doc: "An error is the provider's answer, the entry's secrets redacted"; wire contract: "diagnostics never quote secret values". |
| C16 | default | suspicion | `internal/engine/ddns_api.go:26,53`; `internal/engine/openapi.json` (`/api/v1/status/ddns`, `/api/v1/ddns/{id}/update`) | The handlers refuse a query string (`noQuery`) and a body (`requireNoBody`). The OpenAPI operations list 200/202, 403, 404, 405 and 503 only. | `GET /api/v1/status/ddns?x=1`, or a POST with a body. | A client built from the served contract meets an answer the contract does not list. | Doc: the embedded OpenAPI document is "the implemented OpenAPI contract". Settle: read `noQuery` and `requireNoBody` for their status codes. |
| C17 | default | suspicion | `docs/dev/core-api.md:7` (unchanged), `go.mod:11` | The Build section lists what the pinned dependencies are ("a pure-Go SQLite driver, a JSON Schema 2020-12 validator and Linux syscall helpers"). `github.com/miekg/dns` is added without a word there. | A reader audits dependencies from the doc. | The doc understates what ships. | The list was already stale before this PR (gosnmp, pty, uuid, x/crypto), so this adds to an existing gap. |
| C18 | supported | suspicion | `internal/config/ddns.go:222-241` | The doc says `tsigKey` is base64. Nothing checks the value when it is saved, where sibling secrets are checked on save (WireGuard keys, OpenVPN password on one line, webhook URL). | An operator pastes a TSIG key that is not base64. | The entry saves. Every update fails with a decoding error that is not a stop answer, so it retries every 5 minutes for good and raises the notice. | Doc, Secrets bullet. Settle: what `miekg/dns` returns for a bad key, and whether a secret's value is in reach of `validateDDNS`. |
| C19 | supported | suspicion | `internal/engine/ddns.go:294-298`, `:541-565` | `outside lens`. A changed entry gets a fresh state, but its raised notification is cleared only by a success or by disabling. | An entry held by a stop answer is edited so that it now waits (its segment has no address yet). | The warning "Dynamic DNS for X is failing ... not tried again until the entry changes" stays up for an entry that changed and is no longer failing. | Doc: the notice is "cleared by the next success"; the alias sibling also clears when the source is no longer wanted. |

Candidates: 19.

## 2. Inventory: rules, and the verdict per rule

**R1. Build (core-api.md 5-16):** dependencies pinned in `go.mod`/`go.sum`; `CGO_ENABLED=0`; no binaries in
tracked directories.
- `go.mod`, `go.sum`: `miekg/dns v1.1.73` and `x/net` pinned, 4 sum lines. Holds by reading; `go mod verify`
  not run. `miekg/dns` is pure Go, so `CGO_ENABLED=0` holds. Doc list not updated: C17.
- No binary in the diff. Holds.

**R2. Wire contract (72-122):** the embedded OpenAPI is the contract; method and error rules; errors never
quote secrets; JSON `no-store`.
- `openapi.json`: four paths added, matched by `TestConfigurationHTTPContract`'s path list. Capabilities match
  `security.go` (`status.read`, `configuration.write`). Status schema matches `ddnsEntryStatus` field by field,
  `nextTry` nullable. Undocumented 400: C16.
- `ddns_api.go`: 405 with `Allow`, 404 for unknown and disabled, 202 `{"ok":true}`. Holds. Uses the shared
  `writeJSON`/`writeError`, so `no-store` holds by reuse (not opened).
- Wire-contract table: two rows added. The config rows are covered by the generic collection row, as for
  routes and VPN. Holds.
- Secrets in diagnostics: C15.
- Status routes need `status.read`: `system_api_test.go` count raised from 18 to 20, with the list in the
  message. Not a weakened assertion. Holds.

**R3. ctl contract (114):** JSON to stdout, exit codes 1 and 2, help.
- `ctl.go`: `ddns` and `ddns update ID` added; a bad ID returns `errUsage` (exit 2); envelopes `ddns` and
  `accepted` validated. `help.go` and `andaru-ctl.8` carry the same text. Holds.

**R4. Links inventory (116-122):** exactly `/usr/bin/ip -d -j address show`; fail the whole read on invalid
data; no cache.
- `links_linux.go`: three optional fields parsed, hidden from the API with `json:"-"`. The coordinator calls
  `host.ReadLinks`, no cache. Holds. Not checked against iproute2 source: the JSON names `temporary`,
  `deprecated`, `valid_life_time` rest on memory.

**R5. Saved configuration and secrets (124-195):** version-checked writes; secret kinds; unknown fields
rejected; batch rules.
- Registered in `collections`, `idPrefixes`, `objects`, `rewrite`, `owner`, `rebaseValidation`, `changeTable`,
  `changeTables`, `additiveDDL`, `heldSecrets`, `secretKind`, `secretFields`, `acmeSecrets`, `viewObject`,
  `publicSnapshot`, both secret schemas. Holds.
- Not registered in `resolveReferences`: C3. Not in `safePointer`'s list: C7. Not handled in
  `KeptDeclaration`: C2.
- "`{}` keeps, left out removes": `prepareDDNS` plus the generic prune; `TestDDNSSecrets` asserts both. Holds.
- A secret is never in a view: `acmeView` replaces each `/secrets/<name>`; test asserts the value is absent.
  Holds.

**R6. Settings that take effect when saved (199, 487):** they leave `unapplied` false.
- `history.go:558` deletes `ddns` in `realized`; test asserts it. Holds.

**R7. Settings across versions (218-226 and the design):** C11, C12.

**R8. Backups and restore (228-280):** no secrets in the default archive; a configuration-only restore marks
references unresolved.
- Generic over `heldSecrets` (`restore_linux.go:296-312`), which now lists DDNS. The engine skips an entry with
  unresolved secrets and says so in status. Holds.

**R9. Factory reset and kept copies (322-418):** C2.

**R10. How it is built / Supervision (759-776):** the engine writes only under its state and runtime
directories, opens no TCP/UDP socket, has `AF_UNIX AF_NETLINK` only.
- `ddns-state.json` under the state directory, `writeFileAtomic`, 0600. The engine makes no network call: the
  check and the providers run in andaru-outbound. Holds.
- `andaru-outbound.service`: description only; `AF_INET AF_INET6` already allowed, which covers UDP for
  RFC 2136. Holds.

**R11. Verification and CI (778-812, ci.yml, root-tests.sh):** vet, vet with the integration tag, tests, race
tests; integration tests fail instead of skipping; shellcheck list.
- No `t.Skip` in the new test files. `migrate_v2_test.go` keeps its existing root skip; it runs in the root
  suite. No shell file changed. Holds by reading. `go vet` and the tests were not run.
- Race: coordinator state is under `c.mu`; `told`, `forced`, `asked` are only touched under it. Holds by
  reading.

**R12. Audit (plan call 9):** new action in the model, the CHECK constraint, a migration, a target rule.
- All four present; migration test extended. Holds. Fixture rule: C12. API-level assertion: C13.

**R13. Bus conventions:** grants per user; consumer declared at start; add-on deny lists.
- `events.go` grants and `socket_linux.go` `Declare` added as for alias feeds. Holds. Deny lists: C1.

**R14. Notification conventions:** source, key, link, `Requires`.
- `notification/ddns`, key `ddns/<id>`, `configuration.read`. Holds. Link target: C9. Web source list: C8.

**R15. DDNS section of core-api.md (703-721) against the code, bullet by bullet:**
- Entry: providers, host name form, DuckDNS and RFC 2136 name rules, at least one family. Holds.
- Sources: holds, except the static `host` case, C6.
- Secrets: required names per provider and "only those" hold. Value form: C18.
- API providers: update in place, create with `settings.ttl`, leave a matching record, stop answers. Holds by
  reading.
- DuckDNS: IPv6 alone sends `ipv6` only; `KO` stops. Holds.
- RFC 2136: default port, TTL, algorithms, UDP then TCP, stop answers. Holds by reading; tests C14.
- Custom: methods, escaping per context, header line break, `http` gate at save and at send, "never stops".
  Holds. Empty placeholder: C5.
- Updates: 60 seconds, save and apply nudges, 3-minute job, backoff 5 s to 5 min, state file, notice. Holds.
  `forceAfter`: C4.
- Status: field list matches. Holds.

**R16. Spec and plan items not in the doc:**
- `internal/dnsapi` shared with ACME, ACME tests unchanged: no `internal/acme/*_test.go` in the diff. Holds by
  reading; not compiled.
- `shortcut:` comment for several uplinks: present at `outbound/ddns.go:26-28`. Holds.
- Read on `andaru-prefixes.path` change: C10.
- "Retried with outbound's backoff": the backoff is the engine's, as the PR body says. Deviation stated; no
  candidate.
- Engine tests the plan lists (change, restart, `forceAfter`, stop answer, backoff, notice, new hash clears a
  hold): all present by name.

**R17. Man pages and unit text:** `andaru-ctl.8`, `andaru-outbound.8`, the unit's description updated with
`help.go`. Holds.

**R18. README ("Saving and previewing never activate networking"):** DDNS changes DNS records at a provider on
save, not the box's networking. The doc states "take effect when saved", as notification channels do. Holds.

## 3. Outside my lens

- IPv6 `interface` pick does not leave out tentative or DAD-failed addresses (`engine/ddns.go:238`).
- Jobs with resolved secrets are durable in the bus log; ACME orders avoid that on purpose
  (`outbound.go:132`), deliveries do not. Which precedent applies is the owner's call.
- A job the engine counts as unanswered drops an Update now request without sending it again
  (`engine/ddns.go:320,387-389`).

## Not checked

- Nothing was compiled or run: `go vet`, the tests, `go mod verify`.
- core-api.md lines 669-700.
- `internal/dnsapi/dnsapi.go` against the removed `internal/acme/dns.go` line by line.
- `internal/config/schema.json` DDNS definitions beyond `ddnsIPv4` and `ddnsStored`.
- Test bodies in `internal/ddns/*_test.go`, `internal/outbound/outbound_test.go`, `cmd/andaru/main_test.go`
  (names only, except `TestDDNSAPI`, `TestDDNSForceAfter`, `TestDDNSSecrets`).
- The engine handler behind `POST /api/v1/kept/recovery`.
- iproute2, Cloudflare, Hetzner, DigitalOcean, Porkbun and DuckDNS documentation: provider request shapes
  were not looked up.
