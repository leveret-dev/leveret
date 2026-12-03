Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
tests/dns_proxy/conftest.py — shared DNS packet, proxy process, and module fixtures; test behaviors often depend on these defaults.
tests/dns_proxy/frontend_helpers.py — frontend query/response helpers used by e2e tests; check which wire outcomes assertions can observe.
tests/dns_proxy/frontend_constants.py — canonical DNS fixtures and constants; tests may share assumptions with implementation.
tests/dns_proxy/dot_helpers.py — DoT client/server helpers; relevant to whether encrypted transport tests exercise real handshakes and query results.
tests/dns_proxy/hang_guard.py — asynchronous test timeout mechanism; relevant to whether hangs become failures.
tests/dns_proxy/test_frontend_e2e.py — end-to-end frontend behavior and user-visible outcomes across request paths.
tests/dns_proxy/test_integration_unbound.py — behavior across the proxy and Unbound boundary.
tests/dns_proxy/test_no_module.py — fallback behavior when the filtering module is absent or unavailable.
tests/dns_proxy/test_unbound_shim.py — shim-specific behavior and assertions for module calls/results.
tests/dns_proxy/test_unbound_clause_shape.py — expected shape of Unbound filtering clauses and related test oracle.
tests/dns_proxy/test_safesearch.py — SafeSearch mapping behavior; check whether tests assert returned answers, not only helper calls.
tests/dns_proxy/test_dnswire.py — DNS wire parsing/serialization decisions and malformed-input cases.
tests/dns_proxy/test_dot.py — DoT-specific decisions and expected responses.
tests/dns_proxy/test_proxyv2.py — PROXY protocol parsing and client identity outcomes.
tests/dns_proxy/test_upstream_observer.py — observer behavior and its interaction with query forwarding.
tests/dns_proxy/test_connection_limits.py — limits and rejection behavior under connection pressure.
tests/dns_proxy/test_hostile.py — hostile DNS input coverage and expected externally visible outcomes.
tests/dns_proxy/test_listen_errors.py — listener startup/failure paths and expected failure behavior.
tests/dns_proxy/test_privilege_drop.py — privilege transition behavior and whether the process runs as configured user.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — unchanged filtering module loaded by the proxy; its actual contract and decisions are the primary cross-component test oracle.
src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc — generated Unbound configuration and Python module wiring used by the proxy path.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — PHP service command line, upstream/listen arguments, and module staging path passed to the proxy.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — apply flow that starts/configures the proxy and affects its real runtime inputs.
src/usr/local/pkg/pfblockerng.xml — service registration and service-status contract.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc — persisted proxy settings/defaults consumed by the integration path.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:9873 — selection between pfb_unbound.py and the upstream observer; check tests of both module modes.
tests/test_pfb_unbound.py — existing tests of the filtering module behavior the proxy delegates to.
tests/test_dnsbl_chroot_teardown_contract.py — confirms observer shipping/staging path; deployment packaging affects whether proxy integration can run.
tests/shell/pfblockerng_dnsbl_cache_spec.sh — observer staging into the Unbound chroot and resulting path.
tests/smoke/test_smoke_dns_proxy.py — installed-system assertions for proxy process, ports, filtering, forwarding, and shutdown behavior.
tests/smoke/test_smoke_unbound_ready.py — runtime readiness expectations for Unbound, which is the proxy's configured upstream.
AGENTS.md — project review scope and privacy/test-integrity invariants.
CONTRIBUTING.md — project test and contribution requirements relevant to the intended coverage.
.agents/ — project-specific test/review policy and quality requirements.
