# Merged findings, run 3 (pfBlockerNG/pfBlockerNG#3517 at `8ce115ea7e36968faba216c9769fa5c4b268c29b`)

Production paths are relative to `src/usr/local/pkg/pfblockerng/dns_proxy/`, test paths to `tests/dns_proxy/`, unless a longer path is given. Candidate ids are `<area>:row<N>`, N being the row's position in that report's candidate table (tests-ui rows after the blank line continue the numbering: row47 to row57). Nothing was judged or dropped; every entry is an unproven suspicion.

### R3-1 Local DNSBL and noAAAA decisions bypass Unbound's client ACL
- Location: `pfb_dns_proxy.py:358`
- Wrong: Unbound's access control is evaluated only on forwarded queries; a decision the module finishes at NEW returns before Unbound sees the client.
- Scenario: a client on a subnet configured for refusal asks for a blocked name or an AAAA under noAAAA.
- Consequence: the refused client receives a locally generated answer and can affect DNSBL counters. The refused-subnet integration test (`test_integration_unbound.py:291`) queries only an allowed, forwarded name.
- Sources: boundaries:row1, limits:row1, runtime:row1
- Cleanup: no

### R3-2 A forwarded REFUSED can be replaced by a positive SafeSearch answer
- Location: `pfb_dns_proxy.py:370` (also `:372`; module side `pfb_unbound.py:7305`, `:7337`)
- Wrong: MODDONE runs with the upstream REFUSED rcode; the shipped SafeSearch CNAME handler plants a redirect, the chase is refused too, and the baked-address fallback resets the rcode to NOERROR.
- Scenario: a refused client asks for a SafeSearch name.
- Consequence: the client receives a successful answer despite the resolver's denial. Independent of the pre-forward ACL gap (R3-1).
- Sources: boundaries:row2, runtime:row2
- Cleanup: no

### R3-3 Unbound local zones, host overrides and views lose precedence to module decisions
- Location: `pfb_dns_proxy.py:358`
- Wrong: names the module finishes at NEW never reach the resolver's local data or per-client views.
- Scenario: an operator's host override names a host that a feed also lists.
- Consequence: the internal address becomes the DNSBL VIP. The integration fixture uses a forwarded zone for its blocked name.
- Sources: runtime:row3
- Cleanup: no

### R3-4 The one-question requirement rejects valid zero-question DNS Cookie queries
- Location: `pfb_dns_proxy.py:340` (`:339`); pinned by `test_no_module.py:105`
- Wrong: the unconditional "exactly one question" check answers FORMERR before Unbound sees the packet, also in forward-only mode.
- Scenario: a client sends a server-cookie query with an empty question section and a COOKIE option (RFC 7873 §5.4, RFC 9619 §4).
- Consequence: cookie negotiation fails; the no-module and header tests pin the rejection.
- Sources: boundaries:row3, intent:row2
- Cleanup: no

### R3-5 Local replies reduce EDNS to the first OPT record's DO bit
- Location: `pfb_dns_proxy.py:245` (`:246`)
- Wrong: local processing accepts duplicate OPT records and unsupported EDNS versions, uses the first OPT, and returns version zero with an ordinary status; COOKIE is discarded.
- Scenario: a client negotiating a newer EDNS version, sending two OPT records, or holding a cookie negotiated with Unbound receives a locally built answer.
- Consequence: no BADVERS, no FORMERR; a client expecting COOKIE must discard the local answer (RFC 6891, RFC 7873 §5.3).
- Sources: boundaries:row4, runtime:row10
- Cleanup: no

### R3-6 A signed query answered or rewritten locally loses TSIG
- Location: `pfb_dns_proxy.py:259`
- Wrong: the proxy emits the module's records plus an empty OPT, with no transaction signature.
- Scenario: a TSIG-signed query hits a local decision or a rewritten reply.
- Consequence: a verifying client cannot authenticate the result (RFC 8945 §5.3); unmodified forwarding keeps the signature.
- Sources: runtime:row11
- Cleanup: no

### R3-7 Locally assembled UDP answers have no payload limit or truncation
- Location: `pfb_dns_proxy.py:582` (`:584`)
- Wrong: the rebuilt answer is sent whole, with no check against the client's advertised payload size or the 512-byte default and no TC response. The chase also replaces the client's size with 1232.
- Scenario: a SafeSearch CNAME is added to a target response already close to the client's limit.
- Consequence: the answer is fragmented or dropped with TC clear, so the client has no signal to retry over TCP (RFC 1035 §4.2.1, RFC 6891 §6.2.3).
- Sources: boundaries:row5, limits:row18, runtime:row8
- Cleanup: no

### R3-8 A rebuilt TCP answer above 65,535 bytes raises outside the exception handler
- Location: `pfb_dns_proxy.py:545`
- Wrong: the frame-length pack fails when a maximum-sized target reply grows after the CNAME is added or compressed rdata is expanded.
- Scenario: a chased target reply near 64 KiB.
- Consequence: TCP and DoT clients lose the connection with no DNS response.
- Sources: runtime:row9
- Cleanup: no

### R3-9 The SafeSearch chase drops TC from a truncated target reply
- Location: `pfb_dns_proxy.py:401`
- Wrong: only the target's answer section survives the chase.
- Scenario: the UDP target reply has TC set, with no address or an address prefix.
- Consequence: the client gets the baked address, a lone CNAME or a partial success and never retries over TCP.
- Sources: boundaries:row6, runtime:row5
- Cleanup: no

### R3-10 A target NXDOMAIN becomes a positive bare CNAME
- Location: `pfb_dns_proxy.py:402`
- Wrong: the target's rcode, authority SOA and negative TTL are discarded.
- Scenario: the chased target is NXDOMAIN and no baked address exists.
- Consequence: the client receives NOERROR with a lone CNAME. `test_safesearch.py:218` checks a bare CNAME only for a NODATA target.
- Sources: runtime:row6
- Cleanup: no

### R3-11 The chase forces RD, clears CD and drops the client's EDNS options
- Location: `pfb_dns_proxy.py:399`
- Wrong: the chase query is rebuilt with RD set, CD clear and an OPT that keeps only DO.
- Scenario: a nonrecursive client, a client asking for unchecked data, or a client whose subnet option affects the target.
- Consequence: a recursive lookup the client did not ask for, a different answer or a baked fallback after validation, or a different view.
- Sources: boundaries:row7, runtime:row7
- Cleanup: no

### R3-12 Local decisions ignore the question class
- Location: `pfb_dns_proxy.py:358` (`:354`)
- Wrong: non-IN questions are accepted for local filtering; the module builds IN records and `_answer` echoes the original class in the question.
- Scenario: a CHAOS A question for a blocked name.
- Consequence: the reply carries an IN address RR under a non-IN question. `test_hostile.py:306` checks only the class delivered to `operate`.
- Sources: boundaries:row8, runtime:row4
- Cleanup: no

### R3-13 Unchanged-message detection compares object identity and rcode only
- Location: `pfb_dns_proxy.py:371` (`:373`; module side `pfb_unbound.py:7347`)
- Wrong: a module that modifies the existing reply in place (flags, records, security) still gets the original upstream bytes relayed.
- Scenario: the shipped SafeSearch handler recognises a matching upstream CNAME and sets `rep.security` in place.
- Consequence: the original AD bit can be relayed although the module marked the answer insecure. To verify with a signed, naturally matching redirect.
- Sources: boundaries:row9, runtime:row32
- Cleanup: no

### R3-14 The cache and local reply callbacks are registered but never dispatched
- Location: `pfb_dns_proxy.py:412` (`:411`; logger at `pfb_unbound.py:3849`, `:3863`)
- Wrong: the shim registers `reply_cache` and `reply_local`, but the frontend never selects either.
- Scenario: a backend cache hit or resolver local-data answer.
- Consequence: it is logged as a regular reply; operators lose the cache/local origin labels of the existing reply logger.
- Sources: boundaries:row10, runtime:row34
- Cleanup: no

### R3-15 An upstream SERVFAIL can be counted twice
- Location: `pfb_dns_proxy.py:411`
- Wrong: MODDONE calls `get_details_reply`, then the servfail callback calls it again.
- Scenario: a real upstream SERVFAIL for a non-loopback client with the resolver counter enabled.
- Consequence: duplicate counter increments. Forwarding silence takes another path, so the timeout test misses it.
- Sources: runtime:row35
- Cleanup: no

### R3-16 The partial type-name table changes names in logs
- Location: `dnswire.py:85` (`:86`); class names at `unbound_shim.py:189`
- Wrong: the mnemonic map omits assigned types (CAA, TLSA, NAPTR); the class renderer knows only IN. Native pythonmod delegates both to sldns.
- Scenario: an ordinary CAA query, or a CH query.
- Consequence: `qtype_str` and `RRSetKey.type_str` reach the module's reply and upstream-block logs as `TYPE257`; CH becomes `CLASS3`.
- Sources: boundaries:row11, intent:row16, runtime:row25
- Cleanup: no

### R3-17 The shim's qname text differs from native pythonmod's
- Location: `dnswire.py:131`
- Wrong: the shim uses a reversible presentation name for wire encoding and module policy; native `qname_str` calls `dname_str`, which substitutes `?` for many punctuation and binary octets.
- Scenario: a legal label with unusual octets.
- Consequence: filtering and logging differ, even between observer and frontend for one lookup.
- Sources: boundaries:row12
- Cleanup: no

### R3-18 An RRSIG that precedes its covered record becomes its own RRset
- Location: `unbound_shim.py:208` (`:209`, `:211`); test `test_unbound_shim.py:294`
- Wrong: signatures attach only to an RRset already seen and are never moved later, although the shim claims RRSIGs attach to their covered RRset.
- Scenario: an upstream reply orders the signature before the data.
- Consequence: `an_numrrsets` and RRset order change for the same records; the module logs RRSIG as the first answer type (`pfb_unbound.py:2738`) and its CNAME inspection gate changes. The unit test covers only data-first order.
- Sources: boundaries:row13, intent:row15, runtime:row24, tests-ui:row21
- Cleanup: no

### R3-19 A receiver-legal observer report exceeds the Unix datagram limit
- Location: `pfb_upstream_observer.py:92` (`:93`)
- Wrong: a 4096-byte option becomes 8192 hex characters before JSON overhead; FreeBSD's default local datagram limit is 8192 bytes and the send returns EMSGSIZE, which the sender suppresses.
- Scenario: an upstream block reply with an option at the receiver's advertised size cap.
- Consequence: the report is silently dropped and the block row and counter miss it. The at-limit test calls the receiver directly. Reach depends on the appliance sysctl.
- Sources: boundaries:row14, intent:row9, limits:row9
- Cleanup: no

### R3-20 The observer sends every EDNS option, the receiver rejects the whole report
- Location: `pfb_dns_proxy.py:279` (`:277`); sender `pfb_upstream_observer.py:89` (`:90`)
- Wrong: the producer copies and hex-encodes all options synchronously inside Unbound; the receiver drops the entire report when there are more than eight options or one exceeds 4 KiB.
- Scenario: a valid block EDE accompanied by padding or other unrelated options.
- Consequence: the full serialization cost is paid and the block row and counter are lost. Tests (`test_upstream_observer.py:263`) class these producer-valid reports as malformed. Send failures also return success (`:93`) with no diagnostic that separates persistent loss from healthy observation.
- Sources: boundaries:row15, intent:row8, limits:row10, runtime:row23
- Cleanup: no

### R3-21 An OSError while staging the DoT PEM files takes plain DNS down
- Location: `pfsense_dot.py:102` (`:101`, `:105`)
- Wrong: temporary-directory creation, PEM writes and cleanup are outside the handler that translates `load_cert_chain` errors, so the exception escapes `_dot_setup` before the plain sockets bind.
- Scenario: a full or unwritable temporary filesystem.
- Consequence: the daemon exits on every supervisor restart instead of logging the DoT problem and serving plain DNS. The failed-load tests reach `load_cert_chain` only after both writes succeed.
- Sources: boundaries:row16, intent:row5, limits:row13, runtime:row18, tests-ui:row24
- Cleanup: no

### R3-22 A ValueError from a damaged certificate field or tlsport escapes the DoT fallback
- Location: `pfsense_dot.py:45` (`:46`); tlsport at `pfsense_dot.py:86`
- Wrong: non-ASCII text in a base64 field raises ValueError, and only `binascii.Error` is translated to `DotConfigError`. An all-decimal tlsport longer than Python's integer conversion limit passes `isdecimal` and raises ValueError too, skipping the 853 fallback.
- Scenario: a damaged certificate/key entry, or a very long decimal TLS port.
- Consequence: the exception escapes `_dot_setup` before the plain listeners bind; all DNS is down while the supervisor repeats startup. The invalid-base64 tests use only ASCII. The tlsport case depends on the interpreter keeping its digit limit.
- Sources: boundaries:row17, intent:row4, intent:row6, limits:row14, runtime:row19, tests-ui:row23
- Cleanup: no

### R3-23 Module boot can rotate or fail on the root-owned unified log
- Location: `pfb_dns_proxy.py:121`
- Wrong: the shipped initializer checks `/var/log/pfblockerng/unified.log`, may rename it when unwritable and retries the rename in its exception handler; the launcher drops to `unbound` while PHP keeps that log root-owned.
- Scenario: boot as `unbound` on an appliance with the host-daemon log in place.
- Consequence: depending on directory ownership, boot rotates the live log or fails. To verify against the installed modes.
- Sources: boundaries:row18
- Cleanup: no

### R3-24 The packaged service cannot enter the forward-only (`--no-module`) mode
- Location: `pfb_dns_proxy.py:736`; `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061` (also `:12532`); tests `test_no_module.py:310`, `test_integration_unbound.py:436`
- Wrong: the generated daemon command always boots the module and never supplies `--no-module`; the Resolver move is tied to enabled DNSBL.
- Scenario: DNSBL is disabled, or the module files are gone, on a moved Resolver.
- Consequence: disabling DNSBL restores the Resolver instead of keeping the proxy serving, and with missing module files the service restarts instead of forwarding. The amended issue requires this third mode; the tests pass the flag themselves.
- Sources: boundaries:row19, intent:row1, runtime:row42, tests-ui:row43
- Cleanup: no

### R3-25 Two new root-only skips are missing from the skip allowlist
- Location: `test_privilege_drop.py:254`; `tests/skip-allowlist.txt:80`; `.github/workflows/test.yml:168`
- Wrong: both parameters of the new no-module identity test skip on a non-root runner; the allowlist names only the two with-module ids.
- Scenario: the unprivileged CI run.
- Consequence: the required skip checker fails although every executed test passes (`.agents/policy/testing.md:70`: "A skip not on the file fails").
- Sources: boundaries:row20, intent:row7, tests-ui:row1
- Cleanup: no

### R3-26 The clause-shape test builds the Docker image inside the 60-second alarm
- Location: `test_unbound_clause_shape.py:86`
- Wrong: a missing image is built in the function body with a 900-second allowance, under the autouse 60-second SIGALRM.
- Scenario: the clause test runs alone or first on a cold worker.
- Consequence: a healthy build over a minute fails. The sibling integration fixture builds at module scope.
- Sources: boundaries:row21, tests-ui:row5
- Cleanup: no

### R3-27 A wildcard UDP listener loses the datagram's destination address
- Location: `pfb_dns_proxy.py:578`
- Wrong: `getsockname` returns the wildcard, so the PROXYv2 header lacks the real destination and `sendto` does not select the original local address.
- Scenario: a multihomed host with `--listen` on a wildcard address (the appliance generator enumerates specific addresses; the CLI accepts wildcards).
- Consequence: replies can leave from the wrong source and be discarded by the client.
- Sources: boundaries:row22, runtime:row28
- Cleanup: no

### R3-28 A non-QUERY opcode gets no reply when Unbound is silent
- Location: `pfb_dns_proxy.py:338` (`:339`)
- Wrong: the opcode branch returns the forwarder's result directly, in both modes, so `None` reaches the transport.
- Scenario: an upstream timeout during NOTIFY or UPDATE.
- Consequence: the client times out instead of receiving the documented SERVFAIL. The silence test uses an A query; the opcode test supplies an immediate reply.
- Sources: boundaries:row23, intent:row3, runtime:row12, tests-ui:row55
- Cleanup: no

### R3-29 A reused upstream TCP connection replays the request after any failure
- Location: `pfb_dns_proxy.py:652` (`:643`, `:655`)
- Wrong: the comment limits retransmission to a connection closed while idle, but any listed write or read error on a reused connection triggers a fresh send, including a timeout or partial reply after Unbound accepted the request.
- Scenario: a lost response to an UPDATE or NOTIFY passed through the non-QUERY path.
- Consequence: the upstream can process the operation twice and the first outcome is obscured. A new timeout per connection and read phase also lets one query exceed the configured upstream wait.
- Sources: boundaries:row24, intent:row12, limits:row4, runtime:row13
- Cleanup: no

### R3-30 The upstream TCP path reads one frame and never checks its ID
- Location: `pfb_dns_proxy.py:654`
- Wrong: exactly one response frame is consumed per request, with no match against the request ID.
- Scenario: a multi-frame transaction (zone transfer, RFC 5936 §2.2) or a stray wrong-ID reply.
- Consequence: remaining frames are delivered to later requests, or the client waits forever for the rest. Reach depends on the configured upstream.
- Sources: boundaries:row25, runtime:row14
- Cleanup: no

### R3-31 The upstream `writer.drain()` has no deadline
- Location: `pfb_dns_proxy.py:652`; test `test_hostile.py:213`
- Wrong: connect and read have timeouts, drain has none; closing the downstream writer does not cancel the await. Sequential waits also use fresh budgets per phase.
- Scenario: upstream TCP backpressure stalls the write.
- Consequence: the handler, its client slot and both sockets outlive every configured timeout. The stalled-writer test patches only the client-facing writer.
- Sources: boundaries:row26, intent:row11, limits:row3, runtime:row15, tests-ui:row31
- Cleanup: no

### R3-32 A failed `chdir` in `install` leaves the shim half installed
- Location: `unbound_shim.py:449` (`:450`); test `test_unbound_shim.py:346`
- Wrong: `chdir` runs after builtins, `sys.path` and `_saved` are changed and before the rollback handler.
- Scenario: a missing or inaccessible module directory, then a second boot in the same process.
- Consequence: the second boot fails with "shim already installed". The failure test creates a valid directory and fails in module execution only.
- Sources: boundaries:row27, intent:row17, limits:row19, runtime:row26, tests-ui:row20
- Cleanup: no

### R3-33 `DNSMessage` ignores arguments that native `set_return_msg` consumes
- Location: `unbound_shim.py:278`
- Wrong: the question list and `default_ttl` are ignored, explicit TTLs are required and zero type/class values are kept; native code consumes all four lists, applies the default TTL and normalises zero type/class.
- Scenario: a module that uses these exposed arguments.
- Consequence: a different message or a failed build.
- Sources: boundaries:row28
- Cleanup: no

### R3-34 The module and its reply callback always see client port zero
- Location: `pfb_dns_proxy.py:355` (`:354`)
- Wrong: both transports know the real source port (they put it in PROXYv2) but pass zero into the query state.
- Scenario: an inplace callback reads `repinfo.port`.
- Consequence: attribution by port is lost. The shim test passes an explicit nonzero port and misses the frontend loss.
- Sources: boundaries:row29, runtime:row29
- Cleanup: no

### R3-35 `stop` does not cancel TCP and DoT handlers
- Location: `pfb_dns_proxy.py:500` (`:480`)
- Wrong: `stop` cancels and joins tasks made through `spawn` (UDP only); `asyncio.start_server` owns the stream handlers, and closing a client writer does not cancel a handler awaiting upstream.
- Scenario: a TCP/DoT client is waiting on upstream when the service stops and the surrounding loop keeps running (embedded `serve`).
- Consequence: the handler resumes after the module has deinitialised, with builtins uninstalled or log workers closed. The CLI's loop teardown cancels survivors later.
- Sources: boundaries:row30, limits:row5, runtime:row16
- Cleanup: no

### R3-36 The privilege test boots a root process from a world-writable module directory
- Location: `test_privilege_drop.py:183` (`:184`)
- Wrong: the fixture makes the temporary module directory writable by every local account, then runs a real module boot as root from it.
- Scenario: a shared test host.
- Consequence: other accounts control files a privileged test process imports. Give the selected test account ownership of a private directory instead.
- Sources: boundaries:row31, limits:row2, runtime:row37, tests-ui:row2
- Cleanup: no

### R3-37 Free-port probes release the port before the consumer binds it
- Location: `dot_helpers.py:20` (`:23`); `test_integration_unbound.py:149`
- Wrong: a TCP probe is closed before its caller binds; the Unbound fixture also needs UDP on that number, which was never probed.
- Scenario: parallel xdist workers, or an existing UDP listener on the chosen port.
- Consequence: intermittent DoT and integration startup failures; dead-upstream tests can reach a live service.
- Sources: boundaries:row32, intent:row24, limits:row25, runtime:row40, tests-ui:row6
- Cleanup: no

### R3-38 Overload warnings rearm only at zero occupancy
- Location: `pfb_dns_proxy.py:553` (`:554`); UDP at `pfb_dns_proxy.py:587`
- Wrong: admission recovers when one slot frees, but the warning rearms only when every writer (or every UDP query) is gone.
- Scenario: one healthy TCP connection stays open, or background UDP traffic never drains, across several bursts.
- Consequence: the "one log line per burst" claim fails; later periods of dropped traffic go unreported. Tests cover recovery after a complete drain only.
- Sources: intent:row10, limits:row7, runtime:row17
- Cleanup: no

### R3-39 Documentation of supplementary groups contradicts `setgroups([])`
- Location: `pfb_dns_proxy.py:153`
- Wrong: the CLI header says supplementary groups are set to the target account's, and the function says root-to-root changes nothing; the code clears them in both cases.
- Scenario: reading the documented contract; the privilege test expects an empty Groups list.
- Consequence: the stated behaviour is wrong; describe the actual restriction.
- Sources: intent:row13
- Cleanup: no

### R3-40 Datagrams queued before boot can be lost despite the docstring
- Location: `pfb_dns_proxy.py:208`
- Wrong: binding UDP before boot queues datagrams only up to the kernel receive buffer; the docstring guarantees none are lost.
- Scenario: a long initial feed load under query traffic.
- Consequence: queued arrivals are dropped before the loop starts reading.
- Sources: intent:row14
- Cleanup: no

### R3-41 The "only loopback" clause test filters out the sockets it should reject
- Location: `test_unbound_clause_shape.py:75` (`:74`)
- Wrong: wildcard and non-loopback binds are discarded before the set comparison.
- Scenario: Unbound opens an extra listener on another address.
- Consequence: the test passes. The fixture runs in its own network namespace, so such listeners are observable.
- Sources: intent:row18, tests-ui:row18
- Cleanup: no

### R3-42 Tests assert a 50 ms wall-clock ceiling
- Location: `test_hostile.py:93` (also `:113`)
- Wrong: duration is the assertion; no spy checks whether the parser ran.
- Scenario: a descheduled worker, or an implementation that needlessly parses a small two-question case quickly.
- Consequence: correct code can fail and wrong code can pass (`.agents/policy/testing.md:42`: "duration never an assertion").
- Sources: intent:row19, tests-ui:row13
- Cleanup: no

### R3-43 UDP flood and TCP reconnect tests rely on fixed sleeps
- Location: `test_hostile.py:167` (`:166`); TCP reconnect at `test_hostile.py:292`
- Wrong: absence is inferred after a 300 ms sleep, the flood count depends on ten datagrams being serviced within the first four queries' 300 ms timeouts, and the reconnect test sleeps to let a close arrive.
- Scenario: a scheduler pause frees slots early or delays work past the sleep.
- Consequence: exact counts change or late work escapes the check (`.agents/policy/testing.md:42`: absence only after a completion barrier).
- Sources: intent:row20, tests-ui:row14
- Cleanup: no

### R3-44 The two-client overlap test does not prove overlap
- Location: `test_integration_unbound.py:453` (`:466`); fixture at `test_integration_unbound.py:218`
- Wrong: a 300 ms delay in the test-owned authoritative server is the only overlap mechanism; nothing asserts both requests were pending before the first completed.
- Scenario: a proxy that serialises the two requests.
- Consequence: the same verdicts and logs result, so the test passes without exercising the race it names (`.agents/context/lang-python.md:18`: no fixed-time waits to coordinate concurrency).
- Sources: intent:row21, limits:row24, tests-ui:row15
- Cleanup: no

### R3-45 `LogTail` does not report EOF to its waiters
- Location: `test_integration_unbound.py:116` (`:127`)
- Wrong: when `docker logs` ends, the pump exits without recording closure or waking a condition waiter.
- Scenario: the container exits during startup.
- Consequence: the test waits out its watchdog and reports missing log text (`.agents/policy/testing.md:42`: observe premature EOF promptly).
- Sources: intent:row22, tests-ui:row53
- Cleanup: no

### R3-46 `hang_guard` replaces the process interval timer and restores only the handler
- Location: `hang_guard.py:26` (`:27`)
- Wrong: an existing `ITIMER_REAL` is overwritten; teardown restores the signal handler and disarms the timer. An invalid interval can also fail after the handler is installed and before the `finally` block.
- Scenario: an enclosing runner or plugin deadline is active.
- Consequence: the outer deadline disappears after the first guarded test. (limits:row23 also reports the consumed-TimeoutError issue of R3-47.)
- Sources: limits:row23, runtime:row38, tests-ui:row12
- Cleanup: no

### R3-47 The `hang_guard` alarm raises a TimeoutError that code under test can swallow
- Location: `hang_guard.py:23`
- Wrong: the one-shot alarm raises built-in `TimeoutError`, which proxy code catches as a socket timeout or generic `Exception`.
- Scenario: the alarm lands inside such a handler.
- Consequence: the exception is consumed and the rest of the test has no outer guard. The watchdog's own test interrupts a pure spin loop.
- Sources: intent:row23
- Cleanup: no

### R3-48 Observer entry points lack type hints and the future import
- Location: `pfb_upstream_observer.py:47`
- Wrong: all five entry points are unannotated and the file omits `from __future__ import annotations`, against `.agents/context/lang-python.md:5`.
- Scenario: rule check; the unchanged module already has typed callback examples.
- Consequence: project rule not met; no wrong behaviour claimed.
- Sources: intent:row25
- Cleanup: no

### R3-49 Values are parsed and discarded, then parsed again
- Location: `pfb_dns_proxy.py:690` (again at `:741`); `pfsense_dot.py:86`; `dnswire.py:376`
- Wrong: `parse_args` parses the upstream and drops the tuple, `serve` parses it again; `parse_hostport` converts the port twice; the same duplicate conversion occurs for the certificate port and the RR type.
- Scenario: rule check (`.agents/policy/coding.md`, "Normalize once").
- Consequence: duplicated work only; retain the parsed endpoint.
- Sources: intent:row26
- Cleanup: yes

### R3-50 The per-RR TTL list is built but never read
- Location: `unbound_shim.py:131`
- Wrong: the shim builds and updates a per-RR TTL list while the shipped module reads the reply-level `ttl`; the aggregate minimum has its own calculation.
- Scenario: none; unused field and two list updates.
- Consequence: dead state.
- Sources: intent:row27
- Cleanup: yes

### R3-51 `Message.opcode` is read only by a unit test
- Location: `dnswire.py:119`
- Wrong: the ingress guard extracts the opcode from the wire header directly.
- Scenario: none; unused API plus its fixture assertion.
- Consequence: dead code.
- Sources: intent:row28
- Cleanup: yes

### R3-52 `on_ready` is a test-only hook in the shipped `serve` interface
- Location: `pfb_dns_proxy.py:711`
- Wrong: only tests call the callback; production logs the bound ports and waits for signals, and several tests already find readiness through the ordinary entry point.
- Scenario: none.
- Consequence: one extra parameter and dispatch in production code.
- Sources: intent:row29
- Cleanup: yes

### R3-53 The Docker version/inspect/build block is duplicated
- Location: `test_unbound_clause_shape.py:81`; `test_integration_unbound.py:174`
- Wrong: both build the same tag from the same Dockerfile in about eight repeated lines.
- Scenario: none.
- Consequence: image setup can diverge.
- Sources: intent:row30
- Cleanup: yes

### R3-54 The module-enabled privilege test reimplements `running_proxy`
- Location: `test_privilege_drop.py:214`
- Wrong: it repeats the process launch, stderr readiness, watchdog, SIGTERM and reap logic of `frontend_helpers.running_proxy`, which the no-module test in the same file uses.
- Scenario: none.
- Consequence: about twenty duplicated lines.
- Sources: intent:row31
- Cleanup: yes

### R3-55 The "does not forward" fixture always emits a forward-zone
- Location: `test_integration_unbound.py:209`
- Wrong: the fixture says it represents a non-forwarding Resolver, but `_conf` always emits a forward-zone for `example`.
- Scenario: tests relying on that fixture.
- Consequence: they prove behaviour without a Python observer on a forwarding resolver, not recursive operation for that zone.
- Sources: intent:row32
- Cleanup: no

### R3-56 The smoke socket assertion filters to hardcoded DNS ports
- Location: `tests/smoke/test_smoke_dns_proxy.py:163`
- Wrong: Unbound's sockets are filtered to `DNS_PORTS` before exclusivity is asserted (outside area; evidence for the PR claim).
- Scenario: an extra DNS listener on another port.
- Consequence: invisible; with the Docker test filtering by address (R3-41), neither comparison proves the PR's unconditional socket claim.
- Sources: intent:row33
- Cleanup: no

### R3-57 The rc script's KILL can interrupt module shutdown
- Location: `pfb_dns_proxy.py:762`
- Wrong: the rc script sends KILL five seconds after TERM, while module deinit gives several watchers and workers up to five seconds each, drains logging and takes the database lock.
- Scenario: a slow flush at stop.
- Consequence: the process is killed with writes or logs still queued.
- Sources: limits:row6
- Cleanup: no

### R3-58 Every failed query writes a synchronous log line
- Location: `pfb_dns_proxy.py:362`
- Wrong: each failed standard query logs its name and type through a flushed write that the supervisor records in `dns_proxy.log`.
- Scenario: an upstream outage or descriptor shortage under load.
- Consequence: disk output and retained query history scale with failure volume. The descriptor test exercises one request.
- Sources: limits:row8
- Cleanup: no

### R3-59 A second instance can take over the observer socket, and the first unlinks it on stop
- Location: `pfb_dns_proxy.py:444`; unlink at `pfb_dns_proxy.py:499`
- Wrong: socket type alone is taken as proof that the endpoint is stale, and `stop` unlinks the stored pathname unconditionally.
- Scenario: two instances share the module directory (different DNS ports); the older one stops.
- Consequence: reports are redirected, then the newer instance's pathname is removed; queries continue while upstream accounting silently stops. The rc script normally stops a prior instance; the stale-socket test replaces a closed endpoint only.
- Sources: limits:row11, runtime:row21, tests-ui:row44
- Cleanup: no

### R3-60 Observer socket cleanup is incomplete on failure
- Location: `pfb_dns_proxy.py:453` (`:454`)
- Wrong: a failure after the Unix bind closes the descriptor but leaves the pathname; an unlink error during `stop` propagates before query tasks are cancelled and before `serve` shuts the module down.
- Scenario: a permissions change on the module directory.
- Consequence: a stale socket file, or a stop that skips task cancellation and module shutdown.
- Sources: limits:row12, runtime:row22
- Cleanup: no

### R3-61 `serve` keeps `DotSettings` with the plaintext private key for its whole life
- Location: `pfb_dns_proxy.py:724`
- Wrong: only the port is used after the context is created, but the settings object (with key bytes) stays referenced.
- Scenario: any DoT run, after the privilege drop.
- Consequence: an extra in-memory copy of the key. The native TLS context still needs its own.
- Sources: limits:row15
- Cleanup: no

### R3-62 Hostname resolution of the upstream runs outside the timeout
- Location: `pfb_dns_proxy.py:618`
- Wrong: UDP endpoint creation and name resolution await before the `wait_for` deadline starts. Socket creation and send errors are collapsed into "no reply from Unbound".
- Scenario: a hostname `--upstream` with stalled resolution (the appliance command uses a numeric address).
- Consequence: admission slots are held far past `--timeout`; local descriptor exhaustion is reported like a remote timeout.
- Sources: limits:row16, runtime:row31
- Cleanup: no

### R3-63 `--timeout` accepts infinite, zero and negative values
- Location: `pfb_dns_proxy.py:678`; test `test_frontend_e2e.py:392`
- Wrong: any float is accepted, with no positive-finite check; the default-contract test does not check it.
- Scenario: `--timeout inf`, `0` or `-1`.
- Consequence: a silent upstream holds a slot forever, or healthy requests fail at once; neither is diagnosed at startup. (runtime:row30 also reports the out-of-range `--port` issue of R3-64.)
- Sources: limits:row17, runtime:row30, tests-ui:row46
- Cleanup: no

### R3-64 An out-of-range `--port` raises OverflowError past the ListenError handler
- Location: `test_frontend_e2e.py:384` (argument parsing at `pfb_dns_proxy.py:678`)
- Wrong: `--port` accepts arbitrary integers; rejection vectors cover only the upstream port.
- Scenario: a mistyped client-facing port outside 0 to 65535.
- Consequence: `bind` raises OverflowError outside the operator-facing handler and the operator gets a traceback.
- Sources: tests-ui:row45
- Cleanup: no

### R3-65 `serve` leaves its signal handlers installed on return
- Location: `pfb_dns_proxy.py:757`
- Wrong: process-wide SIGINT/SIGTERM handlers are installed and never restored.
- Scenario: an embedded `serve` returns to a loop that keeps running.
- Consequence: later signals set the completed service's event instead of reaching the loop owner's handler. The CLI closes the loop.
- Sources: limits:row20, runtime:row47
- Cleanup: no

### R3-66 A UDP task cancelled before its first instruction leaks its admission slot
- Location: `pfb_dns_proxy.py:572`
- Wrong: admission increments before the coroutine is scheduled; the release sits in the coroutine's `finally`.
- Scenario: `stop` cancels the task before it starts; the Frontend is reused.
- Consequence: the reused Frontend starts with an inflated counter.
- Sources: limits:row21
- Cleanup: no

### R3-67 A failure midway through listener handoff orphans the remaining prebound sockets
- Location: `pfb_dns_proxy.py:482` (startup cleanup at `:737`)
- Wrong: the startup cleanup has already ended, so later sockets are owned only by the caller's references.
- Scenario: `serve_listeners` fails after some listeners are handed over.
- Consequence: a retained startup exception or caller-owned list keeps ports bound.
- Sources: limits:row22
- Cleanup: no

### R3-68 Concurrent-client helpers acquire resources before the cleanup block
- Location: `frontend_helpers.py:282` (TCP at `:300`)
- Wrong: UDP transports and TCP connections are opened in comprehensions before the `try`. (limits:row26 and runtime:row39 also mention the `FakeProxyUpstream` case of R3-69.)
- Scenario: a later acquisition fails.
- Consequence: earlier transports or writers get no explicit close and leak into teardown.
- Sources: limits:row26, runtime:row39, tests-ui:row9
- Cleanup: no

### R3-69 `FakeProxyUpstream.__aenter__` starts TCP before a fallible UDP bind
- Location: `frontend_helpers.py:194`
- Wrong: the TCP server starts, then UDP binds to its port, with no rollback.
- Scenario: a UDP port collision raises before the context manager is entered.
- Consequence: the TCP server is left without teardown, and the test fails with no production change.
- Sources: tests-ui:row7
- Cleanup: no

### R3-70 The Docker Unbound fixtures leak a thread or container on setup failure
- Location: `test_integration_unbound.py:182` (`:196`); `test_unbound_clause_shape.py:99`
- Wrong: the authoritative thread starts before config setup and protected cleanup; `LogTail` is built outside the cleanup block after a successful detached start; a Docker removal exception in `finally` skips the two remaining close calls.
- Scenario: a Docker timeout, staging exception or failure spawning `docker logs`.
- Consequence: a thread or container stays alive after the test.
- Sources: limits:row27, tests-ui:row8
- Cleanup: no

### R3-71 A renewed certificate or changed tlsport is not picked up
- Location: `pfb_dns_proxy.py:724` (`pfblockerng.inc:4131`)
- Wrong: chain, key and port are read once; the no-reload apply path compares generated rc script bytes, which do not include them.
- Scenario: a certificate renewed under the same reference, or an edited tlsport.
- Consequence: the old context and port stay in service until something else restarts the proxy.
- Sources: runtime:row20
- Cleanup: no

### R3-72 `uninstall` leaves `pfb_dnsbl_regex_rules` cached
- Location: `unbound_shim.py:463` (`pfb_unbound.py:57`)
- Wrong: `pfb_unbound` is restored but its imported dependency stays in `sys.modules`.
- Scenario: a second boot from a different module directory in the same process.
- Consequence: the new main module runs with the old regex implementation.
- Sources: runtime:row27
- Cleanup: no

### R3-73 A restart accepts any single CNAME as the planted referral
- Location: `pfb_dns_proxy.py:375`
- Wrong: the frontend does not check that the module planted the CNAME.
- Scenario: the prior reply was already a single CNAME and the module requests a restart without replacing it.
- Consequence: the frontend chases an unrelated target. The absent-plant test covers an address and a multi-record chain only.
- Sources: runtime:row33
- Cleanup: no

### R3-74 TXT text is parsed as shell words
- Location: `dnswire.py:341`
- Wrong: DNS decimal escapes and literal backslashes can change meaning when control-message text becomes rdata.
- Scenario: escaped control text.
- Consequence: rdata bytes may differ from the native pythonmod master-file parser; compare to settle parity.
- Sources: runtime:row36
- Cleanup: no

### R3-75 The Docker fixture reuses any local image under a fixed tag
- Location: `test_integration_unbound.py:177` (clause-shape fixture shares it)
- Wrong: the recipe is not compared; on a clean runner a floating Debian tag and unpinned apt packages decide the daemon and Python module.
- Scenario: a warm worker versus a fresh one, or a changed Dockerfile.
- Consequence: runners test different Unbound versions and a Dockerfile change can be ignored.
- Sources: runtime:row41, tests-ui:row17
- Cleanup: no

### R3-76 The pointer-hop cap rejects a legal name behind a long pointer chain
- Location: `dnswire.py:224`
- Wrong: more than 127 backward pointers are rejected on parser-cost grounds even when the expanded name is short and legal.
- Scenario: a backend reply with such a chain, in module mode.
- Consequence: the reply becomes SERVFAIL.
- Sources: runtime:row43
- Cleanup: no

### R3-77 Directory writability does not prove `py_error.log` can be opened
- Location: `pfb_dns_proxy.py:107`
- Wrong: the stderr-sink fallback tests the directory, while `init_standard` opens a specific file.
- Scenario: both attempts to open the logfile fail (full filesystem) and no root handler exists.
- Consequence: stderr is redirected to the logger anyway and logging can re-enter it. To confirm with the shipped background logging worker.
- Sources: runtime:row44
- Cleanup: no

### R3-78 The host ignores the boolean return of `operate`
- Location: `pfb_dns_proxy.py:324`
- Wrong: a false return with `ext_state` left FINISHED is treated as success.
- Scenario: a module failure that leaves a previous FINISHED state (shipped paths normally set state and return True).
- Consequence: a failure is reported as success.
- Sources: runtime:row45
- Cleanup: no

### R3-79 Any datagram with the right two ID bytes completes the pending UDP request
- Location: `pfb_dns_proxy.py:605`
- Wrong: `_ReplyCatcher` accepts a same-ID short, non-response or different-question datagram from the configured backend.
- Scenario: a malformed backend datagram arrives before the real answer.
- Consequence: it displaces the real answer; module mode returns SERVFAIL, no-module relays it unchanged.
- Sources: runtime:row46
- Cleanup: no

### R3-80 The observer receiver accepts qname strings on length alone
- Location: `pfb_dns_proxy.py:275`
- Wrong: the text is not checked to be a DNS name.
- Scenario: a malformed local report.
- Consequence: a name that cannot appear on the DNS wire is logged.
- Sources: runtime:row48
- Cleanup: no

### R3-81 Observer `deinit` leaves the closed socket and the warn-once flag in place
- Location: `pfb_upstream_observer.py:62`
- Wrong: `_sock` is not cleared and the one-time warning flag is not reset.
- Scenario: a later initialisation failure or repeat callback in a new lifecycle.
- Consequence: reports are silently discarded, or the first diagnostic of the new lifecycle is suppressed.
- Sources: runtime:row49
- Cleanup: no

### R3-82 A missing intermediate CA silently shortens the DoT chain
- Location: `pfsense_dot.py:55`
- Wrong: chain assembly ends without a diagnostic.
- Scenario: the certificate's intermediate CA is absent from the config.
- Consequence: the leaf loads, but clients that trust only the root cannot verify. The existing test accepts a broken chain.
- Sources: runtime:row50
- Cleanup: no

### R3-83 `fire_reply_callback` asserts a nonempty mesh before its exception handling
- Location: `unbound_shim.py:351`
- Wrong: the assertion sits outside the advertised callback failure isolation.
- Scenario: a caller with no `reply_list` (frontend-created query states supply one).
- Consequence: AssertionError instead of an isolated callback failure.
- Sources: runtime:row51
- Cleanup: no

### R3-84 The nobody privilege case depends on the ambient umask
- Location: `test_privilege_drop.py:187`
- Wrong: only the top directory and two Python files get explicit modes; the raw-feed directory, ini, manifest and feed inherit root's umask.
- Scenario: umask 077.
- Consequence: the child cannot load its inputs and the block-answer or ownership assertion fails on a correct drop.
- Sources: tests-ui:row3
- Cleanup: no

### R3-85 Test boots touch host-absolute pfBlockerNG logs
- Location: `conftest.py:44` (`pfb_unbound.py:1599–1624`)
- Wrong: boot happens before the log spy is installed; the real module configures a host-absolute error log and can rename existing logs.
- Scenario: a host that has pfBlockerNG logs.
- Consequence: the booted, quiet-boot and subprocess tests can alter host files or fail on host permissions.
- Sources: tests-ui:row4
- Cleanup: no

### R3-86 `running_proxy`'s ten-second kill timer spans startup, body and shutdown
- Location: `frontend_helpers.py:331`
- Wrong: one total-time budget covers everything; the real-root and encrypted-key cases use the same pattern.
- Scenario: a healthy proxy takes most of the budget to start.
- Consequence: it is killed during a timely query; the failure reads as a DNS timeout or killed process.
- Sources: tests-ui:row10
- Cleanup: no

### R3-87 Observer tests bind Unix sockets at absolute pytest temp paths
- Location: `test_upstream_observer.py:108`
- Wrong: a long TMPDIR or basetemp can exceed the platform pathname limit; the real service uses a short relative name.
- Scenario: a deep temporary directory.
- Consequence: socket privacy, stale replacement and Docker observer tests fail before testing the observer.
- Sources: tests-ui:row11
- Cleanup: no

### R3-88 The REFUSED/SERVFAIL signature test accepts any positive number of rows
- Location: `test_integration_unbound.py:590`
- Wrong: the expression accepts one or more identical rows; the fake authoritative already records upstream fetches and could give an independent count.
- Scenario: all but one retry report is lost, or each report is duplicated.
- Consequence: the test passes either way.
- Sources: tests-ui:row16
- Cleanup: no

### R3-89 "Without touching return_msg" starts from None
- Location: `test_unbound_shim.py:249`
- Wrong: the pre-state is empty, so the assertion cannot see an erased message.
- Scenario: an error path that clears a previously populated response.
- Consequence: the regression passes; the test needs an existing message whose identity survives failure.
- Sources: tests-ui:row19
- Cleanup: no

### R3-90 The "mismatched key" check supplies a malformed key
- Location: `test_dot.py:177`
- Wrong: it exercises decoding failure twice and never a valid key that belongs to another certificate.
- Scenario: a regression in handling or reporting a real key mismatch.
- Consequence: it passes.
- Sources: tests-ui:row22
- Cleanup: no

### R3-91 Closing the TCP socket when only the UDP bind fails is unpinned
- Location: `test_listen_errors.py:38` (`pfb_dns_proxy.py:214`)
- Wrong: the busy-port fixture occupies TCP only.
- Scenario: the rollback of the already-open TCP socket is removed.
- Consequence: the address is skipped while its TCP port stays held, and no test fails.
- Sources: tests-ui:row25
- Cleanup: no

### R3-92 The shared TCP + DoT client cap is unpinned
- Location: `test_connection_limits.py:74`
- Wrong: the cap test runs each transport separately.
- Scenario: TCP and DoT are given independent budgets.
- Consequence: both rows pass while twice the intended total is admitted when both listeners run.
- Sources: tests-ui:row26
- Cleanup: no

### R3-93 The production TCP client budget default (128) is unpinned
- Location: `pfb_dns_proxy.py:300`
- Wrong: connection-limit tests override the budget; only the idle and handshake defaults are pinned.
- Scenario: the constructor default changes.
- Consequence: unexpected rejections or descriptor pressure with green tests.
- Sources: tests-ui:row27
- Cleanup: no

### R3-94 The production UDP in-flight default (512) is unpinned
- Location: `pfb_dns_proxy.py:302`
- Wrong: the UDP flood tests override the budget.
- Scenario: the default changes.
- Consequence: the descriptor budget or normal admission rate changes with green tests.
- Sources: tests-ui:row28
- Cleanup: no

### R3-95 The reset of `udp_overloaded` after a drain is unpinned
- Location: `pfb_dns_proxy.py:587`
- Wrong: the UDP flood tests run one burst.
- Scenario: the reset is removed.
- Consequence: every later burst loses its diagnostic and no test fails.
- Sources: tests-ui:row29
- Cleanup: no

### R3-96 The deadline on reading a TCP frame body is unpinned
- Location: `test_connection_limits.py:255`
- Wrong: the silent-client test sends no length prefix.
- Scenario: the body deadline is removed while the prefix deadline stays.
- Consequence: a partially received frame holds a client slot indefinitely and the test passes.
- Sources: tests-ui:row30
- Cleanup: no

### R3-97 The zero-length-datagram parameter never sends a datagram
- Location: `test_hostile.py:346`
- Wrong: asyncio's selector datagram transport returns at once on empty data (CPython 3.11).
- Scenario: the empty-only parameter of the scripted UDP responder.
- Consequence: it exercises silence, not reception of a zero-length datagram.
- Sources: tests-ui:row32
- Cleanup: no

### R3-98 The observer's `deinit` close is unpinned
- Location: `test_upstream_observer.py:69`
- Wrong: fixture teardown closes the socket directly.
- Scenario: the close in `deinit` is removed.
- Consequence: unit tests pass and the descriptor is retained on Unbound module reload.
- Sources: tests-ui:row33
- Cleanup: no

### R3-99 The observer sender's nonblocking mode is unpinned
- Location: `test_upstream_observer.py:123`
- Wrong: missing and stale destinations exercise immediate send errors only; no test covers a full receiver queue.
- Scenario: the sender becomes blocking and the proxy stops draining reports.
- Consequence: resolution stalls with green tests.
- Sources: tests-ui:row34
- Cleanup: no

### R3-100 The producer's warn-once latch is unpinned
- Location: `test_upstream_observer.py:143`
- Wrong: the producer gets only one undescribable response; the repeated-warning case covers the receiver.
- Scenario: the latch is removed.
- Consequence: an error per failure, with the assertion still green.
- Sources: tests-ui:row35
- Cleanup: no

### R3-101 The Upstream counter update is unpinned
- Location: `test_upstream_observer.py:192` (`pfb_unbound.py:3319`)
- Wrong: observer tests inspect CSV rows; the filter enqueues the counter update separately.
- Scenario: the proxy boot or database path fails to initialise that sink.
- Consequence: correct log rows with a stale dashboard counter.
- Sources: tests-ui:row36
- Cleanup: no

### R3-102 Observer size and count boundary vectors derive from the production constants
- Location: `test_upstream_observer.py:263` (count limit at `:264`)
- Wrong: both vectors follow the constant they test.
- Scenario: the limit is accidentally lowered.
- Consequence: both vectors move with it and pass, while previously accepted genuine reports are dropped.
- Sources: tests-ui:row37
- Cleanup: no

### R3-103 The CD-bit echo on locally generated replies is unpinned
- Location: `test_frontend_e2e.py:95`
- Wrong: block and error cases never set CD.
- Scenario: the echo is removed from `_answer` or `_error`.
- Consequence: a checking-disabled client receives changed header semantics; tests pass.
- Sources: tests-ui:row38
- Cleanup: no

### R3-104 The no-module empty-directory test does not compare cwd
- Location: `test_no_module.py:298`
- Wrong: it observes the answer and the absent observer file only; the missing-directory case would catch only an unconditional `chdir`.
- Scenario: an unintended `chdir` into an existing empty module directory.
- Consequence: it passes.
- Sources: tests-ui:row39
- Cleanup: no

### R3-105 NS and PTR name expansion in rdata is unpinned
- Location: `test_dnswire.py:75`
- Wrong: compressed-RDATA vectors cover CNAME, MX and SOA only.
- Scenario: the NS or PTR layout is removed.
- Consequence: packet-relative pointer bytes reach consumers that expect self-contained rdata; vectors stay green.
- Sources: tests-ui:row40
- Cleanup: no

### R3-106 The interpreter access probe sets only the user
- Location: `test_privilege_drop.py:167`
- Wrong: the child clears supplementary groups and sets the primary gid; the probe does neither.
- Scenario: an interpreter or library tree reachable only through inherited root-group permissions.
- Consequence: the probe selects it and the real drop then fails.
- Sources: tests-ui:row41
- Cleanup: no

### R3-107 No test proves observer delivery under the two service identities
- Location: `test_integration_unbound.py:80`
- Wrong: the Docker Unbound runs with empty username and chroot, so root can send to the 0600 socket; root privilege tests check count-file ownership and unit tests check permission bits.
- Scenario: the real owner mapping denies the service account.
- Consequence: no combination validates delivery between the two processes' identities. Appliance smoke has a real EDE log check.
- Sources: tests-ui:row42
- Cleanup: no

### R3-108 The source of the chase's transaction ID is unpinned
- Location: `test_safesearch.py:149`
- Wrong: the "fresh recursive" test checks flags, question and OPT, never the RNG or the ID on the forwarded chase.
- Scenario: the chase reuses the client's ID or a constant.
- Consequence: it passes.
- Sources: tests-ui:row47
- Cleanup: no

### R3-109 The install-time `chdir` is unpinned
- Location: `test_unbound_shim.py:325`
- Wrong: the caller moves to the target directory before testing `install`'s cwd; the no-module-dir and root-only process tests start under different conditions.
- Scenario: the `chdir` in `install` is dropped.
- Consequence: the cwd assertion still holds.
- Sources: tests-ui:row48
- Cleanup: no

### R3-110 Wrapper fixtures have no ordering edge between file writers and boot
- Location: `conftest.py:60`
- Wrong: the SafeSearch, bypass and forwarding wrappers depend on two same-scope sibling fixtures with no dependency between them.
- Scenario: a different legal fixture ordering.
- Consequence: the module boots before its settings are written and the feature tests fail.
- Sources: tests-ui:row49
- Cleanup: no

### R3-111 The per-query record budget is tested with additional records only
- Location: `test_hostile.py:117`
- Wrong: the eight-versus-nine test puts all records in the additional section.
- Scenario: an implementation that forgets to count answer or authority records.
- Consequence: it passes although the combined budget changed.
- Sources: tests-ui:row50
- Cleanup: no

### R3-112 Observer initialisation failure paths are unpinned
- Location: `test_upstream_observer.py:143`
- Wrong: initialisation always gets a working AF_UNIX socket and a registrar that returns true.
- Scenario: registration is refused.
- Consequence: continued resolver service and the operator warning are untested; a regression could silently disable all observer reports.
- Sources: tests-ui:row51
- Cleanup: no

### R3-113 The partial DoT bind test never queries the surviving TLS listener
- Location: `test_listen_errors.py:152`
- Wrong: it checks the surviving address in the readiness list and sends its only DNS exchange to the first plain listener.
- Scenario: the surviving TLS socket is announced but cannot complete a TLS query after its sibling fails.
- Consequence: the test passes.
- Sources: tests-ui:row52
- Cleanup: no

### R3-114 The integration tests mutate the shared `AUTHORITATIVE` dictionary
- Location: `test_integration_unbound.py:182` (names added at `:462`)
- Wrong: the fake resolver keeps the module-level dictionary by reference and the concurrency test leaves generated names in it.
- Scenario: later fixtures or a repeated run in one interpreter.
- Consequence: they start from different zone data.
- Sources: tests-ui:row54
- Cleanup: no

### R3-115 The silent-client test's 200 ms deadline can expire early
- Location: `test_connection_limits.py:255`
- Wrong: the deadline runs on the held client while the test tries the over-cap connection.
- Scenario: a loaded host.
- Consequence: the slot frees first, a correct implementation admits the second client and the test fails.
- Sources: tests-ui:row56
- Cleanup: no

### R3-116 The "remembers nothing" oracle measures only top-level container lengths
- Location: `test_unbound_shim.py:106`
- Wrong: it compares lengths of top-level containers and exercises one qstate 1,000 times.
- Scenario: a nested cache in an existing container, or one keyed by successive names on that qstate.
- Consequence: retention goes unseen.
- Sources: tests-ui:row57
- Cleanup: no

## Counts

Raw candidates read per area:

| Area | Raw candidates |
|---|---|
| runtime | 51 |
| limits | 27 |
| boundaries | 32 |
| intent | 33 |
| tests-ui | 57 |
| Total | 200 |

Distinct entries: 116 (`R3-1` to `R3-116`).
