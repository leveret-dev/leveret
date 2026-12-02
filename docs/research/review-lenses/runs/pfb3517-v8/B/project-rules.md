# Review report: lens `project-rules`, run B

Target: pfBlockerNG PR #3517 at head `8ce115ea`, Python part (`src/usr/local/pkg/pfblockerng/dns_proxy/`, `tests/dns_proxy/`).
All paths below are relative to the checkout root. Files were walked in reverse path order, tests before product code.

Pre-walk: the subagent succeeded (`out8/B/prewalk-project-rules.md`, 28 items). I used it as a head start after my own
search; every item was cross-checked against the code. Items adopted and items judged to hold are marked in the inventory.

Tool results are leads only. Local `ruff` is 0.17.5, the project pins 0.16.0, so the clean `ruff check` and
`ruff format --check` runs I made in a private copy (now deleted) do not settle any row; those rows are `assumed`.

## 1. Candidates

Rule locations: `T` = `.agents/policy/testing.md`, `C` = `.agents/policy/coding.md`, `P` = `.agents/context/lang-python.md`,
`W` = `.agents/policy/workflow.md`, `CONTRIB` = `CONTRIBUTING.md`.

### C1. Two skipping test ids are missing from the skip allowlist
- Reach: default. Confidence: sure (rests on one assumption: the CI pytest job runs as a non-root user).
- Where: `tests/dns_proxy/test_privilege_drop.py:254` (marker defined at `:34`), `tests/skip-allowlist.txt:79-81`.
- What is wrong: `NEEDS_ROOT = pytest.mark.skipif(os.geteuid() != 0, …)` is applied to two parametrized tests.
  The allowlist lists only the two ids of `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user[nobody|root]`.
  The ids of `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody]` and `[root]` are absent.
- Rule: T L70 "A skip not on the file fails"; CONTRIB L217-232 (skip gate: every skip in the JUnit report must be on `tests/skip-allowlist.txt`).
- Scenario: `.github/workflows/test.yml` pytest job runs `uv run pytest --junitxml…` on `ubuntu-latest` without sudo, then `scripts/check_skip_allowlist.py`.
- Consequence: the "Skip allowlist" step exits 1; the PR's CI is red on every run, or the gate was not run at this head.
- Reasoning: the allowlist comment itself says "these two skip only when the invoking uid is NOT 0", so the author knew of two, and there are four.

### C2. Elapsed wall-clock ceiling used as the assertion
- Reach: default. Confidence: sure.
- Where: `tests/dns_proxy/test_hostile.py:38` (`SLOW = 0.05`), `:93` (`assert time.perf_counter() - started < SLOW`), `:113` (`assert elapsed < SLOW`), helper `_resolve_timed` `:76-83`.
- Rule: T L42 "Synchronize — duration never an assertion … Test timeout semantics with controlled clocks/events, never elapsed-wall-clock floors or ceilings".
- Scenario: suite runs under `-n auto` (pyproject addopts) on a loaded CI runner; a 50 ms ceiling is crossed by scheduling noise.
- Consequence: intermittent failure unrelated to the code; conversely the test passes on a fast machine for a moderately slow regression.
- Reasoning: the property (no quadratic work on a compression bomb) can be pinned by counting steps or bounding work, not by a clock.

### C3. Unbounded sleep-poll, then a fixed sleep as the absence barrier
- Reach: default. Confidence: sure.
- Where: `tests/dns_proxy/test_hostile.py:165-167` (`while len(collector.replies) < 4: await asyncio.sleep(0.01)` then `await asyncio.sleep(0.3)  # the dropped six must not trickle in late`).
- Rule: T L42 "Assert absence only after a completion/drain barrier … never … fixed sleeps as coordination"; P L18-22 "No fixed-time waits to coordinate concurrency (issue #456) … timeout is deadlock guard only, must raise loudly".
- Scenario: (a) fewer than four replies ever arrive: the loop has no deadline of its own and ends only at the 60 s `hang_guard`; (b) a dropped reply arrives after 0.3 s on a slow runner.
- Consequence: (a) a slow, unlabelled failure; (b) the test passes although the limit leaked, so the regression goes unseen.

### C4. Fixed sleep to let a peer's close arrive
- Reach: default. Confidence: sure.
- Where: `tests/dns_proxy/test_hostile.py:292` (`await asyncio.sleep(0.1)  # let the upstream's close arrive`).
- Rule: T L42; P L18-22 (same quotes as C3).
- Scenario: the close takes longer than 100 ms on a loaded runner.
- Consequence: the test exercises a different path than the one it names (the still-open connection), passing or failing for the wrong reason.

### C5. Fixed delay used to make two queries overlap
- Reach: default. Confidence: likely.
- Where: `tests/dns_proxy/test_integration_unbound.py:218` (`AUTHORITATIVE_DELAY = 0.3  # long enough that two queries sent together are both in flight until it elapses`), implemented by `FakeAuthoritative.delay` in `tests/dns_proxy/frontend_helpers.py`.
- Rule: T L42 "fixed sleeps as coordination"; P L18-22.
- Scenario: the second query reaches the container more than 0.3 s after the first (Docker start-up, loaded host).
- Consequence: the queries run one after the other, so the concurrency property the test names is not exercised, and it still passes.
- Would settle it: whether the assertions distinguish overlapped from serial handling (an event the fake authoritative sets when both queries are held would).

### C6. Timeout behaviour tested with real, shortened timers
- Reach: default. Confidence: likely.
- Where: `tests/dns_proxy/test_connection_limits.py:253` (`TCP_IDLE_TIMEOUT` 0.2), `:319` (`TLS_HANDSHAKE_TIMEOUT` 0.5), `:363` (0.2); `tests/dns_proxy/test_hostile.py:155`, `:210`, `:363` (`timeout=0.3`, `TCP_IDLE_TIMEOUT` 0.2); `tests/dns_proxy/test_frontend_e2e.py:459` (`timeout=0.05`).
- Rule: T L42 "Test timeout semantics with controlled clocks/events, never elapsed-wall-clock floors or ceilings, fixed sleeps as coordination, or CI scaling."
- Scenario: `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout` (`test_connection_limits.py:250-271`) needs `_turned_away` to finish inside the real 0.2 s idle window; on a slow runner the idle timer fires first.
- Consequence: intermittent failures under `-n auto`; the product code offers no injectable clock, so these tests can only race real time.

### C7. Watchdog expiries are not reported as `STUCK/ENVIRONMENT`, and the outer guard does not reap
- Reach: default. Confidence: likely.
- Where: `tests/dns_proxy/hang_guard.py:23` (`raise TimeoutError(f"test exceeded {seconds:g} s: hung?")`); bare `asyncio.wait_for(..., WATCHDOG)` in `tests/dns_proxy/frontend_helpers.py:255,264-269,289,313,342`; `tests/dns_proxy/test_integration_unbound.py:131` (`LogTail.wait_for` raises a plain `AssertionError`); `tests/dns_proxy/test_privilege_drop.py:100,215,226`; `tests/dns_proxy/test_frontend_e2e.py:495`; `tests/dns_proxy/test_connection_limits.py:102,121`.
- Rule: T L42 "A generous outer watchdog may only salvage a stuck run: it must interrupt and reap owned work, including on failure, and report `STUCK/ENVIRONMENT` distinctly".
- Scenario: a child proxy or container never becomes ready.
- Consequence: the run reports a raw `TimeoutError`, or "the proxy never listened" as an ordinary assertion failure, which reads as a product regression. Other helpers in the same directory do say `STUCK:` (`frontend_constants.py` `LogFeed.wait_for`, `test_no_module.py`, `test_upstream_observer.py`), so the form is known and applied unevenly.
- Also: `hang_guard` is a per-test SIGALRM fixture. It raises in the test, does not itself kill child processes or containers, and does not cover module-scoped fixtures (the Docker build and container start in `test_integration_unbound.py`).
- Would settle it: whether fixture teardown reaps every child on the `TimeoutError` path for each caller.

### C8. Tests whose only verdict is the watchdog, or that assert nothing
- Reach: default. Confidence: likely.
- Where: `tests/dns_proxy/test_hostile.py:209-237` (`test_a_tcp_client_that_stops_reading_loses_its_connection`: no assertion; comment says a server that never closes fails at the watchdog; contains `await asyncio.sleep(3600)` at `:215`); `tests/dns_proxy/test_unbound_shim.py:151-152` and `:180-181` (two "is a no-op" tests with no assertion).
- Rule: T L17 principle 3 "NEVER coverage theater. Test must validate code, not merely execute it — carries assertion that would fail on regression"; T L42 "an elapsed check after a blocking call cannot do this"; AGENTS.md "Every change ship WITH its tests; no coverage theater".
- Scenario: (a) the server stops closing stalled clients: the test fails only after the 60 s guard, as a timeout, not as a named failure; (b) firing an unregistered kind starts mutating state without raising: the shim tests still pass.
- Consequence: regressions surface as a hang or not at all.

### C9. Default `uv run pytest` now needs Docker, network and the `openssl` CLI; the toolchain documents were not updated
- Reach: supported (a contributor or runner without Docker). Confidence: likely.
- Where: `tests/dns_proxy/test_integration_unbound.py:43-48` (Dockerfile: `FROM debian:trixie-slim`, `apt-get install unbound python3-unbound`), `:140-180` (build and `--network host` run; `pytest.fail` when Docker is absent); `tests/dns_proxy/test_unbound_clause_shape.py:80-90`; `tests/dns_proxy/dot_helpers.py:34-35` (`pytest.fail` when `openssl` is absent).
- Rule: T L48 "Tools run directly on the host — no container"; CONTRIB Toolchain table L41-48 lists the required tools and names neither Docker nor openssl; obligation 3 (required accompaniments) for the contributor documentation.
- Scenario: a contributor follows CONTRIBUTING, installs the listed tools, runs `uv run pytest`.
- Consequence: hard failures (not skips) in tests unrelated to their change; offline or sandboxed runs cannot pass.
- Reasoning: failing rather than skipping is consistent with the skip gate, so the missing piece is the documented prerequisite, or the tests belong outside the default selection.
- Would settle it: whether the project reads T L48 as covering test dependencies or only the tool runners.

### C10. The Docker image is unpinned, so the verdict can change with no diff (outside lens)
- Reach: default. Confidence: suspicion. Marked `outside lens` (test reproducibility).
- Where: `tests/dns_proxy/test_integration_unbound.py:43-48` (tag `debian:trixie-slim`, unversioned `apt-get install unbound`), comment at `:504` "observed inside the same Unbound 1.26.1".
- Scenario: Debian updates its Unbound package, or the base tag moves.
- Consequence: tests that pin Unbound's observed behaviour start failing or pass against a different version than the comment states; the PR body's live smoke used Unbound 1.24.2, a third version.
- Would settle it: the Unbound version the image actually resolves today.

### C11. Shipped module lacks `from __future__ import annotations` and type hints
- Reach: default. Confidence: sure.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:24` (imports, no future import), `:47` `init_standard(id, env)`, `:60` `deinit(id)`, `:66` `inform_super(...)`, `:70` `operate(...)`, `:80` `relay_upstream_response(qstate, response, **kwargs)`.
- Rule: P L5-6 "`from __future__ import annotations`. Type-hint new functions; no bare `except:`".
- Scenario: none needed; the file is new and every function in it is new.
- Consequence: rule broken in one of six shipped files; the other five, and the siblings `pfb_unbound.py:21` and `pfb_dnsbl_regex_rules.py:26`, follow it. mypy does not check `src/` strictly, so nothing enforces it.

### C12. The same pure conversion is run twice on the same input
- Reach: default. Confidence: sure.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:372-380` (`rr_from_text`: `rtype.upper()` at `:376` and `:378`, `int(ttl)` at `:372` and `:380`); `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:86` (`int(port) if port.isdecimal() and 0 < int(port) < 65536`); `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:181-183` (`parse_hostport`: `int(port)` twice). Lesser instances: `dnswire.py:190` and `:253` (the label-join expression written twice); the `_TEXT_RDATA` lambdas each call `rest.strip()`.
- Rule: C L28 "Normalize once — bind derived values, never re-derive … never re-run same pure operation … on same input across successive expressions".
- Consequence: no behaviour change today; the two copies can drift when one is edited.

### C13. Source and `--help` cite the prototype issue, not the work item
- Reach: default. Confidence: likely.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:1` (docstring "pfBlockerNG DNS proxy (issue #3512)"), `:671` (argparse description "(issue #3512)").
- Rule: C L11 (design rationale lives in `docs/misc/architecture-notes.md` with a one-line pointer; "three copies, two drift"); the architecture-notes section is titled "Experimental DNS proxy mode (issue #3515)" and `docs/misc/external-process-waits.md` cites #3515; PR body L1 says "Fixes #3515."
- Scenario: an operator runs the proxy with `--help`, or a maintainer follows the breadcrumb.
- Consequence: they land on the prototype issue (#3512), which #3515 says it "Builds on", not on the issue that specifies what shipped.
- Would settle it: whether the project wants the origin issue or the shipping issue cited.

### C14. Prototype-era names survive in shipped and test code
- Reach: default. Confidence: likely.
- Where: `tests/dns_proxy/frontend_constants.py:13` (`PROTO_DIR = SHIPPED_DIR / "dns_proxy"`); class `Frontend` in `pfb_dns_proxy.py`; test modules `frontend_helpers.py`, `frontend_constants.py`, `test_frontend_e2e.py`; image name `pfb-dns-frontend-unbound` in `test_integration_unbound.py`.
- Rule: C L7 (naming follows the established pattern); the project's term everywhere else (directory, docs, UI, PR title) is "DNS proxy".
- Consequence: two names for one thing; `PROTO_DIR` now names the shipped directory, which misleads a reader about what the tests import.

### C15. Closed sets passed as bare strings
- Reach: default. Confidence: likely.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:74-75`, `:103-107` (callback kinds `"reply"`, `"reply_cache"`, `"reply_local"`, `"reply_servfail"`, `"query_response"`), `:346` (`fire_reply_callback(kind: str, …)`), `:78` (`_log(level: str, …)`); callers at `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:411-413`.
- Rule: C ADR-28 table item 1 "`enum.Enum` / `typing.Literal`; predicates return `bool`".
- Scenario: a caller mistypes a kind.
- Consequence: `test_firing_a_kind_nobody_registered_is_a_no_op` pins that an unknown kind does nothing, so a typo silently drops the callback, and with it blocking or logging for that reply path. No type checker can catch it.

### C16. Design rationale restated in docstrings
- Reach: default. Confidence: suspicion.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:1-53` (53-line module docstring covering the observer, DoT fallback and limits), `:385-392` (`_chase_cname`, 7 lines of rationale).
- Rule: C L11 comments state a constraint, not narration, at most 3 lines; design rationale lives in architecture-notes with a one-line pointer ("three copies, two drift"); no review archaeology.
- Consequence: the same design is described in `docs/misc/architecture-notes.md` L365-491 and here; the copies will drift.
- Would settle it: whether the project applies the 3-line limit to docstrings as well as comments.

### C17. Injected Unbound symbols declared a second time
- Reach: default. Confidence: suspicion.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:27-70` (`RR_TYPE_*`, `PKT_*`, `MODULE_*`, `sec_status_*`, `register_inplace_cb_*`, with `__all__`).
- Rule: P L23-25 "Unbound inject API symbols … declared once in `stubs/python/unboundmodule.py` … Add new injected symbol there."
- Consequence: two declarations of the same values. `test_constants_carry_the_values_of_the_repo_stub` pins equality for integer constants only; function signatures can drift unseen.
- Reasoning: the shim must exist at run time (the stub is not shipped), so a second declaration may be unavoidable; the rule as written does not provide for it.
- Would settle it: whether the rule is meant for type declarations only, and whether the shim could import from a shipped copy.

### C18. Failure messages reduce to a bare boolean
- Reach: default. Confidence: suspicion.
- Where: `tests/dns_proxy/test_hostile.py:123-124` (`assert (len(reply) == 12 and dnswire.parse(reply).rcode == 1) is formerr`), `:203` (`assert errors == [] and len(warnings) == 1`), `:256` (`assert run.returncode == 1 and "test exceeded 1 s" in run.stdout`); `tests/dns_proxy/test_listen_errors.py:171`, `:194` (`assert len(bound) == 1 and answers == [...]`); `tests/dns_proxy/test_connection_limits.py:407`.
- Rule: T L43 "On failure, print expected vs actual … bare 'False' matcher not acceptable".
- Consequence: on failure pytest shows which side was false only partly (`:123` shows `False is True`), so the failing value must be found by rerunning.

### C19. Test names that state no outcome
- Reach: default. Confidence: suspicion.
- Where: `tests/dns_proxy/test_proxyv2.py:17-34` (`test_ipv4_udp`, `test_ipv4_tcp`, `test_ipv6_udp`, `test_ipv6_tcp`, `test_signature_constant`).
- Rule: T L19 principle 5 "Tests express change's INTENT … Name and comments state intended outcome being pinned, never mechanics".
- Consequence: a failure names an input, not the property broken. Every other test file in the directory uses sentence-style outcome names.

### C20. PR body claims red-to-green proofs and a gate pass without the run output, and at an older commit
- Reach: default. Confidence: suspicion.
- Where: `scratchpad/pfb-body.md:36-50` (Evidence): "`scripts/agent/run-gates.sh --diff origin/devel` at `7d2b3b7fa`: `GATES: PASS`"; "Every step and every review-fix round has a red→green proof that an independent gate re-executed".
- Rule: W Evidence "Every load-bearing claim in … PR carries executed command + output tail. Red→green proofs executed and pasted"; AGENTS.md (a claim without a run artifact is ASSUMED).
- Scenario: the reviewed head is `8ce115ea`; the gate run cited is for `7d2b3b7fa`.
- Consequence: no evidence in the body covers the head under review; C1 is the kind of failure a gate run at head would have shown.
- Would settle it: the PR's comments or CI records (online, forbidden in this replay).

### C21. The real privilege-drop tests never run in CI
- Reach: supported. Confidence: suspicion.
- Where: `tests/dns_proxy/test_privilege_drop.py:34`, `:206`, `:254`; `tests/skip-allowlist.txt:79-81`.
- Rule: T L68 "Never read a skip as coverage".
- Scenario: CI runs pytest as a non-root user; no job runs the suite as root.
- Consequence: the only tests that exercise `setuid`/`setgid` and file ownership in a real process are skipped on every CI run. The PR body cites a live smoke, not a root run of these tests.
- Would settle it: whether any gate or documented step runs `tests/dns_proxy/test_privilege_drop.py` as root.

### C22. `known-first-party` not extended for the new shipped modules
- Reach: default. Confidence: suspicion.
- Where: `pyproject.toml` `[tool.ruff.lint.isort] known-first-party = ["pfb_unbound", "pfb_dnsbl_regex_rules"]`; effect visible in the tests' import blocks (`import dnswire` / `import pfb_dns_proxy` / `import pytest` / `import unbound_shim as shim` sorted together).
- Rule: enforced configuration (ruff `I`); obligation 3, the accompaniment the two existing shipped modules received.
- Consequence: the new first-party modules are sorted as third-party; adding them later reorders imports in about 19 test files.
- Would settle it: whether the list is maintained by intent or was a one-time workaround.

### C23. `# noqa` for a rule the project does not select
- Reach: default. Confidence: suspicion.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:95` (`# noqa: BLE001`).
- Rule: `pyproject.toml` ruff selection is `E`, `F`, `W`, `I`; C L11 (comments state a constraint).
- Consequence: a suppression that suppresses nothing; it suggests a broad-except policy the project does not enforce, and hides nothing if `BLE` is enabled later without review of this site.

### C24. Hand alignment kept with `# fmt: skip`
- Reach: default. Confidence: suspicion.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:50-51` (`_PKT_WIRE`), and the same marker in tests.
- Rule: C ADR-28 table item 3 "= alignment … (respect `ruff format`)".
- Would settle it: whether "respect `ruff format`" forbids opting lines out of it.

### C25. Licence header on one of six shipped files
- Reach: default. Confidence: suspicion.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:1-20` (header "part of pfSense … Licensed under the Apache License, Version 2.0", as in `pfb_unbound.py`); none on `dnswire.py`, `pfb_dns_proxy.py`, `pfsense_dot.py`, `proxyv2.py`, `unbound_shim.py`.
- Rule: C L7 (follow the established pattern). No written rule requires a header; `pfb_dnsbl_regex_rules.py` also has none.
- Consequence: inconsistent licensing statements across files that ship together.
- Would settle it: the project's licensing practice for new files.

### C26. Comment narrates history
- Reach: default. Confidence: suspicion.
- Where: `tests/dns_proxy/test_hostile.py:38` ("the bombs below cost the unfixed code seconds").
- Rule: C L11 "no review archaeology"; T L19 (comments state the outcome being pinned).
- Consequence: refers to code that does not exist in the tree.

### C27. Test docstring gives a command the project does not use
- Reach: default. Confidence: suspicion.
- Where: `tests/dns_proxy/conftest.py:3` ("Run: python3 -m pytest tests/dns_proxy").
- Rule: CONTRIB and T "Running tests" prescribe `uv run pytest`.
- Consequence: a contributor running it bypasses the pinned toolchain and the `-n auto` addopts' dependency (`pytest-xdist`) may be absent.

### C28. Session-wide `sys.path` insertion of generic module names (outside lens)
- Reach: default. Confidence: suspicion. Marked `outside lens` (test isolation).
- Where: `tests/dns_proxy/conftest.py:17` (`sys.path.insert(0, str(PROTO_DIR))` at import); there is no `tests/dns_proxy/__init__.py`, while `tests/` and `tests/smoke/` have one.
- Scenario: another test directory defines or imports a module named `dnswire`, `proxyv2`, `hang_guard` or `dot_helpers`.
- Consequence: the wrong module is imported for the rest of the session, depending on collection order.

### C29. Test docstring claims independence from the codec it uses (outside lens)
- Reach: default. Confidence: suspicion. Marked `outside lens` (test honesty).
- Where: `tests/dns_proxy/test_dnswire.py:1` ("Packets are hand-built so the codec is not graded against itself"); `_response()` in the same file builds packets with `dnswire.encode` and `rr_from_text`.
- Consequence: tests built on `_response()` can pass with a symmetric encode/parse bug.

### C30. Shared host resources under `-n auto` (outside lens)
- Reach: default. Confidence: suspicion. Marked `outside lens` (concurrency of the test harness).
- Where: `tests/dns_proxy/test_integration_unbound.py:140-180` (`docker build` of one fixed tag and `--network host` containers), also used by `test_unbound_clause_shape.py`.
- Scenario: two xdist workers build the image or start containers at once.
- Consequence: build races, or two containers contending for host loopback ports.
- Would settle it: how ports are chosen per container and whether the build is serialised.

## 2. Inventory

Rules (rows) against the two groups of changed files. Verdict per obligation: O1 rule met, O2 prescribed form used, O3 accompaniment present.

| # | Rule and location | Applies to | Verdict | Reason |
|---|---|---|---|---|
| 1 | Skip gate, T L70, CONTRIB L217-232 | tests | O1, O3 violated | C1 |
| 2 | Duration never an assertion; controlled clocks; no fixed sleeps, T L42 | tests | O1 violated | C2, C3, C4, C5, C6 |
| 3 | Watchdog reaps and reports `STUCK/ENVIRONMENT`, T L42 | tests | O1, O2 violated in part | C7; form used in `frontend_constants.py`, `test_no_module.py`, `test_upstream_observer.py` |
| 4 | No coverage theater, T L17, AGENTS.md | tests | O1 violated in three tests | C8; all other tests read carry assertions |
| 5 | Tests express intent, names state outcome, T L19 | tests | O1 violated in one file | C19, C26 |
| 6 | Expected vs actual on failure, T L43 | tests | O1 suspicion | C18 |
| 7 | Tools on host, no container, T L48; Toolchain table CONTRIB L41-48 | tests, docs | O1, O3 suspicion | C9 |
| 8 | Never read a skip as coverage, T L68 | tests | suspicion | C21 |
| 9 | Red first; exception for brand-new code, T principle 1 | all | holds | every file in scope is new |
| 10 | `from __future__ import annotations`, type hints, P L5-6 | product | violated in 1 of 6 | C11; other five read, comply |
| 11 | Same, tests | tests | holds | read each file; `booted: Any` at `test_dot.py:269` is typed |
| 12 | No bare `except:`, P L5-6 | all | holds | read every `except`; none bare |
| 13 | No fixed-time waits, P L18-22 | product | holds | product code uses asyncio timeouts as limits, no sleeps for coordination |
| 14 | Injected symbols declared once in the stub, P L23-25 | product | O2 suspicion; stub side holds | C17; every name the observer and shim use exists in `stubs/python/unboundmodule.py` (grep) |
| 15 | Naming follows established pattern, C L7 | all | suspicion | C14, C25 |
| 16 | Comments: constraint, ≤3 lines, rationale in architecture-notes, C L11 | all | suspicion | C13, C16, C26 |
| 17 | ADR-28 item 1, Enum/Literal | product | violated (likely) | C15 |
| 18 | ADR-28 item 3, respect `ruff format` | all | suspicion | C24 |
| 19 | Normalize once, C L28 | product | violated | C12 |
| 20 | ruff `E/F/W/I`, line 120, py311 (`pyproject.toml`, `.flake8`) | all | assumed | local ruff 0.17.5 clean, pinned version is 0.16.0; C22, C23 |
| 21 | ruff format, `.editorconfig` (4 spaces, LF, final newline) | all | assumed | same tool run |
| 22 | mypy strict override for `tests.*` | tests | assumed | not run in the project environment; my probe's two errors were artefacts of a missing pytest install |
| 23 | Appliance Python via `pfb_python.sh`, never a direct interpreter (lang-shell, `check_appliance_python.py`) | product | holds / assumed | docstring `pfb_dns_proxy.py:6` uses it; checker printed nothing; the rc script is out of scope |
| 24 | Staging list includes shipped Python (`PFB_PY_SHIPPED`, `pfblockerng.sh` L404) | product | holds for the observer; assumed for the rest | list includes `pfb_upstream_observer.py`; the `dns_proxy/` directory's packaging is in the out-of-scope part |
| 25 | PfbConfig gateway for configuration | product | assumed | `docs/misc/config-gateway.md` L149-150 (grepped, not read whole) puts Python-read values out of scope; `pfsense_dot.py` reads `/cf/conf/config.xml` directly for pfSense's own `unbound/sslcertref` and `tlsport` |
| 26 | Stdlib only on the appliance | product | holds | read every import in the six files |
| 27 | Version literals (`check_version_literals.py`) | all | assumed | checker printed nothing |
| 28 | Comment narration gate (`check_comment_narration.py`, added lines in `src/`, `scripts/`) | product | unexamined by tool; no banned pattern seen on reading | checker has only `--staged`/`--diff` modes and the snapshot has no history |
| 29 | Every change ships with its tests; coverage pairing (`check_coverage_pairing.py`) | all | holds | 19 test files; each shipped module has a test file that imports it |
| 30 | `Fixes #N` in PR body, issues.md L93 | PR body | holds | L1 "Fixes #3515." |
| 31 | Evidence: command and output tail for each claim, W | PR body | suspicion | C20 |
| 32 | Architecture notes updated for a design change | docs | holds | `docs/misc/architecture-notes.md` L365-491 exists |
| 33 | External process waits (`docs/misc/external-process-waits.md`) | product | assumed | applies to PHP/rc callers, out of scope; the Python side starts no external process |
| 34 | `uv run pytest` is the test command, CONTRIB, T | tests | suspicion | C27 |
| 35 | md5/hash rules, PHP rules (`lang-php.md`), shell rules (`lang-shell.md`) | none in scope | not applicable | no PHP or shell in the two directories |

Per-file notes for files with no candidate: `test_upstream_observer.py`, `test_safesearch.py`, `test_no_module.py`,
`test_dot.py`, `proxyv2.py` were read whole and met every row above that applies to them.

## 3. Outside my lens

- Helpers duplicated across test files (`quiet_boot` in three files, `_Collector` in `test_hostile.py` and `test_no_module.py`).
- `tests/dns_proxy/test_connection_limits.py:306-310` reaches into private `_tcp_client` and `_clients`.
- Unbounded `await frontend.finished.get()` at `tests/dns_proxy/test_connection_limits.py:204,238,262` (ends only at the 60 s guard).
- `write_text` without `encoding` at `tests/dns_proxy/test_integration_unbound.py:360,419`.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:350` and `:362` build the same log string twice.

## Not checked

- The PHP, rc and UI parts of the PR, and the packaging of `dns_proxy/` into the package.
- Whether CI runners have Docker, network access or root (read from the workflow file only).
- `.agents/policy/{delegation,agent-roles,waits,sessions,review-bots,legacy-adr-flow}.md`, other context adapters and the skills (agent process only); `.githooks/*` and `docs/misc/config-gateway.md` were grepped, not read whole.
- `scripts/check_comment_narration.py` was not executed; ruff and mypy were not run at the project's pinned versions.
- Frozen-RED and review records on the PR itself (online, forbidden in this replay).
- graphify output freshness.
