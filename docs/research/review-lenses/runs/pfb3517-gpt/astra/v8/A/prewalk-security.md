Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-4108` — production listener selection, daemon arguments, log destination, module directory and service account.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12242-12275,12385-12500` — Resolver ACL calculation, backend bind addresses and PROXY protocol configuration.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:327-419` — client identity, filtering decisions, forwarded responses and CNAME follow-up queries.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` (`operate`) — consumer of query names, types and client identity supplied by the shim.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2688,3733,3903` — client address extraction, control command execution and upstream callback attribution.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:168-358` — translation between wire records, module query state, reply addresses and callbacks.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` — DNS label decoding, message sections and reply serialization.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` — serialization of endpoint addresses and ports trusted by the backend.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:505-669` — TCP, TLS and UDP admission, framing, upstream response matching and timeouts.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39-115` — configuration XML, certificate selection, CA chain and private-key handling.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-162,707-765` — initialization order, process credentials and ownership of startup resources.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437` (`install`) — loading the filtering module from the configured directory.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:80` — sender of reports consumed by the proxy over a Unix socket.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267-296,420-456,487-504` — report schema, callback dispatch and observer socket lifecycle.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12531-12566` — production selection and installation of the observer script.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3291-3480` — downstream formatting and storage of domain, client and upstream log fields.
`tests/php/DnsProxyAclTest.php` — examples of Resolver access policy received from pfSense.
`tests/php/DnsProxyListenTest.php` — production interface selections and corresponding listener addresses.
`tests/php/DnsProxyServiceTest.php` — expected service invocation and account.
`tests/dns_proxy/test_integration_unbound.py` — behavior across the actual Unbound interface.
`tests/dns_proxy/test_hostile.py` — existing malformed-input cases and observed outcomes.
`tests/dns_proxy/test_connection_limits.py` — admission and resource-limit assertions across transports.
`tests/dns_proxy/test_privilege_drop.py` — startup sequencing and credential-change failure cases.
`tests/dns_proxy/test_dot.py` — TLS configuration and client handshake coverage.
`tests/dns_proxy/test_upstream_observer.py` — report transport, malformed records and filesystem permissions.
`tests/dns_proxy/test_proxyv2.py` — endpoint metadata expectations.
`tests/dns_proxy/test_dnswire.py` — parser limits, encoded names and record handling.
`tests/dns_proxy/test_no_module.py` — response behavior when filtering is unavailable.
`tests/dns_proxy/test_safesearch.py` — policy decisions involving CNAME follow-up and fallback.
`tests/smoke/test_smoke_dns_proxy.py` — appliance-level coverage of the installed proxy.
