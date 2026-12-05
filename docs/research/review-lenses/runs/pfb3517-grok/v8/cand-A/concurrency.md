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
