> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297–406` — frontend state, request lifetime and chained upstream work.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433–555` — observer socket, task ownership, admission, stream cleanup and shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557–665` — UDP task admission and both upstream transport lifetimes.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670–765` — runtime defaults and startup-to-shutdown ordering.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104–238` — module boot and shutdown, privilege drop and partial bind cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:263–296` — observer report decoding and validation.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131–338` — name, compression, record and message bounds.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47–80` — Unbound-side registration, teardown and report producer.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:35–120` — certificate references, decoded material and temporary credential files.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — client and local endpoint conversion to the upstream framing format.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346–368` — shared callback dispatch and response state translation.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:428–463` — process-wide module and import state.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977–4142` — interface selection, generated rc command, process supervision and service readiness.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12242–12329` — ACL derivation, saved state and configuration locking.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:9873` — shared module versus observer installation decision.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:889` — redirect-rule consumer of the proxy selection.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — module entry point consuming the shim and frontend state.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:6186` — snapshot rebuild and swap shared with query processing.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:6481` — decision cache ownership and eviction.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2896–3176` — shared database paths, worker, queue and flush behavior.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3354–3479` — query log handling, queue and output sinks.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3656–3834` — control operations and dynamically started workers.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835–3947` — reply and upstream response callback consumers.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948` — worker and module deinitialization.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7312` — SafeSearch state consumed by the frontend chase path.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc` — apply-time service reconfiguration caller.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc` — install and removal lifecycle callers.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh` — shell-side lifecycle interactions.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — operator settings and save path sharing configuration state.
`tests/dns_proxy/test_connection_limits.py` — admission, close and timeout coverage.
`tests/dns_proxy/test_hostile.py` — defensive coverage at input and transport boundaries.
`tests/dns_proxy/test_upstream_observer.py` — report sender and receiver coverage.
`tests/dns_proxy/test_privilege_drop.py` — account lookup and drop ordering checks.
`tests/dns_proxy/test_listen_errors.py` — startup failure and socket cleanup checks.
`tests/dns_proxy/test_dot.py` — TLS setup and session lifecycle checks.
`tests/dns_proxy/test_integration_unbound.py` — real resolver peer and forwarding fixtures.
`tests/dns_proxy/test_unbound_clause_shape.py` — generated resolver-side option shape.
`tests/dns_proxy/frontend_helpers.py` and `tests/dns_proxy/hang_guard.py` — fixture lifecycle and wait enforcement.
`tests/smoke/test_smoke_dns_proxy.py` — platform service integration checks.
`AGENTS.md`, `CONTRIBUTING.md` and `.agents/` — project rules and test scope.
