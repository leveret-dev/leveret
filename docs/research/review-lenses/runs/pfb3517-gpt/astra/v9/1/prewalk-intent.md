> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`AGENTS.md` — Agent rules and pointers to governing policies.
`CONTRIBUTING.md` — Contributor requirements and supported test workflow.
`.agents/context/lang-python.md` — Python-specific conventions and runtime assumptions.
`.agents/policy/coding.md` — Repository coding policy.
`.agents/policy/testing.md` — Test expectations and gate requirements.
`pyproject.toml`, `.flake8`, `.python-version` — Enforced Python settings, discovery, and runtime pin.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — Production rc generator, exact CLI arguments, daemon supervision, and launch identity.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12385` — Generated Resolver options, upstream ports, access rules, and apply/restore states.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12290` — Observer eligibility predicate and forwarding-mode constraint.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:9873` — Existing Python module selection and observer selection.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404` — Shipped Python manifest and observer placement inside the Unbound chroot.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Runtime interpreter and wrapper used by the generated service.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — Actual module initialization and callbacks the shim must expose.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835` — Existing reply callbacks and query-response logging consumer.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — Existing filter control flow, state, and terminal results consumed by the frontend.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873` — User-visible statements about filtering, address forwarding, TLS, defaults, and restored settings.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1407` — Registry defaults and saved configuration marker.
`src/usr/local/pkg/pfblockerng.xml:50` — Service registration and PID consumed by pfSense.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480`, `src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — Apply and upgrade paths that activate the Python service.
`tests/php/DnsProxyServiceTest.php`, `tests/php/DnsProxyResolverMoveTest.php`, `tests/php/DnsProxyModuleGatingTest.php` — Cross-language evidence for launch, generated Resolver options, and module selection.
`tests/smoke/test_smoke_dns_proxy.py` — Appliance-level evidence for listeners, forwarding identity, and DNSBL logging.
`tests/test_pfb_unbound.py` — Existing filter regression coverage and test-side stand-ins for Unbound.
`.github/workflows/test.yml`, `scripts/agent/run-gates.sh` — Python gate and test invocation wiring.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — CLI and service entry points for tracing which settings actually reach production.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297` — Frontend routing, lifetime, transport selection, and consumers of shim results.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346` — Callback dispatch, exports, and installation into the existing filter module.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:110` — Cache stand-ins and compatibility objects to trace against actual consumers.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — Real Unbound entry points and report producer paired with frontend report handling.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62` — XML certificate selection and context setup behind the UI and daemon TLS options.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:264` — Wire parsing, encoding, and textual answer conversion contracts.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — Endpoint header encoder behind the client-address claim.
`tests/dns_proxy/test_frontend_e2e.py`, `tests/dns_proxy/test_no_module.py`, `tests/dns_proxy/test_safesearch.py` — Frontend behavior claims with the module active, absent, or using SafeSearch.
`tests/dns_proxy/test_integration_unbound.py`, `tests/dns_proxy/test_unbound_clause_shape.py` — Real Unbound cases and generated downstream configuration assumptions.
`tests/dns_proxy/test_upstream_observer.py`, `tests/dns_proxy/test_unbound_shim.py` — Report and callback claims, including the compatibility objects each test exercises.
`tests/dns_proxy/test_dot.py`, `tests/dns_proxy/dot_helpers.py` — TLS evidence and certificate fixture assumptions.
`tests/dns_proxy/test_dnswire.py`, `tests/dns_proxy/test_proxyv2.py` — Encoding claims and wire fixtures.
`tests/dns_proxy/test_connection_limits.py`, `tests/dns_proxy/test_listen_errors.py`, `tests/dns_proxy/test_privilege_drop.py`, `tests/dns_proxy/test_hostile.py` — Names and assertions to compare with supported runtime paths.
`tests/dns_proxy/conftest.py`, `tests/dns_proxy/frontend_helpers.py`, `tests/dns_proxy/frontend_constants.py`, `tests/dns_proxy/hang_guard.py` — Shared test helpers, fixed values, selection, and timeout assumptions.
