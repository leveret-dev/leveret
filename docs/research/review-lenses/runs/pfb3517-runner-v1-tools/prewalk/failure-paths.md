# Pre-walk: failure-paths

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks. — undefined
src/usr/local/pkg/pfblockerng/pfblockerng.inc — proxy move/restore, snapshot, module gating, service start/stop, liveness and reload predicates
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — DNS Redirect target and apply convergence/restart integration
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php — DNSBL toggle submission, config lock/save and UI field
src/usr/local/www/wizards/pfblockerng_wizard.inc — wizard reset abandons config sweep if Resolver restore leaves snapshot
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc — install/upgrade restarts proxy or ensures stopped state
src/usr/local/pkg/pfblockerng/pfblockerng.sh — chroot staging/teardown for observer and module dependencies
src/usr/local/pkg/pfblockerng.xml — registered proxy service and service-status pidfile
src/usr/local/pkg/pfblockerng/pfb_unbound.py — existing DNSBL module: proxy host callbacks and shared data/log channels
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc — toggle registry defaults, sync scope, saved snapshot registration
tests/smoke/test_smoke_dns_proxy.py — end-to-end failure/lifecycle coverage incl enable, restore, listeners, DNS and logging
tests/php/DnsProxyResolverMoveTest.php — move/restore refusal, snapshot, exact configuration restoration
tests/php/DnsProxyConfigLockTest.php — config read/write lock contention and abandoned restore behavior
tests/php/DnsProxyLifecycleTest.php — retry and teardown behavior when proxy survives stop or restore fails
tests/php/DnsProxyServiceTest.php — generated rc service, pid checks, bounded stop and start configuration
tests/php/DnsProxyReloadRestartTest.php — proxy restart and apply-time convergence outcome handling
tests/php/DnsProxyRuntimePredicateTest.php — process/liveness predicates used by swap, retry and UI
tests/php/DnsProxyModuleGatingTest.php — Unbound module versus observer selection on proxy and forwarding failures
tests/php/DnsProxyApplyStartTest.php — quiet apply ensures proxy starts/restarts from saved state
tests/php/DnsProxySettingsSaveTest.php — settings save error reporting under lock contention
tests/php/DnsProxyAclTest.php — IPv6 ACL derivation under saved Resolver config
tests/php/DnsProxyListenTest.php — address/interface selection and absent/unavailable listen addresses
tests/smoke/test_dns_redirect.py — redirect rules and actual client forwarding through target
tests/smoke/test_smoke_unbound_ready.py — Unbound restart/ready failure boundary and apply service readiness
docs/misc/architecture-notes.md — written lifecycle, failure, retry and known-limit behavior for proxy mode
docs/misc/external-process-waits.md — documented bounded lock, proxy stop/start deadlines and failure escalation
docs/misc/config-gateway.md — toggle default/sync locality and persisted snapshot shape
src/usr/local/share/pfSense-pkg-pfBlockerNG/info.xml — package file inventory/install plumbing for shipped proxy files
tests/test_dnsbl_chroot_teardown_contract.py — staging/teardown contract including observer file
tests/shell/pfblockerng_dnsbl_cache_spec.sh — shell-level chroot staging/teardown cases
tests/dns_proxy/test_listen_errors.py — partial bind failures and DoT fallback behavior
tests/dns_proxy/test_dot.py — certificate/config/handshake failures and TLS fallback tests
tests/dns_proxy/test_connection_limits.py — connection caps and timeouts on failed or stalled clients
tests/dns_proxy/test_hostile.py — malformed packets and upstream/handler failure containment
tests/dns_proxy/test_upstream_observer.py — observer socket and reporting failures
tests/dns_proxy/test_no_module.py — allowed-query/upstream failure behavior when module unavailable
tests/dns_proxy/test_unbound_shim.py — boot/init and module-call failure propagation
tests/dns_proxy/test_integration_unbound.py — actual Unbound protocol/PROXYv2 integration failures
tests/dns_proxy/test_privilege_drop.py — bind-before-drop and privilege-switch failures
tests/smoke/test_smoke_dns_proxy.py — generated/user-facing service route and live restoration evidence
tests/smoke/ui/test_functional.py — DNSBL page checkbox save and toggle flow
tests/smoke/ui/test_render_smoke.py — experimental toggle rendering and explanatory failure caveat
