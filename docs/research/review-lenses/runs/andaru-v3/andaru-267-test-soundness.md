# andaru#267 — lens: test soundness (discovery)

Method: read the PR body and the whole test side of `git diff base pr`, then the helpers, fixtures and production
code each test touches. Ran three things in a private copy (now deleted): one mutation of
`internal/generation/upnp.go`, one probe of `internal/config` validation output, one probe of the render the
namespace test loads. The namespace test and the web tests were not run.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | Medium | default | sure (mutation run) | `internal/generation/upnp_test.go:43` | The "unchanged file does not touch miniupnpd" assertion cannot fire for a start or restart. |
| C2 | Medium | default (CI root suite) | likely | `internal/render/upnp_integration_linux_test.go:80` | Peer file of the routed host is read once, with no wait; the project's own helper comment says the write can land after the client returns. |
| C3 | Low | default | likely | `internal/render/upnp_integration_linux_test.go:39,53-66` | The "static forward keeps its port" block misreports and its last check cannot detect what its message names. |
| C4 | Low | default | sure | `internal/render/upnp_integration_linux_test.go:46,50` | The "unmapped port" negative can never fail: nothing could deliver port 4001 to the LAN listener. |
| C5 | Low | default | likely | `internal/render/upnp_integration_linux_test.go:45,83` | The port-3000 negative has no positive control (listener up, DNAT in place). |
| C6 | Low | default | suspicion | PR body "Removing either `fib` guard fails the test" vs. the test | Removing only Andaru's guard on the mark rule looks undetected by the test as written. |
| C7 | Low | default | likely | `web/src/screens/UpnpScreen.test.tsx:98` | The fetch stand-in answers the post-save reload with the same already-consumed 404 `Response`: the fake server "forgets" the save. |
| C8 | Low | latent | sure | `internal/config/upnp_test.go:109` | `TestUPnPUplinkWithAPublicAddress` passes on any non-validation error and on a nil error. |
| C9 | Low | latent | sure | `internal/config/upnp_test.go:83` | `TestUPnPPrivateUplink` only inspects `ve[0]`. |
| C10 | Low | supported | suspicion | `internal/generation/upnp_test.go:99-116` | Fixture labelled "Recorded from miniupnpd 2.3.10 with nft 1.1.6" is visibly abridged; the userdata form it pins is unverified. |
| C11 | Low | default | sure | `internal/render/upnp_integration_linux_test.go:14-27` | The lab loads a declaration config validation refuses; render fixtures bypass validation. |
| C12 | Nit | default | sure | `internal/render/upnp_integration_linux_test.go:36` | Comment says the stand-in rule "matches the protocol byte raw"; the rule uses `meta l4proto tcp`. |
| C13 | Nit | default | sure | several | Failure output that does not name the cause (list below). |
| C14 | Nit | latent | sure | `internal/generation/realize_test.go:213` | Fake branch `systemctl start --no-block andaru-upnp.service` is reached by no test (boot start is untested). |

### C1 — vacuous "unchanged file" assertion (Medium, default, sure)

`upnp_test.go:43`:

```go
if b.net.ran("systemctl start andaru-upnp") != 0 || b.net.ran("systemctl restart andaru-upnp") != 0 || b.net.ran("systemctl stop andaru-upnp") != 0 {
```

`fakeNetworkd.ran` is a `strings.HasPrefix` match (`realize_test.go:350`). The commands `Realizer.upnp` runs are
`systemctl restart --no-block andaru-upnp.service` (and `start --no-block` at boot). `--no-block` sits between the
verb and the unit, so the first two prefixes match nothing the code can emit. Only the `stop` clause is live.

Scenario: `Realizer.upnp` regresses to restart on every apply (the property the PR body sells: "mappings survive
any apply that leaves `miniupnpd.conf` unchanged"). Checked: changing the `default: return nil` branch to
`action = "restart"` leaves `go test ./internal/generation/ -run TestUPnP` green. The lines 30, 54, 61 and 94 use the
full `restart --no-block ...` string, which shows the intended form.

### C2 — unsynchronised read of the routed host's peer file (Medium, default in CI, likely)

`upnp_integration_linux_test.go:77-82`: after `l.connects(l.wan, "10.2.0.3", 4000)` returns true, the test reads
`routed` once. The listener (`nft_integration_linux_test.go:82-97`) writes the peer after `accept`, in another
process. `TestFilterInNamespace` documents the race ("The server records the peer after accept, which can land
after the client returns") and polls for 2 s; this test polls for `web` (line 59) but not for `routed`.

Scenario: loaded CI runner (the PR body itself reports two load-induced timing failures), the Python server is
descheduled between `accept` and `write`. Outcome: `the routed host saw ""; its traffic went to the mapping` — a
false failure whose message blames the product. Settle: loop the test under CPU stress, or read with the same
poll as line 59.

The read of `mapped` at line 66 is also single-shot, but more than 2 s of negative connects precede it.

### C3 — "static forward keeps its port" block (Low, likely)

- The stand-in mapping for 8080 targets `10.2.0.2:4000` (line 39). Nothing listens on LAN port 4000 at that point
  (the `routed` listener starts at line 74). If the mapping took the port, `connects(... 8080)` fails and the test
  stops at line 57 with "the static forward did not connect". The dedicated message at line 63 ("the mapping for
  its port took it") is unreachable for that regression.
- Line 66 asserts `mapped` (port 5000) saw exactly one line, "want only the mapped connection". A hijacked 8080
  connection would go to port 4000, never 5000. The only other way to 5000 is the direct connect, already asserted
  at line 53. The check is redundant and its message names a cause it cannot observe.

### C4 — vacuous negative for port 4001 (Low, sure)

No rule in either table translates dport 4001, so `10.1.0.1:4001` can only reach the firewall's input chain. The
LAN listener on 4001 (line 46) is unreachable under any regression of the code under test short of a DNAT that
does not exist. The check proves only that the firewall itself has no listener on 4001.

### C5 — port 3000 negative without a control (Low, likely)

Line 83 expects no connection to the `filterRule: none` forward. I rendered the test's input: the DNAT is there
(`tcp dport 3000 dnat ip to 10.2.0.2`). But `l.listen` never reports a failed bind or a slow start (fixed 300 ms
sleep, pre-existing helper), and nothing in the test connects to that listener successfully. A dead listener or a
future render change that drops the DNAT gives the same green.

### C6 — PR claim about the guards (Low, suspicion)

With `fib daddr . iif type local` removed only from Andaru's mark rule: a WAN connection to `10.2.0.3:4000` is
marked, but miniupnpd's guarded jump does not translate it, so `ct status dnat` is false and the `upnp` accept
does not match. Every assertion still holds. The test appears to pin only the guard in
`packaging/miniupnpd/upnp.nft`. Settle: delete the guard in `internal/render/upnp.go`, regenerate nothing, run
`TestUPnPInNamespace` as root. Overlaps the coverage lens; reported here because the change's text states a
property of the test.

### C7 — reused `Response` in the first screen test (Low, likely)

`fetchRoutes` documents "a Response ... is used once as is". Test 1 gives `'/api/v1/config/upnp'` one
`jsonResponse(404, ...)`. `submit()` ends with `await resource.reload()`, a second GET. The same object comes back
with its body consumed; `request()` swallows the `json()` rejection (`body = undefined`), sees status 404, and
`api.upnp()` returns `null`. So after a successful PUT the fake engine says "not configured", with a read sequence
newer than `savedOverride`. The real engine returns the saved object, version 1. The test passes only because
nothing after the save looks at the form. Settle: log the second GET result, or assert the form after the save.

### C8, C9 — weak validation assertions (Low, latent)

- Line 109: `ve, _ := e.(validationError)` then "no `/upnp/externalSegment` in `ve`". A decode error of another
  type, or `nil`, passes. Today the result is one error at `/upnp/listenSegments/0` (probed), so the situation is
  the intended one.
- Line 83: checks `len(ve) != 0` and `ve[0].Path`. Today the list is exactly `[/upnp/listenSegments/0]` (probed).
  Any future error sorted before `/upnp/...` hides a regression.

### C10 — "recorded" fixture (Low, suspicion)

`upnpRulesDebug` has two expressions for rule 8 and one for rule 10, while the JSON beside it has five per rule,
so it is hand-trimmed. Whether real output prints `userdata = { my game }` for miniupnpd's raw user data
(trailing NUL, TLV framing, the handle/position header) cannot be checked offline. The description parser is
pinned only to this shape. Settle: capture `nft --debug=netlink list chain inet miniupnpd prerouting_upnp` from a
real miniupnpd and diff.

### C11 — lab declaration is not a valid configuration (Low, sure)

The test moves the LAN to `10.2.0.1/24` but keeps the fixture's ACL (`allow ... 192.0.2.0/24`, deny for
`192.0.2.10/32`). Config validation ("no `allow` rule covering a listen subnet") would refuse it; `render()` in
tests takes raw JSON and skips validation. The nft rules under test do not depend on the ACL, so the verdict is
unaffected; the rendered `miniupnpd.conf` of this lab would let no client map anything.

### C13 — diagnostics

- `cmd/andaru/upnpstatus_test.go:26`: one `Fatalf("%s %v", raw, err)` for four different conditions.
- `internal/generation/upnp_test.go:172`: `ran[len(ran)-1]` panics with index -1 if `ClearUPnP` returns nil
  without running anything.
- `internal/generation/upnp_test.go:127`: `got[0]`/`got[1]` guarded by the length check, fine; the message prints
  only `got`.
- `internal/audit/migrate_v2_test.go:38`: message still says "lacks the v3 actions" though the cut now ends at the
  v4 action.
- `internal/engine/upnp_api_test.go:227,230`: `PUT status: %d` omits the `Allow` header it also asserts.

## 2. Inventory

Obligations: O1 setup, O2 stand-ins, O3 same every run, O4 same everywhere, O5 isolation, O6 cleanup, O7 own
logic, O8 diagnostics.

| Item | Verdict |
|---|---|
| `cmd/andaru/upnpstatus_test.go` `TestWriteUPnPStatus` | O1 ok: `run` fails every command, so `ReadUPnPStatus` takes the stopped branch; bad paths are refused by the directory check and the filename pattern, both before any I/O. O2 ok: stopped `is-active` is an error in both. O3/O4 ok: `t.TempDir`, no clock; as root `CheckAncestors` runs on the temp dir, same as the sibling `ipsecstatus_test.go`. O5/O6 ok. O7 ok. O8: C13. |
| `cmd/andaru/main_test.go` four new usage rows | O1 ok: all four are refused in the argument parser (`realize.go:108-148`) before the root check or any command. O3-O6 ok: no side effect, also as root in `ctl.test`. No positive row for `upnp-ctl clear` (running it as root would call `systemctl`; correctly absent). |
| `internal/audit/migrate_v2_test.go` | O1 ok: the v2 DDL is rebuilt by cutting from `,'certificate.created'` through `'upnp.mappings_cleared'`, which is the tail of the action list; guard `end < cut` catches a missing marker. O7 ok: ids 8 then 9, three rows. O4: root-only, skipped elsewhere, run in the CI root suite. O6 ok (`t.TempDir`, `defer s.Close`). O8: C13. A v3 database, the one real installs hold, is not built by any test (outside lens). |
| `internal/audit` `TestCertificateActionTargets` rows | ok. |
| `internal/engine/config_integration_linux_test.go` route row | ok; three paths with the methods the handlers allow. |
| `internal/engine/system_api_test.go` count 16 to 18 | O7 ok: nine names, GET and HEAD. |
| `internal/engine/upnp_api_test.go` `TestUPnPAPI` | O1 ok for each step; order of mutations of `state`, `clearErr`, `a.status` traced. O2: `status` stand-in writes the engine's temp file in place with 0600, the real verb renames a root-created file over it; `runtime` only reads it, same as the WireGuard/IPsec siblings. `audits` is nil, so `beginAudit` is the no-op branch: the audit path is not set up (PR says so). O3-O6 ok: `t.TempDir`, recorder, no network. O7 ok. O8: C13. |
| `internal/generation/realize_test.go` fake `upnp` state | O2: `restart --no-block` sets `upnp = true` at once; the real unit can stay `activating` or fail. Nothing in the tests relies on the difference. `start --no-block` branch unused (C14). No handling of blocking `restart`, not needed. |
| `internal/generation/upnp_test.go` `TestUPnPPath` | ok. |
| same, `TestUPnPLifecycle` | O7 fails at line 43 (C1). Other steps ok: exact command strings, `argv` reset between steps, rollback via `timerFires`. |
| same, `TestUPnPStartsWhenInactive` | ok. |
| same, `TestParseUPnPMappings` and fixtures | O2: C10. O7 ok. |
| same, `TestReadUPnPStatusAndClear` | O1/O2 ok: the stand-in matches the real argv (`/usr/sbin/nft -j list ...`, `--debug=netlink`). O8: C13. |
| `internal/render/render_test.go` `allFacts.MiniupnpdTool` | ok; needed for the file to render. The golden test finds `upnp` by glob. |
| `internal/render/testdata/upnp.{json,links.json,golden}` | Golden re-rendered in my probe consistent with the fixture. Fixture is not passed through config validation (general property of render fixtures). |
| `internal/render/upnp_test.go` four tests | O1 ok: checked the fixtures hold what the negatives need (WireGuard 51823 disabled; OpenVPN 443 is a client, 1195 a disabled server). O7 ok. `nftFile`'s `ok` is ignored at line 46 of that file; an absent file fails the `Contains` anyway. |
| `internal/render/upnp_integration_linux_test.go` | O1: C4, C5, C11. O2: hand-added rules stand in for miniupnpd (C12); miniupnpd itself never runs. O3: C2. O4: needs root, `nft`, `ip`, `python3`, kernel `fib`/`nat`; CI passes the table file through `ANDARU_TEST_UPNP_NFT`, default path is relative to the package directory, correct for `go test`. O5/O6 ok on pass and fail: namespaces and listeners are removed by `t.Cleanup`, the inserted forward rule dies with the table or namespace. A killed test binary leaves `andaru-*-<pid>` namespaces and Python listeners (pre-existing helper). O7: C3. O8: C3. |
| `internal/config/upnp_test.go` | O1 ok today for every case (probed the error lists). O7: C8, C9. Map-ordered subtests are independent. |
| `scripts/ci/root-tests.sh`, `.github/workflows/ci.yml` | ok: `upnp.nft` is installed beside the binaries and named by env; test added to the `-test.run` list. Adds about 7 s (five 300 ms listener sleeps, four 1 s negative connects) to a 180 s budget shared by nine tests. `miniupnpd` is not installed in the container, consistent with the test not running it. |
| `web/src/screens/UpnpScreen.test.tsx` `upnpEdit` unit tests | ok; 422 path shapes match the engine (`owner()` strips the singleton name). |
| same, screen test 1 | O2: C7. |
| same, screen tests 2-4 | O1 ok: the edited value passes `checkUpnp`, so the PUT and its 422 are reached; objects as routes give a fresh `Response` per call. O3: default 1 s `findBy` waits over a large form; the PR body reports a sibling screen test timing out under load. O5: `fetch` stays stubbed between tests, each test stubs its own. The 15 s status poll never fires inside a test. |

## 3. Outside my lens

- No test builds a layout-3 audit database, the version existing installs upgrade from.
- Boot start (`bootUPnP`) and the audit row of the clear action have no test (PR says so).
- The rendered `miniupnpd.conf` is never given to miniupnpd in CI; the deny lines are pinned by text only.
- No test of the capability required by `POST /api/v1/upnp/mappings/clear`, nor of the "no actor" 403.
- `upnpDescriptions` trusts a line starting `  userdata = { `; a description that itself ends in ` }` or holds
  escapes like `\x5c` is a correctness question.

## 4. Not checked

- `TestUPnPInNamespace` was not run (needs root namespaces); C2-C6 come from reading plus a render probe.
- Web tests were not run; C7 is from reading `fetchRoutes`, `ApiClient.request` and `submit()`.
- Real miniupnpd/nft output for C10.
- `web/src/test/render.tsx` and `fixtures.ts` (pre-existing) were not read.
