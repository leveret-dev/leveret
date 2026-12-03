> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` (`init_standard`), `:3948` (`deinit`) — module-global initialization, worker startup, stop and join.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` (`operate`), `:4214` (`Snapshot`), `:6186` (`rebuild_and_swap`) — query-time readers and snapshot publication across watcher and query work.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297-432` — query entry, callback dispatch, and state held across upstream waits and CNAME follow-up.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433-504` — observer socket pathname, listener ownership, tracked tasks and shutdown ordering.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:505-598` — TCP, TLS and UDP admission, active counters, and connection/task cancellation.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:599-665` — UDP completion callbacks and timeout/close, plus TCP upstream connection lifetime.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:707-765` — partial startup, signal registration, cleanup and boot/deinit ordering.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:95-109`, `:346-382`, `:428-490` — registration and callback dispatch, interpreter globals, and install/uninstall ownership.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47-120` — Unbound worker initialization and teardown, callback send, and proxy availability.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:495-529`, `:3470` — async work queue and logging shared with callbacks and workers.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:606-985` — generation markers, reload watcher, snapshot builds, and status-file users.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1056-1290`, `:3733` — control and query watchers and shared control handler.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2875-3170` — SQLite connection ownership and recovery, busy timeout, background queue and fallback paths.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-4155` — generated rc script, daemon supervisor and PID files, readiness waits and repeat service operations.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194-12540` — resolver move/restore locking, config snapshots, Unbound clauses and service ordering.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:13341-13545` — Unbound reload/restart path and associated proxy restart.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480` — package apply caller of the service reconciliation path.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:752-783` — installer database moves and service lifecycle calls.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:21879` — uninstall entry into proxy deinstallation.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:851-1040` — administrative config save and locking.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:8770-8910` — control-plane request and reply file exchange and caller deadline.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — launcher and interpreter selection for the profiled process lifetime.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62-132` — config.xml read and temporary TLS credential lifetime during startup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-134`, `:189-243` — process-wide initialization and listener acquisition/rollback.
`tests/dns_proxy/test_connection_limits.py:188-412` — overlap among TCP/TLS clients, stalled handshakes, slot release and overload recovery.
`tests/dns_proxy/test_hostile.py:146-230`, `:387` — UDP saturation, blocked TCP output and upstream reply deadlines.
`tests/dns_proxy/test_upstream_observer.py:303-431` — observer callback delivery and socket creation, replacement, cleanup and fallback.
`tests/dns_proxy/test_integration_unbound.py:222-246`, `:453-495`, `:613-636` — real Unbound overlap fixture, per-client attribution and fetch report cardinality.
`tests/dns_proxy/frontend_helpers.py:100-243`, `:275-365` — upstream doubles, concurrent client orchestration and fixture teardown.
`tests/dns_proxy/conftest.py` — shared module setup, temporary storage and teardown across tests.
`tests/dns_proxy/test_no_module.py:283-370` — process startup, observer readiness and SIGTERM.
`tests/dns_proxy/test_listen_errors.py` — partial listener success and startup rollback.
`tests/dns_proxy/test_privilege_drop.py` — startup ordering and subprocess lifecycle under changed identity.
`tests/dns_proxy/test_unbound_shim.py` — interpreter-wide installation, callback registration and restoration tests.
`tests/dns_proxy/hang_guard.py` — suite-level timeout guard around waits in individual tests.
`tests/test_adr10_watcher.py`, `tests/test_pfbl03_control_channel.py`, `tests/test_adr65_query_channel.py` — existing reload, control and query watcher contracts.
`tests/smoke/test_smoke_dns_proxy.py` — appliance service and resolver integration coverage.
`.github/workflows/test.yml` — Python suite execution environment and integration test selection.
`AGENTS.md`, `CONTRIBUTING.md`, `.agents/context/lang-python.md`, `.agents/policy/testing.md` — repository Python and test expectations.
