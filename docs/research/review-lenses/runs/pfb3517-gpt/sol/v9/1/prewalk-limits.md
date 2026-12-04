> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297–460` — query admission, filtering calls, CNAME work, observer datagram trust and socket ownership.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:460–556` — listener registration, overlap with shutdown, TCP/DoT admission and stream lifetime.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557–667` — UDP task/socket limits, upstream reply matching, timeouts and TCP stream reuse.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104–244` — stderr, module setup and teardown, privilege changes and partial binds.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670–765` — runtime settings, setup ordering, signals and resource lifetime.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245–296` — response construction and local JSON report parsing.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977–4151` — listen addresses, generated rc command, service startup/restart and competing instances.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194–12385` — persisted resolver settings, ACLs, port ownership and transition locking.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:889` — firewall redirection and bypass boundaries for ingress.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258` — redirection during configuration application.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480` — apply-time service liveness checks.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — install-time restart and stop.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:414` — Python file staging into the Unbound chroot.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1407` — proxy configuration and persisted move state.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — UI interaction with enable/disable transitions and privileged configuration.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47–80` — observer module socket setup, cleanup and outbound report production.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39–97` — XML, certificate chain, key decoding and temporary storage.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131–337` — DNS label and compression bounds, section counts and encode/decode costs.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:340–366` — text-to-wire interpretation of module-generated records.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — IP family and port interpretation for metadata passed to Unbound.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346–463` — callback state, process-global module installation and restoration.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:196–289` — record grouping, buffer copies and message construction.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — unchanged filtering entry point and the state each query reads or mutates.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3891–4033` — observer callback consumer, metadata interpretation and module teardown.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:890–1313` — background reload, control and query watchers sharing process resources.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — module init, configuration and worker startup.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2941–3177` — SQLite contention, batching and queue bounds.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3354–3480` — data escaping and logging queue backpressure.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:5329–5398` — synchronous regex cost and eviction.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:6186–6286` — snapshot publication and reload overlap.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:6481` — decision cache lifetime and limits.
`tests/dns_proxy/test_connection_limits.py` — forced overlap, admission and capacity recovery.
`tests/dns_proxy/test_hostile.py` — malformed client input and retained service availability.
`tests/dns_proxy/test_dot.py` — TLS handshake timing, certificate handling and stream cleanup.
`tests/dns_proxy/test_upstream_observer.py` — local sender/receiver contract and report trust.
`tests/dns_proxy/test_listen_errors.py` — bind errors and partial listener lifetimes.
`tests/dns_proxy/test_privilege_drop.py` — account lookup and ordering of privilege changes.
`tests/dns_proxy/test_integration_unbound.py` — upstream identity, transport and live Unbound behavior.
`tests/dns_proxy/test_unbound_clause_shape.py` — generated Unbound listener and ACL configuration.
`tests/smoke/test_smoke_dns_proxy.py` — service lifecycle, resolver moves and package-side interactions.
