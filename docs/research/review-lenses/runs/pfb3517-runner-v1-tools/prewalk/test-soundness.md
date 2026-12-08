# Pre-walk: test-soundness

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
tests/dns_proxy/conftest.py (module_dir, booted) — Test-wide fixtures create symlinks and files, alter cwd/sys.path/stderr, and boot shipped module; check fixture lifecycle and shared process state.
tests/dns_proxy/frontend_helpers.py (FakeUnbound, FakeAuthoritative; serve helpers) — Fake server/client components and socket/thread cleanup used across frontend tests.
tests/dns_proxy/dot_helpers.py (make_certificate, free_port, dot_exchange) — OpenSSL dependency, short-lived cert validity, ephemeral port selection, TLS client behavior.
tests/dns_proxy/frontend_constants.py (LogFeed.wait_for) — Shared async/thread synchronization helper and common fixture values.
tests/dns_proxy/hang_guard.py — Autouse timeout/alarm implementation and platform/signal assumptions for every test in this directory.
tests/dns_proxy/test_frontend_e2e.py — End-to-end frontend tests, fake resolver lifecycle, listener setup, and cleanup paths.
tests/dns_proxy/test_integration_unbound.py — Tests using actual Unbound executable/config and their availability/environment assumptions.
tests/dns_proxy/test_dot.py — DoT listener/certificate behavior and generated certificate fixture consumers.
tests/dns_proxy/test_connection_limits.py — Concurrent sockets, handshakes, timing and connection teardown.
tests/dns_proxy/test_hostile.py — Malformed network inputs and socket/client helpers.
tests/dns_proxy/test_listen_errors.py — Bind failures and listener cleanup.
tests/dns_proxy/test_privilege_drop.py — UID/GID and root-dependent assumptions in isolated tests.
tests/dns_proxy/test_upstream_observer.py — Observer and proxy Unix datagram protocol tests; observer module is loaded with injected shim names.
tests/dns_proxy/test_unbound_shim.py — Unbound API stand-ins and behavior expected by shipped module and observer.
tests/dns_proxy/test_no_module.py — Proxy operation without shipped module and fake upstream setup.
tests/dns_proxy/test_safesearch.py — Fake authoritative DNS fixture answers, delay and resolver integration assumptions.
tests/dns_proxy/test_dnswire.py — DNS wire builders/parsers and expected-value helpers used by other tests.
tests/dns_proxy/test_proxyv2.py — PROXYv2 header fixture and encoded address expectations.
tests/dns_proxy/test_unbound_clause_shape.py — Config clause fixtures and textual shape assertions.
tests/conftest.py (autouse reset_pfb_globals) — Root test setup also imports shipped module and resets globals; applies alongside dns_proxy fixtures.
pyproject.toml ([tool.pytest.ini_options]) — Default suite uses pytest-xdist with -n auto; pytest collection and test ordering are parallelized.
.github/workflows/test.yml (pytest job) — CI test interpreter is matrix-derived Python 3.11 on ubuntu-latest; installs locked dev dependencies before suite.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — Real shipped module booted via symlinks in module_dir; reference for shim expectations.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py — Test stand-in definitions and boot path; compare injected API surface with Unbound runtime API.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py — Real frontend whose bind, observer, lifecycle, and forwarding behavior tests call.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py — Real pythonmod observer loaded in observer tests; callback registration and socket behavior counterpart.
src/usr/local/pkg/pfblockerng/pfb_python.sh — Shipped interpreter launcher and runtime environment around module.
tests/test_pfb_unbound.py — Existing shipped-module tests and root conftest environment.
tests/test_upstream_block.py — Existing EDE classification and logging tests that overlap observer test cases.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_unbound_python_sources, pfb_unbound_py_write_control) — Production writers for module manifest/control files the harness constructs directly.
.github/workflows/smoke-single.yml — Live VM test environment and selector setup for separately dispatched smoke tests.
