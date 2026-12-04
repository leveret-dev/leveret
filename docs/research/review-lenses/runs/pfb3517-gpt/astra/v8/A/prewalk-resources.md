> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297–556` — shared frontend counters, task and writer sets, stream framing, TLS handshakes, observer transport, and shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557–669` — UDP task admission and reply futures, upstream transport close, TCP reuse and timeouts.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670–790` — accepted configuration ranges, listener ownership, startup failures, signal handlers, and teardown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:84–244` — quantitative defaults, module boot and shutdown, and partial socket bind cleanup.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977–4160` — production listener multiplicity, daemon arguments, pid/log ownership, stop, restart, and teardown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245–296` — observer JSON and hex decoding, numeric ranges and per-report caps.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:41–end` — peer-side socket ownership, response serialization, send behavior, and error logging.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131–338` — name and pointer bounds, section traversal, expanded RDATA, and message size representations.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:192–291` — RRset grouping, length conversions, and synthetic reply construction.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:319–end` — state lifetime, callback registry, and install rollback or uninstall ownership.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39–end` — XML loading, CA traversal, certificate bytes, temporary key files and SSL context lifecycle.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` (`init_standard`) and `:3948` (`deinit`) — module startup allocations, background workers, and release.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3396–3478` — log file writes, bounded queue, queue draining, and fallback logging.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:559–625`, `:890–1054` — snapshot reload memory budget, reload worker and kqueue lifetime.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1215–1310`, `:3671–3705` — query watcher files and thread ownership.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835–3947` — reply and upstream-response callbacks consuming shim state.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:6481` (`_LruCache`) — shared filter cache retention and eviction.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194–12480` — saved runtime configuration, ACL input, resolver relocation and serialized reconfiguration.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258`, `:3480` — apply-time resource changes and proxy start trigger.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404–430` — chroot staging and teardown inventory for observer and filtering module.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780–785` — package installation restart and stopped-service handling.
`src/usr/local/pkg/pfblockerng.xml:50–52` — managed service identity and status pid.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — appliance Python selection and invocation.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873` — toggle help and user-facing operating claims.
`tests/dns_proxy/test_connection_limits.py` — shared TCP and TLS admission, timeout and slot return checks.
`tests/dns_proxy/test_hostile.py` — UDP admission, descriptor exhaustion, backpressure, stale upstream, pointer limits and timeout checks.
`tests/dns_proxy/test_upstream_observer.py` — observer caps, socket cleanup and startup failures.
`tests/dns_proxy/test_listen_errors.py` — partial startup and all-bind failure paths.
`tests/dns_proxy/test_dot.py` — TLS config, CA cycles, and temporary-file cleanup checks.
`tests/dns_proxy/frontend_helpers.py`, `frontend_constants.py`, `conftest.py`, `hang_guard.py` — fixture ownership, limits, teardown and deadlines behind assertions.
`tests/dns_proxy/test_dnswire.py`, `test_unbound_shim.py` — framing, parsing, callback data and module-state reset checks.
`tests/dns_proxy/test_integration_unbound.py`, `test_unbound_clause_shape.py` — upstream listener and worker configuration in integration.
`tests/php/DnsProxyServiceTest.php`, `DnsProxyListenTest.php`, `DnsProxyReloadRestartTest.php` — production argument, address and restart contracts.
`tests/test_dnsbl_chroot_teardown_contract.py`, `tests/smoke/test_smoke_dns_proxy.py`, `tests/smoke/test_smoke_filter_reload_bound.py` — chroot cleanup, managed service and reload bounds.
`AGENTS.md:58`, `CONTRIBUTING.md:19`, `.agents/context/lang-python.md` — appliance invocation and supported Python constraints.
