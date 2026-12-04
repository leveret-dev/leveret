# Focused review: area `runtime`, run 1

Target: pfBlockerNG/pfBlockerNG#3517, Python part (`src/usr/local/pkg/pfblockerng/dns_proxy/`, `tests/dns_proxy/`),
head `8ce115ea`. Nothing was run; every candidate comes from reading. Paths below are relative to
`src/usr/local/pkg/pfblockerng/dns_proxy/` unless they start with `src/` or `tests/`.

The pre-walk subagent ran and returned a list of 40 places. It named no defect. I used it only to cross-check my
own list.

## 1. Candidates

| # | Reach | Confidence | Where | What is wrong | Scenario | Consequence | Reasoning / what would settle it |
|---|---|---|---|---|---|---|---|
| 1 | supported | likely | `pfb_dns_proxy.py:384-404` (`_chase_cname`), with `:368-370` | The SafeSearch chase never resets `qstate.return_rcode`. It keeps the rcode of the first lookup of the original name. | SafeSearch CNAME entry (for example duckduckgo.com). Unbound answers the original name with SERVFAIL or REFUSED, so `return_rcode = 2` or `5`. The module plants the CNAME and asks for a restart without touching `return_rcode`. The chase finds no address for the query type and there is no baked address for that type, so `_safesearch_baked_fallback` returns False and `operate` finishes with the stale rcode. | The client gets SERVFAIL (or REFUSED) for a name the module successfully redirected, instead of the bare CNAME that Unbound's restarted iterator would give. | In Unbound a `MODULE_RESTART_NEXT` re-runs the iterator, which sets a fresh rcode. The only places the module clears it are the "has address" and "baked" branches of `safesearch_cname_redirect` (`pfb_unbound.py:7340`, `:7304`). Settle with a test: upstream SERVFAIL for the original name, empty answer for the target, no `v6` in the SafeSearch entry, AAAA query. |
| 2 | supported | likely | `pfb_dns_proxy.py:400-402` | The chase ignores the rcode and the TC bit of Unbound's reply for the target, and uses whatever is in the answer section. | The target name is NXDOMAIN or SERVFAIL at Unbound, or its UDP reply is truncated. | The client gets NOERROR with a bare CNAME (or the baked address) where the truth is NXDOMAIN or SERVFAIL. A truncated chase reply silently becomes "no address", so the baked fallback answers although the live answer exists. | `answers = [] if wire is None else dnswire.parse(wire).answers`; nothing else of the reply is read. Over UDP there is no retry over TCP on TC. |
| 3 | latent | likely | `pfb_dns_proxy.py:256-260`, `:402`, `:545`, `:584` | Replies the proxy builds itself are never fitted to the client's UDP size, and never get TC. | SafeSearch chase whose target has a large answer (many A records, or RRSIGs because the client set DO), UDP client without EDNS or with a small buffer. | A UDP reply larger than the client accepts (512 octets without EDNS) is sent whole: dropped or rejected by the client, with no TC to make it retry over TCP. Over TCP a combined message over 65535 octets makes `struct.pack("!H", ...)` raise `struct.error`, which the handler does not catch (`except OSError`), so the connection ends with an unhandled exception in the log. | `_answer` re-encodes with owner-name compression only and expanded rdata, so it is larger than what Unbound sent. Unbound truncates its own replies; the proxy has no equivalent. |
| 4 | supported | likely | `pfb_dns_proxy.py:642-659` (`_TcpUpstream.__call__`) | A reused upstream connection retries on every failure, including a timeout, not only on "Unbound closed it while idle" as the comment says. | TCP or DoT client sends a second query on one connection; Unbound is slow or silent for it. | The query is sent to Unbound twice and the client waits 2 x `--timeout` (10 s by default) before its SERVFAIL. The first query on a connection waits 5 s. | `reused` is true for any existing writer; the `except` clause covers `TimeoutError` too, and the loop runs a second time whenever `reused`. |
| 5 | latent | suspicion | `pfb_dns_proxy.py:652` | `await self._writer.drain()` to Unbound has no timeout. | Unbound stops reading its TCP socket while a client sends large queries on one connection. | The client connection holds one of the 128 slots with no bound; `resolve` never returns for it. | Every other await on the upstream is wrapped in `wait_for`. Settle by checking whether a 64 KiB frame can exceed the transport's high-water mark with a stalled peer. |
| 6 | supported | sure | `pfb_dns_proxy.py:337-338`, with `:543-546` and `:582-584` | A query with a non-zero opcode is forwarded, and silence from Unbound is returned as "drop", not as SERVFAIL. | NOTIFY, UPDATE or STATUS while Unbound is down, restarting or slow. | The client gets no answer at all. The same outage answers an ordinary query with SERVFAIL, and the module docstring says silence is a SERVFAIL. No warning is logged either. | `return await forward(wire)` returns `None` unchanged; both callers treat `None` as "send nothing". |
| 7 | latent | sure | `pfsense_dot.py:138-146` (`_decode`), with `pfb_dns_proxy.py:696-704` | Non-ASCII text in a certificate or key field raises a plain `ValueError`, which nothing catches. | `config.xml` holds a `crt` or `prv` value with a non-ASCII character (damaged or hand-edited entry) and DoT is on. | The proxy dies at start with a traceback. The supervisor relaunches it every 5 s and plain DNS on port 53 stays down, which is exactly what `_dot_setup`'s docstring says must not happen. | `base64.b64decode(str)` raises `ValueError("string argument should contain only ASCII characters")`; only `binascii.Error` is caught, and `_dot_setup` catches only `DotConfigError`. |
| 8 | latent | likely | `pfsense_dot.py:201-212` (`server_context`), with `pfb_dns_proxy.py:699-704` | A failure to create the temporary directory or files is an `OSError` outside the `try`. | `/tmp` is full, read-only or missing when the proxy starts with `--dot`. | Same as candidate 7: the whole proxy fails to start instead of serving plain DNS with DoT off. | Only `load_cert_chain` is inside the `try`; `TemporaryDirectory`, `os.open` and `write` are not. |
| 9 | supported | suspicion | `pfb_dns_proxy.py:724`, `pfsense_dot.py:161-186` | The certificate, key and DoT port are read once at start and held for the life of the process. | The Resolver's certificate is renewed or replaced in pfSense (ACME, manual), or `tlsport` changes, while the proxy runs. | DoT clients are served the old certificate, which may be expired, until something restarts the proxy. | Nothing in the Python side re-reads the file. Settle by checking whether the PHP side restarts the proxy on a certificate change; I did not find such a call. |
| 10 | supported | suspicion | `pfb_dns_proxy.py:149-157` (`drop_privileges`) | `os.setgroups([])` empties the supplementary groups; the module docstring says they are "set to NAME's". | `--user unbound` (what the rc script passes) on a box where the account's access to a file the module needs comes from a supplementary group. | The module cannot open a file it could open inside Unbound, which initialises the account's groups. | `os.initgroups(account.pw_name, account.pw_gid)` is the call that matches the docstring. Settle by listing the groups of `unbound` on pfSense and the group ownership of `/var/log/pfblockerng` and `/var/unbound`. |
| 11 | latent | sure | `pfb_dns_proxy.py:220-226` (`bind`) | The reason text is built with `os.strerror(exc.errno)` for every `OSError`, including `socket.gaierror`, whose `errno` is an `EAI_*` code. | `--listen` with something that is not an address. | The warning names a wrong cause: "Unknown error -2" on Linux, and on FreeBSD the unrelated errno text for 8 ("Exec format error"). | `gaierror` is an `OSError` subclass and carries the resolver's code in `errno`. The FreeBSD value is from memory. |
| 12 | latent | sure | `pfb_dns_proxy.py:673`, `:678`, with `:213` and `:765-771` | `--port` and `--timeout` are not range-checked. | `--port 70000` or `--port -1`; `--timeout 0`, a negative value or `nan`. | A bad port raises `OverflowError` from `bind()`, which is not an `OSError`, so the process ends with a traceback instead of the "cannot listen" line. `--timeout 0` makes every forwarded query a SERVFAIL. | `bind` re-raises anything that is not an `OSError`; `main` catches only `DropError` and `ListenError`. |
| 13 | latent | sure | `unbound_shim.py:437-460` (`install`) | `os.chdir(module_dir)` runs after the builtins are injected and `_saved` is set, and outside the `try` that calls `uninstall()`. | `--module-dir` does not exist, or is not searchable by the user the proxy dropped to. | In the daemon the process just dies with a raw `FileNotFoundError` traceback (no "module dir" message). In-process callers (the tests) are left with the shim installed, `sys.path` changed and every later `install()` failing with "shim already installed". | `sys.path.insert` and `os.chdir` sit between `_saved = ...` and `try:`. `boot()` calls `install()` outside its own `try` as well. |
| 14 | hostile | suspicion | `pfb_dns_proxy.py:447-448` (`serve_observer`) | The socket is bound with the process umask and only then set to 0600. | A local user sends a datagram between `bind` and `chmod`, or the umask the daemon inherits is permissive. | A forged upstream-block report is accepted, which writes a false line to the block log and bumps the Upstream counter. | Setting the umask before `bind`, or binding inside a 0700 directory, closes the window. The window is very short and the directory is `/var/unbound`. |
| 15 | supported | suspicion | `pfb_upstream_observer.py:91-94`, `pfb_dns_proxy.py:95-97` | A report that does not fit a Unix datagram is dropped without a trace. | An upstream reply with a long EDE EXTRA-TEXT or several large EDNS options; the JSON carries the data as hex, so it doubles. | The upstream block is neither logged nor counted, and nothing says so: `EMSGSIZE` is an `OSError`, which the observer treats as "proxy not listening". The proxy's own limits (8 options of 4 KiB each) accept far more than the socket carries. | Rests on memory: FreeBSD's `net.local.dgram.maxdgram` default is small (2048 on older releases). Settle by reading that sysctl on the pfSense version in use. |
| 16 | supported | suspicion | `pfb_upstream_observer.py:83-85` | The client address in the report is `query_reply.addr`. Unbound receives every query from the proxy over PROXYv2. | Any upstream block while the proxy fronts Unbound. | If pythonmod's `addr` is the transport peer and not the PROXYv2 client, every upstream block is logged against 127.0.0.1 (which the module's reply logging treats as "resolver"), not against the real client. | Rests on memory of Unbound's `comm_reply` (`remote_addr` and `client_addr` since 1.17). Settle by reading `pythonmod/interface.i` of the Unbound version pfSense ships. |
| 17 | default | likely | `pfb_dns_proxy.py:353-382`, with `pfb_unbound.py:7685-7693` | The module's `operate` runs for every query, including those Unbound answers from its cache. | Any repeated query with reply logging on. | Every answer is logged as type `reply` with the remaining TTL of the cached answer; none is logged as `cache`. The total-queries counter is fed from the MODDONE path for all of them. Inside Unbound, cache hits skip `operate` and are logged by `inplace_cb_reply_cache`. Reports that split replies from cache hits change meaning. | The shim documents that cache callbacks are not modelled; the effect on `dns_reply.log` is not stated anywhere I read. Settle by comparing a log from each mode. |
| 18 | supported | likely | `unbound_shim.py:210-225` (`_build_rrsets`) | An RRSIG that arrives before the records it covers, or without them, becomes an rrset of its own with type `RRSIG` and `count = 1`. Unbound files it under the covered type with `count = 0`. | A DO query whose answer section carries only RRSIGs for a type, or carries them first. | The module's CNAME walk and reply logger see a different rrset list than inside Unbound: `an_numrrsets` is one higher, and the first rrset's type can be `RRSIG`, which is what `get_o_type` logs. | `by_key.get((owner, covered, class))` is `None` in both cases and the code falls through to the ordinary branch keyed on `rr.rtype`. |
| 19 | default | sure | `pfb_dns_proxy.py:553-554`, `:587-588` | The "one line per burst" flags are cleared only when the count reaches zero. | A box that always has at least one TCP or DoT connection open, or at least one UDP query in flight. | After the first overload warning, later overloads are never logged again, although the message promises "until the clients drain". The operator sees one line for what may be hours of refused connections. | `if not self._clients: self.tcp_overloaded = False`; `if self.frontend.udp_inflight == 0: ...`. A threshold below the cap would re-arm it. |
| 20 | hostile | likely | `pfb_dns_proxy.py:523-546`, `:90` | One pool of 128 slots serves plain TCP and DoT together, and a slot is kept for as long as the client sends something every 30 s. | A client opens 128 connections and sends one small query on each every 29 s. | All TCP and DoT service is refused for every other client. Marked `outside area`. | `len(self._clients) >= self.max_tcp_clients` counts both listeners; there is no per-client limit and no total lifetime. |
| 21 | supported | suspicion | `pfb_dns_proxy.py:377-379`, `:465-468` | Any exception in the module or in parsing Unbound's reply writes a full traceback per query to the proxy log. | A query shape that makes the module raise each time (for example a reply from Unbound that `dnswire.parse` rejects), repeated by a client. | The log file given to `daemon -o` grows by a traceback per query; I found no rotation for it in the Python part. | `shim.log_err(traceback.format_exc())` has no rate limit, unlike the overload and malformed-report messages. Settle by finding the rotation of `/var/log/pfblockerng/dns_proxy.log` on the PHP side. |
| 22 | supported | likely | `pfb_dns_proxy.py:729-736`, `:754-757` | The module boots after the sockets are bound and before anything is served, and the signal handlers are installed only after the boot. | A box with large DNSBL lists: the boot takes many seconds. | UDP queries queue in the socket buffer and are answered after the boot, long after the clients gave up; what does not fit is lost, although the `bind` docstring says none is. A SIGTERM during the boot kills the process with the default action, so `shutdown()` and `deinit()` never run. | `boot()` is synchronous and precedes `serve_listeners`; `add_signal_handler` is the last step before `stop.wait()`. |
| 23 | latent | likely | `dnswire.py:340-344` (`_txt_rdata`) | TXT rdata is split with `shlex.split`, which is shell quoting, not DNS presentation format. | The legacy `python_control` TXT reply, whose text includes the queried name: a name containing a quote or backslash, or a message over 255 octets. | `shlex` raises `ValueError`, `set_return_msg` returns False, and the client gets SERVFAIL where Unbound would send the TXT answer. | Reached only with `python_control_legacy` on. A quote inside the text gives "No closing quotation"; `\DDD` escapes are not decoded. |
| 24 | latent | suspicion | `pfb_dns_proxy.py:204-219` (`bind`) | The TCP socket of an IPv6 address is forced to V6ONLY by `create_server`; the UDP socket keeps the system default. | `--listen ::` together with `--listen 0.0.0.0` on a system where the default is dual-stack (Linux). | The IPv6 wildcard UDP bind fails with "Address already in use", so the whole `::` listener is skipped with a warning. On FreeBSD the default is V6ONLY and both bind. The PHP side never passes a wildcard. | Setting `IPV6_V6ONLY` on the UDP socket makes both the same. |
| 25 | latent | suspicion | `unbound_shim.py:247-256` (`DnsMsg.from_message`), `pfb_dns_proxy.py:365-369` | The module is shown the question of Unbound's reply without checking that it is the question that was asked, and over TCP the reply ID is not checked either. | Unbound (or whatever answers on the upstream port) returns a reply for another name on the reused TCP connection. | The module evaluates and logs one name while the client receives bytes for another; the relayed reply carries a foreign ID. | UDP checks the ID in `_ReplyCatcher`; TCP reads "the next frame". A timeout closes the connection, so I found no way to desynchronise it with a well-behaved Unbound. |

## 2. The walk

### `pfb_dns_proxy.py`

- `ensure_stderr_sink`, `boot`, `shutdown` (104-135): read with `shim.install` and the module's `init_standard`
  thread creation (all daemon threads, so a failed boot cannot hang exit). The failure path restores `sys.stderr`
  and uninstalls the shim. `install()` itself is outside the `try` (candidate 13). Boot ordering against serving:
  candidate 22. Sound otherwise.
- `lookup_user`, `drop_privileges` (142-157): order is groups, gid, uid, which is right; a refused step raises
  `DropError` before the module boots. Supplementary groups: candidate 10. A failure after `setgroups` leaves the
  process as root with no groups, but it exits, so nothing observes that.
- `_unmapped`, `proxy_endpoints` (163-176): scope ids removed, v4-mapped unmapped, mixed families replaced by the
  unspecified address so `proxyv2.header` cannot raise. Sound.
- `parse_hostport` (179-183): bracketed IPv6 works; an unbracketed IPv6 with a port is ambiguous but parses.
  Sound for what the rc script passes.
- `Listener`, `bind`, `bind_all` (189-239): partial failure closes what was opened. Candidates 11, 12 and 24.
- `_edns_for`, `_error`, `_answer` (245-260): `_answer` takes only AA from the module's flags and drops any rcode in
  them; I found no path that reaches `_answer` with an rcode in the flags. Size: candidate 3. An OPT with a version
  other than 0 is answered as version 0 when the proxy answers itself (not filed separately: no BADVERS, minor).
- `_is_u16`, `_upstream_report` (263-291): every key and type is checked, `bool` excluded, sizes capped, bad hex and
  bad addresses are `ValueError`. `bytes.fromhex` accepts spaces, which is harmless. Sound.
- `Frontend.resolve` (327-382): header checks before parsing; QR set is dropped; FORMERR paths are header-only.
  Non-zero opcode: candidate 6. Module path: the relay test (`return_msg is unchanged and return_rcode ==
  base_rcode`) is right for the block, NXDOMAIN-block and pass-through cases I traced against `operate`. Every
  exception becomes SERVFAIL (candidate 21 for its cost). Per-query `operate` on cached answers: candidate 17.
- `Frontend._chase_cname` (384-404): candidates 1, 2 and 3. A second restart request becomes SERVFAIL, as the
  comment says.
- `Frontend._send` (406-418): the callback kind and rcode match what the module's callbacks read; the "reply"
  callback is filtered by the module (`reply-x`), so there is no double log line. Sound.
- `relay_upstream_response`, `serve_observer`, `_ObserverServer` (420-456, 591-596): a non-socket at the path is
  left alone, a stale socket is replaced, failure closes the socket. Candidates 14, 15 and 16.
- `spawn`, `_task_done` (460-468): a failed task is logged, a cancelled one is not. Sound.
- `serve_listeners`, `stop` (470-503): `stop()` closes servers, clients and the observer socket and cancels UDP
  tasks. TCP handler tasks are not in `_tasks`; I traced that they cannot run module code after `shutdown()`
  because nothing awaits between `stop()` returning and `asyncio.run` cancelling them. Sound.
- `_turn_away`, `_tcp_client` (505-554): the cap is checked before TLS; `TimeoutError` is an `OSError` on 3.11, so
  the handshake, read and drain timeouts all end the connection quietly; a zero-length frame is ignored.
  Candidates 3 (frame over 65535), 19 and 20. `assumed`: that `StreamWriter.start_tls` raises only `OSError`
  subclasses when the peer has already gone.
- `_UdpServer` (557-588): the in-flight counter is decremented in `finally` on every path including cancel.
  Candidate 19.
- `_ReplyCatcher`, `_forward_udp` (599-629): the ID is matched, a second datagram is ignored, an ICMP error ends the
  wait at once, the transport is always closed. Sound.
- `_TcpUpstream` (632-664): candidates 4, 5 and 25.
- `parse_args`, `_dot_setup`, `serve`, `main` (670-771): candidates 7, 8, 9, 12 and 22. A failed
  `serve_listeners` leaves unserved listener sockets open, but the process exits.

### `dnswire.py`

- `_label_text`, `labels_to_text`, `name_to_labels`, `encode_name`, `name_from_rdata` (131-195): I checked the
  round trip for dots, backslashes, a backslash followed by digits, bytes above 0x7E and the 63 and 255 limits.
  Sound.
- `_read_labels` (198-236): pointers must go strictly backwards, hops capped, expanded length capped at 255. Sound.
- `_expand_rdata`, `parse` (242-293): counts are checked against the packet size before the loops, rdata bounds
  checked, trailing bytes ignored. Sound.
- `encode` (299-334): compression is case-insensitive against earlier owner names, offsets above 0x3FFF are not
  recorded, the root name encodes as one zero. No size limit (candidate 3).
- `_txt_rdata`, `_soa_rdata`, `rr_from_text` (340-380): candidate 23. `ttl.isdigit()` admits characters `int()`
  rejects, but that is still a `ValueError`. Sound otherwise.

### `unbound_shim.py`

- Logging and registrars (78-107), cache stubs (110-115): `storeQueryInCache` always returns True, which is what
  sends the module to `MODULE_RESTART_NEXT`. Sound.
- `RRSets`, `reply_info`, `query_info` (145-189): out-of-range index reads as None; `qname_list` raises on
  non-UTF-8 labels and the module's `get_tld` catches that. Sound.
- `_build_rrsets` (196-227): candidate 18. Grouping is per section, which matches how the module indexes.
- `DnsMsg`, `DnsMsg.from_message` (230-256): candidate 25.
- `DNSMessage.set_return_msg` (259-285): bad text is False, as the module expects. `rr_data` has the 2-octet
  length prefix the module's `convert_*` functions skip. Sound.
- `module_qstate`, `ExtState`, `fire_*` (291-367): a state the module never set reads as 0 and becomes SERVFAIL.
  Sound.
- `install`, `uninstall` (437-481): candidate 13. Restore of builtins, `sys.modules` and `sys.path` is otherwise
  complete; the working directory is deliberately left.

### `pfb_upstream_observer.py`, `pfsense_dot.py`, `proxyv2.py`

- Observer `init_standard`, `deinit`, `operate`, `relay_upstream_response`: Unbound always starts, a send never
  blocks. Candidates 15 and 16.
- `pfsense_dot._decode`, `_ca_chain`, `read_settings`, `server_context`: candidates 7, 8 and 9. A missing CA or a
  `caref` loop ends the chain silently, so the served chain can be incomplete with no message (not filed
  separately: documented in the docstring). `assumed`: an exception raised in the password callback propagates
  out of `load_cert_chain` as `DotConfigError`.
- `proxyv2.header`: length and family fields are right for both families. Sound.

### Other side read

- `pfb_unbound.py`: `operate`, `safesearch_cname_redirect` and helpers, `get_details_reply`, the inplace
  callbacks, `inplace_cb_query_response`, `deinit`, the `get_*` and `convert_*` helpers.
- `pfblockerng.inc`: `pfb_dns_proxy_service` (the rc script and its arguments), `pfb_dns_proxy_listen`, the
  custom-options block.

### Unexamined

- `tests/dns_proxy/`: I read only `conftest.py` and `hang_guard.py`. The other 17 files (about 5,200 lines) are
  unexamined for my area.

## 3. Outside my area, and not checked

Outside my area:
- The proxy answers from the event loop while the module's reload thread rebuilds lists; a long rebuild may stall
  every query. No mechanism traced.

Not checked:
- 17 of the 19 test files (see above).
- Nothing was run, so no candidate is reproduced.
- Unbound's pythonmod source (candidate 16) and FreeBSD socket limits (candidate 15): both rest on memory.
- Whether the PHP side restarts the proxy on a certificate change (candidate 9) or rotates the proxy log
  (candidate 21).
- `init_standard` of `pfb_unbound.py` beyond its thread creation.
