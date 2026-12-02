# andaru#286, lens `test-soundness`: discovery report

Checkout `andaru-286`, `git diff base pr`. Pre-walk subagent ran and its list was used as a cross-check (items 1, 3, 5, 7, 8 overlap with rows below; its item 6 is recorded as C6).

What was run (private copy, since deleted): `go test ./internal/ddns/ -count=30` (pass), `go test ./internal/outbound/ -run DDNS -count=30` (1 failure, see C1), `go test ./internal/engine/ -run DDNS -count=5` (pass), `go test ./cmd/andaru/ -run CtlDDNS -count=20` (pass). `-race` was not run: this host has no cgo. Root-only tests were not run.

## 1. Candidates

### C1. `TestDDNSClientDialsTheFamily` fails intermittently: the stand-in server answers before it reads the request
- Reach: `default`. Confidence: `sure` (reproduced: 1 failure in 30 runs).
- Where: `internal/outbound/outbound_test.go:746-772` (the accept loop at 752-761, the assertion at 764).
- What is wrong: the hand-written HTTP server accepts, writes a complete response at once and closes, without reading the request. A real HTTP server reads the request first. Go's transport treats bytes that arrive before it wrote the request as an unsolicited response and fails the round trip.
- Scenario: the server goroutine wins the race against the client's request write. Observed output:
  `Unsolicited response received on idle HTTP channel starting with "HTTP/1.1 200 OK..."` then
  `outbound_test.go:764: tcp4 from loopback: Get "http://127.0.0.1:42025/": readLoopPeekFailLocked: %!w(<nil>)`.
- Consequence: a failure that is not a defect, on any run of `go test ./...` and `go test -race ./...` in CI (the race build shifts timing, so the rate there is unknown). Reruns and lost trust in the outbound suite. The PR body's "1 failure on first run, rerun clean" was attributed to vitest, so this was not noticed.
- Reasoning: the stand-in drifts from a real server in order of operations (obligation 2), and the verdict then varies with scheduling (obligation 3). Reading the request (or using `httptest.NewServer`) removes it.
- Also in this test: the three response bodies are never closed (lines 763-770), and each `ddnsClient` call clones a transport that is never closed. With `Connection: close` nothing stays open, so no consequence I can name.

### C2. `TestDDNSJobs`: both "nothing more arrives" checks are fixed 300 ms waits, so the verdict depends on host speed in both directions
- Reach: `default`. Confidence: `likely` (traced, not reproduced: 30 runs passed on this host).
- Where: `internal/outbound/outbound_test.go:733-743` (`none`, and its two calls).
- What is wrong, case A (failure that is not a defect): the first `none()` doubles as "wait for the acks" (its comment says so). The ack of j3 is sent by the service's main loop after the result is published (`internal/outbound/outbound.go:168-170`). If that takes longer than 300 ms (loaded CI runner, race build), `b.stop()` cancels the session before the ack, the bus redelivers j1 or j3 to the second service, which runs it with the real `ddnsClient` (`DDNS` is nil on the second `Service`), and its result (an error result: public-only dial to loopback) arrives in the second `none()` and fails the test.
- What is wrong, case B (pass that should be a failure): if acks were really lost, the redelivered job's result must be consumed, run and published within 300 ms of the second service attaching. On a slow host it arrives later, the test has returned, and the buffered channel absorbs it silently.
- Consequence: an occasional red CI run without a defect, and "every job was acked, the expired one too" can pass with a broken ack path. The expired job j2 never produces a result in either session, so its ack is not observable by this test at all: the claim in the test comment (lines 661-662, 732) is not established for it.
- What would settle it: run with `-race -count=200` under CPU pressure; or inject a delay before `c.Ack` and observe case A.

### C3. `updateServer` does not behave like a TSIG server on a bad key, so the test named for a refused key passes through a different branch
- Reach: `default` (every run takes the same path). Confidence: `likely`; the real-server behaviour rests on memory of RFC 8945 and BIND, not checked against a server.
- Where: `internal/ddns/rfc2136_test.go:25-38`, reaching `TestRFC2136StopsOnAKeyTheServerRefuses` (86-98).
- What is wrong: on a failed TSIG check the stand-in answers NOTAUTH with no TSIG record at all. A real server answers NOTAUTH with an unsigned TSIG record carrying BADSIG or BADKEY. With the stand-in, miekg's client sees no TSIG in the reply and verifies nothing, so the outcome comes from the rcode branch (`internal/ddns/rfc2136.go:94`). With a real server the client verifies the reply's TSIG and returns an error, so the outcome comes from the `ErrSig/ErrSecret/ErrKeyAlg/ErrTime` branch (`rfc2136.go:85-86`) only if the error is one of those four; any other error from the verification falls to line 88 and is not a stop answer.
- Second drift in the same stand-in: it accepts and records unsigned updates (`m.IsTsig() != nil && ...` at line 26 lets an unsigned message through with the configured rcode). A real server with an update policy refuses them. The test at line 95 turns that into its assertion, so the consequence is limited to the first drift.
- Consequence: a pass that may hide a defect. The "failed TSIG check is a stop answer" claim of the PR body has no test that reaches its branch, and whether a real bad-key answer yields `Stop` is unknown from the suite. If it does not, an entry with a wrong key is retried forever with backoff instead of held, and the operator sees a different notice.
- What would settle it: make the stand-in answer as BIND does (TSIG record with `Error: RcodeBadSig`, empty MAC) and see which branch `rfc2136Send` takes.

### C4. `fake.net` returns the test server's own client and ignores `family`, `local` and `private`, so provider tests pass in situations the real client refuses
- Reach: `default`. Confidence: `sure` about the difference; consequence is `suspicion`.
- Where: `internal/ddns/ddns_test.go:77-88`, reaching every provider test in `api_test.go`, `custom_test.go` and `ddns_test.go`; the same shape at `internal/outbound/outbound_test.go:684` (`TestDDNSJobs`).
- What is wrong: the real `Net.HTTP` (`internal/outbound/ddns.go:29-49`) binds `local`, forces the family's network, and refuses non-public destinations unless `private`. The stand-in records the arguments and then connects to 127.0.0.1 regardless. So:
  - `TestCheckSendsOnlyAChangedAddress` uses `Local: "192.0.2.10"` (not an address of the host) and check services on loopback with `private=false`; with the real client both the bind and the public-only guard fail.
  - `TestCustomPerFamilyEscapesEachContext` sends an "ipv6" request from `2001:4860::1` to an IPv4 loopback server.
  - Every API provider test asks for a public-only client and reaches loopback.
  - The stand-in also sets its own `CheckRedirect` (line 85) returning `http.ErrUseLastResponse`; the real client returns an error. A provider that answers 3xx is therefore seen differently: the stand-in hands the 3xx response to the provider code, the real client fails the request.
- Consequence: the tests assert that the right arguments were asked for, which is sound as far as it goes, but no test joins `ddns.Run` to the real `ddnsClient`. Behaviour that depends on the pair (for example the check running over the bound uplink address, or a 3xx answer from a provider) can be wrong with all tests green. Named as a pass that could be a failure; I found no concrete broken behaviour.

### C5. `TestCustomRefusesHTTPWithoutAllowInsecureHTTP` hands the code under test `http.DefaultClient` and a real host
- Reach: `latent` (only when the guard regresses). Confidence: `sure`.
- Where: `internal/ddns/custom_test.go:79-86`.
- What is wrong: the client is the process-wide default (follows redirects, honours proxy environment variables) and the URL is `http://example.com/u`. Today the guard at `internal/ddns/custom.go:166` returns first and nothing is sent.
- Scenario: the guard is broken by a later change. The test then sends a real request to the internet. With network access the answer is 200 and the test fails on `o.OK`; offline or behind a proxy the request errors and the test fails on the message. So the verdict is still a failure, but it depends on the network and takes up to the client's timeout (none set on `DefaultClient`, bounded only by the test timeout if the connection hangs).
- Consequence: an outbound request from CI and from developers' machines, and a possible hang instead of a prompt failure, exactly when the test is needed.

### C6. `TestRFC2136RetriesAServerFailure` discards the server's record of what it received
- Reach: `default`. Confidence: `sure`. Mostly another lens's question (does it test what it names); recorded here for the helper misuse.
- Where: `internal/ddns/rfc2136_test.go:100-108` (`host, port, _ := updateServer(...)`).
- What is wrong: the name says "retries", the body asserts only `OK` false, `Stop` false and the error text. The count of updates the server received is thrown away, so nothing establishes that the update was sent once, sent signed, or sent at all beyond the rcode coming back.
- Consequence: the test's name promises a property (a retryable failure) that is only half stated; a change that sends the update twice within one job, or sends it unsigned, passes.

### C7. Root-only audit migration test: the new `ddns.update` checks run only in the root container job
- Reach: `supported`. Confidence: `sure` about the skip; no wrong verdict found.
- Where: `internal/audit/migrate_v2_test.go:18-20, 36, 81-83, 95-101`.
- What is wrong: `t.Skip` unless euid 0, so on a developer run and in the plain `go test ./...` CI step the new assertions (append of `ddns.update`, next ID 10, 4 listed events) are skipped silently. They run in `scripts/ci/root-tests.sh`. The slice at line 36 now ends at `'ddns.update'`; it relies on `ddns.update` being the last action in the CHECK list (it is, `internal/audit/sqlite.go:27`). The next action appended after it will leave `'ddns.update'` inside the v2 DDL unless this line is edited again, and the only guard (`end < cut`) does not catch that.
- Consequence: a latent wrong setup. After the next action is added, the "v2" database the test builds would already accept later actions, and the migration could be broken with the test still green for them. Not checked: I did not run the test as root.

### C8 (outside lens). `TestDDNSClientDialsTheFamily`: the IPv6 case accepts any error
- Reach: `default`. Confidence: `sure`.
- Where: `internal/outbound/outbound_test.go:767-769`.
- What is wrong: `ddnsClient(ddns.IPv6, "", true).Get(url)` must fail, and any failure satisfies it, including the C1 flake's failure and a client that cannot dial at all. Not probed further.

### Closing row: faults with no consequence I can name
- `internal/ddns/rfc2136_test.go:43-44`: `ActivateAndServe`'s error is discarded and the test waits on `ready` with no timeout. If the server failed to start, the test hangs until the package timeout instead of reporting why.
- `internal/ddns/rfc2136_test.go:80`: the expected update section (`CLASS255`) is miekg/dns's `String()` output for an ANY-class record; it depends on the pinned library's formatting, not on the wire content.
- `internal/outbound/outbound_test.go:727-731`: `t.Fatalf` is called with `mu` held. No handler is in flight at that point, so `srv.Close` in cleanup does not block.
- `internal/engine/ddns_test.go:111`: `jobs[0].Expires != b.now.Add(ddnsJobFor)` compares `time.Time` structs with `!=` after a JSON round trip. It holds today because both sides are UTC without a monotonic reading; `Equal` is the comparison that cannot break.
- `internal/ddns/ddns_test.go:39-46`: when a test has already failed with `t.Fatal`, the cleanup adds "N requests not made", a second message that is a consequence of the first.
- `cmd/andaru/main_test.go:662-668`: `out` and `diag` are not reset before the third call, so a failure message there would print the earlier calls' output.
- `internal/engine/system_api_test.go:89`: the route count is a hard-coded 20; a failure says how many, not which route.

## 2. Inventory and verdicts

Obligations: 1 setup, 2 stand-ins, 3 same every run, 4 same everywhere, 5 isolation, 6 cleanup, 7 own logic, 8 failure message.

| Row | What it claims / creates | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|---|
| `ddns_test.go` `fake`, `newFake`, `serve` | ordered exchanges on an `httptest` server | ok: every request is compared on method, URI, listed headers and body | answers are canned; see C4 for the client side | ok: sequential, mutex held | ok: loopback only | ok: per test | ok: `t.Cleanup` closes, reports unmade requests | ok: bodies compare as exact strings; `json.Marshal` of maps is key-sorted so the expected bodies are stable | ok, minor double message (closing row) |
| `ddns_test.go` `fake.net` | a `Net` reaching the fake | ok | **C4** | ok | ok | ok: `asked` is per call | n/a | ok | ok |
| `ddns_test.go` `settings`, `outcome` | helpers | ok | n/a | ok | ok | ok | n/a | ok: `outcome` fails on a missing family | ok |
| `TestCheckSendsOnlyAChangedAddress` | check sees last address, then a changed one | ok: traced, 3 client requests as asserted | C4 (local 192.0.2.10 never bound) | ok | ok | ok | ok | ok | ok |
| `TestCheckRefusesAnAnswerThatIsNotPublic` | CGNAT answer, wrong-family answer | ok: both messages produced by `checkOne` | C4 | ok | ok | ok | ok | ok | ok |
| `TestRunRedactsSecrets` | secret in URL and answer | ok | C4 | ok | ok | ok | ok | ok | ok |
| `TestRunSkipsAFamilyThatIsNotDue` | no request | ok: `t.Fatal` in the stub runs on the test goroutine | n/a | ok | ok | ok | n/a | ok | ok |
| `api_test.go` Cloudflare x5, Hetzner x2, DigitalOcean x3, Porkbun x3, DuckDNS x2 | provider conversations | ok: each traced against `api.go`/`dnsapi.go`/`duckdns.go`, exchange order and bodies match | canned answers; Hetzner's 404 for a filtered zone list (line 70) rests on the author's reading of the API, from memory a list with no match is 200 with an empty array (the code handles both, so no wrong verdict); C4 | ok | ok | ok | ok | ok | ok |
| `custom_test.go` `TestCustomPerFamilyEscapesEachContext` | escaping per context, one family per run | ok: runs each family in its own `Run` to avoid map order, as its comment says | C4 | ok | ok | ok | ok | ok: expected URI, header and body verified by hand | ok |
| `TestCustomCombinedSendsOneRequestOverEitherFamily` | one request, both outcomes | ok | C4 | ok: map order does not reach the assertions | ok | ok | ok | ok | weak: `clients %v` omits the wanted value |
| `TestCustomFailsAnAnswerThatDoesNotMatch` | non-matching answer | ok | C4 | ok | ok | ok | ok | ok | ok |
| `TestCustomRefusesHTTPWithoutAllowInsecureHTTP` | http refused | ok today | **C5** | C5 on regression | C5 | ok | ok | ok | ok |
| `TestCheckCustom` | table of setting problems | ok | n/a | ok: `maps.Equal` on single-entry maps | ok | ok | n/a | ok | ok |
| `rfc2136_test.go` `updateServer` | TSIG UPDATE server on UDP loopback | ok for the signed path | **C3** | ok: `NotifyStartedFunc` gates the start; `got()` read after the reply | ok: 127.0.0.1 UDP | ok | ok: `Shutdown` in cleanup closes the socket; start failure hangs (closing row) | ok | closing row |
| `TestRFC2136ReplacesTheFamilysRecords` | signed delete+insert | ok | ok for this path | ok | ok | ok | ok | ok: `CLASS255` verified against miekg's `Class.String` | ok |
| `TestRFC2136StopsOnAKeyTheServerRefuses` | wrong key | **C3** | **C3** | ok | ok | ok | ok | ok | ok |
| `TestRFC2136RetriesAServerFailure` | SERVFAIL not a stop | ok | ok | ok | ok | ok | ok | **C6** | ok |
| `engine/ddns_test.go` `ddnsBench`, `coordinator`, `take`, `answer` | coordinator with fake clock, links, entries, publish; state in `t.TempDir()` | ok: link name `pp000000000000` matches `render.KernelName("pppoe", ddnsLink)`; address fields match what `host.ParseLinks` emits (`ipv4`/`ipv6`, scope `global`) | ok: `publish` decodes the same events the bus carries; `links` matches `ParseLinks` output | ok: no real clock in decisions (`c.now`), job IDs random but only compared for inequality | ok | ok: all state per bench | ok: `t.TempDir` | ok | ok |
| `TestDDNSSendsAChangeAndNothingAfterARestart` | change, wait, restart, change | ok: traced | ok | ok | ok | ok | ok | ok (closing row on `!=`) | ok |
| `TestDDNSForceAfter` | 25 days | ok: 24 days none, 25 days due | ok | ok | ok | ok | ok | ok | ok |
| `TestDDNSBacksOffAndRaisesTheNotice` | 5/10/20 s, notice at 3, clear | ok: traced through `failed`, `tell` | ok | ok | ok | ok | ok | ok | ok |
| `TestDDNSStopAnswerHoldsUntilTheEntryChanges` | hold over restart | ok | ok | ok | ok | ok | ok | ok | ok |
| `TestDDNSUpdateNow` | force and 10 s limit | ok | ok | ok | ok | ok | ok | ok | ok |
| `TestDDNSAnUnansweredJobCountsAsAFailure` | expiry, backoff, late answer | ok | ok | ok | ok | ok | ok | ok | ok |
| `TestDDNSSources` | address picks, check cadence, host | ok: traced; `fd00::1` skipped by `IsPrivate`, `::2` wins on lifetime | ok | ok | ok | ok | ok | ok | ok |
| `engine/ddns_api_test.go` `TestDDNSAPI` | status and update routes | ok | ok: recorder + `withActor` | ok: map iteration order does not matter | ok | ok | ok | ok | ok |
| `engine/config_integration_linux_test.go` path map | 4 new contract paths | ok | n/a | ok | integration tag, root container only | ok | n/a | ok | weak: prints a count only |
| `engine/system_api_test.go` count 18→20 | status routes | ok | n/a | ok | ok | ok | n/a | ok | closing row |
| `outbound_test.go` bench grants | `ddns-result/+`, `ddns.Filter` | ok: same grants as `socket_linux.go` adds | bus is real | ok | ok | ok | ok: dir removed, bus closed | ok | ok |
| `outbound_test.go` `TestDDNSJobs` | jobs over a real bus | ok for the results; ack claim not established for j2 | C4 (client stand-in) | **C2** | **C2** (slower runners) | ok | ok | ok | ok |
| `outbound_test.go` `TestDDNSClientDialsTheFamily` | real `ddnsClient` on loopback | ok | **C1** | **C1** | C1 | ok | listener closed; bodies not closed (C1 note) | C8 | poor on the flake: `readLoopPeekFailLocked: %!w(<nil>)` |
| `config/ddns_test.go` `ddnsEntryMap`, `ddnsFixture` | entry on the shared fixture | ok: fresh map per call, `nil` deletes a key | n/a | ok | ok | ok: `fixtureMap(t)` is rebuilt per call | n/a | ok | ok |
| `TestDDNSAccepted`, `TestDDNSValidation` | accepted and refused entries | not traced case by case against `config/ddns.go` (see Not checked) | n/a | ok: map-ordered subtests are independent | ok | ok | n/a | not fully checked | ok: `refusedAt` names the path |
| `TestDDNSSecrets` | secret life cycle | sequence read, not traced into `acmeCreate`/`acmeReplace` helpers | n/a | ok | ok | ok | n/a | not fully checked | ok |
| `cmd/andaru/main_test.go` `TestCtlDDNS` | CLI against a Unix-socket server | ok | ok: `replySocket` is a real `http.Server` | ok: handler-written variables are read after the reply; other tests in the file use the same pattern | ok | ok | ok: `server.Close`, `t.TempDir` | ok | closing row |
| `cmd/andaru/help_test.go` two forms | documented forms parse | ok | n/a | ok | ok | ok | n/a | ok | ok |
| `audit/migrate_v2_test.go` | v2 DB migrates, accepts `ddns.update` | ok today; **C7** latent | n/a | ok | root only (**C7**) | ok | not checked | ok today | ok |

## 3. Outside my lens

- C8 above.
- `TestCtlDDNS` third call checks only the exit code; `asked` still holds the previous path, so "refused before any request" is not established.
- `TestDDNSJobs`: no assertion distinguishes "expired job skipped" from "expired job run and its result lost"; only the request list at line 723 does, which is sufficient for the request but not for the ack.

## Not checked

- `-race` runs (no cgo here); CI runs them and C1/C2 timing may differ there.
- Root-only and `integration`-tagged tests (`migrate_v2_test.go`, `config_integration_linux_test.go`) were read, not run.
- `TestDDNSValidation` and `TestDDNSSecrets`: each case was not traced into `internal/config/ddns.go` and the shared helpers (`accepted`, `refusedAt`, `acmeCreate`, `acmeReplace`, `seededState`), which predate this PR.
- Provider answer bodies were compared with the code that parses them, not with the providers' published documentation; the Hetzner 404 note and the TSIG bad-key behaviour in C3 rest on memory.
- shellspec and web tests: the diff touches none.
