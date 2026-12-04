> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:327` (resolve, _chase_cname, _send) — Query state, forwarded wire, mutable reply and synthesized response across module events.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` (operate) — Consumer of the proxy's module events, response fields and cache hooks.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:192` (_build_rrsets, DnsMsg, DNSMessage.set_return_msg) — RR grouping, section counts, TTL and parallel response representations.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7246` (SafeSearch answer checks and redirect) — Record and qstate fields consumed during the subquery lifecycle.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267` (_upstream_report) — Observer payload reconstruction into reply and client/query state.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:80` (relay_upstream_response) — Original provider of report identity, flags and response data.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3891` (upstream EDNS and query-response callback) — Consumer of relayed options, source identity and response classification.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:319` (module_qstate and callback adapters) — Mirrored query, mesh identity, EDNS and reply fields.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:95` (registrar and cache hooks) — Callback registration and cache write/invalidation interface.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:428` (install, uninstall) — Process globals and module import state across lifecycle.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` (init_standard) — Module configuration, worker startup and callback registration.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948` (deinit) — Worker and persisted state cleanup during reload/restart.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:790` (snapshot build, swap and reload watcher) — Disk inputs, current snapshot and applied generation.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:6186` (rebuild_and_swap) — Snapshot replacement, generated counts and cache generation.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:6465` (_decision_for) — Decision cache identity and snapshot dependency.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1056` (control watcher and applied marker) — External control commands, live overrides and acknowledgements.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2896` (database helpers and worker) — Persistence and batching of resolver and DNSBL counters.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:420` (observer relay and listener) — Report delivery, socket path ownership and listener lifecycle.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:470` (serve_listeners, stop, _tcp_client) — Listener and task ownership, accepted connections and shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:599` (_ReplyCatcher, _forward_udp, _TcpUpstream) — Response matching, framing and upstream connection state.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198` (_read_labels, _expand_rdata, parse, encode) — Wire-to-object round trips, section data and compression offsets.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` (header) — Client and local endpoint identity encoded for Unbound.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39` (read_settings, server_context) — Config XML certificate/CA references, temporary material and TLS context.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:696` (_dot_setup, serve, main) — TLS settings and startup/shutdown publication of runtime state.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` (pfb_dns_proxy_service and restart) — Generated service arguments and process transition.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194` (pfb_dns_proxy_saved through resolver_locked) — Saved resolver configuration, observed process state, ACLs and rollback.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404` — Staging of the observer and module into the chroot.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — UI writes and application of proxy settings.
`src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc` — Other side of the Python module and Unbound configuration interface.
`tests/dns_proxy/test_safesearch.py` — Original/subquery compound responses and fallback behavior.
`tests/dns_proxy/test_unbound_shim.py` — Shim representation, response metadata, callbacks and import lifecycle.
`tests/dns_proxy/test_dnswire.py` — Wire record and label round-trip assertions.
`tests/dns_proxy/test_upstream_observer.py` — Report generation, metadata reconstruction and callback observations.
`tests/dns_proxy/test_integration_unbound.py` — Real Unbound peer and resolver response checks.
`tests/dns_proxy/test_frontend_e2e.py` — Query/reply and client identity across transports.
`tests/dns_proxy/test_dot.py` — TLS config/certificate fixtures and listener behavior.
`tests/dns_proxy/test_listen_errors.py` — Partial startup and listener ownership assertions.
`tests/dns_proxy/test_unbound_clause_shape.py` — Contract between generated Unbound configuration and Python runtime.
`tests/test_pfb_unbound.py` — Existing module behavior, including state and callbacks shared with the shim.
`tests/smoke/test_smoke_dns_proxy.py` — Appliance-side service and resolver transition checks.
