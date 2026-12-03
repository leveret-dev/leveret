> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297-555` — shared Frontend state, query admission, per-query callbacks, task ownership, stream framing and deadlines, observer socket and shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557-668` — UDP accounting, connected upstream sockets and reply matching, reusable TCP connections, cancellation and close.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670-EOF` — operator input, timeout settings, listener pre-binding, signal handling, privilege and module startup order.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:84-244` — stated limits, process log redirection, account lookup and credential drop, endpoint normalization and bind failures.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245-294` — generated replies and observer report decoding and bounds.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131-330` — wire and textual name interpretation, compression offsets and traversal, record expansion, packet re-encoding.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:340-EOF` — module-generated text records and size conversions.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:41-EOF` — Unbound callback sender, shared Unix datagram descriptor lifetime, field extraction and error handling.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:35-EOF` — config.xml and certificate decoding, chain selection, temporary key material and TLS context creation.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:73-116,346-EOF` — shared callback registrations, dispatch, imported module state and restoration.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:145-345` — record expansion into module objects, query-local state and address shape.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12-EOF` — identity encoding across address families and transports.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-4151` — generated rc start and stop, PID files, supervisor restart, process exit budget and interface snapshot.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194-12519` — saved Resolver state, ACL source, trusted PROXY ports, config lock and restore ordering.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:11076-11475` — publication lock, generation retirement and control marker writers shared with the Python module.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12520-12751,13341-13560` — Unbound module deployment, teardown and reload writers.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3419-3480,3835-4032` — log queue, reply callbacks, observer EDNS and address interpretation, module teardown.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3656-3834,6186-6285` — bypass-control threads and snapshot rebuild/swap overlap.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:6451-6547,6846-7101,7312-EOF` — decision-cache lifetime, query evaluation and SafeSearch state transitions.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404` — shell inventory of Python artifacts.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — production interpreter invocation and environment.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc` — apply-time service start and Resolver sequencing.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:781` — installation and service restart/stop path.
`src/usr/local/pkg/pfblockerng.xml:50` — appliance service and status registration.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — operator settings save and lifecycle entry point.
`tests/dns_proxy/test_connection_limits.py:188-414` — TCP and DoT slot accounting, incomplete handshakes, timeout and resumed service.
`tests/dns_proxy/test_hostile.py:89-EOF` — parser limits, UDP overload, descriptor exhaustion, slow reader and unexpected upstream replies.
`tests/dns_proxy/test_upstream_observer.py:227-EOF` — report boundaries, logging suppression, socket permissions and stale filesystem entries.
`tests/dns_proxy/test_privilege_drop.py` — simulated privilege ordering and actual subprocess identity checks.
`tests/dns_proxy/test_listen_errors.py` — occupied and absent listener addresses, partial startup and all-bind failure.
`tests/dns_proxy/test_dot.py` — certificate and config fixtures, TLS setup and exchange.
`tests/dns_proxy/test_integration_unbound.py` — proxy and real Unbound endpoints, transport and response behavior.
`tests/dns_proxy/test_unbound_clause_shape.py` — generated Resolver clause and upstream protocol boundary.
`tests/dns_proxy/frontend_helpers.py` — lifecycle fixtures and upstream test doubles.
`tests/dns_proxy/hang_guard.py` — process-wide alarm used to bound async tests.
`tests/php/DnsProxyConfigLockTest.php` — contention and lock scope on Resolver reconfiguration.
`tests/php/DnsProxyLifecycleTest.php` — service overlap and shutdown contract at the PHP boundary.
`tests/php/DnsProxyAclTest.php` — who may reach the moved Resolver through the proxy.
`tests/smoke/test_smoke_dns_proxy.py` — appliance-side service, listener and routing assertions.
`.agents/context/lang-python.md` — appliance Python runtime, stdlib and concurrency conventions.
`.agents/policy/testing.md` — transition, branch and fixture-isolation requirements.
