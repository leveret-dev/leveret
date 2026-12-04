> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Note: the area file `lenses9/runtime.md` has no "Inventory" section; it holds "What correct means", "What to walk" and "Thinking a function through". Entries below come from grep over the checkout, not from a read of each function.

1. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `resolve` (about lines 327-383): main per-query path; `except dnswire.WireError` and bare `except Exception` at 343 and 377. Check what each failure returns and whether the reply is truthful.
2. same file `_chase_cname` (384-405) and `_send` (406-419): CNAME chase loop bounds, repeated effects, and how the filtered answer is carried into the next step.
3. same file `relay_upstream_response` (420-432) and `_upstream_report` (267-297): ValueError handling, `_is_u16` checks, and what state the qstate keeps.
4. same file `serve_observer` (433-459): `os.unlink(path)` on an existing socket path, then bind; check for a racing second instance or a stale path.
5. same file `stop` (487-504): `os.unlink` at 499 and gather with `return_exceptions=True`; does cleanup run when a task fails?
6. same file `_tcp_client` and `_turn_away` (505-557): error swallowing at 541 and 547; whether a client still gets a reply or is silently dropped.
7. same file `_forward_udp` (613-634) and the TCP forwarder `__call__` (635-660): OSError at 621 (out of descriptors) and 655, timeout versus silence; the `close` at 661 and whether the socket is closed on every path.
8. same file `bind` and `bind_all` (204-244): the `except BaseException` at 220 that closes `opened`; partial bind when one of several listen addresses fails (237).
9. same file `serve` (707-764) and `main` (765-775): `except BaseException` at 737, and `OSError` at 748. Teardown order and what is left bound after a partial start.
10. same file `_dot_setup` (696-706) and `parse_args` (670-695): `ValueError` at 691 and config errors at 702; check how bad input becomes a status.
11. same file `drop_privileges` and `lookup_user` (142-162): order of setgid, setgroups and setuid; the OSError at 156 leaves the process half-dropped if it is ignored.
12. `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` `set_return_msg` (273-290): `except ValueError` at 281; a failed write may leave a partial message.
13. same file `_build_rrsets` (196-232) and `DnsMsg.from_message` (248-259): the fallback question, and counts versus the real section lengths.
14. same file `fire_reply_callback` (346-357) and `fire_query_response` (358-370): both swallow exceptions by design (354, 366). Check whether a swallowed failure leaves a query unanswered or a cache entry half-written.
15. same file `storeQueryInCache` (110) and `invalidateQueryInCache` (114): stubs or real behaviour? If real, they hold state that can go stale after a filter-list change.
16. same file `install` (437-462) and `uninstall` (463-481): `except BaseException` at 457 and the cleanup of module registration.
17. same file `_registrar` (95-108): the id and env captured in the closure, and what happens when registration fails midway.
18. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` `init_standard` (47-58), `deinit` (60-65) and `relay_upstream_response` (80-98): the module global `_sock` set at 50 and never reset if `deinit` is skipped; `except Exception` at 95 swallows everything.
19. `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` `server_context` (97-113): key file written with `os.O_EXCL` and mode 0600 at 106, with a try/except at 112. A key file left behind by a previous run makes the O_EXCL write fail, so check the retry or reuse path.
20. same file `read_settings` (62-89) and `_decode` (39-48): `binascii.Error` at 46 and `ET.ParseError` at 69; check whether a malformed config becomes a silent default.
21. `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (380 lines, not grepped): parser for names, compression pointers and lengths; the hostile-input path.
22. `src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` (19 lines): PROXY-protocol header; check length and family handling against `proxy_endpoints` (pfb_dns_proxy.py 170-178).
23. `src/usr/local/pkg/pfblockerng/pfb_unbound.py`: the other end of the Unbound interface that the proxy drives unchanged. Compare how it reads and writes the same state the proxy's shim touches.
24. `tests/dns_proxy/test_unbound_shim.py` and `tests/dns_proxy/test_upstream_observer.py`: check whether they assert return values and exceptions of the functions listed in entries 12-18, or only that calls happen.
25. `tests/dns_proxy/test_listen_errors.py` and `tests/dns_proxy/test_privilege_drop.py`: cover the partial-bind (8) and partial-drop (11) paths?
26. `tests/dns_proxy/test_hostile.py` and `tests/dns_proxy/test_dnswire.py`: malformed wire input; check which length and pointer boundaries they cover.
27. `tests/dns_proxy/test_integration_unbound.py` and `tests/dns_proxy/test_unbound_clause_shape.py`: the generated Unbound config and the shim install path; compare with the config the PHP side writes.
28. `tests/dns_proxy/test_dot.py` and `tests/dns_proxy/dot_helpers.py`: the DoT key-file path (19) and whether tests reuse a key file across runs.
29. `tests/dns_proxy/hang_guard.py` and `tests/dns_proxy/test_connection_limits.py`: timeouts and connection caps; check whether they hide a leak instead of asserting one.
30. `tests/dns_proxy/test_frontend_e2e.py` and `tests/dns_proxy/frontend_helpers.py`: end-to-end paths that run the real listener; check whether they run the failure branches or only the success path.
31. `tests/dns_proxy/test_safesearch.py`: a filter rewrite path; compare against the filtering module it calls.
32. `tests/dns_proxy/test_no_module.py`: the case where the shim module is absent; check the fallback is reported, not hidden.
33. `tests/dns_proxy/conftest.py` and `tests/dns_proxy/frontend_constants.py`: shared fixtures; check that state such as the module global `_sock` (pfb_upstream_observer.py 43) is reset between tests.
34. `src/usr/local/pkg/pfblockerng/` filter module (the "existing filtering module" the proxy applies): find its entry point and how the proxy calls it, since the proxy copies its result into a reply.
35. PHP and rc side that starts or stops the proxy (out of scope for review, but read when checking the start and stop path of entries 4, 5 and 9): find the call sites of `pfb_dns_proxy.py` `main` and its pidfile or socket handling.

Likely defect, unverified: `pfsense_dot.py` 106 uses O_EXCL on a key path that may already exist from an earlier run (entry 19); check whether the caller deletes it first.
