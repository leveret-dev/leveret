# Merged candidates — run A

Input: the 14 lens reports in `out8-grok/cand-A/`. Each entry merges candidates that one fix would resolve. Nothing is judged and nothing is dropped. Closing-row bullets in `test-honesty` and `test-soundness` are counted as candidates and cited as `<lens>:close<N>`. Paths are relative to `src/usr/local/pkg/pfblockerng/` for production files and to `tests/dns_proxy/` for test files, unless the path is spelled out.

## Event loop, flow control and shutdown

### A-1. A DNSBL regex match blocks the only event-loop thread
- Where: `dns_proxy/pfb_dns_proxy.py:321` (`_operate` / `resolve` call `module.operate` inline); `pfb_unbound.py:5210`, `:5329-5337` (`_regex_timed_search`).
- What is wrong: `module.operate` runs synchronously on the asyncio thread. `re` cannot be interrupted, and the 100 ms evict ceiling is measured only after `pattern.search` returns. Inside Unbound this blocks one worker thread. Here it blocks every listener and timer. MaxMind lookups in `get_details_reply` have the same effect.
- Scenario: a loaded pattern passes the shape gate but backtracks catastrophically. A client queries a matching name while other clients are connected or sending. SIGTERM may also arrive during the match.
- Consequence: no client on UDP, TCP, DoT or the observer socket is read or answered for the whole match. `wait_for` deadlines (`--timeout`, the 30 s idle timer, the 10 s handshake timer) fire late. Caps cannot run. SIGTERM handlers (`:756`) wait until the match ends. The pattern is evicted only after the stall.
- Sources: concurrency:1, internal-interactions:5, resources:9
- Cleanup: no

### A-2. Zero-length, short or QR=1 TCP frames spin the handler without yielding
- Where: `dns_proxy/pfb_dns_proxy.py:537-546` (`_tcp_client` read loop), `:334` (`resolve` returns `None` with no await).
- What is wrong: `readexactly(0)` returns `b''` at once. A frame shorter than 12 bytes or with QR set makes `resolve` return `None` with no await. Buffered frames are handled in one event-loop turn. Each iteration completes a read, so the idle timer never starts.
- Scenario: one TCP or DoT client writes a stream of `\x00\x00` frames, or 14-byte frames with QR set. Up to about 128 KiB is buffered before the transport pauses, about 64k iterations per turn, and the client refills the buffer.
- Consequence: one connection inside the 128 cap stalls every other UDP, TCP and DoT client and the observer, for as long as it keeps sending. Security confirmed that a 100000-iteration await loop gave a concurrent sleeper no ticks on CPython 3.13.
- Sources: failure-paths:11, resources:3, security:1
- Cleanup: no

### A-3. The upstream TCP/DoT exchange has no single bounded deadline; `drain()` has none
- Where: `dns_proxy/pfb_dns_proxy.py:642-658` (`_TcpUpstream.__call__`, `drain` at `:650-652`); compare `_forward_udp` `:613` and the client drain at `:546`.
- What is wrong: `await self._writer.drain()` after the PROXYv2 header and query has no `wait_for`. `--timeout` is applied separately to connect, the length read and the body read, and runs again on the one retry of a reused connection. UDP has one wait. The asyncio high-water mark is 64 KiB, and a TCP query may be 65535 bytes plus framing.
- Scenario: Unbound accepts the upstream connection and stops reading. The kernel send buffer fills, or a near-64 KiB query exceeds it. Or Unbound black-holes after connect.
- Consequence: the client holds one of the 128 shared TCP/DoT slots and an upstream connection until the peer reads or the process dies. The 30 s idle timer does not apply. 128 such clients turn every new TCP/DoT client away. A black-holed Unbound fails UDP clients in about 5 s and TCP/DoT clients in about 15 s, or about 30 s on a retried reused connection. SIGTERM does not cancel the wait (see A-4).
- Sources: concurrency:3, resources:1, sibling-parity:1
- Cleanup: no

### A-4. On restart, TCP handlers are not cancelled and `deinit` joins outlast the 5 s SIGKILL
- Where: `dns_proxy/pfb_dns_proxy.py:487` (`Frontend.stop`), `:759` (`shutdown` after `stop`), `:460` (`_tasks` tracks only UDP); `pfb_unbound.py:550` (`RELOAD_POLL_INTERVAL = 2.0`), `:1022`, `:3970` (5 s joins), `:4001` (DB stop put); `pfblockerng.inc:4067` (TERM at 0 s, KILL at 5 s).
- What is wrong: `stop()` closes the listeners and cancels only UDP tasks. `deinit` then runs on the loop thread and joins the reload, control and query watchers for up to 5 s each. On FreeBSD these watchers wait in kqueue, and the stop Event does not wake them. A watcher inside `rebuild_and_swap` does not check the Event until the build ends.
- Scenario: an operator or PHP restarts the proxy, including the reload fallback. Idle watchers take up to 2 s each (6 s with control on), or a list rebuild runs longer than 5 s.
- Consequence: the ports are closed while the pid lives, so clients are refused and rc cannot start the replacement. SIGKILL arrives mid-`deinit`, before the DB worker stop and the sqlite close. Counter deltas held in memory are lost, and WAL is left to crash recovery. A running list build is aborted. In-flight TCP upstream sockets are dropped without a FIN.
- Sources: concurrency:2, resources:2
- Cleanup: no

## Opcode and query admission

### A-5. A non-QUERY opcode skips the RR cap, the parse and the DNSBL module
- Where: `dns_proxy/pfb_dns_proxy.py:334-338`; pinned by `test_frontend_e2e.py:192-202` (`test_non_query_opcode_bypasses_the_module_and_goes_to_unbound`).
- What is wrong: after the QR drop, any opcode other than 0 is forwarded as the original bytes. That happens before the qdcount check, the `MAX_QUERY_RRS` cap, `dnswire.parse` and `operate`. Inside Unbound, `pfb_unbound` runs for every opcode. The "hostile packet costs a constant" comment holds only for opcode 0.
- Scenario: a client sends NOTIFY, UPDATE, STATUS or an unknown opcode. The name may be on a block list, a SafeSearch name or a no-AAAA name. Or the client sends a 64 KiB TCP message with such an opcode.
- Consequence: DNSBL, SafeSearch, no-AAAA, IDN checks and the block log do not run for that name, and the client gets whatever Unbound returns. Each such message costs an upstream round trip, an in-flight slot and a full copy. Whether Unbound returns data for these opcodes was not checked.
- Sources: local-logic:C11, security:3, sibling-parity:4
- Cleanup: no

### A-6. A forwarded non-QUERY opcode gets silence, not SERVFAIL, when Unbound does not answer
- Where: `dns_proxy/pfb_dns_proxy.py:337`; compare `:349`, `:361`.
- What is wrong: the opcode branch returns `forward`'s `None` unchanged. UDP sends nothing. TCP writes nothing and keeps the connection open. Standard queries log `no reply from Unbound` and answer SERVFAIL.
- Scenario: Unbound is down or slow, and a client sends an opcode other than 0.
- Consequence: that client gets silence, and nothing is logged.
- Sources: failure-paths:6
- Cleanup: no

### A-7. The retry on a reused upstream TCP connection can submit a non-idempotent message twice
- Where: `dns_proxy/pfb_dns_proxy.py:643`.
- What is wrong: on a reused connection, `OSError`, `IncompleteReadError` or `TimeoutError` makes the proxy resend the same bytes once.
- Scenario: a forwarded UPDATE is applied, then the response times out on a kept-alive connection.
- Consequence: the update is submitted twice. Ordinary queries are safe to repeat.
- Sources: failure-paths:15
- Cleanup: no

### A-8. More than 8 non-question RRs gets FORMERR where Unbound would answer
- Where: `dns_proxy/pfb_dns_proxy.py:88` (`MAX_QUERY_RRS = 8`), `:339`.
- What is wrong: a query with one question and more than 8 answer, authority and additional RRs combined gets FORMERR before the module runs.
- Scenario: TSIG plus several additional RRs, or a query that carries answer-section RRs.
- Consequence: that query gets FORMERR and is never filtered or forwarded. With the toggle off, Unbound answers it.
- Sources: internal-interactions:6
- Cleanup: no

## Replies the proxy builds (EDNS, TC, flags)

### A-9. Replies the proxy builds ignore the client's UDP size and never set TC; the chase drops the upstream TC bit
- Where: `dns_proxy/pfb_dns_proxy.py:245` (`_edns_for`), `:250-260` (`_error` / `_answer`), `:398-402` (chase), `:406` (`_send`), `:575` (`_UdpServer`); `dns_proxy/dnswire.py:123` (`make_opt`).
- What is wrong: Unbound truncates a UDP reply to the client's buffer (512 with no OPT, otherwise the OPT class) and sets TC. The proxy encodes its own messages with no size check and never sets TC. The SafeSearch chase asks Unbound for 1232 bytes and keeps whatever answer RRs parsed. It ignores the chase reply's TC bit and keeps `planted.rep.flags`. A relayed reply keeps Unbound's TC.
- Scenario: a UDP client with no EDNS, or a small EDNS size, possibly with DO set, asks for a SafeSearch CNAME name. Or the module answers with a large message (sinkhole with extras, noAAAA SOA, or a chase that appends every target RR including RRSIGs). Or the chase reply has TC set but carries one A record.
- Consequence: an oversized datagram is dropped, or a partial answer looks final. The client does not retry over TCP, the name times out, or the client caches an incomplete signed answer. If the truncated part held the A record, the module serves the baked address instead of live data.
- Sources: external-contracts:1, internal-interactions:1, local-logic:C2, sibling-parity:2, state-consistency:5
- Cleanup: no

### A-10. Replies the proxy builds drop EDNS options (COOKIE, ECS) and always advertise 1232
- Where: `dns_proxy/pfb_dns_proxy.py:245` (`_edns_for`), `dns_proxy/dnswire.py:123` (`make_opt`); relay at `pfb_dns_proxy.py:414`.
- What is wrong: `_edns_for` keeps only the OPT's presence and the DO bit. It writes an empty-rdata OPT with UDP size 1232. Unbound's `error_encode` and mesh reply echo the client's options, and relayed replies keep them. The chase query is built the same way, so it carries no client ECS.
- Scenario: a client sends a DNS COOKIE (possibly learned from an Unbound with `answer-cookie: yes`, which defaults to no), or ECS. The name is blocked, a SafeSearch CNAME, or gets a FORMERR or SERVFAIL from the proxy.
- Consequence: under RFC 7873 §5.3, a cookie-expecting client drops the block, SafeSearch, FORMERR or SERVFAIL reply, so the blocked name times out. The chase resolves without the client's ECS. The 1232 size ignores Unbound's `edns-buffer-size`.
- Sources: external-contracts:11, internal-interactions:2, sibling-parity:3
- Cleanup: no

### A-11. An OPT with VERSION ≠ 0 is answered as EDNS(0); BADVERS is never produced
- Where: `dns_proxy/pfb_dns_proxy.py:245`.
- What is wrong: `_edns_for` reads only bit 15 of the OPT TTL. `make_opt` writes VERSION 0 and extended RCODE 0. RFC 6891 §6.1.3 requires BADVERS. A relayed reply would carry Unbound's BADVERS.
- Scenario: a query with OPT VERSION=1.
- Consequence: the client gets a version-0 answer and cannot learn the server's EDNS level.
- Sources: external-contracts:2
- Cleanup: no

### A-12. A query with two or more OPT RRs is processed instead of getting FORMERR
- Where: `dns_proxy/pfb_dns_proxy.py:336`, `dns_proxy/dnswire.py:280`.
- What is wrong: `parse` appends every OPT. `_edns_for` uses the first. Nothing counts `TYPE_OPT`. RFC 6891 §6.1.1 says such a query MUST get FORMERR.
- Scenario: one question and two OPTs that disagree on size, version or DO, with 8 RRs or fewer in total.
- Consequence: a message the standard rejects is filtered or forwarded, and the proxy silently picks the first OPT.
- Sources: external-contracts:3
- Cleanup: no

### A-13. `_error` ORs the rcode into the flags with no 4-bit mask
- Where: `dns_proxy/pfb_dns_proxy.py:252`.
- What is wrong: the code is `flags = QR|RA|(RD|CD)|rcode`. An rcode of 16 or more spills into the CD bit (`0x10`), and the on-wire rcode becomes 0. No extended rcode is written to the OPT.
- Scenario: a caller sets `return_rcode` above 15. No caller does today.
- Consequence: the client sees a low rcode with CD forced on.
- Sources: local-logic:C16
- Cleanup: no

### A-14. `rep.security` set by the module is never read by the proxy
- Where: `dns_proxy/unbound_shim.py:158`, `pfb_unbound.py:7307` (and `:7347`, `:7426`, `:7468`, `:7508`, `:7656`); `dns_proxy/pfb_dns_proxy.py:256-260`.
- What is wrong: `_answer` builds flags from QR, RA, AA and the query's RD/CD. It does not consult `security`.
- Scenario: the module stamps `sec_status_insecure`, or leaves a synthesized answer unchecked.
- Consequence: the stamp does not change the packet. It cannot SERVFAIL an unchecked answer the way Unbound's validator would.
- Sources: cleanup:9
- Cleanup: no

## Wire codec (`dnswire`)

### A-15. Forward compression pointers are rejected although RFC 1035 allows them
- Where: `dns_proxy/dnswire.py:221`; locked in by `test_dnswire.py:172`.
- What is wrong: a pointer with `target >= cur` raises `WireError`. RFC 1035 §4.1.4 does not require pointers to point backward.
- Scenario: a query or upstream reply contains a forward pointer, which is legal but uncommon.
- Consequence: a query gets FORMERR (`pfb_dns_proxy.py:343`). An upstream reply or chase reply becomes SERVFAIL (`:377`).
- Sources: external-contracts:4
- Cleanup: no

### A-16. The comment on the 127-hop limit gives the wrong reason
- Where: `dns_proxy/dnswire.py:77`, `:201-225`.
- What is wrong: the comment says a name has at most 127 labels. The code counts pointer hops. A backward chain longer than 127 hops can still expand to a short legal name.
- Scenario: a question name made of 128 chained pointers that ends in one label.
- Consequence: `WireError` becomes FORMERR. A 100-pointer chain is accepted.
- Sources: claims-vs-code:C10
- Cleanup: no

### A-17. Names inside rdata of types outside `_NAME_LAYOUTS` keep compression pointers
- Where: `dns_proxy/dnswire.py:61-73` (`_NAME_LAYOUTS`), `:242` (`_expand_rdata`), `:330-333` (`encode` copies rdata unchanged); `dns_proxy/pfb_dns_proxy.py:401-402`, `:256-260`.
- What is wrong: names are expanded only for the RFC 1035 types (NS, CNAME, SOA, PTR, MX, MD, MF, MB, MG, MR, MINFO). SRV, DNAME, NAPTR, SVCB, HTTPS and RRSIG signer names are copied with their pointers still in place. Unbound's pythonmod hands the module uncompressed rdata.
- Scenario: Unbound returns a compressed name inside one of those types. Either the module reads it, or the chase (`MODULE_RESTART_NEXT`) re-encodes the RR into a new packet. DNAME on an A/AAAA answer is the realistic chase case.
- Consequence: `convert_other` reads `"Unknown"` where the module inside Unbound sees the name, which affects reply logging. Re-encoded rdata points at offsets in the old packet, so the client gets a corrupt record. A/AAAA and the expanded types are unaffected.
- Sources: external-contracts:6, local-logic:C13, state-consistency:4
- Cleanup: no

### A-18. TXT rdata is parsed with `shlex.split`, not the zone-file character-string grammar
- Where: `dns_proxy/dnswire.py:340` (`_txt_rdata`); caller `pfb_unbound.py:7501`.
- What is wrong: `shlex` posix rules differ from `sldns_str2wire` and RFC 1035 §5.1. Embedded quotes are stripped. `\DDD` stays as a backslash plus digits. An unmatched quote raises.
- Scenario: legacy DNS TXT control is on and `control_msg` contains quotes, a `\DDD` escape, or an unmatched quote.
- Consequence: the TXT the client gets is not what the module wrote. With an unmatched quote, `set_return_msg` returns False, `MODULE_ERROR` follows, and the client gets SERVFAIL.
- Sources: external-contracts:7
- Cleanup: no

### A-19. `qname_list` keeps an embedded NUL where Unbound's `GetNameAsLabelList` truncates
- Where: `dns_proxy/unbound_shim.py:179`; reader `pfb_unbound.py:2755` (`get_tld`).
- What is wrong: the shim decodes each raw label as UTF-8, so a NUL stays in the string. Unbound's `PyString_FromString` stops at the NUL.
- Scenario: a TLD label of `com\x00x`.
- Consequence: the TLD allow-list and HSTS checks see a different label than the same module sees inside Unbound.
- Sources: external-contracts:5
- Cleanup: no

### A-20. An RRSIG placed before its RRset becomes its own RRset and changes the CNAME walk
- Where: `dns_proxy/unbound_shim.py:210-216`; reader `pfb_unbound.py:7538`.
- What is wrong: an RRSIG is attached only if the covered RRset already exists. If the signature comes first, it becomes a separate `RRSIG` RRset. Unbound matches signatures regardless of order.
- Scenario: a DNSSEC answer section ordered RRSIG then CNAME, where the CNAME target is listed and `python_cname` is on.
- Consequence: `an_numrrsets` is 2, so the CNAME walk runs and the name is blocked. The same RRs in the other order are relayed. Wire order decides blocking.
- Sources: local-logic:C5
- Cleanup: no

### A-21. `qstate.query_flags` holds wire header bits, not PKT_* bits
- Where: `dns_proxy/pfb_dns_proxy.py:353`, `dns_proxy/unbound_shim.py:42`.
- What is wrong: `module_qstate` stores `query.flags` (wire RD is `0x0100`), while `PKT_RD` is 8. `set_return_msg` converts PKT_* bits to wire bits, but nothing converts in the other direction.
- Scenario: code tests `qstate.query_flags & PKT_RD`. The shipped `operate` does not read the field today.
- Consequence: a recursive query looks non-recursive to a later edit that trusts the field.
- Sources: local-logic:C10
- Cleanup: no

### A-22. NXDOMAIN reaches the module as `return_rcode` 0
- Where: `dns_proxy/pfb_dns_proxy.py:368`; reader `pfb_unbound.py:3569`.
- What is wrong: `base_rcode` is 0 for both NOERROR and NXDOMAIN. The comment says this matches Unbound's iterator, which was not checked.
- Scenario: an upstream NXDOMAIN with a non-empty answer section, which the module does not replace.
- Consequence: if the iterator really sets 3, the reply log shows addresses or the heuristic instead of `NXDOMAIN`. The client still gets NXDOMAIN.
- Sources: local-logic:C12
- Cleanup: no

## Upstream reply handling

### A-23. The UDP upstream reply is matched by id only (recycled port, spoofed off-box upstream)
- Where: `dns_proxy/pfb_dns_proxy.py:604-628` (`_ReplyCatcher`, `_forward_udp`), `:360`, `:373-374`.
- What is wrong: the first datagram whose first two bytes equal the query id is accepted. QR, the question and bailiwick are not checked. The client's own id is sent upstream. UDP has no TIME_WAIT, so a closed connected socket's port can be reused at once.
- Scenario: query A times out and query B, with the same id, reuses A's local port before A's late reply arrives. Or `--upstream` is off-box and an attacker who sees the query spoofs a reply with that id.
- Consequence: the client gets another query's or the attacker's answer and caches it.
- Sources: concurrency:4, security:8
- Cleanup: no

### A-24. A 2–11 byte UDP datagram that starts with the id is taken as the reply
- Where: `dns_proxy/pfb_dns_proxy.py:604`.
- What is wrong: `data[:2] == query_id` completes the future. There is no 12-byte header check and no QR check.
- Scenario: a short datagram with the id arrives before the real reply.
- Consequence: in module mode the parse fails and the client gets SERVFAIL. With `--no-module` the short bytes go to the client. The real reply is ignored.
- Sources: local-logic:C6
- Cleanup: no

### A-25. The TCP/DoT upstream reply is not matched to the query id
- Where: `dns_proxy/pfb_dns_proxy.py:653-654` (`_TcpUpstream.__call__`); compare `:604-606`.
- What is wrong: the next length-prefixed message is returned without checking its id or question. UDP does check the id. `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives` pins only the UDP side.
- Scenario: the stream to Unbound gets out of step (Unbound writes two messages, or a length is read from the wrong offset) while the connection is reused.
- Consequence: this query, and every later query on that connection, can be answered with another message. If the client drops the wrong id, the query times out with no SERVFAIL.
- Sources: local-logic:C7, sibling-parity:6, state-consistency:10
- Cleanup: no

### A-26. A first upstream reply that fails to parse is discarded instead of relayed
- Where: `dns_proxy/pfb_dns_proxy.py:365`, `:373-374`, `:377`.
- What is wrong: the reply is parsed before the relay decision. A `WireError` turns the query into SERVFAIL.
- Scenario: the module returns `MODULE_WAIT_MODULE`, and Unbound's reply is usable by the client but not by `dnswire.parse`.
- Consequence: the client loses a reply that did arrive.
- Sources: state-consistency:2
- Cleanup: no

## SafeSearch CNAME chase and module cache

### A-27. The chase reply is not validated (rcode, question, owner names)
- Where: `dns_proxy/pfb_dns_proxy.py:384-404`, `:401`; `pfb_unbound.py:7269-7283`.
- What is wrong: any parseable chase reply contributes all its answer RRs. The rcode, TC, question and owner names are ignored, and the planted NOERROR flags are kept.
- Scenario: Unbound answers the target with SERVFAIL, REFUSED or NXDOMAIN but still includes an A/AAAA. Or the answer section has an A for another name.
- Consequence: the client gets NOERROR with those addresses instead of the baked IP or the error, possibly for an unrelated owner.
- Sources: local-logic:C4, security:9
- Cleanup: no

### A-28. The chase is always RD=1, CD=0, whatever the client sent
- Where: `dns_proxy/pfb_dns_proxy.py:399`, `:258`.
- What is wrong: the chase message is `Message(random_id, RD, [target], OPT)`. The client's RD=0 is ignored and CD is not copied. DO is copied. `_answer` then echoes the client's RD and CD.
- Scenario: a CD=1 or RD=0 query for a SafeSearch CNAME name.
- Consequence: the target is validated anyway, so a DNSSEC failure becomes the baked IP while CD is echoed. An RD=0 query still triggers recursion.
- Sources: local-logic:C3, state-consistency:3
- Cleanup: no

### A-29. An unparseable chase reply is SERVFAIL, not the baked-address fallback
- Where: `dns_proxy/pfb_dns_proxy.py:401`, `:377-381`.
- What is wrong: a `WireError` from the chase parse reaches `resolve`'s `except`, which sets `MODULE_ERROR` and answers SERVFAIL. The docstring says a chase that finds nothing leaves the CNAME so the baked pass can run. The inline comment calls SERVFAIL intentional.
- Scenario: the chase reply is a zero-length TCP body or a malformed datagram.
- Consequence: the client gets SERVFAIL, not the baked SafeSearch address.
- Sources: state-consistency:1
- Cleanup: no

### A-30. A silent or SERVFAIL chase falls back to the baked address without logging
- Where: `dns_proxy/pfb_dns_proxy.py:400`.
- What is wrong: a `None` reply, or a parsed reply with no addresses, becomes an empty answer list. The module then answers NOERROR with the baked address. Unlike the normal path, there is no `no reply from Unbound` line.
- Scenario: a SafeSearch CNAME name while Unbound is silent or returns SERVFAIL.
- Consequence: those names look healthy during an upstream outage, and nobody is told the fallback ran.
- Sources: failure-paths:8
- Cleanup: no

### A-31. A chase holds a slot for two upstream timeouts
- Where: `dns_proxy/pfb_dns_proxy.py:375`, `:384`.
- What is wrong: `resolve` and `_chase_cname` each wait `self.timeout`. No shared deadline covers the pair.
- Scenario: both lookups are slow or silent.
- Consequence: a UDP or TCP slot is held for up to 10 s at the default, so the cap fills twice as fast during a burst.
- Sources: resources:6
- Cleanup: no

### A-32. The no-op `storeQueryInCache` causes a re-chase on every query, while Unbound caches the unfiltered answer
- Where: `dns_proxy/unbound_shim.py:7-11`, `:110-115`; `pfb_unbound.py:7348-7382`, `:7517-7520`; `pfblockerng.inc:12488-12490`.
- What is wrong: the store returns True and keeps nothing, so the module always takes `MODULE_RESTART_NEXT`. The original query was already forwarded, so Unbound caches the pre-redirect or unfiltered answer. Unbound never sees `no_cache_store` for bypassed clients, and `invalidateQueryInCache` removes nothing.
- Scenario: SafeSearch CNAME names (for example `duckduckgo.com`), repeated queries, a bypassed client, or a local query to `127.0.0.1:5354` or `unbound-control lookup`.
- Consequence: every such lookup pays for two resolutions. Unbound's cache and port 5354 serve the unsafe or unfiltered address for names the proxy rewrites. A bypassed client's answer is cached against the module's intent.
- Sources: internal-interactions:4, state-consistency:7
- Cleanup: no

### A-33. `reply_cache` and `reply_local` are registered but never fired
- Where: `dns_proxy/unbound_shim.py:103-104`, `:346-355`; `dns_proxy/pfb_dns_proxy.py:411-413`; `pfb_unbound.py:3637-3648`, `:3849`, `:3863`, `:7691-7693`.
- What is wrong: `fire_reply_callback` is called only with `"reply"` or `"reply_servfail"`. Cache hits and local-data answers go through `operate`'s MODDONE path and are logged as `reply`. The shim comment says these callbacks fire inside Unbound, but in proxy mode Unbound loads only the observer, so they do not fire there either.
- Scenario: DNS reply logging is on, a name is queried twice, or a host override is looked up.
- Consequence: `dns_reply.log` shows no `cache` or `local` rows. The cache-TTL conversion never runs. Filters keyed on those types come up empty.
- Sources: cleanup:8, internal-interactions:3, sibling-parity:5, state-consistency:6
- Cleanup: no

## Command line and startup

### A-34. `parse_hostport` misreads unbracketed IPv6
- Where: `dns_proxy/pfb_dns_proxy.py:179`; checked only for "does not raise" at `:689`.
- What is wrong: `rpartition(":")` makes the last all-digit field the port.
- Scenario: `--upstream ::1` gives host `:`/`::` and port 1. `2001:db8::53` gives host `2001:db8:` and port 53. `[]:53` gives host `""`.
- Consequence: every forwarded query goes to the wrong endpoint and gets SERVFAIL, while the proxy looks healthy.
- Sources: external-contracts:8, local-logic:C1
- Cleanup: no

### A-35. `--timeout` accepts 0, negatives, NaN and inf
- Where: `dns_proxy/pfb_dns_proxy.py:678` (`type=float`); used at `:625`, `:647`, `:741`.
- What is wrong: the value has no range check.
- Scenario: `--timeout 0`, `-1`, `nan`, `inf`, or a very large value.
- Consequence: `<= 0` gives an immediate SERVFAIL for every forwarded query. NaN makes `selectors.select` raise `ValueError` (reproduced on CPython 3.13), so the loop dies and `daemon -R 5` relaunches into the same crash every 5 s. With inf, a black-holed upstream holds all 512 UDP and 128 TCP slots.
- Sources: local-logic:C8, resources:4
- Cleanup: no

### A-36. `--timeout` is a parameter every caller leaves at the default
- Where: `dns_proxy/pfb_dns_proxy.py:678`, help at `:15`.
- What is wrong: the rc line and the tests never pass it. Tests build `Frontend(..., timeout=...)` directly.
- Scenario: production always sees 5.0.
- Consequence: the argument and its help line could be a constant.
- Sources: cleanup:2
- Cleanup: yes

### A-37. Four `Frontend`/`serve` parameters exist only for tests
- Where: `dns_proxy/pfb_dns_proxy.py:303`, `:707`, `:741`, `:752-753`.
- What is wrong: `max_udp_inflight`, `max_tcp_clients`, `stop` and `on_ready` are never passed in production.
- Scenario: `main` calls `serve(parse_args())`.
- Consequence: about 15 lines could go if tests patched the constants and waited on the listen line.
- Sources: cleanup:3
- Cleanup: yes

### A-38. `--no-module` and its whole path are unreachable from the packaged service
- Where: `dns_proxy/pfb_dns_proxy.py:347-352`, `:687`, `:736`, docstring `:18-28`; `pfblockerng.inc:4061`, `:12532`; `test_no_module.py`; `test_integration_unbound.py:383-444`; `test_privilege_drop.py:47`, `:256`.
- What is wrong: the rc script never passes `--no-module`. Only tests use it.
- Scenario: the proxy is started by the package.
- Consequence: the flag, the branch, the docstring, about 320 lines in `test_no_module.py` and parts of two other tests could be removed. Issue #3515's mode table asks for this mode.
- Sources: cleanup:1
- Cleanup: yes

### A-39. Without `--user`, the process stays root and executes code from `--module-dir`
- Where: `dns_proxy/pfb_dns_proxy.py:686`, `:723-736`; `dns_proxy/unbound_shim.py:437-456`.
- What is wrong: `install` puts `--module-dir` (default `/var/unbound`) first on `sys.path` and executes `pfb_unbound.py` from it. Without `--user` this runs as root.
- Scenario: a hand-run or hand-written rc start without `--user`, and a writer of `/var/unbound` (the unbound user) plants `pfb_unbound.py` or a stdlib-shadowing `json.py`.
- Consequence: the directory writer gets root. The packaged line passes `--user unbound`, which limits this to the unbound uid.
- Sources: security:6
- Cleanup: no

### A-40. `drop_privileges` installs an empty supplementary group list
- Where: `dns_proxy/pfb_dns_proxy.py:149-155` (docstring `:21-23`); rc `pfblockerng.inc:4061`.
- What is wrong: the code calls `os.setgroups([])` and never `initgroups`. The docstring says the groups are set to NAME's, and that root-to-root changes nothing.
- Scenario: `--user unbound` where access to `/var/unbound`, the DNSBL files or the logs comes from a supplementary group. Or `--user root` while the process has supplementary groups.
- Consequence: those opens fail after the drop (init, logging or list reloads fail, and queries SERVFAIL or go unlogged), and root-to-root does change something.
- Sources: claims-vs-code:C5, local-logic:C9
- Cleanup: no

### A-41. The stderr sink can recurse when the log directory is writable but `py_error.log` is not
- Where: `dns_proxy/pfb_dns_proxy.py:104` (`ensure_stderr_sink`); `pfb_unbound.py:1601`.
- What is wrong: `basicConfig` is skipped when the directory is writable. `init_standard` fails to open the file, swallows `IOError` and still points `sys.stderr` at a logger with no handler. The last-resort handler writes to `sys.stderr` and recurses.
- Scenario: a full disk, a quota, or a directory named `py_error.log`.
- Consequence: every error is replaced by a `RecursionError` traceback, and the original message is lost.
- Sources: failure-paths:1
- Cleanup: no

### A-42. `unbound_shim.install` runs `chdir` outside its rollback `try`
- Where: `dns_proxy/unbound_shim.py:443`.
- What is wrong: `_saved`, the builtins patch and the `sys.path` insert are done before `os.chdir`, which is not covered by the `try` that calls `uninstall`.
- Scenario: `--module-dir` does not exist.
- Consequence: the process exits with a traceback and the daemon restarts it every 5 s. An in-process caller that calls `install` again gets `shim already installed`.
- Sources: failure-paths:13
- Cleanup: no

### A-43. `main` reports only `DropError`/`ListenError` as one-line errors
- Where: `dns_proxy/pfb_dns_proxy.py:765`.
- What is wrong: a `boot` failure (`init_standard` returns False, an import error, a `chdir` failure) is not caught.
- Scenario: `pfb_unbound.py` is missing.
- Consequence: the operator gets a traceback instead of the one-line reason, and `daemon -r -R 5` relaunches the crash every 5 s.
- Sources: failure-paths:17
- Cleanup: no

### A-44. `stop` suppresses only `FileNotFoundError` when it unlinks the observer socket
- Where: `dns_proxy/pfb_dns_proxy.py:498`.
- What is wrong: any other `OSError` leaves `serve`'s `finally` before `shutdown`/`deinit`.
- Scenario: the socket cannot be unlinked.
- Consequence: watchers are not signalled, the status ledger is not closed, and a traceback replaces a clean shutdown.
- Sources: failure-paths:16
- Cleanup: no

### A-45. The sockets are bound before a module boot that may block, so a stuck boot holds port 53
- Where: `dns_proxy/pfb_dns_proxy.py:729`.
- What is wrong: `serve` binds, then runs `boot`/`init_standard`, then `serve_listeners`. `daemon -r` restarts only a process that has exited.
- Scenario: `init_standard` blocks in sqlite or file I/O.
- Consequence: port 53 is taken and not answered, and the supervisor does not restart the process.
- Sources: failure-paths:12
- Cleanup: no

### A-46. The comment "no UDP datagram is lost while the module boots" is false once the buffer fills
- Where: `dns_proxy/pfb_dns_proxy.py:207-208`; `boot` at `:736`, `serve_listeners` at `:743`.
- What is wrong: the kernel receive buffer is finite while `boot` imports the module and runs `init_standard`.
- Scenario: the proxy is enabled while a UDP burst is arriving.
- Consequence: the kernel drops datagrams and those clients get silence.
- Sources: claims-vs-code:C9
- Cleanup: no

## DoT

### A-47. A `TimeoutError` from the client drain or the TLS handshake escapes the handler and logs a traceback
- Where: `dns_proxy/pfb_dns_proxy.py:520-548` (`wait_for(writer.drain(), TCP_IDLE_TIMEOUT)` at `:546`; `start_tls(..., ssl_handshake_timeout=10)`); `test_hostile.py:1`.
- What is wrong: the outer handler catches only `OSError`. The `finally` closes the connection, but the exception escapes the protocol task. The docstring says a timed-out handshake "just closes", and the hostile module promises one log line. failure-paths reports that CPython's handshake timeout raises `ConnectionAbortedError`, which is an `OSError`. claims-vs-code says the handshake raises `TimeoutError`.
- Scenario: a TCP/DoT client stops reading after the proxy writes. Or a DoT handshake stalls for 10 s.
- Consequence: the drop is correct, but asyncio logs a traceback for every stalled client, which looks like a crash and grows the log.
- Sources: claims-vs-code:C8, failure-paths:3
- Cleanup: no

### A-48. DoT handshake failures are never logged
- Where: `dns_proxy/pfb_dns_proxy.py:535`, `:547`; `dns_proxy/pfsense_dot.py:50`.
- What is wrong: `SSLError` and `ConnectionAbortedError` are `OSError`s, which the handler catches and passes. asyncio logs them only in debug mode.
- Scenario: the certificate loads, but every handshake fails (expired certificate, a client alert, or a chain without a CA).
- Consequence: DoT looks up but every DoT client fails, with no log line. Plain DNS hides the outage.
- Sources: failure-paths:2
- Cleanup: no

### A-49. An invalid `tlsport` silently becomes 853
- Where: `dns_proxy/pfsense_dot.py:84`; pinned by `test_tls_port_is_pfsenses_tlsport_and_falls_back_to_853_when_it_is_not_a_port`.
- What is wrong: a value that is not a port, such as `85399`, falls back to 853 with no error.
- Scenario: `unbound/tlsport` has a typo and `--dot` is on.
- Consequence: DoT is served on 853, and clients aimed at the intended port fail with no log.
- Sources: failure-paths:10
- Cleanup: no

### A-50. Two `DotConfigError` messages do not name the config file
- Where: `dns_proxy/pfsense_dot.py:24-25`, `:90-94`, `:110-113`; logged at `dns_proxy/pfb_dns_proxy.py:702-703`.
- What is wrong: the class docstring promises the file name. `_refuse_passphrase` and the `load_cert_chain` `OSError` path omit it.
- Scenario: a passphrase-protected key, or a certificate/key pair that OpenSSL refuses.
- Consequence: the log line does not name config.xml.
- Sources: claims-vs-code:C6
- Cleanup: no

### A-51. Certificate and port changes do not reach a running proxy
- Where: `dns_proxy/pfb_dns_proxy.py:724`; `dns_proxy/pfsense_dot.py:62-87`, `:97-114`; `pfblockerng.inc:4040`, `:4131-4143`; `pfb-body.md:60`.
- What is wrong: the TLS context is built once. `pfb_dns_proxy_ensure_running` restarts only when the rc bytes change, and the DoT rc text does not change when the certificate does. The PR's known limit says an apply performs the restart.
- Scenario: the Resolver certificate is renewed or replaced, or `tlsport` changes, and an apply follows that changes nothing else.
- Consequence: DoT keeps the old key or port until some other restart, so a revoked key stays in use.
- Sources: claims-vs-code:C12, state-consistency:11
- Cleanup: no

### A-52. A duplicate CA `refid` keeps the last `<ca>`
- Where: `dns_proxy/pfsense_dot.py:50-58`.
- What is wrong: CAs are put in a dict keyed by `refid` in document order.
- Scenario: two `<ca>` nodes share a `refid`.
- Consequence: the wrong chain is presented to DoT clients.
- Sources: state-consistency:14
- Cleanup: no

## Observer (`pfb_upstream_observer.py`) and reports

### A-53. The observer turns every event other than new, pass and moddone into `MODULE_ERROR`
- Where: `dns_proxy/pfb_upstream_observer.py:7-12`, `:70-77`; `dns_proxy/unbound_shim.py:57`.
- What is wrong: `module_event_reply`, `noreply`, `capsfail` and `error` set `MODULE_ERROR`, while the docstring says the observer changes nothing. `test_the_observer_is_a_pass_through_in_unbounds_module_chain` expects this (`any-other-event`).
- Scenario: Unbound delivers one of those events to the script.
- Consequence: the query fails instead of passing through. Whether pythonmod delivers these events was not checked.
- Sources: claims-vs-code:C11, local-logic:C14
- Cleanup: no

### A-54. The observer socket is world-usable between `bind` and `chmod`, and `chmod` follows symlinks
- Where: `dns_proxy/pfb_dns_proxy.py:433-448` (`serve_observer`); acceptance `:267-291`, `dns_proxy/unbound_shim.py:358-367`; effect `pfb_unbound.py:3291-3320`, `:3918-3944`.
- What is wrong: after `bind` the inode has mode `0777 & ~umask` until `os.chmod(path, 0o600)`. There is no `fchmod`, no umask tightening and no sender check. `chmod` by path follows a symlink. `json.loads` runs before the size caps.
- Scenario: a local user sends one datagram during that window. Or, when the proxy runs as root, the unbound user swaps the path for a symlink between `bind` and `chmod`.
- Consequence: a forged `Upstream_Block` log row and a counter bump for any client and qname. A root-owned file elsewhere can be chmodded to `0600`. A huge datagram stalls the loop during parsing.
- Sources: external-contracts:10, local-logic:C15, security:7
- Cleanup: no

### A-55. Replacing the observer socket is check-then-act
- Where: `dns_proxy/pfb_dns_proxy.py:437`.
- What is wrong: `lstat`, `unlink`, `bind` and `chmod` are separate steps in a directory the unbound user can write, and they run after the privilege drop.
- Scenario: a second proxy or another unbound-uid process replaces or binds the path between those steps.
- Consequence: upstream-block detection is off, or reports go to another socket. A file that appeared at the path is deleted.
- Sources: concurrency:5
- Cleanup: no

### A-56. Observer reports are lost silently
- Where: `dns_proxy/pfb_upstream_observer.py:91-94`; `dns_proxy/pfb_dns_proxy.py:420-431`.
- What is wrong: an `OSError` from `sendto` (missing socket, `EACCES`, `ENOBUFS`/`EAGAIN`) is passed with no warning. The proxy's latch covers only malformed reports.
- Scenario: the datagram buffer fills while the proxy is busy, or the socket's owner differs from Unbound's uid.
- Consequence: upstream-block lines, the Upstream counter and the forwarding gate silently stop.
- Sources: failure-paths:4, state-consistency:8
- Cleanup: no

### A-57. The malformed-report warning fires once per process
- Where: `dns_proxy/pfb_dns_proxy.py:427`.
- What is wrong: after the first malformed report, every later one is dropped without a log, even one with a different defect.
- Scenario: one garbage datagram, followed by a persistent observer bug.
- Consequence: detection stays broken for the life of the process.
- Sources: failure-paths:5
- Cleanup: no

### A-58. The report option caps drop the whole report
- Where: `dns_proxy/pfb_dns_proxy.py:96` (`MAX_REPORT_OPTION_HEX = 8192`), `:275`; `dns_proxy/pfb_upstream_observer.py:89`.
- What is wrong: the observer sends every option uncapped. The proxy rejects a report with more than 8 options or one option over 4096 bytes. The comment says 4 KiB exceeds a UDP reply, but TCP replies can be larger.
- Scenario: a TCP upstream answer with a large option or padding, or a ninth option, alongside a block EDE.
- Consequence: the block is not logged and the counter does not move. After the first warning, the drops are silent.
- Sources: resources:14, sibling-parity:10
- Cleanup: no

### A-59. A link-local client address with `%zone` is rejected
- Where: `dns_proxy/pfb_upstream_observer.py:85`, `dns_proxy/pfb_dns_proxy.py:280`.
- What is wrong: Unbound's `getnameinfo` string may include `%zone`, and `ipaddress.ip_address` rejects it.
- Scenario: a link-local IPv6 client.
- Consequence: the report counts as malformed, and that client's upstream blocks are not logged.
- Sources: external-contracts:12
- Cleanup: no

### A-60. A report with an empty client is attributed to 127.0.0.1
- Where: `dns_proxy/pfb_dns_proxy.py:279`; `pfb_unbound.py:3903`.
- What is wrong: `"client": ""` skips validation, and `_client_ip_from_qstate` maps a falsy address to `127.0.0.1`.
- Scenario: an upstream response with no mesh reply (a prefetch).
- Consequence: the block log and the counter credit localhost.
- Sources: failure-paths:9
- Cleanup: no

### A-61. The upstream-block log is not tied to the reply the client got
- Where: `dns_proxy/pfb_dns_proxy.py:360-363`, `:420-431`.
- What is wrong: the report is logged when it arrives, independently of the client's `wait_for`.
- Scenario: the upstream is slower than `--timeout`.
- Consequence: `dnsbl.log` records a block for a client that received SERVFAIL, or the log line arrives late.
- Sources: state-consistency:9
- Cleanup: no

### A-62. Upstream silence is logged once per query with no cap
- Where: `dns_proxy/pfb_dns_proxy.py:349`, `:361`, `:377`; comment at `:621`.
- What is wrong: every `None` from `forward`, including EMFILE, logs a warning. Exceptions log a full traceback per query. The comment says the caller logs "once".
- Scenario: Unbound is down, or `--upstream` returns non-DNS.
- Consequence: about `512/timeout` lines per second go to `dns_proxy.log` until the disk fills (which then feeds A-41).
- Sources: failure-paths:7, resources:8
- Cleanup: no

## TCP framing and sizes

### A-63. A reply longer than 65535 bytes kills the TCP handler with `struct.error`
- Where: `dns_proxy/pfb_dns_proxy.py:545`; `dns_proxy/dnswire.py:299`.
- What is wrong: `struct.pack("!H", len(reply))` is not guarded, and `struct.error` is not an `OSError`. `_txt_rdata` has no limit on the total rdata size.
- Scenario: the chase adds a CNAME to a near-maximum answer, or the module builds a huge TXT.
- Consequence: the client gets a reset and a traceback is logged.
- Sources: failure-paths:14, resources:13, security:10
- Cleanup: no

### A-64. A TCP frame that is too short, or has QR set, is consumed and never answered
- Where: `dns_proxy/pfb_dns_proxy.py:543`, `:334`.
- What is wrong: the proxy writes only when `resolve` returns bytes.
- Scenario: a client sends a frame shorter than 12 bytes, or a response, then waits. Or it pipelines a real query behind it.
- Consequence: the client blocks for 30 s, or matches the next answer to the wrong request.
- Sources: local-logic:C17
- Cleanup: no

### A-65. The 30 s idle timer is per read, so a slot can be held for 60 s, or 70 s on DoT
- Where: `dns_proxy/pfb_dns_proxy.py:85`, `:536-537`.
- What is wrong: the length read and the body read each get their own 30 s timer.
- Scenario: a client handshakes, waits 29 s, sends a 2-byte length, then stops.
- Consequence: the slot is held for about 60 s (70 s with DoT), and 128 clients can rotate to keep the cap full.
- Sources: resources:7
- Cleanup: no

### A-66. Creating the UDP upstream socket is not covered by `--timeout`
- Where: `dns_proxy/pfb_dns_proxy.py:613`.
- What is wrong: `create_datagram_endpoint` is awaited without `wait_for`. A hostname upstream calls `getaddrinfo` in the executor, which cancellation cannot stop.
- Scenario: `--upstream` is a hostname and system DNS is slow.
- Consequence: the 512 cap fills, the executor jams, and `stop()` waits until SIGKILL.
- Sources: resources:5
- Cleanup: no

### A-67. A UDP query plus the PROXYv2 header can exceed one datagram
- Where: `dns_proxy/pfb_dns_proxy.py:624`; `dns_proxy/proxyv2.py:12`.
- What is wrong: there is no size check before `sendto` of `header + wire`.
- Scenario: a query close to 65507 bytes.
- Consequence: `OSError` is raised and the client gets SERVFAIL. No fd leaks.
- Sources: resources:12
- Cleanup: no

## Caps, listeners and logs

### A-68. One client can use the whole global UDP and TCP budget
- Where: `dns_proxy/pfb_dns_proxy.py:89-91`, `:523-525`, `:565-572`.
- What is wrong: the caps are process-wide, with no per-source limit or rate limit. A UDP slot is taken before parsing.
- Scenario: one host opens 128 idle TCP/DoT connections or sends 512 UDP queries, possibly with spoofed sources.
- Consequence: every other client is dropped or closed.
- Sources: security:2
- Cleanup: no

### A-69. A UDP query over the cap is dropped without a reply
- Where: `dns_proxy/pfb_dns_proxy.py:567-571`.
- What is wrong: at 512 in flight, the datagram is discarded with no SERVFAIL.
- Scenario: a burst of more than 512 queries.
- Consequence: the client waits out its own timeout, while TCP over the cap at least gets a reset.
- Sources: state-consistency:15
- Cleanup: no

### A-70. The overload log flags reset only at zero load
- Where: `dns_proxy/pfb_dns_proxy.py:508-514`, `:553-554`, `:567-588`.
- What is wrong: `tcp_overloaded`/`udp_overloaded` clear only when the count reaches 0.
- Scenario: the cap is hit, a slot frees, and the cap is hit again.
- Consequence: the second burst is not logged.
- Sources: state-consistency:13
- Cleanup: no

### A-71. A DoT flood is logged as a TCP flood
- Where: `dns_proxy/pfb_dns_proxy.py:508`.
- What is wrong: the shared cap's line always says `TCP client limit`.
- Scenario: a DoT handshake flood.
- Consequence: the operator looks at port 53.
- Sources: sibling-parity:7
- Cleanup: no

### A-72. Listening on all interfaces gives every address a listener and a 100-deep backlog outside the cap
- Where: `pfblockerng.inc:3984`; `dns_proxy/pfb_dns_proxy.py:213` (`backlog=100`).
- What is wrong: each address gets UDP and TCP sockets, plus DoT when enabled, and the kernel backlog is not counted in the 128 cap.
- Scenario: the Resolver listens on all interfaces, with many VIPs and DoT on.
- Consequence: the fd budget goes to listeners, then upstream sockets fail and forwarded queries SERVFAIL.
- Sources: resources:11
- Cleanup: no

### A-73. The listen addresses are a snapshot from apply time
- Where: `pfblockerng.inc:3977-3980`, `:4034-4038`; `dns_proxy/pfb_dns_proxy.py:230-238`.
- What is wrong: nothing rescans the interfaces.
- Scenario: a new VIP or DHCP address appears without an apply.
- Consequence: DNS sent to the new address gets no answer.
- Sources: state-consistency:12
- Cleanup: no

### A-74. UDP and TCP disagree on `IPV6_V6ONLY` on `::`
- Where: `dns_proxy/pfb_dns_proxy.py:170`, `:210-217`.
- What is wrong: `create_server` makes TCP v6-only. The UDP socket inherits the OS default, and `proxy_endpoints` writes `0.0.0.0` when the families differ.
- Scenario: `--listen ::` on Linux, where the default is dual-stack.
- Consequence: IPv4 clients get UDP but no TCP, and Unbound sees destination `0.0.0.0`. FreeBSD's default hides this.
- Sources: external-contracts:9, sibling-parity:9
- Cleanup: no

### A-75. `decisiondb_max = 0` makes the decision cache unbounded for the life of the process
- Where: `pfb_unbound.py:1692`, `:1915`, `:6481`.
- What is wrong: `_LruCache` never evicts when `maxsize <= 0`, and the proxy runs for weeks.
- Scenario: the ini sets 0 and clients query many distinct names.
- Consequence: memory grows until the process is killed.
- Sources: resources:10
- Cleanup: no

## Resolver move and package integration

### A-76. With the proxy on, Unbound answers unfiltered on loopback
- Where: `pfblockerng.inc:9871-9875`, `:12488-12490`; `dns_proxy/pfb_dns_proxy.py:346-374`.
- What is wrong: Unbound on `127.0.0.1:5354` (plain) and `:5353` (PROXYv2) loads no DNSBL module.
- Scenario: a local process queries 5354, or sends a forged PROXYv2 header to 5353.
- Consequence: it gets recursive answers with no DNSBL, SafeSearch or no-AAAA filtering.
- Sources: security:4
- Cleanup: no

### A-77. Turning the toggle on when the Resolver cannot be moved turns DNSBL off
- Where: `pfblockerng.inc:12273-12281`, `:9871-9875`.
- What is wrong: when the move is refused, the module is unloaded and the proxy is not started.
- Scenario: the listen port is 5353 or 5354, or Custom Options contain `port:`.
- Consequence: all clients get unfiltered DNS. Only a notice is shown.
- Sources: security:5
- Cleanup: no

### A-78. IPv4 access control after the move depends on pfSense code that is not in this tree
- Where: `pfblockerng.inc:12242`, `:12488`.
- What is wrong: IPv6 LANs are restored after the move, but IPv4 LANs and static routes are not. IPv4 relies on NAT-derived ACLs.
- Scenario: a routed IPv4 LAN or static route with no outbound NAT.
- Consequence: Unbound REFUSES those clients and the proxy relays REFUSED.
- Sources: internal-interactions:7
- Cleanup: no

### A-79. Checked-in `__pycache__` bytecode could shadow the source
- Where: `dns_proxy/__pycache__/*.cpython-313.pyc`.
- What is wrong: `.pyc` files are in the snapshot. Their headers match the sources today.
- Scenario: a later edit leaves a stale `.pyc`.
- Consequence: the bytecode runs instead of the reviewed source.
- Sources: security:11
- Cleanup: no

## PR and issue claims against the code

### A-80. The amended issue #3515 product (a separate pfB-DNS tab and mode table) is not what this head does
- Where: `pfb-issues.md:13-27`; `pfblockerng_dnsbl.php:2872-2893`; `pfblockerng.inc:4061`, `:12532-12535`.
- What is wrong: the issue as amended asks for a separate tab, no checkbox on the DNSBL page, a renamed setting, and a mode table with a proxy that loads no module. The head has a DNSBL-page checkbox, a Resolver move tied to DNSBL, and no `--no-module` in the rc line.
- Scenario: an operator follows the issue.
- Consequence: the tab and the independent enable do not exist. The PR body and the help text match the code, not the issue.
- Sources: claims-vs-code:C1
- Cleanup: no

### A-81. The issue says enabling writes `unbound/port` 5353, but the move keeps the Listen Port
- Where: `pfb-issues.md:13-14`, `:81-82`; `pfblockerng.inc:4042-4061`, `:12433-12490`.
- What is wrong: `unbound/port` is never written. The proxy binds the saved Listen Port.
- Scenario: the Resolver Listen Port is 1053.
- Consequence: the proxy listens on 1053, so the issue's "listens on 53" check fails.
- Sources: claims-vs-code:C2
- Cleanup: no

### A-82. "Toggle off restores every key" does not hold when the proxy survives the stop
- Where: `pfb-issues.md:83`; `pfblockerng.inc:12409-12416`.
- What is wrong: if a pid is still alive, the code returns without restoring the keys.
- Scenario: the proxy ignores TERM and KILL for 7 s.
- Consequence: the Resolver stays moved until the next apply.
- Sources: claims-vs-code:C3
- Cleanup: no

### A-83. "Behaviour unchanged with the setting off" does not hold; the service row is always registered
- Where: `pfb-body.md:5`, `pfb-issues.md:7`; `pfblockerng.xml:49-54`.
- What is wrong: the manifest always registers `pfb_dns_proxy`.
- Scenario: a default install.
- Consequence: a stopped service row appears in Status > Services. The PR's own known-limits section admits this.
- Sources: claims-vs-code:C4
- Cleanup: no

### A-84. "`--no-module` forwards every query" is false
- Where: `test_no_module.py:1-2`; `dns_proxy/pfb_dns_proxy.py:334-344`, `:687`; `pfblockerng_dnsbl.php:2880`.
- What is wrong: QR=1 packets are dropped. qdcount ≠ 1 and more than 8 RRs get FORMERR before the no-module branch.
- Scenario: `--no-module` with any of those packets.
- Consequence: the proxy answers or drops them, and Unbound never sees them.
- Sources: claims-vs-code:C7
- Cleanup: no

### A-85. "Unbound forces RA=1/AA=0" does not match `createResponse`
- Where: `pfb-body.md:31`, `pfb-issues.md:115`, `dns_proxy/pfb_upstream_observer.py:9-11`, `dns_proxy/pfb_dns_proxy.py:30-31`.
- What is wrong: in Unbound 1.24.2, `createResponse` clears CD and drops EDNS, and its RA/AA assignments are commented out. The reply encoder was not read.
- Scenario: a forwarded reply whose upstream RA or AA differs.
- Consequence: the rationale that "only the observer can tell" may be narrower than written.
- Sources: claims-vs-code:C14
- Cleanup: no

### A-86. The gate and smoke results the PR claims are not in the tree
- Where: `pfb-body.md:38-52`.
- What is wrong: the `GATES: PASS` record at `7d2b3b7fa`, the red→green proofs and the RUN_ID smoke artifacts are absent.
- Scenario: a reader tries to reproduce the evidence.
- Consequence: the claims cannot be checked from this head.
- Sources: claims-vs-code:C13
- Cleanup: no

## Cleanup (no wrong behaviour claimed)

### A-87. The shim injects Unbound surface that `pfb_unbound.py` never reads
- Where: `dns_proxy/unbound_shim.py:44-51`, `:67-70`, `:129-131`, `:159-165`, `:174-189`, `:214-245`, `:261-268`, `:292-293`, `:322-329`, `:416-419`; `test_unbound_shim.py:198-199`, `:233`, `:244`, `:257-262`, `:302`, `:328-342`.
- What is wrong: these names have no production reader: `PKT_AA/AD/CD/TC` with their `_PKT_WIRE` rows, `sec_status_bogus/secure`, `query_info.qname`/`qclass_str`, `rrset_count`, `ns_numrrsets`/`ar_numrrsets`, `authoritative`, `DNSMessage.default_ttl`/`.question`, `module_env.cfg`/`.worker`, `query_flags`, `ReplyAddr.port`/`client_port`, `rr_ttl` and `rrsig_count`.
- Scenario: the proxy boots the shipped module.
- Consequence: about 60–80 shim lines plus their tests could go.
- Sources: cleanup:4
- Cleanup: yes

### A-88. The IANA type numbers are written twice, in `dnswire` and in the shim
- Where: `dns_proxy/dnswire.py:22-31`, `dns_proxy/unbound_shim.py:29`.
- What is wrong: `TYPE_*` and `RR_TYPE_*` duplicate the same values, and `_TYPE_NAMES` uses a literal 33 instead of `TYPE_SRV`.
- Scenario: one copy is edited.
- Consequence: the two would diverge silently. They match today.
- Sources: cleanup:5
- Cleanup: yes

### A-89. Six obsolete RFC 1035 name layouts are never used
- Where: `dns_proxy/dnswire.py:63`.
- What is wrong: the MD, MF, MB, MG, MR and MINFO layouts are never classified or tested.
- Scenario: none in production.
- Consequence: six lines could be deleted.
- Sources: cleanup:6
- Cleanup: yes

### A-90. Duplicated test helpers and fixture literals
- Where: `test_integration_unbound.py:149` vs `dot_helpers.py:23`; `VIP4` in five files; `ZONE` in three.
- What is wrong: `free_port` exists twice, and the `VIP4` and `ZONE` literals are copied.
- Scenario: none.
- Consequence: about 20 lines.
- Sources: cleanup:7
- Cleanup: yes

### A-91. Derived values are computed twice
- Where: `dns_proxy/pfsense_dot.py:84-86`; `dns_proxy/dnswire.py:372`, `:376-380`.
- What is wrong: `int(port)`, `int(ttl)` and `rtype.upper()` are each called twice, which breaks the coding policy's "Normalize once" rule.
- Scenario: one side is edited.
- Consequence: the check and the stored value can drift apart.
- Sources: project-rules:7
- Cleanup: yes

## Project rules

### A-92. The observer lacks annotations and the `__future__` import
- Where: `dns_proxy/pfb_upstream_observer.py:24`, `:47`, `:60`, `:66`, `:70`, `:80`.
- What is wrong: it breaks `lang-python.md` ("Type-hint new functions"). It is the only new file without them.
- Scenario: a later edit changes a callback signature.
- Consequence: no type gate catches it.
- Sources: project-rules:6
- Cleanup: no

### A-93. `except BaseException` is broader than the stated minimum
- Where: `dns_proxy/pfb_dns_proxy.py:123`, `:220`, `:453`, `:737`.
- What is wrong: each site closes what it opened and re-raises, but the rule's minimum is `except Exception`.
- Scenario: KeyboardInterrupt or SystemExit during setup.
- Consequence: a rule deviation. The behaviour itself re-raises.
- Sources: project-rules:10
- Cleanup: no

### A-94. Callback kind and log level are open strings, not `Literal`
- Where: `dns_proxy/unbound_shim.py:74`, `:78`, `:95`, `:346`.
- What is wrong: ADR-28 asks for an Enum or Literal for closed sets.
- Scenario: a typo in a kind.
- Consequence: a silent no-op at runtime.
- Sources: project-rules:12
- Cleanup: no

### A-95. I/O timeouts return instead of raising
- Where: `dns_proxy/pfb_dns_proxy.py:539-542`, `:625-627`, `:655-658`.
- What is wrong: `lang-python.md` says a timeout must raise loudly. These sites return `None`, which callers turn into SERVFAIL.
- Scenario: Unbound is silent, or a client idles.
- Consequence: a rule deviation. Whether the rule covers this was not settled.
- Sources: project-rules:9
- Cleanup: no

## Test suite: gates, flakiness and harness

### A-96. Two root-only skips are not on the skip allowlist, so the CI skip gate fails
- Where: `test_privilege_drop.py:34`, `:254-255`; `tests/skip-allowlist.txt:80-81`; `scripts/check_skip_allowlist.py:191`; `.github/workflows/test.yml:158-168`; `scripts/agent/run-gates.sh:173`.
- What is wrong: `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody]` and `[root]` skip when run as non-root and are not listed.
- Scenario: the CI pytest job runs as `runner`.
- Consequence: `check_skip_allowlist.py` exits 1 and the build is red.
- Sources: project-rules:1, test-soundness:1
- Cleanup: no

### A-97. Wall-clock ceilings decide pass or fail
- Where: `test_hostile.py:38` (`SLOW = 0.05`), `:89-93`, `:109-113`, `:155`, `:363`.
- What is wrong: `elapsed < 0.05` with `perf_counter` is the oracle, and the success path gets only 0.3 s. The testing policy forbids both.
- Scenario: a busy runner, `-n auto`, or Docker builds running at the same time.
- Consequence: a correct parser fails. A regression that is slower but still under 50 ms passes.
- Sources: project-rules:2, test-soundness:4
- Cleanup: no

### A-98. Fixed sleeps are used as barriers, and the stall test discards its result
- Where: `test_hostile.py:163-167`, `:209-237`, `:292`.
- What is wrong: `sleep(0.3)` stands for "no late replies" and `sleep(0.1)` stands for "the close arrived". The four-reply `while` has no deadline of its own (it waits for the 60 s hang guard). The stall test throws `rest` away and never checks that `TCP_IDLE_TIMEOUT` applied.
- Scenario: a reply arrives at 301 ms, the close arrives at 101 ms, or fewer than four replies come back.
- Consequence: flaky failures, false passes, and an uninformative "hung?" message.
- Sources: project-rules:3, test-soundness:5
- Cleanup: no

### A-99. The `hang_guard` alarm neither reports `STUCK/ENVIRONMENT` nor reaps children
- Where: `hang_guard.py:19-31`; pinned by `test_hostile.py:243-256`.
- What is wrong: the alarm raises `TimeoutError("test exceeded … hung?")` and kills no child processes.
- Scenario: a test hangs.
- Consequence: the failure is not classified, and the proxy or container is left running.
- Sources: project-rules:4
- Cleanup: no

### A-100. Tests do not use Given/When/Then structure
- Where: all of `tests/dns_proxy/` (for example `test_privilege_drop.py:48`, `test_hostile.py:146`, `test_frontend_e2e.py:176`).
- What is wrong: the policy requires Scenario/Given–When–Then for non-trivial behaviour.
- Scenario: a reader opens a multi-step test.
- Consequence: the required shape is missing.
- Sources: project-rules:8
- Cleanup: no

### A-101. An assertion fails as a bare truthiness check
- Where: `test_hostile.py:123-124`.
- What is wrong: `assert formerr or dnswire.parse(reply).answers`.
- Scenario: the `extra=8` case fails.
- Consequence: the message says only "empty list".
- Sources: project-rules:11
- Cleanup: no

### A-102. The "two clients at once" test never proves the two queries overlapped
- Where: `test_integration_unbound.py:218`, `:451-453`; `frontend_helpers.py:131`, `:156-159`.
- What is wrong: only a 0.3 s timer makes the overlap likely. The assertions also hold for a serial run.
- Scenario: a busy worker serializes the queries, or a verdict-sharing regression is scheduled so that the two queries do not overlap.
- Consequence: the test passes without exercising issue #3508's interleaving.
- Sources: concurrency:6, test-soundness:11
- Cleanup: no

### A-103. Two modules build the same Docker tag at the same time under `-n auto`
- Where: `test_integration_unbound.py:43`, `:174-180`; `test_unbound_clause_shape.py:82-88`.
- What is wrong: check-then-build of `pfb-dns-frontend-unbound:trixie-py` with nothing to serialize the workers.
- Scenario: a cold CI runner.
- Consequence: a build error or a broken image fails the tests.
- Sources: test-soundness:2
- Cleanup: no

### A-104. `free_port` releases the port before anything binds it
- Where: `dot_helpers.py:23`, `test_integration_unbound.py:149`, callers at `:183`, `:360`, `:419`, `test_dot.py:222`, `test_no_module.py:311`, `test_privilege_drop.py:59`, `:213`, `:260`.
- What is wrong: bind to :0, close, then reuse the number later.
- Scenario: another worker takes the port in between.
- Consequence: intermittent start failures, a missing DoT listener, or replies from another test.
- Sources: test-soundness:3
- Cleanup: no

### A-105. Container teardown stops partway when `docker rm` times out
- Where: `test_integration_unbound.py:134-140`, `:189-203`; `test_unbound_clause_shape.py:103-105`.
- What is wrong: `TimeoutExpired` skips `tail.close()` and `authoritative.close()`. Their joins and waits have no timeout, and `hang_guard` does not cover module fixtures.
- Scenario: `docker rm` takes more than 120 s, or the test process is killed.
- Consequence: the container (holding a host port), the log process and a thread are leaked, and later runs fail.
- Sources: test-soundness:6
- Cleanup: no

### A-106. The integration image installs an unpinned Debian trixie Unbound
- Where: `test_integration_unbound.py:44-47`, `:504`; `test_unbound_clause_shape.py:61-76`, `:135`.
- What is wrong: exact log-line and socket-set oracles depend on whatever version the mirror serves. The signatures were pinned on 1.26.1.
- Scenario: the mirror ships a new Unbound.
- Consequence: tests fail with no change in this tree.
- Sources: test-soundness:7
- Cleanup: no

### A-107. `conftest.py` leaves the proxy directory on `sys.path`
- Where: `conftest.py:17`.
- What is wrong: the insert is never undone.
- Scenario: a later test imports `dnswire`, `proxyv2` or similar names.
- Consequence: it gets the proxy's module.
- Sources: test-soundness:8
- Cleanup: no

### A-108. The fake servers index `questions[0]`
- Where: `frontend_helpers.py:115-116`; `test_safesearch.py:69-76`; `FakeAuthoritative._serve`.
- What is wrong: a packet with no question raises `IndexError`, and `_serve` has no handler.
- Scenario: a header-only or NOTIFY packet is forwarded to a fake.
- Consequence: the shared authoritative thread dies and later tests hang.
- Sources: test-soundness:9
- Cleanup: no

### A-109. The privilege-drop temp directory is created outside the `try` that removes it
- Where: `test_privilege_drop.py:211-217`, `:244`.
- What is wrong: `mkdtemp` (mode 0777) and `Popen` run before the `try`, and `rmtree` ignores errors.
- Scenario: `Popen` raises, or `rmtree` fails.
- Consequence: a 0777 directory is left behind.
- Sources: test-soundness:10
- Cleanup: no

### A-110. `booted` calls `boot()` outside the `try` that calls `shutdown`
- Where: the `booted` fixture in `conftest.py`.
- What is wrong: an exception in the `monkeypatch.setattr` between `boot` and `try` leaves the shim installed.
- Scenario: that setattr fails. It does not in practice.
- Consequence: the next `boot` raises `RuntimeError`.
- Sources: test-soundness:close1
- Cleanup: no

### A-111. `running_proxy` stops reading stderr after the listen line
- Where: `frontend_helpers.py:336-349`.
- What is wrong: the pipe is no longer drained.
- Scenario: the child logs more than the pipe buffer.
- Consequence: the child blocks on its log write. The `finally` still kills it.
- Sources: test-soundness:close2
- Cleanup: no

### A-112. `LogTail._pump` has no handler around its stdout iteration
- Where: `LogTail._pump` in `test_integration_unbound.py`.
- What is wrong: a decode error ends the pump thread.
- Scenario: Unbound emits a non-decodable line.
- Consequence: `wait_for` fails with the lines seen so far.
- Sources: test-soundness:close3
- Cleanup: no

## Test gaps (one entry per behaviour left unpinned)

### A-113. The shipped UDP cap `MAX_UDP_INFLIGHT = 512` is never asserted
- Where: `dns_proxy/pfb_dns_proxy.py:89`, `:741`.
- What is wrong: the tests pass `max_udp_inflight=1` or `4`.
- Scenario: a mutation to `1` or `10**9` passes.
- Consequence: concurrent lookups are dropped, or the process runs out of descriptors.
- Sources: test-honesty:1
- Cleanup: no

### A-114. The shipped TCP cap `MAX_TCP_CLIENTS = 128` is never asserted
- Where: `dns_proxy/pfb_dns_proxy.py:90`.
- What is wrong: the tests pass 0–2, and the log line interpolates the value passed in.
- Scenario: the constant changes.
- Consequence: clients are closed early, or connections are unbounded.
- Sources: test-honesty:2
- Cleanup: no

### A-115. That TCP and DoT share one cap is untested
- Where: `dns_proxy/pfb_dns_proxy.py:523`.
- What is wrong: no test fills the cap from both listeners on one `Frontend`.
- Scenario: a split into per-listener counters.
- Consequence: 256 connections are allowed, and the suite stays green.
- Sources: test-honesty:3
- Cleanup: no

### A-116. The `--timeout` default of 5.0 is unpinned
- Where: `dns_proxy/pfb_dns_proxy.py:678`, `:741`.
- What is wrong: `test_cli_defaults_match_the_documented_contract` skips timeout.
- Scenario: the default becomes 3600 or 0.
- Consequence: lookups hang for an hour, or SERVFAIL at once.
- Sources: test-honesty:4
- Cleanup: no

### A-117. RA on proxy-built FORMERR and SERVFAIL is unpinned
- Where: `dns_proxy/pfb_dns_proxy.py:252`.
- What is wrong: no error-path test reads RA.
- Scenario: RA is removed from `_error`.
- Consequence: stubs that need RA drop the error, and lookups hang.
- Sources: test-honesty:5
- Cleanup: no

### A-118. CD echo on replies the proxy builds is unpinned
- Where: `dns_proxy/pfb_dns_proxy.py:252`, `:258`; `frontend_helpers.py:30`.
- What is wrong: `build_query` has no `cd` option.
- Scenario: the CD term is removed.
- Consequence: synthetic answers clear CD.
- Sources: test-honesty:6
- Cleanup: no

### A-119. AA on replies the proxy builds is unpinned
- Where: `dns_proxy/pfb_dns_proxy.py:258`; `test_frontend_e2e.py:69`, `test_safesearch.py:124`.
- What is wrong: the masks ignore AA.
- Scenario: AA is forced on.
- Consequence: validators SERVFAIL the unsigned sinkhole.
- Sources: test-honesty:7
- Cleanup: no

### A-120. The OPT size of 1232 is unpinned
- Where: `dns_proxy/dnswire.py:123`, `dns_proxy/pfb_dns_proxy.py:247`.
- What is wrong: no assertion reads the OPT class.
- Scenario: the default changes to 512.
- Consequence: DO chases are truncated, so clients get the baked address.
- Sources: test-honesty:8
- Cleanup: no

### A-121. The length of a parse-failure FORMERR is unpinned
- Where: `dns_proxy/pfb_dns_proxy.py:343`; `test_frontend_e2e.py` (`test_query_with_a_broken_question_gets_formerr`).
- What is wrong: only the rcode is asserted.
- Scenario: the reply echoes the body.
- Consequence: the proxy becomes a reflection amplifier.
- Sources: test-honesty:9
- Cleanup: no

### A-122. The observer's non-blocking send is unpinned
- Where: `dns_proxy/pfb_upstream_observer.py:51`.
- What is wrong: no test sends with a full buffer.
- Scenario: `setblocking(False)` is removed.
- Consequence: Unbound blocks inside the callback.
- Sources: test-honesty:10
- Cleanup: no

### A-123. Several observer and `dnswire` branches have no assertion (init failure arms, `deinit`, warn-once, presentation-name errors)
- Where: `dns_proxy/pfb_upstream_observer.py:52-57`, `:60-67`, `:81`, `:95-98`; `dns_proxy/dnswire.py:151-166`, `_txt_rdata`, `_soa_rdata`, `rr_from_text`.
- What is wrong: nothing asserts the following: that `socket()` failing or the register returning false keeps `init_standard` True; that `deinit` closes `_sock`; that the observer warns only once across many failures; how empty names, dangling `\`, bad `\DDD`, a `\\` escape, multiple TXT strings, the SOA counter range and a TTL above 2**32 are handled.
- Scenario: any of these branches is changed (return False, close removed, `_warned` removed, a broken escape accepted).
- Consequence: the suite stays green. Unbound may refuse to start, a descriptor may leak on each reload, or the log may fill. test-honesty lists the `dnswire` value checks as having no user-visible defect.
- Sources: project-rules:5, test-honesty:11, test-honesty:12, test-honesty:13, test-honesty:close2
- Cleanup: no

### A-124. The rule that a first-connect failure is not retried is unpinned
- Where: `dns_proxy/pfb_dns_proxy.py:655-658`.
- What is wrong: no test refuses the first `open_connection`.
- Scenario: `if not reused: return None` is deleted.
- Consequence: a TCP SERVFAIL takes two timeouts (10 s).
- Sources: test-honesty:14
- Cleanup: no

### A-125. `error_received` on the UDP catcher is unpinned
- Where: `dns_proxy/pfb_dns_proxy.py:608`.
- What is wrong: no test delivers an ICMP error.
- Scenario: the method is removed.
- Consequence: a closed port waits the full timeout.
- Sources: test-honesty:15
- Cleanup: no

### A-126. The strict UTF-8 decode in `qname_list` is unpinned
- Where: `dns_proxy/unbound_shim.py:179-181`; `pfb_unbound.py:2756-2768`.
- What is wrong: no test uses a non-UTF-8 label.
- Scenario: the decode changes to `errors="replace"`.
- Consequence: `get_tld` skips its fallback, so TLD and HSTS checks run on a replacement string.
- Sources: test-honesty:16
- Cleanup: no

### A-127. The handling of an unparseable chase reply is unpinned
- Where: `dns_proxy/pfb_dns_proxy.py:401`.
- What is wrong: `TargetTroubles` never returns bytes that are not a DNS message.
- Scenario: `WireError` is swallowed, or escapes `resolve`.
- Consequence: the client gets the baked address, or silence, instead of SERVFAIL.
- Sources: test-honesty:17
- Cleanup: no

### A-128. `MAX_REPORT_QNAME = 1024` is not tested at the limit
- Where: `dns_proxy/pfb_dns_proxy.py:97`, `:275`.
- What is wrong: only 1025 is rejected in tests.
- Scenario: the cap changes to 256.
- Consequence: blocks for long names are dropped unnoticed.
- Sources: test-honesty:18
- Cleanup: no

### A-129. The `_NAME_LAYOUTS` entries for NS, PTR, MD, MF, MB, MG, MR and MINFO are unpinned
- Where: `dns_proxy/dnswire.py` `_NAME_LAYOUTS`.
- What is wrong: only CNAME, MX and SOA expansion is tested.
- Scenario: an entry is deleted.
- Consequence: none user-visible, per the reporter.
- Sources: test-honesty:close1
- Cleanup: no

### A-130. `qclass_str` for a class other than IN is unpinned
- Where: `dns_proxy/unbound_shim.py` `qclass_str`.
- What is wrong: it is untested, and the module does not read it.
- Scenario: none.
- Consequence: none user-visible, per the reporter.
- Sources: test-honesty:close3
- Cleanup: no

### A-131. The `_PKT_WIRE` conversion of `PKT_CD`/`PKT_AD` is unpinned
- Where: `dns_proxy/unbound_shim.py` `_PKT_WIRE`.
- What is wrong: the wire conversion is untested, and the module never sets these flags.
- Scenario: none.
- Consequence: none user-visible, per the reporter.
- Sources: test-honesty:close4
- Cleanup: no

### A-132. `MODULE_WAIT_SUBQUERY` handling is unpinned
- Where: `dns_proxy/unbound_shim.py`; `resolve`.
- What is wrong: the module never assigns it, and `resolve` would SERVFAIL it.
- Scenario: none today.
- Consequence: none user-visible, per the reporter.
- Sources: test-honesty:close5
- Cleanup: no

### A-133. `DnsMsg.from_message` clearing CD is unpinned
- Where: `dns_proxy/unbound_shim.py` `DnsMsg.from_message`.
- What is wrong: the clearing is untested. The original bytes are relayed, and the classifier does not read CD.
- Scenario: none.
- Consequence: none user-visible, per the reporter.
- Sources: test-honesty:close6
- Cleanup: no

### A-134. Keeping NXDOMAIN out of `return_rcode` is unpinned
- Where: `dns_proxy/pfb_dns_proxy.py:368`.
- What is wrong: the choice is untested. The reporter says the log token is the same either way.
- Scenario: NXDOMAIN is put into `return_rcode`.
- Consequence: none user-visible, per the reporter. Compare A-22.
- Sources: test-honesty:close7
- Cleanup: no

### A-135. The chase id from `secrets.randbits(16)` is unpinned
- Where: `dns_proxy/pfb_dns_proxy.py:401`.
- What is wrong: a constant id would stay green.
- Scenario: none; each socket matches its own reply.
- Consequence: none user-visible, per the reporter.
- Sources: test-honesty:close8
- Cleanup: no

### A-136. `uninstall` leaves the cwd where `install` put it
- Where: `dns_proxy/unbound_shim.py` `uninstall`.
- What is wrong: the cwd is not restored, and no test covers it.
- Scenario: none harmful, because the socket is unlinked before `uninstall`.
- Consequence: none user-visible, per the reporter.
- Sources: test-honesty:close9
- Cleanup: no

### A-137. `boot` raising when `init_standard` returns False is unpinned
- Where: `dns_proxy/pfb_dns_proxy.py` `boot`.
- What is wrong: the shim registrar always returns True, so this path cannot fire today.
- Scenario: latent until the registrar can fail.
- Consequence: none user-visible, per the reporter.
- Sources: test-honesty:close10
- Cleanup: no

### A-138. The observer's `inform_super` returning True is unpinned
- Where: `dns_proxy/pfb_upstream_observer.py` `inform_super`.
- What is wrong: it is untested, and no subqueries exist.
- Scenario: none.
- Consequence: none user-visible, per the reporter.
- Sources: test-honesty:close11
- Cleanup: no

### A-139. `parse_hostport` rejecting port 0 is unpinned
- Where: `dns_proxy/pfb_dns_proxy.py:179`.
- What is wrong: the tested rejections are a missing port, a non-numeric port and 99999.
- Scenario: the port-0 check is removed.
- Consequence: none user-visible, per the reporter.
- Sources: test-honesty:close12
- Cleanup: no

### A-140. `proxyv2.py` has no parser, so there is nothing to pin
- Where: `dns_proxy/proxyv2.py`.
- What is wrong: only the builder exists, and it is pinned.
- Scenario: none.
- Consequence: none user-visible, per the reporter.
- Sources: test-honesty:close13
- Cleanup: no

### A-141. IPv6 listening and the IPv6 client address in the PROXYv2 header are untested live
- Where: `dns_proxy/pfb_dns_proxy.py:210` (`bind` picks the family with `":" in host`); `pfblockerng.inc` `pfb_dns_proxy_listen` passes every IPv6 address.
- What is wrong: the live exchanges use only `127.0.0.1`. IPv6 is pinned only in the pure functions (`proxyv2.header`, `parse_hostport`, `proxy_endpoints`).
- Scenario: the Resolver's saved interfaces include an IPv6 address, which the rc script passes as `--listen`.
- Consequence: a break in IPv6 binding, in `getsockname` (the 4-tuple), or in the header actually sent would pass the suite.
- Sources: sibling-parity:8
- Cleanup: no

## Counts

Raw candidates read per lens (numbered candidates, plus closing-row bullets where a report has them):

| Lens | Candidates |
|---|---|
| claims-vs-code | 14 |
| cleanup | 9 |
| concurrency | 6 |
| external-contracts | 12 |
| failure-paths | 17 |
| internal-interactions | 7 |
| local-logic | 17 |
| project-rules | 12 |
| resources | 14 |
| security | 11 |
| sibling-parity | 10 |
| state-consistency | 15 |
| test-honesty | 31 (18 numbered + 13 closing row) |
| test-soundness | 14 (11 numbered + 3 closing row) |
| **Total** | **189** |

Distinct entries: 141 (A-1 to A-141). Eight are marked `Cleanup: yes`: A-36, A-37, A-38 and A-87 to A-91.

The "Outside my lens" notes in each report are not counted as candidates. Where one matches an entry, the entry already carries that detail.

Coverage check: every one of the 189 candidate ids appears exactly once across all `Sources:` lines (checked by script).
