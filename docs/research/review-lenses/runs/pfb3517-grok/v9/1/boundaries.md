# Boundaries review (run 1)

Checkout `pfb-3517` @ `8ce115ea7e36968faba216c9769fa5c4b268c29b`. Python DNS proxy only. Pre-walk was used after an independent pass; its `MODULE_EVENT_MODDONE` / `MODULE_ERROR` both-equal-5 note is not a defect (different Unbound enums that happen to share a number; callers compare events to events and ext_state to ext_state).

## Candidates

### 1. TCP DNS frames shorter than a header busy the event loop
- reach: hostile
- confidence: sure
- where: `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py:537-546` and `resolve` at `:334-335`
- what is wrong: A DNS-over-TCP length of 0 is a completed read (`StreamReader.readexactly(0)` returns `b''` with no wait). Lengths 1–11 are accepted and then dropped because `resolve` returns `None` for `len(wire) < 12`. Neither path writes a reply, applies a minimum, or closes the connection. The idle timer only covers a read that actually waits.
- scenario: A client that can open TCP/53 (or DoT) streams 2-byte lengths of 0, or other frames under 12 bytes, as fast as the socket buffer allows.
- consequence: That handler stays runnable and burns the single asyncio thread, so other clients’ lookups stall for as long as the stream continues. One of the 128 connection slots is enough to degrade the resolver.
- reasoning: RFC 1035 TCP framing allows a 16-bit length with no minimum. The loop treats “too short to be DNS” as “read another frame immediately.”

### 2. Names Unbound chases are not re-checked by NEW-only policy
- reach: supported
- confidence: likely
- where: `pfb_unbound.py:7407-7510` (noAAAA, SafeSearch, legacy TXT control run only for `MODULE_EVENT_NEW` / `PASS`) versus `pfb_dns_proxy.py:353-374` (one `NEW` while `return_msg` is still empty, then one `MODDONE` on Unbound’s finished reply). DNSBL itself is outside that event test (`pfb_unbound.py:7512`) and does run on `MODDONE`, including the CNAME walk when `an_numrrsets > 1`.
- what is wrong: Inside Unbound the iterator starts a new module pass for each CNAME target, so noAAAA and SafeSearch see the target as a query. The proxy asks Unbound once and only the original qname goes through `operate(NEW)`. The chase in `_chase_cname` (`pfb_dns_proxy.py:384-404`) also calls `forward` directly, so the SafeSearch target is not passed through `resolve`.
- scenario: noAAAA is on, and the client asks for AAAA of a name that is not listed but CNAMEs to a name that is. Or SafeSearch is on and an allowed name CNAMEs to a name whose A/AAAA should be rewritten (`forcesafesearch` style), while the original name is not a SafeSearch entry.
- consequence: The client receives the target’s real AAAA (noAAAA missed) or the target’s real address (SafeSearch missed). A name that is only on the DNSBL list is still evaluated on `MODDONE` via `evaluate_domain`, so this is not a general DNSBL bypass.
- what would settle it: Confirm in the Unbound version pfSense ships that a CNAME chase calls `operate(MODULE_EVENT_NEW)` again with the target qname. The module’s own CNAME comments describe that iterator behaviour; this pass did not re-read `iterator.c`.

### 3. Synthesized UDP answers are never sized to the client
- reach: supported
- confidence: likely
- where: `pfb_dns_proxy.py:256-260` (`_answer` / `_error`) and `:583-584` (`sendto` of the whole datagram). `dnswire.make_opt` (`dnswire.py:123-125`) always advertises UDP size 1232 on the proxy’s own OPT, and nothing reads the client’s OPT class or compares `len(reply)` to 512.
- what is wrong: RFC 6891 requires the responder to fit the requestor’s UDP payload size and set TC when it does not. The relay path is fine: the client’s original bytes, including the advertised size, are what Unbound answers, and those bytes are returned unchanged. Any answer the proxy builds itself (DNSBL, noAAAA NODATA, SafeSearch, FORMERR/SERVFAIL/NXDOMAIN, and the SafeSearch chase combination) is sent in full with TC clear.
- scenario: A client with no EDNS (512-byte payload) or a small advertised size receives a chase result or a long TXT that exceeds that size. DNSBL A/AAAA sinkholes are small and will not hit this.
- consequence: The datagram is dropped on the path or by the stub. The client retries over TCP if it implements that, or the lookup fails. The TC bit that would force the retry is absent, so stubs that only retry when TC is set fail the lookup.
- reasoning: `encode` has no size cap. `_forward_udp` matches on the query id and returns Unbound’s datagram unmodified; `_answer` does not.

### 4. DoT context does not select ALPN `dot`
- reach: supported
- confidence: likely
- where: `pfsense_dot.py:97-114` (`SSLContext` sets `minimum_version` TLSv1.2 and loads the cert; no `set_alpn_protocols`).
- what is wrong: Unbound 1.23’s `dot_alpn_select_cb` (`util/net_help.c`, read from the 1.23.0 tag) answers ALPN with `dot` when the client offers it. The proxy’s context never selects a protocol. The PHP side turns the Resolver’s own DoT off and passes `--dot` so this process owns 853 (`pfblockerng.inc:4040`, `:12483-12486`).
- scenario: DoT was enabled on the Resolver, the proxy is started with `--dot`, and a client that requires the server to acknowledge `dot` connects (the RFC 7858 identifier).
- consequence: The handshake fails and that client loses DNS until DoT is pointed somewhere else. Clients that omit ALPN, or that continue when the server does not ack, still work. Unbound itself NOACKs only when the client’s list has no overlap; it does ack `dot` when it is offered.
- what would settle it: A handshake from the clients pfSense users actually run (Android Private DNS, systemd-resolved, `kdig +tls`) against this context, and the Unbound version on the CE 2.8 image (the repo’s research notes mention 1.22 and 1.23).

### 5. Upstream-block reports can exceed FreeBSD’s unix-dgram limit
- reach: default
- confidence: likely
- where: `pfb_upstream_observer.py:84-94` (every EDNS option on the raw upstream reply is hex-encoded into one datagram; `OSError` is swallowed) and `pfb_dns_proxy.py:95-96` (the receiver allows 8 options of 8192 hex digits, far above what it can be sent).
- what is wrong: The socket is `AF_UNIX` `SOCK_DGRAM`. On FreeBSD the default `net.local.dgram.maxdgram` is 2048 (from memory of `unix(4)`; not re-checked on a FreeBSD box this pass). Hex doubles the option. An EDNS padding option of ~1 KiB, which padded DoT upstreams send, becomes ~2 KiB of hex plus the JSON wrapper.
- scenario: The Resolver is in forwarding mode (the only mode that loads the observer, `pfb_dns_proxy_observer_wanted`) and the upstream answer includes padding or any other option that pushes the JSON over 2048 bytes. Linux test hosts accept a much larger unix datagram, so the suite can stay green.
- consequence: `sendto` fails, the handler ignores it, and that response is never classified. An upstream block (NXRA / EDE 15 / EDE 17) carried next to the padding is not logged and does not increment the Upstream counter. Ordinary answers still reach the client; only the block signal is lost.
- what would settle it: `sysctl net.local.dgram.maxdgram` on the pfSense image, and one padded upstream reply through the observer on FreeBSD.

### 6. `qname_list` keeps a NUL that Unbound’s property cuts off
- reach: hostile
- confidence: sure
- where: `unbound_shim.py:179-181`. Unbound’s `GetNameAsLabelList` (`pythonmod/interface.i`, read this pass) copies the label and calls `PyString_FromString`, which stops at the first 0 byte.
- what is wrong: The shim round-trips the label through presentation (`\000`) and UTF-8-decodes it, so a 0 byte stays inside the Python string. `get_tld` uses `qname_list[-2]` (`pfb_unbound.py:2758-2763`) for TLD-allow and HSTS.
- scenario: A query whose TLD label is `com` followed by a NUL (legal in a length-prefixed DNS label).
- consequence: Inside Unbound the TLD is `com` and a TLD-allow or HSTS rule matches. In the proxy the TLD is `com\x00` and the same rule misses, so the name can be blocked, or sent to the VIP sinkhole, where Unbound would have allowed it or returned the null address. `get_tld` catches the UTF-8 failure the shim raises for non-UTF-8 labels; a NUL is valid UTF-8, so it is not that path.

### 7. Cache and local reply callbacks never run
- reach: supported
- confidence: sure
- where: `pfb_dns_proxy.py:406-418` fires only `reply_servfail` (rcode SERVFAIL) or `reply`. `unbound_shim.py:103-107` registers `reply_cache` and `reply_local`, and `init_standard` requires those registrations (`pfb_unbound.py:1562-1568`), but nothing calls `fire_reply_callback` for them.
- what is wrong: In Unbound those two callbacks are how `get_details_reply` records `m_type` `cache` and `local`, and the cache path rewrites a 10-digit absolute TTL to seconds remaining (`pfb_unbound.py:3637-3643`). The proxy has no message cache of its own. Unbound’s cache sits behind the forward, and the module’s `MODDONE` log uses `m_type` `"reply"` (`pfb_unbound.py:7693`), so the line is written, but never as a cache hit or as local-data.
- scenario: `python_reply` logging is on (the callback exists to feed `dns_reply.log`) and Unbound answers from cache or from host/local-data.
- consequence: `dns_reply.log` shows `reply` for those answers, and any consumer that splits cache hits from live replies, or expects the cache TTL adjustment, sees a different stream than when the module runs inside Unbound. The block/allow decision is unchanged. `reply-x` still returns early for ordinary names, so this does not double-log the `MODDONE` line.

### 8. DNS-redirect NAT still sends clients to port 53
- reach: supported
- confidence: sure
- where: `pfblockerng.inc:889-911` (`local-port` and destination port are the literal `53`) called from `pfblockerng_apply.inc:3258-3262` with `$proxy` set when `pfb_dns_proxy_saved()` is present. The proxy’s port is `unbound/port` or 53 (`pfblockerng.inc:4042-4061`).
- what is wrong: Turning the proxy on changes the IPv4 redirect target from `127.0.0.1` to the interface address (`{iface}ip`) so the redirected client hits the proxy. The port stays 53. The process that owns the client port in proxy mode listens on the Resolver’s Listen Port, which the same rc script will set to any port from 1 to 65535 except the values the move refuses (5353 and 5354).
- scenario: DNS Redirect is on, the proxy is on, and the Resolver Listen Port is not 53 (for example 1053). A LAN client queries port 53 and pf redirects it.
- consequence: The redirect delivers the query to `{iface}ip:53`, where the proxy is not bound. The connection fails. A client that talks to the Listen Port directly still reaches the proxy. With the default port 53 the redirect and the proxy agree.
- reasoning: The redirect is the other client-facing member of the same “who answers port 53” family as `--listen` / `--port`. The proxy move updated the target and not the port.

## Walk

Places are the boundaries, not a file list. “Read” means the contract was opened this pass.

**CLI and process start.** `pfb_dns_proxy_service` (`pfblockerng.inc:4032-4061`) passes `--listen` per saved address plus `127.0.0.1` and `::1`, `--port` from `unbound/port` or 53, `--upstream 127.0.0.1:5353`, `--module-dir /var/unbound`, `--user unbound`, and `--dot --pfsense-config /cf/conf/config.xml` when the snapshot had DoT. `parse_args` accepts that set. `pfb_python.sh` execs `pythonN.M -u <script>`, so `-u` is CPython’s unbuffered flag and `sys.path[0]` is `dns_proxy/`, which is why `import dnswire` works. Concluded: the rc line matches the parser. `--no-module` is never passed; DNSBL on/off stays inside the module’s ini. Not a second mode the service uses.

**Listen sockets.** `pfb_dns_proxy_listen` skips link-local, zone ids, and 127.0.0.0/8 and `::1`, then the rc adds loopback itself. `bind` uses `socket.create_server` (Python 3.11), which sets `IPV6_V6ONLY`. The service passes concrete addresses, not `::`, so V6ONLY does not hide IPv4. UDP binds the same port as the TCP socket. Concluded: sound for the addresses the rc generates. CARP/VIP versus `unbound`’s bind list was not compared function-by-function.

**PROXYv2.** `proxyv2.header` matches HAProxy proxy-protocol.txt §2.2: 12-byte signature, version/command `0x21`, family/protocol nibble, network-order length, addresses and ports. Unbound’s downstream-proxy doc (read: nlnetlabs “Downstream Proxy Support”, since 1.17) expects that header once on a TCP stream and on every UDP datagram, and then uses the proxied address for ACL, logs, dnstap, RPZ, and rate limit after an initial ACL check of the proxy’s own source. The code does that (`_TcpUpstream` writes the header once; `_forward_udp` prefixes every datagram). Upstream in the rc is `127.0.0.1:5353`, and the custom options set `interface: 127.0.0.1@5353`, `::1@5353`, and `proxy-protocol-port: 5353` with plain DNS moved to `port: 5354`. Concluded: the header and the port agreement are sound. An IPv6 client still produces an INET6 header on the IPv4 upstream connection; the spec is family-independent and Unbound’s parser is described as protocol-agnostic. Not executed against the appliance Unbound.

**ACL after the move.** Read pfSense `unbound.inc` `unbound_acls_config` (master). IPv4 grants come from automatic NAT networks and do not depend on `active_interface`. IPv6 interface subnets and on-link static routes do, and disappear when the Resolver is pinned to `lo0`. `pfb_dns_proxy_acl_networks` puts those back from the saved interface list (non-link-local, no gateway, plus static routes out that interface). OpenVPN tunnel nets, OpenVPN CSO, and the IPsec mobile v6 pool are their own loops in current `unbound.inc`, not taken from `active_interface`, so they stay when the interface changes. Concluded: the re-added set matches the grants that actually vanish. Brace nesting was inferred from the function’s block order on the rendered source; not re-parsed with a PHP parser.

**DNS wire.** Read RFC 1035 layout and RFC 6891 OPT as used here. `parse` rejects truncated names, forward compression pointers, reserved label types, and over-long names; it expands the RFC 1035 name-rdata types and leaves other rdata raw. `encode` compresses owner names only, case-folded, which is legal. Relay of an unchanged module result returns Unbound’s bytes, so 0x20, extra OPT options, extended rcode, and compression in SVCB/HTTPS survive. Re-encode is `_answer` / `_error` / the chase message. Client cookies are not copied onto synthesized answers; RFC 7873 tells the client to accept a server that does not do cookies. EDNS version is not checked (a higher version would not get BADVERS). That last one is a suspicion without a client that sends it, folded into candidate 3’s “proxy-built messages don’t implement the responder rules” rather than a separate row. NXDOMAIN blocks set `return_rcode` and no message; `_error` emits a question-echoing NXDOMAIN, which is what the module comment asks for (“bare NXDOMAIN”).

**Text RRs versus sldns.** Read `set_return_msg` in `interface.i`: PKT_* values match the shim’s `_PKT_WIRE` map (QR=1 … AD=64) and are applied to wire flags the same way. The module’s answer lines are A, AAAA, CNAME, TXT, and SOA, which is the set `rr_from_text` implements. `DNSBL_NODATA_SOA_RDATA` is seven fields with trailing dots; `_soa_rdata` accepts that. Owners in those lines are `rstrip(".")` plus one dot, or `qname_str` which already has the trailing dot. Concluded: sound for the strings the module builds. `default_ttl` on `DNSMessage` is unused because every line carries a TTL.

**pythonmod shim versus the module.** Read `interface.i` for `query_info` (`qname_str` via `dname_str`, `qname_list` via `GetNameAsLabelList` including the root label), `reply_info.flags` as `uint16_t`, `rr_data` as length-prefixed bytes (`PyBytes_FromStringAndSize` of `rr_data[idx]`), out-of-range `rrsets[i]` as NULL/None, and `edns_option.data` as a `bytearray`. The shim’s `RRSets.__getitem__`, `_rr_data`, and `convert_ipv4`/`convert_ipv6` indexing at `[2:]` agree. `storeQueryInCache` / `invalidateQueryInCache` are successful no-ops; the only `MODULE_RESTART_NEXT` user is SafeSearch, and `_chase_cname` replaces the cache round-trip. `no_cache_store` has nothing to do in a process with no message cache; the next client query hits `operate` again, which is what the flag was protecting inside Unbound. `query_flags` on the qstate is Unbound’s `QF_BIT_*`, and the shim stores wire flags there, but `pfb_unbound.py` never reads `qstate.query_flags`. `init_standard` runs once here and once per Unbound worker; the status-ledger lock exists for the multi-worker case and is harmless with one caller. Concluded: sound except candidates 6 and 7 and the chase gap in candidate 2.

**Inplace callbacks.** `fire_reply_callback` uses the pythonmod argument order (`qinfo, qstate, rep, rcode, edns, opt_list_out, region`) with `repinfo` as a keyword, which matches `inplace_callbacks.py` in the Unbound tree. `repinfo.addr` is the client string `proxy_endpoints` canonicalizes with `ipaddress`, and `gpListDB` keys are `str(network_address)` of the same type, so exact-IP bypass matches. `fire_query_response(qstate, response)` matches the query_response signature. Cache and local are the hole in candidate 7.

**Observer versus the module’s classifier.** The script is staged flat into the chroot (`pfblockerng.sh` `PFB_PY_SHIPPED`, source `dns_proxy/pfb_upstream_observer.py`). Socket name `pfb_upstream.sock` is relative; the proxy `chdir`s to `--module-dir` (`/var/unbound`) before binding mode 0600, and Unbound’s chroot cwd is that directory (stated in the observer and consistent with Unbound’s chdir-then-chroot; not re-read from `daemon.c` this pass). The JSON fields match `_upstream_report`. `response.rep.flags` is the `uint16_t` the classifier masks with `0x0080` / `0x0400` / low nibble, and `edns_opts_back_in_iter` yields `.code` and `.data` (`interface.i`). Client text comes from `getnameinfo(NI_NUMERICHOST)`. A link-local scope id does not fit in a PROXYv2 address; PHP does not listen on link-local, so this was not filed. The size limit is candidate 5. `operate` on the observer is the usual pass-through (`WAIT_MODULE` then `FINISHED`). It sets `MODULE_ERROR` for any other event; a pass-through module is not given `REPLY`/`NOREPLY` unless it asked to wait, so that was left as sound.

**SafeSearch chase.** Planted CNAME must be the only answer RR. The target query is a new id, RD set, DO copied, sent on the same client’s PROXYv2 forward. `MODDONE` runs once; a second `RESTART_NEXT` becomes SERVFAIL because the state is not `FINISHED`. Concluded: this matches the module’s “iterator will not chase a module CNAME” comment for the planted name. The target is not filtered by NEW-only policy (candidate 2). `storeQueryInCache` returning true without storing is intentional and the chase is the substitute.

**DoT and config.xml.** `read_settings` uses `unbound/sslcertref`, top-level `<cert>` / `<ca>`, and `tlsport` (853 if absent or not a port). `enablessl` is not read; `--dot` is the switch, and the move deletes `enablessl` so Unbound drops 853 while the cert ref and port remain. Chain order is leaf then nearest CA upward, joined for `load_cert_chain`. The password callback takes no arguments, which is what Python 3.11’s `ssl.rst` specifies, and it raises `DotConfigError`, which `_dot_setup` catches so plain DNS stays up. Temp files are 0600 in a 0700 directory and are removed before return. Concluded: sound aside from ALPN (candidate 4). TLS 1.2 minimum is stricter than a broken Unbound build that disables 1.2, not looser.

**Privilege drop.** `setgroups([])`, `setgid`, `setuid`, after bind and TLS load, before `boot`. The test pins the empty supplementary list. Primary group is the account’s. On pfSense the unbound user is not described as needing extra groups for the chroot (owned `unbound:unbound`, `create_unbound_chroot_path`). Concluded: sound for the appliance user. An account that can read lists only via a supplementary group would lose that; the rc always passes `unbound`.

**Chroot imports.** `shim.install` puts `/var/unbound` on `sys.path` and chdirs there, then loads `pfb_unbound.py`, which imports `pfb_dnsbl_regex_rules.py`. Both are in `PFB_PY_SHIPPED` and land in the chroot. The proxy is the host interpreter via `pfb_python.sh`, not Unbound’s embedded one, so absolute paths (`/var/log/pfblockerng`) are the host paths. The module is not also loaded in Unbound while the proxy hosts it (`pfb_unbound_python`). Concluded: sound.

**Python version.** `pyproject.toml` requires `==3.11.*`, ruff target `py311`, AGENTS.md says CE 2.8 ships 3.11. `start_tls` and `ssl_handshake_timeout` are 3.11. `pfb_python.sh` selects the package’s `pyNN` dependency. Concluded: sound on the supported interpreter. Older interpreters are outside the stated range.

**Transports as a family.** UDP, TCP, and DoT share `resolve`. DoT is TCP framing after `start_tls`, cap checked before the handshake, handshake holds the slot, 10s limit. Connection caps and the UDP in-flight cap are the same for every listener. No DoH sibling was found in the proxy or the move. Whether CE 2.8’s Resolver GUI exposes DoH was not checked.

**DNS redirect, service registration, config fields, CI Python.** Read after the pre-walk completion. `pfb_dns_redirect_rule` hardcodes port 53 while proxy mode retargets IPv4 at the interface address (candidate 8). `pfblockerng.xml` status uses `isvalidpid('/var/run/pfb_dns_proxy.pid')`, the same child pidfile as `PFB_DNS_PROXY_PIDFILE` (`daemon -p`); the supervisor pidfile is separate and the rc stop checks both. `config-gateway.md` describes `pfb_dns_proxy` as a default-off toggle and `pfb_dns_proxy_saved` as the base64 snapshot of `active_interface` / `enablessl` / `custom_options`, which matches `PFB_DNS_PROXY_RESOLVER_KEYS`. CI `python_versions` is only 3.11. Concluded: sound except candidate 8.

**Event-number collision.** `MODULE_EVENT_MODDONE` is `module_ev` 5. `MODULE_ERROR` is `module_ext_state` 5. `MODULE_FINISHED` is 6. The proxy sends events 0 and 5 and compares the returned ext_state to 3 and 6. The module and the observer do the same split. Concluded: sound.

## Outside my area

None filed. The short TCP-frame loop, the chase, and the callback gaps are boundary mismatches with Unbound, the DNS framing rules, or the module’s other entry points.

## Not checked

- Appliance `sysctl net.local.dgram.maxdgram` and a padded upstream reply on FreeBSD (candidate 5’s number is from memory of `unix(4)`).
- A real DoT ClientHello with ALPN `dot` against `server_context`.
- Unbound `iterator.c` CNAME restart in the version pfSense CE 2.8 ships (candidate 2).
- CARP/VIP addresses versus `unbound`’s interface bind list.
- Whether the Resolver GUI on that image exposes DoH, DNS-over-QUIC, or DNSCrypt (Unbound’s proxy-protocol doc says those do not combine with PROXYv2; the move does not front them).
- `daemon.c` chdir-before-chroot (relied on the observer’s comment and Unbound’s usual setup).
- Running the suite. No private copy was made.
