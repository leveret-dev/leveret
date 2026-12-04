> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`tests/dns_proxy/conftest.py:21-100` — module installation, shared teardown, feature configuration and certificate fixtures.
`tests/dns_proxy/frontend_helpers.py` — loopback binds, upstream stand-ins, query/reply construction and proxy lifetime.
`tests/dns_proxy/frontend_constants.py` — shared endpoint and timing assumptions in frontend tests.
`tests/dns_proxy/hang_guard.py:19` — timeout mechanism and restoration of process state.
`tests/dns_proxy/dot_helpers.py` — OpenSSL invocation, ephemeral port selection and generated pfSense XML.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297` — frontend decision paths to match against observable assertions.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — service CLI contract, TLS setup, startup errors, signals and process lifetime.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — real hooks, persistent state and configuration read by the fixture-loaded filter.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346` — callback dispatch and global installation teardown exercised by shared fixtures.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — real module registration and forwarding response reports.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62` — certificate lookup and conversion behind service TLS.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198` — wire decoding and RR representation shared by the runtime and tests.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — serialized endpoints to compare with the fake upstream's decoding.
`tests/dns_proxy/test_frontend_e2e.py` — client-visible routing and replies through live frontend sockets.
`tests/dns_proxy/test_integration_unbound.py` — assertions against the actual resolver rather than a frontend stand-in.
`tests/dns_proxy/test_upstream_observer.py` — callback reports and frontend consumption.
`tests/dns_proxy/test_dot.py` — TLS listener, certificate fixtures and configuration failures.
`tests/dns_proxy/test_privilege_drop.py` — real child process, platform accounts and file ownership.
`tests/dns_proxy/test_connection_limits.py` — connection caps and event-loop timing.
`tests/dns_proxy/test_listen_errors.py` — listener failure setup and startup error assertions.
`tests/dns_proxy/test_no_module.py` — behavior without the filtering module.
`tests/dns_proxy/test_hostile.py` — malformed input and subsequent service behavior.
`tests/dns_proxy/test_dnswire.py` — parser, encoder and textual record assertions.
`tests/dns_proxy/test_proxyv2.py` — address family and endpoint encoding assertions.
`tests/dns_proxy/test_unbound_shim.py` — emulated API and cleanup assertions.
`tests/dns_proxy/test_unbound_clause_shape.py` — checks at the resolver configuration boundary.
`tests/dns_proxy/test_safesearch.py` — filtering effects observed through the shim.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — generated rc script, saved settings to CLI mapping and log destination.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12353` — resolver move and restore, persisted snapshot and refusal paths.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:9873` — selecting the resolver's Python callback module.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:414` — staging the Python observer in the resolver chroot.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — production Python launcher used by the generated service.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` (76, 851–1034, 2873) — config read, POST save and checkbox rendering on the PHP side of the Python service.
`tests/php/DnsProxySettingsSaveTest.php` — DNSBL page save and stored proxy configuration.
`tests/php/DnsProxyServiceTest.php` — assertions on generated service arguments.
`tests/smoke/test_smoke_dns_proxy.py` — installed-service smoke coverage.
`tests/smoke/ui/test_functional.py` — browser-level interactions with proxy settings.
`tests/skip-allowlist.txt:80-81` — root-dependent test skips.
`.github/workflows/test.yml` — CI test execution environment.
`.agents/policy/testing.md` — project test scope and execution rules.
