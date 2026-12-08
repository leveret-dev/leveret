# Pre-walk: ui-behaviour

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:76, 851-1034, 2872-2893 — DNS Proxy checkbox load/render, posted value filtering, shared config save/lock and user-facing help. [ev-11-584d8e]
src/usr/local/pkg/pfblockerng/pfblockerng.inc:12187-12535 — snapshot validation, notice text, Resolver move/restore and module gating; relevant to what the toggle does and the failure notices it can produce. [ev-6-14c5f4]
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3162-3174, 3252-3268, 3480 — apply sequencing, DNS redirect target and proxy start behavior after a toggle or config change. [ev-22-b22e13]
tests/smoke/test_smoke_dns_proxy.py — operator flow, saved config, resulting Resolver/network state and Status > Services outcome. [ev-18-0fadad]
tests/smoke/ui/test_render_smoke.py:1994-2028 — rendered checkbox order and asserted help copy for Resolver changes, restoration and HA behavior. [ev-19-3633a0]
tests/smoke/ui/test_functional.py:259-266 — checkbox form submission and persisted config toggle flow. [ev-20-562116]
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1407-1417 — registry default, sync policy and stored Resolver snapshot field. [ev-4-173e56]
src/usr/local/pkg/pfblockerng/pfblockerng.xml:43-54 — Status > Services registration and displayed description/status predicate. [ev-13-12b8c1]
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:777-785 — install/update service generation and whether the service is stopped or restarted based on saved state. [ev-21-14a83d]
src/usr/local/www/wizards/pfblockerng_wizard.inc:164-189 — wizard reset restores Resolver first and may surface a user-facing error while preserving state. [ev-14-c1516b]
src/usr/local/pkg/pfblockerng/pfblockerng.inc:13255-13310 — DNSBL convergence/status reporting treats proxy as the live module host. [ev-12-3a2ade]
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:910, 1032-1034 — form input handling and rereading saved marker under the config lock during save. [ev-9-811458]
tests/smoke/ui/test_toggle_registry_default_render.py:318-329 — default/render coverage includes the new checkbox storage path. [ev-23-f15f14]
tests/php/DnsProxyLifecycleTest.php — lifecycle restore/deinstall and service-row expectations. [ev-18-0fadad]
tests/php/DnsProxySettingsSaveTest.php — concurrent settings-save handling and snapshot reread coverage. [ev-18-0fadad]
tests/php/DnsProxyApplyStartTest.php and tests/php/DnsProxyReloadRestartTest.php — apply-driven start/restart paths for the service and expected runtime transitions. [ev-18-0fadad]
tests/php/DnsProxyRuntimePredicateTest.php — runtime predicate coverage relevant to status/convergence behavior. [ev-18-0fadad]
tests/smoke/ui/test_dnsbl_blocking_modes.py and tests/smoke/ui/test_browser_dnsbl.py — neighboring DNSBL page interaction/render coverage. [ev-17-8960ec]
src/usr/local/pkg/pfblockerng/pfblockerng.sh:414-417 — staged runtime files copied into Unbound's chroot, affecting whether the configured proxy/module setup can be used after refresh. [ev-8-07334a]
