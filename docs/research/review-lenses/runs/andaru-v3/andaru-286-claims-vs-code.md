# andaru#286 — lens: claims versus code (discovery)

Paths are relative to the `pr` checkout. Two candidates (C1, C4) were confirmed with a throwaway test in a private copy
(deleted afterwards; `miekg/dns` is not in the module cache, so RFC 2136 was stubbed there and its tests were not run).
Everything else is from reading.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | High | supported | sure (probe) | `internal/engine/ddns.go:419-420`, `:505-507` | `forceAfter` + an `Unchanged` answer never advances `PublishedAt`, so the entry is re-sent in a tight loop. |
| C2 | Medium | supported | likely | `internal/ddns/custom.go:107-131`, `:127-140`; `internal/engine/ddns.go:416` | Custom `combined` (and cross-family placeholders in `perFamily`) expand a published family with no address to an empty string and still send. |
| C3 | Medium | supported | likely | `internal/ddns/rfc2136.go:85-95` | NOTAUTH and `dns.ErrTime` are stop answers, so a wrong clock holds the entry until someone edits it. |
| C4 | Low | supported | sure (probe) | `internal/engine/ddns.go:383-400`, `:420` | An unanswered Update-now job leaves `failures: 1` and a past `nextTry` forever; nothing retries it. |
| C5 | Medium | default | suspicion | `internal/engine/ddns.go:407-408`, `:312-314`; `internal/outbound/outbound.go:132` | Job with resolved secrets is published durable into the bus's SQLite log, against "must never be logged" and ACME's stated rule. |
| C6 | Low | supported | suspicion | `internal/engine/ddns.go:238-243` | IPv6 pick is "longest valid lifetime", not the spec's "oldest stable, lifetime as tie-break"; two addresses can alternate. |
| C7 | Low | hostile/supported | likely | `internal/ddns/ddns.go:263-270` | "Redacts secret values from errors" is not universal: values under 3 bytes and encoded forms pass. |
| C8 | Low | supported | suspicion | `internal/ddns/custom.go:154-165` | "Each escaped for its context": a non-JSON body gets no escaping, and path placeholders get query escaping. |
| C9 | Low | supported | suspicion | `internal/ddns/api.go:135-138` | Hetzner update sends `{"value"}` only: "keeping ... other fields" may drop a record's comment. |
| C10 | Low | supported | likely | `internal/config/ddns.go:189`, `internal/engine/ddns.go:188`, `:266` | Validation accepts a `host` segment the engine can never publish from (ULA-only static /64, delegated length other than 64). |
| C11 | Low | supported | suspicion | `internal/ddns/rfc2136.go:77`, `internal/config/ddns.go:222-241` | Doc says `tsigKey` is base64; nothing checks it at save, and a bad key is a retried failure, not a stop. |
| C12 | Low | hostile | suspicion | `internal/ddns/rfc2136.go:78-90` | An unsigned reply is taken as success; "a failed TSIG check" does not cover a missing TSIG. |
| C13 | Low | default | sure | `internal/engine/ddns.go:35`, `:547` | The notice links to `/services/ddns`, which no web route serves in this PR. |
| C14 | Low | supported | suspicion | `internal/engine/ddns.go:516-522`, `:416` | A result that omits a still-failed family counts as "the next success": failure count reset, notice cleared. |
| C15 | Low | supported | suspicion | `internal/engine/security.go` (`status.read`), `internal/engine/ddns.go:547` | Status gives the provider's error text to `status.read`; the notice carrying the same text needs `configuration.read`. |
| C16 | Low | — | sure | PR body, `internal/ddns/ddns_test.go:64-68` | "Check each request's ... headers ... exactly" is false: only listed headers are compared, most exchanges list none. |
| C17 | Low | — | sure | `internal/config/ddns_test.go:90-131`, PR body | "A secret left out of a replace is removed" has no test; the test only shows a required secret left out is refused. |
| C18 | Low | — | sure | PR body "Tests", `internal/ddns/rfc2136_test.go`, `internal/engine/ddns_api_test.go:22` | Several stated behaviours have no test (list in the row detail). |
| C19 | Low | — | sure | `docs/superpowers/specs/2026-11-29-ddns-design.md:45,126` | Two spec items are not delivered and not disclosed in the PR body. |
| C20 | Nit | — | sure | PR body; `internal/engine/system_api_test.go:64-80` | "`status.read`, as every status route" is false: ACME and VPN status routes need other capabilities. |
| C21 | Nit | — | sure | PR body vs `internal/engine/ddns.go:56-57`, `:586` | "A stop answer holds the entry until its hash changes" omits that Update now also lifts it. |
| C22 | Nit | — | sure | `cmd/andaru/ctl.go:42` | `objectIDPattern` also gains `ovp`: an undisclosed change to `andaru ctl` for OpenVPN IDs. |
| C23 | Nit | supported | sure | PR body vs `internal/engine/ddns.go:434-439` | "`perFamily` ... from the uplink's address" does not hold for a `host` source: no local address is set. |
| C24 | Low | supported | suspicion | `internal/config/schema.go:110-124` | `safePointer` knows only the fixed secret names; a Custom secret or header name may be cut from an error's path. |

### Detail

**C1 — forceAfter resend loop.** `job()` sets `stale` from `fs.PublishedAt` (`ddns.go:419`). `handle()` moves
`PublishedAt` only when `!Unchanged || PublishedAt.IsZero()` (`:505`). Cloudflare, Hetzner, DigitalOcean and Porkbun
answer `Unchanged: true` whenever the record already holds the address (`internal/ddns/api.go:74,132,169,225`), which
is exactly the forceAfter case. So after `forceAfter` days: job sent, answer Unchanged, `PublishedAt` unchanged,
`handle` calls `nudge()`, `due()` returns 0 (no failure, no backoff), `stale` still true, job sent again. Probe: five
consecutive schedules, each answered `Unchanged`, produced five jobs. Each job is a zone lookup plus a record lookup
with the user's token, repeating as fast as the round trip, until the address changes or the provider rate-limits (then
backoff, one success, loop again). The spec warns that hammering gets accounts blocked. `TestDDNSForceAfter` stops at
the first forced job and answers earlier jobs with `OK` and no `Unchanged`, so it cannot see this. Scenario needs
`forceAfter` set on an API provider; `forceAfter` has no default.

**C2 — empty placeholder.** `job()` leaves out a published family that is `Waiting` (`engine/ddns.go:416`), and `Run`
leaves out one whose check failed (`ddns/ddns.go:173-176`). `customSend` reads `values[name]` for `{ipv4}`/`{ipv6}`
(`custom.go:127-140`); a missing key is `""`. `CheckCustom` only checks that the family is *published*. Scenario: a
combined entry `?a={ipv4}&aaaa={ipv6}`, IPv6 address changes while the IPv4 uplink has no lease (or its check service
fails): the request goes out as `?a=&aaaa=…`. What the server does with an empty address is its own business; the
spec says "a family with no address ... publishes nothing and keeps its record as it is". The combined path also
reports the outcome only for families in `all`, so the status shows nothing wrong. Same for a `perFamily` template
naming the other family. Settle: `Run` with a combined job holding one target.

**C3 — clock.** `rfc2136.go:85` treats `dns.ErrTime` as stop with the text "the server's answer is not signed with the
key"; `:94` treats rcode NOTAUTH as stop, with the comment "NOTAUTH is a key the server does not take". A server
answers a request outside the TSIG fudge (300 s here) with NOTAUTH/BADTIME, and RFC 2136 itself uses NOTAUTH for "not
authoritative for the zone". Scenario: a box without a battery-backed clock boots, the coordinator schedules at timer 0
before time sync, the first UPDATE is answered NOTAUTH, the entry is held and the notice says it "is not tried again
until the entry changes". The comment's "no retry changes any of them" is false for time. Settle: when the engine
starts relative to time sync, and what the lab's `named` answers.

**C4 — stuck failure.** `due()` counts an expired pending job as a failure (`:387-389`) but family `Result` stays
`published`, so `Due` (`:420`) is false unless the address differs, and `forced` was deleted at publish (`:320`).
Probe: Update now, no answer, two later schedules: 0 jobs, `failures=1`, `nextTry` an hour in the past. The status
then reports a failure and a next try that never happens; the next two real failures raise the "3 in a row" notice
after 2.

**C5 — secrets in the bus log.** `ddns.Job` says "It carries the entry's credentials: it must never be logged"
(`ddns/ddns.go:44`). The engine publishes it `durable` (`engine/ddns.go:314`), and `bus.go:1-6` says a durable event
"is written to the log" (SQLite, 7-day retention by default, `bus.go:120`). `outbound.go:132` states the opposite rule
for ACME: "Not a consumer: an order carries credentials, so it is never in the bus's log". The design spec does ask
for a durable job "with the resolved secrets, as notification deliveries do", so this may be accepted; the code
comments then disagree with each other. Settle: the bus store's file mode and prune behaviour for acked events.

**C6.** Spec line 65: "the oldest stable one wins ... longest valid lifetime as the tie-break". Code and PR body:
longest valid lifetime first. With a SLAAC and a DHCPv6 address (or two prefixes) whose lifetimes are refreshed at
different moments, the "longest" one can change between 60-second reads, and each change is a DNS update. The comment
at `:218` calls the pick "stable". Settle: `ip -j address` on a dual-address uplink over a few RA intervals.

**C7.** `redact` skips values shorter than 3 bytes and replaces only the literal value. The secret is sent
query-escaped in a URL, base64 in Basic auth, JSON-escaped in a body; a server that echoes its input returns that
form in the 200-byte snippet (`custom.go:197`), which reaches the status API, the notice, the state file and both
journals. `Run`'s comment says "Its errors hold no secret". `TestRunRedactsSecrets` uses a secret that needs no
escaping.

**C8.** Body escaping is JSON only when a `Content-Type` header says JSON (`custom.go:154-160`); an
`application/x-www-form-urlencoded` body gets the raw value, so a secret holding `&` or `=` breaks the form. The whole
URL template uses `url.QueryEscape` (`:165`), also for a placeholder in the path (space becomes `+`). The docs state
the JSON condition; the PR body's "each escaped for its context (query, raw, JSON)" reads broader.

**C9.** Fixture answer at `api_test.go:83` shows Hetzner records carry `comment`. `set_records` is sent with `value`
only. Whether Hetzner keeps the comment needs its API reference.

**C10.** `validateDDNS` accepts any static /64 and any `delegated` segment. `host()` skips private (ULA) static
prefixes (`:266`) and `read()` keeps only delegated prefixes of exactly 64 bits (`:188`). Such an entry waits with
"the segment has no prefix yet" and raises no notice. `TestDDNSSources` itself feeds a ULA /64 that is skipped.

**C11.** `docs/dev/core-api.md` says "`tsigKey` (RFC 2136, base64)". No save-time check. At send, miekg's HMAC
provider fails to decode it; I expect a base64 error (not `dns.ErrSecret`), so `:87` makes it a plain failure retried
forever with backoff. Settle: read `tsig.go` of v1.1.73 (not in the local module cache).

**C12.** As I recall miekg's client, it verifies TSIG only when the reply carries one. Then a forged or unsigned
`NOERROR` over UDP is recorded as published. Settle: `client.go` of v1.1.73. Belongs to the security lens.

**C14.** `handle()` treats a result with no failed outcome as success (`:516-521`) even when a family that failed
last time is absent from this job because it is now `Waiting`. Narrow.

**C18 — stated but untested.** RFC 2136: TCP fallback, REFUSED, NOTZONE, a reply failing TSIG, and three of the five
algorithms (only default sha256 and sha512 run). API providers: a 401/403 on a record call (`refused()` path),
"left alone" for Hetzner, DigitalOcean and Porkbun (Cloudflare only), Hetzner stop. API handler: `audits` is nil in
`TestDDNSAPI`, so "audited as `ddns.update`" is not exercised through the handler, nor is the 10-second limit at HTTP
level (it is at coordinator level).

**C19.** Spec line 126: addresses are also read "on `andaru-prefixes.path`'s change"; the code re-reads on save,
apply and the 60 s timer only, so a new delegated prefix can take up to 60 s. Spec line 45: "Each provider has a
default" for `forceAfter`; the code has none (the API doc says so, the PR body does not).

## 2. Inventory

Obligations: O1 checked against code, O2 holds over its range, O3 true of outside code, O4 delivered/disclosed,
O5 agrees with other statements, O6 verification reproducible. "ok" means all applicable obligations hold.

| Statement (source) | Verdict |
|---|---|
| Client, `Call`, zone lookups, `Zones`, `Relative` moved to `dnsapi`; ACME imports them (body) | ok. Diff of `acme/dns.go` is a move; `Public` kept as a wrapper. |
| ACME tests unchanged (body) | ok: no `internal/acme/*_test.go` in the diff. "Pass": not run. |
| Topics `ddns-update/<id>`, `ddns-result/<id>` (body) | ok (`ddns.go:41-42`). |
| `Run` asks check services first, then sends due families (body) | ok (`ddns.go:155-188`). |
| Redacts secret values from errors (body, `Run` comment) | O2 fails: C7. |
| Custom methods GET/POST/PUT/PATCH | ok (schema enum; GET-with-body refused). |
| Templates escaped per context, regex quoting | O2 partly: C8. |
| `%IP%` read as `{ip}` | ok, in every template (`pfsense()` in `expand` and `CheckCustom`). |
| `perFamily` one request per family, over it, from the uplink's address; `combined` one request | per *due* family (docs say "each family to send"); C23 for host; C2 for missing addresses. |
| Auth basic or bearer; success `contains`/`regex` | ok; both set means both must match. |
| `http://` needs `allowInsecureHttp`; private needs `allowPrivateAddress` | ok (save-time and send-time checks; `ddnsClient` `private`). |
| RFC 2136: miekg v1.1.73, five HMAC algorithms | ok (`go.mod`, `TSIGAlgorithms`, schema enum agree). |
| Deletes the RRset, inserts the record, TCP on truncation | ok by reading; TCP path untested (C18). |
| NOTAUTH, REFUSED, NOTZONE, failed TSIG are stop | true of code; C3, C12; three untested. |
| DuckDNS both families in one call; IPv6-only sends `ipv6` alone | ok for the code. The claim about DuckDNS's own behaviour: not checkable offline. |
| API providers: find, update in place keeping TTL/proxied/other fields, or create | Cloudflare, DO, Porkbun ok by reading; Hetzner C9. |
| A record that holds the address is left alone | ok; side effect C1. |
| 401/403 and unknown zone are stop | ok (`zoneErr`, `refused`, `noZone`); Porkbun treats any 400 as "no domain". |
| `ddns` collection, `ddn_` IDs, write/stored/view schemas, secrets kind `ddns` | ok. |
| `{}` keeps the stored secret | ok, tested. |
| A secret left out of a replace is removed | not tested: C17. Whether the stored value is dropped from the secret store on replace: not traced. |
| Registered in schema, model, canonical, changes, SQLite, secrets, views | ok, each seen in the diff. |
| Left out of `realized` | ok (`history.go:558`, tested). |
| `interface`/`check` need an uplink of the family | ok. IPv6 has no `check` (schema), consistent with docs. |
| `host` needs a LAN segment with delegated prefix or static /64, 64-bit interface ID | ok at save; C10 at run time. |
| Published family supported; at least one family | ok; the "supported" branch is unreachable today (all seven support both). |
| Required secrets and only those | ok for six providers; Custom takes any names (docs say so). |
| Custom placeholders valid for mode and families | ok at save; C2 at run time. Unknown `{name}` is left literal, no error. |
| DuckDNS and RFC 2136 host-name rules | ok, tested. |
| Hash covers entry and secret versions, never values | ok, tested. Also covers `name` and `enabled`, so a rename resends everything. |
| Durable consumer, acked in order, at most 4 at once, expired skipped | ok, tested (`TestDDNSJobs`). |
| `ddnsClient`: tcp4/tcp6 from the uplink's address, public-only guard, TLS verified, no redirect | ok, tested for family and guard. Local bind only when family is set. |
| Coordinator reads every 60 s, after save and apply | ok (`socket_linux.go` nudges). C19 for the prefix trigger. |
| Segments map to kernel names as in `fleet_local.go` | near: no `LinkType == "ether"` test and no `LinkAddress` fallback here. Consequence not found. |
| IPv4: first global address | ok ("global" is kernel scope, so a private address counts; docs agree). |
| IPv6 pick | true as stated; C6 against the spec. |
| Host: /64 with interface ID ORed in | ok (lower 64 bits replaced; same result). |
| Due: address changed / forceAfter / check every 5 min or on uplink change / backoff 5 s to 5 min / Update now | ok except C1 (forceAfter) and C4. Backoff sequence equals outbound's (`outbound.go:90`). |
| No answer in 3 minutes is a failure | ok, tested; C4. |
| State in `ddns-state.json`, restart sends nothing published | ok, tested for `interface`. |
| Stop holds until the hash changes | C21. Tested, with restart. |
| Notice after 3 failures or a stop, link, `configuration.read`, cleared by next success | ok, tested; C13, C14, C15. |
| Bus grants gain `ddns-update/#`, `ddns-result/+`; consumer declared at start | ok. |
| Routes and capabilities | ok. C20 for "as every status route". |
| Update now limited to once per 10 s, audited | ok; a limited call answers 202 and is audited as success (docs and OpenAPI say so). |
| Audit layout v5, CHECK extended, migration test extended | ok (`store_linux.go:524` migrates any version below 5). |
| `openapi.json`, `security.go`, `core-api.md` updated | ok; the three agree with each other on what I compared. |
| `andaru ctl ddns`, `ddns update ID`, help and man pages | ok; C22. Man text equals help text. |
| Provider tests check each request exactly | C16. |
| Custom escaping tested per context | ok for query, header, JSON, regex. |
| Coordinator test list (body) | ok, each named case exists. |
| Outbound over a real bus, API handler, CLI tests | exist; C18 for the handler. |
| Ran: vet, test, tidy/verify, root suites list, shellspec 241, lint, tsc, vitest 625 | Root-suite list matches `scripts/ci/root-tests.sh`. Counts and passes are not reproducible from the checkout. |
| `web/` unchanged | ok (no `web/` path in the diff). |
| Not run: `-race` (CI runs it) | ok (`ci.yml:146`). |

## 3. Outside my lens

- `ddnsClient` clones a transport per request and never closes idle connections (resource lens).
- Jobs with secrets on a bus topic: whether an add-on's bus grants could ever subscribe to `ddns-update/#` (security lens).
- `LastCheck` is set before the job is published; a failed publish postpones the check by 5 minutes.
- A job that expires while waiting for a slot still runs with a dead context and reports a failure.

## Not checked

- Anything in `miekg/dns` (not in the module cache): C11, C12 depend on it.
- Real provider API semantics (Hetzner `set_records`, Porkbun bad-key status, DuckDNS `ipv6`-only).
- The reported test counts and that the suites pass; I ran only two probe tests in a private copy.
- `openapi.json` schemas beyond the two ddns routes' descriptions; `schema.json` view/write variants beyond reading.
- Whether a dropped Custom secret's value leaves the secret store on replace.
