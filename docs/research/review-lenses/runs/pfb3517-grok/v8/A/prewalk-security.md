> Pre-walk by a quick scout. Not complete, possibly wrong, and no limit on where the reviewer looks.

Scope: `src/usr/local/pkg/pfblockerng/dns_proxy/` (checkout `pfb-3517`). Searched, not read in depth.

1. `dns_proxy/pfb_dns_proxy.py` `Frontend.handle` / `_handle` (~L330-345): wire-in entry point. Header checks, qdcount, RR-count cap (`MAX_QUERY_RRS`), `dnswire.parse` on untrusted bytes. Inventory items 1, 6. Check whether a flag-opcode path (`forward(wire)`, ~L338) lets raw client bytes through unchecked.
2. `dns_proxy/pfb_dns_proxy.py` `_chase_cname` (~L384-401): CNAME target from a planted reply is re-queried upstream with new random ID and RD. Who controls `planted` and the target name? Cache/bailiwick and amplification.
3. `dns_proxy/pfb_dns_proxy.py` `_upstream_report` (~L262-290) and `_ObserverServer.datagram_received` / `serve_observer` (~L425-456): Unix DGRAM observer socket, mode 0600 set after bind (window between bind and chmod). Check the `client` field into `ipaddress.ip_address`, `bytes.fromhex` on opts, `json.loads` depth/size. Check the `lstat`-then-`unlink` race on a replaced socket path.
4. `dns_proxy/pfb_dns_proxy.py` `create_listeners`/bind code (~L205-240): binds on `host` and port 53/DoT; `--user` drop (~L142-160, `drop_privileges`): check order, supplementary groups, and whether a failed `setuid` continues.
5. `dns_proxy/pfb_dns_proxy.py` `Frontend.udp_inflight` / `MAX_UDP_INFLIGHT` (~L86-90, ~L560-580) and `MAX_TCP_CLIENTS` / TCP accept path (~L505-550): per-client vs global limits (inventory item 5). `_forward_udp` (~L613-625) opens an upstream socket per query: descriptor exhaustion and whether the cap covers it.
6. `dns_proxy/pfb_dns_proxy.py` `_TcpUpstream` and TCP/TLS handler (~L527-550): `TCP_IDLE_TIMEOUT`, `TLS_HANDSHAKE_TIMEOUT`, `readexactly(2)` length framing; slow-loris and unbounded `writer` buffering.
7. `dns_proxy/pfb_dns_proxy.py` `_send` (~L406-425): `ValueError` path and what it returns when the module is missing. Failure-denies check (obligation 7).
8. `dns_proxy/dnswire.py` `parse`, `name` decoding with compression pointers (~L195-240, `_MAX_HOPS`) and `name_to_labels`/`encode_name` (~L148-160): pointer loops, label length, and truncated input. Inventory item 6.
9. `dns_proxy/dnswire.py` `rr_from_text` (~L340-355): text-to-wire parsing of RRs from the shim, fed by Unbound-side data (`unbound_shim.py` ~L270-282 `dnswire.rr_from_text`).
10. `dns_proxy/unbound_shim.py` `install` / `uninstall` (~L437-470): `module_dir` trust. `exec_module` runs `pfb_unbound.py` from `module_dir`, `sys.path.insert`, `os.chdir`. Who can write that directory? (obligation 4).
11. `dns_proxy/unbound_shim.py` `_registrar` / `fire_query_response` / `fire_reply_callback` (~L95-110, ~L346-370): callback exceptions are logged and swallowed; a failing callback may still send a reply (fail-open?).
12. `dns_proxy/unbound_shim.py` `_build_rrsets` (~L196-230): `owner = rr.name.lower()` keys and RRSIG coverage lookup from untrusted sections; key collisions across owners.
13. `dns_proxy/unbound_shim.py` `DnsMsg.from_message` (~L248-257): `message.flags & ~dnswire.CD` strips CD and re-applies flags from the client. Check AD/CD handling on the way back.
14. `dns_proxy/pfsense_dot.py` `server_context` (~L97-114): private key PEM written to a temp dir. Check permissions (`O_EXCL`, mode 0600 under `tempfile` 0700), cleanup, and whether `DotSettings` comes from the pfSense config (`pfsense_dot.py` ~L40-70, `binascii` and `ET.ParseError` branches: XML config parse of untrusted/partial input, and fail-open on `OSError`).
15. `dns_proxy/pfsense_dot.py` `_refuse_passphrase` (~L90): passphrase-protected key path raises, confirm no fallback to terminal prompt.
16. `dns_proxy/pfb_upstream_observer.py` `send` path (~L43-99): socket created on first use, `sendto` to fixed `SOCKET` path, `except Exception` swallow. Check for a spoof path: who can write to the socket (paired with item 3).
17. `dns_proxy/proxyv2.py` `header` (~L14-19): PROXYv2 header built from client `src`/`dst` addresses. Family/len from IP version; check IPv6-mapped and oversize paths. Forwarded to Unbound, so a client-controlled PROXY header could change Unbound's view of the client (trust boundary to `unbound` ACLs).
18. `tests/dns_proxy/test_hostile.py`: existing hostile-input tests. Check what they assert and what they skip (obligation 6).
19. `tests/dns_proxy/test_privilege_drop.py` and `test_listen_errors.py`: whether the `--user` drop and bind failure paths are actually tested.
20. `tests/dns_proxy/test_connection_limits.py`: asserts on the UDP and TCP caps. Check if it covers the per-source case or only global.
21. `tests/dns_proxy/test_dot.py` and `dot_helpers.py`: key and temp-file handling in tests vs production `server_context`.
22. `tests/dns_proxy/test_unbound_clause_shape.py`: generated Unbound config. Check that the proxy's listeners and `pythonmod` config do not expose the DoT or observer path to untrusted networks.
23. `tests/dns_proxy/test_upstream_observer.py`: observer socket send and report format, to compare with `_upstream_report` limits (`MAX_REPORT_QNAME`, `MAX_REPORT_OPTIONS`, `MAX_REPORT_OPTION_HEX`).
24. `src/usr/local/pkg/pfblockerng/pfb_unbound.py`: the module the proxy drives unchanged. Its handling of `qstate`, client IP and EDNS options from observer reports (the other end of `_upstream_report`).
25. `src/usr/local/pkg/pfblockerng/dns_proxy/__pycache__/`: a generated directory checked into the snapshot. Check whether stale `.pyc` could be loaded in place of source.
26. `AGENTS.md`, `CONTRIBUTING.md`, `.agents/` at checkout root: project rules on privilege, logging of client data, and listener defaults.

Possible defect (one line): `serve_observer` binds the socket before `chmod 0600` (~L445-448), so for a short window the socket path is reachable with umask-default mode.
