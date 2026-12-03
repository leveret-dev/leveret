# Merged findings, run 2

Merge of the five area reports under `out9-astra/2/` (runtime, limits, boundaries, intent, tests-ui). Nothing is judged or dropped. Candidate ids are `<area>:row<N>`, N being the row's position in that report's candidate table. Production paths are relative to `src/usr/local/pkg/pfblockerng/dns_proxy/`, test paths to `tests/dns_proxy/`, unless a longer path is given.

## R2-1 Truncated SafeSearch chase reply is consumed as a complete answer
- `pfb_dns_proxy.py:399` (also `:400`)
- Wrong: the chase copies only the answer records of the target reply and rebuilds the flags from the planted CNAME, so an upstream TC bit is lost.
- Scenario: a UDP SafeSearch target lookup returns TC with no (or a partial) address RRset.
- Consequence: the module picks its baked address, leaves the lone CNAME, or partial addresses go out with TC clear. The client sees a complete-looking reply and loses the chance to retry over TCP for the current target answer.
- Sources: runtime:row1, boundaries:row8
- Cleanup: no

## R2-2 Synthesized UDP answers ignore the client's advertised size and never set TC
- `pfb_dns_proxy.py:584`
- Wrong: the sender writes the whole re-encoded answer with no size check or TC handling. The chase also replaces the client's original size with 1232.
- Scenario: a synthesized CNAME plus the chased RRset (plus the original question) exceeds the client's advertised UDP size although the target response alone fits.
- Consequence: a client with a smaller receive buffer loses the answer with no TCP retry indication (RFC 6891 §6.2.3).
- Sources: runtime:row2, boundaries:row7
- Cleanup: no

## R2-3 Local answers skip EDNS version and duplicate-OPT checks
- `pfb_dns_proxy.py:245` (also `:247`)
- Wrong: local answers reduce the incoming OPT to its DO bit; the code takes the first of multiple OPT records.
- Scenario: a request for a blocked (locally answered) name carries an unsupported EDNS version, or duplicate OPT records.
- Consequence: the client gets an ordinary version-zero success instead of BADVERS or FORMERR, while forwarded names get Unbound's checks (RFC 6891 §§6.1.1, 6.1.3).
- Sources: runtime:row3, boundaries:row5
- Cleanup: no

## R2-4 Locally answered names bypass Unbound's client access control
- `pfb_dns_proxy.py:358`
- Wrong: the module can finish before the first call to Unbound, and Unbound's access policy only runs on forwarded queries.
- Scenario: a client in a refused subnet asks for a locally decided name (DNSBL, noAAAA, SafeSearch).
- Consequence: the refused client gets a local answer. The refused-subnet integration case at `test_integration_unbound.py:291` uses only an allowed (forwarded) name, so it does not cover this.
- Sources: runtime:row4, boundaries:row1
- Cleanup: no

## R2-5 DNSBL answers take precedence over host overrides and local-zone views
- `pfb_dns_proxy.py:358`
- Wrong: native Unbound answers local zones in the worker before dispatching to the module; the proxy runs NEW before asking the worker.
- Scenario: a pfSense host override or per-client local-zone view covers a name that also matches DNSBL.
- Consequence: the client can receive a sinkhole address for an internal host.
- Sources: boundaries:row2
- Cleanup: no

## R2-6 Non-IN questions can receive IN-class local answers
- `pfb_dns_proxy.py:354`
- Wrong: the shim passes the real QCLASS and the echoed question keeps it, but the shipped module branches on QTYPE and builds IN-class records (for example the noAAAA answer at `pfb_unbound.py:7418`).
- Scenario: a locally handled query with a non-IN class.
- Consequence: the reply carries records of a different class from the question. The class test at `test_hostile.py:306` stops at the module input.
- Sources: runtime:row5, boundaries:row3
- Cleanup: no

## R2-7 An upstream SERVFAIL is logged and counted twice
- `pfb_dns_proxy.py:411`
- Wrong: for a forwarded SERVFAIL, MODDONE already calls `get_details_reply` (`pfb_unbound.py:7693`); the second call comes from `inplace_cb_reply_servfail` (`pfb_unbound.py:3887`).
- Scenario: a non-loopback client, reply logging and SQLite resolver counting enabled, upstream returns SERVFAIL.
- Consequence: one client lookup becomes two events (two resolver counts, possibly two reply-log rows). The callback-selection test covers upstream silence, which takes a different path.
- Sources: runtime:row6, boundaries:row12
- Cleanup: no

## R2-8 Cache and local-data answers are logged as ordinary replies
- `pfb_dns_proxy.py:371` (also `:372`)
- Wrong: every unmodified upstream result is presented to the module as a MODDONE reply; the cache and local callbacks registered at `pfb_unbound.py:3849` and `:3863` have no dispatch path in the proxy.
- Scenario: Unbound answers from cache or local data.
- Consequence: the reply log loses the cache/local source labels that the consumer distinguishes at `pfb_unbound.py:3480`.
- Sources: runtime:row7, boundaries:row11
- Cleanup: no

## R2-9 Forwarded non-QUERY opcodes get silence on upstream timeout instead of SERVFAIL
- `pfb_dns_proxy.py:338` (also `:337`)
- Wrong: non-QUERY opcodes go straight to `forward()`; an upstream timeout returns `None`, which both listeners treat as "send nothing". The ordinary query path synthesizes SERVFAIL.
- Scenario: a client sends a nonzero-opcode request and upstream does not answer, in either mode.
- Consequence: no reply; over TCP or TLS the connection stays open and the requester waits for a response the proxy has abandoned. Contradicts the CLI timeout and no-module descriptions that promise SERVFAIL. The non-query test supplies a successful response only.
- Sources: runtime:row8, boundaries:row25, intent:row6
- Cleanup: no

## R2-10 Reused upstream TCP connection replays a request after any read failure
- `pfb_dns_proxy.py:655` (also `:657`)
- Wrong: the reconnect loop retries after any timeout or incomplete response on a reused connection, including after a successful write.
- Scenario: Unbound accepted and processed the request but its response was lost or late.
- Consequence: duplicate queries and logging, and a forwarded state-changing (non-idempotent) request can run twice. Reach depends on the backend accepting that opcode. The test covers closure while idle only.
- Sources: runtime:row9, boundaries:row23
- Cleanup: no

## R2-11 Upstream replies are not matched to the request (TCP: no ID or question check; UDP: ID only)
- `pfb_dns_proxy.py:654` (also `:653`)
- Wrong: the TCP reader accepts the first complete frame without checking its transaction ID or question. UDP checks the ID but not the question, and accepts even a two-byte ID match in no-module mode.
- Scenario: an unexpected or extra frame on the persistent upstream connection, or a mismatched upstream reply.
- Consequence: the frame becomes the next client's query result on that connection, or the input to MODDONE (RFC 7766 §7). No-module tests explicitly accept arbitrary upstream bytes. Runtime also notes that a multi-message transfer stops after its first frame (see R2-12).
- Sources: runtime:row10, boundaries:row21
- Cleanup: no

## R2-12 Persistent upstream TCP path reads exactly one frame per request
- `pfb_dns_proxy.py:654`
- Wrong: one frame is consumed per request, so later frames of a multi-message response stay in the stream.
- Scenario: a forwarded request whose response spans several messages (for example a transfer), if the backend supports it.
- Consequence: the response is cut after its first frame and the leftover frames can be taken as replies to subsequent questions. Also mentioned in runtime:row10 (listed under R2-11).
- Sources: boundaries:row22
- Cleanup: no

## R2-13 Upstream TCP drain has no deadline; per-stage timeouts add up
- `pfb_dns_proxy.py:652`
- Wrong: the upstream `drain()` is the only exchange stage with no timeout; neither the configured upstream timeout nor the client idle timer covers it. In addition connect, prefix read and body read each get a fresh full timeout, and a retry on a reused connection starts them again.
- Scenario: the upstream connection stalls and flow control pauses the writer; or a slow connection uses most of each stage's timeout.
- Consequence: the handler keeps its client slot and the client waits well beyond the advertised number of seconds. The existing slow-reader test patches the client-facing drain, the opposite direction.
- Sources: runtime:row11, limits:row8, boundaries:row24, intent:row7
- Cleanup: no

## R2-14 SafeSearch chase forces RD and drops CD and EDNS options other than DO
- `pfb_dns_proxy.py:396` (also `:398`)
- Wrong: the subquery sets RD unconditionally and strips CD and every EDNS option except DO.
- Scenario: an RD-clear request for a SafeSearch name; or a CD-set request whose target the validator rejects.
- Consequence: an RD-clear request triggers recursion; a checking-disabled client gets a different target result or the baked fallback. The flags test explicitly asserts RD alone.
- Sources: runtime:row12, boundaries:row9
- Cleanup: no

## R2-15 Byte-relay decision misses in-place changes to the message
- `pfb_dns_proxy.py:373`
- Wrong: relay selection compares message object identity and the return code. An in-place change to sections, TTLs or reply flags leaves both true and the original wire bytes are sent.
- Scenario: the shipped SafeSearch post-pass marks an existing message insecure in place (`pfb_unbound.py:7347`) when the original answer already contains the configured target and an address.
- Consequence: an upstream AD bit can survive the module's change of security status; whether it is visible depends on the upstream flags.
- Sources: runtime:row13, boundaries:row10
- Cleanup: no

## R2-16 RRSIG that precedes its covered RR becomes a standalone rrset
- `unbound_shim.py:210` (also `:209`, `:211`); test `test_unbound_shim.py:294`
- Wrong: `_build_rrsets` attaches a signature only if the covered set already exists during the single forward pass.
- Scenario: the same signed answer with the RRSIG before the covered records.
- Consequence: section counts, record indexing, the first-rrset type the module reports (`get_o_type`) and log details depend on record order. The shim test puts the covered record first, so the reverse order is unpinned.
- Sources: runtime:row14, boundaries:row16, intent:row9, tests-ui:row29
- Cleanup: no

## R2-17 Partial type-name table reports assigned types as `TYPEnnn`
- `dnswire.py:85` (also `:88`)
- Wrong: the finite type table returns generic labels for assigned types such as CAA and NAPTR, where the real binding calls sldns for the mnemonic. The parallel class property also exposes `CLASS3` for CH.
- Scenario: a CAA query; `pfb_unbound.py:2722` takes `qtype_str` verbatim.
- Consequence: forwarding is correct, but the reply log and upstream-block log show `TYPE257`, changing values consumed by reporting.
- Sources: runtime:row15, boundaries:row14, intent:row10
- Cleanup: no

## R2-18 Non-ASCII base64 text in a certificate field takes plain DNS down
- `pfsense_dot.py:46` (also `:45`); test `test_dot.py:121`
- Wrong: `b64decode` on a string with a non-ASCII character raises plain `ValueError`; `_decode` converts only `binascii.Error` to `DotConfigError`, and `_dot_setup` catches only `DotConfigError`.
- Scenario: a damaged certificate, CA or key field in config.xml containing a non-ASCII letter.
- Consequence: the exception escapes `_dot_setup` before any plain socket binds, so the documented DoT-only failure becomes a whole-service startup failure. The malformed-base64 test matrix uses ASCII only.
- Sources: runtime:row16, boundaries:row32, intent:row5, tests-ui:row37
- Cleanup: no

## R2-19 Failure to create or write the temporary PEM files takes plain DNS down
- `pfsense_dot.py:102` (also `:104`–`:106`)
- Wrong: creating the temp directory and writing the certificate/key raise `OSError` outside the handler that converts load errors (line 111) to `DotConfigError`.
- Scenario: a full, unwritable or unavailable temp filesystem.
- Consequence: the exception escapes `_dot_setup` before `serve` binds plain DNS; the supervisor retries the same failure with all DNS unavailable. TLS degradation tests cover certificate loading only.
- Sources: runtime:row17, limits:row11, boundaries:row31, intent:row4, tests-ui:row38
- Cleanup: no

## R2-20 Other exception types escape `read_settings` (unknown XML encoding, over-long port)
- `pfsense_dot.py:66` and `:86`
- Wrong: an XML declaration naming an unknown encoding can raise `LookupError` outside the `OSError`/`ParseError` handlers. A decimal TLS port longer than Python's integer-string conversion limit raises `ValueError` before the default-port fallback.
- Scenario: a damaged config.xml with either defect.
- Consequence: both escape the DoT-only fallback and prevent plain listeners from starting. The appliance interpreter's conversion limit is unconfirmed.
- Sources: runtime:row18, boundaries:row46
- Cleanup: no

## R2-21 Missing intermediate CA yields a partial chain with no diagnostic
- `pfsense_dot.py:55`
- Wrong: a certificate whose intermediate CA reference is missing produces a partial chain silently.
- Scenario: OpenSSL loads the leaf and matching key, startup advertises DoT.
- Consequence: clients lacking the missing intermediate cannot validate the server, and the operator gets no hint.
- Sources: runtime:row19
- Cleanup: no

## R2-22 `stop()` does not wait for TCP/DoT handlers before module teardown
- `pfb_dns_proxy.py:487` (also `:500`)
- Wrong: `stop()` closes client writers but gathers only tasks added via `spawn()` (UDP). TCP handlers are separate tasks created by `asyncio.start_server` (line 480).
- Scenario: a TCP handler is awaiting an upstream response when `frontend.stop()` runs, and `serve` runs in a continuing (enclosing) event loop.
- Consequence: the handler can resume MODDONE (line 365) after line 762 has deinitialized the module and removed the shim. Standalone `asyncio.run` cancels remaining tasks later.
- Sources: runtime:row20, limits:row1, boundaries:row27
- Cleanup: no

## R2-23 Any existing observer socket is assumed stale
- `pfb_dns_proxy.py:444`
- Wrong: socket file type alone is treated as proof that the observer socket is stale.
- Scenario: two proxy instances bind distinct DNS endpoints while sharing a module directory.
- Consequence: the second replaces the first's live socket; when the first stops, line 499 unlinks the second's pathname, so observer reports disappear while the second still serves DNS. The stale-socket test uses an already closed socket. The appliance supervisor normally serializes starts.
- Sources: runtime:row21, limits:row4, boundaries:row30
- Cleanup: no

## R2-24 Observer setup failure after bind leaves the socket pathname behind
- `pfb_dns_proxy.py:454`
- Wrong: if `chmod` or endpoint creation fails after the observer socket binds, the exception path closes the descriptor but not the filesystem socket; `_observer` was never set, so `stop` cannot unlink it.
- Scenario: `chmod` or `create_datagram_endpoint` fails after bind.
- Consequence: a stray socket file remains. runtime:row22 also notes the converse stop-time failure, listed as R2-25.
- Sources: runtime:row22, limits:row5
- Cleanup: no

## R2-25 Observer unlink failure in `stop()` skips remaining cleanup and module shutdown
- `pfb_dns_proxy.py:760` (unlink at `:499`)
- Wrong: an observer cleanup error other than a missing file propagates from `frontend.stop()`.
- Scenario: directory access changes during service, so unlink fails.
- Consequence: remaining task cleanup and the following module shutdown are skipped, including worker teardown and stderr restoration. Also mentioned in runtime:row22 (listed under R2-24).
- Sources: limits:row6
- Cleanup: no

## R2-26 Observer report can exceed the local datagram limit and is dropped silently
- `pfb_upstream_observer.py:92`
- Wrong: all option bytes are hex-encoded into JSON; the sender ignores `EMSGSIZE`. The receiver allows 8192 hex digits before JSON overhead.
- Scenario: one valid 4096-byte option already makes the JSON exceed FreeBSD's default 8192-byte local datagram limit.
- Consequence: a valid upstream block disappears from logs and counters; the receiver's size-cap unit test accepts a report that can never arrive under that default. Appliance tunables can change reach.
- Sources: runtime:row23, boundaries:row28
- Cleanup: no

## R2-27 A report with more than eight EDNS options, or one oversized option, is discarded whole
- `pfb_dns_proxy.py:277`
- Wrong: the producer sends all EDNS options; the receiver rejects the entire report as malformed past eight options or past the per-option size limit.
- Scenario: a legitimate upstream response with nine small options, one of them a recognized EDE.
- Consequence: an unrelated option suppresses the EDE block classification; the block log row and count disappear. The native callback classifies the available options independently.
- Sources: runtime:row24, boundaries:row29, intent:row8
- Cleanup: no

## R2-28 UDP socket exhaustion, network errors and upstream silence share one warning
- `pfb_dns_proxy.py:621`
- Wrong: all three become the same no-reply warning, emitted once per query at lines 350/362.
- Scenario: persistent descriptor exhaustion.
- Consequence: repeated synchronous logging per query, and the local failure cause is hidden.
- Sources: runtime:row25
- Cleanup: no

## R2-29 Overload warning rearms only at total quiescence
- `pfb_dns_proxy.py:552` (also `:553`; UDP latch at `:587`)
- Wrong: the TCP overload latch resets only when the last connection closes; the UDP latch only when no query is in flight.
- Scenario: one long-lived TCP/DoT session stays open while the count falls below the cap and hits it again.
- Consequence: later distinct overload episodes produce no warning, against the advertised "one per burst".
- Sources: runtime:row26, boundaries:row45, intent:row13
- Cleanup: no

## R2-30 Wildcard UDP listener loses the real local destination address
- `pfb_dns_proxy.py:578`
- Wrong: on a wildcard UDP listener `sockname` is the wildcard, so the PROXYv2 destination is the wildcard and the reply goes out through the wildcard socket.
- Scenario: the Python CLI is given a wildcard address on a multihomed host.
- Consequence: the PROXY header loses the actual destination IP and routing can choose a different reply source than the client expects. The generated pfSense service binds specific addresses.
- Sources: runtime:row27, boundaries:row26
- Cleanup: no

## R2-31 CLI accepts invalid `--timeout` and out-of-range listener `--port`
- `pfb_dns_proxy.py:678` (timeout) and `:673` (port)
- Wrong: the CLI checks the upstream port but not the listener port or the timeout.
- Scenario: (a) zero, negative, infinite or other non-finite `--timeout`; (b) an out-of-range listener port.
- Consequence: (a) forwarded requests fail immediately, or a silent upstream has no finite deadline; tests never distinguish this from an unavailable resolver. (b) `OverflowError` is raised outside `ListenError` handling and the operator gets a traceback; tests exercise port zero, valid ports and upstream port parsing only. The package-generated command uses validated ports and the default timeout.
- Sources: runtime:row28, limits:row9, boundaries:row41, tests-ui:row39, tests-ui:row40
- Cleanup: no

## R2-32 `install()` runs `chdir` after mutating globals and before the rollback block
- `unbound_shim.py:449` (also `:450`); test `test_unbound_shim.py:346`/`:350`
- Wrong: `chdir` runs after `_saved`, builtins and `sys.path` are replaced, outside the protected import block.
- Scenario: the module directory is missing or inaccessible, and the caller catches the error and retries in the same interpreter.
- Consequence: injected names remain and the retry fails with "shim already installed". The test named "install failure leaves nothing behind" raises later, during import, so this path is unpinned. The standalone service exits on this failure.
- Sources: runtime:row29, limits:row2, boundaries:row18, intent:row12, tests-ui:row28
- Cleanup: no

## R2-33 `uninstall()` leaves `pfb_dnsbl_regex_rules` in `sys.modules`
- `unbound_shim.py:476` (also `:475`)
- Wrong: uninstall restores `pfb_unbound` but not its imported companion (import at `pfb_unbound.py:57`).
- Scenario: a second boot from a different module directory in one process.
- Consequence: the second boot can run the first directory's regex helper. The daemon normally exits between installations.
- Sources: runtime:row30, boundaries:row19
- Cleanup: no

## R2-34 Readiness is announced before the signal handlers are installed
- `pfb_dns_proxy.py:751`
- Wrong: the startup line is printed and `on_ready` called before SIGTERM/SIGINT handlers are installed. In embedded use the installed handlers also remain after `serve` returns.
- Scenario: a supervisor or test sends TERM as soon as it reads the readiness line; the subprocess helper at `frontend_helpers.py:339` treats that line as readiness.
- Consequence: signal termination instead of graceful shutdown, without module shutdown. Real-process tests first complete a DNS exchange, which hides the window.
- Sources: runtime:row31, limits:row10, boundaries:row48, tests-ui:row41
- Cleanup: no

## R2-35 `hang_guard` overwrites and then disarms any existing `ITIMER_REAL`
- `hang_guard.py:26` (also `:27`)
- Wrong: each test replaces any pending real-time alarm; teardown clears the timer and restores only the handler, losing the outstanding delay and interval. If `setitimer` rejects the interval (for example a negative one), it raises before the cleanup block and the replacement handler stays installed.
- Scenario: a surrounding runner, plugin or harness has its own alarm deadline.
- Consequence: that deadline silently disappears. Also mentioned in intent:row19 (listed under R2-36).
- Sources: runtime:row32, limits:row13, boundaries:row40, tests-ui:row16
- Cleanup: no

## R2-36 Watchdog raises ordinary `TimeoutError`, which code under test catches
- `hang_guard.py:23` (also `:24`)
- Wrong: the one-shot alarm raises plain `TimeoutError`; production socket handlers and several test helpers catch it as an expected I/O deadline.
- Scenario: the alarm fires inside such a handler.
- Consequence: it becomes a normal failure-path result, the one-shot alarm is spent, and a real hang can survive. The watchdog self-test only spins in a CPU loop with no handler. `.agents/policy/testing.md:42` requires watchdogs to "report STUCK/ENVIRONMENT distinctly".
- Sources: runtime:row33, limits:row14, intent:row19, tests-ui:row17
- Cleanup: no

## R2-37 `_sockets` filters out non-loopback listeners before the "only loopback" assertion
- `test_unbound_clause_shape.py:74` (also `:72`)
- Wrong: the socket inventory drops wildcard and other non-loopback addresses before the set equality check.
- Scenario: a regression adds a wildcard listener on another port alongside the expected four endpoints.
- Consequence: the test still passes while the exposure it is meant to detect has grown. The pfSense smoke test inspects appliance sockets separately.
- Sources: runtime:row34, boundaries:row38, intent:row20, tests-ui:row8
- Cleanup: no

## R2-38 Free-port helpers probe TCP only and release the port before use
- `test_integration_unbound.py:149` (also `:151`); `dot_helpers.py:23`
- Wrong: the probe reserves only TCP, closes it, and the daemon later binds TCP and UDP on the host network.
- Scenario: a concurrent job (xdist increases contention) takes the port, or a UDP-only listener already holds it.
- Consequence: spurious startup failures unrelated to the code under test. Callers that infer a dead UDP upstream from a TCP probe (no-module and privilege tests) can contact a real UDP service.
- Sources: runtime:row35, limits:row16, boundaries:row39, intent:row21, tests-ui:row10
- Cleanup: no

## R2-39 Cold Docker image build runs inside the 60-second per-test alarm
- `test_unbound_clause_shape.py:86` (also `:85`, `:87`)
- Wrong: the function-scoped test builds the image in its body under the autouse 60-second SIGALRM although the helper declares a 900-second build budget. The main integration suite builds in a module-scoped fixture before the alarm starts.
- Scenario: a clean runner, this file runs first, the build takes over a minute.
- Consequence: the test fails as hung only because the image was uncached.
- Sources: runtime:row36, boundaries:row37, intent:row18, tests-ui:row5
- Cleanup: no

## R2-40 Test helpers acquire several endpoints before their cleanup blocks
- `frontend_helpers.py:283` (also `:280`, `:282`, `:300`); `frontend_helpers.py:194`
- Wrong: the concurrent UDP and TCP helpers open all transports before entering `try`/cleanup. `FakeProxyUpstream.__aenter__` opens TCP before the fallible UDP bind, and `__aexit__` does not run for a failed entry.
- Scenario: opening a later endpoint fails.
- Consequence: earlier sockets get no explicit close and can live until loop shutdown, interfering with later cleanup.
- Sources: runtime:row37, limits:row17, boundaries:row47, intent:row27, tests-ui:row14
- Cleanup: no

## R2-41 `running_proxy` startup watchdog stays armed across the test body
- `frontend_helpers.py:331`
- Wrong: the ten-second startup watchdog remains armed across the context manager's `yield`. The standalone privilege and encrypted-key tests use the same whole-scenario timer.
- Scenario: a healthy proxy and a valid test body that takes longer than ten seconds.
- Consequence: the proxy is killed mid-test, causing a spurious DNS or SIGTERM failure.
- Sources: runtime:row38, tests-ui:row15
- Cleanup: no

## R2-42 "Mismatched key" test pairs a certificate with garbage key bytes
- `test_dot.py:177`
- Wrong: the case exercises key parsing again, not a certificate/key mismatch.
- Scenario: the loader stops rejecting two individually valid, non-matching keys.
- Consequence: the test stays green; the mismatch rejection is unpinned.
- Sources: runtime:row39
- Cleanup: no

## R2-43 A second `boot` overwrites the first boot's saved stderr
- `pfb_dns_proxy.py:118`
- Wrong: a second boot in the same process overwrites the saved stderr before the shim rejects the second install.
- Scenario: boot called twice, then the first module is shut down.
- Consequence: shutdown restores its own redirected logger instead of the original stream.
- Sources: limits:row3
- Cleanup: no

## R2-44 Hostname upstream is resolved before the configured timeout starts
- `pfb_dns_proxy.py:618`
- Wrong: opening the UDP endpoint includes address resolution outside the timeout.
- Scenario: `--upstream` given as a hostname and a slow resolver.
- Consequence: an ordinary request is delayed beyond the operator's timeout.
- Sources: limits:row7
- Cleanup: no

## R2-45 `serve` retains the private-key PEM bytes for its lifetime
- `pfb_dns_proxy.py:724`
- Wrong: the suspended `serve` coroutine keeps the whole `DotSettings` object, including the original private-key PEM, although only the port and the initialized TLS context are needed after startup.
- Scenario: any run with DoT enabled.
- Consequence: key material stays in process memory longer than needed.
- Sources: limits:row12
- Cleanup: no

## R2-46 Same-name concurrency test never establishes that the two requests overlapped
- `test_integration_unbound.py:467` (fixture at `:218`/`:223`)
- Wrong: the per-client isolation test delays the authoritative reply by 0.3 s on a timer and checks answers and eventual log rows; it does not assert that both requests were outstanding before the first was released.
- Scenario: a scheduling pause lets request one finish before request two reaches the proxy; or the proxy serializes requests.
- Consequence: the assertions also hold for sequential execution, so a pass cannot show that overlap is handled. `.agents/context/lang-python.md` requires "No fixed-time waits to coordinate concurrency".
- Sources: limits:row15, intent:row16, tests-ui:row19
- Cleanup: no

## R2-47 Real-Unbound fixture cleanup starts after its resources are created
- `test_integration_unbound.py:196`
- Wrong: the cleanup block starts after the fake authoritative server, container and `LogTail` are created. The clause fixture has the same gap, and a raised cleanup command can bypass later close calls.
- Scenario: `LogTail` startup (Docker logs subprocess or reader thread) raises; or config writing or Docker startup raises earlier.
- Consequence: the detached resolver container and the authoritative thread survive failed setup.
- Sources: limits:row18, tests-ui:row13
- Cleanup: no

## R2-48 Fake authoritative server retains every delayed-reply timer
- `frontend_helpers.py:158`
- Wrong: each delayed reply's timer object stays in a list until the module-scoped server closes.
- Scenario: many delayed replies over a module's tests.
- Consequence: memory and final cancel/join work grow with the total number of delayed replies, including delivered ones.
- Sources: limits:row19
- Cleanup: no

## R2-49 `LogTail` keeps every container log line for the module lifetime
- `test_integration_unbound.py:120`
- Wrong: a mark narrows a later search but never releases earlier lines; each notification rescans the requested suffix during an active wait.
- Scenario: a long integration module with verbose Unbound logging.
- Consequence: unbounded memory growth and repeated rescans in the test harness.
- Sources: limits:row20
- Cleanup: no

## R2-50 `bind` docstring promises zero startup packet loss
- `pfb_dns_proxy.py:208`
- Wrong: binding early queues datagrams during boot, but the queue has finite capacity.
- Scenario: a busy resolver during a slow module boot.
- Consequence: datagrams arriving before service starts can still be lost; the docstring overstates the guarantee.
- Sources: limits:row21
- Cleanup: no

## R2-51 Questionless (DNS Cookies) queries get FORMERR before reaching Unbound
- `pfb_dns_proxy.py:339`
- Wrong: a query with zero questions gets a header-only FORMERR, including in forwarding-only mode.
- Scenario: a DNS Cookies client requests a server cookie with an empty question section (RFC 7873 §5.4); RFC 9619 allows this use and forbids middleboxes from treating zero questions as malformed.
- Consequence: a cookie-enabled Resolver loses an ordinary protocol operation.
- Sources: boundaries:row4, intent:row29
- Cleanup: no

## R2-52 TSIG-signed queries answered locally get an unsigned reply
- `pfb_dns_proxy.py:259`
- Wrong: the local replacement answer has neither a MAC nor the prescribed TSIG error (RFC 8945 §5.5).
- Scenario: a TSIG-signed query for a locally answered name.
- Consequence: a verifying client discards the reply.
- Sources: boundaries:row6
- Cleanup: no

## R2-53 noAAAA event is dropped by the module; the test checks only that the callback ran
- `test_frontend_e2e.py:111`
- Wrong: the authority SOA becomes the first rrset; the reply callback reads its type as SOA and returns before counting or logging (`pfb_unbound.py:2730`, `:3508`). The test verifies callback invocation only.
- Scenario: a noAAAA answer through the proxy.
- Consequence: the noAAAA event is neither counted nor logged, and the test does not notice.
- Sources: boundaries:row13
- Cleanup: no

## R2-54 `qname_str` uses the codec's escaped name instead of Unbound's `dname_str` form
- `unbound_shim.py:170`
- Wrong: the shim exposes the wire codec's escaped presentation name; native pythonmod calls `dname_str`, which substitutes `?` for punctuation outside its small allowed set.
- Scenario: a legal label containing such punctuation.
- Consequence: the name reaches logs and matching rules under a different spelling than under native Unbound.
- Sources: boundaries:row15
- Cleanup: no

## R2-55 Client port in the callback address is always zero
- `pfb_dns_proxy.py:354`
- Wrong: `resolve` builds the client qstate with port zero although all three listeners have the peer port.
- Scenario: a callback consumer reads the documented port.
- Consequence: it sees zero for every client. Existing callbacks use only the address.
- Sources: boundaries:row17
- Cleanup: no

## R2-56 TXT text is tokenized with shell rules
- `dnswire.py:341`
- Wrong: TXT master-file input is parsed by a shell tokenizer; DNS decimal escapes and shell quoting differ.
- Scenario: a module-emitted TXT string containing a DNS octet escape.
- Consequence: bytes on the wire can change. The legacy control fixture checks ordinary prose only.
- Sources: boundaries:row20
- Cleanup: no

## R2-57 TLS settings are read once; certificate renewal or port change is not picked up
- `pfb_dns_proxy.py:724`
- Wrong: the generated rc command is identical after renewing a certificate under the same refid or changing `tlsport`, and the package's ensure-running check compares rc text.
- Scenario: certificate renewal or TLS port change on the appliance.
- Consequence: the proxy keeps serving the old certificate or port until an independent restart.
- Sources: boundaries:row33
- Cleanup: no

## R2-58 The appliance never selects forwarding-only (`--no-module`) mode
- `pfb_dns_proxy.py:687` (also `:736`); `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`, `:12532`
- Wrong: the amended owner decision requires pfB-DNS to keep serving when DNSBL is off. Python has the mode, but the service command always omits `--no-module` and the move predicate requires DNSBL mode. The start gate permits a saved Resolver snapshot with DNSBL disabled, and recovery in that state still depends on the module directory and code.
- Scenario: the operator disables DNSBL with the proxy enabled.
- Consequence: the Resolver is restored instead of the forwarding proxy staying up. The Python process integration test supplies the flag itself, so it cannot detect this.
- Sources: boundaries:row34, intent:row1
- Cleanup: no

## R2-59 New no-module privilege cases skip on non-root CI and are not in the skip allowlist
- `test_privilege_drop.py:254` (also `:256`); `tests/skip-allowlist.txt:80`–`81`; `.github/workflows/test.yml:168`
- Wrong: both parametrized no-module privilege cases skip under non-root; the allowlist names only the module-enabled pair.
- Scenario: the normal non-root Linux CI run.
- Consequence: the blocking JUnit skip check rejects the two new ids even when every executed test passes (`.agents/policy/testing.md:70`: "A skip not on the file fails").
- Sources: boundaries:row35, intent:row3, tests-ui:row1
- Cleanup: no

## R2-60 Root-run fixture makes the module directory world-writable
- `test_privilege_drop.py:183`
- Wrong: the fixture makes the directory holding the Python module world-writable, including for the case that imports from it as root.
- Scenario: a shared test host with another local user.
- Consequence: code executed as root loses directory-level integrity. The fixture needs a private code directory owned by the intended account.
- Sources: boundaries:row36, tests-ui:row2
- Cleanup: no

## R2-61 SafeSearch needs two upstream exchanges per query because the cache store is a no-op
- `pfb_dns_proxy.py:373`
- Wrong: on a forwarded cache hit the filter still runs NEW and MODDONE; for SafeSearch the synthetic final cache store is a no-op.
- Scenario: repeated queries for a SafeSearch name whose records Unbound has cached.
- Consequence: each query can need two separate exchanges with Unbound, raising per-query cost.
- Sources: boundaries:row42
- Cleanup: no

## R2-62 Legacy compressed RDATA (SRV, RP) stays packet-relative when re-encoded
- `dnswire.py:243`
- Wrong: historical compressed RDATA for types such as SRV and RP is left opaque; RFC 3597 §4 recommends decompressing on receipt.
- Scenario: such a record is copied into a rebuilt answer.
- Consequence: its pointer can address unrelated bytes. Straight byte relays are unaffected.
- Sources: boundaries:row43
- Cleanup: no

## R2-63 Privilege test relies on Linux `/proc/PID/status`
- `test_privilege_drop.py:199`
- Wrong: the only platform gate is root, but the test reads `/proc/PID/status` and compares four UID/GID columns.
- Scenario: running the test as root on FreeBSD.
- Consequence: no equivalent root-side proof there. The documented Linux CI scope limits current impact.
- Sources: boundaries:row44
- Cleanup: no

## R2-64 Proxy checkbox still lives on the DNSBL page under the original key
- `src/usr/local/www/pfblockerng/pfblockerng_dnsbl.php:2873`
- Wrong: issue 3515 superseded that placement and required an independent pfB-DNS tab and a renamed setting; the PR body says the checkbox is still on DNSBL. Reported as outside area (other half of the workflow in R2-58).
- Scenario: the operator looks for the proxy setting.
- Consequence: the delivered UI does not match the amended requirement.
- Sources: intent:row2
- Cleanup: no

## R2-65 Supplementary groups are cleared, contrary to the CLI header
- `pfb_dns_proxy.py:153`
- Wrong: the CLI header says supplementary groups are set to the target user's groups; the code calls `setgroups([])`, and the privilege test expects an empty list. The root-to-root "changes nothing" claim also fails when the process had supplementary groups.
- Scenario: the target user depends on a supplementary group for file access.
- Consequence: that access is unavailable after the drop.
- Sources: intent:row11
- Cleanup: no

## R2-66 Tests assert a 50 ms wall-clock bound instead of observing parser calls
- `test_hostile.py:93`, `:113`
- Wrong: the pointer-chain and pre-parse guard tests compare elapsed time to 50 ms.
- Scenario: a scheduler pause; or a fast implementation that performs the unwanted parse.
- Consequence: correct code can fail and incorrect code can pass the "without being parsed" claim. `.agents/policy/testing.md:42`: "duration never an assertion".
- Sources: intent:row14, tests-ui:row18
- Cleanup: no

## R2-67 Sleeps stand in for drain barriers before asserting absence
- `test_hostile.py:166`, `:292`
- Wrong: a poll plus a 300 ms sleep replaces a drain barrier before counting absent replies; a separate 100 ms sleep guesses when upstream EOF arrived.
- Scenario: late delivery after the sleep.
- Consequence: either inference can be false. `.agents/policy/testing.md:42`: "Assert absence only after a completion/drain barrier."
- Sources: intent:row15
- Cleanup: no

## R2-68 `LogTail` does not publish EOF of the log stream
- `test_integration_unbound.py:127`
- Wrong: the log thread reaching EOF does not signal completion to waiters.
- Scenario: the daemon exits before its readiness line.
- Consequence: `wait_for` runs through the whole timeout and obscures the failed exit. `.agents/policy/testing.md:42` requires harnesses to "observe exceptions, failed exits and premature EOF promptly".
- Sources: intent:row17
- Cleanup: no

## R2-69 `pfb_upstream_observer.py` lacks annotations and the `__future__` import
- `pfb_upstream_observer.py:47`
- Wrong: all five Unbound entry points lack parameter and return annotations, and this is the one scoped file without `from __future__ import annotations`. `.agents/context/lang-python.md:5`–`6` requires both.
- Scenario: n/a (rule conformance).
- Consequence: project rule violation; no wrong behaviour claimed.
- Sources: intent:row22
- Cleanup: no

## R2-70 Values parsed, discarded and parsed again
- `pfb_dns_proxy.py:690`, `:741`
- Wrong: CLI validation parses the upstream endpoint and discards it; `serve` parses it again. The same pattern repeats for `int(port)` in `parse_hostport`, `int(port)` in `pfsense_dot.py`, and uppercasing the RR type in `dnswire.py`. `.agents/policy/coding.md`: "never compute value only to throw away and recompute later in same scope".
- Scenario: n/a.
- Consequence: duplicated computation; no wrong behaviour claimed.
- Sources: intent:row23
- Cleanup: yes

## R2-71 `on_ready` and the injected stop event are test-only hooks in the production API
- `pfb_dns_proxy.py:710`
- Wrong: `on_ready` is used only by tests and the stop event is supplied only by tests; the shipped entry uses signals and already publishes the bound addresses.
- Scenario: n/a.
- Consequence: about two arguments, a callback branch and a test-only invocation could leave the production API.
- Sources: intent:row24
- Cleanup: yes

## R2-72 Unused `Message.opcode`, `default_ttl` and question list
- `dnswire.py:119`; `unbound_shim.py:267`
- Wrong: `Message.opcode` is read only by a unit test. The shim stores `default_ttl` and allocates an unused question list for every synthetic `DNSMessage`; the shipped module consumes neither.
- Scenario: n/a.
- Consequence: one property and two per-instance assignments can go once test expectations are aligned.
- Sources: intent:row25
- Cleanup: yes

## R2-73 Duplicated test helpers
- `test_integration_unbound.py:149`; `test_safesearch.py:105`; `test_unbound_clause_shape.py:82`
- Wrong: the port helper duplicates `dot_helpers.free_port`, the answer projection duplicates `test_frontend_e2e._answers`, and the clause suite repeats the real-Unbound image preparation.
- Scenario: n/a.
- Consequence: consolidating removes roughly 15–20 lines and gives the cold-build budget one owner.
- Sources: intent:row26
- Cleanup: yes

## R2-74 Integration image is not pinned to the Unbound version the tests claim
- `test_integration_unbound.py:43` (also `:44`, `:504`)
- Wrong: a cached image with the fixed tag is accepted without checking its contents; a clean host builds from a floating Debian tag and unpinned apt packages. No assertion binds the oracle to "Unbound 1.26.1".
- Scenario: two hosts, one with a stale cached tag.
- Consequence: the same commit can run different Unbound versions against expectations described as measured on 1.26.1.
- Sources: intent:row28, tests-ui:row7
- Cleanup: no

## R2-75 Local answers drop the client's EDNS COOKIE option
- `pfb_dns_proxy.py:245`
- Wrong: local DNSBL answers rebuild OPT with only the DO bit, so the response COOKIE disappears (RFC 7873 §5.3).
- Scenario: a cookie-enforcing client asks for a blocked name.
- Consequence: the client must discard the reply; the DNSBL decision is logged although the client never accepts the answer.
- Sources: intent:row30
- Cleanup: no

## R2-76 No-module UDP overload test accepts any warning as the drop barrier
- `test_no_module.py:203`
- Wrong: any warning releases the barrier; the test then samples the in-flight counter and an empty reply list while the backend is silent, and cancels pending work. It never checks which request reached the fake upstream.
- Scenario: a regression that warns and queues the extra query for later processing.
- Consequence: the test passes, because shutdown cancels outstanding work. Testing policy line 42 requires a completion or drain barrier before asserting absence.
- Sources: intent:row31, tests-ui:row21
- Cleanup: no

## R2-77 Test name says "clears RD" but the input already has RD clear
- `test_frontend_e2e.py:95`
- Wrong: the contract at `pfb_dns_proxy.py:258` is to copy the client's RD bit; the test input has RD clear, so the assertion cannot establish the transformation the name describes.
- Scenario: `_answer` stops copying RD and always clears it, or always sets it from elsewhere.
- Consequence: the name and the assertion describe different behaviour.
- Sources: intent:row32
- Cleanup: no

## R2-78 Redundant clause-text test
- `test_unbound_clause_shape.py:114`
- Wrong: the equality-sounding test checks only the start and end of text read from another test's constant; the following daemon test consumes the same fixture and the PHP suite already pins the generated clause.
- Scenario: n/a.
- Consequence: about five lines can go without weakening the configuration comparison.
- Sources: intent:row33
- Cleanup: yes

## R2-79 Privilege fixture breaks under a restrictive root umask
- `test_privilege_drop.py:188`
- Wrong: the directory is made traversable and the two scripts readable, but the feed directory, manifest and INI inherit root-only permissions.
- Scenario: root runs the test with a restrictive umask.
- Consequence: the `nobody` case can lose its block answer although the daemon dropped privileges correctly.
- Sources: tests-ui:row3
- Cleanup: no

## R2-80 `booted` fixture boots the real module before replacing its log writer
- `conftest.py:44`
- Wrong: module initialization (`pfb_unbound.py:1599`–`1622`) opens or removes the native error log and checks, and can rename, three absolute log files before the fixture replaces the writer. The quiet-boot variants and real-process cases share this.
- Scenario: a host that has those files.
- Consequence: the temporary module directory does not isolate the host; tests can touch real log files.
- Sources: tests-ui:row4
- Cleanup: no

## R2-81 xdist workers each build the image and start their own Unbound fixtures
- `test_integration_unbound.py:177`
- Wrong: default pytest uses xdist `-n auto`; workers independently inspect or build the same tag and start module-scoped Unbound fixtures.
- Scenario: a cold CI run.
- Consequence: multiplied builds, containers and log followers competing within the 20-minute CI job budget.
- Sources: tests-ui:row6
- Cleanup: no

## R2-82 Loopback hex constants assume a little-endian host
- `test_unbound_clause_shape.py:48`
- Wrong: the loopback constants assume little-endian host words.
- Scenario: a big-endian Linux Docker engine.
- Consequence: the expected listeners are filtered out, giving a false bind failure.
- Sources: tests-ui:row9
- Cleanup: no

## R2-83 "No address binds" test assumes non-local bind is off
- `test_listen_errors.py:205`
- Wrong: the expected `EADDRNOTAVAIL` assumes a particular address is absent and non-local binding is disabled.
- Scenario: a Linux runner that allows non-local bind.
- Consequence: the case starts serving and hits the watchdog instead of exercising the error.
- Sources: tests-ui:row11
- Cleanup: no

## R2-84 Observer tests bind absolute temp paths that can exceed the Unix socket path limit
- `test_upstream_observer.py:88`
- Wrong: the producer uses a short relative socket name, but the receiver binds its absolute pytest temp path; several socket lifecycle tests and the observed-Unbound fixture do the same.
- Scenario: a long `TMPDIR` or basetemp.
- Consequence: bind fails on path length, unrelated to the code under test.
- Sources: tests-ui:row12
- Cleanup: no

## R2-85 Retryable-signature test cannot detect dropped or duplicated retry reports
- `test_integration_unbound.py:590`
- Wrong: set equality collapses identical rows and the retry flag disables the count assertion.
- Scenario: every retry report after the first is dropped, or each report is duplicated.
- Consequence: both pass. Counting actual authority fetches for the unique name would tell them apart.
- Sources: tests-ui:row20
- Cleanup: no

## R2-86 Shared TCP/DoT connection budget is not pinned
- `test_connection_limits.py:196`
- Wrong: TCP and DoT are parameterized independently on different frontend instances; no case occupies plain and TLS slots at once.
- Scenario: the shared stream budget is split into separate TCP and TLS budgets.
- Consequence: tests pass while a mixed deployment admits twice the connections.
- Sources: tests-ui:row22
- Cleanup: no

## R2-87 Default UDP in-flight limit (512) is not pinned
- `pfb_dns_proxy.py:303`
- Wrong: cap tests inject small limits and never check the effective default.
- Scenario: an accidental large reduction of the default.
- Consequence: ordinary bursts are dropped while the overload tests pass.
- Sources: tests-ui:row23
- Cleanup: no

## R2-88 Default stream connection limit (128) is not pinned
- `pfb_dns_proxy.py:304`
- Wrong: stream-cap tests never check the effective default.
- Scenario: the default is lowered.
- Consequence: clients are rejected at normal concurrency without any injected-cap result changing.
- Sources: tests-ui:row24
- Cleanup: no

## R2-89 CD propagation in `_answer` is not pinned
- `test_frontend_e2e.py:98`
- Wrong: local-answer assertions exercise RD and OPT presence but never set CD on a locally answered request.
- Scenario: CD propagation is removed from `_answer`.
- Consequence: flags returned to a checking-disabled client change silently.
- Sources: tests-ui:row25
- Cleanup: no

## R2-90 CD propagation in `_error` is not pinned
- `test_frontend_e2e.py:233`
- Wrong: the separate `_error` encoder also copies CD; its SERVFAIL assertions check ID, rcode and question only.
- Scenario: CD is lost on synthesized errors.
- Consequence: the tests pass.
- Sources: tests-ui:row26
- Cleanup: no

## R2-91 `install()`'s `chdir` is not pinned
- `test_unbound_shim.py:325`
- Wrong: the install test changes to the target directory before calling `install`, then checks that the imported module saw that directory.
- Scenario: `install`'s `chdir` is removed.
- Consequence: the assertion still passes. The real with-module process is an independent check, but its root cases skip on ordinary non-root CI.
- Sources: tests-ui:row27
- Cleanup: no

## R2-92 Cache no-retention test inspects only top-level container lengths
- `test_unbound_shim.py:118`
- Wrong: the test repeats one query object and checks only the lengths of top-level lists, dicts and sets.
- Scenario: a cache nested under an existing module dictionary key retains every call.
- Consequence: the test passes. Production currently returns immediately.
- Sources: tests-ui:row30
- Cleanup: no

## R2-93 Observer producer's warn-once latch is not pinned
- `test_upstream_observer.py:142`
- Wrong: the producer's malformed-response test invokes the callback once; the repeated-warning test exercises the receiver's separate latch.
- Scenario: the producer's warn-once latch is removed.
- Consequence: it logs on every failure while the suite passes.
- Sources: tests-ui:row31
- Cleanup: no

## R2-94 Observer socket's non-blocking mode is not pinned
- `test_upstream_observer.py:123`
- Wrong: missing- and stale-socket tests cover immediate send errors; none fills a live receiver queue or checks the socket's blocking mode.
- Scenario: `setblocking(False)` is removed and the receiver falls behind.
- Consequence: real DNS resolution inside Unbound could stall while these tests stay green.
- Sources: tests-ui:row32
- Cleanup: no

## R2-95 Observer `deinit` closing its socket is not pinned
- `test_upstream_observer.py:67`
- Wrong: fixture teardown closes the socket directly.
- Scenario: the producer's `deinit` becomes a no-op.
- Consequence: the suite passes while the descriptor stays open across module deinitialization.
- Sources: tests-ui:row33
- Cleanup: no

## R2-96 Extra-record budget test varies only ARCOUNT
- `test_hostile.py:120`
- Wrong: the eight-versus-nine boundary is tested with additional records only.
- Scenario: the sum ignores answers or authorities.
- Consequence: the test still passes.
- Sources: tests-ui:row34
- Cleanup: no

## R2-97 Chase transaction-ID source is not pinned
- `test_safesearch.py:150`
- Wrong: the "fresh recursive" test checks the chase's flags, question and OPT but not where its transaction ID comes from.
- Scenario: the random ID is replaced by a constant.
- Consequence: the test passes. A deterministic injected draw would pin it without a probabilistic inequality.
- Sources: tests-ui:row35
- Cleanup: no

## R2-98 No test sends an IPv6 client query through proxy and Unbound
- `test_integration_unbound.py:83`
- Wrong: real proxy-to-Unbound traffic uses IPv4 only; header vectors cover IPv6 bytes and the appliance smoke checks IPv6 listeners and grants but sends no IPv6 client query.
- Scenario: IPv6 peer extraction or reply delivery breaks.
- Consequence: it escapes both test layers.
- Sources: tests-ui:row36
- Cleanup: no

## Counts

Raw candidates read: runtime 39, limits 21, boundaries 48, intent 33, tests-ui 41. Total 182.

Distinct entries: 98.
