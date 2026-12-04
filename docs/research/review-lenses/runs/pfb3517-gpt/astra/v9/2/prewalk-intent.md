> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`AGENTS.md` — Canonical hard invariants and routes to the governing policy.
`CONTRIBUTING.md` — Development standards, toolchain, lint, test and deployment conventions.
`.agents/policy/coding.md` — Naming, comments, code quality, normalization and lint rules.
`.agents/context/lang-python.md` — Python-specific standards and typing context.
`.agents/policy/testing.md` — Required test properties and production proof.
`pyproject.toml` — Test collection, lint and type-check scope, dependencies and Python versions.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — Production command construction and service lifecycle, including the values passed to the CLI.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12385` — Resolver move and restore, generated Unbound listener, ACL and PROXYv2 configuration.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12290` — Observer eligibility, with module selection at lines 9873 and 12533.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — Existing implementation reused by the proxy. Start at `init_standard`, `deinit`, `operate`, `inplace_cb_query_response` and `get_details_reply`.
`stubs/python/unboundmodule.py` — Existing definitions and callback signatures to compare with the runtime shim.
`src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc` — Existing DNSBL module settings and data consumed by the Python module.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404` — Chroot file placement and observer installation.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — The production interpreter wrapper and startup environment.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873` — User-visible feature description. Lines 910 and 1032 show config save behavior.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258` — Apply-time redirection and service ensuring at line 3480.
`tests/php/DnsProxyServiceTest.php` — Assertions on rc generation and the production Python invocation.
`tests/php/DnsProxyResolverMoveTest.php` — Supported Resolver states and generated configuration assertions.
`tests/php/DnsProxyModuleGatingTest.php` — Cases for native module, proxy observer and resolver configuration.
`tests/test_dnsbl_chroot_teardown_contract.py:101` — Observer placement and lifecycle assertions.
`tests/smoke/test_smoke_dns_proxy.py` — Appliance-level evidence and its test setup.
`tests/test_pfb_unbound.py` — Existing fixtures and behavioral assertions for the module driven by the shim.
`.github/workflows/test.yml:98` — CI Python matrix and commands that run the tests and enforce approved skips.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` — Module docstring, Frontend, CLI, startup paths and defaults are the main set of checkable statements and production call sites.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` — Unbound module entry points and producer for the upstream report consumed in `_upstream_report`.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` — Compatibility claims and runtime type, callback, installation and cache-call surfaces.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` — Supported wire and textual RR contracts. Compare uses of parse, encode and RR construction across proxy and shim.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` — DNS-over-TLS configuration contract and certificate-loading entry points from `_dot_setup`.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` — Header encoder used by UDP/TCP forwarding. Compare endpoint normalization in `proxy_endpoints`.
`tests/dns_proxy/conftest.py` — Fixture setup and import behavior shared by the new suite.
`tests/dns_proxy/frontend_helpers.py` — Shared frontend setup and test doubles. Read alongside `frontend_constants.py`, `dot_helpers.py` and `hang_guard.py` for fixture consumers and timeout rules.
`tests/dns_proxy/test_frontend_e2e.py` — Assertions describing frontend behaviors and helper-based coverage.
`tests/dns_proxy/test_integration_unbound.py` — Which existing module behavior is exercised through the shim and frontend.
`tests/dns_proxy/test_upstream_observer.py` — Claimed producer and report-consumer behavior in the tests.
`tests/dns_proxy/test_unbound_clause_shape.py` — Generated Unbound configuration clauses and assertions across the Python/PHP boundary.
`tests/dns_proxy/test_unbound_shim.py` — Claims about compatibility, callback exercise and ownership of shim state.
`tests/dns_proxy/test_no_module.py` — Assertions for the setup and forwarding paths without the existing module.
`tests/dns_proxy/test_dot.py` — Certificate, TLS and listener tests. Compare their XML and runtime fixtures to the CLI and service paths.
`tests/dns_proxy/test_safesearch.py` — Expected SafeSearch parity and fixture entry points.
`tests/dns_proxy/test_privilege_drop.py` — Claimed startup and privilege-drop ordering. Pair with `test_listen_errors.py` for startup failure assertions.
`tests/dns_proxy/test_connection_limits.py` — Assertions for resource bounds and test helper defaults.
`tests/dns_proxy/test_dnswire.py` — Claimed RR and message coverage. Pair with `test_proxyv2.py` for header assertions and `test_hostile.py` for input cases.
