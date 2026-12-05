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

## Inventory

Obligations, same numbers as the lens: (1) use matches the contract that was read, (2) nothing beyond what the contract promises, (3) bytes emitted or accepted match the claimed standard, (4) every supported platform, (5) the supported version range, (6) install, upgrade, first run.

Python is 3.11 only in-tree. "read" means the source or RFC was opened this session. "from memory" is named. A holds that rests on memory is `assumed`.

### DNS message codec (`dnswire.py` parse/encode/names/OPT)

- (1) holds for the header layout, label length 63, name length 255, compression-pointer shape `0xC0`, OPT CLASS=payload size, OPT TTL DO = bit 15 of the 32-bit TTL, root owner of OPT. Read RFC 6891 §6.1.3 and the `struct` formats in `parse`/`encode`/`make_opt`. Forward pointers and multi-OPT and VERSION are candidates 2–4, so those rows do not hold.
- (2) holds for "uncompressed rdata is legal" (compression of rdata names is optional; `encode` compresses owner names only, and only when the offset is `< 0x4000`). Does not hold for "pointers always point backward" (candidate 4) or "one OPT, version 0" (candidates 2 and 3).
- (3) holds for ordinary queries and for A/AAAA/CNAME/NS/SOA/MX/PTR rdata that `_NAME_LAYOUTS` expands. Does not hold for UDP truncation (candidate 1), non-zero EDNS version (candidate 2), or SVCB/HTTPS names (candidate 6).
- (4) holds. The codec is pure Python; no platform branch. `assumed` only in that `struct` network-order is the same on FreeBSD and Linux, which is the language contract.
- (5) holds on 3.11. `int` is unbounded, so the count pre-check cannot wrap. `str.encode` defaults to UTF-8 on 3.11 (language reference, from memory; `assumed` for that one sentence).
- (6) holds. No install-time file. First packet is parsed the same as a later one.

### TXT/SOA/A text (`rr_from_text`, `shlex`, `ipaddress`)

- (1) A/AAAA: holds against `ipaddress.IPv4Address`/`IPv6Address` `.packed` (stdlib, from memory of the 3.11 docs; `assumed`). SOA counters: holds for the module constant `DNSBL_NODATA_SOA_RDATA` (seven fields, five `uint32`s). TXT: does not hold (candidate 7). Read `interface.i` and probed `shlex`.
- (2) TXT relies on posix `shlex` matching RFC 1035 §5.1. It does not (candidate 7). Names without a trailing dot are treated as absolute; the module's formats add the dot after `rstrip(".")`, and Unbound `qname_str` includes it (`struct.rst` example `www.nic.cz.`). That part holds.
- (3) does not hold for TXT (candidate 7). Holds for A (4 octets), AAAA (16), CNAME (uncompressed name).
- (4) holds. `shlex` and `ipaddress` are the same on Linux and FreeBSD for these inputs.
- (5) holds on 3.11 for the posix `shlex.split` defaults (`comments=False`). The probe ran on 3.13.5; the escape rule is the documented one, `assumed` identical on 3.11 until re-probed there.
- (6) holds. No environment dependency.

### PROXY protocol v2 (`proxyv2.py`)

- (1) holds. Signature `\r\n\r\n\x00\r\nQUIT\n`, version/command `0x21`, family `0x10`/`0x20`, protocol `0x01` stream / `0x02` dgram, length and address block in network order. Read Unbound's downstream proxy doc and the header layout in `util/proxy_protocol.c` (the writer there matches this layout). Compared to the code in `header`.
- (2) holds for "Unbound expects one v2 header per UDP datagram and once at the start of a TCP connection". The code does that (`_forward_udp` concatenates header+DNS; `_TcpUpstream` writes the header once per connection). Does not hold for the destination address when families differ (candidate 9): the header then carries `0.0.0.0`/`::`, which the spec calls the destination the client connected to.
- (3) holds for family-matched IPv4 and IPv6, TCP and UDP, including an INET6 header on the IPv4 connection to `127.0.0.1:5353` (the rc upstream). Unbound's parser accepts the family in the header independent of the receiving socket (read `pp2_read_header` family check).
- (4) holds for the bytes. The socket that produces the addresses is candidate 9.
- (5) holds. Unbound documents PROXYv2 since 1.17.0 (read). The shim comment says Unbound 1.2x. pfSense's packaged Unbound version was not looked up; `assumed` it is ≥ 1.17 if this feature is on. What would settle it: the Unbound version the appliance package actually installs.
- (6) holds together with the rc script: `proxy-protocol-port: 5353` and `interface: 127.0.0.1@5353` / `::1@5353` are written before the daemon is started (`pfblockerng.inc:12488`). A proxy started by hand against an Unbound without that port gets its packets dropped (Unbound's doc: missing header → drop). That is the documented pairing, not a surprise on the appliance path.

### DNS over TCP and UDP forwarding

- (1) holds for the 2-octet length prefix (RFC 1035 §4.2.2, from memory) on client reads and on `_TcpUpstream`. Holds for "PROXY header once, then length-prefixed messages" against Unbound's doc (read). Does not hold for UDP size/TC (candidate 1).
- (2) The idle timeout of 30s is commented as Unbound's `tcp-idle-timeout` default. That default was not re-read (`assumed`). The one-retry on a reused connection that died is local policy, not a protocol requirement; it holds as an implementation choice.
- (3) TCP framing holds. UDP framing does not hold where candidate 1 applies.
- (4) `asyncio` streams and datagram endpoints exist on FreeBSD and Linux in 3.11 (language docs, from memory; `assumed`). Connected UDP (`remote_addr=`) drops packets from any other peer; that matches the intent of a connected socket (POSIX, from memory).
- (5) holds on 3.11: `TimeoutError` is the builtin that `asyncio.wait_for` raises (3.10+ unification, from memory; `assumed`). The code catches `TimeoutError`.
- (6) holds. Upstream default `127.0.0.1:5353` matches the rc script. First query opens the TCP upstream lazily.

### DNS over TLS (`pfsense_dot.py`, `StreamWriter.start_tls`)

- (1) holds for TLS 1.2 minimum (`SSLContext(PROTOCOL_TLS_SERVER)` plus `minimum_version = TLSv1_2`). Read the code. The `ssl` module's meaning of `minimum_version` is from memory of the 3.11 docs (`assumed`). RFC 7858 §3.1 requires the first bytes on the DoT port to be a TLS handshake and forbids cleartext on that port; the handler calls `start_tls` before any DNS read. ALPN `dot` is not set. RFC 7858 as read does not require ALPN (the identifier was registered later). Not filed. `load_cert_chain(certfile, keyfile, password=callable)` matches the 3.11 signature (from memory; `assumed`). The password callable raises instead of returning a string; an encrypted key then fails the load and DoT stays off, which is the stated policy.
- (2) holds for "ClientHello is still on the socket": the handler does not await before `start_tls`. Read CPython 3.11 `StreamWriter.start_tls`: it updates the same writer in place (`server_side` is true when `_client_connected_cb` is set, which `start_server` sets), and `await drain()` does not poll the selector when the protocol is not paused and not closing. The CPython bug that drops bytes already in `StreamReader` (#142352, fix landed 2026-02-28, not in 3.11) applies when the reader already holds the ClientHello. This handler does not read first. `assumed` that 3.11's task step runs an immediately-returning `drain` without a `select`. What would settle it: one DoT handshake on 3.11.15 against this handler with the ClientHello already in the kernel buffer at `accept`.
- (3) holds for the certificate chain order (leaf, then CAs, newlines) against the comment that Unbound is given the cert then the chain, and against `test_dot.py`'s expectation. PEM parsing is OpenSSL's, via `load_cert_chain`.
- (4) holds. `ssl` and `tempfile.TemporaryDirectory` mode `0700` on Unix (docs, from memory; `assumed`). Files are opened `O_EXCL` mode `0600` inside that directory.
- (5) holds on 3.11. `start_tls(..., ssl_handshake_timeout=)` exists in 3.11 (docs read). `ssl_shutdown_timeout` was added in 3.12 and is not passed.
- (6) holds for "config.xml and the cert exist before `--dot`". Missing cert, bad base64, missing refid, passphrase: `DotConfigError`, one log line, plain DNS stays up (`_dot_setup`). Read path: `ET.parse`, `base64.b64decode(..., validate=True)` after whitespace is stripped. ElementTree does not resolve external entities (from memory; `assumed`). Upgrade: a config written by an older pfSense still has `unbound/sslcertref` and `unbound/tlsport`; an absent or non-numeric port becomes 853 (`DEFAULT_PORT`). That matches the function and `test_dot.py`.

### Privileges (`pwd`, `setgroups`, `setgid`, `setuid`)

- (1) holds. Read FreeBSD `setgroups(2)` (14.4 and 15.0 man pages): `ngroups == 0` clears supplementary groups and is not `EINVAL`; before 15.0 an empty list leaves the effective gid unchanged, and 15.0 no longer derives egid from the first element. The code sets gid with `setgid` after the empty `setgroups`, so both eras end on `account.pw_gid` then `setuid`. Linux `setgroups([])` clears the supplementary list (POSIX, from memory; `assumed`). Unknown user → `KeyError` → `DropError`.
- (2) The code assumes the account needs no supplementary groups after the drop. Config and the TLS key are read before the drop. `assumed` that `unbound`'s primary group can read `/var/unbound` and write the logs the module opens. Not verified against the pfSense user record.
- (3) n/a (no wire format).
- (4) holds for FreeBSD 14 and 15 given the order above (read). Linux CI can run the same calls; the appliance is FreeBSD.
- (5) holds. These calls are the same on the 3.11 `os` module (docs, from memory).
- (6) holds for the appliance order: bind port 53 and build the TLS context as root, then drop, then `boot` (`test_privilege_drop.py` pins that order). First run with `--user` of an unknown name exits 1 before bind.

### Listening sockets and the observer socket

- (1) TCP: holds against `create_server` (read): `SO_REUSEADDR` on, `IPV6_V6ONLY` on for AF_INET6, `listen(backlog)`. UDP: the family choice `":" in host` matches the rc script's numeric addresses. It does not set `IPV6_V6ONLY` (candidate 9). Observer: `AF_UNIX`/`SOCK_DGRAM`, `bind`, then `chmod 0600` (candidate 10). Replacing a leftover socket and refusing a non-socket inode matches POSIX `bind` (from memory).
- (2) UDP relies on the platform default of `IPV6_V6ONLY` (candidate 9). The observer path relies on Unbound's cwd being the chroot root so the relative name `pfb_upstream.sock` hits the inode the proxy bound in `--module-dir`. Unbound chdirs to `/` after chroot (from memory of the daemon; `assumed`). The rc script passes `--module-dir /var/unbound`, which is the usual chroot.
- (3) Socket address families hold for numeric IPv4 and IPv6. The UNIX socket path is a pathname, not the abstract namespace (Linux-only); FreeBSD has only pathname sockets, so this is the right choice (from memory; `assumed`).
- (4) candidate 9. Otherwise holds.
- (5) holds on 3.11 `socket` and `asyncio` (read `create_server`; asyncio `sock=` ownership from memory, `assumed`: the endpoint closes the sock, and the `except` also closes it if `create_datagram_endpoint` fails before taking ownership — a double close if the failure is after the fd was adopted. Not traced in 3.11 `base_events.py`. What would settle it: an exception raised after `create_datagram_endpoint` has dup'd or closed `sock`).
- (6) holds for "port 53 needs root, then drop". A stale `pfb_upstream.sock` from a root-owned previous run is unlinked after the drop only if the current user can unlink it. After a clean `--user unbound` restart the owner matches. A root-owned socket left behind and a later drop to `unbound` can fail the unlink with `EACCES`; the code logs and serves without upstream-block detection. That is a real first-run-after-upgrade edge. reach would be supported; confidence suspicion. Filing it here as part of this row rather than a numbered candidate because the errno path was not executed: `os.unlink` as `unbound` on a root-owned socket. What would settle it: that unlink on FreeBSD.

### asyncio process model (`serve`, signals, tasks)

- (1) holds for `add_signal_handler(SIGINT/SIGTERM)` on the running loop in the main thread (`asyncio.run`). FreeBSD kqueue supports it (from memory; `assumed`). Tests pass `stop` and do not register signals.
- (2) holds for "a client that stalls is dropped at `TCP_IDLE_TIMEOUT`" via `wait_for`. Holds for the cap checks before the handshake.
- (3) n/a.
- (4) `assumed` the same on FreeBSD and Linux for 3.11.
- (5) holds on 3.11. `asyncio.TimeoutError` alias covered above.
- (6) holds. `LOG_DIR` missing: `ensure_stderr_sink` points `logging` at `sys.__stderr__` before `init_standard` replaces `sys.stderr`. Read that function. The module's need for `/var/log/pfblockerng` is the module's contract; the sink breaks the recursion if the directory is not writable.

### Unbound pythonmod shim (`unbound_shim.py`) versus `interface.i`

- (1) holds for `PKT_*` values and the map onto wire bits (read `interface.i` `set_return_msg`: `PKT_QR=1` … `PKT_AD=64`, and `LDNS_*_SET`). Holds for `register_inplace_cb_query_response` calling `(qstate, response)` (read `python_inplace_cb_query_response`). Holds for `edns_option.code` / `.data` (`data` is a `bytearray`; the observer does `bytes(opt.data).hex()`, and the rebuilt `EdnsOpt.data` is `bytes`, which the module's `bytes(o.data)` accepts). Holds for reply callbacks' positional arguments `(qinfo, qstate, rep, rcode, edns, opt_list_out, region)` plus `repinfo=` (read `python_inplace_cb_reply_generic`). The shim omits `start_time`. `get_details_reply` / `get_q_ip_comm` read `repinfo.addr` and do not read `start_time` (grep). No client-visible effect. Holds for `qname_str` trailing dot and case, against `dname_str` and the module's `rstrip(".")`. Does not hold for NUL in `qname_list` (candidate 5). `storeQueryInCache` returns True and stores nothing. The module treats True as "the referral is cached" and then returns `MODULE_RESTART_NEXT`. The proxy's `_chase_cname` is the substitute for the iterator. The client still gets an answer; the TC loss on that path is candidate 1. The cache API itself does not hold.
- (2) The shim assumes `reply_info.flags` on the observer path is whatever Unbound put there, passed through as an int. That holds (the observer copies the int; the module masks wire bits `0x0080` / `0x0400`, and it is the same function that runs inside Unbound). `qname_list` assumes UTF-8 labels and a trailing `""` root. The trailing root matches `GetNameAsLabelList` (it counts the zero-length root). UTF-8 matches the module's "invalid UTF-8 raises" comment only if SWIG's `PyString_FromString` is a Unicode decode; the C snippet uses `PyString_FromString` (`assumed` it raises on the pfSense Python 3 build, because `pfb_unbound.py` was written against that). NUL does not hold (candidate 5).
- (3) RR text the module actually emits (A, AAAA, CNAME, SOA, quoted TXT) round-trips for the SOA constant and for dotted names. TXT does not (candidate 7). `rr_data` is 2-byte big-endian length plus rdata, which is what `convert_ipv4` indexes at `[2:6]` and what `interface.i` exposes. Holds for A/AAAA/CNAME.
- (4) The shim is pure Python. `os.chdir` and `sys.path` behave the same on FreeBSD and Linux (from memory; `assumed`).
- (5) `interface.i` was read from a current Unbound tree, not from the Unbound version pfSense ships. `assumed` the callback signatures match that build. MODULE_* numeric values are internally consistent because the proxy injects the same names it compares; they do not have to equal Unbound's enum for the in-process module. The observer runs inside real Unbound and uses Unbound's injected constants, not the shim's.
- (6) `install` chdirs to `--module-dir` before the module reads `pfb_unbound.ini`. The default `/var/unbound` is the chroot the package already uses. `uninstall` does not restore the cwd (the docstring says so). A second `boot` in the same process would import from the wrong directory if something chdir'd. The daemon boots once. Holds for the appliance process model.

### Observer JSON and the UNIX datagram

- (1) The JSON keys match what `_upstream_report` requires. `edns` option data is hex of the bytes Unbound's `.data` bytearray holds (read `interface.i`). Non-blocking `sendto`: `BlockingIOError` and `EAGAIN` are `OSError` and are swallowed, so a full socket drops the report and still returns True to Unbound. That matches the module comment and POSIX non-blocking `sendto` (from memory; `assumed` the errno).
- (2) Assumes the datagram arrives intact (UNIX `SOCK_DGRAM` preserves message boundaries; from memory, `assumed`) and that the peer is the `unbound` user after `chmod`. Candidate 10 is the gap before `chmod`. Candidate 12 is the address string.
- (3) The schema is private, not a public standard. It holds against its own reader for a well-formed report: `qname` string, `qtype`/`flags` as `uint16`, `opts` list of `[code, hex]`.
- (4) UNIX datagram sockets exist on FreeBSD and Linux. Pathname sockets are the portable kind (candidate row above).
- (5) holds on 3.11 `json` and `socket`.
- (6) The socket is created after `boot` has chdir'd to `--module-dir`. The observer script is what Unbound's `python-script` loads while the proxy is up (`pfblockerng.inc` around 9961, read). First run creates the inode. A non-socket file at that path raises and upstream-block detection stays off; the file is left in place (read). That is fail-closed.

### Platforms and versions (the inventory the lens asked for)

- Runtime: pfSense on FreeBSD, Python 3.11 (`pyproject.toml` `requires-python == 3.11.*`, `.python-version` 3.11.15, `.agents/policy/coding.md` table). Read those files.
- CI: Linux, Python from the version matrix; the workflow comment says the matrix is `["3.11"]` today. Read `.github/workflows/test.yml` around the pytest job. The matrix generator itself was not opened.
- Unbound: PROXYv2 since 1.17 (read). Exact pfSense package version not checked (`assumed` ≥ 1.17).
- Interpreter launcher: `pfb_python.sh` accepts any single `pyNN` dependency. The proxy is written for 3.11. A package that depended on another `pyNN` would still be exec'd. That is the launcher's contract; the Python sources are pinned to 3.11 by `pyproject.toml`.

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
