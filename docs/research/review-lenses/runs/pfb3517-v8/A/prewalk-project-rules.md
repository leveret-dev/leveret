> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Checkout: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517`. Rules read: `AGENTS.md`, `.agents/context/lang-python.md`, `.agents/policy/coding.md`, `.agents/policy/testing.md`, `pyproject.toml` (ruff/mypy/pytest sections), `.flake8`, `.editorconfig`. Not yet read: `CONTRIBUTING.md`, `.agents/policy/*` other than the two above, `docs/misc/external-process-waits.md`, `docs/misc/config-gateway.md`, `docs/misc/architecture-notes.md`.

Test-side rules (testing.md "Synchronize", AGENTS "No orphaned waits"):

1. `tests/dns_proxy/test_hostile.py:38` (`SLOW = 0.05`), `:78-93` (`_resolve_timed`, `time.perf_counter`), and `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds` (`assert time.perf_counter() - started < SLOW`). Elapsed wall-clock ceiling as an assertion; testing.md forbids it.
2. `tests/dns_proxy/test_hostile.py:155` (`timeout=0.3`) and `:166-167` (`while len(collector.replies) < 4: await asyncio.sleep(0.01)`, then `await asyncio.sleep(0.3)  # the dropped six must not trickle in late`). Fixed sleep used as coordination; the poll loop has no deadline (AGENTS: every untracked wait needs hard cap plus deadline).
3. `tests/dns_proxy/test_hostile.py:292` (`await asyncio.sleep(0.1)  # let the upstream's close arrive`). Fixed sleep for coordination.
4. `tests/dns_proxy/test_hostile.py:215` (`await asyncio.sleep(3600)`). Check it is bounded and reaped on failure (orphaned-wait rule).
5. `tests/dns_proxy/hang_guard.py:19-22` (SIGALRM guard). Check it reports `STUCK`-style failure and reaps owned work (testing.md outer-watchdog contract).
6. `tests/dns_proxy/test_integration_unbound.py:127-130` (Condition-based `wait_for`, WATCHDOG). Exemplar of the sync rule; compare the others against it.

Test skip and docker rules (testing.md "Divergence shows up as a SKIP"; `tests/skip-allowlist.txt`):

7. `tests/dns_proxy/test_privilege_drop.py:34` (`NEEDS_ROOT = pytest.mark.skipif(...)`). A new skip; needs a `tests/skip-allowlist.txt` entry with a `# reason`. Check the file.
8. `tests/dns_proxy/test_integration_unbound.py:3,140-146,174-178` and `test_unbound_clause_shape.py:7,82-84`. Docstrings claim docker absence is a FAILURE, not skip. testing.md line 48 says tools run on host with no container (#2513 removed `run-in-docker.sh`). Check the docker dependency against that rule and CI.
9. `tests/dns_proxy/test_privilege_drop.py:137,170,236` and `test_listen_errors.py:223` (`timeout=60`, subprocess). Check each timeout is a deadlock guard that raises loudly.

Typing and lint (pyproject `[[tool.mypy.overrides]]` `tests.*` disallow_untyped_defs; ruff E/W/F/I, line 120):

10. `tests/dns_proxy/*.py`: nested `def` and `async def` helpers (e.g. `scenario()` in `test_hostile.py`, `test_no_module.py`, `test_listen_errors.py`) and multi-line signatures. My single-line grep found no untyped defs; a reviewer should check nested and multi-line ones.
11. Line length: awk found no line over 120 in `dns_proxy/*.py` or `tests/dns_proxy/*.py`. Compliant.
12. Import grouping, ruff I: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:79-82` (`import dnswire`, `pfsense_dot`, `proxyv2`, `unbound_shim as shim`) and `unbound_shim.py:25`. Sibling imports sit in their own block; check ruff's first-party/third-party sorting.

Source-side rules (lang-python.md, coding.md):

13. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:1-30`. No `from __future__ import annotations` in its head (grep found it only in the other five source files and all test files). lang-python.md line 5-6 requires it. Verify.
14. `pfb_upstream_observer.py:24-30`. Runs in Unbound's loader: "stdlib only, no external deps" (lang-python.md line 7). Its imports are json, socket, typing, and `unboundmodule` under TYPE_CHECKING. Confirm no sibling import (`dnswire`, `unbound_shim`) and no runtime import outside stdlib.
15. `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:45-51,383-388` (PKT_TC/PKT_CD/PKT_AD and `__all__`) and `unbound_shim.py:429-471` (install/uninstall onto `builtins`). Shim injects names into builtins, but `stubs/python/unboundmodule.py` lacks `PKT_AD`, `PKT_CD`, `PKT_TC`, `CLASS_IN`, `MODULE_ANSWERED`, `MODULE_EVENT_REPLY`, `MODULE_ID`, `RCODE_FORMERR`, `RCODE_SERVFAIL`. lang-python.md line 22-25 says every injected symbol is declared in the stub. Check which of these Unbound injects in reality and which are shim-local.
16. `pfb_dns_proxy.py:85` (`TCP_IDLE_TIMEOUT`), `:302-308` (`timeout` field), `:613-654` (`_forward_udp`, `_TcpUpstream`, `asyncio.wait_for` on open/read), `:536` (`start_tls` with `ssl_handshake_timeout`). Check every await on a socket or queue has a hard cap (AGENTS no orphaned waits; `docs/misc/external-process-waits.md` not yet read).
17. `pfb_dns_proxy.py:17`, `:41`, `:681-684` (`--pfsense-config` default `/cf/conf/config.xml`) and `pfsense_dot.py:16,63` (reads config.xml with ElementTree). AGENTS never-list: "Every registered config field go through `PfbConfig`". The DoT fields are pfSense Resolver fields, not registered pfB fields, so this may be fine; check `docs/misc/config-gateway.md`.
18. `pfb_dns_proxy.py:1`, `:30`, `:671`, `pfb_upstream_observer.py:7`. Issue-number refs (#3512, #267) in header and argparse description. coding.md allows one-line regression breadcrumbs; the header is interface documentation. Check against the narration rule (ADR phase, RESULTS refs, review archaeology are forbidden). No ADR or review-archaeology hits found by grep.
19. Normalize-once (coding.md line 26-36): `dnswire.py:315` (`label.lower()`), `unbound_shim.py:181` (`qname_str` decode), `unbound_shim.py:209` (`rr.name.lower()`), `pfb_dns_proxy.py:253,260,400`. Check whether the same name is normalised or re-encoded more than once in a per-query path.
20. Naming (coding.md line 7): argparse flags and option names `--pfsense-config`, `--module-dir`, `--user`, `--upstream`, `--timeout` in `pfb_dns_proxy.py:671-690`, compared with flags in sibling scripts (`pfb_feed_normalize.py`, `pfb_unbound.py`).
21. Comments budget (coding.md line 11, ≤3 lines): long header docstrings in `pfb_dns_proxy.py:1-53` and `pfsense_dot.py:1-9`. Interface-doc headers may run long; inline blocks may not.

Shipping and the appliance (AGENTS never-list; `.agents/context/lang-python.md`; `docs/misc/architecture-notes.md` "DNSBL/ABP pipeline"):

22. `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061` (`/usr/sbin/daemon ... pfb_python.sh -u .../dns_proxy/pfb_dns_proxy.py ...`). Launch goes through `pfb_python.sh`, which complies. Check the `--user unbound` and `-R 5` settings against `docs/misc/external-process-waits.md` (daemon waits).
23. `src/usr/local/pkg/pfblockerng/pfblockerng.sh:383-390` (comment: a new shipped file goes in `PFB_PY_SHIPPED`, with the port's plist), `:404` (`PFB_PY_SHIPPED` list, which holds only `pfb_upstream_observer.py` from `dns_proxy/`), `:414-418` (flat-copy fallback to `dns_proxy/`), `:425-450`. The other new modules (`pfb_dns_proxy.py`, `dnswire.py`, `pfsense_dot.py`, `proxyv2.py`, `unbound_shim.py`) are not listed. Check whether the install path requires a list entry or whether `src/` mirroring covers them.
24. `pfb_unbound.py` (not in dns_proxy). The PR claims the proxy runs it unchanged. Check `docs/misc/architecture-notes.md` "DNSBL/ABP pipeline" (routing table: "pfb_unbound.py, manifest, swap/watcher") for any contract the proxy's `--module-dir` / `shim.install` path must keep.

Required accompaniments (testing.md principles 2 and 4; `.agents/context/smoke.md`):

25. `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:76,910,1032-1034,2873-2876` and `src/usr/local/www/wizards/pfblockerng_wizard.inc:181-182` (wizard, `pfb_dns_proxy_resolver(FALSE)`). Changed `www/` surfaces need Tier A (`ui_render`) coverage, or an `EXCLUDED_FROM_TIER_A` entry with live tier. Check `tests/smoke/ui/test_render_smoke.py:1994` (`test_dnsbl_dns_proxy_option_renders_below_group_policy`) and `tests/smoke/ui/test_functional.py:261`. Wizard coverage not seen yet.
26. `tests/php/DnsProxyReloadRestartTest.php`, `tests/php/DnsProxyAclTest.php`, `tests/smoke/test_smoke_dns_proxy.py`. Existing coverage; check that the Python tests do not cover the wizard or `pfb_dns_proxy_*` PHP surfaces without these.
27. `tests/dns_proxy/conftest.py`, `frontend_helpers.py`, `frontend_constants.py`, `dot_helpers.py`. Shared fixtures; check each new fixture resets per-test state and fails loudly (testing.md "Self-encapsulated").

Test-first proof (AGENTS never-list; testing.md principle 1): the checkout is a single snapshot with no history, so red-before-green and frozen-RED hashes cannot be checked here. The `dns_proxy/` tree and `tests/dns_proxy/` are new files, which testing.md exempts from a red run. Any change to existing observable behaviour (`pfblockerng.inc:4061`, `pfblockerng.sh`, `pfblockerng_dnsbl.php`) still needs red→green proof. Scope of that check is outside this pre-walk.

Possible defect, one line: `test_hostile.py:79-93` uses a 50 ms wall-clock ceiling (`SLOW`) that will flake on a loaded CI runner, and that breaks testing.md's "no elapsed-wall-clock ceilings" rule.
