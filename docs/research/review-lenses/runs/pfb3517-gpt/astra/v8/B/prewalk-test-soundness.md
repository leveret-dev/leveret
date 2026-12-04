> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`tests/dns_proxy/conftest.py:20-95` — Trace INI and CSV creation, fixture dependency order, loaded-module and patched-log teardown, and certificate lifetime.
`tests/dns_proxy/frontend_helpers.py:30-72` — Query builder and listener helpers establish the inputs and socket ownership for most frontend tests.
`tests/dns_proxy/frontend_helpers.py:75-171` — Compare FakeUnbound and FakeAuthoritative reply, logging and delay behavior with the real resolver path. Follow UDP socket and worker shutdown.
`tests/dns_proxy/frontend_helpers.py:173-242` — Fake PROXYv2 TCP/UDP peer framing, silent behavior, partial setup, listener and connection cleanup.
`tests/dns_proxy/frontend_helpers.py:244-390` — Client exchange, concurrent-start coordination, readiness parsing, and subprocess shutdown paths.
`tests/dns_proxy/frontend_constants.py:57-85` — Collector thread synchronization and state exposed through Booted. Check preceding fixture text alongside its real loader.
`tests/dns_proxy/hang_guard.py:18` — Process-wide alarm, environment override, handler restoration, and fixture scope.
`tests/conftest.py:7-35,57-183` — Parent conftest injects builtins before proxy tests import, then resets module globals, database connections and logging.
`tests/dns_proxy/test_integration_unbound.py:40-227` — Image/build dependencies, resolver configuration, Docker lifecycle, host port reservation, log follower, shared caches and mutable authority delay.
`tests/dns_proxy/test_integration_unbound.py:451-691` — Simultaneous-client order, signature fixture construction, unique query names, and observer log waits against module-scoped Unbound.
`tests/dns_proxy/test_integration_unbound.py:230-450` — End-to-end query helpers and use of shared resolver state across TCP, UDP, DoT and subprocess tests.
`tests/dns_proxy/test_unbound_clause_shape.py:46-136` — PHP source extraction, generated config, container startup/teardown, and Linux /proc/net decoding.
`tests/dns_proxy/dot_helpers.py:23-138` — Ephemeral port selection, OpenSSL invocation, XML generation and TLS client negotiation, deadlines and cleanup.
`tests/dns_proxy/test_privilege_drop.py:34-158` — Effective-user skip condition and mocked bind, drop and boot ordering, including subprocess rejection cases.
`tests/dns_proxy/test_privilege_drop.py:161-300` — Interpreter access, staged module files, account lookup, /proc status, and real child process/file cleanup.
`tests/dns_proxy/test_upstream_observer.py:42-187` — Observer fixture and its Unbound-like response objects, UNIX datagram binding and expected log rows.
`tests/dns_proxy/test_upstream_observer.py:227-410` — Synthetic EDNS sizes, wait for logging, quiet boot, and real serving fixture lifecycle.
`tests/dns_proxy/test_connection_limits.py:33-181` — Instrumented handler, TLS listener fixture, raw handshake helpers, client slots and timeout diagnostics.
`tests/dns_proxy/test_connection_limits.py:188` and following — Overload and idle deadlines, connection reset stand-in, TLS handshake completion and loop error/traceback capture.
`tests/dns_proxy/test_listen_errors.py:37-100` — Busy port and unavailable address assumptions, module startup stand-ins, readiness future and DoT setup.
`tests/dns_proxy/test_listen_errors.py:101` and following — Exercise address conflicts, surviving listeners, and real process diagnostics; trace socket ownership when assertions fail.
`tests/dns_proxy/test_no_module.py:53-225` — Async forwarding and reader/collector fixtures, silent peers, and packet/connection completion ordering.
`tests/dns_proxy/test_no_module.py:231` and following — Patched module boot, readiness, observer socket assertions and real subprocess exit cleanup.
`tests/dns_proxy/test_dot.py:47` and following — Certificate chain XML, temporary key inspection hooks, local TLS clients and encrypted-key subprocess behavior.
`tests/dns_proxy/test_hostile.py:41` and following — Packet constructors, elapsed-time checks, event-loop and socket pressure fixtures, scripted peer/writer cleanup.
`tests/dns_proxy/test_safesearch.py:64` and following — Fake target replies, module cache function replacement, restart stand-ins, and forwarded metadata parsing.
`tests/dns_proxy/test_unbound_shim.py:24` and following — AST-derived names, independent test stub loading, callback registry reset, and query/reply test objects.
`tests/dns_proxy/test_frontend_e2e.py:49` and following — Helpers for synthetic policy/response/log setup, socket exchange and peer attribution.
`tests/dns_proxy/test_dnswire.py:15` and following — Raw headers and RRs, hand-written compressed-message fixtures and how expected values are computed.
`tests/dns_proxy/test_proxyv2.py:17` and following — Expected IPv4 and IPv6 framing bytes and assumptions in test endpoint inputs.
`stubs/python/unboundmodule.py:150-443` — Existing Unbound test double, registration/cache return values and injected structures used by the parent conftest.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526,3948,7387` — Real DNSBL module initialization, deinitialization and event dispatch behind fixture substitutes.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346-480` — Callback dispatch and module install/uninstall interactions with imported modules, builtins and registries.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:114-160,204-244,707-800` — Real startup ordering, sockets, privilege changes, readiness and main integration contracts for harness stand-ins.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47-80` — Real observer registration and relay callback signatures for observer fixtures.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:35-111` — XML traversal and temporary key behavior behind TLS fixture setup.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027,12290,12385` — Service arguments and resolver configuration source for generated integration fixtures.
`tests/smoke/test_smoke_dns_proxy.py` — Live-appliance test setup to compare with local resolver/network assumptions.
`.github/workflows/test.yml:70-168`, `pyproject.toml:100-130`, `tests/skip-allowlist.txt` — Unit environments, default discovery and distribution, and which environment-dependent skips are accepted.
`AGENTS.md`, `CONTRIBUTING.md:174-238`, `.agents/policy/testing.md:49-73` — Project test entry points, supported tooling and pass/skip rules.
