> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`Frontend.resolve`, ~327–382), every input path through header checks, module states, upstream relay vs rebuild, and error handling.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`Frontend._chase_cname`, ~384–404), MODULE_RESTART_NEXT emulation: planted CNAME shape, chase wire/EDNS, merged answer, second MODDONE with no further restart.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`Frontend._send`, ~406–418), rcode/msg/relay triage and when bare `_error` vs `_answer` vs byte relay runs.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`resolve` upstream pass, ~365–374), `base_rcode` from Unbound flags vs NXDOMAIN, identity check on `return_msg` before relaying raw bytes.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`_error`, `_answer`, `_edns_for`, ~245–260), flag bit copying (RD/CD/AA/RA) and OPT echo boundaries.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`_upstream_report`, ~267–291), JSON report validation caps and hex decode edges matching observer output.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`Frontend.relay_upstream_response`, ~420–431), malformed report handling vs successful `fire_query_response`.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`_forward_udp`, `_TcpUpstream`, ~613–659), timeout/silence, query-id match on UDP, TCP reconnect-once branch.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`proxy_endpoints`, `parse_hostport`, `bind`/`bind_all`, ~170–238), address-family coercion and bind skip/aggregate behavior.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`boot`/`shutdown`, ~114–136), shim install + `init_standard` success/failure and stderr restoration.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`serve`, ~707–762), `--no-module` vs module paths and observer socket creation failure branch.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`DNSMessage.set_return_msg`, ~273–285), text RR encoding failures and whether `return_msg` is left untouched on False.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`DnsMsg.from_message`, ~247–256), replies without question section (REFUSED) and CD stripping vs real createResponse.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`_build_rrsets`, ~196–226), RRSIG attachment, OPT drop, TTL min, owner lowercasing.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`fire_reply_callback`, `fire_query_response`, ~346–367), callback exceptions must not change reply path.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`query_info`, ~168–189), `qname_list` UTF-8 decode vs wire labels the module reads for policy.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`install`/`uninstall`, ~437–478), equivalence boundary: restores builtins/sys.modules after failed import.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (`parse`, `_read_labels`, `_expand_rdata`, ~198–293), truncation, compression hop cap, rdata layout boundaries.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (`encode`, ~299–334), name compression at 14-bit offset limit (`len(out) < 0x4000`).
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (`name_to_labels`, `rr_from_text`, ~147–380), presentation names and text RR types the module can emit into `DNSMessage`.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` (`relay_upstream_response`, ~80–99), report field sources vs `_upstream_report` acceptance rules.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` (`operate`, ~70–77), event→state mapping for pass-through module chain.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` (`header`, ~12–19), family mismatch and port packing fed by `proxy_endpoints`.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` (`read_settings`, `server_context`, ~62–109), XML/port validation and TLS context load failure modes.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` (`operate`, ~7387+), real module decisions the shim must surface identically (block, CNAME, NXDOMAIN, control TXT).
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` (`init_standard`, ~1526+), ini/manifest inputs that define reachable `operate` branches when booted via proxy.
`tests/dns_proxy/conftest.py` (`module_dir`, `booted`, safesearch/gp/fwd fixtures), which real `pfb_unbound.py` inputs each test enables.
`tests/dns_proxy/frontend_constants.py` (`INI`, `SAFESEARCH_CSV`, `GP_BYPASS_INI`), boundary inputs wired into booted module state.
`tests/dns_proxy/frontend_helpers.py` (`FakeUnbound`, `_upstream_reply`, PROXYv2 split), synthetic upstream replies the integration tests assume.
`tests/dns_proxy/test_frontend_e2e.py`, orchestration tests for resolve outcomes (relay, FORMERR, SERVFAIL, callbacks) — map to `Frontend` branches.
`tests/dns_proxy/test_safesearch.py`, chase/EDNS/restart limits — map to `_chase_cname` and safesearch branches in real `operate`.
`tests/dns_proxy/test_hostile.py`, hostile wire and cap behavior — map to pre-parse gates and `_read_labels` limits.
`tests/dns_proxy/test_unbound_shim.py`, shim/unbound parity oracles — what “replaces Unbound” must match.
`tests/dns_proxy/test_upstream_observer.py`, observer↔proxy report contract and module logging on synthetic reports.
`tests/dns_proxy/test_integration_unbound.py` (`test_unbound_hides_the_upstream_signals…`), why observer path must classify blocks the relay path cannot.
`tests/dns_proxy/test_dnswire.py`, unit coverage for wire codec edges the proxy relies on before/after `operate`.
`tests/dns_proxy/test_no_module.py`, `--no-module` path: parsing gates without `_operate` — distinct input surface.
`src/usr/local/pkg/pfblockerng/dns_proxy/__pycache__/*.pyc`, generated bytecode only; skip for logic review.
`tests/dns_proxy/hang_guard.py`, test harness alarm only; no production inputs.
`tests/dns_proxy/test_unbound_clause_shape.py`, PHP/Unbound config shape oracle; not Python function logic.
`tests/dns_proxy/dot_helpers.py`, certificate factory for DoT tests; not request/response decision logic.