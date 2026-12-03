# Run B · Test honesty · pfBlockerNG/pfBlockerNG#3517

Static discovery at 8ce115ea7e36968faba216c9769fa5c4b268c29b. Locations below are basenames in the two scoped directories. “Sure” describes a gap in the specified oracle, not a claim that the hypothetical regression has shipped.

## Candidates

Reach | Confidence | Location | Scenario, missing discriminator and observable consequence
---|---|---|---
supported | sure | pfb_upstream_observer.py:51 | The observer’s nonblocking send is essential to DNS availability. The absent/stale-listener tests at test_upstream_observer.py:122 fail the send immediately. The live receiver drains a datagram. Removing setblocking(False) changes neither result. With a full receiver queue the callback could stall an Unbound worker.
supported | sure | pfb_upstream_observer.py:52 | Proxy-side socket creation failure is exercised, but sender creation failure is a different branch. The sender fixture always supplies a working socket. Failure to allocate this optional reporting socket could stop Unbound initialization instead of disabling telemetry.
supported | sure | pfb_upstream_observer.py:55 | The fixture registrar always succeeds. Removing the registration-failure warning passes the successful registration assertion while an operator loses upstream-block reporting silently.
supported | sure | pfb_upstream_observer.py:96 | The malformed-response test invokes the sender once. Removing its warning latch still yields exactly one warning in that test. The repeated-malformation test exercises the receiver’s separate latch. Persistent callback errors could fill the resolver log.
supported | sure | pfb_upstream_observer.py:61 | The fixture closes the socket directly after yielding. Omitting close from deinit would pass that cleanup and could retain a descriptor until the script or process is collected.
supported | sure | pfb_upstream_observer.py:85 | The no-client test supplies a hand-built datagram with an empty client. The sender test supplies a populated mesh reply. A missing reply list could therefore drop the entire report at the sender despite green resolver-attribution tests.
supported | sure | unbound_shim.py:449 | The import-failure test creates the directory and raises inside its module. A missing directory raises at chdir before the rollback handler, after injection into builtins and sys.path. A second install in the same process then fails as already installed. This is also a current outside-lens defect.
supported | sure | test_unbound_shim.py:329 | The install test changes to the target directory before calling install. Removing the production chdir still satisfies its CWD assertion. A process started from another directory can read the wrong relative INI. Process and appliance tests provide broader coverage of this consequence.
latent | sure | test_unbound_shim.py:250 | The invalid-record test starts with return_msg equal to None. Clearing an existing answer before rejecting a replacement would pass; the module would lose its prior answer.
latent | sure | test_unbound_shim.py:97 | All five registrations receive the same callback. Swapping the cache and local registrars leaves the dictionary equal to expected. A consumer dispatching those kinds would invoke the wrong callback.
supported | likely | unbound_shim.py:227 | The TTL assertion uses one RR. Selecting the first TTL instead of the minimum passes it, and the signature example has equal TTLs. pfb_unbound.py:2750 reads rep.ttl, so mixed-TTL answers can produce incorrect reported lifetimes.
supported | sure | test_unbound_shim.py:302 | The RRSIG assertion verifies two buffer entries and counts. Substituting the ordinary RR data for the signature, or ordering records incorrectly when another member follows a signature, preserves the counts. Consumers indexing ordinary RRs first would decode the wrong bytes.
latent | sure | test_unbound_shim.py:340 | Uninstall is checked against identity of the newly loaded module. Removing a preexisting sys.modules entry instead of restoring it satisfies that assertion. The end-to-end assertion at test_frontend_e2e.py:504 does check restoration against the original object. This is a local oracle weakness only.
supported | sure | test_safesearch.py:151 | The fresh recursive query test inspects flags, name, class and OPT but never observes the transaction-ID generator. A constant chase ID can ship. A recording deterministic ID source would distinguish allocation from reuse without relying on random inequality.
supported | likely | pfsense_dot.py:41 | Base64 decoding removes embedded whitespace. The settings fixtures supply compact base64. Removing normalization can disable DoT for an otherwise valid line-wrapped certificate or key while the ordinary chain tests pass.
supported | sure | pfb_dns_proxy.py:95 | Both the accepted option count and the rejected count are constructed from MAX_REPORT_OPTIONS. Lowering it from eight to seven still produces one success and one rejection, but loses legitimate eighth-option reports.
supported | sure | pfb_dns_proxy.py:96 | The equivalent option-length tests construct their EDE payload relative to MAX_REPORT_OPTION_HEX. Halving the permitted length still passes both boundaries while previously accepted block reports disappear.
default | sure | pfb_dns_proxy.py:89 | Overload tests inject a small UDP limit. No assertion identifies 512 as the default. Lowering the deployed limit can drop legitimate concurrent client queries.
default | sure | pfb_dns_proxy.py:90 | TCP and DoT overload tests inject the cap. A substantially smaller default than 128 can turn away legitimate clients while all small-cap tests behave identically.
supported | sure | pfb_dns_proxy.py:540 | The idle client sends nothing. It exercises the deadline for the two-byte length, while the message body is a separate timed read. Removing the body deadline passes that test. A stalled client partway through a frame can retain a slot indefinitely.
supported | sure | pfb_dns_proxy.py:657 | The stale-connection test succeeds on its first replacement connection. Removing the fresh-connection failure guard would repeat a failing initial request. Neither the successful replacement nor its count distinguishes this, and a client can wait an extra timeout.
default | likely | pfb_dns_proxy.py:678 | The CLI-default assertion omits timeout. Many test frontends inject their own. An accidental increase to the default five seconds prolongs client waits and keeps in-flight slots occupied.
supported | sure | pfb_dns_proxy.py:252 | Generated error tests check the ID, question or response code and sometimes RD, with CD clear in the input. Dropping CD specifically from the error builder leaves them green while clients requesting checking-disabled receive a different header.
supported | sure | pfb_dns_proxy.py:258 | The local-answer test checks RD, mixed case and OPT. It does not send CD. Dropping CD specifically from the local-answer path passes even if the separate error builder is correct.
supported | sure | pfb_dns_proxy.py:339 | The 8/9 RR boundary test puts all records in additional. Removing answer or authority counts from the sum passes those cases. A request over the combined limit can reach full parsing; split-section tests should hit each term.
supported | sure | pfb_dns_proxy.py:121 | Normal module boot and a Python import exception are exercised. Neither makes init_standard return false. Ignoring a failed initializer could advertise a working DNS listener before filtering is ready.
supported | likely | pfb_dns_proxy.py:467 | Tests induce several handled errors and verify their log lines. None directly makes a spawned query task raise unexpectedly and checks that its failure reaches the error logger. A client timeout could then have no diagnostic.
supported | sure | dnswire.py:216 | test_truncated_pointer_is_rejected supplies just one byte after a one-question header. The minimum section-size check at line 269 rejects it before reading any name. Removing the truncated-pointer check still passes this assertion for the wrong reason.
supported | sure | dnswire.py:62 | Hand-built compressed RDATA tests cover CNAME, MX and SOA. None independently pins expansion of NS, MD, MF, MB, MG, MR, PTR or MINFO. Dropping any individual layout entry leaves message-relative pointers in data presented to the module. Each of these eight dispatch entries is independently mutable.
supported | likely | dnswire.py:224 | Pointer chains of 100 and 200 leave the exact 127-hop boundary open. A lower threshold between 100 and 127 could reject a previously accepted response and give the client SERVFAIL.
supported | sure | test_proxyv2.py:37 | The length loop checks two immutable expected vectors. It cannot fail due to a product change. The independent whole-header tests do cover this behavior for both families; this is a redundant oracle, not a protocol coverage gap.
supported | likely | test_integration_unbound.py:464 | Concurrent sends and an artificial upstream delay encourage overlap. Verdicts and logs also pass with a globally serialized proxy. A performance regression forcing unrelated clients to wait can escape. To settle, observe a second outstanding upstream request before releasing the first for two distinct uncached names.

supported | sure | test_hostile.py:215 | The stalled-write test makes drain sleep, observes some reply bytes, then waits for EOF. Removing drain entirely still sends the reply and enters the next read, which closes the connection on the same shortened idle timeout. Both paths produce EOF. The test can pass while write backpressure is no longer enforced.
supported | likely | test_hostile.py:397 | The wrong-ID-only test checks SERVFAIL but never checks when it arrives. Immediate failure on an unmatched ID with no replacement produces the same result. The mixed-datagram test covers waiting for a valid reply already sent in the same burst, not a valid reply arriving later during the timeout.
supported | sure | dnswire.py:343 | The text converter tests use single-string TXT records. Returning only the first string would pass and truncate a multi-string TXT response.
supported | sure | dnswire.py:166 | The escape round-trip test decodes a nonprintable octet to decimal presentation but never encodes that presentation back to bytes. Resolving or reconstructing a DNS name containing an escaped octet could change the name even while the named round-trip assertion stays green.
supported | sure | dnswire.py:352 | Invalid SOA tests cover the wrong number of tokens. A negative or oversized counter can instead raise struct.error if the uint32 check disappears. DNSMessage.set_return_msg catches ValueError, so a failed replacement could unexpectedly raise to its caller.
supported | likely | test_unbound_shim.py:106 | The no-retention oracle inspects only top-level lists, dictionaries and sets. A preexisting nested container could grow without its outer size changing. Repeating one qstate also cannot distinguish growth keyed on distinct queries in that nested store; an always-on daemon could accumulate memory.

## Property inventory

- Local filtering, bypass and attribution: observed through distinct client replies, upstream log barriers, DNSBL feed and client columns, including the appliance smoke assertions at tests/smoke/test_smoke_dns_proxy.py:847. Holds for exercised names and transports.
- Transparent relay and per-client policy: fake upstream compares original bytes and the real resolver logs the forwarded address. The two-client test distinguishes policy outcomes. Independent progress remains open as above.
- SafeSearch: redirect, target block, fallback on four failure modes, bounded restart, and EDNS DO/no-OPT are directly observed. ID allocation is unpinned.
- Optional upstream telemetry: real resolver and appliance tests observe EDE and client attribution. Failure isolation under receiver backpressure remains unpinned.
- Optional TLS, privilege drop and operation without the module: negotiated TLS, actual process credentials, file ownership, process startup and real resolution have positive oracles. The list above distinguishes the untested failure and capacity boundaries.
- Resource limits and shutdown: forced low limits establish admission, recovery and continued UDP service. The default capacities and partial-frame deadline have separate gaps.
- Codec and compatibility: hand-built wire vectors and actual module consumers provide independent checks for common paths. Several conversion and rollback branches have narrower oracles than the property being claimed.

## Outside my lens

- pfsense_dot.py:45 catches binascii.Error. A non-ASCII base64 string can raise ValueError instead. The caller at pfb_dns_proxy.py:702 catches DotConfigError, so malformed certificate text could stop plain DNS startup too (supported, likely).
- pfb_dns_proxy.py:652 awaits upstream writer.drain() without a deadline. An upstream connection that stays open while its write buffer is blocked could retain the client slot past the configured timeout (supported, likely).
- unbound_shim.py:449 leaves process globals installed on a failed directory change, as described above.

## Not checked

Static review only. No tests, mutations, live services or historical comparisons were run. The decision index below distinguishes examined evidence from remaining unverified obligations. A line in that index is not evidence that a regression would fail a test.

## Test inventory in reverse path order

Each row names the test or helper, the line of its oracle, and the actual predicate. For rows without a verdict above, independent sensitivity and failure reason remain assumed. Helper statements are setup unless consumed by an assertion.

### test_upstream_observer.py

- observer (48) — L55 spec is not None and spec.loader is not None
- _upstream_response (72) — Delegates or observes completion. No inline assertion.
- _listen (86) — Delegates or observes completion. No inline assertion.
- test_the_observer_registers_the_upstream_response_callback_and_nothing_else (96) — L97 observer.module.init_standard(shim.MODULE_ID, shim.module_env()) is True; L98 list(observer.registered) == ['query_response']; L99 shim.callbacks == {}
- test_the_observer_sends_the_raw_upstream_facts_in_one_datagram (102) — L113 report == {'client': CLIENT, 'qname': 'Blocked.Example.', 'qtype': shim.RR_TYPE_AAAA, 'flags': NXDOMAIN_RECURSIVE, 'opts': [[15, EDE15_BLOCKED[1].hex()], [10, '0102']]}; L111 observer.registered['query_response'](qstate, response) is True
- test_resolution_goes_on_when_the_proxy_is_not_listening (123) — L131 observer.registered['query_response'](*_upstream_response()) is True
- test_a_response_the_observer_cannot_describe_resolves_on_and_says_so (134) — L142 observer.registered['query_response'](qstate, response) is True; L143 len(warned) == 1; L144 'pfb_upstream_observer' in warned[0]
- test_the_observer_is_a_pass_through_in_unbounds_module_chain (157) — L160 observer.module.operate(shim.MODULE_ID, event, qstate, None) is True; L161 qstate.ext_state[shim.MODULE_ID] == state; L162 (qstate.return_msg, qstate.return_rcode, qstate.no_cache_store) == before
- test_the_observer_and_the_proxy_agree_on_the_socket_name (165) — L166 observer.module.SOCKET == pfb_dns_proxy.OBSERVER_SOCKET
- _report (172) — Delegates or observes completion. No inline assertion.
- _frontend (183) — Delegates or observes completion. No inline assertion.
- _upstream_blocks (187) — Delegates or observes completion. No inline assertion.
- test_a_reported_upstream_block_is_logged_as_the_module_logs_one (192) — L195 (row[0], row[2], row[3], row[4], row[5], row[6], row[7], row[8], row[9], row[10]) == ('DNSBL-python', 'blocked.example', CLIENT, 'Python', 'Upstream_Block', 'Upstream', 'EDE15 (Blocked)', 'Blocked by Quad9', '+', 'A')
- test_a_report_of_an_ordinary_response_logs_nothing (209) — L213 [row[2] for row in _upstream_blocks(fwd_booted)] == ['sentinel.example']
- test_a_reported_block_is_not_logged_while_the_resolver_is_not_forwarding (216) — L219 _upstream_blocks(booted) == []
- test_a_report_without_a_client_is_logged_against_the_resolver (222) — L224 [row[3] for row in _upstream_blocks(fwd_booted)] == ['127.0.0.1']
- _block_option_of_hex_size (227) — Delegates or observes completion. No inline assertion.
- _block_with_options (233) — Delegates or observes completion. No inline assertion.
- test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged (269) — L274 _upstream_blocks(fwd_booted) == []; L276 len(_upstream_blocks(fwd_booted)) == 1
- test_a_report_exactly_at_a_size_cap_is_still_logged (287) — L290 len(_upstream_blocks(fwd_booted)) == 1
- test_malformed_reports_are_warned_about_once_not_once_each (293) — L300 len(warnings) == 1
- _row_logged (303) — Delegates or observes completion. No inline assertion.
- test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy (309) — L324 (row[2], row[3], row[7], row[8]) == ('sent.example', CLIENT, 'EDE15 (Blocked)', 'Blocked by Quad9'); L318 observer.registered['query_response'](qstate, response) is True
- test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops (327) — L339 asyncio.run(scenario()) == 384; L340 not path.exists(); L334 stat.S_ISSOCK(path.stat().st_mode)
- test_a_stale_socket_file_from_a_previous_proxy_is_replaced (343) — L358 [row[2] for row in asyncio.run(scenario())] == ['after-restart.example']
- test_a_file_that_is_not_a_socket_is_never_removed (361) — L370 path.read_text(encoding='utf-8') == 'precious'; L368 pytest.raises(OSError, match='not a socket')
- quiet_boot (377) — Delegates or observes completion. No inline assertion.
- _serving (391) — Delegates or observes completion. No inline assertion.
- test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves (415) — L421 _serving(module_dir, during) is True; L422 not (module_dir / pfb_dns_proxy.OBSERVER_SOCKET).exists()
- test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made (425) — L434 len(_serving(module_dir, during)) == 1; L435 'upstream-block detection is off' in capfd.readouterr().err; L436 (module_dir / pfb_dns_proxy.OBSERVER_SOCKET).read_text(encoding='utf-8') == 'in the way'
- register (60) — Delegates or observes completion. No inline assertion.
- scenario (312) — L318 observer.registered['query_response'](qstate, response) is True
- scenario (330) — L334 stat.S_ISSOCK(path.stat().st_mode)
- scenario (348) — Delegates or observes completion. No inline assertion.
- scenario (365) — Delegates or observes completion. No inline assertion.
- boot_without_log_files (381) — Delegates or observes completion. No inline assertion.
- scenario (397) — Delegates or observes completion. No inline assertion.
- during (418) — Delegates or observes completion. No inline assertion.
- during (430) — Delegates or observes completion. No inline assertion.

### test_unbound_shim.py

- _names_pfb_unbound_expects_injected (24) — Delegates or observes completion. No inline assertion.
- _load_stub (34) — L36 spec is not None and spec.loader is not None
- _clean_registry (43) — Delegates or observes completion. No inline assertion.
- _qstate (49) — Delegates or observes completion. No inline assertion.
- test_every_name_pfb_unbound_expects_is_provided (56) — L58 [name for name in expected if not hasattr(shim, name)] == []; L59 [name for name in expected if name not in shim.__all__] == []
- test_constants_carry_the_values_of_the_repo_stub (62) — L69 mismatched == {}
- test_log_functions_write_to_the_real_stderr (72) — L79 [('info' in line, 'alpha' in line) for line in lines[:1]] == [(True, True)]; L80 ('warn' in lines[1], 'beta' in lines[1]) == (True, True); L81 ('error' in lines[2], 'gamma' in lines[2]) == (True, True)
- test_register_inplace_callbacks_store_the_callable_per_kind (84) — L96 results == [True] * 5; L97 shim.callbacks == {'reply': callback, 'reply_cache': callback, 'reply_local': callback, 'reply_servfail': callback, 'query_response': callback}
- _retained (106) — Delegates or observes completion. No inline assertion.
- test_the_cache_calls_are_no_ops_that_remember_nothing (111) — L119 results == {(True, None)}; L120 _retained() == before
- test_reply_callback_gets_the_client_address_in_repinfo (123) — L135 (seen['qinfo'], seen['rep'], seen['rcode']) == (qstate.qinfo, 'REP', 0); L136 (seen['kwargs']['repinfo'].addr, seen['kwargs']['repinfo'].port) == ('192.0.2.10', 40000)
- test_a_raising_reply_callback_is_logged_not_propagated (139) — L148 'callback exploded' in captured.getvalue()
- test_firing_a_kind_nobody_registered_is_a_no_op (151) — Delegates or observes completion. No inline assertion.
- test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them (155) — L165 (seen['qstate'], seen['response'], seen['kwargs']) == (qstate, 'RESPONSE', {})
- test_a_raising_query_response_callback_is_logged_not_propagated (168) — L177 'callback exploded' in captured.getvalue()
- test_firing_query_response_with_nobody_registered_is_a_no_op (180) — Delegates or observes completion. No inline assertion.
- test_an_edns_option_reads_as_pythonmod_shows_it_to_the_module (184) — L188 [(opt.code, bytes(opt.data)) for opt in qstate.edns_opts_back_in_iter] == [(15, b'\x00\x0fBlocked')]
- test_query_info_exposes_what_the_module_reads (194) — L196 qinfo.qname_str == 'Sub.Blocked.Example.'; L197 qinfo.qname_list == ['Sub', 'Blocked', 'Example', '']; L198 qinfo.qname == b'\x03Sub\x07Blocked\x07Example\x00'; L199 (qinfo.qtype, qinfo.qclass, qinfo.qtype_str, qinfo.qclass_str) == (28, 1, 'AAAA', 'IN'); L200 shim.query_info('x.', 65280).qtype_str == 'TYPE65280'
- test_qstate_exposes_client_address_through_the_mesh_reply_list (203) — L206 reply_list.query_reply.addr == '2001:db8::7'; L207 reply_list.next is None
- test_qstate_starts_unfinished_and_ext_state_is_indexable_per_module (210) — L212 (qstate.return_msg, qstate.return_rcode, qstate.no_cache_store) == (None, shim.RCODE_NOERROR, 0); L213 list(qstate.edns_opts_back_in_iter) == []; L214 qstate.ext_state[0] == 0; L216 (qstate.ext_state[0], qstate.ext_state[1]) == (shim.MODULE_WAIT_MODULE, 0)
- test_dnsmessage_builds_rrsets_in_unbounds_rr_data_layout (222) — L227 msg.set_return_msg(qstate) is True; L228 qstate.return_msg is not old; L230 (rep.an_numrrsets, rep.flags, rep.security, rep.ttl) == (1, 32896, shim.sec_status_unchecked, 3600); L232 rrset.rk.type_str == 'A'; L233 (rrset.entry.data.count, rrset.entry.data.rrsig_count) == (1, 0); L234 rrset.entry.data.rr_data[0] == b'\x00\x04\n\n\n\x01'; L235 qstate.return_msg.qinfo.qname_str == 'blocked.example.'
- test_rrsets_past_the_end_read_as_none_like_the_swig_wrapper (238) — L242 msg.set_return_msg(qstate) is True; L244 (rep.an_numrrsets, rep.ns_numrrsets, rep.rrset_count) == (0, 1, 1); L245 rep.rrsets[0].rk.type_str == 'SOA'; L246 rep.rrsets[1] is None
- test_dnsmessage_with_an_unencodable_rr_fails_without_touching_return_msg (249) — L253 msg.set_return_msg(qstate) is False; L254 qstate.return_msg is None
- test_dnsmessage_aa_flag_marks_the_reply_authoritative (257) — L261 msg.set_return_msg(qstate) is True; L262 (qstate.return_msg.rep.authoritative, qstate.return_msg.rep.flags & 1024) == (1, 1024)
- test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata (265) — L278 (rep.an_numrrsets, rep.ns_numrrsets, rep.ar_numrrsets) == (2, 0, 0); L283 [rrset.rk.type_str for rrset in rep.rrsets] == ['CNAME', 'A']; L284 rep.rrsets[0].entry.data.rr_data[0] == b'\x00\x11\x07blocked\x07example\x00'; L285 msg.qinfo.qname_str == 'alias.example.'
- test_upstream_edns_is_removed_from_the_message_like_createresponse_does (288) — L291 (msg.additional, msg.rep.ar_numrrsets) == ([], 0)
- test_rrsig_is_attached_to_the_rrset_it_covers (294) — L300 rep.an_numrrsets == 2; L302 (data.count, data.rrsig_count, len(data.rr_data)) == (1, 1, 2); L303 rep.rrsets[1].entry.data.rrsig_count == 0
- test_replacement_message_keeps_the_sections_the_proxy_will_encode (306) — L310 msg.set_return_msg(qstate); L311 [rr.rdata for rr in qstate.return_msg.answer] == [bytes([10, 10, 10, 1])]; L312 qstate.return_msg.authority == [] and qstate.return_msg.additional == []
- test_install_injects_names_before_import_and_uninstall_restores (318) — L341 getattr(builtins, 'log_info') is previous; L342 not hasattr(builtins, 'PKT_AD'); L343 sys.modules.get('pfb_unbound') is not module; L333 module.SEEN == (True, 6, 1); L334 module.CWD == str(tmp_path); L335 sys.modules['pfb_unbound'] is module; L336 getattr(builtins, 'log_info') is shim.log_info; L337 getattr(builtins, 'PKT_AD') == 64
- test_install_failure_leaves_nothing_behind (346) — L353 not hasattr(builtins, 'MODULE_FINISHED'); L354 str(tmp_path) not in sys.path; L351 pytest.raises(RuntimeError, match='boom')
- callback (85) — Delegates or observes completion. No inline assertion.
- callback (126) — Delegates or observes completion. No inline assertion.
- boom (143) — Delegates or observes completion. No inline assertion.
- callback (158) — Delegates or observes completion. No inline assertion.
- boom (172) — Delegates or observes completion. No inline assertion.

### test_unbound_clause_shape.py

- _our_clause (51) — L55 declaration; L57 literals
- _sockets (61) — Delegates or observes completion. No inline assertion.
- _unbound (80) — L91 check.returncode == 0
- _conf_dir (108) — Delegates or observes completion. No inline assertion.
- test_clause_text_is_the_one_the_php_move_pins (113) — L115 clause.startswith('server:\n# pfBlockerNG DNS proxy\nport: 5354\n'); L116 clause.endswith('# end pfBlockerNG DNS proxy')
- test_without_our_clause_unbound_holds_loopback_53 (119) — L123 {('tcp', '127.0.0.1', 53), ('udp', '127.0.0.1', 53), ('tcp', '::1', 53), ('udp', '::1', 53)} <= sockets
- test_with_our_clause_unbound_holds_only_loopback_5353_and_5354 (128) — L135 sockets == expected

### test_safesearch.py

- cache_calls (82) — Delegates or observes completion. No inline assertion.
- _resolve (100) — Delegates or observes completion. No inline assertion.
- _answers (105) — Delegates or observes completion. No inline assertion.
- _asked (109) — Delegates or observes completion. No inline assertion.
- test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address (119) — L124 (reply.id, reply.rcode, reply.flags & (dnswire.QR | dnswire.RA | dnswire.RD)) == (48879, 0, dnswire.QR | dnswire.RA | dnswire.RD); L129 [(q.name, q.qtype) for q in reply.questions] == [(DUCK, qtype)]; L130 _answers(reply) == [CNAME_TO_TARGET, (TARGET, qtype, address)]; L131 _asked(unbound) == [(DUCK, qtype), (TARGET, qtype)]; L133 cache_calls == [('invalidate', DUCK), ('store', DUCK, 1), ('invalidate', DUCK), ('store', DUCK, 0)]
- test_the_www_variant_of_a_safesearch_name_is_redirected_too (136) — L138 _answers(reply) == [('www.duck.example.', dnswire.TYPE_CNAME, dnswire.encode_name(TARGET)), (TARGET, 1, TARGET_A)]
- test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one (144) — L151 unbound.queries[0] == client_wire; L152 (chase.flags & ~dnswire.RD, chase.flags & dnswire.RD) == (0, dnswire.RD); L153 [(q.name, q.qtype, q.qclass) for q in chase.questions] == [(TARGET, dnswire.TYPE_A, dnswire.CLASS_IN)]; L154 [rr.rtype for rr in chase.additional] == [dnswire.TYPE_OPT]
- test_the_chase_has_no_edns_when_the_client_has_none (157) — L160 dnswire.parse(unbound.queries[1]).additional == []
- _dnssec_ok_bits (163) — Delegates or observes completion. No inline assertion.
- test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all (173) — L178 _dnssec_ok_bits(unbound.queries[0]) == ([client_do] if client_edns else []); L179 _dnssec_ok_bits(unbound.queries[1]) == chase
- test_other_query_types_for_a_safesearch_name_are_relayed_untouched (182) — L186 reply == dnswire.parse(FakeUnbound(ZONE).answer(wire)); L187 _asked(unbound) == [(DUCK, dnswire.TYPE_TXT)]
- test_a_target_the_dnsbl_blocks_gets_the_block_answer_for_the_safesearch_name (190) — L193 _answers(reply) == [('trap.example.', dnswire.TYPE_A, VIP4)]
- test_a_chase_without_an_address_gets_the_baked_address (200) — L209 (reply.rcode, _answers(reply)) == (0, [(name, dnswire.TYPE_A, ipaddress.IPv4Address(baked).packed)]); L210 len(_asked(unbound)) == 2
- test_aaaa_without_an_address_gets_the_baked_v6 (213) — L215 _answers(reply) == [('nodata.example.', dnswire.TYPE_AAAA, ipaddress.IPv6Address('2001:db8::8').packed)]
- test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname (218) — L221 (reply.rcode, _answers(reply)) == (0, [('nobaked.example.', dnswire.TYPE_CNAME, dnswire.encode_name('nodata-target.example.'))])
- test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail (230) — L245 _resolve(ss_booted, build_query(DUCK), unbound).rcode == 2; L246 _asked(unbound) == [(DUCK, dnswire.TYPE_A), (TARGET, dnswire.TYPE_A)]
- test_a_restart_with_nothing_planted_is_servfail_without_a_chase (250) — L259 _resolve(ss_booted, build_query(name), unbound).rcode == 2; L260 _asked(unbound) == [(name, dnswire.TYPE_A)]
- test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query (266) — L285 udp_headers == [udp_header, udp_header]; L286 tcp_headers == [proxyv2.header(tcp_client, server, tcp=True)]; L287 asked == [(DUCK, 1), (TARGET, 1)] * 2; L288 struct.unpack('!H', udp[:2])[0] == 4660; L283 _answers(dnswire.parse(reply)) == [CNAME_TO_TARGET, (TARGET, dnswire.TYPE_A, TARGET_A)]
- answer (67) — Delegates or observes completion. No inline assertion.
- __call__ (74) — Delegates or observes completion. No inline assertion.
- store (88) — Delegates or observes completion. No inline assertion.
- invalidate (92) — Delegates or observes completion. No inline assertion.
- restart_forever (233) — Delegates or observes completion. No inline assertion.
- restart (253) — Delegates or observes completion. No inline assertion.
- scenario (267) — Delegates or observes completion. No inline assertion.

### test_proxyv2.py

- test_signature_constant (17) — L18 proxyv2.SIGNATURE == SIGNATURE
- test_ipv4_udp (21) — L22 proxyv2.header(('192.0.2.10', 54321), ('192.0.2.1', 53), tcp=False) == IPV4_UDP
- test_ipv4_tcp (25) — L26 proxyv2.header(('203.0.113.5', 40000), ('198.51.100.1', 53), tcp=True) == IPV4_TCP
- test_ipv6_udp (29) — L30 proxyv2.header(('2001:db8::1', 5353), ('2001:db8::53', 53), tcp=False) == IPV6_UDP
- test_ipv6_tcp (33) — L34 proxyv2.header(('2001:db8::1', 40000), ('2001:db8::53', 53), tcp=True) == IPV6_TCP
- test_length_field_counts_everything_after_the_fixed_16_bytes (37) — L40 proxyv2.header(('192.0.2.10', 1), ('192.0.2.1', 53), tcp=False)[14:16] == b'\x00\x0c'; L39 int.from_bytes(header[14:16], 'big') == len(header) - 16
- test_mixed_address_families_are_rejected (43) — L44 pytest.raises(ValueError, match='family')
- test_non_address_host_is_rejected (48) — L49 pytest.raises(ValueError)

### test_privilege_drop.py

- test_user_defaults_to_no_drop (39) — L40 pfb_dns_proxy.parse_args([]).user is None; L41 pfb_dns_proxy.parse_args(['--user', 'unbound']).user == 'unbound'
- test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one (48) — L106 events == [('tls-context',), ('bind', '127.0.0.1'), ('bind', '127.0.0.1'), ('setgroups', []), ('setgid', root.pw_gid), ('setuid', root.pw_uid), *([] if no_module else [('boot',)])]
- test_an_unknown_or_empty_user_exits_1_before_anything_is_bound (121) — L126 pfb_dns_proxy.main(['--user', name, '--listen', '127.0.0.1', '--port', '0']) == 1; L127 capsys.readouterr().err == f'pfb_dns_proxy: unknown user {name!r}\n'
- test_an_unknown_or_empty_user_makes_the_real_process_exit_1 (131) — L140 (run.returncode, run.stdout, run.stderr) == (1, '', f'pfb_dns_proxy: unknown user {name!r}\n')
- test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots (144) — L153 pfb_dns_proxy.main(['--user', 'root', '--listen', '127.0.0.1', '--port', '0']) == 1; L155 err == "pfb_dns_proxy: cannot switch to user 'root': [Errno 1] Operation not permitted\n"
- _interpreter_for (161) — Delegates or observes completion. No inline assertion.
- _module_dir_for_any_user (180) — Delegates or observes completion. No inline assertion.
- _status_ids (196) — Delegates or observes completion. No inline assertion.
- test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user (208) — L246 [rr.rdata for rr in reply.answers] == [bytes(4)]; L249 ids == {'Uid': [account.pw_uid] * 4, 'Gid': [account.pw_gid] * 4, 'Groups': []}; L250 (created, provided) == (account.pw_uid, 0); L251 status == 0; L218 child.stderr is not None; L226 port is not None
- test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir (256) — L265 ids == {'Uid': [account.pw_uid] * 4, 'Gid': [account.pw_gid] * 4, 'Groups': []}; L266 reply.rcode == 2
- spy (62) — Delegates or observes completion. No inline assertion.
- record (69) — Delegates or observes completion. No inline assertion.
- boot_without_log_files (74) — Delegates or observes completion. No inline assertion.
- scenario (89) — Delegates or observes completion. No inline assertion.
- refuse (147) — Delegates or observes completion. No inline assertion.
- wrapper (63) — Delegates or observes completion. No inline assertion.

### test_no_module.py

- _resolve (53) — Delegates or observes completion. No inline assertion.
- _framed (58) — Delegates or observes completion. No inline assertion.
- test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module (74) — L79 asked.queries == []; L88 _resolve(None, wire, forward) == b'not even a DNS message'; L89 seen == [wire]; L90 list(booted.log) == logged
- test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it (93) — L101 (reply.id, reply.rcode, reply.questions) == (2827, 2, dnswire.parse(query).questions); L102 capfd.readouterr().err == 'pfb_dns_proxy warning: no reply from Unbound for allowed.example. A\n'
- test_a_query_without_a_question_gets_formerr_and_never_reaches_unbound (105) — L109 (reply.id, reply.rcode, reply.flags & dnswire.QR) == (16962, 1, dnswire.QR); L110 asked.queries == []
- test_a_response_packet_is_dropped_and_never_reaches_unbound (113) — L116 _resolve(None, response, asked) is None; L117 asked.queries == []
- test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header (123) — L141 (out.udp, out.tcp) == (expected, expected); L142 [(rr.rtype, rr.rdata) for rr in dnswire.parse(out.udp).answers] == [(dnswire.TYPE_A, BLOCKED_ADDRESS)]; L143 out.headers == [proxyv2.header(out.udp_client, out.server, tcp=False), proxyv2.header(out.tcp_client, out.server, tcp=True)]; L147 (out.udp_client[0], out.tcp_client[0]) == ('127.0.0.5', '127.0.0.6')
- test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header (150) — L170 reply == FakeUnbound(ZONE).answer(query); L171 headers == [proxyv2.header(client, server, tcp=True)]; L172 client[0] == '127.0.0.7'
- test_tcp_clients_over_the_cap_are_closed_unread_without_a_module (175) — L197 asyncio.run(scenario()) == (b'', 1)
- test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module (200) — L220 asyncio.run(scenario()) == (1, [])
- test_no_module_is_off_unless_asked_for (226) — L227 pfb_dns_proxy.parse_args([]).no_module is False; L228 pfb_dns_proxy.parse_args(['--no-module']).no_module is True
- boots (232) — Delegates or observes completion. No inline assertion.
- _serve_and_ask (249) — Delegates or observes completion. No inline assertion.
- test_the_module_boots_and_the_observer_socket_exists_only_with_a_module (283) — L293 boots == ([str(module_dir)] if booted_from_module_dir else []); L294 (observed, asked, [rr.rdata for rr in dnswire.parse(reply).answers]) == (observer, forwarded, [answer])
- test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir (298) — L306 [rr.rdata for rr in dnswire.parse(reply).answers] == [BLOCKED_ADDRESS]; L307 (observer, forwarded) == (False, 1)
- test_the_real_process_starts_with_no_module_dir_forwards_and_stops_cleanly_on_sigterm (310) — L317 (reply.id, reply.rcode) == (13589, 2); L316 not (tmp_path / pfb_dns_proxy.OBSERVER_SOCKET).exists()
- __init__ (63) — Delegates or observes completion. No inline assertion.
- datagram_received (66) — Delegates or observes completion. No inline assertion.
- forward (84) — Delegates or observes completion. No inline assertion.
- silent (96) — Delegates or observes completion. No inline assertion.
- scenario (126) — Delegates or observes completion. No inline assertion.
- scenario (159) — Delegates or observes completion. No inline assertion.
- scenario (176) — Delegates or observes completion. No inline assertion.
- scenario (201) — Delegates or observes completion. No inline assertion.
- boot_without_log_files (237) — Delegates or observes completion. No inline assertion.
- scenario (253) — Delegates or observes completion. No inline assertion.

### test_listen_errors.py

- busy_port (38) — Delegates or observes completion. No inline assertion.
- no_boot (45) — Delegates or observes completion. No inline assertion.
- quiet_boot (51) — Delegates or observes completion. No inline assertion.
- _serve (65) — Delegates or observes completion. No inline assertion.
- _skip_lines (89) — Delegates or observes completion. No inline assertion.
- _dot_config (93) — Delegates or observes completion. No inline assertion.
- test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served (107) — L119 bound == [('127.0.0.1', busy_port)]; L120 answers == [DNSBL_VIP4]; L122 _skip_lines(err) == [SKIPPED.format(host=host, port=busy_port, reason=reason)]; L123 'Traceback' not in err
- test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list (126) — L133 bound == [('127.0.0.1', busy_port)]; L134 _skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.2', port=busy_port, reason=IN_USE)]
- test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served (137) — L151 [address for address in bound if address[1] == tls_port] == [('127.0.0.1', tls_port)]; L152 len(bound) == 3; L153 _skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.2', port=tls_port, reason=IN_USE)]
- test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners (156) — L170 [port for _, port in bound if port == tls_port] == []; L171 len(bound) == 1 and answers == [DNSBL_VIP4]; L172 _skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.1', port=tls_port, reason=IN_USE)]
- test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving (180) — L194 len(bound) == 1 and answers == [DNSBL_VIP4]; L197 line.startswith(DOT_OFF + str(config)) and reason in line; L198 'Traceback' not in err
- test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting (201) — L206 pfb_dns_proxy.main(argv) == 1; L208 capfd.readouterr().err.splitlines() == [SKIPPED.format(host='127.0.0.2', port=busy_port, reason=IN_USE), SKIPPED.format(host='203.0.113.9', port=busy_port, reason=NOT_ON_THIS_BOX), NONE_BOUND]
- test_the_real_process_exits_1_with_one_line_per_address_when_none_can_be_bound (215) — L231 (run.returncode, run.stdout, run.stderr.splitlines()) == (1, '', expected)
- boot_without_log_files (55) — Delegates or observes completion. No inline assertion.
- scenario (69) — Delegates or observes completion. No inline assertion.

### test_integration_unbound.py

- _conf (71) — Delegates or observes completion. No inline assertion.
- _docker (140) — Delegates or observes completion. No inline assertion.
- _free_port (149) — Delegates or observes completion. No inline assertion.
- _run_unbound (173) — Delegates or observes completion. No inline assertion.
- unbound (207) — Delegates or observes completion. No inline assertion.
- observed_unbound (213) — Delegates or observes completion. No inline assertion.
- slow_authoritative (222) — Delegates or observes completion. No inline assertion.
- _through_frontend (230) — Delegates or observes completion. No inline assertion.
- _answers (246) — Delegates or observes completion. No inline assertion.
- _dnsbl_rows (250) — Delegates or observes completion. No inline assertion.
- test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it (254) — L265 _answers(blocked) == [(BLOCKED, dnswire.TYPE_A, VIP4)]; L266 _answers(allowed) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))]; L268 [line for line in logged if 'blocked.example' in line] == []; L269 [row[2] for row in _dnsbl_rows(booted)] == ['blocked.example']
- test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client (272) — L288 any((f'{ALLOWED_CLIENT} {ALLOWED} A IN' in line for line in logged)); L285 (parsed.rcode, parsed.flags & dnswire.RA) == (0, dnswire.RA); L286 _answers(reply) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))]
- test_client_in_a_refused_subnet_gets_refused_through_the_proxy (291) — L298 [dnswire.parse(reply).rcode for reply in (udp, tcp)] == [5, 5]; L299 [dnswire.parse(reply).answers for reply in (udp, tcp)] == [[], []]
- test_cname_chain_reaching_a_blocked_name_gets_the_block_answer (302) — L309 _answers(reply) == [('alias.example.', dnswire.TYPE_A, VIP4)]; L312 (row[0], row[2], row[3]) == ('DNSBL-python', 'alias.example', ALLOWED_CLIENT)
- test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address (315) — L324 _answers(reply) == [('duck.example.', dnswire.TYPE_CNAME, dnswire.encode_name('safe.duck.example.')), ('safe.duck.example.', dnswire.TYPE_A, bytes([192, 0, 2, 88]))]; L329 any((f'{ALLOWED_CLIENT} duck.example. A IN' in line for line in logged))
- test_safesearch_target_without_an_address_gets_the_modules_baked_address (340) — L349 _answers(reply) == [(name, dnswire.TYPE_A, bytes((int(octet) for octet in baked.split('.'))))]
- test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client (353) — L375 _answers(blocked) == [(BLOCKED, dnswire.TYPE_A, VIP4)]; L376 _answers(allowed) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))]; L378 [line for line in logged if 'blocked.example' in line] == []; L379 not any((f'127.0.0.1 {ALLOWED}' in line for line in logged)); L380 [row[2] for row in _dnsbl_rows(booted)] == ['blocked.example']
- test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client (389) — L408 any((f'{ALLOWED_CLIENT} {BLOCKED} A IN' in line for line in logged)); L409 not any((f'127.0.0.1 {BLOCKED}' in line for line in logged)); L406 _answers(reply) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))]
- test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client (412) — L431 _answers(asyncio.run(main())) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))]; L433 not any((f'127.0.0.1 {BLOCKED}' in line for line in logged))
- test_the_real_process_starts_with_no_pfb_unbound_py_and_forwards_to_a_real_unbound (436) — L444 _answers(reply) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))]
- test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer (453) — L481 [(row[2], row[3]) for row in _dnsbl_rows(gp_booted)] == [(n.rstrip('.'), FILTERED_CLIENT) for n in names]; L473 _answers(by_client[FILTERED_CLIENT]) == [(name, dnswire.TYPE_A, VIP4)]; L474 _answers(by_client[BYPASSED_CLIENT]) == [(name, dnswire.TYPE_CNAME, dnswire.encode_name(BLOCKED)), (BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))]
- _fresh (551) — Delegates or observes completion. No inline assertion.
- _upstream_blocks (556) — Delegates or observes completion. No inline assertion.
- _logged_through (562) — Delegates or observes completion. No inline assertion.
- test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound (570) — L589 set(rows) == {('Upstream_Block', label, feed, ALLOWED_CLIENT, 'A')}; L590 signature.retried or len(rows) == 1; L586 rows == []
- test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp (593) — L609 _upstream_blocks(fwd_booted, udp_name) == [(*block, ALLOWED_CLIENT, 'A')]; L610 _upstream_blocks(fwd_booted, tcp_name) == [(*block, ALLOWED_CLIENT_TCP, 'A')]
- test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers (613) — L634 (fetched, asked_upstream()) == (1, 1); L635 _upstream_blocks(fwd_booted, name) == [('Upstream_Block', 'EDE15 (Blocked)', 'Blocked', ALLOWED_CLIENT, 'A')]
- _ede_codes (638) — Delegates or observes completion. No inline assertion.
- test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists (655) — L668 (reply.rcode, bool(reply.flags & dnswire.RA), bool(reply.flags & dnswire.AA), _ede_codes(reply)) == (NXDOMAIN, True, False, [])
- __init__ (104) — Delegates or observes completion. No inline assertion.
- _pump (116) — L117 self._proc.stdout is not None
- mark (123) — Delegates or observes completion. No inline assertion.
- wait_for (127) — Delegates or observes completion. No inline assertion.
- close (134) — Delegates or observes completion. No inline assertion.
- __init__ (156) — Delegates or observes completion. No inline assertion.
- socket_path (168) — Delegates or observes completion. No inline assertion.
- main (233) — Delegates or observes completion. No inline assertion.
- scenario (259) — Delegates or observes completion. No inline assertion.
- scenario (277) — Delegates or observes completion. No inline assertion.
- scenario (292) — Delegates or observes completion. No inline assertion.
- scenario (305) — Delegates or observes completion. No inline assertion.
- scenario (320) — Delegates or observes completion. No inline assertion.
- scenario (345) — Delegates or observes completion. No inline assertion.
- main (364) — Delegates or observes completion. No inline assertion.
- main (394) — Delegates or observes completion. No inline assertion.
- main (423) — Delegates or observes completion. No inline assertion.
- scenario (466) — Delegates or observes completion. No inline assertion.
- scenario (577) — Delegates or observes completion. No inline assertion.
- scenario (601) — Delegates or observes completion. No inline assertion.
- asked_upstream (622) — Delegates or observes completion. No inline assertion.
- scenario (625) — Delegates or observes completion. No inline assertion.
- scenario (664) — Delegates or observes completion. No inline assertion.

### test_hostile.py

- _hdr (41) — Delegates or observes completion. No inline assertion.
- _null_rr (45) — Delegates or observes completion. No inline assertion.
- _chain_of_questions (49) — Delegates or observes completion. No inline assertion.
- _wide_name_questions (60) — Delegates or observes completion. No inline assertion.
- _pointer_chain_rrs (65) — Delegates or observes completion. No inline assertion.
- _resolve_timed (76) — Delegates or observes completion. No inline assertion.
- test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds (89) — L93 time.perf_counter() - started < SLOW; L91 pytest.raises(dnswire.WireError, match='pointer')
- test_a_chain_of_100_compression_pointers_is_still_a_name (96) — L98 [rr.name for rr in message.answers] == ['a.'] * 100
- test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed (106) — L110 reply is not None and len(reply) == 12; L112 (parsed.id, parsed.rcode, parsed.flags & (dnswire.QR | dnswire.RD)) == (43981, 1, dnswire.QR | dnswire.RD); L113 elapsed < SLOW
- test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr (117) — L122 reply is not None; L123 (len(reply) == 12 and dnswire.parse(reply).rcode == 1) is formerr; L124 formerr or dnswire.parse(reply).answers
- test_a_truncated_packet_with_qr_set_is_dropped_not_answered_with_formerr (130) — L132 _resolve_timed(booted, truncated_response)[0] is None
- test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line (146) — L174 (forwarded, answered) == (4, 4); L175 [dnswire.parse(reply).rcode for reply in replies] == [2, 2, 2, 2]; L176 len([w for w in warnings if 'in flight' in str(w)]) == 1
- test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail (179) — L202 dnswire.parse(asyncio.run(scenario())).rcode == 2; L203 errors == [] and len(warnings) == 1
- test_a_tcp_client_that_stops_reading_loses_its_connection (209) — Delegates or observes completion. No inline assertion.
- test_a_hung_test_is_failed_by_the_alarm_instead_of_stalling_the_run (243) — L256 run.returncode == 1 and 'test exceeded 1 s' in run.stdout
- test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once (279) — L299 [(dnswire.parse(r).id, dnswire.parse(r).rcode, len(dnswire.parse(r).answers)) for r in replies] == [(1, 0, 1), (2, 0, 1)]; L303 connections == 2
- test_the_question_class_reaches_the_module (306) — L317 seen[0] == 3
- test_a_name_first_written_beyond_the_14_bit_pointer_range_is_never_a_pointer_target (320) — L324 len(wire) > 16384 + 40; L325 [rr.name for rr in dnswire.parse(wire).answers] == ['a.example.', 'x.late.example.', 'y.late.example.']
- _reply_for (349) — Delegates or observes completion. No inline assertion.
- _asked_over_udp (356) — Delegates or observes completion. No inline assertion.
- test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives (374) — L382 (reply.id, reply.rcode) == (4660, 0); L383 [rr.rdata for rr in reply.answers] == [bytes([192, 0, 2, 77])]
- test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout (387) — L395 (reply.id, reply.rcode, reply.answers) == (4660, 2, [])
- scenario (77) — Delegates or observes completion. No inline assertion.
- __init__ (139) — Delegates or observes completion. No inline assertion.
- datagram_received (142) — Delegates or observes completion. No inline assertion.
- scenario (152) — Delegates or observes completion. No inline assertion.
- out_of_descriptors (188) — Delegates or observes completion. No inline assertion.
- scenario (193) — Delegates or observes completion. No inline assertion.
- drain_that_never_finishes_on_the_server_side (213) — Delegates or observes completion. No inline assertion.
- scenario (220) — Delegates or observes completion. No inline assertion.
- _tcp_client (265) — Delegates or observes completion. No inline assertion.
- scenario (280) — Delegates or observes completion. No inline assertion.
- spy (310) — Delegates or observes completion. No inline assertion.
- __init__ (336) — Delegates or observes completion. No inline assertion.
- connection_made (340) — Delegates or observes completion. No inline assertion.
- datagram_received (343) — L344 self.transport is not None
- scenario (359) — Delegates or observes completion. No inline assertion.
- script (377) — Delegates or observes completion. No inline assertion.
- script (390) — Delegates or observes completion. No inline assertion.

### test_frontend_e2e.py

- _resolve (49) — Delegates or observes completion. No inline assertion.
- _answers (54) — Delegates or observes completion. No inline assertion.
- _log_rows (58) — Delegates or observes completion. No inline assertion.
- test_blocked_name_gets_the_block_answer_and_never_reaches_unbound (65) — L69 (reply.id, reply.rcode, reply.flags & (dnswire.QR | dnswire.RD | dnswire.RA)) == (48879, 0, dnswire.QR | dnswire.RD | dnswire.RA); L74 reply.questions == dnswire.parse(query).questions; L75 _answers(reply) == [(BLOCKED, dnswire.TYPE_A, VIP4)]; L76 unbound.queries == []
- test_blocked_aaaa_gets_the_ipv6_block_address (79) — L81 [(rr.rtype, rr.rdata) for rr in reply.answers] == [(dnswire.TYPE_AAAA, ipaddress.IPv6Address(DNSBL_IPV6).packed)]
- test_blocked_type_without_an_address_gets_nodata_with_soa (86) — L89 (reply.rcode, reply.answers) == (0, []); L90 [(rr.name, rr.rtype) for rr in reply.authority] == [(BLOCKED, dnswire.TYPE_SOA)]; L91 reply.authority[0].rdata.startswith(b'\x03pfb\x07invalid\x00'); L92 unbound.queries == []
- test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns (95) — L98 reply.flags & dnswire.RD == 0; L99 reply.questions[0].name == 'BlOcKeD.ExAmPlE.'; L100 reply.answers[0].name == 'BlOcKeD.ExAmPlE.'; L101 [rr.rtype for rr in reply.additional] == [dnswire.TYPE_OPT]
- test_block_is_logged_with_the_feed_and_the_client_address (104) — L107 (row[0], row[2], row[3], row[-1]) == ('DNSBL-python', 'blocked.example', CLIENT, 'A'); L108 'TestFeed' in row and 'TestGroup' in row
- test_noaaaa_answer_is_nodata_and_fires_the_reply_callback (111) — L122 (reply.rcode, reply.answers, [rr.rtype for rr in reply.authority]) == (0, [], [dnswire.TYPE_SOA]); L123 unbound.queries == []; L124 [(rep is not None, rcode, addr) for rep, rcode, addr in calls] == [(True, 0, CLIENT)]
- test_python_control_txt_answer_round_trips_through_the_codec (127) — L133 (name, rtype, rdata) == ('python_control_fail.', dnswire.TYPE_TXT, bytes([len(text)]) + text.encode())
- test_allowed_name_is_forwarded_and_the_reply_relayed_byte_for_byte (139) — L143 unbound.queries == [query]; L144 reply == FakeUnbound(ZONE).answer(query); L145 _answers(dnswire.parse(reply)) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))]; L146 _log_rows(booted, 'dnsbl.log') == []
- test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ (149) — L166 _resolve(booted, build_query(ALLOWED, qid=3084, edns=True), forward) == upstream_reply
- test_forwarded_reply_is_logged_against_the_client_not_the_proxy (169) — L172 'allowed.example' in row and CLIENT in row and ('192.0.2.77' in row); L173 '127.0.0.1' not in row
- test_cname_chain_reaching_a_blocked_name_gets_the_block_answer (176) — L180 unbound.queries == [query]; L181 reply != FakeUnbound(ZONE).answer(query); L182 _answers(dnswire.parse(reply or b'')) == [('alias.example.', dnswire.TYPE_A, VIP4)]; L184 (row[2], row[3]) == ('alias.example', CLIENT)
- test_cname_chain_to_an_allowed_name_is_relayed_unchanged (187) — L189 _resolve(booted, query, FakeUnbound(ZONE)) == FakeUnbound(ZONE).answer(query)
- test_non_query_opcode_bypasses_the_module_and_goes_to_unbound (192) — L200 _resolve(booted, notify, forward) == b'canned'; L201 seen == [notify]; L202 booted.log == []
- test_header_only_query_without_a_question_gets_formerr (208) — L211 (reply.id, reply.rcode, reply.flags & dnswire.QR) == (16962, 1, dnswire.QR)
- test_query_with_a_broken_question_gets_formerr (214) — L216 dnswire.parse(_resolve(booted, wire, FakeUnbound(ZONE)) or b'').rcode == 1
- test_packets_that_are_not_queries_are_dropped (219) — L222 _resolve(booted, response, unbound) is None; L223 _resolve(booted, b'\x124\x01', unbound) is None; L224 unbound.queries == []
- test_unbound_not_answering_gives_servfail (227) — L233 (reply.id, reply.rcode, reply.questions) == (2827, 2, dnswire.parse(query).questions)
- test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused (236) — L243 _resolve(booted, build_query(ALLOWED), forward) == refused; L245 'Refused' in row and CLIENT in row
- test_unparseable_unbound_reply_gives_servfail (248) — L252 dnswire.parse(_resolve(booted, build_query(ALLOWED), garbage) or b'').rcode == 2
- test_module_exception_gives_servfail (255) — L261 dnswire.parse(_resolve(booted, build_query(ALLOWED), unbound) or b'').rcode == 2; L262 unbound.queries == []
- test_module_error_state_gives_servfail (265) — L271 dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2
- test_restart_next_without_a_planted_cname_referral_gives_servfail (274) — L282 dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2
- test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records (285) — L299 (reply.rcode, reply.answers, reply.authority) == (3, [], [])
- test_finished_without_any_message_is_servfail (302) — L308 dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2
- test_servfail_goes_to_the_servfail_callback_not_the_reply_callback (311) — L330 kinds == ['reply_servfail']
- test_proxy_endpoints_share_one_family_and_drop_scope_ids (346) — L349 pfb_dns_proxy.proxy_endpoints(client, local) == expected
- test_shutdown_gives_back_the_stderr_init_standard_replaced (352) — L364 sys.stderr is before; L361 sys.stderr is not before
- test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing (367) — L376 getattr(handler, 'stream', None) is sys.__stderr__; L381 logging.root.handlers == []
- test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage (384) — L385 pfb_dns_proxy.parse_hostport('127.0.0.1:5353') == ('127.0.0.1', 5353); L386 pfb_dns_proxy.parse_hostport('[::1]:5353') == ('::1', 5353); L388 pytest.raises(ValueError)
- test_cli_defaults_match_the_documented_contract (392) — L394 (args.listen, args.port, args.upstream, args.module_dir) == (None, 53, '127.0.0.1:5353', '/var/unbound'); L396 (args.listen, args.port) == (['127.0.0.1', '::1'], 5300)
- test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header (402) — L425 (out.udp_allowed, out.tcp_allowed) == (expected, expected); L426 out.headers == [proxyv2.header(out.udp_client, out.server, tcp=False), proxyv2.header(out.tcp_client, out.server, tcp=True)]; L430 out.udp_client[0] == '127.0.0.5' and out.tcp_client[0] == '127.0.0.6'; L423 _answers(dnswire.parse(blocked)) == [(BLOCKED, dnswire.TYPE_A, VIP4)]; L413 upstream.headers == []
- test_tcp_client_connection_reuses_one_upstream_connection_and_header (433) — L452 [dnswire.parse(reply).id for reply in replies] == [1, 2]; L453 len(headers) == 1
- test_udp_query_unanswered_by_unbound_gets_servfail (456) — L467 (reply.id, reply.rcode) == (9, 2)
- test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down (470) — L502 _answers(dnswire.parse(reply)) == [(BLOCKED, dnswire.TYPE_A, VIP4)]; L503 booted_modules[0] is not before; L504 sys.modules.get('pfb_unbound') is before
- spy (115) — Delegates or observes completion. No inline assertion.
- forward (163) — Delegates or observes completion. No inline assertion.
- forward (195) — Delegates or observes completion. No inline assertion.
- silent (228) — Delegates or observes completion. No inline assertion.
- forward (240) — Delegates or observes completion. No inline assertion.
- garbage (249) — Delegates or observes completion. No inline assertion.
- explode (256) — Delegates or observes completion. No inline assertion.
- fail (266) — Delegates or observes completion. No inline assertion.
- restart (277) — Delegates or observes completion. No inline assertion.
- nxdomain_block (290) — Delegates or observes completion. No inline assertion.
- finish_empty (303) — Delegates or observes completion. No inline assertion.
- recorder (316) — Delegates or observes completion. No inline assertion.
- silent (326) — Delegates or observes completion. No inline assertion.
- scenario (405) — L413 upstream.headers == []
- scenario (434) — Delegates or observes completion. No inline assertion.
- scenario (457) — Delegates or observes completion. No inline assertion.
- boot_without_log_files (479) — Delegates or observes completion. No inline assertion.
- scenario (490) — Delegates or observes completion. No inline assertion.
- record (317) — Delegates or observes completion. No inline assertion.

### test_dot.py

- _write_config (47) — Delegates or observes completion. No inline assertion.
- test_enabled_resolver_gives_its_port_certificate_and_key (59) — L61 (settings.port, settings.chain_pem, settings.key_pem) == (8853, CRT, KEY)
- test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port (68) — L71 pfsense_dot.read_settings(_write_config(tmp_path, tlsport=tlsport)).port == expected
- test_the_ca_chain_follows_the_certificate_as_unbound_is_given_it (74) — L81 settings.chain_pem == b'\n'.join([CRT, CA1, CA2])
- test_a_ca_chain_that_loops_or_breaks_ends_instead_of_hanging (84) — L86 pfsense_dot.read_settings(_write_config(tmp_path, entries=looping)).chain_pem == b'\n'.join([CRT, CA1]); L88 pfsense_dot.read_settings(_write_config(tmp_path, entries=broken)).chain_pem == CRT
- test_a_resolver_that_cannot_serve_dot_is_a_clear_error (116) — L123 str(path) in str(error.value); L121 pytest.raises(pfsense_dot.DotConfigError, match=message)
- test_the_resolvers_own_dot_switch_does_not_decide_whether_dot_is_served (126) — L133 '<enablessl' not in without_switch.read_text(encoding='utf-8'); L134 '<enablessl' in with_switch.read_text(encoding='utf-8'); L136 settings == pfsense_dot.read_settings(with_switch); L137 (settings.port, settings.chain_pem, settings.key_pem) == (8853, CRT, KEY)
- test_a_missing_or_malformed_config_is_a_clear_error (140) — L141 pytest.raises(pfsense_dot.DotConfigError, match=re.escape(str(tmp_path / 'absent.xml'))); L145 pytest.raises(pfsense_dot.DotConfigError, match='not well-formed XML')
- test_the_context_is_loaded_from_private_files_that_do_not_outlive_it (152) — L167 seen == [(448, 384, 384)]; L168 [p.exists() for p in paths] == [False, False] and (not paths[0].parent.exists()); L169 context.minimum_version == ssl.TLSVersion.TLSv1_2; L170 context.protocol == ssl.PROTOCOL_TLS_SERVER
- test_a_certificate_that_does_not_load_is_a_clear_error (173) — L175 pytest.raises(pfsense_dot.DotConfigError, match='cannot load'); L178 pytest.raises(pfsense_dot.DotConfigError, match='cannot load')
- test_the_temporary_key_files_are_gone_after_a_failed_load (183) — L209 [[name.startswith('pfb-dot-') for name in names] for names in during_load] == [[True]]; L210 list(scratch.iterdir()) == []; L193 b'ENCRYPTED' in settings.key_pem; L207 pytest.raises(pfsense_dot.DotConfigError)
- test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address (216) — L257 dot == ('127.0.0.1', port) and plain[1] != port; L258 [(rr.name, rr.rtype, rr.rdata) for rr in dnswire.parse(blocked).answers] == [(BLOCKED, 1, VIP4)]; L259 headers_after_block == []; L260 allowed == FakeUnbound(ZONE).answer(build_query(ALLOWED)); L261 client[0] == '127.0.0.5'; L262 headers == [proxyv2.header(client, dot, tcp=True)]
- test_tls_1_2_and_1_3_clients_are_both_served (268) — L287 (dnswire.parse(reply).rcode, version) == (0, negotiated)
- test_cli_dot_options_default_to_off_and_pfsenses_config_path (293) — L295 (args.dot, args.pfsense_config) == (False, '/cf/conf/config.xml'); L297 (args.dot, args.pfsense_config) == (True, '/tmp/c.xml')
- test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving (300) — L306 b'ENCRYPTED' in key; L342 (status, answered) == (0, 1); L344 error.startswith('pfb_dns_proxy error: DNS over TLS is off, serving plain DNS only: '); L346 '(DoT)' not in listening; L347 'Enter PEM pass phrase' not in text and 'Traceback' not in text; L321 child.stderr is not None
- spy (159) — Delegates or observes completion. No inline assertion.
- refuse (199) — Delegates or observes completion. No inline assertion.
- spy (202) — Delegates or observes completion. No inline assertion.
- boot_without_log_files (230) — Delegates or observes completion. No inline assertion.
- scenario (237) — Delegates or observes completion. No inline assertion.
- scenario (275) — Delegates or observes completion. No inline assertion.

### test_dnswire.py

- _hdr (15) — Delegates or observes completion. No inline assertion.
- _rr (19) — Delegates or observes completion. No inline assertion.
- _response (23) — Delegates or observes completion. No inline assertion.
- test_encode_query_matches_hand_built_bytes (44) — L46 dnswire.encode(message) == _hdr(1, flags=256) + WWW + b'\x00\x01\x00\x01'
- test_parse_hand_built_query (49) — L51 (message.id, message.flags, message.rcode, message.opcode) == (43981, 256, 0, 0); L52 message.questions == [Question('www.example.com.', dnswire.TYPE_AAAA, IN)]; L53 message.answers == message.authority == message.additional == []
- test_response_round_trips_and_compresses_owner_names (56) — L59 wire.count(b'\xc0\x0c') == 4; L60 b'\xc0\x10' in wire; L62 [rr.rtype for rr in message.answers] == [dnswire.TYPE_A, dnswire.TYPE_AAAA, dnswire.TYPE_CNAME, dnswire.TYPE_TXT]; L68 message.answers[0] == RR('www.example.com.', dnswire.TYPE_A, IN, 300, bytes([192, 0, 2, 1])); L69 message.answers[2].rdata == b'\x06target\x07example\x03com\x00'; L70 message.answers[3].rdata == b'\x0bhello world'; L71 message.authority[0].rtype == dnswire.TYPE_SOA; L72 dnswire.encode(message) == wire
- test_parse_expands_compression_pointers_inside_rdata (75) — L82 [rr.rdata for rr in message.answers] == [b'\x03www\x07example\x00', struct.pack('!H', 10) + b'\x04mail\x07example\x00', b'\x02ns\x07example\x00\x05admin\x07example\x00' + struct.pack('!IIIII', 1, 2, 3, 4, 5)]
- test_parse_keeps_rdata_of_types_that_may_not_be_compressed (89) — L92 message.answers[0].rdata == srv
- test_parse_ignores_bytes_after_the_last_record (95) — L97 len(message.questions) == 1
- test_names_round_trip_escaped_labels (100) — L102 dnswire.encode_name('a\\.b.example.') == wire; L104 message.questions[0].name == 'a\\.b.example.'; L106 nonprintable.questions[0].name == '\\001.'
- test_opt_record_marks_edns_and_carries_the_do_bit (109) — L111 (opt.name, opt.rtype, opt.rclass, opt.ttl, opt.rdata) == ('.', dnswire.TYPE_OPT, 1232, 32768, b''); L113 dnswire.parse(wire).additional == [opt]
- test_rr_from_text_builds_the_wire_rdata (133) — L135 (rr.name, rr.rtype, rr.rclass, rr.rdata) == (text.split()[0], rtype, IN, rdata); L136 rr.ttl == int(text.split()[1])
- test_rr_from_text_rejects_what_it_cannot_encode (153) — L154 pytest.raises(ValueError)
- test_every_truncation_of_a_valid_response_is_rejected (162) — L163 pytest.raises(WireError)
- test_pointer_to_itself_is_rejected (167) — L168 pytest.raises(WireError, match='backwards')
- test_forward_pointer_is_rejected (172) — L173 pytest.raises(WireError, match='backwards')
- test_two_pointers_aimed_at_each_other_are_rejected (177) — L180 pytest.raises(WireError)
- test_truncated_pointer_is_rejected (184) — L185 pytest.raises(WireError)
- test_label_longer_than_63_or_reserved_type_is_rejected (190) — L193 pytest.raises(WireError, match='reserved')
- test_encoding_a_label_longer_than_63_is_rejected (197) — L198 pytest.raises(ValueError, match='label')
- test_name_of_255_octets_is_accepted_and_256_is_not (202) — L204 dnswire.parse(_hdr(1) + longest + b'\x00\x01\x00\x01').questions[0].name == 'a.' * 127; L205 pytest.raises(WireError, match='255'); L207 pytest.raises(ValueError, match='255')
- test_empty_label_in_the_middle_of_a_name_is_rejected (211) — L212 pytest.raises(ValueError)
- test_question_count_zero_parses_to_no_questions (216) — L218 message.questions == []
- test_header_counts_larger_than_the_packet_are_rejected_before_parsing (221) — L222 pytest.raises(WireError, match='count')
- test_header_shorter_than_twelve_bytes_is_rejected (226) — L227 pytest.raises(WireError, match='header')
- test_rdlength_beyond_the_packet_is_rejected (231) — L233 pytest.raises(WireError, match='rdata')
- test_name_inside_rdata_that_runs_past_rdlength_is_rejected (237) — L240 pytest.raises(WireError, match='rdata')

### test_connection_limits.py

- _listener (66) — Delegates or observes completion. No inline assertion.
- listener (74) — Delegates or observes completion. No inline assertion.
- dot_listener (79) — Delegates or observes completion. No inline assertion.
- _framed (83) — Delegates or observes completion. No inline assertion.
- _ask (87) — Delegates or observes completion. No inline assertion.
- _until_closed (95) — Delegates or observes completion. No inline assertion.
- _served (108) — L112 (reply.id, reply.rcode) == (qid, 0)
- _slot_freed (116) — Delegates or observes completion. No inline assertion.
- _handshake_outcome (124) — Delegates or observes completion. No inline assertion.
- _hello_answer (134) — Delegates or observes completion. No inline assertion.
- _turned_away (150) — L159 listener.tls; L163 not listener.tls
- _tracebacks_logged (175) — Delegates or observes completion. No inline assertion.
- _overload_lines (181) — Delegates or observes completion. No inline assertion.
- test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working (188) — L214 turned_away == [b'', b'']; L215 upstream_connections == 2; L216 kept == (3, 0); L217 len(_overload_lines(warnings)) == 1; L218 'TCP client limit of 2' in _overload_lines(warnings)[0]
- test_a_new_overload_after_the_clients_drained_is_logged_again (221) — L242 asyncio.run(scenario()) == [1, 2]
- test_the_default_idle_timeout_is_30_seconds (245) — L247 pfb_dns_proxy.TCP_IDLE_TIMEOUT == 30.0
- test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout (250) — L270 (over_cap, silent_sent) == (b'', b''); L271 reply == (5, 0)
- test_the_tcp_cap_does_not_limit_udp (274) — L284 (reply.id, reply.rcode, len(reply.answers)) == (6, 0, 1)
- test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot (300) — L309 [writer.closed for writer in writers] == [True, True, True]; L310 frontend._clients == set()
- test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes (316) — L335 asyncio.run(scenario()) == ('refused during the handshake', b'', 2)
- test_a_dot_client_still_in_its_handshake_holds_a_slot (338) — L350 asyncio.run(scenario()) == 'refused during the handshake'
- test_the_default_handshake_deadline_is_10_seconds (356) — L357 pfb_dns_proxy.TLS_HANDSHAKE_TIMEOUT == 10.0
- test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed (360) — L378 asyncio.run(scenario()) == (b'', (5, 0))
- test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served (381) — L407 sent == b'' or sent[0] == 21; L408 dnswire.parse(reply).id == 8; L409 _tracebacks_logged(caplog, capfd.readouterr().err) == []
- _a_real_traceback (415) — Delegates or observes completion. No inline assertion.
- test_the_traceback_predicate_flags_a_log_that_has_one (423) — L428 TRACEBACK_HEADER in text; L438 _tracebacks_logged(caplog, capfd.readouterr().err) != []
- test_the_traceback_predicate_passes_a_log_without_one (441) — L447 _tracebacks_logged(caplog, capfd.readouterr().err) == []
- __init__ (36) — Delegates or observes completion. No inline assertion.
- _tcp_client (40) — Delegates or observes completion. No inline assertion.
- start (53) — Delegates or observes completion. No inline assertion.
- connect (60) — Delegates or observes completion. No inline assertion.
- scenario (194) — Delegates or observes completion. No inline assertion.
- scenario (227) — Delegates or observes completion. No inline assertion.
- scenario (255) — Delegates or observes completion. No inline assertion.
- scenario (275) — Delegates or observes completion. No inline assertion.
- __init__ (290) — Delegates or observes completion. No inline assertion.
- get_extra_info (293) — Delegates or observes completion. No inline assertion.
- close (296) — Delegates or observes completion. No inline assertion.
- scenario (304) — Delegates or observes completion. No inline assertion.
- scenario (321) — Delegates or observes completion. No inline assertion.
- scenario (339) — Delegates or observes completion. No inline assertion.
- scenario (365) — Delegates or observes completion. No inline assertion.
- scenario (392) — Delegates or observes completion. No inline assertion.

### hang_guard.py

- hang_guard (19) — Delegates or observes completion. No inline assertion.
- on_alarm (22) — Delegates or observes completion. No inline assertion.

### frontend_helpers.py

- build_query (30) — Delegates or observes completion. No inline assertion.
- _bind_strict (45) — Delegates or observes completion. No inline assertion.
- serve_plain (58) — Delegates or observes completion. No inline assertion.
- serve_dot (63) — Delegates or observes completion. No inline assertion.
- _upstream_reply (87) — Delegates or observes completion. No inline assertion.
- split_proxy_header (173) — Delegates or observes completion. No inline assertion.
- udp_exchange (244) — Delegates or observes completion. No inline assertion.
- tcp_exchange (260) — Delegates or observes completion. No inline assertion.
- udp_concurrent (275) — Delegates or observes completion. No inline assertion.
- tcp_concurrent (295) — Delegates or observes completion. No inline assertion.
- running_proxy (321) — L334 child.stderr is not None; L342 port is not None; L345 child.wait(timeout=WATCHDOG) == 0
- __init__ (107) — Delegates or observes completion. No inline assertion.
- answer (112) — Delegates or observes completion. No inline assertion.
- __call__ (124) — Delegates or observes completion. No inline assertion.
- __init__ (135) — Delegates or observes completion. No inline assertion.
- _serve (146) — Delegates or observes completion. No inline assertion.
- close (163) — Delegates or observes completion. No inline assertion.
- __init__ (182) — Delegates or observes completion. No inline assertion.
- __aenter__ (190) — Delegates or observes completion. No inline assertion.
- __aexit__ (198) — L199 self._tcp is not None and self._udp is not None
- _tcp_client (204) — Delegates or observes completion. No inline assertion.
- __init__ (221) — Delegates or observes completion. No inline assertion.
- connection_made (225) — Delegates or observes completion. No inline assertion.
- datagram_received (228) — Delegates or observes completion. No inline assertion.
- __init__ (236) — Delegates or observes completion. No inline assertion.
- datagram_received (239) — Delegates or observes completion. No inline assertion.
- read_reply (305) — Delegates or observes completion. No inline assertion.

### frontend_constants.py

- __init__ (60) — Delegates or observes completion. No inline assertion.
- append (64) — Delegates or observes completion. No inline assertion.
- wait_for (69) — Delegates or observes completion. No inline assertion.

### dot_helpers.py

- free_port (23) — Delegates or observes completion. No inline assertion.
- make_certificate (29) — Delegates or observes completion. No inline assertion.
- b64 (49) — Delegates or observes completion. No inline assertion.
- cert_element (53) — Delegates or observes completion. No inline assertion.
- ca_element (62) — Delegates or observes completion. No inline assertion.
- config_xml (70) — Delegates or observes completion. No inline assertion.
- dot_exchange (87) — Delegates or observes completion. No inline assertion.
- open_dot (115) — Delegates or observes completion. No inline assertion.

### conftest.py

- module_dir (21) — Delegates or observes completion. No inline assertion.
- booted (38) — Delegates or observes completion. No inline assertion.
- safesearch_csv (54) — Delegates or observes completion. No inline assertion.
- ss_booted (60) — Delegates or observes completion. No inline assertion.
- bypass_list (66) — Delegates or observes completion. No inline assertion.
- gp_booted (73) — Delegates or observes completion. No inline assertion.
- forwarding_ini (79) — Delegates or observes completion. No inline assertion.
- fwd_booted (86) — Delegates or observes completion. No inline assertion.
- certificate (92) — Delegates or observes completion. No inline assertion.

## Production decision index in reverse path order

Each entry records the operation and its location. The references at each function identify tests that directly name it. Indirect suite coverage and mutation sensitivity are unverified unless discussed above.

### unbound_shim.py

- L27 MODULE_ID = 0

- L29 RR_TYPE_A = 1

- L30 RR_TYPE_NS = 2

- L31 RR_TYPE_CNAME = 5

- L32 RR_TYPE_PTR = 12

- L33 RR_TYPE_MX = 15

- L34 RR_TYPE_TXT = 16

- L35 RR_TYPE_SIG = 24

- L36 RR_TYPE_AAAA = 28

- L37 RR_TYPE_SRV = 33

- L38 RR_TYPE_DNAME = 39

- L39 RR_TYPE_ANY = 255

- L40 RR_CLASS_IN = 1

- L43 PKT_QR = 1

- L44 PKT_AA = 2

- L45 PKT_TC = 4

- L46 PKT_RD = 8

- L47 PKT_CD = 16

- L48 PKT_RA = 32

- L49 PKT_AD = 64

- L50 _PKT_WIRE = ((PKT_QR, dnswire.QR), (PKT_AA, dnswire.AA), (PKT_TC, dnswire.TC), (PKT_RD, dnswire.RD), (PKT_CD, dnswire.CD), (PKT_RA, dnswire.RA), (PKT_AD, 32))

- L53 RCODE_NOERROR = 0

- L54 RCODE_NXDOMAIN = 3

- L57 MODULE_EVENT_NEW = 0

- L58 MODULE_EVENT_PASS = 1

- L59 MODULE_EVENT_MODDONE = 5

- L60 MODULE_WAIT_MODULE = 2

- L61 MODULE_RESTART_NEXT = 3

- L62 MODULE_WAIT_SUBQUERY = 4

- L63 MODULE_ERROR = 5

- L64 MODULE_FINISHED = 6

- L66 sec_status_unchecked = 0

- L67 sec_status_bogus = 1

- L68 sec_status_indeterminate = 2

- L69 sec_status_insecure = 3

- L70 sec_status_secure = 4

- L72 _MODULE_COUNT = 16

- L75 callbacks: dict[str, Callable[..., Any]] = {}

- L103 register_inplace_cb_reply = _registrar('reply')

- L104 register_inplace_cb_reply_cache = _registrar('reply_cache')

- L105 register_inplace_cb_reply_local = _registrar('reply_local')

- L106 register_inplace_cb_reply_servfail = _registrar('reply_servfail')

- L107 register_inplace_cb_query_response = _registrar('query_response')

- L372 __all__ = ['DNSMessage', 'MODULE_ERROR', 'MODULE_EVENT_MODDONE', 'MODULE_EVENT_NEW', 'MODULE_EVENT_PASS', 'MODULE_FINISHED', 'MODULE_RESTART_NEXT', 'MODULE_WAIT_MODULE', 'MODULE_WAIT_SUBQUERY', 'PKT_AA', 'PKT_AD', 'PKT_CD', 'PKT_QR', 'PKT_RA', 'PKT_RD', 'PKT_TC', 'RCODE_NOERROR', 'RCODE_NXDOMAIN', 'RR_CLASS_IN', 'RR_TYPE_A', 'RR_TYPE_AAAA', 'RR_TYPE_ANY', 'RR_TYPE_CNAME', 'RR_TYPE_DNAME', 'RR_TYPE_MX', 'RR_TYPE_NS', 'RR_TYPE_PTR', 'RR_TYPE_SIG', 'RR_TYPE_SRV', 'RR_TYPE_TXT', 'invalidateQueryInCache', 'log_err', 'log_info', 'log_warn', 'module_env', 'module_qstate', 'query_info', 'register_inplace_cb_query_response', 'register_inplace_cb_reply', 'register_inplace_cb_reply_cache', 'register_inplace_cb_reply_local', 'register_inplace_cb_reply_servfail', 'reply_info', 'sec_status_bogus', 'sec_status_indeterminate', 'sec_status_insecure', 'sec_status_secure', 'sec_status_unchecked', 'storeQueryInCache']

- L424 _MISSING = object()

- L434 _saved: _Saved | None = None

**_log** — Indirect or unexamined.

- L80 print(f'pfb_dns_proxy {level}: {msg}', file=sys.__stderr__, flush=True)

**log_info** — test_unbound_shim.py / test_log_functions_write_to_the_real_stderr

- L84 _log('info', msg)

**log_warn** — test_unbound_shim.py / test_log_functions_write_to_the_real_stderr, test_connection_limits.py / test_the_traceback_predicate_passes_a_log_without_one

- L88 _log('warning', msg)

**log_err** — test_unbound_shim.py / test_log_functions_write_to_the_real_stderr, test_connection_limits.py / test_the_traceback_predicate_flags_a_log_that_has_one

- L92 _log('error', msg)

**_registrar** — Indirect or unexamined.

- L97 callbacks[kind] = callback
- L98 return True
- L100 return register

**storeQueryInCache** — test_unbound_shim.py / test_the_cache_calls_are_no_ops_that_remember_nothing

- L111 return True

**invalidateQueryInCache** — test_unbound_shim.py / test_the_cache_calls_are_no_ops_that_remember_nothing


**_rr_data** — Indirect or unexamined.

- L193 return struct.pack('!H', len(rdata)) + rdata
- L193 struct.pack('!H', len(rdata))
- L193 len(rdata)

**_build_rrsets** — Indirect or unexamined.

- L199 rrsets = RRSets()
- L199 RRSets()
- L200 counts = []
- L203 before = len(rrsets)
- L203 len(rrsets)
- L206 rr.rtype == dnswire.TYPE_OPT
- L208 ttls.append(rr.ttl)
- L209 owner = rr.name.lower()
- L209 rr.name.lower()
- L210 rr.rtype == dnswire.TYPE_RRSIG and len(rr.rdata) >= 2
- L210 len(rr.rdata)
- L211 covered = by_key.get((owner, struct.unpack('!H', rr.rdata[:2])[0], rr.rclass))
- L211 by_key.get((owner, struct.unpack('!H', rr.rdata[:2])[0], rr.rclass))
- L211 struct.unpack('!H', rr.rdata[:2])
- L212 covered is not None
- L213 covered.entry.data.rr_data.append(_rr_data(rr.rdata))
- L213 _rr_data(rr.rdata)
- L214 covered.entry.data.rr_ttl.append(rr.ttl)
- L215 covered.entry.data.rrsig_count += 1
- L217 rrset = by_key.get((owner, rr.rtype, rr.rclass))
- L217 by_key.get((owner, rr.rtype, rr.rclass))
- L218 rrset is None
- L219 rrset = RRSet(RRSetKey(dnswire.type_str(rr.rtype)), RRSetEntry(RRSetData(0, 0, [], [])))
- L219 RRSet(RRSetKey(dnswire.type_str(rr.rtype)), RRSetEntry(RRSetData(0, 0, [], [])))
- L219 RRSetKey(dnswire.type_str(rr.rtype))
- L219 RRSetEntry(RRSetData(0, 0, [], []))
- L219 dnswire.type_str(rr.rtype)
- L219 RRSetData(0, 0, [], [])
- L220 by_key[owner, rr.rtype, rr.rclass] = rrset
- L221 rrsets.append(rrset)
- L222 data = rrset.entry.data
- L223 data.rr_data.insert(data.count, _rr_data(rr.rdata))
- L223 _rr_data(rr.rdata)
- L224 data.rr_ttl.insert(data.count, rr.ttl)
- L225 data.count += 1
- L226 counts.append(len(rrsets) - before)
- L226 len(rrsets)
- L227 return (rrsets, (counts[0], counts[1], counts[2]), min(ttls, default=0))
- L227 min(ttls, default=0)

**fire_reply_callback** — test_unbound_shim.py / test_reply_callback_gets_the_client_address_in_repinfo, test_unbound_shim.py / test_a_raising_reply_callback_is_logged_not_propagated, test_unbound_shim.py / test_firing_a_kind_nobody_registered_is_a_no_op

- L348 callback = callbacks.get(kind)
- L348 callbacks.get(kind)
- L349 callback is None
- L350 return
- L351 qstate.mesh_info.reply_list is not None
- L353 callback(qstate.qinfo, qstate, rep, rcode, None, None, None, repinfo=qstate.mesh_info.reply_list.query_reply)
- L354 catch Exception
- L355 log_err(f'inplace callback {kind} failed: {exc!r}')

**fire_query_response** — test_unbound_shim.py / test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them, test_unbound_shim.py / test_a_raising_query_response_callback_is_logged_not_propagated, test_unbound_shim.py / test_firing_query_response_with_nobody_registered_is_a_no_op

- L361 callback = callbacks.get('query_response')
- L361 callbacks.get('query_response')
- L362 callback is None
- L363 return
- L365 callback(qstate, response)
- L366 catch Exception
- L367 log_err(f'inplace callback query_response failed: {exc!r}')

**install** — test_unbound_shim.py / test_install_injects_names_before_import_and_uninstall_restores, test_unbound_shim.py / test_install_failure_leaves_nothing_behind

- L440 _saved is not None
- L441 raise RuntimeError('shim already installed; uninstall() first')
- L441 RuntimeError('shim already installed; uninstall() first')
- L442 module_dir = os.path.abspath(module_dir)
- L442 os.path.abspath(module_dir)
- L443 _saved = _Saved({name: getattr(builtins, name, _MISSING) for name in __all__}, sys.modules.get('pfb_unbound'), module_dir)
- L443 _Saved({name: getattr(builtins, name, _MISSING) for name in __all__}, sys.modules.get('pfb_unbound'), module_dir)
- L444 sys.modules.get('pfb_unbound')
- L444 getattr(builtins, name, _MISSING)
- L447 setattr(builtins, name, globals()[name])
- L447 globals()
- L448 sys.path.insert(0, module_dir)
- L449 os.chdir(module_dir)
- L451 spec = importlib.util.spec_from_file_location('pfb_unbound', os.path.join(module_dir, 'pfb_unbound.py'))
- L451 importlib.util.spec_from_file_location('pfb_unbound', os.path.join(module_dir, 'pfb_unbound.py'))
- L451 os.path.join(module_dir, 'pfb_unbound.py')
- L452 spec is None or spec.loader is None
- L453 raise ImportError(f'no pfb_unbound.py in {module_dir}')
- L453 ImportError(f'no pfb_unbound.py in {module_dir}')
- L454 module = importlib.util.module_from_spec(spec)
- L454 importlib.util.module_from_spec(spec)
- L455 sys.modules['pfb_unbound'] = module
- L456 spec.loader.exec_module(module)
- L457 catch BaseException
- L458 uninstall()
- L459 raise
- L460 return module

**uninstall** — test_unbound_shim.py / test_install_injects_names_before_import_and_uninstall_restores

- L466 saved, _saved = (_saved, None)
- L467 saved is None
- L468 return
- L469 saved.builtins.items()
- L470 value is _MISSING
- L471 hasattr(builtins, name)
- L471 hasattr(builtins, name)
- L472 delattr(builtins, name)
- L474 setattr(builtins, name, value)
- L475 saved.module is None
- L476 sys.modules.pop('pfb_unbound', None)
- L478 sys.modules['pfb_unbound'] = saved.module
- L479 saved.module_dir in sys.path
- L480 sys.path.remove(saved.module_dir)
- L481 callbacks.clear()

**register** — Indirect or unexamined.

- L97 callbacks[kind] = callback
- L98 return True

**__getitem__** — Indirect or unexamined.

- L149 isinstance(index, int)
- L149 isinstance(index, int)
- L150 return super().__getitem__(index) if 0 <= index < len(self) else None
- L150 0 <= index < len(self)
- L150 super().__getitem__(index)
- L150 len(self)
- L150 super()
- L151 return super().__getitem__(index)
- L151 super().__getitem__(index)
- L151 super()

**__init__** — Indirect or unexamined.

- L156 self.flags = flags
- L157 self.ttl = ttl
- L158 self.security = sec_status_unchecked
- L159 self.an_numrrsets, self.ns_numrrsets, self.ar_numrrsets = counts
- L160 self.rrsets = rrsets
- L161 self.authoritative = 0

**rrset_count** — Indirect or unexamined.

- L165 return len(self.rrsets)
- L165 len(self.rrsets)

**__init__** — Indirect or unexamined.

- L170 self.qname_str = qname_str
- L171 self.qtype = qtype
- L172 self.qclass = qclass

**qname** — Indirect or unexamined.

- L176 return dnswire.encode_name(self.qname_str)
- L176 dnswire.encode_name(self.qname_str)

**qname_list** — Indirect or unexamined.

- L181 return [label.decode('utf-8') for label in dnswire.name_to_labels(self.qname_str)] + ['']
- L181 label.decode('utf-8')
- L181 dnswire.name_to_labels(self.qname_str)

**qtype_str** — Indirect or unexamined.

- L185 return dnswire.type_str(self.qtype)
- L185 dnswire.type_str(self.qtype)

**qclass_str** — Indirect or unexamined.

- L189 return 'IN' if self.qclass == RR_CLASS_IN else f'CLASS{self.qclass}'
- L189 self.qclass == RR_CLASS_IN

**__init__** — Indirect or unexamined.

- L241 self.qinfo = qinfo
- L242 self.answer, self.authority, self.additional = (answer, authority, additional)
- L243 rrsets, counts, ttl = _build_rrsets((answer, authority, additional))
- L243 _build_rrsets((answer, authority, additional))
- L244 self.rep = reply_info(flags, rrsets, counts, ttl)
- L244 reply_info(flags, rrsets, counts, ttl)
- L245 self.rep.authoritative = 1 if flags & dnswire.AA else 0
- L245 flags & dnswire.AA

**from_message** — test_unbound_shim.py / test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata, test_unbound_shim.py / test_upstream_edns_is_removed_from_the_message_like_createresponse_does, test_unbound_shim.py / test_rrsig_is_attached_to_the_rrset_it_covers

- L251 question = message.questions[0] if message.questions else fallback
- L251 message.questions
- L252 question is None
- L253 raise ValueError('reply carries no question')
- L253 ValueError('reply carries no question')
- L254 qinfo = query_info(question.name, question.qtype, question.qclass)
- L254 query_info(question.name, question.qtype, question.qclass)
- L255 additional = [rr for rr in message.additional if rr.rtype != dnswire.TYPE_OPT]
- L256 return cls(qinfo, message.flags & ~dnswire.CD, message.answers, message.authority, additional)
- L256 cls(qinfo, message.flags & ~dnswire.CD, message.answers, message.authority, additional)

**__init__** — Indirect or unexamined.

- L263 self.rr_name = rr_name
- L264 self.rr_type = rr_type
- L265 self.rr_class = rr_class
- L266 self.query_flags = query_flags
- L267 self.default_ttl = default_ttl

**set_return_msg** — test_unbound_shim.py / test_dnsmessage_builds_rrsets_in_unbounds_rr_data_layout, test_unbound_shim.py / test_rrsets_past_the_end_read_as_none_like_the_swig_wrapper, test_unbound_shim.py / test_dnsmessage_with_an_unencodable_rr_fails_without_touching_return_msg, test_unbound_shim.py / test_dnsmessage_aa_flag_marks_the_reply_authoritative, test_unbound_shim.py / test_replacement_message_keeps_the_sections_the_proxy_will_encode, test_safesearch.py / test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail

- L276 dnswire.name_to_labels(self.rr_name)
- L277 sections = [[dnswire.rr_from_text(text) for text in section] for section in (self.answer, self.authority, self.additional)]
- L278 dnswire.rr_from_text(text)
- L281 catch ValueError
- L282 return False
- L283 flags = sum((wire for pkt, wire in _PKT_WIRE if self.query_flags & pkt))
- L283 sum((wire for pkt, wire in _PKT_WIRE if self.query_flags & pkt))
- L284 qstate.return_msg = DnsMsg(query_info(self.rr_name, self.rr_type, self.rr_class), flags, *sections)
- L284 DnsMsg(query_info(self.rr_name, self.rr_type, self.rr_class), flags, *sections)
- L284 query_info(self.rr_name, self.rr_type, self.rr_class)
- L285 return True

**__init__** — Indirect or unexamined.

- L310 self._states = [0] * _MODULE_COUNT

**__getitem__** — Indirect or unexamined.

- L313 return self._states[module_id]

**__setitem__** — Indirect or unexamined.

- L316 self._states[module_id] = state

**__init__** — Indirect or unexamined.

- L328 self.qinfo = qinfo
- L329 self.query_flags = query_flags
- L331 self.return_rcode = RCODE_NOERROR
- L332 self.ext_state = ExtState()
- L332 ExtState()
- L333 self.no_cache_store = 0
- L335 self.mesh_info = MeshInfo(MeshReply(ReplyAddr(client_ip, client_port)))
- L335 MeshInfo(MeshReply(ReplyAddr(client_ip, client_port)))
- L335 MeshReply(ReplyAddr(client_ip, client_port))
- L335 ReplyAddr(client_ip, client_port)

### proxyv2.py

- L8 SIGNATURE = b'\r\n\r\n\x00\r\nQUIT\n'

- L9 _VERSION_PROXY = 33

**header** — test_safesearch.py / test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query, test_proxyv2.py / test_ipv4_udp, test_proxyv2.py / test_ipv4_tcp, test_proxyv2.py / test_ipv6_udp, test_proxyv2.py / test_ipv6_tcp, test_proxyv2.py / test_length_field_counts_everything_after_the_fixed_16_bytes, test_proxyv2.py / test_mixed_address_families_are_rejected, test_proxyv2.py / test_non_address_host_is_rejected, test_no_module.py / test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header, test_no_module.py / test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header, test_frontend_e2e.py / test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header, test_dot.py / test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address

- L14 src_ip, dst_ip = (ipaddress.ip_address(src[0]), ipaddress.ip_address(dst[0]))
- L14 ipaddress.ip_address(src[0])
- L14 ipaddress.ip_address(dst[0])
- L15 src_ip.version != dst_ip.version
- L16 raise ValueError(f'address family mismatch: {src_ip} vs {dst_ip}')
- L16 ValueError(f'address family mismatch: {src_ip} vs {dst_ip}')
- L17 family = 16 if src_ip.version == 4 else 32
- L17 src_ip.version == 4
- L18 addresses = src_ip.packed + dst_ip.packed + struct.pack('!HH', src[1], dst[1])
- L18 struct.pack('!HH', src[1], dst[1])
- L19 return SIGNATURE + struct.pack('!BBH', _VERSION_PROXY, family | (1 if tcp else 2), len(addresses)) + addresses
- L19 struct.pack('!BBH', _VERSION_PROXY, family | (1 if tcp else 2), len(addresses))
- L19 len(addresses)
- L19 tcp

### pfsense_dot.py

- L21 DEFAULT_PORT = 853

**_text** — Indirect or unexamined.

- L36 return (element.findtext(child) or '').strip()
- L36 (element.findtext(child) or '').strip()
- L36 element.findtext(child)

**_decode** — Indirect or unexamined.

- L40 text = ''.join(_text(entry, field).split())
- L40 ''.join(_text(entry, field).split())
- L40 _text(entry, field).split()
- L40 _text(entry, field)
- L41 label = f"<{kind}> {_text(entry, 'refid')!r}"
- L41 _text(entry, 'refid')
- L42 not text
- L43 raise DotConfigError(f'{where}: {label} has no {field}')
- L43 DotConfigError(f'{where}: {label} has no {field}')
- L45 return base64.b64decode(text, validate=True)
- L45 base64.b64decode(text, validate=True)
- L46 catch binascii.Error
- L47 raise DotConfigError(f'{where}: {field} of {label} is not valid base64') from None
- L47 DotConfigError(f'{where}: {field} of {label} is not valid base64')

**_ca_chain** — Indirect or unexamined.

- L52 authorities = {_text(ca, 'refid'): ca for ca in root.findall('ca')}
- L52 _text(ca, 'refid')
- L52 root.findall('ca')
- L53 chain, seen = ([], set())
- L53 set()
- L54 caref = _text(cert, 'caref')
- L54 _text(cert, 'caref')
- L55 caref and caref not in seen and (caref in authorities)
- L56 seen.add(caref)
- L57 chain.append(_decode(authorities[caref], 'ca', 'crt', where))
- L57 _decode(authorities[caref], 'ca', 'crt', where)
- L58 caref = _text(authorities[caref], 'caref')
- L58 _text(authorities[caref], 'caref')
- L59 return chain

**read_settings** — test_integration_unbound.py / test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client, test_integration_unbound.py / test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client, test_dot.py / test_enabled_resolver_gives_its_port_certificate_and_key, test_dot.py / test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port, test_dot.py / test_the_ca_chain_follows_the_certificate_as_unbound_is_given_it, test_dot.py / test_a_ca_chain_that_loops_or_breaks_ends_instead_of_hanging, test_dot.py / test_a_resolver_that_cannot_serve_dot_is_a_clear_error, test_dot.py / test_the_resolvers_own_dot_switch_does_not_decide_whether_dot_is_served, test_dot.py / test_a_missing_or_malformed_config_is_a_clear_error

- L64 where = str(path)
- L64 str(path)
- L66 root = ET.parse(path).getroot()
- L66 ET.parse(path).getroot()
- L66 ET.parse(path)
- L67 catch OSError
- L68 raise DotConfigError(f'{where}: cannot read: {exc.strerror or exc}') from None
- L68 DotConfigError(f'{where}: cannot read: {exc.strerror or exc}')
- L69 catch ET.ParseError
- L70 raise DotConfigError(f'{where}: not well-formed XML: {exc}') from None
- L70 DotConfigError(f'{where}: not well-formed XML: {exc}')
- L72 unbound = root.find('unbound')
- L72 root.find('unbound')
- L73 unbound is None
- L74 unbound = ET.Element('unbound')
- L74 ET.Element('unbound')
- L75 refid = _text(unbound, 'sslcertref')
- L75 _text(unbound, 'sslcertref')
- L76 not refid
- L77 raise DotConfigError(f'{where}: unbound/sslcertref is empty; pick the SSL/TLS Certificate of the DNS Resolver')
- L77 DotConfigError(f'{where}: unbound/sslcertref is empty; pick the SSL/TLS Certificate of the DNS Resolver')
- L78 cert = next((entry for entry in root.findall('cert') if _text(entry, 'refid') == refid), None)
- L78 next((entry for entry in root.findall('cert') if _text(entry, 'refid') == refid), None)
- L78 root.findall('cert')
- L78 _text(entry, 'refid')
- L79 cert is None
- L80 raise DotConfigError(f'{where}: no <cert> with refid {refid!r} (unbound/sslcertref)')
- L80 DotConfigError(f'{where}: no <cert> with refid {refid!r} (unbound/sslcertref)')
- L82 chain = [_decode(cert, 'cert', 'crt', where), *_ca_chain(root, cert, where)]
- L82 _decode(cert, 'cert', 'crt', where)
- L82 _ca_chain(root, cert, where)
- L83 key = _decode(cert, 'cert', 'prv', where)
- L83 _decode(cert, 'cert', 'prv', where)
- L84 port = _text(unbound, 'tlsport')
- L84 _text(unbound, 'tlsport')
- L85 return DotSettings(int(port) if port.isdecimal() and 0 < int(port) < 65536 else DEFAULT_PORT, b'\n'.join(chain), key)
- L85 DotSettings(int(port) if port.isdecimal() and 0 < int(port) < 65536 else DEFAULT_PORT, b'\n'.join(chain), key)
- L86 port.isdecimal() and 0 < int(port) < 65536
- L86 b'\n'.join(chain)
- L86 int(port)
- L86 port.isdecimal()
- L86 int(port)

**_refuse_passphrase** — Indirect or unexamined.

- L92 raise DotConfigError("the private key of the DNS Resolver's certificate is encrypted with a passphrase; use a key without one")
- L92 DotConfigError("the private key of the DNS Resolver's certificate is encrypted with a passphrase; use a key without one")

**server_context** — test_no_module.py / test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header, test_integration_unbound.py / test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client, test_integration_unbound.py / test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client, test_dot.py / test_the_context_is_loaded_from_private_files_that_do_not_outlive_it, test_dot.py / test_a_certificate_that_does_not_load_is_a_clear_error, test_dot.py / test_the_temporary_key_files_are_gone_after_a_failed_load, test_dot.py / test_tls_1_2_and_1_3_clients_are_both_served, test_connection_limits.py / test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served

- L100 context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
- L100 ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
- L101 context.minimum_version = ssl.TLSVersion.TLSv1_2
- L102 tempfile.TemporaryDirectory(prefix='pfb-dot-')
- L103 paths = []
- L105 path = Path(directory, name)
- L105 Path(directory, name)
- L106 fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 384)
- L106 os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 384)
- L107 os.fdopen(fd, 'wb')
- L108 handle.write(pem)
- L109 paths.append(path)
- L111 context.load_cert_chain(*paths, password=_refuse_passphrase)
- L112 catch OSError
- L113 raise DotConfigError(f"cannot load the DNS Resolver's certificate and key: {exc}") from None
- L113 DotConfigError(f"cannot load the DNS Resolver's certificate and key: {exc}")
- L114 return context

### pfb_upstream_observer.py

- L41 SOCKET = 'pfb_upstream.sock'

- L43 _sock: socket.socket | None = None

- L44 _warned = False

**init_standard** — test_upstream_observer.py / test_the_observer_registers_the_upstream_response_callback_and_nothing_else, test_upstream_observer.py / test_the_observer_sends_the_raw_upstream_facts_in_one_datagram, test_upstream_observer.py / test_resolution_goes_on_when_the_proxy_is_not_listening, test_upstream_observer.py / test_a_response_the_observer_cannot_describe_resolves_on_and_says_so, test_upstream_observer.py / test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy

- L50 _sock = socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM)
- L50 socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM)
- L51 _sock.setblocking(False)
- L52 catch OSError
- L53 log_warn(f'pfb_upstream_observer: no socket, upstream blocks will not be logged: {exc}')
- L54 return True
- L55 not register_inplace_cb_query_response(relay_upstream_response, env, id)
- L55 register_inplace_cb_query_response(relay_upstream_response, env, id)
- L56 log_warn('pfb_upstream_observer: cannot register the upstream response callback')
- L57 return True

**deinit** — Indirect or unexamined.

- L61 _sock is not None
- L62 _sock.close()
- L63 return True

**inform_super** — Indirect or unexamined.

- L67 return True

**operate** — test_upstream_observer.py / test_the_observer_is_a_pass_through_in_unbounds_module_chain

- L71 event == MODULE_EVENT_NEW or event == MODULE_EVENT_PASS
- L72 qstate.ext_state[id] = MODULE_WAIT_MODULE
- L73 event == MODULE_EVENT_MODDONE
- L74 qstate.ext_state[id] = MODULE_FINISHED
- L76 qstate.ext_state[id] = MODULE_ERROR
- L77 return True

**relay_upstream_response** — test_upstream_observer.py / test_a_reported_upstream_block_is_logged_as_the_module_logs_one, test_upstream_observer.py / test_a_report_of_an_ordinary_response_logs_nothing, test_upstream_observer.py / test_a_reported_block_is_not_logged_while_the_resolver_is_not_forwarding, test_upstream_observer.py / test_a_report_without_a_client_is_logged_against_the_resolver, test_upstream_observer.py / test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged, test_upstream_observer.py / test_a_report_exactly_at_a_size_cap_is_still_logged, test_upstream_observer.py / test_malformed_reports_are_warned_about_once_not_once_each

- L83 reply_list = qstate.mesh_info.reply_list
- L84 report = {'client': str(reply_list.query_reply.addr) if reply_list is not None else '', 'qname': qstate.qinfo.qname_str, 'qtype': qstate.qinfo.qtype, 'flags': response.rep.flags, 'opts': [[int(opt.code), bytes(opt.data).hex()] for opt in qstate.edns_opts_back_in_iter]}
- L85 reply_list is not None
- L85 str(reply_list.query_reply.addr)
- L89 int(opt.code)
- L89 bytes(opt.data).hex()
- L89 bytes(opt.data)
- L91 _sock is not None
- L92 _sock.sendto(json.dumps(report).encode(), SOCKET)
- L92 json.dumps(report).encode()
- L92 json.dumps(report)
- L93 catch OSError
- L95 catch Exception
- L96 not _warned
- L97 _warned = True
- L98 log_warn(f'pfb_upstream_observer: cannot report an upstream response: {exc!r}')
- L99 return True

### pfb_dns_proxy.py

- L84 LOG_DIR = '/var/log/pfblockerng'

- L85 TCP_IDLE_TIMEOUT = 30.0

- L86 RCODE_FORMERR = 1

- L87 RCODE_SERVFAIL = 2

- L88 MAX_QUERY_RRS = 8

- L89 MAX_UDP_INFLIGHT = 512

- L90 MAX_TCP_CLIENTS = 128

- L91 TLS_HANDSHAKE_TIMEOUT = 10.0

- L92 OBSERVER_SOCKET = 'pfb_upstream.sock'

- L95 MAX_REPORT_OPTIONS = 8

- L96 MAX_REPORT_OPTION_HEX = 8192

- L97 MAX_REPORT_QNAME = 1024

- L98 Forward = Callable[[bytes], Awaitable[bytes | None]]

- L111 _stderr_before_boot: Any = None

**ensure_stderr_sink** — test_frontend_e2e.py / test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing

- L107 not os.access(LOG_DIR, os.W_OK)
- L107 os.access(LOG_DIR, os.W_OK)
- L108 logging.basicConfig(stream=sys.__stderr__, format='%(asctime)s|%(levelname)s| %(message)s')

**boot** — test_frontend_e2e.py / test_shutdown_gives_back_the_stderr_init_standard_replaced

- L117 ensure_stderr_sink()
- L118 _stderr_before_boot = sys.stderr
- L119 module = shim.install(module_dir)
- L119 shim.install(module_dir)
- L121 not module.init_standard(shim.MODULE_ID, shim.module_env())
- L121 module.init_standard(shim.MODULE_ID, shim.module_env())
- L121 shim.module_env()
- L122 raise RuntimeError('pfb_unbound.init_standard() failed')
- L122 RuntimeError('pfb_unbound.init_standard() failed')
- L123 catch BaseException
- L124 shim.uninstall()
- L125 sys.stderr = _stderr_before_boot
- L126 raise
- L127 return module

**shutdown** — test_frontend_e2e.py / test_shutdown_gives_back_the_stderr_init_standard_replaced

- L132 module.deinit(shim.MODULE_ID)
- L134 shim.uninstall()
- L135 sys.stderr = _stderr_before_boot

**lookup_user** — Indirect or unexamined.

- L144 return pwd.getpwnam(name)
- L144 pwd.getpwnam(name)
- L145 catch KeyError
- L146 raise DropError(f'unknown user {name!r}') from None
- L146 DropError(f'unknown user {name!r}')

**drop_privileges** — Indirect or unexamined.

- L153 os.setgroups([])
- L154 os.setgid(account.pw_gid)
- L155 os.setuid(account.pw_uid)
- L156 catch OSError
- L157 raise DropError(f'cannot switch to user {account.pw_name!r}: {exc}') from None
- L157 DropError(f'cannot switch to user {account.pw_name!r}: {exc}')

**_unmapped** — Indirect or unexamined.

- L164 ip = ipaddress.ip_address(host.partition('%')[0])
- L164 ipaddress.ip_address(host.partition('%')[0])
- L164 host.partition('%')
- L165 isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None
- L165 isinstance(ip, ipaddress.IPv6Address)
- L166 return ip.ipv4_mapped
- L167 return ip

**proxy_endpoints** — test_frontend_e2e.py / test_proxy_endpoints_share_one_family_and_drop_scope_ids

- L173 src, dst = (_unmapped(client[0]), _unmapped(local[0]))
- L173 _unmapped(client[0])
- L173 _unmapped(local[0])
- L174 src.version != dst.version
- L175 dst = ipaddress.ip_address('0.0.0.0' if src.version == 4 else '::')
- L175 ipaddress.ip_address('0.0.0.0' if src.version == 4 else '::')
- L175 src.version == 4
- L176 return ((str(src), client[1]), (str(dst), local[1]))
- L176 str(src)
- L176 str(dst)

**parse_hostport** — test_frontend_e2e.py / test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage

- L180 host, sep, port = value.rpartition(':')
- L180 value.rpartition(':')
- L181 not sep or not host or (not port.isdigit()) or (not 0 < int(port) < 65536)
- L181 port.isdigit()
- L181 int(port)
- L182 raise ValueError(f'expected HOST:PORT, got {value!r}')
- L182 ValueError(f'expected HOST:PORT, got {value!r}')
- L183 return (host.removeprefix('[').removesuffix(']'), int(port))
- L183 host.removeprefix('[').removesuffix(']')
- L183 int(port)
- L183 host.removeprefix('[')

**bind** — test_upstream_observer.py / test_resolution_goes_on_when_the_proxy_is_not_listening, test_upstream_observer.py / test_a_stale_socket_file_from_a_previous_proxy_is_replaced

- L210 family = socket.AF_INET6 if ':' in host else socket.AF_INET
- L210 ':' in host
- L213 tcp = socket.create_server((host, port), family=family, backlog=100)
- L213 socket.create_server((host, port), family=family, backlog=100)
- L214 opened.append(tcp)
- L215 datagrams = None
- L216 udp
- L217 datagrams = socket.socket(family, socket.SOCK_DGRAM)
- L217 socket.socket(family, socket.SOCK_DGRAM)
- L218 opened.append(datagrams)
- L219 datagrams.bind((host, tcp.getsockname()[1]))
- L219 tcp.getsockname()
- L220 catch BaseException
- L222 sock.close()
- L223 isinstance(exc, OSError)
- L223 isinstance(exc, OSError)
- L224 reason = os.strerror(exc.errno) if exc.errno else str(exc)
- L224 exc.errno
- L224 os.strerror(exc.errno)
- L224 str(exc)
- L225 raise ListenError(f'cannot listen on {host}:{port}: {reason}') from None
- L225 ListenError(f'cannot listen on {host}:{port}: {reason}')
- L226 raise
- L227 return Listener(host, tcp, datagrams)
- L227 Listener(host, tcp, datagrams)

**bind_all** — Indirect or unexamined.

- L236 bound.append(bind(host, port, udp=udp))
- L236 bind(host, port, udp=udp)
- L237 catch ListenError
- L238 shim.log_warn(exc)
- L239 return bound

**_edns_for** — Indirect or unexamined.

- L246 opt = next((rr for rr in query.additional if rr.rtype == dnswire.TYPE_OPT), None)
- L246 next((rr for rr in query.additional if rr.rtype == dnswire.TYPE_OPT), None)
- L247 return [] if opt is None else [dnswire.make_opt(do=bool(opt.ttl & 32768))]
- L247 opt is None
- L247 dnswire.make_opt(do=bool(opt.ttl & 32768))
- L247 bool(opt.ttl & 32768)

**_error** — Indirect or unexamined.

- L252 flags = dnswire.QR | dnswire.RA | query.flags & (dnswire.RD | dnswire.CD) | rcode
- L253 return dnswire.encode(dnswire.Message(query.id, flags, query.questions, additional=_edns_for(query)))
- L253 dnswire.encode(dnswire.Message(query.id, flags, query.questions, additional=_edns_for(query)))
- L253 dnswire.Message(query.id, flags, query.questions, additional=_edns_for(query))
- L253 _edns_for(query)

**_answer** — Indirect or unexamined.

- L258 flags = dnswire.QR | dnswire.RA | msg.rep.flags & dnswire.AA | query.flags & (dnswire.RD | dnswire.CD)
- L259 additional = [*msg.additional, *_edns_for(query)]
- L259 _edns_for(query)
- L260 return dnswire.encode(dnswire.Message(query.id, flags, query.questions, msg.answer, msg.authority, additional))
- L260 dnswire.encode(dnswire.Message(query.id, flags, query.questions, msg.answer, msg.authority, additional))
- L260 dnswire.Message(query.id, flags, query.questions, msg.answer, msg.authority, additional)

**_is_u16** — Indirect or unexamined.

- L264 return isinstance(value, int) and (not isinstance(value, bool)) and (0 <= value <= 65535)
- L264 isinstance(value, int)
- L264 isinstance(value, bool)

**_upstream_report** — Indirect or unexamined.

- L271 report = json.loads(data)
- L271 json.loads(data)
- L272 client, qname, qtype, flags, opts = (report[key] for key in ('client', 'qname', 'qtype', 'flags', 'opts'))
- L273 catch (ValueError, TypeError, KeyError, RecursionError)
- L274 raise ValueError(f'not a report: {exc!r}') from exc
- L274 ValueError(f'not a report: {exc!r}')
- L275 not (isinstance(qname, str) and 0 < len(qname) <= MAX_REPORT_QNAME and _is_u16(qtype) and _is_u16(flags))
- L275 isinstance(qname, str)
- L275 _is_u16(qtype)
- L275 _is_u16(flags)
- L275 len(qname)
- L276 raise ValueError('qname, qtype or flags is not valid')
- L276 ValueError('qname, qtype or flags is not valid')
- L277 not (isinstance(client, str) and isinstance(opts, list) and (len(opts) <= MAX_REPORT_OPTIONS))
- L277 isinstance(client, str)
- L277 isinstance(opts, list)
- L277 len(opts)
- L278 raise ValueError('client or opts is not valid')
- L278 ValueError('client or opts is not valid')
- L279 client
- L280 ipaddress.ip_address(client)
- L281 options = []
- L283 not (isinstance(opt, list) and len(opt) == 2 and _is_u16(opt[0]))
- L283 isinstance(opt, list)
- L283 _is_u16(opt[0])
- L283 len(opt)
- L284 raise ValueError('option is not [code, hex data]')
- L284 ValueError('option is not [code, hex data]')
- L285 not (isinstance(opt[1], str) and len(opt[1]) <= MAX_REPORT_OPTION_HEX)
- L285 isinstance(opt[1], str)
- L285 len(opt[1])
- L286 raise ValueError('option data is not hex of a sane size')
- L286 ValueError('option data is not hex of a sane size')
- L287 options.append(shim.EdnsOpt(opt[0], bytes.fromhex(opt[1])))
- L287 shim.EdnsOpt(opt[0], bytes.fromhex(opt[1]))
- L287 bytes.fromhex(opt[1])
- L288 qinfo = shim.query_info(qname, qtype)
- L288 shim.query_info(qname, qtype)
- L289 qstate = shim.module_qstate(qinfo, client, 0, 0)
- L289 shim.module_qstate(qinfo, client, 0, 0)
- L290 qstate.edns_opts_back_in_iter = options
- L291 return (qstate, shim.DnsMsg(qinfo, flags, [], [], []))
- L291 shim.DnsMsg(qinfo, flags, [], [], [])

**_forward_udp** — Indirect or unexamined.

- L615 loop = asyncio.get_running_loop()
- L615 asyncio.get_running_loop()
- L616 loop.create_future()
- L618 transport, _ = await loop.create_datagram_endpoint(lambda: _ReplyCatcher(wire[:2], result), remote_addr=upstream)
- L618 loop.create_datagram_endpoint(lambda: _ReplyCatcher(wire[:2], result), remote_addr=upstream)
- L619 _ReplyCatcher(wire[:2], result)
- L621 catch OSError
- L622 return None
- L624 transport.sendto(header + wire)
- L625 return await asyncio.wait_for(result, timeout)
- L625 asyncio.wait_for(result, timeout)
- L626 catch (TimeoutError, OSError)
- L627 return None
- L629 transport.close()

**parse_args** — test_privilege_drop.py / test_user_defaults_to_no_drop, test_privilege_drop.py / test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one, test_no_module.py / test_no_module_is_off_unless_asked_for, test_frontend_e2e.py / test_cli_defaults_match_the_documented_contract, test_frontend_e2e.py / test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down, test_dot.py / test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address, test_dot.py / test_cli_dot_options_default_to_off_and_pfsenses_config_path

- L671 parser = argparse.ArgumentParser(prog='pfb_dns_proxy', description='pfBlockerNG DNS proxy (issue #3512)')
- L671 argparse.ArgumentParser(prog='pfb_dns_proxy', description='pfBlockerNG DNS proxy (issue #3512)')
- L672 parser.add_argument('--listen', action='append', metavar='ADDR', help='address to serve on, repeatable (127.0.0.1)')
- L673 parser.add_argument('--port', type=int, default=53, help='client-facing UDP and TCP port (53)')
- L674 parser.add_argument('--upstream', default='127.0.0.1:5353', metavar='HOST:PORT', help="Unbound's PROXYv2 port")
- L675 parser.add_argument('--module-dir', default='/var/unbound', help='dir with pfb_unbound.py and its ini (/var/unbound)')
- L678 parser.add_argument('--timeout', type=float, default=5.0, help='seconds to wait for Unbound (5)')
- L679 parser.add_argument('--dot', action='store_true', help='also serve DNS over TLS as the DNS Resolver is set up for')
- L680 parser.add_argument('--pfsense-config', default='/cf/conf/config.xml', metavar='PATH', help='pfSense config.xml (/cf/conf/config.xml)')
- L686 parser.add_argument('--user', metavar='NAME', help='give up root for this user once the sockets are bound')
- L687 parser.add_argument('--no-module', action='store_true', help='boot no pfb_unbound.py: forward every query')
- L688 args = parser.parse_args(argv)
- L688 parser.parse_args(argv)
- L690 parse_hostport(args.upstream)
- L691 catch ValueError
- L692 parser.error(str(exc))
- L692 str(exc)
- L693 return args

**_dot_setup** — Indirect or unexamined.

- L700 settings = pfsense_dot.read_settings(config_path)
- L700 pfsense_dot.read_settings(config_path)
- L701 return (settings, pfsense_dot.server_context(settings))
- L701 pfsense_dot.server_context(settings)
- L702 catch pfsense_dot.DotConfigError
- L703 shim.log_err(f'DNS over TLS is off, serving plain DNS only: {exc}')
- L704 return (None, None)

**serve** — test_privilege_drop.py / test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one, test_frontend_e2e.py / test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down, test_dot.py / test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address

- L723 account = lookup_user(args.user) if args.user is not None else None
- L723 args.user is not None
- L723 lookup_user(args.user)
- L724 dot, dot_context = _dot_setup(args.pfsense_config) if args.dot else (None, None)
- L724 args.dot
- L724 _dot_setup(args.pfsense_config)
- L725 listen = args.listen or ['127.0.0.1']
- L729 listeners.extend(bind_all(listen, args.port, udp=True))
- L729 bind_all(listen, args.port, udp=True)
- L730 not listeners
- L731 raise ListenError('no address could be bound')
- L731 ListenError('no address could be bound')
- L732 dot is not None
- L733 dot_listeners.extend(bind_all(listen, dot.port, udp=False))
- L733 bind_all(listen, dot.port, udp=False)
- L734 account is not None
- L735 drop_privileges(account)
- L736 module = None if args.no_module else boot(args.module_dir)
- L736 args.no_module
- L736 boot(args.module_dir)
- L737 catch BaseException
- L739 listener.close()
- L740 raise
- L741 frontend = Frontend(module, parse_hostport(args.upstream), args.timeout)
- L741 Frontend(module, parse_hostport(args.upstream), args.timeout)
- L741 parse_hostport(args.upstream)
- L743 bound = await frontend.serve_listeners(listeners)
- L743 frontend.serve_listeners(listeners)
- L744 dot_bound = await frontend.serve_listeners(dot_listeners, dot_context)
- L744 frontend.serve_listeners(dot_listeners, dot_context)
- L745 module is not None
- L747 frontend.serve_observer(OBSERVER_SOCKET)
- L748 catch OSError
- L749 shim.log_err(f'upstream-block detection is off: cannot listen on {OBSERVER_SOCKET}: {exc}')
- L750 listening = [f'{host}:{port}' for host, port in bound] + [f'{host}:{port} (DoT)' for host, port in dot_bound]
- L751 shim.log_info(f"listening on {', '.join(listening)}; upstream {args.upstream}")
- L751 ', '.join(listening)
- L752 on_ready is not None
- L753 on_ready(bound + dot_bound)
- L754 stop is None
- L755 stop = asyncio.Event()
- L755 asyncio.Event()
- L757 asyncio.get_running_loop().add_signal_handler(sig, stop.set)
- L757 asyncio.get_running_loop()
- L758 stop.wait()
- L760 frontend.stop()
- L761 module is not None
- L762 shutdown(module)

**main** — test_privilege_drop.py / test_an_unknown_or_empty_user_exits_1_before_anything_is_bound, test_privilege_drop.py / test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots, test_listen_errors.py / test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting

- L767 asyncio.run(serve(parse_args(argv)))
- L767 serve(parse_args(argv))
- L767 parse_args(argv)
- L768 catch (DropError, ListenError)
- L769 print(f'pfb_dns_proxy: {exc}', file=sys.stderr)
- L770 return 1
- L771 return 0

**close** — Indirect or unexamined.

- L196 sock is not None
- L197 sock.close()

**__init__** — Indirect or unexamined.

- L306 self.module = module
- L307 self.upstream = upstream
- L308 self.timeout = timeout
- L309 self.max_udp_inflight = max_udp_inflight
- L310 self.max_tcp_clients = max_tcp_clients
- L311 self.udp_inflight = 0
- L312 self.udp_overloaded = False
- L313 self.tcp_overloaded = False
- L316 set()
- L317 set()
- L319 self._malformed_reported = False

**_operate** — Indirect or unexamined.

- L322 module = self.module
- L323 module is not None
- L324 module.operate(shim.MODULE_ID, event, qstate, None)
- L325 return qstate.ext_state[shim.MODULE_ID]

**resolve** — Indirect or unexamined.

- L334 len(wire) < 12 or wire[2] & 128
- L334 len(wire)
- L335 return None
- L336 msg_id, flags, qdcount, ancount, nscount, arcount = struct.unpack('!HHHHHH', wire[:12])
- L336 struct.unpack('!HHHHHH', wire[:12])
- L337 flags >> 11 & 15
- L338 return await forward(wire)
- L338 forward(wire)
- L339 qdcount != 1 or ancount + nscount + arcount > MAX_QUERY_RRS
- L340 return _error(dnswire.Message(msg_id, flags), RCODE_FORMERR)
- L340 _error(dnswire.Message(msg_id, flags), RCODE_FORMERR)
- L340 dnswire.Message(msg_id, flags)
- L342 query = dnswire.parse(wire)
- L342 dnswire.parse(wire)
- L343 catch dnswire.WireError
- L344 return _error(dnswire.Message(msg_id, flags), RCODE_FORMERR)
- L344 _error(dnswire.Message(msg_id, flags), RCODE_FORMERR)
- L344 dnswire.Message(msg_id, flags)
- L346 question = query.questions[0]
- L347 self.module is None
- L348 reply = await forward(wire)
- L348 forward(wire)
- L349 reply is None
- L350 shim.log_warn(f'no reply from Unbound for {question.name} {dnswire.type_str(question.qtype)}')
- L350 dnswire.type_str(question.qtype)
- L351 return _error(query, RCODE_SERVFAIL)
- L351 _error(query, RCODE_SERVFAIL)
- L352 return reply
- L353 qstate = shim.module_qstate(shim.query_info(question.name, question.qtype, question.qclass), client_ip, 0, query.flags)
- L353 shim.module_qstate(shim.query_info(question.name, question.qtype, question.qclass), client_ip, 0, query.flags)
- L354 shim.query_info(question.name, question.qtype, question.qclass)
- L358 state = self._operate(qstate, shim.MODULE_EVENT_NEW)
- L358 self._operate(qstate, shim.MODULE_EVENT_NEW)
- L359 state == shim.MODULE_WAIT_MODULE
- L360 upstream_reply = await forward(wire)
- L360 forward(wire)
- L361 upstream_reply is None
- L362 shim.log_warn(f'no reply from Unbound for {question.name} {dnswire.type_str(question.qtype)}')
- L362 dnswire.type_str(question.qtype)
- L363 state = shim.MODULE_ERROR
- L365 reply = dnswire.parse(upstream_reply)
- L365 dnswire.parse(upstream_reply)
- L368 base_rcode = reply.rcode if reply.rcode not in (shim.RCODE_NOERROR, shim.RCODE_NXDOMAIN) else 0
- L368 reply.rcode not in (shim.RCODE_NOERROR, shim.RCODE_NXDOMAIN)
- L369 qstate.return_msg = shim.DnsMsg.from_message(reply, question)
- L369 shim.DnsMsg.from_message(reply, question)
- L370 qstate.return_rcode = base_rcode
- L371 unchanged = qstate.return_msg
- L372 state = self._operate(qstate, shim.MODULE_EVENT_MODDONE)
- L372 self._operate(qstate, shim.MODULE_EVENT_MODDONE)
- L373 qstate.return_msg is unchanged and qstate.return_rcode == base_rcode
- L374 relay = upstream_reply
- L375 state == shim.MODULE_RESTART_NEXT
- L376 state = await self._chase_cname(query, qstate, forward)
- L376 self._chase_cname(query, qstate, forward)
- L377 catch Exception
- L378 shim.log_err(traceback.format_exc())
- L378 traceback.format_exc()
- L379 state = shim.MODULE_ERROR
- L380 state != shim.MODULE_FINISHED
- L381 qstate.return_msg, qstate.return_rcode, relay = (None, RCODE_SERVFAIL, None)
- L382 return self._send(query, qstate, relay)
- L382 self._send(query, qstate, relay)

**_chase_cname** — Indirect or unexamined.

- L393 planted = qstate.return_msg
- L394 planted is None or len(planted.answer) != 1 or planted.answer[0].rtype != dnswire.TYPE_CNAME
- L394 len(planted.answer)
- L395 shim.log_err('MODULE_RESTART_NEXT without a planted CNAME referral')
- L396 return shim.MODULE_ERROR
- L397 cname = planted.answer[0]
- L398 target = dnswire.Question(dnswire.name_from_rdata(cname.rdata), planted.qinfo.qtype, planted.qinfo.qclass)
- L398 dnswire.Question(dnswire.name_from_rdata(cname.rdata), planted.qinfo.qtype, planted.qinfo.qclass)
- L398 dnswire.name_from_rdata(cname.rdata)
- L399 chase = dnswire.Message(secrets.randbits(16), dnswire.RD, [target], additional=_edns_for(query))
- L399 dnswire.Message(secrets.randbits(16), dnswire.RD, [target], additional=_edns_for(query))
- L399 secrets.randbits(16)
- L399 _edns_for(query)
- L400 wire = await forward(dnswire.encode(chase))
- L400 forward(dnswire.encode(chase))
- L400 dnswire.encode(chase)
- L401 answers = [] if wire is None else dnswire.parse(wire).answers
- L401 wire is None
- L401 dnswire.parse(wire)
- L402 qstate.return_msg = shim.DnsMsg(planted.qinfo, planted.rep.flags, [cname, *answers], [], [])
- L402 shim.DnsMsg(planted.qinfo, planted.rep.flags, [cname, *answers], [], [])
- L404 return self._operate(qstate, shim.MODULE_EVENT_MODDONE)
- L404 self._operate(qstate, shim.MODULE_EVENT_MODDONE)

**_send** — Indirect or unexamined.

- L408 msg, rcode = (qstate.return_msg, qstate.return_rcode)
- L409 msg is None and rcode == shim.RCODE_NOERROR
- L410 rcode = RCODE_SERVFAIL
- L411 shim.fire_reply_callback('reply_servfail' if rcode == RCODE_SERVFAIL else 'reply', qstate, msg and msg.rep, rcode)
- L412 rcode == RCODE_SERVFAIL
- L414 relay is not None
- L415 return relay
- L416 rcode != shim.RCODE_NOERROR or msg is None
- L417 return _error(query, rcode)
- L417 _error(query, rcode)
- L418 return _answer(query, msg)
- L418 _answer(query, msg)

**relay_upstream_response** — test_upstream_observer.py / test_a_reported_upstream_block_is_logged_as_the_module_logs_one, test_upstream_observer.py / test_a_report_of_an_ordinary_response_logs_nothing, test_upstream_observer.py / test_a_reported_block_is_not_logged_while_the_resolver_is_not_forwarding, test_upstream_observer.py / test_a_report_without_a_client_is_logged_against_the_resolver, test_upstream_observer.py / test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged, test_upstream_observer.py / test_a_report_exactly_at_a_size_cap_is_still_logged, test_upstream_observer.py / test_malformed_reports_are_warned_about_once_not_once_each

- L425 report = _upstream_report(data)
- L425 _upstream_report(data)
- L426 catch ValueError
- L427 not self._malformed_reported
- L428 self._malformed_reported = True
- L429 shim.log_warn(f'malformed upstream report from the observer, ignored (further ones silently): {exc}')
- L430 return
- L431 shim.fire_query_response(*report)

**serve_observer** — test_upstream_observer.py / test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy, test_upstream_observer.py / test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops, test_upstream_observer.py / test_a_stale_socket_file_from_a_previous_proxy_is_replaced, test_upstream_observer.py / test_a_file_that_is_not_a_socket_is_never_removed

- L438 mode = os.lstat(path).st_mode
- L438 os.lstat(path)
- L439 catch FileNotFoundError
- L442 not stat.S_ISSOCK(mode)
- L442 stat.S_ISSOCK(mode)
- L443 raise OSError(errno.EEXIST, f'{path} exists and is not a socket')
- L443 OSError(errno.EEXIST, f'{path} exists and is not a socket')
- L444 os.unlink(path)
- L445 sock = socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM)
- L445 socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM)
- L447 sock.bind(path)
- L448 os.chmod(path, 384)
- L449 sock.setblocking(False)
- L450 transport, _ = await asyncio.get_running_loop().create_datagram_endpoint(lambda: _ObserverServer(self), sock=sock)
- L450 asyncio.get_running_loop().create_datagram_endpoint(lambda: _ObserverServer(self), sock=sock)
- L450 asyncio.get_running_loop()
- L451 _ObserverServer(self)
- L453 catch BaseException
- L454 sock.close()
- L455 raise
- L456 self._observer = (transport, path)

**spawn** — Indirect or unexamined.

- L461 task = asyncio.ensure_future(coro)
- L461 asyncio.ensure_future(coro)
- L462 self._tasks.add(task)
- L463 task.add_done_callback(self._task_done)

**_task_done** — Indirect or unexamined.

- L466 self._tasks.discard(task)
- L467 not task.cancelled() and task.exception() is not None
- L467 task.cancelled()
- L467 task.exception()
- L468 shim.log_err(f'query task failed: {task.exception()!r}')
- L468 task.exception()

**serve_listeners** — Indirect or unexamined.

- L476 loop = asyncio.get_running_loop()
- L476 asyncio.get_running_loop()
- L477 handler = self._tcp_client if context is None else partial(self._tcp_client, context=context)
- L477 context is None
- L477 partial(self._tcp_client, context=context)
- L478 bound = []
- L480 self._servers.append(await asyncio.start_server(handler, sock=listener.tcp))
- L480 asyncio.start_server(handler, sock=listener.tcp)
- L481 listener.udp is not None
- L482 transport, _ = await loop.create_datagram_endpoint(lambda: _UdpServer(self), sock=listener.udp)
- L482 loop.create_datagram_endpoint(lambda: _UdpServer(self), sock=listener.udp)
- L482 _UdpServer(self)
- L483 self._udp.append(transport)
- L484 bound.append((listener.host, listener.tcp.getsockname()[1]))
- L484 listener.tcp.getsockname()
- L485 return bound

**stop** — test_upstream_observer.py / test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy, test_upstream_observer.py / test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops, test_upstream_observer.py / test_a_stale_socket_file_from_a_previous_proxy_is_replaced, test_safesearch.py / test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query, test_no_module.py / test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header, test_no_module.py / test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header, test_no_module.py / test_tcp_clients_over_the_cap_are_closed_unread_without_a_module, test_no_module.py / test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module, test_integration_unbound.py / test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client, test_integration_unbound.py / test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client, test_integration_unbound.py / test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client, test_hostile.py / test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line, test_hostile.py / test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail, test_hostile.py / test_a_tcp_client_that_stops_reading_loses_its_connection, test_hostile.py / test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once, test_frontend_e2e.py / test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header, test_frontend_e2e.py / test_tcp_client_connection_reuses_one_upstream_connection_and_header, test_frontend_e2e.py / test_udp_query_unanswered_by_unbound_gets_servfail, test_dot.py / test_tls_1_2_and_1_3_clients_are_both_served, test_connection_limits.py / test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working, test_connection_limits.py / test_a_new_overload_after_the_clients_drained_is_logged_again, test_connection_limits.py / test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout, test_connection_limits.py / test_the_tcp_cap_does_not_limit_udp, test_connection_limits.py / test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes, test_connection_limits.py / test_a_dot_client_still_in_its_handshake_holds_a_slot, test_connection_limits.py / test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed, test_connection_limits.py / test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served

- L489 server.close()
- L490 list(self._clients)
- L491 writer.close()
- L493 transport.close()
- L494 self._observer is not None
- L495 transport, path = self._observer
- L496 self._observer = None
- L497 transport.close()
- L498 contextlib.suppress(FileNotFoundError)
- L499 os.unlink(path)
- L500 tasks = list(self._tasks)
- L500 list(self._tasks)
- L502 task.cancel()
- L503 asyncio.gather(*tasks, return_exceptions=True)

**_turn_away** — Indirect or unexamined.

- L508 not self.tcp_overloaded
- L509 self.tcp_overloaded = True
- L510 shim.log_warn(f'TCP client limit of {self.max_tcp_clients} reached: closing new connections until the clients drain')
- L513 writer.close()

**_tcp_client** — test_connection_limits.py / test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot

- L523 len(self._clients) >= self.max_tcp_clients
- L523 len(self._clients)
- L524 self._turn_away(writer)
- L525 return
- L526 peer, local = (writer.get_extra_info('peername'), writer.get_extra_info('sockname'))
- L526 writer.get_extra_info('peername')
- L526 writer.get_extra_info('sockname')
- L527 peer is None or local is None
- L528 writer.close()
- L529 return
- L530 src, dst = proxy_endpoints(peer[:2], local[:2])
- L530 proxy_endpoints(peer[:2], local[:2])
- L531 upstream = _TcpUpstream(self.upstream, proxyv2.header(src, dst, tcp=True), self.timeout)
- L531 _TcpUpstream(self.upstream, proxyv2.header(src, dst, tcp=True), self.timeout)
- L531 proxyv2.header(src, dst, tcp=True)
- L532 self._clients.add(writer)
- L535 context is not None
- L536 writer.start_tls(context, ssl_handshake_timeout=TLS_HANDSHAKE_TIMEOUT)
- L537 True
- L539 size = struct.unpack('!H', await asyncio.wait_for(reader.readexactly(2), TCP_IDLE_TIMEOUT))[0]
- L539 struct.unpack('!H', await asyncio.wait_for(reader.readexactly(2), TCP_IDLE_TIMEOUT))
- L539 asyncio.wait_for(reader.readexactly(2), TCP_IDLE_TIMEOUT)
- L539 reader.readexactly(2)
- L540 wire = await asyncio.wait_for(reader.readexactly(size), TCP_IDLE_TIMEOUT)
- L540 asyncio.wait_for(reader.readexactly(size), TCP_IDLE_TIMEOUT)
- L540 reader.readexactly(size)
- L541 catch (asyncio.IncompleteReadError, TimeoutError, OSError)
- L542 return
- L543 reply = await self.resolve(wire, src[0], upstream)
- L543 self.resolve(wire, src[0], upstream)
- L544 reply is not None
- L545 writer.write(struct.pack('!H', len(reply)) + reply)
- L545 struct.pack('!H', len(reply))
- L545 len(reply)
- L546 asyncio.wait_for(writer.drain(), TCP_IDLE_TIMEOUT)
- L546 writer.drain()
- L547 catch OSError
- L550 upstream.close()
- L551 writer.close()
- L552 self._clients.discard(writer)
- L553 not self._clients
- L554 self.tcp_overloaded = False

**__init__** — Indirect or unexamined.

- L559 self.frontend = frontend

**connection_made** — Indirect or unexamined.

- L563 self.transport = transport

**datagram_received** — Indirect or unexamined.

- L566 frontend = self.frontend
- L567 frontend.udp_inflight >= frontend.max_udp_inflight
- L568 not frontend.udp_overloaded
- L569 frontend.udp_overloaded = True
- L570 shim.log_warn(f'{frontend.udp_inflight} UDP queries in flight: dropping new ones until they drain')
- L571 return
- L572 frontend.udp_inflight += 1
- L573 frontend.spawn(self._handle(data, addr))
- L573 self._handle(data, addr)

**_handle** — Indirect or unexamined.

- L576 self.transport is not None
- L578 src, dst = proxy_endpoints(addr[:2], self.transport.get_extra_info('sockname')[:2])
- L578 proxy_endpoints(addr[:2], self.transport.get_extra_info('sockname')[:2])
- L578 self.transport.get_extra_info('sockname')
- L579 forward = partial(_forward_udp, self.frontend.upstream, proxyv2.header(src, dst, tcp=False), self.frontend.timeout)
- L579 partial(_forward_udp, self.frontend.upstream, proxyv2.header(src, dst, tcp=False), self.frontend.timeout)
- L580 proxyv2.header(src, dst, tcp=False)
- L582 reply = await self.frontend.resolve(data, src[0], forward)
- L582 self.frontend.resolve(data, src[0], forward)
- L583 reply is not None
- L584 self.transport.sendto(reply, addr)
- L586 self.frontend.udp_inflight -= 1
- L587 self.frontend.udp_inflight == 0
- L588 self.frontend.udp_overloaded = False

**__init__** — Indirect or unexamined.

- L593 self.frontend = frontend

**datagram_received** — Indirect or unexamined.

- L596 self.frontend.relay_upstream_response(data)

**__init__** — Indirect or unexamined.

- L601 self.query_id = query_id
- L602 self.result = result

**datagram_received** — Indirect or unexamined.

- L605 data[:2] == self.query_id and (not self.result.done())
- L605 self.result.done()
- L606 self.result.set_result(data)

**error_received** — Indirect or unexamined.

- L609 not self.result.done()
- L609 self.result.done()
- L610 self.result.set_exception(exc)

**__init__** — Indirect or unexamined.

- L636 self.upstream = upstream
- L637 self.header = header
- L638 self.timeout = timeout

**__call__** — Indirect or unexamined.

- L643 range(2)
- L644 reused = self._writer is not None
- L646 self._reader is None or self._writer is None
- L647 self._reader, self._writer = await asyncio.wait_for(asyncio.open_connection(*self.upstream), self.timeout)
- L647 asyncio.wait_for(asyncio.open_connection(*self.upstream), self.timeout)
- L648 asyncio.open_connection(*self.upstream)
- L650 self._writer.write(self.header)
- L651 self._writer.write(struct.pack('!H', len(wire)) + wire)
- L651 struct.pack('!H', len(wire))
- L651 len(wire)
- L652 self._writer.drain()
- L653 size = struct.unpack('!H', await asyncio.wait_for(self._reader.readexactly(2), self.timeout))[0]
- L653 struct.unpack('!H', await asyncio.wait_for(self._reader.readexactly(2), self.timeout))
- L653 asyncio.wait_for(self._reader.readexactly(2), self.timeout)
- L653 self._reader.readexactly(2)
- L654 return await asyncio.wait_for(self._reader.readexactly(size), self.timeout)
- L654 asyncio.wait_for(self._reader.readexactly(size), self.timeout)
- L654 self._reader.readexactly(size)
- L655 catch (OSError, asyncio.IncompleteReadError, TimeoutError)
- L656 self.close()
- L657 not reused
- L658 return None
- L659 return None

**close** — Indirect or unexamined.

- L662 self._writer is not None
- L663 self._writer.close()
- L664 self._reader = self._writer = None

### dnswire.py

- L15 QR = 32768

- L16 AA = 1024

- L17 TC = 512

- L18 RD = 256

- L19 RA = 128

- L20 CD = 16

- L22 CLASS_IN = 1

- L23 TYPE_A = 1

- L24 TYPE_NS = 2

- L25 TYPE_CNAME = 5

- L26 TYPE_SOA = 6

- L27 TYPE_PTR = 12

- L28 TYPE_MX = 15

- L29 TYPE_TXT = 16

- L30 TYPE_AAAA = 28

- L31 TYPE_SRV = 33

- L32 TYPE_OPT = 41

- L33 TYPE_RRSIG = 46

- L35 _TYPE_NAMES = {1: 'A', 2: 'NS', 5: 'CNAME', 6: 'SOA', 12: 'PTR', 15: 'MX', 16: 'TXT', 24: 'SIG', 28: 'AAAA', 33: 'SRV', 39: 'DNAME', 41: 'OPT', 43: 'DS', 46: 'RRSIG', 47: 'NSEC', 48: 'DNSKEY', 50: 'NSEC3', 51: 'NSEC3PARAM', 64: 'SVCB', 65: 'HTTPS', 255: 'ANY'}

- L61 _NAME_LAYOUTS: dict[int, tuple[int | None, ...]] = {TYPE_NS: (None,), 3: (None,), 4: (None,), TYPE_CNAME: (None,), TYPE_SOA: (None, None, 20), 7: (None,), 8: (None,), 9: (None,), TYPE_PTR: (None,), 14: (None, None), TYPE_MX: (2, None)}

- L75 _MAX_NAME = 255

- L76 _MAX_LABEL = 63

- L77 _MAX_HOPS = 127

- L78 _HEADER = struct.Struct('!HHHHHH')

- L357 _TEXT_RDATA = {'A': (TYPE_A, lambda rest: ipaddress.IPv4Address(rest.strip()).packed), 'AAAA': (TYPE_AAAA, lambda rest: ipaddress.IPv6Address(rest.strip()).packed), 'CNAME': (TYPE_CNAME, lambda rest: encode_name(rest.strip())), 'TXT': (TYPE_TXT, _txt_rdata), 'SOA': (TYPE_SOA, _soa_rdata)}

**type_str** — Indirect or unexamined.

- L86 return _TYPE_NAMES.get(rtype, f'TYPE{rtype}')
- L86 _TYPE_NAMES.get(rtype, f'TYPE{rtype}')

**make_opt** — test_unbound_shim.py / test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata, test_unbound_shim.py / test_upstream_edns_is_removed_from_the_message_like_createresponse_does, test_dnswire.py / test_opt_record_marks_edns_and_carries_the_do_bit

- L125 return RR('.', TYPE_OPT, udp_size, 32768 if do else 0, b'')
- L125 RR('.', TYPE_OPT, udp_size, 32768 if do else 0, b'')
- L125 do

**_label_text** — Indirect or unexamined.

- L132 out = []
- L134 octet in (46, 92)
- L135 out.append('\\' + chr(octet))
- L135 chr(octet)
- L136 33 <= octet <= 126
- L137 out.append(chr(octet))
- L137 chr(octet)
- L139 out.append(f'\\{octet:03d}')
- L140 return ''.join(out)
- L140 ''.join(out)

**labels_to_text** — Indirect or unexamined.

- L144 return ''.join((_label_text(label) + '.' for label in labels)) or '.'
- L144 ''.join((_label_text(label) + '.' for label in labels))
- L144 _label_text(label)

**name_to_labels** — Indirect or unexamined.

- L149 name == '.'
- L150 return []
- L151 not name
- L152 raise ValueError('empty name')
- L152 ValueError('empty name')
- L154 current = bytearray()
- L154 bytearray()
- L155 i = 0
- L156 i < len(name)
- L156 len(name)
- L157 char = name[i]
- L158 char == '\\'
- L159 i += 1
- L160 i >= len(name)
- L160 len(name)
- L161 raise ValueError(f'dangling escape in {name!r}')
- L161 ValueError(f'dangling escape in {name!r}')
- L162 digits = name[i:i + 3]
- L163 name[i].isdigit()
- L163 name[i].isdigit()
- L164 len(digits) != 3 or not digits.isdigit() or int(digits) > 255
- L164 len(digits)
- L164 digits.isdigit()
- L164 int(digits)
- L165 raise ValueError(f'bad \\DDD escape in {name!r}')
- L165 ValueError(f'bad \\DDD escape in {name!r}')
- L166 current.append(int(digits))
- L166 int(digits)
- L167 i += 3
- L169 current += name[i].encode()
- L169 name[i].encode()
- L170 i += 1
- L172 char == '.'
- L173 not current
- L174 raise ValueError(f'empty label in {name!r}')
- L174 ValueError(f'empty label in {name!r}')
- L175 labels.append(bytes(current))
- L175 bytes(current)
- L176 current = bytearray()
- L176 bytearray()
- L178 current += char.encode()
- L178 char.encode()
- L179 i += 1
- L180 current
- L181 labels.append(bytes(current))
- L181 bytes(current)
- L182 any((len(label) > _MAX_LABEL for label in labels))
- L182 any((len(label) > _MAX_LABEL for label in labels))
- L182 len(label)
- L183 raise ValueError(f'label longer than {_MAX_LABEL} octets in {name!r}')
- L183 ValueError(f'label longer than {_MAX_LABEL} octets in {name!r}')
- L184 sum((len(label) + 1 for label in labels)) + 1 > _MAX_NAME
- L184 sum((len(label) + 1 for label in labels))
- L184 len(label)
- L185 raise ValueError(f'name longer than {_MAX_NAME} octets')
- L185 ValueError(f'name longer than {_MAX_NAME} octets')
- L186 return labels

**encode_name** — test_safesearch.py / test_the_www_variant_of_a_safesearch_name_is_redirected_too, test_safesearch.py / test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname, test_integration_unbound.py / test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address, test_integration_unbound.py / test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer, test_hostile.py / test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr, test_dnswire.py / test_names_round_trip_escaped_labels, test_dnswire.py / test_encoding_a_label_longer_than_63_is_rejected, test_dnswire.py / test_name_of_255_octets_is_accepted_and_256_is_not, test_dnswire.py / test_empty_label_in_the_middle_of_a_name_is_rejected

- L190 return b''.join((bytes([len(label)]) + label for label in name_to_labels(name))) + b'\x00'
- L190 b''.join((bytes([len(label)]) + label for label in name_to_labels(name)))
- L190 bytes([len(label)])
- L190 name_to_labels(name)
- L190 len(label)

**name_from_rdata** — Indirect or unexamined.

- L195 return labels_to_text(_read_labels(rdata, 0)[0])
- L195 labels_to_text(_read_labels(rdata, 0)[0])
- L195 _read_labels(rdata, 0)

**_read_labels** — Indirect or unexamined.

- L205 wire_len = 1
- L207 hops = 0
- L208 cur = pos
- L209 True
- L210 cur >= len(data)
- L210 len(data)
- L211 raise WireError('truncated name')
- L211 WireError('truncated name')
- L212 octet = data[cur]
- L213 octet == 0
- L214 return (labels, end if end is not None else cur + 1)
- L214 end is not None
- L215 octet & 192 == 192
- L216 cur + 1 >= len(data)
- L216 len(data)
- L217 raise WireError('truncated compression pointer')
- L217 WireError('truncated compression pointer')
- L218 target = (octet & 63) << 8 | data[cur + 1]
- L219 end is None
- L220 end = cur + 2
- L221 target >= cur
- L222 raise WireError('compression pointer does not point backwards')
- L222 WireError('compression pointer does not point backwards')
- L223 hops += 1
- L224 hops > _MAX_HOPS
- L225 raise WireError(f'more than {_MAX_HOPS} compression pointers in one name')
- L225 WireError(f'more than {_MAX_HOPS} compression pointers in one name')
- L226 cur = target
- L228 octet & 192
- L229 raise WireError('reserved label type or label longer than 63 octets')
- L229 WireError('reserved label type or label longer than 63 octets')
- L230 cur + 1 + octet > len(data)
- L230 len(data)
- L231 raise WireError('truncated label')
- L231 WireError('truncated label')
- L232 wire_len += 1 + octet
- L233 wire_len > _MAX_NAME
- L234 raise WireError(f'name longer than {_MAX_NAME} octets')
- L234 WireError(f'name longer than {_MAX_NAME} octets')
- L235 labels.append(data[cur + 1:cur + 1 + octet])
- L236 cur += 1 + octet

**_expand_rdata** — Indirect or unexamined.

- L243 layout = _NAME_LAYOUTS.get(rtype)
- L243 _NAME_LAYOUTS.get(rtype)
- L244 layout is None
- L245 return data[start:end]
- L246 out = bytearray()
- L246 bytearray()
- L247 cur = start
- L249 part is None
- L250 labels, cur = _read_labels(data, cur)
- L250 _read_labels(data, cur)
- L251 cur > end
- L252 raise WireError('name overruns rdata')
- L252 WireError('name overruns rdata')
- L253 out += b''.join((bytes([len(label)]) + label for label in labels)) + b'\x00'
- L253 b''.join((bytes([len(label)]) + label for label in labels))
- L253 bytes([len(label)])
- L253 len(label)
- L255 cur + part > end
- L256 raise WireError('fixed rdata field overruns rdata')
- L256 WireError('fixed rdata field overruns rdata')
- L257 out += data[cur:cur + part]
- L258 cur += part
- L259 cur != end
- L260 raise WireError('rdata length mismatch')
- L260 WireError('rdata length mismatch')
- L261 return bytes(out)
- L261 bytes(out)

**parse** — test_upstream_observer.py / test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made, test_unbound_shim.py / test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata, test_unbound_shim.py / test_rrsig_is_attached_to_the_rrset_it_covers, test_safesearch.py / test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one, test_safesearch.py / test_the_chase_has_no_edns_when_the_client_has_none, test_safesearch.py / test_other_query_types_for_a_safesearch_name_are_relayed_untouched, test_safesearch.py / test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query, test_privilege_drop.py / test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user, test_privilege_drop.py / test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir, test_no_module.py / test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it, test_no_module.py / test_a_query_without_a_question_gets_formerr_and_never_reaches_unbound, test_no_module.py / test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header, test_no_module.py / test_the_module_boots_and_the_observer_socket_exists_only_with_a_module, test_no_module.py / test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir, test_no_module.py / test_the_real_process_starts_with_no_module_dir_forwards_and_stops_cleanly_on_sigterm, test_integration_unbound.py / test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client, test_integration_unbound.py / test_client_in_a_refused_subnet_gets_refused_through_the_proxy, test_integration_unbound.py / test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers, test_integration_unbound.py / test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists, test_hostile.py / test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds, test_hostile.py / test_a_chain_of_100_compression_pointers_is_still_a_name, test_hostile.py / test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed, test_hostile.py / test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr, test_hostile.py / test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line, test_hostile.py / test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail, test_hostile.py / test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once, test_hostile.py / test_a_name_first_written_beyond_the_14_bit_pointer_range_is_never_a_pointer_target, test_frontend_e2e.py / test_blocked_name_gets_the_block_answer_and_never_reaches_unbound, test_frontend_e2e.py / test_blocked_aaaa_gets_the_ipv6_block_address, test_frontend_e2e.py / test_blocked_type_without_an_address_gets_nodata_with_soa, test_frontend_e2e.py / test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns, test_frontend_e2e.py / test_noaaaa_answer_is_nodata_and_fires_the_reply_callback, test_frontend_e2e.py / test_python_control_txt_answer_round_trips_through_the_codec, test_frontend_e2e.py / test_allowed_name_is_forwarded_and_the_reply_relayed_byte_for_byte, test_frontend_e2e.py / test_cname_chain_reaching_a_blocked_name_gets_the_block_answer, test_frontend_e2e.py / test_header_only_query_without_a_question_gets_formerr, test_frontend_e2e.py / test_query_with_a_broken_question_gets_formerr, test_frontend_e2e.py / test_unbound_not_answering_gives_servfail, test_frontend_e2e.py / test_unparseable_unbound_reply_gives_servfail, test_frontend_e2e.py / test_module_exception_gives_servfail, test_frontend_e2e.py / test_module_error_state_gives_servfail, test_frontend_e2e.py / test_restart_next_without_a_planted_cname_referral_gives_servfail, test_frontend_e2e.py / test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records, test_frontend_e2e.py / test_finished_without_any_message_is_servfail, test_frontend_e2e.py / test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header, test_frontend_e2e.py / test_tcp_client_connection_reuses_one_upstream_connection_and_header, test_frontend_e2e.py / test_udp_query_unanswered_by_unbound_gets_servfail, test_frontend_e2e.py / test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down, test_dot.py / test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address, test_dot.py / test_tls_1_2_and_1_3_clients_are_both_served, test_dot.py / test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving, test_dnswire.py / test_parse_hand_built_query, test_dnswire.py / test_response_round_trips_and_compresses_owner_names, test_dnswire.py / test_parse_expands_compression_pointers_inside_rdata, test_dnswire.py / test_parse_keeps_rdata_of_types_that_may_not_be_compressed, test_dnswire.py / test_parse_ignores_bytes_after_the_last_record, test_dnswire.py / test_names_round_trip_escaped_labels, test_dnswire.py / test_opt_record_marks_edns_and_carries_the_do_bit, test_dnswire.py / test_every_truncation_of_a_valid_response_is_rejected, test_dnswire.py / test_pointer_to_itself_is_rejected, test_dnswire.py / test_forward_pointer_is_rejected, test_dnswire.py / test_two_pointers_aimed_at_each_other_are_rejected, test_dnswire.py / test_truncated_pointer_is_rejected, test_dnswire.py / test_label_longer_than_63_or_reserved_type_is_rejected, test_dnswire.py / test_name_of_255_octets_is_accepted_and_256_is_not, test_dnswire.py / test_question_count_zero_parses_to_no_questions, test_dnswire.py / test_header_counts_larger_than_the_packet_are_rejected_before_parsing, test_dnswire.py / test_header_shorter_than_twelve_bytes_is_rejected, test_dnswire.py / test_rdlength_beyond_the_packet_is_rejected, test_dnswire.py / test_name_inside_rdata_that_runs_past_rdlength_is_rejected, test_connection_limits.py / test_the_tcp_cap_does_not_limit_udp, test_connection_limits.py / test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served

- L266 len(data) < _HEADER.size
- L266 len(data)
- L267 raise WireError('short header')
- L267 WireError('short header')
- L268 msg_id, flags, qdcount, ancount, nscount, arcount = _HEADER.unpack_from(data)
- L268 _HEADER.unpack_from(data)
- L269 qdcount * 5 + (ancount + nscount + arcount) * 11 > len(data) - _HEADER.size
- L269 len(data)
- L270 raise WireError('record counts exceed packet size')
- L270 WireError('record counts exceed packet size')
- L271 pos = _HEADER.size
- L272 message = Message(msg_id, flags)
- L272 Message(msg_id, flags)
- L273 range(qdcount)
- L274 labels, pos = _read_labels(data, pos)
- L274 _read_labels(data, pos)
- L275 pos + 4 > len(data)
- L275 len(data)
- L276 raise WireError('truncated question')
- L276 WireError('truncated question')
- L277 qtype, qclass = struct.unpack_from('!HH', data, pos)
- L277 struct.unpack_from('!HH', data, pos)
- L278 pos += 4
- L279 message.questions.append(Question(labels_to_text(labels), qtype, qclass))
- L279 Question(labels_to_text(labels), qtype, qclass)
- L279 labels_to_text(labels)
- L281 range(count)
- L282 labels, pos = _read_labels(data, pos)
- L282 _read_labels(data, pos)
- L283 pos + 10 > len(data)
- L283 len(data)
- L284 raise WireError('truncated record')
- L284 WireError('truncated record')
- L285 rtype, rclass, ttl, rdlength = struct.unpack_from('!HHIH', data, pos)
- L285 struct.unpack_from('!HHIH', data, pos)
- L286 pos += 10
- L287 pos + rdlength > len(data)
- L287 len(data)
- L288 raise WireError('rdata overruns packet')
- L288 WireError('rdata overruns packet')
- L289 section.append(RR(labels_to_text(labels), rtype, rclass, ttl, _expand_rdata(data, rtype, pos, pos + rdlength)))
- L290 RR(labels_to_text(labels), rtype, rclass, ttl, _expand_rdata(data, rtype, pos, pos + rdlength))
- L290 labels_to_text(labels)
- L290 _expand_rdata(data, rtype, pos, pos + rdlength)
- L292 pos += rdlength
- L293 return message

**encode** — test_unbound_shim.py / test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata, test_unbound_shim.py / test_rrsig_is_attached_to_the_rrset_it_covers, test_hostile.py / test_the_question_class_reaches_the_module, test_hostile.py / test_a_name_first_written_beyond_the_14_bit_pointer_range_is_never_a_pointer_target, test_frontend_e2e.py / test_python_control_txt_answer_round_trips_through_the_codec, test_dot.py / test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving, test_dnswire.py / test_encode_query_matches_hand_built_bytes, test_dnswire.py / test_response_round_trips_and_compresses_owner_names, test_dnswire.py / test_opt_record_marks_edns_and_carries_the_do_bit

- L301 out = bytearray(_HEADER.pack(message.id, message.flags, len(message.questions), len(message.answers), len(message.authority), len(message.additional)))
- L301 bytearray(_HEADER.pack(message.id, message.flags, len(message.questions), len(message.answers), len(message.authority), len(message.additional)))
- L302 _HEADER.pack(message.id, message.flags, len(message.questions), len(message.answers), len(message.authority), len(message.additional))
- L305 len(message.questions)
- L306 len(message.answers)
- L307 len(message.authority)
- L308 len(message.additional)
- L314 labels = name_to_labels(name)
- L314 name_to_labels(name)
- L315 folded = [label.lower() for label in labels]
- L315 label.lower()
- L316 enumerate(labels)
- L317 suffix = tuple(folded[i:])
- L317 tuple(folded[i:])
- L318 suffix in seen
- L319 out.extend(struct.pack('!H', 49152 | seen[suffix]))
- L319 struct.pack('!H', 49152 | seen[suffix])
- L320 return
- L321 len(out) < 16384
- L321 len(out)
- L322 seen[suffix] = len(out)
- L322 len(out)
- L323 out.append(len(label))
- L323 len(label)
- L324 out.extend(label)
- L325 out.append(0)
- L328 put_name(question.name)
- L329 out.extend(struct.pack('!HH', question.qtype, question.qclass))
- L329 struct.pack('!HH', question.qtype, question.qclass)
- L331 put_name(rr.name)
- L332 out.extend(struct.pack('!HHIH', rr.rtype, rr.rclass, rr.ttl, len(rr.rdata)))
- L332 struct.pack('!HHIH', rr.rtype, rr.rclass, rr.ttl, len(rr.rdata))
- L332 len(rr.rdata)
- L333 out.extend(rr.rdata)
- L334 return bytes(out)
- L334 bytes(out)

**_txt_rdata** — Indirect or unexamined.

- L341 strings = [token.encode() for token in shlex.split(rest)]
- L341 token.encode()
- L341 shlex.split(rest)
- L342 not strings or any((len(s) > 255 for s in strings))
- L342 any((len(s) > 255 for s in strings))
- L342 len(s)
- L343 raise ValueError('TXT needs at least one character-string of at most 255 octets')
- L343 ValueError('TXT needs at least one character-string of at most 255 octets')
- L344 return b''.join((bytes([len(s)]) + s for s in strings))
- L344 b''.join((bytes([len(s)]) + s for s in strings))
- L344 bytes([len(s)])
- L344 len(s)

**_soa_rdata** — Indirect or unexamined.

- L348 fields = rest.split()
- L348 rest.split()
- L349 len(fields) != 7
- L349 len(fields)
- L350 raise ValueError('SOA rdata is: mname rname serial refresh retry expire minimum')
- L350 ValueError('SOA rdata is: mname rname serial refresh retry expire minimum')
- L351 numbers = [int(value) for value in fields[2:]]
- L351 int(value)
- L352 any((not 0 <= number <= 4294967295 for number in numbers))
- L352 any((not 0 <= number <= 4294967295 for number in numbers))
- L353 raise ValueError('SOA counter out of range')
- L353 ValueError('SOA counter out of range')
- L354 return encode_name(fields[0]) + encode_name(fields[1]) + struct.pack('!IIIII', *numbers)
- L354 struct.pack('!IIIII', *numbers)
- L354 encode_name(fields[0])
- L354 encode_name(fields[1])

**rr_from_text** — test_unbound_shim.py / test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata, test_unbound_shim.py / test_rrsig_is_attached_to_the_rrset_it_covers, test_dnswire.py / test_rr_from_text_builds_the_wire_rdata, test_dnswire.py / test_rr_from_text_rejects_what_it_cannot_encode

- L368 parts = line.split(None, 4)
- L368 line.split(None, 4)
- L369 len(parts) < 5
- L369 len(parts)
- L370 raise ValueError(f"expected 'name ttl IN type rdata': {line!r}")
- L370 ValueError(f"expected 'name ttl IN type rdata': {line!r}")
- L371 name, ttl, rclass, rtype, rest = parts
- L372 not ttl.isdigit() or int(ttl) > 4294967295
- L372 ttl.isdigit()
- L372 int(ttl)
- L373 raise ValueError(f'bad ttl {ttl!r}')
- L373 ValueError(f'bad ttl {ttl!r}')
- L374 rclass.upper() != 'IN'
- L374 rclass.upper()
- L375 raise ValueError(f'unsupported class {rclass!r}')
- L375 ValueError(f'unsupported class {rclass!r}')
- L376 rtype.upper() not in _TEXT_RDATA
- L376 rtype.upper()
- L377 raise ValueError(f'unsupported RR type {rtype!r}')
- L377 ValueError(f'unsupported RR type {rtype!r}')
- L378 code, build = _TEXT_RDATA[rtype.upper()]
- L378 rtype.upper()
- L379 name_to_labels(name)
- L380 return RR(name, code, CLASS_IN, int(ttl), build(rest))
- L380 RR(name, code, CLASS_IN, int(ttl), build(rest))
- L380 int(ttl)
- L380 build(rest)

**rcode** — Indirect or unexamined.

- L116 return self.flags & 15

**opcode** — Indirect or unexamined.

- L120 return self.flags >> 11 & 15

**put_name** — Indirect or unexamined.

- L314 labels = name_to_labels(name)
- L314 name_to_labels(name)
- L315 folded = [label.lower() for label in labels]
- L315 label.lower()
- L316 enumerate(labels)
- L317 suffix = tuple(folded[i:])
- L317 tuple(folded[i:])
- L318 suffix in seen
- L319 out.extend(struct.pack('!H', 49152 | seen[suffix]))
- L319 struct.pack('!H', 49152 | seen[suffix])
- L320 return
- L321 len(out) < 16384
- L321 len(out)
- L322 seen[suffix] = len(out)
- L322 len(out)
- L323 out.append(len(label))
- L323 len(label)
- L324 out.extend(label)
- L325 out.append(0)
