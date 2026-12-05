# Limits review (area `limits`, run 3)

Checkout `pfb-3517` at `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Python DNS proxy only. Pre-walk: `out9-grok/3/prewalk-limits.md` from [Prewalk limits area](t3-thread://v2/b432a8c5-0413-4028-8c04-7d343097874c/thread:delegated-task:command%3Amcp%3A7bbdd4c2-fe67-4137-aeb3-96d62b1d5104%3Adelegate-task%3Af7a2d501-b0db-49fb-ae5f-15813e0df0b2). Own search first; the list caught the service command line, the regex timer, and the concurrent test helpers.

Actors that can overlap this process: other asyncio tasks on the one loop (including the same handler entered again for the next frame); the module's daemon threads (reload, control, query, db, async I/O); Unbound, as a separate process, via the upstream sockets and `pfb_upstream.sock`; a second proxy; a local user; a remote DNS client; the operator via CLI and `pfb_unbound.ini`.

## Candidates

### 1. One TCP or DoT client can run the event loop without yielding

- Reach: `hostile`. Confidence: `sure`.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:537` (`_tcp_client` read/resolve loop). Also `resolve` at `:334` and `:358`.
- Scenario: a client that has completed the TCP handshake (or the DoT handshake) writes a stream of length prefixes of 0 (`\x00\x00`), or of 12-byte headers that `resolve` answers locally (QR=0, opcode 0, `qdcount != 1`, or a name the module finishes without forwarding). `StreamReader.readexactly` returns immediately when the bytes are already buffered (`n == 0` returns `b''` with no wait). `asyncio.wait_for` around that, with `TCP_IDLE_TIMEOUT` 30, enters `asyncio.timeout` and awaits a coroutine that itself never waits, so control never returns to the loop. A `None` reply skips `drain`. `StreamWriter.drain` also returns without waiting while the write buffer is under the high-water mark, so a stream of tiny FORMERR or block answers behaves the same until that buffer fills.
- Consequence: no other TCP/DoT client, UDP datagram, observer report, or timeout callback runs until this handler has consumed the buffered frames. The reader pauses only after the buffer exceeds `2 * limit` (128 KiB with the default 64 KiB `StreamReader`). A sender that keeps the kernel buffer full gets another such burst on the next read. In-flight Unbound waits run long because their deadlines are late, so UDP slots stay taken past `--timeout`. Every client sees the stall.
- Reasoning: CPython 3.13 `asyncio/streams.py` `readexactly` and `_drain_helper` (returns at once when not paused). The proxy loop is the code cited above. `resolve` awaits only when it forwards. Zero-length frames never forward and never write.

### 2. The UDP and TCP caps are one global budget

- Reach: `hostile`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:89` (`MAX_UDP_INFLIGHT` 512), `:90` (`MAX_TCP_CLIENTS` 128), `:523` (the cap check), `:565` (UDP drop). DoT uses the same `Frontend._clients` (`serve` at `:743`).
- Scenario: one host opens 128 TCP or DoT connections and holds them (idle until the 30 s read deadline, a handshake until 10 s, or a query every few seconds so the idle timer never wins). Or it sends 512 UDP queries that `resolve` forwards and Unbound does not answer before `--timeout` (default 5 s), including opcode ≠ 0, which is forwarded at `:337` before the 8-RR cap. Each of those holds `udp_inflight` and, on the forward path, its own connected UDP socket plus the datagram (up to the UDP maximum, about 64 KiB).
- Consequence: every other client's UDP queries are dropped until the attacker's 512 drain, and every other TCP or DoT connection is closed at accept. Filling the TCP cap takes DoT down with it. A spoofed UDP source is also where a locally built answer is sent, so the same sender can reflect block/FORMERR/SERVFAIL replies at a victim. There is no per-address cap, rate, or byte budget. 512 count slots are not 512 equal costs: the extreme is on the order of 512 sockets and tens of megabytes of query bytes, all chargeable to one party.
- Reasoning: the counters are process-global. Nothing in `datagram_received` or `_tcp_client` keys them by peer. Tests (`test_hostile.py`, `test_connection_limits.py`) show the cap fires; they do not show a second party still being served while one party sits on the cap.

### 3. A list reload, or one non-interruptible regex match, stalls every client

- Reach: `default` for a reload; `hostile` for the regex. Confidence: `sure` that the loop cannot run during that Python; `suspicion` on how long a real list build takes (not timed).
- Where: `src/usr/local/pkg/pfblockerng/pfb_unbound.py:2246` (reload watcher thread), `:5329` (`_regex_timed_search`), and the proxy's synchronous `module.operate` at `pfb_dns_proxy.py:321`.
- Scenario: the watcher thread runs `rebuild_and_swap` in Python while clients are in flight. Separately, a query whose name reaches `regexDB` calls `pattern.search` on the asyncio thread. The timer records CPU time and can evict the pattern only after `search` returns. The function's own text says no timeout is attempted because a match cannot be interrupted.
- Consequence: the proxy has no second thread that can read sockets or fire deadlines while that Python holds the GIL. Unbound's C workers could keep resolving during a Python rebuild; this process cannot. Clients get silence for the length of the build or the match, then a burst of late SERVFAILs or answers. A pattern that the static scanner let through, or a first hit that is merely slow, freezes DNS for everyone, and candidate 1 lets one connection deliver those queries back to back.
- Reasoning: `init_standard` starts the watcher as a daemon thread (`:2246`). `operate` captures `_snapshot` and calls `evaluate_domain`, which loops `regex_db` (`:6991`). Eviction is after the search. The proxy never wraps `operate` in `wait_for`.

### 4. `--timeout` accepts `inf` and `nan`

- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:678` (`type=float`, no finite check) and `:625` (`asyncio.wait_for(..., timeout)` in `_forward_udp`; the same value is the TCP upstream deadline at `:653`).
- Scenario: the process is started with `--timeout inf` or `--timeout nan`. The shipped rc line does not pass `--timeout` (default 5). `float()` accepts both spellings.
- Consequence: `inf` never fires. A forwarded query whose upstream stays silent holds a UDP slot and a socket, or a TCP client slot, until the process exits. 512 such UDP queries (candidate 2) stick permanently. `nan` does not become a deadline: on Python 3.13 the event loop raises `ValueError: cannot convert float NaN to integer` inside `selector.select` and the process dies. The supervisor restarts it (`daemon -R 5` in `pfblockerng.inc`), so the box crash-loops on the next forwarded query. Observed here with `asyncio.wait_for` on 3.13; the proxy requires 3.11+, whose `wait_for` uses `asyncio.timeout` the same way.
- What would settle the 3.11 spelling: the same one-liner on the interpreter pfSense ships. The crash is in the selector, not in proxy code that changed between 3.11 and 3.13.

### 5. The default is to stay root and then execute the module directory

- Reach: `supported`. Confidence: `sure` for the control flow. The identity of who can write `/var/unbound` is the layout this code describes (Unbound's chroot, observer and module both relative to it), not a live `ls`.
- Where: `pfb_dns_proxy.py:19` and `:734` (drop only when `--user` is set), `unbound_shim.py:449` (`chdir` + `exec_module` of `module_dir/pfb_unbound.py`). The docstring command at `pfb_dns_proxy.py:6` omits `--user`. `pfblockerng.inc:4061` does pass `--user unbound`.
- Scenario: an operator, or the documented command, starts the proxy as root without `--user`. Before that, anything that can write `pfb_unbound.py` in `--module-dir` (the account Unbound already uses inside that directory) replaces the file.
- Consequence: the next start runs that file as root, including the watcher threads, which then create files in the chroot as root. The service unit is not on this path; the program default and the documented command are.

### 6. Legacy DNS-TXT control is authorized only by the peer address

- Reach: `supported` (both switches default off). Confidence: `sure` for a local sender to the loopback listener; `suspicion` for a remote packet that merely claims source `127.0.0.1` (host martian filtering not checked).
- Where: `pfb_dns_proxy.py:530` (peer address becomes `client_ip`), `pfb_unbound.py:7487` (the only check), `:3733` (`pfb_apply_control_command`, no second check).
- Scenario: `python_control` and `python_control_legacy` are true in `pfb_unbound.ini`. Any local user sends one UDP TXT query to `127.0.0.1:53` (the rc script always adds loopback) for `python_control.disable`, or `python_control.addbypass.<ip>`. `get_q_name_qstate` strips the trailing dot; the labels are the command. The proxy copies the UDP peer into the qstate and `operate` compares it to `127.0.0.1`, `::1`, and `::ffff:127.0.0.1`.
- Consequence: `pfb["python_blacklist"]` is set false, or `gpListDB` gains a bypass, for up to an hour if a duration label is present. The attacker does not need the TXT answer and does not need the root-owned control file. A completed TCP handshake to loopback would be the same local user; UDP needs no handshake.
- What would settle the remote case: whether this host delivers a UDP datagram with source `127.0.0.1` that arrived on a non-loopback listener.

### 7. A second proxy takes the observer socket; the first keeps serving blind

- Reach: `latent`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:433` (`serve_observer`: `lstat`, `unlink`, `bind`).
- Scenario: two processes with the same `--module-dir` and different listen ports (the rc helper stops a survivor before starting the service; nothing in the Python does). The second sees a socket, unlinks the path, and binds a new inode. The first's fd still refers to the old inode. Unbound's `sendto("pfb_upstream.sock")` follows the path.
- Consequence: upstream-block reports go to the second process. The one that is actually answering clients stops logging them and stops incrementing the Upstream counter, with no error after the initial bind.

### 8. The observer socket is created world-reachable under the current umask, then chmod'd

- Reach: `hostile`. Confidence: `suspicion`.
- Where: `pfb_dns_proxy.py:445` (`bind` then `chmod 0o600`). No `umask` call.
- Scenario: between `bind` and `chmod` the directory entry exists with mode `0o777 & ~umask`. A local user who has write permission on that inode `sendto`s one JSON report.
- Consequence: `relay_upstream_response` runs `inplace_cb_query_response`. That callback (`pfb_unbound.py:3918`) is observe-and-log only: it does not change `pfb["forwarding"]`. It does append a DNSBL-python CSV row via `_log_upstream_block` (`:3291`) and increments the Upstream counter. `_log_text` / `_csv_row` fold CR/LF, so this is a forged but well-formed log line, not a second log line injected by a newline. The proxy docstring (`pfb_dns_proxy.py:34`) says the forwarding gate is updated here; the callback does not do that.
- What would settle it: the umask of the supervised process. `022` yields `0755`, which is not writable by group or other, so the window grants nothing. `002` or `000` grants the write.

### 9. `decisionDB` with `maxsize <= 0` never evicts

- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_unbound.py:6484` (`_LruCache`: `maxsize <= 0` keeps every key) and `:1915` (`decisiondb_max` from the ini via `getint`, which accepts 0 and negative). Default at `:1693` is 10000.
- Scenario: the ini sets `decisiondb_max` to 0 or below. Clients query distinct names. `operate` inserts a `Decision` per name (`:6465`).
- Consequence: the proxy process, which is what now hosts this cache, grows by one entry per distinct name until a reload `clear()` or exit. The growth is whatever the client chooses to ask. Default 10000 does bound it.

## Walk

Shared state and entry points. "Sound" means the code that was read closes the case.

**UDP inflight (`pfb_dns_proxy.py:565`).** `datagram_received` checks, increments, and `spawn`s with no `await` between them. Only the asyncio thread writes `udp_inflight`; the module threads do not. Overload drops do not increment. `_handle`'s `finally` decrements on success, exception, and cancellation. Sound against a lost update. The budget itself is candidate 2. A datagram is charged even when `resolve` then drops it as a response or FORMERR; those finish quickly, so they do not stick. Forwarded queries stick for `--timeout`.

**TCP/DoT slots (`:515`).** The cap check and `_clients.add` happen before any `await`, so two handlers cannot both pass a full set. Handshake (`start_tls`, 10 s) is after the add, so it holds the slot, as the comment says. Peer-less accepts close without taking a slot. Turned-away writers are closed without a read and without an upstream socket. The last close clears `tcp_overloaded`. Sound as an atomic count. Global, and shared by every listener and by DoT: candidate 2. The handler is not in `_tasks`.

**Per-query UDP upstream (`:613`).** One connected datagram socket per forward, closed in `finally`. `OSError` on create returns `None` (SERVFAIL, one warning from the caller). Replies must match the first two bytes and come from the connected peer; shorter or other-id datagrams are ignored until the deadline (`_ReplyCatcher`). Sound for off-path injection. ID entropy is the client's, but demux is the socket, not the id. No byte cap: the kernel delivers up to a UDP maximum and the slot holds it (candidate 2).

**Per-connection TCP upstream (`:632`).** Opened lazily, PROXYv2 header once, then framed queries. Failure of a reused connection retries once; a failure of the fresh connection returns `None` and closes. A timed-out read closes, so the next query cannot consume a stale frame. At most two attempts. Sound. Serial with the client handler, so two queries do not share it. Each client connection is a new upstream TCP connection: a churn of short connections produces that many sockets (the cap bounds concurrency, not the connect rate). TIME_WAIT on the upstream side was not measured.

**Timeouts.** Idle read and `drain` use 30 s (`:85`, `:539`, `:546`). DoT handshake uses 10 s (`:536`). Upstream uses `args.timeout`. `TimeoutError` is an `OSError` on 3.11+, so the outer `except OSError` covers a drain timeout. Sound for the constants. The CLI value is candidate 4. `operate` has no deadline (candidate 3).

**TCP length (`:539`).** The prefix is a `uint16`, so one frame is at most 65535 bytes. `readexactly` is allowed to exceed the 64 KiB stream limit and will not deadlock on pause (CPython resumes in `_wait_for_data`). Not an unbounded read. The missing yield while draining a buffer of small frames is candidate 1. Upstream TCP has the same 64 KiB frame cap (`:653`).

**Event loop as the shared CPU.** Local answers, FORMERR, drops, `dnswire.parse`, `json.loads` of an observer datagram, and `operate` all run on it. UDP gives the loop a turn per datagram because `datagram_received` returns. One TCP connection does not (candidate 1). Observer bursts are kernel-queued and then handled synchronously; each is bounded by what `sendto` could deliver, and the sender is Unbound (or candidate 8).

**Module snapshot, memo, threads.** `operate` on `MODULE_EVENT_NEW` and again on `MODDONE` each capture `_snapshot` (`pfb_unbound.py:7526`). A reload between the proxy's `await forward` and the second call evaluates the CNAME chain on a newer generation. That split is the same NEW/MODDONE gap Unbound already had; within one `operate` call the captured ref is stable. `decisionDB` updates take `_LruCache`'s lock when `mod_threading` is true (import of `threading` succeeds, so it is). Default size 10000. Size `<= 0` is candidate 9. In-place mutation of a `Decision` happens after the lock is released; with one query thread the other writer is `clear()` on reload, which drops the dict entry and leaves the object the query already holds. Sound. `pfb_async` / db / log queues use `put_nowait` and drop when full (`:523`, `:3169`), so a saturated queue does not block the loop. If the worker failed to start, `pfb_async` runs the job inline and would block the loop; init logs that and continues. Watcher `join` in `deinit` is 5 s (`:3973`). GIL vs the watcher is candidate 3.

**`resolve` header gate (`:334`).** Under 12 bytes or QR=1: drop, no answer. Opcode ≠ 0: forward the raw bytes (cost is a slot, not a constant; folded into candidate 2). Otherwise `qdcount` must be 1 and other RRs ≤ 8 before `parse`. Pointer chains that do get parsed stop at 127 backward hops (`dnswire.py:224`) and 255 octets. The record-count check (`dnswire.py:269`) rejects counts the packet cannot hold. Client packets that reach `parse` are small. Upstream replies are parsed with only that size check (a 64 KiB TCP reply can be thousands of RRs) and that parse blocks the loop; bounded by the frame, not by `MAX_QUERY_RRS`. CNAME chase is one extra forward (`:384`); a second `RESTART_NEXT` becomes SERVFAIL because the returned state is not `MODULE_FINISHED` handling a further restart — the code returns the MODDONE state and the caller treats another restart as an error only if it is not `FINISHED`. A module that returns `RESTART_NEXT` again falls through `_send` with whatever message MODDONE left. I did not find a second chase loop. Sound as a bound. An unparseable chase reply raises `WireError` out of `_chase_cname` into `resolve`'s `except Exception` and becomes SERVFAIL (the planted CNAME is not returned). Noted under outside area.

**Observer report parse (`:267`).** `json.loads` then caps: qname ≤ 1024, 8 options, 8192 hex digits, u16 codes, `ip_address` when client is non-empty. `RecursionError` is caught. Retained state is bounded. The datagram is fully parsed before the caps; size is whatever the unix socket accepted. `bytes.fromhex` rejects bad hex. First malformed report is logged, later ones are silent (`:427`). Forged-but-valid reports: candidate 8. `query_info` does not encode the name until a property read; a name that cannot be wired raises inside the callback, which is caught in `fire_query_response`.

**Observer socket lifecycle.** Non-socket at the path: `EEXIST`, left in place (`:442`). Symlink: `lstat` does not follow, so it is not `S_ISSOCK` and is not unlinked. Stale socket: unlinked and replaced. `chmod` after `bind`: candidate 8. Second process: candidate 7. Created after the privilege drop, so the owner is the uid the proxy became, mode `0600`. The comment says that uid is Unbound's. That is true for the rc line (`--user unbound`). A different `--user` makes the socket unwritable by Unbound; the observer's `sendto` hits `OSError` and drops the report (`pfb_upstream_observer.py:93`), and the proxy logs nothing further. Upstream-block detection is then off while DNS still works. The observer socket is non-blocking, so a full buffer does not stall Unbound's answer path.

**PROXYv2 and client identity.** `proxy_endpoints` (`:170`) strips a zone id, maps IPv4-mapped IPv6 to IPv4, and rewrites a mismatched local address to the unspecified address of the client's family. `proxyv2.header` refuses mixed families. `socket.create_server` sets `IPV6_V6ONLY` when `dualstack_ipv6` is left false (Python 3.13 `socket.py`), so a remote client should not appear as a mapped address on an IPv6 listener. The address Unbound's ACL and the module's group-policy bypass see is this peer address. TCP proves it. UDP does not. Off-path, the answer goes to the forged source (candidate 2), so the sender does not receive a bypassed resolution. Legacy control does not need the answer: candidate 6.

**Privilege drop (`:149`).** Unknown user fails before `bind`. Order is `setgroups([])`, `setgid(pw_gid)`, `setuid`. Failure closes the listening sockets and exits 1. Primary gid comes from the passwd entry; supplementary groups are cleared on purpose. Sound for dropping root. The default of not dropping is candidate 5. No chroot. The listening fds stay open across the drop, which is what makes port 53 work.

**DoT material (`pfsense_dot.py`).** `config.xml` is parsed as the box file the comment says it is. Cert and key are base64, chain walk stops on a repeated `caref`. Port falls back to 853 when the text is not a port. PEMs are written `O_EXCL` `0600` in a `TemporaryDirectory` (mkdtemp is `0700`) and the directory is removed on every exit, including a passphrase refusal. TLS 1.2 minimum. The key bytes stay in the `SSLContext` for the process lifetime, which a TLS server has to keep. No renegotiation flag is set; whether OpenSSL still accepts a client renegotiation on 1.2 was not checked (not checked).

**`stop` (`:487`).** Servers and UDP transports close. UDP tasks are cancelled and awaited, so their slots drain. Client writers are closed but those handlers are not in `_tasks` and are not awaited. They sit in `await forward` until `serve` returns and `asyncio.run` cancels remaining tasks. `CancelledError` is a `BaseException`, so `resolve` does not swallow it; the handler `finally` closes the upstream socket. `deinit` runs on the loop thread after `stop` returns, so it cannot overlap a synchronous `operate`. Watcher joins are bounded. Sound. A TCP handler can still be inside `operate` only if `stop` itself were called from that thread mid-`operate`, which it is not.

**Bind.** Per-address failure is skipped; exit 1 only when no UDP+TCP listener bound (`:730`). Backlog 100 (`:213`). Sockets closed if boot or drop fails. UDP is bound before the module loads so datagrams queue in the kernel. Sound. The accept path still completes handshakes after the app cap is full and then the handler closes them; the cap does not push back on the SYN rate.

**dnswire encode.** Compression offsets are recorded only while `len(out) < 0x4000` (`dnswire.py:321`). Names in rdata of the listed types are expanded, not re-compressed. `rr_from_text` / `shlex` run on strings the module built, not on raw client bytes. Label length is checked after UTF-8 encoding; one code point is at most 4 bytes. Sound.

**Tests read, not treated as proof.** `test_hostile.py` times a single `resolve` of pointer bombs and FORMERR (under 50 ms) and forces the UDP cap by sending 10 datagrams with no `await` before sleeping for the silent upstream. `test_connection_limits.py` fills a cap of 2 and checks the next client is closed unread, including DoT before the handshake. `frontend_helpers.tcp_concurrent` writes one query per connection, not a pipeline of empty frames, so it does not force candidate 1. `test_privilege_drop.py` records `setgroups`/`setgid`/`setuid` order. `hang_guard.py` is the pytest alarm; `AGENTS.md` "no orphaned waits" is about the harness, not `stop.wait()`.

## Outside my area

- `_chase_cname` turns an unparseable upstream chase reply into SERVFAIL and drops the SafeSearch CNAME the module planted (`pfb_dns_proxy.py:401`, exception caught at `:377`). Clients get SERVFAIL instead of the baked CNAME.
- `storeQueryInCache` is a no-op (`unbound_shim.py:110`). The module sets `no_cache_store` so a group-policy bypass cannot be cached for other clients; this process has no message cache, so that leak does not exist here. The same no-op means a repeated name is re-evaluated every time, which is what makes candidate 9's growth track the client.

## Not checked

- `asyncio` `create_connection` cancellation when `wait_for(open_connection, timeout)` fires after the TCP handshake and before the caller stores the writer. A leak there would burn fds while the upstream is black-holed. Not traced to the end.
- Wall time of `rebuild_and_swap` on a full DNSBL, and whether a feed regex that survives `pfb_dnsbl_regex_rules.py`'s static checks can run longer than the 100 ms evict ceiling.
- FreeBSD unix-dgram maximum, the rc umask, `unbound`'s passwd gid, and martian filtering of source `127.0.0.1`.
- OpenSSL client renegotiation on the DoT context.
- Ephemeral-port / TIME_WAIT cost of one upstream TCP connect per client connection, under churn, on FreeBSD.
- Pytest was not run. `test_dot.py`, `test_safesearch.py`, and `test_integration_unbound.py` were not read line by line; the concurrent helpers and the cap tests were.
- PHP beyond `pfb_dns_proxy_service` (the argv the daemon uses) and the control-file writer comment at `pfblockerng.inc:11431`.
