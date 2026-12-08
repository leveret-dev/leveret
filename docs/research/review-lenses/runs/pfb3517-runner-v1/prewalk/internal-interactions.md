# Pre-walk: internal-interactions

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (DNS proxy module gating, Resolver move/restore, service lifecycle, and runtime predicates): central PHP consumers and the other side of the Python frontend.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (DNS redirect target and apply convergence): apply-time consumer of proxy state.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (toggle save, snapshot preservation, config lock, and checkbox): UI and config-write consumer.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (PfbConfig registration/default/sync for the toggle and snapshot): config schema and defaults.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (install/reinstall service setup): service lifecycle consumer.
src/usr/local/www/wizards/pfblockerng_wizard.inc (wizard reset): Resolver restore path.
src/usr/local/pkg/pfblockerng.xml (registered pfb_dns_proxy service): service manager schema.
src/usr/local/pkg/pfblockerng/pfb_unbound.py (DNSBL module API, query_response behavior, reload/control/file channels): proxy's imported module and former Unbound-hosted implementation.
src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc (Unbound configuration generation and ACL interactions): related Resolver config path.
src/usr/local/pkg/pfblockerng/pfblockerng.sh (deployment/chroot packaging of dns_proxy scripts): shipped file-copy consumer.
tests/php/DnsProxyResolverMoveTest.php, tests/php/DnsProxyAclTest.php, tests/php/DnsProxyLifecycleTest.php (Resolver snapshot, clause, ACL derivation, and restoration expectations).
tests/php/DnsProxyServiceTest.php, tests/php/DnsProxyApplyStartTest.php, tests/php/DnsProxyReloadRestartTest.php (service command generation, apply start, and restart consumers).
tests/php/DnsProxyRuntimePredicateTest.php, tests/php/DnsProxyModuleGatingTest.php (runtime ownership and module-gating consumers).
tests/php/DnsProxySettingsSaveTest.php, tests/php/DnsProxyConfigLockTest.php (concurrent settings/snapshot writes).
tests/php/DnsProxyListenTest.php, tests/php/CfgGatewayTest.php (listen derivation and registered config defaults).
tests/php/DnsRedirectRuleBuilderTest.php (redirect target behavior).
tests/php/DnsProxyServiceTest.php: pfblockerng.xml's service definition and generated rc script are checked together.
tests/smoke/test_smoke_dns_proxy.py (end-to-end appliance behavior and Resolver integration).
src/usr/local/pkg/pfblockerng/pfb_dnsbl.safesearch.conf, src/usr/local/pkg/pfblockerng/pfb_dnsbl.youtube_restrict.conf, src/usr/local/pkg/pfblockerng/pfb_dnsbl.youtube_restrictmoderate.conf, src/usr/local/pkg/pfblockerng/pfb_dnsbl.doh.conf (proxy-side response mapping inputs, worth checking alongside equivalent Unbound behavior).
docs/misc/architecture-notes.md (experimental proxy architecture, generated clause shape, HA and interface caveats).
docs/misc/external-process-waits.md (service stop/start and config-lock timing assumptions).
docs/misc/config-gateway.md (toggle/snapshot config registration semantics).
src/usr/local/www/widgets/widgets/pfblockerng.widget.php (DNSBL status display consumer).
src/usr/local/www/pfblockerng/pfblockerng_alerts.php (Alerts actions and retry paths affected by runtime ownership predicates).
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (DNSBL group policy and related toggles sharing configuration writes).

