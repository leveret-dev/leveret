# external-contracts: discovery candidates (PR pfBlockerNG#3517, Python part)

Nothing run; all from reading. Paths relative to `src/usr/local/pkg/pfblockerng/dns_proxy/` unless noted. asyncio behaviour checked against the local CPython 3.11.15 stdlib source; Unbound, FreeBSD and pfSense facts are from memory (no network), so those rows say what would settle them.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | High | supported | likely | `pfb_dns_proxy.py:230-239`, `:729-733` | An address that cannot be bound at start is skipped for the life of the process; nothing retries. |
| C2 | Medium | supported | likely | `pfsense_dot.py:102-113`, `pfb_dns_proxy.py:696-704`, `:765-771` | Temp-file failure while building the TLS context is not a `DotConfigError`, so it kills the whole proxy instead of leaving plain DNS up. |
| C3 | Medium | supported | suspicion | `pfb_upstream_observer.py:91-94`, `pfb_dns_proxy.py:445-452`, `:95-97` | Observer reports ride an AF_UNIX datagram socket with default buffers; FreeBSD limits make loss silent. |
| C4 | Low | supported | likely | `pfb_dns_proxy.py:531`, `:642-654` | DoT queries reach Unbound as plain TCP, so Unbound's TLS-only behaviour (EDNS padding) no longer applies. |
| C5 | Low | supported | suspicion | `pfb_dns_proxy.py:90`, `:632-659` | 128-client cap versus Unbound's `incoming-num-tcp` (default 10 per thread). |
| C6 | Low | default | likely | `pfb_dns_proxy.py:207-208`, `:213` | "No datagram is lost while the module boots" relies on kernel buffer sizes nobody promises. |
| C7 | Low | latent | sure | `pfb_dns_proxy.py:534-536` | Cap-before-handshake relies on asyncio scheduling order that is not a documented contract. |
| C8 | Low | latent | likely | `pfb_dns_proxy.py:223-225` | `os.strerror(exc.errno)` on a `socket.gaierror` prints an unrelated errno text. |
| C9 | Low | latent | likely | `pfb_dns_proxy.py:245-260` | Self-built replies ignore the client's EDNS version and UDP size; never BADVERS, never TC. |
| C10 | Low | latent | suspicion | `unbound_shim.py:78-80` | Synchronous `print` to the daemon(8) pipe; a dead supervisor turns every log call into `BrokenPipeError`. |
| C11 | Nit | latent | likely | `unbound_shim.py:66-70` | `sec_status_secure = 4`; Unbound's enum has `sec_status_secure_sentinel_fail = 4`, `secure = 5`. |
| C12 | Nit | default | sure | `pfb_dns_proxy.py:21-22`, `:152-153` | Docstring says supplementary groups "are set to NAME's"; code calls `os.setgroups([])`. |
| C13 | Low | latent | likely | `pfb_dns_proxy.py:210-219` | TCP gets `SO_REUSEADDR` and `IPV6_V6ONLY` (via `create_server`), UDP gets neither; behaviour differs between Linux and FreeBSD. |
| C14 | Low | latent | suspicion | `dnswire.py:340-344` | TXT rdata parsed with `shlex.split`, not zone-file rules. |

**C1. Skipped address is never retried.**
- Scenario: the rc script bakes the address list at apply time (`pfblockerng.inc:3976-3978`, `:4038`). At boot or after an interface event, one baked address is not bindable yet: IPv6 still tentative (DAD, `EADDRNOTAVAIL` on FreeBSD), DHCP/PPPoE address not assigned, VIP not up, or Unbound not yet off the port.
- Outcome: loopback always binds, so the "exit 1 when nothing binds" restart never fires. The proxy serves loopback only and that LAN address has no DNS until someone applies or restarts. The comment at `pfblockerng.inc:3976` says an apply restarts only "when they changed", and the list PHP computes has not changed.
- Reasoning: Unbound in the same spot fails to start and pfSense restarts it on interface events; the proxy succeeds partially and stays that way.
- Settles it: whether `pfb_dns_proxy_ensure_running()` compares the live bound set, and whether pfSense interface events restart `pfb_dns_proxy`; a boot on a box with static IPv6 LAN.

**C2. Temp-directory failure takes plain DNS down.**
- Scenario: `/tmp` full or unwritable (a small RAM disk for `/tmp` is a supported pfSense setup) with `--dot`. `tempfile.TemporaryDirectory`, `os.open` or `handle.write` raise `OSError` outside the one `try` that wraps `load_cert_chain`.
- Outcome: `_dot_setup` catches only `DotConfigError`; `main` catches only `DropError` and `ListenError`. Traceback, exit 1, daemon(8) relaunch every 5 s, LAN DNS down. This is the exact loop the docstring at `pfb_dns_proxy.py:44-46` says is avoided.
- Also uncaught in `read_settings`: `int(port)` raising `ValueError` on a digit string over the 3.11 int-conversion limit (trusted file, nit).

**C3. Observer reports can be dropped silently on FreeBSD.**
- Facts I believe but could not verify: FreeBSD's `net.local.dgram.maxdgram` is 2048 on older releases and 8192 on 14; `net.local.dgram.recvspace` is 4 KiB or 16 KiB. Neither side sets `SO_SNDBUF`/`SO_RCVBUF`.
- Scenario A (size): the proxy accepts reports up to 8 options × 8192 hex digits plus a 1024-char qname, far above `maxdgram`. A larger report gets `EMSGSIZE`, swallowed by `except OSError: pass`. `test_a_report_exactly_at_a_size_cap_is_still_logged` passes only because Linux allows large Unix datagrams.
- Scenario B (burst): every upstream response sends a report. While the single-threaded proxy is busy inside the module, a few dozen reports fill the receive buffer; the rest get `ENOBUFS` and are lost.
- Outcome: an upstream block is not logged or counted. Inside Unbound the callback ran inline and could not be lost. The docstring accepts "socket is full"; the PR body says logging "keeps working".
- Settles it: the two sysctls on pfSense CE 2.7.2 / 2.8.x, and a burst test on the appliance.

**C4. DoT loses Unbound's TLS-specific handling.**
- Unbound pads responses (RFC 7830/8467, `pad-responses`, default on) only for queries it received over TLS. Through the proxy it sees PROXYv2 TCP, so DoT clients get unpadded answers.
- The proxy also offers no ALPN (`dot`); RFC 7858 does not require it.
- Settles it: Unbound 1.24 `pad-responses` semantics behind `proxy-protocol-port`.

**C5. TCP capacity mismatch.**
- Each client connection lazily holds one Unbound TCP connection for up to 30 s idle. Past Unbound's `incoming-num-tcp` slots, `open_connection` still succeeds (kernel backlog) but no reply comes: 5 s wait, then SERVFAIL.
- Unbound shortens its idle timeout as slots fill and the proxy retries once on a closed reused connection, so this may wash out.
- Settles it: 30 idle DoT clients plus one new query on the appliance.

**C6. Boot-window buffering.**
- FreeBSD's default UDP receive space is about 42 KiB and the TCP backlog is 100. A module boot with large lists takes many seconds.
- Outcome: overflow drops queries, and queued ones are answered long after the client gave up.

**C7. Scheduling-order reliance.**
- Verified in 3.11.15: the handler's first step runs before the first read event; `drain()` does not yield; `loop.start_tls` calls `pause_reading()` (cancelling the queued read handle) before its first suspension. So the ClientHello never lands in the `StreamReader`.
- None of that is a documented contract. `requires-python` is pinned to `==3.11.*`, so reach is a future appliance Python.
- `StreamReader._transport` also stays the raw transport after `start_tls`; flow control still works because pausing the raw transport is what stops reads.

**C8. Wrong reason text for a resolution failure.**
- `--listen` with an unresolvable host or bad scope id raises `gaierror`, whose `errno` is an EAI code. On FreeBSD EAI codes are small positive numbers, so the warning shows an unrelated errno string; on Linux "Unknown error -2".
- PHP filters to valid unscoped addresses today.

**C9. EDNS conformance of self-built replies.**
- `_edns_for` always answers version 0 with size 1232. `_answer` and `_error` never check the client's size (512 without OPT) and never set TC.
- Block answers are tiny. The SafeSearch chase reply (`pfb_dns_proxy.py:402`) re-encodes whatever Unbound returned for the target and is the only path that could exceed the limit.

**C10. Logging to a dead pipe.**
- If the daemon(8) supervisor dies while the child lives, `log_warn` raises inside `resolve`'s own `except` (`log_err` raises again).
- TCP swallows it as `OSError` and closes the connection; UDP tasks fail and `_task_done` raises in its callback. The SERVFAIL the client should get is not sent.

**C11.** The shipped module uses only `sec_status_insecure`, `sec_status_indeterminate` and the literal `2`, which match.

**C12.** Unbound itself uses `initgroups`. pfSense's `unbound` user has no extra groups as far as I know, so no behavioural effect. FreeBSD `setgroups(0)` keeps the egid slot and the following `setgid` fixes it. `test_privilege_drop.py` asserts `Groups: []` from Linux `/proc`, and the real-drop tests are skipped unless run as root.

**C13.** On Linux, `--listen 0.0.0.0 --listen ::` fails the `::` UDP bind (dual-stack) and the whole listener is skipped. On FreeBSD a DoT (TCP-only) bind to a specific address can succeed while another same-uid process still holds the wildcard port.

**C14.** A lone `'` or `"` makes `shlex` raise `ValueError`, so `set_return_msg` returns False; Unbound's parser would accept it. The only TXT producer is the off-by-default legacy `python_control` path (`pfb_unbound.py:7501`).

## 2. Inventory

Supported platforms, from the project: Python `==3.11.*` (`pyproject.toml:10`, ruff `py311`, mypy 3.11). Runtime is pfSense/FreeBSD; the PR's smoke run is CE 2.8.1 / Unbound 1.24.2. Tests run on Linux. Integration tests use Debian trixie Unbound with `python3-unbound`, a different Unbound and Python from the appliance.

Obligations: O1 matches contract, O2 nothing unpromised, O3 emits/accepts conformant, O4 platforms, O5 versions, O6 environment/order. Unlisted cells: no issue found.

| External thing (use) | Verdict |
|---|---|
| asyncio streams: `start_server(sock=)`, `StreamWriter.start_tls(ssl_handshake_timeout=)` | O1 ok: handshake failure, timeout and EOF all surface as `OSError` subclasses (read in 3.11 `sslproto.py`). O2: C7. O5 ok for 3.11. |
| asyncio `wait_for` / `TimeoutError` | ok: `asyncio.TimeoutError` is the builtin and an `OSError` subclass in 3.11, so both `except` tuples catch it. |
| asyncio datagram endpoints (listener, per-query upstream, Unix observer) | O1 ok: `error_received` covers `ECONNREFUSED` from a down Unbound; numeric `remote_addr` avoids the resolver thread. O4: C3 (Unix dgram limits). |
| `socket.create_server`, UDP `bind` | O4: C13. O6: C1, C6. |
| `os.strerror` on `OSError.errno` | C8. |
| `pwd`, `os.setgroups/setgid/setuid` | O1 ok (order correct). O4 ok on FreeBSD. C12 (doc). |
| `ssl.SSLContext`, `load_cert_chain(password=callable)` | O1 ok: an exception raised in the password callback propagates; `SSLError` is `OSError`. |
| `tempfile.TemporaryDirectory`, `os.open(O_EXCL, 0600)` | C2. Key briefly on `/tmp` storage: outside my lens. |
| `xml.etree` on config.xml; base64 | ok (`ParseError` and `OSError` caught). `int()` digit-limit nit under C2. |
| `json.loads` on observer datagrams | ok: `UnicodeDecodeError`, `RecursionError`, wrong-type subscripts and oversized ints all end in `ValueError`. |
| `shlex.split` for TXT | C14. |
| `signal` / `loop.add_signal_handler` | ok on Unix. SIGTERM before install uses the default action; the stale socket is replaced on next start. |
| `sys.__stderr__` to daemon(8) `-o` | C10. |
| `importlib` load of `pfb_unbound.py`, `builtins` injection, `os.chdir` | Injected names: every name in the module's `TYPE_CHECKING` list and every `RR_TYPE_/MODULE_/PKT_/RCODE_/sec_status_` name grepped from the module is in `__all__`. Enum values match Unbound except C11. Module paths: relative ones resolve in `/var/unbound`, absolute ones are `/var/log/pfblockerng` and the GeoIP file, both valid outside the chroot. |
| Unbound pythonmod API as emulated (`DNSMessage`, `reply_info`, rrsets, callbacks' argument shapes) | Attributes the module reads (`rk.type_str`, `entry.data.count/rr_data`, `rep.ttl/security/an_numrrsets/rrsets`, `mesh_info.reply_list.query_reply.addr`, `edns_opts_back_in_iter`) all exist. Fidelity to `createResponse` not checked against Unbound source. |
| Unbound pythonmod API as used by `pfb_upstream_observer.py` | O1 ok from memory: `init_standard`, `register_inplace_cb_query_response`, callback `(qstate, response, **kwargs)`. `socket.socket | None` evaluated at import is fine on 3.10+. Whether `query_reply.addr` is the PROXYv2 client: the PR's smoke says yes; not verified. |
| PROXY protocol v2 (`proxyv2.py`) | O3 ok: signature bytes, `0x21`, family/transport nibbles `0x11/0x12/0x21/0x22`, lengths 12/36, network order. |
| DNS wire, RFC 1035/6891 (`dnswire.py`) | O3 ok: pointers strictly backwards, 255/63 limits, compression only in owner names and only below offset `0x4000`, OPT DO bit position. `octet & 0xC0 == 0xC0` parses as intended. Gaps: C9. |
| DNS over TCP/TLS, RFC 7766/7858 | Framing ok; sequential in-order replies ok. C4, C5. |
| Unbound config semantics (`port:` after bare `interface:`, `proxy-protocol-port`) | Tested against a real Unbound on Linux only (`test_unbound_clause_shape.py`); FreeBSD and 1.24 covered only by the PR's smoke. |
| daemon(8) supervision, rc script, `pfb_python.sh` | Read for the other side only. Feeds C1, C10. |
| Tests: Docker, `openssl` CLI, `/proc`, 127.0.0.x sources, SIGALRM | Linux-only by design and documented. Missing Docker/openssl fails rather than skips. `free_port()` then reuse is a small race (nit). |

## 3. Outside my lens

- Any boot failure other than `DropError`/`ListenError` (missing module file, `init_standard` false) exits 1 into a 5 s restart loop while Unbound sits on loopback.
- `_answer`/`_send` run outside `resolve`'s `try`; an unencodable name from the module raises out of the handler.
- The module's `operate` runs on the event loop thread; a slow call stalls every client.
- "no reply from Unbound" is logged per query with the qname into an unrotated log.
- `deinit` can take up to 15 s joining watchers; the rc stop sends KILL at 5 s.
- Top-level imports run as root and may leave root-owned `__pycache__` in the package directory.
- The default upstream port 5353 is the mDNS port; PHP refuses only when the Resolver's own settings use it (Avahi not considered).
- `unbound_shim._log` uses `sys.__stderr__`, which is `None` if fd 2 is closed.

## 4. Not checked

- Unbound source for `createResponse`, `comm_reply.addr` under PROXYv2, `pad-responses` and `incoming-num-tcp` behaviour.
- FreeBSD sysctl defaults behind C3 and C6, and pfSense's `unbound.inc` certificate and `tlsport` handling.
- PHP restart paths on interface events (decides C1's real reach).
- Tests read only for external use: `test_hostile.py`, `test_safesearch.py`, `test_no_module.py`, `test_dnswire.py`, `test_unbound_shim.py`, `test_connection_limits.py`, `test_listen_errors.py` and `test_dot.py` were grepped, not read whole.
- Fidelity of `unbound_shim` message building beyond the attributes the module touches.