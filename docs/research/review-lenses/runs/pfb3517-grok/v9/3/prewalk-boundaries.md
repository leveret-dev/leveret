> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfb_unbound.py` (`TYPE_CHECKING` / `unboundmodule` symbols, `init_standard`, inplace callbacks) — shim must inject the same contract the real pythonmod gives the unchanged module.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py` (`inplace_cb_query_response`, `classify_upstream_block`, `_parse_ede_options`) — observer→socket→`fire_query_response` must feed the same raw upstream facts the in-Unbound callback sees.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` (`pfb_unbound_python`, `pfb_unbound_dnsbl`, `pfb_dns_proxy_*`, `PFB_DNS_PROXY_*`) — three-way family: module in Unbound vs module in proxy vs upstream observer only; rc argv and ports must stay aligned.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc` (`pfb_dns_proxy_service` ~4061) — generated start line (`--upstream`, `--module-dir`, `--user`, optional `--dot`) vs `pfb_dns_proxy.py` CLI and never passing `--no-module` on appliance.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh` (`PFB_PY_SHIPPED`, chroot copy from `dns_proxy/`) — only `pfb_upstream_observer.py` lands flat in `/var/unbound`; other proxy modules stay on disk outside the chroot layout tests expect.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — production wrapper the rc script invokes; interpreter resolution and `-u` execution boundary on FreeBSD vs Linux test seams.
`src/usr/local/pkg/pfblockerng/pfb_dnsbl_regex_rules.py` — co-imported into `--module-dir` with `pfb_unbound.py`; proxy chroot parity and re-export objects must match direct Unbound hosting.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`boot`, `fire_query_response`, `PKT_*`↔`dnswire` mapping) — replaces pythonmod for every callback path the module uses outside Unbound.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` (`relay_upstream_response`, `SOCKET`) — JSON report shape and relative socket path must match proxy `OBSERVER_SOCKET` and `relay_upstream_response` parsing.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`boot`/`shutdown`, `Frontend.relay_upstream_response`, `_answer`/`_error`) — wires shim, dnswire, upstream TCP/UDP, and observer socket in one process.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (text RR helpers comment ~337) — wire format for answers the module builds via `DNSMessage` must round-trip through proxy encoding.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` — PROXYv2 headers on upstream paths; must match what Unbound `proxy-protocol-port` / custom_options clause expect (PHP-emitted ports 5353/5354).
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` — reads pfSense `config.xml` cert/port fields the rc passes via `--pfsense-config`; boundary to Resolver SSL settings without reading `enablessl`.
`tests/dns_proxy/conftest.py` (`module_dir`, `booted`) — defines the `/var/unbound`-shaped fixture every proxy test assumes against shipped `pfb_unbound.py`.
`tests/dns_proxy/frontend_constants.py` (`SHIPPED_DIR`, `PROTO_DIR`, `INI`) — symlink layout for manifest/ini/raw feeds the module reads at `init_standard`.
`tests/dns_proxy/test_integration_unbound.py` — real Unbound + PROXYv2; end-to-end contract with upstream daemon not covered by shim-only tests.
`tests/dns_proxy/test_unbound_clause_shape.py` + `tests/php/DnsProxyResolverMoveTest.php` — Custom Options block the PHP writer emits vs what Unbound actually binds.
`tests/dns_proxy/test_no_module.py` + `test_privilege_drop.py` — `--no-module` path exercised in tests but absent from generated rc; DNSBL-off + proxy-on seam.
`tests/dns_proxy/test_upstream_observer.py` — observer registration and report relay in isolation from full proxy frontend.
`tests/dns_proxy/frontend_helpers.py` (`FakeUnbound`, `running_proxy`) — fake upstream semantics tests rely on when not using Docker Unbound.
`tests/test_dnsbl_chroot_teardown_contract.py` + `tests/shell/pfblockerng_dnsbl_cache_spec.sh` — enumerate shipped Python into chroot; `dns_proxy/` flattening rule for observer only.
`tests/test_module_fingerprint.py` (`PFB_MODULE_CODE_FILES`) — fingerprint family lists only two module files; observer/proxy not in set but still staged.
`tests/smoke/test_smoke_dns_proxy.py` — full appliance path: snapshot marker, rc, daemon, ports, toggle restore (out of Python scope but defines expected boundaries).
`tests/dns_proxy/test_dot.py` + `dot_helpers.py` — DoT server context vs pfSense cert XML doubles used in integration tests.
`tests/dns_proxy/test_proxyv2.py` — header bytes consumed by Unbound and `_TcpUpstream`/`_forward_udp`.
`tests/dns_proxy/test_dnswire.py` — shared codec assumptions between shim reply builders and `pfb_dns_proxy` frontend.
`tests/dns_proxy/test_unbound_shim.py` — documents shim behaviour against `pfb_unbound` expectations (callback order, flag translation).
`tests/dns_proxy/test_hostile.py` + `test_connection_limits.py` + `test_listen_errors.py` — edge behaviour at listen/bind and abuse limits vs platform socket APIs.
`CONTRIBUTING.md` (Python 3.11+ / stdlib-only in `pfb_unbound.py`) vs `dns_proxy/` (may use asyncio/ssl) — runtime and dependency boundaries between module and proxy.
`AGENTS.md` (`pfb_python.sh` only on appliance) — how production starts `dns_proxy/pfb_dns_proxy.py` vs bare `python3` in CI tests.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc` (`dnsbl/pfb_dns_proxy`, `pfb_dns_proxy_saved` registry) — config gateway fields the proxy integration reads/writes beside Python.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc` (`pfb_dns_proxy_ensure_running`) — apply-time restart when lists/ini change while proxy hosts the module.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc` — install/deinstall ordering with `pfb_dns_proxy_service` and snapshot restore.
`tests/dns_proxy/conftest.py` (`forwarding_ini` fixture) — `[MAIN] forwarding` gates `inplace_cb_query_response`; proxy mode must still honour forwarding-only upstream-block logging.