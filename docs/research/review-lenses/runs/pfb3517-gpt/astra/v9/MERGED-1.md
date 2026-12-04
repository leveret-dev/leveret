# Merged findings, run 1 (pfBlockerNG/pfBlockerNG#3517, head 8ce115ea)

Candidate ids are `<area>:row<N>`, N being the row's position in that report's candidate table.
Production paths are relative to `src/usr/local/pkg/pfblockerng/dns_proxy/`, test paths to `tests/dns_proxy/`,
unless a longer path is given. Nothing here is judged or proven; every entry is a reviewer suspicion.

## Production: request handling and DNS semantics

### R1-1 Resolver ACL is bypassed for locally synthesized answers
- `pfb_dns_proxy.py:357-358`
- Wrong: Unbound's client ACL is consulted only when a query is forwarded. The module can reach FINISHED on NEW before any backend call.
- Scenario: a client in a subnet covered by a refuse rule asks for a name that DNSBL, noAAAA or direct SafeSearch answers locally.
- Consequence: the refused client gets the synthesized answer, learns policy, and produces block counters and log activity. The real-Unbound ACL test (`test_integration_unbound.py:291-293`) uses only a forwarded name, so the gap is unpinned.
- Sources: runtime:row1, limits:row1, boundaries:row1
- Cleanup: no

### R1-2 An upstream REFUSED for a SafeSearch name still enters MODDONE and can become a NOERROR answer
- `pfb_dns_proxy.py:372`
- Wrong: an explicit upstream REFUSED for a SafeSearch CNAME name is still handed to MODDONE.
- Scenario: Unbound refuses the client; the module plants a referral, the target chase is refused too, and the shipped module substitutes its baked address with NOERROR.
- Consequence: access policy is lost even for a request that did reach Unbound.
- Sources: runtime:row2
- Cleanup: no

### R1-3 Host overrides and view local data lose precedence to DNSBL
- `pfb_dns_proxy.py:357`
- Wrong: in-process Unbound answers local zones before entering its module chain; here the module can finish before the resolver sees the question.
- Scenario: a pfSense host override or an Unbound view supplies local data for a name that also matches a DNSBL rule.
- Consequence: the client gets the block answer instead of the configured local data.
- Sources: boundaries:row2
- Cleanup: no

### R1-4 Truncated UDP reply to the SafeSearch target chase loses TC, authority and status
- `pfb_dns_proxy.py:398-401`
- Wrong: the chase takes only the answers of the target reply.
- Scenario: the target lookup over UDP comes back truncated, empty or partial.
- Consequence: an empty truncated answer takes the baked-address fallback, a partial set is returned as complete, and the client loses the signal to retry over TCP.
- Sources: runtime:row3, boundaries:row6
- Cleanup: no

### R1-5 The SafeSearch chase forces RD and drops CD and EDNS options
- `pfb_dns_proxy.py:399`
- Wrong: the chase query sets RD and carries only DO into a fresh OPT.
- Scenario: a cache-only (RD=0) query, a client asking for checking disabled, or a query whose EDNS options affect the result.
- Consequence: recursion is triggered where none was asked, and the target answer can differ from what the client's flags and options would produce.
- Sources: runtime:row4
- Cleanup: no

### R1-6 Synthesized replies ignore the client's UDP payload limit and the TCP frame limit
- `pfb_dns_proxy.py:260`, `:584`, `:545`
- Wrong: locally rebuilt answers are encoded with no client payload budget and no truncation; the chase also advertises 1232 regardless of what the client advertised.
- Scenario: a chased RRset plus the planted CNAME exceeds the client's EDNS size or the legacy 512 bytes; or a rebuilt message exceeds 65535 bytes on TCP.
- Consequence: the full datagram is sent without TC and can be lost; on TCP the two-byte length pack fails at line 545 instead of returning a framed reply.
- Sources: runtime:row5, limits:row20, boundaries:row7
- Cleanup: no

### R1-7 Object-identity check misses in-place module changes to the reply
- `pfb_dns_proxy.py:373`
- Wrong: the relay decides "unchanged" by object identity.
- Scenario: the original answer already contains the configured SafeSearch CNAME and an address; the shipped module sets `rep.security` to insecure in place.
- Consequence: the original wire is relayed with AD preserved despite the module's decision.
- Sources: runtime:row6
- Cleanup: no

### R1-8 A forwarded non-QUERY opcode with no upstream reply is a silent drop
- `pfb_dns_proxy.py:337-339`
- Wrong: non-QUERY opcodes go straight to `forward`, and `None` is returned as is instead of an error response.
- Scenario: Unbound is unavailable or silent for a NOTIFY/UPDATE-style message.
- Consequence: UDP sends nothing and TCP sends no frame while the connection stays open; an ordinary QUERY gets SERVFAIL under the same conditions. The CLI's timeout-to-SERVFAIL contract covers this path, and the tests use a silent upstream only with QUERY.
- Sources: runtime:row7, boundaries:row18, intent:row7
- Cleanup: no

### R1-9 A QUERY with more than eight other RRs gets FORMERR before forwarding, also in no-module mode
- `pfb_dns_proxy.py:339`
- Wrong: the aggregate RR count check runs before the no-module branch and before the backend can judge validity.
- Scenario: an ordinary QUERY with nine otherwise legitimate extra RRs, with DNSBL disabled.
- Consequence: local FORMERR, although the amended issue promises every query goes to Unbound; the tests do not separate this resource policy from transparent forwarding.
- Sources: runtime:row8, intent:row8
- Cleanup: no

### R1-10 Local answers ignore the EDNS version and multiple OPT records
- `pfb_dns_proxy.py:245-246`
- Wrong: `_edns_for` takes the first OPT and emits a version-zero OPT.
- Scenario: a locally answered query with an unsupported EDNS version, or with several OPT records.
- Consequence: ordinary data instead of BADVERS or FORMERR (RFC 6891 §6.1.1, §6.1.3); the resolver is never consulted.
- Sources: runtime:row9, boundaries:row4
- Cleanup: no

### R1-11 Local answers drop DNS Cookies, and cookie discovery queries cannot reach the backend
- `pfb_dns_proxy.py:247`, `:340`
- Wrong: the synthetic OPT keeps only DO; the zero-question guard rejects the RFC 7873 cookie discovery query.
- Scenario: a client that learned the resolver's cookie from a forwarded answer receives a local block reply without it.
- Consequence: a cookie-enforcing client must discard the block reply (RFC 7873 §5.3-5.4); discovery never reaches a capable backend.
- Sources: boundaries:row5
- Cleanup: no

### R1-12 Non-IN questions get IN-class synthesized answers
- `pfb_dns_proxy.py:353-354` (module side `pfb_unbound.py:7634`)
- Wrong: the frontend passes QCLASS to the shim, but the module checks qtype only and builds IN records.
- Scenario: a CHAOS-class question matching a block.
- Consequence: a CH question is echoed with an IN answer. `test_hostile.py:306` checks only the value reaching `operate`, not the final answer.
- Sources: runtime:row10, boundaries:row8
- Cleanup: no

### R1-13 TSIG-bearing queries are answered locally without verification or signing
- `pfb_dns_proxy.py:358`
- Wrong: local synthesis neither verifies the incoming signature nor signs the replacement.
- Scenario: a client requiring authenticated DNS messages asks for a locally answered name.
- Consequence: the client cannot accept the synthesized reply.
- Sources: runtime:row11
- Cleanup: no

### R1-14 Cached and local answers lose their source label in reply logging
- `pfb_dns_proxy.py:412`
- Wrong: in-process Unbound calls separate cache and local callbacks that pass those labels to `get_details_reply`; the proxy calls MODDONE and the ordinary reply callback for both.
- Scenario: any answer served from Unbound's cache or local data.
- Consequence: the operator sees a generic reply entry.
- Sources: boundaries:row9
- Cleanup: no

### R1-15 The module sees client port zero instead of the real source port
- `pfb_dns_proxy.py:354`
- Wrong: `Frontend.resolve` builds every qstate with port 0.
- Scenario: a callback consuming `repinfo.port`.
- Consequence: fabricated data; the shipped logger uses only the address today. The shim test (`test_unbound_shim.py:123-135`) builds its own qstate with port 40000, so the production value is unpinned.
- Sources: runtime:row32, tests-ui:row40
- Cleanup: no

### R1-16 RRSIG attachment depends on record order
- `unbound_shim.py:210-211`
- Wrong: `_build_rrsets` attaches a signature only to a set already built.
- Scenario: an RRSIG precedes the RRset it covers.
- Consequence: the signature becomes its own set and is never reunited; section counts, first type (`pfb_unbound.py:2738`) and module-visible reply details change for equivalent orderings. The test "rrsig is attached to the rrset it covers" (`test_unbound_shim.py:294-298`) only puts the covered RR first.
- Sources: runtime:row27, limits:row30, boundaries:row11, intent:row13, tests-ui:row17
- Cleanup: no

### R1-17 Partial type-name table logs assigned types as TYPEnnn
- `dnswire.py:36`, `:85-86`
- Wrong: the table omits registered types such as CAA (257); in-process Unbound uses the full sldns table.
- Scenario: a CAA query or RRset reaches reply or upstream-block logging (`pfb_unbound.py:2722`, `:3940`).
- Consequence: the operator-visible type reads `TYPE257`, contrary to the claim of equivalent module logging.
- Sources: runtime:row28, boundaries:row10, intent:row14
- Cleanup: no

### R1-18 Opaque RDATA copy keeps stale compression offsets when a message is rebuilt
- `dnswire.py:245`
- Wrong: RDATA of types outside the layout table is copied opaquely, keeping old packet offsets for legacy compressed names (RFC 3597 §4).
- Scenario: a reply with such RDATA is rebuilt into a new message rather than relayed raw.
- Consequence: the pointers can aim at unrelated data.
- Sources: runtime:row29
- Cleanup: no

### R1-19 Pointer-hop cap rejects valid names; comment misstates the reason
- `dnswire.py:77`
- Wrong: the 127-hop limit is a parser work budget, but the comment calls such a chain invalid by its label count; a pointer chain can expand to one label while using more than 127 hops.
- Scenario: a relayed reply exceeds the budget in module mode.
- Consequence: SERVFAIL; `test_hostile.py:89` pins the rejection.
- Sources: intent:row34
- Cleanup: no

### R1-20 Termination argument in the name reader's comment is wrong
- `dnswire.py:201`
- Wrong: the two-line argument says backward pointers alone prove termination; reading a literal label advances the cursor again, so the hop and expanded-length checks are what bound the loop.
- Scenario: later maintenance trusts the comment and removes a guard.
- Consequence: none today; comment correction requested.
- Sources: intent:row35
- Cleanup: no

## Production: upstream transport

### R1-21 Upstream TCP write drain has no deadline; the timeout is per stage, not per request
- `pfb_dns_proxy.py:652`
- Wrong: `writer.drain()` towards Unbound is awaited without a timeout; the configured timeout restarts for connect, length, payload and the retry.
- Scenario: a backend stays connected but stops consuming writes.
- Consequence: the connection and its client slot are held beyond the documented wait, possibly indefinitely. `test_hostile.py:209` stalls only the client-facing drain, so this is unpinned.
- Sources: runtime:row12, limits:row4, intent:row9, tests-ui:row25
- Cleanup: no

### R1-22 Reused upstream TCP connection resends a request already written
- `pfb_dns_proxy.py:655`
- Wrong: the reconnect loop retries on any read timeout, incomplete read or socket error, also after the full request was sent; the comment limits retries to connections closed while idle. Non-QUERY opcodes (line 338) take this path too.
- Scenario: Unbound is slow or its first reply is lost.
- Consequence: the backend receives the same transaction twice and logs two requests; a state-changing opcode can be applied twice.
- Sources: runtime:row13, limits:row7, intent:row10
- Cleanup: no

### R1-23 Upstream replies are not matched to the request
- `pfb_dns_proxy.py:653-654` (TCP), `:605` (UDP)
- Wrong: TCP accepts the next frame without checking transaction ID or question; UDP completes on a matching ID alone, without checking QR, question or length.
- Scenario: a backend sends an unexpected or surplus frame on a reused connection (RFC 7766 §7); or a short or wrong-question same-ID UDP packet arrives first.
- Consequence: another transaction's reply is delivered, surplus frames poison later queries on the connection; in module mode SERVFAIL or unrelated data, in no-module mode the bytes are relayed unchanged.
- Sources: runtime:row14, runtime:row15, limits:row8, boundaries:row17
- Cleanup: no

### R1-24 Every unanswered query logs its own warning; socket errors lose their errno
- `pfb_dns_proxy.py:362`, `:621`
- Wrong: socket-creation failures (including descriptor exhaustion) become generic upstream silence, and `resolve` logs a warning naming the query for each affected query; the overload suppression at line 568 does not cover this path.
- Scenario: an upstream outage or persistent local resource failure under load.
- Consequence: sustained synchronous log traffic, query names disclosed in the service log, and the operator never sees the errno.
- Sources: runtime:row16, limits:row11
- Cleanup: no

### R1-25 UDP endpoint creation runs outside the timeout
- `pfb_dns_proxy.py:618`
- Wrong: `create_datagram_endpoint` precedes the timeout; a hostname is accepted as upstream.
- Scenario: the upstream is a hostname and resolution waits on the resolver or its executor.
- Consequence: the wait consumes the UDP admission budget with no deadline. The installed service uses a numeric address.
- Sources: limits:row5
- Cleanup: no

### R1-26 Wildcard UDP listener loses the real destination address
- `pfb_dns_proxy.py:578`
- Wrong: `sockname` of a wildcard-bound UDP socket is the wildcard.
- Scenario: `--listen` with a wildcard on a multihomed host (PHP normally passes explicit addresses; the CLI accepts wildcards).
- Consequence: the PROXYv2 header carries the wrong destination, and the reply source is chosen by routing. TCP gets a concrete local address from its accepted socket.
- Sources: runtime:row17, boundaries:row19
- Cleanup: no

### R1-27 PROXYv2 header can push an upstream UDP datagram over the size limit
- `pfb_dns_proxy.py:624`
- Wrong: the header is prepended to each upstream UDP datagram with no size check.
- Scenario: a near-limit legal client datagram.
- Consequence: the upstream send fails or times out and the client gets SERVFAIL for a query that was received correctly.
- Sources: limits:row21
- Cleanup: no

### R1-28 TCP and DoT serve one query at a time per connection
- `pfb_dns_proxy.py:546`
- Wrong: pipelined queries on a stream are processed serially (RFC 7766 §6.2.1.1 recommends concurrency; the UDP path already does it).
- Scenario: a slow forwarded lookup followed by a locally answerable query on the same connection.
- Consequence: the local answer waits for the whole lookup timeout.
- Sources: boundaries:row16
- Cleanup: no

### R1-29 Forwarded TCP keepalive option advertises a longer idle time than the frontend honours
- `pfb_dns_proxy.py:539`
- Wrong: a relayed edns-tcp-keepalive option carries Unbound's configured idle time, while the frontend closes after its own fixed 30 seconds.
- Scenario: a client reuses the connection within the advertised interval.
- Consequence: the client meets EOF.
- Sources: intent:row12
- Cleanup: no

## Production: admission, limits and shutdown

### R1-30 Shutdown does not wait for TCP and DoT handlers
- `pfb_dns_proxy.py:480-500`
- Wrong: `stop()` closes client writers but cancels and joins only tasks registered through `spawn` (UDP); `asyncio.start_server` owns the stream handlers.
- Scenario: shutdown overlaps a pending upstream TCP read; an embedded caller keeps the loop.
- Consequence: `stop()` returns and the module is deinitialized while a handler still owns its upstream connection and can resume into torn-down module state. CLI loop cancellation happens after module teardown.
- Sources: runtime:row18, limits:row3, boundaries:row20
- Cleanup: no

### R1-31 UDP admission slot leaks when the task is cancelled before its first step
- `pfb_dns_proxy.py:572`
- Wrong: the counter is incremented before scheduling the coroutine and decremented only in that coroutine's `finally`.
- Scenario: cancellation before first execution, then reuse of the frontend after `stop`.
- Consequence: effective UDP capacity shrinks.
- Sources: runtime:row36, limits:row22
- Cleanup: no

### R1-32 One peer can hold the whole shared TCP/DoT budget
- `pfb_dns_proxy.py:523` (UDP: `:567`)
- Wrong: the stream budget is global across clients and listeners, and the idle timeout is per read.
- Scenario: one peer opens all slots and keeps them alive with periodic traffic.
- Consequence: other clients are turned away, on the other transport too. UDP shares one budget in the same way.
- Sources: limits:row9
- Cleanup: no

### R1-33 UDP admission does not bound queued outbound datagrams
- `pfb_dns_proxy.py:584`
- Wrong: a slot is released as soon as the reply is handed to the listener transport.
- Scenario: send-side backpressure.
- Consequence: the transport keeps queued datagrams while slots are reused; the 512-query bound does not bound outbound memory. Appliance queue growth was not measured.
- Sources: limits:row10
- Cleanup: no

### R1-34 Overload warning rearms only when every client has left
- `pfb_dns_proxy.py:553` (UDP latch: `:587`)
- Wrong: the latch resets only at zero clients.
- Scenario: one long-lived DoT or TCP session stays open across separate saturation episodes; or UDP queries overlap continuously.
- Consequence: one warning for the whole period. The "one log line per burst" test drains to zero between bursts.
- Sources: runtime:row34, intent:row11
- Cleanup: no

### R1-35 Readiness line is logged before the SIGTERM handlers are installed
- `pfb_dns_proxy.py:751`
- Wrong: ordering of the readiness log and handler installation.
- Scenario: a supervisor or test terminates the child as soon as it sees the line.
- Consequence: signal death instead of graceful teardown.
- Sources: runtime:row35
- Cleanup: no

### R1-36 Signal handlers stay registered after `serve` returns
- `pfb_dns_proxy.py:757`
- Wrong: an embedded invocation that installs signal handlers never removes them.
- Scenario: a later SIGTERM in the same process.
- Consequence: it targets the completed service's event. The CLI closes its loop right after, so only embedders are affected.
- Sources: limits:row18
- Cleanup: no

### R1-37 Stop script escalates to kill before module teardown can finish
- `pfb_dns_proxy.py:762`
- Wrong: the generated stop script escalates after five seconds; module deinit does several sequential five-second joins plus log draining and locking.
- Scenario: a routine stop with a busy database or logging worker.
- Consequence: the process is killed before queued writes complete.
- Sources: limits:row19
- Cleanup: no

### R1-38 Binding before module init cannot guarantee that no query is lost
- `pfb_dns_proxy.py:208`
- Wrong: the stated "none is lost while the module boots" relies on a finite kernel receive buffer.
- Scenario: a long initial feed load.
- Consequence: the buffer fills and clients time out before the service starts reading.
- Sources: intent:row17
- Cleanup: no

## Production: observer

### R1-39 Observer startup treats any existing socket as stale
- `pfb_dns_proxy.py:444`, `:453`, `:499`
- Wrong: an existing socket at the path is unlinked without checking for a live receiver; a failure after bind (chmod, endpoint setup) leaves the new pathname behind.
- Scenario: two proxy processes share a module directory with disjoint listener addresses.
- Consequence: the second steals the first's reports, and the first's shutdown unlinks the second's socket; upstream-block reports are lost.
- Sources: runtime:row19, limits:row12, boundaries:row22
- Cleanup: no

### R1-40 Observer socket is bound before its mode is tightened
- `pfb_dns_proxy.py:447`
- Wrong: bind precedes `chmod 0600`; pathname-based chmod and unlink assume the entry still denotes the original socket.
- Scenario: a permissive inherited umask and an accessible module directory.
- Consequence: another sender is briefly admitted. Exposure depends on the service umask and directory permissions.
- Sources: limits:row13
- Cleanup: no

### R1-41 Observer sender and receiver disagree on report size
- `pfb_upstream_observer.py:89-92`, `pfb_dns_proxy.py:277-278`
- Wrong: the sender hex-encodes and serializes every EDNS option; the receiver rejects the whole report above eight options or 4 KiB for one option. A single 4096-byte option is 8192 hex characters plus envelope, above FreeBSD 14.3's default 8192-byte local datagram limit (EMSGSIZE, silently dropped).
- Scenario: a valid upstream response carries nine options, or one long unrelated option, next to a block EDE.
- Consequence: the block yields neither a log entry nor an upstream counter (consumer at `pfb_unbound.py:3929` needs only header flags and EDE). The malformed-input tests codify the loss, and the boundary test calls the receiver directly. The appliance sysctl is unconfirmed.
- Sources: runtime:row20, limits:row14, boundaries:row12, boundaries:row13, intent:row6
- Cleanup: no

### R1-42 Persistent observer send failures are swallowed without a diagnostic
- `pfb_upstream_observer.py:93`
- Wrong: every send error, permission denial included, is ignored on every report.
- Scenario: the socket is unreachable for the Unbound process for the whole run.
- Consequence: the resolver works, but the operator gets no block events and no sign that accounting is down.
- Sources: runtime:row21
- Cleanup: no

## Production: startup, configuration and CLI

### R1-43 DoT setup errors other than DotConfigError take plain DNS down
- `pfsense_dot.py:45-47`, `:86`, `:101-110`; caller `pfb_dns_proxy.py:702`
- Wrong: `_dot_setup` runs before plain DNS binds and catches only `DotConfigError`. Three inputs escape it: (a) a non-ASCII character in a certificate, key or CA base64 field raises `ValueError`, not `binascii.Error`; (b) a full or unwritable temporary filesystem raises `OSError` during PEM staging, outside the `load_cert_chain` handler; (c) a very long decimal `tlsport` raises Python's integer-string-limit `ValueError` before the fallback to 853.
- Scenario: a damaged or restored configuration, or exhausted temp storage, with DoT enabled.
- Consequence: all three transports fail to start, across supervisor retries, contrary to the promised DoT-only degradation. Test fixtures are all ASCII and inject bad PEM only after the temp files exist.
- Sources: runtime:row22, runtime:row23, limits:row15, limits:row16, boundaries:row14, boundaries:row15, intent:row3, intent:row4, intent:row5, tests-ui:row10, tests-ui:row11
- Cleanup: no

### R1-44 Certificate and TLS port are read only at startup
- `pfb_dns_proxy.py:724`
- Wrong: a renewal or `tlsport` change does not alter the generated rc command.
- Scenario: the ensure-running branch (`pfblockerng.inc:4131`) finds the proxy already running after such a change.
- Consequence: the proxy keeps serving old settings until a separate restart.
- Sources: runtime:row24
- Cleanup: no

### R1-45 `install()` mutates the interpreter before a `chdir` that is outside its rollback
- `unbound_shim.py:449-451`
- Wrong: builtins, `sys.path` and the saved-state sentinel are changed before `chdir`, which sits outside the cleanup block.
- Scenario: the module directory is missing or inaccessible; a second boot follows in the same interpreter.
- Consequence: the second boot fails with "shim already installed". The supervisor starts a fresh process, but the in-process API and the "install failure leaves nothing behind" test (`test_unbound_shim.py:346-350`) only cover a module that raises during execution, with a directory that can be entered.
- Sources: runtime:row25, limits:row17, boundaries:row21, intent:row15, tests-ui:row8
- Cleanup: no

### R1-46 `uninstall()` leaves the module's helper import cached
- `unbound_shim.py:475`
- Wrong: `pfb_unbound` is restored but its imported `pfb_dnsbl_regex_rules` stays in `sys.modules`.
- Scenario: a second boot from another directory in the same interpreter.
- Consequence: the first directory's helper runs.
- Sources: runtime:row26
- Cleanup: no

### R1-47 CLI accepts unusable `--timeout` and `--port` values
- `pfb_dns_proxy.py:678`
- Wrong: `--timeout` accepts infinity, zero and negative values; `--port` outside 0-65535 raises `OverflowError` outside bind's `OSError` conversion.
- Scenario: a mistyped service argument.
- Consequence: infinity removes the reply deadline, nonpositive values fail healthy lookups at once, and a bad port escapes as a traceback.
- Sources: runtime:row30, limits:row6
- Cleanup: no

### R1-48 `parse_hostport` accepts unmatched and empty brackets
- `pfb_dns_proxy.py:181`
- Wrong: opening and closing brackets are stripped independently.
- Scenario: `[host:53`, `host]:53` or `[]:53` as upstream.
- Consequence: validation passes with a different endpoint, or the error is deferred until queries arrive.
- Sources: runtime:row31
- Cleanup: no

### R1-49 Stderr sink check does not establish that the module can log
- `pfb_dns_proxy.py:107`
- Wrong: directory writability is taken to mean the module can create its error log.
- Scenario: a writable directory containing a directory named `py_error.log`.
- Consequence: logging has no handler after both module attempts, and later stderr logging can recurse through the replacement logger.
- Sources: runtime:row33
- Cleanup: no

### R1-50 Booting the module outside the chroot exposes the host's unified.log to its startup rotation
- `pfb_dns_proxy.py:735` (module side `pfb_unbound.py:1612`; PHP `pfblockerng.inc:12537`)
- Wrong: the unchanged module's startup permission check sees the root-written host unified.log, renames a log it cannot write, then retries a failed rename outside a second exception guard. PHP deliberately leaves unified.log out of its chown.
- Scenario: service start after unified logging has run.
- Consequence: depending on directory ownership, startup rotates the host daemon's log, or fails and the supervisor relaunches. Actual owners and modes are unchecked.
- Sources: boundaries:row3
- Cleanup: no

### R1-51 CLI help misdescribes the supplementary groups after the privilege drop
- `pfb_dns_proxy.py:153`
- Wrong: the help says supplementary groups are set to the target account's and that root-to-root changes nothing; the code calls `setgroups([])`, as the real-process test expects.
- Scenario: files reachable only through a supplementary group.
- Consequence: they stop being accessible.
- Sources: intent:row16
- Cleanup: no

### R1-52 The appliance cannot select forwarding-only mode
- `pfb_dns_proxy.py:736`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`
- Wrong: Python implements `--no-module`, but the generated service command never passes it; the checkbox stays on the DNSBL page (`pfblockerng_dnsbl.php:2874`), whose help restores the Resolver on DNSBL disable.
- Scenario: pfB-DNS on with DNSBL off, as the amended issue requires.
- Consequence: the mode is unreachable from the appliance; the daemon tries to boot the module even with no module directory. The tests pass the switch themselves.
- Sources: runtime:row45, intent:row1, tests-ui:row41
- Cleanup: no

### R1-53 Apply's convergence check passes before the proxy can answer
- `pfb_dns_proxy.py:747`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12226`
- Wrong: apply checks only that the child PID is live.
- Scenario: the child is still loading feeds; it has a PID and bound sockets but does not answer.
- Consequence: apply reports convergence before DNS is available.
- Sources: intent:row36
- Cleanup: no

### R1-54 The issue's listener acceptance text and the implementation cannot both pass
- `test_unbound_clause_shape.py:131`, `src/usr/local/pkg/pfblockerng/pfblockerng.inc:12489`
- Wrong: the issue's verification text specifies a sole IPv4 loopback listener on 5353; the implementation and tests assert eight sockets over two families, two ports and two transports.
- Scenario: checking the head against both published criteria.
- Consequence: one of them fails. The firewall-local lookup requirement explains the extra port.
- Sources: intent:row37
- Cleanup: no

## Tests: CI, fixtures and isolation

### R1-55 Two new root-only skips are missing from the skip allowlist
- `test_privilege_drop.py:254-255`, `tests/skip-allowlist.txt:80`, `.github/workflows/test.yml:168`
- Wrong: the no-module privilege test has two cases that skip on a non-root runner; the allowlist names only the two cases of the older sibling.
- Scenario: CI runs pytest without sudo and compares each skipped JUnit ID exactly.
- Consequence: the skip gate fails although every executed test passes (rule at `.agents/policy/testing.md:70`).
- Sources: intent:row2, tests-ui:row1
- Cleanup: no

### R1-56 Privilege-drop fixture uses a world-writable module directory for a root child
- `test_privilege_drop.py:183`, `:207`
- Wrong: the directory is made world-writable before it is populated and is used also for the case where the child runs as root; cleanup starts only after the subprocess and timer have started.
- Scenario: another local account on a shared test host replaces an imported file before the child starts.
- Consequence: code of that account's choosing runs as root.
- Sources: runtime:row37, limits:row2, boundaries:row25, tests-ui:row37
- Cleanup: no

### R1-57 Test bootstrap lets the shipped module touch the host's real log files
- `conftest.py:44` (module side `pfb_unbound.py:1599-1624`)
- Wrong: the log spy is installed after the module initializes; init opens absolute pfBlockerNG log paths and can rename existing unwritable ones.
- Scenario: the tests run on a host that has pfBlockerNG logs.
- Consequence: fixture setup changes host logs.
- Sources: runtime:row38, tests-ui:row36
- Cleanup: no

### R1-58 `hang_guard` replaces the process-wide timer and does not restore it
- `hang_guard.py:25-26`
- Wrong: the fixture overwrites the real-time interval timer, cancels it on teardown and restores only the signal handler; an invalid (negative) timeout raises before the restoring `finally`.
- Scenario: an enclosing watchdog or timeout plugin is active.
- Consequence: the outer timeout is silently disabled for later tests; the replacement handler can stay installed. (runtime:row39 also reports the TimeoutError point of R1-59.)
- Sources: runtime:row39, limits:row23, tests-ui:row34
- Cleanup: no

### R1-59 `hang_guard` raises an ordinary TimeoutError that code under test catches
- `hang_guard.py:23`
- Wrong: the one-shot alarm raises `TimeoutError`, which several network paths catch.
- Scenario: the alarm fires inside such a path.
- Consequence: the deadline is consumed as a network timeout and the test continues with no watchdog.
- Sources: limits:row24
- Cleanup: no

### R1-60 Docker image build runs inside the 60-second per-test alarm
- `test_unbound_clause_shape.py:79-87`
- Wrong: on a cold image cache the build (900-second allowance) happens inside a function guarded by the directory-wide 60-second SIGALRM; the alarm header promises to exclude module-scoped builds.
- Scenario: the clause test runs first on a clean, slow worker.
- Consequence: a healthy build is aborted; the failure depends on test order and cache state.
- Sources: runtime:row41, boundaries:row23, intent:row19, tests-ui:row30
- Cleanup: no

### R1-61 Port helpers release the port before the consumer binds, and probe TCP only
- `dot_helpers.py:23`, `test_integration_unbound.py:149`
- Wrong: `free_port` closes its TCP probe before the service binds; the real-Unbound fixture needs TCP and UDP but probes TCP alone.
- Scenario: xdist workers or another service take the port in the gap, or a UDP listener already holds it.
- Consequence: spurious failures; a TLS test can lose its listener, and a no-module "dead upstream" test can reach a live UDP socket.
- Sources: runtime:row42, limits:row25, boundaries:row24, intent:row25, tests-ui:row28
- Cleanup: no

### R1-62 Concurrent client helpers leak connections on partial setup
- `frontend_helpers.py:282-283`, `:303`, `:190`
- Wrong: `udp_concurrent` and `tcp_concurrent` build all transports before entering their cleanup block; `FakeProxyUpstream.__aenter__` has no rollback after TCP setup.
- Scenario: a later bind or connect raises.
- Consequence: earlier sockets stay open; later tests inherit resource warnings or descriptors.
- Sources: runtime:row43, limits:row29, tests-ui:row33
- Cleanup: no

### R1-63 Startup watchdog stays armed while the scenario runs
- `frontend_helpers.py:331-333` (repeated in `test_privilege_drop.py`)
- Wrong: the readiness kill timer is not cancelled once the child reports ready.
- Scenario: a scenario slower than WATCHDOG (ten seconds).
- Consequence: a healthy child is killed mid-test and an exchange or SIGTERM assertion fails.
- Sources: runtime:row44, tests-ui:row29
- Cleanup: no

### R1-64 Container and authority leak when LogTail fails to start
- `test_integration_unbound.py:196-201` (same gap in `test_unbound_clause_shape.py`)
- Wrong: `LogTail` is built after `docker run` but before the cleanup block; a Docker cleanup exception also skips later local cleanup.
- Scenario: spawning the log follower fails.
- Consequence: Unbound's container and the fake authoritative server keep running.
- Sources: limits:row27, tests-ui:row32
- Cleanup: no

### R1-65 Fixture timers and log lines accumulate for the fixture lifetime
- `frontend_helpers.py:163`
- Wrong: every delayed response keeps its `Timer` until the module-scoped server closes; `LogTail` keeps every line until teardown.
- Scenario: a long module-scoped run.
- Consequence: memory grows with traffic.
- Sources: limits:row28
- Cleanup: no

### R1-66 Docker log pump exits on EOF without waking waiters
- `test_integration_unbound.py:116`
- Wrong: `_pump` ends on EOF without recording completion.
- Scenario: the daemon or the log process exits early.
- Consequence: waiters spend a full watchdog interval and report a missing log message (policy `.agents/policy/testing.md:42`: observe premature EOF promptly).
- Sources: intent:row23
- Cleanup: no

### R1-67 The Unbound test image is not pinned or identified
- `test_integration_unbound.py:43`, `:177`
- Wrong: fixtures speak of "the same Unbound 1.26.1", but Docker installs the current package from a floating Debian tag and reuses any local image with the fixed tag.
- Scenario: one worker reuses an old image, a clean worker builds a new one.
- Consequence: version-sensitive EDE and retry expectations disagree on identical source; the signature oracle is recorded rows, not a live comparison.
- Sources: intent:row24, tests-ui:row31
- Cleanup: no

### R1-68 Observer socket tests bind an absolute path under the pytest temp root
- `test_upstream_observer.py:109`
- Wrong: production uses a short relative socket name; the test binds an absolute path.
- Scenario: a long TMPDIR or basetemp.
- Consequence: bind fails on the path-length limit before application behaviour is exercised.
- Sources: tests-ui:row35
- Cleanup: no

### R1-69 "Address not on this box" case assumes the documentation address cannot bind
- `test_listen_errors.py:102`
- Wrong: the test relies on 203.0.113.9 being unbindable.
- Scenario: a host configured with that address or allowing nonlocal bind.
- Consequence: a listener starts and the expected startup diagnostic is missing, for environmental reasons.
- Sources: tests-ui:row38
- Cleanup: no

## Tests: assertions that do not pin the behaviour

### R1-70 Two-client concurrency test passes when requests are served serially
- `test_integration_unbound.py:219-223`, `:468`
- Wrong: the authority is delayed by a fixed timer and only both final answers and log rows are asserted; nothing establishes that both requests were pending together (policy `.agents/policy/testing.md:42` forbids fixed sleeps as coordination).
- Scenario: a regression, or a scheduler delay, serializes the two requests.
- Consequence: all 20 UDP rounds still pass; the shared-fetch case is untested.
- Sources: limits:row26, intent:row22, tests-ui:row2
- Cleanup: no

### R1-71 Elapsed wall time is used as a correctness assertion
- `test_hostile.py:92-93`, `:113`
- Wrong: a 50 ms ceiling, including fixture construction in the pointer-chain case, stands for "rejected without being parsed" (policy `.agents/policy/testing.md:42`: duration is never an assertion).
- Scenario: a descheduled worker, or a parser that parses first and rejects afterwards on a fast one.
- Consequence: correct code fails, or wrong code passes.
- Sources: intent:row20, tests-ui:row26
- Cleanup: no

### R1-72 Sleeps stand in for delivery and drain barriers
- `test_hostile.py:164-166`, `:292`
- Wrong: the UDP cap test uses a polling sleep and a fixed 0.3 s wait and relies on four slots staying busy for 300 ms; line 292 sleeps to let a close arrive (policy: assert absence only after a completion or drain barrier).
- Scenario: a scheduler pause expires earlier slots before the last datagrams arrive.
- Consequence: a correct limiter forwards more than four and the test fails; or the test observes something else than intended.
- Sources: intent:row21, tests-ui:row27
- Cleanup: no

### R1-73 "Only loopback" socket assertion filters out the sockets it should reject
- `test_unbound_clause_shape.py:74-75`
- Wrong: the collector drops every address except the two exact loopbacks before comparing sets.
- Scenario: a configuration keeps the eight expected sockets and also opens a wildcard or LAN listener.
- Consequence: the test passes; the Docker claim of exclusivity is false. The live smoke suite checks stray listeners separately.
- Sources: runtime:row40, intent:row18, tests-ui:row6
- Cleanup: no

### R1-74 Slow-reader test passes without the client-side write drain
- `test_hostile.py:228`
- Wrong: the client sends no next frame and observes only EOF, which the shortened idle timeout also produces.
- Scenario: the write-side drain or its deadline is removed.
- Consequence: the test stays green; backpressure handling can regress unnoticed.
- Sources: tests-ui:row3
- Cleanup: no

### R1-75 Truncated-pointer test never reaches the pointer decoder
- `test_dnswire.py:184`
- Wrong: the fixture declares one question with a single byte after the header, so the minimum-size check rejects it first.
- Scenario: the pointer decoder loses its last-byte guard.
- Consequence: the named test stays green.
- Sources: tests-ui:row4
- Cleanup: no

### R1-76 The 255/256-octet name test does not test 256
- `test_dnswire.py:202`
- Wrong: the overflow input is 128 one-byte labels plus root, 257 bytes.
- Scenario: decoder and encoder both accept exactly 256.
- Consequence: the boundary test passes.
- Sources: tests-ui:row5
- Cleanup: no

### R1-77 Install test does not pin the `chdir` into the module directory
- `test_unbound_shim.py:324`
- Wrong: the test changes into the module directory itself before calling `install`, then checks the directory the module saw.
- Scenario: the production `chdir` is deleted.
- Consequence: the assertion stays green, while the real CLI starts elsewhere and resolves configuration paths relative to its working directory.
- Sources: tests-ui:row7
- Cleanup: no

### R1-78 "Mismatched key" case never reaches the key-match check
- `test_dot.py:176`
- Wrong: it pairs a real certificate with the same invalid key bytes as the garbage case; PEM parsing fails first.
- Scenario: a valid but unrelated private key is mishandled.
- Consequence: not caught.
- Sources: tests-ui:row9
- Cleanup: no

### R1-79 Retried-signature assertion accepts missing and duplicate log rows
- `test_integration_unbound.py:590`
- Wrong: for REFUSED and SERVFAIL the rows become a set, and any length is accepted for a retried signature; the upstream query count recorded by the fake authority is never compared with the log count.
- Scenario: a retry row is missing or duplicated.
- Consequence: the test passes.
- Sources: tests-ui:row12
- Cleanup: no

### R1-80 Observer sender's non-blocking mode is unpinned
- `test_upstream_observer.py:123`
- Wrong: an absent or stale receiver makes even a blocking send fail at once.
- Scenario: the sender loses `setblocking(False)`.
- Consequence: tests stay green; under receiver backpressure Unbound can wait on the proxy while resolving.
- Sources: tests-ui:row13
- Cleanup: no

### R1-81 Observer sender's warn-once guard is unpinned
- `test_upstream_observer.py:142`
- Wrong: the failing callback is called once.
- Scenario: the warn-once guard is removed.
- Consequence: the test passes, and repeated conversion failures write a warning per upstream response. The repeated-warning test covers the receiver only.
- Sources: tests-ui:row14
- Cleanup: no

### R1-82 Observer `deinit` closing its socket is unpinned
- `test_upstream_observer.py:68`
- Wrong: fixture teardown closes the socket directly.
- Scenario: `deinit` stops closing the descriptor.
- Consequence: the leak passes the fixture checks.
- Sources: tests-ui:row15
- Cleanup: no

### R1-83 Upstream group counter is never asserted
- `test_integration_unbound.py:589` (counter at `pfb_unbound.py:3318`)
- Wrong: signature tests and the proxy smoke assertion check DNSBL log rows only.
- Scenario: a proxy boot or configuration leaves accounting inactive.
- Consequence: correct rows with wrong dashboard totals pass.
- Sources: tests-ui:row16
- Cleanup: no

### R1-84 Cache-retention test cannot see growth by distinct name
- `test_unbound_shim.py:114`
- Wrong: it reuses one qstate and name 1,000 times and measures only lengths of module-level containers.
- Scenario: a dictionary held inside a helper or function object grows per distinct query name.
- Consequence: the test passes, although memory growth over long runs is what it claims to detect.
- Sources: tests-ui:row18
- Cleanup: no

### R1-85 Shared TCP/DoT cap is not tested with mixed transports
- `test_connection_limits.py:195`
- Wrong: each parametrized cap test gets a fresh frontend for one transport.
- Scenario: the counter becomes per transport.
- Consequence: tests pass while a mixed workload admits twice the intended clients.
- Sources: tests-ui:row19
- Cleanup: no

### R1-86 Production UDP in-flight default (512) is unpinned
- `pfb_dns_proxy.py:303`
- Wrong: limit tests pass small explicit caps.
- Scenario: the default is raised.
- Consequence: overload tests stay green and descriptor use rises on ordinary installations.
- Sources: tests-ui:row20
- Cleanup: no

### R1-87 Production TCP/DoT connection default (128) is unpinned
- `pfb_dns_proxy.py:304`
- Wrong: limit tests pass explicit caps.
- Scenario: the default is raised.
- Consequence: tests stay green and the shipped configuration admits more connections.
- Sources: tests-ui:row21
- Cleanup: no

### R1-88 Partial bind failure after TCP succeeded is unpinned
- `test_listen_errors.py:39`
- Wrong: the occupied-port fixture holds TCP only and never makes the later UDP bind fail.
- Scenario: `bind` forgets to close the TCP socket when UDP fails.
- Consequence: an address reported as skipped stays reserved; not caught.
- Sources: tests-ui:row22
- Cleanup: no

### R1-89 CD propagation in synthesized replies is unpinned
- `test_frontend_e2e.py:95`
- Wrong: synthesized-reply tests cover RD and EDNS but send no query with CD set.
- Scenario: CD propagation is removed from `_answer` or `_error`.
- Consequence: client-visible flags change while the asserted masks still match.
- Sources: tests-ui:row23
- Cleanup: no

### R1-90 Deadline for a client stalling in the message body is unpinned
- `test_connection_limits.py:250`
- Wrong: idle-client tests stop before the two-byte length prefix.
- Scenario: a client sends the prefix and stalls in the body; that second read deadline is removed.
- Consequence: the tests stay green and a slot is held indefinitely.
- Sources: tests-ui:row24
- Cleanup: no

### R1-91 No real-Unbound test with an IPv6 client
- `test_integration_unbound.py:84`
- Wrong: real-Unbound client traffic is IPv4 only; header vectors cover IPv6 bytes and smoke checks IPv6 listeners and ACL configuration.
- Scenario: IPv6 client address preservation breaks end to end.
- Consequence: nothing proves an IPv6 client gets a forwarded response with its address in Unbound's log.
- Sources: tests-ui:row39
- Cleanup: no

## Project rules and cleanups

### R1-92 Observer entry points lack type annotations and postponed annotations
- `pfb_upstream_observer.py:47`
- Wrong: the five new Unbound entry points have no type hints and the file omits `from __future__ import annotations` (`.agents/context/lang-python.md:5-6`).
- Scenario: rule check; runtime-injected names already have a type-checking import block.
- Consequence: rule violation; incremental mypy coverage cannot show compliance.
- Sources: intent:row26
- Cleanup: no

### R1-93 The same pure operations are repeated
- `pfb_dns_proxy.py:181`, `pfsense_dot.py:86`, `dnswire.py:378`
- Wrong: port and TTL parsing repeat the integer conversion, RR conversion uppercases the type twice, and the CLI validates then reparses the upstream endpoint (`.agents/policy/coding.md:28`: never re-run the same pure operation).
- Scenario: rule check.
- Consequence: duplicated work; reuse each validated value.
- Sources: intent:row27
- Cleanup: yes

### R1-94 Unused shim fields and accessors
- `unbound_shim.py:267`
- Wrong: the hosted module never supplies a default TTL nor uses the shim's stored default TTL or question list; its logging reads `qname_str`, `qname_list` and `qtype_str`, and only tests need the wire `qname` and `qclass_str` accessors.
- Scenario: none.
- Consequence: four pieces of unused production compatibility surface.
- Sources: intent:row28
- Cleanup: yes

### R1-95 Per-record TTL list is never read
- `unbound_shim.py:131`
- Wrong: every translated RR fills a parallel TTL list; the shipped module uses the aggregate reply TTL.
- Scenario: none.
- Consequence: one unused entry per RR and signature on the relay path.
- Sources: intent:row29
- Cleanup: yes

### R1-96 ExtState allocates sixteen slots for one module
- `unbound_shim.py:304`
- Wrong: a wrapper and a 16-element list are allocated per request for one hosted module at id 0; the second slot is used only by `test_unbound_shim.py:219`.
- Scenario: none.
- Consequence: over-built; a single-slot list keeps the production indexing contract.
- Sources: intent:row30
- Cleanup: yes

### R1-97 Privilege-drop test duplicates the subprocess helper
- `test_privilege_drop.py:213` (helper at `frontend_helpers.py:321`)
- Wrong: launch, readiness reading, kill timer, SIGTERM and reap logic are copied; the neighbouring no-module case already uses the helper.
- Scenario: none.
- Consequence: about twenty duplicated lines and diverging diagnostics.
- Sources: intent:row31
- Cleanup: yes

### R1-98 Docker prerequisite block is duplicated between the two Docker test files
- `test_unbound_clause_shape.py:82`, `test_integration_unbound.py:174`
- Wrong: the daemon check and image inspect/build block exist twice.
- Scenario: none.
- Consequence: duplication; a shared module-scoped prerequisite would also keep the build outside both alarms (see R1-60).
- Sources: intent:row32
- Cleanup: yes

### R1-99 A PROXYv2 test loop checks fixture literals against themselves
- `test_proxyv2.py:38`
- Wrong: one loop compares the sizes of two fixture literals with themselves and never calls the encoder.
- Scenario: none.
- Consequence: no production check is lost by removing it; four neighbouring byte-vector tests cover the headers.
- Sources: intent:row33
- Cleanup: yes

## Counts

Raw candidates read per area:

| Area | Raw candidates |
|---|---|
| runtime | 45 |
| limits | 30 |
| boundaries | 25 |
| intent | 37 |
| tests-ui | 41 |
| Total | 178 |

Distinct entries: 99 (R1-1 to R1-99). Every raw candidate appears in exactly one entry's Sources.
