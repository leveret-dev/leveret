# Claims to judge (pfBlockerNG)

## M5. A module that cannot boot ends the proxy; LAN DNS stays down in a relaunch loop
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:114-127`, `:736-740`, `:765-771`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:449-453`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:765-771`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:114-127`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:736`
- What is wrong: `main()` handles only `DropError` and `ListenError`. A boot failure (`pfb_unbound.py` or its ini missing or unreadable by `unbound`, import error, `init_standard()` false or raising, `chdir` failing) is an uncaught exception: traceback, exit. There is no forward-only fallback, although DoT and observer failures degrade and keep serving, and `--no-module` shows the proxy can serve without the module. The reason is a raw traceback, not the documented `pfb_dns_proxy: <reason>` line. Further detail: a module that fails to import, `init_standard()` returning False (`RuntimeError("pfb_unbound.init_standard() failed")`), a missing module directory, or an observer/listener error after boot is not caught.
- Scenario: `/var/unbound/pfb_unbound.py` missing or failing to initialise after an upgrade or partial sync, while the Resolver is moved off port 53. Ran `--module-dir /nonexistent`: `FileNotFoundError` traceback. Further detail: broken or absent `pfb_unbound.py`/ini in `/var/unbound` (package upgrade, before the first DNSBL build).
- Consequence: Unbound no longer listens on 53; the proxy binds, fails and exits every 5 s under `daemon -r -R 5`, appending a traceback each time. LAN DNS is fully down, not merely unfiltered. Queries queued in the bound sockets are lost at each attempt. Further detail: a traceback every 5 s in the unrotated `dns_proxy.log`, for ever, with DNS down; for `init_standard()` False the text does not say which registration failed. Each relaunch re-reads the lists.

## M9. The module decides before Unbound's local zones, local data and cache
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:353-359`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7513-7670` (only `.in-addr.arpa` skipped at `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7532`); `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:353-360`
- What is wrong: inside Unbound, local-zone and local-data answers (host overrides, DHCP-registered names, the LAN domain) and cache hits are served before the python module runs. In the proxy the module decides first for every query and only deferred queries reach Unbound. Further detail: inside Unbound, local-data answers (pfSense Host Overrides, DHCP registrations, domain overrides) are given before the module chain; in the proxy the module decides first.
- Scenario: a host override or local-data name that also matches a DNSBL feed, a user regex, IDN mode, noAAAA, SafeSearch, or whose TLD is not in the TLD-Allow list (`lan`, `home.arpa`, `ip6.arpa` PTR names). Further detail: a Host Override exists for a name that a feed, TLD block, regex rule, noAAAA or SafeSearch also matches.
- Consequence: the name is sinkholed, NXDOMAIN or NODATA although the Resolver holds a local answer that used to win. With TLD-Allow on, every local-domain host can stop resolving once the proxy is enabled. `tests/dns_proxy/test_integration_unbound.py:291` pins REFUSED only for a name the module allows. Further detail: the client gets the block / SafeSearch / NODATA answer; the override is ignored. Unbound's ordering is from memory.

## M14. While Unbound restarts, every forwarded query is answered SERVFAIL at once
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:604-629`, `:642-659`, `:349-351`, `:361-363`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:349-351`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:361-363`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:380-381`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:608-610`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613-629`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:642-659`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:13538-13541`
- What is wrong: one UDP datagram is sent to Unbound and never resent. A closed port returns ICMP port-unreachable through `error_received`, TCP gets ECONNREFUSED; the proxy answers SERVFAIL immediately, with no retry and no wait up to `--timeout`. Further detail: a UDP forward that gets ICMP port-unreachable sets the exception in `_ReplyCatcher.error_received`, `_forward_udp` returns None at once and `resolve` answers SERVFAIL; on TCP a refused connect returns None. Nothing holds or retries.
- Scenario: any Unbound restart or reload while the proxy keeps running (pfSense restarts Unbound on many events; a DNSBL reload restarts Unbound and then the proxy, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:13538-13541`). Further detail: pfSense restarts or reloads Unbound (config changes, DHCP registration, the apply's own Resolver restart, which restarts the proxy only afterwards).
- Consequence: a short restart that clients used to ride out by retransmitting into silence becomes an immediate SERVFAIL, which stub resolvers treat as final; one log line per query as well. Further detail: before the change a client got no answer and retried after its own timeout, usually succeeding; now it gets a failure within milliseconds, and stubs that treat SERVFAIL as final report a resolution failure. One warning line per query.

## M19. EDNS(0) padding is lost for DoT clients
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:515-555`, `:632-664`
- What is wrong: Unbound pads only when the query arrived on a TLS comm point (`msgparse.c:1029-1038`, `msgencode.c:960`). The proxy terminates TLS and forwards plain TCP plus PROXYv2, so Unbound never pads; the proxy's own answers never pad either. RFC 7830 section 4: a responder MUST pad when the query carried the Padding option.
- Scenario: a DoT client (Android Private DNS, stubby, systemd-resolved) sends queries with the Padding option.
- Consequence: response sizes on the encrypted channel are no longer padded to 468-byte blocks; the traffic-analysis protection clients had with the Resolver's own DoT goes away silently.

## M21. DoT ignores the TLS settings the Resolver honoured from Custom Options
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` (whole); `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:696-704`
- What is wrong: only `sslcertref` and `tlsport` are read; `tls-ciphers`, `tls-ciphersuites`, `tls-min-version` are ignored and Python `ssl` defaults apply.
- Scenario: an operator who restricted ciphers or protocol versions for compliance.
- Consequence: the restriction silently stops applying to DoT once the proxy is on.

## M23. Shutdown runs the module's `deinit` with no time budget; the rc script sends KILL 5 s after TERM
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:130-135`, `:487-503`, `:759-762`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948-4031`, `:968-972`, `:1018-1024`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4064-4099`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:130-135`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:756-762`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:963-972`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1022-1026`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948-4030`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4065-4100`
- What is wrong: `deinit` runs synchronously on the loop thread after `frontend.stop()`: up to five thread joins of 5 s each (worst case 25 s); on FreeBSD each watcher sits in `kqueue.control(None, 1, 2.0)` which the stop Event does not wake. The DB worker and log listener drain only after the watcher joins. While `deinit` blocks the loop runs no signal handler. The rc stop sends KILL 5 s after TERM. Further detail: rc stop sends TERM, then KILL at 5 s. `shutdown(module)` calls `deinit()` synchronously, which joins up to five threads with `join(timeout=5)` each. On FreeBSD each watcher waits in `kqueue.control(None, 1, 2.0)`, woken only by its timeout or a directory event, not by the stop Event; `frontend.stop()` unlinks `pfb_upstream.sock` in the watched directory just before, which puts all watchers into a fresh 2 s wait (about 4-6 s with two or three watchers, argued not measured).
- Scenario: stop or restart (every DNSBL reload restarts the proxy) while a module thread is busy or slow to wake. Further detail: an ordinary stop or restart (every full reload) with `python_control` on; or a watcher busy in a swap, or a DB/async worker with a backlog.
- Consequence: KILL lands mid-`deinit`: queued counters and log lines are lost, sqlite files closed uncleanly, stale observer socket and pidfiles left, "ignored TERM for 5 s" logged. Inside Unbound the same `deinit` had no such deadline. Further detail: the proxy is killed inside `deinit`: unflushed counters and queued log lines are lost, the observer socket file stays behind, and syslog says "ignored TERM for 5 s". Port 53 is already closed for the whole wait on every restart. A TERM during module boot kills the process outright (handlers are installed only after boot, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:754-757`). Inside Unbound the same `deinit` has no 5 s deadline. Tests assert exit 0 on SIGTERM only with idle watchers on Linux (see M182).

## M24. "The proxy exits only when no plain address binds" is not true
- Where: PR body "Shipped proxy"; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:38-39`, `:723`, `:735-736`, `:765-771`
- What is wrong: the proxy also exits on an unknown user or refused drop, on any module boot failure (uncaught), on a DoT temp-file `OSError`, and on a non-`OSError` from `bind()` (`--port 70000` gives `OverflowError`).
- Scenario: `/var/unbound/pfb_unbound.py` missing or failing to import at start.
- Consequence: relaunch loop every 5 s with every client-facing address down, while the text promises exit only for the no-address case.

## M26. A timeout on a reused upstream TCP connection is retried, not only an idle close
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:642-659` (comment at `:657`), docstring `:15`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:642-659`
- What is wrong: `reused` is true for any existing writer and the `except (OSError, IncompleteReadError, TimeoutError)` retries on a fresh connection for every failure. The comment says "a connection Unbound closed while idle gets one fresh try, nothing else does". `_forward_udp` never retries. Further detail: the comment says "a connection Unbound closed while idle gets one fresh try, nothing else does". The `except` covers `TimeoutError`, `OSError` and `IncompleteReadError`, and the retry condition is only `reused` (true for any second query on a connection).
- Scenario: second or later query on one client TCP/DoT connection; Unbound takes longer than `--timeout`. Further detail: a TCP or DoT client asks a fast name, then on the same connection a name Unbound takes longer than 5 s to resolve.
- Consequence: the query is sent to Unbound twice; the client waits 10 s or more instead of 5 s for its SERVFAIL; the connection's other queries wait behind it; every persistent TCP client doubles upstream load during a stall. `tests/dns_proxy/test_hostile.py:279` pins only the closed-while-idle case. Further detail: the connection is closed, the same query is sent again on a new one and waited for again: the client waits 2 x timeout (10 s) for one SERVFAIL, Unbound gets the query twice (two log lines, two observer reports), later queries on the connection queue behind it. The first query on a connection and every UDP query wait once. `tests/dns_proxy/test_hostile.py:279-303` covers only the closed-while-idle case.

## M29. `--timeout` bounds each await on the TCP hop, not the query; TCP replies are not matched to the query id
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:647-654` vs `:625`, `:605`, `:15`, `:384-404`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:15`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:384-404`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613-629`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:646-654`
- What is wrong: UDP uses one `wait_for` for the whole exchange. TCP applies `timeout` to connect, to the 2-byte length and to the body separately. TCP replies are not matched to the query id; UDP replies are. Further detail: the option text "wait for Unbound before answering SERVFAIL (default 5)" reads as a bound per query. UDP bounds the whole exchange once; TCP applies it separately to connect, to the 2-byte length and to the body (15 s per attempt, 30 s with M26); a SafeSearch name adds a second full `forward` for the chase; `drain()` has none (M28).
- Scenario: Unbound accepts and trickles; a slow resolution on a persistent TCP/DoT connection (first attempt 5+5, retry 5+5+5); a SafeSearch chase doubles it. Further detail: Unbound accepts but trickles, or is slow on both the name and the chase target.
- Consequence: a TCP/DoT query can take up to 3x `--timeout` per attempt, 25 s with the retry and 50 s with a chase, holding the client slot; the documented "wait for Unbound before answering SERVFAIL (default 5)" holds only for UDP. Further detail: a TCP/DoT client can wait 15-30 s or more holding one of the 128 slots where the option says 5.

## M33. An upstream SERVFAIL is logged and counted twice
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:368-372`, `:406-413`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480-3525`, `:3877-3888`, `:7691-7695`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:365-373`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:406-413`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3496-3521`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3877-3888`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7691-7695`
- What is wrong: for a SERVFAIL (or REFUSED) from Unbound the proxy gives MODDONE a non-None `return_msg` built from the error reply with `return_rcode = 2`. The module logs a `reply` row with the client address and enqueues `("resolver",)`; `_send` then fires `reply_servfail`, which logs a `servfail` row and counts again. Inside Unbound `return_msg` is NULL there, the MODDONE line is attributed to the resolver (127.0.0.1, not counted), so the count is 1. Further detail: the proxy stores Unbound's error reply as a non-None `return_msg` with `return_rcode = 2` and runs MODDONE; the module takes the `qstate.return_msg` branch, `get_details_reply("reply", ...)` with the client address: one `dns_reply.log` row and one `("resolver",)` counter increment. `_send` then fires `reply_servfail`, which logs and counts again. Inside Unbound the iterator leaves `return_msg` NULL on SERVFAIL, so MODDONE logs against 127.0.0.1/`resolver` and does not count. The proxy's own SERVFAIL paths skip MODDONE and count once.
- Scenario: any client query Unbound answers SERVFAIL (validation failure, unreachable upstream). Further detail: any query for which Unbound returns SERVFAIL (upstream down, DNSSEC bogus, unreachable authoritative).
- Consequence: `totalqueries` in `pfb_py_resolver.sqlite` rises by 2 per SERVFAIL; `dns_reply.log` gets two client-attributed rows. Further detail: probe output for one query: rows `...,reply,A,A,0,allowed.example,192.0.2.10,ServFail,unk` and `...,servfail,...`; counter tasks `[('resolver',), ('resolver',)]`. The Resolver total-queries counter (denominator of the dashboard block percentage) and the reply log double for every upstream failure. No test asserts the row count for a relayed SERVFAIL.

## M35. `return_rcode` from the first lookup survives the SafeSearch chase
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:368-376`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:393-404`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7295-7297`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7343-7383`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7690-7698`
- What is wrong: the first upstream reply sets `qstate.return_rcode` to its error rcode. The module plants the CNAME and asks restart without resetting it; `_chase_cname` replaces `return_msg` and leaves `return_rcode`. The module resets it only when the chase found an address or a baked address exists.
- Scenario: a SafeSearch CNAME entry with no baked address, Unbound answers the original name SERVFAIL/REFUSED, the chase finds no address of the asked type.
- Consequence: `_send` sees rcode != 0 and sends a bare SERVFAIL/REFUSED where Unbound's restarted iterator would give NOERROR + lone CNAME (the result `tests/dns_proxy/test_safesearch.py:218-224` pins after a first lookup that succeeded). The test covers only rcode 0.

## M36. Type names outside a 21-entry table read `TYPE<n>` where Unbound prints the mnemonic
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:35-57`, `:85-86`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:183-185`, `:219`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:35-57`, `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:85-86`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:183-189`, `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:219`
- What is wrong: `_TYPE_NAMES` has 21 entries; Unbound's sldns table names all assigned types (CAA, NAPTR, TLSA, SSHFP, HINFO, SPF, LOC, URI, AXFR/IXFR). `qclass_str` also gives `CLASS3` for CH where Unbound gives `CH` (not read by the module today). Further detail: `qtype_str`, `rk.type_str` and `qclass_str` come from `_TYPE_NAMES`; anything else is `TYPE<n>` / `CLASS<n>`. pythonmod uses `sldns_wire2str_type` / `sldns_wire2str_class`.
- Scenario: a client queries CAA or any type not in the table. Further detail: a query or answer of type NAPTR, CAA, TLSA, HINFO, SSHFP, SPF, URI, LOC, CDS, ZONEMD, or class CH (`version.bind`). Probe: `TYPE35`, `TYPE257`, `CLASS3`.
- Consequence: the module's reply and block logs show `TYPE257` where the same install showed `CAA`; anything keyed on the type text sees a different value in proxy mode. `tests/dns_proxy/test_unbound_shim.py:200` asserts `TYPE65280` only, so the gap is untested. Further detail: the type columns of `dns_reply.log` and `dnsbl.log` read `TYPE257` in proxy mode and `CAA` under Unbound; reports, filters and per-type statistics keyed on the text split. The names the module branches on (`A`, `AAAA`, `CNAME`, `PTR`, `SOA`, `NS`, `NSEC3`, `DNSKEY`, `DS`) are in the table.

## M37. Non-QUERY opcodes: silence from Unbound is a silent drop, not a logged SERVFAIL
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:337-338`; docstring `:15`, `:26-27`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:334-338`; docstring `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:15`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:26-28`
- What is wrong: for opcode != 0 the proxy returns `await forward(wire)` directly. `None` (timeout, no descriptor) means no reply and no log line, in both modes. Every other forwarding path turns `None` into a logged SERVFAIL; the docstring says "silence is a SERVFAIL". Further detail: the opcode path returns `await forward(wire)` raw; both sibling paths (`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:348-351`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:361-363`) turn None into SERVFAIL plus a warning. "silence is a SERVFAIL, as in the module mode" and the `--timeout` text hold only for opcode 0.
- Scenario: a NOTIFY, UPDATE or STATUS packet while Unbound is down, slow, restarting or out of descriptors. Further detail: NOTIFY/UPDATE/STATUS while Unbound is down, silent or restarting.
- Consequence: UDP client gets nothing; TCP/DoT client gets no frame and waits; nothing is logged. `tests/dns_proxy/test_frontend_e2e.py:192` covers the answering case only. Further detail: the UDP client gets nothing; over TCP the connection stays open with no frame; the log shows nothing. `tests/dns_proxy/test_frontend_e2e.py:192` tests only the answered case. Also: "every other query is forwarded to Unbound" / PR body "Everything else goes to Unbound" exclude QDCOUNT != 1, more than 8 extra records and unparseable questions, which the proxy answers FORMERR itself.

## M38. SIGTERM/SIGINT handlers are installed only after bind, drop, boot and listeners
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:736`, `:754-757`
- What is wrong: the handlers are added after `boot()`, `serve_listeners` and `serve_observer`.
- Scenario: TERM during boot (a restart requested right after a start; boot is the long step).
- Consequence: default action: the process dies with no `shutdown(module)`, although `init_standard` may already have started threads and opened sqlite. A SIGINT in that window is a traceback.

## M39. A proxy-built reply over 65535 bytes raises `struct.error` in the TCP handler
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:543-548`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:332`
- What is wrong: `struct.pack("!H", len(reply))` raises `struct.error`, which is not an `OSError`; only `OSError` is caught. Same for one RR's rdata over 65535 in `encode`. Rdata names are written uncompressed, so the re-encoded output is larger than Unbound's input.
- Scenario: SafeSearch chase over TCP: planted CNAME plus every answer RR of an upstream reply already near 64 KiB.
- Consequence: the TCP/DoT client loses its connection without a reply; an unhandled-exception traceback goes to the log (one report: to the logging root / `py_error.log`, not `dns_proxy.log`). The `finally` still frees the slot.

## M43. `--module-dir` is first on `sys.path` for the life of the process, and root is kept unless `--user` is given
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:448-456`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:19`, `:686`, `:734-736`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:448`
- What is wrong: `install()` puts `/var/unbound` at `sys.path[0]` until shutdown; every later import (lazy standard-library imports included) is looked up there first. `--user` defaults to keeping root. Further detail: every later import (lazy stdlib imports, the module's own imports) resolves in `/var/unbound` first.
- Scenario: the proxy is started without `--user` (by hand, a future caller, a test harness). Whoever controls the `unbound` account drops `pfb_unbound.py`, `pfb_dnsbl_regex_rules.py` or a file named after a late-imported standard-library module. Further detail: a file named like a stdlib or third-party module appears in `/var/unbound` (feed download, Unbound writing there, an operator's file).
- Consequence: code of the `unbound` account runs as root. Further detail: that file is executed in the proxy with the proxy's privileges (root in the M15 case), outside a chroot.

## M44. A chase that gets no reply from Unbound logs nothing
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:400-401`
- What is wrong: `_chase_cname` treats `forward` returning `None` as "no answers" silently; the two sibling call sites log `no reply from Unbound for ...`.
- Scenario: SafeSearch CNAME entry (duckduckgo, pixabay); Unbound does not answer the chase query.
- Consequence: the client silently gets the baked address or a lone CNAME; the operator has no trace that Unbound was unreachable for the target.

## M47. Queries are lost while the module boots; the docstring says none is
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:207-208`, `:213`, `:729-744`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:207-208`
- What is wrong: listeners are bound before `boot()` and served only after it. Datagrams wait only up to the socket receive buffer (FreeBSD default about 42 KiB, from memory) and TCP has `backlog=100`; boot loads every DNSBL list. The docstring claims "none is lost while the module boots". Further detail: "UDP datagrams wait in the socket until serve_listeners() reads them, so none is lost while the module boots." Only up to the receive buffer (and 100 for the TCP backlog).
- Scenario: any start or restart with large lists on a busy LAN. Further detail: a large feed set, a boot of many seconds, a busy LAN.
- Consequence: port 53 is open but silent for the whole boot; queries beyond the buffers are dropped; those that fit are answered seconds late in one burst (up to 512 forwarded at once) after clients gave up. Clients see timeouts, not refusals, so they do not fail over quickly. Further detail: queries beyond the buffer are dropped during every restart; the sentence says none.

## M48. The observer drops every `OSError` from `sendto` silently, for ever
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:60-63`, `:91-94`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:19`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:32-35`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433-456`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:747-749`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:91-98`
- What is wrong: the swallow covers the transient cases the comment names and permanent ones: `EACCES`, `ENOENT`, `ECONNREFUSED`, `EBADF` after `deinit()`. It never warns once, unlike the `except Exception` branch. Further detail: the socket is 0600 and owned by whoever the proxy runs as; the comment says "only its owner (the user Unbound runs as) can report". The observer's `except OSError: pass` treats `EACCES`, `ENOENT`, `ECONNREFUSED`, `EMSGSIZE` all as "the proxy is not listening"; the `except Exception` branch warns once, the `OSError` branch never. The proxy cannot know either.
- Scenario: the proxy runs as a user other than Unbound's, could not create its socket, or the two working directories differ. Further detail: the proxy started without `--user unbound` (the documented default and the docstring's own example) with Resolver forwarding; or Unbound running as another user; or the proxy running `--no-module` while Unbound still loads the observer.
- Consequence: upstream-block detection is silently dead; no log on either side says so. Further detail: upstream-block logging and the Upstream counter stay at zero with no message anywhere; the PR claim "Upstream-block logging therefore keeps working" depends on a flag the docstring calls optional. Tests run both ends as one user. The shipped rc line passes `--user unbound`.

## M50. A report larger than the platform's Unix datagram limit is dropped silently
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:89-95`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:95-97`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:95-97`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:445-452`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:84-94`; `tests/dns_proxy/test_upstream_observer.py:279-290`
- What is wrong: the report is one Unix datagram, hex-encoded (doubling it). Its limit is `net.local.dgram.maxdgram` (2048 on older FreeBSD, 8192 on newer, from memory), not the proxy's 8 options x 8192 hex digits + 1024 name (about 66 KiB). `EMSGSIZE` is an `OSError`, swallowed by the same `except OSError: pass` that means "proxy not listening". Further detail: the proxy accepts 8 options x 8192 hex digits plus a 1024-char name (about 66 KiB of JSON; the JSON doubles option bytes as hex and a qname is up to 4 chars per byte), but one report is one AF_UNIX datagram. FreeBSD `net.local.dgram.maxdgram` is 2048 (8192 on newer releases) and `recvspace` 4096/16384 (from memory). Nothing sizes the socket buffer. Tests at the cap call `relay_upstream_response` directly, never the socket, and run on Linux.
- Scenario: an upstream reply with a long EDE EXTRA-TEXT or other large options (padding, NSID, cookies) next to the EDE, while the Resolver forwards (for example over TLS). Further detail: an upstream reply with large EDNS options (padding from a DoT forwarder, long EDE text, NSID) plus a long name, exceeding about 2 KiB of JSON.
- Consequence: that upstream block is never logged or counted, with no warning anywhere. Further detail: `sendto` fails with `EMSGSIZE`, swallowed; that upstream block is never logged or counted and nothing says why. (Several sources also state the burst loss of M54 and the reject-whole of M55.)

## M53. Every log line is a synchronous flushed write to the stderr pipe on the event-loop thread
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78-80`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:350`, `:362`, `:570`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78-80`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:362`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:378`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:465-468`
- What is wrong: `shim._log` writes and flushes on the loop thread; "no reply from Unbound" is one line per failed query. Further detail: no protection around the log write.
- Scenario: Unbound down under load, or the `daemon` supervisor slow, stopped or dead. Further detail: the `daemon(8)` supervisor is gone (killed alone) or stalled (blocked writing a full disk).
- Consequence: a full pipe blocks the whole event loop, so all DNS stalls; a dead reader raises `BrokenPipeError` out of the handlers. Further detail: gone: `BrokenPipeError` from `log_warn` inside `resolve()`'s `try` is caught, then `log_err` raises again from the handler, the query gets no reply and `_task_done` raises too. Stalled: the whole loop blocks in a log write and all DNS stops.

## M56. Self-built replies never check the query's EDNS version and drop all options
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245-253`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245-260`
- What is wrong: the reply OPT is always version 0, size 1232. RFC 6891 section 6.1.3 requires BADVERS for version > 0; Unbound sends it. Further detail: `_edns_for` answers any client OPT with a version-0 OPT of size 1232 (DO copied); RFC 6891 6.1.3 requires BADVERS for an unimplemented version. Client options (cookie, NSID, padding on DoT) are dropped on built replies.
- Scenario: a query with EDNS version 1 for a blocked name; a client sending a COOKIE option. Further detail: a query with EDNS version 1 for a DNSBL-listed name.
- Consequence: the proxy answers NOERROR with the block address and an OPT claiming version 0, while the same query for an unblocked name gets BADVERS from Unbound. Further detail: a block answer with NOERROR where Unbound, which checks the version before any module runs (from memory), answers BADVERS. Forwarded queries are unaffected.

## M57. "Only its owner (the user Unbound runs as) can report" holds only when `--user` matches Unbound's user
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:19`, `:434-435`, `:447-448`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:93-94`
- What is wrong: the socket's owner is whoever the proxy runs as. Without `--user` (the default: keep) that is root, mode 0600, and Unbound (`unbound`) gets `EACCES` on every `sendto`, swallowed silently.
- Scenario: proxy started without `--user`, or with a different user than Unbound's (the rc script passes `--user unbound`).
- Consequence: upstream-block logging is off with no log line on either side.

## M58. A truncated UDP reply from Unbound is handed to the module as the answer
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:365-374`
- What is wrong: Unbound sets TC on a large reply; the proxy runs MODDONE on it.
- Scenario: a large answer over UDP.
- Consequence: MODDONE logs and counts it (often as NXDOMAIN, the answer section being empty) and runs CNAME validation on a partial chain; the client's TCP retry is logged and counted again.

## M64. No total descriptor budget is stated or checked
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:89-90`, `:621-622`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:48-50`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:89-90`
- What is wrong: 512 upstream UDP sockets + 128 x 2 TCP + 3 per listen address + lingering TLS + module files, against whatever limit `daemon` inherits. Further detail: descriptors = 512 UDP upstream sockets + 128 client + 128 upstream TCP + 3 per listen address + observer + module files (sqlite, logs, kqueue watchers), about 800+. The process inherits whatever `daemon(8)`/rc gives it.
- Scenario: a limit of 1,024 (Linux default, tests) or a lowered limit, under load at both caps. Further detail: a soft limit of 1024 or lower.
- Consequence: forwards fail as SERVFAIL with a log line each, and accepts fail, before either cap is reached. Further detail: at the limit `_forward_udp` returns None with one generic "no reply from Unbound" line per query (cause invisible, feeds M8); `open()` inside the module starts failing too. `tests/dns_proxy/test_hostile.py:179` covers only the one-socket EMFILE case.

## M65. Unbound's loopback ports trust every local process
- Where: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12488-12490`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3548-3551`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613-629`, `:642-654`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12488-12490` (PHP, outside the Python scope)
- What is wrong: Unbound accepts a PROXYv2 header from anyone who can reach `127.0.0.1:5353` and serves plain DNS on `127.0.0.1:5354` with no module. No secret or peer check exists between proxy and Unbound. Further detail: port 5353 accepts a PROXYv2 header from any local process.
- Scenario: any local unprivileged process queries port 5354, or sends its own PROXYv2 header to 5353 naming any client address. Further detail: a local process on the firewall sends a header naming another client.
- Consequence: DNSBL, SafeSearch and group policy are bypassed for that process; its queries appear under an address of its choosing and pass Unbound's ACL as that address. Further detail: it passes Unbound's ACL as, and is logged as, any client. Local processes on pfSense are mostly privileged already.

## M70. TXT rdata is split with `shlex.split`, which is shell quoting, not zone-file quoting
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:340-344`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:273-282`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7497-7503`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:340-345`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:273-282`; caller `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7497-7505`
- What is wrong: `\DDD` is not decoded, an apostrophe outside quotes opens a quote, backslashes are consumed, and a string over 255 octets fails instead of becoming a second string. The legacy `python_control` TXT reply embeds the queried name, which with the shim can contain `"`, `'` or `\`. Further detail: `shlex` is POSIX shell quoting. Probe: `"a\065b"` yields the 6 octets `a\065b` (master file: `aAb`); unquoted `don't` raises; `"a"b"c"` yields one string; a trailing `; comment` becomes two extra strings; a string over 255 octets is refused (Unbound's parser splits long strings, from memory).
- Scenario: legacy DNS-TXT control enabled; a loopback client sends `python_control.x"y`, or the control message holds `'`, a backslash or exceeds 255 bytes. Further detail: `python_control_legacy` on; the control reply `'{}. 0 IN TXT "{}"'.format(q_reply, control_msg)` holds a backslash, a double quote or more than 255 octets; or a TXT query from localhost for `python_control.` plus a label containing `"` (kept raw by the shim, M17) or a long name.
- Consequence: `shlex.split` raises or mis-splits; `set_return_msg` returns False, the module sets MODULE_ERROR and the client gets SERVFAIL (after the command already ran) instead of the TXT; or the text differs from Unbound's. Further detail: different text returned, or `set_return_msg()` returns False, the module sets `MODULE_ERROR` and the client gets SERVFAIL where it used to get the control text. The legacy channel is off by default.

## M71. An RRSIG is attached only when its covered set was seen earlier in the same section
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:196-227`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:196-227`
- What is wrong: otherwise the RRSIG becomes an rrset of type `RRSIG`, counted in `an_numrrsets`, and it can be first. Unbound attaches signatures regardless of order. Also the minimum TTL is 0 for a message with no records. Further detail: (a) an RRSIG that precedes the RRset it covers (or whose set is in another section) becomes an rrset of its own with `type_str` "RRSIG" and counts in `an_numrrsets`; `rrsets[0]` may then be it. (b) `rep.ttl` is the minimum over all RRs including RRSIGs and all sections, and 0 for an empty reply; Unbound uses per-rrset TTLs and a non-zero value for an RR-less reply (memory).
- Scenario: a reply in which an RRSIG precedes the record it covers or covers a type absent from the section (a type RRSIG query, a truncated reply, the chase path at `pfb_dns_proxy.py:402` which concatenates the planted CNAME with the chase's answers). Further detail: a signed answer with the RRSIG first; an empty reply.
- Consequence: `rep.rrsets[0].rk.type_str` reads `RRSIG` (logged as the answer type) and `an_numrrsets > 1` turns true for a one-set answer, starting the module's CNAME walk (`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7551`); a block by CNAME or a logged address can differ. Further detail: `get_o_type` logs "RRSIG"; the module's `an_numrrsets > 1` CNAME-walk gate changes; TTL/type columns in the reply log differ.

## M72. The proxy accepts a compressed query name, including a pointer into the header
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:215-227`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:253`, `:260`, `:342`, `:353-360`
- What is wrong: the only pointer rule is "strictly backwards", so a name at offset 12 may point into the 12 header bytes, whose ID and flags the client chooses. Unbound's query parser rejects compression in a query name (from memory).
- Scenario: a query whose QNAME is `C0 00` with header bytes chosen to spell labels.
- Consequence: the module logs, counts and answers names that are not valid queries, and the echoed question is built from header bytes. No bypass found: a deferred query goes to Unbound, which answers FORMERR.

## M73. The TLS port is not checked against the two loopback ports the proxy reserves, or the Listen Port
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:84-87`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:733`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12436-12442`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:84-87`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:732-733`
- What is wrong: PHP refuses a Listen Port of 5353/5354 but not a TLS port. Further detail: garbage in `tlsport` falls back to 853; with `tlsport` equal to `unbound/port` the DoT bind fails on every address with "Address already in use".
- Scenario: Resolver SSL/TLS Listen Port set to 5353 or 5354. Further detail: `unbound/tlsport` equal to `unbound/port`, or not a number.
- Consequence: the proxy's DoT listener and Unbound compete for 127.0.0.1:5353 (TCP); whichever loses fails to bind; if the proxy wins, its TCP forwards reach its own DoT listener. Further detail: DoT is off or on another port than the Resolver page shows; the only trace is per-address warnings, with no summary line that DoT is not served ("listening on" simply lacks the DoT entries).

## M76. `_send()`, `_error()` and `_answer()` run outside `resolve()`'s `try`; an encode failure is not a SERVFAIL
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:380-382`, `:406-418`, `:465-468`, `:543-548`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:406-418`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:465-468`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:575-588`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:351`
- What is wrong: an exception while building the reply (`dnswire.encode` on a name or rdata the module produced, `struct.error` over 65,535 bytes) is not contained. `_tcp_client` catches only `OSError`. Further detail: anything `_send` raises (`_answer`/`_error` encoding errors, the `assert` at `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:351`) escapes `resolve()`.
- Scenario: the module hands back a message the encoder rejects. No triggering input found today. Further detail: the module returns a message the encoder rejects when serialising (a name `rr_from_text` accepted in rdata but `encode` cannot write), or sets `mesh_info.reply_list` to `None`.
- Consequence: UDP: no reply, one "query task failed" line. TCP/DoT: the connection closes without a reply and the exception goes to asyncio's handler, which logs to `py_error.log`, not the proxy's log. Further detail: UDP: no reply at all rather than SERVFAIL, one line `query task failed: <repr>` without traceback or query name. TCP: connection dropped.

## M78. The `spec is None` guard for a missing `pfb_unbound.py` never fires
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:451-456`
- What is wrong: `importlib.util.spec_from_file_location()` returns a spec for a `.py` path whether or not the file exists, so the "no pfb_unbound.py in ..." message is dead; the missing file surfaces as `FileNotFoundError` from `exec_module()`, which `main()` does not catch.
- Scenario: the proxy starts before `pfb_unbound.py` has been staged into `/var/unbound` (boot with `/var` on a RAM disk, first install).
- Consequence: a traceback in `dns_proxy.log` and exit 1 every 5 s until the file appears, instead of one clear line.

## M79. `stop()` unlinks the observer socket by path without checking it is its own; start replaces any socket there
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:437-444`, `:494-499`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:437-448`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:494-499`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:91-94`
- What is wrong: the socket is identified by path only. `serve_observer` unlinks whatever socket is at the path with no liveness check; `stop()` unlinks the path without checking that it is still the socket this process bound. Further detail: `serve_observer` does `lstat`, `unlink`, `bind`, `chmod` with no check that a live proxy owns the socket; `stop()` unlinks whatever is at the path.
- Scenario: two proxies overlap on one `--module-dir` (a restart with changed addresses or port, a manual second instance, an old instance the rc stop could not kill: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4094`). B replaces A's socket; A then stops and unlinks B's. Further detail: two instances overlap (a start that bypasses `rc_stop`, a manual run, a supervisor respawn racing a slow stop, different or partly failing listen addresses); the older one's stop removes the newer one's socket file.
- Consequence: the survivor keeps a bound socket with no name; the observer's `sendto` gets ENOENT and swallows it; upstream-block detection is silently off until the next restart. Further detail: the survivor keeps a bound, unreachable socket; upstream blocks stop being logged and counted with no message (the observer swallows every `OSError`). The rc start runs `rc_stop || return 1` first.

## M81. An exception in `frontend.stop()` skips task cancellation and `shutdown(module)`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:487-503`, `:759-762`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:487-503`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:759-762`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:130-135`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3963-3964`
- What is wrong: `serve()`'s `finally` runs `await frontend.stop()` then `shutdown(module)` with no nesting. In `stop()` the observer `os.unlink` suppresses only `FileNotFoundError` and comes before the task cancellation. Further detail: if `frontend.stop()` raises (for example `os.unlink` of the observer socket fails with anything but `FileNotFoundError`), query tasks are not cancelled and `shutdown(module)` is skipped; if `module.deinit` raises (`maxmindReader.close()` is unguarded), that exception replaces the one that ended `serve()`.
- Scenario: the observer socket cannot be removed at shutdown (permissions changed, read-only file system), or `stop()` is cancelled. Further detail: the module directory became unwritable or was replaced while the proxy ran; or `deinit` fails.
- Consequence: in-flight tasks are not cancelled, `module.deinit()` never runs (queues not drained, threads not stopped), the shim stays installed and `sys.stderr` stays the module's logger, so the explaining traceback is likely lost; exit is non-zero on a normal stop. Also `module.deinit()` raising turns a clean stop into exit 1. Further detail: the module's queued database writes and log lines are not flushed; the real cause of the stop is replaced by a secondary traceback; exit status 1 on a normal stop.

## M83. Closing a writer during a DoT handshake leaves `StreamWriter._transport` as `None`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:490-491`, `:536`, `:549-552`
- What is wrong: `Frontend.stop()` closes the raw transport; `SSLProtocol.connection_lost(None)` resolves the handshake waiter; `loop.start_tls()` returns `_app_transport`, which is `None` by then. The handler then waits 30 s in `readexactly`, and `writer.close()` in `finally` raises `AttributeError`, so `self._clients.discard(writer)` is skipped.
- Scenario: shutdown while a DoT client is mid-handshake.
- Consequence: today a late traceback at shutdown and a handler that outlives `stop()` by 30 s; a permanent slot leak if anything else ever closes a writer mid-handshake.

## M86. `backlog=100` is below the cap of 128 and connections are accepted only when the loop runs
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:213`
- What is wrong: same backlog for every listener; nothing records overflow.
- Scenario: a burst of more than 100 new TCP/DoT connections while the loop is busy (M20).
- Consequence: the kernel drops SYNs silently; neither the cap log line nor anything else records it.

## M87. A failed query task logs `query task failed: <repr>` with no traceback, client or name
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:463-468`
- What is wrong: the line carries only the exception repr.
- Scenario: any unexpected exception in `_UdpServer._handle` outside `resolve`'s own `try`.
- Consequence: the client times out and the operator gets a line that cannot be acted on.

## M88. `ensure_stderr_sink` does not cover a writable directory whose `py_error.log` cannot be opened
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-108`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1598-1609`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-108`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1598-1609`
- What is wrong: the handler is installed only when the log directory is not writable. `init_standard()` can also end with no handler when the directory is writable but `py_error.log` cannot be opened and is not a regular file. Further detail: `init_standard` gives up after two `IOError`s from `logging.basicConfig` and installs its logger-backed `sys.stderr` regardless.
- Scenario: `py_error.log` is a directory, a dangling link, or on a full file system. Further detail: `LOG_DIR` is writable by `unbound`, but `py_error.log` cannot be opened or removed (it is a directory, immutable, or the file system is full).
- Consequence: the recursion the function exists to prevent (the logger's last-resort handler writing into the replaced `sys.stderr`) on the first module error message. `tests/dns_proxy/test_frontend_e2e.py:367` covers the missing-directory case only. Further detail: no root handler exists, so the first write to `sys.stderr` recurses through logging's last-resort handler: the endless recursion the docstring describes, in a case it does not cover.

## M89. `ensure_stderr_sink` tests the directory, and its root handler makes the module's `basicConfig` a no-op
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-108`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1599-1609`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12545-12546`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-108`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1599-1609`
- What is wrong: the check is `os.access(LOG_DIR, W_OK)` after the drop to `unbound`. If the directory is not writable by `unbound` but `py_error.log` exists and is (PHP chowns the log files individually), a root handler on `sys.__stderr__` is installed and the module's later `logging.basicConfig(filename=py_error.log)` does nothing. Further detail: `logging.basicConfig(stream=...)` installs a handler, making the module's own `logging.basicConfig(filename=py_error.log)` a no-op. Independently, the module's `basicConfig` configures the root logger of the whole proxy process.
- Scenario: proxy runs as `--user unbound` on a box where `/var/log/pfblockerng` is root-owned. Further detail: `/var/log/pfblockerng` not writable by the user the proxy dropped to (the check runs after the drop).
- Consequence: module errors stop reaching `py_error.log` (the file the UI log viewer shows) and go to `dns_proxy.log`. Further detail: `py_error.log`, which the UI offers as the Python error log, stays empty and the module's errors go to `dns_proxy.log`; in the normal case asyncio's own warnings land in `py_error.log` in the module's format.

## M91. `proxy_endpoints()` and `proxyv2.header()` run before the `try`/`finally` in the TCP handler
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:530-532`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:515-531`
- What is wrong: the writer is not yet tracked; if either call raises, the writer is never closed. On Python 3.11 asyncio does not close the transport of a handler that died (3.12+ does, from memory). The UDP path has the same calls inside its `try`. Further detail: the `finally` that closes `writer` does not cover them; the UDP path has the same calls inside `try/finally` (`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:577-588`).
- Scenario: an address `ipaddress` rejects, or a family the code does not expect. No such input found today. Further detail: `ipaddress.ip_address` or `proxyv2.header` raises `ValueError` for a peer or local address they cannot parse.
- Consequence: a descriptor leaked per such connection, uncounted by the cap. Further detail: the accepted connection is never closed (descriptor held until the peer goes away); "Unhandled exception in client_connected_cb".

## M92. Listener sockets not yet handed to asyncio stay open when `serve_listeners()` fails partway
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:479-484`, `:487-503`, `:741-749`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:470-485`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:728-744`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:759-762`
- What is wrong: if `start_server` or `create_datagram_endpoint` fails for one listener, `frontend.stop()` closes only sockets already wrapped; the remaining `Listener` sockets (and all DoT listeners when the first call fails) are never closed. The pre-boot failure path at `:737-740` does close them. A non-`OSError` from `serve_observer` stops a proxy that is already serving. Further detail: raw `listeners`/`dot_listeners` sockets are closed only on the pre-boot failure path (`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:737-740`). Sockets not yet handed to asyncio are not in `_servers`/`_udp`, so `stop()` does not close them; the DoT listeners are never closed when the plain `serve_listeners` call fails.
- Scenario: resource exhaustion during start; `start_server` raises for the second address. Further detail: `asyncio.start_server` or `create_datagram_endpoint` raises for the second address.
- Consequence: in the daemon the process exits and the kernel cleans up; in an embedding or test process the bound sockets leak. Further detail: leaked bound sockets until process exit; in a host that calls `serve()` (the tests) the port stays taken.

## M93. `install()` leaves the shim half installed when `os.chdir(module_dir)` fails
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437-449`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:119`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437-449`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:114-127`
- What is wrong: `install()` records `_saved`, injects about 45 names into `builtins` and inserts into `sys.path` before `os.chdir(module_dir)`, all outside the `try` that calls `uninstall()`; `boot()` also calls `install()` before its own `try`. Further detail: `install()` sets `_saved`, injects the builtins, inserts into `sys.path` and calls `os.chdir` before its `try`; `boot()` calls `install()` outside its own `try`.
- Scenario: `--module-dir` does not exist or is not searchable by the dropped user. Ran it: after the failed call `_saved` was set, `builtins.module_qstate` existed, and a second `install()` on a valid directory raised "shim already installed". Further detail: `--module-dir` missing or not searchable by the user the process dropped to (`chdir` runs after `drop_privileges`).
- Consequence: in production the process exits (traceback, relaunch loop); in a test session or any in-process retry one failure poisons later boots with a misleading error. `test_install_failure_leaves_nothing_behind` covers only a failing import. Further detail: daemon: traceback, exit 1, relaunch every 5 s. Host process: the next `install()` raises "shim already installed; uninstall() first", hiding the real cause. `tests/dns_proxy/test_unbound_shim.py:346` covers only a failing import.

## M94. The observer sends client address and query name to whatever is bound at `pfb_upstream.sock`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:41`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:84-92`
- What is wrong: no check of who owns the socket.
- Scenario: the proxy is down, or runs `--no-module` (no socket made) while Unbound still loads the observer; another process with write access to `/var/unbound` binds that name.
- Consequence: that process receives a live per-client DNS query log.

## M97. `pfb_upstream_observer.py` is staged with the shipped files but is not part of the module fingerprint
- Where: `src/usr/local/pkg/pfblockerng/pfb_unbound.py:653`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:331`; `pfblockerng.sh:404`
- What is wrong: a change to the observer alone is not detected as drift.
- Scenario: a package update changes only the observer.
- Consequence: Unbound keeps running the old observer until something else restarts it; its report format and the one the proxy parses can differ, and every report is dropped as malformed (warned once).

## M98. In proxy mode a changed module fingerprint still takes the full "Resolver restart required" path
- Where: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12608-12616`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:13538-13543` (PHP, outside the Python scope); `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1767-1770`
- What is wrong: only the proxy loads the module, yet Unbound is restarted.
- Scenario: a package update changes `pfb_unbound.py` while the proxy hosts it.
- Consequence: Unbound is restarted (cache lost, DNS down) and the proxy after it. The marker itself converges (the proxy's `init_standard()` rewrites it at boot).

## M100. Proxy log lines carry no time
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78-80`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78-80`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`; `www/pfblockerng/pfblockerng_log.php:76-78`
- What is wrong: the format is `pfb_dns_proxy <level>: <msg>`; `daemon -o` adds no timestamp (from memory of daemon(8)). Further detail: `_log` prints `pfb_dns_proxy <level>: <msg>` only; `daemon -o` adds no timestamps and `daemon -r` appends every restart to the same file. The viewer's `logs` array does not name `dns_proxy.log`.
- Scenario: operator reads `dns_proxy.log` after an outage. Further detail: any event the docstring says is reported by "one error line": DoT off, an address skipped, upstream-block detection off, overload, no reply from Unbound.
- Consequence: cannot tell when an address was skipped, DoT went off or a limit was hit, or order events against `pfblockerng.log`; restart loops produce identical undated lines. Further detail: the person who can fix it is not told in the GUI, and whoever opens the file over SSH cannot tell which start or hour a line belongs to.

## M101. `dns_proxy.log`, the proxy's only output channel, is not in the Log Browser's file list
- Where: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3566`; `src/usr/local/www/pfblockerng/pfblockerng_log.php:76-78`
- What is wrong: the list names files one by one and has no `dns_proxy.log`.
- Scenario: any warning or error the proxy prints (skipped address, DoT off, observer off, client limits, no reply from Unbound).
- Consequence: an operator using the GUI never sees the proxy's messages; needs a shell.

## M102. On a failure after `bind()` (chmod or endpoint creation) the observer socket file is left behind
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:445-455`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:437-456`
- What is wrong: the socket is closed but its file stays. Further detail: the `except` closes the socket and leaves the file with the umask's mode; `stop()` unlinks only when `_observer` is set. A second `serve_observer` call overwrites `_observer` and leaks the first transport and file.
- Scenario: chmod refused. Further detail: `chmod` fails, or `create_datagram_endpoint` fails.
- Consequence: stale socket file; the observer's reports get ECONNREFUSED and are dropped silently. The next start replaces it. Further detail: a dead socket file stays in the module directory; `serve()` logs "upstream-block detection is off" and never removes it.

## M104. DoT is bound on every `--listen` address, including one whose plain bind was skipped
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:732-733`
- What is wrong: `bind_all(listen, dot.port)` uses `listen`, not the bound list.
- Scenario: an address has port 53 taken by another process but 853 free.
- Consequence: DoT served on an address where plain DNS is not; visible only by comparing the "listening on" entries.

## M105. IPv6 addresses are printed as `host:port` without brackets
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:225`, `:750`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:225`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:750-751`
- What is wrong: `::1:53`, `cannot listen on 2001:db8::1:53`. Further detail: no bracket form.
- Scenario: default install (the rc script always passes `--listen ::1`). Ran with `--listen ::1`: `listening on 127.0.0.1:45393, ::1:45393`. Further detail: the default start: `::1` is always a listen address.
- Consequence: ambiguous address in every "listening on" and "cannot listen" line. Further detail: the log reads `listening on 127.0.0.1:53, ::1:53`, and `2001:db8::1:53` cannot be told from an address ending in `:53`; same in `cannot listen on ...`. Display only.

## M108. A bind failure from `socket.gaierror` is reported with `os.strerror()` of an `EAI_*` code
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:201`, `:220-226`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:200-227`
- What is wrong: `os.strerror(exc.errno)` is applied to every `OSError`; `gaierror.errno` is an EAI code. On Linux it is negative; on FreeBSD `EAI_NONAME` is 8 (from memory), which reads "Exec format error". Further detail: `os.strerror(exc.errno)` is applied to every `OSError`, including `socket.gaierror`, whose `errno` is an EAI code. `ListenError` promises "the message names the address and says why". `exc.strerror` would be right here. `UnicodeError` (host failing IDNA encoding) is re-raised as is.
- Scenario: `--listen` with a host name, a malformed address, or a scoped address whose interface does not exist. Ran on Linux: `cannot listen on fe80::1%nosuchif0:0: Unknown error -2`. The PHP side passes only literal unscoped addresses. Further detail: `--listen` holds something that is not a literal address (`--listen lan`, `999.1.1.1`, a typo, a scoped address whose interface is gone). Probe: `cannot listen on no-such-host.invalid:5300: Unknown error -2`; on FreeBSD EAI_NONAME is 8, which reads "Exec format error" (from memory).
- Consequence: the one log line the operator gets states a false cause. Further detail: the operator reads a false cause. PHP filters addresses with `is_ipaddr`, so no caller does it today.

## M111. `--timeout` is an unvalidated float; `Frontend` is constructed between the two `try` blocks
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:625`, `:647-654`, `:678`, `:741`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678`, used at `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:625`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:647-654`
- What is wrong: `type=float` with no bounds: 0, negative, `nan` and `inf` are accepted. `Frontend(module, parse_hostport(args.upstream), args.timeout)` sits between the two `try` blocks in `serve()`, so if it raises, listeners are not closed and a booted module is not shut down. Further detail: an unchecked float.
- Scenario: `--timeout 0` or negative; `--timeout inf`/`nan`; a caller of `serve()` with an unchecked namespace. Ran `--timeout nan`: accepted, started. The rc script passes no `--timeout`. Further detail: `--timeout 0` or `-3`: every wait expires at once. `--timeout inf`: a silent Unbound pins slots for ever. `nan`: behaviour not traced.
- Consequence: with 0 or negative every forwarded query is an instant SERVFAIL logged as "no reply from Unbound" with nothing naming the setting; with `inf` slots never free and all UDP is eventually dropped. Further detail: 0/negative: every forwarded query is SERVFAIL plus a "no reply from Unbound" line, the cause named nowhere. `inf`: after 512 unanswered queries UDP is dead; TCP slots never freed. The rc script passes no `--timeout`.

## M112. `parse_hostport` accepts strings that are not HOST:PORT
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:179-183`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:179-183`
- What is wrong: `rpartition(":")` plus bracket stripping: `"::1"` gives `(":", 1)`, `"[]:53"` gives `("", 53)`, `"[x:53"` gives `("x", 53)`; `not host` is tested before brackets are removed. Further detail: `"::1".rpartition(":")` gives host `":"`, port 1; `"2001:db8::5353"` gives host `2001:db8:` port 5353; `]:53` gives host `''`; `port.isdigit()` accepts non-ASCII digits (`1.2.3.4:٥٣` gives port 53); a host name is accepted and resolved per query through the system resolver, which on this box is the proxy itself. No address validation.
- Scenario: `--upstream ::1` (IPv6 loopback without a port). Further detail: `--upstream` with an unbracketed IPv6 address, `]:53`, or `unbound.lan:5353`.
- Consequence: start succeeds; every forwarded query fails to connect and is answered SERVFAIL, instead of a usage error at start. Further detail: the proxy starts, listens, and answers SERVFAIL to everything with only per-query warnings; or silently talks to a default local address while the start line prints the text as typed; or each UDP forward asks the proxy for the name it needs in order to forward.

## M115. `uninstall()` leaves modules imported from the module dir in `sys.modules`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437-481`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:130-135`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:57`; `tests/dns_proxy/conftest.py:21-25`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:463-481`
- What is wrong: `sys.modules["pfb_unbound"]` is restored but `pfb_dnsbl_regex_rules` (and any other module imported from the directory) stays cached under its bare name; a later `install()` from another directory reuses it. Further detail: it restores `pfb_unbound` in `sys.modules` but leaves what the module imported from the module dir (`pfb_dnsbl_regex_rules`) cached; `sys.path.remove` drops the first equal entry, which is the inserted one only while nothing was inserted before it.
- Scenario: one process boots twice from different module dirs (the test suite does this in every test; the repo-wide conftest imports its own copy first). Further detail: a later `install()` from another directory.
- Consequence: the second boot runs the new `pfb_unbound.py` against the first directory's `pfb_dnsbl_regex_rules.py`; a test that passes alone can fail in another order. Production boots once. Further detail: the stale copy is reused.

## M117. The TCP forwarder takes the next framed message whatever its id; the UDP forwarder checks the id
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:604-606` vs `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:653-654`
- What is wrong: no id match on the TCP path.
- Scenario: Unbound (or anything on the upstream port) sends a frame that is not the answer to the pending query.
- Consequence: the TCP/DoT client is handed a reply with another id; in module mode it is parsed and run through MODDONE as if it answered this query. Today a timed-out connection is closed, so a late answer cannot arrive on it. No test covers TCP (`tests/dns_proxy/test_hostile.py:374-395` is UDP only).

## M118. The TCP and UDP sockets of one listener get different `IPV6_V6ONLY` and `SO_REUSEADDR`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:204-227`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:210-219`
- What is wrong: `socket.create_server(..., family=AF_INET6)` sets `IPV6_V6ONLY` and `SO_REUSEADDR`; the UDP `socket.socket()` gets neither (platform default: Linux 0, FreeBSD 1). Further detail: TCP comes from `socket.create_server` (sets `SO_REUSEADDR` and, for `AF_INET6`, `IPV6_V6ONLY=1`); the UDP socket is a bare `socket()` + `bind()` with the platform default (dual-stack on Linux, v6-only on FreeBSD unless `net.inet6.ip6.v6only=0`).
- Scenario: `--listen ::` or `--listen 0.0.0.0 --listen ::` on a host where `v6only` defaults off. PHP never passes a wildcard. Further detail: `--listen 0.0.0.0 --listen ::` on Linux. Probe: the second address fails with `Address already in use` whichever comes first; with `::` alone, UDP serves IPv4 clients and TCP does not.
- Consequence: UDP `::` collides with UDP `0.0.0.0` (EADDRINUSE) so the whole `::` listener is skipped, TCP included; or UDP serves v4-mapped clients that TCP on the same address refuses. Further detail: one of the two wildcards is skipped with a warning (its TCP closed as well), or UDP and TCP of one listener serve different families. The PHP side passes explicit addresses only; `proxy_endpoints()` handling a "dual-stack wildcard" shows the case is meant to work.

## M119. A module that asks for a restart without replacing the message gets the chase discarded
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:356-382`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:414-415`
- What is wrong: `relay` is set when MODDONE leaves `return_msg` untouched, also when the state is `MODULE_RESTART_NEXT`. If the upstream reply is a lone CNAME, `_chase_cname` accepts it as "planted", chases, runs MODDONE again, and `_send` returns the stale upstream bytes.
- Scenario: a module that restarts without replacing the message; the shipped module always plants a new one.
- Consequence: the client gets the un-chased reply while the module logged the chased one.

## M122. `_error` ORs `rcode` into the flags unmasked
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:252`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:408-417`
- What is wrong: a module `return_rcode` above 15 sets Z/AD/CD or higher bits in the reply header.
- Scenario: a module that sets an rcode above 15; the shipped module sets only 0 and 3.
- Consequence: wrong header bits in the reply.

## M123. `--upstream` with a non-ASCII digit port passes `isdigit()` and fails in `int()`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:179-183`, `:689-692`
- What is wrong: `127.0.0.1:²` gives `invalid literal for int() with base 10: '²'` instead of `expected HOST:PORT`.
- Scenario: typo or pasted text. Ran it.
- Consequence: unclear error text; exit 2 as it should be.

## M125. `dnswire` text parsing is looser than a zone-text parser
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:163-165`, `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:351`, `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:358-359`, `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:372`
- What is wrong: `isdigit()`/`int()` accept non-ASCII digits in `\DDD` and TTL; `int()` in SOA accepts `+1`, `1_0`; `IPv6Address` accepts a `%scope`; a name without a trailing dot is taken as absolute.
- Scenario: garbage in the SafeSearch CSV or ini that Unbound would refuse.
- Consequence: it is encoded here.

## M127. A repeated `--listen` address is reported as a bind failure
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:230-239`
- What is wrong: `cannot listen on 127.0.0.1:53: Address already in use` although the port is held by the same process.
- Scenario: `--listen 127.0.0.1 --listen 127.0.0.1`. Ran it. PHP removes duplicates (`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4010`).
- Consequence: misleading warning.

## M128. `--pfsense-config` without `--dot`, and `--module-dir` with `--no-module`, are ignored without a word
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:681-687`, `:724`, `:736`
- What is wrong: documented for `--no-module`; not for `--pfsense-config`.
- Scenario: operator passes `--pfsense-config X` and expects DoT.
- Consequence: no DoT, no message.

## M130. `--upstream` accepts a host name, resolved per connection or query through the box's resolver, which is this proxy
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:179-183`, `:618-620`, `:647-649`
- What is wrong: `open_connection` / `create_datagram_endpoint` call `getaddrinfo` each time.
- Scenario: `--upstream localhost:5353` on a box with a changed hosts lookup order, or any real name. PHP always passes `127.0.0.1`.
- Consequence: each forwarded query waits on a lookup that is itself a forwarded query.

## M148. Unpinned: the DoT port serves TLS only
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:733`; `tests/dns_proxy/test_listen_errors.py:152`; `tests/dns_proxy/test_privilege_drop.py:106`
- What is wrong: `bind_all(listen, dot.port, udp=True)` SURVIVED. The tests assert `len(bound) == 3` and record `("bind", host)` without the `udp` argument.
- Scenario: not stated
- Consequence: plain-text DNS answered over UDP on port 853 on every listen address.

## M152. Test gap: release of a UDP in-flight slot is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:585-586`; `tests/dns_proxy/test_hostile.py:146`; `tests/dns_proxy/test_no_module.py:200`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:585-588`; `tests/dns_proxy/test_hostile.py:146`; `tests/dns_proxy/test_no_module.py:200`, `:220`
- What is wrong: a mutation removing `udp_inflight -= 1` survived. Both cap tests send one burst and stop; no test sends a query after earlier ones finished with a small cap. Further detail: replacing `self.frontend.udp_inflight -= 1` with `pass` SURVIVED. Both cap tests send one burst and stop; none sends a query after the burst drained.
- Scenario: a regression that leaks slots.
- Consequence: after 512 UDP queries the proxy drops every UDP query for good with one log line; LAN DNS is down until restart; the suite stays green. Further detail: after 512 UDP queries in total the proxy drops every UDP query for good.

## M154. Test gap: no test binds, serves or queries an IPv6 listener
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:210`, `:526-530`, `:578`; `tests/dns_proxy/test_frontend_e2e.py:395`; `tests/dns_proxy/test_listen_errors.py:101-104`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3554`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4037`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:210`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:526-530`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:578`; `tests/dns_proxy/*`; `tests/dns_proxy/test_integration_unbound.py:83` (`do-ip6: no`)
- What is wrong: a mutation forcing `family = AF_INET` survived. `::1` appears only in argument parsing and pure-function tests of `proxy_endpoints` and `proxyv2.header`. Unpinned with it: 4-tuple socket addresses sliced with `[:2]`, the INET6 PROXYv2 header on a real socket, scope ids from a real link-local peer. Production always passes `--listen ::1` plus every global IPv6 address. Further detail: the `AF_INET6` branch of `bind()`, a UDP `addr` 4-tuple (`addr[:2]`/`peer[:2]`), `--listen ::1` (the usage line's own example), and an IPv6 client's PROXYv2 header against a real Unbound (an INET6 header on an IPv4 transport, since Unbound is reached at 127.0.0.1 only). Mutation `family = socket.AF_INET` SURVIVED.
- Scenario: a defect in v6 binding or serving. Further detail: the launcher passes every configured IPv6 address (`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3984-3986`).
- Consequence: every IPv6 `--listen` address is skipped with "cannot listen" (or exit 1 when only IPv6 is given) and IPv6 clients lose DNS, with the suite green. Further detail: every IPv6 `--listen` address could be logged "cannot listen" and skipped, or Unbound could refuse the mixed-family header, with a green suite.

## M163. Test gap: `--timeout` reaching the frontend, and its default of 5 s, are not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678`, `:741`; `tests/dns_proxy/test_frontend_e2e.py:392`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:302`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:725`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:741`; `tests/dns_proxy/test_frontend_e2e.py:392`
- What is wrong: mutations (`args.timeout` not passed; default 500) survived. Tests through `serve()` or the real process use an upstream that answers or a closed port; `test_cli_defaults_match_the_documented_contract` omits `timeout`. Further detail: `Frontend(module, upstream)` without `args.timeout`; `default=9.0` (both defaults); `args.listen or ["0.0.0.0"]` all SURVIVED. Every `serve()`/`main()` test passes `--listen`; tests needing a short timeout build `Frontend` directly.
- Scenario: a regression in the wiring or default.
- Consequence: the operator's `--timeout` is ignored, or clients wait minutes for a SERVFAIL. Further detail: `--timeout` silently has no effect; a default listen of the wildcard would expose the proxy on every interface when started without `--listen`.

## M168. The module being told the real client address on the socket paths is pinned only by the Docker tests; the unit assertion is vacuous
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:543`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:582`; `tests/dns_proxy/test_integration_unbound.py:312`, `:481`; `tests/dns_proxy/test_frontend_e2e.py:173`
- What is wrong: `resolve(data, dst[0], ...)` and `resolve(wire, dst[0], ...)` both SURVIVED in the 12 Docker-free files (Docker file not run with the mutation). `assert "127.0.0.1" not in row` cannot fail: `resolve()` is handed the client as an argument there and never sees the proxy's address.
- Scenario: not stated
- Consequence: Group Policy bypass, per-client logging and `python_control`'s localhost check run against the listening address.

## M169. Test gap: the UDP overload warning re-arm is not pinned; DoT and SIGINT twins of TCP tests are missing
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:567-571`, `:587-588`; `tests/dns_proxy/test_connection_limits.py:221`, `:250`; `tests/dns_proxy/test_hostile.py:146`, `:209`; `tests/dns_proxy/test_no_module.py:310`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:587-588`; `tests/dns_proxy/test_connection_limits.py:221`
- What is wrong: a mutation that never resets `udp_overloaded` survived; the TCP twin has a test, UDP has none. "A client that stops reading loses its connection" and the idle timeout are pinned for plain TCP, not DoT. SIGTERM shutdown is pinned, SIGINT is not. Further detail: replacing `udp_overloaded = False` with `pass` SURVIVED. TCP has a re-arm test; UDP has none.
- Scenario: a regression in the UDP re-arm or in DoT write back-pressure.
- Consequence: only the first flood in the process lifetime is logged and the suite stays green. Further detail: only the first UDP flood in the life of the process is logged.

## M172. Test gap: the observer's warn-once latch is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:95-98`; `tests/dns_proxy/test_upstream_observer.py:134`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:93-98`; `tests/dns_proxy/test_upstream_observer.py:122`, `:134`
- What is wrong: a mutation never setting `_warned` survived; the test makes one failing call and asserts one warning. Further detail: (a) `if True:` instead of `if not _warned` SURVIVED (the test calls the callback once); (b) deleting `except OSError: pass` SURVIVED (the generic `except Exception` still returns True, so the test passes for another reason than it names).
- Scenario: a regression; a response the observer cannot describe.
- Consequence: one Unbound log line per upstream response, at query rate. Further detail: (a) one warning per upstream response floods Unbound's log; (b) a proxy that is merely down uses up the once-only flag, so a real fault is never reported.

## M176. Test gap: NXDOMAIN staying in the reply flags rather than `return_rcode` is unpinned outside Docker
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:366-370`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:368` (`base_rcode`)
- What is wrong: a mutation treating NXDOMAIN like SERVFAIL/REFUSED survived. No non-Docker test forwards a nonexistent name with the module booted and looks at what the module logged or returned. Further detail: `base_rcode = reply.rcode` SURVIVED (the opposite break is caught by the REFUSED test). No Docker-free test sends a non-existent name through the module path; the Docker test asserts only the relayed bytes.
- Scenario: a regression there.
- Consequence: the module's MODDONE pass and reply callback see rcode 3 as an error rcode, so reply logging and counters for nonexistent names differ from Unbound-hosted mode. Further detail: the module's MODDONE pass and reply callback see `return_rcode = 3` for every natural NXDOMAIN.

## M177. Test gap: the observer's `reply_list is None` guard is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:83-85`; `tests/dns_proxy/test_upstream_observer.py:222`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:85`; `tests/dns_proxy/test_upstream_observer.py:222`
- What is wrong: a mutation removing the guard survived; the proxy side is tested with `client=""`, the observer side is never given `reply_list = None`. Further detail: dropping `... if reply_list is not None else ""` SURVIVED. The proxy end is tested with `client=""`; the observer end never gets `reply_list = None`.
- Scenario: queries Unbound makes with no waiting client (prefetch, internal).
- Consequence: the report is lost and replaced by the once-only warning, so those upstream blocks are never logged. Further detail: upstream blocks seen on prefetch or other client-less fetches are not logged, and the one allowed warning is spent.

## M178. Unpinned: the idle timeout on the body of a TCP query
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:540`; `tests/dns_proxy/test_connection_limits.py:250`
- What is wrong: `wire = await reader.readexactly(size)` without `wait_for` SURVIVED. The test covers a client that sends nothing at all, handled by the first `readexactly(2)` timeout.
- Scenario: not stated
- Consequence: a client that sends the two length bytes and nothing more holds its slot for ever; 128 such connections shut out TCP and DoT.

## M185. Test gap: a module whose `init_standard()` returns False stopping the start is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:121-126`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:123-126`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:737-740`; `tests/dns_proxy/test_unbound_shim.py:346`
- What is wrong: a mutation ignoring the return value survived. No test makes `init_standard` fail or raise, so the `RuntimeError`, the `shim.uninstall()` and the stderr restore on that path are unexecuted. Further detail: removing the cleanup lines in `boot` (shim uninstalled, stderr restored) and in `serve` (bound sockets closed) both SURVIVED. The whole `RuntimeError("pfb_unbound.init_standard() failed")` path (exit status, message) is unexercised.
- Scenario: a regression there.
- Consequence: the proxy serves with a module that did not initialise: names are not blocked, or every query is a SERVFAIL, with no exit for the supervisor to act on. Further detail: a boot failure's traceback goes to the module's logger-backed stderr and the operator sees nothing.

## M186. Test gap: `module.deinit()` running at shutdown is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:130-135`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:130-135`; `tests/dns_proxy/test_frontend_e2e.py:352`, `:470`
- What is wrong: a mutation removing the call survived. Tests assert the shim is uninstalled, stderr restored and exit 0 on SIGTERM; none observes `deinit`. Further detail: replacing the call with `pass` SURVIVED; the tests assert the stderr and `sys.modules` restores done by the `finally`.
- Scenario: a regression there.
- Consequence: the module's threads and queues are not stopped or flushed on every stop or restart; buffered counters and log rows are lost. Further detail: watcher threads, queues, database handles and the MaxMind reader are never stopped or flushed; queued writes lost on every stop.

## M188. Test gap: fast failure when Unbound's port is closed is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:608-610` (`_ReplyCatcher.error_received`); `tests/dns_proxy/test_no_module.py:310`; `tests/dns_proxy/test_privilege_drop.py:254`
- What is wrong: a mutation removing the handler body survived: dead-upstream tests still get SERVFAIL after the 5 s timeout, inside the 10 s watchdog.
- Scenario: a regression there; Unbound restarts.
- Consequence: every UDP query holds its slot and socket for the full timeout; the 512 slots fill and queries are dropped instead of answered SERVFAIL.

## M189. Test gap: RRs of one owner and type forming one rrset is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:217-226`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3539`, `:7263`, `:7545`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:209`, `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:217-227`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3529-3545`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7263`, `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7545`; `tests/dns_proxy/test_unbound_shim.py:294`
- What is wrong: a mutation making every RR its own rrset survived; every fixture answer has one RR per owner and type. Further detail: `if True:` (never group); `owner = rr.name`; `max(...)` all SURVIVED. Every test zone has one address per name.
- Scenario: a regression; a name with several A or AAAA records.
- Consequence: the module is shown a different structure from Unbound's, so its reply log and CNAME checks act on wrong counts. Further detail: an ordinary answer with several A records, or a 0x20 mixed-case owner, reaches the module in a shape Unbound never produces: wrong address in `dns_reply.log`, CNAME validation walking different sets.

## M194. Test gap: "a TCP client that never reads is dropped" passes for another reason
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:546`; `tests/dns_proxy/test_hostile.py:209`
- What is wrong: a mutation deleting the `drain()` line survived. The test sets `TCP_IDLE_TIMEOUT = 0.2`, which also bounds the next `readexactly(2)`; the client sends nothing more, so the read timeout closes the connection either way. It pins "a drain has a deadline", not "the reply is drained at all".
- Scenario: a regression removing the drain; a client keeps sending queries and never reads.
- Consequence: the proxy buffers replies without limit.

## M197. Test gap: `rep.ttl` being the minimum TTL is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:227`; `tests/dns_proxy/test_unbound_shim.py:230`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:2750`
- What is wrong: a `max` mutation survived; the one assertion has a single RR.
- Scenario: a regression there.
- Consequence: the TTL the module logs for a multi-record answer is wrong.

## M200. Test gap: an unparseable chase reply being a SERVFAIL is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:401`; `tests/dns_proxy/test_frontend_e2e.py:248`
- What is wrong: a mutation swallowing `WireError` in the chase survived; only the first forward has that test.
- Scenario: a regression; garbage from Unbound during a SafeSearch chase.
- Consequence: the module's baked address is returned instead of an error.

## M202. Test gap: the chase's fresh random id is not pinned
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:399`, `:605`; `tests/dns_proxy/test_safesearch.py:144`
- What is wrong: a mutation fixing the id at 0 survived; the test named "...the chase is a fresh recursive one" asserts flags, question and OPT, not the id.
- Scenario: a regression there.
- Consequence: every chase carries id 0, and the UDP reply matcher accepts any datagram with those two bytes.

## M205. Test gap: no test forces the overlaps the shutdown and restart code must handle
- Where: `tests/dns_proxy/` as a whole
- What is wrong: not forced by any test: `stop()` with a TCP or UDP query in flight, a timeout on a reused upstream connection, a second instance on one module dir, TERM during boot, an observer report racing the reply of the same query, an Unbound restart under queries.
- Scenario: a regression in any of those paths.
- Consequence: it passes the suite.

## M207. No test has a TCP and a DoT listener on one frontend, though the docstring says the cap scenarios cover the shared cap
- Where: `tests/dns_proxy/test_connection_limits.py:5-6`
- What is wrong: each test starts one listener kind on its own `Frontend`.
- Scenario: the cap is changed to per listener.
- Consequence: the suite stays green while the documented "128 TCP and DoT connections at once" doubles.

## M208. Failure-path tests assert less than their names claim, and several failure paths have none
- Where: `tests/dns_proxy/test_hostile.py:179-204`; `tests/dns_proxy/test_no_module.py:93`; `tests/dns_proxy/test_listen_errors.py:180`; `tests/dns_proxy/test_frontend_e2e.py:227-262`
- What is wrong: "...is one log line" tests send one query, so they cannot fail if the code logs per query. The DoT-off test covers two `DotConfigError` causes and no `OSError`. No test covers: the chase with a silent upstream, the silent non-QUERY forward, a timeout on a reused upstream connection, `stop()` or `deinit()` raising, `install()` on a missing directory, a module boot failure through `main()`.
- Scenario: the defects of entries M5, M3, M8, M26, M37, M40, M81, M93.
- Consequence: they pass the suite.

## M209. Failure of `forward` is pinned unevenly across its four call sites
- Where: `tests/dns_proxy/test_frontend_e2e.py:192-205`, `:227-233`, `:456-467`; `tests/dns_proxy/test_no_module.py:93-102`; `tests/dns_proxy/test_safesearch.py:199`
- What is wrong: the warning line is asserted only for the no-module path; the module WAIT path asserts rcode only; the opcode path and the chase have no silent-upstream assertion on the log, the opcode path none at all. Silence over the TCP upstream (`_TcpUpstream` returning None) is pinned for no path.
- Scenario: a regression that drops the WAIT-path warning, or changes the opcode or chase behaviour on silence.
- Consequence: the suite stays green.

## M211. Two shim tests have no assertion (execute-only)
- Where: `tests/dns_proxy/test_unbound_shim.py:151-152`, `:180-181`
- What is wrong: `test_firing_a_kind_nobody_registered_is_a_no_op` and `test_firing_query_response_with_nobody_registered_is_a_no_op` only call the function.
- Scenario: a regression that fires some other callback.
- Consequence: it passes; the tests fail only if the call raises.

## M213. Unpinned behaviours for which is named no user-visible defect
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:283`, `:378`, `:395`, `:398`, `:490-491`, `:500-503`, `:655-658`, `:750`, `:756`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:101`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:223-224`, `:256`, `:481`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131-140`, `:158-171`, `:255-260`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:52-56`, `:60-67`; `tests/dns_proxy/test_dot.py:169`, `:346`; `tests/dns_proxy/test_unbound_shim.py:62`
- What is wrong: not stated
- Scenario: a regression in any of those.
- Consequence: it passes the suite.

## M232. Text and names left from the prototype: issue #3512, "pfB-DNS", `PROTO_DIR`
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:1`, `:18`, `:671`; `tests/dns_proxy/test_no_module.py:1`; `tests/dns_proxy/test_integration_unbound.py:383`; `tests/dns_proxy/frontend_constants.py:13`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:1`, `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:671`; `tests/dns_proxy/frontend_constants.py:13` (`PROTO_DIR`, 14 uses); `tests/dns_proxy/frontend_helpers.py`, `tests/dns_proxy/frontend_constants.py`, `tests/dns_proxy/test_frontend_e2e.py`; class `Frontend` in `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py`; `tests/dns_proxy/test_integration_unbound.py:43,188` (`pfb-dns-frontend-unbound`, `pfb-frontend-unbound-`); `tests/dns_proxy/test_connection_limits.py:33` (`WatchedFrontend`)
- What is wrong: the module docstring and argparse description name issue #3512 while the PR fixes #3515; "pfB-DNS" appears in docstrings but in no shipped setting or UI text; the shipped directory is still `PROTO_DIR` in tests (15 uses). Further detail: the module docstring and argparse description say "issue #3512"; the PR body says "Fixes #3515" and the architecture notes are titled for #3515. Further detail: the shipped directory, service, log and setting are all "dns_proxy"; `PROTO_DIR` now names the shipped directory.
- Scenario: `--help`.
- Consequence: `--help` and the docstring point at the prototype issue; cosmetic. Further detail: an operator or maintainer following the breadcrumb lands on the prototype issue.

