# Runtime review of pfBlockerNG/pfBlockerNG#3517

Snapshot `8ce115ea7e36968faba216c9769fa5c4b268c29b`. This is a static discovery report. “Sure” means the source establishes the described control flow. It does not imply a reproduction on pfSense. Production basenames below are under `src/usr/local/pkg/pfblockerng/dns_proxy/`. Test basenames are under `tests/dns_proxy/`.

## Candidates

| Reach | Confidence | File and line | Scenario, consequence and reasoning |
|---|---|---|---|
| supported | sure | pfb_dns_proxy.py:358 | Unbound's client ACL is evaluated only on forwarded queries. A client on a refused subnet gets a local DNSBL address or noAAAA answer on a policy match. The existing refused-subnet integration test at test_integration_unbound.py:293 exercises an allowed name only. |
| supported | sure | pfb_dns_proxy.py:372 | Even an explicit upstream REFUSED can become a positive SafeSearch answer. MODDONE enters the CNAME redirect on the original refused name, the target chase is refused too, and the shipped module's baked fallback at pfb_unbound.py:7305 resets the rcode to NOERROR. Preserving the first denial matters independently of the pre-forward ACL issue. |
| supported | likely | pfb_dns_proxy.py:358 | Unbound local zones, host overrides and per-client views lose precedence on names the module finishes at NEW. An operator's internal address can become the DNSBL VIP without the configured local resolver ever seeing the name. The integration fixture uses a forwarded zone for its blocked name. |
| supported | sure | pfb_dns_proxy.py:354 | The proxy accepts non-IN questions for local filtering. The shipped block path constructs IN records, while _answer echoes the original class. A matching CHAOS A question consequently gets an IN address RR in its answer. test_hostile.py:306 checks only the class received by operate. |
| supported | sure | pfb_dns_proxy.py:401 | A truncated UDP target reply loses TC in the SafeSearch chase. Its answer section alone survives. With no address the shipped module can substitute a baked address, and with an address prefix the client can get a partial successful answer. Neither tells the client to retry TCP. |
| supported | sure | pfb_dns_proxy.py:402 | A target NXDOMAIN with an authority SOA becomes a positive bare CNAME when no baked address exists. The target's rcode, authority records and negative TTL are discarded. test_safesearch.py:218 checks a bare CNAME only for a NODATA target. |
| supported | sure | pfb_dns_proxy.py:399 | A chase forces RD and retains just the EDNS DO bit. A nonrecursive client triggers a recursive target query. CD and request options that affect resolution, including subnet information where configured, are also lost. The client can receive a different view or a baked fallback for a target it could resolve with its original flags. |
| supported | sure | pfb_dns_proxy.py:584 | UDP sends the entire rebuilt answer without checking the client's payload limit. A chased target can fit in the upstream allowance but exceed the client's allowance after adding the original name and CNAME. There is no truncation or TC response. The chase also replaces the client's size with 1232. [RFC 6891](https://www.rfc-editor.org/rfc/rfc6891.html#section-6.2.3) |
| supported | likely | pfb_dns_proxy.py:545 | A maximum-sized target reply can grow beyond 65,535 bytes when the CNAME is added or compressed rdata expanded. The final TCP frame-length pack raises outside resolve's exception handler. TCP and DoT clients lose the connection with no DNS response. |
| supported | sure | pfb_dns_proxy.py:246 | Local processing accepts duplicate OPT records and unsupported EDNS versions. It uses the first OPT and returns EDNS version zero with ordinary answer status. A client negotiating a newer version misses BADVERS and a duplicate OPT request misses FORMERR. [RFC 6891](https://www.rfc-editor.org/rfc/rfc6891.html#section-6) |
| supported | sure | pfb_dns_proxy.py:259 | A signed query answered or rewritten locally loses TSIG. The proxy emits the module's records plus an empty OPT if requested, with no transaction signature. A verifying client cannot authenticate the result. Unmodified wire forwarding preserves the signature. [RFC 8945](https://www.rfc-editor.org/rfc/rfc8945.html#section-5.3) |
| supported | sure | pfb_dns_proxy.py:338 | Non-QUERY opcodes bypass the no-reply handling. An upstream timeout during NOTIFY or UPDATE returns None directly, so the client waits for its own timeout instead of receiving an error. |
| supported | sure | pfb_dns_proxy.py:655 | A reused TCP connection retries the entire request on a read timeout or partial reply, including after the server accepted the request. This can deliver an UPDATE or NOTIFY twice and obscure the outcome of the first operation. |
| latent | sure | pfb_dns_proxy.py:654 | TCP consumes exactly one response frame and never matches it to the request ID. A multi-message transfer through a capable backend leaves its remaining frames queued. The next request receives a frame from the earlier transfer. A stray wrong-ID reply is similarly delivered as-is. Appliance reach depends on which transfers the backend serves. [RFC 5936](https://www.rfc-editor.org/rfc/rfc5936.html#section-2.2) |
| supported | sure | pfb_dns_proxy.py:652 | Upstream writer.drain has no deadline. With upstream TCP backpressure a client handler can retain its connection slot beyond both configured timeouts. Closing the downstream writer does not cancel this await. |
| supported | likely | pfb_dns_proxy.py:500 | stop cancels tasks registered by spawn, which covers UDP. asyncio.start_server owns the TCP/DoT handler tasks. A handler awaiting an upstream response can survive stop and access the module after shutdown has uninstalled its builtins or closed its log workers. The standalone process cancels remaining tasks later at asyncio.run teardown. Embedded serve callers keep their event loop. |
| supported | sure | pfb_dns_proxy.py:554 | The TCP overload warning resets only when every client leaves. One persistent healthy client prevents a second warning even after load returned below the cap for hours. UDP at line 587 has the same behavior if at least one query always remains in flight. |
| supported | sure | pfsense_dot.py:102 | Temporary directory creation, writing the PEM files, and cleanup can raise OSError outside the handler for load_cert_chain. With unavailable temporary storage, _dot_setup propagates the exception before the plain sockets bind. Ordinary UDP/TCP DNS goes down with DoT. |
| supported | sure | pfsense_dot.py:45 | A non-ASCII character in a certificate's base64 XML text raises ValueError when Python converts the string to ASCII. Only binascii.Error is translated. A damaged certificate therefore stops all DNS. An overlong all-decimal tlsport at line 86 similarly escapes as ValueError under Python's integer conversion limit. |
| supported | likely | pfb_dns_proxy.py:724 | The certificate chain, key and port are read once. Renewing a certificate under the same reference or editing tlsport leaves the existing context and bound port in service. The no-reload apply path compares generated rc script bytes, which do not include these values (pfblockerng.inc:4131). Actual duration depends on whether another service hook independently restarts the proxy. |
| supported | sure | pfb_dns_proxy.py:444 | Socket type alone is taken as proof the observer endpoint is stale. A second instance on different DNS ports can replace the first instance's active socket in the same module directory. Stopping the first then unlinks the second instance's pathname at line 499. Reports are redirected and then silently lost. |
| supported | sure | pfb_dns_proxy.py:454 | A failure after the observer socket binds closes the fd but leaves the pathname. Separately, an unlink error during stop propagates before pending tasks are cancelled and before serve invokes shutdown. A permissions change to the directory is enough. |
| supported | sure | pfb_upstream_observer.py:89 | The sender serializes all options. The receiver rejects the entire report if there are more than eight or any one exceeds 4 KiB. A valid block classification can be lost solely because unrelated padding or other options accompany its EDE. Socket send failures also return success at line 93 without a diagnostic distinguishing persistent loss from healthy observation. |
| supported | sure | unbound_shim.py:211 | RRSIG grouping depends on wire order. A signature before its covered RR becomes a separate RRset and is never moved. RRset counts and order change for the same records. The module reads the first RRset's type for reply logging and uses answer RRset count to gate CNAME inspection. The test puts the signature after the covered RR. |
| supported | sure | dnswire.py:86 | The mnemonic map omits assigned RR types including CAA, TLSA and NAPTR. The shim uses its output as qtype_str and RRSetKey.type_str, which reach the existing module's reply and upstream-block logging. Ordinary queries get numeric TYPE names in operator-visible logs. |
| latent | sure | unbound_shim.py:449 | chdir occurs after process-global installation and outside its rollback handler. A nonexistent or inaccessible directory leaves builtins, sys.path and _saved changed. A subsequent boot in the same interpreter then fails as already installed. |
| latent | sure | unbound_shim.py:463 | Uninstall restores pfb_unbound but leaves its imported pfb_dnsbl_regex_rules dependency cached. A second boot from a different module directory can load the new main module with the old regex implementation. pfb_unbound.py:57 imports the dependency by its common name. |
| supported | sure | pfb_dns_proxy.py:578 | A wildcard UDP listener gets its own wildcard address from getsockname. It cannot identify the destination address of the received datagram or select it as the reply source. Multihomed callers can receive a reply with the wrong source. The generated pfSense service avoids wildcard binds, but the CLI accepts them. |
| supported | sure | pfb_dns_proxy.py:354 | UDP/TCP know the actual source port when composing PROXYv2, but pass zero into the filtering module's query state. An inplace callback reading repinfo.port sees zero for every real client. The shim test uses an explicit nonzero port and misses the frontend loss. |
| supported | sure | pfb_dns_proxy.py:678 | CLI accepts infinite, negative and zero timeouts. An infinite wait on a silent endpoint can retain a slot indefinitely, and nonpositive values can fail healthy requests immediately. Out-of-range listener ports likewise escape the intended ListenError diagnostic as OverflowError. |
| supported | likely | pfb_dns_proxy.py:618 | UDP endpoint creation and hostname resolution happen before the wait_for deadline. A hostname upstream with stalled resolution can occupy slots far past --timeout. Socket creation and send errors are collapsed to “no reply from Unbound”, so local descriptor exhaustion is reported like a remote timeout. |
| supported | sure | pfb_dns_proxy.py:373 | Relay eligibility tests object identity and return_rcode. If a module modifies the existing reply's flags, records or security in place, the original upstream bytes can be emitted. The shipped SafeSearch code mutates security on an already matching CNAME at pfb_unbound.py:7347. Whether a client sees stale AD there depends on the upstream flags. |
| supported | sure | pfb_dns_proxy.py:375 | A restart accepts any single CNAME as the planted referral. If the prior reply already consisted of a single CNAME and the module requests restart without replacing it, the frontend chases the unrelated target. The test for an absent plant covers an address and a multi-record chain only. |
| supported | sure | pfb_dns_proxy.py:411 | A backend cache hit or local answer runs the normal MODDONE/reply logging path. The shim registers reply_cache and reply_local but never selects either. The shipped logger changes origin labels and classification by callback kind, so forwarded cache/local answers lose their provenance. |
| supported | sure | pfb_dns_proxy.py:411 | An actual upstream SERVFAIL can pass MODDONE, which calls get_details_reply, and then the servfail callback, which also calls get_details_reply. Both reach the resolver counter for a non-loopback client when enabled. Forwarding silence follows a different path, so a timeout test misses the duplicate. |
| supported | likely | dnswire.py:341 | TXT text is parsed as shell words. DNS decimal escapes and literal backslashes can change meaning when control-message text is turned into rdata. Compare the bytes returned by the native pythonmod master-file parser for escaped control text to settle exact parity. |
| supported | sure | test_privilege_drop.py:184 | Outside area, test isolation. The real-root test makes its temporary module directory world-writable and also boots a case as root from it. On a shared test host the imported files are outside the test owner's exclusive control. Use ownership or a private directory specific to the tested account. |
| supported | sure | hang_guard.py:27 | The fixture replaces any existing interval timer and restores only the signal handler, cancelling the runner's earlier deadline. An invalid timer interval can also fail after the handler is installed and before its finally block. |
| supported | sure | frontend_helpers.py:282 | Concurrent UDP and TCP setup builds all endpoints before entering the cleanup block. If a later endpoint fails, earlier transports or writers receive no explicit close. FakeProxyUpstream.__aenter__ also starts TCP before fallible UDP setup without rollback. |
| supported | likely | test_integration_unbound.py:149 | A TCP port is selected and released before Docker starts a daemon needing both TCP and UDP there. A competing process or an already occupied UDP port can make integration setup fail intermittently. |
| supported | sure | test_integration_unbound.py:177 | The Docker fixture reuses any local image under a fixed tag without comparing its recipe. Warm and fresh workers can test different Unbound versions and a changed Dockerfile can be ignored altogether. The clause-shape fixture shares this behavior. |
| supported | sure | pfblockerng.inc:4061 | Outside area, service integration. The generated CLI invocation always boots the module. The Python --no-module entry point is exercised directly in tests but has no caller elsewhere in src in this snapshot. For a saved/moved Resolver whose DNSBL module is unavailable, the service cannot enter the advertised forwarding-only mode. |
| supported | sure | dnswire.py:224 | A chain of more than 127 backward compression pointers can resolve to a single short label. The hop cap rejects it on parser cost grounds even when the expanded name is legal. Module mode converts such a backend reply to SERVFAIL. |
| supported | likely | pfb_dns_proxy.py:107 | Directory writability does not establish that py_error.log can be opened. If both attempts to open the logfile fail and no root handler exists, init_standard redirects stderr to the logger anyway. Repeated logging can re-enter that logger. Confirm final behavior with the shipped background logging worker. |
| latent | sure | pfb_dns_proxy.py:324 | The host ignores the boolean return from operate. A false return with ext_state left FINISHED is treated as success. The shipped paths inspected normally set state and return True. |
| supported | sure | pfb_dns_proxy.py:605 | A malformed datagram from the configured UDP backend that matches just the two ID bytes completes the pending request. It can displace the real answer. Module mode can return SERVFAIL on the bad data and no-module can relay it unchanged. |
| latent | sure | pfb_dns_proxy.py:757 | An embedded serve invocation with its own default stop event overwrites the loop's SIGINT/SIGTERM handlers. After return, signals still set its old event instead of reaching the prior consumer. |
| latent | sure | pfb_dns_proxy.py:275 | The observer accepts qname strings on length alone. A malformed local report can log a name that cannot appear on DNS wire. |
| latent | sure | pfb_upstream_observer.py:62 | deinit leaves the closed socket and the one-time warning flag installed. A later initialization failure or repeat callback can silently discard reports or suppress the first diagnostic of a new lifecycle. |
| supported | sure | pfsense_dot.py:55 | A missing intermediate CA ends chain assembly without a diagnostic. Loading the leaf can succeed while clients trusting only its root cannot complete verification. The existing test explicitly accepts a broken chain. |
| latent | sure | unbound_shim.py:351 | The nonempty mesh assertion precedes exception handling. A caller with no reply_list gets an AssertionError instead of the advertised callback failure isolation. Frontend-created query states supply a mesh reply. |

## Walk

- **Wire codec.** Traced flags and type names, make_opt, the label text/byte conversion, both name encoders, pointer/label bounds, rdata expansion, parse, encode and its suffix dictionary, TXT/SOA/address builders and rr_from_text. Parsed upstream bytes are normally relayed untouched. The chase is the important exception because it reserializes the answer. Count and size guards precede most allocations. The pointer-hop budget can reject an otherwise short expanded name reached through a long valid chain.
- **Module host.** Followed ensure_stderr_sink, boot, shutdown, user lookup and credential drop, endpoint normalization, host/port parsing, Listener.close, bind and bind_all against the generated rc command. The package supplies numeric per-interface addresses and drops to unbound. Partial TCP/UDP binds are closed together. The log fallback tests directory writability, while init_standard opens a particular file, so a full filesystem can defeat that test.
- **Frontend decisions.** Followed Frontend initialization, _operate, resolve, _chase_cname, _send, _edns_for, _error and _answer into the actual NEW/MODDONE branches, SafeSearch cache operations and logging callbacks. Compared opaque forwarding, local decisions, backend errors, restarts and the false/exception paths. The ordinary unchanged reply preserves wire bytes. A false operate return is ignored at line 324, so a module failure that leaves a previous FINISHED state can be reported as success.
- **Transport lifetime.** Followed serve_listeners, stop, spawn, _task_done, _turn_away, _tcp_client, each UDP/observer protocol callback, _ReplyCatcher, _forward_udp, _TcpUpstream construction/call/close, parse_args, _dot_setup, serve and main. Connected UDP limits acceptance by peer and ID. _ReplyCatcher still accepts a same-ID short, non-response or different-question datagram from that endpoint. serve installs signal handlers without restoring earlier handlers on return, which matters for callers sharing a loop.
- **Observer.** Followed init_standard, deinit, inform_super, operate, relay_upstream_response, serve_observer, _is_u16, _upstream_report and the receiving callback through to upstream classification, client fallback and logging. Producer and consumer agree on the ordinary fields. Receiver bounds qname text length without checking that it represents a DNS name. Observer deinit closes the socket without clearing _sock or resetting its one-time warning for a later lifecycle.
- **TLS and PROXYv2.** Followed XML lookup, decoding, CA traversal, password callback, server_context and header construction through the concrete listener and upstream calls. Normal address-family encoding matches independent byte fixtures. A missing intermediate silently shortens the chain, so listener startup can succeed while clients lacking that intermediate fail authentication. Existing tests explicitly accept incomplete chains.
- **Shim.** Followed logging wrappers, registration closures, cache stubs, RRSet indexing, reply/query metadata properties, _rr_data, _build_rrsets, both message constructors, from_message, set_return_msg, ExtState access, module_qstate, both callback invokers and install/uninstall. Compared with the shipped module's imported names, RRset consumption, callback registration and restart logic. Cache stubs have constant storage. fire_reply_callback's nonempty mesh assertion sits outside its exception handler, though production frontend qstates supply one reply.
- **Tests.** Walked the assertions and fixture relationships across DNS wire, PROXYv2, local and forwarded answers, socket overload, DoT, no-module, privilege drop, observer reporting, malformed input, SafeSearch, shim behavior and actual Unbound configuration. Read the shared client/server, alarm, module and certificate fixtures. The important missing combinations are refused clients with local policy, truncated or negative chase replies, signatures before their covered record, failure preparing TLS files, and teardown with upstream TCP work pending. The appended function index identifies individual test bodies and nested helpers and the evidence they use.

## Outside my area

The service invocation and test-directory permissions have concrete consequences and appear in the candidate table.

## Not checked

No test execution, appliance, external resolver, reproduction, later project history or target PR discussion. Source-level integration checks used the blind snapshot, including the shipped module, rc generator, staging/apply/install paths, stub and smoke assertions. Timing, OS-specific socket behavior, OpenSSL behavior on pfSense and the complete set of pfSense certificate-renewal hooks remain unverified. The function index is a static inventory, not evidence that a fixture ran or that every failure combination was exercised.


## Function index

Each entry names the implementation or test function. For tests, the evidence column lists the first direct assertion, expected exception, returned value or delegated operation. Nested callbacks have their own entries.

### dnswire.py

- L85 `type_str` — `_TYPE_NAMES.get(rtype, f'TYPE{rtype}')`
- L115 `Message.rcode` — `self.flags & 15`
- L119 `Message.opcode` — `self.flags >> 11 & 15`
- L123 `make_opt` — `RR('.', TYPE_OPT, udp_size, 32768 if do else 0, b'')`
- L131 `_label_text` — `''.join(out)`
- L143 `labels_to_text` — `''.join((_label_text(label) + '.' for label in labels)) or '.'`
- L147 `name_to_labels` — `labels`
- L189 `encode_name` — `b''.join((bytes([len(label)]) + label for label in name_to_labels(name))) + b'\x00'`
- L193 `name_from_rdata` — `labels_to_text(_read_labels(rdata, 0)[0])`
- L198 `_read_labels` — setup, state mutation or control flow in the grouped walk above.
- L242 `_expand_rdata` — `bytes(out)`
- L264 `parse` — `message`
- L299 `encode` — `bytes(out)`
- L313 `encode.put_name` — `out.append(0)`
- L340 `_txt_rdata` — `b''.join((bytes([len(s)]) + s for s in strings))`
- L347 `_soa_rdata` — `encode_name(fields[0]) + encode_name(fields[1]) + struct.pack('!IIIII', *numbers)`
- L366 `rr_from_text` — `name_to_labels(name) / RR(name, code, CLASS_IN, int(ttl), build(rest))`

### pfb_dns_proxy.py

- L104 `ensure_stderr_sink` — setup, state mutation or control flow in the grouped walk above.
- L114 `boot` — `ensure_stderr_sink() / module`
- L130 `shutdown` — setup, state mutation or control flow in the grouped walk above.
- L142 `lookup_user` — setup, state mutation or control flow in the grouped walk above.
- L149 `drop_privileges` — setup, state mutation or control flow in the grouped walk above.
- L163 `_unmapped` — `ip`
- L170 `proxy_endpoints` — `((str(src), client[1]), (str(dst), local[1]))`
- L179 `parse_hostport` — `(host.removeprefix('[').removesuffix(']'), int(port))`
- L194 `Listener.close` — setup, state mutation or control flow in the grouped walk above.
- L204 `bind` — `Listener(host, tcp, datagrams)`
- L230 `bind_all` — `bound`
- L245 `_edns_for` — `[] if opt is None else [dnswire.make_opt(do=bool(opt.ttl & 32768))]`
- L250 `_error` — `dnswire.encode(dnswire.Message(query.id, flags, query.questions, additional=_edns_for(query)))`
- L256 `_answer` — `dnswire.encode(dnswire.Message(query.id, flags, query.questions, msg.answer, msg.authority, additional))`
- L263 `_is_u16` — `isinstance(value, int) and (not isinstance(value, bool)) and (0 <= value <= 65535)`
- L267 `_upstream_report` — `(qstate, shim.DnsMsg(qinfo, flags, [], [], []))`
- L298 `Frontend.__init__` — setup, state mutation or control flow in the grouped walk above.
- L321 `Frontend._operate` — `module is not None`
- L327 `Frontend.resolve` — `self._send(query, qstate, relay)`
- L384 `Frontend._chase_cname` — `self._operate(qstate, shim.MODULE_EVENT_MODDONE)`
- L406 `Frontend._send` — `shim.fire_reply_callback('reply_servfail' if rcode == RCODE_SERVFAIL else 'reply', qstate, msg and msg.rep, rcode) / _answer(query, msg)`
- L420 `Frontend.relay_upstream_response` — `shim.fire_query_response(*report)`
- L433 `Frontend.serve_observer` — setup, state mutation or control flow in the grouped walk above.
- L460 `Frontend.spawn` — `self._tasks.add(task) / task.add_done_callback(self._task_done)`
- L465 `Frontend._task_done` — `self._tasks.discard(task)`
- L470 `Frontend.serve_listeners` — `bound`
- L487 `Frontend.stop` — `await asyncio.gather(*tasks, return_exceptions=True)`
- L505 `Frontend._turn_away` — `writer.close()`
- L515 `Frontend._tcp_client` — `self._clients.add(writer)`
- L558 `_UdpServer.__init__` — setup, state mutation or control flow in the grouped walk above.
- L562 `_UdpServer.connection_made` — setup, state mutation or control flow in the grouped walk above.
- L565 `_UdpServer.datagram_received` — `frontend.spawn(self._handle(data, addr))`
- L575 `_UdpServer._handle` — `self.transport is not None`
- L592 `_ObserverServer.__init__` — setup, state mutation or control flow in the grouped walk above.
- L595 `_ObserverServer.datagram_received` — `self.frontend.relay_upstream_response(data)`
- L600 `_ReplyCatcher.__init__` — setup, state mutation or control flow in the grouped walk above.
- L604 `_ReplyCatcher.datagram_received` — setup, state mutation or control flow in the grouped walk above.
- L608 `_ReplyCatcher.error_received` — setup, state mutation or control flow in the grouped walk above.
- L613 `_forward_udp` — setup, state mutation or control flow in the grouped walk above.
- L635 `_TcpUpstream.__init__` — setup, state mutation or control flow in the grouped walk above.
- L642 `_TcpUpstream.__call__` — `None`
- L661 `_TcpUpstream.close` — setup, state mutation or control flow in the grouped walk above.
- L670 `parse_args` — `parser.add_argument('--listen', action='append', metavar='ADDR', help='address to serve on, repeatable (127.0.0.1)') / parser.add_argument('--port', type=int, default=53, help='client-facing UDP and TCP port (53)')`
- L696 `_dot_setup` — setup, state mutation or control flow in the grouped walk above.
- L707 `serve` — setup, state mutation or control flow in the grouped walk above.
- L765 `main` — `0`

### pfb_upstream_observer.py

- L47 `init_standard` — `True`
- L60 `deinit` — `True`
- L66 `inform_super` — `True`
- L70 `operate` — `True`
- L80 `relay_upstream_response` — `True`

### pfsense_dot.py

- L35 `_text` — `(element.findtext(child) or '').strip()`
- L39 `_decode` — setup, state mutation or control flow in the grouped walk above.
- L50 `_ca_chain` — `chain`
- L62 `read_settings` — `DotSettings(int(port) if port.isdecimal() and 0 < int(port) < 65536 else DEFAULT_PORT, b'\n'.join(chain), key)`
- L90 `_refuse_passphrase` — setup, state mutation or control flow in the grouped walk above.
- L97 `server_context` — `tempfile.TemporaryDirectory(prefix='pfb-dot-')`

### proxyv2.py

- L12 `header` — `SIGNATURE + struct.pack('!BBH', _VERSION_PROXY, family | (1 if tcp else 2), len(addresses)) + addresses`

### unbound_shim.py

- L78 `_log` — `print(f'pfb_dns_proxy {level}: {msg}', file=sys.__stderr__, flush=True)`
- L83 `log_info` — `_log('info', msg)`
- L87 `log_warn` — `_log('warning', msg)`
- L91 `log_err` — `_log('error', msg)`
- L95 `_registrar` — `register`
- L96 `_registrar.register` — `True`
- L110 `storeQueryInCache` — `True`
- L114 `invalidateQueryInCache` — setup, state mutation or control flow in the grouped walk above.
- L148 `RRSets.__getitem__` — `super().__getitem__(index)`
- L155 `reply_info.__init__` — setup, state mutation or control flow in the grouped walk above.
- L164 `reply_info.rrset_count` — `len(self.rrsets)`
- L169 `query_info.__init__` — setup, state mutation or control flow in the grouped walk above.
- L175 `query_info.qname` — `dnswire.encode_name(self.qname_str)`
- L179 `query_info.qname_list` — `[label.decode('utf-8') for label in dnswire.name_to_labels(self.qname_str)] + ['']`
- L184 `query_info.qtype_str` — `dnswire.type_str(self.qtype)`
- L188 `query_info.qclass_str` — `'IN' if self.qclass == RR_CLASS_IN else f'CLASS{self.qclass}'`
- L192 `_rr_data` — `struct.pack('!H', len(rdata)) + rdata`
- L196 `_build_rrsets` — `(rrsets, (counts[0], counts[1], counts[2]), min(ttls, default=0))`
- L233 `DnsMsg.__init__` — setup, state mutation or control flow in the grouped walk above.
- L248 `DnsMsg.from_message` — `cls(qinfo, message.flags & ~dnswire.CD, message.answers, message.authority, additional)`
- L260 `DNSMessage.__init__` — setup, state mutation or control flow in the grouped walk above.
- L273 `DNSMessage.set_return_msg` — `True`
- L309 `ExtState.__init__` — setup, state mutation or control flow in the grouped walk above.
- L312 `ExtState.__getitem__` — `self._states[module_id]`
- L315 `ExtState.__setitem__` — setup, state mutation or control flow in the grouped walk above.
- L327 `module_qstate.__init__` — setup, state mutation or control flow in the grouped walk above.
- L346 `fire_reply_callback` — `qstate.mesh_info.reply_list is not None`
- L358 `fire_query_response` — setup, state mutation or control flow in the grouped walk above.
- L437 `install` — `sys.path.insert(0, module_dir) / os.chdir(module_dir)`
- L463 `uninstall` — `callbacks.clear()`

### conftest.py

- L21 `module_dir` — `(tmp_path / 'pfb_py_raw').mkdir() / (tmp_path / 'pfb_py_raw' / 'feed.txt').write_text('blocked.example\n', encoding='utf-8')`
- L38 `booted` — `monkeypatch.chdir(module_dir) / monkeypatch.setattr(sys, 'stderr', sys.stderr)`
- L54 `safesearch_csv` — `(module_dir / 'pfb_py_ss.txt').write_text(SAFESEARCH_CSV, encoding='utf-8')`
- L60 `ss_booted` — `booted`
- L66 `bypass_list` — `ini.write_text(ini.read_text(encoding='utf-8') + GP_BYPASS_INI, encoding='utf-8')`
- L73 `gp_booted` — `booted`
- L79 `forwarding_ini` — `ini.write_text(ini.read_text(encoding='utf-8').replace('[MAIN]\n', '[MAIN]\nforwarding = true\n', 1), 'utf-8')`
- L86 `fwd_booted` — `booted`
- L92 `certificate` — `make_certificate(tmp_path_factory.mktemp('dot-cert'))`

### dot_helpers.py

- L23 `free_port` — `socket.socket()`
- L29 `make_certificate` — `subprocess.run(['openssl', 'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', *protection] + ['-keyout', str(key), '-out', str(cert), '-days', '2', '-subj', '/CN=localhost'] + ['-addext', 'subje`
- L49 `b64` — `base64.b64encode(data).decode()`
- L53 `cert_element` — `'<cert>' + ''.join(parts) + '</cert>'`
- L62 `ca_element` — `f'<ca><refid>{refid}</refid><descr>CA {refid}</descr>' + (f'<caref>{caref}</caref>' if caref else '') + f'<crt>{crt}</crt></ca>'`
- L70 `config_xml` — `f'<?xml version="1.0"?>\n<pfsense><version>23.3</version>{section}{entries}</pfsense>\n'`
- L87 `dot_exchange` — setup, state mutation or control flow in the grouped walk above.
- L115 `open_dot` — `await asyncio.wait_for(asyncio.open_connection(*server, ssl=context, server_hostname='localhost', local_addr=(source, 0)), WATCHDOG)`

### frontend_constants.py

- L60 `LogFeed.__init__` — `super().__init__()`
- L64 `LogFeed.append` — `self._cond`
- L69 `LogFeed.wait_for` — `self._cond`

### frontend_helpers.py

- L30 `build_query` — `dnswire.encode(message)`
- L45 `_bind_strict` — `bound`
- L58 `serve_plain` — `await frontend.serve_listeners(_bind_strict(listen, port, udp=True))`
- L63 `serve_dot` — `await frontend.serve_listeners(_bind_strict(listen, port, udp=False), context)`
- L87 `_upstream_reply` — `dnswire.encode(dnswire.Message(query.id, flags, query.questions, answers, authority, additional))`
- L107 `FakeUnbound.__init__` — setup, state mutation or control flow in the grouped walk above.
- L112 `FakeUnbound.answer` — `self.queries.append(wire) / dnswire.encode(reply)`
- L124 `FakeUnbound.__call__` — `self.answer(wire)`
- L135 `FakeAuthoritative.__init__` — `self.sock.bind(('127.0.0.1', 0)) / self._thread.start()`
- L146 `FakeAuthoritative._serve` — `selectors.DefaultSelector()`
- L163 `FakeAuthoritative.close` — `self._wake_write.send(b'x') / self._thread.join()`
- L173 `split_proxy_header` — `(data[:PROXY_FIXED + length], data[PROXY_FIXED + length:])`
- L182 `FakeProxyUpstream.__init__` — setup, state mutation or control flow in the grouped walk above.
- L190 `FakeProxyUpstream.__aenter__` — `self`
- L198 `FakeProxyUpstream.__aexit__` — `self._tcp is not None and self._udp is not None`
- L204 `FakeProxyUpstream._tcp_client` — setup, state mutation or control flow in the grouped walk above.
- L221 `_UdpUpstream.__init__` — setup, state mutation or control flow in the grouped walk above.
- L225 `_UdpUpstream.connection_made` — setup, state mutation or control flow in the grouped walk above.
- L228 `_UdpUpstream.datagram_received` — `self.owner.headers.append(header)`
- L236 `_OneReply.__init__` — setup, state mutation or control flow in the grouped walk above.
- L239 `_OneReply.datagram_received` — setup, state mutation or control flow in the grouped walk above.
- L244 `udp_exchange` — setup, state mutation or control flow in the grouped walk above.
- L260 `tcp_exchange` — setup, state mutation or control flow in the grouped walk above.
- L275 `udp_concurrent` — setup, state mutation or control flow in the grouped walk above.
- L295 `tcp_concurrent` — setup, state mutation or control flow in the grouped walk above.
- L305 `tcp_concurrent.read_reply` — `await reader.readexactly(size)`
- L321 `running_proxy` — `watchdog.start()`

### hang_guard.py

- L19 `hang_guard` — `signal.setitimer(signal.ITIMER_REAL, seconds)`
- L22 `hang_guard.on_alarm` — setup, state mutation or control flow in the grouped walk above.

### test_connection_limits.py

- L36 `WatchedFrontend.__init__` — `super().__init__(*args, **kwargs)`
- L40 `WatchedFrontend._tcp_client` — setup, state mutation or control flow in the grouped walk above.
- L53 `Listener.start` — `server`
- L60 `Listener.connect` — `await asyncio.wait_for(asyncio.open_connection(*server), WATCHDOG)`
- L66 `_listener` — `trust.write_bytes(crt) / Listener(tls, trust, pfsense_dot.server_context(pfsense_dot.DotSettings(853, crt, key)))`
- L74 `listener` — `_listener(request.param, tmp_path, certificate)`
- L79 `dot_listener` — `_listener(True, tmp_path, certificate)`
- L83 `_framed` — `struct.pack('!H', len(wire)) + wire`
- L87 `_ask` — `writer.write(_framed(build_query(name, qid=qid))) / await writer.drain()`
- L95 `_until_closed` — `sent`
- L108 `_served` — `(reply.id, reply.rcode) == (qid, 0)`
- L116 `_slot_freed` — setup, state mutation or control flow in the grouped walk above.
- L124 `_handshake_outcome` — `writer.close() / 'completed a TLS session'`
- L134 `_hello_answer` — setup, state mutation or control flow in the grouped walk above.
- L150 `_turned_away` — `await _slot_freed(frontend) / sent`
- L175 `_tracebacks_logged` — `records + [line for line in stderr.splitlines() if TRACEBACK_HEADER in line]`
- L181 `_overload_lines` — `[str(line) for line in warnings if 'TCP client limit' in str(line)]`
- L188 `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working` — `turned_away == [b'', b''] / upstream_connections == 2`
- L194 `test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working.scenario` — setup, state mutation or control flow in the grouped walk above.
- L221 `test_a_new_overload_after_the_clients_drained_is_logged_again` — `asyncio.run(scenario()) == [1, 2]`
- L227 `test_a_new_overload_after_the_clients_drained_is_logged_again.scenario` — setup, state mutation or control flow in the grouped walk above.
- L245 `test_the_default_idle_timeout_is_30_seconds` — `pfb_dns_proxy.TCP_IDLE_TIMEOUT == 30.0`
- L250 `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout` — `(over_cap, silent_sent) == (b'', b'') / reply == (5, 0)`
- L255 `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout.scenario` — setup, state mutation or control flow in the grouped walk above.
- L274 `test_the_tcp_cap_does_not_limit_udp` — `(reply.id, reply.rcode, len(reply.answers)) == (6, 0, 1)`
- L275 `test_the_tcp_cap_does_not_limit_udp.scenario` — setup, state mutation or control flow in the grouped walk above.
- L290 `_ResetBeforeTheHandlerRan.__init__` — setup, state mutation or control flow in the grouped walk above.
- L293 `_ResetBeforeTheHandlerRan.get_extra_info` — `default`
- L296 `_ResetBeforeTheHandlerRan.close` — setup, state mutation or control flow in the grouped walk above.
- L300 `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot` — `[writer.closed for writer in writers] == [True, True, True] / frontend._clients == set()`
- L304 `test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot.scenario` — setup, state mutation or control flow in the grouped walk above.
- L316 `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes` — `asyncio.run(scenario()) == ('refused during the handshake', b'', 2)`
- L321 `test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes.scenario` — setup, state mutation or control flow in the grouped walk above.
- L338 `test_a_dot_client_still_in_its_handshake_holds_a_slot` — `asyncio.run(scenario()) == 'refused during the handshake'`
- L339 `test_a_dot_client_still_in_its_handshake_holds_a_slot.scenario` — setup, state mutation or control flow in the grouped walk above.
- L356 `test_the_default_handshake_deadline_is_10_seconds` — `pfb_dns_proxy.TLS_HANDSHAKE_TIMEOUT == 10.0`
- L360 `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed` — `asyncio.run(scenario()) == (b'', (5, 0))`
- L365 `test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed.scenario` — setup, state mutation or control flow in the grouped walk above.
- L381 `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served` — `sent == b'' or sent[0] == 21 / dnswire.parse(reply).id == 8`
- L392 `test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served.scenario` — setup, state mutation or control flow in the grouped walk above.
- L415 `_a_real_traceback` — setup, state mutation or control flow in the grouped walk above.
- L423 `test_the_traceback_predicate_flags_a_log_that_has_one` — `TRACEBACK_HEADER in text / _tracebacks_logged(caplog, capfd.readouterr().err) != []`
- L441 `test_the_traceback_predicate_passes_a_log_without_one` — `_tracebacks_logged(caplog, capfd.readouterr().err) == []`

### test_dnswire.py

- L15 `_hdr` — `struct.pack('!HHHHHH', qid, flags, qd, an, ns, ar)`
- L19 `_rr` — `owner + struct.pack('!HHIH', rtype, IN, ttl, len(rdata)) + rdata`
- L23 `_response` — `dnswire.encode(message)`
- L44 `test_encode_query_matches_hand_built_bytes` — `dnswire.encode(message) == _hdr(1, flags=256) + WWW + b'\x00\x01\x00\x01'`
- L49 `test_parse_hand_built_query` — `(message.id, message.flags, message.rcode, message.opcode) == (43981, 256, 0, 0) / message.questions == [Question('www.example.com.', dnswire.TYPE_AAAA, IN)]`
- L56 `test_response_round_trips_and_compresses_owner_names` — `wire.count(b'\xc0\x0c') == 4 / b'\xc0\x10' in wire`
- L75 `test_parse_expands_compression_pointers_inside_rdata` — `[rr.rdata for rr in message.answers] == [b'\x03www\x07example\x00', struct.pack('!H', 10) + b'\x04mail\x07example\x00', b'\x02ns\x07example\x00\x05admin\x07example\x00' + struct.pack('!IIIII', 1, 2, 3, 4, 5)]`
- L89 `test_parse_keeps_rdata_of_types_that_may_not_be_compressed` — `message.answers[0].rdata == srv`
- L95 `test_parse_ignores_bytes_after_the_last_record` — `len(message.questions) == 1`
- L100 `test_names_round_trip_escaped_labels` — `dnswire.encode_name('a\\.b.example.') == wire / message.questions[0].name == 'a\\.b.example.'`
- L109 `test_opt_record_marks_edns_and_carries_the_do_bit` — `(opt.name, opt.rtype, opt.rclass, opt.ttl, opt.rdata) == ('.', dnswire.TYPE_OPT, 1232, 32768, b'') / dnswire.parse(wire).additional == [opt]`
- L133 `test_rr_from_text_builds_the_wire_rdata` — `(rr.name, rr.rtype, rr.rclass, rr.rdata) == (text.split()[0], rtype, IN, rdata) / rr.ttl == int(text.split()[1])`
- L153 `test_rr_from_text_rejects_what_it_cannot_encode` — `pytest.raises(ValueError)`
- L162 `test_every_truncation_of_a_valid_response_is_rejected` — `pytest.raises(WireError)`
- L167 `test_pointer_to_itself_is_rejected` — `pytest.raises(WireError, match='backwards')`
- L172 `test_forward_pointer_is_rejected` — `pytest.raises(WireError, match='backwards')`
- L177 `test_two_pointers_aimed_at_each_other_are_rejected` — `pytest.raises(WireError)`
- L184 `test_truncated_pointer_is_rejected` — `pytest.raises(WireError)`
- L190 `test_label_longer_than_63_or_reserved_type_is_rejected` — `pytest.raises(WireError, match='reserved')`
- L197 `test_encoding_a_label_longer_than_63_is_rejected` — `pytest.raises(ValueError, match='label')`
- L202 `test_name_of_255_octets_is_accepted_and_256_is_not` — `dnswire.parse(_hdr(1) + longest + b'\x00\x01\x00\x01').questions[0].name == 'a.' * 127 / pytest.raises(WireError, match='255')`
- L211 `test_empty_label_in_the_middle_of_a_name_is_rejected` — `pytest.raises(ValueError)`
- L216 `test_question_count_zero_parses_to_no_questions` — `message.questions == []`
- L221 `test_header_counts_larger_than_the_packet_are_rejected_before_parsing` — `pytest.raises(WireError, match='count')`
- L226 `test_header_shorter_than_twelve_bytes_is_rejected` — `pytest.raises(WireError, match='header')`
- L231 `test_rdlength_beyond_the_packet_is_rejected` — `pytest.raises(WireError, match='rdata')`
- L237 `test_name_inside_rdata_that_runs_past_rdlength_is_rejected` — `pytest.raises(WireError, match='rdata')`

### test_dot.py

- L47 `_write_config` — `path.write_text(config_xml(entries=entries, **kwargs), encoding='utf-8') / path`
- L59 `test_enabled_resolver_gives_its_port_certificate_and_key` — `(settings.port, settings.chain_pem, settings.key_pem) == (8853, CRT, KEY)`
- L68 `test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port` — `pfsense_dot.read_settings(_write_config(tmp_path, tlsport=tlsport)).port == expected`
- L74 `test_the_ca_chain_follows_the_certificate_as_unbound_is_given_it` — `settings.chain_pem == b'\n'.join([CRT, CA1, CA2])`
- L84 `test_a_ca_chain_that_loops_or_breaks_ends_instead_of_hanging` — `pfsense_dot.read_settings(_write_config(tmp_path, entries=looping)).chain_pem == b'\n'.join([CRT, CA1]) / pfsense_dot.read_settings(_write_config(tmp_path, entries=broken)).chain_pem == CRT`
- L116 `test_a_resolver_that_cannot_serve_dot_is_a_clear_error` — `pytest.raises(pfsense_dot.DotConfigError, match=message) / str(path) in str(error.value)`
- L126 `test_the_resolvers_own_dot_switch_does_not_decide_whether_dot_is_served` — `'<enablessl' not in without_switch.read_text(encoding='utf-8') / '<enablessl' in with_switch.read_text(encoding='utf-8')`
- L140 `test_a_missing_or_malformed_config_is_a_clear_error` — `pytest.raises(pfsense_dot.DotConfigError, match=re.escape(str(tmp_path / 'absent.xml'))) / pytest.raises(pfsense_dot.DotConfigError, match='not well-formed XML')`
- L152 `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it` — `seen == [(448, 384, 384)] / [p.exists() for p in paths] == [False, False] and (not paths[0].parent.exists())`
- L159 `test_the_context_is_loaded_from_private_files_that_do_not_outlive_it.spy` — `paths.extend([cert, key]) / seen.append(tuple((stat.S_IMODE(os.stat(p).st_mode) for p in (cert.parent, cert, key))))`
- L173 `test_a_certificate_that_does_not_load_is_a_clear_error` — `pytest.raises(pfsense_dot.DotConfigError, match='cannot load') / pytest.raises(pfsense_dot.DotConfigError, match='cannot load')`
- L183 `test_the_temporary_key_files_are_gone_after_a_failed_load` — `pytest.raises(pfsense_dot.DotConfigError) / [[name.startswith('pfb-dot-') for name in names] for names in during_load] == [[True]]`
- L199 `test_the_temporary_key_files_are_gone_after_a_failed_load.refuse` — setup, state mutation or control flow in the grouped walk above.
- L202 `test_the_temporary_key_files_are_gone_after_a_failed_load.spy` — `during_load.append(sorted((path.name for path in scratch.iterdir()))) / real(self, certfile, keyfile, password if password is not None else refuse)`
- L216 `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address` — `dot == ('127.0.0.1', port) and plain[1] != port / [(rr.name, rr.rtype, rr.rdata) for rr in dnswire.parse(blocked).answers] == [(BLOCKED, 1, VIP4)]`
- L230 `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address.boot_without_log_files` — `monkeypatch.setattr(module, 'pfb_log', lambda name, line: None) / module`
- L237 `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address.scenario` — setup, state mutation or control flow in the grouped walk above.
- L268 `test_tls_1_2_and_1_3_clients_are_both_served` — `(dnswire.parse(reply).rcode, version) == (0, negotiated)`
- L275 `test_tls_1_2_and_1_3_clients_are_both_served.scenario` — setup, state mutation or control flow in the grouped walk above.
- L293 `test_cli_dot_options_default_to_off_and_pfsenses_config_path` — `(args.dot, args.pfsense_config) == (False, '/cf/conf/config.xml') / (args.dot, args.pfsense_config) == (True, '/tmp/c.xml')`
- L300 `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving` — `b'ENCRYPTED' in key / subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, start_new_session=True)`

### test_frontend_e2e.py

- L49 `_resolve` — `asyncio.run(frontend.resolve(wire, client, forward))`
- L54 `_answers` — `[(rr.name, rr.rtype, rr.rdata) for rr in reply.answers]`
- L58 `_log_rows` — `[next(csv.reader([line])) for log, line in booted.log if log.endswith(name)]`
- L65 `test_blocked_name_gets_the_block_answer_and_never_reaches_unbound` — `(reply.id, reply.rcode, reply.flags & (dnswire.QR | dnswire.RD | dnswire.RA)) == (48879, 0, dnswire.QR | dnswire.RD | dnswire.RA) / reply.questions == dnswire.parse(query).questions`
- L79 `test_blocked_aaaa_gets_the_ipv6_block_address` — `[(rr.rtype, rr.rdata) for rr in reply.answers] == [(dnswire.TYPE_AAAA, ipaddress.IPv6Address(DNSBL_IPV6).packed)]`
- L86 `test_blocked_type_without_an_address_gets_nodata_with_soa` — `(reply.rcode, reply.answers) == (0, []) / [(rr.name, rr.rtype) for rr in reply.authority] == [(BLOCKED, dnswire.TYPE_SOA)]`
- L95 `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` — `reply.flags & dnswire.RD == 0 / reply.questions[0].name == 'BlOcKeD.ExAmPlE.'`
- L104 `test_block_is_logged_with_the_feed_and_the_client_address` — `(row[0], row[2], row[3], row[-1]) == ('DNSBL-python', 'blocked.example', CLIENT, 'A') / 'TestFeed' in row and 'TestGroup' in row`
- L111 `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback` — `(reply.rcode, reply.answers, [rr.rtype for rr in reply.authority]) == (0, [], [dnswire.TYPE_SOA]) / unbound.queries == []`
- L115 `test_noaaaa_answer_is_nodata_and_fires_the_reply_callback.spy` — `calls.append((rep, rcode, kwargs['repinfo'].addr)) / real(qinfo, qstate, rep, rcode, edns, opts, region, **kwargs)`
- L127 `test_python_control_txt_answer_round_trips_through_the_codec` — `(name, rtype, rdata) == ('python_control_fail.', dnswire.TYPE_TXT, bytes([len(text)]) + text.encode())`
- L139 `test_allowed_name_is_forwarded_and_the_reply_relayed_byte_for_byte` — `unbound.queries == [query] / reply == FakeUnbound(ZONE).answer(query)`
- L149 `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ` — `_resolve(booted, build_query(ALLOWED, qid=3084, edns=True), forward) == upstream_reply`
- L163 `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ.forward` — `upstream_reply`
- L169 `test_forwarded_reply_is_logged_against_the_client_not_the_proxy` — `'allowed.example' in row and CLIENT in row and ('192.0.2.77' in row) / '127.0.0.1' not in row`
- L176 `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` — `unbound.queries == [query] / reply != FakeUnbound(ZONE).answer(query)`
- L187 `test_cname_chain_to_an_allowed_name_is_relayed_unchanged` — `_resolve(booted, query, FakeUnbound(ZONE)) == FakeUnbound(ZONE).answer(query)`
- L192 `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound` — `_resolve(booted, notify, forward) == b'canned' / seen == [notify]`
- L195 `test_non_query_opcode_bypasses_the_module_and_goes_to_unbound.forward` — `seen.append(wire) / b'canned'`
- L208 `test_header_only_query_without_a_question_gets_formerr` — `(reply.id, reply.rcode, reply.flags & dnswire.QR) == (16962, 1, dnswire.QR)`
- L214 `test_query_with_a_broken_question_gets_formerr` — `dnswire.parse(_resolve(booted, wire, FakeUnbound(ZONE)) or b'').rcode == 1`
- L219 `test_packets_that_are_not_queries_are_dropped` — `_resolve(booted, response, unbound) is None / _resolve(booted, b'\x124\x01', unbound) is None`
- L227 `test_unbound_not_answering_gives_servfail` — `(reply.id, reply.rcode, reply.questions) == (2827, 2, dnswire.parse(query).questions)`
- L228 `test_unbound_not_answering_gives_servfail.silent` — `None`
- L236 `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused` — `_resolve(booted, build_query(ALLOWED), forward) == refused / 'Refused' in row and CLIENT in row`
- L240 `test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused.forward` — `refused`
- L248 `test_unparseable_unbound_reply_gives_servfail` — `dnswire.parse(_resolve(booted, build_query(ALLOWED), garbage) or b'').rcode == 2`
- L249 `test_unparseable_unbound_reply_gives_servfail.garbage` — `b'\x00\x01'`
- L255 `test_module_exception_gives_servfail` — `dnswire.parse(_resolve(booted, build_query(ALLOWED), unbound) or b'').rcode == 2 / unbound.queries == []`
- L256 `test_module_exception_gives_servfail.explode` — setup, state mutation or control flow in the grouped walk above.
- L265 `test_module_error_state_gives_servfail` — `dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2`
- L266 `test_module_error_state_gives_servfail.fail` — `True`
- L274 `test_restart_next_without_a_planted_cname_referral_gives_servfail` — `dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2`
- L277 `test_restart_next_without_a_planted_cname_referral_gives_servfail.restart` — `True`
- L285 `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records` — `(reply.rcode, reply.answers, reply.authority) == (3, [], [])`
- L290 `test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records.nxdomain_block` — `True`
- L302 `test_finished_without_any_message_is_servfail` — `dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2`
- L303 `test_finished_without_any_message_is_servfail.finish_empty` — `True`
- L311 `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback` — `kinds == ['reply_servfail']`
- L316 `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder` — `record`
- L317 `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder.record` — `kinds.append(kind) / True`
- L326 `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.silent` — `None`
- L346 `test_proxy_endpoints_share_one_family_and_drop_scope_ids` — `pfb_dns_proxy.proxy_endpoints(client, local) == expected`
- L352 `test_shutdown_gives_back_the_stderr_init_standard_replaced` — `sys.stderr is before`
- L367 `test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing` — `getattr(handler, 'stream', None) is sys.__stderr__ / logging.root.handlers == []`
- L384 `test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage` — `pfb_dns_proxy.parse_hostport('127.0.0.1:5353') == ('127.0.0.1', 5353) / pfb_dns_proxy.parse_hostport('[::1]:5353') == ('::1', 5353)`
- L392 `test_cli_defaults_match_the_documented_contract` — `(args.listen, args.port, args.upstream, args.module_dir) == (None, 53, '127.0.0.1:5353', '/var/unbound') / (args.listen, args.port) == (['127.0.0.1', '::1'], 5300)`
- L402 `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header` — `(out.udp_allowed, out.tcp_allowed) == (expected, expected) / out.headers == [proxyv2.header(out.udp_client, out.server, tcp=False), proxyv2.header(out.tcp_client, out.server, tcp=True)]`
- L405 `test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header.scenario` — setup, state mutation or control flow in the grouped walk above.
- L433 `test_tcp_client_connection_reuses_one_upstream_connection_and_header` — `[dnswire.parse(reply).id for reply in replies] == [1, 2] / len(headers) == 1`
- L434 `test_tcp_client_connection_reuses_one_upstream_connection_and_header.scenario` — setup, state mutation or control flow in the grouped walk above.
- L456 `test_udp_query_unanswered_by_unbound_gets_servfail` — `(reply.id, reply.rcode) == (9, 2)`
- L457 `test_udp_query_unanswered_by_unbound_gets_servfail.scenario` — setup, state mutation or control flow in the grouped walk above.
- L470 `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down` — `_answers(dnswire.parse(reply)) == [(BLOCKED, dnswire.TYPE_A, VIP4)] / booted_modules[0] is not before`
- L479 `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down.boot_without_log_files` — `booted_modules.append(module) / monkeypatch.setattr(module, 'pfb_log', lambda name, line: None)`
- L490 `test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down.scenario` — setup, state mutation or control flow in the grouped walk above.

### test_hostile.py

- L41 `_hdr` — `struct.pack('!HHHHHH', qid, flags, qd, an, ns, ar)`
- L45 `_null_rr` — `owner + struct.pack('!HHIH', 10, 1, 0, 0)`
- L49 `_chain_of_questions` — `bytes(out)`
- L60 `_wide_name_questions` — `_hdr(count) + b'\x01a' * 127 + b'\x00' + QTC + (b'\xc0\x0c' + QTC) * (count - 1)`
- L65 `_pointer_chain_rrs` — `bytes(out)`
- L76 `_resolve_timed` — `asyncio.run(scenario())`
- L77 `_resolve_timed.scenario` — `(reply, time.perf_counter() - started)`
- L89 `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds` — `pytest.raises(dnswire.WireError, match='pointer') / time.perf_counter() - started < SLOW`
- L96 `test_a_chain_of_100_compression_pointers_is_still_a_name` — `[rr.name for rr in message.answers] == ['a.'] * 100`
- L106 `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed` — `reply is not None and len(reply) == 12 / (parsed.id, parsed.rcode, parsed.flags & (dnswire.QR | dnswire.RD)) == (43981, 1, dnswire.QR | dnswire.RD)`
- L117 `test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr` — `reply is not None / (len(reply) == 12 and dnswire.parse(reply).rcode == 1) is formerr`
- L130 `test_a_truncated_packet_with_qr_set_is_dropped_not_answered_with_formerr` — `_resolve_timed(booted, truncated_response)[0] is None`
- L139 `_Collector.__init__` — setup, state mutation or control flow in the grouped walk above.
- L142 `_Collector.datagram_received` — `self.replies.append(data)`
- L146 `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line` — `(forwarded, answered) == (4, 4) / [dnswire.parse(reply).rcode for reply in replies] == [2, 2, 2, 2]`
- L152 `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line.scenario` — setup, state mutation or control flow in the grouped walk above.
- L179 `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail` — `dnswire.parse(asyncio.run(scenario())).rcode == 2 / errors == [] and len(warnings) == 1`
- L188 `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.out_of_descriptors` — `await real(self, factory, *args, **kwargs)`
- L193 `test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.scenario` — `monkeypatch.setattr(asyncio.BaseEventLoop, 'create_datagram_endpoint', out_of_descriptors)`
- L209 `test_a_tcp_client_that_stops_reading_loses_its_connection` — `monkeypatch.setattr(pfb_dns_proxy, 'TCP_IDLE_TIMEOUT', 0.2) / asyncio.run(scenario())`
- L213 `test_a_tcp_client_that_stops_reading_loses_its_connection.drain_that_never_finishes_on_the_server_side` — `await real_drain(self)`
- L220 `test_a_tcp_client_that_stops_reading_loses_its_connection.scenario` — `monkeypatch.setattr(asyncio.StreamWriter, 'drain', drain_that_never_finishes_on_the_server_side)`
- L243 `test_a_hung_test_is_failed_by_the_alarm_instead_of_stalling_the_run` — `run.returncode == 1 and 'test exceeded 1 s' in run.stdout`
- L265 `_AnswersOnceThenCloses._tcp_client` — setup, state mutation or control flow in the grouped walk above.
- L279 `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once` — `[(dnswire.parse(r).id, dnswire.parse(r).rcode, len(dnswire.parse(r).answers)) for r in replies] == [(1, 0, 1), (2, 0, 1)] / connections == 2`
- L280 `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once.scenario` — setup, state mutation or control flow in the grouped walk above.
- L306 `test_the_question_class_reaches_the_module` — `seen[0] == 3`
- L310 `test_the_question_class_reaches_the_module.spy` — `seen.append(qstate.qinfo.qclass) / real(id, event, qstate, qdata)`
- L320 `test_a_name_first_written_beyond_the_14_bit_pointer_range_is_never_a_pointer_target` — `len(wire) > 16384 + 40 / [rr.name for rr in dnswire.parse(wire).answers] == ['a.example.', 'x.late.example.', 'y.late.example.']`
- L336 `_ScriptedUnbound.__init__` — setup, state mutation or control flow in the grouped walk above.
- L340 `_ScriptedUnbound.connection_made` — setup, state mutation or control flow in the grouped walk above.
- L343 `_ScriptedUnbound.datagram_received` — `self.transport is not None`
- L349 `_reply_for` — `dnswire.encode(dnswire.Message(qid, flags, query.questions, [dnswire.rr_from_text(f'{ALLOWED} 300 IN A {address}')]))`
- L356 `_asked_over_udp` — `dnswire.parse(asyncio.run(scenario()))`
- L359 `_asked_over_udp.scenario` — setup, state mutation or control flow in the grouped walk above.
- L374 `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives` — `(reply.id, reply.rcode) == (4660, 0) / [rr.rdata for rr in reply.answers] == [bytes([192, 0, 2, 77])]`
- L377 `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives.script` — `[forged, b'', b'\x12', _reply_for(query, query.id, GENUINE)]`
- L387 `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout` — `(reply.id, reply.rcode, reply.answers) == (4660, 2, [])`
- L390 `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout.script` — `[forged[kind]]`

### test_integration_unbound.py

- L71 `_conf` — `f'server:\n    verbosity: 1\n    interface: 127.0.0.1@{port}\n    proxy-protocol-port: {port}\n    do-ip6: no\n    do-not-query-localhost: no\n    chroot: ""\n    username: ""\n    pidfile: ""\n    do-daemonize: no\n    `
- L104 `LogTail.__init__` — `self._thread.start()`
- L116 `LogTail._pump` — `self._proc.stdout is not None`
- L123 `LogTail.mark` — `self._cond`
- L127 `LogTail.wait_for` — `self._cond`
- L134 `LogTail.close` — `self._proc.kill() / self._proc.wait()`
- L140 `_docker` — setup, state mutation or control flow in the grouped walk above.
- L149 `_free_port` — `socket.socket()`
- L156 `RunningUnbound.__init__` — setup, state mutation or control flow in the grouped walk above.
- L168 `RunningUnbound.socket_path` — `self.conf_dir / pfb_dns_proxy.OBSERVER_SOCKET`
- L173 `_run_unbound` — `(conf_dir / 'unbound.conf').write_text(_conf(port, authoritative.port, observer=observer), encoding='utf-8')`
- L207 `unbound` — `(yield from _run_unbound(tmp_path_factory, observer=False))`
- L213 `observed_unbound` — `(yield from _run_unbound(tmp_path_factory, observer=True))`
- L222 `slow_authoritative` — setup, state mutation or control flow in the grouped walk above.
- L230 `_through_frontend` — `asyncio.run(main())`
- L233 `_through_frontend.main` — setup, state mutation or control flow in the grouped walk above.
- L246 `_answers` — `[(rr.name, rr.rtype, rr.rdata) for rr in dnswire.parse(wire).answers]`
- L250 `_dnsbl_rows` — `[next(csv.reader([line])) for name, line in booted.log if name.endswith('dnsbl.log')]`
- L254 `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it` — `_answers(blocked) == [(BLOCKED, dnswire.TYPE_A, VIP4)] / _answers(allowed) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))]`
- L259 `test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it.scenario` — `(blocked, allowed)`
- L272 `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client` — `any((f'{ALLOWED_CLIENT} {ALLOWED} A IN' in line for line in logged))`
- L277 `test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client.scenario` — `(udp, tcp)`
- L291 `test_client_in_a_refused_subnet_gets_refused_through_the_proxy` — `[dnswire.parse(reply).rcode for reply in (udp, tcp)] == [5, 5] / [dnswire.parse(reply).answers for reply in (udp, tcp)] == [[], []]`
- L292 `test_client_in_a_refused_subnet_gets_refused_through_the_proxy.scenario` — `(udp, tcp)`
- L302 `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer` — `_answers(reply) == [('alias.example.', dnswire.TYPE_A, VIP4)] / (row[0], row[2], row[3]) == ('DNSBL-python', 'alias.example', ALLOWED_CLIENT)`
- L305 `test_cname_chain_reaching_a_blocked_name_gets_the_block_answer.scenario` — `(await udp_exchange(server, build_query('alias.example.'), source=ALLOWED_CLIENT))[0]`
- L315 `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address` — `_answers(reply) == [('duck.example.', dnswire.TYPE_CNAME, dnswire.encode_name('safe.duck.example.')), ('safe.duck.example.', dnswire.TYPE_A, bytes([192, 0, 2, 88]))] / any((f'{ALLOWED_CLIENT} duck.example. A IN' in line `
- L320 `test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address.scenario` — `(await udp_exchange(server, build_query('duck.example.'), source=ALLOWED_CLIENT))[0]`
- L340 `test_safesearch_target_without_an_address_gets_the_modules_baked_address` — `_answers(reply) == [(name, dnswire.TYPE_A, bytes((int(octet) for octet in baked.split('.'))))]`
- L345 `test_safesearch_target_without_an_address_gets_the_modules_baked_address.scenario` — `(await tcp_exchange(server, build_query(name), source=ALLOWED_CLIENT_TCP))[0]`
- L353 `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client` — `_answers(blocked) == [(BLOCKED, dnswire.TYPE_A, VIP4)] / _answers(allowed) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))]`
- L364 `test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client.main` — setup, state mutation or control flow in the grouped walk above.
- L389 `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client` — `any((f'{ALLOWED_CLIENT} {BLOCKED} A IN' in line for line in logged)) / not any((f'127.0.0.1 {BLOCKED}' in line for line in logged))`
- L394 `test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client.main` — setup, state mutation or control flow in the grouped walk above.
- L412 `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client` — `_answers(asyncio.run(main())) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))] / not any((f'127.0.0.1 {BLOCKED}' in line for line in logged))`
- L423 `test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client.main` — setup, state mutation or control flow in the grouped walk above.
- L436 `test_the_real_process_starts_with_no_pfb_unbound_py_and_forwards_to_a_real_unbound` — `running_proxy(argv, cwd=tmp_path) / _answers(reply) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))]`
- L453 `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer` — `[(row[2], row[3]) for row in _dnsbl_rows(gp_booted)] == [(n.rstrip('.'), FILTERED_CLIENT) for n in names]`
- L466 `test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer.scenario` — `[await exchange(server, [(client, build_query(name)) for client in clients]) for name in names]`
- L551 `_fresh` — `f'{prefix}-{uuid.uuid4().hex[:10]}.example.'`
- L556 `_upstream_blocks` — `[(r[5], r[7], r[8], r[3], r[10]) for r in rows if r[5] == 'Upstream_Block' and r[2] == name.rstrip('.')]`
- L562 `_logged_through` — `await asyncio.to_thread(booted.log.wait_for, lambda _log: bool(_upstream_blocks(booted, name)))`
- L570 `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound` — `set(rows) == {('Upstream_Block', label, feed, ALLOWED_CLIENT, 'A')} / signature.retried or len(rows) == 1`
- L577 `test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound.scenario` — `await udp_exchange(server, build_query(name, edns=edns), source=ALLOWED_CLIENT) / await udp_exchange(server, build_query(sentinel), source=ALLOWED_CLIENT)`
- L593 `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp` — `_upstream_blocks(fwd_booted, udp_name) == [(*block, ALLOWED_CLIENT, 'A')] / _upstream_blocks(fwd_booted, tcp_name) == [(*block, ALLOWED_CLIENT_TCP, 'A')]`
- L601 `test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp.scenario` — `await udp_exchange(server, build_query(udp_name), source=ALLOWED_CLIENT) / await tcp_exchange(server, build_query(tcp_name), source=ALLOWED_CLIENT_TCP)`
- L613 `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers` — `(fetched, asked_upstream()) == (1, 1) / _upstream_blocks(fwd_booted, name) == [('Upstream_Block', 'EDE15 (Blocked)', 'Blocked', ALLOWED_CLIENT, 'A')]`
- L622 `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers.asked_upstream` — `[dnswire.parse(wire).questions[0].name.lower() for wire in upstream.queries].count(name)`
- L625 `test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers.scenario` — `await udp_exchange(server, build_query(name), source=ALLOWED_CLIENT) / await udp_exchange(server, build_query(name), source=ALLOWED_CLIENT_TCP)`
- L638 `_ede_codes` — `codes`
- L655 `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists` — `(reply.rcode, bool(reply.flags & dnswire.RA), bool(reply.flags & dnswire.AA), _ede_codes(reply)) == (NXDOMAIN, True, False, [])`
- L664 `test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists.scenario` — `(await udp_exchange(server, build_query(name, edns=True), source=ALLOWED_CLIENT))[0]`

### test_listen_errors.py

- L38 `busy_port` — `socket.create_server(('127.0.0.2', 0))`
- L45 `no_boot` — `monkeypatch.setattr(pfb_dns_proxy, 'boot', lambda *_: pytest.fail('the module must not boot'))`
- L51 `quiet_boot` — `monkeypatch.chdir(module_dir) / monkeypatch.setattr(sys, 'stderr', sys.stderr)`
- L55 `quiet_boot.boot_without_log_files` — `monkeypatch.setattr(module, 'pfb_log', lambda name, line: None) / module`
- L65 `_serve` — `asyncio.run(scenario())`
- L69 `_serve.scenario` — setup, state mutation or control flow in the grouped walk above.
- L89 `_skip_lines` — `[line for line in stderr.splitlines() if 'cannot listen' in line]`
- L93 `_dot_config` — `config.write_text(config_xml(tlsport=tls_port, entries=cert_element(REFID, b64(crt), b64(key))), encoding='utf-8') / config`
- L107 `test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served` — `bound == [('127.0.0.1', busy_port)] / answers == [DNSBL_VIP4]`
- L126 `test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list` — `bound == [('127.0.0.1', busy_port)] / _skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.2', port=busy_port, reason=IN_USE)]`
- L137 `test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served` — `socket.create_server(('127.0.0.2', 0)) / [address for address in bound if address[1] == tls_port] == [('127.0.0.1', tls_port)]`
- L156 `test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners` — `socket.create_server(('127.0.0.1', 0)) / [port for _, port in bound if port == tls_port] == []`
- L180 `test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving` — `len(bound) == 1 and answers == [DNSBL_VIP4] / line.startswith(DOT_OFF + str(config)) and reason in line`
- L201 `test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting` — `pfb_dns_proxy.main(argv) == 1 / capfd.readouterr().err.splitlines() == [SKIPPED.format(host='127.0.0.2', port=busy_port, reason=IN_USE), SKIPPED.format(host='203.0.113.9', port=busy_port, reason=NOT_ON_THIS_BOX), NONE_BO`
- L215 `test_the_real_process_exits_1_with_one_line_per_address_when_none_can_be_bound` — `(run.returncode, run.stdout, run.stderr.splitlines()) == (1, '', expected)`

### test_no_module.py

- L53 `_resolve` — `asyncio.run(frontend.resolve(wire, CLIENT, forward))`
- L58 `_framed` — `struct.pack('!H', len(wire)) + wire`
- L63 `_Collector.__init__` — setup, state mutation or control flow in the grouped walk above.
- L66 `_Collector.datagram_received` — `self.replies.append(data)`
- L74 `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module` — `asked.queries == [] / _resolve(None, wire, forward) == b'not even a DNS message'`
- L84 `test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module.forward` — `seen.append(sent) / b'not even a DNS message'`
- L93 `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it` — `(reply.id, reply.rcode, reply.questions) == (2827, 2, dnswire.parse(query).questions) / capfd.readouterr().err == 'pfb_dns_proxy warning: no reply from Unbound for allowed.example. A\n'`
- L96 `test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it.silent` — `None`
- L105 `test_a_query_without_a_question_gets_formerr_and_never_reaches_unbound` — `(reply.id, reply.rcode, reply.flags & dnswire.QR) == (16962, 1, dnswire.QR) / asked.queries == []`
- L113 `test_a_response_packet_is_dropped_and_never_reaches_unbound` — `_resolve(None, response, asked) is None / asked.queries == []`
- L123 `test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header` — `(out.udp, out.tcp) == (expected, expected) / [(rr.rtype, rr.rdata) for rr in dnswire.parse(out.udp).answers] == [(dnswire.TYPE_A, BLOCKED_ADDRESS)]`
- L126 `test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header.scenario` — setup, state mutation or control flow in the grouped walk above.
- L150 `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header` — `reply == FakeUnbound(ZONE).answer(query) / headers == [proxyv2.header(client, server, tcp=True)]`
- L159 `test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header.scenario` — setup, state mutation or control flow in the grouped walk above.
- L175 `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module` — `asyncio.run(scenario()) == (b'', 1)`
- L176 `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module.scenario` — setup, state mutation or control flow in the grouped walk above.
- L200 `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module` — `asyncio.run(scenario()) == (1, [])`
- L201 `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module.scenario` — `monkeypatch.setattr(shim, 'log_warn', lambda _msg: dropped.set())`
- L226 `test_no_module_is_off_unless_asked_for` — `pfb_dns_proxy.parse_args([]).no_module is False / pfb_dns_proxy.parse_args(['--no-module']).no_module is True`
- L232 `boots` — `monkeypatch.chdir(module_dir) / monkeypatch.setattr(sys, 'stderr', sys.stderr)`
- L237 `boots.boot_without_log_files` — `booted_from.append(directory) / monkeypatch.setattr(module, 'pfb_log', lambda name, line: None)`
- L249 `_serve_and_ask` — `asyncio.run(scenario())`
- L253 `_serve_and_ask.scenario` — setup, state mutation or control flow in the grouped walk above.
- L283 `test_the_module_boots_and_the_observer_socket_exists_only_with_a_module` — `boots == ([str(module_dir)] if booted_from_module_dir else []) / (observed, asked, [rr.rdata for rr in dnswire.parse(reply).answers]) == (observer, forwarded, [answer])`
- L298 `test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir` — `[rr.rdata for rr in dnswire.parse(reply).answers] == [BLOCKED_ADDRESS] / (observer, forwarded) == (False, 1)`
- L310 `test_the_real_process_starts_with_no_module_dir_forwards_and_stops_cleanly_on_sigterm` — `running_proxy(argv, cwd=tmp_path) / (reply.id, reply.rcode) == (13589, 2)`

### test_privilege_drop.py

- L39 `test_user_defaults_to_no_drop` — `pfb_dns_proxy.parse_args([]).user is None / pfb_dns_proxy.parse_args(['--user', 'unbound']).user == 'unbound'`
- L48 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one` — `events == [('tls-context',), ('bind', '127.0.0.1'), ('bind', '127.0.0.1'), ('setgroups', []), ('setgid', root.pw_gid), ('setuid', root.pw_uid), *([] if no_module else [('boot',)])]`
- L62 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy` — `wrapper`
- L63 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy.wrapper` — `events.append((name, *args[:1]) if name == 'bind' else (name,)) / real(*args, **kwargs)`
- L69 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.record` — `lambda value: events.append((name, value))`
- L74 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.boot_without_log_files` — `events.append(('boot',)) / monkeypatch.setattr(module, 'pfb_log', lambda name, line: None)`
- L89 `test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.scenario` — setup, state mutation or control flow in the grouped walk above.
- L121 `test_an_unknown_or_empty_user_exits_1_before_anything_is_bound` — `pfb_dns_proxy.main(['--user', name, '--listen', '127.0.0.1', '--port', '0']) == 1 / capsys.readouterr().err == f'pfb_dns_proxy: unknown user {name!r}\n'`
- L131 `test_an_unknown_or_empty_user_makes_the_real_process_exit_1` — `(run.returncode, run.stdout, run.stderr) == (1, '', f'pfb_dns_proxy: unknown user {name!r}\n')`
- L144 `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots` — `pfb_dns_proxy.main(['--user', 'root', '--listen', '127.0.0.1', '--port', '0']) == 1 / err == "pfb_dns_proxy: cannot switch to user 'root': [Errno 1] Operation not permitted\n"`
- L147 `test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots.refuse` — setup, state mutation or control flow in the grouped walk above.
- L161 `_interpreter_for` — `pytest.fail(f'no Python interpreter that user {user!r} can run was found among {list(candidates)}')`
- L180 `_module_dir_for_any_user` — `directory.chmod(511) / (directory / 'pfb_py_raw').mkdir()`
- L196 `_status_ids` — `fields`
- L208 `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user` — `[rr.rdata for rr in reply.answers] == [bytes(4)] / ids == {'Uid': [account.pw_uid] * 4, 'Gid': [account.pw_gid] * 4, 'Groups': []}`
- L256 `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir` — `running_proxy(argv, interpreter=_interpreter_for(user)) / ids == {'Uid': [account.pw_uid] * 4, 'Gid': [account.pw_gid] * 4, 'Groups': []}`

### test_proxyv2.py

- L17 `test_signature_constant` — `proxyv2.SIGNATURE == SIGNATURE`
- L21 `test_ipv4_udp` — `proxyv2.header(('192.0.2.10', 54321), ('192.0.2.1', 53), tcp=False) == IPV4_UDP`
- L25 `test_ipv4_tcp` — `proxyv2.header(('203.0.113.5', 40000), ('198.51.100.1', 53), tcp=True) == IPV4_TCP`
- L29 `test_ipv6_udp` — `proxyv2.header(('2001:db8::1', 5353), ('2001:db8::53', 53), tcp=False) == IPV6_UDP`
- L33 `test_ipv6_tcp` — `proxyv2.header(('2001:db8::1', 40000), ('2001:db8::53', 53), tcp=True) == IPV6_TCP`
- L37 `test_length_field_counts_everything_after_the_fixed_16_bytes` — `proxyv2.header(('192.0.2.10', 1), ('192.0.2.1', 53), tcp=False)[14:16] == b'\x00\x0c'`
- L43 `test_mixed_address_families_are_rejected` — `pytest.raises(ValueError, match='family')`
- L48 `test_non_address_host_is_rejected` — `pytest.raises(ValueError)`

### test_safesearch.py

- L67 `TargetTroubles.answer` — `reply`
- L74 `TargetTroubles.__call__` — `self.answer(wire)`
- L82 `cache_calls` — `calls`
- L88 `cache_calls.store` — `calls.append(('store', qinfo.qname_str, is_referral)) / True`
- L92 `cache_calls.invalidate` — `calls.append(('invalidate', qinfo.qname_str))`
- L100 `_resolve` — `dnswire.parse(asyncio.run(frontend.resolve(wire, client, forward)) or b'')`
- L105 `_answers` — `[(rr.name, rr.rtype, rr.rdata) for rr in reply.answers]`
- L109 `_asked` — `[(q.name, q.qtype) for wire in unbound.queries for q in dnswire.parse(wire).questions]`
- L119 `test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address` — `(reply.id, reply.rcode, reply.flags & (dnswire.QR | dnswire.RA | dnswire.RD)) == (48879, 0, dnswire.QR | dnswire.RA | dnswire.RD) / [(q.name, q.qtype) for q in reply.questions] == [(DUCK, qtype)]`
- L136 `test_the_www_variant_of_a_safesearch_name_is_redirected_too` — `_answers(reply) == [('www.duck.example.', dnswire.TYPE_CNAME, dnswire.encode_name(TARGET)), (TARGET, 1, TARGET_A)]`
- L144 `test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one` — `unbound.queries[0] == client_wire / (chase.flags & ~dnswire.RD, chase.flags & dnswire.RD) == (0, dnswire.RD)`
- L157 `test_the_chase_has_no_edns_when_the_client_has_none` — `dnswire.parse(unbound.queries[1]).additional == []`
- L163 `_dnssec_ok_bits` — `[bool(rr.ttl & 32768) for rr in dnswire.parse(wire).additional if rr.rtype == dnswire.TYPE_OPT]`
- L173 `test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all` — `_dnssec_ok_bits(unbound.queries[0]) == ([client_do] if client_edns else []) / _dnssec_ok_bits(unbound.queries[1]) == chase`
- L182 `test_other_query_types_for_a_safesearch_name_are_relayed_untouched` — `reply == dnswire.parse(FakeUnbound(ZONE).answer(wire)) / _asked(unbound) == [(DUCK, dnswire.TYPE_TXT)]`
- L190 `test_a_target_the_dnsbl_blocks_gets_the_block_answer_for_the_safesearch_name` — `_answers(reply) == [('trap.example.', dnswire.TYPE_A, VIP4)]`
- L200 `test_a_chase_without_an_address_gets_the_baked_address` — `(reply.rcode, _answers(reply)) == (0, [(name, dnswire.TYPE_A, ipaddress.IPv4Address(baked).packed)]) / len(_asked(unbound)) == 2`
- L213 `test_aaaa_without_an_address_gets_the_baked_v6` — `_answers(reply) == [('nodata.example.', dnswire.TYPE_AAAA, ipaddress.IPv6Address('2001:db8::8').packed)]`
- L218 `test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname` — `(reply.rcode, _answers(reply)) == (0, [('nobaked.example.', dnswire.TYPE_CNAME, dnswire.encode_name('nodata-target.example.'))])`
- L230 `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail` — `_resolve(ss_booted, build_query(DUCK), unbound).rcode == 2 / _asked(unbound) == [(DUCK, dnswire.TYPE_A), (TARGET, dnswire.TYPE_A)]`
- L233 `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail.restart_forever` — `planted.answer.append(f'{qstate.qinfo.qname_str} 3600 IN CNAME {TARGET}') / planted.set_return_msg(qstate)`
- L250 `test_a_restart_with_nothing_planted_is_servfail_without_a_chase` — `_resolve(ss_booted, build_query(name), unbound).rcode == 2 / _asked(unbound) == [(name, dnswire.TYPE_A)]`
- L253 `test_a_restart_with_nothing_planted_is_servfail_without_a_chase.restart` — `True`
- L266 `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query` — `udp_headers == [udp_header, udp_header] / tcp_headers == [proxyv2.header(tcp_client, server, tcp=True)]`
- L267 `test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query.scenario` — setup, state mutation or control flow in the grouped walk above.

### test_unbound_clause_shape.py

- L51 `_our_clause` — `declaration / literals`
- L61 `_sockets` — `found`
- L80 `_unbound` — `check.returncode == 0`
- L108 `_conf_dir` — `(tmp_path / 'unbound.conf').write_text(text, encoding='utf-8') / tmp_path`
- L113 `test_clause_text_is_the_one_the_php_move_pins` — `clause.startswith('server:\n# pfBlockerNG DNS proxy\nport: 5354\n') / clause.endswith('# end pfBlockerNG DNS proxy')`
- L119 `test_without_our_clause_unbound_holds_loopback_53` — `_unbound(_conf_dir(tmp_path, PREAMBLE)) / {('tcp', '127.0.0.1', 53), ('udp', '127.0.0.1', 53), ('tcp', '::1', 53), ('udp', '::1', 53)} <= sockets`
- L128 `test_with_our_clause_unbound_holds_only_loopback_5353_and_5354` — `_unbound(_conf_dir(tmp_path, PREAMBLE + '\n' + _our_clause() + '\n')) / sockets == expected`

### test_unbound_shim.py

- L24 `_names_pfb_unbound_expects_injected` — setup, state mutation or control flow in the grouped walk above.
- L34 `_load_stub` — `spec is not None and spec.loader is not None`
- L43 `_clean_registry` — `shim.callbacks.clear() / (yield)`
- L49 `_qstate` — `shim.module_qstate(shim.query_info(name, qtype), ip, 40000, 256)`
- L56 `test_every_name_pfb_unbound_expects_is_provided` — `[name for name in expected if not hasattr(shim, name)] == [] / [name for name in expected if name not in shim.__all__] == []`
- L62 `test_constants_carry_the_values_of_the_repo_stub` — `mismatched == {}`
- L72 `test_log_functions_write_to_the_real_stderr` — `[('info' in line, 'alpha' in line) for line in lines[:1]] == [(True, True)] / ('warn' in lines[1], 'beta' in lines[1]) == (True, True)`
- L84 `test_register_inplace_callbacks_store_the_callable_per_kind` — `results == [True] * 5 / shim.callbacks == {'reply': callback, 'reply_cache': callback, 'reply_local': callback, 'reply_servfail': callback, 'query_response': callback}`
- L85 `test_register_inplace_callbacks_store_the_callable_per_kind.callback` — `True`
- L106 `_retained` — `{name: len(value) for name, value in vars(shim).items() if isinstance(value, list | dict | set)}`
- L111 `test_the_cache_calls_are_no_ops_that_remember_nothing` — `results == {(True, None)} / _retained() == before`
- L123 `test_reply_callback_gets_the_client_address_in_repinfo` — `(seen['qinfo'], seen['rep'], seen['rcode']) == (qstate.qinfo, 'REP', 0) / (seen['kwargs']['repinfo'].addr, seen['kwargs']['repinfo'].port) == ('192.0.2.10', 40000)`
- L126 `test_reply_callback_gets_the_client_address_in_repinfo.callback` — `seen.update(qinfo=qinfo, rep=rep, rcode=rcode, kwargs=kwargs) / True`
- L139 `test_a_raising_reply_callback_is_logged_not_propagated` — `'callback exploded' in captured.getvalue()`
- L143 `test_a_raising_reply_callback_is_logged_not_propagated.boom` — setup, state mutation or control flow in the grouped walk above.
- L151 `test_firing_a_kind_nobody_registered_is_a_no_op` — `shim.fire_reply_callback('reply_cache', _qstate(), None, 0)`
- L155 `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them` — `(seen['qstate'], seen['response'], seen['kwargs']) == (qstate, 'RESPONSE', {})`
- L158 `test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them.callback` — `seen.update(qstate=qstate, response=response, kwargs=kwargs) / True`
- L168 `test_a_raising_query_response_callback_is_logged_not_propagated` — `'callback exploded' in captured.getvalue()`
- L172 `test_a_raising_query_response_callback_is_logged_not_propagated.boom` — setup, state mutation or control flow in the grouped walk above.
- L180 `test_firing_query_response_with_nobody_registered_is_a_no_op` — `shim.fire_query_response(_qstate(), None)`
- L184 `test_an_edns_option_reads_as_pythonmod_shows_it_to_the_module` — `[(opt.code, bytes(opt.data)) for opt in qstate.edns_opts_back_in_iter] == [(15, b'\x00\x0fBlocked')]`
- L194 `test_query_info_exposes_what_the_module_reads` — `qinfo.qname_str == 'Sub.Blocked.Example.' / qinfo.qname_list == ['Sub', 'Blocked', 'Example', '']`
- L203 `test_qstate_exposes_client_address_through_the_mesh_reply_list` — `reply_list.query_reply.addr == '2001:db8::7' / reply_list.next is None`
- L210 `test_qstate_starts_unfinished_and_ext_state_is_indexable_per_module` — `(qstate.return_msg, qstate.return_rcode, qstate.no_cache_store) == (None, shim.RCODE_NOERROR, 0) / list(qstate.edns_opts_back_in_iter) == []`
- L222 `test_dnsmessage_builds_rrsets_in_unbounds_rr_data_layout` — `msg.set_return_msg(qstate) is True / qstate.return_msg is not old`
- L238 `test_rrsets_past_the_end_read_as_none_like_the_swig_wrapper` — `msg.set_return_msg(qstate) is True / (rep.an_numrrsets, rep.ns_numrrsets, rep.rrset_count) == (0, 1, 1)`
- L249 `test_dnsmessage_with_an_unencodable_rr_fails_without_touching_return_msg` — `msg.set_return_msg(qstate) is False / qstate.return_msg is None`
- L257 `test_dnsmessage_aa_flag_marks_the_reply_authoritative` — `msg.set_return_msg(qstate) is True / (qstate.return_msg.rep.authoritative, qstate.return_msg.rep.flags & 1024) == (1, 1024)`
- L265 `test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata` — `(rep.an_numrrsets, rep.ns_numrrsets, rep.ar_numrrsets) == (2, 0, 0) / [rrset.rk.type_str for rrset in rep.rrsets] == ['CNAME', 'A']`
- L288 `test_upstream_edns_is_removed_from_the_message_like_createresponse_does` — `(msg.additional, msg.rep.ar_numrrsets) == ([], 0)`
- L294 `test_rrsig_is_attached_to_the_rrset_it_covers` — `rep.an_numrrsets == 2 / (data.count, data.rrsig_count, len(data.rr_data)) == (1, 1, 2)`
- L306 `test_replacement_message_keeps_the_sections_the_proxy_will_encode` — `msg.set_return_msg(qstate) / [rr.rdata for rr in qstate.return_msg.answer] == [bytes([10, 10, 10, 1])]`
- L318 `test_install_injects_names_before_import_and_uninstall_restores` — `getattr(builtins, 'log_info') is previous / not hasattr(builtins, 'PKT_AD')`
- L346 `test_install_failure_leaves_nothing_behind` — `pytest.raises(RuntimeError, match='boom') / not hasattr(builtins, 'MODULE_FINISHED')`

### test_upstream_observer.py

- L48 `observer` — `spec is not None and spec.loader is not None`
- L60 `observer.register` — `True`
- L72 `_upstream_response` — `(qstate, shim.DnsMsg(shim.query_info(name, qtype), flags, [], [], []))`
- L86 `_listen` — `receiver.bind(str(path)) / receiver.settimeout(WATCHDOG)`
- L96 `test_the_observer_registers_the_upstream_response_callback_and_nothing_else` — `observer.module.init_standard(shim.MODULE_ID, shim.module_env()) is True / list(observer.registered) == ['query_response']`
- L102 `test_the_observer_sends_the_raw_upstream_facts_in_one_datagram` — `_listen(tmp_path / pfb_dns_proxy.OBSERVER_SOCKET) / report == {'client': CLIENT, 'qname': 'Blocked.Example.', 'qtype': shim.RR_TYPE_AAAA, 'flags': NXDOMAIN_RECURSIVE, 'opts': [[15, EDE15_BLOCKED[1].hex()], [10, '0102']]}`
- L123 `test_resolution_goes_on_when_the_proxy_is_not_listening` — `observer.registered['query_response'](*_upstream_response()) is True`
- L134 `test_a_response_the_observer_cannot_describe_resolves_on_and_says_so` — `observer.registered['query_response'](qstate, response) is True / len(warned) == 1`
- L157 `test_the_observer_is_a_pass_through_in_unbounds_module_chain` — `observer.module.operate(shim.MODULE_ID, event, qstate, None) is True / qstate.ext_state[shim.MODULE_ID] == state`
- L165 `test_the_observer_and_the_proxy_agree_on_the_socket_name` — `observer.module.SOCKET == pfb_dns_proxy.OBSERVER_SOCKET`
- L172 `_report` — `json.dumps({**fields, **overrides}).encode()`
- L183 `_frontend` — `pfb_dns_proxy.Frontend(booted.module, ('127.0.0.1', 9), timeout=WATCHDOG)`
- L187 `_upstream_blocks` — `[row for row in rows if row[5] == 'Upstream_Block']`
- L192 `test_a_reported_upstream_block_is_logged_as_the_module_logs_one` — `(row[0], row[2], row[3], row[4], row[5], row[6], row[7], row[8], row[9], row[10]) == ('DNSBL-python', 'blocked.example', CLIENT, 'Python', 'Upstream_Block', 'Upstream', 'EDE15 (Blocked)', 'Blocked by Quad9', '+', 'A')`
- L209 `test_a_report_of_an_ordinary_response_logs_nothing` — `[row[2] for row in _upstream_blocks(fwd_booted)] == ['sentinel.example']`
- L216 `test_a_reported_block_is_not_logged_while_the_resolver_is_not_forwarding` — `_upstream_blocks(booted) == []`
- L222 `test_a_report_without_a_client_is_logged_against_the_resolver` — `[row[3] for row in _upstream_blocks(fwd_booted)] == ['127.0.0.1']`
- L227 `_block_option_of_hex_size` — `[15, (EDE15_BLOCKED[1] + b'a' * (digits // 2 - len(EDE15_BLOCKED[1]))).hex()]`
- L233 `_block_with_options` — `_report(opts=[[15, EDE15_BLOCKED[1].hex()], *[[10, '0102']] * (count - 1)])`
- L269 `test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged` — `_upstream_blocks(fwd_booted) == [] / len(_upstream_blocks(fwd_booted)) == 1`
- L287 `test_a_report_exactly_at_a_size_cap_is_still_logged` — `len(_upstream_blocks(fwd_booted)) == 1`
- L293 `test_malformed_reports_are_warned_about_once_not_once_each` — `len(warnings) == 1`
- L303 `_row_logged` — `await asyncio.to_thread(booted.log.wait_for, lambda _log: any((row[2] == name for row in _upstream_blocks(booted)))) / _upstream_blocks(booted)`
- L309 `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy` — `(row[2], row[3], row[7], row[8]) == ('sent.example', CLIENT, 'EDE15 (Blocked)', 'Blocked by Quad9')`
- L312 `test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy.scenario` — `await frontend.serve_observer(pfb_dns_proxy.OBSERVER_SOCKET)`
- L327 `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops` — `asyncio.run(scenario()) == 384 / not path.exists()`
- L330 `test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops.scenario` — `await frontend.serve_observer(str(path))`
- L343 `test_a_stale_socket_file_from_a_previous_proxy_is_replaced` — `socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) / [row[2] for row in asyncio.run(scenario())] == ['after-restart.example']`
- L348 `test_a_stale_socket_file_from_a_previous_proxy_is_replaced.scenario` — `await frontend.serve_observer(str(path))`
- L361 `test_a_file_that_is_not_a_socket_is_never_removed` — `pytest.raises(OSError, match='not a socket') / path.read_text(encoding='utf-8') == 'precious'`
- L365 `test_a_file_that_is_not_a_socket_is_never_removed.scenario` — `await _frontend(fwd_booted).serve_observer(str(path))`
- L377 `quiet_boot` — `monkeypatch.chdir(module_dir) / monkeypatch.setattr(sys, 'stderr', sys.stderr)`
- L381 `quiet_boot.boot_without_log_files` — `monkeypatch.setattr(module, 'pfb_log', lambda name, line: None) / module`
- L391 `_serving` — `asyncio.run(scenario())`
- L397 `_serving.scenario` — setup, state mutation or control flow in the grouped walk above.
- L415 `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves` — `_serving(module_dir, during) is True / not (module_dir / pfb_dns_proxy.OBSERVER_SOCKET).exists()`
- L418 `test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves.during` — `stat.S_ISSOCK((module_dir / pfb_dns_proxy.OBSERVER_SOCKET).stat().st_mode)`
- L425 `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made` — `len(_serving(module_dir, during)) == 1 / 'upstream-block detection is off' in capfd.readouterr().err`
- L430 `test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made.during` — `[rr.rdata for rr in dnswire.parse(reply).answers]`
