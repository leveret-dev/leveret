> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — Production daemon command and the arguments passed to the Python entry point.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — CLI options, defaults, startup and shutdown. Trace consumers of the optional arguments to `serve`.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194` — Saved runtime settings, observer predicate and resolver move. Compare the Python startup choices to the settings that can reach them.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — Real module initialization and callback registrations. Inventory the shim exports and callback state needed here.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — Real module event dispatch. Trace the qstate fields and return values that are actually used.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835` — Existing reply callbacks and upstream response callback. Compare with frontend dispatch and observer relay.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` — Exported constants, simulated Unbound objects, no-op APIs, callback registrars and installation lifecycle.
`stubs/python/unboundmodule.py` — Existing Unbound Python interface stub. Compare overlapping symbols and their purposes with the runtime shim.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — Unbound observer entry points and report writer. Pair with the consumer and the PHP enablement predicate.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245` — Reply synthesis and upstream report decoding. Pair report fields with the writer and callback consumers.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297` — Frontend state, injected inputs, event dispatch, listeners and transport paths. Trace production and test callers.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` — DNS data model, parser, encoder and presentation helpers. Trace production uses of each operation and compare with the available DNS tooling.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62` — XML settings and TLS context. Compare what Python reads with the existing resolver settings and which data reaches startup.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — Header encoder. Check its callers in the UDP and TCP paths and the receiving configuration.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404` — Shipped chroot file list and proxy subdirectory fallback. Identify the files available to the observer and module in production.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873` — User-facing opt-in. Pair with the save path around line 910 and resolver state handling.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258` — SafeSearch apply path checks saved proxy state. Compare with the Python redirect path and the service startup call at line 3480.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — Package lifecycle callers for proxy creation, restart and stop.
`src/usr/local/pkg/pfblockerng.xml:50` — Service registration and status command. Compare with the generated service script.
`tests/php/DnsProxyServiceTest.php` — Contract for the production launcher. Cross-check supported CLI options against the command it exercises.
`tests/php/DnsProxyModuleGatingTest.php` — Module and observer gating at the PHP boundary.
`tests/php/DnsProxyResolverMoveTest.php` — Production resolver clause used to compare against Python integration test configuration.
`tests/smoke/test_smoke_dns_proxy.py` — Appliance-level proxy exercise. Compare runtime coverage with subprocess and Docker fixtures.
`tests/dns_proxy/conftest.py` — Module boot, per-mode setup, certificate fixture and autouse watchdog registration.
`tests/conftest.py` — Existing fixtures for loading the filtering module. Compare the existing test setup with the proxy fixture.
`tests/dns_proxy/frontend_helpers.py` — Listener wrappers, fake upstream implementations, transport helpers and subprocess wrapper. Trace which tests use each and compare their setup.
`tests/dns_proxy/frontend_constants.py` — Shared settings, log capture helpers and booted-module data. Trace consumers of each fixture item.
`tests/dns_proxy/dot_helpers.py` — TLS exchange, certificate generation and XML builders. Compare callers and any other test setup that performs these jobs.
`tests/dns_proxy/hang_guard.py` — Watchdog fixture. Compare with timeout machinery in the local test helpers.
`tests/dns_proxy/test_integration_unbound.py:71` — Docker Unbound configuration, boot fixtures and production-like observer coverage. Compare with the clause-shape suite and fake upstream helpers.
`tests/dns_proxy/test_unbound_clause_shape.py:51` — Resolver clause extraction, Docker fixture and listener checks. Compare with integration fixtures and PHP clause tests.
`tests/dns_proxy/test_no_module.py:249` — Direct service harness and CLI subprocess usage. Trace production-code seams and option usage.
`tests/dns_proxy/test_listen_errors.py` — Consumers of listener seams and startup callbacks.
`tests/dns_proxy/test_privilege_drop.py` — Consumers of privilege helpers and startup seams.
`tests/dns_proxy/test_frontend_e2e.py` — End-to-end callers of frontend state and transport wrappers. Compare scenario overlap with real-Unbound tests.
`tests/dns_proxy/test_safesearch.py` — Proxy-side SafeSearch fixtures and cases. Compare with `tests/php/SafeSearchCnameTest.php` and the real-Unbound tests.
`tests/dns_proxy/test_unbound_shim.py` — Direct consumers of shim APIs. Compare with callback and object use in the real filtering module.
`tests/dns_proxy/test_dnswire.py` — Direct consumers of codec helpers. Compare with uses in frontend and shim.
`pyproject.toml:4` — Appliance Python version and dependency groups. Compare existing test DNS tooling with runtime requirements.
`.agents/policy/coding.md` — Repository conventions for reuse and Python code. See also `.agents/context/lang-python.md` and `.agents/policy/testing.md`.
