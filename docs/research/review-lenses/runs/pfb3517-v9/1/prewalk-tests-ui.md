> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Area note: the area file has no "Inventory" section; the list below uses its "What to walk" section.

1. `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:910` (POST save of `pfb_dns_proxy`) and `:2873-2876` (checkbox render from `pfb_cfg_toggle_read`). The person-facing toggle: check the saved value round-trips to the rendered checked state after save, reload and failed save.
2. `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:851` and `:1032-1034` (config lock and fresh re-read of `dnsbl/pfb_dns_proxy_saved`). The save path that the lock and marker re-read guard; relevant to what the user sees when an apply is in flight.
3. `tests/php/DnsProxySettingsSaveTest.php` (whole file, esp. the `MARKER_REREAD` assertion). Test pins source text of a code line rather than behaviour; check it fails for the right reason.
4. `tests/smoke/ui/test_functional.py:259-266` (`ToggleFlow` "dnsbl_dns_proxy"). Only the unchecked-save-to-empty-Off token is asserted; no ToggleFlow-level check that the checked save reaches config.xml as "on" with the proxy-related text unchanged.
5. `tests/smoke/ui/test_render_smoke.py:1994-2025` (`test_dnsbl_dns_proxy_option_renders_below_group_policy`). Checks help substrings and checkbox order by string slicing; a reordered or duplicated checkbox may still pass. Also check the help text claims ("Listen Port is not changed", "neither 5353 nor 5354", "SSL/TLS Service is turned off") against the code that actually does them.
6. `tests/smoke/ui/test_toggle_registry_default_render.py:328` (`pfb_dns_proxy` config path registry entry). Default-render check; confirm it is exercised for the unset (`''`) default.
7. `src/usr/local/www/wizards/pfblockerng_wizard.inc:181-186` (wizard reset calls `pfb_dns_proxy_resolver(FALSE)` and blocks reset on leftover snapshot). Second entry point that changes Resolver state from a person-operated flow; the user-visible error message here has no test in the listed files.
8. `src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc` (proxy apply and rollback path that the UI toggle triggers). Feeds what the user sees after save: check that a failed apply produces a message and not a silent Off.
9. `tests/dns_proxy/test_frontend_e2e.py:173` (`assert "127.0.0.1" not in row`) and `:169-172`. Client is `192.0.2.10` (line 34), so the negative check is meaningful only if the proxy address would have appeared in the row; check the row format before trusting it.
10. `tests/dns_proxy/test_frontend_e2e.py:50` (`Frontend(..., ("127.0.0.1", 9), ...)`). Hard-coded upstream port 9 (discard port) used as a stand-in; a test that happens to reach a real listener on 9 gives a different verdict.
11. `tests/dns_proxy/dot_helpers.py:23-26` (`free_port()`). Bind-then-release probe; the port can be taken before the server binds it, a race that varies with machine load. Callers: grep `free_port` in `tests/dns_proxy/`.
12. `tests/dns_proxy/hang_guard.py:16-31` (autouse SIGALRM guard). Installs a process-wide alarm and handler for every test in the directory; any test that sets its own `signal.setitimer`/`SIGALRM` (grep the directory) overrides or cancels it, and the module is POSIX-only. Also reads `PFB_TEST_TIMEOUT` from the environment without validation.
13. `tests/dns_proxy/frontend_constants.py:58-80` (`LogFeed.wait_for`, 10 s default). Test waits on log writes with a timeout; a slow machine turns this into a flaky failure. Check callers' timeouts.
14. `tests/dns_proxy/conftest.py:6-96` (imports `pfb_dns_proxy` after putting the proxy dir on `sys.path`, and `make_certificate` imported late). Module state and `sys.path` changes leak across tests; check that `LOG_DIR` and other module globals monkeypatched in `test_frontend_e2e.py:372-379` are restored.
15. `tests/dns_proxy/test_frontend_e2e.py:367-381` (`LOG_DIR` monkeypatch). Sets a module global; confirm the restore path on failure (monkeypatch covers it, but `init_standard()` may keep a handler bound to the old directory).
16. `tests/dns_proxy/test_frontend_e2e.py:352-365` (`test_shutdown_gives_back_the_stderr_init_standard_replaced`). Asserts stderr is restored; a test that swaps `sys.stderr` and does not restore it on failure affects every later test.
17. `tests/php/DnsProxyConfigLockTest.php`, `DnsProxyReloadRestartTest.php`, `DnsProxyLifecycleTest.php` (lock and restart paths behind the save and apply). Check which user-facing outcome each one pins: the notice, or only the call order.
18. `tests/php/DnsProxyListenTest.php` and `tests/php/DnsProxyAclTest.php`. Listen-port and ACL settings are values the UI shows and the user enters; check the form-to-config conversion in these tests against `pfblockerng_dnsbl.php`.
19. `tests/dns_proxy/test_frontend_e2e.py:392-396` (CLI defaults test). Asserts `--port` default 53 and `--listen` default; the UI help says the Listen Port is not changed. Check the help text and this default agree.
20. Files in the diff a reviewer may skip: `src/usr/local/pkg/pfblockerng/dns_proxy/__pycache__/` (generated, present in the checkout), `tests/dns_proxy/frontend_helpers.py` (352 lines of stand-ins: `FakeUnbound`, `FakeProxyUpstream`, `_UdpUpstream`, `udp_concurrent`). Compare the stand-ins with the real Unbound and the real `pfb_dns_proxy.Frontend` in the behaviours they return and their ordering.

Closing rows (gaps and faults without a named consequence):
- `tests/dns_proxy/test_safesearch.py`, `test_unbound_clause_shape.py`, `test_no_module.py`: not opened by the scout.
- `tests/dns_proxy/test_hostile.py`, `test_connection_limits.py`, `test_listen_errors.py`: not opened by the scout.
- `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` help text and its test: the scout did not read the whole help block (line ~2880 onward).
- Likely defect, unverified: the wizard reset (item 7) returns early with an error, and the caller's handling of that return is not checked here.
