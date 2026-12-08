# Pre-walk: test-soundness

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
tests/dns_proxy/conftest.py — shared module_dir, booted and certificate fixtures; setup ordering and cleanup reach most tests.
tests/dns_proxy/frontend_helpers.py — fake Unbound, fake authoritative and PROXYv2 upstream; stand-in fidelity, socket/thread cleanup, watchdog behavior.
tests/dns_proxy/test_integration_unbound.py — Docker-backed real Unbound tests, network/port/image dependencies and container/log-tail/authoritative teardown.
tests/dns_proxy/dot_helpers.py — OpenSSL-generated certificate and TLS clients; external tool dependency and temp-file/socket lifecycle.
tests/dns_proxy/hang_guard.py — SIGALRM fixture affects every test in this directory; platform and interruption/fixture teardown behavior.
tests/dns_proxy/test_frontend_e2e.py — module and socket end-to-end cases built on shared fakes; check use of stand-ins and server shutdown paths.
tests/dns_proxy/test_connection_limits.py — TCP/DoT/UDP cap cases; concurrent connection timing and listener/client cleanup.
tests/dns_proxy/test_upstream_observer.py — observer and proxy socket integration tests; shared module/socket lifecycle and stale-socket setup.
tests/dns_proxy/test_no_module.py — no-module mode uses the shared boot fixture and fake upstream; check mode setup and process cleanup.
tests/dns_proxy/test_dot.py — DoT settings and TLS handshake tests using generated certificates and loopback sockets.
tests/dns_proxy/test_hostile.py — malformed/adversarial input cases and their constructed wire fixtures.
tests/dns_proxy/test_listen_errors.py — bind failures, skipped listeners, and real socket binding assumptions.
tests/dns_proxy/test_privilege_drop.py — subprocess identity/drop tests; OS user, permissions and process cleanup assumptions.
tests/dns_proxy/test_safesearch.py — SafeSearch scenarios depend on shared CSV fixture and fake/real upstream behaviors.
tests/dns_proxy/test_unbound_shim.py — Unbound API stand-ins and shim setup; compare injected APIs and cleanup against runtime surfaces.
tests/dns_proxy/test_unbound_clause_shape.py — generated Resolver clause/config examples; fixture schema assumptions against production configuration.
tests/dns_proxy/test_proxyv2.py — PROXYv2 header wire examples and address-family fixtures.
tests/dns_proxy/test_dnswire.py — DNS wire builders/parser test inputs and expected packet construction.
tests/dns_proxy/frontend_constants.py — shared fixture data, LogFeed synchronization, source paths and zone records used by the fake resolver.
tests/test_pfb_unbound.py — broader existing Unbound test harness and injected runtime globals that overlap the new shim/module coverage.
tests/conftest.py — repository autouse fixtures and global Unbound/logging state that also apply to DNS proxy tests.
pyproject.toml — pytest testpaths, xdist auto-parallelism, dependencies and test environment affecting fixture/process behavior.
.github/workflows/test.yml — CI Python matrix and pytest invocation; establishes the supported environment and dependencies for this suite.
tests/skip-allowlist.txt — CI skip accounting policy relevant if these tests are skipped or marked.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — real module behavior and callback API exercised via booted fixture and Unbound shim stand-ins.
