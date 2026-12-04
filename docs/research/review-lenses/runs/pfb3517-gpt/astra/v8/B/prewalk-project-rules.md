> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`AGENTS.md` — Canonical bootstrap, hard invariants, review rules and routing to topic-specific policy.
`.agents/context/lang-python.md` — Python 3.11, future annotations, type hints, synchronization and Unbound-injected APIs.
`.agents/policy/coding.md` — Naming, comments, normalization and coding conventions.
`.agents/policy/testing.md` — Test-first evidence, required coverage pairing and test maintenance rules.
`CONTRIBUTING.md` — Contributor test setup, CI coverage and appliance smoke contracts.
`.github/copilot-instructions.md` (Code Review Rules) — Shared project review rules routed from the bootstrap.
`.agents/context/codex-adapter.md` — Client-specific policy entry points.
`.agents/context/repository-intelligence.md` — Session-start policy routed from the bootstrap.
`pyproject.toml` — Python version, dependency groups, pytest collection, Ruff rules and mypy overrides.
`.github/workflows/test.yml:98` — Python CI matrix, pytest, lint/type checks and skip enforcement.
`.github/workflows/test.yml:1147` — Coverage-pairing evidence and comment-narration checks.
`.githooks/pre-commit` — Staged-file lint/type and appliance interpreter policies.
`.githooks/pre-push` — Push-time gate routing.
`scripts/agent/run-gates.sh:105` — Python gate selection and local skip checks.
`scripts/check_coverage_pairing.py` — Production/test pairing and evidence inputs enforced by CI.
`scripts/check_comment_narration.py` — Mechanical comment policy.
`.flake8` — Contributor/editor lint settings and canonical Ruff reference.
`.python-version` — Interpreter patch pin for dev and dependency builds.
`tests/skip-allowlist.txt` — Approved skips and platform-conditional integration tests.
`scripts/check_skip_allowlist.py` — Effective enforcement for skipped test cases.
`docs/misc/architecture-notes.md:367` — Proxy service, resolver, module hosting and upstream observer contracts.
`docs/misc/external-process-waits.md:57` — Daemon capture pipes and process-wait rules.
`docs/misc/config-gateway.md:212` — Proxy settings ownership and saved resolver state.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` (`pfb_dns_proxy_service`) — Generated rc script, interpreter invocation and CLI caller.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh` (`dnsbl_cache`) — Runtime file staging and resolver configuration.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` and `scripts/check_appliance_python.py` — Prescribed interpreter resolver and its enforcement.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` — Established names, module lifecycle and runtime symbols used by the shim.
`stubs/python/unboundmodule.py` and `tests/conftest.py` — Canonical injected-symbol declarations and test installation.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`parse_args`, `serve`, `main`) — Appliance entry point, async waits and CLI boundary.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` (`init_standard`, `operate`, `relay_upstream_response`) — Unbound-loaded Python source, callback signatures and runtime globals.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`install`, `uninstall`) — Compatibility names and injected symbol lifecycle.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` (`read_settings`, `server_context`) — Config ingestion and certificate handling.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (`parse`, `encode`, `rr_from_text`) and `src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` (`header`) — Protocol helpers subject to Python and input-handling conventions.
`tests/dns_proxy/conftest.py`, `tests/dns_proxy/frontend_helpers.py`, `tests/dns_proxy/dot_helpers.py` — Fixture orchestration, runtime dependency gates and helper typing.
`tests/dns_proxy/hang_guard.py` and `tests/dns_proxy/test_connection_limits.py` — Timeout, concurrency coordination and teardown rules.
`tests/dns_proxy/test_integration_unbound.py` and `tests/dns_proxy/test_unbound_clause_shape.py` — Integration selection and assertions against generated resolver configuration.
`tests/smoke/test_smoke_dns_proxy.py` and `.agents/context/smoke.md` — Appliance coverage and smoke-tier rules.
`tests/test_adr10_watcher.py` (`_Harness.wait_builds`) — Synchronization exemplar named by the Python policy.
