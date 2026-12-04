> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:470-590` — TCP, UDP and TLS listener dispatch, admission, framing, cleanup and task tracking.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:599-665` — UDP and TCP upstream matching, timeout, reuse and close.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297-432` — Shared query path, CNAME subqueries, filtering versus passthrough, and observer reporting.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:163-244` — IPv4, IPv6 and mapped endpoint handling, plus stream and datagram bind setup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670-765` — Transport and mode enumeration in flags, setup and shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — Address-family and transport branches in upstream header generation.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62-137` — TLS listener settings and certificate handling.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-4151` — Saved listen addresses, service flags and lifecycle.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194-12520` — Mode and observer selection, resolver listener/ACL configuration, legacy module wiring.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:889` — Address-family and proxy-mode routing rules.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` (init_standard, inplace_cb_query_response, deinit, inform_super, operate) — Native module entrypoints and callback behavior to compare with proxy hosting.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` — Emulated registration, query/response state and module install/uninstall.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` — Upstream callback and module lifecycle sibling, sender side of observer datagrams.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:263-295` — Receiver schema for observer datagrams.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (_expand_rdata, parse, encode, rr_from_text) — RR family enumeration across binary and text conversions.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — Mode and settings enumeration in UI and save handlers.
`src/usr/local/www/wizards/pfblockerng_wizard.inc` — Defaults and mode inventory at onboarding.
`src/usr/local/pkg/pfblockerng.xml` — Package inventory for proxy modules.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc` — Install and removal paths.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc` — Apply paths for proxy and native modes.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh` — Operational script integration.
`tests/dns_proxy/test_frontend_e2e.py` — Transport, forwarding and response behavior coverage.
`tests/dns_proxy/test_dot.py` — TLS transport and configuration coverage.
`tests/dns_proxy/test_hostile.py` — Malformed input and upstream failure coverage across transports.
`tests/dns_proxy/test_connection_limits.py` — Transport admission and limit coverage.
`tests/dns_proxy/test_listen_errors.py` — Bind failure coverage across listener types.
`tests/dns_proxy/test_proxyv2.py` — Family and transport header coverage.
`tests/dns_proxy/test_integration_unbound.py` — Resolver integration and transport variants.
`tests/dns_proxy/test_no_module.py` — Module-free mode behavior.
`tests/dns_proxy/test_privilege_drop.py` — Startup and privilege lifecycle coverage.
`tests/dns_proxy/test_safesearch.py` — Filtering and rewrite behavior across DNS query variants.
`tests/dns_proxy/test_unbound_clause_shape.py` — Resolver settings and module wiring assertions.
`tests/dns_proxy/test_unbound_shim.py` — Emulated callback and state contracts.
`tests/dns_proxy/test_upstream_observer.py` — Upstream report producer/consumer assertions.
`tests/dns_proxy/test_dnswire.py` — Wire record and codec variant coverage.
`tests/dns_proxy/frontend_helpers.py`, `tests/dns_proxy/dot_helpers.py`, `tests/dns_proxy/conftest.py` — Shared harness entrypoints and fixture variants.
`tests/smoke/test_smoke_dns_proxy.py` — Runtime mode and deployment-path coverage.
