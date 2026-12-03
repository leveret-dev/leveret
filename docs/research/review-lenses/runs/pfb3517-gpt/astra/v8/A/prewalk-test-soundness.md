> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`tests/conftest.py:35` — Parent autouse fixtures for session timing and resetting pfBlockerNG globals.
`tests/dns_proxy/conftest.py:21` — Shared module directory, configuration-before-boot dependencies, stderr, working directory and shutdown.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — Real initialization, filesystem access, injected names and logging behind the boot fixture.
`tests/dns_proxy/frontend_constants.py:57` — LogFeed and Booted objects exposed to fixture consumers.
`tests/dns_proxy/frontend_helpers.py:45` — Shared listener binding, fake upstreams, authoritative server, DNS clients and running_proxy lifetime.
`tests/dns_proxy/hang_guard.py:19` — Per-test alarm installation and restoration.
`tests/dns_proxy/test_integration_unbound.py:101` — Docker image, host ports, log readiness, authoritative server and module-scoped container teardown.
`tests/dns_proxy/test_unbound_clause_shape.py:51` — PHP literal extraction, container network state decoding and reuse of integration helpers.
`tests/php/DnsProxyResolverMoveTest.php` — Source of BLOCK parsed by the Python clause test.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` — pfb_dns_proxy_resolver implementation that produces the represented clause.
`.github/workflows/test.yml:98` — Python matrix, runner setup and successive pytest invocations.
`pyproject.toml` — Test environment dependencies and pytest configuration.
`scripts/agent/run-gates.sh:173` — Gate invocation and skip-report handling.
`tests/dns_proxy/test_privilege_drop.py:161` — Interpreter selection, cross-user directory permissions, child process and /proc observations.
`tests/dns_proxy/dot_helpers.py:23` — Port selection, certificate generation and synthetic pfSense XML.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` — Consumer of the certificate and XML fixtures.
`tests/dns_proxy/test_connection_limits.py:33` — Instrumented frontend, TLS/plain listener fixtures, overload timing and captured tracebacks.
`tests/dns_proxy/test_listen_errors.py:38` — Port occupation, boot substitutes and service startup orchestration.
`tests/dns_proxy/test_upstream_observer.py:48` — Observer fixture, local sockets, report builders and frontend invocation.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` — Actual producer of reports consumed by frontend tests.
`tests/dns_proxy/test_unbound_shim.py:24` — Injected-name extraction, stub loading and callback cleanup.
`stubs/python/unboundmodule.py` — Stub used as a comparison in shim tests.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` — Callback registry and query state underlying test fixtures.
`tests/dns_proxy/test_no_module.py:232` — Boot tracking and service-query lifecycle with filtering disabled.
`tests/dns_proxy/test_safesearch.py:64` — TargetTroubles upstream substitute and cache-call instrumentation.
`tests/dns_proxy/test_frontend_e2e.py:49` — Direct resolution, wire answer parsing and filtered log rows.
`tests/dns_proxy/test_hostile.py:76` — Timed resolver calls, scripted UDP replies and stream closure simulation.
`tests/dns_proxy/test_dot.py:47` — Generated configuration and certificate consumers.
`tests/dns_proxy/test_dnswire.py:15` — Locally constructed DNS header, resource record and response expectations.
`tests/dns_proxy/test_proxyv2.py` — Wire-format expectations for proxy headers.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` — Shared parser and serializer used by test clients and fakes.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` — Header encoder to compare with the fake upstream decoder.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` — Real boot, shutdown, socket and forwarding behavior represented by test substitutes.
