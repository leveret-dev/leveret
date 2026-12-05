> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Note: the area file has no "Inventory" section; I used its "What to walk" section as the inventory.

Most relevant first.

1. `tests/dns_proxy/hang_guard.py` (whole file): SIGALRM alarm covers the test and function-scoped fixtures only. Subprocess and thread work started by a test may outlive the alarm. POSIX only, so the suite behaves differently where SIGALRM is absent.
2. `tests/dns_proxy/conftest.py:38-49` `booted` fixture: chdir and stderr monkeypatching, `finally` teardown. Check that the module's log sink, threads and sockets are torn down on failing paths too.
3. `tests/dns_proxy/dot_helpers.py:23-35` `free_port()`: bind to port 0, then release. Race: another test or process can take the port before the proxy binds it. Used by `test_dot.py:222` and others.
4. `tests/dns_proxy/dot_helpers.py:35`: `pytest.fail` when `openssl` is missing. Check the certificate generation (subprocess call and temp file cleanup, `finally` near line 111) on every failure path.
5. `tests/dns_proxy/dot_helpers.py:74-82` `_write_config` with `tlsport` default 853: the tests bind real privileged-looking port 853 in places. Check collisions on a shared CI host.
6. `tests/dns_proxy/test_dot.py:59-71` `read_settings` tlsport table: check each fallback boundary (non-numeric, 0, negative, above 65535, `None`). A table that only covers the happy path passes with a broken fallback.
7. `tests/dns_proxy/test_dot.py:131-137` enablessl on/off pair: check the off case asserts that no chain or key is returned, not only that the two results differ.
8. `tests/dns_proxy/test_dot.py:153-165` `load_cert_chain` spy: the spy must call the real method and must not change its arguments. Check that a failing spy does not hide a real error.
9. `tests/dns_proxy/test_dot.py:184-206` `tempfile.tempdir` monkeypatch with `key_kind` parametrisation: global state, restored by monkeypatch only; check that temp files created in `scratch` are asserted removed, and that the test cannot pass when the key is never written.
10. `tests/dns_proxy/test_dot.py:217-257`: `free_port()` followed by a real bind (see item 3); `boot_without_log_files` patch of `pfb_dns_proxy.boot`; assertion `plain[1] != port` depends on the port value.
11. `tests/dns_proxy/test_dot.py:296-297`: hard-coded `/tmp/c.xml` in an argument-parsing test. Only parses, but check it never touches the file.
12. `tests/dns_proxy/test_dot.py:309-337` subprocess test: port parsed from child stdout by regex; SIGTERM sent after the first answer. Check the child is killed on every path (`finally` at 337), that the regex failure reports the captured output, and that the SIGTERM assertion can fail.
13. `tests/dns_proxy/test_connection_limits.py:34-43` `WatchedFrontend` finished-handler hook: a `finally` that can swallow an exception so a slot never frees and the test blocks until the alarm.
14. `tests/dns_proxy/test_connection_limits.py:104`: bare `pass`. Check what it swallows.
15. `tests/dns_proxy/test_connection_limits.py:189-208` and `222-229` (`max_tcp_clients` 2 and 1): assertions run on `warnings` captured by patching `shim.log_warn`. Check the test fails when the limit is not enforced, not only when a warning is missing.
16. `tests/dns_proxy/test_connection_limits.py:251-265` `TCP_IDLE_TIMEOUT` patched to 0.2 s: timing-dependent verdict on a slow or loaded runner.
17. `tests/dns_proxy/test_connection_limits.py:317-363` `TLS_HANDSHAKE_TIMEOUT` patched to 0.5 and 0.2 s: same timing risk. Also check `:435` (logs an asyncio exception) and whether its assertion is on the logged text.
18. `tests/dns_proxy/test_frontend_e2e.py:65-111` block-answer tests (block, AAAA, NODATA, case, RD, EDNS): check each assertion reads the wire answer, not only a callback or a log line.
19. `tests/dns_proxy/test_frontend_e2e.py:111-126` `noaaaa` test patches a callback; check that the real reply path still runs.
20. `tests/dns_proxy/test_frontend_e2e.py:255-281` module-exception and error-state tests: monkeypatched module functions. Check they are restored on failure and that the assertion distinguishes SERVFAIL from a dropped packet.
21. `tests/dns_proxy/test_frontend_e2e.py:302-345` `finished without any message` and servfail callback tests: check that a callback fired twice, or not at all, fails the test.
22. `tests/dns_proxy/test_frontend_e2e.py:352-383` stderr restore and recursion tests: line 371 says the bug appears when `/var/log/pfblockerng` is absent. This depends on host state. Check the test does not depend on that path existing or missing on the runner.
23. `tests/dns_proxy/test_frontend_e2e.py:392-394` CLI defaults test: pins `127.0.0.1:5353`, `/var/unbound`, port 53. Compare with the shipped CLI in `pfb_dns_proxy.py` (`parse_args`) and any documented contract.
24. `tests/dns_proxy/test_frontend_e2e.py:470-482` serve/shutdown test: `pfb_log` patched, but other writes to `/var/log` or `/var/unbound` are not. Check for files left behind.
25. `tests/dns_proxy/test_privilege_drop.py` (whole file, 266 lines): only runs as root (see `tests/skip-allowlist.txt:80-81`). Check the `nobody` user exists on CI images, that file ownership is restored and temp dirs removed on failure, and that the root-only skip cannot hide a broken run on a non-root CI job.
26. `tests/dns_proxy/test_integration_unbound.py` (673 lines): runs real Unbound. Check how a missing `unbound` binary is reported (skip versus fail), port choice, and config file cleanup.
27. `tests/dns_proxy/test_listen_errors.py` (231 lines): bind-failure tests. Check that the expected exception type and errno are asserted, not only "raises".
28. `tests/dns_proxy/test_no_module.py` (317 lines): behaviour when the filtering module is absent. Check that the pass is not caused by an import error or a missing file that the test itself created.
29. `tests/dns_proxy/test_hostile.py` (395 lines): malformed input. Look for "does not crash" assertions that catch broad exceptions, and for assertions that pass when the proxy drops everything.
30. `tests/dns_proxy/test_upstream_observer.py` (436 lines) with `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` (99 lines): observer thread start and stop, state across tests, and timing of state changes.
31. `tests/dns_proxy/test_safesearch.py` (288 lines): check whether `SAFESEARCH_CSV` (from `frontend_constants.py`) is the shipped file or a copy that can drift from it.
32. `tests/dns_proxy/test_unbound_clause_shape.py` (135 lines) and `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (481 lines): text-match assertions on generated Unbound config can pass with the wrong clause. Check against the real `pfb_unbound.py` in `src/usr/local/pkg/pfblockerng/`.
33. `tests/dns_proxy/test_unbound_shim.py` (354 lines): compare the shim's stand-in for Unbound with the real `pfb_unbound.py` behaviour it drives, in order and in what it returns or rejects.
34. `tests/dns_proxy/test_dnswire.py` and `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (380 lines): round-trip-only checks pass when encode and decode share the same bug. Look for fixed-byte expectations.
35. `tests/dns_proxy/test_proxyv2.py` (50 lines) and `src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` (19 lines): check that the header bytes are asserted against the PROXY v2 spec, not against the module's own output.
36. `tests/dns_proxy/frontend_helpers.py` (352 lines): `FakeUnbound`, `FakeProxyUpstream`, `serve_plain`, `serve_dot`. These are stand-ins; check ordering, rejects and teardown against real Unbound behaviour.
37. `tests/dns_proxy/frontend_constants.py:58` `LogFeed`: tests wait on logged lines instead of sleeping. Check what happens on timeout: does it return silently?
38. `tests/dns_proxy/frontend_helpers.py` `WATCHDOG` versus `hang_guard.py` (`PFB_TEST_TIMEOUT`, default 60): check the two limits agree and that a test cannot pass after its watchdog fires.
39. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `parse_args` and the `--listen`/`--port`/`--upstream`/`--dot`/`--pfsense-config` options: this is the operator-facing command line. Check each default and conversion against its tests (`test_dot.py:296`, `test_frontend_e2e.py:392`).
40. `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` `read_settings` (114 lines): reads the pfSense config the user sets (enablessl, tlsport, certificate reference). Check the user value flow and the 853 fallback.
41. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` log paths (`/var/log/pfblockerng`) and the `pfb_log` sink: what the operator sees in logs when the proxy fails to start.
42. `tests/dns_proxy/test_frontend_e2e.py:65-111` and `test_connection_limits.py` as a whole: check the test names describe the asserted behaviour (for example "never reaches unbound" must check that Unbound received no query).

Closing rows (gaps and faults without a named consequence):
- No UI or form code for the DNS proxy is in the Python scope. A search of the checkout for `dns_proxy` in PHP, XML, shell, YAML and JSON files found no references outside the two directories. The UI part of this area is therefore empty for this review.
- `tests/dns_proxy/` has about 5,360 lines against about 1,870 lines of source; the ratio is high, so look for duplicated fixtures between `test_frontend_e2e.py`, `test_integration_unbound.py` and `frontend_helpers.py`.

Likely defect (one line): `dot_helpers.py:23-25` `free_port()` releases the port before use, so DoT tests can fail intermittently when another process takes it.
