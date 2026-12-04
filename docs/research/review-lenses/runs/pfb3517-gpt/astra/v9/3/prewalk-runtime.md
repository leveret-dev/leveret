> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — `operate`, `safesearch_cname_redirect`, and `_safesearch_baked_fallback` supply the real event transitions and response mutations the frontend drives.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — `init_standard`, `deinit`, and `pfb_reload_watcher` own callback registration, module lifetime, and background reloads.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — `get_details_reply`, `inplace_cb_reply*`, and `inplace_cb_query_response` consume reply sections, client addresses, and upstream EDNS data.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` — `pfb_dns_proxy_listen` and `pfb_dns_proxy_service` generate listener arguments and the production service command.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` — `pfb_dns_proxy_observer_wanted` and `pfb_dns_proxy_resolver_locked` configure the upstream end of the proxy and observer.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404` — lists runtime files and stages the observer in Unbound’s chroot.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:777` — service startup ordering relative to staging the module, lists, and INI.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480` — service recovery entry point after configuration apply.
`stubs/python/unboundmodule.py` — local reference for the Unbound Python API represented by the shim.
`tests/smoke/test_smoke_dns_proxy.py` — live pfSense checks for socket ownership, forwarding, DoT, per-client policy, and whitelist reload.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` — `Frontend.resolve`, `_chase_cname`, and `_send` connect policy decisions to wire replies.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` — `serve`, `Frontend.stop`, `_forward_udp`, and `_TcpUpstream` own sockets, tasks, timeouts, and teardown.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` — `DnsMsg`, `_build_rrsets`, `fire_reply_callback`, and `install` translate runtime objects and maintain module state.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` — `_expand_rdata`, `parse`, `encode`, and `rr_from_text` handle forwarded and synthetic records.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` — `relay_upstream_response` produces datagrams for the frontend’s `_upstream_report`.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` — `read_settings`, `_ca_chain`, and `server_context` consume resolver settings and certificate records.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` — `header` encodes endpoints supplied by the UDP and TCP callers.
`tests/dns_proxy/frontend_helpers.py` — shared client, module, and upstream fixtures used by frontend tests.
`tests/dns_proxy/test_integration_unbound.py` — integration coverage for the real upstream resolver.
`tests/dns_proxy/test_frontend_e2e.py` — client-visible responses across the filtering and forwarding paths.
`tests/dns_proxy/test_safesearch.py` — redirect and follow-up resolution cases.
`tests/dns_proxy/test_upstream_observer.py` — observer callback, serialization, and relay cases.
`tests/test_upstream_block.py` — existing module’s classification and logging expectations.
`tests/dns_proxy/test_unbound_clause_shape.py` — relationship between the generated Unbound configuration and the frontend.
`tests/dns_proxy/test_no_module.py` — forwarding when the filter module is absent.
`tests/dns_proxy/test_listen_errors.py` — bind failure handling across configured listeners.
`tests/dns_proxy/test_privilege_drop.py` — startup ordering and failures when changing process identity.
`tests/dns_proxy/test_connection_limits.py` — connection and task accounting at runtime limits.
`tests/dns_proxy/test_dnswire.py` — DNS record and name conversion fixtures.
`tests/dns_proxy/test_hostile.py` — malformed input and failure-path expectations.
`tests/dns_proxy/test_dot.py` — TLS listener and resolver certificate behavior.
`tests/dns_proxy/dot_helpers.py` — configuration and certificate inputs used by the TLS tests.
`tests/dns_proxy/test_proxyv2.py` — expected upstream header bytes by address family and transport.
`tests/dns_proxy/test_unbound_shim.py` — object layout, callbacks, and module load/unload expectations.
`tests/php/DnsProxyReloadRestartTest.php` — callers’ expectations for hot reload and process restart.
`.agents/context/lang-python.md` — checkout-specific Python runtime guidance.
