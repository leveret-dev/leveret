> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`Frontend.resolve`, ~327–382), central state machine: header/qdcount/opcode gates, MODDONE upstream relay identity, MODULE_RESTART_NEXT, and the non-FINISHED → SERVFAIL path.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`Frontend._chase_cname`, ~384–404), replays Unbound iterator chase for SafeSearch; boundaries on planted CNAME shape, unparseable chase wire, and second RESTART ignored.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`Frontend._send`, ~406–418), rcode/msg/relay precedence and when `_error` vs `_answer` vs raw relay bytes run.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`_upstream_report`, ~267–291), every validation branch on observer JSON before `fire_query_response`.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`_edns_for`, `_error`, `_answer`, ~245–260), EDNS DO echo and flag merging (RD/CD/AA/RA) at encode boundaries.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`resolve` MODDONE path, ~365–374), `base_rcode` vs NXDOMAIN in flags and the object-identity check that chooses pass-through relay.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`proxy_endpoints`, ~170–176), IPv4-mapped and cross-family local address normalization feeding PROXYv2.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`_forward_udp`, `_TcpUpstream.__call__`, ~613–659), timeout/silence, query-id match, and one reopen retry—inputs that become SERVFAIL upstream.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`parse_hostport`, `bind`/`bind_all`, ~179–239), host:port and listen failure branches affecting what addresses queries hit.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`DnsMsg.from_message`, ~247–256), upstream reply → `return_msg` (CD stripped, OPT dropped, missing-question fallback).
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`_build_rrsets`, ~196–227), rrset grouping, RRSIG attachment, and TTL minimum—what the module sees in `rep`.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`DNSMessage.set_return_msg`, ~273–285), encode failures must not leave a partial `return_msg` (SafeSearch planting).
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`storeQueryInCache`/`invalidateQueryInCache`, ~110–115), always-true cache vs real Unbound—drives `safesearch_cname_redirect` store/restart decisions in the proxy.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`fire_reply_callback`, `fire_query_response`, ~346–367), callback dispatch and exception swallowing (logging side effects vs reply bytes).
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`query_info`, `module_qstate`, ~168–336), names/types/classes and `mesh_info.reply_list` client chain `operate()` reads.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (`parse`, `encode`, ~264–310), record-count precheck, truncation, and tail bytes ignored.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (`name_to_labels`, `_read_labels`, `_expand_rdata`, ~147–261), compression limits, label length, and rdata layout errors surfaced as FORMERR/SERVFAIL.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (`rr_from_text`, `name_from_rdata`, ~193–366), text RR path the module uses via `DNSMessage` and CNAME chase target extraction.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` (`header`, ~12–19), family mismatch and address packing before any query leaves the proxy.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` (`relay_upstream_response`, ~80–99), JSON field shapes and empty client vs real mesh client on the Unbound side.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/pfb_unbound.py` (`operate`, ~7387+), module states/events the proxy must drive (`MODULE_WAIT_MODULE`, `MODULE_FINISHED`, errors); compare to proxy’s omitted `MODULE_WAIT_SUBQUERY` / `MODULE_EVENT_PASS` paths.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/pfb_unbound.py` (`safesearch_cname_redirect`, ~7312–7384), reference behaviour for `_chase_cname` and store-failure fallback the shim’s stub cache changes.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/pfb_unbound.py` (`inplace_cb_query_response`, `_upstream_edns_opts`, ~3891–3942), upstream-block classification inputs relayed from observer reports.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/pfb_unbound.py` (`get_q_ip`, `inplace_cb_reply*`, ~2688–2703, ~3835+), client IP from `mesh_info` / `repinfo`—must match what `fire_reply_callback` passes.
`scratchpad/pfb-3517/tests/dns_proxy/test_hostile.py`, boundary tests for pre-parse rejects, overload drops, upstream id mismatch, and qclass propagation.
`scratchpad/pfb-3517/tests/dns_proxy/test_safesearch.py`, MODULE_RESTART_NEXT chase, EDNS on chase, baked fallback, and second-restart SERVFAIL expectations.
`scratchpad/pfb-3517/tests/dns_proxy/test_dnswire.py`, exhaustive wire/name/RR edge cases the proxy’s parse/encode paths rely on.
`scratchpad/pfb-3517/tests/dns_proxy/test_unbound_shim.py`, shim parity tests including `DnsMsg`, callbacks, and unencodable RR handling.
`scratchpad/pfb-3517/tests/dns_proxy/test_upstream_observer.py`, observer operate states and report → module callback wiring.
`scratchpad/pfb-3517/tests/dns_proxy/test_integration_unbound.py` / `test_no_module.py`, `--no-module` and missing-module dirs: relay-only paths without `_operate`.
`scratchpad/pfb-3517/tests/dns_proxy/conftest.py`, how real `pfb_unbound.py` is booted—inputs to `boot()`/`init_standard()` the proxy shares with production.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` (`read_settings`, `server_context`, ~62–100), TLS port/cert parsing errors (DoT path still calls same `resolve`).
`scratchpad/pfb-3517/tests/dns_proxy/hang_guard.py`, `frontend_constants.py`, `frontend_helpers.py`, `dot_helpers.py`, test harness only—little decision logic; safe to skim after source.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/__pycache__/`, generated bytecode in checkout—not logic.

Likely defect: `Frontend.resolve` never handles `MODULE_WAIT_SUBQUERY` (or a second `MODULE_EVENT_PASS` after NEW); if `operate()` returns either, the proxy forces SERVFAIL without forwarding.