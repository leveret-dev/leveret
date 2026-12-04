> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:707` — `serve` enumerates plain UDP, plain TCP and DoT startup, fallback and teardown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:470` — `serve_listeners`, `stop`, `_tcp_client` and `_UdpServer` cover admission, lifetime, framing and cleanup by transport.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:599` — `_ReplyCatcher`, `_forward_udp` and `_TcpUpstream` cover response matching, timeouts and cleanup by upstream transport.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:327` — `resolve`, `_chase_cname` and `_send` enumerate response paths, synthetic answers and callbacks.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:163` — `proxy_endpoints`, `parse_hostport`, `bind` and `bind_all` cover endpoint families and per-address startup failures.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267` — `_upstream_report`, `relay_upstream_response` and `serve_observer` cover observer validation, dispatch and optional listener lifetime.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — Native `operate` entry point and module-event branches for comparison with the front end.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835` — Native inplace reply callback variants, alongside the lifecycle entry points below them.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — Native `init_standard` module setup and callback registrations.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346` — `fire_reply_callback`, `fire_query_response` and the exported globals table cover emulated callback variants.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:196` — `_build_rrsets`, `DnsMsg.from_message` and `DNSMessage.set_return_msg` cover received and synthesized reply representations.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — Alternate Unbound module lifecycle, state transitions and report producer.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — PROXY header family and protocol encoding table.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:242` — RDATA expansion, wire parse/encode and textual RR conversion inventories.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62` — Resolver XML interpretation, certificate-chain and TLS setup.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977` — `pfb_dns_proxy_listen` and `pfb_dns_proxy_service` enumerate addresses, CLI arguments and service startup.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194` — Resolver snapshot, ACL and observer predicates, Resolver move and native module installation.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:13071` — Python DNSBL mode, running-state and module-wiring predicates for lifecycle comparison.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:13341` — Unbound reload dispatch and Python datapath handling by mode.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3162` — Apply-side module gating, redirect selection and service startup path.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — Upgrade-side service handling by Resolver snapshot state.
`src/usr/local/pkg/pfblockerng.xml:50` — Service registry and status command.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873` — Settings UI option, paired with save handling near line 910.
`tests/dns_proxy/test_frontend_e2e.py:65` — Response outcome and callback cases, with plain transport comparison near line 402.
`tests/dns_proxy/test_connection_limits.py:188` — TCP, DoT and UDP capacity, timeout and recovery coverage.
`tests/dns_proxy/test_listen_errors.py:106` — Plain and TLS listener startup failure expectations.
`tests/dns_proxy/test_dot.py` — TLS configuration variants and DoT query behavior.
`tests/dns_proxy/test_no_module.py` — Pass-through behavior when the filtering module is absent.
`tests/dns_proxy/test_safesearch.py:116` — Query-type and upstream outcome variants for SafeSearch.
`tests/dns_proxy/test_proxyv2.py` — Address-family and transport encoding checks.
`tests/dns_proxy/test_unbound_shim.py` — Module interface shape and callback checks.
`tests/dns_proxy/test_upstream_observer.py` — Observer event, report, callback and lifecycle cases.
`tests/dns_proxy/test_integration_unbound.py` — Native Unbound interoperability fixtures and cases.
`tests/dns_proxy/test_unbound_clause_shape.py:113` — Generated Resolver clause and with/without-clause interoperability.
`tests/test_pfb_unbound.py` — Existing native Python mode and callback test inventory.
`tests/php/DnsProxyModuleGatingTest.php` — Native module and observer wiring matrix.
`tests/php/DnsProxyListenTest.php` — Service-side listener and address-family test matrix.
`tests/smoke/test_smoke_dns_proxy.py:583` — Appliance coverage before, during and after proxy mode, including transport siblings and forwarding modes.
`docs/misc/architecture-notes.md:365` — Documented experimental mode alongside native Resolver behavior.
`AGENTS.md`, `CONTRIBUTING.md`, `.agents/context/lang-python.md`, `.agents/policy/testing.md` — Review rules, Python conventions and test expectations.
