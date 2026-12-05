> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:84-97, 204-243 — stated caps (UDP inflight, TCP/DoT clients, query RRs, report sizes, idle and handshake timeouts) and listen backlog 100
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297-404 Frontend.resolve / _chase_cname — one event-loop task runs the module, then awaits Unbound; CNAME chase opens a second forward
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:460-554 spawn / stop / _tcp_client — task set, shared TCP client set, cap check versus add, length-prefixed reads, slot release in finally, stop cancels tasks
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557-629 _UdpServer / _forward_udp — inflight counter, one connected UDP socket per query, reply matched only on the first two bytes, timeout
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:632-664 _TcpUpstream — one upstream TCP socket per client, two tries, readexactly of a 16-bit length, close on every failure path
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267-291, 420-456 _upstream_report / serve_observer — JSON from a Unix datagram, size caps, socket replace/unlink, mode 0600
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:142-157, 707-762 drop_privileges / serve — who binds, who the process becomes, observer only after the drop, shutdown order
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:75-77, 198-293 — name, pointer-hop and packet-size assumptions in the parser every query and upstream reply hits
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — other process (Unbound) writing the socket; non-blocking send, unbounded JSON built per upstream reply
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346-367, 437-475 — process-global callbacks and builtins install; chdir to module-dir; callbacks swallow exceptions
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — client address the proxy asserts to Unbound
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62-114 — config.xml and private key written to a temp dir then loaded into an SSLContext kept for the process life
src/usr/local/pkg/pfblockerng/pfb_unbound.py:412-461, 495-528 — queues and threads init_standard starts inside this process (async I/O, db, reload, control, query watchers)
src/usr/local/pkg/pfblockerng/pfb_unbound.py:5329-5389 _regex_timed_search — regex on the query path is measured, not interrupted
src/usr/local/pkg/pfblockerng/pfb_unbound.py:6481-6528 _LruCache — shared decision cache and its lock (nullcontext when mod_threading is off)
src/usr/local/pkg/pfblockerng/pfb_unbound.py:2877-3175 — sqlite connections, busy_timeout, db queue bounds, shared with other pfBlocker writers
src/usr/local/pkg/pfblockerng/pfb_unbound.py:3918-3948, 7387+ inplace_cb_query_response / operate — what an observer report and a client query can make the module do, including logging and counters
src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948+ deinit — what the module releases when the proxy calls shutdown
src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027-4158 pfb_dns_proxy_service — second instance, daemon restart, pidfiles, --user unbound, stop/KILL overlap with a live proxy
tests/dns_proxy/test_connection_limits.py — TCP and DoT share one cap; handshake holds a slot; overload log once
tests/dns_proxy/test_hostile.py — pointer chains, RR cap, UDP inflight, descriptor exhaustion, stalled TCP reader, wrong upstream ids
tests/dns_proxy/test_no_module.py:175-225 — same caps with the module absent
tests/dns_proxy/test_upstream_observer.py — malformed reports, size caps, socket name shared with the proxy
tests/dns_proxy/test_privilege_drop.py — sockets and TLS before the uid change; files after
tests/dns_proxy/test_integration_unbound.py:453 — two clients at once, and upstream-block logging once versus per client
tests/dns_proxy/hang_guard.py — test alarm only; not a runtime bound
tests/dns_proxy/conftest.py and frontend_helpers.py — how the suite stands up listeners and a fake upstream (what overlap the tests can actually force)

Likely defect: a TCP client can send a stream of 2-byte zero lengths; each frame is under 12 bytes so resolve returns immediately, and the idle timer never fires, so one accepted slot can spin the event loop.
