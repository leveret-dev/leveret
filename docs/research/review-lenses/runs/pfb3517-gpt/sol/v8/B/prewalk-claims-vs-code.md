Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — process startup, CLI descriptions, user-visible claims and listener setup.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — codec behavior and protocol coverage claims.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — filtering integration and behavior delegated to existing module.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — address/header behavior claimed by tests and docs.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — DoT config/certificate claims and platform-specific handling.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — upstream reporting claims and its relationship to resolver module.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — actual filtering and upstream response semantics reused by proxy.
tests/dns_proxy/test_frontend_e2e.py — named end-to-end coverage claims across proxy behavior.
tests/dns_proxy/test_integration_unbound.py — real Unbound verification claims and limits.
tests/dns_proxy/test_unbound_clause_shape.py — clause shape claims and external Unbound validation.
tests/dns_proxy/test_dnswire.py — codec claims and supported wire cases.
tests/dns_proxy/test_dot.py — DoT coverage names and claimed TLS cases.
tests/dns_proxy/test_proxyv2.py — PROXYv2 coverage and address assertions.
tests/dns_proxy/test_unbound_shim.py — shim integration claims, module lifecycle and rollback.
tests/dns_proxy/test_upstream_observer.py — observer behavior and claimed logging coverage.
tests/dns_proxy/test_hostile.py — hostile-input/security claims.
tests/dns_proxy/test_connection_limits.py — capacity and limit claims.
tests/dns_proxy/test_privilege_drop.py — privilege behavior claims on host platform.
tests/dns_proxy/test_listen_errors.py — listener failure and cleanup claims.
tests/dns_proxy/test_no_module.py — behavior when filtering module is absent.
tests/dns_proxy/test_safesearch.py — safe-search rewriting claims.
tests/dns_proxy/test_unbound_clause_shape.py — PHP generated clause expectation at tests/php/DnsProxyResolverMoveTest.php.
tests/dns_proxy/conftest.py — fixture setup determines what “real shipped module” tests actually exercise.
tests/dns_proxy/frontend_helpers.py — fake upstream/server behavior underlying integration assertions.
tests/dns_proxy/frontend_constants.py — fixture data used to support filtering claims.
tests/dns_proxy/dot_helpers.py — certificate/config fixture constraints for TLS tests.
tests/dns_proxy/hang_guard.py — claimed timeout guard scope and mechanics.
AGENTS.md — project review and test requirements.
CONTRIBUTING.md — project contribution and verification claims.
.agents/policy/testing.md — test execution and evidence requirements.
