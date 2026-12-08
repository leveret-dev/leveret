# Pre-walk: resources

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_listen/service, lines 3977–4061) — computes per-interface listener multiplicity and generates the supervised command, including DoT and port choices.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py (limits lines 84–97; lifecycle and handlers) — connection/query caps, observer socket, timeout and request lifetime implementation; central resource owner.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — other end of the Unix-socket report path; useful for buffer and socket lifetime.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — embedded module lifecycle, queued work and resources held while serving forwarded queries.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — packet and name representation sizes, relevant to memory bounds per accepted request.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — TLS setup and certificate/key reads retained by DoT listener.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy stop/restart/await, lines 4083–4142) — supervisor and child lifetime, bounded termination and convergence waits.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_saved/resolver, lines 12194–12490) — persistent snapshot ownership and restoration exits; also derives custom Unbound listener state.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (proxy enable/restart and redirect paths) — caller that can start/restart proxy and compose interface redirects.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (around lines 780–784) — uninstall/service cleanup path.
src/usr/local/pkg/pfblockerng/pfblockerng.sh (shipped-file list and staging around lines 404–417) — packaging/install lifetime of observer and proxy files.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — module host and query/worker resources reused by the proxy shim.
src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc — generated/runtime Unbound configuration counterpart to proxy and observer setup.
src/usr/local/pkg/pfblockerng.xml (service registration) — registered service and pidfile/status wiring.
src/usr/local/www/wizards/pfblockerng_wizard.inc (around lines 181–182) — wizard transition that can request restore.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (config lock/save path, around lines 851, 910, 1032–1034) — concurrent setting/snapshot persistence and interface exposure.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (PfbConfig registrations around lines 1407–1417) — lifetime and representation of toggle/snapshot config values.
tests/dns_proxy/test_connection_limits.py — tests for TCP/DoT and UDP in-flight boundaries.
tests/dns_proxy/test_dot.py and tests/dns_proxy/dot_helpers.py — DoT handshake and certificate setup paths.
tests/dns_proxy/test_hostile.py and tests/dns_proxy/test_dnswire.py — packet-size/parse bounds and malformed input cases.
tests/dns_proxy/test_upstream_observer.py — Unix-socket report payload and delivery behavior.
tests/dns_proxy/test_unbound_shim.py and tests/dns_proxy/test_integration_unbound.py — module startup/shutdown and integration resource ownership.
tests/dns_proxy/test_listen_errors.py — partial listener bind failure and survival behavior.
tests/dns_proxy/test_privilege_drop.py — socket/TLS resource ownership across privilege transition.
tests/dns_proxy/test_frontend_e2e.py and tests/smoke/test_smoke_dns_proxy.py — integrated listener, process, and restore lifecycle.
tests/test_pfb_unbound.py — existing Unbound module worker/database lifecycle and shared resources.
docs/misc/external-process-waits.md — project guidance for process wait budgets relevant to service shutdown.
