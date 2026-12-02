# andaru#286, lens: failure-paths (discovery)

Method: read the PR body and the full text of `internal/engine/ddns.go`, `ddns_api.go`, `internal/ddns/*.go` (non-test),
`internal/outbound/ddns.go`, `internal/dnsapi/dnsapi.go`, `internal/config/ddns.go`, and the diffs of the wiring files.
Other side read: `bus.Consume`/`retry` (`internal/bus/consumer.go`), `writeFileAtomic`, `generation.ReadPrefixView`,
`TestDDNSForceAfter`. Nothing was run; every candidate is from reading.

## 1. Candidates

### C1. forceAfter + a "record already holds the address" answer loops without bound
- Impact **High** (unbounded provider API calls and journal output; ends in rate limiting and a false "failing" notice).
  Reach **supported** (`forceAfter` set, provider cloudflare / hetzner / digitalocean / porkbun). Sure (by reading).
- `internal/engine/ddns.go:505` (`if !o.o.Unchanged || fs.PublishedAt.IsZero() { fs.PublishedAt = now }`), with `:419`
  (`stale`) and `:524` (`c.nudge()`).
- Scenario: entry with `forceAfter: 25`, address stable for 25 days. `job()` sees `stale`, sets `Due`, sends. The four API
  providers find the record already holds the address and answer `Outcome{OK: true, Unchanged: true}`
  (`internal/ddns/api.go:75, 133, 170, 226`). `handle` does not advance `PublishedAt` for an unchanged answer, resets
  `Failures/NextTry`, and nudges. The next `schedule` finds `stale` still true, `due()` returns 0, and a new job goes out
  at once. Nothing breaks the cycle: no backoff applies to success. Each turn costs a zone lookup (up to N candidate
  names) plus a record lookup per family, and one "dynamic DNS updated" log line in each service.
- The loop ends only when the address changes, or the provider starts answering 429 (then it backs off, counts
  failures, raises the notice, and resumes on the next success).
- `TestDDNSForceAfter` (`internal/engine/ddns_test.go:145`) stops at the forced job and never answers it, so the test
  cannot see this. Custom, DuckDNS and RFC 2136 never answer `Unchanged`, so they are not affected.

### C2. Custom request sent with an empty address when one family has none
- Impact **High** (wrong data sent to the provider and reported as success). Reach **supported** (Custom, two families,
  template naming both). Likely.
- `internal/ddns/custom.go:128-141` (`values[...]` lookup, missing key expands to `""`), `:108` (combined uses `all`).
- Scenario A (combined): entry publishes IPv4 (check) and IPv6, URL `...?ip={ipv4}&ip6={ipv6}`. The IPv4 check fails
  (`ddns.go:173`, family not added to `all`), or the IPv4 uplink is down so the engine omits the target
  (`engine/ddns.go:416`). IPv6 is due, so the combined request goes out with `ip=` empty. Many dyndns-style services
  read an empty address as "use the request's source" or "clear the record". The IPv6 outcome is `OK`, the entry shows
  published. `CheckCustom` validates placeholders against the families the entry publishes, not against the ones that
  have an address in this job.
- Scenario B (perFamily): a template that names `{ipv6}` in the IPv4 request (allowed: both are published) gets the same
  empty value when IPv6 is waiting.
- What settles it: a custom test with `all` missing one family that the template names.

### C3. A clock that is wrong at boot turns into a permanent hold for RFC 2136
- Impact **Medium** (entry stops updating until edited or Update now; notice text says the provider refused).
  Reach **supported** (box without a battery-backed clock, update sent before time sync). Suspicion.
- `internal/ddns/rfc2136.go:85` (`dns.ErrTime` is a stop answer) and `:94` (`NOTAUTH` is a stop answer; a server answers
  TSIG BADTIME as NOTAUTH).
- Scenario: engine starts, address differs from state, job runs while the clock is off by more than the 300 s fudge.
  Server answers NOTAUTH/BADTIME, or the client rejects the reply with `ErrTime`. Outcome `Stop: true`; the engine holds
  the entry (`engine/ddns.go:395`) with no retry after time sync. Cause shown: "the server's answer is not signed with
  the key" or "the server answered NOTAUTH".
- Also under this row: `ErrSig` on the reply is reported as failure + stop although the server may have applied the
  update (obligation 3). Low.
- What settles it: an in-process server answering BADTIME, and a look at how early the first job can leave after boot.

### C4. Porkbun: a transient 400 on the domain lookup becomes a stop answer
- Impact **Medium**. Reach **supported**. Suspicion.
- `internal/dnsapi/dnsapi.go:223` (`status == 400 || status == 404 || ... != "SUCCESS"` all mean "try the next name"),
  `internal/ddns/api.go:205-207` (`domain == ""` is `Stop: true`).
- Scenario: Porkbun answers 400 or a non-SUCCESS 200 for a reason other than "not your domain" (rate limit, API
  maintenance). Every candidate name is skipped, `PorkbunDomain` returns `""` with no error, and the entry is held with
  "no domain holds X, or the API keys are not valid". The lookup moved from ACME, where a wrong "not found" fails one
  order; here it holds the entry for good.
- Same shape, weaker: `CloudflareZone` treats a 200 with `success: false` or an empty result as "no zone" → stop
  (`dnsapi.go:165`, `api.go:59`). What settles it: the providers' documented error bodies for throttling.

### C5. Link and prefix read failures are silent
- Impact **Medium** (all interface/check/host entries stop following address changes, and nobody is told).
  Reach **latent** (needs `host.ReadLinks` or `ReadPrefixView` to fail persistently). Sure about the silence.
- `internal/engine/ddns.go:179-182` store `linksErr`/`prefixErr`; nothing logs them and nothing counts them as a
  failure. `own()` turns them into `Waiting = "the links do not read"`, and a waiting family is skipped in `job()`
  (`:416`) without touching `Failures`. No log line, no notice; only `GET /status/ddns` shows it, and without the error.
- Wrong cause (obligation 4): with `linksErr` set, a delegated host source reports "the segment has no prefix yet"
  (`:262-270`: `a.link` fails, `ok` is false, prefix stays invalid), not "the links do not read".
- A delegated prefix that is not a /64 or does not parse is dropped silently at `:188` and reported as "no prefix yet".

### C6. Notice left raised, with untrue text, after the entry changes or the hold is lifted
- Impact **Low**/Medium (operator is told "not tried again until the entry changes" about an entry that changed).
  Reach **supported**. Likely.
- `internal/engine/ddns.go:294-298` resets the state of a changed entry but does not clear `ddns/<id>`; `updateNow`
  (`:585`) lifts the hold the same way. The clear only happens on the next success (`:521`) or on disable (`:300`).
- Scenario: stop answer, notice raised. Operator fixes the entry; the new entry waits ("the uplink has no address yet",
  an unresolved secret) or fails once or twice (below the 3-failure threshold). The old notice stays, now false.

### C7. A success for one family clears the failure state of a family that was not in the job
- Impact **Low**. Reach **supported**. Likely.
- `internal/engine/ddns.go:516-522`: `failure == ""` resets `Failures`, `Held` and clears the notice, judged only on the
  outcomes present in this result.
- Scenario: IPv4 failed three times (notice raised), then the IPv4 uplink loses its address (family skipped as
  waiting). IPv6 changes and publishes fine. The notice clears and `Failures` is 0 while IPv4's `Result` is still
  `failed`. For a held entry the same path un-holds it (only reachable through Update now, since a held entry sends
  nothing else).

### C8. A held entry can lose its notice for good
- Impact **Medium** (hidden and harmful: entry never retried, nobody told). Reach **latent**. Suspicion.
- `internal/engine/ddns.go:559-562`: when the raise fails to publish, the error is logged and `told` forgotten. A normal
  failure raises again at the next retry, but a held entry never fails again, so the raise is never repeated.
- Same end state after a state-file loss is the reverse and harmless (hold forgotten, one more try).

### C9. An unanswered job is not marked on any family, so some retries never happen
- Impact **Low**. Reach **supported** (andaru-outbound down or slow). Likely.
- `internal/engine/ddns.go:387-389`: the timeout calls `failed(...)` but sets no family's `Result` to `failed`, and
  `job()` retries only on `st.Failures > 0 && fs.Result == "failed"` (`:420`).
- Scenario: Update now while andaru-outbound is down. `forced` was cleared when the job was published (`:320`). After
  3 minutes the entry shows `failures: 1`, but nothing is due, so the operator's request is dropped and `Failures`
  stays at 1 until some later success. An address change or a passed `forceAfter` still retries (their own conditions
  hold).
- Related: a result that arrives just after `PendingUntil` (the job's context deadline is the same instant,
  `outbound/ddns.go:80`) is dropped at `:471`, so a real publish is recorded as "andaru-outbound did not answer" and
  sent again. The repeat is idempotent.

### C10. Update now answers 202 and audits success when it did nothing
- Impact **Low**. Reach **default**. Sure.
- `internal/engine/ddns.go:580-582` returns `true, nil` inside the 10-second limit; `ddns_api.go:80` then records
  `ddns.update` as success and answers `{"ok": true}`. If the first forced job already failed within those 10 seconds,
  the second call is told it was accepted and nothing is sent. Same for an entry whose secret is unresolved or whose
  families are all waiting: accepted, nothing sent, `forced` kept for later.

### C11. `LastCheck` is consumed before the job is known to be published
- Impact **Low**. Reach **latent** (engine's own bus publish fails). Sure.
- `internal/engine/ddns.go:448-450` sets `st.LastCheck = now` inside `job()`; `schedule` then may fail to publish
  (`:316`) and `continue`. The check is not asked again for 5 minutes although no job left.

### C12. A check that failed once forces a provider update on the retry
- Impact **Low**. Reach **supported**. Likely.
- `internal/engine/ddns.go:420` marks the family `Due` after a failed check; `ddns.go:178` (`f.t.Due || ...`) then sends
  to the provider even when the retried check sees the address already published. One transient check-service error
  costs one provider update.

### C13. First check service failing is hidden by the fallback
- Impact **Low**. Reach **supported**. Sure.
- `internal/ddns/ddns.go:204-210`: the errors of earlier services are dropped when a later one answers. A dead first
  service costs a failed request (up to the 30 s client timeout) on every check, and no log or status shows it.

### C14. A secret missing from the store is sent as an empty credential
- Impact **Medium** (provider answers 401, entry held, cause shown as bad credentials). Reach **latent**. Suspicion.
- `internal/config/ddns.go:324-325`: `core[s.ref.Secret]` is read without checking presence; a missing entry gives
  `Value: ""`, which goes into the job. Only `Unresolved` references are treated as absent.
- What settles it: whether a resolved reference can ever outlive its secret (restore, pruning).

### C15. The job's expiry is checked before the slot wait, not after
- Impact **Low**. Reach **supported** (more than 4 slow jobs). Sure.
- `internal/outbound/ddns.go:70-80`: a job that waits past `Expires` for a slot still runs, with a context that is
  already expired. If anything in the provider path does work before its first context check, it runs for a job the
  engine already replaced; otherwise it publishes a "context deadline exceeded" result the engine drops.

### C16. No containment for a panic in a job
- Impact **High** if it happens (andaru-outbound crashes; the unacked job is redelivered until it expires, then the
  engine publishes it again, so notification delivery, alias fetches and ACME go down with it). Reach **latent**:
  I found no panic path in the providers. Suspicion.
- `internal/outbound/outbound.go` (new `go func(m bus.Message)` for ddns): no `recover`, and none elsewhere in the
  package, so this follows the existing convention.

### C17. Permanent errors that are retried for ever, bounded
- Impact **Low**. Reach **supported**. Sure.
- Custom never produces a stop answer (`custom.go`, every `failed(..., false)`): a 401 is retried every 5 minutes
  indefinitely. dyndns-style services ban clients that repeat a refused update.
- RFC 2136 with a TSIG secret that is not base64 fails as a plain error (`rfc2136.go:87`), not a stop.
- `Run` with an unparsable `Address` (`ddns.go:170-175`) is a plain failure.
- All bounded by the 5-minute backoff and surfaced by the notice after 3 failures.

## 2. Inventory

Obligations: 1 followed to end, 2 prior effects, 3 truth to caller, 4 real cause, 5 bounded, 6 fallbacks, 7 unexpected,
8 absent/malformed.

| # | Operation | Verdict |
|---|---|---|
| E1 | `load()` state file read/parse (`engine/ddns.go:140`) | OK. Missing file → empty. Any other error or `entries: null` → warned, empty; a null entry value is handled as new (`:294`). Effect: everything is sent once more, holds forgotten. Bounded. |
| E2 | `save()` (`:159`) | OK with a note. Failure warned once per schedule (≤ once a minute plus results). Memory state stays right; after a restart the stale file re-sends and forgets holds. |
| E3 | `c.entries` in `schedule` (`:282`) | OK. Warned, retried in a minute, no state change. |
| E4 | `c.links` / `c.prefixes` in `read` (`:179`) | **C5**. |
| E5 | Address parse and pick (`own`, `host`) | OK for malformed addresses (skipped). `host` wrong cause under C5. |
| E6 | `bus.NewEvent` + publish of the job (`:312`) | Warned, retried next minute, `forced` kept, `Pending` not set: OK. **C11** for `LastCheck`. |
| E7 | Job never answered (`due`, `:383`) | Counted as failure with backoff: bounded. **C9**. |
| E8 | `handle`: gap, undecodable, wrong type, unknown request | OK. Logged or dropped; entry falls back to the 3-minute timeout. An `OK` outcome with an empty `Address` would be stored as published `""` and re-sent (obligation 8, latent: every provider path fills `Address`). |
| E9 | `handle`: `c.entries` fails (`:476`) | OK. Returned before any state change; `bus.retry` backs off 100 ms → 30 s, blocking only this consumer. |
| E10 | `handle`: outcomes applied | **C1**, **C7**. Partial result (one family failed, one OK) is recorded per family: OK. |
| E11 | `failed()` / backoff / hold | Bounded: 5 s doubling to 5 min; hold stops retries. OK. |
| E12 | `tell()` publish | Clear failing: retried each schedule (state kept until cleared, `:330`): OK. Raise failing: **C8**. Stale notice: **C6**. |
| E13 | `updateNow` | `entries` error → 503 + audit failure: OK. Rate limit and nothing-to-send: **C10**. |
| E14 | `status` | Error → 503, logged: OK. |
| E15 | `ddnsAPI` audit begin/finish | Audit unavailable → 503 before any effect: OK. |
| E16 | `events.Declare`, `events.Consume` at start (`socket_linux.go`) | Declare failure logged, engine continues (as alias feeds); Consume failure aborts start: OK. |
| O1 | `handleDDNS` decode/validate (`outbound/ddns.go:55`) | OK. Logged without payload, acked; engine times out. |
| O2 | Expired job | Acked, logged. **C15** for the slot wait. |
| O3 | Session ends while waiting or after `Run` | Not acked, redelivered; the update may run twice, which is idempotent: OK. |
| O4 | Result publish refused | Logged, acked; engine reports "andaru-outbound did not answer" (cause only in outbound's journal): Low, noted here. |
| O5 | Result publish fails otherwise | Session fails through `aliasFailed`, job redelivered until it expires: bounded, OK. |
| O6 | `c.Ack` fails | Session ends, reconnect: OK. |
| O7 | Panic in a job | **C16**. |
| O8 | `ddnsClient` dial (bind to a local address that left, public-only refusal, no redirect) | Plain failure with the dial error, retried with backoff: OK. A new `Transport` per call is never closed; idle connections end by the cloned 90 s idle timeout: bounded. |
| R1 | `Run`: unknown provider | Stop answer with the name: OK. |
| R2 | `Run`: address parse / wrong family | Plain failure: OK (C17). |
| R3 | `check` / `checkOne` | Non-200, unreadable, wrong family, non-public answers are all failures, not data: OK. **C13**, **C12**. |
| R4 | Provider returns no outcome for a due family | Not reachable: `each` covers `due`; duckdns and combined cover `all ⊇ due`. Had it been, the engine would read it as success and loop. |
| R5 | `redact` | Applied to every outcome through `set`: OK for raw values (see Outside my lens). |
| P1 | Zone lookups (4 providers) | Network/5xx → plain failure; 401/403 → stop by string match on "status 401/403", which `Call` produces: OK. "Not found" → stop: **C4**. |
| P2 | Cloudflare/DO find, patch, create | Each failure carries the step and status; 401/403 stop. A found-but-different record is patched (first one only). OK. |
| P3 | Hetzner get/add/set | 404 → create; create failure reported. A 200 with an unexpected body shape falls to `set_records` every time (never unchanged): Low, noted here. |
| P4 | Porkbun retrieve/edit/create | Non-SUCCESS with HTTP 200 reported as "refused", not stop: OK. |
| P5 | Custom: settings decode, URL, header line break, request, body read, status, success match, regex compile | Each a plain failure with a cause; answer snippet capped at 200 bytes. **C2**, C17. |
| P6 | DuckDNS | Non-200, `KO` (stop), unexpected body all distinguished: OK. |
| P7 | RFC 2136: settings, algorithm, exchange, truncation → TCP, rcodes, TSIG errors | **C3**, C17. A UDP timeout after the server applied the update is retried; the update is idempotent (delete RRset + insert): OK. |
| D1 | `dnsapi.Call` | Body read error, non-2xx, unreadable JSON all errors: OK. An empty 2xx body leaves `out` zero and counts as success (P3 note). |
| K1 | `prepareDDNS` `{}` with nothing stored | Validation error with the path: OK. |
| K2 | `ddnsEntriesOf` secret resolution | Unresolved → entry not sent, status says so: OK. Missing secret: **C14**. `json.Marshal(e)` error ignored for the hash (cannot fail for this type). |
| K3 | `validateDDNS` | Errors capped at 100: OK. |
| L1 | `ParseLinks` new fields | A `valid_life_time` that does not fit `uint32` would fail the whole inventory for every consumer; `ip -j` prints 4294967295 for forever, which fits. Unexamined beyond that. |
| A1 | Audit layout v5 migration | Unexamined (see Not checked). |
| C1x | `andaru ctl ddns [update]` | Envelope checked (`entries` array, `ok: true`); error statuses go through the existing path. OK by reading the diff only. |

## 3. Outside my lens

- The job carries the entry's credentials and is published **durable** on `ddns-update/<id>`; the ACME order comment in
  `outbound.go` says credentials are kept out of the bus's log for that reason.
- `redact` replaces only the raw secret value: a provider answer that echoes it URL-escaped, JSON-escaped or as Basic
  base64 passes into the error snippet, the status API and the notice. Secrets shorter than 3 bytes are not redacted.
- Custom with no `success` matcher treats any 2xx as published; dyndns2 services answer `badauth`/`nohost` with 200.
- `ddnsClient` relies on source-address routing to pick the uplink (the code's own `shortcut:` comment).
- Cloudflare/DO patch only the first of several records of a type.
- Deleting or disabling an entry leaves its records at the provider (stated in a comment, not in the PR body).

## 4. Not checked

- Nothing was executed; C1 and C2 in particular were not reproduced.
- Audit v5 migration and its test; `openapi.json`; man pages; `docs/dev/core-api.md`; `help.go`.
- Test files other than `TestDDNSForceAfter` and the start of the backoff test.
- `schema.json` beyond the `forceAfter` bounds and the family `source` enums.
- The generic config paths the collection plugs into (`rewrite`, secret pruning on delete, restore).
- Bus retention/pruning behaviour for durable jobs while andaru-outbound is away for a long time.
- `host.ReadLinks` and `delegation.ReadState` internals (which errors they can return, and how often).
- The real providers' error bodies (C3, C4 depend on them).
