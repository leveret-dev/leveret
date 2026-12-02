# Failure-paths lens: PR pfBlockerNG#3517, Python part

Nothing was run; every candidate comes from reading the code. Paths are relative to the checkout: `P/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `T/` = `tests/dns_proxy/`, `inc` = `src/usr/local/pkg/pfblockerng/pfblockerng.inc`.

## 1. Candidates

| # | Impact | Reach | Sure | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | High | supported | likely | `P/pfb_dns_proxy.py:230-239`, `:729-733` | A skipped bind is permanent and looks healthy |
| C2 | High | supported | likely | `P/pfb_dns_proxy.py:736`, `:765-771`; `inc:4061` | Any startup failure becomes an endless 5 s relaunch loop |
| C3 | High | supported | suspicion | `P/unbound_shim.py:449-456`; `inc:10003`, `inc:4049-4056` | Proxy may be started with no `pfb_unbound.py` to boot |
| C4 | Medium | latent | sure | `P/pfsense_dot.py:102-108`; `P/pfb_dns_proxy.py:696-704` | A DoT setup failure that is not `DotConfigError` takes plain DNS down too |
| C5 | Medium | default | sure | `P/pfb_dns_proxy.py:350`, `:362`, `:378` | One log line (or a traceback) per failed query, into an unrotated log |
| C6 | Medium | default | likely | `P/pfb_dns_proxy.py:608-610`, `:626`, `:655-658` | Unbound restart turns into instant SERVFAIL for every client |
| C7 | Medium | supported / hostile | likely | `P/pfb_dns_proxy.py:613-629`, `:349-351` | Unbound's silent drop becomes a SERVFAIL reply, a held slot and a log line |
| C8 | Medium | supported | sure | `P/pfb_dns_proxy.py:696-704`, `:732-733` | DoT silently off while the Resolver's own DoT is disabled |
| C9 | Low | default | sure | `P/pfb_dns_proxy.py:553-554`, `:587-588` | "One log line per burst" only re-arms at zero clients |
| C10 | Low | default | sure | `P/pfb_dns_proxy.py:643-659` | Upstream TCP timeout on a reused connection is retried, contrary to the comment |
| C11 | Low | latent | sure | `P/pfb_dns_proxy.py:220-226` | Resolver errors are reported with the wrong reason; non-`OSError` bind errors crash |
| C12 | Low | supported | suspicion | `P/pfb_dns_proxy.py:487-503`, `:759-762`; `inc:4087-4091` | Shutdown can outlast the 5 s TERM-to-KILL budget |
| C13 | Low | latent | sure | `P/pfb_dns_proxy.py:494-499`, `:759-762` | A failing socket unlink in `stop()` skips module shutdown |
| C14 | Low | supported | sure | `P/pfb_upstream_observer.py:92-93` | Observer swallows every `OSError` forever, with no log |
| C15 | Low | default | likely | `P/pfb_dns_proxy.py:361-363` | Module's MODDONE pass is skipped when Unbound is silent |
| C16 | Low | latent | sure | `P/pfb_dns_proxy.py:754-757` | TERM before the signal handlers are installed kills without cleanup |
| C17 | Nit | latent | sure | `P/unbound_shim.py:443-449`; `P/pfb_dns_proxy.py:119` | Failed `chdir` leaves the shim installed |
| C18 | Low | n/a (tests) | sure | `T/` | Failure paths above have no test |

**C1. Skipped bind is permanent.**
- Scenario: at start one `--listen` address fails to bind while another succeeds. Examples: the address is not assigned yet at boot, IPv6 is still tentative, or the port is still held by Unbound mid-move.
- Outcome: one warning line, then that address is never retried. The process is alive, so `pfb_dns_proxy_running()` (`inc:12226`, pidfile only) reports healthy and `pfb_dns_proxy_ensure_running()` (`inc:4131-4144`) only restarts when the rc script text changes. DNS on that interface stays down until someone restarts the service.
- Reasoning: binding nothing exits and is retried every 5 s, so partial failure is worse than total failure.
- Would settle it: check whether the enable and boot ordering in PHP can start the proxy before an address is bindable.

**C2. Startup failure becomes an endless relaunch loop.**
- Scenario: the rc script runs `daemon -r -R 5` (`inc:4061`), so every exit is relaunched. `main()` catches only `DropError` and `ListenError`; a missing `--module-dir`, a missing `pfb_unbound.py`, `init_standard()` returning false, or an import error leave as a traceback.
- Outcome: the Resolver is already moved to loopback, so LAN DNS is down. The traceback repeats every 5 s into `dns_proxy.log`, which the PR says is not rotated. Service status flaps with the child pid.
- Reasoning: nobody is told except the log, and the output is unbounded. The module docstring itself calls this loop harmful for the DoT case (lines 44-46).

**C3. Proxy started with no module file.**
- Scenario: the rc script starts on the snapshot alone ("not the toggle or DNSBL", `inc:4049-4051`) and never passes `--no-module`. `pfb_unbound_dnsbl()` with a mode other than enabled runs `dnsbl_cache teardown` (`inc:10003`), which deletes `/var/unbound/pfb_unbound.py`.
- Outcome: in the abandoned-restore state the next start hits C2.
- Would settle it: trace whether a running or restarted proxy can coexist with a teardown (abandoned restore, then reboot or service restart).

**C4. DoT setup failure outside `DotConfigError`.**
- Scenario: `tempfile.TemporaryDirectory()`, `os.open()` and `handle.write()` in `server_context()` sit outside the `try` that converts `OSError`. A full or read-only temp directory raises plain `OSError`.
- Outcome: `_dot_setup()` does not catch it, so the process exits with a traceback and enters the C2 loop. The PR promises "A DoT configuration error keeps the plain listeners up".

**C5. Per-query log output under persistent failure.**
- Scenario: Unbound is down, restarting or slow. Each query writes "no reply from Unbound for NAME TYPE". A module exception or an unparseable Unbound reply writes a full traceback per query.
- Outcome: unbounded growth of an unrotated file on `/var/log`, which is often a RAM disk. The overload paths are rate-limited to one line; these are not.
- The warning text also hides the cause: connection refused, timeout and "out of descriptors" (`:621-622`) all read "no reply".

**C6. Unbound restart becomes instant SERVFAIL.**
- Scenario: Unbound restarts on every apply. A connected UDP socket gets `ECONNREFUSED`, which `error_received` turns into an immediate `None`; TCP `open_connection` is refused the same way.
- Outcome: every client query in the window gets an immediate SERVFAIL. Without the proxy the client saw silence and its stub retry succeeded once Unbound was back.
- Would settle it: confirm on FreeBSD that the ICMP error reaches the connected socket.

**C7. Unbound's silent drop is not preserved.**
- Scenario: Unbound drops a query without answering (ACL `deny`, rate limit).
- Outcome: the proxy waits 5 s holding one of 512 UDP slots, then sends SERVFAIL to the source and logs a line. About 100 denied packets per second fill the in-flight cap and starve legitimate UDP clients. A denied or spoofed source now gets a reply, and can grow the log.

**C8. DoT silently off.**
- Scenario: the certificate is unusable, or the DoT port binds nowhere.
- Outcome: one log line, plain DNS serves. The PR turns the Resolver's own DoT off in proxy mode, so DoT clients get nothing at all, and no notice, status or exit code says so. The same holds for the observer socket failure at `:746-749`.
- This fallback is deliberate; the candidate is that only the log learns of it.

**C9. Overload logging re-arms only at zero.**
- `tcp_overloaded` resets only when `_clients` is empty; `udp_overloaded` only when in-flight reaches 0.
- Scenario: a resolver that always has at least one connection or query open logs the first overload and no later one.
- `T/test_connection_limits.py:221` only tests the drain-to-zero case.

**C10. Reused-connection retry is wider than stated.**
- The comment says only "a connection Unbound closed while idle gets one fresh try". The code retries on any error when `reused` is true, including a read timeout.
- Outcome: a slow Unbound costs 2 × timeout (10 s), and the query is sent twice.

**C11. Bind error reporting.**
- `socket.gaierror` is an `OSError` whose `errno` is an EAI code. `os.strerror()` of it gives an unrelated message; on FreeBSD `EAI_NONAME` is 8, "Exec format error".
- `UnicodeError` (bad host text) and `OverflowError` (`--port 70000`, never range-checked) are not `OSError`. They escape `bind_all()`, which catches only `ListenError`, and crash into C2.
- An empty `--listen ''` binds the IPv4 wildcard with no error.

**C12. Shutdown budget.**
- `deinit()` (`pfb_unbound.py:3948-4028`) does five joins of up to 5 s each, after `frontend.stop()`. The rc stop sends KILL at 5 s.
- Outcome if a worker is busy (for example a reload swap): queued DB writes and log records are lost, and the observer socket file stays.
- Would settle it: time a stop during a reload.

**C13. `stop()` unlink.**
- Only `FileNotFoundError` is suppressed around `os.unlink(path)`. Any other `OSError` leaves `stop()` before tasks are cancelled, and `shutdown(module)` in the same `finally` never runs, so `deinit` is skipped.

**C14. Observer swallows `OSError`.**
- `except OSError: pass` covers the transient cases the comment names, and also the permanent ones: `EACCES` (socket owned by another user, for example a proxy run without `--user`) and `ENOENT`.
- Outcome: upstream-block logging is dead and neither side logs anything.

**C15. MODDONE skipped on silence.**
- Inside Unbound an iterator failure still reaches MODDONE with `return_rcode` SERVFAIL. Here silence sets `MODULE_ERROR` directly.
- Outcome: the module's MODDONE work (`get_details_reply`, the SafeSearch CNAME redirect with its baked-address fallback) does not run. A SafeSearch name gets SERVFAIL where the module would have answered the baked address.

**C16. TERM before handlers.**
- Signal handlers are added after the listeners and observer are served. A TERM during module boot, which can take seconds, kills the process with no `deinit`.

**C17. Shim left installed.**
- `os.chdir()` is outside the `try` in `install()`, and `install()` is outside the `try` in `boot()`. On failure the builtins, `sys.path` entry and `_saved` remain, so a second `install()` raises "shim already installed". This matters only for an embedding process or tests.

**C18. Untested failure paths.**
- No test for: a boot failure's exit behaviour (C2), a temp-file failure in DoT (C4), a resolver error message (C11), a timeout on a reused upstream connection (C10; `T/test_hostile.py:279` covers only "closed while idle"), an unlink failure in `stop()` (C13), or a permanent `OSError` in the observer (C14; `T/test_upstream_observer.py:123` covers only "not listening").
- The tests assert "one warning per failed query" (`T/test_no_module.py:93`, `T/test_hostile.py:179`), which pins C5 as intended behaviour.

## 2. Inventory

Obligations: 1 followed to end, 2 prior effects, 3 caller told truth, 4 real cause, 5 bounded, 6 fallback visible and exercised, 7 unexpected kinds, 8 absent or malformed data.

| Row | Operation | Verdict |
|---|---|---|
| R1 | `lookup_user` / `drop_privileges` (`:142-157`) | OK. Unknown user exits before any bind; a refused drop exits before boot with the reason. A partial drop (setgid done, setuid refused) ends in exit. Obligation 5 fails through C2 (relaunch loop). |
| R2 | `bind` / `bind_all` (`:204-239`) | Sockets are closed on failure (2 holds). Fails 3, 5, 6 by C1; fails 4, 7 by C11. |
| R3 | "No address binds" (`:730-731`) | Exits 1 with one line per address; self-heals through relaunch. Obligation 5: repeats every 5 s forever (C2). |
| R4 | `_dot_setup`, `read_settings`, `server_context` | `DotConfigError` paths hold: clear message, temp files removed by the context manager, passphrase callback exception propagates unchanged. Fails 7 by C4, 6 by C8. A missing CA or a loop silently shortens the chain (`pfsense_dot.py:50-59`), small. |
| R5 | `boot` / `shim.install` (`:114-127`, shim `:437-460`) | Import and init failures uninstall and restore stderr (2 holds), except C17. The module's threads are daemon threads, so exit is not blocked. Fails 5 by C2, C3. |
| R6 | `serve_observer` (`:433-456`) | A non-socket in the way is left alone and logged; the socket is closed on failure. A socket file remains if `chmod` fails after `bind` (nit). Obligation 6 by C8. |
| R7 | `resolve`: header checks, parse (`:334-344`) | OK. A malformed query gets a header-only FORMERR; a response packet is dropped. Nothing is treated as data. |
| R8 | `resolve`: module `operate` raises or returns an error state (`:377-381`) | SERVFAIL, same as Unbound's handling of a module error. Fails 5 by C5 (traceback per query). |
| R9 | `resolve`: forward returns `None` (`:348-351`, `:360-363`) | SERVFAIL. Fails 4, 5 by C5; C6, C7, C15 apply. |
| R10 | `resolve`: Unbound reply unparseable (`:365`) | Caught, SERVFAIL, traceback per query (C5). A REFUSED without a question uses the fallback question; holds. |
| R11 | `_chase_cname` (`:384-404`) | Nothing planted gives an error state; silence or an error rcode gives the baked address; an unparseable chase reply gives SERVFAIL through the outer `except`. A second restart request falls to SERVFAIL. Holds. The reason for a baked fallback is never logged (small). |
| R12 | `_send`, `_error`, `_answer`, `dnswire.encode` (`:406-418`) | Outside the `try`. Names come from parsed wire or `rr_from_text`-validated text, so encode should not raise. A chase answer just over 64 KiB would raise `struct.error` on the TCP length prefix: unexamined edge. |
| R13 | `fire_reply_callback`, `fire_query_response` (shim `:346-367`) | Exceptions contained and logged, one line per call (unbounded if persistent; same family as C5). |
| R14 | `relay_upstream_response`, `_upstream_report` (`:267-291`, `:420-431`) | Malformed reports are dropped and warned once. Every field is type- and size-checked. The module reads only flags and options from the report (`pfb_unbound.py:3918-3945`), so the empty record sections are not misread. Holds. |
| R15 | `_tcp_client` (`:515-554`) | Handshake failure, timeout, reset, idle and a non-reading client are all `OSError` or handled; the slot is always released in `finally`. A non-`OSError` would reach asyncio's handler and land in `py_error.log`, not `dns_proxy.log`. C9. |
| R16 | `_UdpServer._handle` (`:575-588`) | The in-flight counter is always released. Unexpected exceptions are logged per task by `_task_done`. C9. |
| R17 | `_forward_udp`, `_ReplyCatcher` (`:599-629`) | Transport always closed. Wrong-ID replies are ignored. C6, C7. |
| R18 | `_TcpUpstream` (`:632-664`) | The connection is closed on any failure, so no reply can be matched to the wrong query. C10. |
| R19 | `Frontend.stop`, `shutdown`, `serve` finally (`:487-503`, `:130-135`, `:759-762`) | `shutdown` restores stderr and the shim even if `deinit` raises. TCP handler tasks are not tracked; they are cancelled by `asyncio.run` after `deinit`, and cannot re-enter the module. C12, C13, C16. |
| R20 | `main` (`:765-771`) | Fails 5 and 7 by C2. |
| R21 | Observer `init_standard` (`pfb_upstream_observer.py:47-57`) | Always returns True, so Unbound starts; both failures are logged. Holds. |
| R22 | Observer `relay_upstream_response` (`:80-99`) | Never delays or changes an answer; unexpected errors are warned once. Fails 6 by C14. |
| R23 | Observer `operate` | A pass-through; an unknown event gives an error state, as Unbound expects. Holds. |
| R24 | `dnswire.parse`, `_read_labels`, `_expand_rdata` | Every length is checked and raises `WireError`; pointer loops are impossible. Holds. |
| R25 | `rr_from_text`, `name_to_labels`, `DNSMessage.set_return_msg` | Every failure is a `ValueError`, returned as False; the module then sets an error state (`pfb_unbound.py:7302`, `:7369`, `:7421`). Holds. |
| R26 | `storeQueryInCache` / `invalidateQueryInCache` no-ops | Always report success, which is what makes the module take the restart path the proxy emulates. Holds. |
| R27 | `proxyv2.header`, `proxy_endpoints` | A family mismatch is normalised before the header is built. Holds. |
| R28 | Tests' own failure handling (`T/hang_guard.py`, `T/conftest.py`, Docker and openssl prerequisites) | Missing Docker or openssl fails instead of skipping. The only skips are the two root-only cases, listed in `tests/skip-allowlist.txt:80-81`. Coverage gaps are C18. |
| R29 | `T/test_integration_unbound.py`, `T/test_unbound_clause_shape.py`, `T/frontend_helpers.py`, `T/dot_helpers.py` bodies | Unexamined beyond the skip and `except` scan. |

## 3. Outside my lens

- 128 held TCP or DoT connections (10 s handshake, 30 s idle) deny all TCP and DoT service: hostile-input lens.
- The observer socket has default-umask permissions between `bind` and `chmod` (`pfb_dns_proxy.py:447-448`): security lens.
- Readiness: PHP treats a live pid as "running" while the module may still be loading lists: PHP side.
- `--dot` is passed when `enablessl` is merely present in the snapshot (`inc:4040`): PHP side.
- Module `operate` runs synchronously on the event loop, so one slow call stalls all DNS: performance lens.
- A module-built UDP answer is never truncated to the client's advertised size: protocol-fidelity lens.

## 4. Not checked

- Nothing was executed; FreeBSD behaviour (ICMP refused on a connected UDP socket, EAI numbering, `daemon(8)` pidfile handling during the 5 s gap) is from reasoning.
- PHP ordering of the Unbound move against proxy start (needed for C1 and C3) was read only at the call sites listed.
- `pfb_unbound.py` was read only at `init_standard`, `deinit`, `operate`, the SafeSearch redirect and the upstream-block callback; its watcher threads and DB worker were not traced.
- Test bodies beyond the four quoted in the candidates and the scans in R28 and R29.