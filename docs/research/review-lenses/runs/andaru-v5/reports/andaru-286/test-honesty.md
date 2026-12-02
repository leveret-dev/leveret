# andaru#286, lens `test-honesty`: discovery report

Method: read the PR body and every changed Go file and test in `internal/ddns`, `internal/dnsapi`,
`internal/engine` (ddns, API, wiring), `internal/outbound`, `internal/config`, `internal/audit`, `internal/host`
and `cmd/andaru`. Nothing was run; every verdict is from reading. The pre-walk subagent ran and its list was used
as a cross-check (it agreed on items 6, 10, 11, 13, 16, 17 and added nothing I had not reached).

Reach: `default`, `supported`, `latent`, `hostile`. Confidence: `sure`, `likely`, `suspicion`.

## 1. Candidates

### C1. `forceAfter` refresh answered "unchanged" never resets the clock: nothing tests the answer to the forced job
- Reach `default` for Cloudflare, Hetzner, DigitalOcean, Porkbun with `forceAfter` set. Confidence `likely` (not run).
  Outside lens for the defect, in lens for the gap.
- `internal/engine/ddns.go:419` (stale test), `:505` (`if !o.o.Unchanged || fs.PublishedAt.IsZero()`), `:524`
  (`c.nudge()`); test `internal/engine/ddns_test.go:144-160`.
- Scenario: `forceAfter` passes. `job` sets `Due` (stale). The provider finds the record already holds the address
  (`same`, `api.go:74,132,169,225`) and answers `OK, Unchanged`. `handle` keeps the old `PublishedAt`, clears
  `Pending`, and nudges. The next `schedule` finds the entry stale again and publishes another job at once.
- Consequence: an endless job loop, one provider API round per iteration, paced only by the provider's latency,
  until the address changes. API rate limits or bans follow; outbound's 4 slots are occupied.
- Test gap: `TestDDNSForceAfter` stops when the forced job is published. It never answers it and never asserts
  that the next `schedule` is quiet. No engine test answers any job with `Unchanged: true`.
- Settle: answer the forced job with `{OK, Unchanged}` and call `schedule` again.

### C2. Config-to-engine resolution of a family's link and prefix is asserted nowhere
- Reach `default`. Confidence `sure` for the gap.
- `internal/config/ddns.go:302-310` (`family`: `LinkID`, `LinkKind`, `PermanentMAC`, `LinkName`, `Delegated`,
  `Static64`), `:315` (`ForceAfterDays`, `Settings`, `Hostname`, `Provider`).
- `TestDDNSSecrets` asserts only `Secrets["apiToken"]` and `Hash` of `ddnsEntriesOf`. The engine tests build
  `config.DDNSFamily` by hand (`ddns_test.go:39,277,299,304`). No test passes a saved entry through
  `ddnsEntriesOf` and looks at the family fields.
- Breakage that stays green: `links[s.Link]` reads the wrong key; `Delegated` compares another mode string;
  `ForceAfterDays` is dropped.
- Consequence: every entry reports "the uplink is down" or "the segment has no prefix yet" and never publishes; or
  `forceAfter` silently never fires.

### C3. An Ethernet uplink's link mapping (permanent MAC) has no test
- Reach `default` (Ethernet is the common uplink). Confidence `sure` for the gap.
- `internal/engine/ddns.go:198-216`. Tests use only `pppoe` (`pp000000000000`) and `bridge` (`br000000000000`),
  both through `render.KernelName`.
- Unpinned: the `ethernet` branch, the `l.Kind == ""` filter, the MAC comparison, the fallback to `LinkName`, and
  "link not found" returning "the uplink is down".
- Consequence: a DHCP/static Ethernet WAN never resolves, or resolves to a VLAN or bridge that reports the same
  MAC, and the wrong address (or none) is published.

### C4. Entries that must not be sent: disabled, unresolved secret, waiting family
- Reach `default` (uplink down, entry disabled), `supported` (restore with unresolved secrets). Confidence `sure`.
- `internal/engine/ddns.go:299-302` (`!e.Enabled`), `:380-382` (`Unresolved`), `:416` (`fs.Waiting != ""`),
  `:222-247` (the three waiting reasons of `own`).
- No test has a disabled entry, an entry with `Unresolved`, a links read error, a missing link, or a link with no
  usable address. Only `host`'s "the segment has no prefix yet" is asserted.
- Breakage that stays green and its consequence:
  - drop the `Enabled` check: a disabled entry keeps updating its records;
  - drop the `Unresolved` check: a job goes out with an empty credential, the provider answers 401, and the entry
    is held with a notice after a restore;
  - drop the `Waiting` skip: while the uplink is down, a job with an empty address is sent (`Current ""` differs
    from `Published`), fails in `Run`, and raises the failure notice after three tries.

### C5. A deleted entry's state and notice cleanup has no test
- Reach `default`. Confidence `sure`.
- `internal/engine/ddns.go:324-334`. No test removes an entry from `b.entries`.
- Consequence: the "Dynamic DNS for X is failing" notice of a deleted entry stays forever, or its state is never
  dropped and a re-created ID inherits a hold.

### C6. The entry hash's dependence on the entry itself is not asserted
- Reach `default`. Confidence `sure`.
- `internal/config/ddns.go:316-318` (`h.Write(raw)`); test `ddns_test.go:448-462`.
- The test proves the hash is stable on a kept secret and changes on a new secret version. No test changes the
  hostname, provider, settings or a family and compares hashes.
- Breakage that stays green: remove `h.Write(raw)`.
- Consequence: fixing the host name or the settings of a held entry does not release the hold ("until its hash
  changes"), and the engine keeps `Published` of the old name, so the new name is never sent. A Custom entry with
  no secrets would have a constant hash.

### C7. Update now: the limit's release and the hold's release are untested
- Reach `default`. Confidence `sure`.
- `internal/engine/ddns.go:580` (limit), `:585-587` (clears `Held`, `NextTry`); test `ddns_test.go:217-241`.
- The test asks twice 5 s apart and expects nothing. It never asks after 10 s. Replace `ddnsNowEvery` with any
  larger value, or never expire `asked`, and it stays green. No test calls `updateNow` on a held entry, nor checks
  what happens after the forced job of a held entry fails again.
- Consequence: Update now works once per engine run and then silently does nothing while the API answers 202; or a
  held entry stays held after the operator asked.

### C8. The check source's "ask again when the uplink's address changes" is untested
- Reach `supported`. Confidence `sure`.
- `internal/engine/ddns.go:359-367`. `TestDDNSSources` pins the 5-minute interval only; `b.v4` never changes
  after the first check.
- Breakage that stays green: remove the `LastCheck` reset.
- Consequence: after a reconnect with a new address the record stays wrong for up to 5 minutes; a named property of
  the PR body.

### C9. Job fields the provider needs are not asserted across the engine/outbound seam
- Reach `default`. Confidence `sure`.
- `internal/engine/ddns.go:407-408`. Engine tests assert `Entry` (through the topic), `Secrets`, `Expires`, the
  targets. None asserts `Hostname`, `Provider` or `Settings`. The outbound test builds its own job.
- Breakage that stays green: drop `Hostname: e.Hostname` or `Settings: e.Settings`.
- Consequence: every update is sent for an empty name or with default settings; a Custom entry sends to an empty
  URL and fails for every user.

### C10. Engine wiring of the coordinator is exercised by no test
- Reach `default`. Confidence `likely` (no integration test mentions ddns beyond the OpenAPI path list).
- `internal/engine/socket_linux.go:144,165,185,233,244,259,354`, `internal/engine/events.go:67`,
  `internal/engine/api.go:214`.
- Unpinned: `events.Consume(ddns.ResultConsumer, ddns.ResultFilter, handle)`, `events.Declare` for outbound, the
  nudges on save and apply, `dynamicDNS.run`, the bus grants (`ddns-update/#`, `ddns-result/+`; the outbound test
  writes its own copy of the grants), the route dispatch in `newHandlerWithDeps`.
- Consequence: with the result consumer or the grant missing, every job counts as "andaru-outbound did not
  answer": the record is updated but the UI shows failure, the entry backs off and a notice is raised. With the
  save nudge missing, a new entry waits up to a minute.

### C11. SQLite persistence of the `ddns` collection is not exercised
- Reach `default`. Confidence `suspicion`.
- `internal/config/sqlite.go:166` (`collection == "ddns"` to `ddns_changes`), `ddnsDDL`, `changeTables`,
  `Store.DDNS` (`ddns.go:283`), `canonical.go` sort, `views.go`.
- `TestDDNSSecrets` works on an in-memory `savedState` through `pkiCreate`. No test names `ddns_changes` or calls
  `Store.DDNS`.
- Consequence: a wrong table mapping or DDL fails every save of an entry at runtime with a CHECK error.
- Settle: look for a generic store test that walks every entry of `collections` through SQLite; I found none by
  name but did not read every integration test.

### C12. The audit record of Update now is not asserted
- Reach `default`. Confidence `sure`.
- `internal/engine/ddns_api.go:378-394`; test builds `&ddnsAPI{ddns: c}` with `audits` nil, and `beginAudit`
  returns a no-op for nil (`acme.go:855`).
- Breakage that stays green: remove `beginAudit`, pass another action, or finish with the wrong result.
- Consequence: "audited as `ddns.update`" (PR body) can be lost with every test green. The audit tests only show
  that the store accepts the action.

### C13. `POST /api/v1/ddns/{id}/update` needing `configuration.write` is not asserted
- Reach `hostile`. Confidence `likely`.
- `internal/engine/security.go:126`. `TestStatusRoutesNeedStatusRead` counts status routes (pins `status.read`
  for `/status/ddns`). `TestDDNSAPI` calls the handler directly with a `ConfigurationWrite` actor, so it cannot
  fail on a wrong capability. Nothing in the diff asserts the capability of the update route or of
  `/config/ddns*`.
- Consequence: the route registered under a read capability lets a read-only account trigger provider calls and
  clear a hold.
- Settle: check whether a generic test compares `buildEngineRoutes` with a table; none mentions ddns.

### C14. `unwrapURL` and the two "no secret in the error" assertions that cannot fail
- Reach `supported`. Confidence `sure` for the vacuity, `likely` for the leak path.
- `internal/ddns/ddns.go:255-260`, `dnsapi.go:113-116`; assertions `api_test.go:213`
  (`strings.Contains(o.Error, "a7c4d0ad-1")`) and `rfc2136_test.go:311` (`"d3Jvbmc"`).
- Both assertions run on fixed error strings ("duckdns: refused (KO)…", "rfc2136: the server answered NOTAUTH")
  that hold no secret whatever `redact` does. No test produces a transport error, the only path on which a URL
  (DuckDNS token, Custom `{secret.x}` in the query) enters an error.
- Breakage that stays green: `unwrapURL` returns `err`. `redact` then catches only values that survive query
  escaping unchanged; a secret such as `a&b=c` appears as `a%26b%3Dc` and is not redacted.
- Consequence: a credential in `Outcome.Error`, which goes to the bus, `ddns-state.json`, the outbound log, the
  notice and `GET /status/ddns` (`status.read`).

### C15. Regex quoting in `success.regex` is claimed and not pinned
- Reach `supported`. Confidence `sure`.
- `internal/ddns/custom.go:516` (`expand(m.Regex, regexp.QuoteMeta)`); test `custom_test.go:190`.
- The only placeholder in a tested regex is `{ip}` with `8.8.8.8` and `2001:4860::8`. Unquoted, `8.8.8.8` still
  matches `8.8.8.8`, so replacing `QuoteMeta` with the identity keeps the test green. The PR body lists "regex
  quoting" and "Custom escaping is tested per context".
- Consequence: a host name or secret with metacharacters in the regex matches answers it should not (false
  success) or fails to compile (permanent failure).

### C16. The request's source address binding is not asserted
- Reach `supported` (several uplinks). Confidence `sure`.
- `internal/outbound/ddns.go:35-37`; test `outbound_test.go:764`.
- `ddnsClient(ddns.IPv4, "127.0.0.1", true).Get(url)` succeeds with or without `LocalAddr`: the listener never
  looks at the peer address. `family != ""` and the parse failure branch are unpinned too.
- Consequence: a check leaves through another uplink and the entry publishes that uplink's address; "from the
  uplink's address" is a PR claim.

### C17. `ddnsClient`'s TLS, no-redirect and no-proxy properties are untested
- Reach `hostile`. Confidence `sure` for the gap.
- `internal/outbound/ddns.go:38-48`. `TestDDNSJobs` injects `srv.Client()`; the `ddns` package's fake sets its own
  `CheckRedirect` (`ddns_test.go:85`). No test sends a 3xx to the real client, and none uses a proxy environment.
- Consequence: a redirect is followed with the URL's credentials re-sent to the same host over another scheme, or
  a proxy dials past the public-only guard.

### C18. RFC 2136: TCP fallback, three of four stop answers, and the defaults
- Reach `supported`. Confidence `sure`.
- `internal/ddns/rfc2136.go:384-397` (default algorithm, port 53, TTL 300, unknown algorithm), `:417-420` (TCP on
  truncation), `:422-423` (bad TSIG on the answer), `:431` (REFUSED, NOTZONE).
- Tests cover success with `hmac-sha512` and TTL 60, NOTAUTH, and SERVFAIL. The test server listens on UDP only
  and never sets TC. No test answers REFUSED or NOTZONE, or signs the answer with another key. The default TTL is
  never read back. `sha384`, `sha224`, `sha1` map entries are never used. The test server accepts whatever
  algorithm the message names, so the default algorithm is not pinned either.
- Consequence: REFUSED retried every 5 minutes forever with no immediate notice; a truncated answer treated as
  the result; records created with TTL 0; a mistyped algorithm entry signs with the wrong HMAC and the real
  server refuses.

### C19. API providers: the bad-credential stop on any call after the zone lookup
- Reach `supported` (a token that may read zones but not edit records: the usual scoped-token mistake).
  Confidence `sure`.
- `internal/ddns/api.go:31-37` (`refused`, `apiFailed`). The stop tests (`api_test.go:56,141`) fail at the zone
  lookup, which goes through `zoneErr`'s string match. No test answers 401 or 403 to a find, update or create.
  Hetzner has no stop test at all. Porkbun's `status != "SUCCESS"` on HTTP 200 (`cmpErr`) is untested.
- Breakage that stays green: `refused` returns false.
- Consequence: a token without edit rights is retried every 5 minutes forever instead of being held with a clear
  notice; or, inverted, a transient 5xx holds the entry.

### C20. API providers: "left alone when it already holds the address" is pinned for Cloudflare only
- Reach `default`. Confidence `sure`.
- `internal/ddns/api.go:132` (Hetzner, also `len == 1`), `:168-172` (DigitalOcean), `:224-228` (Porkbun). Only
  `TestCloudflareLeavesAMatchingRecord` exists.
- Consequence: a needless write on every forced or retried job, and `Unchanged` reported as `published`. (With C1
  fixed by keying on `Unchanged`, this matters more.)

### C21. Cloudflare create with default settings (`ttl` 1, no `proxied`) is untested
- Reach `default`. Confidence `sure`.
- `internal/ddns/api.go:86-89`. The one create test sets `TTL: 120` and `proxied: false`.
- Breakage that stays green: `"ttl": s.TTL`, which sends `ttl: 0`.
- Consequence: Cloudflare refuses the create for every entry with default settings. The same holds, at lower
  cost, for Hetzner create without TTL, DigitalOcean create with TTL and Porkbun create with a TTL.

### C22. `Run`: unknown provider, an address of the wrong family, and a check's failure paths
- Reach `latent` / `supported`. Confidence `sure`.
- `internal/ddns/ddns.go:162-165` (unknown provider is a stop), `:170-172` ("not an address of this family"),
  `:229-231` (status), `:237-239` (unreadable JSON), `familyOf`'s 4-in-6 and zone tests, and "first service fails,
  second answers" (`:204-210`: the tests have one service that works or two that both fail).
- Consequence: a check that should fall back to the second service reports failure; an IPv4-mapped address is
  published as AAAA.

### C23. Custom provider: untested decisions
- Reach `supported`. Confidence `sure`.
- `internal/ddns/custom.go`: PUT and PATCH (`:455`; only GET and POST are sent); `+json` media types and a raw
  (non-JSON) body (`:466`); the header line-break refusal (`:487`); `success.contains` not matching (`:512`; only
  the regex mismatch is tested); a failed combined request marking both families; `allowInsecureHttp: true`
  actually sending over http (only the refusal is tested, with `http.DefaultClient` against `example.com`).
- `CheckCustom`: URL with user info, a fragment or no host; `{ipv4}` on an entry without IPv4; bearer without
  `token`; placeholders inside `success.contains` and `success.regex`; `%IP%` in a combined request.
- Consequence: a secret with a line break injects a header; a non-JSON body is JSON-escaped or the reverse; an
  http URL allowed by the operator is still refused.

### C24. "A secret left out of a replace is removed" is asserted only as a validation error
- Reach `supported` (Custom, whose secrets are optional). Confidence `sure`.
- PR body, Configuration; test `internal/config/ddns_test.go:463`. The replace without the secret is refused
  because Cloudflare requires `apiToken`. No test replaces a Custom entry without one of its secrets and checks the
  secret store.
- Consequence: the secret's value stays in the store after the operator removed it.

### C25. Validation branches with no case
- Reach `supported`. Confidence `sure`.
- `internal/config/ddns.go`: duplicate ID and name (`:139-147`); host name over 253 bytes; a service on a
  non-check source (`:179`); an interface ID on a non-host source (`:181`); a host segment without a /64
  (`:189`); Custom settings that do not decode (`:203`); RFC 2136 server, zone and key name forms (`:228-239`);
  `Unresolved` in `ddnsEntriesOf` (`:320-323`).
- `!f.supported` (`:175`) cannot be reached: all seven providers return `true, true` and the schema's enum stops
  any other. The body's "each published family must be one the provider supports" is therefore asserted by
  nothing and exercised by nothing.
- Consequence: a host source saved on a segment with no /64 waits forever with no validation message.

### C26. `host.ParseLinks`' new fields are not asserted
- Reach `default` for IPv6 interface sources. Confidence `likely`.
- `internal/host/links_linux.go:72-74,152-153`. The only fixture carrying `valid_life_time`
  (`links_linux_test.go:61`) is unchanged by the PR, and the struct fields are `json:"-"`, so no golden output can
  show them. No fixture has `temporary` or `deprecated`.
- Breakage that stays green: a mistyped JSON tag.
- Consequence: the engine's address pick (`TestDDNSSources` feeds `AddressStatus` by hand) never sees a temporary
  or deprecated flag on a real box and publishes a privacy address that changes daily.
- Settle: whether `ip -j addr` prints exactly `temporary`, `deprecated`, `valid_life_time`; this rests on memory.

### C27. `ddnsAddresses.read` (prefix view to `delegated`) is untested
- Reach `supported` (host source on a delegated segment). Confidence `suspicion`.
- `internal/engine/ddns.go:177-194`. The test fills `delegated` by hand with the key `br000000000000`. Whether
  `PrefixView` segments carry a kernel name in `Interface`, as `host` assumes (`a.delegated[l.Name]`), is asserted
  nowhere. The `/64`-only filter is unpinned.
- Consequence: a host source never finds its prefix.
- Settle: read `generation/prefixview.go` and what writes `Interface`.

### C28. Partial failure of a two-family job
- Reach `supported`. Confidence `sure`.
- `internal/engine/ddns.go:489-522`, `:420`. Every engine failure test has one family. No test answers IPv4 OK and
  IPv6 failed, then checks that only IPv6 is due on the retry and that IPv4's `Published` was recorded.
- Consequence: the good family is resent on every retry, or its success is lost with the failure.

### C29. Outbound: the concurrency limit, the job deadline and the refusals of a malformed job
- Reach `supported` / `hostile`. Confidence `sure`.
- `internal/outbound/ddns.go:20,74-81` (4 slots, `WithDeadline(job.Expires)`), `:61-69` (topic/entry mismatch,
  wrong type, empty ID), `:83-85` (nil `DDNS` falls back to `ddnsClient`), `outbound.go:196-200` (gap ack).
- Consequence: a job for one entry published on another entry's topic is run and answered on the wrong result
  topic.

### Closing row: gaps with no nameable shipped defect
- Backoff cap of 5 minutes and the shift bound (`engine/ddns.go:46`): only 5, 10, 20 s are asserted.
- Notice severity and subject; `handle` on a gap, a non-result event, or `entries` failing.
- `status` for a changed hash and for `Unresolved`; `ddnsAPI` 403 without an actor, a query string, a body, 503s.
- IPv4 pick "first global" with two addresses; the `Scope != "global"` filter.
- `snippet` truncation and control characters; `User-Agent` on check and Custom requests.
- The state file's mode 0600; a corrupt state file starting empty.
- CLI `accepted` envelope with `ok: false`; `validChanged` for `ddns`.
- Schema bounds other than `forceAfter` 91 and the two settings cases.

## 2. Inventory

Verdict per obligation: O1 breaking turns a test red, O2 purpose asserted, O3 assertion can fail, O4 passes for the
reason named. "ok" means I found the assertion that fails and say which.

### `internal/ddns` core
| Behaviour | Test | O1 | O3/O4 |
|---|---|---|---|
| Check unchanged sends nothing, changed sends | `TestCheckSendsOnlyAChangedAddress` | ok: fake fails on an extra or missing request | ok |
| Check uses family, local, public client | same, `asked` list | ok | ok |
| Check JSON `{"ip"}` and plain answers | same | ok | ok |
| Check refuses non-public, wrong family | `TestCheckRefusesAnAnswerThatIsNotPublic` | ok | ok |
| Check falls back to second service on failure | none succeeds second | gap (C22) | |
| `Due` without check sends; not due sends nothing | `TestRunSkipsAFamilyThatIsNotDue`, provider tests | ok | ok: `HTTP` fatals if called |
| Unknown provider stop; wrong-family address | none | gap (C22) | |
| `redact` | `TestRunRedactsSecrets`, `TestDDNSJobs` | ok for an echoed body | two vacuous assertions (C14) |
| `unwrapURL` | none | gap (C14) | |
| `snippet` | none | closing | |

### Custom
| Behaviour | Test | O1 | O3/O4 |
|---|---|---|---|
| Query escape, raw header, JSON body escape, basic auth | `TestCustomPerFamilyEscapesEachContext` | ok: exact URI, header, body | ok |
| `%IP%` as `{ip}` | same | ok | ok |
| Regex quoting | same | gap (C15) | passes without quoting |
| Body trim before match | same (`^…$` on padded answer) | ok | ok |
| Per-family client and local | same | ok | ok |
| Combined: one request, either family, private flag, bearer | `TestCustomCombined…` | ok | ok |
| Regex mismatch fails, not stop | `TestCustomFailsAnAnswerThatDoesNotMatch` | ok | ok |
| http refused at run time | `TestCustomRefusesHTTP…` | ok | ok, but would reach the network if broken |
| http allowed, PUT/PATCH, `+json`, raw body, header line break, `contains` mismatch | none | gap (C23) | |
| `CheckCustom` 10 cases | `TestCheckCustom`, exact map | ok for those | ok |
| `CheckCustom` user info, fragment, `{ipv4}`, bearer, success placeholders | none | gap (C23) | |

### API providers, DuckDNS, RFC 2136
| Behaviour | Test | O1 | O3/O4 |
|---|---|---|---|
| Cloudflare zone walk, find, PATCH content only | `TestCloudflareUpdatesTheRecordInPlace` | ok: exact body pins "keeps TTL and proxied" | ok |
| Cloudflare create with TTL and proxied | `TestCloudflareCreatesAMissingRecord` | ok | ok |
| Cloudflare create defaults | none | gap (C21) | |
| Cloudflare unchanged | `TestCloudflareLeavesAMatchingRecord` | ok: a PATCH would be an unexpected request | ok |
| Cloudflare 403 at zone, no zone | two tests, exact error | ok | ok |
| Hetzner set, add at apex with TTL | two tests | ok | ok |
| Hetzner unchanged, stop, no zone | none | gap (C19, C20) | |
| DigitalOcean patch, create at apex, 401 at domain | three tests | ok | ok |
| DigitalOcean unchanged, create with TTL | none | gap (C20, C21) | |
| Porkbun edit keeps TTL, create at apex with 600, no domain is stop | three tests | ok | ok |
| Porkbun unchanged, `status` not SUCCESS, TTL on create | none | gap (C19–C21) | |
| `refused` on find/update/create | none | gap (C19) | |
| DuckDNS both families in one call, UA | `TestDuckDNSSendsBothFamiliesInOneCall` | ok | ok |
| DuckDNS IPv6 alone sends no `ip`; KO is stop | `TestDuckDNSIPv6AloneSendsNoIPv4` | ok: exact URI | token assertion vacuous (C14) |
| DuckDNS non-200, unexpected answer | none | closing | |
| RFC 2136 delete RRset + insert, zone, TSIG sha512, TTL | `TestRFC2136ReplacesTheFamilysRecords` | ok | ok |
| RFC 2136 NOTAUTH stop | `TestRFC2136StopsOnAKeyTheServerRefuses` | ok | secret assertion vacuous (C14) |
| RFC 2136 SERVFAIL retried | `TestRFC2136RetriesAServerFailure` | ok | ok |
| RFC 2136 TCP fallback, REFUSED, NOTZONE, answer TSIG, defaults, other algorithms | none | gap (C18) | |

### `internal/dnsapi` (moved)
| Behaviour | Test | Verdict |
|---|---|---|
| `Client`, `PublicOnly`, `Public`, `Call`, zone lookups | unchanged `internal/acme` tests through the wrappers | ok: the move is line-for-line (compared `base:internal/acme/dns.go` status handling); no new behaviour to pin |
| `HetznerZone` returning the zone name, used by ddns `relativeOr` | `TestHetznerSetsAnExistingRRSet` (`/rrsets/home/A`) | ok |

### Engine coordinator
| Behaviour | Test | O1 | O3/O4 |
|---|---|---|---|
| First address is sent; `Local`; `Expires` | `TestDDNSSendsAChange…` | ok | ok |
| No resend while pending | same | ok | ok |
| No resend after success; state survives restart | same | ok: a fresh coordinator reads the file | ok |
| Changed address sent with `Last` | same | ok | ok |
| `forceAfter` 24 d no, 25 d yes | `TestDDNSForceAfter` | ok | ok |
| `forceAfter` after the forced job is answered | none | gap (C1) | |
| Backoff 5, 10, 20 s; notice at third; link, capability, detail | `TestDDNSBacksOffAndRaisesTheNotice` | ok | ok |
| Backoff cap | none | closing | |
| Notice cleared on success | same | ok | ok |
| Stop: notice at once, held after an hour and a restart, released by hash | `TestDDNSStopAnswerHolds…` | ok | ok |
| Update now: unknown ID, forces `Due`, limited within 10 s | `TestDDNSUpdateNow` | ok | ok |
| Update now: limit releases; hold cleared; disabled entry refused | none | gap (C7) | |
| Unanswered job is a failure with backoff; late answer dropped | `TestDDNSAnUnansweredJob…` | ok | ok |
| IPv6 pick: temporary, deprecated, ULA, longest lifetime | `TestDDNSSources` | ok: each excluded address would win otherwise | ok |
| Check: default services, `Local`, 5-minute interval, `Last` | same | ok | ok |
| Check again on uplink address change | none | gap (C8) | |
| Host: static non-private /64 + ID; delegated; no prefix | same | ok | ok |
| `read` from the prefix view | none | gap (C27) | |
| `link` for Ethernet | none | gap (C3) | |
| Disabled, unresolved, waiting, deleted | none | gap (C4, C5) | |
| Job `Hostname`, `Provider`, `Settings` | none | gap (C9) | |
| Two-family partial failure | none | gap (C28) | |
| Status fields | `TestDDNSAPI`, first test | ok for those read | ok |

### Engine API, routes, wiring
| Behaviour | Test | Verdict |
|---|---|---|
| Status 200 with state; update 202 forces a job; 404s; 405s | `TestDDNSAPI` | ok. `jobs[0].IPv4.Due` is true anyway after a failure, but the job itself exists only because `force` bypasses `NextTry`, so the assertion can fail |
| Audit | none (nil store) | gap (C12) |
| Capabilities | status route counted; update and config routes not | gap (C13) |
| OpenAPI paths | `TestConfigurationHTTPContract` (integration) | ok |
| Coordinator wiring, grants | none | gap (C10) |

### Outbound
| Behaviour | Test | Verdict |
|---|---|---|
| Result on entry topic with job ID; redacted; expired job skipped | `TestDDNSJobs` | ok: exact request list excludes j2 |
| All acked, in order | same, second session | ok: an unacked job would be redelivered, run through the real public-only client and produce a result |
| tcp4/tcp6; public-only | `TestDDNSClientDialsTheFamily` | ok |
| Local address binding | same | gap (C16): passes without it |
| TLS, redirect, proxy | none | gap (C17) |
| Slots, deadline, malformed job | none | gap (C29) |

### Config
| Behaviour | Test | Verdict |
|---|---|---|
| Four provider shapes accepted | `TestDDNSAccepted` | ok |
| 25 refusals at exact paths | `TestDDNSValidation` (`refusedAt` compares `Path ==`) | ok for those |
| Other branches | none | gap (C25) |
| Secret kind, snapshot hides value, `{}` keeps, create with `{}` refused, delete removes | `TestDDNSSecrets` | ok |
| Left-out secret removed | asserted as a validation error | gap (C24) |
| Hash: stable on keep, changes on new version | same | ok |
| Hash covers the entry | none | gap (C6) |
| Hash never covers the value | not asserted directly; a same-value new version would show it | closing |
| Family resolution | none | gap (C2) |
| Not realized | same, last lines | ok: `realized` re-marshals a map, so the key would survive |
| SQLite, views, canonical order | none | gap (C11) |

### Audit, CLI, host
| Behaviour | Test | Verdict |
|---|---|---|
| v2 to v5 migration accepts `ddns.update`; target rule | `migrate_v2_test.go` | ok (root only: skipped elsewhere) |
| `ctl ddns`, `ctl ddns update ID`, foreign ID exit 2, documented forms | `TestCtlDDNS`, `TestDocumentedCtlFormsParse` | ok |
| `ParseLinks` new fields | none | gap (C26) |

### Purposes (O2)
| Property | Asserted? |
|---|---|
| A restart sends nothing already published | yes |
| A stop answer holds until the hash changes | yes in the engine; the hash's side is not (C6) |
| Secrets never in results | yes for echoed bodies; not for URL errors (C14) |
| In-place update keeps TTL and proxied | yes (exact bodies) |
| DuckDNS IPv6-only does not set A | yes |
| Requests leave from the uplink's address | no (C16) |
| Public-only unless allowed; no redirect; TLS | public-only yes; the rest no (C17) |
| Update now audited and limited | limit half (C7); audit no (C12) |
| Entries take effect when saved | `realized` yes; the save nudge no (C10) |

## 3. Outside my lens

- C1's loop is a correctness defect; reported above because the test gap hides it.
- `TestCustomRefusesHTTPWithoutAllowInsecureHTTP` uses `http.DefaultClient` against `example.com`: a regression
  would send a real request from the test run (test-soundness).
- `zoneErr` classifies a stop by substring match on the error text (`api.go:45`): a provider body is not in the
  text today, but the coupling to `Call`'s wording is unguarded.

## Not checked

- Nothing was executed; no mutation was run.
- `internal/config/schema.json` and `internal/engine/openapi.json` were not read line by line.
- Integration tests outside the files that mention ddns were not read; C10, C11 and C13 rest on name searches.
- iproute2's JSON field names (C26) and `PrefixView.Interface` semantics (C27) were not looked up.
- `docs/`, man pages and `help.go` text.
