# Lens `project-rules` — PR pfBlockerNG#3517, Python part, head `8ce115ea`

Ran on a private copy (now deleted): `ruff check`, `ruff format --check`, `check_appliance_python.py`, `check_version_literals.py` — all clean. Narration patterns grepped by hand — no hits. mypy not installed here, not run. No pytest run.

Paths: `P/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `T/` = `tests/dns_proxy/`.

## 1. Candidates

| # | Impact | Reach | Sure | Where | What is wrong |
|---|---|---|---|---|---|
| C1 | Medium | default | sure | `T/test_privilege_drop.py:254` + `tests/skip-allowlist.txt:80-81` | Two skipping test ids are missing from the skip allowlist. |
| C2 | Medium | default | sure | `T/test_hostile.py:38,93,113` | Elapsed wall-clock ceiling used as an assertion. |
| C3 | Medium | default | sure | `T/test_hostile.py:165-167,292` | Fixed sleeps as coordination; absence asserted after a sleep. |
| C4 | Low | default | likely | `T/test_hostile.py:155,210,363`, `T/test_connection_limits.py:253,319,363`, `T/test_frontend_e2e.py:459` | Timeout semantics tested with shortened real clocks. |
| C5 | Low | default | likely | `T/test_hostile.py:209-237` | The watchdog is the test's only verdict. |
| C6 | Low | default | likely | `T/test_unbound_shim.py:151,180` | Tests with no assertion. |
| C7 | Low | supported | sure | `P/pfb_upstream_observer.py:24,47,60,66,70,80` | No `from __future__ import annotations`; five new functions without type hints. |
| C8 | Medium | default | suspicion | `T/` (no `__init__.py`) vs `pyproject.toml:203-206` | Strict mypy override `tests.*` probably does not bind these 19 files. |
| C9 | Low | default | likely | `T/test_integration_unbound.py:43-48,146,176`, `T/test_unbound_clause_shape.py:84`, `T/dot_helpers.py:34` | Default suite now hard-requires Docker, network and `openssl`, unpinned and undocumented. |
| C10 | Low | default | suspicion | `P/pfb_upstream_observer.py:47-63`, `P/pfb_dns_proxy.py:121,465-468,608`, `P/unbound_shim.py:440` | Branches with no test found. |
| C11 | Nit | default | sure | `P/dnswire.py:372-380`, `P/pfsense_dot.py:86`, `P/pfb_dns_proxy.py:181-183,467-468` | Same pure derivation repeated on the same input. |
| C12 | Nit | default | likely | `P/unbound_shim.py:95,346`, `P/pfb_dns_proxy.py:412` | Mode values passed as bare `str`. |
| C13 | Nit | latent | likely | `P/unbound_shim.py:372-422` vs `stubs/python/unboundmodule.py` | Shim injects `PKT_AD`, `PKT_CD`, `PKT_TC`; the stub does not declare them. |
| C14 | Nit | default | likely | `pyproject.toml:181`; `T/frontend_constants.py:13`; `T/test_integration_unbound.py:43`; `P/pfb_upstream_observer.py:95`; `P/unbound_shim.py:50-51` | Small convention misses, listed below. |

**C1.** Rule, `testing.md:70`: "A skip not on the file fails… Add a legitimate skip as its own `# <reason>`-carrying entry." `NEEDS_ROOT` is on two parametrised tests (`:206`, `:254`). The allowlist holds only the first test's `[nobody]` and `[root]`. Scenario: CI pytest job runs as non-root; `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody|root]` skip; `check_skip_allowlist.py` exits 1 (`test.yml:168`). The PR body's `GATES: PASS` is at `7d2b3b7fa`, not this head. Checker matches ids byte-for-byte (its docstring).

**C2.** Rule, `testing.md:42`: "duration never an assertion… never elapsed-wall-clock floors or ceilings." `SLOW = 0.05`; `assert time.perf_counter() - started < SLOW` at `:93`, `assert elapsed < SLOW` at `:113` (three parametrised bombs, up to 8000 questions). Scenario: loaded runner under `-n auto` takes over 50 ms; test fails with no product change. A structural assertion (parser never entered, hop count) would pin the same intent.

**C3.** Same rule: "fixed sleeps as coordination… Assert absence only after a completion/drain barrier."
- `:165-166`: `while len(collector.replies) < 4: await asyncio.sleep(0.01)` — sleep-poll.
- `:167`: `await asyncio.sleep(0.3)  # the dropped six must not trickle in late` — absence judged after a fixed sleep equal to the 0.3 s proxy timeout. A late reply arriving after that passes unseen.
- `:292`: `await asyncio.sleep(0.1)  # let the upstream's close arrive` — if the close has not arrived, the "reused connection closed while idle" branch is not the one exercised. Whether the test still passes then is what would settle its honesty.

**C4.** Same rule: "Test timeout semantics with controlled clocks/events." These tests set real timeouts of 0.05–0.5 s and wait them out. No duration is asserted, so the effect is slowness and load sensitivity only.

**C5.** Rule, `testing.md:42`: outer watchdog "may only salvage a stuck run… report `STUCK/ENVIRONMENT` distinctly." `asyncio.run(scenario())  # a server that never closes fails at the watchdog`; `rest` is returned and discarded, no `assert`. A regression shows as a bare `TimeoutError` after 10 s. Also breaks `testing.md:43` (print expected vs actual). `hang_guard.py:23` likewise raises `TimeoutError("test exceeded … s: hung?")` without the `STUCK` label that `LogFeed.wait_for` uses.

**C6.** Rule, `AGENTS.md:51-52`: "every test carry assertion that fail on regression." Both bodies are one call with no assert. They fail only if the call raises.

**C7.** Rule, `lang-python.md:5-6`: "`from __future__ import annotations`. Type-hint new functions." Only file of 25 without the import. `init_standard`, `deinit`, `inform_super`, `operate`, `relay_upstream_response` are untyped; the sibling `pfb_unbound.py:1526,3948,4033,7387` types the same entry points. No behaviour effect on 3.11.

**C8.** Rule, `pyproject.toml:199-206`: "The complete test suite IS fully type-annotated, and `mypy tests/` is a CI + pre-commit gate." `tests/` and `tests/smoke/` have `__init__.py`; `T/` has none. mypy then names the modules `test_dot`, `conftest`, … not `tests.dns_proxy.*`, so `disallow_untyped_defs` would not apply. `import pfb_dns_proxy` would also resolve to `Any` (`ignore_missing_imports`). My AST scan found every def annotated today, so the gap is latent. Settle: add an untyped def in `T/`, run `uv run mypy tests/`, see whether it errors.

**C9.** Rules: `CONTRIBUTING.md:37-39` ("CI runs every gate… with pinned tool versions… install the same versions") and its toolchain table; `testing.md:48` ("Tools run directly on the host — no container"); `testing.md:64` rationale against a dependency "moving a verdict with no diff". The tests call `pytest.fail` without Docker or `openssl`. The image is `FROM debian:trixie-slim` plus unpinned `apt-get install unbound python3-unbound`, built over the network, cached under a fixed tag. Neither tool is in the CONTRIBUTING table. Scenario: Debian bumps Unbound; the blocking unit suite changes verdict with no diff. Developer host without Docker gets a red `uv run pytest`.

**C10.** Rule, `testing.md:38`: "every `if`/`switch`/match branch… gets own assertion." Text search only, so a suspicion. No test reference found for:
- observer `init_standard` socket-failure and register-failure branches, `deinit`, `inform_super`;
- `boot()` when `init_standard()` returns false;
- `Frontend._task_done` error log;
- `_ReplyCatcher.error_received` (hit only implicitly through port 9);
- `shim.install()` called twice.

Settle: branch coverage over `T/` with `--cov=P/ --cov-branch`.

**C11.** Rule, `coding.md` "Normalize once": "never re-run same pure operation (`strip`… `lower`… decode…) on same input across successive expressions."
- `dnswire.rr_from_text`: `rtype.upper()` twice, `int(ttl)` twice. Runs per block answer.
- `pfsense_dot.read_settings:86`: `int(port)` twice.
- `parse_hostport`: `int(port)` twice.
- `_task_done`: `task.exception()` twice.

**C12.** Rule, `coding.md` item 1: Python uses "`enum.Enum` / `typing.Literal`" for mode values. Callback kinds (`"reply"`, `"reply_servfail"`, `"query_response"`…) and log levels travel as `kind: str` / `level: str`.

**C13.** Rule, `lang-python.md:23-25`: injected symbols "declared once in `stubs/python/unboundmodule.py`… Add new injected symbol there." Values of the shared names match the stub (compared by script).

**C14.**
- `known-first-party` lists only `pfb_unbound`, `pfb_dnsbl_regex_rules`; the four new shipped modules sort as third-party beside `pytest` in every test file.
- `PROTO_DIR` and image tag `pfb-dns-frontend-unbound` keep prototype names (`coding.md` naming rule).
- `# noqa: BLE001` names a rule ruff does not select.
- `# fmt: skip` on `_PKT_WIRE` hand-aligns production code against "respect `ruff format`"; other uses in the repo are in tests only.

## 2. Inventory

Obligations: O1 rule met, O2 prescribed form used, O3 accompaniments present.

| Rule (source) | Applies to | Verdict | Reason |
|---|---|---|---|
| ruff lint + format, 120 cols (`pyproject.toml`) | all 25 | holds | ran clean |
| 4 spaces, LF, final newline (`.editorconfig`) | all 25 | holds | ruff format clean |
| `from __future__ import annotations` | all 25 | **C7** | observer lacks it |
| type-hint new functions | P/ 6 files | **C7** | observer only; other five fully typed |
| no bare `except:` | all 25 | holds | AST scan: none |
| stdlib only in Unbound loader | observer | holds | imports `json`, `socket`, `typing` |
| stdlib only, proxy (PR body claim) | P/ | holds | imports read |
| no direct interpreter on appliance | P/, T/ | holds | checker clean; docstring uses `pfb_python.sh`; tests use `sys.executable` on dev host |
| `hashlib.md5` self-comparison only | P/ | n/a | no hashing |
| no fixed-time waits, production | P/ | holds | only network timeouts via `wait_for` |
| injected symbols declared in stub | observer, shim | observer holds; shim **C13** | observer's eight names all in stub |
| naming follows pattern | all | **C14** | minor |
| comments: ≤3 lines, no archaeology | P/ | holds | mid-code comments one line; long text is module or function docstrings; narration regexes no hit |
| enums/Literal over strings | P/ | **C12** | |
| str methods over `re` | P/ | holds | no `re` import |
| normalize once | P/ | **C11** | |
| version literals | P/ | holds | checker clean |
| `PfbConfig` for registered fields | `pfsense_dot.py` | holds | reads pfSense's own `unbound/*` and `<cert>`; rule text is about pfBlockerNG registered fields and PHP `config_*_path` |
| mypy strict on tests | T/ | **C8** | |
| skip allowlist | T/ | **C1** | |
| no coverage theater | T/ | **C6**, **C5** | other 200+ tests assert |
| duration never an assertion; no sleeps | T/ | **C2, C3, C4** | all in `test_hostile.py` except C4 |
| watchdog reports STUCK | T/ | **C5** | `LogFeed`/`LogTail` waits do report what was seen |
| expected vs actual on failure | T/ | mostly holds | tuple equality asserts throughout; C5 excepted |
| branch coverage | T/ vs P/ | **C10** | not measured |
| self-encapsulated tests | T/ | holds on reading | function-scoped `booted`; module-scoped Docker fixture shared — not probed |
| tests state intent | T/ | holds | sentence-style names |
| every change ships with tests (O3) | P/ 6 files | holds | each has a test file |
| docs accompany (O3) | — | holds | `architecture-notes.md:365+`, `external-process-waits.md:99-101`, `config-gateway.md:212+` |
| toolchain doc (O3) | — | **C9** | |
| test-first red→green record | — | unexamined | single-commit snapshot, no history |

## 3. Outside my lens

- Issue #3515 (amended 2026-10-18) wants a pfB-DNS tab; PR body still puts the checkbox on the DNSBL page.
- Module-scoped Docker fixtures under xdist `-n auto`: each worker may build the image and start its own container.
- `tests/conftest.py` loads for `T/` too: stub symbols on `builtins` and a pre-imported `pfb_unbound` before the shim installs.
- `test_unbound_clause_shape.py` regex-parses a PHP test's constant and imports privates from another test module.
- Docker image's Unbound version differs from the appliance's 1.24.2.

**Not checked:** mypy and pytest runs; measured branch coverage; red→green proof; `T/test_dot.py`, `test_safesearch.py`, `test_no_module.py`, `test_listen_errors.py`, `test_frontend_e2e.py`, `dot_helpers.py`, `frontend_helpers.py` were scanned by grep and AST only, not read line by line; `.agents/policy/` files other than `coding.md` and `testing.md` (process rules, not file rules).