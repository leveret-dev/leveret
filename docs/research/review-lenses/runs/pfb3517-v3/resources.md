# Resources lens: PR 3517 Python part, discovery

Nothing was run; every candidate is from reading the code. Paths: `P/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `T/` = `tests/dns_proxy/`.

## 1. Candidates

| # | Impact | Reach | Sure | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | High | hostile; default at a lower rate | sure (code), likely (disk outcome) | `P/pfb_dns_proxy.py:350,362` | One log line per query that Unbound does not answer in time, into a log that is never rotated. |
| C2 | Medium | default (WAN or forwarder outage on a busy LAN); hostile | likely | `P/pfb_dns_proxy.py:567-573` | UDP cap is checked before the proxy knows whether the query needs Unbound, and there is no per-client share. |
| C3 | Medium | default (DoT clients reuse connections) | sure | `P/pfb_dns_proxy.py:642-659` | `--timeout` (5 s) is not the bound on waiting for Unbound over TCP/DoT; a timed-out query on a reused connection is sent twice. |
| C4 | Medium | default for DoT/TCP clients that pipeline | sure | `P/pfb_dns_proxy.py:537-546` | One query at a time per TCP/DoT connection: one slow name stalls every query behind it. |
| C5 | Medium | supported (several TCP/DoT clients); hostile | suspicion | `P/pfb_dns_proxy.py:90,523` | TCP cap of 128 is larger than what Unbound accepts on the loopback PROXYv2 port. |
| C6 | Low | hostile | sure | `P/pfb_dns_proxy.py:523-554` | No per-client share and no lifetime limit on TCP/DoT slots. |
| C7 | Medium | supported (forwarding mode, load) | suspicion | `P/pfb_upstream_observer.py:92-94`, `P/pfb_dns_proxy.py:445-452` | Observer reports are lost silently when the Unix datagram buffer is full. |
| C8 | Low | hostile upstream; supported (FreeBSD datagram limit) | suspicion | `P/pfb_dns_proxy.py:95-97` | Report size caps do not match the transport or the stated reason. |
| C9 | Low | default | sure (statement), likely (effect) | `P/pfb_dns_proxy.py:207-208` | "UDP datagrams wait in the socket … so none is lost while the module boots" holds only up to the socket buffer. |
| C10 | Low | supported (large lists, busy queues) | suspicion | `P/pfb_dns_proxy.py:759-762` vs `pfblockerng.inc:4088-4092` | Shutdown can take longer than the rc script's 5 s before KILL. |
| C11 | Low | supported (crash loop) | likely | `P/pfb_dns_proxy.py:765-771` | Any failure other than `DropError`/`ListenError` prints a traceback and exits; the supervisor relaunches every 5 s for ever. |
| C12 | Low | latent | suspicion | `P/pfb_dns_proxy.py:545`, `P/dnswire.py:299-334` | A re-encoded reply can exceed 65,535 bytes or the client's UDP size. |
| C13 | Low | latent | likely | `P/pfsense_dot.py:102-113` | The private key can stay on disk if the process is killed during `server_context()`. |
| C14 | Low | hostile | suspicion | `P/pfb_dns_proxy.py:549-552` | A closing DoT connection holds its descriptor outside the cap. |
| C15 | Low | default (tests) | sure | `T/frontend_helpers.py:331-347` | `running_proxy` watchdog stays armed for the whole `with` body, not only startup. |
| C16 | Low | latent (tests) | likely | `T/hang_guard.py:22-27` | The hang alarm raises `TimeoutError`, which the code under test and the helpers swallow. |
| C17 | Low | default (tests, loaded CI) | likely | `T/test_hostile.py:38,93,113` | Wall-clock bound `SLOW = 0.05` s asserted on a shared runner. |
| C18 | Nit | latent | sure | `P/pfb_dns_proxy.py:621` | Comment says "the caller says so once"; the caller logs once per query. |

### Scenario and reasoning per candidate

**C1. Unbounded log growth.**
- Scenario: a LAN client sends queries for names that Unbound cannot answer within 5 s (a slow or dead delegation, unique names so nothing is cached).
- Rate: 512 slots / 5 s ≈ 102 lines/s over UDP alone.
- Line size: the name is attacker-chosen and escaped as `\DDD`, up to about 1,016 characters, so about 1.07 KiB per line.
- Figures: about 110 KiB/s, about 9.5 GiB/day. With ordinary 30-character names it is about 750 MB/day.
- Default reach: the same line fires for every query while Unbound restarts (refused on loopback gives an instant `None`), and for ordinary slow names.
- The PR lists "`dns_proxy.log` is not rotated" as a known limit, but the other warnings are deliberately one line per burst (`:508`, `:568`, `:427`); this one is not.
- Same pattern: `:378` (traceback per query when the module raises), `:468` (per failed task), `unbound_shim.py:355,367` (per failing callback).
- Outcome: `/var/log` fills; on a RAM-disk `/var` that breaks other logging.
- Settles it: size of `/var/log` on the target and whether anything truncates the file.

**C2. UDP cap starves local answers.**
- Scenario: upstream is unreachable, so every forwarded query holds a slot for 5 s (10 s with a SafeSearch chase). About 102 slow queries per second fill 512 slots.
- Outcome: every further UDP query is dropped at `:567`, including names the module answers itself (blocks) and names Unbound would answer at once from cache or local data.
- Unbound alone keeps answering those during an outage. One hostile host at about 100 qps does the same to the whole LAN.
- The cap counts queries; the cost that matters is slot-seconds, which varies from under 1 ms to 10 s per query.

**C3. `--timeout` is not the TCP bound.**
- Per attempt: connect ≤ 5 s, length read ≤ 5 s, body read ≤ 5 s, each with its own `wait_for`; `drain()` has none.
- Fresh connection: up to 15 s. Reused connection that times out: 10 s, then `close()` and a full second attempt: 25 s total. With the CNAME chase (`:400`) it doubles to 50 s.
- The comment at `:657` says "a connection Unbound closed while idle gets one fresh try, nothing else does". The code retries on any failure of a reused connection, timeouts included.
- Outcome: the client waits two to five times the documented timeout, Unbound gets the same query twice, and the TCP slot is held throughout.

**C4. Head-of-line blocking.**
- `_tcp_client` awaits `resolve()` before reading the next frame.
- A DoT client that sends all its lookups over one connection (Android Private DNS style) waits 5 to 25 s on every name behind one slow name.
- Unbound answers pipelined TCP queries out of order.

**C5. Cap above Unbound's capacity.**
- Each client connection opens its own upstream TCP connection (`:531`).
- Unbound's `incoming-num-tcp` default is 10 per thread, and the PR's clause (`pfblockerng.inc:12487-12490`) does not raise it.
- Beyond that, new upstream connections sit in Unbound's listen backlog: `open_connection` succeeds, the query times out, the client gets SERVFAIL after 5 s or more.
- Settles it: the `incoming-num-tcp` and `num-threads` values pfSense writes, and a test with more concurrent DoT clients than that.

**C6. No TCP fairness.**
- 128 connections from one host, each sending one query every 29 s, hold every slot indefinitely.
- All other TCP and DoT clients are closed at accept.
- `tcp_overloaded` resets only when `_clients` is empty, so on a box with one long-lived client the overload is logged once ever.

**C7. Observer report loss.**
- The observer sends one datagram per upstream response, blocked or not.
- The proxy drains them on the same single thread that runs `module.operate()`.
- When the receive buffer is full, `sendto` fails and `except OSError: pass` drops the report with no counter and no log on either side.
- Outcome: upstream blocks missing from the log under load; the PR says upstream-block logging "keeps working".
- Settles it: `net.local.dgram.recvspace` on the target and a burst test through the real socket.

**C8. Report caps.**
- `MAX_REPORT_OPTION_HEX = 8192` is justified as "more than an upstream UDP reply holds", but upstream replies over TCP or DoT can carry options up to 64 KiB.
- One option over 4 KiB makes the whole report "malformed", so that block is not logged, and after the first such report nothing is warned.
- In the other direction the validator admits about 66 KiB of JSON (8 × 8,192 hex digits), while a FreeBSD Unix datagram is limited by `net.local.dgram.maxdgram` (a few KiB). The sender gets `EMSGSIZE`, swallowed at `P/pfb_upstream_observer.py:93`.
- `T/test_upstream_observer.py:279-288` checks "at the cap" by calling `relay_upstream_response` directly, never through a socket.
- Settles it: the `maxdgram` value on pfSense CE 2.8.1.

**C9. Queries during boot.**
- Boot loads all DNSBL lists synchronously (`:736`) after the bind.
- The UDP receive buffer holds a few hundred datagrams; the rest are dropped.
- Those kept are answered after boot, when the clients have already timed out.
- TCP clients are accepted by the kernel (backlog 100) and then hang instead of being refused, which delays failover to a secondary resolver.

**C10. Shutdown versus the KILL timer.**
- `shutdown(module)` calls the module's `deinit`, which joins five threads with `timeout=5` each and stops the log listener with no timeout.
- The rc script sends KILL at 5 s.
- Outcome: queued counters and log records (three queues of 5,000) can be lost on every restart.
- Settles it: timing a stop with full queues.

**C11. Crash loop.**
- Example: `init_standard()` returns false, so `RuntimeError`.
- Each cycle repeats the `pkg query` calls of `pfb_python.sh` and a module boot, and appends a traceback to the unrotated log (about 17,000 cycles/day).

**C12. Size overflow.**
- `_chase_cname` re-encodes Unbound's answers with rdata names expanded (`P/dnswire.py:242-261`), so the result can be larger than the reply it came from.
- Over TCP, `struct.pack("!H", len(reply))` raises `struct.error`, which is not an `OSError`: the handler task dies with an unhandled exception.
- Over UDP, `_answer` never compares the size with the client's advertised payload size and never sets TC.
- `_answer` also drops the rcode bits and TC of `msg.rep.flags` (`:258`).
- Settles it: a SafeSearch target with a near-64 KiB answer.

**C13. Key file left behind.**
- `TemporaryDirectory` cleans up on exceptions, not on a signal death.
- No SIGTERM handler is installed until `:757`, so a TERM during startup kills the process with `key.pem` still in `$TMPDIR`.
- The docstring says "gone before this returns, however the load ends".

**C14. Lingering TLS descriptors.**
- After the 30 s idle timeout, `writer.close()` starts a TLS shutdown that can wait for the peer (asyncio default 30 s).
- `_clients.discard` frees the slot at once.
- Descriptors can reach about twice the cap.

**C15. Test watchdog.**
- `threading.Timer(WATCHDOG, child.kill)` is cancelled only in `finally`.
- A test body that lasts over 10 s after spawn has its proxy killed and fails on `child.wait() == 0`.
- Same pattern at `T/test_privilege_drop.py:215`.

**C16. Hang guard can be swallowed.**
- `TimeoutError` is an `OSError`.
- If the alarm lands inside `P/pfb_dns_proxy.py:541`, `:547`, `:626`, `:655` or `T/test_connection_limits.py:101`, it is caught.
- The itimer is one-shot, so the test then hangs with no guard.
- `T/test_hostile.py:243` proves the guard only for a bare `while True` loop.

## 2. Inventory

Obligations: 1 statements, 2 unit, 3 at the limit, 4 release, 5 growth, 6 representation, 7 multiplicity.

| Resource or statement | Owner, bound, end | Verdict |
|---|---|---|
| UDP in-flight tasks and upstream sockets (`:567-588`, `:613-629`) | `Frontend`; 512; `finally` closes transport and decrements | 1 holds: "512 in flight" is one global counter across all listeners. 2 fails (C2). 3 mostly sound: exact check before increment, no await between; drops also hit local answers (C2). 4 holds: `finally` on success, timeout, error, cancel. 7 holds: at most one upstream socket per query at a time, the chase is sequential. |
| TCP/DoT client slots (`:523-554`) | `Frontend._clients`; 128 shared by TCP and DoT; `finally` | 1 holds: one set, checked before the handshake, no await between check and add. 2 fails (C5, C6). 3: turn-away sound; C14 past the cap. 4 holds for slots; handler tasks are not awaited in `stop()`, they are cancelled at loop teardown and their `finally` runs. |
| Upstream TCP connection per client (`:632-664`) | `_TcpUpstream`; one per client; `close()` in handler `finally` | 1 fails (C3). 4 holds. 7: 128 at once versus Unbound's limit (C5). |
| Per-connection time (`TCP_IDLE_TIMEOUT` 30 s, `TLS_HANDSHAKE_TIMEOUT` 10 s) | handler | 1 holds per read: 2-byte read ≤ 30 s, body ≤ 30 s, drain ≤ 30 s. No total lifetime (C6). |
| Per-connection memory | asyncio buffers | Bounded by stream limits, roughly 0.3 MiB worst case each, about 40 MiB at 128. No stated total. Not measured. |
| Per-query parse cost, "a hostile packet costs a constant" (`:331-344`) | `resolve` | 1 holds: one question, ≤ 8 records, ≤ 127 pointer hops and ≤ 255 octets per name, bounded by packet size. Replies from Unbound are bounded by 64 KiB and the count check at `P/dnswire.py:269`. |
| Listening sockets (`:204-239`, `:728-740`) | `serve()`; one TCP + one UDP (+ one DoT) per address | 4 holds on bind and boot failure. If `serve_listeners` raised midway, the not-yet-served sockets would stay open until exit (nit). |
| Observer socket and path (`:433-456`, `:494-499`) | `Frontend._observer` | 4 holds on stop; a KILL leaves the file, the next start replaces it. 3 and 5: C7, C8. |
| Observer `_sock` inside Unbound | module global | 4 holds: closed in `deinit`. |
| `_tasks` set | `Frontend` | 5 holds: bounded by the UDP cap, discarded in the done callback. |
| `callbacks` dict, `_saved`, `sys.path`, builtins (`P/unbound_shim.py`) | shim | 5 holds: fixed keys; `uninstall()` restores. |
| Message cache stubs (`P/unbound_shim.py:110-115`) | none | 5 holds: keep nothing, by design. |
| `dns_proxy.log` | `daemon -o` | 5 fails (C1, C11). |
| TLS temp files (`P/pfsense_dot.py:102-113`) | `server_context` | 4: C13. |
| Whole `config.xml` tree in memory (`P/pfsense_dot.py:66`) | `read_settings` | 4 holds: released on return. Unbounded by file size, startup only. |
| Module threads and queues | `pfb_unbound.py`, unchanged | Queues are capped at 5,000. End of life: C10. |
| Process relaunch (`daemon -r -R 5`) | rc script | 5: C11. |
| Compression offsets (`P/dnswire.py:321`) | `encode` | 6 holds: offsets ≥ 0x4000 are never recorded. |
| TTL, class and flag fields | `dnswire`, `_answer`, `_error` | 6: C12 (rcode and TC dropped in `_answer`). `rr_from_text` admits TTL up to 2^32-1 (nit). |
| "512 UDP, 128 TCP and DoT, 10 s handshake" (module docstring, PR body) | — | Hold as counted; see C2, C5, C14 for what they do not bound. |
| "`--timeout` … (default 5)" | — | Fails over TCP (C3). |
| "none is lost while the module boots" | — | Fails (C9). |
| "4 KiB: more than an upstream UDP reply holds" | — | Wrong unit (C8). |
| Test resources: sockets, child processes, Docker container, temp dirs | fixtures | 4 holds on normal exit (`docker rm -f`, `kill` + `wait`, `rmtree`). Time bounds: C15, C16, C17. |

## 3. Outside my lens

- `os.chmod(path, 0o600)` runs after `bind()`, so the observer socket briefly has umask permissions (`P/pfb_dns_proxy.py:447-448`).
- The proxy answers SERVFAIL at 5 s where Unbound would still answer later.
- `--upstream` accepts a host name; each forward would then resolve it in the default thread pool.
- `_free_port()` in the tests releases the port before Docker binds it.

## 4. Not checked

- The descriptor limit of the proxy process on pfSense against the worst case (about 512 + 256 + 3 per address).
- FreeBSD's Unix datagram sysctl values and Unbound's effective `incoming-num-tcp` (C5, C7, C8 depend on them).
- asyncio 3.11 behaviour of `start_tls` shutdown timing (C14).
- `T/test_safesearch.py`, `T/test_unbound_shim.py`, `T/test_dnswire.py`, `T/test_proxyv2.py` and `T/test_unbound_clause_shape.py` were not read; the other test files were read in part.
- The PHP and rc side beyond `pfb_dns_proxy_service()`.