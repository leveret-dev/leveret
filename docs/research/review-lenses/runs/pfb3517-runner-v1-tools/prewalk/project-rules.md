# Pre-walk: project-rules

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — `pfb_dns_proxy_resolver()`, `pfb_unbound_python()`, `pfb_unbound_dnsbl()`, service helpers, runtime predicates, uninstall path; central PHP control plane and consumers of new proxy.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — apply ordering, module wiring, DNS Redirect target selection and proxy convergence.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc — PfbConfig registry entries and adapter/sync ownership for proxy toggle and snapshot fields.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc — runtime staging and service startup/stop lifecycle on install or upgrade.
src/usr/local/pkg/pfblockerng/pfblockerng.sh — DNSBL cache staging/shipped runtime file inventory; new Python modules must enter this path.
src/usr/local/pkg/pfblockerng.xml — registered service declaration and status command.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php — DNSBL settings page: toggle read/save, checkbox/help text and resolver config interaction.
tests/php/DnsProxyResolverMoveTest.php — tests snapshot/move/refusal/restore behavior and exact config preservation.
tests/php/DnsProxyConfigLockTest.php — tests bounded config lock and resolver/service transition behavior.
tests/php/DnsProxyApplyStartTest.php — tests proxy start/restart convergence in the apply path.
tests/php/DnsProxy*Test.php — related focused service, module wiring, observer and runtime-predicate coverage.
tests/test_module_fingerprint.py — existing Unbound module fingerprint/restart behavior potentially shared with proxy module gating.
tests/test_pfb_unbound.py — established Unbound module API/state behavior consumed by the new proxy.
tests/test_smoke_dns_proxy.py — live two-VM end-to-end coverage of toggle, Resolver move, proxy service, redirects, DoT and observer.
tests/smoke/test_dns_redirect.py — existing redirect rule lifecycle and target expectations shared with proxy-mode redirects.
tests/smoke/ui/test_render_smoke.py — settings UI checkbox position and help text assertions.
tests/smoke/ui/test_functional.py — registered DNSBL toggle save flow and config persistence.
tests/php/CfgGatewayTest.php — registered field-to-storage path contract for proxy configuration.
tests/php/SyncPolicyOwnershipTest.php — ensures proxy and saved Resolver state remain node-local.
tests/php/RequireConfigGatewaySniffTest.php — registration must stay synchronized with enforced config gateway paths.
tests/php/fixtures/cfg_registry_pre1931_parity.json — registry parity fixture may need to account for the added fields.
tests/conftest.py and tests/php/bootstrap.php — global Python/Unbound stubs and PHP doubles used by the changed/new tests.
tests/dns_proxy/conftest.py; tests/dns_proxy/frontend_helpers.py; tests/dns_proxy/dot_helpers.py; tests/dns_proxy/hang_guard.py — changed fixtures and test helpers for proxy runtime, TLS and bounded waits.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — existing DNSBL module and helper contract that the new frontend/shim/observer reuse.
src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc — shared PHP-side module include/wiring surface.
src/usr/local/pkg/pfblockerng/pfb_dnsbl.safesearch.conf and src/usr/local/pkg/pfblockerng/pfb_dnsbl.youtube_restrict.conf — existing SafeSearch response rules consumed by proxy-mode DNSBL handling.
src/usr/local/www/widgets/widgets/pfblockerng.widget.php — runtime liveness/status display that now treats proxy as module host.
tests/smoke/ui/test_render_smoke.py — existing interface rendering checks relevant to proxy checkbox and experiment help.
tests/dns_proxy/test_frontend_e2e.py — changed E2E tests; useful place to read for frontend behavior and test intent.
tests/dns_proxy/test_unbound_shim.py — changed shim tests; useful for bridge behavior against the Unbound module interface.
tests/dns_proxy/test_upstream_observer.py — changed observer tests; useful for socket protocol and forwarding-related behavior.

