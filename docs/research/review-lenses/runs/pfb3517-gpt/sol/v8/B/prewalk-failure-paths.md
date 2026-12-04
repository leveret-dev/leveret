> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:707-774` — `serve` and `main` for ownership of partial startup, signal shutdown and exit status.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027-4157` — Generated rc script, daemon restart policy, process wait and service teardown.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194-12240` — Saved settings and liveness checks consumed by service management.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12353-12545` — Resolver move, restore, restart, and fallback around process startup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:114-160` — Module boot and shutdown, stderr ownership and privilege transition.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` (`init_standard`) — Real module initialization, partial effects and reported return value.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948` (`deinit`) — Real cleanup called by the proxy.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:428-480` — Global import and working-directory changes and their restoration.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:470-503` — Partial asyncio listener registration, transport ownership and task cancellation.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:179-242` — Argument conversion, bind failure and mixed listener outcomes.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:321-418` — Module error state, parse failure, forwarding failures, bounded referral handling and reply synthesis.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` (`operate`) — Real module event, error and state-setting contract.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:599-665` — UDP socket errors, deadlines, TCP reconnect and stream disposal.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:505-590` — TCP/DoT handler cleanup and capacity bookkeeping, UDP task completion.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267-294` (`_upstream_report`) — Malformed or absent observer report data.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:420-458` — Observer report failure and Unix socket creation cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47-130` — Callback registration and sender-side encoding/socket failures.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835-3947` — Reply and upstream callback consumers, including the SERVFAIL callback.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:230-289` — Reply conversion and unsuccessful update of query state.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346-371` — Exceptions in registered reply and query-response callbacks.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198-339` — Decode failures, compression and truncation checks, and encode errors.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — Endpoint conversion and address family handling before forwarding.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39-130` — TLS settings and credential failure, certificate-chain traversal and temporary key ownership.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Interpreter selection and the exit path through the service wrapper.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404-430` — Loader-side copying of runtime files into the Resolver chroot.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480` — Apply path that invokes service recovery.
`tests/dns_proxy/test_listen_errors.py` — Partial/all bind failure and DoT fallback observations.
`tests/dns_proxy/test_privilege_drop.py` — Privilege drop ordering and failures during startup.
`tests/dns_proxy/test_hostile.py` — Resource exhaustion, stalled clients, reconnect, and invalid upstream responses.
`tests/dns_proxy/test_frontend_e2e.py:208-378` — Observable errors through the resolver, callback dispatch and module cleanup.
`tests/dns_proxy/test_connection_limits.py` — Stream slots reclaimed after disconnects, deadlines, and failed TLS handshakes.
`tests/dns_proxy/test_upstream_observer.py:269-350` — Malformed report handling, warning limits and socket lifecycle.
`tests/dns_proxy/test_dot.py:116-200` — Configuration/credential failures and cleanup of temporary key files.
`tests/dns_proxy/test_unbound_shim.py:249-375` — Failed answer construction and failed import cleanup.
`tests/dns_proxy/test_no_module.py` — Forwarding errors, saturation and executable shutdown without module initialization.
`tests/dns_proxy/test_safesearch.py:230-280` — Repeated or unusable module restart requests.
`tests/dns_proxy/test_dnswire.py:153` onward — Codec rejection coverage.
`tests/dns_proxy/test_integration_unbound.py` — Real Unbound backend setup, transport and teardown coverage.
`tests/dns_proxy/test_unbound_clause_shape.py` — Unbound configuration contract for Python observer setup.
`tests/dns_proxy/conftest.py` and `tests/dns_proxy/hang_guard.py` — Fixture failure boundaries and timeout enforcement.
`.agents/context/lang-python.md` and `.agents/policy/testing.md` — Project runtime and validation rules relevant to error paths.
