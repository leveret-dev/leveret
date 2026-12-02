# Focused review: lens `failure-paths`, run B

Target: pfBlockerNG/pfBlockerNG#3517, Python part, head `8ce115ea`. Nothing was run; every verdict rests on
reading. The pre-walk subagent ran and its list was used as a head start. Files were walked last to first
(tests, then `unbound_shim.py`, `proxyv2.py`, `pfsense_dot.py`, `pfb_upstream_observer.py`, `pfb_dns_proxy.py`,
`dnswire.py`).

Abbreviations: `P` = `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py`, `S` = `.../dns_proxy/unbound_shim.py`,
`D` = `.../dns_proxy/pfsense_dot.py`, `O` = `.../dns_proxy/pfb_upstream_observer.py`, `W` = `.../dns_proxy/dnswire.py`,
`INC` = `src/usr/local/pkg/pfblockerng/pfblockerng.inc`, `U` = `src/usr/local/pkg/pfblockerng/pfb_unbound.py`,
`T/` = `tests/dns_proxy/`.

Facts from the other side that several candidates rely on (read in `INC:4027-4106`):

- The proxy is launched as `daemon -r -R 5 ... -o /var/log/pfblockerng/dns_proxy.log ... --module-dir /var/unbound
  --user unbound [--dot ...]`. Any exit is followed by a relaunch after 5 s. Everything the proxy prints goes to
  `dns_proxy.log`; no other line of the checkout references that file, so nothing rotates or truncates it.
- While the proxy is configured, Unbound is moved off the client port, so a proxy that is down or not listening
  on an address means no DNS there.
- The rc script bakes in the listen addresses; `pfb_dns_proxy_ensure_running()` (`INC:4131-4144`) restarts a
  live proxy only when the rc text changed.
- rc stop sends TERM, then KILL after 5 s.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| C1 | supported | sure (by reading) | `P:696-704`, `D:97-114`, `P:724`, `P:765-771` | `_dot_setup` catches only `DotConfigError`. `server_context` raises a plain `OSError` from `tempfile.TemporaryDirectory`, `os.open`, `handle.write` or the directory cleanup; only `load_cert_chain` is wrapped. `_dot_setup` runs before `serve()`'s `try`, and `main` catches only `DropError`/`ListenError`. | `--dot` with `/tmp` full, read-only or missing (pfSense RAM disk full), or `TMPDIR` unusable. | The proxy dies with a traceback before binding anything, exit 1, the supervisor relaunches it every 5 s for ever, and LAN DNS is down. This is exactly the outcome the docstring of `_dot_setup` and the module docstring (`P:44-46`) say DoT trouble must not cause. | `T/test_listen_errors.py:180` and `T/test_dot.py:173-183` exercise only `DotConfigError`. Settle: monkeypatch `tempfile.tempdir` to an unwritable path and call `serve()` with `--dot`. |
| C2 | supported | likely | `P:230-239`, `P:729`, `INC:3978-3980`, `INC:4131-4144` | An address that cannot be bound at start is skipped with one warning and never retried. Nothing restarts the proxy later, because the rc text does not change. | Boot or interface event: the proxy starts while an address in its list is not yet usable (interface still coming up, IPv6 address tentative during DAD, CARP VIP not yet assigned): `EADDRNOTAVAIL`. | Clients of that address have no DNS until someone restarts the service by hand; Unbound no longer listens there either. The only trace is one warning line in `dns_proxy.log`; the service shows as running. | The fallback (serve the rest) hides a persistent outage, obligation 6. The PHP comment covers addresses added later, not addresses listed and skipped. Settle: check whether any pfSense hook restarts `pfb_dns_proxy` on interface/address events (I found none in `INC`). |
| C3 | default | sure (by reading) | `P:350`, `P:362`, `P:613-627`, `INC:4061` | "no reply from Unbound for ..." is written once per query, with no rate limit, into a log that nothing rotates. The comment at `P:621` says "the caller says so once"; the code that follows logs every time. | Unbound is restarting or stopped (pfSense restarts it on many configuration and interface events) while clients keep querying; each query fails at once with ICMP port unreachable (`_ReplyCatcher.error_received`), so the rate equals the query rate, retries included. | `/var/log/pfblockerng/dns_proxy.log` grows without bound during every Unbound outage; on a box with `/var` on a RAM disk this can fill it. | Compare the once-per-burst pattern used for `udp_overloaded` (`P:568-571`) and `tcp_overloaded` (`P:508-512`). `T/test_hostile.py:179` asserts "one log line" for one query only, so it does not test the claim "once". |
| C4 | supported | sure (by reading) | `P:377-379`, `S:354-355`, `S:366-367`, `P:465-468` | A persistent failure logs per query without a limit: a full traceback (`traceback.format_exc()`) for every query whose module pass or reply parse raises, and one error line for every failing inplace callback or query task. | Unbound sends replies the codec rejects, or a list/ini state makes `operate()` or an inplace callback raise for every query. | Multi-line tracebacks at query rate in the unrotated `dns_proxy.log`; every client gets SERVFAIL meanwhile. | Same unbounded-output obligation as C3; `relay_upstream_response` shows the author knows the warn-once pattern (`P:427-429`). |
| C5 | supported | sure (by reading) | `P:613-627`, `P:642-659`, `P:350`, `P:362` | Every upstream failure is collapsed into `None` and reported as "no reply from Unbound": no descriptors (`P:621-622`), connection refused, send error, timeout, TCP connect failure, EOF in the middle of a reply. | The process runs out of descriptors (512 UDP queries in flight each hold a socket, plus 128 TCP clients and their upstream connections), or Unbound is not running. | The operator reads "no reply from Unbound" and looks at Unbound, when the cause is the proxy's own descriptor limit, or cannot tell "refused at once" from "timed out". | Obligation 4. `T/test_hostile.py:179-203` pins this wording for `EMFILE`. |
| C6 | supported | likely | `P:384-404`, `U:7286-7309`, `U:7362-7363` | In the SafeSearch chase, a failed chase is treated as "the target has no address": `wire is None` gives `answers = []` with no log line, and the rcode and TC bit of a chase reply are never looked at. | Unbound is silent or down for the chase query, or answers it SERVFAIL/REFUSED, or with TC and an empty answer over UDP. | The client gets the module's baked address (or, with no baked address, a lone CNAME with NOERROR) as a normal answer. Nobody learns that resolution failed: the "no reply from Unbound" warning of the main path is not written here, and a truncated answer is not retried or marked TC. | Fallback hides the problem, obligations 6 and 8. `T/test_safesearch.py:200-218` treats an empty chase as the designed case; none covers a silent or failing Unbound. Settle: `forward` returning `None` on the second call and check the log. |
| C7 | latent | suspicion | `P:336-338` | A non-QUERY opcode is forwarded and `None` is returned as is: no SERVFAIL, no log line. The header is also not length-checked beyond 12 bytes before forwarding. | NOTIFY/UPDATE/STATUS query while Unbound is silent or down. | The client waits for its own timeout; over TCP the connection stays open with nothing written. The log shows nothing, unlike every other silent-Unbound path. | Inconsistent with `P:348-351`. Settle: `resolve()` with opcode 5 and a silent `forward`. |
| C8 | latent | likely | `P:515-531` | `proxy_endpoints(...)`, `proxyv2.header(...)` and `_TcpUpstream(...)` run before the `try`; the `finally` that closes `writer` does not cover them. | `ipaddress.ip_address` or `proxyv2.header` raises `ValueError` for a peer or local address they cannot parse. | The accepted connection is never closed (descriptor held until the peer goes away), the exception reaches asyncio's handler as "Unhandled exception in client_connected_cb". | The UDP path has the same calls inside `try/finally` (`P:577-588`), where the result is a logged task failure and no reply to the client. |
| C9 | latent | likely | `P:543-546`, `P:547-548` | `struct.pack("!H", len(reply))` raises `struct.error` for a reply over 65535 bytes; only `OSError` is caught. | The module or the chase builds an answer that the encoder makes longer than 65535 bytes (rdata names are written uncompressed, `W:299-334`). | The TCP/DoT client loses its connection without a reply, and an unhandled-exception record goes to the logging root (`py_error.log`), not to `dns_proxy.log`. | No size check exists on anything `_answer` builds; nor is a UDP answer ever truncated to the client's size. |
| C10 | supported | suspicion | `P:411-413`, `P:406-418`, `P:575-588`, `P:465-468` | `_send` runs outside `resolve()`'s `try`. Anything it raises (`_answer`/`_error` encoding errors, the `assert` at `S:351`) escapes `resolve()`. | The module returns a message the encoder rejects when serialising (for example a name that `rr_from_text` accepted in rdata but `encode` cannot write), or sets `mesh_info.reply_list` to `None`. | UDP: the client gets no reply at all rather than SERVFAIL; the log has one line `query task failed: <repr>` without a traceback or the query name. TCP: connection dropped. | Obligation 7: the failure handler ends before the reply is built. Settle: monkeypatch `dnswire.encode` to raise for one query. |
| C11 | latent | sure (by reading) | `P:470-485`, `P:741-744`, `P:759-762` | A failure in `serve_listeners` part-way leaves the sockets of the listeners not yet served open: they are not in `_servers`/`_udp`, so `stop()` does not close them, and the `except` that closes listeners (`P:737-740`) is already past. The DoT listeners are never closed when the plain `serve_listeners` call fails. | `asyncio.start_server` or `create_datagram_endpoint` raises for the second address. | Leaked bound sockets until the process exits. In the daemon the process exits anyway; in a host that calls `serve()` (the tests do) the port stays taken. | Obligation 2. |
| C12 | latent | sure (by reading) | `P:741` | `Frontend(module, parse_hostport(args.upstream), args.timeout)` sits between the two `try` blocks. | `serve()` is called with a namespace whose `upstream` did not go through `parse_args` (tests and any other caller). | The module is booted and never shut down (`deinit` not run, shim left installed, `sys.stderr` left replaced by the module's logger), and no listener is closed. Because `sys.stderr` is still the module's queue-backed logger, the traceback of this very failure goes to a daemon thread's queue and may never be written. | Obligations 2 and 7. |
| C13 | latent | likely | `P:487-503`, `P:759-762`, `P:130-135` | Cleanup steps are chained without protection: if `frontend.stop()` raises (for example `os.unlink` of the observer socket fails with anything but `FileNotFoundError`, `P:498-499`), the query tasks are not cancelled and `shutdown(module)` is skipped, so `module.deinit` never runs. If `module.deinit` raises, that exception replaces the one that ended `serve()`. | The module directory became unwritable or was replaced while the proxy ran; or `deinit` fails (`maxmindReader.close()` at `U:3963-3964` is unguarded). | The module's queued database writes and log lines are not flushed; the real cause of the stop is replaced by a secondary traceback; exit status 1 on what was a normal stop. | Obligation 7 (failure inside cleanup). |
| C14 | supported | suspicion | `P:130-135`, `U:3948-4030`, `INC:4087-4092` | `deinit` joins up to five threads with 5 s each, and the rc script kills the proxy 5 s after TERM. | Stop or restart while the module's DB or async worker has a backlog, or one watcher is slow to wake. | The proxy is killed inside `deinit`: queued SQLite writes and log lines are lost, the observer socket was already removed, and only a syslog warning "ignored TERM for 5 s" appears, which names the wrong cause. | Interaction with the out-of-scope rc script; inside Unbound the same `deinit` has no 5 s deadline. Settle: time `deinit` under load. |
| C15 | supported | likely | `S:437-449`, `P:114-127` | `install()` sets `_saved`, injects the builtins, inserts into `sys.path` and calls `os.chdir` before its `try`; a failing `chdir` leaves all of that in place, and `boot()` calls `install()` outside its own `try`. | `--module-dir` missing or not searchable by the user the process dropped to (`chdir` runs after `drop_privileges`). | In the daemon: traceback, exit 1, relaunch every 5 s (truthful, bounded). In a host process: the shim stays half installed and the next `install()` raises "shim already installed; uninstall() first", which hides the real cause. | `T/test_unbound_shim.py:346` covers only a failing import. |
| C16 | supported | sure (by reading) | `P:765-771`, `P:114-127`, `P:736` | `main` reports only `DropError` and `ListenError` as a one-line reason. A module that fails to import, `init_standard()` returning False (`RuntimeError("pfb_unbound.init_standard() failed")`), a missing module directory, or any observer/listener error after boot ends as a raw traceback. | Broken or absent `pfb_unbound.py`/ini in `/var/unbound` (for example during a package upgrade or before the first DNSBL build). | A traceback every 5 s in the unrotated `dns_proxy.log`, for ever, with DNS down. For `init_standard()` returning False the text does not say which registration failed; the module wrote that through `log_info`. | Obligations 4 and 5. Each relaunch also re-reads lists, so the loop is not cheap. |
| C17 | supported | suspicion | `P:696-704`, `D:62-70` | A DoT configuration that cannot be read at start turns DoT off for the life of the process, on the stated ground that "a supervisor restart would not fix it". Transient causes are treated the same as permanent ones. | The proxy starts while `config.xml` is unreadable or half written, or the certificate is replaced a moment later. | DoT clients are refused until the next manual or apply-driven restart; one error line; the service shows as running. | Settle: check whether pfSense replaces `config.xml` atomically; if it does, only the certificate-timing case remains. |
| C18 | supported | suspicion | `O:91-94`, `P:433-456`, `P:747-749` | The observer swallows every `OSError` from `sendto` without a word, including persistent ones (`EACCES`, `ENOENT`, `ECONNREFUSED`, `EMSGSIZE`). The proxy cannot know either: its socket is up. | The socket is mode 0600 and owned by the proxy's user; Unbound runs as another user, or the proxy was started without `--user` (root) while Unbound runs as `unbound`; or the proxy runs with `--no-module` while the observer is still Unbound's python script. | Upstream-block logging and the Upstream counter stay at zero with no message anywhere. | The `except Exception` branch warns once (`O:95-98`), the `OSError` branch never. With the shipped rc line (`--user unbound`) the owner matches, so reach depends on the configuration. |
| C19 | latent | suspicion | `P:445-455` | Between `sock.bind(path)` and `os.chmod(path, 0o600)` the socket has the umask's mode; when `chmod` or `create_datagram_endpoint` fails, the `except` closes the socket and leaves the file on disk with that mode. | `chmod` fails, or the endpoint cannot be created. | A dead socket file stays in the module directory; `serve()` logs "upstream-block detection is off" and never removes it (`stop()` only unlinks when `_observer` is set). | Obligation 2. `outside lens` for the permission window itself. |
| C20 | latent | likely | `P:204-227` | `bind()` turns only `OSError` into `ListenError`, and builds the reason from `os.strerror(exc.errno)`. A `socket.gaierror` carries an EAI code, not an errno, so the text is that of an unrelated errno. `OverflowError` (port out of range, `--port` is not range-checked at `P:673`) and `UnicodeError` (host that fails IDNA encoding) are re-raised as they are. | `--listen` holds something `getaddrinfo` rejects (a scoped address whose interface is gone, a name); `--port 70000`. | A wrong reason in the "cannot listen on" line (on FreeBSD `EAI_NONAME` is 8, which reads "Exec format error"), or a traceback and the 5 s relaunch loop where "skip this address" was promised. | The PHP side passes only literal unscoped addresses and a checked port, so nothing does this today. Rests on memory for the FreeBSD EAI value. |
| C21 | latent | suspicion | `P:678`, `P:625`, `P:647-654` | `--timeout` is not validated: zero, negative or NaN is accepted. | `--timeout 0`. | Every forwarded query times out at once and is answered SERVFAIL with "no reply from Unbound"; the cause (the option) is named nowhere. | Obligation 8. |
| C22 | latent | suspicion | `P:642-659` | `await self._writer.drain()` has no timeout, and a timeout on a reused connection is retried on a fresh one although the comment says only a connection "Unbound closed while idle gets one fresh try". | Unbound stops reading its TCP socket (drain blocks once the buffer is over the high-water mark); or Unbound is slow on a reused connection. | First case: the client's handler waits without limit and holds one of the 128 TCP slots, since no idle timeout applies during `resolve()`. Second case: the query is sent twice and the client waits up to twice the timeouts before its SERVFAIL. | Settle: a fake upstream that accepts and never reads, with a 64 KiB query. |
| C23 | latent | suspicion | `S:78-80`, `P:362`, `P:378`, `P:465-468` | Logging is a blocking `print(..., flush=True)` to the pipe of the `daemon(8)` supervisor, called from inside the event loop and from inside the exception handlers. | The supervisor is gone or stalled (killed alone, or blocked writing a full disk). | Gone: `BrokenPipeError` from `log_warn` inside `resolve()`'s `try` is caught, then `log_err` raises again from the handler, so the query gets no reply and `_task_done` raises too. Stalled: the whole event loop blocks in a log write and all DNS stops. | Obligation 7: failure inside the handling code. |
| C24 | supported | suspicion | `P:508-512`, `P:553-554`, `P:568-571`, `P:587-588` | The overload flags are cleared only when the count reaches zero. | A box under steady load where TCP clients or UDP queries in flight never reach zero after the first overload. | The limit is reported once, and every later burst of refused connections or dropped queries is silent, for the life of the process. | `T/test_connection_limits.py:221` covers only a full drain. |
| C25 | supported | suspicion | `P:104-108`, `U:1598-1609` | `ensure_stderr_sink` guards only `LOG_DIR` not being writable. `init_standard` gives up after two `IOError`s from `logging.basicConfig` and installs its logger-backed `sys.stderr` regardless. | `LOG_DIR` is writable by `unbound`, but `py_error.log` cannot be opened and cannot be removed (it is a directory, an immutable file, or the file system is full). | No root handler exists, so the first write to `sys.stderr` recurses through logging's last-resort handler: the endless recursion the docstring describes, in a case it does not cover. | Settle: make `py_error.log` a directory in a writable `LOG_DIR` and boot. |
| C26 | hostile | suspicion | `P:267-291`, `P:420-431`, `S:358-367` | A report that passes the shape checks is handed to the module's callback with a `qname` that was never validated as a name, and each callback failure is logged, per report, without a limit. | Something that can write to the socket (same user) sends well-formed reports whose name makes `inplace_cb_query_response` raise. | One error line per datagram in the unrotated log; the malformed-report path is limited to one warning, this path is not. | Outside the trust boundary the author drew (mode 0600); filed for the unbounded output. |
| C27 | supported | suspicion (outside lens) | `P:256-260`, `P:399-402` | An answer the proxy builds itself is never truncated or marked TC for UDP, and the chase asks with the client's EDNS state, then adds the CNAME on top. | Client without EDNS asks a SafeSearch CNAME name whose target has a large address set. | A UDP reply larger than the client's limit, which the client or a middlebox may drop; no TC, so no retry over TCP. | `outside lens`: noticed while following the chase failure path. |

27 candidates.

## 2. Inventory (reverse path order) and verdicts

Obligations: 1 followed to the end, 2 prior effects accounted for, 3 caller told the truth, 4 real cause named,
5 bounded when persistent, 6 fallback visible and exercised, 7 unexpected failures contained, 8 absent or
malformed data treated as failure. "holds" means I read the code that makes it hold.

### Tests (`tests/dns_proxy/`, read as the other side of each row; names and the failure-path tests in full)

| Row | Verdict |
|---|---|
| `test_upstream_observer.py:123` proxy not listening | Honest for `ENOENT`/`ECONNREFUSED`; asserts only that the callback returns True, so it cannot see that nothing is reported (C18). |
| `test_upstream_observer.py:425` socket cannot be made | Honest: asserts the error line, that DNS is served and that the foreign file is kept. Does not cover `chmod`/endpoint failure (C19). |
| `test_upstream_observer.py:293` malformed warned once | Honest for obligation 5 on that path. |
| `test_unbound_shim.py:139,168` raising callbacks | Honest: logged, not propagated. No bound on repetition (C4). |
| `test_unbound_shim.py:346` install failure leaves nothing | Covers import failure only; `chdir` failure not covered (C15). |
| `test_safesearch.py:200-218` chase without an address | Treats an empty chase as the designed case; no silent or failing upstream (C6). |
| `test_privilege_drop.py:121-144` unknown user, refused drop | Honest: exit 1, message, nothing bound, module not booted. Holds against `P:142-157`, `P:723-740`. |
| `test_no_module.py:93` silent Unbound | Honest for one query; pins the per-query warning (C3). |
| `test_listen_errors.py:107-156` skipped addresses | Honest for the skip; nothing tests that a skipped address is ever served later (C2). |
| `test_listen_errors.py:180`, `test_dot.py:173-183,300` DoT setup | Only `DotConfigError` causes (C1). |
| `test_listen_errors.py:201,215` none bound | Honest: one line per address, exit 1, no boot. |
| `test_hostile.py:179` no descriptor | Pins "no reply from Unbound" for `EMFILE` (C5) and tests one query, not "once" (C3). |
| `test_hostile.py:279` idle upstream TCP reopened once | Covers the closed-while-idle case only (C22). |
| `test_hostile.py:374,387` foreign UDP replies | Honest; holds against `P:604-606`. |
| `test_frontend_e2e.py:227-272` silent, unparseable, module exception, module error | Honest: each asserts SERVFAIL. None asserts what is logged or how often. |
| `test_frontend_e2e.py:352,367` stderr restored, stderr sink | Honest for the two cases; C25 is the uncovered third. |
| `test_connection_limits.py:221` overload logged again after drain | Full drain only (C24). |
| `test_dnswire.py:162-237` truncations and bad pointers | Honest: every malformed input ends in `WireError`. |
| `hang_guard.py`, `conftest.py`, `frontend_helpers.py`, `frontend_constants.py`, `dot_helpers.py`, `test_proxyv2.py`, `test_unbound_clause_shape.py`, `test_integration_unbound.py`, `test_dot.py` (rest) | Names read; bodies not read in full. `unexamined` for test-internal failure handling (subprocess cleanup, port reuse). |

### `unbound_shim.py`

| Row | Verdict |
|---|---|
| `_log` (`S:78-80`) write to the real stderr | 1-3 hold while the pipe is alive. 7 fails when it is not: C23. |
| `_registrar` / cache no-ops (`S:95-115`) | Cannot fail. `storeQueryInCache` always True: the module is told a store succeeded that did not happen; by design, documented at `S:7-8`; the module's failure branch (`U:7373-7381`) is unreachable here. Holds. |
| `query_info.qname_list` (`S:178-181`) raises on non-UTF-8 | Holds: the module expects it (`U:2758-2765`), and anything escaping `operate` ends in `resolve()`'s handler. |
| `_build_rrsets` / `DnsMsg.from_message` (`S:196-256`) | Holds: the only raise is `ValueError("reply carries no question")`, unreachable with `fallback` given (`P:369`). `struct.unpack` guarded by the length check at `S:210`. |
| `DNSMessage.set_return_msg` (`S:273-285`) | Holds: every builder in `W:340-380` raises `ValueError` or a subclass; `return_msg` untouched on failure; the module turns False into `MODULE_ERROR`. |
| `fire_reply_callback` (`S:346-355`) | 1, 3 hold (logged, reply still sent). 5: C4. 7: the `assert` is outside the `try`: C10. |
| `fire_query_response` (`S:358-367`) | 1 holds. 5: C4, C26. |
| `install` (`S:437-460`) | Import failure: holds (uninstall, re-raise). `chdir` failure: C15. CWD is not restored by `uninstall`, as documented. |
| `uninstall` (`S:463-481`) | Holds: idempotent, no step raises on a consistent `_saved`. |

### `proxyv2.py`

| Row | Verdict |
|---|---|
| `header` (`proxyv2.py:12-19`) | Raises `ValueError` on a non-address or mixed families. UDP caller: contained in a task (`P:577-588`), no reply. TCP caller: C8. `proxy_endpoints` makes the families equal, so the mismatch branch is unreachable from the proxy. |

### `pfsense_dot.py`

| Row | Verdict |
|---|---|
| `read_settings` (`D:62-87`) | Holds for missing/unreadable file, bad XML, empty or unknown `sslcertref`, missing or non-base64 `crt`/`prv`: each is a `DotConfigError` naming file and field. A bad `tlsport` silently becomes 853, as documented. 5/6: C17. |
| `_ca_chain` (`D:50-59`) | A missing CA or a loop ends the chain silently, so the served chain is incomplete with no line. Documented; clients that need the intermediate fail the handshake. Not filed separately: `assumed` intended (Unbound gets the same chain per `D:5-6`, which I did not check in pfSense). |
| `server_context` (`D:97-114`) | `load_cert_chain` failure and passphrase: hold (`DotConfigError`, files removed by the context manager). Temp directory and file writes: C1. A killed process between write and cleanup leaves the key in `/tmp/pfb-dot-*` (0700/0600, root): not filed, no mechanism beyond the kill. |

### `pfb_upstream_observer.py`

| Row | Verdict |
|---|---|
| `init_standard` (`O:47-57`) | Holds: socket failure and registration failure are each one warning, Unbound starts. |
| `deinit` (`O:60-63`) | Closes without resetting `_sock`; a later `sendto` on the closed socket raises `OSError`, swallowed. Unbound calls `init_standard` again on reload, which replaces it. Holds; `assumed` that no response callback fires between `deinit` and the next init. |
| `operate` (`O:70-77`) | Cannot fail in a way it handles; unknown event gives `MODULE_ERROR`. Holds. |
| `relay_upstream_response` (`O:80-99`) | 1, 3 hold for the answer (always True, never delays). `OSError` branch: C18. Other exceptions: warned once, holds. |

### `pfb_dns_proxy.py`

| Row | Verdict |
|---|---|
| `ensure_stderr_sink` (`P:104-108`) | Holds for an unwritable `LOG_DIR`. C25 for the other case. |
| `boot` (`P:114-127`) | `init_standard` False or raising: shim uninstalled, stderr restored, re-raised: holds for 2 and 3. The module's partial effects (threads started, files opened) are not undone by `deinit`; the threads are daemons (`U:2225-2281`), so exit is not blocked: holds for the daemon. Message: C16. `install` outside the `try`: C15. |
| `shutdown` (`P:130-135`) | `deinit` raising: `finally` still uninstalls and restores stderr: holds for 2. Masking and duration: C13, C14. |
| `lookup_user` / `drop_privileges` (`P:142-157`) | Hold: `KeyError` and `OSError` become `DropError` with the reason; `serve()` closes the listeners (`P:737-740`); `main` exits 1 with one line. A drop that fails after `setgroups`/`setgid` leaves a half-dropped process that exits at once. Supervisor loop: one line per 5 s, bounded. |
| `_unmapped` / `proxy_endpoints` (`P:163-176`) | `ValueError` on a non-address: C8 on TCP; contained on UDP. |
| `parse_hostport` (`P:179-183`) | Holds via `parse_args` (`P:689-692`, `parser.error`). Second call unguarded: C12. |
| `bind` (`P:204-227`) | `OSError`: sockets closed, `ListenError` with address and reason: holds. Other exception types and EAI codes: C20. A UDP bind failure is reported without saying it was the UDP half: not filed (the address and reason are right). |
| `bind_all` (`P:230-239`) | 1, 3 hold (warning per address, result may be empty, caller checks). 6: C2. |
| `_error` / `_answer` (`P:250-260`) | Can raise only from the encoder; reached outside the `try`: C10, C9, C27. |
| `_upstream_report` (`P:267-291`) | Holds: every malformed shape ends in `ValueError` (`json.loads` errors incl. `UnicodeDecodeError` and `RecursionError`, non-dict JSON via `TypeError`, bool rejected by `_is_u16`, `bytes.fromhex`, `ip_address`). Name not validated: C26. |
| `resolve` header checks (`P:334-344`) | Holds: short or response packets dropped by design; FORMERR built from the header only. Non-QUERY opcode: C7. |
| `resolve` no-module path (`P:347-352`) | 1, 3 hold (SERVFAIL). 4: C5. 5: C3. |
| `resolve` module path (`P:353-382`) | 1, 3 hold: any exception or a state other than FINISHED ends in SERVFAIL with `relay` cleared, so a half-processed upstream answer is never passed on. A module that returns without setting `ext_state` (state 0) is a SERVFAIL with no log line from the proxy: not filed, the reply is truthful and the module logs its own errors. 4: C5. 5: C3, C4. 7: C10. |
| `_chase_cname` (`P:384-404`) | No planted CNAME: logged, `MODULE_ERROR`: holds. Unparseable chase reply or rdata: exception to `resolve()`'s handler, SERVFAIL: holds. Silent or failing chase: C6. |
| `_send` (`P:406-418`) | C10. Otherwise holds: no message with NOERROR becomes SERVFAIL, SERVFAIL goes to the servfail callback. |
| `relay_upstream_response` (`P:420-431`) | Malformed: dropped, warned once: holds. |
| `serve_observer` (`P:433-456`) | Foreign file: `OSError`, left alone: holds. `lstat`/`unlink`/`bind` failures: `OSError` to `serve()`, one error line: holds. Partial failure after `bind`: C19. |
| `spawn` / `_task_done` (`P:460-468`) | Failure of a UDP task is logged; the client gets nothing: C10. |
| `serve_listeners` (`P:470-485`) | C11. |
| `stop` (`P:487-503`) | C13. TCP handler tasks are neither tracked nor awaited; `stop()` closes their writers, and in the daemon `asyncio.run` cancels what is left: holds for the daemon, `assumed` for other hosts. |
| `_turn_away` (`P:505-513`) | Holds; reporting: C24. |
| `_tcp_client` (`P:515-554`) | Handshake failure or timeout, client reset, idle timeout, slow reader: all `OSError`/`IncompleteReadError`/`TimeoutError`, connection and upstream closed, slot freed in `finally`: holds (`TimeoutError` is an `OSError` subclass on 3.11+). Before the `try`: C8. Non-`OSError` from `resolve`/`struct.pack`: C9, C10. |
| `_UdpServer.datagram_received` / `_handle` (`P:565-588`) | Over the cap: dropped, one line: holds, C24. `finally` restores the counter on every path including cancellation: holds. `sendto` errors go to asyncio's `error_received` default (ignored): the client times out, nothing logged; `assumed` acceptable. |
| `_ReplyCatcher` / `_forward_udp` (`P:599-629`) | Socket closed on every path; late or foreign replies ignored; send errors arrive through `error_received`: holds for 1-3. 4, 5: C5, C3. |
| `_TcpUpstream.__call__` / `close` (`P:632-664`) | After any failure the connection is closed, so a late reply can never be read as the answer to the next query: holds for 2. No reply-ID check on TCP: holds because of that close. Retry and drain: C22. |
| `parse_args` (`P:670-693`) | `--upstream` checked. `--port`, `--timeout` not: C20, C21. |
| `_dot_setup` (`P:696-704`) | C1, C17. |
| `serve` (`P:707-762`) | Pre-boot failures close every listener and re-raise: holds. Between the `try` blocks: C12. Observer failure: one error line, serving goes on: holds (exercised by `test_upstream_observer.py:425`). A signal before the handlers are installed (during the long synchronous boot) kills the process with nothing to undo: holds. Cleanup chain: C13. |
| `main` (`P:765-771`) | C16. |

### `dnswire.py`

| Row | Verdict |
|---|---|
| `parse`, `_read_labels`, `_expand_rdata` (`W:198-293`) | Hold: every bound is checked before the read, every failure is `WireError`; no other exception type can leave `parse` (I walked each `struct.unpack_from` and slice). Trailing bytes are ignored by design. |
| `name_to_labels`, `encode_name` (`W:147-190`) | Hold: every rejection is `ValueError`. |
| `encode` (`W:299-334`) | Raises `ValueError` (name) or `struct.error` (rdata over 65535, counts over 65535); callers do not expect either: C9, C10. |
| `rr_from_text` and rdata builders (`W:340-380`) | Hold: `ValueError` only (`shlex`, `ipaddress`, `int`, name encoding), which `set_return_msg` catches. |

## 3. Outside my lens

- `P:536`: `StreamWriter.start_tls` on the server side had defects in early 3.11 releases (from memory); worth
  a check against the Python that pfSense ships.
- `O:85`: whether `reply_list.query_reply.addr` inside Unbound, behind PROXYv2, is the real client or the proxy
  address was not checked against Unbound's `interface.i`.
- `P:447-448`: the socket exists with the umask's mode until `chmod` runs.
- `P:736`: the event loop is blocked for the whole module boot; TCP clients wait in a backlog of 100.

## 4. Not checked

- Nothing was run; no candidate is reproduced.
- Test helper files and the bodies of `test_integration_unbound.py`, `test_dot.py`, `test_connection_limits.py`,
  `test_privilege_drop.py`, `test_unbound_clause_shape.py` beyond their failure-path tests.
- `pfb_unbound.py` beyond `init_standard` (first 125 lines), `deinit`, the SafeSearch functions and the head of
  `operate`; the inplace callbacks were not read.
- pfSense itself: how `config.xml` is replaced, which events restart package services, FreeBSD EAI values,
  `daemon(8)` behaviour when its log file cannot be written.
- CPython internals behind `start_tls`, `create_datagram_endpoint` error delivery and `load_cert_chain`'s
  password-callback error path were taken from memory, not looked up.
