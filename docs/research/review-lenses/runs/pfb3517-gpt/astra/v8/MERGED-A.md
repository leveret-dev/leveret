# Merged findings · run A · pfBlockerNG/pfBlockerNG#3517

Head `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Merge of the fourteen lens reports in `out8-astra/cand-A/`. Nothing judged or dropped.

Source ids: reports with numbered candidates use their id; reports without ids use `rowN`, N counted across every candidate table in the report in order (external-contracts rows 33-43 and resources rows 24-30 come from their second tables). test-honesty `row50a`-`row50l` are the twelve items of its 'Additional small gaps' paragraph, in order.
When one raw candidate bundled several mechanisms, it sits in the entry for its leading mechanism and that entry notes the extra content.

## A-1 Locally answered queries bypass the Resolver's access control

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:358`
- What is wrong: The module decides DNSBL, no-AAAA and immediate SafeSearch answers at NEW, before the only call that reaches Unbound. The proxy holds no copy of the Resolver ACL.
- Scenario: A client in a refused subnet gets REFUSED for a forwarded name but a sinkhole or SafeSearch answer for a listed name.
- Consequence: Access policy depends on which name is asked; the sinkhole address is disclosed and DNSBL log/counter rows are created for a refused client. The refusal test at test_integration_unbound.py:291-298 queries only a forwarded name.
- Sources: external-contracts:row1, failure-paths:38, internal-interactions:1, local-logic:51, security:row2, state-consistency:3
- Cleanup: no

## A-2 Upstream REFUSED or error replies are rewritten by SafeSearch into NOERROR

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:370`
- What is wrong: Every parseable upstream reply, REFUSED and SERVFAIL included, runs MODDONE (line 364/371). The module's SafeSearch CNAME branch (pfb_unbound.py:7685) requests a chase without checking the original rcode; the chase keeps only answers and _safesearch_baked_fallback sets NOERROR.
- Scenario: A refused client asks for a SafeSearch name; Unbound refuses both the original and the chase; the empty chase selects the baked address.
- Consequence: A terminal access denial becomes a positive NOERROR answer.
- Sources: failure-paths:6, internal-interactions:5, local-logic:55, security:row3
- Cleanup: no

## A-3 SafeSearch chase drops TC (and the target's status) from the target response

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:400`
- What is wrong: The chase copies only the target's answer RRs into a message carrying the planted flags; TC, authority, additional and response status are discarded.
- Scenario: A UDP target reply truncated before its address yields the baked address or a lone CNAME; a partial set with an address passes the module's presence check; an unavailable target with a baked address returns success with no notice of the fallback.
- Consequence: Incomplete data is presented as complete and the client loses the signal to retry over TCP. (claims-vs-code row20 also notes no client UDP size enforcement; see the size entry.)
- Sources: claims-vs-code:row20, external-contracts:row6, failure-paths:7, internal-interactions:6, local-logic:1, sibling-parity:row3, state-consistency:5
- Cleanup: no

## A-4 Locally built or rebuilt replies ignore the client's UDP size limit and the TCP 65,535-byte limit

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:584`
- What is wrong: Synthetic replies are serialized (line 260) with no transport budget and never truncated or flagged TC. SafeSearch prepends a CNAME to all target answers and re-encodes expanded names.
- Scenario: A target answer that fits the chase's 1232 budget exceeds the client's 512-byte or smaller EDNS limit once the CNAME is added; over TCP a near-limit answer grows past 65,535 bytes and the length pack at line 545 raises outside resolve's error handling.
- Consequence: UDP clients lose the reply without a TC retry signal; TCP clients get the connection closed without a DNS answer; larger responses go to unauthenticated UDP sources (amplification).
- Sources: external-contracts:row5, internal-interactions:8, local-logic:2, local-logic:3, resources:row9, security:row13, sibling-parity:row4, state-consistency:7
- Cleanup: no

## A-5 SafeSearch chase changes the client's RD, CD and EDNS options

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:399`
- What is wrong: The target lookup always sets RD only, clears CD and builds an OPT carrying only DO with size 1232; client options such as ECS are dropped.
- Scenario: A CD=1 client's target fails validation in the chase, producing SERVFAIL and a baked address, while the final reply echoes CD; an RD=0 client triggers recursion.
- Consequence: The client receives an answer resolved under different settings than it requested. test_safesearch.py:151-152 pins RD as the only flag.
- Sources: external-contracts:row7, internal-interactions:7, local-logic:4, local-logic:50, sibling-parity:row6, state-consistency:6
- Cleanup: no

## A-6 Local answers ignore unsupported EDNS versions and duplicate OPT records

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245`
- What is wrong: Local replies take the first OPT and keep only DO; version, further OPTs and option-length validity are never checked.
- Scenario: An EDNS version 1 query for a listed name gets an ordinary answer instead of BADVERS; a query with two OPTs gets success instead of FORMERR; malformed option lengths get no format check.
- Consequence: RFC 6891 behaviour differs between local answers and the relay path. (failure-paths 27 also notes the missing size truncation; see the size entry.)
- Sources: external-contracts:row3, external-contracts:row4, failure-paths:27, local-logic:8, sibling-parity:row5
- Cleanup: no

## A-7 Local decisions synthesize IN records for non-IN question classes

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:355`
- What is wrong: The module receives qclass but its DNSBL branch matches qtype and builds IN records; the encoder echoes the original question class. Early decisions also precede Unbound's class and EDNS-version handling.
- Scenario: A non-IN A query for a listed name returns a non-IN question with an IN answer.
- Consequence: Inconsistent response; test_hostile.py:306 checks only the class the module receives.
- Sources: internal-interactions:32, local-logic:10, state-consistency:24
- Cleanup: no

## A-8 Locally answered TSIG-signed queries get unsigned replies

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:259`
- What is wrong: A local answer never reaches a signer and carries no response TSIG.
- Scenario: A client signing its queries receives a synthetic answer without TSIG.
- Consequence: A verifying client discards the answer. Reach depends on a signed-query deployment.
- Sources: external-contracts:row12, local-logic:9
- Cleanup: no

## A-9 Zero-question QUERY (DNS Cookie discovery) is rejected with FORMERR

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:339`
- What is wrong: The exactly-one-question guard rejects QUERY messages with zero questions in both module and no-module modes.
- Scenario: A client sends a cookie-only query (RFC 7873 §5.4, RFC 9619 A.1).
- Consequence: The client gets header-only FORMERR before a cookie-enabled Unbound can answer. (claims-vs-code row7 also cites the eight-record cap; see that entry.)
- Sources: claims-vs-code:row7, external-contracts:row2, local-logic:7
- Cleanup: no

## A-10 Hard cap of eight non-question records rejects valid queries

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:88`
- What is wrong: The guard counts all non-question records alike, independent of packet length or record validity.
- Scenario: A valid QUERY with nine known-answer or auxiliary records.
- Consequence: FORMERR even in no-module mode.
- Sources: external-contracts:row35, local-logic:81
- Cleanup: no

## A-11 Non-QUERY opcodes get no reply when Unbound is silent

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:338`
- What is wrong: For opcode != QUERY resolve returns the forward result directly; on upstream silence that is None, skipping the warning and SERVFAIL the ordinary path builds.
- Scenario: A NOTIFY (or other opcode) is forwarded and Unbound does not answer.
- Consequence: UDP sends nothing; TCP keeps the connection open with no answer; contradicts the documented timeout-to-SERVFAIL behaviour. The opcode test (test_frontend_e2e.py:192) covers only a responding backend. A proxy-made error would need to preserve the opcode.
- Sources: claims-vs-code:row6, cleanup:row25, external-contracts:row42, failure-paths:9, internal-interactions:27, local-logic:11, sibling-parity:row7, state-consistency:32
- Cleanup: no

## A-12 Reused upstream TCP connection retries after the request was delivered

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:655`
- What is wrong: Any timeout, short read or OSError on a reused connection triggers a resend on a fresh connection, including after the frame was written and drained.
- Scenario: Unbound accepted the request but its reply was slow or lost.
- Consequence: The request reaches Unbound twice (duplicate work, repeated non-QUERY operations) and the client waits again. The stale-connection test (test_hostile.py:279) exercises only an idle close.
- Sources: concurrency:5, external-contracts:row10, failure-paths:10, internal-interactions:29, local-logic:12, sibling-parity:row10, state-consistency:9
- Cleanup: no

## A-13 Upstream TCP exchange has no overall deadline: drain is unbounded and each stage gets a fresh timeout

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:652`
- What is wrong: writer.drain() to Unbound has no timeout; connect, length read, body read and the retry each receive the full --timeout.
- Scenario: Unbound stops reading under backpressure, so the coroutine never reaches the timed read; or a slow reply takes nearly three times the timeout (about 15 s at the default), doubled by the retry and by a SafeSearch second exchange.
- Consequence: The handler, upstream connection and client admission slot are held well past the advertised timeout, indefinitely in the drain case. The stalled-drain test patches only the client-facing writer.
- Sources: claims-vs-code:row8, concurrency:3, concurrency:4, external-contracts:row11, failure-paths:11, internal-interactions:37, local-logic:14, resources:row3, security:row7, sibling-parity:row9, state-consistency:39
- Cleanup: no

## A-14 UDP upstream timeout starts after endpoint creation (hostname resolution unbounded)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:618`
- What is wrong: create_datagram_endpoint, including name resolution for a hostname --upstream, runs before the reply timer exists.
- Scenario: A CLI-configured hostname upstream with a slow or blocked resolver.
- Consequence: UDP work and admission slots are held beyond --timeout. The generated rc command uses a numeric address.
- Sources: concurrency:6, failure-paths:12, local-logic:52
- Cleanup: no

## A-15 CLI accepts invalid --timeout and --port values

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678`
- What is wrong: parse_args has no finite/positive check for --timeout and no range check for --port (unlike the upstream port at line 180).
- Scenario: --timeout inf never releases a silent query; zero or negative fails every upstream operation; an out-of-range --port raises OverflowError at bind outside ListenError and main's diagnostic path.
- Consequence: Pinned slots or immediate failures; a traceback instead of a CLI diagnostic. The generated rc command uses valid values.
- Sources: concurrency:7, failure-paths:23, local-logic:25, resources:row4, sibling-parity:row28
- Cleanup: no

## A-16 Upstream replies are not correlated with the request

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:605`
- What is wrong: UDP accepts any reply from the connected peer with a matching ID (no question or QR check); TCP (line 654) accepts the next frame without even an ID check.
- Scenario: A stale reply after a connected UDP socket's local port is reused with the same ID; an unrelated or zero-length TCP frame on a reused connection.
- Consequence: A wrong or stale answer is logged, passed to MODDONE or relayed byte-for-byte to the client. Questionless upstream errors must stay acceptable.
- Sources: concurrency:8, external-contracts:row8, failure-paths:13, security:row12, sibling-parity:row8
- Cleanup: no

## A-17 TCP forwarder reads one frame per request; multi-message responses leave frames queued

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:654`
- What is wrong: Only the first length-prefixed message is returned; remaining frames stay on the reused connection.
- Scenario: A backend that answers AXFR with several messages.
- Consequence: The transfer client gets one message and the next query on the connection reads a leftover frame. Applicability depends on backend configuration.
- Sources: external-contracts:row9, local-logic:13, state-consistency:8
- Cleanup: no

## A-18 Observer receiver drops whole reports above eight options or a 4 KiB option

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:277`
- What is wrong: pfb_upstream_observer.py:86-90 serializes every EDNS option; the receiver rejects the entire report above eight options or when one option exceeds 4 KiB.
- Scenario: A valid small EDE block indicator arrives with unrelated or large options.
- Consequence: The upstream block is missing from the DNSBL log and the Upstream counter; after the first malformed warning later losses are silent. Sender CPU is spent regardless. (claims-vs-code row9 and state-consistency 10 also cite silent send failures; see that entry.)
- Sources: claims-vs-code:row9, cleanup:row22, failure-paths:21, internal-interactions:13, local-logic:21, resources:row2, security:row11, sibling-parity:row13, state-consistency:10
- Cleanup: no

## A-19 Observer datagram can exceed the platform's Unix datagram limit

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:92`
- What is wrong: One 4 KiB option becomes 8,192 hex characters before JSON overhead; FreeBSD defaults to 8,192 bytes per local datagram.
- Scenario: A receiver-legal report is sent on the appliance.
- Consequence: The send fails silently and the block is never logged or counted. The exact-cap test (test_upstream_observer.py:287-291) calls the receiver directly, bypassing the socket.
- Sources: external-contracts:row15, resources:row1, sibling-parity:row14, local-logic:69
- Cleanup: no

## A-20 Observer send failures and full queues drop reports silently

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:93`
- What is wrong: All send errors are swallowed with no counter or warning.
- Scenario: Receive queue full under load, permission failure or stale pathname.
- Consequence: Operators cannot tell under-counting from a real drop in upstream blocks.
- Sources: concurrency:15, failure-paths:20
- Cleanup: no

## A-21 Client listeners start before the observer socket is bound

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:743`
- What is wrong: Plain and TLS listeners accept during awaited setup before the observer is bound at line 747.
- Scenario: A cache miss during startup produces an upstream report before the receiver exists.
- Consequence: That upstream block is never logged or counted; nothing reconstructs it.
- Sources: concurrency:14, state-consistency:11
- Cleanup: no

## A-22 Observer socket ownership by pathname: live sockets treated as stale, stop unlinks a replacement

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:444`
- What is wrong: Any existing socket at the path is assumed stale and unlinked (type check and unlink are separate steps); stop (line 495-499) unlinks the remembered path without checking identity.
- Scenario: A second proxy on other listen addresses in the same module directory detaches the first's receiver; stopping the first then unlinks the second's socket or any replacement file.
- Consequence: Upstream-block reports disappear while DNS stays healthy; unrelated files can be removed. (Bundled mentions: concurrency 12 unlink-error path, resources row10 and state-consistency 12 post-bind failure pathname; see those entries.)
- Sources: claims-vs-code:row32, concurrency:11, concurrency:12, external-contracts:row36, failure-paths:15, internal-interactions:28, local-logic:19, resources:row10, security:row16, state-consistency:12
- Cleanup: no

## A-23 Observer setup failure after bind leaves the socket pathname behind

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:448`
- What is wrong: If chmod or endpoint creation fails after bind, the error path closes the descriptor but no observer is registered for cleanup.
- Scenario: chmod raises or create_datagram_endpoint fails.
- Consequence: A dead socket entry remains; existence checks falsely indicate an available receiver until a later start replaces it.
- Sources: failure-paths:16, local-logic:20, sibling-parity:row20
- Cleanup: no

## A-24 Observer socket is bound before chmod restricts it

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:447`
- What is wrong: Permissions between bind and chmod depend on process umask and parent directory access.
- Scenario: With a permissive umask, another local sender submits a report (or one is queued) during the window.
- Consequence: Spoofed block-log and counter writes; the final-mode test cannot establish owner-only access during creation.
- Sources: claims-vs-code:row31, concurrency:13, external-contracts:row39, security:row9
- Cleanup: no

## A-25 Observer unlink error aborts stop before task cancellation and module shutdown

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:499`
- What is wrong: An unlink failure other than FileNotFoundError leaves stop before UDP tasks are cancelled; serve's finally then skips module deinit. The observer reference is already cleared, so a retried stop does not retry.
- Scenario: The module directory becomes read-only or the path is replaced by a directory during service.
- Consequence: SIGTERM ends in a traceback and unsuccessful exit; module workers can stay alive in an embedding process.
- Sources: failure-paths:17, local-logic:58, resources:row11
- Cleanup: no

## A-26 Observer bind failure disables upstream detection for the process lifetime

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:747`
- What is wrong: A failed observer bind is warned once and never retried.
- Scenario: Permissions or the conflicting pathname are fixed; an unchanged-config apply sees a live PID.
- Consequence: Upstream-block detection stays off until a restart.
- Sources: failure-paths:48
- Cleanup: no

## A-27 stop() does not own TCP/DoT handler tasks

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:500`
- What is wrong: stop cancels and gathers only tasks created through spawn (UDP). start_server creates TCP/DoT handlers; closing their client writers does not cancel an in-flight upstream read, and an accepted connection can miss the writer snapshot at line 490.
- Scenario: A TCP handler awaiting Unbound when stop runs.
- Consequence: The handler resumes after shutdown(module) and runs MODDONE or reply bookkeeping against a deinitialized module in an embedding loop; in the CLI it is cancelled at asyncio.run exit, skipping an orderly join. No test calls stop with a live client and outstanding work.
- Sources: concurrency:1, external-contracts:row27, failure-paths:18, internal-interactions:23, local-logic:17, resources:row5, sibling-parity:row12, state-consistency:13, test-honesty:row46
- Cleanup: no

## A-28 Client drain timeout releases the admission slot while the transport still holds resources

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:551`
- What is wrong: After the downstream drain times out the handler closes gracefully and immediately frees its slot; a plain TCP transport with buffered output keeps its descriptor until flushed.
- Scenario: A stalled peer with a full transport buffer.
- Consequence: Resources outlive the counted slot, so more connections exist than the cap. The test at test_hostile.py:213 blocks a patched drain while the peer reads, never filling the buffer.
- Sources: concurrency:2, resources:row6
- Cleanup: no

## A-29 UDP admission counter leaks if the task is cancelled before its first step

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:572`
- What is wrong: udp_inflight is incremented before create_task; a task cancelled or failing before its coroutine starts never reaches the decrementing finally.
- Scenario: stop cancels a just-scheduled UDP task, then the Frontend is reused.
- Consequence: A phantom in-flight query permanently reduces capacity; stopped frontends also retain closed listener objects (lines 488-493). Standalone exit discards the state.
- Sources: concurrency:9, failure-paths:40, local-logic:18, resources:row12, state-consistency:14
- Cleanup: no

## A-30 Overload warnings re-arm only when activity reaches zero

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:553`
- What is wrong: The TCP latch resets only when every connection closes, and the UDP latch (line 587) only at zero in-flight.
- Scenario: One long-lived DoT client or continuously overlapping UDP queries spans two distinct overloads with spare capacity between them.
- Consequence: Later overloads are never reported. The re-arm tests (test_connection_limits.py:221) drain all clients between bursts.
- Sources: claims-vs-code:row18, concurrency:10, failure-paths:29, internal-interactions:38, local-logic:16, local-logic:61, sibling-parity:row27, state-consistency:15
- Cleanup: no

## A-31 Upstream failures log one synchronous warning per query

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:362`
- What is wrong: Descriptor exhaustion, refused connections and silence all become 'no reply from Unbound', flushed per failed query with the query name, not covered by the overload latch.
- Scenario: A sustained backend outage under normal query load.
- Consequence: dns_proxy.log (absent from the capped-log list at pfblockerng.inc:5285) grows with query volume, query names land in it regardless of reply-logging settings, the local cause is hidden, and a blocked stderr can stall other queries.
- Sources: failure-paths:8, internal-interactions:33, resources:row19, security:row8
- Cleanup: no

## A-32 Readiness is announced before the SIGTERM handler is installed

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:751`
- What is wrong: The 'listening' line and on_ready fire before signal handlers are registered.
- Scenario: A supervisor or the running_proxy fixture terminates the child right after the ready line.
- Consequence: Default signal action skips module shutdown and leaves the observer socket. (concurrency 16 also mentions PHP PID readiness; state-consistency 34 also notes handlers are never restored.)
- Sources: concurrency:16, external-contracts:row41, failure-paths:49, state-consistency:34
- Cleanup: no

## A-33 Signal handlers installed on a caller-owned loop are never removed

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:757`
- What is wrong: Without a supplied stop event, serve adds handlers and never removes them.
- Scenario: serve returns inside an embedding loop.
- Consequence: Later signals are routed to the obsolete stop event. The CLI closes its loop on exit.
- Sources: resources:row23
- Cleanup: no

## A-34 PHP status treats a live child PID as a ready proxy

- Location: `src/usr/local/pkg/pfblockerng.inc:12226`
- What is wrong: The supervisor writes its pidfile before module initialization or serving; pfb_dns_proxy_await_running and the widget check process identity only (also pfblockerng.inc:13087, pfb_dns_proxy.py:732).
- Scenario: A slow module boot or a boot that is about to fail binding.
- Consequence: Apply and the widget report readiness while the proxy cannot answer.
- Sources: claims-vs-code:row34, internal-interactions:25
- Cleanup: no

## A-35 Module deinit can outlast the rc script's five-second TERM grace

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:762`
- What is wrong: Deinit joins watchers serially (up to 5 s each), puts sentinels into bounded queues without timeout and takes the DB lock; pfblockerng.inc:4066-4095 sends KILL after 5 s.
- Scenario: A normal restart under SQLite contention or with a slow watcher.
- Consequence: Queued log entries and counter writes are lost.
- Sources: concurrency:17, internal-interactions:24
- Cleanup: no

## A-36 Failed module initialization uninstalls the shim without deinitializing the module

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:124`
- What is wrong: A late init exception triggers uninstall only; workers and listeners the module already started are not stopped.
- Scenario: init raises after starting threads, in a caller that catches the boot failure in-process.
- Consequence: Abandoned module threads stay alive. (resources row15 also cites the five-second KILL grace; see that entry.)
- Sources: failure-paths:46, resources:row15
- Cleanup: no

## A-37 A transient bind failure drops that address until restart

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:236`
- What is wrong: An address whose bind fails is skipped permanently while other addresses serve.
- Scenario: A port is briefly busy at start; later an apply sees a live PID and unchanged rc text (pfblockerng.inc:4131-4137) and leaves the process alone.
- Consequence: DNS (plain or DoT) on that address stays down until an unrelated restart.
- Sources: concurrency:23, failure-paths:14, state-consistency:17
- Cleanup: no

## A-38 Listener activation failure leaves untransferred sockets without cleanup

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:480`
- What is wrong: Ownership moves to asyncio piecemeal; if a later server or UDP transport fails, stop knows only the registered ones and serve's second finally has no sweep for the rest.
- Scenario: TCP activation succeeds and UDP or a later address fails.
- Consequence: Bound sockets stay open while an exception traceback or listener references are retained; a retry in a long-lived caller can find ports busy.
- Sources: concurrency:19, failure-paths:39, local-logic:59, resources:row13
- Cleanup: no

## A-39 Final reply encoding runs outside the guarded module operation

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:382`
- What is wrong: Encoding happens after reply callbacks have already recorded success.
- Scenario: A module supplies an invalid replacement, or one too large for the TCP length field.
- Consequence: TCP closes or the UDP task logs an exception; the client gets no DNS error after accounting recorded success.
- Sources: failure-paths:28
- Cleanup: no

## A-40 Supervisor restarts every five seconds without limit when no plain address binds

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:731`
- What is wrong: The generated supervisor retries forever; status checks a PID, not a DNS response.
- Scenario: All configured plain binds fail persistently.
- Consequence: Per-address diagnostics every cycle while the moved Resolver stays off the client port.
- Sources: failure-paths:45
- Cleanup: no

## A-41 Shim install mutates interpreter state before chdir, outside the rollback

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:449`
- What is wrong: install sets _saved, overwrites builtins and prepends sys.path before os.chdir, which is outside the cleanup try.
- Scenario: The module directory is missing or inaccessible.
- Consequence: The interpreter stays half-installed and a retry in the same process raises 'shim already installed'. test_install_failure_leaves_nothing_behind (test_unbound_shim.py:346-350) raises only after chdir succeeds. A fresh supervised process avoids it.
- Sources: claims-vs-code:row15, cleanup:row14, concurrency:20, external-contracts:row25, failure-paths:19, internal-interactions:21, local-logic:27, local-logic:54, project-rules:row17, resources:row14, sibling-parity:row19, state-consistency:21, test-honesty:row24, test-soundness:33
- Cleanup: no

## A-42 Shim leaves the process working directory changed after uninstall

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:463`
- What is wrong: Boot chdirs into the module directory and shutdown never restores the previous cwd.
- Scenario: A caller boots with a relative module directory, then boots again or opens relative paths.
- Consequence: The second boot resolves beneath the previous module directory; unrelated code opens files in the resolver directory.
- Sources: internal-interactions:35, local-logic:53
- Cleanup: no

## A-43 Uninstall leaves pfb_dnsbl_regex_rules in sys.modules

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:476`
- What is wrong: Only pfb_unbound is restored; its sibling import (pfb_unbound.py:57) survives.
- Scenario: A later in-process boot from another module directory.
- Consequence: Old regex helpers run while the new files' fingerprint is advertised as applied. Tests boot repeatedly in one interpreter.
- Sources: internal-interactions:22, local-logic:28, state-consistency:22
- Cleanup: no

## A-44 A second boot overwrites the saved stderr before the install guard rejects it

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:118`
- What is wrong: The caller saves sys.stderr before install raises 'already installed'.
- Scenario: Two boots in one interpreter.
- Consequence: Shutting down the first installation restores the module's redirected logger instead of the original stderr.
- Sources: concurrency:21, local-logic:29, state-consistency:31
- Cleanup: no

## A-45 Synchronous module callbacks block the single event loop

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:358`
- What is wrong: All listeners, handshake timers, signals and observer reads share one asyncio thread that runs module.operate synchronously; stderr is flushed synchronously (unbound_shim.py:83).
- Scenario: A slow regex, the module's sleep-and-retry logging fallback (pfb_unbound.py:3396) or a blocked log sink.
- Consequence: Unrelated DNS, DoT handshakes and timeouts stall together, unlike Unbound's multiple workers.
- Sources: concurrency:22, internal-interactions:34
- Cleanup: no

## A-46 Reload watcher can acknowledge a manifest generation it never applied

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:736`
- What is wrong: An apply can advance the manifest between the initial build and the reload thread reading its baseline (pfb_unbound.py:936); the control watcher likewise acknowledges a command present at its first read.
- Scenario: Apply races proxy startup.
- Consequence: PHP sees the new marker while old rules are served.
- Sources: concurrency:18
- Cleanup: no

## A-47 Module file can be replaced in place while the proxy imports it

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:456`
- What is wrong: The stage/save path (pfblockerng.sh:419) copies over the staged module file in place.
- Scenario: Proxy startup imports during publication.
- Consequence: Incomplete import; clients wait for the supervisor's next launch.
- Sources: concurrency:36
- Cleanup: no

## A-48 Independent module hosts sharing one module directory interfere

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:736`
- What is wrong: Each host runs its own watchers and generation state but writes markers with the same fixed temporary names.
- Scenario: Two hosts on one directory (the rc launcher normally stops its predecessor).
- Consequence: One host's acknowledgement can mask stale policy on the other.
- Sources: concurrency:38
- Cleanup: no

## A-49 stderr fallback checks directory writability, not the log file

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:107`
- What is wrong: The fallback root handler is chosen from directory access; init_standard later opens py_error.log specifically.
- Scenario: Writable directory but unusable log entry (wrong owner, directory at that path, full disk): no root handler and stderr redirected into logging, risking recursion via lastResort; or a writable file in a non-writable directory installs the stderr handler first and diagnostics go to dns_proxy.log.
- Consequence: Lost or misdirected diagnostics, possible logging recursion. The sink test stubs directory access only.
- Sources: concurrency:37, external-contracts:row40, failure-paths:24, internal-interactions:18, local-logic:75
- Cleanup: no

## A-50 Booting as unbound runs the module's host log rename on unified.log

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:736`
- What is wrong: The unchanged module's writable-log check (pfb_unbound.py:1612) renames a non-writable unified.log and retries unguarded; PHP (pfblockerng.inc:12537) excludes that log from ownership adjustment.
- Scenario: Proxy runs as unbound with root-owned host logs.
- Consequence: Boot can abort, or the current host log is archived.
- Sources: internal-interactions:17
- Cleanup: no

## A-51 Log trimming can miss the proxy's absolute host logs

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:118`
- What is wrong: The module writes absolute host log paths; trimming (pfblockerng.inc:5304) picks the chroot directory by existence, and staging creates it (pfblockerng.sh:410).
- Scenario: Observer disabled, mount absent, chroot directory present.
- Consequence: Age and line caps skip the active host logs.
- Sources: internal-interactions:19
- Cleanup: no

## A-52 Type and class mnemonics differ from native pythonmod

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:86`
- What is wrong: A partial mnemonic table renders registered types as TYPEn (CAA as TYPE257, TLSA as TYPE52) and non-IN classes as CLASSn (unbound_shim.py:184-189); native pythonmod uses sldns tables.
- Scenario: An ordinary CAA lookup.
- Consequence: qtype_str/get_q_type/get_o_type log different labels in reply and observer logs.
- Sources: claims-vs-code:row12, external-contracts:row19, internal-interactions:11, local-logic:31, local-logic:70, sibling-parity:row15
- Cleanup: no

## A-53 RRSIG grouping depends on wire order

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:211`
- What is wrong: A signature preceding its covered RRset forms its own RRset and is never reattached.
- Scenario: The same signed answer arrives signature-first.
- Consequence: Counts, first RRset type (get_o_type) and reply logging differ (RRSIG instead of A). test_unbound_shim.py:294-300 covers covered-first order only.
- Sources: claims-vs-code:row13, external-contracts:row21, internal-interactions:12, local-logic:30, sibling-parity:row16, state-consistency:19
- Cleanup: no

## A-54 Exported secure status constant has the wrong value

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:70`
- What is wrong: Shim exports secure = 4; in Unbound 1.24.2, 4 is secure-sentinel-fail and secure is 5.
- Scenario: A consumer uses the advertised secure constant (the shipped module imports only insecure and indeterminate).
- Consequence: Wrong status classification; the stub test cannot catch upstream drift.
- Sources: claims-vs-code:row14
- Cleanup: no

## A-55 qstate repinfo always carries client port zero

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:354`
- What is wrong: Both transports know the source port and send it in PROXYv2, but every module_qstate gets port 0.
- Scenario: A module callback reads repinfo.port.
- Consequence: False client metadata; the callback parity test builds a qstate with port 40000 itself (test_unbound_shim.py:136). Current logging uses only the address.
- Sources: claims-vs-code:row33, external-contracts:row26, local-logic:35, sibling-parity:row18
- Cleanup: no

## A-56 Unused client-port and query-flag arguments on qstate

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:327`
- What is wrong: Production constructors always pass port 0, and query flags copied onto qstate are never read by the module.
- Scenario: n/a.
- Consequence: Two argument paths and fields exist only for a test.
- Sources: cleanup:row7
- Cleanup: yes

## A-57 Cache and local reply provenance never reaches reply logging

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:411`
- What is wrong: All backend replies go through MODDONE and the generic reply callback; the registered cache/local callbacks (pfb_unbound.py:3849-3874) never fire.
- Scenario: Repeated (cached) lookups and local-data answers.
- Consequence: dns_reply.log loses 'cache' and 'local' categories; the Alerts page (pfblockerng_alerts.php:441, 1880) shows a changed distribution. The shim header discloses it; operator-facing limits do not.
- Sources: claims-vs-code:row21, internal-interactions:3, sibling-parity:row17, state-consistency:25
- Cleanup: no

## A-58 Cache/local callback registrations are retained but never invoked

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:103`
- What is wrong: The two registered callables never run.
- Scenario: n/a.
- Consequence: Registry entries and test expectations exist for dead callbacks; an acknowledgement would do.
- Sources: cleanup:row9
- Cleanup: yes

## A-59 A forwarded SERVFAIL is counted twice

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:411`
- What is wrong: MODDONE logs the parsed SERVFAIL via get_details_reply('reply') and sending it fires reply_servfail, which reaches the same counter (pfb_unbound.py:3522); for loopback clients normalization also defeats the reply-x dedupe on ordinary successes.
- Scenario: Non-loopback client with resolver statistics on gets an upstream SERVFAIL.
- Consequence: One query appears as a reply and a failure; a timeout counts once. The callback-selection test replaces the callback.
- Sources: failure-paths:26, internal-interactions:4, state-consistency:2
- Cleanup: no

## A-60 No-AAAA replies disappear from accounting

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:411`
- What is wrong: The NODATA reply has only an SOA; get_o_type reads SOA and the AAAA gate returns before the counter and reply log (pfb_unbound.py:2738, 3508-3521).
- Scenario: A no-AAAA decision for a client.
- Consequence: Correct answer, but no counter increment or reply row. test_frontend_e2e.py:111 checks only callback invocation.
- Sources: state-consistency:1
- Cleanup: no

## A-61 CNAME-derived block memo outlives the DNS record

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:370`
- What is wrong: MODDONE passes the backend chain and the module memoizes a target block under the original name (pfb_unbound.py:7567-7614); NEW consults the memo before Unbound.
- Scenario: The alias is changed to a permitted target.
- Consequence: The name stays blocked across TTL expiry and Unbound flushes until eviction or reload; the key is shared across types and views.
- Sources: state-consistency:4
- Cleanup: no

## A-62 Successful SafeSearch rewrites may skip the resolver counter

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:411`
- What is wrong: A rewrite finishing in NEW or the redirect MODDONE branch skips the normal MODDONE reply log, and the reply callback discards most reply-x events.
- Scenario: Compare counter deltas for a rewrite and an ordinary reply.
- Consequence: Those clients' queries appear to be uncounted (suspicion).
- Sources: state-consistency:35
- Cleanup: no

## A-63 SafeSearch final cache store is a no-op, so every request repeats both exchanges

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:110`
- What is wrong: The shim's store reports success without retaining an answer; the module's consumer is pfb_unbound.py:7354.
- Scenario: Repeated SafeSearch lookups.
- Consequence: Two proxy-to-Unbound transactions and two module passes per request.
- Sources: internal-interactions:9
- Cleanup: no

## A-64 Identity-plus-rcode dirty check misses in-place edits (AD stays set)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:373`
- What is wrong: The proxy relays original bytes when the reply object and rcode are unchanged; the module's post-restart SafeSearch branch sets rep.security insecure in place (pfb_unbound.py:7343-7359).
- Scenario: An upstream chain already containing the SafeSearch target and an address, with AD set.
- Consequence: The client sees AD although the module requested insecure; other in-place flag or section edits are likewise ignored.
- Sources: internal-interactions:10, local-logic:6, state-consistency:20
- Cleanup: no

## A-65 Raw RR lists and packed RRset data are independent copies

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:242`
- What is wrong: The rrset structure and the raw section lists used for encoding are separate.
- Scenario: A module edits an rrset's data or TTL in place.
- Consequence: The edit appears in rep but not in the encoded reply.
- Sources: local-logic:72
- Cleanup: no

## A-66 Rebuilt module messages drop TC and low rcode bits from flags

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:258`
- What is wrong: Only AA is preserved from rep.flags.
- Scenario: A module returns a truncated or negative message via flags with return_rcode 0.
- Consequence: Client sees a complete-looking NOERROR.
- Sources: local-logic:71
- Cleanup: no

## A-67 Local host overrides lose precedence to DNSBL decisions

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:358`
- What is wrong: The embedded module previously had a separate local-reply path; now the module answers at NEW before Unbound's local zones and views.
- Scenario: A host override whose name also matches a block list.
- Consequence: The sinkhole address replaces the configured local answer.
- Sources: internal-interactions:2
- Cleanup: no

## A-68 No-baked SafeSearch negative target loses rcode and authority SOA

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:401`
- What is wrong: Only target answers are copied.
- Scenario: Target is NXDOMAIN/NODATA and no baked address is configured.
- Consequence: Client gets a successful lone CNAME without negative-caching data; the no-baked test pins the CNAME but not the authority.
- Sources: local-logic:5
- Cleanup: no

## A-69 DoT setup errors outside DotConfigError abort plain DNS startup

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:102`
- What is wrong: Only binascii.Error, ParseError/OSError and load_cert_chain errors become DotConfigError. Not covered: TemporaryDirectory creation and PEM writes (OSError, lines 100-108); non-ASCII base64 (ValueError, line 45-46); an all-decimal tlsport beyond Python's int-string limit (ValueError, line 86); an unknown XML encoding (LookupError, line 66). _dot_setup (pfb_dns_proxy.py:702) catches only DotConfigError and runs before the first plain bind.
- Scenario: Full or unwritable temp filesystem, or a damaged certificate field or port in config.xml.
- Consequence: A DoT-only problem takes down plain UDP and TCP; the rc supervisor restarts every five seconds.
- Sources: claims-vs-code:row5, cleanup:row26, cleanup:row27, concurrency:34, external-contracts:row17, external-contracts:row18, failure-paths:1, failure-paths:2, failure-paths:3, failure-paths:4, internal-interactions:14, internal-interactions:15, local-logic:22, local-logic:23, local-logic:24, project-rules:row18, resources:row16, resources:row18, security:row15, sibling-parity:row1, sibling-parity:row2, state-consistency:18, test-honesty:row23
- Cleanup: no

## A-70 Private key PEM left on disk if the process dies during DoT staging

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:102`
- What is wrong: TemporaryDirectory cleanup covers exceptions, not termination; staging happens before SIGTERM handling.
- Scenario: SIGTERM/kill between writing the key and leaving the context.
- Consequence: The temporary directory with the private key survives; later starts never reclaim it.
- Sources: concurrency:33, state-consistency:37
- Cleanup: no

## A-71 A missing intermediate CA silently shortens the chain

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:55`
- What is wrong: Chain traversal ends successfully when a referenced CA is absent.
- Scenario: A configured but deleted intermediate.
- Consequence: DoT is announced but root-only clients cannot build the chain; the broken-chain test checks the PEM list, not a verified connection.
- Sources: failure-paths:5
- Cleanup: no

## A-72 Duplicate CA refids select a different CA than pfSense

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:52`
- What is wrong: Duplicate CA refids resolve to the last entry (certificate refids to the first); pfSense walks in config order.
- Scenario: An imported config with duplicate refids.
- Consequence: The proxy serves a different chain; clients may fail validation.
- Sources: external-contracts:row37, local-logic:73
- Cleanup: no

## A-73 Certificate, chain or TLS port changes do not restart the proxy

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:724`
- What is wrong: TLS material and port are read from config.xml once at start; the rc command carries only the XML path and DoT switch and ensure-running compares rc text (pfblockerng.inc:4039-4040, 4135-4143).
- Scenario: Certificate renewed under the same refid, tlsport changed, or a temporary certificate error fixed.
- Consequence: The old certificate or port stays live (or TLS stays off) until an unrelated restart.
- Sources: claims-vs-code:row26, internal-interactions:16, state-consistency:16
- Cleanup: no

## A-74 Decoded DoT settings, including the private key, are retained for the service lifetime

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:697`
- What is wrong: _dot_setup returns the whole DotSettings; serve only reads the port, but the coroutine keeps the key PEM.
- Scenario: n/a.
- Consequence: An unnecessary second in-memory copy of the key; returning port and context would let it be released.
- Sources: cleanup:row28, resources:row17
- Cleanup: yes

## A-75 tlsport is converted to int twice

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:86`
- What is wrong: A valid decimal port string is converted twice, against the project's normalize-once rule (coding.md:28). The row also cites the overlong-port ValueError covered by the DoT setup entry.
- Scenario: n/a.
- Consequence: Duplicated conversion.
- Sources: project-rules:row12
- Cleanup: yes

## A-76 Test gap: line-wrapped certificate base64 normalization unpinned

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfsense_dot.py:40`
- What is wrong: All base64 fixtures are unwrapped.
- Scenario: Removing whitespace normalization.
- Consequence: Valid line-wrapped certificates would disable DoT without a failing test.
- Sources: test-honesty:row22
- Cleanup: no

## A-77 Appliance cannot select the forwarding-only (no-module) proxy

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:687`
- What is wrong: The CLI implements --no-module but the rc command (pfblockerng.inc:4061) never emits it and the Resolver move (line 12532) is gated on DNSBL mode. No-module tests build argv themselves.
- Scenario: pfB-DNS wanted with DNSBL disabled, or a retained moved-Resolver snapshot after DNSBL is disabled.
- Consequence: The owner-required mode is unreachable; the snapshot case runs module mode on stale data or fails on missing files. The PR body omits the mode.
- Sources: claims-vs-code:row1, cleanup:row1, internal-interactions:26, sibling-parity:row21
- Cleanup: no

## A-78 UI keeps the superseded DNSBL checkbox and the smoke test pins it

- Location: `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873`
- What is wrong: The old checkbox, key and positive placement assertion (tests/smoke/ui/test_render_smoke.py:2009) remain.
- Scenario: Implementing the amended issue's pfB-DNS tab.
- Consequence: The existing UI test fails.
- Sources: claims-vs-code:row2
- Cleanup: no

## A-79 Listener topology contradicts the issue's acceptance oracle

- Location: `src/usr/local/pkg/pfblockerng.inc:12488`
- What is wrong: The issue sets the Resolver to 5353 only; implementation and test_unbound_clause_shape.py:128 expect 5353 and plain 5354 on both loopbacks.
- Scenario: Checking the issue's acceptance criteria.
- Consequence: Spec and shipped topology disagree.
- Sources: claims-vs-code:row3
- Cleanup: no

## A-80 Skip allowlist misses the new no-module privilege tests

- Location: `tests/dns_proxy/test_privilege_drop.py:254`
- What is wrong: Both no-module parameters skip on non-root; tests/skip-allowlist.txt:80-81 lists only the module-enabled IDs; .github/workflows/test.yml:168 fails on unlisted skips.
- Scenario: A non-root CI pytest run.
- Consequence: The skip gate fails after pytest passes (testing.md:70).
- Sources: claims-vs-code:row4, project-rules:row1, internal-interactions:20, test-soundness:1
- Cleanup: no

## A-81 Privilege drop always clears supplementary groups

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:153`
- What is wrong: setgroups([]) is used instead of the target user's groups; test_privilege_drop.py:249 expects an empty list.
- Scenario: Files readable only via a supplementary group of the target user.
- Consequence: Those files become inaccessible; root-to-root runs change identity state.
- Sources: claims-vs-code:row16
- Cleanup: no

## A-82 Claim that no UDP datagram is lost during module boot is too strong

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:208`
- What is wrong: Binding before boot only buffers in each address's finite kernel receive queue.
- Scenario: Sustained traffic during a long boot.
- Consequence: Datagrams beyond queue capacity are lost and clients time out.
- Sources: claims-vs-code:row17, resources:row20
- Cleanup: no

## A-83 Local replies' OPT keeps only DO and always advertises 1232

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:247`
- What is wrong: Locally built replies drop all option data and advertise 1232 regardless of the request; the 'echoes EDNS' test checks only the record type. The chase uses the same reduced OPT.
- Scenario: A client sending options or a different size.
- Consequence: The response EDNS differs from the claimed echo.
- Sources: claims-vs-code:row19
- Cleanup: no

## A-84 'Standard library only' claim omits the hosted module's maxminddb

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:52`
- What is wrong: pfb_unbound.py:474, 2164 import maxminddb and gate GeoIP enrichment on it.
- Scenario: n/a.
- Consequence: Claim accurate for the front end only.
- Sources: claims-vs-code:row22
- Cleanup: no

## A-85 Socket-census tests discard extra listeners before asserting 'only loopback'

- Location: `tests/dns_proxy/test_unbound_clause_shape.py:74`
- What is wrong: The census keeps only exact loopback addresses before an equality check, and ignores docker exec failures (line 70) as an empty table; the live smoke test (tests/smoke/test_smoke_dns_proxy.py:165) also drops ports outside 53/853/5353/5354.
- Scenario: A wildcard or non-loopback listener alongside the expected sockets, or a failing docker exec.
- Consequence: Loss of loopback confinement passes; a read failure shows up as a layout mismatch without cause.
- Sources: claims-vs-code:row23, cleanup:row38, failure-paths:34, local-logic:38, project-rules:row15, security:row14, test-honesty:row40, test-soundness:19
- Cleanup: no

## A-86 Resolver move preserves custom interface directives

- Location: `src/usr/local/pkg/pfblockerng.inc:12443`
- What is wrong: Only textual loopback conflicts are checked (also line 12495).
- Scenario: A custom non-loopback listener on another port, or an expanded IPv6 loopback spelling.
- Consequence: 'Unbound limited to loopback' is not guaranteed.
- Sources: claims-vs-code:row24
- Cleanup: no

## A-87 NAT redirect and fallback addresses assume port 53

- Location: `src/usr/local/pkg/pfblockerng.inc:894`
- What is wrong: NAT always redirects to 53; a nonstandard Resolver port moves the proxy; the unassigned-interface fallback 127.0.0.1:53 now belongs to the proxy (lines 907, 4037).
- Scenario: Nonstandard listen port, or unassigned-interface IPv4 rule.
- Consequence: The documented 'still reach Unbound unfiltered' limitation is wrong.
- Sources: claims-vs-code:row25
- Cleanup: no

## A-88 Name decoder bounds compression-pointer hops by the label limit

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:224`
- What is wrong: A 127-hop cap stands in for the 127-label bound, but hops and labels are independent (comments at lines 77 and 221 misstate both the accepted range and why traversal terminates).
- Scenario: A valid backward-only chain of more than 127 hops expanding to a short name.
- Consequence: FORMERR, or SERVFAIL for an upstream reply in module mode.
- Sources: claims-vs-code:row27, external-contracts:row34, local-logic:37, resources:row21
- Cleanup: no

## A-89 Live smoke test does not establish concurrent handling

- Location: `tests/smoke/test_smoke_dns_proxy.py:928`
- What is wrong: Two SSH query jobs in a thread pool may be serialized at the proxy.
- Scenario: Serialized handling.
- Consequence: The 'simultaneous live case' claim is not certified.
- Sources: claims-vs-code:row28
- Cleanup: no

## A-90 Attribution claims need qualification

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:84`
- What is wrong: Attribution uses the first mesh reply; a fetch with no waiting client is reported with an empty address and attributed to 127.0.0.1; coalesced or cached queries get no per-client row (test_integration_unbound.py:634).
- Scenario: Coalesced or prefetch resolutions.
- Consequence: 'Attributed to the real client' overstates.
- Sources: claims-vs-code:row10
- Cleanup: no

## A-91 Comment that Unbound clears AA on every reply is inaccurate

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:30`
- What is wrong: Unbound 1.24.2 preserves AA for authoritative replies and sets it for local aliases.
- Scenario: n/a.
- Consequence: Misleading rationale; the observer is still needed.
- Sources: claims-vs-code:row11
- Cleanup: no

## A-92 'Every FORMERR is header-only' holds only for local guards

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:332`
- What is wrong: Upstream FORMERR with a question or EDNS is relayed byte for byte (line 415).
- Scenario: n/a.
- Consequence: Callers cannot infer the rule for all replies.
- Sources: claims-vs-code:row36
- Cleanup: no

## A-93 'Exits only when no plain address binds' omits other exits

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:38`
- What is wrong: Privilege-drop and module-init failures also terminate after a successful bind (line 735).
- Scenario: n/a.
- Consequence: Documentation inaccurate.
- Sources: claims-vs-code:row35
- Cleanup: no

## A-94 Wildcard UDP listener loses the real destination address

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:578`
- What is wrong: UDP takes getsockname() of the listening socket; TCP gets the accepted socket's real address.
- Scenario: A CLI wildcard listener on a multihomed host.
- Consequence: PROXYv2 destination is the wildcard, defeating interface-specific policy; reply source follows routing. The rc service binds explicit addresses.
- Sources: external-contracts:row13, internal-interactions:39, local-logic:15, sibling-parity:row22, state-consistency:23
- Cleanup: no

## A-95 IPv4/IPv6 wildcard UDP and TCP disagree on V6ONLY

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:216`
- What is wrong: create_server makes TCP IPv6-only; the raw IPv6 UDP socket inherits the dual-stack default.
- Scenario: Both wildcard families on Linux.
- Consequence: The other family's UDP bind conflicts and bind_all discards that address's working TCP socket.
- Sources: external-contracts:row14, local-logic:67
- Cleanup: no

## A-96 PROXYv2 header can push a UDP request past the send limit

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:624`
- What is wrong: 28 or 52 header bytes are added; no TCP fallback after a send error.
- Scenario: A large client datagram near 65,507 bytes or above FreeBSD's 9,216-byte default send space.
- Consequence: An ordinary query fails as SERVFAIL.
- Sources: external-contracts:row16, resources:row8
- Cleanup: no

## A-97 Pipelined TCP queries are processed serially

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:543`
- What is wrong: The handler resolves one frame before reading the next.
- Scenario: A fast local query pipelined behind a slow forwarded one.
- Consequence: Head-of-line latency (RFC 7766 §6.2.1.1); UDP has none.
- Sources: sibling-parity:row11
- Cleanup: no

## A-98 Stream admission counts handlers, not accepted descriptors

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:480`
- What is wrong: Admission runs in the stream callback after asyncio accepted the socket and created its transport.
- Scenario: Pending accepts and closing transports across listeners.
- Consequence: Descriptors and buffers exceed the 128 cap.
- Sources: resources:row22
- Cleanup: no

## A-99 One client can occupy the whole shared connection or UDP budget

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:523`
- What is wrong: Caps are global; active TCP sessions renew indefinitely (also line 567).
- Scenario: A single reachable client opens many connections or queries.
- Consequence: Other clients are refused.
- Sources: security:row6
- Cleanup: no

## A-100 Queued UDP output is not bounded

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:584`
- What is wrong: CPython queues datagrams on would-block; no output pressure handling and udp_inflight is already decremented.
- Scenario: Repeated would-block sends.
- Consequence: Listener memory grows past the 512-query bound (suspicion).
- Sources: resources:row7
- Cleanup: no

## A-101 Client UDP send failures are not reported

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:584`
- What is wrong: No error_received handler.
- Scenario: Kernel reports a send failure after a block was counted and logged.
- Consequence: Client times out with no send diagnostic.
- Sources: failure-paths:25
- Cleanup: no

## A-102 Bind error for a hostname lookup reports the wrong message

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:224`
- What is wrong: socket.gaierror's EAI code is passed to os.strerror.
- Scenario: A listen hostname fails to resolve.
- Consequence: An unrelated or unknown error is logged while the address is skipped.
- Sources: failure-paths:41, local-logic:57
- Cleanup: no

## A-103 Mixed UDP/TCP Listener with a TLS context serves plain UDP

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:480`
- What is wrong: serve_listeners starts TLS on TCP but plain UDP on the same address.
- Scenario: A caller passes a mixed listener with TLS (the DoT caller binds TCP only).
- Consequence: Silent plain service on the TLS address.
- Sources: local-logic:79
- Cleanup: no

## A-104 Malformed upstream specification is accepted

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:183`
- What is wrong: Brackets are stripped independently, accepting unmatched brackets and empty hosts.
- Scenario: --upstream '[' or '[]:53'.
- Consequence: Unintended endpoint or repeated query-time failure instead of a configuration error.
- Sources: local-logic:26
- Cleanup: no

## A-105 Observer report collection raises when mesh reply metadata is absent

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:85`
- What is wrong: A mesh entry without query_reply (or no mesh_info) raises while building the report; the shipped consumer (pfb_unbound.py:3904) already handles absent metadata. The sender's datagram test always supplies a mesh reply.
- Scenario: Resolver-originated or unattributed resolution.
- Consequence: The whole report is dropped instead of being attributed to the resolver.
- Sources: concurrency:35, failure-paths:43, test-honesty:row7
- Cleanup: no

## A-106 Observer report qname is not validated as a DNS name

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:275`
- What is wrong: Only presentation string length/type is checked.
- Scenario: A whitespace-only or invalid presentation name.
- Consequence: The name helper turns it into 'Unknown' and a counter/row is created; building qname or qname_list from it can raise.
- Sources: failure-paths:42, local-logic:82
- Cleanup: no

## A-107 Observer callback registration exceptions escape init

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:55`
- What is wrong: A missing registration API or an exception from it is not guarded (pfb_unbound.py:1575 guards both).
- Scenario: A pythonmod without the callback API.
- Consequence: Unbound may fail to start.
- Sources: failure-paths:22
- Cleanup: no

## A-108 Test gap: observer socket-setup failure and false registration

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:52`
- What is wrong: The fixture always creates the socket and the registrar always returns true.
- Scenario: Losing either startup warning or the return that lets Unbound start.
- Consequence: Telemetry silently off, or resolver startup blocked, without a failing test.
- Sources: project-rules:row11, test-honesty:row5, test-honesty:row6
- Cleanup: no

## A-109 Observer entry points lack type annotations

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:24`
- What is wrong: Five new Unbound entry points have no annotations and no postponed-annotations import (lang-python.md:5-6).
- Scenario: mypy runs.
- Consequence: Signatures unchecked.
- Sources: project-rules:row10
- Cleanup: no

## A-110 Malformed-report warning never re-arms

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:319`
- What is wrong: The process-wide flag is set once.
- Scenario: A later, different schema mismatch.
- Consequence: All its reports are lost without a diagnostic.
- Sources: state-consistency:30
- Cleanup: no

## A-111 Observer teardown keeps the closed socket and warning flag

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:62`
- What is wrong: Neither is reset on deinit.
- Scenario: Re-initialization that cannot allocate a socket, or a successful one.
- Consequence: Stale closed reference; diagnostics not re-armed.
- Sources: local-logic:74
- Cleanup: no

## A-112 Observer reports go to whoever owns the socket path

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:92`
- What is wrong: Client IP, name and raw EDNS are sent to the relative path; the receiver treats socket access as authority.
- Scenario: An actor with write access to the runtime directory.
- Consequence: Reports redirected or forged; the trust boundary is the shared unbound UID.
- Sources: security:row10
- Cleanup: no

## A-113 Backend trusts PROXY metadata from any local process

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/proxyv2.py:12`
- What is wrong: The loopback backend port (pfblockerng.inc:12489) accepts PROXY headers from any local process.
- Scenario: Another local process connects to the backend port.
- Consequence: Forged client identity in logs and address-based policy.
- Sources: security:row5
- Cleanup: no

## A-114 Writable staged module directory can influence a root start

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:448`
- What is wrong: Modules and directory are owned by unbound (pfblockerng.sh:408-420); a manual root CLI start imports them outside the chroot.
- Scenario: A party able to modify those files.
- Consequence: Code execution as root on manual invocation.
- Sources: security:row4
- Cleanup: no

## A-115 Observer reports omit the extended rcode

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:291`
- What is wrong: Only flags reach the receiving callback.
- Scenario: Extended error whose low nibble resembles an ordinary rcode.
- Consequence: Wrong classification when other signals are present.
- Sources: local-logic:66
- Cleanup: no

## A-116 Message.rcode ignores the extended rcode bits

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:116`
- What is wrong: Only the header nibble is exposed; from_message removes OPT.
- Scenario: Relayed BADVERS.
- Consequence: Policy and accounting see NOERROR.
- Sources: external-contracts:row33, local-logic:36
- Cleanup: no

## A-117 Malformed typed RDATA accepted on the local path

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:245`
- What is wrong: Types outside the name-layout table, even fixed-width address types, accept any RDATA length; trailing bytes are ignored at line 293.
- Scenario: A parseable query with a malformed typed record.
- Consequence: Local policy treats it as normal instead of FORMERR.
- Sources: failure-paths:44
- Cleanup: no

## A-118 name_from_rdata ignores trailing bytes

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:195`
- What is wrong: One name is read and the remaining offset ignored.
- Scenario: Single-name RDATA with trailing data (current CNAME producer validates).
- Consequence: Malformed value accepted.
- Sources: local-logic:32
- Cleanup: no

## A-119 TXT presentation parsing uses shell quoting, not DNS escapes

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:341`
- What is wrong: shlex does not implement \DDD decimal escapes.
- Scenario: A module returns escaped TXT text.
- Consequence: Different bytes on the wire.
- Sources: external-contracts:row22, local-logic:33, state-consistency:36
- Cleanup: no

## A-120 Legacy compressed names in RDATA are not canonicalized

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:245`
- What is wrong: RP, AFSDB and similar types are missing from the layout table.
- Scenario: Shim exposes or rebuilds such records.
- Consequence: Packet-relative pointers survive and can point elsewhere after rebuild.
- Sources: external-contracts:row23
- Cleanup: no

## A-121 TTLs with the top bit set are not normalized

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:376`
- What is wrong: Full 32-bit range accepted and reported.
- Scenario: Received TTL >= 2^31.
- Consequence: Module reply metadata uses an unnormalized TTL.
- Sources: external-contracts:row24
- Cleanup: no

## A-122 qname_str formatting differs from native dname_str

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:170`
- What is wrong: The reversible presentation form is used instead of Unbound's display formatter.
- Scenario: Names with non-hostname octets.
- Consequence: Proxy-side names differ from native observer names in logs and lookups.
- Sources: external-contracts:row20
- Cleanup: no

## A-123 Pointer may target the header or unrelated data

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:224`
- What is wrong: Any backward offset that parses is accepted.
- Scenario: A crafted question.
- Consequence: Local resolver processes a name a conforming parser rejects.
- Sources: external-contracts:row43
- Cleanup: no

## A-124 TXT aggregate RDLENGTH overflow raises struct.error

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:281`
- What is wrong: Per-string length is checked but not the 16-bit total.
- Scenario: Many valid-sized strings.
- Consequence: struct.error after the ValueError handler instead of returning False.
- Sources: local-logic:34
- Cleanup: no

## A-125 Case-folded compression keys change owner casing

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:315`
- What is wrong: A later mixed-case owner adopts an earlier casing.
- Scenario: Synthesized records with differently cased owners.
- Consequence: Presentation case changes on encoding.
- Sources: local-logic:56
- Cleanup: no

## A-126 Negative module IDs alias the last slots

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:312`
- What is wrong: Python negative indexing.
- Scenario: ID < 0 (shipped caller uses 0).
- Consequence: Wrong slot instead of an error.
- Sources: local-logic:62
- Cleanup: no

## A-127 Negative offsets index from buffer end

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:198`
- What is wrong: The internal label reader accepts negative offsets.
- Scenario: Internal caller passes a negative offset.
- Consequence: Wrong data instead of invalid-offset error.
- Sources: local-logic:63
- Cleanup: no

## A-128 Presentation formatter permits empty non-root labels

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:144`
- What is wrong: Empty label in the list.
- Scenario: Caller supplies an empty label.
- Consequence: Output collapses to root or cannot be parsed back.
- Sources: local-logic:64
- Cleanup: no

## A-129 DNSMessage question and default_ttl are accepted but ignored

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:284`
- What is wrong: The shipped module never passes them; set_return_msg ignores both (fifth constructor parameter and per-message question list at line 261).
- Scenario: An extension relies on pythonmod semantics.
- Consequence: Silent different behaviour; the parameters and fields are dead weight.
- Sources: cleanup:row6, local-logic:65
- Cleanup: no

## A-130 Scoped IPv6 text loses its scope in AAAA

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:357`
- What is wrong: IPv6Address accepts a scope that packing drops.
- Scenario: An interface-scoped link-local value.
- Consequence: Silently unscoped record.
- Sources: local-logic:78
- Cleanup: no

## A-131 ExtState wrapper and 16-slot list are unneeded

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:308`
- What is wrong: Only ID zero is used; only a test reads slot 1.
- Scenario: n/a.
- Consequence: Extra class, constant and an allocation per query.
- Sources: cleanup:row2
- Cleanup: yes

## A-132 Per-record TTL list and copied signature data are unread

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:130`
- What is wrong: rr_ttl entries, signature payload/TTL writes and rrsig_count are never read beyond data.count.
- Scenario: n/a.
- Consequence: Two dead fields and per-record work.
- Sources: cleanup:row3
- Cleanup: yes

## A-133 Unused section counts, rrset_count and authoritative field

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:160`
- What is wrong: Only an_numrrsets is read.
- Scenario: n/a.
- Consequence: Four dead values.
- Sources: cleanup:row4
- Cleanup: yes

## A-134 Test-only qname wire and qclass_str properties

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:175`
- What is wrong: Only tests consume them.
- Scenario: n/a.
- Consequence: About eight dead lines.
- Sources: cleanup:row5
- Cleanup: yes

## A-135 Unread environment fields and initial values

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:319`
- What is wrong: cfg/worker never read; initial no_cache_store and rep.security unread by the proxy.
- Scenario: n/a.
- Consequence: Dead fields.
- Sources: cleanup:row8
- Cleanup: yes

## A-136 Unused flag mappings, security enums and constants

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:43`
- What is wrong: Table maps seven flags the module never supplies; several enums and MODULE_WAIT_SUBQUERY unused; test_unbound_shim.py:24 derives names from type-checking imports.
- Scenario: n/a.
- Consequence: Larger surface than needed.
- Sources: cleanup:row10
- Cleanup: yes

## A-137 RR type and class numbers duplicated between shim and dnswire

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:29`
- What is wrong: Same constants declared twice; standalone TYPE_SRV.
- Scenario: n/a.
- Consequence: Duplication.
- Sources: cleanup:row11
- Cleanup: yes

## A-138 Optional fallback question and its error path are unused

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:248`
- What is wrong: The sole caller always supplies the fallback.
- Scenario: n/a.
- Consequence: Dead error path.
- Sources: cleanup:row12
- Cleanup: yes

## A-139 Builtins save/restore and reinstall guard exist for the test interpreter

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:428`
- What is wrong: The service installs once and exits.
- Scenario: n/a.
- Consequence: About 30 lines that could move to the fixture.
- Sources: cleanup:row13
- Cleanup: yes

## A-140 stop and on_ready parameters are test-only

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:711`
- What is wrong: Shipped entry always uses signals and logs endpoints.
- Scenario: n/a.
- Consequence: About ten lines and branches.
- Sources: cleanup:row15
- Cleanup: yes

## A-141 Per-instance UDP/TCP cap overrides are test-only

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:303`
- What is wrong: No production caller sets them.
- Scenario: n/a.
- Consequence: Two parameters and fields.
- Sources: cleanup:row16
- Cleanup: yes

## A-142 Upstream is parsed twice

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:690`
- What is wrong: parse_args validates and discards; serve parses again.
- Scenario: n/a.
- Consequence: Duplicate conversion and error path.
- Sources: cleanup:row17
- Cleanup: yes

## A-143 proxy_endpoints converts addresses to strings that proxyv2 reparses

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:170`
- What is wrong: Addresses are parsed, stringified and parsed again.
- Scenario: n/a.
- Consequence: Two extra parses per UDP query.
- Sources: cleanup:row18
- Cleanup: yes

## A-144 Message.opcode and make_opt size are test-only

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:119`
- What is wrong: Only tests read them.
- Scenario: n/a.
- Consequence: Dead API.
- Sources: cleanup:row19
- Cleanup: yes

## A-145 Full DnsMsg built per upstream report though only flags are read

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:294`
- What is wrong: Callback reads only response.rep.flags (pfb_unbound.py:3928).
- Scenario: n/a.
- Consequence: Unneeded work per report.
- Sources: cleanup:row20
- Cleanup: yes

## A-146 Observer encodes every EDNS option though only EDE is used

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:89`
- What is wrong: _parse_ede_options keeps only code 15.
- Scenario: n/a.
- Consequence: Larger payload and encoding work per reply.
- Sources: cleanup:row21
- Cleanup: yes

## A-147 Observer socket created when Resolver forwarding is off

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:746`
- What is wrong: PHP (pfblockerng.inc:12290) never loads the sender in that mode.
- Scenario: n/a.
- Consequence: Unneeded socket lifecycle.
- Sources: cleanup:row23
- Cleanup: yes

## A-148 Duplicate 'no reply from Unbound' warning code

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:359`
- What is wrong: Both paths log the same warning after the same call.
- Scenario: n/a.
- Consequence: Duplication.
- Sources: cleanup:row24
- Cleanup: yes

## A-149 quiet_boot fixture duplicated

- Location: `tests/dns_proxy/test_listen_errors.py:51`
- What is wrong: Repeated in test_upstream_observer.py:377 and test_dot.py:230.
- Scenario: n/a.
- Consequence: 15-25 duplicate lines.
- Sources: cleanup:row29
- Cleanup: yes

## A-150 Small test helpers duplicated

- Location: `tests/dns_proxy/test_integration_unbound.py:149`
- What is wrong: _free_port, _answers, _framed, UDP collector and raw-header helpers repeated.
- Scenario: n/a.
- Consequence: 20-30 duplicate lines.
- Sources: cleanup:row30
- Cleanup: yes

## A-151 Docker image bootstrap duplicated across fixtures

- Location: `tests/dns_proxy/test_unbound_clause_shape.py:82`
- What is wrong: Both fixtures probe, inspect and build the image.
- Scenario: n/a.
- Consequence: One redundant copy.
- Sources: cleanup:row31
- Cleanup: yes

## A-152 Clause-shape test reasserts the PHP test's literal

- Location: `tests/dns_proxy/test_unbound_clause_shape.py:113`
- What is wrong: Exercises neither PHP nor Unbound.
- Scenario: n/a.
- Consequence: Redundant test.
- Sources: cleanup:row32
- Cleanup: yes

## A-153 Redundant PROXYv2 signature and length assertions

- Location: `tests/dns_proxy/test_proxyv2.py:17`
- What is wrong: Full vectors already check these bytes.
- Scenario: n/a.
- Consequence: About eight redundant lines.
- Sources: cleanup:row33
- Cleanup: yes

## A-154 Tests of the test suite's log predicate

- Location: `tests/dns_proxy/test_connection_limits.py:415`
- What is wrong: Artificial errors exercise the helper, not the proxy.
- Scenario: n/a.
- Consequence: 30-40 lines.
- Sources: cleanup:row34
- Cleanup: yes

## A-155 Nested pytest run for the hang-guard self-test

- Location: `tests/dns_proxy/test_hostile.py:243`
- What is wrong: A second pytest process spins until the alarm.
- Scenario: n/a.
- Consequence: Startup cost in the proxy suite.
- Sources: cleanup:row35
- Cleanup: yes

## A-156 CLI help and test constants reference the prototype

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:671`
- What is wrong: --help cites the prototype issue; frontend_constants.py:13 names PROTO_DIR.
- Scenario: n/a.
- Consequence: Stale naming.
- Sources: cleanup:row36
- Cleanup: yes

## A-157 No-module cap tests duplicate the module-mode cap tests

- Location: `tests/dns_proxy/test_no_module.py:175`
- What is wrong: Admission runs before module state is inspected.
- Scenario: n/a.
- Consequence: About 50 lines.
- Sources: cleanup:row39
- Cleanup: yes

## A-158 frontend_helpers lowercases the question name twice

- Location: `tests/dns_proxy/frontend_helpers.py:117`
- What is wrong: Two lookups each lowercase (coding.md:28).
- Scenario: n/a.
- Consequence: Duplicated computation.
- Sources: project-rules:row13
- Cleanup: yes

## A-159 Wall-clock ceilings used as correctness assertions in test_hostile

- Location: `tests/dns_proxy/test_hostile.py:93`
- What is wrong: Parser tests require < 50 ms elapsed (also line 113-114), including fixture construction; claims-vs-code row29 also cites the fixed sleep at line 168.
- Scenario: A descheduled CI worker.
- Consequence: Correct code fails; slow code passes on fast hardware (testing.md:42).
- Sources: claims-vs-code:row29, concurrency:29, local-logic:80, project-rules:row2, resources:row29, test-soundness:9
- Cleanup: no

## A-160 test_hostile UDP flood/cap test relies on 300 ms timing

- Location: `tests/dns_proxy/test_hostile.py:165`
- What is wrong: Admission of all ten before a slot reopens and absence of a later reply both depend on 300 ms windows.
- Scenario: Runner pause.
- Consequence: Flaky counts; a late fifth reply escapes detection.
- Sources: concurrency:25, project-rules:row3
- Cleanup: no

## A-161 Connection-limit tests depend on real short deadlines

- Location: `tests/dns_proxy/test_connection_limits.py:253`
- What is wrong: A 200 ms idle client must stay admitted while another connects; TCP connect completion is taken as server-side admission; the completion queue is unlabelled; similar real deadlines at line 363, test_hostile.py:156/210, test_frontend_e2e.py:459.
- Scenario: Scheduler delay.
- Consequence: False failures or passes (testing.md:42 controlled clocks).
- Sources: concurrency:30, project-rules:row9, test-soundness:11
- Cleanup: no

## A-162 Concurrency regression test cannot show the requests overlapped

- Location: `tests/dns_proxy/test_integration_unbound.py:218`
- What is wrong: A 300 ms authoritative delay (frontend_helpers.py:157) and back-to-back sends are the only evidence; logs prove receipt only (test at line 453/467).
- Scenario: A serialized frontend.
- Consequence: The overlap regression passes undetected.
- Sources: concurrency:24, project-rules:row5, test-soundness:10, test-honesty:row36
- Cleanup: no

## A-163 Docker integration image is not pinned

- Location: `tests/dns_proxy/test_integration_unbound.py:176`
- What is wrong: Reuse keyed only on a fixed tag; cold builds use a floating Debian base and unpinned packages; host networking, no chroot, empty username; signature comparison uses constants, not a second run with the module inside Unbound.
- Scenario: Warm versus cold hosts.
- Consequence: Different Unbound versions under one test ID; results do not establish appliance equivalence.
- Sources: claims-vs-code:row30, external-contracts:row32, state-consistency:27, test-soundness:17
- Cleanup: no

## A-164 Free-port helpers release the reservation before use and probe TCP only

- Location: `tests/dns_proxy/dot_helpers.py:23`
- What is wrong: dot_helpers.free_port and test_integration_unbound.py:149 close the probe before binding and never check UDP.
- Scenario: Parallel xdist workers or an existing UDP service.
- Consequence: Startup failures, or a 'dead' UDP upstream that answers.
- Sources: concurrency:26, external-contracts:row29, failure-paths:33, internal-interactions:30, local-logic:42, project-rules:row19, resources:row30, state-consistency:28, test-soundness:6
- Cleanup: no

## A-165 hang_guard discards the outer interval timer

- Location: `tests/dns_proxy/hang_guard.py:26`
- What is wrong: setitimer replaces any previous remaining time and interval; teardown disarms and restores only the handler; a malformed interval raises after the handler swap but before the finally.
- Scenario: An outer pytest or runner watchdog.
- Consequence: The outer deadline disappears for the rest of the worker.
- Sources: cleanup:row37, concurrency:27, external-contracts:row31, internal-interactions:31, local-logic:43, resources:row28, state-consistency:26, test-soundness:13
- Cleanup: no

## A-166 hang_guard's one-shot TimeoutError can be swallowed by code under test

- Location: `tests/dns_proxy/hang_guard.py:24`
- What is wrong: The alarm raises ordinary TimeoutError once; production catches it (pfb_dns_proxy.py:541, 626, 655); zero disables the guard.
- Scenario: Alarm lands inside a handled wait.
- Consequence: Deadline becomes a normal failure response or silence and no second alarm fires; the self-test only covers an unhandled loop.
- Sources: failure-paths:30, local-logic:44, project-rules:row7, test-soundness:14
- Cleanup: no

## A-167 Startup watchdog stays armed through the whole test

- Location: `tests/dns_proxy/frontend_helpers.py:331`
- What is wrong: The 'never listened' timer covers Popen to teardown (also test_dot.py:318, test_privilege_drop.py:215).
- Scenario: Slow startup plus a 5 s upstream timeout under a 10 s lifetime.
- Consequence: A healthy proxy is killed and reported as DNS or SIGTERM failure.
- Sources: concurrency:28, failure-paths:35, test-soundness:12
- Cleanup: no

## A-168 Watchdog expiry is not recorded

- Location: `tests/dns_proxy/frontend_helpers.py:331`
- What is wrong: Timers kill the proxy without noting expiry.
- Scenario: Slow test versus failing proxy.
- Consequence: Same diagnostic for both (testing.md:42 STUCK/ENVIRONMENT).
- Sources: project-rules:row8
- Cleanup: no

## A-169 Test helpers acquire resources before their cleanup scope

- Location: `tests/dns_proxy/frontend_helpers.py:282`
- What is wrong: Concurrent UDP/TCP helpers build endpoint lists before try; FakeProxyUpstream.__aenter__ (line 192-195) opens TCP before binding UDP on the same port with no unwind.
- Scenario: A later bind/connect fails, or a pre-existing UDP owner of the random port.
- Consequence: Leaked transports, resource warnings and spurious failures in later tests.
- Sources: concurrency:31, failure-paths:32, local-logic:39, local-logic:40, resources:row24, sibling-parity:row26, state-consistency:29, test-soundness:7, test-soundness:8
- Cleanup: no

## A-170 FakeProxyUpstream(silent=True) still answers TCP

- Location: `tests/dns_proxy/frontend_helpers.py:212`
- What is wrong: Only the UDP protocol checks silent.
- Scenario: A TCP/DoT silence scenario.
- Consequence: Timeout path untestable on streams.
- Sources: sibling-parity:row23
- Cleanup: no

## A-171 LogTail and FakeAuthoritative teardown joins have no deadline

- Location: `tests/dns_proxy/test_integration_unbound.py:137`
- What is wrong: Waits and joins are unbounded in module-scoped teardown outside the hang guard.
- Scenario: A stuck pump, responder or child.
- Consequence: Whole worker stalls.
- Sources: concurrency:32, failure-paths:47
- Cleanup: no

## A-172 Integration fixtures start containers before their cleanup guard

- Location: `tests/dns_proxy/test_integration_unbound.py:183`
- What is wrong: Authoritative thread, config, docker run and LogTail precede the finally; docker rm result ignored; an rm timeout skips remaining cleanup (also test_unbound_clause_shape.py:93-100).
- Scenario: Config error, docker timeout or LogTail spawn failure.
- Consequence: Orphaned container, thread and sockets.
- Sources: failure-paths:31, project-rules:row20, resources:row25, test-soundness:18
- Cleanup: no

## A-173 LogTail never signals EOF and background exceptions surface as timeouts

- Location: `tests/dns_proxy/test_integration_unbound.py:117`
- What is wrong: The waiter has no finished state; fake authority exceptions on threads are invisible.
- Scenario: docker logs exits early or the fake raises.
- Consequence: Full watchdog wait and a misleading DNS/missing-log failure.
- Sources: project-rules:row6, test-soundness:27
- Cleanup: no

## A-174 LogTail retains every line and never closes its pipe

- Location: `tests/dns_proxy/test_integration_unbound.py:119`
- What is wrong: History grows until teardown and waits rescan it.
- Scenario: Continuous container output.
- Consequence: Growing memory and scan time.
- Sources: resources:row26
- Cleanup: no

## A-175 docker run --rm can lose the container before logs start

- Location: `tests/dns_proxy/test_integration_unbound.py:194`
- What is wrong: Unbound may exit before docker logs attaches.
- Scenario: Config or bind error.
- Consequence: 'No such container' after a watchdog instead of the real error.
- Sources: test-soundness:32
- Cleanup: no

## A-176 Root-run privilege fixture uses a world-writable module directory

- Location: `tests/dns_proxy/test_privilege_drop.py:183`
- What is wrong: Directory set to 0777 before root populates and imports from it; setup failures before the finally leave it; rmtree ignores errors.
- Scenario: A shared test host with other local users.
- Consequence: Another user can alter code root executes.
- Sources: concurrency:39, failure-paths:36, security:row1, state-consistency:38, test-soundness:5
- Cleanup: no

## A-177 Fixture order is not enforced between setup and boot

- Location: `tests/dns_proxy/conftest.py:60`
- What is wrong: CSV, bypass and forwarding setup are siblings of booted rather than dependencies.
- Scenario: A test or autouse fixture requests booted first.
- Consequence: Boot captures stale configuration.
- Sources: external-contracts:row28, local-logic:41, test-soundness:22
- Cleanup: no

## A-178 Real init touches host log files before the fake sink is installed

- Location: `tests/dns_proxy/conftest.py:44`
- What is wrong: pfb_log is replaced after init_standard, which opens and may rename absolute host logs (pfb_unbound.py:1599-1622).
- Scenario: A host with pfBlockerNG logs.
- Consequence: Host logs changed or boot fails for a host permission reason.
- Sources: internal-interactions:36, test-soundness:2
- Cleanup: no

## A-179 Collection permanently prepends the proxy directory to sys.path

- Location: `tests/dns_proxy/conftest.py:17`
- What is wrong: No restoration; parent conftest's builtins extras also stay.
- Scenario: Unrelated later tests import a colliding name.
- Consequence: Wrong module loaded or a missing symbol silently resolves.
- Sources: state-consistency:33, test-soundness:28
- Cleanup: no

## A-180 Global named loggers are not restored after real init

- Location: `tests/dns_proxy/conftest.py:44`
- What is wrong: pfb_setup_logging replaces handlers; deinit stops the listener only.
- Scenario: A later test logs to the same name.
- Consequence: Records enqueued to a stopped queue are lost.
- Sources: test-soundness:3
- Cleanup: no

## A-181 Clause-shape /proc parser assumes little-endian

- Location: `tests/dns_proxy/test_unbound_clause_shape.py:46`
- What is wrong: Address constants use host order.
- Scenario: Big-endian Linux runner.
- Consequence: Exact-set assertion fails.
- Sources: external-contracts:row38, local-logic:76
- Cleanup: no

## A-182 Cold image build runs inside a 60 s test alarm

- Location: `tests/dns_proxy/test_unbound_clause_shape.py:86`
- What is wrong: The build is in a function-scoped alarm.
- Scenario: First run on a host.
- Consequence: Legitimate build fails at 60 s.
- Sources: external-contracts:row30
- Cleanup: no

## A-183 Default suite requires a Docker daemon

- Location: `tests/dns_proxy/test_integration_unbound.py:172`
- What is wrong: Collected unconditionally (also test_unbound_clause_shape.py:82).
- Scenario: Host provisioned per CONTRIBUTING.md without Docker.
- Consequence: Setup fails; undocumented prerequisite (testing.md:48).
- Sources: project-rules:row14
- Cleanup: no

## A-184 Docker tests assume a local daemon

- Location: `tests/dns_proxy/test_integration_unbound.py:191`
- What is wrong: Host networking and bind mounts of local temp paths.
- Scenario: A remote Docker context.
- Consequence: Suite cannot see files, proxy or authority.
- Sources: test-soundness:20
- Cleanup: no

## A-185 Shared mutable AUTHORITATIVE dictionary across fixtures

- Location: `tests/dns_proxy/test_integration_unbound.py:182`
- What is wrong: Both module fixtures pass the same dict to FakeUnbound.
- Scenario: A test adds a name.
- Consequence: State leaks across fixtures and cases.
- Sources: local-logic:46
- Cleanup: no

## A-186 FakeAuthoritative retains all timers and state until teardown

- Location: `tests/dns_proxy/frontend_helpers.py:158`
- What is wrong: Completed Timer objects, verdicts and query lists are kept (TS30 also notes the shared dict; R27 the 4096-byte receive).
- Scenario: Long module-scoped runs.
- Consequence: Growing memory and teardown cost.
- Sources: resources:row27, test-soundness:30
- Cleanup: no

## A-187 Fake authoritative truncates UDP queries at 4096 bytes

- Location: `tests/dns_proxy/frontend_helpers.py:152`
- What is wrong: recvfrom(4096) regardless of advertised size.
- Scenario: A larger fixture query.
- Consequence: Server thread dies; watchdog timeout instead of protocol failure.
- Sources: local-logic:48
- Cleanup: no

## A-188 Privilege-test interpreter probe is incomplete

- Location: `tests/dns_proxy/test_privilege_drop.py:166`
- What is wrong: Checks imports but not Python version, and does not clear groups or set the primary group like the proxy.
- Scenario: Older interpreter or group-only access.
- Consequence: Privilege tests fail before the credentials assertion.
- Sources: local-logic:47, test-soundness:23
- Cleanup: no

## A-189 Privilege test depends on root's umask

- Location: `tests/dns_proxy/test_privilege_drop.py:187`
- What is wrong: Feed, manifest and ini modes are not set explicitly.
- Scenario: umask 077 or private TMPDIR parent.
- Consequence: nobody child cannot read inputs; false failure.
- Sources: test-soundness:4
- Cleanup: no

## A-190 Absolute tmp_path socket names can exceed AF_UNIX limits

- Location: `tests/dns_proxy/test_upstream_observer.py:88`
- What is wrong: Tests bind long absolute paths.
- Scenario: Long TMPDIR/basetemp.
- Consequence: Bind fails before the scenario.
- Sources: test-soundness:15
- Cleanup: no

## A-191 Listen-error fixture assumes 203.0.113.9 cannot bind

- Location: `tests/dns_proxy/test_listen_errors.py:102`
- What is wrong: Also assumes .1 TCP/UDP free on the reserved number.
- Scenario: Runner with that address or nonlocal bind.
- Consequence: Changed listener set or 60 s wait.
- Sources: test-soundness:16
- Cleanup: no

## A-192 Log mark counts drained lines, not daemon position

- Location: `tests/dns_proxy/test_integration_unbound.py:258`
- What is wrong: Reused client/name pairs with delayed delivery.
- Scenario: An older line arrives after the mark.
- Consequence: Wrong ordering barrier or too-short negative window.
- Sources: test-soundness:21
- Cleanup: no

## A-193 TLS 1.3 test assumes negotiation reaches 1.3

- Location: `tests/dns_proxy/test_dot.py:266`
- What is wrong: Maximum version unspecified.
- Scenario: System policy caps TLS at 1.2.
- Consequence: False proxy failure.
- Sources: test-soundness:24
- Cleanup: no

## A-194 Plain TCP cap tests require the certificate fixture

- Location: `tests/dns_proxy/test_connection_limits.py:73`
- What is wrong: The plain parameter also builds a TLS context (line 70).
- Scenario: Missing or broken openssl.
- Consequence: TCP admission tests fail before exercising sockets.
- Sources: failure-paths:37
- Cleanup: no

## A-195 hostile-input builders do not build the advertised structure

- Location: `tests/dns_proxy/test_hostile.py:48`
- What is wrong: Question builders emit a question when asked for zero; the 4,000-question chain overflows 14-bit offsets.
- Scenario: Running the guard tests.
- Consequence: Header rejection still tested but fixtures misdescribe the packet.
- Sources: local-logic:86, test-soundness:25
- Cleanup: no

## A-196 Install-chdir test passes without install changing directory

- Location: `tests/dns_proxy/test_unbound_shim.py:323`
- What is wrong: Test chdirs to the target before install.
- Scenario: install omits chdir.
- Consequence: Assertion stays green (testing.md:17).
- Sources: project-rules:row16, test-honesty:row38, test-soundness:26
- Cleanup: no

## A-197 Connection tests leave writers unclosed

- Location: `tests/dns_proxy/test_connection_limits.py:263`
- What is wrong: Writer from the final connect passed to _ask without close (also line 372).
- Scenario: Normal or failing runs.
- Consequence: ResourceWarnings and collection-dependent teardown.
- Sources: test-soundness:29
- Cleanup: no

## A-198 Byte-relay fixture EDE has zero option length

- Location: `tests/dns_proxy/test_frontend_e2e.py:159`
- What is wrong: Omits the two-byte info code.
- Scenario: n/a.
- Consequence: Malformed option presented as ordinary EDE.
- Sources: test-soundness:31
- Cleanup: no

## A-199 Integration EDE helper reads past short options

- Location: `tests/dns_proxy/test_integration_unbound.py:645`
- What is wrong: Reads two bytes without length check.
- Scenario: Malformed option.
- Consequence: Misreports forwarded EDE or raises struct.error.
- Sources: local-logic:45
- Cleanup: no

## A-200 test_hostile retry test coordinates with a fixed 100 ms wait

- Location: `tests/dns_proxy/test_hostile.py:292`
- What is wrong: Delay does not establish the proxy saw the close (lang-python.md:18).
- Scenario: Scheduling.
- Consequence: Flaky or non-probing test.
- Sources: project-rules:row4
- Cleanup: no

## A-201 running_proxy readiness regex requires an IPv4-first line

- Location: `tests/dns_proxy/frontend_helpers.py:325`
- What is wrong: Only lines starting with the IPv4 loopback endpoint match.
- Scenario: IPv6-only or reordered listen list.
- Consequence: Healthy proxy killed by the watchdog.
- Sources: local-logic:77
- Cleanup: no

## A-202 FakeUnbound zone ignores question class

- Location: `tests/dns_proxy/frontend_helpers.py:119`
- What is wrong: Zone keyed by name and type.
- Scenario: Non-IN question.
- Consequence: Class-handling regressions masked.
- Sources: local-logic:68
- Cleanup: no

## A-203 Test gap: observer socket blocking mode

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:51`
- What is wrong: Tests pass with a blocking socket.
- Scenario: A regression in this behaviour.
- Consequence: Unbound callback could wait on a slow receiver.
- Sources: test-honesty:row1
- Cleanup: no

## A-204 Test gap: Upstream counter update in the proxy path

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:431`
- What is wrong: Only the CSV row is checked; counter test reconstructs DB init (tests/test_upstream_block.py:636).
- Scenario: A regression in this behaviour.
- Consequence: Statistics could stay disabled unnoticed.
- Sources: test-honesty:row2
- Cleanup: no

## A-205 Test gap: retried-response accounting uses set equality

- Location: `tests/dns_proxy/test_integration_unbound.py:590`
- What is wrong: Duplicates or losses give the same set.
- Scenario: A regression in this behaviour.
- Consequence: Wrong alert count per resolution.
- Sources: local-logic:92, test-honesty:row3
- Cleanup: no

## A-206 Test gap: sender callback warning repetition

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:97`
- What is wrong: Callback invoked once.
- Scenario: A regression in this behaviour.
- Consequence: Warning on every upstream response.
- Sources: test-honesty:row4
- Cleanup: no

## A-207 Test gap: failed conversion preserves an existing return_msg

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:279`
- What is wrong: Test starts with None (test_unbound_shim.py:251-252).
- Scenario: A regression in this behaviour.
- Consequence: Existing result cleared unnoticed.
- Sources: local-logic:83, test-honesty:row8
- Cleanup: no

## A-208 Test gap: rep.ttl minimum over several RRs

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:227`
- What is wrong: One-RR fixture.
- Scenario: A regression in this behaviour.
- Consequence: Wrong TTL in dns_reply.log.
- Sources: test-honesty:row9
- Cleanup: no

## A-209 Test gap: signature bytes, TTL and position

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:214`
- What is wrong: Only counts and buffer length checked.
- Scenario: A regression in this behaviour.
- Consequence: Signature bytes exposed as address data.
- Sources: test-honesty:row10
- Cleanup: no

## A-210 Test gap: case-folded owner grouping

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:207`
- What is wrong: Mixed-case owners untested.
- Scenario: A regression in this behaviour.
- Consequence: Different counts in callbacks.
- Sources: test-honesty:row11
- Cleanup: no

## A-211 Test gap: CD clearing on EDNS removal

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:256`
- What is wrong: No CD bit supplied.
- Scenario: A regression in this behaviour.
- Consequence: Module sees wrong flags.
- Sources: test-honesty:row12
- Cleanup: no

## A-212 Test gap: CD on error responses

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:252`
- What is wrong: No CD-bearing query.
- Scenario: A regression in this behaviour.
- Consequence: Validating client sees changed flags.
- Sources: test-honesty:row13
- Cleanup: no

## A-213 Test gap: CD on local answers

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:258`
- What is wrong: No local-answer CD check.
- Scenario: A regression in this behaviour.
- Consequence: CD dropped only here passes.
- Sources: test-honesty:row14
- Cleanup: no

## A-214 Test gap: non-OPT additional records from the module

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:259`
- What is wrong: Additional section empty in fixture.
- Scenario: A regression in this behaviour.
- Consequence: Records silently dropped.
- Sources: test-honesty:row15
- Cleanup: no

## A-215 Test gap: truncated pointer reaches the decoder

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:215`
- What is wrong: Size check at dnswire.py:269 fires first (test_dnswire.py:184).
- Scenario: A regression in this behaviour.
- Consequence: Unrelated exception would pass.
- Sources: test-honesty:row16
- Cleanup: no

## A-216 Test gap: 256-octet name limit

- Location: `tests/dns_proxy/test_dnswire.py:202`
- What is wrong: Fixture is 257 octets.
- Scenario: A regression in this behaviour.
- Consequence: Limit off by one passes.
- Sources: test-honesty:row17
- Cleanup: no

## A-217 Test gap: compressed RDATA for NS, PTR and legacy layouts

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:66`
- What is wrong: Only CNAME, MX, SOA covered.
- Scenario: A regression in this behaviour.
- Consequence: Pointer bytes left in self-contained RDATA.
- Sources: test-honesty:row18
- Cleanup: no

## A-218 Test gap: decimal escape encoding

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:162`
- What is wrong: Only escaped period encoded.
- Scenario: A regression in this behaviour.
- Consequence: Owner name changed in rebuilt reply.
- Sources: test-honesty:row19
- Cleanup: no

## A-219 Test gap: multi-string TXT

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:344`
- What is wrong: Single-string fixtures.
- Scenario: A regression in this behaviour.
- Consequence: Strings merged into one field.
- Sources: test-honesty:row20
- Cleanup: no

## A-220 Test gap: lower-case class/type in text RRs

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:376`
- What is wrong: Uppercase fixtures only.
- Scenario: A regression in this behaviour.
- Consequence: Valid lower-case text rejected.
- Sources: test-honesty:row21
- Cleanup: no

## A-221 Test gap: init_standard returning false

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:121`
- What is wrong: Not driven.
- Scenario: A regression in this behaviour.
- Consequence: Partially initialized module accepted.
- Sources: test-honesty:row25
- Cleanup: no

## A-222 Test gap: init that replaces stderr then raises

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:123`
- What is wrong: Not driven.
- Scenario: A regression in this behaviour.
- Consequence: Diagnostics left going to failed module.
- Sources: test-honesty:row26
- Cleanup: no

## A-223 Test gap: deinit called on shutdown

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:132`
- What is wrong: Assertions cover finally-block effects only.
- Scenario: A regression in this behaviour.
- Consequence: Skipped deinit leaves DB work or watchers.
- Sources: test-honesty:row27
- Cleanup: no

## A-224 Test gap: UDP failing after TCP bound on the same address

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:220`
- What is wrong: Busy-port fixture holds TCP only (test_listen_errors.py:40).
- Scenario: A regression in this behaviour.
- Consequence: First socket leaked, port held.
- Sources: sibling-parity:row25, test-honesty:row28
- Cleanup: no

## A-225 Test gap: no retry on a fresh-connection failure

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:657`
- What is wrong: Stale test succeeds on first new connection.
- Scenario: A regression in this behaviour.
- Consequence: Unneeded retry adds a timeout or duplicate.
- Sources: test-honesty:row29
- Cleanup: no

## A-226 Test gap: UDP overload warning re-arm

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:587`
- What is wrong: UDP tests drive one burst.
- Scenario: A regression in this behaviour.
- Consequence: Removing the UDP reset suppresses later warnings.
- Sources: test-honesty:row30
- Cleanup: no

## A-227 Test gap: production UDP admission default

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:89`
- What is wrong: Tests pass explicit limits.
- Scenario: A regression in this behaviour.
- Consequence: Changed default drops queries sooner.
- Sources: test-honesty:row31
- Cleanup: no

## A-228 Test gap: production stream admission default

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:90`
- What is wrong: Tests pass explicit limits.
- Scenario: A regression in this behaviour.
- Consequence: Changed default changes served clients.
- Sources: test-honesty:row32
- Cleanup: no

## A-229 Test gap: default --timeout

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678`
- What is wrong: test_cli_defaults_match_the_documented_contract omits timeout.
- Scenario: A regression in this behaviour.
- Consequence: Outage wait changes unnoticed.
- Sources: test-honesty:row33
- Cleanup: no

## A-230 Test gap: downstream drain entry in stalled-writer test

- Location: `tests/dns_proxy/test_hostile.py:215`
- What is wrong: EOF can come from the idle read.
- Scenario: A regression in this behaviour.
- Consequence: Removing the drain passes.
- Sources: test-honesty:row34
- Cleanup: no

## A-231 Test gap: record cap across all sections

- Location: `tests/dns_proxy/test_hostile.py:119`
- What is wrong: All records in additional.
- Scenario: A regression in this behaviour.
- Consequence: Section-specific counting passes.
- Sources: test-honesty:row35
- Cleanup: no

## A-232 Test gap: no-cache store retention

- Location: `tests/dns_proxy/test_unbound_shim.py:107`
- What is wrong: Store then invalidate on one qstate; top-level lengths only.
- Scenario: A regression in this behaviour.
- Consequence: Retention or in-object storage undetected.
- Sources: local-logic:88, test-honesty:row37
- Cleanup: no

## A-233 Test gap: restore of a pre-existing module object

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:478`
- What is wrong: Assertion satisfied by deletion.
- Scenario: A regression in this behaviour.
- Consequence: In-process users lose their module.
- Sources: test-honesty:row39
- Cleanup: no

## A-234 Test gap: registrar kinds distinguished

- Location: `tests/dns_proxy/test_unbound_shim.py:89`
- What is wrong: Same callable used for all five.
- Scenario: A regression in this behaviour.
- Consequence: Cache/local swap invisible.
- Sources: test-honesty:row41
- Cleanup: no

## A-235 Test gap: malformed observer reports are rejected (not just unclassified)

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:283`
- What is wrong: Fixtures replace the EDE option.
- Scenario: A regression in this behaviour.
- Consequence: Acceptance of malformed reports undetected.
- Sources: test-honesty:row42
- Cleanup: no

## A-236 Test gap: unexpected-referral diagnostic

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:395`
- What is wrong: Only SERVFAIL checked.
- Scenario: A regression in this behaviour.
- Consequence: Operator gets no explanation.
- Sources: test-honesty:row43
- Cleanup: no

## A-237 Test gap: malformed SafeSearch chase reply

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:401`
- What is wrong: Only silence or valid negatives fed.
- Scenario: A regression in this behaviour.
- Consequence: Parse failure could yield a baked address instead of SERVFAIL.
- Sources: test-honesty:row44
- Cleanup: no

## A-238 Test gap: body-read deadline

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:540`
- What is wrong: Quiet-client test blocks on the length prefix.
- Scenario: A regression in this behaviour.
- Consequence: Partial query holds a slot.
- Sources: test-honesty:row45
- Cleanup: no

## A-239 Test gap: query task failure logging

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:468`
- What is wrong: No failing task observed.
- Scenario: A regression in this behaviour.
- Consequence: Failed operation vanishes from logs.
- Sources: test-honesty:row47
- Cleanup: no

## A-240 Test gap: unused trailing RDATA in name-bearing records

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:256`
- What is wrong: No fixture with extra bytes.
- Scenario: A regression in this behaviour.
- Consequence: Exact-consumption check removal passes.
- Sources: test-honesty:row48
- Cleanup: no

## A-241 Test gap: callback registry cleared on uninstall

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:481`
- What is wrong: Fixture clears callbacks itself.
- Scenario: A regression in this behaviour.
- Consequence: Stale callbacks after reinstall.
- Sources: test-honesty:row49
- Cleanup: no

## A-242 Test gap: rejection happens before parsing

- Location: `tests/dns_proxy/test_hostile.py:112`
- What is wrong: Checks reply and elapsed time only.
- Scenario: A regression in this behaviour.
- Consequence: Unneeded parse with same FORMERR passes.
- Sources: local-logic:49
- Cleanup: no

## A-243 Test gap: no-module overload test identifies the dropped query

- Location: `tests/dns_proxy/test_no_module.py:203`
- What is wrong: Wakes on any warning; closes before a delayed reply.
- Scenario: A regression in this behaviour.
- Consequence: Passes without establishing which query dropped.
- Sources: local-logic:60
- Cleanup: no

## A-244 Test gap: AST scan yields at least one injected name

- Location: `tests/dns_proxy/test_unbound_shim.py:58`
- What is wrong: Empty list passes all checks.
- Scenario: A regression in this behaviour.
- Consequence: Coverage claim vacuous.
- Sources: local-logic:87
- Cleanup: no

## A-245 Test gap: IPv6 length computed from the builder

- Location: `tests/dns_proxy/test_proxyv2.py:38`
- What is wrong: Reads a literal vector.
- Scenario: A regression in this behaviour.
- Consequence: Builder change undetected (byte-vector tests do cover it).
- Sources: local-logic:89
- Cleanup: no

## A-246 Test gap: shared TCP/DoT budget on one frontend

- Location: `tests/dns_proxy/test_connection_limits.py:74`
- What is wrong: Separate frontends per transport.
- Scenario: A regression in this behaviour.
- Consequence: Independent budgets pass.
- Sources: local-logic:90
- Cleanup: no

## A-247 Test gap: excessive nesting in complete JSON

- Location: `tests/dns_proxy/test_upstream_observer.py:244`
- What is wrong: Fixture also incomplete JSON.
- Scenario: A regression in this behaviour.
- Consequence: Nesting handling unestablished.
- Sources: local-logic:91
- Cleanup: no

## A-248 Test gap: option-size helper odd lengths

- Location: `tests/dns_proxy/test_upstream_observer.py:230`
- What is wrong: Floors odd lengths.
- Scenario: A regression in this behaviour.
- Consequence: Over-limit test silently becomes at-limit.
- Sources: local-logic:84
- Cleanup: no

## A-249 Test gap: zero-option helper

- Location: `tests/dns_proxy/test_upstream_observer.py:236`
- What is wrong: Still emits one EDE.
- Scenario: A regression in this behaviour.
- Consequence: Zero-count case tests one option.
- Sources: local-logic:85
- Cleanup: no

## A-250 Test gap: full IPv6 client to Unbound PROXYv2 handoff

- Location: `tests/dns_proxy/test_frontend_e2e.py:408`
- What is wrong: Real-listener header tests use IPv4 clients.
- Scenario: A regression in this behaviour.
- Consequence: IPv6 attribution regressions undetected.
- Sources: sibling-parity:row24
- Cleanup: no

## A-251 Test gap (minor): nonzero Message.opcode

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:119`
- What is wrong: Listed in test-honesty's 'additional small gaps' paragraph; no assertion pins it.
- Scenario: A regression in this behaviour.
- Consequence: No independently traced user consequence.
- Sources: test-honesty:row50a
- Cleanup: no

## A-252 Test gap (minor): negative and slice RRSets indices

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:160`
- What is wrong: Listed in test-honesty's 'additional small gaps' paragraph; no assertion pins it.
- Scenario: A regression in this behaviour.
- Consequence: No independently traced user consequence.
- Sources: test-honesty:row50b
- Cleanup: no

## A-253 Test gap (minor): error for a reply with neither question nor fallback

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:248`
- What is wrong: Listed in test-honesty's 'additional small gaps' paragraph; no assertion pins it.
- Scenario: A regression in this behaviour.
- Consequence: No independently traced user consequence.
- Sources: test-honesty:row50c
- Cleanup: no

## A-254 Test gap (minor): non-IN qclass_str

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:189`
- What is wrong: Listed in test-honesty's 'additional small gaps' paragraph; no assertion pins it.
- Scenario: A regression in this behaviour.
- Consequence: No independently traced user consequence.
- Sources: test-honesty:row50d
- Cleanup: no

## A-255 Test gap (minor): random upstream ID for the chase

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:399`
- What is wrong: Listed in test-honesty's 'additional small gaps' paragraph; no assertion pins it.
- Scenario: A regression in this behaviour.
- Consequence: No independently traced user consequence.
- Sources: test-honesty:row50e
- Cleanup: no

## A-256 Test gap (minor): PKT-to-wire flag translation beyond QR, RA, AA

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:43`
- What is wrong: Listed in test-honesty's 'additional small gaps' paragraph; no assertion pins it.
- Scenario: A regression in this behaviour.
- Consequence: No independently traced user consequence.
- Sources: test-honesty:row50f
- Cleanup: no

## A-257 Test gap (minor): numeric SOA and TTL upper bounds

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:376`
- What is wrong: Listed in test-honesty's 'additional small gaps' paragraph; no assertion pins it.
- Scenario: A regression in this behaviour.
- Consequence: No independently traced user consequence.
- Sources: test-honesty:row50g
- Cleanup: no

## A-258 Test gap (minor): exact pointer-hop cutoff between 100 and 200

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:224`
- What is wrong: Listed in test-honesty's 'additional small gaps' paragraph; no assertion pins it.
- Scenario: A regression in this behaviour.
- Consequence: No independently traced user consequence.
- Sources: test-honesty:row50h
- Cleanup: no

## A-259 Test gap (minor): invalid escape spelling

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:162`
- What is wrong: Listed in test-honesty's 'additional small gaps' paragraph; no assertion pins it.
- Scenario: A regression in this behaviour.
- Consequence: No independently traced user consequence.
- Sources: test-honesty:row50i
- Cleanup: no

## A-260 Test gap (minor): diagnostic flush timing

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:83`
- What is wrong: Listed in test-honesty's 'additional small gaps' paragraph; no assertion pins it.
- Scenario: A regression in this behaviour.
- Consequence: No independently traced user consequence.
- Sources: test-honesty:row50j
- Cleanup: no

## A-261 Test gap (minor): observer inform_super return and deinit close

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:62`
- What is wrong: Listed in test-honesty's 'additional small gaps' paragraph; no assertion pins it.
- Scenario: A regression in this behaviour.
- Consequence: No independently traced user consequence.
- Sources: test-honesty:row50k
- Cleanup: no

## A-262 Test gap (minor): teardown removal of a missing sys.path entry or observer pathname

- Location: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:476`
- What is wrong: Listed in test-honesty's 'additional small gaps' paragraph; no assertion pins it.
- Scenario: A regression in this behaviour.
- Consequence: No independently traced user consequence.
- Sources: test-honesty:row50l
- Cleanup: no

## Counts

| Lens | Raw candidates read |
|---|---|
| claims-vs-code | 36 |
| cleanup | 39 |
| concurrency | 39 |
| external-contracts | 43 |
| failure-paths | 49 |
| internal-interactions | 39 |
| local-logic | 92 |
| project-rules | 20 |
| resources | 30 |
| security | 16 |
| sibling-parity | 28 |
| state-consistency | 39 |
| test-honesty | 61 (49 table rows + 12 paragraph items) |
| test-soundness | 33 |
| **Total** | **564** |

Distinct entries: 262.
Coverage check: every raw candidate appears in exactly one entry's Sources (verified by script).
