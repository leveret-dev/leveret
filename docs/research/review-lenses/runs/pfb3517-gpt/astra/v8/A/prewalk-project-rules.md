> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`AGENTS.md` — Canonical hard invariants, routing table, and review rules.
`CONTRIBUTING.md` — Contributor standards, test commands, and hook and CI descriptions.
`.agents/context/lang-python.md` — Python 3.11 syntax, annotations, exception handling, concurrency, and appliance interpreter rules.
`.agents/policy/coding.md` — Naming, comment constraints, normalization, prescribed forms, and lint enforcement.
`.agents/policy/testing.md` — Red/green proof, assertion quality, synchronization, watchdogs, and skip policy.
`.github/copilot-instructions.md:7` — Path exclusions and review priorities adopted by the canonical bootstrap.
`pyproject.toml` — Python level, pytest collection, Ruff rule and format configuration, and mypy overrides.
`.github/workflows/test.yml:98` — Pytest, skip check, mypy, and Ruff jobs. See also coverage pairing at line 1102.
`.githooks/pre-commit` — Local policy checks and Python lint/format commands.
`scripts/agent/run-gates.sh` — Diff-to-gate mapping and enforcement commands.
`scripts/check_coverage_pairing.py` — Test accompaniments and frozen-RED evidence rules.
`scripts/check_comment_narration.py` — Scope, exclusions, and escape syntax for added comments.
`scripts/check_appliance_python.py` — Detection and exceptions for direct appliance interpreter invocation.
`scripts/check_version_literals.py` — Scope and exceptions for version-literal policy.
`scripts/check_skip_allowlist.py` — JUnit skip matching and allowlist entry requirements.
`tests/skip-allowlist.txt` — Existing reasons and IDs for environment-dependent skips.
`.editorconfig` — Repository whitespace conventions by file type.
`.flake8` — Python IDE lint mirror referenced by coding policy.
`.python-version` — Interpreter pin for the developer toolchain.
`docs/misc/external-process-waits.md` — Process ownership, deadlines, and subprocess/test wait contracts.
`docs/misc/architecture-notes.md:314` — DNSBL zero-downtime swap and watcher conventions. See also update hooks at line 520.
`docs/misc/config-gateway.md` — Registered config field access at the appliance boundary.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` — Appliance-side configuration, resolver configuration, and process-launch call sites.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Required appliance interpreter resolver.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — Existing module naming, loader callbacks, and dependencies exercised by the shim.
`stubs/python/unboundmodule.py` — Canonical declaration of Unbound-injected symbols.
`tests/conftest.py` — Shared pytest bootstrap that installs injected symbols.
`tests/test_adr10_watcher.py` — Synchronization exemplar named by the Python policy.
`tests/smoke/test_dns_redirect.py` — Failure-reporting exemplar named by the testing policy.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:707` — Production entry point and async lifecycle for checking appliance and concurrency rules.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — Unbound callback definitions and injected-symbol use.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` — Compatibility definitions to check against the canonical stub and existing module.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` — Appliance XML read boundary and temporary certificate material.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` — Parsing and normalization sites subject to coding policy.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` — Small production module subject to the same Python and comment rules.
`tests/dns_proxy/conftest.py` — New fixture definitions, loading, and teardown subject to the test rules.
`tests/dns_proxy/frontend_helpers.py` — Shared listener, exchange, and lifecycle helpers subject to test synchronization rules.
`tests/dns_proxy/hang_guard.py` — Watchdog implementation to check against interrupt, reap, and failure diagnostic requirements.
`tests/dns_proxy/dot_helpers.py` — Subprocess, certificate, and TLS exchange fixture helpers.
`tests/dns_proxy/frontend_constants.py` — Shared expectation constants that can be missed if reading only test functions.
`tests/dns_proxy/test_integration_unbound.py` — External Unbound process, readiness, skip, and teardown paths.
`tests/dns_proxy/test_unbound_clause_shape.py` — Configuration-boundary tests and their PHP fixture dependency.
