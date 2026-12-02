# Lens `project-rules`, run A — pfBlockerNG#3517, Python part

Paths are relative to the checkout. `P/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `T/` = `tests/dns_proxy/`.
Pre-walk subagent ran and its list was used as a cross-check only.

## 1. Candidates

| # | Reach | Conf. | Where | What is wrong / rule |
|---|---|---|---|---|
| C1 | default | sure | `T/test_hostile.py:38,79-81,90-93,113` | Elapsed wall-clock ceiling used as an assertion (`SLOW = 0.05`; `assert time.perf_counter() - started < SLOW`, `assert elapsed < SLOW`). |
| C2 | default | sure | `T/test_hostile.py:155,165-167` | Unbounded sleep-poll loop, then a fixed `asyncio.sleep(0.3)` to assert absence; a real 0.3 s timeout drives the outcome. |
| C3 | default | sure | `T/test_hostile.py:292` | Fixed `asyncio.sleep(0.1)  # let the upstream's close arrive` as coordination. |
| C4 | default | likely | `T/test_hostile.py:210,363,386-395`; `T/test_frontend_e2e.py:459` | Timeout semantics tested with real clocks (`TCP_IDLE_TIMEOUT` patched to 0.2 s; `timeout=0.3`; `timeout=0.05`). |
| C5 | default | likely | `T/frontend_helpers.py:131-160`; `T/test_integration_unbound.py:218-227` | `FakeAuthoritative.delay` (`threading.Timer`, `AUTHORITATIVE_DELAY = 0.3`) is a fixed-time wait used to make two queries overlap. |
| C6 | default | likely | `T/hang_guard.py:19-31` | Outer watchdog does not meet the watchdog contract: no `STUCK/ENVIRONMENT` label, reaps nothing. |
| C7 | default | likely | `T/test_hostile.py:209-237` | Test has no assertion; the only oracle is a watchdog timeout. |
| C8 | default | sure | `T/test_unbound_shim.py:151-152,180-181` | Two tests with no assertion (execute-only). |
| C9 | default | sure | `P/pfb_upstream_observer.py:24,47,60,66,70,80` | No `from __future__ import annotations`; five new functions without type hints. |
| C10 | default | sure | `P/unbound_shim.py:45,47,49,383-388` vs `stubs/python/unboundmodule.py` | Shim injects `PKT_TC`, `PKT_CD`, `PKT_AD` onto `builtins`; the stub does not declare them. |
| C11 | default | likely | `T/test_integration_unbound.py:43-49,140-146,174-181`; `T/test_unbound_clause_shape.py:82-104`; `T/dot_helpers.py:35` | Default `uv run pytest` now hard-requires a Docker daemon, a network image build and the `openssl` CLI; policy says tools run on the host with no container, and no toolchain doc lists them. |
| C12 | supported | suspicion | `T/` (no `__init__.py`) | `tests/dns_proxy/` is not a package, unlike `tests/`, `tests/smoke/`, `tests/smoke/ui/`; the `tests.*` strict mypy override may not apply to it. |
| C13 | default | likely | `T/test_hostile.py:123`, also `:110,203,256`; `T/test_dot.py:168,257,347`; `T/test_listen_errors.py:171,194,197`; `T/test_frontend_e2e.py:108,172,245,430` | Compound boolean assertions that print a bare `False` on failure. |
| C14 | default | suspicion | `P/pfsense_dot.py:86`; `P/pfb_dns_proxy.py:181-183,690,741,467-468`; `P/unbound_shim.py:217,220`; `P/dnswire.py:358-360` | Same pure derivation run more than once on the same input. |
| C15 | default | suspicion | `P/unbound_shim.py:74-75,95-107,346`; `P/pfb_dns_proxy.py:411-413`; `P/unbound_shim.py:78` | Mode values carried as free strings (`"reply"`, `"reply_servfail"`, `"query_response"`, log level) where the rule asks for `Enum`/`Literal`. |
| C16 | default | suspicion | `P/pfb_dns_proxy.py:385-391,713-721`; `P/unbound_shim.py:359-360` and others | Mid-code docstrings over the 3-line comment budget, some carrying design rationale. |
| C17 | hostile | suspicion | `P/pfb_dns_proxy.py:652` | `await self._writer.drain()` to Unbound has no cap, unlike every other await around it. (`outside lens`) |
| C18 | default | suspicion | `T/hang_guard.py:22-23` with `P/pfb_dns_proxy.py:541,626,655` | The alarm raises `TimeoutError`, which production code under test catches. (`outside lens`) |
| C19 | supported | suspicion | `T/dot_helpers.py:23`; `T/test_integration_unbound.py:149-152,183` | Bind-then-close "free port" reused later, under `-n auto` and `--network host`. (`outside lens`) |

### Detail

**C1.** Rule, `.agents/policy/testing.md` "Synchronize — duration never an assertion (#1517, #3157)": "Test timeout semantics with controlled clocks/events, never elapsed-wall-clock floors or ceilings, fixed sleeps as coordination, or CI scaling." Scenario: a loaded CI runner or an `-n auto` worker is descheduled for 50 ms during `dnswire.parse()` or `frontend.resolve()`. Consequence: the test fails with no product defect; three parametrised bomb cases and the 200-pointer case all share the ceiling. The property under test (parse is bounded) could be asserted structurally (hop count, or that `parse` is not reached) instead.

**C2.** Same rule, plus "Assert absence only after a completion/drain barrier" and `.agents/context/lang-python.md`: "No fixed-time waits to coordinate concurrency (issue #456) ... timeout is deadlock guard only, must raise loudly ... Poll = last resort against unsignalable production code." Line 165-166 polls `collector.replies` every 10 ms with no deadline of its own (only the 60 s alarm ends it). Line 167 sleeps 0.3 s and then asserts that six replies did not arrive. The four SERVFAILs exist only because the real `timeout=0.3` elapsed. Consequence: slow runner gives a late reply after the sleep, or a pass that proves nothing about the dropped six; on regression the loop hangs until the alarm, with no expected-vs-actual output.

**C3.** Same rule. The second query's result (`connections == 2`) depends on the upstream's FIN arriving within 100 ms. If it arrives later the proxy still reconnects (the retry path), so the sleep is also not what makes the test pass; it is coordination by time either way.

**C4.** Same rule ("Test timeout semantics with controlled clocks/events"). `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout` and `test_udp_query_unanswered_by_unbound_gets_servfail` wait real time for the proxy timeout; `test_a_tcp_client_that_stops_reading_loses_its_connection` patches the idle timeout to 0.2 s of real time. Consequence: each run pays real waits; the 0.05 s case cannot fail slow, but the pattern is the one the rule names. What would settle it: whether the owner counts a shortened real timeout as a "controlled clock".

**C5.** `lang-python.md` rule quoted in C2. The helper's own docstring says the delay exists "so queries that arrive together are all in flight together". Consequence: on a slow runner the second query can arrive after the first reply left, so the concurrency case passes or fails for timing reasons.

**C6.** Rule, testing.md: "A generous outer watchdog may only salvage a stuck run: it must interrupt and reap owned work, including on failure, and report `STUCK/ENVIRONMENT` distinctly; an elapsed check after a blocking call cannot do this." `hang_guard` raises `TimeoutError("test exceeded N s: hung?")`: no `STUCK`/`ENVIRONMENT` marker (compare `LogFeed.wait_for`, which does say `STUCK:`), and it reaps nothing it owns (child proxies, Docker containers, threads are left to each test's `finally`). The many `asyncio.wait_for(..., WATCHDOG)` calls likewise fail as a bare `TimeoutError`. Consequence: a stuck run is reported like an ordinary failure, and the reader cannot tell a hang from a wrong answer.

**C7.** Rules, AGENTS.md never-list: "no coverage theater (every test carry assertion that fail on regression)"; testing.md watchdog text in C6. `scenario()` returns `rest`, and the test discards it (`asyncio.run(scenario())  # a server that never closes fails at the watchdog`). The regression signal is the 10 s `WATCHDOG` expiring. Also line 227 opens the connection with no guard, unlike the rest of the file. Consequence: a regression shows up as a timeout, not as an assertion with expected vs actual.

**C8.** Same never-list rule; testing.md principle 3: "Test must validate code, not merely execute it". `test_firing_a_kind_nobody_registered_is_a_no_op` and `test_firing_query_response_with_nobody_registered_is_a_no_op` only call the function. They fail only if it raises; a regression that fires some other callback passes.

**C9.** Rule, `.agents/context/lang-python.md`: "Indent 4 spaces; target Python 3.11+; `from __future__ import annotations`. Type-hint new functions". The other five new modules and all 19 test files have the import; this one does not, and `init_standard`, `deinit`, `inform_super`, `operate`, `relay_upstream_response` have neither parameter nor return annotations. Ruff does not catch it (no `ANN`/`FA` rules selected) and mypy only gates `tests/`. `# noqa: BLE001` at line 95 names a rule the project does not select.

**C10.** Rule, lang-python.md: "Unbound inject API symbols (`log_info`, `RR_TYPE_*`, …) as runtime globals; declared once in `stubs/python/unboundmodule.py` ... Add new injected symbol there." I compared the shim's `__all__` against the stub by script: `PKT_AD`, `PKT_CD`, `PKT_TC` are absent. `pfb_unbound.py` uses only `PKT_QR`, `PKT_RA`, `PKT_RD` today (lines 76-78), so the three are also unused. Consequence: a module line that starts using one type-checks nowhere, and the stub and the shim disagree on the injected set. The eight names the observer imports are all in the stub.

**C11.** Rules: testing.md "Tools run directly on the host — no container (issue #2513 ...)"; CONTRIBUTING.md "Toolchain setup" table (the pinned tool list) and "`--locked` FAILS rather than re-resolving ... the gate keeping a transitive package from moving a verdict with no diff". The integration tests sit in the default `testpaths`, fail (by design, not skip) without a Docker daemon, and build `FROM debian:trixie-slim` with an unpinned `apt-get install unbound python3-unbound` over the network; the built image is reused by tag forever after. Neither CONTRIBUTING.md nor testing.md mentions Docker or `openssl`. Consequence: `uv run pytest` goes red on any seat without Docker or network; the Unbound version under test moves with no diff, and differs between a seat with a cached image and a fresh one. What would settle it: whether the owner accepts a container for a system under test as distinct from "tools".

**C12.** `pyproject.toml`: `[[tool.mypy.overrides]] module = "tests.*"` with `disallow_untyped_defs`; coding.md "Naming — follow the established pattern". Every other test directory is a package. Without `__init__.py`, mypy names these modules `test_hostile`, `conftest`, …, outside `tests.*`, so the strict override would not bind them. Today every def in `T/` is annotated (checked by AST), so nothing is wrong yet. Also `dnswire`, `pfb_dns_proxy`, `unbound_shim` are not on `mypy_path`, so they resolve to `Any` under `ignore_missing_imports`. Settle by running `uv run mypy tests/` with one untyped def added; mypy was not available to me.

**C13.** Rule, testing.md: "On failure, print expected vs actual — no guessing. Every assertion/poll that can fail puts comparison on terminal ...; bare 'False' matcher not acceptable". Clearest case: `assert (len(reply) == 12 and dnswire.parse(reply).rcode == 1) is formerr` prints `assert False is True`. The `a and b` forms show only the failing half at best.

**C14.** Rule, coding.md "Normalize once — bind derived values, never re-derive ... never compute value only to throw away and recompute later in same scope". `int(port)` twice in one expression (`pfsense_dot.py:86`, `pfb_dns_proxy.py:181,183`); `parse_hostport(args.upstream)` validated and discarded in `parse_args`, recomputed in `serve`; `task.exception()` twice; the rrset key tuple built twice; `rest.strip()` repeated in each record handler. No behaviour difference found; clarity rule only.

**C15.** Rule, coding.md ADR-28 item 1 (Python): "`enum.Enum` / `typing.Literal`; predicates return `bool`". The callback kind is a `str` key in five places; a typo is a silent no-op because `callbacks.get(kind)` returns `None`.

**C16.** Rule, coding.md: "default budget ≤3 lines. Design rationale lives in ADR / architecture-notes, comment carries one-line pointer". Function-contract facts are exempt, so this depends on how much of each docstring is contract. The file headers are interface documentation and are allowed to run long.

**C17.** AGENTS.md never-list "every untracked wait has hard cap + deadline" is written for agent waits; filed as outside lens. A client query near 64 KiB plus an Unbound that stops reading can hold the client's slot (128 total) past the idle timeout, because the drain is the one await without `wait_for`.

**C18.** If the alarm fires while the main thread is inside one of the `except (..., TimeoutError, OSError)` blocks, the one-shot alarm is swallowed and the hang is no longer guarded.

**C19.** Another worker or the host-network container can take the port between close and reuse; the test then fails for an unrelated reason.

## 2. Inventory

Rules read in full: `AGENTS.md`, `CONTRIBUTING.md`, `.agents/policy/coding.md`, `.agents/policy/testing.md`, `.agents/context/lang-python.md`, `docs/misc/external-process-waits.md`, `.github/copilot-instructions.md`, `pyproject.toml` (ruff, mypy, pytest), `.flake8`, `.editorconfig`, `tests/skip-allowlist.txt` (relevant entries). Skimmed by search only: `landing.md`, `git.md`, `issues.md`, `smoke.md`, `test.yml`, `check_comment_narration.py`.

| Rule | Source files (`P/`) | Test files (`T/`) |
|---|---|---|
| 4 spaces, 120 cols, ruff E/F/W/I, format | holds: `ruff check` and `ruff format --check` clean on a private copy (ruff 0.17.5, project pins 0.16.0, so `assumed` for the pinned version) | holds, same run |
| `from __future__ import annotations` | violated in `pfb_upstream_observer.py` (C9); holds in the other five | holds, all 19 (AST) |
| Type-hint new functions | violated in observer (C9); holds elsewhere (AST) | holds (AST); gate coverage in doubt (C12) |
| No bare `except:` | holds (AST) | holds (AST) |
| Stdlib only inside Unbound | holds: observer imports `json`, `socket`, `typing` | n/a |
| No direct interpreter on appliance | holds: header usage and `pfblockerng.inc:4061` go through `pfb_python.sh` | tests use `sys.executable` off-appliance: holds |
| Injected symbols declared in stub | violated for three names (C10) | n/a |
| `hashlib.md5` cross-language ban | n/a, no hashing | n/a |
| No fixed-time waits / duration never an assertion | n/a in production; waits there are capped except C17 | violated: C1-C5 |
| Watchdog contract | n/a | violated: C6, C7 |
| No coverage theater | n/a | violated: C7, C8; other tests sampled, not all read |
| Expected vs actual on failure | n/a | C13 |
| Skip allowlist | n/a | holds: both parametrised ids of the one `skipif` are listed with reasons (lines 80-81) |
| No container / pinned toolchain | n/a | C11 |
| Naming follows pattern | holds for CLI flags and constants as far as read | C12 |
| Comment budget, narration | narration patterns: none found by grep of the checker's regexes; budget: C16 | not gated under `tests/` |
| Enums over strings | C15 | n/a |
| Normalize once | C14 | not checked |
| `PfbConfig` for registered fields | holds: `pfsense_dot.py` reads pfSense's own `unbound/*` and `<cert>`, not registered pfB fields (`assumed`: I did not read `config-gateway.md`) | n/a |
| Version literals | holds: only prose and docstrings mention versions | n/a |
| Ships with tests; front-end tests | holds for the Python: every source module has a test file. `www/` coverage out of scope here | — |
| Shipped-file list `PFB_PY_SHIPPED` | holds: `pfb_upstream_observer.py` is listed (`pfblockerng.sh:404`); the other modules run from `/usr/local/pkg`, not the chroot | n/a |
| PR body: `Fixes #N`, smoke seat cited | holds: "Fixes #3515", live smoke run cited with RUN_ID | — |
| Red→green record | `assumed`: body claims proof for every step, no hash table; new files are exempt | — |

## 3. Outside my lens

- `pfb_upstream_observer.py:92` sends to a relative socket path; correctness depends on Unbound's working directory.
- `test_privilege_drop` real-process cases run only as root, so CI (non-root) never executes them.

## Not checked

- `dnswire.py` read only in part (lines 300-330 and a signature list); `test_dnswire.py`, `test_proxyv2.py`, `test_safesearch.py`, `test_connection_limits.py`, `test_no_module.py`, `test_listen_errors.py`, `test_dot.py`, `test_upstream_observer.py`, `test_unbound_clause_shape.py` checked by AST and grep, not read line by line.
- mypy not run (not installed, no network). Project checker scripts and the test suite not run.
- `workflow.md`, `delegation.md`, `agent-roles.md`, `waits.md`, `sessions.md`, `review-bots.md`, `config-gateway.md`, `architecture-notes.md` not read.
- PHP, rc and UI parts of the PR.
