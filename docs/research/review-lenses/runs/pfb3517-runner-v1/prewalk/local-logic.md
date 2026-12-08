# Pre-walk: local-logic

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_resolver_locked, pfb_dns_proxy_saved, pfb_dns_proxy_acl_networks): snapshot/move/restore decisions and interface-derived ACL values surrounding the new shim.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (3171–3174, 3256–3258, 3480): apply ordering and consumers that gate module configuration, redirect targets, and proxy startup.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_unbound_python, pfb_unbound_dnsbl): module gating and the generated Unbound config inputs that interact with proxy hosting.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_listen, pfb_dns_proxy_service, pfb_dns_proxy_ensure_running): saved listen-set derivation and service argument construction.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_observer_wanted, observer wiring): forwarding-mode decision and observer activation around the new observer module.
tests/smoke/test_smoke_dns_proxy.py: live toggle/restore, DNSBL responses, forwarded EDE, redirect, and client-address integration paths.
tests/php/DnsProxyResolverMoveTest.php: move and restore inputs, boundaries, and exact saved config key presence/value cases.
tests/php/DnsProxyAclTest.php: IPv6 network derivation and refresh cases for the generated Unbound clause.
tests/php/DnsProxyModuleGatingTest.php: interactions among DNSBL mode, proxy state, Python module configuration, and Unbound config patch.
tests/php/DnsProxyLifecycleTest.php: restore, wizard/deinstall, stopped-process and survivor behavior.
tests/php/DnsProxyListenTest.php: listen-set derivation across Resolver interface and DoT settings.
tests/php/DnsProxyServiceTest.php: generated service command and daemon/supervisor lifecycle inputs.
tests/php/DnsProxyConfigLockTest.php: concurrent config save and Resolver transition inputs.
tests/php/DnsProxyApplyStartTest.php and tests/php/DnsProxyReloadRestartTest.php: apply convergence, start/restart, and reload paths.
tests/php/DnsProxyRuntimePredicateTest.php: runtime host predicates used by apply, liveness, and reporting callers.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780–784: install/uninstall service actions and restore ordering.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (1407–1417): registered toggle and snapshot fields, defaults, and sync scope.
src/usr/local/pkg/pfblockerng/pfblockerng.xml: registered service metadata and UI-facing service definition.
src/usr/local/pkg/pfblockerng/pfb_unbound.py: shipped DNSBL module imported by the proxy; its decisions and reload/control/query file channels.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (3258): redirect target selection when proxy mode is active.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (Runtime predicates around 13074–13088): proxy-as-module-host decisions and their consumers.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (Unbound ACL/config generation callers): the pfSense interface and static-route derivation mirrored into proxy mode.
docs/misc/architecture-notes.md (365–405): design notes on proxy mode, config move, ACL derivation, saved values, and locking.
docs/misc/external-process-waits.md (99–101): documented stop/start deadlines and config-lock behavior.
tests/dns_proxy/test_dnswire.py, tests/dns_proxy/test_proxyv2.py, tests/dns_proxy/test_dot.py, tests/dns_proxy/test_hostile.py: packet parsing, framing, TLS and hostile-input scenarios.
tests/dns_proxy/test_frontend_e2e.py and tests/dns_proxy/test_integration_unbound.py: shimmed shipped module and real Unbound consumer paths.
tests/dns_proxy/test_unbound_clause_shape.py: emitted server clause consumed by a real Unbound parser.
tests/dns_proxy/test_upstream_observer.py: observer handoff and response callback boundary cases.
tests/dns_proxy/test_connection_limits.py, tests/dns_proxy/test_listen_errors.py, tests/dns_proxy/test_privilege_drop.py: connection-count, bind-error, and setup decision boundaries.
tests/dns_proxy/test_safesearch.py: DNSBL module rewriting behavior through proxy mode.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py and src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py: added packet and frontend implementation, including decision points a local-logic reviewer may want to inspect.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py: certificate/DoT configuration values and TLS setup.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py and src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py: module boundary and PROXYv2 address encoding/decoding.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py: upstream response forwarding into the proxy callback.
tests/dns_proxy/conftest.py and tests/dns_proxy/frontend_helpers.py: shared fake upstream, wire builders, and fixture setup that define exercised inputs.
tests/dns_proxy/frontend_constants.py and tests/dns_proxy/dot_helpers.py: shared test packet names and DoT handshake helpers.
tests/dns_proxy/test_no_module.py: startup and behavior when the shipped module cannot be loaded.
tests/dns_proxy/test_unbound_shim.py: shim behavior against Unbound callback APIs.
tests/dns_proxy/test_frontend_e2e.py and tests/dns_proxy/test_integration_unbound.py: end-to-end decisions and integration with the Unbound side.

