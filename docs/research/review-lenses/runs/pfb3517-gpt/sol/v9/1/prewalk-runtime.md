> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py (operate, SafeSearch helpers, lines 7193 onward)` — Filtering events, continuation state and synthetic replies.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py (init_standard at 1526, deinit at 3948)` — Module lifecycle, callback registration and worker cleanup.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py (get_q_name_qstate at 2662 through get_rep_ttl)` — Expected query, client and reply representations.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py (get_details_reply at 3480, callbacks at 3835–3947)` — Reply logging, EDE, observation and counters.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py (rebuild_and_swap at 6186, pfb_reload_watcher at 919)` — Filter snapshot publication and reload signaling.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_service at 4027)` — Production argv, addresses, ports, daemon and signal lifecycle.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_resolver_locked at 12385)` — Upstream interfaces, ACLs, ports and saved Resolver state.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_observer_wanted at 12290, module selection at 9873)` — Conditions for enabling the observer in Unbound.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_ensure_running at 4131, restart call at 13540)` — Refresh, restart and liveness expectations.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh (lines 414–417)` — Observer files copied into the Unbound chroot.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Interpreter selection and invocation wrapper.
`src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc` — Unbound module setup on the native path.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (lines 3258, 3480)` — Apply-time proxy state and reconciliation.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (line 780)` — Install-time service reconciliation.
`src/usr/local/pkg/pfblockerng.xml (line 50)` — Service registration and PID-based status.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (lines 851, 910, 1032)` — Settings and saved Resolver state writers.
`tests/test_pfb_unbound.py` — Existing native-module behavior and test doubles.
`tests/smoke/test_smoke_dns_proxy.py` — Appliance-facing service expectations.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` — Request dispatch, relay, timeouts, admission and shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` — Packet boundaries, names, RDATA and synthetic record encoding.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` — Module data shapes, callback bridging and import lifecycle.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` — Native hook and observer datagram producer.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` — Resolver configuration and TLS certificate loading.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` — Address-family and transport encoding.
`tests/dns_proxy/conftest.py` — Test import and state setup.
`tests/dns_proxy/frontend_helpers.py` — Frontend peer and exchange setup.
`tests/dns_proxy/test_frontend_e2e.py` — Mixed transport and filtering coverage.
`tests/dns_proxy/test_integration_unbound.py` — Backend behavior with real Unbound.
`tests/dns_proxy/test_unbound_clause_shape.py` — Generated Unbound configuration expectations.
`tests/dns_proxy/test_upstream_observer.py` — Observer/consumer contract and error paths.
`tests/dns_proxy/test_safesearch.py` — Continuation and synthetic-answer expectations.
`tests/dns_proxy/test_unbound_shim.py` — Module-facing representations, callbacks and loader coverage.
`tests/dns_proxy/test_dnswire.py` — Wire-format boundaries and round trips.
`tests/dns_proxy/test_dot.py` — Configuration loading and TLS transport.
`tests/dns_proxy/test_no_module.py` — Module startup and absent-module paths.
`tests/dns_proxy/test_listen_errors.py` — Bind and startup failures.
`tests/dns_proxy/test_privilege_drop.py` — Identity change and failure handling.
`tests/dns_proxy/test_connection_limits.py` — Transport admission, timeout and cleanup.
`tests/dns_proxy/test_proxyv2.py` — Upstream metadata encoding.
`tests/dns_proxy/test_hostile.py` — Malformed-input behavior.
`.agents/context/lang-python.md` — Project Python conventions and runtime constraints.
