# Focused review: area `tests-ui`, run 2

Target: pfBlockerNG PR 3517, Python part (`src/usr/local/pkg/pfblockerng/dns_proxy/`, `tests/dns_proxy/`), head `8ce115ea`.
All paths below are relative to the checkout root. Every file in both directories was read whole.

Nothing was executed: the host has Python 3.13 without pytest, and the project pins 3.11. Every candidate rests on
reading the code. The pre-walk subagent ran and its list was used as a cross-check only.

Views: the Python part has no screen or form. The only thing a person operates is the command line of
`pfb_dns_proxy.py` (exit status and stderr lines); it is walked under "CLI" below. The PHP pages are out of scope.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|-------|------------|-------|---------------|----------|-------------|----------------------------------|
| 1 | default | likely | `tests/skip-allowlist.txt:80-81`; `tests/dns_proxy/test_privilege_drop.py:254-266`; `scripts/check_skip_allowlist.py:191-199` | Two `NEEDS_ROOT` tests exist, each with params `nobody` and `root`. The allowlist names only the two ids of `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user`. The two ids of `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir` are missing. The checker matches ids exactly and returns 1 for any unlisted skip. | CI runs `uv run pytest --junitxml` as a non-root runner user (`.github/workflows/test.yml:158`), so all four tests skip; the gate at `test.yml:168` then sees two unlisted skips. | The skip gate goes red on every non-root run, or someone widens the allowlist without noticing that a second real-drop test never runs. | The allowlist comment says "these two skip". Settle: run the checker on a junit report from a non-root run. |
| 2 | default | sure | `tests/dns_proxy/test_privilege_drop.py:34-36, 206-266` | Every test that performs a real `setgroups`/`setgid`/`setuid` is skipped unless pytest itself runs as root. The only drop test that runs in CI (`:47-114`) replaces all three `os` calls with recorders and drops to `root`. | Any CI run. | A drop that does not work for real ships unnoticed: the proxy keeps root, or `setgroups([])` is refused, or files in `/var/unbound` end up owned by the wrong user. The appliance launches with `--user unbound` (`pfblockerng.inc:4061`), so that is the default path. | The mocked test pins call order and arguments only. No CI lane was found that runs `tests/dns_proxy` as root. |
| 3 | default | sure | `pfb_dns_proxy.py:585-588` (`finally: udp_inflight -= 1`, re-arm of `udp_overloaded`); tests `test_hostile.py:146-176`, `test_no_module.py:200-220` | No test sends a query after the in-flight count should have dropped. Both flood tests stop after the first burst. | Delete the decrement: `test_hostile` still sees 4 forwarded, 4 answered, one warning; `test_no_module` still sees `udp_inflight == 1`. Delete the re-arm of `udp_overloaded`: nothing fails either (the TCP twin is pinned by `test_connection_limits.py:221-242`, the UDP one is not). | A proxy that stops answering UDP for good after 512 queries (the cap is never released), or that logs an overload once per process lifetime, passes the suite. | Grep for `max_udp_inflight` / `udp_inflight` finds only those two tests. |
| 4 | supported | sure | `pfb_dns_proxy.py:210-219` (`family = AF_INET6 if ":" in host`, the UDP v6 socket), `:526-530`, `:578` (4-tuple `sockname`/`peername`) | No test binds or serves an IPv6 address. `::1` appears only as an argparse value, in `proxy_endpoints` unit rows and in the Docker clause-shape test, which never starts the proxy. | Break the family choice, the v6 UDP bind or the `[:2]` slicing. | IPv6 DNS (loopback `::1` and every v6 LAN address the rc script passes) fails to bind or crashes per query, and the suite stays green. | Grep `::1` in `tests/dns_proxy/*.py`. |
| 5 | default | sure | `pfb_dns_proxy.py:642-659` (`_TcpUpstream.__call__`), `:543-546`; stand-in `tests/dns_proxy/frontend_helpers.py:179-218` | `FakeProxyUpstream(silent=True)` silences UDP only; its TCP side always answers. No test has a TCP or DoT client while Unbound is down or silent. Tests that use upstream `127.0.0.1:9` over TCP only ask blocked names, which never reach Unbound. | Make `_TcpUpstream` raise instead of returning `None` on timeout or refused connect: `_tcp_client` swallows it as `OSError` and closes. | A TCP/DoT client gets a dropped connection instead of SERVFAIL when Unbound is restarting, and no test notices. The `--timeout` value is also unpinned for TCP. | `TimeoutError` is an `OSError` subclass, so the outer `except OSError: pass` hides the difference. |
| 6 | default | likely | `pfb_upstream_observer.py:50-51` (`setblocking(False)`), `:95-98` (`_warned`), `:52-54`, `:60-63` | The property the script exists to keep ("an answer is never delayed") has no test. Tests call the callback with a listening receiver, with no socket file, or with a stale one; none fills the receiver's queue. The once-only warning is tested with a single call, so removing the `_warned` gate passes. The no-socket branch of `init_standard`, `deinit` and the `reply_list is None` branch are not run. | Remove `setblocking(False)`: every test still passes. | Inside Unbound, a busy or stuck proxy makes each upstream response block in `sendto` on the full Unix datagram queue, so resolution stalls for every client. Or the log floods with one warning per upstream response. | Settle: bind a receiver, never read it, call the callback until the queue is full and require it to return. |
| 7 | supported | likely | `tests/dns_proxy/test_frontend_e2e.py:119`, `:323-324` (`monkeypatch.setitem(shim.callbacks, ...)`) with `conftest.py:38-50` | `booted` depends on `monkeypatch`, so its teardown (`shutdown` -> `uninstall` -> `callbacks.clear()`) runs before monkeypatch's undo, which then writes the saved callbacks of the dead module back into `shim.callbacks`. | Run either test, then `test_upstream_observer.py:96-99` (`assert shim.callbacks == {}`) in the same process with no boot in between, for example a `-k`/`--lf` subset or a different xdist split. | The observer test fails for a reason unrelated to the observer, and stale module callbacks stay registered in the worker. | Fixture teardown is reverse setup order; `setitem` undo restores the old value. Settle: run the two node ids together with `-p no:xdist`. |
| 8 | supported | likely | `tests/dns_proxy/dot_helpers.py:24-27` (`free_port`), `test_integration_unbound.py:149-152` (`_free_port`), `test_listen_errors.py:37-41` (`busy_port`) | Ports are probed, released and used later, while `addopts` has `-n auto`. Users: DoT `tlsport` (`test_dot.py:222`, `test_privilege_drop.py:59`, `test_integration_unbound.py:360,419`), "dead" upstreams (`test_no_module.py:311`, `test_privilege_drop.py:213,260`), the host-network Unbound port (`test_integration_unbound.py:183`). `busy_port` holds TCP `127.0.0.2:P` and assumes TCP and UDP `127.0.0.1:P` are free. | Another worker's ephemeral socket takes the port in the gap. | Flaky failures (`[plain, dot] = ...` unpack error, wrong `bound`, Unbound cannot start). A "dead upstream" port taken by another test's fake upstream gives that test an extra query and this one a non-SERVFAIL answer. | `test_listen_errors.py:144,163` show the safe pattern (keep the occupant open). |
| 9 | supported | likely | `tests/dns_proxy/test_hostile.py:38,93,113` (`SLOW = 0.05`); `test_connection_limits.py:249-266` (`TCP_IDLE_TIMEOUT` 0.2); `test_hostile.py:165-166` | Wall-clock decides the verdict. (a) A 50 ms ceiling on `dnswire.parse` and on `resolve` under `-n auto`. (b) The over-cap client must connect, and for DoT fail its handshake, within 0.2 s of the silent client; otherwise the silent client times out first, the slot is free and the test fails with "a DoT client over the cap completed a TLS handshake" or a non-empty reply. (c) `while len(collector.replies) < 4: sleep` has no bound but the 60 s alarm. | A loaded CI runner. | Intermittent red runs that point at the cap or the parser when nothing is wrong. | The 200-pointer case already fails by `pytest.raises` without the timing line. |
| 10 | latent | sure (code), suspicion (trigger) | `tests/dns_proxy/frontend_helpers.py:331-352` (`running_proxy`) | The watchdog timer that kills the child is cancelled only in `finally`, so it covers the whole `with` body, not just start-up. After the "listening" line nobody reads the child's stderr pipe. | A body that outlasts 10 s from spawn (slow start plus the 5 s default upstream timeout in `test_no_module.py:310-317`), or a child that writes more than a pipe buffer. | The child is killed mid-test and the failure reads `assert -9 == 0` or a client timeout, not "stuck"; or the child blocks on stderr and hangs. | Same pattern inline at `test_dot.py:318-340` and `test_privilege_drop.py:215-244`. |
| 11 | latent | suspicion | `tests/dns_proxy/hang_guard.py:22-27` | The alarm raises `TimeoutError` once (`setitimer` without interval). The code under test and the helpers catch `TimeoutError`/`OSError` broadly (`pfb_dns_proxy.py:541,626,655`; `test_connection_limits.py:101,120`). The guard also applies only because `conftest.py:15` imports it; the one test of the guard loads it with `-p hang_guard` (`test_hostile.py:243-256`), so removing the import is not noticed. | The alarm fires while a coroutine is inside one of those `try` blocks. | The hang the guard exists to end goes on without limit and stalls the run. | Usually the loop is idle in `select` and the exception escapes `asyncio.run`. Settle: raise a `BaseException` subclass, or re-arm. |
| 12 | hostile | sure (code) | `tests/dns_proxy/test_privilege_drop.py:180-193` (`_module_dir_for_any_user`), used at `:211-214` | A directory from `mkdtemp` in the shared temp dir is made `0777` (no sticky bit), and a child started as root imports `pfb_unbound.py` from it (for the `root` param it stays root). | A local user renames or replaces `pfb_unbound.py` in that directory between creation and the child's import. | Code execution as root on the machine that runs the root test lane. | The files are `0644` root-owned, but the directory permission allows unlink and create. A directory owned by the target user with `0700` gives the same test. |
| 13 | supported | likely | `tests/dns_proxy/test_integration_unbound.py:43-48, 173-203`; `test_unbound_clause_shape.py:79-105` | The Unbound image is `debian:trixie-slim` plus an unversioned `apt-get install unbound python3-unbound`, built once under a fixed tag and reused for as long as the tag exists. A missing daemon, registry or apt mirror is a hard failure of the default `pytest` run. The signature table says it was pinned on "Unbound 1.26.1"; nothing asserts the version. | A developer machine with an old cached image, a CI runner on a later Debian point release, an offline run. | The same commit passes on one machine and fails on another; 36 signature tests and the "Unbound hides the signals" premise are graded against whatever Unbound happens to be cached. | Module-scoped fixtures are per xdist worker, so `-n auto` also starts one container per worker that receives a test of the module. |
| 14 | default | sure | `pfb_dns_proxy.py:250-260` (`_error`, `_answer`), `unbound_shim.py:256` | Unpinned reply details: the CD bit copied from the query, the AA bit taken from the module's message, EDNS and the DO bit echoed in the proxy's own error replies, CD cleared in `DnsMsg.from_message`. | Drop `dnswire.CD` from either mask, or `_edns_for(query)` from `_error`. | Validating stub resolvers get replies with CD cleared, or an EDNS client gets a SERVFAIL/FORMERR without OPT, and no test fails. | Grep `dnswire.CD` in `tests/dns_proxy`: no hit. EDNS echo is tested for a block answer only (`test_frontend_e2e.py:95-101`). |
| 15 | supported | likely | `pfb_dns_proxy.py:114-127` (`boot`), `:728-740`, `:765-771` (`main`) | The boot-failure path has no test: `init_standard()` returning false or `pfb_unbound.py` missing with a module expected. Not pinned: `boot()` restoring `sys.stderr` and uninstalling the shim, `serve()` closing the bound listeners, and what the operator sees. | `--module-dir` without `pfb_unbound.py`, or a manifest the module rejects. | `main()` catches only `DropError` and `ListenError`, so the operator gets a Python traceback in the daemon log every 5 s (`daemon -r -R 5`) instead of one line, and a regression that leaks port 53 or the replaced stderr on this path ships unnoticed. | `test_unbound_shim.py:346-354` covers `install()` failure only. |
| 16 | supported | suspicion | `tests/dns_proxy/test_upstream_observer.py:238-276` (`MALFORMED`) | A row may be refused for another reason than its name. "qname too long" (1025 x `a`) would also be dropped if the cap were removed and the module's callback raised on a 1025-octet label. The lower bound `0 < len(qname)` has no row. | Remove `MAX_REPORT_QNAME`. | An unbounded name from the observer socket reaches the module's logging code. | Settle: remove the cap and run the row; use a name of valid labels longer than the cap. |
| 17 | default | suspicion | `pfb_dns_proxy.py:104-108, 117` (`ensure_stderr_sink` called from `boot`) | The only test calls `ensure_stderr_sink()` directly. Under pytest the root logger always has handlers, so removing the call from `boot()` changes nothing in-process, and child-process tests never write to the replaced `sys.stderr`. | Delete the call in `boot()`. | On a box without a usable `/var/log/pfblockerng`, the first write to stderr recurses until the process dies. | Settle: a child-process test with a missing log dir whose module writes to stderr. |
| 18 | latent | likely | `tests/dns_proxy/test_dot.py:300-347`, `test_privilege_drop.py:206-251`, `test_integration_unbound.py:436-445` | Child processes boot the real module with nothing patched; the module opens `/var/log/pfblockerng/py_error.log` (`pfb_unbound.py:1599-1603`) and logs there. In-process, `pfb_log` is patched only after `boot()` returns. | A machine where `/var/log/pfblockerng` exists. | Test runs append to the host's real pfBlockerNG logs. | `log_flag "0"` in the drop test shows the author avoided one case only. |
| 19 | supported | suspicion, outside area | `pfb_dns_proxy.py:399-402`, `:256-260` | The SafeSearch chase always advertises 1232 octets when the client has EDNS, ignores a TC bit in Unbound's reply, and the combined answer is sent to a UDP client with no size check and no TC. | A UDP client with a 512-octet EDNS size or no EDNS, a target with a large answer. | An oversized or silently partial UDP answer. | Not probed further. |
| 20 | - | - | (closing row: gaps and faults with no nameable consequence) | see list below | | | |

Closing row, one line each:

- `test_hostile.py:386-395` param `empty`: on Python 3.11 asyncio's datagram `sendto(b"")` returns without sending (from memory), so the case is a silent upstream, not an empty reply.
- `test_hostile.py:116-124`: only `arcount` is varied; `ancount`/`nscount` in the sum are unpinned.
- `test_hostile.py:279-303`: retry after a stale connection is pinned; "a fresh connection that fails is not retried" is not.
- `dnswire._MAX_HOPS`: 100 passes and 200 fails; the 127/128 edge is unpinned. `\DDD` and dangling-escape errors in `name_to_labels` have no test.
- `pfsense_dot._decode`: whitespace stripping of base64 has no test (pfSense writes one line).
- `pfb_dns_proxy.bind`: TCP bound then UDP refused (the close of the TCP socket) has no test.
- `parse_hostport`: port 0 and an empty host are not tested; `parse_args` exit on a bad `--upstream` is not tested; `--timeout` reaching `Frontend` is not tested; `_task_done` logging is not tested.
- `_chase_cname`: an unparseable chase reply (SERVFAIL path) has no test.
- `unbound_shim`: negative `rrsets` index, `qname_list` on non-UTF-8, `qclass_str`, PKT_RD/CD/TC/AD mapping, RRSIG before its covered set, minimum TTL are unpinned.
- `FakeUnbound.answer` (`frontend_helpers.py:112-122`) answers NXDOMAIN, without SOA, for a name that exists with another type; real Unbound gives NODATA with SOA.
- `FakeAuthoritative._serve`: an exception in `answer()` ends the thread silently; later tests then time out.
- `FakeProxyUpstream.__aexit__` awaits `wait_closed()`; on Python 3.12+ that waits for open connections (project pins 3.11).
- `test_connection_limits.py:221-242`: no `try/finally`, so a failure leaves the frontend unstopped.
- Linux-only assumptions: source addresses `127.0.0.5-9`, `/proc`, `nobody`, `203.0.113.9` unbindable (false with `ip_nonlocal_bind=1`).
- `AF_UNIX` path limit: `tmp_path / "observer.sock"` and `conf_dir / pfb_upstream.sock` are absolute; a long `TMPDIR` or `--basetemp` breaks them.
- `test_unbound_shim.py:334`: `module.CWD == str(tmp_path)` fails when the temp path contains a symlink.
- Rootless or user-namespaced Docker: the container's root cannot write the proxy's `0600` socket, so the signature tests end in "STUCK".
- `_run_unbound`: if `LogTail(name)` raises, the container and the authoritative thread are left running.
- `test_integration_unbound.py`: `zone` and `verdicts` of the module-scoped fake grow with every test.

## 2. The walk

### Behaviours (production code)

- `pfb_dns_proxy.resolve` (`:327-382`): header drop, opcode bypass, question-count and RR-count FORMERR, parse FORMERR, no-module relay, module NEW/MODDONE, relay identity, SERVFAIL fallbacks. Each branch has a failing test (`test_frontend_e2e.py`, `test_hostile.py`, `test_no_module.py`), with the exceptions in candidates 14 and the closing row. Sound otherwise.
- `_chase_cname` (`:384-404`): chase, EDNS/DO copy, baked fallback, restart guard all pinned in `test_safesearch.py`; unparseable reply not. Candidate 19 noticed here.
- `_send`, `_error`, `_answer` (`:245-260`, `:406-418`): callback kind and rcode pinned; flag details are candidate 14.
- `_upstream_report`, `relay_upstream_response`, `serve_observer` (`:267-291`, `:420-456`): validation table, caps at the limit, one warning, socket mode, stale socket, non-socket kept, removal on stop: pinned. Candidate 16.
- UDP path (`_UdpServer`, `_forward_udp`, `_ReplyCatcher`): cap and drop, id filter, descriptor exhaustion, timeout pinned; release of the cap is candidate 3; refused-port fast path is not timed (only its result).
- TCP/DoT path (`_tcp_client`, `_turn_away`, `_TcpUpstream`): cap before handshake, slot held during handshake, idle and handshake timeouts, reset-before-handler, slow reader, reuse and reopen pinned; upstream failure is candidate 5.
- `bind`, `bind_all`, `serve`, `main`: skip-and-continue, exit 1 with exact lines, DoT off on bad config, order bind -> drop -> boot pinned; IPv6 is candidate 4; boot failure is candidate 15.
- `lookup_user`, `drop_privileges`: unknown and empty user, each refused call, call order pinned with mocks; real drop is candidates 1 and 2.
- `boot`, `shutdown`, `ensure_stderr_sink`: stderr restore on shutdown pinned; candidate 17.
- `dnswire.py`: codec against hand-built bytes, every truncation, pointer rules, name limits, text RRs. Sound; edges in the closing row.
- `proxyv2.py`: four hand-computed vectors, family mismatch, bad host. Sound.
- `pfsense_dot.py`: settings table, CA chain, loop, errors naming the file, private temp files removed on success and failure, passphrase refusal in a real child. Sound.
- `unbound_shim.py`: injected names against the module's own list and the repo stub, install/uninstall restore, rrset layout. Sound; unpinned accessors in the closing row.
- `pfb_upstream_observer.py`: report shape, pass-through states, shared socket name pinned; candidate 6.

### Test code

- `conftest.py`: `module_dir`, `booted` and variants. Teardown order with `monkeypatch` is candidate 7. `certificate` is module-scoped and uses the `openssl` CLI (fails, not skips, when absent).
- `hang_guard.py`: candidate 11.
- `frontend_constants.py`: `LogFeed.wait_for` bounded at 10 s, reports what it saw. Sound.
- `frontend_helpers.py`: `FakeUnbound`, `FakeAuthoritative`, `FakeProxyUpstream`, exchanges, `running_proxy`. Candidates 5, 10; stand-in differences in the closing row.
- `dot_helpers.py`: `free_port` is candidate 8; the rest sound.
- `test_frontend_e2e.py`: assertions can fail and fail for the named reason, apart from candidate 7's leak.
- `test_hostile.py`: candidates 3, 9; nested pytest run for the alarm is sound for what it claims.
- `test_connection_limits.py`: barriers through `WatchedFrontend.finished` are sound; candidate 9(b). The traceback predicate has its own non-vacuity tests.
- `test_dot.py`, `test_listen_errors.py`: candidate 8; otherwise sound, exact stderr lines.
- `test_no_module.py`: sound; uses `running_proxy` (candidate 10).
- `test_privilege_drop.py`: candidates 1, 2, 12.
- `test_safesearch.py`: `cache_calls` writes to `builtins` and relies on `uninstall()` to restore; read and confirmed (`unbound_shim.py:469-474`). Sound.
- `test_upstream_observer.py`: candidates 6, 7, 16.
- `test_unbound_shim.py`: sound.
- `test_integration_unbound.py`, `test_unbound_clause_shape.py`: absence assertions are bounded by a sentinel or barrier query, which is sound. Candidate 13. Not run (assumed: Unbound's behaviour in the image).
- `tests/skip-allowlist.txt`, `scripts/check_skip_allowlist.py`, `.github/workflows/test.yml`: candidate 1.

### CLI (what a person operates)

- Exit status and stderr for no address bound, unknown user, refused drop, DoT off: pinned with exact text in-process and in a real child.
- Boot failure output: candidate 15.

## 3. Outside my area

- Candidate 19 (chase EDNS size and TC handling) is the only mechanism noted outside the area.
- Unease only: `socket.create_server` sets `IPV6_V6ONLY` on the TCP listener while the hand-made UDP v6 socket keeps the platform default.

## Not checked

- Nothing was run: no test, no mutation, no Docker container.
- The PHP side (`pfblockerng.inc` launch line apart), the rc script, the UI pages and `tests/php` / `tests/smoke` were not reviewed.
- Whether any CI lane runs `tests/dns_proxy` as root was checked only in `.github/workflows/test.yml`.
- The asyncio 3.11 empty-datagram behaviour and the pytest teardown order behind candidate 7 rest on memory.
