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
