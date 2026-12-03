> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297` — Frontend decisions, transport dispatch, upstream and local effects.
`tests/dns_proxy/test_frontend_e2e.py` — Client-visible responses and upstream-observed traffic across transports.
`tests/dns_proxy/test_integration_unbound.py` — Real Unbound and filtering-module behavior.
`tests/smoke/test_smoke_dns_proxy.py` — Deployment-side assertions that may pin Python behavior.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — Real module state transitions to compare with proxy tests.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3863` — Reply and response callback effects to trace to observable assertions.
`tests/dns_proxy/frontend_helpers.py` — Upstream peers and helpers behind end-to-end assertions.
`tests/dns_proxy/conftest.py` — Shared fixture setup and module discovery.
`tests/dns_proxy/frontend_constants.py` — Expectations shared across frontend scenarios.
`tests/dns_proxy/test_hostile.py` — Failure behavior and whether later valid queries still succeed.
`tests/dns_proxy/test_no_module.py` — Forwarding assertions when filtering is absent.
`tests/dns_proxy/test_safesearch.py` — Filtering policy outcomes visible to clients.
`tests/dns_proxy/test_connection_limits.py` — Admission, limits, and cleanup effects.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557` — UDP handlers, observer receive path, and upstream transport mechanics.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — CLI defaults, TLS setup, startup and shutdown order.
`tests/dns_proxy/test_listen_errors.py` — Listener failure paths and observables.
`tests/dns_proxy/test_privilege_drop.py` — Account lookup, credential changes, and startup sequencing assertions.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:192` — RR layout and data conversions consumed by the real module.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346` — Callback dispatch, installation, and restoration.
`tests/dns_proxy/test_unbound_shim.py` — Compatibility surface assertions for module state, records, and callbacks.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — Unbound event handling and observer relay effects.
`tests/dns_proxy/test_upstream_observer.py` — Observer report construction and effects at the receiving end.
`tests/dns_proxy/test_unbound_clause_shape.py` — Production resolver configuration expectations used by Python tests.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — Production proxy invocation and inputs to compare with fixture launches.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12290` — Observer activation and resolver configuration feeding the Python path.
`tests/php/DnsProxyServiceTest.php` — Assertions for the production launch contract.
`tests/php/DnsProxyResolverMoveTest.php` — Assertions for the upstream listener configuration.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62` — Configuration mapping, certificate loading, and TLS context construction.
`tests/dns_proxy/test_dot.py` — TLS configuration, handshake, and DNS behavior assertions.
`tests/dns_proxy/dot_helpers.py` — Certificate and XML inputs that determine which TLS branches tests can reach.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198` — Wire parsing, compression, and serialization decisions.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:340` — Text record conversions used by the shim.
`tests/dns_proxy/test_dnswire.py` — Wire-format assertions and malformed-input cases.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — Endpoint packing and transport codes sent upstream.
`tests/dns_proxy/test_proxyv2.py` — Header bytes and supported address family assertions.
`tests/dns_proxy/hang_guard.py` — Disentangle deadline failures from intended scenario assertions.
`tests/skip-allowlist.txt` — Environmental cases that can pass a gate with skipped tests.
`.github/workflows/test.yml` — CI test selection and dependency setup.
`.agents/policy/testing.md` — Repository test and coverage expectations.
