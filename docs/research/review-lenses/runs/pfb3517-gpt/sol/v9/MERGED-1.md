# Merged findings · run 1 · pfBlockerNG/pfBlockerNG#3517

Head `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Merge only: nothing judged, nothing dropped.

Path shorthand: `P/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `T/` = `tests/dns_proxy/`.

Candidate ids: `<area>:row<N>` = N-th row of that report's candidate table (the two rows after the blank line in `limits.md` are rows 32 and 33). `<area>:outside<N>` = N-th bullet of that report's "Outside my area" section, kept where it states a concrete suspicion (runtime 1-4, boundaries 1-2, intent 1). Not carried: `limits` outside bullet (a not-verified note, no suspicion) and the two `tests-ui` outside bullets (pointers to its rows 45 and 46).

## Production: query policy and DNS semantics

### R1-1 Local answers bypass Unbound's client ACL
- Location: `P/pfb_dns_proxy.py:358`
- Wrong: DNSBL, noAAAA and direct SafeSearch answers finish in NEW, before any request reaches Unbound. Unbound is invoked only in WAIT_MODULE, so ACL enforcement depends on the queried name.
- Scenario: a client admitted by the firewall but covered by an Unbound REFUSE or DENY rule queries a blocked name (or a noAAAA / SafeSearch name).
- Consequence: the refused client gets a synthesized answer and creates DNSBL log and counter entries. The integration refusal test (`T/test_integration_unbound.py:291`) asks only for an allowed name.
- Sources: runtime:row1, limits:row1, boundaries:row1
- Cleanup: no

### R1-2 SafeSearch CNAME mode replaces an upstream REFUSED with a positive baked answer
- Location: `P/pfb_dns_proxy.py:365`, `:368`, `:372`, `:399`; module fallback `src/usr/local/pkg/pfblockerng/pfb_unbound.py:7305`
- Wrong: an upstream REFUSED is turned into MODDONE; SafeSearch can plant a redirect regardless of rcode; the chase gets another refusal with no address; the baked fallback sets NOERROR and returns an address. The same translation can overwrite BADVERS and other request-policy failures.
- Scenario: SafeSearch CNAME configured with a baked address, client under an Unbound REFUSE ACL queries the SafeSearch name. Also: the chase sets RD on a non-recursive original, so under ordinary `allow` ACLs a recursion refusal becomes a real recursive lookup (flag handling itself is R1-11).
- Consequence: the policy refusal never reaches the client; a refused client gets a successful answer.
- Sources: runtime:row2, limits:row2, boundaries:row5, intent:row6
- Cleanup: no

### R1-3 Upstream silence, timeout and local socket errors all become a proxy SERVFAIL
- Location: `P/pfb_dns_proxy.py:364`
- Wrong: the forwarder folds policy silence, timeout and local socket errors into `None`, and the proxy answers SERVFAIL from that. Local descriptor exhaustion is reported as "no reply from Unbound" (`T/test_hostile.py:179` expects this).
- Scenario: Unbound intentionally drops a query under an ACL or rate limit.
- Consequence: the client sees SERVFAIL where native Unbound stays silent; local resource exhaustion is misreported as an upstream failure.
- Sources: runtime:row3
- Cleanup: no

### R1-4 DNSBL verdict takes precedence over Unbound local zones, host overrides and views
- Location: `P/pfb_dns_proxy.py:358`
- Wrong: native Unbound answers a matching local zone in its worker before the module chain. The proxy runs DNSBL NEW before asking Unbound.
- Scenario: a name has both a Resolver host override / local zone (or view) and a DNSBL entry.
- Consequence: the client gets the sinkhole / block reply instead of the configured local address.
- Sources: runtime:row4, boundaries:row2
- Cleanup: no

### R1-5 No QCLASS policy: non-IN queries get IN synthetic records, CHAOS handlers lose precedence
- Location: `P/pfb_dns_proxy.py:336`, `:353`, `:358`
- Wrong: the module receives arbitrary QCLASS and filters by name and QTYPE. Replacements use class IN while the response echoes the original class. Unbound's CHAOS handlers no longer run first.
- Scenario: a non-IN (for example CH) A lookup of a blocked or noAAAA name.
- Consequence: an IN sinkhole record under a non-IN question. The qclass test only checks the value reached the shim and uses a name the policy does not synthesize.
- Sources: runtime:row5, limits:row27, boundaries:row3
- Cleanup: no

### R1-6 Locally answered queries skip EDNS validation (version, duplicate or malformed OPT)
- Location: `P/pfb_dns_proxy.py:245`, `:339`
- Wrong: a local answer builds a fresh version-zero OPT. The parser does not enforce OPT version, count, placement or option lengths; only the first OPT's DO bit is used. Surplus bytes are ignored.
- Scenario: a query for a DNSBL-answered name with an unsupported EDNS version, duplicate OPT records or a malformed option list.
- Consequence: an ordinary synthetic answer where Unbound returns BADVERS or FORMERR; an allowed name gets Unbound's validation instead, so behaviour depends on the name. (limits:row26 also names TSIG; see R1-8.)
- Sources: runtime:row6, limits:row26, boundaries:row4, intent:row3
- Cleanup: no

### R1-7 Question-less EDNS cookie negotiation query gets FORMERR
- Location: `P/pfb_dns_proxy.py:339`
- Wrong: the proxy emits FORMERR for a query without a question before inspecting the OPT, including in no-module mode.
- Scenario: a cookie-aware client sends the question-less negotiation form (RFC 9619 A.1).
- Consequence: the client cannot negotiate cookies in that form even when the backend supports it.
- Sources: runtime:row7
- Cleanup: no

### R1-8 Signed requests (TSIG / SIG(0)) lose authentication on synthetic responses
- Location: `P/pfb_dns_proxy.py:358`
- Wrong: the parser allows additional RRs, but local replies build fresh sections and never authenticate or sign.
- Scenario: a signed request for a locally answered name.
- Consequence: a client expecting an authenticated response cannot accept it. Reach depends on the configured Unbound extension or zone.
- Sources: runtime:row8
- Cleanup: no

### R1-9 SafeSearch chase treats a truncated (TC) target reply as complete
- Location: `P/pfb_dns_proxy.py:401`
- Wrong: the chase uses only `.answers` and builds a fresh message with neither TC nor the target's status or negative authority. It never retries the target over TCP.
- Scenario: over UDP a long target alias chain comes back truncated.
- Consequence: an apparently complete partial chain without TC, or a baked answer instead of a TCP retry; the client's normal TCP retry is prevented. runtime:row9 also notes the combined answer can exceed the client's UDP size (see R1-10).
- Sources: runtime:row9, boundaries:row6, intent:row8
- Cleanup: no

### R1-10 Synthesized replies have no final size bound (client UDP payload, 512 bytes, 65,535-byte TCP frame)
- Location: `P/pfb_dns_proxy.py:259`, `:401`, `:545`, `:584`
- Wrong: nothing after `_answer` enforces the client's advertised UDP size, the 512-byte no-EDNS limit or the TCP framing limit. SafeSearch expands compressed upstream data and prepends its own CNAME.
- Scenario: a large chase result; a chase done with 1232 for a client that advertised less; a legacy UDP client; a backend reply near 65,535 bytes on TCP/DoT.
- Consequence: an oversized UDP reply sent whole without TC (dropped by the stack or client, no TCP-retry signal); on TCP the length pack raises and the connection closes without a response. Integration fixtures return short answers only.
- Sources: limits:row11, boundaries:row7, boundaries:row8, intent:row4
- Cleanup: no

### R1-11 SafeSearch chase always sets RD and drops CD and EDNS options
- Location: `P/pfb_dns_proxy.py:399`
- Wrong: the chase query sets RD unconditionally, keeps DO, and omits the original CD bit and EDNS options, while the direct query is forwarded untouched.
- Scenario: an RD-clear original (cached-data-only client) triggers a recursive target lookup; a CD-set client gets a baked address when the target fails validation on the CD-clear chase.
- Consequence: different results from the client's request flags. `T/test_safesearch.py:144` pins RD and an empty OPT on the chase.
- Sources: runtime:row10, boundaries:row9, intent:row7
- Cleanup: no

### R1-12 Successful chase drops the target's authority and additional sections, flags and extended errors
- Location: `P/pfb_dns_proxy.py:401`
- Wrong: the rebuilt response keeps only answer records. The chase is a new transaction, so its reply flags and extended errors are unavailable in the combined message.
- Scenario: a target result carrying useful authority or additional data.
- Consequence: that data is lost in the reply to the client.
- Sources: boundaries:row10
- Cleanup: no

### R1-13 A TC-flagged initial upstream reply is processed by the module as complete
- Location: `P/pfb_dns_proxy.py:365`
- Wrong: an allowed UDP CNAME chain delivered with TC is processed as if the visible RRsets were complete.
- Scenario: a visible blocked intermediate in a truncated chain.
- Consequence: a synthetic answer where native handling would have the client retry against the complete answer. The exact native comparison depends on what Unbound gives the module before downstream truncation.
- Sources: boundaries:row13
- Cleanup: no

### R1-14 Module sees only the low four RCODE bits
- Location: `P/pfb_dns_proxy.py:368`
- Wrong: MODDONE gets the header's low RCODE nibble; the OPT with the extended bits is removed by `DnsMsg.from_message`.
- Scenario: a forwarded BADVERS (appears as NOERROR) or BADCOOKIE (appears as nibble 7).
- Consequence: the wire relay is unchanged, but the module's logging and replacement logic act on the wrong status; the reply logger records an ordinary no-answer response.
- Sources: runtime:row11, intent:row5
- Cleanup: no

### R1-15 DNSBL snapshot can change between the passes of one query
- Location: `P/pfb_dns_proxy.py:375`
- Wrong: NEW, initial MODDONE and chased MODDONE capture the module snapshot independently. The module's single-snapshot guard protects each `operate()` call, not the proxy's sequence.
- Scenario: a reload lands while the handler awaits upstream in WAIT_MODULE or RESTART_NEXT.
- Consequence: an in-flight query passes original-name evaluation under one policy and the remainder under another.
- Sources: runtime:row12
- Cleanup: no

### R1-16 Relay detection by identity drops in-place MODDONE changes
- Location: `P/pfb_dns_proxy.py:373`
- Wrong: relay detection compares `return_msg` identity and `return_rcode`. No wire-equivalence check.
- Scenario: a MODDONE consumer changes records or writable reply flags in place (shipped SafeSearch code already edits `rep.security`).
- Consequence: the proxy sends the original upstream bytes and silently drops the change.
- Sources: runtime:row13
- Cleanup: no

### R1-17 FINISHED with no message and NOERROR: SERVFAIL exists only in a local variable
- Location: `P/pfb_dns_proxy.py:409`
- Wrong: the SERVFAIL is computed locally; `qstate.return_rcode` stays zero. The callback sees rcode=2, the real reply logger reads `qstate.return_rcode`.
- Scenario: the module finishes with no message and NOERROR.
- Consequence: the client gets SERVFAIL and the logger lacks that status. The regression test checks only the wire.
- Sources: runtime:row14
- Cleanup: no

### R1-18 Reply logging: duplicate row for allowed loopback queries, missed AAAA gate for noAAAA
- Location: `P/pfb_dns_proxy.py:411`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:3497`, `:3508`, `:3512`
- Wrong: native `get_details_reply` logs at MODDONE and the proxy also calls the reply hook. Both become `m_type=resolver`, skipping the reply-x suppression. For a non-loopback noAAAA response the SOA is `rrsets[0]`, so `get_o_type` yields SOA and the only callback misses the AAAA gate.
- Scenario: reply logging enabled; an allowed IPv4 loopback request; a noAAAA response to a non-loopback client.
- Consequence: two log rows for one query; wrong type on the noAAAA row. (Sibling double-logging case: R1-19.)
- Sources: runtime:row15
- Cleanup: no

### R1-19 Backend SERVFAIL produces two reply rows and two resolver-count increments
- Location: `P/pfb_dns_proxy.py:411`
- Wrong: the proxy invokes MODDONE (which calls `get_details_reply("reply", ...)`), then invokes the SERVFAIL callback, which calls the same logger and counter. Native Unbound's mesh error path calls only the SERVFAIL callback.
- Scenario: a backend SERVFAIL for one non-loopback client query.
- Consequence: double logging and double counting.
- Sources: boundaries:row11
- Cleanup: no

### R1-20 Resolver cache and local-reply provenance lost from the logging interface
- Location: `P/pfb_dns_proxy.py:369`
- Wrong: a backend cache hit or local answer is fed through ordinary MODDONE and labelled reply, although `get_details_reply` handles cache labels and types separately. The proxy has no backend signal to rebuild these events.
- Scenario: any cache hit or local-zone answer in ordinary operation.
- Consequence: cache / local labels disappear from logs.
- Sources: boundaries:row12
- Cleanup: no

### R1-21 Non-QUERY opcode is forwarded ahead of the parser; upstream silence returns nothing
- Location: `P/pfb_dns_proxy.py:337`
- Wrong: a non-QUERY opcode bypasses the parser and the no-module branch. With no upstream reply the path returns `None` directly, skipping normal SERVFAIL construction and its warning. The header-check description omits this bypass.
- Scenario: Unbound stays silent on a NOTIFY (or nonstandard opcode).
- Consequence: the caller gets silence instead of the advertised SERVFAIL. The bypass test always supplies an immediate canned reply, so the difference is unpinned.
- Sources: intent:row2, tests-ui:row23
- Cleanup: no

## Production: upstream transport, admission, lifecycle

### R1-22 Upstream replies are not correlated: TCP checks nothing, UDP checks only the ID
- Location: `P/pfb_dns_proxy.py:604`, `:605`, `:653`, `:654`
- Wrong: TCP accepts the first length-framed message without matching ID, QR or question. UDP `_ReplyCatcher` accepts the first same-ID datagram before checking it is a complete DNS response. Module mode parses structure but accepts mismatched question and QR.
- Scenario: a stale, extra, mismatched or invalid backend reply on the connection.
- Consequence: an unrelated reply is relayed or classified/logged as the current result, or a bad datagram preempts the valid reply with SERVFAIL; no-module mode relays malformed bytes directly. TCP has no wrong-ID test (the TCP fake always echoes the current ID); UDP has.
- Sources: runtime:row16, limits:row10, boundaries:row14, intent:row10, tests-ui:row25
- Cleanup: no

### R1-23 Reused-connection retry resends a request the backend already accepted
- Location: `P/pfb_dns_proxy.py:643`, `:655`
- Wrong: any timeout, incomplete read or socket error on a reused connection triggers a resend on a new connection, not only an idle close (the comment promises idle-close only). Opcode bypass lets requests with side effects take this path.
- Scenario: Unbound accepted the first copy and its reply is delayed or partially sent.
- Consequence: Unbound processes the request twice; the wait is extended. `T/test_hostile.py:279` covers only an idle close before the second request; no test separates the two cases.
- Sources: runtime:row17, limits:row9, boundaries:row16, tests-ui:row26
- Cleanup: no

### R1-24 `--timeout` does not bound an upstream TCP exchange
- Location: `P/pfb_dns_proxy.py:642`, `:647`, `:649`, `:652`, `:654`
- Wrong: the drain has no timeout; connect/setup, length read and body read each get a separate timeout; a reused connection that times out gets a fresh attempt with fresh deadlines; a SafeSearch chase starts another budget.
- Scenario: an ordinarily slow or stalled Unbound reply over TCP/DoT.
- Consequence: one query holds a client slot several times longer than `--timeout`; a stalled drain is unbounded. (intent:row9 also notes the retry beyond idle close; see R1-23.)
- Sources: runtime:row18, limits:row8, boundaries:row15, intent:row9
- Cleanup: no

### R1-25 UDP upstream timeout starts after endpoint creation
- Location: `P/pfb_dns_proxy.py:618`
- Wrong: the timeout covers only the reply wait. The CLI accepts hostname upstreams, so system name resolution runs outside the budget.
- Scenario: a hostname upstream with slow resolution.
- Consequence: a slot is held beyond the configured budget. The generated rc command uses a numeric address, which avoids this.
- Sources: limits:row7
- Cleanup: no

### R1-26 Pipelined TCP/DoT requests are served strictly one at a time
- Location: `P/pfb_dns_proxy.py:543`
- Wrong: the handler waits for each lookup to finish before reading the next frame (RFC 7766 6.2.1.1).
- Scenario: a slow miss followed by pipelined requests, including ones the proxy could answer locally.
- Consequence: head-of-line latency compared with Unbound's parallel processing. Tests cover sequential reuse and separate concurrent connections only.
- Sources: runtime:row19, boundaries:row17
- Cleanup: no

### R1-27 Connection slot is released at `close()` while the socket can stay open
- Location: `P/pfb_dns_proxy.py:546`, `:549`, `:550`, `:551`
- Wrong: a client write timeout calls `close()` and releases the accounting slot immediately. Plain close can wait to flush buffered data; a DoT transport can stay in TLS shutdown.
- Scenario: slow or non-reading clients hit the write deadline while new clients connect.
- Consequence: live sockets outnumber `_clients`; the documented all-connections cap is only a handler cap. `T/test_hostile.py:209` patches drain after a small write and never fills the transport buffer.
- Sources: runtime:row20, limits:row5, intent:row11
- Cleanup: no

### R1-28 Admission has only global counts; one client can take every slot
- Location: `P/pfb_dns_proxy.py:523`, `:567`
- Wrong: no per-client limit in either pool. TCP/DoT slots stay occupied as long as the client is active within each idle deadline.
- Scenario: one reachable client opens all TCP slots, or fills the UDP pool while the upstream is slow.
- Consequence: every other client is rejected.
- Sources: limits:row3
- Cleanup: no

### R1-29 The 128-connection cap is applied after asyncio has accepted the sockets
- Location: `P/pfb_dns_proxy.py:480`, `:523`
- Wrong: the limit counts handlers that reached admission. asyncio accepts and allocates transports first, in batches per listener.
- Scenario: a connection burst.
- Consequence: more than 128 live client descriptors before the extras are rejected.
- Sources: limits:row4
- Cleanup: no

### R1-30 Client-facing UDP sends have no backpressure and release their slot at `sendto`
- Location: `P/pfb_dns_proxy.py:584`
- Wrong: when the socket would block, the asyncio transport queues bytes; the protocol has no backpressure handler; the slot is released as soon as `sendto` returns.
- Scenario: sustained send backpressure.
- Consequence: the count no longer covers queued replies while more work is admitted; memory can keep growing.
- Sources: limits:row6
- Cleanup: no

### R1-31 `stop()` does not cancel or await TCP/DoT handlers before module deinit
- Location: `P/pfb_dns_proxy.py:487`, `:500`, `:760`
- Wrong: only UDP tasks are tracked in `_tasks`. `stop()` closes TCP writers but never cancels or joins TCP handlers; `serve()` then deinitializes the module. `asyncio.run` cancels pending tasks only after deinit.
- Scenario: a TCP handler awaiting Unbound at shutdown; an embedding caller that keeps the loop alive.
- Consequence: the handler resumes into a deinitialized module, writes after shutdown, or keeps an upstream connection open. Tests mostly close clients around stop and let `asyncio.run` clean up.
- Sources: runtime:row21, limits:row17, boundaries:row18, tests-ui:row27
- Cleanup: no

### R1-32 UDP slot leaks when the task is cancelled before its first step
- Location: `P/pfb_dns_proxy.py:572`, `:585`
- Wrong: the count is incremented before the task starts and released in the coroutine's `finally`, which never runs for a task cancelled before first execution.
- Scenario: `stop()` in that window, then the Frontend is reused.
- Consequence: a nonzero count (and overload flag) with no work; lost admission slots.
- Sources: runtime:row22, limits:row16
- Cleanup: no

### R1-33 Wildcard UDP listen address loses the packet destination
- Location: `P/pfb_dns_proxy.py:578`
- Wrong: the CLI accepts wildcard UDP listen addresses, but `getsockname` gives the wildcard, not the packet destination.
- Scenario: a CLI launch with a wildcard listen address on a multi-address host.
- Consequence: PROXYv2 carries the wrong destination; `sendto` can pick a different source address than the client queried. The PHP generator avoids this by enumerating concrete addresses.
- Sources: runtime:row23
- Cleanup: no

### R1-34 IPv6 wildcard UDP socket does not set `IPV6_V6ONLY`, unlike TCP
- Location: `P/pfb_dns_proxy.py:217`
- Wrong: TCP sets `IPV6_V6ONLY` through `socket.create_server`; UDP inherits the platform default.
- Scenario: explicit wildcard listeners on a dual-stack Linux host.
- Consequence: the IPv6 UDP bind conflicts with the IPv4 bind, or receives IPv4 clients the IPv6 TCP socket would never accept. A CLI configuration case; pfSense-generated addresses are concrete.
- Sources: boundaries:row19
- Cleanup: no

### R1-35 Bound sockets leak when listener adoption or Frontend construction fails
- Location: `P/pfb_dns_proxy.py:480`, `:741`, `:743`
- Wrong: every listener is bound before registration; a registration failure or cancellation midway reaches cleanup of adopted transports only. Frontend construction and the second upstream parse sit outside the cleanup `try`, so an embedded caller passing an invalid Namespace boots the module and raises before shutdown.
- Scenario: asyncio adoption fails for a later listener; an invalid Namespace from an embedding caller.
- Consequence: bound sockets stay open until reference destruction or process exit; module booted without shutdown. The listen-error suite tests failures at bind only.
- Sources: runtime:row36, limits:row18
- Cleanup: no

### R1-36 Readiness banner is printed before SIGTERM/SIGINT handlers are installed
- Location: `P/pfb_dns_proxy.py:749`, `:751`, `:757`
- Wrong: the "listening" line is flushed before the signal handlers exist. The subprocess helper trusts that line.
- Scenario: a stop signal at startup or immediately after the banner.
- Consequence: termination bypasses cleanup and deinit, leaving the observer path and pending module writes. `T/test_dot.py:329` and `running_proxy` users exchange a query before SIGTERM, which excludes this window.
- Sources: runtime:row35, limits:row24, tests-ui:row45
- Cleanup: no

### R1-37 Service status can report running before the proxy serves DNS
- Location: `P/pfb_dns_proxy.py:729`
- Wrong: `bind` starts the TCP kernel listener before module boot, and the rc status polls the child pid.
- Scenario: first startup or restart; module initialization that is slow or eventually fails.
- Consequence: status says running while clients are not served.
- Sources: boundaries:row20
- Cleanup: no

### R1-38 "None is lost while the module boots" overstates pre-binding
- Location: `P/pfb_dns_proxy.py:208`
- Wrong: the kernel's datagram queue is finite and nothing drains it until module initialization finishes.
- Scenario: a busy or slow boot.
- Consequence: queries are dropped despite the stated guarantee. Exact capacity and timing need an appliance measurement.
- Sources: intent:row38
- Cleanup: no

### R1-39 CLI accepts unusable timeouts and out-of-range listen ports
- Location: `P/pfb_dns_proxy.py:678`
- Wrong: nonfinite or nonpositive `--timeout` values and unvalidated listen port ranges pass parsing. A listen port outside uint16 raises `OverflowError`, bypassing per-address `ListenError`. A host of empty brackets passes the pre-normalization host check.
- Scenario: manual invocation with such values.
- Consequence: ineffective deadlines, or a traceback instead of an argument error. No command-level tests exercise these inputs.
- Sources: runtime:row37, tests-ui:row40
- Cleanup: no

### R1-40 Module code and callbacks run inline on the shared event loop
- Location: `P/pfb_dns_proxy.py:324`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:5329`, `:3163`, `:3396`
- Wrong: regex evaluation checks its duration only after matching; the module can fall back to synchronous log/DB work.
- Scenario: an expensive first match or slow I/O.
- Consequence: DNS on every listener is delayed and asyncio deadlines are postponed.
- Sources: limits:row14
- Cleanup: no

### R1-41 One flushed stderr warning per failed forward, unthrottled
- Location: `P/pfb_dns_proxy.py:362`; `P/unbound_shim.py:78`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`
- Wrong: an upstream outage or FD exhaustion logs one warning per forwarded query, independent of the overload warning; the supervisor writes the stream to `dns_proxy.log`.
- Scenario: a sustained upstream outage under load.
- Consequence: continuous CPU and disk use; a blocked output consumer can stall the event loop. `T/test_hostile.py:179` samples one query.
- Sources: limits:row15
- Cleanup: no

### R1-42 Module deinit can exceed the rc script's five-second stop grace
- Location: `P/pfb_dns_proxy.py:762`; `src/usr/local/pkg/pfblockerng/pfb_unbound.py:4001`
- Wrong: deinit gives several workers separate five-second join allowances, uses blocking sentinel puts on bounded queues, and stops the log listener without a join deadline. The rc caller allows five seconds in total.
- Scenario: service stop on busy or stalled storage.
- Consequence: the stop reaches KILL with counters and logs still pending.
- Sources: limits:row32
- Cleanup: no

### R1-43 Privilege drop empties supplementary groups; docs promise the account's groups
- Location: `P/pfb_dns_proxy.py:21`, `:153`
- Wrong: the help and docstring say supplementary groups are set to the target user's groups and that root-to-root changes nothing. `setgroups([])` empties the list, including for root-to-root. Tests expect the empty list.
- Scenario: a configured account needs supplementary-group access to module files.
- Consequence: access is lost after the drop.
- Sources: limits:row31, intent:row14
- Cleanup: no

### R1-44 Nested boot overwrites the saved stderr; partial init can skip `module.deinit`
- Location: `P/pfb_dns_proxy.py:118`
- Wrong: a nested boot overwrites the saved stderr with the first module's logger, then fails with "shim already installed". Shutting down the first module restores the logger instead of the original stream. A separate init failure after partial worker setup can uninstall builtins without calling `module.deinit`.
- Scenario: a second boot in the same process. Ordinary single-shot CLI exit limits reach.
- Consequence: stderr left pointing at a logger; module workers not shut down.
- Sources: runtime:row33
- Cleanup: no

### R1-45 stderr fallback checks only directory writability
- Location: `P/pfb_dns_proxy.py:107`
- Wrong: the real init opens a specific file, may fail removing or reopening it, and can leave no handler after repeated open failures. If it then installs its logging-backed stderr, later errors re-enter logging.
- Scenario: a log file that cannot be opened inside a writable directory (rotation or permission policy).
- Consequence: lost or re-entrant error output. Frequency depends on the appliance's rotation and permission policy.
- Sources: runtime:row34
- Cleanup: no

## Production: observer

### R1-46 `serve_observer` replaces a live socket at the path and later unlinks a successor's
- Location: `P/pfb_dns_proxy.py:442`, `:443`, `:499`
- Wrong: any socket at the path is unlinked on the assumption it is stale; ownership of the path is not tracked.
- Scenario: two instances sharing a module directory (different ports), or an overlapping restart.
- Consequence: the first owner loses incoming reports; its later `stop()` unlinks the second's endpoint, and can remove a replacement non-socket. The rc watchdog reduces reach by stopping the old process first. The stale-socket test closes the original descriptor before restarting.
- Sources: runtime:row24, limits:row19
- Cleanup: no

### R1-47 Observer path cleanup is incomplete on bind-then-fail and on unlink errors
- Location: `P/pfb_dns_proxy.py:447`, `:453`, `:498`
- Wrong: if bind succeeds but `chmod` or asyncio adoption fails, the fd closes and the pathname remains; `stop()` cannot clean it because `_observer` was never set. At shutdown, an unlink error other than ENOENT skips UDP task cancellation and module shutdown in `serve()`.
- Scenario: `chmod`/adoption failure after bind; an unlink failure at stop.
- Consequence: a stale socket node; skipped cancellation and module deinit. The observer failure test uses a pre-existing regular file and never reaches failure after a successful bind.
- Sources: runtime:row25, limits:row20, tests-ui:row36
- Cleanup: no

### R1-48 Receiver discards any report with more than eight EDNS options
- Location: `P/pfb_dns_proxy.py:277`; `P/pfb_upstream_observer.py:89`
- Wrong: the sender forwards all options; the receiver rejects the whole report above eight, after a one-time warning. RFC 6891 has no such count limit; the native module reads every option.
- Scenario: a valid upstream block response carrying more than eight options, one of them the block EDE.
- Consequence: the block marker is lost, with no log or counter entry, contradicting "a report for each upstream response". (runtime:row26 also covers the datagram size limit; see R1-49.)
- Sources: runtime:row26, boundaries:row24, intent:row17
- Cleanup: no

### R1-49 Observer report can exceed FreeBSD's 8 KiB Unix datagram limit and is silently lost
- Location: `P/pfb_upstream_observer.py:89`, `:92`; `P/pfb_dns_proxy.py:95`
- Wrong: options are hex-encoded (4 KiB of option data becomes 8 KiB of hex before JSON overhead). An option of exactly 8,192 hex characters passes the receiver's limit, yet the JSON envelope exceeds the stock FreeBSD 14.3/15 datagram limit. `sendto` gets EMSGSIZE and the exception is suppressed.
- Scenario: an upstream block response with a large option, or many options that exceed the limit in aggregate.
- Consequence: block logs and counters are lost on the appliance. `T/test_upstream_observer.py:287` calls the receiver directly and bypasses the transport.
- Sources: limits:row21, boundaries:row23, intent:row16
- Cleanup: no

### R1-50 All observer send failures are silent; bursts can overflow the receive buffer
- Location: `P/pfb_upstream_observer.py:93`
- Wrong: missing socket, permission errors, oversize messages and full buffers are all absorbed with no persistent signal. The FreeBSD receive buffer defaults to 16 KiB.
- Scenario: a burst of reports or a receiver that falls behind.
- Consequence: block counts are lost while DNS works; no outage signal. Linux tests affirm continuity with a missing socket only.
- Sources: boundaries:row25
- Cleanup: no

### R1-51 Observer socket trusts any same-UID sender
- Location: `P/pfb_dns_proxy.py:448`, `:595`
- Wrong: file ownership is the only authority; the receiver does not establish that Unbound produced a report.
- Scenario: another process running as the same user submits observations.
- Consequence: Upstream counts and attribution can be forged. Unrelated UIDs are a separate case (FreeBSD checks vnode write permission at connect).
- Sources: limits:row22
- Cleanup: no

### R1-52 Observer `init` keeps the socket and warning state after a `setblocking` failure
- Location: `P/pfb_upstream_observer.py:50`
- Wrong: if socket creation succeeds and `setblocking` fails, init reports logging disabled but retains the socket, with no callback registered. `deinit` closes it without clearing `_sock` or resetting `_warned`.
- Scenario: re-init after such a failure.
- Consequence: inherited warning suppression, or a closed socket reused if a new one cannot be created.
- Sources: runtime:row27
- Cleanup: no

### R1-53 Real-client attribution is best-effort per upstream callback
- Location: `P/pfb_upstream_observer.py:85`
- Wrong: a response for an internal query has no client list and logs as 127.0.0.1; a coalesced upstream fetch uses the first entry Unbound surfaces.
- Scenario: several clients ask the same name in flight.
- Consequence: a report credits a single waiter. Tests cover direct and sequential cache attribution, not an in-flight merge.
- Sources: intent:row15
- Cleanup: no

### R1-54 "Unbound clears AA on every reply" is overstated and unpinned
- Location: `P/pfb_upstream_observer.py:9`; `T/test_integration_unbound.py:668`
- Wrong: the Unbound encoder preserves authoritative flags on its corresponding paths and can set AA for local aliases. The integration probe reads the proxy's output and sets no AA bit in either raw fixture, so proxy re-encoding could hide Unbound preserving signals and removal of AA clearing has no positive control.
- Scenario: a Resolver answer with AA set upstream or from a local alias.
- Consequence: the claim (and continued reliance on the observer) rests on a test that cannot prove it.
- Sources: intent:row18, tests-ui:row20
- Cleanup: no

## Production: DoT configuration

### R1-55 DoT setup failures other than `DotConfigError` escape the fallback and stop plain DNS
- Location: `P/pfsense_dot.py:45`, `:86`, `:102`, `:106`
- Wrong: `_dot_setup` catches only `DotConfigError` and runs before binding. A non-ASCII `crt`/`prv`/CA field raises `ValueError` from base64 (only `binascii.Error` is caught); unsupported XML encodings or a huge all-decimal TLS port can raise; temporary directory creation, file open, writes and cleanup sit outside the `OSError` wrapper, which surrounds only `load_cert_chain`.
- Scenario: a damaged or imported config with non-ASCII certificate data; a full or unwritable temp filesystem, with DoT enabled.
- Consequence: the process exits before binding plain DNS and enters the supervisor restart loop, instead of reporting one DoT error and serving plain DNS. Tests use ASCII invalid-base64 fixtures and fail only the certificate load.
- Sources: runtime:row28, runtime:row29, limits:row23, boundaries:row21, intent:row12, intent:row13, tests-ui:row37, tests-ui:row38
- Cleanup: no

### R1-56 Missing CA reference or cycle silently yields a partial chain
- Location: `P/pfsense_dot.py:55`
- Wrong: OpenSSL loads a leaf and key without proving clients can build the intended chain; the proxy reports DoT ready.
- Scenario: a certificate whose CA reference is absent or cyclic.
- Consequence: clients needing the absent intermediate fail. The test asserts the partial bytes, not handshake verification.
- Sources: runtime:row30
- Cleanup: no

### R1-57 DoT certificate, chain and port are read once at startup
- Location: `P/pfb_dns_proxy.py:724`
- Wrong: the ensure-running path compares generated rc text, which contains `--dot` and the config path but not the certificate or port.
- Scenario: a Resolver TLS setting edit or certificate renewal followed by an apply that leaves the rc text unchanged, or a restart of Unbound only.
- Consequence: the proxy keeps the old TLS context or port until restarted. Which pfSense workflows also restart the proxy is unverified.
- Sources: runtime:row31, boundaries:row22
- Cleanup: no

## Production: wire codec and shim

### R1-58 Shim `install` does not roll back when `chdir` fails
- Location: `P/unbound_shim.py:443`, `:449`
- Wrong: `_saved`, builtins and `sys.path` are mutated before `chdir`, which sits outside the protected import block. A later import failure also rolls back only part of the state (cwd changed, dependency modules possibly cached).
- Scenario: a missing or unreadable module directory; the caller catches the error in a live process and retries.
- Consequence: injected builtins and path remain; the retry fails with "shim already installed". The CLI normally exits on the first failure. The shim failure test (`T/test_unbound_shim.py:346`) uses an existing directory and fails inside the imported module.
- Sources: runtime:row32, limits:row25, boundaries:row26, intent:row19, tests-ui:row30
- Cleanup: no

### R1-59 Compression pointers may target bytes that were never parsed as a name
- Location: `P/dnswire.py:219`, `:221`
- Wrong: the backwards-offset check alone does not establish a prior name boundary; a pointer may enter header or fixed-field data, which then decodes as a name. Hop and name-length limits still bound the traversal.
- Scenario: a malformed query with such a pointer.
- Consequence: malformed input reaches DNSBL as an ordinary name and can get a different answer from Unbound. The backwards-pointer tests check only self and forward targets.
- Sources: runtime:row38, limits:row13
- Cleanup: no

### R1-60 Backward-only pointer invariant does not prove acyclicity
- Location: `P/dnswire.py:201`
- Wrong: a label run can advance from the target back to the same pointer. Length and hop checks still terminate the read, but the explanatory invariant and the pointer-only cycle test do not account for the label-advance case.
- Scenario: a pointer to earlier labels that run forward into the pointer itself.
- Consequence: the stated invariant is wrong; termination relies on the other bounds.
- Sources: intent:row21
- Cleanup: no

### R1-61 Parser ignores trailing bytes and per-type RDATA length
- Location: `P/dnswire.py:264`
- Wrong: surplus bytes are ignored and opaque RDATA is accepted whatever its per-type length. Trailing bytes are explicitly tested as accepted.
- Scenario: a packet whose declared records fit but whose wire shape is otherwise invalid for native Unbound.
- Consequence: a local DNSBL success where Unbound would reject. Native parity needs checking per record and transport path.
- Sources: runtime:row39
- Cleanup: no

### R1-62 Legacy compressed RDATA types keep embedded pointers when re-encoded
- Location: `P/dnswire.py:61`
- Wrong: the rewriter preserves embedded pointers in RP, AFSDB, RT and other legacy RDATA types (RFC 3597 recommends decoding them).
- Scenario: such a record reaches a synthesized, relocated answer.
- Consequence: its RDATA points at unrelated output. Whether supported Unbound output or an allowed SafeSearch chain can supply this form is unconfirmed.
- Sources: boundaries:row28
- Cleanup: no

### R1-63 Upstream replies are parsed and expanded synchronously with no record-count guard
- Location: `P/pfb_dns_proxy.py:365`; `P/dnswire.py:264`
- Wrong: the query section-count guard has no upstream equivalent. Replies up to one TCP frame are parsed and expanded on the event loop; each repeated name follows pointers independently, then the shim groups and copies records.
- Scenario: a large upstream reply.
- Consequence: unrelated queries and timers stall, even when the response is relayed verbatim.
- Sources: limits:row12
- Cleanup: no

### R1-64 TXT construction uses shell rules (`shlex.split`), not DNS master-file rules
- Location: `P/dnswire.py:340`
- Wrong: numeric and DNS escape sequences in the legacy DNS control response can be read as literal or shell-escaped text. The control action runs before the TXT is built.
- Scenario: a control response string containing DNS escapes.
- Consequence: wrong TXT content, or SERVFAIL after the action already took effect. Coverage of escapes against the shipped command strings is unsettled.
- Sources: runtime:row40
- Cleanup: no

### R1-65 RRSIG attachment to its RRset depends on record order
- Location: `P/unbound_shim.py:210`
- Wrong: a signature arriving before its covered RR becomes a separate set and is never attached; native Unbound handles both orders.
- Scenario: an upstream reply with RRSIG first.
- Consequence: `an_numrrsets` and the first RRset's type drift, affecting logger type and CNAME inspection. The test supplies data before signature only. Which order the appliance's backend emits is unverified.
- Sources: runtime:row41, boundaries:row27, intent:row20
- Cleanup: no

### R1-66 `DNSMessage.set_return_msg` ignores `question`/`default_ttl` and can raise instead of returning False
- Location: `P/unbound_shim.py:283`
- Wrong: `self.question` and `default_ttl` are ignored, and the RRset view is built outside the `ValueError` catch.
- Scenario: unsupported text or an oversized synthesized RDATA; a caller relying on the default TTL or a changed question.
- Consequence: lost data or an exception instead of `False`. Shipped call sites pass an explicit TTL and use the constructor's question.
- Sources: runtime:row42
- Cleanup: no

### R1-67 `DnsMsg` exposes two unsynchronized representations
- Location: `P/unbound_shim.py:242`
- Wrong: mutable wire-section lists and a separately computed RRset view; mutating one does not update the other.
- Scenario: a module consumer mutates either representation.
- Consequence: the change is invisible on the other side. The inline relay test proves byte preservation for an unchanged message only.
- Sources: runtime:row43
- Cleanup: no

## Integration with the appliance (outside the Python scope, reported by reviewers)

### R1-68 Independent pfB-DNS mode from issue #3515 is unreachable from the shipped service
- Location: `P/pfb_dns_proxy.py:687`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12532`, `:4061`
- Wrong: the UI still uses the DNSBL checkbox, the move requires enabled DNSBL, and the rc command always boots the module.
- Scenario: the owner disables DNSBL expecting a module-free proxy to keep fronting UDP, TCP and DoT.
- Consequence: the Resolver is restored instead. Python and Docker tests pass the flag directly and cannot validate the owner workflow.
- Sources: intent:row1
- Cleanup: no

### R1-69 Generated rc command never passes `--no-module`
- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`
- Wrong: the generated launch always tries to import the module whenever a moved-resolver snapshot remains.
- Scenario: a failed restore or config restore leaves the snapshot while DNSBL is disabled or its files are absent.
- Consequence: the proxy boots (or fails to boot) the module where forwarding-only is wanted. No forwarding-only oracle covers the combination; reach depends on what each failed-restore path leaves in the module directory and ini.
- Sources: runtime:outside4, tests-ui:row46
- Cleanup: no

### R1-70 Listen mode `all` snapshots the current addresses into the rc script
- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3977`
- Wrong: native pfSense emits `interface-automatic` for this mode; the proxy gets a fixed address list.
- Scenario: a later DHCP or prefix-delegation address change.
- Consequence: no service on the new address until a package apply or restart.
- Sources: boundaries:outside1
- Cleanup: no

### R1-71 Explicit IPv6 link-local listen selections are stripped
- Location: `src/usr/local/pkg/pfblockerng/pfblockerng.inc:3999`
- Wrong: native pfSense passes IP listen addresses to Unbound; the generator removes link-local ones.
- Scenario: a site using a scoped resolver address.
- Consequence: lost service on that address. Whether the historical GUI allowed selecting such addresses is unsettled.
- Sources: boundaries:outside2
- Cleanup: no

### R1-72 Loopback-only bind is treated as usable while the PHP liveness check sees only the process
- Location: `P/pfb_dns_proxy.py` bind path (no line given); PHP liveness predicate in `pfblockerng.inc`
- Wrong: the Python process considers "loopback bound, intended LAN address failed" a usable layout; the PHP predicate primarily observes process identity.
- Scenario: the LAN address fails to bind at apply.
- Consequence: the service looks healthy while LAN clients are not served; apply convergence unverified end to end.
- Sources: intent:outside1
- Cleanup: no

## Cleanup and rule conformance (no wrong behaviour claimed)

### R1-73 Normalized values derived more than once
- Location: `P/dnswire.py:370`; `P/pfsense_dot.py:86`; `P/pfb_dns_proxy.py:181`, `:690`, `:741`
- Wrong: type uppercasing twice and TTL conversion twice; ports and upstream values parsed repeatedly. Violates "derive normalized form of value once" (`.agents/policy/coding.md:28`).
- Scenario: none (rule conformance).
- Consequence: duplicated conversion; bind each normalized value once or pass the parsed endpoint on.
- Sources: intent:row22
- Cleanup: yes

### R1-74 Observer module lacks `from __future__ import annotations` and type hints
- Location: `P/pfb_upstream_observer.py:47`
- Wrong: all five new observer entry points are unannotated and the future import is missing, against `.agents/context/lang-python.md:5-6`.
- Scenario: none (rule conformance).
- Consequence: project rule violated; shared stub types exist for the injected objects.
- Sources: intent:row23
- Cleanup: no

### R1-75 Eight-line design comment exceeds the comment budget
- Location: `P/pfb_dns_proxy.py:384`
- Wrong: the internal explanation restates the SafeSearch algorithm beside the code, beyond "default budget ≤3 lines" and "design rationale lives in ADR / architecture-notes" (`.agents/policy/coding.md:11-12`).
- Scenario: none (rule conformance).
- Consequence: duplicated rationale; keep the callable contract and a pointer.
- Sources: intent:row24
- Cleanup: yes

### R1-76 Test-only seams in production: `on_ready`, external stop event, per-frontend cap parameters
- Location: `P/pfb_dns_proxy.py:711`, `:303`-`:304`
- Wrong: production supplies neither `on_ready` nor the optional stop event; the cap parameters are supplied only by tests.
- Scenario: none.
- Consequence: an extra parameter and branch for stop ownership; one readiness/shutdown contract would do.
- Sources: intent:row25
- Cleanup: yes

### R1-77 Unused shim surface: `default_ttl`, `question`, `ReplyAddr.port`, `qclass_str`, `rr_ttl`, `module_env.cfg/worker`
- Location: `P/unbound_shim.py:261`
- Wrong: `DNSMessage.default_ttl` and `question` are written and never read by the shim; several exposed fields are test-only; `module_env.cfg/worker` never leave the shim.
- Scenario: none.
- Consequence: unused surface; drop it or tie it to a specific native compatibility requirement.
- Sources: intent:row26
- Cleanup: yes

### R1-78 Test-only compatibility code: `Message.opcode`, `RRSets` out-of-range, observer's empty `DnsMsg` fields
- Location: `P/dnswire.py:119`; `P/unbound_shim.py:145`
- Wrong: `Message.opcode` has only a test reader while production repeats the bit expression before parsing; `RRSets` out-of-range behaviour is tested directly though shipped consumers index within generated counts; the observer has no consumer for most fields of its synthetic `DnsMsg`.
- Scenario: none.
- Consequence: unused compatibility code.
- Sources: intent:row27
- Cleanup: yes

### R1-79 Tests duplicate the `running_proxy` child lifecycle and boot plumbing
- Location: `T/test_privilege_drop.py:214`; `T/frontend_helpers.py:320`-`:352`; `T/test_listen_errors.py:48`-`:84`; `T/test_upstream_observer.py:379`-`:411`
- Wrong: the manual child lifecycle repeats the helper's readiness regex, watchdog, SIGTERM and reaping (about 20-25 lines); boot monkeypatch/readiness plumbing is repeated in two more files.
- Scenario: none.
- Consequence: duplicated test code.
- Sources: intent:row36
- Cleanup: yes

## Tests

### R1-80 Two new root-only no-module cases are missing from the skip allowlist
- Location: `T/test_privilege_drop.py:254`; `tests/skip-allowlist.txt:79`-`:81`
- Wrong: the two no-module parametrizations skip on a non-root runner but have no allowlist entries; the module-mode cases have both.
- Scenario: ordinary non-root CI.
- Consequence: the required post-pytest JUnit step rejects unlisted skips ("A skip not on the file fails", `.agents/policy/testing.md:70`), so the gate fails independently of test results.
- Sources: boundaries:row29, intent:row28, tests-ui:row1
- Cleanup: no

### R1-81 Elapsed-time assertions stand in for "rejected without parsing"
- Location: `T/test_hostile.py:89`, `:93`, `:106`, `:113`
- Wrong: two tests assert a 50 ms wall-clock ceiling (violates "duration never an assertion", `.agents/policy/testing.md:42`), and the question-count test uses elapsed time as evidence the parser was never called.
- Scenario: a scheduler pause fails correct code; parse-then-reject passes (the two-question and pointer-chain cases already fail inside the parser).
- Consequence: flaky on load, and expensive work before the guard is not detected.
- Sources: intent:row29, tests-ui:row2, tests-ui:row3
- Cleanup: no

### R1-82 Record-count boundary test uses only additional records
- Location: `T/test_hostile.py:117`
- Wrong: the eight/nine boundary is exercised through the additional section alone.
- Scenario: a guard that omits answers or authority, or checks each section separately.
- Consequence: the regression passes and excess records reach the parser.
- Sources: tests-ui:row4
- Cleanup: no

### R1-83 Slow-reader test never proves the drain deadline ran
- Location: `T/test_hostile.py:209`
- Wrong: the test lowers the read timeout too, reads a reply prefix and waits for EOF; it never shows its drain double ran.
- Scenario: the drain call is removed.
- Consequence: still green, because the next idle read closes the socket; a non-reading peer can hold a production slot.
- Sources: tests-ui:row5
- Cleanup: no

### R1-84 Fixed-time waits coordinate concurrency in `test_hostile.py`
- Location: `T/test_hostile.py:165`, `:292`
- Wrong: the UDP cap test polls for four responses and waits 0.3 s for absence; the reconnect test sleeps to let EOF arrive. Violates "no fixed-time waits to coordinate concurrency" (`.agents/context/lang-python.md:18-22`) and the drain barrier rule (`.agents/policy/testing.md:42`).
- Scenario: a scheduler stall.
- Consequence: a different branch is exercised than intended. The no-module UDP test has an event seam for receipt, though its own absence claim needs a completion barrier.
- Sources: intent:row30
- Cleanup: no

### R1-85 EMFILE test does not check that the warning names descriptor exhaustion
- Location: `T/test_hostile.py:203`
- Wrong: the test requires exactly one warning, not its content.
- Scenario: local resource exhaustion reported as an upstream failure (see R1-3).
- Consequence: the misreport passes.
- Sources: runtime:outside1
- Cleanup: no

### R1-86 Shared TCP/DoT connection cap is never tested with mixed occupancy
- Location: `T/test_connection_limits.py:73`, `:188`, `:316`, `:338`
- Wrong: every cap scenario runs one listener type. The handshake-overlap test also relies on scheduling after client connect without observing server-side admission.
- Scenario: a split into separate caps for plain TCP and DoT.
- Consequence: passes while both quotas fill at once.
- Sources: limits:row28, tests-ui:row6
- Cleanup: no

### R1-87 Connection-limit tests depend on real timers
- Location: `T/test_connection_limits.py:253`, `:363`
- Wrong: the idle-vs-over-cap scenario assumes the second connection is refused before a 0.2 s real deadline (sometimes with a TLS handshake); the handshake timeout test also uses a real timer. Controlled-clock requirement: `.agents/policy/testing.md:42`.
- Scenario: a paused or loaded runner frees the first slot first.
- Consequence: correct behaviour is rejected (flaky).
- Sources: intent:row35, tests-ui:row7
- Cleanup: no

### R1-88 Group Policy overlap test creates "simultaneous" queries with a 0.3 s delay
- Location: `T/test_integration_unbound.py:218`, `:453`
- Wrong: the test delays the first authoritative reply and relies on write order; it never holds the response until both queries have passed admission and reached Unbound, nor asserts processing order. The reverse-order parameter controls send order only.
- Scenario: a slow schedule or serialized handling.
- Consequence: passes without overlap and misses a race between bypassed and filtered clients.
- Sources: limits:row29, intent:row31, tests-ui:row8
- Cleanup: no

### R1-89 Default UDP/TCP cap values are never tested
- Location: `P/pfb_dns_proxy.py:89`
- Wrong: cap tests always pass explicit small caps, unlike the tests for the two default deadlines.
- Scenario: a bad default.
- Consequence: valid queries dropped or descriptors exhausted with green tests.
- Sources: tests-ui:row9
- Cleanup: no

### R1-90 UDP overload flag reset is unpinned
- Location: `P/pfb_dns_proxy.py:586`
- Wrong: UDP overload tests never fill the cap again after the first burst drains; the TCP suite tests its analogous reset.
- Scenario: the reset is lost.
- Consequence: overload diagnostics suppressed for the rest of the daemon lifetime.
- Sources: tests-ui:row10
- Cleanup: no

### R1-91 Busy-port scenarios reserve TCP only
- Location: `T/test_listen_errors.py:38`
- Wrong: the case "TCP binds, UDP fails" has no oracle for the TCP close in the partial-bind path.
- Scenario: a leaked TCP listener on partial bind.
- Consequence: a phantom occupied port preventing retry, undetected.
- Sources: tests-ui:row11
- Cleanup: no

### R1-92 Per-address DoT test probes only plain UDP
- Location: `T/test_listen_errors.py:137`
- Wrong: the test returns the bound list but sends only a plain UDP probe.
- Scenario: a listed surviving DoT socket that cannot complete a TLS query.
- Consequence: passes.
- Sources: tests-ui:row12
- Cleanup: no

### R1-93 Port helper releases the port before consumers bind it
- Location: `T/dot_helpers.py:23`; `T/test_integration_unbound.py:149`
- Wrong: a TCP port is released before use; silent-upstream tests use the helper without holding a UDP port; real Unbound has the same release-before-bind race.
- Scenario: another test or the same process's port-0 bind takes the port.
- Consequence: flaky DoT and integration tests, or an invalidated "silent upstream" premise.
- Sources: tests-ui:row13
- Cleanup: no

### R1-94 Test assumes 203.0.113.9 cannot be bound
- Location: `T/test_listen_errors.py:103`
- Wrong: the suite binds 203.0.113.9 and expects EADDRNOTAVAIL.
- Scenario: a host configured for non-local binding.
- Consequence: the bind succeeds and the test result differs; the assumption should be explicit or injected.
- Sources: intent:row37
- Cleanup: no

### R1-95 Integration tests assume the Docker daemon shares the test process's loopback
- Location: `T/test_integration_unbound.py:173`
- Wrong: containers run in the daemon host's network while the fake authoritative and frontend run in the pytest process's network.
- Scenario: a remote daemon, or a containerized runner with a host socket.
- Consequence: a supported Linux run fails for topology.
- Sources: tests-ui:row14
- Cleanup: no

### R1-96 Each xdist worker may build the image; the clause test builds inside a 60 s alarm
- Location: `T/test_integration_unbound.py:177`; `T/test_unbound_clause_shape.py:85`
- Wrong: every requesting worker can inspect a cold tag and start its own build; the clause-shape path builds within the 60 s per-test alarm despite a 900 s subprocess budget.
- Scenario: a cold parallel CI run.
- Consequence: failure before any DNS is tested.
- Sources: tests-ui:row15
- Cleanup: no

### R1-97 Integration image is unpinned (floating Debian tag, unpinned apt, cached local tag reused)
- Location: `T/test_integration_unbound.py:43`, `:45`, `:48`, `:504`
- Wrong: assertions drawn from Unbound 1.26.1 run against whatever version the image holds; a cached tag is accepted without inspection. The fixture's empty chroot and user also leave the observer privilege boundary to smoke tests, and the repo-wide pytest command now needs Docker/image access.
- Scenario: a Debian or daemon image update, or a stale local build.
- Consequence: the gate verdict changes for the same checkout, or a stale build passes.
- Sources: boundaries:row30, intent:row34, tests-ui:row16
- Cleanup: no

### R1-98 `LogTail` signals only line arrival, never EOF or child exit
- Location: `T/test_integration_unbound.py:116`
- Wrong: a failed Docker log follower makes tests wait for readiness until the watchdog; `close` uses unbounded wait and join; partially initialized container/fixture paths can miss cleanup. Conflicts with "observe exceptions, failed exits and premature EOF promptly" and "interrupt and reap owned work" (`.agents/policy/testing.md:42`).
- Scenario: the log follower dies.
- Consequence: slow, uninformative failure; possible hang at close.
- Sources: intent:row32
- Cleanup: no

### R1-99 Integration fixture acquires resources before entering its cleanup block
- Location: `T/test_integration_unbound.py:182`
- Wrong: the fake-authoritative thread starts before config generation and container startup enter a cleanup block; the clause helper has the same `LogTail` cleanup window.
- Scenario: a setup I/O error, Docker timeout or `LogTail` construction failure.
- Consequence: sockets, a thread or a detached container left alive.
- Sources: tests-ui:row17
- Cleanup: no

### R1-100 Test helpers leak earlier peers when a later acquisition fails
- Location: `T/frontend_helpers.py:190`, `:282`, `:300`
- Wrong: `FakeProxyUpstream` arms TCP before UDP, and the UDP/TCP concurrent client helpers build connections before entering their cleanup blocks.
- Scenario: an exception while opening the second or later peer.
- Consequence: sockets retained until event-loop teardown or GC, unclosed-transport warnings, and a masked initiating failure.
- Sources: runtime:outside2, tests-ui:row18
- Cleanup: no

### R1-101 Allowed query used as a log barrier for the blocked query
- Location: `T/test_integration_unbound.py:261`, `:377`
- Wrong: the allowed query's log line is taken as proof the blocked query did not reach the resolver, over separate upstream sockets (same oracle in the DoT case).
- Scenario: a regression that returns the VIP and forwards the blocked name in a background task.
- Consequence: the allowed log line arrives first and the test stays green while the blocked query reaches the resolver.
- Sources: tests-ui:row19
- Cleanup: no

### R1-102 Clause-shape test filters out the sockets it should catch
- Location: `T/test_unbound_clause_shape.py:74`
- Wrong: the test named "holds only loopback 5353 and 5354" ignores wildcard and non-loopback binds before comparing; the input clause comes from a PHP test constant with a handwritten pfSense preamble.
- Scenario: a regression exposing an extra wildcard or external bind, or production generating a different clause.
- Consequence: green. Weakens the regression proof required at `.agents/policy/testing.md:17`. The appliance smoke has a separate stray-socket assertion.
- Sources: intent:row33, tests-ui:row21
- Cleanup: no

### R1-103 Socket-table fixtures pin little-endian hex words
- Location: `T/test_unbound_clause_shape.py:46`
- Wrong: the Linux socket table parsing assumes little-endian words.
- Scenario: a big-endian test host.
- Consequence: the sockets are missed. Settle against the supported test architecture list.
- Sources: boundaries:row31
- Cleanup: no

### R1-104 Child helper stops draining stderr after the listening line
- Location: `T/frontend_helpers.py:343`
- Wrong: the helper yields once it sees the listening log and no longer reads the pipe.
- Scenario: enough later child output to fill the pipe.
- Consequence: the child blocks, distorting the DNS workload or the graceful shutdown under test.
- Sources: boundaries:row32
- Cleanup: no

### R1-105 No IPv6 client exercises the request paths
- Location: `P/pfb_dns_proxy.py:530`
- Wrong: endpoint normalization and header packing have IPv6 unit coverage and the smoke checks IPv6 listeners, but request paths use IPv4 clients.
- Scenario: a broken IPv6 transport/address handoff.
- Consequence: binds and passes both suites while IPv6 queries fail or reach Unbound under the wrong identity.
- Sources: tests-ui:row22
- Cleanup: no

### R1-106 DO on client-facing local answers/errors and CD propagation are unpinned
- Location: `P/pfb_dns_proxy.py:247`
- Wrong: tests assert EDNS presence on blocked answers and DO on the SafeSearch chase, never DO on local answers or errors, nor CD on either path.
- Scenario: flag removal in either serializer.
- Consequence: ships with green tests.
- Sources: tests-ui:row24
- Cleanup: no

### R1-107 "Reply clears RD" test supplies a query with RD already clear
- Location: `T/test_frontend_e2e.py:95`
- Wrong: with `rd=False`, clearing and echoing RD are indistinguishable; production echoes. The EDNS assertion checks the type alone.
- Scenario: any change to RD handling.
- Consequence: the test cannot detect it; its name misstates the behaviour.
- Sources: limits:row33, intent:row39
- Cleanup: no

### R1-108 Observer/shim tests pre-`chdir` into the module directory
- Location: `T/test_upstream_observer.py:386`, `:415`
- Wrong: the helper changes into the requested module directory first; the shim install test does the same.
- Scenario: boot stops changing directories.
- Consequence: the lifecycle test still finds the relative socket; loading the ini and observer socket placement from the production start directory can break unnoticed.
- Sources: tests-ui:row28
- Cleanup: no

### R1-109 "No-module leaves CWD alone" has no witness
- Location: `T/test_no_module.py:298`
- Wrong: the test checks the reply and socket existence, while both the startup CWD and the empty module directory lack a socket.
- Scenario: CWD changed only when the module directory exists.
- Consequence: passes.
- Sources: tests-ui:row29
- Cleanup: no

### R1-110 Bad-RR test starts with `return_msg` already None
- Location: `T/test_unbound_shim.py:249`
- Wrong: clearing `return_msg` on failure passes, although the module can build replacements over an existing upstream response.
- Scenario: a destructive failed replacement.
- Consequence: undetected.
- Sources: tests-ui:row31
- Cleanup: no

### R1-111 No-retention test repeats one query and inspects only direct containers
- Location: `T/test_unbound_shim.py:111`
- Wrong: one query object repeated; sizes of direct module containers only.
- Scenario: caching one entry per distinct name in a nested object.
- Consequence: passes while memory grows over daemon uptime.
- Sources: tests-ui:row32
- Cleanup: no

### R1-112 Observer `deinit` is not tested
- Location: `T/test_upstream_observer.py:58`
- Wrong: the fixture replaces only query-response registration and closes the socket directly at teardown.
- Scenario: a broken `deinit`.
- Consequence: the observer descriptor leaks on reload with no failing test.
- Sources: tests-ui:row33
- Cleanup: no

### R1-113 Observer startup fallback branches have no witness
- Location: `P/pfb_upstream_observer.py:49`
- Wrong: tests use successful socket creation and callback registration only.
- Scenario: an unavailable socket or a registry refusal.
- Consequence: the resolver fails to start, or logging is silently disabled, with a green suite.
- Sources: tests-ui:row34
- Cleanup: no

### R1-114 Malformed-report tests watch only the downstream block log
- Location: `T/test_upstream_observer.py:269`
- Wrong: calling the module for a rejected datagram still passes if the module cannot classify or format it.
- Scenario: the receiver stops rejecting a malformed report.
- Consequence: parser rejection and module-side disregard are indistinguishable; direct dispatch observation is needed.
- Sources: tests-ui:row35
- Cleanup: no

### R1-115 No end-to-end trust-chain test for DoT
- Location: `T/test_dot.py:74`
- Wrong: CA tests compare placeholder PEM bytes; real handshakes use a self-signed leaf.
- Scenario: a regression dropping intermediates at context load.
- Consequence: all tests green while PKI clients reject the server.
- Sources: tests-ui:row39
- Cleanup: no

### R1-116 Test logging interception starts after boot
- Location: `T/conftest.py:44`
- Wrong: real init can open, remove or rotate files under `/var/log/pfblockerng`, and root logging can retain the handler; the `quiet_boot` variants share the setup.
- Scenario: a host that has those files.
- Consequence: a fixture modifies application logs or leaks logging state into sibling tests.
- Sources: tests-ui:row41
- Cleanup: no

### R1-117 Hang guard replaces an existing interval timer and does not restore it
- Location: `T/hang_guard.py:25`
- Wrong: the fixture replaces an existing real-time interval timer and clears it at teardown, restoring only the handler; its canary launches with no prior alarm.
- Scenario: a host or plugin watchdog already armed in that worker.
- Consequence: that watchdog disappears; later stuck work may never be interrupted.
- Sources: tests-ui:row42
- Cleanup: no

### R1-118 Hang guard's `TimeoutError` can be swallowed by production handlers
- Location: `T/hang_guard.py:22`
- Wrong: `TimeoutError` is also a routinely handled network error.
- Scenario: the one-shot alarm fires inside a runtime handler that catches `TimeoutError`.
- Consequence: the alarm is consumed and the watchdog claim no longer holds for that scenario.
- Sources: runtime:outside3
- Cleanup: no

### R1-119 Observer tests bind an absolute UNIX path under pytest's temp directory
- Location: `T/test_upstream_observer.py:88`
- Wrong: several tests bind an absolute address under long per-test temp paths; production uses a short relative name.
- Scenario: a sufficiently long basetemp.
- Consequence: bind fails independently of functionality.
- Sources: tests-ui:row43
- Cleanup: no

### R1-120 `_interpreter_for` proves only stdlib import for the dropped user
- Location: `T/test_privilege_drop.py:212`
- Wrong: the root-started child imports the rest of the DNS proxy after startup in a different context, module files are staged separately, and the test can select a Python version different from the shipped runtime.
- Scenario: a root CI seat with a different interpreter.
- Consequence: the verdict may not reflect the shipped runtime; inspect the chosen executable version to settle.
- Sources: tests-ui:row44
- Cleanup: no

### R1-121 Root-run privilege test stages importable Python in a world-writable directory
- Location: `T/test_privilege_drop.py:183`, `:207`
- Wrong: importable Python is staged in a world-writable directory and the test includes a root-to-root invocation.
- Scenario: another local user changes files there before import.
- Consequence: code execution in a privileged test process.
- Sources: limits:row30
- Cleanup: no

### R1-122 `test_dnswire.py` description says all packets are hand-built
- Location: `T/test_dnswire.py:1`, `:24`-`:38`
- Wrong: the complete response comes from the production encoder and the truncation cases slice its output.
- Scenario: none (description accuracy).
- Consequence: the stated independence of the vectors is overstated; describe the round-trip and truncation fixture accurately.
- Sources: intent:row40
- Cleanup: no

## Counts

| Area | Table rows | Outside-area bullets carried | Raw candidates |
|---|---|---|---|
| runtime | 43 | 4 | 47 |
| limits | 33 | 0 | 33 |
| boundaries | 32 | 2 | 34 |
| intent | 40 | 1 | 41 |
| tests-ui | 46 | 0 | 46 |
| Total | 194 | 7 | 201 |

Distinct entries: 122 (R1-1 to R1-122), 6 of them `Cleanup: yes`.

Every raw candidate appears in exactly one entry's Sources (checked by script against the row counts above).
