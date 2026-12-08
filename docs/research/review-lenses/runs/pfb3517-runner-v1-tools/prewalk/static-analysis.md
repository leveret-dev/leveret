# Pre-walk: static-analysis

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — toggle predicates and module-host decisions associated with enabling/disabling the proxy.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — Resolver move/restore, service lifecycle, restart, and convergence callers.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — Unbound DNSBL decision and query-response behavior consumed through the proxy/shim.
src/usr/local/pkg/pfblockerng/pfblockerng.xml — service registration and configuration schema for the proxy service.
src/usr/local/pkg/pfblockerng/pfb_python.sh — shipped interpreter launcher used by the proxy and observer.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc — installation and uninstall handling for service artifacts.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — runtime predicates and widget/liveness behavior when proxy mode is active.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — DNS Redirect target generation and handling of Resolver interface state.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — Unbound Python module configuration paths controlled by DNSBL and proxy state.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — configuration registration and snapshot persistence for resolver settings.
src/usr/local/pkg/pfblockerng/pfblockerng_hook_edit.inc — config-save hooks and apply entry points that may share the resolver settings lock.
src/usr/local/pkg/pfblockerng/pfblockerng_sync.inc — HA synchronization paths for DNS Resolver configuration (if present; locate by symbol search).
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — DNS packet parser/encoder; inspect with its wire-format tests.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — proxy frontend, listeners, connection limits, and downstream query routing.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — observer socket protocol and upstream response reporting.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — DoT certificate loading, TLS setup, and handshake handling.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — PROXYv2 header handling at the Unbound shim boundary.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — Unbound module calls and query lifecycle bridging.
src/usr/local/pkg/pfblockerng/pfb_dnsbl.safesearch.conf — shipped SafeSearch rewrite data consumed by DNSBL policy logic.
src/usr/local/pkg/pfblockerng/pfb_dnsbl.youtube_restrict.conf — shipped YouTube restriction rewrite data consumed by DNSBL policy logic.
tests/smoke/test_smoke_dns_proxy.py — live resolver/proxy integration coverage, including mode transitions and real listener behavior.
tests/dns_proxy/test_frontend_e2e.py — cross-module frontend routing and response behavior.
tests/dns_proxy/test_integration_unbound.py — proxy-to-Unbound socket and shim integration.
tests/dns_proxy/test_upstream_observer.py — observer event delivery and attribution coverage.
tests/dns_proxy/test_connection_limits.py — TCP/DoT cap and timeout coverage.
tests/dns_proxy/test_hostile.py — malformed and hostile packet inputs across parsers and handlers.
tests/dns_proxy/test_privilege_drop.py — bind-before-drop startup and module boot behavior.
tests/dns_proxy/test_dot.py — TLS listener and certificate handling paths.
tests/dns_proxy/test_unbound_clause_shape.py — generated Unbound clause structure expectations.
src/usr/local/pkg/pfblockerng/dns_proxy/ — new service implementation split across wire protocol, frontend, DoT, PROXYv2, shim, and observer modules; review each component alongside its focused tests.
scan coverage — unexamined: leveret_scan is absent from the active tools, so no engine findings, reminders, engine statuses, or baseErrors could be inventoried.
