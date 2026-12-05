> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

- `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (RR_TYPE_* block, lines 27-40, and `__all__` near 397) — RR type constants duplicate `dnswire.py` TYPE_* (lines 22-33) for the same values; second copy of the same table. Check which ones the shim actually reads (`RR_TYPE_NS/PTR/MX/TXT/CNAME/SRV/DNAME/SIG/ANY` used by `pfb_unbound.py` too).
- `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` `_TYPE_NAMES` (35-), `type_str` (85) vs `unbound_shim.py` and `src/usr/local/pkg/pfblockerng/pfb_unbound.py` `type_str` — three rtype-to-name helpers; check whether one is redundant.
- `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` PKT_* flags (43-50) and `_PKT_WIRE` (50) — parallel to `dnswire.py` QR/AA/TC/RD/RA/CD (15-20); mapping layer may be needed for the Unbound ABI, but verify the pair is not two copies of one table.
- `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` `_MODULE_COUNT` (72) and MODULE_* constants (57-64) — compare with `pfb_unbound.py` MODULE_* definitions; only the used subset should remain.
- `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` `AD` bit usage: `PKT_AD` (64) appears only in shim and its test; check whether any production path sets or reads it.
- `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` `labels_to_text` (143) — only used inside dnswire; check whether a second label-to-text path exists in `_label_text` (131) and `name_from_rdata` (193, used only by proxy).
- `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` `make_opt` (123) — production user is `pfb_dns_proxy.py` `_edns_for` (245); check for a duplicate EDNS builder in `unbound_shim.py`.
- `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` TYPE_NS/TYPE_PTR/TYPE_SOA/TYPE_MX/TYPE_RRSIG (24-33) — only referenced as table keys; confirm each still has a production reader.
- `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` `rr_from_text` / `_TEXT_RDATA` / `_txt_rdata` / `_soa_rdata` (340-380) — text-to-RR parser used only by tests (`tests/dns_proxy/frontend_helpers.py`, `test_hostile.py`); test-only code in production module.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `MAX_REPORT_QNAME` (97), `MAX_REPORT_OPTIONS` (95), `MAX_REPORT_OPTION_HEX` (96), `_upstream_report` (267) — report-size limits for observer input; check whether the observer path that feeds them is reachable from production.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `_unmapped` (163) and `proxy_endpoints` (170) — check whether both are needed or one wraps the other.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `parse_hostport` (179) — small parser; check for a near-duplicate in `pfsense_dot.py` or `main`/`parse_args` (670, 765).
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `ensure_stderr_sink` (104) and `boot`/`shutdown` (114, 130) — `ensure_stderr_sink` is referenced only by tests; check production use.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `_TcpUpstream` (632) and `_forward_udp` (613) — two upstream transports; check overlap with `Frontend._send` (406) and `_chase_cname` (384).
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `_ObserverServer` (591) and `_ReplyCatcher` (599) — possible overlap with `_UdpServer` (557); check for a shared base or a duplicate datagram handler.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `TLS_HANDSHAKE_TIMEOUT` (91), `MAX_TCP_CLIENTS` (90), `MAX_UDP_INFLIGHT` (89) — limits set as module constants; check whether any is never read in a branch that runs.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` `RCODE_FORMERR` (86) — only in this file; check if a FORMERR path is reachable.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` `DEFAULT_PORT` (21) — only in this file; check whether `pfb_dns_proxy.py` `parse_args` (670) or `_dot_setup` (696) repeats 853 as a literal.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` `_refuse_passphrase` (90) and `_decode`/`_ca_chain` (39, 50) — check whether `read_settings` (62) does work these helpers are meant to do.
- `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` `RRSetKey`/`RRSetData`/`RRSetEntry`/`RRSet`/`RRSets` (122-145) and `_build_rrsets` (196) — five classes for one job; check how many fields/classes are read.
- `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` `ReplyAddr`, `MeshReply`, `MeshInfo`, `ExtState`, `module_env` (292-319) — check which fields are read by `pfb_dns_proxy.py` and `pfb_upstream_observer.py`; unread fields are dead.
- `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` `DNSMessage` (259) and `DnsMsg` (230) — two message wrappers; check whether one is superseded by the other.
- `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` `storeQueryInCache`/`invalidateQueryInCache` (110-114) and `_registrar` (95) — check that every registered kind has a production caller.
- `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` `init_standard` (47), `deinit` (60), `inform_super` (66), `operate` (70), `relay_upstream_response` (80) — the observer is loaded by Unbound; check that `inform_super` and `deinit` are used, and that `relay_upstream_response` is not duplicated by `pfb_dns_proxy.py` `_upstream_report` (267).
- `src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` (whole file, 19 lines) — check whether a PROXY-protocol parser duplicates code elsewhere or has no production caller (tests: `tests/dns_proxy/test_proxyv2.py`).
- `tests/dns_proxy/frontend_constants.py` and `tests/dns_proxy/frontend_helpers.py` (80, 352 lines) — check overlap: constants defined here that `conftest.py` or test files also define.
- `tests/dns_proxy/dot_helpers.py` vs `tests/dns_proxy/test_dot.py` — check for duplicated TLS/cert builders.
- `tests/dns_proxy/hang_guard.py` (31 lines) — check whether `conftest.py` provides the same timeout guard.
- `tests/dns_proxy/test_connection_limits.py` and `test_hostile.py` — both test the same limits (`TCP_IDLE_TIMEOUT`, `log_warn`); check for duplicate scenarios.
- `tests/dns_proxy/test_unbound_clause_shape.py` (135 lines) vs `test_unbound_shim.py` / `test_integration_unbound.py` — check for superseded or duplicate assertions.
- `tests/dns_proxy/test_frontend_e2e.py` and `test_no_module.py` — check for a second copy of the proxy startup path.

Probable defect, one line: `RR_TYPE_*` copies in `unbound_shim.py` and `dnswire.py` must agree on every value; a mismatch changes RRset classification.
