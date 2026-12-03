> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — operate branches on event and mutates the query state consumed by Frontend.resolve.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7312` — SafeSearch redirect and baked fallback supply CNAME and address cases for the frontend chase.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480` — get_details_reply consumes the shim’s reply representation. Compare section counts, RR ordering and RDATA.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835` — reply, cache, local and servfail callbacks expose the distinct callback argument shapes.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3918` — inplace_cb_query_response consumes observer response data.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — init_standard establishes the callback registrations that shim boot must preserve.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061` — generated daemon invocation supplies real listener, upstream, module directory, user and DoT arguments.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12490` — generated Unbound configuration supplies the peer port for PROXY-framed connections.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404` — shipped module paths determine where the observer can load inside the chroot.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:327` — follow resolve through _chase_cname and _send for each combination of module state and forward result.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:515` — TCP client loop, UDP handler, reply catcher and upstream connection expose framing, timeout and repeated-query boundaries.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:196` — _build_rrsets translates ordered wire sections into arrays and counts seen by the module.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198` — compressed name decoding and RDATA expansion feed parse, encode and the shim.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:366` — rr_from_text takes presentation-format records from module-generated answers.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` — report producer paired with _upstream_report and relay_upstream_response.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — header takes the address pairs from proxy_endpoints and the transport flag.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62` — read_settings joins config XML entries and passes certificate material to server_context.
`tests/test_pfb_unbound.py` — existing module-level cases provide an independent comparison for shim fixtures.
`tests/dns_proxy/test_integration_unbound.py` — actual resolver interactions to compare with simulated upstream responses.
`tests/dns_proxy/test_unbound_clause_shape.py` — generated resolver configuration assumptions used in integration tests.
`tests/dns_proxy/test_unbound_shim.py` — state and record shapes exercised directly.
`tests/dns_proxy/test_dnswire.py` — packet encodings and parser boundary inputs.
`tests/dns_proxy/test_safesearch.py` — redirect and address-answer paths across module and frontend.
`tests/dns_proxy/test_upstream_observer.py` — observer producer and consumer inputs.
`tests/dns_proxy/frontend_helpers.py` — test forwarders and fixture response shapes shared by frontend cases.
`tests/dns_proxy/test_frontend_e2e.py` — observable client responses across transports.
`tests/dns_proxy/test_hostile.py` — exceptional input and recovery cases.
`tests/dns_proxy/test_dot.py` — settings, certificate and TLS listener cases.
`tests/dns_proxy/test_connection_limits.py` — accounting at admission and connection teardown.
`tests/dns_proxy/test_listen_errors.py` — partial listener setup and failure outcomes.
`tests/dns_proxy/test_no_module.py` — frontend behavior when the module is absent.
`tests/dns_proxy/test_privilege_drop.py` — startup ordering and account lookup outcomes.
`tests/dns_proxy/test_proxyv2.py` — byte-level address family and transport expectations.
`tests/smoke/test_smoke_dns_proxy.py` — package smoke checks for deployed entry points.
`.agents/context/lang-python.md` — project-specific Python conventions for runtime assumptions.
