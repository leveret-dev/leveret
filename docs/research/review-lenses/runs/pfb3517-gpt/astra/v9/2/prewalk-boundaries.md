> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — `pfb_dns_proxy_service` generates the rc launcher. Compare argv, service user, paths, daemon supervision, PID files, and logs with Python startup.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12385` — `pfb_dns_proxy_resolver_locked` writes/restores the listener, ACL, TLS, and PROXY protocol settings on the Unbound side.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:9961` — Unbound Python clause selection and removal for the native filtering module and the observer.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3557` — Shared proxy/observer constants. Compare with Python CLI and observer defaults and the test copies.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977` — `pfb_dns_proxy_listen` converts saved Resolver settings to CLI listen addresses.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194` — Saved settings, runtime predicate, ACL derivation, and observer selection.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404` — Chroot copying and pruning lists, including how the observer reaches the resolver's Python script path.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Appliance interpreter selection and shell-to-Python argument forwarding.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — Native module initialization, callback registration, and filesystem/global state consumed by shim boot.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835` — Native reply callback variants and upstream response callback. Compare argument shape, result types, and registration expectations.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — Native operate state machine and expectations for qstate, qinfo, cache APIs, and response mutation.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948` — Native deinitialization and inform-super interfaces.
`stubs/python/unboundmodule.py` — Repository declarations of Unbound globals, callbacks and types for comparison with the shim and the native module.
`src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc` — Companion module configuration and generated inputs loaded by the native Python module.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346` — Callback dispatch, globals injected into the native module, and import/install/uninstall state.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:122` — SWIG-facing data shape emulation for reply sections, RRsets, query state, and replies.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — Unbound script entry points, registration signature, and sender side of the report protocol.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267` — Report receiver, validation, and conversion to module-facing objects.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557` — asyncio datagram protocol and stream forwarding contracts, including upstream connection ownership and framing.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — CLI defaults, TLS setup, serving and process entry. Compare FreeBSD privilege/socket boundaries with setup and teardown in the rc launcher.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62` — pfSense config.xml certificate, CA, Resolver port and key fields, plus the OpenSSL/stdlib context-loading boundary.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — PROXY v2 family, transport, endpoint fields and byte encoding. Check against the specification and Unbound's accepted encodings.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198` — DNS name compression, structured RDATA, message parse/encode, and text records supplied by DNSMessage.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3171` — Apply lifecycle for native Python publication, Resolver movement, and later proxy startup.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — Package-install behavior for saved versus disabled proxy settings.
`src/usr/local/pkg/pfblockerng.xml:50` — Service registry and process status PID contract.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:851` — GUI settings writers and preservation of the Resolver snapshot.
`tests/php/DnsProxyServiceTest.php` — PHP-side assertions on generated launcher and service lifecycle.
`tests/php/DnsProxyResolverMoveTest.php` — PHP-side assertions on Resolver clause, listener restoration, and saved settings.
`tests/php/DnsProxyModuleGatingTest.php` — PHP-side assertions on native module versus observer installation and configuration.
`tests/dns_proxy/test_unbound_clause_shape.py:51` — Production clause extraction and real-Unbound listener assertions.
`tests/dns_proxy/test_integration_unbound.py:71` — Unbound fixture config, native module comparisons, proxy transports and observer behavior.
`tests/dns_proxy/test_frontend_e2e.py:392` — CLI default assertions, UDP/TCP serving, TCP upstream reuse and module lifecycle.
`tests/dns_proxy/frontend_helpers.py:100` — Fake resolver's interpretation of framing and PROXY metadata. Compare with real Unbound coverage.
`tests/dns_proxy/test_unbound_shim.py` — Expected Unbound API behavior across shim callbacks and reply objects.
`tests/dns_proxy/test_upstream_observer.py` — Callback/API fixture and observer-to-frontend report contract.
`tests/dns_proxy/test_dot.py` — Config.xml and certificate fixtures, TLS negotiation versions, key loading, and plaintext sibling behavior.
`tests/smoke/test_smoke_dns_proxy.py` — Appliance-side package and service exercise, distinct from Linux fixtures.
`pyproject.toml:10` — Python 3.11 version pin and dev/CI dependencies. Compare with the appliance launcher and shipped imports.
`.github/workflows/test.yml:98` — Linux pytest runner and supported Python derivation. The matrix reader is in `.github/actions/read-version-matrix/action.yml`.
`.agents/context/lang-python.md` — Repository Python runtime and testing guidance, alongside `AGENTS.md` and `CONTRIBUTING.md`.
