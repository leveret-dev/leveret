> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`tests/dns_proxy/conftest.py` (module_dir, booted, certificate) — Module setup, import and fixture lifetime, temporary configuration and certificate generation.
`tests/dns_proxy/frontend_helpers.py` (FakeUnbound, FakeAuthoritative, FakeProxyUpstream, running_proxy) — Reply stand-ins, socket binding, event loop and cleanup shared across tests.
`tests/dns_proxy/test_frontend_e2e.py` — Filtering, forwarding and callback verdicts, UDP/TCP entry points, CLI defaults and shutdown.
`tests/dns_proxy/test_integration_unbound.py` — Real resolver setup, prerequisites, fixture teardown and comparison with the in-process stand-ins.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (Frontend, _UdpServer, _ObserverServer, _TcpUpstream, parse_args, serve, main) — Production decisions, entry points and failures to map against assertions.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` (operate, safesearch_cname_redirect) — Real module state transitions, synthesized records and resolver interactions to compare with fixtures.
`tests/dns_proxy/test_connection_limits.py` — TCP and DoT slot accounting, deadlines, overload logs and timing-dependent setup.
`tests/dns_proxy/test_dot.py` — Certificate selection and TLS transport assertions.
`tests/dns_proxy/dot_helpers.py` (free_port, make_certificate, config_xml) — Port allocation, OpenSSL and synthetic pfSense settings.
`tests/dns_proxy/hang_guard.py` — Shared timeout guard and restoration of process state.
`tests/dns_proxy/frontend_constants.py` (LogFeed, Booted) — Shared log capture, boot state and expected values.
`tests/dns_proxy/test_upstream_observer.py` — Observer report delivery, resolver callback and logging assertions.
`tests/dns_proxy/test_safesearch.py` — SafeSearch fixtures, synthesized answers and CNAME outcomes.
`tests/dns_proxy/test_hostile.py` — Input-handling cases and continued service assertions.
`tests/dns_proxy/test_no_module.py` — Fallback mode and upstream behavior with filtering absent.
`tests/dns_proxy/test_listen_errors.py` — Bind failure stimulus, error visibility and cleanup.
`tests/dns_proxy/test_privilege_drop.py` — Account and syscall stand-ins, startup ordering and failures.
`tests/dns_proxy/test_unbound_clause_shape.py` — PHP-generated clause comparison and real socket inspection with a container.
`tests/dns_proxy/test_dnswire.py` — Independent wire fixtures, round trips and malformed-message assertions.
`tests/dns_proxy/test_proxyv2.py` — Expected header bytes and address-family cases.
`tests/dns_proxy/test_unbound_shim.py` — Compatibility surface consumed by the filter module.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (parse, encode, rr_from_text) — Wire and textual conversion paths behind codec and frontend assertions.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` — Configuration lookup and TLS context decisions behind the DoT fixtures.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` — Header encoder used by forwarding tests and end-to-end resolver tests.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` — Python module boundary exercised by unit tests and actual filter fixtures.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` — Resolver-side callback and report producer to compare with frontend inputs.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` (76, 851–1034, 2873–2884) — DNS Proxy toggle load, POST and snapshot preservation, display and operator help.
`src/usr/local/pkg/pfblockerng.xml` — Package schema and service wiring behind the operator surface.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` (pfb_dns_proxy_listen, pfb_dns_proxy_service, pfb_dns_proxy_resolver_locked) — Saved resolver settings, service command arguments and activation outcomes behind the toggle.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc` (3258, 3480) — Apply-side redirect and service startup consumers.
`tests/php/DnsProxySettingsSaveTest.php` — Settings POST persistence and resolver-state preservation checks.
`tests/php/DnsProxyServiceTest.php` — Service argument and launch contract to compare with Python CLI tests.
`tests/php/DnsProxyResolverMoveTest.php` — Resolver configuration transitions and expected Unbound clauses.
`tests/smoke/test_smoke_dns_proxy.py` — Live-system checks and prerequisites outside the Python unit fixtures.
`tests/smoke/ui/test_functional.py` — Browser interactions to compare with the DNSBL form and server-side save path.
`tests/conftest.py` — Repository-wide fixture and collection behavior inherited by proxy tests.
`pyproject.toml` — Python test discovery and options.
`.github/workflows/test.yml` (98–182) — CI test matrix, environment and skip enforcement.
`tests/skip-allowlist.txt` — Registered prerequisites and platform-specific skips.
`.agents/policy/testing.md` — Project expectations for test environments and skips.
