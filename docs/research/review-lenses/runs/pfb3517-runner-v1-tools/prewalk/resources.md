# Pre-walk: resources

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_resolver, pfb_dns_proxy_service, pfb_dns_proxy_await_running, pfb_dns_proxy_ensure_running, pfb_unbound_python, pfb_unbound_dnsbl) — central ownership of snapshot, ports, service lifecycle, timeouts, observer gating and release paths; follow move/restore consumers here.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (around 3168–3184, 3256–3263, 3480) — apply ordering for Unbound module/config, redirect NAT and proxy ensure/start; where one apply can coordinate these retained resources.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:771–785 — shipped-file staging and service restart/stop ordering on install/update.
src/usr/local/pkg/pfblockerng/pfblockerng.sh:395–428 — staged Python file inventory, chroot copies and teardown; ownership and removal of proxy observer/module files.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1406–1423 — persisted toggle and per-node Resolver snapshot registrations and sync policy.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (around 851, 1032) — settings section save shares config.xml with snapshot writes; lock and fresh-read path for retained snapshot.
src/usr/local/www/wizards/pfblockerng_wizard.inc:181, 327 — wizard reset calls Resolver restore and disables DNSBL.
src/usr/local/pkg/pfblockerng/pfblockerng.xml:50–52 — registered service status command and service metadata.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:12187–12227 — snapshot decoding/validation and proxy pid liveness; useful for stale/malformed snapshot and pid resource cases.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:12353–12494 — locked Resolver move/restore, stop-before-restore and marked custom-options clause construction.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977–4015 — listener address derivation and interface/VIP multiplicity for the bound sockets.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:84–98, 114–120 — connection, inflight UDP, report-size and qname bounds; module and stderr lifecycle.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py (Frontend, serve, shutdown, observer server) — inspect changed implementation for resource caps and cleanup; max TCP/DoT clients and UDP inflight are per frontend, observer socket is a separate resource.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — Unbound callback's Unix datagram reporting path and socket lifecycle counterpart.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — certificate/key file reads and TLS context lifetime, including passphrase/key handling.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — imported module lifecycle, retained module state, and resources shared with pfb_unbound.py.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — established Unbound module's long-lived state and query/logging work now hosted by the proxy in proxy mode.
src/usr/local/pkg/pfblockerng/pfb_unbound.py (init_standard, query/response callbacks, logging) — consumer of shared DNSBL files and upstream observer callback; compare its state and resource lifecycle with proxy host.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (around 1092, 3476) — DNSBL cache staging/save caller sites and sequencing against the new service.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (around 18411) — pfb_dnsbl_cache lifecycle and archive/cache operations that share shipped files.
tests/php/DnsProxyLifecycleTest.php — restore refusal, surviving pidfiles, deinstall and service cleanup lifecycle coverage.
tests/php/DnsProxyConfigLockTest.php — bounded config lock and restore stop/restart ownership paths.
tests/php/DnsProxyServiceTest.php — generated service script, process pidfiles and listener command bounds.
tests/php/DnsProxyListenTest.php — saved interfaces to service listener derivation.
tests/php/DnsProxyResolverMoveTest.php — snapshot representation, exact restoration, and refusal boundaries.
tests/php/DnsProxyApplyStartTest.php — start/restart on quiet apply and generated listener changes.
tests/php/DnsProxyReloadRestartTest.php — Unbound reload/restart sequencing with proxy-hosted module.
tests/php/DnsProxyModuleGatingTest.php — observer/module staging and resource host selection with forwarding.
tests/php/DnsProxyRuntimePredicateTest.php — proxy/Unbound process ownership in liveness and convergence checks.
tests/php/DnsProxySettingsSaveTest.php — settings section replacement and retained snapshot preservation.
tests/php/DnsProxyAclTest.php — IPv6 network derivation from saved interface state.
tests/php/CfgGatewayTest.php:444–465 — persisted toggle default and snapshot round-trip representation.
tests/php/SyncCopiedObjectsTest.php:930–938 and tests/php/SyncPolicyFixtureTrait.php:66–67 — config sync treatment of per-node proxy state.
tests/dns_proxy/test_connection_limits.py — below/at/over TCP/DoT and UDP caps, timeout bounds, concurrent-resource accounting.
tests/dns_proxy/test_hostile.py and tests/dns_proxy/test_frontend_e2e.py — cancellation, idle/timeouts and frontend teardown paths.
tests/dns_proxy/test_upstream_observer.py — observer datagram caps, socket startup/cleanup, and stale socket behavior.
tests/dns_proxy/test_dot.py and tests/dns_proxy/dot_helpers.py — TLS listener and handshake/certificate resource coverage.
tests/dns_proxy/test_integration_unbound.py and tests/dns_proxy/test_unbound_shim.py — module lifecycle integration and shim behavior.
tests/smoke/test_smoke_dns_proxy.py — appliance-level service/socket/pidfile and toggle restore lifecycles.
docs/misc/architecture-notes.md:368–484 — design record for proxy topology, service lifetime, bounds and documented exceptions.
docs/misc/external-process-waits.md:99–101 — bounded stop/start waits and config lock timing.
docs/misc/config-gateway.md:212–219 — toggle/snapshot storage and sync semantics.
docs/specs/xmlrpc-per-field-sync.md:179 — explicit sync fields including the per-node marker.
docs/misc/alerts-reports-pipeline.md:24–25 — existing DNSBL and reply log consumers when query processing moves host.
