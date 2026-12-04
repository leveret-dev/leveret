> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:470–589` — `serve_listeners`, `stop`, `_tcp_client`, and `_UdpServer` for UDP, TCP, and DoT setup, limits, timeout, and cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:599–669` — `_ReplyCatcher`, `_forward_udp`, and `_TcpUpstream` for resolver transport error, timeout, response matching, and lifetime.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670–765` — CLI options, DoT setup, and `serve` for listener defaults, failure and module-present or module-absent startup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:327–459` — `resolve`, `_chase_cname`, `_send`, and observer ingress for local answers, forwarded answers, and callback delivery.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — native `init_standard` as the sibling module host contract for callbacks, logging, and module initialization.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3918–4033` — native response callback and module lifecycle hooks for comparison with the shim and observer.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — native `operate` event dispatch for state and reply behavior in both hosts.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:339–465` — reply and query-response callback dispatch, registry, and install/uninstall for the simulated host.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47–120` — native resolver observer module entry points and report emission to compare with proxy-side ingress.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104–244` — module boot and shutdown, client and local endpoint normalization, IPv4/IPv6 parsing, and socket binding.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — PROXY header generation for both IP families and transport flags.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:24–97` — DoT settings and certificate lookup for comparison with Resolver-generated TLS configuration.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977–4151` — listen selection, generated service and lifecycle operations for the Python service entry point.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194–12385` — saved state, runtime predicate, ACLs, observer mode and Resolver transition settings.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258` — apply-time proxy mode selection and surrounding DNSBL generation branches.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — install-time proxy start and stop branch.
`src/usr/local/pkg/pfblockerng.xml:50` — proxy entry in the package service list alongside existing services.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873` — proxy UI switch, mode applicability, and corresponding settings save handling around line 910.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:122–338` — query, reply and RRset representations for native and shimmed module API comparisons.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198–400` — RR-type handling across parse, compression expansion, encode, and textual record construction.
`tests/dns_proxy/test_integration_unbound.py:254` — real resolver cases for filtered and unfiltered DNS, DoT, and client attribution.
`tests/dns_proxy/test_integration_unbound.py:451` — parameterized concurrent-client and upstream response parity cases.
`tests/dns_proxy/test_frontend_e2e.py:402` — real proxy listener cases for UDP and TCP and shared forwarding outcomes.
`tests/dns_proxy/test_connection_limits.py` — TCP, UDP, and TLS admission, timeout, capacity recovery, and logging cases.
`tests/dns_proxy/test_listen_errors.py` — plain listener and DoT bind or configuration failure cases.
`tests/dns_proxy/test_hostile.py` — packet handling, timeout, and socket failure coverage for the proxy transports.
`tests/dns_proxy/test_no_module.py` — plain forwarding mode cases alongside module-enabled frontend tests.
`tests/dns_proxy/test_dot.py` — TLS versions, certificate lookup and error paths, and continued plain DNS service.
`tests/dns_proxy/test_upstream_observer.py` — sender and receiver behavior for native response reports.
`tests/dns_proxy/test_unbound_shim.py` — callback kinds, RRset shape, and API emulation.
`tests/dns_proxy/test_safesearch.py` — CNAME and fallback behavior for comparison with native module tests.
`tests/dns_proxy/test_unbound_clause_shape.py` — generated Resolver configuration clauses consumed by the integration fixtures.
`tests/dns_proxy/test_dnswire.py` — record families and round trips across codec paths.
`tests/dns_proxy/test_proxyv2.py` — protocol and address-family serialization cases.
`tests/dns_proxy/test_privilege_drop.py` — configured service account and startup lifecycle cases.
`tests/dns_proxy/frontend_helpers.py` — shared fake resolver and listener harness behavior by transport.
`tests/test_pfb_unbound.py` — existing module decision and response coverage for the native-side contract.
`tests/smoke/test_smoke_dns_proxy.py` — deployed proxy and Resolver interaction coverage.
`tests/php/DnsProxyModuleGatingTest.php` — service wiring for DNSBL Python and other modes.
`.github/workflows/test.yml` — CI enumeration and environment for proxy tests alongside existing Python tests.
