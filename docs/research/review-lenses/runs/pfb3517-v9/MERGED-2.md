# Merged findings, review run 2 (pfBlockerNG#3517, Python part, head `8ce115ea`)

Paths: `P/` = `src/usr/local/pkg/pfblockerng/dns_proxy/`, `T/` = `tests/dns_proxy/`, `proxy` = `P/pfb_dns_proxy.py`,
`shim` = `P/unbound_shim.py`, `module` = `src/usr/local/pkg/pfblockerng/pfb_unbound.py`,
`inc` = `src/usr/local/pkg/pfblockerng/pfblockerng.inc`.
Nothing is judged or dropped here; confidence and reach are the reporters' own. The closing row of `tests-ui`
(candidate 20) holds 19 separate one-line items; they are counted as raw candidates `20a` to `20s` in the order
of the report.

## A. Behaviour against Unbound (semantics the proxy changes)

### R2-1 Module decides before Unbound's local data and cache
- `proxy:353-358`; `module:7407-7669`
- Wrong: the module decides at `MODULE_EVENT_NEW` for every query, before Unbound is asked. Inside Unbound,
  local-zone / local-data answers (host overrides, DHCP registrations, local domain) and cache hits are answered
  before the python module's `operate()` runs.
- Scenario: a host override or local-domain name that also matches DNSBL, a regex, the TLD allow-list (a local
  TLD not on it) or an IDN rule is queried.
- Consequence: the name resolved from local data before; behind the proxy it is sinkholed or NXDOMAINed. Local
  names can stop resolving when the proxy is switched on. Settle: host override for a name on a feed, compare
  with and without the proxy.
- Sources: runtime:1
- Cleanup: no

### R2-2 `reply_cache` / `reply_local` callbacks never fire; every answer is logged as `reply`
- `proxy:321-382`, `proxy:406-418`; `shim:74-75`, `shim:110-115`, `shim:346-355`; `module:3849-3874`
- Wrong: every query runs `operate()` NEW, a forward, `operate()` MODDONE and the `reply` callback. Inside
  Unbound a cache hit fires `inplace_cb_reply_cache` (`cache`) and a local answer fires `reply_local`; both are
  registered in the shim and never fired. The shim docstring admits it; the consequence for logs and counters is
  not handled.
- Scenario: any repeated query, or any query answered from local data.
- Consequence: `dns_reply.log` never shows `cache` or `local` rows; reports and widgets that split by type show
  everything as `reply`; the TTL column is the relayed remaining TTL, not the module's cache arithmetic; a reply
  can be logged twice per query (MODDONE's `get_details_reply("reply")` plus the `reply` callback); the resolver
  total counter counts cache hits differently than before.
- Sources: runtime:2, boundaries:B2
- Cleanup: no

### R2-3 Unbound error replies reach the module with a non-empty `return_msg`: SERVFAIL logged and counted twice
- `proxy:365-372`, `proxy:406-413`; `module:7691-7695`, `3489-3525`, `3877-3888`
- Wrong: for SERVFAIL/REFUSED from Unbound the proxy gives the module a non-empty `qstate.return_msg` plus the
  error in `return_rcode`. Inside Unbound the iterator leaves `return_msg` empty on such errors.
- Scenario: module defers, Unbound answers SERVFAIL. MODDONE takes the `return_msg` branch and logs a `reply`
  line with the client address and counts it; `_send` then fires `reply_servfail`, which logs and counts again.
- Consequence: each Unbound SERVFAIL is written twice to `dns_reply.log` and counted twice in the Resolver
  total-queries counter; inside Unbound the MODDONE line carries `127.0.0.1`/`resolver` and is not counted.
  Rests on memory of `iterator.c`.
- Sources: boundaries:B1
- Cleanup: no

### R2-4 Module answers bypass Unbound's access control
- `proxy:353-382`, `proxy:406-418`
- Wrong: module decisions are answered by the proxy without Unbound's ACL ever seeing the client; `forward()` is
  reached only on `MODULE_WAIT_MODULE`.
- Scenario: a client Unbound's ACL refuses or drops queries a blocked, SafeSearch or noAAAA name on any
  `--listen` address.
- Consequence: full answer (sinkhole, SafeSearch address, NODATA) where Unbound would send REFUSED or nothing.
  Feed contents can be probed from outside the ACL; a spoofed-source UDP query gets an answer sent to the victim.
- Sources: runtime:3
- Cleanup: no

### R2-5 `qname_str` uses RFC 1035 escapes where Unbound's `dname_str` prints `?`
- `shim:168-176`; `P/dnswire.py:131-144`; `module:2662-2673`, `6286`
- Wrong: the shim builds `qname_str` as escaped presentation text (`\.`, `\\`, `\DDD`, printable bytes as is).
  Unbound's `dname_str` prints only alphanumerics, `-`, `_`, `*` and replaces every other byte with `?`.
- Scenario: a query whose labels hold bytes outside that set (`/`, `@`, space, bytes above 0x7F, a dot inside a
  label, for example labels `x.blocked` + `com`).
- Consequence: the module sees a different string than inside Unbound: matching, memo keys (`decisionDB`) and
  log lines differ; the dot-split suffix walk sees `blocked.com` and sinkholes a name that is not under it. No
  bypass found. Rests on memory of `util/data/dname.c`.
- Sources: runtime:24, boundaries:B15
- Cleanup: no

### R2-6 `type_str` knows 21 types; all others print as `TYPEnn`
- `P/dnswire.py:35-57`, `85-86`; used by `shim:185`, `shim:219`; `module:2720-2743`
- Wrong: Unbound's `qtype_str` / `rk.type_str` give the mnemonic for every type sldns knows. The shim says
  "Behaviour mirrors Unbound"; the PR body says the module runs unchanged.
- Scenario: a client asks for NAPTR, CAA, TLSA, SSHFP, HINFO, SPF, URI, NULL and so on.
- Consequence: DNS-reply and DNSBL rows show `TYPE35` in proxy mode where the same query shows `NAPTR` inside
  Unbound; reports, filters and saved searches keyed on the type column split in two.
  `T/test_unbound_shim.py:200` pins only `TYPE65280`.
- Sources: intent:4
- Cleanup: no

### R2-7 EDNS version is not checked; duplicate OPT accepted
- `proxy:245-260`; `P/dnswire.py:123-125`
- Wrong: `_edns_for` echoes an OPT for any query OPT. RFC 6891 wants BADVERS for version > 0.
- Scenario: a query with EDNS version 1 for a blocked name.
- Consequence: NOERROR with a version 0 OPT where Unbound answers BADVERS.
- Sources: boundaries:B14
- Cleanup: no

### R2-8 Proxy-built replies are never fitted to the client's UDP size and never set TC
- `proxy:256-260`, `proxy:384-404`, `proxy:584`; `P/dnswire.py:299-334`
- Wrong: a reply the proxy encodes itself goes out over UDP at whatever size it has. The client's EDNS UDP size
  (or 512 without EDNS) is never read, TC is never set, `_edns_for` always advertises 1232. The relay path is
  safe (Unbound sized it); the re-encoded paths (SafeSearch chase, any MODDONE change of `return_msg`) are not.
- Scenario: SafeSearch chase over UDP whose target has many records (or DO set, with RRSIGs), from a client
  with a small or no EDNS buffer.
- Consequence: an oversized UDP reply without TC; strict stubs and middleboxes drop it and the client never
  learns to retry over TCP. With a spoofed source it amplifies beyond what Unbound would send. runtime:27 adds
  the BADVERS case (see R2-7); tests-ui:19 adds the ignored TC bit of Unbound's chase reply (see R2-10).
- Sources: runtime:27, limits:L8, boundaries:B13, tests-ui:19
- Cleanup: no

### R2-9 A re-encoded reply above 65,535 bytes raises `struct.error` in the TCP handler
- `proxy:545`; `P/dnswire.py:1-6`, `242-261`
- Wrong: the codec expands compressed names in rdata and compresses only owner names, so a re-encoded reply can
  exceed 65,535 bytes. `struct.pack("!H", len(reply))` raises `struct.error`; `_tcp_client` catches `OSError`
  only.
- Scenario: TCP client, chase or module-changed reply built from an Unbound reply near 64 KiB with many NS, MX,
  CNAME or SOA records.
- Consequence: the handler dies with an unhandled exception: connection closed without a reply, traceback to
  the replaced `sys.stderr`.
- Sources: limits:L9
- Cleanup: no

### R2-10 SafeSearch chase ignores the rcode and TC bit of Unbound's reply
- `proxy:384-404` (line 401 reads `.answers` only)
- Wrong: the chase keeps only the answer records.
- Scenario: the chase reply is truncated over UDP (TC set, empty answer) or is SERVFAIL.
- Consequence: treated as "no address": the module answers with the baked address or, with none for that type,
  the client gets NOERROR with the bare planted CNAME where the truth was a failure.
- Sources: runtime:28
- Cleanup: no

### R2-11 Block answer is always class IN while the client's question is echoed as sent
- `proxy:353-355`; `module:7632-7647`
- Wrong: `rr_from_text` accepts only IN; `_answer` uses `query.questions`.
- Scenario: a CH or other non-IN query for a blocked name.
- Consequence: reply whose answer class differs from the question class.
- Sources: runtime:29
- Cleanup: no

### R2-12 TXT rdata text goes through `shlex.split`; a quote in the text is a `ValueError`
- `P/dnswire.py:340-344`; `module:7500-7503`
- Wrong: a quote or apostrophe inside TXT text fails to parse.
- Scenario: legacy `python_control` enabled; a control query name containing `"` or `'` is echoed into the TXT
  message.
- Consequence: `set_return_msg` returns False; the client gets SERVFAIL instead of the "not authorized" TXT. Off
  by default, loopback only.
- Sources: boundaries:B16
- Cleanup: no

### R2-13 5 s upstream timeout answers SERVFAIL where Unbound would still have answered
- `proxy:678`, `625-627`, `348-351`, `360-363`, `411-413`
- Wrong: the proxy gives Unbound 5 s, then answers SERVFAIL, closes the socket and fires the module's
  `reply_servfail` callback. Unbound can take longer for a hard name and would have answered.
- Scenario: a name whose authorities are slow; Unbound answers after 8 s.
- Consequence: SERVFAIL at 5 s where the client used to get the answer; the module logs and counts a SERVFAIL
  Unbound never produced; Unbound's late reply meets a closed port. Timing rests on memory of Unbound.
- Sources: limits:L6
- Cleanup: no

### R2-14 One TCP/DoT connection is served one query at a time (no pipelining)
- `proxy:537-546`, `proxy:642-659`
- Wrong: the next frame is read only after the previous reply is written. Unbound answers pipelined TCP/DoT
  queries out of order (RFC 7766 section 6.2.1.1).
- Scenario: a DoT stub (Android Private DNS) sends several queries on one TLS connection; one needs a slow
  resolution or hits the 5 s timeout.
- Consequence: all later queries on that connection wait behind it; multi-second DNS stalls on the device.
- Sources: boundaries:B3
- Cleanup: no

### R2-15 128 proxy TCP clients against Unbound's `incoming-num-tcp` (default 10)
- `proxy:90`, `531`, `642-659`; `inc:12488-12495`
- Wrong: each TCP/DoT client holds one Unbound TCP connection; the clause PHP writes does not raise
  `incoming-num-tcp`.
- Scenario: more than 10 TCP/DoT clients with an open upstream connection at once.
- Consequence: the 11th client's query waits in Unbound's accept backlog, times out after `--timeout` and gets
  SERVFAIL, while the proxy's own cap and log say nothing. Default of 10 is from memory.
- Sources: boundaries:B4
- Cleanup: no

### R2-16 DoT reaches Unbound as plain TCP: TLS-only behaviour (padding) is lost
- `proxy:515-552`, `642-654`
- Wrong: DoT queries reach Unbound as plain TCP behind PROXYv2.
- Scenario: a DoT client sends the EDNS padding option.
- Consequence: replies are no longer padded (`pad-responses` applies only on TLS transports), so DoT reply
  sizes leak; anything Unbound keys on transport or listening interface (interface tags and views, `tls-`
  logging) sees loopback TCP. From memory of `unbound.conf(5)`.
- Sources: boundaries:B6
- Cleanup: no

### R2-17 `--no-module` relays Unbound's reply unparsed
- `proxy:347-352`
- Wrong: in `--no-module` mode the upstream reply is relayed as is.
- Scenario: upstream TCP frame of length 0, or garbage.
- Consequence: the client is sent it as is (a zero-length TCP frame); module mode turns the same input into
  SERVFAIL. The mode is unreached today (see R2-64).
- Sources: runtime:30
- Cleanup: no

### R2-18 Non-QUERY opcode with a silent Unbound: no reply at all, against the documented "silence is a SERVFAIL"
- `proxy:337-338`; docstring `proxy:26-28`
- Wrong: `if (flags >> 11) & 0xF: return await forward(wire)` returns `None` on silence in both modes, so
  `resolve()` returns `None`. Lines 348-351 and 360-363 turn `None` into SERVFAIL plus a warning; this path does
  neither. The header docstring states the SERVFAIL contract without the exception.
- Scenario: NOTIFY, UPDATE or STATUS query while Unbound is down, slow or silent.
- Consequence: the client gets no reply and nothing is logged; on TCP the connection stays open with no answer.
  `T/test_frontend_e2e.py:192` covers only the answered case.
- Sources: runtime:4, intent:19
- Cleanup: no

## B. Limits, load and hostile parties

### R2-19 UDP in-flight cap is global: one source can take all 512 slots
- `proxy:565-573`, `:89`, `:613-629`
- Wrong: one global counter, no per-source bound; a slot is held for the whole upstream wait (5 s, up to 10 s
  through a chase). Unbound replaces old slow queries under pressure (jostle); the proxy has no such policy.
- Scenario: one host sends about 103 queries per second for names Unbound answers slowly or never.
- Consequence: every other client's UDP queries are dropped silently (no SERVFAIL) for as long as the flood
  lasts; with spoofed sources the sender cannot be identified.
- Sources: limits:L1
- Cleanup: no

### R2-20 TCP cap is global, shared by plain TCP and DoT, with no lifetime bound
- `proxy:523-525`, `537-546`, `:90`
- Wrong: 128 slots, not bounded per source; a connection keeps its slot as long as it sends 2 bytes within each
  30 s; no total lifetime, no shorter timeout under pressure (Unbound shortens the idle timeout when slots run
  low).
- Scenario: one host opens 128 TCP connections to port 53 and sends one query (or one length prefix and slow
  body bytes) every 29 s.
- Consequence: all TCP and all DoT clients are closed at accept; clients with a truncated UDP answer cannot
  retry over TCP; a plain-TCP flood from an unprivileged LAN host takes DoT down too.
- Sources: limits:L2
- Cleanup: no

### R2-21 TCP frames that get no answer keep the connection; no per-connection query limit
- `proxy:334-338`, `537-546`
- Wrong: a dropped frame (shorter than 12 bytes, or a response) gets no answer and the connection stays open; a
  zero-length frame is accepted; any non-QUERY opcode is forwarded unparsed and costs an upstream round trip.
- Scenario: a client streams zero-length frames or non-QUERY packets on one connection.
- Consequence: CPU on the single thread and one upstream exchange per packet, on one slot, for as long as the
  client likes; Unbound would close such a connection. Adds to R2-19, R2-20, R2-22.
- Sources: limits:L20
- Cleanup: no

### R2-22 One event-loop thread: a slow synchronous `module.operate()` stalls every client
- `proxy:321-325`, `:358`, `:372`, `:420-431`; `module:5329-5345`, `3396-3407`
- Wrong: `module.operate()` is synchronous on the only thread. The module states a regex match cannot be
  interrupted, and its fallback log writer sleeps 0.25 s up to 4 times.
- Scenario: a user regex with catastrophic backtracking and a query name built for it; or the module's direct
  log path hitting an unwritable log.
- Consequence: all DNS for all clients stops for the duration; timeouts expiring during the stall turn
  in-flight queries into SERVFAIL. Inside Unbound, socket handling and cache answers continue.
- Sources: limits:L5
- Cleanup: no

### R2-23 Per-query failure logging is unbounded; no rotation found for `dns_proxy.log`
- `proxy:350`, `:362`, `:378`, `:468`; `shim:78-80`; `inc:4061`
- Wrong: one `no reply from Unbound` line per query, one full traceback per query whose upstream reply does not
  parse or whose module call raises, one line per failed UDP task; none rate-limited (the overload warnings are
  once per burst). The log is `daemon -o /var/log/pfblockerng/dns_proxy.log`; no rotation or size cap found
  under `src/`.
- Scenario: Unbound is down, restarting (every apply) or slow while clients keep querying; or a client floods
  names Unbound cannot answer within 5 s (about 100 lines per second at the UDP cap).
- Consequence: the log grows without bound (roughly 0.5 GB per day at the cap) on `/var/log`, often small or a
  RAM disk; a full log volume breaks the other pfBlockerNG logs and services.
- Sources: runtime:5, limits:L4
- Cleanup: no

### R2-24 Overload warning re-arms only at full idle, not per burst
- `proxy:48-49` (docstring), `505-513`, `553-554`, `567-571`, `586-588`
- Wrong: `tcp_overloaded` is cleared only when `_clients` is empty, `udp_overloaded` only when `udp_inflight`
  reaches exactly 0. The docstring says "one log line per burst".
- Scenario: one long-lived TCP/DoT client (or steady UDP load) stays; the cap is hit, drains to 1, is hit again.
- Consequence: only the first overload ever is logged; later bursts close connections or drop queries silently
  and the operator believes it stopped. `T/test_connection_limits.py:221` and `T/test_hostile.py:146` cover only
  a full drain.
- Sources: runtime:6, limits:L3, intent:5
- Cleanup: no

### R2-25 A timeout on a reused upstream TCP connection is retried on a fresh one
- `proxy:642-659` (`_TcpUpstream.__call__`)
- Wrong: the comment says only "a connection Unbound closed while idle gets one fresh try"; `except (OSError,
  IncompleteReadError, TimeoutError)` then `if not reused: return None` does not tell a timeout from a closed
  connection.
- Scenario: second or later query on one TCP/DoT connection; Unbound is slow for that name.
- Consequence: the query is sent to Unbound twice; the client waits 2 x `--timeout` (10 s, up to 20 s with a
  chase) before SERVFAIL, the TCP slot is held that long. limits:L7 also notes the untimed `drain()` (R2-26).
- Sources: runtime:7, limits:L7, boundaries:B18
- Cleanup: no

### R2-26 `drain()` on the upstream connection has no timeout
- `proxy:652`
- Wrong: every other await on that path has a timeout.
- Scenario: upstream stops reading (Unbound stalled or SIGSTOPped, a non-Unbound `--upstream`) and the query is
  larger than the transport's high-water mark (a 64 KiB TCP query).
- Consequence: the client handler waits for ever and holds one of the 128 slots; the 30 s idle timeout does not
  apply inside `resolve()`.
- Sources: runtime:8
- Cleanup: no

### R2-27 "No UDP datagram is lost while the module boots" holds only up to the socket buffer
- `proxy:204-208` (docstring), `204-227`, `729-744`
- Wrong: the receive buffer is finite (about 42 KiB on FreeBSD by default, from memory) and the boot can outlast
  every client's retry budget.
- Scenario: proxy (re)start on each list update; `init_standard()` runs for many seconds (20 s on a large list
  set) before `serve_listeners()`.
- Consequence: queries beyond the buffer are lost; the rest are answered after clients gave up: wasted upstream
  work and a burst of stale replies (up to 512 at once) right after start. TCP connections queue in the backlog
  of 100 the same way.
- Sources: limits:L10, boundaries:B12
- Cleanup: no

### R2-28 Unbound trusts PROXYv2 from any local process on loopback 5353; plain DNS on 5354
- `inc:12488-12490` (other side of `P/proxyv2.py`)
- Wrong: both ports are open to every local process.
- Scenario: a local process connects to 127.0.0.1:5353 with a header naming any client address, or queries 5354.
- Consequence: answers with no DNSBL filtering, under any client identity Unbound's ACL or views know; its
  queries are logged against another client. Outside the Python scope (PHP clause); loopback only.
- Sources: limits:L16
- Cleanup: no

### R2-29 Without `--user`, root imports code from a directory the Unbound user can write
- `shim:448-449`; `proxy:734-736`, `:19`
- Wrong: `install()` puts the module directory first on `sys.path` and imports from it; without `--user`
  ("default: keep it") root imports code a less privileged user can replace, and later lazy imports resolve
  there first.
- Scenario: the proxy is started without `--user`.
- Consequence: the Unbound user can run code as root. The rc script always passes `--user unbound`.
- Sources: limits:L17
- Cleanup: no

## C. Observer socket and upstream-block reports

### R2-30 Observer report can exceed the Unix datagram limit and is then lost silently
- `P/pfb_upstream_observer.py:80-99`; `proxy:95-97`, `275-287`
- Wrong: one report is one unbounded JSON Unix datagram; the proxy accepts up to 8 options of 4 KiB each, but
  the platform limit (`net.local.dgram.maxdgram`, 2048 on older FreeBSD, from memory) is never compared. Every
  `OSError` is swallowed as "proxy not listening". The proxy's caps assume UDP, but forwarders also answer over
  TCP or DoT.
- Scenario: a forwarder blocks a name with long EDE extra text, more than 8 options, or a long escaped name.
- Consequence: the report is dropped (EMSGSIZE in the observer, or rejected in the proxy) with no log line after
  the first; the upstream block is not logged or counted, the one thing the observer exists for.
  `T/test_upstream_observer.py:287` tests the proxy's caps, not the platform limit.
- Sources: runtime:22, limits:L11
- Cleanup: no

### R2-31 Reports are lost silently when the proxy's receive queue is full
- `P/pfb_upstream_observer.py:80-94`; `proxy:433-456`, `595-596`
- Wrong: the observer sends one datagram per upstream response (not only per block) to a socket with the OS
  default receive space (small on FreeBSD 13.x, from memory); a full socket is a swallowed `OSError`. The proxy
  reads one datagram per loop iteration and runs the module callback on the thread that serves all queries.
- Scenario: busy forwarding Resolver; the event loop is busy (module evaluation, list reload, any stall).
- Consequence: upstream blocks during the busy period are missing from `dnsbl.log` and the Upstream counter;
  nothing counts or reports the loss.
- Sources: limits:L12, boundaries:B5
- Cleanup: no

### R2-32 Reported client may be the socket peer (127.0.0.1) instead of the PROXYv2 client
- `P/pfb_upstream_observer.py:83-86`; `proxy:279-289`; `module:3903-3915`
- Wrong: the report's client is `reply_list.query_reply.addr` as pythonmod exposes it; whether that is the
  proxied client or the connection peer depends on the Unbound version. Only the first waiting client is
  reported, none for a query without a client.
- Scenario: forwarding mode, a LAN client asks a name the forwarder blocks.
- Consequence: the upstream-block log line names the wrong client (loopback, or one of several). Settle: read
  `pythonmod/interface.i` (`client_addr` versus `remote_addr`) for the shipped version. (The boundaries walk
  states it read 1.19.3 `interface.i` and found `addr` renamed from `client_addr`; no candidate filed there.)
- Sources: runtime:23, limits:L13
- Cleanup: no

### R2-33 Observer socket is bound at the umask's mode and only then `chmod`ed; reports are not tied to a query
- `proxy:445-456`
- Wrong: between `bind` and `chmod` the mode is `0777 & ~umask`. Reports are not tied to any forwarded query, so
  whoever can write the socket (also any process running as the Unbound user) can forge them.
- Scenario: the proxy starts with a permissive umask (inherited from whatever ran the rc script); a local
  process sends in the window.
- Consequence: forged upstream-block entries in the DNSBL log and report for a chosen client and name; Upstream
  counter inflation. A `umask` around `bind` would close the window.
- Sources: runtime:31, limits:L14
- Cleanup: no

### R2-34 Observer socket unlinked by path without checking it is this process's own
- `proxy:437-444`, `494-499`
- Wrong: `serve_observer` unlinks any socket at the path, also a live one of another proxy; `stop()` unlinks
  whatever is at the path, also a successor's.
- Scenario: a second proxy instance starts while the first serves (manual start, or a different listen set), or
  an old instance finishes its stop after the new one bound (KILL of the supervisor only).
- Consequence: the other instance's observer socket is removed; upstream-block detection is off with no log
  line until the next restart. The rc script waits for the old process, so the default path does not do this.
- Sources: runtime:21, limits:L15
- Cleanup: no

### R2-35 "0600, only its owner (the Unbound user) can report" holds only with `--user unbound`
- `proxy:433-436`; `P/pfb_upstream_observer.py:19-21`
- Wrong: the default is "keep it" (root).
- Scenario: the documented example invocation (docstring lines 6-7, no `--user`), or any launcher that omits it.
- Consequence: the socket is root-owned 0600; the observer (user `unbound`) gets `EACCES`, swallowed as "the
  proxy is not listening"; upstream-block logging is silently off. The shipped rc line passes `--user unbound`.
- Sources: intent:24
- Cleanup: no

## D. Start-up, shutdown, privileges, configuration

### R2-36 TLS context and DoT port are copied from `config.xml` once at start; nothing refreshes them
- `proxy:724`, `696-704`; `P/pfsense_dot.py:62-114`; `inc:4040`, `4131-4144`
- Wrong: `pfb_dns_proxy_ensure_running()` restarts the proxy only when the rc script text changed; the
  certificate and `tlsport` are not in that text.
- Scenario: the Resolver's certificate is renewed (ACME) or replaced, or `tlsport` is changed, while the proxy
  runs.
- Consequence: DoT keeps serving the old certificate (until it expires and clients fail validation) and the old
  port until something else restarts the proxy.
- Sources: runtime:9
- Cleanup: no

### R2-37 `_dot_setup` catches only `DotConfigError`; an `OSError` in `server_context` kills the proxy
- `proxy:696-704`; `P/pfsense_dot.py:102-113`
- Wrong: `server_context` can raise plain `OSError` from `tempfile.TemporaryDirectory`, `os.open` or `write`;
  only `load_cert_chain` is wrapped.
- Scenario: `--dot` with `/tmp` full or not writable.
- Consequence: the exception leaves `serve()` before anything is bound; traceback, and `daemon -r -R 5`
  relaunches every 5 s: plain DNS is down for the LAN, which the docstring says DoT problems must never cause.
- Sources: runtime:10
- Cleanup: no

### R2-38 DoT private key file can stay on disk when TERM arrives during start-up
- `P/pfsense_dot.py:102-113`; `proxy:754-757`
- Wrong: the key is written to a temp file before `load_cert_chain`; signal handlers are installed only once
  serving starts, so a TERM during start-up kills by default action and skips the directory cleanup.
- Scenario: the rc stop arrives while the context is being built (a window of milliseconds).
- Consequence: the private key stays in `/tmp/pfb-dot-*/key.pem` (0600 in a 0700 root directory) until removed.
- Sources: limits:L18
- Cleanup: no

### R2-39 SIGTERM/SIGINT handlers are installed only after boot and listeners
- `proxy:736`, `754-757`, `114-127`
- Wrong: before that the default action applies.
- Scenario: a stop or restart arrives while `boot()` is still building the DNSBL snapshot (large feeds; an apply
  can restart twice in a row).
- Consequence: the process dies inside `init_standard()` with no `deinit`: worker threads, the status ledger and
  DB writes are cut off wherever they were (partly written markers or databases possible). Not traced into
  `init_standard()`.
- Sources: runtime:19, limits:L19
- Cleanup: no

### R2-40 Shutdown can need up to 30 s of thread joins against a 5 s KILL grace
- `proxy:754-762`, `130-135`; `module:3948-4030`; `inc:4086-4091`
- Wrong: shutdown runs `frontend.stop()`, then the module's `deinit`, which joins up to six threads with 5 s
  each; the rc script sends KILL 5 s after TERM.
- Scenario: stop or restart while a module thread is slow to stop (reload watcher mid-rebuild, DB worker
  mid-write).
- Consequence: the proxy is killed inside `deinit`: queued DB counter writes and log records are lost, the
  observer socket file stays; the log says "ignored TERM for 5 s".
- Sources: runtime:18
- Cleanup: no

### R2-41 `stop()` awaits UDP tasks only; TCP/DoT handler tasks are not tracked
- `proxy:487-503`, `515-554`
- Wrong: TCP writers are closed and nothing waits for the handlers.
- Scenario: SIGTERM while a TCP client's query is waiting on Unbound.
- Consequence: the handler is cancelled by `asyncio.run` teardown after `shutdown(module)`; the client gets a
  closed connection without a reply. No module call after `deinit`, so the cost is the lost reply.
- Sources: runtime:20
- Cleanup: no

### R2-42 Module boot failure is an uncaught exception: traceback and 5 s relaunch loop, no forward-only fallback
- `proxy:736`, `765-771`
- Wrong: a module that cannot boot (missing ini, `init_standard()` false, import error) is not caught by
  `main()`; there is no forward-only fallback although `--no-module` exists.
- Scenario: a broken list build or a missing file in `/var/unbound`.
- Consequence: LAN DNS is down until someone fixes the module; a traceback every 5 s, each attempt binding and
  releasing port 53. Inside Unbound the same failure also stops Unbound, so this may be intended.
- Sources: runtime:32
- Cleanup: no

### R2-43 Docstring and PR body: "exits 1 only when no address binds" is false
- `proxy:38-39`; PR body "the proxy exits only when no plain address binds"
- Wrong: it also exits 1 on an unknown user or a refused drop (`main`, 768-770) and exits non-zero with a
  traceback when `boot()` raises (line 122).
- Scenario: `/var/unbound/pfb_unbound.py` not staged yet, or the ini unreadable by `unbound`, at service start.
- Consequence: `daemon -r -R 5` relaunches every 5 s with all client DNS down; the universal "only" hides that
  failure mode from an operator reading the header.
- Sources: intent:18
- Cleanup: no

### R2-44 `setgroups([])` empties supplementary groups; docstring says they are set to the user's
- `proxy:149-157`; docstring `proxy:21-22`
- Wrong: `os.initgroups` is not used. Also "root to root changes nothing" is untrue: root loses its
  supplementary groups.
- Scenario: `--user unbound` where the account has, or later gets, a supplementary group that grants access to
  a file the module reads or writes.
- Consequence: the proxy has fewer rights than Unbound running as the same user; the failure shows up later
  inside the module, not at the drop. On stock pfSense `unbound` has no extra groups (from memory), so today
  the effect is the doc mismatch.
- Sources: runtime:16, boundaries:B7
- Cleanup: no

### R2-45 The drop always calls `setgroups`, so starting as the target user fails
- `proxy:149-157`
- Wrong: `setgroups` needs privilege; the docstring claims the no-op case works and it is tested only for root.
- Scenario: the proxy is started as the unprivileged user it is told to become.
- Consequence: "cannot switch to user 'unbound': Operation not permitted" and exit 1, although nothing needed
  switching.
- Sources: runtime:17
- Cleanup: no

### R2-46 `bind()` reports `socket.gaierror` with `os.strerror` of an EAI code
- `proxy:204-227`
- Wrong: for `gaierror` the `errno` is an EAI code, not an errno.
- Scenario: `--listen` with a typo or a hostname.
- Consequence: the warning names an unrelated cause ("Exec format error" on FreeBSD, "Unknown error -2" on
  Linux). PHP passes validated addresses.
- Sources: runtime:11
- Cleanup: no

### R2-47 `--port` has no range check
- `proxy:213`, `673`, `765-771`
- Wrong: `socket.create_server` raises `OverflowError` above 65535, not an `OSError`; `bind()` re-raises it and
  `main()` does not catch it.
- Scenario: `--port 70000` (or negative).
- Consequence: traceback and exit instead of "cannot listen on ..."; the supervisor loops.
- Sources: runtime:12
- Cleanup: no

### R2-48 `--timeout` is not validated
- `proxy:678`, `625`, `647-654`
- Wrong: `type=float` only.
- Scenario: `--timeout 0`, a negative number or `nan`.
- Consequence: `asyncio.wait_for` times out at once: every forwarded query is a SERVFAIL (one log line each),
  with no message naming the setting.
- Sources: runtime:13
- Cleanup: no

### R2-49 `--upstream` accepts a host name
- `proxy:179-183` (`parse_hostport`)
- Wrong: the proxy would resolve it with the system resolver for every query.
- Scenario: `--upstream localhost:5353`.
- Consequence: the system resolver is this proxy: a lookup loop or a blocking `getaddrinfo` per query. PHP
  passes `127.0.0.1:PORT`.
- Sources: runtime:33
- Cleanup: no

### R2-50 TCP listener is v6-only, UDP socket keeps the OS default
- `proxy:204-227` (`bind`)
- Wrong: `socket.create_server` sets `IPV6_V6ONLY`; the UDP socket is a bare `socket.socket`. No `SO_REUSEADDR`
  on UDP.
- Scenario: `--listen 0.0.0.0 --listen ::` where `bindv6only` is 0 (Linux, where the tests run; FreeBSD with
  `net.inet6.ip6.v6only=0`).
- Consequence: TCP binds for `::`, UDP fails with "Address already in use", and the whole `::` listener is
  discarded with a warning: no IPv6 service (other order: the IPv4 wildcard is lost). The two transports of one
  listener differ in family reach. PHP never passes wildcards.
- Sources: runtime:14, boundaries:B8
- Cleanup: no

### R2-51 Wildcard `--listen`: UDP reply source is not pinned; PROXYv2 destination is the unspecified address
- `proxy:565-584`, `170-176`
- Wrong: the reply leaves through the wildcard socket (`sendto(reply, addr)`), so the kernel picks the source.
- Scenario: `--listen 0.0.0.0` on a multi-homed box; the client asks an address that is not the primary one of
  the outgoing interface.
- Consequence: the reply comes from a different address and the client drops it; Unbound's interface-based
  rules (`interface-view`, `interface-action`) see `0.0.0.0`. The rc script passes single addresses.
- Sources: runtime:15, boundaries:B9
- Cleanup: no

### R2-52 `bind()` passes a 2-tuple for IPv6: a scoped link-local address loses its scope id
- `proxy:204-219`
- Wrong: `fe80::1%em0` is bound without scope.
- Scenario: `--listen fe80::1%em0` by hand.
- Consequence: bind fails or binds without scope; address skipped with a warning. PHP filters link-local out.
- Sources: boundaries:B10
- Cleanup: no

### R2-53 Link-local and scoped addresses are never given to the proxy (PHP)
- `inc:4004-4006`
- Wrong: Unbound with "All" interfaces answered on them.
- Scenario: LAN clients that learned the firewall's `fe80::` address as DNS server (RA RDNSS, DHCPv6).
- Consequence: those clients lose DNS when the proxy is switched on. Outside the Python scope.
- Sources: boundaries:B11
- Cleanup: no

### R2-54 An address that cannot be bound is skipped for good
- `proxy:230-239`, `729-731`
- Wrong: nothing retries, and nothing tells the operator beyond one log line.
- Scenario: another process holds port 53 on one LAN address at start, or the address appears a moment later.
- Consequence: clients of that address get no DNS, or get it from whatever holds the port, until the next apply
  restarts the proxy.
- Sources: limits:L21
- Cleanup: no

### R2-55 Server-side DoT depends on undocumented asyncio scheduling order
- `proxy:534-536`
- Wrong: the handler must reach `writer.start_tls()` before the transport's first read; that order comes from
  how CPython's selector loop schedules, not from a documented promise.
- Scenario: a Python release or loop policy that starts reading earlier or runs the handler later.
- Consequence: the ClientHello lands in the `StreamReader`, the handshake never completes, every DoT client
  times out after 10 s. Sound on 3.11 as far as the reporter can tell.
- Sources: boundaries:B17
- Cleanup: no

### R2-56 `install()`: `chdir` and `sys.path` insert run after builtins are patched, outside the `try`
- `shim:437-460`
- Wrong: an exception there leaves builtins patched and `_saved` set; `boot()` does not call `uninstall()` for
  a failure inside `install()`.
- Scenario: `--module-dir` does not exist or is not searchable by the dropped user.
- Consequence: in one process (tests, any embedder) every later `install()` raises "shim already installed"; in
  the daemon the process exits and only the traceback is seen.
- Sources: runtime:25
- Cleanup: no

### R2-57 `uninstall()` restores only `pfb_unbound` in `sys.modules`
- `shim:463-481`
- Wrong: modules the shipped module imported from the module dir (`pfb_dnsbl_regex_rules`) stay cached; the
  docstring says "sys.modules as they were".
- Scenario: a second `boot()` in the same process with a different module dir (the test suite does this).
- Consequence: the second boot silently uses the first directory's regex rules; a test that wants different
  rules would pass or fail for the wrong reason.
- Sources: runtime:26
- Cleanup: no

### R2-58 `sec_status_secure = 4` (Unbound: 5; 4 is `secure_sentinel_fail`)
- `shim:66-70`; `stubs/python/unboundmodule.py:143-147`
- Wrong: since Unbound 1.7.x the enum is `unchecked, bogus, indeterminate, insecure, secure_sentinel_fail,
  secure`. The stub carries the same value (pre-existing). Rests on memory of `util/data/packed_rrset.h`.
- Scenario: a future module change compares or sets `rep.security` with the shim's value.
- Consequence: "secure" in the proxy means "sentinel fail" inside Unbound; nothing reads the value today.
- Sources: intent:16
- Cleanup: no

## E. Statements, rules and additions

### R2-59 PR says `Fixes #3515` but delivers the superseded design
- PR body ("Setting", "Resolver move and restore"); `pfb-issues.md` #3515 "UI (amended 2026-10-18)" and
  "Modes"; `proxy:18`, `25-28`
- Wrong: the amended issue requires a top-level pfB-DNS tab, a toggle independent of DNSBL, no checkbox on the
  DNSBL page and a third mode (pfB-DNS on, DNSBL off). The body describes a checkbox below DNSBL Group Policy
  and a restore triggered by disabling DNSBL. No `pfB-DNS` string under `src/usr/local/www`. Also differs
  silently: the issue says `unbound/port` is set to 5353 and Unbound listens only on 127.0.0.1:5353; the body
  keeps the Listen Port and adds a 5354 plain listener.
- Scenario: merge closes #3515.
- Consequence: the issue closes with its amended UI, the independent toggle and the on/off mode undelivered;
  two of its verification lines cannot pass.
- Sources: intent:2
- Cleanup: no

### R2-60 PR body evidence is for another commit and not in the repository
- PR body "Evidence"
- Wrong: `run-gates.sh` is quoted at `7d2b3b7fa`; the head is `8ce115ea`. "Every step ... has a red→green
  proof" has no frozen-RED table or `git hash-object` record. The smoke list (16 tests) has no `--no-module`
  case.
- Scenario: a reader takes "GATES: PASS" as covering the head, which contains R2-69.
- Consequence: unverified claim (`testing.md` principle 1; `AGENTS.md` "claim without run artifact = ASSUMED").
- Sources: intent:23
- Cleanup: no

### R2-61 `pfb_upstream_observer.py` lacks `from __future__ import annotations` and type hints
- `P/pfb_upstream_observer.py:24-99`
- Wrong: the only new Python file without the import; no hints on its new functions (`init_standard`, `deinit`,
  `inform_super`, `operate`, `relay_upstream_response`). Rule `lang-python.md`.
- Scenario: none at runtime (the module-level `socket.socket | None` works on 3.10+).
- Consequence: rule violation; about 8 lines to change.
- Sources: intent:17
- Cleanup: no

### R2-62 Prototype leftovers: "(issue #3512)" strings and `PROTO_DIR`
- `proxy:1`, `671`; `T/frontend_constants.py:13`; `T/*` (`PROTO_DIR`, about 12 uses)
- Wrong: the module docstring and argparse description name the prototype issue while the PR ships under
  #3515; tests call the shipped directory `PROTO_DIR`.
- Scenario: none.
- Consequence: stale names; rename or drop.
- Sources: intent:20
- Cleanup: yes

### R2-63 `parse_hostport(args.upstream)` is run in `parse_args`, discarded, and run again in `serve`
- `proxy:688-693`, `741`
- Wrong: rule `coding.md` "Normalize once".
- Scenario: none.
- Consequence: duplicated work; store the parsed tuple once.
- Sources: intent:22
- Cleanup: yes

### R2-64 `--no-module` is not reachable from production
- `proxy:18`, `25-28`, `347-352`, `687`, `736`, `745`, `761`; `T/test_no_module.py` (317 lines);
  `T/test_privilege_drop.py:254-266`; `T/test_integration_unbound.py:389-450`
- Wrong: the only launcher, `pfb_dns_proxy_service()` (`inc:4061`), never passes it. The docstring names a mode
  ("pfB-DNS with DNSBL off") no code at this head can enter; the PR body does not mention the option.
- Scenario: none.
- Consequence: remove the flag, the `module is None` branches, `ModuleType | None` and about 400 test lines, or
  wire the mode in PHP and describe it in the body.
- Sources: intent:3
- Cleanup: yes

### R2-65 Test-only knobs in production code
- `proxy:303-304`, `309-310`, `710-711`, `752-758`
- Wrong: `Frontend(max_udp_inflight=, max_tcp_clients=)` and `serve(stop=, on_ready=)` are never passed by
  `main()`; only tests pass them.
- Scenario: none.
- Consequence: drop four parameters and two attributes (about 15 lines); tests can monkeypatch the constants
  and signal the process.
- Sources: intent:12
- Cleanup: yes

### R2-66 Options and branches no production caller reaches: `--timeout`, mapped / wildcard branches of `proxy_endpoints`
- `proxy:15`, `678`; `proxy:163-176` (`_unmapped`, `proxy_endpoints`)
- Wrong: the rc line never passes `--timeout`; `pfb_dns_proxy_listen()` (`inc:3977-4005`) emits only concrete,
  unscoped, non-link-local addresses plus loopback, so the IPv4-mapped branch and the dual-stack wildcard
  family-mismatch branch cannot occur.
- Scenario: none.
- Consequence: remove `--timeout`, reduce `proxy_endpoints` to scope stripping (about 10 lines and 3 test rows
  at `T/test_frontend_e2e.py:340-342`).
- Sources: intent:13
- Cleanup: yes

### R2-67 Unused additions in the shim and `dnswire`
- `shim:45`, `47`, `49`, `50-51`, `67`, `70`, `72`, `292-294`, `300`, `310`, `327`, `382-388`, `416-420`;
  `P/dnswire.py:17`, `31`, `118-120`, `123`
- Wrong: `PKT_TC`, `PKT_CD`, `PKT_AD`, `sec_status_bogus`, `sec_status_secure` are exported to `builtins` but
  are not in the module's injected list (`module:66-110`) and never read. `_MODULE_COUNT = 16` sizes a list of
  which index 0 is used. `module_qstate(client_port=)` and `ReplyAddr.port` are always 0 in production.
  `dnswire.TYPE_SRV` and `Message.opcode` are never used; `make_opt(udp_size=)` is always the default;
  `dnswire.TC` is used only by the unused `PKT_TC` row.
- Scenario: none.
- Consequence: about 25 lines and three rows of `_PKT_WIRE` to remove.
- Sources: intent:14
- Cleanup: yes

### R2-68 The same constants are declared three times
- `shim:29-70`; `stubs/python/unboundmodule.py:79-147`; `P/dnswire.py:15-33`; `proxy:86-87`
- Wrong: stub, shim and `dnswire` each declare RR types, classes, RCODEs; `proxy` adds its own
  `RCODE_FORMERR`/`RCODE_SERVFAIL` beside `shim.RCODE_NOERROR`/`RCODE_NXDOMAIN`; `(PKT_AD, 0x0020)` is a bare
  literal because `dnswire` has no `AD`. The shim injects names the stub does not declare. Rule
  `lang-python.md` (declared once in the stub).
- Scenario: none; `test_constants_carry_the_values_of_the_repo_stub` checks only names in the module's list, so
  drift in the others is unseen.
- Consequence: keep one RCODE set and one type set; add `AD` to `dnswire`.
- Sources: intent:15
- Cleanup: yes

## F. Test integrity

### R2-69 Skip allowlist misses the two ids of the second `NEEDS_ROOT` test
- `tests/skip-allowlist.txt:79-81`; `T/test_privilege_drop.py:254-266`; `scripts/check_skip_allowlist.py:191-199`
- Wrong: `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody]` and
  `[root]` have no entry; the allowlist comment "these two skip" is false (four ids skip). Matching is exact.
- Scenario: any non-root `pytest` run that writes JUnit and runs the checker (CI `test.yml:158`, `:168`;
  `run-gates.sh`).
- Consequence: the skip gate exits 1 on two unlisted skips, so the blocking pytest row fails; or the gate is
  not seeing these skips; or someone widens the allowlist without noticing a second real-drop test never runs.
- Sources: intent:1, tests-ui:1
- Cleanup: no

### R2-70 No real privilege drop runs in CI
- `T/test_privilege_drop.py:34-36`, `206-266`
- Wrong: every test doing a real `setgroups`/`setgid`/`setuid` is skipped unless pytest runs as root; the only
  drop test that runs in CI (`:47-114`) replaces all three `os` calls with recorders and drops to `root`. No CI
  lane found that runs `tests/dns_proxy` as root.
- Scenario: any CI run.
- Consequence: a drop that does not work for real ships unnoticed (proxy keeps root, `setgroups([])` refused,
  files in `/var/unbound` owned by the wrong user); `--user unbound` is the appliance's default path.
- Sources: tests-ui:2
- Cleanup: no

### R2-71 UDP cap release and re-arm of `udp_overloaded` are unpinned
- `proxy:585-588`; `T/test_hostile.py:146-176`, `T/test_no_module.py:200-220`
- Wrong: no test sends a query after the in-flight count should have dropped; both flood tests stop after the
  first burst.
- Scenario: delete the decrement, or the re-arm: nothing fails (the TCP twin is pinned by
  `T/test_connection_limits.py:221-242`).
- Consequence: a proxy that stops answering UDP for good after 512 queries, or logs an overload once per
  process lifetime, passes the suite.
- Sources: tests-ui:3
- Cleanup: no

### R2-72 No test binds or serves an IPv6 address
- `proxy:210-219`, `526-530`, `578`
- Wrong: `::1` appears only as an argparse value, in `proxy_endpoints` unit rows and in the Docker clause-shape
  test, which never starts the proxy.
- Scenario: break the family choice, the v6 UDP bind or the `[:2]` slicing.
- Consequence: IPv6 DNS fails to bind or crashes per query and the suite stays green.
- Sources: tests-ui:4
- Cleanup: no

### R2-73 No test has a TCP/DoT client while Unbound is down or silent
- `proxy:642-659`, `543-546`; `T/frontend_helpers.py:179-218`
- Wrong: `FakeProxyUpstream(silent=True)` silences UDP only; tests with upstream `127.0.0.1:9` over TCP only ask
  blocked names.
- Scenario: make `_TcpUpstream` raise instead of returning `None` on timeout or refused connect: `_tcp_client`
  swallows it as `OSError` and closes.
- Consequence: a TCP/DoT client gets a dropped connection instead of SERVFAIL when Unbound restarts, unnoticed;
  `--timeout` is unpinned for TCP.
- Sources: tests-ui:5
- Cleanup: no

### R2-74 Observer's "an answer is never delayed" property and once-only warning are untested
- `P/pfb_upstream_observer.py:50-51`, `95-98`, `52-54`, `60-63`
- Wrong: no test fills the receiver's queue; the once-only warning is tested with a single call; the no-socket
  branch of `init_standard`, `deinit` and the `reply_list is None` branch are not run.
- Scenario: remove `setblocking(False)`, or the `_warned` gate: every test passes.
- Consequence: inside Unbound, a busy or stuck proxy makes each upstream response block in `sendto`, stalling
  resolution for every client; or the log floods with one warning per upstream response.
- Sources: tests-ui:6
- Cleanup: no

### R2-75 Reply flag details unpinned: CD, AA, EDNS/DO echo in error replies
- `proxy:250-260` (`_error`, `_answer`); `shim:256`
- Wrong: unpinned: CD copied from the query, AA from the module's message, EDNS and DO echoed in the proxy's
  own error replies, CD cleared in `DnsMsg.from_message`. EDNS echo is tested for a block answer only.
- Scenario: drop `dnswire.CD` from either mask, or `_edns_for(query)` from `_error`.
- Consequence: validating stubs get replies with CD cleared, or an EDNS client gets SERVFAIL/FORMERR without
  OPT, and no test fails.
- Sources: tests-ui:14
- Cleanup: no

### R2-76 Boot-failure path has no test
- `proxy:114-127`, `728-740`, `765-771`
- Wrong: not pinned: `boot()` restoring `sys.stderr` and uninstalling the shim, `serve()` closing the bound
  listeners, and what the operator sees. `T/test_unbound_shim.py:346-354` covers `install()` failure only.
- Scenario: `--module-dir` without `pfb_unbound.py`, or a manifest the module rejects.
- Consequence: the operator gets a traceback every 5 s instead of one line (see R2-42), and a regression that
  leaks port 53 or the replaced stderr on this path ships unnoticed.
- Sources: tests-ui:15
- Cleanup: no

### R2-77 `MALFORMED` row "qname too long" may be refused for another reason; lower bound has no row
- `T/test_upstream_observer.py:238-276`
- Wrong: 1025 x `a` would also be dropped if the cap were removed and the module's callback raised on a
  1025-octet label. `0 < len(qname)` has no row.
- Scenario: remove `MAX_REPORT_QNAME`.
- Consequence: an unbounded name from the observer socket reaches the module's logging code, unnoticed.
- Sources: tests-ui:16
- Cleanup: no

### R2-78 `ensure_stderr_sink()` call from `boot()` is unpinned
- `proxy:104-108`, `117`
- Wrong: the only test calls it directly; under pytest the root logger always has handlers, and child-process
  tests never write to the replaced `sys.stderr`.
- Scenario: delete the call in `boot()`.
- Consequence: on a box without a usable `/var/log/pfblockerng`, the first write to stderr recurses until the
  process dies; no test fails.
- Sources: tests-ui:17
- Cleanup: no

### R2-79 Elapsed wall-clock ceilings used as assertions
- `T/test_hostile.py:38`, `79-81`, `89-93`, `113` (`SLOW = 0.05`); also `T/test_connection_limits.py:249-266`,
  `T/test_hostile.py:165-166`
- Wrong: `assert time.perf_counter() - started < SLOW` on `dnswire.parse` and `resolve` under `-n auto`. Rule
  `testing.md` "duration never an assertion". The hop bound is already asserted structurally.
- Scenario: a loaded CI runner, a GC pause.
- Consequence: spurious red on a correct build, or a regression costing 40 ms passes. tests-ui:9 also reports
  (b) the over-cap client must connect within the 0.2 s `TCP_IDLE_TIMEOUT` of the silent client or the test
  fails with a misleading message (see R2-81), and (c) `while len(collector.replies) < 4: sleep` has no bound
  but the 60 s alarm (see R2-80).
- Sources: intent:6, tests-ui:9
- Cleanup: no

### R2-80 Fixed sleeps used as coordination
- `T/test_hostile.py:165-167`, `292`; `T/test_integration_unbound.py:218-227` with `T/frontend_helpers.py:131-159`
- Wrong: (a) `await asyncio.sleep(0.3)  # the dropped six must not trickle in late`: absence asserted after a
  sleep, not a drain barrier; (b) `await asyncio.sleep(0.1)  # let the upstream's close arrive`;
  (c) `AUTHORITATIVE_DELAY = 0.3` with `threading.Timer` to make two queries concurrent. Rules `testing.md`,
  `lang-python.md` (issue #456).
- Scenario: slow runner: in (b) the close has not arrived; in (c) the two queries are not concurrent and the
  test passes without testing concurrency.
- Consequence: flaky or silently vacuous tests.
- Sources: intent:7
- Cleanup: no

### R2-81 Timeout behaviour tested by shrinking real timeouts and waiting for the wall clock
- `T/test_hostile.py:155`, `210`, `363`; `T/test_frontend_e2e.py:459`; `T/test_connection_limits.py:253`, `319`,
  `363`
- Wrong: `timeout=0.3`, `0.05`, `TCP_IDLE_TIMEOUT` 0.2, `TLS_HANDSHAKE_TIMEOUT` 0.2 / 0.5. Rule `testing.md`
  "controlled clocks/events".
- Scenario: slow runner: a 0.05 s Unbound timeout fires before a healthy fake upstream answers; a 0.2 s
  handshake deadline expires on a legitimate handshake.
- Consequence: flaky tests; each also costs its timeout in suite time.
- Sources: intent:8
- Cleanup: no

### R2-82 Tests that assert a constant equals its own literal
- `T/test_connection_limits.py:245-247`, `356-357`
- Wrong: `test_the_default_idle_timeout_is_30_seconds` and `test_the_default_handshake_deadline_is_10_seconds`
  restate the source; nothing exercises the 30 s or 10 s behaviour.
- Scenario: none.
- Consequence: coverage theater; delete both (about 8 lines).
- Sources: intent:9
- Cleanup: yes

### R2-83 Tests with no assertion
- `T/test_unbound_shim.py:151-152`, `180-181`; `T/test_hostile.py:209-237`
- Wrong: `test_firing_a_kind_nobody_registered_is_a_no_op`,
  `test_firing_query_response_with_nobody_registered_is_a_no_op`, and
  `test_a_tcp_client_that_stops_reading_loses_its_connection` (computes `rest`, discards it; passes on any EOF).
- Scenario: a regression that closes the connection for another reason, or before the reply.
- Consequence: the third test still passes; the first two fail only on an exception.
- Sources: intent:10
- Cleanup: no

### R2-84 Tests of a test helper (`_tracebacks_logged`)
- `T/test_connection_limits.py:411-447`
- Wrong: two tests under "the traceback predicate is not vacuous" guard no production behaviour; `testing.md`
  says tests-of-tests are not required.
- Scenario: none.
- Consequence: about 35 lines.
- Sources: intent:25
- Cleanup: yes

### R2-85 Hang guard raises a plain `TimeoutError` once; it can be swallowed, reaps nothing
- `T/hang_guard.py:1-31`; `T/conftest.py:15`
- Wrong: the alarm raises `TimeoutError("test exceeded N s: hung?")` once (`setitimer` without interval) inside
  whatever frame runs; production code and helpers catch `TimeoutError`/`OSError` broadly (`proxy:541`, `626`,
  `655`; `T/test_connection_limits.py:101`, `120`). It does not reap owned work or report `STUCK/ENVIRONMENT`
  (`testing.md`). The guard applies only because `conftest.py:15` imports it; the one test of the guard loads
  it with `-p hang_guard` (`T/test_hostile.py:243-256`), so removing the import is not noticed.
- Scenario: a test hangs; the alarm fires while a coroutine is inside one of those `try` blocks.
- Consequence: the hang goes on without limit; child proxies and Docker containers are left to fixtures.
  Settle: raise a `BaseException` subclass, or re-arm.
- Sources: intent:11, tests-ui:11
- Cleanup: no

### R2-86 Child-process harness exists three times
- `T/test_privilege_drop.py:212-250`; `T/frontend_helpers.py:320-352`; `T/test_dot.py:308-336`
- Wrong: Popen, `threading.Timer` watchdog, read stderr until "listening on", SIGTERM, reap; `running_proxy()`
  already takes `interpreter=`. The copies differ slightly.
- Scenario: none.
- Consequence: replace two copies with `running_proxy` (about 45 lines).
- Sources: intent:21
- Cleanup: yes

### R2-87 `running_proxy` watchdog covers the whole `with` body; child stderr is unread after "listening"
- `T/frontend_helpers.py:331-352`; same pattern `T/test_dot.py:318-340`, `T/test_privilege_drop.py:215-244`
- Wrong: the timer that kills the child is cancelled only in `finally`; after the "listening" line nobody reads
  the stderr pipe.
- Scenario: a body that outlasts 10 s from spawn (slow start plus the 5 s default upstream timeout in
  `T/test_no_module.py:310-317`), or a child that writes more than a pipe buffer.
- Consequence: the child is killed mid-test and the failure reads `assert -9 == 0` or a client timeout, not
  "stuck"; or the child blocks on stderr and hangs.
- Sources: tests-ui:10
- Cleanup: no

### R2-88 `booted` teardown order with `monkeypatch.setitem(shim.callbacks, ...)` leaks stale callbacks
- `T/test_frontend_e2e.py:119`, `323-324`; `T/conftest.py:38-50`
- Wrong: `booted` depends on `monkeypatch`, so its teardown (`callbacks.clear()`) runs before monkeypatch's
  undo, which writes the dead module's callbacks back into `shim.callbacks`.
- Scenario: run either test, then `T/test_upstream_observer.py:96-99` (`assert shim.callbacks == {}`) in the
  same process with no boot in between (`-k`/`--lf` subset, a different xdist split).
- Consequence: the observer test fails for an unrelated reason; stale callbacks stay registered in the worker.
- Sources: tests-ui:7
- Cleanup: no

### R2-89 Ports are probed, released and used later under `-n auto`
- `T/dot_helpers.py:24-27` (`free_port`); `T/test_integration_unbound.py:149-152` (`_free_port`);
  `T/test_listen_errors.py:37-41` (`busy_port`)
- Wrong: users: DoT `tlsport`, "dead" upstreams, the host-network Unbound port. `busy_port` holds TCP
  `127.0.0.2:P` and assumes TCP and UDP `127.0.0.1:P` are free.
- Scenario: another worker's ephemeral socket takes the port in the gap.
- Consequence: flaky failures (unpack error, wrong `bound`, Unbound cannot start); a "dead upstream" port taken
  by another test's fake upstream gives a non-SERVFAIL answer. `T/test_listen_errors.py:144,163` show the safe
  pattern.
- Sources: tests-ui:8
- Cleanup: no

### R2-90 Root test lane imports `pfb_unbound.py` from a `0777` directory in the shared temp dir
- `T/test_privilege_drop.py:180-193` (`_module_dir_for_any_user`), used at `:211-214`
- Wrong: an `mkdtemp` directory is made `0777` (no sticky bit) and a child started as root imports from it.
- Scenario: a local user renames or replaces `pfb_unbound.py` there between creation and the child's import.
- Consequence: code execution as root on the machine that runs the root test lane. A directory owned by the
  target user with `0700` gives the same test.
- Sources: tests-ui:12
- Cleanup: no

### R2-91 Unbound test image is unpinned and reused under a fixed tag
- `T/test_integration_unbound.py:43-48`, `173-203`; `T/test_unbound_clause_shape.py:79-105`
- Wrong: `debian:trixie-slim` plus unversioned `apt-get install unbound python3-unbound`, built once and
  reused; a missing daemon, registry or mirror is a hard failure of the default `pytest` run. The signature
  table says "Unbound 1.26.1"; nothing asserts the version. Module-scoped fixtures also start one container per
  xdist worker.
- Scenario: an old cached image, a later Debian point release, an offline run.
- Consequence: the same commit passes on one machine and fails on another; 36 signature tests are graded
  against whatever Unbound is cached.
- Sources: tests-ui:13
- Cleanup: no

### R2-92 Child-process tests boot the real module, which logs to the host's `/var/log/pfblockerng`
- `T/test_dot.py:300-347`; `T/test_privilege_drop.py:206-251`; `T/test_integration_unbound.py:436-445`;
  `module:1599-1603`
- Wrong: nothing is patched in the child; in-process, `pfb_log` is patched only after `boot()` returns.
- Scenario: a machine where `/var/log/pfblockerng` exists.
- Consequence: test runs append to the host's real pfBlockerNG logs.
- Sources: tests-ui:18
- Cleanup: no

## G. Closing-row items of `tests-ui` (no nameable consequence stated by the reporter)

### R2-93 `empty` param is a silent upstream, not an empty reply
- `T/test_hostile.py:386-395`
- Wrong / scenario: on Python 3.11 asyncio's datagram `sendto(b"")` returns without sending (from memory).
- Consequence: the case does not test what it names.
- Sources: tests-ui:20a
- Cleanup: no

### R2-94 Only `arcount` is varied in the count pre-check test
- `T/test_hostile.py:116-124`
- Wrong: `ancount`/`nscount` in the sum are unpinned.
- Consequence: a regression dropping either from the sum passes.
- Sources: tests-ui:20b
- Cleanup: no

### R2-95 "A fresh upstream connection that fails is not retried" is unpinned
- `T/test_hostile.py:279-303`
- Wrong: retry after a stale connection is pinned; the no-retry side is not.
- Consequence: a regression that retries fresh connections passes.
- Sources: tests-ui:20c
- Cleanup: no

### R2-96 `_MAX_HOPS` edge and `name_to_labels` escape errors are unpinned
- `P/dnswire.py` (`_MAX_HOPS`, `name_to_labels`)
- Wrong: 100 passes and 200 fails; the 127/128 edge is unpinned. `\DDD` and dangling-escape errors have no test.
- Consequence: off-by-one or escape regressions pass.
- Sources: tests-ui:20d
- Cleanup: no

### R2-97 `pfsense_dot._decode` whitespace stripping has no test
- `P/pfsense_dot.py` (`_decode`)
- Wrong: base64 whitespace stripping untested (pfSense writes one line).
- Consequence: unpinned behaviour.
- Sources: tests-ui:20e
- Cleanup: no

### R2-98 `bind`: TCP bound then UDP refused has no test
- `proxy:204-227`
- Wrong: the close of the TCP socket on that path is untested.
- Consequence: a socket leak on that path passes.
- Sources: tests-ui:20f
- Cleanup: no

### R2-99 CLI parsing edges and `_task_done` logging untested
- `proxy:179-183`, `670-693`, `460-468`
- Wrong: `parse_hostport` port 0 and empty host; `parse_args` exit on a bad `--upstream`; `--timeout` reaching
  `Frontend`; `_task_done` logging: none tested.
- Consequence: unpinned behaviour.
- Sources: tests-ui:20g
- Cleanup: no

### R2-100 `_chase_cname`: unparseable chase reply (SERVFAIL path) has no test
- `proxy:384-404`
- Wrong: the path is unpinned.
- Consequence: a regression on that path passes.
- Sources: tests-ui:20h
- Cleanup: no

### R2-101 Shim accessors unpinned
- `shim` (`RRSets`, `query_info`, `_build_rrsets`, `_PKT_WIRE`)
- Wrong: negative `rrsets` index, `qname_list` on non-UTF-8, `qclass_str`, PKT_RD/CD/TC/AD mapping, RRSIG
  before its covered set, minimum TTL.
- Consequence: unpinned behaviour.
- Sources: tests-ui:20i
- Cleanup: no

### R2-102 `FakeUnbound.answer` answers NXDOMAIN without SOA for a name that exists with another type
- `T/frontend_helpers.py:112-122`
- Wrong: real Unbound gives NODATA with SOA.
- Consequence: the stand-in differs from the real thing.
- Sources: tests-ui:20j
- Cleanup: no

### R2-103 `FakeAuthoritative._serve`: an exception in `answer()` ends the thread silently
- `T/frontend_helpers.py` (`FakeAuthoritative._serve`)
- Wrong: no report of the failure.
- Consequence: later tests time out with no cause shown.
- Sources: tests-ui:20k
- Cleanup: no

### R2-104 `FakeProxyUpstream.__aexit__` awaits `wait_closed()`
- `T/frontend_helpers.py:179-218`
- Wrong: on Python 3.12+ that waits for open connections (project pins 3.11).
- Consequence: possible hang on a newer Python.
- Sources: tests-ui:20l
- Cleanup: no

### R2-105 Overload re-log test has no `try/finally`
- `T/test_connection_limits.py:221-242`
- Wrong: a failure leaves the frontend unstopped.
- Consequence: leaked frontend after a failing run.
- Sources: tests-ui:20m
- Cleanup: no

### R2-106 Linux-only assumptions in tests
- `T/*`
- Wrong: source addresses `127.0.0.5-9`, `/proc`, `nobody`, `203.0.113.9` unbindable (false with
  `ip_nonlocal_bind=1`).
- Consequence: failures on other hosts or settings.
- Sources: tests-ui:20n
- Cleanup: no

### R2-107 `AF_UNIX` path limit
- `T/*` (`tmp_path / "observer.sock"`, `conf_dir / pfb_upstream.sock`)
- Wrong: absolute socket paths; a long `TMPDIR` or `--basetemp` breaks them.
- Consequence: environment-dependent failure.
- Sources: tests-ui:20o
- Cleanup: no

### R2-108 `module.CWD == str(tmp_path)` fails when the temp path contains a symlink
- `T/test_unbound_shim.py:334`
- Wrong: compares unresolved path text.
- Consequence: environment-dependent failure.
- Sources: tests-ui:20p
- Cleanup: no

### R2-109 Rootless or user-namespaced Docker ends the signature tests in "STUCK"
- `T/test_integration_unbound.py`
- Wrong: the container's root cannot write the proxy's `0600` socket.
- Consequence: environment-dependent failure.
- Sources: tests-ui:20q
- Cleanup: no

### R2-110 `_run_unbound`: container and authoritative thread leak if `LogTail(name)` raises
- `T/test_integration_unbound.py` (`_run_unbound`)
- Wrong: no cleanup on that path.
- Consequence: a container and a thread left running.
- Sources: tests-ui:20r
- Cleanup: no

### R2-111 `zone` and `verdicts` of the module-scoped fake grow with every test
- `T/test_integration_unbound.py`
- Wrong: shared state accumulates across tests.
- Consequence: cross-test coupling.
- Sources: tests-ui:20s
- Cleanup: no

## Counts

| Area | Raw candidates read |
|---|---|
| runtime | 33 |
| limits | 21 |
| boundaries | 18 |
| intent | 25 |
| tests-ui | 38 (candidates 1 to 19, plus the 19 closing-row items 20a to 20s) |
| **Total** | **135** |

Distinct entries: 111 (R2-1 to R2-111).

Notes kept outside the count (not candidates in any report's list): the "Outside my area" and "Not checked"
sections of each report. Where one of those notes touches an entry above, the entry carries the candidate that
filed it.
