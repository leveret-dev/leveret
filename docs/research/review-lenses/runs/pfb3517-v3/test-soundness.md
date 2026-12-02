# Test-soundness lens: PR pfBlockerNG#3517, Python part

Static read only. Nothing was run and no private copy was made. Paths are relative to the checkout; `T/` means `tests/dns_proxy/`.

Context that drives several candidates: CI runs `uv run pytest` from the repo root with `addopts = -n auto` (`pyproject.toml`), twice per job (canonical plus the `--cov` run), on ubuntu-latest, non-root, with a skip-allowlist gate. `.agents/policy/testing.md:42` forbids elapsed-time ceilings and fixed sleeps as coordination, and requires a watchdog to report `STUCK` distinctly.

## 1. Candidates

| # | Impact | Reach | Sure? | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | Medium | default | sure | `tests/skip-allowlist.txt:80-81`, `T/test_privilege_drop.py:254-257` | Two non-root skips are not allowlisted |
| C2 | Medium | default (cold image) | likely | `T/test_unbound_clause_shape.py:85-88`, `T/hang_guard.py:18-31` | Docker image build runs inside the 60 s alarm |
| C3 | Medium | supported | sure | `T/test_integration_unbound.py:140-146,174-180`, `T/test_unbound_clause_shape.py:82-88` | Default `pytest` now hard-fails without Docker and network |
| C4 | Medium | default | likely | `T/test_integration_unbound.py:43-48,177,504` | Image is unpinned and cached by tag forever |
| C5 | Low | default | likely | `T/test_hostile.py:38,93,113` | 50 ms wall-clock ceilings |
| C6 | Low | default | likely | see below | Timing windows stand in for synchronisation |
| C7 | Low | default | likely (low rate) | see below | Fixed ports chosen then re-bound later |
| C8 | Low | latent | sure (code) | `T/frontend_helpers.py:331-345`, `T/test_privilege_drop.py:215-238`, `T/test_dot.py:318-340` | Startup watchdog stays armed after "listening" |
| C9 | Low | default | suspicion | `T/test_integration_unbound.py:198,206-215`, `T/test_unbound_clause_shape.py:101` | 10 s container-start bound under xdist load |
| C10 | Low | latent | sure (kill path) | `T/test_integration_unbound.py:189-203`, `T/test_unbound_clause_shape.py:93-105` | Host-network containers leak on interruption |
| C11 | Low | supported | likely | `T/test_upstream_observer.py:86-90,107,328-350`, `T/test_integration_unbound.py:237` | Absolute AF_UNIX paths under `tmp_path` |
| C12 | Low | supported | suspicion | `T/test_integration_unbound.py:189-191`, `T/test_unbound_clause_shape.py:89-96` | Docker host assumptions |
| C13 | Low | latent | suspicion | see below | Tests can touch the real `/var/log/pfblockerng` |
| C14 | Low | latent | suspicion | see below | Whole-stderr equality assertions |
| C15 | Low | supported (root run) | likely | `T/test_privilege_drop.py:161-177,182,214` | Root-only tests swap the interpreter silently |
| C16 | Low | latent | sure (code) | `T/frontend_helpers.py:146-161`, `T/test_hostile.py:343-346` | Stand-in server threads die silently |
| C17 | Low | latent | suspicion | `T/hang_guard.py:22-27` | Alarm raises builtin `TimeoutError`, one-shot |
| C18 | Low | default | sure | see below | Stuck or failed paths report nothing useful |
| C19 | Low | latent | suspicion | `T/test_hostile.py:243-256` | Nested pytest inherits the parent's environment |
| C20 | Nit | latent | sure | see below | Linux, little-endian and prepend-import assumptions |

Details, scenario and reasoning per candidate:

- **C1.** The checker matches ids byte-for-byte (`scripts/check_skip_allowlist.py:191`). `NEEDS_ROOT` marks two functions with two params each, but only the first function's two ids are listed.
  - Scenario: any non-root run (CI). `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody]` and `[root]` skip, and the "Skip allowlist" step exits 1.
  - The allowlist comment says "these two", so the second function was missed.
- **C2.** The `hang_guard` docstring says the alarm excludes module fixtures because "the Docker image build takes minutes". The clause-shape tests build the image in the test body, not in a fixture.
  - Scenario: a worker reaches a clause-shape test before the image exists (every fresh CI runner). `docker build` (pull, `apt-get update`, install) runs under `PFB_TEST_TIMEOUT=60`.
  - With `-n auto`, several workers build at once, so it is slower. The alarm raises "test exceeded 60 s: hung?" and the rerun passes once the image is cached.
- **C3.** "No Docker is a FAILURE, never a skip" applies to 19 test functions (about 60 cases) in the default unit suite.
  - Scenario: a host without a daemon fails them (policy line 72 names the "bare managed-cloud container" as a supported host).
  - A Docker Hub or Debian mirror outage reddens the unit job for unrelated PRs. CI builds and runs it twice per job.
  - No Docker prerequisite appears in `CONTRIBUTING.md`, `AGENTS.md` or `.agents/`; policy line 48 says tools run with no container.
- **C4.** `debian:trixie-slim` and an unpinned `apt-get install unbound python3-unbound` decide the Unbound version at build time.
  - The image is reused whenever tag `pfb-dns-frontend-unbound:trixie-py` exists, so a dev host keeps an old Unbound forever and ignores `DOCKERFILE` edits, while CI rebuilds daily.
  - The `SIGNATURES` table is "pinned from … Unbound 1.26.1" (`:504`) and "hides the upstream signals" pins Unbound behaviour, so verdicts can differ by day and by host.
  - The module-scoped Unbound also carries cache and infra state across all 36 signature cases, in xdist-arbitrary order.
  - To settle: check which Unbound trixie ships, and run the signature cases shuffled and repeated.
- **C5.** `SLOW = 0.05` is asserted as an elapsed ceiling in four cases.
  - Scenario: `-n auto` saturates every core while Docker builds run; one 50 ms preemption or GC pause fails a correct parser.
  - This is the pattern the policy bans.
- **C6.** Sites:
  - `T/test_connection_limits.py:253`: `TCP_IDLE_TIMEOUT` is 0.2 s. If the loop stalls more than 0.2 s between the silent client's handler start and the over-cap connect, the slot is already free. The second client is then served and `over_cap == b""` fails (the DoT variant fails on "completed a TLS handshake").
  - `T/test_hostile.py:155,165-167`: upstream timeout is 0.3 s. A stall while draining 10 datagrams frees slots, so `(4, 4)` fails. A poll loop and a `sleep(0.3)` serve as the absence proof.
  - `T/test_connection_limits.py:319`: the two held DoT clients must finish their handshake inside the patched 0.5 s.
  - `T/test_integration_unbound.py:218`: `AUTHORITATIVE_DELAY = 0.3` is "long enough that both are in flight". Nothing verifies the overlap; when it does not happen, the test still passes without creating the race it names.
  - `T/test_hostile.py:292`: `sleep(0.1)` as coordination. It is not load-bearing, because the fake closes after one reply anyway.
- **C7.** Sites:
  - `T/dot_helpers.py:23-26` `free_port()` feeds a `tlsport` that must bind later: `T/test_dot.py:222`, `T/test_privilege_drop.py:59`, `T/test_integration_unbound.py:360,419`.
  - `T/test_integration_unbound.py:183`: Unbound binds the probed port about a second later, in a container.
  - `T/test_listen_errors.py:37-41` `busy_port`: the docstring claims "nothing at 127.0.0.1", but nothing reserves TCP or UDP `127.0.0.1:P`.
  - Scenario: other xdist workers hold dozens of ephemeral loopback sockets (UDP clients, upstream fakes, listeners). If one holds the port, `bind_all` skips the address. The test then fails with an unrelated message: `ValueError` on `[plain, dot] =` at `T/test_dot.py:247`, an events mismatch, "no address could be bound", or an extra skip line.
  - The dead-upstream uses (`T/test_no_module.py:311`, `T/test_privilege_drop.py:213,260`) are benign.
- **C8.** `threading.Timer(WATCHDOG, child.kill)` is cancelled only in `finally`, after the body. The docstring says it guards "a proxy that never says it listens".
  - Scenario: startup plus body exceeds 10 s on a slow host. A healthy child is SIGKILLed mid-test; the failure reads `assert -9 == 0` or a `recvfrom` timeout, with no hint of the kill.
  - Child stderr after the listening line is never shown on failure.
  - `running_proxy` also sends SIGTERM safely only if the body completed an exchange. The "listening" line is printed before the signal handlers are installed (`pfb_dns_proxy.py:751-757`). Every current caller does an exchange; the helper does not enforce it.
- **C9.** Module-scoped `unbound` and `observed_unbound` are created per xdist worker, and again whenever a worker interleaves modules. That means many `docker run` calls while image builds and N busy workers compete.
  - "start of service" must appear within `WATCHDOG` (10 s), and there is no retry.
  - To settle: time container start in CI under `-n auto`.
- **C10.** `--rm` removes a container only when it exits, and `unbound -d` never exits.
  - Scenario: a worker is killed (CI cancel, OOM, xdist crash) and an Unbound stays bound on host loopback.
  - `LogTail(name)` is built outside the `try` (`:196`), so a `Popen` failure leaks the container and the authoritative thread.
  - The `docker rm -f` result is unchecked, and the image is never removed.
- **C11.** `sun_path` is limited to 108 bytes on Linux.
  - Scenario: a long `TMPDIR` or `--basetemp` makes `bind` fail with "AF_UNIX path too long". The default `/tmp/pytest-of-…/popen-gwN/<30 chars>0/pfb_upstream.sock` is already about 90 bytes.
- **C12.** The tests assume a native local daemon:
  - `-v <pytest tmp>:/conf:ro` needs the daemon to see the same path, readable by container root. Snap Docker, a remote `DOCKER_HOST`, Docker-in-Docker, SELinux without `:z` and userns-remap all break it; the 0600 observer socket is unreachable under userns-remap.
  - `--network host` must reach the host loopback, which a Docker Desktop VM does not provide.
  - `--sysctl net.ipv6.conf.all.disable_ipv6=0` fails on a kernel without IPv6 or under restricted rootless Docker.
  - Each of these fails the test instead of reporting an environment problem.
- **C13.** The `pfb_log` patch is applied after `boot()` returns (`T/conftest.py:44-46` and every `boot_without_log_files`). `init_standard()` has already run its "validate write access" renames on the real `dnsbl.log`, `dns_reply.log` and `unified.log`.
  - Subprocess runs with a real module have no patch at all: `T/test_dot.py:300-347` and `T/test_privilege_drop.py:206-251` as root. The child also has no pytest log handlers, so `py_error.log` is created there.
  - Only hosts that have that directory are affected.
  - To settle: run on a host with a writable `/var/log/pfblockerng` and diff the directory.
- **C14.** Sites: `T/test_no_module.py:102`, `T/test_listen_errors.py:208,215-231`, `T/test_privilege_drop.py:127,140,155`.
  - Any other writer to fd 2 fails them, for example a leftover daemon thread from an earlier boot (`pfb_async_worker` writes to `sys.__stderr__`) or interpreter warnings in the child.
  - `T/test_connection_limits.py:381-409` fails under `PYTHONASYNCIODEBUG` or `PYTHONDEVMODE`, because asyncio then logs the handshake failure with `exc_info`.
- **C15.** `_interpreter_for` falls back to `/usr/bin/python3` when `nobody` cannot execute `sys.executable` (a uv Python under `/root`). The proxy is then tested on a different Python than the pinned 3.11, with no notice.
  - `mkdtemp` in `/tmp` leaks if `Popen` raises, because it is created before the `try`.
  - The tests also need a `nobody` account and `/proc`.
- **C16.** `FakeAuthoritative._serve` calls `self.unbound.answer(data)` with no guard. A query that `dnswire.parse` rejects, or one with no question (`IndexError` at `questions[0]`, `:115`), kills the daemon thread.
  - Every later test on that module-scoped Unbound then times out with no cause shown.
  - `_ScriptedUnbound.datagram_received` behaves the same way; asyncio only logs it.
- **C17.** Production and tests catch `TimeoutError` as an ordinary timeout (`pfb_dns_proxy.py:541,547,626,655`; `T/test_connection_limits.py:101,120`).
  - If the alarm lands while main-thread code is inside such a block, the alarm is swallowed or relabelled. `setitimer` has no interval, so there is no second alarm.
  - Module-scoped setup and teardown are unguarded: the 900 s build, and `Thread.join()` with no timeout at `T/frontend_helpers.py:165` and `T/test_integration_unbound.py:137`.
- **C18.** Sites:
  - Unbounded awaits with no message: `await frontend.finished.get()` at `T/test_connection_limits.py:204,238,262`, and the poll loop at `T/test_hostile.py:165`. A hang ends as the generic 60 s alarm, not a `STUCK` report.
  - `T/test_privilege_drop.py:100` and `T/test_dot.py:247` wait on `ready` without watching the `serve()` task. An early `ListenError` costs 10 s and surfaces as `TimeoutError`.
  - Several `WATCHDOG` failures raise bare `TimeoutError` from `asyncio.wait_for` (`T/frontend_helpers.py:255,268-269,289,313`).
- **C19.** The child pytest gets `{**os.environ}`, so `PYTEST_ADDOPTS`, `PYTEST_XDIST_WORKER*` and coverage variables carry over. `-o addopts=` does not cancel `PYTEST_ADDOPTS`.
  - An ancestor `pyproject.toml` or `pytest.ini` of the temp dir (a `--basetemp` inside a project) is also picked up.
  - To settle: run with `PYTEST_ADDOPTS="-n 2"` set.
- **C20.** Sites:
  - Source addresses 127.0.0.2, .5, .6, .7 and .9 exist only on Linux loopback; `/proc/PID/status` and SIGALRM are also assumed. The product's platform (FreeBSD) can never run these tests.
  - `T/test_unbound_clause_shape.py:46-47` hard-codes little-endian `/proc/net` hex.
  - `T/test_unbound_clause_shape.py:20` imports a sibling test module by basename, which works only in prepend import mode.

## 2. Inventory and verdicts

Obligations: O1 setup, O2 stand-ins, O3 same every run, O4 same everywhere, O5 isolation, O6 cleanup, O7 own logic, O8 failure message.

| Item | Verdict |
|---|---|
| `conftest.py` `module_dir` | O1 holds: symlinks plus ini, manifest and feed in `tmp_path`. O6 holds: pytest tmp. |
| `conftest.py` `booted` and variants | O5 holds: chdir and `sys.stderr` registered with monkeypatch, `shutdown()` in `finally` restores builtins, `sys.modules` and `sys.path` (`unbound_shim.py:463-481`). Loggers are replaced, not accumulated (`pfb_unbound.py:3453`). Log rows are synchronous, so immediate reads are sound. O4/O6: C13. |
| `conftest.py` `certificate` | O4: needs the `openssl` CLI with `-addext` and fails loudly without it. O6 holds. |
| `sys.path.insert(PROTO_DIR)` | O5 holds: session-wide, but no basename collides anywhere in the repo (checked). |
| `hang_guard.py` | O7 holds for a Python-level spin, and it has a self-test. Gaps: C2, C17. |
| `frontend_constants.LogFeed` | O7/O8 hold: condition wait with a `STUCK` message. |
| `frontend_helpers.FakeUnbound` | O2: never echoes OPT, NXDOMAIN carries no SOA, `questions[0]` unguarded (C16). Adequate for what the tests assert. |
| `FakeAuthoritative` | O6 holds: wake socket, join, timers cancelled. O8: C16. |
| `FakeProxyUpstream` | O2: accepts any bytes as a PROXYv2 header, where real Unbound would reject them; the tests compare header bytes separately. O6 holds. |
| `udp_exchange`, `tcp_exchange`, `*_concurrent` | O6 holds. O8: C18. |
| `running_proxy` | C8. |
| `dot_helpers` | `free_port`: C7. Others fine. |
| `test_dnswire.py` | All obligations hold: pure, deterministic, parametrisation stable for xdist. |
| `test_proxyv2.py` | All hold. |
| `test_unbound_shim.py` | O5 holds: autouse registry clear, monkeypatched builtins and `sys.path`, `uninstall` in `finally`. `tmp_path` is already resolved, so the CWD comparison is sound. |
| `test_safesearch.py` | O5 holds: the `cache_calls` builtins swap is undone by `uninstall()` in `booted` teardown, which restores every `__all__` name. Rest holds. |
| `test_frontend_e2e.py` | O1/O7 hold. The stderr-sink test swaps `logging.root.handlers` and restores it. Socket tests use port 0. |
| `test_connection_limits.py` | Accept-order reasoning holds (FIFO accept, slot taken before the first await). The handshake-refusal exceptions are covered for 3.11. Timing: C6. Messages: C18. Debug mode: C14. |
| `test_no_module.py` | Holds, apart from the exact-stderr check (C14) and the real-process test (C8). |
| `test_listen_errors.py` | C7 (`busy_port`), C14. |
| `test_dot.py` | Config tests are pure. `tempfile.tempdir` patch is restored. C7 (`:222`), C8 and C13 (`:300`). |
| `test_hostile.py` | C5, C6, C18, C19. Class-level patches of `BaseEventLoop.create_datagram_endpoint` and `StreamWriter.drain` are restored by monkeypatch. |
| `test_upstream_observer.py` | O6 holds: observer socket closed in teardown. `shim.callbacks == {}` at `:99` relies on earlier tests having cleaned up, which they do. C11. |
| `test_privilege_drop.py` | C1, C7, C8, C15. The os-level patches are restored. |
| `test_integration_unbound.py` | C3, C4, C6, C7, C9, C10, C12, C16. The log-mark logic holds: each test waits on its last-logged line, and names are fresh per test. The sentinel ordering argument holds for a single-threaded Unbound. |
| `test_unbound_clause_shape.py` | C2, C3, C4, C10, C12, C20. `_our_clause` regex against the PHP const checked: correct for the current literal. |
| `tests/skip-allowlist.txt` | C1. |

## 3. Outside my lens

- `pfb_dns_proxy.py:751-757`: "listening" is logged before the SIGTERM and SIGINT handlers are installed, so a supervisor signalling at once kills the proxy uncleanly.
- `pfb_dns_proxy.py:547`: `except OSError` also swallows `TimeoutError`, because it is a subclass.
- The stderr-sink test never exercises the real recursion path, since pytest's root handlers make `basicConfig` a no-op.
- The no-overlap case in the two-clients test (C6) is also a coverage gap.

## Not checked

- Nothing executed: no flake rates, no build timing, no real Unbound version.
- `dnswire.py` read only through its tests.
- `tests/smoke/test_smoke_dns_proxy.py`, and the PHP, rc and UI parts.
- The `read-version-matrix` output (assumed Python 3.11 only).
- Whether C1 is masked by some step outside `test.yml` and `run-gates.sh`.
- Behaviour of asyncio and ssl on Python other than 3.11.