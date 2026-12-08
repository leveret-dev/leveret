# Pre-walk: security

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — Resolver move/restore snapshot, service command construction, ACL clause, process checks and proxy lifecycle (pfb_dns_proxy_resolver, pfb_dns_proxy_service).
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — Apply wiring that selects DNSBL module/observer and manages DNS redirect destinations/rules.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php — DNSBL setting read/write, request filtering and save path for proxy toggle and snapshot.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — Existing DNSBL module and file/control channels that the proxy hosts.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — Proxy entry point, DNS request handling, upstream forwarding, observer socket and limits.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — DNS packet parser/encoder handling client-controlled wire data.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — DoT certificate/config parsing and TLS setup.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — Unbound-side callback and raw response transfer over Unix datagram.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — Compatibility surface for the module callbacks and message structures.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — PROXYv2 address header passed to Unbound.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc — Install/uninstall lifecycle, including stopping/restoring proxy state and rc script.
src/usr/local/pkg/pfblockerng/pfblockerng.sh — Shipped-file staging into Unbound's chroot, including observer code.
src/usr/local/pkg/pfblockerng.xml — Registered DNS proxy service and status pidfile.
src/usr/local/www/wizards/pfblockerng_wizard.inc — Wizard path restoring Resolver configuration.
tests/smoke/test_smoke_dns_proxy.py — Live end-to-end entry, privilege, listener, redirect and Resolver state coverage.
tests/dns_proxy/test_hostile.py — Hostile DNS packet parsing and bounded-work scenarios.
tests/dns_proxy/test_connection_limits.py — TCP/DoT connection caps, overload and handshake timeout scenarios.
tests/dns_proxy/test_privilege_drop.py — Bind/TLS/privilege-drop/module-boot ordering scenarios.
tests/dns_proxy/test_upstream_observer.py — Observer-to-proxy data path, malformed reports and socket permissions/cleanup.
tests/dns_proxy/test_unbound_clause_shape.py — Unbound config clause and resulting loopback listener surface.
tests/dns_proxy/test_dot.py — DoT handshake, certificate and peer behavior cases.
tests/dns_proxy/test_proxyv2.py — PROXYv2 framing and address encoding cases.
tests/dns_proxy/test_dnswire.py — DNS parser assumptions and malformed packet cases.
tests/dns_proxy/test_integration_unbound.py — Integration boundary between proxy and Unbound.
tests/dns_proxy/test_frontend_e2e.py — Proxy frontend and Unbound forwarding behavior.
tests/dns_proxy/test_safesearch.py — DNS answer rewriting behavior.
tests/dns_proxy/test_no_module.py — Proxy operation without the Python module.
tests/dns_proxy/test_listen_errors.py — Listener bind failures and fallback behavior.
tests/dns_proxy/test_unbound_shim.py — Shim callback and response semantics.
tests/dns_proxy/dot_helpers.py — DoT fixture and certificate helper construction.
tests/dns_proxy/frontend_helpers.py — Fake upstreams and network protocol helpers used across frontend tests.
tests/dns_proxy/frontend_constants.py — Test module/runtime fixtures and shipped module paths.
tests/dns_proxy/conftest.py — Shared fixtures for the new proxy suite.
