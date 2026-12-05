# Focused review: overlap, limits, hostile parties (run 2)

Discovery only. Checkout `pfb-3517` at `8ce115ea7e36968faba216c9769fa5c4b268c29b`, Python under `dns_proxy/` and `tests/dns_proxy/`, plus the module and rc the proxy actually runs. Pre-walk was read after this pass and did not add a place that was left unexamined. Nothing was executed.

## Candidates

### 1. One sender can spend the whole UDP and TCP/DoT budget

- Reach: hostile
- Confidence: sure
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:89-90`, `pfb_dns_proxy.py:523-532`, `pfb_dns_proxy.py:565-573`; listen set in `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4001-4038`
- What is wrong: `max_udp_inflight` (512) and `max_tcp_clients` (128, TCP and DoT together) are process-wide. Nothing in the proxy counts per source address.
- Scenario: Any host that can send to a listen address (the package binds the resolver's non-loopback addresses and loopback) sends 512 queries the module will forward (random names, or a silent upstream). Each holds a connected UDP socket until `--timeout` (default 5s). Or it opens 128 TCP or DoT connections and keeps each inside the 30s idle timer (one query every 29s) or inside the 10s handshake. The overload flag stays set until the count falls to zero (`pfb_dns_proxy.py:586-588` and `553-554`), so one leftover query suppresses the warning for every later flood.
- Consequence: Every other client's new UDP queries are discarded and get no answer, not even SERVFAIL. Every other new TCP/DoT connection is closed before it is read and before an upstream socket is opened. The log shows a single warning for the whole episode. Replies are written to the UDP source address, so a spoofed source also turns the same budget into a reflector aimed at another host.
- Reasoning: `datagram_received` and `_tcp_client` compare only the global counters. `proxy_endpoints` records the peer for PROXYv2 and policy, and that address is never used as a quota key. The connection-limit tests pin the global cap; they never present two sources.

### 2. One TCP connection can spin the event loop with zero-length frames

- Reach: hostile
- Confidence: sure
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:537-543` and `334-335`
- What is wrong: A 2-byte length of 0 is a complete frame. `readexactly(0)` returns at once, `resolve` returns immediately because `len(wire) < 12`, and the idle `wait_for` never expires while frames keep arriving. There is no per-connection query cap.
- Scenario: A client that already holds one of the 128 slots writes a stream of `\x00\x00`.
- Consequence: That task stays runnable forever and the single event loop spends its time on it. Other UDP, TCP, DoT, and observer work runs only in the gaps between those frames. The slot is not freed.
- Reasoning: The idle timer wraps each `readexactly`, and a zero-length read completes. The loop then calls `resolve` and repeats. Cleanup in `finally` runs only when a read actually fails.

### 3. A non-zero opcode skips the cheap reject path and the record cap

- Reach: hostile
- Confidence: sure
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:331-338`
- What is wrong: After the 12-byte and QR checks, any non-zero opcode is forwarded as-is. `MAX_QUERY_RRS`, `dnswire.parse`, and the module never see it. The comment on `resolve` says a hostile packet costs a constant and that this happens before a parse. That is true for a short header, a QR=1 packet, a `qdcount` other than 1, and more than 8 other RRs. It is false for opcode 1-15.
- Scenario: A UDP client sets opcode to anything but 0 and sends up to a full UDP datagram (the 8-RR ceiling is not applied). The proxy opens an upstream socket and waits up to `--timeout`.
- Consequence: Those packets occupy the shared inflight table the same way a real recursive query does, and Unbound is asked to parse a payload the proxy refused to bound. A name that DNSBL would have answered locally is not filtered on this path, because the module is not called.
- Reasoning: The branch is `return await forward(wire)` with the original bytes. Local block answers are the path that does not hold a slot; this branch always waits.

### 4. Module work on a query has no deadline and runs on the only serving thread

- Reach: hostile
- Confidence: likely
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:321-325` and `357-376`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:5329-5344` and `3396-3408`
- What is wrong: `_operate` calls `module.operate` synchronously. The event loop does not read sockets, fire the upstream timeout, or run the SIGTERM handler until that call returns. `_regex_timed_search` runs `pattern.search` to completion and only then returns the elapsed time; its docstring says no timeout is attempted because a match cannot be interrupted. With `time.thread_time` (present on FreeBSD) the pattern is evicted after that first over-ceiling match. Without it, `_regex_should_evict` waits for `REGEX_PERF_STRIKES` (2) consecutive slow matches, so the stall happens twice. Separately, if the log queue was never started, `_log_entry_direct` runs `time.sleep(0.25)` up to four times on the caller for every failed append.
- Scenario: A client sends a name that hits a pattern the load-time gate still admitted, or (supported misconfiguration) `/var/log/pfblockerng` is unusable so every block log takes the sleep fallback.
- Consequence: Every listener stalls for the whole match. A multi-second match overlaps the rc script's SIGKILL at 5s (`pfblockerng.inc:4087-4091`), so a restart during that query kills the process inside the match. The sleep fallback stalls the same thread for about a second per log line.
- What would settle it: Time a query against a pattern the static gate accepts and confirm other clients' datagrams are not read until the match returns. The no-deadline call itself is sure; the unbounded match depends on the gate admitting one.
- Reasoning: asyncio only switches tasks at `await`. `operate` and `time.sleep` do not await. Unbound used to run this on one worker among several; here it is the process.

### 5. The observer socket is authenticated only by the mode bits, and those bits are applied after bind

- Reach: hostile
- Confidence: sure for same-uid injection and path theft; likely for the pre-chmod window
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433-456` and `420-431`; `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:80-94`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3918-3942`
- What is wrong: `bind` then `os.chmod(path, 0o600)`. The inode is created as `0777 & ~umask` and there is no `fchmod` and no peer-credential check on `datagram_received`. After chmod, any process with the owner's uid can `sendto` the path or `unlink` it and bind its own socket. The proxy keeps the old fd and never notices the path moved. The receiver will log whatever JSON passes `_upstream_report`.
- Scenario: The package drops to `unbound` before `serve_observer` (`pfb_dns_proxy.py:734-747`, `pfblockerng.inc:4061`) and the working directory is `/var/unbound`, which that user can write. Another process as `unbound` either sends `{"client","qname","qtype","flags","opts"}` shaped as an NXRA or EDE block, or replaces `pfb_upstream.sock` and reads what Unbound sends. On a restart, a different uid that can see the directory can `sendto` during the gap if the daemon umask is 022 (the socket is briefly mode 0755). A start without `--user` (the CLI default) does the chmod as root, so an `unbound`-owned directory plus a symlink swapped in before `chmod` makes root `chmod` the link target to 0600 (`os.chmod` follows symlinks).
- Consequence: Same-uid process forges upstream-block rows (any client address, any qname, EDE extra-text up to 4 KiB) and increments the Upstream counter, or it receives every forwarded client address and qname while the proxy silently stops classifying. Other local users get that injection only in the chmod window. Root's chmod of an arbitrary target is the no-`--user` case.
- What would settle the window: the umask of `daemon`/`pfb_python.sh` on pfSense and whether `/var/unbound` is traversable by others. The same-uid hole does not depend on umask.
- Reasoning: `_upstream_report` checks shape and size, then `inplace_cb_query_response` logs when `pfb["forwarding"]` is on. Nothing checks the sender. `S_ISSOCK` plus `unlink` only runs at startup, so a later replacement is invisible. Tests check the mode after `serve_observer` returns and accept a report from the test process itself.

### 6. Oversized observer reports and a full socket drop upstream-block detection with no signal

- Reach: supported
- Confidence: sure
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:84-94`
- What is wrong: The observer hex-encodes every EDNS option with no cap, `sendto`s one datagram, and swallows every `OSError` (buffer full, message too big). The only warning is for some other exception, once.
- Scenario: Upstream responses arrive faster than the proxy drains `pfb_upstream.sock`, or one report is larger than the unix datagram limit.
- Consequence: Those upstream blocks are not logged and the Upstream counter does not move. The proxy keeps answering. The operator gets no line after the socket is full.
- Reasoning: `setblocking(False)` is what keeps Unbound's answer from waiting, and the `OSError` handler is `pass`. The proxy's `MAX_REPORT_*` caps run only after a datagram has already been received and `json.loads`'d.

### 7. Stopping the service can SIGKILL the process inside deinit

- Reach: supported
- Confidence: likely
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:487-503` and `759-762`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3966-4027` and `2975-2988`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4067-4091`
- What is wrong: `stop` closes listeners and cancels only `self._tasks` (UDP query tasks). TCP/DoT handlers are the server's tasks; a handler blocked in `_TcpUpstream`'s read is not cancelled there. `shutdown` then runs `deinit` on the event-loop thread: up to four `join(timeout=5)` calls, and `_db_close` takes `_db_lock` which `_db_run` holds across the sqlite connect. The rc script sends SIGKILL 5s after SIGTERM.
- Scenario: Operator or apply restarts the proxy while a DB worker is inside `_db_connect` / `commit` (see candidate 8) or a watcher does not leave its wait, or a TCP client still has an upstream read in flight. `thread.join` and the lock acquire do not await, so the upstream timer does not advance during them either.
- Consequence: The process is killed mid-`deinit`. The sqlite close under `_db_lock` may not run. The observer unlink may not run. `daemon -r` starts a new process against that leftover state.
- What would settle it: A stop with the DB file locked by another writer, and whether the child is still alive at tick 5.
- Reasoning: Signal handlers installed by `add_signal_handler` run only when the loop is polling. A blocking join on that thread postpones them. The KILL is unconditional at 5s. Healthy watchers join immediately, so this is the stuck-worker case, not every restart.

### 8. sqlite connect waits up to 100000 seconds while holding the DB lock

- Reach: supported
- Confidence: sure
- Where: `src/usr/local/pkg/pfblockerng/pfb_unbound.py:2941-2951` and `2975-2988`
- What is wrong: `sqlite3.connect(..., timeout=100000)` uses seconds (Python's sqlite3 API). The same number is passed to `PRAGMA busy_timeout`, which is milliseconds, so the two waits are 100000s and 100s. `_db_run` holds `_db_lock` for the whole connect, work, and commit.
- Scenario: Another pfBlocker writer holds `pfb_py_dnsbl.sqlite` when the worker first connects, or when a dead connection is reopened. `boot` runs `init_standard` on the serving thread before `add_signal_handler`.
- Consequence: That connect does not return for up to 100000 seconds. On the boot path the proxy has not listened yet and the TERM handler is not installed (the default SIGTERM still kills the process). On the worker path, counter updates stall and a concurrent `deinit` blocks the event loop on `_db_lock` until the connect returns or candidate 7's SIGKILL lands.
- Reasoning: The call and the lock scope are in `_db_run`. The query path uses `put_nowait` once the worker exists, so a live server does not take this wait on each query. The connect still sits on a thread the proxy started.

### 9. `--timeout inf` waits forever; `--timeout` below zero fails every forward immediately

- Reach: supported
- Confidence: sure
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678` and `613-626`; CPython `asyncio.timeouts.timeout` (`loop.time() + delay`)
- What is wrong: `type=float` accepts `inf`, `nan`, and negative values. Nothing requires a finite positive bound. `wait_for` treats `timeout <= 0` as an immediate `TimeoutError`. `timeout(inf)` schedules the deadline at `inf`, which does not fire.
- Scenario: The process is started with `--timeout inf` or `--timeout 0` (the package rc does not pass `--timeout`, so the default 5s holds there).
- Consequence: `inf` parks every forwarded query, its UDP socket, and its inflight slot until the peer answers. A non-positive value SERVFAILs every forwarded query and leaves local block answers working. `nan` is the same family (`time() + nan` is `nan`, and `nan <= now` is false); whether `call_at(nan)` ever fires was not executed.
- Reasoning: `_forward_udp` and `_TcpUpstream` pass `self.timeout` straight into `wait_for`. The idle and handshake limits are separate constants and stay finite.

### 10. UDP answers the proxy builds are not cut to the client's buffer

- Reach: supported
- Confidence: sure the check is absent; likely it is observable on SafeSearch
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:256-260`, `384-404`, `583-584`; `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:123-125`
- What is wrong: `_answer` and the CNAME chase encode a full message and `sendto` it. The client's EDNS UDP size is not read. `TC` is not set. `make_opt` always advertises 1232 on the proxy's own replies.
- Scenario: A UDP client with a 512-byte payload (no EDNS, or a smaller EDNS) hits SafeSearch CNAME redirect. The chase asks Unbound with a 1232-byte OPT and appends those answers to the planted CNAME.
- Consequence: The datagram can be larger than the client asked for, with no truncation bit to push it to TCP. On a path or stub that drops it, the client waits until its own timeout and gets nothing.
- Reasoning: `_send` returns `relay` unchanged for an untouched Unbound reply (Unbound already sized that one) and returns `_answer` for anything the module or the chase rebuilt. No length test sits between `_answer` and `sendto`.

### 11. A client that stops reading is an unhandled task exception

- Reach: supported
- Confidence: sure
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:544-548`
- What is wrong: `await asyncio.wait_for(writer.drain(), TCP_IDLE_TIMEOUT)` sits outside the `except` that covers the reads (`IncompleteReadError`, `TimeoutError`, `OSError`). A drain timeout raises `TimeoutError`, which is not an `OSError`. Handshake timeout is `ConnectionAbortedError` and is caught; this one is not.
- Scenario: The TCP or DoT client fills its window and stops reading, which is the case the comment on that line describes.
- Consequence: `finally` still closes the writer, the upstream socket, and the slot. asyncio then logs the handler task as failed, with a traceback, for a condition the proxy means to treat as a normal drop.
- Reasoning: The read loop's `except` does not wrap the drain. `_tcp_client` is not started via `spawn`, so `_task_done` is not the logger; the server's task logger is. `test_a_tcp_client_that_stops_reading` checks that the connection closes and does not check the task error.

### 12. `decisiondb_max` of 0 stores every name for the life of the process

- Reach: supported
- Confidence: sure
- Where: `src/usr/local/pkg/pfblockerng/pfb_unbound.py:1692-1693` and `6481-6512`; the ini writer caps the setting at 5000000 and still allows 0 (`pfblockerng_apply.inc` writes `min(5000000, value)`, and `"0"` is a digit string)
- What is wrong: The comment and `_LruCache.__setitem__` agree that `maxsize <= 0` never evicts (`if 0 < self.maxsize`). The default in code is 10000.
- Scenario: The ini sets `decisiondb_max` to 0. Clients query distinct names for as long as the process runs (the package expects it to stay up across list reloads).
- Consequence: `decisionDB` keeps a `Decision` per name until exit. Memory grows with the number of distinct qnames. The proxy adds no second cap.
- Reasoning: Eviction is only in `__setitem__` under that comparison. Reload calls `decisionDB.clear()` on a generation swap; a process that is not reloaded does not.

### 13. Without `--user` the proxy serves DNS as root, and the observer chmod runs as root

- Reach: supported
- Confidence: sure
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:149-157` and `723-735`; package start line `pfblockerng.inc:4061` does pass `--user unbound`
- What is wrong: The CLI default is to keep the starting uid. Port 53 is bound first, then the process stays root for `operate`, the observer socket, and every file the module creates. Combined with candidate 5, the chmod of `pfb_upstream.sock` follows a symlink as root if the directory is writable by a lesser user.
- Scenario: An operator runs `pfb_dns_proxy.py` the way the module docstring's example does, with listen addresses and no `--user`.
- Consequence: A query-path bug, or the symlink race on the observer path, runs with root. The shipped rc script does not take this branch.
- Reasoning: `drop_privileges` is called only when `args.user is not None`. `lookup_user` and the setuid errors exit before listen when the name is bad; an omitted flag is not an error.

### 14. A non-local upstream is answered on the client's transaction id alone

- Reach: supported
- Confidence: sure about the check; the production rc pins `--upstream 127.0.0.1:<unbound port>`, so this is the CLI form
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:599-606` and `613-625`
- What is wrong: Each UDP forward uses a new connected socket and accepts the first datagram whose first two bytes equal the query id the client chose. The question name, the QR bit, and the source beyond the connected peer are not checked. The chase id is random; the client query's id is not.
- Scenario: `--upstream` is some other host. The client picks the id. An off-path sender who can spoof that upstream address and guess the proxy's ephemeral port (16 bits) delivers the datagram the proxy will relay or, if the module rewrites it, parse into the client's answer.
- Consequence: That client is given an answer the real upstream did not send. The connected socket stops a packet from any other address, so loopback upstream (the package) does not have an off-path sender.
- Reasoning: `_ReplyCatcher.datagram_received` compares `data[:2]` only. `_forward_udp` passes `remote_addr=upstream`. TCP is serial on one connection and does not compare ids at all; a desynchronised upstream stream is relayed as the next reply (`_TcpUpstream` reads one length-prefixed blob and, when the module leaves it unchanged, `resolve` returns those bytes).

## The walk

Shared actors the whole time: other asyncio tasks on this loop (a second query, the observer datagram, `stop`), the module's daemon threads (db, async I/O, reload, control, query watcher) started from `init_standard`, a second proxy process, Unbound (separate process, same uid after the drop), a LAN or local client, a spoofer of a UDP source address, and the rc script's TERM/KILL timer. The loop is one thread. Counters touched only from the loop (`udp_inflight`, `_clients`, the overload flags) do not race each other: `datagram_received` and the prefix of `_tcp_client` do not await between the check and the increment or `add`. The module threads do run during `operate` whenever the GIL is released, and they run between `MODULE_EVENT_NEW` and `MODULE_EVENT_MODDONE` while `forward` is awaiting. That split is the overlap the module's snapshot generation is written for; the proxy does not add a lock around the two calls.

- Caps, backlog, CLI numbers (`pfb_dns_proxy.py:84-97`, `204-227`, `670-693`). Examined 128, 512, 8 RRs, 30s idle, 10s handshake, 5s upstream, report caps 8 / 8192 hex / 1024, TCP backlog 100. The two connection caps and the idle and handshake timers are enforced where the comments say, and the tests in `test_connection_limits.py` and `test_hostile.py` force the cap and the idle close. They are global (candidate 1). `--timeout` is not required to be a finite positive number (candidate 9). `--port` is any int; an unusable port fails in `bind` and is skipped or exits if none remain. Conclusion: the stated ceilings exist and are not per sender, and the upstream wait can be configured with no ceiling.

- `resolve` (`327-382`). Examined QR drop, opcode, `qdcount`, RR ceiling, parse failure, no-module relay, NEW then await then MODDONE, exception to SERVFAIL. QR=1 and short packets return before `forward` and do not hold the upstream socket; they still consume an inflight slot for the life of the task, which is short. `qdcount != 1` or more than 8 other RRs returns a 12-byte FORMERR without parsing (the hostile tests time this). Opcode is candidate 3. A forwarded name holds the slot until the upstream wait ends, which is candidate 1. Conclusion: the header gate bounds parse cost for ordinary queries; it does not bound opcode packets or who may hold the slots.

- `_chase_cname` (`384-404`). Examined the second `forward` on the same `Forward`. The first UDP socket is closed in `_forward_udp`'s `finally` before the chase opens another, so a chase is a second RTT on the same client slot, not a second slot. TCP reuses `_TcpUpstream`. The chase id is `secrets.randbits(16)`. The assembled answer is candidate 10. An unparseable chase reply raises into `resolve`'s `except` and becomes SERVFAIL. Conclusion: the extra forward is serial and bounded by the same timeout; the bytes sent to the client are not size-capped.

- `_tcp_client`, cap, DoT (`505-554`). Examined check-then-add with no await, peerless writer, `start_tls` after the add, 30s reads, drain, `finally`. The slot is taken before the handshake and released on handshake failure, idle timeout, and reset. DoT over the cap is closed before `start_tls` (tests cover both listeners and a shared cap). Zero-length frames are candidate 2. Drain timeout is candidate 11. `stop` does not track these tasks (candidate 7). Conclusion: the cap itself is race-free on one loop and is released on the failure paths that hit `finally`; it does not bound frame rate or a single source.

- `_UdpServer` and `_forward_udp` (`557-629`). Examined increment before `spawn`, drop at the cap, decrement in `finally` including cancellation, one connected socket per query, id match, `EMFILE` to `None`. Decrement is paired with the increment. At the cap, further datagrams are discarded. The warning latch is candidate 1. Id match is candidate 14. `EMFILE` becomes one SERVFAIL and one "no reply" warning per query; it does not stick the inflight count. Conclusion: the counter does not leak across cancel, and the socket is closed on timeout; the budget and the id check are the holes.

- `_TcpUpstream` (`632-664`). Examined lazy connect, one retry only when the failed attempt was a reused connection, close on timeout and short read, length prefix up to 65535. A fresh connect that fails is not retried. Closing on timeout drops any half-read so the next query cannot reuse a desynchronised buffer; a hostile upstream that writes two messages on a live connection can still make the next read return the previous extra message (candidate 14, TCP half). Two queries on one client connection are serial, so they share one upstream socket. Conclusion: idle close is retried once; the read is bounded by the 16-bit length and the timeout, except when timeout is not finite.

- Observer receive path (`267-291`, `420-456`). Examined JSON limits, `RecursionError`, hex length, `ip_address` on the client field, replace-if-socket, refuse if not a socket, mode 0600, first malformed report logged once. The caps after a successful `json.loads` hold for a datagram that fit in the socket buffer. `json.loads` itself has no size cap other than the datagram the kernel delivered. Sender identity and the chmod window are candidate 5. Conclusion: a datagram that parses is bounded before it reaches the module callback; who may send is not.

- `pfb_upstream_observer.py`. Examined non-blocking `sendto`, `OSError` swallowed, other errors once, `operate` only sets a module state. The answer path does not wait on the proxy. Silent loss is candidate 6. The JSON is whatever is in `edns_opts_back_in_iter`, hex-encoded with no cap, in Unbound's process. Conclusion: Unbound's reply is not delayed; detection fails open when the send fails.

- `drop_privileges` and `serve` (`142-157`, `707-762`). Examined lookup before bind, sockets and TLS context before `setuid`, `setgroups([])` then gid then uid, module boot after the drop, observer after boot, signal handler after listen, `finally` stop then `shutdown`. An unknown user or a refused `setuid` exits before serving. Omitted `--user` is candidate 13. `boot` calls `init_standard` on this thread, which starts the watcher threads and can take the sqlite connect (candidate 8) before the TERM handler exists. Conclusion: the privileged window is the bind plus loading the cert; after a successful drop the rest of the process is that user, and the threads from `init_standard` are in this process.

- `stop` versus `deinit` (`487-503`, `759-762`, module `3966-4027`). Examined UDP task cancel and gather, client writer close, observer unlink, then `module.deinit`. TCP handlers and their upstream sockets are still pending across `deinit` if they are blocked in `forward`. Joins and `_db_lock` run on the loop thread. Overlap with the rc KILL is candidate 7. Conclusion: UDP tasks are finished before `deinit`; TCP upstream waits and the module joins are not bounded by the 5s KILL.

- `dnswire.parse` / names (`dnswire.py:75-77`, `198-293`, `264-293`). Examined backward-only pointers, 127 hops, 255-octet names, 63-octet labels, record-count versus packet size, rdata bounds. A pointer loop cannot form. Client queries additionally die before `parse` when `qdcount != 1` or the other RR count exceeds 8, which is what makes the quadratic pointer chains in `test_hostile.py` return a 12-byte FORMERR. Upstream replies are parsed with only the hop cap and the 16-bit TCP length. Conclusion: a client cannot make `parse` walk an unbounded pointer chain; an upstream reply is bounded by the datagram or the 64 KiB TCP frame.

- `encode` (`299-334`). Examined the 14-bit pointer ceiling (`len(out) < 0x4000`) and the test that a name first written past that offset is not a pointer target. Conclusion: compression does not emit a pointer the codec cannot represent.

- DoT material (`pfsense_dot.py:62-114`). Examined XML from the path the operator passed, base64 cert and key, CA chain that stops on a loop or a missing CA, temp dir from `mkdtemp` (mode 0700) and key files 0600, unlinked when the `with` ends, passphrase callback that raises instead of prompting, TLS 1.2 minimum. This runs as the starting user, before the drop. A corrupt config turns DoT off and leaves plain DNS up. The context is `ssl.SSLContext(PROTOCOL_TLS_SERVER)` plus `minimum_version`, not `create_default_context`, so Python's default cipher string and `OP_NO_COMPRESSION` are not applied here. What would settle that: the cipher list and options on pfSense's OpenSSL. Conclusion: the key file does not outlive a normal return, and a passphrase cannot block the daemon on a prompt; the context's extra hardening flags were not confirmed against `create_default_context`.

- `proxyv2.header` and `proxy_endpoints` (`proxyv2.py:12-19`, `pfb_dns_proxy.py:163-176`). Examined mapped-v4 folded to v4, scope id stripped, family mismatch replaced with the unspecified address of the client's family. The address comes from the kernel peer, then Unbound is told that address. UDP source spoofing therefore becomes the client address for logs, group-policy bypass, and PROXYv2 (candidate 1's reflector note). A client cannot put a different address in the header by writing bytes into the query. Conclusion: the header matches the peer the kernel reported; it does not authenticate that peer.

- Shim (`unbound_shim.py:346-367`, `437-481`). Examined one process-global callback per kind, exceptions logged and swallowed, `chdir` to the module dir, `uninstall` restoring builtins and not the cwd. `pfb_unbound.py` does not call `chdir`. `storeQueryInCache` is a no-op that returns true, so the module's SafeSearch path takes `MODULE_RESTART_NEXT` and the proxy chases. Callbacks cannot keep a query from being answered. Conclusion: install/uninstall is paired around `boot`/`shutdown`; a callback failure does not stick a slot.

- Module threads, regex, LRU, sqlite, query callback (`pfb_unbound.py` as cited above and `3918-3945`, `7387-7701`). Examined watcher threads versus the single `operate` caller, `_LruCache` lock when `mod_threading` is true, `decisiondb_max`, `put_nowait` on the db and log queues (5000, drop when full), `inplace_cb_query_response` as log-and-count only. The callback does not change the live answer. Queue drops do not block the loop. The unbounded cache is candidate 12. `_regex_timed_search` (`5329-5344`) measures `pattern.search` and returns only after it finishes; that and the sleep fallback are candidate 4. The sqlite wait is candidate 8. Conclusion: the queues the query path uses once the workers are up are bounded and non-blocking; the cache bound is optional; the match and the connect are not bounded in a way the loop can survive.

- Package lifecycle (`pfblockerng.inc:4001-4105`). Examined listen addresses (resolver addresses except loopback and link-local, then loopback is added again), `--user unbound`, upstream on `127.0.0.1`, `--dot` only when the saved resolver had SSL, stop timer TERM at 0 / KILL at 5 / give up at 7, and a pid signalled only when its args contain `pfb_dns_proxy`. That is the production shape behind candidates 1, 5, 7, and 13. Conclusion: the shipped service is LAN-facing, drops uid, and will SIGKILL a stop that is still inside `deinit`.

- Tests. `test_connection_limits.py` forces the shared cap, the handshake holding a slot, reuse after close, and one warning per burst; it does not offer a second source or a zero-length frame. `test_hostile.py` forces pointer cost, the RR cap, 4 inflight with a silent upstream (the other 6 really are dropped), `EMFILE`, a stalled reader, and a wrong UDP id. The inflight test sends all ten datagrams before it awaits, so the overlap is forced. `test_no_module.py` repeats the caps with no module. `test_upstream_observer.py` checks mode 0600 after the call returns, stale-socket replacement, and that a malformed report is ignored; the sender is the test process, the same uid. `test_privilege_drop.py` checks the uid change around bind. `test_integration_unbound.py` `udp_concurrent` / `tcp_concurrent` write every query before reading replies, with a slow authoritative server, so the two-client Group Policy case does overlap the wait. `hang_guard.py` is a per-test `SIGALRM` only. Conclusion: the tests that claim an overlap generally force it; they do not cover one source against the global cap, zero-length frames, opcode cost, the chmod window, `timeout=inf`, or stop versus KILL.

## Outside my area

- `pfb_unbound.py:1751-1758` says the control file is mode 0640 root:unbound and that this is what authorises a command. I did not check whether the `unbound` user can replace that file because it owns the directory.
- Whether a particular qname is blocked, and the SafeSearch and Group Policy decision tables, beyond the client address and the NEW/MODDONE split traced above.

## Not checked

- No test run and no live socket. The zero-length frame, `timeout=inf`, and the chmod window were read, not executed.
- pfSense's default umask for this daemon and the mode of `/var/unbound` on a real install.
- Unbound's `ip-ratelimit` once the peer is PROXYv2 (would say whether the forward path has a second, per-address ceiling inside Unbound).
- `call_at(nan)` for `--timeout nan`.
- A concrete regex that passes the load-time gate and still runs for seconds.
