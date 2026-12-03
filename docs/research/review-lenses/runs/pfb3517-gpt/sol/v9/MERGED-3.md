# Merged findings, run 3

Unqualified Python file names are under `src/usr/local/pkg/pfblockerng/dns_proxy/`. Candidate ids are `<area>:row<N>`, N being the row's position in that area's candidate table. Nothing here is judged or proven.

## R3-1 Local policy answers bypass the Resolver ACL
- `pfb_dns_proxy.py:358`
- Wrong: the module runs before the only call (the forward to Unbound) that can apply the Resolver ACL, and a finished state returns straight to the client. Native Unbound checks the client ACL before running the Python module.
- Scenario: a reachable client in a denied or refused subnet queries a DNSBL-listed, noAAAA or direct SafeSearch name.
- Consequence: the client gets the synthetic answer (and its blocking address), with the associated accounting, instead of refusal or silence. The integration refusal test (`tests/dns_proxy/test_integration_unbound.py:291`) asks only for an allowed, unlisted name, so it covers the forward path alone.
- Sources: runtime:row1, limits:row1, boundaries:row1
- Cleanup: no

## R3-2 An ACL "deny" (silent drop) becomes a SERVFAIL
- `pfb_dns_proxy.py:351-362`
- Wrong: the forwarder returns the same sentinel for policy silence, timeout and transport error, and the proxy turns any upstream silence on an ordinary QUERY into a synthesized SERVFAIL, in hosted and no-module modes.
- Scenario: Unbound drops a query under a deny rule.
- Consequence: the client gets a delayed SERVFAIL where the operator's policy calls for no reply; the proxy holds an upstream slot for the timeout and logs it. The live test covers only refuse, whose reply is relayed.
- Sources: runtime:row2, limits:row2, boundaries:row11
- Cleanup: no

## R3-3 Non-IN questions get IN policy answers
- `pfb_dns_proxy.py:353`
- Wrong: the module checks numeric type and name across RR classes; the SafeSearch, noAAAA and DNSBL constructors emit IN records while `_answer` echoes the original class.
- Scenario: a non-IN question for a policy name.
- Consequence: an IN answer instead of the Resolver's class-specific handling. The class test spies on qstate and uses a canned result.
- Sources: runtime:row3
- Cleanup: no

## R3-4 Synthetic replies ignore EDNS version and duplicate OPT
- `pfb_dns_proxy.py:245`
- Wrong: `_edns_for` picks the first OPT, inspects only DO and ignores the EDNS version.
- Scenario: a policy-hit query with an EDNS version above 0, or with more than one OPT record.
- Consequence: an ordinary version-0 successful answer where RFC 6891 (§6.1.1, §6.1.3) and native Unbound require BADVERS or FORMERR.
- Sources: runtime:row4, boundaries:row5
- Cleanup: no

## R3-5 Unanswered non-QUERY opcodes get no reply and no log
- `pfb_dns_proxy.py:334-352`
- Wrong: the non-QUERY branch returns `forward(wire)` directly, before validation and before either no-reply handler. The module docstring (lines 25-28) says a forwarded query that gets silence receives SERVFAIL.
- Scenario: Unbound stays silent for a non-QUERY opcode on an otherwise healthy connection (also in a manually selected no-module instance).
- Consequence: no DNS response and no failure log, unlike ordinary queries. The opcode test (`test_frontend_e2e.py:192`) covers only a successful forward.
- Sources: runtime:row5, intent:row6
- Cleanup: no

## R3-6 SafeSearch chase rebuilds the request with RD forced and CD dropped
- `pfb_dns_proxy.py:399`
- Wrong: the chase request hardcodes RD and preserves only DO; CD and all other EDNS options are dropped.
- Scenario: a CD client, or a nonrecursive original question, hits a SafeSearch CNAME rule.
- Consequence: the CD client can reach a different validation result on the chase and receive the baked address instead of resolved target data, while the final response still echoes CD; a nonrecursive question causes a recursive target lookup. Tests check DO but not CD.
- Sources: runtime:row6, boundaries:row9
- Cleanup: no

## R3-7 SafeSearch chase uses a truncated or failed target reply and clears TC
- `pfb_dns_proxy.py:399-401`
- Wrong: the chase takes only the target's answer records, discarding TC, RCODE and authority.
- Scenario: the chase receives a valid truncated UDP reply containing an address; or a malformed chase reply.
- Consequence: the address-presence test can finish and `_answer` clears TC, so the client gets an incomplete chain (or the baked address) with no retry signal. For a malformed chase reply, the exception also skips the baked fallback that handles silence. Tests cover NXDOMAIN, NODATA, SERVFAIL and silence for the chase, not TC.
- Sources: runtime:row7, boundaries:row8
- Cleanup: no

## R3-8 Synthesized UDP replies have no size budget and no TC
- `pfb_dns_proxy.py:243, 584`
- Wrong: locally serialized UDP replies are not checked against the client's EDNS limit or the 512-byte no-EDNS limit. The chase receives up to the proxy's own 1232-byte budget, then a CNAME is added and target RDATA is re-serialized with different compression.
- Scenario: a SafeSearch answer whose target reply is near the limit; a client without EDNS or with a small advertised size.
- Consequence: an oversized datagram goes out without TC; the client can lose the answer with no trigger to retry over TCP (RFC 1035 §4.2.1, RFC 6891 §6.2.3). limits:row19 also names the TCP 16-bit overflow of R3-9.
- Sources: runtime:row8, limits:row19, boundaries:row7
- Cleanup: no

## R3-9 Reply above 65,535 bytes raises at the TCP length pack
- `pfb_dns_proxy.py:399, 545`
- Wrong: a large valid TCP target reply can grow past 65,535 bytes when the original question and extra CNAME are added or name-bearing RDATA is expanded.
- Scenario: SafeSearch chase over TCP with a near-maximum target reply.
- Consequence: the length pack at line 545 raises after the reply callback; the client connection closes without a DNS result.
- Sources: runtime:row9
- Cleanup: no

## R3-10 Extended RCODEs are read as NOERROR
- `pfb_dns_proxy.py:368`
- Wrong: the base RCODE is the low four header bits alone; the OPT extension is not consulted.
- Scenario: upstream returns an extended RCODE such as BADVERS.
- Consequence: the callback sees an apparent NOERROR with no OPT; an unmodified reply still reaches the client with its real error while reply logging records an empty successful answer.
- Sources: runtime:row10
- Cleanup: no

## R3-11 "Unchanged reply" check compares identity and RCODE only
- `pfb_dns_proxy.py:373`
- Wrong: a module that edits reply data or flags in place is treated as not having changed the reply.
- Scenario: a module mutates the reply object in place (latent; the shipped SafeSearch security mutation is primarily a shim field).
- Consequence: the callback reports the edited answer while the client gets the original bytes.
- Sources: runtime:row11
- Cleanup: no

## R3-12 Synthetic replies set RA unconditionally and fire callbacks before serialization
- `pfb_dns_proxy.py:411`
- Wrong: RA is always set on local answers, and reply/stats callbacks run before the reply is serialized and sent.
- Scenario: a nonrecursive-only policy; or a serialization or send failure.
- Consequence: recursion is advertised where it is not offered; callbacks record a result the client never received.
- Sources: runtime:row12
- Cleanup: no

## R3-13 Upstream TCP exchange has no overall deadline
- `pfb_dns_proxy.py:647-652`
- Wrong: `drain()` on the upstream writer has no deadline, and the timeout applies separately to connect, length prefix and body and is renewed on retry.
- Scenario: upstream stops reading and backpressure reaches the asyncio writer; or a slow backend uses each stage's full allowance, plus a retry, plus a SafeSearch chase.
- Consequence: the handler holds a shared TCP/DoT slot indefinitely (response timers never start), or the client waits well beyond the default five seconds. UDP endpoint setup also precedes its reply timer. Reach of the drain stall depends on socket buffering; the slow-reader test covers downstream drain only.
- Sources: runtime:row13, limits:row7, limits:row8, boundaries:row14
- Cleanup: no

## R3-14 Reused upstream connection retries after any failure, replaying the query
- `pfb_dns_proxy.py:633-659`
- Wrong: the retry condition tests only whether the connection existed, not how far the write/read got. The comment says only an idle close is retried.
- Scenario: timeout, EOF or OSError after Unbound already consumed the request, including relayed non-QUERY opcodes.
- Consequence: Unbound processes the request twice (extra work, duplicate query logging, repeated side effects), and an ordinary slow response doubles the wait. The reconnect test closes only after the previous successful reply.
- Sources: runtime:row14, limits:row10, boundaries:row13, intent:row10
- Cleanup: no

## R3-15 Upstream replies are not correlated to the request
- `pfb_dns_proxy.py:604, 654`
- Wrong: UDP validates only the two ID bytes; TCP/DoT forwarding accepts the next frame with no ID, QR or question check.
- Scenario: a misconfigured upstream returns a stale, unrelated or malformed message.
- Consequence: the wrong response is relayed in no-module mode or consumed as MODDONE or SafeSearch target data. TCP connection ownership and connected UDP isolate ordinary traffic. Wrong-ID coverage exercises UDP only (RFC 7766 §7).
- Sources: runtime:row15, limits:row11, boundaries:row12
- Cleanup: no

## R3-16 Client slot is released when close starts, not when the socket is gone
- `pfb_dns_proxy.py:550-552`
- Wrong: cleanup requests a graceful close and immediately returns the slot. TLS shutdown can hold the socket for the CPython shutdown timeout; plain TCP has no application deadline for flushing buffered bytes to a slow reader.
- Scenario: slow readers or slowly closing DoT clients cycle connections.
- Consequence: real open connections and buffers exceed the advertised cap. The slow-reader test stalls a mocked drain after a tiny reply, so it proves only handler exit and EOF with a writable socket.
- Sources: runtime:row16, limits:row5
- Cleanup: no

## R3-17 `stop()` does not wait for or cancel TCP handlers
- `pfb_dns_proxy.py:487-500`
- Wrong: `stop` closes TCP writers and gathers only UDP tasks; TCP handlers are created by asyncio's stream protocol outside the proxy task set, and closing the downstream writer does not cancel a handler's upstream await.
- Scenario: a TCP handler is suspended on its upstream read during shutdown.
- Consequence: the handler can resume after `stop` returns and `shutdown` removed callbacks and builtins, still owning a backend connection. The standalone `asyncio.run` cancels survivors later, after module teardown.
- Sources: runtime:row17, limits:row13
- Cleanup: no

## R3-18 UDP in-flight slot leaks when a task is cancelled before its first step
- `pfb_dns_proxy.py:572`
- Wrong: the counter increments before task creation and is released only inside `_handle`; `_task_done` only removes the task.
- Scenario: `stop` cancels a queued task that never ran, and the Frontend is reused.
- Consequence: a phantom in-flight query permanently reduces capacity.
- Sources: runtime:row18, limits:row14
- Cleanup: no

## R3-19 Wildcard UDP listener loses the real destination address
- `pfb_dns_proxy.py:578`
- Wrong: a wildcard listener puts its bound wildcard address in the PROXYv2 header, and `sendto` leaves reply source selection to the kernel. TCP uses the accepted socket's concrete destination.
- Scenario: CLI wildcard listener on a multihomed host.
- Consequence: wrong destination announced to Unbound, or a reply the client rejects for source mismatch. The generated pfSense service normally passes concrete addresses.
- Sources: runtime:row19, boundaries:row27
- Cleanup: no

## R3-20 Observer socket pathname is handled without ownership checks
- `pfb_dns_proxy.py:444-448`
- Wrong: any socket at the observer path is treated as stale and removed; inspection, removal, bind, chmod and shutdown unlink are separate pathname operations; `stop` unlinks by pathname alone. After a successful bind, a chmod or endpoint-attachment failure closes the descriptor but leaves the pathname.
- Scenario: a second instance shares the directory; or chmod fails after bind.
- Consequence: a live receiver is replaced and the old instance later removes the replacement; a dead path makes an inactive observer endpoint look present. The rc script stops a prior instance first, which reduces overlap. Existing failure coverage uses a pre-existing non-socket; cleanup coverage observes only successful setup.
- Sources: runtime:row20, limits:row15, tests-ui:row31
- Cleanup: no

## R3-21 Observer unlink error in `stop()` skips the rest of shutdown
- `pfb_dns_proxy.py:499`
- Wrong: the unlink happens before task cancellation and only FileNotFoundError is tolerated.
- Scenario: a changed parent permission or replaced path makes unlink raise.
- Consequence: UDP task cancellation and `shutdown(module)` in `serve` (line 762) are skipped; the caller sees the unlink error while module deinit and queued work are left behind.
- Sources: runtime:row21, limits:row12
- Cleanup: no

## R3-22 Partial listener attachment aborts startup and strands prebound sockets
- `pfb_dns_proxy.py:479, 743`
- Wrong: if asyncio transport registration fails partway (including DoT attachment after plain DNS is serving), startup aborts; unattached prebound sockets are outside `Frontend.stop` and are not explicitly closed.
- Scenario: an activation error on a later listener.
- Consequence: plain DNS goes down and the supervisor retries; unadopted sockets are left to object destruction (CLI exit reclaims them).
- Sources: runtime:row22, boundaries:row26
- Cleanup: no

## R3-23 Readiness is published before signal handlers are installed
- `pfb_dns_proxy.py:751-757`
- Wrong: the ready line and readiness callback run before SIGTERM/SIGINT handlers are set.
- Scenario: a stop immediately after the ready line.
- Consequence: the process takes the default exit path without orderly shutdown. Subprocess tests do work between readiness and the signal, so the window is untested.
- Sources: runtime:row23, tests-ui:row30
- Cleanup: no

## R3-24 CLI accepts out-of-range ports and non-finite or non-positive timeouts
- `pfb_dns_proxy.py:673-678`
- Wrong: no range validation on listener ports or the upstream timeout.
- Scenario: a negative or over-65535 port; a timeout of 0, negative, NaN or infinity.
- Consequence: a bad port fails binding with an uncaught OverflowError; a non-positive timeout makes every forward fail though startup succeeds; infinity removes the deadline. Tests around CLI defaults cover normal values only.
- Sources: runtime:row24, limits:row9, tests-ui:row28
- Cleanup: no

## R3-25 DoT setup failures other than `DotConfigError` take plain DNS down
- `pfsense_dot.py:45, 86, 102-109`; `pfb_dns_proxy.py:696-704`
- Wrong: `_dot_setup` catches only `DotConfigError`. Non-ASCII text in a certificate, key or CA base64 field raises plain `ValueError` (only `binascii.Error` is caught); a very long decimal port string fails `int()` at line 86; temporary-directory creation, PEM writes and cleanup raise `OSError` outside the wrapped `load_cert_chain` call.
- Scenario: a certificate field with non-ASCII text; a full or unavailable temporary filesystem.
- Consequence: the proxy exits before binding plain DNS instead of using the documented DoT-only fallback; the supervisor can keep restarting it. Bad-base64 tests (`test_dot.py:94`) use ASCII junk only.
- Sources: runtime:row25, runtime:row26, limits:row23, limits:row24, boundaries:row16, boundaries:row17, intent:row8, tests-ui:row29
- Cleanup: no

## R3-26 Missing CA reference or cycle silently ends the chain
- `pfsense_dot.py:55`
- Wrong: `_ca_chain` stops without error when a referenced CA is missing.
- Scenario: the missing PEM is a needed intermediate and the leaf/key load successfully.
- Consequence: the proxy reports DoT ready while clients fail certificate verification. Tests expect termination with the partial chain.
- Sources: runtime:row27
- Cleanup: no

## R3-27 DoT certificate and port are read once per boot and not refreshed
- `pfb_dns_proxy.py:724`; `pfsense_dot.py:75-87`; `pfblockerng.inc:4034-4040, 4135-4142`
- Wrong: the TLS context and port come from config.xml at launch. `pfb_dns_proxy_ensure_running` compares generated script text, which holds the config path, not those values. The PR body (lines 30, 60) speaks of a "saved DoT certificate and port", but only the DoT on/off choice is in the snapshot.
- Scenario: a certificate renewed under the same refid, or a changed TLS port, followed by a quiet apply.
- Consequence: the old certificate and port persist until a separate restart; native Resolver regeneration would pick up the new values. Which appliance renewal hooks restart the proxy was not traced.
- Sources: runtime:row28, boundaries:row18, intent:row4
- Cleanup: no

## R3-28 Oversized observer reports are lost silently
- `pfb_upstream_observer.py:92`
- Wrong: the producer hex-expands every EDNS option into one Unix datagram with no total-size bound and ignores send errors. One option at the receiver's 8,192-hex-character allowance plus the JSON envelope exceeds the FreeBSD Unix datagram default (8,192 bytes per stable/14 and stable/15 source; the handbook shows 2,048).
- Scenario: a forwarded response carries a large option alongside an EDE block signal.
- Consequence: the report and counter vanish while the DNS answer succeeds; full queues and permanent socket errors disappear the same way. Size-cap tests call the receiver directly, skipping transport. The appliance's effective limit is unverified. boundaries:row19 also names the option-count rejection of R3-29.
- Sources: runtime:row29, limits:row16, boundaries:row19
- Cleanup: no

## R3-29 Receiver rejects a whole report because of unrelated options
- `pfb_dns_proxy.py:277`
- Wrong: the sender emits all EDNS options; the receiver rejects the entire report when option count (over eight) or size limits are exceeded.
- Scenario: a valid block signal accompanied by unrelated options beyond the limits, in a datagram that fits.
- Consequence: the relevant EDE and NXRA facts are discarded; the alert and counter are missing while the DNS answer succeeds.
- Sources: runtime:row30, limits:row17
- Cleanup: no

## R3-30 Observer module leaks its socket on partial init and keeps stale state after deinit
- `pfb_upstream_observer.py:50`
- Wrong: if socket creation succeeds but `setblocking` fails, the module keeps the socket after reporting it has none; registration failure also leaves an open socket until deinit; deinit keeps the closed object and warning latch for a later init.
- Scenario: init failure, or deinit followed by init (latent).
- Consequence: leaked descriptor; stale socket and suppressed warning on re-init.
- Sources: runtime:row31
- Cleanup: no

## R3-31 Compression pointers may target bytes that are not a prior name
- `dnswire.py:222`
- Wrong: pointer bounds check relative position and length, not that the target starts an earlier name occurrence.
- Scenario: a malformed name that structurally decodes from a non-name field.
- Consequence: the local decision path can accept it. Parity with production Unbound's accepted targets is unsettled (RFC 1035).
- Sources: runtime:row32
- Cleanup: no

## R3-32 Opaque RR handling validates extent only
- `dnswire.py:244`
- Wrong: known types such as A, AAAA or OPT with malformed payloads pass as valid.
- Scenario: a query or reply with a malformed known-type record.
- Consequence: it is relayed or becomes shim input; on a local policy hit this can hide an invalid query. Raw relaying preserves the packet where Unbound accepts it.
- Sources: runtime:row33
- Cleanup: no

## R3-33 `name_from_rdata` accepts trailing bytes
- `dnswire.py:195`
- Wrong: it ignores where the name ends, against its single-name contract.
- Scenario: RDATA with bytes after the name (latent; current CNAME builders and parser produce exact encodings).
- Consequence: malformed RDATA accepted as a name.
- Sources: runtime:row34
- Cleanup: no

## R3-34 TXT text is parsed with shell quoting, not DNS master-file rules
- `dnswire.py:341`
- Wrong: DNS decimal escapes and some backslash semantics yield different content.
- Scenario: TXT text using DNS escapes (latent; the shipped caller builds a quoted legacy-control message from fixed templates, reachability unchecked).
- Consequence: wrong TXT content.
- Sources: runtime:row35
- Cleanup: no

## R3-35 Failed `chdir` in shim install leaves globals poisoned
- `unbound_shim.py:449`
- Wrong: `chdir` runs after `_saved`, builtins, `sys.path` and the installed sentinel were modified and before install's rollback scope.
- Scenario: the module directory is missing or inaccessible, and an in-process caller retries.
- Consequence: the retry hits "shim already installed" with injected globals left behind. The CLI exits and the supervisor starts a fresh interpreter. Both install tests pre-chdir into valid directories; the import-failure test exercises a later failure.
- Sources: runtime:row36, limits:row25, boundaries:row25, tests-ui:row32
- Cleanup: no

## R3-36 `uninstall` leaves sibling modules cached and the CWD changed
- `unbound_shim.py:456`
- Wrong: uninstall restores `pfb_unbound` but not its imported sibling modules or the working directory.
- Scenario: a later boot from a different module directory in the same process (latent).
- Consequence: the first directory's regex rules can be used; after a failed import the process runs relative to a removed directory.
- Sources: runtime:row37
- Cleanup: no

## R3-37 RRSIG grouping depends on record order
- `unbound_shim.py:196-227`
- Wrong: a signature is attached to its covered RRset only if that RRset was already seen; the comment says RRSIGs are attached to the set they cover.
- Scenario: a reply where the RRSIG precedes the record it covers.
- Consequence: a separate RRSIG set, inflated answer count and possibly different first-type logging and reply summaries (wire relay keeps the records). `tests/dns_proxy/test_unbound_shim.py:294` supplies covered-record-first order only. How often the appliance's Unbound emits the other order is unverified.
- Sources: runtime:row38, boundaries:row23, intent:row11, tests-ui:row20
- Cleanup: no

## R3-38 `DnsMsg` keeps mutable input lists but derives metadata once
- `unbound_shim.py:242`
- Wrong: rrsets, counts and TTL are built at construction; the section lists stay shared and mutable.
- Scenario: a module mutates the lists later (latent; the current module replaces the message).
- Consequence: wire output changes without the callback metadata changing.
- Sources: runtime:row39
- Cleanup: no

## R3-39 `set_return_msg` diverges from the native API
- `unbound_shim.py:273`
- Wrong: it advertises False for unencodable records but catches only text-conversion errors, so aggregate oversized record data raises `struct.error` during `DnsMsg` construction. The native `question` and `default_ttl` fields are stored but ignored.
- Scenario: a module supplying extra question text, RRs relying on default TTL, or oversized data (latent; the shipped caller passes explicit TTLs and constructor question fields).
- Consequence: a different return message or an exception instead of False.
- Sources: runtime:row40, boundaries:row24
- Cleanup: no

## R3-40 Subprocess helper keeps the startup watchdog armed and leaves stderr undrained
- `tests/dns_proxy/frontend_helpers.py:342`
- Wrong: the startup watchdog stays armed during the yielded exercise, and stderr is not read after readiness.
- Scenario: a long exercise, or enough child logging to fill the pipe.
- Consequence: the child is killed or blocks while the test uses it.
- Sources: runtime:row41
- Cleanup: no

## R3-41 Test ports are probed, released, then bound later
- `tests/dns_proxy/test_integration_unbound.py:149, 183-184`; `tests/dns_proxy/dot_helpers.py:23`
- Wrong: a free port is found by bind-and-close and then handed to Docker's host-networked Unbound (TCP probed, UDP not checked); DoT helpers and the privilege/no-module closed-upstream fixtures use the same pattern.
- Scenario: a concurrent job takes the port in the gap.
- Consequence: intermittent startup failure, or another service standing in for the supposed dead upstream.
- Sources: runtime:row42, boundaries:row30, tests-ui:row24
- Cleanup: no

## R3-42 TCP/DoT admission is one global counter with no per-peer bound
- `pfb_dns_proxy.py:523`
- Wrong: one process-wide counter; the idle deadline bounds only silence.
- Scenario: a single reachable peer opens all slots and keeps them alive with periodic frames.
- Consequence: everyone else loses new TCP and DoT service; the connections and their upstream sockets stay indefinitely.
- Sources: limits:row3
- Cleanup: no

## R3-43 UDP admission is global across sources and covers local answers
- `pfb_dns_proxy.py:567`
- Wrong: one cap for all addresses and sources.
- Scenario: one source sends queries whose upstream responses are delayed.
- Consequence: other users lose DNS replies, including local replies that need no upstream socket.
- Sources: limits:row4
- Cleanup: no

## R3-44 Persistent client connections pin backend connections beyond Unbound's TCP buffer pool
- `pfb_dns_proxy.py:647`
- Wrong: each frontend connection keeps a backend connection across idle gaps; the admission limit is not tied to Unbound's `incoming-num-tcp`.
- Scenario: Unbound has fewer incoming TCP buffers per thread than the proxy admits clients.
- Consequence: later TCP and DoT clients time out or get SERVFAIL while local answers still work. Effective per-thread count on appliance targets is unchecked.
- Sources: limits:row6
- Cleanup: no

## R3-45 Observer callback does synchronous JSON/hex work and hides send failures
- `pfb_upstream_observer.py:84`
- Wrong: conversion runs synchronously on each Unbound callback; send errors are ignored silently.
- Scenario: a burst of upstream responses.
- Consequence: extra work on resolver threads, a full shared observer queue, and lost block records the operator cannot tell from an absence of blocks.
- Sources: limits:row18
- Cleanup: no

## R3-46 Backend replies are expanded synchronously with no record cap
- `dnswire.py:264`
- Wrong: the eight-record restriction applies only to client QUERY parsing; a large backend reply is fully expanded for MODDONE, with repeated traversal of compressed names and RRset insertion shifting a signature suffix.
- Scenario: one large, heavily compressed upstream reply.
- Consequence: unrelated clients and their timers are delayed on the single event loop. Feasible shapes depend on Unbound's reply reconstruction.
- Sources: limits:row20
- Cleanup: no

## R3-47 Every unanswered query logs a synchronous warning
- `pfb_dns_proxy.py:362`
- Wrong: the cap suppresses overflow warnings, but each admitted query with no reply logs a warning naming the question; the shim writes and flushes stderr synchronously to the daemon's proxy log.
- Scenario: repeated upstream trouble.
- Consequence: synchronous work and disk output unbounded by the in-flight cap. Log rotation was not verified.
- Sources: limits:row21
- Cleanup: no

## R3-48 A costly regex match stalls the whole event loop
- `pfb_dns_proxy.py:358`
- Wrong: the module is called synchronously on the shared loop; the matcher measures elapsed time only after the search returns.
- Scenario: a costly configured regex and a matching-pathological name.
- Consequence: all frontend traffic, observer callbacks and timers stall for the duration.
- Sources: limits:row22
- Cleanup: no

## R3-49 Module deinit can outlast the supervisor's five-second kill window
- `pfb_dns_proxy.py:762`
- Wrong: deinit has several sequential joins and queue operations and a logging-listener join with no timer; the service allows five seconds before SIGKILL.
- Scenario: a busy or stuck worker at shutdown.
- Consequence: queued accounting and logging work is lost. Frequency on the appliance is unchecked.
- Sources: limits:row26
- Cleanup: no

## R3-50 Concurrent-client integration test does not force overlap
- `tests/dns_proxy/test_integration_unbound.py:453`
- Wrong: the test relies on a fixed 300 ms authority delay and sequential sends; neither query is held until the second enters resolution, and results are checked after both finish.
- Scenario: a serial schedule on a slow run.
- Consequence: every assertion passes without overlapping policy decisions; coalesced-request behaviour is unpinned. A barrier releasing the first reply only after both requests are admitted, plus Unbound's upstream fetch count, would settle it.
- Sources: limits:row27, tests-ui:row38
- Cleanup: no

## R3-51 Integration fixture teardown waits without deadlines
- `tests/dns_proxy/test_integration_unbound.py:134`
- Wrong: module-scoped teardown waits for the Docker log subprocess and pump thread with no timeout; the function-scoped alarm does not cover it.
- Scenario: the log subprocess or thread does not exit.
- Consequence: the test worker hangs.
- Sources: limits:row28
- Cleanup: no

## R3-52 No-module UDP drop test accepts any warning as proof of a drop
- `tests/dns_proxy/test_no_module.py:203`
- Wrong: any warning sets the claimed drop barrier, and the test returns before upstream timeout or slot reuse.
- Scenario: an implementation that warns but queues the extra datagram.
- Consequence: it passes if exactly one query is active and unreplied.
- Sources: limits:row29
- Cleanup: no

## R3-53 Handshake-slot test infers admission order from a TCP connect
- `tests/dns_proxy/test_connection_limits.py:342`
- Wrong: the stalled TLS client's TCP connect proves a kernel handshake, not that the frontend handler took its slot; ordering is claimed from task scheduling without observing admission.
- Scenario: a schedule where the second handshake starts first.
- Consequence: the test does not establish the property it names. tests-ui:row8 (R3-85) also mentions this test's reliance on arrival order and the real handshake deadline.
- Sources: limits:row30
- Cleanup: no

## R3-54 A SafeSearch CNAME rule can replace a forwarded REFUSED
- `pfb_dns_proxy.py:375`
- Wrong: REFUSED enters MODDONE with `return_rcode=5`; the shipped SafeSearch code can plant a redirect without consulting it, and if the chase is refused too, the baked fallback sets NOERROR and returns an address.
- Scenario: a client refused by ACL queries a name with a SafeSearch CNAME rule.
- Consequence: the refusal is replaced by an answer. The refusal test uses a name with no SafeSearch rule.
- Sources: boundaries:row2
- Cleanup: no

## R3-55 Local-data overrides and local zones lose precedence to DNSBL/SafeSearch
- `pfb_dns_proxy.py:358`
- Wrong: native Unbound handles local zones before the module chain; the proxy answers before asking the backend.
- Scenario: a host override or local/authoritative zone name that also matches DNSBL or a direct SafeSearch rule.
- Consequence: the client sees the synthetic reply instead of its configured local answer.
- Sources: boundaries:row3
- Cleanup: no

## R3-56 Nonrecursive queries get NOERROR on a local DNSBL hit
- `pfb_dns_proxy.py:358`
- Wrong: under ordinary allow policy the Unbound worker refuses nonrecursive queries that need recursion; the proxy answers locally even with RD clear.
- Scenario: an RD=0 query for a DNSBL-listed name.
- Consequence: NOERROR where native Unbound refuses. `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` pins the proxy behaviour without comparing the native path.
- Sources: boundaries:row4
- Cleanup: no

## R3-57 DNS Cookies are not handled on synthesized answers or cookie-only queries
- `pfb_dns_proxy.py:245, 339`
- Wrong: synthesized answers carry no COOKIE option; a cookie-only QUERY with an empty question is rejected before reaching Unbound.
- Scenario: Unbound has DNS Cookies enabled; a client learns a cookie from a forwarded answer, then queries a listed name.
- Consequence: clients expecting COOKIE must discard the synthesized reply (RFC 7873 §5.3-5.4).
- Sources: boundaries:row6
- Cleanup: no

## R3-58 A truncated upstream reply can be replaced by a synthetic one with TC clear
- `pfb_dns_proxy.py:365`
- Wrong: TC responses take the ordinary MODDONE path.
- Scenario: a truncated original answer with a partial CNAME chain, or one that enters the SafeSearch branch.
- Consequence: Unbound's TC reply is replaced by a synthetic response without TC; UDP clients do not retry over TCP.
- Sources: boundaries:row10
- Cleanup: no

## R3-59 Pipelined TCP/DoT requests are served strictly in order
- `pfb_dns_proxy.py:543`
- Wrong: later requests on a connection wait behind the oldest resolution, even when they could be answered locally; UDP starts independent tasks.
- Scenario: a pipelining client with a slow backend.
- Consequence: latency grows by one timeout per outstanding request (RFC 7766 §6.2.1.1).
- Sources: boundaries:row15
- Cleanup: no

## R3-60 Cache and local reply callbacks are never dispatched in proxy mode
- `pfb_dns_proxy.py:411`
- Wrong: the callback types are registered but not fired; the first response is always treated as a MODDONE reply.
- Scenario: Unbound answers from cache or a local zone.
- Consequence: the former `cache` and `local` log types are lost (`get_details_reply` uses a different query type for cache logs).
- Sources: boundaries:row20
- Cleanup: no

## R3-61 Shim type map lacks mnemonics for Unbound-known types
- `unbound_shim.py:185`
- Wrong: the short map returns `TYPE257` for CAA and loses other mnemonics; native pythonmod delegates to sldns.
- Scenario: reply or upstream-report logging for such a type (`get_q_type`, `get_o_type`).
- Consequence: consumers see different type labels after switching modes.
- Sources: boundaries:row21
- Cleanup: no

## R3-62 QNAME presentation differs from native `qname_str` for unusual labels
- `pfb_dns_proxy.py:354`
- Wrong: for legal labels with punctuation outside Unbound's native printable set, the wire-to-text form differs from native; the matcher lowercases and consumes that text directly.
- Scenario: a query name containing such a label.
- Consequence: regex and exact-name verdicts, decision keys and logs can differ across modes. Binary-label tests check only the proxy codec.
- Sources: boundaries:row22
- Cleanup: no

## R3-63 New no-module privilege-drop skips are missing from the skip allowlist
- `tests/dns_proxy/test_privilege_drop.py:254-256`; `tests/skip-allowlist.txt:79-81`
- Wrong: the root-user and nobody parametrizations skip on the non-root pytest leg; the allowlist names only the sibling module-mode test's two ids, and the gate compares exact ids (`.agents/policy/testing.md:70`: "A skip not on the file fails").
- Scenario: the unprivileged CI pytest step (`.github/workflows/test.yml:168`).
- Consequence: the gate rejects an otherwise green Python suite.
- Sources: boundaries:row28, intent:row16, tests-ui:row1
- Cleanup: no

## R3-64 Clause-shape test feeds Unbound a PHP test constant, not the writer's output
- `tests/dns_proxy/test_unbound_clause_shape.py:44`
- Wrong: the claimed PHP-writer/real-Unbound integration extracts the clause from a PHP test constant in Python.
- Scenario: the production PHP generator emits a different block.
- Consequence: the test stays green; only a separately run PHP expectation can catch the drift.
- Sources: boundaries:row29
- Cleanup: no

## R3-65 The pfB-DNS-only (no-module) mode is unreachable through the package
- `pfb_dns_proxy.py:687`; `pfblockerng.inc:4061, 12532`; `pfb-issues.md:16-27`
- Wrong: disabling DNSBL makes the apply request restore, and the only generated service command never passes `--no-module`. The DNSBL checkbox keeps its old placement (`pfblockerng_dnsbl.php:2873`).
- Scenario: a user wants the proxy and its DoT listener with DNSBL disabled, as the amended issue describes.
- Consequence: not possible. The live smoke drives the checkbox; Python standalone tests bypass the missing wiring.
- Sources: intent:row1
- Cleanup: no

## R3-66 A refused move turns off existing Python DNSBL
- `pfblockerng.inc:9873, 12532-12535, 12566`
- Wrong: with no snapshot the proxy service declines to launch, both Unbound gates exclude `pfb_unbound.py`, and the config writer removes its settings.
- Scenario: enable the toggle with a conflicting Resolver Listen Port.
- Consequence: queries go through Unbound without Python DNSBL. `DnsProxyModuleGatingTest.php:470-484` pins the module suppression after refusal.
- Sources: intent:row2
- Cleanup: no

## R3-67 Resolver port arrangement differs from the issue's stated contract
- `pfblockerng.inc:12433-12440`; `pfb-issues.md:13`; `pfb-body.md:18-23`
- Wrong: the issue fixes config.xml's port at 5353; the implementation keeps that field, moves ordinary Unbound listeners to 5354 and adds PROXYv2 on 5353. The PR gives a reason and the smoke pins the revised result.
- Scenario: any enabled install.
- Consequence: owner acceptance of the changed contract is unconfirmed.
- Sources: intent:row3
- Cleanup: no

## R3-68 PR claim that the observer relays every upstream response does not hold
- `pfb-body.md:32`; `pfb_upstream_observer.py:80-98`; `pfb_dns_proxy.py:275-287`
- Wrong: the nonblocking sender discards full-socket send failures, and the receiver rejects reports over its option count or length limits before classification.
- Scenario: a qualifying upstream block under queue pressure or with over-limit options.
- Consequence: it resolves normally with no block row or counter increment, contrary to the stated behaviour. Mechanisms are in R3-28, R3-29 and R3-45.
- Sources: intent:row5
- Cleanup: no

## R3-69 Documented exit-1 condition omits privilege-drop failures
- `pfb_dns_proxy.py:37-39, 723-740, 765-770`
- Wrong: the docstring says exit 1 only when no address binds UDP+TCP; a successful bind followed by a failed privilege switch reaches the same exit-1 handler, and an unknown user exits 1 before binding.
- Scenario: `--user` with an unknown account or a failed switch.
- Consequence: the documented exit condition is wrong (the CLI does report a distinct reason).
- Sources: intent:row7
- Cleanup: no

## R3-70 `drop_privileges` comment overstates the same-user case
- `pfb_dns_proxy.py:150-155`
- Wrong: the comment says becoming the user the process already is changes nothing; the function always clears supplementary groups first, and the root privilege-drop test requires an empty supplementary group list.
- Scenario: root-to-root.
- Consequence: supplementary groups are cleared, contrary to the comment.
- Sources: intent:row9
- Cleanup: no

## R3-71 Emulated shim members with no production reader
- `unbound_shim.py:128-131, 164-189, 261-268, 292-295, 319-335`
- Wrong: `rr_ttl`, `rrset_count`, `query_info.qname`, `qclass_str`, `DNSMessage.default_ttl` and the stored client port have no readers in the shipped module or proxy; they serve tests or are write-only.
- Scenario: none (maintenance).
- Consequence: roughly 20-30 removable lines; keep the members the module does access, including the reply-list link.
- Sources: intent:row12
- Cleanup: yes

## R3-72 Production hooks used only by tests
- `pfb_dns_proxy.py:303-304, 710-711, 750-758`
- Wrong: only tests override the admission limits and supply the readiness callback or stop event; the shipped launcher uses fixed limits, signals and the log line. The area's rule excludes production hooks used only by tests.
- Scenario: none (maintenance).
- Consequence: about a dozen removable lines, plus the result shape if nothing else consumes it.
- Sources: intent:row13
- Cleanup: yes

## R3-73 Values normalized twice
- `pfb_dns_proxy.py:690, 741`; `pfsense_dot.py:85-86`; `dnswire.py:372-380`
- Wrong: `.agents/policy/coding.md:28` says "derive normalized form of value once, bind to variable." The CLI discards the parsed upstream and reparses it at startup; the TLS port and RR TTL are cast twice; the RR type is uppercased twice.
- Scenario: none (maintenance).
- Consequence: duplicated conversions.
- Sources: intent:row14
- Cleanup: yes

## R3-74 Observer module lacks the future import and type hints
- `pfb_upstream_observer.py:24, 47-80`
- Wrong: `.agents/context/lang-python.md:5-6` requires `from __future__ import annotations` and type hints on new functions; the observer omits the import and leaves all five callbacks untyped.
- Scenario: none (project rule).
- Consequence: rule violation.
- Sources: intent:row15
- Cleanup: no

## R3-75 `test_hostile.py` uses wall-clock ceilings and fixed sleeps as evidence
- `tests/dns_proxy/test_hostile.py:38, 89-93, 106-113, 165-167, 292`
- Wrong: `.agents/policy/testing.md:42` forbids elapsed-wall-clock floors or ceilings and fixed sleeps as coordination. The parser tests assert a 50 ms elapsed ceiling; the multi-question test uses elapsed time and FORMERR as proxies for "decoder bypassed"; the UDP cap test sleeps before looking for extra replies; the reconnect test sleeps for upstream close.
- Scenario: a regression that parses the two-question message and then rejects it; or a worker stalled by the scheduler.
- Consequence: the regression passes (same response, well inside the budget), while a stalled correct run fails falsely, also in the 300 ms UDP scenarios. The absence window can miss a late reply; the reconnect test does not establish an idle close before the second send. Direct parser-use assertions and observable completion/EOF barriers would replace the timings.
- Sources: intent:row17, tests-ui:row4, tests-ui:row9
- Cleanup: no

## R3-76 Integration log pump and hang guard do not report EOF or stuck runs distinctly
- `tests/dns_proxy/test_integration_unbound.py:116-137`; `tests/dns_proxy/hang_guard.py:18-31`
- Wrong: `.agents/policy/testing.md:42` requires prompt observation of premature EOF and watchdog expiry reported as `STUCK/ENVIRONMENT`. The log pump reaches EOF without signalling waiters; the SIGALRM fixture raises a generic `TimeoutError` and reaps no owned work.
- Scenario: the log tail dies early, or a test hangs.
- Consequence: waiters sit until the deadline; a stuck run is indistinguishable from a test failure.
- Sources: intent:row18
- Cleanup: no

## R3-77 Root-mode privilege test duplicates the `running_proxy` helper
- `tests/dns_proxy/test_privilege_drop.py:212-244`; `tests/dns_proxy/frontend_helpers.py:321-352`
- Wrong: the test repeats the subprocess launch, readiness scan, shutdown and kill/reap logic of the helper the adjacent no-module test already uses.
- Scenario: none (maintenance).
- Consequence: about 20 duplicated lines.
- Sources: intent:row19
- Cleanup: yes

## R3-78 No-module subprocess test claims forwarding but never observes it
- `tests/dns_proxy/test_no_module.py:310-317`
- Wrong: the upstream port is deliberately unused; assertions see only SERVFAIL, transaction ID and socket absence.
- Scenario: the relay regresses to a local SERVFAIL.
- Consequence: the test stays green. `test_integration_unbound.py:436` covers real forwarding; this test's claim should narrow or it should assert receipt upstream.
- Sources: intent:row20
- Cleanup: no

## R3-79 Two test names promise more than their assertions
- `tests/dns_proxy/test_frontend_e2e.py:95-101`; `tests/dns_proxy/test_unbound_shim.py:346-354`
- Wrong: the RD test starts with RD already clear and never proves the proxy clears it (`resolve` copies RD and another test expects it set). The failed-install test starts in the target directory and asserts one builtin and the path, while the shim leaves CWD changed and can fail before the guarded import.
- Scenario: a regression in RD handling or in install rollback.
- Consequence: neither named behaviour is pinned.
- Sources: intent:row21
- Cleanup: no

## R3-80 Scripted empty-datagram tests never deliver the empty datagram
- `tests/dns_proxy/test_hostile.py:345`
- Wrong: the Python 3.11 sender discards the zero-length datagram before it reaches the proxy; the positive case sees the matching reply and the empty-only case sees silence regardless.
- Scenario: a regression that completes the upstream wait on a zero-length packet.
- Consequence: it passes.
- Sources: tests-ui:row2
- Cleanup: no

## R3-81 Drain-timeout test cannot see a leaked exception
- `tests/dns_proxy/test_hostile.py:209`
- Wrong: the test reads EOF and discards `rest`; production relies on the drain `TimeoutError` being caught as `OSError`.
- Scenario: a change that closes the writer but lets the exception reach the event loop.
- Consequence: the expected EOF still appears; ordinary backpressure would then produce an unhandled-task diagnostic.
- Sources: tests-ui:row3
- Cleanup: no

## R3-82 Record-cap tests put every record in Additional
- `tests/dns_proxy/test_hostile.py:116`
- Wrong: all eight/nine-record cases use the Additional section.
- Scenario: a frontend that checks only `arcount`.
- Consequence: it passes while over-budget Answer or Authority input is admitted; the aggregate bound on query work is unpinned.
- Sources: tests-ui:row5
- Cleanup: no

## R3-83 Flood tests do not pin the overload latch resetting
- `tests/dns_proxy/test_hostile.py:146`
- Wrong: the flood test checks response count and one warning, then exits; the no-module flood test also ends during the first burst.
- Scenario: `udp_overloaded` stays set after a full drain.
- Consequence: both pass; a later saturation burst drops queries without a fresh operator warning.
- Sources: tests-ui:row6
- Cleanup: no

## R3-84 No test holds the shared TCP+DoT cap across both transports
- `tests/dns_proxy/test_connection_limits.py:188`
- Wrong: TCP and DoT are tested as separate listener variants.
- Scenario: the shared cap is split into per-transport counters.
- Consequence: tests pass while more clients and upstream connections are admitted than configured.
- Sources: tests-ui:row7
- Cleanup: no

## R3-85 Over-cap test races a real 200 ms idle clock
- `tests/dns_proxy/test_connection_limits.py:260`
- Wrong: a real 200 ms deadline runs while the test tries the over-cap peer.
- Scenario: the process is descheduled between the first connect and the rejection check.
- Consequence: the original slot frees first and a correct server fails the test. The row also notes the handshake-slot test at line 342 relies on handler arrival order and the real handshake deadline (see R3-53).
- Sources: tests-ui:row8
- Cleanup: no

## R3-86 Reconnect test does not bound the number of retries
- `tests/dns_proxy/test_hostile.py:279`
- Wrong: the test supplies only a second connection that replies successfully.
- Scenario: an implementation that retries again after a second failure.
- Consequence: it passes; repeated attempts can extend an outage or repeat the upstream request.
- Sources: tests-ui:row10
- Cleanup: no

## R3-87 TCP frame-body read deadline is untested
- `tests/dns_proxy/test_frontend_e2e.py:433`
- Wrong: tests exchange complete frames serially and the idle test sends zero bytes.
- Scenario: the deadline on the frame body is removed.
- Consequence: cap and idle tests still pass; an incomplete frame can hold a TCP or DoT slot indefinitely.
- Sources: tests-ui:row11
- Cleanup: no

## R3-88 CD echo on synthesized responses is unpinned
- `tests/dns_proxy/test_frontend_e2e.py:95`
- Wrong: replacement-response checks cover RD and OPT presence but not CD; the error cases omit CD too.
- Scenario: a regression drops CD in synthesized responses.
- Consequence: it ships; CD clients see changed response flags.
- Sources: tests-ui:row12
- Cleanup: no

## R3-89 CA-chain tests do not prove intermediates reach the TLS context
- `tests/dns_proxy/test_dot.py:74`
- Wrong: the chain test checks concatenated placeholders and the live TLS test uses a self-signed leaf.
- Scenario: intermediates are dropped when loading the context.
- Consequence: both checks pass; clients that trust the root but lack the intermediate fail the handshake.
- Sources: tests-ui:row13
- Cleanup: no

## R3-90 Partial-DoT test does not check the surviving socket speaks TLS
- `tests/dns_proxy/test_listen_errors.py:137`
- Wrong: it checks readiness addresses and uses only UDP in `_serve`.
- Scenario: one address fails and the surviving DoT socket is installed as plaintext.
- Consequence: assertions pass; the address looks available while TLS clients fail.
- Sources: tests-ui:row14
- Cleanup: no

## R3-91 Observer setup failures inside Unbound are never forced
- `tests/dns_proxy/test_upstream_observer.py:96`
- Wrong: the registration stand-in always succeeds and real-iterator tests start successfully.
- Scenario: a change that propagates observer socket setup failure or callback registration refusal.
- Consequence: untested; it could prevent resolver startup although observer logging is optional.
- Sources: tests-ui:row15
- Cleanup: no

## R3-92 Observer nonblocking send is unpinned
- `tests/dns_proxy/test_upstream_observer.py:130`
- Wrong: missing/stale socket tests assert only callback success.
- Scenario: the observer socket reverts to blocking mode.
- Consequence: those tests and the delivery tests pass; a full observer queue could then stall Unbound's response callback.
- Sources: tests-ui:row16
- Cleanup: no

## R3-93 Observer's warn-once on conversion errors is unpinned
- `tests/dns_proxy/test_upstream_observer.py:134`
- Wrong: the broken upstream response is sent once.
- Scenario: a change that warns every time.
- Consequence: it passes; recurring conversion errors could flood the logs. The once-only test at line 293 exercises the proxy receiver's separate latch.
- Sources: tests-ui:row17
- Cleanup: no

## R3-94 Malformed-report oracle observes only emitted DNSBL rows
- `tests/dns_proxy/test_upstream_observer.py:269`
- Wrong: the negative assertion looks at DNSBL rows only.
- Scenario: a malformed report is accepted and later discarded by the classifier.
- Consequence: it passes even if the report entered the callback or produced no malformed-report warning. Direct callback observation would separate the cases.
- Sources: tests-ui:row18
- Cleanup: no

## R3-95 Invalid-record test starts with no existing return message
- `tests/dns_proxy/test_unbound_shim.py:249`
- Wrong: the test starts with `return_msg = None`.
- Scenario: a regression clears an existing upstream message before attempting the parse (latent).
- Consequence: it passes; a failed replacement would destroy the response the caller expected to keep.
- Sources: tests-ui:row19
- Cleanup: no

## R3-96 SafeSearch chase transaction ID is unobserved
- `tests/dns_proxy/test_safesearch.py:144`
- Wrong: the test checks chase flags, question and OPT, never the ID generator.
- Scenario: the chase reuses the client ID or a fixed ID.
- Consequence: it passes. A deterministic generator spy would settle it.
- Sources: tests-ui:row21
- Cleanup: no

## R3-97 Concurrent-client integration test uses the same ID for both clients
- `tests/dns_proxy/test_integration_unbound.py:453`
- Wrong: both clients send the same ID and the test checks only RR contents.
- Scenario: a response-ID mix-up between coalesced requests.
- Consequence: it passes; clients with different IDs would discard their answers.
- Sources: tests-ui:row22
- Cleanup: no

## R3-98 Shared fixture runs the real log initializer against appliance paths
- `tests/dns_proxy/conftest.py:38`
- Wrong: the shared fixture and quiet-boot variants replace app logging only after running the real initializer, which opens/reconfigures hard-coded `/var/log/pfblockerng` paths and validates or renames existing files.
- Scenario: a host with accessible appliance-like logs.
- Consequence: tests touch real logs and leave global logger state behind.
- Sources: tests-ui:row23
- Cleanup: no

## R3-99 Integration fixture leaks the fake-authoritative thread on setup errors
- `tests/dns_proxy/test_integration_unbound.py:182`
- Wrong: the fake-authoritative thread starts before config creation, Docker invocation and log-tail construction; exceptions before the cleanup block abandon the thread and socket, and a raising Docker removal skips tail and thread cleanup. The clause-shape fixture has the same tail-construction window.
- Scenario: any setup error.
- Consequence: live test resources remain for later cases and runs.
- Sources: tests-ui:row25
- Cleanup: no

## R3-100 Fake-upstream and exchange helpers leak on partial setup
- `tests/dns_proxy/frontend_helpers.py:190`
- Wrong: the fake starts TCP before UDP, and both concurrent exchange helpers acquire a batch before entering their cleanup blocks.
- Scenario: a later bind or open fails.
- Consequence: earlier endpoints stay open until loop or process shutdown.
- Sources: tests-ui:row26
- Cleanup: no

## R3-101 Hang guard's one-shot `TimeoutError` can be swallowed
- `tests/dns_proxy/hang_guard.py:23`
- Wrong: the watchdog raises an ordinary exception once; the canary tests only a bare synchronous spin. A pre-existing process alarm is cancelled, not reinstated.
- Scenario: the timeout is caught inside a coroutine or callback of an async test.
- Consequence: no alarm remains and the hang outlives the test limit.
- Sources: tests-ui:row27
- Cleanup: no

## R3-102 Partial-bind tests never fail UDP after TCP succeeded
- `tests/dns_proxy/test_listen_errors.py:38`
- Wrong: all partial-bind fixtures reserve TCP, so failure comes before the proxy opens UDP.
- Scenario: UDP alone is busy and the already-listening TCP socket is not closed.
- Consequence: the regression passes; the skipped address keeps TCP and blocks a clean rebind.
- Sources: tests-ui:row33
- Cleanup: no

## R3-103 Lifecycle tests pre-chdir, hiding the shim's directory change
- `tests/dns_proxy/test_frontend_e2e.py:473`
- Wrong: the lifecycle test and shared fixture change into the module directory first.
- Scenario: the shim's `chdir` is removed.
- Consequence: tests pass while a standalone launch from another directory reads the wrong INI or writes files elsewhere. The cross-process privilege test sees the real launch path only when run as root.
- Sources: tests-ui:row34
- Cleanup: no

## R3-104 Unparseable SafeSearch chase reply is untested
- `tests/dns_proxy/test_safesearch.py:199`
- Wrong: the fallback suite covers silence and several parsed reply types, never an unparseable chase reply.
- Scenario: a parse failure is treated like no data.
- Consequence: it passes while returning a baked success where production currently returns SERVFAIL.
- Sources: tests-ui:row35
- Cleanup: no

## R3-105 Cache no-op test only measures container sizes
- `tests/dns_proxy/test_unbound_shim.py:111`
- Wrong: one qstate, and only module-global list/dict/set sizes are snapshotted.
- Scenario: a regression retains query state through a fixed-size slot (latent).
- Consequence: it passes; client/query objects stay alive after handling.
- Sources: tests-ui:row36
- Cleanup: no

## R3-106 Clause-shape bind oracle ignores wildcard and non-loopback entries
- `tests/dns_proxy/test_unbound_clause_shape.py:74`
- Wrong: the "exact bind" oracle discards wildcard and all other non-loopback entries.
- Scenario: Unbound gains an extra wildcard binding.
- Consequence: the test passes while Unbound occupies an address or port meant for the proxy. The appliance smoke is a separate oracle.
- Sources: tests-ui:row37
- Cleanup: no

## Counts

| Area | Raw candidates read |
|---|---|
| runtime | 42 |
| limits | 30 |
| boundaries | 30 |
| intent | 21 |
| tests-ui | 38 |
| Total | 161 |

Distinct entries: 106.
