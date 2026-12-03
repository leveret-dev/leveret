> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297` — frontend query, callback, and forwarding paths behind the module’s behavioral claims.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — original module event dispatch and outcomes used by the frontend.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — original initialization dependencies and registrations that the shim supplies.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3918` — actual consumer of upstream response callback data.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346` — response and reply callback dispatch and argument shape.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:196` — RRset conversion and section counts visible to the original module.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437` — module import and install/uninstall boundaries.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:80` — sender side of the upstream report contract.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267` — report decoder and observer input constraints.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12290` — observer mode gating and resolver integration.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12385` — generated resolver options and previous resolver state.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — live service command, user, module location and TLS arguments.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977` — service listener addresses and defaults.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — supported options, startup sequence, bind and privilege boundaries.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Python launcher used by the generated service.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` — certificate selection, CA chain and TLS context contract.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — visible mode and listener settings on the other side of the service options.
`src/usr/local/pkg/pfblockerng.xml` — package registration and lifecycle wiring.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198` — compression and wire encode/decode behavior.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:366` — supported textual record shapes.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — PROXYv2 family and transport encoding.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:163` — address normalization before encoding.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7286` — original SafeSearch fallback and CNAME redirect paths.
`tests/dns_proxy/test_frontend_e2e.py` — end-to-end frontend scenarios and their assertions.
`tests/dns_proxy/frontend_helpers.py` — fake upstream and transport harness behind frontend scenarios.
`tests/dns_proxy/test_integration_unbound.py` — native resolver prerequisites and integration evidence.
`tests/smoke/test_smoke_dns_proxy.py` — runtime verification scope and prerequisites.
`tests/dns_proxy/test_unbound_clause_shape.py` — contract checks for generated resolver config.
`tests/dns_proxy/test_upstream_observer.py` — report shapes and observed callback behavior.
`tests/dns_proxy/test_unbound_shim.py` — shim shape and observable callback contracts.
`tests/dns_proxy/test_safesearch.py` — redirect scenarios exercised with the module.
`tests/dns_proxy/test_no_module.py` — module-absent behavior and accepted inputs.
`tests/dns_proxy/test_dot.py` — TLS listener and cert fixture coverage.
`tests/dns_proxy/dot_helpers.py` — certificate fixtures and generated test settings.
`tests/dns_proxy/test_listen_errors.py` — startup failure claims and covered error modes.
`tests/dns_proxy/test_privilege_drop.py` — privilege ordering, identity and fixture limits.
`tests/dns_proxy/test_connection_limits.py` — connection and concurrency limit assertions.
`tests/dns_proxy/test_dnswire.py` — protocol case inventory and assertions.
`tests/dns_proxy/test_proxyv2.py` — header case inventory and assertions.
`tests/dns_proxy/test_hostile.py` — handling of malformed messages and connection edge cases.
`tests/dns_proxy/conftest.py` — import setup and shared fixture scope.
`.agents/policy/testing.md` — verification policy for interpreting test claims.
