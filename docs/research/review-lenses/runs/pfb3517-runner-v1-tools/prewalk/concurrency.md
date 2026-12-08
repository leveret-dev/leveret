# Pre-walk: concurrency

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_resolver, pfb_dnsbl_config_lock; 12295–12515) — central move/restore state, snapshot, locking and service-stop ordering; read alongside config writers.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (851–858, 1026–1036) — settings section save shares the snapshot-bearing config section and its lock.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_service, pfb_dns_proxy_ensure_running, pfb_dns_proxy_await_running; 4017–4143) — supervisor/child lifecycle, address reconfiguration, pid checks, restart and bounded wait.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (3170–3177, 3480–3481) — apply ordering between module config, Resolver config, NAT and quiet-apply proxy convergence.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_unbound_python, pfb_unbound_dnsbl; 12519–12535 and 9861+) — other end of proxy/module-host gating and forwarding observer wiring.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — shared module state and data files the proxy imports/reads while apply and Alert paths update them; existing module concurrency behavior.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_unbound_python_sources*, pfb_reload_unbound; 11651–12020, 13538+) — data publication, reload/restart paths, and other writers/readers during proxy operation.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (780–784) — installer/service teardown ordering against a saved Resolver snapshot.
src/usr/local/www/wizards/pfblockerng_wizard.inc (181, 327) — wizard reset/disable lifecycle against normal DNS service.
src/usr/local/pkg/pfblockerng.xml (43–54, 90–109) — registered service and package install/resync lifecycle entry points.
tests/php/DnsProxyConfigLockTest.php — scripted lock contention and save/move overlap coverage.
tests/php/DnsProxySettingsSaveTest.php — concurrent settings save and snapshot preservation case.
tests/php/DnsProxyLifecycleTest.php — restore, stop-survivor, uninstall and service transition coverage.
tests/php/DnsProxyReloadRestartTest.php and tests/php/DnsProxyApplyStartTest.php — restart paths and convergence after service changes.
tests/php/DnsProxyServiceTest.php — generated rc start/stop behavior, supervisor and child pidfiles.
tests/php/DnsProxyModuleGatingTest.php — proxy/Unbound module host and forwarding observer mode transitions.
tests/smoke/test_smoke_dns_proxy.py — live toggle, traffic, resolver socket and firewall lookup interactions.
docs/misc/architecture-notes.md (365–490) — documented proxy lifecycle, shared state, observer and known actors.
docs/misc/external-process-waits.md (98–103) — stop/start/config-lock wait bounds and failure behavior.
tests/dns_proxy/test_connection_limits.py — TCP/DoT connection overlap and saturation scenarios.
tests/dns_proxy/test_hostile.py and tests/dns_proxy/test_dot.py — slow peers, timeout and handshake overlap cases.
tests/dns_proxy/test_frontend_e2e.py and tests/dns_proxy/test_no_module.py — frontend request handling under concurrent queries and unbound/no-module behavior.
tests/dns_proxy/test_upstream_observer.py — observer datagram handoff, proxy shutdown, stale socket and reporting interleavings.
tests/dns_proxy/test_integration_unbound.py — real Unbound clients, reload-related wiring and simultaneous request behavior.
tests/dns_proxy/conftest.py and tests/dns_proxy/frontend_helpers.py — test runtime setup/teardown and child-process coordination helpers.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — changed event-loop server, connection admission, upstream exchange, observer socket and shutdown surfaces.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — Unbound-side callback writer sharing the observer socket lifecycle with the proxy.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — imported module callback/state adapter used across proxy queries.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — config/certificate reads and TLS context construction at listener startup.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py and proxyv2.py — wire parsing/framing paths exercised by multiple clients and upstream responses.

