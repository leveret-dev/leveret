> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — pfb_dns_proxy_service generates the service invocation. Read through pfb_dns_proxy_ensure_running for restart and readiness handling.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12385` — pfb_dns_proxy_resolver_locked owns resolver handover and the surrounding recovery decisions.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — init_standard and deinit are the real module lifecycle calls behind proxy startup and shutdown.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — operate is the other side of the query-state interface. Compare its return value and state changes to the frontend’s disposition.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835` — reply, SERVFAIL and query-response callbacks consume state created by the shim.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:707` — serve orders socket acquisition, module startup, privilege changes and cleanup. main maps exceptions to process status.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:327` — resolve, _chase_cname and _send translate parser, filter and forwarding outcomes into client replies.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433` — serve_observer, spawn, serve_listeners and stop track ownership during partial startup and cancellation.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:515` — _tcp_client and the UDP handler account for connection slots and outstanding work on early exit.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613` — _forward_udp and the adjacent TCP forwarder translate socket errors, timeouts and short reads.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — registration, datagram reporting and deinit cover the producer side of the observer socket.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:273` — set_return_msg converts a module reply into query state. Callback dispatch at 346 and install/uninstall at 437 own separate failure boundaries.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62` — read_settings and server_context handle missing configuration, certificate decoding and temporary key material.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198` — name and RDATA decoding, parse, encode and rr_from_text establish which malformed inputs propagate to callers.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — header consumes endpoint addresses and ports before forwarding.
`tests/smoke/test_smoke_dns_proxy.py` — appliance-level coverage for outcomes outside the frontend process.
`tests/dns_proxy/test_listen_errors.py` — listener failure assertions and observable startup diagnostics.
`tests/dns_proxy/test_privilege_drop.py` — startup failures around account lookup and privilege changes.
`tests/dns_proxy/test_no_module.py` — module availability and frontend startup behavior.
`tests/dns_proxy/test_connection_limits.py` — refusal and resource accounting under concurrent requests.
`tests/dns_proxy/test_dot.py` — TLS configuration, certificate loading and handshake failure cases.
`tests/dns_proxy/test_upstream_observer.py` — failed observation and report delivery at both ends.
`tests/dns_proxy/test_frontend_e2e.py` — client-visible outcomes across listener and upstream boundaries.
`tests/dns_proxy/test_hostile.py` — existing malformed-input and failure-containment assertions.
`tests/dns_proxy/test_safesearch.py` — alternate resolution path through CNAME chasing.
`tests/dns_proxy/test_integration_unbound.py` — integration coverage for the module and upstream boundary.
`tests/dns_proxy/frontend_helpers.py` — fixture startup, teardown and fake upstream behavior behind frontend assertions.
`tests/dns_proxy/hang_guard.py` — test-side handling of operations that never finish.
