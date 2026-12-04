> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:321-419` — Query module calls, per-query state carried across upstream waits, and reply callbacks.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — Actual module entry point called before and after the proxy awaits network I/O.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:6186` — Runtime snapshot writer and publication.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:919` — Reload watcher, file changes and snapshot rebuild while queries run.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:420-459` — Observer callback and Unix socket pathname lifecycle, including a second proxy sharing the directory.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47-146` — Unbound-side callback, datagram sender and shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:460-555` — Task tracking, listener start and stop, and shared TCP/TLS admission state.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557-630` — UDP admissions, reply futures, transport teardown and timeout.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:632-665` — TCP upstream connection shared across sequential requests, reads and writes.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:707-765` — Ordering of startup, signal handlers, transports and module teardown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-135` — Process-wide working directory and stderr around module startup and shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346-367` — Readers of the registered module callback table.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:428-485` — Installation and restoration of process-wide module state.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — Module startup, shared state initialization and watcher creation.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948` — Module shutdown and the background activities it stops.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1133` — Control watcher acting while queries run.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1260` — Query watcher and externally initiated lookup work.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3671-3770` — Timed bypass workers and writers of control state.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7246-7386` — SafeSearch state across the two module events and upstream CNAME chase.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2546` — Shared upstream block classification called on the observer path.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027-4151` — Generated rc service, process restart, readiness and ensure-running actor.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12226` — Process liveness predicate used by external callers.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12353-12519` — Resolver configuration lock and runtime ownership transition.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12752` — Resolver start/stop orchestration and service order.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:13341` — Reload paths for Unbound and the Python host.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:11262-11533` — Reload sentinel, acknowledgment waits and externally serialized control publication.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:11082-11261` — Feed publication lock, raw artifact collection and teardown.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480` — Apply branch that starts an absent proxy without a reload.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:781` — Package installation actor that restarts or configures the service.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:851` — Interactive configuration save and its lock.
`src/usr/local/www/pfblockerng/pfblockerng.php:135-147` — Interactive control command writer.
`src/usr/local/www/wizards/pfblockerng_wizard.inc:181` — Wizard caller of the Resolver restore path.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62-125` — Live platform config read and certificate loading during startup.
`tests/dns_proxy/test_connection_limits.py:188-381` — Overlapping clients, TLS handshakes, timeout and disconnect fixtures.
`tests/dns_proxy/test_upstream_observer.py:309-425` — Unix socket ownership, stale pathname handling and cleanup fixtures.
`tests/dns_proxy/test_integration_unbound.py:453-497` — Concurrent client behavior against a separate Unbound process.
`tests/dns_proxy/test_frontend_e2e.py:433-470` — TCP upstream reuse and UDP timeout fixtures.
`tests/dns_proxy/hang_guard.py` — Test watchdog and teardown bounds.
`.agents/policy/waits.md` — Project wait guidance.
