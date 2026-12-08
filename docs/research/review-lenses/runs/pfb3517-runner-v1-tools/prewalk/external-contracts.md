# Pre-walk: external-contracts

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_unbound_python, pfb_unbound_dnsbl; lines 9861, 12520) — Existing Unbound Python module selection and configuration; compare module-host behavior and forwarding observer.
src/usr/local/pkg/pfblockerng/pfblockerng.sh (dnsbl_cache, lines 380–423) — Shipped Python files staged into Unbound's chroot, including module dependencies and startup order.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_listen/service, lines 3965–4043) — Interface/address derivation, daemon invocation and DoT setup; useful for FreeBSD/pfSense runtime contracts.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (DNS Redirect handling, lines 3182–3268) — Existing NAT rule creation and address target selection that changes with proxy mode.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_resolver_locked, lines 12384–12495) — Resolver config.xml key migration, custom Unbound clause and IPv6 ACL derivation.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_service, lines 4027–4156) — Generated rc script, daemon(8), pidfiles, stop/restart and deinstall behavior.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (lines 771–789) — Upgrade/install sequence stages chroot files before creating and starting the service.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (lines 1406–1423) — Registered proxy toggle and per-node Resolver snapshot defaults/sync behavior.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (lines 1026–1058, 3236–3259) — Settings save replaces a config section; the proxy snapshot must survive, and the new UI sits alongside Group Policy.
src/usr/local/www/wizards/pfblockerng_wizard.inc (lines 214–229) — Wizard rebuilds DNSBL config; check how the new toggle/default interacts with this alternate writer.
src/usr/local/pkg/pfblockerng.xml (lines 43–54) — pfSense service registry entry and status command for the new service.
src/usr/local/pkg/pfblockerng/pfb_unbound.py (lines 21–55) — Existing module's Python-version assumptions and shared module behavior.
tests/smoke/test_smoke_dns_proxy.py (lines 1–49) — Live pfSense/Unbound integration coverage and explicit scenario assumptions.
tests/dns_proxy/test_dot.py, tests/dns_proxy/dot_helpers.py — Added DoT behavior and test TLS setup; examine protocol and certificate contracts.
tests/dns_proxy/test_proxyv2.py, src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py — PROXY protocol framing implementation and test vectors.
tests/dns_proxy/test_dnswire.py, src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py — DNS message parsing/serialization boundary cases and tests.
docs/misc/pfSense_versions.md (lines 7–19) — Project-documented appliance baseline: FreeBSD 15, Python 3.11, Unbound 1.24 on CE 2.8.x.
.python-version, CONTRIBUTING.md (lines 37–48) — Development Python pin and supported CI tool versions.

