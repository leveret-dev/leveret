# Pre-walk: external-contracts

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
Review brief was not found in checkout at the supplied task name; scoped diff manifest confirms 25 changed files (all additions) [ev-6-d76258].
src/usr/local/pkg/pfblockerng/pfb_unbound.py — established Unbound Python module and event/query APIs used by new shim and observer.
src/usr/local/pkg/pfblockerng/pfblockerng.xml — package service declarations and install lifecycle for proxy.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc — install/uninstall and rc-script handling.
src/usr/local/pkg/pfblockerng/pfb_python.sh — appliance Python runtime selection and launch wrapper.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — Resolver configuration, restart/apply and module-gating consumers.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — module liveness and DNSBL runtime predicates.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc — additional apply/reload consumers.
src/usr/local/www/pfblockerng/pfblockerng.php — setting UI and configuration save path.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php — DNSBL activation/configuration consumers.
src/usr/local/www/wizards/pfblockerng_wizard.inc — wizard transition path.
src/usr/local/www/wizards/pfblockerng_wizard.xml — wizard UI/schema.
src/usr/local/www/widgets/widgets/pfblockerng.widget.php — status/widget predicates.
src/usr/local/www/widgets/include/widget-pfblockerng.inc — widget data providers.
src/usr/local/www/widgets/javascript/pfblockerng.js — widget client behavior.
src/usr/local/pkg/pfblockerng/pfblockerng_sync.inc — synchronization consumers and HA behavior.
src/usr/local/pkg/pfblockerng/pfblockerng_ip.inc — redirect rule producer and interface address handling.
tests/dns_proxy/conftest.py — test runtime/import setup and shared fixtures.
tests/dns_proxy/dot_helpers.py — DoT protocol helper behavior.
tests/dns_proxy/frontend_helpers.py — end-to-end harness and external command assumptions.
tests/dns_proxy/test_dot.py — DoT edge cases.
tests/dns_proxy/test_proxyv2.py — PROXYv2 protocol cases.
tests/dns_proxy/test_unbound_shim.py — Unbound shim contract cases.
tests/dns_proxy/test_upstream_observer.py — observer protocol and callback cases.
tests/dns_proxy/test_integration_unbound.py — integration with installed Unbound behavior.
tests/dns_proxy/test_frontend_e2e.py — frontend integration coverage.
tests/dns_proxy/test_privilege_drop.py — uid/gid and socket lifecycle coverage.
tests/dns_proxy/test_listen_errors.py — platform bind/listen failure cases.
tests/dns_proxy/test_connection_limits.py — socket/TLS limit semantics.
tests/dns_proxy/test_hostile.py — malformed DNS/TCP/TLS inputs.
tests/dns_proxy/test_dnswire.py — DNS wire-format boundary cases.
tests/dns_proxy/test_safesearch.py — response synthesis interoperability.
tests/dns_proxy/test_no_module.py — module availability fallback behavior.
tests/dns_proxy/test_unbound_clause_shape.py — Unbound config clause expectations.
tests/dns_proxy/hang_guard.py — subprocess timeout/termination semantics.
tests/dns_proxy/frontend_constants.py — harness ports, paths, and executable assumptions.
README.md — project support/platform overview.
docs/misc/pfSense_versions.md — supported pfSense releases.
.github/workflows/test-version-matrix.yml — CI version matrix.
.github/workflows/test.yml — CI runtime and test configuration.
.github/workflows/smoke.yml — smoke runtime support.
