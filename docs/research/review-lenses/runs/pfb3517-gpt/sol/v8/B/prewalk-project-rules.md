> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`AGENTS.md` — Canonical policy bootstrap, hard invariants, routing and shared review rules.
`.agents/context/lang-python.md` — Python 3.11 syntax, annotations, exception handling, Unbound globals, interpreter and concurrency rules.
`.agents/policy/coding.md` — Naming, comments, normalization, conventions and linting.
`.agents/policy/testing.md` — Test accompaniments, red-to-green evidence, test design, skip rules and gates.
`CONTRIBUTING.md` — Contributor procedure, test setup, CI and smoke tier rules.
`pyproject.toml` — pytest collection, dependency groups, Ruff rule selection and formatting, mypy overrides and Python version.
`.flake8` — IDE lint settings paired with Ruff by coding policy.
`.github/copilot-instructions.md` (Code Review Rules) — Shared project review instructions referred to by the bootstrap.
`.github/workflows/test.yml:98` — Python test matrix, skip allowlist, mypy, Ruff lint and format, and project-specific checks.
`.githooks/pre-commit:156` — Local lint and formatting enforcement, appliance invocation check and other checks for changed Python paths.
`scripts/agent/run-gates.sh:105` — Gate selection by path and locked test-tool invocations.
`scripts/check_appliance_python.py` — Enforcement scope and accepted forms for appliance Python launch.
`scripts/check_comment_narration.py` — Added-line comment rule, scope and exception format.
`tests/skip-allowlist.txt` — Permitted skips and project conventions for conditional coverage.
`scripts/check_skip_allowlist.py` — Rules applied to pytest skip receipts in CI.
`docs/misc/external-process-waits.md` — Bounded waits, daemon supervision, and subprocess workflow.
`docs/misc/architecture-notes.md:368` — DNS proxy lifecycle and interfaces within the DNSBL pipeline contract.
`docs/misc/config-gateway.md` — Config registry applicability and boundaries with native pfSense fields.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` (`pfb_dns_proxy_service`) — Generated rc command, interpreter wrapper, CLI arguments and stop behavior.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12353` (`pfb_dns_proxy_resolver`) — Resolver option writer, proxy transition and configuration boundary.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — Package-install caller for start and stop lifecycle.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480` — Configuration apply caller for service reconciliation.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Repository-prescribed appliance interpreter resolver.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — Existing Python integration contract for injected names, module lifecycle and response callbacks.
`stubs/python/unboundmodule.py` — Canonical development declarations for injected APIs.
`tests/conftest.py` — Shared fixture setup and exposure of Unbound globals in tests.
`tests/test_adr10_watcher.py` (`_Harness.wait_builds`) — Project-named example of synchronization and loud timeout.
`tests/test_pfb_unbound.py` — Existing filtering-module test patterns and runtime doubles.
`tests/smoke/test_smoke_dns_proxy.py` — Appliance coverage counterpart for the scoped Linux tests.
`.agents/context/smoke.md` — Rules for interpreting and placing live-appliance smoke coverage.
`tests/dns_proxy/conftest.py` — Scoped Python fixtures for imports and teardown.
`tests/dns_proxy/hang_guard.py` — Test timeout mechanism covered by Python concurrency and testing rules.
`tests/dns_proxy/frontend_helpers.py` and `tests/dns_proxy/dot_helpers.py` — Support modules covered by Python and test conventions.
`tests/dns_proxy/frontend_constants.py` — Shared constants covered by test-module conventions.
`tests/dns_proxy/test_unbound_clause_shape.py` — Configuration contract test linking Python scope to the PHP generator.
`tests/dns_proxy/test_integration_unbound.py` — Integration harness with dependencies, startup waits and skip handling.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — Script usage, CLI and daemon entry point covered by operational header and interpreter rules.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — Loader entry points covered by annotation and injected-API rules.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437` — Test and production stand-in for the prescribed Unbound API.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` — Native pfSense XML consumer for configuration boundary and parsing conventions.
