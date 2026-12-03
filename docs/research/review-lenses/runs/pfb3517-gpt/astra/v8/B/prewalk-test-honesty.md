> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

tests/smoke/test_smoke_dns_proxy.py:583–996 — Appliance-level assertions for client identity, filtering, log attribution, concurrent group policy, DoT and reload.
src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387 operate — Compare real module decisions and state transitions with the events asserted by proxy tests.
src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835–4032 — Actual reply and upstream-response callback consumers, including the fields used for logging.
tests/dns_proxy/test_integration_unbound.py:254–655 — Real resolver observations for blocking, forwarding, ACLs, SafeSearch, client identity, caching and upstream signatures.
tests/dns_proxy/test_integration_unbound.py:44–246 — Docker build, Unbound configuration, log reader and client setup behind those observations.
tests/dns_proxy/frontend_helpers.py:30–321 — Query/reply builders, fake upstreams, PROXY header splitting and socket binding used by multiple suites.
tests/dns_proxy/frontend_constants.py:57 — LogFeed and Booted expose the state and messages available to assertions.
tests/dns_proxy/conftest.py:21–92 — Module directory contents, filtering data, client bypass and forwarding settings selected for each fixture.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027 pfb_dns_proxy_service — Generated service arguments to compare with Python entry-point invocations.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:12290–12490 — Observer selection, resolver ports, ACL and PROXY protocol configuration expected by the Python side.
tests/php/DnsProxyResolverMoveTest.php — BLOCK supplies the resolver clause consumed by the Python socket test.
tests/dns_proxy/test_unbound_clause_shape.py:49 — _our_clause and _sockets connect the PHP expectation to bound addresses and ports.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:321–432 — Map query validation, relay, local answers, restart and response callback decisions to client or log assertions.
tests/dns_proxy/test_frontend_e2e.py — Forwarded bytes, client replies and filter logs observed with the real module and a test upstream.
tests/dns_proxy/test_safesearch.py:119–266 — Answer sections and upstream queries for redirects, EDNS propagation, fallback and restart bounds.
tests/dns_proxy/test_no_module.py:74–310 — Pass-through behavior, rejection, limits, boot and observer gating, and real process termination.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433–669 — Socket ownership, task lifecycle, connection admission, upstream retries and timeout results.
tests/dns_proxy/test_connection_limits.py:188–441 — Slot release, overload logging, UDP independence, TLS admission and handshake timeout assertions.
tests/dns_proxy/test_hostile.py:89–387 — Packet limits, overload, resource errors, stale connections, query class and reply matching.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670–765 — CLI defaults, TLS setup and startup ordering to trace into process tests.
tests/dns_proxy/test_privilege_drop.py:39–256 — Order-of-operation assertions and process-level observations of identity and ownership.
tests/dns_proxy/test_listen_errors.py:107–215 — Remaining listeners, diagnostics and exit status under partial or total bind failure.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47–80 — Registration, module state, callback payload and delivery outcomes at the sending end.
tests/dns_proxy/test_upstream_observer.py:96–425 — Sender and receiver assertions, malformed reports, socket permissions and fallback.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:95–358 — Registered callbacks, cache hooks, RRset grouping, qstate and dispatch seen by the filtering module.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437 install, uninstall — Process-global state before and after a module boot.
tests/dns_proxy/test_unbound_shim.py — Field layout, module state and callback expectations to compare with the actual consumer.
tests/test_pfb_unbound.py — Existing module behavior tests to distinguish module-only assertions from proxy-to-module integration.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131–366 — Label conversion, compression, RDATA handling and text-to-wire conversions.
tests/dns_proxy/test_dnswire.py — Hand-built bytes and round-trip expectations available for each supported conversion.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12 header — Address family, transport, endpoint order, lengths and port encoding.
tests/dns_proxy/test_proxyv2.py:17–48 — Expected bytes for both families and transports and invalid endpoint assertions.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39–97 — Certificate lookup, chain assembly, settings parsing and context setup.
tests/dns_proxy/test_dot.py — Configuration error, TLS handshake and end-client assertions.
tests/dns_proxy/dot_helpers.py:29–70 — Generated certificates, CA links and config.xml fields supplied to TLS tests.
tests/dns_proxy/hang_guard.py:19 — Alarm behavior underlying the suite’s bounded-runtime assertions.
.github/workflows/test.yml:167–182 — Skip checking and distinction between gating tests and informational branch coverage.
tests/skip-allowlist.txt — Accepted DNS proxy test skips relevant to which behaviors CI exercises.
.agents/policy/testing.md — Project criteria for observable assertions and test selection.
