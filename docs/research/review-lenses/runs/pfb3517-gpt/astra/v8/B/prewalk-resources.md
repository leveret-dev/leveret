> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:84-102` — declared per-query, per-connection and report limits.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433-590` — observer socket ownership, task registry, listener adoption, shutdown and admission for TCP and UDP.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613-667` — upstream socket acquisition, stream reuse, framing, timeouts and close paths.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — CLI defaults and accepted values, startup sequence, bind and privilege-drop ownership, exit cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:204-244` — listener creation across interface addresses and partial bind cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267-432` — report decoding, DNS parse and forwarding work per query, CNAME follow-up, and response construction.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-136` — stderr sink and filtering module initialization and shutdown.
`tests/dns_proxy/test_connection_limits.py` — saturation, release and recovery scenarios.
`tests/dns_proxy/test_dot.py` — TLS socket lifecycle, including handshake paths.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198-328` — compressed-name expansion and bounds, record loops and encoded message sizes.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39-119` — certificate chain collection, configuration parsing and temporary key/certificate ownership.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:41` — producer-side socket ownership, callback multiplicity and datagram construction.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:95` — filter callback registry and cache hooks.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:192-288` — wire-to-RR conversion, length representation, and generated reply data.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:424` — saved interpreter state, module import ownership and uninstall.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — added per-forward framing and narrow address/port fields.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — initialization and retained module state for the filtering engine.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3948` — filter-side deinit and release of background resources.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3396` — direct logging, queue handling and listener setup.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:6490` — cache capacity, insertion, eviction and clear behavior.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — filter event dispatch and per-query state writes.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977` — effective interface count, generated service arguments, PID and restart lifecycle.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12290` — observer activation and generated resolver-side configuration.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480` — apply-time service startup caller.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — install-time start/stop caller.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:414` — observer copies staged into the resolver chroot.
`src/usr/local/pkg/pfblockerng.xml:50` — service registration and PID-based status.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873` — UI-facing enablement and operational claims.
`tests/dns_proxy/test_hostile.py` — protocol input limits and behavior after malformed traffic.
`tests/dns_proxy/test_listen_errors.py` — partial startup failure and socket cleanup scenarios.
`tests/dns_proxy/test_upstream_observer.py` — producer/consumer payload shape, report limits and socket lifecycle.
`tests/dns_proxy/test_integration_unbound.py` — actual upstream socket, resolver process and forwarding setup.
`tests/dns_proxy/test_dnswire.py` — parser and serializer boundaries.
`tests/dns_proxy/test_unbound_shim.py` — module registration, state restoration and reply representation.
`tests/dns_proxy/test_frontend_e2e.py` — persistent stream, timeout and forwarding fixture behavior.
`tests/dns_proxy/frontend_helpers.py` — test listener and upstream helpers that govern resource ownership.
`tests/dns_proxy/hang_guard.py` — test deadline and exit behavior.
`tests/smoke/test_smoke_dns_proxy.py` — appliance service lifecycle checks.
`.agents/context/lang-python.md` — repository Python runtime and coding conventions.
`AGENTS.md` — repository rules that govern the review.
