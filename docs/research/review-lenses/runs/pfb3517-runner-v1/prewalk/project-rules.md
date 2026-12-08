# Pre-walk: project-rules

> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_resolver, config lock, module gating, runtime predicates) — central lifecycle and config-rule consumers around the new frontend.
src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc (PfbConfig field registration and DNSBL save) — config gateway rules and persistence path paired with the feature.
src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc (apply convergence, DNS redirect) — apply and redirect consumers sharing proxy state.
src/usr/local/pkg/pfblockerng/pfblockerng_install.inc (uninstall/restore/service handling) — lifecycle accompaniment rules.
src/usr/local/pkg/pfblockerng/pfblockerng.sh (deployment/chroot packaging) — ships proxy module files into runtime, relevant to package file conventions.
src/usr/local/pkg/pfblockerng.xml (service registration) — service declaration accompanying the daemon.
src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php — setting checkbox/help text and save surface for UI-specific rules.
src/usr/local/www/pfblockerng/pfblockerng.php — main UI/config consumers that may render or update DNSBL settings.
src/usr/local/pkg/pfblockerng/pfb_unbound.py — established Unbound module contract and existing DNSBL behavior the proxy/module-host mode shares.
tests/php/ — PHP tests for PfbConfig, resolver snapshots, lifecycle and apply paths not in this diff.
tests/smoke/test_smoke_dns_proxy.py — live appliance coverage for moved Resolver, restore, listener/service behavior.
tests/smoke/test_dns_redirect.py — existing DNS Redirect behavior and UI/runtime assumptions paired with redirect changes.
tests/smoke/ui/ — reachable UI render or functional coverage for the new DNSBL setting.
.agents/policy/coding.md — naming, config storage, comments and language rules applying to added production files.
.agents/context/lang-python.md — Python-specific conventions for the new proxy modules and tests.
.agents/context/lang-php.md — PHP conventions for the adjacent integration points.
.agents/policy/testing.md — required tests and evidence rules for added test files and behavior.
docs/misc/config-gateway.md — PfbConfig registration and read/write rules referenced by AGENTS.md.
.github/workflows/test.yml — enforced lint, type, unit, smoke and UI checks relevant to these additions.
pyproject.toml — Ruff, mypy and pytest settings applied to the new Python modules and tests.
. ruff.toml — [not present;]
