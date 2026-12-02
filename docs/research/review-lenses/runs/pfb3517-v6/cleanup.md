# Focused review, lens `cleanup`: pfBlockerNG#3517 (head 8ce115ea)

Scope: `src/usr/local/pkg/pfblockerng/dns_proxy/` (6 files) and `tests/dns_proxy/` (19 files). Paths below are
relative to those two directories unless they start with `src/`, `stubs/` or `pyproject.toml`.

Pre-walk: the scout ran and its list was used after my own search. It added no candidate I had not found; three
of its leads were wrong (`DnsMsg.from_message` has a caller at `pfb_dns_proxy.py:369`; `proxyv2.py` is imported at
`pfb_dns_proxy.py:81`; every text RR type in `dnswire.rr_from_text` is used by `pfb_unbound.py`).

Nothing was run. Reach is `n/a` for every cleanup candidate, as the lens file says; the one `outside lens`
candidate carries a reach.

The production entry point used for every "is it used" verdict is the only launcher in the checkout,
`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`:

```
pfb_python.sh -u .../dns_proxy/pfb_dns_proxy.py --listen A ... --port P --upstream 127.0.0.1:5353
    --module-dir /var/unbound --user unbound [--dot --pfsense-config /cf/conf/config.xml]
```

and, for the observer, Unbound's `python-script:` (`pfblockerng.inc:9875`).

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario / evidence | Consequence (what the author would remove, merge or shrink) | Reasoning |
|---|---|---|---|---|---|---|---|
| C1 | n/a | sure (unused), likely (intent) | `pfb_dns_proxy.py:18,25-28,300,323,347-352,687,736,745,761`; `test_no_module.py` (whole file, 317 lines); `test_integration_unbound.py:383-445` | The `--no-module` mode has no production caller. | `grep -rn "no-module\|no_module"` over `src/`, `scripts/`, `tests/smoke/` finds it only inside `dns_proxy/`. The rc command line at `pfblockerng.inc:4061` never passes it, and the PR body describes one DNSBL-page toggle whose proxy always hosts the module. | Remove the option, the `module is None` branch of `resolve()`, the `ModuleType \| None` typing and its `assert`, the two `if module is not None` guards in `serve()`, the docstring paragraph, `test_no_module.py` and the no-module block of the integration test: about 400 lines. | The mode serves "pfB-DNS on, DNSBL off", which issue #3515's amended text and #3513 describe, but this head ships no caller. See O1 for the spec side. |
| C2 | n/a | sure | `pfb_dns_proxy.py:674-685,690,741`; `parse_hostport` `179-183` | Four CLI options are always given their default value, or never given: `--timeout` (never passed), `--upstream` (always `127.0.0.1:5353`, the default), `--module-dir` (always `/var/unbound`, the default), `--pfsense-config` (always `/cf/conf/config.xml`, the default). | The single launcher above. `parse_hostport` strips `[` `]` for an IPv6 upstream that nothing passes, and runs twice on the same string (`:690` to validate, `:741` to use). | Drop `--timeout` and the three constant options, or keep them as constants; `parse_hostport` shrinks to nothing or to one call. About 25 lines plus the matching docstring lines `9-17`. | Parameters always given the same value are unused by the lens definition. Tests are their only varying callers (`--pfsense-config` in `test_dot.py`, `test_listen_errors.py`; `--upstream` and `--module-dir` in every in-process `serve()` test), which makes them test seams (obligation 4). |
| C3 | n/a | sure | `pfb_dns_proxy.py:302-304,308-310` | `Frontend.__init__` parameters `max_udp_inflight`, `max_tcp_clients` and the `timeout` default exist only for tests. | Production constructs `Frontend(module, parse_hostport(args.upstream), args.timeout)` (`:741`). Every other value comes from tests (`test_hostile.py:155`, `test_no_module.py:178,205`, `test_connection_limits.py:196-366`). | Two parameters and two attributes become the module constants `MAX_UDP_INFLIGHT` / `MAX_TCP_CLIENTS`; tests would monkeypatch the constants. About 6 lines. | Obligation 4: a seam in production code with no production user. |
| C4 | n/a | sure | `pfb_dns_proxy.py:710-711,717-718,752-757` | `serve(stop=, on_ready=)` exist only for tests. | `main()` calls `serve(parse_args(argv))` (`:767`). The six other callers are tests: `test_upstream_observer.py:400`, `test_no_module.py:259`, `test_frontend_e2e.py:493`, `test_dot.py:245`, `test_listen_errors.py:72`, `test_privilege_drop.py:98`. | Two parameters, the `on_ready` call and the `if stop is None` branch: about 8 lines and a docstring sentence. | Obligation 4. The tests could drive the child process (`running_proxy` already does) or split `serve()` at the point the tests need. |
| C5 | n/a | likely | `unbound_shim.py:424-434,440-445,457-459,463-481`; `pfb_dns_proxy.py:111,116,118,123-126,133-135` | Undoing the install (restoring `builtins`, `sys.modules`, `sys.path`, `sys.stderr`, clearing `callbacks`) has no production observer. | In production `shutdown()` runs in `serve()`'s `finally` and the process exits (`main` returns, `SystemExit`). A failed boot raises out of `asyncio.run` and the process dies with a traceback. Only in-process tests (`conftest.py:44-50`, `test_unbound_shim.py`) observe the restored state. | `_Saved`, `_MISSING`, `_saved`, `uninstall()`, the "already installed" guard, `_stderr_before_boot` and both restores: about 45 lines. `module.deinit()` stays. | Obligation 4 and 5: the need (a second install in one process) occurs only under pytest. Not `sure` because I did not check whether `module.deinit()` or interpreter exit writes to `sys.stderr` after the logger replaced it. That would settle whether the `sys.stderr` restore has a production reader. |
| C6 | n/a | sure (names), likely (AA) | `unbound_shim.py:44-45,47,49-51,67,70,382-384,388,416,419`; `pfb_dns_proxy.py:258` | Names injected for the module that the module never references, and conversion rows for them. | `pfb_unbound.py` has zero references to `PKT_AA`, `PKT_AD`, `PKT_CD`, `PKT_TC`, `sec_status_bogus`, `sec_status_secure`, and they are absent from its `TYPE_CHECKING` list (`pfb_unbound.py:66-110`). So four of the seven `_PKT_WIRE` rows can never be selected, and the `(msg.rep.flags & dnswire.AA)` term in `_answer()` is always 0 for a module-built message. | Six constants, six `__all__` entries, four `_PKT_WIRE` rows and the AA term. | `_answer()` is reached with an upstream-derived message only when the module keeps `return_msg` and changes `return_rcode` to 0, which no `pfb_unbound.py` path does; I did not read all 7,705 lines to prove it, hence `likely` for the AA term. |
| C7 | n/a | sure | `unbound_shim.py:72,129,131,148-151,159,161,163-165,174-176,187-189,214-215,224,245,261,266-268,294,310,322-323,327,329` | Shim fields that nothing in production reads. | By grep over `pfb_unbound.py` and the proxy: `RRSetData.rrsig_count` and `rr_ttl`, `reply_info.ns_numrrsets`, `ar_numrrsets`, `rrset_count`, `authoritative`, `query_info.qname`, `qclass_str`, `module_qstate.query_flags`, `client_port` / `ReplyAddr.port`, `module_env.cfg` / `worker`, `DNSMessage.default_ttl` / `question`, the 16-slot `ExtState` (only id 0 is used), the non-`int` branch of `RRSets.__getitem__`. Their only readers are `test_unbound_shim.py:198-303`. | About 30 lines of shim and the assertions that pin them. `_build_rrsets` loses its per-section counts for two sections and the RRSIG counter. | Obligation 1: values written and never read. They mirror pythonmod's surface, not what the "unchanged `pfb_unbound.py`" need requires. `reply_info.ttl`, `an_numrrsets`, `rr_data`, `count`, `type_str`, `qname_list`, `qtype_str`, `reply_list.next` are read by the module and stay. |
| C8 | n/a | sure | `dnswire.py:31,118-120,123`; `pfb_dns_proxy.py:86-87,336-337` | Unused or twice-written pieces of the codec. | `Message.opcode` has no reader, while `resolve()` recomputes `(flags >> 11) & 0xF` (`:337`). `TYPE_SRV` has no reader. `make_opt(udp_size=)` is passed only by tests (`test_dnswire.py:110`, `test_unbound_shim.py:289`). `resolve()` unpacks the header with its own `struct.unpack("!HHHHHH")` beside `dnswire._HEADER`. `_TYPE_NAMES` repeats as bare numbers the types that `TYPE_*` names twelve lines above. RCODE constants live in two modules (`RCODE_FORMERR`, `RCODE_SERVFAIL` in the proxy; `RCODE_NOERROR`, `RCODE_NXDOMAIN` in the shim). | Remove `opcode` or use it, remove `TYPE_SRV` and the `udp_size` parameter, share `_HEADER`. About 10 lines. | Obligations 1 and 3. |
| C9 | n/a | likely | `unbound_shim.py:27-70,372-422`; `stubs/python/unboundmodule.py:21-147,330-408`; `pfb_unbound.py:66-110`; `test_unbound_shim.py:20-40`; `dnswire.py:22-33` | The pythonmod surface now exists twice in the repository, and its constants three times. | The repository already has `stubs/python/unboundmodule.py` (490 lines: the same constants, `module_qstate`, `query_info`, `reply_info`, `DNSMessage`, the registrars), which `tests/conftest.py:16-19` puts on `builtins` exactly as `install()` does. The PR adds a second implementation (481 lines) and a test that parses both to keep them in step. Inside the new package, `RR_TYPE_*` / `RR_CLASS_IN` duplicate `dnswire.TYPE_*` / `CLASS_IN`. | Either the existing suite runs `pfb_unbound.py` against the real shim and the stub's behaviour is dropped to type declarations, or the shim takes its constants from one list. The parity test goes with the duplicate. | Obligation 3. The stub is not shipped to the appliance, so the shim cannot import it; that explains the copy but not the absence of a single source. Marked `likely` because I did not read the stub's class bodies. |
| C10 | n/a | sure | `pfb_dns_proxy.py:348-352` vs `360-363`; `539-540,545` vs `651-654`; `dnswire.py:190` vs `253`; `pfb_dns_proxy.py:92-94` vs `pfb_upstream_observer.py:41` | Small duplicates inside the new production code. | The "no reply from Unbound" warning plus SERVFAIL is written twice. Length-prefixed read and write is written out in the client handler and in `_TcpUpstream`. The label-encoding expression appears twice in `dnswire`. The socket name is two constants that a comment keeps in step. | One helper each; about 12 lines. The socket name cannot be shared by import (the observer is staged alone into the chroot), so that pair stays and is only noted. | Obligation 3. The first pair disappears with C1. |
| C11 | n/a | suspicion | `pfb_dns_proxy.py:95-97,263-287`; `test_upstream_observer.py:227-300` | Size and shape limits on the observer report guard a channel only the project's own observer can write to. | The socket is a 0600 Unix datagram socket in `/var/unbound`, owned by the user Unbound runs as (`serve_observer`, `:445-448`). The only writer is `pfb_upstream_observer.py:84-92`, which builds the report from Unbound's own structures. | `MAX_REPORT_OPTIONS`, `MAX_REPORT_OPTION_HEX`, `MAX_REPORT_QNAME`, `_is_u16`, the `RecursionError` catch and the `MALFORMED` table: about 20 production lines and about 75 test lines would shrink to "parse or drop". | Obligation 5: can the scenario occur where the code runs? A local process running as `unbound` could write there, so this may be deliberate hardening. Settled by the author naming the writer they defend against. |
| C12 | n/a | suspicion | `pfb_dns_proxy.py:163-176`; `104-108` | Two handled scenarios that may not occur on the appliance. | (a) `_unmapped()` and the family-mismatch branch of `proxy_endpoints()` handle IPv4-mapped IPv6 peers and a dual-stack wildcard listener. `bind()` gives each address its own family, `socket.create_server` without `dualstack_ipv6` sets `IPV6_V6ONLY`, and the PHP passes concrete addresses. (b) `ensure_stderr_sink()` handles an unwritable `/var/log/pfblockerng`, which the docstring (`:52`) says exists on pfSense. | (a) about 10 lines if PHP never passes `::` or `0.0.0.0`. (b) 6 lines if the directory is always writable by `unbound`. | (a) is settled by reading `pfb_dns_proxy_listen()` (`pfblockerng.inc:3977`) for a wildcard, and by FreeBSD's `net.inet6.ip6.v6only` for the UDP socket, which `bind()` does not set itself. (b) is settled by the directory's mode and owner on the appliance after the drop to `unbound`. I checked neither. Scope ids are stripped for link-local, which the PR body says is not served. |
| C13 | n/a | sure | `pfb_dns_proxy.py:1,18,671`; `frontend_constants.py:13`; `test_integration_unbound.py:43,188`; `test_hostile.py:38`; `unbound_shim.py:3`; file names `frontend_*.py`, class `Frontend` | Text and names left from the prototype and from the unfixed state. | The module docstring and the `argparse` description say "issue #3512" (the prototype); the change is #3515. `--no-module` is described as "pfB-DNS with DNSBL off", a product name this head does not ship. The shipped directory is named `PROTO_DIR` in the tests. Test files, the image `pfb-dns-frontend-unbound` and the container prefix `pfb-frontend-unbound-` keep the prototype's "frontend" where the feature is "DNS proxy". `test_hostile.py:38` says "the bombs below cost the unfixed code seconds". | Rename `PROTO_DIR`, correct the issue number, drop or reword the leftover phrases. A handful of lines; the `frontend_*` rename touches every test import. | Obligation 2: text that describes how things were before the change. |
| C14 | n/a | sure | `pfb_dns_proxy.py:9-19` vs `672-687` vs `713-722` | Every option is documented three times. | The module docstring lists each option with its default, the `argparse` help repeats it, and `serve()`'s docstring restates the bind, drop and boot order that lines `21-23` and `37-46` already give. | Keep `argparse` as the one option list; about 15 docstring lines go. | Obligation 3. The copies already differ in wording, and `--timeout` (C2) shows how a copy outlives its use. |
| C15 | n/a | sure | `tests/dns_proxy/*` (lines in the next column) | Test scaffolding copied between files instead of living in the helper files the PR adds. | `boot_without_log_files` six times (`test_dot.py:230`, `test_listen_errors.py:55`, `test_no_module.py:237`, `test_frontend_e2e.py:479`, `test_privilege_drop.py:74`, `test_upstream_observer.py:381`), two of them inside a fixture with the same name `quiet_boot`. The "run `serve()` in a task with `stop` and `on_ready`" harness six times (the lines listed in C4). `VIP4` five times plus `DNSBL_VIP4` (`test_integration_unbound.py:53`, `test_no_module.py:38`, `test_frontend_e2e.py:35`, `test_safesearch.py:35`, `test_dot.py:42`, `test_listen_errors.py:34`). The identical `ZONE` three times (`test_hostile.py:37`, `test_connection_limits.py:29`, `test_dot.py:43`). `_framed` twice, `_Collector` twice, `_hdr` twice, `_resolve` three times, `_answers` three times, `_upstream_blocks` twice, `_free_port` (`test_integration_unbound.py:149`) beside `dot_helpers.free_port`, `REPO` (`test_unbound_clause_shape.py:22`) beside `REPO_ROOT`. The Docker probe, image build and run-tail-remove sequence twice (`test_integration_unbound.py:173-203`, `test_unbound_clause_shape.py:80-104`), with the second file importing the private `_docker` from the first test module. `dot_helpers.open_dot` repeats the first half of `dot_exchange`; `tcp_concurrent.read_reply` repeats `tcp_exchange`. | One fixture and one harness in `conftest.py`, constants in `frontend_constants.py`, Docker helpers in a helper module: roughly 150 to 200 lines. | Obligation 3. I compared signatures and the bodies shown above, not every copy line by line, so two copies may differ in a way I did not see. `127.0.0.5` and `127.0.0.6` also carry two names each (`BYPASSED_CLIENT` / `FILTERED_CLIENT` in `frontend_constants.py:49-50`, `ALLOWED_CLIENT` / `ALLOWED_CLIENT_TCP` in `test_integration_unbound.py:50-51`). |
| C16 | n/a | likely | `hang_guard.py` (31 lines); `conftest.py:15`; `test_hostile.py:244-258`; `pyproject.toml:78,126` | A hand-written per-test alarm duplicates `pytest-timeout`, which the project already pins. | `pytest-timeout==2.4.0` is in the `smoke` dependency group and its `timeout` marker is registered at `pyproject.toml:126`. `hang_guard.py` reimplements it with `SIGALRM` and an environment variable, and `test_hostile.py:244` adds a subprocess test of the alarm itself. Socket waits already carry `WATCHDOG`. | Remove the file, its import and its self-test (about 50 lines); add the pinned plugin to the unit test group. | Obligation 3. `likely` because the plugin is installed "in the smoke env only" (the marker comment), so the author may have avoided a dependency on purpose; "standard library only" is stated for the proxy, not for its tests. |
| O1 (outside lens) | supported | likely | `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4040-4061,9873-9875`; spec `pfb-issues.md:16-27,86-87` | The amended issue text asks for a pfB-DNS toggle independent of DNSBL, with a mode "pfB-DNS on, DNSBL off: clients resolve through the proxy, no DNSBL decision, Unbound loads no module". At this head nothing passes `--no-module`, and the PR body says the checkbox sits on the DNSBL page and that disabling DNSBL restores the Resolver. | An operator turns the proxy on and DNSBL off. | Per the issue's acceptance line the proxy should keep serving without the module. Per the PR the Resolver is restored and the proxy stops, so that mode does not exist, and the Python side carries a mode (C1) with no way to reach it. | I read the PHP only around the service command and the module gating. Settled by reading `pfb_dns_proxy_resolver()` and the DNSBL-off path, and by which of the two texts (issue amendment of 2026-10-18 or PR body) is current. |

## 2. Inventory

Verdict columns are the six obligations: 1 used, 2 nothing superseded, 3 exists once, 4 no test-only seam,
5 need stated, 6 only the change. `ok` = holds, with the reason in the last column; `C<n>` = candidate;
`asm` = assumed, with the assumption named. Rows marked **2nd** had the second look.

### `pfb_dns_proxy.py`

| Unit | 1 | 2 | 3 | 4 | 5 | 6 | Reason / users |
|---|---|---|---|---|---|---|---|
| module docstring, option list | ok | C13 | C14 | ok | ok | ok | Describes the code as read; issue number and "pfB-DNS" are leftovers. |
| constants `LOG_DIR` … `MAX_REPORT_QNAME`, `Forward` | ok | ok | C10 (`OBSERVER_SOCKET`), C8 (RCODE) | ok | C11 (three `MAX_REPORT_*`) | ok | Each read in this file. **2nd** |
| `ensure_stderr_sink` | ok | ok | ok | C12 | C12 | ok | Called by `boot()` `:117`; scenario may not occur on pfSense. **2nd** |
| `boot`, `shutdown`, `_stderr_before_boot` | ok | ok | ok | C5 | C5 | ok | `serve()` `:736,762`. **2nd** |
| `DropError`, `lookup_user`, `drop_privileges` | ok | ok | ok | ok | ok | ok | `--user unbound` is passed in production; PR body states the drop. |
| `_unmapped`, `proxy_endpoints` | ok | ok | ok | ok | C12 | ok | `:530,578`. **2nd** |
| `parse_hostport` | C2 | ok | ok | ok | C2 | ok | `:690,741`. |
| `Listener`, `ListenError`, `bind`, `bind_all` | ok | ok | ok | ok | ok | ok | `serve()` `:729,733`; PR body: "an address that cannot be bound is skipped". `udp=` takes both values in production. **2nd** |
| `_edns_for`, `_error`, `_answer` | ok | ok | ok | ok | C6 (AA term) | ok | `resolve`, `_send`, `_chase_cname`. **2nd** |
| `_is_u16`, `_upstream_report` | ok | ok | ok | ok | C11 | ok | `relay_upstream_response` `:425`. |
| `Frontend.__init__` | C3 | ok | ok | C3 | ok | ok | |
| `Frontend._operate`, `resolve` | ok | ok | C10 | ok | C1 (`module is None`) | ok | Called from `_tcp_client`, `_UdpServer._handle`. **2nd** |
| `Frontend._chase_cname` | ok | ok | ok | ok | ok | ok | `pfb_unbound.py` returns `MODULE_RESTART_NEXT` (4 references); SafeSearch CNAME is an existing feature. **2nd** |
| `Frontend._send` | ok | ok | ok | ok | ok | ok | Fires the module's reply callbacks, which the module registers. |
| `relay_upstream_response`, `serve_observer`, `_ObserverServer` | ok | ok | ok | ok | ok | ok | PR body "Upstream block detection (EDE)". `_ObserverServer` and `_ReplyCatcher` do different jobs; not mergeable. **2nd** |
| `spawn`, `_task_done` | ok | ok | ok | ok | ok | ok | `_UdpServer.datagram_received` `:573`. |
| `serve_listeners`, `stop`, `_turn_away`, `_tcp_client` | ok | ok | C10 (framing) | ok | ok | ok | Caps and handshake timeout are stated in the PR body. |
| `_UdpServer`, `_ReplyCatcher`, `_forward_udp`, `_TcpUpstream` | ok | ok | C10 (framing) | ok | ok | ok | |
| `parse_args` and its options | C1, C2 | ok | C14 | C2 | C1 | ok | |
| `_dot_setup` | ok | ok | ok | ok | ok | ok | PR body: "A DoT configuration error keeps the plain listeners up". |
| `serve` | ok | ok | C14 | C4 | ok | ok | |
| `main`, `__main__` guard | ok | ok | ok | ok | ok | ok | The launcher. |

### `dnswire.py`

| Unit | 1 | 3 | 5 | Reason / users |
|---|---|---|---|---|
| flag constants `QR` … `CD` | ok | ok | ok | `TC` only through `_PKT_WIRE` (C6). |
| `CLASS_IN`, `TYPE_*` | C8 (`TYPE_SRV`) | C9 | ok | Others read in `_NAME_LAYOUTS`, `_TEXT_RDATA`, the proxy and the shim. |
| `_TYPE_NAMES`, `type_str` | ok | C8 | ok | Module reads `qtype_str` and `rk.type_str`. **2nd** |
| `_NAME_LAYOUTS`, `_expand_rdata` | ok | ok | asm | Expands compressed names in upstream replies before the module reads `rr_data`. Assumed: the module compares CNAME rdata as uncompressed bytes (I read only that `rr_data` has 4 references). The MD/MF/MB/MG/MR/MINFO rows are obsolete types kept for RFC 1035 completeness. **2nd** |
| `WireError`, limits, `_read_labels` | ok | ok | ok | `parse`, `name_from_rdata`. |
| `Question`, `RR`, `Message` | C8 (`opcode`) | ok | ok | |
| `make_opt` | C8 (`udp_size`) | ok | ok | `_edns_for`. |
| `_label_text`, `labels_to_text`, `name_to_labels`, `encode_name`, `name_from_rdata` | ok | C10 | ok | `encode_name` is not a duplicate of `name_to_labels`; it calls it. |
| `parse`, `encode` | ok | ok | ok | The proxy and the shim. |
| `_txt_rdata`, `_soa_rdata`, `_TEXT_RDATA`, `rr_from_text` | ok | ok | ok | `pfb_unbound.py:7301,7368,7420,7501` hand A, AAAA, CNAME, SOA and TXT as text. **2nd** |

### `unbound_shim.py`

| Unit | 1 | 3 | 4 | 5 | Reason / users |
|---|---|---|---|---|---|
| constants `27-70` | C6 | C9 | ok | ok | The rest are referenced by `pfb_unbound.py` (counts taken per name). `MODULE_EVENT_PASS` and `MODULE_WAIT_SUBQUERY` are never produced by the proxy but the module names them, so they must resolve. **2nd** |
| `_MODULE_COUNT`, `ExtState` | C7 | ok | ok | C7 | |
| `callbacks`, `_registrar`, five `register_*` | ok | ok | ok | ok | The module registers all five kinds; `reply_cache` and `reply_local` are stored and never fired, which the docstring states. They must exist for `init_standard()` to pass. **2nd** |
| `_log`, `log_info`, `log_warn`, `log_err` | ok | ok | ok | ok | Injected API and the proxy's own logging. |
| `storeQueryInCache`, `invalidateQueryInCache` | ok | ok | ok | ok | Three module references each. |
| `RRSetKey`, `RRSetData`, `RRSetEntry`, `RRSet`, `RRSets` | C7 | C9 | ok | ok | |
| `reply_info`, `query_info` | C7 | C9 | ok | ok | |
| `_rr_data`, `_build_rrsets` | C7 (counts, RRSIG counter) | ok | ok | ok | RRSIG grouping is needed for a reply to a DO query. |
| `DnsMsg`, `from_message` | ok | ok | ok | ok | `pfb_dns_proxy.py:291,369,402`. **2nd** |
| `DNSMessage` | C7 | C9 | ok | ok | |
| `ReplyAddr`, `MeshReply`, `MeshInfo`, `module_env`, `module_qstate`, `EdnsOpt` | C7 | C9 | ok | ok | `reply_list.next` is read at `pfb_unbound.py:2698`. |
| `fire_reply_callback`, `fire_query_response` | ok | ok | ok | ok | `_send`, `relay_upstream_response`. |
| `__all__` | C6 | C9 | ok | ok | |
| `_MISSING`, `_Saved`, `_saved`, `install`, `uninstall` | ok | ok | C5 | C5 | `install` is needed; the undo is the candidate. **2nd** |

### `pfb_upstream_observer.py`, `pfsense_dot.py`, `proxyv2.py`

| Unit | Verdict | Reason / users |
|---|---|---|
| observer `init_standard`, `deinit`, `inform_super`, `operate` | ok on all six, `asm` for 5 | The four functions pythonmod requires of a script. Assumed from memory of Unbound's pythonmod, not looked up: a script without `inform_super` fails to load. **2nd** |
| observer `relay_upstream_response`, `_sock`, `_warned`, `SOCKET` | ok; C10 for `SOCKET` | Registered at `:55`. |
| observer `TYPE_CHECKING` imports | ok | Each name is used in the file. |
| `pfsense_dot.DEFAULT_PORT`, `DotConfigError`, `DotSettings`, `_text`, `_decode` | ok | `read_settings`. |
| `pfsense_dot._ca_chain` | ok | The docstring states that Unbound is given the certificate followed by its CA chain. The loop guard is three tokens. **2nd** |
| `pfsense_dot.read_settings`, `_refuse_passphrase`, `server_context` | ok | `_dot_setup`. PR body: "A key with a passphrase is refused instead of prompting". |
| `proxyv2.SIGNATURE`, `_VERSION_PROXY`, `header` | ok | `pfb_dns_proxy.py:531,580`. The family check in `header()` repeats what `proxy_endpoints()` guarantees; two lines, not filed. |

### `tests/dns_proxy/`

| File | Verdict | Reason |
|---|---|---|
| `conftest.py` | C15, C16 | `ss_booted`, `gp_booted`, `fwd_booted` are pass-through fixtures; `usefixtures` would do, three small fixtures. |
| `dot_helpers.py` | C15 | `open_dot` vs `dot_exchange`; `free_port` vs `_free_port`. |
| `frontend_constants.py` | C13 (`PROTO_DIR`), C15 | |
| `frontend_helpers.py` | C15 | `_bind_strict` is a strict test-side variant of `bind_all`; each helper has test callers. |
| `hang_guard.py` | C16 | |
| `test_no_module.py` | C1, C15 | |
| `test_integration_unbound.py` | C1 (`383-445`), C13, C15 | |
| `test_unbound_clause_shape.py` | C15 | Tests the PHP-built clause from the Python directory; it reads `tests/php/DnsProxyResolverMoveTest.php`. |
| `test_unbound_shim.py` | C7, C9 | Pins the unread shim fields and the stub parity. |
| `test_upstream_observer.py` | C11, C15 | |
| `test_hostile.py` | C13, C15, C16 | The alarm self-test sits in the "hostile input" file. |
| `test_connection_limits.py`, `test_dot.py`, `test_frontend_e2e.py`, `test_listen_errors.py`, `test_privilege_drop.py`, `test_safesearch.py` | C15 | |
| `test_dnswire.py`, `test_proxyv2.py` | ok / C15 (`_hdr`) | `test_proxyv2.py` keeps its own `SIGNATURE` as an independent oracle; not a duplicate to merge. |

### Pre-existing code that did the same job, or describes the state before the change

| Item | Verdict | Reason |
|---|---|---|
| `stubs/python/unboundmodule.py` | C9 | Second implementation of the same surface. |
| `tests/conftest.py:16-19` (stub onto `builtins`) | C9 | Same technique as `install()`. |
| `pfb_unbound.py` | ok | Unchanged by design; nothing in it is superseded. |
| `pyproject.toml` `pytest-timeout` | C16 | |
| Earlier proxy code (prototype #3512) | not present in the checkout | Only its text survives (C13). |

## 3. Outside my lens

- `test_integration_unbound.py:50-51`: `ALLOWED_CLIENT` is the same address as `BYPASSED_CLIENT` (`127.0.0.5`); a test that combines the Group Policy fixture with the access-control clients could pass for the wrong reason. Not traced.
- `test_integration_unbound.py:3`, `test_unbound_clause_shape.py:7`: a missing Docker daemon is a failure, and `pyproject.toml:102` collects `tests/`, so a plain `pytest` on a machine without Docker fails in this directory.
- `pfb_dns_proxy.py:605`: the UDP reply is matched on the 2-byte id only; the socket is connected, so only the upstream address can answer. Unease, no mechanism.

## 4. Not checked

- The bodies of the test functions. For the 14 `test_*.py` files I read the helper files whole, every definition line, and the sections quoted above, not each test body. Overlap between test scenarios (the scout's lead 17, for example `test_frontend_e2e.py` against `test_integration_unbound.py`) is unexamined.
- The PHP side beyond `pfb_dns_proxy_service()` and the two module-gating lines; this limits O1 and C12(a).
- `pfb_unbound.py` was searched by name, not read. "The module never reads field X" rests on grep for the attribute name; a `getattr` with a computed name would escape it.
- `stubs/python/unboundmodule.py` class bodies (C9).
- The appliance's ownership and mode of `/var/log/pfblockerng`, and FreeBSD's `v6only` default (C12).
- Unbound's pythonmod requirements for a script were taken from memory, not looked up.
- Nothing was executed.
