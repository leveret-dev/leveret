> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

src/usr/local/pkg/pfblockerng/pfb_unbound.py:63-110 (`from unboundmodule import`) — names the shim must provide; the module is imported unchanged.
src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526 `init_standard` — boot path: callbacks, ini, threads, `py_error.log` (1599), relative paths under cwd (1719+).
src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948 `deinit`, 4033 `inform_super` — lifecycle the proxy calls or never calls.
src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387 `operate` — events and `ext_state` values the proxy's `_operate` must drive (NEW/PASS, MODDONE, WAIT_MODULE, RESTART_NEXT, FINISHED).
src/usr/local/pkg/pfblockerng/pfb_unbound.py:2688 `get_q_ip` — client address from `mesh_info.reply_list.query_reply.addr`, not a field the proxy sets directly.
src/usr/local/pkg/pfblockerng/pfb_unbound.py:2705 `get_q_ip_comm` — `kwargs["repinfo"].addr` / `pfb_addr` used by the reply callbacks.
src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835-3918 `inplace_cb_reply*` and `inplace_cb_query_response` — argument lists and `edns_opts_back_in_iter` the shim's fire_* must match.
src/usr/local/pkg/pfblockerng/pfb_unbound.py:7286 `_safesearch_baked_fallback`, 7312 `safesearch_cname_redirect` — `DNSMessage` text RRs, `set_return_msg`, `storeQueryInCache`, `MODULE_RESTART_NEXT`, `rep.security`.
src/usr/local/pkg/pfblockerng/pfb_unbound.py:2535 `classify_upstream_block`, 3891 `_upstream_edns_opts` — properties the observer report is supposed to preserve (flags, EDE).
src/usr/local/pkg/pfblockerng/pfb_unbound.py:1133 `pfb_control_watcher`, 1260 `pfb_query_watcher`, 700 `pfb_py_status_*` — files and sockets shared with PHP while the module now runs in the proxy.
stubs/python/unboundmodule.py:150-430 (`DNSMessage`, `module_qstate`, registrars, `storeQueryInCache`) — the other implementation of the same pythonmod surface the suite already trusts.
tests/conftest.py:10-19 — injects that stub onto builtins for every existing `pfb_unbound` test.
tests/test_pfb_unbound.py:1393 `TestModuleConstantsStubFidelity`, 1416 `TestSetReturnMsgStubFidelity` — numeric event/state values and `set_return_msg` replace-vs-mutate contract.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027 `pfb_dns_proxy_service` — argv the rc script actually passes (`--listen`, `--port`, `--upstream`, `--module-dir`, `--user`, `--dot`).
src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977 `pfb_dns_proxy_listen` — which addresses become `--listen` (loopback added only in the service writer).
src/usr/local/pkg/pfblockerng/pfblockerng.inc:12290 `pfb_dns_proxy_observer_wanted`, 12520 `pfb_unbound_python` — when Unbound loads `pfb_unbound` vs `pfb_upstream_observer` vs neither (`python_order`, `python_script`).
src/usr/local/pkg/pfblockerng/pfblockerng.inc:9860-9995 — unbound.conf `python-script:` lines that must name the same script as `pfb_unbound_python`.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:12353 `pfb_dns_proxy_resolver` and ~12470 the custom_options block — `port: 5354`, proxy-protocol port, ACL lines the proxy's PROXYv2 forward depends on.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:12242 `pfb_dns_proxy_acl_networks` — IPv6 networks that block must match what the proxy relays.
src/usr/local/pkg/pfblockerng/pfblockerng.sh:404-417 `dnsbl_cache` — copies `pfb_upstream_observer.py` from `dns_proxy/` flat into `/var/unbound`.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258 and 3480 — DNS redirect target and `pfb_dns_proxy_ensure_running` when the snapshot is set.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1407 `dnsbl/pfb_dns_proxy` and `pfb_dns_proxy_saved` — config keys the toggle and the snapshot share with the page save.
src/usr/local/pkg/pfblockerng/pfb_dnsbl_regex_rules.py — imported by `pfb_unbound.py` from the module dir the proxy chdirs into.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py (whole, ~100 lines) — Unbound-side producer of the JSON datagram the proxy consumes; easy to treat as a helper.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:337 `rr_from_text` — parser for the text RRs `DNSMessage.answer`/`authority` append.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — header Unbound's `proxy-protocol-port` clause is written to accept.
tests/dns_proxy/test_unbound_shim.py — compares the shim to `stubs/python/unboundmodule.py` and the TYPE_CHECKING import.
tests/dns_proxy/test_upstream_observer.py — loads the observer the way pythonmod does.
tests/dns_proxy/test_unbound_clause_shape.py — shape of the custom_options block vs the proxy's listen/forward.
tests/php/DnsProxyServiceTest.php ~368 — expected rc argv, including `--dot` iff `enablessl`.
tests/php/DnsProxyAclTest.php — `pfb_dns_proxy_resolver` ACL and snapshot.
tests/shell/pfblockerng_dnsbl_cache_spec.sh ~53 — observer staged flat, `dns_proxy/` not copied into the chroot.
tests/test_dnsbl_chroot_teardown_contract.py:20 — observer listed with the other chroot files.

Likely defect to check: `unbound_shim.storeQueryInCache` is a no-op, while `safesearch_cname_redirect` refuses `MODULE_RESTART_NEXT` unless that store returns true.
