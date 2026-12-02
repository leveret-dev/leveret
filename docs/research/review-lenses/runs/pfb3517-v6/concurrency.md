# Lens `concurrency` — pfBlockerNG#3517 (head 8ce115ea), discovery stage

Paths are relative to the checkout root. `proxy` = `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py`,
`module` = `src/usr/local/pkg/pfblockerng/pfb_unbound.py`, `inc` = `src/usr/local/pkg/pfblockerng/pfblockerng.inc`.

Nothing was run; every verdict is from reading. The pre-walk subagent ran and its list was used as a cross-check.

## 1. Candidates (17)

### C1 — Proxy shutdown outlasts the rc script's 5 s KILL deadline
- Reach: `supported` (DNSBL control channel on) for the routine case; `default` for the mid-build case. Confidence: `likely`.
- Where: `proxy:759-762` (`shutdown(module)` after `frontend.stop()`), `module:3948-4031` (`deinit`), `module:1022-1029`
  (`_ReloadKqueueWaiter.wait`), `module:550` (`RELOAD_POLL_INTERVAL = 2.0`), `inc:4087-4092` (TERM at 0 s, KILL at 5 s).
- What is wrong: `deinit` stops the three watcher threads one after another: set stop flag, `join(timeout=5)`, then the
  next. On FreeBSD each watcher sleeps in `kqueue.control(None, 1, 2.0)`, which the stop `Event` does not wake (the
  module comment says it wakes "via its timeout"). The control watcher's flag is set only after the reload watcher
  joined, the query watcher's only after the control watcher joined. Only after all three do the DB worker flush
  (`module:3999-4010`) and the log listener stop (`module:4013-4018`) run.
- Scenario A: all three watchers running (Python control on). TERM arrives. Reload watcher wakes within 0–2 s; the other
  two have usually just re-entered their 2 s wait (the three share a directory and near-equal timer phase), so each
  costs about 2 s more. Total about 4–6 s. The rc stop loop sends KILL at tick 5.
- Scenario B: TERM arrives while the reload watcher is in a rebuild (the documented fallback: PHP's wait for the
  applied marker times out, then restarts Unbound and the proxy while the build still runs). `join(timeout=5)` runs
  out; KILL lands before the DB flush and the log listener stop.
- Consequence: the proxy is SIGKILLed on an ordinary restart. Counter deltas the DB worker had not flushed and log
  records still in the queue are lost, the syslog gets "DNS proxy ignored TERM for 5 s, sending KILL", and every
  restart (each pfBlockerNG Unbound-restart path restarts the proxy, `inc:13538-13542`) keeps DNS down for the stop
  time plus the module boot, because `frontend.stop()` closes the listeners first.
- Why the tests miss it: Linux has no kqueue, so the watchers use `Event.wait`, which the stop flag wakes at once.
- Would settle it: time TERM-to-exit of the proxy on pfSense with Python control enabled.

### C2 — An address that cannot be bound at start is never served, and nothing retries
- Reach: `supported` (any address that appears after the proxy starts: DHCP/PPPoE WAN, tracked or SLAAC IPv6, an
  IPv6 address still tentative, a VIP). Confidence: `likely`.
- Where: `proxy:230-239` (`bind_all` logs and skips), `proxy:729-733`, `inc:4131-4144`
  (`pfb_dns_proxy_ensure_running`), `inc:3977-3980`.
- What is wrong: the observation "this address cannot be bound" is made once, at start, and relied on for the life of
  the process. The supervisor (`daemon -r`) only relaunches a proxy that exits, and the proxy exits only when no
  address binds. `ensure_running` restarts a live proxy only when the rc script text changed; the script holds the
  same address list, so it does not change.
- Scenario: boot, or an interface flap. The rc script lists LAN's IPv6 address; the address is not yet assigned (or
  still tentative, `EADDRNOTAVAIL`) when the proxy binds. The proxy logs one warning, serves the other addresses.
  The address arrives a second later. Later applies see a running proxy and an unchanged script.
- Consequence: clients using that address as their resolver get no DNS (port unreachable / RST) until someone
  restarts the service by hand. In non-proxy mode pfSense restarts Unbound on such address events and it rebinds.
  The PR's known limit covers a *changed* address ("reaches the proxy on the next apply"); here the next apply does
  not heal it.
- Would settle it: start the proxy with one `--listen` address absent, add the address, run an apply.

### C3 — Unbound restarting turns every query into an immediate SERVFAIL
- Reach: `default` (pfSense restarts Unbound on its own schedule: interface events, DHCP registration, Resolver
  save; pfBlockerNG applies). Confidence: `likely`.
- Where: `proxy:608-610` (`_ReplyCatcher.error_received` sets the exception), `proxy:625-627` (`OSError` → `None`),
  `proxy:655-659` (TCP: a refused connect is not "reused", so `None`), `proxy:349-351`, `proxy:361-363`.
- What is wrong: the forward waits up to `--timeout` (5 s) for silence, but a connected UDP socket reports
  `ECONNREFUSED` at once while Unbound's port is closed, and the proxy answers SERVFAIL without waiting or retrying.
- Scenario: Unbound restarts (1–3 s, longer with large configs). Every allowed query in that window, over UDP, TCP
  and DoT, gets SERVFAIL straight away.
- Consequence: clients receive a definite failure where, without the proxy, the query would be lost and the stub
  would retransmit after the restart. Stubs do not retry a SERVFAIL the same way; applications see resolution
  errors, and some resolvers cache the failure. This happens on a bystander's ordinary work, many times a day on
  some boxes.
- Would settle it: `service unbound restart` under query load, compare client results with the proxy on and off.

### C4 — One warning line per failed query, into a log that is never rotated
- Reach: `supported` (Unbound down or stalled for a while). Confidence: `sure` for the mechanism.
- Where: `proxy:350`, `proxy:362` (`shim.log_warn` per query), `unbound_shim.py:78-80`, PR body "dns_proxy.log is
  not rotated".
- What is wrong: the overload warnings are deliberately one line per burst (`udp_overloaded`, `tcp_overloaded`,
  `_malformed_reported`); "no reply from Unbound for NAME TYPE" has no such gate.
- Scenario: Unbound is down or its forwarders are dead for an hour on a network doing 200 q/s.
- Consequence: about 700,000 lines an hour into `/var/log/pfblockerng/dns_proxy.log`, which nothing rotates; `/var/log`
  is often a RAM disk on pfSense. Each line is also a synchronous flushed write on the event-loop thread.

### C5 — TCP and DoT queries on one connection are answered strictly one at a time
- Reach: `supported` (DoT clients such as Android Private DNS and stubby send many queries down one connection).
  Confidence: `sure`.
- Where: `proxy:537-546` (read one, `await self.resolve`, write, loop), `proxy:642-659`.
- What is wrong: control leaves at `await self.resolve(...)` and the connection reads nothing more until that query
  finishes. Unbound itself answers pipelined queries out of order.
- Scenario: a phone on DoT sends ten queries; the first needs a slow recursion or Unbound does not answer it.
- Consequence: the other nine wait behind it for up to 5 s (10 s with C7), though several could be answered from the
  block list or from Unbound's cache at once. No test sends two queries without waiting for the first reply.

### C6 — The UDP in-flight cap is checked before the module decides, so a stalled Unbound drops answerable queries
- Reach: `supported` (busy network while upstream resolution stalls). Confidence: `likely`.
- Where: `proxy:565-573` (cap check and drop in `datagram_received`), `proxy:89`.
- What is wrong: all 512 slots are one pool. A query waiting on Unbound holds its slot for up to 5 s; a query the
  module would answer itself needs no upstream at all but is dropped at the same gate.
- Scenario: forwarders become unreachable. Unbound stays up but does not answer within 5 s. At a little over 100
  uncached queries per second (retransmits included) all 512 slots are held.
- Consequence: every new UDP query is silently dropped, including blocked names. Clients that would have received
  an instant block answer now wait and retry; one log line per burst is the only trace. Inside Unbound, cache hits
  and module answers are still served in that state.

### C7 — A timeout on a reused upstream TCP connection is retried, doubling the wait and resending the query
- Reach: `supported`. Confidence: `sure` for the mechanism.
- Where: `proxy:643-659`.
- What is wrong: the comment says only "a connection Unbound closed while idle gets one fresh try, nothing else
  does". The `except` clause also catches `TimeoutError`, and `reused` is true for any second or later query on the
  connection.
- Scenario: second query on a TCP/DoT connection; Unbound takes longer than 5 s.
- Consequence: the proxy closes, reconnects, sends the same query again and waits another 5 s: 10 s before the
  SERVFAIL, with the whole connection stalled meanwhile (C5), and Unbound sees the query twice.

### C8 — `Frontend.stop()` neither cancels nor waits for TCP/DoT handlers
- Reach: `latent` in production (`asyncio.run` cancels leftover tasks before any of them runs again); real for any
  caller that owns the loop, which is what `serve(stop=...)` offers and every test uses. Confidence: `likely`.
- Where: `proxy:487-503`, `proxy:523-532`, `proxy:759-762`, `unbound_shim.py:463-481`.
- What is wrong: `stop()` tracks only UDP tasks in `_tasks`. Stream handlers are created by `asyncio.start_server`;
  `stop()` closes the writers it sees and returns. A handler suspended in `await forward(wire)` (`proxy:360`) is not
  cancelled. A connection accepted just before `server.close()` whose handler has not run yet adds its writer to
  `_clients` after the loop at `proxy:490` and is not closed at all.
- Scenario: stop event set while a TCP query waits on Unbound; the loop keeps running. `serve` goes on to
  `shutdown(module)`: `deinit`, builtins removed, callbacks cleared. Unbound's reply arrives; the handler calls
  `module.operate(MODDONE)` on the deinitialised module.
- Consequence: `NameError` or use of closed DB/log state inside the module, caught and logged as a traceback; the
  handler then writes to a closed transport. In a test process this leaks tasks and state into the next test.

### C9 — 128 connection slots are shared by everyone, with 10 s and 30 s holds
- Reach: `hostile` (also a single misbehaving LAN device). Confidence: `sure` for the mechanism.
- Where: `proxy:523-525`, `proxy:536`, `proxy:539-540`.
- What is wrong: no per-client share. A handshake that never starts holds a slot 10 s; an idle or slow-sending
  connection holds one 30 s per read, renewable for ever by sending one valid query every 29 s.
- Scenario: one host opens 128 connections to port 53 or 853 and trickles.
- Consequence: every other TCP and DoT client is closed at accept for as long as the host keeps it up. Truncated
  UDP answers can then not be retried over TCP.

### C10 — SIGTERM before the handlers are installed ends the process without `deinit`
- Reach: `supported` (a restart requested while the proxy is still starting, which the apply path can do: it starts
  or restarts the proxy and later paths restart it again). Confidence: `suspicion`.
- Where: `proxy:736` (`boot`, can take many seconds with large lists), `proxy:743-757` (handlers added only after
  listeners, observer and `on_ready`).
- What is wrong: until `add_signal_handler` runs, SIGTERM has its default action. During `boot` that is a clean
  kill. After `init_standard` returned and before line 757, the watcher, DB and log threads are already running.
- Consequence: the module's threads die mid-work with no flush; the observer socket file stays (the next start
  replaces it). What a half-finished ledger or marker write leaves behind was not traced; the writes use temp +
  rename, so a stray `.tmp` is the likely worst case.
- Would settle it: send TERM in the window and inspect `/var/unbound` and the status ledger.

### C11 — The overload warnings are re-armed only when the count returns to zero
- Reach: `supported`. Confidence: `sure` for the mechanism.
- Where: `proxy:553-554` (`tcp_overloaded` cleared only when `_clients` is empty), `proxy:587-588`.
- Scenario: a network with long-lived DoT connections never has zero TCP clients. The cap is hit once in week 1 and
  again, for hours, in week 3.
- Consequence: the second and every later overload is silent; the operator sees one old line and no sign that
  connections are being refused now.

### C12 — "Running" means the pidfile exists, which daemon(8) writes before the proxy can serve (outside the scoped files)
- Reach: `default`. Confidence: `suspicion`.
- Where: `inc:12226-12228` (`isvalidpid`), `inc:4115-4124` (`pfb_dns_proxy_await_running`), `inc:13079`,
  `inc:13087-13088`, `inc:4061` (`daemon -r -R 5 ... -p childpid`).
- What is wrong: the child pidfile is written at fork. The proxy then binds, drops root and boots the module, which
  takes seconds to minutes. A proxy that fails at boot is relaunched every 5 s and has a valid pidfile most of the
  time.
- Scenario: apply restarts the proxy, waits "up to 5 s", sees the pidfile after 100 ms and judges convergence, module
  wiring and liveness as good while port 53 is not yet answered, or while the proxy is in a crash loop.
- Consequence: the apply log says "completed" and the widget shows the module host as live during an outage.
- Would settle it: read what `daemon(8)` on the shipped FreeBSD does with `-p` on child exit, and make
  `init_standard` fail once.

### C13 — Observer reports are lost silently whenever the proxy's loop is busy
- Reach: `supported` (forwarding mode under load, or during a list rebuild). Confidence: `suspicion`; the socket
  buffer sizes are from memory (FreeBSD `net.local.dgram.recvspace` 16 KiB, `maxdgram` 8 KiB), not looked up.
- Where: `pfb_upstream_observer.py:91-94` (non-blocking `sendto`, `OSError` swallowed), `proxy:595-596`, `proxy:96`.
- What is wrong: the receiver is the single event-loop thread, which also runs every `operate` call, every blocking
  log write (C4) and shares the GIL with a rebuild. The send side drops on a full buffer by design, with no count.
  A report near the proxy's own 8192-hex-digit option cap exceeds the datagram limit and is dropped the same way.
- Consequence: upstream blocks go unlogged and uncounted in exactly the busy periods, and nothing says so.

### C14 — `stop()` removes whatever is at the observer path; `serve_observer` replaces it in three unprotected steps
- Reach: `latent` (the rc script refuses to start over a live proxy; a manual second instance or a test is what
  reaches it). Confidence: `sure` for the mechanism.
- Where: `proxy:437-448` (`lstat`, `unlink`, `bind`, `chmod`), `proxy:494-499`.
- Scenario: a second proxy starts in the same `--module-dir` while the first runs. It unlinks the first one's live
  socket and binds its own. When the first stops, it unlinks the second one's socket.
- Consequence: the surviving proxy keeps a bound socket with no name; the observer's `sendto` fails with `ENOENT`
  for ever, silently, and upstream-block logging is off until a restart.

### C15 — GIL sharing with the reload thread slows every query during a rebuild
- Reach: `default` (every list update that takes the zero-downtime path). Confidence: `suspicion`.
- Where: `proxy:321-325` and the whole loop; `module:919-955`, `module:6186` (`rebuild_and_swap` on a thread).
- What is wrong: inside Unbound only the two `operate` calls of a query need the GIL. In the proxy every step does:
  receive, parse, PROXYv2 header, socket creation, relay. Each return from `select` must wait for the CPU-bound
  builder to give the GIL up (5 ms switch interval).
- Consequence: per-query latency rises by several 5 ms waits for the length of the rebuild, and throughput drops;
  with C6 the in-flight cap is reached sooner. Not measured.

### C16 — Tests do not force the overlaps this code depends on
- Reach: `default` (test integrity). Confidence: `sure` that the cases are absent or timed; listed per item.
- `tests/dns_proxy/test_hostile.py:292`: `sleep(0.1)  # let the upstream's close arrive` is a timing barrier. Whether
  the close has arrived decides which path runs (write error or EOF on read); both end in the retry, so the test
  passes either way and does not pin either.
- `tests/dns_proxy/test_hostile.py:146-176`: the claim "four in flight, six dropped" holds only while all ten
  datagrams are read within the 0.3 s forward timeout; a stalled runner frees a slot and forwards a fifth.
- No test covers: two queries pipelined on one TCP/DoT connection (C5); a refused upstream (C3; port 9 is used only
  where nothing is forwarded); a timeout on a reused upstream connection (C7); `stop()` with a TCP query in flight
  (C8); a snapshot swap or a control command between a query's `NEW` and `MODDONE` passes; `deinit` time with the
  kqueue waiter (C1, not reachable on Linux).
- `tests/dns_proxy/test_connection_limits.py:338-349`: the slot order rests on asyncio accepting and starting
  handlers in connection order (comment at line 342). True for the current selector loop; assumed, not forced.

### C17 — Queries that arrived during boot are answered after it, all at once
- Reach: `default`. Confidence: `likely`.
- Where: `proxy:204-209` (docstring: datagrams wait in the socket), `proxy:736`, `proxy:743`.
- What is wrong: `boot` blocks the loop for the whole list load. Datagrams and TCP connections queue in the kernel.
  When serving starts they are all processed, though their senders gave up or retried long before.
- Consequence: a burst of stale forwards to Unbound and of replies to ports that may be closed or reused by a later
  query of the same client; the retries of the same queries are in the same buffer, so each is answered several
  times. Mostly waste; a reply to a reused source port with an old ID is dropped by the stub.

## 2. Inventory

Obligations: O1 observe-then-act, O2 state across a suspension, O3 protection complete, O4 bystanders, O5 progress,
O6 lifecycle overlap, O7 tests force the overlap. `2nd` = had the second look.

| # | Actor / shared thing | Readers and writers | Verdicts |
|---|---|---|---|
| A1 | Event-loop thread: `Frontend` counters and sets (`udp_inflight`, flags, `_clients`, `_tasks`, `_servers`, `_udp`) | loop only | O1 holds: cap check `proxy:523` and `add` at `:532` have no `await` between them; `udp_inflight` changes in `datagram_received` and in a `finally`. O3 holds: no thread touches them. O5: C6, C9. O6: C8. `2nd`: a task cancelled before its first step skips the `finally` (only at stop, harmless); C11 filed. |
| A2 | One UDP query (`_handle` → `resolve` → `_forward_udp`) | loop | O2 holds: after the await it uses only its own `qstate`, `query`, `addr`. Reply socket is connected, so only the upstream can answer; the ID check covers stray datagrams. O5 holds: `wait_for(result, timeout)`. O4: C3. `2nd`. |
| A3 | One TCP/DoT connection (`_tcp_client`, `_TcpUpstream`) | loop, one handler per connection | O2 holds for `_reader/_writer`: used by one coroutine, sequentially, so no interleaved replies. O5: C5, C7, C9; every read and the drain are bounded. O6: C8. `2nd`. |
| A4 | DoT handshake after the cap check (`proxy:534-536`) | loop | O1 holds: the handler's first step runs before the transport's first read callback, and `start_tls` pauses reading, which cancels a queued read handle; traced through CPython 3.11 `selector_events`/`base_events` from memory, so `assumed` for other Python versions (eager tasks would not change the order here). `2nd`. |
| A5 | Module `operate` on the loop thread vs the module's own threads (reload, control, query watcher, DB, async, log) | shared `pfb`, `_snapshot`, `decisionDB` | O3 `assumed`: same threads and same GIL-atomic rebinding as inside Unbound; the proxy adds no reader or writer. Not re-audited inside the module. O5: C15; `pfb_async`, `pfb_db_enqueue` and the log handler use `put_nowait`, so the loop does not block on a full queue (read). |
| A6 | Snapshot swap or control command between `NEW` and `MODDONE` of one query (`proxy:358-372`, `:384-404`) | loop + watcher threads | O2 `assumed`: the same interleaving exists inside Unbound; the proxy keeps nothing of its own across the await except `qstate` and `unchanged` (identity compare, safe). Untested (C16). `2nd`. |
| A7 | `shim.callbacks`, `builtins`, `sys.modules`, CWD (`unbound_shim.py:437-481`) | loop thread at boot and shutdown; module threads read builtins | O6: threads that outlive a timed-out join run on after `uninstall()` removed the names: `NameError` in a daemon thread at exit, harmless in production; part of C8 for loop-owning callers. |
| A8 | Shutdown: `stop` event → `frontend.stop()` → `module.deinit` vs rc stop loop | loop, module threads, `sh` | O5/O6: C1. |
| A9 | Start: bind, drop root, boot, serve, signal handlers | proxy, kernel queues | O1: C2. O6: C10, C17. Threads start only after `setuid` (read: `proxy:734-736`), holds. |
| A10 | Unbound (bystander: restarts, slow, idle-closes TCP) | proxy forwards | O4: C3, C4, C6, C7. Idle close: one retry, holds (`proxy:655-658`). |
| A11 | Observer inside Unbound → Unix datagram socket → loop | Unbound threads write, loop reads | O3 holds: one datagram per report, `sendto` by path each time, so a proxy restart needs no reconnect. O5 holds on the Unbound side (non-blocking). O4: C13. O6: C14. |
| A12 | daemon(8) supervisor, pidfiles, rc start/stop, PHP predicates | `sh`, PHP, daemon | O1: C12. Start runs `rc_stop` first and refuses over a survivor (read `inc:4057-4058`), holds. Signalling both pids at once: `assumed` that daemon(8) exits instead of relaunching when TERM and SIGCHLD race. |
| A13 | Second proxy instance | sockets, observer path, module marker files | Ports: second instance cannot bind, exits. O3: C14. Marker/ledger `.tmp` names are fixed, so two module hosts would collide; reachable only with two instances, `latent`, not filed separately. |
| A14 | Old Unbound-hosted module and the proxy-hosted module at toggle time | same marker, ledger, sqlite, log files | `assumed` no overlap: Unbound is restarted without the module before the proxy starts (`inc:12533`, `:13538`), and the proxy is stopped under the lock before the restore (`inc:12409`). PHP ordering read only at these call sites. `2nd`: unexamined beyond that. |
| A15 | `config.xml` read by `--dot` at start vs a concurrent pfSense config write | PHP writes, proxy reads once | `assumed` holds: pfSense writes config by temp file and rename (not read here). A parse failure would leave DoT off until restart. |
| A16 | Person or cron acting during an operation (apply during start, restart during rebuild) | PHP, rc | C1 scenario B, C10, C12. |
| A17 | Tests of concurrent behaviour | — | O7: C16. `test_no_module.py:200-217` uses the drop log line as a barrier, holds. `test_connection_limits.py` uses a finished-handler queue, holds. |
| A18 | `pfsense_dot.server_context` temp directory | one process | holds: `TemporaryDirectory` with a random name, `O_EXCL` files. |

## 3. Outside my lens

- `proxy:447-448`: the socket is bound, then `chmod` 0600; between the two its mode comes from the umask.
- `proxy:605`: an upstream reply is matched on the 2-byte ID only; safe only because the socket is connected.
- `proxy:756-757`: SIGHUP keeps its default action, so a HUP kills the proxy (the supervisor relaunches it).

## Not checked

- Thread safety inside `pfb_unbound.py` itself (treated as unchanged from the Unbound-hosted case).
- daemon(8) behaviour when TERM reaches supervisor and child together, and when the child pidfile is removed.
- FreeBSD Unix datagram buffer sizes (C13) and real shutdown timing on pfSense (C1): from reading and memory only.
- The PHP config lock and the move/restore ordering beyond the call sites named in A14.
- `tests/smoke/test_smoke_dns_proxy.py` and the PHP tests.
- CPU cost of regex evaluation on the single loop thread.
