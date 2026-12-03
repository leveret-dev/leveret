> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670–end` — argument parsing, startup ownership transitions, DoT degradation, exit status, teardown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104–244` — stderr, module initialization and shutdown, partially dropped privileges, partial bind cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267–432` — report validation, mapping module and forwarding errors to client outcomes, one-shot CNAME chase and callbacks.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433–590` — Unix observer socket lifecycle, transport registration, task cancellation, stream/UDP resource release.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:599–669` — temporary UDP transport and reusable TCP upstream on timeout, cancellation, truncation and socket errors.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027–4151` — launcher, supervisor restart, process/log status and stop/deinstall.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194 (pfb_dns_proxy_saved through pfb_dns_proxy_resolver_locked)` — intended/observed state, readiness predicate, Resolver snapshot and recovery across failed reload.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526 (init_standard), 3948 (deinit), 7387 (operate)` — actual consumer of shim APIs, initialization and shutdown effects, module return/exception semantics.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:428–end` — partial import state rollback and teardown of global registry.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:230–365` — failed synthesis, missing message data and callback dispatch.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47–end` — registration, datagram send failures, resource cleanup and reporting on the Unbound side.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1056–1215, 3438–3488, 3835–3947` — module control records, logging lifecycle, and status interpretation by callback consumers.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:35–end` — XML lookup, certificate chain decoding and temporary key cleanup after failed TLS setup.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:147–end` — malformed labels, wire sections and RDATA, and encoder/RR conversion exceptions.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12–end` — address and port encoding exception surface before forwarding.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404–420` — staging the real module and observer into the Unbound chroot.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — interpreter selection and launcher error propagation.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480 (pfb_dns_proxy_ensure_running call)` — apply-time startup caller and surrounding status flow.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:781–783` — install/upgrade entry to service restart and registration.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:851,1032` — configuration save and lock around shared Resolver snapshot state.
`tests/dns_proxy/test_listen_errors.py:107–end` — mixed bind outcomes, all-address failure, DoT degradation and real-process exit.
`tests/dns_proxy/test_privilege_drop.py:48–185` — startup ordering, missing account, and rejected privilege transition.
`tests/dns_proxy/test_frontend_e2e.py:219–325,456` — errors from malformed input, missing upstream, and real module state/exception outcomes.
`tests/dns_proxy/test_hostile.py:130–210,387` — malformed packet paths, resource exhaustion, timeout and bounded logging assertions.
`tests/dns_proxy/test_connection_limits.py:245–end` — idle timeout, failed TLS handshake, refusals and slot recovery.
`tests/dns_proxy/test_dot.py:116–203,300` — malformed or absent TLS inputs, temporary files after failed load, encrypted-key fallback.
`tests/dns_proxy/test_upstream_observer.py:269` — malformed report followed by a valid one.
`tests/dns_proxy/test_unbound_shim.py:249,346` — unusable RR and partial install rollback assertions.
`tests/dns_proxy/test_no_module.py:93–end` — forwarding errors and resource limits without optional filtering module.
`tests/dns_proxy/test_safesearch.py:230–end` — repeated restart request and missing referral.
`tests/dns_proxy/test_integration_unbound.py:291` — upstream refusal in the real Unbound integration.
`tests/dns_proxy/test_dnswire.py` — parse and serialization error assertions.
`tests/dns_proxy/frontend_helpers.py` — shared transport doubles and teardown around failed frontend exchanges.
`tests/dns_proxy/conftest.py` — fixtures and environment assumptions behind startup and integration coverage.
`tests/php/DnsProxyResolverMoveTest.php` — Resolver configuration transitions and expected state on rollback.
`tests/php/DnsProxyRuntimePredicateTest.php` — run-state checks corresponding to launcher and exit behavior.
`tests/php/DnsProxyServiceTest.php` — supervisor configuration and service-side handling of process lifecycle.
`tests/smoke/test_smoke_dns_proxy.py` — live-pfSense startup, resolver and service recovery evidence.
`AGENTS.md:32–75,149; .agents/context/lang-python.md; .agents/policy/testing.md` — repository invariants and test evidence conventions.
