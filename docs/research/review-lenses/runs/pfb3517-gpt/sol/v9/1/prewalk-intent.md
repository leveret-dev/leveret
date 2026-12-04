> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977-4144` `pfb_dns_proxy_listen`, service generation, readiness and restart callers define the production CLI and address contract.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:9858-9900` Resolver-module configuration, include generation and observer choice consume Python script names.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12187-12555` Saved Resolver settings, enable and restore paths, ACLs, ports, listen addresses, and observer selection.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` Existing module initialization, global constants, file paths and callback registration used by the shim.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2535` `UpstreamBlock` and `classify_upstream_block`, alongside `get_details_reply` at 3480, consume reply and rrset data.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835-3948` Native reply callback variants, EDNS access and deinitialization define the other end of the shim and observer.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7193-7387` SafeSearch loaders, redirect logic and `operate` consume synthesized queries and DNS messages.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404-421` Chroot file inventory and copy path for the observer and module.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` FreeBSD Python launcher and interpreter selection behind the rc command.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3258` Redirect behavior uses saved proxy activation state; process startup is also checked near 3480.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` Package install reconciles persisted proxy state with service startup.
`src/usr/local/pkg/pfblockerng.xml:50-52` Service name and PID file consumers.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1407-1424` Stored toggle, default and Resolver snapshot registry.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2850-2899` Public toggle and its customer-facing description; save path near 851 and 1032.
`AGENTS.md` Canonical rules and routes for policy, config, process waits, Python and DNSBL architecture.
`CONTRIBUTING.md` Supported tooling, lint, test layout, scope and deployment rules.
`.agents/policy/coding.md` Shared implementation constraints and required process patterns.
`.agents/context/lang-python.md` Python naming, imports, typing, formatting, runtime and lint rules.
`.agents/policy/testing.md` Test law, permitted fixtures and harness, required coverage and tier conventions.
`.github/copilot-instructions.md` Shared code-review rules referenced by the agent bootstrap.
`.agents/context/repository-intelligence.md` Repository navigation requirements from AGENTS.md.
`docs/misc/architecture-notes.md` DNSBL/ABP data and watcher contracts that the existing module reads.
`docs/misc/external-process-waits.md` Project wait and subprocess timeout patterns for Python lifecycle and end-to-end tests.
`docs/misc/config-gateway.md` Registered configuration, defaults and access rules behind Resolver setup.
`.agents/context/pfsense-live.md` pfSense environment, generated files and runtime assumptions.
`pyproject.toml` Python version, dependencies, pytest collection, timeout, and configured quality gates.
`.flake8` Enforced lint rules, excludes and per-file allowances.
`.github/workflows/test.yml` CI interpreter, collection scope and gates used as testing evidence.
`tests/conftest.py` Inherited pytest hooks, policy and shared fixtures that apply to proxy tests.
`tests/smoke/test_smoke_dns_proxy.py` Live pfSense evidence for startup, actual Resolver and transport interplay.
`tests/php/DnsProxyServiceTest.php` Generated command, service files and argument assertions.
`tests/php/DnsProxyResolverMoveTest.php` Resolver state transition assertions; pair with `tests/php/DnsProxyModuleGatingTest.php` for observer selection.
`tests/test_pfb_unbound.py` Existing native module test setup and callback expectations to compare with proxy tests.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670-823` CLI defaults and entry point, plus `Frontend` near 297 to trace every option to use.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47-124` Pythonmod callback and report sender, paired with `_upstream_report` and `_ObserverServer` in the frontend.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346-477` Callbacks and module installation, including saved global state and binding names.
`tests/dns_proxy/conftest.py` Proxy-specific import setup and fixtures, including testing-only adapters.
`tests/dns_proxy/frontend_helpers.py` Shared listener, client and resolver scaffolding; compare `frontend_constants.py` and `hang_guard.py`.
`tests/dns_proxy/dot_helpers.py` Certificate and config fixtures consumed by the DoT tests.
`tests/dns_proxy/test_unbound_clause_shape.py` Resolver option assertions bridging Python fixtures and the PHP-generated configuration.
