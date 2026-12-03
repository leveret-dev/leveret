Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

src/usr/local/pkg/pfblockerng/pfb_unbound.py — unchanged Unbound module contract: query callbacks, reply data shape, DNSBL lookup and SafeSearch/CNAME decisions consumed by proxy.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — shim’s interface and runtime loading assumptions against pfb_unbound.py.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — changed process, frontend, callbacks, upstream forwarding, boot/shutdown and CLI boundaries; read in full.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — observer side of Unbound callback/socket protocol and raw upstream response flow.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — DNS packet codec contract used by proxy and Unbound shim; inspect supported record encodings and message shape.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — PROXY protocol v2 bytes sent toward Unbound; compare consumer configuration and address-family cases.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — DoT settings and certificate lookup against pfSense config.xml representation.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:3550-4145 — PHP service/config/Resolver integration, including observer clause, listener/upstream args, lifecycle and status.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:3660-3675 — registered configuration field and default for enabling proxy.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:3970-4115 — saved Resolver settings to listen addresses, PROXY upstream, DoT enablement, daemon invocation and stop/start handling.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:770-790 — install/upgrade service restart behavior when proxy settings are saved.
src/usr/local/pkg/pfblockerng/pfblockerng.sh:390-425 — package staging/flattening of dns_proxy files into the Unbound chroot; verify imported module paths and observer install location.
src/usr/local/pkg/pfblockerng/pfblockerng.xml:45-55 — pfSense service registry name, rc script and PID status path expected by service layer.
src/usr/local/pkg/pfblockerng/pfb_python.sh — appliance interpreter selection/version boundary used by daemon command.
src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc — Resolver clause generation context and other Unbound settings that coexist with proxy observer configuration.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:3555-3568 — shared observer name, resolver markers, PID/log paths and generated rc-file constants.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php — DNSBL page save/UI flow for the proxy setting and Resolver settings interaction.
src/usr/local/www/pfblockerng/pfblockerng_general.php — general settings UI and overlapping resolver/DNS options.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — apply path that updates Unbound and may restart or regenerate proxy service.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:4017-4065 — generated rc script command line; compare every argument/default with parse_args and startup validation.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:4109-4145 — proxy restart/ensure-running path and its callers.
tests/dns_proxy/test_frontend_e2e.py — whole-process client-to-Unbound contract across listener protocols.
tests/dns_proxy/test_integration_unbound.py — real Unbound behavior for forwarded queries and PROXY protocol.
tests/dns_proxy/test_unbound_clause_shape.py — actual Resolver custom-option clause shape and observer registration.
tests/dns_proxy/test_upstream_observer.py — observer socket framing, callback and missing-socket behavior.
tests/dns_proxy/test_no_module.py — proxy behavior when filtering module is absent; standalone forwarding parity.
tests/dns_proxy/test_safesearch.py — SafeSearch response and follow-up CNAME chase against the real upstream path.
tests/dns_proxy/test_dot.py — DoT client/server certificate and TLS behavior.
tests/dns_proxy/dot_helpers.py — test-side pfSense config and certificate fixture shape used to exercise DoT settings.
tests/dns_proxy/test_proxyv2.py — PROXY v2 hand vectors; inspect coverage against source/destination family and transport.
tests/dns_proxy/test_dnswire.py — hand-built DNS wire vectors and parser/encoder contract.
tests/dns_proxy/test_unbound_shim.py — shim compatibility tests against module behavior.
tests/dns_proxy/test_listen_errors.py — bind failures and cleanup expectations at service startup.
tests/dns_proxy/test_privilege_drop.py — privilege transition order versus service invocation as unbound.
tests/dns_proxy/test_connection_limits.py — shared TCP/DoT cap, handshake timeout and idle timeout behavior.
tests/dns_proxy/test_hostile.py — malformed/untrusted packet and framing edges.
tests/dns_proxy/conftest.py — module boot/shutdown fixture and filesystem/module directory assumptions.
tests/dns_proxy/frontend_constants.py — test mapping from source shipped files to runtime locations.
.agents/context/lang-python.md — documented Python version/runtime and appliance constraints for Python code.
.agents/policy/testing.md — test and integration expectations for changed Python production code.
docs/misc/pfSense_versions.md — supported pfSense versions that determine OS/Python/OpenSSL behavior.
docs/build-pkg-portable.md — packaging/runtime compatibility contract for shipped files.
