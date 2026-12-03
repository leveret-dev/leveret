# Runtime discovery · pfBlockerNG/pfBlockerNG#3517

Snapshot `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Static review. Locations below are relative to the six-file Python source directory or to `tests/dns_proxy` for tests.

## Candidates

| Reach | Confidence | Location | Scenario, consequence and reasoning |
|---|---|---|---|
| supported | sure | pfb_dns_proxy.py:358 | A resolver ACL can refuse a subnet, yet the proxy returns DNSBL, noAAAA and direct SafeSearch answers to that subnet. NEW can reach FINISHED before any backend call. The ACL lives in Unbound. The integration refusal test at test_integration_unbound.py:291 uses only an allowed domain. |
| supported | sure | pfb_dns_proxy.py:372 | An explicit upstream REFUSED for a SafeSearch CNAME name still enters MODDONE. The module plants a referral, the target chase is refused too, and the shipped module can substitute its baked address with NOERROR. Access policy is lost even on a request that reached Unbound. |
| supported | sure | pfb_dns_proxy.py:401 | A truncated UDP target reply loses TC because the chase takes only its answers. A partial set can look complete, or a target with an address can yield the baked fallback. The client loses the indication to retry over TCP. |
| supported | sure | pfb_dns_proxy.py:399 | The target chase forces RD and carries only DO into a fresh OPT. A cache-only query can trigger recursion and a client asking for checking disabled can get a different target answer. EDNS options affecting the result are also discarded. |
| supported | sure | pfb_dns_proxy.py:584 | There is no client UDP payload budget for a synthesized response. Even when the backend fits its own response into that budget, adding the planted CNAME can exceed it. The client can lose the response without receiving TC. At the TCP framing boundary the analogous growth can make pack fail at line 545. |
| supported | sure | pfb_dns_proxy.py:373 | Object identity misses in-place module changes. For an original answer already containing the configured SafeSearch CNAME and an address, the shipped module sets rep.security to insecure in place. If the original wire has AD, the relay preserves AD despite the module's decision. |
| supported | sure | pfb_dns_proxy.py:337 | Non-QUERY opcodes go straight to forward. If Unbound does not answer, None reaches both listeners as a silent drop. A connected client waits instead of receiving a failure with its transaction ID and opcode. |
| supported | sure | pfb_dns_proxy.py:339 | An ordinary QUERY with nine otherwise legitimate extra RRs gets FORMERR solely from the aggregate count, even in forward-only mode and before the backend can decide validity. |
| supported | sure | pfb_dns_proxy.py:245 | A locally answered query with an unsupported EDNS version receives ordinary data and a new version-zero OPT. Multiple OPTs are also silently reduced to one. The resolver is never consulted for BADVERS or FORMERR. [RFC 6891](https://www.rfc-editor.org/rfc/rfc6891#section-6.1) |
| supported | sure | pfb_dns_proxy.py:353 | A non-IN question can enter IN-only filter synthesis. operate checks qtype but constructs IN records. The proxy echoes the original class in the question and returns answers in another class. test_hostile.py:306 checks only the input to operate. |
| supported | likely | pfb_dns_proxy.py:358 | TSIG-bearing queries can be answered or rewritten locally without verifying the incoming signature or signing the replacement. A client requiring authenticated DNS messages cannot accept the synthesized reply. |
| default | sure | pfb_dns_proxy.py:652 | Upstream writer.drain has no timeout. A backend that stays connected without consuming buffered data can hold a client slot indefinitely. test_hostile.py:209 stalls only the client-facing drain, which has a separate deadline. |
| supported | sure | pfb_dns_proxy.py:655 | The reconnect loop retries on every read timeout, incomplete read or socket error on a reused connection, including after sending the entire request. A backend can receive an accepted request twice if its first reply is lost. Non-QUERY opcodes take this path too. |
| supported | sure | pfb_dns_proxy.py:654 | TCP accepts the first response frame regardless of ID or question. A mismatched frame is delivered to the wrong request. An upstream producing multiple response frames also leaves surplus frames for later queries on that connection. Reach of multi-frame replies depends on backend configuration. |
| supported | sure | pfb_dns_proxy.py:605 | A matching UDP ID alone completes the future. A short same-ID frame or a matching-ID packet with the wrong question/QR wins over the actual reply. Module mode can yield SERVFAIL or unrelated data, and no-module mode relays the bytes unchanged. |
| default | sure | pfb_dns_proxy.py:621 | Socket creation failures including descriptor exhaustion become generic upstream silence, while resolve logs once per affected query. During a persistent local resource failure the operator loses the errno and receives repeated warnings. |
| supported | sure | pfb_dns_proxy.py:578 | On a wildcard UDP listener sockname is the wildcard. The PROXY destination is wrong and the reply source is chosen by routing. PHP normally enumerates explicit addresses, but the Python CLI accepts wildcards. |
| default | sure | pfb_dns_proxy.py:500 | Shutdown gathers only tasks created by spawn (UDP). TCP and DoT handlers created by start_server can still await Unbound when stop returns and shutdown deinitializes the filtering module. An embedded caller retaining the event loop can resume a handler into torn-down module state. |
| latent | sure | pfb_dns_proxy.py:444 | Any existing socket is assumed stale. A second frontend can unlink a live observer; stopping the first then unlinks the second frontend's path. chmod or endpoint setup failure after a successful bind also leaves the new pathname behind. |
| supported | sure | pfb_dns_proxy.py:277 | Sender and receiver accept different reports. The observer serializes every option, but the receiver rejects the entire report above either cap. One unrelated long option can hide a real EDE block and its counter increment. |
| supported | sure | pfb_upstream_observer.py:93 | A persistent send failure including permission denial is swallowed on every report. The resolver keeps working, while the operator receives neither block events nor a diagnostic that accounting is down. |
| supported | sure | pfsense_dot.py:102 | Temp-directory creation, key writes and cleanup can raise OSError outside the conversion to DotConfigError. _dot_setup catches only DotConfigError and runs before binding plain DNS. Full or unavailable temporary storage takes down plain DNS alongside TLS. |
| supported | sure | pfsense_dot.py:45 | A non-ASCII base64 field raises ValueError outside the binascii.Error handler. A very long decimal port can likewise raise ValueError at line 86 under Python's integer-string limit. These config errors escape the intended TLS-only degradation path. |
| supported | likely | pfb_dns_proxy.py:724 | Certificate contents and TLS port are sampled only on startup. A renewal or tlsport change does not change the generated rc command. The ensure-running branch (pfblockerng.inc:4131) leaves a running proxy serving old settings until a separate restart. |
| latent | sure | unbound_shim.py:449 | chdir is outside the rollback try after builtins, sys.path and _saved changed. An absent or inaccessible module directory poisons the interpreter and makes the next install fail as already installed. The existing failure test uses a directory it can enter. |
| latent | sure | unbound_shim.py:475 | uninstall restores pfb_unbound but leaves its imported pfb_dnsbl_regex_rules dependency cached. A second boot from another directory in the same interpreter can run the first directory's helper. |
| supported | sure | unbound_shim.py:211 | RRSIGs attach only to a set already seen. A signature preceding the covered records becomes its own RRset, changing section counts, first type and module-visible reply details for equivalent record orderings. |
| supported | sure | dnswire.py:36 | The short type-name table renders assigned types such as CAA as TYPE257. get_q_type and get_details_reply use this string for operator-visible logs. |
| supported | likely | dnswire.py:245 | Opaque copying preserves old packet offsets for legacy compressed RDATA outside the table. Raw relay works, but a rebuild into a new message can point those bytes at unrelated data. [RFC 3597 §4](https://www.rfc-editor.org/rfc/rfc3597#section-4) |
| supported | sure | pfb_dns_proxy.py:678 | --timeout accepts infinity and nonpositive values, making an upstream wait unbounded or immediately unsuccessful. --port outside 0–65535 can raise OverflowError outside bind's OSError conversion. |
| supported | sure | pfb_dns_proxy.py:181 | Removing opening and closing brackets independently accepts unmatched brackets and even an empty host in brackets. Configuration validation succeeds with a different endpoint or defers the error until queries arrive. |
| latent | sure | pfb_dns_proxy.py:354 | The live client port is replaced by zero. Although the shipped logger uses the address, callbacks consuming repinfo.port receive fabricated data. The shim's port test constructs the qstate itself. |
| supported | likely | pfb_dns_proxy.py:107 | Directory writability does not establish that the module can create its error log or replace a bad entry. A writable directory with a directory named py_error.log can leave logging without a handler after both module attempts. Subsequent stderr logging can recurse via the replacement logger. |
| supported | sure | pfb_dns_proxy.py:553 | The overload warning resets only when all clients leave. One long-lived DoT session suppresses warnings for later distinct overload bursts, even after hundreds of slots have been freed and reused. UDP has the same behavior while its count stays nonzero. |
| supported | sure | pfb_dns_proxy.py:751 | Readiness is logged before installing SIGTERM handlers. A supervisor or test that terminates the child as soon as it sees that line can get signal death instead of graceful teardown. |
| latent | sure | pfb_dns_proxy.py:572 | UDP increments its counter before scheduling the handler. Cancellation before the task's first step means its finally block never decrements the count. Reusing the frontend after stop can reduce its effective capacity. |
| supported | sure | test_privilege_drop.py:183 | Outside area (test isolation). The root-run fixture creates a world-writable module directory before copying files and uses it even for a root child. Other local accounts can alter the fixture's imported inputs. |
| supported | sure | conftest.py:44 | Tests boot the shipped module before replacing its log function. Its init opens absolute host log paths and may rename existing files. A temporary module directory isolates relative fixtures only. |
| supported | sure | hang_guard.py:26 | The alarm fixture replaces a process-wide timer, restores the handler but discards the original deadline/interval. Its exception is also an ordinary TimeoutError caught by some code being tested. The watchdog can disappear without failing the test. |
| supported | sure | test_unbound_clause_shape.py:75 | The socket inventory drops wildcard and non-loopback sockets before comparing against an exact set. Extra listeners at those addresses can pass a test asserting that Unbound holds only the specified loopback endpoints. |
| supported | sure | test_unbound_clause_shape.py:87 | The image build runs inside a function-scoped test guarded by a 60 s SIGALRM although the build allows 900 s. Running this file first on a cold Docker host can fail a healthy build. |
| supported | likely | dot_helpers.py:23 | The probe releases a TCP port before consumers bind it. Concurrent tests or services can take it first. The analogous integration probe also leaves UDP availability unchecked. |
| latent | sure | frontend_helpers.py:283 | Concurrent client helpers build a whole list of live transports/connections before entering their cleanup try. Failure creating a later one leaves earlier sockets open; FakeProxyUpstream.__aenter__ also lacks rollback after TCP setup. |
| supported | sure | frontend_helpers.py:333 | The readiness watchdog is active throughout the yielded context, even after startup succeeds. A scenario slower than WATCHDOG can have its healthy subprocess killed while the parent is still using it. |
| supported | sure | pfblockerng.inc:4061 | Outside area (PHP integration). The generated service always boots the module. The Python --no-module entry point tested for DNSBL-off use is absent from the generated command, so the daemon requires module files even on that path if the resolver remains moved. |

## Walk

- **Listener and process lifecycle.** Traced CLI parsing, address normalization, partial bind cleanup, privilege drop, startup, stderr ownership, serving and termination against the generated rc script, host module init/deinit and socket tests. The generated service uses concrete interfaces and --user unbound. Listener.close closes paired sockets and drop errors reach main. Error containment differs by startup stage as listed above.
- **Request lifecycle.** Followed parse → NEW → forward → MODDONE → optional RESTART_NEXT → callback → wire for local, deferred, no-module and non-query messages. Compared all result states against the shipped operate, safesearch_cname_redirect, get_details_reply and callback registrations. Raw relay retains wire fidelity when nothing changes; the identity shortcut, synthetic policy decisions and chase metadata have the exceptions listed above.
- **Transport lifecycle.** Followed each DatagramProtocol callback, spawned task, accepted stream, lazy backend stream and close path. Compared real and fake upstream wiring, transport caps, length framing, timeout and reconnection behavior. Header assembly in proxyv2.header writes network-order endpoints with the proper same-family transport nibble.
- **Wire codec.** Walked name presentation, escaped labels, length/count checks, compression traversal, recognized RDATA layouts, section parsing, owner compression and supported text RR builders. Bounds on label length, expanded name length, hop count and offset avoid unbounded traversal. Unsupported text types fail before replacing module state. Case-folded suffix compression preserves DNS-equivalent names but may substitute casing across occurrences.
- **Shim.** Followed all stored fields and accessors through the module's query/type/client helpers, logging, DNSBL lookup, SafeSearch and observer classification. Checked no-op cache operations, registration, exceptions in callbacks, indexed external state, RRSIG ordering and install rollback. Static constants were compared with the tree's stub, not native runtime introspection.
- **Observer.** Followed registration, pass-through events, mesh address extraction, serialization, datagram send, schema validation and classification callback. Confirmed producer and parser disagree at size limits and persistent send failures are invisible.
- **TLS.** Followed XML selection, base64 decode, issuer-reference traversal, temporary PEM lifetime, encrypted-key rejection and SSLContext ownership into serve. Missing/looping CA references deliberately end the supplied chain; ability of a particular client to construct that chain depends on its trust store.
- **Tests.** Walked shared bootstrap, log capture, fake backend and authoritative services, real daemon/Docker ownership, and assertion paths across all 19 files. Comparing the tested seams with the production callers exposed the gaps listed above. The companion function index identifies individual functions, nested scenarios and assertion anchors.

## Outside my area

The generated service command and privileged fixture isolation are included as concrete candidates above.

## Not checked

No checkout code, DNS query, exploit probe, test suite, appliance or Docker service was run. Native FreeBSD/Unbound callback values, the appliance's effective filesystem permissions, and behavior of independently configured certificate-reload hooks remain unverified. Unchanged PHP and appliance code were read at integration boundaries only.


## Function index


### dnswire.py

- L85 `type_str` — operations traced: _TYPE_NAMES.get.
- L115 `Message.rcode` — state/result: return self.flags & 15.
- L119 `Message.opcode` — state/result: return self.flags >> 11 & 15.
- L123 `make_opt` — operations traced: RR.
- L131 `_label_text` — operations traced: out.append, chr, ''.join.
- L143 `labels_to_text` — operations traced: ''.join, _label_text.
- L147 `name_to_labels` — operations traced: ValueError, bytearray, len, name[i].isdigit, digits.isdigit, int, current.append.
- L189 `encode_name` — operations traced: b''.join, bytes, len, name_to_labels.
- L193 `name_from_rdata` — operations traced: labels_to_text, _read_labels.
- L198 `_read_labels` — operations traced: len, WireError, labels.append.
- L242 `_expand_rdata` — operations traced: _NAME_LAYOUTS.get, bytearray, _read_labels, WireError, b''.join, bytes, len.
- L264 `parse` — operations traced: len, WireError, _HEADER.unpack_from, Message, range, _read_labels, struct.unpack_from.
- L299 `encode` — operations traced: bytearray, _HEADER.pack, len, put_name, out.extend, struct.pack, bytes.
- L313 `encode.put_name` — operations traced: name_to_labels, label.lower, enumerate, tuple, out.extend, struct.pack, len.
- L340 `_txt_rdata` — operations traced: token.encode, shlex.split, any, len, ValueError, b''.join, bytes.
- L347 `_soa_rdata` — operations traced: rest.split, len, ValueError, int, any, encode_name, struct.pack.
- L366 `rr_from_text` — operations traced: line.split, len, ValueError, ttl.isdigit, int, rclass.upper, rtype.upper.

### pfb_dns_proxy.py

- L104 `ensure_stderr_sink` — operations traced: os.access, logging.basicConfig.
- L114 `boot` — operations traced: ensure_stderr_sink, shim.install, module.init_standard, shim.module_env, RuntimeError, shim.uninstall.
- L130 `shutdown` — operations traced: module.deinit, shim.uninstall.
- L142 `lookup_user` — operations traced: pwd.getpwnam, DropError.
- L149 `drop_privileges` — operations traced: os.setgroups, os.setgid, os.setuid, DropError.
- L163 `_unmapped` — operations traced: ipaddress.ip_address, host.partition, isinstance.
- L170 `proxy_endpoints` — operations traced: _unmapped, ipaddress.ip_address, str.
- L179 `parse_hostport` — operations traced: value.rpartition, port.isdigit, int, ValueError, host.removeprefix('[').removesuffix, host.removeprefix.
- L194 `Listener.close` — operations traced: sock.close.
- L204 `bind` — operations traced: socket.create_server, opened.append, socket.socket, datagrams.bind, tcp.getsockname, sock.close, isinstance.
- L230 `bind_all` — operations traced: bound.append, bind, shim.log_warn.
- L245 `_edns_for` — operations traced: next, dnswire.make_opt, bool.
- L250 `_error` — operations traced: dnswire.encode, dnswire.Message, _edns_for.
- L256 `_answer` — operations traced: _edns_for, dnswire.encode, dnswire.Message.
- L263 `_is_u16` — operations traced: isinstance.
- L267 `_upstream_report` — operations traced: json.loads, ValueError, isinstance, len, _is_u16, ipaddress.ip_address, options.append.
- L298 `Frontend.__init__` — operations traced: set.
- L321 `Frontend._operate` — checks module is not None.
- L327 `Frontend.resolve` — operations traced: len, struct.unpack, forward, _error, dnswire.Message, dnswire.parse, shim.log_warn.
- L384 `Frontend._chase_cname` — operations traced: len, shim.log_err, dnswire.Question, dnswire.name_from_rdata, dnswire.Message, secrets.randbits, _edns_for.
- L406 `Frontend._send` — operations traced: shim.fire_reply_callback, _error, _answer.
- L420 `Frontend.relay_upstream_response` — operations traced: _upstream_report, shim.log_warn, shim.fire_query_response.
- L433 `Frontend.serve_observer` — operations traced: os.lstat, stat.S_ISSOCK, OSError, os.unlink, socket.socket, sock.bind, os.chmod.
- L460 `Frontend.spawn` — operations traced: asyncio.ensure_future, self._tasks.add, task.add_done_callback.
- L465 `Frontend._task_done` — operations traced: self._tasks.discard, task.cancelled, task.exception, shim.log_err.
- L470 `Frontend.serve_listeners` — operations traced: asyncio.get_running_loop, partial, self._servers.append, asyncio.start_server, loop.create_datagram_endpoint, _UdpServer, self._udp.append.
- L487 `Frontend.stop` — operations traced: server.close, list, writer.close, transport.close, contextlib.suppress, os.unlink, task.cancel.
- L505 `Frontend._turn_away` — operations traced: shim.log_warn, writer.close.
- L515 `Frontend._tcp_client` — operations traced: len, self._turn_away, writer.get_extra_info, writer.close, proxy_endpoints, _TcpUpstream, proxyv2.header.
- L558 `_UdpServer.__init__` — state/result: self.frontend = frontend self.transport: asyncio.DatagramTransport | None = None.
- L562 `_UdpServer.connection_made` — state/result: self.transport = transport.
- L565 `_UdpServer.datagram_received` — operations traced: shim.log_warn, frontend.spawn, self._handle.
- L575 `_UdpServer._handle` — checks self.transport is not None.
- L592 `_ObserverServer.__init__` — state/result: self.frontend = frontend.
- L595 `_ObserverServer.datagram_received` — operations traced: self.frontend.relay_upstream_response.
- L600 `_ReplyCatcher.__init__` — state/result: self.query_id = query_id self.result = result.
- L604 `_ReplyCatcher.datagram_received` — operations traced: self.result.done, self.result.set_result.
- L608 `_ReplyCatcher.error_received` — operations traced: self.result.done, self.result.set_exception.
- L613 `_forward_udp` — operations traced: asyncio.get_running_loop, loop.create_future, loop.create_datagram_endpoint, _ReplyCatcher, transport.sendto, asyncio.wait_for, transport.close.
- L635 `_TcpUpstream.__init__` — state/result: self.upstream = upstream self.header = header self.timeout = timeout self._reader: asyncio.StreamReader | None = None self._writer.
- L642 `_TcpUpstream.__call__` — operations traced: range, asyncio.wait_for, asyncio.open_connection, self._writer.write, struct.pack, len, self._writer.drain.
- L661 `_TcpUpstream.close` — operations traced: self._writer.close.
- L670 `parse_args` — operations traced: argparse.ArgumentParser, parser.add_argument, parser.parse_args, parse_hostport, parser.error, str.
- L696 `_dot_setup` — operations traced: pfsense_dot.read_settings, pfsense_dot.server_context, shim.log_err.
- L707 `serve` — operations traced: lookup_user, _dot_setup, listeners.extend, bind_all, ListenError, dot_listeners.extend, drop_privileges.
- L765 `main` — operations traced: asyncio.run, serve, parse_args, print.

### pfb_upstream_observer.py

- L47 `init_standard` — operations traced: socket.socket, _sock.setblocking, log_warn, register_inplace_cb_query_response.
- L60 `deinit` — operations traced: _sock.close.
- L66 `inform_super` — state/result: return True.
- L70 `operate` — state/result: if event == MODULE_EVENT_NEW or event == MODULE_EVENT_PASS:     qstate.ext_state[id] = MODULE_WAIT_MODULE elif event == MODULE_EVE.
- L80 `relay_upstream_response` — operations traced: str, int, bytes(opt.data).hex, bytes, _sock.sendto, json.dumps(report).encode, json.dumps.

### pfsense_dot.py

- L35 `_text` — operations traced: (element.findtext(child) or '').strip, element.findtext.
- L39 `_decode` — operations traced: ''.join, _text(entry, field).split, _text, DotConfigError, base64.b64decode.
- L50 `_ca_chain` — operations traced: _text, root.findall, set, seen.add, chain.append, _decode.
- L62 `read_settings` — operations traced: str, ET.parse(path).getroot, ET.parse, DotConfigError, root.find, ET.Element, _text.
- L90 `_refuse_passphrase` — operations traced: DotConfigError.
- L97 `server_context` — operations traced: ssl.SSLContext, tempfile.TemporaryDirectory, Path, os.open, os.fdopen, handle.write, paths.append.

### proxyv2.py

- L12 `header` — operations traced: ipaddress.ip_address, ValueError, struct.pack, len.

### unbound_shim.py

- L78 `_log` — operations traced: print.
- L83 `log_info` — operations traced: _log.
- L87 `log_warn` — operations traced: _log.
- L91 `log_err` — operations traced: _log.
- L95 `_registrar` — state/result: def register(callback: Callable[..., Any], env: Any, id: int) -> bool:     callbacks[kind] = callback     return True return regis.
- L96 `_registrar.register` — state/result: callbacks[kind] = callback return True.
- L110 `storeQueryInCache` — state/result: return True.
- L114 `invalidateQueryInCache` — state/result: pass.
- L148 `RRSets.__getitem__` — operations traced: isinstance, len, super().__getitem__, super.
- L155 `reply_info.__init__` — state/result: self.flags = flags self.ttl = ttl self.security = sec_status_unchecked self.an_numrrsets, self.ns_numrrsets, self.ar_numrrsets = c.
- L164 `reply_info.rrset_count` — operations traced: len.
- L169 `query_info.__init__` — state/result: self.qname_str = qname_str self.qtype = qtype self.qclass = qclass.
- L175 `query_info.qname` — operations traced: dnswire.encode_name.
- L179 `query_info.qname_list` — operations traced: label.decode, dnswire.name_to_labels.
- L184 `query_info.qtype_str` — operations traced: dnswire.type_str.
- L188 `query_info.qclass_str` — state/result: return 'IN' if self.qclass == RR_CLASS_IN else f'CLASS{self.qclass}'.
- L192 `_rr_data` — operations traced: struct.pack, len.
- L196 `_build_rrsets` — operations traced: RRSets, len, ttls.append, rr.name.lower, by_key.get, struct.unpack, covered.entry.data.rr_data.append.
- L233 `DnsMsg.__init__` — operations traced: _build_rrsets, reply_info.
- L248 `DnsMsg.from_message` — operations traced: ValueError, query_info, cls.
- L260 `DNSMessage.__init__` — state/result: self.rr_name = rr_name self.rr_type = rr_type self.rr_class = rr_class self.query_flags = query_flags self.default_ttl = default_t.
- L273 `DNSMessage.set_return_msg` — operations traced: dnswire.name_to_labels, dnswire.rr_from_text, sum, DnsMsg, query_info.
- L309 `ExtState.__init__` — state/result: self._states = [0] * _MODULE_COUNT.
- L312 `ExtState.__getitem__` — state/result: return self._states[module_id].
- L315 `ExtState.__setitem__` — state/result: self._states[module_id] = state.
- L327 `module_qstate.__init__` — operations traced: ExtState, MeshInfo, MeshReply, ReplyAddr.
- L346 `fire_reply_callback` — checks qstate.mesh_info.reply_list is not None.
- L358 `fire_query_response` — operations traced: callbacks.get, callback, log_err.
- L437 `install` — operations traced: RuntimeError, os.path.abspath, _Saved, getattr, sys.modules.get, setattr, globals.
- L463 `uninstall` — operations traced: saved.builtins.items, hasattr, delattr, setattr, sys.modules.pop, sys.path.remove, callbacks.clear.

### conftest.py

- L21 `module_dir` — operations traced: (tmp_path / name).symlink_to, (tmp_path / 'pfb_py_raw').mkdir, (tmp_path / 'pfb_py_raw' / 'feed.txt').write_text, (tmp_path / 'pfb_py_sources.json').write_text, json.dumps, (tmp_path / 'pfb_unbound.ini').write_text.
- L38 `booted` — operations traced: monkeypatch.chdir, monkeypatch.setattr, pfb_dns_proxy.boot, str, LogFeed, log.append, Booted.
- L54 `safesearch_csv` — operations traced: (module_dir / 'pfb_py_ss.txt').write_text.
- L60 `ss_booted` — state/result: return booted.
- L66 `bypass_list` — operations traced: ini.write_text, ini.read_text.
- L73 `gp_booted` — state/result: return booted.
- L79 `forwarding_ini` — operations traced: ini.write_text, ini.read_text(encoding='utf-8').replace, ini.read_text.
- L86 `fwd_booted` — state/result: return booted.
- L92 `certificate` — operations traced: make_certificate, tmp_path_factory.mktemp, pytest.fixture.

### dot_helpers.py

- L23 `free_port` — operations traced: socket.socket, probe.bind, probe.getsockname.
- L29 `make_certificate` — operations traced: shutil.which, pytest.fail, subprocess.run, str, cert.read_bytes, key.read_bytes.
- L49 `b64` — operations traced: base64.b64encode(data).decode, base64.b64encode.
- L53 `cert_element` — operations traced: ''.join.
- L62 `ca_element` — state/result: return f'<ca><refid>{refid}</refid><descr>CA {refid}</descr>' + (f'<caref>{caref}</caref>' if caref else '') + f'<crt>{crt}</crt><.
- L70 `config_xml` — operations traced: ''.join.
- L87 `dot_exchange` — operations traced: ssl.create_default_context, str, asyncio.wait_for, asyncio.open_connection, writer.write, struct.pack, len.
- L115 `open_dot` — operations traced: ssl.create_default_context, str, asyncio.wait_for, asyncio.open_connection.

### frontend_constants.py

- L60 `LogFeed.__init__` — operations traced: super().__init__, super, threading.Condition.
- L64 `LogFeed.append` — operations traced: super().append, super, self._cond.notify_all.
- L69 `LogFeed.wait_for` — operations traced: self._cond.wait_for, done, AssertionError, list.

### frontend_helpers.py

- L30 `build_query` — operations traced: dnswire.make_opt, dnswire.Message, dnswire.Question, dnswire.encode.
- L45 `_bind_strict` — operations traced: bound.append, pfb_dns_proxy.bind, listener.close.
- L58 `serve_plain` — operations traced: frontend.serve_listeners, _bind_strict.
- L63 `serve_dot` — operations traced: frontend.serve_listeners, _bind_strict.
- L87 `_upstream_reply` — operations traced: b''.join, struct.pack, len, text.encode, any, dnswire.RR, dnswire.rr_from_text.
- L107 `FakeUnbound.__init__` — state/result: self.zone = zone self.verdicts: dict[str, UpstreamVerdict] = {} self.queries: list[bytes] = [].
- L112 `FakeUnbound.answer` — operations traced: self.queries.append, dnswire.parse, self.verdicts.get, question.name.lower, _upstream_reply, self.zone.get, dnswire.Message.
- L124 `FakeUnbound.__call__` — operations traced: self.answer.
- L135 `FakeAuthoritative.__init__` — operations traced: socket.socket, self.sock.bind, self.sock.getsockname, socket.socketpair, threading.Thread, self._thread.start.
- L146 `FakeAuthoritative._serve` — operations traced: selectors.DefaultSelector, selector.register, selector.select, self.sock.recvfrom, self.unbound.answer, threading.Timer, self._timers.append.
- L163 `FakeAuthoritative.close` — operations traced: self._wake_write.send, self._thread.join, timer.cancel, timer.join, resource.close.
- L173 `split_proxy_header` — operations traced: struct.unpack.
- L182 `FakeProxyUpstream.__init__` — state/result: self.unbound = unbound self.silent = silent self.headers: list[bytes] = [] self.port = 0 self._tcp: asyncio.Server | None = None s.
- L190 `FakeProxyUpstream.__aenter__` — operations traced: asyncio.get_running_loop, asyncio.start_server, self._tcp.sockets[0].getsockname, loop.create_datagram_endpoint, _UdpUpstream.
- L198 `FakeProxyUpstream.__aexit__` — checks self._tcp is not None and self._udp is not None.
- L204 `FakeProxyUpstream._tcp_client` — operations traced: reader.readexactly, struct.unpack, self.headers.append, self.unbound.answer, writer.write, struct.pack, len.
- L221 `_UdpUpstream.__init__` — state/result: self.owner = owner self.transport: asyncio.DatagramTransport | None = None.
- L225 `_UdpUpstream.connection_made` — state/result: self.transport = transport.
- L228 `_UdpUpstream.datagram_received` — operations traced: split_proxy_header, self.owner.headers.append, self.transport.sendto, self.owner.unbound.answer.
- L236 `_OneReply.__init__` — state/result: self.result = result.
- L239 `_OneReply.datagram_received` — operations traced: self.result.done, self.result.set_result.
- L244 `udp_exchange` — operations traced: asyncio.get_running_loop, loop.create_future, loop.create_datagram_endpoint, _OneReply, transport.sendto, asyncio.wait_for, transport.get_extra_info.
- L260 `tcp_exchange` — operations traced: asyncio.wait_for, asyncio.open_connection, writer.write, struct.pack, len, writer.drain, struct.unpack.
- L275 `udp_concurrent` — operations traced: asyncio.get_running_loop, loop.create_future, loop.create_datagram_endpoint, partial, zip, transport.sendto, list.
- L295 `tcp_concurrent` — operations traced: asyncio.wait_for, asyncio.open_connection, zip, writer.write, struct.pack, len, list.
- L305 `tcp_concurrent.read_reply` — operations traced: struct.unpack, reader.readexactly.
- L321 `running_proxy` — checks child.stderr is not None, port is not None, child.wait(timeout=WATCHDOG) == 0.

### hang_guard.py

- L19 `hang_guard` — operations traced: float, os.environ.get, signal.signal, signal.setitimer, pytest.fixture.
- L22 `hang_guard.on_alarm` — operations traced: TimeoutError.

### test_connection_limits.py

- L36 `WatchedFrontend.__init__` — operations traced: super().__init__, super, asyncio.Queue.
- L40 `WatchedFrontend._tcp_client` — operations traced: super()._tcp_client, super, self.finished.put_nowait.
- L53 `Listener.start` — operations traced: serve_dot, serve_plain.
- L60 `Listener.connect` — operations traced: open_dot, asyncio.wait_for, asyncio.open_connection.
- L66 `_listener` — operations traced: trust.write_bytes, Listener, pfsense_dot.server_context, pfsense_dot.DotSettings.
- L74 `listener` — operations traced: _listener, pytest.fixture.
- L79 `dot_listener` — operations traced: _listener.
- L83 `_framed` — operations traced: struct.pack, len.
- L87 `_ask` — operations traced: writer.write, _framed, build_query, writer.drain, struct.unpack, asyncio.wait_for, reader.readexactly.
- L95 `_until_closed` — operations traced: asyncio.wait_for, reader.read, pytest.fail, len.
- L108 `_served` — checks (reply.id, reply.rcode) == (qid, 0).
- L116 `_slot_freed` — operations traced: asyncio.wait_for, frontend.finished.get, pytest.fail.
- L124 `_handshake_outcome` — operations traced: listener.connect, writer.close.
- L134 `_hello_answer` — operations traced: ssl.MemoryBIO, ssl.create_default_context().wrap_bio, ssl.create_default_context, hello.do_handshake, asyncio.wait_for, asyncio.open_connection, writer.write.
- L150 `_turned_away` — checks listener.tls, not listener.tls.
- L175 `_tracebacks_logged` — operations traced: r.getMessage, stderr.splitlines.
- L181 `_overload_lines` — operations traced: str.
- L188 `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working` — checks turned_away == [b'', b''], upstream_connections == 2, kept == (3, 0).
- L194 `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working.scenario` — operations traced: FakeProxyUpstream, FakeUnbound, WatchedFrontend, listener.start, _served, _turned_away, range.
- L221 `test_a_new_overload_after_the_clients_drained_is_logged_again` — checks asyncio.run(scenario()) == [1, 2].
- L227 `test_a_new_overload_after_the_clients_drained_is_logged_again.scenario` — operations traced: FakeProxyUpstream, FakeUnbound, WatchedFrontend, listener.start, _served, _turned_away, lines_after_burst.append.
- L245 `test_the_default_idle_timeout_is_30_seconds` — checks pfb_dns_proxy.TCP_IDLE_TIMEOUT == 30.0.
- L250 `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout` — checks (over_cap, silent_sent) == (b'', b''), reply == (5, 0).
- L255 `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout.scenario` — operations traced: WatchedFrontend, listener.start, listener.connect, _turned_away, _until_closed, frontend.finished.get, _ask.
- L274 `test_the_tcp_cap_does_not_limit_udp` — checks (reply.id, reply.rcode, len(reply.answers)) == (6, 0, 1).
- L275 `test_the_tcp_cap_does_not_limit_udp.scenario` — operations traced: pfb_dns_proxy.Frontend, serve_plain, udp_exchange, build_query, frontend.stop.
- L290 `_ResetBeforeTheHandlerRan.__init__` — state/result: self.closed = False.
- L293 `_ResetBeforeTheHandlerRan.get_extra_info` — state/result: return default.
- L296 `_ResetBeforeTheHandlerRan.close` — state/result: self.closed = True.
- L300 `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot` — checks [writer.closed for writer in writers] == [True, True, True], frontend._clients == set().
- L304 `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot.scenario` — operations traced: frontend._tcp_client, asyncio.StreamReader.
- L316 `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes` — checks asyncio.run(scenario()) == ('refused during the handshake', b'', 2).
- L321 `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes.scenario` — operations traced: FakeProxyUpstream, FakeUnbound, WatchedFrontend, dot_listener.start, _served, _handshake_outcome, _hello_answer.
- L338 `test_a_dot_client_still_in_its_handshake_holds_a_slot` — checks asyncio.run(scenario()) == 'refused during the handshake'.
- L339 `test_a_dot_client_still_in_its_handshake_holds_a_slot.scenario` — operations traced: WatchedFrontend, dot_listener.start, asyncio.wait_for, asyncio.open_connection, _handshake_outcome, stalled.close, frontend.stop.
- L356 `test_the_default_handshake_deadline_is_10_seconds` — checks pfb_dns_proxy.TLS_HANDSHAKE_TIMEOUT == 10.0.
- L360 `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed` — checks asyncio.run(scenario()) == (b'', (5, 0)).
- L365 `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed.scenario` — operations traced: WatchedFrontend, dot_listener.start, asyncio.wait_for, asyncio.open_connection, _until_closed, _slot_freed, _ask.
- L381 `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served` — checks sent == b'' or sent[0] == 21, dnswire.parse(reply).id == 8, _tracebacks_logged(caplog, capfd.readouterr().err) == [].
- L392 `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served.scenario` — operations traced: WatchedFrontend, pfsense_dot.server_context, pfsense_dot.DotSettings, serve_dot, asyncio.wait_for, asyncio.open_connection, writer.write.
- L415 `_a_real_traceback` — operations traced: RuntimeError, traceback.format_exc.
- L423 `test_the_traceback_predicate_flags_a_log_that_has_one` — checks TRACEBACK_HEADER in text, _tracebacks_logged(caplog, capfd.readouterr().err) != [].
- L441 `test_the_traceback_predicate_passes_a_log_without_one` — checks _tracebacks_logged(caplog, capfd.readouterr().err) == [].

### test_dnswire.py

- L15 `_hdr` — operations traced: struct.pack.
- L19 `_rr` — operations traced: struct.pack, len.
- L23 `_response` — operations traced: Message, Question, dnswire.rr_from_text, dnswire.encode.
- L44 `test_encode_query_matches_hand_built_bytes` — checks dnswire.encode(message) == _hdr(1, flags=256) + WWW + b'\x00\x01\x00\x01'.
- L49 `test_parse_hand_built_query` — checks (message.id, message.flags, message.rcode, message.opcode) == (43981, 256, 0, 0), message.questions == [Question('www.example.com.', dnswire.TYPE_AAAA, IN)], message.answers == message.authority == message.additional == [].
- L56 `test_response_round_trips_and_compresses_owner_names` — checks wire.count(b'\xc0\x0c') == 4, b'\xc0\x10' in wire, [rr.rtype for rr in message.answers] == [dnswire.TYPE_A, dnswire.TYPE_AAAA, dnswire.TYPE_CNAME, dnswire.TYPE_TXT].
- L75 `test_parse_expands_compression_pointers_inside_rdata` — checks [rr.rdata for rr in message.answers] == [b'\x03www\x07example\x00', struct.pack('!H', 10) + b'\x04mail\x07example\x00', b'\x02ns\x07example\x00\x05adm.
- L89 `test_parse_keeps_rdata_of_types_that_may_not_be_compressed` — checks message.answers[0].rdata == srv.
- L95 `test_parse_ignores_bytes_after_the_last_record` — checks len(message.questions) == 1.
- L100 `test_names_round_trip_escaped_labels` — checks dnswire.encode_name('a\\.b.example.') == wire, message.questions[0].name == 'a\\.b.example.', nonprintable.questions[0].name == '\\001.'.
- L109 `test_opt_record_marks_edns_and_carries_the_do_bit` — checks (opt.name, opt.rtype, opt.rclass, opt.ttl, opt.rdata) == ('.', dnswire.TYPE_OPT, 1232, 32768, b''), dnswire.parse(wire).additional == [opt].
- L133 `test_rr_from_text_builds_the_wire_rdata` — checks (rr.name, rr.rtype, rr.rclass, rr.rdata) == (text.split()[0], rtype, IN, rdata), rr.ttl == int(text.split()[1]).
- L153 `test_rr_from_text_rejects_what_it_cannot_encode` — error expectation pytest.raises(ValueError).
- L162 `test_every_truncation_of_a_valid_response_is_rejected` — error expectation pytest.raises(WireError).
- L167 `test_pointer_to_itself_is_rejected` — error expectation pytest.raises(WireError, match='backwards').
- L172 `test_forward_pointer_is_rejected` — error expectation pytest.raises(WireError, match='backwards').
- L177 `test_two_pointers_aimed_at_each_other_are_rejected` — error expectation pytest.raises(WireError).
- L184 `test_truncated_pointer_is_rejected` — error expectation pytest.raises(WireError).
- L190 `test_label_longer_than_63_or_reserved_type_is_rejected` — error expectation pytest.raises(WireError, match='reserved').
- L197 `test_encoding_a_label_longer_than_63_is_rejected` — error expectation pytest.raises(ValueError, match='label').
- L202 `test_name_of_255_octets_is_accepted_and_256_is_not` — checks dnswire.parse(_hdr(1) + longest + b'\x00\x01\x00\x01').questions[0].name == 'a.' * 127.
- L211 `test_empty_label_in_the_middle_of_a_name_is_rejected` — error expectation pytest.raises(ValueError).
- L216 `test_question_count_zero_parses_to_no_questions` — checks message.questions == [].
- L221 `test_header_counts_larger_than_the_packet_are_rejected_before_parsing` — error expectation pytest.raises(WireError, match='count').
- L226 `test_header_shorter_than_twelve_bytes_is_rejected` — error expectation pytest.raises(WireError, match='header').
- L231 `test_rdlength_beyond_the_packet_is_rejected` — error expectation pytest.raises(WireError, match='rdata').
- L237 `test_name_inside_rdata_that_runs_past_rdlength_is_rejected` — error expectation pytest.raises(WireError, match='rdata').

### test_dot.py

- L47 `_write_config` — operations traced: cert_element, b64, path.write_text, config_xml.
- L59 `test_enabled_resolver_gives_its_port_certificate_and_key` — checks (settings.port, settings.chain_pem, settings.key_pem) == (8853, CRT, KEY).
- L68 `test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port` — checks pfsense_dot.read_settings(_write_config(tmp_path, tlsport=tlsport)).port == expected.
- L74 `test_the_ca_chain_follows_the_certificate_as_unbound_is_given_it` — checks settings.chain_pem == b'\n'.join([CRT, CA1, CA2]).
- L84 `test_a_ca_chain_that_loops_or_breaks_ends_instead_of_hanging` — checks pfsense_dot.read_settings(_write_config(tmp_path, entries=looping)).chain_pem == b'\n'.join([CRT, CA1]), pfsense_dot.read_settings(_write_config(tmp_path, entries=broken)).chain_pem == CRT.
- L116 `test_a_resolver_that_cannot_serve_dot_is_a_clear_error` — checks str(path) in str(error.value).
- L126 `test_the_resolvers_own_dot_switch_does_not_decide_whether_dot_is_served` — checks '<enablessl' not in without_switch.read_text(encoding='utf-8'), '<enablessl' in with_switch.read_text(encoding='utf-8'), settings == pfsense_dot.read_settings(with_switch).
- L140 `test_a_missing_or_malformed_config_is_a_clear_error` — error expectation pytest.raises(pfsense_dot.DotConfigError, match=re.escape(str(tmp_path / 'absent.xml'))).
- L152 `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it` — checks seen == [(448, 384, 384)], [p.exists() for p in paths] == [False, False] and (not paths[0].parent.exists()), context.minimum_version == ssl.TLSVersion.TLSv1_2.
- L159 `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it.spy` — operations traced: Path, paths.extend, seen.append, tuple, stat.S_IMODE, os.stat, real.
- L173 `test_a_certificate_that_does_not_load_is_a_clear_error` — error expectation pytest.raises(pfsense_dot.DotConfigError, match='cannot load').
- L183 `test_the_temporary_key_files_are_gone_after_a_failed_load` — checks b'ENCRYPTED' in settings.key_pem, [[name.startswith('pfb-dot-') for name in names] for names in during_load] == [[True]], list(scratch.iterdir()) == [].
- L199 `test_the_temporary_key_files_are_gone_after_a_failed_load.refuse` — operations traced: OSError.
- L202 `test_the_temporary_key_files_are_gone_after_a_failed_load.spy` — operations traced: during_load.append, sorted, scratch.iterdir, real.
- L216 `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address` — checks dot == ('127.0.0.1', port) and plain[1] != port, [(rr.name, rr.rtype, rr.rdata) for rr in dnswire.parse(blocked).answers] == [(BLOCKED, 1, VIP4)], headers_after_block == [].
- L230 `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address.boot_without_log_files` — operations traced: real_boot, monkeypatch.setattr.
- L237 `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address.scenario` — operations traced: FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.parse_args, str, asyncio.Event, asyncio.get_running_loop().create_future, asyncio.get_running_loop.
- L268 `test_tls_1_2_and_1_3_clients_are_both_served` — checks (dnswire.parse(reply).rcode, version) == (0, negotiated).
- L275 `test_tls_1_2_and_1_3_clients_are_both_served.scenario` — operations traced: pfb_dns_proxy.Frontend, serve_dot, pfsense_dot.server_context, pfsense_dot.DotSettings, dot_exchange, build_query, frontend.stop.
- L293 `test_cli_dot_options_default_to_off_and_pfsenses_config_path` — checks (args.dot, args.pfsense_config) == (False, '/cf/conf/config.xml'), (args.dot, args.pfsense_config) == (True, '/tmp/c.xml').
- L300 `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving` — checks b'ENCRYPTED' in key, child.stderr is not None, (status, answered) == (0, 1).

### test_frontend_e2e.py

- L49 `_resolve` — operations traced: pfb_dns_proxy.Frontend, asyncio.run, frontend.resolve.
- L54 `_answers` — state/result: return [(rr.name, rr.rtype, rr.rdata) for rr in reply.answers].
- L58 `_log_rows` — operations traced: next, csv.reader, log.endswith.
- L65 `test_blocked_name_gets_the_block_answer_and_never_reaches_unbound` — checks (reply.id, reply.rcode, reply.flags & (dnswire.QR | dnswire.RD | dnswire.RA)) == (48879, 0, dnswire.QR | dnswire.RD | dnswire.RA), reply.questions == dnswire.parse(query).questions, _answers(reply) == [(BLOCKED, dnswire.TYPE_A, VIP4)].
- L79 `test_blocked_aaaa_gets_the_ipv6_block_address` — checks [(rr.rtype, rr.rdata) for rr in reply.answers] == [(dnswire.TYPE_AAAA, ipaddress.IPv6Address(DNSBL_IPV6).packed)].
- L86 `test_blocked_type_without_an_address_gets_nodata_with_soa` — checks (reply.rcode, reply.answers) == (0, []), [(rr.name, rr.rtype) for rr in reply.authority] == [(BLOCKED, dnswire.TYPE_SOA)], reply.authority[0].rdata.startswith(b'\x03pfb\x07invalid\x00').
- L95 `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` — checks reply.flags & dnswire.RD == 0, reply.questions[0].name == 'BlOcKeD.ExAmPlE.', reply.answers[0].name == 'BlOcKeD.ExAmPlE.'.
- L104 `test_block_is_logged_with_the_feed_and_the_client_address` — checks (row[0], row[2], row[3], row[-1]) == ('DNSBL-python', 'blocked.example', CLIENT, 'A'), 'TestFeed' in row and 'TestGroup' in row.
- L111 `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback` — checks (reply.rcode, reply.answers, [rr.rtype for rr in reply.authority]) == (0, [], [dnswire.TYPE_SOA]), unbound.queries == [], [(rep is not None, rcode, addr) for rep, rcode, addr in calls] == [(True, 0, CLIENT)].
- L115 `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback.spy` — operations traced: calls.append, real.
- L127 `test_python_control_txt_answer_round_trips_through_the_codec` — checks (name, rtype, rdata) == ('python_control_fail.', dnswire.TYPE_TXT, bytes([len(text)]) + text.encode()).
- L139 `test_allowed_name_is_forwarded_and_the_reply_relayed_byte_for_byte` — checks unbound.queries == [query], reply == FakeUnbound(ZONE).answer(query), _answers(dnswire.parse(reply)) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))].
- L149 `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ` — checks _resolve(booted, build_query(ALLOWED, qid=3084, edns=True), forward) == upstream_reply.
- L163 `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ.forward` — state/result: return upstream_reply.
- L169 `test_forwarded_reply_is_logged_against_the_client_not_the_proxy` — checks 'allowed.example' in row and CLIENT in row and ('192.0.2.77' in row), '127.0.0.1' not in row.
- L176 `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` — checks unbound.queries == [query], reply != FakeUnbound(ZONE).answer(query), _answers(dnswire.parse(reply or b'')) == [('alias.example.', dnswire.TYPE_A, VIP4)].
- L187 `test_cname_chain_to_an_allowed_name_is_relayed_unchanged` — checks _resolve(booted, query, FakeUnbound(ZONE)) == FakeUnbound(ZONE).answer(query).
- L192 `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound` — checks _resolve(booted, notify, forward) == b'canned', seen == [notify], booted.log == [].
- L195 `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound.forward` — operations traced: seen.append.
- L208 `test_header_only_query_without_a_question_gets_formerr` — checks (reply.id, reply.rcode, reply.flags & dnswire.QR) == (16962, 1, dnswire.QR).
- L214 `test_query_with_a_broken_question_gets_formerr` — checks dnswire.parse(_resolve(booted, wire, FakeUnbound(ZONE)) or b'').rcode == 1.
- L219 `test_packets_that_are_not_queries_are_dropped` — checks _resolve(booted, response, unbound) is None, _resolve(booted, b'\x124\x01', unbound) is None, unbound.queries == [].
- L227 `test_unbound_not_answering_gives_servfail` — checks (reply.id, reply.rcode, reply.questions) == (2827, 2, dnswire.parse(query).questions).
- L228 `test_unbound_not_answering_gives_servfail.silent` — state/result: return None.
- L236 `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused` — checks _resolve(booted, build_query(ALLOWED), forward) == refused, 'Refused' in row and CLIENT in row.
- L240 `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused.forward` — state/result: return refused.
- L248 `test_unparseable_unbound_reply_gives_servfail` — checks dnswire.parse(_resolve(booted, build_query(ALLOWED), garbage) or b'').rcode == 2.
- L249 `test_unparseable_unbound_reply_gives_servfail.garbage` — state/result: return b'\x00\x01'.
- L255 `test_module_exception_gives_servfail` — checks dnswire.parse(_resolve(booted, build_query(ALLOWED), unbound) or b'').rcode == 2, unbound.queries == [].
- L256 `test_module_exception_gives_servfail.explode` — operations traced: RuntimeError.
- L265 `test_module_error_state_gives_servfail` — checks dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2.
- L266 `test_module_error_state_gives_servfail.fail` — state/result: qstate.ext_state[id] = shim.MODULE_ERROR return True.
- L274 `test_restart_next_without_a_planted_cname_referral_gives_servfail` — checks dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2.
- L277 `test_restart_next_without_a_planted_cname_referral_gives_servfail.restart` — state/result: qstate.ext_state[id] = shim.MODULE_RESTART_NEXT return True.
- L285 `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records` — checks (reply.rcode, reply.answers, reply.authority) == (3, [], []).
- L290 `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records.nxdomain_block` — operations traced: real.
- L302 `test_finished_without_any_message_is_servfail` — checks dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2.
- L303 `test_finished_without_any_message_is_servfail.finish_empty` — state/result: qstate.ext_state[id] = shim.MODULE_FINISHED return True.
- L311 `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback` — checks kinds == ['reply_servfail'].
- L316 `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder` — state/result: def record(*_args: Any, **_kwargs: Any) -> bool:     kinds.append(kind)     return True return record.
- L317 `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder.record` — operations traced: kinds.append.
- L326 `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.silent` — state/result: return None.
- L346 `test_proxy_endpoints_share_one_family_and_drop_scope_ids` — checks pfb_dns_proxy.proxy_endpoints(client, local) == expected.
- L352 `test_shutdown_gives_back_the_stderr_init_standard_replaced` — checks sys.stderr is not before, sys.stderr is before.
- L367 `test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing` — checks getattr(handler, 'stream', None) is sys.__stderr__, logging.root.handlers == [].
- L384 `test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage` — checks pfb_dns_proxy.parse_hostport('127.0.0.1:5353') == ('127.0.0.1', 5353), pfb_dns_proxy.parse_hostport('[::1]:5353') == ('::1', 5353).
- L392 `test_cli_defaults_match_the_documented_contract` — checks (args.listen, args.port, args.upstream, args.module_dir) == (None, 53, '127.0.0.1:5353', '/var/unbound'), (args.listen, args.port) == (['127.0.0.1', '::1'], 5300).
- L402 `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header` — checks _answers(dnswire.parse(blocked)) == [(BLOCKED, dnswire.TYPE_A, VIP4)], (out.udp_allowed, out.tcp_allowed) == (expected, expected), out.headers == [proxyv2.header(out.udp_client, out.server, tcp=False), proxyv2.header(out.tcp_client, out.server, tcp=True)].
- L405 `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header.scenario` — checks upstream.headers == [].
- L433 `test_tcp_client_connection_reuses_one_upstream_connection_and_header` — checks [dnswire.parse(reply).id for reply in replies] == [1, 2], len(headers) == 1.
- L434 `test_tcp_client_connection_reuses_one_upstream_connection_and_header.scenario` — operations traced: FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.Frontend, serve_plain, asyncio.open_connection, build_query, writer.write.
- L456 `test_udp_query_unanswered_by_unbound_gets_servfail` — checks (reply.id, reply.rcode) == (9, 2).
- L457 `test_udp_query_unanswered_by_unbound_gets_servfail.scenario` — operations traced: FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.Frontend, serve_plain, udp_exchange, build_query, frontend.stop.
- L470 `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down` — checks _answers(dnswire.parse(reply)) == [(BLOCKED, dnswire.TYPE_A, VIP4)], booted_modules[0] is not before, sys.modules.get('pfb_unbound') is before.
- L479 `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down.boot_without_log_files` — operations traced: real_boot, booted_modules.append, monkeypatch.setattr.
- L490 `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down.scenario` — operations traced: asyncio.Event, asyncio.get_running_loop().create_future, asyncio.get_running_loop, asyncio.create_task, pfb_dns_proxy.serve, asyncio.wait_for, udp_exchange.

### test_hostile.py

- L41 `_hdr` — operations traced: struct.pack.
- L45 `_null_rr` — operations traced: struct.pack.
- L49 `_chain_of_questions` — operations traced: bytearray, _hdr, range, len, struct.pack, bytes.
- L60 `_wide_name_questions` — operations traced: _hdr.
- L65 `_pointer_chain_rrs` — operations traced: bytearray, _hdr, range, len, _null_rr, struct.pack, bytes.
- L76 `_resolve_timed` — operations traced: asyncio.run, scenario.
- L77 `_resolve_timed.scenario` — operations traced: pfb_dns_proxy.Frontend, time.perf_counter, frontend.resolve, FakeUnbound.
- L89 `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds` — checks time.perf_counter() - started < SLOW.
- L96 `test_a_chain_of_100_compression_pointers_is_still_a_name` — checks [rr.name for rr in message.answers] == ['a.'] * 100.
- L106 `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed` — checks reply is not None and len(reply) == 12, (parsed.id, parsed.rcode, parsed.flags & (dnswire.QR | dnswire.RD)) == (43981, 1, dnswire.QR | dnswire.RD), elapsed < SLOW.
- L117 `test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr` — checks reply is not None, (len(reply) == 12 and dnswire.parse(reply).rcode == 1) is formerr, formerr or dnswire.parse(reply).answers.
- L130 `test_a_truncated_packet_with_qr_set_is_dropped_not_answered_with_formerr` — checks _resolve_timed(booted, truncated_response)[0] is None.
- L139 `_Collector.__init__` — state/result: self.replies: list[bytes] = [].
- L142 `_Collector.datagram_received` — operations traced: self.replies.append.
- L146 `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line` — checks (forwarded, answered) == (4, 4), [dnswire.parse(reply).rcode for reply in replies] == [2, 2, 2, 2], len([w for w in warnings if 'in flight' in str(w)]) == 1.
- L152 `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line.scenario` — operations traced: FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.Frontend, serve_plain, _Collector, asyncio.get_running_loop().create_datagram_endpoint, asyncio.get_running_loop.
- L179 `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail` — checks dnswire.parse(asyncio.run(scenario())).rcode == 2, errors == [] and len(warnings) == 1.
- L188 `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.out_of_descriptors` — operations traced: kwargs.get, OSError, real.
- L193 `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.scenario` — operations traced: pfb_dns_proxy.Frontend, serve_plain, monkeypatch.setattr, udp_exchange, build_query, frontend.stop.
- L209 `test_a_tcp_client_that_stops_reading_loses_its_connection` — operations traced: monkeypatch.setattr, asyncio.run, scenario.
- L213 `test_a_tcp_client_that_stops_reading_loses_its_connection.drain_that_never_finishes_on_the_server_side` — operations traced: self.get_extra_info, asyncio.sleep, real_drain.
- L220 `test_a_tcp_client_that_stops_reading_loses_its_connection.scenario` — operations traced: pfb_dns_proxy.Frontend, serve_plain, monkeypatch.setattr, asyncio.open_connection, build_query, writer.write, struct.pack.
- L243 `test_a_hung_test_is_failed_by_the_alarm_instead_of_stalling_the_run` — checks run.returncode == 1 and 'test exceeded 1 s' in run.stdout.
- L265 `_AnswersOnceThenCloses._tcp_client` — operations traced: reader.readexactly, self.headers.append, struct.unpack, self.unbound.answer, writer.write, struct.pack, len.
- L279 `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once` — checks [(dnswire.parse(r).id, dnswire.parse(r).rcode, len(dnswire.parse(r).answers)) for r in replies] == [(1, 0, 1), (2, 0, 1)], connections == 2.
- L280 `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once.scenario` — operations traced: _AnswersOnceThenCloses, FakeUnbound, pfb_dns_proxy.Frontend, serve_plain, asyncio.open_connection, build_query, writer.write.
- L306 `test_the_question_class_reaches_the_module` — checks seen[0] == 3.
- L310 `test_the_question_class_reaches_the_module.spy` — operations traced: seen.append, real.
- L320 `test_a_name_first_written_beyond_the_14_bit_pointer_range_is_never_a_pointer_target` — checks len(wire) > 16384 + 40, [rr.name for rr in dnswire.parse(wire).answers] == ['a.example.', 'x.late.example.', 'y.late.example.'].
- L336 `_ScriptedUnbound.__init__` — state/result: self.script = script self.transport: asyncio.DatagramTransport | None = None.
- L340 `_ScriptedUnbound.connection_made` — state/result: self.transport = transport.
- L343 `_ScriptedUnbound.datagram_received` — checks self.transport is not None.
- L349 `_reply_for` — operations traced: dnswire.encode, dnswire.Message, dnswire.rr_from_text.
- L356 `_asked_over_udp` — operations traced: dnswire.parse, asyncio.run, scenario.
- L359 `_asked_over_udp.scenario` — operations traced: asyncio.get_running_loop().create_datagram_endpoint, asyncio.get_running_loop, _ScriptedUnbound, pfb_dns_proxy.Frontend, upstream.get_extra_info, serve_plain, udp_exchange.
- L374 `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives` — checks (reply.id, reply.rcode) == (4660, 0), [rr.rdata for rr in reply.answers] == [bytes([192, 0, 2, 77])].
- L377 `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives.script` — operations traced: _reply_for.
- L387 `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout` — checks (reply.id, reply.rcode, reply.answers) == (4660, 2, []).
- L390 `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout.script` — operations traced: _reply_for.

### test_integration_unbound.py

- L71 `_conf` — state/result: server_extra = '    directory: "/conf"\n    module-config: "python iterator"\n' if observer else '' python_clause = 'python:\n    .
- L104 `LogTail.__init__` — operations traced: threading.Condition, subprocess.Popen, threading.Thread, self._thread.start.
- L116 `LogTail._pump` — checks self._proc.stdout is not None.
- L123 `LogTail.mark` — operations traced: len.
- L127 `LogTail.wait_for` — operations traced: self._cond.wait_for, any, AssertionError.
- L134 `LogTail.close` — operations traced: self._proc.kill, self._proc.wait, self._thread.join.
- L140 `_docker` — operations traced: subprocess.run, pytest.fail.
- L149 `_free_port` — operations traced: socket.socket, probe.bind, probe.getsockname.
- L156 `RunningUnbound.__init__` — state/result: self.port = port self.tail = tail self.authoritative = authoritative self.zone = authoritative.unbound.zone self.verdicts = author.
- L168 `RunningUnbound.socket_path` — state/result: return self.conf_dir / pfb_dns_proxy.OBSERVER_SOCKET.
- L173 `_run_unbound` — operations traced: _docker, pytest.fail, probe.stderr.strip, FakeAuthoritative, FakeUnbound, _free_port, tmp_path_factory.mktemp.
- L207 `unbound` — operations traced: _run_unbound, pytest.fixture.
- L213 `observed_unbound` — operations traced: _run_unbound, pytest.fixture.
- L222 `slow_authoritative` — state/result: unbound.authoritative.delay = AUTHORITATIVE_DELAY try:     yield finally:     unbound.authoritative.delay = 0.0.
- L230 `_through_frontend` — operations traced: asyncio.run, main.
- L233 `_through_frontend.main` — operations traced: pfb_dns_proxy.Frontend, serve_plain, frontend.serve_observer, str, scenario, frontend.stop.
- L246 `_answers` — operations traced: dnswire.parse.
- L250 `_dnsbl_rows` — operations traced: next, csv.reader, name.endswith.
- L254 `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it` — checks _answers(blocked) == [(BLOCKED, dnswire.TYPE_A, VIP4)], _answers(allowed) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))], [line for line in logged if 'blocked.example' in line] == [].
- L259 `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it.scenario` — operations traced: udp_exchange, build_query.
- L272 `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client` — checks (parsed.rcode, parsed.flags & dnswire.RA) == (0, dnswire.RA), _answers(reply) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))], any((f'{ALLOWED_CLIENT} {ALLOWED} A IN' in line for line in logged)).
- L277 `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client.scenario` — operations traced: udp_exchange, build_query, tcp_exchange.
- L291 `test_client_in_a_refused_subnet_gets_refused_through_the_proxy` — checks [dnswire.parse(reply).rcode for reply in (udp, tcp)] == [5, 5], [dnswire.parse(reply).answers for reply in (udp, tcp)] == [[], []].
- L292 `test_client_in_a_refused_subnet_gets_refused_through_the_proxy.scenario` — operations traced: udp_exchange, build_query, tcp_exchange.
- L302 `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` — checks _answers(reply) == [('alias.example.', dnswire.TYPE_A, VIP4)], (row[0], row[2], row[3]) == ('DNSBL-python', 'alias.example', ALLOWED_CLIENT).
- L305 `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer.scenario` — operations traced: udp_exchange, build_query.
- L315 `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address` — checks _answers(reply) == [('duck.example.', dnswire.TYPE_CNAME, dnswire.encode_name('safe.duck.example.')), ('safe.duck.example.', dnswire.TYPE_A, bytes([19, any((f'{ALLOWED_CLIENT} duck.example. A IN' in line for line in logged)).
- L320 `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address.scenario` — operations traced: udp_exchange, build_query.
- L340 `test_safesearch_target_without_an_address_gets_the_modules_baked_address` — checks _answers(reply) == [(name, dnswire.TYPE_A, bytes((int(octet) for octet in baked.split('.'))))].
- L345 `test_safesearch_target_without_an_address_gets_the_modules_baked_address.scenario` — operations traced: tcp_exchange, build_query.
- L353 `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client` — checks _answers(blocked) == [(BLOCKED, dnswire.TYPE_A, VIP4)], _answers(allowed) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))], [line for line in logged if 'blocked.example' in line] == [].
- L364 `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client.main` — operations traced: pfb_dns_proxy.Frontend, serve_dot, pfsense_dot.server_context, dot_exchange, build_query, frontend.stop.
- L389 `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client` — checks _answers(reply) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))], any((f'{ALLOWED_CLIENT} {BLOCKED} A IN' in line for line in logged)), not any((f'127.0.0.1 {BLOCKED}' in line for line in logged)).
- L394 `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client.main` — operations traced: pfb_dns_proxy.Frontend, serve_plain, udp_exchange, build_query, tcp_exchange, frontend.stop.
- L412 `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client` — checks _answers(asyncio.run(main())) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))], not any((f'127.0.0.1 {BLOCKED}' in line for line in logged)).
- L423 `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client.main` — operations traced: pfb_dns_proxy.Frontend, serve_dot, pfsense_dot.server_context, dot_exchange, build_query, frontend.stop.
- L436 `test_the_real_process_starts_with_no_pfb_unbound_py_and_forwards_to_a_real_unbound` — checks _answers(reply) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))].
- L453 `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` — checks _answers(by_client[FILTERED_CLIENT]) == [(name, dnswire.TYPE_A, VIP4)], _answers(by_client[BYPASSED_CLIENT]) == [(name, dnswire.TYPE_CNAME, dnswire.encode_name(BLOCKED)), (BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))], [(row[2], row[3]) for row in _dnsbl_rows(gp_booted)] == [(n.rstrip('.'), FILTERED_CLIENT) for n in names].
- L466 `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer.scenario` — operations traced: exchange, build_query.
- L551 `_fresh` — operations traced: uuid.uuid4.
- L556 `_upstream_blocks` — operations traced: _dnsbl_rows, name.rstrip.
- L562 `_logged_through` — operations traced: asyncio.to_thread, bool, _upstream_blocks.
- L570 `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound` — checks rows == [], set(rows) == {('Upstream_Block', label, feed, ALLOWED_CLIENT, 'A')}, signature.retried or len(rows) == 1.
- L577 `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound.scenario` — operations traced: udp_exchange, build_query, _logged_through.
- L593 `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp` — checks _upstream_blocks(fwd_booted, udp_name) == [(*block, ALLOWED_CLIENT, 'A')], _upstream_blocks(fwd_booted, tcp_name) == [(*block, ALLOWED_CLIENT_TCP, 'A')].
- L601 `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp.scenario` — operations traced: udp_exchange, build_query, tcp_exchange, _logged_through.
- L613 `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers` — checks (fetched, asked_upstream()) == (1, 1), _upstream_blocks(fwd_booted, name) == [('Upstream_Block', 'EDE15 (Blocked)', 'Blocked', ALLOWED_CLIENT, 'A')].
- L622 `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers.asked_upstream` — operations traced: [dnswire.parse(wire).questions[0].name.lower() for wire in upstream.queries].count, dnswire.parse(wire).questions[0].name.lower, dnswire.parse.
- L625 `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers.scenario` — operations traced: udp_exchange, build_query, asked_upstream, _logged_through.
- L638 `_ede_codes` — operations traced: len, struct.unpack, codes.append.
- L655 `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists` — checks (reply.rcode, bool(reply.flags & dnswire.RA), bool(reply.flags & dnswire.AA), _ede_codes(reply)) == (NXDOMAIN, True, False, []).
- L664 `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists.scenario` — operations traced: udp_exchange, build_query.

### test_listen_errors.py

- L38 `busy_port` — operations traced: socket.create_server, occupant.getsockname.
- L45 `no_boot` — operations traced: monkeypatch.setattr, pytest.fail.
- L51 `quiet_boot` — operations traced: monkeypatch.chdir, monkeypatch.setattr.
- L55 `quiet_boot.boot_without_log_files` — operations traced: real_boot, monkeypatch.setattr.
- L65 `_serve` — operations traced: pfb_dns_proxy.parse_args, asyncio.run, scenario.
- L69 `_serve.scenario` — operations traced: asyncio.Event, asyncio.get_running_loop().create_future, asyncio.get_running_loop, asyncio.create_task, pfb_dns_proxy.serve, asyncio.wait, task.done.
- L89 `_skip_lines` — operations traced: stderr.splitlines.
- L93 `_dot_config` — operations traced: config.write_text, config_xml, cert_element, b64.
- L107 `test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served` — checks bound == [('127.0.0.1', busy_port)], answers == [DNSBL_VIP4], _skip_lines(err) == [SKIPPED.format(host=host, port=busy_port, reason=reason)].
- L126 `test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list` — checks bound == [('127.0.0.1', busy_port)], _skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.2', port=busy_port, reason=IN_USE)].
- L137 `test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served` — checks [address for address in bound if address[1] == tls_port] == [('127.0.0.1', tls_port)], len(bound) == 3, _skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.2', port=tls_port, reason=IN_USE)].
- L156 `test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners` — checks [port for _, port in bound if port == tls_port] == [], len(bound) == 1 and answers == [DNSBL_VIP4], _skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.1', port=tls_port, reason=IN_USE)].
- L180 `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving` — checks len(bound) == 1 and answers == [DNSBL_VIP4], line.startswith(DOT_OFF + str(config)) and reason in line, 'Traceback' not in err.
- L201 `test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting` — checks pfb_dns_proxy.main(argv) == 1, capfd.readouterr().err.splitlines() == [SKIPPED.format(host='127.0.0.2', port=busy_port, reason=IN_USE), SKIPPED.format(host='203.0.113.9', port=busy_.
- L215 `test_the_real_process_exits_1_with_one_line_per_address_when_none_can_be_bound` — checks (run.returncode, run.stdout, run.stderr.splitlines()) == (1, '', expected).

### test_no_module.py

- L53 `_resolve` — operations traced: pfb_dns_proxy.Frontend, asyncio.run, frontend.resolve.
- L58 `_framed` — operations traced: struct.pack, len.
- L63 `_Collector.__init__` — state/result: self.replies: list[bytes] = [].
- L66 `_Collector.datagram_received` — operations traced: self.replies.append.
- L74 `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module` — checks asked.queries == [], _resolve(None, wire, forward) == b'not even a DNS message', seen == [wire].
- L84 `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module.forward` — operations traced: seen.append.
- L93 `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it` — checks (reply.id, reply.rcode, reply.questions) == (2827, 2, dnswire.parse(query).questions), capfd.readouterr().err == 'pfb_dns_proxy warning: no reply from Unbound for allowed.example. A\n'.
- L96 `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it.silent` — state/result: return None.
- L105 `test_a_query_without_a_question_gets_formerr_and_never_reaches_unbound` — checks (reply.id, reply.rcode, reply.flags & dnswire.QR) == (16962, 1, dnswire.QR), asked.queries == [].
- L113 `test_a_response_packet_is_dropped_and_never_reaches_unbound` — checks _resolve(None, response, asked) is None, asked.queries == [].
- L123 `test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header` — checks (out.udp, out.tcp) == (expected, expected), [(rr.rtype, rr.rdata) for rr in dnswire.parse(out.udp).answers] == [(dnswire.TYPE_A, BLOCKED_ADDRESS)], out.headers == [proxyv2.header(out.udp_client, out.server, tcp=False), proxyv2.header(out.tcp_client, out.server, tcp=True)].
- L126 `test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header.scenario` — operations traced: FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.Frontend, serve_plain, SimpleNamespace, udp_exchange, tcp_exchange.
- L150 `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header` — checks reply == FakeUnbound(ZONE).answer(query), headers == [proxyv2.header(client, server, tcp=True)], client[0] == '127.0.0.7'.
- L159 `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header.scenario` — operations traced: FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.Frontend, serve_dot, dot_exchange, list, frontend.stop.
- L175 `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module` — checks asyncio.run(scenario()) == (b'', 1).
- L176 `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module.scenario` — operations traced: FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.Frontend, serve_plain, asyncio.open_connection, writer.write, _framed.
- L200 `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module` — checks asyncio.run(scenario()) == (1, []).
- L201 `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module.scenario` — operations traced: asyncio.Event, monkeypatch.setattr, dropped.set, FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.Frontend, serve_plain.
- L226 `test_no_module_is_off_unless_asked_for` — checks pfb_dns_proxy.parse_args([]).no_module is False, pfb_dns_proxy.parse_args(['--no-module']).no_module is True.
- L232 `boots` — operations traced: monkeypatch.chdir, monkeypatch.setattr.
- L237 `boots.boot_without_log_files` — operations traced: booted_from.append, real_boot, monkeypatch.setattr.
- L249 `_serve_and_ask` — operations traced: asyncio.run, scenario.
- L253 `_serve_and_ask.scenario` — operations traced: FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.parse_args, asyncio.Event, asyncio.get_running_loop().create_future, asyncio.get_running_loop, asyncio.create_task.
- L283 `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module` — checks boots == ([str(module_dir)] if booted_from_module_dir else []), (observed, asked, [rr.rdata for rr in dnswire.parse(reply).answers]) == (observer, forwarded, [answer]).
- L298 `test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir` — checks [rr.rdata for rr in dnswire.parse(reply).answers] == [BLOCKED_ADDRESS], (observer, forwarded) == (False, 1).
- L310 `test_the_real_process_starts_with_no_module_dir_forwards_and_stops_cleanly_on_sigterm` — checks not (tmp_path / pfb_dns_proxy.OBSERVER_SOCKET).exists(), (reply.id, reply.rcode) == (13589, 2).

### test_privilege_drop.py

- L39 `test_user_defaults_to_no_drop` — checks pfb_dns_proxy.parse_args([]).user is None, pfb_dns_proxy.parse_args(['--user', 'unbound']).user == 'unbound'.
- L48 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` — checks events == [('tls-context',), ('bind', '127.0.0.1'), ('bind', '127.0.0.1'), ('setgroups', []), ('setgid', root.pw_gid), ('setuid', root.pw_uid), *([] i.
- L62 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy` — state/result: def wrapper(*args: Any, **kwargs: Any) -> Any:     events.append((name, *args[:1]) if name == 'bind' else (name,))     return real.
- L63 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy.wrapper` — operations traced: events.append, real.
- L69 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.record` — operations traced: events.append.
- L74 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.boot_without_log_files` — operations traced: events.append, real_boot, monkeypatch.setattr.
- L89 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.scenario` — operations traced: FakeProxyUpstream, FakeUnbound, pfb_dns_proxy.parse_args, str, asyncio.Event, asyncio.get_running_loop().create_future, asyncio.get_running_loop.
- L121 `test_an_unknown_or_empty_user_exits_1_before_anything_is_bound` — checks pfb_dns_proxy.main(['--user', name, '--listen', '127.0.0.1', '--port', '0']) == 1, capsys.readouterr().err == f'pfb_dns_proxy: unknown user {name!r}\n'.
- L131 `test_an_unknown_or_empty_user_makes_the_real_process_exit_1` — checks (run.returncode, run.stdout, run.stderr) == (1, '', f'pfb_dns_proxy: unknown user {name!r}\n').
- L144 `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots` — checks pfb_dns_proxy.main(['--user', 'root', '--listen', '127.0.0.1', '--port', '0']) == 1, err == "pfb_dns_proxy: cannot switch to user 'root': [Errno 1] Operation not permitted\n".
- L147 `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots.refuse` — operations traced: PermissionError.
- L161 `_interpreter_for` — operations traced: dict.fromkeys, shutil.which, filter, subprocess.run, pytest.fail, list.
- L180 `_module_dir_for_any_user` — operations traced: Path, tempfile.mkdtemp, directory.chmod, shutil.copyfile, (directory / name).chmod, (directory / 'pfb_py_raw').mkdir, (directory / 'pfb_py_raw' / 'feed.txt').write_text.
- L196 `_status_ids` — operations traced: Path(f'/proc/{pid}/status').read_text(encoding='utf-8').splitlines, Path(f'/proc/{pid}/status').read_text, Path, line.partition, int, value.split.
- L208 `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user` — checks child.stderr is not None, port is not None, [rr.rdata for rr in reply.answers] == [bytes(4)].
- L256 `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir` — checks ids == {'Uid': [account.pw_uid] * 4, 'Gid': [account.pw_gid] * 4, 'Groups': []}, reply.rcode == 2.

### test_proxyv2.py

- L17 `test_signature_constant` — checks proxyv2.SIGNATURE == SIGNATURE.
- L21 `test_ipv4_udp` — checks proxyv2.header(('192.0.2.10', 54321), ('192.0.2.1', 53), tcp=False) == IPV4_UDP.
- L25 `test_ipv4_tcp` — checks proxyv2.header(('203.0.113.5', 40000), ('198.51.100.1', 53), tcp=True) == IPV4_TCP.
- L29 `test_ipv6_udp` — checks proxyv2.header(('2001:db8::1', 5353), ('2001:db8::53', 53), tcp=False) == IPV6_UDP.
- L33 `test_ipv6_tcp` — checks proxyv2.header(('2001:db8::1', 40000), ('2001:db8::53', 53), tcp=True) == IPV6_TCP.
- L37 `test_length_field_counts_everything_after_the_fixed_16_bytes` — checks int.from_bytes(header[14:16], 'big') == len(header) - 16, proxyv2.header(('192.0.2.10', 1), ('192.0.2.1', 53), tcp=False)[14:16] == b'\x00\x0c'.
- L43 `test_mixed_address_families_are_rejected` — error expectation pytest.raises(ValueError, match='family').
- L48 `test_non_address_host_is_rejected` — error expectation pytest.raises(ValueError).

### test_safesearch.py

- L67 `TargetTroubles.answer` — operations traced: super().answer, super, dnswire.parse, dnswire.encode, dnswire.Message.
- L74 `TargetTroubles.__call__` — operations traced: dnswire.parse, self.queries.append, self.answer.
- L82 `cache_calls` — state/result: calls: list[tuple[Any, ...]] = [] def store(qstate: Any, qinfo: Any, msgrep: Any, is_referral: int) -> bool:     calls.append(('st.
- L88 `cache_calls.store` — operations traced: calls.append.
- L92 `cache_calls.invalidate` — operations traced: calls.append.
- L100 `_resolve` — operations traced: pfb_dns_proxy.Frontend, dnswire.parse, asyncio.run, frontend.resolve.
- L105 `_answers` — state/result: return [(rr.name, rr.rtype, rr.rdata) for rr in reply.answers].
- L109 `_asked` — operations traced: dnswire.parse.
- L119 `test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address` — checks (reply.id, reply.rcode, reply.flags & (dnswire.QR | dnswire.RA | dnswire.RD)) == (48879, 0, dnswire.QR | dnswire.RA | dnswire.RD), [(q.name, q.qtype) for q in reply.questions] == [(DUCK, qtype)], _answers(reply) == [CNAME_TO_TARGET, (TARGET, qtype, address)].
- L136 `test_the_www_variant_of_a_safesearch_name_is_redirected_too` — checks _answers(reply) == [('www.duck.example.', dnswire.TYPE_CNAME, dnswire.encode_name(TARGET)), (TARGET, 1, TARGET_A)].
- L144 `test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one` — checks unbound.queries[0] == client_wire, (chase.flags & ~dnswire.RD, chase.flags & dnswire.RD) == (0, dnswire.RD), [(q.name, q.qtype, q.qclass) for q in chase.questions] == [(TARGET, dnswire.TYPE_A, dnswire.CLASS_IN)].
- L157 `test_the_chase_has_no_edns_when_the_client_has_none` — checks dnswire.parse(unbound.queries[1]).additional == [].
- L163 `_dnssec_ok_bits` — operations traced: bool, dnswire.parse.
- L173 `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all` — checks _dnssec_ok_bits(unbound.queries[0]) == ([client_do] if client_edns else []), _dnssec_ok_bits(unbound.queries[1]) == chase.
- L182 `test_other_query_types_for_a_safesearch_name_are_relayed_untouched` — checks reply == dnswire.parse(FakeUnbound(ZONE).answer(wire)), _asked(unbound) == [(DUCK, dnswire.TYPE_TXT)].
- L190 `test_a_target_the_dnsbl_blocks_gets_the_block_answer_for_the_safesearch_name` — checks _answers(reply) == [('trap.example.', dnswire.TYPE_A, VIP4)].
- L200 `test_a_chase_without_an_address_gets_the_baked_address` — checks (reply.rcode, _answers(reply)) == (0, [(name, dnswire.TYPE_A, ipaddress.IPv4Address(baked).packed)]), len(_asked(unbound)) == 2.
- L213 `test_aaaa_without_an_address_gets_the_baked_v6` — checks _answers(reply) == [('nodata.example.', dnswire.TYPE_AAAA, ipaddress.IPv6Address('2001:db8::8').packed)].
- L218 `test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname` — checks (reply.rcode, _answers(reply)) == (0, [('nobaked.example.', dnswire.TYPE_CNAME, dnswire.encode_name('nodata-target.example.'))]).
- L230 `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail` — checks _resolve(ss_booted, build_query(DUCK), unbound).rcode == 2, _asked(unbound) == [(DUCK, dnswire.TYPE_A), (TARGET, dnswire.TYPE_A)].
- L233 `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail.restart_forever` — operations traced: shim.DNSMessage, planted.answer.append, planted.set_return_msg.
- L250 `test_a_restart_with_nothing_planted_is_servfail_without_a_chase` — checks _resolve(ss_booted, build_query(name), unbound).rcode == 2, _asked(unbound) == [(name, dnswire.TYPE_A)].
- L253 `test_a_restart_with_nothing_planted_is_servfail_without_a_chase.restart` — state/result: qstate.ext_state[id] = shim.MODULE_WAIT_MODULE if event == shim.MODULE_EVENT_NEW else shim.MODULE_RESTART_NEXT return True.
- L266 `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query` — checks _answers(dnswire.parse(reply)) == [CNAME_TO_TARGET, (TARGET, dnswire.TYPE_A, TARGET_A)], udp_headers == [udp_header, udp_header], tcp_headers == [proxyv2.header(tcp_client, server, tcp=True)].
- L267 `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query.scenario` — operations traced: FakeUnbound, FakeProxyUpstream, pfb_dns_proxy.Frontend, serve_plain, udp_exchange, build_query, list.

### test_unbound_clause_shape.py

- L51 `_our_clause` — checks declaration, literals.
- L61 `_sockets` — operations traced: set, _docker, text.splitlines, line.split, fields[1].partition, found.add, int.
- L80 `_unbound` — checks check.returncode == 0.
- L108 `_conf_dir` — operations traced: (tmp_path / 'unbound.conf').write_text.
- L113 `test_clause_text_is_the_one_the_php_move_pins` — checks clause.startswith('server:\n# pfBlockerNG DNS proxy\nport: 5354\n'), clause.endswith('# end pfBlockerNG DNS proxy').
- L119 `test_without_our_clause_unbound_holds_loopback_53` — checks {('tcp', '127.0.0.1', 53), ('udp', '127.0.0.1', 53), ('tcp', '::1', 53), ('udp', '::1', 53)} <= sockets.
- L128 `test_with_our_clause_unbound_holds_only_loopback_5353_and_5354` — checks sockets == expected.

### test_unbound_shim.py

- L24 `_names_pfb_unbound_expects_injected` — operations traced: ast.parse, PFB_UNBOUND.read_text, isinstance, AssertionError.
- L34 `_load_stub` — checks spec is not None and spec.loader is not None.
- L43 `_clean_registry` — operations traced: shim.callbacks.clear, pytest.fixture.
- L49 `_qstate` — operations traced: shim.module_qstate, shim.query_info.
- L56 `test_every_name_pfb_unbound_expects_is_provided` — checks [name for name in expected if not hasattr(shim, name)] == [], [name for name in expected if name not in shim.__all__] == [].
- L62 `test_constants_carry_the_values_of_the_repo_stub` — checks mismatched == {}.
- L72 `test_log_functions_write_to_the_real_stderr` — checks [('info' in line, 'alpha' in line) for line in lines[:1]] == [(True, True)], ('warn' in lines[1], 'beta' in lines[1]) == (True, True), ('error' in lines[2], 'gamma' in lines[2]) == (True, True).
- L84 `test_register_inplace_callbacks_store_the_callable_per_kind` — checks results == [True] * 5, shim.callbacks == {'reply': callback, 'reply_cache': callback, 'reply_local': callback, 'reply_servfail': callback, 'query_response': callback}.
- L85 `test_register_inplace_callbacks_store_the_callable_per_kind.callback` — state/result: return True.
- L106 `_retained` — operations traced: len, vars(shim).items, vars, isinstance.
- L111 `test_the_cache_calls_are_no_ops_that_remember_nothing` — checks results == {(True, None)}, _retained() == before.
- L123 `test_reply_callback_gets_the_client_address_in_repinfo` — checks (seen['qinfo'], seen['rep'], seen['rcode']) == (qstate.qinfo, 'REP', 0), (seen['kwargs']['repinfo'].addr, seen['kwargs']['repinfo'].port) == ('192.0.2.10', 40000).
- L126 `test_reply_callback_gets_the_client_address_in_repinfo.callback` — operations traced: seen.update.
- L139 `test_a_raising_reply_callback_is_logged_not_propagated` — checks 'callback exploded' in captured.getvalue().
- L143 `test_a_raising_reply_callback_is_logged_not_propagated.boom` — operations traced: RuntimeError.
- L151 `test_firing_a_kind_nobody_registered_is_a_no_op` — operations traced: shim.fire_reply_callback, _qstate.
- L155 `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them` — checks (seen['qstate'], seen['response'], seen['kwargs']) == (qstate, 'RESPONSE', {}).
- L158 `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them.callback` — operations traced: seen.update.
- L168 `test_a_raising_query_response_callback_is_logged_not_propagated` — checks 'callback exploded' in captured.getvalue().
- L172 `test_a_raising_query_response_callback_is_logged_not_propagated.boom` — operations traced: RuntimeError.
- L180 `test_firing_query_response_with_nobody_registered_is_a_no_op` — operations traced: shim.fire_query_response, _qstate.
- L184 `test_an_edns_option_reads_as_pythonmod_shows_it_to_the_module` — checks [(opt.code, bytes(opt.data)) for opt in qstate.edns_opts_back_in_iter] == [(15, b'\x00\x0fBlocked')].
- L194 `test_query_info_exposes_what_the_module_reads` — checks qinfo.qname_str == 'Sub.Blocked.Example.', qinfo.qname_list == ['Sub', 'Blocked', 'Example', ''], qinfo.qname == b'\x03Sub\x07Blocked\x07Example\x00'.
- L203 `test_qstate_exposes_client_address_through_the_mesh_reply_list` — checks reply_list.query_reply.addr == '2001:db8::7', reply_list.next is None.
- L210 `test_qstate_starts_unfinished_and_ext_state_is_indexable_per_module` — checks (qstate.return_msg, qstate.return_rcode, qstate.no_cache_store) == (None, shim.RCODE_NOERROR, 0), list(qstate.edns_opts_back_in_iter) == [], qstate.ext_state[0] == 0.
- L222 `test_dnsmessage_builds_rrsets_in_unbounds_rr_data_layout` — checks msg.set_return_msg(qstate) is True, qstate.return_msg is not old, (rep.an_numrrsets, rep.flags, rep.security, rep.ttl) == (1, 32896, shim.sec_status_unchecked, 3600).
- L238 `test_rrsets_past_the_end_read_as_none_like_the_swig_wrapper` — checks msg.set_return_msg(qstate) is True, (rep.an_numrrsets, rep.ns_numrrsets, rep.rrset_count) == (0, 1, 1), rep.rrsets[0].rk.type_str == 'SOA'.
- L249 `test_dnsmessage_with_an_unencodable_rr_fails_without_touching_return_msg` — checks msg.set_return_msg(qstate) is False, qstate.return_msg is None.
- L257 `test_dnsmessage_aa_flag_marks_the_reply_authoritative` — checks msg.set_return_msg(qstate) is True, (qstate.return_msg.rep.authoritative, qstate.return_msg.rep.flags & 1024) == (1, 1024).
- L265 `test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata` — checks (rep.an_numrrsets, rep.ns_numrrsets, rep.ar_numrrsets) == (2, 0, 0), [rrset.rk.type_str for rrset in rep.rrsets] == ['CNAME', 'A'], rep.rrsets[0].entry.data.rr_data[0] == b'\x00\x11\x07blocked\x07example\x00'.
- L288 `test_upstream_edns_is_removed_from_the_message_like_createresponse_does` — checks (msg.additional, msg.rep.ar_numrrsets) == ([], 0).
- L294 `test_rrsig_is_attached_to_the_rrset_it_covers` — checks rep.an_numrrsets == 2, (data.count, data.rrsig_count, len(data.rr_data)) == (1, 1, 2), rep.rrsets[1].entry.data.rrsig_count == 0.
- L306 `test_replacement_message_keeps_the_sections_the_proxy_will_encode` — checks msg.set_return_msg(qstate), [rr.rdata for rr in qstate.return_msg.answer] == [bytes([10, 10, 10, 1])], qstate.return_msg.authority == [] and qstate.return_msg.additional == [].
- L318 `test_install_injects_names_before_import_and_uninstall_restores` — checks module.SEEN == (True, 6, 1), module.CWD == str(tmp_path), sys.modules['pfb_unbound'] is module.
- L346 `test_install_failure_leaves_nothing_behind` — checks not hasattr(builtins, 'MODULE_FINISHED'), str(tmp_path) not in sys.path.

### test_upstream_observer.py

- L48 `observer` — checks spec is not None and spec.loader is not None.
- L60 `observer.register` — state/result: registered['query_response'] = callback return True.
- L72 `_upstream_response` — operations traced: shim.module_qstate, shim.query_info, shim.EdnsOpt, shim.DnsMsg.
- L86 `_listen` — operations traced: socket.socket, receiver.bind, str, receiver.settimeout.
- L96 `test_the_observer_registers_the_upstream_response_callback_and_nothing_else` — checks observer.module.init_standard(shim.MODULE_ID, shim.module_env()) is True, list(observer.registered) == ['query_response'], shim.callbacks == {}.
- L102 `test_the_observer_sends_the_raw_upstream_facts_in_one_datagram` — checks observer.registered['query_response'](qstate, response) is True, report == {'client': CLIENT, 'qname': 'Blocked.Example.', 'qtype': shim.RR_TYPE_AAAA, 'flags': NXDOMAIN_RECURSIVE, 'opts': [[15, EDE15_BLOCKED[1].hex(.
- L123 `test_resolution_goes_on_when_the_proxy_is_not_listening` — checks observer.registered['query_response'](*_upstream_response()) is True.
- L134 `test_a_response_the_observer_cannot_describe_resolves_on_and_says_so` — checks observer.registered['query_response'](qstate, response) is True, len(warned) == 1, 'pfb_upstream_observer' in warned[0].
- L157 `test_the_observer_is_a_pass_through_in_unbounds_module_chain` — checks observer.module.operate(shim.MODULE_ID, event, qstate, None) is True, qstate.ext_state[shim.MODULE_ID] == state, (qstate.return_msg, qstate.return_rcode, qstate.no_cache_store) == before.
- L165 `test_the_observer_and_the_proxy_agree_on_the_socket_name` — checks observer.module.SOCKET == pfb_dns_proxy.OBSERVER_SOCKET.
- L172 `_report` — operations traced: EDE15_BLOCKED[1].hex, json.dumps({**fields, **overrides}).encode, json.dumps.
- L183 `_frontend` — operations traced: pfb_dns_proxy.Frontend.
- L187 `_upstream_blocks` — operations traced: next, csv.reader, name.endswith.
- L192 `test_a_reported_upstream_block_is_logged_as_the_module_logs_one` — checks (row[0], row[2], row[3], row[4], row[5], row[6], row[7], row[8], row[9], row[10]) == ('DNSBL-python', 'blocked.example', CLIENT, 'Python', 'Upstream_B.
- L209 `test_a_report_of_an_ordinary_response_logs_nothing` — checks [row[2] for row in _upstream_blocks(fwd_booted)] == ['sentinel.example'].
- L216 `test_a_reported_block_is_not_logged_while_the_resolver_is_not_forwarding` — checks _upstream_blocks(booted) == [].
- L222 `test_a_report_without_a_client_is_logged_against_the_resolver` — checks [row[3] for row in _upstream_blocks(fwd_booted)] == ['127.0.0.1'].
- L227 `_block_option_of_hex_size` — operations traced: (EDE15_BLOCKED[1] + b'a' * (digits // 2 - len(EDE15_BLOCKED[1]))).hex, len.
- L233 `_block_with_options` — operations traced: _report, EDE15_BLOCKED[1].hex.
- L269 `test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged` — checks _upstream_blocks(fwd_booted) == [], len(_upstream_blocks(fwd_booted)) == 1.
- L287 `test_a_report_exactly_at_a_size_cap_is_still_logged` — checks len(_upstream_blocks(fwd_booted)) == 1.
- L293 `test_malformed_reports_are_warned_about_once_not_once_each` — checks len(warnings) == 1.
- L303 `_row_logged` — operations traced: asyncio.to_thread, any, _upstream_blocks.
- L309 `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy` — checks (row[2], row[3], row[7], row[8]) == ('sent.example', CLIENT, 'EDE15 (Blocked)', 'Blocked by Quad9').
- L312 `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy.scenario` — checks observer.registered['query_response'](qstate, response) is True.
- L327 `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops` — checks asyncio.run(scenario()) == 384, not path.exists().
- L330 `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops.scenario` — checks stat.S_ISSOCK(path.stat().st_mode).
- L343 `test_a_stale_socket_file_from_a_previous_proxy_is_replaced` — checks [row[2] for row in asyncio.run(scenario())] == ['after-restart.example'].
- L348 `test_a_stale_socket_file_from_a_previous_proxy_is_replaced.scenario` — operations traced: _frontend, frontend.serve_observer, str, socket.socket, sender.sendto, _report, _row_logged.
- L361 `test_a_file_that_is_not_a_socket_is_never_removed` — checks path.read_text(encoding='utf-8') == 'precious'.
- L365 `test_a_file_that_is_not_a_socket_is_never_removed.scenario` — operations traced: _frontend(fwd_booted).serve_observer, _frontend, str.
- L377 `quiet_boot` — operations traced: monkeypatch.chdir, monkeypatch.setattr.
- L381 `quiet_boot.boot_without_log_files` — operations traced: real_boot, monkeypatch.setattr.
- L391 `_serving` — operations traced: pfb_dns_proxy.parse_args, str, asyncio.run, scenario.
- L397 `_serving.scenario` — operations traced: asyncio.Event, asyncio.get_running_loop().create_future, asyncio.get_running_loop, asyncio.create_task, pfb_dns_proxy.serve, asyncio.wait, task.done.
- L415 `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves` — checks _serving(module_dir, during) is True, not (module_dir / pfb_dns_proxy.OBSERVER_SOCKET).exists().
- L418 `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves.during` — operations traced: stat.S_ISSOCK, (module_dir / pfb_dns_proxy.OBSERVER_SOCKET).stat.
- L425 `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made` — checks len(_serving(module_dir, during)) == 1, 'upstream-block detection is off' in capfd.readouterr().err, (module_dir / pfb_dns_proxy.OBSERVER_SOCKET).read_text(encoding='utf-8') == 'in the way'.
- L430 `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made.during` — operations traced: udp_exchange, build_query, dnswire.parse.

All locations are in the pinned snapshot. Assertion anchors identify what each test observes. They are static evidence only.
