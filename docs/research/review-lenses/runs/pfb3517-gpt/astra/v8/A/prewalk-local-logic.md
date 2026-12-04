> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` (`operate`) — Consumer of the shim query state and module events. Read for return values, state writes and synthesized responses.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7246-7386` — SafeSearch response predicates, synthesized fallback and redirect state used across calls to the filter.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835-3947` — Native callback signatures, EDNS option and client extraction, and upstream-response dispatch.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2662-2862` — Consumers of shim names, addresses, qtypes, TTLs and length-prefixed RDATA.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480` (`get_details_reply`) — Consumer of section counts, RRsets and reply flags for logging and filter decisions.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2535-2607` — Upstream classification and EDE parser receiving observer data through the shim.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245-432` — Reply constructors, observer JSON decoding, resolve branches and CNAME iteration.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:122-358` — Query and reply field shapes, RRset grouping, fallback question, synthesized responses and callback arguments.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:123-399` — EDNS, name escapes and compression, type-specific RDATA expansion, wire counts and text conversion.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433-668` — Observer and transport entry points, framing, inflight counts, response matching and forwarding return values.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — Native callback registration and producer of the report read by the frontend.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-244` — Module startup, privilege inputs, endpoint normalization, address parsing and listener selection.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — CLI defaults, TLS setup, and startup and shutdown entry points.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78-114` and `:428` — Callback registration, cache interface and module install/restore state.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:35` — XML field extraction, certificate selection and chain traversal, port parsing and TLS setup.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — Wire header construction from address family, ports and TCP/UDP mode.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` and `:3948` — Filter initialization and teardown inputs and return values.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-4061` — Producers of listener and CLI argument values.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194` and `:12385` — Saved settings inputs and generated Unbound resolver configuration.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404` — Runtime module file placement, including the observer's installed location.
`tests/dns_proxy/test_dnswire.py` — Parser and encoder examples for wire names, RDATA and message boundaries.
`tests/dns_proxy/test_frontend_e2e.py` — Frontend transport and filter outputs asserted at client entry points.
`tests/dns_proxy/test_unbound_shim.py` — Expected query state, RRset and callback representations.
`tests/dns_proxy/test_integration_unbound.py` — Actual Unbound as the forwarding peer and reference behavior for the transport.
`tests/dns_proxy/test_safesearch.py` — Redirect, follow-up lookup and fallback fixtures.
`tests/dns_proxy/test_upstream_observer.py` — Observer dispatch and report fixtures spanning producer and consumer.
`tests/dns_proxy/test_hostile.py` — Unusual client input and upstream response fixtures.
`tests/dns_proxy/test_dot.py` and `tests/dns_proxy/dot_helpers.py` — XML and certificate fixtures with TLS listener assertions.
`tests/dns_proxy/test_connection_limits.py` — Admission, counter and lifetime expectations.
`tests/dns_proxy/test_listen_errors.py` — Listener input and socket failure expectations.
`tests/dns_proxy/test_no_module.py` — Pass-through behavior and forwarding conditions without a filter module.
`tests/dns_proxy/test_privilege_drop.py` — Startup account inputs and expected privilege calls.
`tests/dns_proxy/test_proxyv2.py` — Expected address, port and protocol encodings.
`tests/dns_proxy/test_unbound_clause_shape.py` and `tests/php/DnsProxyResolverMoveTest.php` — Generated resolver clauses on the forwarding side of the interface.
`tests/dns_proxy/conftest.py`, `tests/dns_proxy/frontend_helpers.py` and `tests/dns_proxy/frontend_constants.py` — Frontend construction and shared DNS fixture defaults.
`tests/test_pfb_unbound.py` and `tests/test_upstream_block.py` — Native module and upstream classification expectations to compare with shim inputs.
`tests/smoke/test_smoke_dns_proxy.py` — Appliance-level input settings and expected client outcomes.
`src/usr/local/pkg/pfblockerng.xml` — Installed file list for checking runtime module availability.
`AGENTS.md`, `CONTRIBUTING.md`, `.agents/context/lang-python.md` and `.agents/policy/testing.md` — Project Python and test conventions.
