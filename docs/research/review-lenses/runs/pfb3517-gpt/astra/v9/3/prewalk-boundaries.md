> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — embedded module initialization, callback registration, and runtime globals.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835` — reply callback family, upstream response callback, and deinitialization.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — event dispatch and module state transitions.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480` — qstate, reply and RR-set fields consumed by logging and filtering.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — generated rc service, CLI arguments, runtime account, PID and daemon supervision.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12490` — loopback Unbound configuration, PROXYv2 listener and ACLs.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:9873` — script selection for the native module and observer.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404` — Python file staging and flat chroot destinations.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` — module globals, cache hooks, RR-set packing, qstate and DnsMsg shapes.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267` — observer datagram decoding and conversion into module callback objects.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — Unbound registration, event flow, and report producer.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297` — local, forwarded, and error response paths across transports.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557` — asyncio UDP handlers and upstream TCP framing.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — CLI defaults, TLS setup and startup ordering.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62` — appliance XML settings, certificate references and SSL context.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` — DNS names, RR encodings, EDNS and response sizing.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — PROXYv2 address family and transport encoding.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977` — Resolver interface selection and listener addresses.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12533` — Resolver move and selection of Python mode.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258` — redirect target in proxy mode.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — install and upgrade service handling.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1407` — configuration schema for the feature and saved Resolver state.
`src/usr/local/pkg/pfblockerng.xml:50` — pfSense service registration and status command.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873` — user-visible feature toggle.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — appliance interpreter selection.
`tests/dns_proxy/test_integration_unbound.py` — actual resolver invocation and generated test settings.
`tests/dns_proxy/test_unbound_clause_shape.py` — generated Unbound configuration and script registration expectations.
`tests/dns_proxy/test_upstream_observer.py` — observer callback and serialization fixtures.
`tests/dns_proxy/test_unbound_shim.py` — emulated API and callback object expectations.
`tests/dns_proxy/test_frontend_e2e.py` — client, frontend and upstream transport test paths.
`tests/dns_proxy/test_dot.py` — XML fixtures and TLS client interoperability.
`tests/dns_proxy/test_proxyv2.py` — wire family and transport fixtures.
`tests/dns_proxy/test_dnswire.py` — DNS wire round trips and synthesized RR types.
`tests/dns_proxy/test_privilege_drop.py` — account lookup and OS credential transition fixtures.
`tests/dns_proxy/test_connection_limits.py` — concurrency and transport boundaries.
`tests/dns_proxy/test_no_module.py` — frontend behavior without the native module.
`tests/dns_proxy/test_safesearch.py` — existing filtering module path through the proxy.
`.github/workflows/test.yml` — Python suite and CI runtime.
`pyproject.toml` — configured Python and test tooling.
`.agents/context/lang-python.md` — repository Python context and runtime guidance.
