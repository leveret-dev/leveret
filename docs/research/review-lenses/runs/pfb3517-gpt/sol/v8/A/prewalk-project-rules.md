> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`AGENTS.md` — Canonical invariants, policy routing, test-first evidence, interpreter resolver, and shared review rules.
`CONTRIBUTING.md` — Contributor standards, test tiers, branch coverage, and toolchain guidance.
`.agents/policy/coding.md` — Naming, comments, normalization, sanitization, and linting requirements.
`.agents/context/lang-python.md` — Python syntax baseline, typing, exceptions, interpreter rules, synchronization, and injected API stubs.
`.agents/policy/testing.md` — Required test pairing, observable assertions, branch coverage, and production proof.
`.github/copilot-instructions.md` (Code Review Rules) — Shared rules referenced by the canonical bootstrap.
`pyproject.toml` — Dependencies, Python version, pytest discovery, coverage, Ruff, and test typing configuration.
`.editorconfig` — Repository formatting defaults.
`.python-version` — Pinned interpreter for development tooling.
`.github/workflows/test.yml` (test, test-typing, ruff, coverage-pairing, comment-narration) — Enforced jobs, scope, and commands.
`.githooks/pre-commit` — Local policy checks and gate exemptions.
`scripts/agent/run-gates.sh` — Canonical developer gate selection and invocation.
`scripts/check_appliance_python.py` — Mechanical enforcement of the appliance interpreter rule.
`tests/skip-allowlist.txt` — Recorded exceptions to the unexpected-skip gate.
`scripts/check_skip_allowlist.py` — How the gate classifies pytest skips.
`.agents/context/smoke.md` — Live regression requirements and test tier boundaries.
`.agents/context/pfsense-live.md` — Appliance verification and generated artifacts guidance.
`docs/misc/external-process-waits.md` — Rules for spawned processes and bounded waiting.
`docs/misc/config-gateway.md` — Configuration gateway requirements and registered fields.
`docs/misc/architecture-notes.md` (DNSBL/ABP pipeline) — Existing Unbound module contract.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Canonical appliance interpreter entry point.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh` — Appliance shell integration and interpreter invocation.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` — Configuration and generated configuration consumers.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc` — Apply lifecycle on the other side of the process boundary.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc` — Install lifecycle and appliance launch integration.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — Existing implementation to consult for shared behavior and conventions.
`stubs/python/unboundmodule.py` — Canonical declarations for injected Unbound symbols.
`tests/conftest.py` — Existing test fixture and Unbound symbol injection conventions.
`tests/test_adr10_watcher.py` (`_Harness.wait_builds`) — Synchronization exemplar named by the Python policy.
`tests/smoke/test_smoke_dns_proxy.py` — Appliance-level test coverage and test tier.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` — Runtime entry point, process and concurrency conventions.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` — Secondary runtime entry point and concurrency conventions.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` — Unbound API implementation to compare with the canonical stubs.
`tests/dns_proxy/conftest.py` — Local fixture setup and type coverage.
`tests/dns_proxy/hang_guard.py` — Test timeout behavior and synchronization conventions.
`tests/dns_proxy/dot_helpers.py` — Shared test helper typing and external process handling.
`tests/dns_proxy/frontend_helpers.py` — Shared test helper typing, sockets, and waits.
`tests/dns_proxy/frontend_constants.py` — Test support module subject to the same lint and typing gates.
`tests/dns_proxy/test_integration_unbound.py` — External process, skip, and test fixture conventions.
