> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12353–12518` — Resolver move and restore, configuration locking, injected Unbound listener and ACL directives.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12242` — Network-to-ACL derivation from saved interface settings.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977–4099` — Client-facing bind addresses and generated rc shell, service identity, pidfiles and output log.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:321–418` — Client query parsing, filter callbacks, upstream fallback and CNAME follow-up.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:470–589` — TCP and UDP ingress, framing, timeouts, admission and task lifecycle.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:420–458` — Local report consumption, Unix socket lifecycle and filesystem permissions.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:263–296` — Report decoding, validation and reconstruction of module state.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47–120` — Unbound callback registration and report construction and send.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:599–669` — Upstream response matching, socket lifetime and TCP framing.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131–338` — DNS names, escapes, compression, RDATA, message decoding and serialization.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:340–366` — Text record interpretation on the module-to-wire path.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — Client and local endpoint encoding for the Unbound trust boundary.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104–178,670–main` — Module boot, account and group changes, startup options, TLS and listener setup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39–server_context` — pfSense XML, certificate selection, CA chain and private-key handoff to TLS.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:168–289` — Query and record representations passed across the filter interface.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346–463` — Callback and module-loading boundary.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12522, pfb_unbound_python` — Installed Python module configuration and observer selection.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404–425` — Runtime Python staging into the Unbound chroot.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Interpreter selection and argument handoff from the generated rc script.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:777` — Installation ordering between runtime-file staging and daemon startup.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258,3480` — Firewall redirect and daemon lifecycle call sites.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:889` — Redirect rule construction for client DNS packets.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:851,910,1032,2873` — Settings submission, locking, saved-state handling and documented listener behavior.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526,5775–6129` — Filter initialization and manifest and feed data read from disk.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3354–3499,3918` — Query and response-derived text and log destinations.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:5329–5397,6785–6846,7387` — Data-dependent regex work, DNS name normalization and query policy execution.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7193–7386` — SafeSearch input, target selection and response interpretation.
`tests/php/DnsProxyAclTest.php` — Resolver network grants and ACL configuration cases.
`tests/php/DnsProxyServiceTest.php` — Generated shell and daemon identity and lifecycle cases.
`tests/php/DnsProxyResolverMoveTest.php` — Resolver configuration transitions and conflicting settings.
`tests/dns_proxy/test_integration_unbound.py` — Real Unbound backend and forwarded client identity.
`tests/dns_proxy/test_unbound_clause_shape.py` — Test-side Unbound access and listener fixture contract.
`tests/dns_proxy/test_upstream_observer.py` — Observer sender, local socket and report decoder fixtures.
`tests/dns_proxy/test_connection_limits.py` — Connection occupancy, timeouts and admission coverage.
`tests/dns_proxy/test_hostile.py` — Adversarial-input coverage and expected wire outcomes.
`tests/dns_proxy/test_dot.py` — TLS authentication material and malformed-settings cases.
`tests/dns_proxy/test_privilege_drop.py` — Account, supplementary groups and startup ordering cases.
`tests/smoke/test_smoke_dns_proxy.py` — pfSense runtime checks across client, proxy, Resolver and service boundaries.
`.agents/context/lang-python.md` — Project Python runtime and compatibility rules.
`AGENTS.md` and `CONTRIBUTING.md` — Project review and runtime constraints.
