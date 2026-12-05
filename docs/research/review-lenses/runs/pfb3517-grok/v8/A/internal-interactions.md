# Lens: internal-interactions (run A)

Scope was the new Python DNS proxy and the existing code it drives (`pfb_unbound.py` unchanged, PHP/rc that starts it, Unbound's python script slot). The pre-walk file was read after the search and did not add a surface the search had missed. Its SafeSearch note is addressed below: `storeQueryInCache` returns true, so the module does request `MODULE_RESTART_NEXT`; the hole is that the store keeps nothing.

## Candidates

### 1. Synthesized UDP replies are never truncated

- Reach: `supported`. Confidence: `sure`.
- Where: `dns_proxy/pfb_dns_proxy.py` `_answer` (about 256), `_error` (about 250), `_send` (about 406), `_UdpServer._handle` (about 575). `dnswire.py` `make_opt` (about 123).
- What is wrong: Unbound's mesh truncates a UDP reply to the client's advertised size (512 without EDNS, otherwise the OPT class) and sets TC so the client retries over TCP. The proxy sends the full datagram. `_send` either relays Unbound's already-truncated bytes or encodes the module's message with no size check and no TC bit.
- Scenario: A client sends a UDP query with no OPT, or with a small UDP size. The module answers itself (DNSBL sinkhole with extra records, noAAAA SOA, SafeSearch baked address, or the CNAME chase which appends every answer RR Unbound returned for the target, including RRSIGs). The encoded reply is larger than the client's buffer.
- Consequence: The oversized datagram is dropped on the path or rejected by the stub. The client never sees TC, so it does not fall back to TCP. A name the module meant to answer (block page, SafeSearch, NODATA) times out. Relayed answers are unaffected, because those bytes already came from Unbound.
- Reasoning: `_answer` / `_error` build one message and `_UdpServer` `sendto`s it. Nothing in `dns_proxy/` writes the TC bit or cuts the packet. The chase (`_chase_cname`, about 400) copies `parse(wire).answers` whole onto the planted CNAME before that send.

### 2. Synthesized replies drop every EDNS option except the DO bit

- Reach: `supported`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py` `_edns_for` (about 245) and `make_opt` (`dnswire.py` about 123), used by `_answer` and `_error`.
- What is wrong: Unbound's `error_encode` / mesh reply echoes the client's OPT, including COOKIE and other options. `_edns_for` allocates a new empty OPT that keeps only the DO bit and forces UDP size 1232.
- Scenario: A client includes an EDNS cookie (or ECS) on a query the module answers itself: a block, noAAAA, SafeSearch, a legacy TXT control reply, or any FORMERR/SERVFAIL the proxy builds.
- Consequence: A cookie-aware client treats the missing echo as a spoofed or mismatched response (RFC 7873) and discards the sinkhole or SafeSearch answer, then retries or fails. The block looks like a timeout. Relayed answers keep Unbound's OPT.
- What would settle it: Which LAN stubs pfSense actually serves send cookies, and whether they drop a cookieless reply. The wire difference itself is in the code.

### 3. `reply_cache` and `reply_local` never run, so reply logs lose those types

- Reach: `supported` (the proxy is off unless the toggle is on). Confidence: `sure`.
- Where: `pfb_dns_proxy.py` `_send` (about 411) fires only `"reply"` or `"reply_servfail"`. `unbound_shim.py` registers `reply_cache` and `reply_local` (about 104) but nothing calls `fire_reply_callback` for them. `pfb_unbound.py` `inplace_cb_reply_cache` (about 3849) and `inplace_cb_reply_local` (about 3863) call `get_details_reply`. Cache TTL handling is `get_details_reply` about 3637.
- What is wrong: Inside Unbound a cache hit is served before `operate()` and logged with `m_type` `cache` (and a TTL that is a unix timestamp converted to seconds remaining). Local-data / host overrides fire `reply_local` and are logged as `local`. The proxy has no cache in front of the module: every query runs `operate`, and a forwarded answer is logged from `operate`'s MODDONE path as `reply` (about 7692). The cache and local callbacks never run.
- Scenario: DNS Reply logging is on. A client repeats an allowed name (Unbound then answers from its cache), or looks up a host override / DHCP lease that Unbound serves as local-data.
- Consequence: `dns_reply.log` and the unified row built from it (`m_type` column) show `reply` for all of these. Filters and counts keyed on `cache` or `local` go empty for as long as the proxy is the host. The resolver counter still increments, because MODDONE's `get_details_reply("reply")` hits the same enqueue as the cache callback (about 3519). The TTL on those rows is the wire TTL, not the cache-timestamp conversion, which is consistent with the new label but is not the old `cache` row.

### 4. SafeSearch CNAME is re-chased on every query, and Unbound caches the pre-redirect answer

- Reach: `supported` (SafeSearch list entries whose A action is `cname`). Confidence: `sure`.
- Where: `unbound_shim.py` `storeQueryInCache` / `invalidateQueryInCache` (about 110) are no-ops that return true. `pfb_unbound.py` `safesearch_cname_redirect` (about 7372 and 7354) trusts that return and sets `MODULE_RESTART_NEXT` or re-caches the chased answer. `pfb_dns_proxy.py` `_chase_cname` (about 384) then asks Unbound for the target itself.
- What is wrong: The no-op returns true, so the module does not take the baked-IP fallback (that fallback is only for a false store). The proxy emulates the chase, so the client can still get CNAME plus address. Nothing is written to Unbound's message cache under the original name. The original query was already forwarded, so Unbound caches the real, pre-redirect answer for that name. `no_cache_store` on the shim qstate is never seen by Unbound.
- Scenario: SafeSearch CNAME for `duckduckgo.com` (or any `A=cname` row). First query and every later query.
- Consequence: Each such lookup pays for the original resolution and a second lookup of the target, for as long as the proxy runs. `unbound-control lookup` / `dump_cache` for the original name shows the un-redirected answer, not what clients were served. A later process that reads that cache and does not go through the proxy serves the unsafe address.
- The pre-walk's version of this (store returns false, so `MODULE_RESTART_NEXT` never happens) does not match the code: the shim returns true.

### 5. One slow `operate()` stalls every client

- Reach: `supported` (regex feeds, a large list rebuild's decision path, MaxMind on the reply logger). Confidence: `likely`.
- Where: `Frontend.resolve` calls `module.operate` synchronously (`_operate`, about 321) from the asyncio callback that also reads UDP and TCP.
- What is wrong: Under Unbound the module runs on a worker thread; other workers still answer, and cache hits never enter Python. Here the only thread that reads the listening sockets is the thread inside `operate`. The module's own worker threads (reload, DB, control) do not read client sockets.
- Scenario: One query hits a catastrophic-but-admitted regex, or `get_details_reply` blocks on the MaxMind reader, while other clients are waiting.
- Consequence: Every other UDP and TCP/DoT client on the proxy waits until that call returns. There is no cache short-circuit in front.

### 6. More than eight non-question RRs is FORMERR instead of a forward

- Reach: `supported`. Confidence: `likely`.
- Where: `pfb_dns_proxy.py` `MAX_QUERY_RRS = 8` (about 88) and the check about 339.
- What is wrong: Before the module runs, a query with `qdcount == 1` and `ancount + nscount + arcount > 8` is answered FORMERR. Unbound would parse and answer it. OPT options live inside one OPT RR, so ordinary EDNS stays under the cap; TSIG plus several additional RRs, or a query that carries answer-section RRs, does not.
- Scenario: A client or forwarder sends a query with nine or more additional/authority/answer records.
- Consequence: That name is FORMERR for every client of the proxy and is never filtered or forwarded. The same query with the toggle off is answered by Unbound.

### 7. IPv4 access-control after the move is an assumption about pfSense, not something this tree enforces

- Reach: `supported`. Confidence: `suspicion`.
- Where: `pfblockerng.inc` `pfb_dns_proxy_acl_networks` (about 12242) and the clause at about 12488. The proxy sends the real client in the PROXYv2 header (`proxyv2.py` `header`, `pfb_dns_proxy.py` `_forward_udp` about 624).
- What is wrong: With `active_interface` forced to `lo0`, pfSense stops emitting per-interface allows. This tree puts the saved IPv6 LANs back. It does not put IPv4 LANs or IPv4 static routes back. Comments and `DnsProxyAclTest` say IPv4 grants come from NAT networks and survive. That code is not in this checkout.
- Scenario: Proxy on, a client whose IPv4 subnet is not in the NAT-derived access-control list (no outbound NAT, or a routed LAN / static route that used to be granted from `active_interface`). The proxy forwards the query with that client address. Unbound REFUSES it. The module did not rewrite the reply, so the proxy relays REFUSED.
- Consequence: Those clients lose DNS for every name the module does not answer itself. IPv6 was the same failure and is patched here; IPv4 is not.
- What would settle it: pfSense `unbound_acls_config()` — whether every IPv4 allow is derived from NAT independently of `active_interface`.

## Inventory

Obligations: (1) no consumer depended on a changed property, (2) same job elsewhere stays consistent, (3) facts that must agree are forced, (4) non-default settings, (5) shared state does not clobber the other side.

### pythonmod surface the shim injects (`unbound_shim.py`) vs `pfb_unbound.py`

| Surface | Verdict |
| --- | --- |
| Names in the TYPE_CHECKING import (`pfb_unbound.py` about 63-110) | (1) holds. `install` copies `__all__` onto builtins, and that list covers every imported name, including `MODULE_WAIT_SUBQUERY`, the `PKT_*` set the module uses (`PKT_QR`, `PKT_RD`, `PKT_RA`), both `RCODE_*`, the `RR_TYPE_*` set, and `sec_status_indeterminate` / `sec_status_insecure`. |
| Event and state integers | (2) holds against `stubs/python/unboundmodule.py` and `util/module.h` as pinned by `TestModuleConstantsStubFidelity`: `MODULE_EVENT_MODDONE` is 5, `MODULE_FINISHED` is 6, `MODULE_RESTART_NEXT` is 3, `MODULE_ERROR` is 5. The proxy compares these same integers (`_operate` returns `ext_state[0]`). |
| `DNSMessage.set_return_msg` | (1) holds for the module's text RRs. It replaces `return_msg` (the proxy's relay check is identity, `resolve` about 371). `rr_from_text` accepts the A / AAAA / CNAME / TXT / SOA lines the module appends, including `DNSBL_NODATA_SOA_RDATA`. Security stays `sec_status_unchecked` until the module assigns it, matching `TestSetReturnMsgStubFidelity`. (2) The suite stub leaves `rep.rrsets` empty on purpose; the shim fills them. The module's CNAME walk needs the filled sets. That is the production side, not a drift. |
| `query_info.qname_list` | (1) holds. Labels keep the wire case, the root label is appended, `get_tld` lowercases `[-2]`. Non-UTF-8 labels raise and `get_tld` swallows that. |
| `qstate.query_flags` | (1) holds. The proxy stores wire flags (`resolve` about 354) while Unbound stores `PKT_*` bits (stub comment). No reader in `pfb_unbound.py`. |
| `mesh_info.reply_list.query_reply.addr` | (1) holds for filtering. `get_q_ip` reads that address. The proxy sets it from the socket peer after unmapping IPv4-mapped addresses (`proxy_endpoints`). Group-policy CIDR match parses the string again, so compression does not matter. Exact `gpListDB` keys are strings; IPv4 dotted quads match. IPv6 exact-match equality with the old Unbound `inet_ntop` text was not compared (assumed they both use compressed text). |
| `storeQueryInCache` / `invalidateQueryInCache` | (1) fails for SafeSearch caching: candidate 4. (2) fails against the stub: the stub returns false for `msgrep is None` and raises `SystemError` when `authoritative` is set; the shim returns true always. Today's plant uses `PKT_QR\|PKT_RD\|PKT_RA`, so `authoritative` is 0 and the raise would not fire. The false-vs-true difference on `None` has no caller. |
| `no_cache_store` | (1) holds for what clients of the proxy see on a direct block. The flag is set so Unbound will not cache a block or a group-policy bypass (about 7517, about 7668). The proxy never forwards a NEW-pass block, so a later non-bypassed client is blocked before Unbound's cache is consulted. It does not hold for the cache's contents: candidate 4. |
| Reply callbacks | (1) fails for `reply_cache` and `reply_local`: candidate 3. (1) holds for `reply` / `reply_servfail`: `_send` fires them with `(qinfo, qstate, rep, rcode, None, None, None, repinfo=addr)`, which matches `inplace_cb_reply*`. `reply-x` still filters to noAAAA and `python_control` only, so normal answers are not double-logged on top of MODDONE's `reply` line. |
| `query_response` / `edns_opts_back_in_iter` | (1) holds for the shape. `fire_query_response(qstate, response)` matches `inplace_cb_query_response(qstate, response)`. Options are `.code` / `.data` bytes, which `_upstream_edns_opts` reads. The flags on the synthetic `DnsMsg` are the observer's `response.rep.flags`, and the classifier masks wire RA `0x0080`, AA `0x0400`, and rcode in the low 4 bits. |
| `module_env.cfg` | (1) holds. `init_standard` only passes `env` into the registrars. The shim's `module_env` leaves `cfg` unset. |

### Driving `operate` (`Frontend.resolve` / `_chase_cname`)

| Path | Verdict |
| --- | --- |
| NEW then, on `MODULE_WAIT_MODULE`, forward, then MODDONE | (1) holds for block vs allow. NEW with no `return_msg` evaluates the query name only. MODDONE sees Unbound's answer in `return_msg` and walks CNAMEs, which is the same split as Unbound. A block replaces `return_msg` or sets `return_rcode`, so the identity check does not relay. An untouched answer relays Unbound's bytes, including its TC bit, AD bit, and OPT. |
| NXDOMAIN from Unbound | (1) holds. `return_rcode` stays 0 and the rcode remains in the reply flags (`resolve` about 368), matching the comment that the iterator leaves NXDOMAIN in the message. Relay keeps the SOA. A module NXDOMAIN (`return_rcode = 3`, no new message) is a bare `_error`, which is what `operate` asks for (about 7620). |
| `MODULE_RESTART_NEXT` | (1) holds for the current only caller (SafeSearch), with the cost in candidate 4. `_chase_cname` requires exactly one planted CNAME, queries the target as the same client, then runs MODDONE once. A second restart becomes SERVFAIL. Any other future `MODULE_RESTART_NEXT` that is not that single CNAME also becomes SERVFAIL (`latent` for other callers; there are none today). |
| Chase parse error | (1) suspicion, not filed as its own row beyond this note: a timeout uses the baked IP (`answers = []` then MODDONE). A `WireError` from `dnswire.parse` escapes `_chase_cname` into `resolve`'s handler and SERVFAILs, so the baked IP is skipped. Unbound would not hand the module a message it failed to parse. |
| `MODULE_ERROR` / exception | (1) holds. The client gets SERVFAIL (`resolve` about 380). `operate`'s unknown-event path is the same `MODULE_ERROR` the module already uses. |
| `inform_super` | (1) holds. The proxy never calls it. The function returns true and does not filter. The chase is not a subquery, and DNSBL on the target runs in the second MODDONE because the planted CNAME plus the target's answers are in `return_msg`. |
| Opcode not QUERY, QR bit set, `qdcount != 1` | (1) holds for QR (dropped, no reflection) and for a non-zero opcode (forwarded raw, module not involved). (1) fails when extra RR counts exceed 8: candidate 6. |
| UDP size / EDNS | (1) fails: candidates 1 and 2. |

### Observer datagram (`pfb_upstream_observer.py` vs `_upstream_report`)

| Fact | Verdict |
| --- | --- |
| Socket name `pfb_upstream.sock` | (3) holds. Both sides use that relative name. The proxy `chdir`s to `--module-dir` (`/var/unbound`). Unbound's CWD after chroot is the chroot root, the same directory. `dnsbl_cache` copies the observer flat into that directory (`pfblockerng.sh` about 404). |
| JSON keys `client`, `qname`, `qtype`, `flags`, `opts` | (3) holds. The producer writes those keys; `_upstream_report` requires them. `qname` is Unbound's `qname_str` (trailing dot is stripped later by `get_q_name_qstate`). `opts` is `[[code, hex]]` and is rebuilt into `EdnsOpt`. |
| When it is installed | (4) holds by design, and it is narrower than native mode. `pfb_dns_proxy_observer_wanted` is forwarding plus a live snapshot. Recursive mode under the proxy has no observer, so NXRA/EDE logs do not run. The callback itself returns immediately unless `pfb["forwarding"]` is on (`inplace_cb_query_response` about 3926), and the ini writer sets `forwarding` from the same Unbound key. Native mode registers the callback even when forwarding is off, but the callback no-ops then too. |
| `operate` inside Unbound | (5) holds. The observer passes every NEW/PASS through (`MODULE_WAIT_MODULE`) and finishes on MODDONE. It does not answer. Other events become `MODULE_ERROR`, same as `pfb_unbound.py`'s bad-event path. |
| Reports are not tied to the in-flight qstate | (1) holds for the callback's actual work (log and counter only). A lost datagram (socket not up yet, full, or malformed) skips a log line and does not change the client's answer. The proxy docstring says that, and the send is non-blocking. |

### Paths, user, and PHP (`--module-dir /var/unbound`, `--user unbound`)

| Fact | Verdict |
| --- | --- |
| Relative module files (`pfb_unbound.ini`, reload sentinel, control channel, query channel, sqlite, `pfb_py_status.json`) | (1) holds. They are chroot-relative bare names. The proxy's CWD is `/var/unbound`, which is the host path PHP writes. The reload watcher kqueues that directory (`os.path.abspath` of the bare name). |
| Absolute logs and GeoIP (`/var/log/pfblockerng/...`, `/usr/local/share/GeoIP/...`) | (1) holds while the process is outside the chroot: those are the host paths. Inside Unbound they are the same files only because of the nullfs mounts in `pfb_unbound_include.inc`. The proxy does not need the mount. (5) Log trim (`pfb_log_mgmt` about 5304) prefers `/var/unbound/var/log/pfblockerng` whenever that directory exists. With the observer loaded, `python_mode` is true and the mount makes that path the host file. With the proxy on and forwarding off, python is removed, the include unmounts and `rmdir`s the mountpoint, and trim falls back to the host path. Assumed: that `rmdir` succeeds. If a later `dnsbl_cache stage` recreates the empty directory and nothing remounts it, trim looks for a chroot log that is not the file the proxy appends and skips the live log. Not settled. |
| Privilege drop before `boot` | (5) holds. Sockets and the DoT context are created as root; `init_standard` then runs as `unbound`, so files it creates are owned by the same user Unbound uses. The observer socket is mode 0600 and that user. |
| argv from `pfb_dns_proxy_service` | (3) holds. `--listen` (saved interfaces plus `127.0.0.1` and `::1`), `--port` (Unbound's listen port, else 53), `--upstream 127.0.0.1:5353`, `--module-dir /var/unbound`, `--user unbound`, and `--dot --pfsense-config /cf/conf/config.xml` only when the saved snapshot had `enablessl`. `parse_args` accepts that set. `--no-module` is never passed. While the snapshot exists the proxy always boots the module, including an abandoned restore with DNSBL off; the rc comment says that is so the moved resolver still has a server. |
| Upstream port vs the custom-options clause | (3) holds. The clause sets `interface: 127.0.0.1@5353`, `::1@5353`, `proxy-protocol-port: 5353`, and `port: 5354`. The proxy dials `127.0.0.1:5353` only. IPv6 clients are carried in the v2 header, not by dialing `::1`. Assumed: Unbound accepts an IPv6 PROXY address on an IPv4 connection to `proxy-protocol-port`. The header layout matches PROXY v2 (signature, version/command `0x21`, family, TCP/UDP, addresses and ports). |
| Who is the python host | (3) holds. `pfb_unbound_py_mode_active`, `pfb_unbound_py_host_running`, and `pfb_unbound_py_module_wired` treat a live snapshot as "the proxy is the host" and do not require `pfb_unbound.py` inside `unbound.conf`. `pfb_unbound_python` writes the ini and the manifest in that mode and points Unbound at `pfb_upstream_observer` instead of `pfb_unbound`. `pfb_unbound_dnsbl` writes `python-script: pfb_upstream_observer.py`, the same file the stage copies. A fingerprint mismatch sets the restart flag, and the apply path then `pfb_dns_proxy_restart`s when the snapshot is set (about 13538), so the new code is loaded. |
| DoT | (4) holds for the keys this tree reads. `--dot` follows the saved `enablessl`. `pfsense_dot.read_settings` uses `unbound/sslcertref`, the top-level `<cert>`, its `caref` chain, and `unbound/tlsport` (853 if unset). The resolver's own `enablessl` is deleted while the proxy is up, so Unbound is not also on 853. A bad cert logs and leaves plain DNS up. Assumed: pfSense's `unbound.inc` uses those same XML keys; they were not opened outside this tree. |
| DNS redirect target | (4) holds. `pfb_dns_redirect_rule` sends IPv4 to the interface address when the proxy is up, and to `127.0.0.1` when it is not. The proxy listens on both the interface addresses and loopback, so the redirected packet still arrives with the original client address for `get_q_ip`. IPv6 already used the interface address. |
| `pfb_dnsbl_regex_rules.py` | (3) holds. The import is a bare name. `install` puts `--module-dir` on `sys.path`, and the stage copies the file there next to `pfb_unbound.py`. |

### Shared process state

| Sharing | Verdict |
| --- | --- |
| Unbound and the proxy both using `/var/unbound` | (5) holds for the module files. Only the proxy runs `pfb_unbound.py`. Unbound runs the observer, which only sends one datagram and does not write the sentinel, sqlite, or logs. |
| Decision memo vs Unbound cache across NEW and MODDONE | (1) holds for a list swap mid-query. Each `operate` call takes one snapshot generation; a stale memo is ignored (`snap_gen`). The gap is an upstream RTT instead of an in-process iterator, so a swap is more likely to fall between the two calls, but the generation check is the same one the module already uses. |
| Group-policy bypass vs Unbound cache | (1) holds for later clients of the proxy, as under `no_cache_store` above. It does not keep the real answer out of Unbound's cache. |

## Outside my lens

- UDP queries over `MAX_UDP_INFLIGHT` are dropped with no answer; TCP over the cap is closed before any data. That is a resource limit, not a changed contract with `pfb_unbound.py`.
- `storeQueryInCache` accepting an authoritative reply, where real Unbound raises, is a stub/shim mismatch with no current caller that sets AA on a stored message.

## Not checked

- Unbound's C `mesh_send_reply` / `error_encode` / `parse_create_msg` were not opened. Truncation and OPT-echo (candidates 1 and 2) are from the shim's own comments, the suite stub, and the absence of any TC or option-copy in the proxy. RRSIG-before-covered-RR grouping in `_build_rrsets` was not compared to `parse_create_msg`; if Unbound attaches that RRSIG and the shim makes a separate RRSIG rrset, the CNAME walk's `an_numrrsets > 1` test could see an extra set. `convert_other` turns a bad name into `Unknown` and skips it, so a false block is not obvious.
- pfSense `unbound.inc` (ACL source of IPv4 allows, DoT XML key names, whether `python_script` without `.py` is rewritten to `python-script: ….py`). The `.py` line this tree writes itself is in `pfb_unbound_dnsbl`.
- Non-ASCII label escaping: `labels_to_text` vs Unbound's `qname_str` for bytes that are not UTF-8. `get_tld` hides decode errors; a blocklist lookup on the escaped text could miss. Not traced on a sample name.
- Tests were not run. `tests/dns_proxy/` and the PHP DNS-proxy tests were not treated as evidence.
- The log-trim assumption in the path row (empty chroot log dir recreated after unmount) was not executed.
