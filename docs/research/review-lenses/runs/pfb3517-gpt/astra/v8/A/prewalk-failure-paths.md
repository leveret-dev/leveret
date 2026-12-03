> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:707` (`serve`, `main`) — boot ordering, partial startup cleanup, readiness reporting, signals and process exit.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104` (`ensure_stderr_sink`, `boot`, `shutdown`) — diagnostic fallback, process-global changes, import, module init and deinit.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` (`init_standard`) and `:3948` (`deinit`) — module startup status, resources already started when init fails, and teardown of module-owned state.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:428` (`install`, `uninstall`) — restoration of process-global state on import failure and shutdown.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` (`pfb_dns_proxy_service` through `pfb_dns_proxy_deinstall`) — daemon restart policy, PID files, stderr destination, readiness waits and stop path.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12226` (`pfb_dns_proxy_running`) and `:13078` (`pfb_unbound_py_host_running`, `pfb_unbound_py_module_wired`) — interpretation of process liveness by status and publication callers.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12353` (`pfb_dns_proxy_resolver`, `pfb_dns_proxy_resolver_locked`) — resolver configuration changes, saved state, restore and daemon restart boundary.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12520` (`pfb_unbound_python`) and `:13540` (proxy branch of `pfb_reload_unbound`) — reload convergence and reporting across processes.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:321` (`_operate`, `resolve`, `_chase_cname`, `_send`) — module state conversion, raw relay, malformed upstream replies, CNAME fallback and client-visible errors.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7286` (`_safesearch_baked_fallback`, `safesearch_cname_redirect`, `operate`) — module return value and state conventions, cache status, synthesized response and failed chase handling.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:599` (`_ReplyCatcher`, `_forward_udp`, `_TcpUpstream`) — socket creation, send and receive errors, stale upstream connection retries, deadlines and cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:460` (`spawn`, `_task_done`, `serve_listeners`, `stop`, `_tcp_client`, `_UdpServer`) — asynchronous startup, task exceptions, cancellation, connection bookkeeping and writer/transport cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:138` (`lookup_user`, `drop_privileges`, `bind`, `bind_all`) — partially completed privilege changes and address-specific failures during bind.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267` (`_upstream_report`) and `:420` (`relay_upstream_response`, `serve_observer`) — malformed report handling and stale Unix socket replacement or cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` (`init_standard`, `deinit`, `operate`, `relay_upstream_response`) — observer registration, failures constructing reports and delivery when the receiver is unavailable.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2546` (`classify_upstream_block`) and `:3291` (`_log_upstream_block`) — how observed reply facts become user-facing diagnostics and counters.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:95` (`_registrar`, cache stubs) and `:346` (callback dispatch) — registration results, emulated cache outcomes and handling callback exceptions.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:230` (`DnsMsg`, `DNSMessage`) — absent upstream question and invalid synthetic record outcomes at the module boundary.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39` (`_decode`, `_ca_chain`, `read_settings`, `server_context`) and `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:696` (`_dot_setup`) — malformed configuration, certificate/key failures, temporary files and plain DNS fallback.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198` (`_read_labels`, `_expand_rdata`, `parse`, `encode`, `rr_from_text`) — malformed packet or record outcomes and exceptions exposed to callers.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` (`header`) and `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:170` (`proxy_endpoints`), `:575` (`_UdpServer._handle`) — address normalization and framing failure before forwarding.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — appliance interpreter selection, missing executable diagnostics and exit behavior.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404` — Python file staging into the Unbound chroot, including the observer.
`src/usr/local/pkg/pfblockerng.xml:50` — appliance service-status command and the PID it trusts.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258` and `:3480` — redirect selection and proxy startup relative to apply.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — installation path handling an existing proxy configuration.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:851` and `:1032` — settings save, config locking and snapshot preservation on subsequent transitions.
`tests/dns_proxy/test_listen_errors.py` and `test_privilege_drop.py` — partial and total startup failures, degraded DoT and privilege drop exit behavior.
`tests/dns_proxy/test_dot.py` — certificate/configuration failure, no passphrase prompt and continued plain DNS coverage.
`tests/dns_proxy/test_hostile.py` and `test_connection_limits.py` — malformed input outcomes, resource exhaustion, stalled I/O, retries and admission limits.
`tests/dns_proxy/test_frontend_e2e.py`, `test_no_module.py` and `test_safesearch.py` — client-visible errors and fallbacks in normal, pass-through and CNAME paths.
`tests/dns_proxy/test_dnswire.py`, `test_proxyv2.py` and `test_unbound_shim.py` — decoding failures, invalid endpoints and shim failure contracts.
`tests/dns_proxy/test_upstream_observer.py` and `test_unbound_clause_shape.py` — unavailable socket, rejected reports, path cleanup and resolver wiring.
`tests/dns_proxy/conftest.py`, `frontend_helpers.py` and `hang_guard.py` — fixture boot scope, readiness and failure cleanup in asynchronous tests.
`tests/dns_proxy/test_integration_unbound.py` and `tests/smoke/test_smoke_dns_proxy.py` — real resolver interoperability and appliance service lifecycle evidence.
`tests/php/DnsProxyApplyStartTest.php`, `DnsProxyResolverMoveTest.php`, `DnsProxyLifecycleTest.php` and `DnsProxyReloadRestartTest.php` — expected service and resolver transitions when apply or restart fails.
`AGENTS.md:58`, `.agents/context/lang-python.md` and `.agents/policy/testing.md:42` — appliance interpreter constraint and synchronization/diagnostics requirements for failure tests.
