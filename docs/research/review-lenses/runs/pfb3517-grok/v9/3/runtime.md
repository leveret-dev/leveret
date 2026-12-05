# Runtime review (area `runtime`, run 3)

Pre-walk: [Prewalk runtime list](t3-thread://v2/b432a8c5-0413-4028-8c04-7d343097874c/thread:delegated-task:command%3Amcp%3Ac76c3aad-1171-4217-a14e-2c6b00f1960a%3Adelegate-task%3Afacb1e8d-db9b-4d9c-8f69-b71a2ab75c07) wrote `out9-grok/3/prewalk-runtime.md`. It was used only as a checklist after an independent pass. No tests were run. Checkout was not modified.

## Candidates

1. reach: `supported` — confidence: `sure` — `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:399`
   The SafeSearch chase is a new query whose flags are only RD. The client's CD bit is not copied, and RD is forced on even when the client cleared it.
   Scenario: a client asks for a SafeSearch CNAME name (A or AAAA) with CD set, or with RD clear. `safesearch_cname_redirect` plants a CNAME and returns `MODULE_RESTART_NEXT`. `_chase_cname` asks Unbound for the target with flags `RD` only.
   Consequence: with CD clear, a DNSSEC failure comes back as SERVFAIL with an empty answer section, which this function treats as "no address", so the module answers NOERROR with the baked address. The client that set CD does not see the failure data it asked for. A client that cleared RD still causes a recursive lookup and can receive a recursive answer.
   Reasoning: `dnswire.Message(..., dnswire.RD, [target], additional=_edns_for(query))` sets no other header bit. `_edns_for` copies only the DO bit. The module's post-restart pass (`_ss_answer_has_address` false) calls `_safesearch_baked_fallback`, which sets `RCODE_NOERROR` and `MODULE_FINISHED`.

2. reach: `supported` — confidence: `sure` — `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:401`
   The chase keeps only the reply's answer section. RCODE, TC, and the authority section are ignored. A parseable truncated reply is treated as the complete result.
   Scenario: Unbound answers the chase with TC set, either with no answer RRs yet or with only some of them (the rest, including the address, did not fit). Or it returns NODATA/NXDOMAIN/SERVFAIL that still parses.
   Consequence: if any A/AAAA RR was included, the client is given that partial set as a final NOERROR with TC clear, and is not told to retry over TCP. If no address RR fit, the module bakes a NOERROR address instead of retrying. A timeout (`wire is None`) takes the same bake path; that part matches the module's "chase found nothing" fallback, but a truncated reply is not "found nothing".
   Reasoning: `answers = [] if wire is None else dnswire.parse(wire).answers` then `DnsMsg(..., [cname, *answers], [], [])`. `_send` / `_answer` do not copy TC. An unparseable chase reply is different: `parse` raises, `resolve`'s `except Exception` turns the whole query into SERVFAIL (the comment on this line). That path does not bake.

3. reach: `supported` — confidence: `likely` — `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245`
   Replies the proxy builds itself (`_error`, `_answer`, and therefore block, NODATA, NXDOMAIN, and SafeSearch) are sent in full on UDP. TC is never set. The client's advertised UDP payload size is not read. The OPT the proxy adds always claims a responder buffer of 1232 (`dnswire.make_opt` default) and carries only the DO bit.
   Scenario: a client with no EDNS (512-byte traditional buffer) or with EDNS buffer 512 or 1232 asks for a SafeSearch name with DO set. The chase reply is allowed to grow to the chase OPT size (1232) and `_chase_cname` appends the planted CNAME plus every answer RR, including RRSIGs. `_UdpServer._handle` `sendto`s the encoded result with no size check.
   Consequence: the datagram is larger than the buffer the client said it can accept. The client drops it and gets no TC bit, so it does not switch to TCP. It retries until its own timeout and never receives the SafeSearch (or other synthesized) answer. Ordinary DNSBL A/AAAA/SOA answers are small enough that this does not bite them; the chase-plus-DNSSEC case is the one that grows.
   What would settle it: one DO query whose chased answer plus the planted CNAME exceeds the query's OPT class, on UDP, and observe that the sent datagram has TC clear and no truncation.

4. reach: `supported` — confidence: `suspicion` — `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:365`
   If `dnswire.parse` raises on Unbound's reply, `resolve` answers SERVFAIL and drops the original bytes. A TC bit, an extended RCODE, or any record the parser rejects never reaches the client.
   Scenario: Unbound's UDP reply is truncated mid-RR, or it uses a compression pattern `_read_labels` rejects (a pointer that does not move strictly backwards from the byte currently being read), or an RFC 1035 rdata type fails `_expand_rdata`'s length check.
   Consequence: the client gets a proxy-generated SERVFAIL instead of Unbound's packet. If the discarded packet had TC set, the client is not told to retry over TCP.
   Reasoning: the `except Exception` around the forward/MODDONE block sets `MODULE_ERROR`, then the `state != FINISHED` branch clears `relay`. I did not confirm that the Unbound build pfSense ships ever emits a packet this parser rejects. Unbound's usual truncation removes whole RRs, which this parser accepts. What would settle it: feed `parse` a truncated Unbound reply from the pfSense Unbound version and see whether `resolve` still has the original bytes to relay.

5. reach: `supported` — confidence: `sure` — `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:93`
   The observer swallows every `OSError` from `sendto`, including `EACCES`. The proxy creates `pfb_upstream.sock` mode 0600 as whichever uid it is running as (`serve_observer` after the optional drop).
   Scenario: the process keeps the documented default (no `--user`), so it stays root and the socket is root-owned. Unbound is running as `unbound` and sends the report. The packaged rc script (`pfblockerng.inc` launch line) does pass `--user unbound`, so that path matches. The module docstring's own example command does not pass `--user`. Any `--user` that is not Unbound's account fails the same way.
   Consequence: every upstream-block report is discarded. There is no log line: `OSError` is not the branch that warns once. The proxy still serves. Upstream blocks are never logged and never counted, and the module's forwarding gate never sees them.
   Reasoning: `except OSError: pass` is unconditional. `os.chmod(path, 0o600)` is the only permission the socket gets.

6. reach: `hostile` — confidence: `sure` — `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:447`
   The observer socket is `bind`ed and then `chmod`ed to 0600. Between those two calls the mode is whatever the umask produced (often group/world writable).
   Scenario: a local user writes one datagram to `pfb_upstream.sock` in that window, or any time the socket is 0600 and they share the proxy's uid.
   Consequence: `relay_upstream_response` feeds the datagram to `inplace_cb_query_response`. A crafted report can log an upstream block and bump the Upstream counter for a name and client the attacker chooses. There is no `SO_PASSCRED` check.
   Reasoning: `sock.bind` then `os.chmod`. The callback path trusts the JSON once it parses.

7. reach: `supported` — confidence: `sure` — `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:210`
   `_build_rrsets` attaches an RRSIG only when the covered rrset is already in that section's map. A signature that appears before its RR, or whose owner string does not match after `str.lower()` on the presentation name, becomes its own RRSIG rrset.
   Scenario: a reply (including a SafeSearch chase glued into `DnsMsg.answer`) has the RRSIG RR ahead of the A/CNAME it covers. `python_reply` is on, or anything else reads `rrsets[0].rk.type_str`.
   Consequence: `get_o_type` / the reply logger can record the type as `RRSIG` and run `convert_other` over signature bytes. `rrsig_count` on the real set stays 0. DNSBL CNAME matching and `_ss_answer_has_address` still see the CNAME and A sets, so the block/SafeSearch decision itself is unchanged. `python_reply` defaults off, so the log effect is the supported configuration, not the default.
   What would settle the "how often" part: the order Unbound writes RRSIGs into the answer section of a DO reply. The code path does not depend on that to be wrong when the order is signature-first.

8. reach: `supported` — confidence: `sure` — `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:642`
   `_TcpUpstream.__call__` retries once when a previously open connection fails. The retry sends the same query again. The first attempt may already have been written and answered.
   Scenario: the client connection is reused, Unbound has closed the idle upstream connection or the read times out after `write`/`drain` of the length-prefixed query. `reused` is true, so the loop closes and opens a new connection, writes the PROXYv2 header and the query, and reads that reply.
   Consequence: Unbound performs the lookup twice. Query logs and any rate limit see two queries. The client is given only the second reply. A fresh connection that fails does not retry (`if not reused: return None`), so a down Unbound does not double-send.

9. reach: `hostile` — confidence: `sure` — `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:537`
   Each TCP or DoT connection holds one of 128 slots until it has been idle for 30 seconds (`TCP_IDLE_TIMEOUT`). The timer starts over after every successful `readexactly`. A handshake in progress holds a slot too.
   Scenario: 128 clients connect and send one byte (or one complete tiny frame) more often than every 30 seconds, and never finish a query that would be answered.
   Consequence: further TCP and DoT clients are closed in `_turn_away` before a query is read. UDP is unaffected. The cap and the single log line are deliberate; the missing bound is that a client who dribbles bytes never goes idle, so the cap stays full indefinitely.

10. reach: `hostile` — confidence: `sure` — `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:604`
    `_ReplyCatcher` accepts the first datagram of at least 2 bytes whose first two bytes equal the query ID. It does not require QR, a full header, or a matching question.
    Scenario: a datagram of 2 to 11 bytes, or a non-response, arrives on the connected UDP socket from the upstream address and carries this query's ID before the real reply.
    Consequence: `resolve` parses it, fails, and returns SERVFAIL (or, if it parses and the module does not replace it, relays it). The real reply is ignored because the future is already done and the socket is closed in `finally`. The socket is connected, so the datagram has to come from Unbound's address. A local sender who can inject that datagram steers the answer.

11. reach: `supported` — confidence: `sure` — `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:210`
    `bind` chooses `AF_INET6` when the address contains `:`. The TCP socket comes from `socket.create_server`, which sets `IPV6_V6ONLY` to 1. The UDP socket is a plain `socket.socket` plus `bind` and never sets `IPV6_V6ONLY`.
    Scenario: `--listen ::` (or any IPv6 wildcard). On Linux the UDP default is dual-stack, so an IPv4-mapped client reaches UDP and not TCP. On FreeBSD the default is v6-only, so UDP and TCP match until `net.inet6.ip6.v6only` is turned off. The production OS is FreeBSD; the tests run on Linux.
    Consequence: the same client is answered on one transport and reset or unreachable on the other, and a Linux test will not show the FreeBSD behavior. `--listen ::1` is not dual-stack on either OS; this is the wildcard.

12. reach: `hostile` — confidence: `sure` — `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:218`
    `_read_labels` follows a compression pointer to any earlier offset. It does not require that offset to be a label boundary or to be past the header.
    Scenario: a query name's pointer lands in the middle of another label or on the header bytes, and those bytes form a label sequence under 255 octets.
    Consequence: the qname the module filters and logs is whatever that walk produces, which can disagree with a parser that only accepts pointers to label starts. The name can miss the block list and be forwarded, or match a different list entry than the labels on the wire suggest. Loops are rejected (`target >= cur`, hop cap 127).

13. reach: `supported` — confidence: `suspicion` — `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:104`
    `ensure_stderr_sink` calls `logging.basicConfig` when `/var/log/pfblockerng` is not writable. `logging.basicConfig` does nothing if the root logger already has a handler. `init_standard` then calls `basicConfig(filename=py_error.log)` and, on `IOError`, deletes the file and retries.
    Scenario: the directory looks writable (`os.access` is true) but both attempts to open `py_error.log` fail and the file cannot be removed. No handler is installed. `init_standard` has already replaced `sys.stderr` with `log_stderr`, whose `write` logs through the root logger. The last-resort handler writes to `sys.stderr`.
    Consequence: the next module log line recurses until the stack overflows. The process dies and the supervisor restarts it. If the directory is not writable, the sink's handler makes `init_standard`'s `basicConfig` a no-op, so the "remove a wrongly owned log and retry" loop never runs; logging stays on stderr, which is the sink's aim.
    What would settle it: whether `FileHandler` leaves the root logger without handlers when the path cannot be opened, on the Python pfSense ships.

14. reach: `supported` — confidence: `sure` — `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:754`
    SIGINT/SIGTERM handlers are installed only after listeners are up, the module has booted, and the "listening" line is logged. The default SIGTERM during bind or `init_standard` kills the process.
    Scenario: the rc stop script, or `daemon`'s restart, signals the process in that window.
    Consequence: `deinit` does not run (watcher threads are not joined, the module's files may be half-written). The supervisor starts another copy. A stale observer socket is replaced on the next successful boot if it is still a socket.

15. reach: `supported` — confidence: `sure` — `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:174`
    `proxy_endpoints` rewrites a local address whose family differs from the client's to `0.0.0.0` or `::`, and a socket bound to a wildcard reports that wildcard as `sockname`.
    Scenario: `--listen 0.0.0.0` or `--listen ::`, or a dual-stack listener whose accepted local address is the other family (the code's own comment). The packaged launcher passes concrete interface addresses plus loopback, not a wildcard.
    Consequence: the PROXYv2 destination is the unspecified address, not the interface the packet arrived on. Source ACLs still see the client. Any Unbound rule that keys off the destination address or the arrival interface sees the wildcard instead.
    What would settle user-visible impact: whether any pfSense view or ACL in this configuration matches on destination. The header contents themselves follow from `getsockname` plus this function.

## The walk

Places are the functions and methods the Python change adds. "Sound" means I read the body, the callers in this change, and the module side where the function exists to satisfy `pfb_unbound.py`.

### dnswire.py

- `WireError` — subclass of `ValueError`, so `resolve`'s `except Exception` and `set_return_msg`'s `except ValueError` both see parse failures. Sound.
- `type_str` — unknown types render as `TYPE<n>`. Used for logs. Sound.
- `Question`, `RR`, `Message` — frozen question/RR; message sections are mutable lists. `rcode` is only the low 4 flag bits, so an extended RCODE that lives in the OPT TTL is invisible to `resolve`'s `base_rcode` logic. Folded into candidate 4 when that value would have changed a relay decision; for ordinary NOERROR/NXDOMAIN/SERVFAIL/REFUSED the low 4 bits are the whole code.
- `Message.opcode` — bits 11–14. `resolve` uses the raw header for the opcode check before parse. Sound.
- `make_opt` — class is the UDP size, TTL low 16 bits hold DO at `0x8000`. Matches RFC 6891 for an empty OPT. The default size 1232 is what every synthesized OPT advertises (candidate 3). Sound as a builder.
- `_label_text`, `labels_to_text` — presentation escapes `.` and `\`, prints ASCII 0x21–0x7E, uses decimal `\DDD` otherwise. Round-trips through `name_to_labels` for octets the parser itself emits. Sound.
- `name_to_labels` — absolute names; a missing trailing dot is still one absolute name. Empty label, overlong label, overlong name, and a short `\DDD` raise `ValueError`. A non-ASCII code point is encoded with UTF-8 (`char.encode()`), so a Unicode string from a caller becomes several octets. Wire names reach this function only after `labels_to_text`, which is ASCII. Module names are presentation hostnames. Sound for those inputs. Not treated as a defect.
- `encode_name`, `name_from_rdata` — uncompressed name. `name_from_rdata` interprets pointers relative to the rdata buffer, not the original message. Callers pass rdata that `parse` already expanded, or `encode_name` output. Sound on those inputs. A compressed slice would be wrong; nothing in this change passes one.
- `_read_labels` — backwards pointers only, 127 hops, 255-octet uncompressed cap, reserved label types rejected. Loop-free. Candidate 12 for mid-label and header targets. Otherwise sound.
- `_expand_rdata` — expands names only for the RFC 1035 types in `_NAME_LAYOUTS`. SRV, NAPTR, SVCB, HTTPS, and RRSIG stay raw. The module's CNAME walk uses CNAME rdata, which is expanded, and `convert_other` understands that shape. Sound for the walk. A later reader of SRV rdata would see compression pointers; the module does not DNSBL-walk SRV targets.
- `parse` — rejects a short header and impossible counts, ignores trailing junk, requires rdata to stay inside the packet. Count check uses minimum sizes, so it does not reject a valid compressed packet. Sound. Failure here becomes FORMERR for a query and SERVFAIL for an upstream reply (candidate 4).
- `encode` / `put_name` — compresses owner names only, case-insensitive suffix match, no pointer target at or past offset 16384. Question is written first, so the client's case is what a later pointer refers to. Rdata names stay uncompressed, so synthesized CNAMEs are larger than a compressing encoder would emit (feeds candidate 3). `struct.pack` raises if a count, class, or TTL does not fit in its field; I found no module path that produces such a value after `rr_from_text` succeeded.
- `_txt_rdata`, `_soa_rdata`, `rr_from_text` — A/AAAA via `ipaddress`, CNAME/SOA names via `encode_name`, TXT via `shlex`. The module's control messages I read have no embedded quotes; SOA rdata is the fixed 7-field `DNSBL_NODATA_SOA_RDATA`. `set_return_msg` turns `ValueError` into `False`, and the module then sets `MODULE_ERROR`, which the proxy serves as SERVFAIL. Sound for the strings the module builds.

### pfb_dns_proxy.py

- `ensure_stderr_sink` — candidate 13. When the log directory is missing it does stop the recursion the docstring describes.
- `boot` — installs the shim, saves `sys.stderr`, calls `init_standard`. On any failure it uninstalls and restores stderr. It does not call `deinit` if `init_standard` returns false after starting threads; the exception then leaves `serve`, which closes the listening sockets and exits. Process exit reaps those threads. Sound for a failed start. CWD stays in the module dir even after a failed `uninstall` (the shim says so). The process is exiting, so nothing else observes that CWD.
- `shutdown` — `deinit` then uninstall and restore stderr, `deinit` inside `finally`'s partner so uninstall runs even when `deinit` raises. `serve`'s `finally` calls this after `stop`. Sound.
- `lookup_user`, `drop_privileges` — unknown name or a refused `setgroups`/`setgid`/`setuid` becomes `DropError` before bind. Supplementary groups are cleared (`setgroups([])`), not loaded with `initgroups`. That is the behavior the privilege-drop test locks (`Groups: []`), including for `--user root`. Not filed. Order (groups, gid, uid) is the one that works while still privileged.
- `_unmapped`, `proxy_endpoints` — mapped IPv6 becomes IPv4, zone ids stripped, mismatched local family becomes the unspecified address. Candidate 15. Client IP strings passed to the module are `str(IPv4Address|IPv6Address)`, which matches `gpListDB` keys built with `ipaddress` in the module. Sound for group-policy lookup.
- `parse_hostport` — last colon separates the port; brackets stripped; port must be 1–65535. `::1` with no port is accepted as host `:` and port 1. That is a bad CLI value, and the connection fails later. Not filed separately. IPv6 with a port and bracketed form work.
- `Listener.close` — closes TCP and UDP if present. Sound.
- `bind` — one TCP listener plus optional UDP on the same port (port 0 follows the TCP ephemeral port). Candidate 11 for `IPV6_V6ONLY`. A failure closes what it opened and becomes `ListenError`. Sound otherwise.
- `bind_all` — one bad address is a warning and is skipped. Sound. `serve` exits only when the UDP+TCP list is empty; DoT may be empty and plain DNS still serves. That matches the docstring.
- `_edns_for` — first OPT only, DO bit only. Candidate 3. A second OPT is ignored.
- `_error`, `_answer` — QR and RA set, RD and CD copied from the query, AA taken from the module message when present. Question section is the client's question, not the module qinfo, so noAAAA's internal type-A message still answers an AAAA question with NODATA. EDNS options other than DO are dropped on synthesized replies (cookies, ECS, EDE). RFC 7873 still allows the client to accept a cookieless answer, so that was not filed. No TC: candidate 3.
- `_is_u16`, `_upstream_report` — JSON object with bounded qname, qtype, flags, option count, and hex length. Bool is rejected. Empty client is allowed (observer sends `""` when there is no reply list). Odd-length hex and a non-IP client raise `ValueError`. The reconstructed `DnsMsg` has flags and no records; `inplace_cb_query_response` classifies from flags plus EDE, not from records. Sound for that callback. A qname that is not a wire name fails later inside the callback, which `fire_query_response` logs and swallows.
- `Frontend.__init__` — counters and task set. Sound.
- `Frontend._operate` — reads `ext_state[0]` after `operate`, ignoring the return value. The module always sets `ext_state` before returning, including on `BAD event`. Initial state 0 is not `FINISHED`, so a module that left it unset would SERVFAIL. Sound for this module.
- `Frontend.resolve` — QR or a short header is dropped (no reflection). Non-zero opcode is forwarded untouched, before the question-count check. `qdcount != 1` or more than 8 non-question RRs is a header-only FORMERR. Parse errors are FORMERR. With no module, bytes are relayed or SERVFAIL on silence. With a module: NEW, then on `WAIT_MODULE` one forward, then MODDONE, and original bytes are relayed only when both the message object and `return_rcode` are unchanged. `RESTART_NEXT` is chased once. Other states, and any `Exception`, become SERVFAIL with the message cleared. `CancelledError` is not caught. Candidate 4. The identity check is the right one for "module edited the answer": in-place `rep.security` updates still relay, which is what a pure MODDONE log does. Sound for the block / allow / NXDOMAIN paths I traced in `operate`.
- `Frontend._chase_cname` — candidates 1 and 2. A missing planted CNAME is `MODULE_ERROR` (SERVFAIL). A second `RESTART_NEXT` is not chased again; `resolve` then SERVFAILs. The chase uses the same `forward`, so the same PROXYv2 header and client IP. Authority and additional from the chase are dropped. That is what makes "no address RR" trigger the baked IP, including when the only data was a SOA in authority.
- `Frontend._send` — `rcode != 0` or no message becomes `_error` (bare NXDOMAIN/SERVFAIL/REFUSED), unless `relay` is set, in which case the original bytes are returned after the callback. SERVFAIL uses the servfail callback; every other rcode uses the reply callback. The callback sees `msg.rep` even when the bytes that follow are a bare error or the relayed packet. For a relayed SERVFAIL, `rep` is not None, while Unbound's own servfail callback is documented in the stub as `rep is None`. `get_details_reply` overwrites the logged token from `return_rcode` when that is non-zero, so the log line still says SERVFAIL. Not filed as a separate defect. Callback exceptions are logged and the reply is still sent (`fire_reply_callback`).
- `Frontend.relay_upstream_response` — first malformed datagram is logged, later ones are silent. Sound. The report is applied with no credential check (candidate 6).
- `Frontend.serve_observer` — replaces a leftover socket, refuses a non-socket path, mode 0600. Candidates 5 and 6. Relative path depends on `boot` having `chdir`'d to `--module-dir`, which is Unbound's chroot when launched from the rc script. Sound when the uid matches Unbound.
- `Frontend.spawn`, `_task_done` — failed tasks are logged. A task cancelled in `stop` still runs `_handle`'s `finally`. Sound. If `ensure_future` itself raised, `udp_inflight` would leak; that is not a realistic failure. Not filed.
- `Frontend.serve_listeners` — TCP via `start_server` on the bound socket, UDP via `create_datagram_endpoint`. The lambda does not close over the loop variable. DoT passes the SSL context into `_tcp_client`. Sound.
- `Frontend.stop` — closes servers, clients, UDP, unlinks the observer socket, cancels tasks. Does not `wait_closed`. On process shutdown that is enough. Sound.
- `Frontend._turn_away` — one warning per burst, close without reading. Sound. See candidate 9 for what "burst" fails to end.
- `Frontend._tcp_client` — cap check and `_clients.add` happen with no await between them, so the count is exact on one loop. Peername taken before TLS; `start_tls` is the first await. I read CPython 3.13 `StreamWriter.start_tls` and `StreamReaderProtocol`: `drain` does not yield when the protocol is not write-paused, and `pause_reading` runs before `start_tls` waits, inside the task's first step, which is scheduled with `call_soon` before the next poll. The ClientHello is not consumed into the reader before the SSL protocol is installed. Sound on that runtime. Queries on one connection are serial. One upstream connection. Idle timeout 30s per read; drain timeout is not in the inner `except` and is not an `OSError`, so a client that never reads raises `TimeoutError`, `finally` drops the slot and closes. The connection does die. Candidate 9. A reply longer than 65535 would make `struct.pack("!H")` raise and drop the connection; module-built answers are not that long, and relayed TCP replies were framed with a uint16. Not filed.
- `_UdpServer` — inflight cap 512, one warning per burst, decrement in `finally`, including on cancel. `proxy_endpoints` uses `addr[:2]` and `sockname[:2]`, so IPv6 flow and scope are not part of the header. Candidate 15 when `sockname` is a wildcard. Sound otherwise.
- `_ObserverServer.datagram_received` — synchronous callback on the loop. The module path queues its log and DB work. A huge datagram is bounded by the unix dgram limit. Sound.
- `_ReplyCatcher`, `_forward_udp` — candidate 10. Timeout and `OSError` return None (the caller SERVFAILs and logs once per query). Each query has its own connected socket, so ID collisions across clients do not cross. `wait_for` cancels the future on timeout; `datagram_received` checks `done()` before `set_result`. Sound aside from candidate 10.
- `_TcpUpstream` — candidate 8. Header is written once per connection, in the same buffer as the first query, flushed by one `drain`. Length prefix matches the TCP DNS framing. `close` drops the writer without waiting. Sound aside from the retry duplicate.
- `parse_args` — `--port` and `--timeout` are unchecked beyond argparse's type. `--port` outside 1–65535 fails at `bind` as `ListenError` (exit 1). A negative `--timeout` makes `asyncio.wait_for` raise; that becomes SERVFAIL per forwarded query rather than a startup error. I did not re-run `wait_for` here. Suspicion, not given its own row: an operator-supplied `--timeout` below 0 fails every forward closed, instead of being rejected at startup. Default is 5.
- `_dot_setup` — `DotConfigError` logs once and leaves DoT off. Plain DNS still starts. Sound. This is what avoids the 5-second supervisor restart loop for a bad certificate.
- `serve` — lookup user, load DoT (still as the starting uid), bind, drop, boot, serve, observer, wait. Candidate 14 for signals. Failure before the module boots closes sockets and does not boot. Observer failure is one error line and service continues. `finally` stops and shuts the module down. `on_ready` sees UDP+TCP addresses first, then DoT. Sound aside from candidate 14.
- `main` — `DropError` and `ListenError` print one line and return 1. Other exceptions (bad module, bug) propagate; `daemon -r` restarts those too. Sound for the errors it claims to catch.

### pfb_upstream_observer.py

- `init_standard` — non-blocking unix datagram socket, registers `relay_upstream_response`, returns true even if the socket or the registration fails so Unbound still starts. Sound.
- `deinit` — closes the socket. Sound.
- `inform_super` — returns true. Sound.
- `operate` — NEW/PASS wait, MODDONE finished, anything else error. It does not look at the query. Sound for a pass-through module.
- `relay_upstream_response` — one JSON datagram per upstream response: client from the first `reply_list` entry or `""`, qname, qtype, `response.rep.flags`, EDNS options as hex. Unbound's `pythonmod/examples/edns.py` iterates `qstate.edns_opts_back_in_iter` and reads `.code` and `.data`, which is what this sends. The stub's `edns_opts_back_in` / `opt_code` note is the list object on a different callback, not this iterator. `OSError` is silent (candidate 5). Any other exception warns once and later reports are still attempted. A send that fails because the datagram is bigger than the unix dgram limit is an `OSError` and is also silent; a large EDE is then dropped with the rest of that report. Folded into candidate 5's silence, not a separate row.

### pfsense_dot.py

- `DotConfigError`, `DotSettings` — message is the operator-facing reason. Sound.
- `_text` — missing child is `""`. Sound.
- `_decode` — whitespace stripped, `base64` validate mode. Sound.
- `_ca_chain` — caref walk, loop and missing CA stop the chain. Duplicate refids: the later `<ca>` wins. Config is the box's own file. Not filed.
- `read_settings` — missing or bad XML, missing cert, bad base64 become `DotConfigError`. A `tlsport` that is not a port becomes 853, as the docstring says. Sound.
- `_refuse_passphrase` — raises `DotConfigError` so a daemon does not block on a prompt. `_dot_setup` catches that. If OpenSSL wraps the callback error in `SSLError`, the operator sees the generic "cannot load" line instead; DoT still stays off. Not filed.
- `server_context` — TLS 1.2+, cert and key written 0600 under a 0700 temp dir that is removed on the way out, including on failure. Loaded before the privilege drop, so a root-only `config.xml` is still readable, and the key is not left on disk. Sound.

### proxyv2.py

- `header` — signature, version/command `0x21`, family/protocol nibble, length equal to the address block, ports network order. Mixed families raise. `proxy_endpoints` is what keeps families aligned before this is called. Sound against the header layout in section 2.2 of the PROXY protocol spec.

### unbound_shim.py

- `_log`, `log_info`, `log_warn`, `log_err` — write to `sys.__stderr__`, so they still work after `init_standard` replaces `sys.stderr`. Sound.
- `_registrar` and the five `register_inplace_cb_*` — one callback per kind, last registration wins. The module registers one of each. Sound.
- `storeQueryInCache` — always returns true and stores nothing. `invalidateQueryInCache` — no-op. SafeSearch treats a true store as "the referral is cached" and returns `RESTART_NEXT`, which `_chase_cname` performs without the cache. A false return would have baked the IP instead of chasing. The lie is what selects the live chase. The real Unbound still caches the first, unfiltered lookup because that query was forwarded before MODDONE. Later proxy clients still hit the module before they are answered, so they still get the redirect. Not filed. A client that can speak PROXYv2 to the loopback upstream port can read that cached unfiltered answer; that port is not the client port.
- `RRSetKey`, `RRSetData`, `RRSetEntry`, `RRSet` — holders for what the module reads (`rk.type_str`, `entry.data.count`, `rr_data`, `rr_ttl`). Sound.
- `RRSets.__getitem__` — an out-of-range int is `None`, including a negative index. The module uses non-negative indexes and checks for `None`. Sound for those call sites.
- `reply_info` — wire flags, section counts, min TTL, `security` left `unchecked` until the module sets it. The proxy never reads `security` back onto the wire; there is no validator pass in the proxy. Inside Unbound that field stops the validator SERVFAILing an unsigned sinkhole. Here the unsigned answer is simply sent, with AD clear. That is the same AD bit a client of Unbound would see after the validator accepted it as insecure. Not filed.
- `query_info` — `qname` re-encodes the presentation name. `qname_list` splits labels and UTF-8-decodes them, and appends the root label so the TLD is `[-2]`, which is what `get_tld` expects. Invalid UTF-8 raises; `get_tld` catches it and uses an empty TLD. Same failure mode the module documents for real Unbound. Sound.
- `_rr_data` — 2-byte length plus rdata. `convert_ipv4` / `convert_ipv6` / `convert_other` skip those two bytes. Spot-checked against an A record (address at bytes 2–5). Sound.
- `_build_rrsets` — candidate 7. OPT skipped. Owner key is `rr.name.lower()` on the presentation string. Parsed names always have a trailing dot; module text RRs for the same owner are built with a trailing dot too. RRset order follows first appearance. Min TTL includes every non-OPT RR in all sections. The reply log uses that TTL when reply logging is on. I did not compare it with Unbound's TTL rules beyond "minimum of the RRs we kept".
- `DnsMsg`, `DnsMsg.from_message` — builds rrsets, clears CD in the copy the module sees, drops OPT from additional, uses the fallback question when Unbound's REFUSED has none. The client's `qstate.qinfo` is not replaced, so DNSBL still evaluates the name the client asked. Relay keeps the original bytes when the module does not replace the object, so the cleared CD flag is not what the client receives in that case. When the module builds a new message, `_answer` copies CD from the query. Sound.
- `DNSMessage.set_return_msg` — validates the name, parses text RRs, maps `PKT_*` bits through `_PKT_WIRE` onto wire flags. The module passes `PKT_*` constants here, not `qstate.query_flags`. The proxy stores wire flags on `qstate.query_flags`; I found no reader of that field in `pfb_unbound.py`. Sound.
- `ReplyAddr`, `MeshReply`, `MeshInfo`, `ExtState`, `module_env`, `module_qstate`, `EdnsOpt` — one reply in the list, client IP, port fixed at 0 by `resolve` (`module_qstate(..., client_ip, 0, query.flags)`). `get_q_ip` reads `addr` only. Port 0 is not logged. Sound for this module.
- `fire_reply_callback`, `fire_query_response` — keyword `repinfo` matches `get_q_ip_comm`. Exceptions are logged, not raised. The servfail-versus-reply choice is in `_send`. Sound.
- `install`, `uninstall` — injects `__all__` into builtins, `chdir`s, inserts `sys.path`, loads `pfb_unbound.py` by path. Failure rolls back builtins, `sys.modules`, and `sys.path`, not the CWD. Second install raises. `callbacks` cleared on uninstall. Sound. A file in the module dir that shadows a stdlib name would affect imports the module does after this; that is the unbound user's chroot. Not filed.

### Module side I traced (not part of the diff, needed to judge the proxy)

- `operate` NEW: noAAAA NODATA, SafeSearch (CNAME deferred), legacy TXT control, then DNSBL, else `WAIT_MODULE`. MODDONE: DNSBL again (so a CNAME chain in the answer can still block), then SafeSearch CNAME redirect, then the reply log, then `FINISHED`. The proxy's NEW-then-maybe-forward-then-MODDONE order matches that.
- `safesearch_cname_redirect` / `_safesearch_baked_fallback` — the chase's inputs and the bake condition. Candidates 1 and 2.
- `get_q_ip`, `_gp_bypassed`, `get_tld`, `get_details_reply`, `get_details_dnsbl`, `inplace_cb_query_response`, `classify_upstream_block` — what the qstate fields and callbacks actually change.
- `init_standard`'s stderr replacement and callback registration; `deinit`'s bounded joins. I did not read every watcher implementation.

## Outside my area

- The rc script's stop timing versus `daemon -r` is only noted where it meets `serve`'s signal handlers (candidate 14). I did not review the shell stop loop.
- `pfb_dnsbl_regex_rules.py` is imported by the module from the module dir. I did not read it; the proxy does not change it.

## Not checked

- No test run and no private copy.
- Body of `init_standard` after the stderr setup (database open, watcher threads) beyond the calls `shutdown` makes.
- Whether the pfSense Unbound build truncates mid-RR or only on RR boundaries (candidate 4).
- `tests/dns_proxy/*` except as names on the pre-walk list; they were not used as evidence.
- `tests/test_upstream_block.py` and `tests/test_pfb_unbound.py`.
- PHP listen-address selection beyond the launch command and the `proxy-protocol-port` / loopback interface clause that the header has to satisfy.
