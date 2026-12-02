# pfBlockerNG#3517, lens `failure-paths`: discovery report

Head `8ce115ea`. Paths are under `src/usr/local/pkg/pfblockerng/dns_proxy/` unless noted; `proxy.py` means
`pfb_dns_proxy.py`. The pre-walk file was used as given (no subagent was launched). Its line numbers were off, so
every location below is from my own reading. One probe was run (C7); everything else is from reading the code.
Nothing in the checkout was changed and no private copy was made.

## 1. Candidates

| # | Reach | Confidence | Location | Summary |
|---|-------|-----------|----------|---------|
| C1 | supported | sure | `proxy.py:696-704`, `pfsense_dot.py:97-114` | A DoT setup failure that is not `DotConfigError` takes all DNS down in a 5 s restart loop |
| C2 | supported | likely | `proxy.py:508-513`, `552-554`, `567-571`, `586-588` | Overload is logged once, then never again while the proxy stays busy |
| C3 | default | sure | `proxy.py:350`, `362`, `378`, `468` | Per-query log lines and tracebacks, unbounded, into a log that is not rotated |
| C4 | supported / hostile | likely | `proxy.py:360-363`, `613-629` | Silence that Unbound intends (ACL `deny`, rate limit) becomes a 5 s slot, a log line and a SERVFAIL |
| C5 | supported | sure | `proxy.py:642-659` | Upstream TCP retry also fires on a timeout, not only on an idle-closed connection |
| C6 | default | sure | `proxy.py:613-627`, `350`, `362` | "no reply from Unbound" is reported for causes that are not Unbound's silence |
| C7 | supported | sure (probed) | `proxy.py:220-226` | `ListenError` reason is wrong for a name-resolution failure |
| C8 | supported | likely | `proxy.py:765-771`, `pfblockerng.inc:4061` | A startup failure that cannot heal restarts every 5 s for ever |
| C9 | supported | suspicion | `proxy.py:384-404` | A failed SafeSearch chase is answered with the baked address and logged nowhere |
| C10 | default | sure | `proxy.py:337-338` | A non-QUERY opcode with no upstream reply gets no answer and no log |
| C11 | latent | likely | `pfb_upstream_observer.py:91-94` | The observer swallows every `OSError`, including permanent ones |
| C12 | latent | likely | `unbound_shim.py:78-80` and every `log_*` call site | A failing log sink turns into failed queries and an unclosed connection |
| C13 | latent | sure | `proxy.py:759-762`, `487-503` | A failure in `Frontend.stop()` skips the module's `deinit` and the stderr restore |
| C14 | latent | sure | `proxy.py:741-744`, `470-485` | Sockets leak when `Frontend(...)` or `serve_listeners` fails part-way |
| C15 | latent | sure | `unbound_shim.py:443-449`, `proxy.py:119` | `install()` failing at `chdir` leaves the shim half installed |
| C16 | latent | likely | `proxy.py:406-418`, `515-554`, `465-468` | An encode failure in `_send` drops the reply; the cause lands in a different log |
| C17 | supported | suspicion | `proxy.py:230-239` | An address skipped at start is never retried by the proxy |
| C18 | latent | suspicion | `tests/dns_proxy/hang_guard.py:23-27` | The hang guard raises `TimeoutError`, which the code under test and asyncio swallow |
| C19 | latent | suspicion | `pfb_upstream_observer.py:92`, `proxy.py:95-97` | A report larger than the Unix datagram limit is lost silently |
| C20 | latent | sure | `proxy.py:321-325` | `_operate` ignores the return value of `module.operate` |
| C21 | default | sure | `proxy.py:21-22`, `152-155` (outside lens) | Docstring says supplementary groups are set to the user's; the code clears them |

### C1. DoT setup failure outside `DotConfigError` takes plain DNS down

- **What is wrong.** `_dot_setup` catches only `DotConfigError`. `server_context` wraps only `load_cert_chain` in
  `try/except OSError`. `tempfile.TemporaryDirectory()`, `os.open`, `os.fdopen` and `handle.write` (flushed on
  close) are outside it, and so is the directory cleanup.
- **Scenario.** DoT is on in the Resolver, so the rc script passes `--dot`. `/tmp` is full, read-only or has no
  inodes (pfSense offers a RAM disk for `/tmp`). `OSError` (ENOSPC, EROFS, or "No usable temporary directory")
  leaves `_dot_setup`, then `serve()`, then `asyncio.run`. `main()` catches only `DropError` and `ListenError`.
- **Consequence.** The process dies with a traceback before any socket is bound. `daemon -r -R 5` relaunches it
  every 5 s. Unbound has been moved to loopback, so LAN DNS is down completely. This is the exact outcome the
  module docstring (lines 44-46) and the PR body ("A DoT configuration error keeps the plain listeners up") say
  cannot happen.
- **Reasoning.** The contract is about the outcome (plain listeners stay up), and the handler is narrower than
  the set of failures on that path. No test covers a non-`DotConfigError` failure:
  `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving` uses a config error.

### C2. Overload is reported once, then hidden while the proxy stays busy

- **What is wrong.** `tcp_overloaded` is reset only when `_clients` becomes empty (line 553). `udp_overloaded`
  is reset only when `udp_inflight` reaches 0 (line 587).
- **Scenario.** A resolver with steady traffic: at least one TCP or DoT connection always open (DoT clients
  keep connections up; each lives 30 s past its last query), or at least one UDP query always in flight. The
  first overload logs one line. Load falls below the cap but never to zero. Every later overload episode, hours
  or weeks apart, logs nothing.
- **Consequence.** Clients are turned away or have queries dropped, and the operator has one old line and no
  later signal. The failure is hidden and harmful.
- **Reasoning.** "One line per burst" is implemented as "one line per period of non-zero load".
  `test_a_new_overload_after_the_clients_drained_is_logged_again` only covers a full drain to zero.

### C3. Unbounded per-query output into an unrotated log

- **What is wrong.** Each failed query writes to `dns_proxy.log`: `no reply from Unbound for <name> <type>`
  (lines 350, 362), a full multi-line traceback for any exception in the module or for an unparseable upstream
  reply (line 378), and `query task failed` (line 468). None is rate limited. The PR body states that
  `dns_proxy.log` is not rotated.
- **Scenario.** Unbound restarts (pfSense restarts it on many events) or is down. Over UDP the failure is
  immediate (ECONNREFUSED), so clients retry at once and every retry logs a line. A module defect that raises
  for one kind of query writes a traceback per query for as long as clients ask.
- **Consequence.** The log grows with the query rate for as long as the fault lasts, on `/var/log`, which is
  small or a RAM disk on many boxes. A full `/var` then breaks other services.
- **Reasoning.** The code bounds output with care elsewhere (overload, malformed reports), so the missing bound
  here is not a chosen trade-off that I could find stated.

### C4. Silence that Unbound intends is treated as a fault

- **What is wrong.** The proxy forwards with the real client in the PROXYv2 header, so Unbound applies its
  access control and rate limits to that client. When Unbound drops a query on purpose (ACL action `deny`,
  `ip-ratelimit`), the proxy waits the full timeout, logs a warning and answers SERVFAIL.
- **Scenario.** A client in a `deny` ACL (pfSense's Access Lists offer Deny), or a spoofed source, sends about
  100 queries per second over UDP.
- **Consequence.** Each query holds an in-flight slot and a socket for 5 s, so 512 slots are filled and UDP
  queries from every other client are dropped (with C2, mostly unlogged). Each query also writes a log line
  (C3), and the client receives a SERVFAIL that Unbound chose not to send, which makes the proxy answer spoofed
  sources that Unbound would ignore.
- **Reasoning.** The Known limits list "DNSBL runs before the ACL" but not this. What would settle it: a run
  against Unbound with `access-control: <net> deny` and a query from that net through the proxy.

### C5. Upstream TCP retry fires on a timeout as well

- **What is wrong.** `_TcpUpstream.__call__` retries on any `OSError`, `IncompleteReadError` or `TimeoutError`
  when the connection was reused. The comment says "a connection Unbound closed while idle gets one fresh try,
  nothing else does".
- **Scenario.** A TCP or DoT client sends a second query on its connection. Unbound is slow to resolve it and
  does not answer within `--timeout`. The proxy closes the upstream connection, opens a new one, sends the same
  query again and waits a second full timeout. The two `readexactly` waits (length, body) each get a full
  timeout as well.
- **Consequence.** The client waits 10 s or more for its SERVFAIL instead of 5 s, the slot is held twice as
  long, and Unbound gets the query twice at the moment it is slow.
- **Reasoning.** `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once` covers the
  intended case only. No test covers a timeout on a reused connection.

### C6. The warning names Unbound for failures that are the proxy's own

- **What is wrong.** `_forward_udp` returns `None` for `OSError` from `create_datagram_endpoint` (out of
  descriptors, no route), for `OSError` delivered through `error_received` (ECONNREFUSED), and for a timeout.
  `_TcpUpstream` does the same. The caller logs `no reply from Unbound for ...` in every case and the errno is
  discarded.
- **Scenario.** The proxy runs out of file descriptors under load.
- **Consequence.** The operator reads "no reply from Unbound" and investigates Unbound, which is healthy. The
  real cause (EMFILE in the proxy) appears nowhere.
- **Reasoning.** This is deliberate (comment at line 621, and
  `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail` pins one warning), but the message
  is untrue for that case, which is obligation 4.

### C7. `ListenError` gives a wrong reason for a resolution failure

- **What is wrong.** `bind()` maps `OSError` with `os.strerror(exc.errno)`. `socket.gaierror` is an `OSError`
  whose `errno` is an `EAI_*` code, not an errno.
- **Scenario.** `--listen` holds something that is not a literal address of the chosen family (a host name, a
  scoped address with an unknown zone). Probe on Linux: `create_server(("no-such-host.invalid", 0))` gives
  errno -2 and the message `Unknown error -2`. On FreeBSD `EAI_NONAME` is 8, so the text would be
  `Exec format error` (the FreeBSD value rests on memory).
- **Consequence.** The warning names a cause that is false. The message also does not say whether TCP or UDP
  failed when only one of them is in use.
- **Related, same function.** `--port` has no range check. Port 70000 raises `OverflowError`, which `bind()`
  re-raises and `main()` does not catch: a traceback, then the restart loop of C8.

### C8. Startup failures that cannot heal restart every 5 s for ever

- **What is wrong.** `main()` exits 1 for `ListenError` and `DropError`, and any other startup exception
  (module import or `init_standard` failure, C1, a bad `--port`) exits with a traceback. The rc script runs the
  proxy under `daemon -r -R 5` with no limit on restarts.
- **Scenario.** Unbound still holds port 53 on every address because the Resolver move did not take effect, or
  `pfb_unbound.py` fails to boot.
- **Consequence.** A relaunch every 5 s without end: about 17,000 starts a day, each writing one line per
  address plus the error into the unrotated log, and each one that reaches `boot()` loading the whole DNSBL
  again. In the port-in-use case DNS keeps working through Unbound unfiltered, and the only signal is that log.
- **Reasoning.** The docstring acknowledges the loop for DoT and avoids it there, which suggests the other
  causes were not considered. What would settle it: whether the PHP side stops the service after repeated
  failure (I did not find that it does, but PHP was not read in full).

### C9. A failed SafeSearch chase falls back silently

- **What is wrong.** In `_chase_cname`, `wire is None` (Unbound did not answer the chase) gives `answers = []`
  with no log line, unlike the main path, which warns. The chase reply's rcode is not looked at either.
- **Scenario.** A SafeSearch CNAME name is asked. Unbound answers the first forward, then times out on the
  target.
- **Consequence.** The module's second pass sees a lone CNAME and answers with its baked address. The client
  gets a possibly stale address after up to twice the timeout, and nothing records that Unbound failed.
- **Reasoning.** The fallback itself is tested and may be intended. The gap is that nobody learns it was taken
  for a failure. What would settle it: whether a baked answer is the wanted result for an Unbound timeout.

### C10. Non-QUERY opcode with no upstream reply

- **What is wrong.** `resolve` returns `await forward(wire)` for a non-zero opcode. `None` means "drop".
- **Scenario.** A NOTIFY, UPDATE or STATUS packet arrives while Unbound is down or slow.
- **Consequence.** No SERVFAIL and no log line. Over TCP the connection stays open and the client waits for a
  reply that never comes. Every other path answers SERVFAIL and warns.

### C11. The observer swallows permanent errors

- **What is wrong.** `relay_upstream_response` passes on every `OSError` from `sendto`.
- **Scenario.** A permanent error: EACCES (the socket is owned by another user, for example a proxy started
  without `--user`), ENOENT (the proxy could not create the socket, or the working directories differ), or
  EMSGSIZE (C19).
- **Consequence.** Upstream-block detection is dead and Unbound's log says nothing. The proxy side logs only
  when it failed to create the socket, not when nothing can reach it.
- **Reasoning.** Dropping silently is right for a full queue or a restart window. It is not right for an error
  that will never clear. The rc script always passes `--user unbound`, so reach today is latent.

### C12. A failing log sink becomes failed queries

- **What is wrong.** `shim._log` prints to `sys.__stderr__` with `flush=True` and no protection. It is called
  from failure handlers and before cleanup steps.
- **Scenario.** stderr becomes unwritable: the `daemon(8)` supervisor is killed (EPIPE; Python ignores SIGPIPE),
  or stderr is a file on a full disk.
- **Consequence.** `log_warn` in `_turn_away` raises before `writer.close()`, so a connection over the cap is
  never closed. `log_err` inside `resolve`'s `except` raises, so the client gets no SERVFAIL. `log_err` in
  `_task_done` raises inside a done callback. In `--no-module` mode the `OSError` from `log_warn` is swallowed
  by `_tcp_client`'s `except OSError: pass`, and the connection just closes.
- **Reasoning.** Obligation 7: a failure inside the handling code is not contained.

### C13. A failure in `stop()` skips module shutdown

- **What is wrong.** `serve()`'s `finally` runs `await frontend.stop()` and then `shutdown(module)` in sequence.
  `stop()` suppresses only `FileNotFoundError` on the observer socket unlink.
- **Scenario.** `os.unlink` raises another `OSError` (directory permissions changed, or the working directory
  changed, since the path is relative).
- **Consequence.** `stop()` ends before it cancels the query tasks. `module.deinit` never runs, so queued
  counter and log writes are not drained. `sys.stderr` is still the module's logger, whose writes go through a
  daemon thread, so the traceback of this failure is likely lost at exit.

### C14. Sockets leak on a part-way failure

- **What is wrong.** `Frontend(module, parse_hostport(args.upstream), args.timeout)` sits between the two `try`
  blocks. If it raises, the bound listeners are not closed and the booted module is not shut down.
  `serve_listeners` hands sockets to asyncio one at a time; if one fails, the listeners not yet handed over
  (including every DoT listener when the plain call fails) are never closed, because `stop()` only knows
  `_servers` and `_udp`.
- **Consequence.** In the CLI the process exits, so the effect is small. In-process callers (the tests) keep
  bound sockets and an installed shim.

### C15. `install()` is not undone when `chdir` fails

- **What is wrong.** `_saved` is set, builtins are replaced and `sys.path` is changed before `os.chdir`, all
  outside the `try`. `boot()` calls `install()` outside its own `try` too.
- **Scenario.** `--module-dir` is missing or not accessible to the user after the privilege drop.
- **Consequence.** The CLI exits with a truthful traceback. In-process, the next `install()` raises
  `shim already installed; uninstall() first`, which hides the first cause.
  `test_install_failure_leaves_nothing_behind` covers only a failing import.

### C16. An encode failure in `_send` loses the reply

- **What is wrong.** `_send` runs after `resolve`'s `try`. `_answer` calls `dnswire.encode`, which raises
  `struct.error` for rdata over 65,535 octets and `ValueError` for a name it cannot encode. Sections that came
  from `rr_from_text` are validated for names but not for total TXT length.
- **Consequence.** Over UDP the task fails: one `query task failed` line and no reply. Over TCP the exception
  leaves `_tcp_client` (it catches only `OSError`), the connection closes, and asyncio reports it through the
  root logger, which the module has pointed at `py_error.log`, not at `dns_proxy.log`.
- **Reasoning.** I found no module path that builds such a record today, so reach is latent.

### C17. A skipped address is not retried

- **What is wrong.** `bind_all` warns once and drops the address for the life of the process.
- **Scenario.** The proxy starts before an address exists (a late interface, a VPN or CARP address). Loopback
  binds, so the process is healthy by pid and by the service status.
- **Consequence.** Clients on that address have no DNS until something restarts the proxy.
- **What would settle it.** Whether every pfSense path that brings an address up restarts the proxy (PHP side;
  the Known limits say an address change reaches the proxy "on the next apply").

### C18. The hang guard can be swallowed

- **What is wrong.** The alarm handler raises `TimeoutError`, which is an `OSError`. The timer is one-shot.
- **Scenario.** The alarm fires while Python code of a task or callback is running, not while the loop sleeps
  in `select`. asyncio stores the exception on the task (or passes it to the loop's exception handler), or the
  code under test catches it in `except OSError` / `except (TimeoutError, OSError)`.
- **Consequence.** The test keeps hanging with the alarm spent, and the run stalls until the CI job limit.
  `test_a_hung_test_is_failed_by_the_alarm_instead_of_stalling_the_run` covers a plain busy loop only.

### C19. Reports larger than the datagram limit

- **What is wrong.** The proxy accepts reports up to about 64 KiB (8 options of 4 KiB each), but a Unix
  datagram is limited by `net.local.dgram.maxdgram` on FreeBSD (2,048 or 8,192 depending on the release; from
  memory). A larger report fails with EMSGSIZE, which the observer swallows (C11).
- **Consequence.** An upstream block whose reply carries large EDNS options is not logged, with no trace.
- **What would settle it.** The sysctl value on the pfSense release in use.

### C20. `_operate` ignores `operate()`'s return value

- **What is wrong.** pythonmod treats a false return as `module_error`. The shim reads only `ext_state`.
- **Consequence.** None today: `pfb_unbound.operate` always returns `True`, and a state left at its initial
  value is not `MODULE_FINISHED`, so the result is still SERVFAIL. A module that returned `False` after setting
  `MODULE_FINISHED` would be obeyed.

### C21. Supplementary groups (outside lens)

- The docstring says supplementary groups are set to the user's. `drop_privileges` calls `os.setgroups([])`.
  A user that reaches files through a supplementary group loses that access after the drop.

## 2. Inventory

Obligations: O1 followed to its end, O2 prior effects accounted for, O3 caller told the truth, O4 real cause
reported, O5 bounded when persistent, O6 fallback visible and working, O7 unexpected failures contained, O8
absent or malformed data treated as failure. "2nd" marks rows that had the second look.

| Row | Operation | Verdict |
|-----|-----------|---------|
| 1 | `lookup_user`, `drop_privileges` (`proxy.py:142-157`) | Holds. Unknown user fails before any bind; a refused drop closes the listeners and exits 1 with the reason (read `serve` 728-740, `main` 768-770). O5: see C8. |
| 2 | `bind` (`204-227`) 2nd | O2 holds: opened sockets are closed on any failure. O4 fails: C7. |
| 3 | `bind_all` (`230-239`) 2nd | O1, O3 hold (warning per address; empty result becomes `ListenError`). O6: C17. |
| 4 | `_dot_setup`, `read_settings`, `server_context` 2nd | `DotConfigError` paths hold (read each raise; password callback raises through `load_cert_chain`: assumed from CPython behaviour and the test `test_an_encrypted_private_key_is_refused...`). O7 fails: C1. `_ca_chain` ends silently on a missing CA: matches the documented intent, not filed. |
| 5 | `shim.install` / `uninstall` (`unbound_shim.py:437-481`) 2nd | Import failure holds (undone, re-raised). `chdir` failure: C15. |
| 6 | `boot` (`114-127`) 2nd | Holds for the CLI: the shim is removed and stderr restored before the raise, so the traceback is visible. `deinit` is not run after a failed `init_standard`; the process exits, so nothing persists (latent, folded into C14). O5: C8. |
| 7 | `ensure_stderr_sink` | Holds for an unwritable directory (tested). Assumed: `py_error.log` can always be removed when the directory is writable. |
| 8 | `shutdown` (`130-135`) | Holds: `finally` removes the shim and restores stderr even if `deinit` raises. |
| 9 | `Frontend(...)` construction, `serve_listeners` 2nd | C14. |
| 10 | `serve_observer` (`433-456`) 2nd | Holds: non-socket left alone and reported, `OSError` logged once, serving continues (tested). A failed endpoint leaves the socket file on disk; the next start replaces it; not filed separately. |
| 11 | `serve` `finally`, `stop` (`487-503`, `759-762`) 2nd | C13. TCP handler tasks are not awaited by `stop()`; they are cancelled by `asyncio.run` after `shutdown`, and `CancelledError` passes `except Exception`, so no module call follows `deinit` (read). |
| 12 | `resolve` header checks and `parse` (`334-344`) | Holds: short and response packets dropped, malformed queries get a header-only FORMERR; `parse` raises only `WireError` (read `dnswire.parse`, `_read_labels`, `_expand_rdata`). |
| 13 | `resolve` non-QUERY opcode (`337-338`) | C10. |
| 14 | `resolve` no-module path (`347-352`) | Holds for the reply. O4: C6. O5: C3. |
| 15 | `resolve` module path, `try` at `357-379` 2nd | O1, O3, O7 hold: any exception or non-finished state becomes SERVFAIL through the servfail callback (tested). O5: C3. Intended silence: C4. |
| 16 | `_chase_cname` (`384-404`) 2nd | Unparseable reply holds (SERVFAIL). Missing reply: C9. |
| 17 | `_send`, `_error`, `_answer` (`406-418`) 2nd | `_error` holds: a parsed name always encodes again (read `labels_to_text` / `name_to_labels`). `_answer`: C16. |
| 18 | `fire_reply_callback`, `fire_query_response` | Hold: exceptions logged, reply still sent (tested). Depends on `log_err` not failing: C12. |
| 19 | `_upstream_report`, `relay_upstream_response` (`267-291`, `420-431`) 2nd | Holds: every malformed shape becomes `ValueError`, warned once (read each branch; tested). An exception from `datagram_received` goes to the loop's handler and the transport keeps reading (asyncio behaviour, from memory). |
| 20 | `_task_done` (`465-468`) | O1 holds (logged). O5: C3. |
| 21 | `_tcp_client` (`515-554`) 2nd | Read, handshake and drain failures hold: `TimeoutError` is an `OSError` (probed), the `finally` frees the slot. Overload flag: C2. Non-`OSError` from `resolve`: C16. |
| 22 | `_UdpServer` (`557-588`) 2nd | Counter holds through `finally`. Overload flag: C2. A `sendto` failure is silent, which is normal for UDP. |
| 23 | `_forward_udp`, `_ReplyCatcher` (`599-629`) 2nd | Holds for containment and cleanup (transport closed in `finally`). O4: C6. |
| 24 | `_TcpUpstream` (`632-664`) 2nd | Close-on-failure holds, so a late reply cannot be matched to the next query. Retry: C5. `drain()` has no timeout: could not construct a reachable stall (a query never exceeds the high-water mark by enough), not filed. |
| 25 | `main` (`765-771`) | O3 holds for the two named errors. O5: C8. |
| 26 | `shim._log` | C12. |
| 27 | `DNSMessage.set_return_msg`, `rr_from_text` | Holds: `ValueError` becomes `False`, the module sets `MODULE_ERROR` (read the module's call sites, `pfb_unbound.py:7302`, `7369`, `7421`, `7463`, `7503`, `7647`). The cause is not logged anywhere; the module emits only A, AAAA, CNAME, TXT and SOA, which are supported. |
| 28 | `dnswire.parse`, `encode`, names | Parse holds (row 12). Encode: C16. |
| 29 | Observer `init_standard` | Holds: no socket or no registration is warned and Unbound starts. |
| 30 | Observer `relay_upstream_response` 2nd | Non-`OSError` warned once (tested). `OSError`: C11, C19. |
| 31 | Observer `deinit` | Holds. |
| 32 | `proxyv2.header`, `proxy_endpoints` | Hold: inputs are kernel addresses; a family mismatch is removed before the header is built. |
| 33 | `tests/dns_proxy/hang_guard.py` | C18. |
| 34 | Tests of failure paths | Gaps named in C1, C2, C5, C15. No skips hide failures: missing `openssl` or Docker fails the test (read `dot_helpers.py:35`, `test_integration_unbound.py:146`, `176`). `NEEDS_ROOT` skips exist in `test_privilege_drop.py` (unexamined: whether CI runs them as root). |

## 3. Outside my lens, and not checked

Outside my lens:

- `proxy.py:152-155`: see C21.
- The proxy is not chrooted, while the module inside Unbound sees paths under the chroot; whether the log and
  database paths resolve to the same files is a PHP and deployment question.

Not checked:

- The PHP and rc side beyond the launch line and the stop loop (`pfblockerng.inc:4027-4100`): whether anything
  limits restarts (C8) or restarts the proxy when an address appears (C17).
- The stop sequence sends KILL at 5 s, while `deinit` may join five threads for up to 5 s each; whether queued
  writes are lost on a slow stop was not traced.
- `tests/dns_proxy/test_integration_unbound.py`, `test_unbound_clause_shape.py`, `test_safesearch.py`,
  `test_dot.py` and `frontend_helpers.py` were read by name and by search only, not line by line.
- asyncio and CPython `ssl` behaviour cited above is from memory of CPython 3.11 to 3.13, except where marked
  as probed. FreeBSD values (`EAI_NONAME`, `maxdgram`) are from memory.
- No reproduction was built for any candidate except the C7 probe.
