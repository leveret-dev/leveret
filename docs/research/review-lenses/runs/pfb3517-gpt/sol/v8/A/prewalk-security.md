Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — DNS packet parser; network-controlled structures, lengths, compression pointers, encodings, and resource assumptions.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:529,584,651,708,813,911,993,1050 — privilege transition, listener binds, observer JSON/socket, packet handling, CLI interpretation, and per-client resource limits.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — config.xml parsing, certificate/key extraction, temporary secret files, and TLS context construction.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — client-controlled address metadata serialized into upstream protocol.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — Unbound callback data and JSON sent over local Unix datagram socket.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — imported module loading, filesystem paths, sys.path and API boundary.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — unchanged filtering module loaded by proxy; inspect data and privilege assumptions at its boundary.
src/usr/local/pkg/pfblockerng/pfb_python.sh — launcher/interpreter, environment, arguments, and privilege context.
src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc — Unbound PROXYv2/upstream observer configuration and socket permissions counterpart.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — process launch/supervision arguments and configuration ownership.
src/usr/local/pkg/pfblockerng/pfblockerng.sh — shell-side service start/stop and environment interpretation.
tests/dns_proxy/test_hostile.py — adversarial packet cases and asserted failure behavior.
tests/dns_proxy/test_dnswire.py — parser structural assumptions and malformed-input coverage.
tests/dns_proxy/test_connection_limits.py — per-client connection/query resource bounds.
tests/dns_proxy/test_privilege_drop.py — authorization and order of privileged operations.
tests/dns_proxy/test_listen_errors.py — bind failures and fail-open/fail-closed behavior.
tests/dns_proxy/test_dot.py — config and certificate input failures, secret handling.
tests/dns_proxy/test_proxyv2.py — protocol framing/address data boundaries.
tests/dns_proxy/test_upstream_observer.py — observer sender/receiver trust boundary and report parsing.
tests/dns_proxy/test_no_module.py — forwarding path without filtering module.
tests/dns_proxy/test_frontend_e2e.py — client-to-upstream observable behavior across transports.
tests/dns_proxy/test_integration_unbound.py — integration assumptions with Unbound.
tests/dns_proxy/test_unbound_shim.py — dynamic import and shim installation lifecycle.
tests/dns_proxy/conftest.py — shared fixtures that may affect security assertions or socket setup.
