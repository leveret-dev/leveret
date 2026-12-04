> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — `operate` consumes the event sequence, client address, query fields and reply RRsets supplied by the frontend.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7246–7386` — SafeSearch inspects CNAME and address records and requests a follow-up lookup or a baked answer.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480–3655` — `get_details_reply` converts reply data into log fields and resolver statistics.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835–3947` — reply, cache, local, SERVFAIL and upstream callbacks consume different inputs.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2662–2862` — accessors read query type and spelling, client address, original answer type, TTL and record data.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1446–1488` — group-policy bypass matches the requesting client against configured networks.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — `init_standard` loads configuration, registers callbacks and starts workers. Compare with `deinit` at line 3948.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:919–1312` — reload, control and query watchers share on-disk requests and acknowledgments with package management code.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:321–432` — event dispatch, CNAME follow-up, reply callbacks and observer reports meet here.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:154–291` — query, reply and synthesized DNS message representations bridge wire records and module expectations.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:292–358` — client identity, module state, EDNS and callback arguments exposed to consumers.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437` — installation and teardown of process-global imports and callback registrations.
`stubs/python/unboundmodule.py` — independent declaration of the native Python module interface.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:80` — report producer paired with `_upstream_report` and the observer socket in the frontend.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12242–12385` — ACL generation, observer selection and resolver movement determine the backend configuration.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977–4109` — listen addresses, service command, user, module directory, ports and TLS options supplied to the executable.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:414` — stages observer and module files in the resolver chroot.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258` — redirect handling branches on resolver placement. Line 3480 ensures the service is running.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1407–1417` — schema for enabling the proxy and saving resolver settings.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62` — reads pfSense XML, certificates and CA references for TLS setup.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — encodes transport and endpoint pairs from frontend listeners for Unbound.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:242–299` — wire parsing and embedded-name expansion feed the shim and frontend.
`tests/dns_proxy/test_integration_unbound.py:254–655` — real resolver observations for client attribution, ACLs, filtering, SafeSearch, passthrough, simultaneous clients and upstream reports.
`tests/dns_proxy/test_unbound_clause_shape.py:113` — ties generated PHP configuration to the sockets Unbound opens.
`tests/dns_proxy/frontend_helpers.py:45` — fixture binding, backend replies, PROXY header decoding and frontend startup used by end-to-end tests.
`tests/dns_proxy/test_unbound_shim.py` — direct assertions about the interface presented to the filtering module.
`tests/dns_proxy/test_upstream_observer.py` — assertions across the producer, relay and log consumer.
`tests/test_upstream_block.py` — native filtering module’s upstream classification and logging expectations.
`tests/test_pfb_unbound.py` — existing module behavior and its independent fixtures.
`tests/smoke/test_smoke_dns_proxy.py` — package-level service and resolver interactions exercised on pfSense.
`tests/php/DnsProxyModuleGatingTest.php` — package expectations for deciding which Python module runs where.
`tests/php/DnsProxyServiceTest.php` — service writer expectations for the Python command line.
`.agents/context/lang-python.md` — project rules for the Python implementation and tests.
