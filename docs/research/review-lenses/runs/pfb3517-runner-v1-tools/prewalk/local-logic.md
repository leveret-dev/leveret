# Pre-walk: local-logic

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_unbound_python, pfb_unbound_dnsbl, pfb_dns_proxy_resolver): module gating and Resolver state transitions consumed by the proxy.
src/usr/local/pkg/pfblockerng/pfb_unbound.py (module entry points and query handlers): the existing DNSBL module that the new frontend loads.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc: apply/restart path that prepares inputs, starts services, and judges runtime convergence.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc: install, upgrade, and uninstall lifecycle for the proxy service and shipped files.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py: added frontend; central local query decisions, forwarding, listener and lifecycle logic.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py: added DNS wire parsing and response construction helpers.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py: added adapter for the existing module's Unbound API.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py: added DoT configuration input parsing used to configure TLS.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py: added PROXYv2 encoding at the upstream boundary.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py: added Unbound observer callback and socket protocol counterpart.
src/usr/local/pkg/pfblockerng/pfblockerng.xml (service registration): packaged service declaration and status behavior.
src/usr/local/pkg/pfblockerng/pfb_dns_proxy.sh: daemon wrapper, stop/start and pidfile behavior; counterpart to the registered service.
src/usr/local/pkg/pfblockerng/pfb_python.sh: launcher/runtime environment for shipped Python modules.
src/usr/local/pkg/pfblockerng/pfblockerng_dnsbl.php (DNSBL settings save): consumer of the toggle and shared snapshot/config section.
src/usr/local/pkg/pfblockerng/pfblockerng.xml (PfbConfig toggle declaration): registered setting and UI definition, worth checking where the frontend consumes it.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc: DNS redirect generation; traffic destination is affected by proxy mode.
src/usr/local/pkg/pfblockerng/pfblockerng_sync.inc: XMLRPC/config sync interactions with the Resolver section and toggle.
src/usr/local/pkg/pfblockerng/pfblockerng_cron.inc: periodic apply/service maintenance paths that may restart or converge the proxy.
src/usr/local/www/widgets/widgets/pfblockerng.widget.php: status predicates and runtime reporting for the alternate module host.
tests/php/DnsProxyResolverMoveTest.php and DnsProxyAclTest.php: non-diff coverage of snapshot restoration and IPv6 ACL derivation.
tests/php/DnsProxyModuleGatingTest.php: non-diff coverage of Unbound module versus observer selection.
tests/php/DnsProxyLifecycleTest.php and DnsProxyServiceTest.php: service lifecycle consumers, including pidfiles and stop behavior.
tests/php/DnsProxyRuntimePredicateTest.php: liveness and convergence checks for proxy mode.
tests/php/DnsProxyConfigLockTest.php and DnsProxySettingsSaveTest.php: concurrent config save and Resolver move share state.
tests/php/DnsProxyReloadRestartTest.php and DnsProxyApplyStartTest.php: restart and apply paths that consume generated state.
tests/php/DnsProxyListenTest.php: listen-set construction and address input coverage.
tests/smoke/test_smoke_dns_proxy.py: end-to-end live flow for the proxy and Resolver move.
docs/misc/architecture-notes.md (Experimental DNS proxy mode): design constraints and input/output relationship for the config clause and snapshot.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py (DoT setup, listeners, and generated service integration): despite being in the diff, reviewers may skip portions not about DNS answer logic.
tests/dns_proxy/test_frontend_e2e.py and test_integration_unbound.py: added cross-module tests of forwarding and real Unbound behavior.
tests/dns_proxy/test_dot.py and dot_helpers.py: added certificate and DoT setup boundary coverage.
