## Candidates

Historical head `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Paths beginning with a test filename are relative to `tests/dns_proxy/`. Production filenames are relative to `src/usr/local/pkg/pfblockerng/dns_proxy/`.

| Reach | Confidence | File and line | Scenario, consequence and rule |
|---|---|---|---|
| default | sure | test_privilege_drop.py:254 | A non-root pytest run skips both parameters of the new no-module process test. The allowlist at lines 80–81 names only its module-enabled sibling. The checker returns 1 for the two unmatched IDs, so the skip gate can fail after pytest succeeds. testing.md:70 requires “Add a legitimate skip as its own” reason-bearing entry. |
| default | sure | test_hostile.py:93,113 | Two tests require DNS handling to complete in less than 50 ms of elapsed time. Descheduling the worker after the clock starts can fail a correct implementation. A slow implementation can still pass on faster hardware. testing.md:42 says “duration never an assertion.” |
| default | sure | test_hostile.py:165–168 | The flood test polls a collector it owns, then takes a count after 300 ms of silence. A fifth response arriving after that sample escapes detection. testing.md:42 says “Assert absence only after a completion/drain barrier.” |
| default | sure | test_hostile.py:292 | The retry test waits 100 ms after each answer, including the last. The delay does not establish that the proxy observed the upstream close before the second query. lang-python.md:18 says “No fixed-time waits to coordinate concurrency.” |
| default | sure | test_integration_unbound.py:218, frontend_helpers.py:157 | The Group Policy test delays each authoritative reply on a 300 ms timer to create overlap. If the second client is scheduled after the timer, the expected per-client answers can pass with serial requests. The two log lines checked later prove receipt, not overlap. Same fixed-wait rule. |
| default | sure | test_integration_unbound.py:117–132 | The log thread only signals for lines. When Docker logs reaches EOF before the expected line, the waiter has no finished state to inspect and waits out the entire watchdog. This affects both Unbound integration files. testing.md:42 requires observing “failed exits and premature EOF promptly.” |
| default | likely | hang_guard.py:23 | The one-shot alarm raises ordinary TimeoutError. Code under test catches that same exception, for example pfb_dns_proxy.py:541,626,655. If delivered inside a protected call, the deadline can become normal connection shutdown or an unanswered upstream, with no second alarm. Its own self-test only interrupts a busy loop without a handler. testing.md:42 requires the watchdog to interrupt owned work and “report STUCK/ENVIRONMENT distinctly.” |
| default | sure | frontend_helpers.py:331, test_dot.py:318, test_privilege_drop.py:215 | Each timer kills the proxy without recording expiry. The test then reports missing readiness, EOF or an unexpected exit status. A slow test and an independently failing proxy can produce the same diagnostic. Same distinct-watchdog rule. |
| default | sure | test_connection_limits.py:253 | The test starts a real 200 ms idle timeout, then tries to observe refusal of another connection while the first still occupies its slot. Scheduling delay can free the slot before that observation. Other tests also rely on real deadlines, including handshake expiry at line 363, stalled drain in test_hostile.py:210 and UDP silence in test_frontend_e2e.py:459. testing.md:42 says “Test timeout semantics with controlled clocks/events.” |
| default | sure | pfb_upstream_observer.py:24,47 | All five new Unbound entry points lack argument and return annotations and the module omits postponed annotations. The mypy override covers test modules, so the callbacks can pass that gate with unchecked signatures. lang-python.md:5–6 prescribes “from __future__ import annotations” and “Type-hint new functions.” |
| supported | sure | pfb_upstream_observer.py:52,55 | Socket creation/setup failure and callback registration returning false are separate branches with distinct warnings. The observer fixture always registers successfully and the missing-socket cases fail at send time. Losing either startup warning or the return that lets Unbound start would go undetected by these cases. testing.md:38 requires “every condition, not one side.” |
| supported | sure | pfsense_dot.py:86 | A valid decimal port is converted to int twice. coding.md:28 requires deriving a normalized form “once, bind to variable.” Outside lens, an overlong decimal setting can raise ValueError on Python 3.11 with its default integer conversion limit. The exception bypasses the DotConfigError fallback at pfb_dns_proxy.py:702 before plain sockets bind. |
| default | sure | frontend_helpers.py:117 | An ordinary fake upstream lookup without a matching special verdict lowercases the same question name twice for two dictionary lookups. Same “once, bind to variable” rule in coding.md:28. |
| supported | likely | test_integration_unbound.py:172, test_unbound_clause_shape.py:82 | Default pytest collects both files and unconditionally requires a reachable Docker daemon. On a host provisioned using CONTRIBUTING.md's listed prerequisites without Docker, setup fails. testing.md:48 says “Tools run directly on the host — no container.” That rule describes the toolchain and might permit a containerized test subject. The undocumented default-suite prerequisite exists either way. |
| default | sure | test_unbound_clause_shape.py:74 | The socket inventory discards all addresses except exact loopback before the test asserts its expected set. An additional wildcard listener alongside the expected loopback sockets is invisible, so this test cannot detect loss of loopback confinement. testing.md:17 requires an assertion that “would fail on regression.” |
| default | sure | test_unbound_shim.py:325 | The test enters the target directory itself before calling install(), then asserts the imported module saw that directory. Removing install's chdir leaves that assertion green. testing.md:17 requires a regression-sensitive assertion. |
| supported | sure | unbound_shim.py:449 | Outside lens. install() sets _saved, overwrites builtins and inserts a search path before chdir, outside its cleanup try block. A missing or inaccessible directory leaves all three changes behind. Retrying in the same interpreter then raises “shim already installed.” The failure test at test_unbound_shim.py:346 covers only a module raising after chdir succeeds. |
| supported | sure | pfsense_dot.py:104 | Outside lens. An OSError creating the temporary directory or writing the certificate/key is outside the load_cert_chain exception handler. _dot_setup catches only DotConfigError before any sockets bind. A full or unwritable temp directory therefore takes down plain DNS alongside DoT. |
| default | likely | test_integration_unbound.py:149, dot_helpers.py:23 | Outside lens. Both helpers return a TCP port after closing the reservation. Unbound and DoT bind it later, sometimes also requiring UDP. With parallel pytest workers a competing bind can make a correct test fail. |
| default | likely | test_integration_unbound.py:188 | Outside lens. The detached Docker run precedes the fixture's cleanup try. A client timeout after daemon-side creation, or failure starting LogTail, can leave the named container running and its authoritative thread unclosed. The clause fixture has the same gap at test_unbound_clause_shape.py:93–100. |

## Inventory

The language check covered all 25 source files using Python 3.11 grammar and inspected function declarations and exception handlers. Every file except the observer has the future import and annotated function signatures. No bare except was found. The table records the additional prescribed forms and accompanying tests checked for each file. A listed test establishes the named case only.

| File | Rule check and accompaniment |
|---|---|
| dnswire.py | Uses bytes, struct and stdlib address parsing. test_dnswire exercises hand-encoded queries, masks, compression and round trips. Hostile-input timing assertions have the defect above. |
| pfb_dns_proxy.py | The appliance launch goes through pfb_python.sh in pfblockerng.inc:4061. Plain, DoT, no-module and privilege paths have tests. Startup error handling and deadline tests have findings above. |
| pfb_upstream_observer.py | Standard-library runtime imports and injected callback names declared in stubs/python/unboundmodule.py. Typing and startup failure coverage findings above. |
| pfsense_dot.py | Reads the Resolver's XML and certificate store. Those keys belong to pfSense. test_dot checks certificate selection, key, chain, port fallback and file modes. Port normalization and failure handling have findings above. |
| proxyv2.py | Uses boolean tcp and struct packing. test_proxyv2 compares IPv4 and IPv6 TCP/UDP bytes and rejects mismatched families. |
| unbound_shim.py | Provides embedded API names. Tests compare against the real module's imports and the shared stub. Directory-change failure has the cleanup and test findings above. |
| conftest.py | Per-test copied module files, temporary directory, monkeypatch restoration and shutdown in finally. Imports the affected hang guard. |
| dot_helpers.py | Certificate subprocess has a timeout. Port reservation race above. |
| frontend_constants.py | LogFeed uses a Condition, checks its predicate and raises with observed lines on timeout. |
| frontend_helpers.py | Async exchanges await replies. Timer coordination, watchdog reporting and name normalization findings above. |
| hang_guard.py | POSIX timer is disarmed in fixture teardown. Timeout classification and interception finding above. |
| test_connection_limits.py | Asserts refusal, EOF and subsequent slot reuse. Real deadline races above. |
| test_dnswire.py | Hand-built bytes supply an oracle independent of the encoder. Round-trip assertions also inspect decoded content. |
| test_dot.py | Checks effective certificate, TLS traffic and plaintext fallback. Its child watchdog shares the diagnostic defect above. |
| test_frontend_e2e.py | Asserts wire replies, upstream headers and module lifecycle. Unanswered-query case uses a real 50 ms timer. |
| test_hostile.py | Checks error replies, drop counts and reconnect behavior. Wall-clock ceilings, sleeps and absence checks above. |
| test_integration_unbound.py | Runs real Unbound and inspects client replies and logs. Docker prerequisite, EOF handling, concurrency coordination, cleanup and free-port findings above. |
| test_listen_errors.py | Readiness races the service task. task.result() propagates early failure and the timeout path explicitly reports STUCK. |
| test_no_module.py | Covers forwarding without module files and tracks readiness and dropped queries with futures/events. |
| test_privilege_drop.py | Checks process credentials and ownership. Missing allowlist entries and watchdog diagnostic above. Appliance interpreter rule excludes these developer-host probes. |
| test_proxyv2.py | Expected bytes cover all family/transport pairs, length, invalid addresses and family mismatch. |
| test_safesearch.py | Exercises requery and blocked, missing and address-bearing targets. Boot teardown restores shim-provided builtins. |
| test_unbound_clause_shape.py | PHP tests independently compare emitted configuration to BLOCK. Python feeds that fixture to Unbound and compares sockets. Address filtering, Docker setup and cleanup findings above. |
| test_unbound_shim.py | Registry cleared around cases. Compares stub constants, injected names, callbacks and previous builtins. Successful-install CWD assertion already holds before the action. |
| test_upstream_observer.py | Exercises socket sends, malformed reports, module events and log outcomes. Startup failure branches lack corresponding fixture cases. |

**Required evidence.** The PR body links the issue and cites a live smoke run, Tier A run and a gate run at an earlier head. These are historical claims. The snapshot alone cannot establish CI or smoke status at the reviewed SHA.

**Outside my lens.** Concrete observations are marked in the candidates table.

**Not checked.** No tests, gates, runtime probes or external PR lookups were run. Full branch coverage, every prescribed form in every function, and exhaustive traversal of all repository policy references and CI configurations remain unverified. No conclusion about historical RED/GREEN ordering, signing, review or landing follows from this single-commit snapshot.
