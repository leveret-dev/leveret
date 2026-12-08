# Pre-walk: failure-paths

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_resolver_locked, pfb_dns_proxy_saved, pfb_dns_proxy_service; 12194–12534) — move/restore failures, snapshot validation, service startup and observer/module selection.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (DNSBL apply and redirect, 3162–3258; 3480) — callers that apply settings, restart Unbound, and start/reconcile proxy.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (settings save, 851–1034; toggle, 2873) — page save shares config state and handles enable/disable.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (780–784) — install-time proxy start/stop and service generation.
src/usr/local/www/wizards/pfblockerng_wizard.inc (181–182, 327) — wizard disable and DNSBL shutdown restore path.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (1407–1417) — toggle and snapshot registration/default semantics.
src/usr/local/pkg/pfblockerng/pfblockerng.xml (50–52) — service registration and pid-based status.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — Unbound module behavior and its failure/reporting conventions, shared with the new proxy host.
src/usr/local/pkg/pfblockerng/pfb_python.sh — shipped interpreter launcher and process environment.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py (serve/main, 671–775) — listener lifecycle, startup failures, cleanup and exit reporting.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — proxy to Unbound module boundary and error propagation.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — observer socket protocol and upstream report delivery.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — DoT certificate/config parsing and TLS setup failure handling.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — malformed packet parsing and DNS failure response behavior.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — PROXYv2 address encoding/validation boundary.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (9873–9875, 12520–12534) — observer/module host selection and lifecycle predicates.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (13074–13088, 13538–13542) — proxy liveness, restart and convergence checks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (21879) — uninstall caller of proxy deinstall/restore.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (3556–3575, 3977–4156) — proxy constants, address derivation, generated rc script, bounded stop and deinstall paths.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (12242–12276, 12290–12321) — ACL derivation, refusal notices, forwarding observer selection and config locking.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (3256–3258) — IPv4 redirect target changes in proxy mode.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (1028–1034) — preserving snapshot state during page section writes.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py and tests/dns_proxy/test_dnswire.py — malformed DNS inputs, parse failures, and expected responses.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py and tests/dns_proxy/test_listen_errors.py — partial listener bind failures, no-listener exit, and degraded DoT startup.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py and tests/dns_proxy/test_dot.py — DoT configuration and handshake failure behavior.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py and tests/dns_proxy/test_connection_limits.py — caps, timeout and abandoned-connection cleanup.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py and tests/dns_proxy/test_hostile.py — malformed clients, upstream failures, cancellation and repeated/idle failure paths.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py and tests/dns_proxy/test_frontend_e2e.py — startup/shutdown and response behavior across listener/frontend boundary.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py and tests/dns_proxy/test_unbound_shim.py — module boot, query channels, reload/control failures and response mapping.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py and tests/dns_proxy/test_upstream_observer.py — malformed reports, socket failures, bounds and observer delivery.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py and tests/dns_proxy/test_dot.py — pfSense config parsing, missing certificate/key and key passphrase handling.
tests/dns_proxy/test_integration_unbound.py — real Unbound forwarding and proxy-protocol integration behavior.
tests/dns_proxy/test_no_module.py — proxy behavior when module boot is absent or observer wiring is disabled.
tests/dns_proxy/test_privilege_drop.py — bind-before-drop startup and failed identity/privilege transitions.
tests/dns_proxy/test_unbound_clause_shape.py — generated Resolver clause accepted by a real Unbound.
tests/dns_proxy/test_safesearch.py — DNSBL response path and malformed/edge query behavior.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (install-time generated service script) and tests/php/DnsProxyServiceTest.php — service generation and stop/start script expectations.
tests/php/DnsProxyResolverMoveTest.php — move/restore refusal, snapshot persistence and malformed snapshot cases.
tests/php/DnsProxyConfigLockTest.php and tests/php/DnsProxySettingsSaveTest.php — concurrent settings save, config locking, and snapshot preservation.
tests/php/DnsProxyLifecycleTest.php — retry/deinstall and failed-stop lifecycle behavior.
tests/php/DnsProxyApplyStartTest.php and tests/php/DnsProxyRuntimePredicateTest.php — apply convergence and liveness state consumers.
tests/php/DnsProxyAclTest.php and tests/php/DnsProxyListenTest.php — IPv6 ACL move and listener-address derivation.
tests/php/DnsProxyRedirectTest.php — redirect behavior when proxy mode changes.
tests/php/PfbWidgetOracleTest.php — user-facing runtime status selection.
tests/smoke/test_smoke_dns_proxy.py — end-to-end operational transitions, actual service/ports and restore.
tests/smoke/ui/test_toggle_registry_default_render.py — UI toggle registry/default/render behavior.
src/usr/local/www/wizards/pfblockerng_wizard.inc and tests/php/DnsProxyLifecycleTest.php — wizard shutdown and restore coverage.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc and tests/php/DnsProxyLifecycleTest.php — uninstall cleanup and restore coverage.
docs/specs/ — project behavior/spec conventions relevant to DNSBL, Resolver and service lifecycle.

