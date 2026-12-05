# Test honesty — run B

Head `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Scope: `src/usr/local/pkg/pfblockerng/dns_proxy/` and `tests/dns_proxy/`, each file read whole. Files were taken in reverse path order (tests, then product). Pre-walk: [Prewalk test-honesty](t3-thread://v2/b432a8c5-0413-4028-8c04-7d343097874c/thread:delegated-task:command%3Amcp%3Ab7b71fa0-e52f-437e-b1a0-b3e61a906fb9%3Adelegate-task%3Af96c95c5-cc34-473c-8267-8173e9b629fb). It was a head start only; the idle-timeout note in it is wrong (`test_the_default_idle_timeout_is_30_seconds` pins `30.0`). No mutations were run.

Purpose checked under obligation 2: an optional process that applies the existing filtering module and forwards the rest to Unbound, with the real client on the PROXYv2 header, and an observer because Unbound strips the upstream signals. Those properties are pinned (see inventory, “purpose”). The gaps below are constants and branches the suite does not turn red.

## Candidates

1. reach: `default`. confidence: `sure`. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678` (and the same default at `Frontend` `:302`, applied at `:741`). The wait for Unbound defaults to 5 seconds, and nothing asserts that number. `test_cli_defaults_match_the_documented_contract` checks listen, port, upstream and module-dir only. Every `Frontend(...)` in `tests/dns_proxy/` passes `timeout=` itself (`WATCHDOG`, `0.3`, or `0.05`). The service launcher does not pass `--timeout` (`src/usr/local/pkg/pfblockerng/pfblockerng.inc:4061`). Scenario: the default becomes `0.2` or `30`. Consequence: with a short default, a query Unbound does not answer in that window is a SERVFAIL for every client (cold cache, slow forwarder); with a long one, a silent Unbound holds the query and a UDP in-flight slot for that long. Unit tests stay green. The VM smoke test answers an allowed name against a local stub and would still pass for a wide range around 5; it never checks the number. Settle the smoke edge by running `test_allowed_name_is_answered_by_the_upstream` with the default set to `0.2`.

2. reach: `default`. confidence: `sure`. `pfb_dns_proxy.py:89` `MAX_UDP_INFLIGHT = 512`. `serve()` does not pass a cap (`:741`), so production uses 512. Tests that exercise the drop pass `max_udp_inflight=4` or `1` (`test_hostile.py`, `test_no_module.py`). No test reads the constant. The busiest smoke case is two clients at once. Scenario: the constant becomes `2`. Consequence: a third overlapping UDP query is dropped with no answer and one log line, while the suite stays green. A household or a stub doing parallel lookups sees intermittent timeouts.

3. reach: `default`. confidence: `sure`. `pfb_dns_proxy.py:90` `MAX_TCP_CLIENTS = 128` (TCP and DoT together). Same shape as candidate 2: tests pass `max_tcp_clients=0`, `1`, or `2`. Scenario: the constant becomes `2`. Consequence: the third TCP or DoT client is closed at accept, before a handshake and before any query, and the cap tests still pass because they install their own limit.

4. reach: `supported`. confidence: `sure`. `pfb_dns_proxy.py:95-97` and `_upstream_report` `:275-286`. The option-count and option-hex ceilings are tested against the live constants, not against a fixed size. `test_upstream_observer.py:263-264` builds “over the cap” with `MAX_REPORT_OPTION_HEX + 2` and `MAX_REPORT_OPTIONS + 1`; `:279-286` builds “at the cap” from the same constants. The qname reject fixture is the literal `"a" * 1025` (`:247`), so a cap raised above 1025 fails that test, but a cap lowered to anything that still rejects 1025 does not. No fixture sends a long-but-legal name, a fixed multi-option report, or a fixed EDE body. Scenario: `MAX_REPORT_OPTIONS` becomes `1`, `MAX_REPORT_OPTION_HEX` becomes `32`, `MAX_REPORT_QNAME` becomes `64`. Consequence: an upstream block that carries the EDE plus any other option, or an EDE extra-text longer than 16 bytes, or a qname longer than 64 characters, is dropped. dnsbl.log never shows that client’s upstream block. The at-cap and over-cap tests stay green because they resize themselves to the new constants; the 1025-character qname is still rejected.

5. reach: `default`. confidence: `sure`. `dnswire.py:123` `make_opt(..., udp_size: int = 1232)` and `pfb_dns_proxy.py:247` `_edns_for`, which calls `make_opt(do=...)` and therefore advertises that default on every proxy-built OPT (block answer, synthesized SERVFAIL/FORMERR that still has the question, SafeSearch chase). `test_opt_record_marks_edns_and_carries_the_do_bit` passes `1232` in, so it pins the argument, not the default. `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` asserts only that the additional RR’s type is OPT. The chase tests assert the DO bit or that an OPT exists, never the class field. `build_query` also uses the default, so the client fixture and the reply share 1232 and a comparison of the two would not catch a change either. Scenario: the default becomes `512` or `4096`. Consequence: block answers and chase queries advertise that buffer. 512 truncates a DNSSEC chase; 4096 is the fragmentation case 1232 exists to avoid. The DO-bit tests still pass.

6. reach: `supported`. confidence: `sure`. `pfb_dns_proxy.py:252` (`_error`) and `:258` (`_answer`). The flag word copies RD and CD from the query, copies AA only from the module message, and never sets AD. The client-facing assertions mask with `QR | RD | RA` only (`test_frontend_e2e.py:68-73`, `test_safesearch.py:124-128`) or check rcode alone. No query in the suite sets CD. The shipped module’s `DNSMessage` calls use `PKT_QR | PKT_RA` and never `PKT_AA` (`pfb_unbound.py` around `7300`), so today’s block answers happen to have AA clear, and the tests would also pass if the proxy set AA or AD. Scenario: drop CD from the mask, or OR in `dnswire.AA` or `dnswire.AD` on every synthesized reply. Consequence: a client that set CD (a validating forwarder, `dig +cd`) gets a block or SERVFAIL that claims checking was enabled; a stub that trusts AD treats the sinkhole address as DNSSEC-validated; an AA bit on the sinkhole lets a resolver cache it as an authoritative answer. None of those replies fail a current assertion.

7. reach: `hostile`. confidence: `sure`. `dnswire.py:77` `_MAX_HOPS = 127`. `test_a_chain_of_100_compression_pointers_is_still_a_name` accepts 100 hops; `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds` rejects 200 and times only that packet. Any limit from 100 through 199 keeps both tests green. Scenario: the constant becomes `199`. Consequence: a name of 199 pointer hops is parsed (a client query, or an upstream reply parsed on MODDONE and on the SafeSearch chase). That is the CPU the comment says is not a name (“a name has at most 127 labels”), and the millisecond bound never sees it.

8. reach: `hostile`. confidence: `sure`. `pfb_dns_proxy.py:343-344`, the `WireError` branch of `resolve`. `test_query_with_a_broken_question_gets_formerr` asserts `rcode == 1` and nothing about length. The other FORMERR paths are pinned as a 12-byte header (`test_hostile.py:106-113` and the 8-vs-9 record test). Scenario: the parse-error branch echoes the question or the unread tail. Consequence: a truncated question is answered with a larger packet than the header. That is the amplification the header-only FORMERR is there to stop, and this test still passes.

9. reach: `supported`. confidence: `sure`. `pfb_upstream_observer.py:47-57`. `init_standard` returns True when `socket()` raises, and returns True when `register_inplace_cb_query_response` returns False, after one warning. The tests call `init_standard` only on the success path (`test_the_observer_registers_the_upstream_response_callback_and_nothing_else` and the send tests). The fixture’s register function always returns True. Scenario: the `OSError` branch returns False, or a failed registration returns False. Consequence: Unbound refuses to start the resolver when the observer socket cannot be created, or when the callback cannot be registered. The script’s own comment says Unbound must start either way, and upstream-block logging is the only thing that should be lost. No test goes red.

10. reach: `supported`. confidence: `sure`. `pfb_upstream_observer.py:51` `setblocking(False)`, and the `OSError` swallow at `:93-94`. Tests deliver one datagram to an empty socket or to no socket at all (`test_resolution_goes_on_when_the_proxy_is_not_listening` only checks the callback returns True). Scenario: the socket stays blocking. Consequence: when the proxy’s datagram buffer is full, `sendto` stalls inside Unbound on the path that is supposed to never delay an answer. A single small report still succeeds, so the suite stays green.

11. reach: `supported`. confidence: `sure`. `pfb_upstream_observer.py:60-63` `deinit`. No test calls it. Scenario: `deinit` returns True without closing `_sock`. Consequence: an Unbound reload or a python-module restart leaks the datagram socket in the resolver process. The answer path is unchanged, so every current observer test still passes.

12. reach: `supported`. confidence: `likely`. `pfb_upstream_observer.py:66-67` `inform_super` returns True and is never called. Scenario: it returns False. Consequence: if Unbound treats a false `inform_super` as “this submodule failed”, a parent query that has a subquery fails while the observer is loaded. Settle by checking pythonmod’s handling of that return value; the suite itself has no assertion either way.

13. reach: `latent`. confidence: `sure`. `unbound_shim.py:346-350` and `:358-363`. `test_firing_a_kind_nobody_registered_is_a_no_op` (`test_unbound_shim.py:151-152`) and `test_firing_query_response_with_nobody_registered_is_a_no_op` (`:180-181`) call the function and assert nothing. The autouse fixture clears `shim.callbacks`, so the callback is None, and the `except` logs and swallows a `TypeError`. Scenario: delete the `if callback is None: return`. Consequence: a fire of a kind that was not registered logs `inplace callback … failed: TypeError` on every such call. After a normal boot the module does register `reply`, `reply_servfail`, and (when forwarding) `query_response`, so this shows up when that registration did not happen. Both tests still pass, because they never look at stderr or at `callbacks`.

14. reach: `latent`. confidence: `sure`. `pfb_dns_proxy.py:465-468` `_task_done`. Nothing asserts the text `query task failed`. The traceback helper in `test_connection_limits.py` feeds a traceback to `shim.log_err` itself; it does not fail a task. Scenario: `_task_done` stops logging `task.exception()`. Consequence: an unexpected exception in a query task produces no operator log. The client gets no UDP reply (or a dropped TCP write). The in-flight counter still drops, because `_handle` decrements it in `finally` before the exception reaches the task. The suite stays green.

15. reach: `supported`. confidence: `likely`. `pfb_dns_proxy.py:213` `socket.create_server(..., backlog=100)`. No test reads the backlog. The connection-cap tests open at most four connections and set their own cap. Scenario: the backlog becomes `5` (or anything under a real burst and under the 128 cap). Consequence: the kernel refuses further connections while the proxy’s own cap still has room, so clients see a reset or a timeout that the cap logic never logs. Settle by opening more simultaneous connections than the new backlog against an otherwise idle proxy.

16. reach: `supported`. confidence: `sure`. `pfb_dns_proxy.py:181`. `parse_hostport` rejects port 0 (`0 < int(port) < 65536`). `test_parse_hostport_handles_ipv4_ipv6_and_rejects_garbage` rejects `"5353"`, `"host:port"`, and `"127.0.0.1:99999"` only. Scenario: the lower bound becomes `port >= 0`. Consequence: `--upstream 127.0.0.1:0` is accepted and every forwarded query is sent to port 0. The CLI default test uses `127.0.0.1:5353` and does not notice.

### Gaps with no defect named

These are unpinned, and I cannot name a result a user or another component would see:

- Chase query id (`secrets.randbits(16)` at `pfb_dns_proxy.py:399`). Each UDP forward has its own socket and matches the id it sent, so reusing the client id does not swap the two replies.
- `install()` a second time raising, and `uninstall()` leaving the process CWD where `install` put it. `serve()` boots once and then exits.
- `ensure_stderr_sink` log format. The test pins the stream (`sys.__stderr__`) and that a writable `LOG_DIR` installs no handler.
- Name layouts for NS, PTR, MD, MF, MB, MG, MR, MINFO in `dnswire.py:61-72`. CNAME, MX and SOA expansion is pinned; the module’s CNAME walker reads CNAME rdata only. An unmatched RRSIG (no covered rrset) and `qname_list` on a non-UTF-8 label are likewise unpinned, with no caller in this proxy that would surface them.
- `ExtState` index at or above `_MODULE_COUNT` (16). The proxy always uses `MODULE_ID` 0.

## Inventory

Obligations: (1) breaking the behaviour turns a test red; (2) the purpose is asserted; (3) each assertion can fail; (4) the test passes for the reason it names. “Holds” means I read the assertion that fails if the behaviour is inverted. Product rows use (1) and (2); (3) and (4) are on the test that pins them. Test rows use (3) and (4).

Walk order was reverse path: tests from `test_upstream_observer.py` down to `conftest.py`, then product from `unbound_shim.py` down to `dnswire.py`.

### tests/dns_proxy/test_upstream_observer.py

| Behaviour the test claims | 3 | 4 | Why |
| --- | --- | --- | --- |
| Registers only `query_response`, and `shim.callbacks` stays empty | holds | holds | The fixture replaces the register function; a call to `register_inplace_cb_reply` would fill `shim.callbacks` and fail `== {}`. |
| One datagram carries client, qname case, qtype, flags, option code and hex | holds | holds | The expected dict is a literal, not derived from the sender. |
| No listener, or a stale socket file: callback still returns True | holds | holds | Returning False fails. Does not pin non-blocking (candidate 10). |
| A response that cannot be described returns True and warns once | holds | holds | `qstate.qinfo = None` is a real failure; `len(warned) == 1` fails if the warning is dropped or repeated. |
| operate: NEW/PASS → WAIT, MODDONE → FINISHED, other → ERROR, and return_msg is untouched | holds | holds | Each pair is a parameter; the “before” tuple is captured. |
| Socket name equals the proxy’s `OBSERVER_SOCKET` | holds | holds | Changing either constant fails. |
| A reported EDE15 block is logged with the module’s columns and the observer’s client | holds | holds | The row is compared to literals, including `CLIENT`, not `127.0.0.1`. |
| Ordinary NXDOMAIN logs nothing; NXRA without EDE logs the sentinel | holds | holds | Both reports are sent; only `sentinel.example` is accepted. |
| No log while the resolver is not forwarding | holds | holds | The same report logs under `fwd_booted`. The opposite outcome is the previous test. |
| Empty client is logged as `127.0.0.1` | holds | holds | A non-empty client is the previous test. |
| Each malformed shape is dropped, and the next good report still logs | holds | holds for the shapes | The shapes include bool qtype, nested JSON, bad hex, over-cap. The over-cap sizes are the live constants (candidate 4): the assertion can fail for a given constant, and it cannot fail when the constant moves. |
| A report exactly at the option caps is logged | fails | fails | The fixture is built from `MAX_REPORT_*`. Replacing the constant does not turn the test red (candidate 4). |
| Malformed reports warn once | holds | holds | Five datagrams, `len(warnings) == 1`. |
| What the observer sends on the real socket is what the proxy logs | holds | holds | End to end, including EDE text. |
| Socket mode `0600`, and the file is gone after `stop` | holds | holds | Mode is compared to `0o600`; a non-socket file is a separate test that checks the text survives. |
| A stale socket is replaced and still receives | holds | holds | A report sent after `serve_observer` is logged. |
| Proxy listens in the module dir only when a module booted; DNS still serves if the socket cannot be created | holds | holds | The “in the way” file is a regular file, so `serve_observer` raises; the following query is answered. |

`deinit`, `inform_super`, `setblocking(False)`, and init’s failure returns are absent here (candidates 9–12).

### tests/dns_proxy/test_unbound_shim.py

| Claim | 3 | 4 | Why |
| --- | --- | --- | --- |
| Every name the module imports under `TYPE_CHECKING` exists and is in `__all__` | holds | holds | The list is parsed from `pfb_unbound.py`, not copied by hand. |
| Integer constants match the repo stub | holds | holds | Mismatch dict must be empty. |
| Logs go to `sys.__stderr__` with level and text | holds | holds | A captured `StringIO` replaces `__stderr__`. |
| Each register function stores that kind and returns True | holds | holds | The dict is compared key by key. |
| Cache calls return `(True, None)` and retain nothing, 1000 times | holds | holds | `_retained()` snapshots every list/dict/set on the module. |
| Reply callback gets qinfo, rep, rcode, and the client address in `repinfo` | holds | holds | Literals `192.0.2.10` and port `40000`. |
| A raising reply callback is logged and does not propagate | holds | holds | The test would error if the exception escaped, and it checks the message. |
| Firing `reply_cache` with nobody registered is a no-op | fails | fails | No assertion. Deleting the None check logs and returns, and the test stays green (candidate 13). |
| query_response callback gets the qstate, the response, and no kwargs | holds | holds | Identity comparison. |
| A raising query_response callback is logged and does not propagate | holds | holds | Same shape as the reply case. |
| Firing query_response with nobody registered is a no-op | fails | fails | Candidate 13. |
| `EdnsOpt.code` and `.data` round-trip | holds | holds | The test builds the object and reads the fields the module reads. It does not exercise `_upstream_report`. |
| qname case, `qname_list` including the root label, wire qname, type/class strings, `TYPE65280` | holds | holds | Literals. Non-UTF-8 `qname_list` is not covered (closing row). |
| Mesh reply list exposes the client and `next is None` | holds | holds | |
| qstate starts unfinished; `ext_state[0]` and `[1]` are independent | holds | holds | Does not index 16 (closing row). |
| `set_return_msg` builds rr_data as rdlength + rdata, security unchecked, TTL 3600, flags `0x8080` | holds | holds | The flag value is QR\|RA from `PKT_QR\|PKT_RA`. |
| An index past the rrsets reads as None | holds | holds | SOA in authority, `rrsets[1] is None`. |
| An unencodable RR returns False and leaves `return_msg` None | holds | holds | |
| `PKT_AA` sets `authoritative` and the wire AA bit on the message object | holds | holds | This does not go through `_answer`, so the client-facing copy is candidate 6. |
| Upstream CNAME rdata is uncompressed in the rrset; EDNS is dropped from additional | holds | holds | Includes a compressed owner on the wire via `encode` then `parse`. |
| RRSIG is attached to the covered A, not its own rrset | holds | holds | An RRSIG with no covered set is not in the fixture (closing row). |
| `install` injects names before import, chdirs, and `uninstall` restores builtins, `sys.modules`, and `sys.path` | holds | holds | A previous `log_info` and a missing `PKT_AD` are both restored. CWD after uninstall is not asserted (closing row). |
| A failed import leaves builtins and `sys.path` clean | holds | holds | The module raises `RuntimeError`. |

### tests/dns_proxy/test_unbound_clause_shape.py

The clause text and “Unbound holds only loopback 5353/5354” are about the config move, not a Python decision in this scope. (1) holds for that clause via the socket set the test collects. Not a pin for the proxy’s Python constants.

### tests/dns_proxy/test_safesearch.py

| Behaviour | 1 | Why |
| --- | --- | --- |
| A/AAAA SafeSearch: client gets CNAME plus the target address; Unbound was asked for the original name then the target; cache invalidate/store runs twice | holds | Addresses are literals. Flag mask omits CD/AA/AD (candidate 6). |
| `www.` variant is redirected | holds | |
| First upstream query is the client’s bytes; chase is a new RD query for the target, with OPT iff the client had EDNS | holds | `queries[0] == client_wire` is byte equality. OPT presence is type-only, so UDP size 1232 is candidate 5. |
| Chase DO bit matches the client’s, including DO clear and no OPT | holds | Three parameters. This pins `_edns_for`’s DO bit, not the UDP size. |
| TXT for a SafeSearch name is not rewritten | holds | `_asked` is only the TXT. The equality is parsed messages, not bytes; the byte-for-byte relay is pinned on the same `relay` path by `test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ`. |
| A chased target that is itself listed gets the block address | holds | |
| Chase with no address (nodata, NXDOMAIN, SERVFAIL, silence) gets the baked address, and exactly one chase | holds | Four names, four literals. |
| AAAA with no address gets the baked v6 | holds | |
| No baked address leaves the lone CNAME | holds | |
| A second RESTART_NEXT is SERVFAIL after one chase | holds | |
| RESTART_NEXT with nothing planted does not chase | holds | Both an address answer and an unrelated CNAME chain. |
| Chase reuses the client’s PROXYv2 header; the client sees its own id | holds | UDP header twice, TCP header once. |

### tests/dns_proxy/test_proxyv2.py

Signature, four family/protocol vectors, length field, mixed family, and a non-address are all literal byte comparisons or `pytest.raises`. (3) and (4) hold. Inverting TCP vs UDP flips `0x11`/`0x12` and fails `test_ipv4_tcp` / `test_ipv4_udp`.

### tests/dns_proxy/test_privilege_drop.py

| Behaviour | 1 | Why |
| --- | --- | --- |
| `--user` defaults to None | holds | |
| Order is TLS context, bind, bind (DoT), `setgroups([])`, `setgid`, `setuid`, then boot; `--no-module` skips boot | holds | The event list is ordered. `setgroups` is recorded with `[]`. |
| Unknown or empty user: exit 1, nothing bound, message text, including the real process | holds | `bind` and `boot` are set to fail the test if called. |
| `setgroups` / `setgid` / `setuid` raising: exit 1 before boot, fixed message | holds | Each call is the one that fails. |
| Real process runs as the named user and owns its files | holds | Reads `/proc/<pid>/status`. Skipped when the account cannot run. |

### tests/dns_proxy/test_no_module.py

| Behaviour | 1 | Why |
| --- | --- | --- |
| With no module, a name the module would answer is forwarded untouched, including a non-DNS reply relayed as bytes | holds | `seen == [wire]` and the canned bytes come back. The “with module, Unbound is not asked” half uses the booted module and `queries == []`. |
| Silence is SERVFAIL plus one warning that names the qname and type | holds | stderr string is exact. |
| No question → FORMERR, Unbound not asked; a response packet is dropped | holds | |
| UDP, TCP, and DoT put the real client in the PROXYv2 header, including a listed name | holds | Header bytes compared to `proxyv2.header`. |
| TCP and UDP caps apply with no module | holds | Caps are passed in as 1, so this does not pin 128 or 512 (candidates 2 and 3). |
| `--no-module` defaults off | holds | |
| Observer socket exists only when a module booted; serve works with no `pfb_unbound.py` | holds | |
| Real process with no module dir forwards and dies on SIGTERM | holds | |

### tests/dns_proxy/test_listen_errors.py

Per-address skip (one line, others serve, DNSBL still answers), position in the list, DoT skip, DoT that binds nowhere leaving plain DNS up, DoT config errors as one line, exit 1 when nothing binds (in-process and the real process). (1) holds for those. All hosts are IPv4. IPv6 bind is not in this file; it is pinned by the VM smoke test `test_toggle_on_runs_the_proxy_as_a_supervised_service_on_53_and_853`, which requires `udp6`/`tcp6` on `::1:53` and the LAN v6 address. (1) holds for “`:` selects `AF_INET6`” only when that smoke test runs.

### tests/dns_proxy/test_integration_unbound.py

| Behaviour | 1 / 2 | Why |
| --- | --- | --- |
| Blocked name is answered by the proxy and Unbound’s log never contains it | holds | This is the purpose: filtering ahead of Unbound, against a real Unbound. |
| Allowed name carries Unbound’s answer and the log shows the client, not the proxy | holds | |
| Access-control REFUSED comes through | holds | |
| CNAME chain to a listed name is blocked | holds | |
| SafeSearch chase and baked address, against real Unbound | holds | |
| DoT client, with and without a module | holds | |
| Real process, no `pfb_unbound.py`, forwards | holds | |
| Two clients, one name, each gets its own answer | holds | |
| Each upstream signature is logged as the module logs it; once per fetch, not per client; UDP and TCP | holds | The signature table is the module’s classification, driven through the observer. |
| Unbound’s reply to the proxy has RA set, AA clear, and no EDE | holds | This is why the observer exists. If Unbound started passing EDE through, this test fails. |

Docker skips are on the fixture, not a silent pass: a missing daemon skips the test rather than succeeding.

### tests/dns_proxy/test_hostile.py

| Behaviour | 1 | Why |
| --- | --- | --- |
| 200 pointer hops rejected quickly; 100 still a name | partial | Pins the limit to `(100, 200)`, not 127 (candidate 7). |
| qdcount ≠ 1 or more than 8 other RRs → 12-byte FORMERR; 8 RRs still get the block answer | holds | Literals 8 and 9, not the constant, so replacing `MAX_QUERY_RRS` fails one side. |
| QR set, or a short packet, is dropped | holds | |
| UDP over the in-flight cap: dropped, one log line, the ones inside the cap get SERVFAIL | holds | Cap passed as 4 (candidate 2). |
| No descriptor for the upstream socket: one warning, SERVFAIL, no error log | holds | |
| A TCP client that never reads is closed | holds | The test completes only because `read` sees EOF; it discards the bytes. A server that never closes hits the watchdog. |
| Idle upstream TCP is reopened once | holds | A second close does not loop. |
| Question class reaches the module | holds | Class 3, CHAOS. |
| A name first written past offset `0x4000` is not a compression target | holds | Both late names parse back. This pins the `len(out) < 0x4000` guard in `encode`. |
| UDP replies with the wrong id, or shorter than 2 bytes, are ignored until the matching id; only junk yields SERVFAIL | holds | The address `192.0.2.77` vs `192.0.2.66` is the tell. |

### tests/dns_proxy/test_frontend_e2e.py

| Behaviour | 1 | Why |
| --- | --- | --- |
| Listed A gets the VIP and Unbound is not asked; AAAA gets the v6 VIP; MX gets NODATA plus SOA; case is kept; RD follows a query that had RD clear; an OPT is present | holds for the answer, partial for flags and OPT | `unbound.queries == []` is the purpose. The flag mask ignores CD, AA, AD (candidate 6). OPT type-only is candidate 5. The name “clears_rd” is the query built with `rd=False`; together with the default-RD block test, RD is copied, not forced. |
| Block log row has feed, group, and client | holds | |
| noAAAA is NODATA and the reply callback sees the client | holds | |
| python_control TXT round-trips | holds | |
| Allowed name: the query bytes are what Unbound got, and the reply bytes are what Unbound sent | holds | Includes an uncompressed owner and an OPT with an EDE option the encoder would not emit. |
| Forward log names the client, not `127.0.0.1` | holds | The absence can fail: the row is required to contain the client and the address, so a row of the proxy’s address fails `not in`. |
| CNAME chain to a listed name is blocked; chain to an allowed name is relayed | holds | |
| Non-zero opcode is forwarded raw and the module log stays empty | holds | |
| Header with no question → FORMERR; broken question → FORMERR | partial | The broken-question test checks rcode only (candidate 8). |
| Response packet and a short packet are dropped | holds | |
| Silence, unparseable reply, module exception, MODULE_ERROR, RESTART_NEXT without a CNAME, FINISHED with no message → SERVFAIL | holds | Each is a separate monkeypatch. |
| NXDOMAIN `return_rcode` is a bare NXDOMAIN even when Unbound had records | holds | Answers and authority must be empty. |
| SERVFAIL fires `reply_servfail` and not `reply` | holds | |
| `proxy_endpoints`: v4-mapped, scope id, family mismatch | holds | Five literals. |
| `shutdown` restores stderr; missing `LOG_DIR` installs a handler on `__stderr__`; a writable dir installs none | holds | |
| `parse_hostport` v4, bracketed v6, rejects garbage | partial | Port 0 is candidate 16. `99999` pins the upper bound. |
| CLI defaults for listen/port/upstream/module-dir, and repeated `--listen` | holds for those fields | `args.timeout` is not read (candidate 1). |
| UDP and TCP listeners: block locally, forward with the header | holds | |
| One TCP connection reuses one upstream connection | holds | `len(headers) == 1` for two queries. |
| UDP silence on a real socket is SERVFAIL | holds | Timeout passed as `0.05`, not the default. |
| `serve()` boots the module dir and `shutdown` restores `sys.modules` | holds | Uses `parse_args` without `--timeout`, but the query is a local block, so the wait is never entered. |

### tests/dns_proxy/test_dot.py

Port, certificate, key, CA chain order, a loop or a missing CA stops the chain, missing and malformed config, `enablessl` ignored, private `0700`/`0600` files gone after success and after a failed load, minimum TLS 1.2, TLS 1.2 and 1.3 both served, CLI `--dot` off and config path `/cf/conf/config.xml`, passphrase key refused without a prompt while plain DNS still serves. (1) holds for each. The `enablessl` test reads both configs and compares the `DotSettings` objects, so the absence of a difference can fail: the two files differ by that element (`assert "<enablessl" in with_switch`).

### tests/dns_proxy/test_dnswire.py

Hand-built query bytes, parse of a hand-built query, compression of owner names (`\xc0\x0c` counted), pointer expansion in CNAME/MX/SOA rdata, SRV rdata left unchanged, trailing junk ignored, escapes, OPT DO bit when the size is passed in, `rr_from_text` for A/AAAA/CNAME/TXT/SOA against literal rdata, rejections, every truncation of a valid response, pointer cycles, reserved label types, 255 vs 256 octet names, empty label, zero questions, absurd counts, short header, rdlength past the packet, name past rdlength. (3) and (4) hold: the happy-path packets are hand-built or compared to hand-built bytes, so the codec is not graded only against itself. The default `udp_size=1232` is not what `test_opt_record` calls (candidate 5). Hop limit is not in this file (candidate 7).

### tests/dns_proxy/test_connection_limits.py

| Behaviour | 1 | Why |
| --- | --- | --- |
| Over the cap: closed unread, no extra upstream connection, one log line naming the cap, a client already inside still works, a new burst logs again | holds | Cap is 2 or 1, so this pins the mechanism, not 128 (candidate 3). |
| `TCP_IDLE_TIMEOUT == 30.0` | holds | Direct equality, and the comment says the other tests shorten it. |
| A silent client holds the only slot until the idle timeout, then the next client is served | holds | Timeout patched to `0.2`. |
| TCP cap does not drop UDP | holds | `max_tcp_clients=0` still answers a UDP block. |
| A peer that reset before the handler runs does not take a slot | holds | Three writers, cap 1, `_clients` stays empty. |
| DoT over the cap gets no handshake bytes; a handshake in progress holds the slot | holds | |
| `TLS_HANDSHAKE_TIMEOUT == 10.0` | holds | Direct equality. |
| No ClientHello: disconnected at the deadline, slot freed | holds | Patched to `0.2`. |
| A non-TLS client on the DoT port is dropped with no traceback, and the next client is served | holds | The predicate is itself tested against a real traceback and against a log that has none, so the “no traceback” assertion can fail. |
| `drain` that never finishes closes the client | holds | In `test_hostile.py`, using this timeout. |

### tests/dns_proxy/hang_guard.py, conftest.py, frontend_helpers.py, frontend_constants.py, dot_helpers.py

`hang_guard` raises `TimeoutError` and `test_a_hung_test_is_failed_by_the_alarm` runs a spinning test with `PFB_TEST_TIMEOUT=1` and expects exit 1. (1) holds: a guard that returned would leave pytest at exit 0. `conftest` boots the real `pfb_unbound.py`. `FakeUnbound.answer` records the wire and answers from the zone; tests that claim “not asked” check `queries == []`, which fails if the fake is called. `build_query`’s OPT uses `make_opt`’s default size (candidate 5). No separate behaviour in the helpers beyond what the tests above pin.

### src/.../dns_proxy/unbound_shim.py

Pinned, with the test named in the shim section: injected surface, constant values vs the stub, logs, registrars, cache no-ops, both fires and their exceptions, qstate/query_info, rrset layout, RRSIG attachment, EDNS dropped by `from_message`, CD cleared in `from_message` (`message.flags & ~dnswire.CD` — covered because `test_upstream_reply_becomes_return_msg` builds a reply with RD\|RA and checks rrsets; a CD bit on that path is not in the fixture). `from_message` clearing CD is unpinned as its own bit. Filing with candidate 6’s flag theme: if `from_message` stopped clearing CD, no current fixture sets CD on the upstream reply, so the module would see CD on a relayed message and no test fails. That is the same CD gap, on the inbound side.

`_PKT_WIRE` maps `PKT_AD` to `0x0020`. `test_dnsmessage_aa_flag` checks AA. A reply built with `PKT_AD` is not asserted. Same candidate 6: the module does not set `PKT_AD` today.

### src/.../dns_proxy/proxyv2.py

`header`: family, TCP/UDP nibble, length, addresses, ports. (1) holds via `test_proxyv2.py` and via the listeners comparing `proxyv2.header(...)` to what the fake upstream recorded. Mixed family and a non-address raise. Holds.

### src/.../dns_proxy/pfsense_dot.py

`read_settings` and `server_context` rows in the dot-test section. (1) holds, including passphrase refusal, file modes, and “`enablessl` is not read”. Holds.

### src/.../dns_proxy/pfb_upstream_observer.py

`operate` and the success-path datagram hold (observer-test section). `init_standard` failure returns, non-blocking send, `deinit`, and `inform_super` are candidates 9–12. Socket-name agreement holds.

### src/.../dns_proxy/pfb_dns_proxy.py

| Behaviour | 1 | Why |
| --- | --- | --- |
| Purpose: listed name answered here, Unbound not contacted; other names forwarded with the client’s bytes and Unbound’s bytes back; real client on the header; no-module forwards everything | holds | e2e, no-module, integration, smoke `test_listed_name_gets_the_vip` / `test_allowed_name_is_answered_by_the_upstream`. (2) holds. |
| Short packet or QR set → drop, before parse | holds | |
| Non-zero opcode → forward raw | holds | |
| qdcount ≠ 1 or more than 8 other RRs → header-only FORMERR | holds | Literals 8 and 9. |
| `WireError` → FORMERR | partial | Rcode only (candidate 8). |
| No module: forward, silence → SERVFAIL + warning | holds | |
| WAIT_MODULE, silence → SERVFAIL; unparseable upstream → SERVFAIL | holds | |
| Error rcode from Unbound becomes `return_rcode`; NXDOMAIN stays in the message; unchanged message relays the original bytes | holds | REFUSED-without-question is relayed byte for byte and logged Refused. The “unchanged → relay” path is the byte-for-byte tests. |
| Module exception or state other than FINISHED → SERVFAIL | holds | |
| RESTART_NEXT without one CNAME → error; one chase; a further restart is not chased | holds | DO bit on the chase holds; UDP size does not (candidate 5). |
| `_send`: no message and NOERROR → SERVFAIL; SERVFAIL uses `reply_servfail`; relay returns the original bytes | holds | |
| `_edns_for` echoes an empty OPT and the DO bit | partial | DO holds via the chase. UDP size 1232 does not (candidate 5). Other EDNS options are dropped; no fixture puts an option on the client query and checks the reply OPT rdata is empty. If the reply started echoing a client cookie, `test_block_answer_..._echoes_edns` would still pass. Adding that to candidate 5’s consequence: a client cookie or ECS option on a block answer would be whatever `_edns_for` copies, and the test only checks the type. |
| `_upstream_report` rejects the malformed shapes in `MALFORMED` | holds for those shapes | Cap numbers are candidate 4. Port 0 on the upstream is candidate 16. |
| Observer socket `0600`, replace a stale socket, refuse a non-socket, unlink on stop, serve DNS if it cannot listen | holds | |
| `_turn_away`: one line per burst, nothing read, no upstream connection; counter resets when the last client leaves | holds | Not the default 128. |
| TCP idle 30s and DoT handshake 10s | holds | Equality tests. |
| UDP cap drop, one line, counter resets at zero | holds | Not the default 512. |
| `_forward_udp` matches the first two bytes and treats short packets as not a reply; `OSError` on the socket is silence | holds | |
| `_TcpUpstream` retries once only when the connection had been reused | holds | |
| Privilege drop order and unknown user | holds | |
| Per-address bind failure is a warning; none bound → exit 1; DoT failure leaves plain DNS | holds | |
| `proxy_endpoints` / `parse_hostport` | holds / partial | Endpoints hold. Port 0 is candidate 16. |
| CLI defaults except `--timeout` | holds | Candidate 1 for the timeout. |
| `boot` / `shutdown` stderr and uninstall | holds | |
| `ensure_stderr_sink` when `LOG_DIR` is not writable | holds | |
| `drop_privileges` clears supplementary groups | holds | `("setgroups", [])`. |
| Default timeout 5, caps 512 and 128 | fails | Candidates 1–3. |
| CD / AA / AD on synthesized replies | fails | Candidate 6. |
| `_task_done` log | fails | Candidate 14. |
| `create_server` backlog 100 | fails | Candidate 15. |
| IPv6 `AF_INET6` when the host contains `:` | holds only in smoke | Unit tests never `bind` a v6 address. Smoke requires `::1` and the LAN v6 sockets. |

### src/.../dns_proxy/dnswire.py

Rows are the dnswire-test section plus candidates 5 and 7. `encode` compressing only owner names, and refusing a pointer target at or past `0x4000`, hold. `rr_from_text` is what the module’s text RRs go through; the literal rdata tests mean a bug there fails the test rather than making every DNSBL test pass vacuously. Holds.

## Outside my lens

- `pfblockerng.inc:4061` starts the proxy with no `--timeout`, so candidate 1 is the value the service runs with. Not developed as a PHP defect.
- The accept backlog (100) is below the TCP cap (128). Under a fast burst the kernel queue is what sheds clients, and the cap’s log line does not run. Same mechanism as candidate 15; not taken further.
- `from_message` clears CD and `createResponse`-style EDNS removal is what the module then classifies. Inbound CD is the same unpinned bit as candidate 6.

## Not checked

- No test was executed and no mutation was applied. Verdicts are from reading the assertion and the branch it sits on.
- PHP, rc, and the UI, except `pfblockerng.inc:4061` (the argv the service uses) and the `DNSMessage` / `rr_types` sites in `pfb_unbound.py` that say which flags and which rdata the module actually looks at.
- `tests/smoke/test_smoke_dns_proxy.py` was read for whether it pins these constants. It pins IPv6 sockets, listed vs allowed answers, and the observer script name. It does not assert 5 seconds, 512, 128, 1232, or the report ceilings.
- `tests/shell/pfblockerng_dnsbl_cache_spec.sh` and `tests/test_dnsbl_chroot_teardown_contract.py` only check that the observer file is shipped and copied flat into the chroot.
- Live Unbound behaviour beyond what the integration tests assert (pythonmod’s `inform_super` return, candidate 12).
- `__pycache__` under `dns_proxy/` was not reviewed.
