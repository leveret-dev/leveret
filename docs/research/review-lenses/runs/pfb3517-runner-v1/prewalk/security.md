# Pre-walk: security

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (around pfb_dns_proxy_resolver, pfb_dns_proxy_service, pfb_unbound_python, pfb_unbound_dnsbl) — resolver config mutation, listener/service creation, module selection, ACL grants, and saved interface-derived addresses.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (settings save and input handling; around lines 851–1034 and proxy toggle UI near 2873) — admin-controlled configuration write path and shared snapshot/config-lock handling.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (around DNSBL apply and redirect rules, especially 3171–3174 and 3256–3258) — apply caller, DNS policy wiring, DNS Redirect target selection, and runtime service convergence.
src/usr/local/pkg/pfblockerng/pfb_unbound.py (query callbacks, DNSBL decisions, upstream response parsing/logging) — existing DNSBL and EDE behavior the proxy shim delegates to.
src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc (mount/chroot and log permissions, especially 58–180) — trust and access boundary for files and directories consumed by Unbound modules.
src/usr/local/pkg/pfblockerng/pfblockerng.sh (dnsbl_cache stage/teardown around lines 404–414) — shipped module staging into the Unbound chroot and cleanup path.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (around lines 771–785) — package install/upgrade staging and proxy service start/stop lifecycle.
src/usr/local/www/wizards/pfblockerng_wizard.inc (around lines 176–189) — reset path that restores the resolver before deleting settings.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (registry entries around 1407–1417) — proxy toggle and snapshot storage/default/sync registration.
src/usr/local/pkg/pfblockerng/pfblockerng.xml (DNS proxy service registration) — service status exposure and pidfile wiring. [read unavailable: manifest path lookup returned ENOENT]
tests/php/DnsProxyResolverMoveTest.php — resolver move/restore cases, including malformed snapshots and custom resolver options.
tests/php/DnsProxyAclTest.php — IPv6 ACL grant derivation from saved interfaces and routes.
tests/php/DnsProxyServiceTest.php — generated service command, shell quoting, listener arguments, privileges, and pidfile-controlled stop.
tests/php/DnsProxyConfigLockTest.php and tests/php/DnsProxySettingsSaveTest.php — concurrent settings/move config.xml read-modify-write paths.
tests/php/DnsProxyLifecycleTest.php and tests/php/DnsProxyModuleGatingTest.php — disable, wizard, uninstall, install, and module host lifecycle paths.
tests/php/DnsProxyRuntimePredicateTest.php and tests/php/DnsProxyApplyStartTest.php — proxy liveness, module wiring, reload/apply retries, and quiet-apply recovery.
tests/php/DnsRedirectRuleBuilderTest.php — redirect target behavior when the proxy is enabled.
tests/test_upstream_block.py and tests/test_pfb_unbound.py — existing Unbound upstream block classifier/logging and callback behavior.
tests/test_dnsbl_chroot_teardown_contract.py — chroot shipped-file staging and teardown contract for the upstream observer.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py (inside diff; especially argument parsing, socket/connection handling, and module integration) — security reviewer may skip the large service entrypoint among parser tests.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py (inside diff; DNS wire parser) — protocol interpreter and malformed-input cases.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py (inside diff) — environment-derived certificate and key loading for DoT.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py and pfb_upstream_observer.py (inside diff) — PROXY header interpretation and cross-process Unix socket input.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py (inside diff) — DNS policy callback and response path in the proxy process.
tests/dns_proxy/test_hostile.py and tests/dns_proxy/test_connection_limits.py (inside diff) — hostile network inputs and per-connection resource limits.
tests/dns_proxy/test_frontend_e2e.py and tests/dns_proxy/test_integration_unbound.py (inside diff) — listener-to-Unbound flow, client identity propagation, and integration boundaries.
tests/dns_proxy/test_privilege_drop.py and tests/dns_proxy/test_dot.py (inside diff) — privilege transition and TLS handshake/configuration coverage.
docs/specs/adr-25-recipient-safe-dnsbl-enforcement.md — project policy/spec constraints for recipient identity and DNSBL enforcement.
