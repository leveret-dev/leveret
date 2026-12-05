# Boundaries review, run 2

Pre-walk: the scout failed before writing `/tmp/claude-0/-root-git-leveret/4181ce68-c09e-4c36-8160-aa6101022445/scratchpad/out9-grok/2/prewalk-boundaries.md` (Claude API rate limit; no list was produced). The walk below is this review's own search. No replacement scout was started. Contracts marked `read` were opened this session; the rest say `from memory`.

Checkout: `scratchpad/pfb-3517`, head `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Python 3.11 (`.python-version` 3.11.15, `pyproject.toml` `requires-python == 3.11.*`, ruff `py311`). Appliance is FreeBSD (pfSense); tests and CI are Linux.

## Candidates

### 1. Synthesized replies drop the client's EDNS options, including the DNS cookie

- Reach: `supported`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py:245` `_edns_for`, `dnswire.py:123` `make_opt`, used by `_error` (`pfb_dns_proxy.py:250`) and `_answer` (`pfb_dns_proxy.py:256`).
- What is wrong: a reply the proxy builds (DNSBL sinkhole, NODATA SOA, SafeSearch, NXDOMAIN, FORMERR, SERVFAIL) keeps only the DO bit of the client's OPT and emits an empty OPT with UDP size 1232. The client's COOKIE, NSID, padding, and any other option are not copied. A relay of Unbound's own bytes (module left the message alone) keeps Unbound's OPT.
- Scenario: a stub that sends EDNS with a cookie (systemd-resolved does this by default) queries a name the module answers itself.
- Consequence: the client is handed a block or error whose OPT is not the one RFC 7873 says a server must send back. A client that drops or retries a cookieless response never accepts the sinkhole, so the name fails or times out instead of being blocked. Clients that accept the response anyway still lose cookie binding on the answers that matter most (the ones the proxy forges).
- Reasoning: `read` the proxy code. RFC 7873 §5.2 (from memory): if the query carried a COOKIE option the response MUST include one. `make_opt` builds `RR(".", TYPE_OPT, udp_size, DO or 0, b"")` and `_edns_for` never reads `opt.rdata` or `opt.rclass`.
- Settle: one query with a cookie, module returns a sinkhole, compare the response OPT to the query OPT.

### 2. Forged UDP answers ignore the client's UDP payload size and never set TC

- Reach: `supported`. Confidence: `sure` on the mechanism, `likely` on how often the packet is actually too big.
- Where: same `_answer` / `_error` / `make_opt`. The client's size is the OPT class (`RR.rclass` after `dnswire.parse`); nothing reads it. `TC` (`dnswire.py:17`) is never set on a proxy-built message.
- Scenario: UDP client advertises 512, or sends no OPT (classic 512-octet limit). The forged message is larger than that: SafeSearch CNAME plus the chased answer, a long TXT from legacy `python_control`, or a long qname plus SOA. DNSBL A/AAAA sinkholes are small and stay under 512.
- Consequence: the datagram is bigger than the client said it can reassemble. The client discards it. There is no TC bit, so it does not retry over TCP. The lookup fails. A relayed Unbound answer can still carry TC, because that path returns Unbound's bytes (`pfb_dns_proxy.py:373` and `_send` `414`).
- Reasoning: `read` `_answer` flags: `QR|RA|(AA from the message)|(RD|CD from the query)`. No TC, no comparison with `opt.rclass`. RFC 1035 truncation and RFC 6891 payload size (from memory).

### 3. SafeSearch UDP chase treats a truncated target answer as complete

- Reach: `supported` (SafeSearch CNAME redirect, UDP client). Confidence: `likely`.
- Where: `pfb_dns_proxy.py:384` `_chase_cname`, line 399-401.
- What is wrong: the chase query is a new message (`RD` forced on, `CD` clear, DO only if the client sent EDNS, UDP size 1232). Whatever `forward` returns, the code takes `.answers` and does not look at TC. On UDP, `forward` is `_forward_udp`, which does not retry over TCP. The client's own truncated replies are different: those bytes are relayed, and the client retries.
- Scenario: duckduckgo.com (or any `A == "cname"` SafeSearch entry) over UDP, and the target answer does not fit (DNSSEC RRs, or no client EDNS so Unbound answers in 512 octets with TC).
- Consequence: a partial answer section is what the module's second pass sees. If an A/AAAA happened to fit, that incomplete set is sent to the client with no TC. If the address did not fit, the module takes the baked IP (`pfb_unbound.py:7362`), which is the fallback, but the client never asked for a retry and the proxy never completed the chase.
- Reasoning: `read` `_chase_cname` and `_forward_udp` (`613`). The module's post-restart pass only checks "is there an address" (`_ss_answer_has_address`).
- Settle: a target whose UDP answer sets TC and whose A record sits past the truncation point.

### 4. SafeSearch CNAME is re-chased on every query

- Reach: `supported` (SafeSearch CNAME mode). Confidence: `sure`.
- Where: `unbound_shim.py:110` `storeQueryInCache` returns True and stores nothing. `pfb_unbound.py:7373` only returns `MODULE_RESTART_NEXT` when that call is true. `pfb_unbound.py:7354` stores the chased answer the same way. The proxy then chases in-process (`pfb_dns_proxy.py:375`).
- Scenario: repeated A/AAAA queries for a CNAME SafeSearch name.
- Consequence: each query waits on Unbound twice (the original name, then the target). Inside Unbound the second pass stores a message-cache entry and the next query is a cache hit that does not re-run the chase. Here the cache call succeeding is a lie, so DuckDuckGo and Pixabay (the names the module special-cases) pay that round trip on every lookup for as long as the proxy runs.
- Reasoning: `read` both sides. The shim's own comment says the message cache is a no-op (`unbound_shim.py:7`). That is fine for DNSBL blocks, which set `no_cache_store` so they are re-decided every time. It is not fine for the path that uses a true return as "the referral is in the cache".

### 5. DoT handshake timeout and a stalled TCP writer escape the handler

- Reach: `supported` (DoT, or any TCP client that stops reading). Confidence: `sure`.
- Where: `pfb_dns_proxy.py:533-548`. The inner `except` covers only the two `readexactly` waits. `await writer.start_tls(...)` and `await asyncio.wait_for(writer.drain(), TCP_IDLE_TIMEOUT)` sit in the outer `try`, whose `except` is `OSError` only.
- Scenario: a DoT client that does not finish the handshake within 10 s, or a TCP/DoT client that never reads the reply within 30 s.
- Consequence: the connection is closed (`finally` still runs), and the coroutine ends with `TimeoutError`. `TimeoutError` is not an `OSError` (Python 3.11). `asyncio.start_server` logs the task exception, so `dns_proxy.log` gets a traceback per stalled client, on top of the close the comment at line 520 says is the whole handling. A burst of slow handshakes fills the log and the 128-connection cap until the tasks wind down.
- Reasoning: `read` Python 3.11.15 `Lib/asyncio/streams.py` `StreamWriter.start_tls` and `base_events.py` `loop.start_tls` (handshake timeout is passed into `SSLProtocol`). The exception type raised on that timeout is `from memory` of `sslproto.py` (`TimeoutError`). The `except OSError` gap does not depend on that: `wait_for` itself raises `TimeoutError`.

### 6. Unbound's PROXYv2 port has no `allow-proxy`

- Reach: `hostile` (a process that can connect to loopback:5353). Confidence: `sure`.
- Where: `pfblockerng.inc:12488` writes `interface: 127.0.0.1@5353`, `interface: ::1@5353`, and `proxy-protocol-port: 5353`. No `allow-proxy`. The proxy always sends a PROXY command (`proxyv2.py:12`) whose source address Unbound then uses as the client.
- Scenario: any local process opens UDP or TCP to 127.0.0.1:5353 or ::1:5353 and prepends a PROXYv2 header with a LAN address Unbound's ACL allows.
- Consequence: that process is treated as the spoofed client for ACL, cache, rate limiting, query log, and the upstream-block report (the observer copies `query_reply.addr`). Unbound's own manual says to set `allow-proxy` because otherwise anyone who can reach the port can impersonate clients. `read` `doc/unbound.conf.rst` (`proxy-protocol-port`, `allow-proxy`: without the option any address is allowed). Loopback binding stops off-box clients; it does not stop other local users or jails.

### 7. The DNSBL module runs as `unbound` with no chroot

- Reach: `default` (the rc script is the packaged start). Confidence: `sure` that there is no chroot; the config.xml mode is `from memory`.
- Where: `unbound_shim.py:449` `os.chdir(module_dir)` only. `pfblockerng.inc:4061` starts the proxy as `--user unbound` with `--module-dir /var/unbound`. `pfb_unbound.py:1734` states the module's paths are relative because Unbound chroots at `/var/unbound`.
- Scenario: the service is up and the module, a feed, or a bug in the matcher opens a path outside `/var/unbound`.
- Consequence: the same interpreter that used to see only the chroot now sees every file the `unbound` user can open on the host. Relative paths (`pfb_unbound.ini`, `pfb_py_status.json`, the reload sentinel) still resolve, because the working directory is `/var/unbound`. Absolute log paths under `/var/log/pfblockerng` still resolve. What changes is confinement: a path the chroot hid is readable. On pfSense, `/cf/conf/config.xml` is often mode 0644 (`from memory`) and holds credentials. The watcher threads are the same process.
- Reasoning: `read` `install` and the rc line. No `chroot` call exists in `dns_proxy/`.

### 8. The documented manual start leaves the observer socket root-only

- Reach: `supported` (starting the process the way the module docstring shows, or any start that omits `--user`). Confidence: `sure`.
- Where: `pfb_dns_proxy.py:6` example command has no `--user`. Default is keep root (`18-19`). `serve_observer` (`433-448`) binds `pfb_upstream.sock` and `chmod 0600` after the drop, so the owner is whoever the process is. The observer (`pfb_upstream_observer.py:91`) `sendto`s that path and swallows `OSError`.
- Scenario: an operator runs the docstring command as root. Unbound is user `unbound`.
- Consequence: every upstream-block report gets `EACCES` and is discarded. DNS answers still work. No log line says the reports are being refused; the proxy only logs if the socket cannot be created. The rc script does pass `--user unbound` (`pfblockerng.inc:4061`), so the packaged service matches the socket owner to Unbound.
- Reasoning: `read` both sides. Unix datagram send needs write permission on the socket inode.

### 9. `qstate.query_flags` is the wire word, not Unbound's `PKT_*` word

- Reach: `latent`. Confidence: `sure` on the values, `latent` because `pfb_unbound.py` does not read `qstate.query_flags` today.
- Where: `pfb_dns_proxy.py:353` passes `query.flags` (header bits, RD = `0x0100`) into `module_qstate`. `unbound_shim.py:43` defines `PKT_RD = 8` and `set_return_msg` (`283`) maps `PKT_*` onto wire bits. The repo stub (`stubs/python/unboundmodule.py:366`) documents `query_flags` as the `PKT_*` mask.
- Scenario: anything that masks `qstate.query_flags` with `PKT_RD` / `PKT_CD` / `PKT_QR`, the way `DNSMessage` is built, sees the wrong bits. A wire RD (`0x0100`) matches none of the `PKT_*` values below 128.
- Consequence: today the module writes `PKT_*` constants into `DNSMessage` and never reads the qstate field, so client answers are unaffected. The shim still publishes the Unbound API with the wrong vocabulary on that field. A later read, or a callback that inspects it, will treat every query as having no RD/CD/QR.
- Reasoning: `read` the call and a grep of `pfb_unbound.py` for `query_flags` (import of `PKT_RD` only, no read).

### 10. DNS reply log calls a cache hit a normal reply

- Reach: `supported` (DNS reply logging on, Unbound message cache in use). Confidence: `sure`.
- Where: `pfb_unbound.py:7691` logs `get_details_reply("reply", ...)` on `MODDONE`. `pfb_unbound.py:3639` only rewrites a unix-timestamp TTL when `m_type == "cache"`. The CSV type field is `m_type` (`3648`). The proxy has no message cache, so every forwarded name runs `operate` and hits that `MODDONE` log, including names Unbound then serves from its cache.
- Scenario: the same allowed name is queried twice. Unbound caches it. Reply logging is on.
- Consequence: `dns_reply.log` records the second lookup as `reply`, not `cache`. Anything that counts cache hits from that column under-counts. The TTL cell is the minimum RR TTL the shim computed (`unbound_shim.py:227`), not the cache expiry the `cache` branch expects.
- Reasoning: `read` both log sites. Inside Unbound a cache hit is served before `operate` (comment at `pfb_unbound.py:7517`) and the cache callback passes `"cache"`.

### 11. A second OPT or a non-zero EDNS version is answered as a normal query

- Reach: `hostile` for two OPTs; `latent` for EDNS version other than 0. Confidence: `sure` on the code, `suspicion` that any real client sends version ≠ 0.
- Where: `pfb_dns_proxy.py:336` checks opcode, `qdcount`, and a combined RR cap, then parses. `_edns_for` (`245`) keeps the first OPT and only the DO bit.
- Scenario: a query with two OPT RRs, or one OPT whose version nibble (TTL bits 16-23) is not 0.
- Consequence: RFC 6891 (from memory) requires FORMERR for more than one OPT, and BADVERS (extended rcode 16) for a version the server does not implement. The proxy returns NOERROR/NXDOMAIN/SERVFAIL with a version-0 OPT. A future EDNS client will accept a normal answer instead of falling back, or will reject it and time out.
- Settle: whether the shipped Unbound version's `error_encode` path is what clients on this platform already depend on for those two cases.

### 12. IPv6 UDP sockets do not set `IPV6_V6ONLY`; TCP sockets do

- Reach: `supported` (FreeBSD with `net.inet6.ip6.v6only=0`, or Linux CI where the default is 0). Confidence: `likely`.
- Where: `pfb_dns_proxy.py:210`. TCP uses `socket.create_server`, which sets `IPV6_V6ONLY` to 1 when `dualstack_ipv6` is false (Python 3.11 `socket.create_server`, from memory of the stdlib). The UDP socket is `socket.socket` plus `bind`, with no `IPV6_V6ONLY`.
- Scenario: the proxy listens on `::` or `::1` and the stack's default is dual-stack. An IPv4 client hits the UDP socket as a v4-mapped address and the TCP socket not at all, or the reverse of whatever `create_server` enforced.
- Consequence: UDP and TCP disagree about whether an IPv4 client is served on an IPv6 listen address. `_unmapped` (`163`) turns a mapped address into IPv4 in the PROXYv2 header, so a client that only gets UDP is logged and filtered as IPv4. pfSense's default sysctl is v6only=1 (from memory), and the rc script binds concrete addresses rather than `::`, so the packaged default does not hit this. Linux test hosts do default to v6only=0.
- Settle: `getsockopt(IPV6_V6ONLY)` on the UDP fd after `bind("::1")` on FreeBSD with the sysctl at 0 and at 1.

### 13. A chase reply the codec rejects becomes SERVFAIL, not the baked address

- Reach: `supported` (SafeSearch CNAME). Confidence: `suspicion`.
- Where: `pfb_dns_proxy.py:401` `dnswire.parse(wire).answers` is not caught inside `_chase_cname`. The outer `except Exception` (`377`) logs a traceback and sets `MODULE_ERROR`, and `_send` then emits SERVFAIL.
- Scenario: Unbound's chase reply is a packet `dnswire.parse` rejects (forward compression pointer, rdata length the RFC 1035 layouts do not consume, reserved label type).
- Consequence: the client gets SERVFAIL. The module's own fallback (`_safesearch_baked_fallback`) never runs, because the second `MODDONE` never runs. A silence (`wire is None`) does fall through to an empty answer list and the baked IP.
- Settle: whether Unbound  on the pfSense version emits any chase answer `dnswire.parse` raises `WireError` on. I did not find one by inspection; Unbound compresses backwards and the pointer check matches that (`dnswire.py:222`).

### 14. DoT never advertises ALPN `dot`

- Reach: `supported` (DoT clients that require ALPN). Confidence: `suspicion`.
- Where: `pfsense_dot.py:97` `server_context` sets `PROTOCOL_TLS_SERVER` and TLS 1.2 as the minimum and never calls `set_alpn_protocols`.
- Scenario: `--dot`, client sends ALPN and aborts if the server does not select `dot`.
- Consequence: the handshake fails, the client gets no DoT, plain DNS on 53 still works. The comment in `pfb_dns_proxy.py:41` says DoT is served "as the pfSense DNS Resolver is set up for".
- Reasoning: `read` `server_context`. That Unbound's DoT context selects ALPN `dot` is `from memory` of Unbound's SSL setup, not opened this session.
- Settle: the `SSL_CTX` ALPN callback in the Unbound version pfSense CE 2.8 ships, and one client that requires `dot`.

## The walk

Places are the boundaries, not a file list. "Sound" means I read both sides named here.

1. **DNS codec vs RFC 1035 / 6891 and vs the text RRs `pfb_unbound.py` appends.** `read` `dnswire.py` whole. Names round-trip through `\DDD` / `\\` / `\.`. Compression pointers must point at a lower offset than the pointer itself, including after a jump, so a loop cannot form; hop cap 127. RFC 1035 types with name rdata are expanded; other rdata is copied raw, which matches the rule that new types are uncompressed. `rr_from_text` accepts the module's A / AAAA / CNAME / TXT / SOA lines, including the trailing dot `labels_to_text` always emits and the SOA `pfb.invalid. nobody.invalid. ...` (`pfb_unbound.py:556`, `7420`). TXT goes through `shlex.split`; the legacy control line is a single quoted string (`7501`). Owner-name compression is case-insensitive and stops at offset `0x4000`. Conclusion: the codec matches the module's strings. The gaps are candidates 1, 2, and 11 (what the proxy puts in OPT, and TC).

2. **PROXYv2 header vs the HAProxy v2 layout and Unbound `consume_pp2_header`.** `read` `proxyv2.py` and Unbound `util/netevent.c` (current master, not the pfSense port tree). Signature, version/command `0x21`, family/protocol nibble (`0x11`/`0x12`/`0x21`/`0x22`), and address block (src, dst, ports, network order) match the struct Unbound switches on. Unbound ignores the destination address, so the unspecified address `proxy_endpoints` uses when the families differ does not change the client Unbound records. UDP is header+payload in one datagram (`_forward_udp:624`); TCP/DoT write the header once then length-prefixed DNS (`_TcpUpstream:650`). That matches the stream reader, which pulls 16 bytes then `ntohs(len)` (`netevent.c` around the `pp2_header_init` state). Conclusion: the header itself is sound. The missing `allow-proxy` is candidate 6.

3. **Shim vs the names `pfb_unbound.py` actually touches.** `read` `unbound_shim.py` and the call sites in `operate`, the inplace callbacks, `get_q_ip`, `get_tld`, `convert_ipv4` / `convert_ipv6` / `convert_other`, `safesearch_cname_redirect`. `PKT_*` → wire mapping matches the stub's `set_return_msg`. `qname_list` includes the root label, so `[-2]` is the TLD; invalid UTF-8 raises, which `get_tld` already catches. `rr_data` is a 2-byte length plus rdata, which is what `convert_ipv4` indexes at `[2:6]`. RRSIG is attached to the covered set when it follows that set; EDNS is dropped, as `from_message` also drops it. `RRSets[i]` past the end is `None`, which `get_o_type` checks. `return_rcode` vs flags matches the module: NXDOMAIN blocks set `return_rcode` and no message (`7626`); upstream NXDOMAIN stays in the flags with `return_rcode` 0 (`367-368`) so a relay keeps the packet. `storeQueryInCache` / `invalidateQueryInCache` are the cache gap in candidate 4. `query_flags` is candidate 9. Module id 0 is the only id the proxy uses. `MODULE_WAIT_SUBQUERY` is never returned by this module (grep). Callback registration always returns True, so the "failed to register" branches in `init_standard` do not run here; the module still installs its functions.

4. **`resolve` / `_send` vs mesh send.** Immediate `MODULE_FINISHED` (DNSBL, noAAAA NODATA, SafeSearch address, bare NXDOMAIN) is encoded by `_answer` or `_error` without a further module. `module-config` is rewritten to put `python` first (`pfblockerng.inc:9955`), so a finished python module is the whole answer inside Unbound too. Assumed, not read in `mesh.c`: Unbound does not then run the validator on that finished state. The proxy also skips a validator. `security = 2` (indeterminate) and `sec_status_insecure` therefore do not change the bytes either place; AD is not set on forged answers. Relayed replies keep AD, TC, and the rest of Unbound's packet (`373`, `414`). `no_cache_store` is ignored by the proxy. For DNSBL that is harmless: there is no cache in front of `operate`, so a block cannot be served to the next client without the module running, which is the failure `no_cache_store` exists to prevent (`7657`). Group-policy bypass of a blocked name still does not leak the real answer: a non-bypassed client is decided in the module before Unbound is asked.

5. **UDP and TCP upstream vs `proxy-protocol-port`.** `read` Unbound's UDP path: it parses the header and `memmove`s the DNS message down. Reply matching by the first two bytes (`_ReplyCatcher:605`) is the DNS id, because the response has no PROXY header. One connected socket per UDP query. TCP retries once when a reused connection dies (`655-658`) and not when the first connection fails. Timeouts become `None`, then SERVFAIL, except the chase case in candidate 3. Upstream in the rc script is `127.0.0.1:5353` only (`pfblockerng.inc:4032`); `::1` is also configured on Unbound but unused. IPv4-less boxes are unexamined.

6. **DoT vs pfSense certs and Unbound's old listener.** `read` `pfsense_dot.py`. `unbound/enablessl` is deleted by the move (`pfblockerng.inc:12483`), and `--dot` is passed only when that key was present (`4040`). Cert and key are base64 in `config.xml` (pfSense `base64_decode` of the PEM, from memory of `certs.inc`; the decoder matches that). Chain is leaf then `caref` CAs, nearest first, which is the order `SSL_CTX_use_certificate_chain_file` wants. Passphrase callback raises so a daemon does not block on a prompt. Temp PEMs are `0600` in a `0700` directory and removed before return. TLS 1.2 minimum matches DoT's floor. ALPN is candidate 14. Cipher suites are OpenSSL's defaults, not Unbound's `tls-ciphers` / `tls-ciphersuites` if pfSense set them (`from memory` that those knobs exist; not opened). A client that negotiated with Unbound still completes against a wider default set; the proxy may allow a suite Unbound had turned off. I did not compare the generated `unbound.conf` cipher lines.

7. **Observer datagram vs `inplace_cb_query_response`.** `read` `pfb_upstream_observer.py`, `_upstream_report`, and `pfb_unbound.py:3891-3945`. The module reads `edns_opts_back_in_iter` as objects with `.code` and `.data` (Unbound's python example iterates that name; `read` `pythonmod/examples/edns.py`). The observer hex-encodes `bytes(opt.data)` and the proxy rebuilds `EdnsOpt`. Flags stay the raw wire word, which the callback masks with `0x000F` / `0x0080` / `0x0400`. Empty client becomes `127.0.0.1` inside `_client_ip_from_qstate`, the same fallback the module uses. Non-blocking `sendto` and a swallowed `OSError` match the "never delay the answer" contract. Socket mode is candidate 8. Report caps (8 options, 8 KiB hex, 1024-char qname) drop a pathological report; a normal EDE option fits.

8. **Callbacks as a family.** The module registers reply, reply_cache, reply_local, reply_servfail, and query_response. The proxy fires `reply` or `reply_servfail` from `_send` (`411`) and `query_response` only from observer datagrams. `reply_cache` and `reply_local` never run. `reply-x` returns immediately unless the name is `python_control` or noAAAA (`3508`), and `MODDONE` logs ordinary forwards as `reply` (candidate 10). Local-zone data is Unbound's, on the far side of a relay, so `reply_local` not firing means those answers are logged as `reply` too if the module's `MODDONE` runs. Servfail from Unbound sets `return_rcode` to that rcode (`368`), so `_send` selects `reply_servfail` and still relays the original packet if the module did not replace it. That pairing looks right.

9. **Listeners vs the rc address list and the stacks.** `read` `bind`, `bind_all`, `pfb_dns_proxy_listen`. One bad address is skipped; exit 1 only when no UDP+TCP address binds; DoT failure leaves plain DNS up. TCP `SO_REUSEADDR` comes from `create_server`; UDP has no `TIME_WAIT`, so a restart does not need it. `IPV6_V6ONLY` is candidate 12. IPv6 peer tuples keep host and port (`addr[:2]`) and drop the scope id. The rc script refuses link-local and scoped addresses (`4004`), so the packaged list does not need the scope. A manual `--listen` of a link-local address would publish an unscoped client in the PROXY header.

10. **Privilege drop.** Order is bind and TLS context, then `setgroups([])`, `setgid`, `setuid`, then `boot` (`723-736`). Sockets stay usable. Supplementary groups are cleared rather than set from the passwd database. The packaged user is `unbound`, whose primary group owns the log files the PHP chowns (`12545`). I did not check whether the pfSense `unbound` user has an extra group the module needs. `setgroups` before `setuid` is the right order on FreeBSD (from memory).

11. **Paths.** Relative module files and the observer socket live in the working directory `/var/unbound`, which is also Unbound's chroot root, so PHP and both processes share `pfb_py_reload`, `pfb_py_status.json`, and `pfb_upstream.sock`. Log files are absolute `/var/log/pfblockerng/...` in `init_standard` (`1599`). The chroot gap is candidate 7, not a wrong relative path.

12. **Access control on the far side of PROXYv2.** `read` `pfb_dns_proxy_acl_networks` and a current pfSense `unbound.inc` snippet (web). IPv6 interface subnets are re-added because `active_interface` becomes `lo0` and pfSense's auto IPv6 grants follow that interface. IPv4 grants come from NAT networks and do not follow `active_interface` (the snippet says "IPv4 is handled via NAT networks"). OpenVPN and IPsec pools in that same function are outside the interface loop, so they should survive the move. I did not re-read the whole `unbound_acls_config` body. `allow-proxy` is candidate 6, separate from client ACLs.

13. **Family grid (UDP, TCP, DoT) against the same jobs.** All three call `resolve`. Caps: 512 UDP in flight, 128 TCP+DoT connections, checked without an `await` between the check and the insert, so the asyncio thread does not overshoot. UDP overload drops the datagram; TCP/DoT `close` before any read and before a DoT handshake (`505`). Timeouts: UDP silence → SERVFAIL; TCP idle and short read close quietly; DoT handshake and TCP `drain` do not (candidate 5). Cleanup: `stop` closes servers, writers, UDP transports, the observer socket, and cancels tasks. DoT is terminated here and forwarded as cleartext TCP on loopback with a STREAM proxy header (`531`), which is the same framing as plain TCP. The three transports do not share truncation behavior (candidates 2 and 3).

14. **`--no-module` vs module mode.** Same listeners, DoT, caps, timeouts, and `--user`. No import, no chdir, no observer socket (`25-28`, `736`). A parsed query is forwarded and the reply bytes returned unchanged; silence is SERVFAIL. Opcode ≠ 0 is forwarded in both modes before the module (`337`). Conclusion: the two modes meet at `resolve` and the no-module branch does not build a forged OPT, so candidates 1 and 2 do not apply to it.

15. **Python 3.11 / FreeBSD facilities used.** `asyncio` streams, datagram endpoints, `start_tls` (added in 3.11; `read` the 3.11.15 sources above), `ssl.PROTOCOL_TLS_SERVER`, `pwd`, `os.setgroups`, `signal` handlers on the loop, `xml.etree` for a trusted config file (no external entities in ElementTree's default, from memory). `add_signal_handler` works on FreeBSD. The rc script signals both daemon and child (`4067-4088`), so `daemon -r` is not left to restart after a stop. kqueue in the module has a poll fallback (`971`); that is the module's, and it still runs here because `boot` calls `init_standard`.

16. **Oddities I am not filing.** Client port is stored as 0 on `module_qstate` (`353`) while the PROXY header carries the real port. `get_q_ip` uses only `.addr`, so the module's logs and group policy do not change. Forged answers always set RA, and the module's `DNSMessage` flags always include `PKT_RA`, so that matches. `parse_hostport` is ambiguous for an unbracketed IPv6 literal; the service only passes `127.0.0.1:5353`. A link-local scope id in that string would be a manual configuration.

## Outside my area

- PHP UI and the config lock around `pfb_dns_proxy_resolver` (only the Unbound clause and the rc command line were read, as the far side of PROXYv2, DoT, and the user).
- Whether DNSBL matching itself is right; only the qstate fields it reads were checked.
- Test honesty under `tests/dns_proxy/` (not used as evidence).

## Not checked

- The pre-walk file. The scout failed with a Claude API rate limit and wrote nothing. No second scout was started.
- Unbound's `mesh.c` send path and `pythonmod_utils.c` `createResponse`, against the shim's comments. The `PKT_*` map was checked against the repo stub, not against `interface.i` of the pfSense Unbound version.
- The pfSense port's copy of `netevent.c` (read current upstream master).
- A live `stat` of `/cf/conf/config.xml` and of the `unbound` user's groups.
- Unbound `tls-ciphers` / ALPN in the pfSense 2.8 tree (candidate 14 and the cipher note in walk item 6).
- Full `unbound_acls_config` after the move to `lo0`, beyond the snippet and `pfb_dns_proxy_acl_networks`.
- Running the tests. No private copy was made.
