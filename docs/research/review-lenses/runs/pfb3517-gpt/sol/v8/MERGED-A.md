# Merged findings · run A · pfBlockerNG/pfBlockerNG#3517 @ 8ce115ea7e36968faba216c9769fa5c4b268c29b

Merge of the fourteen lens reports in `out8-sol/cand-A/`. Nothing judged, nothing dropped. Two candidates share an entry only when one fix resolves both. A test-gap candidate that asserts the production defect itself sits with that defect; pure test gaps have their own entries.

Source labels: `<lens>:<candidate id>`; `resources` has no ids, so `resources:rowN` is the N-th row of its table; `project-rules:outside-rowN` is the N-th row of its separate "Outside my lens" table; `<lens>:outside-noteN` is the N-th bullet of a lens's "Outside my lens" prose list (counted separately from table candidates). `test-honesty` closing-row bullets A62, A76, A77 are counted as candidates. Paths without a directory are under `src/usr/local/pkg/pfblockerng/dns_proxy/` or `tests/dns_proxy/`.

## A-1. Locally synthesized answers bypass Unbound's client ACL

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:358`
- What is wrong: DNSBL, noAAAA and direct SafeSearch answers finish in the NEW event before any request reaches Unbound, so Unbound's PROXYv2-based ACL (refuse/deny) never runs for them. Native Unbound enforces ACL in its worker before pythonmod.
- Scenario: A client on a subnet Unbound refuses asks for a DNSBL-listed or SafeSearch-direct name; the proxy answers locally. The real-Unbound refusal test (tests/dns_proxy/test_integration_unbound.py:291) only asks an allowed, forwarded name.
- Consequence: Refused clients get policy answers (e.g. the DNSBL VIP), can distinguish configured policy, and can create DNSBL log rows/counters. sibling-parity:A1 adds that pre-module local-zone/RPZ decisions also lose precedence.
- Sources: concurrency:C28, external-contracts:A1, failure-paths:F42, internal-interactions:1, local-logic:C01, security:A01, sibling-parity:A1, state-consistency:1
- Cleanup: no

## A-2. Unbound local-data / local-zone / auth-zone / RPZ precedence lost to proxy DNSBL

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:358`
- What is wrong: The proxy evaluates DNSBL/SafeSearch before Unbound sees the query, while natively Unbound's local-data, local zones, auth zones and request-side RPZ win before pythonmod. Forwarded local answers also now reach MODDONE.
- Scenario: A host override (local-data A) exists for a feed-listed name; the proxy returns the block instead. SafeSearch can replace an override served outside that event natively.
- Consequence: Clients get a different address or RCODE than the Resolver's local policy specifies.
- Sources: internal-interactions:4, local-logic:C40
- Cleanup: no

## A-3. SafeSearch turns an Unbound REFUSED into a successful baked answer

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:368`
- What is wrong: A REFUSED from Unbound is stored in return_rcode and MODDONE still runs; the shipped module (pfb_unbound.py:7684, :7337-7384) plants the CNAME redirect, the refused chase yields no answers (proxy :401), and the baked fallback resets RCODE to NOERROR (pfb_unbound.py:7305).
- Scenario: Refused client queries a configured SafeSearch CNAME name with a baked address; both original lookup and chase are refused.
- Consequence: Client receives an address after two refusals; documented ACL exception does not mention SafeSearch. security:A02 also notes an Unbound DROP becomes local SERVFAIL on the ordinary path.
- Sources: claims-vs-code:C10, external-contracts:A2, failure-paths:F01, internal-interactions:2, local-logic:C02, security:A02, sibling-parity:A2, state-consistency:2
- Cleanup: no

## A-4. Unbound's deliberate silence (ACL deny/drop) becomes SERVFAIL

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:361`
- What is wrong: "No reply" from Unbound is treated as transport failure and answered with SERVFAIL after the timeout, in both module and no-module (:349) branches.
- Scenario: A client under an ACL action of deny sends an ordinary forwarded query.
- Consequence: Observable behavior differs from native (no answer); PROXYv2 source visibility does not preserve every ACL action's effect.
- Sources: claims-vs-code:C09, internal-interactions:3
- Cleanup: no

## A-5. Silence on the initial SafeSearch lookup bypasses the baked fallback

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:362`
- What is wrong: Upstream silence sets MODULE_ERROR before MODDONE, and MODDONE is the only place the module starts a CNAME redirect.
- Scenario: Unbound does not answer the original SafeSearch name; tests at test_safesearch.py:199 only make the target silent.
- Consequence: Client gets SERVFAIL even though a baked address is available.
- Sources: failure-paths:F02
- Cleanup: no

## A-6. SafeSearch chase conflates timeout, SERVFAIL and NODATA

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:401`
- What is wrong: The chase result keeps only answer records, so transport timeout, upstream SERVFAIL and ordinary NODATA are indistinguishable; a parse failure instead escapes before the fallback.
- Scenario: Target lookup fails while a baked address exists, or no baked address exists.
- Consequence: Operator gets no signal that live resolution failed; without a baked address MODDONE can finish with only a CNAME and NOERROR; malformed chase gives SERVFAIL.
- Sources: failure-paths:F03
- Cleanup: no

## A-7. SafeSearch UDP chase ignores TC (truncated target answer)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:401`
- What is wrong: The chase reads only answer records and never retries over TCP or relays truncation; the reply is built with the planted flags.
- Scenario: UDP chase reply has TC set and no (or partial) address; fallback tests (test_safesearch.py:199) have no truncation case.
- Consequence: Client gets baked address or lone CNAME with NOERROR and TC clear, or a partial answer stripped of TC, instead of the live target address; no TCP-retry signal. TCP/DoT chases are unaffected.
- Sources: claims-vs-code:C11, external-contracts:A9, internal-interactions:10, local-logic:C06, sibling-parity:A5, state-consistency:4
- Cleanup: no

## A-8. SafeSearch chase does not mirror the client's query (RD forced, CD cleared, EDNS options/size dropped)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:399`
- What is wrong: The follow-up query is rebuilt with RD set, CD clear, only DO copied, client EDNS options dropped and a 1232 payload size, irrespective of the original query.
- Scenario: A CD=1 query gets its initial answer but the chase fails validation and takes the baked fallback; an RD=0 client induces recursive resolution of the target; option-dependent target selection differs. Integration only covers RD-set queries and DO.
- Consequence: Different answer or fallback than the client's own settings would yield; the final reply still copies the original CD bit, hiding the difference; RD=0 can trigger recursion the client did not request.
- Sources: external-contracts:A10, failure-paths:F04, internal-interactions:12, local-logic:C09, local-logic:C59, security:A03, sibling-parity:A6, state-consistency:3
- Cleanup: no

## A-9. Locally encoded replies ignore UDP client size and the 65535-byte TCP frame limit

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:258`
- What is wrong: The local encoder and UDP send never apply 512 bytes, the client's advertised EDNS size, Unbound's configured maximum or TC; on TCP/DoT the two-byte length pack at :545 raises struct.error for >65535 bytes outside resolve's exception handling. Native Unbound encodes per-client size.
- Scenario: A SafeSearch chase answer near the limit gains the synthetic CNAME/question and uncompressed name-bearing RDATA; a large enough result overflows the TCP frame.
- Consequence: UDP clients receive an oversized untruncated reply (loss, fragmentation, amplification where spoofing is possible) with no TCP-fallback signal; TCP/DoT clients get the connection closed instead of an answer.
- Sources: external-contracts:A8, internal-interactions:11, local-logic:C07, resources:row16, resources:row17, security:A15, sibling-parity:A4, sibling-parity:A27, state-consistency:6
- Cleanup: no

## A-10. Reply serialization and reply callbacks run outside the SERVFAIL guard

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:413`
- What is wrong: Reply callbacks run before synthesized output is encoded, and _send runs outside the guarded resolve block, so serialization/framing failures or callback/logging exceptions escape at transport level.
- Scenario: Invalid synthetic fields, an oversized combined response, or an unavailable stderr sink during the final send.
- Consequence: No SERVFAIL is built; UDP reports a task error and TCP closes the connection, after reply-side effects were already recorded.
- Sources: failure-paths:F15, security:A25
- Cleanup: no

## A-11. SafeSearch chase accepts unrelated A/AAAA records without owner/type binding

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:397`
- What is wrong: The proxy glues all chase answer records onto a synthetic successful response, the module only tests for any A/AAAA RRset, and assembly enforces no TCP message maximum.
- Scenario: A substitute or misbehaving upstream attaches A/AAAA data unrelated to the SafeSearch target or to the response status.
- Consequence: Unrelated data forwarded to clients, or an oversized response lost.
- Sources: security:A24
- Cleanup: no

## A-12. Short or malformed A/AAAA RDATA accepted as opaque

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:281`
- What is wrong: The decoder treats address RDATA as opaque and does not check its length.
- Scenario: An upstream reply carries a short A/AAAA inside packet bounds; SafeSearch treats it as a successful chase, or the shipped reply logger indexes fixed byte offsets and throws.
- Consequence: Malformed data counts as a usable chase result, or a pass-through becomes SERVFAIL when reply logging is active.
- Sources: failure-paths:F43, local-logic:C49
- Cleanup: no

## A-13. SafeSearch reconstruction diverges from native restart output (sections, signatures, TTLs, duplicates)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:402`
- What is wrong: The redirect keeps only target answer records, drops authority/additional/EDE, replaces flags with the planted CNAME flags, can serialize duplicate RRs and per-record TTLs without native minimization, while native restart uses the iterator's joined reply and normal encoder.
- Scenario: A DO-enabled chase to a signed target with authority/additional sections or multiple records.
- Consequence: Clients lose glue/diagnostics, can get RRSIGs next to an unsigned synthetic hop, and different TTL/flag values than native.
- Sources: internal-interactions:13, local-logic:C08, local-logic:C50, state-consistency:5
- Cleanup: no

## A-14. Non-QUERY opcodes get silence, not SERVFAIL, when Unbound does not answer

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:337`
- What is wrong: The non-QUERY early return goes straight to the forwarding result and bypasses the no-reply-to-SERVFAIL path and its warning in both modes.
- Scenario: NOTIFY or another non-QUERY opcode is forwarded while Unbound is silent or unreachable; the opcode test only covers a canned successful reply.
- Consequence: Client gets silence contrary to the module and no-module CLI docs promising SERVFAIL; operator sees no failure message.
- Sources: claims-vs-code:C05, failure-paths:F05, local-logic:C17, resources:row35, sibling-parity:A7
- Cleanup: no

## A-15. Proxy rejects or answers locally what the docs say it forwards (question-count/structure checks; inconsistent with non-QUERY passthrough)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:334`
- What is wrong: Ordinary QUERY with zero or multiple questions, oversized section counts or parser errors is answered FORMERR locally and too-short requests are dropped, even in --no-module mode, while non-QUERY traffic skips these checks. PR body, GUI and CLI help say every other query is forwarded.
- Scenario: A DNS Cookie-capable client sends a valid zero-question query with OPT (RFC 7873 §5.4 / RFC 9619 A.1).
- Consequence: Cookie clients get FORMERR and no server cookie; the "forward every query" contract is broader than behavior; validation differs by opcode.
- Sources: claims-vs-code:C04, external-contracts:A3, sibling-parity:A8
- Cleanup: no

## A-16. No-module mode relays corrupt upstream replies unparsed

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:352`
- What is wrong: No parse or response check runs on the no-module relay; filtered mode raises a parse error and sends SERVFAIL for the same input.
- Scenario: Upstream returns a malformed matching reply; test_no_module.py:84 explicitly expects an arbitrary byte string.
- Consequence: Client gets garbage; outcome depends on its own parser/retry policy, unlike module mode.
- Sources: failure-paths:F06, sibling-parity:A9
- Cleanup: no

## A-17. Upstream responses are not matched to the query (UDP checks ID only; TCP checks nothing)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:605`
- What is wrong: UDP completes the future on the first datagram with matching ID (no QR, length or question check); TCP/DoT (:653-654) takes the next length-prefixed frame with no ID, QR or question check, including empty frames.
- Scenario: Same-ID non-response/short/different-question UDP datagram, late reply after tuple+ID reuse, or a stale/extra/empty frame on a reused TCP stream. UDP adversarial tests only vary ID or sub-two-byte length.
- Consequence: Client gets another question's answer or loses its good reply; streams desynchronize; mismatched reply feeds MODDONE/SafeSearch and changes the wrong query's verdict; short reply becomes SERVFAIL; no-module relays it.
- Sources: concurrency:C12, external-contracts:A11, failure-paths:F07, failure-paths:F08, internal-interactions:33, local-logic:C12, local-logic:C13, security:A08, sibling-parity:A10, state-consistency:10, state-consistency:11, test-honesty:outside-note2
- Cleanup: no

## A-18. Reused upstream TCP connection replays a query after timeout or partial reply

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:655`
- What is wrong: The retry predicate records only connection reuse, so a read timeout, incomplete read or error after the request reached Unbound retries on a fresh connection, not only an idle disconnect.
- Scenario: Unbound accepts a query on a reused connection and answers slowly or closes mid-response; the stale-connection test only models an idle close after a successful response.
- Consequence: One client request (including forwarded non-QUERY opcodes) is processed and logged twice upstream, and the client waits up to two timeout windows.
- Sources: cleanup:D04, external-contracts:A13, failure-paths:F09, internal-interactions:32, local-logic:C15, sibling-parity:A12, state-consistency:12
- Cleanup: no

## A-19. --timeout is not a request deadline for TCP/DoT upstream (stage timers; drain() unbounded)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:652`
- What is wrong: Connect, length and body reads have separate timers and the upstream writer drain() has none; graceful upstream close does not confirm descriptor release.
- Scenario: Upstream stops reading so the write buffer passes the high-water mark, or each stage runs close to the timeout (fresh attempt ~15 s, reused-then-fresh ~25 s, SafeSearch double exchange below ~50 s at the 5 s default); pipelined downstream queries serialize behind it (concurrency:C11).
- Consequence: The query and its client slot can be held indefinitely, including after the client leaves; SERVFAIL/fallback timing differs from the advertised wait. Untested (test-honesty:A13).
- Sources: claims-vs-code:C13, concurrency:C9, concurrency:C11, failure-paths:F10, local-logic:C14, resources:row5, resources:row6, security:A21, sibling-parity:A11, test-honesty:A13, project-rules:outside-row1
- Cleanup: no

## A-20. Pipelined TCP/DoT queries are processed serially

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:543`
- What is wrong: A second pipelined query on the same stream waits for the full backend journey of the first, even if it could be answered locally.
- Scenario: A client pipelines a slow query followed by others; the concurrent test uses separate connections.
- Consequence: One slow query blocks the stream, contrary to RFC 7766 §6.2.1.1 / RFC 7858 §3.3 guidance.
- Sources: external-contracts:A12
- Cleanup: no

## A-21. UDP upstream resolution/endpoint creation happens before the timeout starts

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:618`
- What is wrong: create_datagram_endpoint (including hostname resolution) precedes wait_for.
- Scenario: An explicitly configured upstream hostname with a slow system resolver; the packaged service passes a numeric loopback address.
- Consequence: Queries hold UDP slots longer than the advertised timeout.
- Sources: concurrency:C10, failure-paths:F47, resources:row7
- Cleanup: no

## A-22. CLI accepts invalid ports, timeouts and malformed bracketed upstreams

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678`
- What is wrong: argparse accepts out-of-range ports (negative, 65536; bind raises OverflowError outside ListenError handling), nonpositive/NaN/infinite timeouts, and parse_hostport (:183) accepts empty bracketed hosts and unbalanced brackets.
- Scenario: A standalone CLI operator passes such values; generated appliance values are restricted.
- Consequence: Traceback, immediate SERVFAIL for every query, no effective deadline, or a daemon that starts with an invalid destination and reports per-query failures instead of rejecting config.
- Sources: external-contracts:A30, failure-paths:F33, failure-paths:F46, local-logic:C31
- Cleanup: no

## A-23. TCP/DoT slot released before the transport actually closes (buffered output, TLS shutdown)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:546`
- What is wrong: On drain timeout or close, the handler calls writer.close() and immediately frees its slot; a plain transport keeps its FD until its buffer drains and a DoT transport can linger in TLS shutdown (up to 30 s on CPython 3.11).
- Scenario: A peer with a closed receive window, or DoT sessions that time out and omit close_notify, repeatedly.
- Consequence: Live sockets exceed the advertised 128 cap; the slow-reader test mocks drain with a sleep after a tiny reply, so never observes a stuck buffer.
- Sources: claims-vs-code:C32, concurrency:C8, failure-paths:F29, local-logic:C16, resources:row2, resources:row3, security:A05, sibling-parity:A14, state-consistency:32
- Cleanup: no

## A-24. Accept happens before the cap check (batch accept per listener)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:480`
- What is wrong: The 128 limit is checked after kernel accept, transport/stream allocation and task scheduling; the selector can accept up to 100 per listener per batch.
- Scenario: Hostile burst across multiple ready listeners.
- Consequence: Process can hit its descriptor limit while the admitted count is below the cap.
- Sources: resources:row1
- Cleanup: no

## A-25. Shared global caps can be monopolized by one source

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:523`
- What is wrong: 128 TCP/DoT and 512 UDP slots are shared across all sources and interfaces with no per-source limit.
- Scenario: One reachable source keeps persistent active connections or slow outstanding lookups and replenishes them.
- Consequence: Unrelated clients are excluded.
- Sources: security:A04
- Cleanup: no

## A-26. Hard-coded proxy caps and idle timeout replace appliance-specific Unbound controls

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:85`
- What is wrong: A fixed 30 s idle timeout, one global 128 TCP/DoT cap and 512 UDP cap replace Unbound's configured controls; per-client Unbound restrictions do not govern locally answered requests.
- Scenario: A busy plain TCP listener closes new DoT connections while native Unbound would still have capacity.
- Consequence: Capacity behavior differs from the configured appliance.
- Sources: internal-interactions:35
- Cleanup: no

## A-27. Downstream idle limit applies per stage, with no total session cap

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:539`
- What is wrong: The 30 s limit applies separately to the two length bytes, the body and the reply drain.
- Scenario: A client sends a partial frame slowly.
- Consequence: A slot is occupied ~60 s without a complete query (~90 s with output), plus TLS setup and upstream work.
- Sources: resources:row4
- Cleanup: no

## A-28. Frontend may hold more upstream TCP connections than Unbound's incoming TCP buffers

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:652`
- What is wrong: Up to 128 upstream connections to one endpoint while stock Unbound defaults to 10 incoming TCP buffers and the generated stanza sets no override.
- Scenario: Many concurrent TCP/DoT clients.
- Consequence: Accepted clients time out while idle connections hold Unbound capacity (suspicion; check appliance settings).
- Sources: resources:row9
- Cleanup: no

## A-29. Relayed EDNS TCP keepalive advertisement exceeds the frontend's 30 s idle close

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:415`
- What is wrong: Verbatim backend replies can carry Unbound's edns-tcp-keepalive timeout (120 s default when enabled) while the frontend closes idle streams at 30 s.
- Scenario: Keepalive enabled in Unbound; client reuses its connection after 30 s.
- Consequence: Client loses a connection it was told it could reuse.
- Sources: external-contracts:A14, resources:row10
- Cleanup: no

## A-30. Synchronous work on the single event loop stalls all listeners

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:324`
- What is wrong: Module evaluation, regex matching, full-section reply parsing/expansion, report decoding and flushed stderr prints all run synchronously on the one loop; ingress record caps apply only to QUERY requests.
- Scenario: Slow log I/O stops the supervisor draining the pipe; a heavy compressed reply or admitted pathological regex runs long.
- Consequence: All listeners, clients and asyncio deadlines (including the 10 s TLS handshake timeout) wait behind one operation.
- Sources: concurrency:C14, resources:row8, resources:row18, security:A18
- Cleanup: no

## A-31. RRSIG insertion is quadratic on interleaved RRsets

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:210`
- What is wrong: Each later covered record is inserted ahead of previously appended signatures in two lists.
- Scenario: A large heavily interleaved RRset.
- Consequence: Quadratic work during reply handling (bounded by the wire cap).
- Sources: resources:row19
- Cleanup: no

## A-32. UDP slot budget has no aggregate byte bound

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:89`
- What is wrong: The UDP cap counts queries, but each slot can retain up to ~64 KiB of request data plus copies and replies.
- Scenario: 512 in-flight large requests.
- Consequence: ~32 MiB of raw request data alone, plus Python/kernel state.
- Sources: resources:row14
- Cleanup: no

## A-33. PROXYv2 header pushes near-maximum UDP payloads over the IPv4 limit

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:624`
- What is wrong: PROXYv2 adds 28 or 52 bytes to the forwarded datagram.
- Scenario: A forwarded DNS payload above 65,479 / 65,455 bytes that fit client-side.
- Consequence: Upstream send fails and the query gets SERVFAIL.
- Sources: resources:row15
- Cleanup: no

## A-34. Downstream UDP send queue grows outside the 512 in-flight limit

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:584`
- What is wrong: When sendto would block the selector transport queues the reply and the handler releases its slot.
- Scenario: Transient write backpressure on the frontend socket.
- Consequence: Queued output accumulates per listener independently of the cap and can keep draining after graceful close.
- Sources: concurrency:C13, resources:row13
- Cleanup: no

## A-35. UDP downstream send errors are silently dropped (no error_received)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:584`
- What is wrong: _UdpServer inherits the no-op DatagramProtocol.error_received; asyncio reports socket send errors there. TCP OSErrors on write are also swallowed.
- Scenario: Client-facing UDP send fails.
- Consequence: Module logs/counters record an answer the client never received, with no diagnostic.
- Sources: failure-paths:F13, sibling-parity:outside-note3
- Cleanup: no

## A-36. Frontend.stop does not cancel or join TCP/DoT handler tasks

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:503`
- What is wrong: Stop closes known writers but only cancels and joins UDP tasks; stream handlers awaiting Unbound, or accepted callbacks that have not yet registered a writer, are not tracked.
- Scenario: serve used in a persistent event loop; a handler resumes after stop.
- Consequence: Handler can enter MODDONE after module deinit/callback removal, keep upstream connections, or keep listening state; asyncio.run masks this by cancelling residual tasks after module teardown.
- Sources: concurrency:C1, failure-paths:F28, internal-interactions:30, local-logic:C52, resources:row11, sibling-parity:A13, state-consistency:30
- Cleanup: no

## A-37. UDP slot leaks when a task is cancelled before it starts

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:573`
- What is wrong: The in-flight counter increments before scheduling; a task cancelled (or failing submission) before its first instruction never runs its finally, and _task_done does not release the slot.
- Scenario: Stop during a burst, then the same Frontend serves again. Resources also notes CPython 3.11 wait_for can return a completed result during cancellation and continue into a chase.
- Consequence: Reused Frontend refuses UDP traffic early.
- Sources: concurrency:C2, failure-paths:F48, local-logic:C34, resources:row12, state-consistency:29
- Cleanup: no

## A-38. One listener activation failure aborts startup for all listeners

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:482`
- What is wrong: Per-address skipping only wraps bind; an exception attaching an already-bound (e.g. DoT) socket to asyncio propagates through common shutdown.
- Scenario: DoT socket activation error after plain listeners started.
- Consequence: Working plain listeners close; no activation-phase test.
- Sources: failure-paths:F24, sibling-parity:A15
- Cleanup: no

## A-39. Partially bound or prebound sockets escape cleanup on startup failure

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:236`
- What is wrong: bind_all keeps earlier sockets in a private list that a non-ListenError can bypass; listener publication follows the await that starts serving (CPython 3.11 accepts before returning the server); later prebound sockets in serve_listeners have no explicit cleanup.
- Scenario: Unexpected exception or cancellation mid-startup in a continuing loop.
- Consequence: Hidden server keeps its port and can invoke the torn-down frontend; descriptors depend on GC/process exit.
- Sources: concurrency:C3, failure-paths:F25, resources:row24
- Cleanup: no

## A-40. Observer socket unlink failure in stop skips task cancellation and module shutdown

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:499`
- What is wrong: An unlink error other than ENOENT escapes stop before UDP task cancellation, and escapes the first statement of serve's finally (:760) so shutdown never runs.
- Scenario: Directory permission or filesystem change before stop.
- Consequence: Normal stop becomes a failed exit; module threads, DB/log work and the stderr shim stay live.
- Sources: failure-paths:F27, local-logic:C35, state-consistency:28
- Cleanup: no

## A-41. Observer setup failure after bind leaves the socket pathname behind

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:453`
- What is wrong: If chmod or datagram endpoint creation fails (or is cancelled) after bind, only the FD is closed; _observer is never assigned so stop cannot unlink it.
- Scenario: Post-bind failure; the existing failure test pre-creates a regular file and fails before allocation (test-honesty:A67).
- Consequence: Stale endpoint resembling a working observer until the next start replaces it.
- Sources: cleanup:D05, concurrency:C7, failure-paths:F26, local-logic:C33, resources:row22, sibling-parity:outside-note2, test-honesty:A67
- Cleanup: no

## A-42. Stale-socket check unlinks a live observer socket of another instance

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:444`
- What is wrong: Any socket at the path is treated as stale (lstat type check only) and unlinked; the separate lstat/unlink is racy; stop later unlinks whatever is at the path.
- Scenario: Two frontends sharing one module directory start; the second takes over reports, then the first's stop removes the second's pathname. The packaged rc guard reduces duplicate starts.
- Consequence: Reports go to the wrong instance or vanish while DNS keeps answering. external:A20 also notes the bind-before-chmod window.
- Sources: claims-vs-code:C31, concurrency:C6, external-contracts:A20, failure-paths:F54, state-consistency:21
- Cleanup: no

## A-43. Observer socket bind-before-chmod permission window

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:447`
- What is wrong: The Unix socket is bound before chmod 0600 and the receiver has no peer-credential check.
- Scenario: Local user with traversal and a permissive startup umask sends a datagram before chmod; it is processed afterwards.
- Consequence: Forged block reports create false attribution and counter increments.
- Sources: security:A09
- Cleanup: no

## A-44. Observer sender path can be replaced by a directory writer

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:92`
- What is wrong: The sender resolves a relative path on every send with no receiver owner/peer check.
- Scenario: A process with write access to the unbound-owned directory replaces the pathname.
- Consequence: It receives qnames, client addresses and upstream options, or displaces the live observer and suppresses audit events.
- Sources: security:A10
- Cleanup: no

## A-45. Second observer on the same Frontend overwrites the first

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:456`
- What is wrong: Starting another observer replaces the transport and path; stop closes only the last.
- Scenario: Observer started twice on one Frontend.
- Consequence: First stays bound until loop teardown.
- Sources: local-logic:C36
- Cleanup: no

## A-46. Observer reports lost to size and option caps (FreeBSD 8 KiB datagram; receiver drops >8 options / >4 KiB option)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:89`
- What is wrong: The sender serializes and hex-encodes all EDNS options into JSON; one option at the receiver's 8192-hex cap already exceeds FreeBSD's default 8192-byte Unix datagram once wrapped, and the OSError is swallowed. The receiver (pfb_dns_proxy.py:277) rejects the whole report if it has more than eight options or one over 4 KiB, although native classification would still recognize an EDE.
- Scenario: A forwarded response with a large EDE, an unrelated large option, or more than eight options (an upstream can inflate these deliberately). The boundary test (test_upstream_observer.py:278/287) calls the receiver directly, bypassing the transport.
- Consequence: The upstream-block alert row and Upstream counter disappear while the client still gets the response; contradicts "each raw upstream response" claims.
- Sources: claims-vs-code:C06, concurrency:C22, external-contracts:A19, internal-interactions:19, internal-interactions:20, local-logic:C32, resources:row20, security:A12, sibling-parity:A19, state-consistency:20
- Cleanup: no

## A-47. Observer send failures are silent; reports lost while the receiver is absent or full

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:91`
- What is wrong: All send OSErrors are swallowed; client sockets start serving before the observer binds (:747), and reports and answers commit independently.
- Scenario: Proxy starting/restarting, missing receiver, permission error, or full receive queue while Unbound caches the answer.
- Consequence: Alerts and Upstream counter never regain the event (cached hits produce no report); no warning.
- Sources: failure-paths:F30, internal-interactions:21, state-consistency:19
- Cleanup: no

## A-48. Observer sender does synchronous full-report work before a send that may fail

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:80`
- What is wrong: Each callback copies, hex-encodes and JSON-encodes all option data even when the proxy is unavailable; the receiver parses unknown fields and nested containers before validating known ones.
- Scenario: Every forwarded upstream response.
- Consequence: CPU/allocation spent before delivery can fail.
- Sources: resources:row21
- Cleanup: no

## A-49. Observer attribution failure discards the whole report

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:85`
- What is wrong: An exception extracting the mesh reply address or EDNS options suppresses the entire report; the native callback (pfb_unbound.py:3905) falls back to localhost/empty options independently.
- Scenario: Embedded wrapper raises while accessing mesh state.
- Consequence: Header-only upstream blocks that native mode would log are lost.
- Sources: failure-paths:F31, sibling-parity:A20
- Cleanup: no

## A-50. Observer attribution uses only the first mesh reply and loopback fallback

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:83`
- What is wrong: Attribution reads only the first mesh reply entry; an empty entry becomes 127.0.0.1 (pfb_unbound.py:3903); cached lookups produce no upstream fetch to report.
- Scenario: Two clients share one upstream fetch, or the requester has gone.
- Consequence: Contradicts the PR's "attributed to the real client"; only one client or loopback is logged.
- Sources: claims-vs-code:C07
- Cleanup: no

## A-51. Observer receiver does not validate names, flags or client strings

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:275`
- What is wrong: qname is checked only for length (not presentation validity), flags are not checked for QR, JSON duplicate keys take the last value, and ip_address accepts IPv6 scope strings, which reach _log_upstream_block unchanged.
- Scenario: A local sender (or buggy producer) sends a syntactically valid report with an invalid name, a line break, missing QR or a scoped client string.
- Consequence: Misleading or forged upstream-block records; control/markup characters in the client field for other log consumers.
- Sources: failure-paths:F32, local-logic:C48, security:A11
- Cleanup: no

## A-52. Observer init failure leaves the socket in module globals

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:51`
- What is wrong: setblocking failure or a false/raising registration leaves the created socket open in the global; registration exceptions escape init; deinit closes but keeps the reference.
- Scenario: Embedded wrapper registration raises, or repeated init in one process.
- Consequence: Unbound init fails instead of starting with observation disabled; a later callback sends on a closed socket and suppresses the failure.
- Sources: failure-paths:F49, local-logic:C39, resources:row23
- Cleanup: no

## A-53. Observer socket chmod 0600 under the CLI user can lock out a different Unbound account

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:448`
- What is wrong: The socket is chmod 0600 after switching to the CLI user.
- Scenario: Unbound runs under a different account or nondefault chroot than the proxy user; Linux fixture disables chroot/user switch.
- Consequence: Observer loses send permission while the proxy keeps answering.
- Sources: internal-interactions:36
- Cleanup: no

## A-54. Upstream observer "every reply has AA clear" claim is overstated

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:9`
- What is wrong: Unbound sets AA for local-zone answers and errors, so a host override can reach the proxy with AA set.
- Scenario: Local host override answered by Unbound; test_integration_unbound.py:655 covers only two forwarded NXDOMAIN cases.
- Consequence: Misleading invariant for readers of the observer.
- Sources: claims-vs-code:C08
- Cleanup: no

## A-55. DoT setup exceptions other than DotConfigError take down plain DNS

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:102`
- What is wrong: Temp-directory creation, PEM writes and cleanup raise OSError outside the load_cert_chain wrapper; non-ASCII base64 (:45) raises ValueError, not binascii.Error; an all-decimal TLS port beyond Python's integer-conversion limit (:86) raises ValueError. _dot_setup catches only DotConfigError and runs before plain sockets bind.
- Scenario: Full/unwritable temp filesystem, a restored or hand-edited config with non-ASCII PEM text, or an overlong tlsport. Tests cover only ASCII invalid base64, invalid PEM, mismatched key and passphrase.
- Consequence: Process exits before binding plain DNS; the supervisor restarts it repeatedly; DoT-degrades-to-plain is violated; abrupt termination can leave the PEM directory behind.
- Sources: claims-vs-code:C14, concurrency:C21, external-contracts:A18, failure-paths:F20, failure-paths:F21, failure-paths:F22, internal-interactions:24, local-logic:C26, local-logic:C27, local-logic:C28, resources:row29, security:A13, sibling-parity:A16, state-consistency:24, test-honesty:A71, project-rules:outside-row2
- Cleanup: no

## A-56. Plaintext private key copy and key material persist (temp dir on abrupt exit; process memory)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:102`
- What is wrong: Abrupt termination before cleanup leaves the unencrypted 0600 PEM in the temp directory indefinitely; the key sits in a process running as the same unbound UID as the Resolver.
- Scenario: Kill during PEM staging; another actor able to read that process memory.
- Consequence: Private key exposure (confirm FreeBSD ptrace/core policy).
- Sources: security:A14
- Cleanup: no

## A-57. serve holds decoded key and chain (DotSettings) for its whole lifetime

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:724`
- What is wrong: _dot_setup returns the full DotSettings with both PEM byte strings though the caller only uses .port; also a synthetic missing unbound element at pfsense_dot.py:74.
- Scenario: Any DoT start, even when every DoT bind fails.
- Consequence: Key copy resident in memory beyond setup.
- Sources: cleanup:C14, resources:row30
- Cleanup: yes

## A-58. Invalid TLS port silently defaults to 853

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:86`
- What is wrong: Unset and explicitly invalid ports share the 853 default without a diagnostic.
- Scenario: Operator sets an invalid DoT port.
- Consequence: Listener advertises 853 while the operator expects another port.
- Sources: failure-paths:F56
- Cleanup: no

## A-59. Missing or looping intermediate CA reference silently shortens the chain

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:55`
- What is wrong: Chain walking stops quietly on a missing refid or a loop.
- Scenario: Leaf and key load fine; DoT listener advertised.
- Consequence: Clients lacking the intermediate reject the server; tests assert the shortened list without trust validation.
- Sources: failure-paths:F23
- Cleanup: no

## A-60. Duplicate CA refids resolve to the last entry (pfSense uses the first)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:52`
- What is wrong: The lookup keeps the last duplicate XML entry.
- Scenario: Hand-edited or restored config with duplicate refids.
- Consequence: Different chain from native pfSense.
- Sources: state-consistency:25
- Cleanup: no

## A-61. DoT certificate and TLS port changes are not picked up (no restart trigger)

- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4040`
- What is wrong: The proxy reads sslcertref/tlsport/PEM once at Python startup; the service command contains only --dot and the config path, and the no-reload apply (pfblockerng.inc:4131-4142) compares rendered rc text, which excludes those values.
- Scenario: Certificate renewal, refid change or TLS port edit while the proxy runs.
- Consequence: Listener keeps serving the old certificate/port; contradicts the body's "saved values".
- Sources: claims-vs-code:C23, concurrency:C20, internal-interactions:22, state-consistency:22
- Cleanup: no

## A-62. DoT port may collide with the backend's reserved 5353/5354

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:733`
- What is wrong: The guard (pfblockerng.inc:12437) checks only the plain Resolver port against the loopback backend ports bound at pfblockerng.inc:12488-12490.
- Scenario: Saved DoT port 5353 or 5354.
- Consequence: DoT skipped on affected addresses while startup is reported; a loopback-only Resolver loses DoT.
- Sources: internal-interactions:23
- Cleanup: no

## A-63. Readiness is announced before SIGTERM handlers are installed

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:751`
- What is wrong: The "listening" line is flushed and on_ready fires before signal handlers are registered (:755-757).
- Scenario: rc or a test helper (frontend_helpers.py:338/344) signals immediately after readiness or pidfile creation.
- Consequence: Default signal action kills the process without module deinit or observer unlink; tests that query first narrow the window.
- Sources: concurrency:C4, external-contracts:A29, failure-paths:F34, internal-interactions:31, local-logic:C42, local-logic:C55, resources:row25
- Cleanup: no

## A-64. Signal handlers are never removed after serve returns

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:757`
- What is wrong: serve without an explicit stop installs loop signal handlers closed over its event and never restores previous actions.
- Scenario: Persistent event loop reused after serve.
- Consequence: Later SIGINT/SIGTERM act on an obsolete event and replace the caller's handlers.
- Sources: state-consistency:40
- Cleanup: no

## A-65. Appliance treats PID existence as proxy readiness and wiring

- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4115`
- What is wrong: The five-second wait and status check (pfblockerng.inc:12226, :13084) look only for a live child PID, not module boot or listening.
- Scenario: Child still booting, about to fail, or only loopback listener working.
- Consequence: Apply reported converged/active and the apply ledger cleared before DNSBL serves; raw-feed GC can run on stale markers.
- Sources: claims-vs-code:C24, concurrency:C5, internal-interactions:27
- Cleanup: no

## A-66. Shim install mutates globals before the chdir that sits outside rollback

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:449`
- What is wrong: install injects builtins, edits sys.path and sets _saved before os.chdir, which is outside the rollback try; boot calls install outside its own cleanup.
- Scenario: Missing or unreadable module directory (or one removed between path calculation and chdir); the install-failure test (test_unbound_shim.py:346) fails after chdir.
- Consequence: In-process callers keep injected names and the installed sentinel; the next install says already installed. Successful uninstall also leaves the old CWD. CLI exit bounds appliance impact.
- Sources: claims-vs-code:C29, cleanup:D03, concurrency:C19, external-contracts:A23, failure-paths:F16, internal-interactions:28, local-logic:C29, project-rules:32, resources:row26, security:A22, sibling-parity:A22, state-consistency:26
- Cleanup: no

## A-67. A rejected second boot overwrites the saved pre-boot stderr

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:118`
- What is wrong: boot stores _stderr_before_boot before install rejects the overlapping call; there is no nested-install test.
- Scenario: Second boot while a module is installed.
- Consequence: First module's shutdown restores its own logger-backed stderr instead of the original stream.
- Sources: failure-paths:F18, internal-interactions:29, local-logic:C30, state-consistency:27, test-honesty:A39
- Cleanup: no

## A-68. Failed module init never deinitializes work it already started

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:123`
- What is wrong: On init failure only the shim is uninstalled and stderr restored; watchers/logging threads started by init have no deinit path.
- Scenario: init fails in its final log_info after workers start, then a retry in the same interpreter.
- Consequence: Old module activity overlaps the retry; service exit eventually kills daemon threads.
- Sources: failure-paths:F17, resources:row27
- Cleanup: no

## A-69. Module teardown can outlast the rc TERM grace

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:132`
- What is wrong: Shipped deinit does several 5 s joins, blocking sentinel puts, a DB lock and a logging-thread join; rc sends KILL after 5 s; QueueListener's nonblocking sentinel can fail on a full queue and is swallowed.
- Scenario: Slow DB or log I/O at shutdown.
- Consequence: KILL before queued counters or log entries flush.
- Sources: concurrency:C15, failure-paths:F35
- Cleanup: no

## A-70. stderr safeguard checks directory writability, not the log file

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:107`
- What is wrong: The fallback is skipped when the directory is writable even if py_error.log is unwritable or its writes fail (pfb_unbound.py:1599-1610).
- Scenario: Writable log directory with an inaccessible existing py_error.log or resource exhaustion; the test only varies directory access.
- Consequence: Init can fail or logging failures feed back through redirected stderr.
- Sources: failure-paths:F19, internal-interactions:37, local-logic:C25
- Cleanup: no

## A-71. Embedded boot leaks a root logging handler

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:108`
- What is wrong: Without a writable log directory boot installs a root handler that survives shutdown and failed install.
- Scenario: Embedded/in-process boot; the logging test restores handlers manually.
- Consequence: Later callers inherit the stderr destination and format.
- Sources: state-consistency:39
- Cleanup: no

## A-72. Module init reporting success without usable filter data still goes live

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:736`
- What is wrong: The proxy uses only init's Boolean; the shipped init can return true after logging missing configuration or a failed manifest build.
- Scenario: Missing file during staging or unreadable module input.
- Consequence: DNS serves with incomplete DNSBL.
- Sources: failure-paths:F50
- Cleanup: no

## A-73. A falsy operate() result is ignored

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:324`
- What is wrong: The proxy acts on ext_state even when operate() returns false; native pythonmod maps that to module_error.
- Scenario: Module returns false with a useful-looking external state (shipped module always returns true).
- Consequence: Proxy forwards or answers after the module signaled failure.
- Sources: failure-paths:F14
- Cleanup: no

## A-74. Module error discards an explicit module RCODE and the parse error

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:381`
- What is wrong: MODULE_ERROR or unknown external state without an exception becomes SERVFAIL; native Unbound preserves a preexisting nonzero code.
- Scenario: Module sets a code then errors; failed synthetic construction.
- Consequence: Lost RCODE and lost field-level diagnostic.
- Sources: failure-paths:F53
- Cleanup: no

## A-75. Object-identity check misses in-place edits to the return message

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:373`
- What is wrong: Relay of the raw upstream bytes is chosen when return_msg is the same object, even if MODDONE edited its sections, flags or TTL in place.
- Scenario: Module mutates rep fields in place (shipped SafeSearch sets security in place).
- Consequence: Effective module change is overwritten by the original wire.
- Sources: local-logic:C10, state-consistency:15
- Cleanup: no

## A-76. Restart path keeps the old relay bytes

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:376`
- What is wrong: The relay is set before chasing and not cleared when the restarted operation finishes.
- Scenario: Module requests restart on the existing message object that already holds one CNAME.
- Consequence: _send returns the old bytes instead of the chased result.
- Sources: local-logic:C11
- Cleanup: no

## A-77. Restart guard accepts any single-CNAME answer as a planted referral

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:375`
- What is wrong: The guard checks only for one CNAME in return_msg, not that it was planted.
- Scenario: Module returns RESTART_NEXT with an untouched one-CNAME answer; the "unrelated CNAME" test supplies two answers.
- Consequence: Extra lookup despite the stated planted-referral requirement.
- Sources: resources:row34
- Cleanup: no

## A-78. Reply callback changes never reach the client

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:414`
- What is wrong: _send snapshots message and rcode before calling the reply callback and favors the already selected relay.
- Scenario: Callback replaces reply state (shipped callback is observational).
- Consequence: Replacements are ignored, though in-place edits to a synthesized answer list leak through.
- Sources: local-logic:C37
- Cleanup: no

## A-79. Embedded nonzero RCODE in a module return message is masked

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:258`
- What is wrong: Reconstruction masks message flags to AA, dropping a basic RCODE carried in return_msg flags while return_rcode stays NOERROR.
- Scenario: Module expresses NXDOMAIN through the message flags.
- Consequence: Client gets NOERROR.
- Sources: local-logic:C51
- Cleanup: no

## A-80. Extended RCODE reduced to its low nibble for the module

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:114`
- What is wrong: Message.rcode reads four bits and from_message removes OPT, ignoring the OPT extended RCODE.
- Scenario: Upstream returns BADVERS or BADCOOKIE.
- Consequence: Module sees NOERROR (logs/diagnostics disagree with the relayed wire); SafeSearch can override it like REFUSED.
- Sources: internal-interactions:15, sibling-parity:A18
- Cleanup: no

## A-81. No EDNS request validation before local synthesis (BADVERS, duplicate/malformed OPT, snooping, cookies)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245`
- What is wrong: Local answers rebuild a fresh version-0 OPT with only DO and a fixed 1232 size; no EDNS version check, duplicate OPT, non-root OPT owner, OPT outside Additional or option-length overrun is rejected; RD-clear queries and cookie requirements that native Unbound enforces are skipped. Unbound's error_encode also adds extended RCODE and checks size.
- Scenario: Listed-name query with EDNS version > 0, two OPTs, a malformed OPT, or RD=0 without snooping permission (test_frontend_e2e.py:95 pins an RD-clear block).
- Consequence: Client gets an ordinary NOERROR/NXDOMAIN with a version-0 OPT instead of BADVERS/FORMERR/REFUSED; forwarded path behaves differently. external:A5 also notes the upstream extended RCODE gap.
- Sources: claims-vs-code:C12, external-contracts:A4, external-contracts:A5, internal-interactions:5, local-logic:C03, local-logic:C04, sibling-parity:A3, state-consistency:7
- Cleanup: no

## A-82. Locally synthesized answers drop TSIG and COOKIE/options

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:257`
- What is wrong: The codec accepts TSIG and options opaquely and local synthesis returns an unsigned answer with fresh OPT state.
- Scenario: TSIG-signed or COOKIE-bearing query for a locally answered name.
- Consequence: Clients requiring authentication or cookies discard the answer or fall back; relay path preserves them.
- Sources: external-contracts:A6, local-logic:C45, state-consistency:8
- Cleanup: no

## A-83. Non-IN questions can receive IN synthetic records

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:353`
- What is wrong: The module matches type and name without class and builds IN records (pfb_unbound.py:7632-7645) while _answer echoes the original class; native Unbound handles CHAOS before modules.
- Scenario: CH/A query for a listed name or a configured CHAOS name; the class test (test_hostile.py:306) checks propagation only.
- Consequence: Cross-class answer instead of native CHAOS/unsupported-class handling.
- Sources: external-contracts:A7, internal-interactions:6, local-logic:C05, state-consistency:9
- Cleanup: no

## A-84. Compression pointers may target non-name bytes and revisit themselves

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:218`
- What is wrong: Pointers are accepted if strictly backward and decodable; they need not reference a prior name (can point into the header), and a backward jump followed by forward labels can reach the same pointer again, contrary to the comment that backward pointers exclude cycles. Hop and expanded-length limits still terminate.
- Scenario: Hostile query with a pointer into earlier non-name bytes, malformed OPT, trailing bytes or a non-IN class (security:A16).
- Consequence: Malformed queries reach module policy/logging instead of FORMERR; bounded extra work; misleading invariant comment.
- Sources: claims-vs-code:C19, external-contracts:A16, failure-paths:F44, local-logic:C23, resources:row31, security:A16, security:A27, sibling-parity:outside-note1
- Cleanup: no

## A-85. 127-pointer hop cap can reject valid names

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:224`
- What is wrong: The hop cap is justified by label count, but pointers need not add labels.
- Scenario: A valid name encoded through more than 127 back-references.
- Consequence: Valid names rejected as malformed; valid upstream answers become SERVFAIL.
- Sources: local-logic:C24
- Cleanup: no

## A-86. name_from_rdata ignores trailing data in name-only RDATA

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:195`
- What is wrong: Returns the first name without checking the cursor consumed the field.
- Scenario: Another caller decodes a malformed CNAME with trailing bytes.
- Consequence: Malformed record accepted.
- Sources: local-logic:C46
- Cleanup: no

## A-87. Trailing message bytes dropped when a message is re-encoded

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:264`
- What is wrong: Accepted trailing bytes are absent from the model; relay keeps them, re-encoding drops them.
- Scenario: Codec test accepts a trailer without checking preservation.
- Consequence: Behavior depends on relay vs re-encode path.
- Sources: state-consistency:33
- Cleanup: no

## A-88. Legacy compressible RDATA kept opaque and copied into new layouts

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:61`
- What is wrong: RDATA types RFC 3597 recommends decompressing (e.g. SRV from old senders) stay opaque.
- Scenario: A SafeSearch chase copies such RDATA into a newly laid-out reply.
- Consequence: Copied pointers refer to unrelated bytes.
- Sources: external-contracts:A15
- Cleanup: no

## A-89. TXT text parsed with shell tokenization, not DNS escapes

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:341`
- What is wrong: shlex/UTF-8 parsing differs from DNS master-file character-string escapes; adjacent quoted strings join.
- Scenario: TXT text with decimal escapes or adjacent quoted strings (current control reply is plain ASCII).
- Consequence: Different bytes and chunk boundaries than native.
- Sources: external-contracts:A17, local-logic:C22, state-consistency:34
- Cleanup: no

## A-90. TXT total RDATA over 65535 raises struct.error instead of returning False

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:340`
- What is wrong: Each string is checked against 255 bytes but the total is not.
- Scenario: Another shim caller supplies many strings.
- Consequence: struct.error escapes the shim contract.
- Sources: resources:row32
- Cleanup: no

## A-91. qname_str differs from native dname_str rendering

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:131`
- What is wrong: The shim gives lossless escaped presentation; native substitutes '?' for many octets. A label ending in an escaped dot can lose it through rstrip('.').
- Scenario: Names with punctuation or binary octets.
- Consequence: Memo keys, regex matches and logs differ from native; regex rules using native forms stop matching.
- Sources: internal-interactions:16, local-logic:C20
- Cleanup: no

## A-92. Labels with embedded dots cross into dot-split presentation handling

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:175`
- What is wrong: The module joins CNAME label bytes with bare dots (pfb_unbound.py:2843) and splits presentation names on every dot (:6286).
- Scenario: Upstream zone or client supplies labels containing dots.
- Consequence: Spurious label separators change block/allow matches and memo destination.
- Sources: security:A17
- Cleanup: no

## A-93. Type-name table too small; types render as TYPEnnn

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:85`
- What is wrong: Types sldns names (CAA, TLSA, SSHFP, ...) become TYPE numbers; non-IN qclass_str similarly.
- Scenario: Reply/upstream-block logs for such types.
- Consequence: CSV/alerts lose native type names.
- Sources: internal-interactions:17, local-logic:C21
- Cleanup: no

## A-94. Synthetic records bypass Unbound's TTL policy

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:243`
- What is wrong: DNSBL TTL 3600 (pfb_unbound.py:7637) is serialized directly; native createResponse applies cache-max-ttl clamping.
- Scenario: Appliance with a lower cache-max-ttl.
- Consequence: Clients retain blocks longer after rule changes.
- Sources: internal-interactions:18
- Cleanup: no

## A-95. Reported reply TTL is the raw minimum of all records

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:227`
- What is wrong: Minimum over every non-OPT record ignores SOA MINIMUM and per-set normalization.
- Scenario: Negative or signed response.
- Consequence: Reply logger prints a different TTL than native.
- Sources: local-logic:C61, state-consistency:14
- Cleanup: no

## A-96. RRSIG preceding its covered RRset becomes a standalone set

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:209`
- What is wrong: Signatures attach only to already-seen RRsets; native msgparse merges signature-first input.
- Scenario: Signature before covered data; test at test_unbound_shim.py:294 puts data first.
- Consequence: RRset count/first set change: wrong reply type (pfb_unbound.py:2733) and the an_numrrsets > 1 CNAME gate can flip.
- Sources: claims-vs-code:C18, external-contracts:A22, internal-interactions:34, local-logic:C18, state-consistency:13
- Cleanup: no

## A-97. DNSMessage builder ignores question and default_ttl and supports five RR types only

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:275`
- What is wrong: The native constructor fields are exposed but the builder ignores question/default_ttl, keeps zero type/class defaults and only five IN text RR variants.
- Scenario: A module using omitted TTL, a question entry, or another RR type/class.
- Consequence: Different records or False despite successful conversion.
- Sources: local-logic:C19, sibling-parity:A21, state-consistency:35
- Cleanup: no

## A-98. Real client port never reaches module qstate

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:353`
- What is wrong: Handlers pass only the address to resolve; qstate is built with port 0.
- Scenario: Module or reply callback reading the reply port; the shim test uses a manually built qstate.
- Consequence: Port always zero.
- Sources: local-logic:C54, state-consistency:38
- Cleanup: no

## A-99. Cache and local reply callbacks registered but never fired

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:103`
- What is wrong: Production dispatch fires only reply and reply_servfail; cache/local answers enter M:7691 as ordinary reply.
- Scenario: Reply logging enabled; repeated cached queries or local data.
- Consequence: Alerts cache/local filters and charts lose their classification; output type/TTL rules differ.
- Sources: internal-interactions:7, sibling-parity:A17, state-consistency:16
- Cleanup: no

## A-100. Forwarded SERVFAIL logged and counted twice

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:411`
- What is wrong: MODDONE logs the empty SERVFAIL message as a reply, then the proxy fires reply_servfail and the same logger runs again.
- Scenario: Resolver counters enabled, non-loopback client, forwarded SERVFAIL (or ACL REFUSED that never entered the native module).
- Consequence: Two rows and two resolver increments for one request.
- Sources: internal-interactions:8, state-consistency:17
- Cleanup: no

## A-101. Ordinary forwarded reply may be counted twice (MODDONE details plus reply callback)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:411`
- What is wrong: MODDONE calls get_details_reply and the proxy then fires the ordinary reply callback for the same query.
- Scenario: Relevant callback/logging settings (confirm pfb_unbound.py:3835).
- Consequence: Double counting; tests accept a matching row without multiplicity.
- Sources: security:A26
- Cleanup: no

## A-102. Cache store reports success without storing

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:110`
- What is wrong: storeQueryInCache is a no-op returning true; invalidation never reaches Unbound.
- Scenario: Repeated SafeSearch redirects; test spies replace both functions.
- Consequence: Every redirect re-queries the original and target; results depend on independent target cache/failure; callers cannot tell nothing was cached.
- Sources: failure-paths:F45, internal-interactions:14, state-consistency:18
- Cleanup: no

## A-103. CNAME validation sees the client-facing (possibly truncated) packet

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:363`
- What is wrong: Native MODDONE sees an untruncated internal reply; the proxy feeds the final UDP client packet.
- Scenario: Unbound truncates a UDP CNAME-chain answer; M:7538 sees at most one RRset and skips validation.
- Consequence: Client gets TC/partial instead of the DNSBL decision; different logging.
- Sources: internal-interactions:9
- Cleanup: no

## A-104. One proxy query can span two policy generations

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:359`
- What is wrong: The snapshot pins names within one operate() call; a data swap during the await changes policy between passes.
- Scenario: Policy swap while a query is upstream.
- Consequence: First pass forwards, second pass blocks under the new generation; upstream disclosure and verdict differ from serial execution.
- Sources: concurrency:C16
- Cleanup: no

## A-105. Module host loads lists before the watcher samples the sentinel

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:736`
- What is wrong: A publication in that gap can be acknowledged without loading; the control watcher acknowledges the current file at startup without applying it.
- Scenario: Feed publication or control command during boot.
- Consequence: Data or command confirmed and lost.
- Sources: concurrency:C17
- Cleanup: no

## A-106. Separate proxy processes can share the module directory's fixed temp files

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:114`
- What is wrong: Each process installs its own shim; both answer query-channel records and use fixed temporary names for marker/status/reply writes; locks are per-process.
- Scenario: Overlapping hosts.
- Consequence: Last writer publishes the other's state or loses an acknowledgment.
- Sources: concurrency:C18
- Cleanup: no

## A-107. Every upstream failure type collapses to one "no reply" warning

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:621`
- What is wrong: Socket creation, send errors, refusals and timeouts map to the same warning.
- Scenario: Descriptor exhaustion (EMFILE test checks one generic warning).
- Consequence: Operator cannot tell EMFILE from Unbound silence.
- Sources: failure-paths:F11
- Cleanup: no

## A-108. Per-query upstream-failure warnings are unbounded and flushed synchronously

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:362`
- What is wrong: Each unanswered ordinary query emits a flushed stderr warning, appended to dns_proxy.log by the root supervisor with no rotation or rate limit.
- Scenario: Persistent upstream outage under client retries, or a hostile client.
- Consequence: Unbounded log growth; a full output pipe stalls the event loop.
- Sources: failure-paths:F12, resources:row28, security:A06
- Cleanup: no

## A-109. Overload warning rearms only after in-flight count returns to zero

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:553`
- What is wrong: Both TCP and UDP reset the latch only at zero.
- Scenario: Persistent connection or sustained near-cap traffic; test drains to zero first.
- Consequence: Later overload bursts are silent.
- Sources: external-contracts:A32, state-consistency:31
- Cleanup: no

## A-110. Reply/observer callback return values discarded; exceptions logged per occurrence

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:354`
- What is wrong: False returns produce no warning; repeated raises log unbounded.
- Scenario: Substituted failing callback.
- Consequence: Silent failure or log flood.
- Sources: failure-paths:F57
- Cleanup: no

## A-111. Shim asserts on a qstate without a mesh reply list

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:351`
- What is wrong: The assertion runs before the callback exception guard.
- Scenario: qstate shaped like native subqueries (no reply list).
- Consequence: Assertion error escapes.
- Sources: local-logic:C38
- Cleanup: no

## A-112. ExtState accepts negative indices

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:312`
- What is wrong: Python list semantics: -1 addresses the last slot; out of range raises IndexError.
- Scenario: Caller passes an invalid module ID (production uses 0).
- Consequence: Different semantics than native.
- Sources: local-logic:C56
- Cleanup: no

## A-113. Uninstall clears callbacks registered before install

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:463`
- What is wrong: install snapshots builtins, module and path, not the callback registry, which uninstall clears.
- Scenario: Process registered shim callbacks before install.
- Consequence: Those callbacks are lost.
- Sources: local-logic:C60
- Cleanup: no

## A-114. Closed UDP transport not cleared from the protocol

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:575`
- What is wrong: self.transport is never cleared on connection_lost.
- Scenario: Transport closes while UDP work is in flight.
- Consequence: Late result calls sendto on a closing transport.
- Sources: local-logic:C47
- Cleanup: no

## A-115. Endpoint extraction / PROXYv2 build can raise before TCP cleanup scope

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:530`
- What is wrong: These run before the handler's try/finally.
- Scenario: Unusual peer metadata.
- Consequence: Task error left to asyncio's handler and writer finalization.
- Sources: failure-paths:F58
- Cleanup: no

## A-116. Wildcard UDP listener uses the wildcard as PROXYv2 destination and replies without destination info

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:578`
- What is wrong: getsockname's wildcard becomes the PROXY destination and replies are sent without IP_PKTINFO-style source selection.
- Scenario: CLI --listen with a wildcard on a multihomed host.
- Consequence: Wrong advertised destination; clients may get a reply from a different address and discard it.
- Sources: external-contracts:A21, state-consistency:37
- Cleanup: no

## A-117. IPv6 UDP socket does not set IPV6_V6ONLY while TCP does

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:217`
- What is wrong: create_server defaults to v6-only for TCP; the paired UDP socket inherits the OS default.
- Scenario: Explicit --listen :: on a dual-stack-UDP platform.
- Consequence: TCP and UDP listen on different address sets; an IPv4 listener can be skipped as in use.
- Sources: local-logic:C62
- Cleanup: no

## A-118. Transient bind failure becomes persistent

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:236`
- What is wrong: A skipped address is never retried while other listeners succeed; no-reload apply does not restart.
- Scenario: Conflicting port released later; includes initially unavailable DoT.
- Consequence: Interface has no listener until a real restart; PID reports running.
- Sources: state-consistency:23
- Cleanup: no

## A-119. Proxy listener set differs from native Resolver selection

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:725`
- What is wrong: PHP (pfblockerng.inc:4004) discards link-local/scoped addresses and always appends loopback.
- Scenario: Prior Resolver served a scoped IPv6 address or excluded localhost.
- Consequence: Different endpoints offered.
- Sources: internal-interactions:25
- Cleanup: no

## A-120. Supplementary groups cleared instead of initialized

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:149`
- What is wrong: The privilege drop calls setgroups([]) rather than initgroups; the module description claims target-user groups are set and root-to-root changes nothing.
- Scenario: --user account that reads module files only via a supplementary group; privilege tests assert an empty group list.
- Consequence: Module boot or file access fails after binding.
- Sources: claims-vs-code:C15, external-contracts:A28, local-logic:C53
- Cleanup: no

## A-121. UDP startup burst can be lost before the loop consumes datagrams

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:207`
- What is wrong: Bind precedes module init and the datagram consumer starts afterwards; the "no datagram lost" claim assumes an infinite kernel queue.
- Scenario: Startup burst above the kernel receive queue.
- Consequence: Lost requests.
- Sources: claims-vs-code:C16
- Cleanup: no

## A-122. "Exits only when no plain address binds" claim is too broad

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:39`
- What is wrong: Denied privilege switch, module init failure or serving registration errors also exit after successful binds.
- Scenario: Any of those failures.
- Consequence: Daemon relaunches; documented claim misleads.
- Sources: claims-vs-code:C17
- Cleanup: no

## A-123. Rogue local process on the loopback backend port is trusted as upstream

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613`
- What is wrong: The proxy dials by address and port only; no-module forwards accepted responses without parse.
- Scenario: Local process binds the high loopback port while the Resolver is down.
- Consequence: It receives qnames and PROXYv2 client addresses and can supply replies.
- Sources: security:A07
- Cleanup: no

## A-124. Legacy TXT admin path trusts localhost source through the proxy

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:530`
- What is wrong: The legacy DNS TXT administrative path trusts an address equal to localhost (pfb_unbound.py:7478) before downstream checks.
- Scenario: Local process (or spoofed loopback-source UDP if ingress allows) with the legacy path enabled.
- Consequence: Global DNSBL state changes.
- Sources: security:A19
- Cleanup: no

## A-125. Proxy executes staged module code outside Unbound's chroot

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:448`
- What is wrong: The proxy runs as unbound but outside the chroot and loads scripts from the unbound-owned working directory.
- Scenario: A chroot-confined writer replaces a staged script or dependency.
- Consequence: Execution with the same UID and the host filesystem view.
- Sources: security:A20
- Cleanup: no

## A-126. Root staging of the observer file into an unbound-owned directory races pathname replacement

- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.sh:419`
- What is wrong: cp -f and a separate chown run as root under a directory the unbound user can write.
- Scenario: Directory writer swaps the pathname during the copy or before chown.
- Consequence: Copy or ownership change reaches an unintended host file.
- Sources: security:A23
- Cleanup: no

## A-127. Module reload strata retained together beyond the memory estimate

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:437`
- What is wrong: Boot dictionaries remain global across snapshot swaps; a rebuild can hold boot, current and new strata while the inherited estimate assumes two copies.
- Scenario: Constrained appliance after the first swap.
- Consequence: Swap exceeds its memory estimate.
- Sources: resources:row33
- Cleanup: no

## A-128. pfB-DNS cannot run with DNSBL off; --no-module never wired into the service

- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`
- What is wrong: The rc command never passes --no-module and the move is gated on DNSBL enabled (pfblockerng.inc:12532), although the amended issue #3515 makes the toggles independent; after an abandoned restore with DNSBL off the generated service still loads pfb_unbound.py and the disabled branch (:12619) does not rewrite the live ini.
- Scenario: pfB-DNS selected with DNSBL disabled, or a restart in the abandoned-restore state.
- Consequence: Operator cannot get forwarding-only mode; the moved service may keep blocking with old policy or fail boot; no-module code and tests are exercised only standalone (cleanup:C01 proposes wiring or removal).
- Sources: claims-vs-code:C01, cleanup:C01, cleanup:D01, internal-interactions:26, local-logic:C57, sibling-parity:A26
- Cleanup: no

## A-129. GUI implements the superseded DNSBL-checkbox layout instead of the pfB-DNS tab

- Location: `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2872`
- What is wrong: The amended issue requires a top-level pfB-DNS tab and removal of the DNSBL checkbox; the registered key and render test implement the old layout.
- Scenario: Operator looks for pfB-DNS where specified.
- Consequence: Feature not found/configured as specified.
- Sources: claims-vs-code:C02
- Cleanup: no

## A-130. config.xml unbound/port not set to 5353 as the issue requires

- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12479`
- What is wrong: The snapshot keeps the key and adds dual-stack 5353 plus 5354 via custom options.
- Scenario: Issue verification/config readback.
- Consequence: Shipped config disagrees with the issue's requirement.
- Sources: claims-vs-code:C03
- Cleanup: no

## A-131. Firewall self-resolution through DNSBL not guaranteed

- Location: `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2889`
- What is wrong: pfSense uses local nameservers only on port 53 and when DNS selection allows localhost.
- Scenario: Nonstandard Listen Port or remote-only DNS selection.
- Consequence: Firewall's own queries bypass DNSBL despite the claim.
- Sources: claims-vs-code:C20
- Cleanup: no

## A-132. IPv4 rdr to interface address still targets port 53

- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:894`
- What is wrong: The redirect goes to port 53, not the proxy's listen port, and selected-interface Resolvers may have no listener there.
- Scenario: Nonstandard Listen Port or restricted interfaces.
- Consequence: Redirected traffic does not reach the proxy.
- Sources: claims-vs-code:C21
- Cleanup: no

## A-133. Tunnel redirect fallback now reaches the proxy, contrary to the stated known limit

- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:896`
- What is wrong: The IPv4 fallback targets 127.0.0.1:53, which belongs to the proxy after a default-port move.
- Scenario: Non-<if>ip tunnel redirects.
- Consequence: Traffic is filtered rather than bypassing as documented.
- Sources: claims-vs-code:C22
- Cleanup: no

## A-134. Custom non-loopback Unbound listener bypasses the proxy

- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12432`
- What is wrong: The move only rejects custom loopback collisions on the reserved ports.
- Scenario: Supported Resolver with an extra Unbound listener on a LAN address.
- Consequence: Direct queries bypass filtering.
- Sources: claims-vs-code:C25
- Cleanup: no

## A-135. Stale clause regex swallows following custom options when the end marker is missing

- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12443`
- What is wrong: The pattern accepts a missing end marker and runs to end of text.
- Scenario: End marker deleted, then clause regenerated.
- Consequence: Unrelated custom options removed.
- Sources: claims-vs-code:C26
- Cleanup: no

## A-136. IPv6 grant helper accepts IPv4 static routes

- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12242`
- What is wrong: Static-route branch has no IPv6 check.
- Scenario: Gateway with IPv4 static routes.
- Consequence: Extra allow rows in a block described as IPv6-only.
- Sources: claims-vs-code:C27
- Cleanup: no

## A-137. Quiet apply does not restart a dead proxy in the abandoned-restore state; deinstall removes rc unconditionally

- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4131`
- What is wrong: ensure-running is gated to enabled mode; deinstall removes the rc script even with a surviving snapshot.
- Scenario: Abandoned restore with toggle off, proxy dies, restore again fails to lock.
- Consequence: Resolver stays moved with no proxy; manual repair may be needed.
- Sources: claims-vs-code:C34
- Cleanup: no

## A-138. Architecture refusal list omits 5354 and custom port: refusals

- Location: `docs/misc/architecture-notes.md:391`
- What is wrong: Docs list 5353 only; PR body known limits omit DNSBL suppression on refusal.
- Scenario: Operator consults the list.
- Consequence: Unexpected refusal.
- Sources: claims-vs-code:C35
- Cleanup: no

## A-139. Off path reads saved state before the lock

- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12354`
- What is wrong: Snapshot and custom options are read before the lock and the path can return without a fresh read.
- Scenario: Stale caller overlapping a move.
- Consequence: Moved state persists until another apply.
- Sources: claims-vs-code:C36
- Cleanup: no

## A-140. New no-module privilege-drop skips are not on the skip allowlist

- Location: `tests/dns_proxy/test_privilege_drop.py:254`
- What is wrong: Both new parametrizations skip as non-root; tests/skip-allowlist.txt:79-81 lists only the older with-module pair; CI checks every JUnit skip.
- Scenario: Ordinary non-root CI run (.github/workflows/test.yml:155).
- Consequence: Skip gate fails even when tests pass.
- Sources: external-contracts:A24, project-rules:1, test-honesty:A01, test-soundness:17
- Cleanup: no

## A-141. Integration image uses a floating Debian base and unpinned packages; any cached tag is trusted

- Location: `tests/dns_proxy/test_integration_unbound.py:43`
- What is wrong: Fresh builds use mutable inputs; reuse accepts any pre-existing tag; -n auto can race builds.
- Scenario: Warm vs fresh worker.
- Consequence: Different Unbound/SWIG versions and verdicts for the same checkout.
- Sources: external-contracts:A25, test-soundness:20
- Cleanup: no

## A-142. Real-Unbound tests require Docker contrary to the no-container tooling rule

- Location: `tests/dns_proxy/test_integration_unbound.py:173`
- What is wrong: .agents/policy/testing.md:48 says tools run on the host without containers; these tests hard-fail without Docker.
- Scenario: Documented dev setup without Docker.
- Consequence: Gate fails before exercising the proxy.
- Sources: project-rules:34
- Cleanup: no

## A-143. Free-port probes release the port before use

- Location: `tests/dns_proxy/dot_helpers.py:23`
- What is wrong: Probe closes before the listener/container binds; TCP-only probe does not reserve UDP.
- Scenario: Parallel workers (-n auto).
- Consequence: Spurious bind failures or wrong dead-upstream verdicts.
- Sources: concurrency:C25, external-contracts:A26, test-soundness:15
- Cleanup: no

## A-144. Docker Desktop (macOS) may not share host network and AF_UNIX sockets as tests need

- Location: `tests/dns_proxy/test_integration_unbound.py:189`
- What is wrong: Tests need host networking and a live bind-mounted Unix socket.
- Scenario: Documented macOS developer setup.
- Consequence: Observer tests fail even when TCP/UDP works.
- Sources: external-contracts:A27
- Cleanup: no

## A-145. docker version does not prove a local daemon

- Location: `tests/dns_proxy/test_integration_unbound.py:142`
- What is wrong: The current Docker context can point to a remote daemon.
- Scenario: Remote context.
- Consequence: Setup or DNS timeouts against a working proxy.
- Sources: test-soundness:21
- Cleanup: no

## A-146. Integration fixture acquires container and responder before its cleanup scope

- Location: `tests/dns_proxy/test_integration_unbound.py:196`
- What is wrong: Config write, docker run, fake authoritative and LogTail are created before try; a docker rm exception skips remaining cleanup. Same in test_unbound_clause_shape.py:99-105.
- Scenario: Docker timeout or LogTail constructor failure.
- Consequence: Live containers, ports and threads after a failed test.
- Sources: external-contracts:A31, failure-paths:F36, project-rules:18, resources:row40, test-soundness:19
- Cleanup: no

## A-147. docker rm exit status ignored

- Location: `tests/dns_proxy/test_integration_unbound.py:201`
- What is wrong: Nonzero rm is ignored.
- Scenario: Removal fails.
- Consequence: Test reports success while a container remains; later host-network conflicts.
- Sources: failure-paths:F59
- Cleanup: no

## A-148. LogTail never signals EOF or child exit

- Location: `tests/dns_proxy/test_integration_unbound.py:118`
- What is wrong: _pump notifies only for lines.
- Scenario: docker logs -f exits early.
- Consequence: Full watchdog wait and a "missing line" report without the exit status.
- Sources: project-rules:17, test-soundness:22
- Cleanup: no

## A-149. Module-scope fixture teardown uses unbounded joins outside the per-test alarm

- Location: `tests/dns_proxy/frontend_helpers.py:163`
- What is wrong: FakeAuthoritative and LogTail close with unbounded waits/joins; completed Timers are retained until close; fake upstream does not own accepted clients.
- Scenario: Owned work fails to exit.
- Consequence: Teardown hangs consume the CI job budget.
- Sources: concurrency:C27, project-rules:19, resources:row39
- Cleanup: no

## A-150. hang_guard raises catchable TimeoutError

- Location: `tests/dns_proxy/hang_guard.py:22`
- What is wrong: The one-shot alarm raises the builtin TimeoutError that production paths catch (e.g. pfb_dns_proxy.py:377, 541, 626).
- Scenario: Alarm fires inside a caught-timeout path.
- Consequence: Alarm swallowed; the hang bound is lost; self-test exercises only a pure sleep/spin.
- Sources: claims-vs-code:C33, failure-paths:F55, project-rules:20
- Cleanup: no

## A-151. hang_guard configuration and timer handling are fragile

- Location: `tests/dns_proxy/hang_guard.py:20`
- What is wrong: Zero disables it, invalid values fail before restoration, a previously armed itimer is discarded, and SIGALRM cannot cover native blocking or module-scoped Docker lifecycle.
- Scenario: Misconfigured env value or prior timer.
- Consequence: All tests fail to run, or no ceiling applies.
- Sources: resources:row36, test-soundness:34
- Cleanup: no

## A-152. Concurrent exchange helpers acquire endpoints before cleanup

- Location: `tests/dns_proxy/frontend_helpers.py:282`
- What is wrong: Earlier endpoints are not closed if a later open fails; same for the TCP helper and fake upstream context manager.
- Scenario: CI resource failure mid-acquisition.
- Consequence: Sockets survive until loop teardown; follow-on errors.
- Sources: failure-paths:F38, local-logic:C44, test-soundness:13
- Cleanup: no

## A-153. Fake upstream binds TCP then the same UDP port without cleanup on failure

- Location: `tests/dns_proxy/frontend_helpers.py:192`
- What is wrong: Failed __aenter__ bypasses __aexit__, leaving the TCP server registered.
- Scenario: UDP port occupied by another worker.
- Consequence: Unrelated setup failure and leaked listener.
- Sources: test-soundness:12
- Cleanup: no

## A-154. Fake listener teardown does not track or await accepted connections

- Location: `tests/dns_proxy/frontend_helpers.py:204`
- What is wrong: Close controls only the acceptor; _OneReply ignores error_received.
- Scenario: Reader fails or TLS shutdown outstanding at loop close.
- Consequence: Resource warnings; real socket errors reported as generic timeouts.
- Sources: test-soundness:14
- Cleanup: no

## A-155. Fake Unbound silent flag suppresses UDP only

- Location: `tests/dns_proxy/frontend_helpers.py:228`
- What is wrong: TCP still answers when silent.
- Scenario: Test configures a silent TCP upstream.
- Consequence: Silent TCP path not exercised.
- Sources: local-logic:C41
- Cleanup: no

## A-156. Fake Unbound is a loose stand-in (no SOA/OPT on negatives, ignores class/opcode, lenient preamble)

- Location: `tests/dns_proxy/frontend_helpers.py:87`
- What is wrong: The fake accepts any leading bytes and compares PROXY preambles against the same production builder.
- Scenario: Malformed but self-consistent bytes.
- Consequence: Green fake tests where real Unbound would reject.
- Sources: test-soundness:36
- Cleanup: no

## A-157. Child readiness watchdog stays armed after readiness

- Location: `tests/dns_proxy/frontend_helpers.py:331`
- What is wrong: Timer runs through the body; premature exit and watchdog kill hit the same assertion. Same in test_dot.py:318 and test_privilege_drop.py:215.
- Scenario: Slow but valid test body (no-module dead-upstream tests).
- Consequence: Healthy child SIGKILLed at 10 s; failure misattributed; artifacts left.
- Sources: failure-paths:F51, project-rules:21, test-soundness:16
- Cleanup: no

## A-158. Child helpers stop reading stderr after readiness; privilege temp dir leaks on early failure

- Location: `tests/dns_proxy/frontend_helpers.py:330`
- What is wrong: Verbose child can block on stderr; watchdog setup precedes cleanup; some reaps lack deadlines.
- Scenario: Verbose child or failure before try.
- Consequence: Child killed by watchdog; temp directory left.
- Sources: resources:row41
- Cleanup: no

## A-159. Privilege test fixture prepared before cleanup and errors suppressed

- Location: `tests/dns_proxy/test_privilege_drop.py:214`
- What is wrong: World-writable fixture copied before the try; rmtree ignores errors.
- Scenario: Copy or launch failure.
- Consequence: Fixture left on disk.
- Sources: failure-paths:F39
- Cleanup: no

## A-160. Root-run test stages imported modules in a world-writable temp directory

- Location: `tests/dns_proxy/test_privilege_drop.py:183`
- What is wrong: Another local user may modify files the root parameter imports.
- Scenario: Shared developer host.
- Consequence: Code execution as root (suspicion).
- Sources: project-rules:outside-row3
- Cleanup: no

## A-161. Root privilege tests assume environment (capabilities, Python version, umask, procfs)

- Location: `tests/dns_proxy/test_privilege_drop.py:161`
- What is wrong: Gate checks only euid; probe checks imports not version; umask/procfs not checked.
- Scenario: Restricted namespace root, old interpreter, restrictive umask.
- Consequence: False reds for working privilege-drop code.
- Sources: test-soundness:18
- Cleanup: no

## A-162. Root privilege tests run the proxy from a checkout nobody may not traverse

- Location: `tests/dns_proxy/test_privilege_drop.py:212`
- What is wrong: Module files are copied but the script is still invoked from the original checkout.
- Scenario: Checkout ancestors not traversable by nobody.
- Consequence: Test fails before privilege dropping.
- Sources: sibling-parity:A24
- Cleanup: no

## A-163. Privilege-drop "dropped root" test mocks all credential mutators

- Location: `tests/dns_proxy/test_privilege_drop.py:55`
- What is wrong: It establishes call order only, not a real drop.
- Scenario: Ordinary CI (real test skipped as non-root).
- Consequence: Claimed behavior unverified by this test.
- Sources: test-soundness:47
- Cleanup: no

## A-164. Readiness waits observe only the ready future, not task failure

- Location: `tests/dns_proxy/test_frontend_e2e.py:495`
- What is wrong: Startup exceptions wait out the watchdog; same in test_dot.py:247 and test_privilege_drop.py:100; test_listen_errors.py:74-78 shows the correct race.
- Scenario: serve raises during startup.
- Consequence: Slow, masked failure; teardown may replace the primary error.
- Sources: project-rules:22, test-soundness:39
- Cleanup: no

## A-165. Callback monkeypatches restored after fixture shutdown clears the registry

- Location: `tests/dns_proxy/test_frontend_e2e.py:121`
- What is wrong: The booted fixture depends on the same monkeypatch; shutdown clears callbacks before monkeypatch restores entries.
- Scenario: Observer registration test later on the same worker (test_upstream_observer.py:99).
- Consequence: Order-dependent failures; callbacks bound to a deinitialized module.
- Sources: concurrency:C26, test-soundness:1
- Cleanup: no

## A-166. Module-scoped real-Unbound fixtures share state across tests

- Location: `tests/dns_proxy/test_integration_unbound.py:206`
- What is wrong: Resolver cache, query lists, zones, verdict dicts and Timers persist; AUTHORITATIVE stored by reference.
- Scenario: Repeated-name cases or test order changes.
- Consequence: Results cached or influenced by sibling tests.
- Sources: project-rules:24, test-soundness:23
- Cleanup: no

## A-167. Concurrent same-name integration case does not prove overlap

- Location: `tests/dns_proxy/test_integration_unbound.py:218`
- What is wrong: A 300 ms fake delay and back-to-back sends are taken as proof both requests are in flight.
- Scenario: Delayed scheduling or serialization regression.
- Consequence: Passes on sequential resolution or cache hits.
- Sources: concurrency:C23, project-rules:14, test-soundness:24
- Cleanup: no

## A-168. Handshake/cap tests treat client connect completion as server-side slot acquisition

- Location: `tests/dns_proxy/test_connection_limits.py:343`
- What is wrong: No server-side signal that the first handler claimed its slot before the second connects; concurrency:C24 also lists the idle 200 ms, UDP 300 ms and 100 ms EOF timing inferences.
- Scenario: Different callback scheduling.
- Consequence: Test reports the opposite behavior or misses the overlap.
- Sources: concurrency:C24, project-rules:16, test-soundness:8
- Cleanup: no

## A-169. Idle-cap test relies on a real 200 ms deadline

- Location: `tests/dns_proxy/test_connection_limits.py:253`
- What is wrong: The holder's real timeout must outlast the extra client's connect; handshake test at :363 also uses a real timer.
- Scenario: Paused worker.
- Consequence: False failure or lost wait/client association.
- Sources: project-rules:11, test-soundness:7
- Cleanup: no

## A-170. UDP cap test infers flood handling from fixed sleeps

- Location: `tests/dns_proxy/test_hostile.py:165`
- What is wrong: Polls four replies then waits 300 ms to declare six dropped; no receipt or drain barrier.
- Scenario: Event-loop stall during receipt.
- Consequence: Late replies escape observation; lost packets masquerade as drops.
- Sources: project-rules:9, test-soundness:5
- Cleanup: no

## A-171. Stale-connection test sleeps instead of observing upstream EOF

- Location: `tests/dns_proxy/test_hostile.py:292`
- What is wrong: A fixed delay stands in for EOF/close completion.
- Scenario: Slow runner or delayed close processing.
- Consequence: Test exercises a different close/read ordering than intended.
- Sources: cleanup:D06, project-rules:10, test-soundness:6
- Cleanup: no

## A-172. 50 ms wall-clock ceilings in hostile parse tests

- Location: `tests/dns_proxy/test_hostile.py:93`
- What is wrong: Assertions at :93 and :113 fail after 50 ms regardless of outcome.
- Scenario: Descheduled CI worker.
- Consequence: Flaky failures with correct code.
- Sources: project-rules:8, test-soundness:3
- Cleanup: no

## A-173. Silent-server and UDP-mismatch tests use tiny real deadlines

- Location: `tests/dns_proxy/test_frontend_e2e.py:459`
- What is wrong: 50 ms and 300 ms real timers serve both as silence wait and success window (also test_hostile.py:363).
- Scenario: Slow scheduling.
- Consequence: Success case turns into SERVFAIL.
- Sources: project-rules:13
- Cleanup: no

## A-174. Hostile no-parse/chain test does not prove early rejection

- Location: `tests/dns_proxy/test_hostile.py:49`
- What is wrong: The 4,000-question chain loses chain shape once offsets exceed 14 bits; the pointer-chain case can hit the separate 128-hop check and reach the same FORMERR if the ingress count gate is removed; the test observes time and output only.
- Scenario: Ingress gate moved after parsing.
- Consequence: Test stays green; the quadratic workload is not established.
- Sources: resources:row37, test-honesty:A23, test-soundness:4
- Cleanup: no

## A-175. Slow-reader test cannot show real backpressure handling

- Location: `tests/dns_proxy/test_hostile.py:210`
- What is wrong: drain() is replaced by a long sleep while the client actually reads; the patched drain is not recorded as entered; a real 200 ms deadline is used.
- Scenario: Handler closes for another reason after the first bytes, or a real stuck buffer.
- Consequence: Test passes without exercising backpressure.
- Sources: project-rules:12, test-honesty:A08, test-soundness:37
- Cleanup: no

## A-176. Connection-limit tests wait on the outer alarm and clean up only on success

- Location: `tests/dns_proxy/test_connection_limits.py:204`
- What is wrong: Queue reads at :204, :238, :262 lack deadlines; stop() at :239 runs only on success; handler completion is taken as release; client writers are dropped without close.
- Scenario: Missing completion signal or assertion failure.
- Consequence: Generic timeout failures; leaked sockets and listeners obscure the original error.
- Sources: project-rules:15, resources:row38, test-soundness:9
- Cleanup: no

## A-177. No-module over-cap test wakes on any warning

- Location: `tests/dns_proxy/test_no_module.py:203`
- What is wrong: The event is set by any warning text and the assertion does not observe both dispositions or drain.
- Scenario: A different warning while query one is in flight.
- Consequence: Test passes before query two is handled.
- Sources: project-rules:23, test-soundness:45
- Cleanup: no

## A-178. Observer absence assertions rely on a sentinel barrier that does not prove earlier delivery

- Location: `tests/dns_proxy/test_integration_unbound.py:565`
- What is wrong: The sentinel proves only the sentinel arrived; earlier datagrams can be lost.
- Scenario: Lost or never-observed earlier report.
- Consequence: Negative assertions pass falsely; positive ones fail for delivery reasons.
- Sources: failure-paths:F52, local-logic:C43, test-soundness:26
- Cleanup: no

## A-179. Log-marker matching cannot prove an absent query was not forwarded later

- Location: `tests/dns_proxy/test_integration_unbound.py:107`
- What is wrong: Matching nearby lines from a shared async tail after mark.
- Scenario: Query forwarded after the marker, or same-name query later.
- Consequence: Absence assertion passes falsely.
- Sources: test-soundness:49
- Cleanup: no

## A-180. Clause-shape test filters out non-loopback sockets before comparing

- Location: `tests/dns_proxy/test_unbound_clause_shape.py:74`
- What is wrong: The "holds only loopback 5353 and 5354" test discards wildcard/non-loopback rows.
- Scenario: Generated clause also opens an extra listener elsewhere.
- Consequence: Extra bind goes unnoticed.
- Sources: claims-vs-code:C28, cleanup:D02, project-rules:26
- Cleanup: no

## A-181. Clause-shape test reads the PHP test's expected literal instead of generator output

- Location: `tests/dns_proxy/test_unbound_clause_shape.py:51`
- What is wrong: Input is scraped from a PHP test constant via regexes; the first assertion re-checks the literal itself.
- Scenario: PHP generator regresses while the PHP equality test is not run.
- Consequence: Python socket test stays green (cleanup:C20 also flags the regex/literal machinery as removable).
- Sources: cleanup:C20, local-logic:C58, project-rules:25, sibling-parity:A25, state-consistency:36
- Cleanup: no

## A-182. Clause-shape test does not verify the listener speaks PROXYv2

- Location: `tests/dns_proxy/test_unbound_clause_shape.py:128`
- What is wrong: Only addresses and ports are compared.
- Scenario: Plain DNS listener on 5353.
- Consequence: Passes for a non-PROXYv2 listener.
- Sources: test-soundness:28
- Cleanup: no

## A-183. /proc/net probe ignores docker exec status; hardcodes little-endian

- Location: `tests/dns_proxy/test_unbound_clause_shape.py:70`
- What is wrong: Empty stdout from a failed probe is parsed as an empty table.
- Scenario: Unreadable IPv6 table, stopped container, or big-endian host.
- Consequence: Probe failure reported as a socket-layout mismatch, or wrong verdict.
- Sources: failure-paths:F37, test-soundness:27
- Cleanup: no

## A-184. Partial-DoT-bind test never performs TLS on the surviving endpoint

- Location: `tests/dns_proxy/test_listen_errors.py:149`
- What is wrong: Only bookkeeping and warnings are checked; UDP goes to the first plain listener.
- Scenario: Broken TLS handler in fallback.
- Consequence: Passes.
- Sources: project-rules:28
- Cleanup: no

## A-185. Integration tests never supply upstream AA

- Location: `tests/dns_proxy/test_integration_unbound.py:652`
- What is wrong: Verdicts default aa=False (and ra=True for EDE).
- Scenario: AA-clearing regression.
- Consequence: Not detected.
- Sources: project-rules:27
- Cleanup: no

## A-186. Lossy failure messages in log/fallback assertions

- Location: `tests/dns_proxy/test_hostile.py:176`
- What is wrong: Assertions print counts/phrase presence, not actual messages; test_upstream_observer.py:434-435 misses wrong answer bytes.
- Scenario: Misworded message or wrong bytes.
- Consequence: Hard-to-diagnose failures; wrong bytes undetected.
- Sources: project-rules:29
- Cleanup: no

## A-187. Multi-step tests lack Given-When-Then scenario structure

- Location: `tests/dns_proxy/test_safesearch.py:266`
- What is wrong: Project rule testing.md:41.
- Scenario: Two-transport chase and connection-limit transition (test_connection_limits.py:188).
- Consequence: Rule violation.
- Sources: project-rules:30
- Cleanup: no

## A-188. Observer startup failure paths untested (socket creation, rejected registration)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:55`
- What is wrong: Fixture registration always succeeds; no suite denies socket creation.
- Scenario: Regression aborts Unbound init or drops the warning.
- Consequence: Upstream-block visibility or DNS service lost undetected.
- Sources: project-rules:31, test-honesty:A57, test-honesty:A58
- Cleanup: no

## A-189. Text RR range guards (SOA integers, TTL upper bound) untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:352`
- What is wrong: Negative cases cover field count, nonnumeric TTL and oversized TXT only.
- Scenario: Range check removed.
- Consequence: struct.error escapes instead of ValueError/SERVFAIL; client may get no reply.
- Sources: project-rules:33, test-honesty:A52, test-honesty:A53
- Cleanup: no

## A-190. Exact-head CI and test-first evidence not recorded for this head

- Location: `pfb-body.md:38`
- What is wrong: Recorded gate is for 7d2b3b7fa, snapshot is 8ce115ea7.
- Scenario: Landing review.
- Consequence: landing.md:19-20 requirement unverified.
- Sources: project-rules:36
- Cleanup: no

## A-191. Root-only privilege checks lack the required landing checkpoint

- Location: `tests/dns_proxy/test_privilege_drop.py:208`
- What is wrong: landing.md:61 requires a checkpoint for mechanisms needing developer-host root.
- Scenario: Body does not state root-only evidence.
- Consequence: Possible rule gap (suspicion).
- Sources: project-rules:35
- Cleanup: no

## A-192. Observer script lacks future annotations and type hints

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:24`
- What is wrong: lang-python.md:5-6; five callbacks unannotated.
- Scenario: Always.
- Consequence: Rule violation.
- Sources: project-rules:2
- Cleanup: no

## A-193. dnswire text RR parsing normalizes TTL and type twice

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:372`
- What is wrong: coding.md:28 normalize-once; TTL at :372/:380, type at :376/:378.
- Scenario: Every textual RR.
- Consequence: Duplicate work.
- Sources: project-rules:3
- Cleanup: yes

## A-194. Upstream host:port parsed twice and timeout default repeated

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:181`
- What is wrong: parse_hostport converts the port twice; the CLI parses at :690, discards the result, parses again at :741; parser and constructor repeat the 5 s default.
- Scenario: Every start.
- Consequence: Duplicate work and two default owners.
- Sources: cleanup:C03, project-rules:4
- Cleanup: yes

## A-195. TLS port converted twice

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:86`
- What is wrong: Range check and returned value convert separately.
- Scenario: Every DoT start.
- Consequence: Duplicate work.
- Sources: project-rules:5
- Cleanup: yes

## A-196. Fake helpers encode EDE text and lowercase qname twice

- Location: `tests/dns_proxy/frontend_helpers.py:91`
- What is wrong: Normalize-once rule; also FakeUnbound.answer at :116/:119.
- Scenario: Fixture replies.
- Consequence: Duplicate work.
- Sources: project-rules:6
- Cleanup: yes

## A-197. test_dnswire splits the same input twice

- Location: `tests/dns_proxy/test_dnswire.py:135`
- What is wrong: Normalize-once rule.
- Scenario: Text RR test.
- Consequence: Duplicate work.
- Sources: project-rules:7
- Cleanup: yes

## A-198. Frontend cap/stop/ready override parameters exist only for tests

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:303`
- What is wrong: Production always uses the constants and no stop/on_ready.
- Scenario: n/a
- Consequence: Four override parameters and branches to maintain.
- Sources: cleanup:C02
- Cleanup: yes

## A-199. Address/CLI surface wider than the appliance invocation

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:163`
- What is wrong: Mixed-family wildcard fallback, bracketed IPv6 upstream and empty-list fallback are only exercised by tests.
- Scenario: n/a
- Consequence: Extra code and tests.
- Sources: cleanup:C04
- Cleanup: yes

## A-200. Module-mode branches duplicate the no-reply warning and SERVFAIL handling

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:356`
- What is wrong: Both module modes log the same warning separately.
- Scenario: n/a
- Consequence: Duplicated decision.
- Sources: cleanup:C05
- Cleanup: yes

## A-201. Observer socket opened even for recursive-only starts

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:745`
- What is wrong: PHP enables the sender only in forwarding mode and the callback returns early otherwise.
- Scenario: Recursive-only start.
- Consequence: Needless socket create/chmod/unlink and failure reports.
- Sources: cleanup:C06
- Cleanup: yes

## A-202. Never-dispatched cache/local callable entries kept

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:103`
- What is wrong: Registration success is needed, stored callables are never dispatched.
- Scenario: n/a
- Consequence: Unused entries and tests.
- Sources: cleanup:C07
- Cleanup: yes

## A-203. Unused RRset fields and signature tracking in the shim

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:128`
- What is wrong: rrsig_count, rr_ttl, ns/ar_numrrsets, rrset_count, authoritative are never read.
- Scenario: n/a
- Consequence: Unused surface and tests.
- Sources: cleanup:C08
- Cleanup: yes

## A-204. Unused shim fields and arguments (qname, qclass_str, default_ttl, question, ReplyAddr.port, env.cfg/worker, query_flags)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:175`
- What is wrong: No production reader.
- Scenario: n/a
- Consequence: Unused surface.
- Sources: cleanup:C09
- Cleanup: yes

## A-205. Sixteen ExtState slots and write-only no_cache_store

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:308`
- What is wrong: Only module ID 0 is used.
- Scenario: n/a
- Consequence: Models an unused module chain.
- Sources: cleanup:C10
- Cleanup: yes

## A-206. Unused flag conversions and runtime exports

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:42`
- What is wrong: Only PKT_QR/RD/RA used at runtime; several sec_status/MODULE_* names unused; rep.security never read.
- Scenario: n/a
- Consequence: Unused code.
- Sources: cleanup:C11
- Cleanup: yes

## A-207. DNS constants duplicated across shim, dnswire and frontend

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:29`
- What is wrong: RR/class codes, header format and DO bit repeated.
- Scenario: n/a
- Consequence: Duplication.
- Sources: cleanup:C12
- Cleanup: yes

## A-208. Message.opcode and OPT size parameter used only by tests

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:119`
- What is wrong: Production checks opcode from header and always uses 1232.
- Scenario: n/a
- Consequence: Test-only surface.
- Sources: cleanup:C13
- Cleanup: yes

## A-209. Observer JSON carries all options and a full DnsMsg for a flags-only consumer

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:43`
- What is wrong: Consumer only uses EDE code 15 and response flags.
- Scenario: n/a
- Consequence: Over-built implicit contract.
- Sources: cleanup:C15
- Cleanup: yes

## A-210. Proxy duplicates module log-dir knowledge and global save/restore bookkeeping

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:84`
- What is wrong: Restoring arbitrary builtins/prior imports mainly serves in-process tests.
- Scenario: n/a
- Consequence: Extra machinery.
- Sources: cleanup:C16
- Cleanup: yes

## A-211. CLI defaults repeated in docs, argparse and rc

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:10`
- What is wrong: 53/5353, /var/unbound, config path repeated; --user optional though production always passes unbound.
- Scenario: n/a
- Consequence: Multiple owners per default.
- Sources: cleanup:C17
- Cleanup: yes

## A-212. Quiet boot and serve-until-ready teardown duplicated across test files

- Location: `tests/dns_proxy/test_listen_errors.py:51`
- What is wrong: Verbatim copies in several files, some not surfacing early startup errors.
- Scenario: n/a
- Consequence: Duplication.
- Sources: cleanup:C18
- Cleanup: yes

## A-213. Docker lifecycle and port picker duplicated

- Location: `tests/dns_proxy/test_unbound_clause_shape.py:80`
- What is wrong: Two container lifecycles and a copied port picker; imports private helpers from a test module.
- Scenario: n/a
- Consequence: Duplication.
- Sources: cleanup:C19
- Cleanup: yes

## A-214. No-module tests re-test shared header/cap branches

- Location: `tests/dns_proxy/test_no_module.py:105`
- What is wrong: Redundant scenarios (~60-100 lines).
- Scenario: n/a
- Consequence: Duplication.
- Sources: cleanup:C21
- Cleanup: yes

## A-215. Duplicate SafeSearch absent-OPT and no-planted-referral tests

- Location: `tests/dns_proxy/test_safesearch.py:157`
- What is wrong: Same assertions in standalone tests and tables.
- Scenario: n/a
- Consequence: Duplication.
- Sources: cleanup:C22
- Cleanup: yes

## A-216. CLI exit output pinned at both direct and subprocess layers

- Location: `tests/dns_proxy/test_privilege_drop.py:121`
- What is wrong: Same exit path asserted twice.
- Scenario: n/a
- Consequence: Duplication.
- Sources: cleanup:C23
- Cleanup: yes

## A-217. Repeated answer projection and length-prefix test helpers

- Location: `tests/dns_proxy/test_safesearch.py:105`
- What is wrong: Identical helpers in several suites.
- Scenario: n/a
- Consequence: Duplication.
- Sources: cleanup:C24
- Cleanup: yes

## A-218. hang_guard reimplements pytest-timeout

- Location: `tests/dns_proxy/hang_guard.py:18`
- What is wrong: Local SIGALRM fixture with its own env knob and self-test.
- Scenario: n/a
- Consequence: Over-built.
- Sources: cleanup:C25
- Cleanup: yes

## A-219. Traceback-search predicate with its own tests for one regression

- Location: `tests/dns_proxy/test_connection_limits.py:172`
- What is wrong: pytest captures are available directly.
- Scenario: n/a
- Consequence: Over-built.
- Sources: cleanup:C26
- Cleanup: yes

## A-220. Repeated answer fixtures and client IDs across test files

- Location: `tests/dns_proxy/test_integration_unbound.py:50`
- What is wrong: Same constants repeated.
- Scenario: n/a
- Consequence: Duplication.
- Sources: cleanup:C27
- Cleanup: yes

## A-221. Name compression machinery may be unnecessary for synthetic replies

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:313`
- What is wrong: Only synthetic replies and one chase use the encoder.
- Scenario: n/a
- Consequence: Possibly over-built (suspicion).
- Sources: cleanup:C28
- Cleanup: yes

## A-222. Real-process test harness duplicated

- Location: `tests/dns_proxy/test_privilege_drop.py:212`
- What is wrong: Launch, readiness parsing, watchdog and shutdown repeated vs frontend_helpers.
- Scenario: n/a
- Consequence: Duplication.
- Sources: cleanup:C29
- Cleanup: yes

## A-223. Upstream classification truth table run twice through Docker

- Location: `tests/dns_proxy/test_integration_unbound.py:505`
- What is wrong: Classifier policy already covered by tests/test_upstream_block.py.
- Scenario: n/a
- Consequence: Slow duplicate coverage.
- Sources: cleanup:C30
- Cleanup: yes

## A-224. Plain-TCP cap fixtures build TLS context and certificates

- Location: `tests/dns_proxy/test_connection_limits.py:66`
- What is wrong: Plain branch never reads them; make_certificate's filename parameter is unused (cleanup:C31).
- Scenario: Missing/incompatible OpenSSL.
- Consequence: Setup errors in plain TCP cases that need no TLS.
- Sources: cleanup:C31, test-soundness:11
- Cleanup: no

## A-225. test_proxyv2 literal assertions check fixtures against themselves

- Location: `tests/dns_proxy/test_proxyv2.py:37`
- What is wrong: Signature and length assertions inspect literal vectors; header comparisons already pin production.
- Scenario: Header generation broken.
- Consequence: These two assertions still pass (local oracle flaw).
- Sources: cleanup:C32, test-honesty:A76
- Cleanup: yes

## A-226. Multiple synthetic restart-guard test cases

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:394`
- What is wrong: Only SafeSearch produces restart state; artificial cases need patched modules.
- Scenario: n/a
- Consequence: Removable if corrupted payloads are impossible.
- Sources: cleanup:C33
- Cleanup: yes

## A-227. Cap tests never combine listeners/transports on one Frontend

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:523`
- What is wrong: test_connection_limits.py:188 uses one listener per instance.
- Scenario: Per-listener counter regression.
- Consequence: Combined limit exceeded unnoticed.
- Sources: test-honesty:A02
- Cleanup: no

## A-228. Default 128 TCP cap not pinned

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:90`
- What is wrong: Tests inject 0-2.
- Scenario: Default changed.
- Consequence: Appliance limit changes silently.
- Sources: test-honesty:A03
- Cleanup: no

## A-229. Default 512 UDP cap not pinned

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:89`
- What is wrong: Tests inject 1 or 4.
- Scenario: Default changed.
- Consequence: Silent capacity change.
- Sources: test-honesty:A04
- Cleanup: no

## A-230. UDP slot recovery after an overload incident untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:585`
- What is wrong: Coverage counts the first burst only.
- Scenario: Slot leaked on exception/cancellation.
- Consequence: Capacity shrinks after the first incident unnoticed.
- Sources: test-honesty:A05
- Cleanup: no

## A-231. UDP overload latch reset untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:587`
- What is wrong: No two-burst UDP test.
- Scenario: Latch reset removed.
- Consequence: Later overloads silent.
- Sources: test-honesty:A06
- Cleanup: no

## A-232. Downstream body-read deadline untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:540`
- What is wrong: Idle test sends no prefix.
- Scenario: Body deadline dropped.
- Consequence: Stalled clients hold slots.
- Sources: test-honesty:A07
- Cleanup: no

## A-233. Fresh-connection upstream failure/timeout paths untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:646`
- What is wrong: Only successful connection then EOF is covered.
- Scenario: Unbound refuses connections.
- Consequence: Longer waits or repeated attempts unnoticed.
- Sources: test-honesty:A09
- Cleanup: no

## A-234. Upstream TCP read deadlines untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:653`
- What is wrong: No fixture withholds length or body while connected.
- Scenario: Read deadline removed.
- Consequence: Stuck queries and slots.
- Sources: test-honesty:A10
- Cleanup: no

## A-235. Retry-after-fresh-failure stop untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:655`
- What is wrong: Stale test sees a successful second connection.
- Scenario: Retry loops added.
- Consequence: Delayed SERVFAIL, reconnect storm.
- Sources: test-honesty:A11
- Cleanup: no

## A-236. Upstream stream close on downstream close untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:550`
- What is wrong: No wait for upstream EOF after closing only the client.
- Scenario: upstream.close() removed.
- Consequence: Leaked Unbound streams.
- Sources: test-honesty:A12
- Cleanup: no

## A-237. Upstream UDP socket error delivery untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:608`
- What is wrong: No assertion that an error after endpoint creation fails the waiting query immediately.
- Scenario: Error suppressed.
- Consequence: Clients wait full timeout.
- Sources: test-honesty:A14
- Cleanup: no

## A-238. Upstream UDP transport close untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:629`
- What is wrong: finally close never observed.
- Scenario: finally removed.
- Consequence: Per-query descriptor leak.
- Sources: test-honesty:A15
- Cleanup: no

## A-239. UDP-only bind collision untested (possible orphan TCP listener)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:219`
- What is wrong: All busy-port fixtures bind TCP first.
- Scenario: TCP succeeds, UDP refused on same address.
- Consequence: Orphan TCP listener while the address is reported skipped.
- Sources: test-honesty:A16
- Cleanup: no

## A-240. Refused privilege drop / boot does not check listeners are released

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:737`
- What is wrong: Tests assert status and diagnostics only.
- Scenario: In-process caller after failed drop.
- Consequence: Bound listeners left behind unnoticed.
- Sources: test-honesty:A17
- Cleanup: no

## A-241. Stop closing idle TCP/DoT clients untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:490`
- What is wrong: No test holds a client through stop and observes EOF.
- Scenario: Writer-close loop removed.
- Consequence: Idle clients survive stop.
- Sources: test-honesty:A18
- Cleanup: no

## A-242. UDP task cancellation before module shutdown untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:500`
- What is wrong: asyncio.run gives independent cleanup.
- Scenario: cancel/gather removed.
- Consequence: Forward runs after shim removal.
- Sources: test-honesty:A19
- Cleanup: no

## A-243. SIGINT handling untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:756`
- What is wrong: Child tests send SIGTERM only.
- Scenario: Foreground SIGINT.
- Consequence: Cleanup/exit status regressions unnoticed.
- Sources: test-honesty:A20
- Cleanup: no

## A-244. No IPv6 client exchange in tests

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:210`
- What is wrong: All client exchanges use IPv4.
- Scenario: IPv6 transport wiring regression.
- Consequence: Undetected.
- Sources: test-honesty:A21
- Cleanup: no

## A-245. Ingress record-limit tests use only the additional section

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:339`
- What is wrong: Answer/authority counts not exercised.
- Scenario: Limit ignores some sections.
- Consequence: Over-limit requests admitted.
- Sources: test-honesty:A22
- Cleanup: no

## A-246. CD bit on synthesized error responses untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:252`
- What is wrong: test_hostile.py:112 masks QR/RD only.
- Scenario: CD dropped.
- Consequence: Undetected.
- Sources: test-honesty:A24
- Cleanup: no

## A-247. CD bit on local answers untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:258`
- What is wrong: No local-answer test with CD set.
- Scenario: CD dropped.
- Consequence: Undetected.
- Sources: test-honesty:A25
- Cleanup: no

## A-248. AA on frontend local answers untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:258`
- What is wrong: Only shim conversion tested.
- Scenario: _answer drops AA.
- Consequence: Undetected.
- Sources: test-honesty:A26
- Cleanup: no

## A-249. Module additional section in rewritten answers untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:259`
- What is wrong: No nonempty module additional section.
- Scenario: Section discarded.
- Consequence: Records silently lost.
- Sources: test-honesty:A27
- Cleanup: no

## A-250. EDNS on locally generated SERVFAIL untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:247`
- What is wrong: No local error test with an EDNS query.
- Scenario: OPT lost on errors.
- Consequence: Inconsistent framing.
- Sources: test-honesty:A28
- Cleanup: no

## A-251. Advertised 1232 receive size not pinned

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:123`
- What is wrong: Unit test passes 1232 explicitly.
- Scenario: Default changed.
- Consequence: Possible fragmentation.
- Sources: test-honesty:A29
- Cleanup: no

## A-252. Module-mode upstream warning fields untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:362`
- What is wrong: Only no-module text is pinned.
- Scenario: qname/type dropped from warning.
- Consequence: Operator cannot identify failing lookups.
- Sources: test-honesty:A30
- Cleanup: no

## A-253. Module return_rcode for upstream NXDOMAIN untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:368`
- What is wrong: Real NXDOMAIN tests check wire bytes only.
- Scenario: Wrong qstate rcode.
- Consequence: Module reply classification wrong unnoticed.
- Sources: test-honesty:A31
- Cleanup: no

## A-254. Restart guard with an empty answer untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:394`
- What is wrong: No case with an existing empty answer.
- Scenario: Length check removed.
- Consequence: Traceback instead of explainable error.
- Sources: test-honesty:A32
- Cleanup: no

## A-255. SafeSearch chase query ID untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:399`
- What is wrong: Flags/question/OPT asserted, not ID.
- Scenario: Constant or client ID reused.
- Consequence: Upstream correlation lost.
- Sources: test-honesty:A33
- Cleanup: no

## A-256. Malformed SafeSearch chase response untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:401`
- What is wrong: Bad wire tested only on the first hop.
- Scenario: Malformed chase treated as empty.
- Consequence: Baked answer instead of SERVFAIL.
- Sources: test-honesty:A34
- Cleanup: no

## A-257. Module boot failure path untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:121`
- What is wrong: No test where module replaces stderr then fails init.
- Scenario: Init false/exception.
- Consequence: Leaked globals or lost diagnostic unnoticed.
- Sources: test-honesty:A35
- Cleanup: no

## A-258. module.deinit invocation untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:132`
- What is wrong: Shutdown tests do not observe or fail deinit.
- Scenario: deinit not called.
- Consequence: Workers left running.
- Sources: test-honesty:A36
- Cleanup: no

## A-259. In-process tests pre-chdir, missing a chdir regression

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:449`
- What is wrong: Boot fixtures and test_unbound_shim.py:325 chdir before checking CWD.
- Scenario: Launcher starts elsewhere and chdir is removed.
- Consequence: Relative files and upstream reporting lost.
- Sources: test-honesty:A37
- Cleanup: no

## A-260. Successful uninstall does not check sys.path or callbacks

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:480`
- What is wrong: Only failure cleanup checks the path.
- Scenario: Success-only leak.
- Consequence: Stale search paths/callbacks.
- Sources: test-honesty:A38
- Cleanup: no

## A-261. RRset grouping edge cases untested (case variants, class/section collisions)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:209`
- What is wrong: Test data uses distinct owners and types.
- Scenario: Wrong grouping.
- Consequence: Split or merged sets.
- Sources: test-honesty:A40
- Cleanup: no

## A-262. TTL minimum test uses one RR

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:227`
- What is wrong: First/largest TTL would pass.
- Scenario: TTL rule regresses.
- Consequence: Wrong logged TTL.
- Sources: test-honesty:A41
- Cleanup: no

## A-263. RRSIG fixture checks counts only

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:214`
- What is wrong: Signature bytes, TTL attachment and ordering not checked.
- Scenario: Layout regression.
- Consequence: Consumers read wrong data.
- Sources: test-honesty:A42
- Cleanup: no

## A-264. from_message CD clearing untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:256`
- What is wrong: All focused packets have CD clear.
- Scenario: CD stays set.
- Consequence: Undetected.
- Sources: test-honesty:A43
- Cleanup: no

## A-265. Registrar test cannot detect swapped cache/local registrars

- Location: `tests/dns_proxy/test_unbound_shim.py:90`
- What is wrong: Same callback passed to all five.
- Scenario: Swap.
- Consequence: Future dispatch misclassifies.
- Sources: test-honesty:A44
- Cleanup: no

## A-266. return_msg-preservation test starts from None

- Location: `tests/dns_proxy/test_unbound_shim.py:254`
- What is wrong: Clearing an existing reply still passes.
- Scenario: Failure path clears return_msg.
- Consequence: Existing reply discarded unnoticed.
- Sources: failure-paths:F41, test-honesty:A45
- Cleanup: no

## A-267. Pointer hop boundary 127/128 not pinned

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:224`
- What is wrong: Tests use 100 and 200.
- Scenario: Cut-off changed.
- Consequence: Undetected.
- Sources: test-honesty:A46
- Cleanup: no

## A-268. Compressed RDATA table only tested for CNAME, MX, SOA

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:62`
- What is wrong: NS/PTR and MD/MF/MB/MG/MR/MINFO untested.
- Scenario: Entry lost.
- Consequence: Pointer bytes left in records.
- Sources: test-honesty:A47
- Cleanup: no

## A-269. Short SOA fixed tail untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:255`
- What is wrong: Overrun fixture covers a CNAME name only.
- Scenario: Incomplete counters copied.
- Consequence: Invalid RR accepted.
- Sources: test-honesty:A48
- Cleanup: no

## A-270. Excess bytes within declared RDATA untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:259`
- What is wrong: No case with complete name plus extra bytes.
- Scenario: Malformed record accepted.
- Consequence: Extra bytes discarded instead of SERVFAIL.
- Sources: test-honesty:A49
- Cleanup: no

## A-271. Numeric escape encoding untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:164`
- What is wrong: Only decode direction asserted.
- Scenario: Encoding regresses.
- Consequence: Rewritten answers corrupt names.
- Sources: test-honesty:A50
- Cleanup: no

## A-272. Literal backslash escaping untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:134`
- What is wrong: No vector either direction.
- Scenario: Escaping regresses.
- Consequence: Names change on synthesis.
- Sources: test-honesty:A51
- Cleanup: no

## A-273. Multi-string TXT untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:340`
- What is wrong: Only one quoted string.
- Scenario: Only first string encoded.
- Consequence: Truncated TXT.
- Sources: test-honesty:A54
- Cleanup: no

## A-274. Type display table lacks an independent oracle

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:85`
- What is wrong: Expectations come from the codec itself.
- Scenario: DNSKEY/DS entries mutated.
- Consequence: Logging regressions unnoticed.
- Sources: test-honesty:A55
- Cleanup: no

## A-275. Observer nonblocking socket untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:51`
- What is wrong: No full queue or blocking-state check.
- Scenario: setblocking(False) removed.
- Consequence: Unbound stalls in its response callback.
- Sources: test-honesty:A56
- Cleanup: no

## A-276. Sender warn-once latch untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:96`
- What is wrong: Single failing call only.
- Scenario: Latch removed.
- Consequence: Log spam.
- Sources: test-honesty:A59
- Cleanup: no

## A-277. Missing mesh reply list on the sender untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:85`
- What is wrong: Sender fixture always supplies a reply list; empty-client case injects JSON directly.
- Scenario: Missing reply list.
- Consequence: Blocks suppressed.
- Sources: test-honesty:A60
- Cleanup: no

## A-278. Registration-uniqueness spy uses a dict

- Location: `tests/dns_proxy/test_upstream_observer.py:96`
- What is wrong: Duplicate registration overwrites the same key.
- Scenario: Repeat registration.
- Consequence: Undetected.
- Sources: test-honesty:A61
- Cleanup: no

## A-279. Raw-report unit test does not check for a second datagram

- Location: `tests/dns_proxy/test_upstream_observer.py:112`
- What is wrong: Receives one datagram only (integration tests catch duplicates).
- Scenario: Duplicate reports.
- Consequence: Local oracle flaw.
- Sources: test-honesty:A62
- Cleanup: no

## A-280. Malformed-report tests check no log row, not zero dispatch

- Location: `tests/dns_proxy/test_upstream_observer.py:274`
- What is wrong: The matcher may ignore malformed fields itself.
- Scenario: Field guards removed.
- Consequence: Still passes.
- Sources: test-honesty:A63
- Cleanup: no

## A-281. Report name-length boundaries untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:275`
- What is wrong: No empty or maximum-length name case.
- Scenario: Off-by-one or empty name.
- Consequence: Empty name logged or valid name discarded.
- Sources: test-honesty:A64
- Cleanup: no

## A-282. Option boundary fixtures derive from production constants

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:95`
- What is wrong: Constants change in lockstep with tests.
- Scenario: 8 or 8192 changed.
- Consequence: Undetected.
- Sources: test-honesty:A65
- Cleanup: no

## A-283. Proxy-mode SQLite Upstream counter untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:431`
- What is wrong: Proxy fixture leaves SQLite off.
- Scenario: DB worker not retained in proxy mode.
- Consequence: Appliance Upstream counter stale.
- Sources: test-honesty:A66
- Cleanup: no

## A-284. Wrapped-PEM whitespace folding untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:40`
- What is wrong: All values are compact base64.
- Scenario: Folding removed.
- Consequence: Silent fallback to plain DNS.
- Sources: test-honesty:A68
- Cleanup: no

## A-285. Intermediate chain content not tested end to end

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:82`
- What is wrong: Dummy chain bytes; TLS tests trust the leaf.
- Scenario: Intermediate dropped.
- Consequence: CA-trusting clients fail.
- Sources: test-honesty:A69
- Cleanup: no

## A-286. "Mismatched key" DoT case uses an unparseable dummy key

- Location: `tests/dns_proxy/test_dot.py:177`
- What is wrong: Same dummy KEY as the garbage fixture.
- Scenario: Real key/cert mismatch path.
- Consequence: No independent oracle.
- Sources: test-honesty:A70, test-soundness:32
- Cleanup: no

## A-287. Relays never shown not to invoke the observer callback

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:425`
- What is wrong: No negative spy case.
- Scenario: Second classifier on client-facing replies.
- Consequence: Wrong/duplicate upstream-block logs.
- Sources: test-honesty:A72
- Cleanup: no

## A-288. No-cache test only measures container lengths

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:111`
- What is wrong: Repeats the same qstate.
- Scenario: Per-query cache inside an object.
- Consequence: RSS growth unnoticed.
- Sources: test-honesty:A74
- Cleanup: no

## A-289. Same-loop rebind after stop untested

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:488`
- What is wrong: Loop teardown cleans DNS listeners.
- Scenario: close regresses.
- Consequence: Old listeners still bound on restart.
- Sources: test-honesty:A78
- Cleanup: no

## A-290. CLI timeout default and pass-through not pinned

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:707`
- What is wrong: Tests pass explicit timeouts.
- Scenario: Setting dropped.
- Consequence: SERVFAIL timing changes silently.
- Sources: test-honesty:A79
- Cleanup: no

## A-291. Early QR-drop ordering unobservable in test

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:334`
- What is wrong: Truncated QR test cannot distinguish drop-before-parse from parse-then-drop.
- Scenario: Early QR check removed.
- Consequence: Parser work on QR packets unnoticed.
- Sources: test-honesty:A80
- Cleanup: no

## A-292. Truncated-pointer and 256-byte name tests miss their target

- Location: `tests/dns_proxy/test_dnswire.py:184`
- What is wrong: Truncated-pointer case fails the question-count guard first; forward-pointer target at offset 20 is inside label data; the "256-byte" case builds 257 bytes.
- Scenario: Pointer reader or 256 boundary regresses.
- Consequence: Tests still pass.
- Sources: test-honesty:A77, test-soundness:31
- Cleanup: no

## A-293. No-op tests assert only "does not raise"

- Location: `tests/dns_proxy/test_unbound_shim.py:151`
- What is wrong: Wrong callback, log emission or state change still pass.
- Scenario: Regression without exception.
- Consequence: Claimed behavior unproven.
- Sources: claims-vs-code:C30
- Cleanup: no

## A-294. Group-policy and transport-mix coverage gaps (TCP/DoT/UDP combinations)

- Location: `tests/dns_proxy/test_integration_unbound.py:452`
- What is wrong: One TCP round vs 20 UDP; no mixed DoT case; caps never combine TCP and DoT; no DoT SafeSearch/observer attribution.
- Scenario: Independent caps or DoT-specific regression.
- Consequence: Undetected.
- Sources: sibling-parity:A23
- Cleanup: no

## A-295. Empty UDP reply is never actually sent in hostile tests

- Location: `tests/dns_proxy/test_hostile.py:345`
- What is wrong: Selector transport sendto(b"") returns without sending.
- Scenario: Receiver mishandles a real empty datagram.
- Consequence: Tests exercise an absent datagram instead.
- Sources: test-soundness:2
- Cleanup: no

## A-296. DoT over-cap helper accepts any SSL/connection error as refusal

- Location: `tests/dns_proxy/test_connection_limits.py:158`
- What is wrong: _turned_away substitutes zero bytes for any error.
- Scenario: Unrelated TLS failure.
- Consequence: Verdict without proving pre-handshake rejection.
- Sources: test-soundness:10
- Cleanup: no

## A-297. Integration observer test starts listeners before its cleanup scope

- Location: `tests/dns_proxy/test_integration_unbound.py:230`
- What is wrong: Observer bind/registration failure exits without frontend.stop().
- Scenario: Unix socket setup fails.
- Consequence: Implicit cleanup; stale path.
- Sources: test-soundness:25
- Cleanup: no

## A-298. conftest patches logging after real module boot

- Location: `tests/dns_proxy/conftest.py:44`
- What is wrong: init_standard configures root logging against /var/log/pfblockerng/py_error.log and renames log paths; named handlers persist.
- Scenario: Developer host with that directory.
- Consequence: Host files modified; logging config leaks across tests.
- Sources: test-soundness:29
- Cleanup: no

## A-299. Unix socket test paths can exceed AF_UNIX length

- Location: `tests/dns_proxy/test_upstream_observer.py:107`
- What is wrong: Paths inherit long temp roots; failed bind does not close the socket; _listen leaves its pathname.
- Scenario: Custom temp root.
- Consequence: Unrelated failures.
- Sources: test-soundness:30
- Cleanup: no

## A-300. DoT tests depend on host umask, clock and OpenSSL policy

- Location: `tests/dns_proxy/test_dot.py:167`
- What is wrong: Exact permission asserts, 2-day cert validity, ambient OpenSSL; diagnostics swallowed.
- Scenario: Restrictive umask, clock jump, disabled curves.
- Consequence: False reds without diagnostics.
- Sources: test-soundness:33
- Cleanup: no

## A-301. "Preserving EDE" test uses an invalid zero-length EDE

- Location: `tests/dns_proxy/test_frontend_e2e.py:149`
- What is wrong: RFC 8914 requires a two-byte info code.
- Scenario: Future validation of EDE.
- Consequence: Test breaks for a legitimate implementation.
- Sources: test-soundness:35
- Cleanup: no

## A-302. kwargs.setdefault mutates parametrized dict

- Location: `tests/dns_proxy/test_dot.py:119`
- What is wrong: Repeat runs reuse the modified input.
- Scenario: Re-run in same process.
- Consequence: Parameter no longer as collected.
- Sources: test-soundness:38
- Cleanup: no

## A-303. Real-Unbound EDE/validation behavior depends on Debian defaults

- Location: `tests/dns_proxy/test_integration_unbound.py:93`
- What is wrong: Fixture does not set EDE/validation explicitly.
- Scenario: Different image version.
- Consequence: Hidden-EDE assertions change.
- Sources: test-soundness:40
- Cleanup: no

## A-304. Test EDE helper accepts short EDE and mis-unpacks

- Location: `tests/dns_proxy/test_integration_unbound.py:638`
- What is wrong: Declared length under two still recognized; incomplete header treated as no EDE.
- Scenario: Malformed OPT.
- Consequence: Verdict describes wrong wire.
- Sources: test-soundness:41
- Cleanup: no

## A-305. conftest permanently prepends sys.path

- Location: `tests/dns_proxy/conftest.py:17`
- What is wrong: Collection-time path insertion.
- Scenario: Long-lived runner collecting multiple trees.
- Consequence: Stale or shadowed imports.
- Sources: test-soundness:42
- Cleanup: no

## A-306. Registry fixture clears instead of saving/restoring; SafeSearch recorder mutates builtins

- Location: `tests/dns_proxy/test_unbound_shim.py:43`
- What is wrong: Depends on shutdown reaching uninstall (also test_safesearch.py:95).
- Scenario: Fixture interruption.
- Consequence: Pre-existing registry destroyed; builtins left mutated.
- Sources: test-soundness:43
- Cleanup: no

## A-307. No-module "forwards" subprocess test has no receiver

- Location: `tests/dns_proxy/test_no_module.py:78`
- What is wrong: Connects to an unused port; local SERVFAIL gives the same verdict; with-module premise (:311) only checks no upstream record.
- Scenario: Proxy drops or answers locally.
- Consequence: Claim unproven.
- Sources: test-soundness:44
- Cleanup: no

## A-308. "Nested deeper than the parser recurses" input is just unbalanced brackets

- Location: `tests/dns_proxy/test_upstream_observer.py:238`
- What is wrong: Syntax failure conflated with recursion limit.
- Scenario: Higher recursion limit.
- Consequence: Still passes.
- Sources: test-soundness:46
- Cleanup: no

## A-309. Listen-error test assumes a documentation-range IPv4 is never local

- Location: `tests/dns_proxy/test_listen_errors.py:100`
- What is wrong: Real bind on a host that may own it or allow nonlocal bind.
- Scenario: Lab host or ip_nonlocal_bind.
- Consequence: Host-dependent failure.
- Sources: test-soundness:48
- Cleanup: no

## A-310. DoT cleanup test injects its own password callback

- Location: `tests/dns_proxy/test_dot.py:199`
- What is wrong: The spy adds a rejecting callback when production passes none.
- Scenario: Production stops supplying the callback.
- Consequence: Cleanup test still passes (subprocess test remains the oracle).
- Sources: failure-paths:F40, test-soundness:50
- Cleanup: no

## Counts

| Lens | Raw table candidates read |
|---|---|
| claims-vs-code | 36 |
| cleanup | 39 |
| concurrency | 28 |
| external-contracts | 32 |
| failure-paths | 59 |
| internal-interactions | 37 |
| local-logic | 62 |
| project-rules | 39 |
| resources | 41 |
| security | 27 |
| sibling-parity | 27 |
| state-consistency | 40 |
| test-honesty | 78 |
| test-soundness | 50 |
| **Total** | **595** |

- Outside-lens prose notes folded in as extra sources: 4 (sibling-parity outside-note1..3, test-honesty outside-note2). Other outside-lens bullets only restate table rows or claim no defect (claims-vs-code: capacity not measured; test-honesty note 3: TLS-upgrade timing deferred to platform review) and are not entries.
- Distinct entries: 310 (cleanup-only: 34).
- Coverage check: every one of the 595 table candidates and 4 notes appears in exactly one entry's Sources (script-verified; 0 missing, 0 duplicated, 0 unknown).
