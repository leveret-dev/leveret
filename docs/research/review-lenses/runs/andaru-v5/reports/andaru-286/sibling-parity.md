# andaru#286, lens `sibling-parity`: discovery report

Pre-walk subagent ran and its list was used as a head start. One probe was run in a private copy
(`work-286-sibling-parity`, deleted afterwards): a throwaway test of `KeptDeclaration` with a DDNS entry (C1).
Nothing else was executed; every other verdict is from reading.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| C1 | default (any box with a DDNS entry) | likely (probe run) | `internal/config/lan_closure.go:197-345` (`KeptDeclaration`, kind `""`), fed by `internal/engine/config_api.go:574` (`writeRecovery`) and `internal/config/views.go:293,361` | The recovery copy is built from the public view, which now carries `ddns` with each secret in view form (`isSet`, `version`, `updatedAt`). `KeptDeclaration` deletes `notifications`, `pki`, `acme`, and rewrites WireGuard/IPsec references to bare or `unresolved` references, and drops OpenVPN. It does nothing for `ddns`. | Save one DDNS entry. The engine stores `recovery`. Later a reset that keeps the recovery copy calls `config.KeptDeclaration` (`internal/reset/reset_linux.go:319`). | The kept copy is refused (`VALIDATION_FAILED`): the reset cannot restore the recovery network on any box that has a DDNS entry. | Probe: `KeptDeclaration` on a fixture with `ddns[0].secrets.apiToken = {"secret","isSet","version","updatedAt"}` returned `VALIDATION_FAILED`; the same entry with a bare `{"secret"}` reference passed. Siblings each have a test (`TestKeptRecoveryDropsOpenVPN`, the WireGuard and notification ones); DDNS has none. To settle: run `writeRecovery` output of a store with a DDNS entry through `KeptDeclaration`. |
| C2 | default | likely | `internal/config/lan_closure.go` (same block), `internal/config/ddns.go:291-330` | Even with a bare reference, the copy holds only link secrets, so a DDNS reference survives without its value and without `unresolved: true`. The probe showed `ValidateBackupDocuments` accepts it. WireGuard/IPsec references in the same spot get `unresolved` when the copy lacks the secret. | Fix C1 by stripping view state only; restore the copy. | `ddnsEntriesOf` resolves the missing secret to `""`, `Unresolved` stays empty, the engine sends jobs with empty credentials, the provider answers 401, the entry is held and a notification is raised. `due()`'s `len(e.Unresolved) > 0` guard never fires. | Follows from `reference()` in `lan_closure.go:276-287` being applied to WireGuard and IPsec only. Depends on how C1 is fixed. |
| C3 | default | sure (by reading; documented) | `internal/engine/ddns.go:314` (`c.publish(ddns.Topic(e.ID), payload, true)`), `internal/engine/socket_linux.go:185`, `internal/outbound/outbound.go:129` | A DDNS job carries the entry's credentials (`Job.Secrets`) and is published durable through a durable consumer, so it is written to the bus's SQLite log. The sibling that carries credentials, the ACME order, is deliberately not a consumer: `outbound.go:132` "an order carries credentials, so it is never in the bus's log", `acme.go:28`. | Any update of any entry. | API tokens, TSIG keys and Custom passwords are stored in clear in the bus log, each time a job is published (every address change, every 5-minute check, every retry), for as long as the log keeps events. They also leave the secrets store's protection and any backup/wipe handling it has. | `docs/dev/core-api.md:719` says "publishes a durable job with the entry's settings and secrets", so it is deliberate, yet it contradicts the rule the sibling states. The engine already re-asks an unanswered job after 3 minutes, so durability buys little. To settle: read the bus log's retention and file mode. |
| C4 | supported | likely | `internal/ddns/custom.go:106-114,128-134` vs `internal/ddns/duckdns.go:240-245`; `internal/engine/ddns.go:416` | The two "one request for every family" members differ on a family that has no address. DuckDNS omits the parameter. Custom `combined` expands `{ipv4}`/`{ipv6}` from `values`, where a missing family is `""`. The engine leaves a waiting family out of the job (`fs.Waiting != ""` → `continue`), and `Run` leaves a family out of `all` when its check fails. | Custom entry, `requests: combined`, URL `…?ip={ipv4}&ip6={ipv6}`, both families published. IPv6 uplink has no address yet (or the IPv4 check service is down). IPv4 changes. | The request goes out with `ip6=` empty. Depending on the provider it clears the AAAA record, sets it from the request's source, or fails; the IPv4 outcome is reported `OK` either way. Same for `perFamily` when a template names the other family's placeholder (CheckCustom allows `{ipv6}` in an IPv4 request). | `CheckCustom` only checks that the family is published, not that it has an address at run time. Settle with a `customSend` test where `all` lacks one family. |
| C5 | supported | sure (by reading) | `internal/ddns/custom.go:197-199`, `internal/ddns/duckdns.go:272-273` vs `internal/ddns/api.go:31-37` | Same condition, different result. Cloudflare/Hetzner/DigitalOcean (and RFC 2136 NOTAUTH/REFUSED) treat refused credentials as a stop answer. Custom never returns `Stop`, whatever the status (401, 403). DuckDNS stops only on body `KO`, not on a non-200 status. | Custom entry with a wrong bearer token; the provider answers 401. | The entry retries every 5 minutes forever with bad credentials (dyn-style providers ban clients for this, "abuse"), instead of holding until the entry changes. The PR body lists "401 and 403 are stop answers" only for the four API providers, so this may be intended; not stated for Custom. | Obligation 4. |
| C6 | supported | likely | `internal/ddns/api.go:214-250` (Porkbun find/edit/create) | `apiFailed(..., status, cmpErr(err))` decides stop from the HTTP status. Porkbun reports failures as HTTP 200 with `status: "ERROR"` or as HTTP 400; neither is 401/403, so a key that lost DNS-edit rights, or API access switched off for the domain after the zone lookup passed, is never a stop answer. `PorkbunDomain` also treats 400 as "next zone", so bad keys end as "no domain holds X, or the API keys are not valid" only when every candidate zone answers 400. | Porkbun key valid for retrieve but refused on edit; or `PorkbunDomain` gets a 403 on the first name for a subdomain it does not own while the parent would have answered. | Endless retries for a refusal (as C5), or a hold for the wrong reason. | Rests on memory of Porkbun's API (400 + `"status":"ERROR"` for invalid keys). No bad-credentials test for Porkbun. |
| C7 | supported | sure (by reading) | `internal/ddns/api.go:72-83` (Cloudflare), `:167-178` (DigitalOcean), `:223-239` (Porkbun) vs `:131-138` (Hetzner) | Several records under one name are handled differently. Hetzner: unchanged only when the set is exactly one matching record, else `set_records` replaces all. Cloudflare/DigitalOcean: unchanged when any record matches (stale siblings stay); otherwise PATCH only `Result[0]`. Porkbun: unchanged when any matches; otherwise `editByNameType` rewrites every record. | Name with two A records (old round-robin, or a duplicate created by hand): `198.51.100.1` and `198.51.100.2`. New address `203.0.113.9`. | Cloudflare/DO: one record updated, the other keeps a dead address forever and is reported `OK`. If one already matches, the stale one is never touched and the result is `unchanged`. Hetzner and Porkbun converge to one address. | Obligations 2 and 4. Also Cloudflare/DO list calls read the first page only. |
| C8 | supported | suspicion | `internal/config/schema.json:7794-7818` (`ddnsAPISettings`, `ddnsCloudflareSettings`: `ttl` 1..86400), `internal/ddns/api.go:86,122,181,242` | One `ttl` range for four providers whose limits differ, and an absent `ttl` means something different per member: Cloudflare `1` (automatic), Porkbun `"600"`, Hetzner/DigitalOcean the provider default; RFC 2136 `300`. | `ttl: 30` on Cloudflare (valid: 1 or 60+), `ttl: 60` on Porkbun (minimum 600), `ttl: 10` on DigitalOcean (minimum 30). | The save is accepted; the create is rejected by the provider with a 4xx that is not a stop answer, so the entry fails and retries forever with a notification; or the provider silently clamps. | Provider minimums rest on memory. Settle against each provider's API reference. Docs line `core-api.md:715` is where a per-provider statement would go. |
| C9 | supported | likely | `internal/engine/ddns.go:230-244` (`own`) | The two families pick their address by different rules. IPv6 skips temporary, deprecated and private (ULA) addresses. IPv4 returns the first address of kernel scope `global`, which includes RFC 1918 and CGNAT (100.64/10) addresses. The check path, by contrast, refuses a non-public answer (`ddns.go:248`). | `ipv4.source: interface` on an uplink behind the ISP's CGNAT or a modem doing NAT (192.168.1.x on WAN). | The A record is published as `192.168.1.x` / `100.64.x.y` and reported `published`. No `waiting` reason, no hint to use `check`. Also "first" depends on kernel order when the uplink has a virtual address (CARP/VIP) as well. | PR body says "IPv4: the first global address", so the pick is as designed; the asymmetry with IPv6 and with `check` is the candidate. |
| C10 | supported | sure (by reading) | `internal/config/ddns.go:189-190` vs `internal/engine/ddns.go:266-271` | Validation and run time disagree on a static /64. Validation accepts a `host` source on a LAN segment with any static /64 (`len(ddnsStatic64(s)) == 0`). The engine uses only a non-private one (`!p.Addr().IsPrivate()`). The delegated branch has no such split. | LAN segment with only `fd00:1::1/64` static; entry `ipv6.source: host`. | The save succeeds, then the family shows `waiting: "the segment has no prefix yet"` forever. No failure count, no notification. | Either validation should refuse a ULA-only segment or the status should say why. |
| C11 | supported | sure (by reading) | `internal/config/changes.go:1086-1170` (`resolveReferences`) | No `case "ddns"`. Every sibling collection that names a segment resolves `@label` references to objects created in the same batch (`dhcp`, `virtualAddresses`, `upnp`, `vpn.ipsec`, `vpn.wireguard`, `vpn.openvpn`). `ddns.ipv4.segment` / `ddns.ipv6.segment` are nested one level and are not resolved. | One change batch creates a segment with `localId: "wan2"` and a DDNS entry with `"ipv4": {"segment": "@wan2", …}`. | The batch is refused (the schema's `segmentRef` pattern or "Expected a segment of this configuration"), although the same batch shape works for every sibling. A UI (slice 1b) that creates an uplink and its DDNS entry together would hit it. | Found by the pre-walk; I read the switch and confirm the case is absent. Not run. |
| C12 | supported | suspicion | `internal/config/changes.go:952`, `internal/config/restore_linux.go:328` | Siblings that hold credentials refuse an empty one at write and at restore (`checkOpenVPNSecrets`, `checkIPsecSecrets`, WireGuard/PKI key checks). DDNS has no counterpart: `secretWrite.set` has `maxLength` only, so `"set": ""` is accepted. RFC 2136's `tsigKey` must be base64 and is not checked either (PKI/WireGuard keys are parsed at save). | Create an entry with `"apiToken": {"secret": "X", "set": ""}`, or a `tsigKey` that is not base64. | Saved without complaint; first update fails at the provider (401 → held) or in `miekg/dns` (a base64 error, retried forever as a non-stop failure). The error appears only in status/notification, not at the field. | Settle with a `prepareChanges` test using an empty `set`. |
| C13 | supported | likely | `internal/ddns/rfc2136.go:38-95` vs every other member | RFC 2136 is the only member that takes no `Net`: no test seam, no public-only guard (stated: "usually on the LAN"), but also no family binding and no `Local`. Its `server` may be a host name; the UPDATE for the A record may travel over IPv6 and the reverse, and it never leaves "from the uplink's address". Custom `perFamily` and the checks do bind. Also no "unchanged" detection: every due send rewrites the RRset (others answer `Unchanged`). | Entry on WAN2 of a multi-uplink box, server reachable through both. | Not wrong by itself (the address is explicit in the UPDATE), but `forceAfter`/status semantics differ: RFC 2136 never reports `unchanged`. Low consequence; listed for completeness. | Stated reason covers the guard only. |
| C14 | hostile / supported | suspicion, outside lens | `internal/ddns/ddns.go:263-270` (`redact`), `internal/ddns/custom.go:198,202` | `redact` replaces only the raw secret value. Custom sends secrets URL-escaped, JSON-escaped, or as base64 Basic auth; an endpoint that echoes the request in its answer returns the encoded form, which `snippet(answer)` puts in the error unredacted. Secrets shorter than 3 bytes are never redacted. | Custom provider whose error body echoes the query string (`?token=a%2Fb…`). | The token, in encoded form, lands in `ddns-state.json`, the status API (`status.read`), the notification and outbound's log. | Not probed. |
| C15 | supported | suspicion, outside lens | `internal/ddns/rfc2136.go:60,76`, `internal/config/ddns.go:237` | `keyName` is validated after lowercasing but sent as written. `miekg/dns` looks TSIG secrets up by the name in the message; a server answering with the canonical (lowercase) key name would miss the map → `dns.ErrSecret` → reported as a stop answer "not signed with the key". | `keyName: "DDNS-Key"`. | Entry held with a misleading error although the update was applied. | Rests on memory of miekg v1.1.73's lookup; settle by reading `client.go`/`tsig.go` or a test with an upper-case key name. |
| C16 | default | sure (by reading) | `internal/ddns/api_test.go`, `internal/ddns/custom_test.go`, `internal/ddns/rfc2136_test.go` | Members are not tested alike (obligation 5). See the grid in §2: bad-credentials stop is pinned for Cloudflare and DigitalOcean only; unknown zone for Cloudflare and Porkbun only; "leaves a matching record" for Cloudflare only; IPv6/AAAA path for none of Hetzner/DigitalOcean/Porkbun beyond what a shared test covers; non-apex name for Hetzner create, DigitalOcean create and Porkbun create is untested (all three create tests are "at the apex"); RFC 2136 TCP fallback, the four non-default TSIG algorithms and NOTZONE/REFUSED are untested; DuckDNS `KO` (stop) and non-200 are untested; Custom `basic` auth, PUT/PATCH, `allowPrivateAddress` and `contains` with a placeholder are untested. | A regression in an unpinned member. | It ships green. C6 and C7 live exactly in unpinned cells. | Test names listed from the files; bodies of the shared tests in `ddns_test.go` were not read line by line. |
| C17 | supported | suspicion | `internal/config/schema.json:7595-7672`, `internal/config/ddns.go:155-196`, `internal/ddns/ddns.go:38` | The two families' sources are not the same set: IPv4 `interface`/`check`, IPv6 `interface`/`host`. No IPv6 `check` (schema refuses `source: check` and `service` under `ipv6`), though `Run`, `check`, `familyOf` and `validateDDNS` all handle an IPv6 check generically. `CheckServices` are IPv4 only. | Box behind NPTv6 or with a ULA-only uplink wants the public IPv6. | Cannot be configured; the generic code for it is unreachable and untested. May be the design; not stated in the PR body. | Read the design spec to settle. |

## 2. Inventory

### Family A: DDNS providers (7 members)

Enumerations: `ddns.providers` (`ddns.go:121`, all 7), `dnsapi.Endpoints` (4 API providers) + inline DuckDNS default
(`ddns.go:110`; custom and rfc2136 have none, by nature), `config.ddnsSecretsOf` (6; custom handled by `CheckCustom`),
schema `provider` enum (7) and the 7 `if/then` settings branches, `safePointer` field list (settings and secret names
added), `docs/dev/core-api.md:714-715` (7), tests. Obligation 1 holds: every member is in every list that applies.

| Job | custom | rfc2136 | duckdns | cloudflare | hetzner | digitalocean | porkbun |
|---|---|---|---|---|---|---|---|
| Settings validated at save | schema + `CheckCustom` | schema + Go (server, zone, keyName) | schema: none allowed | schema only | schema only | schema only | schema only |
| Settings decode failure at run | non-stop | non-stop | n/a | ignored (zero value) | ignored | ignored | ignored |
| Secrets required / extra refused | by `auth`; extras allowed (stated) | `tsigKey` | `token` | `apiToken` | `apiToken` | `apiToken` | `apiKey`,`secretKey` |
| Empty / malformed secret refused | no (C12) | no (C12) | no | no | no | no | no |
| Public-only dial | yes unless `allowPrivateAddress` | no (stated) | yes | yes | yes | yes | yes |
| Family / source-address binding | perFamily only | none (C13) | none (address explicit) | none | none | none | none |
| Bad credentials → stop | never (C5) | NOTAUTH/REFUSED/TSIG | body `KO` only (C5) | 401/403 | 401/403 | 401/403 | "no domain" only (C6) |
| Unknown zone/name → stop | never | NOTZONE | `KO` | yes | yes | yes | yes |
| Unchanged detection | none | none (C13) | none | any record matches (C7) | exactly one record | any record matches (C7) | any record matches |
| Several records | n/a | RRset replaced | n/a | first only (C7) | all replaced | first only (C7) | all edited |
| Missing family in a joint request | sends empty (C4) | n/a | omits parameter | n/a | n/a | n/a | n/a |
| TTL when unset / range | n/a | 300 / 1..86400 | n/a | 1 (auto) / 1..86400 (C8) | provider / 1..86400 | provider / 1..86400 | 600 / 1..86400 (C8) |
| Existing record keeps its fields | n/a | no, TTL rewritten | n/a | yes (PATCH content) | yes | yes | TTL re-sent explicitly |
| Errors hold no secret | `unwrapURL` + `redact` (C14) | `redact` | `unwrapURL` | `dnsapi.Call` | same | same | same (keys in body) |
| Tested: update / create | yes / n/a | yes | yes | yes / yes | yes / apex only | yes / apex only | yes / apex only |
| Tested: stop on bad credentials | no | yes | no | yes | no | yes | no |
| Tested: unchanged | n/a | n/a | n/a | yes | no | no | no |

Obligation 3: the `dnsapi` zone lookups are shared with ACME rather than copied, so both users get the same code.
The move is behaviour-preserving as far as the diff shows (`acme/dns.go` keeps `providerClient`'s rule through
`dnsapi.Client`). Holds. DDNS does not use `dnsapi.Client` but `outbound.ddnsClient`, a second implementation of the
same guard (public-only `Control`, `Proxy = nil`, no redirects, 30 s timeout): read side by side, equivalent.

### Family B: config collections (ddns beside links … vpn.openvpn, upnp)

| Enumeration site | ddns present | Verdict |
|---|---|---|
| `collections`, `idPrefixes`, `objects()`, `rewrite`, `owner`, `rebaseValidation` (`changes.go`) | yes | holds |
| `resolveReferences` (`changes.go:1086`) | no | C11 |
| write-time secret checks (`changes.go:952`), restore checks (`restore_linux.go:328`) | no | C12 |
| unresolved-secret label (`changes.go:696`) | yes | holds |
| `prepare*` hook (`changes.go:659`) | yes (`{}` keeps the stored secret) | holds; sibling `prepareOpenVPN` equivalent |
| `schemas` map, `decodeDeclaration` validators, `safePointer` (`schema.go`) | yes | holds |
| `normalizeDeclaration` (`canonical.go:201`) | yes (sort, nil when empty) | holds |
| `heldSecrets`, `secretKind`, `secretFields` (`secrets.go`), both secret schemas' `kind` enum | yes | holds |
| `acmeSecrets` (`acme.go:154`), `viewObject`, `publicSnapshot` (`views.go`) | yes | holds |
| `additiveDDL`, `changeTables`, `changeTable` (`sqlite.go`) | yes | holds |
| `realized` (`history.go:558`) | deleted on purpose (stated) | holds; a save of a DDNS entry does not make the configuration "unapplied" |
| `KeptDeclaration` recovery copy (`lan_closure.go`) | no | C1, C2 |
| `managementLAN` lan-closure copy | not carried (copy holds management segment only) | holds |
| engine `config_api.go:136` route list, `security.go`, `openapi.json` | yes | holds (routes in `security.go` all appear in the spec by grep count; bodies not compared field by field) |
| `cmd/andaru/ctl.go` collections, validity switch, status, `help.go`, man page | yes | holds |
| web UI (`web/src/api.ts`, screens, types) | no | stated: slice 1b |

### Family C: bus jobs handled by andaru-outbound (delivery, alias-fetch, acme-order, ddns-update)

| Job | alias-fetch | acme-order | ddns-update |
|---|---|---|---|
| Grants in `busGrants` | yes | yes | yes |
| Declared at engine start | yes | n/a (subscribe) | yes |
| Carries credentials | no | yes | yes |
| Durable in the bus log | yes | no, on purpose | yes (C3) |
| Gap handling, in-order ack | yes | n/a | yes, same pattern |
| Concurrency limit | `maxFetches` | 1 + 2 slots | `maxUpdates` = 4 |
| Payload never logged | n/a | yes | yes (`handleDDNS` logs topic/seq only) |
| Publish failure ends the session | `aliasFailed` | n/a | reuses `aliasFailed` channel: same effect |

### Family D: address families and sources

| Job | IPv4 | IPv6 |
|---|---|---|
| Sources in schema | interface, check | interface, host (C17) |
| Own-address pick | first kernel-global, private allowed (C9) | stable, non-deprecated, non-ULA, longest lifetime |
| Check answer must be public and of the family | yes | yes (code), unreachable (C17) |
| Host source: static vs delegated /64 | n/a | static must be non-private at run time but not at save (C10) |
| Dial family (`tcp4`/`tcp6`), local bind | yes | yes (`TestDDNSClientDialsTheFamily`) |

### Family E: audit actions and API routes

`ActionDDNSUpdate` is in the model, `actionRules`, `validTarget`, the SQLite CHECK and the migration test; layout
version bumped 4 → 5. Holds by reading the diff. Route capability split (`status.read` for status,
`configuration.write` for Update now) differs from the VPN siblings' `vpn.control`, as the PR body states.

## 3. Outside my lens

- `internal/engine/ddns.go:420`: with a combined/DuckDNS provider one family's failure marks both families failed, so both are re-sent on each retry; harmless but doubles provider calls.
- `internal/engine/ddns.go:569-589`: Update now inside the 10 s window answers 202 and is still audited, though nothing was asked.
- `internal/ddns/rfc2136.go:85-87`: the TCP retry reuses a message that `SetTsig` already signed; unsure whether `miekg/dns` re-signs cleanly.

## Not checked

- `internal/engine/ddns_api.go`, `openapi.json` bodies, `ctl.go` output formatting, man pages: enumerations only, not behaviour.
- Provider API facts (Porkbun status codes and TTL minimum, Cloudflare/DigitalOcean TTL minimums, DuckDNS `ipv6`-only behaviour, Hetzner `add_records` on a missing RRset): from memory, no documentation lookup done.
- The design spec and plan under `docs/superpowers/` were not read; C5, C9 and C17 may be decided there.
- Test bodies in `internal/engine/ddns_test.go` and `internal/outbound/outbound_test.go`: names only.
- No full test run; `-race` not run.
