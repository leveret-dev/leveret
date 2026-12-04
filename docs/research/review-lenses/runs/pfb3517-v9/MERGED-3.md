# Merged findings, run 3

Target: pfBlockerNG/pfBlockerNG#3517 at `8ce115ea`, Python part. Paths are relative to the checkout root.
`DP` = `src/usr/local/pkg/pfblockerng/dns_proxy`, `T` = `tests/dns_proxy`, `M` = `src/usr/local/pkg/pfblockerng/pfb_unbound.py`,
`INC` = `src/usr/local/pkg/pfblockerng/pfblockerng.inc`.

Nothing here is judged or proven; every entry is a reviewer suspicion. Reach and confidence are as the reporters gave them.
The unnumbered bullets of the `tests-ui` closing row are cited as `tests-ui:closing-1` to `tests-ui:closing-12`, in the order
they appear in that report.

## R3-1. Upstream TCP retry also fires after a read timeout
- `DP/pfb_dns_proxy.py:642-659` (`_TcpUpstream.__call__`)
- Wrong: the "one fresh try" is taken for every failure on a reused upstream connection, a timeout included. `reused` is computed before the attempt and the `except` does not tell EOF/reset from `TimeoutError`. The comment at line 657 says only a connection Unbound closed while idle gets a retry, "nothing else does".
- Scenario: a TCP or DoT client sends query A (answered), then query B on the same connection; Unbound needs longer than `--timeout` for B (slow recursion, dead authority).
- Consequence: B is sent to Unbound twice (Unbound throws the first work away); the client waits 2 x timeout (10 s by default), up to 3 x counting the reconnect, before SERVFAIL; pipelined queries wait behind it and the client's slot is held that long. The first query on a connection behaves differently (one timeout). Runtime reproduced it with a fake upstream (timeout 0.5 s: `None` after 1.0 s, query seen twice).
- Sources: runtime:1, limits:7, tests-ui:16
- Cleanup: no

## R3-2. One log line (or traceback) per failing query, no rate limit, into an unrotated file
- `DP/pfb_dns_proxy.py:350,362,378`; `DP/unbound_shim.py:78-80`; `INC:3566,4061`
- Wrong: every query Unbound does not answer writes one warning with the client-chosen name, and every module exception or unparseable reply writes a full traceback. The overload and malformed-report messages are once per burst; these are per query. stderr goes through `daemon -o` to `/var/log/pfblockerng/dns_proxy.log`; boundaries found nothing in the checkout that rotates or caps it (only references are `INC:3566` and `INC:4031`).
- Scenario: Unbound restarting, reloading or down (pfSense restarts it on DHCP registration, interface events, Resolver apply), a slow domain, or an attacker querying names that time out: up to about 100 lines per second from UDP alone (512 slots / 5 s), each up to about 1 KiB.
- Consequence: the log grows at the query rate (tens of megabytes per hour of outage) on a `/var/log` that is often small or a RAM disk; a full disk breaks other logging and services. Client query names also land in a second log.
- Sources: runtime:2, limits:13, boundaries:7
- Cleanup: no

## R3-3. Refused upstream datagram becomes an immediate SERVFAIL
- `DP/pfb_dns_proxy.py:608-610,613-629` (`_ReplyCatcher.error_received`, `_forward_udp`)
- Wrong: an ICMP port unreachable on the upstream socket sets the exception, `_forward_udp` returns `None`, and `resolve` answers SERVFAIL at once.
- Scenario: Unbound is restarting (seconds); a UDP client queries.
- Consequence: before the proxy the datagram was dropped and the stub retried until Unbound was back; now the client gets SERVFAIL at once, which many stubs treat as final, so applications see a resolution failure during every Unbound restart. To settle: confirm FreeBSD delivers the ICMP error to a connected UDP socket in asyncio.
- Sources: runtime:3
- Cleanup: no

## R3-4. Truncated (TC) UDP reply from Unbound is given to the module's MODDONE pass as the answer
- `DP/pfb_dns_proxy.py:365-372` (`resolve`); `M:3527-3565,7691-7693`
- Wrong: nothing looks at `dnswire.TC`; `DnsMsg.from_message` builds from the parsed TC reply.
- Scenario: a UDP query whose answer does not fit the client's UDP size; Unbound replies TC with no records; the client retries over TCP.
- Consequence: the module logs the TC reply to `dns_reply.log` as `NXDOMAIN` and counts the query; the TCP retry is logged and counted again. Reply log and total-queries counter are wrong for every truncated answer. CNAME validation is also skipped on that pass (the retry repeats it).
- Sources: runtime:4
- Cleanup: no

## R3-5. Replies the proxy builds ignore the client's UDP size and EDNS (no size check, no TC, fixed OPT)
- `DP/pfb_dns_proxy.py:245-260` (`_edns_for`, `_error`, `_answer`), `384-404`, `575-584`
- Wrong: self-encoded replies are sent over UDP with no size check and no TC bit. `_answer` adds the planted CNAME to an answer Unbound sized to the chase's own OPT (1232, or 512 without EDNS). `_edns_for` always emits a fixed OPT (UDP size 1232, version 0, no options) on every transport, copies only the DO bit, echoes no options and never answers BADVERS.
- Scenario: SafeSearch CNAME redirect over UDP whose chase target returns a large answer set (long CNAME chain plus RRSIGs), or the client sent no EDNS (limit 512). Runtime ran `encode` and got 1091 bytes. Boundaries also lists: (b) a client sends EDNS version 1 for a blocked name and gets NOERROR where Unbound gives BADVERS (see also R3-18); (c) the chase reply comes back TC (see also R3-6).
- Consequence: a UDP reply larger than the client's advertised size (or 512) with no TC; strict stubs and middleboxes drop it and the client never learns to retry over TCP, so the name fails over UDP. From a spoofed source it is a small amplifier.
- Sources: runtime:5, limits:17, boundaries:9
- Cleanup: no

## R3-6. CNAME chase ignores the reply's TC bit, rcode and a silent upstream
- `DP/pfb_dns_proxy.py:399-401` (`_chase_cname`)
- Wrong: `answers = [] if wire is None else parse(wire).answers`; only an unparseable reply becomes SERVFAIL.
- Scenario: SafeSearch CNAME redirect over UDP; the chase reply is truncated, SERVFAIL, REFUSED, or Unbound is silent (timeout).
- Consequence: `answers` is empty, so the module answers with the baked address, or, with no baked address for that type, the client gets NOERROR with a bare CNAME. A transient upstream failure is reported as success, with no log line. Inside Unbound the iterator's failure gave SERVFAIL.
- Sources: runtime:6
- Cleanup: no

## R3-7. The module's MODDONE pass never runs when Unbound gives no reply
- `DP/pfb_dns_proxy.py:360-364` (`resolve`)
- Wrong: silence from Unbound returns SERVFAIL without calling the module with MODDONE.
- Scenario: a SafeSearch CNAME name (duckduckgo.com) is queried while the forward for the original name times out.
- Consequence: the client gets SERVFAIL; inside Unbound the module got MODDONE with the SERVFAIL rcode, planted the CNAME and still answered. No MODDONE reply-log line for unanswered queries either (only the servfail callback). To settle: confirm Unbound calls a python module with MODDONE after an iterator error.
- Sources: runtime:7
- Cleanup: no

## R3-8. "One log line per burst" flags reset only when the count falls to exactly zero
- `DP/pfb_dns_proxy.py:48-50,508-512,553-554,568-570,586-588`
- Wrong: `tcp_overloaded` clears only `if not self._clients`, `udp_overloaded` only when `udp_inflight == 0`. The docstring promises one line per burst. (The warning text says "until the clients drain", so it may be intended; the header wording is stronger.)
- Scenario: a resolver that always has at least one TCP/DoT client connected (DoT clients keep connections open) or one UDP query in flight hits the cap once, then again hours later.
- Consequence: the second and every later overload is silent: connections closed at accept or UDP queries dropped with nothing in the log; the operator sees one warning ever. `T/test_connection_limits.py:221` covers only the fully drained case.
- Sources: runtime:8, limits:5, intent:20
- Cleanup: no

## R3-9. Supplementary groups are cleared, not set to the user's, contrary to the docstring
- `DP/pfb_dns_proxy.py:149-157` (`drop_privileges`), docstring lines 21-23
- Wrong: `os.setgroups([])`; the header documents "supplementary groups, group and user are set to NAME's".
- Scenario: `--user unbound` (what the rc script passes) where a file the module needs is reachable only through a supplementary group of that user.
- Consequence: the module cannot read or write that file after the drop, although the same user running Unbound could. The mismatch is sure; the consequence depends on whether `unbound` has supplementary groups on pfSense.
- Sources: runtime:9
- Cleanup: no

## R3-10. Start-up failures outside `DotConfigError` kill the process; "exits 1 only when no address binds" is false
- `DP/pfsense_dot.py:97-114` (`server_context`); `DP/pfb_dns_proxy.py:37-39,696-704,765-771`
- Wrong: only `load_cert_chain` is inside the `try`. `tempfile.TemporaryDirectory`, `os.open` and `handle.write` raise plain `OSError`, which `_dot_setup` (catches only `DotConfigError`) and `main` (catches only `DropError`, `ListenError`) let through. `boot()` failing (`RuntimeError`, `ImportError`) also ends the process with a traceback. The header's "exits 1 only" also contradicts its own paragraph at lines 21-23 (unknown user is a second exit-1 cause), and the PR body's "A DoT configuration error keeps the plain listeners up" holds only for `DotConfigError`.
- Scenario: `--dot` with the temp directory full, read-only or missing; or `init_standard()` returns false.
- Consequence: the proxy exits with a traceback before serving; `daemon -r -R 5` relaunches it every 5 s with all DNS on the proxy's addresses down, which is what `_dot_setup` says must not happen for a DoT problem.
- Sources: runtime:10, intent:4
- Cleanup: no

## R3-11. Wrong reason text for a name-resolution error in `bind`
- `DP/pfb_dns_proxy.py:220-226`
- Wrong: `os.strerror()` is applied to a `socket.gaierror` code (`exc.errno` is the EAI code).
- Scenario: a `--listen` value that is not a usable address literal (scoped or malformed address).
- Consequence: the log says `cannot listen on X: Unknown error -3` (ran) instead of the real cause.
- Sources: runtime:11
- Cleanup: no

## R3-12. `--port` (and `--timeout`) are not range-checked
- `DP/pfb_dns_proxy.py:204-227,670-693`
- Wrong: an out-of-range port makes `bind` raise `OverflowError`, which is neither `OSError` nor `ListenError` (ran: `OverflowError: bind(): port must be 0-65535`). Same class: `--timeout 0`, negative or `nan` is accepted and makes every forwarded query SERVFAIL immediately.
- Scenario: `--port 70000` or a negative port.
- Consequence: a traceback instead of the one-line reason and exit path; with the supervisor, a 5 s relaunch loop. Latent: the rc script validates the port.
- Sources: runtime:12
- Cleanup: no

## R3-13. Shutdown is unbounded and can outlast the stop script; TCP/DoT handlers are not tracked by `stop()`
- `DP/pfb_dns_proxy.py:130-135,487-503,759-762`; `M:3970-4027`; `INC:4086-4091`
- Wrong: `rc stop` sends TERM, then KILL after 5 s. `frontend.stop()` then `module.deinit()` joins up to five worker threads with 5 s timeouts each; `asyncio.gather` and `deinit` have no overall bound. Separately (limits only): `stop()` tracks only UDP tasks in `_tasks`; TCP/DoT handler tasks are neither tracked nor awaited.
- Scenario: stop or restart (every DNSBL apply restarts the proxy) while a module worker is busy or TCP queries are in flight.
- Consequence: if `deinit` needs more than 5 s the process is killed mid-way: queued counter updates and log/DB writes are lost and `pfb_upstream.sock` stays behind (the next start replaces it). TCP handlers keep running during `stop()`'s await and can call `module.operate` while shutdown is under way; their clients get a reset, not an answer. (Runtime's walk, by contrast, traced that no loop iteration runs between `stop()` and `shutdown(module)`.)
- Sources: runtime:13, limits:15
- Cleanup: no

## R3-14. Observer may report the proxy's address instead of the PROXYv2 client
- `DP/pfb_upstream_observer.py:83-90`; `DP/pfb_dns_proxy.py:267-291`
- Wrong: the observer reports `reply_list.query_reply.addr`; behind PROXYv2 Unbound keeps two addresses per reply (peer and PROXY client).
- Scenario: forwarding mode, upstream block of a query from a LAN client.
- Consequence: if pythonmod's `addr` is the peer address, every upstream-block log line names `127.0.0.1` instead of the client. Runtime's claim rests on memory. Note: the boundaries walk read `interface.i:626` and concluded `addr` comes from `comm_reply.client_addr` (the PROXYv2 client), filing nothing.
- Sources: runtime:14
- Cleanup: no

## R3-15. Observer reports only the first `reply_list` entry; an internal query has none
- `DP/pfb_upstream_observer.py:83-85`
- Wrong: the report takes the first entry of `reply_list` only.
- Scenario: two clients ask the same name at once (Unbound merges them into one mesh state), or the upstream response belongs to a sub-query (DS/DNSKEY, CNAME chase).
- Consequence: the block is attributed to one client only, or to `127.0.0.1` (`_client_ip_from_qstate` fallback for the empty client). Same as inside Unbound for the merged case, so possibly intended.
- Sources: runtime:15
- Cleanup: no

## R3-16. An RRSIG that precedes its covered RRset becomes an rrset of its own
- `DP/unbound_shim.py:196-227` (`_build_rrsets`)
- Wrong: the RRSIG gets `count = 1` as its own rrset and the covered set gets `rrsig_count = 0`; Unbound's parser attaches regardless of order.
- Scenario: a reply (DO set) whose section lists an RRSIG before its covered records. Ran: `[('RRSIG',1,0),('A',1,0)]`, counts `(2,0,0)`.
- Consequence: `an_numrrsets` is one higher, so the `> 1` gate of the CNAME walk (`M:7538`) and `get_o_type` change, and the reply log shows type RRSIG. Unbound itself emits covered records first, so reach needs an unusual reply.
- Sources: runtime:16
- Cleanup: no

## R3-17. `qname_str` handed to the module differs from Unbound's `dname_str`
- `DP/unbound_shim.py:168-181`; `DP/dnswire.py:131-140`; `DP/pfb_dns_proxy.py:353-355`
- Wrong: pythonmod builds `qname_str` with `dname_str()`, which keeps only `[A-Za-z0-9_*-]` and turns every other octet into `?` (boundaries read `interface.i:206-227`, `util/data/dname.c:639-676` of Unbound 1.22.0; runtime and limits state it from memory). The shim passes every printable ASCII octet raw and writes the rest as `\DDD`, `\.`, `\\`.
- Scenario: a query name with `/`, `,`, `"`, `'`, `<`, `=`, `!`, a space, a byte >= 0x80 or a dot inside a label (RFC 2317 `0/26.2.0.192.in-addr.arpa`, DNS-SD names with spaces, hostile names).
- Consequence: the unchanged module matches, memoizes (`decisionDB`), logs and builds answer text from names it never saw inside Unbound: different DNSBL/regex/whitelist keys (entries written against the `?` form stop matching, and the reverse); `\DDD` text that `_log_text` escapes a second time (`M:3354`); module code that splits on `.` (`get_tld_from_name`, control grammar `M:3742+`) sees `\.` as a label break. Markup and quote characters now reach the logs, SQLite rows and the PHP pages that show them; HTML or shell contexts in the UI were not checked.
- Sources: runtime:17, limits:14, boundaries:5
- Cleanup: no

## R3-18. Malformed queries Unbound would reject are parsed and answered by the module
- `DP/pfb_dns_proxy.py:339-344` (`resolve`)
- Wrong: a query with records in the answer or authority section (up to 8 in all), an EDNS version > 0, or two OPT records is parsed and given to the module. `_edns_for` copies only the DO bit and never looks at the version byte in `opt.ttl`.
- Scenario: such a query for a blocked name.
- Consequence: the proxy answers the block (or a SafeSearch answer) where Unbound answers FORMERR or BADVERS to the same packet. Only for names the module answers itself; the rest is forwarded and Unbound decides. (The BADVERS part is also listed under boundaries:9(b), kept in R3-5.)
- Sources: runtime:18
- Cleanup: no

## R3-19. For a non-QUERY opcode, silence from Unbound is passed on as silence
- `DP/pfb_dns_proxy.py:337-338` (`resolve`)
- Wrong: `return await forward(wire)` returns `None` unchanged; every other path sends SERVFAIL, and the docstring says silence is a SERVFAIL.
- Scenario: NOTIFY/UPDATE/STATUS packet while Unbound is down or slow.
- Consequence: a TCP client gets no reply and waits for its own timeout; over UDP it is a drop. `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound` pins only the canned-reply case.
- Sources: runtime:19, tests-ui:15
- Cleanup: no

## R3-20. IPv6 listeners: TCP is v6-only, UDP uses the system default
- `DP/pfb_dns_proxy.py:210-219` (`bind`)
- Wrong: `socket.create_server` sets `IPV6_V6ONLY` on TCP; the UDP socket is a bare `socket.socket(AF_INET6, SOCK_DGRAM)` with the OS default. The two listeners of one address can differ in what they accept.
- Scenario: `--listen 0.0.0.0 --listen ::` on a system with `v6only=0` (Linux tests and CI, a tuned FreeBSD).
- Consequence: UDP `::` is dual-stack there and collides with `0.0.0.0` (EADDRINUSE), so the whole `::` listener is skipped with a warning, or UDP takes IPv4 traffic while TCP does not. Behaviour differs between the platform under test and the platform served. Latent: PHP passes no wildcard today (`INC:3966-3970`).
- Sources: runtime:20, boundaries:15
- Cleanup: no

## R3-21. Sockets are bound before the module boots; the "none is lost" claim does not hold
- `DP/pfb_dns_proxy.py:204-209,729-736`
- Wrong: sockets are bound, then the module boots (list load, many seconds) before anything is read. The `bind` docstring says datagrams wait in the socket "so none is lost while the module boots"; the socket buffer is finite (tens of KiB by default) and the cost side of the queueing is not handled.
- Scenario: proxy restart with large DNSBL lists on a busy network (every apply).
- Consequence: queries past the buffer are lost, contrary to the claim. Those that fit are answered all at once when serving starts, long after their clients gave up and retried: a burst of stale work (each a forward to Unbound) and duplicate log and counter entries. TCP clients queue in the backlog of 100 the same way. Because the port is bound, clients get no ICMP error and do not fail over quickly to a second resolver.
- Sources: runtime:21, limits:11
- Cleanup: no

## R3-22. TXT rdata text is tokenised with `shlex.split`, not DNS presentation rules
- `DP/dnswire.py:340-344` (`_txt_rdata`); callers `M:7497-7501`
- Wrong: shell quoting rules: an unbalanced `'` or `"` or a trailing backslash raises `ValueError` (ran: `"a" "unclosed` -> `No closing quotation`), a backslash is consumed, a balanced apostrophe pair loses its quotes, and a string over 255 octets is rejected where Unbound splits it. The module puts the query name into the TXT (`Command not authorized! [ name ]`), and R3-17 lets `'` and `"` through in that name.
- Scenario: legacy `python_control` on; a loopback query such as `python_control.it's.x TXT`, or a control message with such characters or length.
- Consequence: `set_return_msg` returns False, the module sets `MODULE_ERROR`, and the client gets SERVFAIL instead of the control or refusal text. Deprecated, opt-in, loopback-only path.
- Sources: runtime:22, boundaries:14, intent:22
- Cleanup: no

## R3-23. Observer socket: umask-mode window before `chmod`, and removal by path at stop
- `DP/pfb_dns_proxy.py:437-449` (`serve_observer`), `494-499` (`stop`)
- Wrong: the socket exists with the umask-derived mode between `bind` and `chmod 0600`. Separately (limits only): at stop the socket is unlinked by path without checking that the file is still this process's socket.
- Scenario: a local user sends a forged report in the window (needs a permissive umask). Or a second proxy, or a successor started while the first is still stopping, replaced the socket and the first one unlinks the successor's.
- Consequence: a fake upstream-block line in the log and a counter increment. For the unlink case: upstream-block detection goes silently dead until the next restart, because the observer's sends fail and are swallowed (`DP/pfb_upstream_observer.py:93-94`). The rc script waits for the old process before starting a new one, so nothing does this today.
- Sources: runtime:23, limits:16
- Cleanup: no

## R3-24. `shim.install()` changes process state before its `try`
- `DP/unbound_shim.py:437-460` (`install`)
- Wrong: `os.chdir` and the builtins injection happen before the `try`; a failing `chdir` leaves `_saved` set, builtins injected and `sys.path` changed. `boot()` calls `install` outside its own `try`. Also `uninstall` removes the first `module_dir` entry of `sys.path` even when it was there before `install`.
- Scenario: `--module-dir` missing, in a process that goes on (tests, or a second `boot`).
- Consequence: the next `install()` raises "shim already installed". In production the process exits, so nothing is observed.
- Sources: runtime:24
- Cleanup: no

## R3-25. `--no-module` is implemented and tested but never passed; the mode issue #3515 requires is unreachable
- `DP/pfb_dns_proxy.py:18,25-28,347-352,687,736,745`; `T/test_no_module.py`; launcher `INC:4061`
- Wrong: issue #3515 as amended on 2026-10-18 requires "pfB-DNS": its own top-level tab, a toggle independent of DNSBL, and a third mode (pfB-DNS on, DNSBL off: no module, forward everything). The PR says "Fixes #3515" but its body describes a DNSBL-page checkbox below Group Policy (`pfblockerng_dnsbl.php:2873`) and never mentions `--no-module`. The generated rc command never passes the flag; `grep` for `no-module`/`no_module` hits only `DP/pfb_dns_proxy.py` and three test files, and `pfB-DNS` is not found under `src/usr/local/www`.
- Scenario: the operator turns the proxy on with DNSBL off.
- Consequence: the proxy boots the full module instead of running in relay mode; the mode the issue requires is not reachable on an appliance and the PR closes an issue it does not deliver. `--no-module` (about 15 production lines, a 317-line test file, parts of `test_privilege_drop.py` and `test_integration_unbound.py`) is code no production entry point reaches.
- Sources: runtime:25, intent:1
- Cleanup: no

## R3-26. UDP in-flight cap is process-wide and a slot is held for the whole timeout
- `DP/pfb_dns_proxy.py:89,565-588,613-629`
- Wrong: the cap of 512 is not per source; a slot is held for the full `--timeout` (5 s; longer when `_chase_cname` forwards a second time). Over the cap a query is dropped silently before the module is asked, so even names the proxy would answer itself are dropped.
- Scenario: one host (UDP source spoofable) sends about 103 queries per second for names Unbound cannot answer quickly; or a plain upstream outage above about 100 qps.
- Consequence: every UDP client on every listen address gets no answer while the flood or outage lasts; blocked names stop being answered too. Unbound alone would keep serving cache hits and jostle old queries out.
- Sources: limits:1
- Cleanup: no

## R3-27. TCP/DoT cap is shared, with no per-source bound and no bound on a connection's life
- `DP/pfb_dns_proxy.py:90-91,515-554`
- Wrong: the cap of 128 covers all clients and both protocols. The idle timer restarts on every `readexactly`, so a client that sends a valid query every 29 s keeps its slot for ever. A DoT handshake holds a slot for 10 s without one byte sent. Unbound shortens its idle timeout when slots run low; the proxy has nothing similar.
- Scenario: one LAN host opens 128 connections and keeps each alive, or opens 13 DoT connections per second and sends nothing.
- Consequence: all other TCP and DoT clients are closed at accept until the attacker stops; DoT-only clients lose DNS completely.
- Sources: limits:2
- Cleanup: no

## R3-28. `writer.close()` frees the slot but not the socket of a client that never reads
- `DP/pfb_dns_proxy.py:513,545-552`
- Wrong: `close()` keeps the socket open until the write buffer is flushed. `_clients.discard(writer)` frees the slot, but the socket, its descriptor and up to 64 KiB plus one reply of buffer stay while the peer keeps its receive window closed. These leftovers are counted by nothing. For DoT the leftover lives up to asyncio's default `ssl_shutdown_timeout` (30 s), also uncounted.
- Scenario: a client sets a tiny receive buffer, pipelines queries with large answers and never reads; after `TCP_IDLE_TIMEOUT` the drain times out and the handler ends; the client repeats with new connections (128 at a time, every 30 s or faster).
- Consequence: descriptors and memory grow without bound past the 128 cap until the process runs out of descriptors: `_forward_udp` returns `None` (SERVFAIL for every UDP client), accepts fail, the module's log and SQLite opens fail; only a restart recovers. Limits ran a stand-alone asyncio experiment (descriptor still open with 6.6 MiB buffered 3 s after `close()`); `transport.abort()` releases it.
- Sources: limits:3
- Cleanup: no

## R3-29. The "client that stops reading" test never has a peer with a full window
- `T/test_hostile.py:209-240`
- Wrong: the test replaces `StreamWriter.drain` with a sleep; the reply is small and the test client reads it, so the write buffer is empty when `close()` runs.
- Scenario: run the test against the current code: it passes although a real non-reading client keeps its socket (R3-28).
- Consequence: false assurance for the exact hostile case the test is named after. A real version needs a small `SO_RCVBUF`, a large reply and an assertion on the server-side socket.
- Sources: limits:4
- Cleanup: no

## R3-30. The module answers before Unbound's access control sees the client
- `DP/pfb_dns_proxy.py:349-363,353-382` (`resolve`); `INC:3977-4015`
- Wrong: Unbound checks `access-control` before any module (boundaries read `daemon/worker.c:1467`). The proxy has no ACL of its own and decides DNSBL, SafeSearch and noAAAA first; the PROXYv2 header makes Unbound apply the ACL only to what is forwarded. `--listen` covers every address of the box when the Resolver was on "all" (the WAN address too). For a client Unbound drops (`deny`), the proxy waits the full timeout and then sends a SERVFAIL Unbound deliberately did not send.
- Scenario: (a) a client on a network with no `allow` entry, or an explicit deny/refuse, queries a blocked name. (b) A denied or spoofed source sends any name over UDP.
- Consequence: (a) the client gets the sinkhole/NXDOMAIN answer instead of REFUSED or silence; blocklist membership is disclosed to networks the admin closed, and the query is logged in `dnsbl.log` and counted as a block. Non-blocked names still get Unbound's REFUSED, which the module now also logs as a reply (`M:3485`) and counts in total queries. (b) The proxy answers a source Unbound would never answer (reflection to spoofed addresses), and each such packet holds one of the 512 UDP slots for 5 s, feeding R3-26. Not checked: whether pfSense's firewall rules make the WAN case reachable by default. `test_integration_unbound.py` has `REFUSED_CLIENT` to settle it.
- Sources: limits:6, boundaries:2
- Cleanup: no

## R3-31. The upstream TCP `drain()` has no timeout
- `DP/pfb_dns_proxy.py:652`
- Wrong: `await self._writer.drain()` toward Unbound is unbounded; every other upstream wait has a timeout.
- Scenario: Unbound stops reading (stopped process, full TCP buffers) while a client sends a query near 64 KiB, above the stream's high-water mark.
- Consequence: the handler waits without bound inside `resolve`, where the client idle timeout does not apply; the slot is never returned. 128 such connections end TCP/DoT service until restart.
- Sources: limits:8
- Cleanup: no

## R3-32. The 128-client TCP/DoT cap ignores Unbound's `incoming-num-tcp`
- `DP/pfb_dns_proxy.py:90,531,632-664`
- Wrong: each client connection holds its own Unbound TCP connection until the client leaves or idles 30 s. Unbound admits `incoming-num-tcp` per thread (default 10; pfSense writes its own value; all three reporters state this from memory). The cap of 128 is not the effective one.
- Scenario: more concurrent TCP/DoT clients than Unbound has slots (phones with Private DNS keeping connections open), each with a query in flight.
- Consequence: the proxy accepts the extra clients, their upstream connection sits in Unbound's listen backlog, and each gets SERVFAIL after 5 s (10 s when the reused-connection retry of R3-1 applies). Before, these clients waited in Unbound's own queue and Unbound shortened idle timeouts under pressure. Runtime's "outside my area" notes that it was not checked whether the PHP side raises the value.
- Sources: limits:9, boundaries:11, intent:21
- Cleanup: no

## R3-33. Nothing ties the caps to the descriptor limit
- `DP/pfb_dns_proxy.py:89-90,613-622`
- Wrong: at the caps the process holds 512 upstream UDP sockets, 128 client sockets, 128 upstream TCP sockets, the listeners, the observer socket, and the module's logs, SQLite handles and watcher descriptors: more than 800, plus the uncounted leftovers of R3-28. Nothing raises or reads `RLIMIT_NOFILE`.
- Scenario: the supervisor starts the proxy with a soft limit of 1024 or less.
- Consequence: under load the proxy hits EMFILE before its own caps: SERVFAIL for UDP, asyncio pauses accepting, module file opens fail. `T/test_hostile.py:179` injects the error for one call only. Not checked: the limit `daemon(8)` gives on pfSense.
- Sources: limits:10
- Cleanup: no

## R3-34. The module's `operate` and callbacks run synchronously on the single event loop
- `DP/pfb_dns_proxy.py:321-325,420-431,595-596`
- Wrong: any blocking step inside the module stalls every client, timeout and listener. The module has such steps: `_log_entry_direct` retries with `time.sleep(0.25)` up to four times (`M:3398-3408`), SQLite connections use `timeout=100000` (`M:2942`), `pfb_async` runs the task inline when no worker is up.
- Scenario: log directory briefly unwritable, a locked SQLite file, a worker that failed to start, or a slow regex.
- Consequence: one slow module call delays all queries; while the loop is stalled upstream replies are not read, so queries time out in bulk. Inside Unbound the same stall hits one worker thread only when several threads are configured. (Also noted in the boundaries "outside my area" section.)
- Sources: limits:12
- Cleanup: no

## R3-35. `_send`/`encode` run outside the `try` in `resolve`
- `DP/pfb_dns_proxy.py:382,465-468,545-548`
- Wrong: `_tcp_client` catches only `OSError`. A reply over 65535 bytes makes `struct.pack("!H", ...)` raise `struct.error`; a module-supplied name that cannot be encoded raises `ValueError`.
- Scenario: the module changes the rcode of a near-64 KiB upstream reply to NOERROR (the message is re-encoded with rdata names expanded, so it grows), or hands back a name that fails `name_to_labels`.
- Consequence: over UDP the client gets no reply at all, not a SERVFAIL (the task dies, one log line). Over TCP the connection is torn down with an unhandled-exception traceback. No caller found that produces such a message today.
- Sources: limits:18
- Cleanup: no

## R3-36. `proxy_endpoints`/`proxyv2.header` run before the connection is counted and outside the `try`
- `DP/pfb_dns_proxy.py:526-532`
- Wrong: if either raises `ValueError`, the writer is never closed and never counted.
- Scenario: a peer or local address that `ipaddress` rejects (unexpected scope or family form).
- Consequence: one leaked connection per such client, outside the cap. No such address was found.
- Sources: limits:19
- Cleanup: no

## R3-37. Non-zero-opcode packets are forwarded before the bounds checks
- `DP/pfb_dns_proxy.py:331-332,337-338`
- Wrong: a packet with a non-zero opcode is forwarded before the question-count and record-count bounds and without parsing; the comment says "every hostile packet costs a constant".
- Scenario: a flood of 64 KiB opcode-5 packets over UDP.
- Consequence: each is copied, prefixed and sent to Unbound on a new socket and holds a UDP slot until Unbound answers or the timeout passes. Unbound answers NOTIMP quickly, so the slot is normally short-lived.
- Sources: limits:20
- Cleanup: no

## R3-38. The pointer-hop bound is per name and upstream replies have no record cap
- `DP/dnswire.py:77,198-236,264-293`; `DP/pfb_dns_proxy.py:365,401`
- Wrong: the justification of `_MAX_HOPS = 127` ("a name has at most 127 labels") does not hold: pointers to pointers add no labels. Upstream replies are parsed with no record cap; a 64 KiB reply can hold about 5,900 records whose owner names each point at one 127-pointer chain.
- Scenario: a reply of that shape reaches `dnswire.parse` in the module path or the chase.
- Consequence: about 750,000 loop steps per reply, a few tenths of a second on the event loop, per query. Unbound re-encodes what it relays, so an outside party cannot place the chains today. `T/test_hostile.py:89-104` checks one name only.
- Sources: limits:21
- Cleanup: no

## R3-39. The Resolver's private key is written to a temp file
- `DP/pfsense_dot.py:196-213`
- Wrong: the key is written under the default temporary directory before `load_cert_chain`.
- Scenario: the process is killed or the box loses power between the write and the cleanup; or `/tmp` is on persistent storage.
- Consequence: the key stays on disk in `/tmp/pfb-dot-*` (root-only), or its blocks remain after the unlink. The same key is already in `config.xml`, so the gain is small.
- Sources: limits:22
- Cleanup: no

## R3-40. `--user` is optional and the default keeps root
- `DP/pfb_dns_proxy.py:686,723,734-736`
- Wrong: with no `--user` the proxy stays root.
- Scenario: any start without `--user` (manual run, a future caller).
- Consequence: hostile packets are parsed, and the module from `/var/unbound` (writable by the `unbound` user) is imported and run, as root. The generated rc script always passes `--user unbound`.
- Sources: limits:23
- Cleanup: no

## R3-41. `--upstream` accepts a host name
- `DP/pfb_dns_proxy.py:179-183,618-620,647-649`
- Wrong: the value is not required to be an address literal.
- Scenario: `--upstream localhost:5353`.
- Consequence: every forwarded query does a `getaddrinfo` in the default thread pool, which asks the system resolver, which is this proxy. The rc script passes a literal.
- Sources: limits:24
- Cleanup: no

## R3-42. The DNSBL decision now runs ahead of Unbound's local zones
- `DP/pfb_dns_proxy.py:353-359`
- Wrong: inside Unbound `local_zones_answer()` answers local-data before the query reaches the module chain (boundaries read `daemon/worker.c:1706`); `M:7387` `operate()` never sees such a query. In proxy mode `resolve()` calls `_operate(NEW)` first and returns on `MODULE_FINISHED` without asking Unbound.
- Scenario: the operator has a Host Override, DHCP/static-mapping hostname or local-zone name that a DNSBL feed, a regex or TLD Allow also matches (for example `nas.home.arpa` with TLD Allow on and `arpa`/`lan` not in the allow list), and turns the proxy on.
- Consequence: a name that resolved to its local address now gets the sinkhole address or NXDOMAIN; local hosts become unreachable by name with no setting changed except the proxy toggle.
- Sources: boundaries:1
- Cleanup: no

## R3-43. `reply_cache` and `reply_local` callbacks never fire
- `DP/unbound_shim.py:7-10`; `DP/pfb_dns_proxy.py:365-372,411-413`
- Wrong: of the five in-place callbacks the module registers (`M:1558-1580`), these two are "not modelled". Every answer Unbound gives from cache or local-data comes back through MODDONE and is logged as a fresh `reply`.
- Scenario: any repeated query or host-override query with DNS reply logging on.
- Consequence: `dns_reply.log` and the reports built on it never show `cache` or `local` again; every line is `reply`, with the remaining TTL where the cache line showed a computed one (`M:3636-3641`). The `m_type == "cache"` branch of `get_details_reply` (`M:3500,3638`) is dead. The user-visible result is not stated anywhere a user reads.
- Sources: boundaries:3
- Cleanup: no

## R3-44. An Unbound error rcode keeps `return_msg` non-NULL, so one SERVFAIL is logged and counted twice
- `DP/pfb_dns_proxy.py:368-372,409-413`
- Wrong: for an error rcode the proxy sets `return_msg` to a message object and `return_rcode` to the rcode; Unbound's iterator sets `return_msg = NULL` on an error (read: `iterator/iterator.c:285-293`).
- Scenario: Unbound answers SERVFAIL (bogus DNSSEC, upstream down).
- Consequence: in module mode MODDONE logs one `resolver`/127.0.0.1 line, not counted (`M:7691-7695`, `M:3497-3499,3517`), then the servfail callback logs and counts once. In proxy mode MODDONE logs a `reply` line for the real client and counts it, then `reply_servfail` logs and counts again: one SERVFAIL is two client queries and two client log lines.
- Sources: boundaries:4
- Cleanup: no

## R3-45. Type and class names come from a 21-entry table
- `DP/dnswire.py:35-57` (`_TYPE_NAMES`); `DP/unbound_shim.py:184-185,219`
- Wrong: pythonmod uses `sldns_wire2str_type` (read: `interface.i:216`), which names every assigned type; the shim's `qtype_str` / `rk.type_str` fall back to `TYPEnn`, and `qclass_str` gives `CLASS3` for `CH`.
- Scenario: queries or answers of NAPTR, CAA, TLSA, HINFO, LOC, SSHFP, SPF, NULL, AXFR and so on.
- Consequence: `dns_reply.log` and reports show `TYPE35`, `TYPE257` where module mode showed `NAPTR`, `CAA`; a report filter or statistic keyed on the type name splits in two across the toggle. Decisions are unaffected (the names the module compares are all present).
- Sources: boundaries:6
- Cleanup: no

## R3-46. The TLS context is built once and never reloaded
- `DP/pfb_dns_proxy.py:724` (`_dot_setup`); `DP/pfsense_dot.py:97-114`; `INC:4131-4143`
- Wrong: `pfb_dns_proxy_ensure_running()` restarts only when the rc file text changes, and the rc text does not contain the certificate.
- Scenario: the Resolver's certificate is renewed (ACME) or replaced under the same refid; pfSense restarts Unbound, which no longer serves DoT.
- Consequence: DoT clients keep getting the old certificate until something restarts the proxy; after expiry every strict DoT client (Android Private DNS) fails. Before the change a Resolver restart picked up the new certificate.
- Sources: boundaries:8
- Cleanup: no

## R3-47. Observer report size and channel limits assume more than a Unix datagram may deliver
- `DP/pfb_dns_proxy.py:95-97,445-452`; `DP/pfb_upstream_observer.py:91-93`
- Wrong: the report travels in one Unix datagram from a non-blocking sender that swallows every `OSError`. On FreeBSD the limits are small (`net.local.dgram.maxdgram` 2048, `recvspace` 4096 before FreeBSD 14, from memory), while `MAX_REPORT_OPTION_HEX = 8192` allows a report up to about 16 KiB. The comment at line 96 ("4 KiB: more than an upstream UDP reply holds") reasons about UDP only; Unbound also fetches over TCP (up to 64 KiB).
- Scenario: a burst of upstream responses while the single-threaded proxy is busy in `operate()`; or one upstream reply with a large EDNS option (padding).
- Consequence: the report is dropped at `sendto` (`EMSGSIZE`/full buffer, swallowed) or rejected as malformed (one warning, then silent): upstream blocks go unlogged and uncounted in the forwarding mode the observer exists for. Tests run this on Linux only.
- Sources: boundaries:10, intent:24
- Cleanup: no

## R3-48. Unbound sees DoT clients as plain TCP
- `DP/pfb_dns_proxy.py:531-546`
- Wrong: behaviour Unbound keys on the transport is lost: EDNS padding of responses (`pad-responses`, encrypted transports only), TLS counters in `unbound-control stats`. From memory.
- Scenario: a DoT client sends the EDNS padding option.
- Consequence: replies over DoT are no longer padded; the traffic-analysis protection the Resolver gave is gone without notice.
- Sources: boundaries:12
- Cleanup: no

## R3-49. A reply the proxy's own parser rejects becomes SERVFAIL although the bytes could be relayed
- `DP/pfb_dns_proxy.py:365,377-379`; `DP/dnswire.py:61-73,259-260`
- Wrong: the codec is stricter than a relay needs: fixed layouts for obsolete types (MD, MF, MB, MG, MR, MINFO), exact rdata length, backwards-only pointers.
- Scenario: Unbound returns a record of one of those types with rdata the layout does not fit (a zero-length or opaque MB/MINFO from an old zone).
- Consequence: the client gets SERVFAIL for an answer Unbound considered good, and the log (R3-2) grows by a traceback each time. Reach is narrow.
- Sources: boundaries:13
- Cleanup: no

## R3-50. A DoT configuration failure leaves port 853 silently closed
- `DP/pfb_dns_proxy.py:16-17,724`; `INC:4038`
- Wrong: `--dot` is passed when the saved `enablessl` key was present; a certificate that cannot be loaded leaves DoT off with one log line and the plain listeners up. Deliberate per the docstring; the failure moved from loud to silent.
- Scenario: the Resolver had DoT on with a certificate later deleted, or a passphrase key.
- Consequence: port 853 is closed while the GUI still shows DoT enabled; the only trace is in the unrotated proxy log. Unbound would have refused to start, which the operator sees.
- Sources: boundaries:16
- Cleanup: no

## R3-51. The "real Unbound" tests run an environment unlike pfSense
- `T/test_integration_unbound.py:44-49,74-96`; `T/test_unbound_clause_shape.py:30-47`
- Wrong: Debian trixie's Unbound on Linux, `chroot: ""`, `username: ""`, `module-config: "python iterator"`, image tag unpinned. pfSense runs FreeBSD, chroot `/var/unbound`, user `unbound`, `python validator iterator`.
- Scenario: any behaviour that depends on chroot-relative paths, the 0600 socket across two processes of user `unbound`, FreeBSD datagram limits, or the validator in the chain.
- Consequence: a pass says nothing about those; a new Debian Unbound can change the result without a change here. Not a product-code defect.
- Sources: boundaries:17
- Cleanup: no

## R3-52. The hang guard's `TimeoutError` can be swallowed by the code under test
- `T/hang_guard.py:22-24`; catch sites `DP/pfb_dns_proxy.py:541,547,626,655`, `T/test_connection_limits.py:101,120`
- Wrong: the one-shot alarm raises `TimeoutError`, an `OSError` subclass that the proxy and the helpers catch around their waits; asyncio also logs and drops exceptions raised inside callbacks.
- Scenario: the alarm fires while the main thread is inside one of those `try` blocks (not parked in `select`).
- Consequence: the alarm is swallowed (or turned into "the server left the connection open"), the timer is spent, and the hung test hangs anyway. `test_a_hung_test_is_failed_by_the_alarm` proves only the busy-loop case. A dedicated `BaseException` subclass would not collide.
- Sources: boundaries:18, tests-ui:12
- Cleanup: no

## R3-53. CLI options whose production value never varies
- `DP/pfb_dns_proxy.py:15,19,674,676,678,681,686`; launcher `INC:4032-4061`
- Wrong: the launcher passes `--upstream 127.0.0.1:5353`, `--module-dir /var/unbound`, `--pfsense-config /cf/conf/config.xml` (all equal to the defaults), never passes `--timeout`, and always passes `--user unbound`. Tests are the only callers that vary them.
- Scenario: n/a.
- Consequence: `--timeout` and `--pfsense-config` could be constants, or PHP could stop passing defaults; about 10 lines plus header text.
- Sources: intent:2
- Cleanup: yes

## R3-54. Observer socket ownership claim is false without `--user`
- `DP/pfb_dns_proxy.py:19,433-448` (`serve_observer`); `DP/pfb_upstream_observer.py:91-94`
- Wrong: the docstring says the socket is "mode 0600, so only its owner (the user Unbound runs as) can report". The owner is the user the proxy runs as, which is Unbound's user only with `--user unbound`; the documented default keeps root, and nothing checks that Unbound can reach the socket.
- Scenario: the proxy is started as the module header shows (lines 6-7, no `--user`) with forwarding on.
- Consequence: the socket is root-owned 0600; Unbound (user `unbound`) gets `EACCES` on every `sendto`, which the observer swallows. Upstream-block logging is silently off, with no log line on either side.
- Sources: intent:3
- Cleanup: no

## R3-55. `pfb_upstream_observer.py` lacks `from __future__ import annotations` and type hints
- `DP/pfb_upstream_observer.py:47,60,66,70,80` and the file as a whole
- Wrong: `.agents/context/lang-python.md` requires "target Python 3.11+; `from __future__ import annotations`. Type-hint new functions". The file has neither; none of its five functions has a type hint. It is the only file in both scoped directories without the import.
- Scenario: n/a.
- Consequence: rule violation in a new shipped file.
- Sources: intent:5
- Cleanup: no

## R3-56. Injected `PKT_*` names are not declared in the stub; seven injected names have no consumer
- `DP/unbound_shim.py:45,47,49,382-388`
- Wrong: `lang-python.md` requires new injected symbols to be declared in `stubs/python/unboundmodule.py`; the shim injects `PKT_AD`, `PKT_CD`, `PKT_TC` onto `builtins` and the stub does not declare them. Separately, `pfb_unbound.py` imports none of `PKT_AA/AD/CD/TC`, `sec_status_bogus/secure/unchecked`, so these seven are injected for no consumer.
- Scenario: n/a.
- Consequence: remove seven names from `__all__` (and four rows of `_PKT_WIRE`), or declare the three in the stub. `T/test_unbound_shim.py:62` compares values only for names `pfb_unbound.py` imports, so the extra ones are unpinned.
- Sources: intent:6
- Cleanup: yes

## R3-57. Tests assert a wall-clock ceiling (`elapsed < 0.05`)
- `T/test_hostile.py:38,89-93,106-113`
- Wrong: `.agents/policy/testing.md` ("duration never an assertion"): "never elapsed-wall-clock floors or ceilings". Two tests assert `time.perf_counter() - started < SLOW` with `SLOW = 0.05`. The name "…without_being_parsed" is supported only by that timing; a parse that fails fast passes too.
- Scenario: a loaded CI runner, or `-n auto` (the repo default, `pyproject.toml:112`) on a busy host.
- Consequence: flaky red unrelated to the code, and "not parsed" is not actually asserted. A spy on `dnswire.parse` would assert the claim without a clock. (tests-ui:5, kept in R3-58, makes the same point for `:93` and `:113` and adds that at `:93` the timing assert is not what detects the defect.)
- Sources: intent:7
- Cleanup: no

## R3-58. Tests coordinate with fixed sleeps and timing margins
- `T/test_hostile.py:146-176` (`165-167`, `timeout=0.3` at `155,363`), `292`
- Wrong: `lang-python.md` "No fixed-time waits to coordinate concurrency (issue #456)"; `testing.md` "Assert absence only after a completion/drain barrier … never … fixed sleeps as coordination". Lines 165-166 poll with `sleep(0.01)` (the wait `while len(collector.replies) < 4` has no bound of its own), line 167 sleeps 0.3 s to assert that six replies do not arrive, line 292 sleeps 0.1 s "to let the upstream's close arrive". In the UDP-cap test ten datagrams are sent, the cap is 4, the upstream timeout 0.3 s; `(forwarded, answered) == (4, 4)` and "one warning" hold only when the proxy has read all ten datagrams before the first four time out (asyncio reads one datagram per loop iteration).
- Scenario: a loaded runner (`-n auto` plus Docker builds in the same job) stalls the loop for more than 0.3 s in the middle of the burst; or at 292 the close has not arrived and the second query reuses the connection.
- Consequence: spurious failures (5 or more forwarded, two "in flight" warnings) and order- and time-dependent verdicts on the "reopened once" path; rule violations. tests-ui:5 also cites the `elapsed < 0.05` asserts of R3-57.
- Sources: intent:8, tests-ui:5
- Cleanup: no

## R3-59. The same pure operation is run twice on the same input ("Normalize once")
- `DP/dnswire.py:372,376,378,380`; `DP/pfsense_dot.py:86`; `DP/pfb_dns_proxy.py:181,183`
- Wrong: `.agents/policy/coding.md` "Normalize once": `rtype.upper()` twice, `int(ttl)` twice, `int(port)` twice in two places.
- Scenario: n/a.
- Consequence: bind once in each of the four places; `rr_from_text` runs for every answer the module builds.
- Sources: intent:9
- Cleanup: yes

## R3-60. Callback kind is a bare `str`
- `DP/unbound_shim.py:75,95-107,346-367`; `DP/pfb_dns_proxy.py:411-413`
- Wrong: `coding.md` ADR-28 item 1 asks for `enum.Enum` / `typing.Literal` for mode values; the callback kind (`"reply"`, `"reply_servfail"`, `"query_response"`, …) is a bare `str` in new code. Whether a callback kind counts as a mode value is the author's call.
- Scenario: n/a.
- Consequence: use a `Literal` or an enum for `kind`.
- Sources: intent:10
- Cleanup: no

## R3-61. Uninstall and restore machinery serves only in-process tests
- `DP/unbound_shim.py:424-481` (`_Saved`, `_MISSING`, `uninstall()`, the "already installed" guard); `DP/pfb_dns_proxy.py:111,118,125,135` (`_stderr_before_boot` restore)
- Wrong: on the appliance the process exits right after `shutdown()` or a failed `boot()`; restoring `builtins`, `sys.modules`, `sys.path` and `sys.stderr` has no observer there.
- Scenario: n/a.
- Consequence: about 45 lines could move to the test fixtures; production needs only `install()` and `module.deinit()`.
- Sources: intent:11
- Cleanup: yes

## R3-62. `Frontend`/`serve` parameters that production always leaves at their default
- `DP/pfb_dns_proxy.py:303-304,309-310` (`max_udp_inflight`, `max_tcp_clients`), `710-711,752-758` (`stop=`, `on_ready=`)
- Wrong: `serve()` is called once as `serve(parse_args(argv))` and `Frontend` once with three arguments; the parameters exist for the tests.
- Scenario: n/a.
- Consequence: remove four parameters; tests can monkeypatch the constants (they already do for `TCP_IDLE_TIMEOUT`).
- Sources: intent:12
- Cleanup: yes

## R3-63. Shim and codec fields nothing in production reads
- `DP/unbound_shim.py:161-189,245` and others; `DP/dnswire.py:118-120`; `DP/pfb_dns_proxy.py:337,354`
- Wrong: unused: `query_info.qname`, `qclass_str`, `reply_info.rrset_count`, `.authoritative`, `RRSetData.rr_ttl` and `rrsig_count`, `ReplyAddr.port`/`client_port` (always 0), `module_qstate.query_flags` (written, never read), `DNSMessage.default_ttl` and `.question`, `module_env.cfg/.worker`, `_MODULE_COUNT = 16`, and `Message.opcode` (while `resolve()` recomputes `(flags >> 11) & 0xF` by hand). Only tests read them.
- Scenario: n/a.
- Consequence: delete about 30 lines, or use `Message.opcode` at the one place that needs it.
- Sources: intent:13
- Cleanup: yes

## R3-64. `_unmapped`/`proxy_endpoints` handle address forms that cannot occur
- `DP/pfb_dns_proxy.py:163-176`; `T/test_frontend_e2e.py:340-349`
- Wrong: `bind()` makes every IPv6 TCP socket v6-only and the launcher passes only concrete, non-link-local, non-wildcard addresses (`INC:4003-4012`), so an IPv4-mapped peer and a local address of the other family do not happen. The UDP socket does not set `IPV6_V6ONLY` (see R3-20) but is bound to one concrete IPv6 address.
- Scenario: n/a.
- Consequence: `proxy_endpoints` shrinks to stripping the scope id (about 8 lines and 3 test rows). To settle: confirm no supported path passes `::`.
- Sources: intent:14
- Cleanup: yes

## R3-65. `ensure_stderr_sink` handles a state the header says does not exist on the appliance
- `DP/pfb_dns_proxy.py:52,104-108`
- Wrong: the header says "The module expects /var/log/pfblockerng to exist, as on pfSense"; the test comment says the case was "seen when /var/log/pfblockerng is absent", which is the developer host.
- Scenario: n/a.
- Consequence: move to the test fixture (5 lines) unless the directory can be missing at boot (RAM-disk `/var`). Also, the check runs after the privilege drop, so "unusable" then means "not writable by `unbound`".
- Sources: intent:15
- Cleanup: yes

## R3-66. Hand-rolled SIGALRM test timeout duplicates the pinned `pytest-timeout`
- `T/hang_guard.py` (31 lines); `T/conftest.py:15`; `T/test_hostile.py:243-256`
- Wrong: the repository already pins `pytest-timeout==2.4.0` (`pyproject.toml:78`, smoke group) and registers its `timeout` mark (`:126`). Also `testing.md` wants the outer watchdog to "report `STUCK/ENVIRONMENT` distinctly"; this one raises `TimeoutError("test exceeded … s: hung?")`.
- Scenario: n/a.
- Consequence: replace with the existing dependency (moved to the dev group) or justify; about 45 lines. The plugin is installed in the smoke env only, so the author may have avoided a dev dependency on purpose.
- Sources: intent:16
- Cleanup: yes

## R3-67. Test named "clears_rd" pins only the `rd=False` side
- `T/test_frontend_e2e.py:95-98`
- Wrong: `_answer` copies RD from the query (`DP/pfb_dns_proxy.py:258`); the test sends `rd=False` and asserts RD is 0, so it pins "RD is not set when the client did not set it", not a clearing.
- Scenario: n/a.
- Consequence: rename and add the `rd=True` side (`testing.md`: "Boolean gets off and on").
- Sources: intent:17
- Cleanup: no

## R3-68. The CLI-defaults test checks 4 of 9 documented options; `--timeout`'s default is unpinned
- `T/test_frontend_e2e.py:392-396`
- Wrong: `test_cli_defaults_match_the_documented_contract` covers four options; `--dot`, `--pfsense-config`, `--user`, `--no-module` are pinned elsewhere and `--timeout 5` nowhere.
- Scenario: n/a.
- Consequence: the documented default of `--timeout` (header line 15) has no test.
- Sources: intent:18
- Cleanup: no

## R3-69. Prototype leftovers and a duplicated option list
- `DP/pfb_dns_proxy.py:1,9-19,671,672-687`; `T/frontend_constants.py:13` (`PROTO_DIR`)
- Wrong: the shipped file and its `--help` name the prototype issue #3512, not #3515; the tests call the shipped directory `PROTO_DIR`; the option list exists twice (header and argparse help), while `coding.md` keeps usage in the header "unless script itself prints equivalent `--help`/usage".
- Scenario: n/a.
- Consequence: rename; keep one option list.
- Sources: intent:19
- Cleanup: yes

## R3-70. `__pycache__` files are written into the package directory and survive uninstall
- `DP/pfb_dns_proxy.py:6`; `src/usr/local/pkg/pfblockerng/pfb_python.sh`
- Wrong: the proxy imports its four sibling modules as root before the privilege drop, so CPython writes `dns_proxy/__pycache__/*.pyc`; no `-B` or `PYTHONDONTWRITEBYTECODE` in the launcher or wrapper, and nothing in the uninstall path removes them.
- Scenario: enable the proxy once, then uninstall the package.
- Consequence: files the package does not own stay behind in `/usr/local/pkg/pfblockerng/dns_proxy/`. The PR body's list of what uninstall removes does not cover this.
- Sources: intent:23
- Cleanup: no

## R3-71. PR-body evidence refers to an older commit and has no artifact
- PR body, "Evidence" (no `file:line`)
- Wrong: gates are cited at `7d2b3b7fa`; the reviewed head is `8ce115ea`. The "red→green proof … each with scratch mutations" and "7-model review" claims have no artifact in the checkout. The smoke count is consistent (16 test functions in `tests/smoke/test_smoke_dns_proxy.py`).
- Scenario: n/a.
- Consequence: the evidence may describe an older commit; the checkout has no history to relate the two.
- Sources: intent:25
- Cleanup: no

## R3-72. Two `NEEDS_ROOT` test ids are missing from the skip allowlist
- `tests/skip-allowlist.txt:79-81`; `T/test_privilege_drop.py:254-266`
- Wrong: four tests carry `NEEDS_ROOT`, but the allowlist records only the two ids of `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user`. The ids of `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody]` / `[root]` are missing; the allowlist comment says "these two".
- Scenario: CI runs pytest as a non-root user on `ubuntu-latest`, then `scripts/check_skip_allowlist.py --suite pytest` (`.github/workflows/test.yml:158-168`; same in `scripts/agent/run-gates.sh:174`).
- Consequence: the skip gate reports two unlisted skips and the pytest job goes red on every non-root run, although no test failed. Not run; `check_skip_allowlist.py` itself was not read.
- Sources: tests-ui:1
- Cleanup: no

## R3-73. The "empty upstream datagram" test cases never send an empty datagram
- `T/test_hostile.py:343-346,377-379,386-392`
- Wrong: the fake Unbound sends with `transport.sendto(reply, addr)`; on the pinned Python 3.11 `_SelectorDatagramTransport.sendto` returns at once for empty data, so `b""` never reaches the wire (confirmed in the 3.11 interpreter; 3.13 removed the early return).
- Scenario: `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout[empty]` and the `b""` element of `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives`.
- Consequence: both pass without the proxy ever receiving an empty upstream datagram; a `_ReplyCatcher` that mishandled one would ship with these tests green. Send it from a plain `socket` in the fake.
- Sources: tests-ui:2
- Cleanup: no

## R3-74. A Docker image build can run inside the 60 s per-test alarm
- `T/test_unbound_clause_shape.py:80-105` (`_unbound`); `T/hang_guard.py:18-31`
- Wrong: `_unbound()` is a context manager called inside the test body and builds the image when absent (`BUILD_TIMEOUT = 900`); the alarm is 60 s. `hang_guard.py` says the alarm does not cover the image build, which is true for the module-scoped fixtures of `test_integration_unbound.py` but not here.
- Scenario: fresh runner, no cached image, `-n auto`: an xdist worker gets a clause-shape test before any worker finished the image build; the pull plus `apt-get install` takes longer than 60 s.
- Consequence: `TimeoutError: test exceeded 60 s: hung?` while `docker build` was still working; the verdict depends on test distribution and network speed and the message blames a hang. In serial file order the fault hides. Two workers can also build the same tag at once (harmless but slow).
- Sources: tests-ui:3
- Cleanup: no

## R3-75. Test ports are reserved by bind-then-close and used later
- `T/dot_helpers.py:23-26` (`free_port`); `T/test_integration_unbound.py:149-152,183-195`; `T/test_listen_errors.py:38-42` (`busy_port`); users at `T/test_dot.py:222`, `T/test_privilege_drop.py:59`, `T/test_no_module.py:311`, `T/test_integration_unbound.py:360,419`
- Wrong: the suite runs under `-n auto` and nearly every test binds ephemeral UDP and TCP ports. `_free_port` probes TCP only, but Unbound must bind UDP and TCP on it seconds later, after `docker run`. `busy_port` is free on `127.0.0.2` TCP only, yet the test then needs `127.0.0.1:<port>` free for TCP and UDP. `dead_upstream = free_port()` assumes nothing listens there for the rest of the test.
- Scenario: another worker's ephemeral socket lands on the port between the probe and its use.
- Consequence: flaky failures with misleading text: Unbound never logs "start of service", `ListenError: no address could be bound`, a DoT bind skipped so `[plain, dot] = ...` fails to unpack, or a SERVFAIL assertion that meets another test's fake upstream. Frequency unknown.
- Sources: tests-ui:4
- Cleanup: no

## R3-76. Unpinned: TCP/DoT client outcome when a fresh upstream connection fails or stays silent
- `DP/pfb_dns_proxy.py:642-659` (`_TcpUpstream.__call__`)
- Wrong: every test with a dead or silent upstream asks over UDP (`T/test_frontend_e2e.py:456`, `T/test_no_module.py:92,311`, `T/test_hostile.py:146`) or asks a blocked name over TCP; the only TCP failure test (`T/test_hostile.py:279`) covers the reused-connection retry.
- Scenario: remove `asyncio.wait_for(..., self.timeout)` from the two reads at `:653-654`, or let a fresh-connection failure raise instead of returning `None`.
- Consequence: a regression ships in which a TCP/DoT client hangs forever when Unbound stalls (holding one of 128 slots), or gets a traceback per query instead of one warning and a SERVFAIL.
- Sources: tests-ui:6
- Cleanup: no

## R3-77. Unpinned: the idle timeout on the TCP body read
- `DP/pfb_dns_proxy.py:540`
- Wrong: `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout` sends nothing, so only the 2-byte length read at `:539` is exercised (`T/test_connection_limits.py:250-271`, `T/test_hostile.py:209-237`).
- Scenario: drop the `wait_for` around `reader.readexactly(size)`; all tests stay green.
- Consequence: a client that sends a length prefix and then stalls keeps its slot for good; 128 of them shut out TCP and DoT.
- Sources: tests-ui:7
- Cleanup: no

## R3-78. Unpinned: IPv6 service end to end
- `DP/pfb_dns_proxy.py:163-176,210`; `DP/proxyv2.py` INET6 branch
- Wrong: no test binds an IPv6 listener or sends a query from an IPv6 client; `proxy_endpoints` and `proxyv2.header` are tested as pure functions only. The real Unbound in `test_integration_unbound.py` runs `do-ip6: no` and sees only `127.0.0.x` clients, so nothing shows that Unbound accepts an INET6 PROXYv2 header over its IPv4 loopback port and applies access control and logging to that client. The module docstring lists `--listen ::1` as normal use.
- Scenario: break the family choice in `bind()`, the 4-tuple slicing of an IPv6 peer address, or scope-id handling; or Unbound rejects the mixed-family header.
- Consequence: IPv6 LAN clients lose DNS (bind skipped with a warning, or every forwarded query SERVFAIL or REFUSED) with the suite green.
- Sources: tests-ui:8
- Cleanup: no

## R3-79. Unpinned: header and EDNS details of replies the proxy builds
- `DP/pfb_dns_proxy.py:245-260` (`_edns_for`, `_error`, `_answer`)
- Wrong: (a) `_error` echoing an OPT: no test sends an EDNS query that ends in SERVFAIL or a bare NXDOMAIN. (b) The DO bit echoed to the client is asserted only on the chase sent to Unbound (`T/test_safesearch.py:168-179`). (c) CD copied from the query: no query sets CD. (d) AA taken from the module's message: the e2e asserts mask the flags with `QR|RD|RA` (`T/test_frontend_e2e.py:65-101,227-233`).
- Scenario: return `[]` from `_edns_for`, drop `dnswire.CD` from either mask, or drop `msg.rep.flags & dnswire.AA`; only `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` notices, and only for the block answer's OPT presence.
- Consequence: clients that sent EDNS get error replies without OPT, answers without their DO bit, or a wrong AA/CD bit; validating stubs and resolvers behind the box retry or fall back.
- Sources: tests-ui:9
- Cleanup: no

## R3-80. Unpinned: `\DDD` and `\x` escapes from presentation text back to wire
- `DP/dnswire.py:158-171` (`name_to_labels`)
- Wrong: `test_names_round_trip_escaped_labels` checks `\.` in both directions but `\001` only wire-to-text. Every reply the proxy builds re-encodes the parsed question through this path.
- Scenario: break the `\DDD` branch; then a query whose name has a space, a control byte or a byte above 0x7E is answered by the proxy itself.
- Consequence: the question section of the reply differs from the query, or `encode` raises and the client gets nothing; clients discard the mismatched reply.
- Sources: tests-ui:10
- Cleanup: no

## R3-81. Unpinned: Unbound itself answering SERVFAIL with the module loaded
- `DP/pfb_dns_proxy.py:366-374,409-415`
- Wrong: the tests cover REFUSED from Unbound (`T/test_frontend_e2e.py:236`) and SERVFAIL made by the proxy, not a relayed rcode-2 reply (`return_rcode` 2, `reply_servfail` callback, bytes relayed). The same path is where R3-44 claims a defect.
- Scenario: change the `base_rcode` rule or the callback choice for a relayed error.
- Consequence: upstream SERVFAILs logged through the wrong callback (or not at all), or replaced by a proxy-built SERVFAIL that loses Unbound's EDE.
- Sources: tests-ui:11
- Cleanup: no

## R3-82. `FakeAuthoritative` responder thread dies silently on any error
- `T/frontend_helpers.py:146-161` (`FakeAuthoritative._serve`)
- Wrong: no error handling: `self.unbound.answer(data)` raising ends the daemon thread; the fixture is module-scoped.
- Scenario: one stray or unparseable datagram early in `test_integration_unbound.py`.
- Consequence: every later test in the module fails after 10 s with "STUCK"/"no log line containing ..." and nothing points at the dead responder.
- Sources: tests-ui:13
- Cleanup: no

## R3-83. Test fixtures let the real `init_standard()` touch `/var/log/pfblockerng`
- `T/conftest.py:38-50` (`booted`) and each `quiet_boot`/`boot_without_log_files`; `M:1612-1623`
- Wrong: the fixtures patch `pfb_log` only after `boot()` returns; by then `init_standard()` has run its write-access loop on `/var/log/pfblockerng/{dnsbl,dns_reply,unified}.log` and renames any that exists and is not writable. The real-process tests (`T/test_dot.py:300`, `T/test_privilege_drop.py:254`, as root) also let the child create `/var/log/pfblockerng/py_error.log`.
- Scenario: the suite runs on a host that has `/var/log/pfblockerng` (a dev box with the package's layout, or a root run).
- Consequence: the test run renames or creates files outside its temp directories; the tests are not self-contained and their side effects differ by host.
- Sources: tests-ui:14
- Cleanup: no

## R3-84. Test gap: hop-limit boundary pinned only at 100 and 200
- `T/test_hostile.py:89-98`
- Wrong: `_MAX_HOPS = 127` has no test at the boundary itself.
- Scenario: an off-by-one change to the limit.
- Consequence: passes unnoticed.
- Sources: tests-ui:closing-1
- Cleanup: no

## R3-85. Test gap: `MAX_REPORT_QNAME` accepted boundary and empty `qname` rejection
- `DP/pfb_dns_proxy.py:267-291` (`_upstream_report`; line as given by the tests-ui walk)
- Wrong: the cap is pinned at 1025 (rejected) but not at 1024 (accepted); the empty `qname` rejection is unpinned.
- Scenario: an off-by-one change, or dropping the empty check.
- Consequence: passes unnoticed.
- Sources: tests-ui:closing-2
- Cleanup: no

## R3-86. Test gap: `boot()` when `init_standard()` returns false
- `DP/pfb_dns_proxy.py:104-135`
- Wrong: the uninstall and stderr restore on that path have no test.
- Scenario: a regression in that failure path.
- Consequence: passes unnoticed.
- Sources: tests-ui:closing-3
- Cleanup: no

## R3-87. Test gap: default `--listen` fallback and SIGINT
- `DP/pfb_dns_proxy.py` (`serve`; no line given)
- Wrong: the fallback `["127.0.0.1"]` in `serve()` is unpinned (the `parse_args` test checks only `None`); SIGINT is unpinned.
- Scenario: a change to either.
- Consequence: passes unnoticed.
- Sources: tests-ui:closing-4
- Cleanup: no

## R3-88. Test gap: `_forward_udp`'s `error_received` path
- `DP/pfb_dns_proxy.py:599-629`
- Wrong: with a dead upstream the test passes either through the ICMP error or through the 5 s timeout.
- Scenario: the fast-fail path stops working.
- Consequence: a latency regression passes. (R3-3 questions the fast-fail behaviour itself.)
- Sources: tests-ui:closing-5
- Cleanup: no

## R3-89. Test gap: observer script paths
- `DP/pfb_upstream_observer.py` (no line given)
- Wrong: `reply_list is None` (client `""`), `deinit`, and the socket-creation failure in `init_standard` have no test on the observer side; its unit tests feed it the shim's own objects, so pythonmod fidelity rests on the Docker test alone.
- Scenario: a regression in one of those paths, or a difference between the shim's objects and pythonmod's.
- Consequence: passes unnoticed.
- Sources: tests-ui:closing-6
- Cleanup: no

## R3-90. `test_install_failure_leaves_nothing_behind` does not assert `sys.modules["pfb_unbound"]`
- `T/test_unbound_shim.py` (no line given)
- Wrong: the restore of `sys.modules["pfb_unbound"]` is not asserted, although the repo-wide conftest keeps its own copy there.
- Scenario: `install` failure leaves the module entry replaced.
- Consequence: passes unnoticed.
- Sources: tests-ui:closing-7
- Cleanup: no

## R3-91. Several test waits have no bound of their own
- `T/test_connection_limits.py:204,238,262`; `T/test_hostile.py:165`
- Wrong: the waits fail only at the 60 s alarm, with no message.
- Scenario: the awaited condition never comes.
- Consequence: a 60 s stall and an uninformative failure.
- Sources: tests-ui:closing-8
- Cleanup: no

## R3-92. Nothing checks that `conftest.py` still imports `hang_guard`
- `T/conftest.py:15`; `T/hang_guard.py`
- Wrong: the alarm test loads the guard with `-p hang_guard`, so it passes even if the conftest import is removed.
- Scenario: the import is dropped.
- Consequence: the suite loses its hang guard with all tests green.
- Sources: tests-ui:closing-9
- Cleanup: no

## R3-93. Tests rest on host assumptions
- `T/` generally (no line given)
- Wrong: every `127.0.0.x` address is local (Linux only); `203.0.113.9` is unbindable (false with `ip_nonlocal_bind=1`); the user `nobody` exists; UDP/TCP port 9 is closed; the Docker daemon lets container root send to a 0600 Unix socket in a bind mount (false with userns-remap).
- Scenario: a host where one assumption fails.
- Consequence: wrong verdicts by host; with userns-remap the observer tests end "STUCK".
- Sources: tests-ui:closing-10
- Cleanup: no

## R3-94. `test_unbound_clause_shape.py` reads its clause from a PHP test's constant
- `T/test_unbound_clause_shape.py` (no line given)
- Wrong: it verifies what that PHP test pins, one step removed from the PHP code.
- Scenario: the PHP code and the PHP test constant drift apart.
- Consequence: the Docker test keeps passing on a clause production no longer emits.
- Sources: tests-ui:closing-11
- Cleanup: no

## R3-95. `AUTHORITATIVE` module constant is mutated by tests
- `T/test_integration_unbound.py` (`unbound.zone`; no line given)
- Wrong: tests mutate a module constant through `unbound.zone`.
- Scenario: n/a; names are unique.
- Consequence: no verdict changes today.
- Sources: tests-ui:closing-12
- Cleanup: no

## Notes outside the candidate lists (not counted)

Remarks from the reports' "Outside my area" sections that match no candidate above; kept so nothing is dropped.

- limits: identical concurrent queries are not merged as Unbound's mesh merges them, so the module sees and logs each one separately.
- intent: `DP/pfb_dns_proxy.py:399`: the chase always sets RD and drops the client's CD.
- intent: `DP/pfb_dns_proxy.py:258`: `_answer` builds flags without the rcode of `msg.rep.flags`; a module-replaced message whose flags carry NXDOMAIN would go out as NOERROR. (Runtime's walk traced this and judged it unreachable.)
- boundaries: `DP/unbound_shim.py:457-459`: a failed `init_standard()` removes the builtins while threads the module already started keep running.
- tests-ui: the DNS Proxy help text (`pfblockerng_dnsbl.php:2879-2884`) forbids Listen Port 5353/5354 and the pre-walk scout found no check in the save path; not verified.
- runtime: SIGHUP is not handled (default kill, no `deinit`); the rc script uses TERM. Listeners not yet served leak if `serve_listeners` raises midway (the process exits).

## Counts

| Area | Raw candidates read |
|---|---|
| runtime | 25 |
| limits | 24 |
| boundaries | 18 |
| intent | 25 |
| tests-ui | 28 (16 numbered + 12 closing-row bullets) |
| Total | 120 |

Distinct entries: 95.
