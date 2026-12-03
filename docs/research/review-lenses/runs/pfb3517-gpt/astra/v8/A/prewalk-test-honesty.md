> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

src/usr/local/pkg/pfblockerng/pfb_unbound.py (operate, classify_upstream_block, safesearch_cname_redirect) — production consumer of the shim and reference for module decisions, reply contents and log attribution.
tests/smoke/test_smoke_dns_proxy.py — installed-package observations on pfSense that can cover properties absent from Linux tests.
tests/dns_proxy/test_integration_unbound.py (_through_frontend, _dnsbl_rows, _upstream_blocks) — independent resolver answers, refused clients, client identity, simultaneous requests and observer log counts.
tests/dns_proxy/test_frontend_e2e.py (_resolve, _answers, _log_rows) — observable query decisions, forwarded bytes, module callbacks and client-facing answers.
tests/dns_proxy/frontend_helpers.py (running_proxy, _bind_strict, _upstream_reply, split_proxy_header) — trace which operations exercise production listeners and which expected values come from the proxy codec.
tests/dns_proxy/conftest.py (module_dir, booted, gp_booted, fwd_booted, ss_booted) — identify the filtering modes and client policies active in each assertion.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_service, pfb_dns_proxy_listen, pfb_dns_proxy_resolver_locked, pfb_dns_proxy_observer_wanted) — deployed arguments, listener selection and resolver configuration to compare with Python setup.
tests/php/DnsProxyServiceTest.php — service argument assertions across the PHP-to-Python boundary.
tests/php/DnsProxyResolverMoveTest.php — resolver-side contract for client address forwarding and port changes.
tests/dns_proxy/test_unbound_clause_shape.py (_our_clause, _sockets) — relates PHP clause text to actual resolver sockets.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py (main, Frontend, _ObserverServer, _TcpUpstream) — distinguish process entry, request forwarding, observer and transport decisions reached by each test.
tests/dns_proxy/test_no_module.py — module-free startup and forwarding paths.
tests/dns_proxy/test_connection_limits.py — admission decisions and recovery after connection release.
tests/dns_proxy/test_listen_errors.py — listener errors and startup outcomes.
tests/dns_proxy/test_privilege_drop.py — lookup, ordering and failure outcomes for the service identity change.
tests/dns_proxy/test_hostile.py — input rejection and client-visible outcomes.
tests/dns_proxy/test_safesearch.py — redirect, follow-up lookup and fallback answers.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py (relay_upstream_response) — producing end of the upstream report consumed by the frontend.
tests/dns_proxy/test_upstream_observer.py — observer registration, report transport and downstream interpretation.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py (_build_rrsets, fire_reply_callback, install, uninstall) — module-visible state, record layout and callback dispatch.
tests/dns_proxy/test_unbound_shim.py — assertions for the module-facing interface.
tests/test_pfb_unbound.py — existing module expectations for comparison with proxy-specific assertions.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py (_read_labels, _expand_rdata, parse, encode, rr_from_text) — wire conversions to compare with independent packet expectations.
tests/dns_proxy/test_dnswire.py — packet fixtures, conversion assertions and parser failure cases.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py (header) — address family, transport, endpoint order and port bytes.
tests/dns_proxy/test_proxyv2.py — expected wire representation of real client endpoints.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py (read_settings, _ca_chain, server_context) — selected certificate, chain assembly and TLS context decisions.
tests/dns_proxy/test_dot.py — configuration, TLS startup and client handshake observations.
tests/dns_proxy/dot_helpers.py — certificate and configuration inputs used to distinguish TLS outcomes.
.github/workflows/test.yml:158 — authoritative pytest invocation and subsequent skip gate.
.github/workflows/smoke-single.yml:771 — live-VM marker and filter selection for installed-package tests.
