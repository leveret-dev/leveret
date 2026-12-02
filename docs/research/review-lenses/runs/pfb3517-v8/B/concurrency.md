# Focused review: lens `concurrency`, run B

Target: pfBlockerNG/pfBlockerNG#3517 at `8ce115ea`, Python part (`src/usr/local/pkg/pfblockerng/dns_proxy/`,
`tests/dns_proxy/`). Paths below are relative to the checkout root; `proxy` = `dns_proxy/pfb_dns_proxy.py`,
`module` = `src/usr/local/pkg/pfblockerng/pfb_unbound.py`, `inc` = `src/usr/local/pkg/pfblockerng/pfblockerng.inc`.

Process notes:
- Files were walked last path to first, tests before product code, as instructed. To judge the tests I had to read the
  product code before finishing the test files, so the two passes were interleaved, not strictly sequential.
- The pre-walk subagent ran and its list was used after my own search (it added no candidate I did not already have;
  it agreed on C7, C9, C16).
- Nothing was run. Every verdict is from reading. Statements about asyncio internals, Python 3.11 `wait_for`,
  FreeBSD kqueue/Unix-datagram limits and `daemon(8)` are from memory unless marked otherwise.
- Not fully read: `test_frontend_e2e.py` (lines 440-504 only), `test_dot.py` (lines 210-240 only),
  `test_safesearch.py`, `test_unbound_clause_shape.py`, `test_proxyv2.py`, `test_dnswire.py`, `dot_helpers.py`,
  `frontend_constants.py`, `dnswire.py`. They were grepped for sleeps, timeouts, polling loops and concurrency
  helpers; only the hits were read.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong |
|---|-------|------------|-------|---------------|
| C1 | supported (default on FreeBSD when `python_control` is on) | likely | proxy:759-762, 130-135; module:3966-3996, 963-972, 1022-1026; inc:4065-4100 | Module `deinit()` can outlast the rc script's 5 s TERM budget, so the proxy is SIGKILLed mid-shutdown |
| C2 | supported | likely | proxy:230-239, 729-733; inc:3977-3981, 4131-4144 | A listen address that fails to bind once at start is never retried; nothing restarts the proxy for it |
| C3 | default | likely | proxy:613-629, 642-659, 349-351, 361-363 | While Unbound restarts or reloads, every forwarded query gets an immediate SERVFAIL instead of being held or retried |
| C4 | supported / hostile | likely | proxy:565-573, 89 | The UDP in-flight cap is global and checked before the module decides; slow names from one client make the proxy drop everyone's queries |
| C5 | default (TCP and DoT clients) | sure | proxy:537-546 | One connection's queries are resolved strictly one at a time; one slow query stalls every later query on that connection |
| C6 | default | sure | proxy:642-659 | A reused upstream TCP connection is retried on any failure, timeout included: double wait, query sent twice; the comment says otherwise |
| C7 | default | suspicion | proxy:487-503, 759-762, 515-554 | `stop()` neither cancels nor awaits TCP/DoT handler tasks; `shutdown(module)` runs while they are alive |
| C8 | supported (DoT) | likely | proxy:724, 696-704; `pfsense_dot.py`:62-87; inc:4040, 4131-4144 | Certificate and DoT port are read once at start; a renewed or changed certificate is not picked up and nothing restarts the proxy |
| C9 | latent | sure (mechanism) | proxy:437-456, 494-499; observer:91-94 | Observer socket is unlinked without a liveness check at start and unconditionally at stop; an overlapping instance loses its socket silently |
| C10 | default (forwarding mode) | suspicion | observer:91-94; proxy:595-596, 450-452 | Observer reports are dropped silently whenever the proxy's loop is not reading; no counter on either side |
| C11 | supported | suspicion | proxy:321-325, 358, 372, 431; module:2975-2995, 3163-3174, 3396-3407, 3084-3091 | Module code that blocks runs on the proxy's only thread and stalls every client and the observer socket |
| C12 | default | likely | proxy:204-209, 729-736, 743-744; inc:4115-4124, 13538-13543 | Sockets are bound but unserved for the whole module boot; readiness is inferred from a pidfile written at spawn |
| C13 | default | sure | proxy:508-513, 553-554, 567-571, 587-588 | Overload warnings re-arm only when the count reaches zero; on a busy box later floods are silent |
| C14 | default | suspicion | proxy:625-627, 678 | The 5 s proxy timeout answers SERVFAIL while Unbound is still resolving; the client's own retry would have succeeded |
| C15 | hostile | likely | proxy:523-525, 536-540, 90-91 | 128 shared TCP/DoT slots, held 30 s idle or 10 s in handshake, no per-client limit |
| C16 | latent | sure | proxy:572-573, 575-588, 500-503 | `udp_inflight` is incremented before the task starts; a task cancelled before its first step never decrements |
| C17 | latent | suspicion | proxy:651-652 | `await self._writer.drain()` on the upstream connection has no timeout |
| C18 | default | suspicion | proxy:565-573, 353-358 | A UDP retransmit of an in-flight query runs the module again; inside Unbound the two were one query |
| T1 | default (tests) | suspicion | `tests/dns_proxy/hang_guard.py`:22-27; proxy:541, 547, 626, 655 | The hang alarm is one-shot and raises `TimeoutError`, which the code under test catches |
| T2 | default (tests) | likely | `dot_helpers.py`:23-26; `test_listen_errors.py`:37-41, 144-149; `test_dot.py`:222; `test_no_module.py`:311; `test_privilege_drop.py`:59, 213, 260; `test_integration_unbound.py`:149-152 | Ports are picked, released, then assumed still free (or still unused) |
| T3 | default (tests) | suspicion | `test_hostile.py`:146-176 | The in-flight cap test depends on ten datagrams being read within the 0.3 s upstream timeout; its wait loop has no bound of its own |
| T4 | default (tests) | suspicion | `test_integration_unbound.py`:218-227, 448-481; `frontend_helpers.py`:275-317 | The "two clients at once" test hopes for overlap through a 0.3 s delay and never checks that it happened |
| T5 | default (tests) | likely | `frontend_helpers.py`:344-345; `test_privilege_drop.py`:235-236; module:963-972 | Shutdown timing is only exercised on Linux, where the watchers wait on the stop Event; the FreeBSD kqueue path of C1 cannot fail a test |

### Detail

**C1. `deinit()` can exceed the 5 s TERM budget.**
Scenario: rc stop sends TERM (inc:4088). `serve()` runs `frontend.stop()` then `shutdown(module)` (proxy:759-762),
which calls `module.deinit()` synchronously. `deinit` joins the reload, control and query watchers one after the other,
each with `join(timeout=5)` (module:3970-3996). On FreeBSD each watcher waits in `kqueue.control(None, 1, 2.0)`
(module:968, 1026, `RELOAD_POLL_INTERVAL = 2.0` at module:550); that wait is not woken by the stop Event, only by its
timeout or a directory event. `frontend.stop()` unlinks `pfb_upstream.sock` in the watched directory just before
(proxy:498-499), which wakes all watchers together and puts them back into a fresh 2 s wait before any stop Event is
set. So the first join costs about 2 s, and each further watcher costs 0 or 2 s depending on whether it re-entered its
wait before its own Event was set. Worst case about 6 s with three watchers (control watcher runs when
`python_control` is on, module:2262), about 4 s with two. The rc script sends KILL at tick 5 (inc:4089-4091).
Consequence: the proxy is killed inside `deinit`: the DB worker's unflushed counters and queued log lines are lost
(the worker and log listener are stopped after the watchers, module:3999-4018), and a warning "ignored TERM for 5 s"
is logged on an ordinary stop. Independently of the KILL, port 53 is already closed for the whole 2-6 s
(`stop()` closes listeners first), on every restart.
Reasoning: read end to end; the phase argument is not measured. Settle by timing SIGTERM-to-exit on FreeBSD with
`python_control` enabled.

**C2. A transient bind failure is permanent.**
Scenario: at start `bind_all()` logs and skips an address that cannot be bound (proxy:233-238). The addresses are
baked into the rc script at the last apply (inc:3978-3980). If one is unavailable when the proxy starts (boot before a
DHCP/PPPoE interface has its address, a VIP not yet up, Unbound not yet off the port during a Resolver restart), the
proxy keeps running on the remaining addresses, loopback always among them (inc:4037). Nothing retries: the
`daemon -r` supervisor only restarts on exit, and `pfb_dns_proxy_ensure_running()` restarts only when the rc file
text changed (inc:4140), which it does not when the address is the same.
Consequence: clients on that interface get no DNS until some unrelated restart; the only trace is one warning in the
proxy log. The observation "this address cannot be bound" is made once and relied on indefinitely.

**C3. Unbound down means instant SERVFAIL.**
Scenario: pfSense restarts or reloads Unbound on its own schedule (config changes, DHCP registration, the apply's own
Resolver restart at inc:13538-13541, which restarts the proxy only afterwards). During that window a UDP forward gets
ICMP port-unreachable, `_ReplyCatcher.error_received` sets the exception (proxy:608-610), `_forward_udp` returns
None at once (proxy:626-627) and `resolve` answers SERVFAIL (proxy:349-351, 361-363, 380-381). TCP: connect refused,
`_TcpUpstream` returns None (proxy:655-658).
Consequence: before this change a client got no answer during a Resolver restart and retried after its own timeout,
usually succeeding. Now it gets an authoritative-looking failure within milliseconds, one warning line per query in the
proxy log, and stubs that treat SERVFAIL as final report a resolution failure to the application.
Reasoning: traced in the proxy; client stub behaviour is from memory.

**C4. Global in-flight cap, checked first.**
Scenario: `datagram_received` drops when `udp_inflight >= 512` before `resolve` runs (proxy:567-571). Each forwarded
query holds its slot until Unbound answers or 5 s pass. About 100 queries per second for names that resolve slowly
or not at all (one misbehaving or hostile LAN client, or Unbound stalled without refusing) fill all 512 slots.
Consequence: every client's UDP queries are dropped, including names the module would answer locally with no upstream
(DNSBL blocks, `python_control`), with one log line for the whole episode (see C13). Unbound has its own per-thread
request list with jostling; the proxy in front of it now sets a lower, unfair limit.

**C5. Head-of-line blocking per connection.**
Scenario: `_tcp_client` reads one framed query, awaits `self.resolve(...)`, writes, then reads the next
(proxy:537-546). A DoT or TCP client that pipelines (stub resolvers with a persistent DoT connection do) sends
queries A, B, C; A takes 5 s to fail.
Consequence: B and C are not even read until A is done; with C6 the wait can be 10 s. Unbound answers pipelined TCP
queries as each completes. Anything else waiting on that connection is stalled; other connections are not.

**C6. Retry on timeout, not only on a closed connection.**
Scenario: `reused` is true for any second query on a connection (proxy:644). On `TimeoutError`, `OSError` or
`IncompleteReadError` the loop closes and tries again on a fresh connection (proxy:655-658). The comment says "a
connection Unbound closed while idle gets one fresh try, nothing else does", but a slow answer on a live reused
connection is retried too.
Consequence: the client waits 2 x timeout (10 s by default) for one SERVFAIL, and Unbound receives the query twice
(two log lines, two observer reports in forwarding mode). The test at `test_hostile.py`:279-303 covers only the
closed-connection case.

**C7. Handlers outlive the module.**
Scenario: `asyncio.start_server` creates one task per client; they are not in `self._tasks`. `stop()` closes the
client writers and cancels only the UDP tasks (proxy:490-503). `serve()` then runs `shutdown(module)`
(`deinit` + `shim.uninstall()`, which removes the injected names from `builtins`), and the handler tasks are cancelled
only later by `asyncio.run`'s cleanup, which also waits for them to finish. A handler suspended in
`asyncio.wait_for(...)` whose inner read has already completed when the cancel arrives is not cancelled on Python 3.11
(`wait_for` returns the result instead; from memory, changed in 3.12). That handler goes on into
`self._operate(qstate, MODULE_EVENT_MODDONE)` on a de-initialised module.
Consequence: at stop, rarely, a `NameError` traceback from `operate` in the proxy log, or a module call that reopens
SQLite through the synchronous fallback after `deinit` closed it. The window is a couple of loop iterations wide.
Settle by: stopping with a TCP client whose upstream reply is delivered while `shutdown()` blocks the loop, under
Python 3.11.

**C8. TLS material is a start-time snapshot.**
Scenario: `_dot_setup` reads `config.xml` and builds the context once (proxy:724). The rc script carries only
`--dot --pfsense-config` (inc:4040), so a renewed certificate (ACME), a different `sslcertref` or a changed `tlsport`
leaves the rc text identical and `pfb_dns_proxy_ensure_running()` does not restart (inc:4140).
Consequence: DoT clients are served the old certificate until some unrelated restart; after expiry they fail
validation. Unbound, which served DoT before the move, was reconfigured by pfSense on such changes.
Not checked: whether another PHP path restarts the proxy on a certificate change.

**C9. Observer socket ownership.**
Scenario: `serve_observer` does `lstat`, `unlink`, `bind`, `chmod` (proxy:437-448) with no check that a live proxy
owns the socket; `stop()` unlinks the path whoever owns it now (proxy:498-499). Two instances overlapping (a start that
bypasses `rc_stop`, a manual run, different listen addresses) take the path from each other; the older one's stop
removes the newer one's socket. The observer swallows every `OSError` (observer:93-94).
Consequence: upstream blocks stop being logged and counted with no message anywhere. Reach is latent: the rc start
runs `rc_stop || return 1` first (inc:4058). Also in the same lines: the socket exists with umask permissions between
`bind` and `chmod`.

**C10. Silent report loss.**
Scenario: the observer sends one datagram per upstream response with a non-blocking `sendto` (observer:92). The
proxy reads them on its event loop. While the loop is busy (module boot before `serve_observer` exists, a blocking
module call per C11, `deinit`), the Unix datagram receive queue (small on FreeBSD; from memory) fills and `sendto`
fails; the observer ignores it.
Consequence: upstream blocks during those periods are neither logged nor counted and nothing records that reports
were lost. Tolerated by the observer's docstring for "socket is full", but there is no counter to tell an operator.
Settle by: measuring queue depth against a burst on FreeBSD.

**C11. Blocking module code on the only thread.**
Scenario: `module.operate`, the reply callbacks and `inplace_cb_query_response` run synchronously on the event loop.
The module has paths that sleep or wait: `_db_run` retries with `time.sleep(0.25)` and a SQLite busy timeout of 100 s
(module:2942-2951, 2975-2995) when the DB worker is not running (`pfb_db_enqueue` fallback, module:3174);
`_log_entry_direct` sleeps 0.25 s per retry when the log pipeline is down (module:3396-3407);
`_open_dnsbl_stats_db_if_wanted` can run on a query path (module:3084-3086).
Consequence: one such call stalls every client on every transport, plus the observer socket. Inside Unbound it stalled
one worker thread of several. Reach is the module's fallback paths (threading unavailable, a worker that failed to
start, a locked database).

**C12. Bound but not serving; readiness by pidfile.**
Scenario: sockets are bound, then the module boots (list loading), then listeners are served (proxy:729-744). UDP
queries queue in the socket buffer and TCP connects sit in the backlog of 100 for the whole boot; when serving starts,
the queued datagrams, by then seconds old, are all processed and forwarded. PHP's `pfb_dns_proxy_await_running()`
waits up to 5 s for the pidfile (inc:4115-4124), which `daemon(8)` writes when it spawns the child, not when the
proxy serves.
Consequence: after each restart the apply log says the proxy restart "completed" while DNS is still dark; clients see
no answers for stop (C1) plus boot, then a burst of answers to queries they have already given up on. The burst can
trip the in-flight cap warning.

**C13. One warning per "burst" that never ends.**
Scenario: `tcp_overloaded` is cleared only when `_clients` is empty (proxy:553-554) and `udp_overloaded` only when
`udp_inflight == 0` (proxy:587-588). A resolver with steady traffic never reaches zero.
Consequence: the first overload is logged, every later one is silent; an operator reading the log sees one event
where there were many.

**C14. Proxy timeout shorter than the resolution.**
Scenario: Unbound needs more than `--timeout` (5 s) for a name. The proxy answers SERVFAIL at 5 s and closes the
per-query socket; Unbound's answer arrives later and is discarded.
Consequence: a client whose retry would have been answered from Unbound's cache instead receives SERVFAIL at about the
moment it would retry. Settle by: comparing against common stub timeouts.

**C15. Slot exhaustion.**
Scenario: 128 connections that send nothing hold all slots for 30 s (TCP) or 10 s (DoT handshake), reconnecting each
time; no per-source limit (proxy:523-525).
Consequence: legitimate TCP and DoT clients are closed at accept. Also not read: Unbound's own `incoming-num-tcp`
(default 10, from memory) is far below 128 and each proxy client holds one upstream TCP connection, so upstream
connects may queue and time out well before the proxy's cap; assumption, not verified.

**C16.** A coroutine cancelled before its first step never enters its `try`, so the `finally` at proxy:585-588 does
not run. Only `stop()` cancels, and the `Frontend` is discarded afterwards, so nothing observes it today.

**C17.** A query frame can exceed the 64 KiB high-water mark together with the PROXYv2 header; if Unbound stops
reading, `drain()` waits without bound and the client connection with it. The client side has a bounded drain
(proxy:546); the upstream side does not.

**C18.** Unbound's mesh merged a retransmitted query into the one in flight, so the module saw one query. The proxy
spawns a task per datagram and calls `operate` for each. Consequence: duplicate log rows and counter increments for
decisions made after resolution (CNAME validation blocks). Settle by: checking whether the module de-duplicates.

**T1.** `hang_guard` arms `setitimer` once and raises `TimeoutError` from the signal handler. If the alarm lands while
the main thread is inside a task step of the code under test, the exception is caught by
`except (asyncio.IncompleteReadError, TimeoutError, OSError)` (proxy:541), `except OSError` (proxy:547),
`except (TimeoutError, OSError)` (proxy:626) or stored on a task, and the timer does not fire again. Consequence: a
hung test stalls the run, which is what the guard exists to prevent. `test_hostile.py`:243-256 proves the guard only
for a spin outside any event loop.

**T2.** `free_port()` and `_free_port()` close the probe socket and return the number; the tests then pass it to the
proxy as a DoT port, as a "dead" upstream, or to Docker. `busy_port` occupies TCP on 127.0.0.2 and assumes the same
number is free for TCP and UDP on 127.0.0.1. Consequence: an intermittent failure when another process or a parallel
test takes or holds the port in between.

**T3.** asyncio reads one datagram per readiness event, so the ten queries are taken over ten loop iterations while
the first four hold their slots for only 0.3 s. On a slow runner a slot frees before the last datagrams are read,
more than four are forwarded, and `(forwarded, answered) == (4, 4)` fails. The `while len(collector.replies) < 4`
loop is bounded only by the 60 s alarm.

**T4.** `AUTHORITATIVE_DELAY = 0.3` is described as "long enough that two queries sent together are both in flight".
Nothing asserts that both queries reached Unbound before the first reply; the TCP variant runs one round. If the
overlap does not happen the test still passes, so it cannot fail on the regression it names.

**T5.** `running_proxy` requires exit status 0 within 10 s of SIGTERM, on Linux, where the watchers use
`pfb_reload_stop.wait()` and wake at once. The FreeBSD branch (`waiter.wait(2.0)`) is the one that produces C1.

## 2. Inventory

Actors, what they share with the proxy, who reads and who writes. Obligations: O1 observation-then-action,
O2 state across suspension, O3 protection complete, O4 bystanders, O5 progress, O6 lifecycle overlap, O7 tests.

| Actor | Shared thing | Verdicts |
|-------|--------------|----------|
| Concurrent UDP `_handle` tasks (same loop) | `udp_inflight`, `udp_overloaded`, `_tasks`; module globals | O1 holds: check and increment at proxy:567-572 have no await between them. O2 holds for proxy state: `qstate`, `query` are per task. O3: counter leak C16. O5: C4. O4: C13. |
| TCP/DoT `_tcp_client` handler tasks | `_clients`, `tcp_overloaded`; one `_TcpUpstream` each | O1 holds: cap check to `_clients.add` (proxy:523-532) has no await; `assumed` that asyncio runs the handler's first step before any read event, which the "nothing may be awaited before this" comment at proxy:534 depends on (asyncio internals, from memory). O5: C5, C6, C15, C17. O6: C7. |
| `_forward_udp` per-query socket | none shared; reply future | O1 holds: connected socket, future checked with `done()` before set (proxy:605-610). O5 holds: `wait_for(result, timeout)`; endpoint creation uses an IP literal, `assumed` no resolver thread. Timing: C3, C14. |
| `_TcpUpstream` | `_reader`/`_writer` of one client | O2: used by one handler at a time because the handler is serial (that seriality is C5). Retry: C6. Drain: C17. |
| Module `operate` NEW -> await -> MODDONE | module globals, `_snapshot` | O2 `assumed`: the same interleaving of other queries and of the reload watcher between NEW and MODDONE exists inside Unbound; I did not trace every module global written in NEW and read in MODDONE. |
| Module threads (reload, control, query watchers; DB worker; async worker; log listener) | module state, SQLite, files in `/var/unbound`, `sys.stderr` | O3 not examined beyond what the proxy changes: these threads and their locks pre-date the PR. O5/O6: C1, C11. |
| Observer inside Unbound (other process) | `pfb_upstream.sock` path, datagram queue | O1: C9 (path), C10 (queue). O3 holds for path resolution: the observer resolves the relative name on every `sendto`, so a replaced socket is found. O6: reports before `serve_observer` and after `stop()` are lost by design. |
| `_ObserverServer` -> `relay_upstream_response` | `_malformed_reported`, module callback | O1 holds: synchronous. O4: a report is processed with a fresh `qstate`, not the client's; module callback reads only flags, options, name, type, client (module:3925-3942), so nothing from the client's query is assumed. |
| Unbound (other process) restarting, reloading, idling connections out | upstream port 5353 | O4: C3. Idle close handled by the one retry (proxy:655-658), over-broad per C6. |
| pfSense / PHP apply, rc script, `daemon(8)` supervisor | rc file, pidfiles, signals, `config.xml` | O1: C2, C8, C12. O6: C1. O3 holds for start-over-survivor: `rc_stop || return 1` (inc:4058). |
| Platform: interface addresses changing, certificate renewal, boot order | bound sockets, TLS context | O4: C2, C8. Not checked: behaviour of a socket bound to an address that is removed and re-added. |
| Person: SIGTERM/SIGINT during boot, during stop | signal handlers | O6 holds for TERM during boot: handlers are installed only after ready (proxy:754-757), default action kills, nothing persistent is half-written by the proxy itself; SIGINT raises into `boot()`, whose `except BaseException` undoes the shim (proxy:123-126). Second TERM during stop: `stop.set()` again, harmless. Not checked: SIGHUP (default action terminates). |
| Second proxy instance | ports, observer socket, module files | O3: ports protect by `EADDRINUSE` only when addresses overlap; C9 for the socket. Module files shared by two module hosts not examined. |
| `shim.install`/`uninstall` | `builtins`, `sys.modules`, `sys.path`, cwd, `callbacks` | O3 holds: single `_saved`, second install raises (shim:440-441). O6: C7. |
| `drop_privileges` | process credentials | O6 holds: runs before `boot()` starts any thread and before the loop serves (proxy:734-736). |
| Tests | ports, timers, alarms | O7: T1-T5. Read and judged to force their interleaving: `test_no_module.py`:200-220 (waits on the drop warning as a barrier); `test_connection_limits.py` cap tests (wait on `WatchedFrontend.finished`, serial accept order); `test_hostile.py`:209-237 (drain patched to stall on the server port); `test_hostile.py`:279-303 (`sleep(0.1)` is a hope, but the retry path runs either way); `LogTail.wait_for` (condition variable, marks taken before the action). Unexamined: the files listed under process notes. |

## 3. Outside my lens

- `_ReplyCatcher` accepts any datagram with the right 2-byte ID from the connected upstream (proxy:605); question not compared.
- Every forwarded reply fires the module's `reply` callback, including answers Unbound served from its cache, where Unbound itself fired `reply_cache`; log and counter accounting may differ.
- All queries, cache hits included, now pass through single-threaded Python; throughput ceiling versus Unbound's threads.
- Up to 512 UDP sockets plus 2 x 128 TCP descriptors; the descriptor limit of the service was not checked.

## Not checked

- Nothing was executed; C1, C7, C10, T3 need a run to confirm.
- Module internals beyond the lines cited (thread safety of module globals under the proxy's interleaving).
- The PHP move/restore ordering against a running proxy beyond inc:3960-4160 and 12290-12490.
- Unbound configuration lines the PHP writes (`incoming-num-tcp`, `num-threads`).
- The test files listed under process notes.
