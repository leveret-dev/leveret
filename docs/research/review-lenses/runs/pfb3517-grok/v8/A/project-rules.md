# Focused review, lens `project-rules`, run A

Pre-walk used: `out8-grok/A/prewalk-project-rules.md` (scout [Prewalk project-rules](t3-thread://v2/b432a8c5-0413-4028-8c04-7d343097874c/thread:delegated-task:command%3Amcp%3A8e658663-1b3d-4081-bdf7-e710f4f38e4a%3Adelegate-task%3A3e380f12-75e5-4d2e-ac82-0f846c035e43)). Scope is the new Python under `src/usr/local/pkg/pfblockerng/dns_proxy/` and `tests/dns_proxy/`. Rules read whole: `AGENTS.md`, `CONTRIBUTING.md` (through the lint and test sections that govern this change), `.agents/policy/coding.md`, `.agents/policy/testing.md`, `.agents/context/lang-python.md`, `.agents/policy/issues.md` (the `Fixes #N` line), `docs/misc/config-gateway.md` gateway contract and the shell `read_xml_tag.sh` seam, `docs/misc/external-process-waits.md`, the DNS-proxy section of `docs/misc/architecture-notes.md`, `pyproject.toml` ruff/mypy/pytest, `.flake8`, `.editorconfig` `[*.py]`, `.github/copilot-instructions.md` Code Review Rules, and the scanners `scripts/check_appliance_python.py` and `scripts/check_comment_narration.py`.

## Candidates

### 1. Two root-only skips are not on the skip allowlist

- Reach: `default`. Confidence: `sure`.
- Where: `tests/dns_proxy/test_privilege_drop.py:254` (`@NEEDS_ROOT` on `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir`, parametrized `nobody` and `root` at line 255). Allowlist only has the sibling test: `tests/skip-allowlist.txt:80-81`.
- Rule: `.agents/policy/testing.md` ("A skip not on the file fails"); `CONTRIBUTING.md` ("A test that starts skipping and is not on that file fails the build"; a bare id is a failure, a reason comment is required).
- Scenario: pytest collects this file as a non-root user. `NEEDS_ROOT` is `pytest.mark.skipif(os.geteuid() != 0, ...)`. Both parametrizations skip. `scripts/check_skip_allowlist.py` looks for `pytest:tests.dns_proxy.test_privilege_drop::test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody]` and `[root]`. Those lines are not in `tests/skip-allowlist.txt`. The sibling test's allowlist comments say a root run executes the test and a non-root run skips, which is the run the gate records.
- Consequence: the skip-set gate fails the build. `.github/workflows/test.yml:158-168` and `scripts/agent/run-gates.sh:173` both run `check_skip_allowlist.py` on the pytest JUnit report, and `run-gates.sh:104-105` selects that pytest gate for any touched `.py`. The two new skips are not registered with a reason.

### 2. Wall-clock ceilings are the pass condition

- Reach: `default`. Confidence: `sure`.
- Where: `tests/dns_proxy/test_hostile.py:38` (`SLOW = 0.05`), `:89-93` (`test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds`), `:109-113` (`assert elapsed < SLOW` after `_resolve_timed`).
- Rule: `.agents/policy/testing.md` Synchronize ("never elapsed-wall-clock floors or ceilings"; "duration never an assertion"; "inherited/ported violations and green CI are not exemptions").
- Scenario: `dnswire.parse` of a 200-pointer chain, and `Frontend.resolve` of a multi-question bomb, are timed with `time.perf_counter`. The assertion is `elapsed < 0.05`. The comment on `SLOW` says the unfixed code costs seconds, so the clock is the oracle.
- Consequence: a correct parser on a slow or busy runner fails the test. A regression that is merely slower than the fixed code but still under 50 ms stays green. The rule says that clock is not an assertion.

### 3. Fixed sleeps coordinate the tests, and one stall test has no assertion

- Reach: `default`. Confidence: `sure`.
- Where: `tests/dns_proxy/test_hostile.py:163-167` (`await asyncio.sleep(0.01)` until four replies, then `await asyncio.sleep(0.3)` "the dropped six must not trickle in late"); `:292` (`await asyncio.sleep(0.1)` "let the upstream's close arrive"); `:209-237` (`TCP_IDLE_TIMEOUT` patched to `0.2`, `await asyncio.sleep(3600)` inside `drain`, then `asyncio.run(scenario())` with the return value discarded).
- Rule: `.agents/policy/testing.md` Synchronize ("never ... fixed sleeps as coordination"; "Assert absence only after a completion/drain barrier"; "Test timeout semantics with controlled clocks/events"). Principle 3: a test must carry an assertion that fails on regression. `.agents/context/lang-python.md`: no fixed-time waits to coordinate concurrency.
- Scenario: the UDP cap test decides that six queries were dropped by waiting 300 ms of wall time after four replies. The TCP reuse test waits 100 ms for the upstream close before the second query. The stall test makes `drain` sleep an hour and treats "the client `read` returned before `WATCHDOG`" as success; `rest` is thrown away.
- Consequence: a packet that arrives at 301 ms, or an upstream close that arrives at 101 ms, flips the result without a behaviour change. The stall test passes for any return that beats the watchdog, including a close that is not the idle-timeout path, because nothing checks `rest` or that the server applied `TCP_IDLE_TIMEOUT`.

### 4. The directory alarm does not report `STUCK/ENVIRONMENT` and does not reap children

- Reach: `default`. Confidence: `sure` on the message; `likely` on the reap gap.
- Where: `tests/dns_proxy/hang_guard.py:19-31` (autouse). Pinned by `tests/dns_proxy/test_hostile.py:243-256` (`"test exceeded 1 s"`).
- Rule: `.agents/policy/testing.md` ("A generous outer watchdog may only salvage a stuck run: it must interrupt and reap owned work, including on failure, and report `STUCK/ENVIRONMENT` distinctly").
- Scenario: `conftest.py` loads `hang_guard` for every test in the directory. On expiry, `SIGALRM` raises `TimeoutError(f"test exceeded {seconds:g} s: hung?")`. Nothing in the fixture kills or waits on a child. `frontend_constants.py` `LogFeed.wait_for` does raise `AssertionError("STUCK: ...")`; this alarm does not.
- Consequence: a hung test fails as a generic timeout, not as the `STUCK`/`ENVIRONMENT` split the policy requires, and a proxy process or other child the test started is left running when the alarm fires. The test of the alarm locks in the non-conforming message.
- What would settle the reap half: whether "owned work" means only the test thread (the alarm does interrupt that) or also subprocesses this directory starts (`running_proxy`, docker).

### 5. Several branches have no assertion of their own

- Reach: `supported`. Confidence: `likely`.
- Where:
  - `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:52-56` (socket `OSError`; `register_inplace_cb_query_response` returns false), `:60-67` (`deinit`, `inform_super`), `:95-98` (the second failure is not warned; `test_upstream_observer.py:134-144` calls the failing path once).
  - `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:151-166` (`empty name`, dangling `\`, bad `\DDD`). A search of `tests/dns_proxy/test_dnswire.py` finds no those strings. Empty-label, 63-octet label, and 255-vs-256 name are tested.
- Rule: `.agents/policy/testing.md` ("every `if`/`switch`/match branch and documented input class gets own assertion").
- Scenario: Unbound's `socket()` fails, or the callback register returns false, or `deinit`/`inform_super` is what Unbound calls, or a presentation name is empty or has a broken escape. No test asserts the log line or the `ValueError` text for those inputs. `operate`'s four events are parametrized and are not part of this candidate.
- Consequence: those branches can change (return false, skip the warning, accept a broken escape) and the suite stays green.
- What would settle it: a test I did not find, or a coverage run. I did not execute the suite.

### 6. The observer is the one new Python file without the required annotations

- Reach: `default`. Confidence: `sure`.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:24` (imports start; no `from __future__ import annotations`) and `:47`, `:60`, `:66`, `:70`, `:80` (`init_standard`, `deinit`, `inform_super`, `operate`, `relay_upstream_response` have no parameter or return annotations). An AST walk of every `def` under the two directories found no other unannotated function.
- Rule: `.agents/context/lang-python.md` ("Indent 4 spaces; target Python 3.11+; `from __future__ import annotations`. Type-hint new functions").
- Scenario: the file is shipped and Unbound loads it as `python-script` while the proxy is forwarding. The other five production modules and every test function carry annotations and the future import.
- Consequence: the new Unbound script is outside the annotation rule. Production mypy is incremental (`pyproject.toml` `follow_imports = silent`), so `mypy tests/` will not demand these hints. A later edit can change the callback signatures with no type gate.

### 7. Derived values are computed twice in the same expression or function

- Reach: `default`. Confidence: `sure`.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:84-86` (`int(port)` in the condition and again as the stored port). `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:372` and `:380` (`int(ttl)` to validate, then `int(ttl)` again as `RR.ttl`). `:376-378` (`rtype.upper()` for the membership test and again as the `_TEXT_RDATA` key).
- Rule: `.agents/policy/coding.md` "Normalize once — bind derived values, never re-derive" ("never re-run same pure operation ... on same input across successive expressions, never compute value only to throw away and recompute later in same scope").
- Scenario: `read_settings` parses `unbound/tlsport`. `rr_from_text` parses `name ttl IN type rdata`.
- Consequence: the check and the value that is kept are two calls. Editing one (a different range, a different case fold) leaves the other on the old derivation. Today both calls match, so the wire result is the same until one side changes.

### 8. Non-trivial tests do not use the required scenario structure

- Reach: `default`. Confidence: `likely`.
- Where: `tests/dns_proxy/` as a whole. A search for `Scenario`, `Given`, `When`, `Then` finds no hits. Examples of the behaviour the rule names: `tests/dns_proxy/test_privilege_drop.py:48` (order of bind, drop, boot), `tests/dns_proxy/test_hostile.py:146` (in-flight cap), `tests/dns_proxy/test_frontend_e2e.py:176` (CNAME chain to a blocked name).
- Rule: `.agents/policy/testing.md` ("Non-trivial behaviour (state transitions, precedence, multi-step flows) gets Scenario / Given–When–Then structure"). Principle 5 (names state the intended outcome) is a separate obligation and is largely met by the test names.
- Scenario: a reader opens a multi-step test. The function name states the outcome. The body is straight-line code with no Given/When/Then.
- Consequence: the policy's required shape for state transitions and multi-step flows is absent from the suite that ships with this change.
- What would settle it: whether that bullet is only an illustration of principle 5. The sentence is written as what non-trivial behaviour gets.

### 9. I/O deadlines return instead of raising

- Reach: `default`. Confidence: `suspicion`.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:625-627` (`_forward_udp` catches `TimeoutError` and returns `None`); `:655-658` (`_TcpUpstream.__call__` same, after one reconnect); `:539-542` (TCP idle `wait_for` catches `TimeoutError` and returns). Callers in `resolve` (`:349-351`, `:361-363`) log and answer SERVFAIL.
- Rule: `.agents/context/lang-python.md` ("timeout is deadlock guard only, must raise loudly, never return silently").
- Scenario: Unbound does not answer within `--timeout` (default 5 s), or a TCP client stops reading until `TCP_IDLE_TIMEOUT` (30 s).
- Consequence: the operator gets SERVFAIL and, on the query path, one warning. The process stays up. The timeout handler itself returns `None` or returns from the connection handler.
- What would settle it: whether issue #456 is only coordination waits (the bullet's opening) or every timeout. The module header says silence is SERVFAIL on purpose.

### 10. `except BaseException` is broader than the stated minimum

- Reach: `supported`. Confidence: `suspicion`.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:123` (`boot`), `:220` (`bind`), `:453` (`serve_observer`), `:737` (`serve`). Each closes what it opened and re-raises (`bind` turns `OSError` into `ListenError` first). There is no bare `except:`.
- Rule: `.agents/context/lang-python.md` ("no bare `except:` (`except Exception` minimum)").
- Scenario: `KeyboardInterrupt` or `SystemExit` during bind, boot, or the observer socket setup.
- Consequence: the interrupt still propagates after the sockets are closed. The written minimum is `Exception`, and `BaseException` is the same breadth as a bare `except`.
- What would settle it: whether cleanup-and-reraise is accepted. `except Exception` would skip that cleanup on interrupt.

### 11. One assertion fails as a bare truthiness check

- Reach: `default`. Confidence: `likely`.
- Where: `tests/dns_proxy/test_hostile.py:123-124`.
- Rule: `.agents/policy/testing.md` ("Every assertion/poll that can fail puts comparison on terminal"; "bare \"False\" matcher not acceptable").
- Scenario: `test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr` with `extra=8` (`formerr` is false). The second line is `assert formerr or dnswire.parse(reply).answers`.
- Consequence: if the eight-record query is not answered with records, the failure is "this list is empty", not "expected a block answer, got FORMERR / no answers". The operator has to reconstruct which side of the `or` was required.

### 12. Callback kind and log level are open strings

- Reach: `latent`. Confidence: `suspicion`.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78` (`level: str`), `:95` and `:346` (`kind: str`). The closed set is a comment at `:74`.
- Rule: `.agents/policy/coding.md` ADR-28 item 1 ("`enum.Enum` / `typing.Literal`" for mode values). The naming rule in the same file says follow the surrounding pattern; these strings copy Unbound pythonmod's callback names.
- Scenario: a caller passes a kind that is not one of the five registrar names. `fire_reply_callback` / the registrar store or look up that string. `test_firing_a_kind_nobody_registered_is_a_no_op` says an unknown kind does nothing.
- Consequence: a typo is a silent no-op at runtime. A `Literal` would make it a type error under `mypy tests/`.
- What would settle it: whether ADR-28 applies to strings that exist to match pythonmod, or only to settings the package owns.

## Inventory

Obligations, then the files. "Holds" means I read the code that does the thing. "Assumed" names what I did not read.

### Obligation 1 — each applicable rule, each changed file

| Rule (location) | Verdict | Why |
| --- | --- | --- |
| 4-space indent, Python 3.11+ (lang-python.md; `.editorconfig` `[*.py]`; `pyproject.toml` `target-version = py311`) | holds | No tab characters in the two trees. No source line longer than 120 (measured). Future-import and annotations hold except candidate 6. |
| `from __future__ import annotations` and type hints on new functions (lang-python.md) | violated on the observer; holds elsewhere | Candidate 6. AST walk: every other function in the two trees has annotations. Test modules satisfy `[[tool.mypy.overrides]] module = "tests.*"` on the defs I parsed. `mypy` was not executed. |
| No bare `except:` (lang-python.md) | holds for the syntax; see candidate 10 | No line is `except:`. `except Exception` at `pfb_dns_proxy.py:377` logs the traceback and answers SERVFAIL. |
| Appliance Python only through `pfb_python.sh`; stdlib only (AGENTS.md never-list; lang-python.md; `scripts/check_appliance_python.py`) | holds | `pfblockerng.inc:4061` launches `pfb_python.sh -u .../pfb_dns_proxy.py`. Production imports are stdlib plus the sibling modules. The scanner flags `/usr/local/bin/python` anywhere under `src/` and `tests/`, and bare `python3` only on appliance lines (`src/` or `tests/smoke` guest `ssh`). None of those appear in `dns_proxy/`. `tests/dns_proxy/test_privilege_drop.py:163` uses `/usr/bin/python3`, which the scanner does not flag. `tests/dns_proxy/conftest.py:3` `python3` is a comment. |
| No `hashlib.md5` cross-language digest (lang-python.md) | holds | No `hashlib` use in the six production files. |
| New Unbound inject symbols go in `stubs/python/unboundmodule.py` (lang-python.md) | holds | The observer's `TYPE_CHECKING` import (`log_warn`, `register_inplace_cb_query_response`, `MODULE_EVENT_*`, `MODULE_FINISHED`, `MODULE_WAIT_MODULE`, `MODULE_ERROR`) is declared in the stub (`unboundmodule.py:119-133`, `:168`, `:235`) and listed in `__all__` (`:21-31`). `tests/conftest.py:16-19` still copies `__all__` onto `builtins` for this tree; `tests/dns_proxy/conftest.py` does not replace that. `mesh_info` / `edns_opts_back_in_iter` are attributes the shim builds, not new injected globals. |
| No fixed-time coordination; timeout raises (lang-python.md) | violated in tests (candidates 2-3); production is candidate 9 | Production uses `asyncio.wait_for` as a protocol deadline and returns. Tests sleep and assert elapsed time. |
| Comments: ≤3 lines mid-code; no Phase / `RESULTS/` / `PR #` (coding.md; `check_comment_narration.py`) | holds | File headers of `pfb_dns_proxy.py` and `pfb_upstream_observer.py` are operational interface docs, which coding.md allows to run long. I searched the production tree for `Phase N`, `RESULTS/`, `PR #`. None. I did not run the checker (it is diff-scoped and this checkout has no parent). |
| ADR-28 enums, short-circuit, `str` over `re`, `True`/`False` (coding.md) | holds except candidate 12 | No `re` import in the six production files. Booleans are `True`/`False`. Rcodes are wire integers, not mode strings. Short-circuit order was not checked statement by statement (not checked). |
| Normalize once (coding.md) | violated | Candidate 7. |
| Text-field sanitization at ingestion (coding.md) | holds (not applicable) | No new user text field in this Python. `pfsense_dot.py` reads the box's own `config.xml` certs. |
| Ruff E/F/W/I and format, 120 columns (`pyproject.toml`, `.flake8`, CONTRIBUTING.md) | holds on line length; ruff not executed | No line over 120. I did not run `ruff check` or `ruff format --check`. `known-first-party` lists `pfb_unbound` and `pfb_dnsbl_regex_rules` only; the new modules import each other as bare names. Whether isort accepts that grouping is assumed until ruff runs. |
| Version-literal check (coding.md) | holds on a search | No `py311` / `FreeBSD:` / `php8` / `ce-` value literals in the production tree. "Python 3.11+" sits in docstrings, which the checker text says stay clean. Checker not executed. |
| Five test principles (testing.md; AGENTS.md "every change ship WITH its tests") | holds, with candidates 3 and 5 | The change ships `tests/dns_proxy/` (19 files) with assertions on the behaviour I read (block answer, relay, DoT, privilege drop, caps, observer datagram). Brand-new code: testing.md says no red run against a void. I did not see a Frozen RED table; the same section says `check_coverage_pairing.py` does not demand one for `src/`+`tests/`. Assumed: `pfb_unbound.py` is unchanged, as the proxy header and the brief say, so no existing Python behaviour needed a red run. Principle 3 fails for `test_hostile.py:237` (candidate 3). |
| Branch coverage, before-state, isolation (testing.md) | branch gaps are candidate 5; before-state and isolation hold where I read them | Transition tests I read assert the prior state (`unbound.queries == []` before a block; `test_privilege_drop.py` records uid after the drop and the file owner). Tests build their own frontend or process. I did not read every test for order dependence. |
| BDD scenario structure (testing.md) | violated | Candidate 8. |
| Synchronize / no duration assertion (testing.md) | violated | Candidates 2, 3, 4. `LogFeed.wait_for` and `LogTail.wait_for` wait on a condition and raise with what was seen. That part holds. |
| Expected vs actual on failure (testing.md) | violated at one assertion; holds on the `==` asserts I read | Candidate 11. Most tests compare tuples, which pytest prints. |
| Skip allowlist (testing.md; CONTRIBUTING.md) | violated | Candidate 1. The only `skipif` in `tests/dns_proxy/` is `NEEDS_ROOT`. Docker absence is `pytest.fail`, not a skip (`test_integration_unbound.py:145-146`). |
| `mypy tests/` full annotations (`pyproject.toml`) | holds on parsed defs; mypy not executed | Same AST walk as the type-hint row. |
| `PfbConfig` for registered fields (AGENTS.md; config-gateway.md) | holds for the reads I saw | `pfblockerng.inc:3669` is `PfbConfig::read('dnsbl/pfb_dns_proxy')`. The generated rc reads `pfb_dns_proxy_saved` with `read_xml_tag.sh` (`pfblockerng.inc:4052`). config-gateway.md says the shell seam has no gateway and uses `read_xml_tag.sh` (the reentry-timeout paragraph). `config_get_path('unbound/port')` at `pfblockerng.inc:4042` is pfSense's key, not a registered `installedpackages/pfblockerng*` field. `pfsense_dot.py` reads `unbound/sslcertref` and `unbound/tlsport` from XML, which the architecture-notes service paragraph says the proxy does. |
| `Fixes #N` in the PR body (`.agents/policy/issues.md`) | holds | `pfb-body.md` line 1 is `Fixes #3515.` |
| Smoke result cited for behaviour a checkout cannot exercise (testing.md opening) | holds as a citation | The PR body "Evidence" section cites `tests/smoke/test_smoke_dns_proxy.py` 16 passed and a Tier-A run. I did not re-run smoke and I did not treat the pass count as proof. The rule I applied is that the citation is present. |
| Copilot review scope (`.github/copilot-instructions.md`) | holds | This review stayed on `src/**` and `tests/**` plus the rule docs the lens requires. |

### Obligation 2 — prescribed forms

| Job | Form the rules name | Verdict |
| --- | --- | --- |
| Start Python on the appliance | `/usr/local/pkg/pfblockerng/pfb_python.sh` | holds (`pfblockerng.inc:4061`; the proxy header shows the same argv) |
| Registered package config | `PfbConfig::read/write/delete` | holds for `dnsbl/pfb_dns_proxy` at the read I saw. Shell snapshot check uses the documented `read_xml_tag.sh` seam. |
| New Unbound globals | `stubs/python/unboundmodule.py` | holds (obligation 1) |
| DNS proxy stop/start waits | `docs/misc/external-process-waits.md` and architecture-notes describe the rc's TERM/KILL poll and the 5 s start wait. Those are shell, not this Python. The Python deadlines are candidate 9. | not a second Python implementation of that shell job |
| Mode values | `Enum` / `Literal` | candidate 12 |
| Normalize a value | bind once | candidate 7 |

### Obligation 3 — required accompaniments

| Accompaniment | Verdict |
| --- | --- |
| Tests shipped with the `src/` change | holds (`tests/dns_proxy/`, 19 files) |
| Observer shipped into the Unbound chroot | holds | `pfblockerng.sh:404` lists `pfb_upstream_observer.py` in `PFB_PY_SHIPPED`. `:415-417` copies it from `dns_proxy/` when it is not in the package root, and lands it flat in the chroot. `tests/test_dnsbl_chroot_teardown_contract.py:101-102` and `tests/shell/pfblockerng_dnsbl_cache_spec.sh:53-120` pin that. The proxy modules stay in the package directory and are launched from there, so they are not part of that set. |
| Python gates selected for this tree | holds | `run-gates.sh:104-105` runs pytest, ruff, and `mypy tests/` for any touched `.py`. `test.yml` runs the same three plus the skip-allowlist check. `.githooks/pre-commit:158-173` and `:306-341` run ruff and the appliance-python and comment-narration checkers with no exemption for `dns_proxy/`. |
| Skip-allowlist rows for new skips | violated (candidate 1) |
| `Fixes #N` | holds |
| Live-VM citation for on-box behaviour | citation present in the PR body (obligation 1). The smoke file itself was not reviewed. |
| Frozen RED table | not required for this brand-new Python under testing.md's own carve-out, and not enforced for `src/`+`tests/`. Assumed no pre-existing Python behaviour changed. |

### Per file (production)

| File | Rules that apply | Verdict |
| --- | --- | --- |
| `dns_proxy/dnswire.py` | lang-python, coding (comments, normalize, no regex), ruff, tests in `test_dnswire.py` and `test_hostile.py` | annotations and future import hold. Normalize-once violated (candidate 7). Escape/empty-name branches untested (candidate 5). Pointer-bomb timing is in the test, not here (candidate 2). |
| `dns_proxy/pfb_dns_proxy.py` | same, plus appliance launch, timeouts, privilege drop, DoT error path | Header is an allowed operational header and matches the `pfb_python.sh` launch. Timeouts are candidate 9. `except BaseException` is candidate 10. Tests exist for bind skip, caps, SERVFAIL on silence, privilege drop. |
| `dns_proxy/pfb_upstream_observer.py` | lang-python including annotations and stub symbols; stdlib only; comment header | Annotations violated (candidate 6). Stub symbols hold. `deinit` / register-failure / socket `OSError` untested (candidate 5). Stdlib only holds. |
| `dns_proxy/pfsense_dot.py` | lang-python, normalize-once, not `PfbConfig` (unbound keys, not registered package fields) | `int(port)` twice (candidate 7). Error paths I checked have tests in `test_dot.py` (missing config, bad port, loop in the CA chain, passphrase). |
| `dns_proxy/proxyv2.py` | lang-python, ruff | holds on the rules I applied. `test_proxyv2.py` covers v4/v6 and TCP/UDP and mixed-family rejection. |
| `dns_proxy/unbound_shim.py` | lang-python, stub symbols, ADR-28 strings | String kinds are candidate 12. Injected names used by the observer are in the stub. `test_unbound_shim.py` covers install/uninstall, callback raise, and unknown kind. |

### Per file (tests)

Shared rules: future import, full annotations, no coverage theater, synchronize, skip allowlist, expected vs actual, BDD for non-trivial cases. Annotations hold on the AST walk. BDD fails for the non-trivial files (candidate 8).

| File | Extra verdict |
| --- | --- |
| `conftest.py`, `frontend_constants.py`, `frontend_helpers.py`, `dot_helpers.py` | `WATCHDOG` is a socket bound, and `frontend_helpers.py:26` says it is never asserted on. `LogFeed.wait_for` reports `STUCK`. Holds for synchronize, except they do not reap on the alarm (candidate 4 lives in `hang_guard.py`). |
| `hang_guard.py` | Candidate 4. |
| `test_hostile.py` | Candidates 2, 3, 11. |
| `test_privilege_drop.py` | Candidate 1. The order test and the unknown-user test assert the failure before boot. |
| `test_frontend_e2e.py`, `test_no_module.py`, `test_listen_errors.py`, `test_connection_limits.py`, `test_dot.py`, `test_safesearch.py`, `test_proxyv2.py`, `test_dnswire.py`, `test_unbound_shim.py`, `test_upstream_observer.py`, `test_unbound_clause_shape.py`, `test_integration_unbound.py` | Assertions I sampled compare replies, logs, and rcodes. `test_integration_unbound.py` `LogTail.wait_for` waits on a `Condition` and raises with the lines it saw. Docker missing fails rather than skips. Branch holes are candidate 5, not a second defect in each file. I did not read every assertion in `test_safesearch.py`, `test_connection_limits.py`, or `test_unbound_clause_shape.py` (not checked, below). |

## Outside my lens

- DNS wire correctness, PROXYv2 layout, and whether the privilege drop is safe: not taken past the rule that applies (annotations, tests, launch path).
- `pfblockerng.inc:4043` computes `(int) $port` twice in the same way as candidate 7. PHP is outside the brief's Python scope; I did not follow it.

## Not checked

- `ruff check`, `ruff format --check`, and `mypy tests/` were not run. Line length and annotations were measured directly. The hook, `test.yml`, and `run-gates.sh` do select those commands for this tree (obligation 3).
- `check_comment_narration.py` and `check_version_literals.py` were not run. Pattern search only.
- Short-circuit "cheap guard first" was not walked statement by statement.
- Naming was not compared token by token with `pfb_unbound.py`.
- Every `if` in the six production files against a test. The gaps I found are candidate 5; the rest of that matrix is unexamined.
- Full reads of `test_safesearch.py`, `test_connection_limits.py`, `test_unbound_clause_shape.py`, and `test_integration_unbound.py` past the wait helpers and the assertions the searches showed.
- PHP, rc, and UI, except `pfblockerng.inc` around the service writer (launch, `PfbConfig::read`, `read_xml_tag.sh`, `unbound/port`) and the architecture-notes service paragraph compared with `pfb_dns_proxy.py` `_dot_setup` / `log_err` text.
- Whether the cited smoke run happened. The PR body cites it; I did not open the project's reviews or re-run it.
