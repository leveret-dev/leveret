> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Note: the area file `lenses9/runtime.md` has no "Inventory" section. Only "What correct means" and "What to walk" exist, so this list covers every function in the Python scope (grep of `def`/`class`).

1. `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` `install` / `uninstall` (437-481): swaps builtins and `sys.modules["pfb_unbound"]`, chdirs; restore on partial failure, state shared with the shipped module.
2. `unbound_shim.py` `_build_rrsets` (196-229) and `RRSets` / `reply_info` (145-166): derives counts and TTL from sections; ordering and `__getitem__` behaviour.
3. `unbound_shim.py` `storeQueryInCache` / `invalidateQueryInCache` (110-120) and `_registrar` (95-108): return values versus what `pfb_unbound.py` expects.
4. `unbound_shim.py` `fire_reply_callback` / `fire_query_response` (346-427): rep may be None, rcode passed through, exception paths.
5. `unbound_shim.py` `DnsMsg.from_message` (248-257) and `DNSMessage.set_return_msg` (259-291): fallback question when the message has none.
6. `unbound_shim.py` `module_qstate` / `ExtState` / `module_env` (308-338): default `client_port=0`, `query_flags`, per-module state.
7. `pfb_dns_proxy.py` `Frontend._operate` (321-405): event dispatch; every failure path to the rcode returned to the client.
8. `pfb_dns_proxy.py` `Frontend._send` (406-419) and `relay_upstream_response` (420-459): relayed bytes, query-id matching, what is cached in qstate.
9. `pfb_dns_proxy.py` `Frontend.spawn` / `_task_done` (460-504): exceptions in tasks, whether they are logged or swallowed.
10. `pfb_dns_proxy.py` `Frontend._turn_away` (505-556): TCP refusal path and writer cleanup.
11. `pfb_dns_proxy.py` `_UdpServer.datagram_received` (557-590) and `_ObserverServer.datagram_received` (591-598): drop and error handling.
12. `pfb_dns_proxy.py` `_ReplyCatcher` (599-631): future set twice, `error_received`, id mismatch.
13. `pfb_dns_proxy.py` `_TcpUpstream` (632-669): timeout, close on every exit path.
14. `pfb_dns_proxy.py` `_upstream_report` (267-296) and `_is_u16` (263-266): parsing of observer data, range check.
15. `pfb_dns_proxy.py` `_answer` / `_error` / `_edns_for` (245-262): EDNS copied from query, rcode in error replies.
16. `pfb_dns_proxy.py` `proxy_endpoints` / `_unmapped` (163-178): IPv4-mapped IPv6 handling, client versus local address.
17. `pfb_dns_proxy.py` `parse_hostport` (179-188): IPv6 brackets, port range.
18. `pfb_dns_proxy.py` `bind` / `bind_all` / `Listener.close` (189-244): partial bind failure leaves earlier listeners open?
19. `pfb_dns_proxy.py` `lookup_user` / `drop_privileges` (142-162): order of setgid, initgroups, setuid; failure partway.
20. `pfb_dns_proxy.py` `boot` / `shutdown` / `ensure_stderr_sink` (104-137): module reload, partial boot failure.
21. `pfb_dns_proxy.py` `_dot_setup` (696-764): config read failure, fallback to plain DNS.
22. `pfb_dns_proxy.py` `parse_args` / `main` (670-775): exit codes, order of setup against listening.
23. `pfsense_dot.py` `read_settings` (62-89), `_ca_chain` (50-61), `_decode` (39-49): missing or empty config fields, tlsport fallback to 853.
24. `pfsense_dot.py` `server_context` (90-114) and `_refuse_passphrase` (90-96): key passphrase refusal, SSL context options.
25. `dnswire.py` `_read_labels` (198-241): compression pointer loops, truncated input.
26. `dnswire.py` `_expand_rdata` (242-263): compressed names inside rdata.
27. `dnswire.py` `parse` (264-298): counts versus actual records, trailing bytes.
28. `dnswire.py` `encode` and `put_name` (299-339): compression table, 255/63 length limits.
29. `dnswire.py` `name_to_labels` / `encode_name` / `_label_text` (131-192): escapes, length limits, trailing dot.
30. `dnswire.py` `make_opt` (123-130): UDP size and DO bit defaults.
31. `src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` `header` (12-19): length field, mixed IPv4/IPv6 families, TCP versus UDP.
32. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` `init_standard` / `deinit` (47-64): socket path relative to the chroot, socket closed on deinit.
33. `pfb_upstream_observer.py` `operate` / `relay_upstream_response` (66-99): send errors, behaviour when the proxy is not listening.
34. `src/usr/local/pkg/pfblockerng/pfb_unbound.py` (unchanged, outside scope): the shim names it calls (`storeQueryInCache`, `DNSMessage`, `module_qstate` fields, `fire_*`); grep for each name against `unbound_shim.py`.
35. `tests/dns_proxy/test_unbound_shim.py` and `test_unbound_clause_shape.py`: which shim behaviours are asserted, and which are only exercised.
36. `tests/dns_proxy/test_listen_errors.py` and `test_privilege_drop.py`: whether partial-failure and cleanup paths are asserted.
37. `tests/dns_proxy/test_hostile.py`, `test_connection_limits.py`, `test_dnswire.py`: which malformed inputs and boundaries are covered.
38. `tests/dns_proxy/test_upstream_observer.py`, `test_dot.py`, `test_no_module.py`, `test_proxyv2.py`: coverage of the observer, DoT config and no-module branches.
39. `AGENTS.md`, `CONTRIBUTING.md` and `.agents/` at the checkout root: project rules on state, errors and tests. Not read yet.
40. Not searched: callers of `pfb_dns_proxy.py` on the PHP and rc side (the process start, arguments and exit handling). Grep for `pfb_dns_proxy` outside `dns_proxy/`.

Likely defect, unverified: none checked yet. Candidate to test first is the `install`/`uninstall` restore path (item 1), since it swaps global module state.
