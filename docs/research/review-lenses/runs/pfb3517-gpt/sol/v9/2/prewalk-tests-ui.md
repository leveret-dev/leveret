> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`tests/dns_proxy/conftest.py:21` — Module staging, variant fixture ordering, working directory, stderr, logging stand-in and shutdown.
`tests/dns_proxy/frontend_helpers.py` — Query builder, simulated upstream and authoritative server, transport helpers, process readiness and teardown.
`tests/dns_proxy/frontend_constants.py` — Shared addresses, timeout budgets, DNSBL feed and INI values, and log capture.
`tests/dns_proxy/hang_guard.py:19` — Autouse alarm fixture and process signal/timer state.
`tests/dns_proxy/test_integration_unbound.py:71` — Real resolver fixture and config, Docker image/host networking, port acquisition, log-tail synchronization and cache/logging assertions.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — Compare test fixture and shim semantics with `init_standard`, `deinit`, `operate`, `classify_upstream_block`, SafeSearch and group-policy bypass.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297` — Match Frontend decisions and cleanup, timeout and forwarding paths to assertions.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — Follow operator CLI/defaults through DoT setup, serve, exit statuses and main.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — Follow toggle from config read at 76 through POST filtering at 910, snapshot carry-forward at 1034 and checkbox render at 2873. PHP is integration context.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977` — Compare operator service arguments and listener inputs to `parse_args` and process fixtures.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194` — Read saved-state predicate, notices, resolver move/restore, ACL and observer mode selection against actual resolver fixtures.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480` — Apply-time service start call and preceding state transitions.
`src/usr/local/pkg/pfblockerng.xml:50` — Service registration and PID-based status as seen by the operator.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc` — Installation and staging assumptions for shipped Python modules and resolver-side files.
`tests/php/DnsProxySettingsSaveTest.php` — Existing save-path checks for toggle and resolver snapshot handling.
`tests/php/DnsProxyResolverMoveTest.php` — PHP assertions for listener/ACL setup and restore, to compare with the Python resolver tests.
`tests/smoke/test_smoke_dns_proxy.py` — Appliance-level setup, queries and state transitions for coverage beyond stand-ins.
`tests/smoke/ui/test_functional.py` — Existing browser coverage for interacting with the DNSBL page and saving settings.
`tests/smoke/ui/test_toggle_registry_default_render.py` — Cross-page toggle defaults and rendering coverage.
`tests/dns_proxy/test_frontend_e2e.py` — Boot, stderr and shutdown checks plus allowed/blocked queries, forwarded identities and connection reuse.
`tests/dns_proxy/test_listen_errors.py` — Controlled bind failures, stderr output, exit statuses and partial startup behavior.
`tests/dns_proxy/test_connection_limits.py` — Admission and release behavior, including contention and client lifecycle.
`tests/dns_proxy/test_privilege_drop.py` — Simulated accounts and real process cases, including host UID assumptions and file ownership.
`tests/dns_proxy/test_no_module.py` — Missing-module behavior and distinction from initialization failures.
`tests/dns_proxy/test_safesearch.py` — SafeSearch target rewrites, forwarding/fallback outcomes and fixture prerequisites.
`tests/dns_proxy/test_hostile.py` — Timing and resource-limit assertions, asyncio stand-ins, UDP matching and watchdog self-check.
`tests/dns_proxy/test_dnswire.py` — Parser and serializer behavior, boundary handling, and which expected values come from independent bytes.
`tests/dns_proxy/test_proxyv2.py` — PROXYv2 encoded field expectations and transport/address cases.
`tests/dns_proxy/test_unbound_shim.py` — Stand-in API contracts and query/module state behavior.
`tests/dns_proxy/test_dot.py` — XML parsing, certificate lookup and TLS listener assertions for resolver settings supplied by the operator.
`tests/dns_proxy/dot_helpers.py` — Free port probing, OpenSSL certificate generation, XML fixtures and TLS exchange cleanup.
`tests/dns_proxy/test_unbound_clause_shape.py` — PHP text extraction, container fixture, socket observation and listener matrix.
`tests/dns_proxy/test_upstream_observer.py` — Callback stand-in, datagram limits, socket lifetime and log assertions.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — Compare callback registration, report production and cleanup with the fake and real resolver fixtures.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` — Compare config XML, refids and certificate chain inputs with DoT fixture shape.
`tests/test_upstream_block.py` — Existing native-module controls for classification and logging tests.
`tests/conftest.py:35` — Parent autouse fixtures affecting Python module state, imports and isolation.
`pyproject.toml:100` — Default collection, options and markers for unit versus appliance tests.
`.github/workflows/test.yml:98` — Python versions, CI environment and canonical test invocation.
`.agents/policy/testing.md:52` — Test environment requirements and skip policy. Check privilege skips in `tests/skip-allowlist.txt:79`.
