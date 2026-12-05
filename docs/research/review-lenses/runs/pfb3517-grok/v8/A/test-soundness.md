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

## Inventory

Obligations: (1) setup is the situation the test names (2) stand-in matches what the code relies on (3) same verdict every run (4) same verdict everywhere this project runs tests (5) tests do not affect each other (6) cleanup on every exit (7) the test's own logic (8) a failure says what went wrong.

Shared environment for every test in this directory: autouse `hang_guard` (function scope, `SIGALRM` / `ITIMER_REAL`, restored in `finally`, default 60 s). It does not cover module-scoped fixtures. It does not survive into child processes (measured). `pytest-timeout` is not installed in the dev group, so it does not also own `SIGALRM` on the CI unit run.

### `conftest.py`

`module_dir` — claims a `/var/unbound`-shaped dir of the shipped modules. Actually: symlinks `pfb_unbound.py` and `pfb_dnsbl_regex_rules.py` at `SHIPPED_DIR` (absolute), writes one feed line, a manifest, and `INI`. (1) holds: the symlink target is the tree's shipped file, byte-identical by symlink. (2) n/a. (3)(4) holds: no clock, no port; symlink works on the Linux CI. (5)(6) holds: pytest `tmp_path` removes the dir, symlinks included. (7)(8) holds.

`booted` — claims the real module, logs captured in `LogFeed`. Actually: `chdir` to `module_dir`, registers the current stderr for restore, `boot()`, then replaces `pfb_log`. `finally` calls `shutdown`, which `deinit`s, `uninstall`s builtins / `sys.modules` / the shim's path insert, and puts stderr back. monkeypatch then restores cwd and stderr. (1) holds. (2) the log stand-in is the real `pfb_log` slot; `LogFeed.append` notifies under the same lock `wait_for` uses, timeout 10 s, `AssertionError` includes the lines seen. (3)(4) holds for this fixture. (5) holds: `uninstall` clears `callbacks` and restores builtins. (6) holds on the yield path and on `init_standard` failure (boot uninstalls). The gap between boot and the `try` is the closing row. (7)(8) holds.

`safesearch_csv` / `ss_booted`, `bypass_list` / `gp_booted`, `forwarding_ini` / `fwd_booted` — claim ini or `pfb_py_ss.txt` is in place before `init_standard`. Actually: each writer fixture depends only on `module_dir`; the `*_booted` fixture requests the writer before `booted`. pytest sets fixture arguments up in request order, so the file exists before `boot`. `INI` begins with `[MAIN]\n`, so `replace("[MAIN]\n", ..., 1)` is not a no-op. `Path.write_text(text, "utf-8")` passes encoding in the second positional (pathlib, Python 3.11); the pre-walk's "mode slot" does not apply. (1) holds. (5) holds: the ini lives in that test's `tmp_path`. (6)(7)(8) holds.

`certificate` — module scope, one openssl self-signed cert per test module. (1) holds: PEM bytes, SAN localhost and 127.0.0.1. (4) holds on the CI image (OpenSSL, `-addext`); not checked against LibreSSL. (6) holds: `tmp_path_factory` dir, and the alarm does not cover this fixture; openssl has its own `timeout=60`. Missing openssl fails the test (`pytest.fail`), it does not skip. That matches the file's contract.

`sys.path.insert` — candidate 8. Not a fixture teardown. (5)(6) do not hold for the process.

### `hang_guard.py`

Claims a hung test fails with a message instead of stalling the run. (1) holds for a test body and its function-scoped fixtures: the handler raises `TimeoutError` with the limit in the text. (3) the limit is wall time, so a slow test fails the guard; that is what it is for, and the message names the limit. (4) POSIX only, which is the CI platform. (5) holds: previous handler and a disarmed timer are restored in `finally`. (6) holds for the timer. Not covered: module-scoped setup (documented), and a `TimeoutError` raised by the alarm can be caught by a test's `except TimeoutError` and reported as something else (`_until_closed` in `test_connection_limits.py` would say "the server left the connection open"). That is a confusing message if a test is actually stuck inside that wait, not a false pass.

`test_a_hung_test_is_failed_by_the_alarm` — claims a nested pytest of `while True: pass` fails with `test exceeded 1 s` on stdout. Setup clears addopts (`-o addopts=`), sets `PFB_TEST_TIMEOUT=1`, puts this directory on `PYTHONPATH`, cwd is `tmp_path` (outside the repo, so the repo `pyproject` is not picked up). (1) holds. (3) the child replaces its own timer when the fixture starts; the parent timer is not inherited (measured). (7) holds: return code 1 and the message. (8) holds if pytest prints the exception to stdout, which `-q` still does for a failure. I did not run it.

### `frontend_constants.py`

`INI`, `SAFESEARCH_CSV`, `GP_BYPASS_INI`, `BYPASSED_CLIENT` — plain text the module's loader reads. (1) holds against the keys named in the comments (`[MAIN]`, `[GP_Bypass_List]`, csv columns). `LogFeed` — (3) the wait is a condition, not a sleep; timeout raises with the contents. (7) holds. `list` methods other than `append` do not notify; the only writer is the `pfb_log` lambda, which calls `append`.

### `frontend_helpers.py`

`build_query` — one question, optional OPT. (7) holds: it goes through `dnswire.encode`, and the dnswire tests check that codec against hand-built bytes.

`FakeUnbound` — candidate 9 for zero questions. For a one-question query: missing name is NXDOMAIN (rcode 3) with RA and the query's RD; a present key, including `[]`, is NOERROR. That matches how `AUTHORITATIVE` distinguishes NODATA (`[]`) from NXDOMAIN (absent). It does not echo OPT, does not set TC, and does not speak TCP by itself. Tests that say "byte for byte" compare the proxy's relay to this object's bytes, so they are consistent with the stand-in. They are not a claim that the bytes are Unbound's. (2) holds for the relay tests; does not hold for "this is Unbound" (the integration file exists because of that).

`FakeAuthoritative` — UDP only, `recvfrom(4096)`, daemon thread, delay via `threading.Timer`. (6) `close` wakes the thread, joins, cancels timers. Join has no timeout (candidate 6 when called from the module fixture). An exception in `_serve` kills the thread and does not restart it (candidate 9). (3) the delay is the point of `slow_authoritative`; it is restored in that fixture's `finally`.

`FakeProxyUpstream` — TCP `start_server` on port 0, then UDP bound to that same port number. Measured: TCP-then-UDP on one port works. The gap between the two binds is the same race as candidate 3, narrower. `__aexit__` closes UDP and TCP and `wait_closed`. A short datagram makes `split_proxy_header` / `answer` throw inside `datagram_received`; asyncio logs it and the client waits until `WATCHDOG`. Current tests send normal queries. `_AnswersOnceThenCloses` closes after one reply immediately, not after an idle timeout; the test then sleeps (candidate 5). The stand-in is "peer closed", which is what the reopen assertion needs; the word "idle" is the name, not the setup.

`udp_exchange` / `tcp_exchange` / `udp_concurrent` / `tcp_concurrent` — loopback, `WATCHDOG` on the wait, transports closed in `finally`. `udp_concurrent` really does send every datagram before the first `await` of the replies. The comment that the first is on the wire before the second starts is stronger than UDP guarantees across two sockets; `test_two_clients` does not assert order, it asserts each client's answer (candidate 11). (6) holds for the sockets. (8) a stuck exchange is `TimeoutError` from `wait_for`, which names the wait only as a timeout.

`running_proxy` — reads stderr until `listening on 127.0.0.1:(\d+)`, SIGTERM and expects status 0 on the success path, kill in `finally` on every other path. (1) holds for `--listen 127.0.0.1`. (6) holds, including the failed assert (it is inside the `try`). Pipe-buffer note is in the closing row. The non-daemon `threading.Timer` is cancelled in `finally`.

### `dot_helpers.py`

`free_port` — candidate 3. `make_certificate` — openssl, fail not skip, files under the directory the caller passes (`tmp_path` or the module-scoped factory). (4) `-addext` and `-pkeyopt ec_paramgen_curve:prime256v1` need OpenSSL 1.1.1+; CI is that. (6) the caller owns the directory. `config_xml` / `cert_element` / `ca_element` — string XML. (7) holds: omitted elements are omitted, `tlsport` is interpolated as given. `dot_exchange` / `open_dot` — trust the test PEM only, `server_hostname="localhost"`, `WATCHDOG`. (6) `writer.close()` without `wait_closed`; the socket becomes the kernel's problem (TIME_WAIT). Not a leftover file.

### `test_dnswire.py`

Every test is in-process, no ports, no clock, no files. Hand-built packets are the oracle for `test_encode_query_matches_hand_built_bytes`, `test_parse_hand_built_query`, the compression-inside-rdata test, SRV, names, truncation, pointers, label length, counts. I checked the A/AAAA/CNAME/TXT/SOA expected rdata against the text (A `10.10.10.1`, AAAA `::1` as 15 zero bytes plus 1, TXT length byte `0x0b` for `hello world`, SOA five 32-bit integers). (7) holds for those. `test_response_round_trips_and_compresses_owner_names` builds the wire with `dnswire.encode` and then parses it: the pointer counts (`\xc0\x0c` four times, `\xc0\x10` present) and the expanded rdata are the independent checks; `encode(parse(wire)) == wire` is stability, not a second implementation. (1) holds for "truncation of this packet is rejected" (`range(len)` excludes the full packet, so a full valid packet is not required to fail). (3)(4)(5)(6) hold. (8) `pytest.raises(WireError)` without `match` on the truncation loop says only `WireError`; the pointer tests that pass `match=` name the reason.

Tests: `test_encode_query_matches_hand_built_bytes`, `test_parse_hand_built_query`, `test_response_round_trips_and_compresses_owner_names`, `test_parse_expands_compression_pointers_inside_rdata`, `test_parse_keeps_rdata_of_types_that_may_not_be_compressed`, `test_parse_ignores_bytes_after_the_last_record`, `test_names_round_trip_escaped_labels`, `test_opt_record_marks_edns_and_carries_the_do_bit`, `test_rr_from_text_builds_the_wire_rdata`, `test_rr_from_text_rejects_what_it_cannot_encode`, `test_every_truncation_of_a_valid_response_is_rejected`, `test_pointer_to_itself_is_rejected`, `test_forward_pointer_is_rejected`, `test_two_pointers_aimed_at_each_other_are_rejected`, `test_truncated_pointer_is_rejected`, `test_label_longer_than_63_or_reserved_type_is_rejected`, `test_encoding_a_label_longer_than_63_is_rejected`, `test_name_of_255_octets_is_accepted_and_256_is_not`, `test_empty_label_in_the_middle_of_a_name_is_rejected`, `test_question_count_zero_parses_to_no_questions`, `test_header_counts_larger_than_the_packet_are_rejected_before_parsing`, `test_header_shorter_than_twelve_bytes_is_rejected`, `test_rdlength_beyond_the_packet_is_rejected`, `test_name_inside_rdata_that_runs_past_rdlength_is_rejected`.

### `test_proxyv2.py`

Hand-computed v2 headers. I checked `IPV4_UDP` and `IPV4_TCP`: signature, version/command `0x21`, family+protocol `0x12` / `0x11`, length 12, addresses `192.0.2.10` / `192.0.2.1` and `203.0.113.5` / `198.51.100.1`, ports 54321 (`0xD431`) and 40000 (`0x9C40`). (1)(7) hold for those two. IPv6 vectors were not recomputed byte by byte (not checked, below). No ports, no cleanup. (8) the mismatch assert shows both byte strings.

Tests: `test_signature_constant`, `test_ipv4_udp`, `test_ipv4_tcp`, `test_ipv6_udp`, `test_ipv6_tcp`, `test_length_field_counts_everything_after_the_fixed_16_bytes`, `test_mixed_address_families_are_rejected`, `test_non_address_host_is_rejected`.

### `test_frontend_e2e.py`

In-process `Frontend.resolve` or `serve` against `FakeUnbound` / `FakeProxyUpstream`, module from `booted`. `operate` replacements set `ext_state` / `return_rcode` / raise, and return `True`, which is the shape `operate` uses; the asserted rcode is what the proxy produced, so a wrong stand-in shape fails the test rather than passing it. `monkeypatch.setitem(shim.callbacks, ...)` restores the dict. `test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing` replaces `logging.root.handlers` and monkeypatch puts the original list back; `basicConfig` without `level=` does not change the root level (CPython 3.13 `logging.basicConfig`, same structure on 3.11). `parse_args` defaults are argparse defaults, not the environment. `test_udp_query_unanswered_by_unbound_gets_servfail` uses `timeout=0.05` against a silent upstream: slowness still yields SERVFAIL, it does not flip the verdict. (3) holds for these except where they call `running_proxy` or bind port 0 (candidate 3, narrow). (5)(6) hold via `booted` and `finally: frontend.stop()`.

`test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down` asserts `sys.modules["pfb_unbound"]` is back to the previous object after `serve` returns. That checks `uninstall`. Holds if `shutdown` runs, which `serve`'s `finally` does.

Tests: `test_blocked_name_gets_the_block_answer_and_never_reaches_unbound`, `test_blocked_aaaa_gets_the_ipv6_block_address`, `test_blocked_type_without_an_address_gets_nodata_with_soa`, `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns`, `test_block_is_logged_with_the_feed_and_the_client_address`, `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback`, `test_python_control_txt_answer_round_trips_through_the_codec`, `test_allowed_name_is_forwarded_and_the_reply_relayed_byte_for_byte`, `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ`, `test_forwarded_reply_is_logged_against_the_client_not_the_proxy`, `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer`, `test_cname_chain_to_an_allowed_name_is_relayed_unchanged`, `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound`, `test_header_only_query_without_a_question_gets_formerr`, `test_query_with_a_broken_question_gets_formerr`, `test_packets_that_are_not_queries_are_dropped`, `test_unbound_not_answering_gives_servfail`, `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused`, `test_unparseable_unbound_reply_gives_servfail`, `test_module_exception_gives_servfail`, `test_module_error_state_gives_servfail`, `test_restart_next_without_a_planted_cname_referral_gives_servfail`, `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records`, `test_finished_without_any_message_is_servfail`, `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback`, `test_proxy_endpoints_share_one_family_and_drop_scope_ids`, `test_shutdown_gives_back_the_stderr_init_standard_replaced`, `test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing`, `test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage`, `test_cli_defaults_match_the_documented_contract`, `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header`, `test_tcp_client_connection_reuses_one_upstream_connection_and_header`, `test_udp_query_unanswered_by_unbound_gets_servfail`, `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down`.

### `test_safesearch.py`

Same `booted` / `FakeUnbound` pattern. `TargetTroubles` appends the query once on the silent path and once via `answer` otherwise; no double-append. `cache_calls` overwrites `builtins.storeQueryInCache` after `install` has saved the previous values. `shutdown` → `uninstall` writes those saved values back, so the recorder does not outlive the test. The fixture requests `ss_booted`, so teardown order is recorder fixture (no teardown) then `booted`'s `shutdown`. (5)(6) hold.

Tests: `test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address`, `test_the_www_variant_of_a_safesearch_name_is_redirected_too`, `test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one`, `test_the_chase_has_no_edns_when_the_client_has_none`, `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all`, `test_other_query_types_for_a_safesearch_name_are_relayed_untouched`, `test_a_target_the_dnsbl_blocks_gets_the_block_answer_for_the_safesearch_name`, `test_a_chase_without_an_address_gets_the_baked_address`, `test_aaaa_without_an_address_gets_the_baked_v6`, `test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname`, `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail`, `test_a_restart_with_nothing_planted_is_servfail_without_a_chase`, `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query`.

### `test_hostile.py`

Candidates 4 and 5. `test_a_hung_test...` is under `hang_guard` above. `drain_that_never_finishes_on_the_server_side` sleeps 3600 only when the writer's local port is the server port; production wraps that `drain` in `wait_for(..., TCP_IDLE_TIMEOUT)`, and the test sets that to 0.2, which is read as a global at the call (`pfb_dns_proxy.py:546`), so the patch is visible. monkeypatch restores `drain`. The sleep does not outlive a run that hits that `wait_for`. The test discards the return value and passes if the client observes EOF before `WATCHDOG`. (1) holds for "a client that stops being read is dropped". (8) a server that never closes fails as a watchdog timeout, not with "drain was not cancelled".

`out_of_descriptors` raises `OSError(errno.EMFILE, ...)` for `remote_addr == ("127.0.0.1", 9)` only. That is the errno the code's `OSError` handler is about. monkeypatch restores the method after `asyncio.run` returns. (2) holds for that one call. (5) holds.

`_ScriptedUnbound` sends the whole script from `datagram_received` before returning, so the "genuine after junk" test does not depend on a timer except the 0.3 s product timeout (candidate 4). The servfail parametrization sends one junk datagram and waits out that timeout; slowness does not flip it.

Other tests (`test_a_chain_of_100...`, the extra-records parametrization, truncated QR, qclass, 14-bit pointer) have no clock assert. The extra-records test's non-FORMERR branch only checks that some answer exists, not that it is the block address. That is a weak oracle; it is not an expected value computed wrong. (7) holds for what it actually asserts.

Tests: `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds`, `test_a_chain_of_100_compression_pointers_is_still_a_name`, `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed`, `test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr`, `test_a_truncated_packet_with_qr_set_is_dropped_not_answered_with_formerr`, `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line`, `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail`, `test_a_tcp_client_that_stops_reading_loses_its_connection`, `test_a_hung_test_is_failed_by_the_alarm_instead_of_stalling_the_run`, `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once`, `test_the_question_class_reaches_the_module`, `test_a_name_first_written_beyond_the_14_bit_pointer_range_is_never_a_pointer_target`, `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives`, `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout`.

### `test_connection_limits.py`

`TCP_IDLE_TIMEOUT` and `TLS_HANDSHAKE_TIMEOUT` are module globals read at the call, so the monkeypatch changes the wait the test is in. The tests then wait for the close (`_until_closed`) or for `finished` queue, not for a sleep of that duration. (1)(3) hold: a slow machine waits longer and still sees the close; it does not need the close to happen in 0.2 s of wall time beyond the product timeout itself. `WatchedFrontend` reports handler exit. `shim.log_warn` is the function `pfb_dns_proxy` calls (`import unbound_shim as shim`), so the patch is the one the cap path uses. `_ResetBeforeTheHandlerRan` returns `None` from `get_extra_info`, which is the branch at `pfb_dns_proxy.py:527` (peer already gone). (2) holds for that branch. Cap and handshake tests use port 0 and close writers in `finally`. (6) holds. `test_the_default_idle_timeout_is_30_seconds` and `test_the_default_handshake_deadline_is_10_seconds` compare the constants; they pass only if nobody mutated them first. The mutators use monkeypatch, which restores. (5) holds.

`test_a_dot_client_still_in_its_handshake_holds_a_slot` connects a bare TCP client, then a second TLS client. The handler adds itself to `_clients` before the first `await` (`start_tls`). The second connect is the next `await`, so the first handler runs and takes the slot first. (1) holds for that ordering on asyncio's ready queue. I am treating the accept-queue FIFO as what makes the bare connection the one that owns the slot; I did not run it.

Tests: `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working`, `test_a_new_overload_after_the_clients_drained_is_logged_again`, `test_the_default_idle_timeout_is_30_seconds`, `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout`, `test_the_tcp_cap_does_not_limit_udp`, `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot`, `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes`, `test_a_dot_client_still_in_its_handshake_holds_a_slot`, `test_the_default_handshake_deadline_is_10_seconds`, `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed`, `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served`, `test_the_traceback_predicate_flags_a_log_that_has_one`, `test_the_traceback_predicate_passes_a_log_without_one`.

The traceback predicate tests log a real `traceback.format_exc()` and assert the helper sees it, including `shim.log_err` which prints to `sys.__stderr__`. `capfd` redirects fd 2, which is what that file object writes. (1) holds. They do not prove a production except-path; they prove the helper is not blind. That is what their names say.

### `test_listen_errors.py`

`busy_port` holds TCP on `127.0.0.2` via `create_server` for the whole test (`with` / fixture). Production `bind` tries TCP first (`create_server`) and only then UDP, and on TCP failure closes both and raises `ListenError`. Measured: a second `create_server` on that address gets `EADDRINUSE` despite `SO_REUSEADDR`. UDP-only occupancy would not block `bind`; the fixture blocks TCP, which is the step that fails. (1) holds. `203.0.113.9` is not an address of a normal host; `os.strerror(EADDRNOTAVAIL)` is computed in the same process as the code under test, so the locale matches. The subprocess test compares the child's stderr to the parent's `os.strerror`; the child inherits the locale. (4) holds on ubuntu. A host that actually owns `203.0.113.9` would bind it and the "not an address" case would fail; nothing in CI assigns that address. `capfd` sees `shim.log_warn` because it prints to fd 2 before `boot` replaces `sys.stderr`. (8) the expected lines are the full stderr for the "nothing bound" tests. (6) the occupant socket is closed by the fixture. Port numbers are ephemeral, so candidate 3 applies to the specific port the rest of the machine might also want; the occupant holds it for the test's own bind, which is the point.

Tests: `test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served`, `test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list`, `test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served`, `test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners`, `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving`, `test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting`, `test_the_real_process_exits_1_with_one_line_per_address_when_none_can_be_bound`.

### `test_no_module.py`

`boots` stubs `boot` the same way as `quiet_boot`, chdir restored by monkeypatch. `free_port` for a dead upstream is candidate 3. `--no-module` does not call `boot`, so it does not need `/var/log/pfblockerng`. Observer socket checks use the relative name while cwd is the test's `module_dir` (`serve` chdirs). (6) `running_proxy` and `serve`'s `finally` hold. `test_the_real_process_starts_with_no_module_dir_forwards_and_stops_cleanly_on_sigterm` asserts the socket is absent during the run and that SIGTERM exits 0 (`running_proxy`'s success path).

Tests: `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module`, `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it`, `test_a_query_without_a_question_gets_formerr_and_never_reaches_unbound`, `test_a_response_packet_is_dropped_and_never_reaches_unbound`, `test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header`, `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header`, `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module`, `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module`, `test_no_module_is_off_unless_asked_for`, `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module`, `test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir`, `test_the_real_process_starts_with_no_module_dir_forwards_and_stops_cleanly_on_sigterm`.

### `test_dot.py`

`tlsport=8853` is text inside `config.xml` passed to `read_settings`. Nothing binds 8853. The pre-walk's xdist collision on 8853 does not exist. `/tmp/c.xml` is a CLI default string in `test_cli_dot_options_default_to_off_and_pfsenses_config_path`; `parse_args` does not open it. `free_port` at `test_serve_with_dot_answers_a_tls_client...` is candidate 3. `server_context` uses `TemporaryDirectory`, so the PEMs are gone when it returns, including when `load_cert_chain` raises (`pfsense_dot.py:102-114`). The spy tests monkeypatch `tempfile.tempdir` to a `tmp_path` subdir; that overrides the cache `gettempdir` already filled, and monkeypatch puts it back. (5)(6) hold. The encrypted-key process test kills the child in `finally` and reads stderr to EOF before `wait`. (6) holds. `start_new_session=True` so a prompt has no tty; the watchdog kills a prompt that blocks. (8) the assert message is the captured stderr.

Tests: `test_enabled_resolver_gives_its_port_certificate_and_key`, `test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port`, `test_the_ca_chain_follows_the_certificate_as_unbound_is_given_it`, `test_a_ca_chain_that_loops_or_breaks_ends_instead_of_hanging`, `test_a_resolver_that_cannot_serve_dot_is_a_clear_error`, `test_the_resolvers_own_dot_switch_does_not_decide_whether_dot_is_served`, `test_a_missing_or_malformed_config_is_a_clear_error`, `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it`, `test_a_certificate_that_does_not_load_is_a_clear_error`, `test_the_temporary_key_files_are_gone_after_a_failed_load`, `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address`, `test_tls_1_2_and_1_3_clients_are_both_served`, `test_cli_dot_options_default_to_off_and_pfsenses_config_path`, `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving`.

`test_tls_1_2_and_1_3_clients_are_both_served` asserts the negotiated name from `SSLObject.version()`. (4) holds on OpenSSL 1.1.1+ with TLS 1.3 enabled, which the CI image has. A build with TLS 1.3 compiled out would fail the `None` case. Not checked against such a build.

### `test_privilege_drop.py`

Candidate 1 (the real-drop skips) and candidate 10 (the temp dir). The order test patches `setgroups` / `setgid` / `setuid` to record and not call through, and patches `bind` / `server_context` / `boot` to record then call the real ones. (1) holds for "the order of the calls", which is what the assert is. It does not drop. The real drop is the skipped tests. `pytest.fail` inside the "must not bind / must not boot" lambdas is `Failed`, a `BaseException`. `serve` catches `BaseException`, closes sockets, and re-raises (`pfb_dns_proxy.py:737-740`). `main` only turns `DropError` and `ListenError` into exit 1. `Failed` therefore fails the test with "nothing may be bound" / "the module must not boot" instead of becoming a passing exit code. (7) holds: it cannot turn into a pass. `PermissionError(EPERM, "Operation not permitted")` is an `OSError`, which `drop_privileges` catches, and the asserted string matches `f"{exc}"` for that constructor. `pwd.getpwnam("root")` is how the test learns the ids; the production path uses the same lookup. Ubuntu's passwd has `root`. (4) holds on the CI image. The real-drop tests read `/proc/<pid>/status`, which exists on the Linux runner and not on a non-Linux host; the project runs these tests on Linux. They are skipped there anyway (candidate 1). `_interpreter_for` fails the test if no interpreter is executable by that user, rather than skipping. (8) that message names the user and the candidates.

Tests: `test_user_defaults_to_no_drop`, `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one`, `test_an_unknown_or_empty_user_exits_1_before_anything_is_bound`, `test_an_unknown_or_empty_user_makes_the_real_process_exit_1`, `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots`, `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user`, `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir`.

### `test_unbound_shim.py`

Autouse `_clean_registry` clears `shim.callbacks` before and after. (5) holds for the callback dict. Constants are compared to `stubs/python/unboundmodule.py`, not to a live Unbound. (2) that is "matches the repo stub", which the test name says; it is not "matches the libunbound this Unbound was built with". The integration tests are the live check, and they use the image in candidate 7. No files left behind. `test_log_functions_write_to_the_real_stderr` replaces `sys.__stderr__` via monkeypatch and restores it.

I did not re-read every assertion in this file line by line after the registry fixture, the constant comparison, and the log test. The rest are shim unit checks (qstate, RR encoding, callback fire). Marked examined for isolation and cleanup; the individual expected numbers past line 80 were not each recomputed (not checked).

Tests: `test_every_name_pfb_unbound_expects_is_provided`, `test_constants_carry_the_values_of_the_repo_stub`, `test_log_functions_write_to_the_real_stderr`, `test_firing_a_kind_nobody_registered_is_a_no_op`, `test_firing_query_response_with_nobody_registered_is_a_no_op`, and the other tests in the file (callback arguments, RR helpers, module id bounds). Isolation verdict above covers all of them.

### `test_upstream_observer.py`

`observer` loads the shipped script with `spec_from_file_location` after copying shim names in and replacing `register_inplace_cb_query_response`. Registration therefore does not write `shim.callbacks` (the test asserts that). Fixture teardown closes `_sock` if set. Each test gets a new module, so `_warned` starts false. The script reads `qstate.mesh_info.reply_list.query_reply.addr`, `qinfo.qname_str`, `response.rep.flags`, and `edns_opts_back_in_iter`. The shim's `module_qstate` builds that shape (`unbound_shim.py:326-335`, `ReplyAddr.addr` is the string). (2) holds for the attributes the script touches. It does not hold for "this object is what pythonmod passes" beyond those attributes; the live check is the integration file.

Relative `serve_observer(OBSERVER_SOCKET)` binds `pfb_upstream.sock`, which fits `sun_path`. The three tests that bind `str(tmp_path / "observer.sock")` use an absolute path. pytest 9.1.1 truncates the directory name to 30 characters, and the resulting path is about 80 bytes under `/tmp/pytest-of-runner/pytest-N/`, under 108. (4) holds on Linux CI. I did not measure a `TMPDIR` that is already a very long path.

`test_a_file_that_is_not_a_socket_is_never_removed` and `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made` assert the ordinary file is still there. (6) holds: tmp_path removal is pytest's. `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves` asserts the socket is gone after `serve` returns (`stop` unlinks). Holds if `stop` runs, which the helper's `finally` does.

Malformed reports include `b"[" * 5000`. If the parser recurses and does not catch `RecursionError`, this parameter errors the test. That is the test detecting a crash. I did not run it.

Tests: `test_the_observer_registers_the_upstream_response_callback_and_nothing_else`, `test_the_observer_sends_the_raw_upstream_facts_in_one_datagram`, `test_resolution_goes_on_when_the_proxy_is_not_listening`, `test_a_response_the_observer_cannot_describe_resolves_on_and_says_so`, `test_the_observer_is_a_pass_through_in_unbounds_module_chain`, `test_the_observer_and_the_proxy_agree_on_the_socket_name`, `test_a_reported_upstream_block_is_logged_as_the_module_logs_one`, `test_a_report_of_an_ordinary_response_logs_nothing`, `test_a_reported_block_is_not_logged_while_the_resolver_is_not_forwarding`, `test_a_report_without_a_client_is_logged_against_the_resolver`, `test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged`, `test_a_report_exactly_at_a_size_cap_is_still_logged`, `test_malformed_reports_are_warned_about_once_not_once_each`, `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy`, `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops`, `test_a_stale_socket_file_from_a_previous_proxy_is_replaced`, `test_a_file_that_is_not_a_socket_is_never_removed`, `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves`, `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made`.

### `test_integration_unbound.py`

Candidates 2, 3, 6, 7, 11. `shutil.copy` of `pfb_upstream_observer.py` into `conf_dir` is the shipped file. `pfblockerng.sh` lists that basename in `PFB_PY_SHIPPED` and lands it flat in the chroot. The fixture's `python-script: "pfb_upstream_observer.py"` matches `DnsProxyModuleGatingTest.php`'s expected conf text. (2) holds for "the file Unbound is pointed at is the shipped script".

`unbound` and `observed_unbound` are module-scoped, one container per worker. Tests mutate `zone` and `verdicts` under uuid names (`_fresh`, `shared-{uuid}`) and do not remove them. A later test does not query those names. `slow_authoritative` sets `delay` and restores it in `finally`, including when the test fails. (5) holds for the names and the delay. It does not hold for a leaked container (candidate 6) or a dead authoritative thread (candidate 9).

`LogTail` uses `docker logs -f`, which replays history, then waits on a condition. `mark()` is under the same lock as the append. (3) holds for "the line showed up", apart from candidate 7's format. (8) the timeout message includes the lines seen.

`test_each_upstream_signature...` waits until a sentinel name is logged, on the claim that reports are applied in order. I did not prove the observer socket plus the proxy's log preserve order under a full UDP buffer. If a later report is logged first, a signature that should be a block can be read as `rows == []` (false pass when `signature.block is None` is not the case; false failure when a block is required). Confidence on that reorder is low; it is not its own candidate. What would settle it: whether `_ObserverServer` handles datagrams on one thread in recv order. I saw `datagram_received` call `fire_query_response` directly (`pfb_dns_proxy.py` around the observer handler), which is synchronous, so order holds unless the kernel reorders, which a datagram socket on one host does not. (3) holds for that path.

Tests: `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it`, `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client`, `test_client_in_a_refused_subnet_gets_refused_through_the_proxy`, `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer`, `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address`, `test_safesearch_target_without_an_address_gets_the_modules_baked_address`, `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client`, `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client`, `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client`, `test_the_real_process_starts_with_no_pfb_unbound_py_and_forwards_to_a_real_unbound`, `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer`, `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound`, `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp`, `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers`, `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists`.

### `test_unbound_clause_shape.py`

`_our_clause` reads `DnsProxyResolverMoveTest.php` `private const BLOCK`. The constant is two concatenated PHP strings and the first `;\n` is the end of the statement. `ast.literal_eval` of the two literals joins to the clause. (1) holds for the current source. A `;\n` added inside a string later would truncate it; that is not the source today. `8853` is not involved. Docker: candidates 2, 6, 7. `--network none` so this file does not take a host port. `test_without_our_clause_unbound_holds_loopback_53` uses `<=` (extra sockets allowed). `test_with_our_clause_unbound_holds_only_loopback_5353_and_5354` uses `==` (candidate 7). (8) the assert message prints both sets.

Tests: `test_clause_text_is_the_one_the_php_move_pins`, `test_without_our_clause_unbound_holds_loopback_53`, `test_with_our_clause_unbound_holds_only_loopback_5353_and_5354`.

### Pre-walk leads that do not hold

- `write_text(..., "utf-8")` is the encoding parameter, not a file mode.
- `tlsport=8853` is never bound.
- Absolute observer sockets are not over `sun_path` once pytest's 30-character tmp name is applied.
- `ITIMER_REAL` is not inherited by children, so `hang_guard` does not SIGALRM the proxy or `docker`.
- `pytest.fail` inside the privilege stand-ins is not turned into exit 0.
- `running_proxy`'s failed listen assert does not leave the child running.
- `TCP_IDLE_TIMEOUT` / `log_warn` patches hit the names the proxy calls.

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
