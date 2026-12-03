> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`tests/dns_proxy/conftest.py` — module tree, fixture ordering, boot and shutdown of the shipped filter.
`tests/conftest.py` — suite-wide fixtures and collection environment inherited by the proxy tests.
`tests/dns_proxy/frontend_helpers.py` — fake resolvers, packet builder, strict binder and running_proxy fixture shared across transport tests.
`tests/dns_proxy/frontend_constants.py` — fixture configuration, filesystem paths and log expectations.
`tests/dns_proxy/test_integration_unbound.py` — _run_unbound, _free_port, LogTail and slow_authoritative own external processes, ports, log observations and timing.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — real filter lifecycle, logging and callbacks against which to compare the shim and fixtures.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` — pfb_dns_proxy_service, pfb_dns_proxy_listen and pfb_dns_proxy_resolver_locked supply production arguments, addresses and resolver configuration.
`tests/smoke/test_smoke_dns_proxy.py` — appliance-level coverage to compare with proxy-only and Docker tests.
`tests/dns_proxy/hang_guard.py` — autouse timeout mechanism and signal cleanup.
`tests/dns_proxy/dot_helpers.py` — certificate generation, XML fixtures and port allocation.
`tests/dns_proxy/test_frontend_e2e.py` — compare direct _resolve calls with listener tests and CLI default assertions.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` — CLI, startup outcomes, listeners, transports and shutdown observed by operators and tests.
`tests/dns_proxy/test_listen_errors.py` — bind failure handling and diagnostics.
`tests/dns_proxy/test_connection_limits.py` — concurrent client setup, limits and release.
`tests/dns_proxy/test_privilege_drop.py` — process identity and startup ordering.
`tests/dns_proxy/test_no_module.py` — fixture and forwarding expectations for deployments without the filter.
`tests/dns_proxy/test_dot.py` — TLS listener, certificate choices and handshake outcomes.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` — production consumer of the certificate XML assembled by dot_helpers.
`tests/dns_proxy/test_unbound_clause_shape.py` — resolver configuration assumptions to compare with the production PHP writer.
`tests/dns_proxy/test_unbound_shim.py` — callback emulation and fake module state.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` — module interface emulated outside Unbound.
`tests/dns_proxy/test_upstream_observer.py` — callback inputs and observer attribution.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` — Unbound-side observer lifecycle and event handling.
`tests/dns_proxy/test_safesearch.py` — redirect, follow-up lookup and fallback fixtures.
`tests/dns_proxy/test_dnswire.py` — codec expectations and packet construction.
`tests/dns_proxy/test_hostile.py` — malformed traffic and failure-path expectations.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` — codec shared by proxy and test helpers.
`tests/dns_proxy/test_proxyv2.py` — expectations for client address metadata.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` — production header construction to compare with fake upstream parsing.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — operator settings and save path feeding proxy startup.
`tests/php/DnsProxySettingsSaveTest.php` — companion coverage for saved operator inputs.
`tests/php/DnsProxyServiceTest.php` — companion coverage for service invocation.
`.github/workflows/test.yml:98` — Python version matrix, test environment, skip enforcement and separate informational coverage run.
`tests/skip-allowlist.txt` — permitted skips for environment-dependent tests.
`pyproject.toml` — pytest configuration and test dependencies.
`.agents/policy/testing.md` — project test requirements.
`.agents/context/lang-python.md` — project Python conventions.
