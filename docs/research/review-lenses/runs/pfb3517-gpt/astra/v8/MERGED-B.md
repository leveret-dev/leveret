# Merged findings, run B (pfBlockerNG/pfBlockerNG#3517, head 8ce115ea)

Merge of fourteen lens reports. Nothing judged, nothing dropped. Paths are relative to `src/usr/local/pkg/pfblockerng/dns_proxy/` or `tests/dns_proxy/` unless qualified. Source ids: reports with their own candidate ids (concurrency, internal-interactions, local-logic) use those; the others use `row<N>` = position in the candidate table. `test-honesty:outside<N>` = the N-th bullet of that report's "Outside my lens" notes. An "Also touched by" line is a cross-reference only; each raw candidate is listed in exactly one `Sources:` line.

## B-1: Proxy-only (DNSBL-off) mode is unreachable from the shipped service

- Location: `pfb_dns_proxy.py:686 (also pfblockerng.inc:4061,12532; test_no_module.py:1)`
- What is wrong: The amended pfBlockerNG/pfBlockerNG#3515 requires proxy-on/DNSBL-off operation. The CLI implements `--no-module`, but the apply predicate requires DNSBL enabled, the generated service never passes `--no-module`, and the CLI defaults to loading the module.
- Scenario: Operator disables DNSBL while the proxy is on. The Resolver is restored; or, if a disable leaves the Resolver moved, the saved-marker start still requires the module: boot fails when its files were torn down (no listener serves DNS), or the disabled filter keeps answering when old files remain.
- Consequence: The mode proven by CLI and Docker tests cannot be selected by an operator; the PR body still describes the older DNSBL-coupled switch. One reporter asks to confirm whether package integration was intended for this PR.

Sources: claims-vs-code:row1, cleanup:row30, internal-interactions:20, sibling-parity:row25
Cleanup: no

## B-2: pfB-DNS tab not built; DNSBL-page checkbox still shipped and asserted

- Location: `pfblockerng_dnsbl.php:2873 (tests/smoke/ui/test_render_smoke.py:1994)`
- What is wrong: The amended issue requires a pfB-DNS tab and removal of the DNSBL-page checkbox. The shipped page and its render assertion both require the old placement.
- Scenario: Render smoke test passes on the superseded UI.
- Consequence: A passing test certifies a UI the spec replaced.

Sources: claims-vs-code:row2
Cleanup: no

## B-3: Resolver port handling differs from the issue's acceptance criterion

- Location: `pfblockerng.inc:12479-12490`
- What is wrong: The issue specifies writing Resolver port 5353. The implementation keeps the configured Listen Port, overrides the effective default to 5354 and adds PROXYv2 listeners at 5353.
- Scenario: Compare issue text with generated config; the PR discloses the firewall-local reason and smoke tests assert this design.
- Consequence: The issue's configuration acceptance criterion still disagrees with the code.

Sources: claims-vs-code:row3
Cleanup: no

## B-4: Shim install: chdir runs after global mutation and outside the rollback block

- Location: `unbound_shim.py:449 (test_unbound_shim.py:346)`
- What is wrong: `install()` mutates builtins, sys.path and `_saved` before `os.chdir`, which is outside the cleanup try. A missing or inaccessible module directory (or one that vanishes between preparation and chdir) raises with the interpreter left partially installed.
- Scenario: Caller fixes the directory and retries boot in the same interpreter: "shim already installed". The existing install-failure test uses an existing directory and raises later, during import, so it never reaches this path.
- Consequence: Process is poisoned for any later install; injected builtins and sys.path entry remain. A fresh daemon process clears the residue (the supervised CLI normally exits).
- Also touched by: claims-vs-code:row4 also notes the CWD left changed on the covered import failure (see the CWD entry); concurrency:18 also notes the overlapping-boot stderr overwrite (see that entry).

Sources: claims-vs-code:row4, cleanup:row34, concurrency:18, external-contracts:row15, failure-paths:row19, internal-interactions:21, local-logic:21, resources:row6, state-consistency:row7, sibling-parity:row22, test-honesty:row7, test-soundness:row27, test-honesty:outside3
Cleanup: no

## B-5: Shim install/uninstall leaves the process CWD changed and clears all callback registrations

- Location: `unbound_shim.py:457 (also :464, :481)`
- What is wrong: A successful install, or an import failure after a successful chdir, leaves the process in the module directory; rollback restores the injection only. Uninstall also clears every callback registration, including any predating installation.
- Scenario: An in-process caller recovers from a failed import; its relative paths now resolve in the failed module directory. Tests hide this: monkeypatch restores the CWD, or tests chdir to the destination first.
- Consequence: Relative paths and callback dispatch after teardown depend on whether installation ran.

Sources: failure-paths:row20, state-consistency:row9
Cleanup: no

## B-6: RRSIG that precedes its covered RRset becomes a standalone RRset

- Location: `unbound_shim.py:211 (test_unbound_shim.py:294)`
- What is wrong: `_build_rrsets` attaches a signature only to a previously seen set. Unbound's parser (`find_rrset`, msgparse.c) also looks back when the covered data arrives later.
- Scenario: Upstream sends RRSIG then A in a section. The shim builds a separate RRSIG set that is never merged; "A then RRSIG" gives one covered set.
- Consequence: MODDONE and reply logging see different counts/order/indexes; `get_o_type` reads the first set, so an address reply can be logged as RRSIG; `an_numrrsets` used by filtering is inflated. The test only sends the covered RR first. Reach depends on upstream record order.

Sources: claims-vs-code:row5, external-contracts:row12, internal-interactions:15, local-logic:16, sibling-parity:row19, state-consistency:row5
Cleanup: no

## B-7: Privilege drop clears supplementary groups although the CLI says it installs them

- Location: `pfb_dns_proxy.py:153 (test_privilege_drop.py:48)`
- What is wrong: The drop clears the group list and sets primary GID/UID; the CLI text says it installs the account's supplementary groups.
- Scenario: A file reachable only through a supplementary group becomes inaccessible after the drop. Root-to-root also loses supplementary groups despite the "changes nothing" comment.
- Consequence: Documented behaviour and actual credentials differ; possible access loss.

Sources: claims-vs-code:row7
Cleanup: no

## B-8: Non-QUERY opcode: upstream silence gives the client no reply and no warning

- Location: `pfb_dns_proxy.py:338`
- What is wrong: The non-QUERY branch returns the forwarding result directly, before either mode's SERVFAIL handling and warning.
- Scenario: A client sends e.g. NOTIFY/UPDATE; Unbound times out; `forward` returns None.
- Consequence: Client times out instead of getting SERVFAIL, contrary to the documented silence-to-SERVFAIL contract; operator gets no per-query warning. The test passes a canned successful reply.

Sources: claims-vs-code:row8, concurrency:31, failure-paths:row5, internal-interactions:29, local-logic:34, sibling-parity:row10
Cleanup: no

## B-9: Queries with more than eight non-question records get local FORMERR without forwarding

- Location: `pfb_dns_proxy.py:339`
- What is wrong: The advertised "every query" forwarding has a record-count exception in both modes that the operator-facing description omits.
- Scenario: A standard query carrying more than eight records outside the question section receives FORMERR without the Resolver being consulted. Hostile-input tests explicitly pin this policy.
- Consequence: Documentation and behaviour disagree; such queries are never forwarded.

Sources: claims-vs-code:row9
Cleanup: no

## B-10: Zero-question QUERY with COOKIE OPT is rejected with FORMERR before reaching Unbound

- Location: `pfb_dns_proxy.py:339`
- What is wrong: RFC 7873 §5.4 defines a zero-question QUERY carrying a COOKIE option. The count check returns FORMERR even in forward-only mode.
- Scenario: A cookie-enabled client sends the defined cookie-only exchange.
- Consequence: A cookie-enabled Unbound never gets to answer; cookie negotiation breaks through the proxy.

Sources: external-contracts:row23
Cleanup: no

## B-11: Upstream TCP exchange has no overall deadline; write drain is unbounded

- Location: `pfb_dns_proxy.py:652`
- What is wrong: `drain()` on the upstream writer has no timeout, while connect, length read and payload read each get a fresh full `--timeout`; a reused connection may add another attempt. The timeout advertised as "wait for Unbound" is not an end-to-end ceiling. The comment at 657 describes only an idle close. The client-facing drain (line 546) does have a deadline.
- Scenario: Unbound keeps its socket open but stops reading; the write crosses the transport high-water mark and `drain()` blocks.
- Consequence: The handler, its client slot and both connections are held past the configured timeout, possibly indefinitely. Reach depends on kernel/transport buffering and request size.

Sources: claims-vs-code:row10, cleanup:row37, concurrency:9, external-contracts:row32, failure-paths:row7, internal-interactions:24, local-logic:49, project-rules:row13, resources:row19, security:row14, sibling-parity:row8, test-honesty:outside2
Cleanup: no

## B-12: Reused upstream TCP connection retries after a response timeout, duplicating the request

- Location: `pfb_dns_proxy.py:655 (also :643)`
- What is wrong: On a reused connection a response timeout or partial response triggers a full retransmission on a new connection, even when the request was already written and processed. A fresh connection gets no retry for the identical failure.
- Scenario: Slow Unbound: the first copy was received; the proxy resends. Non-QUERY opcodes are forwarded on this path too (line 337/338).
- Consequence: Unbound sees and logs the query twice; the client waits a second timeout window; a non-idempotent operation (e.g. DNS UPDATE on a compatible backend) can execute twice. The idle-close test covers only an ordinary lookup recovering before the reply. Availability of such a backend on the appliance is unverified.

Sources: concurrency:10, external-contracts:row31, failure-paths:row6, internal-interactions:25, local-logic:51, sibling-parity:row9, state-consistency:row26
Cleanup: no

## B-13: SafeSearch chase: truncated UDP target reply loses TC (and authority/status)

- Location: `pfb_dns_proxy.py:399-403`
- What is wrong: The chase reduces the target response to its answer list and builds a new message with the planted flags. TC, authority, additional records and response status are dropped.
- Scenario: The target needs TCP; its UDP reply is truncated with no or partial address data.
- Consequence: The module uses the baked fallback address or returns a partial CNAME answer as complete, with TC clear, so the client never retries over TCP. An ordinary forwarded TC reply reaches the client unchanged. Negative target replies also lose the SOA when no baked answer exists.
- Also touched by: external-contracts:row27 also reports the RD/CD change (see the chase-flags entry); state-consistency:row19 also reports the missing UDP size check (see the UDP budget entry).

Sources: claims-vs-code:row11, external-contracts:row27, failure-paths:row10, internal-interactions:8, local-logic:40, sibling-parity:row3, state-consistency:row19
Cleanup: no

## B-14: SafeSearch chase forces RD, drops CD, EDNS options and the client's UDP size

- Location: `pfb_dns_proxy.py:398-399`
- What is wrong: The chase query sets RD unconditionally, drops the client's CD bit and all EDNS options except DO, and advertises 1232 regardless of the client's size. The ordinary forward path preserves the client's bytes.
- Scenario: A non-recursive client triggers recursion; a CD query has its target resolved with validation enabled; a client that advertised 512 gets an answer built from records fetched on a 1232 budget.
- Consequence: A target rejected by validation can yield the fallback instead of its address; resolution semantics differ between the original request and the chase. The DO-bit test checks only OPT presence and DO.

Sources: internal-interactions:9, local-logic:39, sibling-parity:row4, sibling-parity:row29, state-consistency:row18
Cleanup: no

## B-15: SafeSearch chase failure, refusal and empty answer are indistinguishable; baked fallback returns success

- Location: `pfb_dns_proxy.py:401`
- What is wrong: A timed-out chase, a refused chase and an authoritative empty answer all become an empty answer list; the chase response code is discarded before MODDONE.
- Scenario: Target resolution persistently fails or Unbound refuses the chase.
- Consequence: The baked-address fallback returns NOERROR success without reporting the transport failure, concealing a persistent failure, or answers after Unbound refused the client.

Sources: failure-paths:row11, security:row13
Cleanup: no

## B-16: SafeSearch redirect replaces an original Resolver REFUSED

- Location: `pfb_dns_proxy.py:375 (also :399; pfb_unbound.py:7305)`
- What is wrong: The original access-control REFUSED is passed into SafeSearch MODDONE, which enters the redirect before handling the refusal. The chase keeps only answers and the baked fallback resets `return_rcode` to NOERROR.
- Scenario: A refused client asks for a SafeSearch name with a configured fallback.
- Consequence: The client receives the baked address instead of REFUSED, even on the path that did consult Unbound.

Sources: internal-interactions:34, sibling-parity:row2
Cleanup: no

## B-17: Locally built UDP replies have no payload-size budget and never set TC

- Location: `pfb_dns_proxy.py:260 (send at :584)`
- What is wrong: Local and chased replies are encoded without applying the client's EDNS UDP size (or 512 without OPT) and without truncation; the chase can also advertise 1232 when the client advertised 512.
- Scenario: A SafeSearch CNAME is added to a target answer already near the limit.
- Consequence: The client receives an oversized datagram or loses it, with no TC to prompt a TCP retry; the callback has already recorded a reply.
- Also touched by: Several of these candidates also name the TCP 65535 framing limit (see next entry).

Sources: external-contracts:row28, failure-paths:row12, internal-interactions:10, local-logic:31, sibling-parity:row5, resources:row22
Cleanup: no

## B-18: Rebuilt TCP reply over 65535 bytes raises struct.error at framing

- Location: `pfb_dns_proxy.py:545`
- What is wrong: No final check against the two-byte length field. Re-encoding a near-maximum target response with expanded (uncompressed) RDATA plus the SafeSearch CNAME can exceed 65535.
- Scenario: Target response fits TCP alone; combined reply does not.
- Consequence: Packing the length raises `struct.error`; the connection closes without a DNS reply. Byte-for-byte relay preserves the incoming frame length.

Sources: local-logic:45, sibling-parity:row6
Cleanup: no

## B-19: Observer report: receiver rejects the whole report over its option limits while the sender sends every option

- Location: `pfb_dns_proxy.py:277 (sender pfb_upstream_observer.py:84-94)`
- What is wrong: The observer serializes every upstream EDNS option; the receiver rejects the entire report when there are more than eight options or any option exceeds 4096 bytes (8192 hex digits). EDNS has no eight-option limit (RFC 6891 §6.1.2). Native `inplace_cb_query_response` reads the EDE directly without caps.
- Scenario: A legitimately blocked upstream response carries EDE plus unrelated options or padding.
- Consequence: No block log row and no Upstream counter although DNS resolves. Valid larger responses also cost Unbound the full conversion (eight maximum options need 65,536 text bytes before JSON). Boundary tests call the receiver directly. Qualifies the "each raw upstream response" and logging guarantees.
- Also touched by: Several candidates also mention swallowed send errors, queue saturation, the platform datagram ceiling and the startup interval (see those entries). cleanup:row25 proposes sending only EDE options (separate cleanup entry).

Sources: claims-vs-code:row14, cleanup:row33, external-contracts:row20, internal-interactions:16, local-logic:32, resources:row11, security:row11, sibling-parity:row17, state-consistency:row13
Cleanup: no

## B-20: Observer report can exceed the Unix datagram limit; EMSGSIZE is swallowed

- Location: `pfb_upstream_observer.py:92`
- What is wrong: Hex expansion plus JSON framing can exceed the per-datagram limit (FreeBSD default 8192 bytes, `net.local.dgram.maxdgram`) even for a report the receiver would accept: a 4096-byte option is 8192 hex characters before JSON overhead.
- Scenario: Upstream response with one large option; `send` returns EMSGSIZE, which line 93 suppresses.
- Consequence: Block log and counter miss the event. The receiver boundary test (test_upstream_observer.py:287) calls the decoder directly and skips the transport. Verify the appliance sysctl for exact reach.

Sources: external-contracts:row19, local-logic:25
Cleanup: no

## B-21: Observer send errors are silently swallowed with no drop accounting

- Location: `pfb_upstream_observer.py:93`
- What is wrong: Every send OSError is suppressed, including persistent permission and buffer errors and a temporarily full receiver queue. No drop count or warning.
- Scenario: Busy interval fills the observer queue, or the socket permissions are wrong.
- Consequence: The sender returns success, the receiver sees nothing; block counters and logs silently undercount, possibly indefinitely.

Sources: failure-paths:row17, concurrency:29
Cleanup: no

## B-22: DNS listeners start serving before the observer socket is bound

- Location: `pfb_dns_proxy.py:743 (observer bound at :747)`
- What is wrong: Listeners begin processing queued queries before the observer exists; the sender silently ignores a missing destination.
- Scenario: Unbound answers and tries to report a block in that interval.
- Consequence: The client gets an answer with no corresponding block event.

Sources: concurrency:5
Cleanup: no

## B-23: Type/class name tables are incomplete: CAA logs as TYPE257; observer reports omit qclass

- Location: `dnswire.py:85-86 (also dnswire.py:36; pfb_dns_proxy.py:288)`
- What is wrong: The finite type-name table omits registered mnemonics (CAA 257, TLSA 52); the class table renders CH/HS as CLASS3/CLASS4. Unbound's pythonmod exposes registered names via `qtype_str`/`type_str`. Observer reports also omit qclass and rebuild an IN query.
- Scenario: A CAA or TLSA query passes the proxy; the shim hands `TYPE257`/`TYPE52` to `get_q_type`/`get_o_type` (pfb_unbound.py:2720).
- Consequence: Reply and upstream-block logs show numeric labels where consumers expect the mnemonic; the same question is described differently depending on host. One reporter asks to confirm the mnemonics on the shipped Unbound build.

Sources: claims-vs-code:row15, external-contracts:row38, internal-interactions:14, local-logic:55, sibling-parity:row20, state-consistency:row28
Cleanup: no

## B-24: Overload warnings re-arm only when occupancy reaches zero

- Location: `pfb_dns_proxy.py:553 (UDP :587-588; also cited :513, :559)`
- What is wrong: TCP and UDP overload latches reset only when the active count hits zero.
- Scenario: One persistent healthy TCP client, or continuously overlapping UDP traffic, spans two separate overload periods with ample spare capacity between them.
- Consequence: Only the first period warns; operators miss later periods of dropped traffic. Tests drain clients fully before the next burst.

Sources: claims-vs-code:row16, concurrency:15, failure-paths:row25, internal-interactions:32, resources:row24
Cleanup: no

## B-25: "Clears RD and echoes EDNS" test proves neither

- Location: `test_frontend_e2e.py:95 (pfb_dns_proxy.py:245,258)`
- What is wrong: The test starts with RD already clear and checks only OPT presence. The code copies RD and builds a new OPT with default size and DO.
- Scenario: A regression in RD handling, or loss of the client's EDNS options/size, passes.
- Consequence: The titled behaviour is unpinned.

Sources: claims-vs-code:row17
Cleanup: no

## B-26: Pre-boot UDP queue is finite; "no datagram is lost" comment overstates

- Location: `pfb_dns_proxy.py:208`
- What is wrong: Binding before module boot queues UDP only up to the kernel receive buffer; nothing drains during boot.
- Scenario: Boot takes longer than the queue allows under load.
- Consequence: Incoming requests are lost despite the unconditional claim.

Sources: claims-vs-code:row18, resources:row25
Cleanup: no

## B-27: Apply reports convergence on a live PID, not on DNS readiness

- Location: `pfb_dns_proxy.py:736,751 (pfblockerng.inc:4115,12226)`
- What is wrong: The PHP readiness test uses the child PID alone. The child has a PID during synchronous module boot and before it binds or processes queries.
- Scenario: Apply returns while the module is still loading, or just before a failed boot exits.
- Consequence: Success is reported while DNS is unavailable. The appliance smoke test separately waits for a real query.

Sources: claims-vs-code:row19, concurrency:36, failure-paths:row41
Cleanup: no

## B-28: Refused-subnet integration test covers only a forwarded name

- Location: `test_integration_unbound.py:291`
- What is wrong: The broadly titled test uses only a name the module forwards, obscuring the PR's acknowledged DNSBL-before-ACL exception.
- Scenario: Test passes while a listed name on a refused subnet gets a local answer.
- Consequence: Proves refusal over UDP and TCP for the forwarded case only.
- Also touched by: The behaviour itself is the next entry; its reporters cite this same test gap.

Sources: claims-vs-code:row20
Cleanup: no

## B-29: Local module answers precede Unbound access control

- Location: `pfb_dns_proxy.py:358`
- What is wrong: The module's NEW decision can finish before the query is forwarded, so Unbound's ACL runs only on forwarded queries.
- Scenario: A client on a refused subnet that can reach a listener asks for a listed name: it gets the synthesized DNSBL/noAAAA/SafeSearch answer and causes filtering side effects; an ordinary name gets REFUSED.
- Consequence: Policy membership is exposed to clients for which recursion is refused; same ordering affects noAAAA and direct SafeSearch decisions. Suggested: apply the same admission policy before local decisions.

Sources: external-contracts:row25, internal-interactions:4, local-logic:36, security:row2, sibling-parity:row1
Cleanup: no

## B-30: Feed entries take precedence over Resolver host overrides, local views and local zones

- Location: `pfb_dns_proxy.py:358 (pfb_unbound.py:7655)`
- What is wrong: The module finishes before Unbound sees the query, so Resolver local data never gets to answer.
- Scenario: A host override or per-client local view exists for a name that also matches a feed entry.
- Consequence: The client sees the sinkhole address instead of its local address; built-in local zones change behaviour the same way.

Sources: internal-interactions:5
Cleanup: no

## B-31: Cache and local-data answers are logged as ordinary replies; cache/local callbacks never dispatched

- Location: `pfb_dns_proxy.py:372,411`
- What is wrong: Unbound cache and local-data responses are indistinguishable from upstream replies at the proxy; MODDONE passes "reply" where native callbacks pass "cache"/"local". The shim registers the cache and local callbacks but never dispatches them.
- Scenario: Reply logging enabled; a repeated cached answer and a Resolver local-data answer arrive.
- Consequence: Operators lose source classification; Alerts' cache/local filters and its reply-TTL calculation (pfblockerng_alerts.php:1880, which excludes cache rows) now include repeated cache hits.

Sources: internal-interactions:6, sibling-parity:row21
Cleanup: no

## B-32: Upstream SERVFAIL is counted and logged twice

- Location: `pfb_dns_proxy.py:411`
- What is wrong: A non-loopback client's upstream SERVFAIL with a valid response passes through MODDONE (logs a reply) and then the servfail callback (logs another). Both call `get_details_reply()`, whose resolver increment precedes its reply-logging switch.
- Scenario: One SERVFAIL query; a transport timeout takes only the latter path.
- Consequence: Two counts and, with logging enabled, two rows for one query.

Sources: internal-interactions:7
Cleanup: no

## B-33: Local replies ignore EDNS version and duplicate OPT records

- Location: `pfb_dns_proxy.py:245-247`
- What is wrong: `_edns_for` uses only the first OPT and its DO bit. Duplicate OPTs, unsupported versions and malformed option framing are not rejected (RFC 6891 §§6.1.1-6.1.3 require FORMERR / BADVERS).
- Scenario: A client sends EDNS version 1 for a listed name: it gets a normal synthesized reply with a version-0 OPT; a forwarded name reaches Unbound's negotiation.
- Consequence: The protocol outcome depends on whether the name is listed.

Sources: external-contracts:row21, internal-interactions:11, local-logic:29, sibling-parity:row26
Cleanup: no

## B-34: Local replies omit the DNS Cookie negotiated through the proxy

- Location: `pfb_dns_proxy.py:247`
- What is wrong: Once Unbound has negotiated DNS Cookies via the proxy, a local block or locally generated error carries no cookie (RFC 7873 §5.3).
- Scenario: Conforming cookie client asks for a blocked name.
- Consequence: The client discards the reply.

Sources: external-contracts:row22
Cleanup: no

## B-35: TSIG-signed queries answered locally get an unsigned rebuilt reply

- Location: `pfb_dns_proxy.py:259`
- What is wrong: The responder neither preserves the signed exchange nor returns a TSIG processing error (RFC 8945 §5).
- Scenario: An authenticating client's signed query is answered by filtering.
- Consequence: The client cannot accept the local result.

Sources: external-contracts:row24
Cleanup: no

## B-36: Non-IN questions enter the IN-only filtering path

- Location: `pfb_dns_proxy.py:353-358 (encode at :260; pfb_unbound.py:7396,7418)`
- What is wrong: The shim carries qclass, but the module decides by name/type and builds IN-class records; the proxy echoes the original question. Local answers precede Unbound's class policy.
- Scenario: A CH-class AAAA question for a noAAAA or listed name.
- Consequence: The reply pairs a non-IN question with an IN RR/SOA. test_hostile.py:311 checks only what class reaches `operate()`, not the response.

Sources: external-contracts:row26, internal-interactions:12, local-logic:37, sibling-parity:row27
Cleanup: no

## B-37: Shim cache store is a no-op: every SafeSearch redirect repeats both exchanges

- Location: `unbound_shim.py:110`
- What is wrong: Cache insertion reports success while retaining nothing.
- Scenario: Repeated SafeSearch redirect requiring a chase, within TTL.
- Consequence: Original and target exchanges are performed again for each client query. test_safesearch.py:132 checks call sequence, not reuse.

Sources: internal-interactions:13
Cleanup: no

## B-38: DoT temp-file OSError escapes and takes down plain DNS

- Location: `pfsense_dot.py:102-110 (pfb_dns_proxy.py:724)`
- What is wrong: Creating the temporary directory, writing/closing the PEM files and cleanup lie outside the `load_cert_chain` handler that translates OS errors to `DotConfigError`. `_dot_setup` runs before any plain bind and catches only `DotConfigError`.
- Scenario: Temporary filesystem full or unwritable.
- Consequence: The daemon exits before binding plain DNS; the rc command (pfblockerng.inc:4061) restarts the same failing setup every five seconds. A TLS-only failure leaves all clients without DNS.

Sources: claims-vs-code:row12, cleanup:row32, external-contracts:row17, failure-paths:row1, internal-interactions:17, local-logic:24, sibling-parity:row15, state-consistency:row12
Cleanup: no

## B-39: Non-ASCII base64 certificate/key text raises ValueError, bypassing the DoT-only failure path

- Location: `pfsense_dot.py:45-47`
- What is wrong: `_decode` catches `binascii.Error` only; a non-ASCII character in the XML certificate, CA or key text raises plain `ValueError` during str-to-ASCII conversion. `_dot_setup` (pfb_dns_proxy.py:702) catches only `DotConfigError`.
- Scenario: A damaged certificate entry in config.xml.
- Consequence: Plain DNS startup is skipped too, unlike malformed ASCII base64 which disables only DoT.
- Also touched by: Several of these candidates also name the tlsport digit-limit case (next entry).

Sources: claims-vs-code:row13, cleanup:row31, external-contracts:row16, failure-paths:row2, internal-interactions:18, local-logic:22, resources:row9, sibling-parity:row14, test-honesty:outside1
Cleanup: no

## B-40: Overlong decimal tlsport hits Python's int digit limit instead of falling back to 853

- Location: `pfsense_dot.py:86-87`
- What is wrong: An all-decimal port string longer than Python 3.11+'s integer-conversion limit passes `isdecimal()` but `int()` raises `ValueError` before the range check.
- Scenario: Restored or hand-edited config.xml with a very long tlsport.
- Consequence: The invalid-port default (853) never applies and the exception bypasses the DoT-only fallback, stopping plain DNS too. Reach depends on the appliance interpreter's digit-limit setting.
- Also touched by: security:row16 also names the non-ASCII base64 case (previous entry).

Sources: cleanup:row44, external-contracts:row18, internal-interactions:33, local-logic:23, project-rules:row12, resources:row8, security:row16, sibling-parity:row16
Cleanup: no

## B-41: Certificate and TLS port are read once; quiet apply does not restart on renewal or port change

- Location: `pfsense_dot.py:62-75, pfb_dns_proxy.py:724 (pfblockerng.inc:4040,4131-4142)`
- What is wrong: Certificate and tlsport are read from live XML at startup. The no-reload apply compares generated rc text, which holds only the XML path and the DoT switch.
- Scenario: Certificate renewed under the same reference, key rotated, tlsport changed or configuration restored.
- Consequence: The proxy keeps serving the old certificate/port until an independent restart. The PR mentions renewal but also describes serving the saved certificate and port. Other restart paths or a renewal hook that always restarts would narrow reach.

Sources: claims-vs-code:row24, concurrency:19, internal-interactions:19, state-consistency:row10
Cleanup: no

## B-42: Missing intermediate CA silently ends the DoT chain

- Location: `pfsense_dot.py:55`
- What is wrong: A missing referenced intermediate ends chain construction without error. Duplicate CA identifiers select the last entry while duplicate leaf identifiers select the first.
- Scenario: Leaf and key load; the intermediate reference is dangling.
- Consequence: The daemon announces DoT readiness while clients needing the intermediate reject it. The broken-chain test asserts only the returned bytes.

Sources: failure-paths:row3, state-consistency:row11
Cleanup: no

## B-43: serve retains DotSettings (decoded private key and chain) for the service lifetime

- Location: `pfb_dns_proxy.py:701,724`
- What is wrong: `_dot_setup` returns the whole `DotSettings` to `serve`, which reads only its port. The local keeps the decoded key PEM and chain through `stop.wait()` after OpenSSL has loaded them and privileges were dropped.
- Scenario: DoT mode with the module loaded.
- Consequence: Imported module code in that interpreter can read the exportable resolver key despite lacking access to config.xml; an extra long-lived key copy. Fix: return the port and context only.

Sources: cleanup:row28, resources:row10, security:row4
Cleanup: no

## B-44: Compression comment claims more than the encoder does

- Location: `dnswire.py:300,327-333`
- What is wrong: "Compressing owner names against everything already written" is too broad: only question and owner suffixes enter the dictionary; an earlier name in RDATA is not reused.
- Scenario: Reply with names repeated in RDATA.
- Consequence: Replies can be larger than claimed; comment is inaccurate.

Sources: claims-vs-code:row25
Cleanup: no

## B-45: Pointer-chain invariant comments are false

- Location: `dnswire.py:201,221-235 (also :77)`
- What is wrong: Strictly backward pointer jumps alone do not prove a name cannot cycle (traversal also advances over labels), and the claim that chains over 127 hops cannot encode a compressed name is false: pointer count is independent of expanded label count. Termination still holds through the hop and expanded-length limits.
- Scenario: Reader relies on the stated invariant.
- Consequence: Explanatory invariant is wrong; a structurally backward chain over the limit is rejected regardless of expanded length (behaviour in the next entry).

Sources: claims-vs-code:row26, resources:row28
Cleanup: no

## B-46: 127-hop pointer limit rejects valid short names, turning an upstream answer into SERVFAIL

- Location: `dnswire.py:224`
- What is wrong: A pointer hop need not add a label; a finite backward chain longer than 127 can expand to a one-label name (RFC 1035 §4.1.4). The parser rejects on hop count although the 255-byte expanded limit already bounds size.
- Scenario: Upstream answer with a long pointer chain on the module path.
- Consequence: Usable answer becomes SERVFAIL. A deliberate work limit; the hostile test pins this tradeoff.

Sources: external-contracts:row41, local-logic:58
Cleanup: no

## B-47: Clause-shape tests build the Docker image inside the test body under the 60 s alarm

- Location: `test_unbound_clause_shape.py:78-90 (hang_guard.py:20)`
- What is wrong: The build runs in the test function with a 900 s `BUILD_TIMEOUT` under the 60 s autouse alarm; the guard documentation says the Docker build is outside its deadline. The integration suite builds in a module fixture.
- Scenario: Cold Docker cache; a healthy build takes 61 s. Default xdist workers can also reach the image check independently and build the same tag concurrently.
- Consequence: The test fails early on a normal build.

Sources: claims-vs-code:row27, internal-interactions:2, test-soundness:row2
Cleanup: no

## B-48: Docker image reused by mutable local tag; base and Unbound packages unpinned

- Location: `test_integration_unbound.py:43-48,174-179 (test_unbound_clause_shape.py:85)`
- What is wrong: Any existing image with the fixed local tag wins on `inspect` alone, even after the Dockerfile changes; fresh builds resolve a mutable Debian base and unversioned Unbound.
- Scenario: Warm runner versus fresh runner on the same checkout; or a stale/substituted cached image.
- Consequence: Two machines exercise different resolver versions; the tests cannot establish the pfSense/Unbound version claimed. A substituted image runs with host networking and can influence results and reach host-network services (trust depends on runner isolation).

Sources: claims-vs-code:row22, external-contracts:row6, state-consistency:row1, test-soundness:row11, security:row15
Cleanup: no

## B-49: test_dnswire fixtures are not an independent oracle as described

- Location: `test_dnswire.py:38,72`
- What is wrong: The module description says fixtures are hand-built; the multi-record response and truncation family use the implementation's encoder and the round-trip assertion reuses it.
- Scenario: An encoder bug mirrored by the decoder.
- Consequence: Independence varies by case; some tests do have independent byte vectors.

Sources: claims-vs-code:row21
Cleanup: no

## B-50: parse_hostport strips brackets independently, accepting malformed endpoints

- Location: `pfb_dns_proxy.py:183 (test_frontend_e2e.py:383)`
- What is wrong: A leading and a trailing bracket are stripped independently.
- Scenario: `--upstream` with an unmatched bracket normalizes to a valid host; `[]:53` yields an empty host.
- Consequence: Startup announces success with an unusable or unintended upstream. The "rejects garbage" test covers only missing separator, non-numeric and out-of-range port.

Sources: claims-vs-code:row23, local-logic:27
Cleanup: no

## B-51: stop() does not cancel or await TCP/DoT handlers

- Location: `pfb_dns_proxy.py:487-503`
- What is wrong: `stop` gathers only tasks added by `spawn`, used only for UDP. TCP/DoT handlers are created by `start_server`; closing the client writer does not cancel a wait on Unbound. An accepted connection whose handler has not started also misses the writer snapshot.
- Scenario: A TCP client is awaiting an upstream response when stop runs; module deinit and shim uninstall finish first.
- Consequence: The handler resumes and runs MODDONE against torn-down state, retains its upstream connection, or errors on the closed writer. Most visible to embedded `serve()` callers on a continuing loop; in the CLI, `asyncio.run`'s final cancellation happens only after module teardown.

Sources: concurrency:1, failure-paths:row16, internal-interactions:23, local-logic:44, resources:row15, sibling-parity:row12, state-consistency:row23
Cleanup: no

## B-52: Observer startup treats any existing socket as stale: two instances displace each other

- Location: `pfb_dns_proxy.py:440-444 (stop at :499)`
- What is wrong: `serve_observer` unlinks any socket node at the path without checking whether a live instance owns it; shutdown unlinks by pathname without checking identity.
- Scenario: Two instances bind different DNS ports but share one module directory. The second unlinks the first's live socket; stopping the first then unlinks the second's.
- Consequence: Reports move, then vanish: upstream blocks disappear from logs and counters while DNS stays up. The rc launcher normally prevents overlapping supervised instances; direct CLI instances share the namespace. Directory writers can likewise redirect reports containing names and client addresses. The stale-socket test closes the original owner first.
- Also touched by: state-consistency:row21 also notes deletion of a regular file put at the path (next entry).

Sources: cleanup:row35, concurrency:2, external-contracts:row36, failure-paths:row13, internal-interactions:22, local-logic:41, resources:row13, security:row10, state-consistency:row21
Cleanup: no

## B-53: Observer path handling: stop removes a replaced file; check/unlink/chmod are not atomic

- Location: `pfb_dns_proxy.py:499 (also :438, :444)`
- What is wrong: Stop removes whatever is at the path without checking ownership or type. Startup separates the file-type observation (438) from the unlink (444), and a replacement between bind and chmod receives the permission change.
- Scenario: An operator moves the socket and puts a regular file at the path before stop.
- Consequence: The replacement file is deleted; a foreign node can be chmod-ed.

Sources: concurrency:3
Cleanup: no

## B-54: Observer socket node is left behind when chmod or endpoint creation fails after bind

- Location: `pfb_dns_proxy.py:447-454`
- What is wrong: After a successful Unix bind, a failure in chmod or transport setup (including cancellation during endpoint creation) closes the descriptor without unlinking the node; `_observer` was never set, so stop cannot clean it.
- Scenario: chmod fails after bind.
- Consequence: DNS serves with observation off while the filesystem shows a dead observer socket until the next boot replaces it.
- Also touched by: concurrency:4 also notes the unlink-error path (next entry).

Sources: cleanup:row36, concurrency:4, external-contracts:row37, failure-paths:row14, local-logic:42, resources:row12, state-consistency:row22
Cleanup: no

## B-55: Observer unlink error other than ENOENT aborts stop and skips module shutdown

- Location: `pfb_dns_proxy.py:499 (shutdown at :762)`
- What is wrong: Only `FileNotFoundError` is tolerated; any other unlink error raises before task cancellation, and the enclosing finally then skips `shutdown(module)`.
- Scenario: Directory permissions change during service.
- Consequence: An orderly stop becomes an exception; UDP tasks are not cancelled and module workers are not flushed (stranded in an embedding process).

Sources: failure-paths:row15, local-logic:43
Cleanup: no

## B-56: Readiness is announced before signal handlers are installed

- Location: `pfb_dns_proxy.py:747-756`
- What is wrong: The ready log line and `on_ready` callback run before SIGTERM/SIGINT handling is installed; a DNS response during asynchronous listener setup is also possible before then.
- Scenario: A service manager (or a test using the log line as readiness) stops a newly ready process immediately.
- Consequence: Default signal disposition kills the process, bypassing deinit and observer unlink.

Sources: concurrency:6, failure-paths:row28, local-logic:53
Cleanup: no

## B-57: Signal handlers installed by serve are never removed

- Location: `pfb_dns_proxy.py:756-757`
- What is wrong: Handlers installed on an existing loop, when no stop event is supplied, stay after `serve` returns, still pointing at the completed event.
- Scenario: An embedding keeps the loop alive after serve; a later SIGTERM arrives.
- Consequence: The signal goes to the obsolete handler/event.

Sources: local-logic:54, resources:row27, state-consistency:row27
Cleanup: no

## B-58: Module deinit can exceed the rc stop's five-second KILL

- Location: `pfb_dns_proxy.py:760 (also :132; pfb_unbound.py:3970-4024)`
- What is wrong: Shutdown calls deinit synchronously; it joins several watchers sequentially at five seconds each, then can block on queue insertion, the DB lock or the log listener flush. The rc stop sends KILL after five seconds total.
- Scenario: A slow reload, stalled worker or slow storage during restart.
- Consequence: An ordinary restart becomes a forced kill with pending log or counter writes lost.

Sources: concurrency:7, failure-paths:row22, resources:row26
Cleanup: no

## B-59: UDP upstream endpoint creation is outside the query timeout

- Location: `pfb_dns_proxy.py:618`
- What is wrong: The timeout starts after `create_datagram_endpoint`. The CLI accepts a hostname upstream.
- Scenario: Slow resolver lookup or executor backlog for a hostname upstream, per query.
- Consequence: The query and its in-flight slot outlive the advertised deadline. The generated service uses a numeric loopback address.
- Also touched by: resources:row20 also names the non-finite timeout case (next entry).

Sources: concurrency:8, failure-paths:row8, resources:row20
Cleanup: no

## B-60: CLI accepts non-finite/nonpositive --timeout and out-of-range --port

- Location: `pfb_dns_proxy.py:673-678`
- What is wrong: `--timeout` is an unvalidated float and `--port` has no range check; the parser validates only the upstream address.
- Scenario: `--timeout inf`, `--timeout -1`, `--port 70000`.
- Consequence: Infinite timeout leaves reply waits without a deadline, consuming UDP/TCP slots; negative makes requests fail immediately; a bad port raises `OverflowError` outside `ListenError` handling instead of a CLI diagnostic.

Sources: concurrency:11, failure-paths:row27, local-logic:52
Cleanup: no

## B-61: TCP/DoT slot is released at close request, before the descriptor is freed

- Location: `pfb_dns_proxy.py:551`
- What is wrong: After a downstream drain timeout the handler calls graceful close and immediately releases its slot. Buffered writes and TLS shutdown can keep the descriptor; the 128 cap counts admitted handlers, not closing transports or sockets accepted before their handler runs.
- Scenario: A plain TCP client with unsent buffered data.
- Consequence: The next connection is admitted while the old descriptor is still open; descriptors can exceed the cap. The test at test_hostile.py:215 never forces this transport state.

Sources: concurrency:12, resources:row16
Cleanup: no

## B-62: UDP replies can queue without backpressure after the slot is released

- Location: `pfb_dns_proxy.py:584`
- What is wrong: The slot is released once `sendto` returns; CPython's selector transport can enqueue a datagram on would-block and the protocol ignores write-buffer flow control.
- Scenario: Socket would-block under load.
- Consequence: Queued reply bytes grow independently of the in-flight cap. Settle reach by checking FreeBSD's actual send errors/backpressure on the deployed path.

Sources: concurrency:13, resources:row18
Cleanup: no

## B-63: udp_inflight is incremented before the coroutine is scheduled

- Location: `pfb_dns_proxy.py:572-573`
- What is wrong: Admission increments the counter; the decrement lives in the coroutine's finally. Cancelling the task before its first step never decrements.
- Scenario: Stop cancels a just-admitted task; the Frontend is reused.
- Consequence: Permanently reduced UDP capacity after reuse. Closed server and UDP transport lists also accumulate across reuse.

Sources: concurrency:14, local-logic:46, resources:row17, state-consistency:row24
Cleanup: no

## B-64: Upstream replies are not matched to the request (UDP: ID only; TCP: nothing)

- Location: `pfb_dns_proxy.py:605 (UDP), :654 (TCP)`
- What is wrong: The UDP catcher completes on the first datagram whose first two bytes match the ID, without checking QR, question or completeness; a later genuine reply cannot replace it. TCP accepts the next frame without checking ID, QR or question (RFC 5452 §9.1, RFC 7766 §7).
- Scenario: A delayed UDP reply arrives after ephemeral-port and ID reuse; or a stale/extra frame sits on a reused TCP stream.
- Consequence: An answer for another question is processed by the module or relayed byte-for-byte (no-module mode returns even undecodable bytes, asserted in test_no_module.py), possibly disclosing another query; on TCP later frames stay one query behind. Normal deployment trusts loopback Unbound.
- Also touched by: external-contracts:row30 and local-logic:50 also mention multi-message transfers (next entry).

Sources: concurrency:16, external-contracts:row29, external-contracts:row30, failure-paths:row9, local-logic:48, local-logic:50, security:row12, sibling-parity:row7, state-consistency:row25
Cleanup: no

## B-65: Multi-frame TCP responses (zone transfers) are not handled

- Location: `pfb_dns_proxy.py:654`
- What is wrong: The handler forwards one frame per query and then waits for the next client request.
- Scenario: An upstream that serves AXFR returns several frames for one question.
- Consequence: The client stalls after the first frame and the next request consumes a leftover frame. Stock Unbound does not serve AXFR; confirm for the intended upstream.

Sources: sibling-parity:row28
Cleanup: no

## B-66: No-module mode relays malformed upstream bytes that module mode turns into SERVFAIL

- Location: `pfb_dns_proxy.py:348`
- What is wrong: Without the module, reply bytes go straight to the client with no check that a DNS reply was received; with the module, parsing the same bytes raises and yields SERVFAIL.
- Scenario: Upstream returns garbage.
- Consequence: Client outcome depends on mode. Raw relay is documented for this mode.

Sources: sibling-parity:row11
Cleanup: no

## B-67: Synchronous flushed logging on the event-loop thread

- Location: `unbound_shim.py:80`
- What is wrong: Logging is a synchronous flushed write on the single loop thread; per-query upstream failures log here too.
- Scenario: Stopped log consumer or slow supervisor output.
- Consequence: Unrelated DNS requests, timers and graceful stop stall.

Sources: concurrency:17
Cleanup: no

## B-68: Nested boot overwrites the saved stderr; basicConfig handlers survive shutdown

- Location: `pfb_dns_proxy.py:118`
- What is wrong: A second boot overwrites `_stderr_before_boot` before install rejects it; root logging handlers installed by `basicConfig` survive shutdown.
- Scenario: Overlapping or repeated boot in one interpreter.
- Consequence: Shutdown of the first host restores its own module logger as stderr; later boots keep the first logging destination.

Sources: state-consistency:row14
Cleanup: no

## B-69: Module load can read a half-staged module file

- Location: `pfb_dns_proxy.py:119 (pfblockerng.sh:419)`
- What is wrong: The loader reads the staged module by pathname while the staging loop copies directly into the live destination.
- Scenario: Staging overlaps a supervisor restart.
- Consequence: Import sees incomplete source. Whether apply serializes every restart with staging is unverified.

Sources: concurrency:30
Cleanup: no

## B-70: Log-fallback decision checks directory writability, not the log file

- Location: `pfb_dns_proxy.py:107`
- What is wrong: The fallback checks directory writability before module init opens `py_error.log`. The directory can change in between, the file may be unusable, or a directory may sit at that name (`isfile` false, so the module does not remove it).
- Scenario: Both `basicConfig` attempts fail, then the module redirects stderr to its logger.
- Consequence: stderr is redirected with no working root handler, recreating the missing-handler condition the fallback was meant to avoid (possible repeated logging via lastResort). The missing-directory test exercises a different condition.

Sources: concurrency:32, failure-paths:row40, local-logic:26
Cleanup: no

## B-71: A listen address unavailable at startup is never retried

- Location: `pfb_dns_proxy.py:236 (pfblockerng.inc:4134-4142)`
- What is wrong: A busy or absent address is skipped for the life of the process; reconciliation compares rc text and a live PID, which never recorded bind success.
- Scenario: Transient busy port at start; port freed; unchanged configuration applied.
- Consequence: Clients on that address stay unserved until an independent restart.

Sources: concurrency:35, state-consistency:row15
Cleanup: no

## B-72: Shim exports RRSET security "secure" as 4; Unbound 1.22 uses 5

- Location: `unbound_shim.py:70`
- What is wrong: In Unbound 1.22, 4 is secure-sentinel-fail and secure is 5 (packed_rrset.h).
- Scenario: A consumer interpreting a real status numerically.
- Consequence: Opposite classification for the sentinel case. Current module paths use insecure or literal 2.

Sources: external-contracts:row11
Cleanup: no

## B-73: Shim reply TTL is the raw minimum wire TTL, unlike Unbound's computed TTL

- Location: `unbound_shim.py:227`
- What is wrong: Raw minimum with an empty default of zero omits Unbound's per-record adjustments: negative SOA clamp by MINIMUM and configured limits, TTL caps, and NORR_TTL for empty replies (msgreply.c).
- Scenario: A NODATA SOA with TTL 3600; the module's `get_rep_ttl` prints `rep.ttl`.
- Consequence: The logged TTL differs from native Unbound even when the relayed bytes agree.

Sources: external-contracts:row13, local-logic:17
Cleanup: no

## B-74: set_return_msg ignores question list and default TTL, unlike native DNSMessage

- Location: `unbound_shim.py:276-277`
- What is wrong: It ignores the public question list and `default_ttl`, accepts a bad additional question unchecked, keeps zero type/class instead of native defaults and does not clear CD (interface.i, pythonmod_utils.c).
- Scenario: A record relying on the default TTL, or extra question text.
- Consequence: The record fails to parse or the text is silently discarded; construction success or the message differs from native. The shipped producer supplies explicit TTLs and no question.

Sources: external-contracts:row14, local-logic:18
Cleanup: no

## B-75: Client-facing TCP keepalive is hard-coded 30 s while the relayed EDNS keepalive describes the upstream

- Location: `pfb_dns_proxy.py:539`
- What is wrong: A relayed edns-tcp-keepalive value (RFC 7828) describes the Unbound connection; the client connection always uses 30 s.
- Scenario: Unbound advertises a longer timeout.
- Consequence: The client reuses a connection the proxy already closed.

Sources: external-contracts:row33
Cleanup: no

## B-76: TCP/DoT queries on one connection are served strictly serially

- Location: `pfb_dns_proxy.py:543`
- What is wrong: The server awaits resolution before reading the next query (RFC 7766 §§6-7 recommend parallel preparation).
- Scenario: A slow query followed by a pipelined query with an immediately available local answer.
- Consequence: The fast answer is delayed behind the slow one.

Sources: external-contracts:row34
Cleanup: no

## B-77: Wildcard UDP listener: PROXYv2 destination and reply source are the wildcard

- Location: `pfb_dns_proxy.py:577-578`
- What is wrong: On an explicitly wildcard-bound UDP socket `getsockname` is the wildcard for every packet; TCP uses the accepted socket's concrete address.
- Scenario: Direct CLI with `--listen 0.0.0.0` on a multihomed host.
- Consequence: The PROXYv2 header carries an unspecified destination and the reply source follows routing. PHP-generated arguments enumerate concrete addresses (pfblockerng.inc:3977), but the CLI accepts wildcards.
- Also touched by: external-contracts:row35 also notes the dual-stack default difference (see the IPv6 entry); state-consistency:row16 also notes port zero to the module (next entry).

Sources: external-contracts:row35, internal-interactions:30, local-logic:47, sibling-parity:row13, state-consistency:row16
Cleanup: no

## B-78: Module is given client source port zero

- Location: `pfb_dns_proxy.py:354`
- What is wrong: Both socket handlers know the source port and send it in PROXYv2, but build `module_qstate` with port 0.
- Scenario: A callback reads `repinfo.port`.
- Consequence: It sees a different client endpoint. The shim test builds its own 40000 and cannot detect it; shipped logging uses the address only.

Sources: local-logic:35, sibling-parity:row30
Cleanup: no

## B-79: IPv6 UDP uses the platform dual-stack default while TCP is IPv6-only

- Location: `pfb_dns_proxy.py:217`
- What is wrong: `create_server` sets IPV6_V6ONLY by default; the raw IPv6 UDP socket uses the platform default.
- Scenario: Binding `::` plus an IPv4 listen address where UDP accepts mapped IPv4.
- Consequence: The paired IPv4 UDP bind fails and its valid TCP listener is lost. Verify both address orders with the platform's v6only setting.

Sources: local-logic:28
Cleanup: no

## B-80: TXT RDATA is tokenized with shell quoting, not DNS master-file escapes

- Location: `dnswire.py:341`
- What is wrong: POSIX shell tokenization does not implement DNS presentation escapes (RFC 1035 §5.1).
- Scenario: A quoted TXT with a decimal octet escape (`\065`).
- Consequence: Literal backslash and digits go on the wire; bytes differ from Unbound's for the same text. Test strings do not exercise it.
- Also touched by: local-logic:60 also notes unchecked aggregate length (next entry).

Sources: external-contracts:row39, local-logic:60, state-consistency:row29
Cleanup: no

## B-81: Aggregate RDATA over 65535 bytes raises struct.error outside set_return_msg's ValueError guard

- Location: `unbound_shim.py:192-193, :284 (dnswire.py:343)`
- What is wrong: TXT validation checks individual strings, not their combined length; the 16-bit RDLENGTH pack happens while building `DnsMsg`, after the guard.
- Scenario: A module record whose strings sum above 65,535 octets.
- Consequence: `set_return_msg` raises instead of returning False and leaving the old message usable; which record failed is obscured. Production generation of such a TXT was not established.

Sources: failure-paths:row30, local-logic:15, resources:row7
Cleanup: no

## B-82: RDATA of historical compressed types is kept verbatim

- Location: `dnswire.py:245`
- What is wrong: Types in RFC 3597 §4's receiver guidance (RP, legacy SRV) may carry compression pointers; the codec preserves their RDATA unexpanded.
- Scenario: Such RDATA is moved during re-encoding.
- Consequence: Packet-relative offsets become invalid. Byte-for-byte passthrough is unaffected.

Sources: external-contracts:row40
Cleanup: no

## B-83: All upstream transport errors collapse to None; the cause is lost

- Location: `pfb_dns_proxy.py:621`
- What is wrong: UDP allocation, connect, send, ICMP and timeout errors and TCP connect/read failures all converge on `None`.
- Scenario: Local descriptor shortage: no request leaves the proxy.
- Consequence: Per-query "no reply from Unbound" warning misattributes the failure. The single-query descriptor test cannot detect sustained log growth.

Sources: failure-paths:row4
Cleanup: no

## B-84: Per-query warning with the full query name during an upstream outage

- Location: `pfb_dns_proxy.py:362`
- What is wrong: Each unanswered ordinary query (module and no-module paths) logs a warning with the full name, independent of the admission warning latch; no log budget.
- Scenario: Prolonged Unbound outage under client traffic.
- Consequence: One line per query in the supervised log; a client controls the text and rate of what is persisted. Log readership and retention were not established.

Sources: resources:row23, security:row8
Cleanup: no

## B-85: Traceback printed per failing query

- Location: `pfb_dns_proxy.py:378 (also unbound_shim.py:355)`
- What is wrong: A recurring malformed upstream response or module/callback exception prints a full traceback each time.
- Scenario: Persistent upstream malformation.
- Consequence: Clients get SERVFAIL; log output grows with traffic.

Sources: failure-paths:row24
Cleanup: no

## B-86: Observer init: missing or raising registration function escapes init_standard

- Location: `pfb_upstream_observer.py:55`
- What is wrong: A false return is contained, but a missing or raising registration function is not; pfb_unbound.py handles both defensively.
- Scenario: A backend without that callback.
- Consequence: Module initialization fails and DNS is lost for an optional observation feature.

Sources: failure-paths:row18
Cleanup: no

## B-87: Boot removes the shim without deinit when init raises after starting workers

- Location: `pfb_dns_proxy.py:123`
- What is wrong: The shipped initializer starts workers before final logging setup; a raise after that uninstalls the shim without calling deinit.
- Scenario: In-process recovery after failed init.
- Consequence: Live workers use removed globals. CLI process exit bounds it.

Sources: failure-paths:row21
Cleanup: no

## B-88: module.operate return value and callback results are discarded

- Location: `pfb_dns_proxy.py:324 (unbound_shim.py:353,365)`
- What is wrong: `operate`'s boolean and callback return values are ignored.
- Scenario: A module returns False after setting or retaining FINISHED.
- Consequence: A failed operation is treated as success with no diagnostic. The shipped module returns True on current paths.

Sources: failure-paths:row23, local-logic:33
Cleanup: no

## B-89: Listen-hostname lookup failure is reported through os.strerror

- Location: `pfb_dns_proxy.py:224`
- What is wrong: A `gaierror` can carry a negative EAI code; passing it to `os.strerror` loses the resolver's message.
- Scenario: Bad listen hostname.
- Consequence: Operator sees "Unknown error".

Sources: failure-paths:row26
Cleanup: no

## B-90: Prebound listeners are not closed when adopting a later transport fails

- Location: `pfb_dns_proxy.py:480`
- What is wrong: If starting a later TCP/UDP transport fails, stop closes only the transports already registered.
- Scenario: Partial adoption failure in an in-process caller that retains the exception/traceback.
- Consequence: Remaining prebound sockets keep their ports reserved.

Sources: failure-paths:row29, resources:row14
Cleanup: no

## B-91: Report validator accepts syntactically invalid qnames

- Location: `pfb_dns_proxy.py:275`
- What is wrong: Validation checks qname type and text length only.
- Scenario: A damaged report with an invalid DNS name.
- Consequence: It reaches the module's classification and logging as genuine telemetry.

Sources: failure-paths:row39
Cleanup: no

## B-92: Raw relay keeps the upstream AD bit after the module marks the message insecure

- Location: `pfb_dns_proxy.py:370-373 (pfb_unbound.py:7347)`
- What is wrong: The relay decision tests object identity and `return_rcode` only.
- Scenario: The original upstream answer already contains the SafeSearch target CNAME and an address; the module marks security insecure in place.
- Consequence: The client still receives the original AD flag; the explicit chase path rebuilds and clears AD. Verify with a signed original answer carrying that chain.

Sources: internal-interactions:31, local-logic:38, state-consistency:row17
Cleanup: no

## B-93: Sections and packed RRsets are separately mutable; in-place edits are not relayed

- Location: `unbound_shim.py:242 (pfb_dns_proxy.py:373)`
- What is wrong: Changing one representation after construction leaves the other stale; the relay check compares identity and rcode only.
- Scenario: A module edits a reply in place.
- Consequence: The callback view disagrees with the original bytes returned to the client.

Sources: state-consistency:row6
Cleanup: no

## B-94: Callback registration silently overwrites an earlier one

- Location: `unbound_shim.py:97`
- What is wrong: A second registration for the same kind replaces the first regardless of env or module id; the registry is shared across installs until uninstall.
- Scenario: Two registrations of one kind.
- Consequence: First callback is lost silently. The current module registers once per kind.

Sources: local-logic:14
Cleanup: no

## B-95: Negative module id aliases a valid ext-state slot

- Location: `unbound_shim.py:313`
- What is wrong: A negative id indexes from the end of the backing list.
- Scenario: A caller passes -1.
- Consequence: Aliases a valid slot. Runtime callers use id zero.

Sources: local-logic:19
Cleanup: no

## B-96: Assertion on mesh reply list runs before the callback exception handler

- Location: `unbound_shim.py:351`
- What is wrong: An absent mesh reply list is representable; with a registered callback the assertion fires before the handler.
- Scenario: `reply_list` is None.
- Consequence: The actual reply is suppressed instead of the callback failure being logged. `resolve` currently builds a list.

Sources: local-logic:20
Cleanup: no

## B-97: Message.rcode exposes only the low four bits

- Location: `dnswire.py:116`
- What is wrong: Extended rcodes (BADVERS) have low bits zero.
- Scenario: Upstream BADVERS reply on the module path.
- Consequence: `resolve` classifies it as NOERROR for module processing and logging.

Sources: local-logic:56
Cleanup: no

## B-98: name_from_rdata ignores trailing data

- Location: `dnswire.py:195`
- What is wrong: The returned end position is not checked.
- Scenario: A valid name followed by extra bytes in RDATA.
- Consequence: Silently accepted as a different, apparently valid CNAME target. Normal module construction uses `encode_name`.

Sources: local-logic:57
Cleanup: no

## B-99: Case-folded compression keys can substitute another owner's casing

- Location: `dnswire.py:318`
- What is wrong: Suffix keys are case-folded.
- Scenario: A locally built mixed-case, multi-owner message is encoded then parsed.
- Consequence: Exact owner presentation is not preserved; names stay case-insensitively equal.

Sources: local-logic:59
Cleanup: no

## B-100: Synthesized replies keep literal TTLs, bypassing the Resolver's TTL bounds

- Location: `pfb_dns_proxy.py:256`
- What is wrong: Local wire sections keep literal TTLs; `DNSBL_NODATA_SOA_RDATA` and the local sender bypass the native negative-TTL cap.
- Scenario: Local noAAAA answer on an appliance with `max-negative-ttl` below 3600.
- Consequence: Clients cache a policy response for a different duration than native.

Sources: local-logic:30
Cleanup: no

## B-101: PROXYv2 framing can push a maximum-size UDP query over the upstream datagram limit

- Location: `pfb_dns_proxy.py:624`
- What is wrong: Adding 28 bytes (IPv4 client) or 52 bytes (IPv6 client) of PROXY header can exceed the UDP payload limit; on the IPv4 upstream the maximum DNS payloads become 65,479 and 65,455 bytes.
- Scenario: An otherwise valid near-maximum datagram.
- Consequence: The send fails; the query cannot be relayed as received.

Sources: resources:row21
Cleanup: no

## B-102: RRSIG grouping inserts shift the signature suffix: quadratic cost

- Location: `unbound_shim.py:224`
- What is wrong: RR data are inserted before attached RRSIGs in two lists; each ordinary RR following signatures shifts the suffix.
- Scenario: A large TCP response interleaving records and signatures for one set.
- Consequence: Quadratic grouping on the shared event-loop thread. Reach depends on Unbound's output order.

Sources: resources:row29
Cleanup: no

## B-103: Module code imported by the proxy is writable by the chrooted Resolver UID

- Location: `unbound_shim.py:456`
- What is wrong: The staging script gives `unbound` ownership of the module directory and files; the proxy chdirs there and imports them outside the chroot. The documented direct CLI invocation without `--user` keeps the starting UID.
- Scenario: A process confined to the Unbound chroot with the resolver UID alters the module.
- Consequence: The next boot runs the altered code with the proxy's filesystem view.

Sources: security:row3
Cleanup: no

## B-104: One peer can occupy the whole TCP/DoT connection allowance

- Location: `pfb_dns_proxy.py:523`
- What is wrong: The cap counts all writers together; idle deadlines restart after each successful frame.
- Scenario: A single client opens and keeps 128 connections alive.
- Consequence: Other clients are refused, across TCP and DoT.

Sources: security:row5
Cleanup: no

## B-105: One source can consume the whole UDP in-flight allowance

- Location: `pfb_dns_proxy.py:567`
- What is wrong: No per-source share of the in-flight cap.
- Scenario: A source floods while Unbound is slow.
- Consequence: Every source hits the drop branch until work drains.

Sources: security:row6
Cleanup: no

## B-106: Module filtering (regex) runs synchronously on the network event loop

- Location: `pfb_dns_proxy.py:358`
- What is wrong: Client-controlled names are filtered on the loop; `_regex_timed_search` measures duration only after the search returns.
- Scenario: A costly configured regex and a crafted name.
- Consequence: The match delays unrelated UDP, TCP, DoT and timer callbacks.

Sources: security:row7
Cleanup: no

## B-107: Observer socket is bound before chmod

- Location: `pfb_dns_proxy.py:447`
- What is wrong: The bind leaves an initial permission window; the callback processes reports without sender credentials.
- Scenario: Service umask admits another account and the directory permits traversal.
- Consequence: That account queues a fabricated observation before chmod. Confirm startup umask and directory permissions.

Sources: security:row9
Cleanup: no

## B-108: Observer drops the event when query_reply or its address is missing

- Location: `pfb_upstream_observer.py:84-85`
- What is wrong: The observer dereferences `query_reply.addr` whenever `reply_list` exists; native `_client_ip_from_qstate` falls back to loopback. The no-client test feeds a hand-built datagram to the receiver and the sender test supplies a populated mesh reply, so the sender path is unpinned.
- Scenario: Mesh state without a reply address.
- Consequence: The block event is dropped instead of logged against the resolver. Reach depends on native mesh state.

Sources: sibling-parity:row18, test-honesty:row6
Cleanup: no

## B-109: Uninstall restores only the main module, not companion imports

- Location: `unbound_shim.py:456`
- What is wrong: pfb_unbound.py imports `pfb_dnsbl_regex_rules` by name; uninstall leaves it in `sys.modules`.
- Scenario: Boot directory A, then directory B in the same interpreter.
- Consequence: B reuses A's helper while the module fingerprint hashes B's on-disk files.

Sources: state-consistency:row8
Cleanup: no

## B-110: Memoized CNAME-derived block short-circuits NEW regardless of DNS changes

- Location: `pfb_dns_proxy.py:358 (pfb_unbound.py:7592)`
- What is wrong: The decision is memoized under the original name and policy generation; a changed upstream CNAME, expired TTL, different qtype or client view does not change that generation.
- Scenario: Warm proxy after the upstream CNAME changes.
- Consequence: Keeps blocking a name a fresh proxy would forward. Inherited module behaviour exposed at the proxy entry point.

Sources: state-consistency:row20
Cleanup: no

## B-111: Clause-shape socket inventory filters to loopback before the "only loopback" assertion

- Location: `test_unbound_clause_shape.py:74-75 (assert at :128-135)`
- What is wrong: The collector keeps only 127.0.0.1 and ::1 before the exact-set comparison.
- Scenario: A regression keeps the expected loopback sockets and adds a wildcard or interface listener.
- Consequence: The assertion passes while Unbound listens externally; an extra wildcard listener on port 53 could also make the later proxy bind fail although the test claims port 53 is free. The collector must retain unexpected addresses.
- Also touched by: external-contracts:row2 also notes the little-endian hex constants (next entry).

Sources: claims-vs-code:row6, cleanup:row45, external-contracts:row2, internal-interactions:3, local-logic:2, project-rules:row15
Cleanup: no

## B-112: Clause-shape proc-table constants assume a little-endian host

- Location: `test_unbound_clause_shape.py:46`
- What is wrong: The fixed hex encodings are the little-endian representation.
- Scenario: Big-endian Linux Docker host.
- Consequence: Both socket tests report missing listeners.

Sources: test-soundness:row4
Cleanup: no

## B-113: docker exec return code is not checked in the socket enumeration

- Location: `test_unbound_clause_shape.py:70`
- What is wrong: Only stdout is read; forced container removal also ignores nonzero status here and in the integration fixture.
- Scenario: `docker exec` fails on one table (daemon or permissions error).
- Consequence: Parsed as an empty socket table: looks like a missing listener, original error discarded.

Sources: failure-paths:row31, test-soundness:row3
Cleanup: no

## B-114: Docker fixtures start resources before the teardown guard

- Location: `test_integration_unbound.py:182-195 (test_unbound_clause_shape.py:100)`
- What is wrong: The authoritative socket/thread starts before config creation, `docker run` and LogTail construction, all outside the try; both fixtures build LogTail before their finally. A failing `docker rm` exit code is ignored, while an exception from it skips the later closers.
- Scenario: Log subprocess or thread startup fails after the container launched.
- Consequence: Unbound container and the responder are leaked.

Sources: failure-paths:row32, resources:row1, test-soundness:row12
Cleanup: no

## B-115: free_port releases the port before use and never checks UDP

- Location: `dot_helpers.py:23-25 (test_integration_unbound.py:148-151)`
- What is wrong: The helper closes a TCP probe and returns its number; the consumer binds later, sometimes as UDP or for Docker host networking (TCP and UDP).
- Scenario: A parallel worker or unrelated listener takes the port; or a UDP occupant already exists.
- Consequence: Spurious bind failures; DoT may skip its port; an "absent"/"silent" upstream (privilege tests) may answer.

Sources: cleanup:row39, concurrency:21, external-contracts:row5, failure-paths:row35, internal-interactions:26, local-logic:4, state-consistency:row3, test-soundness:row24
Cleanup: no

## B-116: hang_guard discards a pre-existing ITIMER_REAL

- Location: `hang_guard.py:25-27`
- What is wrong: The autouse fixture saves the old SIGALRM handler, replaces the process interval timer and disarms it at teardown; the old deadline and interval are never restored. If `setitimer` raises during setup (e.g. negative configured timeout) the replacement handler also stays installed.
- Scenario: A runner or outer fixture already armed ITIMER_REAL.
- Consequence: The enclosing watchdog loses its deadline after the first guarded test.
- Also touched by: concurrency:22 also notes the catchable TimeoutError (next entry).

Sources: cleanup:row38, concurrency:22, external-contracts:row9, failure-paths:row37, internal-interactions:27, local-logic:8, resources:row3, state-consistency:row2, test-soundness:row20
Cleanup: no

## B-117: hang_guard raises plain TimeoutError from a one-shot alarm

- Location: `hang_guard.py:23`
- What is wrong: The alarm raises ordinary `TimeoutError`, which code under test (socket loops, timeout/OSError/Exception handlers) catches. The alarm is one-shot.
- Scenario: The alarm fires inside such a handler.
- Consequence: It is consumed as an ordinary DNS failure and nothing bounds the rest of the test. The canary (test_hostile.py:244) only interrupts code with no such handler.

Sources: failure-paths:row34, local-logic:7, project-rules:row8
Cleanup: no

## B-118: Watchdog kill of the child is indistinguishable from an early product exit

- Location: `frontend_helpers.py:331 (test_dot.py:318, test_privilege_drop.py:215)`
- What is wrong: The watchdog callback only kills the subprocess.
- Scenario: It fires before readiness.
- Consequence: The parent sees EOF and reports missing readiness or a failed assertion; STUCK/ENVIRONMENT is not reported distinctly (testing policy T).

Sources: project-rules:row9
Cleanup: no

## B-119: Child-kill timer spans startup, the yielded scenario and shutdown

- Location: `frontend_helpers.py:333`
- What is wrong: The startup watchdog keeps running across the yield.
- Scenario: Slow assertion or busy runner after readiness.
- Consequence: A healthy proxy is killed and the shutdown assertion fails. Privilege-drop and encrypted-key tests share the lifetime.

Sources: concurrency:28, local-logic:12
Cleanup: no

## B-120: Wall-clock 50 ms ceilings in hostile tests

- Location: `test_hostile.py:93,113`
- What is wrong: The pointer-chain and multi-question tests assert completion within 50 ms, which includes scheduler descheduling (policy T: no elapsed-wall-clock ceilings).
- Scenario: Busy runner or xdist load.
- Consequence: A correct bounded parser fails the build.
- Also touched by: concurrency:23 also names the :155 and :292 timing dependences (separate entries).

Sources: concurrency:23, external-contracts:row8, local-logic:6, project-rules:row3, test-soundness:row15
Cleanup: no

## B-121: UDP cap test depends on the burst arriving before 300 ms requests expire

- Location: `test_hostile.py:155`
- What is wrong: Four slots must stay occupied until all ten datagrams are consumed.
- Scenario: A scheduling pause lets the 300 ms upstream requests expire first, admitting later packets.
- Consequence: The exact-count assertion rejects correct behaviour.

Sources: test-soundness:row16
Cleanup: no

## B-122: UDP cap test asserts absence after a fixed 300 ms wait

- Location: `test_hostile.py:166-167`
- What is wrong: The collector polls for four replies and waits another 300 ms before counting (policy T: assert absence only after a drain barrier).
- Scenario: A fifth delayed reply arrives after the snapshot.
- Consequence: It escapes detection.

Sources: project-rules:row4
Cleanup: no

## B-123: Reconnect test uses a 100 ms settling sleep

- Location: `test_hostile.py:292`
- What is wrong: The test sleeps hoping the upstream close has arrived, without observing EOF (policy T: no settling wait).
- Scenario: Delayed FIN.
- Consequence: The second query exercises a different connection state.

Sources: project-rules:row5
Cleanup: no

## B-124: Timeout semantics are tested with real 50-300 ms deadlines

- Location: `test_connection_limits.py:253,363; test_frontend_e2e.py:459; test_hostile.py:155,210,363`
- What is wrong: Idle, handshake, drain and UDP timeouts are exercised by letting real deadlines expire (policy T: controlled clocks/events).
- Scenario: Scheduler delay reorders competing events.
- Consequence: Real waits and order-dependent results.

Sources: project-rules:row7
Cleanup: no

## B-125: Two-client concurrency test does not establish overlap

- Location: `test_integration_unbound.py:218-219, :453-464 (frontend_helpers.py:157)`
- What is wrong: Both requests are sent and the authoritative reply is delayed 300 ms; the test never observes two proxy queries outstanding before releasing the first.
- Scenario: The second request arrives late, or the proxy is globally serialized.
- Consequence: Answer and log assertions pass with serial service, so isolation during overlap is unproven. To settle: observe a second outstanding upstream request before releasing the first, for two distinct uncached names.

Sources: concurrency:20, project-rules:row2, test-honesty:row32, test-soundness:row13
Cleanup: no

## B-126: No-module overload test: any warning counts as "dropped"

- Location: `test_no_module.py:203-204`
- What is wrong: Every warning sets the event, including an upstream-timeout warning; replies are snapshotted while a response may still be queued, then the frontend stops.
- Scenario: Admission broken: the first timed-out query wakes the assertion before the queued reply reaches the collector.
- Consequence: False pass; the barrier does not identify the event it observes.

Sources: concurrency:24, test-soundness:row9
Cleanup: no

## B-127: Stalled-handshake cap test infers slot acquisition from a plain connect

- Location: `test_connection_limits.py:343`
- What is wrong: Opening a plain client socket does not acknowledge the server's acquisition of a TLS slot; the later TLS attempt infers which handler got there first.
- Scenario: Scheduling reorders the handlers.
- Consequence: Racy result; other cap tests establish occupancy via an answer or handler completion.

Sources: concurrency:25
Cleanup: no

## B-128: Root-run test imports code from a world-writable directory

- Location: `test_privilege_drop.py:183 (root parameter at :207)`
- What is wrong: The fixture makes the temporary module directory world-writable, then copies and chmods modules there; one parametrization runs the child as root.
- Scenario: On a shared test host another local account replaces a module before the child imports it.
- Consequence: Arbitrary code runs as root on the runner. Fix: private directory, access granted only to the chosen test account.

Sources: concurrency:26, external-contracts:row3, failure-paths:row36, local-logic:3, security:row1, sibling-parity:row24, test-soundness:row8
Cleanup: no

## B-129: Fixture teardown joins threads without a deadline

- Location: `test_integration_unbound.py:137 (frontend_helpers.py:165)`
- What is wrong: Module-scoped teardown joins the log thread, and the authoritative responder joins its thread and timers, with no deadline; the function-scoped alarm does not cover module finalization.
- Scenario: A blocked reader or responder.
- Consequence: CI teardown stalls.

Sources: concurrency:27
Cleanup: no

## B-130: Concurrent exchange helpers acquire transports before the cleanup guard

- Location: `frontend_helpers.py:280-282 (TCP helper :297-301)`
- What is wrong: Both the UDP and TCP concurrent helpers build all clients before entering try/finally.
- Scenario: A later bind/connect fails.
- Consequence: Earlier transports/writers are left to garbage collection and can contaminate later tests.
- Also touched by: failure-paths:row33 and resources:row4 also name FakeProxyUpstream (next entry).

Sources: concurrency:33, failure-paths:row33, local-logic:11, resources:row4, test-soundness:row22
Cleanup: no

## B-131: FakeProxyUpstream.__aenter__ starts TCP before UDP with no rollback

- Location: `frontend_helpers.py:191-194`
- What is wrong: If UDP creation fails, `__aexit__` never runs.
- Scenario: UDP already owns the chosen numeric port.
- Consequence: The TCP server stays open; otherwise valid tests fail.

Sources: local-logic:9, test-soundness:row21
Cleanup: no

## B-132: conftest prepends the proxy directory to sys.path for the whole session

- Location: `conftest.py:17`
- What is wrong: Collection prepends the product directory and never removes it.
- Scenario: Unrelated tests import a generic top-level module name later, even when no DNS test runs.
- Consequence: They can resolve a different module, depending on collection order.

Sources: concurrency:34, state-consistency:row4, test-soundness:row26
Cleanup: no

## B-133: Fixture ordering between input preparation and `booted` is not established

- Location: `conftest.py:60 (also :73, :86)`
- What is wrong: SafeSearch, group-policy/bypass and forwarding setup are sibling dependencies of `booted`; nothing in the fixture graph orders them.
- Scenario: pytest sets up `booted` first.
- Consequence: The module reads the base ini and caches the wrong settings.

Sources: external-contracts:row10, local-logic:13
Cleanup: no

## B-134: Absolute Unix socket path in tests can exceed the kernel limit

- Location: `test_upstream_observer.py:87-88`
- What is wrong: Several tests bind an absolute pytest temporary pathname; the deployed program uses a short relative name after chdir. Also affects the absolute observer path in integration tests.
- Scenario: Long CI workspace, `--basetemp`, TMPDIR, username or worker path.
- Consequence: AF_UNIX bind fails before the observer is exercised.

Sources: external-contracts:row1, test-soundness:row1
Cleanup: no

## B-135: Interpreter probe sets only the user

- Location: `test_privilege_drop.py:167`
- What is wrong: The probe keeps the runner's primary and supplementary groups while the daemon resets both; it never checks the candidate's Python minor.
- Scenario: An interpreter or library tree readable only via the runner's groups.
- Consequence: The probe selects an interpreter the daemon cannot read after dropping privileges.

Sources: external-contracts:row4
Cleanup: no

## B-136: Integration fixture assumes the Docker daemon is on the test host

- Location: `test_integration_unbound.py:190`
- What is wrong: The fake authority and generated files live on the test process's host; host networking and bind mounts use the daemon's host.
- Scenario: A reachable remote Docker daemon.
- Consequence: It cannot reach the authority on its loopback or mount the config by pathname.

Sources: external-contracts:row7
Cleanup: no

## B-137: conftest boot leaks the shim if recording setup fails

- Location: `conftest.py:45`
- What is wrong: Recording setup after boot is outside the yield guard.
- Scenario: Recording setup raises.
- Consequence: Shutdown is never called; later tests inherit the installed shim and live workers.

Sources: failure-paths:row38
Cleanup: no

## B-138: Tests boot the real module, which touches host-absolute log paths

- Location: `conftest.py:44-46 (pfb_unbound.py:1599-1623)`
- What is wrong: Real `init_standard` runs before the log recorder is installed; it opens host-absolute log paths and may rename unwritable logs. The temporary module directory does not isolate them. Quiet-boot wrappers and child boots share the exposure.
- Scenario: Tests run where those paths exist.
- Consequence: Real logging state on the host changes.

Sources: internal-interactions:28, test-soundness:row25
Cleanup: no

## B-139: New no-module privilege test skips are missing from the skip allowlist

- Location: `test_privilege_drop.py:254 (tests/skip-allowlist.txt:80-81)`
- What is wrong: On a non-root runner both parameter values of the new no-module test skip; the allowlist names only the other privilege test's two values.
- Scenario: Normal non-root CI job.
- Consequence: The exact-ID gate (scripts/check_skip_allowlist.py:191, .github/workflows/test.yml:168) reports two unexpected skips even when pytest succeeds.

Sources: internal-interactions:1, test-soundness:row5
Cleanup: no

## B-140: No-retention test samples only top-level container lengths with one repeated qstate

- Location: `test_unbound_shim.py:106-108`
- What is wrong: The oracle inspects lengths of top-level lists, dicts and sets and repeats one qstate.
- Scenario: A nested container grows, or state is keyed on distinct queries.
- Consequence: The retention regression passes; an always-on daemon could accumulate memory.

Sources: local-logic:1, test-honesty:row38
Cleanup: no

## B-141: EDE test decoder does not check option length

- Location: `test_integration_unbound.py:645`
- What is wrong: The decoder consumes the info code without checking the option length or remaining bytes.
- Scenario: A short EDE option.
- Consequence: `struct.error`, or bytes borrowed from the next option: misleading test result.

Sources: local-logic:5
Cleanup: no

## B-142: FakeProxyUpstream(silent=True) silences UDP only

- Location: `frontend_helpers.py:203-210`
- What is wrong: The stream handler answers and writes a frame unconditionally.
- Scenario: A future TCP/DoT timeout test reuses the fixture.
- Consequence: It exercises a healthy upstream instead.

Sources: local-logic:10, sibling-parity:row23
Cleanup: no

## B-143: LogTail pump does not signal premature EOF

- Location: `test_integration_unbound.py:128`
- What is wrong: If `docker logs` exits before the expected line, the pump leaves its loop without recording EOF or notifying the condition (policy T).
- Scenario: Container dies early.
- Consequence: Both Docker suites wait out the watchdog for a line that cannot arrive.

Sources: project-rules:row1
Cleanup: no

## B-144: In-process serve tests await only readiness, not the serve task

- Location: `test_privilege_drop.py:100, test_frontend_e2e.py:495, test_dot.py:247`
- What is wrong: Each starts `serve` as a task and awaits readiness only; test_listen_errors.py:74 already races both outcomes.
- Scenario: Immediate startup exception.
- Consequence: The test waits the whole readiness timeout before inspecting the failed task.

Sources: project-rules:row6
Cleanup: no

## B-145: Observer module lacks the future import and type hints

- Location: `pfb_upstream_observer.py:23,47`
- What is wrong: No `from __future__ import annotations` and no annotations on the five new callbacks (.agents/context/lang-python.md:5-6); the injection stub already declares the registration API.
- Scenario: Type checking or review.
- Consequence: Callback contracts are undocumented; project rule broken.

Sources: project-rules:row10
Cleanup: no

## B-146: PROXYv2 length loop checks two hardcoded fixtures

- Location: `test_proxyv2.py:37-38`
- What is wrong: Part of the length check loops over two immutable expected vectors (testing.md:17: tests must validate code).
- Scenario: Any product change.
- Consequence: Those comparisons cannot fail. Whole-header golden tests cover both families, so it is a redundant oracle, not a coverage gap.

Sources: project-rules:row14, test-honesty:row31
Cleanup: no

## B-147: LogTail retains every line and rescans the suffix on each wakeup

- Location: `test_integration_unbound.py:120`
- What is wrong: All lines are kept for the fixture lifetime; `wait_for` slices and scans the accumulated suffix per wakeup; `close` joins the reader but leaves the stdout pipe referenced by Popen.
- Scenario: Noisy resolver.
- Consequence: Memory per line and repeated scan time until the deadline.

Sources: resources:row2
Cleanup: no

## B-148: FakeAuthoritative keeps every Timer until the fixture closes

- Location: `frontend_helpers.py:158`
- What is wrong: Each delayed response creates a thread and its Timer is retained in a list.
- Scenario: Many delayed responses in a module-scoped fixture.
- Consequence: Completed timers accumulate; cleanup iterates every timer ever scheduled.

Sources: resources:row5
Cleanup: no

## B-149: Exception in the fake authoritative reply builder kills its thread

- Location: `frontend_helpers.py:155`
- What is wrong: An exception while building a reply terminates the daemon thread.
- Scenario: One bad query in a module-scoped resolver fixture.
- Consequence: That test sees an unanswered query; later tests lose their upstream; the cause is reported apart from the affected assertion.

Sources: test-soundness:row23
Cleanup: no

## B-150: Root-run fixture under umask 077 leaves policy files unreadable to the dropped user

- Location: `test_privilege_drop.py:187`
- What is wrong: The helper chmods only the outer directory and two Python files; the raw-feed directory, manifest, feed and INI stay private to root.
- Scenario: Runner umask 077, `nobody` case.
- Consequence: The child cannot read the policy; a failed block does not diagnose privilege dropping.

Sources: test-soundness:row6
Cleanup: no

## B-151: Manually allocated module directory leaks on early fixture failure

- Location: `test_privilege_drop.py:211`
- What is wrong: The directory exists before free-port selection, Popen and watchdog startup, outside the cleanup; `ignore_errors` hides removal failures.
- Scenario: Any of those steps fails.
- Consequence: `rmtree` is bypassed.

Sources: test-soundness:row7
Cleanup: no

## B-152: Listen-error test assumes a documentation address is unbindable

- Location: `test_listen_errors.py:103`
- What is wrong: A Linux runner with nonlocal bind enabled, or with that address configured, accepts it.
- Scenario: `net.ipv4.ip_nonlocal_bind=1`.
- Consequence: Address/error assertions fail or the test waits for a server expected to exit.

Sources: test-soundness:row10
Cleanup: no

## B-153: Tests mutate the global AUTHORITATIVE dict without cleanup

- Location: `test_integration_unbound.py:463`
- What is wrong: Entries are added by reference and never removed.
- Scenario: Later authorities in the same worker.
- Consequence: They inherit the old zone and the dict grows; UUID names limit current collisions.

Sources: test-soundness:row14
Cleanup: no

## B-154: Idle-slot cap test allows only 200 ms before the next client connects

- Location: `test_connection_limits.py:255`
- What is wrong: The idle client holds its slot for 200 ms.
- Scenario: A pause before the second accept.
- Consequence: The slot frees and the over-cap assertion fails although timeout and cap both work.

Sources: test-soundness:row17
Cleanup: no

## B-155: Handshake probe classifies every SSL error as a cap refusal

- Location: `test_connection_limits.py:128 (stalled-handshake test at :338)`
- What is wrong: Certificate-verification failure or protocol mismatch returns the same expected string; no successful-handshake control on that listener.
- Scenario: Broken client TLS setup.
- Consequence: False pass.

Sources: test-soundness:row18
Cleanup: no

## B-156: Replacement client's writer is never closed

- Location: `test_connection_limits.py:263`
- What is wrong: The writer passed to `_ask` has no owner that closes it; the handshake-timeout test repeats the pattern.
- Scenario: Normal run.
- Consequence: Teardown depends on reclamation; possible unclosed-writer warning.

Sources: test-soundness:row19
Cleanup: no

## B-157: Test gap: observer sender's non-blocking mode is unpinned

- Location: `pfb_upstream_observer.py:51 (test_upstream_observer.py:122)`
- What is wrong: Absent/stale-listener tests fail the send immediately and the live receiver drains; removing `setblocking(False)` changes neither.
- Scenario: Mutation: drop `setblocking(False)`.
- Consequence: With a full receiver queue the callback could stall an Unbound worker, undetected.

Sources: test-honesty:row1
Cleanup: no

## B-158: Test gap: observer sender socket creation failure is unexercised

- Location: `pfb_upstream_observer.py:52`
- What is wrong: The sender fixture always supplies a working socket; proxy-side creation failure is a different branch.
- Scenario: Socket allocation fails in the sender.
- Consequence: Could stop Unbound initialization instead of disabling telemetry, undetected.

Sources: test-honesty:row2
Cleanup: no

## B-159: Test gap: observer registration-failure warning is unpinned

- Location: `pfb_upstream_observer.py:55`
- What is wrong: The fixture registrar always succeeds.
- Scenario: Mutation: remove the warning.
- Consequence: An operator loses upstream-block reporting silently; tests stay green.

Sources: test-honesty:row3
Cleanup: no

## B-160: Test gap: sender's malformed-response warning latch is unpinned

- Location: `pfb_upstream_observer.py:96`
- What is wrong: The malformed-response test invokes the sender once; the repeated-malformation test exercises the receiver's separate latch.
- Scenario: Mutation: remove the sender latch.
- Consequence: Persistent callback errors could fill the resolver log.

Sources: test-honesty:row4
Cleanup: no

## B-161: Test gap: observer deinit close is unpinned

- Location: `pfb_upstream_observer.py:61`
- What is wrong: The fixture closes the socket itself after yielding.
- Scenario: Mutation: omit close from deinit.
- Consequence: Descriptor retained until collection; test passes.

Sources: test-honesty:row5
Cleanup: no

## B-162: Test gap: production chdir in install is unpinned

- Location: `test_unbound_shim.py:329`
- What is wrong: The install test changes to the target directory before calling install.
- Scenario: Mutation: remove the production chdir.
- Consequence: CWD assertion still holds; a process started elsewhere reads the wrong relative INI. Process and appliance tests cover the consequence more broadly.

Sources: test-honesty:row8
Cleanup: no

## B-163: Test gap: rejected replacement must keep the existing return_msg

- Location: `test_unbound_shim.py:250`
- What is wrong: The invalid-record test starts with `return_msg` None.
- Scenario: Mutation: clear the existing answer before rejecting.
- Consequence: Passes; the module would lose its prior answer.

Sources: test-honesty:row9
Cleanup: no

## B-164: Test gap: all five registrations use the same callback

- Location: `test_unbound_shim.py:97`
- What is wrong: Swapping the cache and local registrars leaves the dictionary equal to expected.
- Scenario: Mutation: swap registrars.
- Consequence: A consumer dispatching those kinds would call the wrong callback.

Sources: test-honesty:row10
Cleanup: no

## B-165: Test gap: minimum-TTL selection is unpinned

- Location: `unbound_shim.py:227`
- What is wrong: The TTL assertion uses one RR and the signature example has equal TTLs.
- Scenario: Mutation: take the first TTL instead of the minimum.
- Consequence: Passes; pfb_unbound.py:2750 reads `rep.ttl`, so mixed-TTL answers report wrong lifetimes.

Sources: test-honesty:row11
Cleanup: no

## B-166: Test gap: RRSIG assertion checks counts only

- Location: `test_unbound_shim.py:302`
- What is wrong: It verifies two buffer entries and counts.
- Scenario: Mutation: substitute ordinary RR data for the signature, or misorder when another member follows a signature.
- Consequence: Counts hold; consumers indexing ordinary RRs first decode the wrong bytes.

Sources: test-honesty:row12
Cleanup: no

## B-167: Test gap: uninstall restoration of a pre-existing sys.modules entry (local oracle)

- Location: `test_unbound_shim.py:340`
- What is wrong: Uninstall is checked against identity of the newly loaded module.
- Scenario: Mutation: remove a pre-existing entry instead of restoring it.
- Consequence: Passes here; test_frontend_e2e.py:504 does check restoration against the original object. Local oracle weakness only.

Sources: test-honesty:row13
Cleanup: no

## B-168: Test gap: chase transaction-ID freshness is unobserved

- Location: `test_safesearch.py:151`
- What is wrong: The fresh-recursive-query test inspects flags, name, class and OPT, never the ID generator.
- Scenario: Mutation: constant chase ID.
- Consequence: Ships undetected. A recording deterministic ID source would distinguish allocation from reuse.

Sources: test-honesty:row14
Cleanup: no

## B-169: Test gap: base64 whitespace normalization is unpinned

- Location: `pfsense_dot.py:41`
- What is wrong: Settings fixtures supply compact base64.
- Scenario: Mutation: remove whitespace normalization.
- Consequence: DoT is disabled for a valid line-wrapped certificate or key while chain tests pass.

Sources: test-honesty:row15
Cleanup: no

## B-170: Test gap: MAX_REPORT_OPTIONS value is unpinned

- Location: `pfb_dns_proxy.py:95`
- What is wrong: Accepted and rejected counts are both built from the constant.
- Scenario: Mutation: lower it from eight to seven.
- Consequence: Still one success and one rejection; legitimate eighth-option reports are lost.

Sources: test-honesty:row16
Cleanup: no

## B-171: Test gap: MAX_REPORT_OPTION_HEX value is unpinned

- Location: `pfb_dns_proxy.py:96`
- What is wrong: The option-length tests build their payload relative to the constant.
- Scenario: Mutation: halve it.
- Consequence: Both boundaries pass while previously accepted block reports disappear.

Sources: test-honesty:row17
Cleanup: no

## B-172: Test gap: default UDP in-flight limit (512) is unpinned

- Location: `pfb_dns_proxy.py:89`
- What is wrong: Overload tests inject a small limit.
- Scenario: Mutation: lower the default.
- Consequence: Legitimate concurrent queries dropped in deployment; tests identical.

Sources: test-honesty:row18
Cleanup: no

## B-173: Test gap: default TCP/DoT cap (128) is unpinned

- Location: `pfb_dns_proxy.py:90`
- What is wrong: Overload tests inject the cap.
- Scenario: Mutation: much smaller default.
- Consequence: Legitimate clients turned away; small-cap tests identical.

Sources: test-honesty:row19
Cleanup: no

## B-174: Test gap: TCP message-body read deadline is unpinned

- Location: `pfb_dns_proxy.py:540`
- What is wrong: The idle client sends nothing, exercising only the two-byte length deadline; the body is a separate timed read.
- Scenario: Mutation: remove the body deadline.
- Consequence: A client stalled mid-frame holds a slot indefinitely; test passes.

Sources: test-honesty:row20
Cleanup: no

## B-175: Test gap: fresh-connection no-retry guard is unpinned

- Location: `pfb_dns_proxy.py:657`
- What is wrong: The stale-connection test succeeds on its first replacement connection.
- Scenario: Mutation: remove the fresh-connection failure guard.
- Consequence: A failing initial request repeats; client waits an extra timeout; test passes.

Sources: test-honesty:row21
Cleanup: no

## B-176: Test gap: default --timeout is unasserted

- Location: `pfb_dns_proxy.py:678`
- What is wrong: The CLI-default assertion omits timeout; many frontends inject their own.
- Scenario: Mutation: raise the default.
- Consequence: Longer client waits and occupied slots, undetected.

Sources: test-honesty:row22
Cleanup: no

## B-177: Test gap: CD bit in generated error replies

- Location: `pfb_dns_proxy.py:252`
- What is wrong: Error tests check ID, question or rcode and sometimes RD, with CD clear in the input.
- Scenario: Mutation: drop CD from the error builder.
- Consequence: Green; CD clients get a different header.

Sources: test-honesty:row23
Cleanup: no

## B-178: Test gap: CD bit in local answers

- Location: `pfb_dns_proxy.py:258`
- What is wrong: The local-answer test checks RD, mixed case and OPT; it does not send CD.
- Scenario: Mutation: drop CD from the local-answer path.
- Consequence: Passes even if the error builder is correct.

Sources: test-honesty:row24
Cleanup: no

## B-179: Test gap: record-count limit sums are tested via additional only

- Location: `pfb_dns_proxy.py:339`
- What is wrong: The 8/9 boundary test puts all records in additional.
- Scenario: Mutation: remove answer or authority counts from the sum.
- Consequence: A request over the combined limit reaches full parsing; split-section tests should hit each term.

Sources: test-honesty:row25
Cleanup: no

## B-180: Test gap: init_standard returning False is unexercised

- Location: `pfb_dns_proxy.py:121`
- What is wrong: Normal boot and an import exception are covered; a false return is not.
- Scenario: Mutation: ignore a failed initializer.
- Consequence: A DNS listener is advertised before filtering is ready.

Sources: test-honesty:row26
Cleanup: no

## B-181: Test gap: unexpected exception in a spawned query task reaching the error logger

- Location: `pfb_dns_proxy.py:467`
- What is wrong: Tests induce handled errors only.
- Scenario: Mutation: drop the task-failure logging.
- Consequence: A client timeout with no diagnostic.

Sources: test-honesty:row27
Cleanup: no

## B-182: Test gap: truncated-pointer test is rejected by an earlier check

- Location: `dnswire.py:216 (section-size check at :269)`
- What is wrong: `test_truncated_pointer_is_rejected` supplies one byte after a one-question header; the minimum section-size check rejects it before any name is read.
- Scenario: Mutation: remove the truncated-pointer check.
- Consequence: Passes for the wrong reason.

Sources: test-honesty:row28
Cleanup: no

## B-183: Test gap: compressed-RDATA expansion for NS, MD, MF, MB, MG, MR, PTR, MINFO

- Location: `dnswire.py:62`
- What is wrong: Hand-built tests cover CNAME, MX and SOA only; each of the eight other dispatch entries is independently mutable.
- Scenario: Mutation: drop one layout entry.
- Consequence: Message-relative pointers reach the module in RDATA.

Sources: test-honesty:row29
Cleanup: no

## B-184: Test gap: exact 127-hop boundary

- Location: `dnswire.py:224`
- What is wrong: Pointer chains of 100 and 200 are tested.
- Scenario: Mutation: threshold anywhere between 100 and 127.
- Consequence: A previously accepted response is rejected (SERVFAIL), undetected.

Sources: test-honesty:row30
Cleanup: no

## B-185: Test gap: stalled-write test passes without drain

- Location: `test_hostile.py:215`
- What is wrong: The test makes drain sleep, sees some reply bytes, then waits for EOF.
- Scenario: Mutation: remove drain; the reply is still sent and the next read closes on the same shortened idle timeout.
- Consequence: Both paths give EOF; write backpressure enforcement is unpinned.

Sources: test-honesty:row33
Cleanup: no

## B-186: Test gap: wrong-ID test does not check when SERVFAIL arrives

- Location: `test_hostile.py:397`
- What is wrong: The wrong-ID-only test checks SERVFAIL but not its timing; the mixed-datagram test covers a valid reply in the same burst only.
- Scenario: Mutation: fail immediately on an unmatched ID.
- Consequence: Same result; a valid reply arriving later within the timeout is uncovered.

Sources: test-honesty:row34
Cleanup: no

## B-187: Test gap: multi-string TXT

- Location: `dnswire.py:343`
- What is wrong: Text converter tests use single-string TXT records.
- Scenario: Mutation: return only the first string.
- Consequence: Multi-string TXT responses truncated, undetected.

Sources: test-honesty:row35
Cleanup: no

## B-188: Test gap: escaped-octet name encoding direction

- Location: `dnswire.py:166`
- What is wrong: The escape round-trip decodes a nonprintable octet to decimal presentation but never encodes it back.
- Scenario: Mutation in the presentation-to-wire direction.
- Consequence: A name with an escaped octet could change while the round-trip test stays green.

Sources: test-honesty:row36
Cleanup: no

## B-189: Test gap: SOA counter range check

- Location: `dnswire.py:352`
- What is wrong: Invalid SOA tests cover only the wrong token count.
- Scenario: Mutation: remove the uint32 check; a negative or oversized counter raises `struct.error`.
- Consequence: `set_return_msg` catches `ValueError` only, so a failed replacement raises to its caller.

Sources: test-honesty:row37
Cleanup: no

## B-190: Duplicate quiet_boot fixture

- Location: `test_upstream_observer.py:377 (first at :51)`
- What is wrong: The listener-error suite defines the same 13-line fixture twice.
- Scenario: n/a (static).
- Consequence: Duplication; move one copy to conftest.

Sources: cleanup:row1
Cleanup: yes

## B-191: Duplicate Docker image setup in both Docker suites

- Location: `test_unbound_clause_shape.py:83 (test_integration_unbound.py:173)`
- What is wrong: Both probe the daemon, inspect the same tag and conditionally build the same image.
- Scenario: n/a.
- Consequence: Share the eight-line setup, keeping the different network namespaces.

Sources: cleanup:row2
Cleanup: yes

## B-192: Duplicate answer projection helper

- Location: `test_safesearch.py:105 (test_frontend_e2e.py:54)`
- What is wrong: Identical projection; the integration helper parses wire bytes then makes the same projection.
- Scenario: n/a.
- Consequence: Keep one projection; keep parsing at the wire boundary.

Sources: cleanup:row3
Cleanup: yes

## B-193: Duplicate _Collector datagram protocol

- Location: `test_no_module.py:62 (test_hostile.py:138)`
- What is wrong: Same six-line class in both overload tests.
- Scenario: n/a.
- Consequence: Share one.

Sources: cleanup:row4
Cleanup: yes

## B-194: Duplicate _framed helper

- Location: `test_no_module.py:58 (test_connection_limits.py:83)`
- What is wrong: Same length-prefix helper.
- Scenario: n/a.
- Consequence: Share one.

Sources: cleanup:row5
Cleanup: yes

## B-195: _free_port duplicates dot_helpers.free_port

- Location: `test_integration_unbound.py:149`
- What is wrong: Byte-for-byte duplicate with the same loopback/TCP semantics.
- Scenario: n/a.
- Consequence: Delete four lines and import the helper.

Sources: cleanup:row6
Cleanup: yes

## B-196: Duplicate DNS header builder

- Location: `test_hostile.py:41 (test_dnswire.py:15)`
- What is wrong: Both pack the same six header fields with different default flags.
- Scenario: n/a.
- Consequence: One builder with explicit flags.

Sources: cleanup:row7
Cleanup: yes

## B-197: FakeAuthoritative delay constructor option is unused

- Location: `frontend_helpers.py:135`
- What is wrong: The single construction site never passes `delay`; `slow_authoritative` sets the attribute.
- Scenario: n/a.
- Consequence: Keep the attribute, drop the constructor option.

Sources: cleanup:row8
Cleanup: yes

## B-198: LogFeed.wait_for returns an unused snapshot and passes an ignored argument

- Location: `frontend_constants.py:69`
- What is wrong: Both users discard the full-list snapshot, ignore the predicate argument and never vary the timeout.
- Scenario: n/a.
- Consequence: Return None, take a zero-argument predicate, avoid copying every row.

Sources: cleanup:row9
Cleanup: yes

## B-199: Certificate generator name argument is unused

- Location: `dot_helpers.py:29`
- What is wrong: Every caller uses the default basename.
- Scenario: n/a.
- Consequence: Remove the argument; keep the passphrase variation.

Sources: cleanup:row10
Cleanup: yes

## B-200: RRSetData stores per-record TTLs, signature payloads and counts nobody reads

- Location: `unbound_shim.py:129`
- What is wrong: The module reads RR data only through count (reads stop before appended signatures) and reads `rep.ttl` separately.
- Scenario: n/a.
- Consequence: Remove per-record TTL storage, signature payload copying and the signature counter, keeping grouping and minimum TTL.

Sources: cleanup:row11
Cleanup: yes

## B-201: Unread reply_info fields

- Location: `unbound_shim.py:159`
- What is wrong: No production reader uses `ns_numrrsets`, `ar_numrrsets`, `rrset_count` or `authoritative`; the module reads `an_numrrsets` and indexes rrsets.
- Scenario: n/a.
- Consequence: Remove the four fields/properties, per-section counts and the duplicated AA assignment.

Sources: cleanup:row12
Cleanup: yes

## B-202: query_info.qname and qclass_str used only by the shim test

- Location: `unbound_shim.py:174`
- What is wrong: The shipped consumer reads `qname_str`, `qname_list`, `qtype_str` and numeric fields.
- Scenario: n/a.
- Consequence: Remove two computed properties.

Sources: cleanup:row13
Cleanup: yes

## B-203: DNSMessage.default_ttl and .question are populated but never read

- Location: `unbound_shim.py:260`
- What is wrong: The shipped module passes four arguments and appends complete records with their own TTLs.
- Scenario: n/a.
- Consequence: Remove a parameter, two assignments and an empty list per replacement.
- Also touched by: external-contracts:row14 / local-logic:18 report the same fields as a native-contract gap (separate entry) and would want them honoured, not removed.

Sources: cleanup:row14
Cleanup: yes

## B-204: ExtState allocates 16 slots; only module id zero is used

- Location: `unbound_shim.py:308`
- What is wrong: The proxy uses module ID zero for every operation.
- Scenario: n/a.
- Consequence: A single-element list meets the contract; remove a class and constant.

Sources: cleanup:row15
Cleanup: yes

## B-205: module_env.cfg and .worker have no reader

- Location: `unbound_shim.py:319`
- What is wrong: Init passes env to registration; the registrar ignores it.
- Scenario: n/a.
- Consequence: Keep the env object, remove two attributes.

Sources: cleanup:row16
Cleanup: yes

## B-206: module_qstate client_port and query_flags parameters are unread

- Location: `unbound_shim.py:327`
- What is wrong: Both production constructions pass `client_port=0`; `query_flags` is copied into qstate but never read (the distinct `DNSMessage.query_flags` is). Default `no_cache_store` and initial `rep.security` have no runtime reader either.
- Scenario: n/a.
- Consequence: Drop the port and qstate query-flags parameters and fields.
- Also touched by: local-logic:35 / sibling-parity:row30 report port zero as a parity loss (separate entry).

Sources: cleanup:row17
Cleanup: yes

## B-207: Cache and local-reply callables are retained but never dispatched

- Location: `unbound_shim.py:104`
- What is wrong: The module must register them at boot, but the proxy never dispatches either kind.
- Scenario: n/a.
- Consequence: Keep the success-returning registration entry points, drop the two retained callables.
- Also touched by: internal-interactions:6 / sibling-parity:row21 report the missing dispatch as a behaviour difference (separate entry).

Sources: cleanup:row18
Cleanup: yes

## B-208: Flag conversion and builtin exports wider than the module uses

- Location: `unbound_shim.py:43`
- What is wrong: The module builds messages with QR, RA and RD only; AA is set only by shim tests; TC/CD/AD are never supplied in production. `MODULE_WAIT_SUBQUERY` and several security constants are imported only under TYPE_CHECKING or exposed solely by the shim.
- Scenario: n/a.
- Consequence: Shrink the conversion to supplied flags and prune unconsumed exports; keep wire flags used on real packets.

Sources: cleanup:row19
Cleanup: yes

## B-209: Builtins/sys.modules snapshot-restore serves only repeated in-process installs

- Location: `unbound_shim.py:437`
- What is wrong: Production boots one module per process; `_Saved` serves repeated installs and pytest's preinstalled stub (tests/conftest.py:18).
- Scenario: n/a.
- Consequence: Setting injected names on the module object before exec could remove the snapshot/restore (about 30 lines). Check runtime companion imports first.

Sources: cleanup:row20
Cleanup: yes

## B-210: Frontend cap constructor arguments are used only by tests

- Location: `pfb_dns_proxy.py:301`
- What is wrong: The service always uses default UDP/TCP caps.
- Scenario: n/a.
- Consequence: Keep enforcement, test with patched constants, remove two arguments and two stored values.

Sources: cleanup:row21
Cleanup: yes

## B-211: serve() stop and on_ready parameters are test-only

- Location: `pfb_dns_proxy.py:710`
- What is wrong: `main` passes neither; one branch skips installing production signal handlers.
- Scenario: n/a.
- Consequence: Move readiness/stop coordination to fixtures or the subprocess harness; keep the listener-address return value.

Sources: cleanup:row22
Cleanup: yes

## B-212: --upstream is parsed twice

- Location: `pfb_dns_proxy.py:690 (again at :744)`
- What is wrong: Parsed for validation, discarded, then parsed identically.
- Scenario: n/a.
- Consequence: Parse once in argument handling.

Sources: cleanup:row23
Cleanup: yes

## B-213: Observer report handling builds a full qstate per report

- Location: `pfb_dns_proxy.py:292`
- What is wrong: Each report builds a complete qstate, DNS message, three empty sections and empty RR sets; the callback reads only qname, qtype, client, options and `response.rep.flags` (pfb_unbound.py:3918).
- Scenario: n/a.
- Consequence: Provide the small shape without `_build_rrsets` or per-query module state.

Sources: cleanup:row24
Cleanup: yes

## B-214: Observer sends every EDNS option although only EDE is classified

- Location: `pfb_upstream_observer.py:89`
- What is wrong: Every option is hex-encoded, sent, decoded and wrapped; the destination filters for EDE (`_parse_ede_options`).
- Scenario: n/a.
- Consequence: Send only EDE options plus flags (for NXRA): smaller datagrams, less parsing.
- Also touched by: This change would also address the whole-report rejection entry.

Sources: cleanup:row25
Cleanup: yes

## B-215: Message.opcode and TYPE_SRV are test-only

- Location: `dnswire.py:119 (TYPE_SRV at :31)`
- What is wrong: Production extracts the opcode before full parse (pfb_dns_proxy.py:338); `TYPE_SRV` is named by one wire test and duplicates the shim's RR number.
- Scenario: n/a.
- Consequence: Remove both.

Sources: cleanup:row26
Cleanup: yes

## B-216: make_opt UDP-size argument is always 1232 in production

- Location: `dnswire.py:123`
- What is wrong: Only a shim test varies it.
- Scenario: n/a.
- Consequence: Use an explicit RR in that fixture and drop the argument, unless size becomes client-dependent.

Sources: cleanup:row27
Cleanup: yes

## B-217: CLI help says "prototype issue #3512" and duplicates the option list

- Location: `pfb_dns_proxy.py:1`
- What is wrong: `--help` identifies the shipped CLI as a prototype; options/defaults are duplicated in the module header and argparse.
- Scenario: n/a.
- Consequence: Keep the operational example and limits; drop the duplicate synopsis; update the description.

Sources: cleanup:row29
Cleanup: yes

## B-218: Duplicate SafeSearch "RESTART_NEXT without referral" case

- Location: `test_safesearch.py:250`
- What is wrong: The e2e suite already checks SERVFAIL for the same condition.
- Scenario: n/a.
- Consequence: Keep the no-chase assertion, drop the duplicate (about ten lines).

Sources: cleanup:row40
Cleanup: yes

## B-219: _build_rrsets collects every TTL for a final min()

- Location: `unbound_shim.py:207`
- What is wrong: A list of all TTLs is built only for `min()`.
- Scenario: n/a.
- Consequence: Track a running minimum.

Sources: cleanup:row41
Cleanup: yes

## B-220: Shim RR numbers duplicate dnswire constants

- Location: `unbound_shim.py:29`
- What is wrong: Several RR numbers repeat codec constants numerically.
- Scenario: n/a.
- Consequence: Alias the codec constants; keep the Unbound names the module needs.

Sources: cleanup:row42
Cleanup: yes

## B-221: Observer socket is created even when forwarding (the only sender) is disabled

- Location: `pfb_dns_proxy.py:748 (pfblockerng.inc:12290)`
- What is wrong: With a module booted but forwarding off, `serve` still creates the observer socket.
- Scenario: n/a.
- Consequence: Gate listener creation on observer configuration, allowing for a supported live change of forwarding.

Sources: cleanup:row43
Cleanup: yes

## B-222: tlsport is converted to int twice

- Location: `pfsense_dot.py:86`
- What is wrong: A valid decimal port is converted twice per read (coding.md: no repeated pure operation on the same input).
- Scenario: n/a.
- Consequence: Redundant work; project rule.

Sources: project-rules:row11
Cleanup: yes

## Counts

Raw candidates read per lens:

- claims-vs-code: 27
- cleanup: 45
- concurrency: 36
- external-contracts: 41
- failure-paths: 41
- internal-interactions: 34
- local-logic: 60
- project-rules: 15
- resources: 29
- security: 16
- sibling-parity: 30
- state-consistency: 29
- test-honesty: 38 (+3 "Outside my lens" bullets = 41)
- test-soundness: 27

Total raw candidates: 471 (468 table rows + 3 outside-lens bullets).
Distinct entries: 222 (B-1 to B-222); 33 marked cleanup.
Coverage check: every raw candidate appears in exactly one `Sources:` line (verified by script: 0 missing, 0 duplicated).
