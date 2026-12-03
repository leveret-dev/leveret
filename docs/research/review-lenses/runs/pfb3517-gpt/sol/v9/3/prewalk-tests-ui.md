> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`tests/dns_proxy/conftest.py:21` — Shared module fixture, boot and teardown, generated policy data and certificates.
`tests/dns_proxy/frontend_helpers.py:45` — Listener variants used by tests, fake upstream semantics, client exchanges and real process launcher.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — Real filtering module initialization, callback registration, and lifecycle the shim and fixtures rely on.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — Real query event dispatch for comparing with shim state and filtering tests.
`tests/dns_proxy/test_integration_unbound.py` — Real upstream fixture, transport and client attribution, recursive filtering and observer logging.
`tests/smoke/test_smoke_dns_proxy.py:511` — Appliance fixture and restoration, live configuration, service, transport, logging and toggle lifecycle.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — Generated rc script, interpreter invocation, flags, account, service stop and log contracts.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:76` — Toggle read, POST filtering and lock, snapshot preservation, checkbox and help at line 2873.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12353` — Apply and restore side of the stored toggle, refusal notices and Resolver move.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480` — Apply path that ensures the proxy service is running.
`tests/smoke/ui/test_functional.py:261` — Browser field selector and config path for the toggle round trip.
`tests/smoke/ui/test_render_smoke.py:1994` — Checkbox position and help text assertions.
`tests/smoke/ui/test_toggle_registry_default_render.py:328` — Default-state rendering check for the stored toggle.
`tests/php/DnsProxySettingsSaveTest.php` — Settings-page save and preservation of Resolver bookkeeping.
`tests/php/DnsProxyServiceTest.php` — Service script assertions to compare with the Python CLI contract.
`tests/php/DnsProxyResolverMoveTest.php` — Resolver move and restore assertions to compare with real-Unbound fixtures.
`src/usr/local/pkg/pfblockerng.xml:50` — Appliance service registration and displayed status command.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — Operator-facing arguments, defaults, startup sequencing and error exits.
`tests/dns_proxy/test_frontend_e2e.py` — Frontend outcomes, filtering callback assertions, CLI defaults, connection reuse and teardown.
`tests/dns_proxy/test_no_module.py` — Startup and forwarding coverage with the filtering module absent.
`tests/dns_proxy/test_listen_errors.py` — Partial and failed listener startup, diagnostics and resource cleanup.
`tests/dns_proxy/test_privilege_drop.py` — Account transition and process-level ownership assertions, including root-only cases.
`tests/dns_proxy/test_connection_limits.py` — TCP and TLS admission, timeout and recovered capacity assertions.
`tests/dns_proxy/test_hostile.py` — Invalid input, upstream timeout, connection failures and overload assertions.
`tests/dns_proxy/hang_guard.py:19` — Signal watchdog and restoration of process-wide state.
`tests/dns_proxy/dot_helpers.py:23` — Temporary ports, OpenSSL dependency, certificate XML and encrypted client helpers.
`tests/dns_proxy/test_dot.py` — XML settings and certificate fixtures, TLS checks and process behavior.
`tests/dns_proxy/test_unbound_clause_shape.py` — Generated configuration clause comparison and real port-binding checks.
`tests/dns_proxy/test_unbound_shim.py` — Module stand-in types and callback behavior asserted in isolation.
`tests/test_pfb_unbound.py` — Existing filtering-module and Unbound API fixture conventions.
`stubs/python/unboundmodule.py` — Existing Unbound API stubs to compare against the new shim and test doubles.
`tests/dns_proxy/test_safesearch.py` — Query rewrite and fallback behavior with shared policy fixtures.
`tests/dns_proxy/test_upstream_observer.py` — Observer event and relay behavior using Python doubles.
`tests/dns_proxy/test_dnswire.py` — Wire codec cases and packet construction.
`tests/dns_proxy/test_proxyv2.py` — Header tuple, transport and encoding assertions.
`tests/dns_proxy/frontend_constants.py` — Shared expected records, addresses and protocol values used by fixture setup and assertions.
`pyproject.toml:100` — Test discovery, default smoke exclusion and marker registration.
`.github/workflows/test.yml:98` — Supported Python matrix, CI setup and skip enforcement.
`tests/skip-allowlist.txt:80` — Expected skips for process ownership coverage in unprivileged runs.
`.agents/policy/testing.md:51` — Test invocation, supported environments and skip rules.
