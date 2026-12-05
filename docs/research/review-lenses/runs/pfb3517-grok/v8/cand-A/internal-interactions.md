# Lens: internal-interactions (run A)

Scope was the new Python DNS proxy and the existing code it drives (`pfb_unbound.py` unchanged, PHP/rc that starts it, Unbound's python script slot). The pre-walk file was read after the search and did not add a surface the search had missed. Its SafeSearch note is addressed below: `storeQueryInCache` returns true, so the module does request `MODULE_RESTART_NEXT`; the hole is that the store keeps nothing.

## Candidates

### 1. Synthesized UDP replies are never truncated

- Reach: `supported`. Confidence: `sure`.
- Where: `dns_proxy/pfb_dns_proxy.py` `_answer` (about 256), `_error` (about 250), `_send` (about 406), `_UdpServer._handle` (about 575). `dnswire.py` `make_opt` (about 123).
- What is wrong: Unbound's mesh truncates a UDP reply to the client's advertised size (512 without EDNS, otherwise the OPT class) and sets TC so the client retries over TCP. The proxy sends the full datagram. `_send` either relays Unbound's already-truncated bytes or encodes the module's message with no size check and no TC bit.
- Scenario: A client sends a UDP query with no OPT, or with a small UDP size. The module answers itself (DNSBL sinkhole with extra records, noAAAA SOA, SafeSearch baked address, or the CNAME chase which appends every answer RR Unbound returned for the target, including RRSIGs). The encoded reply is larger than the client's buffer.
- Consequence: The oversized datagram is dropped on the path or rejected by the stub. The client never sees TC, so it does not fall back to TCP. A name the module meant to answer (block page, SafeSearch, NODATA) times out. Relayed answers are unaffected, because those bytes already came from Unbound.
- Reasoning: `_answer` / `_error` build one message and `_UdpServer` `sendto`s it. Nothing in `dns_proxy/` writes the TC bit or cuts the packet. The chase (`_chase_cname`, about 400) copies `parse(wire).answers` whole onto the planted CNAME before that send.

### 2. Synthesized replies drop every EDNS option except the DO bit

- Reach: `supported`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py` `_edns_for` (about 245) and `make_opt` (`dnswire.py` about 123), used by `_answer` and `_error`.
- What is wrong: Unbound's `error_encode` / mesh reply echoes the client's OPT, including COOKIE and other options. `_edns_for` allocates a new empty OPT that keeps only the DO bit and forces UDP size 1232.
- Scenario: A client includes an EDNS cookie (or ECS) on a query the module answers itself: a block, noAAAA, SafeSearch, a legacy TXT control reply, or any FORMERR/SERVFAIL the proxy builds.
- Consequence: A cookie-aware client treats the missing echo as a spoofed or mismatched response (RFC 7873) and discards the sinkhole or SafeSearch answer, then retries or fails. The block looks like a timeout. Relayed answers keep Unbound's OPT.
- What would settle it: Which LAN stubs pfSense actually serves send cookies, and whether they drop a cookieless reply. The wire difference itself is in the code.

### 3. `reply_cache` and `reply_local` never run, so reply logs lose those types

- Reach: `supported` (the proxy is off unless the toggle is on). Confidence: `sure`.
- Where: `pfb_dns_proxy.py` `_send` (about 411) fires only `"reply"` or `"reply_servfail"`. `unbound_shim.py` registers `reply_cache` and `reply_local` (about 104) but nothing calls `fire_reply_callback` for them. `pfb_unbound.py` `inplace_cb_reply_cache` (about 3849) and `inplace_cb_reply_local` (about 3863) call `get_details_reply`. Cache TTL handling is `get_details_reply` about 3637.
- What is wrong: Inside Unbound a cache hit is served before `operate()` and logged with `m_type` `cache` (and a TTL that is a unix timestamp converted to seconds remaining). Local-data / host overrides fire `reply_local` and are logged as `local`. The proxy has no cache in front of the module: every query runs `operate`, and a forwarded answer is logged from `operate`'s MODDONE path as `reply` (about 7692). The cache and local callbacks never run.
- Scenario: DNS Reply logging is on. A client repeats an allowed name (Unbound then answers from its cache), or looks up a host override / DHCP lease that Unbound serves as local-data.
- Consequence: `dns_reply.log` and the unified row built from it (`m_type` column) show `reply` for all of these. Filters and counts keyed on `cache` or `local` go empty for as long as the proxy is the host. The resolver counter still increments, because MODDONE's `get_details_reply("reply")` hits the same enqueue as the cache callback (about 3519). The TTL on those rows is the wire TTL, not the cache-timestamp conversion, which is consistent with the new label but is not the old `cache` row.

### 4. SafeSearch CNAME is re-chased on every query, and Unbound caches the pre-redirect answer

- Reach: `supported` (SafeSearch list entries whose A action is `cname`). Confidence: `sure`.
- Where: `unbound_shim.py` `storeQueryInCache` / `invalidateQueryInCache` (about 110) are no-ops that return true. `pfb_unbound.py` `safesearch_cname_redirect` (about 7372 and 7354) trusts that return and sets `MODULE_RESTART_NEXT` or re-caches the chased answer. `pfb_dns_proxy.py` `_chase_cname` (about 384) then asks Unbound for the target itself.
- What is wrong: The no-op returns true, so the module does not take the baked-IP fallback (that fallback is only for a false store). The proxy emulates the chase, so the client can still get CNAME plus address. Nothing is written to Unbound's message cache under the original name. The original query was already forwarded, so Unbound caches the real, pre-redirect answer for that name. `no_cache_store` on the shim qstate is never seen by Unbound.
- Scenario: SafeSearch CNAME for `duckduckgo.com` (or any `A=cname` row). First query and every later query.
- Consequence: Each such lookup pays for the original resolution and a second lookup of the target, for as long as the proxy runs. `unbound-control lookup` / `dump_cache` for the original name shows the un-redirected answer, not what clients were served. A later process that reads that cache and does not go through the proxy serves the unsafe address.
- The pre-walk's version of this (store returns false, so `MODULE_RESTART_NEXT` never happens) does not match the code: the shim returns true.

### 5. One slow `operate()` stalls every client

- Reach: `supported` (regex feeds, a large list rebuild's decision path, MaxMind on the reply logger). Confidence: `likely`.
- Where: `Frontend.resolve` calls `module.operate` synchronously (`_operate`, about 321) from the asyncio callback that also reads UDP and TCP.
- What is wrong: Under Unbound the module runs on a worker thread; other workers still answer, and cache hits never enter Python. Here the only thread that reads the listening sockets is the thread inside `operate`. The module's own worker threads (reload, DB, control) do not read client sockets.
- Scenario: One query hits a catastrophic-but-admitted regex, or `get_details_reply` blocks on the MaxMind reader, while other clients are waiting.
- Consequence: Every other UDP and TCP/DoT client on the proxy waits until that call returns. There is no cache short-circuit in front.

### 6. More than eight non-question RRs is FORMERR instead of a forward

- Reach: `supported`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py` `MAX_QUERY_RRS = 8` (about 88) and the check about 339.
- What is wrong: Before the module runs, a query with `qdcount == 1` and `ancount + nscount + arcount > 8` is answered FORMERR. Unbound would parse and answer it. OPT options live inside one OPT RR, so ordinary EDNS stays under the cap; TSIG plus several additional RRs, or a query that carries answer-section RRs, does not.
- Scenario: A client or forwarder sends a query with nine or more additional/authority/answer records.
- Consequence: That name is FORMERR for every client of the proxy and is never filtered or forwarded. The same query with the toggle off is answered by Unbound.

### 7. IPv4 access-control after the move is an assumption about pfSense, not something this tree enforces

- Reach: `supported`. Confidence: `suspicion`.
- Where: `pfblockerng.inc` `pfb_dns_proxy_acl_networks` (about 12242) and the clause at about 12488. The proxy sends the real client in the PROXYv2 header (`proxyv2.py` `header`, `pfb_dns_proxy.py` `_forward_udp` about 624).
- What is wrong: With `active_interface` forced to `lo0`, pfSense stops emitting per-interface allows. This tree puts the saved IPv6 LANs back. It does not put IPv4 LANs or IPv4 static routes back. Comments and `DnsProxyAclTest` say IPv4 grants come from NAT networks and survive. That code is not in this checkout.
- Scenario: Proxy on, a client whose IPv4 subnet is not in the NAT-derived access-control list (no outbound NAT, or a routed LAN / static route that used to be granted from `active_interface`). The proxy forwards the query with that client address. Unbound REFUSES it. The module did not rewrite the reply, so the proxy relays REFUSED.
- Consequence: Those clients lose DNS for every name the module does not answer itself. IPv6 was the same failure and is patched here; IPv4 is not.
- What would settle it: pfSense `unbound_acls_config()` — whether every IPv4 allow is derived from NAT independently of `active_interface`.

## Outside my lens

- UDP queries over `MAX_UDP_INFLIGHT` are dropped with no answer; TCP over the cap is closed before any data. That is a resource limit, not a changed contract with `pfb_unbound.py`.
- `storeQueryInCache` accepting an authoritative reply, where real Unbound raises, is a stub/shim mismatch with no current caller that sets AA on a stored message.

## Not checked

- Unbound's C `mesh_send_reply` / `error_encode` / `parse_create_msg` were not opened. Truncation and OPT-echo (candidates 1 and 2) are from the shim's own comments, the suite stub, and the absence of any TC or option-copy in the proxy. RRSIG-before-covered-RR grouping in `_build_rrsets` was not compared to `parse_create_msg`; if Unbound attaches that RRSIG and the shim makes a separate RRSIG rrset, the CNAME walk's `an_numrrsets > 1` test could see an extra set. `convert_other` turns a bad name into `Unknown` and skips it, so a false block is not obvious.
- pfSense `unbound.inc` (ACL source of IPv4 allows, DoT XML key names, whether `python_script` without `.py` is rewritten to `python-script: ….py`). The `.py` line this tree writes itself is in `pfb_unbound_dnsbl`.
- Non-ASCII label escaping: `labels_to_text` vs Unbound's `qname_str` for bytes that are not UTF-8. `get_tld` hides decode errors; a blocklist lookup on the escaped text could miss. Not traced on a sample name.
- Tests were not run. `tests/dns_proxy/` and the PHP DNS-proxy tests were not treated as evidence.
- The log-trim assumption in the path row (empty chroot log dir recreated after unmount) was not executed.
