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

## Inventory

Verdicts are against obligations 1–6: change reaches the holder before the next observation; an undone change is undone everywhere; every prefix of a multi-step update is acceptable; an accepted write is not lost to a later overwrite; the same request against the same source does not depend on history; the key is complete.

### `unbound_shim.callbacks` (one callback per kind)
- Source: `register_inplace_cb_*` during `init_standard`. Changes: a second register overwrites that kind; `uninstall` clears the dict (`unbound_shim.py:481`).
- Learns: the register function writes the dict before init returns. `boot` calls `uninstall` if init fails (`pfb_dns_proxy.py:123-126`).
- 1 holds: the module registers each kind once per successful boot, and the next `operate` sees them. 2 holds for the dict (cleared on uninstall). 3 holds: a failed import calls `uninstall` before the exception leaves `install`. 4 holds: one process, one module. 5 holds: the kind, not the call order, selects the callback. 6 holds for the kinds that are fired. **Gap (candidate 8):** `reply_cache` and `reply_local` are stored and never invoked, so those holders do not track Unbound cache hits or local-data replies.

### `unbound_shim._saved`, `builtins`, `sys.path`, `sys.modules`, process CWD
- Source: the process environment before `install`. `install` snapshots builtins and `sys.modules["pfb_unbound"]`, then mutates (`unbound_shim.py:437-459`).
- 1–2 hold for builtins, `sys.modules`, `sys.path`, and `callbacks` on both the success path and the `except` inside `install`. **CWD does not hold for 2:** `uninstall` documents that it leaves CWD in the module dir (`:463-464`). A caller that catches a failed `boot` and keeps running resolves relative paths there. `serve` re-raises and `main` exits, so this is latent. 3 holds: the snapshot is stored before the mutation, and failure rolls the snapshot back. 4 holds. 5 holds. 6 holds: the snapshot key is the installed module dir.

### Shim message cache (`storeQueryInCache` / `invalidateQueryInCache` / `no_cache_store`)
- Source the module believes: Unbound's message cache, keyed by qname/qtype. Source that actually answers a later lookup: Unbound's own cache, behind the forward, plus a full `operate` on every proxy query.
- 1 does not hold (candidate 3): a successful store does not change any holder the next query reads. 2 does not hold: invalidate does not remove the pre-redirect answer Unbound cached. 3 holds inside the shim (there is no half-written entry). 4 does not hold for the filtered answer: it is accepted by the client and not stored. 5 holds for a proxy client of a blocked name (operate runs every time, so the block does not depend on a cache hit). It does not hold for a reader of Unbound's cache. 6: the shim has no slot, so two values cannot collide there; they collide in Unbound's cache with the unfiltered answer.

### `module_qstate` for one client query (`return_msg`, `return_rcode`, `ext_state`, `query_flags`, mesh reply address)
- Source: the parsed client query, then Unbound's reply bytes, then whatever `operate` assigns.
- `query_flags` is the wire header (`QF_BIT_*` / `dnswire` flags). That matches pythonmod. The module does not read the field. Holds.
- Client address is `src[0]` after `proxy_endpoints`. Exact group-policy keys are `str(network_address)`, which matches `str(IPv4Address|IPv6Address)` for global addresses. **6 does not hold for link-local (candidate 7).**
- Relay vs re-encode (`:371-376`, `:406-418`): 1 holds for the shipped module, which uses `set_return_msg` (a new object) when it changes the answer, and in-place `rep.security` writes are on that new object or on the chase message (security is not on the wire). **1 does not hold in the latent case of candidate 11.** 5 holds on the shipped path: the same unchanged reply relays the same bytes; a replaced message is encoded from that message. NXDOMAIN from Unbound stays in the relayed flags (`base_rcode` forces NXDOMAIN to 0 and leaves the bits in the message). A module NXDOMAIN sets `return_rcode` and `_send` builds a bare error, which matches the module's "no answer records" path.
- `ext_state[MODULE_ID]` is what `_operate` returns. An event the module does not set leaves 0, and `resolve` turns that into SERVFAIL. Holds.

### Chase message (`_chase_cname`)
- Source: planted CNAME plus the chase reply's answer section. The chase reply's flags, rcode, authority, and additional are not part of the holder.
- 1 does not hold (candidate 1). 2: a chase that raises or returns non-FINISHED becomes SERVFAIL and drops the partial message (candidate 12 for a second restart). 3: the planted message is replaced only after `parse` returns; a parse error escapes to `resolve`'s handler and the client gets SERVFAIL, not a mix of planted and chase RRs. 4 does not hold for TC, authority, or a sticky `return_rcode` from the original lookup (candidate 14): the new message can be thrown away because the old rcode is still non-zero. 5: the same chase bytes always rebuild the same `DnsMsg`; the client-visible rcode still depends on the original reply when the module declines (candidate 14). The outbound chase query itself depends on DO and not on CD (candidate 2). 6: the rebuilt qinfo keeps the planted qname and qtype. Answer owners are not checked against the target; that is not a separate defect (see candidate 14's pre-walk note).

### `DnsMsg` rrsets (`_build_rrsets`)
- Source: parsed or text RRs. Key `(owner.lower(), rtype, class)`. OPT is dropped. Names in RFC 1035 rdata are expanded first (`dnswire._NAME_LAYOUTS`); DNAME, SRV, SVCB, HTTPS are not in that map.
- 1 holds for CNAME/A/AAAA used by the module: the rrset exists before MODDONE reads it. 5 does not hold for a leading RRSIG (candidate 9). 6 holds for case-insensitive owners (two cases of one name share a slot, which is what DNS comparison requires). A compressed name inside a type that is not expanded stays compressed; `convert_other` then yields `Unknown` and the CNAME walk skips it. The relay path does not re-encode those bytes. The chase path re-encodes answer RRs; a compressed name in an unexpanded type would keep stale pointers. SafeSearch chases A/AAAA, whose rdata has no names. Latent for other qtypes. Not filed separately.

### Observer report and the synthetic qstate (`relay_upstream_response`)
- Source: Unbound's raw reply (`rep.flags`, `edns_opts_back_in_iter`, client address, qname, qtype) as JSON on `pfb_upstream.sock`.
- 1 does not hold when the datagram is lost (candidate 4) or rejected (candidate 5). 2 holds: a failed parse does not update the module. 3: `_malformed_reported` flips to True before the warning; a crash between them only loses the warning. 4 does not hold for a dropped or over-cap report. 5: a given datagram always builds the same qstate. The log's duplicate marker (`_dnsbl_last_event` in the module) does depend on the previous log line; that is the module's consecutive-dedup and is not introduced by the socket. 6: the synthetic qstate is not keyed back to the in-flight query. The callback only logs, so a late report does not rewrite another client's answer. Empty `client` becomes `127.0.0.1` inside `_client_ip_from_qstate`, matching the module's own fallback. A zone-id in the address string fails `ipaddress.ip_address` and the report is dropped (same family as candidate 7).

### `Frontend` caps (`udp_inflight`, `udp_overloaded`, `_clients`, `tcp_overloaded`)
- Source: live tasks and accepted connections. Admission uses the counts, not the boolean flags. The flags only suppress repeat log lines and clear when the count hits zero (`:585-588`, `:553-554`).
- 1 holds: `datagram_received` increments before `spawn`, and `_handle`'s `finally` decrements, including on cancel. TCP checks `len(_clients)` and adds the writer with no `await` between them, so the cap is not exceeded by interleaving. A handshake holds the slot (`add` is before `start_tls`). 2 holds: `stop` cancels tasks and the `finally` still runs. 3 holds: the overload flag is sticky until idle, and the comment calls that one line per burst; it does not admit extra clients. 4 holds. 5 holds: the boolean is history (whether this burst has been logged) and the admit decision is the count. 6 holds: one counter for the process, shared by TCP and DoT as documented.

### TCP upstream connection (`_TcpUpstream` reader/writer)
- Source: one Unbound TCP connection per client connection, PROXYv2 header once per connection.
- 1 holds for bytes that arrive before the timeout. 2: `close` drops the buffers, so a failed attempt does not leave a half reply on the object. 4 does not hold across the retry (candidate 10): the first copy can be accepted and then abandoned. 5 does not hold: the reply is "whatever is next on this stream", not "the reply to this id". 6: the connection is keyed by the client connection, not by the DNS id. Two sequential queries share it on purpose.

### UDP forward (`_forward_udp` / `_ReplyCatcher`)
- Source: one connected UDP socket per query, matched on the first two bytes.
- 1 holds: the first matching id completes the future; the socket is connected to the upstream address. 2 holds: `finally` closes the transport. 4 holds for a single reply. 5 holds per socket (a new query does not reuse the catcher). 6: the id alone is the match key. A second datagram with the same id and a different question would win if it arrived first; the connected socket is what stops a third party. Not filed.

### Observer socket path (`serve_observer` / `stop`)
- Source: the filesystem node `pfb_upstream.sock` in the module dir (process CWD after `boot`).
- 1 holds on the next successful start: a leftover socket is unlinked and replaced (`:437-447`). A non-socket is left alone and detection stays off. 2: `stop` unlinks only the path stored on `_observer`. A `bind` that succeeds and then fails before `_observer` is set leaves the name in place (fd closed, nobody listening) until the next start. Reports in that window are lost (candidate 4). 3 does not hold for the mode bits (candidate 13): the name is visible before it is `0600`. 4 holds against a regular file (not unlinked). 5 holds: one path, replaced wholesale. 6 holds: one socket name.

### DoT settings (`DotSettings`, `SSLContext`, bound TLS port)
- Source: config.xml at one call to `read_settings`. Temp PEM files are removed by `TemporaryDirectory` before `server_context` returns, including when `load_cert_chain` raises.
- 1 does not hold after boot (candidate 6). 2 holds for the temp files. 3 holds: a bad cert leaves DoT off and the plain listeners up, and the log line says so (`_dot_setup`). 4: a cert edited on disk after the read is not served. 5 holds until the file changes. 6 holds: the context is the one cert ref that was current at boot.

### Module lists, `decisionDB`, reload / control / query watchers
- Source: manifest, raw feeds, ini, SafeSearch CSV, group-policy section, and the reload sentinel. Holders: `_snapshot`, `decisionDB`, `safeSearchDB`, `gpListDB` / `gpNetDB`, and the applied-generation file.
- The proxy's `boot` calls `init_standard`, which starts the watcher threads (`pfb_unbound.py:2246-2283`) when `threading` imports. The reload watcher waits on the sentinel directory (kqueue on FreeBSD, poll otherwise) and swaps `_snapshot` then `decisionDB.clear()`. `shutdown` calls `deinit` before `uninstall`, and `deinit` sets the stop events and joins.
- 1 holds for a data-only reload: PHP flips the sentinel and waits for the applied marker (`pfb_reload_unbound`); the proxy is the host (`pfb_unbound_py_host_running`). Ini and VIP changes are not in that fast path; the restart path restarts the proxy (`pfblockerng.inc` around the "re-reads lists and ini only when it boots" comment), so those holders are replaced by a new process. 2 holds: a failed snapshot build keeps the old `_snapshot` and does not clear `decisionDB` (module's `rebuild_and_swap`). 3 holds: queries keep the previous snapshot until the swap, which is the documented behavior. 4 holds for the lists the watcher loads. 5: a decision is stamped with `snap.gen` and ignored when the generation differs, so a memo from the previous snapshot is not reused. The name key is not qtype-specific; the module's own comment says the DNSBL verdict is name-and-qtype-independent for the kinds it caches. noAAAA is only read for AAAA. Holds as that design, not as a new collision. 6 holds for global addresses. Link-local is candidate 7.

### `dnswire` encode compression map
- Source: the message being encoded. The map is local to `encode` and keyed by the lowercased suffix. Rdata is written raw (already expanded for the RFC 1035 types).
- 1–6 hold: two encodes of the same message do not share a map; case-insensitive compression points at the first owner, which is legal DNS. No cross-message state.

### PROXYv2 header (`proxyv2.header`)
- Source: the client and local tuples from `proxy_endpoints`. No stored copy. The same tuples always produce the same header. Holds. The header is the client identity Unbound and the observer see, so candidate 7 applies to it too.

### Tests
- `test_safesearch.py` records `storeQueryInCache` calls and forces the replacement to return True, the same as the shim. It checks call order, not that a later query hits a cache. It also locks the chase to RD-only (candidate 2) and the empty chase to NOERROR (candidate 1).
- `test_upstream_observer.py` locks the over-cap drop (candidate 5) and the once-only malformed warning. It does not cover a lost datagram (candidate 4) or a zone id.
- `conftest.py` `booted` shuts the module down after the test, which runs `deinit` then `uninstall`. A `boot` that raises never reaches `shutdown`; watcher threads from a failure after they start would be daemons left in the process. Latent, same family as the CWD note.
- These test files were not read line by line: `test_hostile.py`, `test_integration_unbound.py`, `test_listen_errors.py`, `test_no_module.py`, `test_privilege_drop.py`, `test_proxyv2.py`, `test_unbound_clause_shape.py`, `test_unbound_shim.py`, `test_connection_limits.py`, `test_dnswire.py`, `test_dot.py`, `test_frontend_e2e.py`, `frontend_helpers.py`, `dot_helpers.py`, `hang_guard.py`. Product paths they drive were read. Anything that exists only as a test assertion in those files is unexamined.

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
