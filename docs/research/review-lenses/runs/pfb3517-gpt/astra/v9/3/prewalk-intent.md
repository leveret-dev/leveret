> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — Production command, supplied CLI values, supervision and stop path.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194` — Saved settings, runtime predicate, ACL inputs, observer gating and resolver configuration.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977` — Production listen-address construction.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Interpreter wrapper and runtime environment.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — Existing filtering, synthetic answers, callback registration, and original Unbound-facing API consumer.
`src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc` — Module configuration and existing Unbound integration.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — Argument surface and entry-point reachability against the production invocation.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297` — Transport and filtering orchestration, state users and callback dispatch.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:1` — Module-level runtime and behavior claims.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346` — Supported callbacks and module installation symbols to compare against existing consumers.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:95` — Registered and emulated API surface, cache functions and reply models.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — Observer callback and producer side of the Unix-socket report.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267` — Consumer side of the observer report and reconstructed state.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62` — XML and certificate inputs, TLS settings and SSL context construction.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — Wire header encoder to compare against resolver configuration and upstream calls.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:264` — Wire parser, encoder and textual RR conversion consumers.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404` — Chroot copy manifest and destination handling.
`src/usr/local/pkg/pfblockerng/pfblockerng.xml` — Package lifecycle wiring.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc` — Production apply and restart callers.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc` — Installation and teardown callers.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — UI promises, persisted fields, defaults and settings save.
`tests/php/DnsProxyModuleGatingTest.php` — Expected module selection and gating combinations.
`tests/php/DnsProxyServiceTest.php` — Service launch argument and configuration expectations.
`tests/php/DnsProxyResolverMoveTest.php` — Resolver config movement and reversal expectations.
`tests/smoke/test_smoke_dns_proxy.py` — Runtime evidence and smoke prerequisites.
`tests/dns_proxy/test_integration_unbound.py` — Real resolver fixture and integration coverage boundaries.
`tests/dns_proxy/test_unbound_clause_shape.py` — Configuration clause contract across PHP and Python.
`tests/dns_proxy/test_no_module.py` — Expectations for operation without the filtering module.
`tests/dns_proxy/test_upstream_observer.py` — Producer and consumer report expectations.
`tests/dns_proxy/test_unbound_shim.py` — API surface exercised through the shim.
`tests/dns_proxy/test_frontend_e2e.py` — Frontend transport and filtering expectations.
`tests/dns_proxy/conftest.py` — Test module import and setup boundaries.
`tests/dns_proxy/frontend_helpers.py` — Fixture paths into the frontend and test-only call patterns.
`tests/dns_proxy/frontend_constants.py` — Shared test settings and production-default assumptions.
`tests/dns_proxy/hang_guard.py` — Deadline helper and use in test setup.
`AGENTS.md` — Project rules and pointers to governing policy.
`CONTRIBUTING.md` — Contributor and verification requirements.
`.agents/context/lang-python.md` — Python-specific rules.
`.agents/policy/coding.md` — Cross-language implementation policy.
`.agents/policy/testing.md` — Test placement and verification policy.
`pyproject.toml` — Enforced Python and pytest configuration.
