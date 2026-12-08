# Pre-walk: sibling-parity

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_unbound_python, pfb_unbound_dnsbl; ~9861, ~12520): the two Unbound module-loading paths and how the DNSBL module/observer selection is enumerated.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (~3258, ~3480): redirect and apply lifecycle consumers of proxy mode.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_resolver, pfb_dns_proxy_service, pfb_dns_proxy_listen; ~3977–4156, ~12353–12515): resolver move/restore, listener address family and service family handling.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (~780): install/reinstall service setup and stop paths.
src/usr/local/pkg/pfblockerng.xml (~50): service registry entry and the surrounding service enumeration.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (~1407): PfbConfig registration and sync locality for toggle and saved snapshot.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (~851–910, ~2872–2890): DNSBL section save lock, checkbox persistence, and adjacent Group Policy UI.
src/usr/local/www/wizards/pfblockerng_wizard.inc (~181): wizard reset/restore consumer.
src/usr/local/pkg/pfblockerng/pfblockerng.sh (~403–428): shipped Python file inventory, chroot staging and teardown; compare flat module files with dns_proxy subdirectory files.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py: added DNS wire parser, a distinct implementation surface with no prior package sibling shown by the diff.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py: added plain DNS/TCP/DoT frontend and shared upstream forwarding path.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py: added DoT TLS setup/interface with certificate and key handling.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py: added PROXYv2 protocol encoder/parser boundary.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py: added adapter around the Unbound Python module API.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py: added companion Unbound observer module; compare enablement and chroot staging against pfb_unbound.py.
docs/misc/architecture-notes.md (~365–390): project-described proxy configuration and Resolver state semantics.
tests/smoke/test_smoke_dns_proxy.py: end-to-end appliance scenarios and observable sibling listener behavior.
tests/php/DnsProxyModuleGatingTest.php: tests for the two Unbound module-host branches.
tests/php/DnsProxyResolverMoveTest.php: Resolver snapshot, move and restore scenarios.
tests/php/DnsProxyAclTest.php and tests/php/DnsProxyListenTest.php: IPv6 grants and address-family/listener derivation.
tests/php/DnsProxyServiceTest.php and tests/php/DnsProxyLifecycleTest.php: service registry, start/stop and lifecycle coverage.
tests/php/DnsProxyReloadRestartTest.php and tests/php/DnsProxyApplyStartTest.php: restart and apply path parity.
tests/php/DnsProxyRuntimePredicateTest.php: liveness/convergence runtime predicates when proxy substitutes for Unbound.
tests/php/DnsProxyConfigLockTest.php and tests/php/DnsProxySettingsSaveTest.php: shared config mutation and UI save synchronization.
tests/php/CfgGatewayTest.php and tests/php/SyncPolicyFixtureTrait.php: config gateway registration/defaults and sync policy.
tests/php/WwwGroupAGatewayTest.php: DNSBL UI save payload including saved snapshot preservation.
tests/php/PfbWidgetOracleTest.php: widget runtime-state consumer.
tests/php/DnsblManifestTickRecoveryTest.php: retry/recovery path sharing proxy state.
tests/php/SyncCopiedObjectsTest.php: config sync/copied-object behavior.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py and tests/dns_proxy/test_frontend_e2e.py: changed runtime and matching frontend tests.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py and tests/dns_proxy/test_dot.py: changed DoT interface and its tests.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py and tests/dns_proxy/test_proxyv2.py: changed protocol module and its tests.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py and tests/dns_proxy/test_unbound_shim.py: changed Unbound adapter and its tests.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py and tests/dns_proxy/test_upstream_observer.py: changed observer module and its tests.
tests/dns_proxy/conftest.py, tests/dns_proxy/dot_helpers.py, tests/dns_proxy/frontend_constants.py, tests/dns_proxy/frontend_helpers.py, tests/dns_proxy/hang_guard.py: shared test fixtures/helpers used across newly added proxy test families.
tests/dns_proxy/test_connection_limits.py, tests/dns_proxy/test_listen_errors.py, tests/dns_proxy/test_privilege_drop.py, tests/dns_proxy/test_hostile.py: cross-frontend resource, failure and privilege behavior tests.
tests/dns_proxy/test_dnswire.py, tests/dns_proxy/test_safesearch.py, tests/dns_proxy/test_integration_unbound.py, tests/dns_proxy/test_unbound_clause_shape.py: parser, policy and Unbound integration test surfaces.
tests/dns_proxy/test_no_module.py: proxy-mode checks where the normal Unbound DNSBL module is omitted.
