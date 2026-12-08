# Pre-walk: internal-interactions

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_unbound_python, pfb_unbound_dnsbl, pfb_dns_proxy_resolver, runtime predicates) — core lifecycle, module gating, snapshot, listener and observer consumers.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (DNS redirect at 3258; ensure-running at 3480) — apply path consumes proxy state and selects redirect target.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (settings save and DNSBL controls) — checkbox persistence and concurrent config updates.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (around 780) — install/uninstall service setup and restore lifecycle.
src/usr/local/www/wizards/pfblockerng_wizard.inc (around 181, 327) — wizard disable and module teardown paths.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (config registry near 1407) — registered toggle and snapshot fields with defaults/sync behavior.
src/usr/local/pkg/pfblockerng.xml (service entry) — service registry and status predicate consumer.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — established Unbound module behavior and file-channel consumers sharing the proxy’s data and reload channels.
src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc — shared Unbound configuration include and module wiring expectations.
tests/php/DnsProxyModuleGatingTest.php — existing/alternate module-host gating matrix and callers.
tests/php/DnsProxyResolverMoveTest.php — config snapshot and Resolver move/restore consumers.
tests/php/DnsProxyLifecycleTest.php — toggle-off, deinstall and service stop/restore lifecycle.
tests/php/DnsProxyServiceTest.php — generated service script and process/pidfile contract.
tests/php/DnsProxyApplyStartTest.php — apply path behavior when proxy is missing or listener set changes.
tests/php/DnsProxyReloadRestartTest.php — reload and restart path interactions.
tests/php/DnsProxyRuntimePredicateTest.php — module-host liveness predicates used elsewhere.
tests/php/DnsProxyConfigLockTest.php — section save and Resolver move sharing config lock.
tests/php/DnsProxyUpstreamObserverTest.php — observer selection and forwarding configuration.
tests/php/PfbWidgetOracleTest.php — status widget consumer of module-host state.
tests/php/SyncCopiedObjectsTest.php — config synchronization of registered values.
tests/php/DnsProxyRedirectTest.php — expected redirect target across proxy modes.
tests/php/DnsProxyUiTest.php — DNSBL page checkbox and help text reachable behavior.
tests/php/fixtures/function_inventory.json — generated function inventory may need updating with new PHP entry points.
tests/test_pfb_unbound.py — baseline module contracts and shared state expectations.
tests/test_smoke_dns_proxy.py — appliance-level cross-component flow, interfaces, redirects, DoT and DNSBL.
tests/smoke/ui/test_render_smoke.py — rendered control order and help text for the new setting.
tests/smoke/ui/test_functional.py — UI persistence path for the proxy setting.
tests/smoke/ui/test_toggle_registry_default_render.py — registered default and toggle rendering checks.
docs/misc/config-gateway.md — project rules and semantics for registered fields and PfbConfig access.
docs/misc/architecture-notes.md — DNSBL pipeline, module reload/swap and watcher invariants.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — reviewer may want to inspect service entrypoint/config arguments alongside the core server code in the diff.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — Python bridge to the Unbound module API and its state channels, an easily skipped helper in the diff.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — observer implementation and socket protocol, an easily skipped module in the diff.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — certificate/key/config parsing for DoT, easily skipped configuration helper in the diff.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — DNS wire format implementation, easily skipped parser/response helper in the diff.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — PROXYv2 protocol helper, easily skipped interface code in the diff.
tests/dns_proxy/test_integration_unbound.py — tests other end of the proxy-to-Unbound forwarding and real-client attribution.
tests/dns_proxy/test_upstream_observer.py — socket reporting and event delivery consumers for observer protocol.
tests/dns_proxy/test_frontend_e2e.py — complete DNS response path and shared Unbound module interactions.
tests/dns_proxy/test_safesearch.py — proxy behavior with the same SafeSearch rewrite configuration as Unbound.
tests/dns_proxy/test_no_module.py — proxy without the Unbound Python module and observer-socket lifecycle.
tests/dns_proxy/test_dot.py — TLS listener and DoT config/certificate consumers.
