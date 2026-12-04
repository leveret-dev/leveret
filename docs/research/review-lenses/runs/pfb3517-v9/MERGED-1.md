# Merged findings, run 1

Target: pfBlockerNG/pfBlockerNG#3517, Python part, head `8ce115ea`. Nothing is judged or dropped here.

Path prefixes: `DP/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `T/` = `tests/dns_proxy/`,
`P/` = `src/usr/local/pkg/pfblockerng/`.

Candidate ids: `<area>:<number in that report's table>`. The tests-ui closing row (candidate 23) holds nine
separate one-line items that need different fixes; they are counted as nine raw candidates, `tests-ui:23a` to
`tests-ui:23i`, in the order the report lists them.

## Production behaviour

### R1-1 SafeSearch chase keeps the stale rcode of the first lookup
- `DP/pfb_dns_proxy.py:384-404` (with `:368-370`)
- Wrong: `_chase_cname` never resets `qstate.return_rcode`; it keeps the rcode of the first lookup of the original name. The module clears it only in the "has address" and "baked" branches (`P/pfb_unbound.py:7340`, `:7304`).
- Scenario: SafeSearch CNAME entry; Unbound answers the original name SERVFAIL or REFUSED; the chase finds no address for the query type and there is no baked address (for example AAAA with no `v6`).
- Consequence: the client gets SERVFAIL or REFUSED for a name the module redirected, instead of the bare CNAME.
- Sources: runtime:1
- Cleanup: no

### R1-2 Chase ignores the rcode and TC bit of Unbound's reply for the target
- `DP/pfb_dns_proxy.py:400-402`
- Wrong: only the answer section of the chase reply is read; rcode and TC are ignored, and there is no TCP retry on TC.
- Scenario: the target is NXDOMAIN or SERVFAIL at Unbound, or its UDP reply is truncated.
- Consequence: NOERROR with a bare CNAME or the baked address where the truth is NXDOMAIN or SERVFAIL; a truncated reply silently becomes "no address". (Truncation overlaps R1-3.)
- Sources: runtime:2
- Cleanup: no

### R1-3 Chase query does not copy CD, and a truncated chase reply counts as "no address"
- `DP/pfb_dns_proxy.py:384-404`
- Wrong: the chase asks Unbound with a fresh message that copies only DO from the client; CD is not copied; a truncated UDP reply is treated as no address.
- Scenario: SafeSearch CNAME redirect over UDP with a large target answer, or a CD client.
- Consequence: the module falls back to the baked (possibly stale) address although Unbound could resolve the target.
- Sources: boundaries:21
- Cleanup: no

### R1-4 Replies the proxy builds are never fitted to the client's UDP size and never set TC
- `DP/pfb_dns_proxy.py:256-260`, `:402`, `:545`, `:584`; `DP/dnswire.py:299-334`
- Wrong: `_answer` re-encodes with owner-name compression only and no size limit; no truncation, no TC.
- Scenario: SafeSearch chase whose target has a large answer (many A records, RRSIGs with DO), UDP client without EDNS or with a small buffer. Over TCP a message over 65535 octets.
- Consequence: an oversized UDP reply is sent whole, dropped by the client with no TC to trigger a TCP retry. Over TCP `struct.pack("!H", ...)` raises `struct.error`, not caught by `except OSError`: connection ends with an unhandled exception in the log.
- Sources: runtime:3
- Cleanup: no

### R1-5 Reused upstream TCP connection retries on every failure, including a timeout
- `DP/pfb_dns_proxy.py:642-659`
- Wrong: the retry is keyed on `reused`, not on the failure kind; the comment says only "Unbound closed it while idle" is retried.
- Scenario: second query on a client TCP/DoT connection is slow or unanswered in Unbound.
- Consequence: the query is sent to Unbound twice; the client waits 2 × `--timeout` (runtime) or up to 4 × `--timeout`, 20 s, counting connect, header and body waits (limits) for its SERVFAIL while holding a slot.
- Sources: runtime:4, limits:9
- Cleanup: no

### R1-6 `drain()` toward Unbound has no timeout
- `DP/pfb_dns_proxy.py:652`
- Wrong: every other upstream await is under `wait_for`; this one is not.
- Scenario: Unbound stops reading its TCP socket; a client query near 64 KiB plus the PROXY header passes the high-water mark (the kernel send buffer must be full too).
- Consequence: `resolve` never returns for that client; the connection keeps one of the 128 slots with no bound (the idle timer is not running then). 128 such clients deny TCP.
- Sources: runtime:5, limits:8
- Cleanup: no

### R1-7 `--timeout` is documented as one wait, but TCP/DoT waits per step
- `DP/pfb_dns_proxy.py:15` vs `:642-659`, `:384-404`
- Wrong: the help says "wait for Unbound before answering SERVFAIL (default 5)". Over TCP/DoT the wait applies per step (connect, length, body), a reused connection gets a second full try, `drain()` has none, and a SafeSearch chase adds a second forward.
- Scenario: Unbound accepts the connection and then stalls.
- Consequence: a TCP/DoT client waits up to 30 s (60 s with a chase) for SERVFAIL and holds a slot meanwhile.
- Sources: intent:9
- Cleanup: no

### R1-8 Non-QUERY opcode is forwarded early, and silence from Unbound becomes a drop
- `DP/pfb_dns_proxy.py:337-338` (with `:26-28`, `:327-333`, `:543-546`, `:582-584`)
- Wrong: a non-zero opcode is forwarded before the record-count check, without parsing and outside the `try`; a `None` result is returned as "send nothing". The docstring says silence is a SERVFAIL and that the header is checked first. `MAX_QUERY_RRS` does not apply to these packets. No warning is logged.
- Scenario: NOTIFY, UPDATE or STATUS while Unbound is down, restarting or slow.
- Consequence: no answer at all; over TCP the client hangs until the 30 s idle timeout. An ordinary query gets SERVFAIL in the same outage.
- Sources: runtime:6, boundaries:26, intent:10
- Cleanup: no

### R1-9 Non-ASCII text in a certificate or key field raises an uncaught `ValueError`
- `DP/pfsense_dot.py:138-146` (with `DP/pfb_dns_proxy.py:696-704`)
- Wrong: `base64.b64decode(str)` raises plain `ValueError` for non-ASCII; only `binascii.Error` is caught, and `_dot_setup` catches only `DotConfigError`.
- Scenario: `config.xml` holds a damaged or hand-edited `crt`/`prv` value and DoT is on.
- Consequence: the proxy dies at start with a traceback, the supervisor relaunches every 5 s, and plain DNS on port 53 stays down, which `_dot_setup`'s docstring says must not happen.
- Sources: runtime:7
- Cleanup: no

### R1-10 Temporary directory or file failure in `server_context` is outside the `try`
- `DP/pfsense_dot.py:201-212` (with `DP/pfb_dns_proxy.py:699-704`)
- Wrong: only `load_cert_chain` is inside the `try`; `TemporaryDirectory`, `os.open` and `write` are not.
- Scenario: `/tmp` is full, read-only or missing when the proxy starts with `--dot`.
- Consequence: the whole proxy fails to start instead of serving plain DNS with DoT off.
- Sources: runtime:8
- Cleanup: no

### R1-11 Certificate, key and DoT port are read once and never reloaded
- `DP/pfb_dns_proxy.py:724`; `DP/pfsense_dot.py:161-186`
- Wrong: nothing on the Python side re-reads them; no PHP restart on a certificate change was found.
- Scenario: the Resolver's certificate is renewed or replaced (ACME, manual), or `tlsport` changes, while the proxy runs.
- Consequence: DoT clients are served the old, possibly expired, certificate until something restarts the proxy.
- Sources: runtime:9
- Cleanup: no

### R1-12 PR body says "saved DoT certificate and port"; they are read from the live config
- PR body; `DP/pfsense_dot.py:74,83`; `P/pfblockerng.inc:3562,4040`
- Wrong: the certificate and port come from the live `config.xml` at start, not from the snapshot (which holds only `active_interface`, `enablessl`, `custom_options`).
- Scenario: the user changes `sslcertref` or `tlsport` while the proxy is on.
- Consequence: the proxy serves the new values after its next restart; "saved" is true only for the on/off switch. Statement precision.
- Sources: intent:33
- Cleanup: no

### R1-13 `drop_privileges` clears supplementary groups; the docstring says they are set to the user's
- `DP/pfb_dns_proxy.py:149-157` vs docstring `:21-23`; `T/test_privilege_drop.py:249` pins `Groups: []`
- Wrong: `os.setgroups([])` instead of `os.initgroups(account.pw_name, account.pw_gid)`. Unbound itself uses `initgroups`.
- Scenario: `--user unbound` (what the rc script passes) where access to a file the module needs (GeoIP database, log directory) comes from a supplementary group.
- Consequence: the module in the proxy cannot open what the same module inside Unbound could, and the operator is told otherwise. Also (boundaries only): a non-root start with `--user <self>` fails because `setgroups` needs privilege, although the docstring says becoming the user you already are works.
- Sources: runtime:10, boundaries:15, intent:5
- Cleanup: no

### R1-14 `bind` builds the reason text with `os.strerror` for `socket.gaierror`
- `DP/pfb_dns_proxy.py:220-226`
- Wrong: `gaierror.errno` is an `EAI_*` code, not an errno.
- Scenario: `--listen` with something that is not an address.
- Consequence: the warning names a wrong cause: "Unknown error -2" on Linux; on FreeBSD the unrelated text for errno 8 ("Exec format error", from memory).
- Sources: runtime:11
- Cleanup: no

### R1-15 `--port` and `--timeout` are not range-checked
- `DP/pfb_dns_proxy.py:673`, `:678`, with `:213-226`, `:765-771`
- Wrong: a port outside 0-65535 makes `bind()` raise `OverflowError`, not an `OSError`, so it is re-raised instead of becoming a `ListenError`; `main` catches only `DropError` and `ListenError`. `--timeout` accepts 0, negatives and `nan`. No test passes such a port.
- Scenario: `--port 70000` or `-1` (operator or hand-edited rc script); `--timeout 0`.
- Consequence: a traceback instead of the "cannot listen" line; `--timeout 0` makes every forwarded query a SERVFAIL.
- Sources: runtime:12, tests-ui:21
- Cleanup: no

### R1-16 `shim.install()` changes directory after injecting builtins and outside the cleanup `try`
- `DP/unbound_shim.py:437-460`
- Wrong: `sys.path.insert` and `os.chdir(module_dir)` sit between `_saved = ...` and `try:`; `boot()` calls `install()` outside its own `try` too.
- Scenario: `--module-dir` does not exist or is not searchable by the dropped user.
- Consequence: the daemon dies with a raw `FileNotFoundError` traceback (no "module dir" message). In-process callers (tests) are left with the shim installed, `sys.path` changed, and every later `install()` failing with "shim already installed".
- Sources: runtime:13
- Cleanup: no

### R1-17 Observer socket has umask-derived permissions between `bind` and `chmod(0600)`
- `DP/pfb_dns_proxy.py:447-448`
- Wrong: bound with the process umask, then set to 0600; the docstring says "mode 0600, so only its owner can report".
- Scenario: the daemon inherits a permissive umask (for example 0) and a local user sends a datagram in the window. With umask 022 only the owner can write. The directory is `/var/unbound`.
- Consequence: a forged upstream-block report is accepted: a false line in the block log and a bumped Upstream counter. Fix named: set the umask before `bind` or bind inside a 0700 directory.
- Sources: runtime:14, limits:13, intent:35
- Cleanup: no

### R1-18 Report limits exceed what the Unix datagram socket carries; losses are silent
- `DP/pfb_upstream_observer.py:91-94`; `DP/pfb_dns_proxy.py:95-97`, `:445-452`
- Wrong: the proxy validates reports up to 8 options of 4 KiB each (8192 hex digits; JSON doubles the data). FreeBSD Unix datagram defaults are small (`net.local.dgram.maxdgram` 2048, `recvspace` 4096, from memory; larger from FreeBSD 14). The proxy sets no `SO_RCVBUF` and asyncio reads one datagram per loop pass. The observer swallows every `OSError` (`EMSGSIZE`, full buffer) as "proxy not listening".
- Scenario: (a) an upstream reply with a long EDE EXTRA-TEXT or several large options; (b) a forwarding resolver under load sends a report per upstream response while the single-threaded proxy is busy.
- Consequence: upstream blocks are neither logged nor counted, with no trace anywhere. The comment "4 KiB: more than an upstream UDP reply holds" states a bound the socket never reaches.
- Sources: runtime:15, limits:14, boundaries:13
- Cleanup: no

### R1-19 Observer reports `query_reply.addr`, which may be the proxy's address under PROXYv2
- `DP/pfb_upstream_observer.py:83-85`
- Wrong: Unbound receives every query from the proxy over PROXYv2; if pythonmod's `addr` is the transport peer and not the PROXYv2 client, the report carries 127.0.0.1.
- Scenario: any upstream block while the proxy fronts Unbound.
- Consequence: every upstream block is logged against 127.0.0.1 (treated as "resolver"), not the real client. Rests on memory of Unbound's `comm_reply`.
- Sources: runtime:16
- Cleanup: no

### R1-20 Every query runs the module's `operate`; the `cache` and `local` reply callbacks never fire
- `DP/pfb_dns_proxy.py:353-382`, `:411-413`; `DP/unbound_shim.py:7-10`; `P/pfb_unbound.py:3843-3887`, `:7685-7693`
- Wrong: inside Unbound a cache hit or local-data answer skips `operate()` and is logged by `inplace_cb_reply_cache` / `reply_local`. In proxy mode every answer goes through NEW and MODDONE and the `reply` callback. The shim docstring says the cache and local callbacks "fire only inside Unbound"; the effect is not listed under the PR's "Known limits".
- Scenario: any repeated query; any host override or local-zone answer.
- Consequence: `dns_reply.log` loses the `cache` and `local` types (everything is `reply`, with the remaining TTL of the cached answer); statistics and filters that split cached from resolved answers change meaning; the total-queries counter is fed from MODDONE for all of them; per-query module cost is paid on every query.
- Sources: runtime:17, boundaries:5, intent:8
- Cleanup: no

### R1-21 An RRSIG without or before its covered records becomes its own rrset
- `DP/unbound_shim.py:210-225`
- Wrong: `by_key.get((owner, covered, class))` is `None`, so the RRSIG falls into the ordinary branch: an rrset of type `RRSIG` with `count = 1`. Unbound files it under the covered type with `count = 0`.
- Scenario: a DO query whose answer section carries only RRSIGs for a type, or carries them first.
- Consequence: the module's CNAME walk and reply logger see a different rrset list than inside Unbound: `an_numrrsets` one higher, first rrset type possibly `RRSIG` (what `get_o_type` logs).
- Sources: runtime:18
- Cleanup: no

### R1-22 "One log line per burst" latches reset only when the count reaches zero
- `DP/pfb_dns_proxy.py:553-554`, `:587-588` (docstring `:48-50`, `:505-513`, `:567-571`)
- Wrong: `tcp_overloaded` clears only when `_clients` is empty; `udp_overloaded` only when `udp_inflight == 0`.
- Scenario: a box that always has at least one TCP/DoT connection open or one UDP query in flight (one long-lived DoT client suffices); the cap is hit again hours later.
- Consequence: the second and every later overload is silent; the operator sees one warning ever. `T/test_connection_limits.py:221-242` only covers a full drain between bursts. A threshold below the cap would re-arm it.
- Sources: runtime:19, limits:7, intent:11
- Cleanup: no

### R1-23 The 128-connection cap is global, with no per-source bound and no lifetime bound
- `DP/pfb_dns_proxy.py:523-554`, `:90`
- Wrong: one pool serves plain TCP and DoT; no per-client limit, no total lifetime. The idle timer restarts on every frame, and a zero-length frame is accepted (`readexactly(0)`, dropped by `resolve`, loop continues). Unbound's own limits (`incoming-num-tcp`, per-IP) are no longer in front.
- Scenario: one host opens 128 connections and sends a small query, or two zero bytes, on each every 29 s.
- Consequence: all TCP and DoT service is refused for every other client for as long as the host likes (about 9 bytes per second). Clients that need TCP or DoT get no DNS.
- Sources: runtime:20, limits:3
- Cleanup: no

### R1-24 A connection takes its slot before the handshake and holds it without sending a byte
- `DP/pfb_dns_proxy.py:523-536`, `:91`
- Wrong: a DoT connection holds a slot for 10 s (30 s on port 53) with nothing sent; same global counter as plain TCP. Documented as intended, but the bound is not per party.
- Scenario: one host opens 128 connections to port 853 or 53, sends nothing, and reopens every 10 s (about 13 SYNs per second).
- Consequence: plain TCP and DoT are denied to everyone.
- Sources: limits:4
- Cleanup: no

### R1-25 The UDP in-flight cap (512) is global, with no per-source bound
- `DP/pfb_dns_proxy.py:565-573`, `:89`, `:613-629`
- Wrong: each occupant stays up to `--timeout` (5 s); nothing limits one source; over the cap everyone's queries are dropped silently (one warning).
- Scenario: one host sends about 105 queries per second for names whose authoritative servers never answer; sources may be spoofed.
- Consequence: all UDP DNS for the network is dropped while the flood lasts; each occupant also holds a socket, gets a SERVFAIL built and a log line written (R1-35).
- Sources: limits:5
- Cleanup: no

### R1-26 Module or parse exceptions write a full traceback per query, with no rate limit
- `DP/pfb_dns_proxy.py:377-379`, `:465-468`
- Wrong: `shim.log_err(traceback.format_exc())` has no rate limit, unlike the overload and malformed-report messages.
- Scenario: a query shape that makes the module raise each time (for example a reply `dnswire.parse` rejects), repeated by a client.
- Consequence: the `daemon -o` log file grows by a traceback per query; no rotation found in the Python part.
- Sources: runtime:21
- Cleanup: no

### R1-27 A non-UTF-8 label makes `qname_list` raise: traceback and SERVFAIL per query, untested
- `DP/unbound_shim.py:178-181`; `DP/pfb_dns_proxy.py:377-379`
- Wrong: `query_info.qname_list` raises on a label that is not UTF-8. If the module reads it for such a query, `resolve()` logs a full traceback and answers SERVFAIL, once per query. No test sends such a name through the proxy.
- Scenario: a client sends queries for a name containing byte 0xFF.
- Consequence: a multi-line log entry per hostile packet (log flood, see R1-26) and SERVFAIL where Unbound would have resolved the name. Whether the module reaches `qname_list` on that path was not probed.
- Sources: tests-ui:22
- Cleanup: no

### R1-28 The module boots after the sockets are bound and before anything is served
- `DP/pfb_dns_proxy.py:729-736`, `:754-757`; `bind` docstring `:207-208`
- Wrong: `boot()` is synchronous and precedes `serve_listeners`. The `bind` docstring says UDP datagrams wait in the socket "so none is lost while the module boots"; that holds only while the queue fits the socket buffer (FreeBSD default about 42 KiB) and the TCP backlog (100). Signal handlers are installed only after the boot.
- Scenario: large DNSBL lists; the boot takes many seconds on a busy network, on every start and supervised restart.
- Consequence: queries beyond the buffer are lost; those that fit are answered after boot, long after clients gave up, in one burst that can fill the 512 cap with dead work. A SIGTERM during the boot kills the process with the default action, so `shutdown()` and `deinit()` never run.
- Sources: runtime:22, limits:16
- Cleanup: no

### R1-29 TXT rdata text is split with `shlex`, not DNS presentation format
- `DP/dnswire.py:340-344` (with `P/pfb_unbound.py:7500-7501`)
- Wrong: `shlex.split` treats `'`, `"` and `\` as shell quoting; `\DDD` escapes are not decoded.
- Scenario: `python_control_legacy` on; the TXT reply text includes the queried name or a control message with an apostrophe, quote or backslash (or is over 255 octets).
- Consequence: `shlex` raises `ValueError`, `set_return_msg` returns False, and the client gets SERVFAIL where Unbound would send the TXT answer.
- Sources: runtime:23, boundaries:20
- Cleanup: no

### R1-30 The IPv6 UDP socket keeps the system dual-stack default while the TCP socket is V6ONLY
- `DP/pfb_dns_proxy.py:204-219`
- Wrong: `create_server` forces `IPV6_V6ONLY` on the TCP socket; the UDP socket does not set it.
- Scenario: `--listen ::` with `--listen 0.0.0.0` on a dual-stack-default system (Linux). The PHP side never passes a wildcard; FreeBSD defaults to V6ONLY.
- Consequence: the IPv6 wildcard UDP bind fails with "Address already in use" and the whole `::` listener is skipped with a warning.
- Sources: runtime:24
- Cleanup: no

### R1-31 Upstream replies are not checked against the question asked; TCP does not check the ID either
- `DP/pfb_dns_proxy.py:604-606`, `:401`, `:365-369`; `DP/unbound_shim.py:247-256`
- Wrong: a UDP reply is accepted on its 16-bit ID alone; the TCP path reads "the next frame" and checks nothing. The module is shown the question of Unbound's reply without comparison.
- Scenario: Unbound (or whatever answers on the upstream port) returns a reply for another name on the reused TCP connection, or answers late on a reused ID.
- Consequence: the module evaluates and logs one name while the client, or the CNAME chase, receives records for another; the relayed TCP reply carries a foreign ID. No path found with a well-behaved Unbound (connected socket per query; a timeout closes the TCP connection).
- Sources: runtime:25, limits:26
- Cleanup: no

### R1-32 A plain-TCP client that never reads is not dropped: `close()` leaks the socket outside the cap
- `DP/pfb_dns_proxy.py:546-552`
- Wrong: `writer.close()` on an asyncio selector transport with unsent data only stops reading; the socket stays open until the buffer flushes, with no timeout. The slot is released at once (`_clients.discard`), so the leaked socket is outside the 128 cap.
- Scenario: a client advertises a tiny or zero receive window, pipelines a few hundred queries for blocked names (answered locally), and never reads. `drain()` times out at 30 s, `finally` closes; the peer keeps acknowledging window probes. Repeat on the freed slot.
- Consequence: each cycle leaves one descriptor plus at least 64 KiB of buffered replies; about 128 leaked sockets per 30 s from one host: descriptor and memory exhaustion of the only DNS front end. Mechanism confirmed with a stand-alone asyncio snippet (Python 3.13), not against the proxy. Fix named: `transport.abort()`.
- Sources: limits:1
- Cleanup: no

### R1-33 The "client that stops reading loses its connection" test simulates the stall at the wrong layer
- `T/test_hostile.py:209-239`
- Wrong: the test replaces `StreamWriter.drain` with a sleep; the peer's window is never full, so `close()` finds an empty buffer and closes at once.
- Scenario: run the test: it passes.
- Consequence: the test cannot fail for R1-32 and reports the opposite of what happens with a real stalled peer.
- Sources: limits:2
- Cleanup: no

### R1-34 DoT `close()` waits for the peer's `close_notify` while the slot is already free
- `DP/pfb_dns_proxy.py:549-552`
- Wrong: `writer.close()` starts a TLS shutdown that waits up to 30 s (asyncio default, from memory) after the slot was released.
- Scenario: a DoT client completes the handshake, idles past 30 s, and ignores the server's `close_notify`.
- Consequence: up to about twice the cap in sockets and TLS state; bounded, but the cap does not count every instance that exists at once.
- Sources: limits:20
- Cleanup: no

### R1-35 "no reply from Unbound for NAME TYPE" is logged once per query, into an unrotated log
- `DP/pfb_dns_proxy.py:349-351`, `:361-363`, `:608-610`, comment at `:621`; `P/pfblockerng.inc:4061` (`daemon -o dns_proxy.log`); `src/usr/local/www/pfblockerng/pfblockerng_log.php:78`
- Wrong: no burst limit, unlike the overload warnings; the name is chosen by the client. The comment "the caller says so once" and the test name "is one log line" hold for one query only. No rotation found for `dns_proxy.log`, and the log viewer does not list it.
- Scenario: (a) Unbound restarts or reloads (every DNSBL update): ICMP unreachable returns `None` at once, so every query writes a line at the full query rate; (b) a hostile client sends slow names: about 100 lines per second of up to 1 KiB.
- Consequence: `/var/log/pfblockerng/dns_proxy.log` grows without bound; a full `/var/log` (the disk on a RAM-disk `/var`) breaks other services; the operator cannot read the file from the UI.
- Sources: limits:6, boundaries:9
- Cleanup: no

### R1-36 `udp_inflight` is incremented before `spawn`; a task cancelled before its first step never decrements
- `DP/pfb_dns_proxy.py:572-573`, `:500-503`, `:585-588`
- Wrong: the decrement lives in the coroutine's `finally`; a task cancelled before it starts never enters the coroutine.
- Scenario: a datagram arrives in the loop pass in which `stop()` cancels the tasks.
- Consequence: the counter stays above zero and the coroutine is never awaited (warning at exit). Harmless today because the process ends; a `Frontend` that is stopped and reused would lose capacity.
- Sources: limits:10
- Cleanup: no

### R1-37 `stop()` neither cancels nor awaits TCP/DoT handler tasks before the module is shut down
- `DP/pfb_dns_proxy.py:487-503`, `:759-762`
- Wrong: handler tasks made by `asyncio.start_server` are not in `_tasks`; `shutdown(module)` runs `deinit` and removes the shim while they may still be suspended.
- Scenario: `serve(stop=...)` returns inside a loop that keeps running (tests, any embedding); a TCP handler suspended in `forward` resumes after `shutdown`.
- Consequence: the handler calls `module.operate` after `deinit` with the injected builtins gone: traceback and SERVFAIL, or closed databases touched. Under `asyncio.run(main)` handlers are cancelled only at loop teardown, after deinit, so their `finally` blocks run late.
- Sources: limits:11
- Cleanup: no

### R1-38 The observer socket is replaced and unlinked by path without checking whose it is
- `DP/pfb_dns_proxy.py:437-444`, `:494-499`
- Wrong: an existing socket is replaced without checking it is dead; `stop()` unlinks by path without checking the file is still its own.
- Scenario: two proxies share `--module-dir` with different ports (a manual run next to the service, or a test run on a box).
- Consequence: the second unlinks the first one's live socket; when either stops it deletes the other's. Upstream-block detection goes silent in the survivor with no log line.
- Sources: limits:12
- Cleanup: no

### R1-39 Without `--user` the observer socket is root-owned 0600 and Unbound cannot write to it
- `DP/pfb_dns_proxy.py:448`, `:686`, `:19`; `DP/pfb_upstream_observer.py:92`
- Wrong: the socket is created 0600 by whoever the proxy runs as; `--user` defaults to "keep root". Only the rc line keeps the proxy user and Unbound's user in agreement.
- Scenario: the proxy is started without `--user` (the documented default; the rc script passes it).
- Consequence: Unbound (user `unbound`) gets `EACCES`, swallowed as `OSError`; upstream-block detection is off with no log line on either side.
- Sources: boundaries:14
- Cleanup: no

### R1-40 Everything runs on one event-loop thread, so one slow step stalls every client
- `DP/pfb_dns_proxy.py:321-325`, `:358`, `:365`, `:372`, `:536`; `DP/dnswire.py:264-293`
- Wrong: TLS handshakes, the module's `operate`, callbacks and parsing of upstream replies share one thread; Unbound spread this over worker threads (though the module holds the GIL there too).
- Scenario: a host opens DoT handshakes as fast as slots free up (a private-key operation each); queries whose replies carry thousands of records over TCP (about 5,900 records, each name up to 127 pointer hops); a slow regex or a reload swap inside `operate()`.
- Consequence: while the thread is busy no client of any listener is served; UDP queries queue and overflow; observer datagrams queue (R1-18).
- Sources: limits:15, boundaries:27
- Cleanup: no

### R1-41 Unbound trusts PROXYv2 from any local process and answers plain queries on 5354 (PHP side)
- `P/pfblockerng.inc:12488-12490`
- Wrong: nothing authenticates the proxy; the trust boundary is the loopback address alone. Outside the Python scope.
- Scenario: any local process on the firewall sends a query to 5353 with a forged client address, or to 5354 directly.
- Consequence: Unbound's access control and query log see a client the sender chose; DNSBL filtering is skipped on both ports. The party must already run code on the firewall.
- Sources: limits:17
- Cleanup: no

### R1-42 Query names reach the module and logs with every printable ASCII byte literal
- `DP/dnswire.py:131-140`, used at `DP/pfb_dns_proxy.py:350-354`
- Wrong: `<`, `>`, `"`, `'`, `,`, `;`, `|`, `$` and backquote pass through literally. As remembered, Unbound's `qname_str` replaces everything except letters, digits, `-`, `_` and `*` with `?`, so the module and the pages that display its logs never saw such bytes.
- Scenario: a client queries `<svg/onload=...>.example.com` for a blocked or logged name.
- Consequence: module log lines, SQLite rows and the GUI pages that render them receive markup and separator characters they did not have to handle under Unbound. Depends on consumers not read; the module's CSV writer quotes commas (`P/pfb_unbound.py:3390`).
- Sources: limits:18
- Cleanup: no

### R1-43 Label text escapes only `.` and `\`; Unbound also escapes `;`, `(`, `)`
- `DP/dnswire.py:131-140` (with `DP/unbound_shim.py:168-181`)
- Wrong: sldns (from memory) backslash-escapes `;`, `(` and `)` as well.
- Scenario: a query name containing those bytes.
- Consequence: `qname_str` differs from what the module sees inside Unbound: DNSBL, regex and whitelist matches, decision memo keys and log lines can differ between the two modes. (Same location as R1-42; different claim about Unbound and different consequence.)
- Sources: boundaries:18, intent:7
- Cleanup: no

### R1-44 `type_str` knows 21 types; other types and classes render as `TYPEnnn` / `CLASSn`
- `DP/dnswire.py:35-57`, `:85-86`; `DP/unbound_shim.py:1-5`, `:183-189`, `:219`; `P/pfb_unbound.py:2722-2742`
- Wrong: the shim claims "Behaviour mirrors Unbound". Unbound names every registered type (CAA, NAPTR, TLSA, SSHFP, SPF, HINFO, LOC, URI, CDS, NSEC, AXFR, from memory); `qclass_str` returns `CLASS3` where Unbound says `CH`.
- Scenario: a client asks for CAA, NAPTR or TLSA in proxy mode.
- Consequence: `dns_reply.log`, `dnsbl.log` and warning lines show `TYPE257` where the same module inside Unbound wrote `CAA`; reports and filters keyed on the type name split one type into two spellings across the mode switch.
- Sources: boundaries:7, intent:6
- Cleanup: no

### R1-45 `proxy_endpoints` and `proxyv2.header` run before the handler's `try`
- `DP/pfb_dns_proxy.py:530-532`
- Wrong: if either raises, the writer is never closed and the handler ends with an unhandled exception.
- Scenario: a peer or local address that `ipaddress` rejects (none found for AF_INET or AF_INET6 listeners).
- Consequence: one leaked descriptor and one traceback per such connection.
- Sources: limits:19
- Cleanup: no

### R1-46 The Resolver's private key is written to a temporary file on every start
- `DP/pfsense_dot.py:102-113`
- Wrong: the key lands under the system temporary directory for the duration of `load_cert_chain`.
- Scenario: the process is killed between the write and the cleanup (rc sends KILL after 5 s; the supervisor restarts every 5 s when startup fails).
- Consequence: a copy of the TLS private key stays in `/tmp/pfb-dot-*` (mode 0600 in a root-owned 0700 directory) until someone removes it.
- Sources: limits:22
- Cleanup: no

### R1-47 Shutdown has no bound of its own, and the rc stop sends KILL after 5 s
- `DP/pfb_dns_proxy.py:759-762`; `P/pfb_unbound.py:3948-4030`; `P/pfblockerng.inc:4070-4098`
- Wrong: `frontend.stop()` then the module's `deinit`, which joins up to five worker threads with 5 s each; the rc script sends KILL 5 s after TERM. Inside Unbound the same `deinit` is not on a 5 s kill clock.
- Scenario: stop or restart while a worker thread is busy (DB writer draining, log listener flushing).
- Consequence: the proxy is killed mid-`deinit`: the observer socket is already removed, queued log lines and counter writes are lost, SQLite is closed uncleanly.
- Sources: limits:23, boundaries:11
- Cleanup: no

### R1-48 `--upstream` accepts a host name, resolved per query outside any timeout
- `DP/pfb_dns_proxy.py:179-183`, `:618-620`, `:647-649`
- Wrong: every UDP query then calls `getaddrinfo` in the default thread pool; `--timeout` does not cover it.
- Scenario: an operator starts the proxy with `--upstream localhost:5353`; the firewall's own resolver is this proxy. The generated rc script passes an IP literal.
- Consequence: each query waits on a lookup that may come back to the proxy itself; lookups queue behind a small thread pool.
- Sources: limits:24
- Cleanup: no

### R1-49 The observer serialises and sends a report for every upstream response, blocked or not
- `DP/pfb_upstream_observer.py:79-98`
- Wrong: the work runs inside Unbound's worker, with a path lookup per send; nearly all reports are discarded as not blocked.
- Scenario: a forwarding resolver at a high query rate.
- Consequence: added latency on every forwarded answer in Unbound and a proxy socket that is full most of the time (R1-18). Filtering in the observer would change what the module sees.
- Sources: limits:25
- Cleanup: no

### R1-50 An address that cannot be bound at start is skipped for the life of the process
- `DP/pfb_dns_proxy.py:230-239` with `P/pfblockerng.inc:3977-3980`, `:4131-4144`
- Wrong: nothing retries a skipped address; the PHP side restarts the proxy only when the rc script text changes or the proxy is not running.
- Scenario: at boot the rc script starts the proxy before an interface has its address (DHCP, PPPoE, tentative IPv6, undelegated prefix): `EADDRNOTAVAIL`, a warning, the rest is served. The address appears later; the next apply regenerates an identical rc script and does nothing.
- Consequence: clients on that interface get no DNS until someone restarts the proxy by hand. Unbound is reconfigured by pfSense on interface events.
- Sources: boundaries:1
- Cleanup: no

### R1-51 Listen addresses are baked into the rc script; a new address is not served until the next apply
- `P/pfblockerng.inc:3977-3980` (comment marked `shortcut`), `DP/pfb_dns_proxy.py:230`
- Wrong: documented shortcut with a user-visible consequence the sibling (Unbound) does not have.
- Scenario: the admin adds an IP alias, or the WAN/LAN address changes.
- Consequence: DNS on the new address is refused until the next pfBlockerNG apply or cron run; with Unbound alone pfSense rebinds at once.
- Sources: boundaries:2
- Cleanup: no

### R1-52 `--no-module` is never passed by any production caller
- `DP/pfb_dns_proxy.py:18`, `:25-28`, `:347-352`, `:687`, `:736`, `:745`; `P/pfblockerng.inc:4040`, `:4060-4061`
- Wrong: the option is documented as "pfB-DNS with DNSBL off", but the rc command line is fixed and always boots the module, including while the moved-Resolver snapshot is set with the toggle and DNSBL off (abandoned restore). The PR body does not mention the option.
- Scenario: DNSBL is turned off, the restore is abandoned (config locked), the proxy is restarted to keep serving; it boots `/var/unbound/pfb_unbound.py` with whatever ini and lists remain.
- Consequence: (boundaries) stale lists keep blocking while the UI says DNSBL is off, or, when the files are gone, `boot()` raises (`FileNotFoundError`/`RuntimeError`, not caught by `main`), the process dies and daemon(8) relaunches it every 5 s with LAN DNS down. (intent) Dead feature: about 25 production lines, all of `T/test_no_module.py` (317 lines), `T/test_privilege_drop.py:254-266` and the `no-module` param at `:47`, `T/test_integration_unbound.py:383-445`; remove it or wire it (R1-53).
- Sources: boundaries:3, intent:2
- Cleanup: no

### R1-53 The PR says "Fixes #3515" but does not deliver the issue's amended owner decisions
- PR body vs issue #3515; `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:76,910,2873`; `P/pfblockerng.inc:3552-3562` (outside Python scope)
- Wrong: the issue (2026-10-18) asks for a top-level pfB-DNS tab, a toggle independent of DNSBL, a renamed setting, no checkbox on the DNSBL page, and the mode "pfB-DNS on, DNSBL off". Delivered: a checkbox below Group Policy on the DNSBL page, key `dnsbl/pfb_dns_proxy`, and "disabling DNSBL restores" the Resolver. The issue fixes `unbound/port` = 5353; the PR keeps the port, adds `port: 5354` in custom options, and Unbound holds 5353 and 5354 on `127.0.0.1` and `::1`, not "only `127.0.0.1:5353`".
- Scenario: a user turns DNSBL off with the proxy on.
- Consequence: the issue closes with four of its verification lines unmet; the Python half of that mode (R1-52) ships unused. The body and the issue disagree; one is stale.
- Sources: intent:3
- Cleanup: no

### R1-54 The PR body's gate evidence is for another commit
- PR body "Evidence"
- Wrong: gates are reported as `GATES: PASS` "at `7d2b3b7fa`"; the reviewed head is `8ce115ea`. Smoke and UI results carry RUN_IDs but no commit.
- Scenario: none needed.
- Consequence: the stated evidence does not cover the head; R1-74 suggests the head would not pass the same gate.
- Sources: intent:4
- Cleanup: no

### R1-55 A truncated UDP reply from Unbound is handed to the module's MODDONE pass as a finished answer
- `DP/pfb_dns_proxy.py:365-372` with `P/pfb_unbound.py:3527-3566`, `:7691-7693`
- Wrong: inside Unbound the module never sees a truncated message (truncation happens at encode time, after the module).
- Scenario: a UDP client asks for a name whose answer exceeds its UDP size; Unbound replies TC with an empty answer; the client retries over TCP.
- Consequence: the module logs `an_numrrsets == 0` as `NXDOMAIN`: a false NXDOMAIN line in `dns_reply.log` for a name that resolved; the query is counted twice in the total-queries counter; CNAME validation sees no answer on the first pass.
- Sources: boundaries:4
- Cleanup: no

### R1-56 An error rcode from Unbound reaches MODDONE with a real `return_msg`, then `reply_servfail` fires too
- `DP/pfb_dns_proxy.py:368-372`, `:406-413` with `P/pfb_unbound.py:3497-3523`, `:7691-7697`
- Wrong: inside Unbound a SERVFAIL reaches MODDONE with `return_msg` NULL, so the module logs it against the resolver (127.0.0.1) and does not count it; the servfail callback then logs and counts it once.
- Scenario: any query Unbound answers SERVFAIL.
- Consequence: the query is counted twice in the total-queries counter (`pfb_db_enqueue(("resolver",))` in MODDONE with the client address and again in the callback); two log lines carry the client where Unbound gave one client line and one resolver line.
- Sources: boundaries:6
- Cleanup: no

### R1-57 The proxy answers SERVFAIL after 5 s where Unbound would keep resolving
- `DP/pfb_dns_proxy.py:302`, `:613-629`, `:678`
- Wrong: Unbound alone would answer a slow name late; each client retry is a new upstream socket and a new module pass.
- Scenario: slow authoritative servers, cold cache after restart, slow forwarding upstream.
- Consequence: names that resolved slowly before now fail with SERVFAIL plus a warning line per query; a `servfail` line is logged for a query Unbound later completes.
- Sources: boundaries:8
- Cleanup: no

### R1-58 Each client TCP/DoT connection holds an upstream TCP connection; Unbound's `incoming-num-tcp` caps them
- `DP/pfb_dns_proxy.py:90`, `:632-664`
- Wrong: up to 128 client connections each hold one upstream TCP connection for as long as the client stays connected; pfSense's `incoming-num-tcp` default is 10 (from memory).
- Scenario: more than about ten clients keep DoT or TCP connections open (Android Private DNS does).
- Consequence: connection 11's upstream connect is accepted by the kernel but never served: 5 s wait, SERVFAIL, repeated. Before the change an idle client did not cost a second connection.
- Sources: boundaries:10
- Cleanup: no

### R1-59 `ensure_stderr_sink` runs after the privilege drop and tests write access on the log directory
- `DP/pfb_dns_proxy.py:104-108` with `P/pfb_unbound.py:1599-1609`; `P/pfblockerng.inc:12545`
- Wrong: if `/var/log/pfblockerng` is root-owned 0755 (only the log files are chowned to `unbound`), `os.access(LOG_DIR, W_OK)` is false, a stream handler is installed on the root logger, and the module's `logging.basicConfig(filename=py_error.log)` becomes a no-op.
- Scenario: a normal start with `--user unbound`.
- Consequence: module errors go to `dns_proxy.log` and never reach `py_error.log`, the file the UI log viewer shows.
- Sources: boundaries:12
- Cleanup: no

### R1-60 The DoT TLS context sets no ALPN
- `DP/pfsense_dot.py:99-113`
- Wrong: Unbound's DoT listener, which this replaces, selects `dot` (from memory, recent versions).
- Scenario: a DoT client that requires the server to select ALPN `dot`.
- Consequence: that client's handshake fails after the switch to the proxy.
- Sources: boundaries:16
- Cleanup: no

### R1-61 DoT relies on `StreamWriter.start_tls()` with the ClientHello still unread
- `DP/pfb_dns_proxy.py:534-536`
- Wrong: this holds only because asyncio schedules the handler before the first read; the documented contract does not promise it, and 3.11 point releases carried server-side `start_tls` fixes (from memory).
- Scenario: a different 3.11 patch level, a uvloop-like loop, or a kernel accept filter delivering data with the accept.
- Consequence: DoT handshakes hang or fail while tests on the CI interpreter pass.
- Sources: boundaries:17
- Cleanup: no

### R1-62 Self-built answers emit OPT version 0, size 1232, and drop all client EDNS options
- `DP/pfb_dns_proxy.py:245-247`, `:256-260`
- Wrong: whatever EDNS version the client sent, the proxy answers version 0 and drops options (cookies). Unbound answers BADVERS for version != 0 and echoes a server cookie.
- Scenario: an EDNS version 1 probe to a blocked name; a client that requires its cookie echoed.
- Consequence: protocol non-conformance on module-built answers only (blocks, SafeSearch, FORMERR/SERVFAIL).
- Sources: boundaries:19
- Cleanup: no

### R1-63 `/var/unbound` is put first on `sys.path` for the whole proxy process
- `DP/unbound_shim.py:448-449`
- Wrong: any later lazy stdlib import in the proxy resolves there first; the directory is writable by `unbound`.
- Scenario: a file such as `/var/unbound/secrets.py` or an `encodings` helper exists.
- Consequence: the proxy imports it. Same exposure as pythonmod inside Unbound, but new for the socket-owning front end.
- Sources: boundaries:22
- Cleanup: no

### R1-64 `pfb_upstream_observer.py` lacks `from __future__ import annotations` and type hints
- `DP/pfb_upstream_observer.py:24`, `:43`, `:47`, `:60`, `:66`, `:70`, `:80`
- Wrong: rule `.agents/context/lang-python.md:5-6` ("`from __future__ import annotations`. Type-hint new functions"); five new functions without hints. Without the import, `_sock: socket.socket | None = None` (`:43`) is evaluated at import.
- Scenario: Unbound's embedded Python older than 3.10 (not reachable on the supported 3.11).
- Consequence: rule breach; on an older Python the observer fails to import and Unbound does not start.
- Sources: boundaries:25, intent:12
- Cleanup: no

### R1-65 The shim injects `PKT_TC`, `PKT_CD`, `PKT_AD`, which the stub does not declare
- `DP/unbound_shim.py:45-49`, `:382-388`; `stubs/python/unboundmodule.py:49-52`, `:102-105`
- Wrong: rule `.agents/context/lang-python.md` (last bullet): injected symbols are "declared once in `stubs/python/unboundmodule.py`"; the stub has only `PKT_QR/AA/RD/RA`.
- Scenario: none needed.
- Consequence: rule breach; whether the rule covers a second implementation of the API is the author's call.
- Sources: intent:13
- Cleanup: no

### R1-66 The same pure derivation is repeated
- `DP/dnswire.py:374-378`; `DP/pfsense_dot.py:85-86`; `DP/pfb_dns_proxy.py:181-183`
- Wrong: `rtype.upper()` three times; `int(port)` twice in two places. Rule `.agents/policy/coding.md` "Normalize once: bind derived values, never re-derive".
- Scenario: none needed.
- Consequence: rule breach, no wrong behaviour claimed.
- Sources: intent:14
- Cleanup: yes

### R1-67 Callback kinds are free strings
- `DP/unbound_shim.py:74-75`, `:95-107`, `:346`
- Wrong: `"reply"`, `"reply_servfail"` and so on; rule `.agents/policy/coding.md` ADR-28 item 1 asks for `enum.Enum` / `typing.Literal` over strings.
- Scenario: none needed.
- Consequence: rule breach.
- Sources: intent:15
- Cleanup: no

### R1-68 Production code carries parameters and options only tests use
- `DP/pfb_dns_proxy.py:303-304`, `:710-711`, `:673-685`, `:219`; `P/pfblockerng.inc:4040`, `:4060`
- Wrong: `Frontend(max_udp_inflight=, max_tcp_clients=)`; `serve(stop=, on_ready=)`; CLI `--timeout`, `--upstream`, `--module-dir`, `--pfsense-config`, which the rc script never sets or always sets to the default; the port-0 path `tcp.getsockname()[1]`.
- Scenario: none needed.
- Consequence: about 20 lines; shrink to constants, or declare them test seams.
- Sources: intent:27
- Cleanup: yes

### R1-69 Shim surface that nothing reads in production
- `DP/unbound_shim.py:44-49`, `:66-70`, `:72`, `:128-131`, `:161-165`, `:174-176`, `:187-189`, `:266-268`, `:291-294`, `:319-323`, `:327-329`, `:424-481`; `DP/dnswire.py:31`
- Wrong: `PKT_AA/TC/CD/AD`, `sec_status_bogus/secure`, `ReplyAddr.port` with `module_qstate(client_port)` (always passed `0` at `DP/pfb_dns_proxy.py:354` although the port is known), `query_flags`, `module_env.cfg/worker`, `query_info.qname` and `qclass_str`, `reply_info.rrset_count` and `authoritative`, `RRSetData.rr_ttl` and `rrsig_count`, `DNSMessage.default_ttl/question`, `_MODULE_COUNT = 16`, `dnswire.TYPE_SRV`; `uninstall()` with `_Saved` restores state for a process that then exits (it exists for in-process tests). A grep of `pfb_unbound.py` found no reader.
- Scenario: none needed.
- Consequence: about 40 removable lines.
- Sources: intent:28
- Cleanup: yes

### R1-70 `_unmapped` and the family-mismatch branch handle a scenario that cannot occur where the code runs
- `DP/pfb_dns_proxy.py:163-176`; `T/test_frontend_e2e.py:336-349`
- Wrong: they handle IPv4-mapped clients on a dual-stack wildcard; the rc script passes concrete addresses and `create_server` sets `IPV6_V6ONLY` on IPv6 TCP sockets.
- Scenario: none in production.
- Consequence: about 8 lines and 5 test params. Noted, not probed: the UDP socket is not V6ONLY, so on Linux `--listen ::` behaves differently for UDP and TCP (R1-30).
- Sources: intent:29
- Cleanup: yes

### R1-71 Duplicated test helpers
- `T/test_hostile.py:41,138`; `T/test_no_module.py:58,62,237`; `T/test_connection_limits.py:83`; `T/test_dnswire.py:15`; `T/dot_helpers.py:23`; `T/test_integration_unbound.py:149,174-180`; `T/test_listen_errors.py:55`; `T/test_privilege_drop.py:74,214-243`; `T/test_dot.py:230,310-340`; `T/test_frontend_e2e.py:479`; `T/test_upstream_observer.py:381`; `T/test_unbound_clause_shape.py:82-88`
- Wrong: `_Collector` twice; `_framed` twice; `_hdr` twice; `free_port` and `_free_port`; `boot_without_log_files` six times; serve-until-ready five times; the child-process loop of `running_proxy` re-typed twice; Docker setup twice; `_answers` four times; `VIP4` five times.
- Scenario: none needed.
- Consequence: about 200 lines to merge into `frontend_helpers.py` / `conftest.py`.
- Sources: intent:30
- Cleanup: yes

### R1-72 Prototype names and references survive the move
- `T/frontend_constants.py:13`; `T/frontend_helpers.py`; `T/test_frontend_e2e.py`; `T/test_integration_unbound.py:43,188`; `DP/pfb_dns_proxy.py:1,297,671`; `T/conftest.py:3`
- Wrong: `PROTO_DIR`, class `Frontend`, `frontend_*` files, image `pfb-dns-frontend-unbound`, container `pfb-frontend-unbound-...`; the docstring and argparse description cite prototype issue #3512, not #3515; conftest says "Run: python3 -m pytest" where the project says `uv run pytest`.
- Scenario: none needed.
- Consequence: rename; `coding.md` "Naming: follow the established pattern".
- Sources: intent:31
- Cleanup: yes

### R1-73 `refuse()` and its fallback in the DoT test are dead
- `T/test_dot.py:199-204`
- Wrong: `refuse()` and `password if password is not None else refuse` are never used: production always passes a password callback.
- Scenario: none needed.
- Consequence: 4 removable lines.
- Sources: intent:32
- Cleanup: yes

## Tests and CI

### R1-74 Two root-only test cases are missing from the skip allowlist
- `tests/skip-allowlist.txt:80-81`; `T/test_privilege_drop.py:34`, `:254-266`; `.github/workflows/test.yml:158-168`
- Wrong: the allowlist lists the two params of the with-module root-only test but not `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody]` and `[root]`.
- Scenario: CI runs `uv run pytest` as the unprivileged runner user, then `scripts/check_skip_allowlist.py` on the JUnit report; all four cases skip.
- Consequence: the skip gate exits 1 on every unprivileged CI run. Reproduced by tests-ui: with `os.geteuid` forced to 1000 the file gives 10 passed, 4 skipped, and the checker prints "2 skip(s) not on tests/skip-allowlist.txt".
- Sources: intent:1, tests-ui:1
- Cleanup: no

### R1-75 The hang guard raises `TimeoutError` once, which the code under test can swallow
- `T/hang_guard.py:19-28`
- Wrong: the alarm handler raises `TimeoutError` (an `OSError`) from a one-shot timer. The code under test and the helpers catch `OSError`/`TimeoutError` in several places (`DP/pfb_dns_proxy.py:541`, `:547`, `:626`, `:655`; `_until_closed`, `_slot_freed`). Also: `PFB_TEST_TIMEOUT` is passed to `float()` unchecked.
- Scenario: a test hangs with the main thread inside one of those `try` blocks when the alarm fires.
- Consequence: the alarm is swallowed or reported as another failure, no second alarm follows, and the run stalls: the guard fails at the one thing it is for. Fix named: an exception class derived from `BaseException` and a repeating timer.
- Sources: limits:21, tests-ui:20
- Cleanup: no

### R1-76 The integration Unbound image is unpinned and does not match the appliance's Unbound
- `T/test_integration_unbound.py:43-49`, `:177-180`, `:504`; `T/test_unbound_clause_shape.py:25`
- Wrong: the image is `debian:trixie-slim` plus an unpinned `apt-get install unbound`, built at test time under a fixed tag that is never rebuilt once present. The comment says signatures were "observed inside the same Unbound 1.26.1"; the other file says "pfSense (2.8)"; trixie does not ship 1.26.1 (1.22.x, from memory) and the PR body names 1.24.2. It is the only evidence that Unbound accepts the proxy's PROXYv2 header, on Linux, not FreeBSD.
- Scenario: a Debian point release changes Unbound; a mirror or Docker Hub hiccup during the gating job; an old cached image on one machine beside a fresh build on another.
- Consequence: about 70 tests fail for reasons outside the repository, the same commit can pass on one machine and fail on another, or the suite passes while the appliance's Unbound differs (UDP PROXYv2 support, `proxy-protocol-port` semantics). `testing.md`: a package must not "move a verdict with no diff".
- Sources: boundaries:23, intent:22, tests-ui:15
- Cleanup: no

### R1-77 The default `uv run pytest` hard-fails without a Docker daemon
- `T/test_integration_unbound.py:140-146`, `:173-180`; `T/test_unbound_clause_shape.py:82-88`
- Wrong: "this must fail, not skip"; about 60 parametrized tests are affected. `testing.md`: "Tools run directly on the host: no container (issue #2513)". Whether tests may need a container is not written down.
- Scenario: a dev seat or managed cloud session without Docker; a runner without `--network host`.
- Consequence: the repo-wide suite is red for an environment reason.
- Sources: intent:21
- Cleanup: no

### R1-78 The Docker image build runs inside a test body, under the 60 s per-test alarm
- `T/test_unbound_clause_shape.py:80-88`; `T/hang_guard.py:1-31`
- Wrong: `hang_guard.py` says the alarm does not cover the build because the build sits in a module-scoped fixture; that holds for `test_integration_unbound.py` only.
- Scenario: a machine without the image (every GitHub-hosted runner) reaches a clause-shape test before another worker finished building: `docker build` (pull plus `apt-get install unbound python3-unbound`) starts in the test.
- Consequence: a build over 60 s fails the test with "test exceeded 60 s: hung?" although nothing is wrong; with `-n auto` several workers build the same tag at once.
- Sources: tests-ui:14
- Cleanup: no

### R1-79 Tests rely on Linux-only loopback aliases
- `T/frontend_constants.py:49-50`; `T/test_listen_errors.py:40`; all socket tests
- Wrong: tests bind and source from `127.0.0.2`-`127.0.0.9`, which exist only on Linux.
- Scenario: running the suite on FreeBSD (the runtime platform) or macOS.
- Consequence: the tests cannot pass there, so the proxy's behaviour on its real platform is never exercised by its own suite.
- Sources: boundaries:24, tests-ui:23d
- Cleanup: no

### R1-80 Wall-clock assertions in the hostile-input tests
- `T/test_hostile.py:38`, `:89-93`, `:109-113`, `:146-176`
- Wrong: `SLOW = 0.05`, `assert time.perf_counter() - started < SLOW`, test name "...rejected_in_milliseconds"; the flood test needs ten datagrams read before a 0.3 s timeout frees the first slot. Rule `.agents/policy/testing.md`: "duration never an assertion... never elapsed-wall-clock floors or ceilings".
- Scenario: a loaded CI runner under `-n auto` with Docker builds running; a 50 ms deschedule or GC pause.
- Consequence: flaky failures that look like a performance regression. The guarded bombs cost seconds, so a one-second bound would guard the same thing.
- Sources: intent:16, tests-ui:17
- Cleanup: no

### R1-81 Fixed sleeps used as coordination, and absence asserted after a fixed wait
- `T/test_hostile.py:165-167`, `:292`
- Wrong: polling with `asyncio.sleep(0.01)`, then `asyncio.sleep(0.3)  # the dropped six must not trickle in late` before asserting absence; `asyncio.sleep(0.1)  # let the upstream's close arrive`. Rule: "Assert absence only after a completion/drain barrier".
- Scenario: CI under `-n auto` on a loaded runner.
- Consequence: the test passes or fails with machine speed.
- Sources: intent:17
- Cleanup: no

### R1-82 Concurrency coordinated by a fixed delay (`AUTHORITATIVE_DELAY`)
- `T/frontend_helpers.py:131-160`; `T/test_integration_unbound.py:218-227`, `:453-481`
- Wrong: `AUTHORITATIVE_DELAY = 0.3  # long enough that two queries sent together are both in flight`. Rule `.agents/context/lang-python.md`: "No fixed-time waits to coordinate concurrency (issue #456)".
- Scenario: a slow runner: the second query arrives after the first reply left.
- Consequence: the test passes without the two queries overlapping, so the #3508 scenario it names is not exercised.
- Sources: intent:18
- Cleanup: no

### R1-83 Timeout behaviour tested with short real timeouts
- `T/test_hostile.py:155,210,363`; `T/test_frontend_e2e.py:459`; `T/test_connection_limits.py:253,319,363`
- Wrong: real timeouts of 0.05, 0.2, 0.3 and 0.5 s instead of a controlled clock or event. Rule: "Test timeout semantics with controlled clocks/events".
- Scenario: a loaded runner.
- Consequence: a 50 ms upstream timeout can expire before a healthy reply in tests that expect a reply; the reverse tests only prove "eventually".
- Sources: intent:19
- Cleanup: no

### R1-84 Watchdog expiry is not reported as `STUCK/ENVIRONMENT`; three waits have no watchdog
- `T/hang_guard.py:19-23`; `T/frontend_helpers.py:26` and every `asyncio.wait_for(..., WATCHDOG)`; `T/test_connection_limits.py:204,238,262`
- Wrong: expiry is a bare `TimeoutError` or "test exceeded 60 s: hung?"; three `await frontend.finished.get()` have no watchdog of their own. Only `LogFeed.wait_for` and three `pytest.fail("STUCK...")` follow the rule (`testing.md`: the outer watchdog "must interrupt and reap owned work... and report `STUCK/ENVIRONMENT` distinctly").
- Scenario: none needed.
- Consequence: rule breach.
- Sources: intent:20
- Cleanup: no

### R1-85 The "holds only loopback 5353 and 5354" test filters to loopback rows first
- `T/test_unbound_clause_shape.py:61-76`, `:128-135`
- Wrong: `_sockets` keeps only rows whose address is `127.0.0.1` or `::1`, so "only" is not checked.
- Scenario: a clause change that makes Unbound also bind `0.0.0.0:53` or `[::]:53`.
- Consequence: the test still passes; the proxy then fails to bind 53 on the box.
- Sources: intent:23
- Cleanup: no

### R1-86 Tests with no assertion, or that compare a constant with the same literal
- `T/test_unbound_shim.py:151-152,180-181`; `T/test_connection_limits.py:245-247,356-357`; `T/test_privilege_drop.py:39-41`; `T/test_no_module.py:226-228`; `T/test_dot.py:293-297`; `T/test_frontend_e2e.py:392-396`; `T/test_proxyv2.py:17-18`
- Wrong: "...is_a_no_op" tests with no assertion; constants and argparse defaults compared with the same literal. Rule `testing.md` principle 3: "NEVER coverage theater".
- Scenario: none needed.
- Consequence: the 10 s handshake and 30 s idle limits are proven only by these literal pins.
- Sources: intent:24
- Cleanup: no

### R1-87 `test_dnswire.py` says packets are hand-built, but `_response()` uses the codec under test
- `T/test_dnswire.py:1` vs `:23-38`, `:56-72`, `:161-164`
- Wrong: docstring: "Packets are hand-built so the codec is not graded against itself." `_response()` is built with `dnswire.rr_from_text` and `dnswire.encode`, and feeds the round-trip test and the 100+ truncation cases.
- Scenario: a symmetric encode/parse defect.
- Consequence: it passes those tests.
- Sources: intent:25
- Cleanup: no

### R1-88 No test puts TCP and DoT clients on one `Frontend` to prove the shared cap
- `T/test_connection_limits.py:5-6`
- Wrong: the docstring says the TCP and DoT listeners "share one cap"; each scenario runs against one listener kind.
- Scenario: a change giving each listener its own cap.
- Consequence: no test fails; the documented "128 TCP and DoT connections at once" becomes 256.
- Sources: intent:26
- Cleanup: no

### R1-89 The integration config runs `python iterator`, not pfSense's `python validator iterator`
- `T/test_integration_unbound.py:71-78`; `tests/php/DnsProxyRuntimePredicateTest.php:360`
- Wrong: `_conf` claims the observer runs "as pfSense runs Unbound in proxy mode", but uses `module-config: "python iterator"`.
- Scenario: none needed.
- Consequence: the observer is never exercised behind the validator, where the callback could fire per validator sub-query.
- Sources: intent:34
- Cleanup: no

### R1-90 No test can tell the user id from the group id in the privilege drop
- `DP/pfb_dns_proxy.py:152-155`; `T/test_privilege_drop.py:47-114`, `:206-251`
- Wrong: the order test drops to `root` (0:0) with recorders; the real-drop tests are skipped unless root and use `nobody` (65534:65534).
- Scenario: mutation `os.setgid(account.pw_uid)` / `os.setuid(account.pw_gid)`: survived, as root, including the real-drop tests.
- Consequence: a proxy that sets the wrong group or user (pfSense's `unbound` has distinct uid and gid) ships unnoticed; in unprivileged CI the real drop never runs at all.
- Sources: tests-ui:2
- Cleanup: no

### R1-91 Releasing a UDP in-flight slot and re-arming the UDP overload flag are untested
- `DP/pfb_dns_proxy.py:585-588`; `T/test_hostile.py:146-176`; `T/test_no_module.py:200-220`
- Wrong: both UDP cap tests stop while the cap is still reached; none sends a query after the in-flight ones finished. The TCP side has the counterpart test.
- Scenario: mutations: delete `self.frontend.udp_inflight -= 1`; never reset `udp_overloaded`. Both survived.
- Consequence: a proxy that answers 512 UDP queries and then drops every later one for the life of the process would ship; likewise a later flood never logged again.
- Sources: tests-ui:3
- Cleanup: no

### R1-92 No test binds or serves an IPv6 address
- `DP/pfb_dns_proxy.py:210-219`, `:530`, `:578`; all socket tests
- Wrong: every listener in the suite is `127.0.0.1` or `127.0.0.2`; IPv6 appears only in the pure-function test of `proxy_endpoints` and in `proxyv2` byte vectors. Also unpinned: the 4-tuple socket names (`[:2]` slices), the dual-stack behaviour of the UDP socket, link-local listen addresses with a scope id.
- Scenario: mutation `family = socket.AF_INET` for every host: survived.
- Consequence: a proxy that cannot bind `::1` or a LAN IPv6 address ships unnoticed; IPv6 clients lose DNS. The module docstring's own example uses `--listen ::1`.
- Sources: tests-ui:4
- Cleanup: no

### R1-93 The idle timeout on reading a query body is untested
- `DP/pfb_dns_proxy.py:540`; `T/test_connection_limits.py:250-271`
- Wrong: the idle test covers a client that sends nothing (the 2-byte length timeout only); no test sends a partial frame.
- Scenario: mutation `wire = await reader.readexactly(size)` without `wait_for`: survived. A client sends a length prefix and stalls.
- Consequence: each such connection would hold a slot forever; 128 shut out every TCP and DoT client.
- Sources: tests-ui:5
- Cleanup: no

### R1-94 No test has a silent or unreachable TCP upstream, or an ICMP error on UDP
- `DP/pfb_dns_proxy.py:647-654`, `:608-610`; `T/frontend_helpers.py:179-195`
- Wrong: `FakeProxyUpstream(silent=True)` silences UDP only; the "Unbound not answering" tests use a `forward` stub or the UDP path.
- Scenario: mutations: remove both `wait_for` wrappers on the upstream TCP reads; remove the `wait_for` on `open_connection`; make `_ReplyCatcher.error_received` a no-op. All three survived.
- Consequence: a TCP/DoT client whose query Unbound never answers would wait forever holding its slot; a UDP query to a down Unbound would wait the full timeout instead of failing at once.
- Sources: tests-ui:6
- Cleanup: no

### R1-95 The default listen address is untested
- `DP/pfb_dns_proxy.py:725`; `T/test_frontend_e2e.py:392-396`
- Wrong: the CLI defaults test asserts `args.listen is None`; the fallback to `127.0.0.1` lives in `serve()`, and every test reaching `serve()` passes `--listen`.
- Scenario: mutation `listen = args.listen or ["0.0.0.0"]`: survived.
- Consequence: a proxy that listens on every interface when started without `--listen` (a resolver open to WAN) ships unnoticed.
- Sources: tests-ui:7
- Cleanup: no

### R1-96 "The observer's send does not block" is untested
- `DP/pfb_upstream_observer.py:51`; `T/test_upstream_observer.py:122-131`
- Wrong: the "proxy is not listening" test covers a missing socket and a stale socket file, which fail at once in blocking mode too.
- Scenario: mutation: remove `_sock.setblocking(False)`: survived. The proxy is alive but slow, so its datagram queue fills.
- Consequence: inside Unbound the callback would block in `sendto` for every upstream response; resolution stalls for all clients.
- Sources: tests-ui:8
- Cleanup: no

### R1-97 The EDNS echo in proxy-built error replies is untested
- `DP/pfb_dns_proxy.py:245-253`; `T/test_frontend_e2e.py:208-233`
- Wrong: only the block answer is checked for an OPT record; SERVFAIL tests assert id, rcode and question only.
- Scenario: mutation `_error` without `additional=_edns_for(query)`: survived.
- Consequence: SERVFAIL and FORMERR to an EDNS client would lose the OPT record, against the docstring's "EDNS echoed"; clients may retry without EDNS or treat the server as broken.
- Sources: tests-ui:9
- Cleanup: no

### R1-98 Header flag and field decisions are untested
- `DP/pfb_dns_proxy.py:252`, `:258`, `:398`; `DP/unbound_shim.py:256`
- Wrong: no test for copying CD into error replies, carrying the module's AA bit into `_answer`, clearing CD in `DnsMsg.from_message`, or the query class of the SafeSearch chase (header bits are asserted only for QR, RD, RA).
- Scenario: four mutations (drop CD from `_error`; drop `msg.rep.flags & AA`; keep CD in `from_message`; force class IN in the chase): all survived.
- Consequence: a reply with the wrong AA or CD bit, or a module that sees CD where pythonmod would have cleared it, ships unnoticed.
- Sources: tests-ui:10
- Cleanup: no

### R1-99 Calling the module's `deinit()` at shutdown, and other teardown steps, are untested
- `DP/pfb_dns_proxy.py:130-135`; `T/test_frontend_e2e.py:470-504`
- Wrong: the serve test checks `sys.modules` only; the `booted` fixture calls `shutdown()` without asserting.
- Scenario: mutation: replace `module.deinit(shim.MODULE_ID)` with `pass`: survived. Also survived: `Frontend.stop()` not cancelling tasks; `serve()` not closing the bound sockets when the drop or boot fails; the TCP handler not closing its upstream connection.
- Consequence: a proxy that stops without `deinit()` leaves worker and watcher threads running and queues and databases unflushed; queued log rows or counters can be lost.
- Sources: tests-ui:11
- Cleanup: no

### R1-100 A failing boot is untested and ends in a traceback
- `DP/pfb_dns_proxy.py:114-127`, `:765-771`; `DP/unbound_shim.py:437-460`
- Wrong: no test covers `init_standard()` returning False or a `--module-dir` without `pfb_unbound.py`; the cleanup branch in `boot()` is unpinned (mutation survived). `main()` catches only `DropError` and `ListenError`.
- Scenario: the operator starts the proxy with a wrong or half-installed module dir.
- Consequence: a Python traceback (or nothing on the terminal, after `init_standard()` replaced `sys.stderr`) instead of a one-line reason; the supervisor relaunches every 5 s. A regression in the cleanup (builtins and `sys.stderr` left replaced) would pass.
- Sources: tests-ui:12
- Cleanup: no

### R1-101 The default limits are untested
- `DP/pfb_dns_proxy.py:89-90`, `:213`, `:678`
- Wrong: nothing pins 512 UDP queries in flight, 128 TCP clients, the 5 s upstream timeout or the listen backlog.
- Scenario: mutations `MAX_UDP_INFLIGHT = 2`; `MAX_TCP_CLIENTS = 2`; `--timeout` default 500; `backlog=1`: all survived.
- Consequence: a proxy that drops normal load, or waits minutes for Unbound, ships unnoticed.
- Sources: tests-ui:13
- Cleanup: no

### R1-102 Test ports are picked by bind-then-release, and `busy_port` reserves the wrong address
- `T/dot_helpers.py:23-26`; `T/test_integration_unbound.py:149-152`; `T/test_listen_errors.py:38-41`
- Wrong: ports are released and used later under `-n auto`; `busy_port` reserves a port on `127.0.0.2` only while the test needs the same number free on `127.0.0.1` for TCP and UDP.
- Scenario: another worker takes the port between `free_port()` and the bind, or already holds `127.0.0.1:<busy_port>`.
- Consequence: rare false failures ("no address could be bound", a DoT listener silently skipped, Unbound failing to start). In `test_privilege_drop.py` and `test_no_module.py` the "dead upstream" port can be taken by another worker's fake Unbound, which answers NXDOMAIN where SERVFAIL is expected.
- Sources: tests-ui:16
- Cleanup: no

### R1-103 "Logged against the client, not the proxy" contains a negative assertion that cannot fail
- `T/test_frontend_e2e.py:169-173`
- Wrong: `"127.0.0.1" not in row` tests list membership on a CSV row in a test that calls `resolve()` directly with client `192.0.2.10`; no socket exists, so the proxy's address cannot appear.
- Scenario: any regression that logs the proxy's address instead of the client's.
- Consequence: the test passes whatever the proxy does with real peer addresses; the property is covered only by the Docker tests.
- Sources: tests-ui:18
- Cleanup: no

### R1-104 A root-only test runs the proxy as root from a world-writable module directory
- `T/test_privilege_drop.py:180-193`, `:206-213`
- Wrong: the test creates a 0777 directory without the sticky bit under the system temp directory, copies `pfb_unbound.py` into it and starts the proxy as root with it as `--module-dir`; for the `root` parameter the module is imported and run as root.
- Scenario: a local unprivileged user on a shared build host replaces `pfb_unbound.py` between the copy and the import.
- Consequence: code execution as root on the machine that runs the tests as root. Fix named: `chown` to the drop account with mode 0700.
- Sources: tests-ui:19
- Cleanup: no

### R1-105 Test containers are removed only in `finally`
- `T/test_integration_unbound.py:189-203`; `T/test_unbound_clause_shape.py:93-105`
- Wrong: containers started with `docker run -d` have no other cleanup.
- Scenario: a killed worker or a cancelled CI job.
- Consequence: a host-network Unbound is left running.
- Sources: tests-ui:23a
- Cleanup: no

### R1-106 `FakeAuthoritative._serve` has no error handling
- `T/frontend_helpers.py:146-161`
- Wrong: it parses every datagram in a thread with no error handling.
- Scenario: one unparseable datagram.
- Consequence: the thread dies and every later test fails at a watchdog with "no reply".
- Sources: tests-ui:23b
- Cleanup: no

### R1-107 Unix socket paths under pytest's temp directory can exceed the AF_UNIX limit
- `T/test_integration_unbound.py:170`; `T/test_upstream_observer.py:328,344,362`
- Wrong: socket paths are built under pytest's temp directory.
- Scenario: a deep base temp path.
- Consequence: "AF_UNIX path too long".
- Sources: tests-ui:23c
- Cleanup: no

### R1-108 Tests replace `pfb_log` only after `init_standard()` ran; real-process tests never do
- `T/conftest.py:44-46` and the `boot_without_log_files` helpers
- Wrong: the replacement comes after boot; real-process tests do not replace it at all.
- Scenario: a host where `/var/log/pfblockerng` exists.
- Consequence: the tests write `py_error.log` there.
- Sources: tests-ui:23e
- Cleanup: no

### R1-109 A polling loop in the flood test has no bound of its own
- `T/test_hostile.py:165-166`
- Wrong: `while len(collector.replies) < 4` has no bound.
- Scenario: fewer than four replies arrive.
- Consequence: the failure shows as the 60 s alarm, without the cause.
- Sources: tests-ui:23f
- Cleanup: no

### R1-110 SIGINT handling is untested
- `DP/pfb_dns_proxy.py:756`
- Wrong: only SIGTERM is tested; a mutation of the SIGINT handler survived.
- Scenario: the mutation above.
- Consequence: none named.
- Sources: tests-ui:23g
- Cleanup: no

### R1-111 The observer's `deinit()` and its `reply_list is None` branch are untested
- `DP/pfb_upstream_observer.py:60-63`, `:85`
- Wrong: neither is tested; a mutation of the `reply_list is None` branch survived.
- Scenario: the mutation above.
- Consequence: none named.
- Sources: tests-ui:23h
- Cleanup: no

### R1-112 An unparseable SafeSearch chase reply and the `_MAX_HOPS` boundary are untested
- `DP/pfb_dns_proxy.py:401`; `DP/dnswire.py` (`_MAX_HOPS`)
- Wrong: an unparseable chase reply (documented as SERVFAIL) has no test; `_MAX_HOPS` is tested at 100 and 200 only, not at the boundary 127.
- Scenario: none run.
- Consequence: none named.
- Sources: tests-ui:23i
- Cleanup: no

## Notes outside the candidate lists

The reports' "outside my area" sections are not candidates and are in no `Sources` line. Those that repeat an
entry: reload thread stalling the event loop (runtime; R1-40); self-built replies not truncated (limits; R1-4);
truncated chase reply used as complete (limits; R1-2, R1-3); 5 s SERVFAIL (limits; R1-57); local trust of ports
5353/5354 (boundaries; R1-41); UDP flood arithmetic (boundaries; R1-25); IPv6 UDP socket not V6ONLY (intent;
R1-30); `start_tls` on the shipped 3.11 (intent; R1-61); upstream `drain()` without timeout (tests-ui; R1-6);
chase reply used whatever its id or rcode (tests-ui; R1-2, R1-31).

Notes with no matching entry:
- limits: link-local clients lose their scope id in the PROXY header (`DP/pfb_dns_proxy.py:163-176`).
- intent: 512 in-flight UDP queries each hold a socket, plus 128 × 2 TCP: may exceed a 1024 descriptor limit.
- runtime (walk, not filed): an OPT with a version other than 0 is answered as version 0 (covered by R1-62); a
  missing CA or `caref` loop ends the served chain silently (documented in the docstring).

## Counts

| Area | Raw candidates read |
|---|---|
| runtime | 25 |
| limits | 26 |
| boundaries | 27 |
| intent | 35 |
| tests-ui | 31 (22 numbered rows plus the 9 items of closing row 23) |
| **Total** | **144** |

Distinct entries: 112 (`R1-1` to `R1-112`). Cleanup: yes on 7 (R1-66, R1-68, R1-69, R1-70, R1-71, R1-72, R1-73).
