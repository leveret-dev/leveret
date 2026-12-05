# Sibling parity — run A

Checkout `pfb-3517` at `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Scope is the Python DNS proxy. Pre-walk [Prewalk sibling-parity](t3-thread://v2/b432a8c5-0413-4028-8c04-7d343097874c/thread:delegated-task:command%3Amcp%3A5d465bfd-3b75-403b-b816-9be170b859b5%3Adelegate-task%3A76338297-9e09-465b-a4ab-6c5268d16eb5) was read and the rows below were checked from the code, not from that list. No tests were run.

## Candidates

### 1. `--timeout` is one deadline on UDP and several deadlines, plus an unbounded write, on TCP and DoT

- Reach: `default`. Confidence: `sure`.
- Where: [pfb_dns_proxy.py:613](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613) (`_forward_udp`) and [pfb_dns_proxy.py:642](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:642) (`_TcpUpstream.__call__`). DoT uses `_TcpUpstream` via `_tcp_client`.
- What is wrong: the same `--timeout` (default 5s) does not mean the same wait. UDP waits once, on the reply. TCP/DoT give a fresh `timeout` to the connect, again to the 2-byte length, and again to the body. `await self._writer.drain()` (line 652) has no deadline. A reused connection that fails is tried once more, so those budgets run again. The client-facing `drain` at line 546 is capped by `TCP_IDLE_TIMEOUT`; the upstream one is not.
- Scenario: Unbound accepts the proxy's TCP connection and then stops reading, or never sends a body. A UDP client is answered SERVFAIL at `--timeout`. A TCP or DoT client waits for connect + length + body, and a second time if this was a reused socket whose first attempt failed, and a stuck send window never reaches the read timeout at all. One client slot stays taken for the whole wait (the cap is 128, shared with DoT).
- Consequence: with the default timeout, a black-holed Unbound makes UDP clients fail in 5s and TCP/DoT clients fail in about 15s, or about 30s when the idle connection is retried. A full TCP window holds that client until the process is stopped, and a handful of such clients can sit on the shared cap so new TCP and DoT clients are closed.
- Reasoning: `_forward_udp` is a single `asyncio.wait_for(result, timeout)`. `_TcpUpstream` applies `wait_for` separately to `open_connection`, `readexactly(2)`, and `readexactly(size)`, and the `for _ in range(2)` loop retries when `reused` was true. Nothing wraps the upstream `drain()`.

### 2. A truncated SafeSearch chase is completed as a normal answer

- Reach: `supported`. Confidence: `likely`.
- Where: [pfb_dns_proxy.py:399](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:399) (`_chase_cname`) and [pfb_dns_proxy.py:256](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:256) (`_answer`).
- What is wrong: the chase is the stand-in for Unbound's iterator (`_chase_cname` says it "plays the iterator"). The iterator retries a TC reply over TCP. The chase uses the client's own forwarder, so a UDP client chases over UDP, takes whatever answer RRs fit (`dnswire.parse(wire).answers`), and ignores the chase reply's flags. The message it builds keeps `planted.rep.flags`, which come from the planted CNAME, not from the chase. `_answer` then sets QR, RA, the planted AA bit, and the client's RD and CD. It never sets TC. The relay path, for an ordinary query, returns Unbound's bytes unchanged, TC included, so the client retries.
- Scenario: SafeSearch CNAME redirect (A or AAAA) over UDP, client sent EDNS with DO (the chase copies DO via `_edns_for`). Unbound's chase reply has TC because the signed answer did not fit, but at least one A/AAAA record did fit. `_ss_answer_has_address` in `pfb_unbound.py` sees that address and finishes. The client is sent CNAME plus a partial address set, with TC clear.
- Consequence: the client caches an incomplete SafeSearch answer and does not retry over TCP. A chase whose A record was the part that did not fit falls through to the baked address or a lone CNAME instead of the live signed answer. Ordinary (non-SafeSearch) UDP replies still carry Unbound's TC, so only this path swallows truncation.
- What would settle it: one SafeSearch chase whose upstream reply is a valid message with TC set and one A record; confirm the client datagram has TC clear and that no TCP query follows.

### 3. Replies the proxy builds drop the EDNS options that a relayed reply keeps

- Reach: `supported`. Confidence: `likely`.
- Where: [pfb_dns_proxy.py:245](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245) (`_edns_for`), used by `_error`, `_answer`, and the chase query. Relayed bytes are returned at [pfb_dns_proxy.py:414](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:414).
- What is wrong: `_edns_for` keeps only the presence of an OPT and the DO bit. The new OPT is `make_opt` (UDP size 1232, empty rdata). A relayed Unbound reply is the original datagram, options and all. The two reply paths are the same interface to the client. The chase query is built with that same OPT, while the client's original query is forwarded as the client's own bytes (the SafeSearch test pins that split for the first query).
- Scenario: a client query carries an EDNS COOKIE, or an ECS option, or an OPT UDP size other than 1232. The name is DNSBL-blocked, or it is a SafeSearch CNAME, or the proxy itself answers FORMERR/SERVFAIL. The response OPT has no options. The same client asking an allowed name gets Unbound's reply with the cookie echoed.
- Consequence: a stub that discards a response whose cookie does not echo the client cookie (RFC 7873 says it SHOULD) accepts ordinary answers and drops block, SafeSearch, FORMERR, and proxy SERVFAIL answers, so a blocked name times out instead of returning the sinkhole address. A chase of a SafeSearch target is resolved without the client's ECS, so the address can be the one for the proxy's view of the client rather than the subnet the client sent. Synthesized replies also advertise buffer size 1232 even when Unbound is configured with another `edns-buffer-size`, and they answer EDNS version 0 where a relayed reply would be Unbound's BADVERS.
- What would settle it: a blocked name queried with a DNS cookie, compared with an allowed name; and a SafeSearch chase whose client query contains an ECS option, compared with `unbound.queries[1]`.

### 4. Non-QUERY opcodes skip the checks and the module that QUERY goes through

- Reach: `default`. Confidence: `sure` that the split exists. Whether Unbound then returns data for that opcode was not checked against Unbound's source (`assumed`: a resolver returns FORMERR/NOTIMP for UPDATE/NOTIFY/IQUERY and does not hand back the A record).
- Where: [pfb_dns_proxy.py:337](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:337).
- What is wrong: opcode 0 is rejected unless it has one question and at most `MAX_QUERY_RRS` other records, then it is parsed, then `pfb_unbound.operate` runs. Any other opcode is forwarded immediately, before the count check, the parse, and the module. Both modes (module and `--no-module`) share this. Inside Unbound, with the proxy off, `pfb_unbound` is first on `module-config` and its `operate` runs for every opcode.
- Scenario: a client sends a packet with opcode 1–15, including one whose header counts would be FORMERR as a query, or whose qname is on a DNSBL. The proxy opens an upstream query and relays Unbound's reply. DNSBL does not log it and does not sinkhole it.
- Consequence: the "hostile packet costs a constant" claim in `resolve` holds only for opcode 0. Any other opcode spends an upstream round trip and a UDP in-flight slot, and a name that DNSBL would sinkhole is answered by Unbound instead. If Unbound answers that opcode with records, the block is bypassed; if it answers FORMERR, the client still sees Unbound's error rather than the proxy's FORMERR, and the block is not logged.
- What would settle the data-leak half: one NOTIFY or UPDATE for a listed name sent at the proxy, and the bytes Unbound returns.

### 5. `reply_cache` and `reply_local` are registered and never called

- Reach: `supported`. Confidence: `likely`.
- Where: registrars at [unbound_shim.py:103](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:103). The only call is [pfb_dns_proxy.py:411](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:411), which passes `"reply_servfail"` or `"reply"`. `query_response` is fired from the observer path. The module registers all five in `init_standard` (`pfb_unbound.py` around 1558–1580) and each calls `get_details_reply` with a different source string (`"reply-x"`, `"cache"`, `"local"`, `"servfail"`).
- What is wrong: the five inplace callbacks are one family. The shim's comment says the cache and local callbacks "fire only inside Unbound". In proxy mode they do not fire there either: Unbound's `python-script` is `pfb_upstream_observer.py` only (the observer registers `query_response` and nothing else). `storeQueryInCache` is a no-op, so the proxy also never has a cache hit to report. The stated reason covers not keeping a message cache. It does not cover `reply_local`, and it is wrong that those callbacks still run inside Unbound.
- Scenario: proxy on, DNS reply logging on. A name is looked up twice (the second would have been a cache hit inside Unbound). A pfSense host override / local-data name is looked up. `operate` runs every time; MODDONE calls `get_details_reply("reply", ...)`. `reply_cache` and `reply_local` are never entered.
- Consequence: `dns_reply.log` rows that used to say `cache` or `local` say `reply` (or, for the `reply-x` callback path, are dropped by the python_control/noAAAA filter). Repeat queries are counted and logged as fresh replies. Cache-hit TTL adjustment (`m_type == "cache"` subtracts `time()`) never runs. Local-zone answers are not distinguishable from resolver replies.
- What would settle it: the same repeat query and the same host override with the proxy off and on, and the `m_type` column of `dns_reply.log`.

### 6. UDP checks the upstream reply id; TCP and DoT do not

- Reach: `latent`. Confidence: `likely`.
- Where: [pfb_dns_proxy.py:604](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:604) (`_ReplyCatcher` accepts only `data[:2] == query_id`) and [pfb_dns_proxy.py:653](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:653) (the first framed body is returned). `test_upstream_replies_with_another_id_or_under_2_bytes_are_ignored_until_the_right_one_arrives` pins the UDP side only.
- What is wrong: both upstreams are supposed to return Unbound's reply to this query. UDP ignores a datagram with another id until the timeout. TCP and DoT treat the next length-prefixed message as the reply, whatever id it has.
- Scenario: the TCP stream to Unbound is one message out of step (Unbound writes two messages for one query, or a length prefix is consumed from the wrong place) while the connection is still reused. The next client query on that connection is given the leftover message.
- Consequence: that client is answered with another query's DNS message. UDP would have waited and then SERVFAILed. A timeout on TCP closes the socket, so a mere late reply does not cause this; it takes a desync on a connection that is still open.
- What would settle it: feed `_TcpUpstream` a frame whose DNS id is not the query id and see whether it is returned.

### 7. A DoT flood is logged as a TCP flood

- Reach: `supported`. Confidence: `sure`.
- Where: [pfb_dns_proxy.py:508](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:508). UDP's line is the `datagram_received` warning at line 570, and it names UDP.
- What is wrong: TCP and DoT share `max_tcp_clients` and `_turn_away`. The one log line per burst always says `TCP client limit of N reached`. UDP's overload line names UDP. The shared cap is documented; the log is how an operator tells the members apart, and DoT has no line of its own.
- Scenario: 128 DoT handshakes are in flight (each holds a slot, which the code documents) and another DoT client connects. Plain TCP is idle.
- Consequence: the only warning says the TCP limit was hit. Someone chasing a DoT handshake flood looks at plain port 53.

### 8. IPv6 is a member of the listen/client family and is not pinned the way IPv4 is

- Reach: `supported`. Confidence: `sure` about the test gap. No IPv6 runtime bug was traced.
- Where: `bind` chooses the family with `":" in host` at [pfb_dns_proxy.py:210](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:210). The service adds every configured IPv6 address (`pfblockerng.inc` `pfb_dns_proxy_listen`). Live exchanges in `tests/dns_proxy` use `127.0.0.1` only. IPv6 is pinned for `proxyv2.header`, `parse_hostport`, and `proxy_endpoints` as pure functions.
- What is wrong: "the client's address is what Unbound sees in the PROXYv2 header" is tested for IPv4 UDP, TCP, and DoT. The same behaviour for an IPv6 client, and binding an IPv6 listen address, is not.
- Scenario: the Resolver's saved interfaces include an IPv6 address, which the rc script passes as `--listen`.
- Consequence: an IPv6-only break in bind, `getsockname` (the 4-tuple), or the header the proxy actually sends would not fail these tests. IPv4 would still pass.
- What would settle it: one UDP or TCP query to a proxy bound on `::1`, with the PROXYv2 source checked.

### 9. UDP and TCP do not agree on `IPV6_V6ONLY` when the listen address is `::`

- Reach: `supported`. Confidence: `suspicion`.
- Where: [pfb_dns_proxy.py:213](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:213) (`socket.create_server`, whose `dualstack_ipv6` default is false, so the TCP socket is set v6-only) and line 217 (the UDP socket is created with no `IPV6_V6ONLY` setsockopt).
- What is wrong: the two sockets of one listener are one family. TCP forces v6-only. UDP inherits the OS default. FreeBSD (pfSense) defaults `IPV6_V6ONLY` to 1, so they match there by accident. Linux defaults it to 0, so UDP on `::` also accepts IPv4-mapped clients and TCP does not. The shipped service binds specific addresses, not `::` (`pfb_dns_proxy_listen` says a wildcard is not derived). The CLI accepts `--listen ::`.
- Scenario: `--listen ::` on a host whose IPv6 default is dual-stack. An IPv4 client sends UDP to it and TCP to it.
- Consequence: UDP answers that client (and rewrites the mapped address through `proxy_endpoints`); TCP never accepts the connection. On pfSense the OS default hides this.
- What would settle it: `getsockopt(IPV6_V6ONLY)` on both sockets after `bind("::", ...)`, on FreeBSD and on Linux.

### 10. One oversized observer option drops the whole upstream-block report

- Reach: `hostile`. Confidence: `sure` about the drop. How often a real upstream exceeds the cap was not measured.
- Where: observer builds every option with no cap at [pfb_upstream_observer.py:89](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:89). The proxy rejects the datagram at [pfb_dns_proxy.py:275](/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517/src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:275) (`MAX_REPORT_OPTIONS` 8, `MAX_REPORT_OPTION_HEX` 8192).
- What is wrong: the producer and the consumer are the two ends of one report. The producer sends every EDNS option on the raw upstream response. The consumer, on one option too many or one option over 4096 bytes, throws away the report, including a block EDE that sat beside the large option. The first such datagram is logged; later ones are silent (`_malformed_reported`).
- Scenario: a forwarding upstream adds a ninth EDNS option, or one option bigger than 4096 bytes (padding, or a large TCP upstream answer), on a response that also carries EDE 15/17 or the NXRA bit pattern the module classifies as an upstream block.
- Consequence: that block is not logged and the Upstream counter does not move. Ordinary smaller reports still work. A client of the proxy sees the same Unbound reply either way; the loss is the module's upstream-block signal.

## Inventory

Verdicts are against obligations 1 (listed everywhere), 2 (does every sibling job, or a stated reason), 3 (a behaviour added to one member reaches the others), 4 (same meaning at the shared interface), 5 (tested alike). "Holds" means the code was read.

### Client transports — UDP, TCP, DoT

Enumerated in the module docstring (limits), `serve` / `bind_all` (`udp=True` for plain, `udp=False` for DoT), `serve_listeners`, and the rc line in `pfb_dns_proxy_service` (`--dot` only when the saved Resolver had DoT).

| Job | UDP | TCP | DoT | Verdict |
| --- | --- | --- | --- | --- |
| Bind per address, skip and warn, exit only if no plain socket | yes | yes | same `bind_all`; failure does not take down plain listeners | Holds. Reason is written in `serve` and `bind_all`, and `test_listen_errors.py` covers a DoT address that fails and DoT that binds nowhere. |
| Cap | 512 in flight, drop the datagram | 128 connections, close unread | same 128, close before the handshake; handshake holds the slot | Holds for the shared cap (docstring lines 48–50). The DoT log text is candidate 7. |
| Idle / handshake time | none (datagram) | `TCP_IDLE_TIMEOUT` 30s on read and on the client `drain` | same idle timeout, plus `TLS_HANDSHAKE_TIMEOUT` 10s | Holds. A datagram has no connection to idle. DoT's extra deadline is stated. `test_connection_limits.py` runs the cap and the idle timeout on both TCP and DoT (`listener` params `tcp` and `dot`) and has DoT-only handshake tests. |
| Client address in PROXYv2 | `proxy_endpoints` + `tcp=False` | `tcp=True` | `tcp=True`, peer taken before `start_tls` | Holds. DoT forwarded as TCP is stated ("like a TCP one"). IPv4 is what the live tests use (candidate 8). |
| Query handling | `resolve` | `resolve` | `resolve` | Holds. FORMERR, drop-QR, and SERVFAIL-on-silence are in `resolve`, so they cannot diverge by transport. `WireError` on the upstream reply is caught inside `resolve` (`except Exception`); it does not escape into `_tcp_client`'s `except OSError` or into `_handle`. The pre-walk's note about that is not a defect. |
| Overload flag cleared only at zero | inflight hits 0 | last client leaves | same flag as TCP | Holds. One line per burst until the pool is empty, on purpose; the connection-limit test states it "as for UDP". |
| Cleanup | `finally` drops inflight | `finally` closes upstream and writer and drops the slot | same `finally` | Holds. |

### Upstream forwards — `_forward_udp` vs `_TcpUpstream` (DoT uses the TCP one)

| Job | UDP | TCP/DoT | Verdict |
| --- | --- | --- | --- |
| PROXYv2 once per client | new socket, header in front of each datagram | header once, on connect | Holds. A datagram has no connection to attach it to. |
| Reply id | must match `wire[:2]` | first frame | Candidate 6. |
| Timeout | one `wait_for` | per stage, plus unbounded `drain`, plus one retry | Candidate 1. |
| Dead connection | n/a | one fresh try if the failure was on a reused socket; a failure of the new socket returns None | Holds. The comment at line 657 states the one retry. UDP has no idle connection to revive. |
| Silence becomes None, then SERVFAIL | yes | yes | Holds. Both return None on `TimeoutError` / `OSError`; `resolve` maps None to SERVFAIL in both modes. |

### Opcode — QUERY vs everything else

| Job | opcode 0 | opcode 1–15 | Verdict |
| --- | --- | --- | --- |
| Count check, parse, module | yes | skipped, raw forward | Candidate 4. |
| Same in `--no-module` | yes | same skip, then the no-module forward | Holds that the two modes share the skip. The skip itself is the candidate. |

### Replies — relayed Unbound bytes vs proxy-built (`_answer`, `_error`, chase)

| Job | Relay | Built | Verdict |
| --- | --- | --- | --- |
| Bytes | Unbound's datagram, including OPT options and TC | new message; OPT is DO plus size 1232; no TC | Candidates 2 and 3. |
| RD, CD, question case | whatever Unbound sent | RD and CD copied from the query; question echoed | Holds for the built path. `_error` and `_answer` both copy RD and CD. Test `test_block_answer_keeps_the_client_case_clears_rd_and_echoes_edns` only checks that an OPT exists, not the options or the size. |
| Rcode | raw | `return_rcode != 0` becomes a bare `_error` (NXDOMAIN included); NOERROR with a message goes through `_answer` | Holds. The comment matches the module's bare-NXDOMAIN path (`dnsbl.nxdomain` sets `return_rcode` and no message). SERVFAIL selects `reply_servfail`; any other rcode selects `reply`. That matches the two callbacks the module uses for those rcodes. |
| EDNS on the chase query vs the client's query | client's bytes | RD only, `_edns_for` | Candidate 3. CD cleared is the same choice: `test_the_first_upstream_query_is_the_clients_own_bytes_and_the_chase_is_a_fresh_recursive_one` pins flags other than RD as 0, and both queries share the client's PROXYv2 header (`test_the_chase_reaches_unbound_behind_the_same_proxyv2_header`). Identity matches. The option list does not. |

### Chase failure modes

Silence (`wire is None`), empty answers, NXDOMAIN, and a SERVFAIL rcode all become `answers == []` (or a message with no A/AAAA), and the module's baked address runs. Tests cover nodata, nx, servfail, and silent. An unparseable chase reply raises inside `resolve`'s `except Exception` and the client gets SERVFAIL with no baked address. The comment on line 401 states that, as the same policy as an unparseable ordinary reply. Holds: the reason is written there. TC with a partial A is not one of these empty outcomes; it is candidate 2.

A second `MODULE_RESTART_NEXT` is not chased. The comment and `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail` state that. Holds. Unbound's iterator would keep going; this member is documented as one chase because the module plants one CNAME and Unbound resolves the target.

### Inplace callbacks — reply, reply_cache, reply_local, reply_servfail, query_response

| Member | Registered | Fired by the proxy | Verdict |
| --- | --- | --- | --- |
| reply | yes | `_send`, when rcode is not SERVFAIL | Holds for ordinary and NXDOMAIN replies. |
| reply_servfail | yes | `_send`, when rcode is SERVFAIL | Holds. `test_servfail_goes_to_the_servfail_callback_not_the_reply_callback`. |
| query_response | yes | `relay_upstream_response` only, from the observer datagram | Holds. The relayed client reply is Unbound's rebuilt message; the docstring says the raw signal is the observer's job. Field pass-through (client, qname, qtype, wire flags, option code and data) was read on both sides. qclass is not in the report; `query_info` defaults to IN. The module's classifier uses flags, EDE, qname, qtype, and client, not qclass. Holds for what the callback reads. Empty client becomes `127.0.0.1` inside `_client_ip_from_qstate` because `addr` is falsy; the module does that itself. |
| reply_cache | yes | never | Candidate 5. |
| reply_local | yes | never | Candidate 5. |

`fire_reply_callback` and `fire_query_response` both log a raising callback and continue. Holds: the two fire paths match each other, and the comments cite pythonmod.

### Module events — NEW, PASS, MODDONE, RESTART_NEXT, WAIT_SUBQUERY, ERROR, FINISHED

The proxy sends NEW, and MODDONE after a reply or a chase. PASS is not sent. `pfb_unbound.operate` treats PASS like NEW (`event == NEW or event == PASS`), and nothing else in that file looks at PASS alone. Holds. `inform_super` returns True and the module never sets `MODULE_WAIT_SUBQUERY` (the name is imported only under `TYPE_CHECKING`). A WAIT_SUBQUERY result would become SERVFAIL because only FINISHED is sent. Holds: nothing asks for it. RESTART_NEXT is candidate 2's family, one chase, reason stated. ERROR and a non-FINISHED state become SERVFAIL in `_send`. Holds.

### Modes — module on vs `--no-module`

Listeners, DoT, caps, timeouts, `--user`, header checks, opcode forward, and silence→SERVFAIL are shared (`resolve` and `serve`). The module mode adds DNSBL, MODDONE, the chase, and the observer socket. `--no-module` skips those on purpose (docstring lines 25–28 and 745–749: no import, no chdir, no socket). Holds. `test_no_module.py` repeats the UDP, TCP, and DoT forward and both caps without a module.

### Address families — IPv4 and IPv6

`proxyv2.header` rejects mixed families; `proxy_endpoints` unmaps IPv4-mapped addresses, strips a zone id, and rewrites a local address of the other family to the unspecified address. That rewrite is stated in the docstring and pinned by `test_proxy_endpoints_share_one_family_and_drop_scope_ids`, including `::ffff:` and `fe80::1%eth0`. Holds. `parse_hostport` takes the last colon, so `[::1]:5353` and `2001:db8::1:5353` both yield a host and a port; pinned for the bracket form. Holds. Live IPv6 is candidate 8. `::` v6-only is candidate 9. The service's `--user unbound` plus mode 0600 on the observer socket matches Unbound's uid; the CLI default (keep the starting uid) would leave a root-owned socket that Unbound cannot send to. The rc script always passes `--user unbound` (`pfblockerng.inc` line 4061). Holds for the shipped service. The docstring example at the top of `pfb_dns_proxy.py` omits `--user`; that invocation is the CLI default, not the service.

### RR types

Three tables in `dnswire.py`: `_TYPE_NAMES` (display), `_NAME_LAYOUTS` (RFC 1035 names that may be compressed), `_TEXT_RDATA` (A, AAAA, CNAME, TXT, SOA). The shim's `RR_TYPE_*` list matches the names `pfb_unbound.py` imports. The module's `rr_types` also includes ANY, DNAME, SIG, MX, NS, PTR, SRV, TXT, 64, 65. Those extra types are queries, not text RRs the module builds. A block of a type with no address is a SOA in the authority section, and SOA is in `_TEXT_RDATA`. A and AAAA (and ANY) are sinkhole addresses, also in `_TEXT_RDATA`. CNAME and TXT are the SafeSearch and python_control texts. Holds: the text table is the set the module actually appends, and `test_rr_from_text_builds_the_wire_rdata` covers each of those five. Compression expansion is only the RFC 1035 layouts; `test_parse_keeps_rdata_of_types_that_may_not_be_compressed` pins SRV as raw. Holds for parse. The chase re-encodes answer-section rdata of every type (`[cname, *answers]`). A compressed name in a type outside `_NAME_LAYOUTS` (RRSIG signer, if a server compressed one despite RFC 4034) would be copied into a different packet. Not filed on its own: RFC 4034 forbids compressing the RRSIG signer, and this was not checked against Unbound's encoder. It rides along with candidate 2 if a truncated signed answer is re-encoded.

### Observer report limits vs the sender

Socket name `pfb_upstream.sock` agrees (`OBSERVER_SOCKET` and `SOCKET`); `test_the_observer_and_the_proxy_agree_on_the_socket_name`. Holds. Caps disagree: candidate 10. qname length 1024 covers a worst-case escaped name (under about 1016 characters). Holds, from the length arithmetic, not from a test.

### Logging helpers

`log_info` / `log_warn` / `log_err` share `_log` to `sys.__stderr__`. Holds. Overload uses `log_warn` once per burst on UDP and on TCP/DoT. The wording gap is candidate 7.

## Outside my lens

- A zero-length TCP frame completes a read and refreshes `TCP_IDLE_TIMEOUT`, so a client that drips empty frames keeps a slot; that is what an idle timeout means, and Unbound's `tcp-idle-timeout` is the stated model.
- `storeQueryInCache` returns True and stores nothing, so SafeSearch always takes the chase rather than the baked-on-failed-store path. That is why the chase exists.
- An upstream reply's QR bit is not checked before relay, on either transport, so it is not a split between siblings.

## Not checked

- Unbound `mesh.c` / `error_encode` were not opened. NXDOMAIN-in-the-flags and which callback fires for a local-zone answer are taken from the shim comments and from `pfb_unbound.py`, not from the Unbound version pfSense ships. Candidate 5's "what would settle it" is the log column, which does not need that source.
- Python's default TLS 1.2+ cipher list was not compared with the Unbound build pfSense ships. `server_context` sets the protocol floor and the certificate chain only.
- Whether Unbound answers a non-QUERY opcode with records (candidate 4, second half).
- `IPV6_V6ONLY` was not read off a live socket (candidate 9).
- No test file was executed.
