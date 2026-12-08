# Pre-walk: ui-behaviour

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php — DNSBL settings view, checkbox data load/save and section persistence; key UI data path.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — proxy lifecycle, Resolver move/restore, service listen addresses, runtime predicates, apply-facing status and notices.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — apply path builds redirect rules and ensures service is running; affects when UI actions become active.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc — registered toggle and snapshot config defaults/shape.
src/usr/local/pkg/pfblockerng.xml — Status > Services registration and displayed service status.
src/usr/local/www/wizards/pfblockerng_wizard.inc — wizard disables DNSBL and attempts Resolver restore; alternate action path.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc — install/update/deinstall handling and service restart/stop outcomes.
src/usr/local/pkg/pfblockerng/pfblockerng.sh — staging proxy module files into Unbound's runtime directory; ships code consumed by observer path.
tests/smoke/test_smoke_dns_proxy.py — operator-driven full toggle, displayed service and DNS behavior flow.
tests/smoke/ui/test_render_smoke.py — settings UI render expectations and checkbox placement.
tests/smoke/ui/test_functional.py — UI interaction flow for DNS Proxy toggle.
tests/php/DnsProxySettingsSaveTest.php — UI save persistence and snapshot preservation across concurrent config updates.
tests/php/DnsProxyResolverMoveTest.php — Resolver settings snapshot, move/restore, and refused configurations.
tests/php/DnsProxyLifecycleTest.php — stop/restore/deinstall paths and service-visible state.
tests/php/DnsProxyRuntimePredicateTest.php — status and liveness decisions reflected in the widget.
tests/php/DnsProxyApplyStartTest.php — apply starts or restarts proxy after a settings change.
tests/php/DnsProxyServiceTest.php — generated service script options and listener addresses.
tests/php/DnsProxyListenTest.php — addresses derived from saved interfaces; edge cases may determine which clients can reach the UI-configured service.
tests/php/DnsProxyAclTest.php — IPv6 grants copied into Unbound custom options when interfaces move.
tests/php/DnsProxyConfigLockTest.php — config lock and restore ordering that can affect concurrent UI saves.
tests/test_dnsbl_chroot_teardown_contract.py — staging/cleanup expectations for observer shipped with proxy.
tests/shell/pfblockerng_dnsbl_cache_spec.sh — package staging path for observer module.
tests/dns_proxy/test_frontend_e2e.py — DNS response and frontend flow outcomes.
tests/dns_proxy/test_dot.py — DoT configuration and handshake behavior exposed to users.
tests/dns_proxy/test_no_module.py — proxy behavior when DNSBL module is unavailable.
tests/dns_proxy/test_upstream_observer.py — forwarded-response reporting path.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — changed process entry point and listener configuration; review the service-facing options.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — changed DoT configuration loader from pfSense Resolver certificate settings.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — changed bridge to Unbound's DNSBL logic, affecting response decisions.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — changed observer interface for upstream block reports.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — changed protocol header forwarded to Unbound.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — changed DNS message parsing and response shaping.
src/usr/local/pkg/pfblockerng/dns_proxy/ — new generated/runtime package directory that is copied into the Unbound chroot by packaging scripts.
tests/dns_proxy/conftest.py — shared module boot and fixture setup.
tests/dns_proxy/frontend_constants.py — paths/constants used by frontend tests.
tests/dns_proxy/frontend_helpers.py — test-side client and listener helpers for UI-adjacent DNS behavior.
tests/dns_proxy/test_connection_limits.py — caps and in-flight connection behavior.
tests/dns_proxy/test_hostile.py — malformed/slow client cases and resulting responses.
tests/dns_proxy/test_listen_errors.py — binding failures and plain DNS availability.
tests/dns_proxy/test_privilege_drop.py — startup permissions and user-facing service failure cases.
tests/dns_proxy/test_safesearch.py — DNS response rewriting path exercised by users.
tests/dns_proxy/test_integration_unbound.py — end-to-end behavior through the other end of the proxy/Unbound interface.
tests/dns_proxy/test_unbound_clause_shape.py — generated Resolver clause consumed by Unbound.

