Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfb_unbound.py (init_standard, callbacks, inplace_cb_reply*) — module API and DNSBL reply behavior hosted by the proxy; compare shim objects/events with production Unbound expectations.
src/usr/local/pkg/pfblockerng/pfb_unbound.py (inplace_cb_query_response) — module's upstream-block classification, logging and counters; compare observer callback payload and proxy invocation.
src/usr/local/pkg/pfblockerng/pfb_unbound.py (module globals and init/deinit) — process-global state and filesystem/config paths that may behave differently outside Unbound's embedded runtime.
src/usr/local/pkg/pfblockerng/pfb_upstream_observer.py — other endpoint for the observer datagram, including JSON field names, address representation, socket lifecycle and callback timing.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_resolver, observer-wanted and resolver save/restore helpers) — Unbound's generated listener, PROXY protocol, observer module and port assumptions consumed by the Python process.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_listen/service/restart/ensure_running) — argv/defaults, derived interface addresses, DoT enablement, process user and lifecycle assumptions.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3154-3480 — feature gates, DNSBL update/reload ordering, proxy start/restart and redirect-rule coordination.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3193-3262 — DNS redirect rules and proxy-mode destination selection for IPv4/IPv6.
src/usr/local/pkg/pfblockerng/pfblockerng.sh:388-444 — installation/copy/ownership of shipped Python files into Unbound's chroot; verify all imported proxy modules reach their runtime paths.
src/usr/local/pkg/pfblockerng/pfblockerng.sh (pfb_unbound.py and Unbound config generation) — existing Unbound Python module setup and config generation alongside proxy mode.
src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc — mount and runtime filesystem setup shared by the module and proxy.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py (boot, shutdown, no-module path, socket setup) — changed-file entry points whose module lifecycle and output are consumed by the unchanged integrations.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py (createResponse, query_info, qstate, callback registration) — compare each shim field and callback contract with pfb_unbound.py consumers.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:header — PROXYv2 family/transport/address format paired with Unbound's proxy-protocol-port config.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:read_settings — config.xml fields and cert/chain interpretation paired with pfSense's Unbound DoT settings.
tests/dns_proxy/test_unbound_shim.py — shim-level assertions for the module API shape and callback objects.
tests/dns_proxy/test_integration_unbound.py — end-to-end interface with real Unbound behavior and generated resolver configuration.
tests/dns_proxy/test_upstream_observer.py — observer datagram contract and classification path coverage.
tests/dns_proxy/test_frontend_e2e.py — client-facing UDP/TCP/DoT answers and forwarding outcomes.
tests/dns_proxy/test_safesearch.py — filtering module behavior through the proxy path.
tests/dns_proxy/test_no_module.py — optional no-module mode and its forwarding semantics.
tests/dns_proxy/test_privilege_drop.py — service user and ownership assumptions shared with installation/chroot paths.
tests/dns_proxy/test_dot.py — DoT settings and TLS client/server compatibility.
tests/dns_proxy/test_proxyv2.py — PROXYv2 wire shape against Unbound's receiver.
tests/dns_proxy/conftest.py — shared fixture defaults, module loading and filesystem setup.
.agents/context/lang-python.md — repository Python runtime and compatibility expectations.
.agents/policy/testing.md — test and integration coverage expectations for this subsystem.
