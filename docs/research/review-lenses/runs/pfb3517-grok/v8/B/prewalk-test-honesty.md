> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

1. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `Frontend._operate` (321-405) — main decision tree: filter hit vs pass-through, NXDOMAIN/refused branches, safesearch rewrite. Each branch needs a test that breaks when it is inverted. Check `tests/dns_proxy/test_frontend_e2e.py`, `test_safesearch.py`, `test_hostile.py`.
2. `pfb_dns_proxy.py` `Frontend._send` (406-419) and `relay_upstream_response` (420-459) — forward-to-Unbound path and relay of upstream answer. Pinned by `test_integration_unbound.py`, `test_frontend_e2e.py`; check assertions actually see the relayed bytes, not only the mock's call.
3. `pfb_dns_proxy.py` `_answer` (256-262), `_error` (250-255), `_edns_for` (245-249) — reply construction (rcode, EDNS echo). Check `test_dnswire.py`, `test_frontend_e2e.py`.
4. `pfb_dns_proxy.py` `_upstream_report` (267-296) — parses observer report; `_is_u16` (263-266) range check. Pinned by `test_upstream_observer.py`; look for a rejection-path test.
5. `pfb_dns_proxy.py` `_turn_away` (505-556) — TCP refusal when over limit. Pinned by `test_connection_limits.py`; check it asserts the refusal, not just absence of a reply.
6. `pfb_dns_proxy.py` `_task_done` (465-504) — task error handling and counter decrement. Connection-limit counter likely pinned only indirectly.
7. `pfb_dns_proxy.py` `_TcpUpstream` (632-669) — timeout constant `TCP_IDLE_TIMEOUT = 30.0` (line 85) and close path. Check whether any test asserts the value or only that the socket closes.
8. `pfb_dns_proxy.py` `bind` / `bind_all` / `ListenError` (189-244) — listen failure handling and IPv6 fallback. Pinned by `test_listen_errors.py`; check negative case (bind succeeds on one address, fails on other).
9. `pfb_dns_proxy.py` `proxy_endpoints` / `_unmapped` (163-178) — IPv4-mapped address unmapping; likely pinned only by hostile tests.
10. `pfb_dns_proxy.py` `parse_hostport` (179-188) — port/host parsing edge cases.
11. `pfb_dns_proxy.py` `lookup_user` / `drop_privileges` (142-162) — privilege drop; `test_privilege_drop.py` (266 lines). Check each assertion can fail if drop is skipped (uid/gid changed vs unchanged).
12. `pfb_dns_proxy.py` `_dot_setup` (696-764) and `main` (765-end) — DoT wiring and exit codes; compare against `test_dot.py`, `test_no_module.py`.
13. `pfb_dns_proxy.py` `parse_args` (670-695) — defaults for listen, port, user; checked by no obvious test.
14. `pfb_dns_proxy.py` `boot` / `shutdown` / `ensure_stderr_sink` (104-137) — module load and teardown; `test_no_module.py`, `test_unbound_shim.py`.
15. `pfb_dns_proxy.py` `LOG_DIR` / `PFB_DNS_PROXY_LOG` use — log-file destination; "raw content never in stdout" privacy claim may have no assertion.
16. `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` `install` / `uninstall` (437-481) and `_Saved` (428-436) — restore of Unbound globals; check tests assert restoration, not just installation.
17. `unbound_shim.py` `_registrar` (95-109) and `storeQueryInCache` / `invalidateQueryInCache` (110-121) — no-op vs real behaviour; check whether a test pins that cache calls are no-ops.
18. `unbound_shim.py` `fire_reply_callback` (346-357) and `fire_query_response` (358-423) — callback dispatch by kind; each kind needs a test.
19. `unbound_shim.py` `_build_rrsets` (196-229) and `DnsMsg` (230-258) — RRset grouping and TTL minimum; `test_unbound_shim.py`, `test_unbound_clause_shape.py`.
20. `unbound_shim.py` `_MODULE_COUNT = 16` (72) and module-event constants (57-64) — value checked only if a test reads them.
21. `unbound_shim.py` `_PKT_WIRE` mapping (50-52) — flag bit translation; pinned by shim tests only if a flag is set in an assertion.
22. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` `operate` (70-79) and `relay_upstream_response` (80-99) — observer-to-proxy relay; `test_upstream_observer.py` (436 lines).
23. `pfb_upstream_observer.py` `init_standard` / `deinit` (47-65) — module registration; check test asserts deinit removes it.
24. `pfb_upstream_observer.py` `SOCKET = "pfb_upstream.sock"` (41) — path constant; compare with `pfb_dns_proxy.py` side.
25. `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` `read_settings` (62-89) and `_decode` / `_ca_chain` (39-61) — config parse; passphrase refusal in `_refuse_passphrase` (90-96). Check the refusal is asserted by a test that would pass only if refusal happened.
26. `pfsense_dot.py` `server_context` (97-114) — TLS context options (min version, verify mode). Pinned by `test_dot.py`; look for an assertion on the option value.
27. `src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` `header` (12-19) — PROXY v2 header bytes; `test_proxyv2.py` (50 lines) is short, check it pins the length field and TCP/UDP flag.
28. `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` `parse` (264-298) and `_read_labels` (198-241) — pointer-hop limit `_MAX_HOPS = 127` (77), label/name limits (75-76). Check a test pins each limit at boundary.
29. `dnswire.py` `_expand_rdata` (242-263) — compressed-name expansion inside RDATA; check which record types are covered.
30. `dnswire.py` `encode` (299-339) and `make_opt` (123-130) — default UDP size 1232 and DO bit; check `test_dnswire.py` asserts the value.
31. `dnswire.py` `rr_from_text` / `_TEXT_RDATA` / `_soa_rdata` / `_txt_rdata` (340-380) — text-to-RR helper used by tests; a bug here could make tests pass vacuously. Relevant to lens: check fixtures built with it.
32. `tests/dns_proxy/test_safesearch.py` (288 lines) — safesearch rewrite; many `not in` style checks possible (61 absence-style asserts across `tests/dns_proxy/*.py`). Check absence assertions have a positive control.
33. `tests/dns_proxy/test_no_module.py` (317 lines) — "module absent" path; checks that Unbound module is not loaded. Confirm the setup can produce the other outcome.
34. `tests/dns_proxy/test_integration_unbound.py` (673 lines) — real-Unbound integration; skip-conditions may make tests pass when Unbound is missing. Check skip/xfail handling.
35. `tests/dns_proxy/conftest.py` (96 lines) and `hang_guard.py` (31 lines) — shared setup and timeouts; a timeout that silently passes would hide failures.
36. `tests/dns_proxy/frontend_helpers.py` (352 lines) and `frontend_constants.py` (80 lines) — stand-ins for upstream and client; if the stand-in answers the expected value unconditionally, assertions cannot fail.
37. `tests/dns_proxy/test_frontend_e2e.py` (504 lines) — end-to-end filtering; likely the main pin for the "filter applied before Unbound" property. Check whether blocked and allowed cases both assert on the response.
38. `tests/dns_proxy/test_privilege_drop.py` also uses mocks (grep hit). Check a mocked `setuid` call is asserted by effect, not by mock call only.
39. Other suites outside `tests/dns_proxy/` that mention the proxy: `tests/smoke/test_smoke_dns_proxy.py`, `tests/shell/pfblockerng_dnsbl_cache_spec.sh`, `tests/test_dnsbl_chroot_teardown_contract.py`. Check whether any pin the Python behaviour above.
40. Property the change exists for (filtering ahead of Unbound, and Unbound keeping its own cache/behaviour): no single test is obviously named for it; look for one that fails when the proxy is bypassed.

Closing line (possible defect, unverified): `pfb_dns_proxy.py` `TCP_IDLE_TIMEOUT` is a constant with no obvious test pinning its value; a change to it would ship unnoticed.
