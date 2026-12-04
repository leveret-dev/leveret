> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:470-590` — UDP, TCP and TLS listener dispatch, admission, client address, limits and cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:599-665` — UDP and TCP upstream forwarding, timeout, response acceptance and resource ownership.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245-432` — local, forwarded, CNAME-followup, failure and observed upstream response paths.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:163-244` — IPv4, mapped IPv4 and IPv6 endpoints, binding and rollback.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670-765` — CLI settings and listener setup for plaintext and DoT.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-4151` — listener configuration, CLI generation and service lifecycle.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194-12385` — saved settings, ACLs, observer gating and resolver placement.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835-3947` — native reply, cache, local, SERVFAIL and upstream callback members.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7193-7386` — native SafeSearch target lookup, address/CNAME detection and fallback variants.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — native event dispatch, filtering, forwarding and completion decisions.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:192-358` — native-compatible wire reply data, synthetic reply data and callback dispatch.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47-80` — backend observer module lifecycle and response relay.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2662-2863` — native names, source addresses, types, TTL and RR data consumers.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1479` — native group-policy bypass client identity consumer.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — IPv4/IPv6 and TCP/UDP wire encodings.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39-97` — certificate and key decoding, CA chain and TLS configuration.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:242-299` — parsing and encoding DNS sections and record type variants.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:340-366` — text RDATA conversion variants used in synthesized answers.
`src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc` — on-appliance Python module activation.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc` — configuration apply dispatch and generated DNS configuration refresh.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — mode and proxy setting presentation and save.
`src/usr/local/pkg/pfblockerng.xml` — package registration and configuration dispatch.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc` — package file enumeration.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc` — package install and teardown integration.
`tests/dns_proxy/test_frontend_e2e.py` — query outcomes and frontend transport coverage.
`tests/dns_proxy/test_dot.py` — TLS listener and certificate settings scenarios.
`tests/dns_proxy/test_connection_limits.py` — transport admission and cleanup coverage.
`tests/dns_proxy/test_listen_errors.py` — listener binding failure paths.
`tests/dns_proxy/test_no_module.py` — filtering-disabled forwarding behavior.
`tests/dns_proxy/test_privilege_drop.py` — startup account and binding order.
`tests/dns_proxy/test_safesearch.py` — synthesis, CNAME chase and fallback scenarios.
`tests/dns_proxy/test_integration_unbound.py` — actual backend acceptance and frontend behavior.
`tests/dns_proxy/test_unbound_clause_shape.py` — generated backend directives.
`tests/dns_proxy/test_unbound_shim.py` — callback and native-style data member coverage.
`tests/dns_proxy/test_upstream_observer.py` — relayed upstream response and callback cases.
`tests/dns_proxy/test_proxyv2.py` — address family and transport encoding tests.
`tests/dns_proxy/test_dnswire.py` — DNS section and RR type roundtrips.
`tests/test_pfb_unbound.py` — native backend behavior baseline.
`tests/smoke/test_smoke_dns_proxy.py` — appliance frontend and backend startup and traffic paths.
`tests/php/DnsProxyModuleGatingTest.php` — mode coverage across resolver and observer module selection.
