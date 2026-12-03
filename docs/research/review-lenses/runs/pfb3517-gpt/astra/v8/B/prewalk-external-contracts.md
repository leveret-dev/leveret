> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`pyproject.toml:4-10,184-189` — appliance Python 3.11 constraint and origin of the Unbound typing stub.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — interpreter selected on the appliance.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061` — daemon arguments, service account, working paths and output handling.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12490` — Unbound listener and PROXY protocol configuration.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404-414` — observer and module installation into the Unbound chroot.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526,3835-3918,7387` — deployed consumer of module initialization, callback arguments and event state.
`stubs/python/unboundmodule.py` — project model of Unbound’s injected Python API.
`tests/smoke/test_smoke_dns_proxy.py` — deployed service checks outside the scoped test directory.
`tests/dns_proxy/test_integration_unbound.py` — real resolver interoperability and environment prerequisites.
`tests/dns_proxy/test_unbound_clause_shape.py` — expected resolver configuration.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47-98` — Unbound callback registration, response fields and Unix datagram sender.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267,421,591` — observer message decoding, callback dispatch and receiving transport.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:192-230,346-358,437-463` — packed RRsets, callback conventions and injected module namespace.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:123-366` — EDNS, DNS presentation escapes, compression, RDATA and text-to-wire conversions.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — address family, transport and endpoint encoding.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:149-245,557-670` — Unix identity changes, IPv6 endpoint handling, listener setup, datagrams and TCP stream framing.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39-97` — pfSense XML certificate references, base64 fields, certificate chain and OpenSSL context loading.
`tests/dns_proxy/dot_helpers.py` — TLS fixture tooling and credentials used by listener tests.
`tests/dns_proxy/test_privilege_drop.py` — account lookup and process credential assumptions.
`tests/dns_proxy/test_listen_errors.py` — expected socket errors and listener cleanup.
`tests/dns_proxy/hang_guard.py` — platform facilities used by test timeouts.
`tests/dns_proxy/frontend_helpers.py` — test peer behavior and socket lifecycle.
`tests/dns_proxy/test_upstream_observer.py` — Unbound callback and Unix socket fixtures.
`tests/dns_proxy/test_dnswire.py` — wire-format expectations and edge cases.
`tests/dns_proxy/test_proxyv2.py` — binary framing expectations.
