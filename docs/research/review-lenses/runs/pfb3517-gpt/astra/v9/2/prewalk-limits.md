Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433–556 — Observer socket ownership, task tracking, listener shutdown, and TCP session admission and cleanup.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557–669 — UDP admission, upstream reply matching, timeouts, and upstream transport lifetime.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267–432 — Observer report decoding, filter dispatch, and forwarding and CNAME follow-up.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670–end — Configured listener and timeout values, TLS setup, and startup and shutdown order.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104–244 — Module initialization, account lookup, privilege drop, and listener acquisition.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027–4158 — Generated service commands, pidfiles, restart policy, and stop deadlines.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194–end (pfb_dns_proxy_resolver_locked) — Saved resolver config, ACL derivation, and lock covering resolver transitions.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977 (pfb_dns_proxy_listen) — Address derivation for generated listener arguments.
src/usr/local/pkg/pfblockerng/pfblockerng.inc:9873–9980 — Chroot Python-module selection and resolver configuration cleanup.
src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526,3948,7387 — Filter module initialization, teardown, and per-query callback.
src/usr/local/pkg/pfblockerng/pfb_unbound.py:559–625,890–919 — Reload memory gate, generation files, and snapshot swap.
src/usr/local/pkg/pfblockerng/pfb_unbound.py:3354–3470 — Filter log escaping, output lifecycle, and file handling.
src/usr/local/pkg/pfblockerng/pfb_unbound.py:3656–3711 — Query-driven Python control state and thread lifetime.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47–end — Producer lifecycle, Unbound callbacks, and upstream notification encoding.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346–end — Callback dispatch, injection into the imported filter module, and restoration.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:192–339 — Conversion from wire records into filter objects.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131–338 — Wire-name parsing, compression handling, section parsing, and response encoding.
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:340–end — Text-to-record parsing for filter-generated data.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:35–end — Config XML, certificate references, and private-key handling.
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12 — Client identity serialization across the Unbound boundary.
src/usr/local/pkg/pfblockerng/pfb_python.sh — Interpreter launcher used by the generated service.
src/usr/local/pkg/pfblockerng/pfblockerng.sh:404–414 — Python files copied into the Unbound chroot.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258,3480 — Apply paths consulting and starting the proxy.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:851,910,1032 — Settings input and config lock shared with the resolver transition.
src/usr/local/www/wizards/pfblockerng_wizard.inc:181 — Wizard entry point into resolver rollback.
src/usr/local/pkg/pfblockerng.xml:50–52 — Package service and status predicate.
tests/dns_proxy/test_connection_limits.py — TCP and TLS admission and limit coverage.
tests/dns_proxy/test_hostile.py — Existing defensive coverage for invalid input and transport failures.
tests/dns_proxy/test_upstream_observer.py — Observer callback and report-boundary coverage.
tests/dns_proxy/test_frontend_e2e.py — Frontend transport and shutdown coverage.
tests/dns_proxy/test_integration_unbound.py — Tests exercising the real Unbound boundary.
tests/dns_proxy/test_dnswire.py — Wire encoding and decoding coverage.
tests/dns_proxy/test_dot.py — TLS settings and connection coverage.
tests/dns_proxy/test_privilege_drop.py — Startup privilege transition checks.
tests/dns_proxy/test_listen_errors.py — Startup listener failure and cleanup coverage.
tests/dns_proxy/test_unbound_shim.py — Module compatibility and lifecycle coverage.
tests/php/DnsProxyConfigLockTest.php — Configuration writer coordination.
tests/php/DnsProxyServiceTest.php — Generated service and process lifecycle expectations.
tests/php/DnsProxyAclTest.php — Resolver ACL generation expectations.
.agents/policy/testing.md — Project test rules.
