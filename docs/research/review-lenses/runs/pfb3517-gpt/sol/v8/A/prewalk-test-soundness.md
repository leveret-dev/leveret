> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`tests/dns_proxy/conftest.py:20-96` — Module data layout, boot/shutdown ordering, fixture dependencies, certificate lifetime.
`tests/conftest.py:36-90` — Parent fixtures, global resets, and timing-log setup.
`tests/dns_proxy/frontend_helpers.py:30-72` — Query builder, strict listener binding, and frontend socket setup.
`tests/dns_proxy/frontend_helpers.py:75-233` — Fake resolver, authoritative server, and PROXYv2 upstream behavior and state.
`tests/dns_proxy/frontend_helpers.py:235-360` — Loopback clients, concurrent exchange helpers, watchdogs, and proxy lifetime.
`tests/dns_proxy/frontend_constants.py:57-110` — Shared log capture and booted-module container.
`tests/dns_proxy/dot_helpers.py:23-136` — Free-port selection, OpenSSL dependency, config XML generation, and TLS client teardown.
`tests/dns_proxy/hang_guard.py:18` — Autouse watchdog and signal restoration.
`tests/dns_proxy/test_integration_unbound.py:45-245` — Docker image build, published ports, readiness and log tailing, fixture scopes, and cleanup.
`tests/dns_proxy/test_integration_unbound.py:498-638` — Reply signatures, unique query names, and observer row timing.
`tests/dns_proxy/test_unbound_clause_shape.py:27-108` — PHP fixture extraction, pfSense config stand-in, Linux socket tables, and Docker lifecycle.
`tests/php/DnsProxyResolverMoveTest.php` (`BLOCK`) — Source fixture read by the Python clause-shape test.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` (`pfb_dns_proxy_resolver`, `pfb_dns_proxy_service`) — Production Resolver clause and daemon arguments for comparison with test fixtures.
`tests/dns_proxy/test_privilege_drop.py:161` — Local accounts, interpreter selection, temp staging, process credentials, and child lifetime.
`tests/dns_proxy/test_connection_limits.py:33-181` — TCP/TLS listener fixture, connection-slot synchronization, handshake classification and diagnostics.
`tests/dns_proxy/test_connection_limits.py:287` — Reset-before-handler stand-in and callback sequencing.
`tests/dns_proxy/test_listen_errors.py:37-100` — Busy port lifetime, boot substitutes, and serving harness.
`tests/dns_proxy/test_no_module.py:231` — Boot tracking and CLI startup/shutdown wrapper.
`tests/dns_proxy/test_hostile.py:41-81` — Packet construction and wall-clock measurements.
`tests/dns_proxy/test_hostile.py:262-370` — Stateful fake upstream, scripted datagrams, and exchange cleanup.
`tests/dns_proxy/test_upstream_observer.py:42-94` — Observer fixture and socket setup.
`tests/dns_proxy/test_upstream_observer.py:303-420` — Log-delivery polling, boot replacement, and serve wrapper.
`tests/dns_proxy/test_safesearch.py:64-109` — Resolver exception stand-in, cache-call tracking, and fixture-dependent setup.
`tests/dns_proxy/test_frontend_e2e.py:49-62` — Resolve wrapper, answer normalization, and log filtering.
`tests/dns_proxy/test_dot.py:47` — Config writer and TLS/certificate scenario setup.
`tests/dns_proxy/test_unbound_shim.py:24-55` — Stub loading, injected API inventory, registry reset, and synthetic query state.
`tests/dns_proxy/test_dnswire.py:15-35` — Hand-built DNS header, RR, and response fixtures.
`tests/dns_proxy/test_proxyv2.py` — PROXYv2 packet fixtures and address expectations.
`tests/test_pfb_unbound.py` — Existing Python module fixture and test isolation conventions.
`stubs/python/unboundmodule.py` — Existing Unbound API stand-in used for API comparison.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — Real module init, globals, cache use, and callback dependencies for comparison with stand-ins.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` — Registry and synthetic query state targeted by the tests.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:114-175` — Real boot, module state, and privilege transitions behind wrappers and monkeypatches.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:591-707` — Observer datagram and upstream socket behavior behind the network fixtures.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47-80` — Unbound callback entry points exercised by observer fixtures.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:97` — Real server SSL context behind TLS fixtures.
`.github/workflows/test.yml:70-182` — Python CI matrix, test environment setup, invocation, and skip gate.
`pyproject.toml:100-130` — Pytest collection, import paths, and markers.
`tests/skip-allowlist.txt:80-81` — Privilege-test skip IDs and conditions.
`.agents/policy/testing.md:52-72` — Test toolchain and gated skip policy.
