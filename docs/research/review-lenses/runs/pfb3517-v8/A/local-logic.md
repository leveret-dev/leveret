# Focused review: lens `local-logic`, run A

Target: pfBlockerNG#3517 (DNS proxy), head `8ce115ea`, Python part. Nothing was run; every verdict is from
reading. Paths are relative to `src/usr/local/pkg/pfblockerng/dns_proxy/` unless they start with `tests/`.
The pre-walk subagent ran and its list was used (its item 2 became candidate 6; its item 1 was examined and
judged to hold, see inventory row `_answer`).

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| 1 | default | sure | `pfb_dns_proxy.py:643-659` (`_TcpUpstream.__call__`) | The retry is keyed on `reused` only, not on the kind of failure. A read timeout on a reused upstream connection is retried on a fresh connection. The comment says only "a connection Unbound closed while idle gets one fresh try, nothing else does". | TCP or DoT client sends a second query on its connection; Unbound takes longer than `--timeout` to answer it (slow or dead authoritative). | The query is sent to Unbound twice and the client waits 2 x timeout (10 s by default) before its SERVFAIL, instead of 5 s. | `except (OSError, IncompleteReadError, TimeoutError)` treats all three alike; `reused` is true for any second query. |
| 2 | default | likely | `pfb_dns_proxy.py:368-372, 409-413` (`resolve`, `_send`) with `pfb_unbound.py:3480-3525, 7691-7693` | A SERVFAIL that Unbound returns is handed to the module as a non-empty `return_msg` with `return_rcode = 2`. The MODDONE pass then logs a `reply` row with the client address and counts the query; `_send` then fires `reply_servfail`, which logs a `servfail` row and counts the query again. | Any client query that Unbound answers SERVFAIL. | Two rows in `dns_reply.log` and the resolver query counter incremented twice for one query. Inside Unbound the iterator leaves `return_msg` empty, so the first pass is logged as the resolver (127.0.0.1) and is not counted. | Counter increment is `if pfb["sqlite3_resolver_con"] and q_ip != "127.0.0.1"`; both paths pass a client address here. Settle: one SERVFAIL through the booted module, count `pfb_log` rows and `pfb_db_enqueue` calls. |
| 3 | supported | suspicion | `pfb_dns_proxy.py:245-247, 399-402` (`_edns_for`, `_chase_cname`) | The chase query advertises a fixed EDNS size of 1232 (or no EDNS), not the client's size, and the TC bit of the chase reply is never looked at. The final answer is built from whatever records came back, with flags taken from the planted message. | SafeSearch CNAME redirect over UDP where the target's answer is large (truncated by Unbound), or the client advertised less than 1232. | The client gets a partial or empty answer with TC clear (so it never retries over TCP), or a UDP reply larger than it said it accepts. | `answers = dnswire.parse(wire).answers`; `DnsMsg(planted.qinfo, planted.rep.flags, ...)`. Settle: chase reply with TC set and no answers; the module falls to the baked address instead of signalling truncation. |
| 4 | supported | suspicion | `pfb_dns_proxy.py:399` (`_chase_cname`) | The chase query carries RD only; the client's CD bit is not copied, and the chase reply's rcode is discarded. | Client sends CD=1 for a SafeSearch CNAME name whose target fails validation. | The client that asked for checking disabled gets the baked address instead of the unvalidated answer. `tests/dns_proxy/test_safesearch.py:144-153` pins RD-only, so this may be intended. | Differs from the first forward, which is the client's own bytes. |
| 5 | latent | suspicion | `pfb_dns_proxy.py:382` (`resolve` calls `_send` outside the `try`) | Everything `_send` does (`_error`, `_answer`, `dnswire.encode`) runs after the `except Exception` block has ended. | Any exception while encoding the reply (a name or a number `encode` rejects). | UDP: the task dies with "query task failed" and the client gets no reply at all. TCP/DoT: the handler exits with an unhandled exception and the connection is closed. No SERVFAIL. | I found no input that makes `encode` raise today (parsed names round-trip, text RRs are validated in `rr_from_text`). Nothing prevents it either. |
| 6 | latent | sure | `pfb_dns_proxy.py:179-183` (`parse_hostport`) | `rpartition(":")` plus bracket stripping accepts strings that are not HOST:PORT: `"::1"` gives `(":", 1)`, `"[]:53"` gives `("", 53)`, `"[x:53"` gives `("x", 53)`. | `--upstream ::1` (IPv6 loopback without a port). | Startup succeeds; every forwarded query then fails to connect and is answered SERVFAIL, instead of a usage error at start. | `not host` is tested before the brackets are removed. |
| 7 | latent | likely | `pfb_dns_proxy.py:220-226` (`bind`), `:673` (`--port`) | (a) `os.strerror(exc.errno)` is applied to `socket.gaierror`, whose `errno` is an EAI code, not an errno. (b) `--port` has no range check: a port above 65535 raises `OverflowError`, which is not an `OSError`, so it is re-raised. | (a) `--listen` with a string that does not resolve. (b) `--port 70000`. | (a) The warning names an unrelated reason (EAI_NONAME is 8 on FreeBSD: "Exec format error"). (b) A traceback instead of "cannot listen on ...", and the supervisor restarts it every 5 s. | Rests on memory of FreeBSD's EAI values. Settle: `bind("no.such.host.invalid", 0, udp=True)` and read the message. |
| 8 | latent | sure | `unbound_shim.py:443-449` (`install`) with `pfb_dns_proxy.py:119` (`boot`) | `os.chdir(module_dir)` and `sys.path.insert` run before the `try` that calls `uninstall()`. `boot()` also calls `install()` before its own `try`. | `--module-dir` does not exist (or is not searchable by the dropped user). | `FileNotFoundError` propagates with the builtins still injected, `sys.path` changed and `_saved` set, so a second `install()` in the same process raises "shim already installed". In production the process exits with a traceback; in a test process the state leaks into later tests. | `test_install_failure_leaves_nothing_behind` covers only a failing import. |
| 9 | default | sure (mechanism), suspicion (consequence) | `pfb_dns_proxy.py:149-157` (`drop_privileges`) | `os.setgroups([])` removes every supplementary group. The module docstring (line 21-22) says the supplementary groups "are set to NAME's". | The shipped rc file starts the proxy with `--user unbound` (`pfblockerng.inc:4061`). | The process runs without any supplementary group of `unbound`; a file reachable only through such a group cannot be opened by the module. Code and documentation disagree. | `os.initgroups(name, gid)` is what "set to NAME's" would be. |
| 10 | default | likely | `dnswire.py:35-57, 85-86` (`type_str`), used by `unbound_shim.py:184-185, 219` | The type-name table has 21 entries; every other type reads `TYPE<n>`. Unbound prints mnemonics for all registered types (CAA, NAPTR, TLSA, SSHFP, HINFO, SPF, LOC, ...). | A client queries CAA (or any type not in the table). | The type columns of `dns_reply.log` show `TYPE257` where the same module inside Unbound logs `CAA`; anything that filters the log by type name sees a different value in proxy mode. | Rests on memory of sldns type names. `tests/dns_proxy/test_unbound_shim.py:200` asserts `TYPE65280`, which Unbound prints the same way, so the gap is untested. |
| 11 | hostile | suspicion | `dnswire.py:131-140` (`_label_text`), `unbound_shim.py:168-172` (`qname_str`) | The shim gives the module an escaped presentation name (`\DDD`, `\.`, `\\`). As far as I remember, pythonmod's `qname_str` comes from `dname_str()`, which prints `?` for every byte outside `[A-Za-z0-9-_*]`. | Query whose labels contain other bytes, for example an escaped dot inside one label (`x\.blocked.example`). | The module sees backslashes and digits it never sees inside Unbound; it splits names on `.`, so a single label `x.blocked` under `example` is matched as a subdomain of `blocked.example`, and log lines differ. | Rests on memory of Unbound's source. Settle: read `pythonmod/interface.i` (`dnameAsStr`) and `util/data/dname.c` (`dname_str`). |
| 12 | latent | suspicion | `unbound_shim.py:205-225` (`_build_rrsets`) | An RRSIG is attached only when the set it covers was already seen earlier in the same section. Otherwise it becomes an rrset of type `RRSIG`, counted in `an_numrrsets`, and it can be first. Also the minimum TTL is 0 for a message with no records. | Reply in which an RRSIG precedes the record it covers, or covers a type absent from that section (a type RRSIG query, a truncated reply). | `rep.rrsets[0].rk.type_str` reads `RRSIG` (the module logs it as the answer type) and `an_numrrsets > 1` turns true for a one-set answer, which starts the module's CNAME walk. | Unbound groups RRSIGs with their set regardless of order. Settle: `DnsMsg.from_message` with `[rrsig, a_rr]`. |
| 13 | supported | sure | `pfb_dns_proxy.py:553-554, 587-588` | `tcp_overloaded` is cleared only when no client connection remains, `udp_overloaded` only when no UDP query is in flight. | A box that always has at least one client connected (DoT clients keep connections open) hits the TCP cap a second time. | Only the first overload is ever logged; later ones turn connections away with no log line, possibly for weeks. | "one line per burst" needs a reset when the count drops below the cap, not at zero. |
| 14 | hostile | suspicion | `pfb_dns_proxy.py:652` (`await self._writer.drain()`), outside lens | The upstream drain has no timeout, unlike the reads beside it. | A 64 KiB query over TCP while Unbound does not read. | The client connection hangs with its slot held until the client's own idle timeout cannot fire (the handler is not reading). | Not probed further. |
| 15 | latent | sure | `dnswire.py:366-380` (`rr_from_text`), `unbound_shim.py:260-285` (`DNSMessage`) | Only the exact form `name ttl IN type rdata` with five types is accepted, and `default_ttl` is stored but never used. Unbound's parser accepts a missing TTL (using `default_ttl`), a missing class, and every type. | A module version that appends `"{} IN A {}"` or an MX/PTR/NS record. | `set_return_msg` returns False, the module sets MODULE_ERROR, the client gets SERVFAIL where Unbound would answer. | The shipped module writes only the accepted form today. |
| 16 | supported | suspicion | `dnswire.py:340-344` (`_txt_rdata`) | TXT rdata is split with `shlex.split`, which is shell quoting, not zone-file quoting: `\DDD` is not decoded, an apostrophe outside quotes opens a quote, and a string over 255 octets fails instead of being a second string. | Legacy `python_control` reply (`pfb_unbound.py:7501`), whose text includes the queried name, which may contain `"` or `\`. | The reply text differs from Unbound's, or `set_return_msg` fails and the control query is answered SERVFAIL after the command already ran. | Settle: `rr_from_text('x. 0 IN TXT "a\\"b c\\032d"')` against Unbound's result. |
| 17 | latent | likely | `tests/dns_proxy/hang_guard.py:19-23` | The alarm handler raises `TimeoutError`, an `OSError` subclass that the code under test catches on purpose (`pfb_dns_proxy.py:541, 547, 626, 655`). | A test hangs while the interpreter is inside one of those `try` blocks when SIGALRM arrives. | The alarm is swallowed as an ordinary timeout, the timer is one-shot, and the test keeps hanging: the guard does not do its job. | Settle: raise a dedicated `BaseException` subclass, or re-arm the timer. |
| 18 | latent | suspicion | `tests/dns_proxy/frontend_helpers.py:204-217, 231-232` (`FakeProxyUpstream`) | `silent=True` is honoured only by the UDP side; the TCP handler always answers. | A test that wants a silent upstream and queries over TCP or DoT. | That test would pass or fail for the wrong reason (the upstream answers). | Settle: grep the tests for `silent=True` used with `tcp_exchange` or `dot_exchange`. |
| 19 | latent | sure | `pfb_dns_proxy.py:678` (`--timeout`) | `type=float` with no bounds: 0, a negative number and `nan` are accepted. | `--timeout 0`. | Every forwarded query times out at once and is answered SERVFAIL. | `asyncio.wait_for(..., 0)` raises immediately unless the future is already done. |
| 20 | hostile | sure | `pfb_dns_proxy.py:245-247` (`_edns_for`) | The reply OPT is always version 0, size 1232; the query's EDNS version is not checked. | Query with EDNS version 1 for a blocked name. | The proxy answers NOERROR with the block address, while the same query for an unblocked name is answered BADVERS by Unbound. | Minor; a resolver probing EDNS support sees inconsistent behaviour. |
| 21 | latent | suspicion | `pfb_dns_proxy.py:575-584` (`_UdpServer._handle`), outside lens | Replies go out with `sendto` on the listening socket, and the PROXYv2 destination is the socket's own name. | `--listen 0.0.0.0` or `::` on a multi-homed box. | The kernel picks the reply's source address, which may not be the address the client asked, and Unbound is told the destination was `0.0.0.0`. The shipped PHP passes specific addresses. | Not probed further. |
| 22 | latent | sure | `pfsense_dot.py:50-59` (`_ca_chain`) | The docstring says a missing CA ends the chain, but a `<ca>` entry that exists with an empty `<crt>` raises `DotConfigError` through `_decode`. | A certificate whose `caref` names a CA entry without certificate text. | DoT is turned off entirely, where the chain was documented to end there. | `_decode` raises on empty text. |
| 23 | latent | sure | `pfb_dns_proxy.py:759-762` (`serve`) | `shutdown(module)` runs only if `await frontend.stop()` returns normally. | `stop()` raises (an `OSError` other than `FileNotFoundError` from unlinking the observer socket, or cancellation). | The module's `deinit` is skipped: its worker threads and databases are not closed and the shim stays installed. | A nested `try/finally` would keep both. |

## 2. Inventory and verdicts

Obligations: O1 boundaries, O2 decision points, O3 unpictured input, O4 work not lost, O5 equivalence (here:
equivalence to what Unbound's pythonmod gives the module, since nothing is a rewrite of earlier code).

### `dnswire.py`

| Function | Verdict |
|---|---|
| `type_str` | O5 fails: candidate 10. |
| `make_opt` | Holds: fixed fields. |
| `_label_text`, `labels_to_text` | O1/O2 hold (0x20 and 0x7F escaped, `.` and `\` escaped, root is `.`). O5: candidate 11. |
| `name_to_labels` | O1 holds: 63/64-octet label and 255/256-octet name are both tested by the code (`sum(len+1)+1 > 255`). Dangling escape, empty label, empty string raise ValueError. O3: `str.isdigit()` admits non-ASCII digits, but the outcome is still an accepted number or ValueError; no wrong result that matters. A non-ASCII character is encoded as UTF-8 (the module's latin-1 decoded CNAME names would be re-encoded differently, but the module answers with the original name). |
| `encode_name`, `name_from_rdata` | Hold; `name_from_rdata` is only fed rdata built by `encode_name`. |
| `_read_labels` | O1/O2 hold: truncated name, truncated pointer, forward and self pointer, hop limit 127, 255-octet limit, reserved label types. `end` is fixed at the first pointer. A pointer into the 12-byte header is accepted; harmless. |
| `_expand_rdata` | Holds: name overrun, fixed-field overrun and length mismatch are all rejected; other types are copied. Assumed: Unbound compresses only the RFC 1035 types (memory). |
| `parse` | O1 holds: minimum sizes 5 and 11 are exact; every length is checked before the read. Trailing bytes ignored as documented. |
| `encode` | Holds: offsets recorded before the label is written, pointers only below 0x4000, case-insensitive match. Raises on a bad name or oversized field: candidate 5. |
| `_txt_rdata` | Candidate 16. |
| `_soa_rdata` | Holds for the module's `DNSBL_NODATA_SOA_RDATA` (7 fields, numbers in range). |
| `rr_from_text` | O2 holds for the accepted form; candidate 15 for the rest. |

### `unbound_shim.py`

| Function | Verdict |
|---|---|
| log functions, `_registrar`, cache no-ops | Hold. |
| `RRSets.__getitem__` | Holds: out-of-range and negative integers read as None; slices pass through. |
| `reply_info`, `query_info` | `qname_list` holds (root label included, raises on non-UTF-8 as documented). `qname_str`: candidate 11. `qtype_str`: candidate 10. |
| `_build_rrsets` | Section counts and data layout hold (RRs before RRSIGs, 2-byte length prefix). Candidate 12 for RRSIG order and the empty-message TTL. |
| `DnsMsg.__init__`, `from_message` | Hold: CD cleared, OPT removed, fallback question used. |
| `DNSMessage.set_return_msg` | Holds for the module's calls; leaves `return_msg` untouched on failure. Candidate 15. |
| `module_qstate`, `ExtState`, `EdnsOpt` | Hold. |
| `fire_reply_callback`, `fire_query_response` | Hold: exceptions logged, missing callback is a no-op. |
| `install`, `uninstall` | Candidate 8; otherwise restore order holds. |

### `pfb_dns_proxy.py`

| Function | Verdict |
|---|---|
| `ensure_stderr_sink`, `boot`, `shutdown` | Hold, except the `install()` gap in candidate 8. |
| `lookup_user`, `drop_privileges` | Order holds; candidate 9. |
| `_unmapped`, `proxy_endpoints` | Hold: mapped addresses, scope ids, mixed families. |
| `parse_hostport` | Candidate 6. |
| `bind`, `bind_all` | Close-on-error holds; candidate 7. |
| `_edns_for`, `_error` | Hold; candidate 20. |
| `_answer` | Holds: the rcode is not copied from `msg.rep.flags`, but every message that reaches it is built by the module or by `_chase_cname` from the planted flags, which carry no rcode (pre-walk item 1 examined: no defect found). |
| `_is_u16`, `_upstream_report` | Hold: every field is type- and size-checked, all failures become ValueError. |
| `Frontend.resolve` | Header checks hold (QR, opcode, exactly one question, 8/9 other records). Relay decision holds: the module replaces `return_msg` or changes `return_rcode` whenever it changes the answer; in-place edits touch only `rep.security`. Candidates 2 and 5. |
| `_chase_cname` | Guard on the planted message holds; second restart becomes SERVFAIL. Candidates 3 and 4. |
| `_send` | rcode/message matrix holds. Candidate 2. |
| `relay_upstream_response`, `serve_observer` | Hold. |
| `spawn`, `_task_done`, `serve_listeners`, `stop` | Hold for local logic. |
| `_turn_away`, `_tcp_client` | Cap check and slot accounting hold (no await between check and add). Candidate 13. |
| `_UdpServer` | Counter balanced by `finally`. Candidates 13 and 21. |
| `_ReplyCatcher`, `_forward_udp` | Hold. |
| `_TcpUpstream` | Candidates 1 and 14. |
| `parse_args`, `_dot_setup`, `serve`, `main` | Candidates 7, 19, 23; otherwise hold. |

### Small modules

| Function | Verdict |
|---|---|
| `proxyv2.header` | Holds: family and transport nibbles, length 12/36. |
| `pfsense_dot._text`, `_decode`, `read_settings`, `server_context` | Hold: port bounds 1-65535 else 853, base64 and TLS errors mapped to `DotConfigError`. Assumed: a raising password callback propagates out of `load_cert_chain` (memory of CPython). |
| `pfsense_dot._ca_chain` | Candidate 22. |
| `pfb_upstream_observer.*` | Hold: every event sets a state; send errors are swallowed. |

### Tests

| File | Verdict |
|---|---|
| `conftest.py`, `frontend_constants.py`, `dot_helpers.py` | Hold. |
| `hang_guard.py` | Candidate 17. |
| `frontend_helpers.py` | Candidate 18; otherwise holds. |
| `test_dnswire.py`, `test_proxyv2.py`, `test_unbound_shim.py`, `test_safesearch.py` | Read whole; assertions are on observable values. No candidate. |
| The other ten test files | Unexamined beyond a pattern search (see "Not checked"). |

## 3. Outside my lens

- Observer socket is bound, then `chmod 0600`: a short window with umask permissions (`pfb_dns_proxy.py:447-448`).
- `stop()` does not cancel or await TCP handler tasks before `shutdown(module)` runs.
- `MAX_REPORT_OPTION_HEX` allows reports far larger than a Unix datagram carries on FreeBSD; oversized reports are lost silently on the sending side.

## Not checked

- Nothing was executed; no candidate was reproduced.
- Unbound's source was not consulted (no fetch tool without a second subagent). Candidates 10 and 11, and the compression assumption in `_expand_rdata`, rest on memory.
- Whether pythonmod's `query_reply.addr` is the PROXYv2 client address or the proxy's address inside Unbound. If it is the proxy's, every upstream-block row names 127.0.0.1.
- Ten test files were only searched for weak patterns, not read line by line: `test_connection_limits.py`, `test_dot.py`, `test_frontend_e2e.py`, `test_hostile.py`, `test_integration_unbound.py`, `test_listen_errors.py`, `test_no_module.py`, `test_privilege_drop.py`, `test_unbound_clause_shape.py`, `test_upstream_observer.py`.
- The PHP and rc side, beyond the one command line that starts the proxy.
