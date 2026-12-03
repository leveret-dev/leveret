> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297-432` Shared module callbacks across query forwarding, CNAME chasing, and unsolicited observer reports.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:790-980` Background snapshot reload builder and watcher, alongside queries already in progress.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` Module entry point, including shared snapshot and query-local state lifetimes.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` Module startup and background actors launched by init.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948` Module deinitialization and background actor cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433-504` Observer socket pathname ownership, task tracking, listener handoff, and shutdown ordering.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:505-617` TCP and UDP admission, active counters, transport callbacks, cancellation, and task cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:632-669` Per-client upstream TCP connection ownership, reuse, and timeout cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:710-764` Socket binding, readiness callback, signal handlers, partial startup, and shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47-80` Resolver-side socket lifetime and registration of callbacks that can run during proxy restart.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:80` Sender path and shared socket used to report replies while the listener comes and goes.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346-365` Callback dispatch over shim registries.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:428-480` Installation and cleanup of process-global state across module lifecycles.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-136` Module boot and shutdown, including process-wide working directory and logging.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027-4144` Generated service start/stop, supervisor respawn, PID checks, restart, and readiness polling.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12353` Resolver transition lock and the locked start/stop and reconfiguration paths.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12226` Process status predicate used by service readiness and reconciliation.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3099-3480` Apply-time source publication, Resolver changes, and service reconciliation.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3396-3470` Logging writers and queue shared by module events and background work.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:6186` Snapshot publication and coordination with rebuild work.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:7575` Consumer of the module-owned status file.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404-425` Publication of shipped modules into the shared Resolver directory.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780-785` Package installation as another service lifecycle caller.
`src/usr/local/pkg/pfblockerng.xml:50-52` Platform service registration and PID-based status.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62-115` Configuration snapshot, certificate context creation, and temporary-file lifetime.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` Administrative settings save and Resolver transition caller.
`tests/dns_proxy/test_connection_limits.py` Overlapping connections, slot admission, idle timeout, and stalled TLS handshake.
`tests/dns_proxy/test_upstream_observer.py` Socket startup, stale pathname replacement, observer send/receive, and shutdown boundaries.
`tests/dns_proxy/test_hostile.py` Inflight request pressure, slow clients, stale upstream TCP, and timeout behavior.
`tests/dns_proxy/test_integration_unbound.py` Concurrent UDP and TCP with real Resolver, upstream, and proxy actors.
`tests/dns_proxy/test_frontend_e2e.py` Forwarding and upstream response timeout fixtures.
`tests/dns_proxy/test_dot.py` TLS listener lifetime and subprocess SIGTERM synchronization.
`tests/dns_proxy/test_listen_errors.py` Occupied ports and startup readiness versus early failure.
`tests/dns_proxy/test_no_module.py` Lifecycle, forwarding, and admission paths without a module.
`tests/dns_proxy/test_privilege_drop.py` Subprocess startup, ownership transition, and shutdown synchronization.
`tests/dns_proxy/test_unbound_shim.py` Install/uninstall and callback registration fixtures.
`tests/dns_proxy/conftest.py` Module fixture lifetime, temporary working directories, and process-global reset.
`tests/dns_proxy/frontend_helpers.py` Concurrent client helpers and fake upstream scheduling.
`tests/dns_proxy/hang_guard.py` Test watchdog and cleanup semantics.
`.agents/policy/testing.md` Test constraints for platform-sensitive lifecycle behavior.
