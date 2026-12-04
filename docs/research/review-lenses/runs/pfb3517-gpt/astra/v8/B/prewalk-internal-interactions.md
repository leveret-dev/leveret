> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py` (1526, 3948, 7387) — Initialization, teardown and event transitions expected by the native filter.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` (2729, 2746, 3480, 3835–3947) — Native reply metadata, callback inputs and upstream classification consumed by logging and filtering.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (122–358, 428–end) — Native API equivalents, state transitions and module/global installation.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (114–136, 245–556) — Shim lifecycle, callback dispatch, policy execution and wire-response ownership.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` (47–end) — Native callback registration, lifecycle and upstream report producer.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (267–296, 591–598) — Upstream report consumer and inferred filter state.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` (3977–4160) — Bind-address selection and generated rc service arguments, identity, lifecycle and readiness.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` (12194–12519) — Saved versus runtime mode, ACLs, module gating, Unbound listener move and observer wiring.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` (12520–12751, 13341 onward) — Native module mount, teardown, reload and service recovery.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` (11262–11495, 11651–12025) — Publishers of generation/control files and feeds consumed by the filter.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` (919, 1425, 3438, 3948, 7193) — Shared reload, config, logging, teardown and SafeSearch state.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc` — Apply workflow and ordering of service transitions.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh` — Scheduled maintenance and interaction with the running DNSBL process.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc` — Package lifecycle and deferred setup or teardown.
`src/usr/local/pkg/pfblockerng.xml` — Installed file manifest and package entry points.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — User settings, validation and persisted defaults.
`src/usr/local/www/pfblockerng/pfblockerng_alerts.php` — Downstream log and DNSBL control consumer.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (163–244, 557–590, 599–end) — Endpoint conversion, upstream transport, CLI, TLS setup and privilege sequencing.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` (62–end) — Resolver XML settings, certificate selection and SSL context consumed by launcher.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` (12 onward) — Endpoint header producer to compare with Unbound listener configuration.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (85–123, 242–end) — Message model, RR conversion and encoder/decoder contracts shared by shim and frontend.
`stubs/python/unboundmodule.py` — Native module API signatures and types.
`tests/test_pfb_unbound.py` — Existing filtering-module callers and behavior fixtures.
`tests/smoke/test_smoke_dns_proxy.py` — Deployment entry point, runtime readiness and resolver transition coverage.
`tests/php/DnsProxyResolverMoveTest.php` — Expected Unbound configuration and restore behavior.
`tests/php/DnsProxyServiceTest.php` — Generated rc command and service contract.
`tests/php/DnsProxyModuleGatingTest.php` — Native module and observer ownership across modes.
`tests/php/DnsProxyReloadRestartTest.php` — Reload and restart coordination.
`tests/php/DnsProxyAclTest.php` — Settings-to-ACL conversion contract.
`tests/dns_proxy/test_unbound_clause_shape.py` — Configuration handoff from PHP to Unbound.
`tests/dns_proxy/test_integration_unbound.py` — End-to-end Unbound and proxy interface.
`tests/dns_proxy/test_upstream_observer.py` — Observer report construction and callback behavior.
`tests/dns_proxy/test_unbound_shim.py` — Native shapes, events, callbacks and installation assumptions.
`tests/dns_proxy/test_safesearch.py` — Filtering results under optional SafeSearch policy.
`tests/dns_proxy/test_no_module.py` — Behavior when filtering module is absent.
`tests/dns_proxy/test_dot.py` — TLS settings and listener expectations.
`tests/dns_proxy/test_frontend_e2e.py` — Transport and filter behavior through the normal frontend.
`tests/dns_proxy/frontend_constants.py`, `tests/dns_proxy/frontend_helpers.py` — Harness defaults and launch environment to compare with generated service settings.
`tests/dns_proxy/conftest.py` — Import isolation and fixtures for module integration.
`AGENTS.md`, `CONTRIBUTING.md`, `.agents/context/lang-python.md` — Checkout-local project and Python rules.
