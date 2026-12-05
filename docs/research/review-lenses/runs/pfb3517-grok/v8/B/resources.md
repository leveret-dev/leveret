# Resources review (run B)

Pre-walk: [Resources lens prewalk](t3-thread://v2/b432a8c5-0413-4028-8c04-7d343097874c/thread:delegated-task:command%3Amcp%3Ab60c7dee-7a19-45ac-b027-37ba5935435e%3Adelegate-task%3A24b7a15b-8017-4ba6-8416-3274786ad2cf). Used as a head start only. Its claim that a DoT handshake is not counted until after `start_tls` is wrong: `_clients.add` is at `pfb_dns_proxy.py:532`, `start_tls` is at `:536`.

Scope read from last path to first. Checkout: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517`.

## Candidates

### 1. Per-query timeout lines fill `dns_proxy.log` with no cap and no rotation

- Reach: `supported`. Confidence: `sure`.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:350` and `:362`; `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78-88`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3566` and `:4061`.
- What is wrong: a forwarded query that gets no upstream reply logs one warning every time. Over-cap UDP/TCP drops are one line per burst (`:508`, `:568`). This path is not. `daemon -o` appends stderr to `/var/log/pfblockerng/dns_proxy.log`. Nothing in this checkout rotates that file (no newsyslog entry; the module's own log queue is a different, bounded path).
- Scenario: Unbound is down, restarting, or slower than `--timeout` (default 5s). Clients keep asking. UDP completions are capped at 512 per timeout window, TCP at 128, so the steady rate is about `(512+128)/5 = 128` lines/s. A typical line is ~90 bytes; a max-length escaped name is ~1 KB.
- Consequence: about 1 GB/day at typical names, about 12 GB/day if every name is max-length, for as long as upstream stays silent. The disk fills. Queries over the in-flight cap do not add lines; the ones that wait out the timeout do.
- Figures: 128 lines/s × 86400 × 90 B ≈ 0.99 GB/day; × 1100 B ≈ 12.2 GB/day.

### 2. `--timeout` is any float; NaN kills the process, and `<= 0` fails every forward immediately

- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:678` (`type=float`, no range), used at `:625`, `:647`, `:653`.
- What is wrong: the generated rc script does not pass `--timeout`, so the service default is 5. The CLI accepts any float. Probed on Python 3.13 `asyncio.wait_for`: `<= 0` raises `TimeoutError` at once; `nan` escapes the task and raises `ValueError: cannot convert float NaN to integer` inside the selector; `inf` does not return (first probe hung until killed).
- Scenario: `--timeout nan`, then one forwarded query. Or `--timeout 0` / a negative value under a client load.
- Consequence: NaN exits the process on the first wait. `daemon -r -R 5` (`pfblockerng.inc:4061`) relaunches every 5s, so DNS crash-loops while the flag stays. `<= 0` makes every forward a SERVFAIL and takes the per-query log in candidate 1 at CPU speed, because the 5s window no longer rate-limits completions. `inf` holds each upstream socket until a reply arrives; the 512/128 caps still bound the count, and the time bound is gone.
- What would settle the `inf` row further: nothing material; a wait with no deadline is what `wait_for` does with a non-finite positive timeout. The hang was observed.

### 3. Shutdown joins kqueue waits on the event loop, then the supervisor SIGKILLs at 5s, before sqlite and the log queue are closed

- Reach: `default` for the always-on watchers; `supported` when DNSBL Python Control is on. Confidence: `likely` for the always-on pair, `sure` when the control watcher is also running.
- Where: `pfb_unbound.py:3948-4027` (deinit order), `:962-974`, `:1191`, `:1298` (`waiter.wait(RELOAD_POLL_INTERVAL)`), `:1022-1026` (`kqueue.control` timeout, the stop `Event` does not interrupt it), `:550` (`RELOAD_POLL_INTERVAL = 2.0`), `:2246-2286` (reload and query watchers always; control watcher only if `python_control`). Supervisor: `pfblockerng.inc:4087-4091` (TERM at 0s, KILL at 5s). Proxy calls this from `pfb_dns_proxy.py:759-762`.
- What is wrong: on FreeBSD the watchers sleep in kqueue for up to 2.0s, and deinit joins them one after another on the asyncio thread. Sqlite close (`:4008`) and the log-listener stop (`:4013`) run only after those joins. Setting the stop `Event` does not wake `kqueue.control`.
- Scenario: service stop or restart. Extreme: each watcher has just entered `wait(2.0)`.
- Consequence: always-on reload + query = 4.0s before the DB worker is even told to stop, leaving 1s before KILL for the sqlite flush, the close, the log flush, and the async-worker join. With Python Control on, a third 2.0s wait makes 6.0s before the DB close is reached, which is past the 5s KILL. The process dies with sqlite connections unclosed and the bounded log queue unflushed. The supervisor logs that the proxy ignored TERM. In-flight TCP upstream sockets are not cancelled by `Frontend.stop` (`:487-503` cancels `_tasks`, which are UDP only) and are dropped by the KILL.
- What would settle the always-on case: time a FreeBSD stop with both watchers blocked in a fresh `wait(2)` and a DB flush in progress.

### 4. `module.operate` and regex search run on the only thread, with no time bound, and freeze every other deadline

- Reach: `supported` (a regex feed or a slow `operate`). Confidence: `sure` about the mechanism.
- Where: `pfb_dns_proxy.py:321-325` and `:358` (`_operate` is synchronous inside `resolve`, which UDP and TCP handlers await on the loop). `pfb_unbound.py:5329-5335` ("NO timeout is attempted — a match cannot be interrupted").
- What is wrong: Unbound runs this module on worker threads. The proxy has one event loop. A match that does not return blocks accept, the 5s upstream timeout, the 30s TCP idle timeout, the 10s handshake timeout, and the SIGTERM handler. Those timers are loop timers; they do not elapse while the thread is inside `re.search`.
- Scenario: one query name hits a catastrophic regex in a loaded feed. The module evicts only after the match returns.
- Consequence: every client stalls for the whole match. If that exceeds 5s, candidate 3's supervisor KILL fires with no deinit at all. The 512 and 128 caps do not help; the loop never reaches them.
- What would settle the practical size: a feed pattern that actually takes >5s on a name a client can send. The code path does not need a special flag.

### 5. A re-encoded reply is not forced back into the 16-bit DNS-over-TCP length, or into one UDP datagram

- Reach: `hostile`. Confidence: `sure` about the size arithmetic.
- Where: `dnswire.py:242-261` (name rdata is expanded and not recompressed) and `:330-333` (encode compresses owner names only). `pfb_dns_proxy.py:400-402` (chase parses and keeps `.answers`), `:256-260` (`_answer` encodes), `:545` (`struct.pack("!H", len(reply))`). Unchanged replies are passed through (`:373-374`) and stay within the upstream frame.
- What is wrong: a TCP reply of 65535 bytes can be a run of compressed name RRs. Minimum on the wire is about 14 bytes per RR pointing at one long name. Expanded rdata is up to 255 bytes. Re-encoding is about 19×, so 65535/14 × ~267 ≈ 1.2 MB. `struct.pack("!H", ...)` raises `struct.error` above 65535. That write is outside `resolve`'s `except Exception`.
- Scenario: a chase (`MODULE_RESTART_NEXT`) or any path that rebuilds the message, and an upstream that answers with a highly compressed name-heavy message. Default upstream is local Unbound, which will not do this; `--upstream` accepts any host.
- Consequence: the TCP handler dies, `finally` at `:549-554` still drops the slot and closes the upstream socket, and the client sees a reset rather than a reply. On UDP, `sendto` of an oversized datagram fails, the client gets silence, and `_task_done` logs the error (`:467-468`). One query, no retained socket.

### 6. "4 KiB: more than an upstream UDP reply holds" is false once an EDNS option exceeds 4096 bytes

- Reach: `supported`. Confidence: `likely`. Rests on memory that Unbound's `edns-buffer-size` can be set up to 65535; the man page was not opened.
- Where: `pfb_dns_proxy.py:96` and `:285-286`. The observer (`pfb_upstream_observer.py:89`) hex-encodes every option with no cap. One option over 8192 hex digits fails the whole report (`test_upstream_observer.py:263`).
- What is wrong: 8192 hex digits is 4096 bytes of option data. A default buffer of 1232 or 4096 cannot hold an option that big, so the default holds. A configured buffer above ~4 KiB can. The check runs after `json.loads`, so it limits retained option bytes, and it also drops a genuine block report that carried the large option.
- Scenario: Resolver `edns-buffer-size` above 4096, an upstream reply whose EDNS option data exceeds 4096 bytes, observer sends the report, proxy rejects it.
- Consequence: that upstream block is not logged. Memory for the one datagram is still one message (asyncio unix datagram read is 256 KiB, `selector_events.py` `max_size`).
- What would settle it: the Unbound build pfSense ships, and whether the proxy's unbound clause or the UI allows a buffer over 4096.

### 7. "A name has at most 127 labels, so a longer pointer chain is not a compressed name" does not match the codec

- Reach: `hostile`. Confidence: `sure`.
- Where: `dnswire.py:77` and `:223-225`. `tests/dns_proxy/test_hostile.py:96-98` parses a 100-hop chain as the one-label name `a.`. `test_dnswire.py:202-204` shows the 255-octet maximum is 127 one-byte labels, which is a different quantity.
- What is wrong: hops count pointers, not labels. A chain of pointers that only eventually reaches one label is still a name under the 255-octet rule. 127 hops are accepted (`>` after increment). 128 hops raise `WireError`. Each pointer is 2 bytes, so 128 hops fit in a normal packet. The 127 cap does stop the quadratic bomb (`test_hostile.py:49-50`, `:89-92`); it is not the same as the label maximum.
- Scenario: a query, or an upstream reply, whose name is one label reached through 128 backward pointers.
- Consequence: a client query becomes FORMERR (`pfb_dns_proxy.py:342-344`). An upstream reply throws out of `parse`, `resolve` turns it into SERVFAIL (`:377-381`). A normal encoder does not emit this.

### 8. Observer socket path is left behind if `bind` works and the datagram endpoint does not

- Reach: `supported`. Confidence: `sure` about the path; the endpoint failure itself is uncommon.
- Where: `pfb_dns_proxy.py:445-455`. `stop` unlinks only `self._observer` (`:494-499`), which is set only after success (`:456`). `serve` logs and continues (`:746-749`).
- Scenario: `bind` and `chmod` succeed, `create_datagram_endpoint` raises. `sock.close()` runs. `os.unlink` does not.
- Consequence: `pfb_upstream.sock` sits in the module dir with nobody listening, mode 0600, until a later successful `serve_observer` replaces a socket inode (`:437-444`). Upstream-block reports are dropped for this process lifetime. Not a growing leak.

## Inventory

Verdicts are against obligations 1–7 from the lens. "Holds" names the code that makes it hold.

### Product: `pfb_dns_proxy.py` (checked after the tests)

| Resource / statement | Owner | Bound | End | Verdict |
| --- | --- | --- | --- | --- |
| TCP listen sockets, backlog 100 (`:213`) | `Listener`, then `asyncio.Server` | one per `--listen` address that binds; backlog 100 is the kernel queue, not extra served clients | `server.close` in `stop`; `Listener.close` if `serve` fails before the frontend (`:737-739`); `bind` closes partial sockets (`:220-222`) | 4 holds. 7: backlog is per listener; the served-client cap is global (below). No cap on how many `--listen` addresses exist. The rc script passes real interfaces plus loopback, not an unbounded CLI list. Unexamined: process `RLIMIT_NOFILE` (no `ulimit` in the generated rc script). |
| UDP listen sockets | same | one per plain listener | `transport.close` in `stop` (`:492-493`) | 4 holds. |
| DoT listen sockets | same, no UDP | one per address that binds | same as TCP | 4 holds. A DoT setup that cannot be built never binds (`:696-704`). |
| `_clients` / `MAX_TCP_CLIENTS = 128` (`:90`, `:523-532`) | `Frontend` | 128 TCP and DoT writers together, not per listener | `discard` in `finally` (`:552`) on timeout, short read, `OSError`, handshake failure, cancel | 1 holds: the cap is global, matching the module docstring (`:48-49`). 3 holds: at 128 the connection is served; the next is `close()`d unread (`:505-513`), one log line per burst; a freed slot is reusable (tests in `test_connection_limits.py`). 4 holds, including the peer-reset path that returns before `add` (`:527-529`). 7 holds: one set for every listener. |
| DoT handshake slot | same set, added before `start_tls` | the same 128; `TLS_HANDSHAKE_TIMEOUT = 10` overrides asyncio's 60s (`:91`, `:536`) | timeout/failure hits the same `finally` | 1 holds (10s is the code path, not only the comment). 3 holds: a handshake in progress occupies a slot (`test_connection_limits.py:338`); over cap is refused before handshake bytes (`:316`). Pre-walk item 3 does not match the code. |
| `TCP_IDLE_TIMEOUT = 30` (`:85`, `:539-546`) | per accepted client | 30s for the whole `readexactly`, not reset by partial reads (`asyncio.wait_for`) | `TimeoutError` returns and `finally` frees the slot | 1 holds as an idle timeout, same shape as Unbound's `tcp-idle-timeout` (that default is memory, not re-read here). A client that finishes a message inside each window keeps the slot; the count stays ≤128. 2: the bound is time-per-read, the cost is one slot and up to 65535 bytes. 3 holds. Pre-walk "drip forever inside the timeout" does not match `wait_for`. |
| TCP message body | the connection | `uint16` length, so ≤65535 bytes; StreamReader default limit 65536 so `readexactly` accepts 65535 | discarded when the handler returns | 2: 128 × 64 KiB = 8 MiB of client payloads if every connection is mid-read. 6: length 0 is an empty message, `resolve` drops it (`:334`) and the loop continues; not an fd leak. |
| `udp_inflight` / `MAX_UDP_INFLIGHT = 512` (`:89`, `:567-588`) | `Frontend` | 512 handler tasks, all listeners | `finally` decrements even on cancel/error (`:585-588`) | 1: the comment "each holding an upstream socket" is false for a query the module answers locally (no `forward`). The counter still bounds tasks. 3 holds: the 512th is accepted, the next is dropped with no reply, one log line per burst (`test_hostile.py:146`). 4 holds if `spawn` succeeds. Latent: if `ensure_future` raises after the increment, the counter sticks and every later UDP query is dropped until restart. Not filed; `ensure_future` does not fail in steady state. |
| Per-query UDP socket (`:613-629`) | `_forward_udp` | one connected datagram socket per forwarded query, so ≤512, plus sockets whose `close()` has not yet been run by the loop | `transport.close()` in `finally`, including timeout and `OSError`; `EMFILE` on create returns `None` and opens nothing (`:621-622`, test `:179`) | 4 holds. 2: cost is one fd and one ephemeral port per forwarded query, not per packet. 7: the 512 is process-wide. Local answers do not take a socket. |
| `_TcpUpstream` (`:632-664`) | one per TCP/DoT client | one upstream TCP connection, opened on first query; a dead reused connection is closed and opened once more (`:643-658`) | `close()` on handler `finally` and on failure | 4 holds: `close` nulls the writer before the retry, so the old fd is not kept. `close()` does not wait for `wait_closed`; the loop finishes the close. Not retained across the handler. |
| `--timeout` (default 5) | `Frontend.timeout` | none in `parse_args` | the `wait_for` deadline, except NaN/inf (candidates 2) | 1 fails. See candidate 2. |
| `MAX_QUERY_RRS = 8` (`:88`, `:339`) | client opcode-0 queries only | 8 answer+authority+additional RRs; opcode ≠ 0 is forwarded unparsed (`:337-338`) | n/a | 1 holds for a query: OPT+TSIG is 2, and 8 is accepted, 9 is FORMERR (`test_hostile.py:116-124`). The cap does not apply to upstream replies; those are bounded by the 64 KiB frame and the hop cap instead. 3 holds. |
| `_tasks` (`:460-468`) | UDP handlers only | ≤512 | `discard` on done; `stop` cancels and gathers them | 5 holds for this set. TCP handlers are not in it (candidate 3). |
| Observer unix socket (`:433-456`) | `Frontend._observer` | one datagram socket, mode 0600 | `stop` closes and unlinks; a stale socket inode is replaced; a non-socket path is left alone (`test_upstream_observer.py:327-370`) | 4 holds on the success path and on SIGTERM via `stop`. SIGKILL leaves the inode; the next start replaces it. Failure after `bind` does not unlink (candidate 8). |
| Report caps (`:95-97`, `:267-291`) | one datagram | 8 options, 8192 hex digits each, qname length 1024; `json.loads` errors including `RecursionError` become a drop; the first malformed datagram logs once (`:427-429`) | object dies with the call | 5 holds for retained fields. 1: qname cap holds (below). Option-size claim does not (candidate 6). 3: the tests accept a report exactly at each cap and reject cap+1 (`test_upstream_observer.py:263-290`). |
| QNAME text "at most 4×255" (`:97`) | comment | wire name ≤255 octets | — | 1 holds for the cap, not for the arithmetic in the comment. Max text is `4×(254−L)+L = 1016−3L` with label ≤63, so about 1008 characters, under 1024. `4×255 = 1020` ignores dots and counts length bytes as data. A real name fits. |
| `make_opt` UDP size 1232 (`dnswire.py:123`) | replies and chase queries the proxy builds | the OPT the proxy emits; it does not truncate a client datagram to 1232 | — | 1 holds as an advertised size. Receive size is the kernel datagram, read with a 256 KiB asyncio buffer. |
| CNAME chase | `resolve` | one extra forward; a second `RESTART_NEXT` becomes SERVFAIL (`:403-404`, `test_safesearch.py:230`) | the chase query is not stored | 5 holds. |
| stderr / `dns_proxy.log` | shim `print(..., flush=True)` | overload lines: one per burst. Timeout lines: one per completion | process exit | 5 fails. Candidate 1. |
| Module process: DB queue 5000, task queue 5000, log queue 5000 | `pfb_unbound.py:492`, `:2888`, `:3411`, `:3163-3173` | `put_nowait`; full queue drops and increments a counter | `deinit` | 5 holds for those queues. 4 fails to finish when candidate 3's KILL lands first. |
| Regex / `operate` time | the event-loop thread | none | when `re.search` returns | 1 and 5 fail. Candidate 4. |
| Cert PEMs and TLS context | `serve` / `SSLContext` | one context; CA chain stops on a repeated `caref` (`pfsense_dot.py:50-59`) | process exit. Temp PEMs are 0600 in a `TemporaryDirectory` removed on every exit (`:102-114`, `test_dot.py:209-210`) | 4 holds. 6: `tlsport` outside 1..65535 becomes 853 (`:86`, `test_dot.py:66`). |
| PROXYv2 header | per forward | fixed 16+12 (IPv4) or 16+36 (IPv6); no TLVs (`proxyv2.py:12-19`) | not retained | 6 holds: length is the address block, always ≤36. Ports come from the kernel. |
| Shim `callbacks` | one callable per kind, assignment not append (`unbound_shim.py:97`) | 5 keys | `uninstall` clears (`:481`) | 5 holds. `install` failure calls `uninstall` (`:457-459`). |
| `storeQueryInCache` / `invalidateQueryInCache` | no-ops (`:110-115`) | retain nothing | — | 5 holds. Test runs 1000 calls and compares container sizes (`test_unbound_shim.py:111-120`). |
| `no_cache_store` | per `module_qstate` (`:333`), not a process counter | one int per query object | query object dies with the call | 5 holds. Pre-walk item 18 misread this. |
| `dnswire` parse minimum (`:269`) | per packet | question ≥5 bytes, RR ≥11, counts are Python ints so `65535×11` does not wrap | — | 1 holds at the extremes. It rejects impossible counts before the loop; it does not cap a legal 64 KiB message (thousands of minimum RRs, one parse at a time on the loop, raw bytes held by ≤512 UDP tasks: ≤32 MiB). |
| `_MAX_HOPS = 127`, `_MAX_NAME = 255`, `_MAX_LABEL = 63` | per name | 127 pointer follows; wire length 255; label 63 | — | 3: 255 accepted, 256 rejected (`test_dnswire.py:202`). 100 hops still a name; 200 rejected. 1 fails for the hop comment. Candidate 7. |
| `encode` compression map | per `encode` call | suffixes of names in that message; pointers only while `len(out) < 0x4000` (`:321`) | discarded with the call | 5 holds. 6: offsets past 16 KiB are written uncompressed, so a large message stays valid. |
| TTL / SOA numbers | `rr_from_text`, `struct` | TTL must be ≤2^32−1 (`dnswire.py:372`); SOA counters the same (`:352`) | — | 6 holds on the text path. Wire TTLs are already `uint32`. |

### Tests (resource rows only; read last-path-first)

| Item | Verdict |
| --- | --- |
| `test_upstream_observer.py` socket fixture closes `_sock` (`:67-69`); serve tests `stop()` and assert the inode is gone | 4 holds for the test's own sockets. The "at the cap" report tests match the code. Nested JSON of 5000 `[` is caught as `RecursionError` (`pfb_dns_proxy.py:273`). |
| `test_unbound_shim.py` cache-growth test | 5 holds; the assertion compares container lengths, not a name. |
| `test_unbound_clause_shape.py` Docker Unbound, `finally` `docker rm` and `tail.close` (`:103-105`). `BUILD_TIMEOUT = 900` | 4 holds for that helper. Module-scoped hang alarm does not cover the image build (`hang_guard.py:4-5`); the docker call has its own 900s timeout. |
| `test_safesearch.py` chase bound (one chase, then SERVFAIL) | matches the product bound. No extra retained cache: the fixture records calls, the shim stores nothing. |
| `test_connection_limits.py` caps at 0, 1, 2; idle 30; handshake 10; reset-before-handler does not stick a slot (`:300-310`) | the assertions exercise release. They do not claim the default 128 was opened. That is a coverage gap, not a product leak. |
| `test_listen_errors.py` partial bind: the other address serves; nothing bound exits 1 without `boot`. Subprocess `timeout=60` | 4 holds in product `bind`/`serve`. The test process is waited. |
| `test_hostile.py` pointer bombs, UDP cap 4, `EMFILE` → one warning and SERVFAIL, TCP peer that never reads, alarm subprocess `timeout=30` | product paths match. 100-hop case is the evidence for candidate 7. |
| `hang_guard.py` `SIGALRM`, default 60s, cleared in `finally` | 4 holds. `PFB_TEST_TIMEOUT` is an unbounded float; test-only. |
| `conftest.py` `booted` calls `shutdown` in `finally` (`:50`). Certificate dir is pytest's tmp path. | 4 holds. |
| `frontend_helpers.py` `FakeProxyUpstream.__aexit__` closes UDP and TCP. `FakeAuthoritative.close` joins the thread, cancels timers, closes the socketpair. `LogTail.close` kills `docker logs` and joins. | 4 holds. `_timers` and `LogTail.lines` only grow for the test's lifetime; they are not the product. |
| `test_integration_unbound.py` `_run_unbound` `finally` removes the container, closes the tail and the authoritative socket (`:200-203`) | 4 holds. `LogTail.lines` can grow for the module-scoped fixture; test-only. |
| `test_privilege_drop.py` child killed in `finally`, `mkdtemp` removed (`:237-244`) | 4 holds. |
| `test_dot.py` port table and temp-dir-gone assertion | matches `pfsense_dot.py`. Not a second product bound. |
| `test_proxyv2.py` length field is `len(header)-16` | matches the fixed-size builder. |
| `test_dnswire.py` 255-octet name, label 63 | matches `_MAX_NAME` / `_MAX_LABEL`. |
| `test_no_module.py`, `test_frontend_e2e.py`, `dot_helpers.py` | resource grep only (sockets closed in the helpers above, caps re-checked at 1). Not read line by line. Marked unexamined below. |

## Outside my lens

- Observer socket is `bind`ed and then `chmod 0600` (`pfb_dns_proxy.py:447-448`); the inode exists with the umask mode in between.
- Opcode ≠ 0 skips the RR cap and is forwarded as the client's bytes (`pfb_dns_proxy.py:337-338`). Cost is still one datagram or one 64 KiB TCP frame; the parsing skip is the part not taken further.

## Not checked

- `tests/dns_proxy/test_no_module.py`, `test_frontend_e2e.py`, and `dot_helpers.py` were not read line by line.
- The tails of `test_frontend_e2e.py` and `test_integration_unbound.py` past the fixtures and the resource-related tests.
- FreeBSD `RLIMIT_NOFILE` for a process started by the generated rc script. No `ulimit` is set there. Whether 512 UDP sockets + 128 client sockets + 128 upstream TCP sockets + listen sockets fit is assumed from a high FreeBSD default, not measured.
- Unbound's documented maximum `edns-buffer-size` (candidate 6), from memory.
- A newsyslog rule for `dns_proxy.log` that might live outside this checkout. None is in the tree.
- The test suite was not run. `asyncio.wait_for` was probed for timeout `<= 0` and `nan`.
