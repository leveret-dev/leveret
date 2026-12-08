# Pre-walk: claims-vs-code

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
docs/misc/architecture-notes.md (DNS proxy sections around lines 370–455) — broad account of the move/restore, config lock, module-host predicates, service/listener derivation, and lifecycle; useful for checking implementation-wide claims.
tests/smoke/test_smoke_dns_proxy.py — live operator-flow coverage and explicit caveats about omitted IPv6 client testing, defaults, restoration, and reported smoke evidence.
tests/php/DnsProxyResolverMoveTest.php — resolver snapshot, refusal, move, restore, and key-presence cases around the config.xml interface.
tests/php/DnsProxyConfigLockTest.php — bounded lock, fresh reread, restore failure and proxy survival lifecycle cases.
tests/php/DnsProxySettingsSaveTest.php — DNSBL page section-save interaction with the saved resolver marker.
tests/php/DnsProxyModuleGatingTest.php — module gating, wizard reset and apply-mode transitions.
tests/php/SyncCopiedObjectsTest.php (redirect test around lines 914–940) — DNS redirect target changes with the saved proxy snapshot.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (registry near lines 1406–1423) — default, sync scope, and saved marker registration.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (settings read/save and checkbox render) — UI, persisted toggle, marker preservation, and resolver-move integration.
tests/smoke/ui/test_render_smoke.py (DNS Proxy render test around lines 1994–2028) — checkbox ordering and exact help-text claims.
tests/smoke/ui/test_functional.py — functional DNSBL page save/toggle flows and registered UI behavior.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (around lines 12186–12475 and resolver-runtime predicate sections) — snapshot format, IPv6 ACL derivation, move/restore, module host and liveness logic.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc — apply mode, DNS redirect and service convergence paths.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc — install/upgrade and package teardown paths that can affect restored state.
src/usr/local/pkg/pfblockerng/pfblockerng_sync.inc — HA sync handling and per-node settings/state propagation.
tests/php/SyncPolicyFixtureTrait.php (lines 58–72) — policy/local sync classification fixtures for the toggle and snapshot fields.
tests/smoke/test_dns_redirect.py — existing DNS redirect end-to-end contract and redirect behavior across interface configurations.
tests/php/CfgGatewayTest.php (DNS proxy assertions around lines 440–465) — gateway default and marker registration behavior.
docs/misc/config-gateway.md (lines 370–415) — registry migration/default rules relevant to the “default off” and unchanged-with-setting-off claims.
CONTRIBUTING.md (Python standards around lines 14–22) — repository-wide claims about supported Python version and standard-library constraints.
