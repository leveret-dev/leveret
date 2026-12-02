# Lens `local-logic`, run B — pfBlockerNG#3517 (Python part)

Paths: `P/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `M` = `src/usr/local/pkg/pfblockerng/pfb_unbound.py`,
`T/` = `tests/dns_proxy/`. Nothing was run except two one-line Python checks (noted). Pre-walk subagent ran and its
list was used as a cross-check (C6, C17, C18, C24 overlap with it; its item 10 is not a defect: Python's
`ipaddress.ip_address` accepts `fe80::1%em0`, checked).

## 1. Candidates

| # | Reach | Conf. | Where | What is wrong / scenario / consequence / reasoning |
|---|---|---|---|---|
| C1 | default | sure | `P/pfb_dns_proxy.py:643-658` | `_TcpUpstream.__call__` retries on **any** failure of a reused connection, not only "Unbound closed it while idle" as the comment says. Scenario: TCP/DoT client sends a 2nd query on its connection; Unbound is slow (reply after `timeout`). `TimeoutError` → `close()` → `reused` is True → loop reopens, re-sends, waits a second full timeout. Consequence: client waits 2×timeout (10 s) before SERVFAIL, Unbound gets the query twice, the connection's later queries queue behind it. Only an EOF/reset before any reply byte should retry. |
| C2 | supported | likely | `P/pfb_dns_proxy.py:368-376, 393-404` | `qstate.return_rcode` set from the first forward (`base_rcode`) survives the CNAME chase. Scenario: SafeSearch CNAME entry with no baked address (`nobaked` shape), Unbound answers the original name SERVFAIL/REFUSED (rcode 2/5 → `return_rcode`=2/5), module plants CNAME and asks restart (`M:7366-7383` does not reset rcode), chase finds no address, `_safesearch_baked_fallback` returns False (`M:7295-7297`), module finishes with the lone CNAME and the stale rcode. `_send` sees rcode≠0 → bare error. Consequence: client gets SERVFAIL/REFUSED where Unbound's restarted iterator would give NOERROR + lone CNAME. `_chase_cname` should reset `return_rcode` as the iterator does. Test `test_no_chased_address_and_no_baked_address...` covers only rcode 0. |
| C3 | supported | likely | `P/pfb_dns_proxy.py:399-402, 256-260`; `P/dnswire.py:299-334` | (a) The chase reply's TC bit and rcode are ignored and there is no TCP retry: a UDP chase answer that Unbound truncated has empty answers → treated as "no address" → baked fallback (or lone CNAME) although the target resolves. (b) Replies the proxy builds (`_answer`: planted CNAME + chased answers, block answers) are never size-limited or TC-marked; the chase always advertises 1232 when the client has an OPT, whatever size the client advertised, and with no OPT the chase answer may be up to 512 and the CNAME is added on top. Consequence: a UDP client can be sent a datagram larger than it advertised (512 without EDNS), without TC. Settle: SafeSearch target with a large A/AAAA set, client without EDNS. |
| C4 | supported | sure | `P/pfb_dns_proxy.py:337-338` | Non-QUERY opcode path returns `await forward(wire)` raw. When Unbound is silent it returns None: UDP client gets nothing, TCP client gets no frame for that query, no log line; every other path turns silence into SERVFAIL plus a warning. Scenario: NOTIFY/UPDATE/STATUS while Unbound restarts. Consequence: client waits for its own timeout; behaviour differs from the documented "silence is a SERVFAIL". |
| C5 | default | sure | `P/pfb_dns_proxy.py:350, 362, 378` | "no reply from Unbound" is logged once **per query**, and an unparseable upstream reply logs a full multi-line traceback per query (`log_err(traceback.format_exc())`). The caps log once per burst; these do not. Scenario: Unbound down or restarting (every pfSense resolver reload) under normal query load. Consequence: one stderr line (or traceback) per client query into the daemon log for the whole outage. |
| C6 | supported | sure | `P/pfb_dns_proxy.py:179-183` | `parse_hostport("::1")` returns `(":", 1)` (checked: `"::1".rpartition(":")` = `(":", ":", "1")`); `"2001:db8::5353"` → host `2001:db8:` port 5353. No address validation, so `--upstream` with an unbracketed IPv6 passes `parse_args` and every forward fails later. Consequence: proxy starts, listens, and answers SERVFAIL to everything, with only per-query "no reply" warnings. Also `port.isdigit()` accepts non-ASCII digits. |
| C7 | default | likely | `P/dnswire.py:35-57, 85`; `P/unbound_shim.py:183-189` | `type_str` knows 21 types; everything else is `TYPE<n>`. Unbound's `qtype_str`/`rk.type_str` give the mnemonic (NAPTR, CAA, HINFO, TLSA, SSHFP, SPF, LOC, URI, CDS, ZONEMD, AXFR...). `qclass_str` is `CLASS3` where Unbound says `CH`. Scenario: client asks CAA or NAPTR. Consequence: the module's `dns_reply.log` / `dnsbl.log` type columns (`M:2720-2743`, `3501-3505`) read `TYPE257` instead of `CAA`; anything in the module or the GUI that keys on the type text sees a different value than under Unbound. Rests on memory of Unbound's names for these types. |
| C8 | hostile | suspicion | `P/dnswire.py:131-144`; `P/unbound_shim.py:168-181` | `qname_str` is built with `\.`, `\\`, `\DDD` escapes; Unbound's `qname_str` (`dname_str`) replaces such bytes with `?` (memory). The module splits and suffix-matches on `.` (`iter_domain_suffixes`, `q_name.split(".")`). Scenario: one wire label `x.blocked` under `example` → module sees `x\.blocked.example`, whose suffix list contains `blocked.example` → blocked (or whitelisted) as if it were a subdomain; log shows the escaped form. Consequence: verdict and log text for names with unusual bytes differ from Unbound's. Settle: read `dname_str` in the Unbound version pfSense ships. |
| C9 | supported | likely | `P/pfb_dns_proxy.py:95, 277, 285, 424-430` | An observer report with more than 8 EDNS options (or one option over 4 KiB) is rejected whole instead of being truncated, so an upstream block carried in it (EDE 15/17, or NXRA which needs no option at all) is not logged; the in-Unbound module has no such cap. It is also reported as "malformed", which uses up the one-time warning, so later really malformed reports are silent. Scenario: upstream reply with cookie + NSID + padding + several EDEs + others. |
| C10 | supported | likely | `P/pfb_dns_proxy.py:149-157` vs module docstring `:21-23` | `drop_privileges` calls `os.setgroups([])`; the docstring says supplementary groups "are set to NAME's". Scenario: `--user unbound` where a log directory or file is reachable only through a supplementary group. Consequence: the module cannot write there after the drop. Second branch: started as non-root with `--user <self>`, `setgroups` fails EPERM → exit 1, although the docstring says becoming the user the process already is "works" (true for root only). |
| C11 | supported | likely | `P/pfb_dns_proxy.py:220-225` | `reason = os.strerror(exc.errno)` is applied to `socket.gaierror`, whose errno is an EAI_* code, not an errno. Scenario: `--listen` value that does not resolve (typo, stale hostname). Consequence: the skip line reads "Unknown error -2" on Linux and a wrong errno text on FreeBSD (EAI_NONAME is 8 → "Exec format error"), hiding the reason. |
| C12 | latent | suspicion | `P/pfb_dns_proxy.py:210-219` | `socket.create_server` sets IPV6_V6ONLY=1 on the TCP socket; the UDP socket is a plain `socket.socket` with the system default. Where the default is dual-stack (Linux; FreeBSD with `net.inet6.ip6.v6only=0`), `--listen 0.0.0.0 --listen ::` fails the UDP bind of `::` with EADDRINUSE and the whole `::` listener (TCP too) is skipped; alone, `::` serves v4 over UDP but not over TCP. |
| C13 | latent | sure | `P/pfb_dns_proxy.py:673, 678, 220-226` | `--port` and `--timeout` are not range-checked. `--port 70000` raises `OverflowError` in `bind()`, which is not an `OSError`, so it escapes `bind_all`/`main` as a traceback instead of a skip line. `--timeout 0` or negative makes every `wait_for` time out at once: every forwarded query is SERVFAIL. |
| C14 | default | suspicion | `P/pfb_dns_proxy.py:360-363` | When `forward` returns None the MODDONE pass is skipped (state forced to ERROR). Inside Unbound a resolution failure still runs MODDONE with `return_rcode`=SERVFAIL, so the module logs its "reply" row and a SafeSearch CNAME name is still redirected (plant + restart). Scenario: original SafeSearch name slow or unreachable upstream beyond the proxy's 5 s. Consequence: SERVFAIL instead of the redirect/baked address; the reply row comes only from the servfail callback. |
| C15 | default | suspicion | `P/pfb_dns_proxy.py:365-372, 406-413` | For an error reply from Unbound (SERVFAIL/REFUSED) the proxy sets `return_msg` to a non-None empty `DnsMsg` and `return_rcode` to the error; inside Unbound `return_msg` is NULL there. The module's MODDONE then takes the `qstate.return_msg` branch (`M:7691-7695`) with the client address and an empty `rep`, and the servfail callback gets a non-None `rep`. Also every answer Unbound serves from cache or local data is seen by the module as a fresh "reply" (never "cache"/"local"). Consequence: `dns_reply.log` rows differ in type/TTL columns from the in-Unbound ones. Settle: diff rows for a SERVFAIL and a cached name in both modes. |
| C16 | supported | suspicion | `P/unbound_shim.py:196-227` | `_build_rrsets`: (a) an RRSIG that precedes the RRset it covers (or whose set is in another section) becomes an rrset of its own with `type_str` "RRSIG" and counts in `an_numrrsets`; `rrsets[0]` may then be it, so `get_o_type` logs "RRSIG" and the module's `an_numrrsets > 1` CNAME-walk gate changes. (b) `rep.ttl` is the minimum over all RRs incl. RRSIGs and all sections, and 0 for an empty reply; Unbound uses per-rrset TTLs and a non-zero value for an RR-less reply (memory). Consequence: TTL/type columns in the reply log. |
| C17 | default | suspicion | `P/pfb_dns_proxy.py:371-374` | Relay is chosen by object identity + rcode equality. In-place edits by the module to the same `DnsMsg` (`rep.security`, `rep.flags`, section lists) are not detected and Unbound's bytes are relayed. Today the module edits in place only on messages it built itself, so no client-visible effect was found; any future in-place edit of the upstream message is silently dropped. |
| C18 | supported | suspicion | `P/dnswire.py:340-344` | `_txt_rdata` uses `shlex.split`: a `"` inside `control_msg` (`M:7501` wraps it in quotes unescaped) raises ValueError or splits the string; a string over 255 octets is rejected, where Unbound's text parser splits long strings (memory). Consequence: `set_return_msg` False → SERVFAIL for a python_control reply that Unbound would answer. Settle: longest/quoted messages of `pfb_apply_control_command`. |
| C19 | latent | sure | `P/dnswire.py:163-165, 351, 358-359, 372` | Text parsing is looser than a zone-text parser: `isdigit()`/`int()` accept non-ASCII digits in `\DDD` and TTL; `int()` in SOA accepts `+1`, `1_0`; `IPv6Address` accepts a `%scope`; a name without a trailing dot is taken as absolute. Garbage in the SafeSearch CSV or ini that Unbound would refuse is encoded here. |
| C20 | latent | likely | `P/pfb_dns_proxy.py:526-531, 545` | `_tcp_client`: (a) `struct.pack("!H", len(reply))` raises `struct.error` (not OSError) for a proxy-built reply over 65535 bytes (CNAME + near-64 KiB chased TCP answer): the handler dies with an asyncio "unhandled exception" traceback and the client gets nothing. (b) `proxy_endpoints`/`proxyv2.header` run before the `try`: an exception there leaves the writer open. |
| C21 | latent | likely | `P/pfb_dns_proxy.py:437-456` | `serve_observer`: after `bind` succeeds, a failure of `chmod` or `create_datagram_endpoint` closes the socket but leaves the socket file; a second call overwrites `_observer` and leaks the first transport and file. Between `bind` and `chmod` the socket has umask permissions (outside lens). |
| C22 | supported | suspicion | `P/pfb_upstream_observer.py:91-94`; `P/pfb_dns_proxy.py:448` | The socket is 0600 and owned by the user the proxy runs as. Run without `--user` (the CLI default) it belongs to root; the observer inside Unbound (user `unbound`) gets EACCES on `sendto`, which the bare `except OSError: pass` swallows. Consequence: upstream blocks are never logged and nothing says why. The generated rc passes `--user unbound`, so default installs are fine. Same silent path for EMSGSIZE on a large report. |
| C23 | latent | sure | `P/pfb_dns_proxy.py:252, 408-417` | `_error` ORs `rcode` into the flags unmasked. A module `return_rcode` above 15 sets Z/AD/CD or higher bits in the reply header. The shipped module only sets 0 and 3. |
| C24 | latent | likely | `P/unbound_shim.py:463-481` | `uninstall()` restores `pfb_unbound` in `sys.modules` but leaves what the module imported from the module dir (`pfb_dnsbl_regex_rules`) cached; a later `install()` from another directory reuses the stale copy. `sys.path.remove` drops the first equal entry, which is the inserted one only while nothing was inserted before it. |
| C25 | default | suspicion | `P/pfb_dns_proxy.py:553-554, 587-588` | `tcp_overloaded` / `udp_overloaded` reset only when the count reaches zero. A resolver that always has at least one TCP/DoT client or one UDP query in flight logs the overload once for the life of the process; later floods are silent. |
| C26 | supported | suspicion | `P/pfsense_dot.py:50-59` | `_ca_chain`: a CA entry with an empty or bad `crt` raises and turns DoT off entirely, where pfSense's `ca_chain()` appends what it has (memory); with duplicate `refid`s the dict keeps the last `<ca>`, pfSense's lookup takes the first. Consequence: DoT off, or a different chain served than Unbound served. |
| C27 | supported | suspicion | `P/pfb_dns_proxy.py:245-260` | outside lens. `_edns_for` answers any client OPT with a version-0 OPT of size 1232: a client EDNS version ≠ 0 gets a normal answer instead of BADVERS on proxy-built replies, and client options (cookie, NSID, padding on DoT) are dropped there. |
| C28 | latent | suspicion | `P/pfb_dns_proxy.py:578-584` | outside lens. A UDP socket bound to a wildcard (`--listen 0.0.0.0`) replies with the kernel-chosen source address and puts `0.0.0.0` as PROXYv2 destination; on a multi-homed box the reply can come from another address than the one queried. The rc bakes specific addresses. |

## 2. Inventory and verdicts

Obligations: O1 boundaries, O2 decision points, O3 unpictured input, O4 work not lost, O5 equivalence (here: shim vs
Unbound's pythonmod, proxy vs Unbound's mesh/iterator). Order: last file first, tests before product code.

### Tests (`T/`, reverse path order)

| File / functions | Verdict |
|---|---|
| `test_upstream_observer.py`: `_upstream_response`, `_report`, `_block_option_of_hex_size`, `_block_with_options`, `_serving`, `_row_logged` | holds. Cap helpers hit exactly cap and cap+2 / cap+1 (read against `_upstream_report` `<=`). No case with more than 8 options that is a real block the module would log uncapped (C9 untested as a loss). |
| `test_unbound_shim.py`: `_names_pfb_unbound_expects_injected`, `_load_stub`, `_retained` | holds. `test_constants_carry_the_values_of_the_repo_stub` compares ints only against the repo stub, not Unbound (assumed: stub is right). No RRSIG-before-RRset case (C16). |
| `test_unbound_clause_shape.py`: `_our_clause`, `_sockets`, `_unbound` | holds; `_sockets` assumes `/proc/net/tcp` field 3 is state and udp has none (matches Linux layout, memory). |
| `test_safesearch.py`: `TargetTroubles`, `cache_calls`, `_resolve`, `_dnssec_ok_bits` | holds. `TargetTroubles.__call__` bypasses `answer` recording only for the silent target (records itself). No case for C2 (error rcode on the original) or C3 (TC chase). |
| `test_proxyv2.py` | holds; vectors hand-checked for family/length bytes. |
| `test_privilege_drop.py`: `_interpreter_for`, `_module_dir_for_any_user`, `_status_ids` | holds. Asserts `Groups: []`, which pins C10's behaviour against the docstring. |
| `test_no_module.py`: `_resolve`, `_serve_and_ask`, `boots` | holds. |
| `test_listen_errors.py`: `_serve`, `_skip_lines`, `_dot_config` | holds; only errno-carrying OSErrors exercised (C11 not). |
| `test_integration_unbound.py`: `_conf`, `LogTail`, `_run_unbound`, `_through_frontend`, `_upstream_blocks`, `_ede_codes` | holds; `_ede_codes` would raise on an EDE option shorter than 2 bytes (test-only, no such input). Not run (Docker). |
| `test_hostile.py`: packet builders, `_resolve_timed`, `_AnswersOnceThenCloses`, `_ScriptedUnbound` | holds. `_AnswersOnceThenCloses` covers close-while-idle only; no slow-reply-on-reused-connection case (C1). |
| `test_frontend_e2e.py`: `_resolve`, `_log_rows`; `parse_hostport` test | holds; the hostport test has no unbracketed IPv6 (C6). |
| `test_dot.py`: `_write_config` | holds. |
| `test_dnswire.py`: `_hdr`, `_rr`, `_response` | holds. |
| `test_connection_limits.py`: `WatchedFrontend`, `Listener`, `_until_closed`, `_turned_away`, `_hello_answer`, `_tracebacks_logged` | holds. |
| `hang_guard.py` | holds (SIGALRM, main thread only; restores handler). |
| `frontend_helpers.py`: `build_query`, `_bind_strict`, `_upstream_reply`, `FakeUnbound.answer`, `FakeAuthoritative`, `split_proxy_header`, `FakeProxyUpstream`, exchanges, `running_proxy` | holds. `FakeUnbound.answer` indexes `questions[0]` (callers always send one). |
| `frontend_constants.py`: `LogFeed` | holds. |
| `dot_helpers.py` | holds. |
| `conftest.py` fixtures | holds. |

### `P/unbound_shim.py`

| Function | Inputs / decision points | Verdict |
|---|---|---|
| `_log`, `log_*` | any object | holds |
| `_registrar` | kind | holds; last registration wins (one module) |
| `storeQueryInCache`, `invalidateQueryInCache` | no-ops returning True/None | O5 holds for the module's uses (`M:7348-7373` treat True as stored) |
| `RRSets.__getitem__` | int in/out of range, negative, slice | holds (negative → None, read) |
| `reply_info`, `rrset_count` | — | holds |
| `query_info` props | name text, qtype, qclass | O5: C7 (type/class text), C8 (escaping) |
| `_build_rrsets` | 3 sections; OPT, RRSIG before/after/without covered set, repeated owners, empty | O1/O4 hold (RR inserted before RRSIGs, read); O3/O5: C16 |
| `DnsMsg.__init__`, `from_message` | flags, sections, missing question + fallback, none → ValueError (caught in `resolve`) | holds; C15 for error replies |
| `DNSMessage.set_return_msg` | text RRs; bad name/RR → False without touching `return_msg` | holds; O5: C18, C19 |
| `ExtState`, `module_qstate`, `EdnsOpt`, dataclasses | module id 0..15 | holds |
| `fire_reply_callback` | kind unregistered; callback raises | holds |
| `fire_query_response` | same | holds |
| `install` | already installed; missing file; import raises | holds (undo on failure read) |
| `uninstall` | not installed; names absent before | holds; C24 |

### `P/proxyv2.py`

| `header` | v4/v4, v6/v6, mixed → ValueError, non-address → ValueError, ports 0..65535 | holds; callers pass `proxy_endpoints` output, which is one family |

### `P/pfsense_dot.py`

| Function | Verdict |
|---|---|
| `_text`, `_decode` | holds (missing, empty, whitespace, bad base64 read) |
| `_ca_chain` | loop and missing CA end the chain (holds); C26 |
| `read_settings` | missing file, bad XML, no `<unbound>`, empty/unknown certref, tlsport non-port → 853 (holds; `isdecimal` also admits non-ASCII decimals, latent, folded in C19's theme) |
| `_refuse_passphrase`, `server_context` | temp files removed on every exit (context manager); SSLError → DotConfigError; passphrase → DotConfigError propagates (assumed: CPython re-raises the callback's exception; the test `test_an_encrypted_private_key...` asserts it but was not run by me) |

### `P/pfb_upstream_observer.py`

| Function | Verdict |
|---|---|
| `init_standard` | socket failure → warn, still True; register failure → warn (holds) |
| `deinit`, `inform_super` | holds |
| `operate` | NEW/PASS → WAIT_MODULE, MODDONE → FINISHED, else ERROR (holds; standard pass-through) |
| `relay_upstream_response` | `reply_list` None → "" (proxy turns it into 127.0.0.1 via the module, read `M:3903-3915`); OSError silent (C22); other errors warn once. O5 vs in-Unbound module: same fields the module reads (`flags`, opts, qname, qtype, client) — holds, except the proxy-side caps (C9) |

### `P/pfb_dns_proxy.py`

| Function | Verdict |
|---|---|
| `ensure_stderr_sink` | dir unwritable → handler on real stderr; writable → none (holds; a writable dir with an unwritable `py_error.log` is handled by the module's own remove-and-retry, read `M:1603-1611`) |
| `boot`, `shutdown` | init False/raises → uninstall + stderr restored (holds); `deinit` not called on failed init (threads die with the process) |
| `lookup_user`, `drop_privileges` | unknown/empty name → DropError (holds); C10 |
| `_unmapped`, `proxy_endpoints` | mapped v4, scope id, mixed family → unspecified of client family (holds; table in `test_frontend_e2e` read) |
| `parse_hostport` | C6 |
| `Listener.close`, `bind`, `bind_all` | partial open closed on failure (holds); C11, C12, C13 |
| `_edns_for`, `_error`, `_answer` | no OPT → none; DO copied (holds); C23, C27; no size limit (C3) |
| `_is_u16` | bool excluded, 0 and 0xFFFF in, -1 and 0x10000 out (holds) |
| `_upstream_report` | non-JSON, non-dict, missing key, deep nesting, wrong types, empty client, bad hex: all ValueError (traced each; `[1,2]["client"]` → TypeError, caught). Caps `<=` (holds at the boundary). C9 for over-cap genuine reports. qname is not checked to be a name (module only logs it; same string Unbound would hand it) |
| `Frontend._operate` | holds |
| `Frontend.resolve` | short/QR → drop (holds); opcode≠0 → C4; qdcount≠1 or >8 RRs → header-only FORMERR (holds at 8/9); parse error → FORMERR (holds); no module → relay / SERVFAIL (holds; C5); NEW finished/NXDOMAIN/wait/error (holds); upstream None → C14; rcode mapping (0/3 → 0, else rcode; holds); relay identity → C17; RESTART → chase; non-FINISHED → SERVFAIL (holds) |
| `Frontend._chase_cname` | nothing planted / not exactly one CNAME → ERROR (holds); second restart → SERVFAIL via caller (holds); C2, C3 |
| `Frontend._send` | msg None + rcode 0 → SERVFAIL; callback kind by rcode; relay wins after the callback (holds; matches `mesh_send_reply` order from memory) |
| `relay_upstream_response` | warn once (holds; C9 side effect) |
| `serve_observer` | no file / stale socket / other file (holds); C21 |
| `spawn`, `_task_done` | cancelled task not queried for exception (holds) |
| `serve_listeners` | holds |
| `stop` | closes all, unlinks socket, cancels UDP tasks (holds; TCP handlers are not awaited but `asyncio.run` cancels them after `shutdown`, no await in between — read) |
| `_turn_away`, `_tcp_client` | cap at `>=` (holds for 0, 1, n); reset peer (holds); size 0 frame → dropped packet, loop goes on (holds); idle/handshake timeouts caught as OSError on 3.11+ (holds); C20, C25 |
| `_UdpServer` | cap at `>=`; counter decremented in `finally` incl. cancel (holds); C25, C28 |
| `_ObserverServer` | holds |
| `_ReplyCatcher`, `_forward_udp` | id mismatch and <2 bytes ignored; ICMP error → None; EMFILE → None (holds) |
| `_TcpUpstream` | C1; no stale reply after a failure because every failure closes (holds) |
| `parse_args` | C13; upstream validated only by `parse_hostport` (C6) |
| `_dot_setup` | DotConfigError → one line, DoT off (holds) |
| `serve` | user lookup before bind; no listener → ListenError; DoT port equal to plain port → skipped per address with a warning (holds); listeners closed on pre-serve failure (holds); a `serve_listeners` failure midway leaves unstarted sockets open until exit (latent, process exits) |
| `main` | DropError/ListenError → 1; other boot errors → traceback (assumed intended) |

### `P/dnswire.py`

| Function | Verdict |
|---|---|
| `type_str` | C7 |
| `Question`, `RR`, `Message.rcode/opcode`, `make_opt` | holds |
| `_label_text`, `labels_to_text` | `.`/`\` escaped, 0x21-0x7E literal, rest `\DDD`, root "." (holds; round-trips through `name_to_labels`, traced incl. trailing escaped dot after the module's `rstrip(".")`); C8 for O5 |
| `name_to_labels` | ".", empty, dangling escape, bad `\DDD`, empty label, 63/64 label, 255/256 name (holds); C19 |
| `encode_name`, `name_from_rdata` | holds (rdata from `encode_name` only) |
| `_read_labels` | truncated, pointer not backwards, >127 hops, reserved label types, 255/256 octets, `end` fixed at first pointer (holds). A pointer into the 12 header bytes is accepted (same bytes Unbound parses; no divergence found) |
| `_expand_rdata` | name past rdlength, fixed field past rdlength, leftover bytes (holds); types outside the table kept raw (assumed: Unbound never compresses them on output) |
| `parse` | short header; count pre-check with minimum sizes 5 and 11 (holds: root name + 4, root name + 10); truncated question/record/rdata (holds); trailing bytes ignored |
| `encode` / `put_name` | case-folded suffix compression, offsets below 0x4000 only (holds; pointer target is the label start, read); no size limit (C3) |
| `_txt_rdata`, `_soa_rdata`, `_TEXT_RDATA`, `rr_from_text` | fewer than 5 fields, bad ttl/class/type, bad address (holds; `AddressValueError` is a ValueError); C18, C19 |

## 3. Outside my lens / Not checked

Outside my lens:
- Slot exhaustion: 128 idle TCP/DoT connections hold every slot for 30 s each (no per-client limit).
- Observer reports are accepted from anyone who can write the socket between `bind` and `chmod`.
- `_TcpUpstream` `drain()` has no timeout.

Not checked:
- No test was run; Docker integration tests not executed.
- `StreamWriter.start_tls` behaviour on the exact Python pfSense ships (3.11.x) — only read, not looked up.
- Unbound facts taken from memory, not source: `dname_str` escaping (C8), type mnemonics (C7), `rep.ttl` for RR-less replies (C16), TXT long-string splitting (C18), `mesh_send_reply` callback order, `comm_reply.addr` giving the PROXYv2 client.
- pfSense `ca_chain()` / `lookup_ca` semantics (C26) from memory.
- FreeBSD unix-datagram size limit vs the 4 KiB option cap (possible silent EMSGSIZE, see C22).
- The PHP/rc side beyond the one `daemon` command line (`pfblockerng.inc:4061`).
- `pfb_apply_control_command` message lengths and quoting (C18).
