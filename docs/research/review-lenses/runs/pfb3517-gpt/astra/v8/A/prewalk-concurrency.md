> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` (`operate`) — module state touched by query hooks before and after the proxy awaits Unbound.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:790-1039` — concurrent snapshot builder, publication, kqueue notifications and reload watcher.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2221-2288` — background DB, I/O, reload, control and query actors started by module boot.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948` (`deinit`) — watcher stop and worker drain during frontend shutdown.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:495-555,3103` — worker queues, logging and SQLite I/O shared with query callbacks.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:327-420` — query-local state and module callbacks across upstream waits and CNAME chase.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433-505` — observer socket path ownership, listener registration and task/transport teardown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:505-591` — connection and UDP counters, TLS upgrade, I/O deadlines and cancellation.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:599-665` — upstream futures, late datagrams, reconnect and stream close.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:707-762` — startup, signal registration, cleanup and callbacks invoked during the listening transition.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-136` — startup and teardown of process-global stderr and working-directory state.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:95,346,358,428-485` — callback registry, import state and other process globals shared by shim users.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47-115` — Unbound-side sender, callback registration, and lifecycle of the socket used across processes.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027-4158` — generated rc start/stop, supervisor respawn, pidfile checks, process replacement and address refresh.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12295-12535` — config lock and resolver move/restore sequence with proxy process and port ownership.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:13538` — module update and proxy restart/readiness check.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:11254-11480` — producer and waiter side of reload/control generation markers and file publication.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1056-1305` — consumer side of control and query requests, acknowledgements and writable files.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:9873-9983` — Unbound script assignments during reload, including observer and full module.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480` — apply path that can start or restart the proxy.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:851-1040` — concurrent operator saves to the config section used for Resolver transitions.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780-784` — installation actor that restarts or stops the service.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404-425` — install/update actor copying module files into the Unbound working directory.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — process launch and interpreter handoff from the supervisor.
`src/usr/local/pkg/pfblockerng.xml:50-52` — pfSense service-manager entry and status check.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62-132` — snapshot of TLS settings and temporary material loaded at startup while the GUI can edit config.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:20631` (`pfb_open_sqlite`) — external access to SQLite files used by Python workers.
`tests/dns_proxy/test_connection_limits.py:188-422` — scripts for overlapping clients, slot release, and concurrent TLS handshakes.
`tests/dns_proxy/test_hostile.py:146-420` — UDP pressure, stalled TCP peer, dropped upstream connection and late reply fixtures.
`tests/dns_proxy/test_upstream_observer.py:309-425` — real datagram delivery, stop cleanup, stale and occupied socket path cases.
`tests/dns_proxy/frontend_helpers.py:321` (`running_proxy`) — shared frontend fixture readiness and teardown.
`tests/dns_proxy/hang_guard.py` — timeout mechanism used to bound scenarios that stall.
`tests/dns_proxy/test_no_module.py:283-365` — process readiness, signal-driven shutdown and observer lifecycle.
`tests/dns_proxy/test_unbound_shim.py:318-365` — install/restore coverage for names shared by callbacks and module import.
`tests/smoke/test_smoke_dns_proxy.py` — pfSense lifecycle tests across the service and resolver boundary.
`tests/php/DnsProxyConfigLockTest.php` — config writer coordination around resolver transitions.
`tests/php/DnsProxyLifecycleTest.php` — cross-process start/stop expectations.
`tests/test_adr10_snapshot_equivalence.py` and `tests/_adr10_reload_trigger.py` — existing reload watcher contracts and generation trigger fixtures.
`AGENTS.md`, `CONTRIBUTING.md`, `.agents/context/lang-python.md` and `.agents/policy/testing.md` — Python runtime and test policy.
