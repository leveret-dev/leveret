# Test honesty — run A

Checkout `pfb-3517`, head `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Scope: the Python DNS proxy (`src/usr/local/pkg/pfblockerng/dns_proxy/`, `tests/dns_proxy/`). Purpose used: an optional process listens for client queries, runs the shipped filtering module on them, and forwards the rest to Unbound. No mutations were run (discovery stage). The pre-walk at `out8-grok/A/prewalk-test-honesty.md` was read after the inventory was built from the code and was used only to catch rows the search had not already opened.

## Candidates

1. reach: `default`. confidence: `sure`. `pfb_dns_proxy.py:89` (`MAX_UDP_INFLIGHT = 512`). The live UDP cap is not what any assertion reads. Every UDP-cap test constructs `Frontend(..., max_udp_inflight=1)` or `4` (`test_hostile.py` `test_udp_queries_beyond_the_in_flight_limit_are_dropped_with_one_log_line`, `test_no_module.py` `test_udp_queries_over_the_in_flight_cap_are_dropped_without_a_module`). `serve()` builds `Frontend` with the default (`pfb_dns_proxy.py:741`). Replacing `512` with `1` or with `10**9` leaves those tests green.
   Scenario: the process is started with no extra arguments and clients send ordinary UDP queries.
   Consequence: either almost every concurrent lookup is dropped on the floor, or the cap never engages and each query holds an upstream socket until the process runs out of descriptors and stops answering.
   Reasoning: the tests pin "honor the cap the constructor was given", which is a different constant from the one the daemon uses.

2. reach: `default`. confidence: `sure`. `pfb_dns_proxy.py:90` (`MAX_TCP_CLIENTS = 128`). Same shape for TCP and DoT. Cap tests pass `max_tcp_clients=0`, `1`, or `2` (`test_connection_limits.py`, `test_no_module.py` `test_tcp_clients_over_the_cap_are_closed_unread_without_a_module`). Nothing reads `128`. `TCP_IDLE_TIMEOUT` and `TLS_HANDSHAKE_TIMEOUT` do have explicit value tests; these two caps do not, which is why the idle-timeout test's own comment says a shortened timeout pins nothing about the default.
   Scenario: default startup, more than a handful of TCP or DoT clients.
   Consequence: legitimate clients are closed at accept long before 128, or the process accepts connections without limit, each of which may open an upstream connection.
   Reasoning: as candidate 1. The log line interpolates `self.max_tcp_clients`, so the tests that look for `"TCP client limit of 2"` still pass when the shipped constant changes.

3. reach: `supported`. confidence: `sure`. `pfb_dns_proxy.py:523` (`len(self._clients) >= self.max_tcp_clients` inside `_tcp_client`, used for both plain TCP and DoT). No test attaches both listeners to one `Frontend` and fills the cap from both. `test_connection_limits.py` parametrizes `tcp` or `dot`. `test_dot.py` `test_serve_with_dot_answers_a_tls_client_and_forwards_with_the_tls_peers_address` starts both listeners and sends one DoT query.
   Scenario: `--dot` is on, and clients connect on port 53 and on the DoT port together.
   Consequence: a split into two counters would accept 128 TCP and 128 DoT at once, each holding an upstream connection, so the documented single cap of 128 does not hold. A flood on both ports exhausts descriptors while each listener still looks under its own cap.
   Reasoning: each existing test only opens one kind of connection, so a per-listener counter still goes red nowhere.

4. reach: `default`. confidence: `sure`. `pfb_dns_proxy.py:678` (`--timeout` default `5.0`), consumed at `pfb_dns_proxy.py:741`. `test_cli_defaults_match_the_documented_contract` asserts listen, port, upstream, and module-dir, not timeout. Every `Frontend(...)` in the suite passes `WATCHDOG`, `0.3`, or `0.05`. `serve()` tests answer immediately, so a default of `3600` still returns in time and a default of `5` is never the thing that fails.
   Scenario: Unbound accepts the connection and then says nothing, or the upstream path is blackholed.
   Consequence: every forwarded lookup waits an hour before SERVFAIL, or, if the default is driven toward `0`, every forwarded lookup SERVFAILs while Unbound is healthy but not instantaneous.
   Reasoning: the value that `serve()` passes through is not an input to any assertion.

5. reach: `default`. confidence: `sure`. `pfb_dns_proxy.py:252` (`_error` always sets `QR | RA` and copies `RD` and `CD`). RA on a locally built error is unread. Block and SafeSearch answers go through `_answer` (`pfb_dns_proxy.py:258`), and those tests do mask in `RA` (`test_blocked_name_gets_the_block_answer_and_never_reaches_unbound`, `test_cname_is_chased_and_the_client_gets_the_cname_plus_the_targets_address`). FORMERR and SERVFAIL tests assert rcode, sometimes `QR` and `RD` (`test_hostile.py` `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed` masks `QR | RD` only; `test_unbound_not_answering_gives_servfail` and `test_header_only_query_without_a_question_gets_formerr` do not mention `RA`). Deleting `dnswire.RA` from `_error` only leaves every one of those green.
   Scenario: a client sends an ordinary query with `RD`, Unbound does not answer, or the query is not a single question.
   Consequence: the SERVFAIL or FORMERR goes out with `RA` clear. A stub that will not accept a non-recursive answer drops it and the lookup hangs until the client's own timer, which is the failure `_error` is written to avoid (the comment says it matches Unbound's `error_encode`).
   Reasoning: `RD` on that path is pinned by the hostile FORMERR mask; `RA` is a different bit in the same expression and nothing reads it.

6. reach: `supported`. confidence: `sure`. `pfb_dns_proxy.py:252` and `:258` (`query.flags & (RD | CD)`). No builder sets `CD`. `build_query` (`frontend_helpers.py:30`) has `rd`, `edns`, and `do`, not `cd`. Removing the `CD` term from both flag expressions leaves the suite green. `RD` itself is pinned (`test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` uses `rd=False`).
   Scenario: a client or a forwarder sends `CD` (checking disabled) and the proxy answers itself: a sinkhole, a FORMERR, or a SERVFAIL.
   Consequence: the response clears `CD`. Anything that treats a cleared `CD` as "the resolver already checked this" treats an unsigned synthetic answer as checked data. The module never sets `PKT_CD` (it does not appear outside the type-checking import), so this is entirely the proxy's copy of the query bit.
   What would settle it: one query with `CD` set whose locally built reply is asserted to still have `CD`.

7. reach: `supported`. confidence: `likely`. `pfb_dns_proxy.py:258` (`msg.rep.flags & dnswire.AA` on `_answer`). Block and SafeSearch flag asserts mask `QR | RD | RA` and ignore `AA` (`test_frontend_e2e.py:69`, `test_safesearch.py:124`). The shipped module builds those messages with `PKT_QR | PKT_RA` and not `PKT_AA` (`pfb_unbound.py:7300`, `:7632`), so the wire bit is clear only because both sides leave it clear. Forcing `AA` on in `_answer` stays green. The shim test `test_dnsmessage_aa_flag_marks_the_reply_authoritative` checks the object the shim stores, not the bytes `_answer` writes.
   Scenario: a client receives a sinkhole or a SafeSearch answer.
   Consequence: the answer is marked authoritative. A validator that requires signatures on authoritative data SERVFAILs the unsigned synthetic record, so the block page or the safe-search address never arrives. That is the failure the module's `rep.security = sec_status_insecure` comment describes, and the proxy never consults `rep.security` when it builds flags.
   What would settle it: assert `AA` is clear on a sinkhole and on a chased SafeSearch answer, and assert it is set when the module message actually carries `AA`.

8. reach: `supported`. confidence: `sure`. `dnswire.py:123` (`make_opt` default `udp_size=1232`) via `pfb_dns_proxy.py:247` (`_edns_for` calls `make_opt(do=...)` and does not pass a size). The unit test passes `1232` explicitly (`test_opt_record_marks_edns_and_carries_the_do_bit`), so it does not pin the default. Block replies only check that an OPT is present (`test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns`). The chase test checks the DO bit and not the class (`test_safesearch.py` `_dnssec_ok_bits`, `test_the_chase_carries_the_clients_dnssec_ok_bit`). Replacing `1232` with `512` leaves all of those green. DO itself is pinned.
   Scenario: a client sends EDNS with DO, SafeSearch plants a CNAME, and the chase query is the one `_edns_for` builds. The same OPT is attached to sinkhole and error replies.
   Consequence: Unbound is told the proxy can accept 512 bytes (or whatever replaced 1232). With DO set, a signed target answer is truncated, the chase sees no address, and the client gets the baked address or a bare CNAME instead of the live one. Clients of a sinkhole reply also learn the wrong buffer size for the next query.
   Reasoning: the size field is the OPT class. No assertion reads `rclass` on an OPT the proxy built.

9. reach: `hostile`. confidence: `sure`. `pfb_dns_proxy.py:343` (the `WireError` arm returns `_error` on a header-only `Message`, not on the parsed query). A count mismatch is pinned as 12 bytes (`test_hostile.py` `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed`, and the 9-record case). A query that fails `dnswire.parse` is only asserted to have rcode 1 (`test_frontend_e2e.py` `test_query_with_a_broken_question_gets_formerr`: header plus a truncated pointer). Echoing the original datagram, or the question, on that arm stays green.
   Scenario: a spoofed UDP query, QR clear, one question, body truncated or otherwise unparsable, up to the UDP maximum.
   Consequence: the proxy reflects that body to the victim instead of a 12-byte FORMERR. The count-check path cannot be the reflector, because its length is pinned; this path can.
   Reasoning: both arms call `_error`, but only the count arm is given a packet whose reply length is asserted.

10. reach: `supported`. confidence: `sure`. `pfb_upstream_observer.py:51` (`_sock.setblocking(False)`). Nothing in `test_upstream_observer.py` reads the socket's blocking flag. `test_resolution_goes_on_when_the_proxy_is_not_listening` sends to a missing socket or a stale socket file; on Linux that `sendto` fails at once even when the socket is blocking. A listening socket with a full receive buffer is not built.
    Scenario: the proxy is up but not reading `pfb_upstream.sock` (stuck, or the datagram buffer is full) while Unbound is resolving.
    Consequence: `sendto` blocks inside the upstream-response callback, and Unbound stops answering until the buffer drains. The script's stated property is that an answer is never delayed.
    Reasoning: the not-listening tests pin the `OSError` swallow, which is a different branch from a would-block send.

11. reach: `supported`. confidence: `sure`. `pfb_upstream_observer.py:81` and `:96` (`_warned`, one warning per process). `test_a_response_the_observer_cannot_describe_resolves_on_and_says_so` calls the callback once and expects one warning. The proxy's matching once-only path is pinned (`test_malformed_reports_are_warned_about_once_not_once_each` sends five datagrams). The observer's flag is not. Deleting `_warned` stays green.
    Scenario: every upstream response raises inside `relay_upstream_response` (for example `qinfo` is missing).
    Consequence: Unbound logs a warning per lookup, fills the log, and spends that work on the resolution path.
    Reasoning: one call cannot tell "warn once" from "warn every time".

12. reach: `supported`. confidence: `likely`. `pfb_upstream_observer.py:52-57` (`init_standard` returns `True` when `socket()` fails, and when `register_inplace_cb_query_response` returns false, after a warning). No test makes `socket()` raise, and the fixture's register stub always returns `True` (`test_upstream_observer.py:60`). Returning `False` from either arm stays green.
    Scenario: Unbound loads the script and `socket()` fails (descriptor limit), or the callback will not register.
    Consequence: Unbound treats a false `init` as a failed module and does not start, so recursive resolution is down. The comment on the `OSError` arm says Unbound must start either way, with upstream-block logging simply off. I did not re-read pythonmod's init contract in this run; the consequence rests on that.
    What would settle it: pythonmod's handling of a false `init_standard`, plus a test that forces each arm.

13. reach: `supported`. confidence: `likely`. `pfb_upstream_observer.py:60` (`deinit` closes `_sock`). No test calls `deinit`. The fixture closes `_sock` itself (`test_upstream_observer.py:67`). Deleting the `close` stays green.
    Scenario: Unbound reloads its python module, or deinitializes it, repeatedly.
    Consequence: one datagram descriptor leaks per reload until later lookups fail with too many open files.
    What would settle it: that pythonmod actually calls `deinit` on reload. The function is the hook the script provides for that.

14. reach: `default`. confidence: `sure`. `pfb_dns_proxy.py:655-658` (`_TcpUpstream`: a failure on a connection that has never succeeded returns immediately; only a reused connection is tried once more). `test_an_upstream_tcp_connection_unbound_closed_while_idle_is_reopened_once` uses an upstream that answers once and then closes, so the first connect succeeded. `test_tcp_client_connection_reuses_one_upstream_connection_and_header` counts headers on a healthy upstream (`len(headers) == 1`). Neither refuses the first `open_connection`. Deleting `if not reused: return None` stays green: the idle test still reconnects once and succeeds.
    Scenario: TCP or DoT client, Unbound not accepting (blackhole, so the connect burns the whole timeout).
    Consequence: the client waits two timeouts before SERVFAIL. With the default from candidate 4 that is 10 seconds instead of 5, per query, on the path users hit when the recursive resolver is down.
    Reasoning: the retry loop is `for _ in range(2)` and the early return is the only thing that stops the second pass. The existing test never takes that return.

15. reach: `default`. confidence: `likely`. `pfb_dns_proxy.py:608` (`_ReplyCatcher.error_received` fails the wait). UDP tests cover a matching id, a foreign id, an empty datagram, a one-byte datagram, and a timeout (`test_hostile.py` `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives`, `test_only_upstream_replies_that_are_not_for_this_query_give_servfail_after_the_timeout`). Nothing delivers an ICMP error. Removing `error_received` stays green: the query still SERVFAILs at the timeout.
    Scenario: the upstream UDP port is closed and the host returns port-unreachable.
    Consequence: each forwarded UDP query waits the full timeout instead of failing as soon as the error arrives. Same user-visible stall as candidate 14, on the UDP path, and it stacks with an unpinned timeout default.
    What would settle it: that asyncio invokes `error_received` for that ICMP error on the connected datagram endpoint this code creates. I am treating that as the platform behavior and did not execute it.

16. reach: `supported`. confidence: `sure`. `unbound_shim.py:179-181` (`query_info.qname_list` does `label.decode("utf-8")` with the default strict error handler). `test_query_info_exposes_what_the_module_reads` uses `Sub.Blocked.Example.` only. The module's `get_tld` (`pfb_unbound.py:2756-2768`) catches that exception and returns an empty TLD, and the comment says a non-UTF-8 label is why. Decoding with `errors="replace"` stays green.
    Scenario: a client queries a name whose label is not UTF-8. The proxy's presentation form round-trips it (`\DDD`), and `qname_list` parses that back to raw bytes.
    Consequence: `get_tld` no longer takes the empty-TLD fallback. TLD-allow and HSTS then run on a replacement string, so the name is allowed or nulled where the same module inside Unbound would have skipped the TLD.
    Reasoning: the raise is the behavior the module's handler is written against, and no test feeds it a non-UTF-8 label.

17. reach: `supported`. confidence: `sure`. `pfb_dns_proxy.py:401` (`answers = [] if wire is None else dnswire.parse(wire).answers`, inside the `try` of `resolve` that turns any exception into SERVFAIL). `TargetTroubles` covers a parsed SERVFAIL and a `None` chase (`test_a_chase_without_an_address_gets_the_baked_address`, including `silent.example.`). It does not return a non-message. Catching `WireError` and treating it as "no address" (baked IP, or the lone CNAME) stays green. So does letting that exception escape `resolve`, which would drop the UDP reply instead of SERVFAIL.
    Scenario: SafeSearch chases a target and Unbound's reply is not a DNS message.
    Consequence: the client either gets the baked address (the parse error was swallowed) or gets silence (the exception left `resolve`) instead of the SERVFAIL the comment on that line says an unparseable chase is.
    Reasoning: `None` and a parsable SERVFAIL both produce an empty answer list by a path that does not throw. Garbage is the path that throws.

18. reach: `supported`. confidence: `sure`. `pfb_dns_proxy.py:97` and `:275` (`MAX_REPORT_QNAME = 1024`, `0 < len(qname) <= MAX_REPORT_QNAME`). `test_upstream_observer.py` rejects `qname="a" * 1025` (`MALFORMED["qname too long"]`) and accepts ordinary names. It never accepts a qname of length 1024. The option-count and option-hex caps do have an at-the-limit accept test (`test_a_report_exactly_at_a_size_cap_is_still_logged`). Replacing `1024` with `256` still rejects 1025 characters, so that test stays green.
    Scenario: an upstream block for a name whose presentation form is longer than 256 and at most 1024 characters (the comment's bound is a fully escaped name, 4×255).
    Consequence: the report is dropped, the first one is warned as malformed, and that upstream block is not logged. Shorter names still are, so the gap is invisible to the suite.
    Reasoning: an over-long fixture pins "1025 does not pass", not "1024 does".

### Closing row

Gaps for which I cannot name a defect a user, an operator, or another component would meet:

- `dnswire.py` `_NAME_LAYOUTS` entries for NS, PTR, MD, MF, MB, MG, MR, MINFO. CNAME, MX, and SOA expansion is pinned (`test_parse_expands_compression_pointers_inside_rdata`). Deleting only the NS key leaves a compressed NS unexpanded in the message the module sees; the module does not read NS rdata, and an unchanged reply is relayed as the original bytes (`test_unbound_reply_is_relayed_byte_for_byte_even_where_our_encoder_would_differ`), so the client still gets the wire NS.
- `dnswire.py` `_txt_rdata` multiple character-strings, `_soa_rdata` counter range, `rr_from_text` ttl above `2**32`, dangling backslash, and a `\\` escape. The module writes one TXT string and fixed SOA numbers. A bad value the module does not emit is the only thing those checks reject.
- `unbound_shim.py` `qclass_str` for a class other than IN. The module does not read `qclass_str`. The integer class is pinned (`test_the_question_class_reaches_the_module`).
- `unbound_shim.py` `_PKT_WIRE` entries for `PKT_CD` and `PKT_AD`. The module never sets those query flags (they appear only in the type-checking import). Presence and the stub's integer values are pinned (`test_every_name_pfb_unbound_expects_is_provided`, `test_constants_carry_the_values_of_the_repo_stub`); the wire conversion is not, and nothing in the module would change if it broke.
- `unbound_shim.py` `MODULE_WAIT_SUBQUERY`. The module imports it and never assigns it. `resolve` would SERVFAIL that state today; no caller produces it.
- `unbound_shim.py` `DnsMsg.from_message` clearing `CD`. The client is sent the original bytes when the module does not replace the message. The module's upstream-block classifier reads RA, AA, rcode, and EDE, not CD.
- `pfb_dns_proxy.py:368` keeping NXDOMAIN out of `return_rcode`. Putting NXDOMAIN into `return_rcode` still relays the original bytes when the module leaves the message alone (`MODDONE` does not rewrite on rcode). `rcodeDB[3]` is `"NXDOMAIN"`, which is the same log token the empty-answer arm already uses.
- `pfb_dns_proxy.py:401` chase id `secrets.randbits(16)`. Each UDP chase uses its own socket matched on id; TCP reads in order. A constant id does not cross two replies on one socket in this design. The chase's flags, name, type, class, and EDNS are pinned (`test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one`).
- `unbound_shim.py` `uninstall` leaving the process cwd where `install` put it. `serve()` unlinks the observer socket in `stop()` before `shutdown`/`uninstall`.
- `pfb_dns_proxy.py` `boot` raising when `init_standard` returns false. The shim's registrar always returns true, so the module's `return False` on a failed reply registration cannot fire. Latent until the registrar can fail.
- `pfb_upstream_observer.py` `inform_super` returning true. The observer creates no subquery.
- `pfb_dns_proxy.py` `parse_hostport` rejecting port `0`. The tested rejects are a missing port, a non-numeric port, and `99999`.
- `proxyv2.py` has no parser, so there is no signature or version check to pin. The builder's bytes, length, family mismatch, and non-address host are pinned (`test_proxyv2.py`).

## Outside my lens

- `pfb_unbound.py:7656` sets `rep.security` so Unbound's validator will not mark a sinkhole bogus. The proxy's encoder never reads `rep.security`. I did not chase whether a client that validates the unsigned answer SERVFAILs; that is a correctness question about the proxy's decision not to validate, and the tests pin only that the client receives the records.

## Not checked

- PHP, rc, and UI (out of scope per the brief), including whether a removed start call fails `DnsProxy*Test.php`.
- The body of every signature row in `test_integration_unbound.py`, the tail of `test_an_encrypted_private_key_is_refused_without_prompting_and_plain_dns_keeps_serving`, and the assertion bodies in `test_listen_errors.py` past the branch each test name selects. Those rows are marked `assumed` above.
- `tests/test_pfb_unbound.py` except a search that showed SafeSearch lookup tests exist. I did not use them as pins for the proxy.
- No test was executed and no line was mutated. Where a candidate says a change stays green, that is from reading the assertions, not from running the broken line.
