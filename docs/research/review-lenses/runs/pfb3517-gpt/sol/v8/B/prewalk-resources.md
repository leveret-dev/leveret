> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:84–102` — Declared limits and quantitative comments.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433–556` — Observer socket, task ownership, listener startup and shutdown, and TCP/DoT admission and connection lifetime.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557–669` — UDP task admission, upstream socket lifetime, and upstream TCP reuse, retries, framing and deadlines.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670–end` — Supported command-line ranges and ownership across bind, privilege drop, boot and signal-driven shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:189–244` — Socket acquisition and cleanup across multiple listen addresses.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267–432` — Observer report size checks, query parsing budgets and per-query forwarding multiplicity.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977–4160` — Actual listener multiplicity, launcher arguments, supervisor restart timing, process and PID-file cleanup.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948` (`deinit`) — Module-owned workers, logs and other state during proxy shutdown.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` (`init_standard`) — Workers, queues, data and callbacks allocated under module boot.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:495–535, 3103–3176, 3396–3479` — Async, database and logging queue bounds, ownership and drain behavior.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:583, 890, 919, 987, 6186` — Snapshot reload memory checks, live generation lifetime and watcher handles.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:6451–6547, 7387` — Query decision cache storage, eviction, and the module's query dispatch.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3891–3947` — Downstream EDNS report consumption and logging.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7246–7386` — Module SafeSearch answer processing and CNAME subquery requests.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:41–end` — Sender-side socket ownership, per-report serialization, and callback send behavior.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:75–78, 131–338` — DNS name expansion, pointer hop limit, record materialization and wire field sizes.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:340–end` — Text record conversion and field widths for module-generated answers.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:72–118, 424–end` — Callback retention and module/global restoration during installation and teardown.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:192–291, 326–366` — Per-query state, RRset copies, record conversion and callback argument lifetime.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39–end` — XML credential loading, CA-chain traversal, temporary file lifetime and SSL context setup.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — Header size and port representation added to upstream traffic.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12285–12568` — Real upstream listener and module configuration, including observer enablement and resolver stop/restore paths.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:13538–13542, 21879` — Reload-driven restart and deinstallation call sites.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480` and `src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780–785` — Apply and install paths that own service restarts.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:414–423` — Observer file installation into Unbound's chroot.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Production interpreter and wrapper process behavior.
`tests/dns_proxy/test_connection_limits.py:188–412` — Admission, slot reuse, timeout and handshake coverage.
`tests/dns_proxy/test_hostile.py:89–241, 279–end` — Wire parsing budgets, UDP saturation, descriptor exhaustion, backpressure and upstream timeout/retry coverage.
`tests/dns_proxy/test_upstream_observer.py:227–end` — Report boundaries, warning rate and observer socket lifecycle tests.
`tests/dns_proxy/test_dot.py:68–211, 300–end` — TLS port range, chain traversal, temporary file cleanup and encrypted key failure tests.
`tests/dns_proxy/test_listen_errors.py:107–end` — Partial and total listener failure coverage.
`tests/dns_proxy/test_privilege_drop.py` — Startup ordering and acquisition failures around privilege drop.
`tests/dns_proxy/test_frontend_e2e.py` and `tests/dns_proxy/test_integration_unbound.py` — End-to-end forwarding and the real Unbound consumer.
`tests/dns_proxy/test_safesearch.py` — CNAME subquery count and forwarding sequences.
`tests/dns_proxy/test_dnswire.py` and `tests/dns_proxy/test_unbound_shim.py` — Wire representation boundaries and module fixture lifetimes.
`tests/dns_proxy/conftest.py`, `tests/dns_proxy/frontend_helpers.py` and `tests/dns_proxy/hang_guard.py` — Fixture shutdown, fake upstream behavior and wall-clock guards.
`tests/smoke/test_smoke_dns_proxy.py` — pfSense service and resolver integration coverage.
`.agents/context/lang-python.md`, `CONTRIBUTING.md:19` and `AGENTS.md:101` — Runtime constraints and architecture pointer for shared module state.
