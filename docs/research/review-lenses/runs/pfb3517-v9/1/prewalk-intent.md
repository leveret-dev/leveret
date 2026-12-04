> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Checkout: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517`. Note: the area file has no "Inventory" section, so the walk below follows "What to walk" and "Thinking a place through".

1. `AGENTS.md` (whole, ~10 KB): project rules for contributors and agents. Read completely; the Python, test and dns_proxy rules govern the new files.
2. `.agents/context/lang-python.md`: Python rules. Stdlib-only for `pfb_unbound.py` (the proxy runs it unchanged); no bare `python3` on the appliance (`pfb_python.sh`, `scripts/check_appliance_python.py`); md5 only for self-comparison; no fixed-time waits for concurrency (issue #456).
3. `.agents/policy/testing.md`, `.agents/policy/waits.md`, `.agents/policy/coding.md`: rules that govern the new tests and code (test style, waits and timeouts, coding conventions).
4. `CONTRIBUTING.md` (38 KB): project rules for Python, tests and file layout. Read completely.
5. `pyproject.toml`, `.flake8`, `.editorconfig`: lint and tool configuration that the 25 new Python files must satisfy; check whether `tests/dns_proxy` or `dns_proxy/` are covered by configured paths or exclusions.
6. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (whole, 775 lines): argparse options (`--no-module`, user option), the "Limits" block (512 UDP in flight, 8 other records, 10 s TLS handshake, per-client caps). Compare each documented limit with the code that enforces it.
7. `pfb_dns_proxy.py`, `TLS_HANDSHAKE_TIMEOUT` and the module docstring at the top: the statements about DoT handshake and connection caps; check each claim against the handler code.
8. `pfb_dns_proxy.py`, `--no-module` path versus the module path: every option and branch must be reached from the production entry point; check that the no-module path does not leave module-only code, state or config reachable.
9. `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (whole, 481 lines): the injected Unbound names and the no-op cache calls. Check each name is used by `pfb_unbound.py` and each function is reachable in production.
10. `unbound_shim.py`, `load_module` (around lines 438-453): the chdir and import of `pfb_unbound.py`; the module-dir assumptions against the `pfblockerng.sh` copy step.
11. `unbound_shim.py` header docstring (lines 1-4): claim that behaviour mirrors Unbound 1.2x; verify against the code and the stub `stubs/python/unboundmodule.py`.
12. `src/usr/local/pkg/pfblockerng/pfb_unbound.py` (unchanged consumer): its `TYPE_CHECKING` import block and every shim name it calls; check that the shim's `__all__` and the test expectation match.
13. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` (whole, 99 lines): header claims (RA set, AA clear) and how it relates to `pfb_unbound.py`. Check whether it duplicates logic already in `pfb_unbound.py`.
14. `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (whole, 380 lines): DNS wire parser and builder. Check for a second copy of the same job elsewhere in the checkout, and that the `shlex` import (line 1-10 area) is used.
15. `dnswire.py`, "text RRs" section (around line 337): the text-to-RR helpers that `pfb_unbound.py` depends on; check the shape against what `pfb_unbound.py` hands in.
16. `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` (whole, 114 lines): config.xml reading for DoT certificates; compare with the PHP side in `src/usr/local/pkg/pfblockerng/pfblockerng.inc` and the tests in `tests/dns_proxy/test_dot.py`.
17. `src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` (19 lines): PROXY v2 header; check the length field and its statement in `tests/dns_proxy/test_proxyv2.py:37`.
18. `src/usr/local/pkg/pfblockerng/pfblockerng.inc` lines 3556-3580: the `PFB_DNS_PROXY_*` constants (pidfile, log path, rc file) and the notes on the custom_options block; compare with the paths the Python process uses.
19. `pfblockerng.inc` lines 3971-4060 (`pfb_dns_proxy_listen`, `pfb_dns_proxy_service`): the generated rc.d script; check that its arguments match the `pfb_dns_proxy.py` argparse options, including `--no-module` and the user default.
20. `pfblockerng.inc` line 3669: `dnsbl/pfb_dns_proxy` default-off statement; check against the toggle in `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` (lines 76, 910, 2873-2876).
21. `src/usr/local/pkg/pfblockerng/pfblockerng.sh` lines 405-420: copies dns_proxy files flat into the chroot, with a fallback path for `pfb_upstream_observer.py`. Check that every Python file the proxy imports (`dnswire`, `proxyv2`, `pfsense_dot`, `unbound_shim`) is copied too.
22. `src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc` lines 3250-3265 and 3475-3485: callers of `pfb_dns_proxy_saved()` and `pfb_dns_proxy_ensure_running()`; check their use of the proxy state.
23. `src/usr/local/pkg/pfblockerng/pfblockerng_install.inc` lines 775-790: restart and stop of the proxy service on install or upgrade.
24. `tests/dns_proxy/test_no_module.py` (whole, 317 lines): test names with "without a module", "never reaches Unbound", "no module is off unless asked for" (line 226); check that each name matches its assertion.
25. `tests/dns_proxy/test_no_module.py` lines 283-317: the real-process tests with no `pfb_unbound.py` in the module dir; check that these run the production entry point, not a test-only path.
26. `tests/dns_proxy/test_integration_unbound.py` (whole, 673 lines): real Unbound tests; test names at lines 254 ("never logs it") and 436 ("no pfb_unbound.py"); check the assertions cover the stated claims.
27. `tests/dns_proxy/test_hostile.py` lines 106, 117, 320, 387: universal names ("exactly one question", "never a pointer target", "only upstream replies"); enumerate the cases the code handles.
28. `tests/dns_proxy/test_dnswire.py` line 162 ("every truncation of a valid response is rejected"): check the range of cut points the parametrize covers.
29. `tests/dns_proxy/test_unbound_shim.py` line 56 ("every name pfb_unbound expects is provided") and lines 111, 151, 180 (no-op and "nobody registered" tests): check that the test enumerates the real list, not a copy.
30. `tests/dns_proxy/test_connection_limits.py` lines 250, 316, 360: statements about the caps and handshake timeout; check each against `pfb_dns_proxy.py` values.
31. `tests/dns_proxy/test_upstream_observer.py` lines 287 ("exactly at a size cap") and 361 ("never removed"): check the cap constant and the socket-file handling in `pfb_upstream_observer.py`.
32. `tests/dns_proxy/test_unbound_clause_shape.py` line 128 ("holds only loopback 5353 and 5354"): compare with the custom_options block generated in `pfblockerng.inc` (around lines 3556-3600).
33. `tests/dns_proxy/test_safesearch.py` lines 157, 173, 218 (EDNS, DNSSEC OK bit, lone CNAME): check each claim against the chase code in `pfb_dns_proxy.py` and `dnswire.py`.
34. `tests/dns_proxy/test_privilege_drop.py` line 39 (`test_user_defaults_to_no_drop`) and line 256: check the default user in `pfb_dns_proxy.py` against the test name.
35. `tests/dns_proxy/test_listen_errors.py` line 201 ("each is logged once and it exits 1"): check the logging and exit code path in `pfb_dns_proxy.py`.
36. `tests/dns_proxy/conftest.py`, `tests/dns_proxy/hang_guard.py`: test infrastructure; check for fixed sleeps or timeouts that break the wait rule in `.agents/policy/waits.md`. A grep found no `time.sleep` under `tests/dns_proxy`; check for other fixed waits.
37. `tests/dns_proxy/frontend_helpers.py`, `frontend_constants.py`, `dot_helpers.py`: test helpers. Check whether any helper duplicates production code (`pfsense_dot.py`, `dnswire.py`) or is imported by production code.
38. `tests/dns_proxy/test_frontend_e2e.py` line 65 and line 208 ("never reaches Unbound", "header-only query gets FORMERR"): check each name against its assertion.
39. `src/usr/local/pkg/pfblockerng/dns_proxy/__pycache__/` (in the checkout, not in `git ls-files`): a generated directory a reviewer can skip; check `.gitignore` covers it.
40. Possible defect, unverified: `dnswire.py` imports `shlex`, and `pfb_dns_proxy.py` has a `traceback` import; confirm each is used in production code, not only in tests.
