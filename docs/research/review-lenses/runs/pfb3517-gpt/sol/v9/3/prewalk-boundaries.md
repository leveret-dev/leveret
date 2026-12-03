> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — Generated rc command, startup arguments, daemon output, and PID ownership.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12385` — Resolver configuration writer, Python module chain, ACLs, ports, and restore path.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — Filter initialization and callback registrations supplied by the shim.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — Filter state machine and qstate mutations across module events.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835` — Reply callback variants, upstream observer consumer, and module deinit.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2662` — Query name, type, client address, and reply conversion consumers of shim fields.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7246` — SafeSearch target lookup, answer RR inspection, and subquery state.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:919` — Reload watcher and snapshot handoff in the process that hosts the filter.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404` — Chroot install manifest, observer layout, and deployed module siblings.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Production interpreter selection and invocation wrapper.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — CLI defaults, TLS setup, and listener lifecycle against rc invocation.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346` — Callback signatures and global registration, install, and uninstall behavior.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:122` — RRset layout, qinfo, DNSMessage, and qstate compatibility surfaces.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — Unbound registration and event contract, response attributes, and datagram producer.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:267` — Observer datagram consumer and reconstruction of filter callback arguments.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297` — Shared frontend and UDP, TCP, and TLS query paths.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557` — Datagram ingress, upstream reply matching, and TCP upstream framing.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:142` — FreeBSD account lookup, privilege transition, endpoint normalization, and socket binding.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198` — DNS name compression, RDATA representation, and message framing.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:366` — Presentation-format record conversion used by the Unbound shim.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — PROXY v2 family and transport fields consumed by Unbound.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39` — pfSense XML certificate references and chain loading into Python SSL.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977` — Listen address derivation passed to the proxy CLI.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194` — Saved snapshot, runtime predicate, ACL network derivation, and observer selection.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258` — DNS redirect routing and apply-time service startup.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — Service startup and shutdown selection during package installation.
`src/usr/local/pkg/pfblockerng.xml:50` — Package service registration and status PID contract.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1407` — Config schema for proxy toggle and saved Resolver state.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:851` — UI save path and lock around the shared Resolver snapshot.
`tests/php/DnsProxyServiceTest.php` — PHP assertions for rendered invocation and service plumbing.
`tests/dns_proxy/test_unbound_clause_shape.py` — Resolver clause expectations across the PHP and Unbound boundary.
`tests/dns_proxy/test_integration_unbound.py` — Real Unbound process configuration and forwarding tests.
`tests/dns_proxy/test_upstream_observer.py` — Observer producer and receiver contract fixtures.
`tests/dns_proxy/test_unbound_shim.py` — Expected Unbound-compatible field shapes and callback behavior.
`tests/dns_proxy/test_safesearch.py` — Filter subquery and redirect behavior exercised through the frontend.
`tests/dns_proxy/test_dot.py` and `tests/dns_proxy/dot_helpers.py` — TLS client, pfSense XML fixture, and certificate generation assumptions.
`tests/dns_proxy/test_privilege_drop.py` and `tests/dns_proxy/test_listen_errors.py` — OS boundary doubles for privilege drop and listener startup.
`tests/smoke/test_smoke_dns_proxy.py` — Appliance-level proxy enablement and resolver behavior expectations.
`pyproject.toml`, `.github/workflows/test.yml`, and `.github/workflows/test-version-matrix.yml` — Python package metadata, CI setup, and target version matrix.
`AGENTS.md`, `CONTRIBUTING.md`, and `.agents/policy/testing.md` — Project constraints and test environment rules.
