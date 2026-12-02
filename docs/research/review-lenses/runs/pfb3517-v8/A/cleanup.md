# Focused review, lens `cleanup`, run A

Target: pfBlockerNG/pfBlockerNG#3517 at `8ce115ea7`, Python part (`src/usr/local/pkg/pfblockerng/dns_proxy/`,
`tests/dns_proxy/`). Paths below are relative to `src/usr/local/pkg/pfblockerng/dns_proxy/` (production) and
`tests/dns_proxy/` (tests) unless a longer path is given. Nothing was run; every verdict rests on reading and on
`grep` over the checkout. The pre-walk subagent ran and its list was used as a cross-check.

Reach is `n/a` for all cleanup candidates (lens rule). C17 is marked `outside lens` and carries a reach.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario / evidence | Consequence (what the author would remove, merge or shrink) | Reasoning; what would settle a suspicion |
|---|---|---|---|---|---|---|---|
| C1 | n/a | sure | `pfb_dns_proxy.py:18`, `:25-28`, `:300` (`module: ModuleType \| None`), `:323`, `:347-352`, `:687`, `:736`, `:745`, `:761`; `test_no_module.py` (317 lines); `test_integration_unbound.py:383` onward; `test_privilege_drop.py:94` | The whole `--no-module` mode has no production user. | The only launcher, `pfb_dns_proxy_service()` (`pfblockerng.inc:4061`), builds the command line `--listen … --port … --upstream … --module-dir /var/unbound --user unbound [--dot --pfsense-config …]`. `grep -- --no-module` over `src/` finds it only inside `dns_proxy/`. The PR body does not mention the mode. | Remove the flag, the `module is None` branches in `resolve()` and `serve()`, the `assert module is not None` in `_operate()`, the docstring paragraph, `test_no_module.py`, and the no-module sections of `test_integration_unbound.py` and `test_privilege_drop.py`: about 20 production lines and roughly 400 test lines. Or wire the launcher to it (see C17). | The mode implements the "pfB-DNS on, DNSBL off" row of the issue's mode table, but this PR ships the feature as a DNSBL-page checkbox whose service always boots the module. |
| C2 | n/a | sure | `pfb_dns_proxy.py:303-304`, `:309-310` (`max_udp_inflight`, `max_tcp_clients` constructor parameters) | Production seam that exists only for tests. | `serve()` (`:741`) builds `Frontend(module, upstream, args.timeout)`; only tests pass the two caps (`test_hostile.py:155`, `test_connection_limits.py:196` and 7 more, `test_no_module.py:178,205`). The same tests already `monkeypatch.setattr` module constants (`TCP_IDLE_TIMEOUT`, `TLS_HANDSHAKE_TIMEOUT`). | Drop the two parameters and the two attributes, read `MAX_UDP_INFLIGHT` / `MAX_TCP_CLIENTS` directly, and let the tests monkeypatch the constants as they do for the timeouts. About 6 lines, and one way of overriding a limit instead of two. | Obligation 4. |
| C3 | n/a | sure | `pfb_dns_proxy.py:707-712`, `:752-757` (`serve(stop=, on_ready=)`), `:765` (`main(argv)`) | Parameters that production always leaves at their default. | `main()` calls `serve(parse_args(argv))` with neither; `stop=` and `on_ready=` are passed only by tests (`test_listen_errors.py:72`, `test_dot.py:245`, `test_privilege_drop.py:98`, `test_frontend_e2e.py:493`, `test_no_module.py:259`, `test_upstream_observer.py:400`). | The author would either accept them as the test harness's entry points or drop them and have those tests use the existing subprocess helper `frontend_helpers.running_proxy`, which already waits on the "listening on" line. About 10 production lines. | Obligation 4. These are a conventional seam; filed because the lens asks for every one. |
| C4 | n/a | sure | `unbound_shim.py:424-434`, `:440-446`, `:457-459`, `:463-481` (`_Saved`, `_MISSING`, the "already installed" guard, `uninstall()`); `pfb_dns_proxy.py:111`, `:116-118`, `:123-126`, `:133-135` (`_stderr_before_boot` and the restores) | Save-and-restore of `builtins`, `sys.modules`, `sys.path` and `sys.stderr` serves no production need. | In production the process boots the module once and exits right after `shutdown()` (`serve()` `finally`, then `asyncio.run` returns and `main` returns). Restoring the interpreter state matters only when several boots share one interpreter, which is the pytest process (`test_frontend_e2e.py:504` asserts exactly that restore). | Reduce `install()` to "inject, chdir, import" and delete `uninstall()`, `_Saved`, `_MISSING` and the stderr bookkeeping: about 45 production lines. The tests would restore the state themselves (a fixture). | Obligations 4 and 5. One real effect to check before removing: `boot()` failure also calls `uninstall()`, but the process then exits with the exception. |
| C5 | n/a | sure | `unbound_shim.py:44-51` (`PKT_AA`, `PKT_TC`, `PKT_CD`, `PKT_AD`, and their rows in `_PKT_WIRE`), `:62` (`MODULE_WAIT_SUBQUERY`), `:66-70` and `__all__` (`sec_status_bogus`, `sec_status_indeterminate`, `sec_status_secure`, `sec_status_unchecked` as an injected name) | Names injected into `builtins` that the hosted module never reads. | In `pfb_unbound.py`: `PKT_AA`, `PKT_TC`, `PKT_CD`, `PKT_AD`, `sec_status_bogus`, `sec_status_secure`, `sec_status_unchecked` occur 0 times; `MODULE_WAIT_SUBQUERY` and `sec_status_indeterminate` occur only in the `TYPE_CHECKING` import (`:75`, `:107`), the code uses the literal `2`. Every `DNSMessage(...)` call passes only `PKT_QR`, `PKT_RA`, `PKT_RD` (`pfb_unbound.py:7300-7632`). | Drop 9 constants, 9 `__all__` entries and 4 `_PKT_WIRE` rows (which also removes the bare `0x0020` AD literal). About 20 lines. | Obligation 1. `sec_status_unchecked` stays as an internal default of `reply_info` only if C6 keeps `security`. |
| C6 | n/a | likely | `unbound_shim.py:128-131` (`RRSetData.rrsig_count`, `rr_ttl`), `:159` (`ns_numrrsets`, `ar_numrrsets`), `:163-165` (`rrset_count`), `:174-176` (`query_info.qname`), `:187-189` (`qclass_str`), `:261-271` (`DNSMessage.default_ttl`, `.question`, `.additional`), `:292-294` (`ReplyAddr.port`), `:322-323` (`module_env.cfg`, `.worker`), `:327` (`client_port`), `:329` (`module_qstate.query_flags`) | Fields and properties that are written or defined and never read in production. | `grep` counts in `pfb_unbound.py`: `rrsig_count` 0, `rr_ttl` 0, `ns_numrrsets` 0, `ar_numrrsets` 0, `rrset_count` 0, `.qname\b` 0, `qclass_str` 0, `default_ttl` 0, `.question` 0, `.additional` 0, `query_reply.port` 0, `.cfg` 0, `.worker` 0, `query_flags` 0. The proxy reads none of them either. `client_port` is `0` at both call sites (`pfb_dns_proxy.py:289`, `:354`). Tests read `rrset_count`, `qname`, `qclass_str`, `rrsig_count` (`test_unbound_shim.py:198-244`). | Drop the unread fields and the `client_port` and `query_flags` parameters; `_build_rrsets` loses the `rr_ttl` and `rrsig_count` bookkeeping (the RRSIG rdata must still be appended to `rr_data` or skipped, see reasoning). About 25 to 30 lines plus the tests that assert them. | Obligation 1. Marked `likely`, not `sure`: the module might reach an attribute through `getattr` or a helper I did not grep for; a search of `pfb_unbound.py` for `getattr(` with these names would settle it. The RRSIG attach branch (`:210-216`) appends to `rr_data` past `count`; whether the module ever iterates past `count` decides whether that branch has a reader at all (module loops read `rr_data[j]`, `pfb_unbound.py:3539,7264,7551`; I did not read their bounds: `assumed`). |
| C7 | n/a | likely | `unbound_shim.py:72`, `:308-316` (`ExtState`, `_MODULE_COUNT = 16`) | A 16-slot wrapper class where one slot is used. | Every access is index `MODULE_ID` (0): the module writes `qstate.ext_state[id]` with the id the proxy passes (`pfb_dns_proxy.py:324-325`). | Replace with `self.ext_state = [0]`: about 10 lines. | Obligation 5. |
| C8 | n/a | likely | `unbound_shim.py:145-151` (`RRSets.__getitem__` returning `None` past the end) | A list subclass for one behaviour; need unproven. | The module's `rrsets[0]` reads are guarded by truthiness (`pfb_unbound.py:2735-2742`), which is what the `None` serves when a reply has no rrsets; other reads are bounded by `an_numrrsets`. | Keep if the `rrsets[0]` guard on an empty reply is reached with the proxy (likely: every SERVFAIL or NODATA reply), in which case this row is fine. Filed because the class also overrides slices for no reader. | Settle by checking that `pfb_unbound.py:2735` runs for replies with zero rrsets. |
| C9 | n/a | sure | `dnswire.py:31` (`TYPE_SRV`), `:118-120` (`Message.opcode`), `:123` (`make_opt(udp_size=)`) | Unused units. | `TYPE_SRV`: only `test_dnswire.py:91`. `Message.opcode`: only `test_dnswire.py:51`; `resolve()` recomputes `(flags >> 11) & 0xF` by hand at `pfb_dns_proxy.py:337` because it runs before the parse. `udp_size`: the single caller (`pfb_dns_proxy.py:247`) never passes it. | Remove the constant, the property and the parameter: about 6 lines. | Obligation 1. |
| C10 | n/a | sure | `unbound_shim.py:29-40`, `:53-54` versus `dnswire.py:22-33`; `pfb_dns_proxy.py:86-87` | The same numbers defined two and three times. | RR types exist as `dnswire.TYPE_*` and `shim.RR_TYPE_*`; class IN as `dnswire.CLASS_IN` and `shim.RR_CLASS_IN`; rcodes are split between the proxy (`RCODE_FORMERR`, `RCODE_SERVFAIL`) and the shim (`RCODE_NOERROR`, `RCODE_NXDOMAIN`), so `resolve()` mixes `RCODE_SERVFAIL` and `shim.RCODE_NOERROR` in one expression (`:409-416`). A third copy of the Unbound names lives in `stubs/python/unboundmodule.py:79-147`, which `tests/conftest.py:16-19` injects into `builtins` the same way. | Define each number once (for example the shim's `RR_TYPE_*` assigned from `dnswire.TYPE_*`, all rcodes in one module). About 15 lines; mainly removes a place where the copies can drift. | Obligation 3. The shim and the stub are separate implementations of the same injected API (real behaviour versus recorder), so merging them is not obviously possible; only the constant tables are plainly duplicated. |
| C11 | n/a | sure | `dnswire.py:190`, `:253`, `:313-325` | Label serialisation written three times. | `encode_name()` and `_expand_rdata()` both carry `b"".join(bytes([len(label)]) + label for label in labels) + b"\x00"`; `put_name()` in `encode()` writes labels a third way. | `_expand_rdata` can call a shared labels-to-wire helper (2 lines). | Obligation 3. |
| C12 | n/a | likely | `pfb_dns_proxy.py:163-176` (`_unmapped`, the family-mismatch branch of `proxy_endpoints`), `proxyv2.py:15-16` (family-mismatch `ValueError`) | Handling for a dual-stack wildcard listener that production does not create. | The launcher passes explicit addresses only (`pfb_dns_proxy_listen()` plus `PFB_DNS_PROXY_LOOPBACK`, `pfblockerng.inc:4035-4039`). `bind()` makes TCP sockets with `socket.create_server(..., family=AF_INET6)`, which sets `IPV6_V6ONLY` when `dualstack_ipv6` is false, and a socket bound to one IPv6 address receives no IPv4 traffic. So neither an IPv4-mapped peer nor a peer of the other family can appear; after `proxy_endpoints` the `ValueError` in `proxyv2.header` is unreachable as well. | Shrink `proxy_endpoints` to the scope-id strip (about 10 lines) and drop the check in `proxyv2.header`, or keep them and state the need (`--listen ::` by hand). | Obligation 5. Settle by confirming `pfb_dns_proxy_listen()` never emits `::` or `0.0.0.0` (I read only its header comment: `assumed`). |
| C13 | n/a | suspicion | `pfsense_dot.py` whole file (114 lines), `pfb_dns_proxy.py:17`, `:680-685` (`--pfsense-config`), `dot_helpers.py`, most of `test_dot.py` | The proxy re-implements in Python what the PHP side and pfSense already do: find the Resolver's certificate, walk the CA chain, default `tlsport` to 853. | `--pfsense-config` is always given its default value (`pfblockerng.inc:4040`). The launcher is PHP running on pfSense, where the certificate lookup and CA chain helpers exist and where pfSense itself writes the Resolver's certificate and key to files for Unbound. The launcher already derives `--port` in PHP (`:4042-4043`) but leaves `tlsport` to a second parser in Python (`pfsense_dot.py:83-86`). | A smaller construction: the launcher passes `--dot-port N --dot-cert FILE --dot-key FILE`; the proxy keeps only `server_context` (about 15 lines). Removes XML parsing, base64 handling, the chain walk, the temporary directory and the `--pfsense-config` option: roughly 90 production lines and much of `dot_helpers.py`. | Obligations 3 and 5. What would settle it: whether key material on disk for the proxy's lifetime is acceptable (the present code holds it only in a temporary directory), and whether a restart-free certificate reload is planned. |
| C14 | n/a | sure | `pfb_dns_proxy.py:15`, `:678` (`--timeout`); `:11`, `:674` (`--upstream` default); `:12`, `:675-677` (`--module-dir` default); `:179-183`, `:690`, `:741` (`parse_hostport`) | Options and generality no caller uses, and one value parsed twice. | The launcher never passes `--timeout`; it always passes `--upstream 127.0.0.1:5353` and `--module-dir /var/unbound`, the defaults. `parse_hostport` accepts `[v6]:port` brackets although the upstream is always `127.0.0.1:port`; `parse_args` calls it to validate and throws the result away, `serve()` calls it again. `Frontend.__init__` repeats the `5.0` default that argparse already supplies. | Store the parsed tuple once (`type=parse_hostport` on the argument), drop the bracket handling and the duplicate default: about 8 lines. `--timeout` could go (a constant suffices) or stay as an operator knob. | Obligations 1, 3 and 5. |
| C15 | n/a | suspicion | `pfb_dns_proxy.py:104-108` (`ensure_stderr_sink`), `:84` (`LOG_DIR`) | A guard for a missing or unwritable `/var/log/pfblockerng`, which the module docstring says exists on pfSense. | The scenario is a host without the package's log directory, that is a development or CI host. On the firewall the directory exists; whether it is writable by `unbound` after the drop is the same condition the module meets inside Unbound today. | If the scenario cannot occur where the proxy runs, the function, its constant and its two tests go (about 8 production lines); if it can (directory not writable by `unbound`), keep it and say so in the docstring. | Obligation 5. Settle by checking the owner and mode of `/var/log/pfblockerng` on an installed system. |
| C16 | n/a | sure | Tests: `quiet_boot` in `test_upstream_observer.py:377` and `test_listen_errors.py:51` (identical bodies); `_Collector` in `test_hostile.py:138` and `test_no_module.py:62`; `_framed` in `test_connection_limits.py:83` and `test_no_module.py:58`; `_answers` in `test_frontend_e2e.py:54` and `test_safesearch.py:105` (and a variant at `test_integration_unbound.py:246`); `_resolve` in `test_frontend_e2e.py:49`, `test_safesearch.py:100`, `test_no_module.py:53`; `_hdr` in `test_hostile.py:41` and `test_dnswire.py:15`; the `serve(args, stop=stop, on_ready=ready.set_result)` harness block written out in 6 files (`test_listen_errors.py:69-82`, `test_dot.py:243-254`, `test_privilege_drop.py:96-103`, `test_frontend_e2e.py:493`, `test_no_module.py:259`, `test_upstream_observer.py:400`) | Test helpers copied between files although shared modules exist (`frontend_helpers.py`, `dot_helpers.py`, `conftest.py`). | Found by listing top-level names defined in more than one test file. | Move each into `frontend_helpers.py` or `conftest.py` once: removes about 80 to 100 test lines, and a fix to the harness (for example the "serve() ended before it was ready" handling that only `test_listen_errors.py:74-78` has) then reaches every user. | Obligation 3. |
| C17 | supported | likely | `pfb_dns_proxy.py:18` versus `pfblockerng.inc:4061`; spec in `pfb-issues.md:16-27`, `:87` | **Outside lens (contract).** The issue's amended owner decision makes the feature "pfB-DNS" with its own tab and a toggle independent of DNSBL, and requires that with pfB-DNS on and DNSBL off "no DNSBL decision is made" and no module is loaded. The PR body describes a `dnsbl/pfb_dns_proxy` checkbox on the DNSBL page, and the launcher never passes `--no-module`. | Proxy running while DNSBL is off (the rc script comment at `pfblockerng.inc:4049-4051` says this state is kept on purpose after an abandoned restore): the proxy still boots `pfb_unbound.py` from `/var/unbound`. | In that state the proxy makes DNSBL decisions from whatever module files are in `/var/unbound`, or fails to boot if they are gone, instead of forwarding everything as the issue's mode table says. The Python half of the mode exists (C1) and is unused. | Not probed further. Settle by reading how the PHP side treats proxy-on with DNSBL-off, and whether the PR body's "Fixes #3515" predates the 2026-10-18 amendment. |
| C18 | n/a | sure | `pfb_dns_proxy.py:1`, `:18`, `:671`; `test_no_module.py:1`; `test_integration_unbound.py:383`; `frontend_constants.py:13` (`PROTO_DIR`) | Text and names left from the prototype. | The module docstring and the argparse description name issue #3512 (the prototype) while the change fixes #3515; "pfB-DNS" appears in the Python docstrings but in no shipped setting or UI text of this PR; the shipped directory is still called `PROTO_DIR` in the tests (15 uses). | Update three docstring lines and rename one test constant. | Obligation 2. |
| C19 | n/a | suspicion | `dnswire.py:35-57` (`_TYPE_NAMES`, 21 entries) | A type-name table larger than its readers need. | Readers: the two "no reply from Unbound" warnings (`pfb_dns_proxy.py:350`, `:362`), `query_info.qtype_str` and `RRSetKey.type_str` (compared by the module against a handful of names such as `"A"`, `"AAAA"`, `"CNAME"`). | Possibly trim entries nobody compares against; saves a few lines only. Likely the author keeps it: `qtype_str` reaches the module's log rows, where a name reads better than `TYPE48`. | Settle by listing the `type_str` and `qtype_str` comparisons and log uses in `pfb_unbound.py` (16 and 6 occurrences; not read one by one). |
| C20 | n/a | sure | `pfb_dns_proxy.py:92-94` (`OBSERVER_SOCKET`) and `pfb_upstream_observer.py:41` (`SOCKET`) | One socket name in two files with only comments linking them. | The observer runs inside Unbound and cannot import the proxy, so the duplication is forced. | Nothing to remove; a one-line test asserting the two constants are equal would replace the two cross-reference comments. Check whether one exists (`test_upstream_observer.py`, not searched for this). | Obligation 3. |
| C21 | n/a | suspicion | `test_frontend_e2e.py:176` and `test_integration_unbound.py:302` (same test name `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer`) | The same behaviour asserted twice, once against a fake Unbound and once against a real one. | Both send `alias.example.` and assert the VIP answer and one `dnsbl.log` row. | Possibly intended layering (fast test plus integration test, the latter skipped without an `unbound` binary). If the integration file is always run in CI, the fake-based copy adds nothing. | Settle by checking the skip condition of `test_integration_unbound.py` and whether CI installs Unbound. |

Total: 21 candidates (20 in lens, 1 outside lens).

## 2. Inventory and verdicts

Obligations: O1 used, O2 nothing superseded, O3 exists once, O4 no test-only production code, O5 paid for by a
stated need, O6 diff holds only the change. "ok" means holds, with the reason; a C-number points at the candidate.

### `pfb_dns_proxy.py`

| Unit | Users found | Verdict |
|---|---|---|
| Module docstring | n/a | O2: C18 (issue number, "pfB-DNS"). |
| `LOG_DIR`, `ensure_stderr_sink` | `boot()`; 2 test references | O5: C15. |
| `TCP_IDLE_TIMEOUT`, `TLS_HANDSHAKE_TIMEOUT`, `MAX_QUERY_RRS`, `MAX_UDP_INFLIGHT`, `MAX_TCP_CLIENTS` | `_tcp_client`, `resolve`, `Frontend.__init__` | O1 ok (each read). The two `MAX_*` caps reach the code only as constructor defaults: C2. |
| `RCODE_FORMERR`, `RCODE_SERVFAIL` | `resolve`, `_send` | O3: C10. |
| `OBSERVER_SOCKET` | `serve()` | O3: C20. |
| `MAX_REPORT_OPTIONS`, `MAX_REPORT_OPTION_HEX`, `MAX_REPORT_QNAME`, `_is_u16`, `_upstream_report` | `relay_upstream_response` | O1 ok. O5 ok: the report crosses a process boundary (a Unix socket), and validation at a trust boundary is not something this lens removes, although the socket is 0600 and the only writer is the PR's own observer. |
| `Forward` alias | type hints | ok. |
| `boot`, `shutdown`, `_stderr_before_boot` | `serve()` | O1 ok for boot and shutdown. O4/O5: C4 for the stderr restore. |
| `DropError`, `lookup_user`, `drop_privileges` | `serve()`, `main()` | O1 ok (launcher passes `--user unbound`). O5 ok: `lookup_user` is separate so an unknown user fails before any bind, which the docstring states. |
| `_unmapped`, `proxy_endpoints` | `_tcp_client`, `_UdpServer._handle` | O5: C12. Scope-id strip: `assumed` needed (link-local listeners). |
| `parse_hostport` | `parse_args`, `serve` | O3/O5: C14. |
| `Listener`, `ListenError`, `bind`, `bind_all` | `serve()` | O1 ok. `udp=` has both values in production (plain and DoT). The `BaseException` cleanup in `bind` is ordinary resource handling. |
| `_edns_for`, `_error`, `_answer` | `resolve`, `_send`, `_chase_cname` | O1 ok. |
| `Frontend.__init__` parameters | `serve()` passes 3 of 5 | O4: C2. Default `timeout=5.0`: C14. |
| `Frontend._operate`, `resolve` | listeners | O1 ok, except the `module is None` paths: C1. |
| `Frontend._chase_cname` | `resolve` on `MODULE_RESTART_NEXT` | O1 ok: the module returns that state from its SafeSearch CNAME redirect (`pfb_unbound.py:7367-7382`). |
| `Frontend._send` | `resolve` | O1 ok. |
| `relay_upstream_response`, `serve_observer`, `_ObserverServer`, `_malformed_reported`, `_observer` | `serve()`; body states the need (upstream block detection) | O1 ok. |
| `spawn`, `_task_done`, `_tasks` | `_UdpServer` | O1 ok. |
| `serve_listeners`, `stop`, `_servers`, `_udp`, `_clients` | `serve()` | O1 ok. The returned list feeds the log line; `on_ready` is C3. |
| `_turn_away`, `tcp_overloaded`, `udp_overloaded`, `udp_inflight` | `_tcp_client`, `_UdpServer` | O1 ok; the body states the caps as a need. |
| `_tcp_client`, `_UdpServer`, `_ReplyCatcher`, `_forward_udp`, `_TcpUpstream` | listeners | O1 ok. O3: no `socketserver` or other existing equivalent in the repository (`grep` for wire or PROXY code outside `dns_proxy/` found only test stubs). |
| CLI options | launcher passes `--listen`, `--port`, `--upstream`, `--module-dir`, `--user`, `--dot`, `--pfsense-config` | `--no-module`: C1. `--timeout`, defaults, `--pfsense-config`: C13, C14. |
| `_dot_setup` | `serve()` | O1 ok. |
| `serve`, `main` | entry point | C3 for `stop`, `on_ready`, `argv`. |

### `dnswire.py`

| Unit | Users found | Verdict |
|---|---|---|
| Flag constants `QR AA TC RD RA CD` | proxy and shim | O1 ok (`TC` and `CD` only through `_PKT_WIRE` and `from_message`; `TC` goes with C5). |
| `CLASS_IN`, `TYPE_A/NS/CNAME/SOA/PTR/MX/TXT/AAAA/OPT/RRSIG` | `_NAME_LAYOUTS`, `_TEXT_RDATA`, proxy, shim | O1 ok. O3: C10. |
| `TYPE_SRV` | one test | O1: C9. |
| `_TYPE_NAMES`, `type_str` | proxy warnings, shim | C19. |
| `_NAME_LAYOUTS`, `_expand_rdata` | `parse()` | O1 ok. O5 ok: any name-bearing RFC 1035 type may arrive compressed from Unbound and must be expanded before the module's `rr_data` readers see it; the obsolete types (MD, MF, MB, MG, MR, MINFO) cost 6 table rows. |
| `WireError`, `Question`, `RR`, `Message` | everywhere | O1 ok; `Message.opcode`: C9. `Message.rcode` is read at `pfb_dns_proxy.py:368`. |
| `make_opt` | `_edns_for` | `udp_size` parameter: C9. |
| `_label_text`, `labels_to_text`, `name_to_labels`, `encode_name`, `name_from_rdata`, `_read_labels` | parse, encode, shim, `_chase_cname` | O1 ok. O3: C11. No second escaping routine found in the proxy; `pfb_unbound.py` has its own `convert_other` for rdata, which is the hosted module and is out of the change. |
| `parse`, `encode` | proxy | O1 ok. |
| `_txt_rdata`, `_soa_rdata`, `_TEXT_RDATA`, `rr_from_text` | `DNSMessage.set_return_msg` | O1 ok: the module emits exactly A, AAAA, CNAME, TXT and SOA text records (`pfb_unbound.py:7301`, `7368`, `7420`, `7453-7457`, `7501`, `7636-7645`). |

### `unbound_shim.py`

| Unit | Users found | Verdict |
|---|---|---|
| `MODULE_ID` | proxy | ok. |
| `RR_TYPE_*`, `RR_CLASS_IN`, `RCODE_*` | hosted module | O1 ok (each used in `pfb_unbound.py` code, `RR_TYPE_MX/NS/PTR/SIG/SRV/DNAME` at `:1804-1810`). O3: C10. |
| `PKT_*`, `_PKT_WIRE` | module uses QR, RA, RD | C5. |
| `MODULE_EVENT_*`, `MODULE_*` states | module and proxy | `MODULE_WAIT_SUBQUERY`: C5. `MODULE_EVENT_PASS` is read by the module (`pfb_unbound.py:7407`, `7672`) although the proxy never sends it: needed as a name, ok. |
| `sec_status_*` | module uses `insecure` only | C5. |
| `_MODULE_COUNT`, `ExtState` | `module_qstate` | C7. |
| `callbacks`, `_registrar`, five `register_inplace_cb_*` | module registers; proxy fires `reply`, `reply_servfail`, `query_response` | O1 ok for the names (the module calls all five). `reply_cache` and `reply_local` are stored and never fired, which the docstring states; nothing smaller satisfies the module's calls. |
| `_log`, `log_info`, `log_warn`, `log_err` | module and proxy | ok. |
| `storeQueryInCache`, `invalidateQueryInCache` | module calls both | ok (no-ops, stated). |
| `RRSetKey`, `RRSetData`, `RRSetEntry`, `RRSet`, `RRSets`, `reply_info`, `query_info`, `_rr_data`, `_build_rrsets`, `DnsMsg`, `DNSMessage` | module reads `rk.type_str`, `entry.data.rr_data`, `an_numrrsets`, `ttl`, `security`, `authoritative`, `flags`, `qname_str`, `qname_list`, `qtype`, `qtype_str` | Unread fields: C6. `RRSets`: C8. `from_message(fallback=)`: one caller, always passes it, ok. |
| `ReplyAddr`, `MeshReply`, `MeshInfo` | module walks `mesh_info.reply_list … .next`, reads `query_reply.addr` (`pfb_unbound.py:2696-2698`) | ok; `ReplyAddr.port`: C6. |
| `module_env` | `boot()` passes an instance; module forwards it | ok; `cfg`, `worker`: C6. |
| `module_qstate` | proxy | `client_port`, `query_flags`: C6. `no_cache_store` is written by the module, never read by the proxy: required as a settable attribute, ok. |
| `EdnsOpt`, `fire_reply_callback`, `fire_query_response` | proxy | ok. |
| `__all__` | `install()` | C5 for the unread names. |
| `_MISSING`, `_Saved`, `_saved`, `install`, `uninstall` | `boot`, `shutdown` | C4. |

### `pfb_upstream_observer.py`

| Unit | Users found | Verdict |
|---|---|---|
| `SOCKET` | `relay_upstream_response` | C20. |
| `init_standard`, `deinit`, `inform_super`, `operate` | Unbound's pythonmod calls all four by name | O1 `assumed` (rests on my knowledge that pythonmod requires these four functions; not looked up). O3: `inform_super` and the pass-through `operate` repeat the shape in `pfb_unbound.py` because the observer is a separate script: forced. |
| `relay_upstream_response`, `_sock`, `_warned` | registered callback | ok. |
| `TYPE_CHECKING` import block | type checkers | ok; mirrors `pfb_unbound.py:63-109`. |

### `pfsense_dot.py`, `proxyv2.py`

| Unit | Users found | Verdict |
|---|---|---|
| `DEFAULT_PORT`, `DotConfigError`, `DotSettings`, `_text`, `_decode`, `_ca_chain`, `read_settings`, `_refuse_passphrase`, `server_context` | `_dot_setup` | O1 ok. O3/O5: C13. |
| `proxyv2.SIGNATURE`, `_VERSION_PROXY`, `header` | `_tcp_client`, `_UdpServer._handle` | O1 ok. Family-mismatch branch: C12. |

### Tests (`tests/dns_proxy/`)

| Unit | Users found | Verdict |
|---|---|---|
| `conftest.py` fixtures (`module_dir`, `booted`, `ss_booted`, `gp_booted`, `fwd_booted`, `certificate`, `safesearch_csv`, `bypass_list`, `forwarding_ini`) | all used (the last three only by other fixtures) | O1 ok. |
| `dot_helpers.py` (9 names) | all used elsewhere | O1 ok; shrinks with C13. |
| `frontend_constants.py` (14 names) | all used | O1 ok; `PROTO_DIR`: C18. |
| `frontend_helpers.py` (20 names) | all used (private ones inside the file) | O1 ok. |
| `hang_guard.py` | 2 users | ok. |
| Per-file helpers | n/a | O3: C16. |
| `test_no_module.py`, no-module parts of two more files | n/a | C1. |
| Same-name test in two files | n/a | C21. |
| Tests asserting constants (`test_connection_limits.py:247`, `:357`: `TCP_IDLE_TIMEOUT == 30.0`, `TLS_HANDSHAKE_TIMEOUT == 10.0`) | n/a | Noted, not filed as a cleanup item: they pin the default because the behaviour tests monkeypatch it. |

### Superseded or pre-existing

| Item | Verdict |
|---|---|
| Code that did this job before the change | None in the Python scope: every file under the two directories is new. |
| `stubs/python/unboundmodule.py` (490 lines, pre-existing test stub of the same injected API) | O3: the constant tables duplicate the shim's (C10). The behaviour differs by design (recorder versus real codec). |
| `src/.../dns_proxy/__pycache__/` | Present in the checkout, not tracked (`git ls-files` shows only the 6 `.py` files): not part of the change. |
| Prototype wording (#3512, "pfB-DNS", `PROTO_DIR`) | C18. |

O6 (the diff holds only the change): every Python file in scope is new and belongs to the proxy; nothing unrelated
found. The parts that serve a mode the PR does not ship are C1.

## 3. Outside my lens, and not checked

Outside my lens:
- C17 above (the amended issue asks for an independent pfB-DNS toggle and a no-module mode; the PR ships neither on
  the PHP side as far as the launcher shows).
- `pfb_dns_proxy.py:401`: the comment says an unparseable chase reply "is a SERVFAIL, as above"; the `WireError`
  propagates to `resolve()`'s `except Exception`, which also writes a full traceback to the log for a condition
  the remote side controls. Unease about log volume only; not traced.

Not checked:
- Whether `pfb_dns_proxy_listen()` can emit a wildcard address (C12 rests on its header comment).
- The bounds of the module's `rr_data[j]` loops (C6, RRSIG branch) and any `getattr`-style access to the fields
  listed in C6.
- Unbound's pythonmod requirement for `inform_super` and `deinit` (from memory).
- PHP tests (`tests/php/DnsProxy*Test.php`), the smoke test and the UI tests: out of scope, searched only for
  `--no-module` and for a second DNS codec (none found).
- Test bodies were not read one by one for vacuous or overlapping assertions beyond the duplicate-name search; that
  belongs to the test-honesty lens.
- Nothing was executed.
