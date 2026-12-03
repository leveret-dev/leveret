# Claims versus code · Run B

Reviewed snapshot `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Paths below are relative to that snapshot. Bare Python filenames refer to the two directories in the brief.

## Candidates

| Reach | Confidence | Location | Scenario, consequence and basis |
|---|---|---|---|
| supported | sure | `test_no_module.py:1`, `pfblockerng.inc:12532,4061` | The amended pfBlockerNG/pfBlockerNG#3515 requires proxy-only operation with DNSBL disabled. The Python CLI implements it, but the apply predicate requires DNSBL mode enabled, the generated service omits `--no-module`, and the CLI defaults to loading DNSBL. Disabling DNSBL restores the Resolver. Operators cannot select the mode proven by the CLI and Docker tests. |
| supported | sure | `pfblockerng_dnsbl.php:2873`, `tests/smoke/ui/test_render_smoke.py:1994` | The amended issue requires the pfB-DNS tab and removal of the DNSBL-page checkbox. The shipped page and its render assertion both require the old placement. A passing render test certifies the superseded UI. |
| default | sure | `pfblockerng.inc:12479–12490` | The issue specifies writing Resolver port 5353. The implementation preserves the configured Listen Port, overrides the effective default to 5354 and adds PROXYv2 listeners at 5353. The PR discloses the firewall-local reason and the smoke tests assert this design. The issue's configuration acceptance criterion still disagrees. |
| supported | sure | `unbound_shim.py:449`, `test_unbound_shim.py:346` | A missing or inaccessible module directory raises at chdir after builtins, sys.path and the installed-state marker change, before the cleanup handler starts. An in-process retry sees “shim already installed.” The test enters an existing directory and raises during module execution. On that covered failure the CWD also remains changed if the caller started elsewhere. |
| supported | sure | `unbound_shim.py:210`, `test_unbound_shim.py:294` | When a DNSSEC signature precedes its covered records within a section, the shim creates a separate RRSIG RRset. It only attaches signatures to a previously encountered set. MODDONE and reply logging see different counts/order, and the first logged answer type can become RRSIG. The test only sends the covered RR first. |
| supported | sure | `test_unbound_clause_shape.py:75,128` | The “only loopback” integration assertion filters the socket inventory to 127.0.0.1 and ::1 before comparing it. Extra wildcard or interface listeners would disappear from the observation. The assertion proves the expected sockets on those two addresses only. |
| supported | sure | `pfb_dns_proxy.py:153`, `test_privilege_drop.py:48` | The CLI says it installs the account’s supplementary groups. It clears the list and sets the primary GID/UID. Files accessible only through a supplementary group can become inaccessible. Even root-to-root can lose supplementary groups despite the “changes nothing” comment. |
| supported | sure | `pfb_dns_proxy.py:338` | A forwarded non-QUERY opcode receives no response if Unbound times out. This path directly returns the forwarding result before either mode's SERVFAIL handling. Clients using another opcode see a timeout despite the documented silence-to-SERVFAIL contract. |
| supported | sure | `pfb_dns_proxy.py:339` | The advertised “every query” forwarding has a record-count exception in both modes. A standard query carrying more than eight records outside the question section receives local FORMERR without consulting the configured Resolver. The hostile-input tests explicitly pin the policy, which the operator-facing description omits. |
| supported | sure | `pfb_dns_proxy.py:652` | The timeout advertised as a wait for Unbound is applied separately to connect, length and payload. The upstream write drain has no deadline, and a reused connection gets a fresh attempt after any handled failure. A stalled upstream can keep a client slot beyond the configured timeout; a response lost after processing can cause a second delivery. The comment at 657 describes only an idle close. |
| supported | sure | `pfb_dns_proxy.py:399–403` | A truncated UDP SafeSearch chase is reduced to its answer list. The proxy drops the TC flag and builds a new message with the planted flags. A target that needs TCP can yield the baked address or an incomplete CNAME answer, with no truncation signal for the client to retry. |
| supported | sure | `pfsense_dot.py:102–110`, `pfb_dns_proxy.py:724` | If the temporary directory or PEM files cannot be created or written, OSError escapes the certificate-load handler. TLS setup precedes plain bind and the outer handler only catches DotConfigError, so a temp-storage failure takes down plain DNS too. |
| supported | sure | `pfsense_dot.py:45–47` | A non-ASCII character in base64 certificate text raises ValueError during string conversion; only binascii.Error is translated. A damaged certificate entry thus bypasses the intended DoT-only failure handling. Extremely long decimal tlsport text has a similar uncaught conversion path at line 86 on Python with the integer digit limit enabled. |
| supported | sure | `pfb_upstream_observer.py:84–94`, `pfb_dns_proxy.py:277–291` | The observer sends a projection of the response (first mesh client, flags, name, type and options), with best-effort delivery. It suppresses send errors. The receiver rejects whole reports over its option limits even when the relevant EDE was present. A legitimate blocked response can produce no row/counter. This qualifies both “each raw upstream response” and the PR's logging guarantee. |
| supported | sure | `pfb_dns_proxy.py:288`, `dnswire.py:36` | Observer reports omit qclass and rebuild an IN query by default. The limited type-name map turns types such as CAA into TYPE257. The unchanged module uses qtype_str in its upstream-block log. Operators can therefore see numeric labels where they expect an ordinary RR mnemonic. |
| default | sure | `pfb_dns_proxy.py:553,587` | Both overload warnings re-arm only after occupancy reaches zero. Two distinct overload periods separated by ample spare capacity but continuous baseline traffic produce a warning for the first period alone. The tests drain clients fully before the next burst. |
| supported | sure | `pfb_dns_proxy.py:245,258`, `test_frontend_e2e.py:95` | The test titled “clears RD and echoes EDNS” starts with RD already clear and checks only the presence of OPT. The code copies RD and constructs a new OPT with the default size and the DO bit. It cannot prove RD clearing or retention of the client's EDNS options/size. |
| supported | sure | `pfb_dns_proxy.py:208` | Binding before the module boots queues UDP only up to the kernel receive-buffer limit. Nothing drains the queue during boot. The comment promising that no datagrams are lost overstates startup behavior. |
| supported | sure | `pfblockerng.inc:4115,12226`, `pfb_dns_proxy.py:736,751` | Apply waits for a live PID. The child can have a PID while loading its module or before it starts processing queries. Convergence can be reported while DNS is still unavailable, including in the interval before a failed boot exits. |
| supported | sure | `test_integration_unbound.py:291` | The refused-subnet test only uses a name that the module forwards. Its broad title obscures the PR's acknowledged DNSBL-before-ACL exception. It proves refusal over UDP and TCP for the forwarded case. |
| default | sure | `test_dnswire.py:38,72` | The module description says packet fixtures are hand-built to provide an independent oracle. The multi-record response and the truncation family use the implementation's encoder, and the round-trip assertion reuses it. Some other tests do have independent byte vectors; independence varies by case. |
| supported | sure | `test_integration_unbound.py:43–48,174–179` | The Docker build uses a mutable Debian base and unversioned Unbound packages, and reuses an existing image by local tag. Two machines can exercise different resolver versions. Those tests cannot establish the exact pfSense/Unbound version or universal behavior claimed from historical probes. |
| supported | sure | `pfb_dns_proxy.py:183`, `test_frontend_e2e.py:383` | parse_hostport strips a leading and trailing bracket independently. An unmatched bracket can silently normalize to a valid host despite the test's “rejects garbage” claim. The covered invalid cases are missing separator, nonnumeric port and out-of-range port. |
| supported | sure | `pfblockerng.inc:4040,4136`, `pfsense_dot.py:75` | Certificate and TLS port are read from live XML at Python startup. The generated rc text contains only the XML path and the DoT switch. A renewal or TLS-port-only change leaves that text identical, so quiet apply keeps serving the old certificate/port until another restart. The PR mentions renewal but also describes serving the saved certificate and port. |
| latent | sure | `dnswire.py:300,327–333` | “Compressing owner names against everything already written” is too broad. Only question and owner suffixes enter the compression dictionary. An earlier uncompressed name in RDATA is not reused, so replies can be larger than claimed. |
| latent | sure | `dnswire.py:201,221–235` | Strictly backward pointer jumps alone do not prove a name cannot cycle: traversal also advances over labels. The implementation still terminates through its hop and expanded-length limits. The explanatory invariant is false. |
| supported | sure | `test_unbound_clause_shape.py:78–90`, `hang_guard.py:20` | Clause-shape tests invoke the Docker build from the test body with a 900-second allowance under a 60-second autouse alarm. On a cold image a normal build can fail early, despite the guard documentation saying the Docker build is outside its deadline. |

## Inventory and verdicts

The per-file appendix below indexes test names, their actual assertion locations, and source comments/docstrings in descending path order. Rows marked **assumed** have source evidence for the example but lack proof for their full platform or input range. Rows marked **unexamined** carry no affirmative verdict. Historical execution results are distinct from the test definitions at this head.

| Claim group | Implementation, range and cross-check | Verdict on disclosure and verification |
|---|---|---|
| Listener types, PROXYv2 identity | The header builder serializes family, transport, paired addresses and ports. UDP uses one connected upstream socket per forwarded query. TCP and DoT keep a per-client connection. Fixed IPv4/IPv6 byte vectors and Docker ACL/log assertions exercise the contract. | Holds for tested endpoints. Wildcard cross-family normalization substitutes the unspecified destination. No pfSense replay. |
| SafeSearch, CNAME checks, cache | NEW/MODDONE drive the shipped module. One chase preserves the DO bit and carries the same forwarding callback. The shim's cache operations are no-ops. The shipped module still receives a combined answer and applies its fallback. | Holds for fixture outcomes. Truncated chase and reordered signature exceptions are listed above. |
| Caps, timeout, privilege drop and bind order | One shared client set is checked before TLS, one UDP counter before scheduling, default limits 128/512, TLS handshake timeout 10 s. CLI default has no drop, while the shipped command passes unbound. Each plain bind requires both transports on that address. | Holds for admission, handshake deadline and ordinary per-address bind failures. Exceptions for groups, logging, temporary files, boot queues and upstream timeouts above. |
| Observer and module channels | Callback registration, send/parse, classification and owner-mode chmod are present. Module init occurs after chdir and privilege drop. The shipped module owns reload/control/query watchers. Replies generated locally can precede Resolver ACL processing. | Holds for the successful report path. Delivery, attribution on a missing client, and per-client counting are qualified by the receiver and per-fetch behavior. |
| DNSBL toggle, resolver lifecycle, high availability | Registry/UI, module gating, saved-key restore, resolver clause and daemon launcher support the PR's original DNSBL-coupled design. Config lock failure returns with a notice. A surviving process retains the snapshot. | Conflicts with amended issue and port criterion as listed. XMLRPC replication, every wizard/uninstall path and every platform-generated IPv6 grant remain assumed. |
| Service and quiet apply | Package XML registers status/rc, daemon has both pidfiles, wrapper execs the package-selected interpreter. ensure-running regenerates the script and compares the text. | Holds at source for command and process checks. PID/readiness and TLS-change qualifications above. Redirect and all tunnel/interface cases lack independent live proof here. |
| Off-mode unchanged; prototype and module byte identity | Test fixtures symlink the shipped module. Current off-mode code can register a stopped Services row as the PR discloses. | No parent or prototype tree in this snapshot. Byte identity, historical migration equivalence and blanket off-mode equivalence are unverified. |
| Evidence counts and provenance | Counted 16 test definitions in the live smoke file. It asserts restore, real client logging over three transports, EDE, loopback, concurrent policy and whitelist swaps. The UI test checks the older DNSBL page. | Source shows the intended checks. No accessible VM run transcripts, red/mutation logs, reviewer dispositions or uncommitted redirect probe establish the claimed outcomes at this head. The PR itself cites an earlier gate SHA. |
| pfBlockerNG/pfBlockerNG#3513 | Go, DoH/DoQ, cross-compilation, binary sizes and checkpoints are explicitly work on a separate follow-on branch. | No Go deliverable attributed to this Python change. Its linked assertions about Python EDE and proxy-only mode are covered above. |
| Test and helper contracts | Appendix lists concrete checks for every test function. Its assertion lines distinguish actual evidence from names. Source comments are indexed separately to retain qualifications. | Static evidence only. A test name or an assertion location alone cannot certify untested platform behavior. |

**Outside my lens.** No additional unlocalized concerns.

**Not checked.** No tests, deployments or remote historical lookups were run. The independent historical gate, review and live-run records and the pre-change baseline were unavailable under the replay rules. Platform-wide equivalence with native pythonmod, pfSense-generated configuration and Unbound internals beyond the checked paths remains unverified.

## Source inventory

Each test entry gives the claim, then the actual checks or helper delegations. These are source-level verification paths. Unqualified claims of native equivalence and historical execution remain assumed. For source comments, the named candidate or group verdict above applies where it covers the claim. Other comment-level claims are indexed as unexamined.

### tests/dns_proxy/test_upstream_observer.py

- L96 the observer registers the upstream response callback and nothing else. L97 `observer.module.init_standard(shim.MODULE_ID, shim.module_env()) is True`, L98 `list(observer.registered) == ['query_response']`, L99 `shim.callbacks == {}`
- L102 the observer sends the raw upstream facts in one datagram. L111 `observer.registered['query_response'](qstate, response) is True`, L113 `report == {'client': CLIENT, 'qname': 'Blocked.Example.', 'qtype': shim.RR_TYPE_AAAA, 'flags': NXDOMAIN_RECURSIVE, 'opts': [[15, EDE15_BLOCKED[1].hex()], [10, '0102']]}`
- L123 resolution goes on when the proxy is not listening. L131 `observer.registered['query_response'](*_upstream_response()) is True`
- L134 a response the observer cannot describe resolves on and says so. L142 `observer.registered['query_response'](qstate, response) is True`, L143 `len(warned) == 1`, L144 `'pfb_upstream_observer' in warned[0]`
- L157 the observer is a pass through in unbounds module chain. L160 `observer.module.operate(shim.MODULE_ID, event, qstate, None) is True`, L161 `qstate.ext_state[shim.MODULE_ID] == state`, L162 `(qstate.return_msg, qstate.return_rcode, qstate.no_cache_store) == before`
- L165 the observer and the proxy agree on the socket name. L166 `observer.module.SOCKET == pfb_dns_proxy.OBSERVER_SOCKET`
- L192 a reported upstream block is logged as the module logs one. L195 `(row[0], row[2], row[3], row[4], row[5], row[6], row[7], row[8], row[9], row[10]) == ('DNSBL-python', 'blocked.example', CLIENT, 'Python', 'Upstream_Block', 'Upstream', 'EDE15 (Blocked)', 'Blocked by Quad9', '+', 'A')`
- L209 a report of an ordinary response logs nothing. L213 `[row[2] for row in _upstream_blocks(fwd_booted)] == ['sentinel.example']`
- L216 a reported block is not logged while the resolver is not forwarding. L219 `_upstream_blocks(booted) == []`
- L222 a report without a client is logged against the resolver. L224 `[row[3] for row in _upstream_blocks(fwd_booted)] == ['127.0.0.1']`
- L269 a malformed report is dropped and the next good one is still logged. L274 `_upstream_blocks(fwd_booted) == []`, L276 `len(_upstream_blocks(fwd_booted)) == 1`
- L287 a report exactly at a size cap is still logged. L290 `len(_upstream_blocks(fwd_booted)) == 1`
- L293 malformed reports are warned about once not once each. L300 `len(warnings) == 1`
- L309 what the observer sends over the socket is logged by the proxy. L318 `observer.registered['query_response'](qstate, response) is True`, L324 `(row[2], row[3], row[7], row[8]) == ('sent.example', CLIENT, 'EDE15 (Blocked)', 'Blocked by Quad9')`
- L327 the socket is private to its owner and gone when the proxy stops. L334 `stat.S_ISSOCK(path.stat().st_mode)`, L339 `asyncio.run(scenario()) == 384`, L340 `not path.exists()`
- L343 a stale socket file from a previous proxy is replaced. L358 `[row[2] for row in asyncio.run(scenario())] == ['after-restart.example']`
- L361 a file that is not a socket is never removed. L368 `pytest.raises(OSError, match='not a socket')`, L370 `path.read_text(encoding='utf-8') == 'precious'`
- L415 the proxy listens for the observer in the module dir while it serves. L421 `_serving(module_dir, during) is True`, L422 `not (module_dir / pfb_dns_proxy.OBSERVER_SOCKET).exists()`
- L425 dns is served without upstream block logging when the socket cannot be made. L434 `len(_serving(module_dir, during)) == 1`, L435 `'upstream-block detection is off' in capfd.readouterr().err`, L436 `(module_dir / pfb_dns_proxy.OBSERVER_SOCKET).read_text(encoding='utf-8') == 'in the way'`

**Comment and description index.**

- L1 The upstream observer: how an upstream DNS block (issue #267) is still logged while the proxy hosts pfb_unbound.py. Unbound rewrites every reply it sends (RA set, AA clear, the upstream's EDNS options gone), so the proxy never sees what makes a reply an upstream block: only a python callback INSIDE Unbound sees the raw response. pfb_upstream_observer.py is that callback and nothing else: it hands the raw facts to the proxy over a Unix datagram socket, and the proxy fires the module's own inplace_cb_query_response on them. These tests cover both ends without a real Unbound; the signatures against a real one are in test_integration_unbound.py.
- L35 QR RD RA, NXDOMAIN
- L38 util/module.h: an event the observer has no use for
- L44 what the script asked Unbound to call, by kind
- L49 The shipped script loaded the way pythonmod loads it: its names are in scope before its code runs. Registration goes to a dict of its own: in the proxy process shim.callbacks belongs to the module.
- L79 The two arguments pythonmod gives inplace_cb_query_response: the qstate (with the upstream's EDNS options) and the raw response.
- L99 no reply callback: it never sees, let alone changes, what a client is told
- L105 the socket name is relative to Unbound's working directory
- L115 the client's case, as Unbound has it
- L129 closing it leaves the file: the proxy that made it is gone
- L198 the client the observer saw behind the PROXYv2 header, not the proxy's 127.0.0.1
- L211 a natural NXDOMAIN: RA set, no EDE
- L212 NXRA: RA clear
- L217 The module's own gate decides, as it does inside Unbound: without forwarding there is no upstream to blame.
- L228 The EDE15 block option padded (extra text) to exactly `digits` hex digits, so an over-cap report is one the proxy would log if it did not refuse it.
- L234 A report of an upstream block carrying `count` options in all: the block, then unrelated ones.
- L288 The caps refuse only what is over them; a report at the limit is a genuine block.
- L304 The upstream-block rows once one for `name` is in the log (the datagram arrives on the event loop).
- L310 The two ends together, as they meet in production: one directory, a relative socket name, a real datagram.
- L314 the module dir is the working directory
- L346 the file stays when the proxy is killed
- L378 The real module, booted from `module_dir` without its /var/log files.
- L387 init_standard() replaces it; register the auto-restore
- L392 Run serve() on an ephemeral loopback port with `module_dir` as the module dir; `during` runs once it is ready.
- L434 the module's DNSBL answer: the proxy still serves

### tests/dns_proxy/test_unbound_shim.py

- L56 every name pfb unbound expects is provided. L58 `[name for name in expected if not hasattr(shim, name)] == []`, L59 `[name for name in expected if name not in shim.__all__] == []`
- L62 constants carry the values of the repo stub. L69 `mismatched == {}`
- L72 log functions write to the real stderr. L79 `[('info' in line, 'alpha' in line) for line in lines[:1]] == [(True, True)]`, L80 `('warn' in lines[1], 'beta' in lines[1]) == (True, True)`, L81 `('error' in lines[2], 'gamma' in lines[2]) == (True, True)`
- L84 register inplace callbacks store the callable per kind. L96 `results == [True] * 5`, L97 `shim.callbacks == {'reply': callback, 'reply_cache': callback, 'reply_local': callback, 'reply_servfail': callback, 'query_response': callback}`
- L111 the cache calls are no ops that remember nothing. L119 `results == {(True, None)}`, L120 `_retained() == before`
- L123 reply callback gets the client address in repinfo. L135 `(seen['qinfo'], seen['rep'], seen['rcode']) == (qstate.qinfo, 'REP', 0)`, L136 `(seen['kwargs']['repinfo'].addr, seen['kwargs']['repinfo'].port) == ('192.0.2.10', 40000)`
- L139 a raising reply callback is logged not propagated. L148 `'callback exploded' in captured.getvalue()`
- L151 firing a kind nobody registered is a no op. Helper or subprocess outcome checked in body at L151–152; full indirect assertion chain assumed.
- L155 query response callback gets the qstate and the response as pythonmod passes them. L165 `(seen['qstate'], seen['response'], seen['kwargs']) == (qstate, 'RESPONSE', {})`
- L168 a raising query response callback is logged not propagated. L177 `'callback exploded' in captured.getvalue()`
- L180 firing query response with nobody registered is a no op. Helper or subprocess outcome checked in body at L180–181; full indirect assertion chain assumed.
- L184 an edns option reads as pythonmod shows it to the module. L188 `[(opt.code, bytes(opt.data)) for opt in qstate.edns_opts_back_in_iter] == [(15, b'\x00\x0fBlocked')]`
- L194 query info exposes what the module reads. L196 `qinfo.qname_str == 'Sub.Blocked.Example.'`, L197 `qinfo.qname_list == ['Sub', 'Blocked', 'Example', '']`, L198 `qinfo.qname == b'\x03Sub\x07Blocked\x07Example\x00'`, L199 `(qinfo.qtype, qinfo.qclass, qinfo.qtype_str, qinfo.qclass_str) == (28, 1, 'AAAA', 'IN')`, L200 `shim.query_info('x.', 65280).qtype_str == 'TYPE65280'`
- L203 qstate exposes client address through the mesh reply list. L206 `reply_list.query_reply.addr == '2001:db8::7'`, L207 `reply_list.next is None`
- L210 qstate starts unfinished and ext state is indexable per module. L212 `(qstate.return_msg, qstate.return_rcode, qstate.no_cache_store) == (None, shim.RCODE_NOERROR, 0)`, L213 `list(qstate.edns_opts_back_in_iter) == []`, L214 `qstate.ext_state[0] == 0`, L216 `(qstate.ext_state[0], qstate.ext_state[1]) == (shim.MODULE_WAIT_MODULE, 0)`
- L222 dnsmessage builds rrsets in unbounds rr data layout. L227 `msg.set_return_msg(qstate) is True`, L228 `qstate.return_msg is not old`, L230 `(rep.an_numrrsets, rep.flags, rep.security, rep.ttl) == (1, 32896, shim.sec_status_unchecked, 3600)`, L232 `rrset.rk.type_str == 'A'`, L233 `(rrset.entry.data.count, rrset.entry.data.rrsig_count) == (1, 0)`, L234 `rrset.entry.data.rr_data[0] == b'\x00\x04\n\n\n\x01'`, L235 `qstate.return_msg.qinfo.qname_str == 'blocked.example.'`
- L238 rrsets past the end read as none like the swig wrapper. L242 `msg.set_return_msg(qstate) is True`, L244 `(rep.an_numrrsets, rep.ns_numrrsets, rep.rrset_count) == (0, 1, 1)`, L245 `rep.rrsets[0].rk.type_str == 'SOA'`, L246 `rep.rrsets[1] is None`
- L249 dnsmessage with an unencodable rr fails without touching return msg. L253 `msg.set_return_msg(qstate) is False`, L254 `qstate.return_msg is None`
- L257 dnsmessage aa flag marks the reply authoritative. L261 `msg.set_return_msg(qstate) is True`, L262 `(qstate.return_msg.rep.authoritative, qstate.return_msg.rep.flags & 1024) == (1, 1024)`
- L265 upstream reply becomes return msg with uncompressed cname rdata. L278 `(rep.an_numrrsets, rep.ns_numrrsets, rep.ar_numrrsets) == (2, 0, 0)`, L283 `[rrset.rk.type_str for rrset in rep.rrsets] == ['CNAME', 'A']`, L284 `rep.rrsets[0].entry.data.rr_data[0] == b'\x00\x11\x07blocked\x07example\x00'`, L285 `msg.qinfo.qname_str == 'alias.example.'`
- L288 upstream edns is removed from the message like createresponse does. L291 `(msg.additional, msg.rep.ar_numrrsets) == ([], 0)`
- L294 rrsig is attached to the rrset it covers. L300 `rep.an_numrrsets == 2`, L302 `(data.count, data.rrsig_count, len(data.rr_data)) == (1, 1, 2)`, L303 `rep.rrsets[1].entry.data.rrsig_count == 0`
- L306 replacement message keeps the sections the proxy will encode. L310 `msg.set_return_msg(qstate)`, L311 `[rr.rdata for rr in qstate.return_msg.answer] == [bytes([10, 10, 10, 1])]`, L312 `qstate.return_msg.authority == [] and qstate.return_msg.additional == []`
- L318 install injects names before import and uninstall restores. L333 `module.SEEN == (True, 6, 1)`, L334 `module.CWD == str(tmp_path)`, L335 `sys.modules['pfb_unbound'] is module`, L336 `getattr(builtins, 'log_info') is shim.log_info`, L337 `getattr(builtins, 'PKT_AD') == 64`, L341 `getattr(builtins, 'log_info') is previous`, L342 `not hasattr(builtins, 'PKT_AD')`, L343 `sys.modules.get('pfb_unbound') is not module`
- L346 install failure leaves nothing behind. L351 `pytest.raises(RuntimeError, match='boom')`, L353 `not hasattr(builtins, 'MODULE_FINISHED')`, L354 `str(tmp_path) not in sys.path`

**Comment and description index.**

- L1 unbound_shim: real implementations of the names Unbound's pythonmod injects into pfb_unbound.py.
- L25 The `if TYPE_CHECKING: from unboundmodule import (...)` block: pythonmod's injected names.
- L107 Sizes of every container the shim module holds, so growth shows whatever it was stored in.
- L112 The proxy runs for weeks and the SafeSearch pass calls both for every query: neither may keep a record.
- L185 pfb_unbound._upstream_edns_opts() reads `.code` and `.data` from each of qstate.edns_opts_back_in_iter.
- L196 client case preserved (dns0x20)
- L197 root label included: the TLD is [-2]
- L234 2-byte rdlength + rdata
- L282 EDNS is dropped, as createResponse does
- L300 the RRSIG is not an rrset of its own
- L327 e.g. the pytest stub's value
- L328 a name nobody had set
- L336 builtins' injected names are not in its typeshed stub

### tests/dns_proxy/test_unbound_clause_shape.py

- L113 clause text is the one the php move pins. L115 `clause.startswith('server:\n# pfBlockerNG DNS proxy\nport: 5354\n')`, L116 `clause.endswith('# end pfBlockerNG DNS proxy')`
- L119 without our clause unbound holds loopback 53. L123 `{('tcp', '127.0.0.1', 53), ('udp', '127.0.0.1', 53), ('tcp', '::1', 53), ('udp', '::1', 53)} <= sockets`
- L128 with our clause unbound holds only loopback 5353 and 5354. L135 `sockets == expected`

**Comment and description index.**

- L1 Integration: the clause pfb_dns_proxy_resolver() adds to the Resolver's Custom Options, in a REAL Unbound (Docker). pfSense keeps `port: 53` and `interface: 127.0.0.1` / `::1` for a Resolver moved onto lo0. Our marked clause then sets `port: 5354` and listens on loopback 5353 for the proxy's PROXYv2, so Unbound must hold exactly loopback 5353 and 5354 and leave loopback 53 to the proxy. unbound-checkconf accepts both a clause that does that and one that does not, so the sockets are what is asserted, read from the container's own /proc/net (its own network namespace: no host port is touched). No Docker (or an image that cannot be built) is a FAILURE, never a skip, like the other integration tests.
- L25 What pfSense (2.8) writes for a Resolver on lo0 that forwards, then the Custom Options text, which it writes last.
- L46 /proc/net/{tcp,udp}: the address as a host-order hex word
- L47 /proc/net/{tcp6,udp6}: four host-order words
- L48 tcp socket state; a udp socket is simply bound
- L52 The clause the move writes with no IPv6 grant, as pinned by DnsProxyResolverMoveTest::BLOCK (never a copy).
- L62 (tcp|udp, address, port) of every LISTENing tcp / bound udp socket on a loopback address, from /proc/net.
- L81 A running Unbound on `conf_dir`/unbound.conf in its own network namespace; yields the container name.
- L101 every listener is bound before Unbound says so
- L120 The premise: pfSense's own preamble puts Unbound on loopback 53, the port the proxy needs for the firewall.
- L129 Our clause moves Unbound to 5354 and adds the PROXYv2 port 5353; loopback 53 is left free for the proxy.

### tests/dns_proxy/test_safesearch.py

- L119 cname is chased and the client gets the cname plus the targets address. L124 `(reply.id, reply.rcode, reply.flags & (dnswire.QR | dnswire.RA | dnswire.RD)) == (48879, 0, dnswire.QR | dnswire.RA | dnswire.RD)`, L129 `[(q.name, q.qtype) for q in reply.questions] == [(DUCK, qtype)]`, L130 `_answers(reply) == [CNAME_TO_TARGET, (TARGET, qtype, address)]`, L131 `_asked(unbound) == [(DUCK, qtype), (TARGET, qtype)]`, L133 `cache_calls == [('invalidate', DUCK), ('store', DUCK, 1), ('invalidate', DUCK), ('store', DUCK, 0)]`
- L136 the www variant of a safesearch name is redirected too. L138 `_answers(reply) == [('www.duck.example.', dnswire.TYPE_CNAME, dnswire.encode_name(TARGET)), (TARGET, 1, TARGET_A)]`
- L144 the first upstream query is the clients own bytes and the chase is a fresh recursive one. L151 `unbound.queries[0] == client_wire`, L152 `(chase.flags & ~dnswire.RD, chase.flags & dnswire.RD) == (0, dnswire.RD)`, L153 `[(q.name, q.qtype, q.qclass) for q in chase.questions] == [(TARGET, dnswire.TYPE_A, dnswire.CLASS_IN)]`, L154 `[rr.rtype for rr in chase.additional] == [dnswire.TYPE_OPT]`
- L157 the chase has no edns when the client has none. L160 `dnswire.parse(unbound.queries[1]).additional == []`
- L173 the chase carries the clients dnssec ok bit or no opt at all. L178 `_dnssec_ok_bits(unbound.queries[0]) == ([client_do] if client_edns else [])`, L179 `_dnssec_ok_bits(unbound.queries[1]) == chase`
- L182 other query types for a safesearch name are relayed untouched. L186 `reply == dnswire.parse(FakeUnbound(ZONE).answer(wire))`, L187 `_asked(unbound) == [(DUCK, dnswire.TYPE_TXT)]`
- L190 a target the dnsbl blocks gets the block answer for the safesearch name. L193 `_answers(reply) == [('trap.example.', dnswire.TYPE_A, VIP4)]`
- L200 a chase without an address gets the baked address. L209 `(reply.rcode, _answers(reply)) == (0, [(name, dnswire.TYPE_A, ipaddress.IPv4Address(baked).packed)])`, L210 `len(_asked(unbound)) == 2`
- L213 aaaa without an address gets the baked v6. L215 `_answers(reply) == [('nodata.example.', dnswire.TYPE_AAAA, ipaddress.IPv6Address('2001:db8::8').packed)]`
- L218 no chased address and no baked address leaves the client the lone cname. L221 `(reply.rcode, _answers(reply)) == (0, [('nobaked.example.', dnswire.TYPE_CNAME, dnswire.encode_name('nodata-target.example.'))])`
- L230 a module that keeps asking for restarts gets one chase then servfail. L245 `_resolve(ss_booted, build_query(DUCK), unbound).rcode == 2`, L246 `_asked(unbound) == [(DUCK, dnswire.TYPE_A), (TARGET, dnswire.TYPE_A)]`
- L250 a restart with nothing planted is servfail without a chase. L259 `_resolve(ss_booted, build_query(name), unbound).rcode == 2`, L260 `_asked(unbound) == [(name, dnswire.TYPE_A)]`
- L266 the chase reaches unbound behind the same proxyv2 header as the clients query. L283 `_answers(dnswire.parse(reply)) == [CNAME_TO_TARGET, (TARGET, dnswire.TYPE_A, TARGET_A)]`, L285 `udp_headers == [udp_header, udp_header]`, L286 `tcp_headers == [proxyv2.header(tcp_client, server, tcp=True)]`, L287 `asked == [(DUCK, 1), (TARGET, 1)] * 2`, L288 `struct.unpack('!H', udp[:2])[0] == 4660`

**Comment and description index.**

- L1 SafeSearch CNAME redirect (MODULE_RESTART_NEXT) through the DNS proxy, with the REAL shipped pfb_unbound.py. The module plants `orig -> CNAME -> target` and asks for a restart so Unbound's iterator chases the target. The proxy plays that iterator: it asks Unbound (as the same client) for the target and gives the module the combined message. test_integration_unbound.py runs the same flows against a real Unbound.
- L65 FakeUnbound whose chase of one target ends in SERVFAIL or in silence, as a broken upstream would.
- L83 What the module asked Unbound's message cache to store or drop, in order. The shim's own calls are no-ops, so the names the module looks up in builtins are swapped for recorders; uninstall() puts the originals back, and this fixture depends on ss_booted so that runs after the test.
- L131 the original name first, then the chase
- L132 The module itself ran both passes: plant + restart, then the post-chase re-cache.
- L154 the client speaks EDNS, so the chase does
- L164 The DNSSEC-OK bit of each OPT record in the wire message: [] without EDNS, one entry with it.
- L178 what the client sent
- L179 what the chase sends Unbound for the target
- L191 The module's CNAME validation runs on the chased message, as it does behind the real iterator.
- L210 the original name and exactly one chase
- L219 The module declines (no baked address for the type) and finishes with what the chase gave it: the CNAME.
- L285 the query and its chase, one client
- L286 both over the client's one connection
- L288 the client's id, not the chase's

### tests/dns_proxy/test_proxyv2.py

- L17 signature constant. L18 `proxyv2.SIGNATURE == SIGNATURE`
- L21 ipv4 udp. L22 `proxyv2.header(('192.0.2.10', 54321), ('192.0.2.1', 53), tcp=False) == IPV4_UDP`
- L25 ipv4 tcp. L26 `proxyv2.header(('203.0.113.5', 40000), ('198.51.100.1', 53), tcp=True) == IPV4_TCP`
- L29 ipv6 udp. L30 `proxyv2.header(('2001:db8::1', 5353), ('2001:db8::53', 53), tcp=False) == IPV6_UDP`
- L33 ipv6 tcp. L34 `proxyv2.header(('2001:db8::1', 40000), ('2001:db8::53', 53), tcp=True) == IPV6_TCP`
- L37 length field counts everything after the fixed 16 bytes. L39 `int.from_bytes(header[14:16], 'big') == len(header) - 16`, L40 `proxyv2.header(('192.0.2.10', 1), ('192.0.2.1', 53), tcp=False)[14:16] == b'\x00\x0c'`
- L43 mixed address families are rejected. L44 `pytest.raises(ValueError, match='family')`
- L48 non address host is rejected. L49 `pytest.raises(ValueError)`

**Comment and description index.**

- L1 proxyv2.header against hand-computed byte vectors (spec: haproxy proxy-protocol.txt, section 2.2).
- L10 signature | 0x21 (v2, PROXY) | family+protocol | length | src addr | dst addr | src port | dst port

### tests/dns_proxy/test_privilege_drop.py

- L39 user defaults to no drop. L40 `pfb_dns_proxy.parse_args([]).user is None`, L41 `pfb_dns_proxy.parse_args(['--user', 'unbound']).user == 'unbound'`
- L48 sockets and tls are made as the starting user then root is dropped then the module boots if there is one. L106 `events == [('tls-context',), ('bind', '127.0.0.1'), ('bind', '127.0.0.1'), ('setgroups', []), ('setgid', root.pw_gid), ('setuid', root.pw_uid), *([] if no_module else [('boot',)])]`
- L121 an unknown or empty user exits 1 before anything is bound. L126 `pfb_dns_proxy.main(['--user', name, '--listen', '127.0.0.1', '--port', '0']) == 1`, L127 `capsys.readouterr().err == f'pfb_dns_proxy: unknown user {name!r}\n'`
- L131 an unknown or empty user makes the real process exit 1. L140 `(run.returncode, run.stdout, run.stderr) == (1, '', f'pfb_dns_proxy: unknown user {name!r}\n')`
- L144 a drop the os refuses exits 1 with a message before the module boots. L153 `pfb_dns_proxy.main(['--user', 'root', '--listen', '127.0.0.1', '--port', '0']) == 1`, L155 `err == "pfb_dns_proxy: cannot switch to user 'root': [Errno 1] Operation not permitted\n"`
- L208 the real process serves as the named user and its files belong to that user. L218 `child.stderr is not None`, L226 `port is not None`, L246 `[rr.rdata for rr in reply.answers] == [bytes(4)]`, L249 `ids == {'Uid': [account.pw_uid] * 4, 'Gid': [account.pw_gid] * 4, 'Groups': []}`, L250 `(created, provided) == (account.pw_uid, 0)`, L251 `status == 0`
- L256 the real process without a module serves as the named user and needs no module dir. L265 `ids == {'Uid': [account.pw_uid] * 4, 'Gid': [account.pw_gid] * 4, 'Groups': []}`, L266 `reply.rcode == 2`

**Comment and description index.**

- L1 `--user NAME`: the proxy binds its sockets and builds its TLS context as the user it was started as (root on the appliance, for port 53), then gives up root for NAME, and only then boots pfb_unbound.py, so every file that init_standard() and the watchers create belongs to NAME.
- L70 the real call needs root; the order is what is pinned
- L77 the module logs to /var/log/pfblockerng
- L162 An interpreter `user` can execute and import the standard library with (the module boots after the drop).
- L173 PermissionError: the interpreter sits somewhere `user` cannot reach, such as /root
- L181 A 0777 module dir (the user the proxy drops to must write into it) with copies of the shipped modules in it.
- L185 a symlink into a checkout under /root is unreadable
- L189 "0": no /var/log writes
- L197 The Uid, Gid and Groups lines of /proc/PID/status as integers.
- L215 a proxy that never says it listens fails at EOF, not forever
- L228 the sockets bound before the drop serve
- L233 written by init_standard()
- L234 written by this test, as root
- L248 the module's null block (log_flag 0: no VIP); Unbound is down
- L266 as that user: Unbound is down, and with no module nothing else answers

### tests/dns_proxy/test_no_module.py

- L74 a query the module would answer itself goes to unbound untouched without a module. L79 `asked.queries == []`, L88 `_resolve(None, wire, forward) == b'not even a DNS message'`, L89 `seen == [wire]`, L90 `list(booted.log) == logged`
- L93 unbound not answering is a servfail for the query with one warning naming it. L101 `(reply.id, reply.rcode, reply.questions) == (2827, 2, dnswire.parse(query).questions)`, L102 `capfd.readouterr().err == 'pfb_dns_proxy warning: no reply from Unbound for allowed.example. A\n'`
- L105 a query without a question gets formerr and never reaches unbound. L109 `(reply.id, reply.rcode, reply.flags & dnswire.QR) == (16962, 1, dnswire.QR)`, L110 `asked.queries == []`
- L113 a response packet is dropped and never reaches unbound. L116 `_resolve(None, response, asked) is None`, L117 `asked.queries == []`
- L123 udp and tcp forward a listed name with the real client in the proxyv2 header. L141 `(out.udp, out.tcp) == (expected, expected)`, L142 `[(rr.rtype, rr.rdata) for rr in dnswire.parse(out.udp).answers] == [(dnswire.TYPE_A, BLOCKED_ADDRESS)]`, L143 `out.headers == [proxyv2.header(out.udp_client, out.server, tcp=False), proxyv2.header(out.tcp_client, out.server, tcp=True)]`, L147 `(out.udp_client[0], out.tcp_client[0]) == ('127.0.0.5', '127.0.0.6')`
- L150 dot forwards a listed name with the tls client in the proxyv2 header. L170 `reply == FakeUnbound(ZONE).answer(query)`, L171 `headers == [proxyv2.header(client, server, tcp=True)]`, L172 `client[0] == '127.0.0.7'`
- L175 tcp clients over the cap are closed unread without a module. L197 `asyncio.run(scenario()) == (b'', 1)`
- L200 udp queries over the in flight cap are dropped without a module. L220 `asyncio.run(scenario()) == (1, [])`
- L226 no module is off unless asked for. L227 `pfb_dns_proxy.parse_args([]).no_module is False`, L228 `pfb_dns_proxy.parse_args(['--no-module']).no_module is True`
- L283 the module boots and the observer socket exists only with a module. L293 `boots == ([str(module_dir)] if booted_from_module_dir else [])`, L294 `(observed, asked, [rr.rdata for rr in dnswire.parse(reply).answers]) == (observer, forwarded, [answer])`
- L298 serve starts and forwards with no pfb unbound py in the module dir. L306 `[rr.rdata for rr in dnswire.parse(reply).answers] == [BLOCKED_ADDRESS]`, L307 `(observer, forwarded) == (False, 1)`
- L310 the real process starts with no module dir forwards and stops cleanly on sigterm. L316 `not (tmp_path / pfb_dns_proxy.OBSERVER_SOCKET).exists()`, L317 `(reply.id, reply.rcode) == (13589, 2)`

**Comment and description index.**

- L1 `--no-module` (pfB-DNS on, DNSBL off): the proxy boots no pfb_unbound.py and forwards every query to Unbound over PROXYv2. There are no decisions, no MODDONE pass and no observer socket; UDP, TCP and DoT, the caps and the failure shapes are the module mode's. test_integration_unbound.py runs the same against a real Unbound, and the privilege drop of this mode is in test_privilege_drop.py.
- L37 the module answers python_control only for localhost
- L44 Queries the module answers by itself and never lets Unbound see: a feed-listed name, a python_control command, a
- L45 noAAAA name (the fixture ini of frontend_constants.INI).
- L79 before: with the module, Unbound is never asked
- L86 relayed as it is: no parse, no pass over the reply
- L90 and the module is not consulted: nothing new in its logs
- L116 QR set: no reflection loops
- L184 served: its slot is taken
- L187 EOF: closed at accept
- L197 nothing sent to the extra client, one upstream connection
- L202 the one log line a drop costs: the barrier that says the second datagram was seen
- L220 the first is in flight (the upstream is silent), the second dropped
- L233 The real module boots from `module_dir` without its /var/log files; the list holds every directory booted.
- L240 the module logs to /var/log/pfblockerng
- L244 init_standard() replaces it; register the auto-restore
- L250 Run serve() against a fake Unbound until ready and ask it `wire`: (reply, whether the observer socket exists in the working directory while it serves, how many queries Unbound was sent).
- L263 serve() ended before it was ready: raise the reason it gave
- L279 the module blocks it, Unbound is never asked
- L280 Unbound answers
- L311 nothing listens: the relay's own SERVFAIL, not a module's block
- L316 while it runs: a started observer is here

### tests/dns_proxy/test_listen_errors.py

- L107 an address that cannot bind is skipped with one line and the others are served. L119 `bound == [('127.0.0.1', busy_port)]`, L120 `answers == [DNSBL_VIP4]`, L122 `_skip_lines(err) == [SKIPPED.format(host=host, port=busy_port, reason=reason)]`, L123 `'Traceback' not in err`
- L126 an address that cannot bind is skipped wherever it is in the list. L133 `bound == [('127.0.0.1', busy_port)]`, L134 `_skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.2', port=busy_port, reason=IN_USE)]`
- L137 a dot address that cannot bind is skipped and the other dot addresses are served. L151 `[address for address in bound if address[1] == tls_port] == [('127.0.0.1', tls_port)]`, L152 `len(bound) == 3`, L153 `_skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.2', port=tls_port, reason=IN_USE)]`
- L156 dot that binds nowhere does not stop the plain listeners. L170 `[port for _, port in bound if port == tls_port] == []`, L171 `len(bound) == 1 and answers == [DNSBL_VIP4]`, L172 `_skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.1', port=tls_port, reason=IN_USE)]`
- L180 a dot setup that cannot be served is one error line and plain dns keeps serving. L194 `len(bound) == 1 and answers == [DNSBL_VIP4]`, L197 `line.startswith(DOT_OFF + str(config)) and reason in line`, L198 `'Traceback' not in err`
- L201 when no address binds each is logged once and it exits 1 without booting. L206 `pfb_dns_proxy.main(argv) == 1`, L208 `capfd.readouterr().err.splitlines() == [SKIPPED.format(host='127.0.0.2', port=busy_port, reason=IN_USE), SKIPPED.format(host='203.0.113.9', port=busy_port, reason=NOT_ON_THIS_BOX), NONE_BOUND]`
- L215 the real process exits 1 with one line per address when none can be bound. L231 `(run.returncode, run.stdout, run.stderr.splitlines()) == (1, '', expected)`

**Comment and description index.**

- L1 Startup when a socket cannot be bound: that address is skipped with one log line and the others are served; the proxy exits 1 (nothing booted) only when no UDP+TCP address binds at all. DoT is bound per address the same way, and a DoT setup that cannot be served (no certificate, an unusable one) is one error line with the plain listeners serving. The rc script bakes the addresses of the last apply, so an address that has since gone away (a DHCP or PPPoE change, a VIP on a disabled interface) must not take DNS down on the addresses that are still there.
- L39 A port something is listening on at 127.0.0.2 (and nothing at 127.0.0.1).
- L46 A boot() that fails the test: nothing boots when no address could be bound.
- L52 The real module, booted from `module_dir` without its /var/log files.
- L57 the module logs to /var/log/pfblockerng
- L61 init_standard() replaces it; register the auto-restore
- L66 Run serve() until it is ready, ask its first address for a blocked name, stop it: (listening on, answers).
- L76 serve() ended before it was ready: raise the reason it gave
- L119 the address that exists is served, the one that does not is not ...
- L120 ... and answers: the module booted and DNSBL decisions are made there
- L122 once, one line
- L145 127.0.0.2 has a DoT listener already; 127.0.0.1 has none
- L152 the plain pair on both addresses, DoT on one
- L171 ... and the plain listener still answers
- L194 the plain listener only, and its DNSBL decisions are made

### tests/dns_proxy/test_integration_unbound.py

- L254 blocked name is answered by the proxy and unbound never logs it. L265 `_answers(blocked) == [(BLOCKED, dnswire.TYPE_A, VIP4)]`, L266 `_answers(allowed) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))]`, L268 `[line for line in logged if 'blocked.example' in line] == []`, L269 `[row[2] for row in _dnsbl_rows(booted)] == ['blocked.example']`
- L272 allowed name carries unbounds answer and unbounds log shows the real client. L285 `(parsed.rcode, parsed.flags & dnswire.RA) == (0, dnswire.RA)`, L286 `_answers(reply) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))]`, L288 `any((f'{ALLOWED_CLIENT} {ALLOWED} A IN' in line for line in logged))`
- L291 client in a refused subnet gets refused through the proxy. L298 `[dnswire.parse(reply).rcode for reply in (udp, tcp)] == [5, 5]`, L299 `[dnswire.parse(reply).answers for reply in (udp, tcp)] == [[], []]`
- L302 cname chain reaching a blocked name gets the block answer. L309 `_answers(reply) == [('alias.example.', dnswire.TYPE_A, VIP4)]`, L312 `(row[0], row[2], row[3]) == ('DNSBL-python', 'alias.example', ALLOWED_CLIENT)`
- L315 safesearch cname redirect gives the client the cname and the chased address. L324 `_answers(reply) == [('duck.example.', dnswire.TYPE_CNAME, dnswire.encode_name('safe.duck.example.')), ('safe.duck.example.', dnswire.TYPE_A, bytes([192, 0, 2, 88]))]`, L329 `any((f'{ALLOWED_CLIENT} duck.example. A IN' in line for line in logged))`
- L340 safesearch target without an address gets the modules baked address. L349 `_answers(reply) == [(name, dnswire.TYPE_A, bytes((int(octet) for octet in baked.split('.'))))]`
- L353 dot client gets dnsbl and unbound answers and unbounds log shows the tls client. L375 `_answers(blocked) == [(BLOCKED, dnswire.TYPE_A, VIP4)]`, L376 `_answers(allowed) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))]`, L378 `[line for line in logged if 'blocked.example' in line] == []`, L379 `not any((f'127.0.0.1 {ALLOWED}' in line for line in logged))`, L380 `[row[2] for row in _dnsbl_rows(booted)] == ['blocked.example']`
- L389 without a module a listed name is answered by unbound and its log shows the real client. L406 `_answers(reply) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))]`, L408 `any((f'{ALLOWED_CLIENT} {BLOCKED} A IN' in line for line in logged))`, L409 `not any((f'127.0.0.1 {BLOCKED}' in line for line in logged))`
- L412 without a module dot forwards a listed name and unbounds log shows the tls client. L431 `_answers(asyncio.run(main())) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))]`, L433 `not any((f'127.0.0.1 {BLOCKED}' in line for line in logged))`
- L436 the real process starts with no pfb unbound py and forwards to a real unbound. L444 `_answers(reply) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))]`
- L453 two clients asking for one name at once each get their own answer. L473 `_answers(by_client[FILTERED_CLIENT]) == [(name, dnswire.TYPE_A, VIP4)]`, L474 `_answers(by_client[BYPASSED_CLIENT]) == [(name, dnswire.TYPE_CNAME, dnswire.encode_name(BLOCKED)), (BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))]`, L481 `[(row[2], row[3]) for row in _dnsbl_rows(gp_booted)] == [(n.rstrip('.'), FILTERED_CLIENT) for n in names]`
- L570 each upstream signature is logged as the module logs it inside unbound. L586 `rows == []`, L589 `set(rows) == {('Upstream_Block', label, feed, ALLOWED_CLIENT, 'A')}`, L590 `signature.retried or len(rows) == 1`
- L593 an upstream block is logged for the client that asked over udp and over tcp. L609 `_upstream_blocks(fwd_booted, udp_name) == [(*block, ALLOWED_CLIENT, 'A')]`, L610 `_upstream_blocks(fwd_booted, tcp_name) == [(*block, ALLOWED_CLIENT_TCP, 'A')]`
- L613 an upstream block is logged once when unbound fetched it not for each client it answers. L634 `(fetched, asked_upstream()) == (1, 1)`, L635 `_upstream_blocks(fwd_booted, name) == [('Upstream_Block', 'EDE15 (Blocked)', 'Blocked', ALLOWED_CLIENT, 'A')]`
- L655 unbound hides the upstream signals from the proxy which is why the observer exists. L668 `(reply.rcode, bool(reply.flags & dnswire.RA), bool(reply.flags & dnswire.AA), _ede_codes(reply)) == (NXDOMAIN, True, False, [])`

**Comment and description index.**

- L1 Integration: the DNS proxy in front of a REAL Unbound (Docker, host network) using proxy-protocol-port. No Docker (or an image that cannot be built) is a FAILURE, never a skip: these tests are the evidence that Unbound accepts the proxy's PROXYv2 header and applies cache, access control and logging to the real client.
- L56 What the zone's "authoritative server" says. Unbound answers a local-data CNAME as a lone CNAME (the target is
- L57 not chased), which CNAME validation never looks at; a forwarded zone gives the real CNAME + target reply.
- L62 SafeSearch (SAFESEARCH_CSV): the redirected names, their CNAME targets, and targets with no address.
- L67 nx-target.example. is absent: NXDOMAIN
- L72 Loopback only, PROXYv2 on the same port, access-control applied to the PROXIED client address. `observer`: the python module is the upstream observer, as pfSense runs Unbound in proxy mode with forwarding on: working directory = the dir holding the script and the proxy's socket, both named relative to it.
- L102 Follows `docker logs -f`; tests wait on a condition for a line instead of sleeping.
- L128 Lines since `since`, once one of them contains `needle`; raises after the watchdog with what was seen.
- L162 what the fake authoritative answers; tests may add names
- L163 raw replies it gives instead, by lower-case name
- L164 Unbound runs the upstream observer script
- L169 Where the proxy listens for the observer: beside the script, the working directory Unbound runs in.
- L187 as the installer stages it into /var/unbound
- L208 Unbound as the proxy fronts it with the Resolver not forwarding: no python module at all.
- L214 Unbound as the proxy fronts it with the Resolver forwarding: the python module is the upstream observer.
- L218 long enough that two queries sent together are both in flight until it elapses
- L261 the ordering barrier
- L285 Unbound's own flags, relayed
- L288 not the proxy's 127.0.0.1
- L310 Unbound resolved the chain
- L326 Unbound's answer, not the baked 198.51.100.7
- L328 the chase, as the client
- L350 the chase happened and found nothing
- L379 the TLS client, not the proxy
- L385 BLOCKED is on the feed that the module blocks in the tests above; here no module exists, so Unbound's own answer
- L386 for it (the zone's 192.0.2.99, not the DNSBL VIP) is what the client must get.
- L406 Unbound's, not the VIP
- L408 not the proxy's 127.0.0.1
- L433 the TLS client, not the proxy
- L441 nothing there: no pfb_unbound.py, ini, manifest or feed
- L456 Issue #3508 through the proxy: a Group Policy bypassed client and a filtered client query the same CNAME-to-a-listed-name at the same moment, Unbound resolves it (once or twice: merging is not asserted), and each client is answered from its own verdict: the filtered one the block, the bypassed one Unbound's real reply.
- L461 fresh: nothing cached
- L478 Unbound logs each client query on receipt, merged into one resolution or not
- L480 the block was decided for the filtered client alone, once per name: the bypassed client was never blocked
- L486 Unbound rewrites every reply it sends (RA set, AA clear, the upstream's EDNS options dropped), so the proxy cannot
- L487 classify the reply it relays. In forwarding mode Unbound therefore runs pfb_upstream_observer.py, which reports each
- L488 RAW upstream response to the proxy; the proxy logs it as the module logs one inside Unbound.
- L499 what the upstream answers
- L500 the (label, feed) the log row carries; None: not an upstream block
- L501 Unbound asks again after a SERVFAIL/REFUSED and the callback fires, and logs, per try
- L504 Pinned from the module's own verdict on the raw response, observed inside the same Unbound 1.26.1 (not computed here).
- L552 A name nothing has asked for yet (Unbound's cache would answer a repeat without asking upstream).
- L557 (b_type, label, feed, client, query type) of each upstream-block row logged for `name`.
- L563 Return once `name`'s upstream-block row is logged: the observer's reports reach the proxy in the order Unbound made them, so every report of a query answered BEFORE `name` was asked is logged by then.
- L609 not the proxy's 127.0.0.1
- L616 As inside Unbound: the callback fires per upstream fetch, so a repeat answered from the cache logs nothing.
- L634 the second client was answered from Unbound's cache
- L658 The probe result the design rests on, pinned: a reply Unbound builds from an upstream block carries RA set, AA clear and no Extended DNS Error, even to a client that sent EDNS, so the proxy cannot classify what it relays. If an Unbound release starts passing them on, this fails and the observer can go.

### tests/dns_proxy/test_hostile.py

- L89 a chain of 200 compression pointers is rejected in milliseconds. L91 `pytest.raises(dnswire.WireError, match='pointer')`, L93 `time.perf_counter() - started < SLOW`
- L96 a chain of 100 compression pointers is still a name. L98 `[rr.name for rr in message.answers] == ['a.'] * 100`
- L106 a query without exactly one question gets a header only formerr without being parsed. L110 `reply is not None and len(reply) == 12`, L112 `(parsed.id, parsed.rcode, parsed.flags & (dnswire.QR | dnswire.RD)) == (43981, 1, dnswire.QR | dnswire.RD)`, L113 `elapsed < SLOW`
- L117 a query carrying more than 8 other records gets a header only formerr. L122 `reply is not None`, L123 `(len(reply) == 12 and dnswire.parse(reply).rcode == 1) is formerr`, L124 `formerr or dnswire.parse(reply).answers`
- L130 a truncated packet with qr set is dropped not answered with formerr. L132 `_resolve_timed(booted, truncated_response)[0] is None`
- L146 udp queries beyond the in flight limit are dropped with one log line. L174 `(forwarded, answered) == (4, 4)`, L175 `[dnswire.parse(reply).rcode for reply in replies] == [2, 2, 2, 2]`, L176 `len([w for w in warnings if 'in flight' in str(w)]) == 1`
- L179 no descriptor for an upstream socket is one log line and a servfail. L202 `dnswire.parse(asyncio.run(scenario())).rcode == 2`, L203 `errors == [] and len(warnings) == 1`
- L209 a tcp client that stops reading loses its connection. Helper or subprocess outcome checked in body at L209–237; full indirect assertion chain assumed.
- L243 a hung test is failed by the alarm instead of stalling the run. L256 `run.returncode == 1 and 'test exceeded 1 s' in run.stdout`
- L279 an upstream tcp connection unbound closed while idle is reopened once. L299 `[(dnswire.parse(r).id, dnswire.parse(r).rcode, len(dnswire.parse(r).answers)) for r in replies] == [(1, 0, 1), (2, 0, 1)]`, L303 `connections == 2`
- L306 the question class reaches the module. L317 `seen[0] == 3`
- L320 a name first written beyond the 14 bit pointer range is never a pointer target. L324 `len(wire) > 16384 + 40`, L325 `[rr.name for rr in dnswire.parse(wire).answers] == ['a.example.', 'x.late.example.', 'y.late.example.']`
- L374 upstream replies with another id or under 2 bytes are ignored until the right one arrives. L382 `(reply.id, reply.rcode) == (4660, 0)`, L383 `[rr.rdata for rr in reply.answers] == [bytes([192, 0, 2, 77])]`
- L387 only upstream replies that are not for this query give servfail after the timeout. L395 `(reply.id, reply.rcode, reply.answers) == (4660, 2, [])`

**Comment and description index.**

- L1 Hostile packets and misbehaving peers must cost bounded time and descriptors, and one log line. Pointer bombs and header-only FORMERR; dropped responses; a UDP flood and descriptor exhaustion; a TCP client that never reads; the per-test alarm; stale upstream TCP, qclass, 14-bit offsets.
- L36 qtype A, qclass IN
- L38 seconds a hostile packet may cost; the bombs below cost the unfixed code seconds
- L46 type NULL, no rdata
- L50 `count` questions, each name a pointer at the previous question's name: parsing all costs count^2/2 hops.
- L61 A 127-label name, then `count` questions that are each a pointer at it.
- L66 One question, then `count` RRs whose owners each point at the previous owner: the last name has `count` hops.
- L110 the header alone: no question echoed, nothing to amplify
- L124 eight records are a query like any other: the block answer
- L167 the dropped six must not trickle in late
- L174 four in flight, six dropped
- L175 the four time out: SERVFAIL
- L189 the upstream socket; clients and listeners work
- L203 no traceback for a condition the code expects
- L214 a peer whose receive window is full
- L230 the reply was written before the stall
- L231 EOF once the server gives up on the drain
- L237 a server that never closes fails at the watchdog
- L263 An upstream that drops each TCP connection after one reply, as Unbound does when a connection idles out.
- L292 let the upstream's close arrive
- L324 the late names really start beyond what a pointer can reach
- L334 A UDP Unbound that answers each query (PROXYv2 header stripped) with the datagrams `script` returns for it.
- L357 What a client gets for ALLOWED (qid 0x1234) over UDP when Unbound's datagrams are whatever `script` says.
- L383 the genuine address, not the forged one

### tests/dns_proxy/test_frontend_e2e.py

- L65 blocked name gets the block answer and never reaches unbound. L69 `(reply.id, reply.rcode, reply.flags & (dnswire.QR | dnswire.RD | dnswire.RA)) == (48879, 0, dnswire.QR | dnswire.RD | dnswire.RA)`, L74 `reply.questions == dnswire.parse(query).questions`, L75 `_answers(reply) == [(BLOCKED, dnswire.TYPE_A, VIP4)]`, L76 `unbound.queries == []`
- L79 blocked aaaa gets the ipv6 block address. L81 `[(rr.rtype, rr.rdata) for rr in reply.answers] == [(dnswire.TYPE_AAAA, ipaddress.IPv6Address(DNSBL_IPV6).packed)]`
- L86 blocked type without an address gets nodata with soa. L89 `(reply.rcode, reply.answers) == (0, [])`, L90 `[(rr.name, rr.rtype) for rr in reply.authority] == [(BLOCKED, dnswire.TYPE_SOA)]`, L91 `reply.authority[0].rdata.startswith(b'\x03pfb\x07invalid\x00')`, L92 `unbound.queries == []`
- L95 block answer keeps the client case clears rd and echoes edns. L98 `reply.flags & dnswire.RD == 0`, L99 `reply.questions[0].name == 'BlOcKeD.ExAmPlE.'`, L100 `reply.answers[0].name == 'BlOcKeD.ExAmPlE.'`, L101 `[rr.rtype for rr in reply.additional] == [dnswire.TYPE_OPT]`
- L104 block is logged with the feed and the client address. L107 `(row[0], row[2], row[3], row[-1]) == ('DNSBL-python', 'blocked.example', CLIENT, 'A')`, L108 `'TestFeed' in row and 'TestGroup' in row`
- L111 noaaaa answer is nodata and fires the reply callback. L122 `(reply.rcode, reply.answers, [rr.rtype for rr in reply.authority]) == (0, [], [dnswire.TYPE_SOA])`, L123 `unbound.queries == []`, L124 `[(rep is not None, rcode, addr) for rep, rcode, addr in calls] == [(True, 0, CLIENT)]`
- L127 python control txt answer round trips through the codec. L133 `(name, rtype, rdata) == ('python_control_fail.', dnswire.TYPE_TXT, bytes([len(text)]) + text.encode())`
- L139 allowed name is forwarded and the reply relayed byte for byte. L143 `unbound.queries == [query]`, L144 `reply == FakeUnbound(ZONE).answer(query)`, L145 `_answers(dnswire.parse(reply)) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))]`, L146 `_log_rows(booted, 'dnsbl.log') == []`
- L149 unbound reply is relayed byte for byte even where our encoder would differ. L166 `_resolve(booted, build_query(ALLOWED, qid=3084, edns=True), forward) == upstream_reply`
- L169 forwarded reply is logged against the client not the proxy. L172 `'allowed.example' in row and CLIENT in row and ('192.0.2.77' in row)`, L173 `'127.0.0.1' not in row`
- L176 cname chain reaching a blocked name gets the block answer. L180 `unbound.queries == [query]`, L181 `reply != FakeUnbound(ZONE).answer(query)`, L182 `_answers(dnswire.parse(reply or b'')) == [('alias.example.', dnswire.TYPE_A, VIP4)]`, L184 `(row[2], row[3]) == ('alias.example', CLIENT)`
- L187 cname chain to an allowed name is relayed unchanged. L189 `_resolve(booted, query, FakeUnbound(ZONE)) == FakeUnbound(ZONE).answer(query)`
- L192 non query opcode bypasses the module and goes to unbound. L200 `_resolve(booted, notify, forward) == b'canned'`, L201 `seen == [notify]`, L202 `booted.log == []`
- L208 header only query without a question gets formerr. L211 `(reply.id, reply.rcode, reply.flags & dnswire.QR) == (16962, 1, dnswire.QR)`
- L214 query with a broken question gets formerr. L216 `dnswire.parse(_resolve(booted, wire, FakeUnbound(ZONE)) or b'').rcode == 1`
- L219 packets that are not queries are dropped. L222 `_resolve(booted, response, unbound) is None`, L223 `_resolve(booted, b'\x124\x01', unbound) is None`, L224 `unbound.queries == []`
- L227 unbound not answering gives servfail. L233 `(reply.id, reply.rcode, reply.questions) == (2827, 2, dnswire.parse(query).questions)`
- L236 refused reply without a question section is relayed and logged as refused. L243 `_resolve(booted, build_query(ALLOWED), forward) == refused`, L245 `'Refused' in row and CLIENT in row`
- L248 unparseable unbound reply gives servfail. L252 `dnswire.parse(_resolve(booted, build_query(ALLOWED), garbage) or b'').rcode == 2`
- L255 module exception gives servfail. L261 `dnswire.parse(_resolve(booted, build_query(ALLOWED), unbound) or b'').rcode == 2`, L262 `unbound.queries == []`
- L265 module error state gives servfail. L271 `dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2`
- L274 restart next without a planted cname referral gives servfail. L282 `dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2`
- L285 nxdomain return rcode is a bare nxdomain even when unbound found records. L299 `(reply.rcode, reply.answers, reply.authority) == (3, [], [])`
- L302 finished without any message is servfail. L308 `dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2`
- L311 servfail goes to the servfail callback not the reply callback. L330 `kinds == ['reply_servfail']`
- L346 proxy endpoints share one family and drop scope ids. L349 `pfb_dns_proxy.proxy_endpoints(client, local) == expected`
- L352 shutdown gives back the stderr init standard replaced. L361 `sys.stderr is not before`, L364 `sys.stderr is before`
- L367 module without a log dir gets a stderr sink instead of recursing. L376 `getattr(handler, 'stream', None) is sys.__stderr__`, L381 `logging.root.handlers == []`
- L384 parse hostport handles ipv4 ipv6 and rejects garbage. L385 `pfb_dns_proxy.parse_hostport('127.0.0.1:5353') == ('127.0.0.1', 5353)`, L386 `pfb_dns_proxy.parse_hostport('[::1]:5353') == ('::1', 5353)`, L388 `pytest.raises(ValueError)`
- L392 cli defaults match the documented contract. L394 `(args.listen, args.port, args.upstream, args.module_dir) == (None, 53, '127.0.0.1:5353', '/var/unbound')`, L396 `(args.listen, args.port) == (['127.0.0.1', '::1'], 5300)`
- L402 udp and tcp listeners block locally and forward with a proxyv2 header. L413 `upstream.headers == []`, L423 `_answers(dnswire.parse(blocked)) == [(BLOCKED, dnswire.TYPE_A, VIP4)]`, L425 `(out.udp_allowed, out.tcp_allowed) == (expected, expected)`, L426 `out.headers == [proxyv2.header(out.udp_client, out.server, tcp=False), proxyv2.header(out.tcp_client, out.server, tcp=True)]`, L430 `out.udp_client[0] == '127.0.0.5' and out.tcp_client[0] == '127.0.0.6'`
- L433 tcp client connection reuses one upstream connection and header. L452 `[dnswire.parse(reply).id for reply in replies] == [1, 2]`, L453 `len(headers) == 1`
- L456 udp query unanswered by unbound gets servfail. L467 `(reply.id, reply.rcode) == (9, 2)`
- L470 serve boots the module from the module dir and shuts it down. L502 `_answers(dnswire.parse(reply)) == [(BLOCKED, dnswire.TYPE_A, VIP4)]`, L503 `booted_modules[0] is not before`, L504 `sys.modules.get('pfb_unbound') is before`

**Comment and description index.**

- L1 DNS proxy end-to-end with the REAL shipped pfb_unbound.py booted through the shim. Unbound is replaced by FakeUnbound (a table); test_integration_unbound.py runs the same flows against a real one.
- L100 compressed against the question, so the case follows it
- L155 owner written out in full: dnswire.encode would compress it
- L159 an OPT with an EDE option code, which we never echo
- L180 alias.example. itself is not listed, so Unbound resolved it
- L222 QR set: never answer (no reflection loops)
- L223 not even a header
- L237 Unbound's access-control REFUSED carries no question section at all
- L293 what the module does for an NXDOMAIN-shaped block
- L355 the module's logger-backed stderr has no flush(), so interpreter exit would complain through it
- L370 init_standard() points sys.stderr at a logger; with no root handler that logger's last-resort handler
- L371 writes back into sys.stderr and recurses until the process dies (seen when /var/log/pfblockerng is absent).
- L376 the real fd 2, not the replaced sys.stderr
- L379 writable: init_standard() logs to py_error.log
- L413 nothing forwarded yet
- L475 the repo-wide conftest has already imported its own copy
- L482 the module logs to /var/log/pfblockerng
- L503 serve() imported the module dir's pfb_unbound ...
- L504 ... and shutdown() uninstalled the shim

### tests/dns_proxy/test_dot.py

- L59 enabled resolver gives its port certificate and key. L61 `(settings.port, settings.chain_pem, settings.key_pem) == (8853, CRT, KEY)`
- L68 tls port is pfsenses tlsport and falls back to 853 when it is not a port. L71 `pfsense_dot.read_settings(_write_config(tmp_path, tlsport=tlsport)).port == expected`
- L74 the ca chain follows the certificate as unbound is given it. L81 `settings.chain_pem == b'\n'.join([CRT, CA1, CA2])`
- L84 a ca chain that loops or breaks ends instead of hanging. L86 `pfsense_dot.read_settings(_write_config(tmp_path, entries=looping)).chain_pem == b'\n'.join([CRT, CA1])`, L88 `pfsense_dot.read_settings(_write_config(tmp_path, entries=broken)).chain_pem == CRT`
- L116 a resolver that cannot serve dot is a clear error. L121 `pytest.raises(pfsense_dot.DotConfigError, match=message)`, L123 `str(path) in str(error.value)`
- L126 the resolvers own dot switch does not decide whether dot is served. L133 `'<enablessl' not in without_switch.read_text(encoding='utf-8')`, L134 `'<enablessl' in with_switch.read_text(encoding='utf-8')`, L136 `settings == pfsense_dot.read_settings(with_switch)`, L137 `(settings.port, settings.chain_pem, settings.key_pem) == (8853, CRT, KEY)`
- L140 a missing or malformed config is a clear error. L141 `pytest.raises(pfsense_dot.DotConfigError, match=re.escape(str(tmp_path / 'absent.xml')))`, L145 `pytest.raises(pfsense_dot.DotConfigError, match='not well-formed XML')`
- L152 the context is loaded from private files that do not outlive it. L167 `seen == [(448, 384, 384)]`, L168 `[p.exists() for p in paths] == [False, False] and (not paths[0].parent.exists())`, L169 `context.minimum_version == ssl.TLSVersion.TLSv1_2`, L170 `context.protocol == ssl.PROTOCOL_TLS_SERVER`
- L173 a certificate that does not load is a clear error. L175 `pytest.raises(pfsense_dot.DotConfigError, match='cannot load')`, L178 `pytest.raises(pfsense_dot.DotConfigError, match='cannot load')`
- L183 the temporary key files are gone after a failed load. L193 `b'ENCRYPTED' in settings.key_pem`, L207 `pytest.raises(pfsense_dot.DotConfigError)`, L209 `[[name.startswith('pfb-dot-') for name in names] for names in during_load] == [[True]]`, L210 `list(scratch.iterdir()) == []`
- L216 serve with dot answers a tls client and forwards with the tls peers address. L257 `dot == ('127.0.0.1', port) and plain[1] != port`, L258 `[(rr.name, rr.rtype, rr.rdata) for rr in dnswire.parse(blocked).answers] == [(BLOCKED, 1, VIP4)]`, L259 `headers_after_block == []`, L260 `allowed == FakeUnbound(ZONE).answer(build_query(ALLOWED))`, L261 `client[0] == '127.0.0.5'`, L262 `headers == [proxyv2.header(client, dot, tcp=True)]`
- L268 tls 1 2 and 1 3 clients are both served. L287 `(dnswire.parse(reply).rcode, version) == (0, negotiated)`
- L293 cli dot options default to off and pfsenses config path. L295 `(args.dot, args.pfsense_config) == (False, '/cf/conf/config.xml')`, L297 `(args.dot, args.pfsense_config) == (True, '/tmp/c.xml')`
- L300 an encrypted private key is refused without prompting and plain dns keeps serving. L306 `b'ENCRYPTED' in key`, L321 `child.stderr is not None`, L342 `(status, answered) == (0, 1)`, L344 `error.startswith('pfb_dns_proxy error: DNS over TLS is off, serving plain DNS only: ')`, L346 `'(DoT)' not in listening`, L347 `'Enter PEM pass phrase' not in text and 'Traceback' not in text`

**Comment and description index.**

- L1 DNS over TLS on the client side: the pfSense DNS Resolver's own DoT settings (config.xml), a TLS listener, and the PROXYv2 hop to Unbound that carries the TLS client's address.
- L48 config.xml with the wanted DoT settings; by default the matching <cert> sits behind a decoy.
- L127 The caller's --dot decides: the Resolver's own DoT is turned off while the proxy serves it.
- L133 the configs differ in that switch only
- L200 keeps the encrypted key from prompting on the test's terminal
- L209 it was there...
- L210 ...and is gone
- L232 the module logs to /var/log/pfblockerng
- L257 DoT is its own listener on the resolver's tlsport
- L259 a blocked name never leaves the proxy
- L262 PROXYv2 TCP header with the TLS client's address
- L306 the key really is passphrase-protected
- L312 open and never written: a passphrase prompt would block reading it
- L316 no controlling terminal, so a prompt can only go to that pipe
- L318 a proxy stuck on a prompt never listens: EOF, not forever
- L329 an answer proves the event loop runs, so its SIGTERM handler is installed
- L335 to EOF: the shutdown lines
- L342 the proxy itself answers a header-only query FORMERR

### tests/dns_proxy/test_dnswire.py

- L44 encode query matches hand built bytes. L46 `dnswire.encode(message) == _hdr(1, flags=256) + WWW + b'\x00\x01\x00\x01'`
- L49 parse hand built query. L51 `(message.id, message.flags, message.rcode, message.opcode) == (43981, 256, 0, 0)`, L52 `message.questions == [Question('www.example.com.', dnswire.TYPE_AAAA, IN)]`, L53 `message.answers == message.authority == message.additional == []`
- L56 response round trips and compresses owner names. L59 `wire.count(b'\xc0\x0c') == 4`, L60 `b'\xc0\x10' in wire`, L62 `[rr.rtype for rr in message.answers] == [dnswire.TYPE_A, dnswire.TYPE_AAAA, dnswire.TYPE_CNAME, dnswire.TYPE_TXT]`, L68 `message.answers[0] == RR('www.example.com.', dnswire.TYPE_A, IN, 300, bytes([192, 0, 2, 1]))`, L69 `message.answers[2].rdata == b'\x06target\x07example\x03com\x00'`, L70 `message.answers[3].rdata == b'\x0bhello world'`, L71 `message.authority[0].rtype == dnswire.TYPE_SOA`, L72 `dnswire.encode(message) == wire`
- L75 parse expands compression pointers inside rdata. L82 `[rr.rdata for rr in message.answers] == [b'\x03www\x07example\x00', struct.pack('!H', 10) + b'\x04mail\x07example\x00', b'\x02ns\x07example\x00\x05admin\x07example\x00' + struct.pack('!IIIII', 1, 2, 3, 4, 5)]`
- L89 parse keeps rdata of types that may not be compressed. L92 `message.answers[0].rdata == srv`
- L95 parse ignores bytes after the last record. L97 `len(message.questions) == 1`
- L100 names round trip escaped labels. L102 `dnswire.encode_name('a\\.b.example.') == wire`, L104 `message.questions[0].name == 'a\\.b.example.'`, L106 `nonprintable.questions[0].name == '\\001.'`
- L109 opt record marks edns and carries the do bit. L111 `(opt.name, opt.rtype, opt.rclass, opt.ttl, opt.rdata) == ('.', dnswire.TYPE_OPT, 1232, 32768, b'')`, L113 `dnswire.parse(wire).additional == [opt]`
- L133 rr from text builds the wire rdata. L135 `(rr.name, rr.rtype, rr.rclass, rr.rdata) == (text.split()[0], rtype, IN, rdata)`, L136 `rr.ttl == int(text.split()[1])`
- L153 rr from text rejects what it cannot encode. L154 `pytest.raises(ValueError)`
- L162 every truncation of a valid response is rejected. L163 `pytest.raises(WireError)`
- L167 pointer to itself is rejected. L168 `pytest.raises(WireError, match='backwards')`
- L172 forward pointer is rejected. L173 `pytest.raises(WireError, match='backwards')`
- L177 two pointers aimed at each other are rejected. L180 `pytest.raises(WireError)`
- L184 truncated pointer is rejected. L185 `pytest.raises(WireError)`
- L190 label longer than 63 or reserved type is rejected. L193 `pytest.raises(WireError, match='reserved')`
- L197 encoding a label longer than 63 is rejected. L198 `pytest.raises(ValueError, match='label')`
- L202 name of 255 octets is accepted and 256 is not. L204 `dnswire.parse(_hdr(1) + longest + b'\x00\x01\x00\x01').questions[0].name == 'a.' * 127`, L205 `pytest.raises(WireError, match='255')`, L207 `pytest.raises(ValueError, match='255')`
- L211 empty label in the middle of a name is rejected. L212 `pytest.raises(ValueError)`
- L216 question count zero parses to no questions. L218 `message.questions == []`
- L221 header counts larger than the packet are rejected before parsing. L222 `pytest.raises(WireError, match='count')`
- L226 header shorter than twelve bytes is rejected. L227 `pytest.raises(WireError, match='header')`
- L231 rdlength beyond the packet is rejected. L233 `pytest.raises(WireError, match='rdata')`
- L237 name inside rdata that runs past rdlength is rejected. L240 `pytest.raises(WireError, match='rdata')`

**Comment and description index.**

- L1 dnswire: the stdlib DNS codec. Packets are hand-built so the codec is not graded against itself.
- L24 A response with one RR of every supported type, owners equal to the question name.
- L58 owner == question name -> pointer to offset 12; the SOA owner example.com. -> pointer into the question
- L72 re-encoding the parsed message is stable
- L76 "example." label at offset 14
- L142 type the module never writes
- L143 rdata missing
- L178 offset 12 points at 16 and offset 16 points back at 12: a cycle needs one non-backward hop
- L191 The label fits the packet, so only the reserved-type rule can reject it (not "truncated label").
- L203 255 octets on the wire
- L238 CNAME rdlength 2 covers "\x01a" only; the name's root octet sits OUTSIDE the declared rdata

### tests/dns_proxy/test_connection_limits.py

- L188 connections beyond the cap are closed unread and the others keep working. L214 `turned_away == [b'', b'']`, L215 `upstream_connections == 2`, L216 `kept == (3, 0)`, L217 `len(_overload_lines(warnings)) == 1`, L218 `'TCP client limit of 2' in _overload_lines(warnings)[0]`
- L221 a new overload after the clients drained is logged again. L242 `asyncio.run(scenario()) == [1, 2]`
- L245 the default idle timeout is 30 seconds. L247 `pfb_dns_proxy.TCP_IDLE_TIMEOUT == 30.0`
- L250 a client that sends nothing holds its slot only until the idle timeout. L270 `(over_cap, silent_sent) == (b'', b'')`, L271 `reply == (5, 0)`
- L274 the tcp cap does not limit udp. L284 `(reply.id, reply.rcode, len(reply.answers)) == (6, 0, 1)`
- L300 a connection that is gone before its handler runs does not keep a slot. L309 `[writer.closed for writer in writers] == [True, True, True]`, L310 `frontend._clients == set()`
- L316 a dot client over the cap is refused during its handshake and sent no handshake bytes. L335 `asyncio.run(scenario()) == ('refused during the handshake', b'', 2)`
- L338 a dot client still in its handshake holds a slot. L350 `asyncio.run(scenario()) == 'refused during the handshake'`
- L356 the default handshake deadline is 10 seconds. L357 `pfb_dns_proxy.TLS_HANDSHAKE_TIMEOUT == 10.0`
- L360 a dot client that never sends a hello is disconnected at the handshake timeout and its slot is freed. L378 `asyncio.run(scenario()) == (b'', (5, 0))`
- L381 a non tls client is dropped without a traceback and the next client is served. L407 `sent == b'' or sent[0] == 21`, L408 `dnswire.parse(reply).id == 8`, L409 `_tracebacks_logged(caplog, capfd.readouterr().err) == []`
- L423 the traceback predicate flags a log that has one. L428 `TRACEBACK_HEADER in text`, L438 `_tracebacks_logged(caplog, capfd.readouterr().err) != []`
- L441 the traceback predicate passes a log without one. L447 `_tracebacks_logged(caplog, capfd.readouterr().err) == []`

**Comment and description index.**

- L1 Client connection limits of the TCP and DoT listeners, and the DoT handshake deadline. A connection over the cap is closed at accept without being read and without opening an upstream connection; on a DoT listener that is before the first TLS handshake byte, and a client still in its handshake holds a slot. The connections already served keep working, a freed slot is reusable, and an overload burst costs one log line (as for UDP). The cap scenarios run against the plain TCP listener and the DoT listener, which share one cap.
- L34 A Frontend that reports each finished TCP/DoT client handler, so a test waits for a slot to free, not polls.
- L96 What the server sent before it closed the connection; a reset or a TLS abort is a close too.
- L109 A connection that is accepted and answered, so its slot is taken before the next client connects.
- L117 Wait for one client handler to finish; one that never ran or never finished fails at the watchdog.
- L125 Whether a DoT client's TLS handshake with `server` failed (EOF or reset) or produced a session.
- L135 Everything `server` sends, before it closes, in answer to a bare TLS ClientHello (this side never goes on).
- L141 nothing to read yet: the ClientHello is waiting in `outgoing`
- L151 Connect over the cap and send a query; returns what the server sent back before closing (nothing). A DoT client is refused during its handshake, so for it the connect itself fails; a TLS session over the cap is the defect, not a variant of the result.
- L168 the handler has returned: nothing of this connection is left to happen
- L176 What carries a traceback: log records with exc_info or a traceback in their text, and stderr lines of one.
- L204 the first client left: its slot is free
- L205 asserts it was answered
- L214 closed unread: not a byte of reply to the query each one sent
- L215 only the two served clients ever reached Unbound
- L216 a client that was in before the cap was hit is unaffected by it
- L217 two turned-away clients, one burst, one line
- L238 no client left: the burst is over
- L246 Unbound's tcp-idle-timeout default. The tests around it shorten the timeout, so nothing else pins this value.
- L258 takes the only slot and says nothing
- L261 the idle timeout closes it
- L263 the slot is back
- L271 answered locally: the slot was free again
- L288 The StreamWriter of a connection whose peer reset it before the handler started: no addresses any more.
- L302 three would fill a cap of one for good if they leaked
- L319 ends a server that did start a handshake
- L342 Accepted before the next client connects, so asyncio runs its handler (and takes the slot) first.
- L343 TCP only: no ClientHello
- L368 no TLS, no bytes
- L370 a server without a deadline holds this until the watchdog
- L372 the only slot is usable again
- L407 nothing, or a TLS alert record: never an HTTP or DNS answer
- L408 the garbage client did not take the listener down
- L428 the fixture is a real traceback, not a stand-in for one
- L437 how the proxy prints a query task that failed

### tests/dns_proxy/hang_guard.py


**Comment and description index.**

- L1 A per-test alarm (standard library only): a test that hangs fails with a message instead of stalling the run. conftest.py imports the fixture so every test in this directory has it; `-p hang_guard` loads it anywhere else. PFB_TEST_TIMEOUT (seconds, default 60) sets the limit. The alarm covers the test and its function-scoped fixtures, not module-scoped ones (the Docker image build takes minutes). POSIX only: it needs SIGALRM.

### tests/dns_proxy/frontend_helpers.py


**Comment and description index.**

- L1 Wire builders and a fake PROXYv2-speaking Unbound shared by the DNS proxy tests.
- L26 stuck-run guard for socket waits; never asserted on
- L27 12-byte signature + ver/cmd + family + 2-byte length
- L39 A one-question query; `edns` adds an OPT, and `do` adds one with the DNSSEC-OK bit set.
- L46 pfb_dns_proxy.bind() on each address; the first ListenError propagates once the ones already bound are closed.
- L59 Serve UDP and TCP on each address (port 0 picks one port per address); returns the bound (host, port)s.
- L66 Serve DNS over TLS on each address; returns the bound (host, port)s.
- L70 RFC 8914 Extended DNS Error
- L76 The raw reply an upstream resolver gives for one name, whatever Unbound makes of it on the way to its client: RCODE, the RA and AA header bits, RFC 8914 (info code, extra text) pairs and answer records (`{name}` is the queried name).
- L101 Stands in for Unbound behind the proxy: answers from a table, records every query it is sent. A name in `verdicts` (lower case, trailing dot) is answered with that raw reply instead of the table's, which is how a test makes the upstream behind a REAL Unbound say NXRA, an Extended DNS Error, a null address and so on.
- L129 UDP responder on a loopback port served from a thread (a real Unbound forwards a zone to it). `delay` (seconds, settable between queries) holds each reply back on its own timer, so queries that arrive together are all in flight together instead of being answered one after the other.
- L174 (PROXYv2 header, the rest) of a buffer that starts with one.
- L180 UDP+TCP listener on one loopback port that records each PROXYv2 header and answers via FakeUnbound.
- L247 Send one datagram from `source`; return (reply, client socket address). A stuck run fails at the watchdog.
- L263 One length-framed query over a fresh TCP connection from `source`; return (reply, client socket address).
- L276 One datagram per (source, wire), sent back to back in list order once every socket exists; replies in list order. Nothing awaits between the sends, so the first query is on the wire, in order, before the second one starts.
- L296 One length-framed query per (source, wire) on its own connection; all written before any reply is read. The queries are written in list order, but the proxy may service the connections in either order.
- L324 The real pfb_dns_proxy.py as a child process, once it says it listens: (child, its first UDP+TCP port). Leaving the block cleanly stops it with SIGTERM and requires exit status 0; leaving it by an exception just reaps it. A proxy that never says it listens fails at EOF of its stderr (the watchdog kills it), with what it said.

### tests/dns_proxy/frontend_constants.py


**Comment and description index.**

- L1 Names and fixture text shared by the DNS proxy tests (imports nothing from the proxy itself).
- L20 python_blocking/python_cname on: the DNSBL VIP answers blocks and CNAME chains are validated.
- L35 pfb_py_ss.txt as pfb_ss_csv_rows() writes a CNAME redirect: domain,cname,target,baked_v4,baked_v6. The baked
- L36 addresses differ from every address the fake authoritative serves, so an answer shows whether the CNAME target
- L37 was chased or the module's baked fallback ran.
- L48 Group Policy bypass: a client on [GP_Bypass_List] is never DNSBL-blocked (pfb_unbound.py _load_gp_bypass_list).
- L58 The (log file, line) pairs the module tried to write, in order; a test waits on them instead of sleeping.
- L70 The log once `done(log)` holds; raises with what was seen when it does not within `timeout` (a stuck run).

### tests/dns_proxy/dot_helpers.py


**Comment and description index.**

- L1 A test certificate, pfSense config.xml text and a DoT client for the DNS over TLS tests. The certificate comes from the `openssl` CLI, which the tests REQUIRE: its absence fails the test, never skips it.
- L30 A self-signed certificate valid for `localhost` and 127.0.0.1 as (certificate PEM, private key PEM). The key is plain unless `passphrase` is given: then it is the PKCS#8 encrypted form the openssl CLI writes.
- L54 A config.xml <cert> entry; `crt`/`prv` are the element TEXT (base64), None leaves the element out.
- L78 The relevant slice of a pfSense config.xml: <unbound> DoT settings plus whatever <cert>/<ca> `entries` say.
- L95 One length-framed query over TLS to `server`, trusting only the certificate PEM at `trust`. Returns (reply, the client's socket address, negotiated TLS version). A stuck run fails at the watchdog.
- L118 A TLS connection to `server` that stays open, trusting only the certificate PEM at `trust`.

### tests/dns_proxy/conftest.py


**Comment and description index.**

- L1 Fixtures: put the shipped DNS proxy on sys.path and boot the REAL shipped pfb_unbound.py through the shim. Run: python3 -m pytest tests/dns_proxy
- L22 A module dir shaped like /var/unbound: shipped code (symlinked, byte-identical), ini, manifest, raw feed.
- L42 init_standard() replaces sys.stderr with a file logger; register monkeypatch's auto-restore.
- L55 Drops pfb_py_ss.txt into the module dir; init_standard() reads it, so it must exist before `booted`.
- L61 `booted` with the SafeSearch CNAME redirects of SAFESEARCH_CSV loaded.
- L67 Adds [GP_Bypass_List] (BYPASSED_CLIENT) to pfb_unbound.ini; init_standard() reads it, so it precedes `booted`.
- L74 `booted` with BYPASSED_CLIENT on the Group Policy bypass list.
- L80 Sets `forwarding = true` in [MAIN] (the Resolver forwards): init_standard() reads it, so it precedes `booted`.
- L87 `booted` with the Resolver in forwarding mode, the only mode in which upstream blocks are detected.
- L93 A self-signed localhost certificate as (certificate PEM, private key PEM), made once per test module.
- L94 imported late: it needs the proxy dir that this module puts on sys.path

### src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py


**Comment and description index.**

- L1 Real implementations of the names Unbound's pythonmod injects into pfb_unbound.py (`TYPE_CHECKING` block there). install() exposes them on `builtins` (the technique the repo's test suite uses with the stub) and imports the shipped pfb_unbound.py UNCHANGED from a module dir. Behaviour mirrors Unbound 1.2x: pythonmod/interface.i (DNSMessage, rrsets, rr_data), pythonmod_utils.c (createResponse) and services/mesh.c (how a finished query is sent). Not modelled: the message cache (storeQueryInCache/invalidateQueryInCache are no-ops that keep nothing: the daemon runs for weeks) and the cache and local callbacks, which fire only inside Unbound. The query_response callback fires here too, but only on what pfb_upstream_observer.py reports from inside Unbound (fire_query_response): a reply the proxy relays is Unbound's rebuilt one, which no longer shows what the upstream said.
- L42 pythonmod's runtime constants (interface.i), NOT wire header bits.
- L56 util/module.h enum positions
- L74 Registered inplace callbacks by kind ("reply", "reply_cache", "reply_local", "reply_servfail", "query_response").
- L79 sys.__stderr__, not sys.stderr: init_standard() replaces sys.stderr with a logger.
- L128 RRs, RRSIGs excluded
- L130 2-byte rdlength + uncompressed rdata, the RRs first, then their RRSIGs
- L146 reply_info.rrsets: like pythonmod's wrapper, an index past the end reads as None instead of raising.
- L156 wire header flags (rcode in the low 4 bits)
- L158 createResponse never stamps it; the module does
- L180 Labels INCLUDING the root label, so the TLD is [-2]; raises on a non-UTF-8 label like the real property.
- L197 Group each section's RRs into rrsets the way parse_create_msg does: one per (owner, type, class), RRSIGs attached to the set they cover, EDNS dropped. Returns (rrsets, per-section rrset counts, minimum TTL).
- L231 Unbound's dns_msg (`qinfo`, `rep`) plus the RR sections the proxy serialises when it answers itself.
- L249 What createResponse makes of a reply from Unbound: EDNS removed, CD cleared. `fallback` stands in for a question section the reply lacks (Unbound's access-control REFUSED has none).
- L274 Replace qstate.return_msg with a fresh message built from the text RRs; False if one cannot be encoded.
- L320 pythonmod hands init() the real struct; the module only forwards it to register_inplace_cb_*.
- L340 One entry of qstate.edns_opts_back_in_iter, the upstream's EDNS options: pythonmod shows `.code` and `.data`.
- L347 Invoke the registered inplace callback the way pythonmod does, with the client in `repinfo`.
- L354 pythonmod logs a failing callback and still sends the reply
- L359 Invoke the registered query_response callback the way pythonmod does: the qstate (the upstream's EDNS options in edns_opts_back_in_iter) and the RAW upstream response, which is what the module classifies an upstream block on.
- L366 pythonmod logs a failing callback and carries on
- L438 Inject the names, chdir to `module_dir` (pfb_unbound.ini lives there) and import its pfb_unbound.py.
- L464 Undo install(): builtins, sys.modules and sys.path as they were (the CWD stays where it is).

### src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py


**Comment and description index.**

- L1 PROXY protocol v2 header builder (haproxy proxy-protocol.txt, section 2.2): PROXY command, INET/INET6, TCP/UDP.
- L9 version 2, command PROXY
- L13 Header announcing that `src` (the real client) reached `dst`; both hosts must be the same IP family.

### src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py


**Comment and description index.**

- L1 The pfSense DNS Resolver's DNS over TLS settings, read from config.xml, as a TLS server context. Two of the settings Unbound is configured from (pfSense src/etc/inc/unbound.inc): `unbound/sslcertref` (the refid of a top-level <cert>) and `unbound/tlsport` (853 unless it is not a port). `unbound/enablessl` is not read: the caller's --dot decides, and the Resolver's own DoT is off while the proxy serves it. Unbound is given the certificate followed by its CA chain; so is this. Standard library only.
- L16 config.xml is the box's own trusted file
- L25 DoT cannot be served from this config.xml; the message says why and names the file.
- L31 the server certificate, then each CA up its chain, joined by newlines
- L51 Each CA the certificate's `caref` leads to, nearest first; a missing CA or a loop ends the chain.
- L63 The DoT settings of the DNS Resolver in the pfSense config.xml at `path`, or DotConfigError.
- L91 Password callback: without one OpenSSL prompts on the terminal, which a daemon cannot answer.
- L98 A TLS 1.2+ server context for the settings. load_cert_chain() wants files, so the PEMs go through a private (0700) directory of 0600 files that is gone before this returns, however the load ends.
- L112 ssl.SSLError is an OSError

### src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py


**Comment and description index.**

- L1 pfb_upstream_observer.py
- L2 pfBlockerNG - Unbound python script for upstream-block detection while the DNS proxy hosts pfb_unbound.py
- L4 part of pfSense (https://www.pfsense.org)
- L5 Licensed under the Apache License, Version 2.0, as pfb_unbound.py.
- L7 Reports each RAW upstream response to the DNS proxy (issue #267); runs inside Unbound, changes nothing. In proxy mode pfb_unbound.py runs in the proxy, and Unbound rewrites every reply it sends: RA set, AA clear, the upstream's EDNS options (Extended DNS Errors) dropped. Only a callback on the raw upstream response can tell an upstream block (NXRA, EDE 15/17) from an ordinary answer, so while the Resolver forwards Unbound runs this script as its python module. It relays the facts and nothing else; the proxy classifies and logs them with the module's own code. One JSON datagram per upstream response, sent to the Unix socket SOCKET: {"client": address, "qname": text, "qtype": number, "flags": wire header flags (RCODE in the low 4 bits), "opts": [[EDNS option code, data as hex], ...]} Installed as /var/unbound/pfb_upstream_observer.py and named by `python-script:`. SOCKET is relative to Unbound's working directory (its chroot, /var/unbound), where the proxy creates it (pfb_dns_proxy.py OBSERVER_SOCKET). An answer is never delayed or changed: the send does not block, and a proxy that is not listening just loses the report. Standard library only.
- L29 Names Unbound's embedded Python injects into a script's globals; imported only so type checkers can resolve them.
- L54 Unbound must start either way
- L94 the proxy is not listening, or its socket is full: the report is lost, the answer is not
- L96 once: this runs for every upstream response

### src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py


**Comment and description index.**

- L1 pfBlockerNG DNS proxy (issue #3512): UDP+TCP+DoT, runs the SHIPPED pfb_unbound.py unchanged. DNSBL decisions are answered here; every other query is forwarded to Unbound (moved off the client port) behind a PROXYv2 header carrying the real client address, so Unbound's cache, access control and query log see the client. /usr/local/pkg/pfblockerng/pfb_python.sh -u /usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py --listen 192.0.2.1 --listen ::1 --port 53 --upstream 127.0.0.1:5353 --module-dir /var/unbound --listen ADDR address to serve on, repeatable (default 127.0.0.1) --port N client-facing UDP and TCP port (default 53) --upstream H:P Unbound with `proxy-protocol-port: P` (default 127.0.0.1:5353) --module-dir DIR dir holding pfb_unbound.py, pfb_dnsbl_regex_rules.py, pfb_unbound.ini and the manifest (default /var/unbound); the process works in that directory, as Unbound's chroot does, and creates the observer socket pfb_upstream.sock there (see below) --timeout SECONDS wait for Unbound before answering SERVFAIL (default 5) --dot also serve DNS over TLS, as the pfSense DNS Resolver is set up for (see below) --pfsense-config P pfSense config.xml to read the DNS Resolver's DoT settings from (/cf/conf/config.xml) --no-module pfB-DNS with DNSBL off: boot no pfb_unbound.py and forward every query to Unbound (see below) --user NAME give up root for NAME after binding the sockets and before the module boots (default: keep it) --user: the sockets (port 53, DoT) and the TLS context are made as the starting user, then supplementary groups, group and user are set to NAME's, then the module boots, so every file it creates belongs to NAME. An unknown NAME (or '') or a switch the OS refuses exits 1 with the reason; nothing is bound for an unknown NAME. --no-module: no module is imported or booted, so --module-dir is neither read nor needs to exist, the working directory stays where it is and no observer socket is made. A query that passes the header checks and parses is forwarded to Unbound as it is and Unbound's reply relayed as it is (silence is a SERVFAIL, as in the module mode); there are no decisions and no MODDONE pass. Listeners, DoT, the caps, the timeouts and --user are the same as without it. Upstream blocks (issue #267): Unbound rewrites every reply it sends (RA set, AA clear, the upstream's EDNS options dropped), so the proxy cannot tell from a relayed reply that the upstream blocked it. While the Resolver forwards, Unbound runs pfb_upstream_observer.py, which sends each RAW upstream response to the Unix socket pfb_upstream.sock that the proxy creates in --module-dir (mode 0600, replacing a stale one); the proxy fires the module's own inplace_cb_query_response on it, so the log line, the Upstream counter and the forwarding gate are the module's. A socket that cannot be made is one error line, and the proxy serves without upstream-block detection. Each --listen address is bound on its own: one that cannot be bound (no longer an address of this box, port in use) is logged as a warning and skipped, and DoT is bound per address the same way. It exits 1 only when no address binds UDP+TCP; DoT that binds nowhere leaves the plain listeners serving. --dot reads unbound/sslcertref and unbound/tlsport (853 if unset) from config.xml, serves the referenced certificate on every --listen address at that port (TLS 1.2+), and forwards a DoT query to Unbound like a TCP one, with the TLS peer's address in the PROXYv2 header. unbound/enablessl is not read: --dot decides, since the Resolver's own DoT is off while the proxy runs. If the certificate is missing, unusable or its key is passphrase-protected, DoT stays off: one error line with the reason, and the plain listeners serve (exiting would only make the supervisor relaunch every 5 s with LAN DNS down). There is no self-signed fallback and no passphrase prompt. Limits: at most 128 TCP and DoT connections at once (over that they are closed at accept, before any DoT handshake byte, one log line per burst; a handshake in progress holds its slot), 512 UDP queries in flight, and a DoT handshake must finish within 10 s. The module expects /var/log/pfblockerng to exist, as on pfSense. Standard library only; Python 3.11+.
- L85 Unbound's tcp-idle-timeout default
- L88 answer, authority and additional records together; a real query carries an OPT, maybe a TSIG
- L89 concurrent UDP queries, each holding an upstream socket; more are dropped
- L90 TCP and DoT connections at once; each opens one Unbound connection lazily; more are closed
- L91 a DoT client that has not finished its handshake by then is dropped (asyncio: 60 s)
- L93 in --module-dir, which is the working directory; pfb_upstream_observer.py SOCKET
- L95 EDNS options in one observer report; an upstream reply carries a handful
- L96 hex digits of one option's data (4 KiB: more than an upstream UDP reply holds)
- L97 a name in text form with every byte escaped as \DDD is at most 4 * 255
- L105 init_standard() points sys.stderr at a logger writing to py_error.log. If LOG_DIR is unusable no handler is installed, and the logger's last-resort handler writes back into sys.stderr: endless recursion. Give it one.
- L115 Install the Unbound API shim, import the shipped module from `module_dir` and run its init_standard().
- L118 init_standard() replaces it with a logger that has no flush()
- L139 The user to run as does not exist, or the OS refused to become it; the message is what the operator sees.
- L150 Become `account`: supplementary groups first, then the group, then the user, which takes away the right to do the other two. Becoming the user the process already is (root to root) works and changes nothing.
- L171 (client, local) as one IP family for the PROXYv2 header: IPv4-mapped IPv6 becomes IPv4, scope ids go, and a local address of the other family (a dual-stack wildcard) becomes the client family's unspecified address.
- L201 A listening socket could not be made; the message names the address and says why.
- L205 Bound sockets for the address `host`, not yet served: TCP listening, and UDP on the same port when `udp`. Binding is its own step so it happens as the starting user (port 53 needs root) and before the privilege drop; UDP datagrams wait in the socket until serve_listeners() reads them, so none is lost while the module boots.
- L224 create_server() decorates exc.strerror
- L231 bind() on each address on its own: one that cannot be bound is logged as a warning and left out, so the result may be empty.
- L251 A bare error reply as Unbound's error_encode builds it: question echoed, RD and CD copied, EDNS echoed.
- L257 The module's replacement message, addressed to this client.
- L268 What pythonmod would give inplace_cb_query_response for one observer report: the qstate carrying the upstream's EDNS options and the raw response. ValueError if the datagram is not a well-formed report.
- L323 resolve() relays instead when there is no module
- L328 Answer one client query: parse it, let the module decide, forward to Unbound when it defers. None means the packet is dropped. `forward` sends the client's own bytes to Unbound (with its PROXYv2 header) and returns Unbound's reply bytes, or None if there is none. The header is checked before anything is parsed, so a hostile packet costs a constant, and every FORMERR is header-only.
- L334 no header, or a response: never answered (no reflection loops)
- L366 An error rcode from Unbound (SERVFAIL, REFUSED...) is the module's return_rcode; NXDOMAIN stays
- L367 in the reply flags, as Unbound's iterator leaves it.
- L374 the module left Unbound's answer alone: pass its bytes through
- L385 Emulate MODULE_RESTART_NEXT as the SafeSearch CNAME redirect uses it (safesearch_cname_redirect). The module planted `orig -> CNAME -> target` and expects Unbound's iterator to chase the target, then runs its post-resolution pass on the combined answer. Unbound will not chase a CNAME a module hands it, so this plays the iterator: ask Unbound for the target as the same client, give the module the planted CNAME plus the target's answer records, and run that pass once. A chase that finds nothing leaves the CNAME alone in the message, which is what makes the module answer with its baked address. Returns the module's state.
- L401 an unparseable reply is a SERVFAIL, as above
- L403 A module that asks for yet another restart is not obeyed: the chased answer is final, so that is a SERVFAIL.
- L407 Reply to the client the way mesh_send_reply does: rcode != 0 is a bare error, no message is SERVFAIL.
- L421 Handle one datagram from pfb_upstream_observer.py: fire the module's query_response callback on the raw upstream response it reports, so the module logs an upstream block (and counts it) exactly as inside Unbound. A malformed datagram is dropped; the first one is warned about, not every one.
- L434 Receive the observer's reports on the Unix datagram socket `path`: mode 0600, so only its owner (the user Unbound runs as) can report. A socket left by a previous proxy is replaced; anything else at `path` raises OSError and is left alone.
- L473 Start serving sockets from bind(): TCP, and UDP where the listener has one. With `context` the TCP side is DoT (the same framing as TCP), each client's handshake running in its handler. Returns the bound (host, port)s.
- L506 Close a connection that arrived over the cap: nothing is read from it (a DoT client gets no TLS handshake either) and no Unbound connection is opened.
- L508 one line per burst, not per connection
- L518 One client connection: length-framed queries answered one at a time, one upstream connection reused. `context` makes it DoT: the TLS handshake runs here, after the cap check, and a handshake in progress holds the slot; one that fails or times out just closes the connection.
- L527 the peer reset the connection before this handler ran
- L534 Nothing may be awaited before this: the ClientHello must still be on the socket, not in `reader`.
- L546 a client that never reads is dropped
- L568 one line per flood, not per packet
- L614 One query to Unbound over its own connected UDP socket, PROXYv2 header in front; None on silence or error.
- L621 out of descriptors: the caller says so once, as for any silence from Unbound
- L633 The upstream TCP connection of one client connection: opened on first use, PROXYv2 header first, reused.
- L657 a connection Unbound closed while idle gets one fresh try, nothing else does
- L697 The DoT settings and TLS context, or (None, None) after one error line when the Resolver's DoT setup cannot be served: the plain listeners must not go down with it, and a supervisor restart would not fix it.
- L713 Bind, drop root for `args.user`, boot the module (not with `args.no_module`), serve until `stop` is set (SIGINT/SIGTERM when not given), then shut everything down. The sockets and the TLS context are made as the user the process started as; the drop comes after them and before the boot, so what init_standard() and the watchers create belongs to `args.user`. `on_ready` gets the bound (host, port)s: the UDP+TCP listeners first, then the DoT ones. A user that does not exist, a drop the OS refuses (DropError) or no address that can be bound for UDP+TCP (ListenError) raises before the module boots; an address that cannot be bound is logged and skipped, and a DoT configuration that cannot be served (DotConfigError) is logged as one error line and leaves DoT off.
- L747 relative: boot() made --module-dir the working dir

### src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py


**Comment and description index.**

- L1 Standard-library DNS wire codec (RFC 1035 with the RFC 6891 OPT record) for the pfBlockerNG DNS proxy. Names are absolute presentation strings ("example.com.", root "."); `\.`, `\\` and `\DDD` escape the bytes a label may carry. RR rdata is kept canonical: names inside RFC 1035 rdata types are expanded (never compressed), which is also how Unbound stores them. `encode` compresses owner names only.
- L59 rdata layouts of the RFC 1035 types, the only ones whose names may be compressed on the wire:
- L60 a number is a run of fixed octets, None is a domain name.
- L77 a name has at most 127 labels, so a longer pointer chain is not a compressed name
- L82 The packet is not a well-formed DNS message.
- L124 An empty EDNS OPT pseudo-RR: the class field carries the UDP size, the TTL field the DO bit.
- L148 Presentation name -> labels (no root label). Raises ValueError for what cannot go on the wire.
- L194 The name an uncompressed domain-name rdata (CNAME, NS, PTR) holds, in presentation form.
- L199 Labels of the name at `pos` (following compression pointers) and the offset just past it in the stream. A pointer must point strictly backwards, so a loop is impossible by construction; at most _MAX_HOPS pointers are followed, because a chain of pointers aimed at the previous pointer costs a hop per link on every read.
- L265 Parse a DNS message. Bytes after the last declared record are ignored.
- L300 Serialise a message, compressing owner names against everything already written.
- L367 Build an RR from `name ttl IN type rdata` (A, AAAA, CNAME, TXT, SOA); ValueError for anything else.
- L379 reject a name that cannot be encoded now, not when the reply is serialised

