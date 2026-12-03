> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — Generated rc script, exact Python invocation, service account, module directory, listeners and logging.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12385` — Resolver-side configuration paired with the frontend's upstream socket and PROXYv2 header.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12242` — ACL networks and observer selection for the resolver behind the proxy.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977` — Saved pfSense interface selections translated into frontend listen addresses.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Installed interpreter selection used by the service.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:414` — Chroot staging and installed import location for the observer.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:777` — Runtime file staging versus service startup on install.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — Real module initialization, callback registration, files and background workers.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — Real module event dispatch, qstate fields and outputs consumed by the frontend.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2688` — Client address extraction from mesh state and callback arguments.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480` — Reply metadata and RR representation consumed by logging.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835` — Reply callback variants, upstream EDNS and response classification.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7312` — Module-generated SafeSearch CNAME and address fallback.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948` — Module shutdown and worker cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:196` — DNS wire records translated into Unbound-style section counts and length-prefixed RDATA.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437` — Import context and symbols supplied to the unchanged module.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:80` — Resolver-side producer paired with frontend report decoding.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267` — Consumer that reconstructs observer reports as module callback inputs.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62` — pfSense XML certificate references, CA chain and TLS context.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — Address families, protocol and endpoint order serialized for Unbound.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:242` — RDATA compression handling paired with message re-encoding and shim decoding.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258` — DNS redirection targets selected during apply and later service readiness.
`tests/dns_proxy/test_integration_unbound.py` — Real resolver comparisons for client ACLs, transport, SafeSearch, cache and upstream signals.
`tests/dns_proxy/test_unbound_clause_shape.py` — Integration fixture's resolver configuration compared with package-generated clauses.
`tests/dns_proxy/frontend_helpers.py` — Fixture boot path, endpoint assumptions and simulated peers.
`tests/dns_proxy/dot_helpers.py` — Certificate configuration and clients used in TLS tests.
`tests/dns_proxy/test_privilege_drop.py` — Socket acquisition, account transition and process-level assertions.
`tests/php/DnsProxyModuleGatingTest.php` — PHP-side module selection paired with frontend passthrough behavior.
`tests/php/DnsProxyResolverMoveTest.php` — Resolver configuration across proxy enable and disable.
`tests/smoke/test_smoke_dns_proxy.py` — Installed-package service and resolver checks on pfSense.
