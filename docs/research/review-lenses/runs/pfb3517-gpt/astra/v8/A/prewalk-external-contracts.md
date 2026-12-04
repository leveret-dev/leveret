> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`docs/misc/pfSense_versions.md` — appliance FreeBSD, Python and Unbound versions by pfSense release, with provenance and the matrix reference.
`pyproject.toml:1-10` — supported Python minor for development and CI, alongside the exact patch pin in `.python-version`.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-4109` — production listener selection and generated rc service, including daemon invocation, arguments, account and startup environment.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12242-12385` — resolver ACLs, observer selection and entry points for the generated Unbound configuration.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404-417` — file selection and flattening when staging Python into Unbound’s chroot.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — actual consumer of shim callbacks, qstate fields, RRsets, cache methods and textual RR input. See also `safesearch_cname_redirect` and `operate`.
`stubs/python/unboundmodule.py` — repository model of Unbound’s Python interface to compare with the shipped module, shim and native interface.
`tests/smoke/test_smoke_dns_proxy.py` — appliance setup and assertions for generated resolver configuration, process startup, client addresses and DNS over TLS.
`tests/dns_proxy/test_integration_unbound.py:43-215` — Debian Unbound package, module configuration, observer paths, container networking and fixtures for tests against a real resolver.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47-80` — Unbound’s native module entry points, callback registration and Unix datagram relay.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` — inspect `bind`, `Frontend`, `_forward_udp`, `serve` and `drop_privileges` for asyncio socket ownership, address families, framing, signals and FreeBSD credentials.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:123-366` — DNS label escaping, compression, RDATA, EDNS and record presentation formats at the wire boundary.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — PROXY protocol v2 address families, transport codes and network byte order.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39-97` — pfSense certificate references, base64 fields, issuer chain, temporary files and OpenSSL context loading.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` — inspect `_build_rrsets`, `DNSMessage`, `fire_reply_callback`, `install` and `uninstall` for emulated native objects and Python import state.
`tests/dns_proxy/test_unbound_clause_shape.py` — shape of the Unbound configuration used by the integration fixtures.
`tests/dns_proxy/test_upstream_observer.py` — callback argument fixtures and socket report producer/consumer expectations.
`tests/dns_proxy/test_unbound_shim.py` — native-object stand-ins, cache and callback API expectations.
`tests/dns_proxy/test_dnswire.py` — wire fixtures and parser/encoder round trips.
`tests/dns_proxy/test_proxyv2.py` — expected PROXY headers for UDP, TCP and IP address families.
`tests/dns_proxy/dot_helpers.py` — OpenSSL subprocess arguments, synthetic pfSense XML and TLS client setup used by the DoT tests.
`tests/dns_proxy/test_dot.py` — certificate-chain, key and listener behavior expected of the SSL implementation.
`tests/dns_proxy/frontend_helpers.py` — synthetic peer, loopback addresses, subprocesses, selectors and threading used by end-to-end tests.
`tests/dns_proxy/hang_guard.py` — signal and timeout assumptions shared by the test suite.
`tests/dns_proxy/test_privilege_drop.py` — account lookup and process credential transition fixtures.
`tests/dns_proxy/test_listen_errors.py` — errors expected from the socket layer during listener setup.
`tests/dns_proxy/test_connection_limits.py` — asyncio stream lifetime and concurrency assumptions.
`tests/dns_proxy/conftest.py` — module boot fixtures, file layout and patched runtime paths.
`tests/php/DnsProxyServiceTest.php` — expectations for the rc service that invokes the Python CLI.
`tests/php/DnsProxyResolverMoveTest.php` — expected configuration of the resolver accepting proxied queries.
