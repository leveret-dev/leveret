# State consistency — run A

Pre-walk read: `out8-grok/A/prewalk-state-consistency.md`. Checkout `pfb-3517` at `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Python proxy only; PHP/rc cited where they are the other side of a holder.

## Candidates

1. reach: supported. confidence: sure. `pfb_dns_proxy.py:401` (`_chase_cname`) and `:377-381` (`resolve`). What is wrong: a chase payload that `dnswire.parse` rejects is not treated as "no address". Scenario: SafeSearch CNAME redirect, Unbound returns a TCP body of length 0 or any datagram/segment that raises `WireError` (short header, forward compression pointer, rdata overrun). `wire is None` (timeout, silence) leaves the planted CNAME and the module's baked-address pass runs; a parse error is an `Exception`, `resolve` sets `MODULE_ERROR`, then wipes `return_msg` and answers SERVFAIL. Consequence: the client gets SERVFAIL and never the baked SafeSearch address the module would have served for a chase that found nothing. The inline comment calls this SERVFAIL on purpose; the function docstring says a chase that finds nothing leaves the CNAME so the baked pass can run. Those two disagree, and the baked data is dropped.

2. reach: supported. confidence: sure. `pfb_dns_proxy.py:365` (`resolve`). What is wrong: the first upstream reply is parsed before the relay decision, and a parse error discards the bytes. Scenario: the module returned `MODULE_WAIT_MODULE`, Unbound sent a reply the client could use, and `dnswire.parse` raises. The `except` turns the query into SERVFAIL. The byte-for-byte relay (`:373-374`) never runs. Consequence: the client loses Unbound's reply. A timeout (`None`) is the same SERVFAIL, but that reply never arrived; here the reply arrived and was thrown away.

3. reach: supported. confidence: likely. `pfb_dns_proxy.py:399` (`_chase_cname`). What is wrong: the chase query is a new message with flags `RD` only. The client's CD bit is not copied. DO is copied via `_edns_for`; CD is not. Scenario: client query has CD set (DNSSEC checking disabled) and the name is a SafeSearch CNAME. The original query is forwarded as the client's own bytes (CD kept). The chase of the target is sent with CD clear, so Unbound validates it. Consequence: a bogus or indeterminate target becomes a failed chase and then the baked address (or SERVFAIL if the chase body also fails to parse), instead of the unchecked data the client asked for. A client with CD clear is unaffected.

4. reach: supported. confidence: likely. `dnswire.py:61-73` (`_NAME_LAYOUTS`), `pfb_dns_proxy.py:401-402`, `pfb_dns_proxy.py:256-260` (`_answer`). What is wrong: names inside rdata are expanded only for the RFC 1035 types in `_NAME_LAYOUTS`. The chase keeps every answer RR and `_answer` writes `rr.rdata` through unchanged (`dnswire.py:330-333` does not recompress or retarget pointers). Scenario: SafeSearch chase (or any `MODULE_RESTART_NEXT`) whose answer section contains a compressed name in a type that is not in that map. DNAME is the realistic one on an A/AAAA answer; SRV would do the same if it appeared. CNAME, NS, MX, SOA, PTR are expanded, so those pointers are fine. Consequence: the client receives a SafeSearch answer whose uncompressed-looking rdata still holds a compression pointer aimed at the old packet. The name is corrupt. `convert_other` treats a pointer octet as malformed and skips it, so the module can still "see" an address and finish while the wire the client gets is wrong. What would settle it: whether Unbound actually emits a compressed DNAME (RFC 6672 discourages compressing the target) in an A/AAAA answer the chase appends.

5. reach: supported. confidence: likely. `pfb_dns_proxy.py:256-260` and `:399-402`. What is wrong: a reply the proxy builds itself is not bounded by the client's UDP size and never sets TC. `_edns_for` (`:245-247`) keeps only the DO bit and advertises 1232; it does not read the client's OPT class. Scenario: UDP client, SafeSearch CNAME, DO set, chase answer includes DNSSEC RRs (or any answer larger than 512 when the client sent no OPT). The combined message is encoded and `sendto`'d whole. Consequence: the datagram is bigger than the buffer the client advertised. The client drops it or keeps a fragment, and the TC bit that would have told it to retry over TCP is clear. DNSBL sinkhole answers are one address and stay small. What would settle it: the size of a DO chase against the fixture zone versus 512 and versus the client's OPT class.

6. reach: default. confidence: sure. `pfb_unbound.py:7691-7693` and `:3647-3648`; `pfb_dns_proxy.py:411-413`; `unbound_shim.py:346-355`. What is wrong: cache hits and local-zone answers are recorded as ordinary replies. `fire_reply_callback` is only called with `"reply"` or `"reply_servfail"`. Nothing calls it with `"reply_cache"` or `"reply_local"`. Inside Unbound those hits are served before `operate()` and logged with `m_type` `cache` or `local` (`pfb_unbound.py:3637-3643` also rewrites a 10-digit cache TTL). In the proxy every forwarded answer, including one Unbound served from its message cache or from local-data, goes through `operate` MODDONE, which logs `m_type` `"reply"`. Scenario: the same name is queried twice. Unbound fetches upstream once (`test_integration_unbound.py` pins that). The second answer is a cache hit. Consequence: `dns_reply.log` shows two live replies and zero cache/local rows, and the cache TTL conversion never runs. Feed block counters still run, because the proxy always calls `operate` before forwarding (that part does not skip the way Unbound's cache short-circuit does).

7. reach: supported. confidence: sure. `unbound_shim.py:7-11` and `:110-115`; `pfb_unbound.py:7348-7382` and `:7517-7520`; `pfblockerng.inc:12488-12490`. What is wrong: the shim's message cache stores nothing and both calls report success (`storeQueryInCache` returns `True`). Unbound, a different process, keeps its own cache. The proxy forwards the client's query before SafeSearch rewrites it, so Unbound caches the unfiltered answer. The module then thinks the planted CNAME referral and the chased safe answer were stored (`True` is what makes it take `MODULE_RESTART_NEXT` instead of the baked IP). `invalidateQueryInCache` does not remove that entry. `no_cache_store` on a group-policy bypass is also invisible to Unbound. Scenario: LAN client asks for a SafeSearch CNAME or for a name that is only rewritten after the answer arrives; or any local query to Unbound's plain loopback port. The move sets `port: 5354` (plain) and `127.0.0.1@5353` / `::1@5353` (PROXYv2). The proxy listens on 53 and forwards to 5353. Consequence: a client of the proxy is rewritten on the way out, so the LAN answer can still be the filtered one. Anything that reads Unbound's cache or queries port 5354 (unbound-control lookup, a local resolver pointed at 5354) gets the unfiltered address for a name the proxy is sinkholing or SafeSearching. A bypassed client's resolution is cached in Unbound even though the module set `no_cache_store`. A later LAN client is not poisoned by that, because a blocked name is decided in `operate` before the forward. The two holders still disagree for anyone who asks Unbound itself.

8. reach: supported. confidence: sure. `pfb_upstream_observer.py:91-94`; `pfb_dns_proxy.py:420-431`. What is wrong: the observer's `sendto` is non-blocking and `OSError` is ignored. The proxy's warning latch fires only for a report that fails `_upstream_report`, not for a datagram that never arrives. Scenario: a burst of upstream responses fills the Unix datagram buffer, or the event loop is busy in `operate` / logging so `recv` falls behind. Consequence: the client still gets Unbound's rewritten reply (the block or the ordinary answer), but `dnsbl.log` and the sqlite Upstream counter miss the block. The Reports page under-counts. One lost report is the documented "proxy not listening" case; the same path drops reports while the proxy is listening and behind.

9. reach: supported. confidence: likely. `pfb_dns_proxy.py:360-363` and `:420-431`; default `--timeout` 5s. What is wrong: the upstream-block log is not tied to the reply the client was actually sent. The observer fires when Unbound sees the raw upstream response. The proxy logs that on whatever task the datagram handler runs, and separately gives up on the client when `wait_for` hits `timeout`. Scenario: upstream is slower than `--timeout`, or the report arrives and is logged, then the proxy times out before Unbound's reply is read. Consequence: `dnsbl.log` records an Upstream_Block for that client and qname, and the client received SERVFAIL (or, if the reply won the race the other way, the client received the answer and the log line is late). Inside Unbound the callback runs before the client reply is built, so the log and the reply describe one event. What would settle it: a delayed authoritative server and `--timeout` shorter than that delay, then compare the UDP answer with `dnsbl.log`.

10. reach: supported. confidence: suspicion. `pfb_dns_proxy.py:653-654` (`_TcpUpstream.__call__`) versus `:604-606` (`_ReplyCatcher`). What is wrong: a TCP upstream response is "the next length-prefixed blob". The DNS id and the question are not compared to the query just written. UDP matches `data[:2]` to the query id on a socket that has one query in flight. Scenario: the length prefix and the payload get out of alignment once (Unbound sent a non-DNS-framed byte sequence, a previous read consumed the wrong `size`, a zero-length body was accepted). The connection is reused (`:643-658` retries only when the attempt used an already-open connection, and a successful read keeps the socket). Consequence: this client, and every later query on that TCP connection, is answered with bytes that belong to a different message, and `resolve` will relay them if they parse and the module does not replace `return_msg`. What would settle it: a peer that answers with a length-prefixed message whose id is not the id just sent, on a kept-alive connection.

11. reach: supported. confidence: likely. `pfsense_dot.py:62-87` and `:97-114`; `pfb_dns_proxy.py:724`. What is wrong: the DoT certificate, chain, key, and port are read once into `DotSettings` and an `SSLContext` at `serve` start. Nothing watches `config.xml`. Scenario: the operator replaces the Resolver certificate or changes `unbound/tlsport` while the proxy is up. DNSBL list reloads do not restart this process (the zero-downtime path returns before `pfb_dns_proxy_restart` in `pfblockerng.inc`). A certificate save in the pfSense UI was not found in this tree as a proxy restart. Consequence: DoT clients keep the old certificate and port until some other action restarts `pfb_dns_proxy`. A revoked or replaced key stays in the handshake. What would settle it: the cert-manager save path on a pfSense box (not in this checkout) and whether it restarts the proxy.

12. reach: supported. confidence: sure. `pfblockerng.inc:3977-3980` and `:4034-4038`; `pfb_dns_proxy.py:230-238`. What is wrong: the addresses the proxy binds are a snapshot baked into the rc script as `--listen` at apply time. `bind_all` binds that list and skips failures. It does not rescan interfaces. The comment states a new address is not served until the next apply regenerates the script. Scenario: a VIP, DHCP, or alias address appears after the proxy has started, and pfBlockerNG apply does not run. Consequence: clients that send DNS to the new address get no answer from the proxy. An address that went away is skipped and logged; the rest keep serving. The snapshot and the live interfaces disagree until apply.

13. reach: supported. confidence: likely. `pfb_dns_proxy.py:508-514` and `:553-554`; `:567-588`. What is wrong: `tcp_overloaded` and `udp_overloaded` clear only when the client set or the inflight count hits zero, not when the count falls below the cap. Admission itself uses `len(self._clients)` and `udp_inflight`, so a new connection is still accepted or dropped correctly. Scenario: the cap is hit (one log line), one slot frees, the cap is hit again before the last client leaves or the last UDP query finishes. Consequence: the second burst is enforced and not logged. The flag says "we already reported this overload" after the overload has ended and started again.

14. reach: supported. confidence: suspicion. `pfsense_dot.py:50-58`. What is wrong: CA elements are keyed by `refid` in a dict built in document order, so a duplicate `refid` keeps the last `<ca>`. The chain walk uses that entry. Scenario: `config.xml` has two `<ca>` nodes with the same `refid`, and the server cert's `caref` was meant to select the first. Consequence: the DoT chain presented to clients is the other CA's certificate, or a shorter chain if that node's `caref` differs. What would settle it: whether the pfSense cert store can persist two `<ca>` nodes with one `refid`.

15. reach: default. confidence: sure. `pfb_dns_proxy.py:567-571` (`_UdpServer.datagram_received`). What is wrong: once `udp_inflight` is at `max_udp_inflight` (512), the datagram is dropped with no reply and no SERVFAIL. The socket has already delivered it to the process. Scenario: more than 512 UDP queries are in flight, each holding an upstream socket, and another client query arrives. Consequence: that client gets silence and waits out its own timeout. TCP over the cap is closed at accept (`:523-524`), so the client observes a reset. UDP does not. The one log line per burst is candidate 13. The drop itself is separate: a query the proxy took from the kernel is discarded.

## Inventory

Source of truth, how it changes, how the holder hears, then each obligation. "Holds" is from code that was read.

### Client wire → `dnswire.Message` → `module_qstate` → bytes on the wire

- Source: the client datagram or TCP frame. Changes: each query is a new message. Nothing mutates the client bytes in place.
- Holder: `resolve` parses once (`:341-344`), builds one `module_qstate` (`:353-355`) with the parsed qname/qtype/qclass, the unmapped client IP, and the header flags. The reply is either `relay` (the upstream bytes) or `_answer` / `_error`.
- Obligation 1. Holds for the relay path when parse succeeds and the module leaves `return_msg` and `return_rcode` as `from_message` set them (`:373-374` identity plus rcode). The client then observes Unbound's bytes, not a second encoding. Fails when parse raises (candidate 2): the holder drops the source.
- Obligation 2. Holds: `MODULE_ERROR` and non-`FINISHED` clear `return_msg`, `return_rcode`, and `relay` together (`:380-381`) before `_send`. A chase that throws does this too, which is candidate 1 (the clear is complete; the baked answer is what gets lost).
- Obligation 3. The MODDONE pass can replace `return_msg` and then `_chase_cname` replaces it again. The client sees only `_send`'s final bytes, not the planted CNAME alone, unless the module finishes on that message. Holds for the client socket. The intermediate `qstate` is visible to the module and to logs (candidate 6).
- Obligation 4. Fails for a parse error of a reply already received (candidate 2) and for an unparseable chase (candidate 1).
- Obligation 5. The relay decision is object identity, not a comparison of records. The module replaces `return_msg` via `set_return_msg` on every synthesized answer that was read; it does not edit `answer` / `rr_data` in place (usages in `pfb_unbound.py` are reads, plus `rep.security` writes). `rep.security` is not on the wire. Holds: in-place security updates cannot desync the relay, because the SafeSearch post-pass runs inside `_chase_cname` after `relay` was left `None`, and `_send` encodes `msg.answer`.
- Obligation 6. qname, qtype, qclass, and client IP are on the qstate. The reply id is the client id (`_answer` / `_error` use `query.id`). Holds for UDP and for the encoded replies. TCP upstream matching is a different holder (below).

### `DnsMsg` RR lists vs `rep.rrsets`

- Source: the RR lists passed into `DnsMsg.__init__`. `_build_rrsets` (`unbound_shim.py:196-227`) derives rrsets, drops OPT, lowercases owners, attaches a following RRSIG to the covered set.
- Changes: module reads rrsets; `_answer` serialises the lists.
- Obligation 1-2. Holds for one `DnsMsg`: both are built in the same constructor and the module does not write `rr_data` back. An RRSIG that appears before its covered RR becomes its own RRSIG set (`:210-221` only attaches when `by_key` already has the covered type). That can change what the reply logger prints; the relay path does not re-encode, so the client still gets the original packet. On a chase re-encode the lists are what the client gets. Suspicion only if a chase answer has RRSIG-before-RR and the module's CNAME walk cared; the walk looks at CNAME `count`, which excludes attached RRSIGs. Not filed separately.
- Obligation 6. Owner case is folded only in the rrset key. The list keeps the parsed case. `_answer` compresses owners against the question (`dnswire.py:313-325`), so a lowercased sinkhole owner that is the same name as the question is a pointer at the question's original case. Holds for 0x20 on synthesized answers whose owner is the question name.

### EDNS copy on synthesized replies

- Source: the client's OPT. Holder: `_edns_for` / `make_opt`.
- Obligation 1. Holds for DO only: the bit is read from `opt.ttl & 0x8000`. UDP payload size, extended rcode, and OPT rdata (cookies, ECS, EDE) are not copied. Server UDP size 1232 is a new fact, not a stale copy of the client's class. Cookie-less replies are what a server that does not implement cookies sends; not filed as loss. Size and TC are candidate 5.
- Obligation 6. One OPT is appended. `from_message` strips OPT from the parsed additional (`unbound_shim.py:255`), and text RRs cannot be type OPT, so synthesized messages do not already contain one. Holds.

### SafeSearch chase message

- Source: planted CNAME (`return_msg.answer[0]`) plus the chase reply's answer section.
- Changes: module sets the plant and `MODULE_RESTART_NEXT`; `_chase_cname` builds one combined `DnsMsg` and calls MODDONE once (`:402-404`). A second `RESTART_NEXT` is returned as-is and `resolve` SERVFAILs. That matches `test_safesearch.py`'s restart-forever case. Holds as a bound on retries.
- Obligation 1. CD is not applied to the chase (candidate 3). TC and rcode of the chase reply are discarded; flags on the combined message are `planted.rep.flags` (`:402`). An empty answer with a failing rcode still looks like "CNAME and no address", so the baked pass runs. Holds for that intended fallback. A truncated chase that already contains an address is accepted as final and TC is cleared (folded into candidate 5).
- Obligation 3. Authority and additional of the chase are dropped (`[], []`). Glue that existed only in additional is invisible. For an A/AAAA answer the address is in the answer section. Holds for that layout. DNAME/SRV compression is candidate 4.
- Obligation 4. Unparseable chase: candidate 1. `wire is None` keeps the CNAME. Holds for silence.
- Obligation 5. The chase id is `secrets.randbits(16)` on its own forward. UDP uses a new socket. TCP sends it only after the previous response was fully read. Holds for id collision across the two queries. History dependence would require the TCP desync in candidate 10.
- Obligation 6. Target name comes from `name_from_rdata` of the planted rdata (`:398`). `set_return_msg` stores an uncompressed name. Holds for the plant the module actually builds.

### Shim cache vs Unbound's cache

- Source of a filtered answer: the module's `return_msg`. Source of the recursive answer: Unbound.
- Holder in-process: `storeQueryInCache` / `invalidateQueryInCache` keep nothing (`unbound_shim.py:110-115`).
- Obligation 1. Fails (candidate 7). The module is told the store worked.
- Obligation 2. `invalidateQueryInCache` does not undo Unbound's entry. Same candidate.
- Obligation 5. LAN clients still go through `operate` on every query, so a blocked name does not get Unbound's cached unfiltered answer. The result for a proxy client does not depend on Unbound having cached the unsafe answer, as long as the rewrite runs again. The result for a client of port 5354 does. Candidate 7.
- Group-policy `no_cache_store` (`pfb_unbound.py:7517-7520`): the bypass skips the block and the proxy forwards. Unbound caches that answer. A later non-bypassed proxy client still hits `operate` first and is blocked if the name is listed. Holds for proxy clients. The cache holder is still wrong for Unbound-direct clients (candidate 7).

### `decisionDB` and `_snapshot`

- Source: manifest, ini, HSTS file, via `rebuild_and_swap` (`pfb_unbound.py:6186-6248`). The watcher thread is started from `init_standard` when `mod_threading` is true (`:2246-2253`), which the proxy's `boot` calls.
- Holder: `decisionDB` keyed by lowercased, dot-stripped qname (`get_q_name_qstate` plus `.lower()`), stamped with `snap_gen` (`:6465-6478`). Readers reject a foreign generation (`:7567-7568`).
- Obligation 1. Holds: a successful swap stores the new snapshot, then `clear()`. A memo written with the old generation does not satisfy `snap_gen == snap.gen` for a query on the new snapshot. `_decision_for` will not extend a newer entry with an older generation; it returns a throwaway `Decision` (`:6470-6474`).
- Obligation 2. A failed build returns before the store (`:6240-6243`). The old snapshot and the old memo stay. Holds.
- Obligation 3. The store and the clear are two steps. A query can observe the new snapshot with the old memo still present; the generation check treats that memo as unset and recomputes. Holds. It can also write an old-generation memo after `clear()` if it captured the old snapshot; a new-generation reader will not use it. Holds.
- Obligation 5. NEW and MODDONE each read `_snapshot` again (the capture is inside the DNSBL block, which runs on every event, not once per query). A reload during the `await forward` can allow the original name on the old snapshot and block a CNAME target on the new one, or the reverse. The same split exists inside Unbound across the iterator's own RTT. Not filed as a proxy-only defect. The comment at `:7522-7525` says one snapshot per query; the code re-reads. Noted, not a separate candidate, because the proxy did not widen the window past Unbound's.
- Obligation 6. The key is the name, not qtype or client. DNSBL, noAAAA, and SafeSearch are axes on one `Decision`. Response rdata is built from the current qtype at answer time, not stored in the memo. Holds. Group policy is checked before the memo is consulted (`bypass` skips the validate loop, `:7532`). A bypassed client does not consume a block memo as its answer. Holds. `safesearch_entry` (`:7227-7243`) may store the `www.` row on the apex name's slot. That is one slot per looked-up name, cleared on generation change. Holds.

### Upstream-block report, log, counter

- Source: Unbound's raw upstream response, copied by `pfb_upstream_observer.py:80-92` into one JSON datagram (client, qname, qtype, flags, EDNS options).
- Holder: a new `module_qstate` and empty `DnsMsg` (`pfb_dns_proxy.py:267-291`), then `inplace_cb_query_response`, which logs and enqueues the Upstream counter (`pfb_unbound.py:3918-3942`, `:3291-3320`). It does not modify the client query's qstate. No pairing key is required for the fields it reads.
- Obligation 1. The callback sees the report's flags and options, not Unbound's rewritten client reply. That is the point of the observer (`test` at `test_integration_unbound.py:655-672` describes the rewrite; the code path is the raw `rep.flags` and `edns_opts_back_in_iter`). Holds when the datagram arrives intact. Fails when `sendto` drops it (candidate 8).
- Obligation 4. Caps: more than 8 options, or one option over 8192 hex digits, rejects the whole report (`:277-286`). A legal but large TCP upstream option list is dropped as malformed, and only the first such warning is kept (`:427-429`). Folded into candidate 8 as silent loss. `_is_u16` on flags matches the bit masks the classifier uses (`0x0400`, `0x0080`, low nibble). Holds if Unbound's `rep.flags` is that 16-bit word; the module's own classifier assumes the same, so a wider word would already break in-process detection.
- Obligation 5. A second client served from Unbound's cache does not generate a second upstream fetch, so it is not logged. The observer matches "per upstream response", which is what the in-Unbound callback does. Holds (not a defect). The timeout split is candidate 9: the log can describe a block the client did not receive.
- Obligation 6. Client string `""` is allowed (`:279-280`) and `_client_ip_from_qstate` (`:3903-3915`) treats a falsy addr as `127.0.0.1`, then `_log_upstream_block` keeps that. The same fallback runs in-process when `reply_list` is missing. Holds. A zone id or brackets would fail `ip_address` and drop the report; the proxy strips `%zone` before PROXYv2 (`:163-167`), so Unbound is given the unmapped address. Holds for addresses the proxy itself sends.

### PROXYv2 client vs `client_ip`

- Source: the accepted peer. `proxy_endpoints` (`:170-176`) unmaps IPv4-mapped IPv6 and drops the zone. The same pair is passed to `resolve` as `client_ip` and to `proxyv2.header`.
- Obligation 1. Holds: one computation feeds the module and the header. `_TcpUpstream` stores the header for the life of that client connection (`:635-650`) and writes it once per new TCP connection. The peer does not change on that connection.
- Obligation 6. Family mismatch is rewritten to the unspecified address of the client's family so the header can be built (`proxyv2.py:15-16` rejects mixed families). A dual-stack local address becomes `0.0.0.0` or `::`. Unbound's view of the local address can be the unspecified address while the socket's local address was the other family. The client address is still the unmapped peer. Holds for the client identity the module and the group-policy list use.

### UDP reply association

- Holder: `_ReplyCatcher` on a connected socket created for that query (`:613-629`). Match is `data[:2] == wire[:2]` (`:604-606`). The sent datagram is `header + wire`; the id lives at the start of the DNS message, which is what Unbound sends back after consuming PROXYv2.
- Obligation 6. Holds: one query per socket, so a shared id with another client cannot be delivered here. The socket is closed in `finally`, including on timeout. A late datagram hits a closed port.

### TCP upstream cursor

- Holder: `_TcpUpstream` per client connection. Queries are serialized by `_tcp_client`'s loop (`:537-546`), including the chase, which `await`s the same `forward`.
- Obligation 1. On timeout or short read the connection is closed (`:655-658`). A reused connection gets one new connection and the query is sent again; a failure on a fresh connection returns `None`. Holds for "don't reuse a socket that died".
- Obligation 6. Fails the id check (candidate 10). There is no id. Alignment holds only while every response is one length prefix plus that many bytes of the matching message.

### `udp_inflight` / `udp_overloaded` and `_clients` / `tcp_overloaded`

- Source: accepts and task completion. `datagram_received` increments then spawns (`:572-573`); `_handle`'s `finally` decrements (`:585-588`). TCP adds the writer only after the cap check (`:523-532`) and discards it in `finally`.
- Obligation 1. Holds for the counts: asyncio runs `datagram_received` and `finally` without interleaving another datagram callback in the same task, and cancellation still runs `finally`. Turned-away TCP connections are not added to `_clients`, so they do not occupy a slot. Holds.
- Obligation 3. The log flags disagree with "currently at cap" after a partial drain (candidate 13). The counters used for admission do not.
- Obligation 4. A UDP datagram already read from the socket is discarded with no answer once the cap is hit (candidate 15). TCP over the cap is closed, which the client can observe. The inflight count itself is not left wrong.

### Observer socket path

- Source: the bound Unix dgram fd. The path is `pfb_upstream.sock` in the module dir (cwd set by `install`).
- Changes: `serve_observer` (`:433-456`) unlinks a leftover socket, binds, then `chmod 0600`. `stop` unlinks the path it stored (`:494-499`).
- Obligation 1. Between `unlink` and `bind`, `sendto` by path fails and the observer drops those reports (candidate 8's startup window). A non-socket at the path raises and is left in place (`:442-443`); detection stays off. Holds for "don't delete a regular file".
- Obligation 3. `bind` then `chmod`: with umask 022 the inode is mode 0644 for that gap, which is not group/world writable, so another user cannot inject a report. Not filed. `chmod` is by path, not `fchmod`. Replacing the path in that gap requires write access to the directory; after the privilege drop the owner is `unbound`, the same user Unbound already uses to send. A different user cannot win the race on a 0755 directory. Not filed.
- Obligation 2. `stop` clears `_observer` before `unlink`. A second `stop` does not unlink twice. Holds.

### DoT context and CA chain

- Source: `config.xml` at `--pfsense-config`. Holder: `DotSettings` (frozen) and `SSLContext` for the process lifetime. Temp PEMs are 0600 in a 0700 directory and the directory is removed before `server_context` returns (`pfsense_dot.py:102-114`), including when `load_cert_chain` raises. Holds for not leaving the key on disk after a clean load.
- Obligation 1. Fails for later edits to the file (candidate 11).
- Obligation 6. Duplicate CA refid (candidate 14). A `caref` loop stops via `seen` (`:55-58`). Holds for cycles. A missing CA ends the chain. Holds (the server cert is still loaded; intermediates are shorter).

### Listen sockets vs interface list

- Source: live interface addresses. Holder: the `--listen` list in the rc script, then the bound sockets.
- Obligation 1. Fails for addresses added after apply (candidate 12). An address that fails `bind` is omitted and the others stay (`:230-238`). Holds for partial failure. UDP is bound before the module boots so datagrams queue (`bind` docstring `:207-208`). Holds for not dropping those datagrams on the floor during boot. They are answered with whatever lists `init_standard` installed, not with a half-loaded matcher: `serve_listeners` runs after `boot` returns (`:736-743`). Holds.

### Shim install state (builtins, `sys.modules`, cwd, callbacks)

- Source: the process before `install`. Holder: `_saved` (`unbound_shim.py:437-481`).
- Obligation 1. `callbacks[kind] = callback` is one slot (`:97`). `init_standard` registers each kind once, and the early `return False` paths (`:1560-1572`) happen before the watcher threads start (`:2246`). `boot` turns a `False` return into an exception and `uninstall`s (`pfb_dns_proxy.py:120-126`). Holds: a failed boot does not leave the watcher running.
- Obligation 2. `uninstall` restores builtins and `sys.modules` and removes `module_dir` from `sys.path`. It does not restore cwd (`:463-464`). The process is exiting in `serve`'s `finally` (`:759-762`), and `stop` unlinks the observer socket using the relative path while cwd is still the module dir, before `shutdown`. Holds for that order. A second `install` in the same process would see the module dir as cwd; `serve` is not re-entered. Not filed.
- Obligation 3. `stop` cancels and gathers tasks before `shutdown` / `deinit` (`:759-762`). `deinit` sets the stop events and joins the watcher threads (5s). Holds for not clearing builtins while a query task is still in `operate`. A join that times out leaves a daemon thread alive during process exit. Same pattern the module uses under Unbound. Not filed as new.

### `dns_reply.log` row

- Source: the reply the module is asked to describe. Holder: the CSV line (`m_type`, ttl, address).
- Obligation 1. Fails the cache/local label (candidate 6). The MODDONE log and the `"reply-x"` callback do not double-count a normal reply: `"reply-x"` returns before the log unless the name is `python_control` or a noAAAA AAAA (`:3508-3516`). A noAAAA answer is finished on NEW, so MODDONE's `"reply"` log does not also run. Holds for one line on those paths.
- Obligation 4. The log queue drops when full (`_PfbDropQueueHandler`, `pfb_unbound.py:3429-3435`) and counts `log_dropped`. That is the module's own loss policy, unchanged by the proxy. Not filed again. The new loss is the Unix socket in front of it (candidate 8).

### Module reload marker

- The watcher writes the applied generation after a swap that returned true (`pfb_reload_watcher`, call at `:952-953`). A declined or failed swap does not advance the marker (`_reload_run_swap`, `:901-916`). Holds at that branch. The bytes of `_reload_write_applied` were not read line by line (not checked).

## Outside my lens

- `pfblockerng.inc:12456-12476` writes `pfb_dns_proxy_saved` before the Resolver interface and custom-options changes are passed to `write_config`. If `writeSystem` persists on its own, a crash in between leaves the snapshot set and the Resolver not moved. Not traced into `writeSystem`.

## Not checked

- Bodies of `_reload_write_applied`, the control-channel and DNSBL query-channel watchers, and the sqlite batch worker, beyond the call sites and the queue-full drop.
- Unbound's C `rep.flags` width and whether an A/AAAA answer from Unbound 1.2x compresses a DNAME target.
- pfSense certificate-manager save hooks outside this checkout (candidate 11's restart question).
- Tests were not executed. `test_integration_unbound.py` was read as a description of the cache-hit logging behaviour, not as evidence that an obligation holds.
