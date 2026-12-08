# Pre-walk: test-honesty

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
tests/php/DnsProxyResolverTest.php — resolver move/restore branches and exact snapshot behavior; useful beyond Python-level tests.
tests/php/DnsProxyAclTest.php — generated IPv6 ACL grants derived from saved interfaces.
tests/php/DnsProxyConfigLockTest.php — concurrent settings save and resolver move lock behavior.
tests/php/DnsProxyLifecycleTest.php — stop-before-restore, deinstall and service registration lifecycle.
tests/php/DnsProxySettingsSaveTest.php — DNSBL page save preserves fresh snapshot under shared lock.
tests/php/DnsProxyRuntimePredicateTest.php — proxy-as-module-host liveness, wiring, and convergence predicates.
tests/php/DnsProxyApplyStartTest.php — apply restart/start behavior for the proxy service.
tests/php/PfbUnboundDnsblTest.php — module gating and observer selection in the generated Unbound configuration.
tests/php/PythonModuleFingerprintTest.php — interactions between proxy/module host and module fingerprint/restart behavior.
tests/php/DnsblChrootTeardownContractTest.php — staged proxy/observer artifacts and teardown.
tests/php/PfbWidgetOracleTest.php — widget status when the proxy is the runtime host.
tests/php/WwwGroupAGatewayTest.php — DNSBL settings page config gateway preserves non-page snapshot state.
tests/php/CfgGatewayTest.php — toggle and snapshot config registration/defaults and storage.
tests/php/DnsblToggleRegistryTest.php — registered DNSBL toggle integration.
tests/php/UnboundReloadTest.php — apply/reload sequencing and proxy restart paths.
tests/smoke/test_smoke_dns_proxy.py — live end-to-end resolver move, client traffic, own lookups, logging, DoT, restore.
tests/smoke/ui/test_render_smoke.py — DNS Proxy setting placement/help text.
tests/smoke/ui/test_functional.py — operator toggle flow.
tests/smoke/test_smoke_dnsbl_ip_iface.py — DNS redirect interface-address behavior and existing redirect integration.
tests/test_pfb_unbound.py — established Unbound module behavior whose proxy mode changes gating and host.
tests/test_upstream_block.py — existing upstream-block reporting/attribution behavior.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — shipped module invoked through the new shim and still responsible for DNSBL decisions.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_unbound_python, pfb_unbound_dnsbl, pfb_dns_proxy_resolver, pfb_dns_proxy_service) — module gating, config clause, resolver move and service wiring.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — apply ordering, redirects and convergence call sites.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc — install/uninstall service setup and restore.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc — registered toggle and snapshot config fields.
src/usr/local/pkg/pfblockerng/pfblockerng.sh — staging DNS proxy modules into Unbound's chroot.
src/usr/local/pkg/pfblockerng.xml — service declaration/status.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php — checkbox save path and lock coordination.
src/usr/local/www/wizards/pfblockerng_wizard.inc — wizard disables/restores proxy resolver state.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — in-diff wire parser/response-generation code to read.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — in-diff request routing, limits and service startup code to read.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — in-diff observer report transport and handler integration.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py — in-diff DoT certificate/config parsing.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — in-diff PROXYv2 header handling.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — in-diff Unbound API adaptation.
tests/dns_proxy/test_frontend_e2e.py — routing/forwarding end-to-end unit coverage.
tests/dns_proxy/test_hostile.py — malformed/hostile DNS and connection behavior.
tests/dns_proxy/test_dnswire.py — DNS wire format behavior tests.
tests/dns_proxy/test_dot.py — DoT setup, handshake and listener behavior tests.
tests/dns_proxy/test_connection_limits.py — TCP/DoT caps and timeout behaviors.
tests/dns_proxy/test_integration_unbound.py — proxy to real Unbound integration.
tests/dns_proxy/test_no_module.py — forwarding when module is unavailable/disabled.
tests/dns_proxy/test_safesearch.py — SafeSearch response rewriting behavior.
tests/dns_proxy/test_unbound_shim.py — shim API calls and reply behavior.
tests/dns_proxy/test_upstream_observer.py — EDE observer and report handling.
tests/dns_proxy/test_unbound_clause_shape.py — generated Unbound server clause against real Unbound.
tests/dns_proxy/test_listen_errors.py — skipped addresses and DoT/plain-listener failure behavior.
docs/misc/architecture-notes.md — written system architecture and lifecycle notes for the proxy integration.
