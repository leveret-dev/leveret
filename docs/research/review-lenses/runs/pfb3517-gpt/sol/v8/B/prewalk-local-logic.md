> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — `operate`, event/state consumers, status and answer mutations.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7193-7386` — SafeSearch record selection, CNAME/address predicates and fallback.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245-432` — `Frontend.resolve`, CNAME chasing, reply synthesis and observer report decisions.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480-3655` — `get_details_reply`, RRset section counts, indexing, representation and ordering.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835-3947` — Callback signatures, original query/client metadata and EDNS option consumers.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2662-2754` — Query name, type, client address, first RRset and TTL field consumers.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2546-2607` — Upstream verdict inputs and EDE byte interpretation.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526-1582` — Existing initialization path and callback registration inputs.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948-4033` — Deinitialization and module callback entry points.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1479` — Per-client bypass decision and query-state address input.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:81-395` — Wire dispatch, name/label/RR boundaries, compression and text-to-RR conversion.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:122-358` — Query name representation, RRset grouping, synthetic replies and callback arguments.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:428-480` — Import-state installation/restoration and partial initialization inputs.
`stubs/python/unboundmodule.py:177-446` — Existing Unbound callback, state, RRset and message field expectations.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — Registration lifecycle and report production, including metadata extraction.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433-665` — Observer, listener and forwarding paths, framing, capacity accounting and cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-244` — Boot, privilege transitions, host/port parsing, family mapping and bind decisions.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — CLI defaults, optional TLS, listener startup and process status.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — Endpoint family, transport and packed port inputs.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:35` — XML text, certificate and CA-chain decisions and SSL context creation.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-4061` — Listen-address selection and generated process arguments.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12290` — Resolver-side observer selection.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404-420` — Observer script staging and its chroot pathname.
`tests/php/DnsProxyServiceTest.php:329` — Exact daemon argv expectations from the PHP caller.
`tests/smoke/test_smoke_dns_proxy.py:694` — Live launcher, TLS and observer configuration expectations.
`tests/dns_proxy/test_frontend_e2e.py` — End-to-end event, answer and transport cases.
`tests/dns_proxy/frontend_helpers.py` — Query construction, fake upstream answers, connection helpers and lifecycle fixtures.
`tests/dns_proxy/frontend_constants.py` — Shared fixture domain, transport and response values.
`tests/dns_proxy/conftest.py` — Existing-module initialization inputs, bypass, forwarding and SafeSearch fixtures.
`tests/dns_proxy/test_dnswire.py` — Codec round trips and malformed wire cases.
`tests/dns_proxy/test_unbound_shim.py` — Message shape, callback and import lifecycle assertions.
`tests/dns_proxy/test_upstream_observer.py` — Report sender and consumer cases.
`tests/dns_proxy/test_safesearch.py` — Redirection, follow-up and fallback inputs.
`tests/dns_proxy/test_integration_unbound.py` — Real resolver fixture and proxy/module interface cases.
`tests/dns_proxy/test_unbound_clause_shape.py` — Resolver config fixture, especially module and access-control clauses.
`tests/dns_proxy/test_dot.py` and `tests/dns_proxy/dot_helpers.py` — Certificate/XML fixture shapes and TLS startup/exchange cases.
`tests/dns_proxy/test_proxyv2.py` — Wire layout and address/transport family fixtures.
`tests/dns_proxy/test_listen_errors.py` and `tests/dns_proxy/test_privilege_drop.py` — Startup status and failure-path inputs.
`tests/dns_proxy/test_connection_limits.py` and `tests/dns_proxy/test_hostile.py` — Repeated/concurrent input, capacity release and malformed DNS cases.
`tests/dns_proxy/test_no_module.py` and `tests/dns_proxy/hang_guard.py` — Initialization failure fixtures and timeout wrapper.
`AGENTS.md:32`, `CONTRIBUTING.md:272` and `.agents/context/lang-python.md` — Appliance runtime and Unbound stub conventions.
