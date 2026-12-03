# Merged findings · run B · pfBlockerNG/pfBlockerNG#3517 @ 8ce115ea

Merge of the fourteen lens reports in `out8-sol/cand-B/`. Nothing judged, nothing dropped. `P/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `T/` = `tests/dns_proxy/`, `inc` = `src/usr/local/pkg/pfblockerng/pfblockerng.inc`. Source ids: table rows without ids are `<lens>:row<N>`; "Outside my lens" bullets without ids are `<lens>:outside<N>`; test-soundness closing observations are `test-soundness:closing<N>`. Where a raw candidate bundled several issues, it sits in the entry of its first/primary claim and its other claims are noted in that entry.

## A. Module policy, ACL and callback interaction

### B-1. Local DNSBL/SafeSearch/noAAAA/control answers bypass the Resolver ACL
- Location: `P/pfb_dns_proxy.py:358`
- What is wrong: the module's NEW pass runs before Unbound; immediate local answers never reach Unbound's pre-module ACL (which tests the PROXY client address).
- Scenario: client on a listening interface but in a refused subnet asks a listed (or noAAAA/SafeSearch/legacy-control) name.
- Consequence: refused client gets a synthesized answer instead of REFUSED, and triggers persistent DNSBL log/counter side effects. Allowed names still get REFUSED, so the difference is policy-dependent.
- Sources: internal-interactions:B01, external-contracts:row21, local-logic:row35, security:S12, sibling-parity:1, state-consistency:18
- Cleanup: no

### B-2. Refused-client integration test only asks an allowed (forwarded) name
- Location: `T/test_integration_unbound.py:291`
- What is wrong: ACL test asserts backend REFUSED for a name the proxy forwards; no listed/noAAAA/SafeSearch name is asked by the refused client.
- Scenario: regression (or current behaviour, B-1) serving local DNSBL answers to refused clients.
- Consequence: test stays green while ACL bypass ships.
- Sources: security:S02, state-consistency:1
- Cleanup: no

### B-3. DNSBL decision pre-empts Resolver host overrides / local zones
- Location: `P/pfb_dns_proxy.py:358`, `pfb_unbound.py:7407`
- What is wrong: native Unbound answers local-zone data before Python runs; the proxy checks DNSBL first.
- Scenario: enabled pfSense host override for a name that is also on a DNSBL list.
- Consequence: override answer becomes a sinkhole/NXDOMAIN/NODATA. (sibling-parity:2 also notes native local/cache callbacks never run, see B-4.)
- Sources: internal-interactions:B02, sibling-parity:2
- Cleanup: no

### B-4. Cache and local reply provenance lost in reply logging
- Location: `P/pfb_dns_proxy.py:369`, `:411`
- What is wrong: native cache/local hooks never fire; the proxy fabricates MODDONE + reply for every received wire answer.
- Scenario: cached or local-data answer with DNS reply logging on.
- Consequence: report's `cache`/`local` categories, query-vs-output type choice and cache TTL presentation change, even though wire bytes match.
- Sources: internal-interactions:B05
- Cleanup: no

### B-5. Upstream REFUSED goes through MODDONE; SafeSearch can turn it into a baked success
- Location: `P/pfb_dns_proxy.py:368`, `:372`, `:375`, `:401`; `pfb_unbound.py:7312`, `:7363`, `:7674`
- What is wrong: REFUSED reply is handed to MODDONE; SafeSearch plants a CNAME, chases, chase also REFUSED/no answers, module fallback resets rcode to NOERROR with baked address.
- Scenario: refused client asks a SafeSearch CNAME name with a baked address configured.
- Consequence: client receives an address despite the Resolver's refusal. Independent of B-1 (post-forward path).
- Sources: internal-interactions:B04, external-contracts:row25, local-logic:row39, security:S13, state-consistency:19
- Cleanup: no
- Note: state-consistency:19 also reports ACL-deny-as-silence becoming SERVFAIL (see B-7).

### B-6. Forwarded REFUSED records an extra DNS reply row/count
- Location: `P/pfb_dns_proxy.py:406`
- What is wrong: native ACL refusal happens before module dispatch; proxy enters MODDONE with a new qstate and fabricated reply.
- Scenario: ordinary forwarded query refused by Unbound.
- Consequence: a Refused reply row and count appear where native mode recorded none; `T/test_frontend_e2e.py:236` requires the extra row.
- Sources: sibling-parity:18
- Cleanup: no

### B-7. Resolver silent-deny (ACL deny / local-zone deny) becomes proxy SERVFAIL plus warning
- Location: `P/pfb_dns_proxy.py:360`, `:380`
- What is wrong: proxy collapses intentional silence with upstream failure on the deferred QUERY path (non-QUERY branch keeps silence).
- Scenario: Resolver ACL action "deny" or a deny local zone.
- Consequence: client gets SERVFAIL after the deadline and a warning is logged, instead of silence.
- Sources: internal-interactions:B03
- Cleanup: no

### B-8. Forwarded answer logged twice / NXDOMAIN reply logging order-dependent
- Location: `P/pfb_dns_proxy.py:411`, `pfb_unbound.py:3496`
- What is wrong: MODDONE logs via `get_details_reply`, then the synthesized reply callback starts as `reply-x`, but the loopback check rewrites it to `resolver` before the reply-x gate. A locally completed bare NXDOMAIN skips generic reply logging.
- Scenario: forwarded IPv4-loopback query with reply logging on; forwarded SERVFAIL for a remote client; local NXDOMAIN.
- Consequence: two resolver rows for one query, or missing rows; logging depends on callback order and client address. Existence-only assertions miss multiplicity.
- Sources: internal-interactions:B06, local-logic:row40
- Cleanup: no

### B-9. FINISHED with no message and rcode 0 sends SERVFAIL but qstate.return_rcode stays 0
- Location: `P/pfb_dns_proxy.py:410`, `:411`
- What is wrong: wire result becomes SERVFAIL locally, but `qstate.return_rcode` (read by shipped reply logger) is not updated; the MODULE_ERROR branch does set it.
- Scenario: module finishes without a message and with zero rcode.
- Consequence: reply log labels the result NXDOMAIN/Unknown instead of SERVFAIL; `T/test_frontend_e2e.py:302` asserts wire only.
- Sources: local-logic:row41, sibling-parity:25
- Cleanup: no

### B-10. Reply callbacks fire before encoding/send; final encoding sits outside the module guard
- Location: `P/pfb_dns_proxy.py:382`, `:413`
- What is wrong: callbacks (logs/counters) run before the response is encoded/sent; encoding failure throws outside the guard after callbacks ran. An NXDOMAIN assigned after a positive upstream reply passes the stale positive rep to the callback.
- Scenario: module result that cannot fit a framing/RDATA field, or send failure.
- Consequence: log/count for a response the client never received; client gets no intended error.
- Sources: state-consistency:29, external-contracts:outside2
- Cleanup: no

### B-11. "Module left the answer alone" inferred from object identity + rcode; in-place edits are invisible
- Location: `P/pfb_dns_proxy.py:321`, `:371`, `:373`, `:414`
- What is wrong: relay-preservation check compares message identity and rcode only.
- Scenario: shipped SafeSearch path sets `rep.security` insecure in place when the original answer already aliases the target with an address; original wire had AD set. Any future in-place flag/section edit likewise.
- Consequence: client receives old bytes (AD still set) contradicting module state.
- Sources: claims-vs-code:B24, local-logic:row36, state-consistency:20
- Cleanup: no

### B-12. Truncated (TC) response reaches MODDONE and can memoize a verdict
- Location: `P/pfb_dns_proxy.py:365`, `:412`
- What is wrong: TC response lacking some answer sets is evaluated; a block answer drops TC and the module memoizes a verdict for the original name.
- Scenario: omitted sets would have changed the decision.
- Consequence: later TCP request short-circuits from the memo.
- Sources: state-consistency:28
- Cleanup: no

### B-13. NEW and MODDONE use different policy views across the upstream round trip
- Location: `P/pfb_dns_proxy.py:358`–`:376`, `pfb_unbound.py:7526`, `:7567`
- What is wrong: each phase takes a fresh policy view.
- Scenario: feed update makes the name blocked while the request is at Unbound.
- Consequence: name is forwarded under old policy, then locally blocked under the new one (neither old nor new behaviour).
- Sources: concurrency:row20
- Cleanup: no

### B-14. Filter applied to non-IN classes; IN records paired with CH/other questions
- Location: `P/pfb_dns_proxy.py:354`, `:358`, `:398`
- What is wrong: module matches by name/type with no class gate; SafeSearch planted CNAME takes qclass from synthesized message and wrapper restores original question.
- Scenario: CH (or other non-IN) query for a listed or SafeSearch name.
- Consequence: IN sinkhole/redirect answer echoed under a CH question, replacing the resolver's class policy.
- Sources: external-contracts:row23, state-consistency:25, local-logic:row38
- Cleanup: no

### B-15. Module-facing rcode uses only the header nibble (extended RCODE lost)
- Location: `P/pfb_dns_proxy.py:368`, `P/dnswire.py:115`
- What is wrong: `Message.rcode` reads low 4 bits; BADVERS/BADCOOKIE appear as NOERROR to MODDONE.
- Scenario: upstream BADVERS/BADCOOKIE for a SafeSearch name.
- Consequence: SafeSearch replaces the error with synthetic success, preventing EDNS/cookie negotiation; unchanged relay keeps bytes.
- Sources: external-contracts:row24, state-consistency:40
- Cleanup: no

### B-16. Missing/unreadable DNSBL INI leaves module initialized with filtering off yet "ready"
- Location: `P/pfb_dns_proxy.py:119`, `:358`
- What is wrong: successful `init_standard()` is treated as readiness; the moved Unbound no longer loads the filter.
- Scenario: INI missing or unreadable at start.
- Consequence: clients resolve without the operator's policy until files are restored.
- Sources: security:S34
- Cleanup: no

### B-17. Inherited module runs synchronously on the network event loop
- Location: `P/pfb_dns_proxy.py:121`, `:324`, `:762`
- What is wrong: regex rules and module work block the loop; regex timing only measures after completion. Shutdown also inherits blocking queue puts, DB-lock acquisition and cumulative 5 s joins.
- Scenario: one slow enabled rule; shutdown under pressure.
- Consequence: all clients and loop deadlines delayed; supervisor KILL at 5 s during normal shutdown.
- Sources: resources:17
- Cleanup: no

### B-18. Legacy DNS-TXT control authorized by UDP source address only
- Location: `P/pfb_dns_proxy.py:353`
- What is wrong: UDP command authorization trusts apparent source address; local handling never waits for a verified response.
- Scenario: appliance receives/relays packets spoofed as loopback with legacy control enabled.
- Consequence: sender can change filtering policy (suspicion; kernel source validation unverified).
- Sources: security:S26
- Cleanup: no

### B-19. Generic synthesized error sets RA regardless of client recursion permission
- Location: `P/pfb_dns_proxy.py:251`
- What is wrong: RA set without knowing ACL-dependent recursion rights.
- Scenario: refused client elicits a local parse/forwarding failure.
- Consequence: learns positive recursion capability, inconsistent with backend result.
- Sources: security:S40
- Cleanup: no

### B-20. "Clears RD" frontend test sends RD=0; RD contract unpinned
- Location: `T/test_frontend_e2e.py:95`, `P/pfb_dns_proxy.py:258`
- What is wrong: case named for clearing RD supplies RD already clear; local replies actually preserve RD.
- Scenario: RD=1 query to a locally answered name.
- Consequence: no set→clear transition tested; intended contract unknown.
- Sources: security:S36, test-soundness:C21
- Cleanup: no

## B. EDNS, wire synthesis, opcode handling

### B-21. Local answers ignore EDNS version, duplicate/malformed OPT; always emit fresh EDNS(0) OPT
- Location: `P/pfb_dns_proxy.py:245`, `:247`, `:256`, `:341`, `:399`, `:545`
- What is wrong: OPT parsed as ordinary RR; version (TTL field) never checked; duplicates accepted (first used); synthesized replies get a new version-0 OPT preserving only DO; cookies/options dropped.
- Scenario: listed name queried with EDNS version 1 or two OPTs.
- Consequence: successful local answer where RFC 6891 requires BADVERS/FORMERR; deferred names get BADVERS from Unbound (policy-dependent protocol difference). claims-vs-code:B22 also notes no UDP-size cap (see B-24).
- Sources: external-contracts:row18, internal-interactions:B11, local-logic:row33, sibling-parity:3, state-consistency:24, claims-vs-code:B22
- Cleanup: no

### B-22. TSIG-signed queries answered locally with unsigned replies
- Location: `P/pfb_dns_proxy.py:250`, `:256`, `:358`
- What is wrong: no TSIG check before policy interception; local reply rebuilt without TSIG. (security:S16 also covers OPT validity, see B-21.)
- Scenario: TSIG-signed standard query for a filtered name.
- Consequence: verifying client rejects the reply; backend cryptographic/grammar checks skipped.
- Sources: external-contracts:row22, security:S16
- Cleanup: no

### B-23. Zero-question QUERY always gets FORMERR, breaking DNS Cookie-only exchange
- Location: `P/pfb_dns_proxy.py:339`, `T/test_no_module.py:105`
- What is wrong: header-only FORMERR before OPT is checked, in both module and relay-only modes; test enforces FORMERR for all zero-question queries.
- Scenario: RFC 9619 Appendix A.1 cookie request with no question.
- Consequence: valid exchange never reaches Unbound; test lacks a cookie-only case.
- Sources: external-contracts:row20, local-logic:row31, external-contracts:row5
- Cleanup: no

### B-24. Synthesized UDP replies not capped to client UDP size; no TC
- Location: `P/pfb_dns_proxy.py:256`, `:258`–`:260`, `:401`–`:418`, `:582`–`:584`
- What is wrong: rebuilt answers encoded without the client's advertised/legacy 512 budget; SafeSearch adds a CNAME, re-encodes expanded RDATA, advertises 1232 independently; long local NODATA too. No truncation/TC. Native mesh encoder gets per-request budget.
- Scenario: SafeSearch target with sizable RRset; client advertising small UDP size.
- Consequence: client drops reply or loses its TCP-retry signal; reflection/amplification potential on spoofable sources; callbacks may fire before failed send. (Some sources also mention TCP framing; see B-25.)
- Sources: external-contracts:row19, failure-paths:row22, internal-interactions:B10, local-logic:row34, security:S17, sibling-parity:4, state-consistency:23, resources:15
- Cleanup: no

### B-25. TCP length pack fails above 65535 outside resolve()'s guard
- Location: `P/dnswire.py:332`, `P/pfb_dns_proxy.py:545`
- What is wrong: RDATA normalization and SafeSearch synthesis expand large upstream answers; no total size check; `struct.pack` of the frame length raises outside the guard.
- Scenario: upstream TCP answer near the 65535 limit.
- Consequence: client loses the connection instead of receiving a DNS error.
- Sources: security:S30
- Cleanup: no

### B-26. Non-QUERY opcodes bypass the no-reply handling: upstream timeout ⇒ silence (also on TCP)
- Location: `P/pfb_dns_proxy.py:18`, `:327`, `:337`–`:339`, `:347`–`:352`
- What is wrong: non-QUERY pre-parse branch returns None on upstream failure; ordinary QUERY gets SERVFAIL. Docs/PR body ("everything else", timeout wording) omit this and local FORMERR for QUERY.
- Scenario: NOTIFY/UPDATE etc. with unavailable upstream.
- Consequence: silent drop, inconsistent with QUERY; tests cover successful opcode bypass only (`T/test_frontend_e2e.py:192`).
- Sources: concurrency:row21, local-logic:row32, sibling-parity:7, claims-vs-code:B20
- Cleanup: no

### B-27. Non-QUERY opcodes forwarded before any structural validation
- Location: `P/pfb_dns_proxy.py:337`
- What is wrong: forwarded without parsing, notably with `--no-module`; error paths return nothing; local rules don't participate.
- Scenario: client sends arbitrary-opcode frames.
- Consequence: Unbound spends resources on unparsed messages; client receives whatever frame returns.
- Sources: security:S15
- Cleanup: no

## C. SafeSearch chase

### B-28. SafeSearch chase always sets RD and drops CD (and client EDNS options)
- Location: `P/pfb_dns_proxy.py:399`, `:406`; `pfb_unbound.py:7312`
- What is wrong: chase is a fresh transaction (RD + DO only) rather than a native restart that keeps query flags; `T/test_safesearch.py:152` pins RD as the only flag.
- Scenario: CD=1 client; target fails validation; or RD=0 client.
- Consequence: baked fallback or lone CNAME where CD would have returned target data; non-recursive request triggers recursive lookup. local-logic:row37 also notes TC/RCODE/authority discard (B-29).
- Sources: external-contracts:row26, internal-interactions:B08, local-logic:row37, sibling-parity:8, state-consistency:21, claims-vs-code:B23
- Cleanup: no

### B-29. SafeSearch chase discards TC, RCODE and authority of the target response
- Location: `P/pfb_dns_proxy.py:398`–`:418`
- What is wrong: chase outcome reduced to answer list; no TCP retry on TC; combined reply omits TC; structurally bad chase → SERVFAIL even with baked address.
- Scenario: UDP chase truncated before the address; target failed/refused.
- Consequence: baked address or partial chain without TC; client loses TCP retry signal; upstream controlling truncation influences the answer; negative responses lose diagnostic EDNS.
- Sources: internal-interactions:B09, sibling-parity:9, state-consistency:22, security:S35, failure-paths:row21, external-contracts:row27
- Cleanup: no

### B-30. Chase NXDOMAIN with no baked fallback becomes NOERROR CNAME, losing SOA proof
- Location: `P/pfb_dns_proxy.py:402`
- What is wrong: only answer records kept from the chase.
- Scenario: target returns NXDOMAIN with authority SOA, no baked address configured.
- Consequence: NOERROR + CNAME; negative-cache lifetime and proof lost. No-baked test pins NODATA only.
- Sources: sibling-parity:23
- Cleanup: no

### B-31. SafeSearch referral/final-cache shim calls claim success but cache nothing
- Location: `P/unbound_shim.py:110`, `P/pfb_dns_proxy.py:399`
- What is wrong: cache store/invalidate are no-ops returning success.
- Scenario: repeated SafeSearch lookups with original name warm in Unbound.
- Consequence: every request repeats both loopback lookups and depends on current target response; cache spy asserts calls, not effects.
- Sources: internal-interactions:B07
- Cleanup: no

### B-32. Chase transaction ID freshness untested
- Location: `P/pfb_dns_proxy.py:399`, `T/test_safesearch.py:144`–`:154`
- What is wrong: test checks bytes/flags/target/OPT, never ID or RNG use.
- Scenario: regression reusing client ID or a fixed chase ID.
- Consequence: outbound chase loses fresh IDs undetected.
- Sources: test-honesty:B09
- Cleanup: no

### B-33. Planted restart message with empty answer untested
- Location: `P/pfb_dns_proxy.py:394`, `T/test_safesearch.py:230`–`:260`, `T/test_frontend_e2e.py:274`
- What is wrong: fixtures cover no message, single non-CNAME, multi-answer; not empty answer.
- Scenario: regression indexing the empty list or chasing it.
- Consequence: exception/unintended lookup replaces controlled failure.
- Sources: test-honesty:B10
- Cleanup: no

### B-34. Malformed chase reply untested
- Location: `P/pfb_dns_proxy.py:401`
- What is wrong: garbage-reply test returns junk on the initial phase only.
- Scenario: regression treating malformed chase as NODATA.
- Consequence: baked address instead of prescribed SERVFAIL ships.
- Sources: test-honesty:B60
- Cleanup: no

### B-35. SafeSearch byte-preservation test compares parsed objects, not bytes
- Location: `T/test_safesearch.py:182`
- What is wrong: parsed-object comparison.
- Scenario: re-encode changing compression or trailing bytes.
- Consequence: test still passes.
- Sources: local-logic:row4
- Cleanup: no

## D. Upstream forwarding

### B-36. Upstream replies not matched to the query (UDP: ID only; TCP/DoT: nothing)
- Location: `P/pfb_dns_proxy.py:605`, `:619`, `:651`–`:654`
- What is wrong: UDP catcher accepts any same-ID datagram, even shorter than a header or for a different question; TCP takes the first complete frame without ID/QR/opcode/question check; no-module relays unparsed.
- Scenario: faulty/hostile upstream sends mismatched or malformed reply; reused TCP stream with a queued extra frame (multi-frame response).
- Consequence: wrong answer relayed or fed into module policy/SafeSearch chase; later frames answer subsequent queries; malformed matching datagram pre-empts the valid one. UDP mismatch tests exist only for UDP (`T/test_hostile.py:374`, `:387`). failure-paths:row20 also notes non-QUERY failure returns nothing (B-26).
- Sources: external-contracts:row30, external-contracts:row31, local-logic:row44, local-logic:row45, sibling-parity:5, security:S14, state-consistency:26, failure-paths:row20
- Cleanup: no

### B-37. Reused upstream TCP connection retried after any failure, including after the query was delivered
- Location: `P/pfb_dns_proxy.py:642`–`:659`
- What is wrong: retry on any OSError/timeout/incomplete read, even after successful write and server processing; partial response data retried too.
- Scenario: slow healthy upstream delays its reply past a read deadline.
- Consequence: Unbound sees the query twice (duplicate work, observer reports, counts); a state-changing opcode could be replayed. Idle-close test covers only the pre-request close case. failure-paths:row28 also notes undeadlined drain (B-38).
- Sources: external-contracts:row32, local-logic:row46, security:S37, state-consistency:27, failure-paths:row28
- Cleanup: no

### B-38. Upstream TCP `drain()` has no deadline
- Location: `P/pfb_dns_proxy.py:652`
- What is wrong: configured timeout guards connect and reads only; drain waits indefinitely.
- Scenario: upstream stops reading and flow control pauses the stream.
- Consequence: client handler and its slot held indefinitely. concurrency:row17 also notes retry duplicates and multi-timeout spans (B-37, B-39).
- Sources: concurrency:row17, external-contracts:row33, local-logic:row47, security:S20
- Cleanup: no

### B-39. Upstream (and client) timeout applied per phase, not per query
- Location: `P/pfb_dns_proxy.py:15`, `:539`, `:642`–`:657`
- What is wrong: 5 s applied separately to TCP connect, length prefix and body (plus a retry); client-side 30 s read deadline applied separately to length and body. UDP uses a single wait.
- Scenario: slow stream upstream; slow client body.
- Consequence: a query can exceed 5 s (up to ~25 s) and reach Unbound twice; a client frame can take ~60 s; docs ("nothing else" retry comment) describe one case.
- Sources: claims-vs-code:B21, sibling-parity:6, resources:10
- Cleanup: no

### B-40. UDP forward deadline starts after endpoint creation (name resolution unbounded); PROXY header shrinks usable payload
- Location: `P/pfb_dns_proxy.py:613`–`:625`, `:678`
- What is wrong: hostname upstream resolved outside the timeout; prepending 28/52 PROXYv2 bytes makes some legal client datagrams too large for the upstream hop.
- Scenario: hostname `--upstream`; client query > 65,479/65,455 bytes on IPv4 upstream.
- Consequence: slot held beyond `--timeout` during resolution; large queries get SERVFAIL instead of reaching Unbound. rc uses a numeric address. resources:14 also notes non-finite timeouts (B-79).
- Sources: concurrency:row16, resources:14
- Cleanup: no

### B-41. All forwarding failures reported as "no reply from Unbound"
- Location: `P/pfb_dns_proxy.py:349`–`:363`, `:608`–`:629`, `:655`–`:659`
- What is wrong: local socket allocation/send failure, upstream refusal and deadline collapse into one message.
- Scenario: EMFILE locally.
- Consequence: diagnosis points at the resolver; per-query messages grow without rate limit during outage.
- Sources: failure-paths:row27
- Cleanup: no

### B-42. Per-query warnings/tracebacks without rate limit grow `dns_proxy.log`
- Location: `P/pfb_dns_proxy.py:349`, `:350`, `:361`, `:362`, `:378`, `:467`; `P/unbound_shim.py:80`
- What is wrong: each upstream miss writes and flushes synchronously; overload suppression doesn't cover it; no rotation found for the file.
- Scenario: prolonged outage or client provoking recurring failures.
- Consequence: disk growth, event-loop time flushing stderr; client data in tracebacks.
- Sources: resources:16, security:S21
- Cleanup: no

### B-43. Descriptor-exhaustion test accepts the silent-resolver warning
- Location: `T/test_hostile.py:179`–`:203`
- What is wrong: counts warnings; same warning as silent resolver passes.
- Scenario: EMFILE diagnosis regresses.
- Consequence: injected EMFILE diagnosis not preserved by the test.
- Sources: failure-paths:row4
- Cleanup: no

### B-44. UDP reply path has no write flow control
- Location: `P/pfb_dns_proxy.py:584`
- What is wrong: query slot released when `sendto` returns; transport buffers queued datagrams with no pause handling.
- Scenario: persistent send backpressure.
- Consequence: retained replies grow independently of the 512 in-flight cap.
- Sources: resources:11
- Cleanup: no

### B-45. Stale-connection retry count untested
- Location: `P/pfb_dns_proxy.py:643`, `T/test_hostile.py:279`–`:303`, `T/test_frontend_e2e.py:433`–`:453`
- What is wrong: one successful retry tested only.
- Scenario: repeated retries after failed reconnect, or retry on never-connected first attempt.
- Consequence: extra requests and prolonged failures undetected.
- Sources: test-honesty:B24
- Cleanup: no

### B-46. Fresh TCP connect/read timeout and upstream drain failure untested
- Location: `P/pfb_dns_proxy.py:655`
- What is wrong: UDP timeout and client-side drain tests use other paths.
- Scenario: stalled upstream transport.
- Consequence: slot retention beyond budget unpinned.
- Sources: test-honesty:B49
- Cleanup: no

### B-47. Duplicate matching UDP response while future pending untested
- Location: `P/pfb_dns_proxy.py:605`, `T/test_hostile.py:374`–`:395`
- What is wrong: never sends two matching responses.
- Scenario: double completion of the future.
- Consequence: event-loop completion exception undetected.
- Sources: test-honesty:B29
- Cleanup: no

### B-48. Response-shaped client frame on TCP: close-vs-ignore untested
- Location: `P/pfb_dns_proxy.py:544`
- What is wrong: no test sends a QR frame followed by a valid frame on the same connection.
- Scenario: implementation closes the stream on the bad frame.
- Consequence: client's later queries interrupted undetected.
- Sources: test-honesty:B57
- Cleanup: no

## E. Connection caps, lifecycle, startup and shutdown

### B-49. Client slot released when close starts, while the socket/TLS shutdown lives on
- Location: `P/pfb_dns_proxy.py:48`, `:515`–`:554`
- What is wrong: on write timeout, graceful close waits to flush; DoT TLS shutdown can take 30 s; slot discarded immediately.
- Scenario: non-reading peer with closed receive window; DoT clients disconnecting.
- Consequence: live sockets/descriptors exceed the cap; mocked-drain test can't see it.
- Sources: concurrency:row14, failure-paths:row25, resources:9, security:S19, sibling-parity:13
- Cleanup: no

### B-50. Connection caps are global; one sender can take every slot
- Location: `P/pfb_dns_proxy.py:523`, `:567`
- What is wrong: caps shared across bind addresses and clients; no per-source allocation or total session lifetime.
- Scenario: single reachable sender holds TCP/DoT slots or slow UDP queries.
- Consequence: unrelated clients rejected.
- Sources: security:S18
- Cleanup: no

### B-51. Shared TCP+DoT cap never tested across transports
- Location: `P/pfb_dns_proxy.py:505`, `:523`; `T/test_connection_limits.py:53`–`:76`, `:188`–`:242`, `:274`, `:316`–`:350`
- What is wrong: each test fills one listener type; "closed unread" claim proves no reply/forward, not that input wasn't buffered.
- Scenario: per-listener/per-protocol cap regression.
- Consequence: total accepted connections exceed advertised shared cap undetected.
- Sources: test-honesty:B26, state-consistency:4, claims-vs-code:B27
- Cleanup: no

### B-52. Default UDP/TCP caps (512/128) unpinned
- Location: `P/pfb_dns_proxy.py:89`
- What is wrong: overload tests inject custom caps.
- Scenario: default changed.
- Consequence: shipped capacity drifts undetected.
- Sources: test-honesty:B27
- Cleanup: no

### B-53. DoT handshake-holds-slot test proves only client TCP connect
- Location: `T/test_connection_limits.py:338`–`:350`
- What is wrong: client connect completion treated as server slot acquisition + TLS entry.
- Scenario: second client rejected before first is inside start_tls.
- Consequence: assertion doesn't prove in-progress handshake holds a slot.
- Sources: concurrency:row5
- Cleanup: no

### B-54. Idle-cap / silent tests race real 50–200 ms deadlines
- Location: `T/test_connection_limits.py:250`, `:253`, `:363`; `T/test_frontend_e2e.py:459`
- What is wrong: real short deadlines instead of controlled clocks; second connection must complete before the 200 ms timer.
- Scenario: paused/loaded runner.
- Consequence: first slot already freed; correct implementation fails, or healthy handshake read as over-cap admission.
- Sources: project-rules:15, local-logic:row10, test-soundness:C24
- Cleanup: no

### B-55. Partial-body client deadline untested
- Location: `P/pfb_dns_proxy.py:540`, `T/test_connection_limits.py:250`–`:271`, `T/test_hostile.py:209`–`:237`
- What is wrong: idle tests stall before the length prefix only.
- Scenario: deadline removed for body read.
- Consequence: stalled body holds a slot indefinitely undetected.
- Sources: test-honesty:B25
- Cleanup: no

### B-56. Production 10 s TLS handshake budget propagation unasserted
- Location: `P/pfb_dns_proxy.py:536`, `T/test_connection_limits.py:356`–`:378`
- What is wrong: tests assert the constant and closure under a shortened value.
- Scenario: hard-coded short timeout or immediate close.
- Consequence: passes undetected.
- Sources: test-honesty:B28
- Cleanup: no

### B-57. `stop()` neither cancels nor awaits TCP stream handlers
- Location: `P/pfb_dns_proxy.py:460`, `:487`–`:503`, `:515`–`:554`, `:572`–`:588`, `:756`–`:762`
- What is wrong: only spawned UDP tasks tracked; writer snapshot misses handlers queued before stop; module deinit follows.
- Scenario: in-flight TCP query when stop runs; embedded event loop stays alive.
- Consequence: handler resumes after module/shim teardown; signal handlers survive embedded `serve` return.
- Sources: concurrency:row13, failure-paths:row26, resources:13, state-consistency:31
- Cleanup: no

### B-58. UDP task cancelled before start leaks its in-flight reservation
- Location: `P/pfb_dns_proxy.py:500`–`:503`, `:572`–`:586`
- What is wrong: coroutine finally never runs if cancelled before first step.
- Scenario: reused frontend after stop.
- Consequence: frontend falsely reports itself full. CLI discards it.
- Sources: concurrency:row15
- Cleanup: no

### B-59. `stop()` teardown effects untested
- Location: `P/pfb_dns_proxy.py:487`
- What is wrong: only observer pathname checked after stop.
- Scenario: removal of server/UDP/writer/task cleanup.
- Consequence: bound ports and active work survive in-process reuse undetected.
- Sources: test-honesty:B35
- Cleanup: no

### B-60. UDP overload warning latch reset untested
- Location: `P/pfb_dns_proxy.py:586`, `T/test_hostile.py:146`–`:176`, `T/test_no_module.py:200`–`:220`
- What is wrong: one burst, one warning.
- Scenario: latch never resets.
- Consequence: later overload hidden from operator.
- Sources: test-honesty:B23
- Cleanup: no

### B-61. Query-task done-callback exception logging untested
- Location: `P/pfb_dns_proxy.py:467`
- What is wrong: no post-dispatch task exception injected.
- Scenario: logging removed.
- Consequence: failures visible only as unanswered queries.
- Sources: test-honesty:B63
- Cleanup: no

### B-62. Signal handlers registered after boot, listeners and readiness log
- Location: `P/pfb_dns_proxy.py:743`–`:760`
- What is wrong: TERM before registration (including after the readiness line) kills without cleanup.
- Scenario: stop during startup.
- Consequence: no graceful teardown; PHP readiness via child PID can report done even earlier.
- Sources: concurrency:row18
- Cleanup: no

### B-63. SIGINT teardown untested
- Location: `P/pfb_dns_proxy.py:756`
- What is wrong: child tests cover SIGTERM only.
- Scenario: SIGINT registration removed.
- Consequence: observer path deleted only on next restart, undetected.
- Sources: test-honesty:B36
- Cleanup: no

### B-64. Module deinit at shutdown can exceed rc's 5 s KILL escalation
- Location: `P/pfb_dns_proxy.py:759`, `:762`; `pfb_unbound.py:4001`–`:4024`; `inc:4088`
- What is wrong: deinit synchronous; full worker queues block sentinel insertion; several independent 5 s joins; SQLite writer can outlive join holding `_db_lock`; QueueListener.stop unbounded.
- Scenario: slow reload/DB operation at restart.
- Consequence: pending reports, logs, counters lost; restart waits on KILL.
- Sources: concurrency:row19, internal-interactions:B21
- Cleanup: no

### B-65. Apply readiness check uses supervisor child PID, not a bound listener
- Location: `inc:4115`, `:12226`, `:13084`, `:13542`; `P/pfb_dns_proxy.py:736`, `:741`, `:751`, `:728`–`:770`
- What is wrong: five-second check and wiring predicate observe child PID existing during module boot; rc logs "started" with no handshake; permanent startup failure restarts every 5 s appending logs.
- Scenario: slow or failing module boot with Resolver already moved.
- Consequence: apply reports success and proceeds to ledger/GC while DNS is unavailable.
- Sources: claims-vs-code:B06, internal-interactions:B15, state-consistency:36, failure-paths:row29
- Cleanup: no

### B-66. "Exits 1 only when no address binds" is inaccurate
- Location: `P/pfb_dns_proxy.py:37`, `:723`, `:765`
- What is wrong: unknown user exits 1 before binding; failed privilege switch exits 1 after binds; module boot failure also terminates.
- Scenario: any of those.
- Consequence: doc contradicts code; bind tests stub boot.
- Sources: claims-vs-code:B25
- Cleanup: no

### B-67. Startup failure leaves pre-bound but unadopted sockets outside cleanup; DoT activation failure kills plain DNS
- Location: `P/pfb_dns_proxy.py:470`–`:484`, `:741`–`:762`
- What is wrong: teardown covers frontend-registered objects only; failure activating optional DoT after plain start unwinds both; `stop()` failure skips `shutdown()`.
- Scenario: listener adoption raises partway; embedding caller handles exception.
- Consequence: raw sockets rely on GC; working plain DNS torn down.
- Sources: local-logic:row49, sibling-parity:22, failure-paths:row24
- Cleanup: no

### B-68. Upstream endpoint parsed after boot and binding, outside the owning finally
- Location: `P/pfb_dns_proxy.py:741`
- What is wrong: `serve` accepts a Namespace; malformed upstream raises with sockets bound and shim live.
- Scenario: in-process caller with manual upstream value.
- Consequence: listeners and module state leak; CLI path protected by parse_args.
- Sources: local-logic:row48, project-rules:24
- Cleanup: no

### B-69. TCP-bound-then-UDP-fails on same address untested
- Location: `P/pfb_dns_proxy.py:217`, `T/test_listen_errors.py:37`, `:100`–`:134`
- What is wrong: suite never lets TCP bind then fails UDP.
- Scenario: partial TCP socket not closed.
- Consequence: skipped address's TCP port stays occupied, undetected.
- Sources: test-honesty:B15
- Cleanup: no

### B-70. Surviving DoT address after sibling bind error never queried
- Location: `T/test_listen_errors.py:137`
- What is wrong: only readiness list and first plain UDP port checked.
- Scenario: TLS handler start fails after sibling bind error.
- Consequence: advertised DoT address unusable, undetected.
- Sources: test-honesty:B16
- Cleanup: no

### B-71. `running_proxy` matches only a substring of the first IPv4 listener
- Location: `P/pfb_dns_proxy.py:751`
- What is wrong: diagnostic content beyond that unpinned.
- Scenario: multi-address diagnostic omits endpoints or DoT qualifier.
- Consequence: operators misdiagnose bound set.
- Sources: test-honesty:B58
- Cleanup: no

### B-72. IPv6 wildcard: TCP/DoT v6-only, UDP inherits platform dual-stack
- Location: `P/pfb_dns_proxy.py:217`, `:578`
- What is wrong: asymmetric IPV6_V6ONLY; wildcard UDP reports wildcard as PROXY destination.
- Scenario: dual-stack-default host with `::` listen.
- Consequence: UDP also accepts IPv4 or blocks the separate IPv4 UDP bind, discarding its TCP socket. Packaged service uses concrete addresses.
- Sources: sibling-parity:14
- Cleanup: no

### B-73. Wildcard UDP listener: wrong PROXY destination and reply source address
- Location: `P/pfb_dns_proxy.py:172`, `:578`
- What is wrong: no per-packet destination (pktinfo) used.
- Scenario: multihomed host, wildcard UDP listen.
- Consequence: wrong destination metadata; client discards reply from a different source.
- Sources: state-consistency:37
- Cleanup: no

### B-74. IPv6 scope IDs dropped before policy and forwarding
- Location: `P/pfb_dns_proxy.py:163`, `:530`, `:578`
- What is wrong: link-local address normalized without zone.
- Scenario: same link-local text on two interfaces.
- Consequence: shared exact-address bypass and log attribution across zones.
- Sources: security:S25
- Cleanup: no

### B-75. No transport test from a native IPv6 client
- Location: `P/pfb_dns_proxy.py:578`
- What is wrong: only PROXYv2 vectors and smoke listener checks.
- Scenario: IPv6 adapter substitutes wrong address.
- Consequence: ACL/log attribution errors undetected.
- Sources: test-honesty:B46
- Cleanup: no

### B-76. Shim qstates carry client port 0
- Location: `P/pfb_dns_proxy.py:575`
- What is wrong: TCP and UDP qstates lose the real port (Unbound gets it via PROXYv2).
- Scenario: module callback using port.
- Consequence: information loss for callbacks; operator impact unverified.
- Sources: security:S38
- Cleanup: no

### B-77. New/restored addresses are never bound until rc regeneration and restart
- Location: `P/pfb_dns_proxy.py:725`, `:729`; `inc:3977`
- What is wrong: address list fixed at start; addresses unavailable at start never retried.
- Scenario: DHCP/PPP/VIP addition.
- Consequence: clients on new address have no proxy listener.
- Sources: state-consistency:34
- Cleanup: no

### B-78. CLI accepts out-of-range listen ports (OverflowError outside bind handling)
- Location: `P/pfb_dns_proxy.py:673`
- What is wrong: ports parsed as arbitrary integers; `create_server` raises OverflowError outside per-listen OSError handling. (external-contracts:row34 also notes timeout validation, B-79.)
- Scenario: `--port 70000`.
- Consequence: crash instead of CLI validation error.
- Sources: local-logic:row29, external-contracts:row34
- Cleanup: no

### B-79. CLI accepts zero, negative, NaN and infinite timeouts
- Location: `P/pfb_dns_proxy.py:678`
- What is wrong: no finiteness/positivity validation.
- Scenario: `--timeout inf` or `0`.
- Consequence: infinite removes all upstream deadlines (slots held forever); zero cancels forwarding before it starts.
- Sources: local-logic:row30, security:S31
- Cleanup: no

### B-80. HOST:PORT bracket handling accepts empty or unmatched brackets
- Location: `P/pfb_dns_proxy.py:183`
- What is wrong: brackets stripped independently after host-nonempty check.
- Scenario: `[]:53` or `[::1:53`.
- Consequence: wrong host reaches upstream resolution.
- Sources: local-logic:row28
- Cleanup: no

### B-81. CLI default timeout and loopback listen fallback unasserted
- Location: `P/pfb_dns_proxy.py:678`
- What is wrong: default test checks `args.listen is None`; helpers inject `--listen`.
- Scenario: fallback/default changed.
- Consequence: standalone reachability/wait time changes undetected.
- Sources: test-honesty:B51
- Cleanup: no

### B-82. Malformed `--upstream` through the CLI parser untested
- Location: `P/pfb_dns_proxy.py:692`, `T/test_frontend_e2e.py:384`–`:396`
- What is wrong: helper tested directly only.
- Scenario: regression bypassing argparse error.
- Consequence: failure deferred past binding/boot.
- Sources: test-honesty:B54
- Cleanup: no

### B-83. PROXYv2 builder raises `struct.error` for out-of-range port
- Location: `P/proxyv2.py:18`
- What is wrong: invalid family/address are validation errors, port is not.
- Scenario: caller passes port > 65535.
- Consequence: inconsistent exception type (kernel callers supply u16).
- Sources: external-contracts:row11
- Cleanup: no

### B-84. Module init failure after resource creation skips module deinit
- Location: `P/pfb_dns_proxy.py:107`–`:135`
- What is wrong: rollback restores shim and stderr only; real init configures logging, workers, watchers.
- Scenario: writable dir with unusable logfile; in-process failure.
- Consequence: handlers/workers leak in-process; written files persist.
- Sources: failure-paths:row17
- Cleanup: no

### B-85. Failed `init_standard` rollback untested
- Location: `P/pfb_dns_proxy.py:121`
- What is wrong: no test of false/raising init after stderr redirect and callback registration.
- Scenario: rollback missing.
- Consequence: leaked callbacks/process state undetected.
- Sources: test-honesty:B31
- Cleanup: no

### B-86. Root/application logging handlers survive boot/shutdown
- Location: `P/pfb_dns_proxy.py:119`, `:123`, `:135`
- What is wrong: only stderr restored; `basicConfig` no-ops once a handler exists.
- Scenario: in-process retry after fixing the log directory.
- Consequence: earlier sink kept.
- Sources: state-consistency:35
- Cleanup: no

### B-87. Module deinit at shutdown unasserted
- Location: `P/pfb_dns_proxy.py:132`, `T/test_frontend_e2e.py:352`–`:364`, `:470`–`:504`
- What is wrong: lifecycle tests check stderr and sys.modules only.
- Scenario: deinit call removed.
- Consequence: live workers/DB handles in embedding process undetected.
- Sources: test-honesty:B30
- Cleanup: no

### B-88. Rejected second boot overwrites saved stderr
- Location: `P/pfb_dns_proxy.py:114`, `:118`, `:135`
- What is wrong: `_stderr_before_boot` written before shim install rejects re-entry.
- Scenario: second boot attempt while first is live.
- Consequence: first shutdown restores the module logger instead of the original stream.
- Sources: internal-interactions:B19, local-logic:row27
- Cleanup: no

### B-89. No-module "cwd unchanged" contract untested for an existing directory
- Location: `P/pfb_dns_proxy.py:736`, `T/test_no_module.py:231`–`:245`, `:283`–`:317`
- What is wrong: test starts with cwd already the module dir.
- Scenario: implementation chdirs when the optional dir exists.
- Consequence: caller relative paths silently re-rooted.
- Sources: test-honesty:B14
- Cleanup: no

## F. Privileges

### B-90. Privilege drop empties supplementary groups instead of initgroups(NAME)
- Location: `P/pfb_dns_proxy.py:21`, `:149`; `T/test_privilege_drop.py:106`, `:208`
- What is wrong: `setgroups([])`; root-to-root loses groups; Linux test requires empty list.
- Scenario: access via the named account's supplementary group.
- Consequence: that access disappears.
- Sources: claims-vs-code:B14
- Cleanup: no

### B-91. Privilege errors don't identify failing step; partial credentials; earlier binds hidden
- Location: `P/pfb_dns_proxy.py:142`–`:157`, `:204`–`:239`
- What is wrong: error after groups/gid changed leaves partial credentials in embedded callers; unexpected exception after an earlier bind skips `bind_all` return.
- Scenario: setuid fails after setgid.
- Consequence: ambiguous diagnosis; prior sockets invisible to outer cleanup.
- Sources: failure-paths:row18
- Cleanup: no

### B-92. Standalone CLI without `--user` runs module code from a service-writable directory with starter privileges
- Location: `P/unbound_shim.py:448`
- What is wrong: module dir inserted ahead of imports; staging assigns it to `unbound`.
- Scenario: operator launches standalone as root without `--user`.
- Consequence: whoever can write that dir gains root. Generated service passes `--user unbound`.
- Sources: security:S04
- Cleanup: no

### B-93. Drop-failure tests never inspect already-bound sockets
- Location: `T/test_privilege_drop.py:144`
- What is wrong: assert exit, message, no boot only.
- Scenario: rollback leaves listeners live.
- Consequence: configured ports stay occupied in embedding process undetected.
- Sources: test-honesty:B11
- Cleanup: no

### B-94. TLS key and context remain in process memory after privilege drop
- Location: `P/pfsense_dot.py:82`, `:111`; `P/pfb_dns_proxy.py:724`, `:735`
- What is wrong: `serve` frame retains DotSettings with cleartext key/chain for the service lifetime; process then loads service-UID-writable module code.
- Scenario: compromised `unbound`-writable module code.
- Consequence: key bytes readable from the process; file cleanup protects only disk copy.
- Sources: resources:7, security:S41
- Cleanup: no

## G. DoT

### B-95. Non-`DotConfigError` failures in DoT setup abort startup before plain DNS binds
- Location: `P/pfsense_dot.py:24`, `:39`–`:47`, `:65`–`:86`, `:100`–`:113`; `P/pfb_dns_proxy.py:696`–`:730`
- What is wrong: fallback catches only DotConfigError. Escapes: (a) non-ASCII char in base64 cert/key → `ValueError` from `b64decode` before `binascii.Error`; (b) decimal TLS port beyond Python's int-conversion digit cap → `ValueError` instead of 853 fallback; (c) temp-dir creation / PEM open/write/cleanup `OSError` outside the try around `load_cert_chain`. Load-error message also omits config path; SIGKILL after write leaves a key copy on disk.
- Scenario: malformed restore/hand edit; full/read-only/unavailable TMPDIR.
- Consequence: whole proxy (plain DNS too) exits and enters the supervisor restart loop; tests cover missing refs and load failure only after files exist.
- Sources: external-contracts:row12, external-contracts:row13, external-contracts:row14, local-logic:row21, local-logic:row22, local-logic:row23, security:S07, security:S08, security:S09, sibling-parity:12, internal-interactions:B16, claims-vs-code:B26, state-consistency:12, state-consistency:13, failure-paths:row12, resources:6
- Cleanup: no

### B-96. DoT certificate, chain and TLS port read once; quiet apply doesn't restart
- Location: `P/pfsense_dot.py:66`, `:75`, `:100`–`:114`; `P/pfb_dns_proxy.py:724`, `:758`; `inc:4040`, `:4135`
- What is wrong: no refresh path; no-change apply compares rc text containing only the config path.
- Scenario: ACME renewal of the same cert ref, TLS port change, restore.
- Consequence: old cert/port served until restart.
- Sources: claims-vs-code:B07, concurrency:row8, state-consistency:33
- Cleanup: no

### B-97. Duplicate CA refids pick the last CA; duplicate cert refids pick the first
- Location: `P/pfsense_dot.py:52`, `:78`
- What is wrong: inconsistent lookup vs pfSense.
- Scenario: restored/migrated config with repeated IDs.
- Consequence: wrong intermediate served; validation fails.
- Sources: local-logic:row24, state-consistency:14
- Cleanup: no

### B-98. Missing CA ref, CA cycle and malformed port silently degrade without diagnostic
- Location: `P/pfsense_dot.py:50`–`:59`, `:84`–`:86`
- What is wrong: partial chain or port 853 chosen silently; tests pin truncation/default without a warning.
- Scenario: missing intermediate in config; bad port text.
- Consequence: server looks healthy while clients reject cert or connect to the wrong port.
- Sources: failure-paths:row13
- Cleanup: no

### B-99. DoT upgrade relies on CPython scheduling to not lose the ClientHello; `start_tls` may return None
- Location: `P/pfb_dns_proxy.py:536`
- What is wrong: relies on callback pausing raw transport before plain reads; StreamWriter wrapper assigns possibly-None return on closing transport.
- Scenario: different scheduling/transport; disconnect during upgrade.
- Consequence: stranded handshake or attribute error (suspicion).
- Sources: external-contracts:row29
- Cleanup: no

### B-100. Split (whitespace-containing) base64 untested
- Location: `P/pfsense_dot.py:40`, `T/test_dot.py:59`–`:88`, `:94`–`:122`
- What is wrong: fixtures use uninterrupted strings.
- Scenario: whitespace normalization removed.
- Consequence: existing XML backups rejected undetected.
- Sources: test-honesty:B37
- Cleanup: no

### B-101. "Mismatched key" DoT test uses invalid key PEM
- Location: `T/test_dot.py:176`, `:177`
- What is wrong: OpenSSL rejects the junk key before comparing with the cert.
- Scenario: two valid but mismatched PEMs.
- Consequence: no oracle for the real mismatch case.
- Sources: test-honesty:B38, test-soundness:C22
- Cleanup: no

### B-102. Served intermediate chain never validated by a root-only client
- Location: `T/test_dot.py:74`
- What is wrong: placeholder PEM for CA parsing; handshakes trust self-signed server.
- Scenario: decoded chain diverges from loaded chain.
- Consequence: clients see unknown issuer undetected.
- Sources: test-honesty:B55
- Cleanup: no

### B-103. Cleanup test's spy supplies a fallback password callback
- Location: `T/test_dot.py:204`
- What is wrong: spy masks an implementation that omits its own callback.
- Scenario: regression to interactive OpenSSL prompting.
- Consequence: this test passes (subprocess test may still catch).
- Sources: local-logic:row8
- Cleanup: no

### B-104. TLS port parsed twice (normalize-once rule)
- Location: `P/pfsense_dot.py:86`
- What is wrong: valid port converted for range check and again for settings (`.agents/policy/coding.md:28`).
- Scenario: any valid port.
- Consequence: rule violation; no wrong behaviour.
- Sources: project-rules:20
- Cleanup: yes

## H. Upstream observer

### B-105. Observer report can exceed FreeBSD's 8 KiB Unix datagram limit; receiver cap tests bypass the transport
- Location: `P/pfb_upstream_observer.py:89`–`:94`; `P/pfb_dns_proxy.py:95`–`:97`, `:275`–`:287`; `T/test_upstream_observer.py:279`, `:287`
- What is wrong: all option data hex-encoded into one JSON datagram; receiver accepts 8,192 hex digits per option before envelope, already ≥ FreeBSD default `net.local.dgram.maxdgram`; sender swallows EMSGSIZE. Exact-cap tests call the decoder directly or send over Linux.
- Scenario: upstream reply with a large (≈4 KiB) EDNS option, e.g. classified EDE.
- Consequence: legitimate block reports vanish silently on the appliance while tests pass.
- Sources: external-contracts:row1, external-contracts:row15, concurrency:row10, local-logic:row26, resources:1, security:S10, sibling-parity:11
- Cleanup: no

### B-106. Observer send failures are silent; no drain at stop; no lost-report signal
- Location: `P/pfb_upstream_observer.py:89`–`:99`, `P/pfb_dns_proxy.py:450`, `:497`
- What is wrong: missing listener, backpressure, permission errors and oversize all dropped silently.
- Scenario: receiver absent/restarting/queue full.
- Consequence: missing Upstream Block rows and counters with no indication.
- Sources: concurrency:row9, failure-paths:row15, state-consistency:15
- Cleanup: no

### B-107. DNS served before the observer socket exists
- Location: `P/pfb_dns_proxy.py:743`, `:747`
- What is wrong: receiver binds after boot/listener start; upgrade may restart proxy before Unbound.
- Scenario: block fetched during startup/restart.
- Consequence: report lost; entry cached in Unbound so later hits never report it.
- Sources: external-contracts:row35, state-consistency:32
- Cleanup: no

### B-108. Receiver rejects whole report when an unrelated option breaches count/size cap
- Location: `P/pfb_dns_proxy.py:275`, `:277`; `P/pfb_upstream_observer.py:89`
- What is wrong: >8 options or one >4 KiB option discards everything, including a recognized EDE; native classifier has no such caps.
- Scenario: upstream reply with 9 options including a block EDE.
- Consequence: block not logged; Linux tests inject directly.
- Sources: internal-interactions:B12, sibling-parity:10
- Cleanup: no

### B-109. Observer extraction stricter than native: one unreadable field drops whole observation
- Location: `P/pfb_upstream_observer.py:83`–`:89`
- What is wrong: unavailable address metadata or failing EDNS iteration skips the report; native falls back to loopback / empty option list and still classifies flags.
- Scenario: partial SWIG objects on the appliance.
- Consequence: NXRA vanishes from log and group counts.
- Sources: internal-interactions:B13, failure-paths:row16, local-logic:row25, state-consistency:16
- Cleanup: no

### B-110. Null response (upstream timeout) treated as observer failure
- Location: `P/pfb_upstream_observer.py:88`
- What is wrong: Unbound invokes callback before null check; `response.rep` on None.
- Scenario: upstream timeout.
- Consequence: consumes one-time warning; normal silence labelled observer failure.
- Sources: external-contracts:row16
- Cleanup: no

### B-111. Coalesced/prefetch queries attributed to the head of the mesh reply list only
- Location: `P/pfb_upstream_observer.py:83`, `:85`
- What is wrong: one report per upstream fetch names the first client; refreshes can get loopback.
- Scenario: several clients merged onto one upstream request.
- Consequence: one client logged as blocked, others unattributed (native also reads first entry; contract unclear).
- Sources: external-contracts:row17, security:S39, state-consistency:17
- Cleanup: no

### B-112. Observer docs claim universal raw reports and real-client attribution
- Location: `P/pfb_upstream_observer.py:7`, `:83`; `P/pfb_dns_proxy.py:275`, `:420`; `pfb_unbound.py:3903`
- What is wrong: full socket loses reports; >8 options/4 KiB discarded; head-of-list only; logs 127.0.0.1 without client.
- Scenario: shared/cached answers.
- Consequence: claim exceeds delivery.
- Sources: claims-vs-code:B18
- Cleanup: no

### B-113. "Unbound rewrites every reply / AA=0" generalization too broad
- Location: `P/pfb_upstream_observer.py:9`, `P/pfb_dns_proxy.py:30`, `T/test_upstream_observer.py:3`
- What is wrong: Unbound can preserve AA or set it for local alias; evidence covers two forwarded NXDOMAIN examples.
- Scenario: authoritative or local-alias reply.
- Consequence: documented rationale overstated.
- Sources: claims-vs-code:B19
- Cleanup: no

### B-114. Observer registration failures leak the socket and can bypass fail-open
- Location: `P/pfb_upstream_observer.py:47`–`:63`, `:89`
- What is wrong: raised registration exception bypasses intended return; failed `setblocking` or false registration holds descriptor until deinit; callback allocates hex/JSON per response even with receiver absent.
- Scenario: registration raises on target Unbound.
- Consequence: possible Resolver start failure; descriptor held; per-response CPU/allocation.
- Sources: failure-paths:row14, resources:8
- Cleanup: no

### B-115. Observer init/registration failure branches untested; untyped callbacks also lack coverage
- Location: `P/pfb_upstream_observer.py:49`, `:52`, `:55`, `:91`; `T/test_upstream_observer.py:48`–`:65`, `:96`–`:99`
- What is wrong: socket-allocation/fcntl failure, registration refused/false, missing-mesh-reply branches not induced.
- Scenario: startup warning/fallback regresses.
- Consequence: resolution down or telemetry absent without cause, undetected.
- Sources: project-rules:22, test-honesty:B40
- Cleanup: no

### B-116. Sender with empty mesh reply list untested
- Location: `P/pfb_upstream_observer.py:85`
- What is wrong: sender fixture always has a nonempty list.
- Scenario: sender drops reports with no mesh client.
- Consequence: resolver-originated upstream blocks disappear undetected.
- Sources: test-honesty:B62
- Cleanup: no

### B-117. Observer receiver trusts any sender; qname validation is length/type only
- Location: `P/pfb_dns_proxy.py:275`–`:291`, `:431`
- What is wrong: no provenance, DNS-name grammar or response-flag check.
- Scenario: process able to write to the socket sends crafted reports.
- Consequence: forged Upstream block rows and counter increments (CSV escaping holds).
- Sources: security:S24, failure-paths:row19
- Cleanup: no

### B-118. Observer socket created with inherited umask before chmod 0600
- Location: `P/pfb_dns_proxy.py:447`
- What is wrong: window between bind and chmod.
- Scenario: permissive startup umask, traversable directory.
- Consequence: other users queue forged reports.
- Sources: security:S22
- Cleanup: no

### B-119. Sender trusts whoever owns the relative socket path
- Location: `P/pfb_upstream_observer.py:92`
- What is wrong: no peer identity check.
- Scenario: process with write access to the module dir replaces the name.
- Consequence: receives client addresses/qnames/EDNS, suppresses genuine logs.
- Sources: security:S11
- Cleanup: no

### B-120. Observer pathname left behind when chmod/endpoint setup fails after bind
- Location: `P/pfb_dns_proxy.py:444`–`:456`
- What is wrong: descriptor closed but path never recorded in `self._observer`. external-contracts:row28 adds: mode 0600 tied to proxy user, so a Resolver under a different UID loses reports; resources:12 adds untransferred listeners and unlink-failure cleanup (see B-67, B-123).
- Scenario: chmod or `create_datagram_endpoint` raises.
- Consequence: stale filesystem entry until next start removes it.
- Sources: cleanup:D2, sibling-parity:21, test-soundness:C37, external-contracts:row28, resources:12
- Cleanup: no

### B-121. Post-bind observer setup failure untested
- Location: `P/pfb_dns_proxy.py:453`, `T/test_upstream_observer.py:327`–`:370`, `:425`–`:436`
- What is wrong: failure test uses a regular file that blocks bind.
- Scenario: chmod/attach failure.
- Consequence: leftover path undetected.
- Sources: test-honesty:B50
- Cleanup: no

### B-122. Any socket at the observer path assumed stale; stop unlinks by path without identity
- Location: `P/pfb_dns_proxy.py:437`–`:456`, `:494`–`:499`
- What is wrong: second instance (or second `serve_observer` call) replaces a live path; older owner's stop unlinks newer owner's entry; lstat/unlink race.
- Scenario: two proxies sharing module dir on disjoint DNS addresses; restart overlap.
- Consequence: live observer severed, reports routed to wrong process or lost.
- Sources: concurrency:row11, external-contracts:outside1, internal-interactions:B20, security:S23, state-consistency:30, local-logic:row42, failure-paths:row23
- Cleanup: no

### B-123. Non-ENOENT observer unlink error in `stop()` skips UDP task cancellation and module shutdown
- Location: `P/pfb_dns_proxy.py:498`–`:503`, `:759`–`:762`
- What is wrong: only FileNotFoundError suppressed.
- Scenario: permission change on directory during service.
- Consequence: no graceful worker/counter cleanup; stderr not restored.
- Sources: concurrency:row12, local-logic:row43, external-contracts:outside3
- Cleanup: no

### B-124. Receiver/sender forwarding state can drift
- Location: `P/pfb_dns_proxy.py:746`, `inc:12290`
- What is wrong: receiver binds in every module run; sender install requires forwarding; classification uses boot-time INI.
- Scenario: forwarding toggled at the Resolver while proxy and INI stay live.
- Consequence: no sender, or a callback whose events are discarded.
- Sources: internal-interactions:B17
- Cleanup: no

### B-125. Receiver created in recursive mode where no sender runs
- Location: `P/pfb_dns_proxy.py:745`
- What is wrong: idle socket and possible warning when Resolver is recursive.
- Scenario: recursive mode.
- Consequence: unused resource; gate only if forwarding state is cheaply knowable.
- Sources: cleanup:C34
- Cleanup: yes

### B-126. Observer module lacks `from __future__ import annotations` and type hints
- Location: `P/pfb_upstream_observer.py:24`, `:47`
- What is wrong: five callbacks untyped (`.agents/context/lang-python.md:5`–`6`).
- Scenario: n/a.
- Consequence: rule violation.
- Sources: project-rules:21
- Cleanup: no

### B-127. Upstream group DB increment untested
- Location: `P/pfb_dns_proxy.py:431`, `T/conftest.py:38`
- What is wrong: tests observe CSV rows; log sink replaced; DB off.
- Scenario: rows kept but increment bypassed.
- Consequence: Upstream blocks undercounted in Reports.
- Sources: test-honesty:B01
- Cleanup: no

### B-128. Malformed-report oracle checks only Upstream_Block rows
- Location: `P/pfb_dns_proxy.py:275`, `T/test_upstream_observer.py:238`–`:276`
- What is wrong: inputs that yield zero rows when accepted (e.g. invalid option number, no EDE) can't distinguish rejection.
- Scenario: invalid report reaches the module.
- Consequence: invalid-report diagnostic bypassed undetected.
- Sources: test-honesty:B02
- Cleanup: no

### B-129. qname length boundary (1024 / empty) untested
- Location: `P/pfb_dns_proxy.py:275`, `T/test_upstream_observer.py:263`–`:285`
- What is wrong: only one over-cap input.
- Scenario: lower cap or zero.
- Consequence: valid long names lose upstream logging undetected.
- Sources: test-honesty:B03
- Cleanup: no

### B-130. Sender nonblocking mode untested
- Location: `P/pfb_upstream_observer.py:51`, `T/test_upstream_observer.py:102`–`:131`
- What is wrong: tests pass with blocking I/O.
- Scenario: nonblocking lost.
- Consequence: Unbound stalls delivering telemetry.
- Sources: test-honesty:B39
- Cleanup: no

### B-131. Repeated sender formatting failures: one-warning behaviour untested
- Location: `P/pfb_upstream_observer.py:96`, `T/test_upstream_observer.py:134`–`:144`, `:293`–`:300`
- What is wrong: single call only.
- Scenario: warning per reply.
- Consequence: log flood undetected.
- Sources: test-honesty:B41
- Cleanup: no

### B-132. Observer socket close on module deinit untested
- Location: `P/pfb_upstream_observer.py:60`, `T/test_upstream_observer.py:65`–`:69`
- What is wrong: fixture closes socket directly.
- Scenario: close removed from deinit.
- Consequence: descriptor leak on lifecycle transitions.
- Sources: test-honesty:B47
- Cleanup: no

### B-133. Observer tests use absolute AF_UNIX paths under pytest temp base
- Location: `T/test_upstream_observer.py:86`
- What is wrong: long temp base can exceed `sun_path`; `_listen` raw socket not closed on failed bind.
- Scenario: extended temp directory.
- Consequence: tests fail at bind/send before assertions.
- Sources: test-soundness:C01
- Cleanup: no

### B-134. Observer fixture leaks shim callback registrations
- Location: `T/test_upstream_observer.py:57`
- What is wrong: copies all registrars, replaces only query-response; closes only socket.
- Scenario: script registers another callback.
- Consequence: shared `shim.callbacks` polluted; worker-order-dependent failures.
- Sources: test-soundness:C02
- Cleanup: no

### B-135. Observer integration test runs unchrooted with absolute path and no user switch
- Location: `T/test_integration_unbound.py:241`
- What is wrong: direct Frontend with absolute receiver path; Debian resolver without chroot/username.
- Scenario: production relative paths, ownership, chroot or FreeBSD limits discard reports.
- Consequence: test passes regardless.
- Sources: state-consistency:3
- Cleanup: no

## I. Unbound shim

### B-136. Shim install mutates state before `chdir`, outside the rollback `try`
- Location: `P/unbound_shim.py:437`–`:481` (chdir at `:448`/`:449`); `P/pfb_dns_proxy.py:114`–`:135`
- What is wrong: `_saved`, builtins and `sys.path` changed, then `chdir` raises before the protected import. Existing failure test starts in a valid module dir and fails at import. concurrency:row7 also reports the second-boot stderr overwrite (B-88); state-consistency:10 notes import failure leaves cwd changed.
- Scenario: missing or inaccessible module directory; in-process retry.
- Consequence: retry raises "shim already installed"; injected globals and path persist. CLI exits.
- Sources: concurrency:row7, external-contracts:row10, failure-paths:row10, local-logic:row16, resources:5, security:S06, sibling-parity:20, state-consistency:10, internal-interactions:B18, claims-vs-code:B12
- Cleanup: no

### B-137. Failed module import leaves cwd changed and erases previously registered callbacks
- Location: `P/unbound_shim.py:463`–`:481`
- What is wrong: saved state covers builtins, path and module binding only.
- Scenario: import raises after chdir.
- Consequence: caller in another directory; prior callbacks lost.
- Sources: failure-paths:row11
- Cleanup: no

### B-138. Uninstall restores only `pfb_unbound` in `sys.modules`; callbacks cleared not restored
- Location: `P/unbound_shim.py:475`
- What is wrong: sibling `pfb_dnsbl_regex_rules` stays cached; callbacks dict cleared.
- Scenario: later boot from another directory.
- Consequence: reuses previous sibling implementation.
- Sources: state-consistency:11
- Cleanup: no

### B-139. `sys.path` restored by value
- Location: `P/unbound_shim.py:479`
- What is wrong: removes the value, not the inserted entry.
- Scenario: code removed the inserted entry and the same path pre-existed.
- Consequence: pre-existing entry removed.
- Sources: local-logic:row17
- Cleanup: no

### B-140. RRSIG preceding its covered RRset becomes a separate RRset
- Location: `P/unbound_shim.py:196`, `:209`–`:211`; `pfb_unbound.py:2720`, `:7542`
- What is wrong: signatures attach only to an already-seen covered set; native Unbound folds earlier signatures in.
- Scenario: signed lone CNAME with RRSIG first.
- Consequence: answer looks like two RRsets (`an_numrrsets > 1` triggers CNAME target inspection), first type / reply-log type differ; filter result depends on RR order. Test sends covered RR first.
- Sources: claims-vs-code:B17, external-contracts:row8, internal-interactions:B24, local-logic:row18, sibling-parity:16, state-consistency:8
- Cleanup: no

### B-141. RRset case-folded grouping and member-before-signature ordering untested
- Location: `P/unbound_shim.py:209`, `T/test_unbound_shim.py:222`–`:312`
- What is wrong: data gives distinct sets or one RR per set.
- Scenario: grouping or ordering regression.
- Consequence: wrong set count or signature walked as data, undetected.
- Sources: test-honesty:B08
- Cleanup: no

### B-142. `DNSMessage.question` and `default_ttl` exposed but ignored; text types restricted
- Location: `P/unbound_shim.py:273`, `:277`
- What is wrong: native builder uses both; shim drops them and rejects types beyond five (e.g. MX).
- Scenario: module using default TTL or question list.
- Consequence: different result than native; shipped callers unaffected.
- Sources: external-contracts:row9, sibling-parity:15
- Cleanup: no

### B-143. Encoded RR field overflow raises outside the `ValueError` handler
- Location: `P/unbound_shim.py:273`–`:285`
- What is wrong: `struct.pack` failure (e.g. TXT RDATA > 65535) escapes; API raises instead of returning false. local-logic:row19 also notes ignored question/default_ttl (B-142).
- Scenario: oversized validated text RR.
- Consequence: caller's false-branch never taken.
- Sources: failure-paths:row8, local-logic:row19
- Cleanup: no

### B-144. Missing reply list asserts before callback protection
- Location: `P/unbound_shim.py:351`–`:367`
- What is wrong: assertion and diagnostic-write failure escape the catch.
- Scenario: qstate reply list absent (other caller / module mutation).
- Consequence: reply callback failure outside `resolve` handling; client loses reply.
- Sources: failure-paths:row9, local-logic:row20
- Cleanup: no

### B-145. Message sections alias source lists while RRsets/TTL/counts are computed once
- Location: `P/unbound_shim.py:242`
- What is wrong: later list edit changes serialized records but not module view (and vice versa).
- Scenario: module edits sections or `rep.rrsets` in place.
- Consequence: inconsistent view vs wire.
- Sources: state-consistency:9
- Cleanup: no

### B-146. Reply TTL semantics differ from native (raw min / zero, no TTL limits)
- Location: `P/unbound_shim.py:227`
- What is wrong: native uses no-RR TTL and applies cache TTL limits incl. negative SOA.
- Scenario: resolver TTL settings configured.
- Consequence: logged TTLs and synthesized-answer caching differ from native.
- Sources: sibling-parity:24
- Cleanup: no

### B-147. Short qtype/class name table: CAA logged as TYPE257
- Location: `P/unbound_shim.py:184`, `:185`, `:227`; `P/dnswire.py:35`, `:85`
- What is wrong: native names come from sldns.
- Scenario: CAA or other defined types; non-IN classes.
- Consequence: reply and upstream-block logs show generic names; test checks AAAA/IN and an unknown code only.
- Sources: claims-vs-code:B16, sibling-parity:17
- Cleanup: no

### B-148. Inserting ordinary RRs ahead of accumulated signatures shifts lists repeatedly
- Location: `P/unbound_shim.py:223`
- What is wrong: quadratic list shifting on interleaved large RRsets.
- Scenario: upstream supplying large interleaved RRset.
- Consequence: shared event-loop work (bounded by TCP frame size).
- Sources: security:S05
- Cleanup: no

### B-149. Unregistered reply callback test asserts nothing observable
- Location: `T/test_unbound_shim.py:151`
- What is wrong: only invokes the function (`.agents/policy/testing.md:17`).
- Scenario: spurious log/side effect without raising.
- Consequence: passes.
- Sources: project-rules:1
- Cleanup: no

### B-150. Unregistered query-response callback test asserts nothing observable
- Location: `T/test_unbound_shim.py:180`
- What is wrong: same as above for query-response.
- Scenario: same.
- Consequence: passes.
- Sources: project-rules:2
- Cleanup: no

### B-151. Unencodable-RR test starts with `return_msg=None`
- Location: `T/test_unbound_shim.py:249`, `P/unbound_shim.py:281`
- What is wrong: clearing the original result passes the assertion.
- Scenario: rejected replacement erases an existing reply.
- Consequence: preservation unpinned.
- Sources: local-logic:row1, test-honesty:B05
- Cleanup: no

### B-152. No-cache oracle snapshots only top-level container sizes
- Location: `T/test_unbound_shim.py:111`
- What is wrong: same qstate repeated; nested caches invisible.
- Scenario: cache retaining per-name entries.
- Consequence: unbounded growth undetected.
- Sources: test-honesty:B04
- Cleanup: no

### B-153. Shim cwd assertions primed by `monkeypatch.chdir(tmp_path)`
- Location: `P/unbound_shim.py:449`, `T/test_unbound_shim.py:318`
- What is wrong: removed chdir leaves assertions green (root-gated privilege test is the only real cover).
- Scenario: standalone startup looks for config/observer socket in wrong dir.
- Consequence: undetected without root coverage.
- Sources: test-honesty:B06
- Cleanup: no

### B-154. Module-dir `sys.path` insertion/removal on success untested
- Location: `P/unbound_shim.py:448`, `T/test_unbound_shim.py:318`–`:354`
- What is wrong: no sibling-import or post-uninstall path assertion.
- Scenario: wrong sibling resolved; stale path after repeat embedding.
- Consequence: undetected.
- Sources: test-honesty:B07
- Cleanup: no

### B-155. CD mask in from-message conversion untested
- Location: `P/unbound_shim.py:256`, `T/test_unbound_shim.py:265`–`:291`
- What is wrong: all inputs have CD clear.
- Scenario: mask removed.
- Consequence: module sees different flags, undetected.
- Sources: test-honesty:B48
- Cleanup: no

### B-156. Double install reentry check untested
- Location: `P/unbound_shim.py:440`
- What is wrong: no second install before uninstall.
- Scenario: reentry check removed.
- Consequence: saved originals overwritten, wrong restore.
- Sources: test-honesty:B59
- Cleanup: no

### B-157. stderr flush untested
- Location: `P/unbound_shim.py:79`
- What is wrong: StringIO inspected after return.
- Scenario: flush removed.
- Consequence: readiness/diagnostics hidden from supervisor.
- Sources: test-honesty:B61
- Cleanup: no

### B-158. Failed-install test has no independent cleanup if rollback regresses
- Location: `T/test_unbound_shim.py:346`
- What is wrong: relies on production rollback.
- Scenario: rollback regression.
- Consequence: builtins/module identities/saved marker cascade into later tests.
- Sources: test-soundness:C35
- Cleanup: no

### B-159. Name text rendering may differ from native for escaped / non-ASCII labels
- Location: `P/dnswire.py:131`, `P/unbound_shim.py:180`
- What is wrong: escaping and strict UTF-8 label view feed different lookup modes.
- Scenario: legal escaped/non-ASCII label.
- Consequence: original-name vs CNAME-target matching use different identities (suspicion).
- Sources: internal-interactions:B25
- Cleanup: no

### B-160. CD and module AA bits in frontend replies unpinned
- Location: `P/pfb_dns_proxy.py:258`, `T/test_frontend_e2e.py:65`–`:101`, `T/test_unbound_shim.py:257`–`:262`
- What is wrong: no fixture pins CD preservation or copied AA.
- Scenario: either removed.
- Consequence: header semantics misstated undetected.
- Sources: test-honesty:B32
- Cleanup: no

### B-161. No independent oracle for local EDNS behaviour (errors, payload size, option stripping)
- Location: `P/pfb_dns_proxy.py:247`
- What is wrong: tests assert only OPT type; chase tests use same helper.
- Scenario: EDNS omitted on SERVFAIL or client options echoed.
- Consequence: undetected.
- Sources: test-honesty:B33
- Cleanup: no

### B-162. Upstream SERVFAIL/NXDOMAIN callback inputs not inspected
- Location: `P/pfb_dns_proxy.py:368`, `T/test_frontend_e2e.py:236`–`:245`, `:311`–`:330`
- What is wrong: only REFUSED pinned.
- Scenario: wrong base rcode/callback kind given to module.
- Consequence: module event/log accounting wrong, undetected.
- Sources: test-honesty:B34
- Cleanup: no

### B-163. Module-provided additional section in replacements unpinned
- Location: `P/pfb_dns_proxy.py:259`
- What is wrong: shim test supplies answer only.
- Scenario: additional RRs dropped.
- Consequence: data loss undetected.
- Sources: test-honesty:B56
- Cleanup: no

## J. DNS wire codec

### B-164. Compression pointers only checked for backward direction
- Location: `P/dnswire.py:193`–`:225`, `:242`–`:293`
- What is wrong: target not required to be a prior name; label consumption advances cursor, so backwardness alone doesn't rule out cycles (hop cap does); zero byte in header/fixed data decodes as root. Docs/tests attribute termination to backwardness.
- Scenario: crafted pointer into unrelated earlier bytes.
- Consequence: malformed packet reaches local policy; parser disagreement yields synthetic answer where strict parsing rejects.
- Sources: external-contracts:row36, local-logic:row51, security:S27, failure-paths:row30, claims-vs-code:B29
- Cleanup: no

### B-165. 127-hop pointer cap rejects legal short names
- Location: `P/dnswire.py:77`, `:201`, `:224`
- What is wrong: label count doesn't bound pointer-only links. resources:18 also notes memory multiplication and list shifts.
- Scenario: >127 chained aliases to a one-label name.
- Consequence: module mode turns such upstream response into SERVFAIL.
- Sources: local-logic:row50, resources:18
- Cleanup: no

### B-166. Bytes beyond the declared counts accepted and dropped
- Location: `P/dnswire.py:264`, `:293`; `P/pfb_dns_proxy.py:344`
- What is wrong: trailing data ignored; local policy judges parsed prefix; forwarding keeps bytes; round-trip loses them; wire test asserts acceptance.
- Scenario: malformed request with trailing bytes.
- Consequence: validation outcome depends on whether a filter answers.
- Sources: external-contracts:row37, security:S29, state-consistency:38
- Cleanup: no

### B-167. `name_from_rdata` ignores consumed length
- Location: `P/dnswire.py:195`
- What is wrong: valid name followed by garbage accepted.
- Scenario: CNAME RDATA with trailing bytes.
- Consequence: latent acceptance of malformed RDATA.
- Sources: local-logic:row52
- Cleanup: no

### B-168. Fixed-width RDATA (A/AAAA) accepted at any length
- Location: `P/dnswire.py:245`, `:289`
- What is wrong: treated as opaque.
- Scenario: backend sends malformed address data.
- Consequence: SafeSearch treats it as resolved, displacing baked fallback, and reissues invalid records.
- Sources: security:S28
- Cleanup: no

### B-169. TXT parsing uses shell tokenization, not DNS master-file escapes
- Location: `P/dnswire.py:340`, `:341`
- What is wrong: `shlex` semantics for decimal escapes/backslashes.
- Scenario: TXT text with `\DDD` escapes.
- Consequence: different TXT octets than native.
- Sources: external-contracts:row38, local-logic:row54, state-consistency:39
- Cleanup: no

### B-170. Compression keys fold ASCII case
- Location: `P/dnswire.py:315`
- What is wrong: later name spelled as earlier spelling.
- Scenario: re-encoding multi-name message.
- Consequence: exact presentation lost.
- Sources: local-logic:row53
- Cleanup: no

### B-171. "Everything already written" compression claim overstates dictionary
- Location: `P/dnswire.py:300`, `:330`
- What is wrong: only question/owner suffix offsets within 14 bits tracked.
- Scenario: names first seen in RDATA.
- Consequence: written again; larger replies; doc inaccurate.
- Sources: claims-vs-code:B30
- Cleanup: no

### B-172. TTL and record type normalized twice in text RR path
- Location: `P/dnswire.py:372`, `:376`
- What is wrong: normalize-once rule (`.agents/policy/coding.md:28`).
- Scenario: synthesized answers.
- Consequence: rule violation.
- Sources: project-rules:25
- Cleanup: yes

### B-173. Pointer hop tests pin 100 accept / 200 reject only
- Location: `P/dnswire.py:224`, `T/test_hostile.py:89`–`:98`
- What is wrong: many ceilings pass.
- Scenario: ceiling changed.
- Consequence: accepted answers rejected or more decode work, undetected.
- Sources: test-honesty:B21
- Cleanup: no

### B-174. Truncated-pointer test fails the size precheck before reaching the pointer
- Location: `T/test_dnswire.py:184`
- What is wrong: message too short.
- Scenario: pointer bounds check regresses.
- Consequence: undetected.
- Sources: test-honesty:B20
- Cleanup: no

### B-175. Total-record cap test changes only ARCOUNT
- Location: `P/pfb_dns_proxy.py:339`, `T/test_hostile.py:117`–`:124`
- What is wrong: counting only additional passes.
- Scenario: excess records spread across sections.
- Consequence: normal processing instead of header-only error.
- Sources: test-honesty:B22
- Cleanup: no

### B-176. Compressed RDATA layouts tested for CNAME/MX/SOA only
- Location: `P/dnswire.py:61`, `T/test_dnswire.py:75`–`:92`
- What is wrong: NS, PTR, MD, MF, MB, MG, MR, MINFO unpinned.
- Scenario: layout removed/changed.
- Consequence: shim sees wrong data.
- Sources: test-honesty:B42
- Cleanup: no

### B-177. MX/SOA subfield overrun and surplus-within-RDLENGTH untested
- Location: `P/dnswire.py:255`, `T/test_dnswire.py:231`–`:241`
- What is wrong: only packet/name overrun tested.
- Scenario: reject relaxed.
- Consequence: incorrectly decoded RR consumed.
- Sources: test-honesty:B43
- Cleanup: no

### B-178. Name escape encoding untested
- Location: `P/dnswire.py:158`, `T/test_dnswire.py:100`–`:106`, `:197`–`:213`
- What is wrong: decimal escapes, escaped backslash, dangling escapes, empty name unpinned.
- Scenario: re-encode differs or malformed owner accepted.
- Consequence: undetected.
- Sources: test-honesty:B44
- Cleanup: no

### B-179. TXT/SOA/TTL boundary rejects untested
- Location: `P/dnswire.py:342`, `T/test_dnswire.py:139`–`:155`
- What is wrong: missing TXT token, just-in-range TXT, SOA counter range, TTL overflow absent.
- Scenario: rejection moves to serialization failure.
- Consequence: undetected.
- Sources: test-honesty:B45
- Cleanup: no

### B-180. "256-octet" name test builds 257 octets
- Location: `T/test_dnswire.py:202`
- What is wrong: off by one.
- Scenario: limit off by one.
- Consequence: first invalid size unpinned.
- Sources: local-logic:row9
- Cleanup: no

## K. Test infrastructure and soundness

### B-181. `docker exec cat` exit status and stderr discarded in clause-shape socket scan
- Location: `T/test_unbound_clause_shape.py:70`
- What is wrong: failed read parsed as an empty table. external-contracts:row2 also notes little-endian address literals (B-182).
- Scenario: dead container, missing IPv6 proc table, daemon error.
- Consequence: misleading missing-listener report; negative/exact-set assertions accept missing evidence.
- Sources: external-contracts:row2, failure-paths:row1, local-logic:row2, project-rules:3, test-soundness:C04
- Cleanup: no

### B-182. Loopback /proc literals assume little-endian host
- Location: `T/test_unbound_clause_shape.py:46`
- What is wrong: hard-coded host-order words.
- Scenario: big-endian Docker host.
- Consequence: zero matches; false port regression.
- Sources: test-soundness:C03
- Cleanup: no

### B-183. Clause-shape equality only compares sockets on exact 127.0.0.1/::1
- Location: `T/test_unbound_clause_shape.py:61`, `:74`, `:128`
- What is wrong: wildcard or other listeners filtered out; no-clause case checks a subset.
- Scenario: unintended extra listener.
- Consequence: "only" claim passes with exposure.
- Sources: claims-vs-code:B10, test-honesty:B53
- Cleanup: no

### B-184. Docker fixtures start resources before their cleanup guard; sequential teardown
- Location: `T/test_integration_unbound.py:182`–`:203`, `T/test_unbound_clause_shape.py:93`–`:105`, `T/test_upstream_observer.py:86`
- What is wrong: authoritative responder and container created before LogTail/try; `docker rm` failure/timeout skips log-follower and responder cleanup; nonzero rm ignored; observer test socket closed only by GC on failed bind.
- Scenario: setup exception, Docker timeout, interrupt.
- Consequence: stranded container, follower, responder thread.
- Sources: failure-paths:row2, local-logic:row3, local-logic:row7, project-rules:8, resources:2, test-soundness:C12
- Cleanup: no

### B-185. Unbounded waits/joins in Docker and fake-authority cleanup, outside per-test alarm
- Location: `T/frontend_helpers.py:163`–`:168`, `T/test_unbound_clause_shape.py:103`, `T/test_integration_unbound.py:134`, `:196`–`:203`
- What is wrong: bare waits/joins in module-scoped fixtures.
- Scenario: stuck worker or timer.
- Consequence: suite stalls; later socket cleanup skipped.
- Sources: concurrency:row1, project-rules:18
- Cleanup: no

### B-186. Log pump ignores EOF while waiting for readiness
- Location: `T/test_integration_unbound.py:116`
- What is wrong: predicate doesn't observe process exit/pipe close.
- Scenario: Unbound exits before readiness marker.
- Consequence: whole watchdog budget spent; no STUCK/ENVIRONMENT distinction (also clause-shape suite).
- Sources: project-rules:7
- Cleanup: no

### B-187. Fake responder thread errors not propagated
- Location: `T/frontend_helpers.py:154`
- What is wrong: decode/send failure exits thread silently; join without deadline; completed Timers retained; LogTail has the same EOF/exception gap.
- Scenario: responder exception.
- Consequence: next assertion sees timeout/SERVFAIL without cause.
- Sources: test-soundness:C31
- Cleanup: no

### B-188. Integration image claims Unbound 1.26.1 but is unpinned
- Location: `T/test_integration_unbound.py:43`, `:85`, `:504`
- What is wrong: reuses any local tag or builds from unpinned Debian packages; build persists. claims-vs-code:B11 also notes AA-clear inputs (B-189); external-contracts:row3 notes chroot/user disabled.
- Scenario: two machines.
- Consequence: version-sensitive assertions run against different binaries; mirror outage fails setup.
- Sources: claims-vs-code:B11, external-contracts:row3, test-soundness:C11
- Cleanup: no

### B-189. AA-rewrite/shielding tests never send AA set
- Location: `T/test_integration_unbound.py:655`, `:657`
- What is wrong: inputs already AA clear (and RA set except NXRA arm); observes proxy output only.
- Scenario: Unbound begins preserving AA.
- Consequence: premise unverified; green assertions reflect unchanged input.
- Sources: test-honesty:B18, test-soundness:C36
- Cleanup: no

### B-190. Module-scoped authoritative zone and responder state shared across tests
- Location: `T/test_integration_unbound.py:182`, `:461`, `:463`, `:574`–`:575`, `:598`–`:599`, `:618`–`:619`, `:662`
- What is wrong: AUTHORITATIVE dict passed by reference and mutated; queries/verdicts/cache retained.
- Scenario: later fixture inspecting/reusing the zone.
- Consequence: cross-test leakage and growth (UUID names limit clashes).
- Sources: project-rules:10, state-consistency:2, test-soundness:C13
- Cleanup: no

### B-191. Concurrent grouping test relies on a 300 ms delay, no overlap barrier
- Location: `T/test_integration_unbound.py:218`–`:227`, `:453`–`:481`
- What is wrong: assertions also pass for sequential processing.
- Scenario: scheduling delay or TCP service order.
- Consequence: concurrency path never exercised while green.
- Sources: concurrency:row3, project-rules:9, test-honesty:B19, test-soundness:C14
- Cleanup: no

### B-192. Retry cases compare CSV row sets, waiving counts
- Location: `T/test_integration_unbound.py:570`
- What is wrong: any number of duplicates passes.
- Scenario: duplicate or lost per-attempt accounting.
- Consequence: ships undetected.
- Sources: test-honesty:B17
- Cleanup: no

### B-193. Test EDE parser reads without checking option length
- Location: `T/test_integration_unbound.py:638`
- What is wrong: reads two bytes for short options; advances past available bytes.
- Scenario: malformed/truncated EDE.
- Consequence: consumes another header or generic `struct.error`.
- Sources: local-logic:row6, test-soundness:closing4
- Cleanup: no

### B-194. Free-port helpers release the port before use
- Location: `T/dot_helpers.py:23`, `T/test_integration_unbound.py:149`, `:183`, `T/frontend_helpers.py:192`–`:195`
- What is wrong: TCP probe then release; fake upstream binds UDP later; Docker host networking Linux-only.
- Scenario: another process grabs the port; "dead" upstream port has a UDP owner.
- Consequence: spurious CI failures; dead-upstream tests contact unrelated services.
- Sources: concurrency:row2, external-contracts:row4, test-soundness:C32
- Cleanup: no

### B-195. Listen-error tests assume `203.0.113.9` is unbindable
- Location: `T/test_listen_errors.py:100`, `:101`
- What is wrong: host may assign it or allow nonlocal bind.
- Scenario: such host.
- Consequence: expected failure becomes a working listener or timeout.
- Sources: external-contracts:row6, test-soundness:C09
- Cleanup: no

### B-196. Listen-error tests reuse a port number across addresses/transports
- Location: `T/test_listen_errors.py:40`
- What is wrong: one held tuple, others assumed free.
- Scenario: concurrently occupied tuple.
- Consequence: expected-working listener fails.
- Sources: test-soundness:C10
- Cleanup: no

### B-197. hang_guard discards a pre-existing ITIMER_REAL
- Location: `T/hang_guard.py:25`–`:31`
- What is wrong: restores handler, overwrites and finally clears the previous timer.
- Scenario: enclosing timer armed.
- Consequence: that timeout lost.
- Sources: concurrency:row6, external-contracts:row7, local-logic:row12, state-consistency:5
- Cleanup: no

### B-198. hang_guard accepts zero/invalid settings and arms before its cleanup guard
- Location: `T/hang_guard.py:4`, `:18`–`:20`, `:25`
- What is wrong: zero disarms; negative/nonfinite raises after handler replaced; autouse ordering can let other fixtures escape. resources:4 also notes helper sockets outside cleanup (B-200).
- Scenario: misconfigured watchdog.
- Consequence: no guard, or handler left installed.
- Sources: local-logic:row11, resources:4, test-soundness:C27, claims-vs-code:B15
- Cleanup: no

### B-199. Watchdog raises catchable `TimeoutError` (an OSError) once
- Location: `T/hang_guard.py:19`–`:31`
- What is wrong: proxy I/O and module handlers catch it; one-shot; module-scoped setup/teardown outside it.
- Scenario: alarm fires inside a catching path.
- Consequence: normal SERVFAIL/close branch taken; continuing hang unguarded or apparent pass.
- Sources: failure-paths:row7, project-rules:16, internal-interactions:B23
- Cleanup: no

### B-200. Test helpers allocate sockets/connections before their cleanup scope
- Location: `T/frontend_helpers.py:190`–`:202`, `:279`–`:317`
- What is wrong: FakeProxyUpstream binds UDP after TCP inside `__aenter__`; multi-client comprehensions open all endpoints first.
- Scenario: later bind/connect fails or is cancelled.
- Consequence: earlier transports stranded until loop teardown/GC.
- Sources: failure-paths:row6, local-logic:row13, state-consistency:6, test-soundness:C28, test-soundness:C29
- Cleanup: no

### B-201. Fake upstream `silent` honoured for UDP only
- Location: `T/frontend_helpers.py:204`, `:212`, `:232`
- What is wrong: TCP handler answers unconditionally.
- Scenario: future TCP/DoT timeout test.
- Consequence: gets a normal answer; silence path untested.
- Sources: internal-interactions:B22, local-logic:row14, state-consistency:7
- Cleanup: no

### B-202. Slot-reuse tests leave client writers unclosed
- Location: `T/test_connection_limits.py:263`, `:372`
- What is wrong: anonymous connections passed to `_ask`; list constructions before finally; stop only on success.
- Scenario: failure.
- Consequence: reclamation left to GC.
- Sources: test-soundness:C25
- Cleanup: no

### B-203. Wall-clock 50 ms ceilings in hostile parser/frontend tests
- Location: `T/test_hostile.py:36`, `:89`–`:113`
- What is wrong: elapsed-time assertions (`.agents/policy/testing.md:42`).
- Scenario: 50 ms deschedule.
- Consequence: flaky failure; redundant parse within 50 ms passes.
- Sources: project-rules:11, test-soundness:C16, test-honesty:outside2
- Cleanup: no

### B-204. UDP flood test uses sleeps instead of drain barriers
- Location: `T/test_hostile.py:140`, `:153`–`:168`
- What is wrong: admitted queries may time out mid-burst; 300 ms sleep infers absence.
- Scenario: event-loop stall.
- Consequence: late fifth reply missed, or alarm burned without diagnosis.
- Sources: concurrency:row4, project-rules:12, test-soundness:C17
- Cleanup: no

### B-205. Stale-TCP test sleeps 100 ms to infer upstream EOF
- Location: `T/test_hostile.py:285`–`:292`
- What is wrong: no sync with proxy's EOF receipt.
- Scenario: query two races the close.
- Consequence: intended reuse-after-close path not established.
- Sources: project-rules:14, test-soundness:C18
- Cleanup: no

### B-206. Stalled-drain test uses a sleeping fake drain and a reading peer
- Location: `T/test_hostile.py:209`–`:237`
- What is wrong: small reply already queued; no real outstanding write; real 200 ms deadline governs a one-hour fake sleep. claims-vs-code:B13 also notes the descriptor test patches endpoint creation (`:179`) and the no-module rejected client sends nothing (`T/test_no_module.py:175`).
- Scenario: real non-reading peer.
- Consequence: pending-write close behaviour (slot/descriptor retention) undetected.
- Sources: failure-paths:row5, security:S03, project-rules:13, claims-vs-code:B13
- Cleanup: no

### B-207. No-module overload test uses first warning as completion barrier
- Location: `T/test_no_module.py:200`, `:214`, `:220`
- What is wrong: absence asserted before late replies/forwards could arrive.
- Scenario: regression scheduling a reply for the dropped query.
- Consequence: extra traffic during overload undetected.
- Sources: project-rules:6, test-honesty:B13
- Cleanup: no

### B-208. No-module rejected TCP client sends no bytes
- Location: `T/test_no_module.py:175`
- What is wrong: processing of available bytes before close unobservable.
- Scenario: regression processing data on rejected connection.
- Consequence: property unproven for this mode.
- Sources: test-honesty:B12
- Cleanup: no

### B-209. Empty-datagram fake never actually sends an empty datagram
- Location: `T/test_hostile.py:346`
- What is wrong: Python 3.11 selector DatagramTransport discards empty bytes.
- Scenario: CI minor 3.11.
- Consequence: tests silence instead; mixed case sends one fewer datagram.
- Sources: test-soundness:C15
- Cleanup: no

### B-210. Canary subprocess inherits pytest environment and plugin autoload
- Location: `T/test_hostile.py:243`
- What is wrong: env controls leak; stderr suppressed.
- Scenario: enclosing run with assertion/deselection/plugin settings.
- Consequence: canary collects nothing or fails opaquely.
- Sources: test-soundness:C19
- Cleanup: no

### B-211. Callback spy and `booted` share monkeypatch, restoring stale callbacks
- Location: `T/test_frontend_e2e.py:119`, `:325`
- What is wrong: boot teardown clears callbacks, then monkeypatch restores the unloaded module's bound callback.
- Scenario: later registry assertion on same worker.
- Consequence: order-dependent stale callbacks.
- Sources: test-soundness:C20
- Cleanup: no

### B-212. Plain-TCP limit variants require TLS context/OpenSSL fixture
- Location: `T/test_connection_limits.py:66`
- What is wrong: `Listener.start` never uses it for plain TCP.
- Scenario: TLS tooling failure.
- Consequence: plain TCP verdict suppressed.
- Sources: test-soundness:C26
- Cleanup: no

### B-213. `running_proxy` startup watchdog stays armed; readiness precedes signal handlers
- Location: `T/frontend_helpers.py:331`
- What is wrong: timer covers scenario and shutdown; post-start stderr unread.
- Scenario: slow ready process; immediate exit after readiness.
- Consequence: killed by expired startup timer; SIGTERM races handler install; failures lose explanation.
- Sources: test-soundness:C30
- Cleanup: no

### B-214. DoT test certificates depend on host OpenSSL, config and clock
- Location: `T/dot_helpers.py:38`
- What is wrong: real dates; TLS 1.3 expected by default negotiation; openssl stderr not surfaced.
- Scenario: OpenSSL policy/version change or clock adjustment.
- Consequence: unrelated TLS failures.
- Sources: test-soundness:C33
- Cleanup: no

### B-215. Real module init touches `/var/log/pfblockerng` before `pfb_log` is patched
- Location: `T/conftest.py:44`
- What is wrong: patch after init; subprocess tests never patch.
- Scenario: host with writable/unwritable log dir.
- Consequence: files opened/removed/renamed on the test host.
- Sources: test-soundness:C34
- Cleanup: no

### B-216. Privilege-drop fixture directory and child leak on setup failure
- Location: `T/test_privilege_drop.py:180`–`:216`
- What is wrong: world-writable dir outside pytest tmp root and watchdog created before cleanup scope; teardown suppresses delete errors.
- Scenario: copy/write/Popen/watchdog failure.
- Consequence: directory (with module copy and feed) and process left behind.
- Sources: failure-paths:row3, resources:3, test-soundness:C07
- Cleanup: no

### B-217. Root privilege test imports code from a world-writable directory
- Location: `T/test_privilege_drop.py:180`, `:208`
- What is wrong: root case launched with module in host-local world-writable dir.
- Scenario: other local account on the runner.
- Consequence: can change code the root test imports.
- Sources: security:S01
- Cleanup: no

### B-218. Nobody fixture leaves feed subdirectory unreadable under umask 077
- Location: `T/test_privilege_drop.py:182`
- What is wrong: modes fixed on top dir and modules only.
- Scenario: runner umask 077.
- Consequence: real process can't load block data; test fails for fixture reasons.
- Sources: test-soundness:C06
- Cleanup: no

### B-219. Privilege test doesn't stage the proxy tree for lazy imports after drop
- Location: `T/test_privilege_drop.py:214`
- What is wrong: script launched from checkout.
- Scenario: checkout under root-only directory.
- Consequence: deferred imports fail after drop.
- Sources: local-logic:row5
- Cleanup: no

### B-220. Interpreter probe can select a different Python as the target UID
- Location: `T/test_privilege_drop.py:161`
- What is wrong: falls back to PATH/system Python; stderr discarded; no group override.
- Scenario: root-only checkout.
- Consequence: feature tested on another Python minor, unreported.
- Sources: test-soundness:C08
- Cleanup: no

### B-221. Non-root no-module privilege skips missing from skip-allowlist
- Location: `T/test_privilege_drop.py:254`, `tests/skip-allowlist.txt:80`–`:81`
- What is wrong: both parameters skip; allowlist covers module-mode IDs only.
- Scenario: non-root blocking run.
- Consequence: JUnit skip gate fails though all executed cases pass.
- Sources: project-rules:4, test-soundness:C05
- Cleanup: no

### B-222. Privilege test watchdog can't distinguish hang from early exit
- Location: `T/test_privilege_drop.py:215`, `:226`
- What is wrong: same assertion for both (`.agents/policy/testing.md:42`).
- Scenario: stuck vs crashed child.
- Consequence: diagnosis lost.
- Sources: project-rules:5
- Cleanup: no

### B-223. Helper and DoT subprocess watchdogs only kill; STUCK not reported
- Location: `T/frontend_helpers.py:331`, `T/test_dot.py:318`
- What is wrong: no record that watchdog fired.
- Scenario: startup failure.
- Consequence: reported as missing readiness/failed answer.
- Sources: project-rules:17
- Cleanup: no

### B-224. Empty passphrase silently selects plaintext key fixture
- Location: `T/dot_helpers.py:37`
- What is wrong: truthiness check.
- Scenario: caller passes `""` expecting encrypted.
- Consequence: different key kind.
- Sources: local-logic:row15
- Cleanup: no

### B-225. Fake lowercases the question twice
- Location: `T/frontend_helpers.py:116`
- What is wrong: normalize-once rule.
- Scenario: no verdict override.
- Consequence: rule violation.
- Sources: project-rules:19
- Cleanup: yes

### B-226. `test_dot.py` mutates parameter dicts with `setdefault`
- Location: `T/test_dot.py:119`
- What is wrong: shared-mutation pattern (currently one owner per dict, idempotent).
- Scenario: dict reused across cases.
- Consequence: none demonstrated.
- Sources: test-soundness:closing1
- Cleanup: no

### B-227. RRSIG test bytes are not an authentic signature
- Location: `T/test_unbound_shim.py:294`
- What is wrong: only covered-type bytes meaningful.
- Scenario: consumer starts reading more fields.
- Consequence: none demonstrated.
- Sources: test-soundness:closing2
- Cleanup: no

### B-228. Clause-shape test regex-extracts PHP literals
- Location: `T/test_unbound_clause_shape.py:51`
- What is wrong: couples Python to PHP literal formatting; separate parser and test; Python/PHP escape semantics may diverge. Shared plain-text fixture would remove ~10 lines.
- Scenario: PHP fixture evolves.
- Consequence: wrong extraction.
- Sources: cleanup:C5, test-soundness:closing3
- Cleanup: no

### B-229. Fake authority models misses as NXDOMAIN by (name,type)
- Location: `T/frontend_helpers.py:112`
- What is wrong: no NXDOMAIN/NODATA distinction; no upstream OPT/cache.
- Scenario: caller omits an empty list.
- Consequence: none demonstrated (rows supply entries).
- Sources: test-soundness:closing5
- Cleanup: no

## L. Appliance integration, claims and scope (PHP-side counterparts)

### B-230. Independent pfB-DNS mode (DNSBL off) not reachable; `--no-module` never passed
- Location: `P/pfb_dns_proxy.py:18`, `:687`; `inc:4061`, `:12532`; `pfblockerng_dnsbl.php:2873`; `T/test_no_module.py:1`
- What is wrong: amended issue #3515 requires pfB-DNS with DNSBL off and a top-level tab; UI stores a DNSBL checkbox, move requires `$mode == 'enabled'`, rc never supplies `--no-module`. CLI doc and tests describe the mode; PR body/UI/smoke describe the older toggle.
- Scenario: disable DNSBL with DNS Proxy checked.
- Consequence: apply requests restore; relay-only mode unavailable through appliance; several hundred lines of mode-specific code/tests disconnected (wire it or defer it).
- Sources: claims-vs-code:B01, cleanup:D1, cleanup:C25, cleanup:C37, test-honesty:outside1
- Cleanup: no

### B-231. Wiring predicate would report DNSBL wired if launcher ever passes `--no-module`
- Location: `P/pfb_dns_proxy.py:687`
- What is wrong: liveness predicate assumes module loaded.
- Scenario: future managed launch with `--no-module`.
- Consequence: false "wired" status.
- Sources: sibling-parity:19
- Cleanup: no

### B-232. Aborted disable restore relaunches proxy with module, not relay-only
- Location: `P/pfb_dns_proxy.py:687`, `inc:4061`
- What is wrong: rc never uses `--no-module`.
- Scenario: moved Resolver left after aborted restore; staged Python absent or stale.
- Consequence: child exits and supervisor loops (or boots stale inputs) though relay-only could serve DNS.
- Sources: internal-interactions:B14
- Cleanup: no

### B-233. Reserved Resolver port with no snapshot leaves DNS unfiltered
- Location: `inc:12438`, `:12534`, `:9873`
- What is wrong: move refuses, both gating paths suppress `pfb_unbound.py`, no snapshot to start against.
- Scenario: request proxy with reserved port.
- Consequence: lookups without DNSBL; PR body lists only the notice.
- Sources: claims-vs-code:B02
- Cleanup: no

### B-234. DNS Redirect targets port 53 when Resolver uses a custom port
- Location: `inc:889`, `:906`, `:4042`
- What is wrong: both redirect families hard-code 53 while proxy binds configured port.
- Scenario: custom listen port + DNS Redirect.
- Consequence: redirected requests miss the proxy.
- Sources: claims-vs-code:B03
- Cleanup: no

### B-235. Custom options can keep Unbound listening beyond loopback / on proxy ports
- Location: `inc:12443`, `:12488`, `:12489`, `:12504`
- What is wrong: conflict checks cover two literal loopback forms and leading `port:`; other interface directives/includes kept; directives without port inherit 5354; non-loopback 5353 intersects global PROXYv2 setting.
- Scenario: existing custom interface directives.
- Consequence: direct Resolver access from the network, bypassing the proxy; clause-shape test omits admin options.
- Sources: claims-vs-code:B04, security:S33
- Cleanup: no

### B-236. Uninstall proceeds after restore preserved a moved Resolver
- Location: `inc:4151`, `:21879`; `pfblockerng_wizard.inc:181`
- What is wrong: restore-lock held or proxy surviving stop → snapshot kept; uninstall removes rc script anyway.
- Scenario: uninstall in that state.
- Consequence: moved Resolver and snapshot with no service to recover them.
- Sources: claims-vs-code:B05
- Cleanup: no

### B-237. Python-key config write after lock release can lose a concurrent save
- Location: `inc:12355`, `:12533`, `:12562`
- What is wrong: restore may return on pre-lock read; key write after release.
- Scenario: concurrent whole-config save between writes.
- Consequence: lost config change.
- Sources: claims-vs-code:B08
- Cleanup: no

### B-238. Legacy custom-option cleanup alters restored snapshot value
- Location: `inc:12418`, `:9890`, `:9904`
- What is wrong: strips include substrings from restored value on a later DNSBL apply.
- Scenario: prior config containing either include line.
- Consequence: toggle-off ends different from snapshot.
- Sources: claims-vs-code:B09
- Cleanup: no

### B-239. "Standard library only" claim vs MaxMind optional path
- Location: `P/pfb_dns_proxy.py:52`, `pfb_unbound.py:474`, `:2164`
- What is wrong: hosted module uses MaxMind when reply GeoIP enabled.
- Scenario: GeoIP enabled.
- Consequence: claim accurate only for front end's own deps.
- Sources: claims-vs-code:B28
- Cleanup: no

### B-240. Smoke evidence not established at the review head
- Location: `tests/smoke/test_smoke_dns_proxy.py:583`, `:996`; `pfb-body.md:38`
- What is wrong: 16 smoke functions target older UI; reported gate SHA differs; no artifacts.
- Scenario: n/a.
- Consequence: no pass/red→green at this head or for amended mode.
- Sources: claims-vs-code:B31
- Cleanup: no

### B-241. Loopback plain and PROXYv2 Resolver ports trust local processes
- Location: `P/pfb_dns_proxy.py:170`, `inc:12489`
- What is wrong: loopback-only isolation; PROXYv2 port trusts asserted identity; plain port bypasses filtering.
- Scenario: untrusted local process.
- Consequence: resolution/attribution outside policy (suspicion).
- Sources: security:S32
- Cleanup: no

## M. Cleanup (no wrong behaviour claimed)

### B-242. Repeated boot-muting/CWD/stderr restoration setup across six test files
- Location: `T/test_upstream_observer.py:377` (also `T/test_listen_errors.py:51`, `T/test_no_module.py:232`, `T/test_privilege_drop.py:74`, `T/test_frontend_e2e.py:479`, `T/test_dot.py:230`)
- What is wrong: duplicated fixture logic.
- Scenario: n/a.
- Consequence: ~35–55 removable lines via one fixture.
- Sources: cleanup:C1
- Cleanup: yes

### B-243. Repeated async start/ready/stop scaffolding
- Location: `T/test_upstream_observer.py:391` (also `T/test_listen_errors.py:65`, `T/test_no_module.py:249`, `T/test_frontend_e2e.py:490`, `T/test_dot.py:237`)
- What is wrong: duplicated scaffolding.
- Scenario: n/a.
- Consequence: ~30–50 lines via a shared async context manager.
- Sources: cleanup:C2
- Cleanup: yes

### B-244. Near-duplicate OPT conversion case
- Location: `T/test_unbound_shim.py:288`
- What is wrong: preceding case already observes OPT removal.
- Scenario: n/a.
- Consequence: ~5 lines.
- Sources: cleanup:C3
- Cleanup: yes

### B-245. Duplicate Docker daemon probe / image preparation
- Location: `T/test_unbound_clause_shape.py:81`, `T/test_integration_unbound.py:173`
- What is wrong: same image inspect/build twice.
- Scenario: n/a.
- Consequence: ~7 lines.
- Sources: cleanup:C4
- Cleanup: yes

### B-246. Redundant no-EDNS SafeSearch case
- Location: `T/test_safesearch.py:157`
- What is wrong: covered by no-OPT row at `:170`.
- Scenario: n/a.
- Consequence: ~6 lines.
- Sources: cleanup:C6
- Cleanup: yes

### B-247. Unused client override in SafeSearch helper
- Location: `T/test_safesearch.py:100`
- What is wrong: every caller uses default CLIENT.
- Scenario: n/a.
- Consequence: dead parameter.
- Sources: cleanup:C7
- Cleanup: yes

### B-248. Unused `nx.example.` AAAA zone row
- Location: `T/test_safesearch.py:50`
- What is wrong: never queried.
- Scenario: n/a.
- Consequence: dead fixture row.
- Sources: cleanup:C8
- Cleanup: yes

### B-249. PROXYv2 length-test loop checks only literal vectors
- Location: `T/test_proxyv2.py:17`, `:37`
- What is wrong: golden full-wire vectors already pin signature/lengths.
- Scenario: n/a.
- Consequence: ~8 removable lines.
- Sources: cleanup:C9, test-honesty:B52
- Cleanup: yes

### B-250. Privilege test duplicates `running_proxy`
- Location: `T/test_privilege_drop.py:213`, `T/frontend_helpers.py:321`
- What is wrong: real-process startup/watchdog/reap duplicated.
- Scenario: n/a.
- Consequence: ~20 lines.
- Sources: cleanup:C10
- Cleanup: yes

### B-251. Duplicate TCP framing / datagram collector helpers
- Location: `T/test_no_module.py:58`, `:62` (dups `T/test_connection_limits.py:83`, `T/test_hostile.py:138`)
- What is wrong: duplicated helpers.
- Scenario: n/a.
- Consequence: ~5–10 lines.
- Sources: cleanup:C11
- Cleanup: yes

### B-252. Dedicated no-module cap tests duplicate cap infrastructure
- Location: `T/test_no_module.py:175`
- What is wrong: caps run before either resolution path.
- Scenario: n/a.
- Consequence: ~40 lines via a mode parameter.
- Sources: cleanup:C12
- Cleanup: yes

### B-253. Duplicate loopback port picker
- Location: `T/test_integration_unbound.py:149`, `T/dot_helpers.py:23`
- What is wrong: identical helper.
- Scenario: n/a.
- Consequence: 4 lines.
- Sources: cleanup:C13
- Cleanup: yes

### B-254. Redundant artificial-restart SERVFAIL test
- Location: `T/test_frontend_e2e.py:274`, `T/test_safesearch.py:249`
- What is wrong: stricter parameterized test covers it.
- Scenario: n/a.
- Consequence: ~11 lines.
- Sources: cleanup:C14
- Cleanup: yes

### B-255. Traceback matcher with its own tests outweighs one call site
- Location: `T/test_connection_limits.py:415`
- What is wrong: over-built helper.
- Scenario: n/a.
- Consequence: ~20–35 lines.
- Sources: cleanup:C15
- Cleanup: yes

### B-256. `dot_helpers` unused basename/source-IP parameters; exchange duplicates opener
- Location: `T/dot_helpers.py:29`, `:99`–`:104`, `:115`
- What is wrong: defaults always used.
- Scenario: n/a.
- Consequence: ~5 lines.
- Sources: cleanup:C16
- Cleanup: yes

### B-257. Unread `DNSMessage.default_ttl`/`question`, write-only `query_flags`
- Location: `P/unbound_shim.py:261`
- What is wrong: never read by the real module.
- Scenario: n/a.
- Consequence: ~8–12 lines.
- Sources: cleanup:C17
- Cleanup: yes

### B-258. Test-only shim fields/properties (`rrsig_count`, `authoritative`, `ns_numrrsets`, `ar_numrrsets`, `rrset_count`, `qname`, `qclass_str`, `rr_ttl`)
- Location: `P/unbound_shim.py:126`
- What is wrong: read only by tests or not at all.
- Scenario: n/a.
- Consequence: ~20–30 lines.
- Sources: cleanup:C18
- Cleanup: yes

### B-259. Client-port plumbing and `module_env.cfg`/`worker` unused
- Location: `P/unbound_shim.py:292`
- What is wrong: front end passes port 0/default; no readers.
- Scenario: n/a.
- Consequence: ~6 production lines.
- Sources: cleanup:C19
- Cleanup: yes

### B-260. Stored cache/local callables never fired
- Location: `P/unbound_shim.py:103`
- What is wrong: proxy never fires those kinds.
- Scenario: n/a.
- Consequence: two dead registry entries.
- Sources: cleanup:C20
- Cleanup: yes

### B-261. Unused flag mappings and exported symbols in shim
- Location: `P/unbound_shim.py:42`
- What is wrong: `MODULE_WAIT_SUBQUERY`, `sec_status_indeterminate` etc. only type-checking imports.
- Scenario: n/a.
- Consequence: ~10–20 lines.
- Sources: cleanup:C21
- Cleanup: yes

### B-262. Over-built `ext_state` wrapper/reserve count
- Location: `P/unbound_shim.py:308`
- What is wrong: only slot 0 used.
- Scenario: n/a.
- Consequence: ~10–12 lines.
- Sources: cleanup:C22
- Cleanup: yes

### B-263. Test-only `Frontend` cap/timeout constructor parameters
- Location: `P/pfb_dns_proxy.py:302`
- What is wrong: production uses defaults/CLI value.
- Scenario: n/a.
- Consequence: ~5–10 lines.
- Sources: cleanup:C23
- Cleanup: yes

### B-264. Test-only `on_ready`/`stop` hooks and `main` argv override
- Location: `P/pfb_dns_proxy.py:707`
- What is wrong: public hooks for tests only.
- Scenario: n/a.
- Consequence: ~6–10 lines.
- Sources: cleanup:C24
- Cleanup: yes

### B-265. Upstream HOST:PORT validated by argparse then re-parsed in `serve`
- Location: `P/pfb_dns_proxy.py:670`, `:741`
- What is wrong: parsed value discarded.
- Scenario: n/a.
- Consequence: ~3–4 lines.
- Sources: cleanup:C26
- Cleanup: yes

### B-266. Upstream port converted twice in endpoint helper
- Location: `P/pfb_dns_proxy.py:181`
- What is wrong: normalize-once rule.
- Scenario: n/a.
- Consequence: rule violation.
- Sources: project-rules:23
- Cleanup: yes

### B-267. Redundant missing-message condition
- Location: `P/pfb_dns_proxy.py:416`
- What is wrong: `:409` already set SERVFAIL.
- Scenario: n/a.
- Consequence: dead condition.
- Sources: cleanup:C27
- Cleanup: yes

### B-268. Unreachable terminal return in TCP exchange
- Location: `P/pfb_dns_proxy.py:659`
- What is wrong: all paths return earlier.
- Scenario: n/a.
- Consequence: dead code.
- Sources: cleanup:C28
- Cleanup: yes

### B-269. CLI flexibility beyond what rc uses; duplicate `--pfsense-config`
- Location: `P/pfb_dns_proxy.py:670`
- What is wrong: rc always supplies fixed values incl. default config path.
- Scenario: n/a.
- Consequence: compatibility surface.
- Sources: cleanup:C29
- Cleanup: yes

### B-270. `Message.opcode` read only by a unit test
- Location: `P/dnswire.py:118`
- What is wrong: ingress extracts opcode directly.
- Scenario: n/a.
- Consequence: 4 lines.
- Sources: cleanup:C30
- Cleanup: yes

### B-271. `TYPE_SRV` constant used only by a test
- Location: `P/dnswire.py:31`
- What is wrong: unused export.
- Scenario: n/a.
- Consequence: dead constant.
- Sources: cleanup:C31
- Cleanup: yes

### B-272. Duplicated label serialization / header unpack
- Location: `P/dnswire.py:189`, `:253`
- What is wrong: two copies.
- Scenario: n/a.
- Consequence: small shared helper.
- Sources: cleanup:C32
- Cleanup: yes

### B-273. Observer duplicates client-IP/EDNS extraction from `pfb_unbound.py`
- Location: `P/pfb_upstream_observer.py:83`, `pfb_unbound.py:3891`–`:3915`
- What is wrong: near-identical reads; reuse constrained by interpreter boundary.
- Scenario: n/a.
- Consequence: duplication (keep unless a shared boundary fits).
- Sources: cleanup:C33
- Cleanup: yes

### B-274. Explicit TLS 1.2 minimum may duplicate CPython default
- Location: `P/pfsense_dot.py:100`
- What is wrong: possibly redundant assignment.
- Scenario: n/a.
- Consequence: one line (verify pfSense build first).
- Sources: cleanup:C35
- Cleanup: yes

### B-275. Duplicate upstream-timeout diagnostic in both branches
- Location: `P/pfb_dns_proxy.py:346`
- What is wrong: formatted twice.
- Scenario: n/a.
- Consequence: ~2 lines.
- Sources: cleanup:C36
- Cleanup: yes

### B-276. Redundant repeat assertion after `LogTail.wait_for`
- Location: `T/test_integration_unbound.py:288`, `:408`
- What is wrong: wait_for already proves the string.
- Scenario: n/a.
- Consequence: minor.
- Sources: cleanup:C38
- Cleanup: yes

### B-277. Subprocess all-bind-failure test duplicates mocked case
- Location: `T/test_listen_errors.py:201`
- What is wrong: same setup and contract.
- Scenario: n/a.
- Consequence: ~10–15 lines.
- Sources: cleanup:C39
- Cleanup: yes

## Counts

Raw candidates read per lens (table rows, plus concrete "Outside my lens" bullets without ids and test-soundness closing observations; outside-lens bullets that only point back at a row already in the table, or are scope notes, are not counted):

| Lens | Raw candidates |
|---|---|
| claims-vs-code | 31 |
| cleanup | 41 (C1–C39, D1, D2) |
| concurrency | 21 |
| external-contracts | 41 (38 rows + 3 outside) |
| failure-paths | 30 |
| internal-interactions | 25 |
| local-logic | 54 |
| project-rules | 25 |
| resources | 18 |
| security | 41 |
| sibling-parity | 25 |
| state-consistency | 40 |
| test-honesty | 65 (63 rows + 2 outside) |
| test-soundness | 41 (35 rows C01–C36 without C23, C37 outside, 5 closing) |
| **Total** | **498** |

Distinct entries: **277** (B-1 … B-277), of which 40 are marked `Cleanup: yes`.

Verification: every one of the 498 raw candidate ids appears in exactly one entry's `Sources` line (scripted check: 498 expected, 498 found, 0 duplicates, 0 missing, 0 unknown).
