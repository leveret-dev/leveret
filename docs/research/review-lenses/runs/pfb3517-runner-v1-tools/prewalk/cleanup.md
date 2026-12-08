# Pre-walk: cleanup

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_unbound_python(), pfb_unbound_dnsbl(), pfb_dns_proxy_resolver(), runtime predicates) — callers and state consumers for module hosting, resolver move/restore, restart and convergence; compare added mechanisms with existing runtime paths.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (3161–3270, 3470–3490) — apply ordering, DNS Redirect target selection, service startup/restart and related shared state.
src/usr/local/pkg/pfblockerng/pfblockerng.sh (403–428) — shipped Python file inventory and chroot staging/teardown; check whether every added module is staged and which ones are runtime dependencies.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (1406–1423) — config registry entries/defaults/sync behavior backing the new toggle and snapshot.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (settings load/save and checkbox around 850–1040, 2872–2893) — UI field consumer, persisted section save, and its interaction with the snapshot.
src/usr/local/pkg/pfblockerng/pfblockerng.xml (pfb_dns_proxy service entry) — service registration/status surface corresponding to the generated rc script.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (around 780) — install/uninstall lifecycle consumer for restore, rc registration and stop behavior.
src/usr/local/www/wizards/pfblockerng_wizard.inc (181–182, 327) — wizard disable/restore paths that also consume proxy state.
tests/php/DnsProxyResolverMoveTest.php; tests/php/DnsProxyLifecycleTest.php — existing restore/refusal/deinstall behavior tests to compare with the new proxy test seam.
tests/php/DnsProxyModuleGatingTest.php; tests/php/DnsProxyRuntimePredicateTest.php; tests/php/DnsProxyReloadRestartTest.php — module ownership, liveness, and reload/restart consumers and coverage.
tests/php/DnsProxyServiceTest.php; tests/php/DnsProxyApplyStartTest.php; tests/php/DnsProxyListenTest.php — generated service script, apply start, and listener address derivation counterparts.
tests/php/DnsProxyAclTest.php; tests/php/DnsProxyConfigLockTest.php; tests/php/DnsProxySettingsSaveTest.php — IPv6 grants and config/snapshot shared-state locking and save interactions.
tests/php/DnsRedirectRuleBuilderTest.php; tests/php/DnsRedirectValidatorTest.php; tests/php/DnsProxyApplyStartTest.php — existing redirect rule construction and apply integration affected by the proxy target.
tests/php/DnsProxy* (suite) — the related lifecycle/service/settings tests include broader integration coverage beyond the changed tests/dns_proxy files.
tests/smoke/test_smoke_dns_proxy.py — live operator-flow test (inside the larger diff) that exercises toggle, Resolver move, proxy service, and restore.
docs/misc/architecture-notes.md (DNS Proxy section, around 367–483) — architecture and claimed remaining limitations; compare the documented components and retained legacy behavior with the shipped implementation.
docs/misc/external-process-waits.md (99–101) — documented service stop/start and config-lock mechanisms that refer to the new feature.
docs/misc/config-gateway.md (212–219); docs/specs/xmlrpc-per-field-sync.md (179) — registry and per-node sync documentation for the toggle and snapshot.
tests/smoke/ui/test_render_smoke.py and tests/smoke/ui/test_functional.py (dnsbl_dns_proxy cases; referenced by the live smoke file) — UI rendering and functional-toggle counterparts.
src/usr/local/pkg/pfblockerng/pfb_unbound.py; src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc; src/usr/local/pkg/pfblockerng/pfb_python.sh — existing DNSBL module and launcher interfaces consumed by the new shim/frontend; useful for comparing responsibilities and reused file channels.
src/usr/local/pkg/pfblockerng/pfb_dnsbl.safesearch.conf and sibling SafeSearch config files — legacy Unbound CNAME configuration which the updated DNSBL configuration path describes as retired.
tests/php/SafeSearchCnameTest.php — existing SafeSearch tests for the prior configuration path and its retirement.
src/usr/local/pkg/pfblockerng/pfblockerng.sh (1619 and nearby DNSBL script path) — producer of module source inputs and related Python module staging.
tests/dns_proxy/test_frontend_e2e.py and tests/dns_proxy/test_integration_unbound.py — new frontend integration tests; compare their helpers and fixtures with the live smoke and existing PHP coverage.
tests/dns_proxy/conftest.py; tests/dns_proxy/frontend_helpers.py; tests/dns_proxy/frontend_constants.py; tests/dns_proxy/hang_guard.py; tests/dns_proxy/dot_helpers.py — added shared test harness, constants, and DoT/hang helpers used across the new test modules.
tests/dns_proxy/test_dnswire.py; tests/dns_proxy/test_proxyv2.py; tests/dns_proxy/test_dot.py; tests/dns_proxy/test_safesearch.py; tests/dns_proxy/test_hostile.py; tests/dns_proxy/test_connection_limits.py; tests/dns_proxy/test_listen_errors.py; tests/dns_proxy/test_privilege_drop.py; tests/dns_proxy/test_unbound_shim.py; tests/dns_proxy/test_upstream_observer.py; tests/dns_proxy/test_no_module.py; tests/dns_proxy/test_unbound_clause_shape.py — changed focused tests for added wire, frontend, shim, observer and failure-path units; compare overlaps with the production interfaces and other new tests.
tests/AGENTS.md and tests/dns_proxy/AGENTS.md (if present) — project test conventions that may describe ownership or intended scope; these are repository material, not runtime instructions.
