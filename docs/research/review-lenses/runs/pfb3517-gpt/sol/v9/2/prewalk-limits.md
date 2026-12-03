Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:85-97 — global timeouts and per-query/connection/report caps; trace units and who shares them.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297-425 — Frontend state and query path; module callback, inflight UDP semaphore, processing and release paths.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:434-457 — observer Unix datagram socket path, stale socket replacement, ownership/mode, report intake.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:473-555 — listener startup, accepted TCP/DoT client count, task tracking, handshake/read/write waits and shutdown.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557-666 — UDP callback task creation, per-request upstream sockets, timeouts and TCP upstream lifetime.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:671-769 — CLI/environment inputs, privilege transition, signal handlers, service lifetime and cleanup.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — all DNS wire parsing/encoding called per untrusted packet; message/name/record structural bounds.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — config.xml, certificate/key decoding and TLS context creation; input size, private material lifetime and trust boundary.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — client-derived PROXYv2 address/port serialization sent to Unbound.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:74-120, 346-470 — global callback registry, callback exceptions, temporary injected builtins/CWD and restoration across module lifecycle.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — peer process writing raw upstream answers to shared Unix socket; inspect sender destination, report size/format and receiver assumptions.
src/usr/local/pkg/pfblockerng/pfb_unbound.py: query_response registration and callback implementation — shared filtering state and proxy-triggered invocation against module-loaded data.
src/usr/local/pkg/pfblockerng/pfb_unbound.py: init/deinit and module globals — lifetime of loaded lists, callbacks, caches and any shared mutable decision state.
src/usr/local/pkg/pfblockerng/pfblockerng.inc: 3552-3575, 3966-4115 — PHP config/derived bind addresses, generated rc command, user, pidfiles, signal checks and bounded stop/restart waits.
src/usr/local/pkg/pfblockerng/pfblockerng.sh: 390-430 — staged proxy/observer files and module deployment/cleanup across updates.
src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc: 31-180 — Unbound chroot mounts and log/socket permissions; other process sharing runtime paths.
tests/dns_proxy/test_connection_limits.py — thresholds, saturation, drain, TCP/DoT admission and timeout behavior.
tests/dns_proxy/test_hostile.py — attacker-controlled packet/report inputs and resource exhaustion behavior.
tests/dns_proxy/test_frontend_e2e.py — concurrent client and end-to-end frontend/upstream interaction coverage.
tests/dns_proxy/test_dot.py — TLS handshake/config/connection lifetime coverage.
tests/dns_proxy/test_upstream_observer.py — cross-process report socket, malformed datagrams and sender/receiver lifecycle.
tests/dns_proxy/test_listen_errors.py — partial bind failure cleanup and multiple-address listener startup.
tests/dns_proxy/test_dnswire.py — parser assumptions for sizes, malformed structure, encoding, pointer loops and record counts.
tests/dns_proxy/test_privilege_drop.py — startup ordering and privileges retained after bind/module boot.
tests/dns_proxy/test_integration_unbound.py — behavior across the proxy-to-Unbound interface and shared upstream state.
tests/dns_proxy/test_unbound_shim.py — repeated install/uninstall and restoration of process-global state.
tests/dns_proxy/hang_guard.py — test-side upper bound for stalled async/concurrent operations.
tests/dns_proxy/conftest.py — shared fixtures/event-loop policy and process-wide test state.
.agents/policy/testing.md — project's test requirements and allowed test scope.
.agents/policy/coding.md — project Python/runtime constraints relevant to socket, task and resource handling.
