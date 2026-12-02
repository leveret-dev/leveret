> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Paths under `src/usr/local/pkg/pfblockerng/dns_proxy/` unless marked `tests/`. Most relevant first.

1. `pfb_dns_proxy.py:339` (`Frontend`, `qdcount != 1 or ancount+nscount+arcount > MAX_QUERY_RRS`): FORMERR cap on 8 RRs. No test name pins it; check `tests/dns_proxy/test_hostile.py` FORMERR section (line 86 onward) and `test_frontend_e2e.py:216`.
2. `pfb_dns_proxy.py:267-296` (`_upstream_report`) and `:275` (qname length `<= MAX_REPORT_QNAME`, `_is_u16` on qtype/flags): observer-report validation. `tests/dns_proxy/test_upstream_observer.py` covers options and hex size, not the qname bound or qtype/flags rejection by name.
3. `pfb_dns_proxy.py:149-157` (`drop_privileges`: `setgroups([])`, `setgid`, `setuid` order): `tests/dns_proxy/test_privilege_drop.py:48` spies call order. Check whether `setgroups([])` is asserted or only the ids in `/proc` status (`test_privilege_drop.py:208`).
4. `pfb_dns_proxy.py:163-173` (`_unmapped`, `proxy_endpoints`, IPv4-mapped unwrap): only `tests/dns_proxy/test_frontend_e2e.py` mentions it. Check whether a mapped-address case is asserted or only plain IPv4.
5. `pfb_dns_proxy.py:303` (`max_udp_inflight` default `MAX_UDP_INFLIGHT`=512): no test names the constant. `test_no_module.py:200` likely overrides the cap, so the default value is unpinned.
6. `pfb_dns_proxy.py:90` (`MAX_TCP_CLIENTS`=128): no test names the constant. `test_connection_limits.py` uses a cap of 2 (line 218). Default value unpinned.
7. `pfb_dns_proxy.py:85` (`TCP_IDLE_TIMEOUT`=30) and `tests/dns_proxy/test_hostile.py`, `test_connection_limits.py`: check that a test sees the close at the deadline, not just that the constant is read.
8. `pfb_dns_proxy.py:91` (`TLS_HANDSHAKE_TIMEOUT`=10) and `tests/dns_proxy/test_connection_limits.py`: check the drop happens at 10 s and would fail if the timeout were removed or set to asyncio's 60 s.
9. `pfb_dns_proxy.py:104-112` (`ensure_stderr_sink`): recursion guard when LOG_DIR is unusable. No test name found; check `test_no_module.py` and `test_listen_errors.py`.
10. `pfb_dns_proxy.py:204-242` (`bind`, `bind_all`): socket options and per-address skip. `test_listen_errors.py:107-156` covers skip behaviour; check the option calls (for example `IPV6_V6ONLY`) are pinned by anything.
11. `pfb_dns_proxy.py:557-598` (`_UdpServer`, `_ObserverServer`): drop of response packets on the client port. `tests/dns_proxy/test_no_module.py:113` pins it; check that the assertion would fail if the drop were removed.
12. `pfb_dns_proxy.py:599-631` (`_ReplyCatcher`) and `:632-669` (`_TcpUpstream`, lazy Unbound connection): `test_connection_limits.py`, `test_frontend_e2e.py`. Check the lazy-connect is asserted, not just that the reply arrives.
13. `pfb_dns_proxy.py:696-764` (`_dot_setup`): DoT disabled path and missing-certificate path. `tests/dns_proxy/test_dot.py` (14 tests) and `test_listen_errors.py:180`. Check the disabled branch (no TLS socket, no context) is asserted.
14. `pfb_dns_proxy.py:765-` (`main` exit codes): only `1` is asserted (`test_listen_errors.py:206`, `:215`). The success exit and the stop-on-SIGTERM path: `test_no_module.py:310`.
15. `pfb_dns_proxy.py:114-136` (`boot`, `shutdown`): `shutdown` must uninstall the shim. Check a test sees `unbound_shim.uninstall()` run and the saved callables restored.
16. `pfb_dns_proxy.py:80-103` constants `OBSERVER_SOCKET`, `LOG_DIR`: `test_no_module.py:283` asserts the observer socket exists only with a module. Check the socket path itself is pinned.
17. `unbound_shim.py:428-480` (`_Saved`, `install`, `uninstall`): restore of originals. `tests/dns_proxy/test_unbound_shim.py` (25 tests). Check an uninstall test that would fail if restore were skipped.
18. `unbound_shim.py:95-109` (`_registrar`) and `:346-357` (`fire_reply_callback`): callback kind routing. Check each kind has a test that fails on a wrong kind.
19. `unbound_shim.py:110-120` (`storeQueryInCache`, `invalidateQueryInCache`): no-op or real effect. Check a test asserts the effect, not only that the call returns.
20. `unbound_shim.py:192-229` (`_rr_data`, `_build_rrsets`): RRset grouping and TTL. `test_unbound_shim.py` and `test_unbound_clause_shape.py` (3 tests). Check TTL and rrset count are asserted.
21. `unbound_shim.py:230-291` (`DnsMsg`, `DNSMessage`): rcode, flags, AD/CD bits. Check flag bits are asserted by a test that flips them.
22. `dnswire.py:198-241` (`_read_labels`): compression pointer loop and bounds. `tests/dns_proxy/test_hostile.py` (pointer bombs). Check the loop-limit branch is pinned, not only that the parser survives.
23. `dnswire.py:147-188` (`name_to_labels`): 63-byte label and 255-byte name limits. `tests/dns_proxy/test_dnswire.py` (24 tests). Check both boundaries (63/64, 255/256).
24. `dnswire.py:123-130` (`make_opt`, default udp_size 1232, DO bit): check an EDNS size or DO assertion exists in `test_dnswire.py` or `test_frontend_e2e.py`.
25. `dnswire.py:242-263` (`_expand_rdata`): per-type rdata expansion. Check which rtypes have a test that fails on a wrong length.
26. `dnswire.py:193-197` (`name_from_rdata`): used where? Check the caller has a test.
27. `pfsense_dot.py` (whole file, 114 lines): DoT settings parsing and defaults. `test_dot.py` covers DoT, check the defaults and the invalid-value branches are pinned.
28. `proxyv2.py` (whole file, 19 lines): PROXYv2 header bytes. `tests/dns_proxy/test_proxyv2.py` (8 tests). Check the address-family and length fields are asserted, not only the signature.
29. `pfb_upstream_observer.py:47-65` (`init_standard`, `deinit`) and `:70-79` (`operate`): test_upstream_observer.py (19 tests). Check the event branches each have a test.
30. `pfb_upstream_observer.py:80-99` (`relay_upstream_response`): check it sends exactly the expected payload to the proxy socket, and a test fails if it sends nothing.
31. `pfb_dns_proxy.py:245-262` (`_edns_for`, `_error`, `_answer`): the FORMERR/SERVFAIL response shape, including whether the question is echoed. `test_no_module.py:93` and `:105` pin the SERVFAIL and FORMERR cases.
32. Benefit to test: blocked names answered by the proxy without reaching Unbound. Check `FakeUnbound` call counts are asserted (`test_frontend_e2e.py`, `test_safesearch.py`). An assertion on a stand-in that records nothing would pass vacuously (obligation 3).
33. Benefit to test: "the proxy runs ahead of Unbound, and Unbound is unchanged". `tests/dns_proxy/test_integration_unbound.py` (15 tests) and `test_unbound_clause_shape.py`. Check the clause-shape test would fail if the proxy-only clause appeared when the proxy is off.
34. Benefit to test: "off by default". `test_no_module.py:226` asserts it. Check the assertion covers the config file, not only the function default.
35. Benefit to test: "a hostile client cannot stop service". `test_hostile.py` (15 tests) and `test_connection_limits.py`. Check each asserts the plain listener still answers after the flood, not only that nothing crashed.
36. `src/usr/local/pkg/pfblockerng/dns_proxy/` safesearch path, via `tests/dns_proxy/test_safesearch.py:136` (www variant), `:182` (other types relayed untouched), `:190` (DNSBL block wins over safesearch). Check the relayed-untouched assertion compares the full answer, not one field.
37. `tests/dns_proxy/test_frontend_e2e.py:453` (`len(headers) == 1`): one-sided count. Check it fails if the header is duplicated or missing.
38. `tests/dns_proxy/test_listen_errors.py:171`, `:194` (`len(bound) == 1 and answers == [DNSBL_VIP4]`): a compound assertion; check each half can fail alone.

Closing: no likely defect seen in skim. Unverified: the RRS cap (item 1) and the default caps (items 5, 6) may be untested by name; a search of `test_hostile.py` would settle it.
