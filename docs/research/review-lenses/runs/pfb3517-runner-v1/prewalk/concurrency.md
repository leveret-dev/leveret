# Pre-walk: concurrency

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — pfb_dns_proxy_resolver(), pfb_dns_proxy_ensure_running(), pfb_reload_unbound(): lock, snapshot, stop/start and apply convergence paths.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — pfb_stop_start_unbound() and DNSBL refresh/swap/retry paths: proxy and Unbound lifecycle overlap with ordinary apply work.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php — DNSBL settings section save and config lock; concurrent save versus resolver snapshot/move.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — Unbound module state and callbacks sharing proxy-loaded module data and reload channels.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — Frontend.resolve(), connection tracking, UDP in-flight accounting, observer socket, and serve/stop lifecycle.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — Unbound observer callback and Unix datagram reporting endpoint paired with proxy observer handling.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc — install/uninstall and service lifecycle, including Resolver restore while proxy may run.
src/usr/local/www/wizards/pfblockerng_wizard.inc — wizard writes DNSBL settings and invokes Resolver restore during configuration transitions.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — apply orchestration and related config/state writers that can overlap proxy setup or reload.
src/usr/local/pkg/pfblockerng.xml — service registration and package config wiring for the proxy service.
src/usr/local/www/shortcuts/pkg_pfblockerng.inc — package lifecycle callback surface where install/update/uninstall hooks can overlap service work.
docs/misc/external-process-waits.md — documented process stop/start deadlines, pidfile tracking, and config-lock wait bounds for this service.
tests/dns_proxy/test_connection_limits.py — cap behavior and concurrent TCP/DoT connection overlap coverage.
tests/dns_proxy/test_frontend_e2e.py — live frontend forwarding, UDP/TCP, and shutdown scenarios.
tests/dns_proxy/test_upstream_observer.py — observer socket replacement, report delivery, and proxy shutdown coverage.
tests/dns_proxy/test_integration_unbound.py — proxy/Unbound integration and shared reload/query-channel scenarios.
tests/dns_proxy/test_unbound_shim.py — shimmed Unbound callback/module lifecycle behavior used by proxy requests.
tests/dns_proxy/conftest.py — shared fixtures controlling module boot, sockets, and test cleanup.
tests/dns_proxy/hang_guard.py — test-side bounded wait and hang cleanup mechanics.
tests/test_adr10_concurrency.py — existing concurrency test conventions for state swaps and apply overlap.
tests/test_adr10_swap.py — DNSBL data swap lifecycle and retry behavior potentially sharing module inputs.
tests/test_smoke_dnsbl_mode_settings.py — smoke coverage for DNSBL mode settings and runtime transitions.
.agents/policy/waits.md — project rules for bounded waits and coordinating concurrent tests.

