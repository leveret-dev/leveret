# Sibling parity (run B)

Checkout `pfb-3517`, head `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Scope: `tests/dns_proxy/` then `src/usr/local/pkg/pfblockerng/dns_proxy/`, each walked from the last path to the first. Pre-walk read: `out8-grok/B/prewalk-sibling-parity.md` (scout only; every lead below was re-read).

## Candidates

### 1. `--timeout` is one deadline for UDP and several, plus an unbounded write, for TCP and DoT

- Reach: `default`. Confidence: `sure`.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:613` (`_forward_udp`) and `:642` (`_TcpUpstream.__call__`). DoT uses `_TcpUpstream` (`:531`).
- Scenario: `--timeout` is 5 (the default). A TCP or DoT client asks for a name the module forwards. Unbound accepts the upstream TCP connection and then stops reading, or trickles the 2-byte length and then the body. The same silence on UDP is one `wait_for` around the reply.
- Consequence: The UDP client is answered SERVFAIL when the timer fires, and the in-flight slot is released in `_UdpServer._handle`'s `finally`. The TCP/DoT client stays in `drain()` with no timer (`:652`), then gets a full timeout on the length and another on the body (`:653`). A connection that was already open and then fails is tried once more (`:643`), so the wait happens twice. That client holds one of the 128 TCP/DoT slots the whole time. A stuck Unbound can pin those slots until the process is restarted. The help text says the flag is "seconds to wait for Unbound before answering SERVFAIL" (`:15`, `:678`).
- Reasoning: UDP wraps send plus the matching reply in one `wait_for(..., timeout)`. TCP applies `timeout` only to `open_connection`, the 2-byte read, and the body read. `drain()` of the proxy header and the query is not wrapped. `TimeoutError` is an `OSError` on 3.11, so it is caught, but only after each timed step has already used a full timeout.

### 2. A dropped TCP or DoT query stalls the client; the same drop on UDP is just silence

- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:334` (`resolve` returns `None`) and `:543` (`_tcp_client` writes only when `reply is not None`). UDP: `:582`.
- Scenario: A TCP or DoT client sends a length-prefixed payload shorter than 12 bytes, or a message with the QR bit set. `resolve` returns `None` so the packet is not answered (the comment says this avoids reflection). The handler then loops back to `readexactly(2)`.
- Consequence: The client is waiting for a reply on this connection. The proxy is waiting for the next query. Neither side proceeds until `TCP_IDLE_TIMEOUT` (30s) closes the server read, or the client gives up. A UDP client gets no datagram and can resend at once. FORMERR and SERVFAIL on the same TCP connection are written back; only the `None` branch leaves the stream half-open. The reflection reason applies to UDP, where an answer can be sent to a forged source. On an accepted TCP/DoT socket the peer is already the client, and skipping the write blocks that client.
- Reasoning: Both transports share `resolve`. `_tcp_client` treats `None` as "do not write" and keeps the connection. `_UdpServer._handle` treats `None` as "do not `sendto`", which ends the exchange.

### 3. `HOST:PORT` does not mean the same thing for IPv6 as for IPv4

- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:179` (`parse_hostport`), used for `--upstream` at `:689`.
- Scenario: The operator sets `--upstream ::5353`, `--upstream ::1`, or `--upstream 2001:db8::1`. The bracketed forms `[::1]:5353` and `[::]:5353` are fine. An IPv4 value with no port (`127.0.0.1`) is rejected at startup.
- Consequence: Those IPv6 values are accepted. `::5353` becomes host `:` port 5353. `::1` becomes host `:` port 1. `2001:db8::1` becomes host `2001:db8:` port 1. Startup succeeds. Every forwarded query then goes to that broken host (or fails connect and becomes SERVFAIL) instead of the process exiting with "expected HOST:PORT". Unbracketed `::1:5353` happens to be host `::1` port 5353, so some IPv6 literals work and some silently lose their last hextet. I confirmed the splits by running the same four lines.
- Reasoning: `rpartition(":")` always treats the last colon as the port. That matches IPv4, which has no colon in the host. It does not match an unbracketed IPv6 literal. The only IPv6 case the tests pin is `[::1]:5353` (`tests/dns_proxy/test_frontend_e2e.py:384`).

### 4. UDP synthesized answers are never truncated and never set TC; TCP and DoT carry the full message

- Reach: `supported`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py:256` (`_answer`), `:399` (chase re-encode), `:584` (`sendto` of whatever `resolve` returned). No size check on the UDP path.
- Scenario: A UDP client asks a SafeSearch CNAME name. The chase reply is large (DNSSEC, or a near-512-byte answer to a client that sent no OPT). The proxy prepends the planted CNAME, re-encodes, and `sendto`s the result. The same client over TCP or DoT gets a length-prefixed copy of that message.
- Consequence: The UDP client can receive a datagram bigger than 512, or bigger than the buffer size it advertised, with TC clear, so it does not retry over TCP and can drop the answer. A relayed Unbound reply is Unbound's own bytes, which Unbound truncates and marks TC. Local block answers are small (one A or AAAA, or a short SOA); the chase is the path that grows.
- Reasoning: `_answer` and the chase build one message and return it. `_UdpServer` sends it. Nothing reads the query's OPT class or sets `dnswire.TC`. What would settle it: one chase answer whose encoded size exceeds the client's advertised UDP size, compared with Unbound's own reply for that target.

### 5. Synthesized replies do not echo EDNS options; relayed replies keep them

- Reach: `default`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:245` (`_edns_for`), used by `_error` (`:250`) and `_answer` (`:256`). Relay keeps the upstream bytes at `:374` and `:414`.
- Scenario: A client sends a cookie, ECS, or any other EDNS option, plus a UDP size other than 1232, on a name the module answers itself (DNSBL block, NODATA SOA, noAAAA, TXT control, SafeSearch bake) or on a query the proxy turns into FORMERR or SERVFAIL.
- Consequence: The client gets one empty OPT: UDP size forced to 1232, DO bit copied, option bytes gone. The same client's query for an allowed name is relayed with the original options, including a cookie Unbound echoed. The docstring at `:251` says the error reply has "EDNS echoed". Only the DO bit is. A client that treats a missing cookie echo as a spoof, or a tool that compares block answers with allowed answers, sees different EDNS on the two paths. This is the same on UDP, TCP, and DoT; the split is synthesized versus relayed.
- Reasoning: `make_opt` (`dnswire.py:123`) builds an OPT with `rdata == b""`. `from_message` even strips OPT from upstream messages before the module sees them (`unbound_shim.py:255`), and `_answer` then adds the empty one back.

### 6. Cache hits and local-data answers are logged as ordinary replies

- Reach: `default`. Confidence: `sure`.
- Where: `pfb_unbound.py:7690` (MODDONE always calls `get_details_reply("reply", ...)`), `pfb_dns_proxy.py:372` (the proxy runs that MODDONE for every forwarded answer), `pfb_dns_proxy.py:411` (fires only `reply` or `reply_servfail`). `unbound_shim.py:7` says cache and local callbacks "fire only inside Unbound".
- Scenario: An allowed name is answered by Unbound from its message cache, or a pfSense host override / local-data name is answered by Unbound. The proxy forwards, Unbound replies, `operate(MODDONE)` runs.
- Consequence: `dns_reply.log` records `m_type` `reply`, not `cache` or `local`. Inside Unbound, a cache hit is served before `operate` and is logged only by `inplace_cb_reply_cache` (`pfb_unbound.py:3849`), which forces `q_type` to the query type (`:3502`) and, when the TTL is a 10-digit unix timestamp, rewrites it to seconds remaining (`:3638`). The proxy path uses `get_o_type`, so the logged type is the first answer rrset: a CNAME chain is logged as CNAME rather than the type the client asked. Host overrides show up as replies, not local. Counters that split cache / local / reply mis-count. The shim's note explains why the proxy never calls those two callbacks; it does not keep the log kind the same. Block answers are not this bug: those are module `return_msg`s, and both modes log them through the reply path.
- Reasoning: I read `get_details_reply` (`pfb_unbound.py:3480`) and the five registrars (`unbound_shim.py:103`). The proxy's `_send` never passes `"reply_cache"` or `"reply_local"`.

### 7. The SafeSearch chase drops the upstream rcode and the authority section

- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:400`.
- Scenario: A SafeSearch CNAME has no baked address for the queried type (the `nobaked.example` shape in `tests/dns_proxy/frontend_constants.py:44`) and the target name is NXDOMAIN or SERVFAIL, not an empty NOERROR. `nx.example` in the tests has a baked address, so the module overwrites the rcode to NOERROR and hides this. `nobaked.example` chases `nodata-target.example.`, which is in the fake zone as an empty list, so FakeUnbound answers rcode 0 (`frontend_helpers.py:120`).
- Consequence: The client gets NOERROR and a lone CNAME, with no SOA. The iterator inside Unbound would leave NXDOMAIN or SERVFAIL on `qstate.return_rcode` and the authority SOA on the message; when the module declines to bake (`_safesearch_baked_fallback` returns False, `pfb_unbound.py:7296`) it finishes with that rcode. The proxy never copies `dnswire.parse(wire).rcode` or `.authority` onto the qstate, and the planted message's rcode stays the default NOERROR. A target that is a true NODATA (rcode 0, empty answers) matches. A target that fails does not.
- Reasoning: Line 401 keeps `.answers` only. `return_rcode` is not assigned in `_chase_cname`. The module sets NOERROR only when it bakes or when it sees an address (`:7305`, `:7344`).

### 8. A report of an upstream block is all-or-nothing, and the size cap is justified as a UDP reply

- Reach: `supported`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py:95` (`MAX_REPORT_OPTION_HEX`, comment "more than an upstream UDP reply holds"), `:282` (one bad option rejects the report), `pfb_upstream_observer.py:89` (every option of every upstream response, TCP or UDP, is put in one datagram).
- Scenario: Forwarding is on, so Unbound runs the observer. An upstream answer that the module would classify as a block (EDE 15/17, or NXRA) also carries one EDNS option whose data is more than 4096 bytes, which a TCP upstream response can, or the JSON datagram is larger than the Unix socket accepts.
- Consequence: The proxy logs one warning and ignores the report (`:426`), or the observer's `sendto` raises `OSError` and is swallowed (`pfb_upstream_observer.py:93`). The client still gets Unbound's answer. The upstream block is not logged, not counted, and does not trip the forwarding gate. The same block with only a small EDE is logged. Tests pin the cap (`tests/dns_proxy/test_upstream_observer.py:263`) and do not pin a small EDE sitting beside an over-cap option.
- What would settle it: the largest EDNS option Unbound will put on `edns_opts_back_in_iter` for a TCP upstream response, and the Unix datagram limit of the pfSense kernel the proxy runs on.

### 9. DoT clients that hit the shared cap are logged as TCP

- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:505` (`_turn_away`). The cap is shared (`:90`, and `serve_listeners` uses one `_clients` set for plain TCP and DoT).
- Scenario: 128 DoT connections are open (or a mix that sums to 128). The next DoT client is closed before the handshake, which is what the tests require.
- Consequence: The only line is "TCP client limit of 128 reached". UDP's overload line names UDP and the in-flight count (`:570`). An operator who sees DoT clients reset, and whose plain TCP listener is idle, is told TCP is full.
- Reasoning: `_turn_away` hardcodes the word TCP. Nothing in the handler looks at `context` to say DoT. The shared cap itself is documented; the label is not.

### 10. TCP and DoT accept the next upstream message without checking it is the reply to this query

- Reach: `supported`. Confidence: `suspicion`.
- Where: `pfb_dns_proxy.py:653` versus `_ReplyCatcher` at `:604`.
- Scenario: On the reused upstream TCP connection, the next length-prefixed message is a complete DNS message whose id (or QR bit) is not this query's. UDP ignores a datagram whose first two bytes are not the query id until the timeout, then SERVFAILs (`tests/dns_proxy/test_hostile.py:374`).
- Consequence: The TCP or DoT client is given that message as its answer. The retry path closes the socket before a second attempt, so a timeout does not leave the stale response on the new connection. The remaining case is a wrong message on a live connection.
- What would settle it: whether Unbound, with one query in flight on a proxy-protocol TCP connection, can emit any framed message other than that query's response.

## Inventory

Obligations: (1) member appears in every enumeration of the family (2) each member does every job its siblings do, or a stated reason accounts for the gap (3) what the change gives one member, every member that needs it gets (4) the shared interface means the same thing for every member (5) a behaviour pinned for one member is pinned for the others that have it.

### Client transports UDP, TCP, DoT

Enumerations read: module docstring `:1` and `:48`; CLI `--port`, `--dot` `:672`; `Listener` `:189`; `serve_listeners` `:470`; `serve` `:724`; startup log `:750`; tests `test_frontend_e2e.py` (UDP+TCP sockets), `test_dot.py`, `test_connection_limits.py` (parametrized tcp/dot), `test_no_module.py`, `test_integration_unbound.py` (DoT client).

| Job | UDP | TCP | DoT | Obligations |
| --- | --- | --- | --- | --- |
| Header checks, module, FORMERR, SERVFAIL, relay | `resolve` | same `resolve` | same `resolve` | (1) holds, all three are in the docstring, CLI, and listen log. (2) holds for the shared function. (4) fails for a `None` return: candidate 2. (5) holds for `resolve` itself (e2e calls it directly); the socket-level SERVFAIL on silence is pinned for UDP only (`test_frontend_e2e.py:456`), not for TCP or DoT. |
| Cap and overload log | 512 in flight, reset when `udp_inflight == 0` (`:567`) | 128 connections, reset when `_clients` is empty (`:553`) | same set and same log as TCP | (2) the reset-when-empty rule is the same; TCP connections live longer, so the flag stays set. That follows from counting connections. (4) fails the log text: candidate 9. (5) holds: UDP cap in `test_hostile.py:146`, TCP and DoT cap in `test_connection_limits.py:187`. |
| Client idle / write bound | none (one datagram) | 30s read and 30s client `drain` (`:539`, `:546`) | same, plus 10s handshake (`:536`) | (2) holds: UDP has no connection to idle. Handshake timeout is DoT-only and stated (`:49`). (5) holds: idle close and handshake are pinned in `test_connection_limits.py`. |
| Upstream wait | one timeout | unbounded `drain` plus per-read timeouts | same as TCP | (4) fails: candidate 1. (5) the UDP socket silence test does not cover TCP/DoT. |
| PROXYv2 client | `tcp=False` (`:580`) | `tcp=True` (`:531`) | `tcp=True`, peer taken before `start_tls` (`:526`) | (2) holds: DoT is TCP, so the stream bit is the sibling that matches. Peer-before-handshake is still the TCP peer. (5) UDP and TCP headers pinned (`test_frontend_e2e.py:402`); DoT header pinned (`test_no_module.py:150`, `test_dot.py`). |
| Reply id check | `_ReplyCatcher` | not checked | not checked | (4) fails as a suspicion: candidate 10. (5) pinned for UDP only. |

### Upstream forwarders `_forward_udp` and `_TcpUpstream`

| Job | UDP | TCP (and DoT) | Obligations |
| --- | --- | --- | --- |
| OSError / EMFILE opening the upstream socket | returns `None` (`:621`) | `open_connection` OSError returns `None` on a fresh connection (`:655`) | (2) holds, I read both. (3) holds: both become the same SERVFAIL in `resolve` (`:349`, `:361`). (5) does not hold: `test_hostile.py:179` patches `create_datagram_endpoint` only. |
| Silence | `None` after one timeout | `None` after the steps in candidate 1 | (4) fails: candidate 1. |
| Idle upstream close | new socket every query | one retry if the failure is on a reused connection (`:657`) | (2) holds: the retry is stated in the comment and pinned (`test_hostile.py:279`). UDP has nothing to reuse. |
| Proxy header | every datagram | once per connection (`:650`) | (2) holds: that is how proxy-protocol v2 is defined for datagrams versus streams. Pinned for TCP reuse (`test_frontend_e2e.py:433`) and for the SafeSearch chase (`test_safesearch.py:266`). |

### Address families IPv4 and IPv6

Enumerations: `proxyv2.header` (`proxyv2.py:12`); `proxy_endpoints` (`pfb_dns_proxy.py:170`); `bind` (`:210`); `parse_hostport` (`:179`); tests `test_proxyv2.py:21` (all four of v4/v6 and udp/tcp) and `test_frontend_e2e.py:336`.

| Job | IPv4 | IPv6 | Obligations |
| --- | --- | --- | --- |
| PROXYv2 header | family `0x10`, 4-byte addresses | family `0x20`, 16-byte addresses | (1)(2)(4)(5) hold: one function, both families tested, mixed families rejected (`test_proxyv2.py:43`). |
| Mapped addresses and scope ids | unchanged | `::ffff:x` becomes IPv4; `%zone` stripped; other-family local becomes `0.0.0.0` or `::` | (2)(4) hold: stated in the docstring (`:171`) and pinned (`test_frontend_e2e.py:336`). |
| `bind` family | `AF_INET` when the host has no colon | `AF_INET6` when it has a colon (`:210`) | (2) holds for numeric addresses. (5) live listeners in tests are `127.0.0.1` only. I did not bind an IPv6 socket. |
| `--upstream` grammar | `a.b.c.d:port`; missing port is an error | last colon is the port unless the host is bracketed | (1) the CLI says `HOST:PORT` for one upstream, not per family. (4) fails: candidate 3. (5) only the bracketed form is pinned. |

### Plain listeners versus DoT listeners (bind failure)

`bind_all` (`:230`) skips a bad address for both. `serve` (`:729`) raises `ListenError` only when no plain UDP+TCP address bound. DoT that binds nowhere, or whose certificate cannot be loaded (`:696`), leaves plain DNS up. Stated at `:37` and `:44`. Tests: `test_listen_errors.py:107` (plain), `:137` (DoT), `:156` (DoT nowhere), `:180` (bad certificate).

(1) holds. (2) holds: the difference is stated and the tests pin both. (3) holds: per-address skip was given to both. (4) holds: "skip this address" means the same; "nothing left" means exit 1 for plain and "DoT off" for DoT, and that second meaning is stated. (5) holds.

### Synthesized reply versus relayed reply

Synthesized: `_error`, `_answer`, chase re-encode. Relayed: `relay = upstream_reply` when the module does not change the message (`:373`).

| Job | Synthesized | Relayed | Obligations |
| --- | --- | --- | --- |
| Bytes | rebuilt; RD and CD copied; RA set; AA from the module message | upstream bytes unchanged | (2) holds for flags the tests pin (`test_frontend_e2e.py:65`, `:149`). |
| EDNS | DO bit only, size 1232, no options | whatever Unbound sent | (4) fails: candidate 5. |
| UDP size / TC | no truncation | Unbound's packet, which may have TC | (4) fails on UDP: candidate 4. TCP/DoT can carry either. |
| Callback | `reply` or `reply_servfail` (`:411`) | same `_send` | (2) holds for those two kinds. |

### Inplace callbacks `reply`, `reply_cache`, `reply_local`, `reply_servfail`, `query_response`

Enumerations: `unbound_shim.py:103` and `__all__`; `pfb_unbound.py:1558` registers all five; tests `test_unbound_shim.py:84`.

| Kind | Fired by the proxy | Obligations |
| --- | --- | --- |
| `reply` | yes, for rcode other than SERVFAIL | (5) pinned (`test_frontend_e2e.py:111`). |
| `reply_servfail` | yes, when rcode is SERVFAIL | (5) pinned (`test_frontend_e2e.py:311`). |
| `query_response` | yes, on an observer datagram (`:420`) | (3) holds: the observer exists so this one still runs while the module runs in the proxy. Pinned (`test_upstream_observer.py:192`). |
| `reply_cache`, `reply_local` | never | (1) they are registered and stored. (2) the shim says they fire only inside Unbound. That does not keep the log kind: candidate 6. (5) only the registrar test mentions them. |

`query_response` registration failure in `pfb_unbound.py:1578` is defensive (log and continue) while the other four abort `init_standard`. That is pre-existing in the shipped module, and the comment states why. The new observer also continues if its own `register_inplace_cb_query_response` fails (`pfb_upstream_observer.py:55`), with a warning. (2) holds for the observer versus that one callback.

### Module mode versus `--no-module`

`resolve` (`:347`) forwards after the same header, opcode, count, and parse checks, and SERVFAILs on silence with the same warning. No `operate`, no callbacks, no observer (`serve` `:745`). Stated at `:25`. Tests: `test_no_module.py` covers forward, FORMERR, drop, UDP, TCP, DoT, both caps, and "observer only with a module".

(1)(2)(3)(4) hold: the docstring lists listeners, DoT, caps, timeouts, and `--user` as shared, and the code uses the same `Frontend`. (5) holds for those jobs. SafeSearch and DNSBL are absent in this mode on purpose.

### SafeSearch chase versus Unbound's iterator

The proxy's `_chase_cname` is the stand-in for `MODULE_RESTART_NEXT` (`:384`). A and AAAA are both chased and both baked; pinned (`test_safesearch.py:116`, `:213`). Other qtypes are not chased; pinned (`:182`). One restart only; a second becomes SERVFAIL (`:403`, test `:230`). Planted-CNAME check fails closed (`:394`).

(2) fails where the chase keeps only answer RRs and not the rcode: candidate 7. (3) the chase is given the client's DO bit and the same PROXYv2 header (`test_safesearch.py:173`, `:266`); UDP sends a second header, TCP reuses the connection. That matches "same client". (5) the socket chase test is UDP and TCP, not DoT; DoT uses the same `_TcpUpstream`, so the header reuse is the TCP one. I did not treat that as a second implementation.

`storeQueryInCache` returning True (`unbound_shim.py:110`) is what makes the module ask for the restart. The proxy then reads `return_msg`, not a cache. The module's "store failed, bake instead" path does not run. That is required for this chase, and the comment in the shim says the cache is not modelled. Not a separate candidate.

### RR types the codec builds from text, and name-bearing rdata

Text builders (`dnswire.py:357`): A, AAAA, CNAME, TXT, SOA. Those are the types `pfb_unbound.py` actually appends (A, AAAA, CNAME, TXT, SOA). MX is rejected on purpose (`test_dnswire.py:143`). NS, PTR, SRV, MX queries that the module blocks become a SOA, which is a supported builder. ANY is two appends (A and AAAA) in the module, not a text type.

Name layouts (`dnswire.py:61`): NS, MD, MF, CNAME, SOA, MB, MG, MR, PTR, MINFO, MX. Expansion is one loop. CNAME, MX, and SOA are pinned (`test_dnswire.py:75`). SRV is pinned as "do not expand" (`:89`).

(1)(2)(4) hold for the types the module writes: I read each builder. (5) holds for A, AAAA, CNAME, TXT, SOA. MD, MF, MB, MG, MR, MINFO, NS, PTR share the loop and are not each pinned; I am not filing that as a product defect because the loop does not branch on those types beyond the layout tuple.

### Observer versus `pfb_unbound` as Unbound python modules

Both implement `init_standard`, `deinit`, `inform_super`, `operate`. The observer is pass-through: NEW and PASS wait, MODDONE finishes, anything else (including reply) is `MODULE_ERROR` (`pfb_upstream_observer.py:70`). Pinned (`test_upstream_observer.py:146`). `inform_super` returns True, as the module's does (`pfb_unbound.py:4033`). `deinit` closes the socket. Init failure to open a socket still returns True so Unbound starts; stated at `:54`.

(1)(2) hold: it is not supposed to do DNSBL. (4) the socket name is the same constant; pinned (`test_upstream_observer.py:165`). (5) holds for the events the test lists.

### Query opcodes and "drop versus answer"

Opcode other than 0 is forwarded on every transport (`:337`), before the module. Pinned once on `resolve` (`test_frontend_e2e.py:192`) and the code is shared. (5) holds because there is one implementation. QR and short packets: candidate 2.

## Outside my lens

None. The gaps I could attach to a mechanism are the candidates above.

## Not checked

- I did not run the suite. I did run the four-line `parse_hostport` splits for candidate 3.
- I did not bind an IPv6 socket or open a live DoT session.
- pfSense `unbound.inc` is not in this checkout. I did not compare DoT settings beyond `sslcertref`, `tlsport`, and the stated skip of `enablessl` (`pfsense_dot.py:3`).
- I did not read Unbound's `error_encode` or mesh callback sources. Candidate 5 compares the proxy to its own relay path and to its docstring; candidate 6 compares it to `get_details_reply` in this tree.
- I did not measure the FreeBSD Unix datagram limit (candidate 8).
- Name-layout types other than CNAME, MX, SOA, and SRV were read as the shared loop only; I did not build a packet for each.
