> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`Frontend.resolve`, ~327–382), untrusted client DNS on UDP/TCP/DoT: header gates, opcode bypass to raw forward, module operate, upstream relay.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`_tcp_client`, ~537–540), TCP length-prefixed reads: what bounds `size` before `readexactly`.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`_UdpServer`, `_forward_udp`, ~565–629), per-query UDP upstream sockets and inflight cap as shared resource cost.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`_upstream_report`, `relay_upstream_response`, ~267–431), JSON/datagram from observer socket into module callback inputs.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`serve_observer`, ~433–448), Unix socket path in `--module-dir`: create, replace, mode 0600, non-socket at path.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`boot`, `drop_privileges`, `serve`, ~114–751), bind-as-root then `--user`, order of module load vs listener exposure.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py` (`parse_args`, `parse_hostport`, ~670–692), CLI-controlled listen/upstream/module-dir if not only the rc script invokes it.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py` (`parse`, `_read_labels`, ~200–293), DNS wire decoder assumptions (counts, compression hops, name length).
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py` (`header`, ~12–18), client address fed into Unbound PROXY-protocol trust surface.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py` (`read_settings`, `server_context`, ~62–114), `config.xml` and PEM key material from the environment into TLS server context.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`install`, ~437–460), `chdir`, `sys.path`, `exec_module` on `module_dir/pfb_unbound.py`, builtins injection.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (`fire_query_response`, `fire_reply_callback`, ~346–367), restricted module callbacks driven by proxy-constructed state.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py` (`relay_upstream_response`, ~80–99), JSON reports of upstream responses sent to `pfb_upstream.sock`.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/pfb_unbound.py` (`inplace_cb_query_response`, ~3918–3945), upstream-block classification on observer-synthesized qstate (EDE, flags).
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/pfb_unbound.py` (`operate` / query handling via module path), client qnames and client_ip from proxy shim into DNSBL decision logic.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/pfb_dnsbl_regex_rules.py`, regex and list data the module loads from chroot files (ReDoS / interpreter boundary alongside proxy queries).
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/pfblockerng.inc` (`pfb_dns_proxy_service`, ~4027–4061), production argv: listen addresses, `--user unbound`, DoT, fixed upstream/module-dir.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/pfblockerng.inc` (`pfb_dns_proxy_resolver_locked`, ~12488–12493), Unbound `proxy-protocol-port` and `access-control` networks paired with PROXYv2 client identity.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/pfblockerng.inc` (`pfb_dns_proxy_listen`, ~3977–4013), which interfaces the proxy binds and exposes to LAN clients.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/pfblockerng.inc` (`pfb_unbound_python`, ~12520–12550), split: proxy hosts `pfb_unbound.py`, Unbound runs observer only.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/pfb_python.sh`, wrapper that starts the proxy process (privilege context at launch).
`scratchpad/pfb-3517/tests/dns_proxy/test_hostile.py`, hostile wire shapes and bounded-time expectations for parser/flood paths.
`scratchpad/pfb-3517/tests/dns_proxy/test_upstream_observer.py`, caps on observer JSON fields (`MAX_REPORT_*`) and malformed-report handling.
`scratchpad/pfb-3517/tests/dns_proxy/test_connection_limits.py`, TCP/DoT client cap and handshake timeout as DoS controls.
`scratchpad/pfb-3517/tests/dns_proxy/test_privilege_drop.py`, failure modes for `--user` and early exit before serve.
`scratchpad/pfb-3517/tests/dns_proxy/test_dnswire.py`, wire codec security-relevant edge cases the frontend relies on.
`scratchpad/pfb-3517/tests/dns_proxy/test_proxyv2.py`, PROXY header builder used on every forward.
`scratchpad/pfb-3517/tests/dns_proxy/test_dot.py`, DoT listener TLS configuration behavior.
`scratchpad/pfb-3517/tests/dns_proxy/test_no_module.py`, forwarding-only mode without observer socket or module (different trust boundary).
`scratchpad/pfb-3517/tests/test_dnsbl_chroot_teardown_contract.py`, observer copied into Unbound chroot with module artifacts.
`scratchpad/pfb-3517/AGENTS.md` and `scratchpad/pfb-3517/CONTRIBUTING.md`, project constraints the brief names for written rules.
`scratchpad/pfb-3517/tests/dns_proxy/frontend_helpers.py` (and `frontend_constants.py`, `dot_helpers.py`, `conftest.py`, `hang_guard.py`), large test harness—the reviewer can skip unless tracing a test-only fake upstream.
`scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/__pycache__/`, generated bytecode—not source for review.

Likely defect: a TCP/DoT client can send a 16-bit length up to 65535 and `_tcp_client` / `_TcpUpstream` call `readexactly(size)` with no smaller cap, so each of up to 128 concurrent connections may allocate a large buffer (memory pressure from anyone who can reach the listener).