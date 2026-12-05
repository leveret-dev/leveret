# State consistency — run B

Pre-walk used: `out8-grok/B/prewalk-state-consistency.md` (scout finished). Own pass walked the scope from the last path to the first (tests, then `dns_proxy/`), then the other side in `pfb_unbound.py` and the proxy start/reload paths in `pfblockerng.inc`. Unbound's pythonmod (`interface.i`) stores `qstate.query_flags` as `QF_BIT_*`, which are the wire bits (`QF_BIT_RD = 0x0100`). The proxy's copy of those flags matches that. `PKT_*` is a different encoding and is only used for `DNSMessage`.

## Candidates

### 1. SafeSearch chase answer is not the chase reply
- Reach: `supported`. Confidence: `sure`.
- Where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:399-404` and `:256-260`.
- What is wrong: the message the module and the client see is a new one. Its flags are the planted CNAME's flags (`planted.rep.flags`), its authority and additional are empty, and only the chase reply's answer RRs are kept. `_answer` then builds client flags from `QR|RA`, the AA bit, and the original query's RD and CD. TC, AD, the chase rcode, and the chase TTL/authority are not copied.
- Scenario: SafeSearch CNAME redirect (`A` is `cname`). The proxy's chase query to Unbound (UDP, EDNS buffer 1232) comes back truncated (`TC`), or with NXDOMAIN/SERVFAIL and no address and no baked IP, or with SOA/DNSSEC in authority.
- Consequence: a truncated target answer is given to the client as a complete NOERROR RRset, so the client caches it and does not retry over TCP. A target that does not exist and has no baked address is a NOERROR CNAME, not the chase rcode (`test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname` locks the NOERROR+CNAME case in for an empty answer). SOA and signatures that were only in authority are gone.
- What would settle the truncated case: one chase reply with `TC` set and an incomplete answer section, and the bytes the client is sent.

### 2. The chase query drops Checking Disabled
- Reach: `supported`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py:399` (`dnswire.RD` plus `_edns_for`, which copies only the DO bit). `tests/dns_proxy/test_safesearch.py:144-154` asserts the chase flags are RD and nothing else.
- What is wrong: the client's original query is forwarded as the client's own bytes (CD included). The chase is a new query with only RD and, if the client sent EDNS, the DO bit. CD, AD, and the rest of the header are not on it.
- Scenario: SafeSearch CNAME name, client sets CD, the target name is DNSSEC-bogus or the client needed the unchecked RRset.
- Consequence: Unbound validates the chase. A bogus target becomes "no address", and the module answers with the baked IP (or the lone CNAME). The client asked not to be validated and still gets a validated failure or a synthetic address. Inside Unbound the iterator would chase with the original query flags.
- What would settle it: a CD=1 query whose target SERVFAILs only when CD is clear.

### 3. Filtered answer is not what Unbound's cache holds
- Reach: `supported` (SafeSearch CNAME, or any name that is forwarded and then rewritten on MODDONE). Confidence: `sure`.
- Where: `unbound_shim.py:110-115` (`storeQueryInCache` returns True and keeps nothing; `invalidateQueryInCache` is a no-op). `pfb_dns_proxy.py:359-374` forwards the client's bytes before MODDONE. `pfb_unbound.py:7365-7383` treats a True store as "the referral is cached" and returns `MODULE_RESTART_NEXT`.
- What is wrong: the module's message cache and Unbound's message cache are different holders. The shim reports a successful store and invalidation. Nothing is written in the proxy. The original name was already forwarded, so Unbound caches the pre-redirect answer under that name. `no_cache_store` on the shim qstate is never sent to Unbound.
- Scenario: SafeSearch CNAME (the module waits on NEW, so the real address is forwarded, then MODDONE plants the CNAME). Same shape for a name that is blocked only because a CNAME in the answer is on a list: the chain is cached at Unbound, the client is then sent the VIP.
- Consequence: proxy clients still get the rewritten answer on the next query, because `operate` runs again before any forward (DNSBL is not skipped). What diverges is Unbound's cache, `unbound-control dump_cache`, and anything that queries Unbound's plain loopback port (`5354` in the moved Resolver): they see the pre-redirect address, not the CNAME or the VIP the proxy sent. Every proxy client also pays the original lookup plus the chase again; there is no shared cache of the filtered answer. A group-policy bypass answer is cached in Unbound even though the module set `no_cache_store`. That does not by itself hand the real address of a blocked name to a later proxy client, because the block runs in the proxy before the forward.
- What would settle the bypass half: a bypassed client resolving a blocked name, then a non-bypassed client for the same name. Expect the second to still get the VIP. The cache divergence for SafeSearch does not need that.

### 4. An upstream-block report can be dropped, and the log and counter stay wrong
- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_upstream_observer.py:91-94` (non-blocking `sendto`, `OSError` swallowed). `pfb_dns_proxy.py:420-431` (the report is applied only if it arrives).
- What is wrong: the module's dnsbl log and the Upstream sqlite counter are updated only from the callback. The callback runs on a datagram. A full socket, a proxy that is not listening, a proxy that failed to bind the socket, or a send that loses the race with `stop` drops the datagram. Nothing retries. The in-flight qstate is not updated either; the synthetic qstate is built only from the datagram (`_upstream_report`).
- Scenario: Resolver is forwarding, an upstream NXDOMAIN-without-RA or EDE 15/17 is classified as a block, and the Unix socket buffer is full or the proxy has logged "upstream-block detection is off".
- Consequence: the client still gets Unbound's rewritten answer. `dnsbl.log` has no Upstream_Block row and the group counter does not move. A later reader cannot tell this response from one that was never a block. The code says this is acceptable; the held log still disagrees with the upstream response that was accepted.

### 5. A real block report over the size cap is discarded, then silenced
- Reach: `supported`. Confidence: `suspicion`.
- Where: `pfb_dns_proxy.py:95-97` and `:275-287`, and `:427-429` (`_malformed_reported` sticks for the process).
- What is wrong: more than 8 EDNS options, option data over 8192 hex digits, or a qname whose escaped form exceeds 1024 characters fails `_upstream_report` as `ValueError`. That is the same path as a corrupt datagram. The first one is logged as malformed; every later one is quiet. A presentation name of 254 escaped octets plus per-label dots can pass 1024 (4×254 plus dots).
- Scenario: an upstream block whose EDE text or other options exceed a cap, or a long escaped qname, while forwarding mode is on.
- Consequence: that block is not logged or counted. If it was the first failure, the warning says "malformed" and further oversized blocks vanish with the corrupt ones.
- What would settle it: the largest EDNS set a real forwarding upstream (Quad9 or similar) attaches to an EDE block, and whether Unbound's `qname_str` for a 255-octet name exceeds 1024 once escaped.

### 6. DoT certificate and port stay at whatever boot read
- Reach: `supported`. Confidence: `sure`.
- Where: `pfsense_dot.py:62-87` and `pfb_dns_proxy.py:724` (one read in `serve`). `pfblockerng.inc` `pfb_dns_proxy_service` (the rc script gets `--dot` and the config path, not the cert bytes or `tlsport`) and `pfb_dns_proxy_ensure_running` (restart only when that script's bytes change or the process is down). A data-only DNSBL reload returns before the proxy restart (`pfb_reload_unbound` zero-downtime path).
- What is wrong: config.xml is the source for `unbound/sslcertref`, the cert, the CA chain, and `unbound/tlsport`. The holders are the bound DoT sockets and the `SSLContext` from process start. Nothing watches the file. SIGHUP is not handled (`serve` waits on SIGINT/SIGTERM only).
- Scenario: proxy is up with `--dot`. The operator replaces the Resolver certificate, or changes the TLS port, without a change to listen addresses (those are what rewrite the rc script).
- Consequence: DoT clients keep the old certificate (a revoked or replaced key still authenticates) and the old port. The new port is not served. Plain DNS is unaffected.

### 7. Link-local client identity drops the zone
- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:163-176` and `:526-530` / `:578` (`peer[:2]` / `addr[:2]`). Group-policy exact match is `gpListDB.get(q_ip)` in `pfb_unbound.py:1486`, and the log address is that same string.
- What is wrong: an IPv6 peername is `(host, port, flowinfo, scopeid)`. The proxy keeps host and port. `_unmapped` also strips a `%zone` if one is in the host string. PROXYv2 has no scope field, so Unbound's observer report has the same stripped address. Two different interfaces' `fe80::1` are one key.
- Scenario: the proxy listens on IPv6, and two link-local clients on different interfaces share `fe80::1`. One of them is on the group-policy bypass list as that address.
- Consequence: both skip DNSBL, and dnsbl/reply logs show one client. A bypass entry written with a zone id never matched Unbound either (`ip_network` rejects it), so the new part is the collapse across interfaces.

### 8. Cache and local replies are logged as ordinary replies
- Reach: `supported`. Confidence: `sure`.
- Where: `unbound_shim.py:103-107` registers `reply_cache` and `reply_local`. `pfb_dns_proxy.py:411-413` fires only `reply_servfail` or `reply`. `pfb_unbound.py:3849-3874` those two callbacks only call `get_details_reply("cache"|"local", ...)`.
- What is wrong: the proxy has no message cache, and Unbound's cache and local-data are behind the forward. A cache hit or a local-zone answer still comes back as a normal relay, then MODDONE logs `m_type` `"reply"`. The cache and local callbacks never run.
- Scenario: the same name is forwarded twice (second answer is Unbound's cache), or Unbound answers from local-data / an override.
- Consequence: `dns_reply` rows and any count keyed on `"cache"` or `"local"` under-count those and over-count ordinary replies. The client bytes can still be right, because an unchanged `return_msg` is relayed raw.

### 9. An RRSIG that arrives before its RRset becomes the first rrset
- Reach: `supported`. Confidence: `likely`.
- Where: `unbound_shim.py:210-221`. `pfb_unbound.py:2729-2738` and `:3505` (`get_o_type` uses `rrsets[0]`).
- What is wrong: the grouping key is `(owner.lower(), type, class)`. An RRSIG is attached only when the covered set is already in `by_key`. If the signature RR comes first, it is stored as its own type `RRSIG` and is `rrsets[0]`. The same RRs in the other order attach the signature and leave the covered type first. CNAME rdata used by DNSBL and SafeSearch stays on the CNAME set either way (`convert_other` only walks `count`, not the RRSIGs).
- Scenario: a forwarded answer whose first answer RR is an RRSIG covering the A or CNAME, `python_reply` on.
- Consequence: the reply log's type is `RRSIG` for that packet and `A`/`CNAME` for the same RRset ordered the other way. DNSBL and the SafeSearch CNAME check still see the data RRs.
- What would settle it: one packet with RRSIG-then-A through `DnsMsg.from_message` and the `q_type` `get_details_reply` writes.

### 10. A reused TCP upstream that times out sends the query again
- Reach: `supported`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py:641-658`.
- What is wrong: on a connection that was already open, a timeout or `OSError` closes it and the loop sends the same DNS message on a new connection. The first write may already have been accepted. The response is not checked against the query id (UDP checks `data[:2]` in `_ReplyCatcher`; this path returns the next length-prefixed blob).
- Scenario: a DoT or TCP client has an idle upstream connection. The next query is written, Unbound is slower than `--timeout`, the proxy reconnects and sends the query again.
- Consequence: Unbound resolves twice. The observer emits two reports. One client query can increment an upstream-block counter twice, or attach the block to a retry the client did not make. If the stream ever gets one message ahead, later queries on that connection are answered with the previous response until the connection dies.
- What would settle the double count: a reused connection, a delay longer than the timeout after Unbound has received the first copy, and the number of observer datagrams.

### 11. Relay shortcut ignores a chase that finishes, if the module did not replace `return_msg`
- Reach: `latent`. Confidence: `sure` (the mechanism); the shipped SafeSearch path replaces `return_msg` via `set_return_msg`, so it does not hit this.
- Where: `pfb_dns_proxy.py:371-376` then `:375-376` and `:414-415`.
- What is wrong: `relay` is set when MODDONE leaves the same `return_msg` object and the same `return_rcode`. It is not cleared when the code then takes `MODULE_RESTART_NEXT`. `_chase_cname` can still return `MODULE_FINISHED`. `_send` returns `relay` before it looks at the chased `return_msg`. An in-place edit of the original object (same identity, changed rrsets or flags) is also sent as the original bytes; the shipped module's rewrites go through `set_return_msg`, which is a new object, so those are re-encoded.
- Scenario: `operate` on MODDONE returns `MODULE_RESTART_NEXT` without assigning a new `return_msg`, the upstream answer is a single CNAME (so the chase accepts it as planted), and the second pass returns `MODULE_FINISHED`.
- Consequence: the client is sent the pre-chase bytes. The chase result is discarded. The shipped `safesearch_cname_redirect` assigns a new message before it returns restart, so today's SafeSearch clients are not on this path.
- What would settle it: any `operate` that returns restart while `return_msg is` the object `from_message` built.

### 12. A second restart throws away a chase that already succeeded
- Reach: `latent`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:403-404`, and `resolve` `:380-381` (anything other than `MODULE_FINISHED` becomes SERVFAIL and clears `relay`).
- What is wrong: the chase reply is parsed and stored, then one MODDONE is run. If that returns `MODULE_RESTART_NEXT` again, the function returns that state and `resolve` replaces the qstate with SERVFAIL. The chased RRs are dropped. The shipped module finishes on the post-chase pass. `test_a_module_that_keeps_asking_for_restarts_gets_one_chase_then_servfail` pins the SERVFAIL.
- Scenario: a module (or a future SafeSearch pass) that plants a CNAME on every MODDONE, including the one after the chase.
- Consequence: the client gets SERVFAIL even though Unbound already answered the target. The accepted chase is not what is sent.

### 13. Observer socket is world-writable until chmod
- Reach: `hostile`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py:445-448` (`bind`, then `chmod 0600`). Privilege drop has already run, so the owner is the proxy user.
- What is wrong: the name exists and accepts datagrams as soon as `bind` returns. Mode is the process umask until `chmod`. There is no check that the sender is Unbound.
- Scenario: another local user sends one JSON report in that window (or races a restart that unlinks and binds again).
- Consequence: `inplace_cb_query_response` logs an Upstream_Block and increments the counter for a client, name, and EDE the upstream never sent. After `chmod`, only the owner can send, which is the intended steady state.

### 14. A chase that the module does not rewrite keeps the original lookup's rcode
- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:366-370` sets `return_rcode` from the original reply. `_chase_cname` (`:402`) replaces `return_msg` and does not touch `return_rcode`. `pfb_unbound.py:7342-7363` sets `return_rcode = NOERROR` only when the chase has an address or the baked fallback answers. The decline path returns False and `operate` (`:7691-7698`) finishes without changing `return_rcode`. `_send` (`:416-417`) then emits a bare error and drops `return_msg`.
- What is wrong: after a restart, the message and the rcode are from different lookups. The message is the planted CNAME plus the chase answers. The rcode is still the original name's rcode (`SERVFAIL`, `REFUSED`, and the other non-NXDOMAIN errors; NXDOMAIN was forced to 0). The module's success paths overwrite it. The path that leaves the lone CNAME does not.
- Scenario: SafeSearch CNAME whose baked address for that type is empty (`nobaked.example` in the tests). Unbound returns SERVFAIL or REFUSED for the original name, and the chase of the target also has no address.
- Consequence: the client gets a bare SERVFAIL (or that other rcode), not the NOERROR CNAME the module left in `return_msg`. The same chase with an original NOERROR, which is what `test_no_chased_address_and_no_baked_address_leaves_the_client_the_lone_cname` uses, returns the CNAME. The result depends on the original lookup's rcode, which the chase replaced as a message and left in place as a code.
- Pre-walk note: the scout's other half, "the chased answer is not checked against the planted name", is dropped as its own candidate. `_chase_cname` really does append every answer RR without comparing owners to the target. A normal Unbound reply to that query already has those owners (the target, or a CNAME chain Unbound followed). A reply for a different name is the TCP stream / id mismatch in candidate 10, not a second mechanism.

## Outside my lens

- `pfb_dns_proxy.py:334-338`: a query with a non-zero opcode is forwarded and relayed without the module. That is a bypass of filtering, not a stale copy.
- Plain Unbound on the moved Resolver's port `5354` is a second DNS service that never runs the module. Listed under candidate 3 only where it exposes the cache. The bypass itself is the design of the move.
- `serve` / `stop` leave `_servers` and `_udp` populated. A second `stop` closes them again; a second `serve_listeners` on the same object appends. Production uses one `Frontend` and one `stop`.

## Not checked

- Line-by-line read of the test files named above.
- Whether a real forwarding upstream emits more than 8 EDNS options or an EDE larger than 4 KiB (candidate 5).
- Packet captures of TC on a SafeSearch chase (candidate 1) and of a CD=1 chase (candidate 2). Those were not run.
- `pfb_dnsbl_regex_rules.py` (imported by the module, not by the proxy). No separate store found from the proxy side.
- DNAME/SRV/SVCB rdata compression across a re-encode, beyond the note under rrsets. No SafeSearch qtype hits it.
