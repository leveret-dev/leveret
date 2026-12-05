# Concurrency review, run A

Checkout `pfb-3517` @ `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Scope: Python under `src/usr/local/pkg/pfblockerng/dns_proxy/` and `tests/dns_proxy/`. The shipped module `pfb_unbound.py` and the rc stop in `pfblockerng.inc` were read where the proxy calls them.

Pre-walk: the scout failed before writing `out8-grok/A/prewalk-concurrency.md` (Claude API rate limit). The review did not use it. Nothing was run.

Platform check: CPython 3.13 asyncio on this host (`selector_events.py`, `base_events.py`, `streams.py`, `transports.py`). pfSense's interpreter was not executed.

## Candidates

### 1. A DNSBL regex match freezes every client and every timer

- Reach: supported
- Confidence: sure
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:321` (`Frontend._operate` / `resolve`), `src/usr/local/pkg/pfblockerng/pfb_unbound.py:5210` and `:5337`
- What is wrong: `resolve` calls `module.operate` synchronously on the single asyncio thread. The module's own comment states that `re` does not release the GIL and that a match cannot be interrupted; the 100 ms evict ceiling is measured only after `pattern.search` returns. While that search runs, the loop does not read sockets, does not fire `asyncio.wait_for` deadlines (`--timeout`, the 30 s TCP idle timeout, the 10 s DoT handshake timeout), and does not run the SIGINT/SIGTERM handlers installed at `pfb_dns_proxy.py:756`.
- Scenario: DNSBL is on, a loaded pattern passes the static shape gate, and one query (UDP, TCP, or DoT) makes `pattern.search` backtrack for a long time. Other clients are already connected or send during the match. An operator may also send SIGTERM (service restart) during it.
- Consequence: Every client of the proxy stops being read and stops being answered for the whole match, not one query. A client already inside `--timeout` or the TCP idle timer is held past that deadline with no SERVFAIL and no close until the match returns. SIGTERM is ignored until then; the rc script (`pfblockerng.inc:4087`) SIGKILLs only if a stop was already in progress and 5 s have elapsed. After the match returns, the pattern is evicted, so the next query is fine; the stall already happened.
- Reasoning: Unbound's contract, written at `pfb_unbound.py:5210`, is that the first catastrophic match blocks one query thread. The proxy has no second thread that can poll client sockets. `evaluate_domain` runs inside `operate` on both NEW and MODDONE (`pfb_unbound.py:7583`), which `resolve` calls directly (`pfb_dns_proxy.py:358` and `:372`).

### 2. Restart closes the listen sockets and then loses the shutdown race to SIGKILL

- Reach: supported (ordinary on a FreeBSD box while a list rebuild is running; possible on any restart)
- Confidence: likely
- Where: `pfb_dns_proxy.py:487` (`Frontend.stop`), `pfb_dns_proxy.py:759` (`shutdown` immediately after), `pfb_unbound.py:550` (`RELOAD_POLL_INTERVAL = 2.0`), `pfb_unbound.py:1022` (kqueue `control` timeout, stop Event not observed), `pfb_unbound.py:3970` (joins of 5 s, three watchers then the DB worker), `pfblockerng.inc:4067` (TERM at 0 s, KILL at 5 s)
- What is wrong: `stop()` closes the listening sockets and the client writers, then `shutdown()` calls `deinit` on the event-loop thread. `deinit` joins the reload, control, and query watchers for up to 5 s each. On FreeBSD those threads wait in kqueue (`_ReloadKqueueWaiter.wait`), and the stop Event does not wake that wait; the Linux fallback (`Event.wait`) does, and the comment at `pfb_unbound.py:971` says so. A watcher inside `rebuild_and_swap` does not look at the stop Event until the build returns. The supervisor sends SIGKILL 5 s after SIGTERM.
- Scenario: Operator or PHP restarts `pfb_dns_proxy` (including the reload fallback that restarts because a swap did not confirm). The process is on FreeBSD, so the watchers use kqueue. Either they are all blocked in a wait that has just started (up to 2 s + 2 s + 2 s), or the reload watcher is inside a list build that takes longer than 5 s.
- Consequence: The port is already closed (`Server.close` closes the fd in `selector_events._stop_serving`), so clients get connection refused, but the pid is still alive so rc will not start the replacement. At about 5 s the process is SIGKILLed, usually before `deinit` reaches `pfb_db_queue.put(("stop",))` (`pfb_unbound.py:4001`) and the locked connection close. Counter deltas still in the DB worker's memory are dropped. sqlite's own crash recovery keeps the file consistent; the increments are simply gone. A list build in progress is aborted. In-flight TCP handlers are not in `Frontend._tasks` (`pfb_dns_proxy.py:460` only tracks UDP tasks), so they are not cancelled by `stop()`; SIGKILL drops them.
- What would settle it: time a FreeBSD `rc_stop` with the three watchers idle in kqueue, and one with `rebuild_and_swap` running, and see whether the process exits 0 or dies on KILL, and whether the DB worker logged a final flush.

### 3. The upstream TCP write wait has no deadline

- Reach: hostile
- Confidence: sure
- Where: `pfb_dns_proxy.py:650` (`_TcpUpstream.__call__`)
- What is wrong: The client-facing `writer.drain` is wrapped in `asyncio.wait_for(..., TCP_IDLE_TIMEOUT)` (`pfb_dns_proxy.py:546`). The upstream `await self._writer.drain()` is not. asyncio's write high-water mark is 64 KiB (`transports._FlowControlMixin`, high = 64 * 1024). A TCP DNS message is allowed to be 65535 bytes; plus the 2-byte length and the PROXYv2 header written just above the query, one write can exceed that mark and pause the protocol. `drain` then waits until the buffer falls under the low-water mark. Nothing cancels that wait. The `--timeout` on the following `readexactly` is never reached while `drain` is paused.
- Scenario: A client sends one TCP or DoT query whose framed size does not fit in what the kernel will still accept on the upstream socket (a query on the order of the 64 KiB asyncio limit, or smaller if the send buffer is already full), and Unbound is not reading that connection.
- Consequence: That client connection is held until the peer reads or the process dies. It occupies one of the 128 TCP/DoT slots (`MAX_TCP_CLIENTS`). The 30 s idle timer does not apply, because the handler is not in `readexactly`. Filling the cap this way stops every new TCP and DoT client (`_turn_away`). UDP is unaffected.
- Reasoning: A normal small query fits in the kernel buffer, `drain` returns, and the read timeout bounds the wedged-Unbound case. The unbounded path is only the paused-transport path. The code still has no deadline on it.

### 4. A late UDP reply can be accepted on a recycled local port

- Reach: supported
- Confidence: suspicion
- Where: `pfb_dns_proxy.py:604` (`_ReplyCatcher.datagram_received`) and `:613` (`_forward_udp`)
- What is wrong: Each forwarded UDP query opens its own connected socket and accepts the first datagram whose first two bytes equal the query id. On timeout the socket is closed (`:628`). UDP has no TIME_WAIT, so the next query can be given the same local port. A reply Unbound emits after the timeout is still addressed to that port. The catcher does not check the question name, only the id.
- Scenario: Query A times out (default 5 s, or Unbound answers late). Query B, same id (the client chose it, or the SafeSearch chase used `secrets.randbits(16)`), is assigned the same ephemeral port before A's reply arrives.
- Consequence: B's client is given A's DNS payload. If the names differ, the client caches the wrong answer.
- What would settle it: whether `create_datagram_endpoint(..., remote_addr=upstream)` can reuse a local port that a just-closed connected socket used, on FreeBSD, while a datagram from 127.0.0.1:5353 is in flight. Id collision is 1/65536 per such reuse.

### 5. Replacing the observer socket is check-then-act

- Reach: latent
- Confidence: likely
- Where: `pfb_dns_proxy.py:437` (`serve_observer`)
- What is wrong: The proxy `lstat`s `pfb_upstream.sock`, and if it is a socket, `unlink`s it, then `bind`s, then `chmod 0600`. Those are separate steps. The directory is the module dir (`/var/unbound`), which the unbound user can write, and `boot()` has already dropped to `--user unbound` and started the module's threads before `serve_observer` runs (`pfb_dns_proxy.py:734` then `:747`).
- Scenario: Two proxy processes, or any other process running as unbound, replace the path after the `lstat` (so a non-socket is unlinked) or bind the path in the window after `unlink`. The rc start path calls `rc_stop` first (`pfblockerng.inc:4058`) and refuses to launch over a live pid, so a second supervised instance is not the normal start.
- Consequence: The loser either serves with upstream-block detection off (bind fails, one error line) or sits on an unlinked inode while Unbound's `sendto` of the path delivers reports to the other socket. Reports carry client address, qname, qtype, and EDNS. A file that appeared at that path between `lstat` and `unlink` is deleted.
- What would settle it: nothing further about the steps; they are visible. Whether a supervised restart can overlap two processes is the open part (candidate 2's SIGKILL vs `daemon -r`).

### 6. The concurrent two-client test does not force the overlap it names

- Reach: supported
- Confidence: likely
- Where: `tests/dns_proxy/test_integration_unbound.py:451` (`test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer`), `tests/dns_proxy/frontend_helpers.py:131` (`FakeAuthoritative` delay), `test_integration_unbound.py:218` (`AUTHORITATIVE_DELAY = 0.3`)
- What is wrong: The test says the bypassed client and the filtered client ask "at the same moment", and the fake authoritative holds each reply for 0.3 s on a `threading.Timer` so that "queries that arrive together are all in flight". Nothing in the test fails if the two queries were handled strictly one after the other. The assertions (filtered client gets the VIP, bypassed client gets the real CNAME chain) are true of a serial run, because each query has its own `qstate` and the bypass check skips DNSBL for that client only (`pfb_unbound.py:7515`). There is no barrier that records "both queries were inside the proxy before either MODDONE", and the 0.3 s timer is the only thing that makes the overlap likely.
- Scenario: A regression that shares one verdict across two in-flight queries (the decision memo, or Unbound's reply) is scheduled so the first query finishes before the second is read. The delay is also skipped if the authoritative fixture is not on the path Unbound actually uses.
- Consequence: The test stays green without ever having run the interleaving it is there to pin (issue #3508 through the proxy).
- What would settle it: a barrier the authoritative server opens only after it has seen both queries, and an assertion that this happened.

## Inventory

Actors and what they share with the proxy:

| Actor | Shares | Readers / writers |
| --- | --- | --- |
| Other queries on the one event loop (UDP tasks, TCP handlers, DoT, SafeSearch chase calling `forward` again) | `Frontend` counters and sets, one `module` globals, per-query `qstate` | Event-loop thread only, except the module globals below |
| Module threads started by `boot` → `init_standard`: reload watcher, control watcher, query watcher, DB worker, async log worker | `_snapshot`, `decisionDB`, `pfb[...]`, sqlite, log files, regex strike sets | Watchers write; `operate` on the loop reads and writes `decisionDB` |
| Unbound (upstream TCP/UDP) and `pfb_upstream_observer.py` inside it | Upstream connections; Unix datagram `pfb_upstream.sock` | Proxy writes queries and reads replies; observer `sendto`s reports; proxy reads them |
| Supervisor `daemon -r -R 5` and `pfb_dns_proxy.sh` stop | Process lifetime, pidfiles, listen port | Script signals TERM then KILL; proxy handles TERM only after `add_signal_handler` |
| Kernel / CPython | GIL, UDP ephemeral ports, socket buffers, kqueue | Described in the candidates |
| A second proxy process | Listen port, `pfb_upstream.sock`, module dir files | Prevented by rc while the pid is alive; not prevented after a crash of that check |
| Operator | SIGTERM, list publish, control file, config.xml | Cert/config are read once before serve |

### Obligation 1 — observation then action

- TCP/DoT cap check then `_clients.add` (`pfb_dns_proxy.py:523` to `:532`). Holds. No `await` between the check and the add, and only this thread runs handlers. A peer that is already gone is rejected before the add.
- UDP inflight check then increment then `spawn` (`:567` to `:573`). Holds. `datagram_received` runs to completion on the loop; the spawned task does not run until it returns. Decrement is in `_handle`'s `finally` (`:585`). The overloaded flag flips in that same straight-line stretch.
- DoT `start_tls` vs ClientHello (`:534`). Holds on CPython 3.13. `StreamWriter.start_tls` calls `loop.start_tls`, which `pause_reading()` and `set_protocol` before its first real wait (`base_events.py:1341`). `drain()` inside `start_tls` does not suspend when the write side is not paused, which it is not on a new connection. A yield before `pause_reading` would leave the ClientHello in `StreamReader` and the handshake would sit until `TLS_HANDSHAKE_TIMEOUT`.
- Observer `lstat` → `unlink` → `bind` → `chmod` (`:437`). Does not hold. Candidate 5.
- UDP reply id vs the query that was sent (`:604`). Does not hold across close/rebind. Candidate 4.
- `operate` NEW, then `await forward`, then `operate` MODDONE (`pfb_dns_proxy.py:358` to `:376`). Holds for the snapshot. Each `operate` takes `_snapshot` once (`pfb_unbound.py:7526`); a swap during the await is one generation or the other. `decisionDB` entries are stamped with `snap_gen` and a foreign generation is not reused (`:6465`). That is the same window Unbound has between NEW and MODDONE.
- Group-policy bypass vs a block memo stored by another in-flight query. Holds on this thread. A bypassed query never appends the name to `validate` (`pfb_unbound.py:7532`), so it does not read the other client's memo.
- Upstream TCP "connection still good" then write/read (`_TcpUpstream.__call__`). Holds for a single handler: one query at a time, and any `OSError` / timeout / short read closes the socket. A reused connection that Unbound already closed is tried once more (`:657`). The test `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once` covers that. The `drain` wait itself has no deadline. Candidate 3.

### Obligation 2 — state across a yield

- `qstate`, the captured snapshot local, and `relay` bytes are local to the task. Holds. Another task's `operate` cannot see them. The module globals they close over can change at any `await`; the generation stamp is what makes the DNSBL memo valid afterwards (obligation 1).
- `_TcpUpstream._reader/_writer` across `await drain` / `await readexactly`. Holds for one task. Nothing else calls `__call__` or `close` on that object. `close` from the handler `finally` runs only after `__call__` returns or raises, including `CancelledError` (it is not swallowed by the `except` at `:655`).
- `udp_inflight` across `await resolve`. Holds. The increment is before the first await of the task; the decrement is in `finally`, so cancel at an await still decrements. Cancel before the task body runs (shutdown snapshot) can skip `finally`; the process is exiting and nothing reads the counter after that.
- DoT slot held across `await start_tls` (`:532` add, then `:536`). Holds. The slot is taken before the handshake and released in `finally`. A failed or timed-out handshake drops the slot.
- `callbacks` dict in the shim, read by `fire_reply_callback` / `fire_query_response` after an await. Holds on this thread. `uninstall` clears it only from `shutdown`, which runs after `stop()` with no await in between, and production `asyncio.run` cancels leftover tasks before they resume (see obligation 6).

### Obligation 3 — protection covers every reader and writer, including a dead holder

- `Frontend` counters, `_clients`, `_tasks`, `_malformed_reported`. Holds. Only the event-loop thread touches them. No lock is needed. A failed UDP task still decrements in `finally`.
- `decisionDB` (`_LruCache` lock, `pfb_unbound.py:6488`). Holds for the dict operations (`get` / `__setitem__` / `clear`). The lock does not cover later mutation of the `Decision` object (`dec.dnsbl = ...` at `:7593`). Two event-loop `operate` calls do not overlap. The query-watcher thread's use of that object was not read (Not checked).
- `_snapshot` rebind (`pfb_unbound.py:6247`). Holds. One assignment, and `operate` uses the local it loaded.
- sqlite. Holds on the query path: `pfb_db_enqueue` is `put_nowait` or drop (`:3163`), so the loop does not take `_db_lock`. `deinit` closes connections under `_db_lock` (`:4008`). If SIGKILL arrives first, the holder is the dead process; the kernel releases the file lock. Candidate 2 is lost buffered deltas, not a stuck lock.
- Observer socket mode 0600. Does not fully hold. `chmod` is after `bind`. With umask 022 the pre-chmod mode is not other-writable, so the window is not a write hole under that umask. umask is not set by `pfb_python.sh` or the rc script. Candidate 5 covers the unlink/bind race, which no lock or mode fixes.
- Dead holder of the listen port. Holds. `Server.close` closes the fd (`selector_events.py:754`). A SIGKILLed process releases it too. The pidfile, not the port, is what delays the next start (candidate 2).

### Obligation 4 — bystanders

- Reload watcher publishing a new list while queries run. Holds for torn matcher state (one snapshot ref). Does not hold for progress: the builder is Python on another thread, but the only thread that can `recv` client sockets needs the GIL. Default switch interval lets the loop run in gaps, so this is a stall for the length of the build, not a single unbounded `re` call. Distinct from candidate 1, which does not release the GIL at all. Confidence on the length of the GIL holds inside `dnsbl_build_from_manifest` is suspicion; that function body was not read.
- Control watcher and query watcher. Assumed for their file formats. They are the module's existing daemons; the proxy does not add a second caller. Not re-derived here.
- Unbound rewriting replies (RA/AA/EDNS). The proxy does not use the relayed reply for upstream-block detection; the observer socket does. Holds. A report is applied by `relay_upstream_response` → `fire_query_response` on the loop, synchronously, so it does not re-enter `operate`. A full Unix socket drops the report in the observer (`pfb_upstream_observer.py:93`) and does not block Unbound.
- `daemon -r` restarting a crashed child after `-R 5`. Holds for overlap with a dead child. The stop script signals both the supervisor pid and the child.
- Log writers (`pfb_log` → QueueListener, else a direct append). Holds on the steady-state path (`put` to the listener). The direct append is the init/fallback path.
- Person editing `config.xml` or the certificate while the process is up. The files are read once in `_dot_setup` before the loop (`pfb_dns_proxy.py:724`). No shared live state. A change is invisible until restart. Not a race.

### Obligation 5 — waits are bounded, and who else waits

- UDP upstream `wait_for(result, timeout)` (`:625`). Holds. Default 5 s, one socket, one inflight slot. Other UDP queries proceed up to `MAX_UDP_INFLIGHT`.
- TCP client read and client `drain` (`:539`, `:546`). Holds. 30 s. Occupies one of 128 slots.
- DoT handshake (`:536`). Holds. 10 s. Occupies one slot.
- Upstream connect and upstream read (`:647`, `:653`). Holds. `--timeout`.
- Upstream `drain` (`:652`). Does not hold. Candidate 3.
- `operate` / `pattern.search`. Does not hold. Candidate 1. Everyone on the loop waits, including the timers above.
- `deinit` `Thread.join(timeout=5)` (`pfb_unbound.py:3973` and the following joins). The join itself is bounded, but it is on the event-loop thread after the listen fd is closed, and the rc kill bound is also 5 s. Does not hold as a shutdown budget. Candidate 2.
- `await stop.wait()` (`pfb_dns_proxy.py:758`). Holds. It is the process lifetime, released by SIGINT/SIGTERM once the handlers are installed. Before they are installed (during `boot`, which can be a long list load), SIGTERM still has the default disposition and kills the process. That wait is not the proxy's.
- Reload kqueue wait (`RELOAD_POLL_INTERVAL` 2 s). Holds for the watcher. It does not keep the join short (candidate 2).
- sqlite `timeout=100000` (`pfb_unbound.py:2942`). Assumed not on the query path while `db_worker` is up, because `pfb_db_enqueue` does not call `_db_apply` then. The sync fallback is when the worker is down. Not traced through every caller.

### Obligation 6 — lifecycle overlaps

- SIGTERM vs in-flight queries. UDP tasks are cancelled and awaited (`pfb_dns_proxy.py:500`). TCP/DoT handlers are not in `_tasks`. Their writers are closed. `shutdown` then `deinit` runs with no further await, so a handler parked in `await forward` does not resume in the middle of `deinit`. `asyncio.run` then cancels whatever is left (`runners` cancel-all after `run_until_complete`). Holds for "operate after uninstall" on the production `main()` path. A handler that is already on the ready queue is queued before `serve` resumes from `stop()`, because IO scheduling precedes the ready queue, so it runs while the module is still up. Assumed for an embedder that calls `serve()` and keeps the loop running afterwards without cancelling handlers.
- SIGTERM during `boot()` (handlers not installed yet). The process dies on the default SIGTERM. Threads may already have been started near the end of `init_standard`. Same abruptness as candidate 2, without the closed-port-but-pid-alive stretch, because the listen sockets get closed by process death. Not filed separately.
- SIGTERM vs list rebuild. Does not hold. Candidate 2.
- `stop()` vs a UDP datagram already queued as `_read_ready`. Holds on 3.13: `DatagramTransport.close` removes the reader and, when the send buffer is empty, increments `_conn_lost` before the next await; `_read_ready` returns immediately when `_conn_lost` is set. A non-empty send buffer skips the `_conn_lost` increment; a callback already queued could `spawn` a task after the cancel snapshot. That task is outside `stop()`'s `gather`. Production `asyncio.run` still cancels it after `serve` returns. Latent, no user-visible effect found beyond candidate 2's SIGKILL.
- Second `serve` / second process vs the port and the observer socket. Listen bind fails the second address (UDP does not set `SO_REUSEADDR`; TCP `SO_REUSEADDR` does not steal a live listener). Observer path does not hold. Candidate 5.
- Privilege drop vs threads. Holds. `drop_privileges` (`:149`) runs before `boot`, so the watchers are created as the target user. `setuid` is not concurrent with another thread.
- DoT PEM files (`pfsense_dot.py:102`). Holds for threads: `server_context` finishes, and the `TemporaryDirectory` is gone, before `boot` starts threads. A crash in that window leaves 0600 files in a 0700 directory until `/tmp` is cleaned. Not filed; no concurrent reader in this program.

### Obligation 7 — tests force the interleaving

- `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer`. Does not hold. Candidate 6.
- `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line` (`test_hostile.py:146`). Holds. All 10 `sendto`s happen before the first `await`, and the cap is applied inside `datagram_received` before any task awaits. The 0.3 s sleep waits for the four timeouts; it is not what decides who was dropped. Upstream is silent, so nothing completes early and frees a slot.
- `test_no_module.py` UDP cap case (second datagram dropped while the first is in flight, barrier on the log line). Holds on the same reason: the counter is updated before the handler awaits. Not re-read line by line this pass; the assertion shape was seen in the earlier grep (`dropped` event, `max_udp_inflight=1`).
- `udp_concurrent` / `tcp_concurrent` (`frontend_helpers.py:275` and `:295`). They submit real parallel I/O. They do not claim a specific interleaving except the two-client test above. A pass does not prove a particular schedule.
- No test cancels the process under a kqueue wait or a running `rebuild_and_swap`, and none pauses `drain` on the upstream writer. Candidates 2 and 3 are untested.

## Outside my lens

- `unbound_shim.storeQueryInCache` returns True and stores nothing (`unbound_shim.py:110`). SafeSearch still takes `MODULE_RESTART_NEXT` (`pfb_unbound.py:7383`). The proxy then chases the target itself (`_chase_cname`). That chase is a second query forwarded as the same client, so an upstream-block report for the SafeSearch target is logged against the client.
- `_chase_cname` (`pfb_dns_proxy.py:401`) says an unparseable chase reply is a SERVFAIL; that depends on `WireError` escaping into `resolve`'s `except Exception`. It does (`WireError` subclasses `ValueError`). Noted while reading, not pursued.

## Not checked

- `dnsbl_query_answer` / the ADR-65 query watcher against `decisionDB` (whether it writes a `Decision` the query path also mutates).
- Body of `dnsbl_build_from_manifest` (how long it holds the GIL). The stall in obligation 4 stays a suspicion.
- `daemon(8)` source: whether SIGTERM to the supervisor can respawn the child while the old child is still inside `deinit`.
- pfSense's Python (3.11+) `start_tls` against the 3.13 source used here.
- PHP `restart_service` timing beyond the generated rc script.
- Every row of `tests/dns_proxy/test_connection_limits.py` and `test_dot.py` (cap and handshake behavior was taken from production code; those tests were not read through).
