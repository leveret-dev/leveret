> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:1–53` — Entry-point docstring with CLI defaults, platform and dependency limits, and checkable behavior across listener, TLS, privilege and operating modes.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670–765` — Argument parsing, TLS setup, and startup/shutdown ordering behind the CLI claims.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:327–419` — Request validation, filtering, forwarding, CNAME follow-up, and selection of the final response.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977–4090` — Production listener address selection and daemon arguments, including module directory, runtime user and DoT switches.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12290–12570` — Resolver configuration producer for the upstream listener, PROXY protocol, observer selection and saved settings.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526–1585` — Shipped module initialization and callback registrations to compare with the proxy boot and shim.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835–3947` — Reply callback variants and upstream response gate behind the logging and counter claims.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — Existing event handler that consumes proxy-built query state.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:1–11,346–463` — Stated callback parity, callback dispatch, exports and installation/restoration of injected names.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:192–291` — RRset conversion, DNS message construction and exposed reply metadata.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:7–22,47–end` — Unbound-side observer contract, hook registration, emitted fields and send handling.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267–296,420–460` — Observer report validation and proxy-side socket creation, dispatch and failure handling.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:142–244` — Account resolution, group/UID changes, endpoint normalization and per-address socket binding.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:470–669` — Listener dispatch, TCP/TLS admission and timeouts, UDP work accounting, and upstream transport behavior.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:1–7,39–end` — XML selection, certificate chain assembly and TLS context construction behind DoT claims.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:1–end` — Stated protocol coverage and emitted family, transport, address and port fields.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:1–6,147–337` — Codec scope claims, name compression handling, RDATA treatment and message parse/encode paths.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Production interpreter wrapper for the runtime version and invocation claims.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404–425` — Chroot file staging for observer and filtering module dependencies.
`src/usr/local/pkg/pfblockerng.xml` — Package integration and service declaration.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258,3480` — Redirect and service activation call sites.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780–784` — Install-time restart or stop path.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:851–910,2873–2880` — Setting persistence and user-visible proxy toggle wording.
`tests/dns_proxy/test_integration_unbound.py` — Tests using Unbound, including setup prerequisites and observable filtering/forwarding assertions.
`tests/dns_proxy/test_unbound_clause_shape.py` — Checks of generated resolver clause shape and associated assumptions.
`tests/dns_proxy/test_frontend_e2e.py` and `tests/dns_proxy/frontend_helpers.py` — End-to-end test descriptions, fixtures and the forwarding observations behind them.
`tests/dns_proxy/test_no_module.py` — Evidence for no-module startup and forwarding semantics.
`tests/dns_proxy/test_dot.py` and `tests/dns_proxy/dot_helpers.py` — Enabled/disabled and certificate/TLS cases exercised by the tests.
`tests/dns_proxy/test_connection_limits.py` and `tests/dns_proxy/frontend_constants.py` — Limit, timeout and admission test cases and their expected constants.
`tests/dns_proxy/test_listen_errors.py` — Per-address listener startup and failure cases exercised by the tests.
`tests/dns_proxy/test_privilege_drop.py` — Privilege transition assertions and host prerequisites.
`tests/dns_proxy/test_upstream_observer.py` — Report generation and reception evidence, including callback and counter assertions.
`tests/dns_proxy/test_unbound_shim.py` and `tests/dns_proxy/test_safesearch.py` — Shim compatibility and filtering-state claims exercised against test inputs.
`tests/dns_proxy/test_dnswire.py`, `tests/dns_proxy/test_proxyv2.py` and `tests/dns_proxy/test_hostile.py` — Codec and transport case inventory behind test names, including malformed-input handling.
`tests/dns_proxy/conftest.py` and `tests/dns_proxy/hang_guard.py` — Fixture substitutions, skip conditions and timeout enforcement that bound what the tests demonstrate.
`tests/php/DnsProxyModuleGatingTest.php`, `tests/php/DnsProxyResolverMoveTest.php` and `tests/php/DnsProxyRuntimePredicateTest.php` — Evidence for caller-side modes, Resolver configuration changes and runtime state selection.
`tests/smoke/test_smoke_dns_proxy.py` — Deployment smoke assertions and prerequisites to distinguish live checks from Python-only tests.
`pyproject.toml`, `.github/workflows/test.yml` and `tests/skip-allowlist.txt` — Python dependencies, CI test invocation and accepted skipped checks.
`AGENTS.md`, `CONTRIBUTING.md`, `.agents/context/lang-python.md` and `.agents/policy/testing.md` — Repository runtime and verification rules to use when interpreting test claims.
