> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` (`operate`) — event order, qstate ownership, return status, and filtering branches consumed by the frontend.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:321-431` — frontend event dispatch, CNAME subquery replay, response selection, and synthetic logging callbacks.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7246-7386` — SafeSearch CNAME subquery answer checks, fallback, and qstate transitions.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480-3947` — reply inspection, in-place callbacks, and client address walks that consume synthesized reply and mesh objects.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:122-358` — RRset grouping, length/count semantics, query and reply types, mesh fields, and SHIM callback argument shape.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` (`init_standard`) — initialization inputs, state creation, and registration expectations shared with the shim and native loader.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948-4033` — module teardown and native subquery completion hooks.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:358-477` — observer callback replay and module import, registry, and cleanup ownership.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:41-80` (`SOCKET`, lifecycle, and `relay_upstream_response`) — native Unbound callback registration and report-writing end of the UNIX datagram interface.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:84-97` and `267-295`, `420-456` — observer path, permissions, report limits, and decoding end of the interface.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2729-2745`, `3291` — reply classification and upstream-block log consumers.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131-366` — bytes, escaped names, compressed RDATA, and record text passed through the shim and frontend.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` — transport and endpoint encoding consumed by Unbound.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:163-243`, `515-666` — endpoint derivation and UDP/TCP request and connection ownership.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027-4144` — generated rc script, launcher flags, process identity, startup readiness, and shutdown assumptions.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670-812` — CLI defaults, binding order, privilege transition, foreground supervisor lifecycle, and module-off mode.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-4014` — listener address derivation from saved Resolver settings; compare frontend bind behavior and loopback defaults.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12385-12518` — Unbound interface and PROXYv2 clauses, retained loopback service, ACL creation, and Resolver restore path.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:9873-9983`, `12290`, `12533-12575` — Unbound Python module versus observer selection and normalization of generated configuration.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` — pfSense Resolver XML fields, certificate selection, and TLS context construction.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258`, `3480` — apply-time DNS redirect and service activation paths.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:395-430` — copy into the Unbound chroot and flattening of proxy module paths.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:11254-11498`, `12585-12617` — module reload, control markers, INI generation, and fingerprint used by both loader modes.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:919`, `1133`, `1260`, `3438` — watcher and logging readers and writers sharing module state and on-disk files.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:13069-13098`, `13250-13287`, `13538-13542` — runtime predicates, reload convergence, and proxy restart.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780-784` and `src/usr/local/pkg/pfblockerng.xml:50-52` — install lifecycle and service-status PID consumers.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1407-1417` — toggle and Resolver snapshot registry definitions.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:851-1034`, `2873-2876` — settings form, lock and persistence, and enablement UI.
`tests/dns_proxy/test_integration_unbound.py` and `test_unbound_clause_shape.py` in the same directory — live Unbound protocol and generated Resolver stanza checks.
`tests/dns_proxy/test_unbound_shim.py` and `test_safesearch.py` in the same directory — native module representation and CNAME subquery behavior checks.
`tests/dns_proxy/test_upstream_observer.py` — observer producer, frontend report consumer, and downstream logging expectations.
`tests/dns_proxy/test_frontend_e2e.py`, `frontend_helpers.py`, and `conftest.py` in the same directory — frontend behavioral checks, upstream doubles, and real module fixture.
`tests/dns_proxy/test_dot.py` and `dot_helpers.py` in the same directory — TLS configuration inputs, listener setup, and DNS/TCP dispatch.
`tests/dns_proxy/test_no_module.py`, `test_listen_errors.py`, and `test_privilege_drop.py` in the same directory — module-off startup, binding failure, and service user behavior.
`tests/php/DnsProxyServiceTest.php`, `tests/php/DnsProxyResolverMoveTest.php`, and `tests/php/DnsProxyModuleGatingTest.php` — launcher and Resolver contract assertions on the PHP side.
`tests/test_pfb_unbound.py` and `tests/conftest.py` — existing module behavior and separate mock representation for comparison.
`tests/smoke/test_smoke_dns_proxy.py` — appliance exercise of the package service and Resolver together.
`.agents/context/lang-python.md`, `AGENTS.md:58`, and `tests/test_appliance_python_check.py` — appliance interpreter and loader policy.
