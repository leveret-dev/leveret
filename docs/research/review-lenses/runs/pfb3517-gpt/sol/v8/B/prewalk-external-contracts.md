> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4027` — FreeBSD daemon invocation, pid files, executable arguments and runtime user.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:12385` — Unbound resolver lifecycle, listener movement, access controls and PROXYv2 port configuration.
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:9947` — Unbound module chain, Python section and script path.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:1526` — Real filter module initialization, callback registration and environment expectations.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:2662` — Actual consumers of Unbound query, client address and reply objects.
`src/usr/local/pkg/pfblockerng/pfb_unbound.py:7246` — SafeSearch call sites and module events through `operate`.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:95` — Unbound Python registration, cache operations, RRset/query representations and synthetic messages.
`src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:346` — Unbound reply callback arguments and emulated response dispatch, followed by importlib and builtins lifecycle.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:47` — Unbound module callbacks and Unix datagram report sender.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:433` — Observer Unix socket creation and permissions, asyncio listener startup and shutdown.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:142` — pwd, group/UID operations, IPv4 mapping, IPv6 socket/address behavior and listener binding.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245` — DNS response construction, EDNS and observer report decoding.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:327` — DNS questions, module lifecycle, reply validation and CNAME forwarding.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:515` — TCP length framing, SSL streams and asyncio transport lifecycle, followed by UDP and TCP upstream I/O.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:670` — CLI options, signal handlers, startup ordering and process exit status.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:123` — EDNS OPT record, DNS label escaping, compression and RDATA handling.
`src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:264` — DNS packet codec, RR text conversion, struct and shlex contracts.
`src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12` — HAProxy PROXY protocol v2 address families, transports and byte layout.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:39` — pfSense config.xml certificate entries, Base64 fields and CA references.
`src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:97` — OpenSSL certificate chain/key loading, temporary files and password callback.
`src/usr/local/pkg/pfblockerng/pfblockerng.sh:404` — Actual files copied flat into the Unbound chroot.
`src/usr/local/pkg/pfblockerng/pfb_python.sh` — Launcher and dependency-derived Python executable.
`src/usr/local/pkg/pfblockerng/pfblockerng_install.inc:780` — Install/upgrade service ordering and first-run state.
`src/usr/local/pkg/pfblockerng/pfblockerng_apply.inc:3480` — Apply-time service startup.
`src/usr/local/pkg/pfblockerng/pfblockerng_extra.inc:1407` — Persisted enable state and resolver snapshot format.
`src/usr/local/share/pfSense-pkg-pfBlockerNG/info.xml` — Package metadata.
`docs/misc/pfSense_versions.md` — Supported pfSense versions.
`.github/actions/read-version-matrix/action.yml` — FreeBSD major and shipped Python flavor per supported target.
`.github/workflows/test.yml:98` — CI runner and Python matrix selection.
`pyproject.toml` — Python tool constraints and test dependencies.
`tests/dns_proxy/test_integration_unbound.py` — Real Unbound subprocess, configuration and forwarding fixtures.
`tests/dns_proxy/test_unbound_clause_shape.py` — Generated Unbound configuration compared with the PHP side.
`tests/dns_proxy/test_frontend_e2e.py` — Listener and forwarding protocol coverage across local endpoints.
`tests/dns_proxy/test_dot.py` and `tests/dns_proxy/dot_helpers.py` — OpenSSL fixture tooling, SSL clients and pfSense XML fixtures.
`tests/dns_proxy/test_privilege_drop.py` and `tests/dns_proxy/test_listen_errors.py` — Process identity, platform assumptions and socket failure expectations.
`tests/dns_proxy/test_dnswire.py` and `tests/dns_proxy/test_proxyv2.py` — DNS and PROXYv2 packet examples used as format oracles.
`tests/dns_proxy/test_unbound_shim.py` and `tests/dns_proxy/test_upstream_observer.py` — Callback shape, emulated objects and observer datagram fixtures.
`tests/dns_proxy/frontend_helpers.py` and `tests/dns_proxy/hang_guard.py` — Shared subprocess, selectors and timeout facilities.
`tests/smoke/test_smoke_dns_proxy.py` — pfSense deployment-side exercise of proxy startup, listeners and resolver behavior.
`AGENTS.md`, `CONTRIBUTING.md` and `.agents/policy/testing.md` — Project constraints and intended platform-test boundaries.
