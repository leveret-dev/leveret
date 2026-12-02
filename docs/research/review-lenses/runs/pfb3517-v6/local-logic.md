# pfBlockerNG#3517, lens `local-logic`: discovery report

Nothing was run; every verdict is from reading. Paths are relative to the checkout; `proxy/` stands for
`src/usr/local/pkg/pfblockerng/dns_proxy/`. No subagent was launched; the existing pre-walk file was used.
Comparisons with Unbound's own behaviour rest on memory (no Unbound source was consulted) and are marked.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong / scenario / consequence / reasoning |
|---|---|---|---|---|
| C1 | default | likely | `proxy/pfb_dns_proxy.py:365-373`, `:409-413` | **A SERVFAIL from Unbound is logged and counted twice.** `resolve` gives the module a `DnsMsg` for every upstream reply, error replies included, and sets `return_rcode`. On MODDONE the module sees a truthy `return_msg` and calls `get_details_reply("reply", …, {"pfb_addr": client})` (`pfb_unbound.py:7691-7693`), which counts the query (`:3520`) and writes a reply line. `_send` then fires `reply_servfail`, whose handler calls `get_details_reply("servfail", …)` again with the same client: second count, second line. Inside Unbound the iterator leaves `return_msg` NULL on an error (memory), so the MODDONE call has no client, becomes `resolver`/127.0.0.1 and is not counted. Consequence: total-queries counter and `dns_reply.log` over-count each SERVFAIL per client. Settle: one SERVFAIL through `resolve` with `pfb_db_enqueue` spied. Same shape for REFUSED and other error rcodes, which now produce a client-attributed "reply" line that Unbound-hosted mode never wrote. |
| C2 | default | sure | `proxy/pfb_dns_proxy.py:642-659` | **A slow answer on a reused upstream TCP connection is retried.** `reused` is true for any second or later query of a client connection. The `except` covers `TimeoutError` as well as the closed-while-idle errors, so when Unbound takes longer than `--timeout` the proxy closes, reconnects, resends the query and waits a second full timeout. The comment says only a connection "Unbound closed while idle gets one fresh try, nothing else does". Consequence: a TCP or DoT client waits 2 × timeout (10 s) for its SERVFAIL, and Unbound receives and logs the query twice. Test `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once` covers only the close case. |
| C3 | supported (SafeSearch CNAME names) | likely | `proxy/pfb_dns_proxy.py:368-376`, `:398-404` | **The chase result's rcode is dropped, and the first lookup's rcode survives the chase.** `_chase_cname` reads only `.answers` of the chase reply; `qstate.return_rcode` still holds `base_rcode` of the original name's lookup. (a) Original lookup SERVFAIL/REFUSED, chase without address, no baked address: the module falls through with the lone CNAME and the stale error rcode, so the client gets that error instead of the lone CNAME that `test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname` describes. (b) Chase answers NXDOMAIN or SERVFAIL and the original was NOERROR: client gets NOERROR with a lone CNAME (or the baked address) where Unbound's iterator would give the target's rcode. Also the chase drops the client's CD bit and is not retried over TCP when the UDP chase reply is truncated (empty answers then mean "no address"). |
| C4 | default | likely | `proxy/dnswire.py:35-57`, `:85`; `proxy/unbound_shim.py:185`, `:189`, `:219` | **Type and class names differ from Unbound's for every type outside the 21-entry table.** `qtype_str` and `rk.type_str` give `TYPE257`, `TYPE35`, `TYPE52`, `TYPE13`, `TYPE99`… where Unbound gives `CAA`, `NAPTR`, `TLSA`, `HINFO`, `SPF`… (memory); `qclass_str` gives `CLASS3` for `CH`. The module writes these strings into `dns_reply.log` and `dnsbl.log` (`get_q_type`, `get_o_type`). Consequence: the type column, and anything that groups or filters on it, changes when the proxy is turned on. The module's own string comparisons (`A`, `AAAA`, `CNAME`, `PTR`, `SOA`, `NS`, `DNSKEY`, `DS`, `NSEC3`) are all in the table, so decisions are not affected. |
| C5 | hostile / supported | suspicion | `proxy/dnswire.py:131-144`; `proxy/unbound_shim.py:170`; `proxy/pfb_dns_proxy.py:353-355` | **`qname_str` is escaped differently from Unbound's.** The shim hands the module `\DDD` and `\.` escapes and passes bytes `0x21-0x7E` raw; Unbound's `dname_str` (memory) prints `?` for anything outside `[A-Za-z0-9-_*]`. The module splits, strips and matches on this string (`rstrip(".")`, `split(".")`, suffix walks). A label holding a literal dot arrives as `a\.b`, which the module's dot-splitting cuts into two labels with a trailing backslash. Consequence: for names with unusual bytes, matching and log text differ between the two hosting modes. Settle: read `dname_str` in the Unbound version pfSense ships. |
| C6 | supported | suspicion | `proxy/pfb_dns_proxy.py:337-338` | **A non-QUERY opcode gets no answer when Unbound is silent.** For opcode ≠ 0 `resolve` returns `await forward(wire)` unchecked. `None` (timeout, connection failure) means no reply at all; a TCP or DoT client then waits on an open connection. The module docstring says silence is a SERVFAIL. No warning is logged on this path either. |
| C7 | latent | sure | `proxy/pfb_dns_proxy.py:220-226`, `:673` | **`bind` reports the wrong reason, or escapes as a traceback, for two inputs.** (a) `socket.gaierror` carries a negative `errno` (for example -2), so `os.strerror(exc.errno)` prints `Unknown error -2` instead of the resolver's message; reached by a `--listen` value that is not an address literal. (b) `--port` has no range check: a port above 65535 raises `OverflowError`, not `OSError`, so it is not turned into `ListenError` and `main` prints a traceback instead of the one-line error. The PHP side passes literals and a checked port. |
| C8 | latent | suspicion | `proxy/pfb_dns_proxy.py:149-157`, docstring `:21-23` | **Supplementary groups are cleared, not set to the user's.** The docstring says "supplementary groups, group and user are set to NAME's"; the code calls `os.setgroups([])`. Any file the module reaches only through a supplementary group of `unbound` becomes unreadable. Also, a non-root start with `--user <self>` fails at `setgroups` (EPERM), though the function docstring says becoming the current user "works" (true for root only). Settle: `id unbound` on pfSense. |
| C9 | latent | sure | `proxy/unbound_shim.py:443-449` | **`install` does not undo itself when `os.chdir` fails.** `_saved` is set, the builtins are injected and `sys.path` is extended before `chdir`, which is outside the `try`. A missing `--module-dir` leaves all of that in place and the next `install` raises "already installed". `boot` does not call `uninstall` for an `install` failure. The daemon exits anyway; an in-process caller (the tests) is left dirty. |
| C10 | latent | suspicion | `proxy/pfb_dns_proxy.py:245-260` | **Replies the proxy builds are never fitted to the client.** `_answer` and `_error` ignore the client's advertised UDP size and the 512-octet limit without EDNS, never set TC, and always advertise 1232. The only large self-built reply is a chased SafeSearch answer (CNAME plus all the target's records, with RRSIGs when DO is set). The EDNS version of the query is not looked at, so a version ≠ 0 query that hits a block gets a version-0 answer instead of BADVERS. |
| C11 | latent | suspicion | `proxy/pfsense_dot.py:50-59`, `:39-47` | **An intermediate CA entry with an empty `crt` turns DoT off.** `_ca_chain` calls `_decode`, which raises `DotConfigError` for an empty field; pfSense's own chain builder appends an empty string and goes on (memory). Consequence: DoT that Unbound served is off under the proxy, with one error line. |
| C12 | supported (forwarding) | suspicion | `proxy/pfb_upstream_observer.py:84-94`; `proxy/pfb_dns_proxy.py:95-96` | **A report larger than the Unix datagram limit is lost silently.** The proxy accepts up to 8 options of 8192 hex digits, but the observer sends one datagram and swallows every `OSError`; FreeBSD's `net.local.dgram.maxdgram` is small (2048 on older releases, memory). An upstream reply with large EDNS options (padding from a TLS upstream is doubled by the hex encoding) can exceed it, and that upstream block is then not logged. Settle: the sysctl value on pfSense 2.8.1. |
| C13 | latent | suspicion | `proxy/dnswire.py:340-344` | **TXT text is split with `shlex`, not with Unbound's zone-text rules.** An apostrophe outside double quotes is a quote character to `shlex` (unbalanced gives `ValueError`, so `set_return_msg` returns False and the query is a SERVFAIL); `\DDD` is not decoded. Only the deprecated `python_control` TXT reply uses TXT, and it quotes its text. `_soa_rdata` accepts `+5` and `1_000` through `int()`. |
| C14 | latent | suspicion | `proxy/pfb_dns_proxy.py:642-659`, `:348-352`, `:337-338` | **A zero-length upstream TCP frame is relayed.** `readexactly(0)` returns `b""`; in `--no-module` mode and on the opcode path it goes to the client as an empty frame or empty datagram. In module mode it is a parse error and a SERVFAIL with a traceback in the log. The upstream is Unbound, so this needs a misbehaving upstream. |
| C15 | supported (slow CI) | likely | `tests/dns_proxy/frontend_helpers.py:327-349` | **`running_proxy`'s watchdog stays armed for the whole test body.** The 10 s `threading.Timer(WATCHDOG, child.kill)` is cancelled only in `finally`, after the `yield`. A test whose start plus body exceeds 10 s gets its proxy killed mid-test and then fails on `child.wait() == 0` or on a connection error, which reads as a product failure. The docstring says the watchdog is for a proxy "that never says it listens". Also the child's stderr pipe is no longer read after the "listening" line, so a child that logs more than the pipe buffer blocks. |
| C16 | latent | suspicion | `tests/dns_proxy/hang_guard.py:22-23` | **The hang alarm raises `TimeoutError`, which the code under test catches.** In-process tests run the proxy in the test's thread; if the alarm fires inside `_forward_udp` (`:626`), `_TcpUpstream.__call__` (`:655`) or `_tcp_client` (`:541`, `:547`), the handler's exception is taken for a network timeout, the one-shot timer is spent, and the hang goes on. |
| C17 | default | likely | `proxy/pfb_dns_proxy.py:353-360` | **outside lens.** The module decides before Unbound sees the query, so a DNSBL-listed name that has a host override or other local data in the Resolver is now blocked; in Unbound-hosted mode local data answers before the python module runs (memory). "Known limits" names only the ACL ordering. |
| C18 | supported | suspicion | `proxy/pfb_dns_proxy.py:350`, `:362`, `:378` | **outside lens.** One warning per query while Unbound does not answer, and one full traceback per query for any exception, go to `dns_proxy.log`, which the PR says is not rotated. An Unbound outage or restart under load grows the log without bound. |
| C19 | hostile | suspicion | `proxy/pfb_dns_proxy.py:447-448` | **outside lens.** The observer socket is bound, then `chmod 0600`: it carries the umask-default mode in between (the scout's note). It is also usable by Unbound only when the proxy runs as Unbound's user; without `--user unbound` it is root-owned 0600 and every report fails silently. |

## 2. Inventory

`H` = holds, `C` = candidate, `A` = assumed, `U` = unexamined. `2nd` marks rows that had the second look.
Obligations: 1 boundaries, 2 decision points, 3 unpictured input, 4 work not lost, 5 equivalence (here: with what
Unbound or pfSense does, since every file is new).

### `dnswire.py`

| Function | Verdict |
|---|---|
| `type_str` | 1-3 H. 5 **C4**. |
| `make_opt` | H. DO is `0x8000` in the TTL field; `_edns_for` masks the same bit. 2nd. |
| `_label_text` / `labels_to_text` | 1-3 H: `.` and `\` escaped, `0x21-0x7E` raw, rest `\DDD`; empty list gives `.`. Round trip with `name_to_labels` holds for every byte, because `\` is only ever followed by `.`, `\` or three digits. 5 **C5**. 2nd. |
| `name_to_labels` / `encode_name` | 1 H: dangling `\`, short `\DD`, value over 255, empty label, 63/64, 255/256 (sum of `len+1` plus root). 3 H: non-ASCII digits either convert or raise `ValueError`; a name without trailing dot is accepted as absolute (intended, the module passes both forms). 2nd. |
| `_read_labels` | 1-3 H: `end` fixed at the first pointer; `target >= cur` rejects self and forward pointers; a pointer back into the same name ends through the 255-octet or 127-hop limit; `0x40`/`0x80` rejected; pointer as last byte rejected. A pointer into the header is accepted (harmless). 2nd. |
| `name_from_rdata` | H for uncompressed rdata, which `_expand_rdata` guarantees for CNAME. |
| `_expand_rdata` / `_NAME_LAYOUTS` | 1-2 H: `cur > end`, fixed-field overrun, `cur != end`. 5 A: the 11 types are the ones Unbound compresses on output (memory); the upstream is always Unbound. Zero-length rdata of these types is rejected; only non-QUERY messages carry it, and those are not parsed. 2nd. |
| `parse` | 1-3 H: short header, 5/11-octet minimum per record, truncated question/record/rdata, zero counts, trailing bytes ignored. 2nd. |
| `encode` / `put_name` | 1 H: offsets recorded only below `0x4000`; root name is one zero octet; folded suffix key. 3 H: counts or rdata above 65535 raise `struct.error` (not reachable from current callers). 4 H. Rdata is written uncompressed, as the docstring says. 2nd. |
| `_txt_rdata`, `_soa_rdata` | 1 H (empty, 255/256, counter range). 5 **C13**. |
| `rr_from_text` | 1-3 H for the five forms the module emits (checked every `DNSMessage` call site in `pfb_unbound.py`: A, AAAA, CNAME, SOA, TXT, always `name ttl IN type rdata`). Names are always whitespace-free because `_label_text` escapes space. 2nd. |

### `pfb_dns_proxy.py`

| Function | Verdict |
|---|---|
| `ensure_stderr_sink`, `boot`, `shutdown` | H. `install` failure path: **C9**. |
| `lookup_user`, `drop_privileges` | Order groups, gid, uid H. **C8**. |
| `_unmapped`, `proxy_endpoints` | H: scope id cut, mapped IPv4 unwrapped on both sides, family mismatch replaced by the client family's unspecified address, so `proxyv2.header` cannot raise. 2nd. |
| `parse_hostport` | H: `::1:5353`, brackets, 0 and 65536 rejected, non-ASCII digits either convert or raise `ValueError`. |
| `Listener.close`, `bind`, `bind_all` | Close-on-failure H; empty result handled by the one caller (`serve`, `:730`); empty DoT list is fine. **C7**. |
| `_edns_for`, `_error`, `_answer` | Flags H against what the module builds (QR, RA, no AA; RD and CD from the query). Question echoed from the query, so 0x20 case is kept. **C10**. `_answer` drops the rcode in `msg.rep.flags`; H because no path reaches `_answer` with an upstream message (an unchanged message is relayed or becomes `_error`). 2nd. |
| `_is_u16`, `_upstream_report` | 1-3 H: non-dict JSON raises `TypeError` (caught), bool rejected, empty client allowed (module falls back to 127.0.0.1, as inside Unbound), `bytes.fromhex` errors are `ValueError`. **C12** for the size bounds. 2nd. |
| `Frontend._operate` | H: only called after the `module is None` return. |
| `Frontend.resolve` | Header guard, QR drop, count limits, parse error to header-only FORMERR: H. Relay test (`is unchanged` and same rcode): H, traced through block-by-CNAME (new message), NXDOMAIN block (rcode changes), plain pass (relay), and state ≠ FINISHED (relay cleared). **C1**, **C3**, **C6**, **C14**. Scout's `struct.error` lead: H, `wire` is at most 65535 octets on both transports and the chase query is small. 2nd. |
| `Frontend._chase_cname` | Precondition, target, rebuild, single second pass: H. `parse` errors land in `resolve`'s `try`. **C3**. 2nd. |
| `Frontend._send` | H: callback kind, relay before rcode test (keeps Unbound's error bytes), bare error otherwise. **C1** for the double call. 2nd. |
| `relay_upstream_response` | H. |
| `serve_observer` | Stale-socket and non-socket branches H. **C19**. |
| `spawn`, `_task_done`, `serve_listeners`, `stop` | H. A task cancelled before its first step never runs `_handle`'s `finally`; only at shutdown. |
| `_turn_away`, `_tcp_client` | Cap `>=`, slot held during handshake, zero-length frame ignored, `TimeoutError` from `drain` caught (it is an `OSError`), cleanup in `finally`: H. A: `StreamWriter.start_tls` handshake timeout surfaces as an `OSError` subclass (not checked against 3.11 source). 2nd. |
| `_UdpServer` | Counter up once, down in `finally`, flag reset at zero: H. 2nd. |
| `_ObserverServer`, `_ReplyCatcher`, `_forward_udp` | H: id match, `done()` guards, connected socket, transport closed in `finally`. |
| `_TcpUpstream.__call__`, `close` | **C2**, **C14**. No request stays unanswered on a kept connection (every failure closes), so replies cannot be mismatched: H. 2nd. |
| `parse_args`, `_dot_setup`, `serve`, `main` | Order (user lookup, DoT context, bind, drop, boot) H; DoT failure leaves plain listeners H. `--port`/`--timeout` unchecked: **C7**. A boot failure is a traceback and exit 1 through the interpreter, not through `main`'s handler (not filed: same exit status). |

### `unbound_shim.py`

| Function | Verdict |
|---|---|
| Constants, `_PKT_WIRE` | H against the module's use (`PKT_QR`, `PKT_RA`, `PKT_RD` only); values A (not checked against `interface.i`). |
| `_registrar`, cache no-ops | H: `storeQueryInCache` returns True, so the module takes the restart path. |
| `RRSets.__getitem__` | H: every module read is `rrsets[0]` or `rrsets[i]` with `i < an_numrrsets`. 2nd. |
| `reply_info`, `query_info` | `qname_list` adds the root label, raises on non-UTF-8 as the module expects: H. `qtype_str`/`qclass_str`: **C4**. `qname_str`: **C5**. |
| `_build_rrsets` | Counts, RRs before RRSIGs (`insert(count)` then `append`), OPT skipped before its TTL: H. 5 A: an RRSIG that precedes its covered RRs, or whose set is absent, becomes its own `RRSIG` set, where Unbound makes a set of the covered type (memory); Unbound's output never orders records that way. 2nd. |
| `DnsMsg`, `from_message` | H. The `ValueError` branch is unreachable from `resolve` (fallback given). |
| `DNSMessage.set_return_msg` | H: failure leaves `return_msg` untouched; flag mapping correct; `default_ttl` unused (the module always writes a TTL). 2nd. |
| `module_qstate`, `ExtState`, `EdnsOpt` | H. |
| `fire_reply_callback`, `fire_query_response` | H: `rep` None passed through; exceptions logged. |
| `install`, `uninstall` | Restore of builtins, `sys.modules`, `sys.path`, callbacks H. **C9**. |

### Other production files

| Function | Verdict |
|---|---|
| `proxyv2.header` | H: `0x11/0x12/0x21/0x22`, lengths 12 and 36, family check. 2nd. |
| `pfb_upstream_observer`: `init_standard`, `deinit`, `inform_super`, `operate`, `relay_upstream_response` | H: `reply_list` None gives `""`; non-blocking send; warn once. **C12**. A: `query_reply.addr` is the PROXYv2 client inside Unbound (the PR's live smoke says so). |
| `pfsense_dot`: `_text`, `_decode`, `read_settings`, `_refuse_passphrase`, `server_context` | H: missing `<unbound>`, empty ref, unknown ref, bad base64, port fallback to 853. `_ca_chain`: loop and missing CA end the chain H; **C11**. A: an exception raised in the password callback propagates out of `load_cert_chain`. |

### Tests (`tests/dns_proxy/`)

| File | Verdict |
|---|---|
| `hang_guard.py` | **C16**. |
| `conftest.py` | H (read whole). |
| `frontend_helpers.py` | Builders and fakes H; `running_proxy` **C15**. |
| `frontend_constants.py`, `dot_helpers.py`, and the 14 `test_*.py` files | U, apart from the test names of `test_dnswire.py`, `test_unbound_shim.py`, `test_hostile.py`, `test_safesearch.py`, read to see which boundaries exist. Not covered by any test name: timeout on a reused upstream connection (C2), error rcode from Unbound with the reply callbacks counted (C1), chase rcode (C3). |

## 3. Outside my lens

- C17, C18, C19 above carry a mechanism.
- A wildcard `--listen` (0.0.0.0 or ::) would answer UDP from whichever source address the kernel picks; the PHP side passes specific addresses only.
- The proxy never checks that a relayed TCP reply carries the query's id; it relies on one query per connection at a time.

## 4. Not checked

- 16 of the 19 test files (see the table).
- Unbound and pfSense source: every "memory" mark above (iterator leaving `return_msg` NULL on errors, `dname_str` output, sldns type names, compressible types, local data before the python module, `ca_chain()`).
- CPython 3.11 `StreamWriter.start_tls` and `load_cert_chain` password-callback behaviour.
- FreeBSD specifics: `net.local.dgram.maxdgram`, groups of the `unbound` user.
- The PHP, rc and UI parts, beyond the command line that launches the proxy (`pfblockerng.inc:4033-4061`).
