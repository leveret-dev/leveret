# Cleanup review, run A

Purpose used to judge need: an experimental DNS proxy on the Resolver's client-facing addresses. It answers DNSBL itself, forwards every other query to Unbound behind PROXYv2, caps TCP/DoT, times out the handshake, refuses a passphrase-protected key, binds then drops root, skips an address it cannot bind, and keeps plain DNS up when DoT cannot be served. While forwarding, a small Unbound observer reports raw upstream replies so upstream-block logging still runs. Toggle off leaves today's Unbound module in place. Issue #3515 also states a second mode, pfB-DNS on and DNSBL off, in which the proxy forwards every query and loads no module.

Reach for these findings is `n/a` (they are about what the change carries). The pre-walk was read after the search; leads it got wrong are marked in the inventory.

## Candidates

1. reach `n/a`, confidence `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:347` (flag at `:687`, branch chosen at `:736`; launcher `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`).
   What is wrong: `--no-module` and the whole no-module path are not reached from the process the package starts.
   Scenario: the rc script always execs `pfb_dns_proxy.py` with `--listen`, `--port`, `--upstream`, `--module-dir /var/unbound`, `--user unbound`, and `--dot` only when the saved Resolver had DoT. It never passes `--no-module`. The Resolver is moved only when DNSBL mode is `enabled` and the toggle is on (`pfblockerng.inc:12532`). Nothing else in the tree passes the flag except tests.
   Consequence: remove the flag, the `module is None` branch in `resolve` (`:347-352`), the `module = None if args.no_module` choice (`:736`), the docstring that describes pfB-DNS-without-DNSBL (`:18-28`), `tests/dns_proxy/test_no_module.py` (about 320 lines), the three no-module tests in `tests/dns_proxy/test_integration_unbound.py` (`:383-444`), and the `no_module=True` half of `tests/dns_proxy/test_privilege_drop.py` (`:47`, `:256`). That is one test file plus a short branch. Issue #3515's mode table does ask for this mode; this PR's service does not start it. What would settle a "keep it" reading is a production caller that passes the flag. There isn't one.

2. reach `n/a`, confidence `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678`.
   What is wrong: `--timeout` is a parameter every caller leaves at the default.
   Scenario: the rc line above omits `--timeout`. No test passes `--timeout` either; tests that need a short wait construct `Frontend(..., timeout=...)` directly. `serve` then always sees `5.0` from `parse_args`.
   Consequence: delete the argument and the help line (`:15`) and keep the 5 second wait as a constant. A few lines.

3. reach `n/a`, confidence `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:303` and `:707`.
   What is wrong: four parameters exist only so tests can drive the server in-process.
   Scenario: production `main` calls `serve(parse_args())` (`:767`) and `serve` constructs `Frontend(module, parse_hostport(...), args.timeout)` (`:741`) with no `max_udp_inflight`, `max_tcp_clients`, `stop`, or `on_ready`. Tests pass `max_udp_inflight` / `max_tcp_clients` (`test_hostile.py:155`, `test_no_module.py:178`, `test_connection_limits.py`) and `stop=` / `on_ready=` (`test_frontend_e2e.py:493` and the same pattern in the listen, privilege, observer, no-module, and DoT tests).
   Consequence: drop those four parameters (about 15 lines, including the `on_ready` call at `:752-753`). Tests would patch `MAX_UDP_INFLIGHT` / `MAX_TCP_CLIENTS` and wait on the listening socket or the "listening on" log line. The constants themselves are read on the production path and stay.

4. reach `n/a`, confidence `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py` (lines cited below).
   What is wrong: the shim builds and injects Unbound surface that `pfb_unbound.py` never reads. Confirmed by searching that file for each name; the TYPE_CHECKING import is not a runtime read.
   Scenario: the proxy boots the shipped module and the module touches only the names it actually uses (RR types, `qname_str` / `qname_list` / `qtype_str`, `DNSMessage` answer/authority/additional, `set_return_msg`, `return_msg.rep` flags / `an_numrrsets` / `rrsets` / `ttl` / `security` writes, mesh `reply_list.query_reply.addr` and `.next`, the five `register_inplace_cb_*` calls, the cache no-ops, the three log functions). The following are written or injected and have no production reader:
   - `PKT_AA`, `PKT_AD`, `PKT_CD`, `PKT_TC` (`:44-49`) and their rows in `_PKT_WIRE` (`:50-51`). Every `DNSMessage(...)` in `pfb_unbound.py` passes `PKT_QR | PKT_RA` or `PKT_QR | PKT_RD | PKT_RA` (`:7300`, `:7367`, `:7418`, `:7452`, `:7456`, `:7500`, `:7632`). `PKT_AD` is injected and used by `tests/dns_proxy/test_unbound_shim.py:328` as "a name nobody had set". `dnswire.TC` (`dnswire.py:17`) is only consumed by that unused `PKT_TC` row.
   - `sec_status_bogus` and `sec_status_secure` (`:67`, `:70`, `__all__` `:416-419`). The module names `sec_status_insecure` and writes `security = 2`; it never names bogus or secure. `sec_status_unchecked` stays: it is the initial value of `reply_info.security` (`:158`).
   - `query_info.qname` (`:174-176`) and `qclass_str` (`:187-189`). The module reads `qname_str`, `qname_list`, and `qtype_str` only. The test named `test_query_info_exposes_what_the_module_reads` asserts both anyway (`test_unbound_shim.py:198-199`).
   - `reply_info.rrset_count` (`:163-165`), `ns_numrrsets` and `ar_numrrsets` (`:159`). The module loops `an_numrrsets` only (`pfb_unbound.py:3529`, `:7259`, `:7280`, `:7538`).
   - `reply_info.authoritative` (`:161`, set again at `:245`). The module never reads it. `_answer` copies the AA wire bit from `rep.flags`, and that bit is set only when `PKT_AA` is set, which the module never does.
   - `DNSMessage.default_ttl` and `.question` (`:261-268`). `set_return_msg` never reads them, and the module never assigns them.
   - `module_env.cfg` and `.worker` (`:322-323`). `register_*` ignores `env`. The module only forwards `env` into those calls.
   - `module_qstate.query_flags` (`:327-329`) and `ReplyAddr.port` / `client_port` (`:292-293`, `:327`). Callers pass `query.flags` or `0` (`pfb_dns_proxy.py:354`, `:289`). Nothing reads either field. `DNSMessage.query_flags` is a different attribute and is read (`:283`).
   - `RRSetData.rr_ttl` (`:131`, written at `:214` and `:224`). No reader in the shim, the module, or the tests. `rep.ttl` is a separate minimum and is read (`pfb_unbound.py:2750`).
   - `RRSetData.rrsig_count` (`:129`, `:215`). The RRSIG-attachment branch must stay: it keeps signatures out of `data.count`, which the module walks. The counter itself is read only by `test_unbound_shim.py:233` and `:302`.
   Consequence: delete those names, fields, and the `_PKT_WIRE` rows, and the assertions in `test_unbound_shim.py` that only exist for them (`:198-199`, `:244`, `:257-262`, `:328-342`, the `rrsig_count` asserts). On the order of 60-80 lines in the shim plus the matching test lines. Do not delete `sec_status_unchecked`, `an_numrrsets`, `rep.ttl`, the RRSIG skip itself, or the five register functions (the module calls those).

5. reach `n/a`, confidence `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:22` and `unbound_shim.py:29`.
   What is wrong: the same IANA type numbers are written twice, and nothing checks they stay equal.
   Scenario: `TYPE_A/NS/CNAME/PTR/MX/TXT/AAAA/SRV` in `dnswire.py` and `RR_TYPE_*` for those types in the shim. I compared the literals; the overlapping ones match (shim `RR_TYPE_SIG = 24` and dnswire `TYPE_RRSIG = 46` are different types, correctly). `test_constants_carry_the_values_of_the_repo_stub` locks the shim to `stubs/python/unboundmodule.py`, not to `dnswire`. `TYPE_SRV = 33` (`dnswire.py:31`) is never read inside `dnswire.py`; `_TYPE_NAMES` uses the literal `33`, and only tests mention `dnswire.TYPE_SRV`.
   Consequence: define the shared shim constants from `dnswire` (`RR_TYPE_A = dnswire.TYPE_A`, and the same for the other seven) and use `TYPE_SRV` in `_TYPE_NAMES`. About ten lines. If the two copies diverge, a type the module treats as MX/SRV/NS is a different type on the wire. They do not diverge today.

6. reach `n/a`, confidence `likely`. `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:63`.
   What is wrong: six name layouts for obsolete RFC 1035 types that this process never classifies.
   Scenario: `_NAME_LAYOUTS` entries `3` MD, `4` MF, `7` MB, `8` MG, `9` MR, `14` MINFO. The module's `rr_types` tuple and its `type_str` comparisons are A, AAAA, ANY, CNAME, DNAME, SIG, MX, NS, PTR, SRV, TXT, plus the literals 64 and 65 (`pfb_unbound.py:1800-1813`, and the walks at `:3533`, `:7261`, `:7281`). No test builds those six types. NS, CNAME, SOA, PTR, and MX stay: the module does look at CNAME rdata, and SOA/NS/PTR/MX are in the type set or the text codec.
   Consequence: delete those six layout lines. What would settle it: a MODDONE path that re-encodes a reply still holding one of those rdata names. I did not find the module reading them. A reply the module does not replace is relayed as the original bytes (`pfb_dns_proxy.py:373-374`), so the layout is unused on that path too.

7. reach `n/a`, confidence `sure`. `tests/dns_proxy/test_integration_unbound.py:149` and `tests/dns_proxy/dot_helpers.py:23`.
   What is wrong: the same four-line `free_port` exists twice, and a few fixture literals are copied beside the shared constants module.
   Scenario: `test_integration_unbound.py` already imports `b64`, `cert_element`, `config_xml`, `dot_exchange`, and `make_certificate` from `dot_helpers.py`, and defines `_free_port` as the same body as `dot_helpers.free_port`. `VIP4 = bytes(int(octet) for octet in DNSBL_IPV4.split("."))` is repeated in `test_frontend_e2e.py:35`, `test_integration_unbound.py:53`, `test_no_module.py:38`, `test_safesearch.py:35`, and `test_dot.py:42`. The one-line allowed-name `ZONE` is repeated in `test_hostile.py:37`, `test_connection_limits.py:29`, and `test_dot.py:43`.
   Consequence: import `free_port` and one shared `VIP4` / small `ZONE` from the existing helper modules. About twenty lines.

8. outside lens, confidence `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:104` and `pfb_dns_proxy.py:411`.
   What is wrong: `reply_cache` and `reply_local` are registered and never fired.
   Scenario: the module registers both (`pfb_unbound.py:1562`, `:1566`). `fire_reply_callback` is only called with `"reply"` or `"reply_servfail"` (`pfb_dns_proxy.py:411-413`). Those two callbacks call `get_details_reply("cache")` and `get_details_reply("local")` (`pfb_unbound.py:3849`, `:3863`).
   Consequence: a reply Unbound served from cache or from local data is logged, if at all, as a normal reply (`"reply-x"`), not as cache or local. Not pursued further.

9. outside lens, confidence `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:158` and `pfb_unbound.py:7307`.
   What is wrong: `rep.security` is written by the module and never read by the proxy.
   Scenario: the module assigns `sec_status_insecure` or `2` (`:7307`, `:7347`, `:7426`, `:7468`, `:7508`, `:7656`). `_answer` (`pfb_dns_proxy.py:256-260`) builds flags from QR, RA, the AA bit, and the query's RD/CD. It does not consult `security`.
   Consequence: the security stamp does not change the packet the client is sent, and it cannot SERVFAIL an unchecked synthesized answer the way Unbound's validator would. Not pursued further.

## Inventory

Verdicts below are against the six obligations: (1) reached from a production entry and every value written is read, (2) nothing superseded left behind, (3) the job exists once, (4) not a test-only seam, (5) paid for by the stated purpose, (6) the unit is this change. "Holds" means all six, with the reason given. A failed obligation points at a candidate.

Production entry used for (1): `pfblockerng.inc:4061` execs this program; `main` (`pfb_dns_proxy.py:765`) calls `serve`.

### `dnswire.py`

| Unit | Who uses it | Verdict |
| --- | --- | --- |
| `QR`, `AA`, `RD`, `RA`, `CD`, `CLASS_IN` | `_error` / `_answer` / `DnsMsg` / `encode` | Holds. The proxy copies these bits onto answers it builds, and CD/RD are taken from the client query. |
| `TC` | only `_PKT_WIRE`'s `PKT_TC` row | Fails (1) and (5). Candidate 4. |
| `TYPE_A`, `AAAA`, `CNAME`, `TXT`, `SOA`, `OPT` | text codec, OPT builder, shim RRSIG/OPT skips | Holds. `DNSMessage.set_return_msg` parses the module's text RRs through `rr_from_text`, and the proxy builds OPT for EDNS echo and the SafeSearch chase. |
| `TYPE_NS`, `PTR`, `MX` | `_NAME_LAYOUTS` | Holds. Those types are in the module's `rr_types`, and compressed names in them have to expand before a re-encode. |
| `TYPE_RRSIG` | `_build_rrsets` | Holds. Signatures must not count as data RRs; the module walks `data.count`. |
| `TYPE_SRV` | tests only; `_TYPE_NAMES` uses literal `33` | Fails (1) inside this file. Candidate 5. |
| `_TYPE_NAMES`, `type_str` | shim `qtype_str`, proxy log lines, module via `qtype_str` | Holds. One name table. The module does not have a second `type_str`. The pre-walk's "three helpers" does not hold. |
| `WireError`, `Question`, `RR`, `Message`, `parse`, `encode` | `resolve`, chase, tests | Holds. This is the codec the proxy parses queries with and serialises its own answers with. |
| `make_opt` | `_edns_for`, chase | Holds. No second OPT builder in the shim. |
| `labels_to_text`, `_label_text`, `name_to_labels`, `encode_name` | `parse` / `encode` / `query_info.qname_list` | Holds. `_label_text` is the per-label step of `labels_to_text`, not a second codec. |
| `name_from_rdata` | `_chase_cname` | Holds. The SafeSearch chase reads the planted CNAME target. |
| `_read_labels`, `_expand_rdata`, `_NAME_LAYOUTS` for NS/CNAME/SOA/PTR/MX | `parse` | Holds, as above. |
| layouts for types 3, 4, 7, 8, 9, 14 | nothing in the module or the tests | Fails (5). Candidate 6. |
| `_txt_rdata`, `_soa_rdata`, `_TEXT_RDATA`, `rr_from_text` | `DNSMessage.set_return_msg` | Holds. The pre-walk said tests only. The production caller is `unbound_shim.py:278`. The module hands text RRs; this is how they become wire rdata. |

### `proxyv2.py`

| Unit | Who uses it | Verdict |
| --- | --- | --- |
| `SIGNATURE`, `header` | `_tcp_client`, `_UdpServer._handle` | Holds. PROXYv2 to Unbound is the stated way the real client survives. Write-only; no second builder. |

### `pfsense_dot.py`

| Unit | Who uses it | Verdict |
| --- | --- | --- |
| `DEFAULT_PORT` | `read_settings` when `tlsport` is missing or not a port | Holds. The proxy docstring mentions 853; the number lives once, here. |
| `DotConfigError`, `DotSettings`, `read_settings`, `server_context` | `_dot_setup` | Holds. `--dot` is how the service serves the Resolver's certificate. |
| `_text`, `_decode`, `_ca_chain` | `read_settings` | Holds. They are the cert/CA walk, not a second parser. |
| `_refuse_passphrase` | `load_cert_chain(..., password=)` | Holds. The stated need is "an encrypted key fails instead of prompting". |

### `pfb_upstream_observer.py`

| Unit | Who uses it | Verdict |
| --- | --- | --- |
| `SOCKET` | `sendto` inside Unbound; equality pinned to `OBSERVER_SOCKET` by `test_upstream_observer.py:166` | Holds (3). Two processes, so two literals, locked by that test. The observer cannot import the proxy. |
| `init_standard`, `deinit`, `operate`, `relay_upstream_response` | Unbound pythonmod (`python-script` when forwarding and the proxy is on, `pfblockerng.inc:9875`) | Holds. This is the stated upstream-EDE path. `relay_upstream_response` and the proxy's `_upstream_report` are the two ends of one datagram, not two jobs. |
| `inform_super` | no caller in this repo | Holds (1) assumed: Unbound's pythonmod looks up `inform_super` on a script. I did not open pythonmod's source. The body returns True and does nothing else, which matches an observer that starts no subquery. |
| TYPE_CHECKING imports | not executed | Holds. They name the symbols Unbound injects, which `operate` uses at runtime. |

### `unbound_shim.py`

| Unit | Who uses it | Verdict |
| --- | --- | --- |
| `install`, `uninstall`, `__all__` injection of the names `pfb_unbound.py` actually references | `boot` / `shutdown` | Holds. The module is imported unchanged and those names have to be on builtins. The stub in `stubs/python/unboundmodule.py` is the test double for the module's own suite; it does not encode, so it is not a second implementation of this job. |
| `MODULE_ID`, events, `MODULE_WAIT_MODULE`, `MODULE_RESTART_NEXT`, `MODULE_ERROR`, `MODULE_FINISHED`, `MODULE_EVENT_NEW`, `MODULE_EVENT_PASS`, `MODULE_EVENT_MODDONE` | `resolve` / `_chase_cname` and the module's `operate` | Holds. The proxy drives `operate` and has to recognise the states the module returns. `MODULE_EVENT_PASS` is read by the module (`:7407`, `:7672`). |
| `MODULE_WAIT_SUBQUERY` | only the TYPE_CHECKING import | Holds (1) as a declared injected name. The module never reads it at runtime. Removing it would desync `__all__` from that import, which `test_unbound_shim.py:56` locks. One constant; left in place on purpose. |
| `RCODE_NOERROR`, `RCODE_NXDOMAIN`, `RR_CLASS_IN`, `RR_TYPE_*` that the module's `rr_types` lists | module | Holds, except the duplication in candidate 5. |
| `PKT_QR`, `PKT_RD`, `PKT_RA` and those `_PKT_WIRE` rows | `DNSMessage.set_return_msg` | Holds. Those are the only flag bits the module sets. |
| `PKT_AA`, `PKT_AD`, `PKT_CD`, `PKT_TC`, `sec_status_bogus`, `sec_status_secure` | tests, or nothing | Fails (1), (4), (5). Candidate 4. |
| `sec_status_unchecked`, `sec_status_indeterminate`, `sec_status_insecure` | initial `security`, and the module writes `insecure` | Holds for the field and `insecure`. `indeterminate` is only the unused import (the module writes `2`). Same as `MODULE_WAIT_SUBQUERY`: keep it so the injected list matches the import. |
| `log_info`, `log_warn`, `log_err` | proxy and module | Holds. |
| `register_inplace_cb_reply`, `_servfail`, `_query_response` | module registers; proxy fires | Holds. |
| `register_inplace_cb_reply_cache`, `_reply_local` | module registers; nothing fires them | The functions hold (the module calls them and checks the return). The stored callbacks fail (1) as values never read. Candidate 8. |
| `storeQueryInCache`, `invalidateQueryInCache` | module calls both (`:7348`, `:7354`, `:7372`, `:7373`) and checks the store return | Holds. Empty bodies are the implementation: the comment and `test_the_cache_calls_are_no_ops_that_remember_nothing` say the proxy must not keep a cache because the process runs for weeks and Unbound has the cache. The calls themselves are required. |
| `RRSetKey`, `RRSetData.count`, `rr_data`, `RRSet`, `RRSets.__getitem__` | module walks `rr.rk.type_str`, `entry.data.rr_data`, `data.count`, and treats a past-the-end index as None | Holds. The nesting is the attribute path the unchanged module uses. One class would not be that path. |
| `RRSetData.rr_ttl`, `rrsig_count` (the field), `ns_numrrsets`, `ar_numrrsets`, `rrset_count`, `.authoritative` | tests, or nothing | Fails (1). Candidate 4. The RRSIG *branch* holds. |
| `reply_info.flags`, `.ttl`, `.security`, `.an_numrrsets`, `.rrsets` | module and `_answer` | Holds, except `.security` is written and not read by the proxy (candidate 9). The attribute has to exist or the module's assignment throws. |
| `query_info` except `qname` and `qclass_str` | module | Holds. |
| `qname`, `qclass_str` | `test_unbound_shim.py` only | Fails (4). Candidate 4. |
| `DnsMsg`, `DnsMsg.from_message` | `resolve` builds the MODDONE message from Unbound's reply | Holds. Not a second `DNSMessage`: the module constructs `DNSMessage`; `DnsMsg` is the `return_msg` the proxy and the module then share. |
| `DNSMessage`, `set_return_msg` | module | Holds. `query_flags` on this class is read. |
| `DNSMessage.default_ttl`, `.question` | nothing | Fails (1). Candidate 4. |
| `ReplyAddr.addr`, `MeshReply.next`, `MeshInfo` | `get_q_ip` walks `.next` and reads `.addr` | Holds. |
| `ReplyAddr.port`, `module_qstate.query_flags`, `client_port` | written, never read | Fails (1). Candidate 4. |
| `ExtState` | module sets `ext_state[id]`; the proxy reads it back | Holds. `_MODULE_COUNT = 16` is wider than the only id the proxy passes (`MODULE_ID = 0`). A one-slot list would serve the calls that exist. Folded into candidate 4 as about one constant; the class itself stays. |
| `module_env.cfg`, `.worker` | nothing reads them | Fails (1). Candidate 4. |
| `EdnsOpt`, `fire_query_response`, `fire_reply_callback` | observer report path and `_send` | Holds for `reply`, `reply_servfail`, and `query_response`. |
| `_rr_data`, `_build_rrsets` | `DnsMsg` | Holds. EDNS is dropped and RRSIG is attached so the module's rrset walk matches what it does inside Unbound. |

### `pfb_dns_proxy.py`

| Unit | Who uses it | Verdict |
| --- | --- | --- |
| `LOG_DIR`, `ensure_stderr_sink` | `boot` | Holds. The pre-walk said tests only. `boot` calls it (`:117`) before `init_standard` replaces stderr. The branch is the missing-log-dir guard the docstring describes. |
| `boot`, `shutdown` | `serve` | Holds. Stated: run the shipped module in this process. |
| `DropError`, `lookup_user`, `drop_privileges` | `serve` / `main`, after bind | Holds. Stated: bind, then drop to `unbound`. The rc script passes `--user unbound`. |
| `_unmapped`, `proxy_endpoints` | UDP and TCP handlers | Holds. `_unmapped` is the mapped-address step of `proxy_endpoints`, which is what puts one family into the PROXYv2 header. |
| `parse_hostport` | `parse_args`, `serve` | Holds. No second host:port parser in `pfsense_dot.py`. |
| `Listener`, `ListenError`, `bind`, `bind_all` | `serve` | Holds. Stated: skip an address that will not bind; exit only when no plain address binds. |
| `_edns_for`, `_error`, `_answer` | `resolve`, `_send`, chase | Holds. Answers the proxy builds itself (DNSBL, FORMERR, SERVFAIL). |
| `RCODE_FORMERR`, `RCODE_SERVFAIL` | `resolve` | Holds. Header checks return FORMERR; silence and module errors return SERVFAIL. |
| `MAX_QUERY_RRS` | `resolve` | Holds. Stated hostile-packet bound (the issue's open prototype items, and the header is checked before a full parse). |
| `MAX_UDP_INFLIGHT`, `MAX_TCP_CLIENTS`, `TLS_HANDSHAKE_TIMEOUT`, `TCP_IDLE_TIMEOUT` | the socket handlers | Holds. Stated caps and the handshake timeout. |
| `Frontend.max_udp_inflight`, `max_tcp_clients` parameters | tests only; production uses the defaults | Fails (4). Candidate 3. |
| `OBSERVER_SOCKET`, `MAX_REPORT_*`, `_is_u16`, `_upstream_report`, `relay_upstream_response`, `serve_observer`, `_ObserverServer` | `serve` when a module booted; datagrams from the observer | Holds. Stated upstream-block path. The caps are what a datagram on that socket is allowed to contain. |
| `Frontend.__init__` other fields, `resolve` module path, `_operate`, `_chase_cname`, `_send`, `spawn`, `serve_listeners`, `stop`, `_turn_away`, `_tcp_client` | `serve` and the listeners | Holds. `_chase_cname` is the SafeSearch `MODULE_RESTART_NEXT` path the unchanged module uses. `_send` is mesh-reply behaviour for answers this process builds. |
| `resolve` when `self.module is None` | only `--no-module` / `Frontend(None)` | Fails (1) and (5) for this PR's launcher. Candidate 1. |
| `_UdpServer`, `_forward_udp`, `_ReplyCatcher`, `_TcpUpstream` | UDP and TCP listeners | Holds. Two transports, not two copies: UDP is one socket per query, TCP is one connection per client with one reconnect. The three protocol classes handle different packets (client query, observer report, upstream reply). |
| `parse_args` except `--timeout` and `--no-module` | `main`; rc passes listen, port, upstream, module-dir, user, and sometimes dot and pfsense-config | Holds. |
| `--timeout` | no caller passes it | Fails (1). Candidate 2. The 5 second value is used; the flag is not. |
| `--no-module` | tests only | Fails (1) and (5) relative to the shipped service. Candidate 1. The issue text asks for the mode; the service does not select it. |
| `serve`'s `stop` and `on_ready` | tests only; production uses signals and no callback | Fails (4). Candidate 3. |
| `_dot_setup`, `main` | `serve` / the rc script | Holds. |

Superseded code (obligation 2): no `prototype/dns_frontend` remains in this checkout. `pfb_unbound.py` stays because toggle-off still runs it inside Unbound. That is the stated off mode, not a leftover.

### Tests under `tests/dns_proxy/`

Helpers that have a caller and a job the tests need, and that are not a second copy: `conftest.py` fixtures (`module_dir`, `booted`, `ss_booted`, `gp_booted`, `fwd_booted`, `certificate`), `hang_guard` (conftest imports it; it is the only alarm), `frontend_constants.py` (`INI`, `SAFESEARCH_CSV`, `GP_BYPASS_INI`, `LogFeed`, `Booted`, the shared names), `frontend_helpers.py` (`build_query`, `serve_plain`, `serve_dot`, `FakeUnbound`, `FakeAuthoritative`, `FakeProxyUpstream`, `split_proxy_header`, `running_proxy`, `UpstreamVerdict`, the exchange helpers). `dot_helpers.py` (`make_certificate`, `b64`, `cert_element`, `ca_element`, `config_xml`, `free_port`, the DoT client) is the one cert/config builder; `test_dot.py` uses it rather than a second builder.

`free_port` / `VIP4` / the one-line `ZONE`: fail (3). Candidate 7.

`test_no_module.py` and the no-module tests in `test_integration_unbound.py` and `test_privilege_drop.py`: fail (5) together with candidate 1. They test a mode the service never starts.

`test_connection_limits.py` and the UDP-cap test in `test_hostile.py` are different limits (TCP/DoT cap and handshake, versus UDP in-flight). Not two copies. `WatchedFrontend` is the wait hook for the TCP cap; it subclasses a production method rather than adding a production seam beyond candidate 3.

`test_unbound_clause_shape.py` asserts the Resolver clause's sockets in a real Unbound. It is not a second shim test or a second integration test. Holds.

`test_proxyv2.py`, `test_dnswire.py`, `test_dot.py`, `test_unbound_shim.py`, `test_upstream_observer.py`, `test_listen_errors.py`, `test_safesearch.py`, `test_frontend_e2e.py`: each exercises a production unit above. The shim tests that only assert candidate 4's unread surface fail (5) with that candidate. I did not read every assertion in these files; the unexamined remainder is under Not checked.

## Outside my lens

- The PR body puts a DNSBL checkbox on the DNSBL page; issue #3515's later amendment describes an independent pfB-DNS tab. Candidate 1 is the Python that only the amendment needs. I did not try to decide which text wins.

## Not checked

- No tests were run.
- Unbound's pythonmod source, for whether a script that omits `inform_super` fails to load. Assumed it is required.
- Every MODDONE branch, for whether a reply of type MD/MF/MB/MG/MR/MINFO is re-encoded. Candidate 6 stays a suspicion on that point.
- PHP other than the service command (`pfblockerng.inc:4061`), the proxy-on gate (`:12532`), the module-vs-observer choice (`:9871-9875`), and the config key (`pfblockerng_extra.inc:1407`). UI, restore, and the widget were not reviewed.
- Line-by-line reading of test bodies other than the no-module sections, the shim tests around the extra surface, the UDP cap test, the connection-limit header, and the clause-shape header. Names and helpers in those files were searched.

## Pre-walk leads that do not hold

- `rr_from_text` is not test-only. `DNSMessage.set_return_msg` calls it.
- `ensure_stderr_sink` is not test-only. `boot` calls it.
- `labels_to_text` / `_label_text` / `name_from_rdata` are one name codec, not three.
- `make_opt` has no twin in the shim.
- `_unmapped` is part of `proxy_endpoints`, not a second address helper.
- `parse_hostport` has no twin in `pfsense_dot.py`.
- `_TcpUpstream` and `_forward_udp` are the two stated transports.
- `_ObserverServer`, `_ReplyCatcher`, and `_UdpServer` handle three different datagrams.
- `DNSMessage` and `DnsMsg` are the module's builder and the proxy's `return_msg`, not two codecs.
- `proxyv2.header` is called from both listeners.
- `hang_guard` is what conftest installs; there is no second alarm.
- `DEFAULT_PORT` is the only `853` in the Python (the proxy docstring names it).
