# Merged findings, run 1

Inputs: `out9-grok/1/{runtime,limits,boundaries,intent,tests-ui}.md` (candidate lists only; pre-walks ignored). Paths without a directory are under `src/usr/local/pkg/pfblockerng/dns_proxy/` unless stated; `pfb_unbound.py` and `pfblockerng.inc` are under `src/usr/local/pkg/pfblockerng/` and `src/usr/local/pkg/`.

## Event loop, transport and framing

### R1-1 TCP/DoT frames shorter than a DNS header spin the event loop
- `pfb_dns_proxy.py:537-546` (loop), `resolve` `:334-335`
- What is wrong: a TCP length of 0 completes `readexactly(0)` with no wait; lengths 1-11 (and QR-set frames) are read and dropped because `resolve` returns `None`. No reply, no minimum, no close, not charged against any cap; the idle timer only covers reads that actually wait.
- Scenario: one TCP/53 or DoT client streams `\x00\x00` (or 12-byte response headers) as fast as the socket allows.
- Consequence: the handler stays runnable without yielding, burning the single asyncio thread; other clients' lookups stall or time out to SERVFAIL until that connection goes idle 30s or drops. One of 128 slots suffices.
- Sources: boundaries:1, runtime:2
- Cleanup: no

### R1-2 No rate limit on cheap queries; in-flight caps never shed fast load
- `pfb_dns_proxy.py:537` (TCP loop), `:565` (`datagram_received`), `module.operate` sync at `:358`, backlog `:213`
- What is wrong: the caps bound in-flight count, not rate. DNSBL hits, header rejects and 0-length frames finish immediately and free the slot; over-cap TCP is still accepted and closed on the same loop. No token, delay or byte budget per client.
- Scenario: one UDP sender floods blocked names, or one TCP connection sends 0-length frames.
- Consequence: the loop spends its time on that client; other clients' timeouts, accepts and replies wait; the 512/128 caps stay near empty and never shed.
- Sources: limits:2
- Cleanup: no

### R1-3 One client can take every TCP, DoT and UDP slot (process-wide caps)
- `pfb_dns_proxy.py:523` (TCP/DoT), `:567` (UDP), caps `:89-90`
- What is wrong: `MAX_TCP_CLIENTS` 128 (shared by TCP and DoT) and `MAX_UDP_INFLIGHT` 512 are global pools with no per-peer key.
- Scenario: one host opens 128 connections or stalls 128 DoT handshakes (10s each, then kept alive by a query before the 30s budget), or sends 512 UDP queries Unbound does not answer within `--timeout`.
- Consequence: every other client is turned away at accept or has UDP dropped until slots drain. Spoofed UDP sources receive replies, so the flood is also a reflection path.
- Sources: limits:1
- Cleanup: no

### R1-4 Upstream TCP `drain()` has no deadline and is not cancelled on stop
- `pfb_dns_proxy.py:651` (reads at `:647`, `:653` use `wait_for`); `stop()` `:500` cancels only `_tasks` (UDP, `spawn` `:460`)
- What is wrong: `_TcpUpstream.__call__` awaits `self._writer.drain()` with no timeout; TCP handlers are not in `_tasks`, so `stop()` does not cancel them and `shutdown`/`deinit` run while they sit in `drain`.
- Scenario: the upstream accepts the PROXYv2 connection then stops reading; the send buffer fills.
- Consequence: every forwarding TCP client hangs, no TCP slot frees, new TCP/DoT clients are refused; only the rc KILL at 5s ends it. `test_a_tcp_client_that_stops_reading` stubs only the client-facing drain.
- Sources: limits:5
- Cleanup: no

### R1-5 `--timeout` accepts non-finite or non-positive values
- `pfb_dns_proxy.py:678` (`type=float`, no range), used `:741`, `_forward_udp:625`, `_TcpUpstream:647`
- What is wrong: `inf` never fires a `wait_for` deadline; `0`/negative expires immediately.
- Scenario: started with `--timeout inf` (rc does not pass the flag; any other invocation can).
- Consequence: a silent upstream pins all 512 UDP slots permanently and TCP reads wait forever (with R1-4, TCP has no finite wait); `0` makes every forward SERVFAIL.
- Sources: limits:6
- Cleanup: no

### R1-6 Reused-connection retry resends a query that was already written
- `pfb_dns_proxy.py:643`
- What is wrong: any `OSError`, `IncompleteReadError` or timeout on a reused upstream TCP connection closes it and resends the query on a new connection. The comment says the retry is for an idle close, but `reused` is true even when this query was written and the read timed out. Non-zero opcodes (e.g. UPDATE) take this path too.
- Scenario: second query on a kept-alive client connection; Unbound still working when `--timeout` (5s) fires.
- Consequence: Unbound does the work twice; the first reply is discarded; an already applied UPDATE can be applied again.
- Sources: runtime:6
- Cleanup: no

### R1-7 TCP upstream replies are not matched to the query
- `pfb_dns_proxy.py:653`; UDP id check `:605`; chase uses same `forward` `:400`
- What is wrong: the TCP stream is demuxed as "next length-prefixed blob" with no id, QR or question check. Leftover messages become the next query's reply.
- Scenario: upstream writes two messages for one query, or a message with another id.
- Consequence: the next client query on that connection gets the leftover raw bytes, or, if the module rewrites, `_answer` stamps the client's id onto records from the wrong message and the client accepts it.
- Sources: limits:8
- Cleanup: no

### R1-8 Non-zero opcode bypasses filter, log and RR cap
- `pfb_dns_proxy.py:337`; locked in by `tests/dns_proxy/test_frontend_e2e.py:192`
- What is wrong: after the QR drop, any opcode other than QUERY is forwarded as original wire; `MAX_QUERY_RRS`, `dnswire.parse` and `operate` never see it.
- Scenario: a client sends opcode 4 (or 1-15) for a DNSBL-blocked name over UDP or TCP.
- Consequence: not blocked, not logged; client gets Unbound's reply unchanged; up to 65535-byte TCP messages forwarded on that path.
- Sources: limits:7
- Cleanup: no

### R1-9 `parse_hostport` misparses unbracketed IPv6
- `pfb_dns_proxy.py:179`
- What is wrong: whatever follows the last colon is taken as the port when numeric.
- Scenario: `--upstream ::1` becomes host `:` port 1; `2001:db8::1` becomes host `2001:db8:` port 1. No `parser.error`; rc passes `127.0.0.1:<port>`, so default path unaffected.
- Consequence: every query goes to the wrong address or fails connect; clients get SERVFAIL with no startup error.
- Sources: runtime:3
- Cleanup: no

### R1-10 IPv6 zone id stripped before module and PROXYv2 header
- `pfb_dns_proxy.py:164` (`_unmapped`, `host.partition("%")[0]`)
- What is wrong: scope id dropped from the client address passed to the module and to `proxyv2.header`; UDP reply still uses the full tuple.
- Scenario: a peer whose `recvfrom` address carries a zone (shipped service skips link-local listen addresses).
- Consequence: group policy, logs and Unbound cannot tell which link; two links' `fe80::1` are one client.
- Sources: runtime:11
- Cleanup: no

### R1-11 UDP queries arriving during module boot can be lost, contrary to the header comment
- `pfb_dns_proxy.py:207-208` (comment), `serve` `:729-743`
- What is wrong: the comment says datagrams wait on the socket "so none is lost while the module boots", but `serve()` binds, drops privileges and runs `boot()` (`init_standard`) before `serve_listeners()` reads; the kernel buffer is finite.
- Scenario: proxy starts with a large DNSBL while clients query.
- Consequence: excess UDP queries are dropped by the kernel.
- Sources: intent:6
- Cleanup: no

## Synchronous work on the only thread

### R1-12 List reload rebuild freezes DNS (GIL)
- `pfb_unbound.py:890` (`_reload_run_swap`), watcher started `:2243`; proxy loop `pfb_dns_proxy.py:470`
- What is wrong: the rebuild is Python on a watcher thread; every query is Python on the asyncio thread, so "off the query threads" does not keep answers moving in this process.
- Scenario: PHP advances the reload sentinel under load; watcher builds a new snapshot.
- Consequence: every listener stalls for the build; timers do not fire; then a retry herd; queued UDP fills 512 slots and new UDP is dropped.
- Sources: limits:3
- Cleanup: no

### R1-13 A catastrophic regex stalls every listener; evict ceiling is not a bound
- `pfb_dns_proxy.py:358` (`_operate`, no deadline); `pfb_unbound.py:5329` `_regex_timed_search`, `:5334`, `:5347`, `REGEX_EVICT_MS_DEFAULT` `:5225`
- What is wrong: user/feed regexes run inside `operate` on the only DNS thread; eviction is decided after `search` returns.
- Scenario: a loaded always-run pattern whose search does not return quickly, and a qname reaching it.
- Consequence: all UDP/TCP clients wait; `stop()`'s gather waits too, so shutdown becomes SIGKILL mid-request (rc KILL at 5s, `pfblockerng.inc:4087`).
- Sources: limits:4
- Cleanup: no

### R1-14 MaxMind lookup in reply logging blocks the event loop
- `pfb_unbound.py:3592` (`get_details_reply`)
- What is wrong: runs on the asyncio thread from `operate` and from the reply callback; with `python_reply` on and a MaxMind file present it calls `maxmindReader`.
- Scenario: reply logging and GeoIP enabled; one lookup blocks on disk.
- Consequence: every other client waits (inside Unbound it would block one worker only).
- Sources: runtime:13
- Cleanup: no

## Shutdown and process lifecycle

### R1-15 FreeBSD kqueue watchers do not wake on the stop Event
- `pfb_unbound.py:968` (`_ReloadKqueueWaiter`), joins `:3972`, rc kill `pfblockerng.inc:4089`
- What is wrong: watchers block in `kqueue.control` for up to `RELOAD_POLL_INTERVAL` (2s); setting the stop Event does not wake them, contrary to the comment. `deinit` joins three watchers sequentially (5s cap each) then the db worker; rc sends KILL at 5s.
- Scenario: normal stop on pfSense with each watcher just entered `wait(2)`.
- Consequence: routine restart SIGKILLs the process in `deinit`, cutting a sqlite commit or applied-generation write; supervisor logs that TERM was ignored. Linux poll fallback wakes, so tests do not see it.
- Sources: runtime:7
- Cleanup: no

### R1-16 Sequential `deinit` joins exceed the rc 5s TERM-to-KILL budget
- `pfb_unbound.py:3970-4024` (five `join(timeout=5)`), `pfblockerng.inc:4087`; `frontend.stop()` first (`pfb_dns_proxy.py:760`)
- What is wrong: `deinit` can block up to 5s per watcher; a reload watcher inside `rebuild_and_swap` does not return to its wait until the build ends, so the first join can consume the whole budget.
- Scenario: restart during a list rebuild, or any watcher slow to see the stop event.
- Consequence: SIGKILL inside `deinit`; observer path already unlinked so reports drop until the new process binds; sqlite and log listener get no clean close, forcing the corrupt-DB recovery path.
- Sources: limits:17
- Cleanup: no

### R1-17 stderr replacement can recurse until the process dies
- `pfb_unbound.py:1593`; guard `pfb_dns_proxy.py:104` (`ensure_stderr_sink`)
- What is wrong: after `init_standard` replaces `sys.stderr` with `log_stderr`, a log write whose handler fails writes back into that stderr. The sink is installed only when `/var/log/pfblockerng` fails `os.access(W_OK)`; a failed `py_error.log` open is swallowed and stderr is replaced anyway. Dedup only stops identical consecutive strings.
- Scenario: directory writable but `py_error.log` cannot be created or appended (ENOSPC, path is a directory). Next `sys.stderr.write` goes to `logger.log`; `lastResort` or `handleError` writes to `sys.stderr` again.
- Consequence: `RecursionError` (confirmed on 3.13 with a handler-less logger), proxy dies, `daemon -r -R 5` restarts it, DNS keeps dropping.
- Sources: runtime:1
- Cleanup: no

### R1-18 Starting without `--user` imports `/var/unbound` code as root
- `pfb_dns_proxy.py:19` (default keep root), `:736`; `unbound_shim.py:442`; default `--module-dir` `:676`
- What is wrong: with `--user` omitted the module import runs as the starting uid (root when binding 53) from a directory the unbound user can write.
- Scenario: a non-root writer replaces `pfb_unbound.py` there; someone starts the proxy without `--user` (rc does pass `--user unbound`).
- Consequence: that file runs as root.
- Sources: limits:15
- Cleanup: no

### R1-19 DoT reads `config.xml` without the writers' lock
- `pfsense_dot.py:66` (`ET.parse`), key read `:83`; lock `PFB_DNSBL_CONFIG_LOCK` `pfblockerng.inc:3567`
- What is wrong: `read_settings` takes no lock while PHP writers hold one across read-modify-write.
- Scenario: a settings save rewrites `config.xml` during `_dot_setup`.
- Consequence: torn file gives `DotConfigError` (DoT off, plain DNS up) or a torn certificate is loaded. Depends on whether `write_config` publishes by rename.
- Sources: limits:16
- Cleanup: no

## Synthesized replies and the SafeSearch chase

### R1-20 Local replies replace the client's OPT (no version/cookie echo, no BADVERS)
- `pfb_dns_proxy.py:245` (`_edns_for`), used by `_error`, `_answer`, chase
- What is wrong: proxy-built messages carry an empty OPT (1232, DO only, version 0); version, cookie, ECS, padding not copied; non-zero EDNS version not answered with BADVERS.
- Scenario: client sends EDNS version > 0 or a cookie; name answered locally (DNSBL, SafeSearch, noAAAA, FORMERR, SERVFAIL).
- Consequence: version probe gets NOERROR/NXDOMAIN instead of BADVERS; a cookie-requiring client ignores the block/SafeSearch answer and retries or fails.
- Sources: runtime:8
- Cleanup: no

### R1-21 Synthesized UDP answers are not sized to the client's payload limit
- `pfb_dns_proxy.py:256-260` (`_answer`/`_error`), `:583-584` (`sendto`); `dnswire.py:123-125` (`make_opt` 1232)
- What is wrong: nothing reads the client's OPT size or compares `len(reply)` to 512; proxy-built replies are sent whole with TC clear (relay path is fine).
- Scenario: a non-EDNS (512) or small-size client gets a chase result or long TXT above its limit.
- Consequence: datagram dropped by path or stub; stubs that retry only on TC fail the lookup.
- Sources: boundaries:3
- Cleanup: no

### R1-22 SafeSearch chase drops CD and ignores the chase reply's TC
- `pfb_dns_proxy.py:399`; `_edns_for` `:245`
- What is wrong: chase query sets only RD and an OPT (1232, client's DO); CD not copied; chase reply TC ignored; answer RRs pasted into the client message under QR/RD/RA with no TC.
- Scenario: client set CD and target is bogus, so Unbound SERVFAILs and the module answers the baked IP; or target answer exceeds 1232 and Unbound truncates but an A/AAAA remains.
- Consequence: CD client gets the baked address instead of the target's records; truncated-chase client gets a partial address set that looks complete and never retries over TCP.
- Sources: runtime:4
- Cleanup: no

### R1-23 Unparseable chase reply gives SERVFAIL instead of the baked SafeSearch fallback
- `pfb_dns_proxy.py:401`; outer `except Exception` `:377`
- What is wrong: `WireError` from `dnswire.parse` escapes `_chase_cname` and becomes SERVFAIL; parseable empty/failed chase replies do use the baked fallback.
- Scenario: SafeSearch CNAME redirect and Unbound's chase reply has a non-backward pointer, reserved label type, or rdata `_expand_rdata` rejects.
- Consequence: client gets SERVFAIL instead of the baked SafeSearch address.
- Sources: runtime:5
- Cleanup: no

### R1-24 CNAME targets are not re-checked by NEW-only module policy
- `pfb_unbound.py:7407-7510` (noAAAA, SafeSearch, legacy TXT only on NEW/PASS) vs `pfb_dns_proxy.py:353-374`; chase `:384-404`
- What is wrong: inside Unbound the iterator re-enters the module with NEW for each CNAME target; the proxy runs NEW once for the original qname, and the chase calls `forward` directly. DNSBL still runs on MODDONE.
- Scenario: noAAAA on, client asks AAAA of an unlisted name CNAMEing to a listed one; or SafeSearch target reached via CNAME from a non-SafeSearch name.
- Consequence: client gets the real AAAA (noAAAA missed) or real address (SafeSearch missed). Depends on Unbound's iterator calling NEW per target in the shipped version.
- Sources: boundaries:2
- Cleanup: no

### R1-25 Shim `qname_list` keeps an embedded NUL that Unbound truncates
- `unbound_shim.py:179-181`; `get_tld` `pfb_unbound.py:2758-2763`
- What is wrong: Unbound's `GetNameAsLabelList` uses `PyString_FromString`, stopping at the first 0 byte; the shim keeps `\x00` inside the label string.
- Scenario: query whose TLD label is `com\x00`.
- Consequence: Unbound sees TLD `com` and TLD-allow/HSTS match; the proxy sees `com\x00`, the rule misses, and the name can be blocked or VIP-sinkholed where Unbound would allow or null it.
- Sources: boundaries:6
- Cleanup: no

### R1-26 Cache and local reply callbacks never fire
- `pfb_dns_proxy.py:406-418`; registrations `unbound_shim.py:103-107`, required by `pfb_unbound.py:1562-1568`
- What is wrong: only `reply_servfail` and `reply` are fired; `reply_cache`/`reply_local` never are, so `m_type` `cache`/`local` and the cache TTL rewrite (`pfb_unbound.py:3637-3643`) never happen.
- Scenario: `python_reply` on; Unbound answers from cache or local-data.
- Consequence: `dns_reply.log` labels those answers `reply`; consumers splitting cache hits see a different stream than in-Unbound. Decisions unchanged.
- Sources: boundaries:7
- Cleanup: no

### R1-27 Legacy DNS-TXT control authorized only by loopback source
- `pfb_unbound.py:7478`, `disable` `:3743`; proxy stamps peer `pfb_dns_proxy.py:530`, mapped-v4 unmapped `:163`; loopback listeners `pfblockerng.inc:4037`
- What is wrong: with `python_control_legacy` and `python_control` on, any query from 127.0.0.1/::1 runs control commands; any local user can send to `127.0.0.1:53`.
- Scenario: operator re-enables legacy transport; a local user queries TXT `python_control.disable.<seconds>`.
- Consequence: DNSBL off for every client up to 3600s; `addbypass` inserts arbitrary IPs into `gpListDB`. Default off.
- Sources: limits:14
- Cleanup: no

### R1-28 `decisiondb_max <= 0` disables eviction for the process lifetime
- `pfb_unbound.py:6511` (`if 0 < self.maxsize < len(self._d)`), default `:1693`, ini `:1915`
- What is wrong: `getint` allows 0 or negative, which disables eviction while `operate` stores every qname.
- Scenario: `MAIN.decisiondb_max = 0`, clients query unique names.
- Consequence: proxy RSS grows until restart or OOM (long-lived daemon).
- Sources: limits:13
- Cleanup: no

## Upstream observer

### R1-29 Oversized or many-option upstream reports are lost (receiver caps and FreeBSD dgram limit)
- `pfb_upstream_observer.py:84-94` (every option hex-encoded, `OSError` swallowed); `pfb_dns_proxy.py:271`, caps `:95-96` (`MAX_REPORT_OPTIONS = 8`, `MAX_REPORT_OPTION_HEX = 8192`)
- What is wrong: the sender copies all EDNS options uncapped; the receiver drops the whole report when it has > 8 options or > 8192 hex digits, and on FreeBSD (`net.local.dgram.maxdgram` 2048 by default, from memory) a ~1 KiB padding option already makes `sendto` fail. Caps run after `json.loads` on the event loop; the first malformed report sets `_malformed_reported`, so later drops are silent.
- Scenario: forwarding mode; upstream reply carries padding (padded DoT upstreams), 9+ options, or one large option alongside an EDE 15/17 or NXRA block signal.
- Consequence: `inplace_cb_query_response` never runs; the upstream block is not logged and the Upstream counter does not move; a repeated oversized option blinds detection. Linux tests accept larger datagrams and stay green.
- Sources: limits:9, boundaries:5
- Cleanup: no

### R1-30 Observer socket: unlink-by-path on stop and umask window between bind and chmod
- `pfb_dns_proxy.py:437-447` (lstat, unlink, bind, `chmod 0600`), `:453` (except closes fd, no unlink), `:494` (`stop()` unlinks path)
- What is wrong: socket identity is the path, so `stop()` unlinks whatever is there, including a newer process's socket. `bind` uses the process umask and `chmod` comes later; a failure after bind leaves the path at umask mode.
- Scenario: two proxies overlap (double restart or manual start) and the older one's `stop()` removes the live socket; or umask `002`/`000` lets another local user `sendto` a well-formed report during the window (umask `022` gives 0755, not usable).
- Consequence: survivor's observer path disappears, reports get `ENOENT` until a later start; during the window another uid can forge an upstream-block log line and Upstream counter increment.
- Sources: limits:11, runtime:10
- Cleanup: no

### R1-31 Any same-uid process can forge upstream-block reports
- `pfb_dns_proxy.py:447`, `:267`, `_ObserverServer.datagram_received` `:595`; empty client logged as 127.0.0.1 `pfb_unbound.py:3300`, `test_upstream_observer.py:222`
- What is wrong: authorization is uid-only (`unbound`); `_upstream_report` checks types and sizes, not provenance; JSON and `bytes.fromhex` run on the event loop before caps.
- Scenario: a local process running as `unbound` sends a datagram with empty client, chosen qname and EDE 15, or a socket-buffer-sized blob.
- Consequence: forged `dnsbl.log` upstream-block row attributed to localhost or any chosen IP; Upstream counter moves; large datagrams parsed on the DNS thread.
- Sources: limits:10
- Cleanup: no

### R1-32 Observer client string may not be a bare IP, silently dropping reports
- `pfb_upstream_observer.py:85`; check `pfb_dns_proxy.py:279`
- What is wrong: sends `str(reply_list.query_reply.addr)`; the proxy keeps the report only if empty or `ipaddress.ip_address` accepts it. Scope id, brackets or `host#port` raise `ValueError`; drops after the first are silent.
- Scenario: Unbound's pythonmod string form of `query_reply.addr` is not a bare IP (unverified).
- Consequence: upstream-block logging and counter never run; resolution unchanged.
- Sources: runtime:12
- Cleanup: no

## Operator signals

### R1-33 Overload warnings re-arm only when the pool fully empties
- `pfb_dns_proxy.py:553` (`tcp_overloaded`), `:587` (`udp_overloaded`); log `:508`, `:568`
- What is wrong: the once-per-episode flag clears only at zero, not when the count drops below the cap.
- Scenario: one long-lived TCP/DoT client (or one in-flight UDP query) remains; a burst hits 128, drains to 127, a later burst hits 128 again.
- Consequence: later refusals/drops are silent; the operator's only signal does not fire again.
- Sources: limits:12
- Cleanup: no

### R1-34 DoT context does not select ALPN `dot`
- `pfsense_dot.py:97-114` (line 100 sets TLS 1.2 minimum; no `set_alpn_protocols`)
- What is wrong: RFC 7858 identifier `dot` is never selected; Unbound 1.23's `dot_alpn_select_cb` acks it when offered.
- Scenario: `--dot` (PHP turns Resolver DoT off and hands 853 to the proxy); a client that requires the server to ack `dot`.
- Consequence: that client's DoT handshake fails; plain DNS on 53 still works.
- Sources: runtime:9, boundaries:4
- Cleanup: no

### R1-35 DNS-redirect NAT keeps port 53 when the proxy listens elsewhere
- `pfblockerng.inc:889-911` (literal `53`), called from `pfblockerng_apply.inc:3258-3262`; proxy port `pfblockerng.inc:4042-4061`
- What is wrong: proxy mode retargets the IPv4 redirect at `{iface}ip` but keeps port 53, while the proxy listens on the Resolver Listen Port.
- Scenario: DNS Redirect on, proxy on, Listen Port 1053; LAN client queries port 53.
- Consequence: redirected queries hit `{iface}ip:53`, where nothing listens; lookups fail.
- Sources: boundaries:8
- Cleanup: no

## Stated intent versus the code

### R1-36 Issue's pfB-DNS tab and proxy-without-DNSBL mode are not what ships
- `pfb-issues.md` (#3515 amended 2026-10-18, modes table) vs `pfblockerng_dnsbl.php:2872`, `pfblockerng.inc:4061`, `pfblockerng_apply.inc:3154-3158`, `pfblockerng.inc:12532-12534`; docstring `pfb_dns_proxy.py:18`
- What is wrong: the issue decides on a top-level pfB-DNS tab independent of DNSBL and a proxy-on/DNSBL-off forward-only mode; the head adds a checkbox under DNSBL, never passes `--no-module`, and disabling DNSBL restores the Resolver. The PR body describes the checkbox; issue and PR disagree; docstring names the missing mode.
- Scenario: operator follows the issue decision or turns DNSBL off expecting forwarding to continue.
- Consequence: the described mode does not exist on this head.
- Sources: intent:1
- Cleanup: no

### R1-37 `--no-module` path is unreachable from production
- `pfb_dns_proxy.py:18`, `:687`, `:736`, `resolve` `:347-352`; `tests/dns_proxy/test_no_module.py`
- What is wrong: the flag, the `module is None` branch and its test file are not reached; the rc always boots the module.
- Scenario: n/a.
- Consequence: dead flag, branch, docstring paragraph and test module (or the rc should pass the flag).
- Sources: intent:2
- Cleanup: yes

### R1-38 "Behaviour unchanged with the setting off" is false: service row always registered
- `pfb-body.md` opening, #3515 verification vs `src/usr/local/pkg/pfblockerng.xml:49-53`, `docs/misc/architecture-notes.md:483`
- What is wrong: `pfb_dns_proxy` service is registered unconditionally, so Status > Services shows a stopped row for users who never enable it.
- Scenario: install/upgrade with the toggle off.
- Consequence: service list differs from pre-feature; "unchanged"/"byte-identical" claims are false.
- Sources: intent:3
- Cleanup: no

### R1-39 Docs say disabling DNSBL puts the module back in Unbound; it does not
- `docs/misc/architecture-notes.md:387-390`, #3515 vs `pfblockerng_apply.inc:3154-3158`, `pfblockerng.inc:12532-12534`
- What is wrong: `$module` is true only with mode enabled, proxy off and snapshot clear; DNSBL off, package disable or uninstall set mode `disabled` and remove the python keys.
- Scenario: DNSBL on, proxy on, then disable DNSBL or remove the package.
- Consequence: the joined sentence is false on every path but toggle-off with DNSBL still on.
- Sources: intent:4
- Cleanup: no

### R1-40 Architecture notes omit refused moves (port 5354, `port:` line)
- `docs/misc/architecture-notes.md:390-394` vs `pfblockerng.inc:12433-12452`
- What is wrong: notes list only 5353 cases; code also refuses Listen Port 5354, `interface:` lines on 5354, and any `port:` in custom options (PR body and help text name them).
- Scenario: Listen Port 5354 or a `port:` custom option, toggle on.
- Consequence: move refused with a "DNSBL blocks nothing" notice the notes do not explain.
- Sources: intent:5
- Cleanup: no

### R1-41 Notes say non-zero exit only when nothing binds; `DropError` also exits 1
- `docs/misc/architecture-notes.md:435-436` vs `pfb_dns_proxy.py:765-770`, `serve` `:723`, `:734-735`
- What is wrong: `main()` returns 1 for unknown `--user` or refused setuid/setgid too.
- Scenario: `--user` names an account not in the password database.
- Consequence: a missing `unbound` account looks like a bind failure to a reader trusting the notes.
- Sources: intent:7
- Cleanup: no

### R1-42 `_MAX_HOPS` comment conflates pointer hops with label count
- `dnswire.py:77`, `:201-225`; FORMERR at `pfb_dns_proxy.py:341-344`
- What is wrong: comment says >127 pointers cannot be a compressed name because a name has ≤127 labels; a pointer chain is not a label count.
- Scenario: qname reached via 128 backward pointers onto a normal name.
- Consequence: a valid compressed name gets FORMERR; the comment's reason is not what the check implements.
- Sources: intent:12
- Cleanup: no

### R1-43 Observer module lacks future import and type hints required by project rule
- `pfb_upstream_observer.py:24`, functions `:47`, `:60`, `:66`, `:70`, `:80`
- What is wrong: `.agents/context/lang-python.md` requires `from __future__ import annotations` and annotated new functions; the other five `dns_proxy/` modules comply.
- Scenario: n/a.
- Consequence: rule violation in a new file.
- Sources: intent:9
- Cleanup: no

### R1-44 `serve()` hooks and `Frontend` cap overrides exist only for tests
- `pfb_dns_proxy.py:707-711` (`stop`, `on_ready`), `Frontend.__init__` `:303-304` (`max_udp_inflight`, `max_tcp_clients`)
- What is wrong: production `main()` never passes them; only tests use non-default caps.
- Scenario: n/a.
- Consequence: over-built production surface; tests could patch constants or signal the process.
- Sources: intent:11
- Cleanup: yes

## Tests and CI

### R1-45 Fixed sleeps used as coordination in hostile tests
- `tests/dns_proxy/test_hostile.py:166-167`, `:292`
- What is wrong: `.agents/policy/testing.md` "Synchronize" forbids fixed sleeps as coordination and absence assertions without a drain barrier; the in-flight test sleeps 0.3s "so the dropped six must not trickle in late", the TCP-reopen test sleeps 0.1s for the upstream close.
- Scenario: n/a (rule).
- Consequence: absence asserted without a barrier; should use a drain/close signal.
- Sources: intent:8
- Cleanup: no

### R1-46 `hang_guard` raises plain `TimeoutError`: not a distinct STUCK report, no reaping, and swallowed by the code under test
- `tests/dns_proxy/hang_guard.py:19-23`; handlers `pfb_dns_proxy.py:541`, `:626`
- What is wrong: the SIGALRM watchdog raises `TimeoutError("test exceeded Ns: hung?")`, not the policy's distinct `STUCK/ENVIRONMENT` marker, and does not reap children or Docker containers. The TCP handler, `_forward_udp` and `asyncio.wait_for` catch `TimeoutError` as idle timeout or silent upstream.
- Scenario: a test is stuck inside one of those waits when the 60s alarm fires.
- Consequence: the hung server closes the connection or returns SERVFAIL and a "must not hang" test passes; stuck runs are not reported distinctly; owned work may be left running.
- Sources: intent:10, tests-ui:14
- Cleanup: no

### R1-47 No-module real-process privilege-drop skips are not on the skip allowlist
- `tests/dns_proxy/test_privilege_drop.py:254`, `tests/skip-allowlist.txt:80`; checker `scripts/check_skip_allowlist.py:91`; CI `.github/workflows/test.yml:158`, `:168`
- What is wrong: `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody|root]` is `NEEDS_ROOT` and unlisted (the with-module sibling is listed).
- Scenario: GitHub pytest job runs as non-root.
- Consequence: skip gate fails the pytest job; the behaviour is never executed there.
- Sources: tests-ui:1
- Cleanup: no

### R1-48 Free-port sampling races under xdist
- `tests/dns_proxy/dot_helpers.py:23`, `test_integration_unbound.py:149`, `:189`, `:360`, `test_dot.py:222`; `-n auto` `pyproject.toml:112`
- What is wrong: bind `127.0.0.1:0`, read port, close, then a host-network Unbound or DoT listener binds it later.
- Scenario: two workers sample and close the same port, then both bind.
- Consequence: Unbound fails to start (module errors) or two tests share one Unbound and see each other's answers: false red or false green.
- Sources: tests-ui:2
- Cleanup: no

### R1-49 Concurrent cold Docker builds within the 20-minute job limit
- `tests/dns_proxy/test_integration_unbound.py:177`, `test_unbound_clause_shape.py:85`; build allowance `test_integration_unbound.py:49`; job limit `.github/workflows/test.yml:104`
- What is wrong: each module and xdist worker runs `docker build -t pfb-dns-frontend-unbound:trixie-py` on a cache miss (900s allowance); workflow assumes a Docker daemon.
- Scenario: cold job, several workers building the same tag at once.
- Consequence: a build fails or retags under the other and the suite goes red, or the job is killed at 20 minutes with no result.
- Sources: tests-ui:3
- Cleanup: no

### R1-50 `--timeout` wiring and default untested
- `pfb_dns_proxy.py:678`, `:741`; `test_frontend_e2e.py:392`
- What is wrong: no test reads `args.timeout` or passes `--timeout` to `serve`/the process; the defaults test omits it.
- Scenario: `serve()` stops passing `args.timeout`, or the default changes.
- Consequence: the documented knob does nothing; clients hang the `Frontend` default; tests stay green.
- Sources: tests-ui:4
- Cleanup: no

### R1-51 CD and AA bits on synthesized replies unpinned
- `pfb_dns_proxy.py:250`, `:257`; `test_frontend_e2e.py:69`, `:96`
- What is wrong: assertions mask `QR|RD|RA` only; no test sends CD.
- Scenario: CD term removed or AA OR'd unconditionally.
- Consequence: CD clients get answers with CD clear, or every synthesized answer is marked authoritative; validators may reject the VIP; tests stay green.
- Sources: tests-ui:5
- Cleanup: no

### R1-52 No IPv6 listen/serve test
- `pfb_dns_proxy.py:204`; `test_frontend_e2e.py:402`
- What is wrong: IPv6 coverage is parser, hand-built tuples and header vectors; nothing binds IPv6, accepts a query, or checks the header from a real 4-tuple peername.
- Scenario: `--listen ::1` on the appliance.
- Consequence: IPv6 DNS broken or wrong client address, tests green.
- Sources: tests-ui:6
- Cleanup: no

### R1-53 UDP overload warning re-arm untested
- `pfb_dns_proxy.py:567`, `:587`; `test_hostile.py:146` vs TCP `test_connection_limits.py:221`
- What is wrong: TCP has a second-burst test; UDP asserts one warning for one flood only.
- Scenario: `udp_overloaded` never cleared; later floods drop silently.
- Consequence: operator sees one line for the process life; tests green.
- Sources: tests-ui:7
- Cleanup: no

### R1-54 ICMP fast-fail (`error_received`) untested
- `pfb_dns_proxy.py:608`, `:626`; `test_frontend_e2e.py:456`, `test_hostile.py:387`
- What is wrong: tests only use silent or wrong-id upstreams and wait out the timeout; removing `error_received` still passes.
- Scenario: Unbound down, connected UDP socket gets `ECONNREFUSED`.
- Consequence: every query waits the full 5s holding a slot; clients see multi-second timeouts during restarts.
- Sources: tests-ui:8
- Cleanup: no

### R1-55 Shared TCP/DoT cap untested
- `pfb_dns_proxy.py:523`; `tests/dns_proxy/test_connection_limits.py:6`
- What is wrong: scenarios run on TCP or DoT listeners separately, never both at once.
- Scenario: listeners get separate counters or DoT stops consulting the set.
- Consequence: 256 connections or uncapped DoT; tests green.
- Sources: tests-ui:9
- Cleanup: no

### R1-56 Idle/handshake timeout duration unpinned
- `pfb_dns_proxy.py:85`, handshake `:536`; `test_connection_limits.py:245`, `test_frontend_e2e.py:441`
- What is wrong: tests assert the constant and that a patched-0.2s close happens before the watchdog, not how long it took; reuse test sends back-to-back.
- Scenario: `wait_for` uses a small literal instead of `TCP_IDLE_TIMEOUT`/`TLS_HANDSHAKE_TIMEOUT`.
- Consequence: TCP/DoT clients reset after milliseconds of silence; tests green.
- Sources: tests-ui:10
- Cleanup: no

### R1-57 Upstream-signature row count unpinned on retry signatures
- `tests/dns_proxy/test_integration_unbound.py:589`, `:540`
- What is wrong: for `retried=True` (EDE on SERVFAIL/REFUSED) the test checks the set of rows and skips the length check.
- Scenario: proxy logs once, or logs per retry plus extras.
- Consequence: Upstream counter and `dnsbl.log` under/over-count; test green.
- Sources: tests-ui:11
- Cleanup: no

### R1-58 Unparseable chase reply path untested
- `pfb_dns_proxy.py:401`; `test_frontend_e2e.py:248` covers only the ordinary defer path
- What is wrong: no test feeds garbage as the chase reply.
- Scenario: chase parse starts swallowing `WireError` and returns the planted CNAME as finished.
- Consequence: SafeSearch client gets success for a truncated target reply; tests green.
- Sources: tests-ui:12
- Cleanup: no

### R1-59 Wall-clock 50ms bound on reject tests
- `tests/dns_proxy/test_hostile.py:38`, `:113`
- What is wrong: correct rejects must finish under 0.05s including `asyncio.run` and `Frontend` construction, on runners also doing `-n auto` and Docker.
- Scenario: a loaded worker stalls past 50ms.
- Consequence: a correct parser fails the suite (flaky).
- Sources: tests-ui:13
- Cleanup: no

### R1-60 Bad `--upstream` `parser.error` path untested
- `pfb_dns_proxy.py:689`
- What is wrong: only `parse_hostport` is tested directly; `parse_args` exit 2 with usage is not.
- Scenario: `parse_args` stops checking; operator passes `--upstream nope`.
- Consequence: traceback exit or bad start; supervisor restart every 5s flaps LAN DNS.
- Sources: tests-ui:15
- Cleanup: no

## Counts

- Raw candidates read: runtime 13, limits 17, boundaries 8, intent 12, tests-ui 15. Total 65.
- Distinct entries: 60 (merges: R1-1, R1-29, R1-30, R1-34, R1-46).
- Verified: every raw candidate id appears in exactly one entry's Sources.
