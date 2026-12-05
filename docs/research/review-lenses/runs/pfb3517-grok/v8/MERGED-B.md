# Merged findings, run B (PR pfBlockerNG#3517, Python DNS proxy)

Merged from the 14 lens reports in `out8-grok/cand-B/`. Nothing judged, nothing dropped. Paths: `pfb_dns_proxy.py`, `dnswire.py`, `unbound_shim.py`, `pfsense_dot.py`, `proxyv2.py`, `pfb_upstream_observer.py` are under `src/usr/local/pkg/pfblockerng/dns_proxy/`; test files under `tests/dns_proxy/`. Lens notes placed under "Outside my lens" are folded into the entries they match as detail; they are not counted as raw candidates. The test-honesty report's "Gaps with no defect named" bullets sit inside its candidate section and are counted as `test-honesty:gap1`..`gap5`.

## Filtering bypass and exposure

### B-1. Non-QUERY opcodes skip the blocklist, the RR cap and the parser
- Where: `pfb_dns_proxy.py:337`
- Wrong: `resolve` forwards the client's original bytes when opcode ≠ 0, before `qdcount`, `MAX_QUERY_RRS` and `dnswire.parse`; the module never runs and nothing is logged to DNSBL.
- Scenario: a query for a sinkholed name sent with opcode NOTIFY (4), as `test_frontend_e2e.py:192` builds; or a 65535-byte TCP frame whose counts would be FORMERR on a QUERY.
- Consequence: the client gets Unbound's reply for a name the filter should stop (whether Unbound returns address data for non-QUERY opcodes is unverified), and can hand Unbound packets the proxy refuses to parse. failure-paths and resources also noted the missing cap/parse outside their lens.
- Sources: security:1
- Cleanup: no

### B-2. Non-QUERY forward that gets no reply returns silence, no SERVFAIL, no log
- Where: `pfb_dns_proxy.py:337`
- Wrong: `return await forward(wire)` sits before the `try` and before the "no reply" branches (`:349`, `:361`) that log and SERVFAIL; `_forward_udp`/`_TcpUpstream` return `None` on `OSError`, `TimeoutError`, `IncompleteReadError`.
- Scenario: a UDP or TCP NOTIFY/UPDATE while Unbound is silent, slower than `--timeout`, or out of sockets.
- Consequence: UDP client retries until its own timeout; TCP client gets nothing and holds one of 128 slots. No log line.
- Sources: failure-paths:1
- Cleanup: no

### B-3. TCP/DoT: a frame `resolve` drops is never answered, connection stays open
- Where: `pfb_dns_proxy.py:543` (`_tcp_client`), `:334`
- Wrong: `resolve` returns `None` for frames < 12 bytes, QR set, or a forwarded non-zero opcode with no reply; the TCP handler skips the write and loops back to `readexactly(2)`. The anti-reflection reason only applies to UDP.
- Scenario: client sends a 4-byte length-prefixed payload or a QR-set message, then a normal query on the same connection.
- Consequence: client waits for a reply that never comes until the 30 s idle timeout or its own give-up; a pipelining client can match the next reply to the wrong question. UDP is just silence.
- Sources: local-logic:1, sibling-parity:2
- Cleanup: no

### B-4. Moved Unbound still answers plain DNS on loopback 5354 without the module
- Where: `pfblockerng.inc:3550`, `:12488`; `test_unbound_clause_shape.py:128`
- Wrong: the clause keeps `port: 5354` on 127.0.0.1/::1 alongside the PROXY port 5353; pfSense's preamble allows `127.0.0.0/8` and `::1`; while forwarding, Unbound loads only `pfb_upstream_observer.py`, which never filters.
- Scenario: any process on the firewall sends a normal QUERY to `127.0.0.1:5354` or `::1:5354`.
- Consequence: it resolves names the proxy would sinkhole, and nothing lands in the DNSBL log. (state-consistency notes the same port as a second, unfiltered service.)
- Sources: security:3
- Cleanup: no

### B-5. PROXYv2 port trusts any local connector
- Where: `pfblockerng.inc:12490`; `proxyv2.py:12`
- Wrong: `proxy-protocol-port: 5353` on loopback carries no secret; `header()` copies whatever addresses it is given.
- Scenario: a local process writes a v2 header with an allowed LAN source address, then a QUERY, to `127.0.0.1:5353`.
- Consequence: Unbound treats the forged address as client for ACL and query log (likely, per Unbound's documented behaviour); the observer then reports that address and the proxy logs an upstream block against the victim (`pfb_unbound.py:3918`).
- Sources: security:4
- Cleanup: no

### B-6. Proxy-built answers bypass Unbound access control and rate limiting
- Where: `pfb_dns_proxy.py:347`, `:406`
- Wrong: sinkholes, FORMERRs and SERVFAILs built by the proxy are `sendto`'d to the request's source; Unbound's `access-control` and RRL apply only to forwarded queries. `test_client_in_a_refused_subnet_gets_refused_through_the_proxy` covers only a forwarded name.
- Scenario: resolver reachable from a guest/WAN host that Unbound's ACL refuses; host queries a listed name or sends an unparseable one-question packet.
- Consequence: the refused host learns which names are listed and can reflect sinkhole/FORMERR at a spoofed source, unthrottled.
- Sources: security:2
- Cleanup: no

### B-7. UDP/TCP/DoT budgets are process-wide; a zero-length TCP frame stream spins the only thread
- Where: `pfb_dns_proxy.py:89`, `:523`, `:537`, `:539`, `:565`, `:653`
- Wrong: `MAX_UDP_INFLIGHT` (512) and `MAX_TCP_CLIENTS` (128) are shared with no per-address cap; DoT handshakes count from accept; `readexactly(size)` accepts 0..65535, and `size == 0` returns immediately, `resolve` drops it, loop repeats without the idle timer firing.
- Scenario: one LAN host opens 128 TCP connections dribbling a byte every 29 s, or streams 2-byte zero lengths on one connection, or keeps 512 UDP queries outstanding.
- Consequence: other clients' UDP is dropped and TCP/DoT closed at accept; the zero-length stream keeps the single event-loop thread busy.
- Sources: security:5
- Cleanup: no

### B-8. `module.operate` (including regex search) runs unbounded on the only event-loop thread
- Where: `pfb_dns_proxy.py:321-325`, `:358`; `pfb_unbound.py:5329-5335`
- Wrong: Unbound runs the module on worker threads; the proxy runs it synchronously inside `resolve` on the asyncio thread. `_regex_timed_search` cannot interrupt a match. Loop timers (5 s upstream, 30 s idle, 10 s handshake, SIGTERM handler) do not advance during it.
- Scenario: a client-chosen query name makes a feed regex that passed the shape gate run for seconds.
- Consequence: every client (UDP, TCP, DoT, observer datagrams) stalls for the match; over 5 s the supervisor's SIGKILL (B-27) fires with no deinit.
- Sources: resources:4, security:6
- Cleanup: no

### B-9. Module logging fallback sleeps on the event-loop thread
- Where: `pfb_unbound.py:3396`, `:3470`; reached from `pfb_dns_proxy.py:358`, `:372`
- Wrong: if `pfb_setup_logging` failed, `pfb_log` appends in the caller and `time.sleep(0.25)` up to four times per line; in the proxy that caller is the single loop thread.
- Scenario: log pipeline did not start; a query is blocked or answered so the module logs it.
- Consequence: every other client and observer report waits out the sleep; bursts of logged queries stack delays.
- Sources: concurrency:6
- Cleanup: no

### B-10. Default stays root, then imports Python from a directory the unbound user can write
- Where: `pfb_dns_proxy.py:686`, `:734`; `unbound_shim.py:448`; `test_privilege_drop.py:39`
- Wrong: `--user` defaults to unset (no drop); the docstring's example omits `--user`; `install` inserts `module_dir` at `sys.path[0]` and `chdir`s before `exec_module`. The packaged rc passes `--user unbound`, so the shipped service avoids this.
- Scenario: started as root per the docstring with `--module-dir /var/unbound`; user unbound has planted `/var/unbound/json.py`.
- Consequence: that file runs as root.
- Sources: security:7
- Cleanup: no

### B-11. Legacy DNS-TXT control treats a loopback peer as authority, and the proxy always listens on loopback
- Where: `pfb_unbound.py:7478`; `pfb_dns_proxy.py:163`
- Wrong: the module runs the control command when the client address is `127.0.0.1`, `::1` or `::ffff:127.0.0.1`; the proxy stores the kernel peer and the rc script always adds loopback listens.
- Scenario: operator enables `python_control_legacy` (default off); any local process sends the TXT command to the proxy on loopback.
- Consequence: that local process runs DNSBL control commands.
- Sources: security:12
- Cleanup: no

## Upstream observer and its socket

### B-12. Observer socket exists with the umask mode until `chmod 0600`
- Where: `pfb_dns_proxy.py:445-448` (`serve_observer`)
- Wrong: `bind` creates the AF_UNIX inode as `0666 & ~umask`, then `chmod(0o600)`; no `umask(0o077)` around it, no sender check. Umask 022 gives 0644/0755 (not writable by others); umask 0 or 002 opens a forge window. A datagram queued in the window is delivered when the endpoint starts.
- Scenario: the daemon's umask grants group/other write, and a local user `sendto`s a JSON report between `bind` and `chmod` (or races a restart that re-binds).
- Consequence: an `Upstream_Block` row and counter increment for a client, name and EDE the sender chooses; can trip the forwarding gate. claims-vs-code and failure-paths also note that a failing `chmod`/endpoint leaves the path behind (see B-13).
- Sources: concurrency:8, external-contracts:10, claims-vs-code:9, failure-paths:20, state-consistency:13
- Cleanup: no

### B-13. Observer socket path is left behind when the datagram endpoint fails after `bind`
- Where: `pfb_dns_proxy.py:445-456`, `:494-499`, `:746-749`
- Wrong: on `chmod` or `create_datagram_endpoint` failure the fd is closed but the path not unlinked; `_observer` is set only on success so `stop` will not remove it; `serve` logs and continues.
- Scenario: `bind` succeeds, `create_datagram_endpoint` raises.
- Consequence: a dead `pfb_upstream.sock` sits in the module dir; upstream-block reports are dropped for the process lifetime until a later start replaces it.
- Sources: resources:8
- Cleanup: no

### B-14. Whoever can send to `pfb_upstream.sock` picks the client and name of an upstream-block alert, or can disable detection
- Where: `pfb_dns_proxy.py:267`, `:433`, `:442`; `pfb_unbound.py:3918`; `test_upstream_observer.py:222`; `test_a_file_that_is_not_a_socket_is_never_removed`
- Wrong: the JSON report is accepted with no check that this process forwarded the query; empty `client` becomes `127.0.0.1`; a non-socket file at the path is left in place and the listener is not created.
- Scenario: a process running as unbound sends a report blaming a LAN address with block-like flags, or plants a regular file at `pfb_upstream.sock` before the proxy binds.
- Consequence: `dnsbl.log` and the Upstream counter blame that address, or upstream-block detection is silently off. Answers unchanged.
- Sources: security:8
- Cleanup: no

### B-15. Report `qname` is not validated as a DNS name
- Where: `pfb_dns_proxy.py:275` (`_upstream_report`)
- Wrong: any non-empty string ≤ 1024 chars is accepted; a dots-only name becomes the module's `"Unknown"` via `rstrip(".")`.
- Scenario: a datagram on the socket (proxy user) with `"qname": "not a name"` or `".."` plus block-like flags/EDE.
- Consequence: the module's upstream-block logger runs for that string.
- Sources: local-logic:14
- Cleanup: no

### B-16. Upstream-block report with no client is logged as the firewall (127.0.0.1)
- Where: `pfb_upstream_observer.py:83-85`; `pfb_unbound.py:3903-3915`; `test_a_report_without_a_client_is_logged_against_the_resolver`
- Wrong: observer sends `"client": ""` when `reply_list` is missing; the module treats blank as missing and logs `127.0.0.1`. The PR claims attribution stays with the real client.
- Scenario: an upstream answer with no mesh client (prefetch, validation lookup, null `reply_list`) classifies as an upstream block.
- Consequence: `dnsbl.log` shows the block as the firewall's own lookup.
- Sources: claims-vs-code:7
- Cleanup: no

### B-17. Observer turns a missing address into the string `"None"`, which the proxy rejects
- Where: `pfb_upstream_observer.py:85`; `pfb_dns_proxy.py:279-280`
- Wrong: Unbound's `_sockaddr_storage_addr` returns `None` when `getnameinfo` fails; `str(None)` is `"None"`, `ipaddress.ip_address("None")` raises, the report is dropped (only the first logged).
- Scenario: an upstream response whose client sockaddr `getnameinfo` rejects.
- Consequence: that upstream block is not logged and does not trip the forwarding gate.
- Sources: external-contracts:8
- Cleanup: no

### B-18. Observer sets `MODULE_ERROR` on any event other than NEW, PASS, MODDONE
- Where: `pfb_upstream_observer.py:70-77`; `test_upstream_observer.py:147` (`test_the_observer_is_a_pass_through_in_unbounds_module_chain` pins event 2 → `MODULE_ERROR`)
- Wrong: the file says it changes nothing, yet `reply`, `noreply`, `capsfail`, `error` events fail the query. It sits at `python_order: pre_validator` (`pfblockerng.inc:12556`) on the live path while forwarding.
- Scenario: Unbound delivers one of those events to the observer's `operate` (unverified whether a WAIT_MODULE pass-through ever receives them).
- Consequence: the client gets SERVFAIL for a lookup Unbound would have answered.
- Sources: claims-vs-code:8, local-logic:7, internal-interactions:6
- Cleanup: no

### B-19. Observer `sendto` failure is swallowed silently; the report is lost with no retry or log
- Where: `pfb_upstream_observer.py:91-94`; `pfb_dns_proxy.py:420-431`
- Wrong: non-blocking `sendto` `OSError` is `pass` (the warn-once covers only other exceptions). Triggers: datagram over the AF_UNIX limit (hex-encoded EDNS data), `EAGAIN`/`ENOBUFS` on a full buffer, `EACCES` when the proxy was started without `--user` (socket 0600 owned by root), `ENOENT` when chroot and `--module-dir` diverge, proxy not listening or racing `stop`.
- Scenario: forwarding on, an upstream block (NXDOMAIN-without-RA, EDE 15/17) and any of the triggers above.
- Consequence: no `Upstream_Block` row, counter and forwarding gate unchanged; nothing in either log says detection is off. Client answer unaffected.
- Sources: local-logic:8, failure-paths:2, internal-interactions:5, state-consistency:4
- Cleanup: no

### B-20. Report size caps discard genuine upstream blocks, logged as "malformed" then silenced; the 4 KiB rationale is wrong
- Where: `pfb_dns_proxy.py:95-97`, `:275-287`, `:426-429`; `pfb_upstream_observer.py:89`; `test_upstream_observer.py:263`
- Wrong: > 8 options, one option > 8192 hex digits, or an escaped qname > 1024 chars rejects the whole report as `ValueError`, same path as a corrupt datagram; `_malformed_reported` silences every later one. Comment "4 KiB: more than an upstream UDP reply holds" is false for `edns-buffer-size` > 4096 or TCP upstream responses; a 255-octet name escaped can exceed 1024.
- Scenario: forwarding on; an upstream block carries a large EDNS option or many options, or a long escaped qname.
- Consequence: that block is not logged or counted; if first, the warning says "malformed" and later oversized blocks vanish silently. A small EDE beside an over-cap option is not tested.
- Sources: resources:6, sibling-parity:8, state-consistency:5
- Cleanup: no

### B-21. Warn-once flags hide later, different failures
- Where: `pfb_upstream_observer.py:95`; `pfb_dns_proxy.py:427`
- Wrong: the first unexpected exception in `relay_upstream_response`, and the first malformed datagram on the proxy, are logged once; a flag suppresses every later one, including a different exception.
- Scenario: a first `AttributeError`, then an ongoing `TypeError`; or a first bad datagram then a different malformation.
- Consequence: detection keeps failing while the log looks like one incident.
- Sources: failure-paths:19
- Cleanup: no

### B-22. Observer warn-once flag is unsynchronised across Unbound worker threads
- Where: `pfb_upstream_observer.py:96`
- Wrong: `if not _warned: _warned = True` then `log_warn`, no lock; the callback runs on multiple Unbound workers.
- Scenario: two failing upstream responses at once with `num-threads` > 1.
- Consequence: the "once" warning prints more than once. Answers unaffected.
- Sources: concurrency:4
- Cleanup: no

### B-23. Observer `deinit` closes the socket while workers may be in `sendto`
- Where: `pfb_upstream_observer.py:60`, `:91`
- Wrong: `deinit` closes `_sock` without clearing the global or holding a lock.
- Scenario: Unbound reload/stop while workers are in the response callback (depends on pythonmod quiescing, unverified).
- Consequence: report lost via swallowed `OSError`, or, if the fd number is reused, the report is written into another socket in the Unbound process.
- Sources: concurrency:5
- Cleanup: no

### B-24. `stop` unlinks the observer socket by name, deleting a newer process's socket
- Where: `pfb_dns_proxy.py:437`, `:494`
- Wrong: `stop` does `os.unlink(path)` by name, not the inode this process bound.
- Scenario: two processes share `--module-dir`; the newer replaces the socket; the older one stops (the shipped supervisor avoids this).
- Consequence: Unbound's reports fail until something rebinds; the survivor does not.
- Sources: concurrency:3
- Cleanup: no

### B-25. `serve_observer` replaces a live socket held by another proxy without checking
- Where: `pfb_dns_proxy.py:437`
- Wrong: any socket at `pfb_upstream.sock` is unlinked and replaced, no check another live proxy owns it.
- Scenario: a manual second start.
- Consequence: the old process keeps a deleted inode, receives no further reports, and does not log that detection stopped.
- Sources: failure-paths:25
- Cleanup: no

## Shutdown, startup and supervisor

### B-26. `stop`: an unlink error other than `FileNotFoundError` skips `shutdown`/`deinit`
- Where: `pfb_dns_proxy.py:498`, `:759`
- Wrong: only `FileNotFoundError` is suppressed; `EACCES`/`EISDIR`/`EBUSY` aborts `stop`, so `deinit` never runs and the error replaces any in-flight exception from `serve`.
- Scenario: the socket path cannot be removed at stop (permissions changed, or cwd moved so the relative name points elsewhere).
- Consequence: watcher stop events not set, sqlite not closed from `deinit`; last writes cut.
- Sources: failure-paths:14
- Cleanup: no

### B-27. `deinit` joins kqueue watchers on the loop thread; the rc script SIGKILLs at 5 s before sqlite/log close
- Where: `pfb_dns_proxy.py:759-762`; `pfb_unbound.py:3948-4027`, `:1022-1026`, `:550` (`RELOAD_POLL_INTERVAL = 2.0`), `:2246-2286`; `pfblockerng.inc:4067`, `:4087-4091`
- Wrong: watchers notice the stop flag only after `kqueue.control` returns (up to 2 s each; the `Event` does not wake it); `deinit` joins reload, query (always) and control (with `python_control`) sequentially, each `join` up to 5 s, before sqlite close (`:4008`) and log-listener stop (`:4013`). The rc stop sends KILL 5 s after TERM.
- Scenario: service stop/restart with watchers just entered `wait(2.0)`; with Python Control on, ~6 s before the DB close.
- Consequence: process SIGKILLed mid-deinit: sqlite unclosed, log queue unflushed, TCP/DoT `finally` never run, in-flight TCP upstream sockets dropped; supervisor logs that TERM was ignored.
- Sources: concurrency:1, resources:3
- Cleanup: no

### B-28. `maxmindReader.close()` in `deinit` is outside every `try`
- Where: `pfb_unbound.py:3963`
- Wrong: a raise there skips the watcher joins and sqlite close and propagates out of `shutdown`.
- Scenario: MaxMind enabled and `close()` raises.
- Consequence: dirty exit as in B-26, from `deinit`'s first line.
- Sources: failure-paths:15
- Cleanup: no

### B-29. Every non-config exit is restarted every 5 s forever, with plain DNS down
- Where: `pfb_dns_proxy.py:768`; `pfblockerng.inc:4061`, `:4089`
- Wrong: `daemon -r -R 5` restarts with no limit; `main` turns only `DropError`/`ListenError` into a clean exit, everything else is a traceback; both restart.
- Scenario: no address bindable, user switch fails, bad `--module-dir`, init raises, DoT temp-file `OSError` (B-30).
- Consequence: LAN DNS down for the whole loop; a traceback or "no address could be bound" appended to `dns_proxy.log` every 5 s. Also notes the deinit-vs-KILL race of B-27.
- Sources: failure-paths:13
- Cleanup: no

### B-30. DoT temp PEM write `OSError` kills the process instead of leaving plain DNS up
- Where: `pfsense_dot.py:106`; `pfb_dns_proxy.py:699`, `:765`, `:44`
- Wrong: temp-dir creation / PEM `os.open`/`write` are outside the `try` that wraps `load_cert_chain`; `_dot_setup` catches only `DotConfigError`; `main` does not catch `OSError`.
- Scenario: `--dot` with `/tmp` full or unwritable.
- Consequence: process dies before any listener binds and enters the restart loop (B-29), contrary to the comment that a DoT failure must not do this.
- Sources: failure-paths:3
- Cleanup: no

### B-31. A failure serving DoT listeners after plain listeners are up tears down plain DNS
- Where: `pfb_dns_proxy.py:743`
- Wrong: `serve_listeners(dot_listeners, …)` runs after plain listeners are serving; an exception there is not skipped per-address, and `finally` stops the plain listeners.
- Scenario: `start_server`/`create_datagram_endpoint` fails after `bind` succeeded (e.g. `EMFILE`).
- Consequence: plain DNS, already up, is closed and the process enters the restart loop.
- Sources: failure-paths:16
- Cleanup: no

### B-32. `install` leaves partial global state when `chdir` fails
- Where: `unbound_shim.py:443`; `pfb_dns_proxy.py:119`
- Wrong: `_saved`, `builtins` injection and `sys.path` insert happen before `os.chdir`, which is outside the `try` that calls `uninstall`; `boot` rolls back only when `init_standard` fails.
- Scenario: `--module-dir` missing or not searchable after the privilege drop.
- Consequence: process exits with a traceback into the restart loop; in-process callers (tests) see "shim already installed" on the next boot instead of a retry.
- Sources: failure-paths:4
- Cleanup: no

### B-33. `uninstall` does not restore the working directory
- Where: `unbound_shim.py:449`, `:463`
- Wrong: `install` `chdir`s to `module_dir`; `uninstall` restores builtins, `sys.modules`, `sys.path` but not the cwd, including when `install` fails and calls `uninstall` itself.
- Scenario: `boot` raises `ImportError` and the caller stays in-process.
- Consequence: later relative opens (including the observer socket name) resolve inside the module dir.
- Sources: local-logic:16
- Cleanup: no

### B-34. `boot` reports success although module init partially failed
- Where: `pfb_dns_proxy.py:121`; `pfb_unbound.py:2228`, `:2302`; `unbound_shim.py:98`
- Wrong: `boot` raises only if `init_standard` returns False; the shim's registrars always return True, and sqlite/watcher/list/logging failures are stderr writes followed by `return True`.
- Scenario: DNSBL sqlite cannot open, a watcher will not start, a list fails to load.
- Consequence: proxy logs "listening" and answers with empty or partial filtering; only stray stderr lines report it.
- Sources: failure-paths:11
- Cleanup: no

### B-35. Log setup can recurse into `RecursionError`, and queued module errors are dropped
- Where: `pfb_unbound.py:1601`, `:1609`, `:516`, `:526`, `:2236`; `pfb_dns_proxy.py:107`, `:377`, `:547`
- Wrong: `ensure_stderr_sink` installs `basicConfig` only when the log dir is unwritable; if the dir is writable but `py_error.log` cannot open, no handler exists, `sys.stderr` is still replaced with `log_stderr`, and the last-resort handler writes back to it. After the async worker starts, a full queue drops writes into an unread `async_dropped`. `resolve`'s handler logs before setting `MODULE_ERROR`, so a raising `log_err` skips the SERVFAIL.
- Scenario: log file unopenable (directory, `ENOSPC`, `EACCES`) and any stderr write during init.
- Consequence: `RecursionError` replaces the original message, boot fails into the restart loop with DNS down; later, module error text silently discarded; on TCP the client gets a bare close.
- Sources: failure-paths:12
- Cleanup: no

## Query path: UDP/TCP forwarding

### B-36. `udp_inflight` leaks when a spawned handler never starts
- Where: `pfb_dns_proxy.py:567`, `:572`, `:498`, `:585`
- Wrong: `datagram_received` increments `udp_inflight` before `spawn`; the decrement is in the task's `finally`. A task cancelled before its first step (by `stop`) never runs `finally`; if `ensure_future` raises, the slot leaks too.
- Scenario: SIGTERM wakeup queued ahead of spawned UDP tasks; or `ensure_future` raising on a closing loop.
- Consequence: counter and `udp_overloaded` stay high; a `Frontend` served again would drop every datagram. No client affected in today's single-serve process (reproduced on the interpreter for the cancel case).
- Sources: concurrency:2, failure-paths:23
- Cleanup: no

### B-37. UDP forward can accept a late reply from an earlier query on a reused port
- Where: `pfb_dns_proxy.py:604`, `:613`, `:373`
- Wrong: each forward uses a fresh connected socket and accepts the first datagram whose id matches the client's id; the ephemeral port can be reused immediately.
- Scenario: a forward times out on id 0x1234; the next forward draws the same port and id; the late datagram arrives.
- Consequence: the later client gets the earlier answer (relayed unchanged).
- Sources: concurrency:7
- Cleanup: no

### B-38. TCP/DoT upstream returns the next frame without checking it answers this query
- Where: `pfb_dns_proxy.py:651`, `:653`; contrast `_ReplyCatcher` `:604-605`
- Wrong: `_TcpUpstream.__call__` returns whatever length-prefixed frame arrives next; UDP checks the id.
- Scenario: the upstream stream delivers a frame whose id/question is not the one just written on a still-open connection.
- Consequence: the client gets another message's answer (relayed unchanged at `:373`).
- Sources: security:9, sibling-parity:10
- Cleanup: no

### B-39. Reused upstream TCP connection retries after a post-write timeout
- Where: `pfb_dns_proxy.py:641-658` (`:651`)
- Wrong: `reused` is sampled before the write; on a reused connection every `OSError`, `IncompleteReadError` and `TimeoutError` closes and resends, although the comment says only an idle close is retried.
- Scenario: second and later queries on a client TCP/DoT connection while Unbound is slower than `--timeout`.
- Consequence: Unbound resolves twice; a first reply that did arrive is discarded; the client waits two timeouts then SERVFAIL; the observer can send two reports and double-count an upstream block. state-consistency adds that, without an id check (B-38), a stream one message ahead answers later queries with the previous response.
- Sources: failure-paths:5, state-consistency:10
- Cleanup: no

### B-40. `--timeout` is one deadline on UDP but several, plus an untimed `drain()`, on TCP/DoT
- Where: `pfb_dns_proxy.py:613`, `:642`, `:652`, `:653`, `:15`, `:678`
- Wrong: UDP wraps send + reply in one `wait_for`; TCP times `open_connection`, the length read and the body read separately and leaves `drain()` of header + query untimed.
- Scenario: Unbound accepts the TCP connection then stops reading, or trickles length then body.
- Consequence: TCP/DoT client waits much longer than "seconds to wait for Unbound before answering SERVFAIL" (or forever in `drain`), holding one of 128 slots; a stuck Unbound can pin all slots.
- Sources: sibling-parity:1
- Cleanup: no

### B-41. `--timeout` accepts any float: `<= 0` fails every forward, NaN crashes, inf never expires
- Where: `pfb_dns_proxy.py:678`, used at `:625`, `:647`, `:653`
- Wrong: `type=float`, no range check.
- Scenario: `--timeout 0`/negative, `--timeout nan`, `--timeout inf`.
- Consequence: `<= 0`: every forwarded query SERVFAILs at once and the per-query log (B-43) runs at CPU speed; NaN: `ValueError` in the selector kills the process into a 5 s crash loop; inf: upstream sockets held until a reply.
- Sources: local-logic:9, resources:2
- Cleanup: no

### B-42. `parse_hostport` mis-splits unbracketed IPv6 and accepts malformed brackets
- Where: `pfb_dns_proxy.py:179`, used for `--upstream` at `:689`
- Wrong: last colon splits host/port; one leading `[` and trailing `]` stripped independently; host not validated. `::1` → host `:` port 1; `2001:db8::1` → `2001:db8:` port 1; `::5353` → `:` port 5353; `[]:53` → host `""`; `[::1:5353` → `::1` port 5353 (confirmed by running).
- Scenario: `--upstream ::1` or another unbracketed IPv6 literal.
- Consequence: startup succeeds; forwarded queries go to a bogus host/port and SERVFAIL while DNSBL answers still work.
- Sources: local-logic:2, sibling-parity:3
- Cleanup: no

## Logging and operator visibility

### B-43. One "no reply from Unbound" warning per query fills `dns_proxy.log`, unrotated
- Where: `pfb_dns_proxy.py:350`, `:362`, `:621`; `unbound_shim.py:78-88`; `pfblockerng.inc:3566`, `:4061`
- Wrong: each unanswered forward logs a line (unlike the once-per-burst cap lines at `:508`, `:568`); comment at `:621` says the caller "says so once". `daemon -o` appends to the file; no newsyslog rule in the tree.
- Scenario: Unbound down/slow or `EMFILE`, clients keep asking (≈128 lines/s at the caps).
- Consequence: ≈1 GB/day at typical names, up to ≈12 GB/day for max-length names; disk fills.
- Sources: resources:1, failure-paths:6
- Cleanup: no

### B-44. Failed-query names go to a log file whose mode the proxy never restricts
- Where: `pfb_dns_proxy.py:350`; `pfblockerng.inc:4061`
- Wrong: `no reply from Unbound for {name} {type}` (and `resolve` tracebacks) go to `dns_proxy.log` via `daemon -o`; nothing sets the file mode; the directory is 0755.
- Scenario: a local account reads the log.
- Consequence: it sees queried names and traceback content.
- Sources: security:11
- Cleanup: no

### B-45. TCP/UDP overload flags clear only when usage drops to zero
- Where: `pfb_dns_proxy.py:508`, `:553`, `:569`, `:587`; `test_connection_limits.py:221`
- Wrong: `tcp_overloaded` clears only when `_clients` is empty; `udp_overloaded` only when `udp_inflight` is 0.
- Scenario: one long-lived TCP client stays connected while a later burst crosses the cap again.
- Consequence: only the first burst is logged; later turn-aways are silent.
- Sources: failure-paths:7
- Cleanup: no

### B-46. DoT clients turned away at the shared cap are logged as TCP
- Where: `pfb_dns_proxy.py:505` (`_turn_away`), `:90`
- Wrong: the message hardcodes "TCP client limit of 128 reached".
- Scenario: 128 DoT (or mixed) connections open; next DoT client is closed.
- Consequence: operator with idle plain TCP is told TCP is full.
- Sources: sibling-parity:9
- Cleanup: no

### B-47. A client that stops reading is logged as a crashed query task
- Where: `pfb_dns_proxy.py:546`, `:467`
- Wrong: `wait_for(writer.drain(), TCP_IDLE_TIMEOUT)` raises `TimeoutError` outside the inner `except`; `_task_done` logs `query task failed: {exc!r}` with no traceback.
- Scenario: a TCP client stops reading.
- Consequence: the disconnect is logged as a task crash; same repr-only line for genuine unexpected exceptions.
- Sources: failure-paths:8
- Cleanup: no

### B-48. TCP idle read timeout returns silently
- Where: `pfb_dns_proxy.py:539-542`; also `:626`, `:655`
- Wrong: `TimeoutError` on the idle read is a bare `return`; lang-python rule says a timeout "must raise loudly, never return silently" (forward-path `return None` is logged by the caller and may not be a violation).
- Scenario: client idle 30 s.
- Consequence: connection dropped with no operator log.
- Sources: project-rules:11
- Cleanup: no

### B-49. DoT handshake failures are swallowed with no log
- Where: `pfb_dns_proxy.py:547`
- Wrong: the TCP/DoT handler swallows every `OSError`; a handshake timeout is `ConnectionAbortedError`.
- Scenario: every DoT client rejects the certificate or times out.
- Consequence: startup still says `listening on … (DoT)`; failing handshakes are indistinguishable from no clients.
- Sources: failure-paths:9
- Cleanup: no

### B-50. Unresolvable or looping `caref` silently truncates the DoT chain
- Where: `pfsense_dot.py:55`; `test_dot.py:87`
- Wrong: the chain stops with no log.
- Scenario: certificate's `caref` names a CA absent from config.
- Consequence: DoT is up; clients needing the intermediate fail the handshake (silently, B-49); operator not told.
- Sources: failure-paths:17
- Cleanup: no

### B-51. Invalid `tlsport` silently becomes 853
- Where: `pfsense_dot.py:86`; `test_dot.py:64`
- Wrong: empty, non-numeric, 0 or out-of-range values fall back to 853 with no log.
- Scenario: `unbound/tlsport` is `8853x` or `65536`.
- Consequence: DoT on 853; nothing says the configured value was rejected.
- Sources: failure-paths:18
- Cleanup: no

### B-52. DoT certificate and port are read once and never reloaded
- Where: `pfsense_dot.py:62-87`; `pfb_dns_proxy.py:724`; `pfblockerng.inc` `pfb_dns_proxy_service`, `pfb_dns_proxy_ensure_running`
- Wrong: cert, CA chain and `tlsport` are read at start; nothing watches config.xml; no SIGHUP; restart only when the rc script bytes change.
- Scenario: operator replaces the Resolver certificate or changes the TLS port without changing listen addresses.
- Consequence: DoT clients keep the old (possibly revoked) certificate and old port.
- Sources: state-consistency:6
- Cleanup: no

### B-53. DoT context never selects ALPN `dot`
- Where: `pfsense_dot.py:100-101`; `pfb_dns_proxy.py:536`
- Wrong: no `set_alpn_protocols`; Unbound's `dot_alpn_select_cb` selects `dot`.
- Scenario: `--dot` on, a strict client (e.g. Android Private DNS) requires ALPN `dot`.
- Consequence: that client's DoT handshake fails; plain DNS fine.
- Sources: external-contracts:1
- Cleanup: no

## Wire format and EDNS

### B-54. Proxy-built replies replace the client's OPT with an empty one (options and UDP size dropped)
- Where: `pfb_dns_proxy.py:245-247` (`_edns_for`), `:250-253` (`_error` docstring "EDNS echoed"), `:256`; `dnswire.py:123-125`; `unbound_shim.py:255`
- Wrong: only the DO bit is copied into a new OPT with UDP size 1232 and no options; cookies, ECS and the advertised size vanish. Relayed replies keep Unbound's EDNS, so synthesized vs relayed differ. local-logic also raises the EDNS-version half (see B-55).
- Scenario: a query carrying a cookie or other option on a name the proxy answers itself (block, NODATA, SafeSearch, FORMERR, SERVFAIL).
- Consequence: a client requiring its cookie echoed discards the answer or retries; docstring is false.
- Sources: claims-vs-code:6, local-logic:3, sibling-parity:5
- Cleanup: no

### B-55. EDNS version ≠ 0 is answered normally instead of BADVERS
- Where: `pfb_dns_proxy.py:245-247`
- Wrong: only OPT TTL bit 15 is read; `(ttl >> 16) & 0xFF` is never checked (RFC 6891 §6.1.3).
- Scenario: a client sends EDNS version 1.
- Consequence: NOERROR/block with a version-0 OPT; a compliant client may reject it or retry forever.
- Sources: external-contracts:4
- Cleanup: no

### B-56. Two OPT records are not FORMERR on locally answered queries
- Where: `pfb_dns_proxy.py:339`, `:246`
- Wrong: up to 8 extra RRs allowed; first OPT used; local answer rebuilt with one OPT.
- Scenario: a query with two OPT RRs that DNSBL or SafeSearch answers locally.
- Consequence: NOERROR instead of FORMERR (forwarded queries let Unbound FORMERR).
- Sources: external-contracts:6
- Cleanup: no

### B-57. UDP replies built by the proxy ignore the client's payload size and never set TC
- Where: `pfb_dns_proxy.py:245-247`, `:256-260`, `:399-402`, `:406-418`, `:583-584`; `dnswire.py:123-125`
- Wrong: the OPT class (client size) is never read; nothing sets `dnswire.TC`; the encoded message is sent whole.
- Scenario: a UDP answer the proxy builds (large SafeSearch chase result, long legacy `python_control` TXT) exceeds 512 (no OPT) or the advertised size.
- Consequence: a strict stub drops the oversized datagram and, with TC clear, never retries over TCP. Relayed Unbound replies are unaffected.
- Sources: external-contracts:2, local-logic:6, sibling-parity:4
- Cleanup: no

### B-58. A re-encoded reply can exceed the 16-bit TCP length or a UDP datagram
- Where: `dnswire.py:242-261`, `:330-333`; `pfb_dns_proxy.py:400-402`, `:256-260`, `:545`, `:467-468`, `:549-554`
- Wrong: name rdata is expanded and not recompressed; ~14-byte compressed RRs become ~267 bytes; `struct.pack("!H", len(reply))` raises above 65535, outside `resolve`'s `except`.
- Scenario: chase or rebuilt message from a highly compressed name-heavy upstream reply (`--upstream` to a non-Unbound host).
- Consequence: TCP handler dies and the client sees a reset; on UDP `sendto` fails and the client gets silence.
- Sources: resources:5
- Cleanup: no

### B-59. TXT rdata parsed with `shlex`, not DNS presentation format
- Where: `dnswire.py:340-344`; `unbound_shim.py:278`; `pfb_unbound.py:7501`
- Wrong: `shlex.split('"say "hi""')` yields `say hi`; Unbound's `sldns_str2wire_rr_buf` would fail and the module returns `MODULE_ERROR`.
- Scenario: legacy TXT control on and the reply text contains a quote or shell escape.
- Consequence: client gets a TXT not matching the command result, where Unbound would SERVFAIL.
- Sources: external-contracts:3
- Cleanup: no

### B-60. A legal forward compression pointer is FORMERR
- Where: `dnswire.py:218-222`; `test_dnswire.py:172-174`; `pfb_dns_proxy.py:341-344`
- Wrong: `_read_labels` rejects `target >= cur`; RFC 1035 §4.1.4 does not require backward pointers; the hop cap already stops loops.
- Scenario: a query whose QNAME points to a later label.
- Consequence: FORMERR; such senders cannot resolve through the proxy.
- Sources: external-contracts:5, local-logic:12
- Cleanup: no

### B-61. The 127-hop pointer cap is justified as a label limit, and rejects legal names
- Where: `dnswire.py:77`, `:201-225`; `test_hostile.py:96-98`; `test_dnswire.py:202-204`
- Wrong: comment "a name has at most 127 labels, so a longer pointer chain is not a compressed name" conflates hops with labels; 128 pointers to one label is a legal name.
- Scenario: a query or upstream reply whose name is reached through 128+ backward pointers.
- Consequence: query FORMERR; upstream reply → SERVFAIL.
- Sources: resources:7, claims-vs-code:10
- Cleanup: no

## Addresses, sockets, privileges

### B-62. UDP listen sockets do not set `IPV6_V6ONLY`; TCP ones do
- Where: `pfb_dns_proxy.py:213` vs `:217-219`
- Wrong: `socket.create_server` sets V6ONLY for AF_INET6; the plain UDP bind follows the sysctl default.
- Scenario: `--listen ::` plus an IPv4 listen on the same port on a kernel with v6only=0 (Linux, or a changed FreeBSD sysctl).
- Consequence: IPv6 UDP socket takes IPv4 traffic or the IPv4 UDP bind fails while TCP binds. Not reached by the shipped rc script.
- Sources: external-contracts:7
- Cleanup: no

### B-63. Cross-family client/local pair rewrites the local address to 0.0.0.0 or ::
- Where: `pfb_dns_proxy.py:170` (`proxy_endpoints`)
- Wrong: when families differ, the local address is replaced with a wildcard.
- Scenario: an IPv4 client accepted on an IPv6 socket (a socket not from `bind`, or no V6ONLY).
- Consequence: Unbound sees destination `0.0.0.0`; views/ACLs keyed on local address miss.
- Sources: local-logic:15
- Cleanup: no

### B-64. IPv6 scope id is dropped from client identity
- Where: `pfb_dns_proxy.py:163-176`, `:526-530`, `:578`; `pfb_unbound.py:1486`
- Wrong: `peer[:2]`/`addr[:2]` discard the scope id; PROXYv2 has no scope field.
- Scenario: link-local clients `fe80::1` on two interfaces, one on the group-policy bypass list.
- Consequence: both bypass DNSBL; logs, ACLs and group policy conflate them.
- Sources: local-logic:10, state-consistency:7
- Cleanup: no

### B-65. Privilege drop clears supplementary groups instead of loading the user's
- Where: `pfb_dns_proxy.py:149-155`, `:21-23`; `pfblockerng.inc:4061`
- Wrong: `os.setgroups([])` then `setgid`/`setuid`; no `initgroups`. The module docstring says supplementary groups are set to NAME's; the unit test expects `setgroups([])`.
- Scenario: `--user unbound` (shipped) whose access to the log dir, module dir or files depends on a supplementary group.
- Consequence: those opens fail after the drop; module may fail to log or load lists.
- Sources: claims-vs-code:5, external-contracts:9, local-logic:13
- Cleanup: no

## SafeSearch CNAME chase

### B-66. The chase result keeps only answer RRs: TC, rcode and authority from the chase are dropped, and the original lookup's rcode stays
- Where: `pfb_dns_proxy.py:366-370`, `:399-404`, `:256-260`, `:416-417`; `pfb_unbound.py:7296`, `:7305`, `:7342-7363`, `:7691-7698`
- Wrong: one UDP chase query (RD + DO, 1232) with no TC follow-up; the new message uses the planted CNAME's flags, empty authority/additional, `.answers` only; `return_rcode` is not set from the chase, so it is the original name's rcode (or default NOERROR in the planted message).
- Scenario: SafeSearch CNAME redirect where the chase reply is truncated, NXDOMAIN/SERVFAIL with no baked address (`nobaked.example` shape), carries SOA/DNSSEC in authority, or the original lookup returned SERVFAIL/REFUSED.
- Consequence: truncated target answer cached by the client as complete; a failing target yields NOERROR lone CNAME with no SOA; an erroring original name yields bare SERVFAIL instead of the module's CNAME; an unparseable truncated reply SERVFAILs the whole query. The chase also appears to Unbound as a second client query (logs, ACL).
- Sources: internal-interactions:4, state-consistency:1, sibling-parity:7, state-consistency:14
- Cleanup: no

### B-67. The chase query drops the client's CD bit
- Where: `pfb_dns_proxy.py:399`; `test_safesearch.py:144-154`
- Wrong: chase flags are RD only plus DO; CD not copied. Docstring says the chase is asked "as the same client".
- Scenario: client sets CD and the SafeSearch target is DNSSEC-bogus.
- Consequence: Unbound validates; module substitutes the baked IP; the client that asked to see the failure gets NOERROR.
- Sources: local-logic:4, state-consistency:2
- Cleanup: no

### B-68. Chase failure falls back to the baked address with no log
- Where: `pfb_dns_proxy.py:401`; `pfb_unbound.py:7362`, `:7286`; `test_safesearch.py:198`
- Wrong: `wire is None` gives an empty answer list and no log; rcode ignored; the baked fallback logs nothing either.
- Scenario: chase hits silence, SERVFAIL, NXDOMAIN or NODATA.
- Consequence: client gets NOERROR with a possibly ~15-minute-old baked address; nothing records the live failure.
- Sources: failure-paths:10
- Cleanup: no

### B-69. Chase appends every answer RR without owner check, and the target bypasses the NEW-pass filter
- Where: `pfb_dns_proxy.py:384`
- Wrong: `_chase_cname` forwards the target directly (no blocklist NEW pass) and appends all `parse(wire).answers` without comparing owners to the target.
- Scenario: Unbound's chase reply carries an RR whose owner is not the target, and the module's post-restart pass finishes.
- Consequence: extra records under the SafeSearch name's response; a listed target's lookup leaves the box before the block is substituted.
- Sources: security:10
- Cleanup: no

### B-70. The relay shortcut can send pre-chase bytes after a successful chase
- Where: `pfb_dns_proxy.py:371-376`, `:414-415`
- Wrong: `relay` is set when MODDONE leaves the same `return_msg` object and rcode, and not cleared on `MODULE_RESTART_NEXT`; `_send` returns `relay` first. An in-place edit of the original object is also sent as original bytes.
- Scenario: `operate` returns restart without a new `return_msg`, upstream is a single CNAME, second pass finishes (shipped SafeSearch assigns a new message, so latent).
- Consequence: chase result discarded; client gets pre-chase bytes.
- Sources: state-consistency:11
- Cleanup: no

### B-71. A second restart request discards a chase that succeeded
- Where: `pfb_dns_proxy.py:403-404`, `:380-381`; `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail`
- Wrong: after one chase, a further `MODULE_RESTART_NEXT` is returned and `resolve` turns it into SERVFAIL.
- Scenario: a module that plants a CNAME on every MODDONE.
- Consequence: SERVFAIL though Unbound answered the target.
- Sources: state-consistency:12
- Cleanup: no

### B-72. `MODULE_WAIT_SUBQUERY` and a second `MODULE_EVENT_PASS` have no branch
- Where: `pfb_dns_proxy.py:358`
- Wrong: only WAIT_MODULE, RESTART_NEXT and FINISHED are handled after NEW; others become SERVFAIL. Shipped module never sets WAIT_SUBQUERY.
- Scenario: `operate` returns `MODULE_WAIT_SUBQUERY`.
- Consequence: SERVFAIL without an upstream query.
- Sources: local-logic:11
- Cleanup: no

### B-73. `set_return_msg` failure becomes a silent SERVFAIL
- Where: `unbound_shim.py:281`; `pfb_unbound.py:7302`, `:7369`; `pfb_dns_proxy.py:380`
- Wrong: `ValueError` from `rr_from_text` turns into `False` with no log; SafeSearch sets `MODULE_ERROR` without logging; `resolve` sends a bare SERVFAIL without logging.
- Scenario: a SafeSearch answer or planted CNAME text that `rr_from_text` rejects.
- Consequence: client SERVFAIL, operator sees nothing.
- Sources: failure-paths:21
- Cleanup: no

### B-74. `fire_reply_callback` asserts `reply_list` outside any `try`
- Where: `unbound_shim.py:351`
- Wrong: the assert is outside its `try`; `_send` calls it outside `resolve`'s `try`.
- Scenario: something clears `mesh_info.reply_list` before the reply callback (none found).
- Consequence: `AssertionError`; client gets silence; `_task_done` logs the repr (under `-O`, logged and reply still sent).
- Sources: failure-paths:22
- Cleanup: no

### B-75. `proxy_endpoints` runs before the TCP handler's `try`
- Where: `pfb_dns_proxy.py:530`
- Wrong: an `ip_address` failure on `peername` escapes before the connection is tracked or closed.
- Scenario: asyncio returns a peername `ip_address` rejects.
- Consequence: accepted connection neither closed nor counted; fd lives until GC; task logged as failure.
- Sources: failure-paths:24
- Cleanup: no

## Interaction with Unbound's cache, logging and module behaviour

### B-76. DNSBL now runs before Unbound's cache and local-data
- Where: `pfb_dns_proxy.py:358`; `pfb_unbound.py:7517`, `:3863`
- Wrong: inside Unbound, cache hits never enter `operate` and local-data is answered before the module; the proxy always calls `operate` first.
- Scenario: a cached or host-override name that also matches a DNSBL/regex/wildcard rule.
- Consequence: client gets the sinkhole instead of the override or cached answer; newly listed cached names stop resolving immediately; every lookup pays a Python decision.
- Sources: internal-interactions:1
- Cleanup: no

### B-77. Cache and local-data answers are logged as ordinary `reply` rows
- Where: `pfb_dns_proxy.py:411-413`; `unbound_shim.py:7`, `:103-107`; `pfb_unbound.py:3480`, `:3502`, `:3508`, `:3638`, `:3849-3874`, `:7690`; `pfblockerng.inc:19847`
- Wrong: `_send` fires only `reply`/`reply_servfail`; `reply_cache`/`reply_local` never run, so MODDONE logs `m_type` `reply`, uses `get_o_type` (first rrset type) instead of the query type, and skips the 10-digit TTL rewrite. `reply` callback returns early except for `python_control`/noAAAA names.
- Scenario: proxy on, reply logging on, a repeated lookup (cache hit) or host override.
- Consequence: `dns_reply.log`/`unified.log` mislabel or omit those rows; cache/local counters under-count; CNAME chains logged as CNAME. internal-interactions also covers the RRSIG-first type (B-78).
- Sources: cleanup:12, internal-interactions:2, sibling-parity:6, state-consistency:8
- Cleanup: no

### B-78. An RRSIG before its covered RR becomes the first rrset
- Where: `unbound_shim.py:210-221`; `pfb_unbound.py:2729-2738`, `:3505`, `:7538`
- Wrong: `_build_rrsets` attaches an RRSIG only if the covered set already exists; otherwise it is its own rrset, counted in `an_numrrsets`.
- Scenario: answer with RRSIG before A/CNAME (DO set).
- Consequence: reply log type is RRSIG; `an_numrrsets > 1` makes the module walk a CNAME target it would not inside Unbound, so a listed target can block depending on RR order.
- Sources: local-logic:5, state-consistency:9
- Cleanup: no

### B-79. `storeQueryInCache` is a no-op; Unbound caches the pre-filter answer and `no_cache_store` is ignored
- Where: `unbound_shim.py:110-115`; `pfb_dns_proxy.py:359-374`; `pfb_unbound.py:7354`, `:7365-7383`, `:7373`, `:7668`; `pfblockerng.inc:12488`
- Wrong: the shim reports a successful store/invalidate and keeps nothing; the original query was already forwarded, so Unbound caches the unfiltered answer; `no_cache_store` never reaches Unbound; the module cannot observe a failed store.
- Scenario: SafeSearch CNAME, a CNAME-chain block, or a bypassed client; then something queries Unbound on `5354` or dumps its cache.
- Consequence: non-proxy consumers see the real address; every proxy query repeats the original lookup plus chase (extra round trip).
- Sources: internal-interactions:3, state-consistency:3, cleanup:13
- Cleanup: no

### B-80. Module `log_info`/`log_warn`/`log_err` no longer reach Unbound's log
- Where: `unbound_shim.py:78-92`; `pfblockerng.inc:4061`
- Wrong: shim prints to `sys.__stderr__`, which goes to `dns_proxy.log`.
- Scenario: operator or check tails Unbound's log for `[pfBlockerNG]`.
- Consequence: script-loaded, SafeSearch store failure, declined reload and exit lines are absent from Unbound's log.
- Sources: internal-interactions:7
- Cleanup: no

## Claims vs code (spec, docs, PR text)

### B-81. Issue #3515 (as amended) describes a different feature than this head
- Where: issue text; `pfblockerng_dnsbl.php:2872`; `pfblockerng.inc:12323`, `:12532`, `:4061`
- Wrong: issue describes a pfB-DNS tab independent of DNSBL, `unbound/port` 5353, `lo0` only, DNSBL-off forward-only mode; head has a DNSBL checkbox, leaves `unbound/port`, clause on 5354/5353, never passes `--no-module`.
- Scenario: read the issue against the tree.
- Consequence: an operator or later change following the issue looks for things that do not exist. PR body matches the head; issue #3513 repeats the mismatch for a Go layer.
- Sources: claims-vs-code:1
- Cleanup: no

### B-82. Architecture notes understate when the Resolver move is refused
- Where: `docs/misc/architecture-notes.md:390-394`; `pfblockerng.inc:12433-12453`; `pfblockerng_dnsbl.php:2882-2886`
- Wrong: notes omit refusal for Listen Port 5354, loopback `interface:` on 5354, and any admin `port:` line.
- Scenario: DNS Proxy on with Listen Port 5354 or `port: 53` in custom options.
- Consequence: move refused, DNSBL blocks nothing, notes do not explain it.
- Sources: claims-vs-code:2
- Cleanup: no

### B-83. "Firewall lookups go through DNSBL" holds only while Listen Port is 53
- Where: PR body; `pfblockerng_dnsbl.php:2889`; `tests/smoke/test_smoke_dns_proxy.py:3-4`; `pfblockerng.inc:12320-12322`
- Wrong: resolv.conf lists loopback only when the port is 53; text states it unconditionally.
- Scenario: Listen Port other than 53/5353/5354.
- Consequence: firewall's own lookups are unfiltered while help text says otherwise; smoke only covers 53.
- Sources: claims-vs-code:3
- Cleanup: no

### B-84. "With the setting off, behaviour is unchanged" omits the abandoned-restore path
- Where: PR opening; `pfblockerng.inc:12410-12416`, `:12376-12380`, `:4049-4055`, `:12534`
- Wrong: if the proxy survives the 7 s stop, the restore keeps the snapshot, raises a notice, restarts the proxy; Unbound stays moved and `pfb_unbound.py` stays out of Unbound.
- Scenario: toggle off or DNSBL disable while the proxy ignores TERM/KILL.
- Consequence: with the setting off, clients still go through the proxy and Resolver stays on loopback.
- Sources: claims-vs-code:4
- Cleanup: no

### B-85. "Everything else goes to Unbound" omits packets the proxy answers or drops itself
- Where: PR opening; `pfblockerng_dnsbl.php:2880`; `pfb_dns_proxy.py:327-344`
- Wrong: responses are dropped; multi-question, > 8 extra RRs, or unparseable queries get local FORMERR; module errors and missing replies get local SERVFAIL.
- Scenario: client sends a response packet, multi-question query, or truncated question.
- Consequence: Unbound never sees it; client gets silence or proxy FORMERR/SERVFAIL.
- Sources: claims-vs-code:11
- Cleanup: no

### B-86. PR verification evidence is not evidence for this head
- Where: PR "Evidence" section
- Wrong: gate line names `7d2b3b7fa`, RUN_IDs have no artifact in the tree, redirect probe "not committed".
- Scenario: try to reproduce from this checkout.
- Consequence: the sentences do not show this head passed.
- Sources: claims-vs-code:12
- Cleanup: no

## Cleanup (unused, duplicated, over-built)

### B-87. `--no-module` and the forward-only branch have no production caller
- Where: `pfb_dns_proxy.py:347`, `:687`, `:736`; `pfblockerng.inc:4061`
- Wrong: the rc line never passes `--no-module`; only tests drive it (`test_no_module.py` ~310 lines, `test_privilege_drop.py` cases, integration "DNSBL off" section).
- Scenario: package apply with the proxy on.
- Consequence: removable flag, branch and tests unless issue #3515's mode is wired.
- Sources: cleanup:1
- Cleanup: yes

### B-88. `serve(stop=, on_ready=)` exist only for tests
- Where: `pfb_dns_proxy.py:707`, `:752`, `:767`
- Wrong: `main` calls `serve(parse_args(argv))`; every `stop=`/`on_ready=` is in tests.
- Scenario: n/a.
- Consequence: ~15 removable lines.
- Sources: cleanup:2
- Cleanup: yes

### B-89. `Frontend(max_udp_inflight=, max_tcp_clients=)` are a test seam
- Where: `pfb_dns_proxy.py:303`, `:741`
- Wrong: `serve` always uses the constants; only tests pass other values.
- Scenario: n/a.
- Consequence: removable parameters; tests could patch constants.
- Sources: cleanup:3
- Cleanup: yes

### B-90. `--timeout` and the IPv6 bracket strip are CLI forms the service never sends
- Where: `pfb_dns_proxy.py:678`, `:183`; `pfblockerng.inc:4032`
- Wrong: rc never passes `--timeout`; upstream is always `127.0.0.1:<port>`.
- Scenario: n/a.
- Consequence: removable argument and bracket handling.
- Sources: cleanup:4
- Cleanup: yes

### B-91. Shim carries Unbound names and fields the module never reads
- Where: `unbound_shim.py:44`, `:45-50`, `:66`, `:154`, `:158`, `:168`, `:175`, `:188`, `:259-268`, `:319-322`; `dnswire.py:17`, `:119`
- Wrong: `PKT_TC/CD/AD`, `PKT_AA` mapping, unused `sec_status_*`, `DNSMessage.default_ttl/.question`, `query_info.qname/.qclass_str`, several `reply_info`/`RRSetData`/`module_env` fields, `dnswire.TC`, `Message.opcode` are read only by tests.
- Scenario: n/a.
- Consequence: a few dozen removable lines plus tests that only lock them.
- Sources: cleanup:5
- Cleanup: yes

### B-92. `TYPE_SRV` unused; obsolete RFC 1035 name layouts
- Where: `dnswire.py:31`, `:61`
- Wrong: `TYPE_SRV` never referenced; MD, MF, MB, MG, MR, MINFO layouts have no user.
- Scenario: n/a.
- Consequence: one constant and six lines removable.
- Sources: cleanup:6
- Cleanup: yes

### B-93. RR type numbers written twice (three times with `_TYPE_NAMES`)
- Where: `dnswire.py:23`, `:35`; `unbound_shim.py:29`
- Wrong: shim repeats literals instead of aliasing `dnswire`.
- Scenario: n/a.
- Consequence: ~a dozen lines become aliases.
- Sources: cleanup:7
- Cleanup: yes

### B-94. `_unmapped` and the cross-family rewrite are not reached by the sockets the service binds
- Where: `pfb_dns_proxy.py:163`, `:213`, `:530`, `:578`; `pfblockerng.inc:4004`
- Wrong: scoped/link-local listens are filtered, V6ONLY is set, scope is dropped by `[:2]`.
- Scenario: n/a.
- Consequence: ~15 lines and parametrize rows removable.
- Sources: cleanup:8
- Cleanup: yes

### B-95. Test helpers duplicated across files
- Where: `test_listen_errors.py:51`, `test_upstream_observer.py:377`, `test_frontend_e2e.py:49`, `:54`, `test_safesearch.py:100`, `:105`, `test_integration_unbound.py:149`, `:246`, `test_no_module.py:53`, `:58`, `:62`, `test_connection_limits.py:83`, `test_dnswire.py:15`, `test_hostile.py:41`, `:138`, `dot_helpers.py:23`, plus the serve-ready loop in six files
- Wrong: `quiet_boot`, `_answers`, `_resolve`, `_framed`, `_hdr`, `_Collector`, `free_port`, and the ready-wait loop exist in several copies.
- Scenario: n/a.
- Consequence: ~100-150 lines removable into shared helpers.
- Sources: cleanup:9
- Cleanup: yes

### B-96. Tests of a test helper
- Where: `test_connection_limits.py:415`
- Wrong: `_a_real_traceback` and two `test_the_traceback_predicate_*` test `_tracebacks_logged`, not the proxy.
- Scenario: n/a.
- Consequence: ~35 lines removable.
- Sources: cleanup:10
- Cleanup: yes

### B-97. Observer's `TYPE_CHECKING` import is unused by any gate
- Where: `pfb_upstream_observer.py:28`
- Wrong: `mypy tests/` with `follow_imports = silent` does not check this file and its functions are untyped. (Opposite remedy to B-104.)
- Scenario: n/a.
- Consequence: ~12 removable lines.
- Sources: cleanup:11
- Cleanup: yes

## Project rules

### B-98. Two new root-only skips are missing from the skip allowlist
- Where: `test_privilege_drop.py:254`; `tests/skip-allowlist.txt:80`
- Wrong: `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody|root]` is `@NEEDS_ROOT` but not listed.
- Scenario: CI pytest as non-root.
- Consequence: `scripts/check_skip_allowlist.py` fails the job on two unlisted skips.
- Sources: project-rules:1
- Cleanup: no

### B-99. Wall-clock `SLOW = 0.05` assertions in `test_hostile.py`
- Where: `test_hostile.py:38`, `:89`, `:106`, `:113`
- Wrong: two tests assert `perf_counter` delta < 50 ms; testing policy forbids duration assertions.
- Scenario: loaded CI worker under `-n auto` deschedules the process.
- Consequence: false failure while the packet was correctly rejected.
- Sources: project-rules:2, test-soundness:4
- Cleanup: no

### B-100. Fixed sleeps used as coordination in `test_hostile.py`
- Where: `test_hostile.py:165-167`, `:292`
- Wrong: in-flight test polls with `sleep(0.01)` and no deadline, then `sleep(0.3)` (equal to `timeout=0.3`) to assert no late replies; stale-upstream test sleeps 0.1 s "to let the close arrive".
- Scenario: slow loop or close slower than the sleep; or a fifth reply arriving after the 0.3 s window.
- Consequence: false red, a hang reported only as hang_guard's generic timeout, or a regression hidden by the sleep (false green).
- Sources: project-rules:3, test-soundness:5, test-soundness:7
- Cleanup: no

### B-101. Watchdog failures are not reported as `STUCK/ENVIRONMENT` and do not reap owned work
- Where: `hang_guard.py:19`; `frontend_helpers.py:331`; `test_privilege_drop.py:215`; `test_hostile.py:243`
- Wrong: alarm raises `TimeoutError("test exceeded … hung?")`; `Timer(child.kill)` paths fail "the proxy never listened"; neither reaps containers/children; the alarm is pinned by a real `PFB_TEST_TIMEOUT=1` run.
- Scenario: a test blocks in a child or container.
- Consequence: failure class not distinct; children or containers can outlive the alarm.
- Sources: project-rules:4
- Cleanup: no

### B-102. TCP stop-reading test passes on any close
- Where: `test_hostile.py:237`
- Wrong: `test_a_tcp_client_that_stops_reading_loses_its_connection` discards `rest`; pass = `wait_for` returned; a never-closing server fails only via WATCHDOG.
- Scenario: server closes for another reason or writes more and closes.
- Consequence: stays green; relies on elapsed time.
- Sources: project-rules:5
- Cleanup: no

### B-103. Observer lacks `from __future__ import annotations`
- Where: `pfb_upstream_observer.py:24`
- Wrong: every other new module has it; lang-python requires it.
- Scenario: annotations added later.
- Consequence: evaluated at runtime inside Unbound's loader.
- Sources: project-rules:6
- Cleanup: no

### B-104. Observer entry points have no type hints
- Where: `pfb_upstream_observer.py:47`, `:60`, `:66`, `:70`, `:80`
- Wrong: unlike `pfb_unbound.py`'s typed entry points.
- Scenario: signature drift.
- Consequence: invisible to mypy.
- Sources: project-rules:7
- Cleanup: no

### B-105. Observer lifecycle branches are untested (deinit, init failure, inform_super, second warning)
- Where: `pfb_upstream_observer.py:47-67`, `:51-57`, `:60-63`, `:66-67`
- Wrong: no test calls `deinit` (either `_sock` state), `inform_super`, `init_standard`'s `OSError` branch or a False registration, or a second bad response; the fixture's register always returns True.
- Scenario: `deinit` leaves the socket open; init returns False on failure; `inform_super` returns False.
- Consequence: socket leak on reload, Unbound refusing to start, or parent queries failing would all stay green.
- Sources: project-rules:8, test-honesty:9, test-honesty:11, test-honesty:12
- Cleanup: no

### B-106. Values re-derived instead of normalized once
- Where: `pfsense_dot.py:86`; `pfb_dns_proxy.py:181`, `:183`; `dnswire.py:372`, `:376`, `:378`, `:380`
- Wrong: `int(port)`, `int(ttl)`, `rtype.upper()` computed repeatedly (coding.md normalize-once).
- Scenario: a later edit changes one call.
- Consequence: validated and stored values diverge.
- Sources: project-rules:9
- Cleanup: yes

### B-107. `except BaseException` in product and helper code
- Where: `pfb_dns_proxy.py:123`, `:220`, `:453`, `:737`; `unbound_shim.py:457`; `frontend_helpers.py:51`
- Wrong: broader than lang-python's "`except Exception` minimum" (cleanup then re-raise).
- Scenario: `KeyboardInterrupt`/`SystemExit` during bind/boot/serve.
- Consequence: rule mismatch; cleanup runs.
- Sources: project-rules:10
- Cleanup: no

### B-108. `re.search` in per-line stderr loops
- Where: `frontend_helpers.py:339`; `test_privilege_drop.py:223`
- Wrong: ADR-28 item 4 prefers str methods in per-line paths.
- Scenario: listen line format changes.
- Consequence: harness depends on regex rather than the prescribed form.
- Sources: project-rules:12
- Cleanup: no

### B-109. Complex tests not structured BDD-style
- Where: `test_privilege_drop.py:48`; `test_upstream_observer.py:309`; `test_hostile.py:279`
- Wrong: testing.md asks complex behaviour in Given–When–Then.
- Scenario: n/a.
- Consequence: intended transition hard to separate from harness steps.
- Sources: project-rules:13
- Cleanup: no

### B-110. No autouse fixture resets and verifies process-global shim state
- Where: `tests/dns_proxy/conftest.py`; `test_unbound_shim.py:43`
- Wrong: testing.md requires a loud per-test reset; only one file clears `callbacks`.
- Scenario: a test installs the shim and does not uninstall, or `uninstall` returns early with `callbacks` non-empty.
- Consequence: later tests in the same xdist worker see stale callbacks.
- Sources: project-rules:14
- Cleanup: no

### B-111. `_chase_cname` docstring is eight lines of mid-file rationale
- Where: `pfb_dns_proxy.py:384`
- Wrong: coding.md limits comments to ≤3 lines with rationale in an ADR.
- Scenario: n/a.
- Consequence: copied contract can drift from `pfb_unbound.py`.
- Sources: project-rules:15
- Cleanup: no

### B-112. PHP evaluates `(int) $port` repeatedly (outside Python scope)
- Where: `pfblockerng.inc:4043`
- Wrong: normalize-once.
- Scenario: later edit.
- Consequence: comparison and ternary can diverge.
- Sources: project-rules:16
- Cleanup: yes

### B-113. A 0.3 s timer coordinates the concurrent-clients integration test
- Where: `test_integration_unbound.py:218`; `frontend_helpers.py:156`
- Wrong: `slow_authoritative` relies on a 0.3 s delay for overlap (fixed sleep as coordination).
- Scenario: second query not on the wire within 0.3 s.
- Consequence: the Group Policy bypass-vs-filter test flakes or passes without the concurrency it names.
- Sources: project-rules:17
- Cleanup: no

## Test honesty (unpinned behaviour)

### B-114. Default `--timeout` 5 s is not asserted
- Where: `pfb_dns_proxy.py:678`, `:302`, `:741`
- Wrong: `test_cli_defaults_match_the_documented_contract` skips it; every test passes its own timeout; rc does not pass it.
- Scenario: default changed to 0.2 or 30.
- Consequence: production SERVFAILs or slot holding change, suite stays green.
- Sources: test-honesty:1
- Cleanup: no

### B-115. `MAX_UDP_INFLIGHT = 512` is not asserted
- Where: `pfb_dns_proxy.py:89`
- Wrong: tests pass their own caps.
- Scenario: constant becomes 2.
- Consequence: third overlapping UDP query dropped in production; suite green.
- Sources: test-honesty:2
- Cleanup: no

### B-116. `MAX_TCP_CLIENTS = 128` is not asserted
- Where: `pfb_dns_proxy.py:90`
- Wrong: tests pass 0, 1 or 2.
- Scenario: constant becomes 2.
- Consequence: third TCP/DoT client closed at accept; suite green.
- Sources: test-honesty:3
- Cleanup: no

### B-117. Report caps are tested against the live constants
- Where: `pfb_dns_proxy.py:95-97`, `:275-286`; `test_upstream_observer.py:247`, `:263-264`, `:279-286`
- Wrong: at-cap/over-cap fixtures resize with the constants; qname reject uses literal 1025 only.
- Scenario: caps lowered (options 1, hex 32, qname 64).
- Consequence: real upstream blocks dropped; tests green.
- Sources: test-honesty:4
- Cleanup: no

### B-118. `make_opt` default UDP size 1232 is not pinned
- Where: `dnswire.py:123`; `pfb_dns_proxy.py:247`
- Wrong: tests pass 1232 explicitly or check only OPT presence/DO; `build_query` shares the default.
- Scenario: default changes to 512 or 4096.
- Consequence: block answers and chase queries advertise it; DO tests still pass.
- Sources: test-honesty:5
- Cleanup: no

### B-119. Synthesized-reply AA/AD/CD bits are not pinned
- Where: `pfb_dns_proxy.py:252`, `:258`; `test_frontend_e2e.py:68-73`; `test_safesearch.py:124-128`
- Wrong: masks cover `QR|RD|RA` only; no query sets CD.
- Scenario: CD dropped from the copy, or AA/AD ORed in.
- Consequence: sinkhole marked validated or authoritative; tests green.
- Sources: test-honesty:6
- Cleanup: no

### B-120. Pointer hop cap is pinned only between 100 and 199
- Where: `dnswire.py:77`
- Wrong: tests accept 100, reject 200.
- Scenario: cap becomes 199.
- Consequence: more CPU per hostile name; tests green.
- Sources: test-honesty:7
- Cleanup: no

### B-121. Parse-error FORMERR length not pinned
- Where: `pfb_dns_proxy.py:343-344`; `test_query_with_a_broken_question_gets_formerr`
- Wrong: asserts rcode only; other FORMERR paths pin 12 bytes.
- Scenario: branch echoes question or tail.
- Consequence: amplification on malformed input; test green.
- Sources: test-honesty:8
- Cleanup: no

### B-122. Observer non-blocking socket not pinned
- Where: `pfb_upstream_observer.py:51`, `:93-94`
- Wrong: tests send one datagram to an empty socket or none.
- Scenario: socket left blocking.
- Consequence: `sendto` stalls Unbound when the buffer is full; suite green.
- Sources: test-honesty:10
- Cleanup: no

### B-123. Shim "no-op" tests assert nothing
- Where: `unbound_shim.py:346-350`, `:358-363`; `test_unbound_shim.py:151-152`, `:180-181`
- Wrong: tests call the fire functions and check nothing.
- Scenario: delete `if callback is None: return`.
- Consequence: `TypeError` logged on every unregistered fire; tests green.
- Sources: test-honesty:13
- Cleanup: no

### B-124. `_task_done` log line not pinned
- Where: `pfb_dns_proxy.py:465-468`
- Wrong: nothing asserts `query task failed`.
- Scenario: logging removed.
- Consequence: unexpected query-task exceptions invisible; suite green.
- Sources: test-honesty:14
- Cleanup: no

### B-125. TCP listen backlog (100) not pinned, and below the 128 cap
- Where: `pfb_dns_proxy.py:213`
- Wrong: no test reads the backlog; backlog < cap (noted outside-lens too).
- Scenario: backlog becomes 5, or a fast burst.
- Consequence: kernel refuses connections the cap would allow, with no log; tests green.
- Sources: test-honesty:15
- Cleanup: no

### B-126. `parse_hostport` port-0 rejection not pinned
- Where: `pfb_dns_proxy.py:181`
- Wrong: test rejects only `5353`, `host:port`, `:99999`.
- Scenario: lower bound loosened.
- Consequence: `--upstream 127.0.0.1:0` accepted; test green.
- Sources: test-honesty:16
- Cleanup: no

### B-127. Chase query id not pinned
- Where: `pfb_dns_proxy.py:399`
- Wrong: `secrets.randbits(16)` unpinned; reviewer names no visible effect.
- Scenario: n/a.
- Consequence: none named.
- Sources: test-honesty:gap1
- Cleanup: no

### B-128. Second `install()` raising and `uninstall()` cwd not pinned
- Where: `unbound_shim.py` `install`/`uninstall`
- Wrong: unpinned (see B-32/B-33 for the code behaviour).
- Scenario: n/a in `serve()` (boots once).
- Consequence: none named.
- Sources: test-honesty:gap2
- Cleanup: no

### B-129. `ensure_stderr_sink` log format not pinned
- Where: `pfb_dns_proxy.py:107`
- Wrong: test pins the stream and the no-handler case only.
- Scenario: n/a.
- Consequence: none named.
- Sources: test-honesty:gap3
- Cleanup: no

### B-130. Name layouts for NS, PTR, MD, MF, MB, MG, MR, MINFO; unmatched RRSIG; non-UTF-8 `qname_list` not pinned
- Where: `dnswire.py:61-72`
- Wrong: only CNAME, MX, SOA expansion pinned.
- Scenario: n/a.
- Consequence: none named.
- Sources: test-honesty:gap4
- Cleanup: no

### B-131. `ExtState` index ≥ `_MODULE_COUNT` not pinned
- Where: `unbound_shim.py` `ExtState`
- Wrong: unpinned; proxy always uses module id 0.
- Scenario: n/a.
- Consequence: none named.
- Sources: test-honesty:gap5
- Cleanup: no

## Test soundness

### B-132. Probe-bind-then-close ports race under `-n auto`
- Where: `dot_helpers.py:23`; `test_integration_unbound.py:149`; `frontend_helpers.py:192`; `test_listen_errors.py:38`
- Wrong: ports are released before use; `busy_port` holds only `127.0.0.2:P`.
- Scenario: another xdist worker grabs the port in between.
- Consequence: false `EADDRINUSE`, Unbound container exit, or stand-in never entered.
- Sources: test-soundness:1
- Cleanup: no

### B-133. Concurrent workers build/replace the same Docker image tag
- Where: `test_integration_unbound.py:177`; `test_unbound_clause_shape.py:85`
- Wrong: each module fixture inspects then `docker build -t pfb-dns-frontend-unbound:trixie-py` on a miss.
- Scenario: two workers build together, or one replaces the tag another runs.
- Consequence: module fixture errors; all dependent tests fail.
- Sources: test-soundness:2
- Cleanup: no

### B-134. `running_proxy` keeps its kill timer armed through the body and stops draining stderr
- Where: `frontend_helpers.py:331`; copies in `test_privilege_drop.py:214`, `test_dot.py:318`
- Wrong: 10 s `Timer(child.kill)` cancelled only at `with` exit; stderr read stops after "listening".
- Scenario: busy box, or child fills the stderr pipe and blocks.
- Consequence: a serving proxy is killed; false failure.
- Sources: test-soundness:3
- Cleanup: no

### B-135. Kill timer and `wait` share one budget, so a clean exit can be reported as a failed stop
- Where: `test_privilege_drop.py:215`; `frontend_helpers.py:331`
- Wrong: `Timer(WATCHDOG, child.kill)` and `child.wait(timeout=WATCHDOG)`; `cancel` cannot stop a started callback.
- Scenario: child exits at about `WATCHDOG` seconds.
- Consequence: `wait` sees the signal instead of 0.
- Sources: concurrency:10
- Cleanup: no

### B-136. `ensure_stderr_sink` test leaks the root logger level
- Where: `test_frontend_e2e.py:367`
- Wrong: `basicConfig` sets root level WARNING; only `handlers` is restored.
- Scenario: later test in the same worker logs below WARNING.
- Consequence: order-dependent pass/fail.
- Sources: test-soundness:6
- Cleanup: no

### B-137. `FakeAuthoritative` delayed-reply timers are not cancelled per test
- Where: `frontend_helpers.py:156`; `test_integration_unbound.py:222`
- Wrong: `slow_authoritative` resets `delay` but leaves non-daemon timers pending.
- Scenario: the concurrent test fails or is interrupted with a timer pending.
- Consequence: a stale reply is taken as the next test's answer.
- Sources: test-soundness:8
- Cleanup: no

### B-138. Shared module-scoped `LogTail` lets late lines cross test windows
- Where: `test_integration_unbound.py:101`
- Wrong: `mark()` is a length; late docker lines land after the next test's mark.
- Scenario: CNAME test's chase line arrives during a "never logs `blocked.example`" test.
- Consequence: false failure, or `wait_for` matches an older line.
- Sources: test-soundness:9
- Cleanup: no

### B-139. `FakeProxyUpstream.silent` is ignored on TCP
- Where: `frontend_helpers.py:204`
- Wrong: `_tcp_client` always replies.
- Scenario: a test sets `silent=True` and speaks TCP (none today).
- Consequence: false pass.
- Sources: test-soundness:10
- Cleanup: no

### B-140. World-writable temp module dir may be left behind
- Where: `test_privilege_drop.py:244`
- Wrong: 0777 dir in system temp, `rmtree(ignore_errors=True)`.
- Scenario: removal fails.
- Consequence: world-writable leftover; assertions still pass.
- Sources: test-soundness:11
- Cleanup: no

### B-141. Real-process privilege tests assume `nobody` can read the checkout
- Where: `test_privilege_drop.py:212`
- Wrong: interpreter probe checks stdlib import only.
- Scenario: checkout under 0700 parents.
- Consequence: false failure "can't open file".
- Sources: test-soundness:12
- Cleanup: no

### B-142. hang_guard alarm stays armed through fixture teardown
- Where: `hang_guard.py:25`
- Wrong: outer autouse alarm covers function-scoped teardown.
- Scenario: slow `booted` shutdown or Docker log wait after the body passed.
- Consequence: a pass becomes a "hung" error.
- Sources: test-soundness:13
- Cleanup: no

### B-143. `LogTail.close` joins its pump thread with no timeout
- Where: `test_integration_unbound.py:134`
- Wrong: `kill` then unbounded `join`.
- Scenario: the pipe does not EOF after `kill`.
- Consequence: test waits for the 60 s alarm or forever without it.
- Sources: concurrency:9
- Cleanup: no

## Counts

Raw candidates read per lens:

| Lens | Raw candidates |
|---|---|
| claims-vs-code | 12 |
| cleanup | 13 |
| concurrency | 10 |
| external-contracts | 10 |
| failure-paths | 25 |
| internal-interactions | 7 |
| local-logic | 16 |
| project-rules | 17 |
| resources | 8 |
| security | 12 |
| sibling-parity | 10 |
| state-consistency | 14 |
| test-honesty | 21 (16 numbered + 5 "gaps with no defect named") |
| test-soundness | 13 |
| **Total** | **188** |

Distinct entries: 143 (B-1 to B-143), of which 14 are `Cleanup: yes`.
