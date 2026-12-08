# Pre-walk: state-consistency

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_resolver_locked, pfb_dns_proxy_saved, pfb_dns_proxy_listen, pfb_dns_proxy_service; 12187–12506) — Resolver snapshot source, generated listen set, restore and observer/module predicates share state here.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (save path around 851–1034; checkbox around 2873) — DNSBL UI writes the toggle and shares config.xml section state with the Resolver snapshot.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (1846, 3256, 3480) — Apply path gates module, redirects, proxy lifecycle and service convergence from saved state.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (780–784) — Install/uninstall lifecycle restart and stop behavior for moved Resolver.
src/usr/local/www/wizards/pfblockerng_wizard.inc (181–182) — Wizard restore path can undo the Resolver move.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (1407–1417) — Registered toggle and persisted snapshot marker definitions.
src/usr/local/pkg/pfblockerng.xml (50–52) — Service registration and status pidfile contract.
tests/smoke/test_smoke_dns_proxy.py — End-to-end config, service and Resolver state transitions, including restore behavior.
tests/test_pfb_unbound.py — Existing module wiring and custom-options consumers.
tests/dns_proxy/test_integration_unbound.py — Proxy, Unbound, and observer interface integration cases.
tests/dns_proxy/test_unbound_clause_shape.py — Unbound clause shape and related state expectations.
tests/dns_proxy/test_upstream_observer.py — Observer socket and upstream response reporting behavior.
tests/dns_proxy/test_unbound_shim.py — Shim state and test harness for Unbound module calls.
tests/dns_proxy/test_frontend_e2e.py — Frontend paths that consume DNSBL decisions and forward non-DNSBL queries.
tests/dns_proxy/test_dot.py — DoT certificate/config input path and listener behavior.
tests/dns_proxy/frontend_constants.py — Shared fixtures/constants for frontend state.
