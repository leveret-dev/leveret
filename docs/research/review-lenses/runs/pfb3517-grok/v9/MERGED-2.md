# Merged findings, run 2

Inputs: `out9-grok/2/{runtime,limits,boundaries,intent,tests-ui}.md` (prewalk files ignored). Paths are relative to `src/usr/local/pkg/pfblockerng/` unless they start with `tests/` or another top-level directory. Nothing judged, nothing dropped. Closing rows in tests-ui are numbered `closing-1` .. `closing-5` in report order.

## R2-1. Non-zero opcode bypasses the module, the record cap, and the cheap reject path

- Where: `dns_proxy/pfb_dns_proxy.py:337` (branch in `resolve`, `:331-338`)
- What is wrong: after the 12-byte and QR checks, any opcode other than 0 is forwarded to Unbound as-is. `pfb_unbound.py`, `MAX_QUERY_RRS` and `dnswire.parse` never see it. The `resolve` comment says a hostile packet costs a constant before parse; that is false for opcodes 1-15.
- Scenario: a client sends a question for a DNSBL-listed name with opcode STATUS, IQUERY, NOTIFY or UPDATE (QR clear, header >= 12 bytes), or a hostile UDP client sends a full-size datagram with a non-zero opcode (the 8-RR ceiling is not applied).
- Consequence: DNSBL, SafeSearch and noAAAA do not run; the client gets whatever Unbound answers (FORMERR/NOTIMPL instead of the sinkhole, or the real address if Unbound answers with data). Each such packet holds an upstream socket and an inflight slot for up to `--timeout`, and Unbound parses a payload the proxy refused to bound. To settle the Unbound half: one packet per non-zero opcode for a listed name against the installed resolver config.
- Sources: runtime:1, limits:3
- Cleanup: no

## R2-2. Proxy-built replies replace the client's OPT with an empty one (cookie, ECS, NSID dropped)

- Where: `dns_proxy/pfb_dns_proxy.py:245` (`_edns_for`), `dns_proxy/dnswire.py:123` (`make_opt`); used by `_error` (`:250`) and `_answer` (`:256`)
- What is wrong: a reply the proxy builds (DNSBL sinkhole, NODATA SOA, SafeSearch, NXDOMAIN, FORMERR, SERVFAIL) keeps only the client's DO bit and emits an empty OPT advertising UDP size 1232. COOKIE, ECS, NSID, padding and any other option are not echoed; `opt.rdata` and `opt.rclass` are never read. A relayed Unbound reply keeps Unbound's OPT. (runtime:2 also covers the EDNS version and UDP-size/TC aspects of this same code; see R2-3 and R2-4.)
- Scenario: a stub that sends an EDNS cookie (systemd-resolved does by default) queries a name the module answers itself.
- Consequence: RFC 7873 §5.2 says a response to a query with a COOKIE must carry one. A client that drops or retries cookieless responses never accepts the sinkhole and times out instead of being blocked; others lose cookie binding on exactly the forged answers. ECS is dropped. To settle: one query with a cookie, module returns a sinkhole, compare OPTs.
- Sources: runtime:2, boundaries:1
- Cleanup: no

## R2-3. Proxy-built UDP answers ignore the client's payload size and never set TC

- Where: `dns_proxy/pfb_dns_proxy.py:256-260` (`_answer`), `:250` (`_error`), `:384-404` (chase assembly), `:583-584` (`sendto`); `dns_proxy/dnswire.py:123-125`, `:17` (TC)
- What is wrong: `_answer` and the chase encode a full message and `sendto` it. The client's EDNS UDP size (`RR.rclass` of the OPT) is not read, TC is never set, and `make_opt` always advertises 1232 even when the client offered 512. Relayed Unbound replies are sized by Unbound and can carry TC.
- Scenario: a UDP client advertising 512 (or sending no OPT) hits a SafeSearch CNAME redirect (planted CNAME plus chased answers fetched with a 1232-byte OPT), a long legacy `python_control` TXT, or a long qname plus SOA. DNSBL A/AAAA sinkholes are small and stay under 512.
- Consequence: the datagram exceeds what the client accepts, with no TC to push it to TCP; a client or path that enforces the size discards it and the lookup times out.
- Sources: boundaries:2, limits:10
- Cleanup: no

## R2-4. A second OPT or a non-zero EDNS version is answered as a normal query

- Where: `dns_proxy/pfb_dns_proxy.py:336` (header checks), `:245` (`_edns_for` keeps the first OPT, DO only)
- What is wrong: the query's EDNS version is never read and multiple OPTs are not rejected. RFC 6891 requires FORMERR for more than one OPT and BADVERS (extended rcode 16) for an unsupported version.
- Scenario: a query with two OPT RRs (hostile), or one OPT with version nibble != 0 (latent).
- Consequence: the proxy returns NOERROR/NXDOMAIN/SERVFAIL with a version-0 OPT; a future EDNS client accepts a normal answer instead of falling back, or rejects it and times out. To settle: what the shipped Unbound's `error_encode` path does for these cases.
- Sources: boundaries:11
- Cleanup: no

## R2-5. SafeSearch chase: truncated reply treated as complete; chase drops client ECS/CD/size

- Where: `dns_proxy/pfb_dns_proxy.py:384` (`_chase_cname`), `:399-402`; `_forward_udp` `:613`
- What is wrong: the chase is a new message (RD forced, random id, `_edns_for` of the client query: DO only, size 1232, CD clear). The code takes `.answers` of whatever `forward` returns and never looks at TC (the `DnsMsg` is built from the planted CNAME's flags, `:402`); `_forward_udp` has no TCP retry. Detail only runtime:3 had: the client's ECS, cookie, CD and UDP size are not carried onto the chase.
- Scenario: duckduckgo-style (`A == "cname"`) SafeSearch entry over UDP where the target answer does not fit (DNSSEC RRs, or no client EDNS so Unbound answers in 512 octets with TC); or the client sent ECS/CD.
- Consequence: a partial answer is what the module's second pass sees. If an A/AAAA fit, that incomplete set reaches the client with no TC; if not, the module falls through to the baked IP (`pfb_unbound.py:7362`) although the chase never completed. Without ECS/CD, Unbound resolves the target in the resolver's view, so a geo-dependent target address can be wrong for the client. To settle: a target whose UDP answer sets TC with the A record past the truncation point.
- Sources: runtime:3, boundaries:3
- Cleanup: no

## R2-6. An unparseable chase reply becomes SERVFAIL instead of the baked SafeSearch address

- Where: `dns_proxy/pfb_dns_proxy.py:401` (`dnswire.parse(wire).answers` in `_chase_cname`), caught by `resolve`'s `except Exception` at `:377`
- What is wrong: the parse is not caught inside `_chase_cname`. Silence (`wire is None`) and an empty NOERROR reach `safesearch_cname_redirect`, which answers with the baked address; an unparseable body raises, sets `MODULE_ERROR`, and `_send` emits SERVFAIL. The comment on `:401` calls this SERVFAIL; the module's own contract for "no address" is the baked IP (`_safesearch_baked_fallback`).
- Scenario: the chase forward returns bytes `dnswire.parse` rejects (forward pointer, rdata length a RFC 1035 layout does not consume, reserved label type, non-DNS bytes).
- Consequence: the client gets SERVFAIL; the module's fallback never runs because the second MODDONE never runs. boundaries found no such Unbound output by inspection (Unbound compresses backwards, matching the pointer check at `dnswire.py:222`).
- Sources: runtime:4, boundaries:13
- Cleanup: no

## R2-7. Reused upstream TCP connection retries on a slow answer, not only on idle close

- Where: `dns_proxy/pfb_dns_proxy.py:642` (`_TcpUpstream.__call__`, retry path `:655-658`)
- What is wrong: on a reused connection every `OSError`, `IncompleteReadError` and `TimeoutError` closes the socket and resends the query. The "closed while idle" case the comment describes and a slow answer share that path.
- Scenario: second query on one client TCP/DoT connection, Unbound up, first response slower than `--timeout` (default 5s); the write already drained.
- Consequence: the in-flight query is abandoned, a copy goes out on a new connection, and the client waits about two timeouts before SERVFAIL if the retry also expires. Unbound may still answer the first copy after it was closed. UDP (`_forward_udp`, `:613`) does not retry.
- Sources: runtime:5
- Cleanup: no

## R2-8. `storeQueryInCache` is a no-op that returns True, so SafeSearch CNAME is re-chased on every query

- Where: `dns_proxy/unbound_shim.py:110` (`storeQueryInCache`), `:114` (`invalidateQueryInCache`); module side `pfb_unbound.py:7373`, `:7353-7354`; proxy chase `dns_proxy/pfb_dns_proxy.py:375`
- What is wrong: the store keeps nothing but reports success. The module therefore takes `MODULE_RESTART_NEXT` instead of the baked address, the proxy chases from `return_msg`, and the module's second-pass store of the finished answer (`no_cache_store = 0`) is also discarded. The shim header (`unbound_shim.py:7`) says the cache is a no-op.
- Scenario: repeated A/AAAA queries for a CNAME SafeSearch name (DuckDuckGo, Pixabay).
- Consequence: nothing is cached; every query pays the original lookup plus the chase. Inside Unbound the repeat is a message-cache hit that does not re-run `operate`. DNSBL blocks set `no_cache_store` anyway and are not affected.
- Sources: runtime:6, boundaries:4
- Cleanup: no

## R2-9. RRSIG grouping depends on record order

- Where: `dns_proxy/unbound_shim.py:210` (`_build_rrsets`)
- What is wrong: an RRSIG is attached only when its covered rrset is already in `by_key`. A leading RRSIG becomes its own rrset (`type_str` RRSIG) and increments `an_numrrsets`.
- Scenario: upstream answer whose first answer RR is the RRSIG and the second is the CNAME (or A).
- Consequence: `an_numrrsets > 1` turns on the DNSBL CNAME walk (`pfb_unbound.py:7538`) that the other order skips, so record order changes whether a CNAME target is blocked. `get_o_type` logs `rrsets[0]`, so the reply log type becomes RRSIG and the address/GeoIP column follows `convert_other` of the signature. To settle: Unbound's `parse_create_msg` on a leading RRSIG.
- Sources: runtime:7
- Cleanup: no

## R2-10. DoT serves a silently truncated CA chain

- Where: `dns_proxy/pfsense_dot.py:55` (`_ca_chain`), `:82` (`read_settings`), `server_context`
- What is wrong: the chain walk stops when `caref` is missing, points at a `<cert>` instead of a `<ca>`, or repeats, and the prefix is served without any log line.
- Scenario: `unbound/sslcertref` has a `caref` whose CA was removed or stored as a cert; `--dot` is on.
- Consequence: DoT listens, the error log says nothing, and a client lacking the missing intermediate fails the handshake. `test_dot.py` asserts the stop, locking in the silent partial chain.
- Sources: runtime:8
- Cleanup: no

## R2-11. Module work runs synchronously on the only event-loop thread with no deadline

- Where: `dns_proxy/pfb_dns_proxy.py:321-325` (`_operate`), `:357-376` (`resolve`); `pfb_unbound.py:5329-5344` (`_regex_timed_search`), `:3396-3408` (`_log_entry_direct`)
- What is wrong: `module.operate` is called synchronously before any await. Sockets, the upstream timer and the SIGTERM handler wait until it returns; `--timeout` only wraps the Unbound read. `_regex_timed_search` runs `pattern.search` to completion (with `time.thread_time` a slow pattern is evicted after one match; without it, after `REGEX_PERF_STRIKES` = 2). If the log queue never started, `_log_entry_direct` sleeps 0.25s up to four times per failed append on the caller.
- Scenario: a name hits a slow DNSBL regex the load-time gate admitted, a large list evaluation, the synchronous sqlite fallback, or `/var/log/pfblockerng` is unusable so every block log takes the sleep fallback.
- Consequence: every UDP, TCP and DoT client of the process stalls for the duration (Unbound would block one worker thread). A multi-second match overlaps the rc script's SIGKILL at 5s (`pfblockerng.inc:4087-4091`). The sleep fallback stalls about one second per log line. The no-deadline call is sure; an unbounded match depends on the gate admitting one.
- Sources: runtime:9, limits:4
- Cleanup: no

## R2-12. FORMERR is header-only, and legal queries with more than 8 other RRs are refused

- Where: `dns_proxy/pfb_dns_proxy.py:339-344` (`_error` on a `Message` with no questions)
- What is wrong: when `qdcount != 1`, the other section counts exceed 8, or `dnswire.parse` raises, the FORMERR carries the id and RD/CD with an empty question section.
- Scenario: a query with a well-formed question and a ninth additional RR, or a parsed question plus a truncated OPT.
- Consequence: a stub that matches the question as well as the id drops the FORMERR and retries until its own timeout. A legal query of that shape is refused instead of forwarded.
- Sources: runtime:10
- Cleanup: no

## R2-13. stderr logger can recurse when `py_error.log` cannot be opened

- Where: `dns_proxy/pfb_dns_proxy.py:104` (`ensure_stderr_sink`) with `pfb_unbound.py:1601` (`init_standard`)
- What is wrong: `ensure_stderr_sink` installs a stderr handler only when `/var/log/pfblockerng` is not writable. `init_standard` then points `sys.stderr` at a logger; `basicConfig` is a no-op once a root handler exists and adds no handler if both opens of `py_error.log` raise.
- Scenario: the directory exists and passes the access check, but opening the file still fails (disk full, path replaced by a directory, permissions changed after the check).
- Consequence: the last-resort handler writes to `sys.stderr`, which is that logger; a log line recurses until stack overflow during boot or the next log. To settle: boot with the directory writable and `py_error.log` impossible to open.
- Sources: runtime:11
- Cleanup: no

## R2-14. TCP upstream reply is not matched to the query

- Where: `dns_proxy/pfb_dns_proxy.py:653` (`_TcpUpstream` read); compare UDP id check `:605`
- What is wrong: the next length-prefixed message is taken as the answer with no id or question check. (The TCP half of limits:14 states the same; limits:14 is kept as R2-28 because its main claim is the UDP path.)
- Scenario: the reused stream holds a different message than the one just written (previous response left unread, or Unbound writes two messages).
- Consequence: that message is parsed as the answer, DNSBL/CNAME logic runs on it, and on the relay path the client gets those bytes, id and all; a stub that does not check the id accepts another name's answer. Latent while Unbound stays in lockstep.
- Sources: runtime:12
- Cleanup: no

## R2-15. Observer `deinit` leaves a closed socket in the global; re-init leaks the previous one

- Where: `dns_proxy/pfb_upstream_observer.py:60` (`deinit`), `:50` (`init_standard`), `:93`, `:96`
- What is wrong: `deinit` closes `_sock` but keeps the global; a second `init_standard` without `deinit` replaces the socket without closing it.
- Scenario: Unbound loads the script twice without `deinit`, or a callback runs between `deinit` and the next init.
- Consequence: a leaked datagram fd; `sendto` on the closed socket raises an `OSError` that is discarded, so reports vanish with no warning; the one-shot `_warned` flag stays set, so later unexpected exceptions are silent.
- Sources: runtime:13
- Cleanup: no

## R2-16. Shim `install` changes cwd and `uninstall` does not restore it

- Where: `dns_proxy/unbound_shim.py:449` (`install`), `:463` (`uninstall`)
- What is wrong: `install` chdirs to the module dir; `uninstall` leaves it.
- Scenario: a caller catches a failed boot or calls `shutdown`, then opens a relative path.
- Consequence: the path resolves under `/var/unbound` (or `--module-dir`). `main` exits after `shutdown`, so the daemon does not observe it.
- Sources: runtime:14
- Cleanup: no

## R2-17. The per-test alarm raises `TimeoutError`, which the proxy swallows

- Where: `tests/dns_proxy/hang_guard.py:22`; catchers in `dns_proxy/pfb_dns_proxy.py:541`, `:626`, `:653`
- What is wrong: the alarm raises `TimeoutError`, which the proxy treats as an ordinary client/upstream timeout. The guard also does not cover module-scoped fixtures (its own comment).
- Scenario: a test is stuck inside one of those handlers when `SIGALRM` fires; or a module-scoped Docker fixture in `test_integration_unbound.py` hangs.
- Consequence: the alarm is swallowed, the test continues, and a hang is not failed; a hung Docker fixture stalls the run. To settle: raise a `BaseException` from the alarm or arm it only around code that does not catch `TimeoutError`.
- Sources: runtime:15
- Cleanup: no

## R2-18. UDP and TCP/DoT budgets are global; one sender can take all of them

- Where: `dns_proxy/pfb_dns_proxy.py:89-90`, `:523-532` (`_tcp_client`), `:565-573` (`datagram_received`), latch `:586-588`, `:553-554`; listen set `pfblockerng.inc:4001-4038`
- What is wrong: `max_udp_inflight` (512) and `max_tcp_clients` (128, TCP and DoT combined) are process-wide; nothing counts per source. The overload flag clears only when the count reaches zero.
- Scenario: any host that can reach a listen address (resolver non-loopback addresses plus loopback) sends 512 forwarded queries (random names or a silent upstream), each holding a socket until `--timeout`, or opens 128 TCP/DoT connections kept alive by one query every 29s or parked in the 10s handshake.
- Consequence: every other client's new UDP queries are discarded with no answer, and every other TCP/DoT connection is closed unread. One leftover query suppresses the warning for later floods, so the log shows one line for the episode. Replies go to the UDP source, so a spoofed source turns the budget into a reflector. Tests never present two sources.
- Sources: limits:1
- Cleanup: no

## R2-19. Zero-length TCP frames keep a connection runnable forever

- Where: `dns_proxy/pfb_dns_proxy.py:537-543` (read loop), `:334-335` (`len(wire) < 12` return)
- What is wrong: a length of 0 is a complete frame: `readexactly(0)` returns immediately, `resolve` returns None, and the idle `wait_for` never expires while frames keep coming. No per-connection query cap.
- Scenario: a client holding one of the 128 slots writes a stream of `\x00\x00`.
- Consequence: that task stays runnable and the single event loop spends its time on it; other UDP, TCP, DoT and observer work runs only in the gaps. The slot is never freed. (runtime's walk notes a single zero-length frame leaves the client waiting until idle timeout, not filed.)
- Sources: limits:2
- Cleanup: no

## R2-20. Observer socket: mode applied after bind, and no sender authentication

- Where: `dns_proxy/pfb_dns_proxy.py:433-456` (`serve_observer`, `bind` then `os.chmod(path, 0o600)` at `:445-448`), `:420-431`; `dns_proxy/pfb_upstream_observer.py:80-94`; `pfb_unbound.py:3918-3942`
- What is wrong: the inode is created with the umask-derived mode and chmodded afterwards; no umask change, no `fchmod`, no peer-credential check. After chmod, any process with the owner's uid can `sendto` the path, or unlink it and bind its own socket; the proxy keeps the old fd and never notices. `os.chmod` follows symlinks. Header (`:32-34`) and docstring promise mode 0600.
- Scenario: (a) the proxy has dropped to `unbound` and cwd is `/var/unbound`, which `unbound` can write; another `unbound` process sends a forged `{"client","qname","qtype","flags","opts"}` NXRA/EDE report, or replaces `pfb_upstream.sock` and reads what Unbound sends. (b) A different local user sends during the bind-to-chmod window if the umask grants group/other write (a queued datagram is delivered after chmod). (c) Started without `--user`, root chmods a symlink swapped into an `unbound`-owned directory, setting an arbitrary target to 0600.
- Consequence: forged upstream-block rows for any client address and qname (EDE extra-text up to 4 KiB) and an inflated Upstream counter; or interception of every forwarded client address and qname while classification silently stops. With umask 022 the window is closed to other uids. To settle: the umask `daemon`/`pfb_python.sh` gives the process, and whether `/var/unbound` is traversable by others.
- Sources: limits:5, intent:8
- Cleanup: no

## R2-21. Observer drops reports silently on a full socket or an oversized datagram

- Where: `dns_proxy/pfb_upstream_observer.py:84-94` (`relay_upstream_response`)
- What is wrong: every EDNS option is hex-encoded with no cap and `sendto` on a non-blocking socket swallows every `OSError` (buffer full, message too big); only other exceptions warn, once. The proxy's `MAX_REPORT_*` caps apply only after receipt.
- Scenario: upstream responses arrive faster than the proxy drains `pfb_upstream.sock`, or one report exceeds the unix datagram limit.
- Consequence: those upstream blocks are not logged and the Upstream counter does not move; the operator gets no line.
- Sources: limits:6
- Cleanup: no

## R2-22. Stop can be SIGKILLed inside `deinit`

- Where: `dns_proxy/pfb_dns_proxy.py:487-503` (`stop`), `:759-762`; `pfb_unbound.py:3966-4027`, `:2975-2988`; `pfblockerng.inc:4067-4091`
- What is wrong: `stop` cancels only `self._tasks` (UDP); TCP/DoT handlers blocked in `_TcpUpstream` reads are not cancelled. `shutdown` then runs `deinit` on the loop thread: up to four `join(timeout=5)` and `_db_close` taking `_db_lock`, which `_db_run` holds across the sqlite connect. The rc script sends SIGKILL 5s after SIGTERM.
- Scenario: a restart while a DB worker is in `_db_connect`/`commit` (see R2-23), a watcher does not leave its wait, or a TCP client has an upstream read in flight.
- Consequence: the process is killed mid-`deinit`; the sqlite close and the observer unlink may not run; `daemon -r` starts a new process against the leftover state. To settle: a stop with the DB locked by another writer, checking whether the child is alive at tick 5.
- Sources: limits:7
- Cleanup: no

## R2-23. sqlite connect can wait 100000 seconds while holding the DB lock

- Where: `pfb_unbound.py:2941-2951`, `:2975-2988` (`_db_run`)
- What is wrong: `sqlite3.connect(..., timeout=100000)` is seconds; the same number in `PRAGMA busy_timeout` is milliseconds (100s). `_db_run` holds `_db_lock` across connect, work and commit.
- Scenario: another pfBlocker writer holds `pfb_py_dnsbl.sqlite` at first connect or on reopen; `boot` runs `init_standard` on the serving thread before `add_signal_handler`.
- Consequence: the connect can block for up to 100000s. On boot the proxy has not listened and has no TERM handler (default SIGTERM still kills). On the worker path counter updates stall and a concurrent `deinit` blocks the event loop on `_db_lock` until R2-22's SIGKILL.
- Sources: limits:8
- Cleanup: no

## R2-24. `--timeout` accepts `inf`, `nan` and non-positive values

- Where: `dns_proxy/pfb_dns_proxy.py:678` (`type=float`), `:613-626`, `_TcpUpstream`
- What is wrong: nothing requires a finite positive bound; the value goes straight into `wait_for`.
- Scenario: started with `--timeout inf`, `--timeout 0` or a negative value (the rc script does not pass `--timeout`, so 5s holds there).
- Consequence: `inf` parks every forwarded query, its UDP socket and inflight slot until the peer answers; a non-positive value SERVFAILs every forward while local block answers still work. `nan` behaviour of `call_at` not executed.
- Sources: limits:9
- Cleanup: no

## R2-25. TCP drain timeout and DoT handshake timeout escape the handler as unhandled task exceptions

- Where: `dns_proxy/pfb_dns_proxy.py:533-548` (`_tcp_client`; `start_tls` and `wait_for(writer.drain(), TCP_IDLE_TIMEOUT)` at `:544-548` sit outside the read `except`)
- What is wrong: the outer `except` is `OSError` only; a `wait_for` timeout raises `TimeoutError`, which is not an `OSError` on 3.11. boundaries also puts the DoT handshake timeout here (exception type from memory); limits and runtime say the handshake timeout is `ConnectionAbortedError` and is caught (runtime read 3.13 sources only).
- Scenario: a TCP/DoT client that stops reading for 30s, or (per boundaries) a DoT client that does not finish the handshake in 10s.
- Consequence: `finally` still closes the writer, upstream socket and slot, but `asyncio.start_server` logs a traceback per stalled client to `dns_proxy.log`, for a condition the comment (`:520`) treats as a normal drop. `test_a_tcp_client_that_stops_reading` checks only that the connection closes.
- Sources: limits:11, boundaries:5
- Cleanup: no

## R2-26. `decisiondb_max` of 0 makes the decision cache unbounded

- Where: `pfb_unbound.py:1692-1693`, `:6481-6512` (`_LruCache.__setitem__`, `if 0 < self.maxsize`); ini writer `pfblockerng_apply.inc` (`min(5000000, value)` still allows 0)
- What is wrong: `maxsize <= 0` never evicts; the code default is 10000.
- Scenario: the ini sets `decisiondb_max` to 0 and clients query distinct names over a long-lived process (no generation swap reload).
- Consequence: `decisionDB` grows with distinct qnames until exit; the proxy adds no second cap.
- Sources: limits:12
- Cleanup: no

## R2-27. Without `--user` the proxy keeps serving as root

- Where: `dns_proxy/pfb_dns_proxy.py:149-157` (`drop_privileges`), `:723-735` (`serve`); `pfblockerng.inc:4061` passes `--user unbound`
- What is wrong: the CLI default keeps the starting uid; `drop_privileges` runs only when `args.user is not None`.
- Scenario: an operator runs the module docstring's example (listen addresses, no `--user`).
- Consequence: `operate`, the observer socket and every module-created file run as root; a query-path bug or the observer symlink race (R2-20) runs with root. The shipped rc script does not take this branch.
- Sources: limits:13
- Cleanup: no

## R2-28. UDP upstream reply accepted on the client's transaction id alone

- Where: `dns_proxy/pfb_dns_proxy.py:599-606` (`_ReplyCatcher.datagram_received`), `:613-625` (`_forward_udp`)
- What is wrong: each forward accepts the first datagram whose first two bytes equal the client-chosen query id; question, QR and source beyond the connected peer are not checked. The chase id is random; the client's is not. The TCP half (no id compare at all) is R2-14.
- Scenario: `--upstream` is a non-local host; an off-path sender spoofs the upstream address and guesses the ephemeral port (16 bits).
- Consequence: the client gets an answer the real upstream did not send. The package pins `--upstream 127.0.0.1:<port>`, so this is the CLI form.
- Sources: limits:14
- Cleanup: no

## R2-29. Unbound's PROXYv2 port has no `allow-proxy`

- Where: `pfblockerng.inc:12488` (clause writes `interface: 127.0.0.1@5353`, `::1@5353`, `proxy-protocol-port: 5353`); `dns_proxy/proxyv2.py:12`
- What is wrong: Unbound accepts a PROXYv2 header from any address on that port; the Unbound manual says to set `allow-proxy` to prevent client impersonation.
- Scenario: any local process (other user, jail) connects to 127.0.0.1:5353 or ::1:5353 and prepends a PROXYv2 header naming an allowed LAN address.
- Consequence: that process is treated as the spoofed client for ACL, cache, rate limiting, query log and the upstream-block report.
- Sources: boundaries:6
- Cleanup: no

## R2-30. The DNSBL module now runs as `unbound` without a chroot

- Where: `dns_proxy/unbound_shim.py:449` (`os.chdir(module_dir)` only); `pfblockerng.inc:4061`; `pfb_unbound.py:1734`
- What is wrong: inside Unbound the module ran chrooted at `/var/unbound`; the proxy only chdirs. No `chroot` call exists in `dns_proxy/`.
- Scenario: the service is up and the module, a feed or a matcher bug opens a path outside `/var/unbound`.
- Consequence: every file the `unbound` user can read on the host is visible to that interpreter (e.g. `/cf/conf/config.xml`, often 0644 with credentials, from memory). Relative and absolute log paths still resolve.
- Sources: boundaries:7
- Cleanup: no

## R2-31. A start without `--user` leaves the observer socket unwritable by Unbound

- Where: `dns_proxy/pfb_dns_proxy.py:6` (docstring example, no `--user`), `:18-19`, `:433-448`; `dns_proxy/pfb_upstream_observer.py:91`
- What is wrong: the socket is created 0600 owned by the process user; run as root, Unbound (user `unbound`) cannot send, and the observer swallows the `OSError`.
- Scenario: an operator runs the docstring command as root.
- Consequence: every upstream-block report gets `EACCES` and is dropped with no log line; DNS still works. The rc script passes `--user unbound`, so the packaged service matches.
- Sources: boundaries:8
- Cleanup: no

## R2-32. `qstate.query_flags` carries wire bits, not Unbound's `PKT_*` bits

- Where: `dns_proxy/pfb_dns_proxy.py:353` (passes `query.flags`); `dns_proxy/unbound_shim.py:43` (`PKT_RD = 8`), `:283`; stub `stubs/python/unboundmodule.py:366`
- What is wrong: the shim publishes the field in the wrong vocabulary; wire RD (`0x0100`) matches no `PKT_*` value below 128.
- Scenario: any code masking `qstate.query_flags` with `PKT_RD`/`PKT_CD`/`PKT_QR`.
- Consequence: latent: `pfb_unbound.py` never reads the field today; a later read or callback treats every query as having no RD/CD/QR.
- Sources: boundaries:9
- Cleanup: no

## R2-33. Reply log records Unbound cache hits as `reply`

- Where: `pfb_unbound.py:7691` (`get_details_reply("reply", ...)` on MODDONE), `:3639`, `:3648`; `dns_proxy/pfb_dns_proxy.py` `_send` fires only `reply`/`reply_servfail`
- What is wrong: the proxy has no message cache, so every forwarded name runs `operate` and logs `reply`, including names Unbound serves from its cache; `reply_cache`/`reply_local` never fire.
- Scenario: an allowed name queried twice with reply logging on.
- Consequence: `dns_reply.log` logs the second lookup as `reply`, not `cache`; cache-hit counts under-count, and the TTL cell is the shim's minimum RR TTL (`unbound_shim.py:227`), not the cache expiry.
- Sources: boundaries:10
- Cleanup: no

## R2-34. IPv6 UDP listen sockets do not set `IPV6_V6ONLY`; TCP sockets do

- Where: `dns_proxy/pfb_dns_proxy.py:210` (`bind`)
- What is wrong: TCP uses `socket.create_server` (sets v6only when `dualstack_ipv6` is false); UDP is a plain `socket.socket` + `bind`.
- Scenario: listen on `::` or `::1` on a dual-stack default (Linux CI, or FreeBSD with `net.inet6.ip6.v6only=0`).
- Consequence: UDP and TCP disagree on whether IPv4 clients are served on an IPv6 address; a UDP-only IPv4 client is logged and filtered as IPv4 via `_unmapped`. Packaged default (concrete addresses, pfSense v6only=1 from memory) does not hit it. To settle: `getsockopt(IPV6_V6ONLY)` on the UDP fd on FreeBSD with the sysctl at 0 and 1.
- Sources: boundaries:12
- Cleanup: no

## R2-35. DoT never advertises ALPN `dot`

- Where: `dns_proxy/pfsense_dot.py:97` (`server_context`)
- What is wrong: no `set_alpn_protocols`; the comment at `pfb_dns_proxy.py:41` says DoT is served as the Resolver set it up (Unbound selects `dot`, from memory).
- Scenario: `--dot` and a client that aborts unless the server selects ALPN `dot`.
- Consequence: handshake fails for that client; plain DNS still works.
- Sources: boundaries:14
- Cleanup: no

## R2-36. Issue, PR and running service describe three different products; `--no-module` is never used

- Where: issue #3515 owner decisions and mode table (2026-10-18 amendment) vs `www/pfblockerng/pfblockerng_dnsbl.php:2872-2893`, `pfblockerng.inc:4061`, `:12479-12490`, `:3562`, `:12532-12533`, `dns_proxy/pfb_dns_proxy.py:18`
- What is wrong: the amended issue specifies a top-level pfB-DNS tab, independent modes (pfB-DNS on + DNSBL off forwards everything with no module), and `unbound/port` set to 5353; its Scope section still says disabling DNSBL restores the Resolver, contradicting its own table. The PR, help text, architecture notes and PHP implement a DNSBL-page checkbox, Listen Port untouched, a `port: 5354` / `@5353` / `proxy-protocol-port` clause, and restore on toggle-off or DNSBL disable. The Python `--no-module` path implements the issue's third row, but the rc command never passes it, so every production start boots `pfb_unbound.py`.
- Scenario: an operator follows the amended issue, or turns DNSBL off expecting the header's "pfB-DNS with DNSBL off" process.
- Consequence: the GUI is the DNSBL checkbox, the service always loads the module, no-module exists only on the CLI and in tests, and the issue's port story does not match the move. If the mode is dropped, `test_no_module.py`, the `--no-module` arms in `test_privilege_drop.py` and `test_integration_unbound.py`, and the branches in `resolve`/`serve` would go.
- Sources: intent:1
- Cleanup: no

## R2-37. Header says supplementary groups are set to the user's; `drop_privileges` clears them

- Where: `dns_proxy/pfb_dns_proxy.py:21-23` (header), `:149-157` (`drop_privileges`)
- What is wrong: `os.setgroups([])` then `setgid`/`setuid`, no `initgroups`; the docstring's "root to root changes nothing" is also false since root's extra groups are dropped. `test_privilege_drop.py` pins `setgroups([])`.
- Scenario: rc starts as root with `--user unbound`; later code or watchers rely on a supplementary group of `unbound`.
- Consequence: access via another group fails after the drop, while the header says otherwise. To settle: `unbound`'s group list on pfSense CE; if it has only the primary group, only the header is wrong.
- Sources: intent:2
- Cleanup: no

## R2-38. Tests assert wall-clock ceilings and use fixed sleeps as coordination

- Where: `tests/dns_proxy/test_hostile.py:38` (`SLOW = 0.05`), `:89-93`, `:109-113`, `:146`, `:163-167`, `:292`
- What is wrong: `.agents/policy/testing.md` forbids elapsed-time ceilings and fixed sleeps as coordination and requires absence to be asserted after a barrier. `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds` and `test_a_query_without_exactly_one_question_gets_a_header_only_formerr_without_being_parsed` assert `< SLOW`; the UDP in-flight test polls with `sleep(0.01)` then `sleep(0.3)` and treats "still 4 replies" as proof of drop; the idle-TCP reopen test sleeps 0.1s between queries.
- Scenario: a loaded CI runner exceeds 50 ms on the 200-pointer parse, or a fifth UDP reply arrives after the 0.3s sleep (or a stall delays the ten datagrams past the first timeouts, which tests-ui says would fail a correct run).
- Consequence: a correct rejection fails the suite, or a cap that does not drop passes because the extra reply missed the window.
- Sources: intent:3, tests-ui:closing-5
- Cleanup: no

## R2-39. `pfb_upstream_observer.py` does not follow the project's Python rules

- Where: `dns_proxy/pfb_upstream_observer.py` (`init_standard` `:47`, `deinit` `:60`, `inform_super` `:66`, `operate` `:70`, `relay_upstream_response` `:80`)
- What is wrong: no `from __future__ import annotations` and no type hints on the five new functions, against `.agents/context/lang-python.md`; the other five modules comply.
- Scenario: any edit or type-check of the module.
- Consequence: add the import and annotations (Unbound names under the existing `TYPE_CHECKING` import).
- Sources: intent:4
- Cleanup: no

## R2-40. The same integer is parsed twice in one expression

- Where: `dns_proxy/pfsense_dot.py:86` (`int(port)`), `dns_proxy/dnswire.py:372`, `:380` (`int(ttl)`), `dns_proxy/pfb_dns_proxy.py:181`, `:183` (`int(port)`)
- What is wrong: violates `.agents/policy/coding.md` "Normalize once".
- Scenario: any of those parsers on a numeric port or TTL.
- Consequence: no behaviour change; bind the value once at three sites.
- Sources: intent:5
- Cleanup: yes

## R2-41. "Raw upstream response" is a JSON digest; the callback sees empty sections

- Where: `dns_proxy/pfb_upstream_observer.py:7-16`, `:80-92`; `dns_proxy/pfb_dns_proxy.py:30-34`, `_upstream_report` `:267-291`; architecture notes; consumer `pfb_unbound.py:3918`
- What is wrong: PR, headers and notes say each raw upstream response is relayed; the datagram is JSON (`client`, `qname`, `qtype`, `flags`, `opts`) and `_upstream_report` builds `DnsMsg(qinfo, flags, [], [], [])`.
- Scenario: forwarding on, an upstream block visible only in the response sections.
- Consequence: today's `classify_upstream_block` (`pfb_unbound.py:2546`) uses only rcode, RA, AA and EDE, which all come through, so a section-only block is not logged; the documents overstate what the socket carries.
- Sources: intent:6
- Cleanup: no

## R2-42. One oversized EDNS option drops the whole upstream-block report at the proxy

- Where: `dns_proxy/pfb_dns_proxy.py:95-96` (`MAX_REPORT_OPTION_HEX` 8192), `:282-287`
- What is wrong: any option longer than 4096 bytes makes `_upstream_report` raise and the datagram is dropped (first warned, later silent), taking the EDE option with it; the comment's size reasoning covers UDP, not a TCP upstream answer.
- Scenario: forwarding; upstream answer carries EDE 15/17 plus another option (e.g. padding) over 4096 bytes.
- Consequence: that block is not logged and the upstream counter does not move. To settle: whether Unbound's `edns_opts_back_in_iter` can present an option that large.
- Sources: intent:7
- Cleanup: no

## R2-43. Quiet apply logs "listen addresses changed" for any rc-script change

- Where: `pfblockerng.inc:4126-4142` (`pfb_dns_proxy_ensure_running`)
- What is wrong: restart is triggered by any byte change in the rc script (which also embeds `--port` and `--dot`), but the log always says the listen addresses changed.
- Scenario: Listen Port or the saved DoT bit changes while the address list does not.
- Consequence: the restart is correct; the log gives the wrong reason.
- Sources: intent:9
- Cleanup: no

## R2-44. Unbracketed IPv6 `--upstream` is accepted as a different host and port

- Where: `dns_proxy/pfb_dns_proxy.py:179` (`parse_hostport`); rejects tested at `tests/dns_proxy/test_frontend_e2e.py:384`
- What is wrong: `rpartition(":")` plus `isdigit()` treats the last numeric hextet as the port: `::1` is host `:` port `1`; `2001:db8::53` is host `2001:db8:` port `53`.
- Scenario: `--upstream ::1` or `--upstream 2001:db8::53`.
- Consequence: the process starts and forwards to the wrong place (or fails later) instead of a usage error. No test feeds unbracketed IPv6. (runtime and boundaries walks note the same ambiguity, not filed.)
- Sources: tests-ui:1
- Cleanup: no

## R2-45. CD and AA on proxy-built replies are not pinned by any test

- Where: `dns_proxy/pfb_dns_proxy.py:250`, `:256`; assertions `tests/dns_proxy/test_frontend_e2e.py:69`, `:98`, `:101`, `test_safesearch.py:124`, `:173`, `test_hostile.py:112`
- What is wrong: every client-facing flag assertion masks `QR|RD|RA` or checks RD only; AA, CD, AD, TC can flip unnoticed. DO on block replies is only "an OPT exists".
- Scenario: a CD-set query for a blocked name or a proxy-built error; or a module-authoritative block answer.
- Consequence: a regression that clears CD or AA (client treats unchecked data as checked; block answer cached as non-authoritative) passes the suite.
- Sources: tests-ui:2
- Cleanup: no

## R2-46. CD clearing in `DnsMsg.from_message` is not tested

- Where: `dns_proxy/unbound_shim.py:255`; nearest tests `tests/dns_proxy/test_unbound_shim.py:265`, `:288`, `test_frontend_e2e.py:149`
- What is wrong: no fixture has upstream CD set; the byte-for-byte relay test uses a reply with CD clear.
- Scenario: a CD-set query forwarded; module MODDONE pass runs on Unbound's reply with CD.
- Consequence: dropping the clear lets the module branch differently than inside Unbound; over-applying it rewrites a relay that should be byte-for-byte; both stay green. To settle: one MODDONE fixture with CD set, asserting `return_msg` flags and relay.
- Sources: tests-ui:3
- Cleanup: no

## R2-47. No test makes the proxy listen on IPv6

- Where: `dns_proxy/pfb_dns_proxy.py:204` (`bind` family by `":" in host`), `:170` (`proxy_endpoints`); `tests/dns_proxy/test_frontend_e2e.py:346`, `:395`; `test_proxyv2.py`; `running_proxy` helper
- What is wrong: every listen in tests is `127.0.0.1`; IPv6 is covered only by argument parsing, hand-built `proxy_endpoints` tuples and direct `header()` calls. `running_proxy` requires `127.0.0.1:<port>` in stderr, so it cannot start the case.
- Scenario: rc passes `--listen ::1` and an IPv6 (or IPv4-mapped) client queries.
- Consequence: a family mix-up, refused bind or wrong PROXYv2 address ships with a green suite.
- Sources: tests-ui:4
- Cleanup: no

## R2-48. `--timeout` is never exercised through the CLI

- Where: `dns_proxy/pfb_dns_proxy.py:678`, `:741`; `test_cli_defaults_match_the_documented_contract` does not read `args.timeout`
- What is wrong: tests shorten waits via the `Frontend` constructor or monkeypatched constants, never via the flag.
- Scenario: `--timeout 30` on a quiet upstream, or `--timeout 0`.
- Consequence: `serve()` could ignore the flag or accept zero/negative and the suite stays green.
- Sources: tests-ui:5
- Cleanup: no

## R2-49. Compressed NS and PTR rdata expansion is not tested

- Where: `dns_proxy/dnswire.py:61` (`_NAME_LAYOUTS`); `tests/dns_proxy/test_dnswire.py:75` covers CNAME, MX, SOA only
- What is wrong: removing NS or PTR from the layouts leaves their rdata compressed, and `encode` copies rdata unchanged.
- Scenario: Unbound returns a referral or PTR with a compressed name, and the module rewrites the message.
- Consequence: the client gets a pointer into the wrong bytes, or the module misreads the target; suite stays green. To settle: one compressed NS and one compressed PTR test.
- Sources: tests-ui:6
- Cleanup: no

## R2-50. Fresh-connection vs idle-reconnect retry policy of the TCP upstream is untested

- Where: `dns_proxy/pfb_dns_proxy.py:643` (`if not reused: return None`); only test `tests/dns_proxy/test_hostile.py:279`
- What is wrong: nothing fails a first `open_connection` and checks a single attempt, and nothing fails the second attempt and checks for SERVFAIL.
- Scenario: Unbound refusing or resetting on a new connection; or the idle reconnect itself failing.
- Consequence: a retry-on-every-failure, a missing retry, or a dropped connection instead of SERVFAIL passes.
- Sources: tests-ui:7
- Cleanup: no

## R2-51. An unparseable SafeSearch chase reply is not a test case

- Where: `dns_proxy/pfb_dns_proxy.py:401`; `tests/dns_proxy/test_frontend_e2e.py:248` hits the parse at `:365` only; `TargetTroubles` in `test_safesearch.py:198` covers silence, SERVFAIL, NXDOMAIN, NODATA
- What is wrong: no test sends garbage as the chase reply.
- Scenario: a refactor moves the chase parse out of the `except`, or treats `WireError` as empty answers.
- Consequence: UDP task logs "query task failed" and the client gets silence, or a TCP connection dies, instead of SERVFAIL; suite stays green. To settle: chase reply `b"\x00\x01"`, assert SERVFAIL and a live connection.
- Sources: tests-ui:8
- Cleanup: no

## R2-52. "Retried" upstream signatures pass with a single log line

- Where: `tests/dns_proxy/test_integration_unbound.py:502` (`Signature.retried`), `:589`
- What is wrong: after `set(rows)`, `len(rows) == 1` is required only when `retried` is false; for `ede15-refused`/`ede15-servfail` any positive count passes, though the comment says one log per try.
- Scenario: Unbound stops retrying, the observer drops the second datagram, or the proxy dedupes reports.
- Consequence: a one-line log passes the property the test exists to hold.
- Sources: tests-ui:9
- Cleanup: no

## R2-53. Host-port integration tests race under `-n auto`

- Where: `pyproject.toml:112`; `tests/dns_proxy/test_integration_unbound.py:149` (`_free_port`), `:189`; `tests/dns_proxy/dot_helpers.py:23`; `docker build -t pfb-dns-frontend-unbound:trixie-py` in `test_unbound_clause_shape.py` and the integration module
- What is wrong: a port is free only at the probe; xdist `load` scheduling can give module tests to several workers, each starting a host-network container on a probed port; two workers can also build the same tag at once.
- Scenario: `uv run pytest` on a multi-core runner.
- Consequence: a correct tree fails with "cannot start Unbound" or a broken image; Docker problems are failures, not skips, so the gate goes red.
- Sources: tests-ui:10
- Cleanup: no

## R2-54. Non-root no-module real-drop tests skip on CI and are not allowlisted

- Where: `tests/dns_proxy/test_privilege_drop.py:34` (`NEEDS_ROOT`), `:254`; `tests/skip-allowlist.txt:79-81`; `.github/workflows/test.yml:158`; `scripts/check_skip_allowlist.py`
- What is wrong: `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir` (`nobody`, `root`) skips without root and its ids are absent from the allowlist.
- Scenario: the default pytest job on the Ubuntu runner (no sudo).
- Consequence: the skip gate fails the job though the proxy is fine. The allowlisted with-module real drop never runs on that job either (the accepted gap; runtime notes the same allowlisting).
- Sources: tests-ui:11
- Cleanup: no

## R2-55. `init_standard` returning false is not a test case

- Where: `dns_proxy/pfb_dns_proxy.py:121`; import failure is tested at `tests/dns_proxy/test_unbound_shim.py:346`
- What is wrong: the false-return boot-failure branch is unpinned.
- Scenario: n/a (closing row).
- Consequence: a regression on that branch would not fail anything.
- Sources: tests-ui:closing-1
- Cleanup: no

## R2-56. A zero-length TCP length prefix is not a test case

- Where: `dns_proxy/pfb_dns_proxy.py:539`
- What is wrong: no test sends a zero-length frame (the code behaviour is R2-19).
- Scenario: n/a (closing row).
- Consequence: nothing would fail.
- Sources: tests-ui:closing-2
- Cleanup: no

## R2-57. DNAME rdata is not in `_NAME_LAYOUTS`

- Where: `dns_proxy/dnswire.py:61`; SRV explicitly left unexpanded at `tests/dns_proxy/test_dnswire.py:89`
- What is wrong: DNAME rdata keeps whatever compression it arrived with and is not covered.
- Scenario: n/a (closing row).
- Consequence: nothing would fail.
- Sources: tests-ui:closing-3
- Cleanup: no

## R2-58. `conftest.py` leaves `dns_proxy/` at the front of `sys.path`

- Where: `tests/dns_proxy/conftest.py:17`
- What is wrong: the insert persists for the rest of the process; no later test imports `dnswire`/`proxyv2`/`unbound_shim` today.
- Scenario: n/a (closing row).
- Consequence: nothing would fail today.
- Sources: tests-ui:closing-4
- Cleanup: no

## Counts

- runtime: 15
- limits: 14
- boundaries: 14
- intent: 9
- tests-ui: 16 (11 candidates + 5 closing rows)
- Raw candidates: 68
- Distinct entries: 58
