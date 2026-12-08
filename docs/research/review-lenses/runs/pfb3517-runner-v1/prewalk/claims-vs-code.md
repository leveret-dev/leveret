# Pre-walk: claims-vs-code

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc — toggle consumers, snapshot/restore, service lifecycle, module gating, observer wiring, and runtime predicates supporting the broad implementation claims.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — apply ordering, DNS Redirect target selection, service convergence, and proxy start behavior.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php — settings save/UI wiring, toggle persistence, and shared config-lock behavior.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc — registered proxy toggle and snapshot fields, defaults, and sync scope.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc — install/uninstall and service actions around Resolver restore.
src/usr/local/pkg/pfblockerng/pfblockerng.sh — chroot/module staging for the observer and proxy files.
src/usr/local/pkg/pfblockerng/pfblockerng.xml — service registration, rc script name, and status command.
src/usr/local/www/wizards/pfblockerng_wizard.inc — wizard disable/restore paths.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — existing Unbound module behavior and its contrast with proxy mode.
tests/php/DnsProxyResolverMoveTest.php — regression coverage for move, exact restore, refusal cases, and saved Resolver state.
tests/php/DnsProxySettingsSaveTest.php — settings form save behavior and locking.
tests/php/DnsProxyConfigLockTest.php — shared lock and fresh config read claims.
tests/php/DnsProxyServiceTest.php — service generation and lifecycle behavior.
tests/php/DnsProxyApplyStartTest.php — apply-time startup and convergence claims.
tests/php/DnsProxyReloadRestartTest.php — restart paths and waits.
tests/php/DnsProxyModuleGatingTest.php — module gating in both code paths.
tests/php/DnsProxyRuntimePredicateTest.php — liveness, wiring, convergence, and widget predicates.
tests/php/DnsProxyAclTest.php — IPv6 ACL grant derivation and saved interfaces.
tests/php/DnsProxyListenTest.php — listener address derivation and interface edge cases.
tests/php/DnsProxyLifecycleTest.php — toggle, disable, wizard, and uninstall lifecycle coverage.
tests/php/DnsProxyModuleGatingTest.php — module and observer selection edge cases.
tests/php/DnsRedirectRuleBuilderTest.php — IPv4/IPv6 redirect target construction.
tests/smoke/test_smoke_dns_proxy.py — referenced live behavior and two-VM smoke claim coverage.
tests/php/UnboundPythonSourcesTest.php — existing module file publication and data channel semantics referenced by “unchanged” claims.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php — checkbox UI and help text assertions (also changed file UI may be easy to overlook).
src/usr/local/pkg/pfblockerng.xml — service manifest changed alongside PHP service generation.
