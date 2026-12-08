# Pre-walk: cleanup

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_resolver, pfb_unbound_python, pfb_unbound_dnsbl, service and runtime predicates): main non-diff implementation and existing Unbound path to compare for obsolete or duplicated mechanisms.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (DNSBL apply and reload flow): production callers and the neighboring restart/convergence behavior using the new proxy.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php (settings save and checkbox): consumer of the new setting and shared config save path.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (PfbConfig registry and help text): registered toggle/snapshot fields and the described user need they serve.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (install, uninstall, service setup): lifecycle endpoints for the generated proxy service and resolver restoration.
src/usr/local/pkg/pfblockerng/pfblockerng.sh (PFB_PY_SHIPPED staging): how the observer/module files are shipped into Unbound's chroot.
src/usr/local/pkg/pfblockerng.xml (pfb_dns_proxy service entry): service registration accompanying the shipped runtime.
src/usr/local/www/wizards/pfblockerng_wizard.inc (resolver restore and DNSBL disable): another production teardown path that may supersede or rely on the new state.
src/usr/local/www/pfblockerng/pfblockerng_alerts.php (whitelist/unlock paths): production consumers of the Unbound module data channels while proxy mode is active.
src/usr/local/pkg/pfblockerng/dns_proxy/ (all six shipped files): implementation units within the diff that can be skipped while surveying this lens.
tests/dns_proxy/ (all files): new runtime test helpers and test files to compare for duplicated setup/helpers and production-only seams.
tests/php/DnsProxy*Test.php: PHP coverage of config, resolver move, service, module gating, and lifecycle touchpoints outside the diff.
tests/php/DnsRedirectRuleBuilderTest.php and tests/php/DnsRedirectValidatorTest.php: existing DNS Redirect behavior/tests alongside the proxy-mode redirect adjustment.
tests/smoke/test_smoke_dns_proxy.py and tests/smoke/ui/test_render_smoke.py, tests/smoke/ui/test_functional.py: end-to-end and UI coverage outside the listed diff.
src/usr/local/pkg/pfblockerng/pfb_unbound.py: existing shipped DNSBL module and prior implementation of the job the proxy continues to host.
src/usr/local/pkg/pfblockerng/pfb_python.sh: shared Python launcher used by the new service; compare its existing production role.
docs/misc/architecture-notes.md (DNS proxy section): project description of the resulting architecture and the prior resolver/module flow.
docs/misc/config-gateway.md (DNS proxy registry entries): documented config field semantics to compare with the new configuration.
docs/misc/external-process-waits.md (DNS proxy waits and lock): existing bounded service/process mechanics relevant to the added lifecycle layers.
docs/specs/xmlrpc-per-field-sync.md (dnsbl fields): sync inventory for the new configuration fields.
AGENTS.md and .github/copilot-instructions.md (repository structure and review scope/rules): project-written rules relevant to what is shipped and how to review production/test/support additions.
