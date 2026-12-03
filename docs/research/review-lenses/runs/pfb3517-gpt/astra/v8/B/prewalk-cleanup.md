> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027-4061` — service invocation and the actual production options.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12194-12385` — saved settings, runtime predicate, observer selection and resolver movement.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3835-3948` — existing reply callbacks, response consumer and teardown, for comparison with the shim and observer.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — module boot and registration, for consumers of shim exports.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2729-2746` — consumers of reply fields and record representation.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:3480` — existing reply detail extraction for comparison with observer and shim.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7387` — event dispatch and qstate fields needed by existing filtering.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670-765` — CLI options, DoT setup and startup wiring against service invocation.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104-242` — boot, shutdown, privilege drop and bind helpers against production callers.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245-296` — reply builders and observer report decoding.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:297-556` — frontend state and transport paths, including constructor users.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:557-669` — protocol helpers and upstream exchange paths.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:78-191` — logging, callback and cache APIs, plus record and query state consumers.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:192-345` — conversion helpers and Unbound interface types against the filtering module.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346-463` — callback dispatch and module install/restore mechanics.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47-80` — Unbound registration entry points and other end of the report contract.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:81-263` — model fields and helper callers, including textual names and compressed RDATA.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:264-366` — wire and textual record conversion callers.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` — XML and TLS helper inputs against the settings producer.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — encoder callers and transport parameter values.
`src/usr/local/pkg/pfblockerng/pfb_unbound_include.inc` — existing Unbound integration and related settings.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — shared Python launcher used by the production service.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc` — install and removal wiring.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc` — configuration change and service application callers.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc` — ancillary proxy service/configuration references.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh` — shell lifecycle and DNSBL cleanup paths.
`src/usr/local/pkg/pfblockerng.xml` — package declarations and configuration wiring.
`src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php` — user-facing settings and mode-dependent values.
`src/usr/local/www/wizards/pfblockerng_wizard.inc` — wizard defaults alongside DNSBL settings.
`tests/dns_proxy/frontend_helpers.py` — frontend fixture variants and helpers to compare with the production bind and startup paths.
`tests/dns_proxy/frontend_constants.py` — shared fixture constants and consumers.
`tests/dns_proxy/conftest.py` — fixture dependencies, module boot and setup reuse.
`tests/dns_proxy/dot_helpers.py` — XML, certificate and free-port fixture utilities.
`tests/dns_proxy/hang_guard.py` — wait helper and its callers.
`tests/dns_proxy/test_frontend_e2e.py` — fixture consumers and startup/transport coverage.
`tests/dns_proxy/test_integration_unbound.py` — real Unbound setup versus synthetic transport fixtures.
`tests/dns_proxy/test_unbound_clause_shape.py` — resolver clause expectations on the Python/Unbound boundary.
`tests/dns_proxy/test_unbound_shim.py` — test-only shim consumers to compare with the legacy module.
`tests/test_pfb_unbound.py` — older filtering module fixtures and tests for comparison.
`tests/smoke/test_smoke_dns_proxy.py` — deployed proxy entry point and configuration coverage.
`pyproject.toml` — Python dependencies, test collection and other environment declarations.
`.agents/policy/coding.md` — project rules on implementation scope and reuse.
