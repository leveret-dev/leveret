# Pre-walk: test-honesty

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
tests/php/DnsProxyResolverMoveTest.php — resolver move/restore branches, refusal cases, snapshots and marked custom-options clause
tests/php/DnsProxyConfigLockTest.php — config lock, fresh reread, stop/restore serialization and lock failure paths
tests/php/DnsProxySettingsSaveTest.php — DNSBL page save sharing config state and preserving the resolver snapshot
tests/php/DnsProxyModuleGatingTest.php — module versus observer selection across DNSBL/proxy/forwarding states
tests/php/DnsProxyAclTest.php — saved-interface IPv6 access grants transferred into Unbound's custom clause
tests/php/DnsProxyServiceTest.php — generated service command, listener arguments, pidfiles and startup/shutdown wiring
tests/php/DnsProxyListenTest.php — derivation of served addresses from saved Resolver interfaces
tests/php/DnsProxyApplyStartTest.php — quiet-apply proxy start/restart decisions and changed listen scripts
tests/php/DnsProxyReloadRestartTest.php — proxy lifecycle around Unbound reload/restart paths
tests/php/DnsProxyRuntimePredicateTest.php — proxy as module host for liveness, wiring and widget predicates
tests/php/InstallDnsblMoveRestartGuardTest.php — install/uninstall and DNSBL move restore lifecycle
tests/php/DnsProxyResolverMoveTest.php — resolver key restoration on wizard/service transitions and exact absent-key preservation
tests/php/DnsRedirectRuleBuilderTest.php — redirect rule destination behavior in proxy mode
tests/php/DnsProxyLifecycleTest.php — service lifecycle branches and installed rc-script behavior
tests/php/DnsblServiceRestartTest.php — existing DNSBL and Resolver service restart consumers
tests/php/GroupPolicyBypassIniEmitTest.php — DNSBL group policy bypass emission shared with the new proxy host
src/usr/local/pkg/pfblockerng/pfblockerng.inc: 3556-3575, 3971-4156, 9861-9875, 12187-12597, 13074-13088, 13538-13542 — shared proxy config, generated service, module selection, runtime host predicates and restart functions
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc: 3235-3270, 3470-3485 — redirect selection and apply convergence/start integration
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc: 770-790, 21879 — install and deinstall paths invoking proxy restore/service cleanup
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php: 840-915, 1025-1040, 2865-2885 — DNSBL settings save lock, fresh config state, checkbox and help rendering
src/usr/local/www/wizards/pfblockerng_wizard.inc: 175-185, 320-330 — wizard flow restoring proxy state and disabling DNSBL
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc: 1400-1425 — registered config toggle and saved-snapshot fields
src/usr/local/pkg/pfblockerng.xml: 45-55 — registered Status > Services row
tests/php/README.md: 22-73 — unit-test scope and what stays for live VM smoke
tests/smoke/test_smoke_dns_proxy.py — live config/apply, real listeners and client behavior, restore assertions, IPv6 grant limitation
tests/smoke/ui/test_render_smoke.py: 1994-2015 — DNSBL checkbox placement and help text render
tests/smoke/ui/test_functional.py: 259-266, 357-399 — functional settings form toggle round-trip
tests/dns_proxy/conftest.py — shared proxy module fixtures and test setup
tests/dns_proxy/frontend_constants.py — shared PHP-side test constants and mocked configuration paths
tests/dns_proxy/frontend_helpers.py — PHP simulation harness, callback setup and DNSBL state scaffolding
tests/dns_proxy/test_frontend_e2e.py — end-to-end frontend scenarios and user-visible answers/logging
tests/dns_proxy/test_integration_unbound.py — Unbound shim integration interactions and DNS behavior
tests/dns_proxy/test_unbound_shim.py — Unbound module API calls, DNSBL answers and failure paths
tests/dns_proxy/test_upstream_observer.py — observer socket protocol, EDE forwarding and query response behavior
tests/dns_proxy/test_dot.py — DoT certificate, handshake and connection handling
tests/dns_proxy/test_connection_limits.py — TCP/DoT caps and handshake timeout
tests/dns_proxy/test_listen_errors.py — bind failures, skipped addresses and startup failure
tests/dns_proxy/test_privilege_drop.py — root bind then privilege drop ordering
tests/dns_proxy/test_no_module.py — proxy frontend without loading the shipped Unbound module
tests/dns_proxy/test_dnswire.py — DNS packet parsing/encoding and corner cases
tests/dns_proxy/test_hostile.py — malformed/hostile DNS packet behaviors
tests/dns_proxy/test_proxyv2.py — PROXYv2 header encode/decode contract
tests/dns_proxy/test_safesearch.py — SafeSearch rewrites and CNAME paths
tests/dns_proxy/test_unbound_clause_shape.py — generated Unbound clause structure expectations
tests/dns_proxy/dot_helpers.py — shared DoT test cert/handshake helpers
tests/dns_proxy/hang_guard.py — subprocess bounded-run harness used by tests
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — DNS wire parsing and response construction
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — main frontend, listener and query decision paths
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — Unbound observer-to-proxy upstream response channel
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — pfSense certificate loading and DoT setup
