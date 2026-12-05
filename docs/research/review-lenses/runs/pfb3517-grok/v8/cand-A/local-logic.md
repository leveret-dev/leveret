# Local logic, run A

Pre-walk used: [Prewalk local-logic](t3-thread://v2/b432a8c5-0413-4028-8c04-7d343097874c/thread:delegated-task:command%3Amcp%3A62e947d5-9f01-4ad7-90cf-f86a6f82e703%3Adelegate-task%3A8fa1c7c5-cf67-497c-b095-6b5f532a0b1f). It was a head start only. Verdicts below are from the checkout, not from that list. No private copy was run. Unbound's own pythonmod sources were not opened; where a verdict needs them, the row says so.

Checkout: `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/pfb-3517`, head `8ce115ea7e36968faba216c9769fa5c4b268c29b`.

## 1. Candidates

### C1. `parse_hostport` accepts an IPv6 literal with no real port
- reach: supported
- confidence: sure
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:179`
- what is wrong: The split is `rpartition(":")`, then "the last field is a port if it is all digits". Bracketed `[::1]:5353` works. An unbracketed IPv6 address whose last hextet is numeric is accepted as a different host and that hextet as the port.
- scenario: `--upstream ::1`, `--upstream ::5353`, or `--upstream 2001:db8::53`. Also `[]:53`: the host `[]` is non-empty before the bracket strip, so the returned host is `""`.
- consequence: Argument parsing succeeds. The process listens, then every forwarded query connects to host `:` or `2001:db8:` (or `""`) on that port, gets no upstream, and the client receives SERVFAIL. Plain DNS on the box is blackholed while the proxy looks up.
- reasoning: `":".rpartition` on `::1` yields host `:` and port `1`. On `2001:db8::53` it yields host `2001:db8:` and port `53`. Both pass `port.isdigit()` and `0 < port < 65536`. `parse_args` only checks that this function does not raise (`pfb_dns_proxy.py:689`).

### C2. SafeSearch chase can outgrow the client and never says truncated
- reach: supported
- confidence: likely
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245` (`_edns_for`), `:399` (chase query), `:256` (`_answer`)
- what is wrong: The chase asks Unbound for up to 1232 bytes and copies the client's DO bit, but the reply sent to the client is rebuilt with no TC bit and no check against the client's advertised UDP size. Authority and additional of the chase reply are dropped (`:402` passes `[], []`).
- scenario: UDP client, EDNS payload 512 (or no EDNS), DO set, SafeSearch CNAME name (`safesearch_cname_redirect` in `pfb_unbound.py:7312`). Unbound returns a DNSSEC answer larger than the client buffer, possibly with TC already set.
- consequence: The client gets an oversized UDP payload with TC clear, so it does not retry over TCP and the SafeSearch name times out. If the truncated chase had no A/AAAA in the first slice, the module's "no address" branch answers with the baked IP instead (`pfb_unbound.py:7362`), and the live addresses are never fetched.
- reasoning: `make_opt` defaults `udp_size` to 1232 and `_edns_for` only copies the DO bit from `opt.ttl & 0x8000`. The chase flags are only `RD` plus that OPT. `_answer` builds `QR|RA|AA|RD|CD` and never reads TC or the query OPT class. Relayed (non-chase) replies avoid this because the original bytes, which Unbound sized to the client's OPT, are returned. What would settle the "larger than 512" part: one DNSSEC answer for a real SafeSearch target. The missing TC/size check does not depend on that.

### C3. The chase is always recursive and never checking-disabled
- reach: supported
- confidence: sure
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:399`
- what is wrong: The chase message is `Message(random_id, RD, [target], OPT)`. The client's RD=0 is ignored. The client's CD is not copied. The final `_answer` then copies the client's RD and CD onto that result (`:258`).
- scenario: A query with RD clear, or with CD set, for a name whose SafeSearch entry is a CNAME redirect.
- consequence: RD=0 still causes a recursive lookup of the target; the answer echoes RD=0 while containing the chased records. CD=1 still lets Unbound validate; a DNSSEC failure comes back with no addresses, the module substitutes the baked IP (`pfb_unbound.py:7286`), and the client that asked for the unchecked data gets that synthetic address with CD echoed.
- reasoning: Flag literal is `dnswire.RD` only. `_edns_for` does not carry CD. The module does not look at RD or CD before `safesearch_cname_redirect`.

### C4. A chase reply with an error rcode and address records is a success
- reach: supported
- confidence: likely
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:401`
- what is wrong: Only `wire is None` becomes "no answers". Any parseable reply contributes `reply.answers` and the rcode, TC, and question are ignored. The planted flags (NOERROR) are what the module and `_answer` see.
- scenario: Unbound answers the target with SERVFAIL, REFUSED, or NXDOMAIN but leaves an A/AAAA in the answer section (a sinkhole, a stale additional, or a CNAME plus an address on an error rcode).
- consequence: `_ss_answer_has_address` is true, so the client gets NOERROR and those addresses as the SafeSearch result instead of the baked IP or the error.
- reasoning: Empty-answer SERVFAIL/NXDOMAIN/timeout falling through to the baked IP matches the module comment and is not this candidate. This one is the non-empty answer section on a non-success rcode. What would settle how often Unbound emits that shape: a packet capture; the branch itself is unconditional.

### C5. An RRSIG placed before its RRset becomes a second RRset and can flip the DNSBL CNAME walk
- reach: supported
- confidence: sure
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:210`
- what is wrong: An RRSIG is attached only when the covered RRset is already in `by_key`. If the signature comes first, `covered` is None and the RRSIG is inserted as its own RRset (`type_str` `RRSIG`, `count` incremented). Unbound's rrset assembly matches signatures to covered types independent of order; this shim does not (obligation 5).
- scenario: A DNSSEC answer whose answer section is RRSIG then CNAME, and nothing else, for a name that is not itself listed, whose CNAME target is listed. `python_cname` is on.
- consequence: `an_numrrsets` is 2, so `pfb_unbound.py:7538` (`if r.an_numrrsets > 1`) walks the CNAME and the client gets the block answer. The same bytes with the RRSIG after the CNAME are one RRset, the walk does not run, and the signed CNAME is relayed. Order on the wire changes whether the name is blocked.
- reasoning: The attach is the `continue` at `:216`, which only runs when `by_key` already has the covered key. A later data RR of that type creates a new RRset rather than pulling the signature in. The relay identity check (`pfb_dns_proxy.py:373`) does not save this: the module replaces `return_msg` when it decides to block, so the client is sent the block, not the original bytes.

### C6. UDP treats any 2-byte ID match as the whole reply
- reach: supported
- confidence: sure
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:604`
- what is wrong: `_ReplyCatcher.datagram_received` completes the future when `data[:2] == query_id`. It does not require a header (12 bytes) or QR.
- scenario: A datagram of 2 to 11 bytes that starts with the query id arrives on the connected upstream socket before a real reply (a short read, a proxy-protocol glitch, a second datagram).
- consequence: That datagram is the reply. In module mode `dnswire.parse` raises and the client gets SERVFAIL (`resolve` `:377`). In `--no-module` the short bytes are written to the client (`:352`). The real reply is ignored because the future is already done.
- reasoning: `data[:2]` of a 2-byte datagram equals the 2-byte id. `resolve` drops `len < 12` only for the client packet, not for what `forward` returns, except by failing the later parse.

### C7. TCP/DoT upstream replies are not matched to the query id
- reach: supported
- confidence: suspicion
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:653`
- what is wrong: `_TcpUpstream.__call__` returns the next length-prefixed blob. UDP rejects a mismatched id (C6). TCP does not look at the id or QR.
- scenario: The bytes after the length prefix are a DNS message for a different id (upstream desync after a short read, or a delayed response).
- consequence: Module mode parses them and may relay them. The client matches on id, drops them, and the query times out with no SERVFAIL from the proxy. `--no-module` writes them straight through.
- reasoning: The read is `readexactly(2)` then `readexactly(size)` with no comparison to `wire[:2]`. What would settle it: whether a local Unbound can emit a mismatched id on a kept-alive proxy-protocol connection. The asymmetry with UDP is in the code either way.

### C8. `--timeout` is any float, including 0, negative, and NaN
- reach: supported
- confidence: likely
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:678`, used at `:625` and `:647`
- what is wrong: `type=float` has no lower bound. `parse_hostport` rejects port 0; timeout 0 is kept.
- scenario: `--timeout 0`, `--timeout -1`, or `--timeout nan`.
- consequence: For `timeout <= 0`, `asyncio.wait_for` completes immediately with a timeout (this rests on CPython's `wait_for`, which I did not execute here), so every query that needs Unbound is SERVFAIL while listeners stay up. NaN is not `<= 0`; `call_later(nan)` raises, `resolve` turns that into SERVFAIL as well. Block answers that never forward still work, so the failure looks like "Unbound is down" only for allowed names.
- reasoning: The value is stored as `args.timeout` and passed into `Frontend` unchanged (`:741`). No other check exists.

### C9. `drop_privileges` installs an empty supplementary set
- reach: supported
- confidence: suspicion
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:153`
- what is wrong: "Become `account`" does `os.setgroups([])`, then `setgid` of the primary gid, then `setuid`. It does not call `initgroups`, so groups the account belongs to besides the primary gid are gone.
- scenario: `--user` names an account whose read or write access to `/var/unbound`, the DNSBL files, or `/var/log/pfblockerng` comes from a supplementary group.
- consequence: After a successful drop the process is that uid but not those groups. `init_standard` or later logging fails, or list reloads cannot read their files, and queries that needed them SERVFAIL or stop being logged. The sockets are already bound, so the process stays up.
- reasoning: `setgroups([])` is unconditional. What would settle the impact: the pfSense user's group list and the modes of those directories. The credential result itself is certain.

### C10. `qstate.query_flags` is the wire header, not the PKT_* bits the rest of the shim uses
- reach: latent
- confidence: sure
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:353` and `unbound_shim.py:42`
- what is wrong: `module_qstate` stores `query.flags` from the DNS header (`RD` is `0x0100`). `PKT_RD` is `8`. `DNSMessage.set_return_msg` converts PKT_* bits to wire bits (`:283`). Nothing converts the inbound flags the other way.
- scenario: Any caller that evaluates `qstate.query_flags & PKT_RD` (or CD, AA, QR). The shipped `operate` does not read `query_flags` today.
- consequence: A recursive query looks non-recursive. A later edit of `pfb_unbound.py` that trusts `query_flags` the way it trusts `PKT_RD` when building `DNSMessage` will skip recursion-dependent behavior or set the wrong reply flags.
- reasoning: Wire RD `& PKT_RD` is 0. The two encodings are both in this PR and are not the same value. Obligation 5 against pythonmod, which exposes PKT_* constants for these tests.

### C11. A non-zero opcode skips the record cap and is forwarded whole
- reach: supported
- confidence: sure
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:337`
- what is wrong: After the 12-byte and QR checks, any opcode other than QUERY is `forward(wire)` with no `MAX_QUERY_RRS` check and no parse. The comment on `resolve` says a hostile packet costs a constant and every FORMERR is header-only. That is true only for opcode 0.
- scenario: TCP or DoT client sends a 64KiB message with opcode NOTIFY, UPDATE, or an unknown opcode.
- consequence: The proxy opens an upstream exchange and writes the whole payload to Unbound. The in-process caps (`MAX_QUERY_RRS`, name-length limits, compression-hop cap) do not apply. A client that can speak TCP can make the proxy spend an upstream slot and a full copy per such message.
- reasoning: The opcode test returns before `qdcount` / `MAX_QUERY_RRS` (`:339`) and before `dnswire.parse`.

### C12. NXDOMAIN is presented to the module as return_rcode 0
- reach: supported
- confidence: suspicion
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:368`
- what is wrong: `base_rcode` is 0 when the header rcode is NOERROR or NXDOMAIN. The rcode stays in `DnsMsg.rep.flags` only. `get_details_reply` (`pfb_unbound.py:3569`) relabels the log line from `return_rcode` only when that value is non-zero. The comment says this matches Unbound's iterator. That comment was not checked against Unbound.
- scenario: An upstream NXDOMAIN whose answer section is not empty, and the module does not replace the message. The bytes are relayed (`return_rcode` stays 0, identity unchanged), so the client still sees NXDOMAIN. The log path does not.
- consequence: If the real iterator sets `return_rcode` to NXDOMAIN (3), this proxy logs the answer addresses (or the "no answer section" heuristic) instead of `rcodeDB`'s `NXDOMAIN`. If the iterator really leaves `return_rcode` at 0, there is no difference.
- reasoning: The mask is `reply.rcode not in (RCODE_NOERROR, RCODE_NXDOMAIN)`. What would settle it: Unbound's iterator assignment to `qstate.return_rcode` on NXDOMAIN before MODDONE. I did not open that source.

### C13. Chase re-encoding leaves compression pointers in non-RFC1035 rdata
- reach: latent
- confidence: sure
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:242` and `pfb_dns_proxy.py:401`
- what is wrong: `_expand_rdata` expands names only for types in `_NAME_LAYOUTS` (NS, CNAME, SOA, PTR, MX, and the old MD/MF/MB/MG/MR/MINFO). Other rdata is copied raw, pointers included. `encode` writes rdata unchanged and compresses owner names only. `_chase_cname` parses the chase reply and `_answer` encodes a new packet.
- scenario: `MODULE_RESTART_NEXT` for a type whose answer rdata contains a compressed name (SRV, DNAME, HTTPS, SVCB, NAPTR). The only caller today is SafeSearch for A/AAAA, whose name-bearing answer type is CNAME, which is expanded.
- consequence: The client receives rdata pointers that still name offsets in the upstream packet. Those offsets are not names in the new packet, so the record is corrupt. A and AAAA rdata have no names, so the current SafeSearch chase does not hit this.
- reasoning: `layout is None` returns `data[start:end]` with no pointer rewrite. The new packet's header and owners are a different size from the upstream packet.

### C14. The observer turns every event it does not know into MODULE_ERROR
- reach: supported
- confidence: suspicion
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:70`
- what is wrong: NEW and PASS wait for the next module. MODDONE finishes. Any other event sets `MODULE_ERROR`.
- scenario: Unbound delivers `module_event_reply`, `noreply`, `capsfail`, or `error` to this python module (the values sit between PASS=1 and MODDONE=5, and error is the one after MODDONE). The shim's own constants omit them (`unbound_shim.py:57`); inside Unbound the real constants are used.
- consequence: A timeout or capability failure that Unbound reports as one of those events fails the query instead of letting the mesh finish. The observer is documented as changing nothing about the answer.
- reasoning: The `else` branch is unconditional. What would settle it: which `module_ev` values pythonmod actually passes to `operate`. I did not open that source.

### C15. Observer socket is world-usable until chmod
- reach: hostile
- confidence: likely
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:447`
- what is wrong: `bind` then `chmod(path, 0o600)`. The window uses the process umask.
- scenario: Another local uid connects or sends a datagram in that window.
- consequence: `relay_upstream_response` will log an upstream block and bump the module's counter for whatever client, qname, and flags the datagram claims (`_upstream_report` only checks shape). It does not change the DNS answer. A datagram that is huge is `json.loads`'d on the event loop before the size caps (`:271` runs only after the parse), so it also stalls query handling.
- reasoning: `os.chmod` is after `sock.bind`. Caps (`MAX_REPORT_OPTIONS`, `MAX_REPORT_QNAME`, `MAX_REPORT_OPTION_HEX`) apply to fields of an already-parsed object.

### C16. `_error` ORs the rcode into the flag word with no 4-bit mask
- reach: latent
- confidence: sure
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:252`
- what is wrong: `flags = QR|RA|(RD|CD)|rcode`. Header rcode is 4 bits. Rcode 16 (`BADVERS`) is `0x10`, which is the CD bit, and the on-wire rcode becomes 0. There is no OPT extended-rcode byte.
- scenario: A caller sets `return_rcode` above 15. The shipped module sets 0 or 3, and the proxy sets 1 or 2. Nothing does that today.
- consequence: The client sees NOERROR (or a low rcode) with CD forced, not the extended rcode.
- reasoning: `0x10` is `dnswire.CD`. The same OR is the only place a synthesized rcode is written.

### C17. A too-short TCP frame is consumed and not answered
- reach: hostile
- confidence: sure
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:543` and `:334`
- what is wrong: The TCP loop reads a length and that many bytes, then writes a reply only when `resolve` returns bytes. `len(wire) < 12` and QR=1 return None.
- scenario: A TCP or DoT client sends a length-prefixed payload shorter than 12 bytes, or a response (QR=1), then waits for a reply. A pipelined next query is answered as if it were the next response on the stream.
- consequence: The client blocks until the 30s idle timeout closes the connection. If it pipelined a real query behind the short frame, the next response it reads is for the later query.
- reasoning: `if reply is not None: writer.write(...)` is the only write. UDP drop of a short datagram does not desynchronize a stream; TCP does.

## 3. Outside my lens

- The chmod window (C15) is also a local-user injection into the block log; I did not trace the counter write beyond `inplace_cb_query_response`.
- `config.xml` is parsed with `xml.etree` and treated as trusted. I did not check entity expansion.
- A large observer datagram blocks the loop (C15); I did not measure it.

## Not checked

- Unbound source for `qname_list` decoding, iterator `return_rcode` on NXDOMAIN, `createResponse` CD/OPT handling, `mesh_send_reply` for a non-zero rcode that also has a message, and which `module_ev` values reach a python module.
- `unbound.inc`'s reading of `sslcertref` and `tlsport`.
- Executing `asyncio.wait_for` with timeout `<= 0` or NaN on this interpreter (C8 rests on CPython's implementation).
- The pfSense account's supplementary groups and the modes of `/var/unbound` and `/var/log/pfblockerng` (C9).
- A live DNSSEC SafeSearch answer's size (the missing TC check in C2 does not depend on it).
- Function-by-function review of `tests/dns_proxy/`.
