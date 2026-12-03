Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — `operate`, the consumer of shim query state and the source of event transitions.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7246` — SafeSearch response inspection, fallback and restarted-query state.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835` — reply callback variants, upstream EDNS and client address extraction, and upstream-response callback.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480` — reply data and metadata consumed when recording DNS results.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — module initialization and callbacks expected from its host.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948` — module cleanup and subquery notification.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:919` — reload watcher, source generation and runtime state refresh.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:6186` — generation swap and publication of updated DNSBL state.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — service writer, concrete Python CLI and supervisor start/stop behavior.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977` — source and derivation of the listener address set.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12385` — upstream listener and proxy protocol configuration, saved settings and rollback.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12533` — module and observer selection while changing Resolver mode.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:9873` — Python script selection during Resolver script staging.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:13538` — module update and proxy restart acknowledgment.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480` — apply-time service reconciliation.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — installation with and without saved Resolver settings.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:414` — source-to-chroot placement of Python modules.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — host interpreter entry point.
`src/usr/local/pkg/pfblockerng.xml:50` — registered service identity and status command.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1407` — enable setting and saved snapshot schema.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:851` — UI save and snapshot coordination.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:327` — client resolution, CNAME subquery, output selection and observer inputs.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433` — observer socket, tracked task and listener lifecycle.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:515` — framed stream requests, datagram input and upstream exchange.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — CLI, TLS setup and startup ordering.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:196` — wire records translated to module RRsets and synthesized replies.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437` — import lifecycle and restored interpreter state.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:80` — producer of upstream response reports.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:62` — config.xml TLS settings, selected references and certificate loading.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198` — compressed name, RDATA and message conversion.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — forwarded client and destination address encoding.
`stubs/python/unboundmodule.py` — repository model of the Unbound Python interface.
`tests/test_pfb_unbound.py` — existing module-level contracts and test doubles.
`tests/dns_proxy/test_integration_unbound.py` — upstream integration and Unbound-side test configuration.
`tests/dns_proxy/test_unbound_clause_shape.py` — installed Resolver configuration expectations.
`tests/dns_proxy/test_frontend_e2e.py` — client-to-upstream behavior across transports.
`tests/dns_proxy/test_safesearch.py` — redirected answers and subqueries.
`tests/dns_proxy/test_upstream_observer.py` — observer sender and frontend report handling.
`tests/dns_proxy/frontend_helpers.py` — frontend and upstream test scaffolding.
`tests/smoke/test_smoke_dns_proxy.py` — installed-system startup and DNS exercise.
`AGENTS.md`, `CONTRIBUTING.md`, and `.agents/context/lang-python.md` — repository and Python runtime rules.
