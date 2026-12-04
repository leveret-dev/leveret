> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — `operate`, for the authoritative event transitions, return state, and query fields.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7246-7386` — SafeSearch target matching, baked fallback, and CNAME restart inputs.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480-3948` — Reply and upstream callback inputs, response classification, and logging effects.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526-1582` — Module initialization and callback registration contract.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:890-919` — Snapshot swap and reload watcher state.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-4151` — Runtime listen inputs, generated service command, restart and shutdown, and status checks.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194-12455` — Saved Resolver settings, running predicate, ACL source, and move/restore sequencing.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` — Search `PFB_DNS_PROXY_UNBOUND_PORT` and `pfb_dns_proxy_observer_wanted` for the upstream listener and Python module configuration.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480` — Apply path that starts the service after Resolver configuration.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:414` — Source selection and chroot destination for staged Python modules.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — Upgrade-time restart or stop decisions.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1407-1417` — Toggle and saved-snapshot field definitions.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — Search `pfb_dns_proxy` for settings save and lifecycle callers.
`src/usr/local/pkg/pfblockerng.xml` — Package service and file registration.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Appliance interpreter selection and argument forwarding.
`stubs/python/unboundmodule.py` — Existing Unbound Python API shapes for comparison with the shim.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245-433` — Packet validation, module state, raw relay, CNAME chase, reply generation, and observer input.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433-668` — Listener ownership, UDP/TCP task accounting, per-connection state, and forwarder cleanup.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670-765` — Configuration defaults, startup sequencing, and shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:192-358` — RRset grouping, message construction, query state, and callback delivery.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437-463` — Module installation and import-state restoration.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` — Wire parsing, compression, RDATA representation, and text conversion.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47-80` — Observer initialization, callback registration, and datagram producer.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39-97` — XML field extraction, CA chain, and SSL context setup.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — Address-family and transport encoding for forwarded peer metadata.
`tests/dns_proxy/test_integration_unbound.py:254-655` — Live Unbound DNS/DoT, ACL, CNAME, simultaneous clients, and observer delivery cases.
`tests/dns_proxy/test_unbound_clause_shape.py` — Exact PHP-generated listener clause and live bind outcomes.
`tests/dns_proxy/test_frontend_e2e.py` — Client-facing module behavior and forwarding across transports.
`tests/dns_proxy/test_unbound_shim.py` — Expected state and message shapes exposed to the real filtering module.
`tests/dns_proxy/test_upstream_observer.py` — Report wire contract, malformed input, and callback effects.
`tests/dns_proxy/test_safesearch.py` — SafeSearch chase response and fallback fixtures.
`tests/dns_proxy/test_dnswire.py` — Hand-built wire packets, compression, and parser boundary cases.
`tests/dns_proxy/test_hostile.py` — Invalid input and resource boundary cases at the frontend.
`tests/dns_proxy/test_connection_limits.py` — Admission, reset, idle timeout, and TLS handshake cleanup.
`tests/dns_proxy/test_listen_errors.py` — Partial and total bind failure, plus DoT setup failure.
`tests/dns_proxy/test_privilege_drop.py` — Startup ordering and privilege failure paths.
`tests/dns_proxy/test_no_module.py` — Runtime behavior without the filtering module, including a real subprocess.
`tests/dns_proxy/frontend_helpers.py` — Fake peers and authoritative fixtures behind the transport tests.
`tests/smoke/test_smoke_dns_proxy.py` — Appliance checks for generated configuration and packet flow.
`AGENTS.md` — Review routing and appliance interpreter rules, with DNSBL and process-contract pointers in `docs/misc/`.
