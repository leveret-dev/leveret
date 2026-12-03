## Candidates

Paths below are relative to tests/dns_proxy or src/usr/local/pkg/pfblockerng/dns_proxy. T refers to .agents/policy/testing.md:42, “Synchronize — duration never an assertion.”

| Reach | Confidence | Location | Scenario and consequence | Rule |
|---|---|---|---|---|
| default | sure | test_integration_unbound.py:128 | If docker logs exits before the expected line, the pump exits its loop without recording EOF or notifying the condition. Both Docker suites wait out the watchdog for a line that can never arrive. | T, “observe exceptions, failed exits and premature EOF promptly” |
| default | sure | test_integration_unbound.py:218 | The concurrent Group Policy test delays the authoritative answer by 300 ms using frontend_helpers.py:157. If the second request arrives later, both per-client answers can still pass without the overlapping requests the case claims to exercise. | T, “never … fixed sleeps as coordination” |
| default | sure | test_hostile.py:93,113 | Two tests require completion within 50 ms. Descheduling the worker during otherwise correct parsing or resolution fails the build. | T, “never elapsed-wall-clock floors or ceilings” |
| default | sure | test_hostile.py:166–167 | The collector polls for four replies and waits another 300 ms before counting. A fifth delayed reply arriving after the snapshot escapes detection. | T, “Assert absence only after a completion/drain barrier.” |
| default | sure | test_hostile.py:292 | The reconnect test sleeps 100 ms hoping the upstream close has arrived. A delayed FIN changes which connection state the second query exercises. | T, “no settling wait” |
| default | sure | test_privilege_drop.py:100, test_frontend_e2e.py:495, test_dot.py:247 | Each starts serve as a task but awaits only readiness. An immediate startup exception leaves the test waiting the entire readiness timeout before inspecting the failed task. test_listen_errors.py:74 already races both outcomes. | T, “observe exceptions, failed exits and premature EOF promptly” |
| default | sure | test_connection_limits.py:253,363; test_frontend_e2e.py:459; test_hostile.py:155,210,363 | Tests make real 50–300 ms deadlines expire to exercise idle, handshake, drain and UDP timeouts. They incur real waits and scheduling determines the order of competing events. | T, “Test timeout semantics with controlled clocks/events” |
| default | sure | hang_guard.py:23 | The alarm raises ordinary TimeoutError. An operation that catches TimeoutError or OSError can consume the one-shot alarm, losing the outer deadline. The spin-loop canary at test_hostile.py:244 has no such handler. | T, “must interrupt and reap owned work … and report STUCK/ENVIRONMENT distinctly” |
| default | sure | frontend_helpers.py:331, test_dot.py:318, test_privilege_drop.py:215 | Watchdog callback only kills the subprocess. If it fires before readiness, the parent sees EOF and diagnoses missing readiness or a failed assertion, indistinguishable from an early product exit. | T, “report STUCK/ENVIRONMENT distinctly” |
| default | sure | pfb_upstream_observer.py:23,47 | Observer omits the future import and annotations on all five new callbacks. The Unbound injection stub already declares the callback registration API. Reviewers and type checkers lack the callback contracts. | .agents/context/lang-python.md:5–6, “from __future__ import annotations” and “Type-hint new functions” |
| supported | sure | pfsense_dot.py:86 | A valid decimal TLS port is converted twice on every read. | .agents/policy/coding.md, “never re-run same pure operation … on same input across successive expressions” |
| supported | likely | pfsense_dot.py:86 (outside lens) | A config.xml tlsport exceeding Python 3.11's active integer digit limit passes isdecimal but int raises ValueError. _dot_setup catches only DotConfigError, so plain DNS startup also fails. Reach depends on the appliance interpreter's digit-limit setting. |
| supported | likely | pfb_dns_proxy.py:652 (outside lens) | Backpressure from a connected upstream that stops reading can stall the upstream writer's drain. Connect and reads have deadlines, this write does not. The client handler retains its slot while awaiting resolution. |
| default | sure | test_proxyv2.py:38 | Part of the length check loops over two hardcoded fixtures. A production change cannot make those comparisons fail. The following assertion checks generated IPv4 output, and separate golden tests cover both families. | .agents/policy/testing.md:17, “must validate code, not merely execute it” |
| default | sure | test_unbound_clause_shape.py:75 | The socket inventory discards every address except exact loopbacks. Adding a wildcard listener alongside expected sockets leaves the equality assertion green although Unbound also listens externally. | .agents/policy/testing.md, “Test must validate code … carries assertion that would fail on regression” |

## Inventory

All 25 files parsed with Python 3.11 grammar. All named function parameters other than self/cls and all function returns have annotations except the five observer callbacks. No bare except handlers. All files except that observer import future annotations. These checks cover source form only. The table records additional checks in reverse path order.

| File | Additional check or candidate |
|---|---|
| test_upstream_observer.py | Startup races readiness with task failure. |
| test_unbound_shim.py | Uninstall success/failure assertions inspect restored builtins, module or search path. |
| test_unbound_clause_shape.py | Real listener assertions on baseline and moved configuration; incomplete address inventory above. |
| test_safesearch.py | Cache spies replace builtins inside a booted fixture whose shutdown uninstalls the shim. |
| test_proxyv2.py | Four address-family/transport goldens exercise the emitter. Fixture-only assertion above. |
| test_privilege_drop.py | Root-only skip ids both present in tests/skip-allowlist.txt:80–81. Readiness/watchdog findings above. |
| test_no_module.py | Waits for drop notification and monitors startup task alongside readiness. |
| test_listen_errors.py | Readiness monitors early task failure. Assertions compare skipped-address log with expected address and error. |
| test_integration_unbound.py | Real Unbound and log-based barriers. EOF and concurrency findings above. Module-scoped zone/verdict mutations use fresh names but persist until teardown. |
| test_hostile.py | Wall-clock, collector, reconnect, timeout and watchdog findings above. |
| test_frontend_e2e.py | Exercises network exchanges; timeout and readiness findings above. |
| test_dot.py | Exercises actual encrypted-key subprocess and plain-DNS fallback; readiness/watchdog findings above. |
| test_dnswire.py | Rejection cases assert WireError on named parsing conditions. |
| test_connection_limits.py | Observes EOF and slot recovery but uses real shortened timeout deadlines. |
| hang_guard.py | Autouse signal guard; its alarm exception can be consumed. |
| frontend_helpers.py | Socketpair wakes authoritative thread; timed authoritative reply and subprocess watchdog findings above. |
| frontend_constants.py | LogFeed uses condition notification and raises with seen lines when the predicate misses its watchdog. |
| dot_helpers.py | Certificate setup fails when openssl is absent and bounds its subprocess. |
| conftest.py | Per-test module files and boot/shutdown fixture; uses autouse alarm fixture. |
| unbound_shim.py | Saves/restores injected builtins and previously registered module; fixture exercises success/failure. |
| proxyv2.py | Rejects mixed families; family and transport branches have golden outputs. |
| pfsense_dot.py | Existing resolver config supplies cert/port; normalization finding above. |
| pfb_upstream_observer.py | Injected symbols are in stubs/python/unboundmodule.py; annotation findings above. |
| pfb_dns_proxy.py | Generated service at pfblockerng.inc:4061 uses mandated pfb_python.sh and names the deployed script. Upstream drain finding above. |
| dnswire.py | Paired parser/encoder tests include malformed names, record lengths and truncated headers. |

Required accompaniments: paired tests ship for all six production modules. The historical PR body cites a two-VM smoke run and Tier-A render results; the reported gate SHA differs from the replay head. Execution evidence and test-first chronology are assumed.

**Outside my lens.** Concrete candidates are marked in the table.

**Not checked.** No tests, gates, live appliance or historical run artifacts were executed or inspected. Full branch-by-branch assertion coverage, the transitive policy corpus and every rule against every line were not verified; rows without a finding are not blanket passes.
