> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (Frontend.serve_listeners, stop, _tcp_client, _UdpServer) — listener ownership, pending and active clients, admission, cancellation and overload accounting.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (_ReplyCatcher, _forward_udp, _TcpUpstream) — response identity, socket ownership, waits and retries.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (Frontend.resolve, _chase_cname, _send) — inbound and upstream parse boundaries, module calls around awaits, reply size and fan-out.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (serve_observer, _upstream_report, relay_upstream_response) — local sender trust, socket pathname ownership and report limits.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (bind, bind_all, serve, boot, shutdown) — partial startup, process-wide state, privileged setup and termination.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (_read_labels, _expand_rdata, parse, encode) — compression traversal, record counts, allocations and wire-width limits.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` (init_standard, deinit, relay_upstream_response) — callback concurrency, datagram send policy, payload cap and error logging.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` (read_settings, _ca_chain, server_context) — config parsing and key material permissions and lifetime.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (_registrar, fire_reply_callback, fire_query_response, install, uninstall) — global callback and import state, callback input and cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (_build_rrsets, DnsMsg, DNSMessage, module_qstate) — per-query allocations and data exposed to the filtering module.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` (header) — source address representation, family and port bounds.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` (pfb_dns_proxy_listen, pfb_dns_proxy_service, pfb_dns_proxy_ensure_running) — production listener scope, process identity, arguments, daemon restart and stop.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` (pfb_dns_proxy_acl_networks, pfb_dns_proxy_resolver_locked, pfb_dns_proxy_observer_wanted) — Unbound peer trust and client ACLs, backend configuration and mode transitions.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` (around 9873 and 12533) — selection of the Python script Unbound actually loads.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` (init_standard, deinit, operate) — filtering module lifecycle, request state and worker ownership.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` (get_q_ip, get_q_ip_comm, _gp_bypassed, inplace_cb_query_response) — client identity consumers and observer-side effects.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` (_reload_run_swap, pfb_reload_watcher, pfb_control_watcher, pfb_query_watcher) — concurrent readers and writers of policy and filesystem state.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` (pfb_async_worker, pfb_async, pfb_db_worker, pfb_db_enqueue, pfb_log) — background work, logging and database resource limits.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh` (around 414) — scripts and dependencies copied into the Unbound chroot.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Python selection and invocation environment.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc` (around 3258 and 3480) — apply path interactions with live listeners and service restart.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc` (around 780) — installation-time process start and stop coordination.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` (around 851, 1032 and 2873) — settings input, shared config lock and toggle.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc` (around 1407) — configuration schema for the proxy toggle and saved resolver state.
`src/usr/local/pkg/pfblockerng.xml` (around 50) — service registration and expected PID path.
`tests/dns_proxy/test_connection_limits.py` — shared TCP and DoT admission, handshake and idle deadlines, and slot reuse.
`tests/dns_proxy/test_hostile.py` — parser limits, UDP overload, descriptor exhaustion, stalled clients and upstream retries.
`tests/dns_proxy/test_upstream_observer.py` — local-socket permissions, stale path handling, malformed report and size checks, sender/receiver agreement.
`tests/dns_proxy/test_integration_unbound.py` — actual backend ACLs, client identity, concurrent requests and observer callback behavior.
`tests/dns_proxy/test_dot.py` — config and chain handling, private temporary files, TLS and listener fallback.
`tests/dns_proxy/test_privilege_drop.py` and `tests/dns_proxy/test_listen_errors.py` — ordering and failure paths before and during startup.
`tests/dns_proxy/conftest.py`, `tests/dns_proxy/frontend_helpers.py`, and `tests/dns_proxy/hang_guard.py` — fixture state isolation, overlap orchestration and watchdog behavior.
`tests/dns_proxy/test_dnswire.py`, `tests/dns_proxy/test_proxyv2.py`, and `tests/dns_proxy/test_unbound_shim.py` — parser, address and emulated module boundary coverage.
`tests/smoke/test_smoke_dns_proxy.py` — package-level service and resolver configuration exercised by the smoke harness.
`tests/test_adr10_swap.py`, `tests/test_pfbl03_control_channel.py`, and `tests/test_adr65_query_channel.py` — existing module shared-state and local-channel test contracts.
