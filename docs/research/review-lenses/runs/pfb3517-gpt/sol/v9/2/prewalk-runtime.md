> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` (`operate`) — native module event and state transitions.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:327` (`Frontend.resolve`) — request parsing, module events, forwarding, and reply selection.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:192` — RRset layout, query reply state, and synthetic answer conversion.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198` — compression, record boundaries, parsing, and serialization.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2662` — name, client address, RR type, and reply metadata consumed from shim objects.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480` — native reply classification and logging consumer.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:384` — CNAME continuation and response construction.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346` — native-style callback arguments and dispatch.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — native event registration and report producer.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267` — report validation and conversion back to shim state.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:420` — report dispatch and observer socket lifecycle.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2546` — upstream block classification and EDE consumption.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:470` — listener startup, task shutdown, and stream admission.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557` — datagram admission and upstream UDP/TCP exchange.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — forwarded client and destination endpoint encoding.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:163` — endpoint normalization and listener binding.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — command-line inputs, DoT setup, and process cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39` — certificate and key resolution, chain assembly, and TLS context construction.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:428` — import state capture and restoration.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — filtering module startup and registration.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948` — filtering module teardown.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:890` — snapshot publication and reload watcher.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977` — listener selection, generated launch arguments, and service readiness.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194` — saved resolver settings, ACLs, and observer selection.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12353` — resolver migration and rollback surrounding proxy startup.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — package installation service reconciliation.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1407` — persisted mode and saved resolver configuration schema.
`stubs/python/unboundmodule.py` — native module interface used by static checks.
`tests/test_pfb_unbound.py` — existing module behavior and boundary expectations.
`tests/dns_proxy/test_frontend_e2e.py` — client-facing request and reply paths.
`tests/dns_proxy/test_integration_unbound.py` — upstream resolver interaction.
`tests/dns_proxy/test_unbound_clause_shape.py` — generated resolver configuration contract.
`tests/dns_proxy/test_unbound_shim.py` — state and callback compatibility.
`tests/dns_proxy/test_upstream_observer.py` — observer producer and consumer behavior.
`tests/dns_proxy/test_dnswire.py` — record and wire-format coverage.
`tests/dns_proxy/test_connection_limits.py` — admission, timeout, and resource lifecycle.
`tests/dns_proxy/test_listen_errors.py` — partial startup and bind failure expectations.
`tests/dns_proxy/test_dot.py` — TLS listener and certificate inputs.
`tests/dns_proxy/test_safesearch.py` — synthetic replies and CNAME progression.
`tests/smoke/test_smoke_dns_proxy.py` — package-level proxy and resolver lifecycle.
