> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Families in scope: client transports (UDP, TCP, DoT), listeners, upstream paths (UDP forward vs TCP upstream), RR type tables, observer report path.

1. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `Frontend._tcp_client` (~515-560) — TCP and DoT share one handler; the only error catch is `except OSError`. Compare with `_UdpServer._handle` (~573-588), which uses `finally` for in-flight accounting. Check every job (cap, idle timeout, error path, logging, cleanup) across UDP, TCP, DoT.
2. `pfb_dns_proxy.py` `Frontend.serve_listeners` (~473-484) — DoT passes the same handler with `context`; check that DoT gets every cap and timeout TCP gets, and that UDP is skipped only where intended.
3. `pfb_dns_proxy.py` `_forward_udp` (~613) vs `_TcpUpstream` (~632) — two upstream paths. Compare: timeout, reply-id check, `proxyv2.header(..., tcp=...)`, reconnect after Unbound closes, error-to-SERVFAIL mapping.
4. `pfb_dns_proxy.py` `Frontend.resolve` (~327-412) — shared by all transports; FORMERR/SERVFAIL/drop decisions must match per transport (truncated packet, >MAX_QUERY_RRS, reply error path).
5. `pfb_dns_proxy.py` `_turn_away` (~505) — overload path; does UDP overload (`_UdpServer.datagram_received`, ~567) log and count the same way as TCP overload?
6. `pfb_dns_proxy.py` `proxy_endpoints` (~171) and `bind`/`bind_all` (~204-236) — IPv4 vs IPv6 and the `udp` flag; DoT bound per address too. Check failure handling (skip + log) matches for DoT and plain listeners.
7. `pfb_dns_proxy.py` constants block (~85-97) — TCP_IDLE_TIMEOUT, MAX_TCP_CLIENTS, MAX_UDP_INFLIGHT, TLS_HANDSHAKE_TIMEOUT; check each is enforced in every path that should use it.
8. `pfb_dns_proxy.py` `--dot` / CLI docstring (lines 1-60) — documents limits for TCP and DoT; check UDP-only limits are stated for both.
9. `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` `read_settings` / `_ca_chain` / `server_context` — DoT-only config path; compare its error handling with what the CLI and tests say about DoT off.
10. `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` `_TYPE_NAMES` (~35-58) — type table; compare with `_NAME_LAYOUTS` (~61-78) and `_TEXT_RDATA` (~357-363). Types in one table may be missing from another (e.g. SOA/MX/TXT in parse vs text build).
11. `dnswire.py` `rr_from_text` (~366-380) — accepts A, AAAA, CNAME, TXT, SOA only; compare with what `_TYPE_NAMES` and `_NAME_LAYOUTS` define.
12. `dnswire.py` name-decompression code (~277-320, `seen` dict, `_MAX_HOPS`) — the 14-bit pointer rule must match on read and write.
13. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` (whole file, 99 lines) — report builder (~84) vs the `_ObserverServer` / `relay_upstream_response` path; caps `MAX_REPORT_*` (~95-97) must match the parser in `pfb_dns_proxy.py` (~270-290).
14. `unbound_shim.py` `callbacks` (~75) and the `RRSet`/`reply_info` classes (~122-230) — shim surface the proxy drives; check every callback the module calls exists and behaves the same from both the module path and the forward path.
15. `unbound_shim.py` `EdnsOpt` (~339) — EDNS handling shared with dnswire OPT (`dnswire.py` ~124); check the same flags (DO bit, UDP size) are read from both.
16. `unbound_shim.py` `log_warn` and other log helpers — used by UDP overload, TCP overload and observer; check each path logs the same way (one line per burst, no traceback).
17. `src/usr/local/pkg/pfblockerng/pfb_unbound.py` — the shipped module the proxy drives unchanged; read where the proxy depends on its TCP/UDP behaviour or its `return_rcode` handling.
18. `pfb_dns_proxy.py` `_ReplyCatcher` (~599) — UDP upstream reply matching; compare with the TCP upstream reply handling in `_TcpUpstream` (~632).
19. `pfb_dns_proxy.py` `DropError` / `ListenError` (~138, ~200) and their catch at ~768 — the privilege-drop and bind errors; check PHP/rc side (`src/etc/rc.*` or the pfblockerng PHP that launches the proxy) handles both the same.
20. `tests/dns_proxy/test_connection_limits.py` (test list ~188-441) — TCP cap and idle timeout tested; check UDP in-flight cap and DoT idle/handshake cases have their own tests. `test_the_tcp_cap_does_not_limit_udp` (~274) is one-directional.
21. `tests/dns_proxy/test_hostile.py` (test list ~89-387) — UDP in-flight drop (~146) and TCP stop-reading (~209): check whether the TCP stop-reading case has a DoT twin.
22. `tests/dns_proxy/test_dot.py` (~116-293) — DoT tests; check they cover the same error cases (SERVFAIL on timeout, FORMERR, truncated packet) as the plain-UDP and TCP tests.
23. `tests/dns_proxy/test_listen_errors.py` — bind failure cases; check the DoT bind failure path is tested like plain listeners.
24. `tests/dns_proxy/test_proxyv2.py` (~17-48) — `tcp=True` and `tcp=False` covered for IPv4 and IPv6; check the mixed-family rejection is applied for every caller of `proxyv2.header`.
25. `tests/dns_proxy/test_dnswire.py` — check that compressed-name and RR-type tests cover every type in `_NAME_LAYOUTS` and `_TEXT_RDATA`.
26. `tests/dns_proxy/test_unbound_clause_shape.py` and `test_unbound_shim.py` — shim/clause expectations; check they cover every callback the shim exposes.
27. `tests/dns_proxy/test_upstream_observer.py` (~96-425) — observer report sizes and malformed reports; check the cap tests cover every `MAX_REPORT_*` constant.
28. `tests/dns_proxy/test_integration_unbound.py` and `test_frontend_e2e.py` — which transports they exercise; check UDP, TCP and DoT each get an end-to-end case.
29. `tests/dns_proxy/frontend_constants.py` and `frontend_helpers.py` — shared test constants; check they match the production constants in `pfb_dns_proxy.py` (~85-97).
30. `tests/dns_proxy/test_privilege_drop.py` and `test_no_module.py` — check that the no-module and drop paths treat DoT the same as plain listeners.
31. `tests/dns_proxy/dot_helpers.py` — DoT test client; check it does the same handshake and timeout handling the server does.
32. `AGENTS.md`, `CONTRIBUTING.md`, `.agents/` at the checkout root — project rules that may list required parts for new members (tests, docs, config); not read yet.
33. PHP side that launches the proxy and reads `unbound/tlsport`, `sslcertref` (search `src/` for `dns_proxy` and `tlsport`) — check the DoT settings read here match what the PHP/UI writes.
34. Any UI or documentation that enumerates transports or listener types (search `src/` for `udp`, `tcp`, `dot`, `DoT` outside `dns_proxy/`) — the list must match what the proxy serves.

Likely defect (unverified): `_tcp_client` (~515-560) catches only `OSError` around `resolve`; if `resolve` can raise a non-OSError (e.g. `WireError`/`ValueError` from `dnswire.parse` on the upstream reply), the DoT/TCP connection path may exit with a traceback, while `_UdpServer._handle` has no catch either. Check both.
