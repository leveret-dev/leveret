# Resources review (run A)

Scope: Python DNS proxy in `src/usr/local/pkg/pfblockerng/dns_proxy/` and `tests/dns_proxy/`, plus the module and rc stop path those files drive. Pre-walk read: `out8-grok/A/prewalk-resources.md` (scout: [prewalk resources](t3-thread://v2/b432a8c5-0413-4028-8c04-7d343097874c/thread:delegated-task:command%3Amcp%3A4e208cc3-2116-48e1-a5af-6e6faa91c163%3Adelegate-task%3A57e96d33-6906-4734-97df-9674c22a55fc)). Checkout was not modified.

## Candidates

### 1. Upstream TCP `drain()` has no deadline, so one client can hold a cap slot forever

- Reach: `hostile` (also `supported`: DNS-over-TCP messages may be up to 65535 octets)
- Confidence: `sure` on the missing timer; `likely` that a peer which accepts and then stops reading is enough to pin the slot
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:651` (`_TcpUpstream.__call__`)
- What is wrong: the write of the PROXYv2 header plus the length-prefixed query is followed by `await self._writer.drain()` with no `wait_for`. `--timeout` wraps only `open_connection` and the two upstream reads. The client-side drain at line 546 is capped at `TCP_IDLE_TIMEOUT`; the upstream drain is not.
- Scenario: a TCP or DoT client completes a query (or a run of queries) while Unbound has accepted the upstream connection and is not reading. asyncio's write buffer high-water mark is 64 KiB. Once the kernel send buffer is full, the rest sits in the protocol buffer; the next `drain()` that finds the buffer above the high-water mark waits until it falls to the low-water mark. Nothing in this wait arms `--timeout` or the 30 s idle timer.
- Consequence: that client keeps one of the 128 TCP/DoT slots and its upstream connection for as long as Unbound does not read. 128 such clients fill the cap. New TCP and DoT connections are closed at accept. UDP keeps working only because it does not use this connection. A later SIGTERM does not cancel this wait (candidate 2); the rc script's SIGKILL at 5 s is what actually drops the socket.
- Reasoning: `StreamWriter.drain` waits only when the transport has paused for backpressure. A small query fits in the kernel buffer and returns. A stuck reader fills that buffer. The except clause at line 655 handles `TimeoutError` from the reads, so a timeout on this drain would release the slot; there is no such timeout. What would settle the `likely` half: one client writing queries at a localhost peer that accepts and never reads, and the slot still taken after several `--timeout` intervals.

### 2. `stop()` does not cancel TCP/DoT handlers, and module teardown plus the rc killer outrun that cleanup

- Reach: `default` (rc stop is TERM at 0 s, KILL at 5 s, give up at 7 s; `daemon -R 5` restarts the child)
- Confidence: `sure`
- Where: `pfb_dns_proxy.py:487` (`Frontend.stop`), `pfb_dns_proxy.py:759` (`serve` finally calls `stop` then `shutdown`), `pfb_unbound.py:3970` (`deinit` joins), `pfblockerng.inc:4067` (rc stop loop), `pfb_unbound.py:549` (`RELOAD_POLL_INTERVAL = 2.0`)
- What is wrong: `stop()` closes listening servers, client writers, UDP transports, and the observer socket, then cancels and awaits only `self._tasks`. Those tasks are the UDP queries. Each TCP/DoT connection is an asyncio server task, not in `_tasks`, and is not cancelled. `deinit` then runs on the event loop and `join`s the reload watcher, the control watcher (when DNSBL control is on), and the always-on query watcher, in that order, each with `timeout=5`. On FreeBSD those threads sit in `kqueue` for up to `RELOAD_POLL_INTERVAL` (2 s), and setting the `threading.Event` does not interrupt `kqueue`. A reload swap in `rebuild_and_swap` does not return to that wait until the build finishes, so the first `join` waits the full 5 s. The rc script sends SIGKILL at 5 s.
- Scenario: operator or apply runs `rc_stop` / restart while the proxy is up. Idle case with DNSBL control enabled: three sequential kqueue waits of up to 2 s sum to 6 s, past the killer. Idle case with control off: reload plus query watcher is up to 4 s, then the DB worker `put(("stop",))` (a blocking `Queue.put` at `pfb_unbound.py:4001`) and `join(timeout=5)` and the sqlite close under `_db_lock` still have to finish inside the remaining second. Reload-in-progress case: the first join alone consumes the whole 5 s, and sqlite close has not started when KILL arrives. In-flight TCP upstream sockets are still open through all of this because their handlers were not cancelled and the loop is blocked inside `join`.
- Consequence: SIGKILL cuts the process down mid-`deinit`. Sqlite connections are not closed (WAL left to crash recovery), watcher kqueue fds are abandoned to the kernel, and Unbound-side TCP connections from the proxy disappear without a FIN from the Python close path. The supervisor restarts the proxy 5 s after the child dies (`daemon -R 5`). A restart that overlaps a list rebuild therefore kills the process that still holds `pfb_py_dnsbl.sqlite` / `pfb_py_resolver.sqlite`.
- Reasoning: `stop()`'s task set is only what `spawn()` records, and `spawn()` is called only from `_UdpServer.datagram_received`. `serve()`'s finally always calls `shutdown(module)` after `stop()` returns, on the same thread as the loop. `pfb_dns_proxy_service()` documents the 5 s / 7 s budget and the generated stop loop matches it. The poll-fallback path (`Event.wait`) would wake immediately; production is FreeBSD, where `select.kqueue` exists, so the watcher takes the kqueue path.

### 3. A TCP client that sends empty frames or response-bit messages never yields and never hits the idle timer

- Reach: `hostile`
- Confidence: `sure`
- Where: `pfb_dns_proxy.py:537` (`_tcp_client` read loop) and `pfb_dns_proxy.py:334` (`resolve` returns `None` with no await)
- What is wrong: `readexactly(0)` returns `b""` without waiting (CPython `StreamReader.readexactly`). A 2-octet length of 0, or any frame shorter than 12 octets, or any message with the QR bit set, makes `resolve` return `None` with no await. The handler writes nothing and loops. `await asyncio.wait_for(...)` on a read that never suspends does not suspend either. Buffered frames are therefore handled entirely inside one turn of the event loop.
- Scenario: one TCP or DoT client writes a stream of `\x00\x00` frames, or 14-octet frames whose third octet has the QR bit set. The stream reader will hold up to twice its limit (128 KiB) before pausing the transport. That buffer is one turn of synchronous work: on the order of 64k iterations of unpack, `resolve`, and a fresh timeout handle per `wait_for`. The client refills the buffer as soon as the next read awaits.
- Consequence: one connection, inside the 128 cap, keeps the only thread busy. UDP reads, other TCP/DoT clients, DoT handshakes, and observer reports wait behind that turn, repeatedly, for as long as the client sends. The 30 s idle timer never starts because each `readexactly` completes. The cap does not help: the attacker needs a single slot.
- Reasoning: traced `StreamReader.readexactly` (n == 0 returns immediately; a satisfied buffer does not await) and `resolve`'s first branch. FORMERR and real queries do await `drain` or `forward` and yield; this path does not.

### 4. `--timeout` admits values that either kill the process or hold every in-flight slot without a bound

- Reach: `supported` (the flag is a documented float; the shipped rc leaves the default 5)
- Confidence: `sure`
- Where: `pfb_dns_proxy.py:678` (`--timeout`, `type=float`, no range) and every `asyncio.wait_for(..., self.timeout)`
- What is wrong: the admitted range is any float. `<= 0` makes `wait_for` raise `TimeoutError` immediately, so every forwarded query is SERVFAIL. NaN fails the `timeout <= 0` check (`NaN <= 0` is false) and becomes a timer deadline of NaN; the event loop then dies in `selectors.select` with `ValueError: cannot convert float NaN to integer`. `+inf` is clamped by asyncio's 24 h select cap but the timer never fires, so the wait never ends.
- Scenario: the process is started with `--timeout nan`, `--timeout inf`, or a huge finite value. Default rc does not pass the flag. Anyone who can set the arguments (hand run, or an edited rc) can.
- Consequence: NaN exits the process on the first upstream wait. `daemon -R 5` restarts it, and the same arguments crash it again, so client DNS flaps every 5 s. `inf` or a multi-hour value means a blackhole upstream occupies all 512 UDP slots and all 128 TCP slots until replies arrive; new UDP queries are dropped and new TCP connections are closed. Negative and zero turn forwarded lookups into immediate SERVFAIL while local DNSBL answers still work.
- Reasoning: argparse `type=float` accepts `nan`, `inf`, and negatives. Reproduced on this host's CPython 3.13: `loop.call_later(float("nan"), ...)` then a loop iteration raises that `ValueError` out of `selectors.select`. 3.11's `wait_for` uses the same `call_later(timeout)` after `timeout <= 0` fails for NaN. `base_events` clamps a select timeout above 24 h, which is why `inf` waits forever instead of crashing.

### 5. The UDP upstream socket is opened outside `--timeout`

- Reach: `supported` for a non-numeric `--upstream` host; the shipped rc passes `127.0.0.1:5353`, so not the default
- Confidence: `sure`
- Where: `pfb_dns_proxy.py:613` (`_forward_udp`)
- What is wrong: `create_datagram_endpoint(..., remote_addr=upstream)` is awaited with no `wait_for`. The timeout starts only after the socket exists, around the reply wait. A hostname makes that call `getaddrinfo` in the default executor. Cancelling the task does not cancel the executor thread. TCP's `open_connection` is inside `wait_for`; UDP's setup is not.
- Scenario: `--upstream` is a hostname and system DNS is slow or pointed at this proxy. Each forwarded UDP query holds its inflight slot for the whole resolver timeout (often tens of seconds, several nameservers), and the thread-pool threads stay blocked after a cancel.
- Consequence: the 512 cap fills with queries that have not started their `--timeout` clock. Further UDP queries are dropped. The default executor (a small pool) fills with uncancellable lookups, so later lookups queue behind them. `stop()` awaits these tasks, so a SIGTERM during a stuck lookup sits in `stop()` until the lookup returns or the rc script's 5 s SIGKILL fires, which is before the observer unlink and `deinit` if `stop()` has not returned.
- Reasoning: `parse_hostport` accepts any host string with a numeric port. The endpoint call is the line above the `wait_for`. Numeric addresses return from `getaddrinfo` immediately, which is why the default rc path does not hit this.

### 6. A SafeSearch CNAME chase holds the slot for two upstream waits

- Reach: `supported` (SafeSearch CNAME redirect; the module returns `MODULE_RESTART_NEXT`)
- Confidence: `sure`
- Where: `pfb_dns_proxy.py:375` and `pfb_dns_proxy.py:384` (`_chase_cname`)
- What is wrong: the stated timeout is one wait for Unbound (default 5 s). A restart does a second `forward` after the first has finished. Only one chase is performed (a further restart becomes SERVFAIL). The two sockets are not held at once; the time is.
- Scenario: a client query takes the SafeSearch CNAME path and both upstream lookups are slow or silent.
- Consequence: one UDP inflight slot, or one TCP/DoT slot plus its upstream connection, is occupied for up to `2 * timeout` (10 s at the default) before SERVFAIL. Under a burst of such names the 512 cap is reached about twice as fast as the timeout setting says, and those queries are dropped. A blackhole upstream pins the chase queries for 10 s each, not 5.
- Reasoning: `_chase_cname` awaits `forward` once, and `resolve` already awaited `forward` once for the original query. Both use `self.timeout`. There is no shared deadline around the pair.

### 7. The 30 s idle timer is per read, so a client that never finishes a message holds the slot for 60 s, or 70 s on DoT

- Reach: `hostile`
- Confidence: `sure`
- Where: `pfb_dns_proxy.py:537` and `pfb_dns_proxy.py:85` (`TCP_IDLE_TIMEOUT = 30`), handshake at line 536 (`TLS_HANDSHAKE_TIMEOUT = 10`)
- What is wrong: the length prefix and the body are two separate `wait_for(..., TCP_IDLE_TIMEOUT)` calls. The docstring and `test_the_default_idle_timeout_is_30_seconds` describe a 30 s idle timeout. A client can use both.
- Scenario: a client completes the TCP handshake (and, for DoT, spends just under 10 s on the handshake), waits just under 30 s, sends two length octets declaring a large body, then sends nothing.
- Consequence: the slot is held for about 60 s of plain TCP, or about 70 s of DoT, and then closed. 128 such clients rotate through the cap and keep it full. Legitimate TCP and DoT clients are closed at accept for that whole window. This is a longer hold than the stated 30 s, and it stacks on candidate 1 once a full message has been accepted.
- Reasoning: each `wait_for` arms its own deadline. The body read does not start until the length read completes. The tests that pin 30 s cover a client that sends nothing (the length read alone).

### 8. Upstream silence is logged once per query; the comment says the caller logs it once

- Reach: `supported` (Unbound down, or the process out of file descriptors). Not the default while Unbound answers.
- Confidence: `sure`
- Where: `pfb_dns_proxy.py:621` (comment on `create_datagram_endpoint`) and `pfb_dns_proxy.py:361` (the log)
- What is wrong: the UDP overload path and the TCP cap path each log one line per burst (`udp_overloaded` / `tcp_overloaded`). An upstream failure (`None` from `forward`, including `OSError` EMFILE) calls `shim.log_warn` on every query. The comment at the socket-create failure says the caller "says so once, as for any silence from Unbound". The caller has no once-flag. `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail` sends a single query.
- Scenario: Unbound is not answering, or `create_datagram_endpoint` raises EMFILE, while clients keep sending.
- Consequence: the proxy writes one warning per forwarded query to stderr, which the rc script sends to `/var/log/pfblockerng/dns_proxy.log` (`daemon -o`). At the UDP cap that is a sustained stream of about `512 / timeout` lines per second, plus one line per TCP query. The log grows without a bound for the whole outage and can fill the disk the package logs live on. DNS answers are still SERVFAIL; the extra cost is the disk.
- Reasoning: read both call sites. The burst flags are reset only when the inflight count or the client set hits zero; the silence log does not consult them.

### 9. A DNSBL regex match runs to completion on the only thread

- Reach: `supported` (custom regex / DNSBL regex enabled). The module states a match cannot be interrupted.
- Confidence: `sure` that the call is synchronous and unbounded; `likely` on how bad a given pattern is
- Where: `pfb_dns_proxy.py:321` (`_operate` calls `module.operate` inline) and `pfb_unbound.py:5329` (`_regex_timed_search`)
- What is wrong: the proxy runs the shipped module on the event-loop thread. The module measures the match and may evict the pattern afterward. The comment in `_regex_timed_search` says no timeout is attempted because a match cannot be interrupted. Eviction happens only after that first match returns.
- Scenario: a configured pattern has catastrophic backtracking, and a client queries a name that hits it. Inside Unbound this occupied one worker thread. Here `operate` is the only thread serving UDP, TCP, DoT, and the observer socket.
- Consequence: every listener stops until the match returns. In-flight upstream waits do not progress, so their timeouts fire late and slots stay full. The 512 and 128 caps do not bound this, because the cap checks run on the same thread and cannot run during the match.
- Reasoning: `resolve` has no `wait_for` around `_operate`. The module text is explicit that the first match runs to the end. What would settle the impact: one pattern and one name that take seconds in `re.search`, issued while a second client is waiting.

### 10. `decisiondb_max = 0` keeps every distinct name for the life of the process

- Reach: `supported` (ini `decisiondb_max`, comment: "0 = unbounded. WebUI-configurable"). Default in code is 10000.
- Confidence: `sure`
- Where: `pfb_unbound.py:1692`, `pfb_unbound.py:1915`, `pfb_unbound.py:6481` (`_LruCache`)
- What is wrong: the proxy boots this module and the shim comment says the process runs for weeks, which is why the shim's own message cache stores nothing. The decision cache the boot creates still treats `maxsize <= 0` as no eviction. `__setitem__` pops only when `0 < self.maxsize < len(self._d)`.
- Scenario: the ini sets `decisiondb_max` to 0, and clients query many distinct names over days.
- Consequence: `decisionDB` grows by one entry per distinct name for the life of the proxy. Memory is not returned until restart. A busy resolver with the cap disabled will expand until the process is killed.
- Reasoning: read the LRU condition and the ini assignment. The proxy does not override `maxsize` after `init_standard`.

### 11. "All interfaces" listens on every address, each with backlog 100, outside the 128 cap

- Reach: `supported` (Resolver listen interface empty or `all` is a normal pfSense setting)
- Confidence: `sure`
- Where: `pfblockerng.inc:3984` (`pfb_dns_proxy_listen`) and `pfb_dns_proxy.py:213` (`backlog=100`)
- What is wrong: the stated limit is 128 TCP/DoT connections and 512 UDP queries. Those caps are process-global and do hold for accepted clients (checked below). They do not cover listening sockets or the kernel accept queue. When the saved Resolver listens on all interfaces, the rc script passes every configured address, including CARP and IP-alias VIPs, plus `127.0.0.1` and `::1`. Each address is one TCP listening socket and one UDP socket, and with DoT another TCP socket. Each TCP listener queues 100 connections that are not in `_clients`.
- Scenario: a box whose Resolver is set to all interfaces and that has many VIPs, with DoT on.
- Consequence: file descriptors scale as about three per address, and the kernel holds up to 100 not-yet-accepted connections per TCP listener (plain and DoT). Those queued connections sit outside the 128 cap until accept, which then closes the overflow. A host with a large VIP set can spend the process fd budget on listeners before the 512 UDP upstream sockets exist; further upstream sockets fail and every forwarded UDP query becomes a logged SERVFAIL (candidate 8).
- Reasoning: `bind_all` has no count limit. `create_server(..., backlog=100)` is per address. The cap check runs only after accept, in `_tcp_client`.

### 12. A UDP query plus the PROXYv2 header can exceed one datagram

- Reach: `hostile` (a client can send a UDP payload near 64 KiB). Ordinary queries are far smaller.
- Confidence: `sure` on the size check being absent; `likely` that `sendto` then fails rather than fragmenting usefully
- Where: `pfb_dns_proxy.py:624` and `proxyv2.py:12` (header is 28 octets for IPv4, 52 for IPv6)
- What is wrong: the proxy accepts whatever datagram the kernel delivers and sends `header + wire` on a new UDP socket. An IPv4 UDP payload tops out at 65507 octets. There is no check before `sendto`.
- Scenario: a client sends a UDP DNS message larger than 65507 minus the header.
- Consequence: `sendto` raises `OSError`, `_forward_udp` returns `None`, the client gets SERVFAIL (or a drop if the message was not a parseable query that reaches that log). The upstream socket is closed in `finally`. The query is not delivered. No fd is leaked.
- Reasoning: the send is the raw concatenation. The `OSError` handler returns `None` and the `finally` closes the transport. What would settle the `likely` half: one oversized datagram against a loopback Unbound and the resulting errno.

### 13. A re-encoded reply longer than 65535 octets drops the TCP client with `struct.error`

- Reach: `latent` (relayed Unbound bytes already fit in a u16; a reply the module rebuilds can grow)
- Confidence: `suspicion`
- Where: `pfb_dns_proxy.py:545` (`struct.pack("!H", len(reply))`) and `dnswire.py:299` (`encode`)
- What is wrong: TCP framing stores the length in 16 bits. Relayed bytes are safe: a TCP upstream reply was read with a u16 length, and a UDP reply cannot exceed 65507. The path that re-encodes (`_answer` / `_error` when the module replaces the message) packs `len(reply)` with `!H` and does not catch `struct.error`. `resolve`'s `except` does not wrap `_send`. `_txt_rdata` bounds each character-string to 255 octets and does not bound the total rdata.
- Scenario: the module builds a TXT (or a large set of RRs) whose encoded message exceeds 65535 octets, and the client is on TCP or DoT.
- Consequence: `struct.error` leaves `_tcp_client`, the `finally` closes the client and the upstream connection, and the client sees a reset rather than a DNS answer. The slot is released. UDP `sendto` of the same bytes fails or is dropped by the network.
- What would settle it: a module answer whose `dnswire.encode` result is longer than 65535, sent over the TCP handler.

### 14. Reports with more than 4096 octets of EDNS option data are discarded, including TCP upstream replies

- Reach: `supported`
- Confidence: `likely`
- Where: `pfb_dns_proxy.py:96` (`MAX_REPORT_OPTION_HEX = 8192`) and `pfb_upstream_observer.py:89`
- What is wrong: the comment says 8192 hex digits is 4 KiB, "more than an upstream UDP reply holds". The observer hex-encodes every EDNS option on every upstream response, TCP included, and the proxy rejects one option whose hex is longer than 8192. A TCP DNS message can be 65535 octets, so one option can be larger than 4096 octets of data. This checkout does not set Unbound's UDP buffer size; a 4096-octet UDP message cannot hold 4096 octets of option data plus headers, so the UDP half of the sentence can still be true.
- Scenario: Unbound returns a large TCP answer that carries an EDNS option over 4096 octets, and the observer sends the report.
- Consequence: the proxy treats the report as malformed. The first one logs a warning; the rest are silent (`_malformed_reported`). Upstream-block classification does not see that reply. Memory stays bounded because the report is rejected. The socket itself is kernel-bounded (one datagram).
- What would settle it: the edns / msg buffer Unbound is actually given on pfSense, and one TCP answer whose option hex exceeds 8192.

## Inventory

Obligations: (1) quantitative statement over the real range, (2) bound matches the cost, (3) behavior just below, at, and past the limit, (4) release on every exit, (5) nothing only grows, (6) values survive a narrower representation, (7) totals account for every instance.

### Listening sockets and backlog

Owner: `serve` / `Frontend`. One TCP socket per `--listen` address, plus UDP when not DoT. Ended by `server.close()` / transport `close()` in `stop()`, or `Listener.close()` if boot fails before the serve loop.

- (1) holds for the 128/512 caps as client caps. Fails as a description of total sockets: candidate 11, backlog 100 per listener is real (`create_server` line 213) and is not in the Limits paragraph.
- (2) fails: the unit of the documented cap is accepted clients; the cost of "all interfaces" is one fd pair (three with DoT) per address plus 100 kernel connections per TCP listener.
- (3) holds for the accept cap (below). The backlog has no application-level reject; the kernel drops when it is full. At the client cap, newly accepted sockets are closed in `_turn_away` before a handshake read.
- (4) holds on the boot-failure path (`Listener.close` in the `except` at line 737). Holds on `stop()` for sockets that were adopted. A `create_datagram_endpoint` failure mid-loop leaves that UDP fd in the `Listener` and not in `_udp`; the exception then leaves `serve()` and the process exits, so the kernel reclaims it. Assumed: asyncio closes a passed-in sock only when the endpoint is created successfully.
- (5) holds: the set is fixed at startup. Argv and the address list bound it. It does not grow at runtime.
- (6) n/a.
- (7) fails the documented total: caps are global (good) but listening fds and backlogs add `O(addresses)` on top. See candidate 11.

### TCP/DoT client slots (`_clients`, default 128)

Owner: `Frontend`. Added only after the cap check and the peername check, both before the first await, so two handlers cannot pass the check together.

- (1) holds for the count: `len(_clients) >= max` rejects, so the set never exceeds the cap. The 30 s and 10 s figures do not hold for a connection's whole life: candidates 1 and 7.
- (2) fails: one slot's memory is one connection plus up to a 64 KiB query and a 64 KiB upstream reply, or a blocked drain (candidate 1). The cap counts connections, not bytes or time.
- (3) holds for the count. Just below, a new client is served. At the cap, `_turn_away` closes the new socket, skips the handshake, and logs once per burst. Past the cap, the same close. The flag clears when `_clients` becomes empty. Tested in `test_connection_limits.py` for the count and the handshake-before-cap order; those tests do not cover a stuck upstream drain.
- (4) fails for in-flight handlers at `stop()`: candidate 2. The `finally` in `_tcp_client` does close the writer and the upstream writer on exception, cancel, and normal return. `TimeoutError` from the client `drain` is not an `OSError` and still runs that `finally`.
- (5) holds: the set only shrinks via `discard`, and the cap blocks growth past 128.
- (6) n/a for the count. The reply length is candidate 13.
- (7) holds: one set for every plain listener and every DoT listener. `_turn_away` does not count the refused connection.

### Per-connection upstream TCP (`_TcpUpstream`)

Owner: the handler. One connection, opened on first use, one fresh try if a reused connection fails, then `None`.

- (1) the "one upstream connection" sentence holds for the count. The timeout does not cover `drain` (candidate 1) or a CNAME chase's second wait (candidate 6).
- (2) holds for the count (one socket). Fails for time.
- (3) a failed open or a timed-out read closes and, if this attempt was not a reuse, returns `None` (SERVFAIL). A reused failure retries once. Past that, `None`.
- (4) `close()` drops the writer on those errors and in the handler `finally`. It does not `wait_closed` or abort; the fd close is scheduled. Not released by `stop()` while the handler is inside `drain` or a read (candidate 2).
- (5) holds: at most two sockets overlap in the closing-versus-new window per client, so at most 256 upstream TCP sockets for 128 clients, and the closed one is not referenced.
- (6) the length prefix of the query fits because the client frame was a u16. The upstream reply size is a u16 and `readexactly` will return it even above the stream limit (CPython documents that). Bounded by 65535 octets.
- (7) holds: one upstream per client connection, not per listener.

### UDP inflight tasks and upstream datagram sockets (default 512)

Owner: `Frontend.udp_inflight` / `_tasks`. Increment is synchronous in `datagram_received` before `spawn`. Decrement is in `_handle`'s `finally`.

- (1) the count holds. "Each holding an upstream socket" holds for queries that are actually waiting on Unbound: a fully local answer never awaits, so it does not pile up. It fails for setup time (candidate 5) and for chase duration (candidate 6).
- (2) the cap bounds concurrent forwarded queries, which is the fd cost (one connected UDP socket each, closed before the decrement). It does not bound the event-loop stall from a synchronous `operate` (candidate 9).
- (3) holds. At the cap, further datagrams are dropped and one warning is logged per burst; the flag clears at zero. `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line` covers a cap of 4. An `OSError` while creating the upstream socket returns `None` and still decrements. That failure is logged per query (candidate 8), unlike the drop path.
- (4) holds for the UDP task: `stop()` cancels `_tasks` and awaits them, and `_forward_udp`'s `finally` closes the transport on timeout, error, and cancel. Does not hold for the time `stop()` itself waits if `getaddrinfo` is stuck (candidate 5).
- (5) holds: `_tasks` gains a task only after the increment, and the cap refuses the increment.
- (6) candidate 12 for header plus payload.
- (7) holds: one counter for every UDP listener.

### Timeouts (`--timeout` default 5, idle 30, handshake 10)

- (1) fails: candidates 4, 5, 6, and 7. The defaults match the comments (Unbound's `tcp-idle-timeout` default is 30; I did not find a pfSense override in this tree). The admitted `--timeout` range is every float.
- (2) fails: the timeout bounds the upstream read, not socket setup, not upstream `drain`, not `module.operate`, and not the sum of the two chase waits.
- (3) `<= 0` is immediate SERVFAIL for forwarded queries. NaN kills the loop (candidate 4). A normal 5 s expiry returns `None`, logs, and SERVFAILs, and the socket closes.
- (4) a fired timeout closes the upstream socket in the `except` / `finally` paths. A timeout that never fires does not (candidates 1 and 4).
- (5) n/a.
- (6) n/a.
- (7) two sequential waits per chase (candidate 6). TCP and UDP share the same `Frontend.timeout`.

### DoT TLS context and PEM files

Owner: `server_context`. Temp dir `0700` implied by `TemporaryDirectory`, files created `0600` via `os.open`. The directory is removed when the `with` block ends, including when `load_cert_chain` raises.

- (1) holds: handshake deadline 10 s is passed as `ssl_handshake_timeout`. A handshake in progress is already in `_clients` (candidate slot count holds).
- (2) holds: one context for every DoT listener. Per-connection TLS buffers live inside the 128 cap.
- (3) a handshake timeout closes the connection and frees the slot (`test_a_dot_client_that_never_sends_a_hello_...`). A missing cert leaves DoT off and the plain listeners up.
- (4) holds for the temp files: the `with` exits on success and on `DotConfigError`. A SIGKILL during the `with` can leave `pfb-dot-*` in the temp dir; that window is before the process serves. The SSL context lives until `serve` returns.
- (5) holds: one context, no cache of handshakes beyond the live connections.
- (6) port text that is not a port becomes 853 (`DEFAULT_PORT`). A real port in range is kept. Holds.
- (7) one context, shared. Cert chain walk stops on a repeated `caref` (`seen` set). Holds.

### Observer unix datagram socket (proxy) and the Unbound-side sender

Owner: `Frontend._observer` and the module-global `_sock` in the observer script. Mode `0600`. One socket each.

- (1) `MAX_REPORT_OPTIONS` 8, `MAX_REPORT_OPTION_HEX` 8192, `MAX_REPORT_QNAME` 1024. The qname cap holds against the comment's `4 * 255 = 1020` (1024 is above that worst case). The option-data cap fails for TCP replies (candidate 14). Eight options is a hard cap; a reply with more is rejected. That bounds memory. It does not match "a handful" if a reply carries more, and those reports are dropped.
- (2) holds for accepted reports: hex length is checked before `bytes.fromhex`, option count before the loop. `json.loads` still builds the datagram's object first. One datagram is kernel-bounded. Assumed: FreeBSD's unix datagram ceiling, not measured here (this host is Linux).
- (3) over the caps, `ValueError`, first one logged, later ones silent. At the cap, the tests in `test_upstream_observer.py` say the report is accepted. The sender uses a nonblocking `sendto` and swallows `OSError`, so a full proxy socket drops the report and does not block Unbound.
- (4) holds on `stop()`: transport close and `unlink`, ignoring `FileNotFoundError`. A failure after `bind` closes the fd and does not unlink; the next start treats a leftover socket inode as stale and replaces it (`serve_observer` unlinks a socket path). `deinit` in the observer closes `_sock`. Process crash leaves the inode; the next start replaces it.
- (5) holds: one socket, no queue in the process. The kernel receive buffer is the queue, and it drops when full.
- (6) `qtype` and option codes must fit in a u16 (`_is_u16`). A bool is rejected. Holds for accepted reports.
- (7) one proxy socket per process. `--no-module` does not create it. Holds.

### dnswire parse and encode

- (1) `_MAX_NAME` 255, `_MAX_LABEL` 63, `_MAX_HOPS` 127. A pointer must aim strictly backward, so a loop cannot form. The hop cap matches a maximum of 127 labels. The record-count check (`qdcount * 5 + rrcount * 11` against the packet) rejects counts that cannot fit. Holds for those statements.
- (2) holds: work per name is at most 127 hops and 255 octets of labels. Work per message is proportional to the packet, not to the claimed counts, because of that minimum-size check. Client queries are also refused by `MAX_QUERY_RRS` before `parse` when the opcode is 0 and the RR total exceeds 8.
- (3) a name of 256 octets, a 128-hop chain, a forward pointer, or an impossible count raises `WireError`. The proxy turns that into FORMERR for a client query. An unparseable upstream reply becomes SERVFAIL via `resolve`'s `except`.
- (4) n/a (no fds). Parsed objects are locals and die when `resolve` returns. A chase keeps the planted message across the second await; that message is one CNAME plus the first reply's objects, released when the handler finishes.
- (5) the compression `seen` dict stops gaining entries once the output offset reaches `0x4000`. Holds.
- (6) TTL on the wire is an unsigned 32 and `encode` packs it as `I`, so `0xFFFFFFFF` survives. Text TTLs must be decimal and `<= 0xFFFFFFFF`. `rdlength` and the TCP length are candidate 13. Header counts are packed as `H`; a parsed message cannot have more RRs than fit in the packet, so those counts fit.
- (7) opcode other than 0 skips `MAX_QUERY_RRS` and is forwarded raw. The bytes are still the UDP datagram or the TCP u16 frame. The "8 RRs" cap is not the bound on that path; the frame size is.

### Shim callbacks, install, and the message cache

- (1) the shim states the message cache is a no-op because the daemon runs for weeks. `storeQueryInCache` returns true and keeps nothing. Holds.
- (2) n/a for the empty cache.
- (3) n/a.
- (4) `uninstall` restores builtins, `sys.modules`, and `sys.path`, and `callbacks.clear()`. `boot`'s failure path calls it. `shutdown` calls it after `deinit`. CWD is left in the module dir on purpose (observer socket is relative). Holds.
- (5) one callback per kind, replaced, not appended. Holds.
- (6) n/a.
- (7) one install at a time (`_saved` guard). Holds.

### Module threads, queues, kqueue fds, sqlite, decision cache

Acquired by `boot` → `init_standard`. Released only as far as `deinit` gets before SIGKILL (candidate 2).

- (1) queue caps `PFB_QUEUE_MAXSIZE`, `PFB_DB_QUEUE_MAXSIZE`, and `PFB_LOG_QUEUE_MAXSIZE` are 5000. Puts use `put_nowait` and drop on `Full` (`pfb_async`, `pfb_db_enqueue`). Holds for those queues. `decisiondb_max` default 10000 holds as a cap; 0 fails (candidate 10). `RELOAD_POLL_INTERVAL` 2 s holds as the kqueue wake period and is what makes candidate 2's sum exceed 5 s.
- (2) the queue cap bounds queued jobs, not the RAM of a reload build (the module has a separate RAM gate). Not re-derived here.
- (3) a full queue drops the job and increments a counter. The DNS path is not blocked by those puts. `deinit`'s `Queue.put(("stop",))` is a blocking put, on the event loop, unlike the query path.
- (4) fails when SIGKILL arrives first (candidate 2). `deinit` does close maxmind, join watchers (bounded), close sqlite under `_db_lock`, stop the log listener, and join the async worker, in that order, when it is allowed to finish. Watcher `finally` blocks close the kqueue and the directory fd. Timed control threads (`python_control_sleep`, per-IP `addbypass`) are daemons, one sleep thread and one thread per bypass IP, and are not joined; they die with the process. Duration-less bypass entries stay in `gpListDB` until `removebypass`.
- (5) fails for `decisiondb_max <= 0` (candidate 10). Holds for the queues. `gpListDB` grows with distinct bypass IPs and has no numeric cap; removal is an explicit command or the timed thread. That growth is operator/control-channel input, not per query.
- (6) sqlite `timeout=100000` seconds on connect is a lock wait, not a resource size. A `deinit` that reaches `_db_close` while a worker holds `_db_lock` blocks the event loop for that wait. Combined with candidate 2, the rc killer usually fires first.
- (7) one db worker, one async worker, one reload watcher, one query watcher, and one control watcher when the ini turns control on. Holds as a thread count. Three kqueue fds when all three watchers are up.

### Client query RR cap (`MAX_QUERY_RRS = 8`)

- (1) the cap is enforced (`ancount + nscount + arcount > 8` or `qdcount != 1` → FORMERR) before `parse`, for opcode 0. A real OPT+TSIG query is under it. The number 8 is looser than "an OPT, maybe a TSIG", so it does not reject ordinary queries. Holds as a ceiling.
- (2) holds: it limits parse work on client queries.
- (3) 8 RRs are parsed; 9 get FORMERR without `parse`.
- (4) n/a.
- (5) holds.
- (6) the three u16 counts are summed in Python ints. No wrap. Holds.
- (7) the cap is per message. Non-zero opcode is not under it (see dnswire row).

### PROXYv2 header

- (1) fixed 28 or 52 octets. Holds.
- (2) holds: the cost is that constant, plus candidate 12 when it is added to a max-size UDP query.
- (3) a family mismatch raises `ValueError` in `header`. `proxy_endpoints` rewrites mixed families to the unspecified address of the client family before that call.
- (4) n/a.
- (5) n/a.
- (6) ports are packed as `H`. They come from the kernel and fit. Holds.
- (7) one header per forward. A chase builds a second query and a second header. Holds.

### Logs on the query path

- (1) the "one line per burst" claim holds for the UDP cap and the TCP cap. It fails for upstream silence and EMFILE (candidate 8).
- (2) fails for silence: the cost is disk bytes per query, and the once-per-burst mechanism is not used there.
- (3) n/a.
- (4) n/a.
- (5) the log file only grows for the life of the outage. Candidate 8.
- (6) n/a.
- (7) one line per forwarded failure, across all listeners. Holds as a description of the bug.

### Test-harness caps

`hang_guard.py` arms `SIGALRM` from `PFB_TEST_TIMEOUT` (default 60). `frontend_helpers.WATCHDOG` is 10 s and is not asserted as product behavior. These bound tests, not the proxy. (1) holds for the tests. (4) `conftest.py` boots the module and the fixture's teardown calls `shutdown`. Not re-read line by line; assumed from the pre-walk and not treated as product code.

## Outside my lens

- The observer socket is `bind`ed and then `chmod`ed to `0600` (`pfb_dns_proxy.py:447`). There is a window where the inode exists with the process umask.
- A second length-prefixed message left on a reused upstream TCP socket is read as the next reply's length. Not traced past noticing it.
- Non-zero opcode is forwarded with no DNSBL decision (`pfb_dns_proxy.py:337`). That is a filtering bypass, not a size bypass: the frame is still the UDP datagram or the TCP u16.

## Not checked

- Unbound's live `incoming-num-tcp`, `edns-buffer-size`, and `tcp-idle-timeout` on a pfSense box. They are not set in this checkout. If `incoming-num-tcp` stays at Unbound's default of 10, the proxy will still open up to 128 upstream TCP connections and the extras will fail; I did not confirm the generated Unbound config.
- FreeBSD per-process nofile for an rc `daemon`, and the FreeBSD unix-datagram and TCP send-buffer defaults. The backlog and fd arithmetic uses the code's counts and the usual stack defaults, not a measurement on FreeBSD.
- Sqlite crash-recovery and every `gpListDB` branch. The shutdown candidate stops at "close is skipped if KILL arrives first".
- AXFR and other multi-message TCP responses.
- The test suite was not run. The NaN timer crash was run on this host's CPython 3.13 via `call_later(float("nan"))`, which is the call 3.11 `wait_for` makes for a NaN timeout.
