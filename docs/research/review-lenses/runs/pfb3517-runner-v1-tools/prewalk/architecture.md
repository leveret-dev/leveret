# Pre-walk: architecture

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — pfb_dns_proxy_resolver(), pfb_unbound_python(), pfb_unbound_dnsbl(), DNSBL runtime predicates; central config ownership, module gating, and proxy lifecycle paths.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — Resolver/apply flow, DNS Redirect target reconciliation, quiet-apply proxy ensure path.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php — DNSBL settings section save and registered proxy toggle; shares the snapshot-bearing config section and its lock.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc — service staging and restart/stop order during install and upgrade.
src/usr/local/pkg/pfblockerng/pfblockerng.sh — dnsbl_cache staging/teardown; ships the observer module into Unbound's chroot.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc — PfbConfig registry entries and ownership/sync declaration for toggle and saved Resolver snapshot.
src/usr/local/pkg/pfblockerng.xml — service registration consumed by pfSense Status > Services.
src/usr/local/www/wizards/pfblockerng_wizard.inc — wizard reset restores Resolver before sweeping package config.
src/usr/local/pkg/pfblockerng/pfblockerng_uninstall.inc — if present, check package teardown/rc-script removal path.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — existing DNSBL module and query/reporting owner proxied mode shares.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — changed proxy entry point: DNSBL module host, Unbound forwarder, PROXYv2 frontend, and observer consumer.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — changed Unbound-side observer counterpart; staged as a flat chroot file and communicates over Unix socket.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — changed adapter to existing DNSBL module code; trace which matcher/reporting callbacks the external host invokes.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — changed DNS message parser/builder shared by UDP, TCP, and DoT frontends.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — changed PROXYv2 encoding counterpart to Unbound's proxy-protocol listener.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — changed pfSense certificate/config lookup boundary for DoT.
src/usr/local/pkg/pfblockerng/pfb_python.sh — supported interpreter launcher for shipped Python processes.
src/usr/local/pkg/pfblockerng/pfblockerng.xml — package UI/service declarations; note whether a new setting has a matching service entry.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — DNS Redirect still uses NAT rule builder and other resolver flow; inspect around pfb_dns_redirect_rule().
src/usr/local/pkg/pfblockerng/pfblockerng.inc — locate pfb_dns_proxy_observer_wanted(), pfb_dns_proxy_acl_networks(), pfb_dnsbl_config_lock(), and resolver snapshot reads/writes.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc — verify order around Unbound restart and proxy service regeneration.
src/usr/local/www/pfblockerng/pfblockerng_alerts.php — alerts/reporting whitelist actions and module-host reporting consumers.
src/usr/local/www/widgets/widgets/pfblockerng.widget.php — dashboard's DNSBL liveness and wired status consumer.
src/usr/local/pkg/pfblockerng/pfblockerng_cron.inc — scheduled DNSBL apply entry point that can take the proxy path.
src/usr/local/pkg/pfblockerng/pfblockerng_sync.php — config sync paths; local-only Resolver snapshot/toggle interaction.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc — PfbConfig section management and sync ownership rules.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — inspect response paths that call unbound_shim and observer callback handler.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — inspect matching, group policy, SafeSearch, whitelist, and query log integrations with pfb_unbound.py.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — shared functions for DNSBL decisions and event/reporting lifecycle.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — verify Python module's callback payload format against proxy socket reader.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — verify NAT rule lifecycle and removed-interface cleanup paths for redirected DNS clients.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php — checkbox location/rendering and help text in the DNSBL page.
src/usr/local/www/wizards/pfblockerng_wizard.xml — wizard UI/schema counterpart if reset/feature configuration is exposed there.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc — uninstall lifecycle; source lists service rc script teardown.
src/usr/local/pkg/pfblockerng/pfblockerng.xml — shipped UI declarations/services and the service status row when disabled.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — generated service script and address derivation for saved interfaces, loopback and DoT cert settings.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc — registered fields' local sync policy and snapshot marker lifecycle.
src/usr/local/pkg/pfblockerng/pfblockerng.sh — static file stage list for pfb_unbound.py and observer; chroot ownership and teardown.
docs/misc/architecture-notes.md — DNSBL architecture summary; proxy responsibility, lifecycle and accepted limits documented here.
legacy/ADRs/ADR_06_DNSBL_Preprocessing_To_Python/ADR.md — accepted owner boundary for DNSBL parsing/matching and query-time reporting.
legacy/ADRs/ADR_10_Zero_Downtime_DNSBL/ADR.md — accepted resolver reload/swap responsibilities intersecting module-host liveness.
legacy/ADRs/ADR_36_DNS_Redirection/ADR.md — implemented DNS Redirect rule shape and ownership; compare proxy-mode target adjustment.
docs/misc/config-gateway.md — PfbConfig registration and local-sync design rules for registered settings.
tests/smoke/test_smoke_dns_proxy.py — changed-path live smoke coverage for Resolver move, real client attribution, redirects, forwarding observer, IPv6 grants, and restore.
tests/dns_proxy/test_frontend_e2e.py — changed frontend tests; useful alongside the production UI and apply entry points.
tests/dns_proxy/test_integration_unbound.py — changed Unbound integration tests; counterpart to config generation and module deployment.
tests/dns_proxy/test_unbound_shim.py — changed shim tests; counterpart to existing matcher and reporting implementation.
tests/dns_proxy/test_upstream_observer.py — changed socket/module tests; counterpart to chroot staging and proxy socket service.
tests/dns_proxy/test_unbound_clause_shape.py — changed generated clause checks; counterpart to pfSense's Resolver config generation.
tests/dns_proxy/test_dot.py — changed DoT tests; counterpart to pfSense certificate loading and service configuration.
tests/dns_proxy/test_privilege_drop.py — changed service security tests; counterpart to daemon launcher and bind-before-drop lifecycle.
tests/dns_proxy/test_connection_limits.py — changed frontend resource cap tests; counterpart to TCP and DoT accept loops.
tests/dns_proxy/test_hostile.py — changed adversarial input coverage for shared DNS wire parsing and response shaping.
tests/dns_proxy/test_safesearch.py — changed SafeSearch tests; counterpart to existing DNSBL SafeSearch data producer and matcher.
tests/dns_proxy/conftest.py — test import/setup boundary and module stubs shared by new test files.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — service generator, config restore, and apply/restart path may have UI and docs consumers absent from the diff.

