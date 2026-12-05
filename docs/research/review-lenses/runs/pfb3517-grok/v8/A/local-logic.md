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

## 2. Inventory

Obligations: (1) boundaries (2) every decision (3) input the author did not picture (4) work inside the operation is kept (5) replacement matches the old function. "n/a" means the function does not replace an earlier one. "holds" is from code read. "assumed" names what was not read. Defects point at the candidate.

### dnswire.py

- `type_str` — unknown types become `TYPE{n}`. (1)(2)(3) hold: the map is a pure lookup, any `int` works. (4) n/a. (5) n/a.
- `Message.rcode` / `opcode` — low 4 bits and bits 11–14. (1)(2) hold for a 16-bit flag word. (3) holds: a larger `flags` int still masks. (4) n/a. (5) n/a. Extended rcode lives in OPT, and these properties do not read it; that shows up in C12 and C16, not here.
- `make_opt` — class is the UDP size, TTL is `0x8000` iff `do`. (1) holds at DO on/off. (2) holds. (3) a `udp_size` outside 0..65535 is still stored; `encode` will throw on pack. Latent, not a separate candidate: only `_edns_for` calls it, with the default 1232. (4)(5) n/a.
- `_label_text` / `labels_to_text` — `.` and `\` escaped, other non-printable as `\DDD`, empty label list is `.`. (1) holds at empty, printable, `.`, `\`, and a non-ASCII byte. (2)(3) hold. (4) n/a. (5) n/a. Space stays raw; `name_to_labels` does not split on space, so the codec round-trips. `rr_from_text`'s whitespace split is a different entry point and is not how parsed names are re-encoded.
- `name_to_labels` — root, empty, dangling escape, bad `\DDD`, empty label, 63-octet label, 255-octet name. (1) holds: 63 and 255 are accepted, 64 and 256 raise (`>` not `>=`). (2) holds for the escape branches, including a non-digit escape and a 3-digit value over 255. (3) holds for a missing trailing dot (treated as absolute) and for UTF-8 characters (encoded as UTF-8, then the octet cap applies). A lone surrogate raises `UnicodeEncodeError`, not `ValueError`; `set_return_msg` would not turn that into False. No caller feeds surrogates. (4) n/a. (5) assumed against Unbound's presentation parser.
- `encode_name` / `name_from_rdata` — wire name, and one uncompressed name from rdata. (1)(2) hold via `name_to_labels` / `_read_labels`. (3) `name_from_rdata` ignores bytes after the first name. The planted CNAME rdata is exactly one name. (4) n/a. (5) n/a.
- `_read_labels` — truncation, forward pointer, self-pointer, reserved label types, 255-octet expanded name, 127-pointer cap. (1)(2) hold: `target >= cur` rejects forward and self, so a cycle cannot form; hop cap is 127; label length 63 is legal and 64 is the reserved-type error. (3) a pointer into the header is accepted and the header bytes become labels. That is what the wire says. (4) the expanded length accumulates across a pointer, so a pointer chain cannot sneak past 255. (5) n/a.
- `_expand_rdata` — RFC 1035 layouts only; cursor must finish on `end`. (1)(2) hold for short fixed fields, names that run past `rdlength`, and trailing junk (`cur != end`). (3) types outside the layout, including ones that contain compressed names, are returned raw. See C13. (4) expanded names replace pointers for the layout types, so those bytes survive re-encoding. (5) n/a.
- `parse` — header, count precheck, questions, records, trailing bytes ignored. (1) holds: short header, counts that cannot fit, truncated question, truncated RR, rdata past the packet. The count precheck uses the minimum legal sizes (5 and 11), so it does not reject a valid compressed packet. (2) holds. (3) extra bytes after a well-formed message are ignored on purpose. (4) n/a. (5) n/a.
- `encode` / `put_name` — owner compression, case-insensitive, 14-bit offset cap. (1) holds: a suffix at offset `>= 0x4000` is not stored as a target; below that the pointer is `0xC000|offset` at a label boundary. (2) holds, including root (a single 0, not a pointer). (3) rdata is not compressed and not rewritten. Combined with C13. (4) earlier owners remain available as compression targets for later owners in the same message. (5) n/a. Case of the first writer is what a later pointer shows; that matches DNS compression.
- `_txt_rdata` — `shlex.split`, at least one string, each at most 255. (1)(2) hold for empty, 255, 256, and an unclosed quote. (3) POSIX shlex eats unrecognized backslashes, so a control TXT the module wrapped in quotes can lose a backslash or fail closed on a quote. The shipped control strings that I saw (`pfb_unbound.py:3779`) do not contain quotes. Assumed for other control replies. (4) n/a. (5) assumed against `sldns_str2wire_rr_buf`.
- `_soa_rdata` — seven fields, five counters in `0..0xFFFFFFFF`. (1)(2) hold. (3) `int("1_0")` is 10 in Python; the module writes plain decimals. (4) n/a. (5) assumed against Unbound.
- `rr_from_text` — `name ttl IN type rdata` for A, AAAA, CNAME, TXT, SOA. (1)(2) hold: missing fields, bad TTL, non-IN class, unknown type, bad address. TTL `0` is legal; TTL above `0xFFFFFFFF` raises. (3) the owner is validated with `name_to_labels` before the rdata is built, so a bad owner fails before a reply is half-built. (4) n/a. (5) assumed against Unbound's text RR parser. The module's own strings (`"{}. 3600 IN A {}"` with a stripped name, and `qname_str` which already has a trailing dot) stay single-dot names.

### proxyv2.py

- `header` — same family, v4 length 12, v6 length 36, TCP `0x1` / UDP `0x2`, version/command `0x21`. (1)(2)(3) hold: mixed families raise; packed addresses and ports match section 2.2 of the PROXY v2 spec as I know it. (4) n/a. (5) n/a. Ports outside 0..65535 raise in `struct.pack`; socket ports cannot.

### pfsense_dot.py

- `_text` / `_decode` — strip, reject empty, `b64decode(validate=True)`. (1)(2)(3) hold. (4) n/a. (5) n/a.
- `_ca_chain` — nearest CA first, stop on a missing ref or a repeated ref. (1)(2) hold for a loop, a break, and a chain of two (the code paths, and the tests describe the same thing; the tests are not the evidence). (3) duplicate `refid`s: the dict keeps the last CA. Latent. (4) each CA PEM is appended, not overwritten, except the duplicate-refid case. (5) n/a. Compared with the comment that Unbound is given the cert then the chain; the bytes are in that order.
- `read_settings` — missing file, bad XML, missing unbound section, empty ref, missing cert, bad base64, port. (1)(2) hold. An unparsable `tlsport` becomes 853. That is the function's stated rule ("853 unless it is not a port"), so it is not a candidate. (3) holds for the cases in the code. (4) the cert PEM and the CA PEMs are all joined into `chain_pem`. (5) assumed that this matches `unbound.inc` for `sslcertref` and `tlsport`. I did not read `unbound.inc`.
- `_refuse_passphrase` — raises `DotConfigError`. (1)(2) hold. (3) assumed: I did not execute `load_cert_chain`'s password callback. If OpenSSL calls it with arguments, a passphrase key raises `TypeError` instead, and `_dot_setup` would not catch that. (4) n/a. (5) n/a.
- `server_context` — TLS 1.2+, files `0600` in a private directory, removed when the `with` exits. (1)(2) hold for a load failure (`OSError` becomes `DotConfigError`). (3) assumed that `load_cert_chain` reads the files before the directory is deleted. That is how CPython's OpenSSL wrapper behaves, from memory. (4) both PEMs are written before the load. (5) n/a.

### pfb_upstream_observer.py

- `init_standard` — non-blocking Unix datagram; failure still returns True. (1)(2) hold, including a failed `register_inplace_cb_query_response`. (3) holds. (4) a socket that was created is kept; a failed socket leaves `_sock` unset and reports are skipped later. (5) n/a. Returning True on failure is what the comment says Unbound requires.
- `deinit` — closes `_sock` if set. (1)(2) hold for one call. (3) a second close is not guarded. Unbound calls deinit once. (4) n/a. (5) n/a.
- `inform_super` — returns True. (1)(2) hold. (5) n/a.
- `operate` — see C14. (1)(2) hold for NEW, PASS, and MODDONE. (3) fails closed to `MODULE_ERROR` for every other event. (4) does not read or write the reply. (5) n/a, except the pass-through claim in the module docstring, which C14 contradicts for unknown events.
- `relay_upstream_response` — one datagram, non-blocking send, OSError swallowed, other exceptions logged once. (1)(2) hold. (3) a missing `reply_list` sends `client: ""`. The proxy allows that (`_upstream_report`). (4) a failed send drops the report on purpose; the DNS reply is not touched. (5) n/a. The field set matches what `_upstream_report` reads: client, qname, qtype, flags, opts as `[code, hex]`.

### unbound_shim.py

- `_log` / `log_info` / `log_warn` / `log_err` — write to `sys.__stderr__`. (1)(2) hold. (4) n/a. (5) they do not use the module's log files; that is a different channel. Not a logic bug in the return value.
- `_registrar` / the five `register_inplace_cb_*` — store one callback per kind, return True. (1)(2) hold. (3) a second registration replaces the first. pythonmod does that too, from memory (assumed). (4) the previous callback is dropped. One callback per kind is the model. (5) assumed.
- `storeQueryInCache` / `invalidateQueryInCache` — return True / return None, store nothing. (1)(2) hold. (4) the "store" result is discarded. The proxy chases because the module still returns `MODULE_RESTART_NEXT` when store returns True. If this returned False, SafeSearch would take the baked path and never chase (`pfb_unbound.py:7373`). Returning True is what makes the chase run. The cache is documented as a no-op. (5) not equivalent to Unbound's cache, and the file says so. The observable the module uses (the boolean) is the one the chase depends on.
- `RRSets.__getitem__` — an `int` outside `0..len-1` is None; other indexes use `list`. (1)(2) hold for the past-the-end case the module uses (`range(an_numrrsets)`). (3) a negative index is None, not the last RRset. The module does not index rrsets negatively. (5) assumed against the SWIG wrapper for negative indexes.
- `reply_info` / `rrset_count` — stores flags, counts, ttl, security unchecked, authoritative from the caller. (1)(2) hold. (5) `authoritative` is set again by `DnsMsg` from the AA bit.
- `query_info` — `qname` re-encodes `qname_str`; `qname_list` is labels plus a root label, UTF-8; `qtype_str` / `qclass_str` as above. (1) holds for root (`[""]`, length 1, so `get_tld` leaves the TLD empty), one label (`[-2]` is that label), and `example.com.` (`[-2]` is `com`). (2) holds. (3) a non-UTF-8 label raises `UnicodeDecodeError`. `get_tld` catches that and uses an empty TLD (`pfb_unbound.py:2764`). (5) the file claims Unbound's property raises too. Assumed; I did not read pythonmod. A valid UTF-8 non-ASCII label becomes a Unicode string. If Unbound's list is raw octets, TLD and blocklist compares would differ. Assumed.
- `_rr_data` — 2-byte length plus rdata. (1)(2) hold. This is the shape `convert_ipv4`, `convert_ipv6`, and `convert_other` index at `[2:]`. (5) matches the comment in `convert_other`.
- `_build_rrsets` — see C5. (1) OPT is dropped and does not affect the min TTL; TTL 0 is a real minimum (`min` of the list). (2) the RRSIG-after path attaches and keeps data RRs before signatures (`insert` at `count`). (3) RRSIG-before fails C5. An RRSIG shorter than 2 bytes is its own RRset. (4) TTLs of attached signatures are appended and also included in the message min TTL, because `ttls.append` runs before the attach branch. (5) fails C5 against order-independent rrset assembly.
- `DnsMsg.__init__` — sections kept for re-encoding; `rep` built by `_build_rrsets`; AA from flags. (1)(2) hold. (4) the original RR lists are kept even when OPT is dropped from `rep`. `_answer` encodes those lists. (5) n/a.
- `DnsMsg.from_message` — first question or `fallback`; OPT stripped; CD cleared. (1)(2) hold, including a reply with no question and a fallback, and a reply with neither (raises). (3) a reply question that is not the client's question becomes `return_msg.qinfo`. The module's decisions use `qstate.qinfo`, which is the client question. (4) answers and authority are kept; OPT is removed on purpose (createResponse). (5) CD clearing and OPT removal are the claimed createResponse behavior. Assumed against `pythonmod_utils.c`. The identity relay (`pfb_dns_proxy.py:373`) sends the original bytes when the module does not replace the message, so the client still sees CD and OPT.
- `DNSMessage.set_return_msg` — text RRs, PKT_* bits summed into wire flags, False on `ValueError` without writing `return_msg`. (1)(2) hold: a bad RR leaves the previous `return_msg` (`:281` returns before the assignment). (3) PKT bits do not overlap, so `sum` equals OR. Rcode is not in `_PKT_WIRE`; the module sets `return_rcode` separately. (4) all three sections are encoded or none are. (5) the PKT-to-wire map matches the constants at `:42` for QR, AA, TC, RD, CD, RA, AD. Assumed against pythonmod's `set_return_msg` for anything beyond that map.
- `ExtState` — 16 slots, default 0. (1)(2) hold for `MODULE_ID` 0. (3) index 16 raises `IndexError`, which `resolve` turns into SERVFAIL. (5) n/a.
- `module_qstate` — see C10 for `query_flags`. Client address is stored on `mesh_info.reply_list.query_reply.addr`. Port defaults to 0. The shipped module reads the address and not the port (`get_q_ip`). (1)(2) hold. (4) `return_msg` starts None and `return_rcode` starts 0, which is why `_send` treats "finished with nothing" as SERVFAIL. (5) fails C10 for the flag encoding.
- `fire_reply_callback` / `fire_query_response` — missing callback is a no-op; a raising callback is logged and swallowed. (1)(2) hold. (4) the reply path still returns after a callback error (`_send` calls this before choosing the bytes). (5) assumed against pythonmod's "log and continue".
- `install` / `uninstall` — inject `__all__`, chdir, import; on failure `uninstall` restores builtins, `sys.modules`, and `sys.path`. CWD is left in `module_dir` on purpose. (1)(2) hold, including a second `install` (raises) and `uninstall` with nothing saved. (3) `os.chdir` sits outside the `try`. A missing directory raises `FileNotFoundError` after builtins are patched and `uninstall` is not called. The process is exiting through `serve`'s `raise`, so the leak does not survive a running server. (4) a failed import does call `uninstall` and restores the previous `pfb_unbound` module if there was one. (5) n/a.

### pfb_dns_proxy.py

- `ensure_stderr_sink` — `basicConfig` on `sys.__stderr__` only when `LOG_DIR` is not writable. (1)(2) hold. (3) `basicConfig` is a no-op if the root logger already has handlers; a fresh process does not. (4) n/a. (5) n/a.
- `boot` / `shutdown` — install, `init_standard`, on failure uninstall and restore stderr; shutdown always uninstalls. (1)(2) hold for True, False, and a raising `init_standard`. (4) stderr is restored on both the failure path and shutdown. (5) n/a.
- `lookup_user` — `KeyError` becomes `DropError`. (1)(2) hold, including `""`. (5) n/a.
- `drop_privileges` — see C9. (1) the order is groups, gid, uid, so a failed `setuid` cannot leave the process unable to report the error while still root if `setuid` is what failed; a failed `setgid` after `setgroups([])` has already cleared the supplementary set and then raises, and `serve` exits. (2) an `OSError` becomes `DropError`. (4) n/a. (5) not equivalent to a full `initgroups` switch.
- `_unmapped` — strip `%zone`, map IPv4-mapped IPv6 to IPv4. (1)(2)(3) hold for v4, v6, mapped v6, and a zone id. A non-address raises; callers pass socket names. (5) n/a.
- `proxy_endpoints` — mixed families become the client's unspecified address. (1)(2) hold for the four combinations (v4/v4, v6/v6, mapped client with v6 local, v6 client with v4 local). (3) holds. (4) ports are copied. (5) n/a. `create_server` sets `IPV6_V6ONLY`, so a mixed pair is not produced by this process's own listeners unless the kernel still reports one. The function's result in that case is the unspecified destination, which is what the code says.
- `parse_hostport` — see C1. (1) fails the unbracketed-IPv6 boundary. Bracketed `[::1]:5353`, `127.0.0.1:5353`, port 1, and port 65535 hold. Port 0 and 65536 raise. (2) the "last field is digits" decision is the bug. (3) `[]:53` yields an empty host. (5) n/a.
- `Listener.close` — closes TCP and UDP if present. (1)(2) hold. (5) n/a.
- `bind` — family from `":" in host`, TCP then UDP on the same chosen port, both closed on any error. (1)(2) hold for v4, v6, port 0 (UDP follows `getsockname`), and `OSError`. (3) a hostname without a colon is `AF_INET`. The CLI asks for an address. (4) a UDP failure closes the TCP socket that was already open. (5) n/a.
- `bind_all` — one failure is a warning and that address is omitted; an empty result is allowed. (1)(2)(4) hold. `serve` turns an empty UDP+TCP list into `ListenError`. (5) n/a.
- `_edns_for` — first OPT only, DO bit only, UDP size 1232. (1) DO on and off hold. (2) no OPT returns `[]`. (3) a second OPT is ignored; options in the OPT rdata (cookie, ECS) are not copied. Cookie-less replies are what a server that does not implement cookies sends; I am not filing that as a defect. The UDP size and DO choices are part of C2. (4) the DO bit is the only OPT input that survives. (5) n/a.
- `_error` — see C16. For rcode 0..15: QR, RA, echoed RD and CD, echoed question, echoed DO-only OPT. (1) holds for FORMERR and SERVFAIL and NXDOMAIN as used. (2) holds. (4) the question list is whatever the caller passed; header-only FORMERR passes an empty list on purpose (`resolve` `:340`). (5) "like error_encode" is assumed against Unbound for the SOA-less NXDOMAIN shape. The module's own NXDOMAIN block asks for a bare rcode (`pfb_unbound.py:7619`).
- `_answer` — QR, RA, AA from the message, RD and CD from the query, sections from the message, plus `_edns_for`. (1)(2) hold for those bits. TC, AD, and the header rcode in `msg.rep.flags` are not copied. Synthesized NOERROR answers from `set_return_msg` have no rcode in the flags and no TC. The chase path is C2. (4) answer, authority, and additional lists are all encoded. (5) n/a.
- `_is_u16` — int, not bool, 0..65535. (1)(2)(3) hold, including `True` and a float. (5) n/a.
- `_upstream_report` — JSON object with the five keys, caps, `ipaddress` when client is non-empty, hex options. (1) holds at the cap boundaries (qname 1024, 8 options, 8192 hex digits, u16 edges). (2) bad JSON, bad types, odd hex, and a bad IP raise `ValueError`, which the caller logs once. (3) an empty client is allowed and becomes the module's "no address" path, which logs as the resolver. A link-local with a zone id fails `ipaddress` and the report is dropped. Assumed that Unbound's `addr` string has no zone; I did not check. (4) every accepted option is appended. (5) the shape matches `relay_upstream_response` in the observer.
- `Frontend._operate` — calls `operate` and returns `ext_state[id]`, ignoring the boolean. (1)(2) hold for the shipped module, which sets `ext_state` on every return. (3) a False return with ext_state left at 0 becomes SERVFAIL later, because 0 is not `MODULE_FINISHED`. Latent. (4) n/a. (5) assumed: pythonmod treats the boolean as meaningful. I did not read it.
- `Frontend.resolve` — see C2, C3, C4, C11, C12, C17. (1) short header and QR hold (drop). Opcode non-zero does not hold (C11). `qdcount != 1` and too many extra RRs are header-only FORMERR. Parse failure is FORMERR. (2) no module relays or SERVFAILs on silence. With a module: WAIT_MODULE forwards, identity plus unchanged rcode relays the original bytes, RESTART_NEXT chases once, anything else left unfinished becomes a bare SERVFAIL and clears the message. (3) an exception in the module or in parsing the upstream reply becomes SERVFAIL and does not leak the partial message (`:380`). (4) the identity check keeps the original bytes when the module does not replace the message, which is what preserves Unbound's compression and EDE. In-place mutation of the same `return_msg` would be lost; the shipped module replaces the object via `set_return_msg` or only changes `return_rcode` / `rep.security`. `rep.security` is not on the wire. (5) the NXDOMAIN `base_rcode` choice is C12.
- `Frontend._chase_cname` — see C2, C3, C4, C13. (1) a missing or non-CNAME plant returns `MODULE_ERROR` without forwarding. (2) one chase, then the module's state is returned as-is, so a second RESTART_NEXT becomes SERVFAIL in `resolve`. (3) an unparseable chase reply raises and `resolve` SERVFAILs, which the comment states. Timeout is "no answers", which the module turns into the baked IP. That part matches the module. (4) fails: rcode, TC, authority, and additional of the chase reply are not in the message the module or the client sees. (5) this is the stand-in for the iterator. It is not equivalent on RD, CD, TC, or error rcodes with answer records.
- `Frontend._send` — rcode 0 with no message becomes SERVFAIL; callback fires first; relay wins over a rebuild; non-zero rcode is `_error`. (1)(2) hold for NOERROR-with-message, NXDOMAIN, and SERVFAIL (the servfail callback name is selected from rcode 2). (4) when `relay` is set, the original bytes are what the client gets even though the callback saw the parsed `rep` (CD cleared, OPT removed). The logger uses RRsets and `return_rcode`, not those bits. (5) "bare error when rcode != 0" matches the module's NXDOMAIN block, which sets no message.
- `Frontend.relay_upstream_response` — first malformed report is logged, later ones are quiet, a good report fires the callback. (1)(2)(4) hold. (5) n/a.
- `serve_observer` — see C15. A non-socket at the path raises and is left in place. A stale socket is replaced. (1)(2) hold for those two. (4) the transport is stored only after the endpoint is created; a failure closes the socket. (5) n/a.
- `spawn` / `_task_done` — log a finished task's exception. (1)(2) hold. A cancellation is not logged. (5) n/a.
- `serve_listeners` — TCP, and UDP when present; DoT is the same handler with a context. (1)(2) hold. (4) every listener is started or the exception propagates to `serve`, which stops the frontend. (5) n/a.
- `stop` — closes servers, clients, UDP, the observer socket, cancels tasks. (1)(2)(4) hold, including a missing observer file. (5) n/a.
- `_turn_away` — one warning per burst, close without reading. (1)(2) hold. (5) n/a.
- `_tcp_client` — see C17. The cap check and the add to `_clients` have no `await` between them, so the count cannot race on one loop. Handshake is inside the slot. Peer-less connections close and do not take a slot. Idle timeout and short read end the connection. A write timeout is an `OSError` on 3.11+ (`TimeoutError` subclasses it) and closes. (1)(2) hold for the cap. (4) `finally` always drops the client and the upstream connection, and clears `tcp_overloaded` when the set is empty. (5) n/a.
- `_UdpServer.datagram_received` / `_handle` — cap, one warning per burst, inflight decremented in `finally`, overloaded cleared at 0. (1)(2)(4) hold. A send error is logged by `_task_done` and the client gets nothing. (5) n/a.
- `_ObserverServer.datagram_received` — calls `relay_upstream_response`. (1)(2) hold. (5) n/a.
- `_ReplyCatcher` / `_forward_udp` — see C6. Connect failure and timeout return None. The socket is connected to the upstream address, so off-path packets are not delivered. (1) the ID check's lower bound is wrong (2 bytes, not 12). (4) `finally` closes the transport. (5) n/a.
- `_TcpUpstream.__call__` / `close` — see C7. A reused connection that fails is tried once more; a fresh connection that fails is not. (1)(2) hold for that retry rule, including the idle-close case the comment describes. (3) a timeout after the query was written still retries on a reused connection, so Unbound can see the query twice. DNS queries are idempotent. (4) `close` drops both streams before the retry, so the new connection sends the proxy header again. (5) n/a.
- `parse_args` — see C1 and C8. Defaults match the docstring (listen unset, port 53, upstream `127.0.0.1:5353`, module dir `/var/unbound`). `--port` is any int; an unusable port fails later in `bind` with `ListenError`. (5) n/a.
- `_dot_setup` — `DotConfigError` logs and returns `(None, None)`. Other exceptions propagate. (1)(2) hold for the config error. (4) a bad certificate does not clear the plain listeners; `serve` only binds DoT when settings exist. (5) n/a.
- `serve` — lookup user, DoT, bind, drop, boot, serve, observer failure is non-fatal, stop, shutdown. (1)(2) hold: unknown user and no bound address raise before boot; a DoT miss leaves plain DNS; an observer miss logs and continues. (4) `finally` stops the frontend and, if the module booted, shuts it down. A boot failure closes the listening sockets before the raise. (5) n/a.
- `main` — `DropError` and `ListenError` print one line and return 1. Anything else, including a failed `boot`, propagates. That is a thin wrapper around `serve`'s raise. Not filed: the process still exits non-zero and the listeners are closed. (1)(2) hold for the two types it catches.

### Tests

Every `def test_*` and helper under `tests/dns_proxy/` is unexamined as a function under these obligations. I read portions of `test_frontend_e2e.py`, `test_safesearch.py`, `test_dnswire.py`, `test_dot.py`, and the test names elsewhere as claims about intended behavior, not as evidence that an obligation holds. `__pycache__` is not source.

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
