# Test soundness — run A

Pre-walk used: [Prewalk test-soundness](t3-thread://v2/b432a8c5-0413-4028-8c04-7d343097874c/thread:delegated-task:command%3Amcp%3Abe764d3f-a40a-4677-bfa8-b963457b4ca8%3Adelegate-task%3A0c2c76ba-a416-47ac-8311-420a4bbd8ed7), file `out8-grok/A/prewalk-test-soundness.md`. Its list was a head start. Several of its leads do not survive the code (called out in the inventory).

Scope read: every file under `tests/dns_proxy/` and the Python proxy it drives, plus `pyproject.toml` `[tool.pytest.ini_options]`, `.github/workflows/test.yml` pytest job, `tests/skip-allowlist.txt`, `scripts/check_skip_allowlist.py`, and the installer lines that stage `pfb_upstream_observer.py`. Default run is `uv run pytest` with `addopts = "-v --ignore=tests/smoke --durations=25 -n auto"` (`pyproject.toml:112`) on `ubuntu-latest` as a non-root user (`.github/workflows/test.yml` job `test`, `uv sync --locked --group dev` then `uv run pytest`). `pytest-timeout` is not in that group.

Checked on this machine, not assumed: a second `socket.create_server` on the same `127.0.0.2` port fails with `EADDRINUSE` even though `create_server` sets `SO_REUSEADDR`; UDP can still bind that port; `ITIMER_REAL` is cleared across `subprocess` (child timer `(0.0, 0.0)`, handler `SIG_DFL`). pytest 9.1.1 truncates `tmp_path` directory names to 30 characters (`_pytest/tmpdir.py` `_mk_tmp`), so the absolute Unix-socket paths in the observer tests stay under `sun_path` (108 on Linux).

## Candidates

### 1. Two root-only skips are not on the allowlist, so CI's skip gate fails

- Reach: `default`. Confidence: `sure`.
- Where: `tests/dns_proxy/test_privilege_drop.py:254` (`NEEDS_ROOT` at line 34); `tests/skip-allowlist.txt:80`; `scripts/check_skip_allowlist.py:191`.
- What is wrong: `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir` is parametrized `nobody` and `root` and skipped when `os.geteuid() != 0`. The sibling `test_the_real_process_serves_as_the_named_user...` is allowlisted for both parameters. These two ids are not.
- Scenario: the pytest job on `ubuntu-latest` runs `uv run pytest` as `runner`, not root. Both parameters skip. The next step runs `check_skip_allowlist.py` on the JUnit report and exits 1 for any skip id not in the file. An allowlisted id that does not appear is only an info line, so the two listed skips are fine; the two missing ones are not.
- Consequence: the skip-allowlist gate goes red. That is a failure that is not a defect in the proxy. The tests that would actually drop privileges never run in CI, which is the same policy as the allowlisted pair, but the gate treats the new skips as unexpected.
- Ids the gate will print: `pytest:tests.dns_proxy.test_privilege_drop::test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody]` and `[root]`.

### 2. Two modules build one Docker tag at the same time under `-n auto`

- Reach: `default`. Confidence: `likely`.
- Where: `tests/dns_proxy/test_integration_unbound.py:43` (`IMAGE`), `:174-180`; `tests/dns_proxy/test_unbound_clause_shape.py:82-88`.
- What is wrong: both files do check-then-act on the same tag `pfb-dns-frontend-unbound:trixie-py`: `docker image inspect`, and if that fails, `docker build -t` that tag. Nothing serializes the workers.
- Scenario: a fresh GitHub runner has no such image. `pytest -n auto` (the default addopts) puts the two modules on different workers. Both see inspect fail and both build. The daemon is then building one tag from two clients.
- Consequence: one build returns non-zero, or the tag is left half-written, and the test fails with "cannot build the Unbound test image" or a later `unbound` that will not start. That is a failure that is not a defect in the proxy. It happens on a cold runner, which is the CI default, not only on a retry.

### 3. `free_port` gives the port back before anything binds it

- Reach: `default`. Confidence: `suspicion`.
- Where: `tests/dns_proxy/dot_helpers.py:23`; `tests/dns_proxy/test_integration_unbound.py:149` (`_free_port`, same pattern); callers at `test_integration_unbound.py:183` (Unbound `--network host`), `:360` and `:419` (DoT `tlsport`), `test_dot.py:222`, `test_no_module.py:311`, `test_privilege_drop.py:59`, `:213`, `:260`.
- What is wrong: the helper binds `127.0.0.1:0`, closes the socket, and returns the number. The real listener binds later. Under `-n auto` other workers are binding the same loopback at the same time, and the kernel recycles ephemeral ports.
- Scenario: Unbound in the integration fixture is published with `--network host` onto that port. Or a test treats the port as "nothing is listening" (`test_no_module.py:311`, the privilege-drop upstream). Or DoT is configured to that port and something else holds it, so `bind_all` skips the address.
- Consequence: intermittent "cannot start Unbound", a DoT listener that is missing so the unpack of `(plain, dot)` fails, or a SERVFAIL assertion that sees another test's reply. A failure that is not a defect, and it comes and goes. What would settle it: how often `EADDRINUSE` shows up in a `-n auto` run of just these two modules on a busy host.

### 4. Assertions and deadlines are wall-clock, and `perf_counter` includes time the process was not running

- Reach: `default`. Confidence: `likely`.
- Where: `tests/dns_proxy/test_hostile.py:38` (`SLOW = 0.05`), `:89-93`, `:113`; `:363` (`timeout=0.3` on the success path in `_asked_over_udp`); `:155` (`timeout=0.3` on the flood).
- What is wrong: `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds` and `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed` require the measured interval to be `< 0.05`. The clock is `time.perf_counter`, which advances while the worker is descheduled. `_asked_over_udp` gives the proxy 0.3 s to accept a reply that the scripted peer sends immediately; if the worker does not run the handler in that window the proxy returns SERVFAIL.
- Scenario: `-n auto` plus the Docker builds in candidate 2 stall a worker for more than 50 ms inside the pointer parse, or for more than 300 ms between the UDP send and the reply being read. The pointer test fails the `< SLOW` assert. `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives` sees rcode 2 instead of the genuine address.
- Consequence: a failure that is not a defect, and it shows up when the machine is busy, which is when CI is also building the Unbound image. The 0.05 s tests that only parse do not wait on the network; they still lose if the process is not scheduled. What would settle it: run those three tests under `stress-ng` or beside `docker build` and see the assert fire.

### 5. A fixed sleep is the only barrier for "the close arrived" and for "nothing else arrived"

- Reach: `default`. Confidence: `likely`.
- Where: `tests/dns_proxy/test_hostile.py:167` and `:292`.
- What is wrong: `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once` reads the first reply and then `await asyncio.sleep(0.1)` with the comment "let the upstream's close arrive", then sends the second query and asserts two PROXY headers. Nothing waits on the upstream handler finishing or on the client seeing EOF. `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line` waits until 4 replies exist (`while` + `sleep(0.01)`, no deadline of its own) and then `sleep(0.3)` so that "the dropped six must not trickle in late".
- Scenario: the upstream `finally: writer.close()` has not been processed when the second query is written, so both queries share one connection and `connections == 1`. Or a fifth datagram is delivered after the 0.3 s sleep, and the test has already counted four. Or fewer than four replies ever come: the `while` loops until `hang_guard` (60 s) and the failure text is `test exceeded 60 s: hung?`.
- Consequence: a failure that is not a defect when the close is slow; a pass that should be a failure when a late reply lands outside the window; and, when the four SERVFAILs never show up, a failure message that does not say the reply count. The flood test's own `timeout=0.3` is also the product deadline those four replies come from, so the same stall stretches both.

### 6. The Unbound container is detached, and teardown drops the rest of the cleanup when `docker rm` times out

- Reach: `supported`. Confidence: `sure` (the control flow); the timeout itself is what has to happen for the skip.
- Where: `tests/dns_proxy/test_integration_unbound.py:189-203`; `LogTail.close` at `:134-137`; `_docker` timeout default 120 s at `:140`. Same `finally` shape in `test_unbound_clause_shape.py:103-105`.
- What is wrong: `docker run -d --rm` is not a child of the test. Removal is only the `finally`. `_docker("rm", "-f", name)` uses `subprocess.run(..., timeout=120)`. `TimeoutExpired` propagates out of the `finally` before `tail.close()` and `authoritative.close()`. `LogTail.close` then `wait()`s and `join()`s with no timeout. `FakeAuthoritative.close` `join()`s its thread with no timeout. `hang_guard` does not wrap module-scoped fixtures (`hang_guard.py:4-5`), and both Unbound fixtures are module-scoped.
- Scenario: `docker rm` takes longer than 120 s, or the test process is killed (job `timeout-minutes: 20`, or SIGKILL) before the `finally`. The `docker logs -f` process and the authoritative thread are left if rm raised. The container keeps the host port (`--network host`) until something else stops it. A `docker logs -f` that does not die on `kill()` blocks `wait()` for the rest of the job, and the 60 s alarm is not running during module teardown.
- Consequence: a container and a thread left behind, and the next run in the same job can fail candidate 3's port bind because the leaked Unbound still holds it. On a developer machine the container survives the pytest process. `--rm` removes the container only when the container exits, which the killed test does not cause.

### 7. The integration image installs whatever `unbound` Debian trixie has today

- Reach: `default` the day the mirror moves. Confidence: `likely`.
- Where: `tests/dns_proxy/test_integration_unbound.py:44-47` (`apt-get install -y unbound python3-unbound`, no version); the comment at `:504` says the signatures were pinned on Unbound 1.26.1. `test_unbound_clause_shape.py:135` asserts the loopback socket set is exactly the eight expected tuples.
- What is wrong: the oracle for log lines (`{client} {name} A IN`), for "Unbound hides RA/AA/EDE", and for the exact `/proc/net` socket set is the package the mirror serves at build time. `_sockets` (`test_unbound_clause_shape.py:61-76`) keeps every UDP socket bound to loopback, not only listening sockets, and then requires set equality.
- Scenario: trixie publishes an Unbound that logs queries in a different shape, forwards an EDE the test says is stripped, or opens one extra loopback UDP socket.
- Consequence: `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound`, the log-line waits, `test_unbound_hides_the_upstream_signals...`, or `test_with_our_clause_unbound_holds_only_loopback_5353_and_5354` fail with no change in this tree. A failure that is not a defect in the PR. What would settle it: the `unbound` version `docker run` actually prints, against 1.26.1.

### 8. `conftest.py` puts the proxy directory on `sys.path` for the rest of the process

- Reach: `latent`. Confidence: `sure` (the insert is not undone).
- Where: `tests/dns_proxy/conftest.py:17`.
- What is wrong: `sys.path.insert(0, str(PROTO_DIR))` runs at import and is never removed. Collection of this directory (the default suite collects `tests/`) changes import order for every later test in that worker.
- Scenario: a later test, or a plugin, does `import dnswire`, `proxyv2`, `unbound_shim`, `pfsense_dot`, or `pfb_dns_proxy`. It gets this tree, not whatever else has that name. Nothing else in the suite imports those names today.
- Consequence: a pass or a failure about the wrong module, in a test that never opted into the proxy. Nothing prevents it; nothing does it yet.

### 9. `FakeUnbound.answer` indexes `questions[0]`

- Reach: `latent`. Confidence: `sure` (the index); no current test sends it a packet with no question.
- Where: `tests/dns_proxy/frontend_helpers.py:115-116`. Same assumption in `TargetTroubles.answer` / `__call__` (`test_safesearch.py:69-76`) and in `FakeAuthoritative._serve` via `unbound.answer`.
- What is wrong: a packet with an empty question section raises `IndexError`. Unbound answers that with FORMERR (or drops it). The proxy tests that build header-only and truncated packets reject them in the proxy before forward, so they never touch this line.
- Scenario: a test, or a proxy path, forwards a notify or a header-only query at `FakeUnbound` or at `FakeAuthoritative`. The stand-in raises. The authoritative thread in the module-scoped fixture dies on that exception (`_serve` has no handler), and later tests in the module hang until `LogTail.wait_for` or `hang_guard`.
- Consequence: an error that is not the defect under test, and, for the shared authoritative, every later test in that worker fails too. What would settle it: whether any current call passes a packet `dnswire.parse` accepts with `questions == []`. I did not find one.

### 10. The privilege-drop temp directory is created before the `try` that deletes it

- Reach: `latent`. Confidence: `sure`.
- Where: `tests/dns_proxy/test_privilege_drop.py:211-214` (`_module_dir_for_any_user` / `Popen`) and the `try` at `:217`; `rmtree(..., ignore_errors=True)` at `:244`.
- What is wrong: `tempfile.mkdtemp` makes a `0777` directory with copies of the shipped modules. `Popen` is outside the `try`. `rmtree` swallows errors.
- Scenario: `Popen` raises (`FileNotFoundError` on the interpreter path), or `rmtree` fails because a file is busy. The directory stays under the system temp, mode `0777`.
- Consequence: a directory left behind. The passing path does delete it when `rmtree` succeeds. The root-only tests that hit this are skipped in CI (candidate 1), so the leak is on a root run whose `Popen` fails, or whose cleanup fails.

### 11. "Two clients at once" never checks that both queries were in flight

- Reach: `default`. Confidence: `suspicion`.
- Where: `tests/dns_proxy/test_integration_unbound.py:218` (`AUTHORITATIVE_DELAY = 0.3`), `:453` `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer`; `FakeAuthoritative` delay at `frontend_helpers.py:156-159`.
- What is wrong: the test's name and docstring say the two clients ask at the same moment. The setup delays each authoritative reply by 0.3 s and sends both queries before reading. It never records that both were outstanding together. `FakeAuthoritative._serve` handles one datagram per loop and starts a timer. If that thread stalls for more than 0.3 s between the two `recvfrom`s, the first reply is sent before the second query is read.
- Scenario: the worker is busy (candidates 2 and 4). The two queries are answered one after the other. Each client still gets the answer the assertions check (filtered client the VIP, bypassed client Unbound's CNAME). The test passes.
- Consequence: a pass when the situation the test names was not created. The bug it is about (one shared resolution handed to the wrong client) can be absent from the run. What would settle it: a counter on the authoritative of the maximum number of timers alive, asserted `>= 2` for a round.

### Closing row (mechanism, no separate verdict beyond "left messy" or "message is weak")

- `conftest.py` `booted`: `boot()` is outside the `try` that calls `shutdown`. `boot()` itself uninstalls the shim if `init_standard` raises. An exception on the `monkeypatch.setattr(module, "pfb_log", ...)` between those two leaves the shim installed (`_saved is not None`), and the next `boot` raises `RuntimeError`. The setattr is a lambda; it does not fail in practice.
- `running_proxy` (`frontend_helpers.py:336-349`) stops reading stderr once the listen line matches. A child that writes more than the pipe buffer during the test blocks in the log write. The `finally` still kills it. Current callers (`--no-module`, one query) do not log that much. The `assert port is not None` is inside the `try`, so a proxy that never listens is killed; the pre-walk's "child left running" does not match the `finally`.
- `LogTail._pump` has no handler around the stdout iteration. A decode error ends the thread, and `wait_for` then raises `AssertionError` with the lines it saw. That message does name what it saw.

## Outside my lens

- `serve` catches `BaseException` (`pfb_dns_proxy.py:737`). I only followed it far enough to see that it re-raises, which is what keeps `pytest.fail` from becoming a pass. I did not review what else that handler swallows.

## Not checked

- The suite was not executed (no docker daemon run, no root run, no pytest process).
- IPv6 proxy-protocol vectors in `test_proxyv2.py` were not recomputed.
- Expected numbers in `test_unbound_shim.py` below the registry, constant, and stderr tests were not each recomputed.
- Unbound 1.26.1's actual query-log format and whether it opens extra loopback UDP sockets were not read from Unbound's source; candidate 7 rests on the Dockerfile being unpinned and on the assertions being exact.
- LibreSSL `openssl req -addext` was not run.
- A `TMPDIR` long enough that even a 30-character tmp name overflows `sun_path` was not constructed.
- `pfb_unbound.py`'s operate state machine was not read in full; the e2e stand-ins were checked against the fields they set and the rcode the proxy returned in the test, not against every branch of the module.
