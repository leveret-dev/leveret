# Concurrency review (run B)

Checkout: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517` (read only). Pre-walk: `out8-grok/B/prewalk-concurrency.md` (scout; used after an independent pass). Files were read from the last path to the first (tests, then `dns_proxy/*.py`).

One interpreter check, not a project test: on this Python, `Task.cancel()` before the coroutine is entered does not run the body or its `finally`.

## Candidates

1. reach: supported. confidence: likely. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:759` and `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3966` and `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4087`. What is wrong: `serve` calls `shutdown` → `deinit` synchronously on the only event-loop thread. `deinit` joins the reload, control, and query watchers one after another. Each of those threads notices the stop flag only after its kqueue/poll wait returns (`_ReloadKqueueWaiter.wait`, `RELOAD_POLL_INTERVAL` = 2s at `pfb_unbound.py:550`), and each `join` is allowed 5s. The rc stop (`pfblockerng.inc:4067`) sends SIGKILL 5s after SIGTERM. Scenario: a restart while those watchers are inside `kqueue.control`. With `python_control` on, three waits are about 2s+2s+2s. The db and async workers are woken by a queue put and usually return at once. Consequence: the process is SIGKILLed during `deinit`. The loop is blocked inside `join`, so TCP/DoT handlers never run their `finally`, sqlite is closed only if the joins finish first (`pfb_unbound.py:4008`), and the supervisor logs that TERM was ignored. What would settle it: restart a proxy whose module booted with `python_control` and idle watchers, and see whether the kill line appears before `deinit` returns.

2. reach: latent. confidence: sure. `pfb_dns_proxy.py:567` and `pfb_dns_proxy.py:498`. What is wrong: `datagram_received` does `udp_inflight += 1` and then `spawn` (`ensure_future`). `stop` cancels every task in `_tasks`. A task cancelled before it is entered never runs `_handle`, so the `finally` that decrements the counter (`pfb_dns_proxy.py:585`) does not run. Reproduced on this interpreter. Scenario: SIGTERM's wakeup is queued ahead of UDP tasks that `datagram_received` already spawned; `stop` cancels them before their first step. `stop` has already closed the UDP transports, and `serve` then drops the `Frontend`. Consequence: the counter and `udp_overloaded` stay high. Nothing in this process accepts another UDP query afterwards, so no client is dropped today. A `Frontend` served again after `stop` would treat the cap as full and drop every datagram. What would settle it: cancel a spawned-but-not-started handler and assert `udp_inflight == 0`.

3. reach: latent. confidence: sure. `pfb_dns_proxy.py:437` and `pfb_dns_proxy.py:494`. What is wrong: `serve_observer` unlinks whatever socket inode is at `pfb_upstream.sock` and binds that path; `stop` later `os.unlink(path)` by name, not by the inode this process bound. Scenario: two processes use the same `--module-dir`. The newer one replaces the socket. The older one's `stop` deletes the newer socket file. The rc start path calls `rc_stop` and refuses to launch over a live pid (`pfblockerng.inc:4057`), and `daemon -r` restarts only after the child has exited, so the shipped supervisor does not do this. Consequence: Unbound's `sendto` of upstream-block reports fails until a process binds the path again; the survivor does not rebind. What would settle it: two proxies, different listen ports, one module dir; stop the first and `ls` the socket.

4. reach: supported. confidence: sure. `dns_proxy/pfb_upstream_observer.py:96`. What is wrong: `if not _warned: _warned = True` then `log_warn`, with no lock. `relay_upstream_response` is an Unbound inplace callback and can run on more than one worker thread. `sendto` itself is a single datagram syscall. Scenario: two upstream responses that raise (bad qstate) at the same time, on an Unbound with `num-threads` > 1. Consequence: the "once" warning is printed more than once. Both calls still return True, so the answers are not failed. What would settle it: two threads in `relay_upstream_response` with a qstate that raises, count the lines.

5. reach: supported. confidence: suspicion. `pfb_upstream_observer.py:60` and `pfb_upstream_observer.py:91`. What is wrong: `deinit` closes `_sock` and neither clears the global nor holds a lock. A worker can be inside `sendto` on that fd. Scenario: Unbound reload or stop while workers are in the query-response callback. Consequence: `OSError` is swallowed and that report is lost, or, if the fd number is reused before `sendto` runs, the report is written into some other socket in the Unbound process. I did not read Unbound's pythonmod C for whether callbacks are quiesced before `deinit`. What would settle it: that C ordering, or a reload under a threaded query load with the observer socket closed in `deinit`.

6. reach: supported. confidence: sure. `pfb_unbound.py:3396` and `pfb_unbound.py:3470`, reached from `operate` while `Frontend.resolve` is on the loop (`pfb_dns_proxy.py:358`, `pfb_dns_proxy.py:372`). What is wrong: if `pfb_setup_logging` failed, `pfb_log` appends in the caller and `time.sleep(0.25)` up to four times per line. The proxy runs every client, the UDP cap, and the observer callback on that one thread. Inside Unbound the same sleep would block one worker. Scenario: the log pipeline did not start, and a query is blocked or answered so the module logs it. Consequence: every other client and every observer report waits out that sleep; a burst of logged queries stacks the delays. What would settle it: fail `pfb_setup_logging`, answer one name that logs, and time a second query submitted during the sleep.

7. reach: supported. confidence: suspicion. `pfb_dns_proxy.py:604` and `pfb_dns_proxy.py:613`. What is wrong: each UDP forward uses a new connected socket and accepts the first datagram whose first two bytes equal the query id (`wire[:2]`, the client's id), then closes the socket. UDP has no TIME_WAIT, so that local port can be reused at once. A late reply with the same id and the same 4-tuple is a match. When the module leaves Unbound's message unchanged, `resolve` relays those bytes (`pfb_dns_proxy.py:373`). Scenario: the proxy gives up at `--timeout` (default 5s) on id 0x1234; the next forward draws the same ephemeral port and the same id; the late datagram arrives. Consequence: the later client is given the earlier answer. Localhost makes the late packet rare; the id check does not cover port reuse. What would settle it: bind the same local port for two forwards and deliver a late datagram with the first id.

8. reach: hostile. confidence: suspicion. `pfb_dns_proxy.py:447`. What is wrong: `bind` creates `pfb_upstream.sock` with the process umask, then `chmod` 0600. A datagram already queued is delivered when the endpoint starts. `sendto` on a Unix datagram socket needs write permission. umask 022 produces 0755, which is not group/other-writable, so the usual rc umask is not a forge window. A looser umask (002 or 000) is. Scenario: umask grants write, and a local process `sendto`s a JSON report in that window. Consequence: an upstream-block log line and an Upstream counter for whatever client address is in the JSON. What would settle it: the umask of the daemon-started process, and one send during the window if that umask grants write.

9. reach: supported. confidence: suspicion. `tests/dns_proxy/test_integration_unbound.py:134`. What is wrong: `LogTail.close` kills the `docker logs -f` process and `join`s the pump thread with no timeout. `wait_for` is bounded by `WATCHDOG`; `close` is not. Scenario: `kill` does not make the pipe return EOF, so `_pump` stays in `readline`. Consequence: the test process waits in `join` until the per-test alarm (`hang_guard.py`, default 60s) or forever if the alarm is not installed. What would settle it: close a `LogTail` whose stdout is a pipe that stays open after `kill`.

10. reach: supported. confidence: suspicion. `tests/dns_proxy/test_privilege_drop.py:215` and `tests/dns_proxy/frontend_helpers.py:331`. What is wrong: a `threading.Timer(WATCHDOG, child.kill)` and `child.wait(timeout=WATCHDOG)` share one budget. `Timer.cancel` does not stop a callback that has already started. Scenario: the child exits in about `WATCHDOG` seconds. The timer kills it and `wait` observes the signal instead of 0. Consequence: a proxy that did stop cleanly is reported as a failed stop. What would settle it: a child that exits just as the timer fires.

## Inventory

Actors that can run while this code runs:

- Same process, same thread: other UDP tasks, other TCP/DoT handlers, the observer datagram callback, `serve`'s `stop` path. `operate` itself does not await; the gaps are the `await`s in `resolve`, `_chase_cname`, `_tcp_client`, and `_forward_udp`.
- Same process, other threads, started by `boot` → `init_standard` when `mod_threading` is true: reload watcher, query watcher, db worker, async worker, log `QueueListener`, and (when `python_control` is on) the control watcher plus `python_control_sleep` / `python_control_addbypass` threads.
- Other process: Unbound (the upstream, and, when the Resolver forwards, `pfb_upstream_observer.py` on Unbound's worker threads). The rc supervisor (`daemon -r -R 5`).
- Platform: SIGTERM/SIGINT, Unix-socket mode and umask, ephemeral UDP ports, the kernel socket buffers.
- A person: restart, a second manual start, a control-channel command, a DNSBL reload.
- A second proxy: same module dir and/or port 53.

Shared items, who touches them, verdicts. "Holds" means I read the code that does it.

### `Frontend.udp_inflight` / `udp_overloaded` (`pfb_dns_proxy.py:565`)

Written and read only on the loop, in `datagram_received` and `_handle`'s `finally`. O1 holds: the cap check and the `+= 1` have no await between them. O2: the increment is meant to survive until `finally`; candidate 2 is the cancel-before-start hole. O3 holds for a task that has entered `_handle` (one decrement, overload clears only at 0, which matches the "one line per flood" tests). O5 holds: a query over the cap is dropped, not waited; a query under the cap waits at most `--timeout` on Unbound. O6: `stop` closes the UDP transports before cancelling tasks; candidate 2. O7 holds for `test_udp_queries_beyond_the_in_flight_limit`: ten `sendto`s happen before the loop yields, the upstream is silent, so four stay in flight and six are dropped. The following `sleep(0.3)` only waits out that timeout.

### `Frontend._clients` / `tcp_overloaded` (`pfb_dns_proxy.py:515`)

O1 holds: the `len` check, the peer-already-gone return, and `_clients.add` run with no await. DoT `start_tls` is after the add, so a handshake holds a slot, and it is after the cap check, so an over-cap client is closed before any handshake byte. O2 holds: `finally` discards the writer on `OSError`, `TimeoutError` (a subclass of `OSError` here), and cancellation once the handler has reached an await. `stop` does not put TCP handlers in `_tasks`; it `writer.close()`s them. A handler blocked in `await` then leaves `finally`. A handler not yet started is not in `_clients`. O5 holds: idle read, drain, and the TLS handshake are under `TCP_IDLE_TIMEOUT` (30s) or `TLS_HANDSHAKE_TIMEOUT` (10s). O7 holds: `test_connection_limits.py` waits on `WatchedFrontend.finished`, and the idle/handshake tests shorten the real timeout rather than sleeping for a race. Plain TCP and DoT share one cap; `test_the_tcp_cap_does_not_limit_udp` holds.

### Per-query `module_qstate` and the module globals it shares (`resolve` / `_chase_cname`)

Each `resolve` builds its own qstate (`pfb_dns_proxy.py:353`). O2 holds for that object: nothing else has a reference, including across `await forward`. The chase keeps the planted CNAME on that qstate (`pfb_dns_proxy.py:393`). SafeSearch's `MODULE_RESTART_NEXT` is returned from `operate` on MODDONE after `set_return_msg`, so the "unchanged message → relay the upstream bytes" branch does not keep the pre-chase reply.

Shared module state across that await, and with the watcher threads:

- `_snapshot` and `decisionDB` (`pfb_unbound.py:6247`, `pfb_unbound.py:6465`). O3 holds for a wrong-generation memo: `operate` keeps a verdict only when `dec.snap_gen == snap.gen` (`pfb_unbound.py:7568`), and a bypassed client never consults the memo (`pfb_unbound.py:7532`). A swap between NEW and MODDONE is the same gap Unbound's iterator already has. The get-then-store in `_decision_for` is not one locked section; a stale store is ignored by the stamp, not served. Assumed: CPython attribute stores of `dec.dnsbl` / `dec.safesearch` do not tear a pointer. The query watcher writes the same memo (`dnsbl_query_answer`, `pfb_unbound.py:7172`) from another thread; same stamp.
- `_dnsbl_last_event` (`pfb_unbound.py:3222`). O2 holds on this loop: logging runs inside one `operate` call, and `operate` is not re-entered. Two clients can be marked duplicates of each other because another `operate` can run during `await forward`. That is the module's consecutive-dedup rule, same as one Unbound thread.
- `gpListDB` (`pfb_unbound.py:1486`, pop at `pfb_unbound.py:3716`). O4 holds: the expiry thread pops while `operate` does `.get`. Each of those dict operations completes under the GIL; the query sees the bypass or it does not, which is the expiry.
- `_db_lock` / `pfb_db_enqueue` (`pfb_unbound.py:3163`). O5 holds: the query path uses `put_nowait` and drops when the queue is full. It does not take `_db_lock`. `deinit` joins the worker (timeout 5s) then closes under the lock.
- `pfb_log` queue (`pfb_unbound.py:3429`). O5 holds when the listener started: `put_nowait`, drop on full. O5 fails when it did not: candidate 6. `log_dropped`'s `+= 1` is a read-modify-write from whichever thread logs; lost increments of that counter only. I am not filing that separately.
- `_regex_warned` / `_regex_perf_strikes` cleared in `rebuild_and_swap` (`pfb_unbound.py:6255`) while `operate` may update them. O3: one `set.add` or `set.clear` finishes under the GIL; a clear can drop a warning that was just recorded, so a pattern can be warned twice. Not filed separately; the user-visible effect is one extra log line.

Group-policy overlap of two clients is what `test_two_clients_asking_for_one_name_at_once` drives. O7 holds: `udp_concurrent` / `tcp_concurrent` finish every send before reading a reply, and `slow_authoritative` (0.3s) keeps both upstream fetches in flight. The filtered client is blocked in the proxy's MODDONE, not by Unbound's cache. `storeQueryInCache` in the shim is a no-op that returns True (`unbound_shim.py:110`); there is no shared message cache in this process for issue #3508 to poison. Unbound's own cache can still answer the second fetch; the proxy runs `operate` on that reply anyway.

### `_TcpUpstream` (`pfb_dns_proxy.py:632`)

One instance per client connection, and `_tcp_client` does not read the next query until `resolve` (including a CNAME chase) returns. O2 holds: the reader/writer pair is not used by another task. O1 holds for "Unbound closed it while idle": a failure on a reused connection closes and retries once; a failure on a fresh connection returns None. O5 holds: `open_connection` and both reads are under `timeout`. O7 holds for `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once`: after the first reply, `await sleep` yields and the fake upstream's `finally` closes; the 0.1s is extra turns of the loop, not a hope that a close might happen later. TCP does not check the reply's query id; with one query in flight on the connection that is the next frame. I did not find a second writer.

### `_forward_udp` / `_ReplyCatcher` (`pfb_dns_proxy.py:599`)

O3 holds for a done future: `set_result` / `set_exception` are skipped when `result.done()`. O5 holds: `wait_for` uses `timeout`; `OSError` from `create_datagram_endpoint` (EMFILE) returns None and does not touch an uncreated transport; the `finally` closes the transport when create succeeded. O1: candidate 7. A chase uses `secrets.randbits(16)` on its own socket (`pfb_dns_proxy.py:399`), so two chases do not share a socket even if the ids collide.

### Observer socket in the proxy (`serve_observer` / `stop` / `relay_upstream_response`)

O1: lstat → unlink → bind is not atomic (candidate 3). chmod is after bind (candidate 8). O6: a non-socket at the path is left in place (`pfb_dns_proxy.py:442`); a stale socket is replaced; tests cover both. `stop` unlinks by name (candidate 3). O4: Unbound's observer is a different process; a full socket or a missing listener drops the report (`OSError` ignored) and does not delay the DNS answer. O5 holds for the proxy side: `datagram_received` runs `relay_upstream_response` to completion on the loop (JSON parse, then the module callback). A huge datagram is bounded by the Unix datagram size; nested JSON hits `RecursionError` and is dropped. `_malformed_reported` is only touched on the loop, with no await, so the "warn once" flag does not tear inside this process. O7 holds: `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy` uses a real datagram and waits on the log condition.

### Observer inside Unbound (`pfb_upstream_observer.py`)

`_sock` is created non-blocking in `init_standard`. O5 holds for the DNS answer: `sendto` does not block; failure is ignored. O3: the bytes of one `sendto` are one datagram; candidate 4 is the flag; candidate 5 is `deinit`. Relative `SOCKET` matches `OBSERVER_SOCKET`. O2 assumed for the shipped layout: the proxy `chdir`s to `--module-dir` (`unbound_shim.py:449`, default `/var/unbound`) and Unbound's chroot cwd is that same directory, so both `sendto` the same node. I did not re-read the chroot setup beyond the rc line that passes `--module-dir /var/unbound`.

### `shim.callbacks`, builtins injection, `_stderr_before_boot`

O6 holds: `install` refuses a second install; `uninstall` runs from `shutdown` after `stop`, while the loop thread is inside `deinit` and not inside a callback. Watcher threads do not call `fire_reply_callback` / `fire_query_response`. Registration finishes before the module starts its threads (`init_standard`).

### Signals, bind-before-boot, privilege drop

O6 holds for the intended order: `bind_all` (as the starting uid), `drop_privileges`, `boot`, then `serve_listeners` / `serve_observer`, then `add_signal_handler` for SIGINT/SIGTERM (`pfb_dns_proxy.py:723`). A SIGTERM before the handler is installed kills the process; the kernel closes the listening fds. UDP datagrams queue in the kernel between bind and `serve_listeners` (the comment at `pfb_dns_proxy.py:208` matches the code). `setgroups` / `setgid` / `setuid` run before any module thread exists. O5: `await stop.wait()` is the process waiting for the operator; clients are not stuck on it. Candidate 1 is the part after the event is set.

### `pfsense_dot.server_context`

O6 holds: `TemporaryDirectory` plus `O_EXCL` / mode 0600, and the `with` removes the directory on success and on `DotConfigError`. Names are unique per call, so two proxy starts do not share them. This runs on the loop thread before accept. The passphrase callback raises instead of reading a terminal.

### `dnswire` / `proxyv2`

No mutable shared state. `_TYPE_NAMES` and `_NAME_LAYOUTS` are filled at import and only read. O2 holds: parsing one packet cannot change what another task parses.

### Platform and bystanders not already listed

The log `QueueListener` and the line-cap trimmer are another process or thread writing the same log files. `WatchedFileHandler` reopens. O4 holds: the query path does not keep a fd it assumes still points at the old inode when the listener is up. PHP reads `pfb_py_count` while `rebuild_and_swap` writes it via temp plus `os.replace` (`pfb_unbound.py:6174`). O4 holds for a torn read of that file. A person applying a DNSBL update is the reload watcher; covered under `_snapshot`.

### Tests of overlap (obligation 7), the ones not already given a verdict

- `test_udp_queries_over_the_in_flight_cap` and the no-module twin: two datagrams queued before a yield, silent upstream, the drop log is the barrier. Holds.
- `test_a_tcp_client_that_stops_reading_loses_its_connection`: the fake `drain` awaits 3600s and the product's `wait_for(TCP_IDLE_TIMEOUT)` is what ends it (timeout shortened to 0.2). Holds. The 3600s is the peer, not an unbounded wait in the product.
- `hang_guard`: SIGALRM bounds a stuck test. It does not cover `LogTail.close` if that `join` is outside a test body that installed the alarm; candidate 9.
- `FakeAuthoritative.close`: wake, join the serve thread, cancel and join timers, then close the socket. A timer callback is not in `sendto` after `join`. Holds.
- `running_proxy` / privilege-drop timer: candidate 10.

## Outside my lens

- Hostile packet parsing (`test_hostile.py` pointer chains, `dnswire` hop cap) — I stopped once it was clearly a CPU bound, not a wait shared with another actor.
- Privilege-drop ordering (sockets and TLS before `setuid` before `boot`) — read for lifecycle; the order matches the tests. I did not look for a uid leak beyond the three calls.

## Not checked

- The rest of `pfb_unbound.py` past `operate`, `deinit`, the watchers, the decision cache, SafeSearch, logging, and the db queue. I did not trace every global those functions write.
- Unbound's pythonmod C (callback vs `deinit` ordering). Candidate 5 rests on that.
- The umask of an rc-started proxy. Candidate 8 rests on that.
- No pytest run. The cancel-before-start check was a throwaway `python3` snippet, not a project test.
