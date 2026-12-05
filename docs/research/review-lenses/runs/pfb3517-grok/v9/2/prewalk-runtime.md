> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Base: checkout `scratchpad/pfb-3517`. Paths are relative to it.

1. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297` (class `Frontend`): long-lived state, client set `_clients`, socket cleanup. Follow failure and teardown paths.
2. `pfb_dns_proxy.py:444` and `:499` (`os.unlink(path)`): unlink of socket paths in start and stop. Check ordering and missing-file handling.
3. `pfb_dns_proxy.py:632-664` (`_TcpUpstream`): lazy connect, reuse of `_writer`, reset of `_reader`/`_writer` after failure. Check retry and reuse with a half-closed connection.
4. `pfb_dns_proxy.py:505-552` (`_turn_away`, TCP client handler): `_clients.add`/`discard` vs `close` on every exit path.
5. `pfb_dns_proxy.py:516-552` (TLS path, `start_tls`, `drain` timeout): failure states and what the client receives.
6. `pfb_dns_proxy.py:267-296` (`_upstream_report`) and `:591-630` (`_ObserverServer`, `_ReplyCatcher`): report parsing against `MAX_REPORT_*` bounds (`:95-97`). Check off-by-one at each limit.
7. `pfb_dns_proxy.py:245-262` (`_edns_for`, `_error`, `_answer`): response building for every rcode, including FORMERR/SERVFAIL.
8. `pfb_dns_proxy.py:204-243` (`bind`, `bind_all`): partial bind failure. Do earlier listeners stay open?
9. `pfb_dns_proxy.py:142-161` (`drop_privileges`, `DropError`): order of setgid/setuid and what a partial drop leaves.
10. `pfb_dns_proxy.py:114-136` (`boot`, `shutdown`, `_stderr_before_boot` global): module lifecycle and state kept across calls.
11. `pfb_dns_proxy.py:696-764` (`_dot_setup`) and `:765` (`main`): config read, DoT failure fallback. Check whether a fallback is announced.
12. `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:74-110` (callback registry, `storeQueryInCache`/`invalidateQueryInCache` no-ops): docstring says they keep nothing. Check every caller depends on that.
13. `unbound_shim.py:481` (end of file) and module-level state: check for mutation across queries.
14. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:41-99` (global `_sock`, `_warned`, `init_standard`, `deinit`): socket lifecycle, double init, deinit after failed init.
15. `src/usr/local/pkg/pfblockerng/pfb_unbound.py` (driven unchanged by the proxy, see `pfb_upstream_observer.py:9`): module state per query and reply rewrite (RA/AA).
16. `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (380 lines): parser bounds, compression pointer loops, truncated input.
17. `src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` (19 lines): PROXYv2 length fields versus the real header length.
18. `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` (114 lines): settings and certificate read, failure modes.
19. `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977` (`pfb_dns_proxy_listen`) and `:4027` (`pfb_dns_proxy_service`): snapshot of saved settings versus current config, rc.d script generation.
20. `pfblockerng.inc:4061`: daemon command line built by string interpolation (`$addresses`, `$upstream`, `$dot`). Check quoting of values that come from config.
21. `pfblockerng.inc:4083-4094`: pid match by `*pfb_dns_proxy*` glob and TERM/KILL escalation. Check the match is not too broad.
22. `pfblockerng.inc:3567-3575` (comment on issue #3515, read-modify-write of config.xml): check for a lock on every writer.
23. `pfblockerng.inc:4109-4125` (`pfb_dns_proxy_restart`, `pfb_dns_proxy_await_running`): wait loop bounds.
24. `src/usr/local/pkg/pfblockerng/pfblockerng.sh:414-417`: copies dns_proxy files flat into the chroot, with a fallback source path. Check the fallback.
25. `src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc`, `pfblockerng_install.inc`, `pfblockerng_extra.inc`: callers that start, stop or reconfigure the proxy. Check ordering.
26. `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` and `src/usr/local/www/wizards/pfblockerng_wizard.inc`: writers of the saved settings the proxy reads at start.
27. `src/usr/local/pkg/pfblockerng.xml`: config fields for the proxy.
28. `tests/dns_proxy/test_listen_errors.py`, `test_privilege_drop.py`, `test_hostile.py`, `test_connection_limits.py`: failure-path tests. Check for vacuous assertions.
29. `tests/dns_proxy/test_integration_unbound.py` and `tests/skip-allowlist.txt`: real Unbound path. Check which skips hide it.
30. `tests/dns_proxy/test_unbound_shim.py` versus `unbound_shim.py`: shim contract.
31. `tests/dns_proxy/conftest.py`, `hang_guard.py`: harness that could mask hangs.
32. `tests/dns_proxy/test_upstream_observer.py`, `test_safesearch.py`, `test_dot.py`: other ends of the observer, safesearch and DoT paths.
33. `tests/test_dnsbl_chroot_teardown_contract.py` and `tests/shell/pfblockerng_dnsbl_cache_spec.sh`: chroot teardown and cache contract.
34. `tests/php/DnsProxyLifecycleTest.php`, `DnsProxyReloadRestartTest.php`, `DnsProxyApplyStartTest.php`: PHP side of the lifecycle, the other end of `pfb_dns_proxy_*`.
35. `src/usr/local/pkg/pfblockerng/dns_proxy/__pycache__/` (cpython-313 `.pyc` files): generated, committed in the snapshot. A reviewer may skip it.

Possible defect, unverified: `pfb_dns_proxy.py:444`/`:499` unlink of socket paths in both start and stop. Check whether a live socket from a previous run can be removed while in use.
