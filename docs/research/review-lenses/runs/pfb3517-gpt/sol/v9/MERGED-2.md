# Merged findings, run 2 (pfBlockerNG/pfBlockerNG#3517 at 8ce115ea7e36968faba216c9769fa5c4b268c29b)

Nothing here is judged or proven. Production basenames are under `src/usr/local/pkg/pfblockerng/dns_proxy/`; test basenames are under `tests/dns_proxy/`. Candidate ids: `runtime:<N>` is the report's own item number; for the four table reports `<area>:row<N>` is the row position in the candidate table.

## Local answers ahead of Unbound policy

### R2-1 Locally synthesized answers bypass Unbound's client ACL
- Location: `pfb_dns_proxy.py:358`
- Wrong: DNSBL, noAAAA and direct SafeSearch finish at NEW inside the proxy; Unbound ACLs are consulted only when the query is forwarded.
- Scenario: a client on a listening interface that a Resolver ACL refuses or drops asks for a locally handled name.
- Consequence: it receives the synthetic answer, learns the filtering decision and causes DNSBL logging, against the configured refusal or drop policy. `test_integration_unbound.py:291` uses only a forwarded name.
- Sources: runtime:1, limits:row1, boundaries:row1
- Cleanup: no

### R2-2 SafeSearch MODDONE replaces an upstream REFUSED with an answer
- Location: `pfb_dns_proxy.py:365-376` (`../pfb_unbound.py:7341-7384,7684-7688`)
- Wrong: MODDONE runs on worker-generated REFUSED and other errors; the module's SafeSearch branch can request a restart, and the baked fallback or planted CNAME then resets the RCODE to NOERROR.
- Scenario: a refused client queries a SafeSearch CNAME name; the chase is refused again and the baked fallback is used.
- Consequence: the resolver's refusal disappears from the client answer. The ordinary-name refusal test misses this path.
- Sources: runtime:2, limits:row2, boundaries:row3
- Cleanup: no

### R2-3 Inline DNSBL overrides Unbound local data, local zones, views and RPZ
- Location: `pfb_dns_proxy.py:358`
- Wrong: module execution moved ahead of Unbound also moves ahead of host overrides, DHCP-registered names, local-zone/view answers, per-client local policy and worker-handled RPZ, which Unbound checks before its Python module.
- Scenario: a name has a host override and is also on a feed.
- Consequence: the client gets the feed's synthetic result in proxy mode instead of the configured local answer.
- Sources: runtime:3, boundaries:row4
- Cleanup: no

### R2-4 Nonrecursive (RD clear) queries get synthesized answers
- Location: `pfb_dns_proxy.py:358` (and `:399` for the chase)
- Wrong: a query with RD clear is answered locally where Unbound would refuse the cache-snooping request on an ordinary allow ACL; for a SafeSearch CNAME the MODDONE path can turn a nonrecursive refusal into a fresh recursive target lookup.
- Scenario: RD-clear query for a DNSBL name; `test_frontend_e2e.py:95` expects the inline block.
- Consequence: answers given where the resolver policy is refusal.
- Sources: boundaries:row5
- Cleanup: no

### R2-5 EDNS version (and OPT structure) not validated on the synthetic path
- Location: `pfb_dns_proxy.py:245`
- Wrong: a locally answered query with an unknown EDNS version gets a version-0 answer with a normal RCODE; multiple or misplaced OPT records are accepted without validation.
- Scenario: client sends EDNS version 1 for a blocked name; a forwarded name would get BADVERS.
- Consequence: local decisions bypass Unbound's EDNS parsing; the client cannot negotiate EDNS reliably (RFC 6891 §6.1.3).
- Sources: runtime:4, boundaries:row7
- Cleanup: no

### R2-6 Queries carrying TSIG (or an invalid OPT) are answered locally without it
- Location: `pfb_dns_proxy.py:358`
- Wrong: the parser sees a TSIG RR as an RR type with no authentication; synthetic replies omit TSIG and may normalize an invalid OPT into a valid-looking one (no OPT uniqueness/owner check).
- Scenario: a signed query for a locally handled name.
- Consequence: an unsigned answer that a TSIG client rejects; invalid-OPT requests receive ordinary answers. Reach depends on the service accepting signed queries (RFC 5625 §4.5).
- Sources: runtime:6, boundaries:row9
- Cleanup: no

### R2-7 Synthetic UDP answers skip Unbound's EDNS Cookie checks
- Location: `pfb_dns_proxy.py:358`
- Wrong: local answers run ahead of the worker's Cookie path.
- Scenario: resolver configured to require a valid Cookie for an ACL; a client without one asks for a locally answered name.
- Consequence: an ordinary answer is returned, skipping the resolver's Cookie or transport policy.
- Sources: boundaries:row8
- Cleanup: no

### R2-8 QCLASS never gates local filtering; non-IN questions get IN records
- Location: `pfb_dns_proxy.py:353`
- Wrong: QCLASS reaches the shim, but the module dispatches by QTYPE and name and hardcodes IN on synthetic records.
- Scenario: a matching CH TXT or CH A query.
- Consequence: an IN answer or authority RR under the echoed CH question, or loss of Unbound's CHAOS reply; Unbound never sees the original class. `test_hostile.py:306` checks propagation only.
- Sources: runtime:5, boundaries:row6
- Cleanup: no

### R2-9 A forwarded query that Unbound silently drops gets SERVFAIL
- Location: `pfb_dns_proxy.py:359`
- Wrong: an ACL deny (silent drop) is indistinguishable from upstream failure.
- Scenario: denied client asks for a forwarded name.
- Consequence: the proxy emits SERVFAIL with RA set after the timeout, where resolver policy calls for silence.
- Sources: boundaries:row2
- Cleanup: no

## SafeSearch chase and reply building

### R2-10 SafeSearch chase forces RD and drops CD
- Location: `pfb_dns_proxy.py:399`
- Wrong: the target lookup always sets RD and drops CD, whatever the client sent.
- Scenario: a client sets CD (or clears RD); a target that needs CD to return addresses fails validation on the chase.
- Consequence: Unbound gets different resolution and validation instructions; the result may differ or an error becomes the baked-address fallback. The DO-bit test checks only OPT.
- Sources: runtime:7, intent:row10
- Cleanup: no

### R2-11 Truncated (TC) chase reply consumed as a complete answer
- Location: `pfb_dns_proxy.py:401`
- Wrong: the chase takes the answer section of a TC-marked target reply; the module accepts any A/AAAA in it, and `_answer()` emits no TC bit.
- Scenario: UDP target reply with TC and one address, or TC with no address.
- Consequence: an incomplete chain sent with TC clear, or the baked address replacing the live answer; the client loses the signal to retry over TCP (RFC 5625 §4.4.1).
- Sources: runtime:8, boundaries:row10, intent:row11
- Cleanup: no

### R2-12 Rebuilt replies have no size budget (UDP limit, 65,535-byte TCP frame)
- Location: `pfb_dns_proxy.py:245-260,401-418,545,584`
- Wrong: synthesized UDP replies ignore the client's advertised payload size and the 512-byte no-EDNS limit; the chase also advertises the proxy's own 1232-byte EDNS size instead of the client's smaller limit (and sets RD, drops CD, see R2-10). A rebuilt message over 65,535 bytes fails TCP length packing.
- Scenario: a SafeSearch target answer that fit Unbound's limit grows when the proxy prepends a CNAME and expands compressed names in RDATA.
- Consequence: an oversized UDP response with TC clear, so no reliable TCP retry signal; on TCP the client connection closes.
- Sources: runtime:9, limits:row14, boundaries:row11, intent:row12
- Cleanup: no

### R2-13 SafeSearch merge keeps target RRSIGs and drops all other sections
- Location: `pfb_dns_proxy.py:402`
- Wrong: all target answer RRs (RRSIGs included) are kept and other sections dropped; the module marks the chain insecure but the emitter serializes records regardless.
- Scenario: a validating client receives a signed target behind an unsigned synthetic CNAME hop.
- Consequence: inconsistent DNSSEC material; target response metadata is lost in the rebuild.
- Sources: runtime:10
- Cleanup: no

### R2-14 In-place reply edits with unchanged RCODE are discarded
- Location: `pfb_dns_proxy.py:373`
- Wrong: the proxy relays the old wire bytes when the reply identity and RCODE are unchanged.
- Scenario: a module edits sections or flags in place; the shipped module already mutates security metadata in a SafeSearch branch.
- Consequence: the change is lost; the effect on AD for an already redirected upstream answer needs validation against native mesh encoding.
- Sources: runtime:11
- Cleanup: no

### R2-15 Synthetic replies lose the RCODE stored in reply flags
- Location: `pfb_dns_proxy.py:258`
- Wrong: `_answer` takes the RCODE from `return_rcode` only; the module-completion path distinguishes NXDOMAIN in reply flags from a nonzero `return_rcode`.
- Scenario: a replacement message that carries NXDOMAIN in its flags.
- Consequence: `_answer` emits NOERROR.
- Sources: runtime:12
- Cleanup: no

### R2-16 Extended RCODEs read as NOERROR in the shim
- Location: `pfb_dns_proxy.py:367`
- Wrong: `Message.rcode` reads only the four header bits.
- Scenario: upstream returns BADVERS or BADCOOKIE.
- Consequence: they survive an unchanged wire relay, but MODDONE can log them as ordinary empty answers or replace them during SafeSearch.
- Sources: boundaries:row12
- Cleanup: no

### R2-17 Re-encoding changes owner-name case through case-folded compression keys
- Location: `dnswire.py:315`
- Wrong: case-folded suffix keys reuse an earlier spelling for an owner or a later question.
- Scenario: SafeSearch synthesizes a reply from an upstream answer whose owner casing differs from the question.
- Consequence: the upstream owner's casing is lost (the first question keeps the original query case).
- Sources: runtime:27
- Cleanup: no

## Forwarding and upstream exchange

### R2-18 Non-QUERY opcodes skip timeout/failure handling: silence instead of SERVFAIL
- Location: `pfb_dns_proxy.py:337`
- Wrong: non-QUERY traffic returns the forwarding result (including `None`) directly, before the SERVFAIL and warning branches, in both module settings.
- Scenario: a NOTIFY (or other nonzero opcode) while Unbound is silent or unavailable, on UDP, TCP or DoT.
- Consequence: the client gets no reply and no operational warning, although the no-module startup doc promises SERVFAIL on silence. The opcode test covers a responding forwarder only; the intended non-QUERY contract is unsettled.
- Sources: runtime:13, boundaries:row14, intent:row3, tests-ui:row34
- Cleanup: no

### R2-19 Upstream replies are not matched to the request
- Location: `pfb_dns_proxy.py:604-606,653-654`
- Wrong: UDP checks the ID alone; TCP/DoT accept the first framed message without checking ID, QR or question. A zero-length TCP frame also passes in no-module mode.
- Scenario: a faulty upstream delivers an unrelated reply or a message with QR clear.
- Consequence: it ends the wait before the right answer, is relayed as-is in no-module mode, or enters MODDONE or the SafeSearch chase and is logged under the client's query (RFC 5452, RFC 7766 §7).
- Sources: runtime:14, limits:row10, boundaries:row15
- Cleanup: no

### R2-20 Reused upstream TCP connection retries after any failure, not only an idle close
- Location: `pfb_dns_proxy.py:643-658`
- Wrong: a reused connection is reopened and the request resent after a timeout, read failure, truncated frame or socket error, even after Unbound accepted the request; no retry eligibility check for non-QUERY. The comment says only an idle close gets a fresh try.
- Scenario: a slow request on a reused connection times out.
- Consequence: the request can be processed and logged twice, a non-QUERY side effect repeated, a second timeout added and the next client frame delayed. The reconnect test covers only a socket closed while idle.
- Sources: runtime:15, limits:row11, boundaries:row16, intent:row16
- Cleanup: no

### R2-21 Upstream timeout is per phase and leaves phases uncovered
- Location: `pfb_dns_proxy.py:619,647-654`
- Wrong: the timeout restarts for TCP connect, length read and body read; the TCP `drain()` before the reads and UDP endpoint creation (hostname resolution) have none.
- Scenario: a slow upstream uses each phase fully (about three times the advertised wait, more with retry and SafeSearch), or upstream write backpressure suspends `drain()` indefinitely.
- Consequence: client latency exceeds the CLI budget; admission slots and the upstream writer stay occupied, even after the downstream client leaves.
- Sources: runtime:16, limits:row5, limits:row6
- Cleanup: no

### R2-22 All UDP upstream failures log as "no reply from Unbound"
- Location: `pfb_dns_proxy.py:621,626`
- Wrong: socket creation failure, send failure, remote error and silence collapse into one message.
- Scenario: descriptor exhaustion.
- Consequence: the operator log shows resolver silence; the descriptor-failure test expects the generic message.
- Sources: runtime:17
- Cleanup: no

### R2-23 TCP/DoT handle one frame at a time (head-of-line blocking)
- Location: `pfb_dns_proxy.py:537`
- Wrong: each frame goes through the whole upstream exchange before the next is read.
- Scenario: a pipelining client sends a slow miss ahead of a cache hit.
- Consequence: the hit waits for the miss or its retries; UDP has no such wait (RFC 7766 §6.2.1.1).
- Sources: boundaries:row17
- Cleanup: no

### R2-24 Idle downstream TCP/DoT clients pin upstream connections against Unbound's TCP budget
- Location: `pfb_dns_proxy.py:531`
- Wrong: the 128-client frontend limit lets idle clients hold an upstream connection after their first forwarded query.
- Scenario: a pfSense configuration with a smaller Unbound TCP budget.
- Consequence: newer sessions stall while the proxy still admits them. To settle: the appliance's listener-specific connection accounting.
- Sources: boundaries:row18
- Cleanup: no

## Admission, limits and shutdown

### R2-25 Shared pools have no per-client share
- Location: `pfb_dns_proxy.py:523-540,565-573`
- Wrong: TCP, DoT and UDP draw from process-wide pools; plain TCP occupancy also blocks DoT admission; per-frame timers let an active connection keep its slot indefinitely.
- Scenario: one reachable client occupies every slot in a pool.
- Consequence: other clients are rejected.
- Sources: limits:row3
- Cleanup: no

### R2-26 Graceful close waits for a stalled peer after the slot is released
- Location: `pfb_dns_proxy.py:545-552,661-664`
- Wrong: with buffered output, close waits for the flush even after the proxy has discarded the slot or upstream writer; DoT has a separately timed shutdown phase after its slot is freed.
- Scenario: a stalled plain TCP peer.
- Consequence: an FD and transport buffer live beyond the drain timeout while replacement handlers are admitted. The drain test lets the peer read the reply.
- Sources: limits:row4
- Cleanup: no

### R2-27 Shutdown does not own TCP/DoT handlers
- Location: `pfb_dns_proxy.py:487-503,515-555`
- Wrong: stop cancels and joins UDP tasks only; TCP/DoT handlers are implicit asyncio tasks, and closing a downstream writer does not cancel a handler waiting on Unbound, nor cover accepted connections awaiting their handler.
- Scenario: a caller uses `serve()` on a loop that keeps running while a TCP handler has a query outstanding.
- Consequence: shutdown returns and module deinit runs while a handler still holds its qstate and upstream connection. The CLI runner's task cancellation covers the normal exit.
- Sources: runtime:18, limits:row7, boundaries:row26
- Cleanup: no

### R2-28 UDP admission count leaks when a task is cancelled before first run
- Location: `pfb_dns_proxy.py:500-503,572-586`
- Wrong: the counter increments before scheduling and decrements only in the coroutine's `finally`.
- Scenario: stop cancels a coroutine before its first entry; the Frontend is reused.
- Consequence: a phantom in-flight slot for a query that never ran.
- Sources: runtime:19, limits:row8
- Cleanup: no

### R2-29 UDP in-flight count is released at `sendto()` while the transport may still queue
- Location: `pfb_dns_proxy.py:584-586,624-629`
- Wrong: the count drops right after `sendto()`; the asyncio transport queue has no application cap, and `_UdpServer` inherits a no-op error callback.
- Scenario: a transient blocked send path.
- Consequence: a growing queue outside the cap; clients lose replies without the overload diagnostics. Frequency depends on FreeBSD socket error behaviour.
- Sources: limits:row9, boundaries:row20
- Cleanup: no

### R2-30 Module policy and callbacks run synchronously on the listener loop
- Location: `pfb_dns_proxy.py:358,372,403,411` (`../pfb_unbound.py:5329-5344`)
- Wrong: an expensive matcher or slow synchronous module operation blocks the event loop; regex eviction runs after the match returns.
- Scenario: a configured expensive rule hit by a hostile query stream.
- Consequence: service and timeout handling are postponed for unrelated UDP, TCP and DoT clients.
- Sources: limits:row12
- Cleanup: no

### R2-31 Upstream-failure warning is logged per query without a rate cap
- Location: `pfb_dns_proxy.py:345-362` (`../pfblockerng.inc:4061`)
- Wrong: every eligible query during an upstream failure logs its full name; no per-name, rate or burst cap.
- Scenario: repeated queries while Unbound is down.
- Consequence: synchronous logging work and persistent query names in the proxy log. Rotation and file readership are unverified.
- Sources: limits:row13
- Cleanup: no

### R2-32 Compact upstream replies expand into large allocations and repeated work
- Location: `dnswire.py:198-236,264-292`, `unbound_shim.py:196-227`
- Wrong: bounds are per name and per input frame; many compressed owner names and RDATA expand into Python objects on the event loop, and list inserts before attached signatures move growing tails repeatedly.
- Scenario: a crafted compact upstream reply.
- Consequence: CPU and memory cost on the shared loop. Practical cost depends on the shipped Unbound's reply limits.
- Sources: limits:row15
- Cleanup: no

### R2-33 Datagrams can be lost during boot
- Location: `pfb_dns_proxy.py:207`
- Wrong: the UDP socket is bound before synchronous module startup and nothing drains it until afterward; the comment guarantees otherwise.
- Scenario: a burst during a slow startup fills the receive queue.
- Consequence: later datagrams vanish.
- Sources: intent:row17
- Cleanup: no

### R2-34 IPv6 TCP and UDP listeners differ in v6-only behaviour
- Location: `pfb_dns_proxy.py:210`
- Wrong: TCP uses the stdlib's IPv6-only default while IPv6 UDP inherits the kernel default.
- Scenario: wildcard CLI binds on a host with a dual-stack UDP default.
- Consequence: the second UDP bind can fail and take its TCP sibling with it, or UDP accepts IPv4-mapped clients the TCP socket cannot. Production PHP normally passes concrete addresses.
- Sources: boundaries:row19
- Cleanup: no

### R2-35 rc script's five-second TERM-to-KILL window is shorter than module deinit
- Location: `pfb_dns_proxy.py:760` (`../pfb_unbound.py:3973,3983,3993,4002,4015`, `../pfblockerng.inc:4089`)
- Wrong: module deinit has several sequential joins with five-second allowances and drains queued DB/log work.
- Scenario: a restart while busy.
- Consequence: the process is killed before those writes complete. The test covers an idle child with a longer deadline.
- Sources: boundaries:row27
- Cleanup: no

### R2-36 Readiness is announced before TERM/INT handlers are installed
- Location: `pfb_dns_proxy.py:751` (harness: `frontend_helpers.py:342`)
- Wrong: the listening log precedes signal-handler registration; the process harness treats that log as readiness and may send SIGTERM immediately.
- Scenario: a supervisor stop or test teardown right after the readiness line.
- Consequence: orderly module and socket cleanup is bypassed; a test can end with a nonzero status although startup worked.
- Sources: runtime:30, intent:row30
- Cleanup: no

## Observer IPC

### R2-37 Observer reports can exceed the Unix datagram limit and the send error is swallowed
- Location: `pfb_upstream_observer.py:84-94`, `pfb_dns_proxy.py:95-97,275-287`
- Wrong: the producer serializes an unrestricted option list; a 4,096-byte option is 8,192 bytes hex-encoded, so with JSON framing a report the receiver would accept exceeds FreeBSD's default 8 KiB Unix datagram maximum. The send error is silently ignored.
- Scenario: an upstream response with one option at the receiver's cap.
- Consequence: the block log row and counter are lost while DNS keeps working. `test_upstream_observer.py:287` calls the handler directly, bypassing the kernel. The appliance sysctl is unverified.
- Sources: runtime:21, limits:row17, boundaries:row21
- Cleanup: no

### R2-38 Receiver drops the whole report when the producer sends more than eight options
- Location: `pfb_dns_proxy.py:275-277`, `pfb_upstream_observer.py:89`
- Wrong: the producer has no cap matching the receiver's eight-option limit; the native handler (`pfb_unbound.py:3935`) classifies from the options directly.
- Scenario: a forwarder returns a block EDE (EDE15) with enough other well-formed options.
- Consequence: the EDE block row and counter the proxy promises to preserve are lost; the malformed-report test pins the cap itself.
- Sources: boundaries:row22, intent:row8
- Cleanup: no

### R2-39 Observer socket path replaced or unlinked without checking ownership
- Location: `pfb_dns_proxy.py:438-455,494-499`
- Wrong: start unlinks any existing socket at the path, a live one included, and stop unlinks the pathname without checking identity.
- Scenario: a second proxy instance on the same module directory with a different listen port (the standalone CLI permits it; the rc launcher tries to serialize managed instances).
- Consequence: the first instance's observer endpoint is disconnected, then the first instance's stop removes the successor's path; upstream-block reporting disappears or goes to the wrong instance.
- Sources: limits:row18, intent:row7
- Cleanup: no

### R2-40 Observer setup and teardown failures leave incomplete state
- Location: `pfb_dns_proxy.py:454,498,760`
- Wrong: a chmod or endpoint-registration failure after bind leaves the pathname behind; during shutdown, an unlink error other than a missing file skips task draining and stops `serve()` from deinitializing the module.
- Scenario: chmod fails after bind, or unlink raises EACCES at stop.
- Consequence: a stale socket path; module deinit skipped. Tests cover normal unlink and a pre-existing non-socket.
- Sources: runtime:20
- Cleanup: no

### R2-41 Observer socket is bound before chmod and senders are not authenticated
- Location: `pfb_dns_proxy.py:447-448,596`
- Wrong: there is a window between bind and chmod, and no sender credential check.
- Scenario: a local process enqueues a report during the creation window, if the effective mode and parent directory allow it.
- Consequence: a forged report can affect logs and counters. To settle: appliance umask, directory permissions, FreeBSD socket authorization.
- Sources: limits:row19
- Cleanup: no

### R2-42 "Attributed to the real client" overstates observer attribution
- Location: `pfb_upstream_observer.py:85`
- Wrong: a report carries one mesh reply address per fetch; an absent reply list emits an empty address that the module maps to loopback; a cache hit produces no report.
- Scenario: a coalesced fetch serving several clients.
- Consequence: attribution is per upstream fetch, not per client. The native hook shares the model and the cache test expects one row; the documentation should qualify the claim.
- Sources: intent:row9
- Cleanup: no

### R2-43 Cache and local reply callbacks are never dispatched; loopback replies logged twice
- Location: `pfb_dns_proxy.py:411` (`../pfb_unbound.py:3496,3508,3639,3650,7693`)
- Wrong: the cache and local reply registrars have no dispatch path in the proxy, and Unbound no longer runs the originals. A loopback reply goes through `get_details_reply` in MODDONE and again via reply-x, relabeled resolver before the normal suppression.
- Scenario: reply logging enabled; one loopback query.
- Consequence: two log rows for one query; cache/local replies lose their event classification.
- Sources: boundaries:row13
- Cleanup: no

## DoT and configuration

### R2-44 DoT setup errors escape the plain-DNS fallback
- Location: `pfsense_dot.py:39-47,102-113`, `pfb_dns_proxy.py:699-704`
- Wrong: a non-ASCII character in a PEM base64 field raises `ValueError` (only `binascii.Error` is caught); creating or writing the temporary PEM files raises `OSError` outside the translated block. The caller catches only `DotConfigError`.
- Scenario: an invalid imported or restored DoT certificate, or a full or unwritable temp filesystem.
- Consequence: `serve()` exits before binding plain DNS, contrary to the promised DoT-only failure; the proxy can fail to start repeatedly while the Resolver stays moved. The failed-key-load test runs after the files are written.
- Sources: runtime:22, limits:row21, boundaries:row24, boundaries:row25, intent:row4, intent:row5
- Cleanup: no

### R2-45 TLS port parse can raise instead of falling back to 853
- Location: `pfsense_dot.py:86`
- Wrong: a decimal string over CPython's integer conversion limit passes `isdecimal()` and raises at `int(port)` before the range check; normal values are converted twice, against "derive normalized form of value once" (`.agents/policy/coding.md:28`).
- Scenario: a config import with a very long decimal port.
- Consequence: the same plain-DNS startup failure as R2-44.
- Sources: intent:row6
- Cleanup: no

### R2-46 Certificate, chain and TLS port are read once at startup
- Location: `pfsense_dot.py:62`, `pfb_dns_proxy.py:701,724`
- Wrong: the TLS context holds a one-time copy; the ensure-running path compares generated launch text (`pfblockerng.inc:4135`), whose DoT arguments contain none of these values.
- Scenario: a certificate renewed at the same refid, or a changed TLS port.
- Consequence: the listener keeps the expired chain or old port until a separate restart. Tests cover startup only; reach per pfSense renewal hook is unconfirmed.
- Sources: runtime:23, boundaries:row23
- Cleanup: no

### R2-47 Decoded private key retained for the life of the server; temp PEMs can survive abrupt death
- Location: `pfsense_dot.py:97-114`, `pfb_dns_proxy.py:724-758`
- Wrong: `DotSettings` with decoded private-key bytes stays in the coroutine frame alongside the TLS context; temporary PEM cleanup depends on context unwind.
- Scenario: the process is killed during setup.
- Consequence: private key files left on disk; key material held longer than needed.
- Sources: limits:row22
- Cleanup: no

### R2-48 CLI accepts invalid hosts, ports and deadlines
- Location: `pfb_dns_proxy.py:179,673,678,688-693`
- Wrong: an empty bracketed host passes host validation; out-of-range listen ports get past argparse and escape the documented `ListenError` handling; nonpositive, infinite or non-finite timeouts reach asyncio. With a hostname upstream, UDP endpoint setup also waits on resolution outside the timeout.
- Scenario: an operator passes `[]:53`, port 70000, or an infinite timeout.
- Consequence: an uncaught startup traceback, a process listening with unusable upstream settings, or silence holding UDP slots indefinitely. Parser tests use normal addresses and three malformed upstream values. The packaged service uses a numeric loopback address.
- Sources: runtime:29, limits:row23, tests-ui:row33
- Cleanup: no

### R2-49 Independent (no-module) mode is not reachable from the package
- Location: `pfb_dns_proxy.py:687` (`../pfblockerng.inc:4061,12532`, `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873`)
- Wrong: the amended issue requires the proxy and its Resolver move to stay on with DNSBL off; the only installed launcher never passes `--no-module`, the Resolver move is gated by DNSBL mode, and the toggle lives on the DNSBL page.
- Scenario: the operator disables DNSBL.
- Consequence: the Resolver is restored instead of leaving UDP, TCP and DoT on the proxy. The no-module tests invoke Python directly and cannot catch this; the PR body describes the older design. To confirm against product intent.
- Sources: intent:row1, tests-ui:row37
- Cleanup: no

### R2-50 No-module mode does not forward every query
- Location: `pfb_dns_proxy.py:339`
- Wrong: the CLI help says every query is forwarded, but a standard QUERY above the eight-extra-RR limit or failing the proxy's parser is rejected before the module-disabled check.
- Scenario: such a query in no-module mode.
- Consequence: a proxy-generated FORMERR; Unbound never sees the request. `test_no_module.py:105` pins part of this filtering; the owner must decide how transparent the mode is.
- Sources: intent:row2
- Cleanup: no

### R2-51 Root-to-root drop clears supplementary groups despite the docstring
- Location: `pfb_dns_proxy.py:151`
- Wrong: the docstring says nothing changes; `setgroups([])` runs even with UID and GID unchanged.
- Scenario: the process starts as root with supplementary groups.
- Consequence: groups are cleared; the real-process test expects the empty list, so the claim, not the code, may need correcting.
- Sources: intent:row15
- Cleanup: no

### R2-52 Deployment trusts PROXYv2 on a loopback endpoint reachable by local processes
- Location: `../pfblockerng.inc:12488-12493` (outside the Python scope)
- Wrong: PROXYv2 trust is granted to a loopback TCP/UDP endpoint.
- Scenario: another local process connects and asserts an arbitrary client identity.
- Consequence: ACL and log attribution are undermined. Appliance isolation of local processes was not checked.
- Sources: limits:row26
- Cleanup: no

## Shim and wire codec

### R2-53 Failed `chdir` in shim install leaves the shim partly installed
- Location: `unbound_shim.py:437-459`, `pfb_dns_proxy.py:117-125`
- Wrong: `chdir` runs after builtins, `_saved`, `sys.path` and the installed sentinel are set and before the rollback guard. An overlapping boot can also overwrite the saved stderr before the shim rejects it.
- Scenario: a missing or unreadable module directory in a long-lived or embedding caller (the rc-started process exits).
- Consequence: retry reports "already installed"; unrelated imports see altered state; the first shutdown can restore the wrong stderr. `test_unbound_shim.py:346` fails only after a successful chdir.
- Sources: runtime:24, limits:row20, boundaries:row28, intent:row14
- Cleanup: no

### R2-54 RRSIG attachment depends on record order
- Location: `unbound_shim.py:210`
- Wrong: an RRSIG that precedes its covered RRset stays a standalone set; Unbound's parser associates signatures in either order.
- Scenario: an upstream answer with the signature first.
- Consequence: the extra set changes the answer-set count (which gates CNAME inspection), and the first set can be RRSIG, which `get_o_type()` (`pfb_unbound.py:2738`) uses as the output type; classification and logging vary by wire order. The shim test at line 298 uses data-first order only.
- Sources: runtime:25, boundaries:row30, intent:row13
- Cleanup: no

### R2-55 Compression pointers may target non-name bytes; standalone rdata parse accepts trailing bytes
- Location: `dnswire.py:195,218-226`
- Wrong: name parsing checks pointer direction and bounds, not that the target is an earlier name occurrence; the standalone rdata helper discards the ending offset and accepts trailing bytes.
- Scenario: a malformed message with a backward pointer into a non-name field.
- Consequence: it is accepted, and policy decisions are made on a name derived from other fields. Most standalone callers receive canonical rdata.
- Sources: runtime:26, limits:row16
- Cleanup: no

### R2-56 TXT text conversion uses shell tokenization, not DNS presentation escapes
- Location: `dnswire.py:341`
- Wrong: decimal `\DDD` escapes are not decoded into the octet.
- Scenario: a legacy TXT control output containing a wire-derived escaped name.
- Consequence: the emitted TXT differs from Unbound's parser result. Which control messages can carry a meaningful escape is unchecked.
- Sources: runtime:28, boundaries:row33
- Cleanup: no

### R2-57 Shim passes escaped presentation names where Unbound's `dname_str` uses placeholders
- Location: `unbound_shim.py:170`
- Wrong: pythonmod renders special label octets with placeholders; the shim hands escaped canonical DNS text to a consumer that strips dots, lowercases and matches suffixes textually.
- Scenario: a query name with special label octets.
- Consequence: a different filter decision and log identity in proxy mode.
- Sources: boundaries:row29
- Cleanup: no

### R2-58 Shim security constants differ from Unbound's enum
- Location: `unbound_shim.py:70`
- Wrong: the shim has SECURE=4; upstream gives that ordinal to SECURE_SENTINEL_FAIL and SECURE the next one.
- Scenario: a module that writes or compares SECURE.
- Consequence: wrong security status; current consumers write only insecure or indeterminate. The stub-value test does not verify the ABI independently.
- Sources: boundaries:row31
- Cleanup: no

### R2-59 Shim `DNSMessage` ignores `question` and `default_ttl` and parses a narrow RR grammar
- Location: `unbound_shim.py:274`
- Wrong: explicit `question` and `default_ttl` are ignored; only five IN types with a mandatory TTL parse, where pythonmod writes extra questions, applies the default TTL and parses more.
- Scenario: a future module call relying on these.
- Consequence: a different message or a failure only under the proxy.
- Sources: boundaries:row32
- Cleanup: no

## Cleanup and project rules

### R2-60 Upstream address is parsed twice
- Location: `pfb_dns_proxy.py:679`
- Wrong: `parse_args()` discards the result of `parse_hostport()` and `serve()` derives it again, against `.agents/policy/coding.md:28`.
- Scenario: any startup.
- Consequence: duplicate validation call.
- Sources: intent:row18
- Cleanup: yes

### R2-61 TTL and record type are normalized twice in text RR conversion
- Location: `dnswire.py:372` (also `pfb_dns_proxy.py:181`)
- Wrong: the TTL is converted again to build the RR and `rtype.upper()` is computed for both membership and lookup; the bracketed upstream port conversion repeats likewise (`.agents/policy/coding.md:28`).
- Scenario: any text RR build.
- Consequence: duplicated derivation.
- Sources: intent:row19
- Cleanup: yes

### R2-62 Observer callbacks lack type hints and the future import
- Location: `pfb_upstream_observer.py:47`
- Wrong: five new Python callbacks are untyped and the file lacks `from __future__ import annotations`, against `.agents/context/lang-python.md:5-6`.
- Scenario: none (rule conformance).
- Consequence: project rule not met.
- Sources: intent:row20
- Cleanup: no

### R2-63 Write-only shim state mirrors unused API surface
- Location: `unbound_shim.py:267`
- Wrong: the shipped module passes no default TTL, reads no `DNSMessage.question`, `module_qstate.query_flags` or `RRSetData.rr_ttl`; the last costs two list updates per record.
- Scenario: none.
- Consequence: unread fields and wiring to remove unless a consumer is shown.
- Sources: intent:row21
- Cleanup: yes

### R2-64 Shim retains cache and local callbacks that are never dispatched
- Location: `unbound_shim.py:103`
- Wrong: registration must succeed, but the only reply dispatch selects `reply` or `reply_servfail`; the two other slots hold callables nobody calls, with tests of that storage.
- Scenario: none.
- Consequence: two inert registry entries; proposed fix is registrars that acknowledge without retaining. (R2-43 reports the missing dispatch as wrong behaviour.)
- Sources: intent:row22
- Cleanup: yes

### R2-65 `Message.opcode` has only a test reader
- Location: `dnswire.py:118`
- Wrong: the production opcode path reads the header before parsing; no production code uses the property.
- Scenario: none.
- Consequence: unused property and assertion.
- Sources: intent:row23
- Cleanup: yes

### R2-66 `serve()` carries test-only `on_ready` and `stop` parameters
- Location: `pfb_dns_proxy.py:710`
- Wrong: all explicit `on_ready` and `stop` arguments come from tests; the readiness callback forces bound tuples into a public return contract and duplicates the startup log's readiness signal.
- Scenario: none.
- Consequence: two optional parameters and their branching in production startup.
- Sources: intent:row24
- Cleanup: yes

### R2-67 Child startup and watchdog helper is duplicated in the privilege test
- Location: `frontend_helpers.py:330`, `test_privilege_drop.py:214-243`
- Wrong: process launch, stderr parsing, startup timer and cleanup are repeated; `running_proxy()` could take the interpreter and module arguments.
- Scenario: none.
- Consequence: about 20 duplicated lines.
- Sources: intent:row29
- Cleanup: yes

## Test infrastructure

### R2-68 New no-module privilege tests skip on non-root CI without an allowlist entry
- Location: `test_privilege_drop.py:254` (`tests/skip-allowlist.txt:80`, `.github/workflows/test.yml:157,168`)
- Wrong: the second root-dependent pair skips on a non-root runner; the allowlist names only the two older with-module cases and the workflow gates new skips by exact id.
- Scenario: the default non-root CI run.
- Consequence: the Python job fails on an otherwise passing suite.
- Sources: boundaries:row34, tests-ui:row1
- Cleanup: no

### R2-69 Root privilege tests depend on Linux `/proc`
- Location: `test_privilege_drop.py:198`
- Wrong: they read `/proc/PID/status` and use system/root interpreter discovery.
- Scenario: running the file privileged on FreeBSD without Linux procfs.
- Consequence: UID/GID cannot be checked on the appliance platform.
- Sources: boundaries:row35
- Cleanup: no

### R2-70 Child startup watchdog stays armed across the whole scenario
- Location: `frontend_helpers.py:343`
- Wrong: the startup watchdog is not disarmed after readiness. (The row also notes readiness precedes SIGTERM registration, see R2-36.)
- Scenario: a test that runs close to its individual socket timeouts.
- Consequence: the child is killed by the startup watchdog and the test reports a subprocess/SIGTERM failure.
- Sources: boundaries:row36
- Cleanup: no

### R2-71 `hang_guard` discards a pre-existing interval timer
- Location: `hang_guard.py:23-34`
- Wrong: the autouse fixture replaces ITIMER_REAL and restores only the SIGALRM handler.
- Scenario: a harness or nested fixture owns an active alarm.
- Consequence: it loses its deadline after the first guarded test. The self-test covers firing, not restoration.
- Sources: limits:row25, tests-ui:row21
- Cleanup: no

### R2-72 Real-Unbound fixture leaks resources when setup fails
- Location: `test_integration_unbound.py:182-183` (clause fixture: `test_unbound_clause_shape.py:99`)
- Wrong: the fake authoritative thread and sockets are created before config write and Docker startup, but cleanup is registered only after `LogTail` creation; a timed-out removal in the finalizer can skip tail and authoritative cleanup.
- Scenario: a config copy error, Docker timeout or `LogTail` construction failure.
- Consequence: a host thread/socket or a running container left behind.
- Sources: runtime:31, tests-ui:row16
- Cleanup: no

### R2-73 Docker log follower ignores EOF and joins without a deadline
- Location: `test_integration_unbound.py:137`
- Wrong: `_pump()` changes no state at EOF; `close()` uses bare `wait()` and `join()`, also in module-scoped teardown outside the alarm (`.agents/policy/testing.md:42`).
- Scenario: the log process dies.
- Consequence: waiters block until the watchdog; teardown can hang.
- Sources: intent:row27
- Cleanup: no

### R2-74 Fake upstream and client helpers leak on partial acquisition
- Location: `frontend_helpers.py:190` (also `:282`, `:300`)
- Wrong: if the UDP bind fails or is cancelled after the fake's TCP bind, `__aenter__` raises and `__aexit__` never runs; the concurrent client helpers allocate several resources before their cleanup scopes.
- Scenario: UDP bind failure in the fake upstream.
- Consequence: a TCP listener left behind.
- Sources: tests-ui:row17
- Cleanup: no

### R2-75 Port probe-then-bind race in helpers
- Location: `dot_helpers.py:23`
- Wrong: DoT, integration and subprocess tests probe a TCP port, release it, then bind it or assume it stays free; the fake's paired bind assumes a TCP-selected port is free on UDP.
- Scenario: parallel tests take the port in between.
- Consequence: a correct proxy fails to start or queries a different upstream.
- Sources: tests-ui:row18
- Cleanup: no

### R2-76 Docker image inspect/build has no cross-worker lock
- Location: `test_integration_unbound.py:177`
- Wrong: xdist can run the module fixture on several workers; the image inspect/build pair is unlocked and the tag is mutable (clause tests share it).
- Scenario: a cold run.
- Consequence: concurrent builds of one tag and different Unbound versions across runs; startup failures or drift in exact EDE/cache assertions reflect the image.
- Sources: tests-ui:row15
- Cleanup: no

### R2-77 Observer tests pass long absolute temp paths to Unix sockets
- Location: `test_upstream_observer.py:107` (also `:327`, `:343`)
- Wrong: full pytest temporary paths go into Unix socket calls.
- Scenario: a long base temp path exceeds the platform socket-address limit.
- Consequence: tests fail while the production relative-name path works.
- Sources: tests-ui:row19
- Cleanup: no

### R2-78 Fixtures can touch host logs before `pfb_log` is replaced
- Location: `conftest.py:44`
- Wrong: `pfb_log` is replaced after real initialization; before that the module may create `/var/log/pfblockerng/py_error.log` and rotate existing DNS logs (`pfb_unbound.py:1599`); the real-subprocess cases bypass the replacement entirely.
- Scenario: a host that has that directory.
- Consequence: tests touch external logs or give host-dependent results.
- Sources: tests-ui:row20
- Cleanup: no

### R2-79 Clause-shape socket inspection drops exec failures and hardcodes little-endian words
- Location: `test_unbound_clause_shape.py:70`
- Wrong: Docker exec status and stderr are discarded; address words are compared as little-endian constants.
- Scenario: a read failure, or a big-endian Linux host.
- Consequence: an empty table and a misleading "missing listeners" assertion, or a false failure on correct sockets.
- Sources: tests-ui:row35
- Cleanup: no

### R2-80 Fixed sleeps stand in for completion or overlap
- Location: `test_hostile.py:167,292`, `test_integration_unbound.py:218,453`
- Wrong: the overload test waits 0.3 s to assert absence; line 292 waits 0.1 s for an upstream close; the fake authoritative's 0.3 s delay assumes both queries reach Unbound before the first reply, while the assertions allow separate resolution (`.agents/context/lang-python.md:18`, `.agents/policy/testing.md:42`).
- Scenario: a loaded runner.
- Consequence: the intended ordering is missed, or an effectively sequential run passes and hides a race that needs overlapping resolution. Proposed: fixture events or a barrier proving both requests in flight.
- Sources: intent:row25, tests-ui:row13
- Cleanup: no

### R2-81 Idle and handshake deadline tests run on an accelerated real clock
- Location: `test_connection_limits.py:253,363`
- Wrong: 0.2-second real timers; the idle test starts the original client's deadline before connecting the extra client (`.agents/policy/testing.md:42` asks for controlled clocks/events).
- Scenario: the event loop stalls while the extra client is admitted.
- Consequence: the original client expires first and the contender gets its slot, so correct limit code fails the test.
- Sources: intent:row26, tests-ui:row9
- Cleanup: no

### R2-82 Limit tests rest on scheduling assumptions
- Location: `test_connection_limits.py:338-351`, `test_hostile.py:146-175,209-239`
- Wrong: the pending-handshake check assumes the first connect means its handler has started; the UDP cap test schedules expiry by wall time instead of a barrier; the drain test stalls a method but lets the socket flush (see also R2-80, R2-83).
- Scenario: a scheduling change or real socket release regression.
- Consequence: the regression escapes, or the tests flake.
- Sources: limits:row24
- Cleanup: no

### R2-83 Writer-side drain test passes without the timed drain
- Location: `test_hostile.py:209`
- Wrong: after the query is written, the next timed frame read finds no query and closes the stream; the helper reads to EOF either way.
- Scenario: the timed drain is removed.
- Consequence: loss of the timeout that frees clients whose receive windows stop draining goes undetected.
- Sources: tests-ui:row3
- Cleanup: no

### R2-84 Wall-clock 50 ms bounds; pointer-chain boundary untested
- Location: `test_hostile.py:89,106`
- Wrong: both tests require completion within 50 ms of wall time; the accepted chain is 100 hops and the rejected one 200.
- Scenario: a scheduling pause in parallel CI, or a drift of the 127-hop limit.
- Consequence: correct code fails, or the boundary moves undetected.
- Sources: tests-ui:row8
- Cleanup: no

### R2-85 "Clears RD" test only checks that a cleared bit stays cleared
- Location: `test_frontend_e2e.py:95`
- Wrong: the input has RD false; copying a set bit (`pfb_dns_proxy.py:258`) is intended and would also pass.
- Scenario: none (test name against assertion).
- Consequence: the name misstates what is pinned; rename or cover both values.
- Sources: intent:row28
- Cleanup: no

## Test gaps (behaviour left unpinned)

### R2-86 Empty upstream datagram cases never send an empty datagram
- Location: `test_hostile.py:345` (cases at `:374`, `:386`)
- Wrong: on CPython 3.11 the selector datagram transport returns before sending empty bytes.
- Scenario: the receiver's handling of a real empty datagram breaks.
- Consequence: both cases still pass.
- Sources: tests-ui:row2
- Cleanup: no

### R2-87 Wrong-ID-only and one-byte-only cases check SERVFAIL shape alone
- Location: `test_hostile.py:387`
- Wrong: accepting either reply immediately can also yield SERVFAIL (parse failure, or the receive path ending on mismatch).
- Scenario: the only-wrong-replies timeout behaviour regresses.
- Consequence: undetected; the genuine-followup case pins only continued receiving when a good answer follows.
- Sources: tests-ui:row4
- Cleanup: no

### R2-88 No-module TCP cap test sends zero bytes on the extra client
- Location: `test_no_module.py:175`
- Wrong: an implementation that reads the first frame or waits for idle timeout before rejecting still gives EOF with one upstream connection.
- Scenario: immediate unread refusal regresses in relay mode.
- Consequence: undetected; module-mode cases do send a query.
- Sources: tests-ui:row5
- Cleanup: no

### R2-89 No-module UDP cap test cannot tell a drop from a deferral
- Location: `test_no_module.py:200`
- Wrong: the fake stays silent, any warning releases the barrier, and teardown closes the collecting socket at once.
- Scenario: a relay-mode regression that queues the second packet.
- Consequence: it passes.
- Sources: tests-ui:row6
- Cleanup: no

### R2-90 8/9 RR boundary test populates ARCOUNT only
- Location: `test_hostile.py:120`
- Wrong: counting additional records alone would pass.
- Scenario: the limit stops counting answer or authority records.
- Consequence: oversized answer or authority sections reach query parsing undetected.
- Sources: tests-ui:row7
- Cleanup: no

### R2-91 Shared TCP/DoT cap is never tested with both transports
- Location: `test_connection_limits.py:188`
- Wrong: every cap scenario starts either plain TCP or DoT.
- Scenario: a regression splits the cap into two counters.
- Consequence: a process serving both admits up to twice the intended clients, undetected.
- Sources: tests-ui:row10
- Cleanup: no

### R2-92 UDP overload-warning reset is unpinned
- Location: `test_hostile.py:153` (`pfb_dns_proxy.py:587`)
- Wrong: flood cases never send a new burst after drain.
- Scenario: the reset is removed.
- Consequence: operators get no warning after the first incident, undetected.
- Sources: tests-ui:row11
- Cleanup: no

### R2-93 Production default caps (512 UDP, 128 TCP/DoT) are unpinned
- Location: `pfb_dns_proxy.py:89`
- Wrong: cap tests override the defaults; there is no constant assertion like those for the idle and handshake values.
- Scenario: an accidental change to the deployment limits.
- Consequence: it passes.
- Sources: tests-ui:row12
- Cleanup: no

### R2-94 Cache-hit integration test discards both client replies
- Location: `test_integration_unbound.py:613`
- Wrong: only the fetch count and the observer row are asserted.
- Scenario: the cached client's response is SERVFAIL or otherwise wrong.
- Consequence: the suite's explicit cache-hit case passes.
- Sources: tests-ui:row14
- Cleanup: no

### R2-95 Shim restore tests do not pin chdir, the previous module entry or the import path
- Location: `test_unbound_shim.py:318`
- Wrong: the test chdirs to the target itself, checks only that the imported module is gone, and monkeypatches `sys.path` back afterwards; the failure case also starts in the target directory and checks one injected name plus `sys.path`.
- Scenario: production chdir is dropped, the previous module entry discarded, or the success-path import directory leaks.
- Consequence: undetected.
- Sources: tests-ui:row22
- Cleanup: no

### R2-96 "Mismatched key" test uses a malformed key
- Location: `test_dot.py:173`
- Wrong: the key is the same dummy `KEY` used for malformed PEM and fails before OpenSSL compares key and certificate.
- Scenario: a valid but unrelated private key.
- Consequence: the startup error for a real mismatch is unpinned.
- Sources: tests-ui:row23
- Cleanup: no

### R2-97 CA chain delivery is not tested with a real chain
- Location: `test_dot.py:74`
- Wrong: the chain check compares concatenated dummy bytes and the handshake tests trust a self-signed leaf directly.
- Scenario: intermediates are dropped at context load.
- Consequence: both pass while real CA-issued DoT deployments fail verification.
- Sources: tests-ui:row24
- Cleanup: no

### R2-98 Partial-DoT bind test checks address metadata, not TLS service
- Location: `test_listen_errors.py:137`
- Wrong: the shared helper queries only the first plain UDP listener.
- Scenario: TLS serving is lost on the surviving address.
- Consequence: the partial-bind case passes; full-listener DoT tests pin the ordinary path.
- Sources: tests-ui:row25
- Cleanup: no

### R2-99 UDP-bind-fails-after-TCP rollback is unexercised
- Location: `test_listen_errors.py:38` (`pfb_dns_proxy.py:220`)
- Wrong: every conflict fixture occupies TCP.
- Scenario: TCP bind succeeds and UDP bind fails.
- Consequence: a regression can leak the TCP socket or leave a skipped address partly listening.
- Sources: tests-ui:row26
- Cleanup: no

### R2-100 Privilege tests cannot tell bind roles apart or prove privileged listener startup
- Location: `test_privilege_drop.py:208`
- Wrong: the real drop uses port 0 and plain DNS; the ordered mock test records identical tuples for both bind calls.
- Scenario: the TCP/UDP and DoT bind roles are swapped, or privileged listener startup is lost.
- Consequence: undetected here; the appliance smoke path checks 53/853.
- Sources: tests-ui:row27
- Cleanup: no

### R2-101 Chase query ID freshness is unpinned
- Location: `test_safesearch.py:144` (`:288`)
- Wrong: tests pin RD, question and EDNS but do not tell a generated chase ID from a fixed one or the client's.
- Scenario: the fresh-ID choice is removed.
- Consequence: undetected; client reply IDs stay correct in those mutants.
- Sources: tests-ui:row28
- Cleanup: no

### R2-102 Observer missing/stale-socket behaviour is checked once, by return value only
- Location: `test_upstream_observer.py:123`
- Wrong: the callback is called once and only its return value checked.
- Scenario: a silent blocking retry, or reporting that never resumes after the receiver returns.
- Consequence: undetected; integration tests create the receiver before any report.
- Sources: tests-ui:row29
- Cleanup: no

### R2-103 Observer once-only warning suppression is unpinned
- Location: `test_upstream_observer.py:134`
- Wrong: the malformed-response test invokes the callback once.
- Scenario: the suppression is removed.
- Consequence: repeated incompatible responses flood logs while the test passes; the repeated-warning test covers only the proxy receiver's JSON.
- Sources: tests-ui:row30
- Cleanup: no

### R2-104 Observer startup failure and socket close are untested
- Location: `test_upstream_observer.py:96`
- Wrong: startup is tested only when socket creation, nonblocking setup and registration succeed; teardown calls deinit without asserting the socket closed.
- Scenario: a regression fails Unbound startup or silently disables logging on an observer startup error.
- Consequence: undetected.
- Sources: tests-ui:row31
- Cleanup: no

### R2-105 Synthesized reply's CD and DO bits are unpinned
- Location: `test_frontend_e2e.py:95`
- Wrong: the test checks RD clear and OPT presence only; SafeSearch tests pin DO on the follow-up query only.
- Scenario: a change clears CD or DO on local replies.
- Consequence: undetected.
- Sources: tests-ui:row32
- Cleanup: no

## Outside the Python scope

### R2-106 Failed-save redisplay may read an unset proxy checkbox key
- Location: `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:1064`
- Wrong: the redisplay replaces the render model with POST and the proxy checkbox reads its key directly; an unchecked box omits the key.
- Scenario: a validation error with the checkbox unchecked.
- Consequence: an undefined-index warning on the error page, if the warning policy exposes it. To settle with the installed form helper and error reporting.
- Sources: tests-ui:row36
- Cleanup: no

## Counts

Raw candidates read: runtime 31, limits 26, boundaries 36, intent 30, tests-ui 37; total 160.
Distinct entries: 106.
