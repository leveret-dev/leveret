Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — Existing module the proxy shim loads; inspect its callback/state contract and existing filtering/upstream behavior.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:3556, 4017, 9873, 12353 — Existing PHP lifecycle, service command construction, resolver integration, observer wiring, and module selection; useful for checking duplicate mechanisms and entrypoints.
src/usr/local/pkg/pfblockerng/pfblockerng.sh:404-417 — Existing packaging/staging list and flattening behavior for shipped Python files.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780-784 — Existing install/update service start and stop lifecycle.
src/usr/local/pkg/pfblockerng.xml:50-52 — Service registration and pid status contract.
src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc — Existing Unbound configuration include path and related config behavior.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:76, 851-910, 1032-1034, 2873-2876 — Existing UI/config option and save path that enables the proxy.
src/usr/local/www/wizards/pfblockerng_wizard.inc:181-182 — Existing wizard interaction with proxy resolver state.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — Main production entrypoint, serving, frontend, CLI, and lifecycle; read whole.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — Shim compatibility layer; compare every exposed name and conversion against pfb_unbound.py and tests.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — DNS wire encoder/parser implementation; look for existing parsers/helpers elsewhere and its production call sites.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — PROXY protocol header implementation and upstream call sites.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — DoT settings parsing/TLS setup; compare its config sources and existing certificate handling.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — Unbound-side observer counterpart to the proxy socket receiver; inspect both ends of this interface.
tests/dns_proxy/conftest.py — Shared fixtures that construct module trees and boot the real module.
tests/dns_proxy/frontend_helpers.py — Shared fake upstreams, listener helpers, and integration harness; check overlap with per-test helpers.
tests/dns_proxy/frontend_constants.py — Shared test state and log helper definitions.
tests/dns_proxy/dot_helpers.py — Shared DoT test certificate/config generators; compare with conftest/helpers.
tests/dns_proxy/test_frontend_e2e.py — Production-path e2e coverage and helpers overlapping other frontend suites.
tests/dns_proxy/test_integration_unbound.py — Real Unbound integration, observer behavior, and no-module path.
tests/dns_proxy/test_unbound_shim.py — Shim API and conversion coverage.
tests/dns_proxy/test_unbound_clause_shape.py — Checks PHP-generated Unbound clause and socket arrangement; inspect its source fixture.
tests/dns_proxy/test_upstream_observer.py — Observer behavior and callback registration coverage.
tests/dns_proxy/test_proxyv2.py — PROXY header coverage.
tests/dns_proxy/test_dnswire.py — DNS codec coverage.
tests/dns_proxy/test_dot.py — DoT parser, context, and serving coverage.
tests/dns_proxy/test_no_module.py — Forward-only mode coverage.
tests/dns_proxy/test_safesearch.py — Existing filtering integration with proxy boot.
tests/dns_proxy/test_hostile.py — Hostile wire-input behavior coverage.
tests/dns_proxy/test_connection_limits.py — TCP/DoT connection caps, overload and idle timeout behavior.
tests/dns_proxy/test_listen_errors.py — Listener binding failures and startup behavior.
tests/dns_proxy/test_privilege_drop.py — Runtime privilege drop coverage.
tests/dns_proxy/hang_guard.py — Shared test timeout mechanism; check test-only utilities.
AGENTS.md and CONTRIBUTING.md — Project language/runtime/dependency and contribution constraints relevant to what the added implementation carries.
.agents/context/lang-python.md and .agents/context/pfsense-live.md — Existing Python and runtime constraints for this package and its Unbound environment.
src/usr/local/pkg/pfblockerng/pfb_python.sh — Existing Python launcher used by the service command; compare invocation/environment assumptions.
