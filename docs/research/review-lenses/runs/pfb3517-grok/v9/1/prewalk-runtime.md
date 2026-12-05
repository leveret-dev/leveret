> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `Frontend.resolve` (327–382) — one client query: header gates, module events, forward, exception to SERVFAIL.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` `operate` (7387–7701) — the unchanged module the proxy calls; every event and what it writes on `qstate`.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` `safesearch_cname_redirect` (7312–7384) and `_safesearch_baked_fallback` (7286–7309) — the `MODULE_RESTART_NEXT` contract the chase is standing in for.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `_chase_cname` (384–404) and `_send` (406–418) — proxy stand-in for the iterator and for `mesh_send_reply`.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` `module_qstate` (326–335), `query_info` (168–189), `DnsMsg`/`DNSMessage.set_return_msg` (230–285), `fire_reply_callback` (346–367) — the objects `operate` and the reply callbacks actually see.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` `storeQueryInCache`/`invalidateQueryInCache` (110–115) — cache calls SafeSearch makes; both are stubs here.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` `get_q_ip` (2688–2702), `get_q_name_qstate` (2662–2674), `get_details_dnsbl` (3177), `get_details_reply` (3480), `inplace_cb_reply` (3835) — facts copied off `qstate` into logs and counters.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `_upstream_report` (267–291) and `relay_upstream_response` (420–431) — observer datagram turned back into a qstate and a raw reply.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` `relay_upstream_response` (80–99) and `operate` (70–77) — the other end of that datagram, running inside Unbound.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` `inplace_cb_query_response` (3918–3945), `_upstream_edns_opts` (3891–3900), `classify_upstream_block` (2546) — what the report must contain for an upstream block to be logged.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` `parse` (264–293), `_read_labels` (198–236), `_expand_rdata` (242–261), `encode` (299–334), `rr_from_text` (366) — every wire value in and every answer the proxy builds.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `_error`/`_answer`/`_edns_for` (245–260) — flags, rcode and EDNS the client is actually sent.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `_UdpServer` (557–588), `_forward_udp` (613–629), `_TcpUpstream` (632–664), `_tcp_client` (515–554) — caps, timeouts, dropped packets, reused upstream, partial reads.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` `header` (12–19) and `proxy_endpoints` (170–176) — client address Unbound is told; family mismatch raises.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `serve` (707–762), `boot`/`shutdown` (114–135), `drop_privileges` (149–157), `bind`/`bind_all` (204–239) — order of bind, drop, module init, observer socket, and what a failure leaves open.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` `init_standard` (1526–1605) and `deinit` (3948) — threads, stderr, callbacks and files the process starts and must stop.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` `decisionDB` / `_decision_for` (6465) and `rebuild_and_swap` (6186) — verdicts held in the process; the list source can change under a live query.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` `read_settings` (62–87) and `server_context` (97–114) — DoT cert, key, port; failure is meant to leave plain DNS up.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` `pfb_dns_proxy_service` (4027–4061) — the argv the process is really started with (`--listen`, `--port`, `--upstream`, `--user`, `--dot`).
`src/usr/local/pkg/pfblockerng/pfblockerng.sh` (~414) — observer is copied flat into the Unbound chroot; socket path is relative to that cwd.
`tests/dns_proxy/test_frontend_e2e.py` — block, relay, CNAME, FORMERR, SERVFAIL, rcode, callbacks, listeners.
`tests/dns_proxy/test_hostile.py` — compression chains, caps, hung clients, wrong-id upstream replies, descriptor exhaustion.
`tests/dns_proxy/test_integration_unbound.py` — real Unbound: SafeSearch chase, DoT, concurrent clients, upstream-block logging.
`tests/dns_proxy/test_upstream_observer.py` — report shape against the observer.
`tests/dns_proxy/test_safesearch.py` — CNAME plant, chase, baked fallback.
`tests/dns_proxy/test_dnswire.py` — parse/encode edges the proxy's codec admits.
`tests/dns_proxy/test_unbound_shim.py` and `test_unbound_clause_shape.py` — shim objects versus what `pfb_unbound.py` reads.
`tests/dns_proxy/test_proxyv2.py` — header bytes for the client identity.
`tests/dns_proxy/test_dot.py` and `test_listen_errors.py` — DoT config failures and bind failures.
`tests/dns_proxy/test_connection_limits.py` and `test_no_module.py` — caps and the forward-everything path.
`tests/dns_proxy/test_privilege_drop.py` — uid/gid order and a drop the OS refuses.
`tests/dns_proxy/conftest.py` — how the module is booted in tests (easy to skip; it is the fixture that builds the inputs).
`tests/dns_proxy/frontend_helpers.py`, `dot_helpers.py`, `frontend_constants.py`, `hang_guard.py` — harness only; easy to skip unless a test's setup is the behaviour.
