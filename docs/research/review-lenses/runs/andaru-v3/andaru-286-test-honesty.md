# andaru#286 — lens: test honesty (discovery stage)

Nothing was run; every verdict is from reading. Paths are relative to the checkout. "No test red" means: I found no
assertion that fails when the row is broken as described.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong / scenario / reasoning |
|---|--------|-------|-------|-------|--------------------------------------|
| C1 | High | supported | sure (gap), likely (behaviour) | `internal/engine/ddns.go:419-420,505-507`; `internal/engine/ddns_test.go:144-160` | `TestDDNSForceAfter` stops when the forced job is published; it never answers it. The answer path for a forced send is untested, and it looks wrong: Cloudflare/Hetzner/DigitalOcean/Porkbun answer `Unchanged` when the record already holds the address, and `handle` advances `PublishedAt` only when `!Unchanged \|\| PublishedAt.IsZero()`. So after `forceAfter` passes, `stale` stays true; `handle` nudges, `schedule` sends again, and so on, one provider round per result. Settle: answer the forced job with `{OK, Unchanged}` and schedule again. |
| C2 | High | default | sure | `internal/engine/socket_linux.go:144,165,185-187,233-237,244,259-261,354`; `internal/engine/events.go:67` | No test covers the engine wiring. Deleting `events.Consume(ddns.ResultConsumer, …, dynamicDNS.handle)`, the `go dynamicDNS.run(lifetime)`, the two `dynamicDNS.nudge()` calls, the `events.Declare(outboundUser, ddns.Consumer, …)`, or the `ddns-update/#` / `ddns-result/+` grants turns nothing red: `outbound_test.go` writes its own copy of the grants, `events_services_test.go` only checks that a grants entry exists, and the coordinator tests call `schedule`/`handle` directly. PR claims with no test: "every 60 seconds, after each save and after each apply", "Bus grants gain…", "The outbound consumer is declared at start". `run`'s timer loop and `nudge` are never executed by a test. |
| C3 | High | default | sure | `internal/host/links_linux.go:72-74,152-153` | `ParseLinks` now reads `temporary`, `deprecated`, `valid_life_time`. No host test changed; the existing fixture has `valid_life_time` on one IPv4 address but no assertion reads it. A wrong JSON key, or dropping the copy into `AddressStatus`, turns nothing red, and the IPv6 pick then silently publishes a temporary or deprecated address. The engine test (`TestDDNSSources`) feeds `AddressStatus` values directly, so it cannot see this. |
| C4 | High | default | sure | `internal/engine/ddns.go:232`; `ddns_test.go:265-285` | The `s.Scope != "global"` filter is unpinned: the fixture has no link-scope address. Removing it would let `fe80::…` (lifetime forever, `IsPrivate()` false) win the IPv6 pick on every real uplink. The `s.Family != family` filter is also unpinned for IPv6 (the CGNAT IPv4 address in the fixture has lifetime 0 and loses anyway) and for IPv4 (IPv4 is listed first). "IPv4: the first global address" is tested with exactly one IPv4 address. |
| C5 | Medium | default | sure | `internal/engine/ddns.go:198-216`; `internal/config/ddns.go:302-310` | The segment-to-kernel-link mapping is tested only for `pppoe` and `bridge` (derived names). The Ethernet branch (permanent MAC, `l.Kind == ""`, fall back to `LinkName`) has no test, and neither has `ddnsEntriesOf`'s `family()` resolution (`LinkID`, `LinkKind`, `PermanentMAC`, `LinkName`, `Delegated`, `Static64`): `TestDDNSSecrets` reads only `Secrets` and `Hash`. An Ethernet uplink, the common case, has no test from config to address. |
| C6 | Medium | supported | sure | `internal/ddns/custom.go:205`; `custom_test.go:13-48` | PR claims "regex quoting in `success.regex`" and "Custom escaping is tested per context". The only regex with a placeholder is `^(good\|nochg) {ip}$` with `8.8.8.8` / `2001:4860::8`. Replace `regexp.QuoteMeta` with raw: `8.8.8.8` as a pattern still matches `8.8.8.8`, and the IPv6 text has no metacharacter. No test red. Needs a value where quoting changes the match (a secret such as `a.c` against `abc`, or `(`). |
| C7 | Medium | hostile | likely | `internal/outbound/ddns.go:36,39,46-48`; `outbound_test.go` `TestDDNSClientDialsTheFamily`; `internal/ddns/ddns_test.go:77-88` | (a) `ddnsClient`'s `CheckRedirect` ("no redirect is followed", the guard against sending credentials elsewhere) is never exercised: the `ddns` package tests install their own `CheckRedirect` (`ErrUseLastResponse`, not the production one) on the fake's client. (b) "dials from the uplink's address": the test passes `local = "127.0.0.1"` and asserts only that the GET succeeds, which it also does with `d.LocalAddr` never set. (c) `t.Proxy = nil` and the `family != ""` condition are unpinned. |
| C8 | Medium | hostile | likely | `internal/ddns/ddns.go:255-260,263-270`; `custom.go:189`; `duckdns.go` send; `api_test.go:213`; `rfc2136_test.go:92` | `unwrapURL` (drops the URL, which holds the token, from transport errors) has no test: no test makes a request fail in transport. `redact` would not cover it either, since a secret in a URL is query-escaped (`a%26b%3Dc`) and `redact` replaces the raw value. The two "no secret in the error" assertions that exist cannot fail in their setups: DuckDNS's `KO` error is a fixed string, and RFC 2136's error is `the server answered NOTAUTH`. `redact`'s `len(v) >= 3` floor is unpinned too. |
| C9 | Medium | default | sure | `internal/config/ddns.go:316-318`; `ddns_test.go:112-130` | "The hash covers the entry and its secrets' versions": only the secret half is asserted (hash equal after `{}`, different after a new secret). Delete `h.Write(raw)` and no test is red. The engine depends on exactly this half: a changed hostname or provider must reset state and release a stop hold (`engine/ddns.go:294-298`), and the engine test uses hand-written hashes `h1`/`h2`. "Never their values" is not asserted either. |
| C10 | Medium | supported | sure | `internal/config/ddns_test.go:131` (comment at `:90-91`) | The test comment and the PR say "a secret left out of a replace is removed". The only replace without the secret is on a Cloudflare entry and is asserted to be *refused* (`/secrets/apiToken` required). Removal of a left-out secret (and of its stored value) is never observed; it needs a Custom entry with an optional secret. Only removal on delete is asserted. |
| C11 | Medium | supported | sure | `internal/config/ddns.go:187-191`; `ddns_test.go:64` | `refusedAt` matches the path only. "host on the uplink" expects `/ipv6/segment`; the fixture's WAN segment is `dhcp6` with no static /64, so with the `anyUplink` check deleted the `else if` (no /64) reports the same path and the test stays green. The reverse also holds: the "segment needs a delegated prefix or a static /64" rule has no test of its own. Each rule can be removed alone with no test red. |
| C12 | Medium | default | sure | `internal/engine/ddns_api.go:65-81`; `ddns_api_test.go:22` | "audited as `ddns.update`": the test builds `&ddnsAPI{ddns: c}` with `audits` nil, and `beginAudit` returns a no-op for nil. Removing `beginAudit` and every `finish(...)` turns nothing red; neither the success nor the failure result is observed. The capability of `POST /api/v1/ddns/{id}/update` (`configuration.write`, `security.go`) is also not asserted by a test I found; only the status route's is (`system_api_test.go`). |
| C13 | Medium | supported | sure | `internal/ddns/api.go:31-37,221,237,246`; `rfc2136.go:85-86,94`; `duckdns.go` send | Stop answers are pinned only on the zone lookup (Cloudflare 403, DigitalOcean 401) and for DuckDNS `KO`, Porkbun no-domain, RFC 2136 NOTAUTH. Unpinned: `refused(status)` in `apiFailed` (401/403 on find/update/create of the record), RFC 2136 REFUSED and NOTZONE, the failed-TSIG-check case (`ErrSig`…), unknown algorithm, Hetzner's stop paths. Also unpinned: Porkbun `status != "SUCCESS"` on a 200 answer (three places), DuckDNS non-200 and unexpected answer. |
| C14 | Medium | supported | sure | `internal/ddns/rfc2136.go:47-60,64-66,80-83` | "Falls back to TCP when the answer is truncated": the test server listens on UDP only and never truncates. Also unpinned: the default algorithm (the fake echoes whatever algorithm arrives, so `hmac-sha1` as the default passes), default port 53, default TTL 300, three of the five algorithms, and the A-record construction (the two IPv4 tests never read the message). |
| C15 | Low | default | sure | `internal/ddns/api.go:132,168-172,224-228` | "A record that already holds the address is left alone" is tested for Cloudflare only. The Hetzner (`len == 1 && same`), DigitalOcean and Porkbun branches can be deleted with no test red. Also unpinned: Cloudflare default `ttl: 1` and omitted `proxied`, Hetzner without TTL, DigitalOcean and Porkbun with a TTL setting, Porkbun edit without a TTL, `noZone` for Hetzner and DigitalOcean. |
| C16 | Medium | default | sure | `internal/engine/ddns.go:46,299-302,324-334,361-363,380-382,393,416,420,422-425,542,586` | Coordinator decisions with no test: a check asks again when the uplink's address changes (PR claim); a custom check `service`; the retry term `st.Failures > 0 && fs.Result == "failed"` (every failure test has `Current != Published`, which makes the family due anyway; it matters after a failed Update now or a failed check); Update now clears a hold and bypasses `Held`; the backoff cap at 5 minutes; `Failures` reset after success; a disabled entry (no job, notice cleared); a deleted entry (state and notice dropped); unresolved secrets; a waiting family (uplink down, links unreadable, no address) sends nothing; the clear-dedupe in `tell`; Update now allowed again after 10 s and refused for a disabled entry. |
| C17 | Low | supported | sure | `internal/outbound/ddns.go:20,61-70,80-81`; `outbound.go` ddns cases | Untested: "at most 4 jobs at once" (`maxUpdates`), the unreadable-job skips (topic/entry mismatch, wrong type, empty ID), the gap ack, the job deadline at `Expires`, no ack when the session ends, the refused-result drop. "Acked in order" is observed only through "nothing redelivered". |
| C18 | Low | supported | sure | `internal/ddns/custom.go:61-66,74,79-85,155,166,176,201` | Untested: a `contains` mismatch (delete the check: green), `http://` allowed at run time with `allowInsecureHttp` (every fake that Custom reaches is TLS), the header line-break refusal, `+json` media types and case-insensitive `Content-Type`. In `CheckCustom`: URL with user info, fragment or no host; `{ipv4}` unpublished; bearer without `token` (the test's secret list always has `token`); placeholders inside `success.*`; a regex valid only after placeholder substitution. |
| C19 | Low | latent | sure | `internal/ddns/ddns.go:163,170-175,178,229-231` | Untested in `Run`: unknown provider (stop), unparsable or wrong-family `Address`, a check that sees the last address while `Due` is set (forced send through a check), a check service answering non-200. |
| C20 | Low | supported | suspicion | `cmd/andaru/ctl.go:42,67,533-538` | `validEnvelope`'s `ddns` and `accepted` cases are only fed valid bodies; returning true unconditionally stays green. `objectIDPattern` also gains `ovp`, which no test in the diff covers and the PR body does not mention. Settle: see whether any existing ctl test passes an `ovp_` ID through the config paths. |
| C21 | Low | supported | sure | `internal/config/ddns.go:139-148,175-182,228-239` | Validation branches with no test: duplicate ID and name, "only a check source asks a service", "only a host source has an interface ID", RFC 2136 `server`, `zone` and `keyName` shape. `!f.supported` cannot be tested or reached: every provider returns `true, true`. `Unresolved` secrets in `ddnsEntriesOf` (`:320-323`) are untested. |

## 2. Inventory

Verdict per row against obligations 1 (a break turns a test red), 3 (assertions can fail), 4 (passes for the reason
named). "Pinned" names what holds it.

### Purpose-level properties (obligation 2)

| Property | Verdict |
|----------|---------|
| A restart sends nothing already published | Pinned: `TestDDNSSendsAChangeAndNothingAfterARestart` builds a new coordinator on the same directory; breaking `save` or `load` produces a job. |
| An address change is sent | Pinned (same test, `Last` asserted). |
| A stop answer holds until the hash changes, across a restart | Pinned in the engine with hand-written hashes; the real hash's entry half is not (C9). |
| Secrets never reach results | Pinned for a secret echoed in an answer body (`TestRunRedactsSecrets`, `TestDDNSJobs`); not for transport errors (C8). |
| Requests leave over the family, from the uplink, to public addresses only, no redirect | Family and public-only pinned; source address and redirect not (C7). |
| DuckDNS IPv6-only does not send `ip` | Pinned by the exact URI. |
| Existing record keeps TTL / proxied | Pinned by exact PATCH/edit bodies (Cloudflare, DigitalOcean, Porkbun TTL, Hetzner `set_records`). |
| Entries are not realized (no apply) | `realized()` deletes `ddns`; the assertion can fail. Pinned. |
| The engine runs it at all (timer, save, apply, results) | Not pinned (C2). |
| forceAfter republishes periodically | Trigger pinned; outcome handling not (C1). |

### `internal/ddns`

| Behaviour | Test | Verdict |
|-----------|------|---------|
| Check: unchanged address sends nothing; changed is sent; JSON answer form; client asked with family, local, public | `TestCheckSendsOnlyAChangedAddress` | Pinned. |
| Check: every service tried in order; non-public and wrong-family answers refused | `TestCheckRefusesAnAnswerThatIsNotPublic` | Pinned (both errors and both requests asserted). Non-200: none (C19). |
| A family neither due nor checked gives no outcome and no request | `TestRunSkipsAFamilyThatIsNotDue` | Pinned; can fail (`n.HTTP` would be called). |
| Redaction of a secret in an answer; 401 is not a stop for Custom | `TestRunRedactsSecrets` | Pinned. |
| Unknown provider, bad address, redact floor, `unwrapURL` | none | C8, C19. |
| Custom: query, header, JSON-body escaping; `%IP%`; basic auth; per-family client and local; other family's value in a template | `TestCustomPerFamilyEscapesEachContext` | Pinned, except regex quoting (C6). |
| Custom combined: one request, either family, private flag, bearer, both families reported | `TestCustomCombined…` | Pinned. |
| Custom regex mismatch | `TestCustomFailsAnAnswerThatDoesNotMatch` | Pinned. `contains` mismatch: none (C18). |
| Custom refuses `http://` without the flag at run time | `TestCustomRefusesHTTP…` | Pinned; positive case none (C18). |
| `CheckCustom` rules | `TestCheckCustom` | Ten cases pinned with exact messages; gaps in C18. |
| Cloudflare update in place, create, leave matching, stop on 403, stop on no zone | five tests | Pinned by exact exchanges. |
| Hetzner set existing, add at apex with TTL | two tests | Pinned; unchanged and stop paths none (C13, C15). |
| DigitalOcean patch, create at apex, stop on 401 | three tests | Pinned; unchanged none (C15). |
| Porkbun edit keeping TTL, create at apex, stop when no domain | three tests | Pinned; `status` body checks and unchanged none (C13, C15). |
| DuckDNS both families in one call, IPv6 alone, `KO` stops | two tests | Pinned; token-absence assertion cannot fail (C8). |
| RFC 2136 delete RRset and insert, zone section, TSIG algorithm sha512, TTL | `TestRFC2136ReplacesTheFamilysRecords` | Pinned for AAAA. |
| RFC 2136 NOTAUTH stops; SERVFAIL retries | two tests | Pinned. `len(got()) != 0` asserts the fake's own TSIG check, not the change. TCP fallback, other stops, defaults: C13, C14. |

### `internal/outbound`

| Behaviour | Test | Verdict |
|-----------|------|---------|
| Result on the entry's topic with the job ID; expired job gets none; redaction; nothing redelivered after a restart | `TestDDNSJobs` | Pinned. The expired job's ack is pinned indirectly (ordered acks would hold back `j3`, which then answers after the restart). |
| `ddnsClient` family and public-only | `TestDDNSClientDialsTheFamily` | Pinned. Local bind, redirect, proxy: C7. |
| Concurrency cap, skips, gap, deadline | none | C17. |

### `internal/config`

| Behaviour | Test | Verdict |
|-----------|------|---------|
| Four provider shapes accepted | `TestDDNSAccepted` | Pinned. |
| 23 refusals by path | `TestDDNSValidation` | Path-only match. Several are schema rules (`/ipv4`, `/ipv6/source`, `/settings`, `/settings/algorithm`, `/forceAfter`); the Go rules are pinned except those in C11 and C21. |
| Secret kind `ddns`, `ddn_` ID, view hides the value, `{}` keeps, `{}` on create refused, delete removes the secret, hash follows the secret | `TestDDNSSecrets` | Pinned. Left-out secret removed: not (C10). Hash over the entry: not (C9). |
| Registration in canonical sort, changes, SQLite `ddns_changes`, views | via `acmeCreate`/`acmeReplace`/`acmeDelete` and `publicSnapshot` | Create, replace, delete and view pinned in memory; the SQLite table and sort order have no assertion I found (not traced further). |

### `internal/engine`

| Behaviour | Test | Verdict |
|-----------|------|---------|
| First job fields (address, due, local, secrets, expiry); pending blocks a second job; status | `TestDDNSSendsAChange…` | Pinned. |
| forceAfter boundary (24 days no, 25 days yes) | `TestDDNSForceAfter` | Trigger pinned; answer not (C1). |
| Backoff 5, 10, 20 s; notice on the third failure with key, link, permission, detail; cleared on success | `TestDDNSBacksOffAndRaisesTheNotice` | Pinned. Cap, severity, subject: none (C16). |
| Stop: notice at once, held after an hour and a restart, released by a hash change | `TestDDNSStopAnswer…` | Pinned. |
| Update now: unknown ID, forced job, limited within 10 s | `TestDDNSUpdateNow` | Pinned; clears a hold, allowed again later: none (C16). |
| Unanswered job is a failure with backoff; a late answer is dropped | `TestDDNSAnUnansweredJob…` | Pinned. |
| IPv6 pick (not temporary, deprecated, ULA; longest lifetime); default check services; check every 5 minutes; host from static and delegated /64; no prefix yet | `TestDDNSSources` | Pinned as listed; scope and family filters, Ethernet mapping, address-change re-check: C4, C5, C16. |
| Status route shape, 202, 404s, 405s | `TestDDNSAPI` | Pinned. Audit, 403 without an actor, body refusal, 503: none (C12). |
| OpenAPI paths and methods; status routes need `status.read` | contract test, `system_api_test.go` | Pinned (root integration suite for the first). |
| Wiring, grants, timer | none | C2. |

### Other

| Behaviour | Test | Verdict |
|-----------|------|---------|
| Audit v5: `ddns.update` accepted after migration; target must be `ddn_…` | `migrate_v2_test.go` | Pinned (root only; skipped otherwise). |
| `ParseLinks` new fields | none | C3. |
| `andaru ctl ddns`, `ddns update ID`, a foreign ID exits 2 | `TestCtlDDNS`, `TestDocumentedCtlFormsParse` | Pinned; envelope checks not (C20). |
| `dnsapi` move | ACME tests, said to be unchanged | Unexamined: I did not compare the moved code with the base line by line. |

## 3. Outside my lens

- Correctness: the forceAfter/`Unchanged` loop in C1 (`engine/ddns.go:505`), which I believe is a real defect, not only a gap.
- Contract: schema secret names are `^[A-Za-z][A-Za-z0-9]{0,31}$`, but the Custom placeholder accepts `secret\.[A-Za-z_][A-Za-z0-9_]{0,63}`.
- Correctness: `zoneErr` decides "stop" by searching the error text for `status 401` / `status 403`.
- Correctness: a combined Custom request and DuckDNS report `OK` for families that were not due, which sets `Published` and `PublishedAt` for them.
- Behaviour: a second Update now within 10 s answers 202 and is audited as success although nothing is asked.
- Security: RFC 2136 ignores `Net` and dials any address, by a host name too; `redact` skips secrets shorter than 3 bytes and escaped forms.
- Test soundness: `TestCustomRefusesHTTPWithoutAllowInsecureHTTP` uses `http.DefaultClient` against `example.com`, so a regression makes a real network request.
- Test soundness: `TestDDNSJobs` proves absence with 300 ms waits; `custom_test.go:29` works around map order by running one family per call.
- Test soundness: `TestRFC2136StopsOnAKeyTheServerRefuses` says "unsigned update" for an update signed with the wrong key.

## 4. Not checked

- Nothing was executed; no mutation was run.
- `schema.json` and `openapi.json` line by line, `docs/`, man pages, `help.go`, `go.mod`/`go.sum`.
- Whether the root integration suites start `serveEngine` in a way that would notice missing wiring (C2); I saw no `ddns` reference in them beyond the contract path list.
- The moved `dnsapi` code against the base `acme/dns.go`, and the ACME tests.
- SQLite persistence of `ddns_changes` and the secrets store on disk for the new kind.
