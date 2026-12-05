# Lens external-contracts, run A

Discovery only. Checkout `pfb-3517` at `8ce115ea7e36968faba216c9769fa5c4b268c29b`, Python under `src/usr/local/pkg/pfblockerng/dns_proxy/` and `tests/dns_proxy/`. Pre-walk subagent wrote `out8-grok/A/prewalk-external-contracts.md` and returned the list; the inventory below is from a separate read of the code and of the contracts named in each row. Nothing in the checkout was modified.

Supported range taken from the tree: Python `==3.11.*` (`pyproject.toml`, `.python-version` 3.11.15, CI matrix comment "Today: 3.11"), runtime pfSense/FreeBSD, tests on Linux. `pfb_python.sh` execs whichever single `pyNN` the package depends on; the proxy's own claim is "Python 3.11+".

## Candidates

1. reach: supported. confidence: sure. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:256` and `:398`.
   What is wrong: UDP replies the proxy builds itself never set the TC bit and are not cut to the requestor's UDP payload size. The SafeSearch chase also asks Unbound for a 1232-byte buffer, then throws away that reply's TC bit and keeps only its answer RRs.
   Scenario: A client sends a UDP query that takes the SafeSearch CNAME path (`safesearch_cname_redirect` returns `MODULE_RESTART_NEXT`). `_chase_cname` builds the follow-up with `_edns_for`, which calls `make_opt()` and so advertises UDP size 1232 and copies only the DO bit (`pfb_dns_proxy.py:245`, `dnswire.py:123`). Unbound answers on the per-query UDP socket. If that answer has TC set, or is simply bigger than the size the client advertised, `dnswire.parse(wire).answers` keeps the RRs that fit and `DnsMsg` is built from `planted.rep.flags` (the planted CNAME, which has no TC). `_answer` then sets `QR|RA`, copies AA, and copies the client's RD and CD. TC is not among those bits. The datagram is `sendto`'d as-is.
   Consequence: The client receives a partial answer that looks final. A validating client will not retry over TCP, and can cache an incomplete signed answer or an incomplete address list. The same builder is what emits DNSBL and FORMERR/SERVFAIL replies; those are small once owner-name compression runs, so the chase is the path that actually loses data.
   Reasoning: RFC 1035 §4.2.1 limits a UDP message to 512 octets unless EDNS raises it, and requires TC plus truncation when it does not fit. RFC 6891 §6.2.5 / §7: the requestor's CLASS is the payload size the responder must honor. Read RFC 6891 (rfc-editor) and the functions above. `_forward_udp` (`:613`) matches the reply on a connected socket and returns Unbound's bytes unchanged, including TC; the chase discards that header.

2. reach: latent. confidence: sure. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245`.
   What is wrong: An OPT whose VERSION is not 0 is answered as a normal EDNS(0) reply. BADVERS is never produced.
   Scenario: A query carries one OPT whose TTL has a non-zero VERSION (bits 16–23). `_edns_for` looks only at bit 15 (`opt.ttl & 0x8000`) and `make_opt` writes VERSION 0, extended RCODE 0, empty rdata. `resolve` does not read the version before it answers or forwards.
   Consequence: The client is supposed to learn that this server does not speak that EDNS version (RFC 6891 §6.1.3: responder MUST answer RCODE=BADVERS, extended RCODE 1, header RCODE FORMERR). It instead gets a version-0 answer, or a forwarded Unbound answer, and cannot tell the proxy's EDNS level.
   Reasoning: Read RFC 6891 §6.1.3. No deployed EDNS version other than 0 is in wide use; that is reach, not a reason the MUST is met. What would settle any doubt is a query with VERSION=1 and an empty OPT rdata: the proxy should emit BADVERS and does not.

3. reach: hostile. confidence: sure. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:336` and `dnswire.py:280`.
   What is wrong: Two or more OPT RRs in one query are parsed and processed. RFC 6891 §6.1.1 says that query MUST get FORMERR.
   Scenario: QR=0, opcode 0, one question, two OPT RRs in additional, total RR count ≤ `MAX_QUERY_RRS` (8). The count check passes. `parse` appends both. `_edns_for` uses the first and ignores the second. The query is filtered or forwarded.
   Consequence: A message the standard rejects is treated as a normal query. The two OPTs can disagree on payload size, version, or DO; the proxy silently picks the first.
   Reasoning: Read RFC 6891 §6.1.1 and `parse`'s additional-section loop. Nothing counts TYPE_OPT.

4. reach: latent. confidence: sure. `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:221`.
   What is wrong: A compression pointer with `target >= cur` is a hard `WireError`. RFC 1035 §4.1.4 defines the pointer as a 14-bit offset from the start of the message and does not require it to point backward.
   Scenario: A query or an upstream reply contains a forward pointer (or a pointer to its own offset). `parse` raises. In `resolve`, a client query becomes FORMERR (`:343`); an upstream reply becomes SERVFAIL via the `except Exception` at `:377`. The chase path does the same.
   Consequence: A legal message is refused. `tests/dns_proxy/test_dnswire.py:172` locks the rejection in.
   Reasoning: Read the pointer check and RFC 1035 §4.1.4. Backward-only pointers are a local loop defence (the comment says so); they are not the wire rule. Unbound's own encoder usually points backward, so ordinary Unbound replies still parse. What would settle practical reach is a packet from a sender that emits a forward pointer (legal, uncommon).

5. reach: hostile. confidence: likely. `src/usr/local/pkg/pfblockerng/dns_proxy/unbound_shim.py:179`.
   What is wrong: `query_info.qname_list` round-trips the presentation name and `decode("utf-8")`s each raw label, so a NUL inside a label stays in the string. Unbound's `GetNameAsLabelList` (`pythonmod/interface.i`) copies the label into a C buffer and calls `PyString_FromString`, which stops at the first NUL.
   Scenario: A question label is `com\x00x` (or any label with an embedded 0x00). The proxy's `get_tld` (`pfb_unbound.py:2755`) reads `qname_list[-2]`. The shim yields a label that contains NUL. Unbound's pythonmod yields the prefix before the NUL.
   Consequence: TLD allow-list and HSTS checks (`tld_allow_list` / `hsts_tlds`) see a different label in the proxy than they see when the same module runs inside Unbound. A name the appliance would treat as TLD `com` can miss the list here, or the reverse for a list entry that itself contains a NUL.
   Reasoning: Read `interface.i` `GetNameAsLabelList` (the copy into `buf[]` then `PyString_FromString`) and the shim property. Invalid UTF-8 still raises on both sides (the module catches it in `get_tld`). The NUL case is the split. What would settle it: one query whose TLD label contains `0x00`, compared through `get_tld` under the shim and under Unbound's pythonmod.

6. reach: supported. confidence: sure. `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:61`.
   What is wrong: `_expand_rdata` decompresses names only for the RFC 1035 layouts in `_NAME_LAYOUTS` (NS, MD, MF, CNAME, SOA, MB, MG, MR, PTR, MINFO, MX). SRV, NAPTR, SVCB, HTTPS, and every other type that carries a domain name are copied with their compression pointers still in the rdata.
   Scenario: Unbound returns a reply whose answer or additional section has a compressed name inside one of those types. `DnsMsg.from_message` stores that rdata. The module's `convert_other` (`pfb_unbound.py:2812`) walks it as an uncompressed name, sees a length octet ≥ 64 (the pointer marker), and returns `"Unknown"`. On the relay path the original datagram is what the client gets, so the client still sees a valid RR. The module's view of the rrset does not match Unbound's pythonmod, which hands the module uncompressed `rr_data` (2-byte rdlength plus expanded rdata; `interface.i` documents that layout and CNAME/A consumers in `pfb_unbound.py` depend on it).
   Consequence: Reply logging and any later reader of those rrsets inside the proxy see `"Unknown"` where the same module inside Unbound sees the name. CNAME, NS, MX, SOA, PTR are expanded, and the DNSBL CNAME walk uses CNAME, so the block decision for those types still sees the name. A future re-encode of the unexpanded rdata (the chase only re-encodes answer RRs of the chased type, which for SafeSearch is A/AAAA) would also emit a dangling pointer; that re-encode is not this path.
   Reasoning: Read `_NAME_LAYOUTS`, `_expand_rdata`, and `convert_other`. RFC 2782 forbids compressing SRV targets, so a legal SRV is unchanged by the skip. RFC 9460 allows compression of the SVCB/HTTPS target name; those pointers survive. (RFC 9460 statement is from memory of the RFC; the code path was read.)

7. reach: supported. confidence: sure. `src/usr/local/pkg/pfblockerng/dns_proxy/dnswire.py:340`.
   What is wrong: TXT rdata text is `shlex.split`, then UTF-8. Unbound's `DNSMessage.set_return_msg` feeds the same line to `sldns_str2wire` (`interface.i`). Those are different grammars, and the shim's grammar also disagrees with RFC 1035 §5.1 character-strings.
   Scenario: Legacy DNS TXT control is on (`python_control_legacy`). The module builds `'{}. 0 IN TXT "{}"'.format(q_reply, control_msg)` (`pfb_unbound.py:7501`). `rr_from_text` splits off the rdata and runs `shlex.split`.
   - `control_msg` of `say "no"` makes the rdata `"say "no""`. Probed `shlex.split` returns `['say no']`, so the TXT on the wire is the eight bytes of `say no`, quotes gone, and `set_return_msg` returns True.
   - A zone-file `\DDD` escape is kept as backslash plus digits. Probed `shlex.split(r'"\048"')` is `['\\048']`, four octets `5c 30 34 38`, where `sldns` stores one octet of value 48.
   - An unmatched quote raises `ValueError`, `set_return_msg` returns False, and the module sets `MODULE_ERROR`, so the client gets SERVFAIL.
   Consequence: The TXT the client receives is not the character-strings the module wrote, or the control reply fails closed. Default installs leave this control path off (`pfb_unbound.py` around the legacy branch); turning it on is a supported switch.
   Reasoning: Read `interface.i` `set_return_msg` → `sldns_str2wire_dname_buf` / `pushRRList`, and `_txt_rdata`. The probe was CPython 3.13.5 `shlex.split` (posix, the `split` default). Python 3.11 documents the same posix rule: inside double quotes only `\\`, `\"`, and escaped newline are special. A/AAAA/CNAME/SOA do not go through `shlex`.

8. reach: supported. confidence: sure. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:179`.
   What is wrong: `parse_hostport` takes the last colon as the port separator and accepts any all-digit port in 1..65535. An unbracketed IPv6 address with no port is read as a host plus a port.
   Scenario: `--upstream ::1`. `rpartition(":")` yields host `::` and port `1`. The process connects to `[::]:1` for every forwarded query.
   Consequence: Unbound is never reached. Clients get SERVFAIL (or a timeout treated as SERVFAIL) for every query the module does not answer itself. The appliance rc script passes `127.0.0.1:5353` (`pfblockerng.inc:4032`). `[::1]:5353` parses correctly. The footgun is the unbracketed form without an explicit port, and also `::1:53` which is fine (host `::1`, port 53) versus `::1` which is not.
   Reasoning: Read `parse_hostport`. No external spec beyond `ipaddress` and the socket connect that follows; the mis-parse is in the function itself.

9. reach: supported. confidence: likely. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:210` and `:170`.
   What is wrong: TCP is `socket.create_server`, which on AF_INET6 sets `IPV6_V6ONLY=1` (Python 3.11 `Lib/socket.py`, read). The UDP socket is `socket.socket` plus `bind`, and never sets `IPV6_V6ONLY`. `proxy_endpoints` then rewrites a destination whose family differs from the client to `0.0.0.0` or `::`.
   Scenario: `--listen ::` on Linux, where the IPv6 default is dual-stack (`IPV6_V6ONLY` 0). An IPv4 UDP client arrives as an IPv4-mapped address. `_unmapped` turns the client into IPv4. `getsockname` on the wildcard is `::`. Families differ, so the PROXYv2 destination is `0.0.0.0`. TCP on the same `::` is v6-only, so the same client has UDP and no TCP. On FreeBSD the UDP default is v6-only (from memory of `ip6(4)`; not re-read this session), and the rc script binds concrete addresses (`127.0.0.1`, `::1`, and interface addresses), so the appliance path does not hit the wildcard.
   Consequence: Unbound is told the query arrived for `0.0.0.0`. Access control uses the proxied source (Unbound's proxy-protocol doc, read), so the client address is still right. Anything that keys off the header's destination (interface, view) sees the unspecified address. IPv4 clients on Linux `::` also have no TCP listener.
   Reasoning: Read CPython 3.11 `create_server` and `proxy_endpoints`. FreeBSD's default is the part from memory. What would settle the FreeBSD half: `getsockopt(IPV6_V6ONLY)` on a new `AF_INET6`/`SOCK_DGRAM` socket on the appliance.

10. reach: hostile. confidence: likely. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:447`.
    What is wrong: The observer socket is `bind`ed, then `chmod`ed to `0600`. Permissions between those calls are `0777` masked by the process umask. The rc script does not set umask.
    Scenario: A local user sends one `AF_UNIX`/`SOCK_DGRAM` datagram to `pfb_upstream.sock` in that window. `relay_upstream_response` parses it as an upstream report and `fire_query_response` runs the module's upstream-block logger.
    Consequence: A forged upstream-block log line and counter, for a client address the attacker puts in the JSON. After `chmod`, only the socket owner can send. The window is the two syscalls with no await between them.
    Reasoning: Read `serve_observer`. POSIX `bind` on a pathname socket creates the inode with `0777 & ~umask` (from memory of `unix(4)`). Mode `0600` is what the comment promises, and it is true only after `chmod`.

11. reach: supported. confidence: likely. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:245`.
    What is wrong: A locally built OPT has empty rdata. It does not echo a DNS COOKIE, or any other option, that arrived on the query. Relayed Unbound replies keep whatever Unbound put on the wire.
    Scenario: Unbound `answer-cookie` is enabled (documented default is **no**; the proxy's generated `custom_options` block does not turn it on). A forwarded answer carries a Server Cookie. A later query for a blocked name includes that cookie. The proxy answers from the module with `make_opt` and no COOKIE option.
    Consequence: RFC 7873 §5.3: a client that is expecting a COOKIE option and does not see one MUST discard the response. The sinkhole or NXDOMAIN answer is dropped. The name fails or times out instead of being blocked. With the default `answer-cookie: no`, Unbound does not teach the client to expect a cookie, and §5.2 says a server that does not implement cookies may ignore the option.
    Reasoning: Read RFC 7873 §5.2 and §5.3, Unbound `unbound.conf(5)` `answer-cookie` default no, and `_edns_for`. What would settle it: `answer-cookie: yes` on the upstream Unbound, one forwarded query, then one blocked name from a client that discards a cookieless reply (Unbound or BIND as the stub).

12. reach: supported. confidence: suspicion. `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_upstream_observer.py:85` and `pfb_dns_proxy.py:280`.
    What is wrong: The observer sends `str(reply_list.query_reply.addr)`. In Unbound that property is `getnameinfo(..., NI_NUMERICHOST)` (`interface.i` `_sockaddr_storage_addr`). The proxy then requires `ipaddress.ip_address(client)` and drops the datagram on `ValueError`.
    Scenario: The client address Unbound stored from the PROXYv2 header is link-local, and `getnameinfo` appends `%zone` or `%0`. `ipaddress` rejects the percent sign. The report is "malformed" and, after the first one, discarded silently.
    Consequence: Upstream-block logging and the forwarding gate do not see that client. Global unicast and ordinary IPv4 numeric hosts pass `ipaddress`.
    Reasoning: Read both sides. Whether FreeBSD `getnameinfo` appends a zone when `sin6_scope_id` is 0 (the header has no zone field) was not checked. What would settle it: the string Unbound's pythonmod produces for a link-local source on the appliance, passed to `ipaddress.ip_address`.

## Outside my lens

- `storeQueryInCache` returning True with an empty cache is compensated by `_chase_cname` for the one `MODULE_RESTART_NEXT` caller; the client-visible hole in that compensation is candidate 1.
- `module_qstate` is constructed with client port 0. `pfb_unbound.py` reads `query_reply.addr` and never `.port`. Unbound's own query log sees the port via the PROXYv2 header.
- Reply callbacks are invoked without `start_time`. The module does not read it.

## Not checked

- The rest of `tests/dns_proxy/` line by line (`test_integration_unbound.py`, `test_hostile.py`, `test_frontend_e2e.py`, `test_connection_limits.py`, `test_listen_errors.py`, `test_safesearch.py` beyond the CNAME plant, `test_upstream_observer.py`, `test_unbound_shim.py` beyond what the pre-walk named). Assertions there were not used as evidence.
- pfSense's packaged Unbound version, and a diff of its `pythonmod/interface.i` against the current tree that was read.
- FreeBSD `ip6(4)` default for `IPV6_V6ONLY` (candidate 9, from memory).
- FreeBSD `getnameinfo` of a link-local address with scope id 0 (candidate 12).
- A live DoT handshake on CPython 3.11.15 (the `start_tls` buffer question in the TLS row).
- `sldns_str2wire` source for the TXT grammar (candidate 7 compares the shim to the RFC and to a `shlex` probe; the Unbound call site was read, the sldns character-string scanner was not).
- Whether `create_datagram_endpoint(sock=)` on 3.11 closes the fd before returning an error (observer/UDP row).
