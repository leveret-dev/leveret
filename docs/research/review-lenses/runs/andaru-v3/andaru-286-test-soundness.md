# andaru#286 — lens: test soundness (discovery stage)

Ran in a private copy (deleted afterwards). `github.com/miekg/dns` is not in the local module cache, so
`internal/ddns/rfc2136.go` was stubbed and `rfc2136_test.go` removed to make the other packages build. With that
stub, `internal/ddns`, `internal/outbound -run TestDDNS`, `internal/engine -run TestDDNS` and
`internal/config -run TestDDNS` pass once. No C compiler here, so nothing ran under `-race`.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What |
|---|--------|-------|-------|-------|------|
| C1 | Medium | default | sure (reproduced) | `internal/outbound/outbound_test.go:746-764` | `TestDDNSClientDialsTheFamily` fails about 1% of runs |
| C2 | Low | default | sure (observed) | `internal/config/ddns_test.go:68` + `nat_test.go:55` | "source without segment" passes on any schema refusal |
| C3 | Low | default (slow runner) | suspicion | `internal/outbound/outbound_test.go:733-744` | `TestDDNSJobs` synchronises acks with two 300 ms sleeps |
| C4 | Low | latent | likely | `internal/ddns/rfc2136_test.go:23-37` | RFC 2136 stand-in accepts unsigned updates and answers a bad key unlike a real server |
| C5 | Low | latent | sure | `internal/engine/ddns_test.go:135,149,186,196,221,247,282-284`, `ddns_api_test.go:21` | A missing job panics instead of failing the test |
| C6 | Low | latent | sure | `internal/ddns/ddns_test.go:84-86` | `fake.net` client treats redirects unlike the real clients |
| C7 | Low | latent | sure | `internal/ddns/custom_test.go:80` | Refusal test holds `http.DefaultClient` and a real host name |
| C8 | Low | default | suspicion | `internal/engine/ddns_test.go:48-51,268-274` | Fake links set fields no test shows the real parser fills |
| C9 | Low | latent | sure | `internal/engine/ddns_test.go:52,304-311` | Delegated-prefix path tested by a hand-built struct, bypassing `read()` |
| C10 | Nit | latent | sure | `internal/ddns/rfc2136_test.go:41-44` | `<-ready` blocks forever if the server never starts |
| C11 | Nit | default | suspicion | `cmd/andaru/main_test.go:650-656` | Handler and test share four variables with no lock |
| C12 | Nit | default | sure | `internal/outbound/outbound_test.go:763-771` | Response bodies never closed; second assertion accepts any error |

### C1 — `TestDDNSClientDialsTheFamily` is flaky (Medium, default, sure)

- **What is wrong.** The hand-written listener writes the HTTP response as soon as it accepts, without reading the
  request, then closes (`outbound_test.go:751-758`). The response can reach the client before `http.Transport` has
  registered the request on the new connection. The transport then treats it as an unsolicited response on an idle
  connection and fails the round trip.
- **Scenario.** `ddnsClient(ddns.IPv4, "127.0.0.1", true).Get(url)` at line 763. Outcome:
  `outbound_test.go:764: tcp4 from loopback: Get "http://127.0.0.1:46601/": readLoopPeekFailLocked: %!w(<nil>)`, with
  the log line `Unsolicited response received on idle HTTP channel starting with "HTTP/1.1 200 OK…"`.
- **Evidence.** Compiled test binary, `-test.run TestDDNSClientDialsTheFamily -test.count=3000`: 30 failures.
  Second run with `-test.cpu 1,2` (6000 runs): 20 failures. Host has 6 CPUs, go1.27.4, linux/amd64, no race detector.
- **Why it matters.** CI runs `go test ./...` and `go test -race ./...` on amd64 and arm64
  (`.github/workflows/ci.yml:145-146`), so four executions per CI run. The PR body's "first run had 1 failure, the
  rerun was clean" concerns vitest, not this test.
- **Fix direction for triage.** Read the request before answering (or use `httptest.NewUnstartedServer` with a
  `tcp4` listener).

### C2 — "source without segment" cannot fail on its own (Low, default, sure)

- **What is wrong.** `refusedAt` (`nat_test.go:55-62`) passes when any fault has the wanted path. A schema-level
  refusal of a `ddns` entry reports a fault on nearly every top-level field of the entry, not only the bad one.
- **Evidence.** With `refusedAt` patched to log the faults:
  - "source without segment" (wants `/ddns/0/ipv4`): `/ddns/0/ipv4 /ipv6 /name /provider /enabled /hostname /id`;
  - "force after too long": `/forceAfter /ipv6 /hostname /ipv4 /name /id /provider /enabled`;
  - "cloudflare unknown": `/settings /ipv6 /enabled /hostname /ipv4 /provider /id /name`;
  - "ipv6 check": `/ipv6/source /enabled /hostname /id /ipv4 /ipv6 /name /provider`;
  - "rfc2136 bad algorithm": `/settings/algorithm /provider /settings /name /hostname /ipv4 /ipv6 /enabled /id`.
- **Scenario.** `/ddns/0/ipv4` is in every one of those lists. So the case named "source without segment" gives the
  same verdict for any schema refusal of the entry, whatever its cause. The fault list does not show that the
  missing segment is what was refused.
- **Reasoning.** The other four cases assert a path specific to their fault, so they hold. The semantic cases each
  return exactly one fault with the expected message (all 19 checked in the log).

### C3 — `TestDDNSJobs` uses 300 ms sleeps as its only synchronisation (Low, suspicion)

- **What is wrong.** `none()` (`outbound_test.go:733-739`) waits 300 ms. It is used twice: once so "the acks follow
  the results" before `b.stop()`, once to prove a new session gets no job again.
- **False failure.** The test receives j3's result on its own subscription; the service's ack for j3 goes
  `handleDDNS` return → `ddnsDone` → session loop → `c.Ack`. If that takes more than 300 ms, `b.stop()` ends the
  session with j3 unacked. The second service (real `ddnsClient`, public-only) gets j3 again, fails to dial
  `127.0.0.1`, publishes an error result, and the second `none()` fails with "an unexpected result".
- **False pass.** If an ack were really missing, the redelivered job's result must arrive within 300 ms of
  `b.run` returning, or the test passes.
- **Evidence.** 600 runs (24 processes × 25, 4× CPU oversubscription, no `-race`): no failure. So unproven.
- **What would settle it.** Run under `-race` on a 2-core runner with contention; or replace the sleeps by reading
  the consumer's acked position from the bus.
- **Side note.** The comment says the expired job's ack is checked too. An unacked expired job is skipped again on
  redelivery and publishes nothing; it is detected only because acks are cumulative and j3 follows it.

### C4 — RFC 2136 stand-in differs from a real UPDATE server (Low, latent, likely; not run)

- **Unsigned updates.** `rfc2136_test.go:26`: `if m.IsTsig() != nil && w.TsigStatus() != nil` refuses only a
  message that carries a bad TSIG. A message with no TSIG goes to the `else` branch: recorded and answered with the
  success rcode. A real server with a TSIG update policy refuses it.
- **Bad key answer.** For a bad signature the stand-in answers NOTAUTH with no TSIG record (lines 27, 34-36 skip
  `SetTsig`). A real server (BIND) answers NOTAUTH with a TSIG record carrying BADSIG/BADKEY. With that record the
  client verifies the reply and can return an error instead of a reply, so the code would take
  `internal/ddns/rfc2136.go:85` (the `dns.ErrSig…` case) rather than line 94 (rcode). The test
  `TestRFC2136StopsOnAKeyTheServerRefuses` therefore exercises a path a real server may not produce.
- **Message.** Line 96 says "an unsigned update was taken"; the update in that test is signed, with a wrong key.
- **What would settle it.** Run against BIND or Knot with a wrong key, or read miekg/dns v1.1.73's client
  verification of a reply whose TSIG has an error and an empty MAC.
- **Unverified expected value.** Line 80 expects `"home.example.com. 0 CLASS255 AAAA"` for the delete RR. That
  depends on how miekg/dns prints a class-ANY header after a wire round trip (`CLASS255` or `ANY`). Could not run.

### C5 — a missing job panics the package's test binary (Low, latent, sure)

- `b.take()[0]` with no length check: `ddns_test.go:149, 186, 196, 221, 247`, `ddns_api_test.go:21`.
- `ddns_test.go:282-284`: when `len(jobs) != 1` is true with zero jobs, the `t.Fatalf` arguments evaluate
  `jobs[0].IPv4` and index out of range. With one job whose `IPv6` is nil, `jobs[0].IPv6.Address` in the condition
  dereferences nil.
- `ddns_test.go:135` and `:157`: `jobs[0].IPv4.Address` with a nil `IPv4`.
- **Outcome.** A regression that sends no job shows as a runtime panic. A panic stops the whole `internal/engine`
  test binary, so every later test in the package reports nothing.

### C6 — `fake.net` differs from the real clients on redirects (Low, latent, sure)

- `ddns_test.go:85`: `CheckRedirect` returns `http.ErrUseLastResponse`, so `Do` returns the 3xx response.
- The real ones return an error: `internal/outbound/ddns.go:46-48` and `internal/dnsapi/dnsapi.go:39-41`
  ("redirects are not followed"), so `Do` fails.
- A provider or Custom test that answers 3xx through the fake would see "status 302: …" where production sees
  "redirects are not followed". No test sends a redirect today.
- Same helper: it ignores `family`, `local` and `private` and always reaches `127.0.0.1`, while recording
  `"public"`. The guard is tested only in `TestDDNSClientDialsTheFamily`; that is by design, noted for the record.

### C7 — refusal test can reach the network on regression (Low, latent, sure)

- `custom_test.go:80`: `Net.HTTP` returns `http.DefaultClient`, URL `http://example.com/u`, context without
  deadline.
- If the scheme check at `custom.go:166` regressed, the test would send a real request. `http.DefaultClient` has no
  timeout, so on a runner that drops outbound packets the test hangs until the package timeout. The verdict stays
  "fail" in both cases; the cost is network use and a slow, unclear failure.

### C8 — fake links carry fields with no parser test (Low, suspicion)

- `TestDDNSSources` builds `host.AddressStatus{Temporary, Deprecated, ValidLifetime}` by hand.
- The PR adds those fields to `internal/host/links_linux.go` from `ip -j` keys `temporary`, `deprecated`,
  `valid_life_time`, tagged `json:"-"`. The diff touches no test under `internal/host`.
- So nothing shows that the real `ReadLinks` produces what the fake does. If a key name is wrong, all three stay
  zero and the IPv6 pick is the first global address; the engine tests still pass.
- **What would settle it.** A `ParseLinks` fixture taken from real `ip -j addr` output with a temporary and a
  deprecated address.

### C9 — delegated prefix path bypasses the coordinator's reader (Low, latent, sure)

- The bench's `prefixes` fake always returns an empty `generation.PrefixView` (`ddns_test.go:52`).
- The delegated host case builds `ddnsAddresses{links, delegated}` directly (`ddns_test.go:304-311`).
- So `ddnsCoordinator.read` (`internal/engine/ddns.go:177-194`), which maps `view.WANs[].Segments[]` to interface
  names and keeps only /64s, never runs with data. The setup does not create "a segment with a delegated prefix" as
  the coordinator sees it.

### C10-C12 — nits

- **C10.** `rfc2136_test.go:43`: the error of `srv.ActivateAndServe()` is dropped; if it returns before
  `NotifyStartedFunc`, `<-ready` waits until the package timeout.
- **C11.** `TestCtlDDNS`: `asked`, `method` (written in the handler goroutine) and `status`, `reply` (written by
  the test) are plain variables. Ordering comes only from the HTTP exchange. CI runs `-race`. Would settle it:
  run `go test -race ./cmd/andaru -run TestCtlDDNS -count=200`.
- **C12.** `outbound_test.go:763`: the response of the successful `Get` is discarded unclosed. Line 766 accepts
  any error as "an IPv6 client did not reach IPv4".

## 2. Inventory and verdicts

Obligations: 1 setup, 2 stand-ins, 3 same every run, 4 same everywhere, 5 isolation, 6 cleanup, 7 own logic,
8 failure message. "ok" lists what makes it hold.

| Row | Depends on / creates | Verdict |
|-----|----------------------|---------|
| `ddns_test.go` `fake`, `newFake`, `serve` | `httptest` on loopback; closed in `t.Cleanup`, which also fails on unmade requests | 1 ok (strict in-order match of method, URI, body). 2 see C6. 3 ok (mutex; `Close` waits for handlers before the leftover check). 6 ok. 8 ok |
| `fake.net` | none | 2 C6. Others ok |
| `TestCheckSendsOnlyAChangedAddress` | fake (TLS) | 1 ok: traced, three client requests in the asserted order. 3 ok |
| `TestCheckRefusesAnAnswerThatIsNotPublic` | fake | 1 ok: `100.64.1.2` not public, `2001:4860::1` wrong family; both messages traced |
| `TestRunRedactsSecrets` | fake | ok |
| `TestRunSkipsAFamilyThatIsNotDue` | none | ok: `t.Fatal` in the `HTTP` callback runs on the test goroutine because `Run` is synchronous |
| `api_test.go` Cloudflare ×5, Hetzner ×2, DigitalOcean ×3, Porkbun ×3 | fake (plain HTTP), `Endpoints` override | 1 ok. 3 ok: one due family per job, bodies come from `map` marshalling (sorted keys) and `url.Values.Encode` (sorted). 2: answers are the test's own claim of provider bodies, not checked against provider docs (not checked) |
| DuckDNS ×2 | fake | ok: one request for both families, so map order of `all` does not matter |
| `custom_test.go` per-family | fake (TLS) | 3 ok: the test splits the two families into two `Run` calls to avoid map order, as its comment says |
| Custom combined, no-match | fake | ok |
| `TestCustomRefusesHTTPWithoutAllowInsecureHTTP` | `http.DefaultClient`, `example.com` | C7 |
| `TestCheckCustom` | none | ok: `maps.Equal` on full result |
| `rfc2136_test.go` `updateServer` | UDP `127.0.0.1:0`; `Shutdown` in cleanup; wall clock on both sides of TSIG | 2 C4. 6 ok on normal exit; C10. 3/7 **unexamined by running** (library not cached) |
| `TestRFC2136ReplacesTheFamilysRecords` | stand-in | 7 expected string at line 80 unverified (C4) |
| `TestRFC2136StopsOnAKeyTheServerRefuses` | stand-in | 2 C4 |
| `TestRFC2136RetriesAServerFailure` | stand-in | read only; ok by reading |
| `outbound_test.go` bench grants change | bus in a temp dir | ok: grants mirror the service's new topics |
| `TestDDNSJobs` | real bus on a Unix socket in `os.MkdirTemp`, TLS `httptest`, wall clock for `Expires`, 300 ms sleeps, 10 s result timeout | 1 ok for the results. 3 C3. 5/6 ok: `srv.Close`, `b.stop`, `RemoveAll`, bus close all in cleanups. 8 ok |
| `TestDDNSClientDialsTheFamily` | raw TCP listener, real `ddnsClient` | 3 **fails**: C1. 4 ok (IPv4 loopback only; the IPv6 case fails in the dialer without needing IPv6). 6 C12 |
| `engine/ddns_test.go` `ddnsBench`, `coordinator`, `take`, `answer` | fake clock, fake links, fake prefixes, fake publish, state file in `t.TempDir()` | 2 C8, C9; fake `publish` always succeeds. 3 ok: no wall clock, no goroutine; `poke` is buffered and never read. 5/6 ok. Link name `pp000000000000` matches `render.KernelName("pppoe", ddnsLink)` |
| `TestDDNSSendsAChangeAndNothingAfterARestart` | bench | 1 ok, traced step by step, including `Expires` equality after the JSON round trip (both UTC, no monotonic part). 8 C5 |
| `TestDDNSForceAfter` | bench | 1 ok: 24 days not stale, 25 days stale (`>=`). 8 C5 |
| `TestDDNSBacksOffAndRaisesTheNotice` | bench | 1 ok: waits 5/10/20 s traced, notice at the third failure, one clear |
| `TestDDNSStopAnswerHoldsUntilTheEntryChanges` | bench | ok. 8 C5 |
| `TestDDNSUpdateNow` | bench | ok. 8 C5 |
| `TestDDNSAnUnansweredJobCountsAsAFailure` | bench | ok: expiry at exactly `PendingUntil`, retry at exactly `NextTry`. 8 C5 |
| `TestDDNSSources` | bench plus hand-built `ddnsAddresses` | 1 partly: C9. 2 C8. 8 C5 |
| `engine/ddns_api_test.go` `TestDDNSAPI` | bench, `withActor`, nil audit store (`beginAudit` tolerates nil) | 1 ok. 8 C5 |
| `engine/system_api_test.go` (18 → 20) | route table | ok: two new routes, GET and HEAD |
| `engine/config_integration_linux_test.go` (paths map) | root, `integration` tag | read only; consistent with `openapi.json` paths added. Not run |
| `config/ddns_test.go` `ddnsEntryMap`, `ddnsFixture` | embedded network fixture | ok |
| `TestDDNSAccepted` | fixture | ok (ran) |
| `TestDDNSValidation` (24 cases) | fixture, `refusedAt` | 1/7: C2 for "source without segment"; the other 23 raise the intended fault (logged) |
| `TestDDNSSecrets` | `seededState`, `acme*` helpers | ok (ran). The `realized` check is not vacuous: an unreadable value is returned whole and would still contain `ddns` |
| `audit/migrate_v2_test.go` | root only (skips otherwise), temp database | 7 ok by reading: one more `Append` moves the next ID 9 → 10 and the listed events 3 → 4; the `end < cut` guard still catches a missing `'ddns.update'`. Not run |
| `TestCertificateActionTargets` rows | none | ok |
| `cmd/andaru/help_test.go` forms | none | ok |
| `cmd/andaru/main_test.go` `TestCtlDDNS` | Unix socket in `t.TempDir()`, `server.Close` in cleanup | 1 ok. 3 C11. Third call does not check that no request was sent (other lens) |

## 3. Outside my lens

- Reply TSIG: `rfc2136.go:78-88` accepts an answer that carries no TSIG at all, so an unsigned forged "success"
  may be taken as an update.
- `internal/outbound/outbound.go`: a DDNS publish error is sent on `aliasFailed`, which ends the whole session.
- `each()` and `duckdns.Update` iterate maps; with two due families the request order is random (affects logs and
  which failure the notice shows).
- `TestCtlDDNS`, `TestDDNSClientDialsTheFamily`: the local-address binding and "no request sent for a foreign ID"
  are not asserted.
- No test for the RFC 2136 TCP fallback, the Update-now 10 s limit at the API, or `internal/dnsapi` on its own.

## 4. Not checked

- Anything that needs `github.com/miekg/dns`: all three RFC 2136 tests were read, not run.
- `-race` runs of any test (no C compiler).
- Root integration suites (`audit`, `engine` integration, `ctl`) and `shellspec`; `web/` is unchanged.
- Provider fake answers against the providers' real documentation.
- arm64 behaviour (only amd64 available).
