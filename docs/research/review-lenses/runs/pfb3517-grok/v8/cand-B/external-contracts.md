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
