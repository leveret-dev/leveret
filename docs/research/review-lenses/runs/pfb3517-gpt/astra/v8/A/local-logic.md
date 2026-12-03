# Local logic review, run A

Historical snapshot `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Production locations are relative to `src/usr/local/pkg/pfblockerng/dns_proxy/`. Test locations are relative to the checkout.

## Candidates

| ID | Reach | Confidence | Location | Scenario, consequence and reasoning |
|---|---|---|---|---|
| 1 | supported | sure | `pfb_dns_proxy.py:401` | A truncated SafeSearch target response loses TC. Only its answers are copied into a fresh message with the planted flags. A target that needs TCP can therefore yield the baked address, a lone CNAME, or an incomplete positive answer with no retry indication. |
| 2 | supported | sure | `pfb_dns_proxy.py:584` | A complete target answer can fit its UDP allowance before the planted CNAME is added and exceed the original client's allowance afterwards. Nothing checks the final wire length or truncates whole RRsets. Clients can lose the datagram without a signal to retry over TCP. [RFC 1035 §4.2.1](https://www.rfc-editor.org/rfc/rfc1035.html#section-4.2.1) and [RFC 6891 §6.2.3](https://www.rfc-editor.org/rfc/rfc6891.html#section-6.2.3). |
| 3 | supported | sure | `pfb_dns_proxy.py:545` | Over TCP, adding the alias and expanding compressed names can take a valid near-limit target answer past 65,535 bytes. Packing its length then raises outside resolve's error handling and closes the client connection without answering. |
| 4 | supported | sure | `pfb_dns_proxy.py:399` | The chase always sets RD and loses CD and all client EDNS options except DO. An explicitly nonrecursive query can initiate recursion. A client requesting checking disabled or supplying subnet scope can receive an answer resolved under different settings. |
| 5 | supported | sure | `pfb_dns_proxy.py:401` | When there is no baked address, a negative target response loses both its rcode and its authority SOA. The client receives a successful lone CNAME and loses the negative caching information. The no-baked test pins the lone CNAME for NODATA but does not check the negative authority. |
| 6 | supported | likely | `pfb_dns_proxy.py:373` | An original upstream answer that already contains the SafeSearch target CNAME and an address takes the module's post-restart branch. That branch sets rep.security on the same object. Identity and rcode remain equal, so raw relay ignores this change and can leave AD set. See pfb_unbound.py:7343–7359. The general fast path also misses in-place edits to flags and sections. |
| 7 | supported | sure | `pfb_dns_proxy.py:339` | The exactly-one-question guard rejects valid DNS Cookie discovery requests in both modes. The client gets FORMERR before Unbound can process the cookie. [RFC 9619 appendix A.1](https://www.rfc-editor.org/rfc/rfc9619.html#appendix-A.1). |
| 8 | supported | sure | `pfb_dns_proxy.py:245` | The first OPT supplies only DO for a locally answered query. Unsupported EDNS versions receive ordinary answers instead of BADVERS, and duplicate OPT records can receive ordinary answers instead of FORMERR. [RFC 6891 §6.1](https://www.rfc-editor.org/rfc/rfc6891.html#section-6.1). |
| 9 | supported | sure | `pfb_dns_proxy.py:259` | A locally answered signed query receives no response TSIG. A verifying client discards the synthetic answer. Unchanged relays keep the upstream signature. [RFC 8945 §5.4](https://www.rfc-editor.org/rfc/rfc8945.html#section-5.4). |
| 10 | supported | sure | `pfb_dns_proxy.py:353` | Although the question class reaches the module, its local-answer paths construct IN records regardless of class. For a listed name and a non-IN address question the echoed question and answer classes disagree. test_hostile.py:306 checks the incoming class only. |
| 11 | supported | sure | `pfb_dns_proxy.py:338` | Non-QUERY opcodes return forward's result directly. Upstream silence yields no client reply, contrary to the documented no-module timeout behavior. A proxy-generated error on this path would also need to preserve the opcode. |
| 12 | supported | likely | `pfb_dns_proxy.py:655` | Any failure after sending a request on a reused connection triggers replay, including loss of the reply after the operation completed. Non-idempotent DNS operations can consequently be submitted twice where the configured peer supports them. |
| 13 | latent | sure | `pfb_dns_proxy.py:654` | One upstream length-prefixed message is returned per request. A multi-message AXFR stops after its first message, and the next request can consume a leftover frame. The TCP reader does not check transaction ID. Appliance support for serving zone transfers was not established. [RFC 5936 §2.2](https://www.rfc-editor.org/rfc/rfc5936.html#section-2.2). |
| 14 | supported | likely | `pfb_dns_proxy.py:652` | The upstream write drain has no timeout. A blocked upstream writer can outlive the configured deadline and retain its client slot. Read prefix, body, connection and retry each receive another full timeout, so even bounded stages can considerably exceed the advertised wait. |
| 15 | supported | sure | `pfb_dns_proxy.py:578` | On an explicitly wildcard-bound UDP listener, sockname gives the wildcard. The PROXY destination loses the actual receiving address and the outbound response source is left to routing. The generated pfSense service ordinarily binds individual addresses. |
| 16 | default | sure | `pfb_dns_proxy.py:553` | TCP overload logging rearms only when every client disconnects. Separate overloads with a long-lived client between them are reported as one burst. UDP has the corresponding zero-inflight condition at line 587. |
| 17 | supported | likely | `pfb_dns_proxy.py:500` | stop gathers explicitly spawned UDP tasks only. A TCP handler awaiting Unbound can outlive stop and module deinitialization in an embedding event loop. Closing its client writer does not cancel its upstream read. A pending accept can also start after the writer snapshot. |
| 18 | latent | sure | `pfb_dns_proxy.py:572` | UDP admission increments the counter before scheduling the coroutine. Cancellation before the coroutine first runs skips its finally block. A stopped and reused frontend retains a phantom in-flight query. |
| 19 | supported | sure | `pfb_dns_proxy.py:443` | Any existing socket is assumed stale. A second instance using the same module directory replaces an active observer, then either instance can unlink the other's socket during stop. A single supervised instance avoids the overlap. |
| 20 | supported | sure | `pfb_dns_proxy.py:448` | If setup fails after bind, the exception path closes the descriptor but leaves the bound filesystem pathname. The daemon continues with observer service disabled and a socket entry that cannot receive. |
| 21 | supported | sure | `pfb_dns_proxy.py:277` | The observer serializes all options, but the receiver rejects the entire report if there are over eight or any one exceeds its size cap. Valid EDE information and the associated counter are lost along with the unrelated options. |
| 22 | supported | sure | `pfsense_dot.py:45` | Non-ASCII text in a base64 field raises ValueError outside the binascii.Error handler. A broken certificate can abort startup before binding plain DNS. The intended fallback catches DotConfigError only. |
| 23 | supported | sure | `pfsense_dot.py:102` | Temporary directory creation, writing PEMs and cleanup sit outside the OSError translation for load_cert_chain. With an unavailable or full temp filesystem, optional DoT takes down plain DNS too. |
| 24 | supported | likely | `pfsense_dot.py:66` | ElementTree can raise LookupError for an unknown XML encoding. Neither XML error handler covers it, so plain startup can fail. The unbounded int conversion of tlsport on line 86 similarly lets ValueError escape on Python with decimal conversion limits. |
| 25 | supported | sure | `pfb_dns_proxy.py:673` | The CLI validates the upstream port but not the listener port or timeout. An out-of-range listener port can raise OverflowError outside ListenError. A nonpositive timeout is accepted and makes upstream operations expire immediately. |
| 26 | supported | sure | `pfb_dns_proxy.py:183` | Independent bracket removal accepts unmatched brackets and can produce an empty host from a bracket pair. A malformed upstream can therefore resolve to an unintended endpoint or fail repeatedly at query time rather than producing a configuration error. |
| 27 | supported | sure | `unbound_shim.py:449` | A missing or inaccessible module directory fails chdir after global state, builtins and sys.path were modified, before rollback is armed. A second boot in the same process then fails with “shim already installed”. |
| 28 | latent | sure | `unbound_shim.py:476` | Uninstall restores only the main module. Its directory-specific pfb_dnsbl_regex_rules dependency remains in sys.modules. A subsequent install from another directory can silently use the first directory's rule implementation. |
| 29 | latent | sure | `pfb_dns_proxy.py:118` | A second boot overwrites the saved stderr before install rejects the nested call. Shutdown of the original module then restores its own redirected logger instead of the original stderr. |
| 30 | supported | sure | `unbound_shim.py:211` | A signature preceding the covered records forms an independent RRset and is never reattached. Order changes counts and the first RR type exposed to get_o_type and reply logging. The test only puts the signature after the covered record. |
| 31 | supported | sure | `dnswire.py:86` | The partial mnemonic table labels known types such as CAA as TYPE257. get_q_type and get_o_type use these strings in reply and observer logs, so operators lose the native mnemonic. |
| 32 | latent | sure | `dnswire.py:195` | name_from_rdata reads one name and ignores the remaining offset, accepting trailing bytes as part of a supposedly single-name RDATA value. The current planted CNAME producer validates the target. |
| 33 | latent | sure | `dnswire.py:341` | Shell tokenization of TXT presentation text does not implement DNS decimal escapes. A caller encoding escaped octets gets different bytes. Existing typical control replies are simple quoted strings. |
| 34 | latent | sure | `unbound_shim.py:281` | TXT validates each string's byte length but not aggregate RDLENGTH. Many valid-sized strings exceed the 16-bit aggregate field, raising struct.error during DnsMsg construction after the ValueError handler instead of returning False. |
| 35 | supported | sure | `pfb_dns_proxy.py:354` | Client source port is known to both transports but every normal module_qstate gets port zero. Registered reply callbacks cannot recover it from repinfo. The shipped logging consumer currently reads only the address. |
| 36 | supported | sure | `dnswire.py:116` | Message.rcode exposes only the header nibble. A relayed BADVERS response survives on the wire, but base_rcode and module accounting see NOERROR. [RFC 6891 §6.1.3](https://www.rfc-editor.org/rfc/rfc6891.html#section-6.1.3). |
| 37 | latent | sure | `dnswire.py:224` | The pointer-hop limit also rejects valid backwards-only chains whose expanded name is short. Label count and pointer count are independent. The tests explicitly pin the policy, so compatibility cost is limited to peers producing such encodings. |
| 38 | supported | sure | `tests/dns_proxy/test_unbound_clause_shape.py:74` | The socket inventory discards wildcard and other non-loopback binds before comparing against an exact set. Extra listeners alongside expected loopbacks can pass the “only loopback” assertion. |
| 39 | supported | sure | `tests/dns_proxy/frontend_helpers.py:282` | Concurrent UDP and TCP helpers acquire all endpoints before entering their cleanup blocks. A later bind or connect failure skips explicit cleanup of every earlier endpoint and can leak transports into subsequent test work. |
| 40 | supported | sure | `tests/dns_proxy/frontend_helpers.py:193` | Failure opening the UDP fixture endpoint after TCP startup leaks the TCP listener because async context entry never completes. The silent fixture also suppresses only UDP replies, so silence on TCP cannot be modeled by that switch. |
| 41 | supported | likely | `tests/dns_proxy/conftest.py:60` | SafeSearch, bypass and forwarding fixtures rely on sibling fixture setup order. Boot does not depend on the preparation fixture. If another fixture requests boot first, the in-memory configuration is already captured when the file is modified. |
| 42 | supported | sure | `tests/dns_proxy/dot_helpers.py:26` | The probe closes before the target bind, and probes TCP only even where a later test expects an unused UDP port. Concurrent tests or a UDP occupant can yield unrelated results. Integration _free_port duplicates the pattern. |
| 43 | supported | sure | `tests/dns_proxy/hang_guard.py:26` | Installing the test timer overwrites a previous process timer. Teardown restores only the handler. An outer watchdog no longer fires. Failure setting a malformed timer also precedes the finally that restores the handler. |
| 44 | supported | likely | `tests/dns_proxy/hang_guard.py:23` | The one-shot watchdog raises ordinary TimeoutError. A wait or callback that already handles TimeoutError or Exception can consume it and continue, leaving no watchdog for the rest of the test. The regression test exercises a pure loop only. |
| 45 | latent | sure | `tests/dns_proxy/test_integration_unbound.py:645` | The EDE helper reads two bytes without requiring an option payload of that length or verifying that it fits. A malformed option can consume the next option header as its info code or raise struct.error, misreporting what Unbound forwarded. |
| 46 | supported | sure | `tests/dns_proxy/test_integration_unbound.py:182` | Both module-scoped Unbound fixtures give FakeUnbound the same mutable AUTHORITATIVE dictionary. Test additions become visible in the other fixture and persist across cases. Unique names hide the coupling in current cases. |
| 47 | supported | likely | `tests/dns_proxy/test_privilege_drop.py:166` | The candidate interpreter probe checks imports but not the required Python version. A traversable older interpreter can pass the probe and then fail starting the proxy under the chosen account. |
| 48 | supported | sure | `tests/dns_proxy/frontend_helpers.py:152` | The fake authoritative truncates incoming UDP queries at 4096 bytes regardless of the advertised size. Parsing a larger fixture query can kill its server thread and turn a protocol failure into a watchdog timeout. |
| 49 | supported | sure | `tests/dns_proxy/test_hostile.py:112` | The test for rejection before parsing checks the reply and elapsed time. A fast parser that did unnecessary work and then produced the same FORMERR can still pass. Observing parser invocation would distinguish the paths. |
| 50 | supported | sure | `tests/dns_proxy/test_safesearch.py:151` | The chase test explicitly expects RD as the only header flag. It can pass while production drops CD or initiates recursion for a client that did not request it. |
| 51 | supported | sure | `tests/dns_proxy/test_integration_unbound.py:298` | The refusal test exercises a name that reaches Unbound. Its assertions cannot establish consistent access-control outcomes for locally answered names. The local-answer path at pfb_dns_proxy.py:358 finishes before Unbound evaluates the client policy; reconcile authorization before local decisions. |
| 52 | supported | likely | `pfb_dns_proxy.py:619` | The UDP deadline starts after endpoint creation. With a hostname upstream, asynchronous address resolution can exceed the configured timeout before the reply timer starts. |
| 53 | latent | sure | `unbound_shim.py:449` | A relative module directory is made absolute, then chdir persists after uninstall. Repeating boot with the same relative CLI value in a reused process resolves it beneath the previous module directory. |
| 54 | supported | sure | `tests/dns_proxy/test_unbound_shim.py:350` | The install failure case deliberately enters an existing directory before raising from imported code. It misses the earlier chdir failure that leaves the shim installed. |
| 55 | supported | sure | `pfb_dns_proxy.py:364` | Every parseable upstream reply, including a refusal or a server error, goes through the normal post-resolution rewrite path. SafeSearch can replace the original resolver disposition. Preserve terminal resolver errors through policy processing. |
| 56 | latent | sure | `dnswire.py:315` | Case-folded suffix keys can make a later mixed-case owner adopt the casing of an earlier owner or question. Name identity survives, but exact presentation changes on encoding. The block-answer test intentionally expects client case, so this is a compatibility detail for other synthesized records. |
| 57 | supported | likely | `pfb_dns_proxy.py:224` | socket.gaierror may carry a negative EAI code. Passing it to os.strerror yields an unknown OS error string instead of the resolver's diagnostic for the address that failed to bind. |
| 58 | latent | sure | `pfb_dns_proxy.py:498` | An unlink error other than a missing file interrupts stop before cancellation and gathering, and serve's finally then skips module shutdown. Directory permission changes can leave worker state alive in an embedding process. |
| 59 | latent | sure | `pfb_dns_proxy.py:474` | Listener start transfers ownership piecemeal. If starting a later server or UDP transport raises, untransferred raw listener sockets have no explicit cleanup in serve's second finally. Descriptor lifetime then depends on object finalization. |
| 60 | supported | sure | `tests/dns_proxy/test_no_module.py:203` | The overload test wakes on any warning and inspects a snapshot of in-flight count and replies. It closes the transport before a delayed response to the second query could arrive. Another warning can make it pass without establishing which query was dropped. |
| 61 | supported | sure | `tests/dns_proxy/test_connection_limits.py:221` | The warning-rearm test fully drains the client set between bursts, leaving the long-lived-client case uncovered. Admission may recover and saturate again without producing the expected new warning. |
| 62 | latent | sure | `unbound_shim.py:312` | Python indexing makes negative module IDs alias the last slots, contrary to an ID range of 0 through 15. The shipped caller uses only ID zero. |
| 63 | latent | sure | `dnswire.py:198` | Negative offsets accepted by the internal label reader index from the end of the buffer instead of reporting an invalid offset. Production parse and RDATA callers construct nonnegative offsets. |
| 64 | latent | sure | `dnswire.py:144` | The presentation formatter permits an empty non-root label in the supplied label list. Its output can collapse to the root or become a name the inverse parser rejects. Wire callers only supply nonempty component labels. |
| 65 | latent | sure | `unbound_shim.py:284` | DNSMessage.question and default_ttl are accepted and stored but never used when set_return_msg constructs the message. An extension expecting these pythonmod inputs to affect the returned question or default TTL gets different behavior; shipped RR producers supply explicit TTLs. |
| 66 | supported | sure | `pfb_dns_proxy.py:291` | Observer reports omit extended rcode, and the receiving callback gets flags alone. An upstream extended error whose low nibble resembles an ordinary rcode can be logged under the wrong classification when other detection signals are present. |
| 67 | supported | likely | `pfb_dns_proxy.py:216` | The IPv6 TCP socket comes from create_server but IPv6 UDP uses a bare socket without an explicit IPV6_V6ONLY choice. On dual-stack-default systems the wildcard listeners can disagree on family coverage and the later IPv4 bind can be skipped. Generated appliance configurations use specific addresses. |
| 68 | latent | sure | `tests/dns_proxy/frontend_helpers.py:119` | FakeUnbound looks up the question class only indirectly through the question echo. Its zone is keyed by name and type, so a non-IN question can get fixture IN data and mask class handling regressions. |
| 69 | latent | sure | `tests/dns_proxy/test_upstream_observer.py:291` | The exact-cap test invokes the receiver directly. A report that passes these assertions can still be too large for the platform's Unix datagram send limit and get lost at the sender. Platform-specific delivery remains unverified. |
| 70 | latent | sure | `unbound_shim.py:188` | Known DNS classes other than IN are rendered as generic numeric class names. For example CHAOS is exposed as CLASS3. The question still contains the original numeric class; only a caller reading qclass_str sees the difference. |
| 71 | latent | sure | `pfb_dns_proxy.py:258` | Rebuilding from a module message preserves AA but drops module TC and all low rcode bits from rep.flags. A module returning a truncated or negative message through flags with return_rcode zero gets a complete-looking NOERROR. Current local block paths generally use return_rcode. |
| 72 | latent | sure | `unbound_shim.py:242` | The raw RR lists and the packed rrset structure become independent copies. A module editing an rrset's data or TTL in place sees that change in rep but not in the subsequently encoded raw section. |
| 73 | latent | sure | `pfsense_dot.py:52` | Duplicate CA refids resolve to the last entry while duplicate certificate refids resolve to the first. Reordering an inconsistent imported configuration can select a different chain, potentially preventing clients from validating the certificate. |
| 74 | latent | sure | `pfb_upstream_observer.py:62` | Teardown retains the closed socket and the one-time warning flag. A subsequent initialization that cannot allocate a socket leaves the old closed reference, and a successful reinitialization does not rearm the diagnostic for a new lifetime. |
| 75 | latent | sure | `pfb_dns_proxy.py:107` | Directory write access alone does not ensure the module can open py_error.log. With a writable directory but an unusable entry at that name, init_standard can exhaust its two logging attempts and install redirected stderr without a live handler. Inspect the path and handler actually selected. |
| 76 | supported | sure | `tests/dns_proxy/test_unbound_clause_shape.py:71` | The /proc address constants assume little-endian host ordering. The same loopback sockets on a big-endian Linux runner are omitted, so the exact-set assertion fails. |
| 77 | latent | sure | `tests/dns_proxy/frontend_helpers.py:325` | running_proxy's readiness regex accepts only a line starting with the IPv4 loopback endpoint. A valid IPv6-only or reordered listen list can serve successfully and still be killed by the fixture watchdog. |
| 78 | latent | sure | `dnswire.py:357` | IPv6Address accepts scoped IPv6 text, but packing the address into AAAA drops the scope. A text RR such as an interface-scoped link-local value can silently become an unscoped record. Current production uses configured address strings. |
| 79 | latent | likely | `pfb_dns_proxy.py:480` | If serve_listeners is passed a mixed UDP/TCP Listener together with a TLS context, it starts TLS on TCP but silently serves plain UDP on the same address. Current DoT caller binds TCP only. |
| 80 | supported | sure | `tests/dns_proxy/test_hostile.py:93` | Wall-clock thresholds include process descheduling. A slow or overloaded CI worker can flag a functionally correct bounded parser. The fixture clock provides no independent evidence that the measured interval was CPU work. |
| 81 | latent | sure | `pfb_dns_proxy.py:88` | The eight-RR guard counts all non-question records alike. A legitimate standard QUERY with more than eight known-answer or auxiliary records gets FORMERR even in no-module mode. Scope depends on which DNS extensions the configured resolver supports. |
| 82 | latent | sure | `pfb_dns_proxy.py:275` | A report qname is bounded by presentation string length only. Invalid presentation names can reach module logging, while constructing qname or qname_list from the same object can raise. The bundled producer normally supplies a name from Unbound. |
| 83 | latent | sure | `tests/dns_proxy/test_unbound_shim.py:252` | The test for preserving a previous result starts with return_msg equal to None. It would also pass a regression that discards an already-populated result on conversion failure. |

## Function inventory

Each entry includes its input and result types, decision points, and the state or observation checked. For production functions the review notes address boundaries, branch selection, unexpected inputs and preservation of prior work together. Candidate IDs refer to the table above. For tests the domain is the concrete fixture or parametrization, and the listed observations are what the test actually checks. External runtime behavior beyond those observations is assumed. Earlier-function equivalence is inapplicable throughout the snapshot. Where the shim emulates an existing interface, its native consumers are addressed in the notes.

Numeric domains used below include all 16-bit query IDs/types/classes, all 32-bit wire TTLs, 0–63 octets per ordinary label and at most 255 octets per expanded wire name. A network input can be empty, partial or padded. RR sections are ordered and may contain duplicates. A forwarder returns reply bytes or None and can fail or be cancelled. Actual transport endpoints contain a kernel-supplied IP and port. Traces included the generated service arguments, ordinary forwarding, locally generated answers, module restart, and upstream observation.


### dnswire.py

- **type_str** (line 85) — `(rtype: int) → str`.
  Lookup falls back to numeric spelling for every missing key; table coverage affects native log names.
  Candidate 31.
- **Message.rcode** (line 115) — `(self) → int`.
  Only four low bits survive; EDNS contributes independently.
  Candidate 36.
- **Message.opcode** (line 119) — `(self) → int`.
  Right shift and mask isolate four opcode bits regardless of QR or rcode.
- **make_opt** (line 123) — `(udp_size: int=1232, *, do: bool=False) → RR`.
  Branches and boundaries: do.
  Class conveys advertised size, root owner and empty data are fixed, DO controls the high flag bit. Wire callers use the default or a u16.
- **_label_text** (line 131) — `(label: bytes) → str`.
  Branches and boundaries: each label, octet in (46, 92), 33 <= octet <= 126.
  Handles dot and backslash first, printable ASCII directly, other octets as padded decimals, preserving byte order.
- **labels_to_text** (line 143) — `(labels: list[bytes]) → str`.
  Concatenates labels in order and emits a terminal dot; empty-list root works.
  Candidate 64.
- **name_to_labels** (line 147) — `(name: str) → list[bytes]`.
  Branches and boundaries: name == '.', not name, i < len(name), char == '\\', i >= len(name), name[i].isdigit(), len(digits) != 3 or not digits.isdigit() or int(digits) > 255, char == '.', not current, current, any((len(label) > _MAX_LABEL for label in labels)), sum((len(label) + 1 for label in labels)) + 1 > _MAX_NAME.
  Root and empty input diverge; rejects empty components, missing escape operands, oversize octets, labels and names. Final relative label is retained; both size checks operate on encoded bytes.
- **encode_name** (line 189) — `(name: str) → bytes`.
  Length-prefixes every validated label and emits one terminator, including for root.
- **name_from_rdata** (line 193) — `(rdata: bytes) → str`.
  Decodes at offset zero but does not check exact consumption.
  Candidate 32.
- **_read_labels** (line 198) — `(data: bytes, pos: int) → tuple[list[bytes], int]`.
  Branches and boundaries: True, cur >= len(data), octet == 0, end is not None, octet & 192 == 192, cur + 1 >= len(data), end is None, target >= cur, hops > _MAX_HOPS, octet & 192, cur + 1 + octet > len(data), wire_len > _MAX_NAME.
  Checks each buffer access, reserved label class, running expanded length and strictly earlier pointer destination; saves first resume offset across jumps. Hop count bounds work independently of label count.
  Candidate 37, 63.
- **_expand_rdata** (line 242) — `(data: bytes, rtype: int, start: int, end: int) → bytes`.
  Branches and boundaries: layout is None, each layout, part is None, cur > end, cur + part > end, cur != end.
  Canonicalizes known layouts in order, preserves opaque types, checks the consumed source cursor after every field and at the end.
- **parse** (line 264) — `(data: bytes) → Message`.
  Branches and boundaries: len(data) < _HEADER.size, qdcount * 5 + (ancount + nscount + arcount) * 11 > len(data) - _HEADER.size, each range(qdcount), pos + 4 > len(data), each ((message.answers, ancount), (message.authority, nscount), (message.additional, arcount)), each range(count), pos + 10 > len(data), pos + rdlength > len(data).
  Checks header/minimum record storage, then consumes question/sections in order. Allows padding. RDATA gets structural checking for layout types only.
- **encode** (line 299) — `(message: Message) → bytes`.
  Branches and boundaries: each message.questions, each (*message.answers, *message.authority, *message.additional).
  Header counts derive from lists actually written, RDATA lengths use actual bytes. Total message size is left to caller.
  Candidate 56.
- **encode.put_name** (line 313) — `(name: str) → None`.
  Branches and boundaries: each enumerate(labels), suffix in seen, len(out) < 16384.
  Dictionary uses only offsets below 16384, first matching suffix ends the name, root needs one byte. Case is folded in the key.
  Candidate 56.
- **_txt_rdata** (line 340) — `(rest: str) → bytes`.
  Branches and boundaries: not strings or any((len(s) > 255 for s in strings)).
  Nonempty sequence and per-string byte limits enforced; shell escapes and aggregate RDLENGTH require separate treatment.
  Candidate 33.
- **_soa_rdata** (line 347) — `(rest: str) → bytes`.
  Branches and boundaries: len(fields) != 7, any((not 0 <= number <= 4294967295 for number in numbers)).
  Exactly two names and five integers; 32-bit unsigned bounds inclusive and both names go through wire validation.
- **rr_from_text** (line 366) — `(line: str) → RR`.
  Branches and boundaries: len(parts) < 5, not ttl.isdigit() or int(ttl) > 4294967295, rclass.upper() != 'IN', rtype.upper() not in _TEXT_RDATA.
  Splits four fixed fields and preserves the remaining RDATA text, checks TTL, class, supported type and owner before constructing RR.

### pfb_dns_proxy.py

- **ensure_stderr_sink** (line 104) — `() → None`.
  Branches and boundaries: not os.access(LOG_DIR, os.W_OK).
  Tests directory writability, not the actual ability to initialize the file handler. Assumed normal pfSense log directory, existing handlers and permissions.
  Candidate 75.
- **boot** (line 114) — `(module_dir: str) → ModuleType`.
  Branches and boundaries: not module.init_standard(shim.MODULE_ID, shim.module_env()), except BaseException.
  Saves stderr, installs module and checks init result; rollback covers initialization after successful install only.
  Candidate 29.
- **shutdown** (line 130) — `(module: ModuleType) → None`.
  Finally restores globals and stderr even if deinit raises.
- **lookup_user** (line 142) — `(name: str) → pwd.struct_passwd`.
  Branches and boundaries: except KeyError.
  Native account lookup returns a record or converts missing user into a diagnostic. Generated script passes unbound.
- **drop_privileges** (line 149) — `(account: pwd.struct_passwd) → None`.
  Branches and boundaries: except OSError.
  Supplementary groups cleared before gid then uid. Any OS refusal stops initialization; rollback of credentials is not possible within this operation.
- **_unmapped** (line 163) — `(host: str) → ipaddress.IPv4Address \| ipaddress.IPv6Address`.
  Branches and boundaries: isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None.
  Drops scope, normalizes mapped addresses, leaves native IPv4/IPv6 unchanged.
- **proxy_endpoints** (line 170) — `(client: tuple[str, int], local: tuple[str, int]) → tuple[tuple[str, int], tuple[str, int]]`.
  Branches and boundaries: src.version != dst.version, src.version == 4.
  Compares normalized versions, chooses matching unspecified address on mismatch, copies both ports.
- **parse_hostport** (line 179) — `(value: str) → tuple[str, int]`.
  Branches and boundaries: not sep or not host or (not port.isdigit()) or (not 0 < int(port) < 65536).
  Validates numeric port 1..65535 after splitting at the last colon. Host bracket handling is independent of syntax validation.
  Candidate 26.
- **Listener.close** (line 194) — `(self) → None`.
  Branches and boundaries: each (self.tcp, self.udp), sock is not None.
  Closes TCP and optional UDP; normal socket.close is idempotent.
- **bind** (line 204) — `(host: str, port: int, *, udp: bool) → Listener`.
  Branches and boundaries: ':' in host, udp, except BaseException, each opened, isinstance(exc, OSError), exc.errno.
  Matching TCP/UDP port when zero requested; closes all opened sockets when binding fails. Only OSError is converted.
  Candidate 57, 67.
- **bind_all** (line 230) — `(listen: Sequence[str], port: int, *, udp: bool) → list[Listener]`.
  Branches and boundaries: each listen, except ListenError.
  Per-host failures logged while prior successes accumulate. Empty sequence returns empty list; serve decides if fatal.
- **_edns_for** (line 245) — `(query: dnswire.Message) → list[dnswire.RR]`.
  Branches and boundaries: opt is None.
  Takes first additional OPT, copies DO and creates fresh OPT; absence gives no additional record.
  Candidate 8.
- **_error** (line 250) — `(query: dnswire.Message, rcode: int) → bytes`.
  Echoes question, ID, RD and CD with QR/RA, takes low rcode from caller. No support for extended response semantics.
- **_answer** (line 256) — `(query: dnswire.Message, msg: shim.DnsMsg) → bytes`.
  Selects AA from module and RD/CD from client, preserves synthetic RR section order. Transport limits are applied nowhere.
  Candidate 9, 71.
- **_is_u16** (line 263) — `(value: object) → bool`.
  Exact boolean exclusion and inclusive range accept the endpoints and reject non-integers.
- **_upstream_report** (line 267) — `(data: bytes) → tuple[shim.module_qstate, shim.DnsMsg]`.
  Branches and boundaries: except (ValueError, TypeError, KeyError, RecursionError), not (isinstance(qname, str) and 0 < len(qname) <= MAX_REPORT_QNAME and _is_u16(qtype) and _is_u16(flags)), not (isinstance(client, str) and isinstance(opts, list) and (len(opts) <= MAX_REPORT_OPTIONS)), client, each opts, not (isinstance(opt, list) and len(opt) == 2 and _is_u16(opt[0])), not (isinstance(opt[1], str) and len(opt[1]) <= MAX_REPORT_OPTION_HEX).
  Verifies required keys, u16s, list pairs, IP syntax, caps and hex decoding; list append preserves order. Empty address maps to resolver fallback.
  Candidate 21, 66, 82.
- **Frontend.__init__** (line 298) — `(self, module: ModuleType \| None, upstream: tuple[str, int], timeout: float=5.0, max_udp_inflight: int=MAX_UDP_INFLIGHT, max_tcp_clients: int=MAX_TCP_CLIENTS) → None`.
  State is per frontend; containers and counters are allocated afresh. Zero caps close/drop every arrival.
- **Frontend._operate** (line 321) — `(self, qstate: shim.module_qstate, event: int) → int`.
  Resolve guards absent module, calls real operate before reading slot zero. Assumes operate sets the slot for every event; shipped implementation does so on its normal paths.
- **Frontend.resolve** (line 327) — `(self, wire: bytes, client_ip: str, forward: Forward) → bytes \| None`.
  Branches and boundaries: len(wire) < 12 or wire[2] & 128, flags >> 11 & 15, qdcount != 1 or ancount + nscount + arcount > MAX_QUERY_RRS, except dnswire.WireError, self.module is None, reply is None, state == shim.MODULE_WAIT_MODULE, upstream_reply is None, reply.rcode not in (shim.RCODE_NOERROR, shim.RCODE_NXDOMAIN), qstate.return_msg is unchanged and qstate.return_rcode == base_rcode, state == shim.MODULE_RESTART_NEXT, except Exception, state != shim.MODULE_FINISHED.
  Header, structural, module, relay, restart, and error branches traced to client output. Raw relay decision compares object identity and rcode only.
  Candidate 6, 7, 10, 11, 35, 55.
- **Frontend._chase_cname** (line 384) — `(self, query: dnswire.Message, qstate: shim.module_qstate, forward: Forward) → int`.
  Branches and boundaries: planted is None or len(planted.answer) != 1 or planted.answer[0].rtype != dnswire.TYPE_CNAME, wire is None.
  Verifies one planted CNAME, asks once, joins answer lists, then calls MODDONE once. Associated status, authority and client options do not all survive.
  Candidate 1, 4, 5.
- **Frontend._send** (line 406) — `(self, query: dnswire.Message, qstate: shim.module_qstate, relay: bytes \| None) → bytes`.
  Branches and boundaries: msg is None and rcode == shim.RCODE_NOERROR, rcode == RCODE_SERVFAIL, relay is not None, rcode != shim.RCODE_NOERROR or msg is None.
  Callback chosen by rcode before relay/error/synthetic selection; empty NOERROR becomes SERVFAIL and literal upstream bytes otherwise win if relay was set.
- **Frontend.relay_upstream_response** (line 420) — `(self, data: bytes) → None`.
  Branches and boundaries: except ValueError, not self._malformed_reported.
  Value errors warn once; valid later messages still invoke callback independently.
- **Frontend.serve_observer** (line 433) — `(self, path: str) → None`.
  Branches and boundaries: except FileNotFoundError, not stat.S_ISSOCK(mode), except BaseException.
  Tests file type, unlinks a socket, binds, chmods, creates endpoint and records path; active/stale identity is not checked.
  Candidate 19, 20.
- **Frontend.spawn** (line 460) — `(self, coro: Coroutine[Any, Any, None]) → None`.
  Tasks have strong references until completion and install done callback.
- **Frontend._task_done** (line 465) — `(self, task: asyncio.Task[None]) → None`.
  Branches and boundaries: not task.cancelled() and task.exception() is not None.
  Discard is idempotent; short-circuit avoids exception() on cancelled tasks, consumes/logs other failures.
- **Frontend.serve_listeners** (line 470) — `(self, listeners: Sequence[Listener], context: ssl.SSLContext \| None=None) → list[tuple[str, int]]`.
  Branches and boundaries: context is None, each listeners, listener.udp is not None.
  Records each successful transport, uses one handler for plain and a context-bound handler for TLS. Failure mid-sequence needs cleanup of still-untransferred sockets.
  Candidate 59, 79.
- **Frontend.stop** (line 487) — `(self) → None`.
  Branches and boundaries: each self._servers, each list(self._clients), each self._udp, self._observer is not None, each tasks.
  Closes listeners and writers, removes observer path and gathers explicitly spawned tasks; TCP handlers have different ownership.
  Candidate 17, 58.
- **Frontend._turn_away** (line 505) — `(self, writer: asyncio.StreamWriter) → None`.
  Branches and boundaries: not self.tcp_overloaded.
  Sets burst marker on first refusal and closes writer on every refusal.
- **Frontend._tcp_client** (line 515) — `(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter, context: ssl.SSLContext \| None=None) → None`.
  Branches and boundaries: len(self._clients) >= self.max_tcp_clients, peer is None or local is None, context is not None, True, except (asyncio.IncompleteReadError, TimeoutError, OSError), reply is not None, except OSError, not self._clients.
  Admission precedes TLS handshake, framed reads have independent deadlines, reuse upstream per client, finally releases slot and writers.
  Candidate 3, 16.
- **_UdpServer.__init__** (line 558) — `(self, frontend: Frontend) → None`.
  Stores frontend and initializes absent transport before event-loop attachment.
- **_UdpServer.connection_made** (line 562) — `(self, transport: asyncio.BaseTransport) → None`.
  Assigns the supplied datagram transport before normal receipt.
- **_UdpServer.datagram_received** (line 565) — `(self, data: bytes, addr: Any) → None`.
  Branches and boundaries: frontend.udp_inflight >= frontend.max_udp_inflight, not frontend.udp_overloaded.
  Cap comparison occurs before increment/spawn, excessive datagrams never enter resolver; cancellation after scheduling differs from ordinary completion.
  Candidate 18.
- **_UdpServer._handle** (line 575) — `(self, data: bytes, addr: Any) → None`.
  Branches and boundaries: reply is not None, self.frontend.udp_inflight == 0.
  Computes endpoints, awaits one reply, conditionally sends and decrements in finally.
  Candidate 2, 15.
- **_ObserverServer.__init__** (line 592) — `(self, frontend: Frontend) → None`.
  Stores owning frontend, no conditional state.
- **_ObserverServer.datagram_received** (line 595) — `(self, data: bytes, addr: Any) → None`.
  Forwards each payload once; sender address is unused by protocol.
- **_ReplyCatcher.__init__** (line 600) — `(self, query_id: bytes, result: asyncio.Future[bytes]) → None`.
  Ties expected ID and future to one connected endpoint.
- **_ReplyCatcher.datagram_received** (line 604) — `(self, data: bytes, addr: Any) → None`.
  Branches and boundaries: data[:2] == self.query_id and (not self.result.done()).
  Checks first two bytes and completion, settles at most once. Assumes replies from the configured connected resolver obey the rest of the transaction contract.
- **_ReplyCatcher.error_received** (line 608) — `(self, exc: Exception) → None`.
  Branches and boundaries: not self.result.done().
  First error settles the future; a later error cannot replace a result.
- **_forward_udp** (line 613) — `(upstream: tuple[str, int], header: bytes, timeout: float, wire: bytes) → bytes \| None`.
  Branches and boundaries: except OSError, except (TimeoutError, OSError).
  Creates a connected datagram endpoint per query, sends header before wire, converts socket/read timeout errors to silence, closes transport after send attempt.
  Candidate 52.
- **_TcpUpstream.__init__** (line 635) — `(self, upstream: tuple[str, int], header: bytes, timeout: float) → None`.
  Initializes reader and writer together as absent, saves immutable address/header/timeout.
- **_TcpUpstream.__call__** (line 642) — `(self, wire: bytes) → bytes \| None`.
  Branches and boundaries: each range(2), self._reader is None or self._writer is None, except (OSError, asyncio.IncompleteReadError, TimeoutError), not reused.
  Establishes a fresh pair or reuses one, writes header only on connect, reads exactly one framed reply. Retry budget is two attempts only when first reused.
  Candidate 12, 13, 14.
- **_TcpUpstream.close** (line 661) — `(self) → None`.
  Branches and boundaries: self._writer is not None.
  Closes writer if present and drops both references, subsequent calls are harmless.
- **parse_args** (line 670) — `(argv: Sequence[str] \| None=None) → argparse.Namespace`.
  Branches and boundaries: except ValueError.
  Argparse supplies modes/defaults then checks upstream address. Other numeric inputs pass straight through.
  Candidate 25.
- **_dot_setup** (line 696) — `(config_path: str) → tuple[pfsense_dot.DotSettings \| None, ssl.SSLContext \| None]`.
  Branches and boundaries: except pfsense_dot.DotConfigError.
  Handles DotConfigError and returns a pair of Nones, while unconverted config/temp errors propagate.
- **serve** (line 707) — `(args: argparse.Namespace, *, stop: asyncio.Event \| None=None, on_ready: Callable[[list[tuple[str, int]]], object] \| None=None) → None`.
  Branches and boundaries: args.user is not None, args.dot, not listeners, dot is not None, account is not None, args.no_module, except BaseException, each (*listeners, *dot_listeners), module is not None, except OSError, on_ready is not None, stop is None, each (signal.SIGINT, signal.SIGTERM).
  Captures account and TLS material, binds, drops privilege, boots, starts listeners, waits for stop and deinitializes. Normal paths preserve bound order for on_ready.
- **main** (line 765) — `(argv: Sequence[str] \| None=None) → int`.
  Branches and boundaries: except (DropError, ListenError).
  Translates DropError and ListenError to status 1; success returns zero; other exception types escape.

### pfb_upstream_observer.py

- **init_standard** (line 47) — `(id, env) → dynamic`.
  Branches and boundaries: except OSError, not register_inplace_cb_query_response(relay_upstream_response, env, id).
  Creates a nonblocking datagram socket; registration failure logs and still allows resolution. Assumes pythonmod invokes init once per module lifecycle.
- **deinit** (line 60) — `(id) → dynamic`.
  Branches and boundaries: _sock is not None.
  Closes socket when present and returns success; reference is retained until next init.
  Candidate 74.
- **inform_super** (line 66) — `(id, qstate, superqstate, qdata) → dynamic`.
  No data flows back into parent state; constant success is the pass-through contract.
- **operate** (line 70) — `(id, event, qstate, qdata) → dynamic`.
  Branches and boundaries: event == MODULE_EVENT_NEW or event == MODULE_EVENT_PASS, event == MODULE_EVENT_MODDONE.
  NEW/PASS wait, MODDONE finishes, any other event errors; only caller-selected slot is changed.
- **relay_upstream_response** (line 80) — `(qstate, response, **kwargs) → dynamic`.
  Branches and boundaries: reply_list is not None, _sock is not None, except OSError, except Exception, not _warned.
  Snapshots first mesh client, flags, name/type and every option; catches send errors so resolution continues. Reports can be discarded as a unit at either end.

### pfsense_dot.py

- **_text** (line 35) — `(element: ET.Element, child: str) → str`.
  First matching element text, stripped, missing/empty both become empty string.
- **_decode** (line 39) — `(entry: ET.Element, kind: str, field: str, where: str) → bytes`.
  Branches and boundaries: not text, except binascii.Error.
  Normalizes surrounding/interior whitespace, rejects empty material and invalid ASCII base64; Unicode raises a different exception.
  Candidate 22.
- **_ca_chain** (line 50) — `(root: ET.Element, cert: ET.Element, where: str) → list[bytes]`.
  Branches and boundaries: caref and caref not in seen and (caref in authorities).
  Walks nearest-first and stops at missing/repeated reference. Dictionary takes last duplicate CA refid while certificate lookup takes first; assumes refids unique.
  Candidate 73.
- **read_settings** (line 62) — `(path: str \| os.PathLike[str]) → DotSettings`.
  Branches and boundaries: except OSError, except ET.ParseError, unbound is None, not refid, cert is None, port.isdecimal() and 0 < int(port) < 65536.
  Parses file and selects matching cert/refid, appends CA chain, decodes key, checks decimal port with default fallback.
  Candidate 24.
- **_refuse_passphrase** (line 90) — `() → NoReturn`.
  Always raises config error to avoid interactive passphrase prompt.
- **server_context** (line 97) — `(settings: DotSettings) → ssl.SSLContext`.
  Branches and boundaries: each (('chain.pem', settings.chain_pem), ('key.pem', settings.key_pem)), except OSError.
  Creates server TLS context, limits minimum version, stages files privately, joins paths in cert/key order and translates certificate load failures only.
  Candidate 23.

### proxyv2.py

- **header** (line 12) — `(src: tuple[str, int], dst: tuple[str, int], *, tcp: bool) → bytes`.
  Branches and boundaries: src_ip.version != dst_ip.version, src_ip.version == 4, tcp.
  Rejects mixed address families, packs network-order source then destination ports, uses 12/36-byte address lengths and protocol/family nibble. Socket callers provide u16 ports.

### unbound_shim.py

- **_log** (line 78) — `(level: str, msg: object) → None`.
  Writes to original stderr with flush, independent of module stderr redirection. Assumes process has a usable original stream.
- **log_info** (line 83) — `(msg: object) → None`.
  Passes level and message to _log once.
- **log_warn** (line 87) — `(msg: object) → None`.
  Passes warning level and message once.
- **log_err** (line 91) — `(msg: object) → None`.
  Passes error level and message once.
- **_registrar** (line 95) — `(kind: str) → Callable[[Callable[..., Any], Any, int], bool]`.
  Captures the kind independently for each registered wrapper.
- **_registrar.register** (line 96) — `(callback: Callable[..., Any], env: Any, id: int) → bool`.
  Registration replaces the slot for its kind and returns success. Shipped init registers each kind once.
- **storeQueryInCache** (line 110) — `(qstate: Any, qinfo: Any, msgrep: Any, is_referral: int) → bool`.
  Constant true, retains no data. Proxy implements a planted referral chase explicitly.
- **invalidateQueryInCache** (line 114) — `(qstate: Any, qinfo: Any) → None`.
  No retained cache or state to invalidate.
- **RRSets.__getitem__** (line 148) — `(self, index: Any) → Any`.
  Branches and boundaries: isinstance(index, int), 0 <= index < len(self).
  Integer bounds explicitly return None for negative and beyond-end access; slices delegate to list.
- **reply_info.__init__** (line 155) — `(self, flags: int, rrsets: RRSets, counts: tuple[int, int, int], ttl: int) → None`.
  Keeps flags, TTL, three section counts and ordered sets; security initialized independently.
- **reply_info.rrset_count** (line 164) — `(self) → int`.
  Returns current list length including zero.
- **query_info.__init__** (line 169) — `(self, qname_str: str, qtype: int, qclass: int=RR_CLASS_IN) → None`.
  Stores caller fields without normalization; usual caller is a decoded wire question.
- **query_info.qname** (line 175) — `(self) → bytes`.
  Validated name encoder handles root and maximum size; observer names are only length-checked.
- **query_info.qname_list** (line 179) — `(self) → list[str]`.
  Decodes each component separately and appends root; invalid UTF-8 raises as expected by get_tld.
- **query_info.qtype_str** (line 184) — `(self) → str`.
  Numeric type maps to codec table; native mnemonic coverage is incomplete.
- **query_info.qclass_str** (line 188) — `(self) → str`.
  Branches and boundaries: self.qclass == RR_CLASS_IN.
  Maps IN to name, others to numeric spelling; equivalent names for other known classes unverified.
  Candidate 70.
- **_rr_data** (line 192) — `(rdata: bytes) → bytes`.
  Length-prefixes actual bytes; maximum u16 bound required.
- **_build_rrsets** (line 196) — `(sections: Sequence[Sequence[dnswire.RR]]) → tuple[RRSets, tuple[int, int, int], int]`.
  Branches and boundaries: each sections, each section, rr.rtype == dnswire.TYPE_OPT, rr.rtype == dnswire.TYPE_RRSIG and len(rr.rdata) >= 2, covered is not None, rrset is None.
  Creates one grouping map per section, skips OPT, records minimum TTL, inserts ordinary data before already-attached signatures. Signature-before-data remains separate.
  Candidate 30.
- **DnsMsg.__init__** (line 233) — `(self, qinfo: query_info, flags: int, answer: list[dnswire.RR], authority: list[dnswire.RR], additional: list[dnswire.RR]) → None`.
  Branches and boundaries: flags & dnswire.AA.
  Stores received sections in order and builds separate RRset representation; later edits to one representation are not automatically reflected in the other.
  Candidate 72.
- **DnsMsg.from_message** (line 248) — `(cls, message: dnswire.Message, fallback: dnswire.Question \| None=None) → DnsMsg`.
  Branches and boundaries: message.questions, question is None.
  First question wins; fallback only when missing, error if neither present. Removes additional OPTs, clears CD before handing flags to module.
- **DNSMessage.__init__** (line 260) — `(self, rr_name: str, rr_type: int, rr_class: int=RR_CLASS_IN, query_flags: int=0, default_ttl: int=0) → None`.
  Creates independent lists for every DNSMessage, stores metadata; only some fields consumed later.
- **DNSMessage.set_return_msg** (line 273) — `(self, qstate: Any) → bool`.
  Branches and boundaries: except ValueError.
  Validates and builds text sections before replacing qstate.return_msg, maps packet flags, leaves previous output on caught syntax errors. Aggregate size can fail later.
  Candidate 34, 65.
- **ExtState.__init__** (line 309) — `(self) → None`.
  Allocates separate 16-slot state list for each query.
- **ExtState.__getitem__** (line 312) — `(self, module_id: int) → int`.
  Standard list indexing includes valid positive range and aliases negative indices.
  Candidate 62.
- **ExtState.__setitem__** (line 315) — `(self, module_id: int, state: int) → None`.
  Same index semantics on write; independent slots for normal module IDs.
- **module_qstate.__init__** (line 327) — `(self, qinfo: query_info, client_ip: str, client_port: int=0, query_flags: int=0) → None`.
  New qstate has one mesh reply carrying caller address and port, fresh ext state, no result and empty options.
- **fire_reply_callback** (line 346) — `(kind: str, qstate: module_qstate, rep: reply_info \| None, rcode: int) → None`.
  Branches and boundaries: callback is None, except Exception.
  Missing callback returns immediately; supplied callback receives address object, failures are logged. Assumes nonempty mesh list, established by constructor.
- **fire_query_response** (line 358) — `(qstate: module_qstate, response: Any) → None`.
  Branches and boundaries: callback is None, except Exception.
  No-op if unregistered; otherwise calls callback with both objects, logs exceptions.
- **install** (line 437) — `(module_dir: str) → ModuleType`.
  Branches and boundaries: _saved is not None, each __all__, spec is None or spec.loader is None, except BaseException.
  Snapshots builtins, inserts path, changes cwd, imports new main module; mutation precedes protected import.
  Candidate 27, 53.
- **uninstall** (line 463) — `() → None`.
  Branches and boundaries: saved is None, each saved.builtins.items(), value is _MISSING, hasattr(builtins, name), saved.module is None, saved.module_dir in sys.path.
  Restores previous builtins and main module, removes first path match and clears callbacks; cwd intentionally retained. Dependencies are not restored.
  Candidate 28.

### conftest.py

- **module_dir** (line 21) — `(tmp_path: Path) → Path`.
  Branches and boundaries: each ('pfb_unbound.py', 'pfb_dnsbl_regex_rules.py').
  Returns/yields: tmp_path.
- **booted** (line 38) — `(module_dir: Path, monkeypatch: pytest.MonkeyPatch) → Iterator[Booted]`.
  Returns/yields: Booted(module, log).
  State and cleanup: monkeypatch.setattr.
- **safesearch_csv** (line 54) — `(module_dir: Path) → None`.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **ss_booted** (line 60) — `(safesearch_csv: None, booted: Booted) → Booted`.
  Returns/yields: booted.
  Candidate 41.
- **bypass_list** (line 66) — `(module_dir: Path) → None`.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **gp_booted** (line 73) — `(bypass_list: None, booted: Booted) → Booted`.
  Returns/yields: booted.
- **forwarding_ini** (line 79) — `(module_dir: Path) → None`.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **fwd_booted** (line 86) — `(forwarding_ini: None, booted: Booted) → Booted`.
  Returns/yields: booted.
- **certificate** (line 92) — `(tmp_path_factory: pytest.TempPathFactory) → tuple[bytes, bytes]`.
  Returns/yields: make_certificate(tmp_path_factory.mktemp('dot-cert')).

### dot_helpers.py

- **free_port** (line 23) — `() → int`.
  Returns/yields: probe.getsockname()[1].
  Candidate 42.
- **make_certificate** (line 29) — `(directory: Path, name: str='server', *, passphrase: str \| None=None) → tuple[bytes, bytes]`.
  Branches and boundaries: shutil.which('openssl') is None, passphrase.
  Returns/yields: (cert.read_bytes(), key.read_bytes()).
- **b64** (line 49) — `(data: bytes) → str`.
  Returns/yields: base64.b64encode(data).decode().
- **cert_element** (line 53) — `(refid: str, crt: str \| None, prv: str \| None, caref: str \| None=None) → str`.
  Branches and boundaries: caref, crt is not None, prv is not None.
  Returns/yields: '<cert>' + ''.join(parts) + '</cert>'.
  State and cleanup: ''.join.
- **ca_element** (line 62) — `(refid: str, crt: str, caref: str \| None=None) → str`.
  Branches and boundaries: caref.
  Returns/yields: f'<ca><refid>{refid}</refid><descr>CA {refid}</descr>' + (f'<caref>{caref}</caref>' if caref else '') + f'<crt>{crt}</c….
- **config_xml** (line 70) — `(*, enablessl: bool=True, certref: str \| None=REFID, tlsport: object \| None=853, entries: str='', unbound: bool=True) → str`.
  Branches and boundaries: enablessl, certref is not None, tlsport is not None, unbound.
  Returns/yields: f'<?xml version="1.0"?>\n<pfsense><version>23.3</version>{section}{entries}</pfsense>\n'.
  State and cleanup: ''.join.
- **dot_exchange** (line 87) — `(server: tuple[str, int], wire: bytes, trust: Path, *, source: str='127.0.0.1', max_version: ssl.TLSVersion \| None=None) → tuple[bytes, tuple[str, int], str]`.
  Branches and boundaries: max_version is not None.
  Returns/yields: (reply, writer.get_extra_info('sockname')[:2], writer.get_extra_info('ssl_object').version()).
  State and cleanup: context.maximum_version, writer.write, writer.close.
- **open_dot** (line 115) — `(server: tuple[str, int], trust: Path, *, source: str='127.0.0.1') → tuple[asyncio.StreamReader, asyncio.StreamWriter]`.
  Returns/yields: await asyncio.wait_for(asyncio.open_connection(*server, ssl=context, server_hostname='localhost', local_addr=(source, 0….

### frontend_constants.py

- **LogFeed.__init__** (line 60) — `(self) → None`.
  State and cleanup: self._cond.
- **LogFeed.append** (line 64) — `(self, item: tuple[str, str]) → None`.
  State and cleanup: super().append, self._cond.notify_all.
- **LogFeed.wait_for** (line 69) — `(self, done: Callable[[list[tuple[str, str]]], bool], timeout: float=10.0) → list[tuple[str, str]]`.
  Branches and boundaries: not self._cond.wait_for(lambda: done(self), timeout).
  Returns/yields: list(self).

### frontend_helpers.py

- **build_query** (line 30) — `(name: str, qtype: int=dnswire.TYPE_A, *, qid: int=4660, rd: bool=True, edns: bool=False, do: bool=False) → bytes`.
  Branches and boundaries: edns or do, rd.
  Returns/yields: dnswire.encode(message).
- **_bind_strict** (line 45) — `(listen: Sequence[str], port: int, *, udp: bool) → list[pfb_dns_proxy.Listener]`.
  Branches and boundaries: each listen, except BaseException, each bound.
  Returns/yields: bound.
  State and cleanup: bound.append, listener.close.
- **serve_plain** (line 58) — `(frontend: pfb_dns_proxy.Frontend, listen: Sequence[str], port: int) → list[tuple[str, int]]`.
  Returns/yields: await frontend.serve_listeners(_bind_strict(listen, port, udp=True)).
- **serve_dot** (line 63) — `(frontend: pfb_dns_proxy.Frontend, listen: Sequence[str], port: int, context: ssl.SSLContext) → list[tuple[str, int]]`.
  Returns/yields: await frontend.serve_listeners(_bind_strict(listen, port, udp=False), context).
- **_upstream_reply** (line 87) — `(query: dnswire.Message, verdict: UpstreamVerdict) → bytes`.
  Branches and boundaries: verdict.ra, verdict.aa, options or has_opt, verdict.answers.
  Returns/yields: dnswire.encode(dnswire.Message(query.id, flags, query.questions, answers, authority, additional)).
  State and cleanup: b''.join.
- **FakeUnbound.__init__** (line 107) — `(self, zone: dict[tuple[str, int], list[str]]) → None`.
  State and cleanup: self.zone, self.verdicts, self.queries.
- **FakeUnbound.answer** (line 112) — `(self, wire: bytes) → bytes`.
  Branches and boundaries: verdict is not None, rrs is not None.
  Returns/yields: _upstream_reply(query, verdict), dnswire.encode(reply).
  State and cleanup: self.queries.append.
  Candidate 68.
- **FakeUnbound.__call__** (line 124) — `(self, wire: bytes) → bytes \| None`.
  Returns/yields: self.answer(wire).
- **FakeAuthoritative.__init__** (line 135) — `(self, unbound: FakeUnbound, *, delay: float=0.0) → None`.
  State and cleanup: self.unbound, self.delay, self.sock, self.port, self._timers, self._thread.
- **FakeAuthoritative._serve** (line 146) — `(self) → None`.
  Branches and boundaries: True, each selector.select(), key.fileobj is self._wake_read, self.delay.
  State and cleanup: self._timers.append, self.sock.sendto.
  Candidate 48.
- **FakeAuthoritative.close** (line 163) — `(self) → None`.
  Branches and boundaries: each self._timers, each (self.sock, self._wake_read, self._wake_write).
  State and cleanup: self._thread.join, timer.cancel, timer.join, resource.close.
- **split_proxy_header** (line 173) — `(data: bytes) → tuple[bytes, bytes]`.
  Returns/yields: (data[:PROXY_FIXED + length], data[PROXY_FIXED + length:]).
- **FakeProxyUpstream.__init__** (line 182) — `(self, unbound: FakeUnbound, *, silent: bool=False) → None`.
  State and cleanup: self.unbound, self.silent, self.headers, self.port, self._tcp, self._udp.
- **FakeProxyUpstream.__aenter__** (line 190) — `(self) → Self`.
  Returns/yields: self.
  State and cleanup: self._tcp, self.port, self._udp.
  Candidate 40.
- **FakeProxyUpstream.__aexit__** (line 198) — `(self, *_exc: object) → None`.
  Checks: self._tcp is not None and self._udp is not None.
  State and cleanup: self._udp.close, self._tcp.close.
- **FakeProxyUpstream._tcp_client** (line 204) — `(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) → None`.
  Branches and boundaries: True, except asyncio.IncompleteReadError.
  State and cleanup: self.headers.append, writer.write, writer.close.
- **_UdpUpstream.__init__** (line 221) — `(self, owner: FakeProxyUpstream) → None`.
  State and cleanup: self.owner, self.transport.
- **_UdpUpstream.connection_made** (line 225) — `(self, transport: asyncio.BaseTransport) → None`.
  State and cleanup: self.transport.
- **_UdpUpstream.datagram_received** (line 228) — `(self, data: bytes, addr: tuple[str, int]) → None`.
  Branches and boundaries: not self.owner.silent and self.transport is not None.
  State and cleanup: self.owner.headers.append, self.transport.sendto.
- **_OneReply.__init__** (line 236) — `(self, result: asyncio.Future[bytes]) → None`.
  State and cleanup: self.result.
- **_OneReply.datagram_received** (line 239) — `(self, data: bytes, addr: tuple[str, int]) → None`.
  Branches and boundaries: not self.result.done().
  State and cleanup: self.result.set_result.
- **udp_exchange** (line 244) — `(server: tuple[str, int], wire: bytes, *, source: str='127.0.0.1') → tuple[bytes, tuple[str, int]]`.
  Returns/yields: (await asyncio.wait_for(result, WATCHDOG), transport.get_extra_info('sockname')[:2]).
  State and cleanup: transport.sendto, transport.close.
- **tcp_exchange** (line 260) — `(server: tuple[str, int], wire: bytes, *, source: str='127.0.0.1') → tuple[bytes, tuple[str, int]]`.
  Returns/yields: (reply, writer.get_extra_info('sockname')[:2]).
  State and cleanup: writer.write, writer.close.
- **udp_concurrent** (line 275) — `(server: tuple[str, int], queries: list[tuple[str, bytes]]) → list[bytes]`.
  Branches and boundaries: each zip(transports, queries, strict=True), each transports.
  Returns/yields: list(await asyncio.wait_for(asyncio.gather(*results), WATCHDOG)).
  State and cleanup: transport.sendto, transport.close.
  Candidate 39.
- **tcp_concurrent** (line 295) — `(server: tuple[str, int], queries: list[tuple[str, bytes]]) → list[bytes]`.
  Branches and boundaries: each zip(connections, queries, strict=True), each connections.
  Returns/yields: list(await asyncio.wait_for(asyncio.gather(*(read_reply(reader) for reader, _ in connections)), WATCHDOG)).
  State and cleanup: writer.write, writer.close.
- **tcp_concurrent.read_reply** (line 305) — `(reader: asyncio.StreamReader) → bytes`.
  Returns/yields: await reader.readexactly(size).
- **running_proxy** (line 321) — `(argv: Sequence[str], *, interpreter: str=sys.executable, cwd: Path \| None=None) → Iterator[tuple[subprocess.Popen[str], int]]`.
  Branches and boundaries: each child.stderr, (match := re.search('listening on 127\\.0\\.0\\.1:(\\d+)', line)), child.poll() is None, child.stderr is not None.
  Checks: child.stderr is not None, port is not None, child.wait(timeout=WATCHDOG) == 0.
  Returns/yields: (child, port).
  State and cleanup: seen.append, ''.join, watchdog.cancel, child.stderr.close.
  Candidate 77.

### hang_guard.py

- **hang_guard** (line 19) — `() → Iterator[None]`.
  Delegates execution or failure to its callees; no independent return-value assertion.
  Candidate 43, 44.
- **hang_guard.on_alarm** (line 22) — `(_signum: int, _frame: FrameType \| None) → None`.
  Delegates execution or failure to its callees; no independent return-value assertion.
  Candidate 44.

### test_connection_limits.py

- **WatchedFrontend.__init__** (line 36) — `(self, *args: Any, **kwargs: Any) → None`.
  State and cleanup: self.finished.
- **WatchedFrontend._tcp_client** (line 40) — `(self, *args: Any, **kwargs: Any) → None`.
  State and cleanup: self.finished.put_nowait.
- **Listener.start** (line 53) — `(self, frontend: pfb_dns_proxy.Frontend) → tuple[str, int]`.
  Branches and boundaries: self.tls.
  Returns/yields: server.
- **Listener.connect** (line 60) — `(self, server: tuple[str, int]) → Connection`.
  Branches and boundaries: self.tls.
  Returns/yields: await open_dot(server, self.trust), await asyncio.wait_for(asyncio.open_connection(*server), WATCHDOG).
- **_listener** (line 66) — `(tls: bool, directory: Path, certificate: tuple[bytes, bytes]) → Listener`.
  Returns/yields: Listener(tls, trust, pfsense_dot.server_context(pfsense_dot.DotSettings(853, crt, key))).
- **listener** (line 74) — `(request: pytest.FixtureRequest, tmp_path: Path, certificate: tuple[bytes, bytes]) → Listener`.
  Fixture cases: pytest.fixture(params=[False, True], ids=['tcp', 'dot']).
  Returns/yields: _listener(request.param, tmp_path, certificate).
- **dot_listener** (line 79) — `(tmp_path: Path, certificate: tuple[bytes, bytes]) → Listener`.
  Returns/yields: _listener(True, tmp_path, certificate).
- **_framed** (line 83) — `(wire: bytes) → bytes`.
  Returns/yields: struct.pack('!H', len(wire)) + wire.
- **_ask** (line 87) — `(connection: Connection, qid: int, name: str=ALLOWED) → dnswire.Message`.
  Returns/yields: dnswire.parse(await asyncio.wait_for(reader.readexactly(size), WATCHDOG)).
  State and cleanup: writer.write.
- **_until_closed** (line 95) — `(reader: asyncio.StreamReader) → bytes`.
  Branches and boundaries: (chunk := (await asyncio.wait_for(reader.read(65536), WATCHDOG))), except TimeoutError, except (ConnectionError, ssl.SSLError).
  Returns/yields: sent.
- **_served** (line 108) — `(listener: Listener, server: tuple[str, int], qid: int) → Connection`.
  Checks: (reply.id, reply.rcode) == (qid, 0).
  Returns/yields: connection.
- **_slot_freed** (line 116) — `(frontend: WatchedFrontend) → None`.
  Branches and boundaries: except TimeoutError.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **_handshake_outcome** (line 124) — `(listener: Listener, server: tuple[str, int]) → str`.
  Branches and boundaries: except (ConnectionError, ssl.SSLError).
  Returns/yields: 'refused during the handshake', 'completed a TLS session'.
  State and cleanup: writer.close.
- **_hello_answer** (line 134) — `(server: tuple[str, int]) → bytes`.
  Branches and boundaries: except ssl.SSLWantReadError.
  Returns/yields: await _until_closed(reader).
  State and cleanup: writer.write, writer.close.
- **_turned_away** (line 150) — `(listener: Listener, server: tuple[str, int], frontend: WatchedFrontend) → bytes`.
  Branches and boundaries: except (ConnectionError, ssl.SSLError).
  Checks: listener.tls, not listener.tls.
  Returns/yields: sent.
  State and cleanup: writer.write, writer.close.
- **_tracebacks_logged** (line 175) — `(caplog: pytest.LogCaptureFixture, stderr: str) → list[str]`.
  Returns/yields: records + [line for line in stderr.splitlines() if TRACEBACK_HEADER in line].
- **_overload_lines** (line 181) — `(warnings: list[object]) → list[str]`.
  Returns/yields: [str(line) for line in warnings if 'TCP client limit' in str(line)].
- **test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working** (line 188) — `(booted: Booted, listener: Listener, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: turned_away == [b'', b''], upstream_connections == 2, kept == (3, 0), len(_overload_lines(warnings)) == 1, 'TCP client limit of 2' in _overload_lines(warnings)[0].
  State and cleanup: monkeypatch.setattr.
- **test_connections_beyond_the_cap_are_closed_unread_and_the_others_keep_working.scenario** (line 194) — `() → tuple[list[bytes], int, tuple[int, int]]`.
  Branches and boundaries: each held.
  Returns/yields: (turned_away, upstream_connections, (kept.id, kept.rcode)).
  State and cleanup: held[0][1].close, reused[1].close, writer.close.
- **test_a_new_overload_after_the_clients_drained_is_logged_again** (line 221) — `(booted: Booted, listener: Listener, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: asyncio.run(scenario()) == [1, 2].
  State and cleanup: monkeypatch.setattr.
  Candidate 61.
- **test_a_new_overload_after_the_clients_drained_is_logged_again.scenario** (line 227) — `() → list[int]`.
  Branches and boundaries: each (1, 2).
  Returns/yields: lines_after_burst.
  State and cleanup: lines_after_burst.append, held[1].close.
- **test_the_default_idle_timeout_is_30_seconds** (line 245) — `() → None`.
  Checks: pfb_dns_proxy.TCP_IDLE_TIMEOUT == 30.0.
- **test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout** (line 250) — `(booted: Booted, listener: Listener, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: (over_cap, silent_sent) == (b'', b''), reply == (5, 0).
  State and cleanup: monkeypatch.setattr.
- **test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout.scenario** (line 255) — `() → tuple[bytes, bytes, tuple[int, int]]`.
  Returns/yields: (over_cap, silent_sent, (reply.id, reply.rcode)).
  State and cleanup: silent_writer.close.
- **test_the_tcp_cap_does_not_limit_udp** (line 274) — `(booted: Booted) → None`.
  Checks: (reply.id, reply.rcode, len(reply.answers)) == (6, 0, 1).
- **test_the_tcp_cap_does_not_limit_udp.scenario** (line 275) — `() → bytes`.
  Returns/yields: (await udp_exchange(server, build_query(BLOCKED, qid=6)))[0].
- **_ResetBeforeTheHandlerRan.__init__** (line 290) — `(self) → None`.
  State and cleanup: self.closed.
- **_ResetBeforeTheHandlerRan.get_extra_info** (line 293) — `(self, name: str, default: object=None) → object`.
  Returns/yields: default.
- **_ResetBeforeTheHandlerRan.close** (line 296) — `(self) → None`.
  State and cleanup: self.closed.
- **test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot** (line 300) — `(booted: Booted) → None`.
  Checks: [writer.closed for writer in writers] == [True, True, True], frontend._clients == set().
  State and cleanup: set.
- **test_a_connection_that_is_gone_before_its_handler_runs_does_not_keep_a_slot.scenario** (line 304) — `() → None`.
  Branches and boundaries: each writers.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes** (line 316) — `(booted: Booted, dot_listener: Listener, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: asyncio.run(scenario()) == ('refused during the handshake', b'', 2).
  State and cleanup: monkeypatch.setattr.
- **test_a_dot_client_over_the_cap_is_refused_during_its_handshake_and_sent_no_handshake_bytes.scenario** (line 321) — `() → tuple[str, bytes, int]`.
  Branches and boundaries: each held.
  Returns/yields: (outcome, answer, len(upstream.headers)).
  State and cleanup: writer.close.
- **test_a_dot_client_still_in_its_handshake_holds_a_slot** (line 338) — `(booted: Booted, dot_listener: Listener) → None`.
  Checks: asyncio.run(scenario()) == 'refused during the handshake'.
- **test_a_dot_client_still_in_its_handshake_holds_a_slot.scenario** (line 339) — `() → str`.
  Returns/yields: await _handshake_outcome(dot_listener, server).
  State and cleanup: stalled.close.
- **test_the_default_handshake_deadline_is_10_seconds** (line 356) — `() → None`.
  Checks: pfb_dns_proxy.TLS_HANDSHAKE_TIMEOUT == 10.0.
- **test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed** (line 360) — `(booted: Booted, dot_listener: Listener, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: asyncio.run(scenario()) == (b'', (5, 0)).
  State and cleanup: monkeypatch.setattr.
- **test_a_dot_client_that_never_sends_a_hello_is_disconnected_at_the_handshake_timeout_and_its_slot_is_freed.scenario** (line 365) — `() → tuple[bytes, tuple[int, int]]`.
  Returns/yields: (sent, (reply.id, reply.rcode)).
  State and cleanup: writer.close.
- **test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served** (line 381) — `(booted: Booted, certificate: tuple[bytes, bytes], tmp_path: Path, caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str]) → None`.
  Checks: sent == b'' or sent[0] == 21, dnswire.parse(reply).id == 8, _tracebacks_logged(caplog, capfd.readouterr().err) == [].
- **test_a_non_tls_client_is_dropped_without_a_traceback_and_the_next_client_is_served.scenario** (line 392) — `() → tuple[bytes, bytes]`.
  Returns/yields: (sent, reply).
  State and cleanup: writer.write, writer.close.
- **_a_real_traceback** (line 415) — `() → str`.
  Branches and boundaries: except RuntimeError.
  Returns/yields: traceback.format_exc().
- **test_the_traceback_predicate_flags_a_log_that_has_one** (line 423) — `(channel: str, caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str]) → None`.
  Branches and boundaries: channel == 'log-text', channel == 'log-exc-info', except RuntimeError.
  Fixture cases: pytest.mark.parametrize('channel', ['log-text', 'log-exc-info', 'stderr-via-shim']).
  Checks: TRACEBACK_HEADER in text, _tracebacks_logged(caplog, capfd.readouterr().err) != [].
- **test_the_traceback_predicate_passes_a_log_without_one** (line 441) — `(caplog: pytest.LogCaptureFixture, capfd: pytest.CaptureFixture[str]) → None`.
  Checks: _tracebacks_logged(caplog, capfd.readouterr().err) == [].

### test_dnswire.py

- **_hdr** (line 15) — `(qd: int=0, an: int=0, ns: int=0, ar: int=0, *, flags: int=33152, qid: int=43981) → bytes`.
  Returns/yields: struct.pack('!HHHHHH', qid, flags, qd, an, ns, ar).
- **_rr** (line 19) — `(owner: bytes, rtype: int, rdata: bytes, ttl: int=60) → bytes`.
  Returns/yields: owner + struct.pack('!HHIH', rtype, IN, ttl, len(rdata)) + rdata.
- **_response** (line 23) — `() → bytes`.
  Returns/yields: dnswire.encode(message).
- **test_encode_query_matches_hand_built_bytes** (line 44) — `() → None`.
  Checks: dnswire.encode(message) == _hdr(1, flags=256) + WWW + b'\x00\x01\x00\x01'.
- **test_parse_hand_built_query** (line 49) — `() → None`.
  Checks: (message.id, message.flags, message.rcode, message.opcode) == (43981, 256, 0, 0), message.questions == [Question('www.example.com.', dnswire.TYPE_AAAA, IN)], message.answers == message.authority == message.additional == [].
- **test_response_round_trips_and_compresses_owner_names** (line 56) — `() → None`.
  Checks: wire.count(b'\xc0\x0c') == 4, b'\xc0\x10' in wire, [rr.rtype for rr in message.answers] == [dnswire.TYPE_A, dnswire.TYPE_AAAA, dnswire.TYPE_CNAME, dnswire.TYPE_TXT], message.answers[0] == RR('www.example.com.', dnswire.TYPE_A, IN, 300, bytes([192, 0, 2, 1])), message.answers[2].rdata == b'\x06target\x07example\x03com\x00', message.answers[3].rdata == b'\x0bhello world', message.authority[0].rtype == dnswire.TYPE_SOA, dnswire.encode(message) == wire.
- **test_parse_expands_compression_pointers_inside_rdata** (line 75) — `() → None`.
  Checks: [rr.rdata for rr in message.answers] == [b'\x03www\x07example\x00', struct.pack('!H', 10) + b'\x04mail\x07example\x00', b'\x02ns\x07example\x00\x05admin\x07example\x00' + struct.p….
- **test_parse_keeps_rdata_of_types_that_may_not_be_compressed** (line 89) — `() → None`.
  Checks: message.answers[0].rdata == srv.
- **test_parse_ignores_bytes_after_the_last_record** (line 95) — `() → None`.
  Checks: len(message.questions) == 1.
- **test_names_round_trip_escaped_labels** (line 100) — `() → None`.
  Checks: dnswire.encode_name('a\\.b.example.') == wire, message.questions[0].name == 'a\\.b.example.', nonprintable.questions[0].name == '\\001.'.
- **test_opt_record_marks_edns_and_carries_the_do_bit** (line 109) — `() → None`.
  Checks: (opt.name, opt.rtype, opt.rclass, opt.ttl, opt.rdata) == ('.', dnswire.TYPE_OPT, 1232, 32768, b''), dnswire.parse(wire).additional == [opt].
- **test_rr_from_text_builds_the_wire_rdata** (line 133) — `(text: str, rtype: int, rdata: bytes) → None`.
  Fixture cases: pytest.mark.parametrize(('text', 'rtype', 'rdata'), [('x.example. 3600 IN A 10.10.10.1', dnswire.TYPE_A, bytes([10, 10, 10, 1])), ('x.example. 3600 IN AAAA ::1', dnswire.TYPE_AAAA, bytes(15) + b'\x01'), ('x.example. 3600 IN CNAME y.example.', dnswire.TYPE_CNAME, b'\x01y\x07example\x00'), ('python_control. 0 IN TXT "Not authorized! [ a b ]"', dnswire.TYPE_TXT, b'\x17Not authorized! [ a b ]'), ('blocked.example. 3600 ….
  Checks: (rr.name, rr.rtype, rr.rclass, rr.rdata) == (text.split()[0], rtype, IN, rdata), rr.ttl == int(text.split()[1]).
- **test_rr_from_text_rejects_what_it_cannot_encode** (line 153) — `(text: str) → None`.
  Fixture cases: pytest.mark.parametrize('text', ['x.example. 60 IN MX 10 mail.example.', 'x.example. 60 IN A', 'x.example. 60 IN A 999.1.1.1', 'x.example. 60 IN AAAA 10.0.0.1', 'x.example. 60 CH A 10.0.0.1', 'x.example. sixty IN A 10.0.0.1', 'x.example. 60 IN TXT "unterminated', 'x.example. 60 IN TXT ' + '"' + 'a' * 256 + '"', 'x.example. 60 IN SOA only.three. fields.here.']).
  Checks: pytest.raises(ValueError).
- **test_every_truncation_of_a_valid_response_is_rejected** (line 162) — `(cut: int) → None`.
  Fixture cases: pytest.mark.parametrize('cut', range(len(_response()))).
  Checks: pytest.raises(WireError).
- **test_pointer_to_itself_is_rejected** (line 167) — `() → None`.
  Checks: pytest.raises(WireError, match='backwards').
- **test_forward_pointer_is_rejected** (line 172) — `() → None`.
  Checks: pytest.raises(WireError, match='backwards').
- **test_two_pointers_aimed_at_each_other_are_rejected** (line 177) — `() → None`.
  Checks: pytest.raises(WireError).
- **test_truncated_pointer_is_rejected** (line 184) — `() → None`.
  Checks: pytest.raises(WireError).
- **test_label_longer_than_63_or_reserved_type_is_rejected** (line 190) — `(length_octet: int) → None`.
  Fixture cases: pytest.mark.parametrize('length_octet', [64, 65, 128, 191]).
  Checks: pytest.raises(WireError, match='reserved').
- **test_encoding_a_label_longer_than_63_is_rejected** (line 197) — `() → None`.
  Checks: pytest.raises(ValueError, match='label').
- **test_name_of_255_octets_is_accepted_and_256_is_not** (line 202) — `() → None`.
  Checks: dnswire.parse(_hdr(1) + longest + b'\x00\x01\x00\x01').questions[0].name == 'a.' * 127, pytest.raises(WireError, match='255'), pytest.raises(ValueError, match='255').
- **test_empty_label_in_the_middle_of_a_name_is_rejected** (line 211) — `() → None`.
  Checks: pytest.raises(ValueError).
- **test_question_count_zero_parses_to_no_questions** (line 216) — `() → None`.
  Checks: message.questions == [].
- **test_header_counts_larger_than_the_packet_are_rejected_before_parsing** (line 221) — `() → None`.
  Checks: pytest.raises(WireError, match='count').
- **test_header_shorter_than_twelve_bytes_is_rejected** (line 226) — `() → None`.
  Checks: pytest.raises(WireError, match='header').
- **test_rdlength_beyond_the_packet_is_rejected** (line 231) — `() → None`.
  Checks: pytest.raises(WireError, match='rdata').
- **test_name_inside_rdata_that_runs_past_rdlength_is_rejected** (line 237) — `() → None`.
  Checks: pytest.raises(WireError, match='rdata').

### test_dot.py

- **_write_config** (line 47) — `(tmp_path: Path, *, entries: str \| None=None, **kwargs: Any) → Path`.
  Branches and boundaries: entries is None.
  Returns/yields: path.
- **test_enabled_resolver_gives_its_port_certificate_and_key** (line 59) — `(tmp_path: Path) → None`.
  Checks: (settings.port, settings.chain_pem, settings.key_pem) == (8853, CRT, KEY).
- **test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port** (line 68) — `(tmp_path: Path, tlsport: object, expected: int) → None`.
  Fixture cases: pytest.mark.parametrize(('tlsport', 'expected'), [(None, 853), ('', 853), ('abc', 853), ('0', 853), ('65536', 853), ('-1', 853), (1, 1), (65535, 65535), (443, 443)]).
  Checks: pfsense_dot.read_settings(_write_config(tmp_path, tlsport=tlsport)).port == expected.
- **test_the_ca_chain_follows_the_certificate_as_unbound_is_given_it** (line 74) — `(tmp_path: Path) → None`.
  Checks: settings.chain_pem == b'\n'.join([CRT, CA1, CA2]).
  State and cleanup: b'\n'.join.
- **test_a_ca_chain_that_loops_or_breaks_ends_instead_of_hanging** (line 84) — `(tmp_path: Path) → None`.
  Checks: pfsense_dot.read_settings(_write_config(tmp_path, entries=looping)).chain_pem == b'\n'.join([CRT, CA1]), pfsense_dot.read_settings(_write_config(tmp_path, entries=broken)).chain_pem == CRT.
  State and cleanup: b'\n'.join.
- **test_a_resolver_that_cannot_serve_dot_is_a_clear_error** (line 116) — `(tmp_path: Path, kwargs: dict[str, Any], message: str) → None`.
  Fixture cases: pytest.mark.parametrize(('kwargs', 'message'), [pytest.param({'unbound': False}, 'unbound/sslcertref is empty', id='no-unbound-section'), pytest.param({'certref': None}, 'unbound/sslcertref is empty', id='no-certref'), pytest.param({'certref': ''}, 'unbound/sslcertref is empty', id='empty-certref'), pytest.param({'certref': 'nope'}, "no <cert> with refid 'nope'", id='wrong-refid'), pytest.param({'entries': ''}, f"no….
  Checks: pytest.raises(pfsense_dot.DotConfigError, match=message), str(path) in str(error.value).
- **test_the_resolvers_own_dot_switch_does_not_decide_whether_dot_is_served** (line 126) — `(tmp_path: Path) → None`.
  Checks: '<enablessl' not in without_switch.read_text(encoding='utf-8'), '<enablessl' in with_switch.read_text(encoding='utf-8'), settings == pfsense_dot.read_settings(with_switch), (settings.port, settings.chain_pem, settings.key_pem) == (8853, CRT, KEY).
- **test_a_missing_or_malformed_config_is_a_clear_error** (line 140) — `(tmp_path: Path) → None`.
  Checks: pytest.raises(pfsense_dot.DotConfigError, match=re.escape(str(tmp_path / 'absent.xml'))), pytest.raises(pfsense_dot.DotConfigError, match='not well-formed XML').
- **test_the_context_is_loaded_from_private_files_that_do_not_outlive_it** (line 152) — `(certificate: tuple[bytes, bytes], monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: seen == [(448, 384, 384)], [p.exists() for p in paths] == [False, False] and (not paths[0].parent.exists()), context.minimum_version == ssl.TLSVersion.TLSv1_2, context.protocol == ssl.PROTOCOL_TLS_SERVER.
  State and cleanup: monkeypatch.setattr.
- **test_the_context_is_loaded_from_private_files_that_do_not_outlive_it.spy** (line 159) — `(self: ssl.SSLContext, certfile: Any, keyfile: Any=None, password: Any=None) → None`.
  State and cleanup: paths.extend, seen.append.
- **test_a_certificate_that_does_not_load_is_a_clear_error** (line 173) — `(certificate: tuple[bytes, bytes]) → None`.
  Checks: pytest.raises(pfsense_dot.DotConfigError, match='cannot load').
- **test_the_temporary_key_files_are_gone_after_a_failed_load** (line 183) — `(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, key_kind: str) → None`.
  Branches and boundaries: key_kind == 'encrypted'.
  Fixture cases: pytest.mark.parametrize('key_kind', ['garbage', 'encrypted']).
  Checks: b'ENCRYPTED' in settings.key_pem, pytest.raises(pfsense_dot.DotConfigError), [[name.startswith('pfb-dot-') for name in names] for names in during_load] == [[True]], list(scratch.iterdir()) == [].
  State and cleanup: monkeypatch.setattr.
- **test_the_temporary_key_files_are_gone_after_a_failed_load.refuse** (line 199) — `() → bytes`.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **test_the_temporary_key_files_are_gone_after_a_failed_load.spy** (line 202) — `(self: ssl.SSLContext, certfile: Any, keyfile: Any=None, password: Any=None) → None`.
  Branches and boundaries: password is not None.
  State and cleanup: during_load.append.
- **test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address** (line 216) — `(module_dir: Path, tmp_path: Path, certificate: tuple[bytes, bytes], monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: dot == ('127.0.0.1', port) and plain[1] != port, [(rr.name, rr.rtype, rr.rdata) for rr in dnswire.parse(blocked).answers] == [(BLOCKED, 1, VIP4)], headers_after_block == [], allowed == FakeUnbound(ZONE).answer(build_query(ALLOWED)), client[0] == '127.0.0.5', headers == [proxyv2.header(client, dot, tcp=True)].
  State and cleanup: monkeypatch.setattr.
- **test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address.boot_without_log_files** (line 230) — `(directory: str) → Any`.
  Returns/yields: module.
  State and cleanup: monkeypatch.setattr.
- **test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address.scenario** (line 237) — `() → tuple[Any, ...]`.
  Returns/yields: (plain, dot, blocked, headers_after_block, allowed, client, list(upstream.headers)).
  State and cleanup: stop.set.
- **test_tls_1_2_and_1_3_clients_are_both_served** (line 268) — `(booted: Any, tmp_path: Path, certificate: tuple[bytes, bytes], max_version: Any, negotiated: str) → None`.
  Fixture cases: pytest.mark.parametrize(('max_version', 'negotiated'), [(ssl.TLSVersion.TLSv1_2, 'TLSv1.2'), (None, 'TLSv1.3')], ids=['tls1.2', 'tls1.3']).
  Checks: (dnswire.parse(reply).rcode, version) == (0, negotiated).
- **test_tls_1_2_and_1_3_clients_are_both_served.scenario** (line 275) — `() → tuple[bytes, str]`.
  Returns/yields: (reply, version).
- **test_cli_dot_options_default_to_off_and_pfsenses_config_path** (line 293) — `() → None`.
  Checks: (args.dot, args.pfsense_config) == (False, '/cf/conf/config.xml'), (args.dot, args.pfsense_config) == (True, '/tmp/c.xml').
- **test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving** (line 300) — `(module_dir: Path, tmp_path: Path) → None`.
  Branches and boundaries: each child.stderr, (match := re.search('listening on 127\\.0\\.0\\.1:(\\d+)', line)), port is not None, child.poll() is None.
  Checks: b'ENCRYPTED' in key, child.stderr is not None, (status, answered) == (0, 1), error.startswith('pfb_dns_proxy error: DNS over TLS is off, serving plain DNS only: '), '(DoT)' not in listening, 'Enter PEM pass phrase' not in text and 'Traceback' not in text.
  State and cleanup: seen.append, client.sendto, seen.extend, watchdog.cancel, ''.join.

### test_frontend_e2e.py

- **_resolve** (line 49) — `(booted: Booted, wire: bytes, forward: Any, client: str=CLIENT) → bytes \| None`.
  Returns/yields: asyncio.run(frontend.resolve(wire, client, forward)).
- **_answers** (line 54) — `(reply: dnswire.Message) → list[tuple[str, int, bytes]]`.
  Returns/yields: [(rr.name, rr.rtype, rr.rdata) for rr in reply.answers].
- **_log_rows** (line 58) — `(booted: Booted, name: str) → list[list[str]]`.
  Returns/yields: [next(csv.reader([line])) for log, line in booted.log if log.endswith(name)].
- **test_blocked_name_gets_the_block_answer_and_never_reaches_unbound** (line 65) — `(booted: Booted) → None`.
  Checks: (reply.id, reply.rcode, reply.flags & (dnswire.QR \| dnswire.RD \| dnswire.RA)) == (48879, 0, dnswire.QR \| dnswire.RD \| dnswire.RA), reply.questions == dnswire.parse(query).questions, _answers(reply) == [(BLOCKED, dnswire.TYPE_A, VIP4)], unbound.queries == [].
- **test_blocked_aaaa_gets_the_ipv6_block_address** (line 79) — `(booted: Booted) → None`.
  Checks: [(rr.rtype, rr.rdata) for rr in reply.answers] == [(dnswire.TYPE_AAAA, ipaddress.IPv6Address(DNSBL_IPV6).packed)].
- **test_blocked_type_without_an_address_gets_nodata_with_soa** (line 86) — `(booted: Booted) → None`.
  Checks: (reply.rcode, reply.answers) == (0, []), [(rr.name, rr.rtype) for rr in reply.authority] == [(BLOCKED, dnswire.TYPE_SOA)], reply.authority[0].rdata.startswith(b'\x03pfb\x07invalid\x00'), unbound.queries == [].
- **test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns** (line 95) — `(booted: Booted) → None`.
  Checks: reply.flags & dnswire.RD == 0, reply.questions[0].name == 'BlOcKeD.ExAmPlE.', reply.answers[0].name == 'BlOcKeD.ExAmPlE.', [rr.rtype for rr in reply.additional] == [dnswire.TYPE_OPT].
- **test_block_is_logged_with_the_feed_and_the_client_address** (line 104) — `(booted: Booted) → None`.
  Checks: (row[0], row[2], row[3], row[-1]) == ('DNSBL-python', 'blocked.example', CLIENT, 'A'), 'TestFeed' in row and 'TestGroup' in row.
- **test_noaaaa_answer_is_nodata_and_fires_the_reply_callback** (line 111) — `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: (reply.rcode, reply.answers, [rr.rtype for rr in reply.authority]) == (0, [], [dnswire.TYPE_SOA]), unbound.queries == [], [(rep is not None, rcode, addr) for rep, rcode, addr in calls] == [(True, 0, CLIENT)].
- **test_noaaaa_answer_is_nodata_and_fires_the_reply_callback.spy** (line 115) — `(qinfo: Any, qstate: Any, rep: Any, rcode: int, edns: Any, opts: Any, region: Any, **kwargs: Any) → bool`.
  Returns/yields: real(qinfo, qstate, rep, rcode, edns, opts, region, **kwargs).
  State and cleanup: calls.append.
- **test_python_control_txt_answer_round_trips_through_the_codec** (line 127) — `(booted: Booted) → None`.
  Checks: (name, rtype, rdata) == ('python_control_fail.', dnswire.TYPE_TXT, bytes([len(text)]) + text.encode()).
- **test_allowed_name_is_forwarded_and_the_reply_relayed_byte_for_byte** (line 139) — `(booted: Booted) → None`.
  Checks: unbound.queries == [query], reply == FakeUnbound(ZONE).answer(query), _answers(dnswire.parse(reply)) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))], _log_rows(booted, 'dnsbl.log') == [].
- **test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ** (line 149) — `(booted: Booted) → None`.
  Checks: _resolve(booted, build_query(ALLOWED, qid=3084, edns=True), forward) == upstream_reply.
- **test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ.forward** (line 163) — `(_wire: bytes) → bytes`.
  Returns/yields: upstream_reply.
- **test_forwarded_reply_is_logged_against_the_client_not_the_proxy** (line 169) — `(booted: Booted) → None`.
  Checks: 'allowed.example' in row and CLIENT in row and ('192.0.2.77' in row), '127.0.0.1' not in row.
- **test_cname_chain_reaching_a_blocked_name_gets_the_block_answer** (line 176) — `(booted: Booted) → None`.
  Checks: unbound.queries == [query], reply != FakeUnbound(ZONE).answer(query), _answers(dnswire.parse(reply or b'')) == [('alias.example.', dnswire.TYPE_A, VIP4)], (row[2], row[3]) == ('alias.example', CLIENT).
- **test_cname_chain_to_an_allowed_name_is_relayed_unchanged** (line 187) — `(booted: Booted) → None`.
  Checks: _resolve(booted, query, FakeUnbound(ZONE)) == FakeUnbound(ZONE).answer(query).
- **test_non_query_opcode_bypasses_the_module_and_goes_to_unbound** (line 192) — `(booted: Booted) → None`.
  Checks: _resolve(booted, notify, forward) == b'canned', seen == [notify], booted.log == [].
- **test_non_query_opcode_bypasses_the_module_and_goes_to_unbound.forward** (line 195) — `(wire: bytes) → bytes`.
  Returns/yields: b'canned'.
  State and cleanup: seen.append.
- **test_header_only_query_without_a_question_gets_formerr** (line 208) — `(booted: Booted) → None`.
  Checks: (reply.id, reply.rcode, reply.flags & dnswire.QR) == (16962, 1, dnswire.QR).
- **test_query_with_a_broken_question_gets_formerr** (line 214) — `(booted: Booted) → None`.
  Checks: dnswire.parse(_resolve(booted, wire, FakeUnbound(ZONE)) or b'').rcode == 1.
- **test_packets_that_are_not_queries_are_dropped** (line 219) — `(booted: Booted) → None`.
  Checks: _resolve(booted, response, unbound) is None, _resolve(booted, b'\x124\x01', unbound) is None, unbound.queries == [].
- **test_unbound_not_answering_gives_servfail** (line 227) — `(booted: Booted) → None`.
  Checks: (reply.id, reply.rcode, reply.questions) == (2827, 2, dnswire.parse(query).questions).
- **test_unbound_not_answering_gives_servfail.silent** (line 228) — `(_wire: bytes) → None`.
  Returns/yields: None.
- **test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused** (line 236) — `(booted: Booted) → None`.
  Checks: _resolve(booted, build_query(ALLOWED), forward) == refused, 'Refused' in row and CLIENT in row.
- **test_refused_reply_without_a_question_section_is_relayed_and_logged_as_refused.forward** (line 240) — `(_wire: bytes) → bytes`.
  Returns/yields: refused.
- **test_unparseable_unbound_reply_gives_servfail** (line 248) — `(booted: Booted) → None`.
  Checks: dnswire.parse(_resolve(booted, build_query(ALLOWED), garbage) or b'').rcode == 2.
- **test_unparseable_unbound_reply_gives_servfail.garbage** (line 249) — `(_wire: bytes) → bytes`.
  Returns/yields: b'\x00\x01'.
- **test_module_exception_gives_servfail** (line 255) — `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: dnswire.parse(_resolve(booted, build_query(ALLOWED), unbound) or b'').rcode == 2, unbound.queries == [].
  State and cleanup: monkeypatch.setattr.
- **test_module_exception_gives_servfail.explode** (line 256) — `(*_args: Any) → bool`.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **test_module_error_state_gives_servfail** (line 265) — `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2.
  State and cleanup: monkeypatch.setattr.
- **test_module_error_state_gives_servfail.fail** (line 266) — `(id: int, event: int, qstate: Any, qdata: Any) → bool`.
  Returns/yields: True.
  State and cleanup: qstate.ext_state[id].
- **test_restart_next_without_a_planted_cname_referral_gives_servfail** (line 274) — `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2.
  State and cleanup: monkeypatch.setattr.
- **test_restart_next_without_a_planted_cname_referral_gives_servfail.restart** (line 277) — `(id: int, event: int, qstate: Any, qdata: Any) → bool`.
  Returns/yields: True.
  State and cleanup: qstate.ext_state[id].
- **test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records** (line 285) — `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: (reply.rcode, reply.answers, reply.authority) == (3, [], []).
  State and cleanup: monkeypatch.setattr.
- **test_nxdomain_return_rcode_is_a_bare_nxdomain_even_when_unbound_found_records.nxdomain_block** (line 290) — `(id: int, event: int, qstate: Any, qdata: Any) → bool`.
  Branches and boundaries: event != shim.MODULE_EVENT_MODDONE.
  Returns/yields: real(id, event, qstate, qdata), True.
  State and cleanup: qstate.return_rcode, qstate.ext_state[id].
- **test_finished_without_any_message_is_servfail** (line 302) — `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: dnswire.parse(_resolve(booted, build_query(ALLOWED), FakeUnbound(ZONE)) or b'').rcode == 2.
  State and cleanup: monkeypatch.setattr.
- **test_finished_without_any_message_is_servfail.finish_empty** (line 303) — `(id: int, event: int, qstate: Any, qdata: Any) → bool`.
  Returns/yields: True.
  State and cleanup: qstate.ext_state[id].
- **test_servfail_goes_to_the_servfail_callback_not_the_reply_callback** (line 311) — `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Branches and boundaries: each ('reply', 'reply_servfail').
  Checks: kinds == ['reply_servfail'].
- **test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder** (line 316) — `(kind: str) → Any`.
  Returns/yields: record.
- **test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.recorder.record** (line 317) — `(*_args: Any, **_kwargs: Any) → bool`.
  Returns/yields: True.
  State and cleanup: kinds.append.
- **test_servfail_goes_to_the_servfail_callback_not_the_reply_callback.silent** (line 326) — `(_wire: bytes) → None`.
  Returns/yields: None.
- **test_proxy_endpoints_share_one_family_and_drop_scope_ids** (line 346) — `(client: tuple[str, int], local: tuple[str, int], expected: tuple[tuple[str, int], tuple[str, int]]) → None`.
  Fixture cases: pytest.mark.parametrize(('client', 'local', 'expected'), [(('::ffff:192.0.2.10', 1), ('::', 53), (('192.0.2.10', 1), ('0.0.0.0', 53))), (('::ffff:192.0.2.10', 1), ('::ffff:192.0.2.1', 53), (('192.0.2.10', 1), ('192.0.2.1', 53))), (('192.0.2.10', 1), ('0.0.0.0', 53), (('192.0.2.10', 1), ('0.0.0.0', 53))), (('2001:db8::1', 1), ('0.0.0.0', 53), (('2001:db8::1', 1), ('::', 53))), (('fe80::1%eth0', 1), ('::1', 53), (('fe….
  Checks: pfb_dns_proxy.proxy_endpoints(client, local) == expected.
- **test_shutdown_gives_back_the_stderr_init_standard_replaced** (line 352) — `(module_dir: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: sys.stderr is not before, sys.stderr is before.
  State and cleanup: monkeypatch.setattr.
- **test_module_without_a_log_dir_gets_a_stderr_sink_instead_of_recursing** (line 367) — `(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) → None`.
  Checks: getattr(handler, 'stream', None) is sys.__stderr__, logging.root.handlers == [].
  State and cleanup: monkeypatch.setattr.
- **test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage** (line 384) — `() → None`.
  Branches and boundaries: each ('5353', 'host:port', '127.0.0.1:99999').
  Checks: pfb_dns_proxy.parse_hostport('127.0.0.1:5353') == ('127.0.0.1', 5353), pfb_dns_proxy.parse_hostport('[::1]:5353') == ('::1', 5353), pytest.raises(ValueError).
- **test_cli_defaults_match_the_documented_contract** (line 392) — `() → None`.
  Checks: (args.listen, args.port, args.upstream, args.module_dir) == (None, 53, '127.0.0.1:5353', '/var/unbound'), (args.listen, args.port) == (['127.0.0.1', '::1'], 5300).
- **test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header** (line 402) — `(booted: Booted) → None`.
  Branches and boundaries: each (out.udp_blocked, out.tcp_blocked).
  Checks: _answers(dnswire.parse(blocked)) == [(BLOCKED, dnswire.TYPE_A, VIP4)], (out.udp_allowed, out.tcp_allowed) == (expected, expected), out.headers == [proxyv2.header(out.udp_client, out.server, tcp=False), proxyv2.header(out.tcp_client, out.server, tcp=True)], out.udp_client[0] == '127.0.0.5' and out.tcp_client[0] == '127.0.0.6'.
- **test_udp_and_tcp_listeners_block_locally_and_forward_with_a_proxyv2_header.scenario** (line 405) — `() → SimpleNamespace`.
  Checks: upstream.headers == [].
  Returns/yields: out.
  State and cleanup: out.headers.
- **test_tcp_client_connection_reuses_one_upstream_connection_and_header** (line 433) — `(booted: Booted) → None`.
  Checks: [dnswire.parse(reply).id for reply in replies] == [1, 2], len(headers) == 1.
- **test_tcp_client_connection_reuses_one_upstream_connection_and_header.scenario** (line 434) — `() → tuple[list[bytes], list[bytes]]`.
  Branches and boundaries: each (1, 2).
  Returns/yields: (replies, list(upstream.headers)).
  State and cleanup: writer.write, replies.append, writer.close.
- **test_udp_query_unanswered_by_unbound_gets_servfail** (line 456) — `(booted: Booted) → None`.
  Checks: (reply.id, reply.rcode) == (9, 2).
- **test_udp_query_unanswered_by_unbound_gets_servfail.scenario** (line 457) — `() → bytes`.
  Returns/yields: (await udp_exchange(server, build_query(ALLOWED, qid=9)))[0].
- **test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down** (line 470) — `(module_dir: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: _answers(dnswire.parse(reply)) == [(BLOCKED, dnswire.TYPE_A, VIP4)], booted_modules[0] is not before, sys.modules.get('pfb_unbound') is before.
  State and cleanup: monkeypatch.setattr.
- **test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down.boot_without_log_files** (line 479) — `(directory: str) → Any`.
  Returns/yields: module.
  State and cleanup: booted_modules.append, monkeypatch.setattr.
- **test_serve_boots_the_module_from_the_module_dir_and_shuts_it_down.scenario** (line 490) — `() → bytes`.
  Returns/yields: (await udp_exchange(server, build_query(BLOCKED)))[0].
  State and cleanup: stop.set.

### test_hostile.py

- **_hdr** (line 41) — `(qd: int=0, an: int=0, ns: int=0, ar: int=0, *, flags: int=256, qid: int=43981) → bytes`.
  Returns/yields: bytes.
- **_null_rr** (line 45) — `(owner: bytes) → bytes`.
  Returns/yields: bytes.
- **_chain_of_questions** (line 49) — `(count: int) → bytes`.
  Branches and boundaries: source branches at 53.
  Returns/yields: bytes.
- **_wide_name_questions** (line 60) — `(count: int) → bytes`.
  Returns/yields: bytes.
- **_pointer_chain_rrs** (line 65) — `(count: int) → bytes`.
  Branches and boundaries: source branches at 69.
  Returns/yields: bytes.
- **_resolve_timed** (line 76) — `(booted: Booted, wire: bytes, forward: Any=None) → tuple[bytes \| None, float]`.
  Returns/yields: tuple[bytes \| None, float].
- **_resolve_timed.scenario** (line 77) — `() → tuple[bytes \| None, float]`.
  Returns/yields: tuple[bytes \| None, float].
- **test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds** (line 89) — `() → None`.
  Checks: assertions/exception boundaries at 91, 93.
  Candidate 80.
- **test_a_chain_of_100_compression_pointers_is_still_a_name** (line 96) — `() → None`.
  Checks: assertions/exception boundaries at 98.
- **test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed** (line 106) — `(booted: Booted, bomb: bytes) → None`.
  Checks: assertions/exception boundaries at 110, 112, 113.
  Candidate 49.
- **test_a_query_carrying_more_than_8_other_records_gets_a_header_only_formerr** (line 117) — `(booted: Booted, extra: int, formerr: bool) → None`.
  Checks: assertions/exception boundaries at 122, 123, 124.
- **test_a_truncated_packet_with_qr_set_is_dropped_not_answered_with_formerr** (line 130) — `(booted: Booted) → None`.
  Checks: assertions/exception boundaries at 132.
- **_Collector.__init__** (line 139) — `(self) → None`.
  State and cleanup: self.replies.
- **_Collector.datagram_received** (line 142) — `(self, data: bytes, addr: Any) → None`.
  State and cleanup: self.replies.append.
- **test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line** (line 146) — `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: assertions/exception boundaries at 174, 175, 176.
  State and cleanup: monkeypatch.setattr.
- **test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line.scenario** (line 152) — `() → tuple[int, int, list[bytes]]`.
  Branches and boundaries: source branches at 163, 165.
  Returns/yields: tuple[int, int, list[bytes]].
  State and cleanup: transport.sendto, transport.close.
- **test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail** (line 179) — `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: assertions/exception boundaries at 202, 203.
  State and cleanup: monkeypatch.setattr.
- **test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.out_of_descriptors** (line 188) — `(self: Any, factory: Any, *args: Any, **kwargs: Any) → Any`.
  Branches and boundaries: source branches at 189.
  Returns/yields: Any.
- **test_no_descriptor_for_an_upstream_socket_is_one_log_line_and_a_servfail.scenario** (line 193) — `() → bytes`.
  Returns/yields: bytes.
  State and cleanup: monkeypatch.setattr.
- **test_a_tcp_client_that_stops_reading_loses_its_connection** (line 209) — `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  State and cleanup: monkeypatch.setattr.
- **test_a_tcp_client_that_stops_reading_loses_its_connection.drain_that_never_finishes_on_the_server_side** (line 213) — `(self: asyncio.StreamWriter) → None`.
  Branches and boundaries: source branches at 214.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **test_a_tcp_client_that_stops_reading_loses_its_connection.scenario** (line 220) — `() → bytes`.
  Returns/yields: bytes.
  State and cleanup: monkeypatch.setattr, writer.write, writer.close.
- **test_a_hung_test_is_failed_by_the_alarm_instead_of_stalling_the_run** (line 243) — `(tmp_path: Path) → None`.
  Checks: assertions/exception boundaries at 256.
- **_AnswersOnceThenCloses._tcp_client** (line 265) — `(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) → None`.
  Branches and boundaries: source branches at 273.
  State and cleanup: self.headers.append, writer.write, writer.close.
- **test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once** (line 279) — `(booted: Booted) → None`.
  Checks: assertions/exception boundaries at 299, 303.
- **test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once.scenario** (line 280) — `() → tuple[list[bytes], int]`.
  Branches and boundaries: source branches at 287.
  Returns/yields: tuple[list[bytes], int].
  State and cleanup: writer.write, replies.append, writer.close.
- **test_the_question_class_reaches_the_module** (line 306) — `(booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: assertions/exception boundaries at 317.
  State and cleanup: monkeypatch.setattr.
- **test_the_question_class_reaches_the_module.spy** (line 310) — `(id: int, event: int, qstate: Any, qdata: Any) → bool`.
  Returns/yields: bool.
  State and cleanup: seen.append.
- **test_a_name_first_written_beyond_the_14_bit_pointer_range_is_never_a_pointer_target** (line 320) — `() → None`.
  Checks: assertions/exception boundaries at 324, 325.
- **_ScriptedUnbound.__init__** (line 336) — `(self, script: Callable[[dnswire.Message], list[bytes]]) → None`.
  State and cleanup: self.script, self.transport.
- **_ScriptedUnbound.connection_made** (line 340) — `(self, transport: asyncio.BaseTransport) → None`.
  State and cleanup: self.transport.
- **_ScriptedUnbound.datagram_received** (line 343) — `(self, data: bytes, addr: Any) → None`.
  Branches and boundaries: source branches at 345.
  Checks: assertions/exception boundaries at 344.
  State and cleanup: self.transport.sendto.
- **_reply_for** (line 349) — `(query: dnswire.Message, qid: int, address: str) → bytes`.
  Returns/yields: bytes.
- **_asked_over_udp** (line 356) — `(booted: Booted, script: Callable[[dnswire.Message], list[bytes]]) → dnswire.Message`.
  Returns/yields: dnswire.Message.
- **_asked_over_udp.scenario** (line 359) — `() → bytes`.
  Returns/yields: bytes.
  State and cleanup: upstream.close.
- **test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives** (line 374) — `(booted: Booted) → None`.
  Checks: assertions/exception boundaries at 382, 383.
- **test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives.script** (line 377) — `(query: dnswire.Message) → list[bytes]`.
  Returns/yields: list[bytes].
- **test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout** (line 387) — `(booted: Booted, kind: str) → None`.
  Checks: assertions/exception boundaries at 395.
- **test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout.script** (line 390) — `(query: dnswire.Message) → list[bytes]`.
  Returns/yields: list[bytes].

### test_integration_unbound.py

- **_conf** (line 71) — `(port: int, authoritative_port: int, *, observer: bool=False) → str`.
  Branches and boundaries: observer.
  Returns/yields: f'server:\n    verbosity: 1\n    interface: 127.0.0.1@{port}\n    proxy-protocol-port: {port}\n    do-ip6: no\n    do-n….
- **LogTail.__init__** (line 104) — `(self, container: str) → None`.
  State and cleanup: self.lines, self._cond, self._proc, self._thread.
- **LogTail._pump** (line 116) — `(self) → None`.
  Branches and boundaries: each self._proc.stdout.
  Checks: self._proc.stdout is not None.
  State and cleanup: self.lines.append, self._cond.notify_all.
- **LogTail.mark** (line 123) — `(self) → int`.
  Returns/yields: len(self.lines).
- **LogTail.wait_for** (line 127) — `(self, needle: str, *, since: int=0) → list[str]`.
  Branches and boundaries: not self._cond.wait_for(lambda: any((needle in line for line in self.lines[since:])), WATCHDOG).
  Returns/yields: self.lines[since:].
- **LogTail.close** (line 134) — `(self) → None`.
  State and cleanup: self._thread.join.
- **_docker** (line 140) — `(*args: str, stdin: str \| None=None, timeout: float=120) → subprocess.CompletedProcess[str]`.
  Branches and boundaries: except FileNotFoundError.
  Returns/yields: subprocess.run(['docker', *args], input=stdin, capture_output=True, text=True, timeout=timeout, check=False).
- **_free_port** (line 149) — `() → int`.
  Returns/yields: probe.getsockname()[1].
- **RunningUnbound.__init__** (line 156) — `(self, port: int, tail: LogTail, authoritative: FakeAuthoritative, conf_dir: Path, observed: bool) → None`.
  State and cleanup: self.port, self.tail, self.authoritative, self.zone, self.verdicts, self.observed, self.conf_dir.
- **RunningUnbound.socket_path** (line 168) — `(self) → Path`.
  Returns/yields: self.conf_dir / pfb_dns_proxy.OBSERVER_SOCKET.
- **_run_unbound** (line 173) — `(tmp_path_factory: pytest.TempPathFactory, *, observer: bool) → Iterator[RunningUnbound]`.
  Branches and boundaries: probe.returncode != 0, _docker('image', 'inspect', IMAGE).returncode != 0, build.returncode != 0, observer, run.returncode != 0.
  Returns/yields: RunningUnbound(port, tail, authoritative, conf_dir, observer).
  State and cleanup: authoritative.close, tail.close.
  Candidate 46.
- **unbound** (line 207) — `(tmp_path_factory: pytest.TempPathFactory) → Iterator[RunningUnbound]`.
  Returns/yields: _run_unbound(tmp_path_factory, observer=False).
- **observed_unbound** (line 213) — `(tmp_path_factory: pytest.TempPathFactory) → Iterator[RunningUnbound]`.
  Returns/yields: _run_unbound(tmp_path_factory, observer=True).
- **slow_authoritative** (line 222) — `(unbound: RunningUnbound) → Iterator[None]`.
  State and cleanup: unbound.authoritative.delay.
- **_through_frontend** (line 230) — `(booted: Booted, unbound: RunningUnbound, scenario: Callable[[tuple[str, int]], Awaitable[T]]) → T`.
  Returns/yields: asyncio.run(main()).
- **_through_frontend.main** (line 233) — `() → T`.
  Branches and boundaries: unbound.observed.
  Returns/yields: await scenario(server).
- **_answers** (line 246) — `(wire: bytes) → list[tuple[str, int, bytes]]`.
  Returns/yields: [(rr.name, rr.rtype, rr.rdata) for rr in dnswire.parse(wire).answers].
- **_dnsbl_rows** (line 250) — `(booted: Booted) → list[list[str]]`.
  Returns/yields: [next(csv.reader([line])) for name, line in booted.log if name.endswith('dnsbl.log')].
- **test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it** (line 254) — `(booted: Booted, unbound: RunningUnbound) → None`.
  Checks: _answers(blocked) == [(BLOCKED, dnswire.TYPE_A, VIP4)], _answers(allowed) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))], [line for line in logged if 'blocked.example' in line] == [], [row[2] for row in _dnsbl_rows(booted)] == ['blocked.example'].
- **test_blocked_name_is_answered_by_the_proxy_and_unbound_never_logs_it.scenario** (line 259) — `(server: tuple[str, int]) → tuple[bytes, bytes]`.
  Returns/yields: (blocked, allowed).
- **test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client** (line 272) — `(booted: Booted, unbound: RunningUnbound) → None`.
  Branches and boundaries: each (udp, tcp).
  Checks: (parsed.rcode, parsed.flags & dnswire.RA) == (0, dnswire.RA), _answers(reply) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))], any((f'{ALLOWED_CLIENT} {ALLOWED} A IN' in line for line in logged)).
- **test_allowed_name_carries_unbounds_answer_and_unbounds_log_shows_the_real_client.scenario** (line 277) — `(server: tuple[str, int]) → tuple[bytes, bytes]`.
  Returns/yields: (udp, tcp).
- **test_client_in_a_refused_subnet_gets_refused_through_the_proxy** (line 291) — `(booted: Booted, unbound: RunningUnbound) → None`.
  Checks: [dnswire.parse(reply).rcode for reply in (udp, tcp)] == [5, 5], [dnswire.parse(reply).answers for reply in (udp, tcp)] == [[], []].
  Candidate 51.
- **test_client_in_a_refused_subnet_gets_refused_through_the_proxy.scenario** (line 292) — `(server: tuple[str, int]) → tuple[bytes, bytes]`.
  Returns/yields: (udp, tcp).
- **test_cname_chain_reaching_a_blocked_name_gets_the_block_answer** (line 302) — `(booted: Booted, unbound: RunningUnbound) → None`.
  Checks: _answers(reply) == [('alias.example.', dnswire.TYPE_A, VIP4)], (row[0], row[2], row[3]) == ('DNSBL-python', 'alias.example', ALLOWED_CLIENT).
- **test_cname_chain_reaching_a_blocked_name_gets_the_block_answer.scenario** (line 305) — `(server: tuple[str, int]) → bytes`.
  Returns/yields: (await udp_exchange(server, build_query('alias.example.'), source=ALLOWED_CLIENT))[0].
- **test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address** (line 315) — `(ss_booted: Booted, unbound: RunningUnbound) → None`.
  Checks: _answers(reply) == [('duck.example.', dnswire.TYPE_CNAME, dnswire.encode_name('safe.duck.example.')), ('safe.duck.example.', dnswire.TYPE_A, bytes([192, 0, 2, 88]))], any((f'{ALLOWED_CLIENT} duck.example. A IN' in line for line in logged)).
- **test_safesearch_cname_redirect_gives_the_client_the_cname_and_the_chased_address.scenario** (line 320) — `(server: tuple[str, int]) → bytes`.
  Returns/yields: (await udp_exchange(server, build_query('duck.example.'), source=ALLOWED_CLIENT))[0].
- **test_safesearch_target_without_an_address_gets_the_modules_baked_address** (line 340) — `(ss_booted: Booted, unbound: RunningUnbound, name: str, target: str, baked: str) → None`.
  Fixture cases: pytest.mark.parametrize(('name', 'target', 'baked'), [('nodata.example.', 'nodata-target.example.', '198.51.100.8'), ('nx.example.', 'nx-target.example.', '198.51.100.10')], ids=['target-has-no-data', 'target-does-not-exist']).
  Checks: _answers(reply) == [(name, dnswire.TYPE_A, bytes((int(octet) for octet in baked.split('.'))))].
- **test_safesearch_target_without_an_address_gets_the_modules_baked_address.scenario** (line 345) — `(server: tuple[str, int]) → bytes`.
  Returns/yields: (await tcp_exchange(server, build_query(name), source=ALLOWED_CLIENT_TCP))[0].
- **test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client** (line 353) — `(booted: Booted, unbound: RunningUnbound, tmp_path: Path) → None`.
  Checks: _answers(blocked) == [(BLOCKED, dnswire.TYPE_A, VIP4)], _answers(allowed) == [(ALLOWED, dnswire.TYPE_A, bytes([192, 0, 2, 77]))], [line for line in logged if 'blocked.example' in line] == [], not any((f'127.0.0.1 {ALLOWED}' in line for line in logged)), [row[2] for row in _dnsbl_rows(booted)] == ['blocked.example'].
- **test_dot_client_gets_dnsbl_and_unbound_answers_and_unbounds_log_shows_the_tls_client.main** (line 364) — `() → tuple[bytes, bytes]`.
  Returns/yields: (blocked, allowed).
- **test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client** (line 389) — `(unbound: RunningUnbound) → None`.
  Branches and boundaries: each (udp, tcp).
  Checks: _answers(reply) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))], any((f'{ALLOWED_CLIENT} {BLOCKED} A IN' in line for line in logged)), not any((f'127.0.0.1 {BLOCKED}' in line for line in logged)).
- **test_without_a_module_a_listed_name_is_answered_by_unbound_and_its_log_shows_the_real_client.main** (line 394) — `() → tuple[bytes, bytes]`.
  Returns/yields: (udp, tcp).
- **test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client** (line 412) — `(unbound: RunningUnbound, tmp_path: Path) → None`.
  Checks: _answers(asyncio.run(main())) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))], not any((f'127.0.0.1 {BLOCKED}' in line for line in logged)).
- **test_without_a_module_dot_forwards_a_listed_name_and_unbounds_log_shows_the_tls_client.main** (line 423) — `() → bytes`.
  Returns/yields: (await dot_exchange(server, build_query(BLOCKED), trust, source=ALLOWED_CLIENT_TCP))[0].
- **test_the_real_process_starts_with_no_pfb_unbound_py_and_forwards_to_a_real_unbound** (line 436) — `(unbound: RunningUnbound, tmp_path: Path) → None`.
  Checks: _answers(reply) == [(BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))].
- **test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer** (line 453) — `(gp_booted: Booted, unbound: RunningUnbound, slow_authoritative: None, transport: str, filtered_first: bool) → None`.
  Branches and boundaries: transport == 'udp', filtered_first, each names, each zip(names, rounds, strict=True), each clients.
  Fixture cases: pytest.mark.parametrize('filtered_first', [False, True], ids=['bypassed-first', 'filtered-first']), pytest.mark.parametrize('transport', ['udp', 'tcp']).
  Checks: _answers(by_client[FILTERED_CLIENT]) == [(name, dnswire.TYPE_A, VIP4)], _answers(by_client[BYPASSED_CLIENT]) == [(name, dnswire.TYPE_CNAME, dnswire.encode_name(BLOCKED)), (BLOCKED, dnswire.TYPE_A, bytes([192, 0, 2, 99]))], [(row[2], row[3]) for row in _dnsbl_rows(gp_booted)] == [(n.rstrip('.'), FILTERED_CLIENT) for n in names].
  State and cleanup: unbound.zone[name, dnswire.TYPE_A].
- **test_two_clients_asking_for_one_name_at_once_each_get_their_own_answer.scenario** (line 466) — `(server: tuple[str, int]) → list[list[bytes]]`.
  Returns/yields: [await exchange(server, [(client, build_query(name)) for client in clients]) for name in names].
- **_fresh** (line 551) — `(prefix: str) → str`.
  Returns/yields: f'{prefix}-{uuid.uuid4().hex[:10]}.example.'.
- **_upstream_blocks** (line 556) — `(booted: Booted, name: str) → list[tuple[str, str, str, str, str]]`.
  Returns/yields: [(r[5], r[7], r[8], r[3], r[10]) for r in rows if r[5] == 'Upstream_Block' and r[2] == name.rstrip('.')].
- **_logged_through** (line 562) — `(booted: Booted, name: str) → None`.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound** (line 570) — `(fwd_booted: Booted, observed_unbound: RunningUnbound, signature: Signature, edns: bool) → None`.
  Branches and boundaries: signature.block is None.
  Fixture cases: pytest.mark.parametrize('edns', [False, True], ids=['client-without-edns', 'client-with-edns']), pytest.mark.parametrize('signature', SIGNATURES.values(), ids=SIGNATURES.keys()).
  Checks: rows == [], set(rows) == {('Upstream_Block', label, feed, ALLOWED_CLIENT, 'A')}, signature.retried or len(rows) == 1.
  State and cleanup: observed_unbound.verdicts[name], observed_unbound.verdicts[sentinel], set.
- **test_each_upstream_signature_is_logged_as_the_module_logs_it_inside_unbound.scenario** (line 577) — `(server: tuple[str, int]) → None`.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp** (line 593) — `(fwd_booted: Booted, observed_unbound: RunningUnbound) → None`.
  Branches and boundaries: each (udp_name, tcp_name).
  Checks: _upstream_blocks(fwd_booted, udp_name) == [(*block, ALLOWED_CLIENT, 'A')], _upstream_blocks(fwd_booted, tcp_name) == [(*block, ALLOWED_CLIENT_TCP, 'A')].
  State and cleanup: observed_unbound.verdicts[name], observed_unbound.verdicts[sentinel].
- **test_an_upstream_block_is_logged_for_the_client_that_asked_over_udp_and_over_tcp.scenario** (line 601) — `(server: tuple[str, int]) → None`.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers** (line 613) — `(fwd_booted: Booted, observed_unbound: RunningUnbound) → None`.
  Checks: (fetched, asked_upstream()) == (1, 1), _upstream_blocks(fwd_booted, name) == [('Upstream_Block', 'EDE15 (Blocked)', 'Blocked', ALLOWED_CLIENT, 'A')].
  State and cleanup: observed_unbound.verdicts[name], observed_unbound.verdicts[sentinel].
- **test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers.asked_upstream** (line 622) — `() → int`.
  Returns/yields: [dnswire.parse(wire).questions[0].name.lower() for wire in upstream.queries].count(name).
- **test_an_upstream_block_is_logged_once_when_unbound_fetched_it_not_for_each_client_it_answers.scenario** (line 625) — `(server: tuple[str, int]) → int`.
  Returns/yields: fetched.
- **_ede_codes** (line 638) — `(message: dnswire.Message) → list[int]`.
  Branches and boundaries: each message.additional, rr.rtype == dnswire.TYPE_OPT, len(data) >= 4, code == 15.
  Returns/yields: codes.
  State and cleanup: codes.append.
  Candidate 45.
- **test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists** (line 655) — `(fwd_booted: Booted, unbound: RunningUnbound, verdict: UpstreamVerdict) → None`.
  Fixture cases: pytest.mark.parametrize('verdict', [UpstreamVerdict(NXDOMAIN, ra=False), UpstreamVerdict(NXDOMAIN, ede=((EDE_BLOCKED, 'Blocked'),))], ids=['nxra', 'ede15']).
  Checks: (reply.rcode, bool(reply.flags & dnswire.RA), bool(reply.flags & dnswire.AA), _ede_codes(reply)) == (NXDOMAIN, True, False, []).
  State and cleanup: unbound.verdicts[name].
- **test_unbound_hides_the_upstream_signals_from_the_proxy_which_is_why_the_observer_exists.scenario** (line 664) — `(server: tuple[str, int]) → bytes`.
  Returns/yields: (await udp_exchange(server, build_query(name, edns=True), source=ALLOWED_CLIENT))[0].

### test_listen_errors.py

- **busy_port** (line 38) — `() → Iterator[int]`.
  Returns/yields: occupant.getsockname()[1].
- **no_boot** (line 45) — `(monkeypatch: pytest.MonkeyPatch) → None`.
  State and cleanup: monkeypatch.setattr.
- **quiet_boot** (line 51) — `(module_dir: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  State and cleanup: monkeypatch.setattr.
- **quiet_boot.boot_without_log_files** (line 55) — `(directory: str) → Any`.
  Returns/yields: module.
  State and cleanup: monkeypatch.setattr.
- **_serve** (line 65) — `(argv: list[str]) → tuple[list[tuple[str, int]], list[bytes]]`.
  Returns/yields: asyncio.run(scenario()).
- **_serve.scenario** (line 69) — `() → tuple[list[tuple[str, int]], list[bytes]]`.
  Branches and boundaries: task.done(), not ready.done().
  Returns/yields: (bound, [rr.rdata for rr in dnswire.parse(reply).answers]).
  State and cleanup: stop.set.
- **_skip_lines** (line 89) — `(stderr: str) → list[str]`.
  Returns/yields: [line for line in stderr.splitlines() if 'cannot listen' in line].
- **_dot_config** (line 93) — `(directory: Path, certificate: tuple[bytes, bytes], tls_port: int) → Path`.
  Returns/yields: config.
- **test_an_address_that_cannot_bind_is_skipped_with_one_line_and_the_others_are_served** (line 107) — `(host: str, reason: str, busy_port: int, module_dir: Path, quiet_boot: None, capfd: pytest.CaptureFixture[str]) → None`.
  Fixture cases: pytest.mark.parametrize(('host', 'reason'), UNBINDABLE).
  Checks: bound == [('127.0.0.1', busy_port)], answers == [DNSBL_VIP4], _skip_lines(err) == [SKIPPED.format(host=host, port=busy_port, reason=reason)], 'Traceback' not in err.
- **test_an_address_that_cannot_bind_is_skipped_wherever_it_is_in_the_list** (line 126) — `(busy_port: int, module_dir: Path, quiet_boot: None, capfd: pytest.CaptureFixture[str]) → None`.
  Checks: bound == [('127.0.0.1', busy_port)], _skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.2', port=busy_port, reason=IN_USE)].
- **test_a_dot_address_that_cannot_bind_is_skipped_and_the_other_dot_addresses_are_served** (line 137) — `(tmp_path: Path, module_dir: Path, certificate: tuple[bytes, bytes], quiet_boot: None, capfd: pytest.CaptureFixture[str]) → None`.
  Checks: [address for address in bound if address[1] == tls_port] == [('127.0.0.1', tls_port)], len(bound) == 3, _skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.2', port=tls_port, reason=IN_USE)].
- **test_dot_that_binds_nowhere_does_not_stop_the_plain_listeners** (line 156) — `(tmp_path: Path, module_dir: Path, certificate: tuple[bytes, bytes], quiet_boot: None, capfd: pytest.CaptureFixture[str]) → None`.
  Checks: [port for _, port in bound if port == tls_port] == [], len(bound) == 1 and answers == [DNSBL_VIP4], _skip_lines(capfd.readouterr().err) == [SKIPPED.format(host='127.0.0.1', port=tls_port, reason=IN_USE)].
- **test_a_dot_setup_that_cannot_be_served_is_one_error_line_and_plain_dns_keeps_serving** (line 180) — `(tmp_path: Path, module_dir: Path, quiet_boot: None, capfd: pytest.CaptureFixture[str], config_kwargs: dict[str, Any], reason: str) → None`.
  Fixture cases: pytest.mark.parametrize(('config_kwargs', 'reason'), [({'certref': None}, 'sslcertref is empty'), ({'certref': 'nope'}, "refid 'nope'")], ids=['no-certref', 'missing-cert']).
  Checks: len(bound) == 1 and answers == [DNSBL_VIP4], line.startswith(DOT_OFF + str(config)) and reason in line, 'Traceback' not in err.
- **test_when_no_address_binds_each_is_logged_once_and_it_exits_1_without_booting** (line 201) — `(busy_port: int, no_boot: None, capfd: pytest.CaptureFixture[str]) → None`.
  Checks: pfb_dns_proxy.main(argv) == 1, capfd.readouterr().err.splitlines() == [SKIPPED.format(host='127.0.0.2', port=busy_port, reason=IN_USE), SKIPPED.format(host='203.0.113.9', port=busy_port, reason=NOT_ON_THIS_BOX)….
- **test_the_real_process_exits_1_with_one_line_per_address_when_none_can_be_bound** (line 215) — `(busy_port: int, tmp_path: Path) → None`.
  Checks: (run.returncode, run.stdout, run.stderr.splitlines()) == (1, '', expected).

### test_no_module.py

- **_resolve** (line 53) — `(module: Any, wire: bytes, forward: Any) → bytes \| None`.
  Returns/yields: asyncio.run(frontend.resolve(wire, CLIENT, forward)).
- **_framed** (line 58) — `(wire: bytes) → bytes`.
  Returns/yields: struct.pack('!H', len(wire)) + wire.
- **_Collector.__init__** (line 63) — `(self) → None`.
  State and cleanup: self.replies.
- **_Collector.datagram_received** (line 66) — `(self, data: bytes, addr: Any) → None`.
  State and cleanup: self.replies.append.
- **test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module** (line 74) — `(booted: Booted, wire: bytes) → None`.
  Fixture cases: pytest.mark.parametrize('wire', MODULE_ANSWERED).
  Checks: asked.queries == [], _resolve(None, wire, forward) == b'not even a DNS message', seen == [wire], list(booted.log) == logged.
- **test_a_query_the_module_would_answer_itself_goes_to_unbound_untouched_without_a_module.forward** (line 84) — `(sent: bytes) → bytes`.
  Returns/yields: b'not even a DNS message'.
  State and cleanup: seen.append.
- **test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it** (line 93) — `(capfd: pytest.CaptureFixture[str]) → None`.
  Checks: (reply.id, reply.rcode, reply.questions) == (2827, 2, dnswire.parse(query).questions), capfd.readouterr().err == 'pfb_dns_proxy warning: no reply from Unbound for allowed.example. A\n'.
- **test_unbound_not_answering_is_a_servfail_for_the_query_with_one_warning_naming_it.silent** (line 96) — `(_wire: bytes) → None`.
  Returns/yields: None.
- **test_a_query_without_a_question_gets_formerr_and_never_reaches_unbound** (line 105) — `() → None`.
  Checks: (reply.id, reply.rcode, reply.flags & dnswire.QR) == (16962, 1, dnswire.QR), asked.queries == [].
- **test_a_response_packet_is_dropped_and_never_reaches_unbound** (line 113) — `() → None`.
  Checks: _resolve(None, response, asked) is None, asked.queries == [].
- **test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header** (line 123) — `() → None`.
  Checks: (out.udp, out.tcp) == (expected, expected), [(rr.rtype, rr.rdata) for rr in dnswire.parse(out.udp).answers] == [(dnswire.TYPE_A, BLOCKED_ADDRESS)], out.headers == [proxyv2.header(out.udp_client, out.server, tcp=False), proxyv2.header(out.tcp_client, out.server, tcp=True)], (out.udp_client[0], out.tcp_client[0]) == ('127.0.0.5', '127.0.0.6').
- **test_udp_and_tcp_forward_a_listed_name_with_the_real_client_in_the_proxyv2_header.scenario** (line 126) — `() → SimpleNamespace`.
  Returns/yields: out.
  State and cleanup: out.headers.
- **test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header** (line 150) — `(tmp_path: Path, certificate: tuple[bytes, bytes]) → None`.
  Checks: reply == FakeUnbound(ZONE).answer(query), headers == [proxyv2.header(client, server, tcp=True)], client[0] == '127.0.0.7'.
- **test_dot_forwards_a_listed_name_with_the_tls_client_in_the_proxyv2_header.scenario** (line 159) — `() → tuple[bytes, tuple[str, int], tuple[str, int], list[bytes]]`.
  Returns/yields: (reply, client, server, list(upstream.headers)).
- **test_tcp_clients_over_the_cap_are_closed_unread_without_a_module** (line 175) — `() → None`.
  Checks: asyncio.run(scenario()) == (b'', 1).
- **test_tcp_clients_over_the_cap_are_closed_unread_without_a_module.scenario** (line 176) — `() → tuple[bytes, int]`.
  Branches and boundaries: except ConnectionError, extra is not None.
  Returns/yields: (sent, len(upstream.headers)).
  State and cleanup: writer.write, writer.close, extra.close.
- **test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module** (line 200) — `(monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: asyncio.run(scenario()) == (1, []).
  Candidate 60.
- **test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module.scenario** (line 201) — `() → tuple[int, list[bytes]]`.
  Returns/yields: (frontend.udp_inflight, collector.replies).
  State and cleanup: monkeypatch.setattr, transport.sendto, transport.close.
  Candidate 60.
- **test_no_module_is_off_unless_asked_for** (line 226) — `() → None`.
  Checks: pfb_dns_proxy.parse_args([]).no_module is False, pfb_dns_proxy.parse_args(['--no-module']).no_module is True.
- **boots** (line 232) — `(module_dir: Path, monkeypatch: pytest.MonkeyPatch) → list[str]`.
  Returns/yields: booted_from.
  State and cleanup: monkeypatch.setattr.
- **boots.boot_without_log_files** (line 237) — `(directory: str) → Any`.
  Returns/yields: module.
  State and cleanup: booted_from.append, monkeypatch.setattr.
- **_serve_and_ask** (line 249) — `(argv: list[str], wire: bytes) → tuple[bytes, bool, int]`.
  Returns/yields: asyncio.run(scenario()).
- **_serve_and_ask.scenario** (line 253) — `() → tuple[bytes, bool, int]`.
  Branches and boundaries: task.done(), not ready.done().
  Returns/yields: (reply, os.path.lexists(pfb_dns_proxy.OBSERVER_SOCKET), len(upstream.headers)).
  State and cleanup: args.upstream, stop.set.
- **test_the_module_boots_and_the_observer_socket_exists_only_with_a_module** (line 283) — `(extra: list[str], booted_from_module_dir: bool, observer: bool, forwarded: int, answer: bytes, module_dir: Path, boots: list[str]) → None`.
  Branches and boundaries: booted_from_module_dir.
  Fixture cases: pytest.mark.parametrize(('extra', 'booted_from_module_dir', 'observer', 'forwarded', 'answer'), [pytest.param([], True, True, 0, VIP4, id='with-module'), pytest.param(['--no-module'], False, False, 1, BLOCKED_ADDRESS, id='no-module')]).
  Checks: boots == ([str(module_dir)] if booted_from_module_dir else []), (observed, asked, [rr.rdata for rr in dnswire.parse(reply).answers]) == (observer, forwarded, [answer]).
- **test_serve_starts_and_forwards_with_no_pfb_unbound_py_in_the_module_dir** (line 298) — `(where: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  Branches and boundaries: where == 'empty'.
  Fixture cases: pytest.mark.parametrize('where', ['empty', 'missing']).
  Checks: [rr.rdata for rr in dnswire.parse(reply).answers] == [BLOCKED_ADDRESS], (observer, forwarded) == (False, 1).
- **test_the_real_process_starts_with_no_module_dir_forwards_and_stops_cleanly_on_sigterm** (line 310) — `(tmp_path: Path) → None`.
  Checks: not (tmp_path / pfb_dns_proxy.OBSERVER_SOCKET).exists(), (reply.id, reply.rcode) == (13589, 2).

### test_privilege_drop.py

- **test_user_defaults_to_no_drop** (line 39) — `() → None`.
  Checks: pfb_dns_proxy.parse_args([]).user is None, pfb_dns_proxy.parse_args(['--user', 'unbound']).user == 'unbound'.
- **test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one** (line 48) — `(no_module: bool, module_dir: Path, tmp_path: Path, certificate: tuple[bytes, bytes], monkeypatch: pytest.MonkeyPatch) → None`.
  Branches and boundaries: no_module.
  Fixture cases: pytest.mark.parametrize('no_module', [False, True], ids=['with-module', 'no-module']).
  Checks: events == [('tls-context',), ('bind', '127.0.0.1'), ('bind', '127.0.0.1'), ('setgroups', []), ('setgid', root.pw_gid), ('setuid', root.pw_uid), *([] if no_module else [('boot',)])].
  State and cleanup: monkeypatch.setattr.
- **test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy** (line 62) — `(name: str, real: Callable[..., Any]) → Callable[..., Any]`.
  Returns/yields: wrapper.
- **test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.spy.wrapper** (line 63) — `(*args: Any, **kwargs: Any) → Any`.
  Branches and boundaries: name == 'bind'.
  Returns/yields: real(*args, **kwargs).
  State and cleanup: events.append.
- **test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.record** (line 69) — `(name: str) → Callable[[Any], None]`.
  Returns/yields: lambda value: events.append((name, value)).
- **test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.boot_without_log_files** (line 74) — `(directory: str) → Any`.
  Returns/yields: module.
  State and cleanup: events.append, monkeypatch.setattr.
- **test_sockets_and_tls_are_made_as_the_starting_user_then_root_is_dropped_then_the_module_boots_if_there_is_one.scenario** (line 89) — `() → None`.
  Branches and boundaries: no_module.
  State and cleanup: stop.set.
- **test_an_unknown_or_empty_user_exits_1_before_anything_is_bound** (line 121) — `(name: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) → None`.
  Fixture cases: pytest.mark.parametrize('name', [NO_SUCH_USER, ''], ids=['unknown', 'empty']).
  Checks: pfb_dns_proxy.main(['--user', name, '--listen', '127.0.0.1', '--port', '0']) == 1, capsys.readouterr().err == f'pfb_dns_proxy: unknown user {name!r}\n'.
  State and cleanup: monkeypatch.setattr.
- **test_an_unknown_or_empty_user_makes_the_real_process_exit_1** (line 131) — `(tmp_path: Path, name: str) → None`.
  Fixture cases: pytest.mark.parametrize('name', [NO_SUCH_USER, ''], ids=['unknown', 'empty']).
  Checks: (run.returncode, run.stdout, run.stderr) == (1, '', f'pfb_dns_proxy: unknown user {name!r}\n').
- **test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots** (line 144) — `(failing: str, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) → None`.
  Branches and boundaries: each ('setgroups', 'setgid', 'setuid'), name == failing.
  Fixture cases: pytest.mark.parametrize('failing', ['setgroups', 'setgid', 'setuid']).
  Checks: pfb_dns_proxy.main(['--user', 'root', '--listen', '127.0.0.1', '--port', '0']) == 1, err == "pfb_dns_proxy: cannot switch to user 'root': [Errno 1] Operation not permitted\n".
  State and cleanup: monkeypatch.setattr.
- **test_a_drop_the_os_refuses_exits_1_with_a_message_before_the_module_boots.refuse** (line 147) — `(*_args: Any) → None`.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **_interpreter_for** (line 161) — `(user: str) → str`.
  Branches and boundaries: each filter(None, candidates), except OSError, probe.returncode == 0.
  Returns/yields: candidate.
  Candidate 47.
- **_module_dir_for_any_user** (line 180) — `() → Path`.
  Branches and boundaries: each ('pfb_unbound.py', 'pfb_dnsbl_regex_rules.py').
  Returns/yields: directory.
- **_status_ids** (line 196) — `(pid: int) → dict[str, list[int]]`.
  Branches and boundaries: each Path(f'/proc/{pid}/status').read_text(encoding='utf-8').splitlines(), key in ('Uid', 'Gid', 'Groups').
  Returns/yields: fields.
  State and cleanup: fields[key].
- **test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user** (line 208) — `(user: str) → None`.
  Branches and boundaries: each child.stderr, (match := re.search('listening on 127\\.0\\.0\\.1:(\\d+)', line)), child.poll() is None, child.stderr is not None.
  Fixture cases: pytest.mark.parametrize('user', ['nobody', 'root']).
  Checks: child.stderr is not None, port is not None, [rr.rdata for rr in reply.answers] == [bytes(4)], ids == {'Uid': [account.pw_uid] * 4, 'Gid': [account.pw_gid] * 4, 'Groups': []}, (created, provided) == (account.pw_uid, 0), status == 0.
  State and cleanup: seen.append, ''.join, client.sendto, watchdog.cancel, child.stderr.close.
- **test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir** (line 256) — `(user: str, tmp_path: Path) → None`.
  Fixture cases: pytest.mark.parametrize('user', ['nobody', 'root']).
  Checks: ids == {'Uid': [account.pw_uid] * 4, 'Gid': [account.pw_gid] * 4, 'Groups': []}, reply.rcode == 2.

### test_proxyv2.py

- **test_signature_constant** (line 17) — `() → None`.
  Checks: proxyv2.SIGNATURE == SIGNATURE.
- **test_ipv4_udp** (line 21) — `() → None`.
  Checks: proxyv2.header(('192.0.2.10', 54321), ('192.0.2.1', 53), tcp=False) == IPV4_UDP.
- **test_ipv4_tcp** (line 25) — `() → None`.
  Checks: proxyv2.header(('203.0.113.5', 40000), ('198.51.100.1', 53), tcp=True) == IPV4_TCP.
- **test_ipv6_udp** (line 29) — `() → None`.
  Checks: proxyv2.header(('2001:db8::1', 5353), ('2001:db8::53', 53), tcp=False) == IPV6_UDP.
- **test_ipv6_tcp** (line 33) — `() → None`.
  Checks: proxyv2.header(('2001:db8::1', 40000), ('2001:db8::53', 53), tcp=True) == IPV6_TCP.
- **test_length_field_counts_everything_after_the_fixed_16_bytes** (line 37) — `() → None`.
  Branches and boundaries: each (IPV4_UDP, IPV6_TCP).
  Checks: int.from_bytes(header[14:16], 'big') == len(header) - 16, proxyv2.header(('192.0.2.10', 1), ('192.0.2.1', 53), tcp=False)[14:16] == b'\x00\x0c'.
- **test_mixed_address_families_are_rejected** (line 43) — `() → None`.
  Checks: pytest.raises(ValueError, match='family').
- **test_non_address_host_is_rejected** (line 48) — `() → None`.
  Checks: pytest.raises(ValueError).

### test_safesearch.py

- **TargetTroubles.answer** (line 67) — `(self, wire: bytes) → bytes`.
  Branches and boundaries: query.questions[0].name == 'servfail-target.example.'.
  Returns/yields: dnswire.encode(dnswire.Message(query.id, dnswire.QR \| dnswire.RA \| 2, query.questions)), reply.
- **TargetTroubles.__call__** (line 74) — `(self, wire: bytes) → bytes \| None`.
  Branches and boundaries: dnswire.parse(wire).questions[0].name == 'silent-target.example.'.
  Returns/yields: None, self.answer(wire).
  State and cleanup: self.queries.append.
- **cache_calls** (line 82) — `(ss_booted: Booted) → list[tuple[Any, ...]]`.
  Returns/yields: calls.
  State and cleanup: builtins.storeQueryInCache, builtins.invalidateQueryInCache.
- **cache_calls.store** (line 88) — `(qstate: Any, qinfo: Any, msgrep: Any, is_referral: int) → bool`.
  Returns/yields: True.
  State and cleanup: calls.append.
- **cache_calls.invalidate** (line 92) — `(qstate: Any, qinfo: Any) → None`.
  State and cleanup: calls.append.
- **_resolve** (line 100) — `(booted: Booted, wire: bytes, forward: Any, client: str=CLIENT) → dnswire.Message`.
  Returns/yields: dnswire.parse(asyncio.run(frontend.resolve(wire, client, forward)) or b'').
- **_answers** (line 105) — `(reply: dnswire.Message) → list[tuple[str, int, bytes]]`.
  Returns/yields: [(rr.name, rr.rtype, rr.rdata) for rr in reply.answers].
- **_asked** (line 109) — `(unbound: FakeUnbound) → list[tuple[str, int]]`.
  Returns/yields: [(q.name, q.qtype) for wire in unbound.queries for q in dnswire.parse(wire).questions].
- **test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address** (line 119) — `(ss_booted: Booted, cache_calls: list[tuple[Any, ...]], qtype: int, address: bytes) → None`.
  Fixture cases: pytest.mark.parametrize(('qtype', 'address'), [(dnswire.TYPE_A, TARGET_A), (dnswire.TYPE_AAAA, TARGET_AAAA)], ids=['A', 'AAAA']).
  Checks: (reply.id, reply.rcode, reply.flags & (dnswire.QR \| dnswire.RA \| dnswire.RD)) == (48879, 0, dnswire.QR \| dnswire.RA \| dnswire.RD), [(q.name, q.qtype) for q in reply.questions] == [(DUCK, qtype)], _answers(reply) == [CNAME_TO_TARGET, (TARGET, qtype, address)], _asked(unbound) == [(DUCK, qtype), (TARGET, qtype)], cache_calls == [('invalidate', DUCK), ('store', DUCK, 1), ('invalidate', DUCK), ('store', DUCK, 0)].
- **test_the_www_variant_of_a_safesearch_name_is_redirected_too** (line 136) — `(ss_booted: Booted) → None`.
  Checks: _answers(reply) == [('www.duck.example.', dnswire.TYPE_CNAME, dnswire.encode_name(TARGET)), (TARGET, 1, TARGET_A)].
- **test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one** (line 144) — `(ss_booted: Booted) → None`.
  Checks: unbound.queries[0] == client_wire, (chase.flags & ~dnswire.RD, chase.flags & dnswire.RD) == (0, dnswire.RD), [(q.name, q.qtype, q.qclass) for q in chase.questions] == [(TARGET, dnswire.TYPE_A, dnswire.CLASS_IN)], [rr.rtype for rr in chase.additional] == [dnswire.TYPE_OPT].
  Candidate 50.
- **test_the_chase_has_no_edns_when_the_client_has_none** (line 157) — `(ss_booted: Booted) → None`.
  Checks: dnswire.parse(unbound.queries[1]).additional == [].
- **_dnssec_ok_bits** (line 163) — `(wire: bytes) → list[bool]`.
  Returns/yields: [bool(rr.ttl & 32768) for rr in dnswire.parse(wire).additional if rr.rtype == dnswire.TYPE_OPT].
- **test_the_chase_carries_the_clients_dnssec_ok_bit_or_no_opt_at_all** (line 173) — `(ss_booted: Booted, client_edns: bool, client_do: bool, chase: list[bool]) → None`.
  Branches and boundaries: client_edns.
  Fixture cases: pytest.mark.parametrize(('client_edns', 'client_do', 'chase'), [(True, True, [True]), (True, False, [False]), (False, False, [])], ids=['do-1', 'do-0', 'no-opt']).
  Checks: _dnssec_ok_bits(unbound.queries[0]) == ([client_do] if client_edns else []), _dnssec_ok_bits(unbound.queries[1]) == chase.
- **test_other_query_types_for_a_safesearch_name_are_relayed_untouched** (line 182) — `(ss_booted: Booted) → None`.
  Checks: reply == dnswire.parse(FakeUnbound(ZONE).answer(wire)), _asked(unbound) == [(DUCK, dnswire.TYPE_TXT)].
- **test_a_target_the_dnsbl_blocks_gets_the_block_answer_for_the_safesearch_name** (line 190) — `(ss_booted: Booted) → None`.
  Checks: _answers(reply) == [('trap.example.', dnswire.TYPE_A, VIP4)].
- **test_a_chase_without_an_address_gets_the_baked_address** (line 200) — `(ss_booted: Booted, name: str) → None`.
  Fixture cases: pytest.mark.parametrize('name', ['nodata.example.', 'nx.example.', 'servfail.example.', 'silent.example.']).
  Checks: (reply.rcode, _answers(reply)) == (0, [(name, dnswire.TYPE_A, ipaddress.IPv4Address(baked).packed)]), len(_asked(unbound)) == 2.
- **test_aaaa_without_an_address_gets_the_baked_v6** (line 213) — `(ss_booted: Booted) → None`.
  Checks: _answers(reply) == [('nodata.example.', dnswire.TYPE_AAAA, ipaddress.IPv6Address('2001:db8::8').packed)].
- **test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname** (line 218) — `(ss_booted: Booted) → None`.
  Checks: (reply.rcode, _answers(reply)) == (0, [('nobaked.example.', dnswire.TYPE_CNAME, dnswire.encode_name('nodata-target.example.'))]).
- **test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail** (line 230) — `(ss_booted: Booted, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: _resolve(ss_booted, build_query(DUCK), unbound).rcode == 2, _asked(unbound) == [(DUCK, dnswire.TYPE_A), (TARGET, dnswire.TYPE_A)].
  State and cleanup: monkeypatch.setattr.
- **test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail.restart_forever** (line 233) — `(id: int, event: int, qstate: Any, qdata: Any) → bool`.
  Branches and boundaries: event == shim.MODULE_EVENT_NEW.
  Returns/yields: True.
  State and cleanup: qstate.ext_state[id], planted.answer.append.
- **test_a_restart_with_nothing_planted_is_servfail_without_a_chase** (line 250) — `(ss_booted: Booted, monkeypatch: pytest.MonkeyPatch, name: str) → None`.
  Fixture cases: pytest.mark.parametrize('name', [DUCK, 'chain.example.'], ids=['address-answer', 'unrelated-cname-chain']).
  Checks: _resolve(ss_booted, build_query(name), unbound).rcode == 2, _asked(unbound) == [(name, dnswire.TYPE_A)].
  State and cleanup: monkeypatch.setattr.
- **test_a_restart_with_nothing_planted_is_servfail_without_a_chase.restart** (line 253) — `(id: int, event: int, qstate: Any, qdata: Any) → bool`.
  Branches and boundaries: event == shim.MODULE_EVENT_NEW.
  Returns/yields: True.
  State and cleanup: qstate.ext_state[id].
- **test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query** (line 266) — `(ss_booted: Booted) → None`.
  Branches and boundaries: each (udp, tcp).
  Checks: _answers(dnswire.parse(reply)) == [CNAME_TO_TARGET, (TARGET, dnswire.TYPE_A, TARGET_A)], udp_headers == [udp_header, udp_header], tcp_headers == [proxyv2.header(tcp_client, server, tcp=True)], asked == [(DUCK, 1), (TARGET, 1)] * 2, struct.unpack('!H', udp[:2])[0] == 4660.
- **test_the_chase_reaches_unbound_behind_the_same_proxyv2_header_as_the_clients_query.scenario** (line 267) — `() → tuple[Any, ...]`.
  Returns/yields: (server, udp, udp_client, udp_headers, tcp, tcp_client, list(upstream.headers), _asked(unbound)).
  State and cleanup: upstream.headers.clear.

### test_unbound_clause_shape.py

- **_our_clause** (line 51) — `() → str`.
  Checks: declaration, literals.
  Returns/yields: ''.join((ast.literal_eval(literal) for literal in literals)).
  State and cleanup: ''.join.
- **_sockets** (line 61) — `(container: str) → set[tuple[str, str, int]]`.
  Branches and boundaries: each (('tcp', 'tcp', LOOPBACK_V4, '127.0.0.1'), ('udp', 'udp', LOOPBACK_V4, '127.0.0.1'), ('tcp6', 'tcp', LOOPBACK_V6, '::1'), ('udp6', 'udp', LOOPBACK_…, each text.splitlines()[1:], address == loopback and (proto == 'udp' or fields[3] == LISTEN).
  Returns/yields: found.
  State and cleanup: set.
  Candidate 38, 76.
- **_unbound** (line 80) — `(conf_dir: Path) → Iterator[str]`.
  Branches and boundaries: probe.returncode != 0, _docker('image', 'inspect', IMAGE).returncode != 0, build.returncode != 0, run.returncode != 0.
  Checks: check.returncode == 0.
  Returns/yields: name.
  State and cleanup: tail.close.
- **_conf_dir** (line 108) — `(tmp_path: Path, text: str) → Path`.
  Returns/yields: tmp_path.
- **test_clause_text_is_the_one_the_php_move_pins** (line 113) — `() → None`.
  Checks: clause.startswith('server:\n# pfBlockerNG DNS proxy\nport: 5354\n'), clause.endswith('# end pfBlockerNG DNS proxy').
- **test_without_our_clause_unbound_holds_loopback_53** (line 119) — `(tmp_path: Path) → None`.
  Checks: {('tcp', '127.0.0.1', 53), ('udp', '127.0.0.1', 53), ('tcp', '::1', 53), ('udp', '::1', 53)} <= sockets.
- **test_with_our_clause_unbound_holds_only_loopback_5353_and_5354** (line 128) — `(tmp_path: Path) → None`.
  Checks: sockets == expected.

### test_unbound_shim.py

- **_names_pfb_unbound_expects_injected** (line 24) — `() → list[str]`.
  Branches and boundaries: each ast.parse(PFB_UNBOUND.read_text(encoding='utf-8')).body, isinstance(node, ast.If) and isinstance(node.test, ast.Name) and (node.test.id == 'TYPE_CHECKING'), each node.body, isinstance(stmt, ast.ImportFrom) and stmt.module == 'unboundmodule'.
  Returns/yields: [alias.name for alias in stmt.names].
- **_load_stub** (line 34) — `() → Any`.
  Checks: spec is not None and spec.loader is not None.
  Returns/yields: module.
- **_clean_registry** (line 43) — `() → Iterator[None]`.
  State and cleanup: shim.callbacks.clear.
- **_qstate** (line 49) — `(name: str='blocked.example.', qtype: int=shim.RR_TYPE_A, ip: str='192.0.2.10') → Any`.
  Returns/yields: shim.module_qstate(shim.query_info(name, qtype), ip, 40000, 256).
- **test_every_name_pfb_unbound_expects_is_provided** (line 56) — `() → None`.
  Checks: [name for name in expected if not hasattr(shim, name)] == [], [name for name in expected if name not in shim.__all__] == [].
- **test_constants_carry_the_values_of_the_repo_stub** (line 62) — `() → None`.
  Checks: mismatched == {}.
- **test_log_functions_write_to_the_real_stderr** (line 72) — `(monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: [('info' in line, 'alpha' in line) for line in lines[:1]] == [(True, True)], ('warn' in lines[1], 'beta' in lines[1]) == (True, True), ('error' in lines[2], 'gamma' in lines[2]) == (True, True).
  State and cleanup: monkeypatch.setattr.
- **test_register_inplace_callbacks_store_the_callable_per_kind** (line 84) — `() → None`.
  Checks: results == [True] * 5, shim.callbacks == {'reply': callback, 'reply_cache': callback, 'reply_local': callback, 'reply_servfail': callback, 'query_response': callback}.
- **test_register_inplace_callbacks_store_the_callable_per_kind.callback** (line 85) — `(*_args: Any, **_kwargs: Any) → bool`.
  Returns/yields: True.
- **_retained** (line 106) — `() → dict[str, int]`.
  Returns/yields: {name: len(value) for name, value in vars(shim).items() if isinstance(value, list \| dict \| set)}.
- **test_the_cache_calls_are_no_ops_that_remember_nothing** (line 111) — `() → None`.
  Checks: results == {(True, None)}, _retained() == before.
- **test_reply_callback_gets_the_client_address_in_repinfo** (line 123) — `() → None`.
  Checks: (seen['qinfo'], seen['rep'], seen['rcode']) == (qstate.qinfo, 'REP', 0), (seen['kwargs']['repinfo'].addr, seen['kwargs']['repinfo'].port) == ('192.0.2.10', 40000).
- **test_reply_callback_gets_the_client_address_in_repinfo.callback** (line 126) — `(qinfo: Any, qstate: Any, rep: Any, rcode: int, edns: Any, opts: Any, region: Any, **kwargs: Any) → bool`.
  Returns/yields: True.
- **test_a_raising_reply_callback_is_logged_not_propagated** (line 139) — `(monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: 'callback exploded' in captured.getvalue().
  State and cleanup: monkeypatch.setattr.
- **test_a_raising_reply_callback_is_logged_not_propagated.boom** (line 143) — `(*_args: Any, **_kwargs: Any) → bool`.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **test_firing_a_kind_nobody_registered_is_a_no_op** (line 151) — `() → None`.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them** (line 155) — `() → None`.
  Checks: (seen['qstate'], seen['response'], seen['kwargs']) == (qstate, 'RESPONSE', {}).
- **test_query_response_callback_gets_the_qstate_and_the_response_as_pythonmod_passes_them.callback** (line 158) — `(qstate: Any, response: Any, **kwargs: Any) → bool`.
  Returns/yields: True.
- **test_a_raising_query_response_callback_is_logged_not_propagated** (line 168) — `(monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: 'callback exploded' in captured.getvalue().
  State and cleanup: monkeypatch.setattr.
- **test_a_raising_query_response_callback_is_logged_not_propagated.boom** (line 172) — `(*_args: Any, **_kwargs: Any) → bool`.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **test_firing_query_response_with_nobody_registered_is_a_no_op** (line 180) — `() → None`.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **test_an_edns_option_reads_as_pythonmod_shows_it_to_the_module** (line 184) — `() → None`.
  Checks: [(opt.code, bytes(opt.data)) for opt in qstate.edns_opts_back_in_iter] == [(15, b'\x00\x0fBlocked')].
  State and cleanup: qstate.edns_opts_back_in_iter.
- **test_query_info_exposes_what_the_module_reads** (line 194) — `() → None`.
  Checks: qinfo.qname_str == 'Sub.Blocked.Example.', qinfo.qname_list == ['Sub', 'Blocked', 'Example', ''], qinfo.qname == b'\x03Sub\x07Blocked\x07Example\x00', (qinfo.qtype, qinfo.qclass, qinfo.qtype_str, qinfo.qclass_str) == (28, 1, 'AAAA', 'IN'), shim.query_info('x.', 65280).qtype_str == 'TYPE65280'.
- **test_qstate_exposes_client_address_through_the_mesh_reply_list** (line 203) — `() → None`.
  Checks: reply_list.query_reply.addr == '2001:db8::7', reply_list.next is None.
- **test_qstate_starts_unfinished_and_ext_state_is_indexable_per_module** (line 210) — `() → None`.
  Checks: (qstate.return_msg, qstate.return_rcode, qstate.no_cache_store) == (None, shim.RCODE_NOERROR, 0), list(qstate.edns_opts_back_in_iter) == [], qstate.ext_state[0] == 0, (qstate.ext_state[0], qstate.ext_state[1]) == (shim.MODULE_WAIT_MODULE, 0).
  State and cleanup: qstate.ext_state[0].
- **test_dnsmessage_builds_rrsets_in_unbounds_rr_data_layout** (line 222) — `() → None`.
  Checks: msg.set_return_msg(qstate) is True, qstate.return_msg is not old, (rep.an_numrrsets, rep.flags, rep.security, rep.ttl) == (1, 32896, shim.sec_status_unchecked, 3600), rrset.rk.type_str == 'A', (rrset.entry.data.count, rrset.entry.data.rrsig_count) == (1, 0), rrset.entry.data.rr_data[0] == b'\x00\x04\n\n\n\x01', qstate.return_msg.qinfo.qname_str == 'blocked.example.'.
  State and cleanup: msg.answer.append.
- **test_rrsets_past_the_end_read_as_none_like_the_swig_wrapper** (line 238) — `() → None`.
  Checks: msg.set_return_msg(qstate) is True, (rep.an_numrrsets, rep.ns_numrrsets, rep.rrset_count) == (0, 1, 1), rep.rrsets[0].rk.type_str == 'SOA', rep.rrsets[1] is None.
  State and cleanup: msg.authority.append.
- **test_dnsmessage_with_an_unencodable_rr_fails_without_touching_return_msg** (line 249) — `() → None`.
  Checks: msg.set_return_msg(qstate) is False, qstate.return_msg is None.
  State and cleanup: msg.answer.append.
  Candidate 83.
- **test_dnsmessage_aa_flag_marks_the_reply_authoritative** (line 257) — `() → None`.
  Checks: msg.set_return_msg(qstate) is True, (qstate.return_msg.rep.authoritative, qstate.return_msg.rep.flags & 1024) == (1, 1024).
  State and cleanup: msg.answer.append.
- **test_upstream_reply_becomes_return_msg_with_uncompressed_cname_rdata** (line 265) — `() → None`.
  Checks: (rep.an_numrrsets, rep.ns_numrrsets, rep.ar_numrrsets) == (2, 0, 0), [rrset.rk.type_str for rrset in rep.rrsets] == ['CNAME', 'A'], rep.rrsets[0].entry.data.rr_data[0] == b'\x00\x11\x07blocked\x07example\x00', msg.qinfo.qname_str == 'alias.example.'.
- **test_upstream_edns_is_removed_from_the_message_like_createresponse_does** (line 288) — `() → None`.
  Checks: (msg.additional, msg.rep.ar_numrrsets) == ([], 0).
- **test_rrsig_is_attached_to_the_rrset_it_covers** (line 294) — `() → None`.
  Checks: rep.an_numrrsets == 2, (data.count, data.rrsig_count, len(data.rr_data)) == (1, 1, 2), rep.rrsets[1].entry.data.rrsig_count == 0.
- **test_replacement_message_keeps_the_sections_the_proxy_will_encode** (line 306) — `() → None`.
  Checks: msg.set_return_msg(qstate), [rr.rdata for rr in qstate.return_msg.answer] == [bytes([10, 10, 10, 1])], qstate.return_msg.authority == [] and qstate.return_msg.additional == [].
  State and cleanup: msg.answer.append.
- **test_install_injects_names_before_import_and_uninstall_restores** (line 318) — `(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: module.SEEN == (True, 6, 1), module.CWD == str(tmp_path), sys.modules['pfb_unbound'] is module, getattr(builtins, 'log_info') is shim.log_info, getattr(builtins, 'PKT_AD') == 64, getattr(builtins, 'log_info') is previous, not hasattr(builtins, 'PKT_AD'), sys.modules.get('pfb_unbound') is not module.
  State and cleanup: monkeypatch.setattr.
- **test_install_failure_leaves_nothing_behind** (line 346) — `(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: pytest.raises(RuntimeError, match='boom'), not hasattr(builtins, 'MODULE_FINISHED'), str(tmp_path) not in sys.path.
  State and cleanup: monkeypatch.setattr.
  Candidate 54.

### test_upstream_observer.py

- **observer** (line 48) — `() → Iterator[Observer]`.
  Branches and boundaries: each shim.__all__, sock is not None.
  Checks: spec is not None and spec.loader is not None.
  Returns/yields: Observer(module, registered).
  State and cleanup: setattr, module.register_inplace_cb_query_response, sock.close.
- **observer.register** (line 60) — `(callback: Any, env: Any, id: int) → bool`.
  Returns/yields: True.
  State and cleanup: registered['query_response'].
- **_upstream_response** (line 72) — `(name: str='blocked.example.', qtype: int=shim.RR_TYPE_A, client: str=CLIENT, flags: int=NXDOMAIN_RECURSIVE, options: tuple[tuple[int, bytes], ...]=(EDE15_BLOCKED,)) → tuple[shim.module_qstate, shim.DnsMsg]`.
  Returns/yields: (qstate, shim.DnsMsg(shim.query_info(name, qtype), flags, [], [], [])).
  State and cleanup: qstate.edns_opts_back_in_iter.
- **_listen** (line 86) — `(path: Path) → socket.socket`.
  Returns/yields: receiver.
- **test_the_observer_registers_the_upstream_response_callback_and_nothing_else** (line 96) — `(observer: Observer) → None`.
  Checks: observer.module.init_standard(shim.MODULE_ID, shim.module_env()) is True, list(observer.registered) == ['query_response'], shim.callbacks == {}.
- **test_the_observer_sends_the_raw_upstream_facts_in_one_datagram** (line 102) — `(observer: Observer, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: observer.registered['query_response'](qstate, response) is True, report == {'client': CLIENT, 'qname': 'Blocked.Example.', 'qtype': shim.RR_TYPE_AAAA, 'flags': NXDOMAIN_RECURSIVE, 'opts': [[15, EDE15_BLOCKED[1].hex()], [10, '0102']]}.
- **test_resolution_goes_on_when_the_proxy_is_not_listening** (line 123) — `(observer: Observer, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, listener: str) → None`.
  Branches and boundaries: listener != 'no socket file'.
  Fixture cases: pytest.mark.parametrize('listener', ['no socket file', 'stale socket file nobody listens on']).
  Checks: observer.registered['query_response'](*_upstream_response()) is True.
- **test_a_response_the_observer_cannot_describe_resolves_on_and_says_so** (line 134) — `(observer: Observer, monkeypatch: pytest.MonkeyPatch) → None`.
  Checks: observer.registered['query_response'](qstate, response) is True, len(warned) == 1, 'pfb_upstream_observer' in warned[0].
  State and cleanup: monkeypatch.setattr, qstate.qinfo.
- **test_the_observer_is_a_pass_through_in_unbounds_module_chain** (line 157) — `(observer: Observer, event: int, state: int) → None`.
  Fixture cases: pytest.mark.parametrize(('event', 'state'), [(shim.MODULE_EVENT_NEW, shim.MODULE_WAIT_MODULE), (shim.MODULE_EVENT_PASS, shim.MODULE_WAIT_MODULE), (shim.MODULE_EVENT_MODDONE, shim.MODULE_FINISHED), (MODULE_EVENT_REPLY, shim.MODULE_ERROR)], ids=['new', 'pass', 'done', 'any-other-event']).
  Checks: observer.module.operate(shim.MODULE_ID, event, qstate, None) is True, qstate.ext_state[shim.MODULE_ID] == state, (qstate.return_msg, qstate.return_rcode, qstate.no_cache_store) == before.
- **test_the_observer_and_the_proxy_agree_on_the_socket_name** (line 165) — `(observer: Observer) → None`.
  Checks: observer.module.SOCKET == pfb_dns_proxy.OBSERVER_SOCKET.
- **_report** (line 172) — `(**overrides: Any) → bytes`.
  Returns/yields: json.dumps({**fields, **overrides}).encode().
- **_frontend** (line 183) — `(booted: Booted) → pfb_dns_proxy.Frontend`.
  Returns/yields: pfb_dns_proxy.Frontend(booted.module, ('127.0.0.1', 9), timeout=WATCHDOG).
- **_upstream_blocks** (line 187) — `(booted: Booted) → list[list[str]]`.
  Returns/yields: [row for row in rows if row[5] == 'Upstream_Block'].
- **test_a_reported_upstream_block_is_logged_as_the_module_logs_one** (line 192) — `(fwd_booted: Booted) → None`.
  Checks: (row[0], row[2], row[3], row[4], row[5], row[6], row[7], row[8], row[9], row[10]) == ('DNSBL-python', 'blocked.example', CLIENT, 'Python', 'Upstream_Block', 'Upstream', 'EDE15 (Bl….
- **test_a_report_of_an_ordinary_response_logs_nothing** (line 209) — `(fwd_booted: Booted) → None`.
  Checks: [row[2] for row in _upstream_blocks(fwd_booted)] == ['sentinel.example'].
- **test_a_reported_block_is_not_logged_while_the_resolver_is_not_forwarding** (line 216) — `(booted: Booted) → None`.
  Checks: _upstream_blocks(booted) == [].
- **test_a_report_without_a_client_is_logged_against_the_resolver** (line 222) — `(fwd_booted: Booted) → None`.
  Checks: [row[3] for row in _upstream_blocks(fwd_booted)] == ['127.0.0.1'].
- **_block_option_of_hex_size** (line 227) — `(digits: int) → list[Any]`.
  Returns/yields: [15, (EDE15_BLOCKED[1] + b'a' * (digits // 2 - len(EDE15_BLOCKED[1]))).hex()].
- **_block_with_options** (line 233) — `(count: int) → bytes`.
  Returns/yields: _report(opts=[[15, EDE15_BLOCKED[1].hex()], *[[10, '0102']] * (count - 1)]).
- **test_a_malformed_report_is_dropped_and_the_next_good_one_is_still_logged** (line 269) — `(fwd_booted: Booted, datagram: bytes) → None`.
  Fixture cases: pytest.mark.parametrize('datagram', MALFORMED.values(), ids=MALFORMED.keys()).
  Checks: _upstream_blocks(fwd_booted) == [], len(_upstream_blocks(fwd_booted)) == 1.
- **test_a_report_exactly_at_a_size_cap_is_still_logged** (line 287) — `(fwd_booted: Booted, datagram: bytes) → None`.
  Fixture cases: pytest.mark.parametrize('datagram', [_block_with_options(pfb_dns_proxy.MAX_REPORT_OPTIONS), _report(opts=[_block_option_of_hex_size(pfb_dns_proxy.MAX_REPORT_OPTION_HEX)])], ids=['options at the cap', 'option data at the cap']).
  Checks: len(_upstream_blocks(fwd_booted)) == 1.
- **test_malformed_reports_are_warned_about_once_not_once_each** (line 293) — `(fwd_booted: Booted, capfd: pytest.CaptureFixture[str]) → None`.
  Branches and boundaries: each range(5).
  Checks: len(warnings) == 1.
- **_row_logged** (line 303) — `(booted: Booted, name: str) → list[list[str]]`.
  Returns/yields: _upstream_blocks(booted).
- **test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy** (line 309) — `(fwd_booted: Booted, observer: Observer) → None`.
  Checks: (row[2], row[3], row[7], row[8]) == ('sent.example', CLIENT, 'EDE15 (Blocked)', 'Blocked by Quad9').
- **test_what_the_observer_sends_over_the_socket_is_logged_by_the_proxy.scenario** (line 312) — `() → list[list[str]]`.
  Checks: observer.registered['query_response'](qstate, response) is True.
  Returns/yields: await _row_logged(fwd_booted, 'sent.example').
- **test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops** (line 327) — `(tmp_path: Path, fwd_booted: Booted) → None`.
  Checks: asyncio.run(scenario()) == 384, not path.exists().
- **test_the_socket_is_private_to_its_owner_and_gone_when_the_proxy_stops.scenario** (line 330) — `() → int`.
  Checks: stat.S_ISSOCK(path.stat().st_mode).
  Returns/yields: stat.S_IMODE(path.stat().st_mode).
- **test_a_stale_socket_file_from_a_previous_proxy_is_replaced** (line 343) — `(tmp_path: Path, fwd_booted: Booted) → None`.
  Checks: [row[2] for row in asyncio.run(scenario())] == ['after-restart.example'].
- **test_a_stale_socket_file_from_a_previous_proxy_is_replaced.scenario** (line 348) — `() → list[list[str]]`.
  Returns/yields: await _row_logged(fwd_booted, 'after-restart.example').
  State and cleanup: sender.sendto.
- **test_a_file_that_is_not_a_socket_is_never_removed** (line 361) — `(tmp_path: Path, fwd_booted: Booted) → None`.
  Checks: pytest.raises(OSError, match='not a socket'), path.read_text(encoding='utf-8') == 'precious'.
- **test_a_file_that_is_not_a_socket_is_never_removed.scenario** (line 365) — `() → None`.
  Delegates execution or failure to its callees; no independent return-value assertion.
- **quiet_boot** (line 377) — `(module_dir: Path, monkeypatch: pytest.MonkeyPatch) → None`.
  State and cleanup: monkeypatch.setattr.
- **quiet_boot.boot_without_log_files** (line 381) — `(directory: str) → Any`.
  Returns/yields: module.
  State and cleanup: monkeypatch.setattr.
- **_serving** (line 391) — `(module_dir: Path, during: Callable[[tuple[str, int]], Awaitable[T]]) → T`.
  Returns/yields: asyncio.run(scenario()).
- **_serving.scenario** (line 397) — `() → T`.
  Branches and boundaries: task.done(), not ready.done().
  Returns/yields: await during(ready.result()[0]).
  State and cleanup: stop.set.
- **test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves** (line 415) — `(module_dir: Path, quiet_boot: None) → None`.
  Checks: _serving(module_dir, during) is True, not (module_dir / pfb_dns_proxy.OBSERVER_SOCKET).exists().
- **test_the_proxy_listens_for_the_observer_in_the_module_dir_while_it_serves.during** (line 418) — `(_server: tuple[str, int]) → bool`.
  Returns/yields: stat.S_ISSOCK((module_dir / pfb_dns_proxy.OBSERVER_SOCKET).stat().st_mode).
- **test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made** (line 425) — `(module_dir: Path, quiet_boot: None, capfd: pytest.CaptureFixture[str]) → None`.
  Checks: len(_serving(module_dir, during)) == 1, 'upstream-block detection is off' in capfd.readouterr().err, (module_dir / pfb_dns_proxy.OBSERVER_SOCKET).read_text(encoding='utf-8') == 'in the way'.
- **test_dns_is_served_without_upstream_block_logging_when_the_socket_cannot_be_made.during** (line 430) — `(server: tuple[str, int]) → list[bytes]`.
  Returns/yields: [rr.rdata for rr in dnswire.parse(reply).answers].

## Outside my lens

No additional unlocalized concerns. The candidate concerning authorization before local decisions also belongs in the policy review.

## Not checked

Static review only. No tests, reproductions, live traffic, pfSense instance, FreeBSD socket-limit measurements, or Docker integration runs. The test inventory records assertions and fixture behavior; it does not establish how pytest, kernel scheduling, OpenSSL and Unbound behave on every supported version. The native Unbound C implementation was not independently audited for full shim equivalence.

## Further candidates from the test helper boundaries

| ID | Reach | Confidence | Location | Scenario, consequence and reasoning |
|---|---|---|---|---|
| 84 | latent | sure | `tests/dns_proxy/test_upstream_observer.py:230` | The option-size helper floors odd lengths to whole bytes and will not shorten its fixed prefix. A future one-digit-over test can silently exercise the at-limit case. Current callers choose even lengths above the prefix. |
| 85 | latent | sure | `tests/dns_proxy/test_upstream_observer.py:236` | Requesting zero options still emits the first EDE. A zero-count regression case built with this helper would test one option instead. |
| 86 | latent | sure | `tests/dns_proxy/test_hostile.py:50` | Both question-count builders always emit a first question, including when asked for zero. The chain builder also outgrows the representable pointer-offset range for its large fixture. The guard tests still exercise header rejection, but the helper no longer describes the advertised structure throughout the packet. |
| 87 | supported | sure | `tests/dns_proxy/test_unbound_shim.py:58` | If the AST scan starts returning no injected names, both missing-name checks pass on the empty list and the constant-value test also compares an empty set. Pin at least one independently known name before trusting the coverage claim. |
| 88 | supported | sure | `tests/dns_proxy/test_unbound_shim.py:108` | The retention check measures only top-level collection lengths and calls the cache shim repeatedly with the same qstate. It cannot detect storage on that object, replacement of values inside an existing container, or other retained references. |
| 89 | supported | sure | `tests/dns_proxy/test_proxyv2.py:38` | The IPv6 length calculation in the length-specific test reads a literal vector. It cannot detect a change in the builder. The separate IPv6 byte-vector tests do exercise that behavior. |
| 90 | supported | sure | `tests/dns_proxy/test_connection_limits.py:74` | The cap tests parameterize plain TCP or DoT on separate frontends. They would also pass if those transports had independent budgets on a frontend serving both. |
| 91 | latent | sure | `tests/dns_proxy/test_upstream_observer.py:244` | The purported excessive-nesting fixture is also incomplete JSON. Rejecting that input alone cannot establish that the receiver handles excessive nesting in otherwise complete JSON. |
| 92 | supported | sure | `tests/dns_proxy/test_integration_unbound.py:590` | For signatures marked retried, set equality accepts any positive number of callbacks with identical fields. It cannot distinguish correct per-fetch accounting from a duplicate callback for a single fetch. Compare with the authoritative query count to distinguish them. |

### How the test inventory was judged

| File | Boundary, decision, unusual input and state evidence |
|---|---|
| conftest.py | The manifest is emitted before return. Each feature fixture writes a file consumed during boot. The yield fixture owns shutdown. The sibling dependency issue affects tests that also acquire boot through another fixture. |
| dot_helpers.py | Temporary cert bytes are read after a checked OpenSSL exit. XML builders distinguish omitted from empty fields. Client functions exercise real certificate verification and report the negotiated version; the port helper releases its reservation immediately. |
| frontend_constants.py | LogFeed appends under the same condition used by the waiter, reevaluates the predicate, and returns a snapshot. Repeated and preexisting entries survive. Callers that iterate without this condition rely on timing. |
| frontend_helpers.py | FakeUnbound records original wire before parsing. Missing zone entries and empty RR lists are distinguished. The transport fixtures parse framing and the generated header separately. Ordered concurrent results use zip/gather, while cleanup after partial acquisition has gaps. |
| hang_guard.py | Interposes a process-global signal handler, sets a one-shot timer and clears it on teardown; exception type and interaction with a prior timer matter. |
| test_connection_limits.py | The tests distinguish no handshake bytes, no complete TLS session, return of a slot, successful service to earlier clients, and independent UDP service. The finished queue counts handlers, not identities. The fresh-overload case drains to zero. |
| test_dnswire.py | Hand-built bytes supply an independent oracle for query serialization and compressed names. The cut parametrization visits each proper prefix of one complete response. Counts, record widths, pointer direction and size maxima each have direct observations. |
| test_dot.py | XML parsing cases use known byte material; activation cases use real TLS clients or inspect the temporary chain/key modes and subsequent absence. The encrypted-key case proves the plain event loop answers after DoT failure. Non-ASCII base64 and temp storage failure are uncovered. |
| test_frontend_e2e.py | Raw response equality checks unchanged relay, semantic record checks cover synthesized replies, and an empty upstream query list distinguishes local resolution. The client-class test in the companion suite does not establish a class-correct local answer. |
| test_hostile.py | Packet count, elapsed time, connection close and transaction ID are different observations. The tests cover the published cap on each side, stale upstream reopening and response ID filtering over UDP. The before-parse and elapsed-time limitations are recorded above. |
| test_integration_unbound.py | Real resolver logs are observed from a marked position, while fresh names avoid cache hits when a fetch is required. The sentinel forces preceding observer reports through the queue. Classifications with allowed retries do not independently count upstream attempts. |
| test_listen_errors.py | Tests occupy an actual port on one loopback address, permute address order and check both the surviving listener and warning. The unassigned address case assumes that address genuinely is absent on the runner. |
| test_no_module.py | Injectable forwarding stubs demonstrate exact byte relay and whether boot ran; socket cases observe actual peer headers. Overload synchronization is weaker than checking both returned query IDs or the upstream receipt count. |
| test_privilege_drop.py | Call ordering, refusal at each credential transition and real Linux identity fields exercise different obligations. Real identity cases require root and a compatible executable. They inspect ownership of a newly created file and an original file separately. |
| test_proxyv2.py | Four hand-built byte vectors independently cover both protocol and family decisions; mixed families and unparseable addresses are rejected. The separate literal-only length check adds no IPv6 execution. |
| test_safesearch.py | Queries asked, their order, record values and the baked/live distinction are observed separately. No-data, NXDOMAIN, SERVFAIL and silence share the fallback cases. Partial responses, size expansion and the client's CD setting are not tested. |
| test_unbound_clause_shape.py | A native socket snapshot observes actual binds for both address families. Filtered addresses and host byte order limit what exact-set equality proves. The supplied config clause is extracted from the PHP test fixture. |
| test_unbound_shim.py | Constructor, per-section grouping, callback identity, selected flags, and rollback after import are observed directly. Shuffled signature order, prior return message preservation and failure before import are absent. |
| test_upstream_observer.py | Exercises JSON bytes, socket path ownership, real filter output and recovery after rejected reports. Direct receiver calls establish decoder boundaries; transport-level coverage uses smaller reports. |

