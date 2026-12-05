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
