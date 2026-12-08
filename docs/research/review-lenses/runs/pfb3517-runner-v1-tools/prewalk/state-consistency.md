# Pre-walk: state-consistency

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — pfb_dns_proxy_resolver()/locked(), pfb_dns_proxy_saved(), marker lifecycle and exact Resolver snapshot/restore; central state source and transitions.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php — DNSBL page load and save (section replacement, registered toggle writes, config lock, snapshot preservation).
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc — registered toggle and per-node snapshot defaults/adapters/sync policy.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — apply ordering and DNS Redirect NAT reconciliation keyed to snapshot state.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — pfb_unbound_python()/pfb_unbound_dnsbl(), DNSBL module/observer selection and resolver reload effects.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — pfb_dns_proxy_listen()/service()/ensure_running(), derived listen set, generated rc script, process/pidfile lifecycle.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — pfb_unbound_py_mode_active(), host-running, wired/convergence and widget predicates driven by proxy state.
src/usr/local/www/wizards/pfblockerng_wizard.inc — wizard reset restores Resolver and guards config sweep when snapshot remains.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc — install staging and service startup/stop based on persisted moved state.
src/usr/local/pkg/pfblockerng/pfblockerng.xml — service registration/status source for pfb_dns_proxy.
src/usr/local/pkg/pfblockerng/pfblockerng.sh — staged shipped DNS proxy modules into /var/unbound; installation/runtime copy path.
docs/misc/architecture-notes.md — recorded lifecycle/state model, lock, resolver restore and service triggers to cross-check against code.
docs/misc/config-gateway.md — PfbConfig storage contract for proxy toggle and snapshot.
docs/misc/external-process-waits.md — bounds and lock/service wait interactions around restore/restart.
tests/smoke/test_smoke_dns_proxy.py — live toggle, snapshot, listeners and exact restore behavior.
tests/smoke/ui/test_functional.py — operator toggle path and persisted setting.
tests/smoke/ui/test_toggle_registry_default_render.py — registered setting path/default handling.
tests/smoke/ui/test_render_smoke.py — checkbox placement and help text.
tests/dns_proxy/test_frontend_e2e.py — frontend state and cross-component interactions.
tests/dns_proxy/test_unbound_clause_shape.py — generated Resolver custom-options clause/ACL derivation.
tests/dns_proxy/test_upstream_observer.py — observer socket/report path and upstream EDE state handoff.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — module/list/ini loading and runtime DNSBL state consumption.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — proxy-side compatibility adapter to Unbound module state/API.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — other end of observer callback/socket handoff.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — DNS query/response transformations and held parsing values.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — client identity serialization crossing proxy-to-Unbound interface.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — DoT certificate/settings source and TLS listener configuration.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — shared DNSBL module whose files/state are staged and read by proxy host.
