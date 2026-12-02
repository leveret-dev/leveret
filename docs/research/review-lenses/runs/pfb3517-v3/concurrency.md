# Concurrency lens: pfBlockerNG#3517 DNS proxy (Python part)

Nothing was run; everything below is from reading. Paths: `P` = `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py`, `S` = `unbound_shim.py`, `O` = `pfb_upstream_observer.py`, `M` = `pfb_unbound.py`, `INC` = `pfblockerng.inc`, `T/` = `tests/dns_proxy/`.

## 1. Candidates

| # | Impact | Reach | Sure | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | High | supported | likely | `P:230-239`, `P:729-733`; `INC:4131-4144` | A listen address skipped at bind is never retried. |
| C2 | Medium | default | likely | `P:723-758`; `INC:4115-4124`, `INC:12226`, `INC:13538-13542` | "Running" means the pidfile exists, not that the proxy serves. |
| C3 | Medium | default | likely | `P:487-503`, `P:729-744`, `P:204-208` | Every proxy restart has a DNS gap that the code hides rather than bounds. |
| C4 | Medium | hostile | sure | `P:523-554` | Idle clients can hold all 128 TCP/DoT slots. |
| C5 | Medium | hostile | sure | `P:565-573` | The UDP cap is checked before the module decides, so a flood of slow names also drops block answers. |
| C6 | Medium | default | suspicion | `P:321-325`; `M:919-975`, `M:6186` | A list rebuild in the watcher thread competes for the GIL with every query. |
| C7 | Medium | supported (forwarding) | suspicion | `O:80-94`, `P:445-452`, `P:595-596` | Observer reports are lost silently under burst or when large. |
| C8 | Medium | latent | likely | `P:437-456`, `P:494-499`, `P:230-239` | The observer socket is replaced and removed by path with no ownership check. |
| C9 | Low | default | suspicion | `P:759-762`; `M:3948-4030`; `INC:4087-4096` | Shutdown can exceed the rc script's 5 s KILL deadline. |
| C10 | Low | default | sure | `P:754-758` | SIGTERM handling is installed only after boot and listener start. |
| C11 | Low | latent | likely | `P:480`, `P:487-503`, `P:515-554` | `stop()` neither cancels nor awaits TCP/DoT handler tasks. |
| C12 | Low | supported (DoT) | sure | `P:537-546`, `P:642-659` | One slow query blocks every query pipelined behind it on the connection. |
| C13 | Low | latent | sure | `P:652` | The upstream TCP `drain()` has no timeout. |
| C14 | Low | latent | likely | `S:78-80` | Logging is a synchronous `print(..., flush=True)` to a pipe on the event loop. |
| C15 | Low | default | sure | `P:553-554`, `P:587-588` | Overload flags reset only when the count reaches zero. |
| C16 | Low | hostile | suspicion | `P:447-448` | The observer socket is bound before it is made 0600. |
| C17 | Low | latent | suspicion | `P:534-536` | DoT upgrade relies on asyncio's internal callback order. |
| C18 | Low | CI | likely | `T/test_connection_limits.py:250-271` | Idle-timeout test races a 0.2 s timer. |
| C19 | Low | CI | likely | `T/test_hostile.py:146-175` | UDP in-flight test depends on 0.3 s margins. |
| C20 | Low | default | sure | `T/test_integration_unbound.py:218-227`, `:453-486` | "Two clients at once" test never checks that the overlap happened. |
| C21 | Low | CI | suspicion | `T/hang_guard.py:23` | The hang alarm raises `TimeoutError`, which the code under test catches. |
| C22 | Low | default | sure | `T/` as a whole | No test forces any lifecycle overlap. |

### Scenario and reasoning per candidate

**C1. Skipped address never retried.**
- Scenario: the proxy starts while an address is not yet bindable. Examples: IPv6 still tentative (DAD) or a tracked/DHCPv6 prefix not yet assigned at boot, or Unbound or an old proxy still holding the port. `bind_all` logs a warning and skips it.
- Loopback binds, so the process stays up and `daemon -r` never relaunches it.
- `pfb_dns_proxy_ensure_running()` restarts only when the proxy is dead or the rc text changed. The address string is unchanged, so no later apply fixes it.
- Outcome: DNS on that address is down until a manual restart. The PR body's "an interface address change reaches the proxy on the next apply" does not cover this case.

**C2. Readiness is pid existence.**
- `daemon -p` writes the child pidfile at fork. The proxy then runs `pkg query` in the wrapper, binds, and boots the module, which loads the lists.
- `pfb_dns_proxy_await_running()` and the module-host predicates return true within milliseconds.
- Outcome: the apply logs "completed" and judges convergence while nothing serves, or while the proxy crash-loops on `ListenError` every 5 s (each relaunch makes the pidfile valid again).
- The Python side has no readiness signal: `on_ready` is test-only and the "listening on" line goes to the log.

**C3. Restart gap.**
- `stop()` closes the listeners first; `deinit` then joins threads for seconds; the new process binds and then boots.
- During boot the kernel accepts TCP connections that nobody reads, and UDP queues up to the socket buffer.
- After boot the proxy answers a burst of stale queries. Clients have already timed out.
- This happens on every Unbound restart path, where the proxy is restarted (`INC:13538`).

**C4. TCP/DoT slot exhaustion.**
- A plain TCP client that sends nothing holds a slot for 30 s. The two reads have separate 30 s timers, so trickling bytes extends it. A DoT client holds 10 s in handshake.
- There is no per-source limit and no adaptive timeout. One LAN host with 128 sockets denies TCP and DoT to everyone, including strict Private DNS clients and truncation fallbacks.

**C5. UDP cap ahead of the module.**
- Each in-flight query holds a slot for up to `timeout` (5 s). About 103 queries/s for names Unbound is slow on keeps 512 in flight.
- The cap check runs in `datagram_received`, before `resolve()`. Queries the module would answer locally with no upstream are dropped too.
- This also applies without an attacker whenever Unbound is silent.

**C6. GIL contention during a swap.**
- Inside Unbound, cache hits never enter Python. In the proxy every query crosses the event loop several times.
- A CPU-bound rebuild in the watcher thread can hold the GIL for a 5 ms switch interval at each crossing.
- Outcome: latency and throughput collapse for the whole rebuild; the UDP cap may trip. The PR claims the zero-downtime path is kept.
- To settle: measure queries/s and p99 latency through the proxy during a large-list `rebuild_and_swap`.

**C7. Observer report loss.**
- The observer reports every upstream response, not only blocks, with a non-blocking `sendto`. `OSError` is swallowed with no counter.
- The proxy reads datagrams on the same single loop that runs module code, so a loop stall (C6, C14, a slow `operate`) lets the receive buffer fill.
- The proxy accepts up to 8 options of 8192 hex digits, which a Unix datagram may not carry (EMSGSIZE, also swallowed).
- Outcome: upstream blocks are not logged or counted, with no trace.
- To settle: check `net.local.dgram.recvspace` and `maxdgram` on pfSense 2.8.1, then burst-test.

**C8. Observer socket by path.**
- `serve_observer` does `lstat`, `unlink`, `bind`. `stop()` unlinks whatever is at the path.
- A second proxy that binds at least one address the first does not hold will boot a second module host. `bind_all` tolerates partial binds, so this can happen after a listen-set change or with a leftover or manual instance.
- The second proxy steals the socket. Whichever proxy stops first deletes the other's socket.
- Two module hosts would also share the sqlite stats, the log files, and the reload/control/query channel files.
- The rc script's "never over a survivor" check and the `daemon -P` lock are the only guard.

**C9. Shutdown against the KILL deadline.**
- `deinit` joins three watchers, the DB worker and the async worker one after another, each with a 5 s timeout.
- On FreeBSD the watchers sit in `kqueue.control(timeout=2.0)`, which the stop Event does not wake. The Linux/CI poll path wakes at once, so tests do not see this.
- Worst case is about 4 to 6 s before the DB flush, more if a rebuild is running or sqlite is locked (`busy_timeout` 100 s under `_db_lock`).
- The rc script sends KILL at tick 5. Outcome: the final counter flush and queued log lines are lost, and a "ignored TERM" warning is logged.
- To settle: time `rc stop` on a pfSense box, idle and during a list reload.

**C10. Late signal handler.**
- A TERM that arrives during the long `init_standard`, or between boot and line 757, takes the default action.
- No `deinit` runs, and module threads and ledger entries are cut mid-write.
- The test helpers work around this by sending a query first (`T/test_dot.py:329` says so).

**C11. Untracked TCP handlers.**
- Handlers started by `asyncio.start_server` are not in `_tasks`. `serve()` then calls `shutdown(module)` (deinit and `shim.uninstall()`).
- Under `asyncio.run` the leftover handlers are cancelled at teardown and never call `operate` again.
- With a caller-supplied `stop` on a loop that keeps running (the test pattern in `_serving` and `_serve`), a handler mid-`forward` resumes and calls `module.operate` after deinit, with the builtins removed.
- A connection accepted just before `server.close()` is added to `_clients` after `stop()` iterated it, so it is never closed.

**C12. Head-of-line blocking.**
- Queries on one connection are answered strictly one at a time; a DoT client that pipelines waits behind a 5 s timeout.
- `_TcpUpstream` retries on any failure of a reused connection, including a timeout. The query is sent twice and the wait becomes 10 s. The code comment says only an idle close gets the retry.

**C13. Unbounded upstream drain.**
- If Unbound stops reading and a query exceeds the 64 KiB high-water mark, the handler waits forever inside `resolve`.
- The client idle timer does not run there, so the slot is held for good.

**C14. Blocking log writes.**
- If the `daemon -o` reader stalls, the loop blocks and all DNS stops.
- If the supervisor dies, `BrokenPipeError` escapes from `log_warn` inside `resolve`, then again from `log_err` in the handler, and no reply is sent.
- A line is written per unanswered query, so volume is highest exactly when Unbound is down.

**C15. Overload flags.**
- On a box with always one or more TCP clients or in-flight UDP queries, the first overload line is the only one ever logged.

**C16. Socket mode window.**
- Between `bind` and `chmod` the socket has the umask's mode. With a permissive umask another local user could inject reports in that window.

**C17. DoT ordering.**
- No ClientHello byte may reach the `StreamReader` before `start_tls` pauses the transport. This holds only because of the order of `call_soon` callbacks inside asyncio.
- The existing "nothing may be awaited before this" comment guards the handler but not the library.
- To settle: read the selector transport and `start_tls` code of the Python version pfSense ships.

**C18. Idle-timeout test.**
- `TCP_IDLE_TIMEOUT` is patched to 0.2 s. The over-cap client must be turned away before the silent client times out.
- On a loaded runner the slot frees first, the "over-cap" client is served, and the test fails. The DoT variant adds handshake time.

**C19. UDP in-flight test.**
- Ten datagrams must all be read while the first four are still within a 0.3 s timeout, and a fixed 0.3 s sleep stands in for "no late replies".
- A stall over 0.3 s changes the forwarded count.

**C20. Two-clients test.**
- A 0.3 s authoritative delay is hoped to keep both queries in flight together. Nothing asserts that they were.
- The assertions also hold when the queries run one after the other, so the test does not prove the concurrent case.

**C21. Hang guard.**
- `TimeoutError` is an `OSError`. If the alarm fires inside `_forward_udp`, `_tcp_client` or `_TcpUpstream`, their `except (TimeoutError, OSError)` swallows it.
- The timer is one-shot, so the test then hangs unguarded.

**C22. Missing overlap tests.**
- Not covered: TERM during boot, stop with a TCP query in flight, restart overlap, a second instance, a swap during queries, shutdown time on the kqueue path, and observer burst loss.

## 2. Inventory and verdicts

Obligations: O1 observe-then-act, O2 state across suspension, O3 protection complete, O4 bystanders, O5 progress, O6 lifecycle overlap, O7 tests force the overlap.

| Actor | Shares | Verdict |
|---|---|---|
| UDP query tasks (same process) | `udp_inflight`, `udp_overloaded`, module globals, one upstream socket each | O1/O3 hold: check and increment are synchronous in `datagram_received`; the reply is matched on a connected socket plus query id. O2 holds: `qstate` is task-local and the module stamps its memos by snapshot generation. O5: C5. O7: C19. |
| TCP/DoT handlers (same process) | `_clients`, `tcp_overloaded`, a private `_TcpUpstream` | O1 holds: no await between the cap check and `_clients.add`. O2 holds: one handler uses the upstream sequentially, and a failed exchange closes it, so replies cannot desynchronise. O5: C4, C12, C13. O6: C11. O7: cap tests are event-driven (`finished` queue), except C18. |
| `resolve` across `await forward` | module snapshot, `qstate` | Holds. A swap between NEW and MODDONE is tolerated by the generation stamps, and `safesearch_entry` re-reads the current generation. Same exposure as inside Unbound. |
| Module threads (reload, control and query watchers, DB worker, async worker, log listener) | module globals, sqlite, log files, GIL, builtins | O3: unchanged module locks, not re-audited. O4: C6. O5/O6: C9. Threads that outlive a timed-out join run after `uninstall()` in a process that is exiting, which is harmless. |
| Observer inside Unbound | Unix datagram socket path, proxy event loop | O1: C8. O4/O5: C7. Ordering: a report and Unbound's reply arrive on different sockets, but `inplace_cb_query_response` only logs, so order does not change answers. O7: sentinel-barrier tests are sound. |
| Unbound as upstream; pfSense restarting it on its own | port 5353 | O4 holds: UDP ECONNREFUSED gives an immediate SERVFAIL; a TCP connection closed while idle gets one retry. Silence is bounded by `timeout`. Cost under silence: C5. |
| rc script and `daemon(8)` | pidfiles, signals, stderr pipe | O1: C2. O6: C3, C9, C10. O5: C14. The wrapper `exec`s Python, so the pidfile names the proxy. |
| PHP apply and settings save | rc file text, `config.xml`, reload sentinel | O1: C1. `config.xml` is read once at start for DoT; I did not check whether pfSense writes it atomically. PHP config locking: out of scope, not examined. |
| A second proxy instance | ports, socket path, module files | C8. A full collision exits before boot and touches nothing. |
| Interface address changes, boot ordering | bound addresses | C1. |
| A person stopping or restarting mid-operation | all of the above | C3, C9, C10. |
| Hostile LAN client | TCP slots, UDP slots | C4, C5. |
| Test harness (alarm, timers, threads) | loop, signals | C18 to C22. |

## 3. Outside my lens

- One "no reply from Unbound" line per query goes to an unrotated log, so volume is unbounded while Unbound is down.
- `pfb_python.sh` runs `pkg query` on each launch; a locked pkg database (package upgrade) fails the start until `daemon -r` retries.
- Without `--user`, the observer socket is owned by root with mode 0600, so Unbound cannot send to it and reports are lost silently.
- The observer reports only the head of `reply_list`, so with merged queries only one client is attributed.
- Whether pythonmod registers inplace callbacks on every Unbound worker thread is unverified.
- The PR body's "TERM at 0 s, KILL at 5 s" and the code comment "a restart can take 14 s" sit next to a 5 s start wait.

## 4. Not checked

- Nothing was executed: the FreeBSD behaviour of kqueue wake-up, bind on tentative addresses, and Unix datagram limits is from memory.
- asyncio internals for the Python that pfSense ships (C11, C17) were not read from source.
- Bodies of the control and query watchers, `rebuild_and_swap`, `dnswire.py`, and the PHP config-lock code.
- `T/test_dot.py`, `T/test_privilege_drop.py`, `T/test_listen_errors.py`, `T/test_safesearch.py` and `T/test_unbound_shim.py` were only scanned for timing constructs.
- The issues file `pfb-issues.md` was not read; the spec used was the PR body.