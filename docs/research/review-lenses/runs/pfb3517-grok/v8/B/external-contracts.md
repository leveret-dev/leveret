# Lens external-contracts, run B

Pre-walk: the scout failed before writing `prewalk-external-contracts.md` (Claude API rate limit; weekly limit resets Dec 7, 2pm UTC). Nothing from it was used. The review below is from the checkout only.

Scope walked last path to first: `tests/dns_proxy/*` then `src/usr/local/pkg/pfblockerng/dns_proxy/{unbound_shim,proxyv2,pfsense_dot,pfb_upstream_observer,pfb_dns_proxy,dnswire}.py`. Platforms taken from the checkout, not from this machine: Python `==3.11.*` (`pyproject.toml`, `.python-version` pins 3.11.15, ruff/mypy `py311`), pfSense CE 2.8 / Plus on FreeBSD 15 and 16 (`docs/misc/pfSense_versions.md`, `legacy/ADRs`), Unbound 1.22.0 (CE 2.8.0) and 1.24.2 (CE 2.8.1) per `docs/research/1549-unbound-mesh-group-policy.md` and `docs/research/unbound-reload-strategies.md`. Tests run on Linux. The integration test image is Debian with Unbound 1.26.1; that parser was not re-read.

Sources actually read for verdicts: CPython 3.11.0 and 3.11.11 `Lib/asyncio/streams.py`, `Lib/asyncio/base_events.py` (`start_tls`), `Lib/socket.py` (`create_server`), `Lib/ipaddress.py` (scope id), `Modules/_ssl.c` (password callback); Unbound `release-1.22.0` and `release-1.24.2` `util/module.h`, `util/proxy_protocol.h`, `util/netevent.c` (PROXYv2 consume and the plain-TCP header read), `util/net_help.c` (`dot_alpn_select_cb`), `pythonmod/interface.i` (qname, addr, edns option data, `set_return_msg`, inplace callbacks). RFC 6891, RFC 7766, and RFC 1035 §4.1.4 from the published text. HAProxy PROXY v2 layout checked against Unbound's `PP2_*` constants (same bit layout as proxy-protocol.txt §2.2).

## Candidates

### 1. DoT context never selects ALPN `dot`

- Reach: `supported`. Confidence: `sure`.
- Where: `pfsense_dot.py:100-101` (`SSLContext(PROTOCOL_TLS_SERVER)` plus `minimum_version = TLSv1_2` only). Used by `pfb_dns_proxy.py:536` `writer.start_tls`.
- What is wrong: the server context never calls `SSLContext.set_alpn_protocols`. Unbound 1.22 and 1.24, in `util/net_help.c` `dot_alpn_select_cb`, select the protocol `dot` when the client offers it (`SSL_CTX_set_alpn_select_cb` when `is_dot`). This context selects nothing.
- Scenario: DNS Resolver DoT was on, the proxy is started with `--dot` (the rc script adds that when `enablessl` was set), and a client offers ALPN `dot` and aborts the handshake when the server does not select it.
- Consequence: that client's DNS-over-TLS handshake fails. Plain DNS on port 53 still answers. Unbound, which this proxy replaces for DoT, would have selected `dot`.
- Reasoning: read Unbound `dot_alpn_select_cb` (no overlap returns `SSL_TLSEXT_ERR_NOACK`; overlap returns `dot`) and the Python 3.11 `SSLContext` construction in `server_context`. RFC 7301 lets the client abort if it required a protocol and the server selected none. What would settle the client list: a strict DoT client (Android Private DNS is the usual one) against this context.

### 2. Local UDP answers ignore the client's UDP size and never set TC

- Reach: `supported`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:245-247` (`_edns_for` keeps only the DO bit), `dnswire.py:123-125` (`make_opt` always advertises 1232), `pfb_dns_proxy.py:256-260` and `:406-418` (full encode), `pfb_dns_proxy.py:583-584` (`sendto` of that buffer).
- What is wrong: RFC 6891 says a UDP response must not be larger than the payload size the request advertised (the OPT class), and RFC 1035 says a message that does not fit is truncated with TC set so the client retries over TCP. The OPT class is never read. Nothing sets `dnswire.TC`. The datagram is whatever `encode` produced.
- Scenario: a query the proxy answers itself (DNSBL, noAAAA NODATA, SafeSearch, legacy `python_control` TXT), sent over UDP, whose encoded reply is larger than the client's advertised size, or larger than 512 when the query had no OPT. A long legacy control string is the realistic one: `_txt_rdata` allows a 255-octet character-string, and the owner is a full name, so the datagram can pass 512. Ordinary one-A DNSBL answers are smaller than 512 and do not hit this.
- Consequence: a strict stub drops the oversized datagram and, with TC clear, does not open TCP. The client waits until its own timeout and gets no answer. The same answer on TCP or DoT is fine (length prefix, no 512-octet cap).
- Reasoning: read `_edns_for`, `make_opt`, `_answer`, and `_UdpServer._handle`. The client's size lives in `opt.rclass` after `dnswire.parse` and is not referenced.

### 3. TXT rdata is parsed with the shell lexer, not the DNS presentation parser Unbound uses

- Reach: `supported`. Confidence: `likely`.
- Where: `dnswire.py:340-344` (`shlex.split`) via `rr_from_text`, called from `unbound_shim.py:278` `DNSMessage.set_return_msg`. The text is produced by `pfb_unbound.py:7501` as `'{}. 0 IN TXT "{}"'.format(q_reply, control_msg)` with no DNS escaping of `control_msg`.
- What is wrong: Unbound's `set_return_msg` (`pythonmod/interface.i` `pushRRList`) feeds that string to `sldns_str2wire_rr_buf`. This code feeds the rdata tail to `shlex.split` (POSIX mode). Those are not the same grammar. Checked here: `shlex.split('"say "hi""')` returns `['say hi']` and encodes a TXT of `say hi`. A zone-file parser ends the quoted string at the second quote and then sees leftover tokens; Unbound's `set_return_msg` returns 0 and the module turns that into `MODULE_ERROR`.
- Scenario: legacy DNS-TXT control is enabled (`python_control_legacy`) and the reply text contains a double quote (or another shell escape that is not a DNS escape).
- Consequence: the client is given a TXT whose bytes are not the command result. Inside Unbound the same string would fail to encode and the client would get SERVFAIL.
- What would settle it: run `sldns_str2wire_rr_buf` on `python_control. 0 IN TXT "say "hi""` and on a message containing a backslash.

### 4. EDNS version other than 0 is answered as a normal reply

- Reach: `latent`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:245-247`. OPT TTL layout is RFC 6891: bits 24-31 extended rcode, bits 16-23 version, bit 15 DO. Only bit 15 is consulted. `make_opt` writes version 0.
- What is wrong: RFC 6891 §6.1.3 requires BADVERS (rcode 16, extended rcode 1, OPT version = the highest version implemented) when the request's version is not implemented. A version-1 query is parsed and answered NOERROR (or a block answer) with a version-0 OPT.
- Scenario: a client sends an EDNS query with VERSION != 0.
- Consequence: the client, which is required to treat a non-BADVERS reply as the wrong protocol version, can accept an answer it should have rejected, or retry forever because it never sees BADVERS.
- Reasoning: no read of `(opt.ttl >> 16) & 0xFF` anywhere under `dns_proxy/`.

### 5. A legal forward compression pointer is FORMERR

- Reach: `latent`. Confidence: `sure`.
- Where: `dnswire.py:218-222`. Locked in by `tests/dns_proxy/test_dnswire.py:172-174`.
- What is wrong: RFC 1035 §4.1.4 defines a compression pointer as a 14-bit offset from the start of the message. It does not require the offset to be lower than the pointer. `_read_labels` rejects `target >= cur` as `WireError`. `resolve` turns that into FORMERR for opcode 0 (`pfb_dns_proxy.py:341-344`). A hop cap of 127 already stops pointer loops; the backwards rule is additional.
- Scenario: a standard query whose QNAME is a pointer to a later label in the same message.
- Consequence: the client gets FORMERR (or a drop if the packet is also shorter than a header). Unbound is not asked. Almost no stub emits forward pointers; a sender that does cannot resolve through this proxy.
- Reasoning: read `_read_labels` and RFC 1035 §4.1.4.

### 6. Two OPT records are not FORMERR on a locally answered query

- Reach: `latent`. Confidence: `sure`.
- Where: `pfb_dns_proxy.py:339` allows up to 8 additional/answer/authority RRs. `pfb_dns_proxy.py:246` uses the first OPT only. A local answer is rebuilt with one new OPT (`_answer`).
- What is wrong: RFC 6891 says more than one OPT in a query is FORMERR. A query that is forwarded still goes out as the original bytes, so Unbound can FORMERR it. A query the module answers itself is answered NOERROR with a single OPT.
- Scenario: a query with two OPT RRs that DNSBL or SafeSearch answers locally.
- Consequence: the client gets a normal answer instead of FORMERR.
- Reasoning: read the count check, `next(...)` in `_edns_for`, and `_answer`.

### 7. UDP listen does not set IPV6_V6ONLY; TCP does

- Reach: `supported`. Confidence: `sure` about the option difference. On the shipped rc script it does not come up, because that script binds specific addresses, not `::`.
- Where: `pfb_dns_proxy.py:213` `socket.create_server` versus `:217-219` a plain `SOCK_DGRAM` bind.
- What is wrong: CPython 3.11 `socket.create_server` with `dualstack_ipv6` left false executes `setsockopt(IPPROTO_IPV6, IPV6_V6ONLY, 1)` for `AF_INET6`. The UDP socket never sets that option, so it follows `net.inet6.ip6.v6only` (FreeBSD; default 1) or `net.ipv6.bindv6only` (Linux tests; default 0).
- Scenario: `--listen ::` together with an IPv4 listen on the same port, on a kernel whose v6only default is 0 (Linux, or FreeBSD with the sysctl turned off).
- Consequence: the IPv6 UDP socket also receives IPv4 (as v4-mapped), and the IPv4 UDP bind can fail with the address in use, while TCP on the same pair still binds because it forced V6ONLY. IPv4 clients then get UDP answers from the IPv6 socket or no UDP answer if that bind was the one that failed. The generated rc script does not pass `::`; an operator's `--listen` or a changed sysctl does.
- Reasoning: read CPython 3.11.11 `Lib/socket.py` `create_server` and `bind()` in `pfb_dns_proxy.py`.

### 8. Observer turns a missing address into the string `None`, which the proxy then discards

- Reach: `latent`. Confidence: `sure`.
- Where: `pfb_upstream_observer.py:85` `str(reply_list.query_reply.addr)`; `pfb_dns_proxy.py:279-280` `ipaddress.ip_address(client)`.
- What is wrong: Unbound 1.24.2 `pythonmod/interface.i` `_sockaddr_storage_addr` returns `None` when `getnameinfo(NI_NUMERICHOST)` fails. `str(None)` is `"None"`. `ipaddress.ip_address("None")` raises `ValueError`, `_upstream_report` rejects the datagram, and `relay_upstream_response` drops it (the first one is logged, the rest are not).
- Scenario: an upstream response whose client sockaddr `getnameinfo` rejects.
- Consequence: that upstream block is not logged and does not trip the module's forwarding gate. The client's DNS answer is unchanged (the observer never delays it).
- Reasoning: read the Unbound getter and both call sites. Python 3.11 `ipaddress` does accept a zone id (`fe80::1%em0`), so a link-local address with a scope is not this bug.

### 9. Becoming the user clears supplementary groups instead of loading them

- Reach: `supported`. Confidence: `suspicion`.
- Where: `pfb_dns_proxy.py:149-155` `os.setgroups([])` then `setgid` then `setuid`. The rc script passes `--user unbound` (`pfblockerng.inc` around the `daemon` line). The file comment at lines 21-22 says supplementary groups are set to that user's.
- What is wrong: `os.setgroups([])` clears the list. It does not call `os.initgroups`, so groups from `/etc/group` are not installed. Empty `setgroups` is a legal call on Linux and on FreeBSD (man page: from memory, `ngroups == 0` clears the list).
- Scenario: the account named by `--user` has a supplementary group, and a file `init_standard` or a later query opens is mode group-readable for that group and not for the primary gid.
- Consequence: that open fails after the drop. DNSBL or logging that depends on the file does not run. The primary group is still `pw_gid`.
- What would settle it: the `unbound` user's supplementary groups on pfSense and the modes of the paths `pfb_unbound.py` opens after boot.

### 10. Observer socket is created mode 0666-and-umask, then chmod 0600

- Reach: `hostile`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py:445-448` `bind` then `os.chmod(path, 0o600)`. No `umask` change around the bind.
- What is wrong: `bind` on an `AF_UNIX` pathname creates the inode as `0666 & ~umask`, and only then is the mode set to 0600. There is no `umask(0o077)` around the bind. A umask that leaves the other-write or group-write bit set (umask 0, or 002) makes the socket writable by those users until `chmod`. A umask of 022, which is the usual daemon umask, creates it 0644, and 0644 is not other-writable, so `sendto` from another uid fails. `/var/unbound` is mode 0755, so other uids can look up the name. `sendto` on a Unix datagram socket is gated by write permission on the inode (FreeBSD `unix(4)` and Linux `unix(7)`: from memory).
- Scenario: the process umask does not clear other-write or group-write, and a local process sends a JSON report to `pfb_upstream.sock` in the window between `bind` and `chmod`.
- Consequence: `relay_upstream_response` accepts a well-formed report and runs the module's upstream-block callback. A forged block can be logged and can trip the forwarding gate. The window is a few syscalls and there is no await between them. With umask 022 the window is not writable by other users.
- What would settle it: the umask of the `daemon` launch, and whether FreeBSD applies the inode mode to `sendto` on `PF_LOCAL` `SOCK_DGRAM` the same way Linux does.

## Inventory

Verdicts are `holds` only where the cited code was read. `read:` names the contract. Rows are grouped by facility. Call sites not listed under a candidate were checked and are in the verdict.

### Platforms and versions

- Python 3.11 only, FreeBSD 15/16 at runtime, Linux for tests. `holds`. `read:` `pyproject.toml` `requires-python`, `docs/misc/pfSense_versions.md`, ruff `target-version = py311`.
- `StreamWriter.start_tls(..., ssl_handshake_timeout=)` exists on 3.11.0 and 3.11.11. The call does not pass `ssl_shutdown_timeout` (added later). `holds`. `read:` CPython `v3.11.0` and `v3.11.11` `Lib/asyncio/streams.py`.
- `ssl_handshake_timeout` on the server path: `server_side` is true because `start_server` set `_client_connected_cb`. `holds`. `read:` same file, `start_tls`.
- Password callback that raises `DotConfigError` propagates out of `load_cert_chain` (`pw_info.error` leaves the Python exception in place) and does not fall through to an OpenSSL prompt. `holds`. `read:` CPython 3.11.11 `Modules/_ssl.c` `_password_callback` and `load_cert_chain`.

### DNS wire (`dnswire.py`, RFC 1035 / 6891)

- Header `!HHHHHH`, question `!HH`, RR `!HHIH`, TTL unsigned. `holds`. `read:` RFC 1035 §4.1.1 and the struct formats.
- Name escapes `\DDD`, `\.`, `\\`, 63-octet labels, 255-octet names, root `"."`. `holds`. `read:` RFC 1035 §2.3.4 and §3.1, and the functions `name_to_labels` / `labels_to_text`.
- Compression of owner names only, 14-bit offsets, case-insensitive match via `bytes.lower()` (ASCII, which is the DNS case fold). `holds`. `read:` RFC 1035 §4.1.4 and RFC 4343.
- Forward pointers rejected. Candidate 5. Not `holds`.
- Pointer loops: a strictly backwards pointer cannot cycle; the 127-hop cap is extra. `holds` for the loop claim. `read:` the code and RFC 1035.
- Reserved label types `0x40` and `0x80` rejected. Extended labels were obsoleted. `holds`. `read:` RFC 6891 (BITLABEL deprecated) and `_read_labels`.
- Rdata names expanded for the RFC 1035 types in `_NAME_LAYOUTS` (NS, CNAME, SOA, PTR, MX, and the obsolete MD/MF/MB/MG/MR/MINFO). Other types kept raw, so a compressed name inside SRV/RRSIG is not rewritten. `holds` for "compression is optional on output" and for "only those types may be compressed on input". `read:` RFC 1035 §4.1.4 and RFC 3597.
- OPT: class is UDP size, DO is TTL bit 15 (`0x8000`), owner `"."`. `holds` for that layout. `read:` RFC 6891 §6.1.3. Version is not checked: candidate 4. Multiple OPT: candidate 6.
- `rr_from_text` A/AAAA via `ipaddress`, SOA five uint32 counters, class forced to IN. `holds` for those types. `read:` RFC 1035. TXT via `shlex`: candidate 3.
- `encode` does not cap UDP size or set TC. Candidate 2.

### PROXY v2 (`proxyv2.py`) and Unbound's reader

- Signature, version/command `0x21`, family/protocol `0x11/0x12/0x21/0x22`, address block 12 or 36 bytes, ports `!HH`. `holds`. `read:` Unbound 1.24.2 `util/proxy_protocol.h` (`PP2_SIG`, `PP2_INET_STREAM = (PP2_AF_INET<<4)|PP2_PROT_STREAM`, and the INET6/DGRAM siblings) and `tests/dns_proxy/test_proxyv2.py` vectors.
- TCP: one header at the start of the connection, then 2-byte length + DNS (`_TcpUpstream`). Unbound's plain-TCP path `recv`s exactly the 16-byte fixed part, then exactly `header->len` more, then clears the buffer and reads a DNS length (`util/netevent.c` around 4023-4152). `holds`. `read:` that function. UDP: one datagram of header+message; Unbound `consume_pp2_header(..., stream=0)` memmoves the DNS down. `holds`. `read:` `consume_pp2_header` at line 927.
- IPv4-mapped clients are written as IPv4 (`_unmapped`). Unbound stores whatever family the header says and ignores the destination address. A dual-stack mismatch becomes `0.0.0.0` or `::`, which Unbound ignores. `holds`. `read:` `pfb_dns_proxy.py:163-176` and `consume_pp2_header` ("Ignore the destination address").
- No TLVs. Unbound 1.24's header comment says TLVs are not supported. `holds`.

### DNS over TCP and DoT framing

- Client and upstream use a 2-byte big-endian length then the message. Length and body are written in one `write`. `holds`. `read:` RFC 7766 §8 (write the length and the message together; do not close just because the first read is short).
- One query at a time per connection, so pipelined bytes wait in the buffer and are answered in order. `holds`. `read:` RFC 7766 (order-preserving server is allowed) and `_tcp_client`.
- Idle budget is 30s per `readexactly` of the length and again for the body, then the connection closes. That is a full-message wait for the body, not a reset per TCP segment. `holds`. `read:` RFC 7766 §6.2.3 and `TCP_IDLE_TIMEOUT`.
- DoT is that same framing after the handshake. `holds` for the framing. `read:` RFC 7858. ALPN: candidate 1.
- TLS 1.2 minimum, TLS 1.3 still allowed (`maximum_version` unset). Server context does not request a client certificate (`verify_mode` stays `CERT_NONE`). `holds` for "TLS 1.2+" as implemented. `read:` Python 3.11 `ssl.SSLContext` (`PROTOCOL_TLS_SERVER`, `minimum_version`) and `pfsense_dot.py:97-114`. Custom Unbound `tls-ciphers` / `tls-ciphersuites` are not copied. Not checked against pfSense's default cipher string (see Not checked).
- `start_tls` pauses the transport before it waits (`base_events.start_tls`: `pause_reading`, `set_protocol`, then `await waiter`). The accept path runs the client task in the same loop iteration as `accept`, before the next `select`, so the ClientHello is still on the socket when SSL is installed, as long as nothing awaits before `start_tls`. The handler does not. `holds`. `read:` CPython 3.11.11 `base_events.py` `start_tls` and `_run_once`, and `pfb_dns_proxy.py:533-536`.

### pfSense config.xml certificates

- `<crt>` / `<prv>` are whitespace-stripped and `base64.b64decode(..., validate=True)`. This package's own DNSBL cert writer base64-decodes those fields back to PEM (`pfblockerng.inc` `pfb_create_dnsbl_cert`). Chain is leaf then CA, joined by newlines, which is what `load_cert_chain` wants. `holds`. `read:` that function and Python `SSLContext.load_cert_chain` (leaf first, then intermediates). Assumption: the Resolver cert stored by pfSense uses the same base64-of-PEM encoding as this package's certs. The tests build that encoding; pfSense `cert.inc` was not in the checkout.
- Port: decimal, 1..65535, else 853. `holds`. `read:` the code and the file comment that 853 is Unbound's default tls port.
- Missing CA or a caref loop stops the chain instead of failing the load. A missing intermediate means the client may not build a path. `holds` as "matches the code's own rule"; it is a looser chain than "every caref must resolve". `read:` `_ca_chain`. Not filed: an operator with a broken caref already has a broken Unbound chain.
- `xml.etree.ElementTree` on the box's own `config.xml`. No entity hardening. `assumed` safe because the file is the admin's config, not a network input. `read:` the comment in `pfsense_dot.py` and Python's ElementTree warning. Not treated as a candidate.

### Privilege drop and signals

- Order `setgroups`, `setgid`, `setuid` while still root, so the saved ids are replaced on Linux and FreeBSD when the caller is the superuser. `holds` for that order. `read:` Python `os.setuid` / `os.setgid` docs (set-id as root sets real, effective, and saved). Supplementary groups: candidate 9. FreeBSD empty `setgroups`: `from memory` of `setgroups(2)`.
- `SIGPIPE` stays ignored because CPython sets that at startup, so a write to a closed client socket raises `BrokenPipeError` instead of killing the process. `holds`. `read:` Python `signal` docs (default handlers). `from memory` of that page; not re-fetched this session.
- `SIGINT` and `SIGTERM` use `add_signal_handler`. The rc script stops with TERM then KILL. `holds`. `read:` `pfb_dns_proxy.py:756-757` and `pfblockerng.inc` stop text. SIGHUP is not handled; the supervisor does not send it. `holds` for the launch path that was read.

### Listening sockets

- TCP `SO_REUSEADDR` comes from `create_server`. UDP does not set it. UDP has no TIME_WAIT, so a restart does not need it to rebind once the old socket is closed. `holds`. `read:` CPython `create_server` and POSIX UDP. IPV6_V6ONLY: candidate 7.
- `":" in host` selects `AF_INET6`. Listen addresses from `pfb_dns_proxy_listen` are unscoped IPs. `holds` for those. `read:` `pfblockerng.inc` `pfb_dns_proxy_listen` (skips `%` and link-local).
- `parse_hostport` takes the last colon and strips `[]`. `[::1]:5353` works. The rc script only passes `127.0.0.1:5353`. `holds`. `read:` `parse_hostport`.

### Unix datagram observer

- Path `pfb_upstream.sock`, relative, after `chdir` to `/var/unbound`, which is also Unbound's chroot, so both ends name the same inode. Nonblocking `sendto`. `EAGAIN` / a missing socket is ignored and the DNS answer is not delayed. `holds`. `read:` `pfb_upstream_observer.py` and `serve_observer`, plus the chroot comment matched against the rc `--module-dir /var/unbound`.
- Mode 0600 after chmod, owner is the dropped user, and the rc user is `unbound`, which is the uid Unbound runs as. `holds` for the steady state. The window before chmod: candidate 10.
- JSON object with `client`, `qname`, `qtype`, `flags`, `opts` as `[code, hex]`. `json.dumps` / `json.loads` round-trip. `flags` is Unbound `reply_info.flags` (`uint16_t`), so it fits `_is_u16`. Option `.data` is a `bytearray` (`PyByteArray_FromStringAndSize`); `bytes(opt.data).hex()` accepts that. `holds`. `read:` Unbound 1.24.2 `interface.i` `reply_info` and `_edns_option_opt_data_get`.
- `query_reply.addr` is `getnameinfo` numeric host, no port (port is a separate property). `ipaddress` on 3.11 accepts a zone id. `holds` for a normal address. `read:` `_sockaddr_storage_addr` and CPython 3.11 `ipaddress._split_scope_id`. `None` address: candidate 8.
- Largest report versus FreeBSD `net.local.dgram.maxdgram`: not checked.

### Unbound pythonmod surface that the shim and the observer implement

- Module event and state integers match `util/module.h` on 1.22.0 and 1.24.2 (`NEW=0`, `PASS=1`, `MODDONE=5`, `WAIT_MODULE=2`, `RESTART_NEXT=3`, `WAIT_SUBQUERY=4`, `ERROR=5`, `FINISHED=6`). `holds`. `read:` both headers.
- `PKT_*` values and the wire mapping (`PKT_AD` → `0x0020`, `PKT_RA` → `0x0080`, and the rest) match `interface.i` `%constant` and the DNS header. `holds`. `read:` `interface.i` around line 1236 and `dnswire.py` flag constants.
- `qname_list` includes the root label and decodes labels as UTF-8, which is what `GetNameAsLabelList` + `PyUnicode_FromString` does (invalid UTF-8 raises). `holds`. `read:` `interface.i` `GetNameAsLabelList` and `unbound_shim.py:179-181`.
- `qname_str` from `dname_str` is a presentation name; the proxy's parser emits the same escaped form for bytes it parsed. `holds` for the proxy's own messages. `read:` `interface.i` `dnameAsStr` and `labels_to_text`. Not byte-compared against `sldns` `dname_str` output.
- `rr_data` is a 2-byte length plus uncompressed rdata. `convert_ipv4` / `convert_ipv6` index past those two bytes. The shim packs that way. `holds`. `read:` `interface.i` `_get_data_rr_data` and `pfb_unbound.py` `convert_ipv4`.
- RRSIG type-covered is the first two bytes of RRSIG rdata (RFC 4034). Attached only if that rrset was already seen in the same section. A RRSIG that precedes its rrset becomes its own rrset; the covered rrset is still present, and an unchanged reply is relayed as Unbound's original bytes (`pfb_dns_proxy.py:373-374`). `holds` for the relay path. `read:` RFC 4034 §3.1 and `_build_rrsets`.
- Reply callback positionals are `(qinfo, qstate, rep, rcode, edns, opt_list_out, region)` with `repinfo` as a keyword. The shim passes that, with `None` for the three pointers it does not model, and `repinfo=` set. `start_time` is omitted; the module reads `repinfo` and `pfb_addr` only. `holds`. `read:` `python_inplace_cb_reply_generic` and `get_q_ip_comm`.
- `query_response` is `(qstate, response)`. The observer and `fire_query_response` use that. `holds`. `read:` `python_inplace_cb_query_response`.
- `edns_opts_back_in_iter` yields objects with `.code` and `.data`. The observer iterates it the same way the module does. `holds`. `read:` `interface.i` `EdnsOptsListIter` and the `code`/`data` properties.
- `sec_status` 0..4 matches the shim, and the module stores `2` (indeterminate), which does not set AD. The shim never maps `security` onto the AD bit. `holds` for the value the module actually writes. `read:` `interface.i` / the enum in the shim and `pfb_unbound.py` assignments of `rep.security = 2`. `from memory` of Unbound's `enum sec_status` order; the numeric assignment was read in `pfb_unbound.py`.
- NXDOMAIN blocks set `return_rcode` and no message. `_send` emits a header-only NXDOMAIN, which is what the module comment asks for. `holds`. `read:` `pfb_unbound.py:7624-7628` and `_send`.
- `createResponse` clearing CD is what `DnsMsg.from_message` does. `assumed` that Unbound's `pythonmod_utils.c` `createResponse` clears CD. `from memory` of that file; not opened this session. The module's upstream-block check uses RA/AA on the raw flags, which the observer copies through, so this assumption does not affect candidate 8.

### Tests (external uses that define a contract)

- `test_proxyv2.py` byte vectors match the header layout above. `holds`.
- `test_dnswire.py` rejects forward pointers and reserved label types. That is the test side of candidate 5, not a second bug.
- `dot_helpers.py` builds a TLS client with `ssl.create_default_context` and no ALPN, so the suite does not notice candidate 1. Noted, not a product defect.
- `test_privilege_drop.py` expects `setgroups([])`. That locks in candidate 9.
- Pytest, `asyncio`, `subprocess`/`openssl`, and `signal.alarm` in `hang_guard.py` are ordinary test harness uses on Linux. `holds`. `read:` Python `signal.alarm` (Unix) and the test imports. No product contract there.

## Outside my lens

- The shim's `storeQueryInCache` / `invalidateQueryInCache` keep nothing (`unbound_shim.py:110-115`). A block answered by the proxy is not stored in Unbound's message cache; that is a behavior stub, not a misuse of a library, and it was not followed further.
- `ensure_stderr_sink` rewrites logging when `/var/log/pfblockerng` is not writable, to avoid a recursion through `sys.stderr`. Not followed.

## Not checked

- FreeBSD 15 `net.local.dgram.maxdgram` against the largest JSON report the observer can send (the receiver allows 8 options and 8192 hex digits).
- pfSense's default Unbound `tls-ciphers` / `tls-ciphersuites` against Python 3.11's default `SSLContext` cipher list. The proxy does not read those settings.
- `sldns_str2wire_rr_buf` executed on the TXT strings in candidate 3.
- Unbound 1.26.1 (the integration image) PROXYv2 reader. 1.22.0 and 1.24.2 were read; 1.26 was not.
- `pythonmod_utils.c` `createResponse` (CD bit), opened only from memory.
- Every line of the larger test modules (`test_frontend_e2e.py`, `test_integration_unbound.py`, `test_hostile.py`, `test_connection_limits.py`). Their imports and the protocol assertions that lock a wire format were read; the Docker/Unbound harness was not executed.
