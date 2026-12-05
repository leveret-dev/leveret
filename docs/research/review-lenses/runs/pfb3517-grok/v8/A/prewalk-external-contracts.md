> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py (parse 264, encode 299, name compression 198-242, make_opt 123, rr_from_text 366) — RFC 1035/6891 codec the proxy claims to speak, including edges (pointers, EDNS OPT, text RRs).
src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py (header 12-19) — PROXY protocol v2 bytes sent in front of every upstream query.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py (bind 204-227, serve 707-757) — socket.create_server, UDP bind, dual-stack via ":" in the host, privilege drop order, SIGINT/SIGTERM.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py (drop_privileges 149-155, lookup_user 142) — pwd.getpwnam, setgroups/setgid/setuid on FreeBSD as user unbound.
src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py (read_settings 62-88, server_context 97-111) — config.xml unbound/sslcertref and tlsport, SSLContext TLS 1.2+, load_cert_chain via temp PEM files.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py (_handle_client ~516, start_tls 536, TCP length prefix 539) — DNS-over-TCP and DNS-over-TLS framing, idle timeout, asyncio StreamWriter.start_tls.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py (_forward_udp 613, _TcpUpstream 632) — upstream DNS plus a PROXYv2 header on UDP and TCP to Unbound.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py (module docstring 1-11, PKT_* 42-50, DNSMessage 259, install 437) — stand-in for Unbound pythonmod (interface.i / createResponse / mesh); chdir and builtins injection.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py (module docstring 6-21, init_standard 47, operate 70, relay_upstream_response 80) — Unbound pythonmod callbacks, AF_UNIX DGRAM JSON report, non-blocking sendto.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py (serve_observer 433-456, _upstream_report 267, relay_upstream_response 420) — other end of that Unix socket: mode 0600, relative path, JSON schema.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_service 4017-4061) — argv the rc script actually passes (daemon, pfb_python.sh, --listen, --port, --upstream, --user unbound, --dot).
src/usr/local/pkg/pfblockerng/pfblockerng.inc (12488-12490, PFB_DNS_PROXY_UNBOUND_PORT 3552) — Unbound custom options the proxy assumes: interface 127.0.0.1/::1@5353, proxy-protocol-port.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (python-script wiring ~9961-9995) — which script Unbound loads (pfb_unbound.py vs the observer) while the proxy is up.
src/usr/local/pkg/pfblockerng/pfb_unbound.py (TYPE_CHECKING unboundmodule import ~80-110, init_standard 1526, operate 7387, query_response register 1574) — real consumer of the shimmed API and of DNSMessage text the codec must round-trip.
src/usr/local/pkg/pfblockerng/pfb_python.sh — interpreter the appliance actually execs (wrapper, not a hardcoded python path).
stubs/python/unboundmodule.py — type-checker/test stand-in for the injected pythonmod names; not the runtime contract.
pyproject.toml (requires-python 10, ruff target-version 147, mypy python_version 184) — supported Python is 3.11 only.
.agents/context/lang-python.md — project rule: 3.11+, and pfb_unbound.py is stdlib only inside Unbound's loader.
.agents/policy/coding.md (version table ~16) — PHP 8.3, Python 3.11+, POSIX shell, pfSense/FreeBSD as the runtime.
.github/workflows/test.yml (pytest matrix ~98-152) — CI Python versions come from the version matrix, tests run on Linux.
.python-version — exact patch pin for the dev/CI interpreter.
tests/dns_proxy/test_dnswire.py — wire-format cases the codec is held to.
tests/dns_proxy/test_proxyv2.py — PROXYv2 header cases.
tests/dns_proxy/test_dot.py and tests/dns_proxy/dot_helpers.py — config.xml / TLS fixtures for DoT.
tests/dns_proxy/test_unbound_shim.py and tests/dns_proxy/test_unbound_clause_shape.py — shim vs the shape pfb_unbound.py expects.
tests/dns_proxy/test_upstream_observer.py — observer datagram contract.
tests/dns_proxy/test_integration_unbound.py — live Unbound on the other side of forward and proxy-protocol.
tests/dns_proxy/test_privilege_drop.py — setuid/setgid behaviour under test.
tests/dns_proxy/test_listen_errors.py — bind failure and socket semantics.
tests/dns_proxy/test_connection_limits.py — TCP client cap and upstream connection reuse.
src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py (parse_args 670, module docstring 1-43) — CLI contract the generated rc script must match, including defaults (/var/unbound, 127.0.0.1:5353, config.xml path).
src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py (shlex import, _txt_rdata/_soa_rdata 340-366) — presentation-form parser for the text RRs pfb_unbound.py hands DNSMessage.
src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py (fire_query_response 358, EdnsOpt 339, reply_info 154) — EDNS option and reply objects the observer's callback is supposed to match.
src/usr/local/pkg/pfblockerng/pfblockerng.inc (pfb_dns_proxy_listen 3977) — which addresses become --listen (loopback always added in the rc writer).
