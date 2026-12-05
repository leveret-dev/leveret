# Merged findings, run 3 (pfBlockerNG#3517, Python DNS proxy)

Paths are relative to the checkout. `dns_proxy/` means `src/usr/local/pkg/pfblockerng/dns_proxy/`.

## R3-1. SafeSearch chase sends RD-only flags: client CD not copied, RD forced on

- Where: `dns_proxy/pfb_dns_proxy.py:399`
- What is wrong: `_chase_cname` builds the chase as `dnswire.Message(..., dnswire.RD, [target], additional=_edns_for(query))`. Only RD is set and `_edns_for` copies only DO. The client's CD bit is dropped, and RD is set even when the client cleared it.
- Scenario: a client asks for a SafeSearch CNAME name (A or AAAA) with CD set, or with RD clear. `safesearch_cname_redirect` plants a CNAME and returns `MODULE_RESTART_NEXT`; the chase goes to Unbound with RD only.
- Consequence: with CD clear, a DNSSEC failure comes back as SERVFAIL with no answers. That is treated as "no address", so `_safesearch_baked_fallback` answers NOERROR with the baked address. A client that set CD never sees the failure data it asked for. A client that cleared RD still causes a recursive lookup and can get a recursive answer.
- Sources: runtime:1
- Cleanup: no

## R3-2. SafeSearch chase keeps only the answer section; RCODE, TC and authority are ignored

- Where: `dns_proxy/pfb_dns_proxy.py:401`
- What is wrong: `answers = [] if wire is None else dnswire.parse(wire).answers`, then `DnsMsg(..., [cname, *answers], [], [])`. The chase reply's RCODE, TC bit and authority section are dropped, so a parseable truncated reply counts as the complete result.
- Scenario: Unbound answers the chase with TC set, with no answer RRs or only some of them. Or it returns a NODATA, NXDOMAIN or SERVFAIL that still parses.
- Consequence: if any A/AAAA RR fit, the client gets that partial set as a final NOERROR with TC clear and is not told to retry over TCP. If no address RR fit, the module bakes a NOERROR address instead of retrying. A timeout (`wire is None`) goes down the same bake path, which matches the module's fallback; a truncated reply is not "found nothing". An unparseable chase reply raises and becomes SERVFAIL instead (test gap: R3-47). boundaries:2, merged into R3-3, also notes that the chase's TC bit is dropped.
- Sources: runtime:2
- Cleanup: no

## R3-3. Proxy-built UDP replies are never truncated and never set TC; the synthesized OPT always claims 1232

- Where: `dns_proxy/pfb_dns_proxy.py:245` (`_edns_for`), `:384` (`_chase_cname`), `:406` (`_send`)
- What is wrong: replies the proxy builds itself (`_error`, `_answer`: block, NODATA, NXDOMAIN, SafeSearch, FORMERR, SERVFAIL) go out on UDP in full. The client's advertised UDP payload size is never read and TC is never set. The OPT the proxy adds always advertises 1232 (`dnswire.make_opt` default) and carries only DO. Rdata names are not compressed, which makes synthesized CNAMEs larger.
- Scenario: a client with no EDNS (512-byte buffer), or with an EDNS buffer of 512 or 1232, asks for a SafeSearch name with DO set. The chase reply can grow to 1232 and `_chase_cname` appends the planted CNAME plus every answer RR, RRSIGs included. `_UdpServer._handle` `sendto`s the result with no size check. A chase reply that Unbound marked TC is parsed, only `.answers` is kept, and its TC is lost.
- Consequence: the datagram is larger than the client's buffer. The client drops it and sees no TC, so it does not switch to TCP. It retries until its own timeout and the name fails. A truncated chase that still parsed is presented as a complete answer. Ordinary DNSBL A/AAAA/SOA answers are small; the chase-plus-DNSSEC case is the one that grows.
- What would settle it: one DO query on UDP whose chased answer plus the planted CNAME exceeds the query's OPT class; check that the sent datagram has TC clear and is not truncated.
- Sources: runtime:3, boundaries:2
- Cleanup: no

## R3-4. An Unbound reply the parser rejects becomes SERVFAIL; the original bytes (TC, extended RCODE) are lost

- Where: `dns_proxy/pfb_dns_proxy.py:365`
- What is wrong: if `dnswire.parse` raises on Unbound's reply, `resolve`'s `except Exception` sets `MODULE_ERROR` and clears `relay`. The client gets a proxy-built SERVFAIL instead of Unbound's packet. `Message.rcode` is only the low 4 bits, so an extended RCODE in the OPT TTL is also invisible.
- Scenario: Unbound's UDP reply is truncated mid-RR. Or it uses a compression pattern `_read_labels` rejects (a pointer that does not move strictly backwards). Or an RFC 1035 rdata type fails `_expand_rdata`'s length check.
- Consequence: SERVFAIL instead of Unbound's answer. If the discarded packet had TC set, the client is not told to retry over TCP.
- What would settle it: feed `parse` a truncated reply from the pfSense Unbound version. Unbound's usual truncation removes whole RRs, which this parser accepts.
- Sources: runtime:4
- Cleanup: no

## R3-5. The observer swallows every OSError, so a socket Unbound cannot write to drops all reports silently

- Where: `dns_proxy/pfb_upstream_observer.py:93`
- What is wrong: `except OSError: pass` is unconditional, `EACCES` included. The proxy creates `pfb_upstream.sock` with mode 0600, owned by whatever uid it runs as after the optional drop.
- Scenario: the proxy runs with the program default (no `--user`, so root), or with any `--user` other than Unbound's account. The module docstring's example command does not pass `--user`; the packaged rc line passes `--user unbound`, which matches. Unbound, running as `unbound`, sends a report and gets `EACCES`. An oversized datagram also fails with a silent `OSError`.
- Consequence: every upstream-block report is discarded with no log line. DNS still works, but upstream blocks are never logged or counted.
- Sources: runtime:5
- Cleanup: no

## R3-6. Observer socket is bound before chmod 0600, so it is open under the umask in between; reports carry no credential check

- Where: `dns_proxy/pfb_dns_proxy.py:445`–`447` (`serve_observer`: `bind`, then `os.chmod(path, 0o600)`; comment at `:433`); no `umask` call
- What is wrong: the Unix datagram socket is created with mode `0o777 & ~umask`. The 0600 mode the comment relies on is applied one line later. There is no `SO_PASSCRED` or other check on who sent a report; `relay_upstream_response` trusts any JSON that parses.
- Scenario: a local user sends one datagram to `pfb_upstream.sock` between `bind` and `chmod`, or at any time if they share the proxy's uid.
- Consequence: `relay_upstream_response` passes the datagram to `inplace_cb_query_response` (`pfb_unbound.py:3918`). That writes a forged but well-formed upstream-block CSV row (`_log_upstream_block`, `:3291`; CR/LF are folded) for a name and client the sender chooses, and increments the Upstream counter. The callback does not change `pfb["forwarding"]`, although the proxy docstring (`pfb_dns_proxy.py:34`) says it updates the forwarding gate.
- What would settle it: the umask of the supervised process. `022` gives `0755`, which grants nothing; `002` or `000` grants the write.
- Sources: runtime:6, limits:8, intent:C8
- Cleanup: no

## R3-7. `_build_rrsets` makes an RRSIG that precedes its covered RR into its own rrset

- Where: `dns_proxy/unbound_shim.py:210`
- What is wrong: an RRSIG is attached only when the covered rrset is already in that section's map. A signature that comes before its RR, or whose lowercased owner does not match, becomes its own `RRSIG` rrset.
- Scenario: a reply (including a SafeSearch chase glued into `DnsMsg.answer`) has the RRSIG ahead of the A/CNAME it covers, and `python_reply` is on (default off) or something else reads `rrsets[0].rk.type_str`.
- Consequence: `get_o_type` and the reply logger can record the type as `RRSIG` and run `convert_other` over signature bytes. `rrsig_count` on the real set stays 0. The block and SafeSearch decisions are unchanged.
- Sources: runtime:7
- Cleanup: no

## R3-8. `_TcpUpstream` retries a reused connection by sending the same query again

- Where: `dns_proxy/pfb_dns_proxy.py:642`
- What is wrong: when a reused upstream connection fails, the query is sent once more on a new connection, even if the first attempt was already written and answered.
- Scenario: a client connection is reused. Unbound closed the idle upstream connection, or the read timed out after `write`/`drain`. `reused` is true, so the loop reconnects, writes the PROXYv2 header and the query again, and reads that reply.
- Consequence: Unbound performs the lookup twice. Query logs and rate limits see two queries. A fresh connection that fails is not retried.
- Sources: runtime:8
- Cleanup: no

## R3-9. A TCP/DoT client that dribbles bytes holds one of the 128 slots indefinitely

- Where: `dns_proxy/pfb_dns_proxy.py:537`
- What is wrong: each TCP or DoT connection holds a slot until it has been idle for 30 s (`TCP_IDLE_TIMEOUT`). The timer restarts after every successful `readexactly`, and there is no overall per-connection deadline.
- Scenario: 128 clients connect and send one byte, or one tiny frame, more often than every 30 s, and never finish a query.
- Consequence: every further TCP and DoT client is closed in `_turn_away` before a query is read, for as long as the dribbling lasts. UDP is not affected.
- Sources: runtime:9
- Cleanup: no

## R3-10. `_ReplyCatcher` accepts any datagram whose first two bytes match the query ID

- Where: `dns_proxy/pfb_dns_proxy.py:604`
- What is wrong: the first datagram of at least 2 bytes with a matching ID wins. QR, a full header and a matching question are not required.
- Scenario: a datagram of 2 to 11 bytes, or a non-response, with this query's ID arrives on the connected socket from the upstream address before the real reply.
- Consequence: `resolve` fails to parse it and returns SERVFAIL. If it does parse and the module leaves it alone, it is relayed. The real reply is ignored. A local sender who can inject from Unbound's address steers the answer.
- Sources: runtime:10
- Cleanup: no

## R3-11. IPv6 listeners: TCP is v6-only, UDP never sets IPV6_V6ONLY

- Where: `dns_proxy/pfb_dns_proxy.py:210` (and the UDP `socket()` + `bind` at `:217`)
- What is wrong: `bind` picks `AF_INET6` when the address contains `:`. TCP comes from `socket.create_server`, which sets `IPV6_V6ONLY` to 1. The UDP socket is a plain `socket.socket` plus `bind` and leaves the OS default.
- Scenario: `--listen ::` or another IPv6 wildcard. On Linux the UDP default is dual-stack, so an IPv4-mapped client reaches UDP but not TCP. On FreeBSD the default is v6-only until `net.inet6.ip6.v6only` is turned off.
- Consequence: the same client is answered on one transport and refused on the other. Linux tests do not show the FreeBSD behaviour. `--listen ::1` is not affected.
- Sources: runtime:11
- Cleanup: no

## R3-12. Compression pointers may target mid-label offsets or the 12-byte header

- Where: `dns_proxy/dnswire.py:215`–`218` (`_read_labels`)
- What is wrong: a pointer is rejected only when it does not point strictly backwards. It need not land on a label boundary or past the header.
- Scenario: a query whose qname pointer lands in the middle of another label, or at offset 0 in the header, where the bytes happen to form a label sequence under 255 octets.
- Consequence: the name the module filters and logs is whatever that walk produces, which can differ from what Unbound's parser accepts. The name can miss the block list and be forwarded, or match a different list entry. If Unbound rejects the pointer, the client gets FORMERR for a packet the module judged under another name. Loops are still rejected (`target >= cur`, hop cap 127).
- What would settle it: sldns's dname walker on a pointer to offset 0.
- Sources: runtime:12, boundaries:10
- Cleanup: no

## R3-13. Stderr recursion if `py_error.log` cannot be opened while the log directory looks writable

- Where: `dns_proxy/pfb_dns_proxy.py:104` (`ensure_stderr_sink`)
- What is wrong: `logging.basicConfig` is a no-op when the root logger already has a handler. When `/var/log/pfblockerng` passes `os.access` but both attempts to open `py_error.log` fail and the file cannot be removed, no handler is installed. `init_standard` has already replaced `sys.stderr` with `log_stderr`, which logs through the root logger; the last-resort handler writes back to `sys.stderr`.
- Scenario: the directory is writable but `py_error.log` cannot be opened or removed.
- Consequence: the next module log line recurses until the stack overflows. The process dies and the supervisor restarts it. When the directory is not writable, the sink's handler makes `init_standard`'s retry loop a no-op.
- What would settle it: whether a failed `FileHandler` leaves the root logger with no handlers on pfSense's Python.
- Sources: runtime:13
- Cleanup: no

## R3-14. SIGINT/SIGTERM handlers are installed only after boot, so an early TERM skips `deinit`

- Where: `dns_proxy/pfb_dns_proxy.py:754`
- What is wrong: the handlers are installed after the listeners are up, the module has booted, and the "listening" line is logged. Before that, the default SIGTERM kills the process.
- Scenario: the rc stop script, or a `daemon` restart, signals the process during bind or `init_standard`.
- Consequence: `deinit` does not run: watcher threads are not joined and module files may be left half-written. The supervisor starts another copy.
- Sources: runtime:14
- Cleanup: no

## R3-15. PROXYv2 destination is the wildcard address on wildcard or cross-family listeners

- Where: `dns_proxy/pfb_dns_proxy.py:174` (`proxy_endpoints`)
- What is wrong: a local address of the other family is rewritten to `0.0.0.0` or `::`, and a socket bound to a wildcard reports the wildcard as `sockname`.
- Scenario: `--listen 0.0.0.0` or `--listen ::`, or a dual-stack listener whose accepted local address is the other family. The packaged launcher passes concrete addresses.
- Consequence: the PROXYv2 destination is the unspecified address, not the interface the packet arrived on. Any Unbound rule keyed on destination or arrival interface sees the wildcard. Source ACLs are unaffected.
- Sources: runtime:15
- Cleanup: no

## R3-16. One TCP/DoT client can monopolise the event loop with buffered tiny frames

- Where: `dns_proxy/pfb_dns_proxy.py:537` (`_tcp_client` read/resolve loop); `resolve` at `:334`, `:358`
- What is wrong: `readexactly` returns without yielding when the bytes are already buffered (zero-length frames return `b''` immediately). `wait_for` around it never yields either. A `None` reply skips `drain`, and `drain` returns without yielding below the high-water mark.
- Scenario: a connected client writes a stream of `\x00\x00` length prefixes, or 12-byte headers that `resolve` answers locally (FORMERR, `qdcount != 1`, or a name the module finishes without forwarding).
- Consequence: no other TCP/DoT client, UDP datagram, observer report or timeout callback runs until the buffer (up to 128 KiB) is consumed, and the next read brings another burst. Upstream deadlines fire late, so UDP slots stay taken past `--timeout`. Every client sees the stall.
- Sources: limits:1
- Cleanup: no

## R3-17. UDP (512) and TCP/DoT (128) caps are one process-global budget with no per-peer limit

- Where: `dns_proxy/pfb_dns_proxy.py:89`, `:90`, `:523`, `:565`; DoT shares `Frontend._clients` (`:743`)
- What is wrong: the counters are not keyed by peer. There is no per-address cap, rate limit or byte budget. Opcode ≠ 0 is forwarded (`:337`) before the 8-RR cap, and each forwarded query holds its own socket and up to about 64 KiB.
- Scenario: one host opens 128 TCP/DoT connections and holds them (idle, mid-handshake, or with a query every few seconds). Or it sends 512 UDP queries that Unbound does not answer before `--timeout`.
- Consequence: every other client's UDP queries are dropped, and every other TCP/DoT connection is closed at accept. Filling the TCP cap takes DoT down too. Spoofed UDP sources also get the locally built answers, so block, FORMERR and SERVFAIL replies can be reflected at a victim. The tests show that the cap fires, not that a second party is still served.
- Sources: limits:2
- Cleanup: no

## R3-18. A list reload or a slow regex match on the loop thread stalls every client

- Where: `src/usr/local/pkg/pfblockerng/pfb_unbound.py:2246` (reload watcher), `:5329` (`_regex_timed_search`); `dns_proxy/pfb_dns_proxy.py:321` (synchronous `module.operate`)
- What is wrong: the proxy is one asyncio thread. `operate` runs synchronously with no deadline, and the watcher's `rebuild_and_swap` runs in Python while holding the GIL. A regex `search` cannot be interrupted; the timer evicts a slow pattern only after the search returns.
- Scenario: a DNSBL reload while clients are querying, or a query that hits a slow pattern in `regexDB`.
- Consequence: no socket reads and no deadlines fire for the length of the build or the match. Clients get silence, then a burst of late SERVFAILs or answers. Unbound's C workers could keep resolving during a rebuild; this process cannot. R3-16 lets one connection send such queries back to back.
- Sources: limits:3
- Cleanup: no

## R3-19. `--timeout` accepts `inf` and `nan`

- Where: `dns_proxy/pfb_dns_proxy.py:678` (`type=float`, no finite check); used at `:625` and `:653`
- What is wrong: `float()` accepts `inf` and `nan`, and the value is passed to `asyncio.wait_for` unchecked.
- Scenario: the process is started with `--timeout inf` or `--timeout nan`. The rc line does not pass `--timeout`.
- Consequence: with `inf`, a silent upstream holds a UDP slot or TCP slot until the process exits, and 512 such queries block UDP for good. With `nan`, the event loop raises `ValueError: cannot convert float NaN to integer` in `selector.select` and the process dies (observed on 3.13). `daemon -R 5` restarts it, so the box crash-loops on the next forwarded query.
- Sources: limits:4
- Cleanup: no

## R3-20. The program default stays root, then executes `pfb_unbound.py` from the module directory

- Where: `dns_proxy/pfb_dns_proxy.py:19`, `:734` (drop only with `--user`); docstring command at `:6` omits `--user`; `dns_proxy/unbound_shim.py:449` (`chdir` + `exec_module`)
- What is wrong: without `--user` the proxy keeps root and loads `module_dir/pfb_unbound.py`, a file in a directory the Unbound account can write.
- Scenario: an operator, or the documented command, starts the proxy without `--user`. Earlier, anything that can write `/var/unbound` replaced `pfb_unbound.py`. `pfblockerng.inc:4061` does pass `--user unbound`.
- Consequence: the next start runs that file as root, including the watcher threads, which then create files in the chroot as root.
- Sources: limits:5
- Cleanup: no

## R3-21. Legacy DNS-TXT control is authorised only by the UDP peer address

- Where: `dns_proxy/pfb_dns_proxy.py:530`; `pfb_unbound.py:7487` (the only check), `:3733` (`pfb_apply_control_command`)
- What is wrong: the proxy copies the UDP peer into the qstate. `operate` only compares it with `127.0.0.1`, `::1` and `::ffff:127.0.0.1`.
- Scenario: `python_control` and `python_control_legacy` are on (both default off). Any local user sends one UDP TXT query to `127.0.0.1:53` (the rc script always adds loopback) for `python_control.disable` or `python_control.addbypass.<ip>`.
- Consequence: `pfb["python_blacklist"]` is set false, or `gpListDB` gains a bypass, for up to an hour. The sender needs neither the answer nor the root-owned control file. Whether a remote packet that claims source `127.0.0.1` gets through is unchecked (martian filtering).
- Sources: limits:6
- Cleanup: no

## R3-22. A second proxy takes over the observer socket path; the first keeps serving with no reports

- Where: `dns_proxy/pfb_dns_proxy.py:433` (`serve_observer`: `lstat`, `unlink`, `bind`)
- What is wrong: a stale-looking socket is unlinked and replaced without checking whether a live process still owns it.
- Scenario: two processes with the same `--module-dir` and different listen ports. The second unlinks the path and binds a new inode. Unbound's `sendto("pfb_upstream.sock")` follows the path.
- Consequence: reports go to the second process. The one actually answering clients stops logging upstream blocks and stops counting them, with no error.
- Sources: limits:7
- Cleanup: no

## R3-23. `decisionDB` with `decisiondb_max <= 0` never evicts

- Where: `pfb_unbound.py:6484` (`_LruCache`), `:1915` (`getint` accepts 0 and negatives); default at `:1693` is 10000
- What is wrong: a `maxsize` of 0 or less keeps every key.
- Scenario: the ini sets `decisiondb_max` to 0 or below, and clients query distinct names.
- Consequence: the proxy process grows by one entry per distinct name until a reload or exit. Because the shim's cache store is a no-op, the growth follows whatever the clients ask.
- Sources: limits:9
- Cleanup: no

## R3-24. Synthesized replies replace the client's OPT with an empty one; the comment says EDNS is echoed

- Where: `dns_proxy/pfb_dns_proxy.py:245` (`_edns_for`), used by `_error` (`:250`) and `_answer` (`:256`); comment "EDNS echoed" at `:251`
- What is wrong: a reply the proxy builds itself carries a fresh OPT with UDP size 1232 and only the DO bit. COOKIE, ECS, padding, EDE and other client options are not copied. The comment says EDNS is echoed the way Unbound's `error_encode` does. The test `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` only checks that some OPT is present (`tests/dns_proxy/test_frontend_e2e.py:101`).
- Scenario: a client sends a blocked name with an EDNS COOKIE (or ECS), and the proxy answers it (DNSBL block, NXDOMAIN, NODATA SOA, SafeSearch, FORMERR or SERVFAIL).
- Consequence: a client or forwarder that rejects a response whose cookie does not echo its own treats the block as spoofed or missing, so the blocked name times out. Relayed Unbound replies are unaffected.
- What would settle the Unbound comparison: `error_encode` / `reply_info_encode` in Unbound 1.24.
- Sources: boundaries:1, intent:C5
- Cleanup: no

## R3-25. SafeSearch chase target is never evaluated by the module when CNAME validation is off (the default)

- Where: `dns_proxy/pfb_dns_proxy.py:398`
- What is wrong: the chase forwards the target to Unbound with a raw `forward()` and does not call the module. Inside Unbound, `MODULE_RESTART_NEXT` resolves the target through the module stack as its own query.
- Scenario: a SafeSearch CNAME (for example duckduckgo.com to safe.duckduckgo.com) whose target is on a block list, with `dnsbl/pfb_cname` at its default `''` (`pfblockerng_extra.inc:1543`).
- Consequence: the client gets the target's real address. Only with `python_cname` on does the MODDONE pass walk the planted CNAME and close the bypass.
- Sources: boundaries:3
- Cleanup: no

## R3-26. `reply_cache` and `reply_local` callbacks are never fired

- Where: `dns_proxy/pfb_dns_proxy.py:411` (`_send`)
- What is wrong: `init_standard` registers `reply`, `reply_cache`, `reply_local` and `reply_servfail` (`pfb_unbound.py:1558`). `_send` fires only `reply_servfail` (for SERVFAIL) or `reply`.
- Scenario: any answer while the proxy hosts the module, including one Unbound served from its cache or from local-data.
- Consequence: `dns_reply.log` lines that Unbound would tag `cache` or `local` are tagged `reply` / `reply-x`. Anything that counts those tags under-counts cache hits and local answers.
- Sources: boundaries:4
- Cleanup: no

## R3-27. `storeQueryInCache` returns True and stores nothing, so each SafeSearch query is chased again

- Where: `dns_proxy/unbound_shim.py:110`
- What is wrong: the shim claims a successful cache store, which makes `safesearch_cname_redirect` (`pfb_unbound.py:7373`) choose `MODULE_RESTART_NEXT`. The proxy chases once and keeps nothing; `invalidateQueryInCache` is a no-op.
- Scenario: repeated queries for a SafeSearch name.
- Consequence: every query pays another upstream lookup, and a changing target is not held for the TTL the module asked to cache. The first answer can still be correct.
- Sources: boundaries:5
- Cleanup: no

## R3-28. The DoT server context never selects an ALPN protocol

- Where: `dns_proxy/pfsense_dot.py:100`
- What is wrong: `server_context` sets a TLS 1.2 minimum and no ALPN. Unbound's DoT listener selects `dot` (NLnetLabs/unbound#1222, released in 1.23).
- Scenario: `--dot` is on, and a client offers ALPN `dot` and aborts when the server selects none.
- Consequence: the handshake fails and that client has no DNS-over-TLS, although the same client worked against Unbound.
- What would settle it: the pfSense build's listen SSL context, and whether clients on that install abort when ALPN is absent.
- Sources: boundaries:6
- Cleanup: no

## R3-29. Valid queries with QDCOUNT ≠ 1 or more than 8 other RRs get a FORMERR that echoes no question

- Where: `dns_proxy/pfb_dns_proxy.py:88` (`MAX_QUERY_RRS`), `:339`
- What is wrong: these queries are answered with a header-only FORMERR instead of being forwarded. The 8-record limit is above the common case and below what the protocol allows.
- Scenario: a well-formed query that Unbound would answer, with QDCOUNT other than 1, or with one OPT plus enough extra records to pass 8.
- Consequence: the client gets FORMERR, or times out if it accepts only a FORMERR that echoes its question. Non-zero opcodes are forwarded and are not affected.
- Sources: boundaries:7
- Cleanup: no

## R3-30. Synthesized answers echo a non-IN question class but force answer RRs to class IN

- Where: `dns_proxy/pfb_dns_proxy.py:256`, `dns_proxy/dnswire.py:374`
- What is wrong: the client's question is echoed as sent, while `rr_from_text` accepts only class IN. Unbound's `set_return_msg` rewrites the question to the `DNSMessage` class (IN).
- Scenario: a blocked name queried with class CH or another non-IN class.
- Consequence: the question class and the answer class disagree, and a client that checks the question echo can reject the block. Ordinary stubs send IN.
- Sources: boundaries:8
- Cleanup: no

## R3-31. DNSBL teardown deletes `pfb_unbound.py` while a surviving snapshot still starts the proxy without `--no-module`

- Where: `src/usr/local/pkg/pfblockerng/pfblockerng.sh:404`, `:424`; `pfblockerng.inc:10002`, `:4061`; `dns_proxy/pfb_dns_proxy.py:736`
- What is wrong: `dnsbl_cache teardown` removes every name in `PFB_PY_SHIPPED`, including `pfb_unbound.py` and `pfb_upstream_observer.py`. The generated rc line never passes `--no-module`, and the rc start guard only checks that the snapshot is not empty.
- Scenario: an apply with DNSBL disabled while `pfb_dns_proxy_saved` is still set because the proxy did not exit on restore (the documented `pfb_dns_proxy_resolver(FALSE)` path). `pfb_unbound_python()` restarts the proxy while the module is still on disk (`pfblockerng_apply.inc:3171`), then `pfb_unbound_dnsbl()` (`:3174`) tears it down. The next start (reboot, crash, later apply) dies on import, and `daemon -r -R 5` relaunches it repeatedly.
- Consequence: nothing answers the Resolver's old port, and Unbound stays on 5353/5354. LAN DNS is down until something stages `pfb_unbound.py` again. Related: R3-38 (the `--no-module` mode is never selected).
- Sources: boundaries:9
- Cleanup: no

## R3-32. `pfb_upstream_observer.py` is not in the file pair whose change restarts the Resolver

- Where: `pfblockerng.inc:331` (`unbound_py_module_src`), `pfb_unbound.py:653` (`PFB_MODULE_CODE_FILES`), against `pfblockerng.sh:404` (`PFB_PY_SHIPPED`)
- What is wrong: only `pfb_unbound.py` and `pfb_dnsbl_regex_rules.py` trigger a Resolver restart. The observer is staged with them and is the script Unbound runs while the proxy is on.
- Scenario: a package update changes the observer but not those two files. Install stages it (`pfblockerng_install.inc:775`) and restarts the proxy (`:780`). Unbound restarts only in the sqlite-move branch (`:789`), and an ordinary apply takes the zero-downtime swap (`pfblockerng.inc:13395`, `:13536`).
- Consequence: Unbound keeps running the old observer until something else restarts it. If the report format changed, reports are dropped (one warning, then silence) for that whole time.
- What would settle it: whether a pfSense package upgrade restarts Unbound outside this install script.
- Sources: boundaries:11
- Cleanup: no

## R3-33. Usage header says the drop sets NAME's supplementary groups; the code clears them

- Where: `dns_proxy/pfb_dns_proxy.py:21` (header), `:153` (`drop_privileges`)
- What is wrong: the header says supplementary groups, group and user "are set to NAME's". `drop_privileges` calls `os.setgroups([])`, then `setgid` of the primary group, then `setuid`. `tests/dns_proxy/test_privilege_drop.py:249` and `:265` pin `Groups: []`.
- Scenario: the rc script starts the proxy with `--user unbound`, or with any account that has supplementary groups.
- Consequence: a file, directory or certificate that the account can read only through a supplementary group is unreadable after the drop, contrary to the header.
- Sources: intent:C1
- Cleanup: no

## R3-34. The amended issue and the code describe different products, and they disagree on Unbound's port

- Where: issue #3515 in `pfb-issues.md` (owner decision "Enabling sets `unbound/port` to 5353"; the 2026-10-18 amendment: pfB-DNS tab, mode table, "Unbound listens only on `127.0.0.1:5353`"); code `pfblockerng_dnsbl.php:2872`, `pfblockerng.inc:12320`, `:12488`
- What is wrong: the issue the PR says it fixes still requires a pfB-DNS tab independent of DNSBL, a forward-only mode, `unbound/port` set to 5353, and a single listener on `127.0.0.1:5353`. The tree has a checkbox on the DNSBL page, always boots the module, keeps `unbound/port`, and listens on loopback 5354 plus 5353 on IPv4 and IPv6. The PR body matches the code, not the issue.
- Scenario: an operator, or a later change, follows the issue body against this head.
- Consequence: the issue's verification bullet is false of this head. There is no pfB-DNS tab, and DNSBL off restores the old integration instead of a forward-only proxy.
- Sources: intent:C3
- Cleanup: no

## R3-35. "Keeping the Listen Port keeps 127.0.0.1 in resolv.conf" omits the port-53 condition

- Where: PR body; `pfblockerng.inc:3549` (unconditional claim); the condition is in `pfblockerng.inc:12322` and `docs/misc/architecture-notes.md:375`; the checkbox help allows other ports (`pfblockerng_dnsbl.php:2882`)
- What is wrong: pfSense writes `nameserver 127.0.0.1` only while the port is 53, but the claim is made for any kept Listen Port.
- Scenario: the Listen Port is a supported value other than 53, 5353 or 5354. The toggle is on, and `system_resolvconf_generate()` runs. The smoke test asserts this only for the default port (`tests/smoke/test_smoke_dns_proxy.py:26`, `:797`).
- Consequence: the firewall's own lookups do not go through the proxy, so they are not DNSBL-filtered.
- What would settle it: `system_resolvconf_generate` in the targeted pfSense version.
- Sources: intent:C4
- Cleanup: no

## R3-36. "Every other query is forwarded to Unbound" is not true of packets the proxy answers or drops itself

- Where: PR body; checkbox help `pfblockerng_dnsbl.php:2880`; `dns_proxy/pfb_dns_proxy.py:3`; `tests/smoke/test_smoke_dns_proxy.py:4`; code at `pfb_dns_proxy.py:334`, `:339`, `:343`
- What is wrong: these statements say DNSBL decisions are the proxy's only local answers. Response packets and short packets are dropped. Queries with `qdcount != 1`, more than 8 other RRs, or a parse error get a proxy-built FORMERR.
- Scenario: a client sends a response packet, a query with no question, or a query with nine additional records.
- Consequence: Unbound's ACL, query log and rate limits never see those packets, and the client gets silence or the proxy's FORMERR. The behaviour is deliberate and tested; the statements are broader than the code.
- Sources: intent:C6
- Cleanup: no

## R3-37. "No UDP query is lost while the module boots" ignores the socket receive buffer

- Where: `dns_proxy/pfb_dns_proxy.py:207`
- What is wrong: datagrams wait on the bound socket only until the kernel receive buffer fills, and `boot()` runs `init_standard()` (DNSBL data load) before anything reads the socket.
- Scenario: the proxy restarts during a burst of client queries that exceeds the buffer during module init.
- Consequence: the kernel drops the excess with no log line from the proxy, contrary to the comment. Clients time out and retry.
- What would settle it: the buffer size `bind` leaves in place, and how long `init_standard` takes on a full DNSBL set.
- Sources: intent:C7
- Cleanup: no

## R3-38. `--no-module` ("pfB-DNS with DNSBL off") is never how the service starts

- Where: `dns_proxy/pfb_dns_proxy.py:18`, `:736`; the only production argv is `pfblockerng.inc:4061`
- What is wrong: the header defines the forward-only mode, but the flag appears only in this module and in `tests/dns_proxy/`. `pfb_unbound_python()` moves the Resolver only with DNSBL on (`pfblockerng.inc:12532`).
- Scenario: ordinary enabling and disabling of DNSBL, including DNSBL off while the toggle is on.
- Consequence: the flag, the `module is None` branches in `resolve`/`serve`, `test_no_module.py`, and the no-module cases in `test_privilege_drop.py` and `test_integration_unbound.py` are unreachable in production. The fix is either to pass the flag from the service or to remove all of these. Related: R3-31 (a missing `--no-module` on the rc line is part of that failure).
- Sources: intent:C2
- Cleanup: yes

## R3-39. The architecture note's list of refused moves is shorter than the code's

- Where: `docs/misc/architecture-notes.md:390`; code `pfblockerng.inc:12437`, `:12444`, `:12450`
- What is wrong: the note omits Listen Port 5354, an `interface:` line on 5354, and an admin `port:` line, all of which `pfb_dns_proxy_refuse` rejects. The PR body and the checkbox help do list them.
- Scenario: an operator reads the note, sets the Listen Port to 5354 or adds `port:` in Custom Options, and enables the proxy.
- Consequence: the move is refused, and while the toggle is on DNSBL blocks nothing. The operator was told those settings were not refused.
- Sources: intent:C9
- Cleanup: no

## R3-40. Two tests assert a wall-clock ceiling

- Where: `tests/dns_proxy/test_hostile.py:93`, `:113` (`elapsed < SLOW`, `SLOW = 0.05`)
- What is wrong: `.agents/policy/testing.md` forbids elapsed wall-clock floors and ceilings.
- Scenario: a slow or busy runner, or a parser that is still quadratic but finishes in under 50 ms on a fast one.
- Consequence: false failures on slow runners and false passes on fast ones. The WireError, the 12-byte FORMERR and the 127-hop cap are the real pins.
- Sources: intent:C10
- Cleanup: no

## R3-41. The per-test alarm does not reap child processes or report STUCK/ENVIRONMENT

- Where: `tests/dns_proxy/hang_guard.py:18`
- What is wrong: the policy says a watchdog "must interrupt and reap owned work … and report `STUCK/ENVIRONMENT` distinctly". The fixture raises a plain `TimeoutError` in the test process.
- Scenario: a test blocks past `PFB_TEST_TIMEOUT` (default 60 s) after spawning a proxy subprocess.
- Consequence: pytest reports an ordinary error, and the child can keep running until the runner session is reaped.
- Sources: intent:C11
- Cleanup: no

## R3-42. `pfb_upstream_observer.py` lacks the future import and type hints the Python rules require

- Where: `dns_proxy/pfb_upstream_observer.py`; rule in `.agents/context/lang-python.md`
- What is wrong: there is no `from __future__ import annotations`, and `init_standard`, `deinit`, `inform_super`, `operate` and `relay_upstream_response` are not annotated. The sibling modules and `pfb_unbound.py` follow the rule.
- Scenario: any edit or type check of the file.
- Consequence: a rule violation. The fix is to add the import and the annotations.
- Sources: intent:C12
- Cleanup: no

## R3-43. The hermetic e2e module says the Docker suite runs "the same flows"

- Where: `tests/dns_proxy/test_frontend_e2e.py:3`; `tests/dns_proxy/test_integration_unbound.py`
- What is wrong: the integration module has no counterpart for no-AAAA, the python_control TXT answer, a non-query opcode, a header-only FORMERR, or a dropped response packet.
- Scenario: a reader takes a green integration run as proof of those FakeUnbound cases.
- Consequence: those cases look as if they were verified against real Unbound when they were not.
- Sources: intent:C13
- Cleanup: no

## R3-44. A quiet apply logs "listen addresses changed" whenever the rc script bytes differ

- Where: `pfblockerng.inc:4140`
- What is wrong: the restart condition is any change in the rc file bytes, which includes the port and `--dot`. The log line always says the listen addresses changed.
- Scenario: the Listen Port or the saved DoT flag changes while the addresses do not, and the apply takes `pfb_dns_proxy_ensure_running`.
- Consequence: the restart is correct, but the log points the operator at an address change that did not happen.
- Sources: intent:C14
- Cleanup: no

## R3-45. Synthesized replies: CD, AA, and RA with RD clear are not pinned by tests

- Where: `dns_proxy/pfb_dns_proxy.py:252` (`_error`), `:258` (`_answer`)
- What is wrong: no test sets the CD bit, asserts AA on a proxy-built reply, or checks RA when the query has RD clear (`test_frontend_e2e.py:65`, `:95`; `test_safesearch.py:124`).
- Scenario: a CD query, a module message with AA, or an RD-clear query answered by the proxy.
- Consequence: removing the CD copy, the AA copy or the RA-without-RD behaviour leaves every test green. A client that set CD would then get CD clear on blocks, FORMERRs, SERVFAILs and SafeSearch answers.
- Sources: tests-ui:1
- Cleanup: no

## R3-46. No test binds or serves on an IPv6 address

- Where: `dns_proxy/pfb_dns_proxy.py:210`, `:217`
- What is wrong: `--listen ::1` is only parsed (`test_frontend_e2e.py:395`). No test calls `bind("::1", ...)` or exchanges a packet over IPv6.
- Scenario: the service listens on `::1` (the rc script adds it) and a client asks over IPv6, or someone passes `--listen ::`.
- Consequence: IPv6 serving can break with the suite still green. The UDP/TCP v6-only split (R3-11) is also invisible: CI runs on Linux, where UDP is dual-stack by default, while pfSense is FreeBSD.
- Sources: tests-ui:2
- Cleanup: no

## R3-47. A non-DNS SafeSearch chase reply is untested (SERVFAIL versus baked address)

- Where: `dns_proxy/pfb_dns_proxy.py:401` (`WireError` escapes to `resolve`'s `except Exception` at `:377`)
- What is wrong: `test_safesearch.py:199` covers silence, NODATA, NXDOMAIN and a parseable SERVFAIL. Nothing sends the chase bytes that are not a DNS message; `test_unparseable_unbound_reply_gives_servfail` covers only the first hop.
- Scenario: the first query is fine and the chase reply is `b"\x00\x01"`.
- Consequence: if that parse error were swallowed and treated like silence, the client would get the baked address instead of SERVFAIL, and no test would fail.
- Sources: tests-ui:3
- Cleanup: no

## R3-48. Non-query opcodes bypass the failure handling that queries get

- Where: `dns_proxy/pfb_dns_proxy.py:337` (`return await forward(wire)`, before the `try` at `:357`)
- What is wrong: a silent upstream (`None`) is a drop rather than SERVFAIL, and an exception from `forward` escapes `resolve`. The only test (`test_frontend_e2e.py:192`) uses a successful canned reply.
- Scenario: a NOTIFY, UPDATE or other non-QUERY opcode, and Unbound says nothing or `forward` raises.
- Consequence: the client waits out its own timeout, or a UDP task or TCP handler fails. Changing this behaviour, or breaking the bypass entirely, does not show up in tests.
- Sources: tests-ui:4
- Cleanup: no

## R3-49. A TCP client that stops reading is disconnected through an uncaught TimeoutError

- Where: `dns_proxy/pfb_dns_proxy.py:546` (`wait_for(writer.drain(), TCP_IDLE_TIMEOUT)` outside the inner `except` at `:541`; outer `except OSError` at `:547`)
- What is wrong: the reporter says `TimeoutError` is not an `OSError` here, so the drain timeout escapes the handler. (The runtime and limits walks state the opposite for 3.11+; neither filed it.) `test_hostile.py:209` asserts only that the client sees EOF, not the logs.
- Scenario: a TCP or DoT client receives a reply and never reads it, so `drain` times out.
- Consequence: the connection closes, then the handler raises and the process logs an unhandled timeout for what the comment calls a normal drop. The test stays green.
- Sources: tests-ui:5
- Cleanup: no

## R3-50. FORMERR after a parse error is not pinned as header-only

- Where: `dns_proxy/pfb_dns_proxy.py:341`
- What is wrong: `test_frontend_e2e.py:214` (`test_query_with_a_broken_question`) and `test_no_module.py` assert only `rcode == 1`. The 12-byte length asserts in `test_hostile.py:106` cover only the count-based FORMERRs.
- Scenario: qdcount 1 with a truncated question or an illegal pointer.
- Consequence: this FORMERR could start echoing the broken question (the amplification the 12-byte asserts exist to forbid) without a test failing. The comment at `:332` says every FORMERR is header-only.
- Sources: tests-ui:6
- Cleanup: no

## R3-51. The OPT's UDP size, and the absence of client options, on proxy-built replies are not pinned

- Where: `dns_proxy/dnswire.py:123` (`make_opt(udp_size=1232)`), called from `dns_proxy/pfb_dns_proxy.py:247`
- What is wrong: `test_dnswire.py:109` passes 1232 explicitly. The block-answer test checks only that an OPT exists, and the chase test checks only DO. No test sends an extra option and asserts what the reply does with it.
- Scenario: a block, SERVFAIL, FORMERR or SafeSearch chase.
- Consequence: the advertised size could become 512 or 4096, or client options could start being copied, with no failing assertion. Suite answers are small, so a size that truncates a real answer would not show up.
- Sources: tests-ui:7
- Cleanup: no

## R3-52. Boot failure and a raising `deinit` are not exercised by any test

- Where: `dns_proxy/pfb_dns_proxy.py:120` (`boot` rollback), `:130` (`shutdown` `try`/`finally`)
- What is wrong: only the success paths are tested. `test_install_failure_leaves_nothing_behind` fails inside `shim.install`, before `boot`'s `try`.
- Scenario: `init_standard` returns false or raises, or `deinit` raises during stop.
- Consequence: dropping the rollback would leave the shim names on `builtins`, the cwd changed, and `sys.stderr` pointing at the recursing logger, with no test going red. Later tests in the same worker would also see the leaked shim in place of the conftest stub.
- Sources: tests-ui:8
- Cleanup: no

## R3-53. Two root-only skips are missing from the skip allowlist

- Where: `tests/dns_proxy/test_privilege_drop.py:254` (`[nobody]`, `[root]` under `NEEDS_ROOT` at `:34`); `tests/skip-allowlist.txt:80`; `scripts/check_skip_allowlist.py:91`
- What is wrong: only the with-module pair is listed. The no-module pair is not.
- Scenario: pytest runs as non-root, which is the CI job (`.github/workflows/test.yml`), and both no-module cases skip.
- Consequence: the skip-allowlist gate exits 1 and fails the pytest job.
- Sources: tests-ui:9
- Cleanup: no

## R3-54. Under the default `-n auto`, the Docker tests race on ports and on the image build

- Where: `pyproject.toml` `addopts`; `tests/dns_proxy/test_integration_unbound.py:149` (`_free_port`), `:183`; image tag shared with `test_unbound_clause_shape.py`
- What is wrong: `_free_port` binds `:0`, closes the socket and returns the number, and Unbound later binds it with `--network host`. Every worker that finds the image missing runs `docker build -t` with the same tag.
- Scenario: several xdist workers on a cold runner.
- Consequence: integration tests fail, or answer against another worker's Unbound, and a cold job can fail the image build, all while the proxy itself is fine.
- Sources: tests-ui:10
- Cleanup: no

## R3-55. The compression-pointer hop cap is not pinned at 127

- Where: `dns_proxy/dnswire.py:77` (`_MAX_HOPS = 127`)
- What is wrong: tests reject a chain of 200 (`test_hostile.py:89`) and accept a chain of 100 (`:96`).
- Scenario: a name carried by 101 to 199 pointers.
- Consequence: the cap could move anywhere in 101..199 with both tests green.
- Sources: tests-ui:11
- Cleanup: no

## R3-56. Observer report qname boundaries (empty and exactly 1024) are not tested

- Where: `dns_proxy/pfb_dns_proxy.py:267` (`_upstream_report`); `tests/dns_proxy/test_upstream_observer.py` `MALFORMED`
- What is wrong: the tests cover 1025 only.
- Scenario: a report with an empty qname, or one of exactly `MAX_REPORT_QNAME` (1024) characters.
- Consequence: an empty name could be logged, or a 1024-character name dropped, without a red test.
- Sources: tests-ui:closing-1
- Cleanup: no

## R3-57. `_ReplyCatcher.error_received` is untested

- Where: `dns_proxy/pfb_dns_proxy.py:608`
- What is wrong: a socket error becomes "no reply", and no test covers that path.
- Scenario: the upstream socket gets an ICMP error.
- Consequence: the error being swallowed is not pinned; the client sees SERVFAIL either way.
- Sources: tests-ui:closing-2
- Cleanup: no

## R3-58. The dns_proxy conftest puts the proxy directory at `sys.path[0]` for the whole worker

- Where: `tests/dns_proxy/conftest.py:17`
- What is wrong: for the rest of the worker, the proxy's modules shadow any same-named module.
- Scenario: a later test elsewhere imports `dnswire`, `proxyv2`, `unbound_shim` or `pfsense_dot`.
- Consequence: that test silently gets the proxy's module. No such import exists today.
- Sources: tests-ui:closing-3
- Cleanup: no

## R3-59. The real credential-change proof runs only as root

- Where: `tests/dns_proxy/test_privilege_drop.py:48` (mocked order); the live tests skip when `geteuid() != 0`
- What is wrong: on the default (non-root) run, only the call order of `setgroups`/`setgid`/`setuid` is checked, with mocks.
- Scenario: CI or a developer runs pytest as non-root.
- Consequence: a drop that calls all three functions without actually changing credentials goes unnoticed.
- Sources: tests-ui:closing-4
- Cleanup: no

## Counts

- Raw candidates read: runtime 15, limits 9, boundaries 11, intent 14, tests-ui 15 (11 numbered plus 4 closing rows). Total 64.
- Distinct entries: 59. Merged groups: R3-3 (2), R3-6 (3), R3-12 (2), R3-24 (2).
- Coverage check: every candidate id appears in exactly one `Sources:` line (runtime:1–15, limits:1–9, boundaries:1–11, intent:C1–C14, tests-ui:1–11 and closing-1–4).
