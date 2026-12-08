# Pre-walk: sibling-parity

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_resolver, pfb_unbound_python, pfb_unbound_dnsbl, runtime predicates) — shared Resolver lifecycle, both module-selection paths, observer selection, and liveness consumers to compare.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (DNSBL apply and redirect paths) — apply/restart/quiet-apply family and IPv4/IPv6 redirect behavior that consumes proxy state.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (settings save and checkbox rendering) — UI/config enumeration for the toggle and its serialized save path.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (PfbConfig registry entries) — registered defaults and sync policy for toggle and snapshot fields.
src/usr/local/pkg/pfblockerng/pfblockerng.xml (service registration) — package service list alongside existing service variants.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (uninstall hook) — install/remove lifecycle integration for proxy service.
src/usr/local/www/wizards/pfblockerng_wizard.inc (wizard disable path) — alternate DNSBL shutdown/Resolver restore caller.
src/usr/local/pkg/pfblockerng/pfblockerng.sh (chroot staging) — shipped module/script inventory and install staging for proxy observer files.
src/usr/local/pkg/pfblockerng/pfb_dns_proxy.sh (generated service script template via pfblockerng.inc) — supervisor/child process lifecycle and service commands.
src/usr/local/pkg/pfblockerng/pfb_unbound.py (shipped Unbound DNSBL module) — sibling module behavior and API callbacks hosted by proxy.
tests/smoke/test_smoke_dns_proxy.py — live end-to-end coverage of enable/restore, traffic paths, observer, and redirect.
tests/dns_proxy/test_frontend_e2e.py — proxy frontend integration and protocol-family coverage.
tests/dns_proxy/test_unbound_shim.py — Unbound API compatibility layer tests.
tests/dns_proxy/test_upstream_observer.py — observer callback/report sibling path and coverage.
tests/dns_proxy/test_dot.py — DoT listener/certificate behavior alongside plain DNS listeners.
tests/dns_proxy/test_connection_limits.py — shared TCP/DoT connection caps and UDP in-flight limits.
tests/dns_proxy/test_listen_errors.py — per-address bind failure behavior.
tests/dns_proxy/test_hostile.py — malformed and hostile request behavior across transports.
tests/dns_proxy/test_safesearch.py — proxy DNSBL response handling test family.
tests/dns_proxy/test_integration_unbound.py — Unbound forwarding/proxy protocol integration.
tests/dns_proxy/test_no_module.py — module-off forwarding behavior alongside module mode.
tests/dns_proxy/test_dnswire.py — DNS codec record/type handling tests.
tests/dns_proxy/test_proxyv2.py — PROXYv2 address-family handling tests.
tests/dns_proxy/dot_helpers.py — shared DoT fixtures/certificate setup.
tests/dns_proxy/frontend_helpers.py — shared frontend setup and query helpers.
tests/dns_proxy/frontend_constants.py — shared network and protocol constants.
tests/dns_proxy/conftest.py — fixture enumeration and pytest setup.
tests/dns_proxy/test_privilege_drop.py — privilege-drop startup path coverage.
tests/dns_proxy/test_unbound_clause_shape.py — generated Unbound clause shape assertions.

