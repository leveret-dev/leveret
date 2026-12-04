> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`tests/smoke/test_smoke_dns_proxy.py:511–996` — live pfSense fixture and assertions for service identity, sockets, logs, certificate, reload and rollback.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977–4151` — actual listener selection, daemon arguments, log destination, restart and readiness consumer of Python startup.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194–12385` — saved settings, ACLs, observer selection and resolver reconfiguration behind the simulated deployment.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — real filtering callbacks, initialization side effects and logging against which to compare shim and fixture expectations.
`tests/conftest.py:35–58` — suite-wide autouse fixtures for timing logs and module globals inherited by the proxy tests.
`tests/dns_proxy/conftest.py:20–94` — symlinked shipped modules, feed and config generation, fixture ordering, logger substitution and shutdown.
`tests/dns_proxy/frontend_helpers.py:30–321` — shared query builder, listener setup, fake resolvers, concurrent clients and process launcher.
`tests/dns_proxy/frontend_constants.py` — common expected addresses, filtering configuration and log representation.
`tests/dns_proxy/dot_helpers.py:23–115` — port allocation, openssl certificates, synthetic config.xml and client TLS exchanges.
`tests/dns_proxy/hang_guard.py:18` — autouse watchdog and process signal state across tests.
`tests/dns_proxy/test_integration_unbound.py:71–246` — real resolver configuration, log cursor, Docker lifecycle and authoritative server fixture shared by integration assertions.
`tests/dns_proxy/test_unbound_clause_shape.py:51–128` — clause extraction, container setup and socket inspection.
`tests/php/DnsProxyResolverMoveTest.php` — PHP assertions paired with the Python clause-shape test.
`tests/php/DnsProxyServiceTest.php` — service-generation expectations to compare with the Python process fixture.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — operator toggle and its save/display path.
`tests/smoke/ui/test_functional.py:259` — browser toggle and expected persisted configuration path.
`tests/php/DnsProxySettingsSaveTest.php` — server-side expectations for saving the operator setting.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:672–765` — operator CLI arguments, defaults, startup and diagnostics.
`tests/dns_proxy/test_listen_errors.py` — bind failure diagnostics and listener startup outcomes.
`tests/dns_proxy/test_privilege_drop.py` — privilege transition setup and expected failure behavior.
`tests/dns_proxy/test_no_module.py` — forwarding-only mode and process launch cases.
`tests/dns_proxy/test_connection_limits.py` — resource accounting, simultaneous clients and timeout assertions.
`tests/dns_proxy/test_frontend_e2e.py` — in-process client-visible filtering, forwarding and logging assertions.
`tests/dns_proxy/test_safesearch.py` — CNAME and fallback response expectations.
`tests/dns_proxy/test_hostile.py` — malformed-input fixtures and expected observable outcomes.
`tests/dns_proxy/test_upstream_observer.py` — observer callback stand-ins and event delivery assertions.
`tests/dns_proxy/test_unbound_shim.py` — resolver API stand-ins and filtering-module expectations.
`tests/dns_proxy/test_dot.py` — certificate selection, TLS startup and client response assertions.
`tests/dns_proxy/test_dnswire.py` — wire-format fixtures and parsing or encoding expectations.
`tests/dns_proxy/test_proxyv2.py` — address and transport representations expected on the upstream wire.
`tests/test_pfb_unbound.py` — existing behavioral expectations for the filtering module reused by the proxy.
`.github/workflows/test.yml:98–182` — Python matrix, canonical pytest invocation, skip enforcement and repeated coverage run.
`pyproject.toml:102` — pytest discovery configuration for the shared suite.
`.agents/policy/testing.md` — project testing requirements.
