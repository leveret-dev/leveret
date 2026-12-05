> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Checkout: `scratchpad/pfb-3517` (branch `pr`). Paths relative to checkout root.

1. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `MAX_UDP_INFLIGHT = 512` (~line 89) and `Frontend.udp_inflight` (~567-587): comment says each in-flight query holds an upstream socket. Check the total fd count against the real per-process limit on pfSense, and whether the counter is decremented on every exit (exception, cancel, timeout).
2. `pfb_dns_proxy.py` `MAX_TCP_CLIENTS = 128` (~90), `self._clients` (~523-532, ~549): TCP and DoT share one cap; each client opens a lazy `_TcpUpstream` (~531, ~632-654). Check the upstream socket is closed on every path, including the early-return "over cap" branch (~511-513) and TLS handshake failure.
3. `pfb_dns_proxy.py` `TLS_HANDSHAKE_TIMEOUT = 10.0` (~91) vs asyncio default 60 s: handshake sockets held before `_clients` is counted, so the cap does not bound pre-handshake connections. Check.
4. `pfb_dns_proxy.py` `TCP_IDLE_TIMEOUT = 30.0` (~85) and `asyncio.wait_for(...readexactly(size))` (~539-546): a slow client that drips bytes within each timeout holds a slot for ever. Check whether anything bounds total connection lifetime.
5. `pfb_dns_proxy.py` `self._tasks` (~462): tasks added, check each is removed on completion; growth with no removal.
6. `pfb_dns_proxy.py` `close()` paths (~194-197, ~489-497, ~759 `finally`): listener sockets, servers, transports; confirm all closed on startup failure of one listener after another bound (bind loop ~231-239).
7. `pfb_dns_proxy.py` `os.unlink(path)` (~499) and `OBSERVER_SOCKET` create (~435-454): Unix datagram socket path left behind on exit or replaced on restart; check cleanup on every exit.
8. `pfb_dns_proxy.py` `_wait`-style helper (~616-628): `loop.create_future()` with `wait_for` and `finally`; check the future is cancelled/removed from any pending map on timeout.
9. `pfb_dns_proxy.py` `MAX_REPORT_OPTION_HEX = 8192` (~96), `MAX_REPORT_OPTIONS = 8` (~95), `MAX_REPORT_QNAME = 1024` (~97): the comment says a name at most 4 * 255; check the byte-to-hex and escaped-text expansion over the real range of option data and QNAME (the "4 KiB" claim).
10. `pfb_dns_proxy.py` `MAX_QUERY_RRS = 8` (~88): comment says "answer, authority and additional together"; check it is not too low for a legitimate query with several OPT/TSIG or for a DoT client (value-vs-real-range).
11. `pfb_dns_proxy.py` udp datagram receive path (~328-405, ~567-587): reply size vs UDP buffer and the 1232 EDNS size; check truncation or oversized reply handling.
12. `pfb_dns_proxy.py` `Frontend.__init__` defaults (~302-308): `timeout`, `max_udp_inflight`, `max_tcp_clients` — values from CLI `--timeout` (~15, default 5) with no range check; zero or negative accepted?
13. `pfb_dns_proxy.py` `--timeout` CLI (~15, ~672-): unbounded user value; check effect on in-flight count times timeout.
14. `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` `_MAX_HOPS = 127` (~77), `_MAX_NAME = 255`, `_MAX_LABEL = 63` (~75-76), decode loop (~201-234): hop-limit comment claim "a name has at most 127 labels"; check the claim against the 255-octet limit (max labels is 127 only for single-octet labels, so verify the figure).
15. `dnswire.py` `parse` count check (~266-271): `qdcount * 5 + (ancount + nscount + arcount) * 11` as the minimum-size bound; recompute the minimum RR size (11 for root-name RR, 5 for question) across the real range.
16. `dnswire.py` `make_opt` (~123-125): `udp_size = 1232` default; compare with the size the proxy actually reads.
17. `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` lines 7-8 (cache no-ops, "daemon runs for weeks"): confirm nothing in the shim or module appends per query (lists, dicts, `no_cache_store` at ~333 counter, registered callback lists ~74-104).
18. `unbound_shim.py` `no_cache_store = 0` (~333): an int counter that could grow; check its use and whether it is per-query state or lifetime state.
19. `unbound_shim.py` inplace callback registries (~74-104): registered once at import? Check nothing re-registers per query.
20. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` `_sock = socket.socket(AF_UNIX, SOCK_DGRAM)` (~50-62) and `operate` (~70+): a socket opened in `init` and closed where? Reporter opens and closes per call or holds one fd? Check against Unbound's lifetime (Unbound may fork or reload).
21. `pfb_upstream_observer.py` `init` returns True even on failure (~54): intended; check it does not leak the socket on the exception path (~50-62).
22. `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` (114 lines, whole file): reads the certificate from config (`sslcertref`), check whether the cert/key buffer is held, reread, or grows on reload.
23. `src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` (19 lines, whole file): header length field is 16-bit; check it against the largest header with TLV options, if any.
24. `src/usr/local/pkg/pfblockerng/pfb_unbound.py` (shipped, unchanged, driven by the proxy): its own caches and per-query state; check what the proxy's run-ahead path leaves behind that Unbound's cleanup would have released.
25. `pfb_dns_proxy.py` `_TcpUpstream` (~632-660): reconnect loop on failure; check the old `_writer` is closed before replacement and a socket is not leaked on each retry.
26. `tests/dns_proxy/test_connection_limits.py` `max_tcp_clients=2`, `=1` (~196, ~229, ~256, ~301): tests use tiny caps; no test at the default 128 or with real fd pressure. Check whether asserted values prove release on every path (cancel, reset, handshake fail).
27. `tests/dns_proxy/test_connection_limits.py` `_ResetBeforeTheHandlerRan` / three writers (~302): "would fill a cap of one for good if they leaked" — check the assertion actually detects a leak.
28. `tests/dns_proxy/test_hostile.py` `max_udp_inflight=4` (~155) and the "one log line" assertion (~146): check the test drives the real release path and not only the drop path.
29. `tests/dns_proxy/test_dnswire.py` and `test_hostile.py`: search for 127-label or 255-octet name tests; confirm the hop limit (127) is tested at the boundary.
30. `tests/dns_proxy/conftest.py` (96 lines) and `hang_guard.py` (31 lines): fixtures that start processes and sockets; check teardown releases them on test failure.
31. `tests/dns_proxy/test_privilege_drop.py` (266 lines): fd and socket ownership after `--user` drop; check fds opened before the drop are closed or remain open.
32. `tests/dns_proxy/test_listen_errors.py` (231 lines): partial-bind failure path, sockets bound before a failing address; check each is closed.
33. `AGENTS.md`, `CONTRIBUTING.md`, `.agents/` at checkout root: project rules on limits or resource budgets that the change must meet; not read.

Possible defect (unverified): `pfb_dns_proxy.py` TLS handshake sockets (~91, ~536) are not counted in `self._clients` until after `start_tls`, so the 128 cap does not bound pending handshakes; the 10 s timeout times the accept rate is the only bound.
