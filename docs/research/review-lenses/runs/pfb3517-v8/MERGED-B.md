# Run B: merged candidate list (intermediate; nothing judged, nothing dropped)

Target: pfBlockerNG/pfBlockerNG#3517, Python part, head `8ce115ea`. Input: the 15 run-B lens reports.

Path legend: `proxy` = `src/usr/local/pkg/pfblockerng/dns_proxy/pfb_dns_proxy.py`, `shim` = `.../dns_proxy/unbound_shim.py`,
`wire` = `.../dns_proxy/dnswire.py`, `dot` = `.../dns_proxy/pfsense_dot.py`, `observer` = `.../dns_proxy/pfb_upstream_observer.py`,
`module` = `src/usr/local/pkg/pfblockerng/pfb_unbound.py`, `inc` = `src/usr/local/pkg/pfblockerng/pfblockerng.inc`,
`T/` = `tests/dns_proxy/`.

Source format: `B:<lens>:<candidate id>` (reach; confidence). A candidate that states two things is listed once, under the
entry of its main statement; the other entry names it in its text as "also stated in".

Order: loss if real and ignored, then reach, then number of independent reports. Product behaviour first (B1-B103),
then tests (B104-B165), project rules (B166-B174), cleanup (B175-B205).

---

## B1. The module answers before Unbound's access control is consulted
- Where: `proxy:353-382`, `proxy:406-418`; `T/test_integration_unbound.py:291-294`
- Wrong: `resolve` runs the module's NEW pass for every parsed query and answers from it; Unbound's `access-control` only sees queries that are forwarded. Inside Unbound the ACL runs before the module chain.
- Scenario: a client that Unbound refuses or denies (network outside the ACL; with `active_interface` "all" the proxy binds every address, WAN included, `inc:3984`) asks a DNSBL-listed name, a SafeSearch name, a noAAAA name or `python_control.*`.
- Consequence: it gets the sinkhole / NXDOMAIN / SafeSearch answer instead of REFUSED or silence, can enumerate the block list and learn the DNSBL VIP; a `dnsbl.log` row and counters are written for it. For a SafeSearch CNAME name the refused reply still reaches the redirect and the baked address is served. A relayed REFUSED also fires the `reply` callback and a MODDONE log row, so refused clients now appear in `dns_reply.log`. The only test of a refused client asks an allowed (forwarded) name.
- Sources: B:security:1 (hostile, supported config; likely), B:internal-interactions:2 (supported/hostile; sure mechanism, likely impact), B:sibling-parity:1 (supported/hostile; likely)
- Cleanup: no

## B2. The UDP in-flight cap is one global pool, checked before the module decides; one client can exhaust it
- Where: `proxy:89`, `proxy:565-573`, `proxy:613-629`
- Wrong: `datagram_received` drops when `udp_inflight >= 512` before `resolve` runs. Each forwarded query holds its slot (and one socket) until Unbound answers or `--timeout` (5 s; 10 s with a SafeSearch chase). No per-source accounting, no eviction of old slow queries.
- Scenario: about 103 queries per second for names Unbound answers slowly or never (unresponsive zone, forwarder down, Unbound silent during a reload, a source Unbound's ACL denies); one LAN host suffices and UDP sources can be spoofed.
- Consequence: every client's UDP queries are dropped (silence, not SERVFAIL), including names the module would answer locally with no upstream and names Unbound would answer from cache; one log line for the whole episode. Unbound alone has a larger per-thread table with jostle replacement, and cache hits took no slot.
- Sources: B:concurrency:C4 (supported/hostile; likely), B:resources:C1 (supported; likely), B:resources:C2 (hostile; likely), B:security:2 (hostile; sure mechanism)
- Cleanup: no

## B3. 128 TCP/DoT slots are shared by all clients with no per-client limit and no connection lifetime
- Where: `proxy:90`, `proxy:85`, `proxy:523-555`
- Wrong: `len(self._clients) >= max_tcp_clients` is the only admission test. The idle timer is per `readexactly` (30 s for the length, another 30 s for the body), restarted by every frame; a zero-length frame (`\x00\x00`) is accepted (`resolve(b"")` returns None, loop continues) and resets it. A DoT handshake holds a slot 10 s. No adaptive shortening when nearly full.
- Scenario: one host opens 128 connections and sends nothing, one byte, or 2 bytes every 29 s; on DoT it stalls the handshake and reconnects.
- Consequence: TCP and DoT are closed at accept for everyone else, indefinitely: DoT-only clients (Android Private DNS) lose DNS, UDP clients lose the TCP fallback for truncated answers. Cost to the sender: 128 sockets.
- Sources: B:concurrency:C15 (hostile; likely), B:resources:C3 (hostile; likely), B:security:3 (hostile; sure mechanism)
- Cleanup: no

## B4. Unbound's deliberate silence (ACL `deny`, rate limit) is answered with SERVFAIL
- Where: `proxy:349-351`, `proxy:361-363`, `proxy:613-627`, `proxy:642-659`
- Wrong: silence from Unbound is treated as a failure. In Unbound's contract silence is a deliberate outcome: `access-control ... deny` drops, as do IP rate limiting and overload. The proxy cannot tell a drop from an outage.
- Scenario: a client in a `deny` netblock or over `ip-ratelimit` sends queries for names the module defers; or a spoofed-source flood arrives from such a range.
- Consequence: each query gets a SERVFAIL where Unbound alone sent nothing (reflection towards spoofed sources; the box is discoverable as a resolver), writes one "no reply from Unbound" line and a `servfail` row/counter in the module, and holds an in-flight slot for the full 5 s (feeds B2).
- Sources: B:external-contracts:C1 (supported, hostile; likely), B:internal-interactions:3 (supported/hostile; likely), B:security:19 (hostile; suspicion)
- Cleanup: no

## B5. A listen address that cannot be bound at start is never retried, and nothing restarts the proxy for it
- Where: `proxy:230-239`, `proxy:729-733`; `inc:3977-3981`, `inc:4131-4144`
- Wrong: `bind_all()` logs one warning and skips the address for the life of the process. `daemon -r` restarts only on exit; `pfb_dns_proxy_ensure_running()` restarts only when the process is dead or the rc text changed, and the address is already in the rc text.
- Scenario: the proxy starts while a configured address is not yet usable: boot before DHCP/PPPoE/VPN has its address, a CARP/alias VIP not yet up, an IPv6 address still tentative (DAD), Unbound not yet off the port during a Resolver restart. Loopback always binds, so the process stays up. The address appears seconds later.
- Consequence: clients on that address get no DNS until a manual restart or an unrelated full reload; Unbound no longer listens there either. Service status shows running; the only trace is one warning in `dns_proxy.log`. With the module inside Unbound, pfSense re-ran Unbound on interface events.
- Sources: B:concurrency:C2 (supported; likely), B:external-contracts:C10 (supported; suspicion), B:failure-paths:C2 (supported; likely), B:state-consistency:C2 (supported; likely), B:ui-behaviour:C1 (supported; likely)
- Cleanup: no

## B6. A non-`DotConfigError` failure in DoT setup kills the proxy before it binds anything
- Where: `proxy:696-704`, `proxy:724`, `proxy:765-771`; `dot:97-114`
- Wrong: `_dot_setup` catches only `DotConfigError`; `server_context` wraps only `load_cert_chain`. An `OSError` from `tempfile.TemporaryDirectory`, `os.open`, the PEM write or the directory cleanup escapes `_dot_setup` (which runs before `serve()`'s `try`) and `main()` (which catches only `DropError`/`ListenError`).
- Scenario: `--dot` with `/tmp` full, read-only or missing (pfSense RAM disk full), or `TMPDIR` unusable.
- Consequence: traceback, exit 1, `daemon -r -R 5` relaunches every 5 s for ever with LAN DNS down; the docstrings (`proxy:37-39`, `proxy:44-46`) say DoT trouble keeps the plain listeners up and that the proxy "exits 1 only when no address binds". Tests exercise only `DotConfigError`. (B:claims-vs-code:8 adds: a failing module boot also exits non-zero after binding; see B9.)
- Sources: B:claims-vs-code:8 (supported; likely), B:failure-paths:C1 (supported; sure by reading)
- Cleanup: no

## B7. `--no-module` ("pfB-DNS with DNSBL off") is passed by nothing; the issue's third mode is not delivered
- Where: `proxy:18`, `proxy:25-28`, `proxy:300-352`, `proxy:687`, `proxy:713`, `proxy:736`, `proxy:745`, `proxy:761`; `inc:4027-4061`; `T/test_no_module.py` (317 lines); `T/test_privilege_drop.py:47,94,113,254-266`; `T/test_integration_unbound.py:383-445`; PR body; issue #3515
- Wrong: the rc line always passes `--module-dir /var/unbound --user unbound` and never `--no-module`; the flag occurs in `src/` only inside `proxy`. Issue #3515 (amended 2026-10-18) asks for a pfB-DNS tab, a toggle independent of DNSBL and the mode "pfB-DNS on, DNSBL off: no module"; the head ships a DNSBL-page checkbox and the PR body describes that older design and never mentions `--no-module`.
- Scenario: (a) a reader takes "Fixes #3515" at its word; (b) DNSBL is off while the Resolver snapshot is still set (`inc:4048-4051`: an abandoned restore keeps the proxy serving): the rc script starts the proxy, which boots `pfb_unbound.py` from `/var/unbound`.
- Consequence: (a) the issue's mode and two verification bullets are not delivered and closing the issue hides it; a mode with about 40 product lines and 430 test lines has no production entry point. (b) if the chroot teardown (`pfblockerng.sh:425-427`) removed the module files, the boot raises, the process exits with a traceback and is relaunched every 5 s with nothing serving the Resolver's port; if the files remain, the proxy runs a module the admin turned off.
- Removal option stated: drop the option, the `ModuleType | None` type, the `assert module is not None`, the second forward/log/SERVFAIL block in `resolve()`, three guards in `serve()`, `test_no_module.py` and about 110 further test lines; or wire it from PHP.
- Sources: B:claims-vs-code:1 (default; sure), B:cleanup:C1 (n/a; sure), B:cleanup:C33 (supported; suspicion, outside lens), B:internal-interactions:6 (supported; sure flag unused, suspicion crash loop), B:sibling-parity:10 (default; likely), B:ui-behaviour:C13 (supported; suspicion)
- Cleanup: no (one source, B:cleanup:C1, states it as removal of unreached code)

## B8. Readiness is judged by a pidfile written at spawn; sockets are bound but unserved for the whole module boot
- Where: `proxy:204-209`, `proxy:723-744`, `proxy:765-771`; `inc:4061`, `inc:4115-4125`, `inc:12226-12228`, `inc:13078-13089`, `inc:13262-13273`, `inc:13538-13550`
- Wrong: sockets are bound, then the module boots (list loading, possibly many seconds), then listeners are served. PHP's `pfb_dns_proxy_await_running()` waits for the pidfile that `daemon -p` writes when the child is spawned, not when the proxy serves; the proxy has no ready signal PHP reads (`on_ready` is test-only).
- Scenario: any apply that takes the restart path; or a proxy that cannot boot (`init_standard()` False, module dir missing, port 53 held).
- Consequence: the apply log says "completed", the ledger closes as converged and the widget reports the module wired while the proxy is still building lists or is in a crash/relaunch loop; service status flips between running and stopped. Clients queue in the bound sockets, get no answers for stop plus boot, then a burst of answers to queries already abandoned (which can trip the in-flight cap warning). With Unbound as host, `unbound-control status` succeeded only after `init_standard()` returned.
- Sources: B:concurrency:C12 (default; likely), B:internal-interactions:7 (default; likely), B:ui-behaviour:C12 (default; likely)
- Cleanup: no

## B9. `main()` reports only `DropError` and `ListenError`; every other start failure is a raw traceback in a 5 s relaunch loop
- Where: `proxy:765-771`, `proxy:114-127`, `proxy:736`
- Wrong: a module that fails to import, `init_standard()` returning False (`RuntimeError("pfb_unbound.init_standard() failed")`), a missing module directory, or an observer/listener error after boot is not caught.
- Scenario: broken or absent `pfb_unbound.py`/ini in `/var/unbound` (package upgrade, before the first DNSBL build).
- Consequence: a traceback every 5 s in the unrotated `dns_proxy.log`, for ever, with DNS down; for `init_standard()` False the text does not say which registration failed. Each relaunch re-reads the lists.
- Sources: B:failure-paths:C16 (supported; sure by reading)
- Cleanup: no

## B10. One log line (or a whole traceback) per query, without a limit, into a log nothing rotates
- Where: `proxy:350`, `proxy:362`, `proxy:377-379`, `proxy:465-468`, `proxy:621`; `shim:78-80`, `shim:354-355`, `shim:366-367`; `inc:3566`, `inc:4061` (`daemon -o /var/log/pfblockerng/dns_proxy.log`), `pfb_log_mgmt()` `inc:5273-5285`
- Wrong: "no reply from Unbound for NAME TYPE" is written per query; `traceback.format_exc()` is written per query whose module pass or reply parse raises; one error line per failing inplace callback or query task. The overload lines are once per burst and the malformed-report line once, so the pattern is known. The comment at `proxy:621` says "the caller says so once". `dns_proxy.log` is not in `pfb_log_mgmt()`'s list nor in any newsyslog entry in the checkout.
- Scenario: Unbound is down or restarting (pfSense restarts it on many events; ICMP refusal makes `_forward_udp` return at once, so the rate is the client query rate, about 80-100 KiB/s at 1,000 retries/s); or Unbound returns replies the codec rejects; or a client sends names that make the module raise (for example a label with invalid UTF-8, `shim:181`); or descriptor exhaustion with 512 queries in flight.
- Consequence: `/var/log` (often a RAM disk) fills; other pfBlockerNG logs and services stop writing; `daemon -o` keeps the file open. Lines carry client-chosen names. `T/test_hostile.py:179` and `T/test_no_module.py:93` pin one line for one query only.
- Sources: B:claims-vs-code:23 (supported; sure), B:failure-paths:C3 (default; sure by reading), B:failure-paths:C4 (supported; sure by reading), B:local-logic:C5 (default; sure), B:resources:C5 (supported; sure), B:security:5 (hostile; likely), B:sibling-parity:9 (default; likely), B:ui-behaviour:C15 (default; suspicion)
- Cleanup: no

## B11. Each TCP/DoT client holds its own Unbound TCP connection, but Unbound's `incoming-num-tcp` is far below 128
- Where: `proxy:90`, `proxy:531`, `proxy:632-664`; `inc:12488-12490`
- Wrong: every client connection opens a TCP connection to Unbound on its first forwarded query and keeps it for the client connection's life. Unbound allocates `incoming-num-tcp` buffers per thread (default 10; pfSense writes it from "Incoming TCP Buffers") and shortens `tcp-idle-timeout` once half are used; nothing in the checkout raises it.
- Scenario: more long-lived TCP/DoT clients than Unbound has TCP slots (a dozen phones with Private DNS on a 1-thread box, or one host), each after one forwarded query.
- Consequence: the next client's upstream connect sits in Unbound's backlog, the read times out, SERVFAIL after 5 s per query with a "no reply from Unbound" line each, although the proxy shows free slots; or connections churn as Unbound closes them early. Unbound alone refused at accept or queued.
- Sources: B:external-contracts:C4 (supported; suspicion), B:resources:C4 (supported; likely), B:security:4 (supported; likely)
- Cleanup: no

## B12. The DoT certificate, key, chain and port are read once at start; nothing restarts the proxy when they change
- Where: `proxy:696-704`, `proxy:724`; `dot:62-87`, `dot:97-114`; `inc:4040-4043`, `inc:4131-4144`; PR body "Known limits"
- Wrong: `_dot_setup` reads `config.xml` and builds the TLS context once; the temporary PEM files are deleted. The rc script carries only `--dot --pfsense-config`, so a renewed certificate (ACME, same refid), another `sslcertref`, an edited CA or a changed `tlsport` leaves the rc text identical and `pfb_dns_proxy_ensure_running()` does not restart. No hook from a Resolver save or ACME action to `pfb_dns_proxy_restart()` was found.
- Scenario: the Resolver certificate is renewed or replaced, or the TLS port changed, while the proxy runs.
- Consequence: DoT clients are served the old certificate on the old port until an unrelated restart; after expiry strict DoT clients fail. The Resolver page shows the new values. Unbound was reconfigured by pfSense on such changes. The PR body's "Known limits" lists `active_interface`, `enablessl` and custom options but not `sslcertref`, `tlsport`, `port`, which are read live at the proxy's last start and not snapshotted.
- Sources: B:concurrency:C8 (supported DoT; likely), B:external-contracts:C11 (supported; suspicion), B:internal-interactions:10 (supported; suspicion), B:state-consistency:C4 (supported; likely), B:ui-behaviour:C4 (supported; likely), B:claims-vs-code:27 (supported; suspicion)
- Cleanup: no

## B13. All module work runs on the proxy's single event-loop thread; one blocking call stalls every client
- Where: `proxy:321-325`, `proxy:358`, `proxy:372`, `proxy:431`, `proxy:596`; `module:2942-2995`, `module:3084-3091`, `module:3163-3174`, `module:3396-3408`, `module:3470-3477`
- Wrong: `operate`, the reply callbacks, the upstream-report callback, `dnswire.parse` of replies and per-query endpoint creation run synchronously on the loop. The module has paths that sleep or wait: `_db_run` retries with `time.sleep(0.25)` and `PRAGMA busy_timeout=100000` when the DB worker is not running; `_log_entry_direct` sleeps 0.25 s x up to 4 when the log pipeline is down; operator regexes run on client-chosen names. Inside Unbound this stalled one worker thread of several.
- Scenario: log listener failed to start and `/var/log/pfblockerng` unwritable; a locked stats database; a name crafted for a slow regex; or simply a query rate above one Python core.
- Consequence: all DNS on every transport, the TCP idle/handshake timers and the observer socket pause for the duration; worst case about 1 query/s. No capacity figure is stated in the change.
- Sources: B:concurrency:C11 (supported; suspicion), B:resources:C14 (supported; likely), B:security:7 (hostile; suspicion)
- Cleanup: no

## B14. Module `deinit()` can outlast the rc script's 5 s TERM budget, so the proxy is SIGKILLed mid-shutdown
- Where: `proxy:130-135`, `proxy:756-762`; `module:963-972`, `module:1022-1026`, `module:3948-4030`; `inc:4065-4100`
- Wrong: rc stop sends TERM, then KILL at 5 s. `shutdown(module)` calls `deinit()` synchronously, which joins up to five threads with `join(timeout=5)` each. On FreeBSD each watcher waits in `kqueue.control(None, 1, 2.0)`, woken only by its timeout or a directory event, not by the stop Event; `frontend.stop()` unlinks `pfb_upstream.sock` in the watched directory just before, which puts all watchers into a fresh 2 s wait (about 4-6 s with two or three watchers, argued not measured).
- Scenario: an ordinary stop or restart (every full reload) with `python_control` on; or a watcher busy in a swap, or a DB/async worker with a backlog.
- Consequence: the proxy is killed inside `deinit`: unflushed counters and queued log lines are lost, the observer socket file stays behind, and syslog says "ignored TERM for 5 s". Port 53 is already closed for the whole wait on every restart. A TERM during module boot kills the process outright (handlers are installed only after boot, `proxy:754-757`). Inside Unbound the same `deinit` has no 5 s deadline. Tests assert exit 0 on SIGTERM only with idle watchers on Linux (see B138).
- Sources: B:concurrency:C1 (supported, default on FreeBSD with `python_control`; likely), B:claims-vs-code:26 (default; suspicion, outside lens), B:failure-paths:C14 (supported; suspicion), B:internal-interactions:12 (default; suspicion), B:state-consistency:C12 (supported; suspicion)
- Cleanup: no

## B15. Without `--user` the proxy keeps root, silently
- Where: `proxy:686`, `proxy:723`, `proxy:734-735`; docstring example `proxy:6-7`
- Wrong: `--user` defaults to "keep it". The packet parser, the whole module and every import from `--module-dir` then run as root, unchrooted; inside Unbound the same module ran as `unbound` in a chroot.
- Scenario: any launch other than the generated rc script (manual start, a future caller, the docstring's own usage example, which has no `--user`).
- Consequence: a parser or module bug reachable from the LAN is root on the firewall; anything writable in `/var/unbound` becomes root code at the next start. The rc script passes `--user unbound`.
- Sources: B:security:13 (latent; sure)
- Cleanup: no

## B16. `sys.path.insert(0, module_dir)` stays for the life of the process
- Where: `shim:448`
- Wrong: every later import (lazy stdlib imports, the module's own imports) resolves in `/var/unbound` first.
- Scenario: a file named like a stdlib or third-party module appears in `/var/unbound` (feed download, Unbound writing there, an operator's file).
- Consequence: that file is executed in the proxy with the proxy's privileges (root in the B15 case), outside a chroot.
- Sources: B:security:14 (latent; likely)
- Cleanup: no

## B17. An IPv4-mapped IPv6 peer becomes its IPv4 address as the client identity
- Where: `proxy:163-176` (`_unmapped`), used at `proxy:530`, `proxy:578`; `module:7487`
- Wrong: the unmapped address is what the module and Unbound's ACL see. The module trusts `127.0.0.1` for `python_control` (legacy option) and per-client bypass lists.
- Scenario: a host on an IPv6 listener sends from source `::ffff:127.0.0.1` or `::ffff:<bypassed client>`.
- Consequence: if the packet reaches the socket, the sender is treated as loopback or another client: control commands, policy bypass, another network's ACL. Rests on whether the pfSense kernel drops IPv4-mapped sources on the wire.
- Sources: B:security:8 (hostile; suspicion)
- Cleanup: no

## B18. The module now runs before Unbound's local-zone / local-data answers
- Where: `proxy:353-360`
- Wrong: inside Unbound, local-data answers (pfSense Host Overrides, DHCP registrations, domain overrides) are given before the module chain; in the proxy the module decides first.
- Scenario: a Host Override exists for a name that a feed, TLD block, regex rule, noAAAA or SafeSearch also matches.
- Consequence: the client gets the block / SafeSearch / NODATA answer; the override is ignored. Unbound's ordering is from memory.
- Sources: B:sibling-parity:2 (supported; likely)
- Cleanup: no

## B19. While Unbound restarts or reloads, every forwarded query gets an immediate SERVFAIL
- Where: `proxy:349-351`, `proxy:361-363`, `proxy:380-381`, `proxy:608-610`, `proxy:613-629`, `proxy:642-659`; `inc:13538-13541`
- Wrong: a UDP forward that gets ICMP port-unreachable sets the exception in `_ReplyCatcher.error_received`, `_forward_udp` returns None at once and `resolve` answers SERVFAIL; on TCP a refused connect returns None. Nothing holds or retries.
- Scenario: pfSense restarts or reloads Unbound (config changes, DHCP registration, the apply's own Resolver restart, which restarts the proxy only afterwards).
- Consequence: before the change a client got no answer and retried after its own timeout, usually succeeding; now it gets a failure within milliseconds, and stubs that treat SERVFAIL as final report a resolution failure. One warning line per query.
- Sources: B:concurrency:C3 (default; likely)
- Cleanup: no

## B20. The proxy's fixed 5 s wait answers SERVFAIL while Unbound is still resolving
- Where: `proxy:302`, `proxy:625-627`, `proxy:653-654`, `proxy:678`
- Wrong: Unbound can work on a name longer than `--timeout`. The proxy answers SERVFAIL at 5 s and closes the per-query socket (or the TCP connection); Unbound's late answer is discarded.
- Scenario: a slow recursion.
- Consequence: a client whose own retry would have been answered from Unbound's cache receives SERVFAIL at about the moment it would retry; the module's `reply_servfail` callback logs it.
- Sources: B:concurrency:C14 (default; suspicion), B:internal-interactions:13 (default; suspicion; also states the per-connection serial handling of B24)
- Cleanup: no

## B21. A reused upstream TCP connection is retried on any failure, a timeout included, though the comment says only an idle close is
- Where: `proxy:642-659`
- Wrong: the comment says "a connection Unbound closed while idle gets one fresh try, nothing else does". The `except` covers `TimeoutError`, `OSError` and `IncompleteReadError`, and the retry condition is only `reused` (true for any second query on a connection).
- Scenario: a TCP or DoT client asks a fast name, then on the same connection a name Unbound takes longer than 5 s to resolve.
- Consequence: the connection is closed, the same query is sent again on a new one and waited for again: the client waits 2 x timeout (10 s) for one SERVFAIL, Unbound gets the query twice (two log lines, two observer reports), later queries on the connection queue behind it. The first query on a connection and every UDP query wait once. `T/test_hostile.py:279-303` covers only the closed-while-idle case. (Also stated in B:failure-paths:C22, listed under B23.)
- Sources: B:claims-vs-code:3 (default; sure), B:concurrency:C6 (default; sure), B:local-logic:C1 (default; sure), B:sibling-parity:6 (supported; sure), B:state-consistency:C8 (default; likely)
- Cleanup: no

## B22. `--timeout` is applied per stage on TCP/DoT, and again for the chase, so the real wait is a multiple of the documented one
- Where: `proxy:15`, `proxy:384-404`, `proxy:613-629`, `proxy:646-654`
- Wrong: the option text "wait for Unbound before answering SERVFAIL (default 5)" reads as a bound per query. UDP bounds the whole exchange once; TCP applies it separately to connect, to the 2-byte length and to the body (15 s per attempt, 30 s with B21); a SafeSearch name adds a second full `forward` for the chase; `drain()` has none (B23).
- Scenario: Unbound accepts but trickles, or is slow on both the name and the chase target.
- Consequence: a TCP/DoT client can wait 15-30 s or more holding one of the 128 slots where the option says 5. (B:resources:C9 also states the UDP cut-off of B20.)
- Sources: B:claims-vs-code:4 (default; likely), B:sibling-parity:7 (supported; likely), B:resources:C9 (supported; likely)
- Cleanup: no

## B23. `await self._writer.drain()` on the upstream TCP connection has no timeout
- Where: `proxy:651-652`
- Wrong: the client side has a bounded drain (`proxy:546`); the upstream side does not.
- Scenario: Unbound stops reading its TCP socket; a query frame plus the PROXYv2 header exceeds the 64 KiB high-water mark (or the kernel send buffer is full).
- Consequence: the handler waits without bound and holds one of the 128 TCP slots, since no idle timeout applies during `resolve()`. (B:failure-paths:C22 also states the retry-on-timeout of B21.)
- Sources: B:concurrency:C17 (latent; suspicion), B:failure-paths:C22 (latent; suspicion)
- Cleanup: no

## B24. One connection's queries are resolved strictly one at a time
- Where: `proxy:537-546`
- Wrong: `_tcp_client` reads one framed query, awaits `resolve`, writes, then reads the next.
- Scenario: a DoT or TCP client that pipelines (stub resolvers with a persistent DoT connection) sends A, B, C; A takes 5 s to fail (10 s with B21).
- Consequence: B and C are not read until A is done. Unbound answers pipelined TCP queries as each completes. (Also stated in B:internal-interactions:13, listed under B20.)
- Sources: B:concurrency:C5 (default TCP and DoT; sure)
- Cleanup: no

## B25. The listen addresses are a list fixed at apply time, without link-local addresses
- Where: `inc:3978-4012`, `inc:4037-4039` (PHP, outside the Python scope); `proxy:230-239`, `proxy:725`
- Wrong: a new address on an interface (new DHCP lease, new prefix delegation, a VIP added, an interface or VPN enabled) reaches the proxy only at the next pfBlockerNG apply; `fe80::` addresses are excluded. The code comment calls the first half a shortcut.
- Scenario: the Resolver was on "All" (Unbound's wildcard socket answered on any address, including later ones and link-local); an address appears after the last apply, or clients use the firewall's link-local address as DNS server.
- Consequence: those clients get no answer until the next apply or cron run.
- Sources: B:state-consistency:C3 (supported; sure mechanism), B:internal-interactions:15 (supported; likely)
- Cleanup: no

## B26. `qname_str` is not the text pythonmod gives the module
- Where: `shim:4`, `shim:168-181`; `wire:131-144`; `proxy:97`; consumers `module:2662-2673`, `module:2792`, `module:7399`
- Wrong: pythonmod's `qname_str` is `dname_str()` output, which prints every octet that is not alphanumeric, `-`, `_` or `*` as `?` (`interface.i:206-227`, `util/data/dname.c:639-676` per one report; from memory per others). The shim prints 0x21..0x7E raw, `\.` and `\\`, and other bytes as `\DDD`. "Behaviour mirrors Unbound 1.2x" and the `MAX_REPORT_QNAME` comment describe the shim, not Unbound. One report says Unbound's own presentation form escapes at least `;`, `(`, `)`.
- Scenario: a client queries a name whose labels hold `,` `"` `<` `>` `;` `/` `'` `$`, a space, control bytes, or a dot inside a label. Probe: labels `a,b"<c>;x` and `ex.mple` give `'a,b"<c>;x.ex\\.mple.'`; Unbound would give `a?b??c??x.ex?mple.`.
- Consequence: the module lower-cases and splits this string on `.`: the single label `x.blocked` under `example` becomes `x\`, `blocked`, `example` and is matched as a subdomain of `blocked.example` (false block or false whitelist; TLD-allow reads the wrong label). Characters the module never saw inside Unbound reach `python_control` matching, the reply-text RRs (`"{} 300 IN A {}".format(qname_str, ...)`, parsed by `rr_from_text`/`shlex`), the CSV logs, sqlite and the PHP/GUI readers (possible field or markup forgery where a reader assumed the sanitised form; readers not checked).
- Sources: B:claims-vs-code:11 (hostile; likely), B:external-contracts:C5 (hostile, supported; likely), B:internal-interactions:4 (hostile; suspicion), B:local-logic:C8 (hostile; suspicion), B:security:9 (hostile; suspicion)
- Cleanup: no

## B27. A SERVFAIL (or other error reply) that Unbound returns is logged and counted twice by the module
- Where: `proxy:365-373`, `proxy:406-413`; `module:3496-3521`, `module:3877-3888`, `module:7691-7695`
- Wrong: the proxy stores Unbound's error reply as a non-None `return_msg` with `return_rcode = 2` and runs MODDONE; the module takes the `qstate.return_msg` branch, `get_details_reply("reply", ...)` with the client address: one `dns_reply.log` row and one `("resolver",)` counter increment. `_send` then fires `reply_servfail`, which logs and counts again. Inside Unbound the iterator leaves `return_msg` NULL on SERVFAIL, so MODDONE logs against 127.0.0.1/`resolver` and does not count. The proxy's own SERVFAIL paths skip MODDONE and count once.
- Scenario: any query for which Unbound returns SERVFAIL (upstream down, DNSSEC bogus, unreachable authoritative).
- Consequence: probe output for one query: rows `...,reply,A,A,0,allowed.example,192.0.2.10,ServFail,unk` and `...,servfail,...`; counter tasks `[('resolver',), ('resolver',)]`. The Resolver total-queries counter (denominator of the dashboard block percentage) and the reply log double for every upstream failure. No test asserts the row count for a relayed SERVFAIL. (B:local-logic:C15 also states the cache-as-reply difference of B28.)
- Sources: B:internal-interactions:1 (default; likely), B:state-consistency:C1 (default; sure, reproduced), B:local-logic:C15 (default; suspicion)
- Cleanup: no

## B28. Cache hits and local-data answers reach the module as fresh replies; `cache` and `local` rows never appear
- Where: `proxy:358-372`, `proxy:411-413`; `shim:7-10`, `shim:103-107`; `module:3480-3521`, `module:3637-3648`, `module:3835-3888`, `module:7691-7693`
- Wrong: all five callback kinds are registered; only `reply`, `reply_servfail` and `query_response` are ever fired. Every forwarded query runs MODDONE, which logs type `reply`. Inside Unbound a cache hit skips the module chain and fires only `inplace_cb_reply_cache`.
- Scenario: any repeated query, any host override or local-zone name, with DNS Reply logging on.
- Consequence: `dns_reply.log` and the DNS Reply report show every answer as `reply`; the TTL column holds Unbound's remaining TTL as if fresh; reports that split cache/non-cache show zero cache hits. The DNSBL matcher and reply logger now run on every query (more log volume and Python work on the single loop; a cached answer is now filtered). Unbound's own counters no longer see blocked queries, so `unbound-control stats` under-counts. Not stated in the PR text.
- Sources: B:internal-interactions:8 (default; sure), B:sibling-parity:3 (default; sure mechanism, likely consequence), B:state-consistency:C11 (default; likely, outside lens), B:ui-behaviour:C2 (default; likely)
- Cleanup: no

## B29. The type/class name table is a 21-entry subset of Unbound's
- Where: `wire:35-57`, `wire:85-86`; `shim:183-189`, `shim:219`
- Wrong: `qtype_str`, `rk.type_str` and `qclass_str` come from `_TYPE_NAMES`; anything else is `TYPE<n>` / `CLASS<n>`. pythonmod uses `sldns_wire2str_type` / `sldns_wire2str_class`.
- Scenario: a query or answer of type NAPTR, CAA, TLSA, HINFO, SSHFP, SPF, URI, LOC, CDS, ZONEMD, or class CH (`version.bind`). Probe: `TYPE35`, `TYPE257`, `CLASS3`.
- Consequence: the type columns of `dns_reply.log` and `dnsbl.log` read `TYPE257` in proxy mode and `CAA` under Unbound; reports, filters and per-type statistics keyed on the text split. The names the module branches on (`A`, `AAAA`, `CNAME`, `PTR`, `SOA`, `NS`, `NSEC3`, `DNSKEY`, `DS`) are in the table.
- Sources: B:external-contracts:C6 (supported; sure), B:internal-interactions:5 (default; likely), B:local-logic:C7 (default; likely), B:sibling-parity:4 (default; likely)
- Cleanup: no

## B30. A failed, truncated or error chase reply is treated as "the target has no address"
- Where: `proxy:384-404`; `module:7286-7374`
- Wrong: `_chase_cname` keeps only the answer records of the chase reply. `wire is None` gives `answers = []` with no log line; the rcode, TC bit and authority section are never looked at; the chase goes over UDP with the proxy's own OPT (1232) and a TC reply is not retried over TCP.
- Scenario: (a) Unbound is silent or down for the chase, or answers SERVFAIL/REFUSED/NXDOMAIN; (b) the target's answer does not fit and comes back truncated with no answers.
- Consequence: the client gets the module's baked address, or with no baked address NOERROR with a lone CNAME, where the iterator's combined answer carried the target's NXDOMAIN/SERVFAIL or the real address. No "no reply from Unbound" warning is written on this path. Tests treat an empty chase as the designed case; none covers a silent or failing Unbound. (B:local-logic:C3 also states the oversize reply of B31.)
- Sources: B:external-contracts:C3 (supported; suspicion), B:failure-paths:C6 (supported; likely), B:local-logic:C3 (supported; likely), B:sibling-parity:11 (supported; likely), B:state-consistency:C10 (supported; suspicion, outside lens)
- Cleanup: no

## B31. A reply the proxy builds is sent whole over UDP: no size check, never TC
- Where: `proxy:256-260`, `proxy:399-402`, `proxy:545`, `proxy:584`; `wire:299-334`
- Wrong: `_answer()` output (planted CNAME plus every chased record; block answers) is never checked against 512 octets (no EDNS) or the client's advertised size and TC is never set (RFC 1035 4.2.1, RFC 6891 6.2.3/6.2.5). The chase advertises 1232 whatever the client advertised; with no OPT the chase answer may be up to 512 and the CNAME is added on top.
- Scenario: a UDP client without EDNS asks a SafeSearch-redirected or CNAME-validated name whose target has a large address set (about 30 A records).
- Consequence: an oversized datagram that a conforming stub may reject or that is fragmented or dropped; no TC, so no TCP retry. Relayed replies are unaffected. (B:external-contracts:C2 also states the `struct.error` of B33; B:sibling-parity:21, under B49, also states this.)
- Sources: B:external-contracts:C2 (supported; likely), B:failure-paths:C27 (supported; suspicion, outside lens), B:resources:C11 (supported; suspicion), B:security:20 (supported; suspicion, outside lens)
- Cleanup: no

## B32. `return_rcode` from the first lookup survives the SafeSearch chase
- Where: `proxy:368-376`, `proxy:393-404`; `module:7295-7297`, `module:7343-7383`, `module:7690-7698`
- Wrong: the first upstream reply sets `qstate.return_rcode` to its error rcode. The module plants the CNAME and asks restart without resetting it; `_chase_cname` replaces `return_msg` and leaves `return_rcode`. The module resets it only when the chase found an address or a baked address exists.
- Scenario: a SafeSearch CNAME entry with no baked address, Unbound answers the original name SERVFAIL/REFUSED, the chase finds no address of the asked type.
- Consequence: `_send` sees rcode != 0 and sends a bare SERVFAIL/REFUSED where Unbound's restarted iterator would give NOERROR + lone CNAME (the result `T/test_safesearch.py:218-224` pins after a first lookup that succeeded). The test covers only rcode 0.
- Sources: B:local-logic:C2 (supported; likely), B:state-consistency:C7 (supported; suspicion)
- Cleanup: no

## B33. A proxy-built reply over 65535 bytes raises `struct.error` in the TCP handler
- Where: `proxy:543-548`; `wire:332`
- Wrong: `struct.pack("!H", len(reply))` raises `struct.error`, which is not an `OSError`; only `OSError` is caught. Same for one RR's rdata over 65535 in `encode`. Rdata names are written uncompressed, so the re-encoded output is larger than Unbound's input.
- Scenario: SafeSearch chase over TCP: planted CNAME plus every answer RR of an upstream reply already near 64 KiB.
- Consequence: the TCP/DoT client loses its connection without a reply; an unhandled-exception traceback goes to the log (one report: to the logging root / `py_error.log`, not `dns_proxy.log`). The `finally` still frees the slot. (B:local-logic:C20 also states the pre-`try` calls of B55.)
- Sources: B:failure-paths:C9 (latent; likely), B:resources:C10 (latent; likely), B:local-logic:C20 (latent; likely)
- Cleanup: no

## B34. A non-QUERY opcode is forwarded and Unbound's silence is returned as is: no SERVFAIL, no log line
- Where: `proxy:334-338`; docstring `proxy:15`, `proxy:26-28`
- Wrong: the opcode path returns `await forward(wire)` raw; both sibling paths (`proxy:348-351`, `proxy:361-363`) turn None into SERVFAIL plus a warning. "silence is a SERVFAIL, as in the module mode" and the `--timeout` text hold only for opcode 0.
- Scenario: NOTIFY/UPDATE/STATUS while Unbound is down, silent or restarting.
- Consequence: the UDP client gets nothing; over TCP the connection stays open with no frame; the log shows nothing. `T/test_frontend_e2e.py:192` tests only the answered case. B:claims-vs-code:5 adds: "every other query is forwarded to Unbound" / PR body "Everything else goes to Unbound" exclude QDCOUNT != 1, more than 8 extra records and unparseable questions, which the proxy answers FORMERR itself.
- Sources: B:claims-vs-code:5 (supported; sure), B:failure-paths:C7 (latent; suspicion), B:local-logic:C4 (supported; sure), B:sibling-parity:5 (default; sure)
- Cleanup: no

## B35. Non-QUERY opcodes are forwarded unparsed, before the one-question and `MAX_QUERY_RRS` checks
- Where: `proxy:337-338`, `proxy:331`
- Wrong: the packet and its reply are relayed unparsed, with any counts; the "hostile packet costs a constant" claim does not cover this path.
- Scenario: NOTIFY/UPDATE/garbage with any counts.
- Consequence: the cost is Unbound's; the packet is never parsed, logged or shown to the module.
- Sources: B:resources:C21 (supported; suspicion, outside lens)
- Cleanup: no

## B36. The observer swallows every `sendto` `OSError`; with a root-owned 0600 socket upstream-block logging silently never works
- Where: `proxy:19`, `proxy:32-35`, `proxy:433-456`, `proxy:747-749`; `observer:91-98`
- Wrong: the socket is 0600 and owned by whoever the proxy runs as; the comment says "only its owner (the user Unbound runs as) can report". The observer's `except OSError: pass` treats `EACCES`, `ENOENT`, `ECONNREFUSED`, `EMSGSIZE` all as "the proxy is not listening"; the `except Exception` branch warns once, the `OSError` branch never. The proxy cannot know either.
- Scenario: the proxy started without `--user unbound` (the documented default and the docstring's own example) with Resolver forwarding; or Unbound running as another user; or the proxy running `--no-module` while Unbound still loads the observer.
- Consequence: upstream-block logging and the Upstream counter stay at zero with no message anywhere; the PR claim "Upstream-block logging therefore keeps working" depends on a flag the docstring calls optional. Tests run both ends as one user. The shipped rc line passes `--user unbound`.
- Sources: B:claims-vs-code:6 (supported; likely; also states the bind/chmod window of B71), B:failure-paths:C18 (supported; suspicion), B:local-logic:C22 (supported; suspicion)
- Cleanup: no

## B37. The report caps admit reports far larger than one FreeBSD Unix datagram can carry; `EMSGSIZE` is silent
- Where: `proxy:95-97`, `proxy:445-452`; `observer:84-94`; `T/test_upstream_observer.py:279-290`
- Wrong: the proxy accepts 8 options x 8192 hex digits plus a 1024-char name (about 66 KiB of JSON; the JSON doubles option bytes as hex and a qname is up to 4 chars per byte), but one report is one AF_UNIX datagram. FreeBSD `net.local.dgram.maxdgram` is 2048 (8192 on newer releases) and `recvspace` 4096/16384 (from memory). Nothing sizes the socket buffer. Tests at the cap call `relay_upstream_response` directly, never the socket, and run on Linux.
- Scenario: an upstream reply with large EDNS options (padding from a DoT forwarder, long EDE text, NSID) plus a long name, exceeding about 2 KiB of JSON.
- Consequence: `sendto` fails with `EMSGSIZE`, swallowed; that upstream block is never logged or counted and nothing says why. (Several sources also state the burst loss of B38 and the reject-whole of B39.)
- Sources: B:claims-vs-code:25 (hostile; suspicion, outside lens), B:external-contracts:C12 (supported; suspicion, from memory), B:internal-interactions:9 (supported; suspicion), B:resources:C7 (supported; suspicion), B:sibling-parity:14 (supported; suspicion, rests on memory)
- Cleanup: no

## B38. Observer reports are dropped silently whenever the proxy's loop is not reading; no counter on either side
- Where: `observer:80-94`; `proxy:450-452`, `proxy:591-596`
- Wrong: the observer sends one datagram for every upstream response (blocks or not) with a non-blocking `sendto` into a small kernel queue (Linux `net.unix.max_dgram_qlen` 10; FreeBSD `recvspace` a few KiB, from memory) and swallows `OSError`. The receiver is the proxy's single event loop.
- Scenario: the loop is busy (module boot before `serve_observer` exists, a blocking module call per B13, `deinit`), or a burst of uncached queries.
- Consequence: upstream blocks (issue #267 rows, the Upstream counter) go missing under exactly the load where they matter; nothing records the loss. Inside Unbound the callback was synchronous and lost nothing.
- Sources: B:concurrency:C10 (default, forwarding mode; suspicion), B:resources:C6 (supported; likely)
- Cleanup: no

## B39. A report over the option caps is rejected whole as "malformed", so the upstream block in it is not logged
- Where: `proxy:95-96`, `proxy:277`, `proxy:285`, `proxy:424-430`
- Wrong: more than 8 EDNS options, or one option over 4 KiB, rejects the whole report instead of truncating; the in-Unbound module has no such cap. The comment justifies 4 KiB as "more than an upstream UDP reply holds", but the observer fires on every upstream response: with DoT forwarding or a TC retry the response arrives over TCP and an option may be up to 65535 bytes. The rejection uses up the one-time "malformed upstream report" warning.
- Scenario: an upstream reply with cookie + NSID + padding + several EDEs + others; or an upstream TCP/DoT reply with one option over 4096 bytes.
- Consequence: the block (EDE 15/17, or NXRA which needs no option) is not logged; the single warning blames the observer; later really malformed reports are silent.
- Sources: B:local-logic:C9 (supported; likely), B:resources:C8 (supported; likely)
- Cleanup: no

## B40. Overload warnings re-arm only when the count reaches zero; on a busy box later overloads are silent
- Where: `proxy:48-49`, `proxy:505-513`, `proxy:552-554`, `proxy:567-571`, `proxy:586-588`; `proxy:427-429`; `T/test_connection_limits.py:5`, `:221-242`
- Wrong: `tcp_overloaded` is cleared only when `_clients` is empty and `udp_overloaded` only when `udp_inflight == 0`, not when the count falls below the cap. The docstring says "one log line per burst" / "per flood". No drop counter exists; there is no line saying the overload ended. (The malformed-report warning is once per process.)
- Scenario: a resolver with always at least one TCP/DoT client connected (phones with Private DNS) or continuous UDP hits the cap, drains to normal load but not to zero, and hits it again later.
- Consequence: one warning ever; the second and later overloads drop queries or connections with no log line. The test re-arms only through a full drain.
- Sources: B:claims-vs-code:10 (supported; sure), B:concurrency:C13 (default; sure), B:failure-paths:C24 (supported; suspicion), B:local-logic:C25 (default; suspicion), B:resources:C15 (supported; likely), B:state-consistency:C5 (default; likely), B:ui-behaviour:C11 (supported; likely)
- Cleanup: no

## B41. `drop_privileges` empties the supplementary groups; the docstring says they are set to the user's
- Where: `proxy:21-23`, `proxy:149-157`; `T/test_privilege_drop.py:249,265`
- Wrong: docstring: "supplementary groups, group and user are set to NAME's". Code: `os.setgroups([])` (`os.initgroups` would do what the sentence says; Unbound itself calls `initgroups()` for its `username`, from memory). The test pins `"Groups": []`.
- Scenario: `--user unbound` where a log or data directory is reachable only through a supplementary group.
- Consequence: the module can write a file when hosted by Unbound and gets `EACCES` when hosted by the proxy; the documentation says the opposite. On a stock pfSense the account has only its primary group. Second branch (B:local-logic:C10): started as non-root with `--user <self>`, `setgroups` fails EPERM and the proxy exits 1, although the docstring says becoming the user the process already is "works".
- Sources: B:claims-vs-code:2 (default; sure), B:external-contracts:C23 (latent; suspicion), B:local-logic:C10 (supported; likely), B:security:15 (supported; sure), B:sibling-parity:22 (supported; sure, outside lens)
- Cleanup: no

## B42. A DoT failure leaves DoT off with one log line while plain DNS serves
- Where: `proxy:696-704`, `proxy:732-733`, `proxy:230-239`
- Wrong: an unusable certificate, an encrypted key, or a DoT port that binds nowhere turns DoT off; failure does not deny. Deliberate per the docstring.
- Scenario: the admin enabled DoT; the certificate is later deleted or replaced by one with a passphrase.
- Consequence: opportunistic DoT clients fall back to clear text with no notice in the GUI; the admin believes DNS is encrypted.
- Sources: B:security:16 (supported; sure)
- Cleanup: no

## B43. A DoT configuration that cannot be read at start turns DoT off for the life of the process, transient causes included
- Where: `proxy:696-704`; `dot:62-70`
- Wrong: the stated ground is "a supervisor restart would not fix it"; transient causes are treated the same as permanent ones.
- Scenario: the proxy starts while `config.xml` is unreadable or half written, or the certificate is replaced a moment later.
- Consequence: DoT clients are refused until the next manual or apply-driven restart; one error line; the service shows as running.
- Sources: B:failure-paths:C17 (supported; suspicion)
- Cleanup: no

## B44. A `tlsport` that is not a port silently becomes 853, and a DoT port equal to the plain port is not noticed
- Where: `dot:84-87`; `proxy:732-733`
- Wrong: garbage in `tlsport` falls back to 853; with `tlsport` equal to `unbound/port` the DoT bind fails on every address with "Address already in use".
- Scenario: `unbound/tlsport` equal to `unbound/port`, or not a number.
- Consequence: DoT is off or on another port than the Resolver page shows; the only trace is per-address warnings, with no summary line that DoT is not served ("listening on" simply lacks the DoT entries).
- Sources: B:ui-behaviour:C14 (supported; suspicion)
- Cleanup: no

## B45. `_ca_chain` turns DoT off for one bad CA entry and resolves duplicate refids differently from pfSense
- Where: `dot:50-59`
- Wrong: a CA entry with an empty or bad `crt` raises and turns DoT off entirely, where pfSense's `ca_chain()` appends what it has (memory); with duplicate `refid`s the dict keeps the last `<ca>`, pfSense's lookup takes the first.
- Scenario: a config with an empty CA `crt`, or duplicate CA refids.
- Consequence: DoT off, or a different chain served than Unbound served.
- Sources: B:local-logic:C26 (supported; suspicion)
- Cleanup: no

## B46. A `caref` with no `<ca>` entry ends the chain with no log line
- Where: `dot:69-78` vs `dot:97-99`
- Wrong: a `sslcertref` with no `<cert>` is a `DotConfigError`; a missing CA is silent.
- Scenario: the certificate's CA entry was deleted, or an intermediate is not in config.xml.
- Consequence: DoT is served with an incomplete chain and no line says so; clients that need the intermediate fail the handshake.
- Sources: B:sibling-parity:19 (supported; suspicion)
- Cleanup: no

## B47. The proxy re-parses Unbound's reply with a stricter parser; a reply Unbound relayed but the parser rejects becomes SERVFAIL
- Where: `proxy:365`; `wire:242-261`
- Wrong: `dnswire.parse` raises on `rdata length mismatch` and parses obsolete types 3, 4, 7, 8, 9, 14 as names.
- Scenario: a zone owner returns records (MINFO/MB with free-form rdata, a name-type record in a non-IN class) that Unbound passes through.
- Consequence: names in that zone are unresolvable through the proxy though Unbound resolves them; each query costs a traceback in the log (feeds B10). Whether Unbound validates such rdata was not looked up.
- Sources: B:security:6 (hostile; suspicion)
- Cleanup: no

## B48. TXT rdata text is split with `shlex.split`, not master-file syntax
- Where: `wire:340-345`; `shim:273-282`; caller `module:7497-7505`
- Wrong: `shlex` is POSIX shell quoting. Probe: `"a\065b"` yields the 6 octets `a\065b` (master file: `aAb`); unquoted `don't` raises; `"a"b"c"` yields one string; a trailing `; comment` becomes two extra strings; a string over 255 octets is refused (Unbound's parser splits long strings, from memory).
- Scenario: `python_control_legacy` on; the control reply `'{}. 0 IN TXT "{}"'.format(q_reply, control_msg)` holds a backslash, a double quote or more than 255 octets; or a TXT query from localhost for `python_control.` plus a label containing `"` (kept raw by the shim, B26) or a long name.
- Consequence: different text returned, or `set_return_msg()` returns False, the module sets `MODULE_ERROR` and the client gets SERVFAIL where it used to get the control text. The legacy channel is off by default.
- Sources: B:external-contracts:C8 (latent; sure behaviour, suspicion reach), B:internal-interactions:17 (hostile/latent; likely), B:local-logic:C18 (supported; suspicion)
- Cleanup: no

## B49. The EDNS version of the query is never looked at; proxy-built replies never return BADVERS
- Where: `proxy:245-260`
- Wrong: `_edns_for` answers any client OPT with a version-0 OPT of size 1232 (DO copied); RFC 6891 6.1.3 requires BADVERS for an unimplemented version. Client options (cookie, NSID, padding on DoT) are dropped on built replies.
- Scenario: a query with EDNS version 1 for a DNSBL-listed name.
- Consequence: a block answer with NOERROR where Unbound, which checks the version before any module runs (from memory), answers BADVERS. Forwarded queries are unaffected. (B:sibling-parity:21 also states the oversize UDP answer of B31.)
- Sources: B:external-contracts:C18 (latent; likely), B:local-logic:C27 (supported; suspicion, outside lens), B:sibling-parity:21 (latent/hostile; suspicion)
- Cleanup: no

## B50. `_build_rrsets` gives the module rrsets and a TTL in a shape Unbound does not produce
- Where: `shim:196-227`
- Wrong: (a) an RRSIG that precedes the RRset it covers (or whose set is in another section) becomes an rrset of its own with `type_str` "RRSIG" and counts in `an_numrrsets`; `rrsets[0]` may then be it. (b) `rep.ttl` is the minimum over all RRs including RRSIGs and all sections, and 0 for an empty reply; Unbound uses per-rrset TTLs and a non-zero value for an RR-less reply (memory).
- Scenario: a signed answer with the RRSIG first; an empty reply.
- Consequence: `get_o_type` logs "RRSIG"; the module's `an_numrrsets > 1` CNAME-walk gate changes; TTL/type columns in the reply log differ.
- Sources: B:local-logic:C16 (supported; suspicion)
- Cleanup: no

## B51. A truncated UDP reply from Unbound is handed to the module as the answer
- Where: `proxy:365-374`
- Wrong: Unbound sets TC on a large reply; the proxy runs MODDONE on it.
- Scenario: a large answer over UDP.
- Consequence: MODDONE logs and counts it (often as NXDOMAIN, the answer section being empty) and runs CNAME validation on a partial chain; the client's TCP retry is logged and counted again.
- Sources: B:internal-interactions:14 (default; suspicion)
- Cleanup: no

## B52. When Unbound gives no reply the MODDONE pass is skipped
- Where: `proxy:360-363`
- Wrong: on `forward` returning None the state is forced to ERROR. Inside Unbound a resolution failure still runs MODDONE with `return_rcode` SERVFAIL, so the module logs its "reply" row and a SafeSearch CNAME name is still redirected (plant + restart).
- Scenario: a SafeSearch name slow or unreachable upstream beyond the proxy's 5 s.
- Consequence: SERVFAIL instead of the redirect/baked address; the reply row comes only from the servfail callback.
- Sources: B:local-logic:C14 (default; suspicion)
- Cleanup: no

## B53. A UDP retransmit of an in-flight query runs the module again
- Where: `proxy:565-573`, `proxy:353-358`
- Wrong: Unbound's mesh merged a retransmitted query into the one in flight, so the module saw one query; the proxy spawns a task per datagram and calls `operate` for each.
- Scenario: a client retransmits while its query is in flight.
- Consequence: duplicate log rows and counter increments for decisions made after resolution (CNAME validation blocks). Whether the module de-duplicates was not checked.
- Sources: B:concurrency:C18 (default; suspicion)
- Cleanup: no

## B54. `_send` runs outside `resolve()`'s `try`
- Where: `proxy:406-418`, `proxy:465-468`, `proxy:575-588`; `shim:351`
- Wrong: anything `_send` raises (`_answer`/`_error` encoding errors, the `assert` at `shim:351`) escapes `resolve()`.
- Scenario: the module returns a message the encoder rejects when serialising (a name `rr_from_text` accepted in rdata but `encode` cannot write), or sets `mesh_info.reply_list` to `None`.
- Consequence: UDP: no reply at all rather than SERVFAIL, one line `query task failed: <repr>` without traceback or query name. TCP: connection dropped.
- Sources: B:failure-paths:C10 (supported; suspicion)
- Cleanup: no

## B55. `_tcp_client` runs `proxy_endpoints`, `proxyv2.header` and `_TcpUpstream(...)` before its `try`
- Where: `proxy:515-531`
- Wrong: the `finally` that closes `writer` does not cover them; the UDP path has the same calls inside `try/finally` (`proxy:577-588`).
- Scenario: `ipaddress.ip_address` or `proxyv2.header` raises `ValueError` for a peer or local address they cannot parse.
- Consequence: the accepted connection is never closed (descriptor held until the peer goes away); "Unhandled exception in client_connected_cb". (Also stated in B:local-logic:C20, listed under B33.)
- Sources: B:failure-paths:C8 (latent; likely)
- Cleanup: no

## B56. `stop()` neither cancels nor awaits TCP/DoT handler tasks; `shutdown(module)` runs while they are alive
- Where: `proxy:487-503`, `proxy:515-554`, `proxy:759-762`
- Wrong: `asyncio.start_server` handler tasks are not in `self._tasks`; `stop()` closes client writers and cancels only UDP tasks. `serve()` then runs `deinit` and `shim.uninstall()` (removing injected names from `builtins`); handlers are cancelled later by `asyncio.run`'s cleanup. A handler suspended in `wait_for` whose inner read already completed is not cancelled on Python 3.11 (from memory) and goes on into `self._operate(qstate, MODULE_EVENT_MODDONE)` on a de-initialised module.
- Scenario: stop with a TCP client whose upstream reply is delivered while `shutdown()` blocks the loop.
- Consequence: rarely, a `NameError` traceback from `operate` at stop, or a module call that reopens SQLite through the synchronous fallback after `deinit` closed it. (Also stated in B:resources:C18, listed under B57.)
- Sources: B:concurrency:C7 (default; suspicion)
- Cleanup: no

## B57. A failure in `serve_listeners` part-way leaves the not-yet-served listener sockets open
- Where: `proxy:470-485`, `proxy:728-744`, `proxy:759-762`
- Wrong: raw `listeners`/`dot_listeners` sockets are closed only on the pre-boot failure path (`proxy:737-740`). Sockets not yet handed to asyncio are not in `_servers`/`_udp`, so `stop()` does not close them; the DoT listeners are never closed when the plain `serve_listeners` call fails.
- Scenario: `asyncio.start_server` or `create_datagram_endpoint` raises for the second address.
- Consequence: leaked bound sockets until process exit; in a host that calls `serve()` (the tests) the port stays taken. (B:resources:C18 also states the unawaited handlers of B56 and the KILL of B14.)
- Sources: B:failure-paths:C11 (latent; sure by reading), B:resources:C18 (latent; likely)
- Cleanup: no

## B58. `Frontend(module, parse_hostport(args.upstream), args.timeout)` sits between the two `try` blocks of `serve()`
- Where: `proxy:741`
- Wrong: a failure there is covered by neither cleanup.
- Scenario: `serve()` called with a namespace whose `upstream` did not go through `parse_args` (tests, any other caller).
- Consequence: the module is booted and never shut down (`deinit` not run, shim left installed, `sys.stderr` left as the module's queue-backed logger, so this failure's own traceback may never be written); no listener is closed.
- Sources: B:failure-paths:C12 (latent; sure by reading)
- Cleanup: no

## B59. Cleanup steps at stop are chained without protection
- Where: `proxy:487-503`, `proxy:759-762`, `proxy:130-135`; `module:3963-3964`
- Wrong: if `frontend.stop()` raises (for example `os.unlink` of the observer socket fails with anything but `FileNotFoundError`), query tasks are not cancelled and `shutdown(module)` is skipped; if `module.deinit` raises (`maxmindReader.close()` is unguarded), that exception replaces the one that ended `serve()`.
- Scenario: the module directory became unwritable or was replaced while the proxy ran; or `deinit` fails.
- Consequence: the module's queued database writes and log lines are not flushed; the real cause of the stop is replaced by a secondary traceback; exit status 1 on a normal stop.
- Sources: B:failure-paths:C13 (latent; likely)
- Cleanup: no

## B60. `install()` mutates process state before its `try`; a failing `chdir` leaves the shim half installed
- Where: `shim:437-449`; `proxy:114-127`
- Wrong: `install()` sets `_saved`, injects the builtins, inserts into `sys.path` and calls `os.chdir` before its `try`; `boot()` calls `install()` outside its own `try`.
- Scenario: `--module-dir` missing or not searchable by the user the process dropped to (`chdir` runs after `drop_privileges`).
- Consequence: daemon: traceback, exit 1, relaunch every 5 s. Host process: the next `install()` raises "shim already installed; uninstall() first", hiding the real cause. `T/test_unbound_shim.py:346` covers only a failing import.
- Sources: B:failure-paths:C15 (supported; likely)
- Cleanup: no

## B61. The `spec is None` guard for a missing `pfb_unbound.py` never fires
- Where: `shim:451-456`
- Wrong: `importlib.util.spec_from_file_location()` returns a spec for a `.py` path whether or not the file exists, so the "no pfb_unbound.py in ..." message is dead; the missing file surfaces as `FileNotFoundError` from `exec_module()`, which `main()` does not catch.
- Scenario: the proxy starts before `pfb_unbound.py` has been staged into `/var/unbound` (boot with `/var` on a RAM disk, first install).
- Consequence: a traceback in `dns_proxy.log` and exit 1 every 5 s until the file appears, instead of one clear line.
- Sources: B:external-contracts:C17 (supported, start order; sure mechanism)
- Cleanup: no

## B62. Logging is a blocking `print(..., flush=True)` to the supervisor's pipe, called on the event loop and inside exception handlers
- Where: `shim:78-80`; `proxy:362`, `proxy:378`, `proxy:465-468`
- Wrong: no protection around the log write.
- Scenario: the `daemon(8)` supervisor is gone (killed alone) or stalled (blocked writing a full disk).
- Consequence: gone: `BrokenPipeError` from `log_warn` inside `resolve()`'s `try` is caught, then `log_err` raises again from the handler, the query gets no reply and `_task_done` raises too. Stalled: the whole loop blocks in a log write and all DNS stops.
- Sources: B:failure-paths:C23 (latent; suspicion)
- Cleanup: no

## B63. `ensure_stderr_sink` guards only an unwritable `LOG_DIR`, not an unopenable `py_error.log`
- Where: `proxy:104-108`; `module:1598-1609`
- Wrong: `init_standard` gives up after two `IOError`s from `logging.basicConfig` and installs its logger-backed `sys.stderr` regardless.
- Scenario: `LOG_DIR` is writable by `unbound`, but `py_error.log` cannot be opened or removed (it is a directory, immutable, or the file system is full).
- Consequence: no root handler exists, so the first write to `sys.stderr` recurses through logging's last-resort handler: the endless recursion the docstring describes, in a case it does not cover.
- Sources: B:failure-paths:C25 (supported; suspicion)
- Cleanup: no

## B64. `ensure_stderr_sink()` configures the root logger before the module does, so `py_error.log` stays empty
- Where: `proxy:104-108`; `module:1599-1609`
- Wrong: `logging.basicConfig(stream=...)` installs a handler, making the module's own `logging.basicConfig(filename=py_error.log)` a no-op. Independently, the module's `basicConfig` configures the root logger of the whole proxy process.
- Scenario: `/var/log/pfblockerng` not writable by the user the proxy dropped to (the check runs after the drop).
- Consequence: `py_error.log`, which the UI offers as the Python error log, stays empty and the module's errors go to `dns_proxy.log`; in the normal case asyncio's own warnings land in `py_error.log` in the module's format.
- Sources: B:internal-interactions:11 (supported; suspicion)
- Cleanup: no

## B65. Every upstream failure is collapsed into `None` and reported as "no reply from Unbound"
- Where: `proxy:350`, `proxy:362`, `proxy:613-627`, `proxy:642-659`
- Wrong: no descriptors (`proxy:621-622`), connection refused, send error, timeout, TCP connect failure and EOF mid-reply all produce the same line.
- Scenario: the process runs out of descriptors, or Unbound is not running.
- Consequence: the operator looks at Unbound when the cause is the proxy's own descriptor limit, or cannot tell "refused at once" from "timed out". `T/test_hostile.py:179-203` pins this wording for `EMFILE`.
- Sources: B:failure-paths:C5 (supported; sure by reading)
- Cleanup: no

## B66. The stated caps omit descriptor multiplicity; nothing sets or checks `RLIMIT_NOFILE`
- Where: `proxy:48-50`, `proxy:89-90`
- Wrong: descriptors = 512 UDP upstream sockets + 128 client + 128 upstream TCP + 3 per listen address + observer + module files (sqlite, logs, kqueue watchers), about 800+. The process inherits whatever `daemon(8)`/rc gives it.
- Scenario: a soft limit of 1024 or lower.
- Consequence: at the limit `_forward_udp` returns None with one generic "no reply from Unbound" line per query (cause invisible, feeds B10); `open()` inside the module starts failing too. `T/test_hostile.py:179` covers only the one-socket EMFILE case.
- Sources: B:resources:C13 (supported; suspicion)
- Cleanup: no

## B67. The TCP slot is given back at `writer.close()`, but the descriptors live on
- Where: `proxy:536`, `proxy:551-552`
- Wrong: a TLS transport waits for the peer's close_notify up to asyncio's `ssl_shutdown_timeout` (30 s default; only the handshake timeout is set), and `upstream.close()` is not awaited. "128" bounds handler slots, not sockets (asyncio internals from memory).
- Scenario: DoT clients that connect, complete the handshake, half-close and never answer the shutdown, in a loop.
- Consequence: open descriptors exceed 2 x 128 by churn rate x 30 s; with the 512 UDP upstream sockets this is the path to `EMFILE`, after which UDP queries SERVFAIL and accepts stall.
- Sources: B:resources:C12 (supported; suspicion)
- Cleanup: no

## B68. `backlog=100` is below the cap of 128 and connections are accepted only when the loop runs
- Where: `proxy:213`
- Wrong: same backlog for every listener; nothing records overflow.
- Scenario: a burst of more than 100 new TCP/DoT connections while the loop is busy (B13).
- Consequence: the kernel drops SYNs silently; neither the cap log line nor anything else records it.
- Sources: B:resources:C19 (supported; suspicion)
- Cleanup: no

## B69. The comment says no UDP datagram is lost while the module boots; only the receive buffer's worth is kept
- Where: `proxy:207-208`
- Wrong: "UDP datagrams wait in the socket until serve_listeners() reads them, so none is lost while the module boots." Only up to the receive buffer (and 100 for the TCP backlog).
- Scenario: a large feed set, a boot of many seconds, a busy LAN.
- Consequence: queries beyond the buffer are dropped during every restart; the sentence says none.
- Sources: B:claims-vs-code:22 (default; suspicion)
- Cleanup: no

## B70. The observer socket is unlinked without an ownership or liveness check at start and at stop
- Where: `proxy:437-448`, `proxy:494-499`; `observer:91-94`
- Wrong: `serve_observer` does `lstat`, `unlink`, `bind`, `chmod` with no check that a live proxy owns the socket; `stop()` unlinks whatever is at the path.
- Scenario: two instances overlap (a start that bypasses `rc_stop`, a manual run, a supervisor respawn racing a slow stop, different or partly failing listen addresses); the older one's stop removes the newer one's socket file.
- Consequence: the survivor keeps a bound, unreachable socket; upstream blocks stop being logged and counted with no message (the observer swallows every `OSError`). The rc start runs `rc_stop || return 1` first. (B:concurrency:C9 also states the umask window of B71.)
- Sources: B:concurrency:C9 (latent; sure mechanism), B:state-consistency:C6 (latent; likely)
- Cleanup: no

## B71. The observer socket has umask-derived permissions between `bind()` and `chmod()`; the four path steps are not atomic
- Where: `proxy:437-456`; `T/test_upstream_observer.py:327`
- Wrong: `bind()` creates the file with mode `0777 & ~umask`; it is narrowed to 0600 afterwards. `lstat`, `unlink`, `bind`, `chmod` are separate steps on a relative path; `os.chmod` follows symlinks; the unlinked file may not be the one checked.
- Scenario: the service started with a permissive umask; or the proxy run with more privilege than the owner of `--module-dir` (no `--user`, B15) while another writer of the directory swaps the path between steps.
- Consequence: a window in which any local user who can reach `/var/unbound` may send forged upstream-block reports (one forged row); a privileged proxy can be made to chmod 0600 or unlink a file of the attacker's choice. Under `daemon(8)`'s usual 022, and with the shipped launch (uid `unbound`, directory owned by `unbound`), nothing is exposed. The test asserts the final mode only.
- Sources: B:external-contracts:C13 (latent; suspicion), B:security:11 (latent; suspicion), B:state-consistency:C13 (hostile; suspicion, outside lens), B:test-honesty:C23 (hostile; suspicion, outside lens)
- Cleanup: no

## B72. When `chmod` or the endpoint creation fails after `bind`, the socket file is left on disk
- Where: `proxy:437-456`
- Wrong: the `except` closes the socket and leaves the file with the umask's mode; `stop()` unlinks only when `_observer` is set. A second `serve_observer` call overwrites `_observer` and leaks the first transport and file.
- Scenario: `chmod` fails, or `create_datagram_endpoint` fails.
- Consequence: a dead socket file stays in the module directory; `serve()` logs "upstream-block detection is off" and never removes it.
- Sources: B:failure-paths:C19 (latent; suspicion), B:local-logic:C21 (latent; likely)
- Cleanup: no

## B73. The observer sends client address and query name to whatever is bound at `pfb_upstream.sock`
- Where: `observer:41`, `observer:84-92`
- Wrong: no check of who owns the socket.
- Scenario: the proxy is down, or runs `--no-module` (no socket made) while Unbound still loads the observer; another process with write access to `/var/unbound` binds that name.
- Consequence: that process receives a live per-client DNS query log.
- Sources: B:security:12 (latent; suspicion)
- Cleanup: no

## B74. Observer reports are trusted on file mode alone; `qname` is never validated as a name and callback failures log per report
- Where: `proxy:267-291`, `proxy:420-431`; `shim:358-367`; `module:3938`
- Wrong: `client` is validated as an address, option data as hex, numbers as u16; `qname` is any non-empty string up to 1024 characters (any Unicode). Each callback failure is logged per report without a limit, unlike the malformed-report path (one warning).
- Scenario: anything running as the socket owner (`unbound`, e.g. a compromised Unbound) sends well-formed reports with a forged client and name, or with a name that makes `inplace_cb_query_response` raise.
- Consequence: forged "Upstream_Block" rows and counters for any client and any name (the module reads only `qname_str`), i.e. log injection into `dnsbl.log`; one error line per datagram in the unrotated log. Low gain: same uid as the proxy.
- Sources: B:failure-paths:C26 (hostile; suspicion), B:security:10 (hostile, local; likely), B:sibling-parity:18 (hostile, same uid as Unbound; suspicion)
- Cleanup: no

## B75. What crosses the observer socket is not "the raw upstream response"
- Where: PR body; `proxy:30-34`, `proxy:267-291`; `T/test_integration_unbound.py:486-488`; `module:3918-3945`
- Wrong: the observer sends five facts (client, qname, qtype, flags, EDNS options); the proxy rebuilds `shim.DnsMsg(qinfo, flags, [], [], [])`, a response with no records, and `_upstream_report` calls that "the raw response". qclass is dropped (always IN).
- Scenario: a later module change that looks at answer records in `inplace_cb_query_response` (for example a null-address signature).
- Consequence: today the callback reads only flags and options, so output matches; such a change would work inside Unbound and silently never fire in proxy mode, while every description says the callback gets the raw response.
- Sources: B:claims-vs-code:7 (default; sure)
- Cleanup: no

## B76. The observer dereferences `reply_list.query_reply.addr` directly where the module uses `getattr` with a fallback
- Where: `observer:83-86` vs `module:3903-3915`
- Wrong: the module falls back to 127.0.0.1 when `query_reply` or `addr` is missing.
- Scenario: a mesh state whose first reply entry has no `query_reply` or no `addr` (whether pythonmod can hand such an entry is not checked).
- Consequence: inside Unbound the block is logged against 127.0.0.1; through the observer the report raises, is warned once, and this and every later such block is lost silently.
- Sources: B:sibling-parity:13 (latent; suspicion)
- Cleanup: no

## B77. `pfb_upstream_observer.py` is staged with the shipped files but is not part of the module fingerprint
- Where: `module:653`; `inc:331`; `pfblockerng.sh:404`
- Wrong: a change to the observer alone is not detected as drift.
- Scenario: a package update changes only the observer.
- Consequence: Unbound keeps running the old observer until something else restarts it; its report format and the one the proxy parses can differ, and every report is dropped as malformed (warned once).
- Sources: B:internal-interactions:16 (latent; suspicion)
- Cleanup: no

## B78. In proxy mode a changed module fingerprint still takes the full "Resolver restart required" path
- Where: `inc:12608-12616`, `inc:13538-13543` (PHP, outside the Python scope); `module:1767-1770`
- Wrong: only the proxy loads the module, yet Unbound is restarted.
- Scenario: a package update changes `pfb_unbound.py` while the proxy hosts it.
- Consequence: Unbound is restarted (cache lost, DNS down) and the proxy after it. The marker itself converges (the proxy's `init_standard()` rewrites it at boot).
- Sources: B:internal-interactions:19 (default; suspicion)
- Cleanup: no

## B79. Proxy log lines carry no time, and `dns_proxy.log` is not in the GUI log viewer
- Where: `shim:78-80`; `inc:4061`; `www/pfblockerng/pfblockerng_log.php:76-78`
- Wrong: `_log` prints `pfb_dns_proxy <level>: <msg>` only; `daemon -o` adds no timestamps and `daemon -r` appends every restart to the same file. The viewer's `logs` array does not name `dns_proxy.log`.
- Scenario: any event the docstring says is reported by "one error line": DoT off, an address skipped, upstream-block detection off, overload, no reply from Unbound.
- Consequence: the person who can fix it is not told in the GUI, and whoever opens the file over SSH cannot tell which start or hour a line belongs to.
- Sources: B:ui-behaviour:C3 (default; sure)
- Cleanup: no

## B80. The reason in "cannot listen on ..." is wrong for a `socket.gaierror`
- Where: `proxy:200-227`
- Wrong: `os.strerror(exc.errno)` is applied to every `OSError`, including `socket.gaierror`, whose `errno` is an EAI code. `ListenError` promises "the message names the address and says why". `exc.strerror` would be right here. `UnicodeError` (host failing IDNA encoding) is re-raised as is.
- Scenario: `--listen` holds something that is not a literal address (`--listen lan`, `999.1.1.1`, a typo, a scoped address whose interface is gone). Probe: `cannot listen on no-such-host.invalid:5300: Unknown error -2`; on FreeBSD EAI_NONAME is 8, which reads "Exec format error" (from memory).
- Consequence: the operator reads a false cause. PHP filters addresses with `is_ipaddr`, so no caller does it today. (B:claims-vs-code:9 and B:failure-paths:C20 also state the `--port` overflow of B81.)
- Sources: B:claims-vs-code:9 (latent; likely), B:external-contracts:C15 (latent; sure), B:failure-paths:C20 (latent; likely), B:local-logic:C11 (supported; likely), B:ui-behaviour:C5 (supported; sure on Linux, likely on FreeBSD)
- Cleanup: no

## B81. `--port` has no range check; an out-of-range port is an uncaught `OverflowError`
- Where: `proxy:204-227`, `proxy:672-673`, `proxy:689-692`, `proxy:765-771`
- Wrong: `--port` is `type=int`. `bind()` raises `OverflowError`, which is not an `OSError`, so it is neither a `ListenError` nor caught by `main()`. `--upstream` is validated at parse time with a usage error; `--port`, `--timeout` and `--listen` are not.
- Scenario: `--port 70000` or `--port -1`. Probe: `OverflowError: bind(): port must be 0-65535.`
- Consequence: a traceback and exit 1 instead of the documented one-line error or a usage message; under `daemon -r` it repeats every 5 s. The rc generator validates the port. (B:local-logic:C13 and B:sibling-parity:20 also state the unvalidated `--timeout` of B82.)
- Sources: B:external-contracts:C16 (latent; sure), B:local-logic:C13 (latent; sure), B:sibling-parity:20 (latent; likely), B:ui-behaviour:C6 (latent; sure)
- Cleanup: no

## B82. `--timeout` accepts zero, negative, `nan` and `inf`
- Where: `proxy:678`, used at `proxy:625`, `proxy:647-654`
- Wrong: an unchecked float.
- Scenario: `--timeout 0` or `-3`: every wait expires at once. `--timeout inf`: a silent Unbound pins slots for ever. `nan`: behaviour not traced.
- Consequence: 0/negative: every forwarded query is SERVFAIL plus a "no reply from Unbound" line, the cause named nowhere. `inf`: after 512 unanswered queries UDP is dead; TCP slots never freed. The rc script passes no `--timeout`.
- Sources: B:failure-paths:C21 (latent; suspicion), B:resources:C17 (latent; likely), B:ui-behaviour:C7 (latent; sure)
- Cleanup: no

## B83. `parse_hostport` accepts values that are not HOST:PORT
- Where: `proxy:179-183`
- Wrong: `"::1".rpartition(":")` gives host `":"`, port 1; `"2001:db8::5353"` gives host `2001:db8:` port 5353; `]:53` gives host `''`; `port.isdigit()` accepts non-ASCII digits (`1.2.3.4:٥٣` gives port 53); a host name is accepted and resolved per query through the system resolver, which on this box is the proxy itself. No address validation.
- Scenario: `--upstream` with an unbracketed IPv6 address, `]:53`, or `unbound.lan:5353`.
- Consequence: the proxy starts, listens, and answers SERVFAIL to everything with only per-query warnings; or silently talks to a default local address while the start line prints the text as typed; or each UDP forward asks the proxy for the name it needs in order to forward.
- Sources: B:local-logic:C6 (supported; sure), B:ui-behaviour:C8 (latent; sure)
- Cleanup: no

## B84. An empty `--listen` value binds the IPv4 wildcard
- Where: `proxy:210-213`, `proxy:672`, `proxy:725`
- Wrong: `args.listen` is `['']`, which is truthy, so the 127.0.0.1 default does not apply; `bind('', 0)` is `0.0.0.0`.
- Scenario: `--listen ''` (an unset shell variable in a hand-written command).
- Consequence: the proxy serves on every IPv4 address of the firewall, WAN included; the start line reads `listening on :53`. PHP filters with `is_ipaddr` first.
- Sources: B:ui-behaviour:C9 (latent; sure)
- Cleanup: no

## B85. IPv6 addresses are printed as `host:port` without brackets
- Where: `proxy:225`, `proxy:750-751`
- Wrong: no bracket form.
- Scenario: the default start: `::1` is always a listen address.
- Consequence: the log reads `listening on 127.0.0.1:53, ::1:53`, and `2001:db8::1:53` cannot be told from an address ending in `:53`; same in `cannot listen on ...`. Display only.
- Sources: B:ui-behaviour:C10 (default; sure)
- Cleanup: no

## B86. The client address handed to the module has its IPv6 scope id removed
- Where: `proxy:163-176`, `proxy:543`, `proxy:582`
- Wrong: the scope is stripped before the module sees the client.
- Scenario: a client on a link-local address (`fe80::...%em1`); needs a wildcard or hand-set listener (PHP excludes link-local listen addresses).
- Consequence: two clients with the same link-local address on different interfaces are one client in the reports. What Unbound shows for such a client is not checked.
- Sources: B:ui-behaviour:C16 (supported; suspicion)
- Cleanup: no

## B87. The TCP and UDP sockets of one IPv6 listener differ in `IPV6_V6ONLY` and `SO_REUSEADDR`
- Where: `proxy:210-219`
- Wrong: TCP comes from `socket.create_server` (sets `SO_REUSEADDR` and, for `AF_INET6`, `IPV6_V6ONLY=1`); the UDP socket is a bare `socket()` + `bind()` with the platform default (dual-stack on Linux, v6-only on FreeBSD unless `net.inet6.ip6.v6only=0`).
- Scenario: `--listen 0.0.0.0 --listen ::` on Linux. Probe: the second address fails with `Address already in use` whichever comes first; with `::` alone, UDP serves IPv4 clients and TCP does not.
- Consequence: one of the two wildcards is skipped with a warning (its TCP closed as well), or UDP and TCP of one listener serve different families. The PHP side passes explicit addresses only; `proxy_endpoints()` handling a "dual-stack wildcard" shows the case is meant to work.
- Sources: B:external-contracts:C9 (supported Linux, latent appliance; sure), B:local-logic:C12 (latent; suspicion), B:sibling-parity:12 (latent; sure on Linux, n/a FreeBSD)
- Cleanup: no

## B88. A UDP socket bound to a wildcard replies from the kernel-chosen source and reports `0.0.0.0` as PROXYv2 destination
- Where: `proxy:578-584`
- Wrong: no per-datagram destination address handling.
- Scenario: `--listen 0.0.0.0` on a multi-homed box.
- Consequence: the reply can come from another address than the one queried. The rc bakes specific addresses.
- Sources: B:local-logic:C28 (latent; suspicion, outside lens)
- Cleanup: no

## B89. The DoT private key is written to a temp file that a kill in the window leaves behind; the key stays in the unprivileged process's memory
- Where: `dot:102-113`; `proxy:756`
- Wrong: the key is written to `$TMPDIR` as root and removed by the context manager, before the SIGTERM handler exists (handlers are installed only after everything is up). `DotSettings.key_pem` stays referenced by `dot` in `serve()` for the whole process life, after the drop to `unbound`.
- Scenario: a TERM/KILL (rc stop, KILL at 5 s, `restart_service` racing a start) or power loss between write and exit.
- Consequence: plaintext `key.pem` left in `/tmp/pfb-dot-*` (0600 root in a 0700 dir) until `/tmp` is cleaned; key bytes kept in the unprivileged process. The key is already in `config.xml`; the window is milliseconds.
- Sources: B:resources:C16 (latent; suspicion), B:security:18 (latent; suspicion)
- Cleanup: no

## B90. `DotSettings` has the default dataclass `repr`, which prints `key_pem`
- Where: `dot:28-32`
- Wrong: no `field(repr=False)`.
- Scenario: any future log line, assertion message or debugger output that formats the settings object.
- Consequence: the Resolver's private key in a log. Nothing formats it today.
- Sources: B:security:17 (latent; sure)
- Cleanup: no

## B91. Unbound's PROXYv2 port on loopback believes any local sender about the client address
- Where: `inc:12488-12490` (PHP, outside the Python scope)
- Wrong: port 5353 accepts a PROXYv2 header from any local process.
- Scenario: a local process on the firewall sends a header naming another client.
- Consequence: it passes Unbound's ACL as, and is logged as, any client. Local processes on pfSense are mostly privileged already.
- Sources: B:security:23 (latent; suspicion, outside scope)
- Cleanup: no

## B92. `sec_status_secure = 4` does not match Unbound's enum, and the test compares the shim only with the repository stub
- Where: `shim:66-70`; `T/test_unbound_shim.py:62-69`
- Wrong: Unbound's enum: unchecked 0, bogus 1, indeterminate 2, insecure 3, `secure_sentinel_fail` 4, secure 5 (`util/data/packed_rrset.h:184` per one report; from memory per two). The constants test checks one stand-in against another.
- Scenario: the module starts using `sec_status_secure`, or a value crosses to a component holding the real number.
- Consequence: a status the module believes is "secure" is Unbound's "sentinel fail". No effect today: the module imports only `indeterminate` and `insecure`, and the shim never interprets `rep.security`.
- Sources: B:external-contracts:C7 (latent; sure), B:internal-interactions:18 (latent; suspicion), B:test-soundness:C18 (default; likely)
- Cleanup: no

## B93. The TCP forwarder takes the next framed message whatever its id; the UDP forwarder checks the id
- Where: `proxy:604-606` vs `proxy:653-654`
- Wrong: no id match on the TCP path.
- Scenario: Unbound (or anything on the upstream port) sends a frame that is not the answer to the pending query.
- Consequence: the TCP/DoT client is handed a reply with another id; in module mode it is parsed and run through MODDONE as if it answered this query. Today a timed-out connection is closed, so a late answer cannot arrive on it. No test covers TCP (`T/test_hostile.py:374-395` is UDP only).
- Sources: B:sibling-parity:8 (latent; suspicion)
- Cleanup: no

## B94. A module that asks for a restart without replacing the message gets the chase discarded
- Where: `proxy:356-382`, `proxy:414-415`
- Wrong: `relay` is set when MODDONE leaves `return_msg` untouched, also when the state is `MODULE_RESTART_NEXT`. If the upstream reply is a lone CNAME, `_chase_cname` accepts it as "planted", chases, runs MODDONE again, and `_send` returns the stale upstream bytes.
- Scenario: a module that restarts without replacing the message; the shipped module always plants a new one.
- Consequence: the client gets the un-chased reply while the module logged the chased one.
- Sources: B:claims-vs-code:24 (latent; suspicion, outside lens), B:state-consistency:C14 (latent; likely)
- Cleanup: no

## B95. Relay is chosen by object identity plus rcode equality; in-place edits of the upstream message are not detected
- Where: `proxy:371-374`
- Wrong: edits by the module to the same `DnsMsg` (`rep.security`, `rep.flags`, section lists) are not seen and Unbound's bytes are relayed.
- Scenario: a future in-place edit of the upstream message; today the module edits in place only messages it built itself.
- Consequence: such an edit is silently dropped.
- Sources: B:local-logic:C17 (default; suspicion)
- Cleanup: no

## B96. `_error` ORs `rcode` into the flags unmasked
- Where: `proxy:252`, `proxy:408-417`
- Wrong: a module `return_rcode` above 15 sets Z/AD/CD or higher bits in the reply header.
- Scenario: a module that sets an rcode above 15; the shipped module sets only 0 and 3.
- Consequence: wrong header bits in the reply.
- Sources: B:local-logic:C23 (latent; sure)
- Cleanup: no

## B97. `uninstall()` leaves the module's own imports cached and may remove the wrong `sys.path` entry
- Where: `shim:463-481`
- Wrong: it restores `pfb_unbound` in `sys.modules` but leaves what the module imported from the module dir (`pfb_dnsbl_regex_rules`) cached; `sys.path.remove` drops the first equal entry, which is the inserted one only while nothing was inserted before it.
- Scenario: a later `install()` from another directory.
- Consequence: the stale copy is reused.
- Sources: B:local-logic:C24 (latent; likely)
- Cleanup: no

## B98. `dnswire` text parsing is looser than a zone-text parser
- Where: `wire:163-165`, `wire:351`, `wire:358-359`, `wire:372`
- Wrong: `isdigit()`/`int()` accept non-ASCII digits in `\DDD` and TTL; `int()` in SOA accepts `+1`, `1_0`; `IPv6Address` accepts a `%scope`; a name without a trailing dot is taken as absolute.
- Scenario: garbage in the SafeSearch CSV or ini that Unbound would refuse.
- Consequence: it is encoded here.
- Sources: B:local-logic:C19 (latent; sure)
- Cleanup: no

## B99. A UDP task cancelled before its first step leaves `udp_inflight` one too high
- Where: `proxy:460-463`, `proxy:487-503`, `proxy:572-573`, `proxy:575-588`
- Wrong: the counter is incremented in `datagram_received` and decremented in a `finally` inside the coroutine; a task cancelled before it first runs never enters the `try`.
- Scenario: `stop()` cancels tasks spawned in the same loop iteration; today only at shutdown.
- Consequence: none today; a `Frontend` reused after `stop()`, or any other cancellation path, would leak slots toward the 512 cap.
- Sources: B:concurrency:C16 (latent; sure), B:resources:C20 (latent; suspicion), B:state-consistency:C9 (latent; likely)
- Cleanup: no

## B100. `boot()` records the stderr to restore before it knows the install will succeed
- Where: `proxy:118-119`; `shim:440-441`
- Wrong: a second `boot()` without `shutdown()` overwrites `_stderr_before_boot` with the module's logger object, then `install()` raises "already installed"; the later `shutdown()` restores `sys.stderr` to the logger.
- Scenario: only tests can reach it today.
- Consequence: stderr stays redirected for the rest of the process.
- Sources: B:state-consistency:C15 (latent; likely)
- Cleanup: no

## B101. The DoT upgrade relies on the ClientHello not having been read into the `StreamReader` before `start_tls()`
- Where: `proxy:533-536`
- Wrong: asyncio documents no such guarantee (the code comment states the reliance). Traced to hold in CPython 3.11 and 3.14 by implementation.
- Scenario: a different event loop (uvloop), an eager task factory, or a future CPython that changes when the first read is scheduled.
- Consequence: every DoT handshake stalls until the 10 s timeout: DoT dead while plain DNS works. `T/test_dot.py` would catch a break on CI's Python.
- Sources: B:external-contracts:C14 (latent; suspicion)
- Cleanup: no

## B102. The PR body's verification statements are not reproducible at this head
- Where: PR body "Evidence" (`pfb-body.md:36-50`)
- Wrong: "`run-gates.sh --diff origin/devel` at `7d2b3b7fa`: GATES: PASS" names a commit that is not the reviewed head `8ce115ea`. The smoke, UI and DNS Redirect results are RUN_IDs with no artefact in the repository (the redirect probe is "not committed"). "Every step ... has a red→green proof", "7-model review", "gate records map each one" point outside the checkout; no executed command and output tail is pasted (project rule: workflow.md Evidence).
- Scenario: a reviewer relies on the Evidence section.
- Consequence: the gate result covers an older tree; nothing shows the head passed (B104 is the kind of failure a gate run at head would show). The smoke file does exist with 16 tests.
- Sources: B:claims-vs-code:12 (default; sure), B:project-rules:C20 (default; suspicion)
- Cleanup: no

## B103. "Unbound never relays upstream EDE and forces RA=1/AA=0 on every reply" is evidenced for two cases under default configuration only
- Where: PR body; `proxy:30-31`; `observer:9-10`; `T/test_integration_unbound.py:655-673`
- Wrong: the pinning test covers two NXDOMAIN verdicts, one forward zone, `ede:` unset. "Every reply ... AA clear" is not true of Unbound in general (local-zone and auth-zone answers carry AA).
- Scenario: a pfSense configuration with `ede: yes`, or other reply classes.
- Consequence: if any configuration relays the signals, the stated reason for the observer is wrong there; no user-visible defect by itself.
- Sources: B:claims-vs-code:14 (default; suspicion)
- Cleanup: no

---

## B104. Two skipping test ids are missing from the skip allowlist
- Where: `T/test_privilege_drop.py:34`, `:254-256`; `tests/skip-allowlist.txt:79-81`; `.github/workflows/test.yml:158-168`
- Wrong: `NEEDS_ROOT` is applied to two parametrized tests. The allowlist lists only `test_the_real_process_serves_as_the_named_user_and_its_files_belong_to_that_user[nobody|root]`; `test_the_real_process_without_a_module_serves_as_the_named_user_and_needs_no_module_dir[nobody]` and `[root]` are absent (`grep -c` gives 0). Rule: testing.md L70 "A skip not on the file fails"; CONTRIBUTING L217-232.
- Scenario: CI runs `uv run pytest` as a non-root user, then `scripts/check_skip_allowlist.py`.
- Consequence: the "Skip allowlist" step should exit 1 on every run; if CI is green, the checker is not seeing these ids or the gate was not run at this head.
- Sources: B:cleanup:C34 (supported; suspicion, outside lens), B:project-rules:C1 (default; sure), B:test-honesty:C22 (default; likely, outside lens)
- Cleanup: no

## B105. The only tests of a real privilege drop are skipped whenever the runner is not root
- Where: `T/test_privilege_drop.py:34-36`, `:206`, `:254`; `tests/skip-allowlist.txt:79-81`
- Wrong: the tests that perform a real `setgroups/setgid/setuid` in a real process and check file ownership are `skipif(os.geteuid() != 0)`; no CI job runs the suite as root. Rule: testing.md L68 "Never read a skip as coverage".
- Scenario: CI as an unprivileged user.
- Consequence: the claim "binds, then drops root to `unbound`, then boots the module ... every file it creates belongs to NAME" rests on the test that replaces all three calls with recorders; a regression in the real drop (wrong order, a file created before the drop) passes CI.
- Sources: B:claims-vs-code:15 (default; likely), B:project-rules:C21 (supported; suspicion)
- Cleanup: no

## B106. The root-only tests are gated on `os.geteuid() == 0` alone
- Where: `T/test_privilege_drop.py:34-36`, `:206-266`
- Wrong: uid 0 without the capability to change identity is not excluded; the tests also need `/proc/PID/status`, the user `nobody`, and an interpreter that user can execute.
- Scenario: a rootless container or a user namespace where `setgroups` is denied.
- Consequence: the proxy exits 1 at the drop and both real-process tests fail with "the proxy never listened": a failure that is not a defect.
- Sources: B:test-soundness:C10 (supported; suspicion)
- Cleanup: no

## B107. The hang alarm raises `TimeoutError`, which the code under test catches, and the timer is one-shot
- Where: `T/hang_guard.py:22-31`; `proxy:541`, `proxy:547`, `proxy:626`, `proxy:655`; `T/test_connection_limits.py` `_until_closed`, `_slot_freed`; `T/test_no_module.py:188`; `T/test_hostile.py:243-256`
- Wrong: `hang_guard` arms `setitimer` once and raises `TimeoutError` (a subclass of `OSError`) from the signal handler in whatever frame is running. The product and helpers catch `TimeoutError`/`OSError` exactly where a hung test is likely executing.
- Scenario: the alarm fires while the main thread is inside `_tcp_client`, `_forward_udp`, `_TcpUpstream.__call__` or such a helper `try`.
- Consequence: the exception is swallowed or turned into another message, the timer is spent, and a test that really hangs stalls the worker with no limit (no other timeout exists in the `dev` environment). The guard's own test proves it only for a spin outside any event loop. A dedicated `BaseException` subclass, or re-arming, would close it. (Also stated in B:claims-vs-code:20, listed under B108.)
- Sources: B:concurrency:T1 (default, tests; suspicion), B:external-contracts:C20 (supported, tests; suspicion), B:test-soundness:C6 (supported; likely)
- Cleanup: no

## B108. The Docker image build can run inside a test body, under the 60 s per-test alarm
- Where: `T/test_unbound_clause_shape.py:79-105`; `T/hang_guard.py:4-5`, `:18-31`; `T/test_integration_unbound.py:177-180`
- Wrong: `_unbound()` is a context manager called from the two clause-shape tests, not a module-scoped fixture. `hang_guard` says the alarm does not cover module-scoped fixtures because "the Docker image build takes minutes". `_docker(... timeout=BUILD_TIMEOUT)` allows 900 s; the alarm allows 60 s and interrupts `subprocess.run`.
- Scenario: `test_unbound_clause_shape.py` run on a cold runner or alone, without the image `pfb-dns-frontend-unbound:trixie-py`.
- Consequence: `TimeoutError: test exceeded 60 s: hung?` whenever the build takes longer than 60 s; the verdict depends on cache state and network speed. Under `-n auto` several workers see the image missing and each starts its own build. (B:claims-vs-code:20 also states the swallowed `TimeoutError` of B107.)
- Sources: B:claims-vs-code:20 (supported; suspicion), B:test-soundness:C2 (default; likely)
- Cleanup: no

## B109. `hang_guard` replaces the process-wide `SIGALRM` handler and timer and does not restore the previous timer
- Where: `T/hang_guard.py:25-31`
- Wrong: on exit it sets `ITIMER_REAL` to 0 instead of restoring what was armed.
- Scenario: an environment with `pytest-timeout` (the `smoke` group, signal method); the file says `-p hang_guard` loads it "anywhere else".
- Consequence: after the first guarded test the outer plugin's timer is cancelled for the rest of that test (teardown included). Nothing in the unit run arms one today.
- Sources: B:test-soundness:C7 (supported; suspicion)
- Cleanup: no

## B110. Tests pick a port, release it, then assume it is still free (or unused on another address or protocol)
- Where: `T/dot_helpers.py:23-26`; `T/test_integration_unbound.py:149-154`; `T/frontend_helpers.py:192-194`; `T/test_listen_errors.py:37-41`, `:144-149`; `T/test_dot.py:222`; `T/test_no_module.py:311`; `T/test_privilege_drop.py:59`, `:213`, `:260`
- Wrong: (a) `free_port()`/`_free_port()` close the probe socket and return the number, later bound by the proxy or by Unbound in a host-network container; (b) `free_port()` as a "dead upstream" probes TCP only, the proxy then sends UDP there; (c) `FakeProxyUpstream` takes a TCP port and binds UDP on the same number unchecked; (d) `busy_port` occupies TCP on 127.0.0.2 and assumes the number free for TCP and UDP on 127.0.0.1. CI runs `pytest -n auto`.
- Scenario: another xdist worker or process takes or holds the port in between.
- Consequence: rare failures that are not defects: unpack error or `ListenError`, an answer from another worker's fake upstream instead of SERVFAIL plus a stray header in that test, `OSError` in `__aenter__` with the TCP server left open, an extra "cannot listen" line.
- Sources: B:concurrency:T2 (default, tests; likely), B:external-contracts:C22 (supported, tests; suspicion), B:test-soundness:C3 (default; suspicion)
- Cleanup: no

## B111. The real-Unbound test image is unpinned, never refreshed, and not the Unbound/Python pfSense ships
- Where: `T/test_integration_unbound.py:43-49`, `:177-180`, `:190`, `:504`; `T/test_unbound_clause_shape.py:85-88`; PR body
- Wrong: built from `debian:trixie-slim` with an unpinned `apt-get install unbound python3-unbound` (Python 3.13), cached for ever under a fixed local tag, run with `--network host`. The comment says signatures were "observed inside the same Unbound 1.26.1" (trixie ships 1.22.x, from memory); the PR's live smoke used 1.24.2. Nothing checks which version the image holds. The file's docstring calls these tests "the evidence" that Unbound accepts the header and applies ACL and logging to the real client.
- Scenario: Debian updates its package or the base tag moves; pfSense's Unbound differs in a detail the proxy relies on (pythonmod attribute, PROXYv2 handling, REFUSED shape); Docker Hub or the mirror is slow or down.
- Consequence: a real incompatibility on the appliance passes CI; CI starts failing with no change in the repository; a developer machine keeps the Unbound of its first build while CI gets the current one; unreviewed code runs with access to the host network namespace.
- Sources: B:claims-vs-code:13 (default; likely), B:external-contracts:C21 (supported; sure fact), B:project-rules:C10 (default; suspicion, outside lens), B:security:22 (latent; suspicion, tests), B:test-soundness:C8 (default; likely)
- Cleanup: no

## B112. Default `uv run pytest` now needs Docker, network and the `openssl` CLI; the toolchain documents were not updated
- Where: `T/test_integration_unbound.py:43-48`, `:140-180`; `T/test_unbound_clause_shape.py:80-90`; `T/dot_helpers.py:34-35`; CONTRIBUTING Toolchain table L41-48; testing.md L48
- Wrong: the tests `pytest.fail` (not skip) when Docker or `openssl` is absent; the rule says "Tools run directly on the host — no container" and the toolchain table names neither.
- Scenario: a contributor follows CONTRIBUTING, installs the listed tools, runs `uv run pytest`.
- Consequence: hard failures in tests unrelated to their change; offline or sandboxed runs cannot pass.
- Sources: B:project-rules:C9 (supported; likely)
- Cleanup: no

## B113. Shared Docker resources under `-n auto`
- Where: `T/test_integration_unbound.py:140-180`, also used by `T/test_unbound_clause_shape.py`
- Wrong: one fixed image tag is built and `--network host` containers are started without serialisation across xdist workers.
- Scenario: two workers build the image or start containers at once.
- Consequence: build races, or two containers contending for host loopback ports.
- Sources: B:project-rules:C30 (default; suspicion, outside lens)
- Cleanup: no

## B114. The tests depend on Linux-only facilities, so the proxy's behaviour on FreeBSD is exercised by no test
- Where: `T/test_listen_errors.py:40,101,144`; `T/test_privilege_drop.py:196-203,249`; `T/test_integration_unbound.py:185`; `T/test_unbound_clause_shape.py:46-47`; many `source="127.0.0.5"`
- Wrong: binding any `127.0.0.x` without configuring it, `/proc/<pid>/status`, `/proc/net/tcp` with host-order hex for little-endian, `docker run --network host`, and `Groups: []` after `setgroups([])` (on FreeBSD before 15 `setgroups(0)` keeps the effective gid).
- Scenario: running the directory on FreeBSD (the shipping platform) or macOS.
- Consequence: the tests fail there for reasons unrelated to the product; FreeBSD socket, credential and AF_UNIX semantics are untested, and the two real-drop tests are skipped in CI as well.
- Sources: B:external-contracts:C19 (latent; sure)
- Cleanup: no

## B115. Serving on an IPv6 address is exercised by no socket-level test
- Where: `proxy:210`, `proxy:526-530`, `proxy:578`; `T/*`; `T/test_integration_unbound.py:83` (`do-ip6: no`)
- Unpinned: the `AF_INET6` branch of `bind()`, a UDP `addr` 4-tuple (`addr[:2]`/`peer[:2]`), `--listen ::1` (the usage line's own example), and an IPv6 client's PROXYv2 header against a real Unbound (an INET6 header on an IPv4 transport, since Unbound is reached at 127.0.0.1 only). Mutation `family = socket.AF_INET` SURVIVED.
- Scenario: the launcher passes every configured IPv6 address (`inc:3984-3986`).
- Consequence: every IPv6 `--listen` address could be logged "cannot listen" and skipped, or Unbound could refuse the mixed-family header, with a green suite.
- Sources: B:test-honesty:C5 (supported; sure), B:sibling-parity:15 (supported; sure gap)
- Cleanup: no

## B116. The upstream TCP forwarder's timeouts and failure handling are unpinned
- Where: `proxy:647-658`; `T/frontend_helpers.py:231`; `T/test_frontend_e2e.py:456`; `T/test_hostile.py:179`, `:279`, `:374-395`
- Unpinned: the timeouts on the upstream TCP connect and reads, and "a fresh connection gets no second try". Mutations (a) read without `wait_for`, (b) connect without `wait_for`, (c) remove `if not reused: return None` all SURVIVED. Silence, a wrong-id reply and descriptor exhaustion are pinned for the UDP forwarder only; `FakeProxyUpstream(silent=True)` is silent on UDP only.
- Scenario: a TCP/DoT client, Unbound silent or connect fails.
- Consequence: such a client could wait for ever holding one of the 128 slots, or a dead Unbound could cost each TCP query two timeouts, with a green suite; B21, B22, B93 are not caught by any test.
- Sources: B:test-honesty:C4 (supported; sure), B:sibling-parity:16 (supported; sure gap)
- Cleanup: no

## B117. Unpinned: the UDP in-flight slot is given back when a query ends
- Where: `proxy:585-588`; `T/test_hostile.py:146`; `T/test_no_module.py:200`, `:220`
- Unpinned: replacing `self.frontend.udp_inflight -= 1` with `pass` SURVIVED. Both cap tests send one burst and stop; none sends a query after the burst drained.
- Consequence if it breaks: after 512 UDP queries in total the proxy drops every UDP query for good.
- Sources: B:test-honesty:C1 (default; sure)
- Cleanup: no

## B118. Unpinned: the per-query upstream UDP socket is closed
- Where: `proxy:628-629`; `T/test_hostile.py:179`
- Unpinned: replacing `transport.close()` with `pass` SURVIVED. No test counts descriptors or sockets.
- Consequence if it breaks: one descriptor leaks per forwarded UDP query until everything is SERVFAIL.
- Sources: B:test-honesty:C2 (default; sure)
- Cleanup: no

## B119. Unpinned: the upstream TCP connection is closed when its client connection ends
- Where: `proxy:549-550`
- Unpinned: removing `upstream.close()` SURVIVED. `FakeProxyUpstream` records headers only; no test asserts the upstream sees EOF after the client leaves.
- Consequence if it breaks: connections to Unbound pile up until Unbound reaches its incoming TCP limit.
- Sources: B:test-honesty:C3 (default; sure)
- Cleanup: no

## B120. Unpinned: the DoT port serves TLS only
- Where: `proxy:733`; `T/test_listen_errors.py:152`; `T/test_privilege_drop.py:106`
- Unpinned: `bind_all(listen, dot.port, udp=True)` SURVIVED. The tests assert `len(bound) == 3` and record `("bind", host)` without the `udp` argument.
- Consequence if it breaks: plain-text DNS answered over UDP on port 853 on every listen address.
- Sources: B:test-honesty:C6 (supported; sure)
- Cleanup: no

## B121. Unpinned: the observer's `sendto` is non-blocking ("an answer is never delayed")
- Where: `observer:51`, `observer:20`; `T/test_upstream_observer.py:122`
- Unpinned: removing `_sock.setblocking(False)` SURVIVED. Tests cover "no socket" and "stale socket", which fail at once in blocking mode too; none has a bound receiver that does not read.
- Consequence if it breaks: when the proxy stops reading and the queue fills, Unbound's worker blocks in `sendto` on each upstream response; resolution stalls for all clients.
- Sources: B:test-honesty:C7 (supported; sure)
- Cleanup: no

## B122. Unpinned: the observer warns once, and a lost report is silent
- Where: `observer:93-98`; `T/test_upstream_observer.py:122`, `:134`
- Unpinned: (a) `if True:` instead of `if not _warned` SURVIVED (the test calls the callback once); (b) deleting `except OSError: pass` SURVIVED (the generic `except Exception` still returns True, so the test passes for another reason than it names).
- Consequence if it breaks: (a) one warning per upstream response floods Unbound's log; (b) a proxy that is merely down uses up the once-only flag, so a real fault is never reported.
- Sources: B:test-honesty:C8 (supported; sure)
- Cleanup: no

## B123. Unpinned: a response for a query with no waiting client is still reported
- Where: `observer:85`; `T/test_upstream_observer.py:222`
- Unpinned: dropping `... if reply_list is not None else ""` SURVIVED. The proxy end is tested with `client=""`; the observer end never gets `reply_list = None`.
- Consequence if it breaks: upstream blocks seen on prefetch or other client-less fetches are not logged, and the one allowed warning is spent.
- Sources: B:test-honesty:C9 (supported; sure)
- Cleanup: no

## B124. Unpinned: `--timeout` reaches the Frontend, its default, and the default listen address
- Where: `proxy:302`, `proxy:678`, `proxy:725`, `proxy:741`; `T/test_frontend_e2e.py:392`
- Unpinned: `Frontend(module, upstream)` without `args.timeout`; `default=9.0` (both defaults); `args.listen or ["0.0.0.0"]` all SURVIVED. Every `serve()`/`main()` test passes `--listen`; tests needing a short timeout build `Frontend` directly.
- Consequence if it breaks: `--timeout` silently has no effect; a default listen of the wildcard would expose the proxy on every interface when started without `--listen`.
- Sources: B:test-honesty:C10 (supported; sure)
- Cleanup: no

## B125. Unpinned: header bits and EDNS of replies the proxy builds
- Where: `proxy:250-260`; `T/test_hostile.py:112`; `T/test_frontend_e2e.py:101`, `:211`, `:233`; `T/test_unbound_shim.py:262`
- Unpinned: dropping RA from `_error`; dropping `additional=_edns_for(query)` from `_error`; dropping CD from `_answer`; dropping the AA term from `_answer` all SURVIVED. Error tests assert QR, RD and rcode only; no query in the suite sets CD; AA is asserted on the shim object, never on bytes sent.
- Consequence if it breaks: errors without RA, an EDNS client gets an error with no OPT (RFC 6891), a validating client loses CD, an authoritative block answer loses AA.
- Sources: B:test-honesty:C11 (default; sure)
- Cleanup: no

## B126. Unpinned: NXDOMAIN from Unbound stays in the message flags and is not the module's `return_rcode`
- Where: `proxy:368` (`base_rcode`)
- Unpinned: `base_rcode = reply.rcode` SURVIVED (the opposite break is caught by the REFUSED test). No Docker-free test sends a non-existent name through the module path; the Docker test asserts only the relayed bytes.
- Consequence if it breaks: the module's MODDONE pass and reply callback see `return_rcode = 3` for every natural NXDOMAIN.
- Sources: B:test-honesty:C12 (default; sure)
- Cleanup: no

## B127. Unpinned: `module.deinit()` is called on shutdown
- Where: `proxy:130-135`; `T/test_frontend_e2e.py:352`, `:470`
- Unpinned: replacing the call with `pass` SURVIVED; the tests assert the stderr and `sys.modules` restores done by the `finally`.
- Consequence if it breaks: watcher threads, queues, database handles and the MaxMind reader are never stopped or flushed; queued writes lost on every stop.
- Sources: B:test-honesty:C13 (default; sure)
- Cleanup: no

## B128. Unpinned: cleanup when start-up fails; no test makes `init_standard()` fail
- Where: `proxy:123-126`, `proxy:737-740`; `T/test_unbound_shim.py:346`
- Unpinned: removing the cleanup lines in `boot` (shim uninstalled, stderr restored) and in `serve` (bound sockets closed) both SURVIVED. The whole `RuntimeError("pfb_unbound.init_standard() failed")` path (exit status, message) is unexercised.
- Consequence if it breaks: a boot failure's traceback goes to the module's logger-backed stderr and the operator sees nothing.
- Sources: B:test-honesty:C14 (supported; sure)
- Cleanup: no

## B129. Unpinned: rrset grouping, case-insensitive owner comparison and minimum TTL in `_build_rrsets`
- Where: `shim:209`, `shim:217-227`; `module:3529-3545`, `module:7263`, `module:7545`; `T/test_unbound_shim.py:294`
- Unpinned: `if True:` (never group); `owner = rr.name`; `max(...)` all SURVIVED. Every test zone has one address per name.
- Consequence if it breaks: an ordinary answer with several A records, or a 0x20 mixed-case owner, reaches the module in a shape Unbound never produces: wrong address in `dns_reply.log`, CNAME validation walking different sets.
- Sources: B:test-honesty:C15 (default; sure)
- Cleanup: no

## B130. Unpinned: the default caps (512 UDP in flight, 128 TCP/DoT clients) and the report caps
- Where: `proxy:89-90`, `proxy:95-97`; `T/test_connection_limits.py:245`, `:356`
- Unpinned: `MAX_UDP_INFLIGHT = 5` and `MAX_TCP_CLIENTS = 12` both SURVIVED; every cap test passes its own small cap. The suite pins the two timeouts "because nothing else pins this value" but not these. Same for `MAX_REPORT_OPTIONS`, `MAX_REPORT_OPTION_HEX`, `MAX_REPORT_QNAME`.
- Consequence if it breaks: a wrong default ships.
- Sources: B:test-honesty:C16 (default; sure)
- Cleanup: no

## B131. Unpinned: a new UDP flood after the queue drained is logged again
- Where: `proxy:587-588`; `T/test_connection_limits.py:221`
- Unpinned: replacing `udp_overloaded = False` with `pass` SURVIVED. TCP has a re-arm test; UDP has none.
- Consequence if it breaks: only the first UDP flood in the life of the process is logged.
- Sources: B:test-honesty:C17 (supported; sure)
- Cleanup: no

## B132. Unpinned: sockets already opened for an address are closed when the rest of the bind fails
- Where: `proxy:220-222`; `T/test_listen_errors.py`
- Unpinned: removing the close loop SURVIVED. The tests make only the TCP bind fail, so `opened` is always empty on failure.
- Consequence if it breaks: TCP binds, UDP on the same port does not: the address is logged as skipped, yet a listening TCP socket stays open and unserved; TCP clients connect and hang.
- Sources: B:test-honesty:C18 (supported; sure)
- Cleanup: no

## B133. The module being told the real client address on the socket paths is pinned only by the Docker tests; the unit assertion is vacuous
- Where: `proxy:543`, `proxy:582`; `T/test_integration_unbound.py:312`, `:481`; `T/test_frontend_e2e.py:173`
- Unpinned: `resolve(data, dst[0], ...)` and `resolve(wire, dst[0], ...)` both SURVIVED in the 12 Docker-free files (Docker file not run with the mutation). `assert "127.0.0.1" not in row` cannot fail: `resolve()` is handed the client as an argument there and never sees the proxy's address.
- Consequence if it breaks: Group Policy bypass, per-client logging and `python_control`'s localhost check run against the listening address.
- Sources: B:test-honesty:C19 (default; likely)
- Cleanup: no

## B134. Unpinned: failures are logged (module-exception traceback, dead query task)
- Where: `proxy:378`, `proxy:468`; `T/test_frontend_e2e.py:255`
- Unpinned: removing each `log_err` SURVIVED. The test asserts the rcode only; no test greps for "query task failed".
- Consequence if it breaks: SERVFAIL or no answer with nothing in the log.
- Sources: B:test-honesty:C20 (default; sure)
- Cleanup: no

## B135. Unpinned: the idle timeout on the body of a TCP query
- Where: `proxy:540`; `T/test_connection_limits.py:250`
- Unpinned: `wire = await reader.readexactly(size)` without `wait_for` SURVIVED. The test covers a client that sends nothing at all, handled by the first `readexactly(2)` timeout.
- Consequence if it breaks: a client that sends the two length bytes and nothing more holds its slot for ever; 128 such connections shut out TCP and DoT.
- Sources: B:test-honesty:C21 (hostile; sure)
- Cleanup: no

## B136. Smaller unpinned behaviours with no user-visible defect named (test-honesty closing row)
- Where and what (all SURVIVED unless marked read only): `proxy:339` only `arcount` needs to be in the sum (`arcount > MAX_QUERY_RRS`); `proxy:337` opcode mask `0x7`; `proxy:398`, `proxy:402` the chase's `qclass` and the combined message's flags; `proxy:354` `query.flags` given to the qstate; `proxy:490-503`, `proxy:756` `stop()` closing client writers and cancelling tasks, and the SIGINT handler; `proxy:608-610` `error_received`; `shim:256` CD cleared in `from_message`; `shim:481` `callbacks.clear()` in `uninstall()`; `shim:50-51` only QR, AA, RA of `_PKT_WIRE` asserted (read only); `wire:77` `_MAX_HOPS` 150; `dot:40` whitespace removed from base64; `proxy:275` empty `qname` and `proxy:283` an option that is a JSON object have no row in `MALFORMED` (read only); `proxy:690-692` a bad `--upstream` ending in `parser.error` (read only); `observer:52-56`, `observer:60-63` socket-creation failure, registration failure and `deinit` (read only); `proxy:750` the `(DoT)` marker asserted absent, never present (read only); `T/test_frontend_e2e.py:173` vacuous absence assertion (B133).
- Sources: B:test-honesty:C24 (no reach given; sure)
- Cleanup: no

## B137. Smaller coverage gaps: AAAA baked fallback, MALFORMED cases, root-only drop tests
- Where: `T/test_safesearch.py:199-215`; `T/test_privilege_drop.py:34`; `T/test_upstream_observer.py:238-265`
- Wrong: the baked fallback is tried for four failure kinds on A and one on AAAA; the real privilege-drop tests skip without root while Docker and openssl absence "must fail, not skip" (see B105); `MALFORMED` has no case for an empty `qname`, a missing single key, or a `qname` that is not an encodable name (the code does not check that one, B74).
- Scenario: CI not running as root; AAAA SafeSearch with a failing target.
- Consequence: the drop to `unbound` and AAAA fallbacks can regress with a green run.
- Sources: B:sibling-parity:17 (supported; sure gap)
- Cleanup: no

## B138. Shutdown timing is only exercised on Linux, where the watchers wake at once
- Where: `T/frontend_helpers.py:344-345`; `T/test_privilege_drop.py:235-236`; `module:963-972`
- Wrong: `running_proxy` requires exit 0 within 10 s of SIGTERM on Linux, where the watchers use `pfb_reload_stop.wait()`. The FreeBSD branch (`waiter.wait(2.0)` / kqueue) is the one that produces B14.
- Consequence: the FreeBSD shutdown path cannot fail a test.
- Sources: B:concurrency:T5 (default, tests; likely)
- Cleanup: no

## B139. The UDP in-flight cap test polls without a bound, uses a fixed sleep as the absence barrier, and depends on read timing
- Where: `T/test_hostile.py:146-176` (`:165-167`)
- Wrong: `while len(collector.replies) < 4: await asyncio.sleep(0.01)` has no deadline of its own; then `await asyncio.sleep(0.3)  # the dropped six must not trickle in late`. asyncio reads one datagram per readiness event, so ten queries are taken over ten loop iterations while the first four hold their slots for only 0.3 s. Rules: testing.md L42; lang-python.md L18-22.
- Scenario: (a) fewer than four replies ever arrive: ends only at the 60 s alarm; (b) a dropped reply arrives after 0.3 s on a slow runner; (c) a slot frees before the last datagrams are read, more than four are forwarded.
- Consequence: (a) a slow, unlabelled failure; (b) the test passes although the limit leaked; (c) `(forwarded, answered) == (4, 4)` fails without a defect.
- Sources: B:concurrency:T3 (default, tests; suspicion), B:project-rules:C3 (default; sure)
- Cleanup: no

## B140. Waits without a watchdog, next to a helper that has one
- Where: `T/test_connection_limits.py:204`, `:238`, `:262` (`await frontend.finished.get()`); `T/test_hostile.py:165-166`
- Wrong: `_slot_freed` has a watchdog; these waits do not.
- Scenario: a handler that never finishes, or fewer than four replies.
- Consequence: the test ends at the 60 s alarm with "test exceeded 60 s: hung?" instead of the specific message, and is exposed to B107.
- Sources: B:test-soundness:C15 (default; sure)
- Cleanup: no

## B141. The "two clients at once" test hopes for overlap through a 0.3 s delay and never checks it happened
- Where: `T/test_integration_unbound.py:218-227`, `:448-481`; `T/frontend_helpers.py:275-317`
- Wrong: `AUTHORITATIVE_DELAY = 0.3` is described as "long enough that two queries sent together are both in flight". Nothing asserts both queries reached Unbound before the first reply; the TCP variant runs one round. Rules: testing.md L42 "fixed sleeps as coordination"; lang-python.md L18-22.
- Scenario: the second query reaches the container more than 0.3 s after the first (Docker start-up, loaded host).
- Consequence: the queries run serially, the named concurrency property is not exercised, and the test still passes.
- Sources: B:concurrency:T4 (default, tests; suspicion), B:project-rules:C5 (default; likely)
- Cleanup: no

## B142. Tests assert a 0.05 s wall-clock ceiling on one call
- Where: `T/test_hostile.py:38` (`SLOW = 0.05`), `:76-83`, `:89-93`, `:106-113`
- Wrong: `test_a_chain_of_200_compression_pointers_is_rejected_in_milliseconds` and three cases of `test_a_query_without_exactly_one_question_...` measure `time.perf_counter()` around one parse/`resolve()` and assert `< SLOW`. Rule: testing.md L42 "duration never an assertion". The bound is two orders of magnitude below what the comment says the unfixed code costs.
- Scenario: `-n auto` on a shared runner, run twice (coverage adds tracing overhead); a 50 ms scheduling pause or GC.
- Consequence: intermittent failure unrelated to the code; conversely a moderately slow regression passes on a fast machine.
- Sources: B:project-rules:C2 (default; sure), B:test-soundness:C4 (default; likely)
- Cleanup: no

## B143. Timeout behaviour is tested with real, shortened timers; the silent-client test must act inside a 0.2 s window
- Where: `T/test_connection_limits.py:250-271` (`:253` `TCP_IDLE_TIMEOUT` 0.2), `:319` (`TLS_HANDSHAKE_TIMEOUT` 0.5), `:363`; `T/test_hostile.py:155`, `:210`, `:363`; `T/test_frontend_e2e.py:459` (`timeout=0.05`)
- Wrong: rule testing.md L42: "Test timeout semantics with controlled clocks/events". The product offers no injectable clock. `test_a_client_that_sends_nothing_holds_its_slot_only_until_the_idle_timeout[tcp|dot]` needs `_turned_away` to open a second connection while the silent client still holds the slot.
- Scenario: the process is stalled more than 0.2 s between the two connections (`-n auto`, coverage run).
- Consequence: the second client is served instead of turned away: the TCP case fails on `over_cap == b""`, the DoT case on "a DoT client over the cap completed a TLS handshake". A failure that is not a defect.
- Sources: B:project-rules:C6 (default; likely), B:test-soundness:C5 (default; likely)
- Cleanup: no

## B144. A fixed sleep lets a peer's close arrive
- Where: `T/test_hostile.py:292` (`await asyncio.sleep(0.1)  # let the upstream's close arrive`)
- Wrong: rules testing.md L42; lang-python.md L18-22.
- Scenario: the close takes longer than 100 ms on a loaded runner.
- Consequence: the test exercises the still-open-connection path instead of the one it names, passing or failing for the wrong reason.
- Sources: B:project-rules:C4 (default; sure)
- Cleanup: no

## B145. Watchdog expiries are not reported as `STUCK/ENVIRONMENT`, and the outer guard does not reap
- Where: `T/hang_guard.py:23`; `T/frontend_helpers.py:255,264-269,289,313,342`; `T/test_integration_unbound.py:131`; `T/test_privilege_drop.py:100,215,226`; `T/test_frontend_e2e.py:495`; `T/test_connection_limits.py:102,121`
- Wrong: rule testing.md L42: an outer watchdog "must interrupt and reap owned work, including on failure, and report `STUCK/ENVIRONMENT` distinctly". Bare `asyncio.wait_for(..., WATCHDOG)` and `LogTail.wait_for` raise a plain `TimeoutError`/`AssertionError`; other helpers in the directory do say `STUCK:`. `hang_guard` raises in the test, does not kill child processes or containers, and does not cover module-scoped fixtures.
- Scenario: a child proxy or container never becomes ready.
- Consequence: a raw `TimeoutError` or "the proxy never listened" reads as a product regression.
- Sources: B:project-rules:C7 (default; likely)
- Cleanup: no

## B146. Tests whose only verdict is the watchdog, or that assert nothing
- Where: `T/test_hostile.py:209-237` (`test_a_tcp_client_that_stops_reading_loses_its_connection`: no assertion; `await asyncio.sleep(3600)` at `:215`); `T/test_unbound_shim.py:151-152`, `:180-181` (two "is a no-op" tests with no assertion)
- Wrong: rule testing.md L17 principle 3 "NEVER coverage theater".
- Scenario: (a) the server stops closing stalled clients: failure only after the 60 s guard, as a timeout; (b) firing an unregistered kind starts mutating state without raising: the shim tests still pass.
- Consequence: regressions surface as a hang or not at all.
- Sources: B:project-rules:C8 (default; likely)
- Cleanup: no

## B147. Two e2e tests leave `shim.callbacks` holding callbacks of a module already shut down
- Where: `T/test_frontend_e2e.py:113-119`, `:323-324`; `T/conftest.py:38-50`; `shim:481`; `T/test_upstream_observer.py:99`
- Wrong: the tests call `monkeypatch.setitem(shim.callbacks, ...)`. `booted` depends on `monkeypatch`, so `booted` is torn down first (`uninstall()` clears `shim.callbacks`); then `monkeypatch` writes the saved original callbacks back into the empty dict.
- Scenario: `test_upstream_observer.py:99` (asserts `shim.callbacks == {}`, no cleaning fixture) is the next test on that xdist worker.
- Consequence: an occasional order-dependent failure that is not a defect.
- Sources: B:test-soundness:C1 (default; likely)
- Cleanup: no

## B148. The stand-ins for Unbound differ from Unbound in ways the tests rely on or cannot see
- Where: `T/frontend_helpers.py:112-122`, `:146-161`, `:228-232`
- Wrong: (a) `FakeUnbound.answer` answers NXDOMAIN for any `(name, type)` not in the table, also when the name exists with another type (Unbound: NODATA with SOA); (b) a table entry `[]` gives NODATA without SOA; (c) no OPT record is returned to an EDNS query; (d) `_UdpUpstream` and `FakeProxyUpstream._tcp_client` never check the PROXYv2 signature, version or family.
- Scenario: `T/test_safesearch.py` AAAA and `www.` cases where only the A record is listed; a datagram without a header.
- Consequence: tests exercise the module's post-resolution pass on replies a real Unbound never sends; a missing header is not reported as such (two arbitrary bytes read as a length, `answer` raises in the protocol callback, the test sees a timeout).
- Sources: B:test-soundness:C13 (default; likely)
- Cleanup: no

## B149. The serving thread of `FakeAuthoritative` has no error handling
- Where: `T/frontend_helpers.py:146-161`
- Wrong: any exception in `self.unbound.answer(data)` ends the daemon thread; the fixture is module-scoped.
- Scenario: a datagram that does not parse, a zone text `rr_from_text` rejects, a stray packet to its port.
- Consequence: every later test of that module on that worker fails with SERVFAIL answers or "no log line containing ..."; the only trace is a pytest "unhandled thread exception" warning.
- Sources: B:test-soundness:C14 (default; suspicion)
- Cleanup: no

## B150. Tests boot the real module, whose `init_standard()` works on fixed system paths before any test patch applies
- Where: `T/conftest.py:38-50`; `T/test_upstream_observer.py:376-388`; `T/test_listen_errors.py:50-62`; `T/test_no_module.py:231-246`; `T/test_dot.py:230-235`, `:300-347`; `T/test_frontend_e2e.py:479-485`; `T/test_privilege_drop.py:74-78`; `module:1599-1623`
- Wrong: `pfb_log` is patched only after `boot()` returns. `init_standard()` opens `/var/log/pfblockerng/py_error.log`, renames `dnsbl.log`, `dns_reply.log`, `unified.log` there when not writable, and reads `/usr/local/share/GeoIP`. `test_an_encrypted_private_key_...` starts the real process with no patch at all.
- Scenario: a machine where `/var/log/pfblockerng` exists (a pfSense box, a developer machine that ran the package).
- Consequence: a test run can rename or append to the live log files; module behaviour differs from CI.
- Sources: B:test-soundness:C11 (latent; suspicion)
- Cleanup: no

## B151. The observer Docker tests need the container's Unbound to read a 0700 temp dir and write a 0600 socket owned by the test user
- Where: `T/test_integration_unbound.py:184-192`, `:237`; `proxy:448`
- Wrong: works only when the container's root is the real root.
- Scenario: Docker user-namespace remapping, or SELinux enforcing without a `:z` mount option; `--network host` on Docker Desktop.
- Consequence: Unbound does not start, or every observer test ends in "STUCK: the expected log line never came", with a message that does not name the cause. Not reproduced.
- Sources: B:test-soundness:C9 (supported; suspicion)
- Cleanup: no

## B152. Unix sockets are bound at absolute paths under the pytest temp directory
- Where: `T/test_upstream_observer.py:86-90`, `:107`, `:327-358`; `T/test_integration_unbound.py:168-170`, `:237`
- Wrong: the path length is not bounded.
- Scenario: a long `TMPDIR` or `--basetemp` pushes the path past `sun_path` (108 bytes on Linux, 104 on FreeBSD/macOS).
- Consequence: `OSError: AF_UNIX path too long`: a failure that is not a defect. CI paths are about 80 bytes.
- Sources: B:test-soundness:C12 (supported; likely)
- Cleanup: no

## B153. Module-level `AUTHORITATIVE` is shared by reference between two module-scoped fakes, and tests add to it
- Where: `T/test_integration_unbound.py:58-68`, `:182`, `:463`, `:574-575`
- Wrong: `unbound.zone[...] = ...` writes into the module constant shared by `unbound` and `observed_unbound`; `verdicts` and `queries` only grow.
- Consequence: state from one test stays for all later tests of the worker; names are random, so no wrong verdict today; a later test asserting on the whole zone or `queries` would be order-dependent.
- Sources: B:test-soundness:C16 (latent; sure)
- Cleanup: no

## B154. `running_proxy`'s kill timer runs for the whole `with` body; a 0777 directory is created before the `try`
- Where: `T/frontend_helpers.py:320-352`; `T/test_privilege_drop.py:211-244`
- Wrong: `threading.Timer(WATCHDOG, child.kill)` is armed at start and cancelled only on exit; when the body raises, the proxy's stderr is never shown. `_module_dir_for_any_user()` (mode 0777 in the system temp directory) is created before `Popen`, outside the `try` that removes it.
- Scenario: a body that takes more than 10 s; `Popen` raising.
- Consequence: a misleading failure (exit status -9 or a client timeout) on a slow machine; a world-writable directory left behind.
- Sources: B:test-soundness:C17 (latent; suspicion)
- Cleanup: no

## B155. A test makes a world-writable directory, copies the module into it and starts the proxy as root on it
- Where: `T/test_privilege_drop.py:180-193`
- Wrong: mode 0777 under the temp dir.
- Scenario: another local user on the test host writes a module-shadowing file there while the test runs.
- Consequence: code execution as the user the test drops to (and as root if the drop is ever skipped). Random directory name; short window.
- Sources: B:security:21 (latent; suspicion, tests)
- Cleanup: no

## B156. `T/conftest.py` inserts the shipped directory into `sys.path` for the whole session under generic module names
- Where: `T/conftest.py:17`; no `tests/dns_proxy/__init__.py`
- Wrong: `sys.path.insert(0, str(PROTO_DIR))` at import; `tests/` and `tests/smoke/` have an `__init__.py`.
- Scenario: another test directory defines or imports a module named `dnswire`, `proxyv2`, `hang_guard` or `dot_helpers`.
- Consequence: the wrong module is imported for the rest of the session, depending on collection order.
- Sources: B:project-rules:C28 (default; suspicion, outside lens)
- Cleanup: no

## B157. Smaller test faults with no consequence named (test-soundness closing row)
- Where and what: `T/test_upstream_observer.py:187-189`, `T/test_integration_unbound.py:556-559`: `row[5]`, `row[10]` on every `dnsbl.log` row (a shorter row is an `IndexError`); `T/test_unbound_shim.py:79-81`: `lines[1]`, `lines[2]`; `T/test_dnswire.py:161`: parametrisation calls `dnswire.encode` at collection; `T/test_hostile.py:245`: `PYTHONPATH` replaced not extended, `PYTEST_ADDOPTS` inherited by the nested pytest; `T/test_listen_errors.py:215-232`, `T/test_privilege_drop.py:131-140`: exact match on the child's whole stderr; `T/test_listen_errors.py:102`: `203.0.113.9` is "not an address of this box" only while `net.ipv4.ip_nonlocal_bind` is 0; `T/test_connection_limits.py` `test_a_new_overload_after_the_clients_drained_is_logged_again`: `frontend.stop()` not in a `finally`; `T/test_integration_unbound.py:235-241`: `serve_observer` runs outside the `try`, so a failure skips `frontend.stop()`; `T/test_frontend_e2e.py:372-381`: a `StreamHandler` never closed; all files: sources `127.0.0.2`, `.5`, `.6`, `.7`, `.9` bind only on Linux, `/proc` read in two files; upstream `("127.0.0.1", 9)` assumes no discard service; every run leaves `__pycache__` under `src/.../dns_proxy/` (present in the reviewed checkout).
- Sources: B:test-soundness:closing (unnumbered closing row; no reach or confidence given)
- Cleanup: no

## B158. Test docstrings say `test_integration_unbound.py` "runs the same flows against a real Unbound"; it runs a subset
- Where: `T/test_frontend_e2e.py:3`; `T/test_safesearch.py:5`; `T/test_no_module.py:3`
- Wrong: no noAAAA, `python_control`, non-query opcode, FORMERR, SERVFAIL or silent chase, AAAA chase, `www` variant, blocked chase target, caps.
- Consequence: those flows are evidenced against `FakeUnbound` only.
- Sources: B:claims-vs-code:16 (default; sure)
- Cleanup: no

## B159. `test_dnswire.py` says packets are hand-built "so the codec is not graded against itself", but `_response()` uses the codec
- Where: `T/test_dnswire.py:1`, `:23-38`, `:56-72`, `:161-164`
- Wrong: `_response()` is built with `dnswire.rr_from_text` and `dnswire.encode`; the round-trip test and all `len(_response())` truncation cases grade the parser against the encoder's own output. Only the count of `\xc0\x0c` and two rdata values are independent.
- Scenario: an encoder and parser that share a wrong assumption.
- Consequence: passes.
- Sources: B:claims-vs-code:17 (default; sure), B:project-rules:C29 (default; suspicion, outside lens)
- Cleanup: no

## B160. No test has a TCP and a DoT listener on one frontend, though the docstring says the cap scenarios cover the shared cap
- Where: `T/test_connection_limits.py:5-6`
- Wrong: each test starts one listener kind on its own `Frontend`.
- Scenario: the cap is changed to per listener.
- Consequence: the suite stays green while the documented "128 TCP and DoT connections at once" doubles.
- Sources: B:claims-vs-code:18 (default; likely)
- Cleanup: no

## B161. A test name says the block answer "clears_rd"; the code copies RD from the query
- Where: `T/test_frontend_e2e.py:95-98`; `proxy:258`
- Wrong: the test only sends RD=0.
- Consequence: misleading name; an always-clear mutation passes this test (another test catches it).
- Sources: B:claims-vs-code:19 (default; sure)
- Cleanup: no

## B162. The clause-shape test's socket filter cannot see a wildcard listener
- Where: `T/test_unbound_clause_shape.py:61-76`, `:128-135`
- Wrong: "holds only loopback 5353 and 5354": `_sockets` keeps only rows whose address is exactly 127.0.0.1 or ::1.
- Scenario: a clause change that makes Unbound bind `0.0.0.0` or `::`.
- Consequence: the test stays green while Unbound holds port 53 on every address; the PR body's "Unbound sockets limited to loopback 5353 and 5354" then rests on the smoke test.
- Sources: B:claims-vs-code:21 (default; suspicion)
- Cleanup: no

## B163. Test failure messages reduce to a bare boolean
- Where: `T/test_hostile.py:123-124`, `:203`, `:256`; `T/test_listen_errors.py:171`, `:194`; `T/test_connection_limits.py:407`
- Wrong: compound `assert a and b` / `(...) is formerr` forms. Rule: testing.md L43 "On failure, print expected vs actual … bare 'False' matcher not acceptable".
- Consequence: on failure the failing value must be found by rerunning.
- Sources: B:project-rules:C18 (default; suspicion)
- Cleanup: no

## B164. Test names that state no outcome
- Where: `T/test_proxyv2.py:17-34` (`test_ipv4_udp`, `test_ipv4_tcp`, `test_ipv6_udp`, `test_ipv6_tcp`, `test_signature_constant`)
- Wrong: rule testing.md L19 principle 5 (names state the intended outcome).
- Consequence: a failure names an input, not the property broken.
- Sources: B:project-rules:C19 (default; suspicion)
- Cleanup: no

## B165. A test docstring gives a run command the project does not use
- Where: `T/conftest.py:3` ("Run: python3 -m pytest tests/dns_proxy")
- Wrong: CONTRIBUTING and testing.md prescribe `uv run pytest`.
- Consequence: a contributor bypasses the pinned toolchain; the `-n auto` addopts' dependency may be absent.
- Sources: B:project-rules:C27 (default; suspicion)
- Cleanup: no

---

## B166. `pfb_upstream_observer.py` lacks `from __future__ import annotations` and type hints
- Where: `observer:24`, `:47`, `:60`, `:66`, `:70`, `:80`
- Wrong: rule lang-python.md L5-6. The other five shipped files and the sibling modules follow it; mypy does not check `src/` strictly.
- Sources: B:project-rules:C11 (default; sure)
- Cleanup: no

## B167. The same pure conversion is run twice on the same input
- Where: `wire:372-380` (`rtype.upper()` at `:376` and `:378`, `int(ttl)` at `:372` and `:380`); `dot:86` (`int(port)` twice); `proxy:181-183` (`int(port)` twice); lesser: `wire:190` and `:253` (label-join expression twice), `_TEXT_RDATA` lambdas each calling `rest.strip()`
- Wrong: rule coding.md L28 "Normalize once".
- Consequence: no behaviour change today; the copies can drift.
- Sources: B:project-rules:C12 (default; sure)
- Cleanup: no

## B168. Closed sets are passed as bare strings
- Where: `shim:74-75`, `shim:78`, `shim:103-107`, `shim:346`; callers `proxy:411-413`
- Wrong: callback kinds and log levels are `str`. Rule: coding.md ADR-28 item 1 (`enum.Enum` / `typing.Literal`).
- Scenario: a caller mistypes a kind.
- Consequence: `test_firing_a_kind_nobody_registered_is_a_no_op` pins that an unknown kind does nothing, so a typo silently drops the callback and with it blocking or logging for that reply path.
- Sources: B:project-rules:C15 (default; likely)
- Cleanup: no

## B169. Design rationale is restated in docstrings
- Where: `proxy:1-53` (53-line module docstring), `proxy:385-392`
- Wrong: rule coding.md L11 (comments state a constraint, at most 3 lines; rationale lives in `docs/misc/architecture-notes.md`, which describes the same design at L365-491).
- Consequence: the copies will drift. Open: whether the limit applies to docstrings.
- Sources: B:project-rules:C16 (default; suspicion)
- Cleanup: no

## B170. Injected Unbound symbols are declared a second time, against the "declared once in the stub" rule
- Where: `shim:27-70`
- Wrong: rule lang-python.md L23-25: "Unbound inject API symbols … declared once in `stubs/python/unboundmodule.py`". The test pins equality for integer constants only; function signatures can drift. The shim must exist at run time, so the rule as written does not provide for it.
- Sources: B:project-rules:C17 (default; suspicion)
- Cleanup: no

## B171. `known-first-party` was not extended for the new shipped modules
- Where: `pyproject.toml` `[tool.ruff.lint.isort] known-first-party = ["pfb_unbound", "pfb_dnsbl_regex_rules"]`
- Wrong: the new first-party modules are sorted as third-party in the tests' import blocks.
- Consequence: adding them later reorders imports in about 19 test files.
- Sources: B:project-rules:C22 (default; suspicion)
- Cleanup: no

## B172. `# noqa: BLE001` for a rule the project does not select
- Where: `observer:95`
- Wrong: ruff selection is `E`, `F`, `W`, `I`.
- Consequence: a suppression that suppresses nothing.
- Sources: B:project-rules:C23 (default; suspicion)
- Cleanup: no

## B173. Hand alignment kept with `# fmt: skip`
- Where: `shim:50-51` (`_PKT_WIRE`), and the same marker in tests
- Wrong: rule coding.md ADR-28 item 3 ("respect `ruff format`"); open whether that forbids opting lines out.
- Sources: B:project-rules:C24 (default; suspicion)
- Cleanup: no

## B174. A licence header on one of six shipped files
- Where: `observer:1-20`; none on `wire`, `proxy`, `dot`, `proxyv2.py`, `shim`
- Wrong: inconsistent licensing statements across files that ship together; no written rule requires a header.
- Sources: B:project-rules:C25 (default; suspicion)
- Cleanup: no

---

## B175. Source and `--help` cite the prototype issue #3512, not #3515
- Where: `proxy:1`, `proxy:671`
- Wrong: the module docstring and argparse description say "issue #3512"; the PR body says "Fixes #3515" and the architecture notes are titled for #3515.
- Consequence: an operator or maintainer following the breadcrumb lands on the prototype issue.
- Sources: B:cleanup:C29 (n/a; sure), B:project-rules:C13 (default; likely)
- Cleanup: yes

## B176. Prototype-era names survive the move to `dns_proxy`
- Where: `T/frontend_constants.py:13` (`PROTO_DIR`, 14 uses); `T/frontend_helpers.py`, `T/frontend_constants.py`, `T/test_frontend_e2e.py`; class `Frontend` in `proxy`; `T/test_integration_unbound.py:43,188` (`pfb-dns-frontend-unbound`, `pfb-frontend-unbound-`); `T/test_connection_limits.py:33` (`WatchedFrontend`)
- Wrong: the shipped directory, service, log and setting are all "dns_proxy"; `PROTO_DIR` now names the shipped directory.
- Sources: B:cleanup:C30 (n/a; sure), B:project-rules:C14 (default; likely)
- Cleanup: yes

## B177. Comments describe earlier states
- Where: `T/test_hostile.py:38` ("the bombs below cost the unfixed code seconds"); `T/test_no_module.py:79` ("# before: with the module, Unbound is never asked"); `shim:3` ("the technique the repo's test suite uses with the stub")
- Wrong: there is no unfixed code in this change; rule coding.md L11 "no review archaeology".
- Sources: B:cleanup:C31 (n/a; sure), B:project-rules:C26 (default; suspicion)
- Cleanup: yes

## B178. `Frontend.__init__(max_udp_inflight=, max_tcp_clients=)` are test-only seams
- Where: `proxy:303-304`, `proxy:309-310`
- Wrong: `serve()` builds `Frontend(module, parse_hostport(args.upstream), args.timeout)`; only tests pass the caps. Tests already monkeypatch `TCP_IDLE_TIMEOUT`/`TLS_HANDSHAKE_TIMEOUT` the same way. About 6 lines.
- Sources: B:cleanup:C2 (n/a; sure)
- Cleanup: yes

## B179. `serve(stop=, on_ready=)` are test-only seams
- Where: `proxy:707-712`, `proxy:752-757`
- Wrong: `main()` calls `serve(parse_args(argv))` only; both keywords are passed only by six test scaffolds. About 8 lines plus docstring.
- Sources: B:cleanup:C3 (n/a; sure)
- Cleanup: yes

## B180. CLI options are always given one value in production
- Where: `proxy:11-19`, `proxy:302`, `proxy:308`, `proxy:674-686`, `proxy:723-734`
- Wrong: `--timeout` is never passed; `--pfsense-config`, `--upstream 127.0.0.1:5353`, `--module-dir /var/unbound` are always passed as their own defaults; `--user unbound` and `--listen` are always passed, so the "keep root" branch and `args.listen or ["127.0.0.1"]` never run in production. About 15 lines plus help text.
- Sources: B:cleanup:C4 (n/a; sure)
- Cleanup: yes

## B181. The shim's builtins / `sys.modules` / `sys.path` restore exists for in-process tests
- Where: `shim:424-481` (`_MISSING`, `_Saved`, `_saved`, `uninstall`), called from `proxy:124`, `proxy:134`
- Wrong: in production `shutdown()` runs once, right before interpreter exit; the only observers are tests and the repo-wide conftest. (The `sys.stderr` restore has a stated production reason.) About 35 lines.
- Sources: B:cleanup:C5 (n/a; likely)
- Cleanup: yes

## B182. Seven injected names the module does not ask for
- Where: `shim:44,45,47,49,66,67,70` and `__all__`
- Wrong: `PKT_AA`, `PKT_AD`, `PKT_CD`, `PKT_TC`, `sec_status_bogus`, `sec_status_secure`, `sec_status_unchecked` are in `__all__` but not in `pfb_unbound.py`'s import list; `sec_status_unchecked` is read inside the shim, `PKT_AA` only by a test.
- Sources: B:cleanup:C6 (n/a; sure)
- Cleanup: yes

## B183. Shim fields written and never read by the module or the proxy
- Where: `shim:72`, `:129`, `:131`, `:161`, `:163-165`, `:174-176`, `:187-189`, `:214-215`, `:224`, `:245`, `:267-268`, `:271`, `:294`, `:310`, `:322-323`, `:329`; `proxy:289`, `proxy:354`
- Wrong: `rr_ttl`, `rrsig_count`, `rrset_count`, `authoritative`, `qname`, `qclass_str`, `default_ttl`, `question`, `additional`, `ReplyAddr.port`, `module_env.cfg/worker`, `module_qstate.query_flags`, `_MODULE_COUNT = 16` (only `MODULE_ID` 0 is indexed); `client_port` is always 0. Only `T/test_unbound_shim.py` reads them. About 30 lines plus tests.
- Sources: B:cleanup:C7 (n/a; sure)
- Cleanup: yes

## B184. `register_inplace_cb_reply_cache` / `_reply_local` store callbacks that are never fired
- Where: `shim:104-105`
- Wrong: the names must exist and return True, but `callbacks["reply_cache"]` and `["reply_local"]` are written and never read.
- Sources: B:cleanup:C8 (n/a; sure)
- Cleanup: yes

## B185. The "boot the real module, run `serve()` until ready, stop it" scaffold exists six times
- Where: `T/test_upstream_observer.py:376-412`; `T/test_listen_errors.py:50-86`; `T/test_no_module.py:231-273`; `T/test_privilege_drop.py:72-105`; `T/test_dot.py:228-254`; `T/test_frontend_e2e.py:476-499`
- Wrong: `quiet_boot` is byte-identical in two files; `boot_without_log_files` and the stop/ready/`"STUCK: serve() was not ready in time"` block are written six times. About 120 lines.
- Sources: B:cleanup:C9 (n/a; sure)
- Cleanup: yes

## B186. `_free_port` duplicates `free_port`
- Where: `T/test_integration_unbound.py:149-152` vs `T/dot_helpers.py:23-26`
- Sources: B:cleanup:C10 (n/a; sure)
- Cleanup: yes

## B187. The Docker probe and image build block is duplicated
- Where: `T/test_unbound_clause_shape.py:82-88` vs `T/test_integration_unbound.py:174-180`
- Sources: B:cleanup:C11 (n/a; sure)
- Cleanup: yes

## B188. The packed DNSBL VIP is computed six times, two ways
- Where: `T/test_safesearch.py:35`, `T/test_no_module.py:38`, `T/test_integration_unbound.py:53`, `T/test_frontend_e2e.py:35`, `T/test_dot.py:42`, `T/test_listen_errors.py:34`
- Sources: B:cleanup:C12 (n/a; sure)
- Cleanup: yes

## B189. Small test helpers are repeated across files
- Where: `_framed`/`_Collector` (`T/test_no_module.py:58-67`, `T/test_connection_limits.py:83-84`, `T/test_hostile.py:138-143`); `_hdr` (`T/test_hostile.py:41`, `T/test_dnswire.py:15`); `_answers` (three files); `_resolve`/`_resolve_timed`/`_frontend` (five); dnsbl.log CSV row parsers (three); the length-prefixed read (seven places)
- Wrong: about 60 lines movable to `frontend_helpers.py`.
- Sources: B:cleanup:C13 (n/a; sure)
- Cleanup: yes

## B190. `dot_exchange` and `open_dot` duplicate the TLS connect; `open_dot(source=)` is never passed
- Where: `T/dot_helpers.py:87-122`
- Sources: B:cleanup:C14 (n/a; sure)
- Cleanup: yes

## B191. Test-helper parameters nobody passes
- Where: `T/dot_helpers.py:29` (`name`), `T/frontend_helpers.py:135` (`delay`), `T/frontend_constants.py:69` (`timeout`), `T/test_safesearch.py:100` (`client`)
- Sources: B:cleanup:C15 (n/a; sure)
- Cleanup: yes

## B192. The cert refid literal is restated instead of imported
- Where: `T/test_integration_unbound.py:360,419` vs `dot_helpers.REFID`
- Sources: B:cleanup:C16 (n/a; sure)
- Cleanup: yes

## B193. `REPO` duplicates `REPO_ROOT`
- Where: `T/test_unbound_clause_shape.py:22` vs `T/frontend_constants.py:11`
- Sources: B:cleanup:C17 (n/a; sure)
- Cleanup: yes

## B194. A hand-written per-test alarm duplicates `pytest-timeout`, which the repository already pins
- Where: `T/hang_guard.py` (31 lines), `T/conftest.py:15`, `T/test_hostile.py:240-256`; `pyproject.toml` (`pytest-timeout==2.4.0` in the `smoke` group)
- Wrong: the change adds its own SIGALRM fixture, an env var `PFB_TEST_TIMEOUT` and a nested-pytest test of the fixture; about 50 lines. Not checked: whether the project deliberately keeps the plugin out of `dev`.
- Sources: B:cleanup:C18 (n/a; sure)
- Cleanup: yes

## B195. Four tests test a 3-line test helper with one caller
- Where: `T/test_connection_limits.py:412-447` (`_tracebacks_logged`)
- Sources: B:cleanup:C19 (n/a; sure)
- Cleanup: yes

## B196. No-module test variants re-run code that never looks at the module
- Where: `T/test_no_module.py:105-117`, `:175-220` vs `T/test_frontend_e2e.py:208-224`, `T/test_hostile.py:146-176`, `T/test_connection_limits.py:188-218`; `proxy:334-347`
- Wrong: the header checks, QR drop, FORMERR and both cap checks run before or without reading `self.module`; four tests (about 60 lines) cover the same lines as the module-mode tests.
- Sources: B:cleanup:C20 (n/a; likely)
- Cleanup: yes

## B197. Tests that restate a constant or an argparse default
- Where: `T/test_connection_limits.py:245-247,356-357`; `T/test_proxyv2.py:17-18`; `T/test_no_module.py:226-228`; `T/test_dot.py:293-297`; `T/test_privilege_drop.py:39-41`; `T/test_frontend_e2e.py:392-396`
- Wrong: `assert TCP_IDLE_TIMEOUT == 30.0`, `assert TLS_HANDSHAKE_TIMEOUT == 10.0`, `assert proxyv2.SIGNATURE == SIGNATURE`, four "CLI default is X" tests; each fails only when someone edits the literal.
- Sources: B:cleanup:C21 (n/a; sure)
- Cleanup: yes

## B198. `Message.opcode` has no production reader
- Where: `wire:118-120`; `proxy:337`; `T/test_dnswire.py:51`
- Wrong: `resolve()` computes `(flags >> 11) & 0xF` by hand on the raw header.
- Sources: B:cleanup:C22 (n/a; sure)
- Cleanup: yes

## B199. `dnswire` constants and table rows without a consumer
- Where: `wire:24,27,28,31`, `wire:63-64,67-69,71`
- Wrong: `TYPE_SRV` is referenced only by a test; `TYPE_NS`, `TYPE_PTR`, `TYPE_MX` only as `_NAME_LAYOUTS` keys; layouts for MD, MF, MB, MG, MR, MINFO (correct per RFC 3597 section 4; a judgement call).
- Sources: B:cleanup:C23 (n/a; sure)
- Cleanup: yes

## B200. Wire constants are defined in two or three modules
- Where: `shim:29-40` vs `wire:22-33`; `shim:53-54` vs `proxy:86-87`; `shim:51`; `stubs/python/unboundmodule.py`
- Wrong: RR type numbers in both shim and codec; RCODEs split between shim and proxy with bare `2`/`5` in `resolve`; the AD bit is the literal `0x0020` in `_PKT_WIRE`; the repo stub holds the values a third time.
- Sources: B:cleanup:C24 (n/a; sure)
- Cleanup: yes

## B201. `parse_hostport(args.upstream)` runs twice
- Where: `proxy:690`, `proxy:741`
- Wrong: once in `parse_args` to validate (result discarded), again in `serve()`.
- Sources: B:cleanup:C25 (n/a; sure)
- Cleanup: yes

## B202. Handling for IPv4-mapped peers and dual-stack wildcard listeners that the listeners cannot produce
- Where: `proxy:163-176`; `T/test_frontend_e2e.py:336-349`
- Wrong: `bind()` makes one socket per concrete address and the rc script passes enumerated addresses, so a `::ffff:a.b.c.d` peer and a local address of the other family occur only with a hand-passed `--listen ::` on a `v6only=0` host. The scope-id strip is reachable. Assumed: `pfb_dns_proxy_listen()` never emits `::` or `0.0.0.0`.
- Sources: B:cleanup:C26 (n/a; suspicion)
- Cleanup: yes

## B203. `ensure_stderr_sink()` and `LOG_DIR` serve a host without `/var/log/pfblockerng`
- Where: `proxy:84`, `proxy:104-108`, `proxy:117`; `T/test_frontend_e2e.py:367-381`
- Wrong: on pfSense the directory exists and `unbound` already writes `py_error.log` there, so the branch looks like a development-host guard in shipped code. Assumed: ownership/mode of the directory on the appliance; if `unbound` cannot write it there, this is needed.
- Sources: B:cleanup:C27 (n/a; suspicion)
- Cleanup: yes

## B204. Report validation is sized for a hostile sender on a 0600 socket whose only writer is the shipped observer
- Where: `proxy:95-97`, `proxy:263-291`, `proxy:319`, `proxy:427-429`; `T/test_upstream_observer.py:227-300`
- Wrong: twenty-six malformed shapes and a warn-once flag guard against a peer that would have to be root or `unbound`. The three content-derived caps (option count, option size, qname length) have a need. Stated shrink: three size caps plus one `except (ValueError, TypeError, KeyError)`; about 15 product and 40 test lines. A judgement call on a trust boundary.
- Sources: B:cleanup:C28 (n/a; suspicion)
- Cleanup: yes

## B205. `config_xml(enablessl=)` models a key the code never reads
- Where: `T/test_dot.py:126-137,224`; `T/test_privilege_drop.py:59`; `T/dot_helpers.py:72,80`
- Wrong: `pfsense_dot.read_settings` does not read `unbound/enablessl`; one test shows that, two more pass `enablessl=False` where it cannot matter.
- Sources: B:cleanup:C32 (n/a; likely)
- Cleanup: yes

---

## Counts

Raw candidates read per lens (run B):

| Lens | Raw candidates |
|---|---|
| claims-vs-code | 27 |
| cleanup | 34 |
| concurrency | 23 (C1-C18, T1-T5) |
| external-contracts | 23 |
| failure-paths | 27 |
| internal-interactions | 19 |
| local-logic | 28 |
| project-rules | 30 |
| resources | 21 |
| security | 23 |
| sibling-parity | 22 |
| state-consistency | 15 |
| test-honesty | 24 (C24 is its closing row) |
| test-soundness | 19 (C1-C18 plus the unnumbered closing row, kept as `closing`) |
| ui-behaviour | 16 |
| **Total** | **351** |

Distinct entries: 205.
